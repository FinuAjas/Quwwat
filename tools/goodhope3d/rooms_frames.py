"""Step 11b: the window frames as one sees them from the rooms (after rooms_light.py).

The building's own frames carry the light of the outside, and what only shows from inside is left out of them. Here is the
half in front of the glass once more, with the light of the furnished rooms, on the storey in the middle.

    python rooms_frames.py 768        samples per corner -> work/rooms_frames.npz
"""
import sys

import bpy
import numpy as np
from common import *
import lightbake
import rooms_light
from rooms_pack import zone
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shell import stage
from shell_light import corners

Z0 = rooms_light.Z0
GROW = .001  # they lie this much in front of the building's own frames


def frames():
    """the frames' faces in front of the glass: points and normals in the coordinates of the storey"""
    w = stage()
    w.building()
    d, names = harvest([o for o in bpy.data.collections['site'].objects if o.type == 'MESH' and o.name.startswith('building')])
    P, N = d['P'].astype('f8') - [0, 0, Z0], d['N'].astype('f8')
    c = P.mean(1)
    q = (d['mat'] == names.index('gh_frame')) & (c[:, 2] > 0) & (c[:, 2] < 3.05)
    P, N, c = P[q], N[q], c[q]
    _, group = connected_components(cKDTree(c[:, :2]).sparse_distance_matrix(cKDTree(c[:, :2]), .35))
    outP, outN = [], []
    for g in range(group.max() + 1):
        k = group == g
        p, n = P[k].copy(), N[k]
        lo, hi = p.reshape(-1, 3).min(0), p.reshape(-1, 3).max(0)
        a = int(np.argmin((hi - lo)[:2]))  # the direction one looks through
        mid = (lo + hi) / 2
        way = np.sign(mid[a] - (14.5 if a == 0 else 7.95))  # to the outside
        t = p[..., a] * way
        glass = np.median(t)
        flat = face_normals(p)[0]
        p[..., a] = np.minimum(t, glass) * way
        ok = (flat[:, a] * way < .5) & (face_normals(p)[1] > 2e-6)
        outP.append((p + n * GROW)[ok])
        outN.append(n[ok])
    log(group.max() + 1, 'windows and doors,', sum(map(len, outP)), 'of', len(P), 'faces')
    return np.concatenate(outP), np.concatenate(outN)


if __name__ == '__main__':
    P, N = frames()
    cp, cn, inv = corners(P, N, np.ones(len(P), bool))
    log(len(cp), 'corners')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    w = rooms_light.closed()
    z = zone(cp + cn * .08)
    light, spp = np.zeros((len(cp), 3), 'f4'), int(sys.argv[1])
    for k, box in enumerate(rooms_light.ZONES):
        q = np.flatnonzero(z == k)
        if not len(q):
            continue
        rooms_light.only(w, box)
        p = cp[q] + [0, 0, Z0]
        light[q] = lightbake.bake(p, cn[q], spp, ('INDIRECT',), clamp=6.)
        lightbake.sun_and_sky(False, True)
        light[q] += lightbake.bake(p, cn[q], spp, ('DIRECT',), clamp=6.)
        lightbake.sun_and_sky(True, True)
    seen = light[inv].reshape(len(P), -1).max(1) > 1e-3
    log('seen from the rooms', int(seen.sum()), 'of', len(P), 'faces')
    save('rooms_frames', P=P[seen].astype('f4'), N=N[seen].astype('f4'), light=light[inv].reshape(-1, 3, 3)[seen])
