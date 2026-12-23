"""Serves the page on this PC and passes audio between it and the band in the cloud.

Run from services/jam-partner:  python -m live.server
"""

import argparse
import asyncio
import json
import os
import secrets
import ssl
import time
import webbrowser
from contextlib import asynccontextmanager
from pathlib import Path

os.environ["MODAL_PROFILE"] = "bandmate"  # before modal is imported

import aiohttp
import certifi
from aiohttp import WSMsgType, web

from live import cloud
from live.recording import TAKES, Take, list_takes
from live.wire import SESSION_SECONDS

HOST = "127.0.0.1"
STATIC = Path(__file__).parent / "static"
INSTRUMENTS = [
    {"name": "drums", "role": "drums",
     "style": "acoustic drum kit, steady simple backing groove, soft and tight"},
    {"name": "bass", "role": "bass",
     "style": "electric bass guitar, simple repeating backing line, low register, leaves space"},
    {"name": "keyboard", "role": "other",
     "style": "warm electric piano comping, simple repeating chords, middle register, leaves space"},
]
# Cheaper: one copy of the model plays everything, as a single part with one style.
ONE_PLAYER = [
    {"name": "band", "role": "bass+drums+other",
     "style": "backing band, soft acoustic drums, simple electric bass, warm electric piano chords, steady groove"},
]


@asynccontextmanager
async def rented_band(key: str, gpu: str, fake: bool):
    app, band = cloud.make_app(key, gpu, fake)
    async with app.run(environment_name=cloud.ENVIRONMENT):
        yield await band.get_web_url.aio()


class Session:
    """One press of Start, until Stop, the time limit, or the page going away."""

    def __init__(self, page: web.WebSocketResponse, options: argparse.Namespace, request: dict):
        self.page, self.options = page, options
        self.instruments = [{**one, "style": str(request["styles"].get(one["name"]) or one["style"])[:300]}
                            for one in options.instruments]
        self.names = [one["name"] for one in self.instruments]
        self.volumes = request.get("volumes", {})
        self.take = Take(self.names) if request.get("record") else None
        self.band_socket: aiohttp.ClientWebSocketResponse | None = None
        self.ended = "stopped"

    async def run(self) -> None:
        """Whichever finishes first ends the session: the page or the band. The GPU goes off either way."""
        tasks = [asyncio.create_task(part) for part in (self._from_page(), self._with_band(), self._show_cost())]
        try:
            done, _ = await asyncio.wait(tasks, timeout=cloud.STARTING_SECONDS + SESSION_SECONDS,
                                         return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                task.result()
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
            if self.take:
                name = await asyncio.to_thread(self.take.finish, self.volumes)
                if name:
                    await self._tell_page(take=name)

    async def _tell_page(self, **message) -> None:
        if not self.page.closed:
            await self.page.send_json(message)

    def _band(self):
        key = secrets.token_urlsafe(32)
        if self.options.band == "fake":
            from live.rehearsal import rehearsal_band

            return key, rehearsal_band(key)
        return key, rented_band(key, self.options.gpu, self.options.band == "fake-cloud")

    async def _with_band(self) -> None:
        key, band = self._band()
        # Windows can hold expired root certificates, so check against certifi's list, as modal does.
        trusted = aiohttp.TCPConnector(ssl=ssl.create_default_context(cafile=certifi.where()))
        async with band as url, aiohttp.ClientSession(connector=trusted) as web_session:
            async with web_session.ws_connect(url, headers={"Authorization": f"Bearer {key}"}) as socket:
                await socket.send_json({"instruments": self.instruments})
                async for message in socket:
                    if message.type == WSMsgType.BINARY:
                        if self.take:
                            self.take.band(message.data)
                        await self.page.send_bytes(message.data)
                    elif message.type == WSMsgType.TEXT:
                        news = json.loads(message.data)
                        if "error" in news:
                            raise RuntimeError(news["error"])
                        print(f"Band ready: {news}", flush=True)
                        self.band_socket = socket
                        await self._share_volumes()
                        await self.page.send_str(message.data)
        self.ended = "ended: it reached the time limit, or lost the connection to the cloud"

    async def _share_volumes(self) -> None:
        """An instrument that is off is also silent for the others."""
        if self.band_socket:
            await self.band_socket.send_json({"audible": [self.volumes.get(name, 1) > 0 for name in self.names]})

    async def _from_page(self) -> None:
        async for message in self.page:
            if message.type == WSMsgType.BINARY and self.band_socket:
                if self.take:
                    self.take.guitar(message.data)
                await self.band_socket.send_bytes(message.data)
            elif message.type == WSMsgType.TEXT:
                request = json.loads(message.data)
                if request["type"] == "stop":
                    return
                if request["type"] == "volumes":
                    self.volumes = request["volumes"]
                    await self._share_volumes()

    async def _show_cost(self) -> None:
        """An upper estimate: it counts from the moment Start was pressed."""
        rate = 0 if self.options.band == "fake" else cloud.dollars_per_second(self.options.gpu)
        begun = time.monotonic()
        while True:
            seconds = time.monotonic() - begun
            await self._tell_page(seconds=round(seconds), dollars=round(seconds * rate, 4))
            await asyncio.sleep(1)


def make_web_app(options: argparse.Namespace) -> web.Application:
    routes = web.RouteTableDef()
    playing = asyncio.Lock()
    our_pages = {f"http://{host}:{options.port}" for host in (HOST, "localhost")}

    @routes.get("/")
    async def page(_) -> web.StreamResponse:
        return web.FileResponse(STATIC / "index.html")

    @routes.get("/setup")
    async def setup(_) -> web.StreamResponse:
        return web.json_response({
            "instruments": [{"name": one["name"], "style": one["style"]} for one in options.instruments],
            "minutes": SESSION_SECONDS // 60,
            "dollarsPerMinute": 0 if options.band == "fake" else 60 * cloud.dollars_per_second(options.gpu),
            "takes": list_takes(),
        })

    @routes.get("/band")
    async def band(request: web.Request) -> web.StreamResponse:
        # Other websites can reach this address through the browser. They must not start a paid session.
        if request.headers.get("Origin") not in our_pages:
            raise web.HTTPForbidden
        socket = web.WebSocketResponse(compress=False, heartbeat=20)
        await socket.prepare(request)
        start = await socket.receive()
        if start.type != WSMsgType.TEXT:
            return socket
        if playing.locked():
            await socket.send_json({"error": "The band is already playing in another tab. Stop it there first."})
            await socket.close()
            return socket
        async with playing:
            session = Session(socket, options, json.loads(start.data))
            try:
                await session.run()
            except Exception as problem:
                print(f"Session failed: {type(problem).__name__}: {problem}", flush=True)
                if not socket.closed:
                    await socket.send_json({"error": str(problem) or type(problem).__name__})
        if not socket.closed:
            await socket.send_json({"ended": session.ended})
            await socket.close()
        return socket

    TAKES.mkdir(parents=True, exist_ok=True)
    app = web.Application()
    app.add_routes(routes)
    app.router.add_static("/static", STATIC)
    app.router.add_static("/takes", TAKES)
    return app


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=8790)
    parser.add_argument("--gpu", default=cloud.GPU, choices=cloud.GPU_PRICE)
    parser.add_argument("--one-player", action="store_true", help="one copy of the model plays every instrument")
    parser.add_argument("--band", default="real", choices=["real", "fake", "fake-cloud"],
                        help="fake: made-up music on this PC, free. fake-cloud: the same, through Modal without a GPU")
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()
    options.instruments = ONE_PLAYER if options.one_player else INSTRUMENTS
    address = f"http://{HOST}:{options.port}"

    async def opened(_) -> None:
        print(f"Ready at {address}  (Ctrl+C to quit)", flush=True)
        if not options.no_browser:
            webbrowser.open(address)

    app = make_web_app(options)
    app.on_startup.append(opened)
    web.run_app(app, host=HOST, port=options.port, print=None)


if __name__ == "__main__":
    main()
