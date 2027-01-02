"""Steps 9 and 11: the back of the building, where the approved model had loose ends -> backstairs.npz, backbay.npz (work
folder)

    python backstairs.py stairs      the second staircase with its light, and new light on the walls round it
    python backstairs.py bay         the place behind the lift shaft and the passage to it, on the ground floor and on the floors above

The second staircase, open at the back, stands where flat D has no sit-out. As on the owner's floor plan one flight goes up
along the wall from the passage beside the lift and a second one comes back on the outside; both stay behind the parapets,
and the slabs above get an opening for them. Behind the lift shaft the lobby had neither floor nor ceiling, and on the
ground floor, where the glass door stands further in, its passage came out through the door. shell_pack.py (stairs),
balconies.py, rooms_pack.py and walkmap.py put these parts in place of the old ones (`carve`)."""
import re
import sys

import numpy as np
from common import *  # first: it tells Python where the parts of the mockups are

RISE, TREAD = 3.05 / 20, .25
X0 = 17.35                    # where the flight by the wall starts and the outer one arrives
XL, XE = X0 + 9 * TREAD, 20.55  # the landing half way up
INNER, OUTER = (13.255, 14.09), (14.17, 14.985)  # y of the two flights
WALL, PARAPET = 13.25, 15.02  # what they stand between: the wall of the flat, the inner face of the parapet
DOWN, NOSE = .14, .022        # the sloping underside, measured straight down from the inner corners of the steps; how far a step reaches over the one below
SLAB = -.67                   # height of the lowest part of a slab, seen from the floor on it
LIFT, FRONT, DOOR, SIDE, LOW = 13.44, 14.69, 14.185, (12.36, 16.24), 2.37  # the bay: back of the lift shaft, glass front, inner side of the door on the ground floor, its ends, its ceiling
WELL = ((12.5, 1.62), (15.03, 5.75))  # where the main stairs go down: on the ground floor there is nothing to go down to
LAMPS = ((15.82, 13.8), (13.75, 13.8))  # the design has the first one, but above the lower ceiling, where nobody saw it
MATS = ['soffit', 'step', 'black', 'ochre', 'greywall', 'wall', 'lobbytile', 'ceiling', 'white', 'down']  # the first five belong to the building, the others to the lobby (names of its materials)
F = lambda n: .6 + 3.05 * n
HOLES = [box for n in (1, 2, 3, 4) for box in (((X0, WALL - .01, F(n) + SLAB), (XE, PARAPET - .0005, F(n) + .001)),  # openings in the slabs ...
                                               ((16.25, WALL - .01, F(n) + .0005), (16.41, 14.42, F(n) + 1.05)))]  # ... and in the railing, which ran across the way from the lobby to the stairs
KEEP = ('greywall', 'ochre')  # not in these walls
OLD_STAIRS = ((16.38, WALL + .03, -2.), (20.42, 15.75, 3.2))  # what the furnished floor has in these places, seen from its floor
OLD_BAY = ((12.16, LIFT - .0005, -.2), (16.25, 14.75, 2.95))
PASSAGE = ((15.40, 10.15, 0), (16.24, LIFT, 2.8))  # beside the lift shaft, from the lobby to the bay


def carve(P, boxes, only=None, order=None):
    """Cuts boxes (lower corner, upper corner) out of triangles. Returns the numbers of the triangles that go and, for the new
    ones, which they came from and their corners as shares of the old corners. What lies on the side of a box stays.
    order: for each box, the axes in the order in which it cuts."""
    def clip(q, axis, at, keep):
        """the part of a convex polygon (rows: x, y, z, shares) on one side of a plane"""
        out = []
        for u, v in zip(q, np.roll(q, -1, 0)):
            a, b = (u[axis] - at) * keep, (v[axis] - at) * keep
            if a >= 0:
                out.append(u)
            if a * b < 0:
                out.append(u + (v - u) * (a / (a - b)))
        return np.array(out) if len(out) > 2 else None

    size = lambda q: np.linalg.norm(np.cross(q[1:-1, :3] - q[0, :3], q[2:, :3] - q[0, :3]), axis=1).sum() / 2 if q is not None else 0.
    P, lo, hi = np.asarray(P, 'f8'), P.min(1), P.max(1)
    near = np.zeros(len(P), bool)
    for a, b in boxes:
        near |= ((hi > np.array(a) - 1e-4) & (lo < np.array(b) + 1e-4)).all(1)
    gone, of, shares = [], [], []
    for i in np.flatnonzero(near if only is None else near & only):
        parts, hit = [np.c_[P[i], np.eye(3)]], False
        for box, (a, b) in enumerate(boxes):
            left = []
            for q in parts:
                inside, outside = q, []
                for axis in order[box] if order else range(3):
                    for at, way in ((a[axis], -1), (b[axis], 1)):
                        if inside is not None:
                            o = clip(inside, axis, at, way)
                            if size(o) > 1e-8:
                                outside.append(o)
                            inside = clip(inside, axis, at, -way)
                if size(inside) > 1e-8:
                    left += outside
                    hit = True
                else:
                    left.append(q)
            parts = left
        if hit:
            gone.append(i)
            for q in parts:
                for k in range(1, len(q) - 1):
                    if size(q[[0, k, k + 1]]) > 1e-8:
                        of.append(i)
                        shares.append(q[[0, k, k + 1], 3:])
    return np.array(gone, int), np.array(of, int), np.array(shares).reshape(-1, 3, 3)


def after(v, gone, of, shares=None):
    """a list with one row per triangle (or, with shares, per corner of a triangle) after carve()"""
    keep = np.ones(len(v), bool)
    keep[gone] = False
    return np.concatenate([v[keep], v[of] if shares is None else np.einsum('tcs,ts...->tc...', shares, v[of]).astype(v.dtype)])


class Shape:
    def __init__(s):
        s.P, s.m = [], []

    def quad(s, o, u, v, mat, nu=1, nv=1):
        """rectangle from corner o along u and v, seen from the side of u x v, in nu x nv cells so that light can change across it"""
        o, u, v = (np.array(a, 'f8') for a in (o, u, v))
        q = np.array([[[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]] for i in range(nu) for j in range(nv)], 'f8').reshape(-1, 3, 2) / [nu, nv]
        s.P.append(o + q[..., :1] * u + q[..., 1:] * v)
        s.m += [MATS.index(mat)] * len(q)

    def poly(s, pts, mat, back=False):
        """convex polygon"""
        p = np.array(pts, 'f8')[::-1 if back else 1]
        t = np.array([[p[0], p[k], p[k + 1]] for k in range(1, len(p) - 1)])
        s.P.append(t)
        s.m += [MATS.index(mat)] * len(t)

    def box(s, lo, hi, mat, leave='', cell=9.):
        """leave: sides that nobody sees, like '-y+z'"""
        lo, hi = np.array(lo, 'f8'), np.array(hi, 'f8')
        d = hi - lo
        for ax in range(3):
            u, v = np.zeros(3), np.zeros(3)
            b, c = (ax + 1) % 3, (ax + 2) % 3
            u[b], v[c] = d[b], d[c]
            nb, nc = max(1, round(d[b] / cell)), max(1, round(d[c] / cell))
            if '+' + 'xyz'[ax] not in leave:
                o = lo.copy()
                o[ax] = hi[ax]
                s.quad(o, u, v, mat, nb, nc)
            if '-' + 'xyz'[ax] not in leave:
                s.quad(lo, v, u, mat, nc, nb)

    def bar(s, a, b, w, h, mat='black', parts=1):
        """a straight bar from a to b, w wide and h high, in pieces so that light can change along it"""
        a, b = np.array(a, 'f8'), np.array(b, 'f8')
        d = b - a
        side = np.cross(d, [0, 0, 1.]) if abs(d[2]) < .999 * np.linalg.norm(d) else np.array([1., 0, 0])
        side *= w / 2 / np.linalg.norm(side)
        up = np.cross(side, d)
        up *= h / 2 / np.linalg.norm(up)
        if up[2] < 0:
            up = -up
        ring = [side + up, side - up, -side - up, -side + up]
        for i in range(4):
            p, q = ring[i], ring[(i + 1) % 4]
            o, v = a + p, q - p
            s.quad(o, d, v, mat, parts) if np.dot(np.cross(d, v), p + q) > 0 else s.quad(o, v, d, mat, 1, parts)
        for e, f in ((a, -1), (b, 1)):
            s.poly([e + r for r in ring], mat, np.dot(np.cross(ring[1] - ring[0], ring[2] - ring[0]), d) * f < 0)

    def get(s):
        P = np.concatenate(s.P)
        n, a = face_normals(P)
        ok = a > 1e-9
        return dict(P=P[ok], N=np.repeat(n[ok][:, None], 3, 1), mat=np.array(s.m)[ok])


def railing(s, line, foot=lambda x: 0., gap=.62):
    """thin bars and a handrail along a line of points that runs over the noses of the steps, on posts that stand at foot(x)"""
    for k, (a, b) in enumerate(zip(line, line[1:])):
        a, b = np.array(a, 'f8'), np.array(b, 'f8')
        d = b - a
        n = max(1, round(np.linalg.norm(d[:2]) / gap))
        for z in (.30, .56):
            s.bar(a + [0, 0, z], b + [0, 0, z], .014, .014)
        s.bar(a + [0, 0, .90] - d / np.linalg.norm(d) * .02, b + [0, 0, .90] + d / np.linalg.norm(d) * .02, .045, .045, parts=n)
        for i in range(k > 0, n + 1):
            p = a + d * i / n
            s.bar([p[0], p[1], foot(p[0])], p + [0, 0, .88], .03, .03, parts=2)


def flights():
    """from a floor to the next one, with the edges of the opening above"""
    s, slope, half = Shape(), RISE / TREAD, 10 * RISE
    for (y0, y1), go, x, z in ((INNER, 1, X0, 0), (OUTER, -1, XL, half)):
        w = y1 - y0
        under = lambda q: z + (q - x) * go * slope - DOWN
        front = lambda e, z0, h, mat: s.quad([e, y1, z0], [0, -w, 0], [0, 0, h], mat, 2) if go > 0 else s.quad([e, y0, z0], [0, w, 0], [0, 0, h], mat, 2)  # upright, towards who comes up
        for i in range(9):
            top = z + RISE * (i + 1)
            l, r = sorted((x + go * TREAD * i, x + go * TREAD * (i + 1)))
            f, g = (l - NOSE, r) if go > 0 else (l, r + NOSE)
            s.quad([f, y0, top], [g - f, 0, 0], [0, w, 0], 'step', 1, 2)
            front(f if go > 0 else g, top - .03, .03, 'step')
            front(l if go > 0 else r, top - RISE, RISE - .03, 'soffit')
            s.quad([f, y1, top - .03], [0, 0, .03], [g - f, 0, 0], 'step')
            s.poly([[l, y1, under(l)], [r, y1, under(r)], [r, y1, top - .03], [l, y1, top - .03]], 'soffit', True)
            if go < 0:  # the other flight has the wall on this side
                s.quad([f, y0, top - .03], [g - f, 0, 0], [0, 0, .03], 'step')
                s.poly([[l, y0, under(l)], [r, y0, under(r)], [r, y0, top - .03], [l, y0, top - .03]], 'soffit')
        if go > 0:
            front(XL, 9 * RISE, RISE - .03, 'soffit')
            s.quad([X0, y0, -DOWN], [0, w, 0], [10 * TREAD, 0, half], 'soffit', 2, 9)  # the sloping underside, on to that of the landing
            s.poly([[XL, y1, under(XL)], [XL + TREAD, y1, half - DOWN], [XL, y1, half - DOWN]], 'soffit', True)
        else:
            s.quad([XL, y1, half - DOWN], [0, -w, 0], [X0 - XL, 0, 9 * RISE], 'soffit', 2, 9)
    # the landing
    y0, y1, x1, low = INNER[0], OUTER[1], XE - .012, half - DOWN
    s.quad([XL - NOSE, y0, half], [x1 - XL + NOSE, 0, 0], [0, y1 - y0, 0], 'step', 3, 4)
    s.quad([XL, y0, low], [0, y1 - y0, 0], [x1 - XL, 0, 0], 'soffit', 4, 3)
    s.quad([XL - NOSE, y1, half - .03], [0, y0 - y1, 0], [0, 0, .03], 'step', 4)
    s.quad([XL, OUTER[0], low], [0, INNER[1] - OUTER[0], 0], [0, 0, DOWN - .03], 'soffit')
    for z, h, mat in ((low, DOWN - .03, 'soffit'), (half - .03, .03, 'step')):
        s.quad([x1, y0, z], [0, y1 - y0, 0], [0, 0, h], mat, 4)
        s.quad([x1, y1, z], [XL - x1, 0, 0], [0, 0, h], mat, 3)
    s.box([XE - .15, PARAPET - .16, 0], [XE, PARAPET - .01, 3.05], 'soffit', '-z+z', .5)  # the column that carries it
    # railings: between the flights on both of them, at the end of the landing, and on the garden side
    up, on = lambda x: RISE * min(9, int((x - X0) / TREAD) + 1), lambda x: half + RISE * min(9, max(0, int((XL - x) / TREAD + 1)))
    nose, nose2 = lambda x: RISE + (x - X0) * slope, lambda x: half + RISE + (XL - x) * slope
    a, b = X0 + .06, XL - .06
    y = INNER[1] - .035
    railing(s, [[a, y, nose(a)], [b, y, nose(b)]], up)
    y = OUTER[0] + .035
    railing(s, [[b, y, nose2(b)], [a, y, nose2(a)]], on)
    y = OUTER[1] - .035
    railing(s, [[x1 - .04, y0 + .05, half], [x1 - .04, PARAPET - .18, half]], on, .75)
    railing(s, [[XE - .18, y, half], [XL + TREAD, y, half], [a, y, nose2(a)]], on)
    # the edges of the opening above
    z, h = 3.05 + SLAB, -SLAB
    s.quad([X0, WALL, z], [0, PARAPET - WALL, 0], [0, 0, h], 'soffit', 5, 2)
    s.quad([XE, PARAPET, z], [0, WALL - PARAPET, 0], [0, 0, h], 'soffit', 5, 2)
    s.quad([X0, PARAPET, z], [XE - X0, 0, 0], [0, 0, .13], 'soffit', 6)
    s.quad([XE, WALL - .0006, 2.94], [X0 - XE, 0, 0], [0, 0, .12], 'greywall', 6)  # the wall behind the slab, which nobody saw before; a hair behind the others, which it overlaps
    return s


def fence(s, last=False):
    """on the floors with an opening: a railing beside it, on the last floor also where no flight goes up"""
    railing(s, [[XE + .035, WALL + .05, 0], [XE + .035, PARAPET - .05, 0]])
    s.quad([16.27, 14.42, 0], [.13, 0, 0], [0, 0, .25], 'soffit')  # where the parapet beside the way to the stairs ends
    if last:
        railing(s, [[X0 - .035, WALL + .05, 0], [X0 - .035, INNER[1] + .02, 0]])
        s.quad([XE - .15, PARAPET - .16, .002], [.15, 0, 0], [0, .15, 0], 'soffit')  # top of the column
    return s


def bay(ground):
    """behind the lift shaft: back of the shaft, floor, ceiling and the ends; on the ground floor also the wall round the door, and
    the floor under the main stairs"""
    s, (x0, x1), y1, c = Shape(), SIDE, DOOR if ground else FRONT, .34
    cells = lambda *d: [max(1, round(abs(v) / c)) for v in d]
    lift, y0 = OLD_BAY[0][1], OLD_BAY[0][1] - .001  # where the old parts end; floor and ceiling reach a millimetre over them
    w, d = x1 - x0, y1 - y0
    s.quad([15.40, lift, 0], [x0 - 15.40, 0, 0], [0, 0, LOW], 'wall', *cells(15.40 - x0, LOW))
    s.quad([x0, y0, 0], [w, 0, 0], [0, d, 0], 'lobbytile', *cells(w, d))
    s.quad([x0, y0, LOW], [0, d, 0], [w, 0, 0], 'ceiling', *cells(d, w))
    s.quad([x0, y0, 0], [0, d, 0], [0, 0, LOW], 'wall', *cells(d, LOW))
    for x, y in LAMPS:
        ring = lambda r, z: [[x + r * np.cos(a), y - r * np.sin(a), LOW - z] for a in np.arange(12) * np.pi / 6]  # seen from below
        s.poly(ring(.052, .003), 'down')
        for r0, z0, r1, z1 in ((.052, .003, .056, .006), (.056, .006, .068, .006), (.068, .006, .074, 0)):
            a, b = ring(r0, z0), ring(r1, z1)
            for i in range(12):
                s.poly([a[i], b[i], b[i - 11], a[i - 11]], 'white')
    s.quad([x1, 13.2505, 0], [0, -.014, 0], [0, 0, LOW], 'wall', 1, 7)  # the wall of the passage ends a finger's breadth before that of the staircase tower
    if ground:  # the door: x 14.35 to 16.10, 2.52 high
        s.quad([x0, y1, 0], [14.36 - x0, 0, 0], [0, 0, LOW], 'wall', *cells(14.36 - x0, LOW))
        s.quad([16.09, y1, 0], [x1 - 16.09, 0, 0], [0, 0, LOW], 'wall', 1, 7)
        s.quad([16.24, y1 + .004, LOW], [x0 - 16.24, 0, 0], [0, 0, .45], 'wall', 6, 1)  # above the ceiling, behind the top of the glass
        (a, b), (c_, d_) = WELL
        s.quad([a - .001, b - .001, 0], [c_ - a + .002, 0, 0], [0, d_ - b + .002, 0], 'lobbytile', *cells(c_ - a, d_ - b))
    return s


def passage():
    """the way beside the lift shaft, for the view from outside: there the furnished floor is not loaded (balconies.py)"""
    s, ((x0, y0, _), (x1, y1, h)), c = Shape(), PASSAGE, .34
    cells = lambda *d: [max(1, round(abs(v) / c)) for v in d]
    s.quad([x0, y0, 0], [x1 - x0, 0, 0], [0, y1 - y0, 0], 'lobbytile', *cells(x1 - x0, y1 - y0))
    s.quad([x0, y0, 0], [0, y1 - y0, 0], [0, 0, h], 'wall', *cells(y1 - y0, h))
    s.quad([x1, 13.25, 0], [0, y0 - 13.25, 0], [0, 0, h], 'wall', *cells(13.25 - y0, h))
    for a, b, z in ((y0, 13.2, h), (13.2, y1, LOW)):  # the ceiling is lower at the end
        s.quad([x0, a, z], [0, b - a, 0], [x1 - x0, 0, 0], 'ceiling', *cells(b - a, x1 - x0))
    return s


def post(s):
    """on the ground floor the opening to the stairs reaches a hand's breadth beyond the wall with the door"""
    for x, u in ((16.24, .15), (16.39, -.15)):
        s.quad([x, 14.25 if u < 0 else 14.40, 0], [0, .15 if u < 0 else -.15, 0], [0, 0, 2.15], 'ochre', 1, 4)
    s.quad([16.24, 14.25, 0], [.15, 0, 0], [0, 0, 2.15], 'ochre', 1, 4)
    s.quad([16.2396, 13.40, 2.15], [0, -.15, 0], [0, 0, .25], 'ochre')  # over its other end
    return s


def pieces():
    return dict(ground=post(flights()).get(), storey=fence(flights()).get(), last=fence(Shape(), True).get())


STOREYS = ['ground', 'storey', 'storey', 'storey', 'last']


def refit(w):
    """puts the new parts into a scene: openings in the slabs, the stairs, and the bay on every furnished floor in it"""
    import bpy
    from bl import mesh
    mats = dict(soffit='gh_white', step='gh_path', black='gh_black', ochre='gh_ochre', greywall='gh_greywall')
    look = lambda m: bpy.data.materials[mats[m]] if m in mats else w.I[m]

    def put(name, P, m):
        mesh(name, P.reshape(-1, 3), np.arange(len(P) * 3).reshape(-1, 3), m, smooth=False)

    for o in [o for o in bpy.data.objects if o.type == 'MESH' and re.fullmatch(r'building.*|floor\d', o.name)]:
        d, names = harvest([o])
        n = np.array(names)[d['mat']]
        up = np.array([0, 0, F(int(o.name[5]))]) if o.name[:5] == 'floor' else None
        cut = carve(d['P'], HOLES, ~np.isin(n, ['gh_' + k for k in KEEP])) if up is None else carve(d['P'], [(np.array(a) + up, np.array(b) + up) for a, b in (OLD_STAIRS, OLD_BAY)])
        if not len(cut[0]):
            continue
        P, m = after(d['P'].astype('f8'), *cut), after(d['mat'], *cut[:2])
        log(o.name, 'triangles cut', len(cut[0]), 'into', len(cut[1]))
        for i in np.unique(m):
            put(f'cut_{o.name}_{i}', P[m == i], bpy.data.materials[names[i]])
        if up is not None:
            b = bay(up[2] < 1).get()
            for i in np.unique(b['mat']):
                put(f'bay_{o.name}_{i}', b['P'][b['mat'] == i] + up, look(MATS[i]))
        bpy.data.objects.remove(o)
    made = pieces()
    for n, k in enumerate(STOREYS):
        for i in np.unique(made[k]['mat']):
            put(f'stairs_{n}_{i}', made[k]['P'][made[k]['mat'] == i] + [0, 0, F(n)], look(MATS[i]))


def light_of(d, z, spp):
    """light at the corners of these faces, which stand at height z"""
    import lightbake
    from shell_light import corners
    at, up, inv = corners(d['P'] + [0, 0, z], d['N'], np.ones(len(d['P']), bool))
    light = lightbake.without_sunlight(at, up, spp)
    log(len(d['P']), 'faces, light', light.min().round(3), light.mean(0).round(3), light.max().round(3))
    return light[inv].reshape(-1, 3, 3)


def stairs():
    """the stairs on every storey, and the walls, floors and railings round them once more"""
    import lightbake
    import outside
    from mathutils.bvhtree import BVHTree
    from shell_light import buried, corners
    w = outside.build()
    refit(w)
    out, made = {}, pieces()
    for n, k in enumerate(STOREYS):
        d = made[k]
        out.update({f'{n}.{q}': v for q, v in dict(P=d['P'] + [0, 0, F(n)], N=d['N'], mat=d['mat'], light=light_of(d, F(n), 1024)).items()})
    solid = np.concatenate([out[f'{n}.P'] for n in range(5)])
    bv = BVHTree.FromPolygons(solid.reshape(-1, 3).tolist(), np.arange(len(solid) * 3).reshape(-1, 3).tolist())
    near = lambda P: ((P > [16.30, 13.20, .5]) & (P < [22.20, 15.75, 15.4])).all(1) | ((P > [16.25, 15.05, -.2]) & (P < [19.6, 16.8, .55])).all(1)  # the second: where loose steps stood on the lawn
    a, d = load('light_building'), load('shell_building')
    u = a['L_used']
    for part, (P, N) in dict(flat=(a['L_pos'][u] + a['L_nor'][u] * .004, a['L_nor'][u]), corner=corners(d['P'].astype('f8'), d['N'].astype('f8'), a['rest'])[:2]).items():
        q = np.flatnonzero(near(P) & ~load('baked_building.' + part)['hid'])
        hid = buried(bv, P[q], N[q], 3.)
        e = np.zeros((len(q), 3), 'f4')
        e[~hid] = lightbake.without_sunlight(P[q][~hid], N[q][~hid], dict(flat=256, corner=2048)[part])  # the picture is cleaned afterwards, the corners are not
        log(part, 'light again at', len(q), 'places, inside the stairs', int(hid.sum()))
        out.update({part + '.at': q, part + '.light': e, part + '.hid': hid})
    x0, y0, x1, y1 = undump('ground_rects')['near']['rect']
    H, W = load('baked_ground.near')['shape']
    x, y = np.meshgrid(x0 + (np.arange(W) + .5) * (x1 - x0) / W, y1 - (np.arange(H) + .5) * (y1 - y0) / H)
    q = np.flatnonzero(((x > 16.31) & (x < 19.6) & (y > 15.16) & (y < 16.8)).ravel())
    out.update({'lawn.at': q, 'lawn.light': lightbake.without_sunlight(np.stack([x.ravel()[q], y.ravel()[q], np.full(len(q), .032)], -1), np.tile([0, 0, 1.], (len(q), 1)), 256)})
    save('backstairs', **out)


def bays():
    """the bay with lamps in the lobby: on the ground floor behind clear glass, further up behind the blue front"""
    import bpy
    import rooms_light
    out = {}
    for level, name in ((0, 'ground'), (2, 'upper')):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        rooms_light.LEVEL, rooms_light.Z0 = level, F(level)
        w = rooms_light.closed()
        refit(w)
        rooms_light.only(w, rooms_light.ZONES[4])
        one = next(o for o in bpy.data.objects if o.type == 'LIGHT' and np.hypot(o.location.x - LAMPS[0][0], o.location.y - LAMPS[0][1]) < .05)
        one.location.z = F(level) + LOW - .03
        two = one.copy()
        two.location.x, two.location.y = LAMPS[1]
        w.c.objects.link(two)
        for part, d in (('', bay(level == 0).get()), ('.passage', passage().get())):
            light = light_of(d, F(level), 1024)
            for m in np.unique(d['mat']):  # corners right beside a lamp
                v = light[d['mat'] == m]
                top = v.mean(-1, keepdims=True)
                light[d['mat'] == m] = v * np.minimum(1, 3 * np.median(top) / np.maximum(top, 1e-6))
            out.update({f'{name}{part}.{k}': v for k, v in dict(d, light=light).items()})
    save('backbay', **out)


if __name__ == '__main__':
    dict(stairs=stairs, bay=bays)[sys.argv[1]]()
