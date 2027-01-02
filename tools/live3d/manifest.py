#!/usr/bin/env python3
"""
Writes the download list of the 3D scene (names and sizes, and the scene's own code) into src/hero/prefetch.js, and checks it.
Models that gzip makes clearly smaller also get a packed copy, <name>.gz: that is what visitors download.

    python tools/live3d/manifest.py            # after adding, removing or replacing a file in public/live3d or a module in src/hero
    python tools/live3d/manifest.py --check    # only compare; exit code 1 when the list is out of date

Three lists: files for everyone, for every tier but low ("full") and only for the tier low ("small").
"""
import gzip
import json
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIVE = ROOT / 'public' / 'live3d'
CODE = ROOT / 'src' / 'hero' / 'prefetch.js'

FULL = re.compile(r'^(plants/(trees\.|bark)|ground-(light|valley)\.webp|sky/sky-horizon\.webp)')
SMALL = re.compile(r'^(ground-(light|valley)|sky/sky-horizon)-small\.webp')
LATER = re.compile(r'^(people-near\.|cars-near\.|trees/128/|details-(play|stage)|surface/(prints(-small)?|blossoms)\.webp)')  # fetched once the scene is on screen (people.js, forest.js, details.js, cars.js)
IMPORT = re.compile(r"^\s*(?:import\s*(?:[^;'\"]*?\sfrom\s*)?|export\s*[^;'\"=]*?\sfrom\s*)['\"](\.[^'\"]+\.js)['\"]", re.M)
MODEL = re.compile(r'\.(glb|bin)$')  # hosts compress .json themselves; pictures are compressed already


def packed(write=False, folder=LIVE):
    """{name: bytes} of the packed copies. With `write` they are brought up to date, otherwise a wrong one raises SystemExit."""
    out = {}
    for path in sorted(p for p in folder.rglob('*') if p.is_file() and MODEL.search(p.name)):
        raw, copy, name = path.read_bytes(), path.with_name(path.name + '.gz'), path.relative_to(folder).as_posix()
        small = gzip.compress(raw, 9, mtime=0)
        if len(small) > min(0.9 * len(raw), len(raw) - 30 * 1024):  # not worth a second file
            continue
        if copy.exists() and gzip.decompress(copy.read_bytes()) == raw:
            out[name] = copy.stat().st_size
            continue
        if not write:
            raise SystemExit(f'OUT OF DATE: {name}.gz — run {sys.argv[0]}')
        copy.write_bytes(small)
        out[name] = len(small)
        print(f'packed {name}: {len(raw) / 1024:.0f} -> {len(small) / 1024:.0f} KB')
    for copy in folder.rglob('*.gz'):
        if copy.relative_to(folder).as_posix()[:-3] not in out:
            if not write:
                raise SystemExit(f'OUT OF DATE: {copy.name} belongs to no file — run {sys.argv[0]}')
            copy.unlink()
    return out


def modules(entry, swap={}):
    """`entry` (a path in src/) and every module it imports, the nearest first. `swap`: what the page's import map puts in place of a module."""
    found, todo = [], [entry]
    while todo:
        name = swap.get(todo[0], todo[0])
        todo.pop(0)
        if name in found:
            continue
        found.append(name)
        todo += [posixpath.normpath(posixpath.join(posixpath.dirname(name), other)) for other in IMPORT.findall((ROOT / 'src' / name).read_text(encoding='utf-8'))]
    return found


def with_modules(code, names, tag='modules'):
    return re.sub(rf'(<{tag}> \*/).*?(/\* </{tag}>)', lambda m: m[1] + ', '.join(f"'{name}'" for name in names) + m[2], code, flags=re.S)


def lists(copies):
    out = {'all': {}, 'full': {}, 'small': {}}
    for path in sorted(LIVE.rglob('*')):
        name = path.relative_to(LIVE).as_posix()
        if not path.is_file() or LATER.match(name) or path.suffix == '.gz':
            continue
        kind = 'full' if FULL.match(name) else 'small' if SMALL.match(name) else 'all'
        out[kind][name] = max(1, round(copies.get(name, path.stat().st_size) / 1024))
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
    copies = packed(write='--check' not in sys.argv)
    found = lists(copies)
    new = re.sub(r'  // <files>.*?// </files>', lambda _: block(found), code, flags=re.S)
    names = ''.join(f"  '{name}',\n" for name in copies)
    new = re.sub(r'  // <packed>.*?  // </packed>', lambda _: f'  // <packed>\n{names}  // </packed>', new, flags=re.S)
    new = with_modules(new, [name.removeprefix('hero/') for name in modules('hero/app.js')])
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
