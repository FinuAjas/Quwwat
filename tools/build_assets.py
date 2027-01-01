"""One command to rebuild and check the hero's generated assets.

    python tools/build_assets.py            # rebuild the model files and posters, then print the size report
    python tools/build_assets.py --report   # only print the size report for what is on disk
    python tools/build_assets.py --no-open  # rebuild, but you open the two pages yourself (the script waits)

What it does
  1. starts serve.py on a free port if this script was not given a running one (--port);
  2. opens tools/model-builder.html?save in your browser, which regenerates the procedural model and
     writes the three .glb files in public/models, and waits until they have been rewritten;
  3. opens the page with ?tier=ultra&poster, which re-renders the two poster images and the small pictures of
     the views, and waits again;
  4. prints what a visitor downloads, on a desktop and on a phone, and checks it against the budgets below.

No Node.js needed. serve.py quantizes each uploaded model (tools/glb_quantize.py: smaller number types for
normals, colours, UVs and instance rotations).

The site does not load public/models itself: the live scene uses public/live3d, which is made from those models with
light that was worked out offline. That takes hours of rendering and is NOT part of this script: after a change to
the model, follow tools/live3d/README.md, then run this script again for the posters.

Exit code: 0 = within budget, 1 = over budget, 2 = the rebuild did not finish.
"""
import argparse
import gzip
import importlib.util
import socket
import subprocess
import sys
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"
IMAGES = ROOT / "public" / "assets" / "images"
MODEL_FILES = ["mountain-courtyard.glb", "mountain-courtyard-vegetation.glb", "mountain-courtyard-details.glb"]
POSTER_FILES = ["hero-poster.webp", "hero-poster-mobile.webp"]
THUMB_FILES = sorted(f"mountain-courtyard/{p.name}" for p in (IMAGES / "mountain-courtyard").glob("thumb-*.webp"))  # the views in the bar under the scene, fetched after it
THREE_JS_KB = 420  # three.js with its add-ons (360) and the two web fonts (60) from their CDNs: measured in the browser, not on disk

# Budgets, in KB: everything a visitor downloads before the 3D scene appears. Page, code and styles count gzipped;
# pictures are compressed already and the models are downloaded as packed copies (tools/live3d/manifest.py). The poster
# shows at once, whatever the scene weighs.
BUDGET = {"desktop": 11000, "phone": 7000}


def live_files() -> dict:
    """What visitors download for the live scene, {'all' | 'full' | 'small' | 'later desktop' | 'later phone': {name: KB}}, from tools/live3d/manifest.py."""
    spec = importlib.util.spec_from_file_location("manifest", ROOT / "tools" / "live3d" / "manifest.py")
    manifest = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(manifest)
    copies = manifest.packed()  # stops with a message if one is out of date
    later = {"desktop": {}, "phone": {}}
    for path in manifest.LIVE.rglob("*"):
        name = path.relative_to(manifest.LIVE).as_posix()
        if path.suffix != ".gz" and manifest.LATER.match(name):
            for who in ("phone",) if "-small." in name else ("desktop", "phone") if "blossoms" in name else ("desktop",):
                later[who][name] = copies.get(name, path.stat().st_size) / 1024
    later["phone"].update({name: kb for name, kb in manifest.lists(copies)["full"].items() if name.startswith("plants/")})  # the trees with real leaves (app.js)
    return {**manifest.lists(copies), **{f"later {who}": files for who, files in later.items()}}


def gz(path: Path) -> int:
    return len(gzip.compress(path.read_bytes(), compresslevel=6))


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def wait_for(paths, since: float, what: str, timeout: float) -> bool:
    """Wait until every file has been rewritten after `since`."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        if all(p.exists() and p.stat().st_mtime > since for p in paths):
            time.sleep(0.5)  # let the last write finish
            return True
        time.sleep(0.5)
    stale = [p.name for p in paths if not (p.exists() and p.stat().st_mtime > since)]
    print(f"  ! timed out waiting for {what}: not rewritten: {', '.join(stale)}")
    return False


def rebuild(port: int | None, open_browser: bool, timeout: float) -> bool:
    server = None
    if port is None:
        port = free_port()
        server = subprocess.Popen([sys.executable, str(ROOT / "serve.py"), "--port", str(port)],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1.0)
    base = f"http://localhost:{port}"
    steps = [
        ("model files", f"{base}/tools/model-builder.html?save", [MODELS / f for f in MODEL_FILES]),
        ("poster images", f"{base}/?tier=ultra&poster", [IMAGES / f for f in (*POSTER_FILES, *THUMB_FILES)]),
    ]
    try:
        for what, url, paths in steps:
            since = time.time()
            print(f"- {what}: {url}")
            if open_browser:
                webbrowser.open(url)
            else:
                print("  open that address in a browser now")
            if not wait_for(paths, since, what, timeout):
                return False
            print("  done")
        return True
    finally:
        if server:
            server.terminate()


def report() -> bool:
    missing = [f for f in POSTER_FILES if not (IMAGES / f).exists()]
    if missing:
        print(f"Missing: {', '.join(missing)} — run without --report to build them.")
        return False

    page = gz(ROOT / "index.html") + sum(gz(p) for p in (ROOT / "src" / "styles").glob("*.css"))
    page += sum(p.stat().st_size for p in (ROOT / "public" / "assets" / "logos").glob("*.webp"))
    code = sum(gz(p) for p in (ROOT / "src" / "hero").glob("*.js"))
    live = live_files()
    print(f"\n{'files of the live scene (public/live3d)':44} {'size':>12}  who")
    for kind, who in (("all", "everyone"), ("full", "desktops"), ("small", "phones")):
        for name, size in live[kind].items():
            print(f"  {name:42} {size:9.0f} KB  {who}")

    ok = True
    print(f"\n{'before the 3D scene appears':44} {'desktop':>12} {'phone':>12}")
    totals = {"desktop": 0.0, "phone": 0.0}
    rows = [("page, styles, logos", page / 1024, page / 1024), ("poster", *((IMAGES / f).stat().st_size / 1024 for f in POSTER_FILES)),
            ("code of the scene", code / 1024, code / 1024), ("three.js and web fonts (measured)", THREE_JS_KB, THREE_JS_KB),
            ("scene files", *(sum(live["all"].values()) + sum(live[k].values()) for k in ("full", "small")))]
    for name, desktop, phone in rows:
        totals["desktop"] += desktop
        totals["phone"] += phone
        print(f"  {name:42} {desktop:9.0f} KB {phone:9.0f} KB")
    for who, total in totals.items():
        good = total <= BUDGET[who]
        ok &= good
        print(f"{'PASS' if good else 'OVER'}  {who:8} {total:7.0f} KB  (budget {BUDGET[who]} KB), about {total * 8 / 9000:.0f} s at 9 Mbit/s (typical 4G), {total * 8 / 50000:.1f} s at 50 Mbit/s")
    print(f"      later, for close views: desktops {sum(live['later desktop'].values()):.0f} KB (trees, people, play area, amphitheatre), "
          f"phones {sum(live['later phone'].values()):.0f} KB (trees; play area and amphitheatre, once the camera comes near)")
    return ok


def main() -> int:
    ap = argparse.ArgumentParser(description="Rebuild the generated model files and posters, then check sizes against the budgets.")
    ap.add_argument("--report", action="store_true", help="only print the size report")
    ap.add_argument("--no-open", action="store_true", help="do not open a browser; open the printed addresses yourself")
    ap.add_argument("--port", type=int, help="use a serve.py that is already running on this port (it must be this project's current serve.py)")
    ap.add_argument("--timeout", type=float, default=180, help="seconds to wait for each rebuild step (default 180)")
    args = ap.parse_args()
    if not args.report and not rebuild(args.port, not args.no_open, args.timeout):
        return 2
    return 0 if report() else 1


if __name__ == "__main__":
    sys.exit(main())
