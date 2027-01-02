"""Light pictures for flat surfaces: finds the flat areas, lays them out in one picture, and says where in space every
pixel of that picture lies."""
import os
import re

import numpy as np
import shapely
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from common import PUBLIC, face_normals, log


def islands(P, flat=1.5e-3):
    """number of the flat, connected area each triangle belongs to"""
    n, _ = face_normals(P)
    way = np.round(n * 200).astype(int)
    dist = np.einsum('ij,ij->i', P[:, 0].astype('f8'), n)
    o = np.lexsort((dist, *way.T))
    new = np.r_[True, (np.diff(way[o], axis=0) != 0).any(1) | (np.diff(dist[o]) > flat)]
    plane = np.empty(len(P), int)
    plane[o] = np.cumsum(new) - 1
    k = np.round(P.reshape(-1, 3) / 2e-3).astype('i8')
    _, inv = np.unique(np.c_[np.repeat(plane, 3), k], axis=0, return_inverse=True)
    inv = inv.ravel().reshape(-1, 3)
    m = inv.max() + 1
    e = np.r_[inv[:, :2], inv[:, 1:]]
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (m, m)), False)
    _, out = np.unique(lab[inv[:, 0]], return_inverse=True)
    return out.ravel()


def overlap(P, by=.001, near=.002):
    """Where pieces of one wall meet, each reaches a millimetre over the next one. They only touch along lines on which one has
    more corners than the other, and there some dots of a screen show what lies behind: a thin dotted line across the wall."""
    n, size = face_normals(P)
    s = np.flatnonzero((size > 1e-7) & (np.abs(n).max(1) > .9999))  # along the axes: all walls and slabs are
    turn, S = np.round(n[s]).astype(int), P[s].astype('f8')
    axis = np.abs(turn).argmax(1)
    plane = np.unique(np.c_[axis * np.take_along_axis(turn, axis[:, None], 1)[:, 0] + 10 * turn.sum(1), np.round(np.einsum('ij,ij->i', S.mean(1), turn) / 5e-4).astype(int)], axis=0, return_inverse=True)[1].ravel()
    V = np.unique(np.round(S.reshape(-1, 3), 4), axis=0, return_inverse=True)[1].reshape(-1, 3)
    P, moved = P.astype('f8'), 0
    for k in range(plane.max() + 1):
        own = np.flatnonzero(plane == k)
        m, flat, T, v = turn[own[0]], [i for i in range(3) if i != axis[own[0]]], S[own], V[own]
        a, b = np.minimum(v, np.roll(v, -1, 1)), np.maximum(v, np.roll(v, -1, 1))
        _, which, count = np.unique(np.c_[a.ravel(), b.ravel()], axis=0, return_inverse=True, return_counts=True)
        which = which.ravel()  # triangles with a side in common are one piece; sides of one triangle only are its border
        piece = connected_components(coo_matrix((np.ones(len(which)), (np.repeat(np.arange(len(own)), 3), len(own) + which)), (len(own) + len(count),) * 2), False)[1][:len(own)]
        t, i = np.nonzero((count[which] == 1).reshape(-1, 3))
        A, d = T[t, i], T[t, (i + 1) % 3] - T[t, i]
        out = np.cross(d, m)
        long = np.linalg.norm(out, axis=1)
        keep = long > 1e-3
        t, i, A, d, out = t[keep], i[keep], A[keep], d[keep], out[keep] / long[keep][:, None]
        spots = A[:, None] + np.array([.02, .1, .3, .5, .7, .9, .98])[None, :, None] * d[:, None] + out[:, None] * near  # does the wall go on there, in another piece?
        q, on = spots.reshape(-1, 3)[:, flat], np.zeros(spots.shape[0] * spots.shape[1], bool)
        mine = np.repeat(piece[t], spots.shape[1])
        side = lambda p, r: (r[:, 0] - p[:, 0]) * (q[:, None, 1] - p[:, 1]) - (r[:, 1] - p[:, 1]) * (q[:, None, 0] - p[:, 0])
        f = np.stack([side(T[:, j][:, flat], T[:, (j + 1) % 3][:, flat]) for j in range(3)])
        on = (((f >= -1e-9).all(0) | (f <= 1e-9).all(0)) & (piece[None] != mine[:, None])).any(1).reshape(spots.shape[:2]).any(1)
        ways = {}
        for j in np.flatnonzero(on):
            for c in (v[t[j], i[j]], v[t[j], (i[j] + 1) % 3]):
                ways.setdefault((piece[t[j]], c), []).append(out[j])
        for j in range(len(own)):
            for c in range(3):
                O = ways.get((piece[j], v[j, c]))
                if O:
                    O = [o for g, o in enumerate(O) if all(o @ q_ < .999 for q_ in O[:g])]
                    if all(o @ q_ > -.99 for o in O for q_ in O):  # a corner between two sides moves away from both
                        P[s[own[j]], c] += np.linalg.lstsq(np.array(O), np.full(len(O), by), rcond=None)[0]
                        moved += 1
    log('joints in walls closed: corners moved', moved, 'of', 3 * len(s))
    return P


class Hidden:
    """Can nobody see a place? Rays run from it in all directions. None of them may leave the building, neither closed nor with one
    of its storeys opened: cut off at that height, furnished, and with the cover over its walls (rooms.*, if step 12 has made it)."""
    def __init__(s, P):
        import bpy  # noqa: F401 (mathutils comes with it)
        from mathutils.bvhtree import BVHTree
        from webfile import Packed
        tree = lambda T: BVHTree.FromPolygons(T.reshape(-1, 3).tolist(), np.arange(len(T) * 3).reshape(-1, 3).tolist())
        s.states, k = [(1e9, -1e9, tree(P), None)], np.arange(128) + .5
        up = k / 128
        s.dome = np.c_[np.sqrt(1 - up ** 2) * np.cos(k * 2.39996), np.sqrt(1 - up ** 2) * np.sin(k * 2.39996), up]
        if os.path.exists(os.path.join(PUBLIC, 'rooms.json')):
            f = Packed('rooms')
            part = {m['name']: f.read(m['name'])[2] for m in f.file['meshes'] if re.fullmatch(r'(flat|corner|frame)\.\d|back\.\w+', m['name'])}
            for n, cover in enumerate(f.file['cover']):
                low, cut = .6 + 3.05 * n, .6 + 3.05 * n + 1.85
                rooms = np.concatenate([v for k, v in part.items() if k != ('back.upper' if n == 0 else 'back.ground')]) + [0, 0, low]
                x0, y0, x1, y1 = np.array(cover).reshape(-1, 4).T / 1e3
                s.states.append((cut, low - 6.7, tree(np.concatenate([P[P[..., 2].min(1) < cut], rooms[rooms[..., 2].min(1) < cut]])), (x0, -y1, x1, -y0)))

    def __call__(s, points, axis):
        """points beside a face that looks along this axis: are both its sides hidden?"""
        for cut, low, tree, cover in s.states:
            for j, p in enumerate(points[(points[:, 2] < cut) & (points[:, 2] > low)]):
                turn = np.array([[np.cos(j), -np.sin(j), 0], [np.sin(j), np.cos(j), 0], [0, 0, 1]])
                for side in (1, -1):
                    way = np.roll((s.dome @ turn) * [1, 1, side], axis - 2, 1)
                    o = p.copy()
                    o[axis] += side * .003
                    far = np.where(way[:, 2] > 1e-6, (cut - o[2]) / np.maximum(way[:, 2], 1e-6), 1e9)
                    for d, l in zip(way, far):
                        if tree.ray_cast(o, d, l)[0] is None:
                            x, y = o[:2] + d[:2] * l
                            if cover is None or d[2] <= 1e-6 or not ((x > cover[0]) & (x < cover[2]) & (y > cover[1]) & (y < cover[3])).any():
                                return False
        return True


def notched(T, boxes):
    """A triangle without some boxes, all in one plane, as triangles that share their corners, so no slits open between them.
    -> the new corners as shares of the old ones"""
    rest = shapely.Polygon(T).difference(shapely.union_all([shapely.box(*b) for b in boxes]))
    new = np.array([np.array(t.exterior.coords)[:3] for t in shapely.get_parts(shapely.constrained_delaunay_triangles(rest)) if t.area > 1e-8]).reshape(-1, 3, 2)
    turn = lambda t: np.cross(np.r_[t[1] - t[0], 0], np.r_[t[2] - t[0], 0])[2]
    new = np.array([t if turn(t) * turn(T) > 0 else t[::-1] for t in new]).reshape(-1, 3, 2)
    return np.einsum('ij,tcj->tci', np.linalg.inv(np.c_[T, np.ones(3)].T), np.concatenate([new, np.ones((*new.shape[:2], 1))], 2))


def buried(P, flat, rest, hidden, deep=.03):
    """Side faces that go into a wall from its closed surface: their edges lie exactly in it, or overlap() has moved them out by a
    millimetre, and there some dots of a screen show the side face: thin dotted lines again. Returns what backstairs.carve does, to
    take their first centimetres away where the wall goes on at both sides of them and nobody can see them (a slab that runs into a
    thin sheet is seen from behind it, and beside a window one sees the side face, too: there they stay)."""
    n, size = face_normals(P)
    good = (size > 1e-7) & (np.abs(n).max(1) > .9999)
    turn, axis, Q = np.round(n).astype(int), np.abs(n).argmax(1), np.round(P.astype('f8'), 4)
    walls = {}
    for t in np.flatnonzero(flat & good):
        walls.setdefault((axis[t], turn[t, axis[t]], Q[t, 0, axis[t]]), []).append(t)
    walls = {k: Q[v] for k, v in walls.items()}

    def covered(T, k, q, x, y):
        side = lambda i, j: (x - T[:, i, k]) * (T[:, j, q] - T[:, i, q]) - (y - T[:, i, q]) * (T[:, j, k] - T[:, i, k])
        f = np.stack([side(0, 1), side(1, 2), side(2, 0)])
        return ((f >= 0).all(0) | (f <= 0).all(0)).any()

    boxes, known = {}, {}
    for t in np.flatnonzero(rest & good):
        q = axis[t]
        for c in range(3):
            a, b, far = Q[t, c], Q[t, (c + 1) % 3], Q[t, (c + 2) % 3]
            k = np.abs(b - a).argmax()
            if (np.abs(b - a) > 5e-5).sum() != 1 or abs(b[k] - a[k]) < .02:
                continue
            w = 3 - k - q
            for way in (-1, 1):
                T = [walls[key] for key in ((w, way, np.round(a[w] - way * out, 4)) for out in (0, .001)) if key in walls]
                if not T or (far[w] - a[w]) * way >= 0:
                    continue
                T = np.concatenate(T)
                lo, hi = sorted((a[k], b[k]))
                T = T[(T[:, :, k].min(1) < hi) & (T[:, :, k].max(1) > lo) & (T[:, :, q].min(1) < a[q] + .01) & (T[:, :, q].max(1) > a[q] - .01)]
                at = np.unique(np.r_[lo, hi, np.clip(T[:, :, k], lo, hi).ravel()])
                jobs = [(x0, x1) for x0, x1 in zip(at[:-1], at[1:]) if x1 - x0 > .0015 and all(covered(T, k, q, (x0 + x1) / 2, a[q] + s) for s in (-.003, .003))]
                while jobs:
                    x0, x1 = jobs.pop()
                    if x1 - x0 > .5:
                        x = np.linspace(x0, x1, int((x1 - x0) / .5) + 2)
                        jobs += list(zip(x[:-1], x[1:]))
                        continue
                    key = (q, a[q], w, a[w], way, round(x0, 4), round(x1, 4))
                    if key not in known:
                        p = np.zeros((9, 3))
                        p[:, q], p[:, k] = a[q], np.repeat([min(x0 + .002, (x0 + x1) / 2), (x0 + x1) / 2, max(x1 - .002, (x0 + x1) / 2)], 3)
                        p[:, w] = a[w] - way * np.tile([.004, .015, deep - .003], 3)
                        known[key] = hidden(p, q)
                    if known[key]:
                        box = np.zeros((2, 3))
                        box[:, k], box[:, w] = (x0, x1), sorted((a[w] + way * 5e-4, a[w] - way * deep))
                        boxes.setdefault((q, a[q]), []).append(box)
                    elif x1 - x0 > .06:
                        jobs += [(x0, (x0 + x1) / 2), ((x0 + x1) / 2, x1)]
    gone, of, shares = [], [], []
    for (q, at), some in boxes.items():
        plane, some = [(q + 1) % 3, (q + 2) % 3], np.array(some)
        for t in np.flatnonzero(rest & (np.abs(Q[:, :, q] - at) < 5e-5).all(1)):
            T = P[t][:, plane].astype('f8')
            b = some[(some[:, 1][:, plane] > T.min(0)).all(1) & (some[:, 0][:, plane] < T.max(0)).all(1)][:, :, plane]
            if len(b) and size[t] > 1e-7:
                new = notched(T, b.reshape(-1, 4))
                gone.append(t)
                of += [t] * len(new)
                shares.append(new)
    gone, of, shares = np.array(gone, int), np.array(of, int), np.concatenate(shares) if shares else np.zeros((0, 3, 3))
    log('side faces cut behind closed walls', len(gone), 'into', len(of), '; strips looked at', len(known), 'hidden', sum(known.values()))
    return gone, of, shares


def _axes(n):
    u = np.cross([0, 0, 1.], n) if abs(n[2]) < .7 else np.array([1., 0, 0])
    u = u - n * (u @ n)
    u /= np.linalg.norm(u)
    return u, np.cross(n, u)


def pack(sizes, width):
    """lowest-first packing: (w, h) rectangles into a strip; returns their corners and the height used"""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    sky = [(0, 0, width)]  # x, y, length
    at = np.zeros((len(sizes), 2), int)
    for i in order:
        w, h = sizes[i]
        best = None
        for j in range(len(sky)):
            x, y, room, k = sky[j][0], 0, 0, j
            if x + w > width:
                break
            while room < w:
                y = max(y, sky[k][1])
                room += sky[k][2]
                k += 1
            if best is None or y < best[0]:
                best = (y, x, j)
        y, x, j = best
        at[i] = x, y
        new, end = [], x + w
        for sx, sy, sl in sky:
            if sx + sl <= x or sx >= end:
                new.append((sx, sy, sl))
                continue
            if sx < x:
                new.append((sx, sy, x - sx))
            if sx + sl > end:
                new.append((end, sy, sx + sl - end))
        new.append((x, y + h, w))
        new.sort()
        sky = [new[0]]
        for sx, sy, sl in new[1:]:
            if sy == sky[-1][1]:
                sky[-1] = (sky[-1][0], sy, sky[-1][2] + sl)
            else:
                sky.append((sx, sy, sl))
    return at, max(at[i][1] + sizes[i][1] for i in range(len(sizes)))


@njit(cache=True)
def _cover(tri, isl, off, w, h, best, su, sv):
    """for every pixel of every area the nearest point that lies on one of its triangles (all in pixels)"""
    for t in range(len(tri)):
        i = isl[t]
        a, b, c = tri[t]
        x0, x1 = max(0, int(min(a[0], b[0], c[0]) - 2)), min(w[i] - 1, int(max(a[0], b[0], c[0]) + 3))
        y0, y1 = max(0, int(min(a[1], b[1], c[1]) - 2)), min(h[i] - 1, int(max(a[1], b[1], c[1]) + 3))
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-9:
            continue
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                px, py = float(x), float(y)
                e0 = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area
                e1 = ((c[0] - b[0]) * (py - b[1]) - (c[1] - b[1]) * (px - b[0])) / area
                e2 = ((a[0] - c[0]) * (py - c[1]) - (a[1] - c[1]) * (px - c[0])) / area
                if e0 >= 0 and e1 >= 0 and e2 >= 0:
                    d, qx, qy = 0., px, py
                else:
                    d, qx, qy = 1e18, px, py
                    for p, q in ((a, b), (b, c), (c, a)):
                        dx, dy = q[0] - p[0], q[1] - p[1]
                        s = ((px - p[0]) * dx + (py - p[1]) * dy) / max(dx * dx + dy * dy, 1e-12)
                        s = min(1., max(0., s))
                        rx, ry = p[0] + s * dx, p[1] + s * dy
                        dd = (rx - px) ** 2 + (ry - py) ** 2
                        if dd < d:
                            d, qx, qy = dd, rx, ry
                    if d > 4.5:
                        continue
                k = off[i] + y * w[i] + x
                if d < best[k]:
                    best[k], su[k], sv[k] = d, qx, qy


def layout(P, isl, step, width=2048, gap=1, inset=.010, seen=None, rim=.5):
    """P: flat triangles, isl: area numbers, step(centre, normal, size) -> metres per pixel of an area.
    seen: (points, area numbers) that can be seen at all: an area only covers these, plus a rim in metres.
    Returns corner positions in the picture (pixels), the picture's height, and for every used pixel its place in the
    picture, its point in space and its normal"""
    n, a = face_normals(P)
    k = isl.max() + 1
    big = np.zeros(k, int)
    o = np.argsort(a)
    big[isl[o]] = o  # the biggest triangle of each area gives its plane
    uvw = np.zeros((k, 3, 3))
    for i in range(k):
        u, v = _axes(n[big[i]])
        uvw[i] = u, v, n[big[i]]
    pu = np.einsum('fcx,fx->fc', P, uvw[isl, 0])
    pv = np.einsum('fcx,fx->fc', P, uvw[isl, 1])
    dist = np.einsum('ix,ix->i', P[big, 0], uvw[:, 2])
    lo, hi = np.full((k, 2), 1e9), np.full((k, 2), -1e9)
    for j, q in enumerate((pu, pv)):
        np.minimum.at(lo[:, j], isl, q.min(1))
        np.maximum.at(hi[:, j], isl, q.max(1))
    if seen is not None:
        l2, h2 = np.full((k, 2), 1e9), np.full((k, 2), -1e9)
        for j in (0, 1):
            q = np.einsum('px,px->p', seen[0], uvw[seen[1], j])
            np.minimum.at(l2[:, j], seen[1], q - rim)
            np.maximum.at(h2[:, j], seen[1], q + rim)
        have = l2[:, 0] < h2[:, 0]
        lo[have], hi[have] = np.maximum(lo, l2)[have], np.minimum(hi, h2)[have]
    centre = (lo + hi) / 2
    c3 = centre[:, :1] * uvw[:, 0] + centre[:, 1:] * uvw[:, 1] + dist[:, None] * uvw[:, 2]
    d = np.array([step(c3[i], uvw[i, 2], hi[i] - lo[i]) for i in range(k)])
    size = np.maximum(np.ceil((hi - lo) / d[:, None] - 1e-6).astype(int) + 1, 2)
    size = np.minimum(size, width - 2 * gap)
    d2 = (hi - lo) / (size - 1)  # exactly to the edges, a touch different per direction
    at, H = pack([(int(w) + gap, int(h) + gap) for w, h in size], width)
    tri = np.stack([(pu - lo[isl, 0][:, None]) / d2[isl, 0][:, None], (pv - lo[isl, 1][:, None]) / d2[isl, 1][:, None]], -1)
    off = np.r_[0, np.cumsum(size[:, 0] * size[:, 1])]
    best, su, sv = np.full(off[-1], 1e18), np.zeros(off[-1]), np.zeros(off[-1])
    _cover(tri, isl, off, size[:, 0], size[:, 1], best, su, sv)
    own = np.repeat(np.arange(k), size[:, 0] * size[:, 1])
    idx = np.arange(off[-1]) - off[own]
    x, y = idx % size[own, 0], idx // size[own, 0]
    # points stay a little away from the edges, where other parts begin
    m = np.minimum(inset / d2[own], .45)
    su, sv = np.clip(su, m[:, 0], size[own, 0] - 1 - m[:, 0]), np.clip(sv, m[:, 1], size[own, 1] - 1 - m[:, 1])
    used = best < 4.5
    U, V = lo[own, 0] + su * d2[own, 0], lo[own, 1] + sv * d2[own, 1]
    pos = U[:, None] * uvw[own, 0] + V[:, None] * uvw[own, 1] + dist[own][:, None] * uvw[own, 2]
    corner = at[isl][:, None] + tri + .5
    log(k, 'flat areas in a picture of', width, 'x', H, 'pixels,', int(used.sum()), 'used')
    return dict(corner=corner, height=int(H), at=at, size=size, off=off, own=own, x=at[own, 0] + x, y=at[own, 1] + y, used=used, pos=pos, nor=uvw[own, 2], step=d2)


@njit(cache=True)
def _smooth(img, ok, w, h, off, rad, tight):
    """edge-keeping blur inside every area"""
    out = img.copy()
    for i in range(len(w)):
        o, W, H = off[i], w[i], h[i]
        for y in range(H):
            for x in range(W):
                k = o + y * W + x
                if not ok[k]:
                    continue
                c0 = img[k, 0] + img[k, 1] + img[k, 2] + 1e-4
                s0 = s1 = s2 = sw = 0.
                for dy in range(-rad, rad + 1):
                    yy = y + dy
                    if yy < 0 or yy >= H:
                        continue
                    for dx in range(-rad, rad + 1):
                        xx = x + dx
                        if xx < 0 or xx >= W:
                            continue
                        q = o + yy * W + xx
                        if not ok[q]:
                            continue
                        c1 = img[q, 0] + img[q, 1] + img[q, 2] + 1e-4
                        t = (c1 - c0) / (c1 + c0) * 2 / tight
                        g = np.exp(-(dx * dx + dy * dy) / (.5 * rad * rad) - .5 * t * t)
                        s0 += g * img[q, 0]
                        s1 += g * img[q, 1]
                        s2 += g * img[q, 2]
                        sw += g
                out[k, 0], out[k, 1], out[k, 2] = s0 / sw, s1 / sw, s2 / sw
    return out


@njit(cache=True)
def _fill(img, ok, w, h, off):
    """areas without a value take that of the nearest pixel that has one"""
    for i in range(len(w)):
        o, W, H = off[i], w[i], h[i]
        n = 0
        for k in range(o, o + W * H):
            n += ok[k]
        if n == 0 or n == W * H:
            continue
        good = ok[o:o + W * H].copy()
        while True:
            new = []
            for y in range(H):
                for x in range(W):
                    if good[y * W + x]:
                        continue
                    s0 = s1 = s2 = sw = 0.
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            yy, xx = y + dy, x + dx
                            if 0 <= yy < H and 0 <= xx < W and good[yy * W + xx]:
                                g = 1. if dx * dy == 0 else .7
                                q = o + yy * W + xx
                                s0 += g * img[q, 0]
                                s1 += g * img[q, 1]
                                s2 += g * img[q, 2]
                                sw += g
                    if sw > 0:
                        k = o + y * W + x
                        img[k, 0], img[k, 1], img[k, 2] = s0 / sw, s1 / sw, s2 / sw
                        new.append(y * W + x)
            if len(new) == 0:
                break
            for q in new:
                good[q] = True


def apart(L, isl, width, rim=2):
    """The same areas in another arrangement: each begins at an even place and has a rim of its own on every side, so nothing
    from its neighbours mixes in when the picture is made half as large or is stored with losses. isl: area number of every
    triangle in L['corner']"""
    even = lambda n: -(-n // 2) * 2
    at, H = pack([(min(even(int(w) + 2 * rim), width), even(int(h) + 2 * rim)) for w, h in L['size']], width)
    at = at + np.minimum(rim, (width - L['size']) // 2)
    move = at - L['at']
    tri = L['corner'] - L['at'][isl][:, None] - .5
    mid = tri.mean(1)
    assert ((mid > -1) & (mid < L['size'][isl])).all(1).mean() > .8, 'these are the numbers of other areas'
    return dict(L, at=at, height=int(H), corner=L['corner'] + move[isl][:, None], x=L['x'] + move[L['own'], 0], y=L['y'] + move[L['own'], 1])


def small(L, isl, values, weight, times, width):
    """Something that changes slowly, such as the colour of the light, `times` smaller in a picture with an arrangement of its
    own. values: (pixels, channels), weight: how much each pixel counts. Returns the picture and the places of the triangles' corners"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    w, h, off = L['size'][:, 0].astype(int), L['size'][:, 1].astype(int), L['off']
    w2, h2 = (np.where(s > 1, np.maximum(2, np.ceil((s - 1) / times).astype(int) + 1), 1) for s in (w, h))
    at, H = pack([(int(a) + 2, int(b) + 2) for a, b in zip(w2, h2)], width)
    at, im, s = at + 1, np.zeros((int(H), width, values.shape[1])), times * .45
    for i in range(len(w)):
        o = slice(off[i], off[i + 1])
        v, m = values[o].reshape(h[i], w[i], -1), weight[o].reshape(h[i], w[i], 1) + 1e-6
        v = gaussian_filter(v * m, (s, s, 0), mode='nearest') / gaussian_filter(m, (s, s, 0), mode='nearest')
        q = np.meshgrid(np.linspace(0, h[i] - 1, h2[i]), np.linspace(0, w[i] - 1, w2[i]), indexing='ij')
        v = np.stack([map_coordinates(v[..., c], q, order=1) for c in range(v.shape[2])], -1)
        x, y = at[i]
        im[y - 1:y + h2[i] + 1, x - 1:x + w2[i] + 1] = np.pad(v, ((1, 1), (1, 1), (0, 0)), 'edge')
    scale = (np.stack([w2, h2], 1) - 1) / np.maximum(L['size'] - 1, 1)
    return im, at[isl][:, None] + (L['corner'] - L['at'][isl][:, None] - .5) * scale[isl][:, None] + .5


def finish(L, light, ok, rad=2, tight=.35, passes=2):
    """light of every pixel (all areas one after the other) -> one picture (height, width, 3)"""
    w, h, off = L['size'][:, 0], L['size'][:, 1], L['off']
    light = light.astype('f8').copy()
    _fill(light, ok.astype(bool), w, h, off)
    good = np.ones(len(light), bool)
    for _ in range(passes):
        light = _smooth(light, good, w, h, off, rad, tight)
    return light


def picture(L, light, width, lit=None, halve=0, empty=0.):
    """light of every pixel -> picture. lit: pixels that have any light (the others, hidden ones, take their neighbours');
    halve: how many times it is made half as large, without mixing in what is empty; empty: what stands where nothing is"""
    lit = np.ones(len(light), bool) if lit is None else lit
    im = np.zeros((-(-L['height'] // 4) * 4, width, light.shape[1]), 'f4')
    im[L['y'][lit], L['x'][lit]] = light[lit]
    k = np.zeros(im.shape[:2] + (1,), 'f4')
    k[L['y'][lit], L['x'][lit]] = 1
    for _ in range(halve):
        im, k = (a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2, -1).sum((1, 3)) for a in (im, k))
    im, have = im / np.maximum(k, 1), k[..., 0] > 0
    for _ in range(3):  # a rim round every area, for blending between pixels and for lossy pictures
        s, k = np.zeros_like(im), np.zeros(im.shape[:2], 'f4')
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            r, q = np.roll(im, (dy, dx), (0, 1)), np.roll(have, (dy, dx), (0, 1))
            s += r * q[..., None]
            k += q
        new = ~have & (k > 0)
        im[new] = s[new] / k[new][:, None]
        have |= new
    im[~have] = empty
    return im


def inside(corner, width, height, *more):
    """Corners of a large face may lie outside the picture, where nobody can see the face; the file cannot store such
    places. Cuts those faces along the border of the picture. corner: (n, 3, 2) pixels, more: (n, 3, k) arrays that are cut the
    same way. Returns the numbers of the faces that were replaced, and for the new ones: number of the old face, corner, more"""
    lo, hi = corner.reshape(len(corner), -1, 2).min(1), corner.reshape(len(corner), -1, 2).max(1)
    out = np.flatnonzero((lo < 0).any(1) | (hi[:, 0] > width) | (hi[:, 1] > height))
    of, rows = [], []
    k = np.cumsum([0, 2] + [m.shape[-1] for m in more])
    for i in out:
        poly = np.concatenate([corner[i]] + [m[i] for m in more], -1).astype('f8')
        for axis, limit, sign in ((0, 0, 1), (0, width, -1), (1, 0, 1), (1, height, -1)):
            d = (poly[:, axis] - limit) * sign
            new = []
            for a in range(len(poly)):
                b = (a + 1) % len(poly)
                if d[a] >= 0:
                    new.append(poly[a])
                if (d[a] >= 0) != (d[b] >= 0):
                    new.append(poly[a] + (poly[b] - poly[a]) * d[a] / (d[a] - d[b]))
            poly = np.array(new)
            if len(poly) < 3:
                break
        for a in range(1, len(poly) - 1):
            of.append(i)
            rows.append(poly[[0, a, a + 1]])
    if not rows:
        return out, np.zeros(0, int), *(np.zeros((0, 3, b - a)) for a, b in zip(k, k[1:]))
    r = np.array(rows)
    return out, np.array(of), *(r[..., a:b] for a, b in zip(k, k[1:]))


def within(L, isl, *more):
    """Large faces reach beyond the part of them that can be seen, for which alone there is light. They are cut along the border
    of their area, and all that lies beyond takes the light at this border: through a hairline gap in a corner one would see
    the light of other places there. more: (n, 3, k) arrays that are cut the same way. Returns the numbers of the faces that
    were replaced, and for the new ones: number of the old face, L['corner'], more"""
    lo = L['at'][isl] + .5
    hi = lo + L['size'][isl] - 1
    out = np.flatnonzero(np.maximum(lo[:, None] - L['corner'], L['corner'] - hi[:, None]).max((1, 2)) > .6)
    of, rows = [], []
    k = np.cumsum([0, 2] + [m.shape[-1] for m in more])
    for i in out:
        pieces = [np.concatenate([L['corner'][i]] + [m[i] for m in more], -1).astype('f8')]
        for axis, limit in ((0, lo[i, 0]), (0, hi[i, 0]), (1, lo[i, 1]), (1, hi[i, 1])):
            cut = []
            for poly in pieces:
                d = poly[:, axis] - limit
                for sign in (1, -1):
                    new = []
                    for a in range(len(poly)):
                        b = (a + 1) % len(poly)
                        if d[a] * sign >= 0:
                            new.append(poly[a])
                        if d[a] * d[b] < 0:
                            new.append(poly[a] + (poly[b] - poly[a]) * d[a] / (d[a] - d[b]))
                    if len(new) > 2 and np.ptp([v[axis] for v in new]) > 1e-6:
                        cut.append(np.array(new))
            pieces = cut
        for poly in pieces:
            poly[:, :2] = np.clip(poly[:, :2], lo[i], hi[i])
            for a in range(1, len(poly) - 1):
                of.append(i)
                rows.append(poly[[0, a, a + 1]])
    r = np.array(rows).reshape(-1, 3, k[-1])
    return out, np.array(of, int), *(r[..., a:b] for a, b in zip(k, k[1:]))


def flush(P, N):
    """The white floors of the ground-floor sit-outs have rounded edges on all sides, also where they lie against the wall: a dark
    hairline at its foot. Here they reach the wall."""
    P = P.copy()
    top = (np.abs(P[..., 2] - .6) < .002).all(1) & (N[:, 0, 2] > .9)
    for end, wall in ((13.264, 13.249), (2.636, 2.651)):
        P[top[:, None] & (np.abs(P[..., 1] - end) < .0025), 1] = wall
    return P
