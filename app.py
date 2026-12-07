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
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, quote, urlparse
from urllib.request import Request, urlopen

from bioanalysis import analyze_dataset, compare_batches, inspect_compatibility


ROOT = pathlib.Path(__file__).resolve().parent
STATIC = ROOT / "static"
DATA = ROOT / "data"
ASSETS = ROOT / "assets"


def _official_json(url: str):
    request = Request(url, headers={"User-Agent": "FermentScope/1.0 (course research app)"})
    with urlopen(request, timeout=12) as response:  # noqa: S310 - fixed official hosts
        return json.loads(response.read().decode("utf-8"))


def discover_public_data(query: str):
    """Search official MGnify studies and Europe PMC papers independently."""
    encoded = quote(query)
    result = {"query": query, "studies": [], "papers": [], "warnings": []}
    try:
        payload = _official_json(f"https://www.ebi.ac.uk/metagenomics/api/v1/studies?search={encoded}")
        for entry in payload.get("data", [])[:10]:
            attributes = entry.get("attributes", {})
            accession = entry.get("id", "")
            result["studies"].append({
                "accession": accession,
                "name": attributes.get("study-name") or attributes.get("study-abstract") or accession,
                "abstract": attributes.get("study-abstract") or "",
                "sample_count": attributes.get("samples-count") or 0,
                "bioproject": attributes.get("bioproject") or "",
                "secondary_accession": attributes.get("secondary-accession") or "",
                "url": f"https://www.ebi.ac.uk/metagenomics/studies/{accession}",
                "direct_import": accession == "MGYS00000276",
                "availability": "可直接载入内置兼容丰度表" if accession == "MGYS00000276" else "可查看研究；需确认并整理兼容丰度表",
            })
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        result["warnings"].append(f"MGnify 暂时无法访问：{exc}")

    try:
        paper_query = quote(f'"{query}" AND microbiome')
        payload = _official_json(
            f"https://www.ebi.ac.uk/europepmc/webservices/rest/search?query={paper_query}&format=json&pageSize=8&resultType=lite"
        )
        for entry in payload.get("resultList", {}).get("result", []):
            identifier = entry.get("pmid") or entry.get("pmcid") or entry.get("id", "")
            result["papers"].append({
                "id": identifier,
                "title": entry.get("title") or "未命名论文",
                "authors": entry.get("authorString") or "",
                "journal": entry.get("journalTitle") or "",
                "year": entry.get("pubYear") or "",
                "doi": entry.get("doi") or "",
                "url": f"https://europepmc.org/article/MED/{identifier}" if identifier else "https://europepmc.org/",
                "availability": "文献记录；是否有可计算丰度表需进入论文或关联项目确认",
            })
    except (HTTPError, URLError, TimeoutError, ValueError) as exc:
        result["warnings"].append(f"Europe PMC 暂时无法访问：{exc}")
    return result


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
        parsed_url = urlparse(self.path)
        path = parsed_url.path
        if path == "/api/discover":
            query = parse_qs(parsed_url.query).get("query", [""])[0].strip()
            if len(query) < 2 or len(query) > 80:
                self._send_json({"error": "请输入 2–80 个字符的食品或研究关键词"}, HTTPStatus.BAD_REQUEST)
                return
            try:
                self._send_json(discover_public_data(query))
            except Exception as exc:
                self._send_json({"error": str(exc)}, HTTPStatus.BAD_GATEWAY)
            return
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
        if path not in {"/api/analyze", "/api/compare", "/api/preflight"}:
            self._send_json({"error": "Unknown endpoint"}, HTTPStatus.NOT_FOUND)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 8 * 1024 * 1024:
                raise ValueError("请求数据为空或超过 8 MB 限制")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError("请求内容必须是 JSON 对象")
            if path in {"/api/compare", "/api/preflight"}:
                fields = ["reference_abundance", "reference_metadata", "target_abundance", "target_metadata"]
                for field in fields:
                    if not isinstance(payload.get(field, ""), str):
                        raise ValueError(f"{field} 必须是 CSV 文本")
            if path == "/api/preflight":
                result = inspect_compatibility(
                    payload.get("reference_abundance", ""),
                    payload.get("reference_metadata", ""),
                    payload.get("target_abundance", ""),
                    payload.get("target_metadata", ""),
                )
            elif path == "/api/compare":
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
