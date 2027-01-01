"""raw/people/*.npz -> raw/people_src.bin/.json : one entry per body, cleaned up (mockups/lib/tidy.py), with the colours of all its outfits
usage: people_prep.py [names of bodies...]"""
from live_paths import *
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree
from tidy import Store, prepare

D = LIVE
P = D + 'raw/people/'
files = sorted(f[:-4] for f in os.listdir(P) if f.endswith('.npz'))
bases = [f for f in files if '.' not in f]
if len(sys.argv) > 1:
    bases = [b for b in bases if b in sys.argv[1:]]


def outside(v, q, n):
    """how many of the points v lie outside the cloth with the points q and normals n"""
    d, i = cKDTree(q).query(v)
    return int((((v - q[i]) * n[i]).sum(1) > -.003).sum())


J, store = {}, Store()
for b in bases:
    z = np.load(P + b + '.npz', allow_pickle=True)
    pos, nor, tri, mat, lab = (z[k] for k in ('pos', 'nor', 'tri', 'mat', 'lab'))
    alpha = z['alpha'][:, 0] if 'alpha' in z.files else np.ones(len(pos))
    outfits = [f for f in files if f.split('.')[0] == b]
    C = [np.load(P + f + '.npz')['alb'] if f != b else z['alb'] for f in outfits]
    # feet of women who sit in a long skirt: smaller, so that the shoes stay inside it
    sh = np.unique(tri[mat == [str(l) for l in lab].index('shoe')]) if 'shoe' in [str(l) for l in lab] else []
    hem = [q for q, l in enumerate(lab) if str(l).startswith(('ab', 'silk')) and (mat == q).any()]
    if b in ('s_f1', 's_f2', 's_f3'):
        ids = np.unique(tri[mat == hem[0]])
        ids = ids[:len(ids) // 2]
        ids = ids[pos[ids][:, 2] < .25]
        was = outside(pos[sh], pos[ids], nor[ids])
        for side in (pos[sh][:, 0] > 0, pos[sh][:, 0] <= 0):
            i = sh[side]
            m = np.array([pos[i][:, 0].mean(), pos[i][:, 1].max() - .02, .045])
            pos[i] = m + (pos[i] - m) * [.62, .55, .62]
        print('  shoe points outside the skirt', was, '->', outside(pos[sh], pos[ids], nor[ids]))
    cuff = (lambda p: p[:, 2] < np.where(p[:, 1] < -.15, .135, .100)) if b == 'w_push' else None  # her front shoe has no upper
    p = prepare(b, pos, nor, tri, mat, lab, z['ao'], alpha, C, cuff)
    J[b] = store.body(p, outfits)
    print(b, 'tris', len(tri), '->', len(p['tri']), 'verts', len(p['pos']), 'outfits', len(outfits), {int(k): int((p['kinds'] == k).sum()) for k in np.unique(p['kinds'])}, flush=True)
open(D + 'raw/people_src.bin', 'wb').write(b''.join(store.parts))
json.dump(J, open(D + 'raw/people_src.json', 'w'))
