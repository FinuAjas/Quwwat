"""Step 9: the furnished floor as web-sized geometry.

The approved rooms (tools/mockups/good-hope/interior.py) are built once more with fewer segments; the furniture from the
library is reduced to a few thousand triangles a piece. Writes work/rooms.npz (parts made by hand), work/pieces.npz
(furniture, each piece once), work/rooms.json (where the pieces stand, lamps, pictures).
"""
import json
import os
import subprocess

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from common import *
import interior
import kit
from bl import obj
from world import lib

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.environ['MOCKUP_WORK']
CUT = 1.85  # height above the floor at which the opened building is cut

# most triangles of a piece, and how far a reduced surface may lie from the original (share of its size)
BUDGET = dict(sofa3=4200, sofa2=3600, sofaB=4200, sofaC=4200, bedA=3600, bedB=3600, bedC=3600, arm=2600, armB=2600, dchair=1300, dchairB=1700, cane=2300, dtable=900, dtableB=700, coffee=700, coffeeB=700,
              fan=1100, floorlamp=900, floorlampB=700, tlamp=700, tlampB=700, pendant=800, nightA=700, nightB=700, sidetable=700, planterA=500, planterC=600, rugA=1100, rugB=500, rugBed=500, mirrorA=600,
              pilA=600, pilB=600, pilC=600, pilD=600, pilE=600, bowl=500, candle=500, jar=400, jarB=400, pan=700, vaseA=600, vaseB=500, throw_bedA=900, throw_bedB=900, throw_bedC=900)
PLANTS = ('arecabig', 'snake', 'herbs')
CUSHIONS = ('pilB', 'pilD', 'vaseB')  # their texture layout falls into thousands of scraps: they get a new one, front and back as seen from there


class LiveKit(kit.Kit):
    """the same shapes with fewer segments; bevels of a few millimetres are left out"""

    def box(s, x0, y0, z0, x1, y1, z1, mat, c=0.0):
        super().box(x0, y0, z0, x1, y1, z1, mat, c if c > .0085 else 0.)

    def tube(s, pts, r, mat, sides=12, caps=True):
        super().tube(pts, r, mat, 5 if np.max(r) < .0075 else 7 if np.max(r) < .016 else 10, caps)

    def lathe(s, profile, mat, at=(0, 0, 0), n=40, sx=1.0, sy=1.0):
        big = max(abs(p[0]) for p in profile)
        super().lathe(profile, mat, at, 8 if big < .03 else 10 if big < .06 else 14 if big < .09 else 20, sx, sy)

    def disc(s, at, r, mat, n=32, up=True):
        super().disc(at, r, mat, 12, up)

    def curtain(s, axis, a0, a1, p, z0, z1, mat, fold=.095, depth=.045, gather=1.0):
        w = abs(a1 - a0)
        k = max(2, round(w / fold))
        n, m = k * 6 + 1, 5
        t, h = np.linspace(0, 1, n), np.array([0, .12, .4, .72, 1.])
        ph = np.cumsum(1 + .35 * np.sin(np.linspace(0, 5, n) + s.rng.random() * 6))
        ph = ph / ph[-1] * k * 2 * np.pi
        amp = depth * (.75 + .35 * np.sin(t * 9 + s.rng.random() * 6))
        wave = np.sin(ph)[:, None] * amp[:, None] * (.55 + .45 * h[None] ** .6)
        mid = (a0 + a1) / 2
        a = a0 + (a1 - a0) * t[:, None] * np.ones(m)
        a = mid + (a - mid) * (1 - (1 - gather) * np.sin(np.pi * h) ** 1.2) + .006 * np.cos(ph)[:, None]
        z = z1 + (z0 - z1) * h[None] * np.ones((n, 1))
        s.sheet(np.stack([a, p + wave, z], -1) if axis == 'x' else np.stack([p + wave, a, z], -1), mat)


def hidden(P, N):
    """triangles that nobody can ever see: right behind others or inside them"""
    bv = BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())
    n, a = face_normals(P)
    out = np.ones(len(P), bool)
    rng = np.random.default_rng(3)
    B = np.array([[1, 1, 1]] + [[i + .12, j + .12, 6 - i - j + .12] for i in range(7) for j in range(7 - i)])  # all over the triangle, long thin ones are often half covered
    spots = np.einsum('sk,fkx->fsx', B / B.sum(1, keepdims=True), P) + n[:, None] * .0012
    dirs = rng.normal(size=(9, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    for i in range(len(P)):
        ni = n[i]
        for s in spots[i].tolist():
            for d in dirs:
                d = Vector(d if d @ ni > 0 else -d)
                h = bv.ray_cast(s, d, 6.)
                if h[0] is None or (h[3] > .035 and h[1].dot(d) < 0):
                    out[i] = False
                    break
            if not out[i]:
                break
    return out


def opened_floor(d, mats):
    """what the opened floor leaves out below the cut (upper cupboards, hoods, switches), so that one sees the worktops,
    and what it has instead (the lift cabin, a board on top of the wardrobes)"""
    from plants_pack import pieces as separate
    g = interior.typical(CUT)
    me = g.finish('cut', {n: bpy.data.materials.new('in_' + n) for n in sorted({p[3] for p in g.k.parts})})
    o, names = harvest([obj(me, 'cut')])
    P = d['P'].astype('f8')
    who = np.unique(separate(np.unique(np.round(P.reshape(-1, 3), 4), axis=0, return_inverse=True)[1].ravel().reshape(-1, 3), len(P) * 3), return_inverse=True)[1].ravel()
    gone = np.zeros(len(P), bool)
    for m, name in enumerate(m.split('.')[0] for m in mats):
        q = np.flatnonzero((d['mat'] == m) & (P[..., 2].min(1) < CUT - .08))
        if name in ('in_linen', 'in_sheer', 'in_greencloth', 'in_ochrecloth') or not len(q):
            continue
        here = np.isin(o['mat'], [i for i, n in enumerate(names) if n.split('.')[0] == name])
        if not here.any():
            gone[q] = True
            continue
        S = o['P'][here].reshape(-1, 3)
        bv = BVHTree.FromPolygons(S.tolist(), np.arange(len(S)).reshape(-1, 3).tolist())
        for t in q:
            c = P[t].mean(0)
            c[2] = min(c[2], (P[t][:, 2].min() + min(P[t][:, 2].max(), CUT - .04)) / 2)
            gone[t] = bv.find_nearest(c)[3] > .02
    low = P[..., 2].min(1) < CUT - .08
    share = np.bincount(who[low], gone[low], who.max() + 1) / np.maximum(np.bincount(who[low], minlength=who.max() + 1), 1)
    d['closed'] = (share > .5)[who]  # whole parts only
    bv = BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())
    O = o['P'].astype('f8')
    of = np.array([n.split('.')[0] for n in names])[o['mat']]
    new = np.array([m in mats_ and min(bv.find_nearest(q)[3] for q in (t.mean(0), t[0] * .8 + t.mean(0) * .2, t[1] * .8 + t.mean(0) * .2)) > .012
                    for m, t in zip(of, O)]) if (mats_ := {m.split('.')[0] for m in mats} - {'in_linen', 'in_sheer', 'in_greencloth', 'in_ochrecloth', 'in_wall'}) else None
    d.update(oP=o['P'][new], oN=o['N'][new], ouv=o['uv'][new], omat=np.array([[m.split('.')[0] for m in mats].index(k) for k in of[new]]), or_=o['r'][new])
    log('left out when opened', int(d['closed'].sum()), 'and added', int(new.sum()))


def handmade():
    interior.Kit, interior.Floor.doors_open = LiveKit, True
    f = interior.typical()
    names = sorted({p[3] for p in f.k.parts})
    me = f.finish('rooms', {n: bpy.data.materials.new('in_' + n) for n in names})
    d, mats = harvest([obj(me, 'rooms')])
    log('made by hand', len(d['P']), 'triangles')
    d['hidden'] = hidden(d['P'].astype('f8'), d['N'])  # kept, because the inside of cut walls shows them; they need no light
    log('never seen', int(d['hidden'].sum()))
    opened_floor(d, mats)
    save('rooms', **d)
    low = {(n, tuple(np.round(np.asarray(m), 3).ravel())) for n, m in interior.typical(CUT).items}
    f.low = [(n, tuple(np.round(np.asarray(m), 3).ravel())) in low for n, m in f.items]  # what is still there when the floor is opened
    log('pieces', len(f.items), 'left when opened', sum(f.low))
    from collections import Counter
    log({mats[k]: v for k, v in Counter(d['mat'].tolist()).most_common()})
    return f, [m.split('.')[0].replace('in_', '') for m in mats]


def divide(P, N, U, I, longest=.13, least=.0028):
    """splits large triangles, so that light, which is kept per corner, can change softly across a seat or a table top"""
    while True:
        _, spot = np.unique(np.round(P / 2e-4), axis=0, return_inverse=True)
        spot = spot.ravel()
        e = I[:, [[0, 1], [1, 2], [2, 0]]]
        far = np.linalg.norm(P[e[..., 0]] - P[e[..., 1]], axis=-1)
        area = np.linalg.norm(np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]), axis=1) / 2
        k = np.sort(spot[e], -1).astype('i8')
        k = k[..., 0] * len(P) + k[..., 1]
        cut = np.isin(k, k[(far > longest) & (area > least)[:, None]])  # the neighbour on the other side is split too
        if not cut.any():
            return P, N, U, I
        s = np.sort(e, -1)[cut]
        u, inv = np.unique(s, axis=0, return_inverse=True)
        m = np.zeros(cut.shape, int)
        m[cut] = len(P) + inv.ravel()
        n = N[u].sum(1)
        P, N, U = np.r_[P, P[u].mean(1)], np.r_[N, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)], np.r_[U, U[u].mean(1)]
        new = [I[~cut.any(1)]]
        for turn in range(3):
            a, b, c = (I[:, (turn + j) % 3] for j in range(3))
            x, y, z = (cut[:, (turn + j) % 3] for j in range(3))
            ab, bc, ca = (m[:, (turn + j) % 3] for j in range(3))
            q = x & ~y & ~z
            new += [np.c_[a, ab, c][q], np.c_[ab, b, c][q]]
            q = x & y & ~z
            new += [np.c_[ab, b, bc][q], np.c_[a, ab, bc][q], np.c_[a, bc, c][q]]
        q = cut.all(1)
        new += [np.c_[I[:, 0], m[:, 0], m[:, 2]][q], np.c_[m[:, 0], I[:, 1], m[:, 1]][q], np.c_[m[:, 2], m[:, 1], I[:, 2]][q], m[q]]
        I = np.concatenate(new)


def visible(P, I, eye=.9):
    """triangles that can be seen by somebody who stands or looks from above: a line of sight leaves the piece"""
    T = P[I]
    n, _ = face_normals(T)
    bv = BVHTree.FromPolygons(P.tolist(), I.tolist())
    rng = np.random.default_rng(4)
    dirs = rng.normal(size=(48, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    up = np.array([d if d[2] > 0 else -d for d in dirs]) + [0, 0, .04]
    ok = np.zeros(len(I), bool)
    c = T.mean(1) + n * .0015
    for i in range(len(I)):
        for d, u in zip(dirs, up):
            d = u if c[i, 2] < eye else d if d @ n[i] > 0 else -d
            if d @ n[i] > .03 and bv.ray_cast(c[i], Vector(d), .8)[0] is None:
                ok[i] = True
                break
    _, spot = np.unique(np.round(P / 2e-4), axis=0, return_inverse=True)
    spot = spot.ravel()
    near = np.zeros(spot.max() + 1, bool)
    near[spot[I[ok]]] = True  # and their neighbours
    return ok | near[spot[I]].any(1)


def seat(me, P, N, U, n=14):
    """the woven chair: 160,000 triangles of cord become one closed cushion with the same upper and lower side"""
    from mathutils.bvhtree import BVHTree
    from plants_pack import pieces as separate
    from rooms_pictures import pixels
    a = pixels(next(q.image for q in me.materials[0].node_tree.nodes if q.type == 'TEX_IMAGE'))
    who = np.unique(separate(np.unique(np.round(P.reshape(-1, 3), 5), axis=0, return_inverse=True)[1].ravel().reshape(-1, 3), len(P) * 3), return_inverse=True)[1].ravel()
    at = U.mean(1)
    c = a[(at[:, 1] * a.shape[0]).astype(int) % a.shape[0], (at[:, 0] * a.shape[1]).astype(int) % a.shape[1]]
    mean = np.stack([np.bincount(who, c[:, i]) for i in range(3)], 1) / np.bincount(who)[:, None]
    cord = ((mean.max(1) - mean.min(1)) / mean.max(1) < .4)[who]  # the wood is orange, the cord nearly white
    C = P[cord]
    seen = C[C[..., 2].min(1) > .3]
    bv = BVHTree.FromPolygons(seen.reshape(-1, 3).tolist(), np.arange(len(seen) * 3).reshape(-1, 3).tolist())
    (x0, y0), (x1, y1) = seen.reshape(-1, 3)[:, :2].min(0), seen.reshape(-1, 3)[:, :2].max(0)
    S, T = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, n))
    front, back = (np.abs(seen.reshape(-1, 3)[(np.abs(seen.reshape(-1, 3)[:, 1] - y) < .03), 0]).max() for y in (y0 + .04, y1 - .04))
    X, Y = S * (front + (back - front) * T) * .985, y0 + .004 + (y1 - y0 - .008) * T
    side = {}
    for up in (1, -1):
        Z = np.full(X.shape, np.nan)
        for i in np.ndindex(X.shape):
            hits = [bv.ray_cast((X[i] + dx, Y[i] + dy, .42 + up * .3), (0, 0, -up))[0] for dx in (-.008, 0, .008) for dy in (-.008, 0, .008)]
            z = [h[2] for h in hits if h is not None and (h[2] > .414 if up > 0 else h[2] < .425)]
            Z[i] = np.median(z) if z else np.nan
        Z[np.isnan(Z)] = np.nanmedian(Z)
        side[up] = Z
    rim = np.minimum(np.minimum(np.arange(n), np.arange(n)[::-1])[:, None], np.minimum(np.arange(n), np.arange(n)[::-1])[None])
    middle = (side[1] + side[-1]) / 2
    for up in (1, -1):
        side[up] = np.where(rim == 0, middle + up * .009, side[up])  # rounded over the rails
    V = np.concatenate([np.stack([X, Y, side[u]], -1).reshape(-1, 3) for u in (1, -1)])
    q = np.arange(n * n).reshape(n, n)
    f = [(q[i, j], q[i, j + 1], q[i + 1, j + 1], q[i + 1, j]) for i in range(n - 1) for j in range(n - 1)]
    f += [tuple(k + n * n for k in reversed(g)) for g in f]
    edge = [q[0, j] for j in range(n)] + [q[i, -1] for i in range(1, n)] + [q[-1, j] for j in range(n - 2, -1, -1)] + [q[i, 0] for i in range(n - 2, 0, -1)]
    f += [(b, a_, a_ + n * n, b + n * n) for a_, b in zip(edge, edge[1:] + edge[:1])]
    f = np.array(f)
    I = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
    fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]])
    vn = np.zeros_like(V)
    np.add.at(vn, I, fn[:, None])
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
    cu, cc = at[cord], c[cord]
    best = cu[np.argmin(np.abs(cc - np.median(cc, 0)).sum(1))]  # one place of the picture with the usual colour of the cord
    log('seat', int(cord.sum()), 'triangles of cord ->', len(I))
    keep = ~cord
    return np.concatenate([P[keep], V[I]]), np.concatenate([N[keep], vn[I]]), np.concatenate([U[keep], np.tile(best, (len(I), 3, 1))])


def pieces(kinds):
    F_ = lib(LIB + '/furn.blend')
    out, whole = {}, {}
    for name in sorted(kinds):
        if name in PLANTS:
            continue
        me = F_[name]
        d, _ = harvest([obj(me, name)])
        bpy.data.objects.remove(bpy.data.objects[name])
        if name == 'cane':
            d['P'], d['N'], d['uv'] = seat(me, d['P'].astype('f8'), d['N'].astype('f8'), d['uv'].astype('f8'))
        P, N, U = d['P'].reshape(-1, 3).astype('f8'), d['N'].reshape(-1, 3), d['uv'].reshape(-1, 2)
        size = float(np.linalg.norm(P.max(0) - P.min(0)))
        new = name in CUSHIONS
        if new:
            save('flat_' + name, P=P.reshape(-1, 3, 3), uv=U.reshape(-1, 3, 2))
            U = U * 0
        key = np.c_[np.round(P / size * 2e4), np.round(U * 4096), np.round(N * 12) * (not new)].astype('i8')
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        P, N, U, I = P[first], N[first], U[first], inv.reshape(-1, 3)
        I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
        want = BUDGET.get(name, 700)
        base = os.path.join(WORK, 'piece_' + name)
        P.astype('f4').tofile(base + '.p')
        np.c_[N * .25, U * .5].astype('f4').tofile(base + '.a')
        I.astype('u4').tofile(base + '.i')
        json.dump([dict(position=base + '.p', attributes=base + '.a', size=5, index=base + '.i', levels=[dict(triangles=min(want, len(I)), error=.03, out=base + '.0')])], open(base + '.json', 'w'))
        subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), base + '.json'], check=True)
        J = np.fromfile(base + '.0', 'u4').reshape(-1, 3)
        if new:  # one half of the picture for the front (-y), one for the back
            fn, _ = face_normals(P[J])
            side = (fn[:, 1] > 0).astype(int)
            lo, hi = P.min(0), P.max(0)
            J = J + side[:, None] * len(P)
            a, b = (P[:, 0] - lo[0]) / (hi[0] - lo[0]), (P[:, 2] - lo[2]) / (hi[2] - lo[2])
            P, N = np.r_[P, P], np.r_[N, N]
            U = np.r_[np.c_[.01 + a * .48, .01 + b * .98], np.c_[.99 - a * .48, .01 + b * .98]]
        used, J2 = np.unique(J, return_inverse=True)
        whole.update({f'{name}.P': P[used].astype('f4'), f'{name}.uv': U[used].astype('f4'), f'{name}.I': J2.reshape(-1, 3).astype('i4')})
        P2, N2, U2, J2 = divide(P[used], N[used], U[used], J2.reshape(-1, 3), .21 if 'bed' in name.lower() or 'rug' in name else .15)
        J2 = J2[visible(P2.astype('f8'), J2)]
        used, J2 = np.unique(J2, return_inverse=True)
        P2, N2, U2, J2 = P2[used], N2[used], U2[used], J2.reshape(-1, 3)
        out.update({f'{name}.P': P2.astype('f4'), f'{name}.N': N2.astype('f4'), f'{name}.uv': U2.astype('f4'), f'{name}.I': J2.astype('i4')})
        for e in ('.p', '.a', '.i', '.0', '.json'):
            os.remove(base + e)
        log(f'{name:12s} {len(d["P"]):7d} -> {len(J):5d} -> {len(J2):5d} triangles, {len(P2)} corners')
    save('pieces', **out)
    save('pieces_whole', **whole)  # with the sides that nobody sees, for the light


def potted():
    """the indoor plants: every leaf as two triangles, one colour per corner"""
    from plants_pack import LEAF, SOLID, leaf_shapes, pieces as separate, ramp
    out, rng = {}, np.random.default_rng(5)

    def leaves(foot, mid, tip, side, colour):
        P = np.stack([foot, mid - side, mid + side, tip], 1)
        n = np.cross(side * 2, tip - foot)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        I = np.arange(len(P))[:, None, None] * 4 + np.array([[0, 2, 1], [1, 2, 3]])[None]
        return P.reshape(-1, 3), np.repeat(n, 4, 0), np.repeat(colour, 4, 0) * np.tile([.8, 1, 1, 1.1], len(P))[:, None], I.reshape(-1, 3)

    def put(name, parts):
        at, P, N, C, I = 0, [], [], [], []
        for p, n, c, i in parts:
            P.append(p), N.append(n), C.append(c), I.append(i + at)
            at += len(p)
        P, N, C, I = np.concatenate(P), np.concatenate(N), np.concatenate(C), np.concatenate(I)
        out.update({f'{name}.P': P.astype('f4'), f'{name}.N': N.astype('f4'), f'{name}.C': C.astype('f4'), f'{name}.uv': np.zeros((len(P), 2), 'f4'), f'{name}.I': I.astype('i4')})
        log(f'{name:12s} {len(I):5d} triangles, {len(P)} corners')

    d = load('plants')
    k = rng.permutation(len(d['arecabig.foot']))[:1500]
    foot, mid, tip, side = (d['arecabig.' + q][k].astype('f8') for q in ('foot', 'middle', 'tip', 'side'))
    solid = d['arecabig.s1']
    used, J = np.unique(solid, return_inverse=True)
    put('arecabig', [leaves(foot, mid, tip, side * 1.55, ramp(LEAF['arecaleaf'][0], d['arecabig.r'][k])),
                     (d['arecabig.sP'][used], d['arecabig.sN'][used], np.tile(SOLID['fernstem'], (len(used), 1)), J.reshape(-1, 3))])
    G = lib(LIB + '/garden.blend', ['snake', 'herbs'])
    s, _ = harvest([obj(G['snake'], 'snake')])
    P, U = s['P'].reshape(-1, 3), s['uv'].reshape(-1, 2)
    band = .75 + .35 * np.sin(P[:, 2] * 60 + 3 * np.sin(P[:, 2] * 23))
    c = np.where((np.abs(U[:, :1] - .5) > .40), [[.36, .34, .10]], np.array([[.045, .105, .038]]) * band[:, None])
    put('snake', [(P, s['N'].reshape(-1, 3), c, np.arange(len(P)).reshape(-1, 3))])
    h, names = harvest([obj(G['herbs'], 'herbs')])
    q = h['mat'] == names.index('hedge')
    who = separate(np.unique(np.round(h['P'][q].reshape(-1, 3), 5), axis=0, return_inverse=True)[1].ravel().reshape(-1, 3), int(q.sum()) * 3)
    r = leaf_shapes(h['P'][q].astype('f8'), h['uv'][q].astype('f8'), who)
    foot, mid, tip, side = r[:4]
    put('herbs', [leaves(foot, mid, tip, side, ramp(LEAF['hedge'][0], rng.random(len(foot))))])
    return out


def main():
    f, mats = handmade()
    pieces({n for n, _ in f.items})
    save('pieces', **load('pieces'), **potted())
    dump('rooms', dict(mats=mats, items=[(n, np.asarray(m).tolist()) for n, m in f.items], low=f.low, lights=[(k, list(p), s, list(c), w) for k, p, s, c, w in f.lights]))


if __name__ == '__main__':
    main()
