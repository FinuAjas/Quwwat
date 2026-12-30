"""Step 11: light in the rooms, on the storey in the middle.

    python rooms_light.py points      where light is asked for (work/rooms_points.npz)
    python rooms_light.py closed 192  daylight through the windows, ceiling lamps, light thrown back by walls and floors
    python rooms_light.py opened 96   the same floor with everything above it taken away, in a higher sun

As outside, the direct sun is left out: the live model adds it with its shadow map.
"""
import os
import sys

import bpy
import numpy as np
from common import *
import charts
import interior
import lightbake
import rooms

LEVEL = 2
Z0 = .6 + 3.05 * LEVEL
WIDTH = 2048
FLAT = {'wall', 'ceiling', 'sage', 'sand', 'blue', 'oak', 'tile', 'lobbytile', 'greentile', 'greenfloor', 'whitetile', 'subway', 'granite', 'marble', 'oakwood', 'walnut', 'white', 'cream', 'green', 'greylam', 'sill', 'step', 'teak', 'brushed'}
DARK = {'cove', 'down', 'bulb', 'sign', 'glass', 'frost', 'mirror'}  # shine, let through or mirror
THIN = {'linen', 'sheer', 'greencloth', 'ochrecloth'}  # cloth: light from both sides
STEP = dict(ceiling=.07, oak=.029, tile=.032, lobbytile=.034, sill=.05, white=.05)
LEAFY = ('arecabig', 'snake', 'herbs')


def placed(items, geo):
    """corners of all pieces of furniture: points, normals, number of the piece in the list"""
    P, N, who = [], [], []
    for i, (name, M) in enumerate(items):
        M = np.array(M)
        R = M[:3, :3] / np.cbrt(np.linalg.det(M[:3, :3]))
        P.append(geo[name + '.P'] @ M[:3, :3].T + M[:3, 3])
        N.append(geo[name + '.N'] @ R.T)
        who.append(np.full(len(P[-1]), i))
    return np.concatenate(P), np.concatenate(N), np.concatenate(who)


def points():
    from mathutils.bvhtree import BVHTree
    from shell_light import buried, corners
    d, info, geo = load('rooms'), undump('rooms'), load('pieces')
    P, mats = d['P'].astype('f8'), info['mats']
    mat = np.array(mats)[d['mat']]
    n, a = face_normals(P)
    isl = charts.islands(P)
    A = np.bincount(isl, a * ~d['hidden'])
    lit = ~np.isin(mat, list(DARK)) & ~d['hidden']
    thin = np.isin(mat, list(THIN)) & lit
    # the solid parts, to find out which places lie inside or right behind something
    whole = load('pieces_whole')
    solid = ~np.isin(mat, list(THIN | {'glass', 'frost'}))
    V, F, at = [P[solid].reshape(-1, 3)], [np.arange(solid.sum() * 3).reshape(-1, 3)], solid.sum() * 3
    for i, (name, M) in enumerate(info['items']):
        if name not in LEAFY:
            M = np.array(M)
            V.append(whole[name + '.P'] @ M[:3, :3].T + M[:3, 3])
            F.append(whole[name + '.I'] + at)
            at += len(V[-1])
    bv = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist())
    flat = np.isin(mat, list(FLAT)) & (A[isl] > .30) & lit
    # a coarse try first: which part of every area can be seen at all?
    _, k = np.unique(isl[flat], return_inverse=True)
    k = k.ravel()
    T = charts.layout(P[flat], k, lambda c, n_, s: np.clip(s.min() / 5, .018, .09), WIDTH, inset=.012)
    q, qn = T['pos'][T['used']] + T['nor'][T['used']] * .004, T['nor'][T['used']]
    see = ~buried(bv, q, qn, 6.)
    near = np.array([(lambda h: h[0] is not None)(bv.ray_cast(p_, n_, .02)) for p_, n_ in zip(q.tolist(), qn.tolist())])  # something lies right on it
    see &= ~near
    own = T['own'][T['used']]
    share = np.bincount(own, see, k.max() + 1) / np.maximum(np.bincount(own, minlength=k.max() + 1), 1)
    keep = share > .02
    lit[np.flatnonzero(flat)[~keep[k]]] = False
    flat[np.flatnonzero(flat)[~keep[k]]] = False
    new = np.cumsum(keep) - 1
    seen = q[see & keep[own]], new[own[see & keep[own]]]
    log('areas nobody sees', int((~keep).sum()), 'of', len(keep))
    _, k = np.unique(isl[flat], return_inverse=True)
    k = k.ravel()
    name_of = {}
    for i, m in zip(k, mat[flat]):
        name_of[i] = m
    count = iter(range(k.max() + 1))
    L = charts.layout(P[flat], k, lambda c, n_, s: STEP.get(name_of[next(count)], .040), WIDTH, inset=.012, seen=seen, rim=.10)
    rest = ~flat & lit
    cp, cn, inv = corners(P, d['N'].astype('f8'), rest)
    is_thin = np.zeros(len(cp), bool)
    is_thin[inv] = np.repeat(thin[rest], 3)
    fp, fn, who = placed(info['items'], geo)
    fp = fp + fn * .004
    leafy = np.isin(np.array([q[0] for q in info['items']])[who], LEAFY)
    u = L['used']
    sets = dict(flat=(L['pos'][u] + L['nor'][u] * .004, L['nor'][u]), corner=(cp, cn), back=(cp[is_thin] - 2 * .003 * cn[is_thin], -cn[is_thin]), piece=(fp, fn), under=(fp[leafy] - 2 * .004 * fn[leafy], -fn[leafy]))
    log({k_: len(v[0]) for k_, v in sets.items()})
    Q, NQ = np.concatenate([v[0] for v in sets.values()]), np.concatenate([v[1] for v in sets.values()])
    hid = buried(bv, Q, NQ, 6.)
    cut, at = {}, 0
    for k_, v in sets.items():
        cut[k_] = [at, at + len(v[0])]
        log(k_, 'inside something', int(hid[at:at + len(v[0])].sum()))
        at += len(v[0])
    dump('rooms_sets', cut)
    save('rooms_points', P=Q.astype('f4'), N=NQ.astype('f4'), hid=hid, flat=flat, rest=rest, thin=thin, inv=inv, is_thin=is_thin, who=who, leafy=leafy, **{'L_' + k_: v for k_, v in L.items()})


def furnished(w, cut=None):
    """the floor with the reduced furniture in the approved materials"""
    from bl import mesh_data
    from world import lib
    import gh_mats
    interior.Kit, interior.Floor.doors_open = rooms.LiveKit, True
    f = interior.typical(cut) if cut else interior.typical()
    geo = load('pieces_whole')
    if hasattr(w, 'furn'):
        del w.furn
    keep = lib(rooms.LIB + '/furn.blend')
    w.furn, w.I = {}, gh_mats.inside()
    for name in {n for n, _ in f.items}:
        if name in LEAFY:
            w.furn.update(lib(rooms.LIB + '/garden.blend', [name]))
            continue
        mats = [gh_mats.paint('cushion_' + name, (.42, .37, .30))] if name in rooms.CUSHIONS else [keep[name].materials[0]]
        w.furn[name] = mesh_data('live_' + name, geo[name + '.P'], geo[name + '.I'], uv=geo[name + '.uv'], smooth=True, mats=mats)
    w.furnish(f, LEVEL)
    return f


def closed():
    import outside
    w = outside.build(rooms=False)
    f = furnished(w)
    x0, x1 = 12.17, 16.24
    w.lamps(f, LEVEL, (-1, -1, x0, 20), 9., 5.)
    w.lamps(f, LEVEL, (x1, -1, 30, 20), 9., 5.)
    w.lamps(f, LEVEL, (x0, -1, x1, 20), 40., 5.)
    X = lambda s, u: u if s == 'L' else interior.WIDTH - u
    for s, d in interior.SIDES.items():
        for back in (False, True):
            Y, way = (lambda v: interior.DEPTH - v) if back else (lambda v: v), -1 if back else 1
            along = [(.24, 1.18, 0, 2.18, 1.57), (1.45, 2.74, 1.12, 2.27, 1.57), (*d['bay'], 1.0, 2.13, -.04), (*d['door'], 0, 2.25, 2.62), (*d['window'], 1.10, 2.25, 2.62)]
            for u0, u1, z0, z1, v in along:
                w.portal('x', *sorted((X(s, u0), X(s, u1))), Z0 + z0, Z0 + z1, Y(v), way)
            for v0, v1, z0, z1, u in ((3.20, 4.62, 1.0, 2.24, -.03), (.42, 1.18, 0, 2.15, d['b'] - .03)):
                w.portal('y', *sorted((Y(v0), Y(v1))), Z0 + z0, Z0 + z1, X(s, u), 1 if s == 'L' else -1)
    return w


def opened():
    import outside
    from shell import stage
    w = stage('cutaway')
    top = Z0 + rooms.CUT
    w.building(top)
    w.ground()
    w.index()
    w.shot.update(camclear=0, clear=[], far=1e9)
    kinds = {it['what'] for it in w.info['instances'] if it['what'] != 'ground' and not it['what'].startswith(outside.NOT_SOLID)}
    w.plants(top, only=kinds)
    w.light()
    furnished(w, rooms.CUT)
    return w


def only(w, box):
    """windows and lamps inside box = (x0, x1, y0, y1): each flat is worked out with its own, which takes far fewer tries"""
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT' and o.data.type != 'SUN':
            x, y, _ = o.matrix_world.translation
            o.hide_render = not (box[0] < x < box[1] and box[2] < y < box[3])


ZONES = [(-9, 12.17, -9, 7.95), (16.24, 99, -9, 7.95), (-9, 12.17, 7.95, 99), (16.24, 99, 7.95, 99), (12.17, 16.24, -99, 99)]


def main():
    what = sys.argv[1]
    if what == 'points':
        return points()
    spp = int(sys.argv[2])
    d = load('rooms_points')
    w = globals()[what]()
    log('scene')
    P, N = d['P'].astype('f8') + [0, 0, Z0], d['N'].astype('f8')
    ask = ~d['hid']
    if what == 'opened':
        ask &= d['P'][:, 2] < rooms.CUT + .02
    S = undump('rooms_sets')
    fine = np.arange(len(P)) >= S['flat'][1]  # corners cannot be cleaned up as well as pictures: more samples
    from rooms_pack import zone
    z = zone(d['P'].astype('f8') + d['N'] * .08) if what == 'closed' else np.zeros(len(P), int)
    light = np.zeros((len(ask), 3), 'f4')
    for k, box in enumerate(ZONES if what == 'closed' else [None]):
        if box:
            only(w, box)
        for part, n in ((ask & ~fine, spp), (ask & fine, spp * 6)):
            q = np.flatnonzero(part & (z == k))
            light[q] = lightbake.bake(P[q], N[q], n, ('INDIRECT',), clamp=6.)
            lightbake.sun_and_sky(False, True)
            light[q] += lightbake.bake(P[q], N[q], n, ('DIRECT',), clamp=6.)
            lightbake.sun_and_sky(True, True)
        log('part', k, 'done')
        save('rooms_' + what, light=light, asked=ask)
    log('mean', light.mean(0).round(4))


if __name__ == '__main__':
    main()
