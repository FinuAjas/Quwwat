"""Step 9: walls of which only one half had its light in the light picture. Needs shell_rest.py and backstairs.py stairs. Run
shell_pack.py again afterwards.

A wall is a rectangle of two triangles. Where step 1 took one of them for hidden and shell_rest.py found it again, this half got
its light at the corners only, and a slanted edge ran across the wall, lighter on one side of it than on the other. Here such
halves get a place of their own in the light picture, beside the rest of their wall. Walls that are seen from both sides keep
their side in the picture although shell_rest.py adds the other one. Five narrow faces are made anew in small cells, because
light at their four corners is not enough: these corners stand in the walls beside them, and the faces were black."""
import sys

import numpy as np
import charts
from common import *

KEYS = ('P', 'N', 'r', 'js', 'part')
CELL = .2
#        corner, one side, the other side (one looks at it from where these turn left), material, take the faces away that look the other way too
CELLS = (((12.02, 1.2, 3.42), (0, .4, 0), (4.37, 0, 0), 'soffit', True),     # below the beam over the front door ...
         ((12.02, 14.3, 3.42), (0, .4, 0), (4.37, 0, 0), 'soffit', True),    # ... and over the back door
         ((14.35, 1.55, .6), (1.75, 0, 0), (0, .1, 0), 'ochre', True),       # the thresholds of these doors
         ((14.35, 14.25, .6), (1.75, 0, 0), (0, .1, 0), 'ochre', True),
         ((16.39, 11.7, 15.85), (5.745, 0, 0), (0, 0, .95), 'white', False))  # the front of the low wall on the roof

place = lambda P: [tuple(sorted(map(tuple, t))) for t in np.round(np.asarray(P, 'f8'), 3).tolist()]  # the same for both sides of a face
short = lambda names: np.array([m.replace('gh_', '').split('.')[0] for m in names])


def halves(d, names, a, q, mats):
    """-> numbers of faces of shell_rest.npz, and for each the number of a face in the light picture whose wall it continues"""
    P, Q = d['P'][a['flat']].astype('f8'), q['P'].astype('f8')
    (n, _), (m, size), own = face_normals(P), face_normals(Q), names[d['mat'][a['flat']]]
    edge = lambda T, i: tuple(sorted((tuple(T[i]), tuple(T[(i + 1) % 3]))))
    there, out = {}, []
    for t, T in enumerate(np.round(P / .002).astype(int).tolist()):
        for i in range(3):
            there.setdefault(edge(T, i), []).append(t)
    for j in np.flatnonzero(size > .012):
        T = np.round(Q[j] / .002).astype(int).tolist()
        for t in (t for i in range(3) for t in there.get(edge(T, i), [])):
            if n[t] @ m[j] > .999 and own[t] == mats[q['mat'][j]]:
                out.append((j, t))
                break
    return np.array(out).reshape(-1, 2).T


def places(L, P, t, area, Q):
    """corners of the faces Q in the picture, on the same scale as face t of each of these walls"""
    A, c, out = P[t], L['corner'][t], []
    for a, c, q in zip(A, c, Q):
        st = np.linalg.solve(np.stack([a[1] - a[0], a[2] - a[0], np.cross(a[1] - a[0], a[2] - a[0])], 1), (q - a[0]).T)[:2]
        out.append(c[0] + st.T @ (c[1:] - c[0]))
    return np.array(out)


def pixels(L, P, t, area, corner, inset=.010):
    """the pixels that these faces need and that have no light yet: their numbers and places in space"""
    n = len(L['used'])
    best, u, v = np.full(n, 1e18), np.zeros(n), np.zeros(n)
    w, h = L['size'].T
    charts._cover(corner - L['at'][area][:, None] - .5, area, L['off'], w, h, best, u, v)
    k = np.flatnonzero((best < 4.5) & ~L['used'])
    i = L['own'][k]
    m = np.minimum(inset / L['step'][i], .45)
    c = np.stack([np.clip(u[k], m[:, 0], w[i] - 1 - m[:, 0]), np.clip(v[k], m[:, 1], h[i] - 1 - m[:, 1])], -1) + L['at'][i] + .5
    which = dict(zip(area.tolist(), t.tolist()))
    out = np.zeros((len(k), 3))
    for a in np.unique(i):
        f, q = which[a], i == a
        e = L['corner'][f][1:] - L['corner'][f][0]
        st = np.linalg.solve(e.T, (c[q] - L['corner'][f][0]).T)
        out[q] = P[f][0] + st.T @ (P[f][1:] - P[f][0])
    return k, out


def cells(o, u, v, size=CELL):
    """rectangle from corner o along u and v in small squares"""
    o, u, v = (np.array(a, 'f8') for a in (o, u, v))
    a, b = (max(1, int(np.ceil(np.linalg.norm(k) / size))) for k in (u, v))
    q = np.array([[[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]] for i in range(a) for j in range(b)], 'f8').reshape(-1, 3, 2) / [a, b]
    return o + q[..., :1] * u + q[..., 1:] * v


def inside(P, N, o, u, v, both, near=.002):
    """faces that lie in this rectangle"""
    o, u, v = (np.array(a, 'f8') for a in (o, u, v))
    n, lo, hi = np.cross(u, v) / np.linalg.norm(np.cross(u, v)), np.minimum(o, o + u + v) - near, np.maximum(o, o + u + v) + near
    look = np.asarray(N, 'f8')[:, 0] @ n
    return ((P > lo) & (P < hi)).all((1, 2)) & ((np.abs(look) if both else look) > .99)


def main(spp=1024):
    import bpy
    from mathutils.bvhtree import BVHTree
    import backstairs
    import lightbake
    import outside
    from shell_light import buried, corners
    d, a, q = load('shell_building'), load('light_building'), load('shell_rest')
    names, mats = short(undump('shell_building')), short(undump('raw_building'))
    L = {k[2:]: v for k, v in a.items() if k.startswith('L_')}
    flat = np.flatnonzero(a['flat'])
    P, area = d['P'][flat].astype('f8'), np.unique(charts.islands(d['P'].astype('f8'))[flat], return_inverse=True)[1].ravel()
    j, t = halves(d, names, a, q, mats)
    corner = places(L, P, t, area[t], q['P'][j].astype('f8'))
    ok = ((corner > L['at'][area[t]][:, None] - .5) & (corner < (L['at'] + L['size'])[area[t]][:, None] + .5)).all((1, 2))  # not where nobody looks at the wall
    j, t, corner = j[ok], t[ok], corner[ok]
    k, pos = pixels(L, P, t, area[t], corner)
    log('halves that join their wall', len(j), 'of', len(ok), ';', round(float(face_normals(q['P'][j])[1].sum()), 2), 'm2, pixels', len(k))
    # seen from both sides: the face in the picture stays where others of its wall do
    turned = dict(zip(place(q['P'][q['turned']]), q['N'][q['turned']][:, 0]))
    wrong = np.array([p in turned and turned[p] @ n < 0 for p, n in zip(place(P), d['N'][flat][:, 0])])
    stay = np.flatnonzero(wrong & ~np.array([wrong[area == i].all() for i in area]))
    log('faces that stay in the picture although their other side is seen too', len(stay), place(P[stay]))
    new = [cells(*c[:3]) for c in CELLS]
    C, kind = np.concatenate(new), np.repeat([list(names).index(c[3]) for c in CELLS], [len(n) for n in new])
    N = np.repeat(face_normals(C)[0][:, None], 3, 1)
    at, up, inv = corners(C, N, np.ones(len(C), bool))
    w = outside.build()
    backstairs.refit(w)
    raw = [o for o in bpy.data.objects if o.type == 'MESH' and (o.name.startswith(('building', 'stairs_')) or 'bwall' in o.name or 'white' in o.name or 'kerb' in o.name)]
    solid, _ = harvest(raw)
    bv = BVHTree.FromPolygons(solid['P'].reshape(-1, 3).tolist(), np.arange(len(solid['P']) * 3).reshape(-1, 3).tolist())
    n = L['nor'][k]
    spots, ways = np.concatenate([pos + n * .004, at]), np.concatenate([n, up])
    hid = buried(bv, spots, ways)
    e = np.zeros((len(spots), 3), 'f4')
    e[~hid] = lightbake.without_sunlight(spots[~hid], ways[~hid], spp)
    a, b = e[:len(k)], e[len(k):]
    log('pixels inside walls', int(hid[:len(k)].sum()), 'mean light', a[~hid[:len(k)]].mean(0).round(3), '; cells', len(C), 'corners inside walls', int(hid[len(k):].sum()), 'mean light', b[~hid[len(k):]].mean(0).round(3))
    save('halves', at=k, pos=pos, light=a, hid=hid[:len(k)], join=j, corner=corner, area=area[t], mat=np.array([list(names).index(mats[m]) for m in q['mat'][j]]), stay=P[stay],
         **{key: q[key][j] for key in KEYS}, cellP=C.astype('f4'), cellN=N.astype('f4'), cellmat=kind, cellLight=b[inv].reshape(-1, 3, 3), cellHid=hid[len(k):][inv].reshape(-1, 3))


if __name__ == '__main__':
    main(*map(int, sys.argv[1:]))
