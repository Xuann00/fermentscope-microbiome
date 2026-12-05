"""FermentScope local web application.

The server intentionally uses only the Python standard library so the project
can be run on a clean teaching computer without dependency installation.
"""

from __future__ import annotations

import json
import mimetypes
import pathlib
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from bioanalysis import analyze_dataset


ROOT = pathlib.Path(__file__).resolve().parent
STATIC = ROOT / "static"
DATA = ROOT / "data"
ASSETS = ROOT / "assets"


class RequestHandler(BaseHTTPRequestHandler):
    server_version = "FermentScope/0.1"

    def _send_bytes(self, body: bytes, content_type: str, status=HTTPStatus.OK):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, value, status=HTTPStatus.OK):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self._send_bytes(body, "application/json; charset=utf-8", status)

    def do_GET(self):  # noqa: N802 - BaseHTTPRequestHandler API
        path = urlparse(self.path).path
        if path == "/api/demo":
            try:
                result = analyze_dataset(
                    (DATA / "demo_abundance.csv").read_text(encoding="utf-8"),
                    (DATA / "demo_metadata.csv").read_text(encoding="utf-8"),
                )
                self._send_json(result)
            except Exception as exc:  # surface a readable error in the UI
                self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path.startswith("/assets/"):
            requested_asset = (ASSETS / path.removeprefix("/assets/")).resolve()
            if ASSETS not in requested_asset.parents or not requested_asset.is_file():
                self._send_bytes(b"Not found", "text/plain; charset=utf-8", HTTPStatus.NOT_FOUND)
                return
            content_type = mimetypes.guess_type(requested_asset.name)[0] or "application/octet-stream"
            self._send_bytes(requested_asset.read_bytes(), f"{content_type}; charset=utf-8")
            return

        relative = "index.html" if path in ("/", "") else path.lstrip("/")
        requested = (STATIC / relative).resolve()
        if STATIC not in requested.parents or not requested.is_file():
            self._send_bytes(b"Not found", "text/plain; charset=utf-8", HTTPStatus.NOT_FOUND)
            return
        content_type = mimetypes.guess_type(requested.name)[0] or "application/octet-stream"
        self._send_bytes(requested.read_bytes(), f"{content_type}; charset=utf-8")

    def do_POST(self):  # noqa: N802 - BaseHTTPRequestHandler API
        if urlparse(self.path).path != "/api/analyze":
            self._send_json({"error": "Unknown endpoint"}, HTTPStatus.NOT_FOUND)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            result = analyze_dataset(payload.get("abundance", ""), payload.get("metadata", ""))
            self._send_json(result)
        except (ValueError, KeyError, json.JSONDecodeError) as exc:
            self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
        except Exception as exc:
            self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {format % args}")


def main():
    host = "127.0.0.1"
    port = 8501
    server = ThreadingHTTPServer((host, port), RequestHandler)
    print(f"FermentScope running at http://{host}:{port}")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping FermentScope...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
