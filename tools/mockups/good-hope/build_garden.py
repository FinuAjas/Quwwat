"""Plants that Good Hope needs and the shared library does not have: garden.blend.

gulmohar, royal palm, clipped and flowering shrubs, and pot plants for the balconies and rooms.
"""
import os
import sys

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib')]
import bpy
import numpy as np
import flora as f
import mats_flora as mf
from bl import mesh_data, reset
from paths import S

UP = f.UP
STRAP = f.leaf_template('strap', 5, fold=.30, bend=.45)


def gulmohar(seed=5):
    P, _ = f.broadleaf(seed, 7.8, 10.5, .30, 18, 'umbrella', 'ellip', .060, .024, 14, 4600, D=.24, thin=.0165, droop=.25, twigs=3, tl=(.24, .55))
    rng = np.random.default_rng(seed)
    tips = np.concatenate([v for v, m in zip(P.V, _slots(P)) if m == 1])
    tips = tips[rng.choice(len(tips), 60000)]
    cell = np.floor(tips[:, :2] / .22).astype(int)
    order = np.lexsort((-tips[:, 2], cell[:, 1], cell[:, 0]))
    t, c = tips[order], cell[order]
    first = np.r_[True, (np.diff(c, axis=0) != 0).any(1)]
    top = t[first]
    top = top[rng.random(len(top)) < .80]
    at = np.repeat(top, 7, 0) + rng.normal(0, .075, (len(top) * 7, 3)) + UP * .05
    _flowers(P, rng, at, .042, 4)
    return P


def _slots(P):
    """the material of every part that was added, in order"""
    out, a, b = [], 0, 0
    # leaves and wood are added one after another: follow the face lists
    for v in P.V:
        out.append(None)
    n = 0
    first = np.cumsum([0] + [len(v) for v in P.V])
    for F, M in ((P.F3, P.m3), (P.F4, P.m4)):
        for faces, mat in zip(F, M):
            out[int(np.searchsorted(first, faces.min(), 'right') - 1)] = int(mat[0])
    return out


def _flowers(P, rng, at, size, mat):
    n = len(at)
    N = f.nz(rng.normal(0, .5, (n, 3)) + UP)
    for a in range(5):
        an = a * 2 * np.pi / 5
        u = f.nz(np.cross(N, [.31, .95, .1]))
        w = np.cross(N, u)
        d = f.nz(u * np.cos(an) + w * np.sin(an) + N * .45)
        f.leaves(P, at, d, N, size, size * .8, rng, mat, f.leaf_template('round', 2, bend=.15))


def palm(seed=34, H=3.6, nf=16, L=2.7):
    """royal palm, still young: grey trunk, green shaft, arching crown"""
    rng = np.random.default_rng(seed)
    P = f.Parts()
    t = np.linspace(0, 1, 60)
    q = np.c_[.05 * np.sin(t * 3), .04 * t, t * H]
    r = np.interp(t, [0, .06, .35, .74, .78, .84, 1], [.21, .17, .165, .13, .135, .12, .05])
    k = 18
    a = np.linspace(0, 2 * np.pi, k + 1)
    ring = 1 + .025 * (np.sin(t * H * 2 * np.pi / .14) > .6)
    V = q[:, None] + (r * ring)[:, None, None] * np.stack([np.cos(a), np.sin(a), 0 * a], -1)[None]
    U = np.stack(np.broadcast_arrays((a / 6.283 * 2)[None], (t * H * 1.2)[:, None]), -1)
    i, j = np.meshgrid(np.arange(59), np.arange(k), indexing='ij')
    b = i * (k + 1) + j
    F = np.stack([b, b + 1, b + k + 2, b + k + 1], -1).reshape(-1, 4)
    green = F[:, 0] // (k + 1) >= 45
    P.add(V, F[~green], U, 0, np.full(V.shape[:2], .5))
    P.add(V, F[green], U, 2, np.full(V.shape[:2], .2))
    tpl = f.leaf_template('strap', 4, fold=.5, bend=.4)
    for i in range(nf):
        g = i / (nf - 1)
        f.frond(P, rng, q[-1] - UP * .25 * g, i * 2.4 + rng.normal(0, .1), np.interp(g, [0, .3, 1], [1.45, 1.05, .30]), L * rng.uniform(.9, 1.05), .042, .62, 66, np.interp(g, [0, 1], [.9, 1.35]), 2, 1, .10 + .45 * g, tpl=tpl, vee=.45, w0=.030)
    return P


def areca_pot(seed=14, stems=9, H=.45, L=.80):
    rng = np.random.default_rng(seed)
    P = f.Parts()
    tpl = f.leaf_template('strap', 4, fold=.35, bend=.35)
    for s in range(stems):
        a, r = s * 2.4, .075 * np.sqrt((s + .5) / stems)
        o = np.array([np.cos(a) * r, np.sin(a) * r, 0])
        lean = f.nz(UP + .30 * np.array([np.cos(a), np.sin(a), 0]) * rng.uniform(.4, 1.2))
        h = H * rng.uniform(.6, 1.15)
        p = np.array([o + lean * h * t for t in np.linspace(0, 1, 5)])
        f.tubes(P, p, np.arange(5) - 1, np.full(5, .008), 2, smin=6)
        for i in range(5):
            f.frond(P, rng, p[-1], a + i * 2.4 + rng.normal(0, .3), np.interp(i, [0, 4], [1.40, .70]), L * rng.uniform(.75, 1.1), .020, .26, 24, np.interp(i, [0, 4], [.7, 1.25]), 2, 1, .1 + .12 * i, tpl=tpl, vee=.4, w0=.007)
    return P


def straps(seed, n, L, W, r0=.05, tilt=(.05, .45), bend=.45, z=0., mat=1, P=None):
    """a rosette of strap leaves"""
    rng = np.random.default_rng(seed)
    P = P or f.Parts()
    a = np.arange(n) * 2.4 + rng.normal(0, .2, n)
    k = np.sqrt((np.arange(n) + .5) / n)
    out = np.c_[np.cos(a), np.sin(a), 0 * a]
    pos = out * (r0 * k)[:, None] + UP * z
    e = np.interp(k, [0, 1], tilt)[:, None] * rng.uniform(.8, 1.2, (n, 1))
    d = f.nz(UP * np.cos(e) + out * np.sin(e))
    nn = f.nz(-out * np.cos(e) + UP * np.sin(e))
    nn = -nn if bend < 0 else nn
    f.leaves(P, pos, d, nn, L * rng.uniform(.7, 1.1, n), W * rng.uniform(.85, 1.1, n), rng, mat, f.leaf_template('strap', 6, fold=.30, bend=abs(bend)))
    return P


def dracaena(seed=61):
    P = f.Parts()
    for x, y, h in ((0, 0, .85), (.07, .04, .55), (-.05, .06, .32)):
        p = np.array([(x * t, y * t, h * t) for t in np.linspace(0, 1, 6)])
        f.tubes(P, p, np.arange(6) - 1, np.full(6, .013), 0, smin=8)
        R = straps(seed + int(h * 100), 46, .50, .040, .02, (.1, 1.75), .55)
        for V, F, uv, r, m in zip(R.V, R.F4, R.uv, R.r, R.m4):
            P.add(V + [x, y, h - .03], F - F.min(), uv, 1, r)
    return P


def monstera(seed=9, n=15):
    rng = np.random.default_rng(seed)
    P = f.Parts()
    tpl = f.leaf_template('round', 7, fold=.22, bend=.30)
    for i in range(n):
        a, g = i * 2.4 + rng.normal(0, .2), i / (n - 1)
        h, out = np.interp(g, [0, 1], [.95, .38]) * rng.uniform(.9, 1.1), np.interp(g, [0, 1], [.12, .46])
        t = np.linspace(0, 1, 8)
        d = np.array([np.cos(a), np.sin(a), 0])
        p = d * (out * t ** 1.6)[:, None] + UP * (h * (1 - (1 - t) ** 1.7))[:, None]
        f.tubes(P, p, np.arange(8) - 1, np.linspace(.008, .005, 8), 2, smin=6)
        ld = f.nz(d * .9 - UP * rng.uniform(.05, .55))
        f.leaves(P, p[-1:], ld[None], f.nz(UP + d * .55)[None], rng.uniform(.27, .36), rng.uniform(.24, .31), rng, 1, tpl, np.array([rng.random()]))
    return P


def fiddle(seed=67):
    P, _ = f.broadleaf(seed, 1.55, .85, .36, 7, 'dome', 'ellip', .135, .085, 5, 620, trunk_r=.013, lean=.02, tip=.0018, droop=.4, D=.055, thin=.0062, twigs=1, tl=(.05, .11), seg=3)
    return P


def main():
    reset()
    M = mf.library()
    M['royalleaf'] = mf.leaf_mat('royalleaf', [(0, (.10, .19, .028)), (.4, (.052, .118, .020)), (1, (.075, .110, .020))], trans=(.22, .34, .04), rough=.34, tw=.3, vbands=0)
    M['shaft'] = mf.plain('shaft', (.115, .205, .050), .32)
    M['greytrunk'] = mf.palm_trunk('greytrunk', (.36, .34, .30), (.25, .235, .20), 7.0)
    M['gulleaf'] = mf.leaf_mat('gulleaf', [(0, (.12, .20, .030)), (.5, (.060, .130, .020)), (1, (.040, .090, .015))], trans=(.24, .36, .05), rough=.45, vein=.4)
    M['gold'] = mf.leaf_mat('goldleaf', [(0, (.36, .38, .035)), (.5, (.24, .29, .030)), (1, (.10, .16, .020))], trans=(.40, .42, .05), rough=.42, vein=.4)
    M['darkleaf'] = mf.leaf_mat('darkleaf', [(0, (.070, .150, .026)), (.5, (.030, .085, .018)), (1, (.018, .055, .013))], trans=(.13, .26, .035), rough=.24, vein=.8, tw=.22)
    M['snake'] = mf.leaf_mat('snakeleaf', [(0, (.050, .085, .035)), (.5, (.034, .068, .030)), (1, (.075, .110, .050))], trans=(.05, .09, .03), rough=.34, vein=0, tw=.08)
    M['hibis'] = M['flame']
    B = f.bush
    plants = dict(
        gulmohar=(gulmohar(), ['bark', 'gulleaf', 'bark', 'bark', 'flame']), royal=(palm(), ['greytrunk', 'royalleaf', 'shaft']), royalB=(palm(35, 4.1, 17, 2.9), ['greytrunk', 'royalleaf', 'shaft']),
        ixora=(B(21, (1.05, 1.05, .95), 5200, .080, .034, flower=900, fl=.022)[0], ['bark', 'shrub', 'bark', 'bark', 'ixora']), hibiscus=(B(22, (1.35, 1.35, 1.45), 6200, .085, .052, flower=34, fl=.070)[0], ['bark', 'shrub', 'bark', 'bark', 'hibis']),
        duranta=(B(23, (.95, .95, .62), 7600, .042, .023)[0], ['bark', 'gold']), crotonS=(B(24, (1.0, 1.0, 1.0), 3000, .155, .042, 'lance')[0], ['bark', 'croton']), green=(B(25, (1.2, 1.2, 1.15), 7000, .075, .036)[0], ['bark', 'hedge']),
        boxhedge=(B(26, (1.5, .60, .55), 9000, .042, .023, box=True)[0], ['bark', 'hedge']), fountain=(f.grass_patch(27, .55, 620, (.65, 1.15), .0042, 1, 1.15, 30)[0], ['bark', 'wild', 'seed']),
        lily=(straps(28, 70, .72, .044, .15, (.1, 1.15), .75), ['bark', 'hedge']), snake=(straps(29, 26, .72, .055, .085, (.02, .26), .06), ['bark', 'snake']), dracaena=(dracaena(), ['bark', 'arecaleaf']),
        arecapot=(areca_pot(), ['bark', 'arecaleaf', 'fernstem']), arecabig=(areca_pot(15, 14, .75, 1.25), ['bark', 'arecaleaf', 'fernstem']), monstera=(monstera(), ['bark', 'darkleaf', 'fernstem']), fiddle=(fiddle(), ['bark', 'darkleaf']),
        herbs=(B(30, (.22, .22, .20), 700, .030, .016)[0], ['bark', 'hedge']))
    for name, (P, mats) in plants.items():
        V, F, uv, r, slot = P.data()
        me = mesh_data(name, V, F, uv=uv, attrs={'r': r}, mats=[M[x] for x in mats], midx=slot)
        me['H'] = float(V[:, 2].max())
        me.use_fake_user = True
        print(f'{name:10s} {np.ptp(V, 0).round(2)} {len(me.polygons)}')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(S, 'garden.blend'))


if __name__ == '__main__':
    main()
