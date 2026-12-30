"""A small modelling kit: boxes with chamfers, walls with openings, tubes, turned shapes and curtains.

Everything is collected per material in metres and becomes one Blender mesh with uv in metres.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import numpy as np
from bl import mesh_data


def _box_template(chamfer):
    corners = np.array([(x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)])
    at = {tuple(c): i for i, c in enumerate(corners)}
    v = lambda corner, face: at[tuple(corner)] * 3 + face
    quads, tris = [], []
    for k in range(3):
        a, b = [i for i in range(3) if i != k]
        for s in (0, 1):
            q = []
            for i, j in ((0, 0), (1, 0), (1, 1), (0, 1)):
                c = [0, 0, 0]
                c[k], c[a], c[b] = s, i, j
                q.append(v(c, k))
            quads.append(q)
    if chamfer:
        for e in range(3):
            a, b = [i for i in range(3) if i != e]
            for i in (0, 1):
                for j in (0, 1):
                    c0, c1 = [0, 0, 0], [0, 0, 0]
                    c0[a] = c1[a] = i
                    c0[b] = c1[b] = j
                    c1[e] = 1
                    quads.append([v(c0, a), v(c1, a), v(c1, b), v(c0, b)])
        tris = [[i * 3, i * 3 + 1, i * 3 + 2] for i in range(8)]
    # turn every face outwards, tested on a unit box with a small chamfer
    p = np.repeat(corners, 3, 0).astype(float)
    for i in range(8):
        for k in range(3):
            for ax in range(3):
                if ax != k:
                    p[i * 3 + k, ax] = .1 if corners[i, ax] == 0 else .9

    def outward(f):
        f = np.array(f)
        n = np.cross(p[f[1]] - p[f[0]], p[f[2]] - p[f[0]])
        return f if n @ (p[f].mean(0) - .5) > 0 else f[::-1]

    return corners, np.array([outward(q) for q in quads]), np.array([outward(t) for t in tris]) if tris else None


_SHARP, _CHAMFER = _box_template(False), _box_template(True)


def rot_z(deg, at=(0, 0, 0)):
    a = math.radians(deg)
    m = np.eye(4)
    m[:2, :2] = [[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]
    m[:3, 3] = at
    return m


def rot_x(deg):
    a = math.radians(deg)
    m = np.eye(4)
    m[1:3, 1:3] = [[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]
    return m


def crossing(A, B, eps=1e-4):
    """for pairs of flat triangles: do they overlap by more than eps? (some edge separates them if not)"""
    apart_ = np.zeros(len(A), bool)
    for T in (A, B):
        for e in range(3):
            d = T[:, (e + 1) % 3] - T[:, e]
            axis = np.stack([-d[:, 1], d[:, 0]], 1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-12)[:, None]
            p, q = np.einsum('nij,nj->ni', A, axis), np.einsum('nij,nj->ni', B, axis)
            apart_ |= (p.max(1) <= q.min(1) + eps) | (q.max(1) <= p.min(1) + eps)
    return ~apart_


def apart(P, face=None, gap=.0003):
    """Faces that lie in one plane, look the same way and overlap turn black in a render. For triangles P (and the number
    of the face each belongs to) this returns how far to pull them back to avoid that; the last one added stays in front."""
    face = np.arange(len(P)) if face is None else face
    g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]).astype(float)
    size = np.linalg.norm(g, axis=1)
    n = g / np.maximum(size, 1e-12)[:, None]
    way, dist = np.round(n * 500).astype(int), np.einsum('ij,ij->i', P[:, 0], n)
    order = np.flatnonzero(size > 4e-6)
    order = order[np.lexsort((dist[order], *way[order].T))]
    new = (np.diff(way[order], axis=0) != 0).any(1) | (np.diff(dist[order]) > 3e-5)
    over = {}
    for tri in np.split(order, np.flatnonzero(new) + 1):  # one plane at a time
        if len(tri) < 2:
            continue
        flat = [a for a in range(3) if a != np.argmax(np.abs(n[tri[0]]))]
        Q = P[tri][:, :, flat].astype(float)
        lo, hi = Q.min(1) + 1e-4, Q.max(1)
        for c in range(0, len(tri), 500):
            near = (lo[c:c + 500, None] < hi[None]).all(2) & (lo[None] < hi[c:c + 500, None]).all(2) & (face[tri[c:c + 500], None] < face[tri][None])
            i, j = np.nonzero(near)
            hit = crossing(Q[c + i], Q[j])
            for a, b in zip(face[tri[c + i[hit]]].tolist(), face[tri[j[hit]]].tolist()):
                over.setdefault(a, set()).add(b)
    layer = np.zeros(face.max() + 1)
    for i in sorted(over, reverse=True):
        layer[i] = 1 + max(layer[j] for j in over[i])
    return (n * (gap * layer[face])[:, None]).astype(P.dtype)


class Kit:
    def __init__(self, seed=1):
        self.rng = np.random.default_rng(seed)
        self.parts = []  # (vertices, [faces], uv per corner list, material, smooth, random)
        self.M = None    # set to a 4x4 matrix to place what follows

    def _add(self, v, faces, uvs, mat, smooth):
        v = np.asarray(v, 'f8')
        if self.M is not None:
            v = v @ self.M[:3, :3].T + self.M[:3, 3]
            if np.linalg.det(self.M[:3, :3]) < 0:
                faces, uvs = [f[:, ::-1] for f in faces], [u[:, ::-1] for u in uvs]
        self.parts.append((v, faces, uvs, mat, smooth, self.rng.random()))

    def box(self, x0, y0, z0, x1, y1, z1, mat, c=0.0):
        lo, hi = np.minimum((x0, y0, z0), (x1, y1, z1)).astype(float), np.maximum((x0, y0, z0), (x1, y1, z1)).astype(float)
        d = hi - lo
        c = min(c, d.min() * .45)
        corners, quads, tris = _CHAMFER if c > 0 else _SHARP
        v = np.where(np.repeat(corners, 3, 0) == 0, lo, hi)
        if c > 0:
            inset = np.where(np.repeat(corners, 3, 0) == 0, c, -c)
            inset[np.arange(24), np.arange(24) % 3] = 0
            v = v + inset
        long = int(d.argmax())
        off = self.rng.random(2) * 7

        def uv(f):  # u runs along the longest side of the box, so wood grain follows the board
            p = v[f]
            n = np.abs(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])).argmax(1)
            out = np.empty(f.shape + (2,))
            for i, k in enumerate(n):
                ax = [a for a in range(3) if a != k]
                if long in ax:
                    ax = [long] + [a for a in ax if a != long]
                out[i] = p[i][:, ax] + off
            return out

        fs = [quads] + ([tris] if c > 0 else [])
        self._add(v, fs, [uv(f) for f in fs], mat, False)

    def slab(self, x0, y0, x1, y1, z0, z1, mat, c=0.0):
        """a box whose uv is simply x, y: for floors and ceilings"""
        self.box(x0, y0, z0, x1, y1, z1, mat, c)
        v, fs, uvs, m, s, r = self.parts[-1]
        base = np.where(np.repeat((_CHAMFER if c > 0 else _SHARP)[0], 3, 0) == 0, (x0, y0, z0), (x1, y1, z1)).astype(float)
        self.parts[-1] = (v, fs, [base[f][..., :2] for f in fs], m, s, r)

    def wall(self, axis, a0, a1, p0, p1, z0, z1, mat, holes=(), uvw=False):
        """solid wall along axis 'x' or 'y' from a0 to a1, between p0 and p1; holes = [(a0, a1, z0, z1), ...]"""
        xs = sorted({a0, a1, *[min(max(h[i], a0), a1) for h in holes for i in (0, 1)]})
        zs = sorted({z0, z1, *[min(max(h[i], z0), z1) for h in holes for i in (2, 3)]})
        inside = lambda x, z: any(h[0] < x < h[1] and h[2] < z < h[3] for h in holes)
        V, F, U, n = [], [], [], 0
        P = (lambda a, p, z: (a, p, z)) if axis == 'x' else (lambda a, p, z: (p, a, z))

        def quad(pts, uv):
            nonlocal n
            V.extend(pts)
            U.append(uv)
            F.append([n, n + 1, n + 2, n + 3])
            n += 4

        solid = {(i, j): not inside((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2) for i in range(len(xs) - 1) for j in range(len(zs) - 1)}
        flip = axis == 'y'
        for (i, j), s in solid.items():
            if not s:
                continue
            x_, X_, z_, Z_ = xs[i], xs[i + 1], zs[j], zs[j + 1]
            faces = [([P(x_, p0, z_), P(X_, p0, z_), P(X_, p0, Z_), P(x_, p0, Z_)], [(x_, z_), (X_, z_), (X_, Z_), (x_, Z_)]),
                     ([P(X_, p1, z_), P(x_, p1, z_), P(x_, p1, Z_), P(X_, p1, Z_)], [(X_, z_), (x_, z_), (x_, Z_), (X_, Z_)])]
            if not solid.get((i - 1, j)):
                faces.append(([P(x_, p1, z_), P(x_, p0, z_), P(x_, p0, Z_), P(x_, p1, Z_)], [(p1, z_), (p0, z_), (p0, Z_), (p1, Z_)]))
            if not solid.get((i + 1, j)):
                faces.append(([P(X_, p0, z_), P(X_, p1, z_), P(X_, p1, Z_), P(X_, p0, Z_)], [(p0, z_), (p1, z_), (p1, Z_), (p0, Z_)]))
            if not solid.get((i, j - 1)):
                faces.append(([P(x_, p1, z_), P(X_, p1, z_), P(X_, p0, z_), P(x_, p0, z_)], [(x_, p1), (X_, p1), (X_, p0), (x_, p0)]))
            if not solid.get((i, j + 1)):
                faces.append(([P(x_, p0, Z_), P(X_, p0, Z_), P(X_, p1, Z_), P(x_, p1, Z_)], [(x_, p0), (X_, p0), (X_, p1), (x_, p1)]))
            for pts, uv in faces:
                quad(pts, uv)
        f, u = np.array(F), np.array(U, float)
        if flip:
            f, u = f[:, ::-1], u[:, ::-1]
        self._add(np.array(V), [f], [u], mat, False)

    def sheet(self, grid, mat, uv=None, smooth=True):
        """a surface from a (n, m, 3) grid of points"""
        g = np.asarray(grid, float)
        n, m = g.shape[:2]
        i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij')
        b = (i * m + j).ravel()
        f = np.stack([b, b + 1, b + m + 1, b + m], -1)
        if uv is None:
            du = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g[:, m // 2], axis=0), axis=1))]
            dv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(g[n // 2], axis=0), axis=1))]
            uv = np.stack(np.broadcast_arrays(du[:, None], dv[None]), -1)
        self._add(g.reshape(-1, 3), [f], [np.asarray(uv, float).reshape(-1, 2)[f]], mat, smooth)

    def tube(self, pts, r, mat, sides=12, caps=True):
        p = np.asarray(pts, float)
        r = np.broadcast_to(np.asarray(r, float), len(p))
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
        u = np.cross(t[0], (0, 0, 1.) if abs(t[0][2]) < .9 else (1., 0, 0))
        ring = []
        a = np.linspace(0, 2 * np.pi, sides + 1)
        for q, d, k in zip(p, t, r):
            u = u - d * (u @ d)
            u /= np.linalg.norm(u) + 1e-12
            w = np.cross(d, u)
            ring.append(q + k * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w))
        self.sheet(np.array(ring), mat)
        if caps:
            for k, s in ((0, 1), (-1, -1)):
                c = ring[k][:-1][::s]
                n = len(c)
                self._add(np.vstack([c, c.mean(0)]), [np.array([(n, (i + 1) % n, i) for i in range(n)])], [np.zeros((n, 3, 2))], mat, False)

    def lathe(self, profile, mat, at=(0, 0, 0), n=40, sx=1.0, sy=1.0):
        """turned shape: profile = [(radius, z), ...] from the bottom outside upwards"""
        q = np.asarray(profile, float)
        a = np.linspace(0, 2 * np.pi, n + 1)
        g = np.stack([q[:, :1] * np.cos(a) * sx + at[0], q[:, :1] * np.sin(a) * sy + at[1], np.repeat(q[:, 1:], n + 1, 1) + at[2]], -1)
        self.sheet(g, mat)

    def disc(self, at, r, mat, n=32, up=True):
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        v = np.vstack([np.c_[np.cos(a) * r + at[0], np.sin(a) * r + at[1], np.full(n, at[2])], at])
        f = np.array([(n, i, (i + 1) % n) for i in range(n)])
        self._add(v, [f if up else f[:, ::-1]], [v[f][..., :2]], mat, False)

    def ellipsoid(self, at, r, mat, n=24, z0=-1.0):
        t = np.linspace(math.asin(max(-1, z0)), math.pi / 2, n // 2)
        self.lathe([(math.cos(i) * r[0], math.sin(i) * r[2]) for i in t], mat, at, n, 1, r[1] / r[0])

    def curtain(self, axis, a0, a1, p, z0, z1, mat, fold=.095, depth=.045, gather=1.0):
        """hanging cloth with soft, slightly uneven folds"""
        w = abs(a1 - a0)
        k = max(2, round(w / fold))
        n, m = k * 14 + 1, 26
        t = np.linspace(0, 1, n)
        h = np.linspace(0, 1, m)
        ph = np.cumsum(1 + .35 * np.sin(np.linspace(0, 5, n) + self.rng.random() * 6) + .12 * self.rng.normal(size=n))
        ph = ph / ph[-1] * k * 2 * np.pi
        amp = depth * (.75 + .35 * np.sin(t * 9 + self.rng.random() * 6))
        wave = np.sin(ph)[:, None] * amp[:, None] * (.55 + .45 * h[None] ** .6 + .10 * np.sin(h * 7 + t[:, None] * 5)[...])
        sway = .010 * np.sin(h[None] * 3 + t[:, None] * 11 + self.rng.random() * 6)
        mid = (a0 + a1) / 2
        a = a0 + (a1 - a0) * t[:, None] * np.ones(m)
        a = mid + (a - mid) * (1 - (1 - gather) * np.sin(np.pi * h) ** 1.2) + .006 * np.cos(ph)[:, None]
        z = z1 + (z0 - z1) * h[None] * np.ones((n, 1))
        g = np.stack([a, p + wave + sway, z], -1) if axis == 'x' else np.stack([p + wave + sway, a, z], -1)
        self.sheet(g, mat)

    def mesh(self, name, mats):
        """one Blender mesh; mats maps a material name to a Blender material"""
        used = sorted({p[3] for p in self.parts})
        missing = [u for u in used if u not in mats]
        assert not missing, missing
        slot = {u: i for i, u in enumerate(used)}
        V, tri, quad, n = [], [], [], 0
        for v, fs, uvs, mat, smooth, r in self.parts:
            for f, u in zip(fs, uvs):
                (tri if f.shape[1] == 3 else quad).append((f + n, u, np.full(len(f), slot[mat]), np.full(len(f), smooth)))
            V.append(np.c_[v, np.full(len(v), r)])
            n += len(v)
        V = np.concatenate(V)
        groups = [g for g in (quad, tri) if g]
        faces = [np.concatenate([x[0] for x in g]) for g in groups]
        uv = np.concatenate([np.concatenate([x[1] for x in g]).reshape(-1, 2) for g in groups])
        midx = np.concatenate([np.concatenate([x[2] for x in g]) for g in groups])
        smooth = np.concatenate([np.concatenate([x[3] for x in g]) for g in groups])
        # faces that share a plane get corners of their own, a little further back
        first = np.concatenate([f.min(1) for f in faces])
        number = np.empty(len(first), int)
        number[np.argsort(first, kind='stable')] = np.arange(len(first))  # in the order they were added
        tris = [(f[:, :3], f[:, [0, 2, 3]]) if f.shape[1] == 4 else (f,) for f in faces]
        numbers = np.split(number, np.cumsum([len(f) for f in faces])[:-1])
        back = apart(np.concatenate([V[t, :3] for ts in tris for t in ts]), np.concatenate([m for ts, m in zip(tris, numbers) for _ in ts]))
        at = 0
        for f, ts in zip(faces, tris):
            pull = back[at:at + len(f)]
            at += len(f) * len(ts)
            m = np.flatnonzero(pull.any(1))
            own = V[f[m]]
            own[..., :3] -= pull[m][:, None]
            f[m] = len(V) + np.arange(own.shape[0] * own.shape[1]).reshape(-1, f.shape[1])
            V = np.concatenate([V, own.reshape(-1, 4)])
        return mesh_data(name, V[:, :3], faces, uv=uv, attrs={'r': V[:, 3]}, mats=[mats[u] for u in used], midx=midx, smooth=smooth)
