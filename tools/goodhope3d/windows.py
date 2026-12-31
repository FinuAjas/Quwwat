"""Step 13: what one sees through the windows from outside -> windows.webp (rooms), curtains.webp.

The finished live rooms are photographed in a browser (windows.cjs), so the local server must run (python serve.py) and
steps 9 to 12 must be done. src/goodhope/windows.js shows the pictures behind the window frames. `windows.py 29` makes only
the picture of opening 29 of the list in windows.js again.
"""
import json
import subprocess

import numpy as np
from common import *
from PIL import Image


def main():
    subprocess.run(['node', os.path.join(HERE, 'windows.cjs'), WORK, *sys.argv[1:]], check=True)
    size = json.load(open(os.path.join(WORK, 'windows.json')))
    for kind, name, q in (('rooms', 'windows', 80), ('cloth', 'curtains', 82)):
        w, h = size[kind]
        im = Image.fromarray(np.fromfile(os.path.join(WORK, f'windows_{kind}.rgba'), 'u1').reshape(h, w, 4))
        for half in (False, True):
            a = im.resize((w // 2, h // 2), Image.BOX) if half else im
            f = os.path.join(PUBLIC, name + ('-small' if half else '') + '.webp')
            (a if kind == 'cloth' else a.convert('RGB')).save(f, quality=q, method=6, **(dict(exact=True, alpha_quality=80) if kind == 'cloth' else {}))
            log(os.path.basename(f), a.size, os.path.getsize(f) // 1024, 'KB')


if __name__ == '__main__':
    main()
