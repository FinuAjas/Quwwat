"""Light pictures for flat surfaces: finds the flat areas, lays them out in one picture, and says where in space every
pixel of that picture lies."""
import numpy as np
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from common import face_normals, log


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
