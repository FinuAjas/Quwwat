#!/usr/bin/env python3
"""
Writes the download list of the 3D scene (names and sizes) into src/hero/prefetch.js, and checks it.

    python tools/live3d/manifest.py            # after adding, removing or replacing a file in public/live3d
    python tools/live3d/manifest.py --check    # only compare; exit code 1 when the list is out of date

Three lists: files for everyone, for desktops ("full", tiers ultra and high) and for phones ("small", tier low).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIVE = ROOT / 'public' / 'live3d'
CODE = ROOT / 'src' / 'hero' / 'prefetch.js'

FULL = re.compile(r'^(plants/(trees\.|bark)|ground-light\.webp|trees/128/)')
SMALL = re.compile(r'^(ground-light-small\.webp|trees/64/)')
LATER = re.compile(r'^people-near\.')  # fetched once the scene is on screen (people.js)


def lists():
    out = {'all': {}, 'full': {}, 'small': {}}
    for path in sorted(LIVE.rglob('*')):
        name = path.relative_to(LIVE).as_posix()
        if not path.is_file() or LATER.match(name):
            continue
        kind = 'full' if FULL.match(name) else 'small' if SMALL.match(name) else 'all'
        out[kind][name] = max(1, round(path.stat().st_size / 1024))
    return out


def block(found):
    lines = ['  // <files>']
    for kind, files in found.items():
        lines.append(f'  {kind}: {{')
        lines += [f"    {json.dumps(name)[1:-1].join(chr(39) * 2)}: {kb}," for name, kb in files.items()]
        lines.append('  },')
    lines.append('  // </files>')
    return '\n'.join(lines)


def main():
    code = CODE.read_text(encoding='utf-8')
    found = lists()
    new = re.sub(r'  // <files>.*?// </files>', lambda _: block(found), code, flags=re.S)
    total = {k: sum(v.values()) for k, v in found.items()}
    print(f"desktop {(total['all'] + total['full']) / 1024:.1f} MB, phone {(total['all'] + total['small']) / 1024:.1f} MB "
          f"({len(found['all'])} files for everyone, {len(found['full'])} more on desktops, {len(found['small'])} on phones)")
    if '--check' in sys.argv:
        print('up to date' if new == code else 'OUT OF DATE: run tools/live3d/manifest.py')
        return 0 if new == code else 1
    if new != code:
        CODE.write_text(new, encoding='utf-8', newline='\n')
        print('updated', CODE.relative_to(ROOT))
    return 0


if __name__ == '__main__':
    sys.exit(main())
