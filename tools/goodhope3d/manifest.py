#!/usr/bin/env python3
"""Last step: writes the download list of the Good Hope model (names and sizes, and its code) into src/goodhope/downloads.js.
Files that gzip makes clearly smaller also get a packed copy, <name>.gz: that is what visitors download.

    python tools/goodhope3d/manifest.py            after any change in public/goodhope3d or public/live3d, or a new module
    python tools/goodhope3d/manifest.py --check    only compare; exit code 1 when the list is out of date

Only what the first picture needs is listed. The large tree pictures (live3d/trees/128) and the other parts for close views
follow while the model is on screen, the rooms after that or when somebody looks inside.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'live3d'))
from manifest import modules, packed, with_modules  # the one of Mountain Courtyard, which packs files the same way
PUBLIC, CODE = ROOT / 'public', ROOT / 'src' / 'goodhope' / 'downloads.js'
OWN, SHARED = PUBLIC / 'goodhope3d', PUBLIC / 'live3d'
LATER = re.compile(r'^(rooms|people-near\.|plants-more\.)')
FULL = re.compile(r'^((shell-light|windows|curtains)\.webp|sky/[^/]+$)')
SMALL = re.compile(r'^((shell-light|windows|curtains)-small\.webp|sky/small/)')
# files of the Mountain Courtyard model that this one uses too
TOO = {'all': ['birds.bin', 'cars.glb', 'surface/noise.webp', 'surface/ground-detail.webp', 'surface/wood.webp', 'plants/bark.webp', 'plants/trees.bin', 'plants/trees.json', 'plants/trees.webp', 'trees/64/*'],
       'full': [], 'small': []}


def sent(path):
    """the file a visitor downloads: the packed copy where there is one"""
    copy = path.with_name(path.name + '.gz')
    return copy if copy.exists() else path


def lists():
    out = {'all': {}, 'full': {}, 'small': {}}
    kb = lambda p: max(1, round(sent(p).stat().st_size / 1024))
    for path in sorted(OWN.rglob('*')):
        name = path.relative_to(OWN).as_posix()
        if path.is_file() and path.suffix != '.gz' and not LATER.match(name):
            out['full' if FULL.match(name) else 'small' if SMALL.match(name) else 'all']['goodhope3d/' + name] = kb(path)
    for kind, names in TOO.items():
        for name in names:
            for path in sorted(SHARED.glob(name)):
                out[kind]['live3d/' + path.relative_to(SHARED).as_posix()] = kb(path)
    return out


def main():
    copies = packed('--check' not in sys.argv, OWN)
    code, found = CODE.read_text(encoding='utf-8'), lists()
    text = '\n'.join(['  // <files>'] + [f"  {kind}: {{ " + ', '.join(f"'{json.dumps(n)[1:-1]}': {kb}" for n, kb in files.items()) + ' },' for kind, files in found.items()] + ['  // </files>'])
    new = re.sub(r'  // <files>.*?// </files>', lambda _: text, code, flags=re.S)
    new = re.sub(r'(<packed> \*/).*?(/\* </packed>)', lambda m: m[1] + ', '.join(f"'goodhope3d/{name}'" for name in copies) + m[2], new)
    own = {'hero/config.js': 'goodhope/config.js'}
    first = modules('goodhope/app.js', own)
    new = with_modules(new, first)
    new = with_modules(new, [name for name in modules('goodhope/rooms.js', own) if name not in first], 'inside')
    total = {k: sum(v.values()) / 1024 for k, v in found.items()}
    inside = sum(sent(p).stat().st_size for p in OWN.glob('rooms*') if '-small' not in p.name and p.suffix != '.gz') / 1048576
    print(f"desktop {total['all'] + total['full']:.1f} MB, phone {total['all'] + total['small']:.1f} MB, rooms {inside:.1f} MB more")
    if '--check' in sys.argv:
        print('up to date' if new == code else 'OUT OF DATE: run tools/goodhope3d/manifest.py')
        return 0 if new == code else 1
    if new != code:
        CODE.write_text(new, encoding='utf-8', newline='\n')
        print('updated', CODE.relative_to(ROOT))
    return 0


if __name__ == '__main__':
    sys.exit(main())
