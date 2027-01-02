"""The cover over the cut walls when a storey is opened ("Look inside"): goes into rooms.json as rectangles.

A cut wall is open at the top: one looks at the dark backs of its faces. Where pieces of wall meet, the front of another
face stood in between, and small white triangles and dotted lines showed in the dark. So every storey gets a flat cover at
the height of the cut. It is found from the finished files: a place belongs to a wall if the nearest faces to its left and
right, or before and behind it, show it their backs, or if it lies in a closed space most of whose faces do. All walls run
along the axes.

Run it after rooms_pack.py (which calls it) and after shell_pack.py; then manifest.py.
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, '..', '..', 'public', 'goodhope3d')
CUT, GROUND, STOREY, STOREYS = 1.85, .6, 3.05, 5  # as in tour.js and config.js
TYPES = dict(i1='i1', u1='u1', i2='i2', u2='u2', f4='f4')
ROOMS = 'wall ceiling sage sand blue whitetile greentile subway marble'.split()  # materials of walls inside …
SHELL = 'white tan greywall ochre soffit bwall concrete coping slate'.split()  # … and outside
SAME, SLIT, THICK = .0016, .03, .6  # m: closer together is the same place; narrower gaps between walls are closed; no wall is thicker


def read(folder, name, wanted, materials):
    """triangles (n, 3, 3), their material and mesh, in metres and the axes of three.js"""
    file = json.load(open(os.path.join(folder, name + '.json')))
    meshes = [m for m in file['meshes'] if m.get('kind') in ('flat', 'corner') and wanted(m)]
    out = []
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['node', os.path.join(HERE, 'decode.mjs'), os.path.join(folder, name), tmp, *[m['name'] for m in meshes]], check=True)
        for m in meshes:
            s = {s['name']: np.fromfile(f"{tmp}/{m['name']}.{s['name']}", TYPES[s['type']]).reshape(m['vertices'], s['size']) for s in m['streams'] if s['name'] in ('position', 'info')}
            i = np.fromfile(f"{tmp}/{m['name']}.index", 'u4').reshape(-1, 3)
            ok = np.isin(s['info'][i[:, 0], 2], [file['materials'].index(a) for a in materials if a in file['materials']])
            out.append((m, (s['position'][:, :3] * np.array(m['scale']) + m['middle'])[i[ok]]))
    return out


def lines(T, h):
    """where triangles cross the height h: both ends (x, z) and the direction in which the face looks"""
    d = T[:, :, 1] - h
    up = d > 0
    on = up.any(1) & ~up.all(1)
    T, d, up = T[on], d[on], up[on]
    ends, k = np.zeros((len(T), 2, 2)), np.zeros(len(T), int)
    for a, b in ((0, 1), (1, 2), (2, 0)):
        c = np.flatnonzero(up[:, a] != up[:, b])
        ends[c, k[c]] = (T[c, a] + (T[c, b] - T[c, a]) * (d[c, a] / (d[c, a] - d[c, b]))[:, None])[:, [0, 2]]
        k[c] += 1
    return ends, np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])[:, [0, 2]]


def places(v):
    """sorted places without doubles, and a function that finds the number of one"""
    u = np.unique(np.round(v, 5))
    k = np.cumsum(np.r_[True, np.diff(u) > SAME]) - 1
    return np.bincount(k, u) / np.bincount(k), lambda x: k[np.searchsorted(u, np.round(x, 5))]


def inside(ahead, back, stop, at):
    """for rows of cells: do the nearest faces on both sides show their backs? ahead, back: faces on the lines between the
    cells (at) that look along the axis or against it; stop: cells with slanting faces"""
    n = stop.shape[0]
    yes, ends = np.ones(stop.shape, bool), []
    for order, backs, line in ((range(n - 1, -1, -1), ahead, 1), (range(n), back, 0)):
        seen, where = np.zeros(stop.shape[1], bool), np.zeros(stop.shape)
        for i in order:
            face = ahead[i + line] | back[i + line]
            seen = np.where(face, backs[i + line], seen)
            where[i] = np.where(face, at[i + line], where[i + 1 if line else i - 1] if 0 <= (i + 1 if line else i - 1) < n else 0)
            yes[i] &= seen
            seen = seen & ~stop[i]
        ends.append(where)
    return yes & ~stop & (ends[0] - ends[1] < THICK)


def closed(ahead, back, stop, dx, dz):
    """spaces with faces all round, most of which show their backs; ahead, back as above, for the lines across x and across z"""
    nx, nz = stop.shape
    cell, free = np.arange(nx * nz).reshape(nx, nz), ~stop
    x = ~(ahead[0] | ahead[1])[1:-1] & free[1:] & free[:-1]
    z = ~(back[0] | back[1]).T[:, 1:-1] & free[:, 1:] & free[:, :-1]
    a, b = np.r_[cell[:-1][x], cell[:, :-1][z]], np.r_[cell[1:][x], cell[:, 1:][z]]
    n, space = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(nx * nz,) * 2), directed=False)
    looks = np.zeros(n)  # metres of faces that look into the space, less those that look out of it
    for faces, cells, size in ((ahead, space.reshape(nx, nz), dz), (back, space.reshape(nx, nz).T, dx)):
        sign = (faces[0].astype(float) - faces[1]) * size
        np.add.at(looks, cells, sign[:-1])
        np.add.at(looks, cells, -sign[1:])
    return (looks < 0)[space].reshape(nx, nz) & free


def close(solid, width, stop):
    """slits between walls"""
    out = solid.copy()
    for j in range(solid.shape[1]):
        wall = np.flatnonzero(solid[:, j])
        for a, b in zip(wall[:-1], wall[1:]):
            if b > a + 1 and width[a + 1:b].sum() < SLIT and not stop[a + 1:b, j].any():
                out[a + 1:b, j] = True
    return out


def rectangles(solid):
    """large rectangles that overlap: every cell, every line between two cells and every corner between four lies inside one"""
    nx, nz = solid.shape
    sums = np.zeros((nx + 1, nz + 1), int)
    sums[1:, 1:] = solid.cumsum(0).cumsum(1)
    full = lambda a, b, c, d: a >= 0 and c >= 0 and b <= nx and d <= nz and sums[b, d] - sums[a, d] - sums[b, c] + sums[a, c] == (b - a) * (d - c)
    left = {(w, d): np.ones((nx - w + 1, nz - d + 1), bool) for w, d in ((2, 2), (2, 1), (1, 2), (1, 1))}
    for (w, d), todo in left.items():
        todo &= np.array([[full(i, i + w, j, j + d) for j in range(todo.shape[1])] for i in range(todo.shape[0])])
    out = []
    for w, d in left:
        for i, j in zip(*np.nonzero(left[w, d])):
            if not left[w, d][i, j]:
                continue
            best = None
            for first in (0, 1):  # as long as possible along one axis, then along the other
                r = [i, i + w, j, j + d]
                for axis in (first, 1 - first):
                    for side, step in ((0, -1), (1, 1)):
                        while True:
                            r[axis * 2 + side] += step
                            if not full(*r):
                                r[axis * 2 + side] -= step
                                break
                if best is None or (r[1] - r[0]) * (r[3] - r[2]) > (best[1] - best[0]) * (best[3] - best[2]):
                    best = r
            out.append(best)
            a, b, c, e = best
            for (w_, d_), todo in left.items():
                todo[a:max(b - w_ + 1, a), c:max(e - d_ + 1, c)] = False
    return out


def storey(level, rooms, shell):
    parts = [lines(T, CUT - .001) for m, T in rooms if m.get('ground', level == 0) == (level == 0)]
    parts += [lines(T, GROUND + STOREY * level + CUT - .001) for m, T in shell if 'edges' not in m['name'] or m['name'].endswith(f'.{level}')]
    S, n = (np.concatenate(a) for a in zip(*parts))
    d = np.abs(S[:, 0] - S[:, 1])
    X, kx = places(np.r_[S[:, :, 0].ravel(), S[:, :, 0].min() - 1, S[:, :, 0].max() + 1])
    Z, kz = places(np.r_[S[:, :, 1].ravel(), S[:, :, 1].min() - 1, S[:, :, 1].max() + 1])
    nx, nz = len(X) - 1, len(Z) - 1
    ahead, back = [np.zeros((nx + 1, nz), bool) for _ in '+-'], [np.zeros((nz + 1, nx), bool) for _ in '+-']
    slanting = np.zeros((nx, nz), bool)
    for s, m, w in zip(S, n, d):
        (a, b), (c, e) = sorted(kx(s[:, 0])), sorted(kz(s[:, 1]))
        if w[0] < .0006:
            ahead[int(m[0] < 0)][a, c:e] = True
        elif w[1] < .0006:
            back[int(m[1] < 0)][c, a:b] = True
        else:
            slanting[a:max(b, a + 1), c:max(e, c + 1)] = True
    dx, dz = np.diff(X), np.diff(Z)
    solid = inside(*ahead, slanting, X) | inside(*back, slanting.T, Z).T | closed(ahead, back, slanting, dx, dz)
    solid = close(close(solid, dx, slanting).T, dz, slanting.T).T
    return X, Z, solid, S


def main(folder=PUBLIC):
    rooms = read(folder, 'rooms', lambda m: not m.get('frame') and not m.get('high'), ROOMS)
    shell = read(folder if os.path.exists(os.path.join(folder, 'shell.bin')) else PUBLIC, 'shell', lambda m: m['name'].startswith('building.'), SHELL)
    cover, size = [], 0
    for level in range(STOREYS):
        X, Z, solid, _ = storey(level, rooms, shell)
        r = [[round(v * 1000) for v in (X[a], Z[c], X[b], Z[e])] for a, b, c, e in rectangles(solid)]
        r = sorted(q for q in r if min(q[2] - q[0], q[3] - q[1]) > 1)
        cover.append(r if r not in cover else cover.index(r))
        print('cover of storey', level, len(r), 'rectangles', round((solid * np.diff(X)[:, None] * np.diff(Z)).sum(), 2), 'm2', 'as storey %d' % cover[-1] if isinstance(cover[-1], int) else '', flush=True)
    path = os.path.join(folder, 'rooms.json')
    file = json.load(open(path))
    file['cover'] = [c if isinstance(c, int) else sum(c, []) for c in cover]  # mm: x, z, x, z of each rectangle; a number: the same as that storey
    json.dump(file, open(path, 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main(*sys.argv[1:])
