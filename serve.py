"""Local dev server for the Mountain Courtyard hero.

    python serve.py            # http://localhost:5173
    python serve.py --port 8080

Serves the project folder with correct MIME types (incl. .js modules / .glb / .wasm)
and accepts two uploads from the project's own tools:
  POST /api/save-model?name=...   from tools/model-builder.html → public/models/<one of the model files>.glb
                                  (quantized on the way in by tools/glb_quantize.py)
  POST /api/save-image?name=...   from the page opened with ?poster → public/assets/images/<poster>.webp and
                                  mountain-courtyard/thumb-<view>.webp (only these small ones: ?poster=thumbs)
  POST /api/save-snapshot?set=before|after&name=...   from tools/plan3-snapshot.html → tools/plan3/<set>/<name>
  POST /api/save-preview?name=...   from tools/people-preview.html → docs/previews/<name>.jpg
"""
import argparse
import gzip
import hashlib
import http.server
import re
import socketserver
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

try:  # pip install brotli — optional; without it everything is served gzipped as before
    import brotli
except ImportError:
    brotli = None

ROOT = Path(__file__).resolve().parent
BR_CACHE = ROOT / ".cache" / "br"  # brotli copies of served files, rebuilt when a file changes (git-ignored)
sys.path.insert(0, str(ROOT / "tools"))
from glb_quantize import quantize as quantize_glb  # noqa: E402

MODEL_DIR = ROOT / "public" / "models"
# the only model files the server will write (core first; the others stream in after it)
MODEL_NAMES = ("mountain-courtyard.glb", "mountain-courtyard-vegetation.glb", "mountain-courtyard-details.glb")
MAX_UPLOAD = 80 * 1024 * 1024
IMAGE_DIR = ROOT / "public" / "assets" / "images"
POSTER_NAMES = {"hero-poster.webp", "hero-poster-mobile.webp"}  # the only images the server will write,
THUMB_NAME = re.compile(r"^mountain-courtyard/thumb-[a-z][a-z-]{0,30}\.webp$")  # with the small pictures of the views
SNAPSHOT_DIR = ROOT / "tools" / "plan3"                          # before / after images for the Plan 3 "nothing else changed" check
SNAPSHOT_SETS = {"before", "after", "people-before", "people-after"}  # Plan 3, and Plan 4 (people: before H4 / after H8)
SNAPSHOT_NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}\.(png|json)$")
PREVIEW_DIR = ROOT / "docs" / "previews"                         # approval stills from tools/people-preview.html
PREVIEW_NAME = re.compile(r"^[a-z0-9][a-z0-9-]{0,40}\.jpg$")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".wasm": "application/wasm",
        ".svg": "image/svg+xml",
        ".webp": "image/webp",
        ".mp4": "video/mp4",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # Compress text/binary assets like a production host should: brotli (max quality, cached on disk, about a third
    # smaller than gzip for the .glb models) when the browser accepts it, gzip otherwise.
    GZIP_EXT = {".glb", ".js", ".mjs", ".css", ".html", ".svg", ".json", ".gltf"}
    _gz_cache = {}

    def _compressed(self, path, stat):
        accept = self.headers.get("Accept-Encoding", "")
        if brotli and "br" in accept:
            tag = hashlib.sha1(f"{path}|{stat.st_mtime_ns}|{stat.st_size}".encode()).hexdigest()[:16]
            cached = BR_CACHE / f"{path.name}.{tag}.br"
            if not cached.is_file():
                BR_CACHE.mkdir(parents=True, exist_ok=True)
                for old in BR_CACHE.glob(f"{path.name}.*.br"):
                    old.unlink(missing_ok=True)
                tmp = cached.with_suffix(".tmp")
                tmp.write_bytes(brotli.compress(path.read_bytes(), quality=11))
                tmp.replace(cached)
            return "br", cached.read_bytes()
        if "gzip" in accept:
            key = (str(path), stat.st_mtime_ns)
            body = self._gz_cache.get(key)
            if body is None:
                body = gzip.compress(path.read_bytes(), compresslevel=6)
                self._gz_cache.clear() if len(self._gz_cache) > 64 else None
                self._gz_cache[key] = body
            return "gzip", body
        return None, None

    def do_GET(self):
        path = Path(self.translate_path(self.path))
        if path.is_dir():
            path = path / "index.html"
        if path.suffix in self.GZIP_EXT and path.is_file():
            stat = path.stat()
            encoding, body = self._compressed(path, stat)
            if body is not None:
                self.send_response(200)
                self.send_header("Content-Type", self.guess_type(str(path)))
                self.send_header("Content-Encoding", encoding)
                self.send_header("Vary", "Accept-Encoding")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("X-Uncompressed-Length", str(stat.st_size))
                self.end_headers()
                self.wfile.write(body)
                return
        super().do_GET()

    def do_POST(self):
        url = urlsplit(self.path)
        if url.path == "/api/save-model":
            name = parse_qs(url.query).get("name", [MODEL_NAMES[0]])[0]
            if name not in MODEL_NAMES:
                self.send_error(400, "unknown model name")
                return
            target, check = MODEL_DIR / name, lambda d: d[:4] == b"glTF"
        elif url.path == "/api/save-image":
            name = parse_qs(url.query).get("name", [""])[0]
            if name not in POSTER_NAMES and not THUMB_NAME.match(name):
                self.send_error(400, "unknown image name")
                return
            target, check = IMAGE_DIR / name, lambda d: d[:4] == b"RIFF" and d[8:12] == b"WEBP"
        elif url.path == "/api/save-snapshot":
            q = parse_qs(url.query)
            group, name = q.get("set", [""])[0], q.get("name", [""])[0]
            if group not in SNAPSHOT_SETS or not SNAPSHOT_NAME.match(name):
                self.send_error(400, "unknown snapshot set or name")
                return
            target = SNAPSHOT_DIR / group / name
            check = (lambda d: d[:8] == b"\x89PNG\r\n\x1a\n") if name.endswith(".png") else (lambda d: d[:1] == b"{")
        elif url.path == "/api/save-preview":
            name = parse_qs(url.query).get("name", [""])[0]
            if not PREVIEW_NAME.match(name):
                self.send_error(400, "unknown preview name")
                return
            target, check = PREVIEW_DIR / name, lambda d: d[:3] == bytes((255, 216, 255))
        else:
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", 0))
        if not 0 < length <= MAX_UPLOAD:
            self.send_error(413)
            return
        data = self.rfile.read(length)
        if not check(data):
            self.send_error(400, "unexpected file type")
            return
        if url.path == "/api/save-model":
            try:
                data = quantize_glb(data)  # smaller number types for normals, colours, UVs, instance rotations
            except Exception as err:  # never lose an upload over it: keep the builder's file as it came
                print(f"glb_quantize failed, saving {name} unquantized: {err}")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        body = str(target.relative_to(ROOT)).replace("\\", "/").encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=5173)
    args = ap.parse_args()
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", args.port), Handler) as httpd:
        print(f"Serving {ROOT} at http://localhost:{args.port}")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
