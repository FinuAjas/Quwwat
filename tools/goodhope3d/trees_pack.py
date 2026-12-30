"""The big trees around the plot -> public/goodhope3d/trees.bin, in the format of src/hero/forest.js."""
import json

import numpy as np
from common import *

FOREST = os.path.join(HERE, '..', '..', 'public', 'live3d', 'trees', '128', 'trees.json')


BACK = np.array([41., 32.]), np.array([16.6, 13.4])  # camera of the back view and the point it looks at


def in_the_way(x, y):
    """a tree of the ring right in front of the back view's camera"""
    d, f = np.array([x, y]) - BACK[0], (BACK[1] - BACK[0]) / np.linalg.norm(BACK[1] - BACK[0])
    return 0 < d @ f < 9 and abs(d[0] * f[1] - d[1] * f[0]) < 4


def main():
    kinds = [t['name'] for t in json.load(open(FOREST))['trees']]
    g, r = load('garden'), load('ring')
    rng = np.random.default_rng(4)
    rows = []
    for name in kinds:
        for src in (g, r):
            for M in src.get(name, ()):
                k = np.linalg.norm(M[:3, 2])
                x, y, z = M[:3, 3]
                if src is r and in_the_way(x, y):
                    continue
                rows.append((x, z, -y, k, kinds.index(name)))
    a = np.array(rows)
    n = len(a)
    a = a[np.argsort(np.hypot(a[:, 0] - 14, a[:, 2] + 6))]
    pos = np.stack([a[:, 0] * 40, a[:, 1] * 100, a[:, 2] * 40], -1).round().astype('<i2')
    size = np.clip(a[:, 3] * 80, 1, 255).round().astype('u1')
    kind = (a[:, 4].astype(int) | (rng.integers(0, 2, n) << 7)).astype('u1')
    vary = lambda s: np.clip(rng.normal(0, s, n) * 32 + 128, 0, 255).round().astype('u1')
    with open(os.path.join(PUBLIC, 'trees.bin'), 'wb') as f:
        f.write(np.uint32(n).tobytes() + pos.tobytes() + size.tobytes() + kind.tobytes() + vary(.9).tobytes() + vary(.9).tobytes())
    log(n, 'trees,', {k: int((a[:, 4] == i).sum()) for i, k in enumerate(kinds)})


if __name__ == '__main__':
    os.makedirs(PUBLIC, exist_ok=True)
    main()
