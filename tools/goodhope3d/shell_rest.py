"""Step 9: small faces of the building that step 1 took for hidden although one can see them: the ends of window sills,
railings and louvres, narrow ledges. Needs the furnished floor. Run shell_pack.py again afterwards, it adds them.

A face is seen when, from some spot on it, a ray finds its way out between the building and its furnished rooms.

It also turns round the faces that the approved building has inside out, above all the edges of its window and door openings,
and closes the roof where that building leaves it open. `shell_rest.py turned` and `shell_rest.py roof` make only these again."""
import sys

import bpy  # noqa: F401  (mathutils needs it)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from common import *  # first: it tells Python where the parts of the mockups are
import lightbake
import outside
from bl import mesh
from shell_light import corners

KEYS = ('P', 'N', 'mat', 'r', 'js', 'part')
WALLS = ('greywall', 'white', 'tan', 'ochre', 'soffit', 'batten', 'slate', 'darkglass')
LEAVE = ('letters', 'lamp', 'glass', 'smoke', 'blueglass', 'darkglass', 'concrete')  # made in another way, or a corner of a large face


def tree(P):
    return BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())


def turned(small, rays=24):
    """Larger faces of the walls that are still missing, the right way round. The materials of the approved building have two
    sides, so nobody noticed that the edges of its openings face into the wall; step 1 took them for hidden. The furnished
    floor has its own edges round windows and doors: `storey` says which floor they stand on, -1 = none of these. Last: do they
    get light of their own? The others continue a wall that is there, and take its light. `small` = what missed() found.
    Some that step 1 did take are inside out too; shell_pack.py leaves these out when it gets the right one from here."""
    raw, names = load('raw_building'), np.array([m.replace('gh_', '') for m in undump('raw_building')])
    P, K, mat = raw['P'].astype('f8'), np.concatenate([load('shell_building')['P'], small['P']]).astype('f8'), names[raw['mat']]
    (n, a), kn = face_normals(P), face_normals(K)[0]
    R = load('rooms')['P'].astype('f8')
    everything, before = tree(np.concatenate([P, roof()['P']] + [R + [0, 0, .6 + 3.05 * k] for k in range(5)])), tree(K)
    B = np.array([[i + .12, j + .12, 4 - i - j + .12] for i in range(5) for j in range(5 - i)])
    B /= B.sum(1, keepdims=True)
    D = np.random.default_rng(3).normal(size=(rays, 3))
    D = [Vector(d) for d in (D / np.linalg.norm(D, axis=1, keepdims=True)).tolist()]
    place = lambda P: [tuple(sorted(map(tuple, t))) for t in np.round(P, 3).tolist()]  # the same for both sides of a face
    kept, found = set(place(K)), []
    for i in np.flatnonzero(np.isin(mat, WALLS) & (a > 1.5e-3)):
        spots = (B @ P[i]).tolist()
        there = np.array([[any((kn[j] @ n[i]) * side > .999 for _, _, j, _ in before.find_nearest_range(p, .0012)) for side in (1, -1)] for p in spots]).mean(0) > .5
        if there.all():
            continue
        out = np.zeros((2, len(spots)))  # how open it is in front of each spot, on both sides
        for e, side in enumerate((1, -1)):
            ni = Vector((n[i] * side).tolist())
            out[e] = [np.mean([everything.ray_cast(Vector(p) + ni * .0015, d if d.dot(ni) > 0 else -d, 80.)[0] is None for d in D]) for p in spots]
        for e, side in enumerate((1, -1)):
            seen = (out[e] > 0).mean()
            if there[e] or seen < .05 or seen * a[i] < 2e-4:
                continue
            if there[1 - e] and (e == 0 or place(P[i:i + 1])[0] not in kept or out[1].mean() < 1.5 * out[0].mean()):
                continue  # another part touches it here, or it is there already and shows its right side
            found.append((i, side))
            if not there.any():
                break
    i, side = np.array(found).T
    d, back = {k: raw[k][i] for k in KEYS}, side < 0
    for k in ('P', 'N', 'js'):
        d[k][back] = d[k][back][:, ::-1]
    d['N'][back] *= -1
    edge = back & np.isin(mat[i], ('greywall', 'white', 'tan'))
    log('faces turned round', int(back.sum()), 'others', int((~back).sum()), {m: int((mat[i] == m).sum()) for m in np.unique(mat[i])}, 'edges of openings', int(edge.sum()))
    storey = np.floor((P[i][..., 2].mean(1) - .59) / 3.05).astype(int)
    return d, np.where(edge & (storey < 5), storey, -1), back


def missed():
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
    return {k: raw[k][good] for k in KEYS}


def roof(cell=.28):
    """Pieces of roof that the approved building does not have: over the two bays on the left, whose parapets stand in front of
    the slab, in the gaps between the slab and the side walls, and at the sides of the staircase tower's top. From above one
    would look down into the building."""
    top, low, wide, deep = 15.72, 15.605, 29., 15.9  # height of the slab beside them and of the side walls; size of the building
    P, colours = [], []

    def piece(o, u, v, both=False, colour='concrete'):
        """rectangle from corner o along u and v, seen from the side of u x v, in small cells so that light can change across it;
        given for the back on the left, and made for the front too, `both`: also on the right"""
        o, u, v = (np.array(a, 'f8') for a in (o, u, v))
        a, b = (max(1, int(np.ceil(np.linalg.norm(k) / cell))) for k in (u, v))
        q = np.array([[[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]] for i in range(a) for j in range(b)], 'f8').reshape(-1, 3, 2) / [a, b]
        t = o + q[..., :1] * u + q[..., 1:] * v
        for front in (False, True):
            for right in (False, True)[:1 + both]:
                m = t.copy()
                if front:
                    m[..., 1] = deep - m[..., 1]
                if right:
                    m[..., 0] = wide - m[..., 0]
                P.append(m[:, ::-1] if front != right else m)
                colours.extend([colour] * len(m))

    piece([3.24, 14.2, top], [3.31, 0, 0], [0, 1.4, 0])                        # over the bay
    piece([3.24, 15.6, top], [.36, 0, 0], [0, .3, 0])
    piece([3.6, 15.6, top], [2.95, 0, 0], [0, 0, .394], colour='white')        # its parapet down to the roof
    piece([3.6, 15.9, top], [0, -.3, 0], [0, 0, .394], colour='white')
    piece([.05, 14.2, top], [3.19, 0, 0], [0, .06, 0], both=True)              # beside the slab of the upper balcony
    piece([.18, 9.6, low], [.12, 0, 0], [0, 3.68, 0], both=True)               # along the side walls: behind the parapet ...
    piece([0, 13.28, low], [.3, 0, 0], [0, .98, 0], both=True)                 # ... and where it ends
    piece([12.02, 7.95, 19.667], [0, 0, .103], [0, 6.75, 0], colour='ochre')   # the tower
    piece([16.39, 14.7, 19.667], [0, 0, .103], [0, -6.75, 0], colour='ochre')
    P = np.concatenate(P)
    n, a = face_normals(P)
    N = np.repeat(n[:, None], 3, 1)
    log('roof', len(P), 'faces', a.sum().round(1), 'm2')
    names, raw = [m.replace('gh_', '') for m in undump('raw_building')], load('raw_building')
    return dict(P=P.astype('f4'), N=N.astype('f4'), mat=np.array([names.index(c) for c in colours], raw['mat'].dtype), r=np.full(len(P), .5, 'f4'),
                js=np.zeros((len(P), *raw['js'].shape[1:]), raw['js'].dtype), part=np.full(len(P), raw['part'].max() + 1, raw['part'].dtype))


def lit(top, *parts):
    """light at the corners of these faces, with the roof closed"""
    outside.build(rooms=False, cars=False)
    mesh('roof', top['P'].reshape(-1, 3), np.arange(len(top['P']) * 3).reshape(-1, 3), bpy.data.materials['gh_concrete'], smooth=False)  # it also keeps the dark inside of the building away
    for d in parts:
        at, up, inv = corners(d['P'].astype('f8'), d['N'], np.ones(len(d['P']), bool))
        light = lightbake.without_sunlight(at, up, 256)
        log(len(d['P']), 'faces, light', light.min().round(3), light.mean(0).round(3), light.max().round(3))
        yield light[inv].reshape(-1, 3, 3)


if __name__ == '__main__':
    only = sys.argv[1:]
    old = load('shell_rest') if only else None
    before = lambda q: {k: old[k][q] for k in KEYS}
    small = before(~old['known'] & ~old['turned']) if only else missed()
    if only and 'turned' not in only:
        q = old['turned']
        wrong, storey, own = before(q), old['storey'][q], old['known'][q]
    else:
        wrong, storey, own = turned(small)
    more = roof()
    light = list(lit(more, wrong, more))
    a, b, c = len(small['P']), len(wrong['P']), len(more['P'])
    save('shell_rest', **{k: np.concatenate([small[k], wrong[k], more[k]]) for k in KEYS}, light=np.concatenate([np.zeros((a, 3, 3), 'f4'), *light]),
         known=np.r_[np.zeros(a, bool), own, np.ones(c, bool)], turned=np.repeat([False, True, False], [a, b, c]), storey=np.r_[np.full(a, -1), storey, np.full(c, -1)])
