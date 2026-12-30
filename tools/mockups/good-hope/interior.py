"""The furnished typical floor: four 2-bedroom flats, the lift lobby, the stairs and the lift.

One flat is written once in its own coordinates and mirrored for the other three:
u = distance from the end wall, v = distance from the front (or back) face, z = height above the floor.
Openings are the ones of the approved facade; rooms follow "Good Hope/good-hope-floor-plan.png".
"""
import math

import numpy as np
from kit import Kit, rot_x, rot_z

WIDTH, DEPTH, MID = 29.0, 15.9, 7.95
CEIL = 2.80
T = .15  # wall thickness

# what differs between the left and the right pair of flats
SIDES = dict(
    L=dict(b=3.24, s=6.55, c=12.02, bay=(4.08, 5.32), door=(7.02, 8.80), window=(9.98, 11.27)),
    R=dict(b=3.42, s=6.865, c=12.61, bay=(4.265, 5.505), door=(10.22, 12.0), window=(7.87, 9.16)))

# furniture and colours of the four flats
THEMES = dict(
    LF=dict(sofa='sofa3', love='sofa2', arm='armB', rug='rugA', table='coffee', dining='dtable', chair='dchair', bed1='bedB', bed2='bedA', accent='sage', cloth='linen', art=('artC', 'artD', 'artA'), night='nightA', kitchen=('green', 'cream')),
    RF=dict(sofa='sofaB', love='sofa2', arm='arm', rug='rugB', table='coffeeB', dining='dtableB', chair='dchairB', bed1='bedC', bed2='bedB', accent='sand', cloth='greencloth', art=('artD', 'artB', 'artF'), night='nightB', kitchen=('white', 'oakwood')),
    LB=dict(sofa='sofaC', love=None, arm='arm', rug='rugB', table='coffeeB', dining='dtableB', chair='dchairB', bed1='bedA', bed2='bedC', accent='blue', cloth='linen', art=('artF', 'artC', 'artE'), night='nightB', kitchen=('greylam', 'white')),
    RB=dict(sofa='sofa3', love=None, arm='armB', rug='rugA', table='coffee', dining='dtable', chair='dchair', bed1='bedC', bed2='bedA', accent='sage', cloth='ochrecloth', art=('artA', 'artD', 'artB'), night='nightA', kitchen=('green', 'white')))


ORDER = ('LF', 'RF', 'LB', 'RB')
BED_TOP = dict(bedA=.48, bedB=.54, bedC=.69)  # height of the mattress, printed by build_furniture.py


class Floor:
    doors_open = False  # True for the live 3D: every bedroom and the bath beside it can be walked into

    def __init__(s, H=CEIL, seed=2, shift=0, sill_end=1.0):
        """H below the ceiling height cuts the walls open, to look in from above"""
        s.k, s.H, s.cut, s.items, s.shift, s.sill_end = Kit(seed), H, H < CEIL - .05, [], shift, sill_end
        s.base, s.rng = np.eye(4), np.random.default_rng(seed)
        s.lights = []  # (kind, position, size, colour, power) in world coordinates

    # ---------------------------------------------------------------- helpers
    def at(s, m=None):
        s.k.M = s.base if m is None else s.base @ m

    def put(s, name, u, v, z=0., face=(0, -1), k=1.0, turn=0., lean=0.):
        """a library piece whose front looks along face (in flat coordinates); lean tips it backwards"""
        p = s.base @ [u, v, z, 1]
        d = s.base[:3, :3] @ [face[0], face[1], 0]
        yaw = math.degrees(math.atan2(d[1], d[0])) + 90 + turn
        m = rot_z(yaw, p[:3]) @ rot_x(-lean)
        m[:3, :3] *= k
        s.items.append((name, m))

    def light(s, kind, u, v, z, size, colour, power):
        p = s.base @ [u, v, z, 1]
        s.lights.append((kind, tuple(p[:3]), size, colour, power))

    def W(s, axis, a0, a1, p0, p1, holes=(), mat='wall', z0=0., z1=None, cap=None):
        """a wall up to the cut or the ceiling; cap = (p0, p1) of the dark cut face when it is wider than the wall"""
        z1 = min(s.H if s.H < CEIL else CEIL + .08, z1 if z1 is not None else 9)
        s.k.wall(axis, a0, a1, p0, p1, z0, z1, mat, [(h[0] - .002, h[1] + .002, h[2] - (.002 if h[2] > 0 else .3), h[3] + .002) for h in holes])
        if s.cut and z1 >= s.H - 1e-6:
            q0, q1 = cap or (p0, p1)
            cur = a0
            for h in sorted([h for h in holes if h[3] >= s.H], key=lambda h: h[0]) + [(a1, a1)]:
                if h[0] > cur:
                    s._cap(axis, cur, h[0], q0, q1)
                cur = h[1]

    def _cap(s, axis, a0, a1, p0, p1):
        z = s.H
        if axis == 'x':
            s.k.box(a0, p0, z, a1, p1, z + .008, 'cut')
        else:
            s.k.box(p0, a0, z, p1, a1, z + .008, 'cut')

    def skin(s, axis, a0, a1, p, inward, mat, z0=0., z1=CEIL, holes=(), t=.008):
        s.k.wall(axis, a0, a1, min(p, p + inward * t), max(p, p + inward * t), z0, min(z1, s.H - (.001 if s.cut else 0)), mat, [(h[0], h[1], h[2] - (.3 if h[2] <= 0 else 0), h[3]) for h in holes])

    def skirt(s, pts, gaps=(), mat='skirting', h=.09, t=.013):
        """pts: corners of a room, counter-clockwise; gaps: (axis, position, from, to) of doors"""
        for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
            axis = 'x' if abs(y1 - y0) < 1e-6 else 'y'
            p = y0 if axis == 'x' else x0
            lo, hi = sorted((x0, x1) if axis == 'x' else (y0, y1))
            d = np.array([x1 - x0, y1 - y0]) / math.hypot(x1 - x0, y1 - y0)
            n = np.array([-d[1], d[0]])
            q = p + (n[1] if axis == 'x' else n[0]) * t
            cuts = sorted((g[2], g[3]) for g in gaps if g[0] == axis and abs(g[1] - p) < .02)
            cur = lo
            for a, b in cuts + [(hi, hi)]:
                if a > cur + .01:
                    if axis == 'x':
                        s.k.box(cur, p, 0, a, q, h, mat, .003)
                    else:
                        s.k.box(p, cur, 0, q, a, h, mat, .003)
                cur = max(cur, b)

    def frame(s, axis, a0, a1, p0, p1, h, mat='teak', w=.07):
        """door lining and the boards around it on both sides"""
        B = s._bar(axis)
        if s.H < h + .1:  # the cut goes through the door: no lintel
            h, w = s.H, .07
            e, t = .012, .028
            for a, b_ in ((a0, a0 + t), (a1 - t, a1), (a0 - w + .01, a0), (a1, a1 + w - .01)):
                B(a, b_, p0 - e, p1 + e, 0, h, mat)
            return
        e, t = .012, .028
        B(a0, a0 + t, p0 - e, p1 + e, 0, h, mat)
        B(a1 - t, a1, p0 - e, p1 + e, 0, h, mat)
        B(a0, a1, p0 - e, p1 + e, h - t, h, mat)
        for q0, q1 in ((p0 - .016, p0 - .001), (p1 + .001, p1 + .016)):
            B(a0 - w + .01, a0 + .008, q0, q1, 0, h + w - .01, mat)
            B(a1 - .008, a1 + w - .01, q0, q1, 0, h + w - .01, mat)
            B(a0 - w + .01, a1 + w - .01, q0, q1, h - .008, h + w - .01, mat)

    def _bar(s, axis, c=.003):
        if axis == 'x':
            return lambda a0, a1, p0, p1, z0, z1, m: s.k.box(a0, p0, z0, a1, p1, z1, m, c)
        return lambda a0, a1, p0, p1, z0, z1, m: s.k.box(p0, a0, z0, p1, a1, z1, m, c)

    def door(s, axis, a0, a1, p0, p1, h=2.1, hinge=0, into=1, open_=0, mat='teak', leaf='teak', style='panel'):
        """hinge: 0 = at a0, 1 = at a1; into: the leaf opens towards +p or -p; open_ in degrees"""
        s.frame(axis, a0, a1, p0, p1, h, mat)
        w, hh, t = a1 - a0 - .062, min(h - .036, s.H - .004), .036
        a = a0 + .031 if hinge == 0 else a1 - .031
        p = p1 + .010 if into > 0 else p0 - .010
        # leaf in its own frame: x along the leaf from the hinge, y = thickness towards the room it opens into
        x = np.array([1. if hinge == 0 else -1., 0])
        y = np.array([0, 1. if into > 0 else -1.])
        o = np.array([a, p]) - y * t
        c_, s_ = math.cos(math.radians(open_)), math.sin(math.radians(open_))
        X, Y = x * c_ + y * s_, y * c_ - x * s_
        m = np.eye(4)
        if axis == 'x':
            m[:2, 0], m[:2, 1], m[:2, 3] = X, Y, o
        else:
            m[:2, 0], m[:2, 1], m[:2, 3] = X[::-1], Y[::-1], o[::-1]
        s.at(m)
        k = s.k
        k.box(0, 0, .008, w, t, hh, leaf, .003)
        if style == 'panel':
            for z0, z1 in ((.16, .92), (1.06, hh - .14)):
                for yy, e in ((-.004, .0), (t, .004)):
                    k.box(.11, yy, z0, w - .11, yy + .004, z1, leaf, .002)
                    k.box(.135, yy - .003 if yy < 0 else yy, z0 + .025, w - .135, yy + (.004 if yy < 0 else .007), z1 - .025, leaf, .002)
        elif style == 'flush':
            for z in (.55, 1.10, 1.62):
                for yy in (-.0015, t - .0005):
                    k.box(.0, yy, z, w, yy + .002, z + .006, 'brass')
        for yy, e in ((0, -1), (t, 1)):
            k.tube([(w - .06, yy, 1.02), (w - .06, yy + e * .045, 1.02)], .011, 'steel')
            k.tube([(w - .065, yy + e * .045, 1.02), (w - .19, yy + e * .045, 1.02)], .009, 'steel')
            k.box(w - .085, yy + e * .001, .95, w - .035, yy + e * .006, 1.14, 'steel', .002)
        s.at()

    def curtains(s, axis, a0, a1, p, inward, z0=.02, top=2.42, mat='linen', stack=.30, sheer=1.):
        """a rod with a pair of curtains, gathered at both sides, and sheers behind them that cover a part of the opening"""
        if s.cut:
            top = s.H - .02
        q, r = p + inward * .105, p + inward * .055
        k = s.k
        if not s.cut:
            e = [(a0 - .16, q, top + .025), (a1 + .16, q, top + .025)]
            k.tube([(x, y, z) if axis == 'x' else (y, x, z) for x, y, z in e], .013, 'brass')
            for x in (a0 - .17, a1 + .17):
                k.ellipsoid((x, q, top + .025) if axis == 'x' else (q, x, top + .025), (.022, .022, .022), 'brass', 14)
            for x in (a0 - .06, a1 + .06):
                g = [(x, p, top + .025), (x, q, top + .025)]
                k.tube([(x_, y_, z_) if axis == 'x' else (y_, x_, z_) for x_, y_, z_ in g], .007, 'brass')
        w = a1 - a0
        st = min(stack, w / 2 + .1)
        k.curtain(axis, a0 - .13, a0 - .13 + st, q, z0, top, mat, gather=.90)
        k.curtain(axis, a1 + .13 - st, a1 + .13, q, z0, top, mat, gather=.90)
        if sheer >= 1:
            k.curtain(axis, a0 - .06, a1 + .06, r, z0 + .01, top - .01, 'sheer', .085, .022)
        elif sheer > 0:
            for x0, x1 in ((a0 - .06, a0 - .06 + w * sheer / 2), (a1 + .06 - w * sheer / 2, a1 + .06)):
                k.curtain(axis, x0, x1, r, z0 + .01, top - .01, 'sheer', .062, .026)

    def windowsill(s, axis, a0, a1, p_in, inward, z):
        """granite board under a window"""
        q0, q1 = sorted((p_in - inward * .10, p_in + inward * .028))
        s._bar(axis, .004)(a0 - .03, a1 + .03, q0, q1, z - .004, z + .018, 'sill')

    # ---------------------------------------------------------------- pieces made by hand
    def shutters(s, a0, a1, z0, z1, front, mat, n=None, handle='steel', axis='x', facing=-1, drawers=0):
        """a row of cupboard doors on a front plane; facing is the direction the front looks along the other axis"""
        w = a1 - a0
        n = n or max(1, round(w / .48))
        B = s._bar(axis, .002)
        g = .0018
        f0, f1 = sorted((front, front + facing * .019))
        for i in range(n):
            x0, x1 = a0 + w * i / n + g, a0 + w * (i + 1) / n - g
            rows = [(z0, z1)] if i >= drawers else [(z0 + (z1 - z0) * j / 3, z0 + (z1 - z0) * (j + 1) / 3) for j in range(3)]
            for y0, y1 in rows:
                B(x0, x1, f0, f1, y0 + g, y1 - g, mat)
                q = front + facing * .042
                if len(rows) > 1:
                    e = [(x0 + (x1 - x0) * .25, q, y1 - .045), (x1 - (x1 - x0) * .25, q, y1 - .045)]
                else:
                    x = x1 - .035 if i % 2 == 0 else x0 + .035
                    e = [(x, q, y1 - .22), (x, q, y1 - .05)] if z0 < 1 else [(x, q, y0 + .05), (x, q, y0 + .22)]
                s.k.tube([(x, y, z) if axis == 'x' else (y, x, z) for x, y, z in e], .005, handle, 8)
                for x, y, z in e:
                    p, r = (x, front + facing * .019, z), (x, q, z)
                    s.k.tube([p, r] if axis == 'x' else [(p[1], p[0], p[2]), (r[1], r[0], r[2])], .004, handle, 6)

    def wardrobe(s, a0, a1, wall, inward, h=2.15, depth=.50, mat='oakwood', mirror=True):
        """sliding doors on a wall that runs along v"""
        k, f = s.k, wall + inward * depth
        x0, x1 = sorted((wall, f))
        h = min(h, s.H - .01)
        k.box(x0, a0, .0, x1, a1, h, mat, .003)
        m = (a0 + a1) / 2
        for i, (b0, b1) in enumerate(((a0 + .015, m + .02), (m - .02, a1 - .015))):
            q0, q1 = sorted((f + inward * (.004 + .024 * i), f + inward * (.026 + .024 * i)))
            k.box(q0, b0, .045, q1, b1, h - .045, 'cream' if i else mat, .003)
            if mirror and i:
                e = q1 if inward > 0 else q0
                r0, r1 = sorted((e, e + inward * .003))
                k.box(r0, b0 + .05, .09, r1, b1 - .05, h - .09, 'mirror')
            y = b1 - .03 if i == 0 else b0 + .03
            e = q1 if inward > 0 else q0
            r0, r1 = sorted((e, e + inward * .008))
            k.box(r0, y - .010, .75, r1, y + .010, 1.45, 'brass', .002)
        g0, g1 = sorted((f, f + inward * .06))
        k.box(g0, a0, 0, g1, a1, .042, 'black')
        k.box(g0, a0, h - .042, g1, a1, h, mat)

    def fridge(s, u, v, face, h=1.72, w=.68, d=.64):
        s.at(s._turn(u, v, face))
        k = s.k
        k.box(-w / 2, -d / 2 + .05, .03, w / 2, d / 2, h, 'steel', .012)
        k.box(-w / 2, -d / 2, .05, w / 2, -d / 2 + .046, .62, 'brushed', .012)
        k.box(-w / 2, -d / 2, .628, w / 2, -d / 2 + .046, h, 'brushed', .012)
        for z0, z1 in ((.34, .58), (.70, 1.25)):
            k.tube([(w / 2 - .06, -d / 2, z0), (w / 2 - .06, -d / 2 - .045, z0 + .02), (w / 2 - .06, -d / 2 - .045, z1 - .02), (w / 2 - .06, -d / 2, z1)], .010, 'chrome', 10)
        s.at()

    def _turn(s, u, v, face):
        """frame whose -y looks along face"""
        return rot_z(math.degrees(math.atan2(face[1], face[0])) + 90, (u, v, 0))

    def wc(s, u, v, face):
        """floor-standing closet with its back at the origin, looking along face"""
        s.at(s._turn(u, v, face))
        k = s.k
        prof = [(.10, 0), (.115, .02), (.10, .12), (.13, .24), (.178, .34), (.188, .385), (.182, .395), (.150, .392), (.12, .33), (.05, .22), (0, .21)]
        k.lathe(prof, 'ceramic', (0, -.44, 0), 40, 1, 1.32)
        k.box(-.105, -.40, 0, .105, -.02, .34, 'ceramic', .03)
        k.box(-.185, -.34, .30, .185, -.17, .395, 'ceramic', .03)
        k.lathe([(.0, .418), (.17, .418), (.186, .412), (.188, .400), (.17, .397)][::-1], 'ceramic', (0, -.44, 0), 40, 1, 1.30)
        k.box(-.19, -.19, .38, .19, -.012, .76, 'ceramic', .025)
        k.box(-.20, -.20, .76, .20, -.008, .785, 'ceramic', .010)
        k.lathe([(0, .796), (.024, .795), (.026, .784)][::-1], 'chrome', (0, -.10, 0), 20)
        s.at()

    def basin(s, u, v, face, w=.62, mirror=True):
        """vanity with a bowl on top; back at the origin"""
        s.at(s._turn(u, v, face))
        k = s.k
        k.box(-w / 2, -.44, .42, w / 2, 0, .78, 'teak', .004)
        k.box(-w / 2 + .01, -.455, .435, -.004, -.44, .765, 'teak', .003)
        k.box(.004, -.455, .435, w / 2 - .01, -.44, .765, 'teak', .003)
        k.box(-w / 2 - .01, -.47, .78, w / 2 + .01, 0, .81, 'granite', .004)
        k.lathe([(.09, 0), (.15, .025), (.19, .085), (.205, .125), (.197, .127), (.18, .085), (.13, .035), (.0, .028)], 'ceramic', (0, -.24, .81), 44, 1.12, .92)
        k.tube([(0, -.045, .81), (0, -.045, 1.04), (0, -.07, 1.075), (0, -.15, 1.085), (0, -.17, 1.06)], .012, 'chrome')
        k.tube([(.0, -.045, 1.0), (.05, -.045, 1.03)], .007, 'chrome')
        if mirror and not s.cut:
            k.box(-.31, -.028, 1.12, .31, -.004, 1.98, 'black', .004)
            k.box(-.295, -.030, 1.135, .295, -.027, 1.965, 'mirror')
            k.box(-.24, -.07, 2.04, .24, -.02, 2.075, 'cove', .004)
        s.at()

    def shower(s, u, v, face, z=2.05):
        s.at(s._turn(u, v, face))
        k = s.k
        if not s.cut:
            k.tube([(0, -.01, .95), (0, -.06, .97), (0, -.06, z), (0, -.12, z + .08), (0, -.33, z + .08)], .010, 'chrome')
            k.lathe([(0, .0), (.10, .0), (.105, .008), (.02, .018), (0, .03)], 'chrome', (0, -.33, z + .045), 36)
        k.box(-.13, -.06, .93, .13, -.012, .985, 'chrome', .012)
        s.at()

    def ac(s, u, v, face, z=2.28):
        if s.cut:
            return
        s.at(s._turn(u, v, face))
        k = s.k
        k.box(-.43, -.20, z, .43, 0, z + .28, 'plastic', .03)
        k.box(-.39, -.204, z + .035, .39, -.198, z + .075, 'black', .002)
        k.box(-.39, -.212, z + .012, .39, -.190, z + .032, 'plastic', .006)
        k.box(.30, -.203, z + .20, .35, -.199, z + .215, 'sign')
        s.at()

    def switch(s, u, v, face, z=1.18, w=.15):
        s.at(s._turn(u, v, face))
        k = s.k
        k.box(-w / 2, -.010, z, w / 2, 0, z + .09, 'plastic', .003)
        for i in range(3):
            k.box(-w / 2 + .012 + i * (w - .024) / 3, -.014, z + .015, -w / 2 + .008 + (i + 1) * (w - .024) / 3, -.008, z + .075, 'white', .002)
        s.at()

    def book(s, u, v, z, n=3, mats=('greencloth', 'paper', 'ochrecloth'), a=12):
        for i in range(n):
            s.at(rot_z(a + s.rng.normal(0, 9), (u, v, 0)))
            w, d, h = .15 - .008 * i, .105 - .006 * i, .022 + .008 * s.rng.random()
            s.k.box(-w, -d, z, w, d, z + h, mats[i % len(mats)], .002)
            s.k.box(-w + .004, -d + .004, z + .003, w + .0012, d - .004, z + h - .003, 'paper')
            z += h
        s.at()
        return z

    def ceiling(s, x0, y0, x1, y1, border=.40, glow=True, spots=()):
        """a lowered border with hidden light, around a plain middle"""
        if s.cut:
            return
        k, z = s.k, CEIL - .15
        for a in ((x0, y0, x1, y0 + border), (x0, y1 - border, x1, y1), (x0, y0 + border, x0 + border, y1 - border), (x1 - border, y0 + border, x1, y1 - border)):
            k.box(a[0], a[1], z, a[2], a[3], z + .035, 'ceiling')
        i0, j0, i1, j1 = x0 + border, y0 + border, x1 - border, y1 - border
        for a in ((i0 - .01, j0 - .01, i1 + .01, j0), (i0 - .01, j1, i1 + .01, j1 + .01), (i0 - .01, j0, i0, j1), (i1, j0, i1 + .01, j1)):
            k.box(a[0], a[1], z, a[2], a[3], z + .060, 'ceiling')
        if glow:
            for a in ((i0 - .05, j0 - .05, i1 + .05, j0 - .03), (i0 - .05, j1 + .03, i1 + .05, j1 + .05), (i0 - .05, j0 - .03, i0 - .03, j1 + .03), (i1 + .03, j0 - .03, i1 + .05, j1 + .03)):
                k.box(a[0], a[1], z + .037, a[2], a[3], z + .045, 'cove')
        for u, v in spots:
            s.spot(u, v, z)

    def spot(s, u, v, z=CEIL):
        if s.cut:
            return
        s.k.lathe([(.034, -.001), (.036, -.006), (.050, -.006), (.054, .0)], 'white', (u, v, z), 28)
        s.k.disc((u, v, z - .002), .034, 'down', 24, up=False)
        s.light('spot', u, v, z - .02, .034, (1., .80, .58), 1.)

    # ---------------------------------------------------------------- one flat
    def flat(s, side, back):
        d, th = SIDES[side], THEMES[ORDER[(ORDER.index(side + ('B' if back else 'F')) + s.shift) % 4]]
        b, sw, c = d['b'], d['s'], d['c']
        t, kw = b + 1.62, c - 2.97  # living side of the common toilet wall and of the kitchen wall
        m = np.eye(4)
        if side == 'R':
            m[0, 0], m[0, 3] = -1, WIDTH
        if back:
            m[1, 1], m[1, 3] = -1, DEPTH
        s.base = m
        s.at()
        W, k, put, H = s.W, s.k, s.put, s.H
        left, front = side == 'L', not back
        stair = side == 'R' and back  # the second staircase is here, in place of a sit-out
        i = b + T

        # ---- walls behind the approved facade
        W('y', 1.612, 7.188, .012, T, [(3.20, 4.62, s.sill_end, 2.24)], cap=(0, T))
        W('x', T, b + .001, 1.612, 1.82, [(.24, 1.18, 0, 2.18), (1.45, 2.74, 1.12, 2.27)], cap=(1.6, 1.82))
        W('y', .012, 1.82, b + .012, i, [(.42, 1.18, 0, 2.15)], cap=(b, i))
        W('x', i, sw - .012, .012, .22, [(*d['bay'], 1.0, 2.13)], cap=(0, .22))
        W('y', .22, 2.662, sw - T, sw - .012, cap=(sw - T, sw))
        W('x', sw - T, c, 2.662, 2.87, [(*d['door'], 0, 2.25), (*d['window'], 1.10, 2.25)], cap=(2.65, 2.87))
        W('x', T, i, 7.15, 7.188, [(1.05, 1.67, 1.72, 2.34)], cap=(7.15, 7.2))
        # ---- inner walls
        W('y', 1.82, 7.15, b, i, [(4.54, 5.41, 0, 2.1)])
        W('y', 7.15, 7.88, 3.39 if left else 3.385, i)
        W('x', T, b, 5.49, 5.64, [(2.28, 3.01, 0, 2.05)])
        W('x', i, t, 5.49, 5.64, [(b + .41, b + 1.16, 0, 2.05)])
        W('y', 5.64, 7.88, t - T, t)
        W('x', i - .3, c + T, 7.88, MID)
        W('y', 2.662, 3.49, sw - T, sw)
        W('x', i, sw - T, 3.34, 3.49, [(b + .21, b + 1.0, 0, 2.1)])
        W('y', 2.87, 6.31, kw, kw + T, [(5.17, 6.03, 0, 2.1)])
        W('x', kw + T, c, 6.16, 6.31)
        W('y', 6.31, 6.89, c - .62, c - .52, mat='wall')
        W('x', c - .62, c, 6.79, 6.89)
        W('y', 2.662, 7.88, c, c + T, [(6.95, 7.85, 0, 2.1)])
        k.box(c - .52, 6.31, 0, c, 6.79, min(H, .4), 'black')

        # ---- floors; granite under every door
        k.slab(.012, 1.612, b + T, 7.19, -.15, -.004, 'sill')
        k.slab(b, .012, sw - .012, 7.88, -.15, -.004, 'sill')
        k.slab(sw - .02, 2.662, c + T, 7.95, -.15, -.004, 'sill')
        k.slab(b - .1, 7.0, sw, 7.95, -.15, -.004, 'sill')
        R = k.slab
        for r in ((i, 3.49, t, 5.49), (t, 3.49, sw, 7.88), (sw, 2.87, kw, 7.88), (kw, 6.31, c, 7.88)):
            R(*r, -.02, 0, 'oak')
        R(b - .001, 4.54, i + .001, 5.41, -.02, 0, 'oak')
        R(i, .22, sw - T, 3.34, -.02, 0, 'tile')
        R(T, 1.82, b, 5.49, -.02, 0, 'tile')
        R(kw + T, 2.87, c, 6.16, -.02, 0, 'tile')
        R(T, 5.64, b, 7.15, -.02, -.012, 'greenfloor')
        R(i, 5.64, t - T, 7.88, -.02, -.012, 'greenfloor')
        if not s.cut:
            for r in ((.0121, 1.612, i, 7.19), (b, .0121, sw - .012, 7.88), (sw - .02, 2.662, c + T, 7.95)):
                R(*r, CEIL, CEIL + .10, 'ceiling')
        # ---- skirting
        s.skirt([(sw, 2.87), (kw, 2.87), (kw, 6.31), (c - .62, 6.31), (c - .62, 6.89), (c, 6.89), (c, 7.88), (t, 7.88), (t, 5.49), (i, 5.49), (i, 3.49), (sw, 3.49)],
                [('x', 2.87, *d['door']), ('y', kw, 5.11, 6.09), ('y', c, 6.89, 7.91), ('x', 5.49, b + .35, b + 1.22), ('y', i, 4.48, 5.47), ('x', 3.49, b + .15, b + 1.06)])
        s.skirt([(T, 1.82), (b, 1.82), (b, 5.49), (T, 5.49)], [('x', 1.82, .24, 1.18), ('y', b, 4.48, 5.47), ('x', 5.49, 2.22, 3.07)])
        s.skirt([(i, .22), (sw - T, .22), (sw - T, 3.34), (i, 3.34)], [('y', i, .42, 1.18), ('x', 3.34, b + .15, b + 1.06)])

        # ---- doors
        s.door('y', 4.54, 5.41, b, i, 2.1, 1, -1, 90 if front or s.doors_open else 40)
        s.door('x', b + .21, b + 1.0, 3.34, 3.49, 2.1, 0, -1, 82 if front or s.doors_open else 30)
        s.door('x', 2.28, 3.01, 5.49, 5.64, 2.05, 0, 1, 84 if s.doors_open else 12)
        s.door('x', b + .41, b + 1.16, 5.49, 5.64, 2.05, 1, 1, 0)
        s.door('y', 5.17, 6.03, kw, kw + T, 2.1, 1, 1, 86)
        s.door('y', 6.95, 7.85, c, c + T, 2.1, 1, -1, 0, leaf='walnut', style='flush')

        # ---- windows and curtains
        s.windowsill('y', 3.20, 4.62, T, 1, s.sill_end)
        s.windowsill('x', 1.45, 2.74, 1.82, 1, 1.12)
        s.windowsill('x', *d['bay'], .22, 1, 1.0)
        s.windowsill('x', *d['window'], 2.87, 1, 1.10)
        cl = th['cloth']
        s.curtains('y', 3.20, 4.62, T, 1, .55 if s.cut else .04, mat=cl)
        s.curtains('x', 1.45, 2.74, 1.82, 1, .04, mat=cl, stack=.24, sheer=0)
        s.curtains('x', *d['bay'], .22, 1, .04, mat=cl, stack=.26)
        if left:
            s.curtains('x', *d['door'], 2.87, 1, .02, mat=cl, stack=.42, sheer=.46)
        elif not s.cut:
            s.curtains('x', *d['window'], 2.87, 1, .04, mat=cl, stack=.30)

        # ---- living
        mid = (t + kw) / 2
        s.skin('y', 5.49, 7.88, t, 1, th['accent'], .09, CEIL)
        sx = t + .52
        put(th['sofa'], sx, 6.44, 0, (1, 0))
        rug = (mid + .05, 6.26)
        put(th['rug'], *rug, .004, (0, -1), .94)
        put(th['table'], *rug, .012, (0, -1) if th['table'] == 'coffee' else (1, 0), .86)
        if th['love']:
            put(th['love'], mid + .12, 7.40, 0, (0, -1))
        else:
            put(th['arm'], mid - .35, 7.32, 0, (.25, -1))
            put(th['arm'], mid + .75, 7.32, 0, (-.25, -1))
        put('arecabig', t + .42, 7.50, .30, (1, 0), .70)
        put('planterA', t + .42, 7.50, 0, (1, 0), .80)
        put('sidetable', t + .40, 4.98, 0, (1, 0), .95) if front else put('floorlamp', t + .42, 4.95, 0, (1, 0))
        put('tlamp', t + .40, 4.98, .455, (1, 0)) if front else None
        put('floorlampB', mid + 1.22 if left else mid + 1.3, 7.62, 0, (0, -1)) if th['love'] else None
        for n, (dv, tilt) in zip(('pilD', 'pilC', 'pilB'), ((-.78, 8), (-.50, -12), (.80, 14))):
            put(n, sx + .02, 6.44 + dv, .44, (1, 0), .95, tilt)
        if th['love']:
            put('pilE', mid + .12 - .50, 7.42, .44, (0, -1), .95, 10)
            put('pilA', mid + .12 + .42, 7.38, .44, (0, -1), .9, -8)
        if not s.cut:
            put(th['art'][0], t + .012, 6.02, 1.22, (1, 0), .92)
            put(th['art'][0] if th['art'][0] == 'artC' else 'artB', t + .012, 6.98, 1.22, (1, 0), .92)
            put(th['art'][2], mid - .28, 7.875, 1.32, (0, -1), .80)
            put('artE', mid + .52, 7.875, 1.42, (0, -1), 1.05)
            put('fan', mid + .05, 6.05, CEIL, (0, -1))
        # things on the coffee table
        ztop = .425 * .86 if th['table'] == 'coffee' else .46 * .86
        z = s.book(rug[0] - .16, rug[1] + .10, ztop + .012, 2)
        put('candle', rug[0] - .16, rug[1] + .10, z, (0, -1), .8)
        put('bowl', rug[0] + .18, rug[1] - .08, ztop + .012, (0, -1), .85)
        s.ceiling(sw, 2.87, kw, 7.88, .42, True, [(sw + .22, 5.0), (kw - .22, 3.4), (kw - .22, 5.0), (kw - .22, 7.0), (mid - .3, 7.66), (mid + 1.0, 7.66), (sw + .22, 3.2)])
        for q in ((t + .28, 6.0), (t + .28, 7.0), (t + .9, 4.4), (i + .7, 4.5)):
            s.spot(*q)
        for u in (kw + .8, kw + 2.2):
            s.spot(u, 7.15)
        # entrance: shoe cabinet and mirror
        eu = c - 1.55
        k.box(eu - .55, 7.55, .10, eu + .55, 7.88, .86, th['kitchen'][1] if th['kitchen'][1] != 'cream' else 'oakwood', .003)
        s.shutters(eu - .55, eu + .55, .12, .84, 7.55, 'white', 3, 'brass', 'x', -1)
        k.box(eu - .57, 7.53, .86, eu + .57, 7.88, .885, 'walnut', .003)
        put('vaseA', eu - .32, 7.70, .885, (0, -1), .9)
        put('jarB', eu + .35, 7.70, .885, (0, -1), .8)
        if not s.cut:
            put('mirrorA', eu, 7.874, 1.18, (0, -1), 1.1)
        s.switch(c - .75, 7.88, (0, -1))
        s.switch(kw, 6.18, (-1, 0))

        # ---- dining: long side along v
        du, dv = (sw + kw) / 2 + (.10 if left else .05), 4.36
        put(th['dining'], du, dv, 0, (1, 0))
        ht = .78 if th['dining'] == 'dtable' else .76
        for e in (-1, 1):
            for j in (-.52, 0, .52):
                put(th['chair'], du + e * (.60 if th['chair'] == 'dchair' else .62), dv + j, 0, (-e, 0), .92, s.rng.normal(0, 3))
        put('vaseB', du, dv + .05, ht, (0, -1), .9)
        put('bowl', du, dv - .42, ht, (0, -1), 1.0)
        for e in (-1, 1):
            for j in (-.52, 0, .52):
                k.lathe([(0, .0), (.075, .0), (.125, .012), (.130, .017), (.122, .016), (.075, .006), (0, .006)], 'ceramic', (du + e * .28, dv + j, ht + .001), 40)
                k.lathe([(0, 0), (.026, 0), (.033, .10), (.031, .10), (.025, .004), (0, .004)], 'glass', (du + e * .20, dv + j + .19, ht + .001), 24)
        if not s.cut:
            for j in (-.42, .42):
                put('pendant', du, dv + j, CEIL - .005, (0, -1), .95)
                s.light('bulb', du, dv + j, CEIL - .66, .05, (1., .72, .42), 1.)
            put('artD' if th['art'][1] == 'artD' else th['art'][1], kw - .002, 4.05, 1.18, (-1, 0), .95)

        # ---- kitchen
        lower, upper = th['kitchen']
        cu = c  # core wall
        run = (2.87, 5.42)
        # leg on the core wall
        k.box(cu - .54, run[0], .10, cu, run[1], .82, 'white')
        k.box(cu - .50, run[0], 0, cu, run[1], .10, 'black')
        s.shutters(run[0] + (.62 if left else .02), run[1], .11, .81, cu - .54, lower, 4 if left else 5, 'brass', 'y', -1, 1)
        k.box(cu - .60, run[0], .82, cu, run[1], .86, 'granite', .004)
        s.skin('y', run[0], run[1], cu, -1, 'subway', .86, 1.46)
        if left:  # leg under the window
            k.box(kw + T + .02, 2.87, .10, cu - .5, 3.41, .82, 'white')
            k.box(kw + T + .02, 2.87, 0, cu - .5, 3.37, .10, 'black')
            s.shutters(kw + T + .02, cu - .56, .11, .81, 3.41, lower, 5, 'brass', 'x', 1, 1)
            k.box(kw + T - .002, 2.87, .82, cu - .55, 3.47, .86, 'granite', .004)
            s.skin('x', kw + T, cu, 2.87, 1, 'subway', .86, 1.46, [(d['window'][0], d['window'][1], 1.10, 1.6)])
            k.box(cu - .558, 3.40, .11, cu - .50, run[0] + .618, .81, lower, .002)  # corner post
            k.box(kw + T - .002, 2.87, .10, kw + T + .019, 3.425, .82, lower, .001)  # filler at the wall
            k.box(kw + T - .002, 2.87, 0, kw + T + .021, 3.37, .10, 'black')
            # a board against the wall, a bowl of fruit and a vase
            s.at(rot_z(0, (kw + T + .36, 2.972, .862)) @ rot_x(9))
            k.box(-.15, -.022, 0, .15, 0, .40, 'oakwood', .006)
            s.at()
            bu = kw + T + .52
            k.lathe([(0, 0), (.060, 0), (.066, .012), (.128, .062), (.142, .092), (.134, .092), (.120, .066), (.055, .020), (0, .018)], 'ceramic', (bu, 3.20, .86), 40)
            for du_, dv_, dz, r, m in ((-.045, .030, .066, .040, 'orange'), (.045, .035, .066, .038, 'lime'), (.0, -.045, .066, .042, 'yellow'), (.062, -.035, .072, .036, 'orange'), (-.058, -.040, .072, .035, 'lime'), (.004, .006, .112, .040, 'orange')):
                k.ellipsoid((bu + du_, 3.20 + dv_, .86 + dz), (r, r, r * .94), m, 24)
            sink, sf = ((d['window'][0] + d['window'][1]) / 2, 3.14), (0, 1)
        else:
            sink, sf = (cu - .28, 3.42), (-1, 0)
        s.at(s._turn(*sink, sf))
        for r in ((-.36, -.19, -.335, .19), (.335, -.19, .36, .19), (-.36, -.19, .36, -.165), (-.36, .165, .36, .19)):
            k.box(r[0], r[1], .856, r[2], r[3], .866, 'steel', .002)
        k.box(-.335, -.165, .859, .335, .165, .8605, 'black')
        k.box(-.325, -.155, .8606, .325, .155, .8612, 'steel')
        k.tube([(0, .20, .86), (0, .20, 1.12), (0, .17, 1.19), (0, .09, 1.22), (0, .02, 1.19), (0, .0, 1.12)], .012, 'chrome')
        k.tube([(.0, .20, .95), (.07, .20, .985)], .008, 'chrome')
        s.at()
        # hob and chimney
        hv = 4.55
        k.box(cu - .53, hv - .36, .86, cu - .08, hv + .36, .872, 'blackglass', .004)
        for e, r in ((-.20, .075), (.20, .075), (0, .05)):
            q = (cu - .30 if e else cu - .20, hv + e, .872)
            k.lathe([(0, 0), (r * .62, 0), (r * .66, .012), (r * .40, .020), (0, .020)], 'brass', q, 28)
            for a in range(4):
                a_ = a * math.pi / 2 + .785
                k.tube([(q[0] + math.cos(a_) * r * .7, q[1] + math.sin(a_) * r * .7, .874), (q[0] + math.cos(a_) * r * 1.35, q[1] + math.sin(a_) * r * 1.35, .905), (q[0] + math.cos(a_) * r * .4, q[1] + math.sin(a_) * r * .4, .905)], .005, 'black', 8)
        put('pan', cu - .30, hv - .20, .908, (-1, 0), .9)
        if not s.cut:
            k.box(cu - .30, hv - .15, 1.74, cu, hv + .15, CEIL, 'brushed', .004)
            k.box(cu - .46, hv - .40, 1.62, cu, hv + .40, 1.70, 'blackglass', .006)
            k.box(cu - .40, hv - .30, 1.70, cu, hv + .30, 1.745, 'brushed', .004)
            k.box(cu - .30, hv - .20, 1.612, cu - .24, hv + .20, 1.619, 'down')
            for a0, a1 in ((run[0], hv - .42), (hv + .42, run[1])):
                k.box(cu - .33, a0, 1.46, cu, a1, 2.20, 'white', .002)
                s.shutters(a0, a1, 1.462, 2.198, cu - .33, upper, max(1, round((a1 - a0) / .45)), 'brass', 'y', -1)
                k.box(cu - .30, a0 + .05, 1.448, cu - .27, a1 - .05, 1.458, 'cove')
            s.skin('y', hv - .42, hv + .42, cu, -1, 'subway', 1.46, 2.25)
            for q in ((kw + 1.0, 4.2), (kw + 1.9, 4.2), (kw + 1.0, 5.4), (kw + 1.9, 5.4)):
                s.spot(*q)
        s.fridge(cu - .36, 5.79, (-1, 0))
        put('jar', cu - .16, 3.60, .86, (-1, 0))
        put('jarB', cu - .16, 3.82, .86, (-1, 0), .8)
        put('herbs', cu - .20, 5.18, .93, (-1, 0), .75)
        k.lathe([(0, 0), (.055, 0), (.075, .10), (.068, .10), (.05, .01), (0, .01)], 'clay', (cu - .20, 5.18, .86), 28)
        # chopping board and spice jars
        for j in range(4):
            k.lathe([(0, 0), (.028, 0), (.030, .006), (.030, .085), (.024, .092), (0, .092)], 'glass', (cu - .10, 3.98 + j * .075, .86), 20)
            k.lathe([(0, 0), (.025, 0), (.026, .055), (0, .055)], ('ochrecloth', 'red', 'greencloth', 'yellow')[j], (cu - .10, 3.98 + j * .075, .864), 18)
            k.lathe([(0, .092), (.027, .092), (.027, .112), (0, .112)], 'teak', (cu - .10, 3.98 + j * .075, .86), 20)

        # ---- bedroom 1: head under the end window
        bk, bv = .93, 3.91
        bed = (T + .045 + 1.115 * bk, bv, 0, (1, 0), bk)
        put(th['bed1'], *bed)
        put('throw_' + th['bed1'], *bed)
        for e, n in ((-.36, 'pilB'), (.36, 'pilC')):
            put(n, T + .62, bv + e, BED_TOP[th['bed1']] * bk, (1, 0), .92, e * 14, 24)
        for e in (-1, 1):
            put(th['night'], T + .27, bv + e * 1.10, 0, (1, 0), .82)
            put('tlampB', T + .25, bv + e * 1.10, .61 * .82 if th['night'] == 'nightA' else .58 * .82, (1, 0), 1.0)
        put('rugBed', T + 2.02, bv, .003, (1, 0), .82)
        s.wardrobe(2.42, 4.30, b, -1, 2.15, .50, 'oakwood')
        put('armB' if th['arm'] == 'arm' else 'arm', .86, 2.40, 0, (.55, 1), .86)
        if not s.cut:
            put('fan', 1.65, 3.7, CEIL, (1, 0))
            s.ac(1.35, 5.49, (0, -1), 2.30)
            put('artE', 1.35, 5.485, 1.35, (0, -1), 1.1)
            for q in ((.6, 2.3), (2.4, 2.1), (.6, 5.1), (2.6, 4.9)):
                s.spot(*q)
        s.switch(b, 4.38, (-1, 0))

        # ---- bedroom 2: head on the wall to the living room
        hu, hv2 = sw - T, 1.36
        bed = (hu - .045 - 1.10 * .90, hv2, 0, (-1, 0), .90)
        put(th['bed2'], *bed)
        put('throw_' + th['bed2'], *bed)
        for e, n in ((-.34, 'pilC'), (.34, 'pilD')):
            put(n, hu - .60, hv2 + e, BED_TOP[th['bed2']] * .90, (-1, 0), .90, e * 14, 24)
        put(th['night'], hu - .27, hv2 + 1.02, 0, (-1, 0), .80)
        put('tlamp', hu - .25, hv2 + 1.02, .61 * .8 if th['night'] == 'nightA' else .58 * .8, (-1, 0), .9)
        put('rugBed', hu - 1.75, hv2, .003, (1, 0), .80)
        s.wardrobe_x(b + 1.22, hu - .02, 3.34, -1, 2.15, .50)
        if not s.cut:
            put('fan', (i + hu) / 2, 1.75, CEIL, (1, 0))
            put('artD' if th['art'][1] != 'artD' else 'artF', hu + .002, hv2, 1.42, (-1, 0), .95)
            for q in ((i + .5, .7), (hu - .6, .6), (i + .5, 2.6), (hu - .8, 2.4)):
                s.spot(*q)

        # ---- attached toilet
        for a in (('y', 5.64, 7.15, T, 1, 'whitetile', ()), ('y', 5.64, 7.15, b, -1, 'greentile', ()), ('x', T, b, 5.64, 1, 'whitetile', ((2.28, 3.01, 0, 2.05),)), ('x', T, b, 7.15, -1, 'whitetile', ((1.05, 1.67, 1.72, 2.34),))):
            s.skin(a[0], a[1], a[2], a[3], a[4], a[5], -.012, CEIL, a[6])
        s.wc(T + .012, 6.60, (1, 0))
        s.basin(b - .52, 7.13, (0, -1), .60)
        s.shower(1.36, 5.652, (0, 1))
        k.box(.92, 5.65, -.012, .932, 6.72, min(1.95, H - .02), 'glass')
        k.box(1.80, 5.65, -.012, 1.812, 6.72, min(1.95, H - .02), 'glass')
        s.spot(1.0, 6.4)
        s.spot(2.4, 6.4)
        # ---- common toilet
        for a in (('y', 5.64, 7.88, i, 1, 'whitetile', ()), ('y', 5.64, 7.88, t - T, -1, 'whitetile', ()), ('x', i, t - T, 5.64, 1, 'whitetile', ((b + .41, b + 1.16, 0, 2.05),)), ('x', i, t - T, 7.88, -1, 'greentile', ())):
            s.skin(a[0], a[1], a[2], a[3], a[4], a[5], -.012, CEIL, a[6])
        s.wc(b + .45, 7.866, (0, -1))
        s.basin(b + 1.12, 7.866, (0, -1), .50)
        s.shower(t - T - .012, 6.55, (-1, 0))
        s.spot(b + .8, 6.9)

        # ---- corner balcony and sit-out
        if not stair:
            far = c - .95 if front else c - 1.25
            for q, f in ((far - 1.62, (.45, -1)), (far, (-.45, -1))):
                put('cane', q, 1.95, 0, f, 1.0)
            put('sidetable', far - .81, 2.08, 0, (0, -1), .85)
            put('bowl', far - .81, 2.08, .41, (0, -1), .62)
        put('cane', 2.45, .86, 0, (-.7, -1), .95)
        s.base = np.eye(4)
        s.at()

    def wardrobe_x(s, a0, a1, wall, inward, h=2.15, depth=.50, mat='oakwood'):
        """the same cupboard on a wall that runs along u"""
        keep = s.base
        m = np.eye(4)
        m[:2, :2] = [[0, 1], [1, 0]]
        s.base = keep @ m
        s.at()
        s.wardrobe(a0, a1, wall, inward, h, depth, mat, True)
        s.base = keep
        s.at()

    # ---------------------------------------------------------------- lobby, stairs and lift
    def core(s):
        s.base = np.eye(4)
        s.at()
        k, H, W = s.k, s.H, s.W
        x0, x1 = 12.17, 16.24
        for a in ((x0, 5.75, x1, 10.15), (15.03, 1.62, x1, 5.75), (15.40, 10.15, x1, 14.70)):
            k.slab(*a, -.15, 0, 'lobbytile')
            if not s.cut:
                k.slab(*a, CEIL, CEIL + .10, 'ceiling')
        W('x', x0, 15.40, 13.29, 13.44)
        # lift shaft
        W('x', x0, 15.40, 10.15, 10.33, [(13.32, 14.42, 0, 2.15)])
        W('y', 10.33, 13.29, 15.25, 15.40)
        W('y', 10.33, 13.29, x0, 12.5)
        if s.cut:
            k.box(12.55, 10.40, 0, 15.20, 13.24, .02, 'black')
            k.box(12.62, 10.46, .02, 15.14, 13.10, .06, 'steel', .004)
            for a in ((12.62, 10.46, 12.66, 13.10), (15.10, 10.46, 15.14, 13.10), (12.62, 13.06, 15.14, 13.10)):
                k.box(a[0], a[1], .06, a[2], a[3], min(2.1, H - .02), 'brushed')
        # lift doors in a marble surround
        s.skin('x', 12.72, 15.02, 10.15, -1, 'marble', 0, 2.62, [(13.32, 14.42, 0, 2.15)], .022)
        for a0, a1 in ((13.32, 13.868), (13.872, 14.42)):
            k.box(a0, 10.19, 0, a1, 10.215, min(2.15, H - .01), 'brushed', .002)
        for a in ((13.27, 10.118, 0, 13.325, 10.20, 2.20), (14.415, 10.118, 0, 14.47, 10.20, 2.20), (13.27, 10.118, 2.145, 14.47, 10.20, 2.20)):
            k.box(*a[:5], min(a[5], H - .01), 'steel', .003)
        k.box(13.30, 10.135, -.03, 14.44, 10.42, .003, 'steel', .001)
        if not s.cut:
            # lower ceiling where the ledges of the balconies run into the tower
            for a in ((15.40, 13.20, x1, 14.70), (15.03, 1.62, x1, 2.72), (x0, 1.62, 12.78, 2.72)):
                k.slab(*a, 2.37, CEIL + .01, 'ceiling')
            k.box(14.62, 10.108, 1.02, 14.74, 10.130, 1.30, 'steel', .004)
            for z in (1.12, 1.20):
                k.box(14.665, 10.103, z - .014, 14.695, 10.109, z + .014, 'sign', .003)
            k.box(13.62, 10.112, 2.28, 14.12, 10.130, 2.40, 'blackglass', .004)
        for i, (x, y, f) in enumerate(((x0, 6.72, 1), (x0, DEPTH - 6.72, 1), (x1, 6.72, -1), (x1, DEPTH - 6.72, -1))):
            a, b = sorted((x, x + f * .012))
            if not s.cut:
                k.box(a, y - .10, 1.50, b, y + .10, 1.62, 'brass', .002)
                k.box(*sorted((x, x + f * .02))[:1], y - .035, 1.32, sorted((x, x + f * .02))[1], y + .035, 1.43, 'plastic', .004)
        # coir mats in front of the four doors
        for x, f in ((x0, 1), (x1, -1)):
            for y in (7.40, DEPTH - 7.40):
                k.box(*sorted((x + f * .10, x + f * .52))[:1], y - .36, 0, sorted((x + f * .10, x + f * .52))[1], y + .36, .014, 'coir', .004)
        # ceiling light panels
        if not s.cut:
            for q in ((13.2, 7.0), (13.2, 8.9), (15.0, 7.0), (15.0, 8.9), (15.62, 4.6), (15.62, 3.0), (15.82, 11.6), (15.82, 13.8)):
                s.spot(*q)
            for a in ((12.72, 6.6, 15.7, 6.66), (12.72, 9.28, 15.7, 9.34)):
                k.box(a[0], a[1], CEIL - .012, a[2], a[3], CEIL - .004, 'cove')
        # main stair: up from the lobby on the right, back on the left
        tread, rise = .28, 3.05 / 20
        def flight(xa, xb, y, z, step, n):
            for i in range(n):
                y0 = y + step * tread * i
                y1 = y0 + step * (tread + .02)
                top = z + rise * (i + 1)
                a, b = sorted((y0, y1))
                if s.cut and top > H + .6:
                    continue
                k.box(xa, a, top - rise - .09, xb, b, top - .03, 'wall')
                k.box(xa, a, top - .03, xb, b, top, 'step', .004)
        flight(13.94, 15.03, 5.72, 0, -1, 9)
        landing = 9 * rise + rise
        k.box(12.5, 1.62, landing - .15, 15.03, 3.20, landing - .03, 'wall')
        k.box(12.5, 1.62, landing - .03, 15.03, 3.20, landing, 'step')
        if not s.cut:
            flight(12.5, 13.64, 3.20, landing, 1, 10)
        # the flight that arrives from below
        flight(12.5, 13.64, 3.20, landing - 3.05, 1, 9)
        rail = [(13.86, 5.70, .98), (13.86, 3.24, landing + .84)]
        k.tube(rail, .024, 'teak', 16)
        for j in range(10):
            f = (j + .5) / 10
            y, z = rail[0][1] + (rail[1][1] - rail[0][1]) * f, rail[0][2] + (rail[1][2] - rail[0][2]) * f
            k.tube([(13.86, y, z - .95), (13.86, y, z)], .008, 'black', 8)
        W('y', 1.60, 5.75, 12.17, 12.5)
        # second stair at the back on the right, with its landing
        k.slab(16.39, 13.29, 20.36, 15.70, -.15, -.002, 'lobbytile') if s.cut else None
        def flight2(ya, yb, x, z, step, n):
            for i in range(n):
                xa, xb = sorted((x + step * tread * i, x + step * tread * i + step * (tread + .02)))
                top = z + rise * (i + 1)
                if s.cut and top > H + .6:
                    continue
                k.box(xa, ya, top - rise - .09, xb, yb, top - .03, 'wall')
                k.box(xa, ya, top - .03, xb, yb, top, 'step', .004)
        flight2(13.36, 14.42, 16.75, 0, 1, 9)
        k.box(19.27, 13.36, landing - .15, 20.30, 15.62, landing, 'step')
        flight2(14.58, 15.62, 19.27, landing - 3.05 + 0, -1, 9)
        # what stands in the lobby
        s.put('planterC', 12.55, 9.78, 0, (0, -1), 1.0)
        s.put('snake', 12.55, 9.78, .36, (0, -1), 1.0)

    def finish(s, name, mats):
        return s.k.mesh(name, mats)


def typical(H=CEIL, seed=2, flats=ORDER, shift=0, sill_end=1.0):
    """shift gives the flats each other's furniture, so that two storeys do not look the same"""
    f = Floor(H, seed, shift, sill_end)
    for n in flats:
        f.flat(n[0], n[1] == 'B')
    f.core()
    return f
