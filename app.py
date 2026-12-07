"""FermentScope local web application.

The server intentionally uses only the Python standard library so the project
can be run on a clean teaching computer without dependency installation.
"""

from __future__ import annotations

import json
import mimetypes
import os
import pathlib
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from bioanalysis import analyze_dataset, compare_batches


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

        if path == "/api/reference/kimchi":
            try:
                result = analyze_dataset(
                    (DATA / "mgnify_kimchi_abundance.csv").read_text(encoding="utf-8"),
                    (DATA / "mgnify_kimchi_metadata.csv").read_text(encoding="utf-8"),
                )
                result["dataset"] = {
                    "name": "泡菜发酵时间序列",
                    "source": "MGnify MGYS00000276 / ENA PRJNA50815",
                    "study_url": "https://www.ebi.ac.uk/metagenomics/studies/MGYS00000276",
                    "paper": "Jung et al., Applied and Environmental Microbiology, 2011",
                    "doi": "10.1128/AEM.02157-10",
                    "limitation": "单条发酵时间序列，不是独立生产批次，不能作为通用异常或食品安全阈值。",
                }
                self._send_json(result)
            except Exception as exc:
                self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path == "/api/reference/kimchi/raw":
            try:
                self._send_json({
                    "abundance": (DATA / "mgnify_kimchi_abundance.csv").read_text(encoding="utf-8"),
                    "metadata": (DATA / "mgnify_kimchi_metadata.csv").read_text(encoding="utf-8"),
                    "dataset": {
                        "name": "泡菜发酵时间序列",
                        "source": "MGnify MGYS00000276 / ENA PRJNA50815",
                        "paper": "Jung et al., Applied and Environmental Microbiology, 2011",
                        "doi": "10.1128/AEM.02157-10",
                    },
                })
            except Exception as exc:
                self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path == "/api/demo-target/raw":
            try:
                self._send_json({
                    "abundance": (DATA / "demo_target_abundance.csv").read_text(encoding="utf-8"),
                    "metadata": (DATA / "demo_target_metadata.csv").read_text(encoding="utf-8"),
                })
            except Exception as exc:
                self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        if path == "/api/reference/lab-demo/raw":
            try:
                self._send_json({
                    "abundance": (DATA / "demo_lab_reference_abundance.csv").read_text(encoding="utf-8"),
                    "metadata": (DATA / "demo_lab_reference_metadata.csv").read_text(encoding="utf-8"),
                    "dataset": {"name": "实验室历史三批次演示", "source": "项目合成演示数据（非真实实验）"},
                })
            except Exception as exc:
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
        path = urlparse(self.path).path
        if path not in {"/api/analyze", "/api/compare"}:
            self._send_json({"error": "Unknown endpoint"}, HTTPStatus.NOT_FOUND)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 8 * 1024 * 1024:
                raise ValueError("请求数据为空或超过 8 MB 限制")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("请求内容必须是 JSON 对象")
            if path == "/api/compare":
                result = compare_batches(
                    payload.get("reference_abundance", ""),
                    payload.get("reference_metadata", ""),
                    payload.get("target_abundance", ""),
                    payload.get("target_metadata", ""),
                )
            else:
                result = analyze_dataset(payload.get("abundance", ""), payload.get("metadata", ""))
            self._send_json(result)
        except (ValueError, KeyError, json.JSONDecodeError) as exc:
            self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
        except Exception as exc:
            self._send_json({"error": str(exc)}, HTTPStatus.INTERNAL_SERVER_ERROR)

    def log_message(self, format, *args):
        print(f"[{self.log_date_time_string()}] {format % args}")


def main():
    host = os.environ.get("FERMENTSCOPE_HOST", "127.0.0.1")
    port = int(os.environ.get("FERMENTSCOPE_PORT", "8501"))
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
