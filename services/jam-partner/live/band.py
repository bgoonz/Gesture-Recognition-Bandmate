"""The band: one copy of the model per instrument, all on one GPU. Runs in the cloud."""

import asyncio
import hmac
import json
import os
import struct
import sys
import time
import traceback
from collections import deque

import numpy as np

from engine import CODEC, ENGINE, LIVE_MODEL, MODELS
from live.wire import BLOCK, FROM_BAND, LEAD, SESSION_SECONDS, SILENT_CONNECTION_SECONDS, TO_BAND

STEREO_BYTES = BLOCK * 4
TIMING = struct.Struct("<III")
# The engine builds its fast path once 51 blocks have gone through. Do that before anyone plays.
WARM_UP_BLOCKS = 100


def _program() -> list[str]:
    return [sys.executable, "-m", "live.fake_engine"] if os.environ.get("JAM_ENGINE") == "fake" else [ENGINE]


class Player:
    """One instrument."""

    def __init__(self, role: str, style: str):
        self.role, self.style = role, style
        self.audible = True
        self._played = deque([np.zeros(BLOCK, np.float32)] * LEAD, maxlen=LEAD)
        self._log = deque(maxlen=40)

    async def start(self) -> None:
        self._process = await asyncio.create_subprocess_exec(
            *_program(), "--stream", str(MODELS / LIVE_MODEL), str(MODELS / CODEC), "-", "-", "--backend", "cuda",
            "--role", self.role, "--musiccoca", str(MODELS / "musiccoca"), "--prompt", self.style,
            "--stream-lead", str(LEAD), "--stream-timing", "--seed", "42",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        self._log_reader = asyncio.create_task(self._read_log())

    async def _read_log(self) -> None:
        async for line in self._process.stderr:
            self._log.append(line.decode(errors="replace").rstrip())

    @property
    def now(self) -> np.ndarray:
        """What this instrument plays during the block that is about to be heard. It decided LEAD blocks ago."""
        return self._played[0]

    async def play(self, heard: np.ndarray) -> tuple[np.ndarray, int]:
        """Hear one block. Returns what to play LEAD blocks later, and the previous block's work in microseconds."""
        pcm = (np.clip(heard, -1, 1) * 32767).astype("<i2")
        try:
            self._process.stdin.write(np.repeat(pcm, 2).tobytes())
            await self._process.stdin.drain()
            reply = await self._process.stdout.readexactly(STEREO_BYTES + TIMING.size)
        except (asyncio.IncompleteReadError, ConnectionError):
            await self._process.wait()
            await self._log_reader
            raise RuntimeError(f"The {self.role} engine stopped: " + " | ".join(list(self._log)[-6:])) from None
        audio = np.frombuffer(reply, "<i2", BLOCK * 2).reshape(-1, 2).mean(axis=1, dtype=np.float32) / 32768
        self._played.append(audio)
        return audio, sum(TIMING.unpack_from(reply, STEREO_BYTES))

    async def stop(self) -> None:
        if self._process.returncode is None:
            self._process.kill()
        await self._process.wait()


class Band:
    """Each instrument hears the guitar and the instruments listed before it."""

    def __init__(self, instruments: list[dict]):
        self.players = [Player(one["role"], one["style"]) for one in instruments]

    async def start(self) -> float:
        """Load and warm up. Returns the time one block takes with everyone playing, in milliseconds."""
        started = await asyncio.gather(*(player.start() for player in self.players), return_exceptions=True)
        for problem in filter(None, started):
            raise problem
        silence = np.zeros(BLOCK, np.float32)
        for _ in range(WARM_UP_BLOCKS // 2):
            await self.play(silence)
        begun = time.perf_counter()
        for _ in range(WARM_UP_BLOCKS // 2):
            await self.play(silence)
        return 1000 * (time.perf_counter() - begun) / (WARM_UP_BLOCKS // 2)

    async def play(self, guitar: np.ndarray) -> tuple[list[np.ndarray], int]:
        heard, everyone = guitar, []
        for player in self.players:
            everyone.append(heard)
            if player.audible:
                heard = heard + player.now
        parts = await asyncio.gather(*(p.play(h) for p, h in zip(self.players, everyone)))
        return [audio for audio, _ in parts], max(work for _, work in parts)

    async def stop(self) -> None:
        await asyncio.gather(*(p.stop() for p in self.players if hasattr(p, "_process")))


async def _session(receive, send) -> None:
    async def tell(**message) -> None:
        await send({"type": "websocket.send", "text": json.dumps(message)})

    band = Band(json.loads((await receive())["text"])["instruments"])
    try:
        begun = time.monotonic()
        block_ms = await band.start()
        await tell(ready=True, load_seconds=round(time.monotonic() - begun, 1), block_ms=round(block_ms, 1))
        ends = time.monotonic() + SESSION_SECONDS
        while time.monotonic() < ends:
            message = await asyncio.wait_for(receive(), SILENT_CONNECTION_SECONDS)
            if message["type"] == "websocket.disconnect":
                return
            if message.get("text"):
                for player, audible in zip(band.players, json.loads(message["text"])["audible"]):
                    player.audible = audible
                continue
            block = message["bytes"]
            guitar = np.frombuffer(block, "<i2", BLOCK, TO_BAND.size).astype(np.float32) / 32768
            parts, work = await band.play(guitar)
            pcm = b"".join((np.clip(part, -1, 1) * 32767).astype("<i2").tobytes() for part in parts)
            await send({"type": "websocket.send", "bytes": FROM_BAND.pack(*TO_BAND.unpack_from(block), work) + pcm})
    except TimeoutError:
        pass
    except Exception as problem:
        traceback.print_exc()
        await tell(error=str(problem) or type(problem).__name__)
    finally:
        await band.stop()
    await send({"type": "websocket.close", "code": 1000})


def asgi_app(key: str):
    """A web app with one door: a WebSocket that needs this session's key."""

    async def app(scope, receive, send) -> None:
        if scope["type"] == "lifespan":
            while True:
                message = await receive()
                await send({"type": message["type"] + ".complete"})
                if message["type"] == "lifespan.shutdown":
                    return
        given = dict(scope["headers"]).get(b"authorization", b"")
        allowed = hmac.compare_digest(given, f"Bearer {key}".encode())
        if scope["type"] == "http":
            await send({"type": "http.response.start", "status": 404 if allowed else 403, "headers": []})
            await send({"type": "http.response.body", "body": b""})
            return
        await receive()  # websocket.connect
        if not allowed:
            await send({"type": "websocket.close", "code": 1008})
            return
        await send({"type": "websocket.accept"})
        await _session(receive, send)

    return app
