"""Step 9a: faces that one can see in the approved building but that are still missing in shell.*. Needs shell_pack.py; fit.py
then gives them light.

Steps 1 and 9 judge each face by some spots on it. What is mostly covered or only visible through a narrow slot they can take for
hidden: below the glass of four windows one looked through the whole building, and beside the yellow tower a corner of the
balcony walls was open. Here millions of lines of sight start on faces of the approved building that shell.* does not have. Where
one gets out to a visitor, in the approved building and in shell.*, somebody looks through a gap, and this face is added.
Visitors are outside, all round and above, and on every balcony.

sight.py 60 = 60 million lines for each processor core; `sight.py 60 list` only counts the gaps."""
import subprocess
import sys

import numpy as np
from common import *
from webfile import Packed, oct8, to_three

OPEN = ('glass', 'smoke', 'blueglass')
EYE = 1.3      # m above the ground: lower eyes are rare
AROUND = np.array([[-.3, -.9, -1], [29.3, 16.8, 21]])  # visitors stand outside of it
x, d, h = zip((.2, 7.95, .2), (28.8, 7.95, 16.6))
SCREEN = np.array([[(x[0], d[0], h[0]), (x[1], d[0], h[0]), (x[1], d[0], h[1])], [(x[0], d[0], h[0]), (x[1], d[0], h[1]), (x[0], d[0], h[1])]])  # Middle_shade in src/goodhope/shell.js
BALCONIES = [(x0, d0, x1, d1) for d0, d1 in ((.3, 2.5), (13.4, 15.6)) for x0, x1 in ((6.75, 12.), (16.4, 22.2))]
BALCONIES += [(x0, d0, x1, d1) for d0, d1 in ((.3, 1.5), (14.4, 15.6)) for x0, x1 in ((.3, 3.1), (25.7, 28.7))]
DEEP = .012    # m further back: that much one notices
LONG = 2.      # m: of longer faces only the part round the gap is taken


def building():
    """the approved building without the loose steps that backstairs.py replaces"""
    import backstairs
    raw, names = load('raw_building'), np.array([m.replace('gh_', '').split('.')[0] for m in undump('raw_building')])
    raw['cut'] = np.zeros(len(raw['P']), bool)
    raw['cut'][backstairs.carve(raw['P'], backstairs.HOLES, np.ones(len(raw['P']), bool))[0]] = True
    return raw, names[raw['mat']]


def finished(f):
    return np.concatenate([f.read(m['name'])[2] for m in f.file['meshes'] if m['name'].startswith('building') and 'far' not in m['name']])


def look(part, millions):
    """-> one row for every line that finds a gap: number of the face, where it meets it, a point on the way to the visitor, how deep it is"""
    import bpy  # noqa: F401  (mathutils needs it)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    rng = np.random.default_rng(100 + part)
    tree = lambda P: BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())
    there = finished(Packed('shell'))
    raw, mat = building()
    P, (n, a) = raw['P'].astype('f8'), face_normals(raw['P'].astype('f8'))
    keep = np.flatnonzero((a > 1e-9) & ~raw['cut'] & (mat != 'letters') & ~np.isin(mat, OPEN))
    whole, packed, out = tree(P[(a > 1e-9) & ~raw['cut']]), tree(np.concatenate([there, SCREEN])), []
    missing = lambda p: packed.find_nearest(p, .006)[0] is None
    w = np.array([np.mean([missing(p) for p in (rng.dirichlet((1, 1, 1), int(np.clip(a_ * 400, 12, 400))) @ t).tolist()]) for t, a_ in zip(P[keep], a[keep])])
    w = (w + .01) * (a[keep] + 3e-4)
    if not part:
        log('not in shell.*:', round(w.sum()), 'of', round(a[keep].sum()), 'm2')
    w /= w.sum()

    def lines(i, towards):
        t = np.einsum('sc,scx->sx', rng.dirichlet((1, 1, 1), len(i)), P[i])
        d, far = towards(t)
        o = t + n[i] * np.sign(np.einsum('ij,ij->i', d, n[i]))[:, None] * .001
        for j in np.flatnonzero(far > 0):
            p, way, l = Vector(o[j].tolist()), Vector(d[j].tolist()), min(far[j], 60.)
            if packed.ray_cast(p, way, l)[0] is not None or whole.ray_cast(p, way, l)[0] is not None or not missing(p):
                continue
            deep = packed.ray_cast(p, -way, 140.)[3] or 140.
            if deep > DEEP:
                out.append((i[j], *t[j], *(t[j] + d[j]), deep))

    def outside(t):
        """any way that leaves the building before it comes down to the eyes of somebody standing there"""
        d = rng.normal(size=t.shape)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        far = np.where(d[:, 2] < 0, (EYE - t[:, 2]) / np.minimum(d[:, 2], -1e-6), 60.)
        leaves = np.where(d > 0, AROUND[1] - t, AROUND[0] - t) / np.where(np.abs(d) < 1e-6, 1e-6, d)
        return d, np.where((far > np.maximum(leaves.min(1), 1)) & (d[:, 2] < .97), far, 0)

    for _ in range(int(millions * 4)):
        lines(keep[rng.choice(len(keep), 200000, p=w)], outside)
    middle = P[keep].mean(1)
    for x0, d0, x1, d1 in BALCONIES:
        for k in range(5):
            floor = .6 + 3.05 * k

            def eyes(t):
                d = rng.uniform((x0, d0, floor + 1.2), (x1, d1, floor + 1.75), t.shape) - t
                far = np.linalg.norm(d, axis=1)
                return d / far[:, None], far

            near = w * (np.abs(middle - [(x0 + x1) / 2, (d0 + d1) / 2, floor + 1.4]) < [(x1 - x0) / 2 + 2, 2.6, 2.]).all(1)
            lines(keep[rng.choice(len(keep), int(millions * 5000), p=near / near.sum())], eyes)
    return np.array(out).reshape(-1, 8)


def clip(s, t, lo, hi):
    """a polygon of shares s in the triangle t -> the part of it between lo and hi"""
    for k in range(3):
        for side, limit in ((1, lo[k]), (-1, -hi[k])):
            d, out = side * (s @ t)[:, k] - limit, []
            for i in range(len(s)):
                j = (i + 1) % len(s)
                if d[i] >= 0:
                    out.append(s[i])
                if (d[i] >= 0) != (d[j] >= 0):
                    out.append(s[i] + (s[j] - s[i]) * d[i] / (d[i] - d[j]))
            s = np.array(out).reshape(-1, 3)
    return s


def twins(raw, mat, found):
    """number -> the other halves of this rectangle"""
    P, where = np.round(raw['P'].astype('f8') / .0005).astype(int).tolist(), {}
    n = face_normals(raw['P'].astype('f8'))[0]
    edges = lambda i: [tuple(sorted((tuple(P[i][e]), tuple(P[i][(e + 1) % 3])))) for e in range(3)]
    for i in range(len(P)):
        for e in edges(i):
            where.setdefault(e, []).append(i)
    return {i: [j for e in edges(i) for j in where[e] if j != i and n[i] @ n[j] > .9999 and mat[i] == mat[j] and raw['part'][i] == raw['part'][j] and not raw['cut'][j]] for i in found}


def pieces(raw, mat, hits, there):
    """the faces to add, seen from the right side: P, N, js, number in the approved building, turned round?"""
    import bpy  # noqa: F401
    from mathutils.bvhtree import BVHTree
    n, kn = face_normals(raw['P'].astype('f8'))[0], face_normals(there)[0]
    bv = BVHTree.FromPolygons(there.reshape(-1, 3).tolist(), np.arange(len(there) * 3).reshape(-1, 3).tolist())
    B = np.array([[i + .3, j + .3, 9 - i - j + .3] for i in range(10) for j in range(10 - i)])
    B /= B.sum(1, keepdims=True)
    covered = lambda t, k: np.mean([any(abs(kn[j] @ n[k]) > .99 for _, _, j, _ in bv.find_nearest_range(p, .003)) for p in (B @ t).tolist()])
    length = lambda t: np.linalg.norm(t - np.roll(t, 1, 0), axis=1).max()
    found = np.unique(hits[:, 0].astype(int))
    side = {i: np.sign(np.median((hits[hits[:, 0] == i, 4:7] - hits[hits[:, 0] == i, 1:4]) @ n[i])) for i in found}
    jobs = {i: [hits[hits[:, 0] == i, 1:4]] for i in found}
    other = twins(raw, mat, found)
    for i in found:
        for j in other[i]:
            if j not in jobs and length(raw['P'][j]) < LONG and covered(raw['P'][j].astype('f8'), j) < .5:
                jobs[j], side[j] = [None], side[i]
    out = []
    for i, groups in jobs.items():
        t = raw['P'][i].astype('f8')
        whole = length(t) < LONG and covered(t, i) < .9
        for at in groups:
            s = np.eye(3)
            if not whole:
                s = clip(s, t, at.min(0) - .05, at.max(0) + .05)
            for k in range(1, len(s) - 1):
                u = s[[0, k, k + 1]]
                u = u[::-1] if side[i] < 0 else u
                p = u @ t
                if face_normals(p[None])[1][0] < 1e-7:
                    continue
                if covered(p, i) > .02:  # a millimetre behind what is there
                    p = p - n[i] * side[i] * .001
                out.append((p, (u @ raw['N'][i]) * side[i], u @ raw['js'][i], i, side[i] < 0))
    return [np.array(a) for a in zip(*out)]


def beside(f, P, N, kind):
    """-> places in the light picture for faces that are the other half of a wall which has its light there (NaN for all others);
    shell_pack.py fills the picture at such halves with the light beside them"""
    _, rows, Q, M = f.read('building.flat')
    uv, own, out = rows['lightUv'].reshape(-1, 3, 4).astype('f8'), rows['info'][::3, 2], np.full((len(P), 3, 4), np.nan)
    near = lambda a, b: np.abs(a - b).max(-1) < .003
    for j, T in enumerate(P):
        for e in range(3):
            a, b, far = T[e], T[e - 1], T[e - 2]
            for g in range(3):  # the other half runs the other way along the edge a-b
                t = np.flatnonzero((own == kind[j]) & near(Q[:, g], b) & near(Q[:, g - 1], a) & near(Q[:, g - 2], a + b - far) & (M[:, 0] @ N[j, 0] > .999))
                if len(t):
                    out[j] = np.c_[T, np.ones(3)] @ np.linalg.lstsq(np.c_[Q[t[0]], np.ones(3)], uv[t[0]], rcond=None)[0]
    return out


def add(f, name, P, N, js, mat, r, uv=None):
    """puts faces without light into a mesh of the finished file"""
    m, rows, *_ = f.read(name)
    k = len(P) * 3
    new = {key: np.zeros((k, v.shape[1]), v.dtype) for key, v in rows.items()}
    at = np.round((to_three(P.reshape(-1, 3)) - m['middle']) / np.array(m['scale']))
    assert np.abs(at).max() < 32767
    new['position'][:, :3] = at
    new['info'][:, :2], new['info'][:, 2], new['info'][:, 3] = oct8(to_three(N.reshape(-1, 3))), np.repeat(mat, 3), np.round(np.repeat(r, 3) * 127)
    if 'js' in new:
        new['js'][:, :2] = np.round(np.clip(js.reshape(-1, 2), -60, 60) * 512)
    if uv is not None:
        new['lightUv'][:] = np.round(np.clip(uv.reshape(-1, 4), 0, 65535))
    f.change(m, {key: np.concatenate([v, new[key]]) for key, v in rows.items()})


def main(millions=60., *only):
    cores = os.cpu_count()
    file = lambda k: os.path.join(WORK, f'sight_{k}.npy')
    if 'again' not in only:  # again: with the lines of the last time
        jobs = [subprocess.Popen([sys.executable, __file__, 'look', str(k), str(millions)]) for k in range(cores)]
        assert not any(j.wait() for j in jobs)
    hits = np.concatenate([np.load(file(k)) for k in range(cores)])
    raw, mat = building()
    i = np.unique(hits[:, 0].astype(int))
    log('lines', millions * cores, 'million, through gaps', len(hits), '; faces', len(i), {str(m): int((mat[i] == m).sum()) for m in np.unique(mat[i])})
    if 'list' in only:
        return
    f = Packed('shell')
    P, N, js, i, back = pieces(raw, mat, hits, finished(f))
    log('with their other halves, and only the part round the gap of long ones', len(P), 'faces')
    kind = np.array([f.file['materials'].index(m) for m in mat[i]])
    storey = np.floor((P[..., 2].mean(1) - .59) / 3.05).astype(int)
    edge = back & np.isin(mat[i], ('greywall', 'white', 'tan')) & (storey >= 0) & (storey < 5)  # of a window or door: the furnished floor has its own
    uv = beside(f, P, N, kind)
    flat = np.isfinite(uv[:, 0, 0]) & ~edge
    for name, q in [('building.flat', flat), ('building.corner', ~edge & ~flat)] + [(f'building.edges.{k}', edge & (storey == k)) for k in range(5)]:
        if q.any():
            log(name, 'gets', int(q.sum()), 'faces')
            add(f, name, P[q], N[q], js[q], kind[q], raw['r'][i[q]], uv[q] if name == 'building.flat' else None)
    f.write()


if __name__ == '__main__':
    if sys.argv[1:2] == ['look']:
        np.save(os.path.join(WORK, f'sight_{sys.argv[2]}.npy'), look(int(sys.argv[2]), float(sys.argv[3])))
    else:
        main(*map(float, sys.argv[1:2]), *sys.argv[2:])
