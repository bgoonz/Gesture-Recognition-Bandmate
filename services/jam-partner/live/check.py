"""Plays a recorded guitar through the whole live path, as the page would, and measures it.

Start the server first, then run from services/jam-partner:  python -m live.check guitar.wav --bpm 114
"""

import argparse
import asyncio
import json
import time

import aiohttp
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from clips import Clip
from live.recording import TAKES
from live.wire import BLOCK, BLOCK_SECONDS, FROM_BAND, LEAD, RATE, TO_BAND
from measure import beat_lock, note_starts

SETTLE_SECONDS = 8


def load_guitar(path: str, seconds: int) -> np.ndarray:
    audio, rate = sf.read(path, always_2d=True, dtype="float32")
    mono = resample_poly(audio.mean(axis=1), RATE, rate)
    mono = 0.7 * mono / np.max(np.abs(mono))
    return np.tile(mono, seconds * RATE // len(mono) + 1)[: seconds * RATE]


async def play(port: int, guitar: np.ndarray) -> dict:
    address = f"http://127.0.0.1:{port}"
    pcm = (guitar * 32767).astype("<i2")
    blocks = len(pcm) // BLOCK
    sent, answered, work, news = {}, {}, [], {}
    pressed = time.perf_counter()
    async with aiohttp.ClientSession() as web, web.ws_connect(f"{address}/band", origin=address) as socket:
        await socket.send_json({"type": "start", "styles": {}, "volumes": {}, "record": True})
        sender = None

        async def send() -> None:
            begun = time.perf_counter()
            for n in range(blocks):
                await asyncio.sleep(max(0, begun + (n + 1) * BLOCK_SECONDS - time.perf_counter()))
                sent[n] = time.perf_counter()
                await socket.send_bytes(TO_BAND.pack(n) + pcm[n * BLOCK : (n + 1) * BLOCK].tobytes())
            await asyncio.sleep(1)
            await socket.send_json({"type": "stop"})

        async for message in socket:
            if message.type == aiohttp.WSMsgType.BINARY:
                n, microseconds = FROM_BAND.unpack_from(message.data)
                answered[n] = time.perf_counter()
                work.append(microseconds / 1000)
                continue
            update = json.loads(message.data)
            news |= update
            if update.get("ready"):
                news["startup_seconds"] = round(time.perf_counter() - pressed, 1)
                sender = asyncio.create_task(send())
        if sender:
            sender.cancel()
    if "error" in news or not answered:
        raise SystemExit(f"The session failed: {news}")

    trip = np.array([1000 * (answered[n] - sent[n]) for n in sorted(answered)])
    # Block n is fully sent at the end of block n, and its answer has to sound LEAD blocks after its start.
    spare = 1000 * BLOCK_SECONDS * (LEAD - 1) - trip
    percentiles = lambda values: [round(float(v), 1) for v in np.percentile(values, [50, 95, 99, 100])]
    return {
        **{key: news[key] for key in ("startup_seconds", "load_seconds", "block_ms", "seconds", "dollars", "take")},
        "blocks": blocks, "answered": len(answered),
        "round_trip_ms_p50_p95_p99_max": percentiles(trip),
        "gpu_work_ms_p50_p95_p99_max": percentiles(work[1:]),
        "too_late_with_no_extra_delay": int((spare < 0).sum()),
        "too_late_with_40_ms_extra": int((spare < -40).sum()),
        "too_late_with_80_ms_extra": int((spare < -80).sum()),
    }


def tempo_near(audio: np.ndarray, bpm: float) -> float:
    """The tempo that best explains the note starts, searched within 12% of the guitar's."""
    onsets = note_starts(audio)
    onsets = onsets[onsets > SETTLE_SECONDS]
    candidates = np.arange(0.88 * bpm, 1.12 * bpm, 0.05)
    eighths = np.exp(2j * np.pi * onsets[None, :] * candidates[:, None] / 30)
    return round(float(candidates[np.abs(eighths.sum(axis=1)).argmax()]), 2)


def musical(take: str, bpm: float) -> dict:
    results = {}
    for path in sorted((TAKES / take).glob("*.wav")):
        if path.stem == "together":
            continue
        audio, _ = sf.read(path, dtype="float32")
        clip = Clip(audio, np.arange(0, len(audio) / RATE, 60 / bpm))
        level = 20 * np.log10(np.sqrt(np.mean(audio**2)) + 1e-9)
        results[path.stem] = {"level_db": round(float(level), 1), "tempo": tempo_near(audio, bpm),
                              **beat_lock(audio, clip)}
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("guitar")
    parser.add_argument("--bpm", type=float, required=True, help="the recording's tempo")
    parser.add_argument("--seconds", type=int, default=45)
    parser.add_argument("--port", type=int, default=8790)
    options = parser.parse_args()
    timing = asyncio.run(play(options.port, load_guitar(options.guitar, options.seconds)))
    print(json.dumps({"timing": timing, "music": musical(timing["take"], options.bpm)}, indent=2))


if __name__ == "__main__":
    main()
