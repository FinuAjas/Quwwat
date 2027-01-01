"""Step 15: still pictures of the finished live page -> public/assets/images/good-hope/3d.

{name}.webp and {name}-mobile.webp (upright) are shown while the model loads and where 3D is not possible; thumb-{name}.webp
are the buttons of the bar at the bottom. The local server must run (python serve.py). Names on the command line: only these.
THREE_DIR = folder of the npm package three, when its CDN cannot be reached.
"""
import glob
import subprocess

from common import *
from PIL import Image

OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'images', 'good-hope', '3d')
SIZE = {'wide': (1920, 1080), 'upright': (1170, 2532)}  # upright: as many pixels as phones have
THUMB = (336, 197)  # three times the size it is shown at


def main():
    only = [a for a in sys.argv[1:] if a != 'write']
    if 'write' not in sys.argv:
        subprocess.run(['node', os.path.join(HERE, 'stills.cjs'), WORK, *only], check=True)
    for f in sorted(glob.glob(os.path.join(WORK, 'still_*_*.png'))):
        name, shape = os.path.basename(f)[6:-4].rsplit('_', 1)
        if only and name not in only:
            continue
        im = Image.open(f).convert('RGB')
        im.resize(SIZE[shape], Image.LANCZOS).save(os.path.join(OUT, name + ('' if shape == 'wide' else '-mobile') + '.webp'), quality=82 if shape == 'wide' else 68, method=6)
        if shape == 'wide':
            w = round(im.height * THUMB[0] / THUMB[1])
            at = (im.width - w) // 2
            im.crop((at, 0, at + w, im.height)).resize(THUMB, Image.LANCZOS).save(os.path.join(OUT, f'thumb-{name}.webp'), quality=80, method=6)
        log(name, shape)


if __name__ == '__main__':
    main()
