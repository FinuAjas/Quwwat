"""Step 9a, second part: the light at the corners of small parts, fitted to the light on their faces (long). Needs shell_pack.py and sight.py.

Edges of window openings, sills, louvres, frames, railings: their light is stored at the corners only. Measured right there it
is often wrong for the face between them, because corners stand in joints and against other parts: a sunny edge of an opening came
out three times too dark, and sills had a black wedge at one end. Here the light is measured at several spots on every face, and
the corners get the values that come nearest to all of them (least squares). Changes the light in shell.* and nothing else."""
import sys

import numpy as np
from numba import njit
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
from common import *
from webfile import Packed

KEEP = ('lamp', 'letters', 'glass', 'smoke', 'blueglass')  # shine by themselves, have their own light, or only mirror
SMOOTH = .02   # how much a face wants to be even where its spots do not say anything else
TIGHT = .012   # a spot with something else this close in front of it is not seen


def spots(P):
    """-> number of the face and share of its three corners for every spot; the longer a face, the more spots it gets"""
    long = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1)
    many = np.where(long < .06, 1, np.clip(np.ceil(long / .22).astype(int) + 1, 2, 9))
    face, share = [], []
    for k in np.unique(many):
        t = np.flatnonzero(many == k)
        b = np.array([[i, j, k - 1 - i - j] for i in range(k) for j in range(k - i)], 'f8') + 1 / 3
        b /= b.sum(1, keepdims=True)
        face.append(np.repeat(t, len(b)))
        share.append(np.tile(b, (len(t), 1)))
    return np.concatenate(face), np.concatenate(share)


@njit(cache=True)
def _solve(start, other, value, diag, rhs, lo, hi, v, rounds):
    """corner after corner takes the best value within its bounds, the others given"""
    for _ in range(rounds):
        for i in range(len(diag)):
            if diag[i] <= 0:
                continue
            for c in range(3):
                s = rhs[i, c]
                for k in range(start[i], start[i + 1]):
                    s -= value[k] * v[other[k], c]
                v[i, c] = min(hi[i, c], max(lo[i, c], s / diag[i]))


def solve(corner, size, face, share, light, before):
    """corner (n, 3) = numbers of the corners of each face -> light at the corners"""
    m, n = corner.max() + 1, np.bincount(face, minlength=len(corner))
    w = (size / np.maximum(n, 1))[face]
    c = corner[face]
    i, j = np.repeat(c, 3, 1).ravel(), np.tile(c, (1, 3)).ravel()
    a = (w[:, None, None] * share[:, :, None] * share[:, None]).ravel()
    e = np.array([[0, 1], [1, 2], [2, 0]])
    p, q = corner[:, e[:, 0]].ravel(), corner[:, e[:, 1]].ravel()
    s = np.repeat(SMOOTH * size, 3)
    A = coo_matrix((np.concatenate([a, s, s, -s, -s]), (np.concatenate([i, p, q, p, q]), np.concatenate([j, p, q, q, p]))), (m, m)).tocsr()
    diag = A.diagonal()
    A.setdiag(0)
    A.eliminate_zeros()
    rhs, lo, hi = np.zeros((m, 3)), np.full((m, 3), np.inf), np.full((m, 3), -np.inf)
    for k in range(3):
        np.add.at(rhs, c[:, k], (w * share[:, k])[:, None] * light)
        np.minimum.at(lo, c[:, k], light)
        np.maximum.at(hi, c[:, k], light)
    free = ~np.isfinite(lo[:, 0])
    lo[free], hi[free] = 0, 1e3
    v = np.clip(before, lo, hi)
    _solve(A.indptr, A.indices, A.data, diag, rhs, lo, hi, v, 400)
    return v, free


def measured(P, N, spp):
    """light at these places; the scene must be there. -> light, is it a place that nobody sees?"""
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    import lightbake
    from shell_light import buried
    raw = [o for o in bpy.data.objects if o.type == 'MESH' and (o.name.startswith(('building', 'stairs_')) or 'bwall' in o.name or 'white' in o.name or 'kerb' in o.name)]
    solid, _ = harvest(raw)
    bv = BVHTree.FromPolygons(solid['P'].reshape(-1, 3).tolist(), np.arange(len(solid['P']) * 3).reshape(-1, 3).tolist())
    hid = buried(bv, P, N)
    near = np.array([bv.ray_cast(Vector(p), Vector(n), TIGHT)[0] is not None for p, n in zip(P.tolist(), N.tolist())])
    log('spots', len(P), 'in walls', int(hid.sum()), 'covered', int((near & ~hid).sum()))
    hid |= near
    e = np.zeros((len(P), 3), 'f4')
    e[~hid] = lightbake.without_sunlight(P[~hid], N[~hid], spp)
    return e, hid


def again(P, N, e, hid, spp, build):
    """The ground floor's windows reach lower than those of the furnished floor behind them, whose walls shut in the lowest rails of
    their frames: no light at all. Such spots are measured once more in the empty building."""
    import lightbake
    dark = np.flatnonzero(~hid & (e.sum(1) == 0))
    build(rooms=False)
    e[dark] = lightbake.without_sunlight(P[dark], N[dark], spp)
    log('spots without any light', len(dark), ', in the empty building', int((e[dark].sum(1) == 0).sum()))
    return e


def fitted(P, N, mat, e, build, spp=256, most=3.):
    """P, N, e (n, 3, 3) = corners of the faces, the ways they look, the light there so far; mat (n,) = names of the materials;
    build(rooms) makes the scene -> better light, (n, 3, 3). spp 0: measure nothing, only fit again"""
    P, N, e, mat = np.asarray(P, 'f8'), np.asarray(N, 'f8'), np.asarray(e, 'f8'), np.asarray(mat)
    use = np.flatnonzero(~np.isin(mat, KEEP) & (face_normals(P)[1] > 1e-8))
    P, N, out, size, names = P[use], N[use], e.copy(), face_normals(P[use])[1], np.unique(mat[use], return_inverse=True)[1].ravel()
    key = np.c_[np.round(P.reshape(-1, 3) * 1e3), np.round(N.reshape(-1, 3) * 40), np.repeat(names, 3)].astype('i8')
    _, first, corner = np.unique(key, axis=0, return_index=True, return_inverse=True)
    corner = corner.reshape(-1, 3)
    face, share = spots(P)
    at, way = np.einsum('sc,scx->sx', share, P[face]), np.einsum('sc,scx->sx', share, N[face])
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    kept = os.path.join(WORK, 'fit.npz')
    if spp:
        build(rooms=True)
        light, hid = measured(at + way * .003, way, spp)
        light = again(at + way * .003, way, light, hid, spp, build)
        np.savez(kept, light=light, hid=hid)
    else:  # the light of the last time
        light, hid = (np.load(kept)[k] for k in ('light', 'hid'))
        assert len(light) == len(at)
    light = np.minimum(light, most)
    before = np.zeros((len(first), 3))
    np.add.at(before, corner.ravel(), e[use].reshape(-1, 3))
    before /= np.bincount(corner.ravel())[:, None]
    see = ~hid
    v, free = solve(corner, size, face[see], share[see], light[see], before)
    lone = free & (v.sum(1) < 1e-6) & (before.sum(1) > 0)
    v[lone] = before[lone]  # nothing was measured on any face round it
    v = gentle(P, N, mat[use], corner, v, size)
    w, kind = (size / np.maximum(np.bincount(face[see], minlength=len(size)), 1))[face[see]], mat[use][face[see]]
    off = lambda x: w * ((np.sqrt(np.einsum('sc,scx->sx', share[see], x[face[see]])) - np.sqrt(light[see])) ** 2).mean(1)
    a, b = off(e[use]), off(v[corner])
    log('light at', len(first), 'corners fitted to', int(see.sum()), 'spots; mean error before and after:')
    for m in ['all', *np.unique(kind)]:
        q = (kind == m) | (m == 'all')
        log(f'   {m:10s} {w[q].sum():8.1f} m2  {np.sqrt(a[q].sum() / w[q].sum()):.3f}  {np.sqrt(b[q].sum() / w[q].sum()):.3f}')
    out[use] = v[corner]
    return out


def gentle(P, N, mat, corner, v, size):
    """Narrow bevels in a joint and the sides of window frames close to the glass are almost black. As lines of one dot they
    would flicker: they get a share of the light around them."""
    n = len(v)
    place, way = np.zeros((n, 3)), np.zeros((n, 3))
    place[corner], way[corner] = P, N
    edge = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1)
    thin = np.zeros(n, bool)
    thin[corner[(2 * size / np.maximum(edge, 1e-9) < .025) & (edge > .3)]] = True
    k = cKDTree(np.c_[place, way * .1]).query(np.c_[place, way * .1][thin], k=12, workers=-1)[1]
    near = np.median(v[k[:, 2:]], 1)
    dark = v[thin].sum(1) < .45 * near.sum(1)
    v = v.copy()
    v[np.flatnonzero(thin)[dark]] = near[dark] * .45
    fr = np.zeros(n, bool)
    fr[corner[mat == 'frame']] = True
    if fr.any():
        k = cKDTree(place[fr]).query(place[fr], k=min(60, int(fr.sum())), workers=-1)[1]
        light = v[fr].sum(1)
        near, tone = np.percentile(light[k], 60, axis=1) * .5, np.median(v[fr][k], 1)
        low = light < near
        v[np.flatnonzero(fr)[low]] = (tone / np.maximum(tone.sum(1), 1e-6)[:, None] * near[:, None])[low]
    log('made brighter: bevels', int(dark.sum()), 'of', int(thin.sum()), '; frames', int(low.sum()) if fr.any() else 0, 'of', int(fr.sum()))
    return v


def main(spp=256):
    import backstairs
    import outside
    f = Packed('shell')
    top, mats = f.file['lightMax'], np.array(f.file['materials'])
    names = ['building.corner'] + [f'building.edges.{k}' for k in range(5)]
    part = [f.read(name) for name in names]
    P, N = (np.concatenate([p[k] for p in part]) for k in (2, 3))
    light = np.concatenate([p[1]['light'][:, :3] for p in part]).reshape(-1, 3, 3)
    mat = np.concatenate([mats[p[1]['info'][::3, 2]] for p in part])
    light = fitted(P, N, mat, (light / 255.) ** 2 * top, lambda rooms: backstairs.refit(outside.build(rooms=rooms)), spp, top).reshape(-1, 3)
    at = 0
    for m, rows, *_ in part:
        n = len(rows['light'])
        rows['light'][:, :3] = np.round(np.sqrt(np.clip(light[at:at + n] / top, 0, 1)) * 255)
        at += n
        f.change(m, rows)
    f.write()


if __name__ == '__main__':
    main(*map(int, sys.argv[1:]))
