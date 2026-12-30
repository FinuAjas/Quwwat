"""The plants of the garden as short lists of leaves (step 5).

    python plants_pack.py shapes    library plants -> work/live/plants.npz: leaves (foot, middle, tip, half width) and solid parts
    python plants_pack.py light     how much light each leaf gets inside its own plant, and what reaches each plant's place
    python plants_pack.py write     public/goodhope3d/plants.bin / plants-more.bin

A leaf of the library has 8 to 24 triangles; here it is a curve and a width, from which src/goodhope/plants.js makes 2 to 10
triangles. The lists are in random order, so the first part of a list is a thinner version of the same plant: that is what
is drawn (with larger leaves) further away, and all that phones load.
"""
import json
import subprocess
import sys

import numpy as np
from common import *

# material -> colours along the random number of a leaf, light through the leaf, share of light that goes through, roughness
LEAF = dict(
    arecaleaf=([(0, (.10, .19, .025)), (.4, (.055, .125, .018)), (1, (.10, .13, .02))], (.22, .34, .04), .30, .30),
    hedge=([(0, (.12, .21, .022)), (.35, (.052, .125, .016)), (1, (.026, .076, .012))], (.17, .30, .035), .36, .42),
    shrub=([(0, (.10, .17, .03)), (.4, (.045, .10, .018)), (1, (.028, .070, .014))], (.17, .30, .035), .36, .48),
    croton=([(0, (.33, .20, .015)), (.3, (.30, .055, .015)), (.6, (.10, .10, .015)), (1, (.05, .085, .015))], (.35, .15, .03), .36, .30),
    goldleaf=([(0, (.36, .38, .035)), (.5, (.24, .29, .030)), (1, (.10, .16, .020))], (.40, .42, .05), .36, .42),
    darkleaf=([(0, (.070, .150, .026)), (.5, (.030, .085, .018)), (1, (.018, .055, .013))], (.13, .26, .035), .22, .24),
    royalleaf=([(0, (.10, .19, .028)), (.4, (.052, .118, .020)), (1, (.075, .110, .020))], (.22, .34, .04), .30, .34),
    gulleaf=([(0, (.12, .20, .030)), (.5, (.060, .130, .020)), (1, (.040, .090, .015))], (.24, .36, .05), .36, .45),
    wild=([(0, (.13, .185, .03)), (.5, (.085, .13, .024)), (.8, (.12, .125, .035)), (1, (.27, .21, .09))], (.25, .33, .06), .36, .50),
    bananaleaf=([(0, (.15, .27, .03)), (.45, (.085, .185, .022)), (1, (.20, .18, .03))], (.30, .46, .04), .42, .28),
    bougain=([(0, (.50, .015, .17)), (1, (.62, .06, .30))], (.60, .03, .25), .40, .55),
    ixora=([(0, (.62, .055, .012)), (1, (.70, .16, .015))], (.65, .08, .012), .35, .50),
    flame=([(0, (.60, .035, .010)), (1, (.72, .11, .015))], (.68, .06, .012), .38, .50),
)
SOLID = dict(bark=(.115, .092, .066), fernstem=(.10, .09, .03), greytrunk=(.31, .29, .25), shaft=(.115, .205, .050), bananastem=(.17, .19, .05), seed=(.32, .25, .13), pot=(.70, .69, .67), terra=(.40, .155, .075), soil=(.060, .040, .026))
# plant -> {leaf material: (how many leaves to keep, points along the leaf)}, triangles of the solid parts
KINDS = dict(
    arecabig=(dict(arecaleaf=(3305, 4)), 2400), arecapot=(dict(arecaleaf=(2111, 4)), 1700), bougA=(dict(shrub=(3400, 3), bougain=(3600, 3)), 300),
    boxhedge=(dict(hedge=(4800, 3)), 0), crotonS=(dict(croton=(3000, 4)), 300), dracaena=(dict(arecaleaf=(138, 6)), 240), duranta=(dict(goldleaf=(4000, 3)), 200),
    fiddle=(dict(darkleaf=(705, 6)), 700), fountain=(dict(wild=(620, 4)), 500), green=(dict(hedge=(3600, 3)), 250), gulmohar=(dict(gulleaf=(11000, 3), flame=(9000, 3)), 3600),
    hibiscus=(dict(shrub=(3800, 4), flame=(170, 4)), 300), ixora=(dict(shrub=(3400, 3), ixora=(2200, 3)), 200), lily=(dict(hedge=(70, 6)), 0),
    royal=(dict(royalleaf=(2074, 4)), 1500), royalB=(dict(royalleaf=(2192, 4)), 1500), shrubA=(dict(shrub=(3200, 3)), 300), bananaA=(dict(), 6000),
    pot1=(dict(), 2000), pot2=(dict(), 2000), pot3=(dict(), 2000),
)
# long narrow leaflets are folded into a deep V: how far their edges rise above the middle, as a share of the leaf's length (lib/flora.py: half the fold)
FOLD = dict(arecabig=.175, arecapot=.175, dracaena=.15, lily=.15, royal=.25, royalB=.25)


def ramp(stops, r):
    x, c = np.array([s[0] for s in stops]), np.array([s[1] for s in stops])
    return np.stack([np.interp(r, x, c[:, k]) for k in range(3)], -1)


def pieces(F, n):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.r_[F[:, :2], F[:, 1:]]
    c, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)
    return np.unique(lab[F[:, 0]], return_inverse=True)[1]


def leaf_shapes(P, U, piece):
    """corners P (t,3,3) with uv (across, along) of many leaves -> foot, middle, tip and half-width vectors"""
    n = piece.max() + 1
    p, u, k = P.reshape(-1, 3), U.reshape(-1, 2), np.repeat(piece, 3)

    def mean(mask):
        w = np.bincount(k[mask], minlength=n)
        return np.stack([np.bincount(k[mask], p[mask, i], n) for i in range(3)], -1) / np.maximum(w, 1)[:, None], w
    mid = np.abs(u[:, 0] - .5) < .1
    if not mid.any():  # a blade of grass: only two edges
        mid[:] = True
    foot, tip = mean(mid & (u[:, 1] < .02))[0], mean(mid & (u[:, 1] > .98))[0]
    rows = np.unique(u[:, 1].round(4))
    inner = rows[(rows > .02) & (rows < .98)]
    centre = inner[np.argsort(np.abs(inner - .5))[:1 if np.abs(inner - .5).min() < .01 else 2]]
    middle = np.mean([mean(mid & (np.abs(u[:, 1] - r) < .01))[0] for r in centre], 0)
    best, side = np.zeros(n), np.zeros((n, 3))
    for r in inner:
        a, _ = mean((u[:, 0] < .1) & (np.abs(u[:, 1] - r) < .01))
        b, _ = mean((u[:, 0] > .9) & (np.abs(u[:, 1] - r) < .01))
        w = np.linalg.norm(b - a, axis=1)
        q = w > best
        best[q], side[q] = w[q], ((b - a) / 2)[q]
    return foot, middle, tip, side


def shapes():
    import bpy
    from shell import stage
    w = stage()
    w.shot.update(camclear=0, clear=[], far=1e9)
    w.plants(only={'pot1', 'pot2', 'pot3'})
    L = w.F
    rng = np.random.default_rng(6)
    out, jobs, solids = {}, [], {}
    for name, (leafs, solid) in KINDS.items():
        me = L[name]
        me.calc_loop_triangles()
        k = len(me.loop_triangles)
        get = lambda what, w, t: (lambda a: (me.loop_triangles.foreach_get(what, a), a.reshape(k, w))[1])(np.empty(k * w, t))
        F, loops, mi = get('vertices', 3, 'i4'), get('loops', 3, 'i4'), get('material_index', 1, 'i4')[:, 0]
        V, CN, r, uv = np.empty(len(me.vertices) * 3, 'f4'), np.empty(len(me.loops) * 3, 'f4'), np.zeros(len(me.vertices), 'f4'), np.empty(len(me.loops) * 2, 'f4')
        me.vertices.foreach_get('co', V)
        me.corner_normals.foreach_get('vector', CN)
        me.uv_layers[0].data.foreach_get('uv', uv)
        if 'r' in me.attributes:
            me.attributes['r'].data.foreach_get('value', r)
        V, CN, uv = V.reshape(-1, 3), CN.reshape(-1, 3), uv.reshape(-1, 2)
        mats = [(m.name.split('.')[0].removeprefix('gh_') if m else 'none') for m in me.materials]
        parts, rest = [], np.zeros(k, bool)
        for i, m in enumerate(mats):
            q = mi == i
            if not q.any():
                continue
            if m not in leafs:
                rest |= q
                continue
            pc = pieces(F[q], len(V))
            foot, middle, tip, side = leaf_shapes(V[F[q]], uv[loops[q]], pc)
            rr = np.zeros(pc.max() + 1, 'f4')
            rr[pc] = r[F[q][:, 0]]
            keep, points = leafs[m]
            pick = rng.permutation(len(foot))[:keep]
            grow = np.sqrt(len(foot) / len(pick)) if len(pick) < len(foot) else 1.
            c = middle[pick]
            f = lambda a: c + (a[pick] - c) * grow
            parts.append(dict(foot=f(foot), middle=c, tip=f(tip), side=side[pick] * grow, r=rr[pick], mat=np.full(len(pick), list(LEAF).index(m)), points=np.full(len(pick), points)))
            log(name, m, len(foot), 'leaves ->', len(pick), 'length', np.linalg.norm(tip - foot, axis=1).mean().round(3), 'x', grow.__round__(2) if grow != 1 else 1)
        if parts:
            d = {key: np.concatenate([p[key] for p in parts]) for key in parts[0]}
            o = rng.permutation(len(d['foot']))
            for key, v in d.items():
                out[f'{name}.{key}'] = v[o]
        if solid and rest.any():
            f = F[rest]
            if name == 'gulmohar':  # leave out the thinnest twigs
                pc = pieces(f, len(V))
                f_mi = mi[rest]
                ok = np.bincount(pc)[pc] > 2
                f, lo, f_mi = f[ok], loops[rest][ok], f_mi[ok]
            else:
                lo, f_mi = loops[rest], mi[rest]
            P, N = V[f].reshape(-1, 3), CN[lo].reshape(-1, 3)
            M = np.repeat(f_mi, 3)
            key = np.c_[(P * 1e4).round(), (N * 20).round(), M].astype('i4')
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            P, N, M, I = P[first], N[first], M[first], inv.ravel().reshape(-1, 3)
            I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
            base = os.path.join(WORK, 'solid_' + name)
            P.astype('f4').tofile(base + '.p')
            N.astype('f4').tofile(base + '.n')
            I.astype('u4').tofile(base + '.i')
            levels = [dict(triangles=min(solid, len(I)), error=.02, out=base + '.0'), dict(triangles=min(solid, len(I)) // 3, error=.08, out=base + '.1', sloppy=True), dict(triangles=min(solid, len(I)) // 9, error=.25, out=base + '.2', sloppy=True)]
            jobs.append(dict(position=base + '.p', normal=base + '.n', index=base + '.i', levels=levels, weight=.2))
            solids[name] = P, N, np.array([(list(SOLID) + list(LEAF)).index(m) if m in SOLID or m in LEAF else 0 for m in mats])[M], r, base
    json.dump(jobs, open(os.path.join(WORK, 'simplify.json'), 'w'))
    subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), os.path.join(WORK, 'simplify.json')], check=True)
    for name, (P, N, M, _, base) in solids.items():
        levels = [np.fromfile(f'{base}.{i}', 'u4').reshape(-1, 3) for i in range(3)]
        used = np.unique(np.concatenate([l.ravel() for l in levels]))
        to = np.zeros(len(P), 'i4')
        to[used] = np.arange(len(used))
        out[f'{name}.sP'], out[f'{name}.sN'], out[f'{name}.sM'] = P[used], N[used], M[used]
        for i, l in enumerate(levels):
            out[f'{name}.s{i}'] = to[l]
        log(name, 'solid', len(used), 'corners, triangles', [len(l) for l in levels], 'materials', sorted({(list(SOLID) + list(LEAF))[m] for m in np.unique(M)}))
    save('plants', **out)


if __name__ == '__main__':
    what = sys.argv[1]
    if what == 'shapes':
        shapes()
    elif what == 'light':
        import plants_light
        plants_light.main()
    elif what == 'write':
        import plants_write
        plants_write.main()
