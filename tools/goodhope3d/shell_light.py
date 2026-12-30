"""Step 2: the light on the building and the ground, without the direct sun.

Big flat faces get a light picture, everything else a light value per corner, level ground a picture seen from above.
"""
import sys

import bpy  # noqa: F401 (mathutils comes with it)
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import charts
import lightbake
import outside
from common import *

FLAT = {'gh_white', 'gh_ochre', 'gh_slate', 'gh_greywall', 'gh_soffit', 'gh_tan', 'gh_concrete', 'brick', 'gh_floor', 'gh_path', 'gh_batten', 'gh_bwall', 'gh_house', 'gh_coping', 'gh_nameplate'}
NO_LIGHT = {'gh_lamp', 'gh_glass', 'gh_smoke', 'blueglass'}  # shine by themselves or only mirror and let through
LEVEL = {'gh_asphalt', 'gh_drive', 'gh_soil', 'gh_verge', 'gh_line', 'gh_paving', 'gh_path', 'gh_kerb'}  # lit from the ground picture
WIDTH = 2048
NEAR = dict(rect=(-17., -20., 41., 28.), step=.045)   # x0, y0, x1, y1 in metres, metres per pixel
FAR = dict(rect=(-150., -130., 190., 150.), step=.5)
SPP = int(sys.argv[1]) if len(sys.argv) > 1 and sys.argv[1].isdigit() else 96


def corners(P, N, keep):
    """one point per distinct corner: a little above the face and towards its middle"""
    p, n = P[keep].reshape(-1, 3), N[keep].reshape(-1, 3)
    mid = np.repeat(P[keep].mean(1), 3, 0)
    key = np.c_[np.round(p / 2e-4), np.round(n * 40)].astype('i8')
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    d = mid - p
    s = np.zeros((len(first), 3))
    np.add.at(s, inv, d)
    c = np.bincount(inv)[:, None]
    s /= c
    size = np.linalg.norm(s, axis=1, keepdims=True)
    s *= np.minimum(.3, .016 / np.maximum(size, 1e-9))
    return p[first] + s + n[first] * .003, n[first], inv


def buried(bv, P, N, reach=40.):
    """is the point inside a wall or slab? then the first thing above it is the back of a face"""
    out = np.zeros(len(P), bool)
    cast = bv.ray_cast
    for i, (p, n) in enumerate(zip(P.tolist(), N.tolist())):
        d = Vector((n[0] + .11, n[1] + .07, n[2] + .05))
        hit = cast(p, d, reach)
        if hit[0] is not None:
            out[i] = hit[1].dot(d) > 0
    return out


def main():
    w = outside.build()
    raw = [o for o in w.c.objects if o.type == 'MESH' and (o.name.startswith('building') or 'bwall' in o.name or 'white' in o.name or 'kerb' in o.name)]
    solid, _ = harvest(raw)
    bv = BVHTree.FromPolygons(solid['P'].reshape(-1, 3).tolist(), np.arange(len(solid['P']) * 3).reshape(-1, 3).tolist())
    log('solid faces', len(solid['P']))
    seen = load('shell_seen')
    jobs, points, normals = [], [], []

    def ask(name, P, N, **more):
        jobs.append((name, sum(map(len, points)), len(P), more))
        points.append(P)
        normals.append(N)

    for part in ('building', 'ground'):
        d, names = load('shell_' + part), undump('shell_' + part)
        P, mat = d['P'].astype('f8'), d['mat']
        n, a = face_normals(P)
        isl = charts.islands(P)
        A = np.bincount(isl, a)
        lit = ~np.isin(mat, [names.index(m) for m in NO_LIGHT if m in names])
        level = np.isin(mat, [names.index(m) for m in LEVEL if m in names]) & (n[:, 2] > .9) if part == 'ground' else np.zeros(len(P), bool)
        flat = np.isin(mat, [names.index(m) for m in FLAT if m in names]) & (A[isl] > .3) & ~level & lit
        if part == 'ground':
            flat &= mat != names.index('gh_concrete')
        _, k = np.unique(isl[flat], return_inverse=True)
        k = k.ravel()
        lim = None
        if part == 'building':  # large slabs are mostly hidden under rooms: only where they can be seen
            back = np.full(len(P), -1)
            back[flat] = k
            q = back[seen['tri']] >= 0
            lim = seen['at'][q], back[seen['tri'][q]]
        step = lambda c, n_, s: .046 if -13.5 < c[0] < 37 and -9.5 < c[1] < 27 else .17
        L = charts.layout(P[flat], k, step, WIDTH, seen=lim)
        rest = ~flat & ~level & lit
        cp, cn, inv = corners(P, d['N'].astype('f8'), rest)
        log(part, 'corner lights', len(cp))
        np.savez(os.path.join(WORK, f'light_{part}.npz'), flat=flat, level=level, rest=rest, inv=inv, **{'L_' + a_: v for a_, v in L.items()})
        u = L['used']
        ask(part + '.flat', L['pos'][u] + L['nor'][u] * .004, L['nor'][u])
        ask(part + '.corner', cp, cn)
    for name, g in (('near', NEAR), ('far', FAR)):
        x0, y0, x1, y1 = g['rect']
        W, H = round((x1 - x0) / g['step']), round((y1 - y0) / g['step'])
        x, y = np.meshgrid(x0 + (np.arange(W) + .5) * (x1 - x0) / W, y1 - (np.arange(H) + .5) * (y1 - y0) / H)
        z = np.full(x.size, .02)
        if name == 'near':
            for i, (a_, b_) in enumerate(zip(x.ravel().tolist(), y.ravel().tolist())):
                h = w.bv.ray_cast((a_, b_, .34), (0, 0, -1), .6)
                if h[0] is not None:
                    z[i] = h[0][2]
        ask('ground.' + name, np.stack([x.ravel(), y.ravel(), z + .012], -1), np.tile([0, 0, 1.], (x.size, 1)), shape=(H, W))
    P, N = np.concatenate(points), np.concatenate(normals)
    log('points in all', len(P))
    hid = np.zeros(len(P), bool)
    for name, at, n, _ in jobs:
        if not name.endswith('.far'):
            hid[at:at + n] = buried(bv, P[at:at + n], N[at:at + n])
    log('inside walls', int(hid.sum()))
    E = np.zeros((len(P), 3), 'f4')
    E[~hid] = lightbake.without_sunlight(P[~hid], N[~hid], SPP)
    for name, at, n, more in jobs:
        np.savez(os.path.join(WORK, f'baked_{name}.npz'), light=E[at:at + n], hid=hid[at:at + n], **more)
        ok = ~hid[at:at + n]
        log(name, n, 'mean light', E[at:at + n][ok].mean(0).round(3), 'highest', E[at:at + n].max().round(2))
    dump('ground_rects', dict(near=NEAR, far=FAR))


if __name__ == '__main__':
    main()
