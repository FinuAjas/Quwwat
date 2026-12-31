"""Step 9: small faces of the building that step 1 took for hidden although one can see them: the ends of window sills,
railings and louvres, narrow ledges. Needs the furnished floor. Run shell_pack.py again afterwards, it adds them.

A face is seen when, from some spot on it, a ray finds its way out between the building and its furnished rooms."""
import bpy  # noqa: F401  (mathutils needs it)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from common import *

LEAVE = ('letters', 'lamp', 'glass', 'smoke', 'blueglass', 'darkglass', 'concrete')  # made in another way, or a corner of a large face


def tree(P):
    return BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())


if __name__ == '__main__':
    raw, kept = load('raw_building'), load('shell_building')
    names, names2 = np.array(undump('raw_building')), np.array(undump('shell_building'))
    P, K, mat = raw['P'].astype('f8'), kept['P'].astype('f8'), names[raw['mat']]
    same = lambda P, m: [tuple(v) for v in np.c_[np.round(P.reshape(-1, 9), 4), m].astype(str).tolist()]
    there = set(same(K, names2[kept['mat']]))
    n, a = face_normals(P)
    kn, _ = face_normals(K)
    ask = np.flatnonzero(np.array([k not in there for k in same(P, mat)]) & (a > 5e-6) & ~np.isin([m.replace('gh_', '') for m in mat], LEAVE))
    log('left out by step 1', len(ask))
    R = load('rooms')['P'].astype('f8')
    everything, before = tree(np.concatenate([P] + [R + [0, 0, .6 + 3.05 * n_] for n_ in range(5)])), tree(K)
    B = np.array([[i + .12, j + .12, 6 - i - j + .12] for i in range(7) for j in range(7 - i)])  # spots all over the triangle
    B /= B.sum(1, keepdims=True)
    D = np.random.default_rng(3).normal(size=(8, 3))
    D = [Vector(d) for d in (D / np.linalg.norm(D, axis=1, keepdims=True)).tolist()]
    good = []
    for i in ask:
        ni, seen, twin = Vector(n[i].tolist()), 0, 0
        for p in (B @ P[i]).tolist():
            o = Vector(p) + ni * .0015
            seen += any(everything.ray_cast(o, d if d.dot(ni) > 0 else -d, 80.)[0] is None for d in D)
            twin += any(kn[j] @ n[i] > .999 for _, _, j, _ in before.find_nearest_range(p, .0006))  # another face in the same place
        share = seen / len(B)
        if share > .1 and share * a[i] > 1e-4 and twin < len(B) * .3:
            good.append(i)
    good = np.array(good)
    log('of these one sees', len(good), {m: int((mat[good] == m).sum()) for m in np.unique(mat[good])})
    save('shell_rest', **{k: raw[k][good] for k in ('P', 'N', 'mat', 'r', 'js', 'part')})
