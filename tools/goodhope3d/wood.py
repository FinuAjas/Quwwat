"""The wood of the flame tree (gulmohar), round from its foot to the twigs: python wood.py, after plants_pack.py write.

The general simplification spends nearly all triangles on thousands of thin twigs and leaves the trunk, which stands
right beside the visitor, with four flat sides. Here trunk and branches are built again along the same skeleton: many
sides where a branch is thick, three where it is thin, and rings only where it bends. Every corner also knows its place
around and along its branch, so the bark can follow it. The light comes from the corners already in the file.
Replaces the three solid parts in public/goodhope3d/plants.bin and plants.json.
"""
import bpy  # noqa: F401  (first: Blender's own modules must be there before numpy's)
import subprocess

import numpy as np
from common import *
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import cKDTree
from webfile import WebFile, oct8, to_three

NAME, FLARE = 'gulmohar', 7.8 * .09
# per level: sides for a radius of at least ... metres, thinnest branch, rings at the foot of the trunk, and how far a branch may
# miss its curve: 6 mm for the trunk, 25 mm for the thinnest twigs in the crown, times this number
LEVELS = [
    dict(sides=[(.15, 20), (.10, 16), (.06, 12), (.03, 8), (.018, 5), (.012, 4), (0, 3)], miss=1, least=.0052, foot=(0, .05, .12, .21, .33, .48, .70)),
    dict(sides=[(.15, 12), (.10, 9), (.06, 7), (.03, 5), (.018, 4), (0, 3)], miss=3, least=.0100, foot=(0, .10, .28, .70)),
    dict(sides=[(.15, 7), (.06, 5), (.03, 4), (0, 3)], miss=9, least=.0150, foot=(0, .22, .70)),
]


def skeleton():
    """the nodes of the tree in build_garden.py, caught on their way to becoming tubes"""
    import flora as f
    seen, old = [], f.tubes
    f.tubes = lambda P, p, par, rad, *a, **k: (seen.append((p.copy(), np.array(par), rad.copy())), old(P, p, par, rad, *a, **k))[1]
    f.broadleaf(5, 7.8, 10.5, .30, 18, 'umbrella', 'ellip', .060, .024, 14, 4600, D=.24, thin=.0165, droop=.25, twigs=3, tl=(.24, .55))
    f.tubes = old
    return seen[0]


def branches(p, par, r):
    """every branch from where it leaves its parent to its tip: points, radii, is it the trunk"""
    n, kids = len(p), [[] for _ in p]
    for i in range(1, n):
        kids[par[i]].append(i)
    main = [max(c, key=lambda j: r[j]) if c else -1 for c in kids]
    for s in [0] + [c for i in range(n) for c in kids[i] if c != main[i]]:
        ids = [s]
        while main[ids[-1]] >= 0:
            ids.append(main[ids[-1]])
        q, w = p[ids], r[ids]
        if s:
            q, w = np.vstack([p[par[s]], q]), np.r_[min(r[par[s]] * .8, w[0] * 1.25), w]
        if len(q) > 1:
            yield q, w, s == 0


def tube(q, w, trunk, level):
    """one branch -> corners, normals, place around (0 to 1) and along it (metres), triangles"""
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    at = CubicSpline(L, q) if len(q) > 3 else lambda t: np.stack([np.interp(t, L, q[:, i]) for i in range(3)], -1)
    wide = PchipInterpolator(L, w) if len(q) > 2 else lambda t: np.interp(t, L, w)
    t = np.linspace(0, L[-1], max(3, int(L[-1] / .02)))
    c, rad = at(t), wide(t)
    if rad.max() < level['least']:
        return None
    # the rings that are needed: split the longest miss again and again
    keep = {0, len(t) - 1}
    if trunk:
        keep |= {int(np.abs(t - f).argmin()) for f in level['foot']}
    full = np.c_[c, rad]
    todo = list(zip(sorted(keep)[:-1], sorted(keep)[1:]))
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        s = np.linspace(0, 1, b - a + 1)[:, None]
        miss = np.linalg.norm(full[a:b + 1] - (full[a] * (1 - s) + full[b] * s), axis=1) / (.005 + .00012 / rad[a:b + 1])
        i = int(miss.argmax())
        if miss[i] > level['miss']:
            keep.add(a + i)
            todo += [(a, a + i), (a + i, b)]
    keep = sorted(keep)
    # a frame that turns as little as possible along the branch
    d = np.gradient(c, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    u = np.cross(d[0], [.3, .9, .1])
    U = np.empty_like(c)
    for i in range(len(c)):
        u = u - d[i] * (u @ d[i])
        u = u / np.linalg.norm(u)
        U[i] = u
    W = np.cross(d, U)

    def surface(i, a):
        lift = np.clip(1 - t[i] / FLARE, 0, 1) if trunk else 0
        rr = rad[i] * (1 + lift ** 2.2 * (.75 + .45 * np.sin(a * 5 + 1.3) * np.where(np.cos(a * 2) > 0, 1, .6)))
        return c[i] + rr[:, None] * (np.cos(a)[:, None] * U[i] + np.sin(a)[:, None] * W[i])

    P, N, A, F, rings, n = [], [], [], [], [], 0
    for j, i in enumerate(keep):
        if j == len(keep) - 1:  # the tip
            P.append(c[i][None])
            N.append(d[i][None])
            A.append([[.5, t[i]]])
            rings.append((n, 1))
            n += 1
            continue
        k = next(s for least, s in level['sides'] if rad[i] >= least)
        if rings:
            k = min(k, rings[-1][1])
        a = np.arange(k + 1) * 2 * np.pi / k  # the last corner lies on the first: the bark closes there
        lo, hi = max(0, i - 1), min(len(t) - 1, i + 1)
        along, across = surface(hi, a) - surface(lo, a), surface(i, a + .02) - surface(i, a - .02)
        g = np.cross(across, along)
        P.append(surface(i, a))
        N.append(g / np.linalg.norm(g, axis=1, keepdims=True))
        A.append(np.c_[a / (2 * np.pi), np.full(k + 1, t[i])])
        rings.append((n, k))
        n += k + 1
    for (a, k), (b, m) in zip(rings[:-1], rings[1:]):  # join two rings, also with different numbers of corners
        i = j = 0
        while i < k or (j < m and m > 1):
            if m > 1 and (i == k or (j < m and (j + 1) / m < (i + 1) / k - 1e-9)):
                F.append((a + i, b + j + 1, b + j))
                j += 1
            else:
                F.append((a + i, a + i + 1, b + j))
                i += 1
    return np.concatenate(P), np.concatenate(N), np.concatenate(A), np.array(F)


def published(mesh):
    """a mesh that is already in the file: corners in Blender's axes, normals, light"""
    job = os.path.join(WORK, 'unpack.json')
    subprocess.run(['node', os.path.join(HERE, 'unpack.mjs'), os.path.join(PUBLIC, 'plants'), mesh, job], check=True)
    d = json.load(open(job))
    a, n, l = (np.array(d[k], float).reshape(d['vertices'], -1) for k in ('at', 'dir', 'light'))
    x, y = n[:, 0] / 127, n[:, 1] / 127
    z = 1 - np.abs(x) - np.abs(y)
    low = z < 0
    x, y = np.where(low, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x), np.where(low, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    N = np.stack([x, y, z], -1)
    back = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)
    return back(a[:, :3]), back(N / np.linalg.norm(N, axis=1, keepdims=True)), l[:, :2]


def main():
    meta = json.load(open(os.path.join(PUBLIC, 'plants.json')))
    kind = meta['kinds'][NAME]
    oldP, oldN, oldL = published(f'solid.{NAME}.0')
    oldP *= kind['scale']
    tree, bone = cKDTree(oldP), list(branches(*skeleton()))
    f = WebFile('plants-wood')
    for i, level in enumerate(LEVELS):
        parts, n = [], 0
        for b in bone:
            part = tube(*b, level)
            if part:
                parts.append((*part[:3], part[3] + n))
                n += len(part[0])
        P, N, A, F = (np.concatenate(x) for x in zip(*parts))
        dist, near = tree.query(P, k=10)
        w = np.exp(-(dist / np.maximum(dist[:, 3:4], .02)) ** 2) * (.04 + np.clip((oldN[near] * N[:, None]).sum(-1), 0, 1)) ** 2
        light = (oldL[near] * w[..., None]).sum(1) / w.sum(1, keepdims=True)
        t = F.ravel()
        along = np.round(A[:, 1] * 1000).astype(int) + 1  # millimetres, in two bytes; 0 = a plant without this
        f.mesh(f'solid.{NAME}.{i}', dict(at=(np.c_[np.round(to_three(P) / kind['scale']), np.zeros(len(P))][t], 'i2'), dir=(np.c_[oct8(to_three(N)), np.round(A[:, 0] * 254 - 127), np.zeros(len(P))][t], 'i1'),
                                         light=(np.c_[np.round(light), along >> 8, along & 255][t], 'u1')))
        low = P[F][:, :, 2].mean(1) < 2
        log('level', i, len(F), 'triangles,', int(low.sum()), 'below 2 m; before', kind['solid'][i], '; farthest from the old corners', dist[:, 0].max().round(3))
        kind['solid'][i] = len(F)
    f.write()
    # put the new parts in the place of the old ones
    file = lambda name, end: os.path.join(PUBLIC, f'{name}.{end}')
    new, out = {m['name']: m for m in json.load(open(file('plants-wood', 'json')))['meshes']}, bytearray()
    old, wood = open(file('plants', 'bin'), 'rb').read(), open(file('plants-wood', 'bin'), 'rb').read()
    for j, m in enumerate(meta['meshes']):
        data = wood if m['name'] in new else old
        m = meta['meshes'][j] = new.get(m['name'], m)
        for s in [*m['streams'], *([m] if 'index' in m else [])]:
            key = 'at' if s is not m else 'index'
            at, n = s[key]
            s[key] = [len(out), n]
            out += data[at:at + n]
            out += bytes(-len(out) % 4)
    open(file('plants', 'bin'), 'wb').write(out)
    json.dump(meta, open(file('plants', 'json'), 'w'), separators=(',', ':'))
    for end in ('bin', 'json'):
        os.remove(file('plants-wood', end))
    log('plants.bin', len(old) // 1024, '->', len(out) // 1024, 'KB')


if __name__ == '__main__':
    main()
