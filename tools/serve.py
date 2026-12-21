"""Serve the tools folder for local testing, with caching turned off so a reload always
gets the latest files (5174 belongs to the app in app/).

    cd tools
    python serve.py            # http://127.0.0.1:5175/midi-bridge/
"""
import functools
import http.server
import os
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5175


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


handler = functools.partial(NoCacheHandler, directory=os.path.dirname(os.path.abspath(__file__)))
print(f"Serving http://127.0.0.1:{PORT}/midi-bridge/  (Ctrl+C to stop)")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
