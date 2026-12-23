"""Runs the cloud's band code on this PC with the fake engine, for free."""

import asyncio
import os
import subprocess
import sys
from contextlib import asynccontextmanager

from aiohttp import WSMsgType, web

from live.band import asgi_app


@asynccontextmanager
async def rehearsal_band(key: str):
    """In its own process: on Windows, modal sets up asyncio in a way that can't start programs."""
    band = subprocess.Popen([sys.executable, "-m", "live.rehearsal"], stdout=subprocess.PIPE, text=True,
                            env={**os.environ, "JAM_KEY": key, "JAM_ENGINE": "fake"})
    try:
        yield (await asyncio.to_thread(band.stdout.readline)).strip()
    finally:
        band.terminate()


async def _serve() -> None:
    runner = web.AppRunner(_in_aiohttp(asgi_app(os.environ["JAM_KEY"])))
    await runner.setup()
    await web.TCPSite(runner, "127.0.0.1", 0).start()
    print(f"http://127.0.0.1:{runner.addresses[0][1]}", flush=True)
    await asyncio.Event().wait()


def _in_aiohttp(app) -> web.Application:
    """Just enough of a web server to run the band's WebSocket app."""

    async def handle(request: web.Request) -> web.StreamResponse:
        socket = web.WebSocketResponse(compress=False)
        opening = [{"type": "websocket.connect"}]

        async def receive() -> dict:
            if opening:
                return opening.pop()
            message = await socket.receive()
            if message.type == WSMsgType.TEXT:
                return {"type": "websocket.receive", "text": message.data}
            if message.type == WSMsgType.BINARY:
                return {"type": "websocket.receive", "bytes": message.data}
            return {"type": "websocket.disconnect"}

        async def send(event: dict) -> None:
            if event["type"] == "websocket.accept":
                await socket.prepare(request)
            elif event["type"] == "websocket.close":
                if not socket.prepared:
                    raise web.HTTPForbidden
                await socket.close()
            elif "text" in event:
                await socket.send_str(event["text"])
            else:
                await socket.send_bytes(event["bytes"])

        headers = [(name.lower().encode(), value.encode()) for name, value in request.headers.items()]
        await app({"type": "websocket", "headers": headers}, receive, send)
        return socket

    local = web.Application()
    local.router.add_get("/", handle)
    return local


if __name__ == "__main__":
    with asyncio.Runner(loop_factory=getattr(asyncio, "ProactorEventLoop", None)) as asyncio_runner:
        asyncio_runner.run(_serve())
