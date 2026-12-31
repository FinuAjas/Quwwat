"""The amphitheatre in detail: the white stage floor of the plan with its inlay, handrails, step lights and seat pads, and everything a wedding
brings along: sofa, carpets, brass lamps, lanterns, umbrellas, cake, sound, cameras.

Own frame: origin in the middle of the stage's straight side, x along that side to the north-east, y towards the guests, z above the pad
(4.8 m). `build()` gives {'still': parts}, `flowers()` the single blossoms (see decor_src.py), SEATS where somebody can sit."""
from shapes import *
import shapes

S = .25                                         # top of the stage
R0, TIERS, DEPTH, RISE = 4.2, 5, 1., .5         # radius of the first step, their number, depth and height (src/model/layout.js)
ARC, WALK = (0, 166), 9.2
AISLES = {45: .80, 90: 1.06, 135: .80}          # where the steps are, and how far from their middle the first seat is
POSTS, BEAM = (-3.5, -1.75, 0, 1.75, 3.5), 3.55  # the timber frame behind the couple, at y = .3; underside of its top beam
IVORY, CREAM, CRIMSON, WINE, ROSE, LEAF, DARK, WHITE, WOOD, RED, TEAL, ORANGE, PINK, GREEN, PURPLE = map(rgb, ('#efe4cf', '#f6efe2', '#a8142a', '#6d0f1d', '#d98a92', '#3f7a35', '#1b1d20', '#f3f1ec', '#7a3b22', '#c21f2b', '#1c8c8c', '#ec7a1c', '#d8377f', '#2f8f4a', '#6b3fa0'))
GOLD, BRASS, STEEL, MARBLE, WARM = (.80, .53, .19), (.74, .47, .15), (.46, .47, .48), (.74, .71, .65), (1.0, .60, .22)

polar = lambda a, r, z=0.: V3(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), z)
def ring(r0, r1, a0, a1, z, n=48, c=GOLD, kind='floor', m=2):
    """A flat strip along an arc, seen from above."""
    a = np.radians(np.linspace(a0, a1, fine(n, 4))); r = np.linspace(r0, r1, m); A, Q = np.meshgrid(a, r, indexing='ij'); return sheet(np.stack([Q * np.cos(A), Q * np.sin(A), np.full(A.shape, z)], -1)[:, ::-1], c, kind, False)
def printed(P, place, cloth=False):
    """A grid of points with a part of the print sheet on it: place = (u0, v0, u1, v1) from the first to the last corner."""
    P = np.asarray(P, float); a, b = P.shape[:2]; u, v = np.meshgrid(np.linspace(place[0], place[2], a), np.linspace(place[1], place[3], b), indexing='ij'); i = np.arange((a - 1) * b).reshape(a - 1, b)[:, :-1].ravel()
    return Part(P.reshape(-1, 3), np.c_[i, i + b, i + b + 1, i + 1], c=(1, 1, 1), kind='print', crease=180, cloth=cloth, uv=np.stack([u, v], -1).reshape(-1, 2))
def folded(r, z0, z1, x=0, y=0, n=72, folds=14, deep=.05, c=IVORY, flare=.06, seed=0):
    """Cloth hanging in folds round something round."""
    a = np.linspace(0, 2 * np.pi, fine(n, 12), endpoint=False); v = np.linspace(0, 1, fine(8)); A, V = np.meshgrid(a, v, indexing='ij'); q = r + V ** .7 * (flare + deep * np.sin(A * folds + seed + 1.2 * np.sin(A * 3 + seed))); P = np.stack([x + q * np.cos(A), y + q * np.sin(A), z1 + (z0 - z1) * V], -1); return sheet(P, c, 'cloth', wrap=True)


# ---------------------------------------------------------------- what the place itself has
def floor():
    a = np.radians(np.linspace(1.5, 178.5, fine(72, 14))); out = [plate(np.c_[4.14 * np.cos(a), np.maximum(4.14 * np.sin(a), .06)], (), .024, .006, 1, MARBLE, 'floor').move(0, 0, S)]; z = S + .0128
    out += [ring(3.90, 3.94, 3, 177, z, 72), only(1, lambda: [ring(3.70, 3.715, 3.5, 176.5, z, 72), ring(2.32, 2.36, 6, 174, z, 60), ring(2.24, 2.25, 6, 174, z, 60), [ring(2.36, 3.70, b - .16, b + .16, z, 2, GOLD, 'floor', 2) for b in np.arange(11.25, 180, 11.25) if abs(b - 90) > 14], [Part([polar(b, 3.80, z), polar(b + 2.6, 3.84, z), polar(b, 3.885, z), polar(b - 2.6, 3.84, z)], [(0, 1, 2, 3)][:1], c=GOLD, kind='floor') for b in np.arange(5.6, 178, 5.625)]])]
    return out


def top(r): return RISE * (int((r - R0) // DEPTH) + 1)


def rails():
    """A handrail beside the two outer aisles."""
    out = []
    for a, s in ((45, 1), (135, -1)):
        u, v = polar(a, 1), polar(a + 90 * s, 1); at = lambda r, z, off=.56: u * r + v * -off + [0, 0, z]
        P = bend([at(4.10, S + .02), at(4.10, S + .92), at(4.32, .5 + .93), at(8.36, 2.5 + .93), at(8.75, 2.5 + .93), at(8.75, 2.52)], .13, 6); out.append(tube(P, .0215, 12, c=BRASS, kind='brass')); out.append(tube([at(4.10, S + .48), at(4.34, .5 + .49), at(8.36, 2.5 + .49), at(8.75, 2.5 + .49)], .010, 8, c=BRASS, kind='brass'))
        for i in range(TIERS): r = R0 + i * DEPTH + .16; z = RISE * (i + 1); out += [tube([at(r, z), at(r, z + .93 - .02)], .0165, 12, c=BRASS, kind='brass'), only(1, lambda: lathe([(.045, 0), (.044, .008), (.022, .014), (.019, .03)], 16, BRASS, 'brass').move(*at(r, z)))]
        out.append(only(1, lambda: [lathe([(.045, 0), (.044, .008), (.022, .014), (.019, .03)], 16, BRASS, 'brass').move(*p) for p in (at(4.10, S + .012), at(8.75, 2.5))]))
    return out


def lamps_in_steps():
    """Small lights in the front of every step."""
    out = []
    for i in range(TIERS):
        r = R0 + i * DEPTH; n = int(math.radians(ARC[1] - 8) * r / 1.25)
        for k in range(n):
            a = 4 + (ARC[1] - 8) * (k + .5) / n
            if min(abs(a - b) for b in AISLES) * math.radians(1) * r < .62: continue
            z = RISE * (i + 1) - .19; q = [only(1, lambda: plate(rrect(.125, .052, .012), (), .010, .002, 1, BRASS, 'brass')), rbox(.10, .030, .004, .001, 0, WARM, 'glow').move(0, 0, .0055)]; out += each(q, lambda p: p.turn(90, 'X').turn(a + 90 - 180 + 180).at(Matrix.Translation(tuple(polar(a, r - .003, z)))))
    return out


def seats():
    """(angle, step) of every seat pad, clear of the aisles."""
    out = []
    for i in range(1, TIERS):
        r = R0 + i * DEPTH; w = math.degrees(.655 / r); edges = [ARC[0] + 6, *AISLES, ARC[1] - 1.2]
        for a, b in zip(edges, edges[1:]):
            lo, hi = a + (math.degrees(AISLES[a] / r) if a in AISLES else w / 2), b - (math.degrees(AISLES[b] / r) if b in AISLES else w / 2); n = int((hi - lo) / w) + 1
            if hi >= lo: out += [(float(x), i) for x in (np.linspace(lo, hi, n) if n > 1 else [(lo + hi) / 2]) if (i > 1 or x < 154) and (i != 2 or x > 10)]   # a loudspeaker stands at the end of the first row, the welcome board at that of the second
    return out


SEATS = seats()
TOP, PAD = .021, .020                            # how high one stands on the carpet over the stage, how high one sits on a soft cushion over the stone
def pads():
    R = np.random.default_rng(8); out = []
    for k, (a, i) in enumerate(SEATS):
        q = rbox(.42, .42, .045, .02, 1, (IVORY, CRIMSON)[(k + i) % 2], 'cloth') if shapes.LEVEL else sheet(np.array([[(-.21, .21, .02), (.21, .21, .02)], [(-.21, -.21, .02), (.21, -.21, .02)]]), (IVORY, CRIMSON)[(k + i) % 2], 'cloth', False); q.cloth = False
        out.append(q.turn(a + 90 + R.uniform(-4, 4)).move(*polar(a, R0 + i * DEPTH + .36, RISE * (i + 1) + .022)))
    return out


def frame():
    """Carved feet, heads and brackets on the posts of the timber frame, and gilded lines."""
    out = []; y = .30
    for x in POSTS:
        out += [rbox(.33, .33, .16, .015, 1, WOOD, 'wood').move(x, y, S + .08), only(1, lambda: [rbox(.30, .30, .035, .012, 1, GOLD, 'brass').move(x, y, S + .178), rbox(.31, .31, .07, .015, 1, WOOD, 'wood').move(x, y, 2.72), rbox(.285, .285, .025, .008, 1, GOLD, 'brass').move(x, y, 2.672), rbox(.285, .285, .025, .008, 1, GOLD, 'brass').move(x, y, 2.768)])]
        for s in (-1, 1):
            if abs(x + s) > 3.6: continue
            o = np.r_[[(0, 0), (.50, 0), (.50, -.05)], bend([(.50, -.05), (.36, -.07), (.30, -.20), (.16, -.24), (.12, -.42), (0, -.50)], .08, 4)[1:]]; h = [circle(.052, 16, .13, -.125), circle(.030, 14, .285, -.075), circle(.026, 14, .065, -.29)]
            out.append(plate(o[::-1], h, .05, .007, 1, WOOD, 'wood').turn(90, 'X').scale(s, 1, 1).move(x + s * .12, y, 2.83))
    out += [tube([(-3.95, y + s * .172, z), (3.95, y + s * .172, z)], .011, 6, c=GOLD, kind='brass') for s in (-1, 1) for z in (3.585, 3.755) if shapes.LEVEL]
    for s in (-1, 1): out.append(only(1, lambda: [lathe([(0, 0), (.05, .01), (.055, .04), (.03, .07), (.045, .10), (.03, .14), (0, .16)], 14, GOLD, 'brass').turn(90 * s, 'Y').move(s * 3.80, y, 3.67)]))
    return out


# ---------------------------------------------------------------- the couple's place
def dais(): return [rbox(3.1, 1.10, .12, .012, 1, IVORY, 'cloth').move(0, .90, S + .06), [rbox(3.13, .02, .025, .006, 1, GOLD, 'brass').move(0, .90 + s * .555, S + .108) for s in (-1, 1)], only(1, lambda: sheet(np.stack([np.repeat(np.linspace(-1.55, 1.55, 140)[:, None], 3, 1), np.stack([1.462 + .010 * np.sin(np.linspace(0, 1, 140) * 260) * k for k in (0, 1, 1.6)], 1), np.repeat(np.array([[S + .105, S + .06, S + .013]]), 140, 0)], -1)[::-1], CREAM, 'cloth')), [printed(np.array([[(x + dx, y, S + .1225) for y in (.415, 1.385)] for dx in (-.485, .485)]), SHEET['damask']) for x in (-.97, 0, .97)]]


def sofa():
    """A carved and gilded bench for two, red velvet with buttons."""
    out = []; w, z0 = .84, 0.
    out += [rbox(2 * w, .60, .12, .03, 2, CRIMSON, 'silk').move(0, 0, .33), rbox(2 * w + .06, .64, .035, .012, 2, GOLD, 'brass').move(0, 0, .262)]
    out += [rbox(.80, .56, .135, .055, 3, CRIMSON, 'silk').move(s * .415, .02, .445) for s in (-1, 1)]
    a = np.linspace(-1, 1, fine(49, 9)); b = np.linspace(0, 1, fine(25, 5)); A, B = np.meshgrid(a, b, indexing='ij'); crest = .60 + .16 * np.cos(A * np.pi / 2) ** 2 + .05 * np.cos(A * np.pi * 3) * (1 - np.abs(A)); tuft = np.abs(np.sin((A * 5 + B * 3.5) * np.pi / 2) * np.sin((A * 5 - B * 3.5) * np.pi / 2)) ** .5; edge = np.minimum(1, 6 * np.minimum(np.minimum(1 - np.abs(A), 1 - B), B + .15))
    P = np.stack([A * w * .97, -.235 - .10 * B + (.052 * tuft + .02) * edge, .44 + B * crest], -1); back = slab(P[:, ::-1], .07, CRIMSON, 'silk', 60, (0, -1, -.1)); out.append(back)
    if shapes.LEVEL == 2:   # buttons
        for i in range(-5, 6):
            for j in range(0, 5):
                u, v = i / 5, (j * 2 + (i % 2)) / 7
                if abs(u) < .95 and .06 < v < .92 and (i + j) % 1 == 0: k = np.array([np.interp(u, a, np.arange(len(a))), np.interp(v, b, np.arange(len(b)))]).round().astype(int); out.append(ball(.011, 8, 5, GOLD, 'brass').move(*(P[k[0], k[1]] + [0, .004, 0])))
    e = P[:, -1] + [0, -.03, .012]; out.append(tube(np.r_[[(-w, -.24, .30)], [(-w * .985, -.30, .70)], e[2:-2], [(w * .985, -.30, .70)], [(w, -.24, .30)]], .026, 10, c=GOLD, kind='brass', flat=(1.25, .9)))
    c = P[len(a) // 2, -1] + [0, .005, .05]; petal_ = lambda t: ball(.030, 10, 7, GOLD, 'brass').scale(.55, .45, 1.6).move(0, 0, .052).turn(t, 'Y').move(*c); out += [only(1, lambda: [petal_(t) for t in (-100, -62, -30, 0, 30, 62, 100)] + [ball(.026, 12, 8, GOLD, 'brass').move(*c)])]
    for s in (-1, 1):
        out += [tube([(s * (w + .035), -.24, .655), (s * (w + .035), .235, .635)], .062, 16, c=CRIMSON, kind='silk'), rbox(.075, .50, .24, .02, 2, CRIMSON, 'silk').move(s * (w + .03), -.01, .47), only(1, lambda: [lathe([(.066, 0), (.072, .006), (.066, .016), (.03, .020), (.026, .032), (0, .036)], 20, GOLD, 'brass').turn(-90, 'X').move(s * (w + .035), .235, .635), tube(bend([(s * (w + .035), .245, .58), (s * (w + .06), .25, .50), (s * (w + .02), .25, .40), (s * (w + .045), .25, .28)], .05, 4), .017, 10, c=GOLD, kind='brass')])]
        out += [lathe([(.016, 0), (.026, .01), (.030, .03), (.016, .06), (.022, .11), (.036, .17), (.040, .21), (.030, .235), (.040, .25)], 16, GOLD, 'brass').move(s * x, y, 0) for x, y in ((w - .02, .25), (w - .02, -.24), (.30, .25), (.30, -.24))]
        out.append(rbox(.36, .11, .34, .055, 3, (CREAM, GOLD)[s > 0], 'silk').turn(-16, 'X').turn(s * -14).move(s * .60, -.10, .67))
    x = np.linspace(-1, 1, 41); o = np.r_[np.c_[x * w, .0 + 0 * x], np.c_[x[::-1] * w, -.055 - .030 * np.cos(x * np.pi * 5) - .03 * np.exp(-(x / .15) ** 2)]]; out.append(plate(o[::-1], (), .022, .005, 1, GOLD, 'brass').turn(90, 'X').move(0, .315, .275))
    return each(out, lambda p: p.move(0, .82, S + .12))


def carpets():
    """The couple's carpet, and the red runner over the steps of the middle aisle with its brass rods."""
    z = S + .0165; out = [printed(np.array([[(x, y, z) for y in np.linspace(1.50, 3.98, 6)] for x in np.linspace(-.90, .90, 4)]), SHEET['rug']), only(1, lambda: [tube([(-.90, y, S + .014), (.90, y, S + .014)], .005, 5, c=GOLD, kind='cloth') for y in (1.50, 3.98)])]
    out += [only(2, lambda: [tube([(x, y, S + .015), (x + .006 * math.sin(x * 77), y + s * .055, S + .0145)], .0028, 3, cap=False, c=CREAM, kind='cloth') for x in np.linspace(-.89, .89, 75) for y, s in ((1.50, -1), (3.98, 1))])]
    e = .012; L = [(4.00, S + .0165, 0)]   # (along, height, 1 / radius of the edge it follows)
    for i in range(TIERS):
        r = R0 + i * DEPTH; t = RISE * (i + 1); lo = t - RISE + (RISE / 2 if i else S); L += [(r - .04 - e, (S + .0165 if i == 0 else lo + e), 1 / r), (r - .04 - e, t + .045 + e, 1 / r), (r + .13 + e, t + .045 + e, 1 / r), (r + .13 + 2 * e, t + e, 1 / r)]
        if i < TIERS - 1: L += [(r + .5 - e, t + e, 0), (r + .5 - e, t + .25 + e, 0)]
    L.append((WALK + .55, RISE * TIERS + e, 0)); L = np.array(L); x = np.linspace(-.42, .42, 5); d = np.r_[0, np.cumsum(np.hypot(*np.diff(L[:, :2], axis=0).T))]; u0, v0, u1, v1 = SHEET['runner']; tile = .84
    for k in range(len(L) - 1):   # one piece per tread and riser, with sharp edges; the pattern repeats every .84 m
        cuts = np.unique(np.r_[d[k], np.arange(math.ceil(d[k] / tile), math.floor(d[k + 1] / tile) + 1) * tile, d[k + 1]]); cuts = cuts[(cuts >= d[k]) & (cuts <= d[k + 1])]
        for a, b in zip(cuts, cuts[1:]):
            if b - a < 1e-4: continue
            q = [L[k] + (L[k + 1] - L[k]) * (t - d[k]) / (d[k + 1] - d[k]) for t in (a, b)]; f = math.floor((a + b) / 2 / tile) * tile; P = np.array([[(s, p[0] - s * s / 2 * p[2], p[1]) for p in q] for s in x]); out.append(printed(P, (u0, v0 + (v1 - v0) * (a - f) / tile, u1, v0 + (v1 - v0) * (b - f) / tile)))
    for i in range(1, TIERS): r = R0 + i * DEPTH; t = RISE * (i + 1); out.append(only(1, lambda: [each([tube([(-.47, 0, 0), (.47, 0, 0)], .0075, 8, c=BRASS, kind='brass'), [ball(.014, 10, 7, BRASS, 'brass').move(s * .475, 0, 0) for s in (-1, 1)]], lambda p: p.move(0, y, h)) for y, h in ((r - .5 - .022, t - RISE + .022), (r - .04 - .034, t - RISE / 2 + .022))]))
    return out


def lamp(x, y, z=S + .0125, h=1.32, k=1.):
    """A standing oil lamp of brass with five burning wicks."""
    prof = [(.0, 0), (.165, 0), (.172, .010), (.165, .022), (.135, .030), (.128, .045), (.085, .062), (.052, .090), (.036, .125), (.050, .148), (.052, .160), (.034, .180), (.026, .230), (.022, .32), (.030, .345), (.040, .362), (.030, .380), (.021, .41), (.020, .55), (.030, .575), (.042, .595), (.030, .615), (.020, .645), (.019, .80), (.028, .825), (.036, .845), (.026, .865), (.022, .90), (.040, .935), (.095, .955), (.142, .975), (.152, .992), (.147, 1.000), (.120, .992), (.05, .984), (.028, 1.0), (.020, 1.04), (.028, 1.065), (.036, 1.09), (.026, 1.115), (.013, 1.135), (.018, 1.155), (.010, 1.18), (0, 1.215)]
    out = [lathe([(r, q * h / 1.215) for r, q in prof], 32, BRASS, 'brass', 50)]; zt = .992 * h / 1.215
    for i in range(5):
        a = i * 72 + 18; p = polar(a, .158, zt + .004); out += [only(1, lambda: ball(.022, 10, 6, BRASS, 'brass').scale(1.5, .9, .55).turn(a).move(*polar(a, .150, zt - .002))), lathe([(0, 0), (.0075, .008), (.0095, .018), (.006, .034), (.002, .050), (0, .058)], 8, WARM, 'glow', 180).move(*p), only(1, lambda: tube([polar(a, .12, zt + .001), p + [0, 0, .004]], .0035, 5, c=CREAM, kind='cloth'))]
    return each(out, lambda p: p.scale(k).move(x, y, z))


def urli(x, y, z=S + .0125, r=.34):
    """A wide brass bowl of water; the blossoms on it are among flowers()."""
    k = r / .34; out = [lathe([(0, .05), (.10, .05), (.13, .0), (.15, 0), (.145, .045), (.24, .075), (.315, .125), (.345, .172), (.372, .178), (.372, .188), (.335, .188), (.30, .150), (.20, .10), (0, .085)], 40, BRASS, 'brass', 50), ring(.0, .318, 0, 360, .160, 40, (.03, .05, .045), 'glass'), only(1, lambda: [tube(bend([(s * .345, -.07, .17), (s * .40, -.06, .20), (s * .40, .06, .20), (s * .345, .07, .17)], .04, 4), .010, 8, c=BRASS, kind='brass') for s in (-1, 1)])]
    return each(out, lambda p: p.scale(k).move(x, y, z))


def lantern(x, y, z, k=1., c=GOLD):
    """A lantern with amber glass and a candle."""
    n = 6; a = np.arange(n) * 60; out = [lathe([(.0, 0), (.088, 0), (.090, .008), (.078, .022), (.074, .030), (0, .030)], n, c, 'brass', 20), lathe([(.0, .222), (.076, .222), (.092, .232), (.088, .242), (.055, .270), (.046, .300), (.030, .325), (.012, .338), (.0, .342)], n, c, 'brass', 20), lathe([(.066, .030), (.066, .222)], n, (1.0, .52, .16), 'lantern', 20)]
    out += [only(1, lambda: [tube([polar(b, .070, .026), polar(b, .070, .228)], .0055, 5, c=c, kind='brass') for b in a] + [tube(np.array([polar(b, .024, 0)[[0, 2, 1]] + [0, 0, .362] for b in np.linspace(0, 330, 12)]), .004, 6, True, c=c, kind='brass'), [tube([polar(b, .068, h), polar(b + 60, .068, h)], .0032, 4, cap=False, c=c, kind='brass') for b in a for h in (.085, .165)]])]
    return each(out, lambda p: p.turn(15).scale(k).move(x, y, z))


def aisle():
    """Lanterns and pots of marigolds in turn, on both sides of the runner."""
    out = []
    for i in range(TIERS):
        for s in (-1, 1): x, y, z = s * .62, R0 + i * DEPTH + .29, RISE * (i + 1); out.append(lantern(x, y, z, 1.12) if (i + (s > 0)) % 2 else pot(x, y, z))
    return out


def pot(x, y, z, k=1., c=rgb('#b5603a')): return each([lathe([(0, 0), (.070, 0), (.076, .008), (.098, .130), (.110, .134), (.112, .160), (.100, .162), (.092, .146), (0, .140)], 24, c, 'matte')], lambda p: p.scale(k).move(x, y, z))


def umbrella(x, y, c, h=2.55, r=.62, z=S + .0125, seed=0):
    """A tall umbrella of coloured silk with golden fringe, as carried at festivals in Kerala."""
    n = 12; a = np.radians(np.linspace(0, 360, n * (4 if shapes.LEVEL == 2 else 2 if shapes.LEVEL else 1) + 1)); q = np.linspace(.03, 1, fine(9, 3)); A, Q = np.meshgrid(a, q, indexing='ij'); dip = np.abs(np.sin(A * n / 2)); R_ = r * Q * (1 - .045 * dip * Q); Z = .30 * (1 - Q ** 2.1) - .02 * dip * Q; P = np.stack([R_ * np.cos(A), R_ * np.sin(A), h + Z], -1); out = [sheet(P[:, ::-1], c, 'silk')]
    e = P[:, -1]; out += [sheet(np.stack([e, e + [0, 0, -.035], e * [1.0, 1.0, 1] + [0, 0, -.075]], 1), GOLD, 'silk')]; k = np.argmin(np.abs(q - .62)); m = P[:, [max(k - 1, 0), k]] + [0, 0, .003]; out.append(only(1, lambda: sheet(m[:, ::-1], GOLD, 'silk')))
    out += [tube([(0, 0, 0), (0, 0, h + .27)], .0165, 12, c=GOLD, kind='brass'), lathe([(.03, 0), (.045, .02), (.03, .05), (.018, .07), (.034, .10), (.018, .13), (.006, .17), (0, .19)], 14, GOLD, 'brass').move(0, 0, h + .27), lathe([(0, 0), (.17, 0), (.17, .012), (.12, .035), (.03, .05), (.022, .12)], 24, BRASS, 'brass')]
    out.append(only(1, lambda: [[tube([(0, 0, h - .10), polar(b, r * .52, h + .30 * (1 - .52 ** 2.1) - .01)], .004, 4, cap=False, c=GOLD, kind='brass') for b in np.arange(0, 360, 30)], [lathe([(.004, .0), (.011, -.012), (.012, -.05), (0, -.052)][::-1], 7, GOLD, 'silk').move(*(polar(b, r * 1.0, h - .075))) for b in np.arange(0, 360, 15)]]))
    return each(out, lambda p: p.turn(seed * 37).move(x, y, z))


# ---------------------------------------------------------------- what the party brings
def table(x, y, r=.46, h=.76): return [lathe([(0, h - .012), (r, h - .012), (r + .008, h - .004), (r, h), (0, h)], 40, CREAM, 'cloth').move(x, y, S + .0125), folded(r, S + .02, S + h + .008, x, y, 96, 16, .035, CREAM, .05), only(1, lambda: folded(r + .004, S + h - .18, S + h + .012, x, y, 96, 24, .010, ROSE, .03, 2))]


def cake(x, y):
    z = S + .0125 + .76; out = [lathe([(0, 0), (.20, 0), (.21, .006), (.20, .014), (0, .014)], 32, GOLD, 'brass')]; h0 = .014
    for r, h in ((.165, .115), (.120, .105), (.078, .095)):
        out.append(lathe([(r, h0), (r, h0 + h - .014), (r - .014, h0 + h), (0, h0 + h)], 36, WHITE, 'matte')); m = int(r * 2 * math.pi / .024); out.append(only(2, lambda: [ball(.0085, 7, 5, GOLD, 'brass').move(*polar(k * 360 / m, r + .003, h0 + .008)) for k in range(m)])); h0 += h
    return each(out, lambda p: p.move(x, y, z))


def gift(x, y, z, a, b, h, yaw, c, c2):
    q = [rbox(a, b, h, .004, 1, c, 'gloss').move(0, 0, h / 2), only(1, lambda: [rbox(a + .004, .028, h + .004, .001, 0, c2, 'silk').move(0, 0, h / 2), rbox(.028, b + .004, h + .004, .001, 0, c2, 'silk').move(0, 0, h / 2), [tube(curve([(0, 0, h + .004), (s * .05, .012, h + .045), (s * .075, 0, h + .022), (s * .03, -.012, h + .008), (0, 0, h + .004)], 12), .010, 6, c=c2, kind='silk', flat=(1, .25)) for s in (-1, 1)]])]
    return each(q, lambda p: p.turn(yaw).move(x, y, z))


def presents(x, y):
    z = S + .0125 + .76; return [gift(x - .16, y + .10, z, .30, .24, .16, 12, CRIMSON, GOLD), gift(x + .18, y + .05, z, .20, .20, .20, -24, TEAL, CREAM), gift(x - .02, y - .20, z, .26, .16, .08, 35, IVORY, CRIMSON), gift(x - .16, y + .11, z + .16, .20, .16, .09, 26, PINK, CREAM), gift(x - .62, y + .12, S + .0125, .34, .30, .28, 8, PURPLE, GOLD), gift(x - .60, y + .13, S + .2925, .24, .22, .14, 30, ORANGE, CREAM)]


def tripod(h, spread=.42, r=.012, c=DARK, a0=0): return [[tube([(0, 0, h * .62), polar(a0 + k * 120, spread, .012)], r, 8, c=c, kind='gloss') for k in range(3)], tube([(0, 0, h * .34), (0, 0, h)], r * 1.15, 10, c=c, kind='gloss'), only(1, lambda: [[tube([(0, 0, h * .36), polar(a0 + k * 120, spread * .5, h * .31)], r * .6, 5, c=c, kind='gloss') for k in range(3)], lathe([(r * 1.2, 0), (r * 2.2, .006), (r * 2.2, .04), (r * 1.2, .046)], 12, c, 'plastic').move(0, 0, h * .60)])]


def speaker(x, y, z, yaw):
    """A loudspeaker on its stand."""
    q = tripod(1.30, .46, .016) + [rbox(.36, .33, .62, .025, 2, (.018, .019, .021), 'plastic').move(0, 0, 1.62), plate(rrect(.31, .56, .02), (), .012, .003, 1, (.030, .031, .033), 'steel').turn(90, 'X').turn(180).move(0, .168, 1.62), only(1, lambda: [plate(circle(.030, 18), (), .006, .001, 1, GOLD, 'brass').turn(90, 'X').turn(180).move(0, .176, 1.40), lathe([(.13, 0), (.125, .006), (.05, -.004), (0, .012)], 24, (.05, .05, .053), 'steel').turn(-90, 'X').move(0, .1755, 1.57), lathe([(.045, 0), (.042, .005), (0, .002)], 18, (.05, .05, .053), 'steel').turn(-90, 'X').move(0, .1755, 1.80)])]
    return each(q, lambda p: p.turn(yaw - 90).move(x, y, z))


def film(x, y, yaw, z=S + .0125):
    """A film camera on a tripod."""
    q = tripod(1.38, .50, .014, DARK, 90) + [rbox(.07, .09, .05, .01, 1, DARK, 'plastic').move(0, 0, 1.40), rbox(.115, .26, .13, .02, 2, (.022, .023, .025), 'plastic').move(0, 0, 1.50), lathe([(.043, 0), (.043, .10), (.050, .105), (.050, .15), (.058, .155), (.060, .20), (.054, .20), (.045, .16), (0, .155)], 24, DARK, 'gloss').turn(-90, 'X').move(0, .12, 1.505), only(1, lambda: [rbox(.012, .10, .07, .004, 1, DARK, 'plastic').turn(15).move(-.09, -.03, 1.53), tube(bend([(0, -.08, 1.565), (0, -.07, 1.62), (0, .08, 1.62), (0, .09, 1.565)], .02, 3), .009, 8, c=DARK, kind='rubber'), tube([(.06, .02, 1.60), (.06, .19, 1.60)], .013, 10, c=(.05, .05, .055), kind='rubber'), tube([(0, -.05, 1.40), (.03, -.33, 1.28)], .007, 8, c=DARK, kind='gloss')])]
    return each(q, lambda p: p.turn(yaw - 90).move(x, y, z))


def microphone(x, y, yaw, z=S + .0125): return each([lathe([(0, 0), (.13, 0), (.13, .012), (.115, .022), (.02, .028), (.014, .05)], 24, DARK, 'gloss'), tube([(0, 0, .03), (0, 0, 1.42)], .0095, 10, c=STEEL), tube([(0, 0, 1.42), (0, .05, 1.47)], .010, 8, c=DARK, kind='plastic'), tube([(0, .03, 1.455), (0, .145, 1.520)], [.011, .014], 10, c=DARK, kind='gloss'), ball(.027, 14, 9, (.20, .20, .21), 'steel').move(0, .165, 1.531)], lambda p: p.turn(yaw - 90).move(x, y, z))


def easel(x, y, z, yaw):
    """The board that welcomes the guests."""
    q = [tube([(s * .31, .0, 0), (s * .05, -.16, 1.62)], .016, 8, c=WOOD, kind='wood') for s in (-1, 1)] + [tube([(0, -.62, 0), (0, -.17, 1.55)], .016, 8, c=WOOD, kind='wood'), each([rbox(.70, .025, .035, .006, 1, WOOD, 'wood').move(0, .02, 0)], lambda p: p.move(0, -.02, .56))]
    up = Matrix.Translation((0, -.040, .585)) @ Matrix.Rotation(math.radians(6), 4, 'X'); board = [plate(rrect(.60, .84, .02), (), .022, .004, 1, GOLD, 'brass').turn(90, 'X').turn(180).move(0, 0, .42), printed(np.array([[(px, .0125, pz) for pz in (.02, .82)] for px in (.28, -.28)]), SHEET['welcome'])]
    return each(q + each(board, lambda p: p.at(up)), lambda p: p.turn(yaw - 90).move(x, y, z))


def toran():
    """Mango leaves hanging in a row from the top beam, on both sides."""
    if shapes.LEVEL == 0: return None
    R = np.random.default_rng(12); out = []; leaf = np.array([(0, 0, 0), (.020, .004, -.045), (.022, .006, -.085), (0, .002, -.165), (-.022, .006, -.085), (-.020, .004, -.045), (0, -.004, -.065)]); F = [(6, 0, 1), (6, 1, 2), (6, 2, 3), (6, 3, 4), (6, 4, 5), (6, 5, 0)]
    for s in (-1, 1):
        for x in np.arange(-3.72, 3.74, .062 if shapes.LEVEL == 2 else .10): k = R.uniform(.8, 1.15) * (1 if shapes.LEVEL == 2 else 1.4); q = Part(leaf * k, F, c=np.array(LEAF) * R.uniform(.7, 1.35), kind='petal', cloth=True, crease=180); out.append(q.turn(R.uniform(-9, 9), 'Y').turn(R.uniform(-25, 25)).move(x, .30 + s * .188, 3.60))
    return out


def petals(n):
    R = np.random.default_rng(4); out = []; cols = (rgb('#b8122f'), rgb('#d9476a'), rgb('#ef8b1c'), rgb('#f2e8da'), rgb('#e7b321')); V = np.array([(-.5, 0, .0), (-.30, .55, .13), (.30, .55, .13), (.5, 0, .0), (0, -.42, .04)]) * .030; F = [(0, 4, 1), (1, 4, 2), (2, 4, 3)]
    while len(out) < n:
        if R.random() < .72: p = np.array([R.normal(0, 1.35), abs(R.normal(1.9, 1.1)) + .3]); z = S + .017
        else: r = R.uniform(4.3, 9.6); p = np.array([R.normal(0, .42), r]); z = None
        if z and (np.hypot(*p) > 3.9 or p[1] < 1.52): continue
        if z is None:
            f = (p[1] - R0) % DEPTH; i = int((p[1] - R0) // DEPTH); z = (RISE * TIERS if i >= TIERS else RISE * (i + 1) + (.25 if f > .53 and i < TIERS - 1 and abs(p[0]) < .5 else .045 if f < .13 else 0)) + (.016 if abs(p[0]) < .42 else .004)
            if .47 < f < .56 or f > .94 or .11 < f < .15 or abs(p[0]) > .95: continue
        q = Part(V * R.uniform(.7, 1.25), F, c=cols[int(R.choice(5, p=(.34, .26, .2, .12, .08)))], kind='petal', cloth=True, crease=180); q.ground = True; out.append(q.turn(R.normal(0, 12), 'X').turn(R.uniform(0, 360)).move(*p, z))
    return out


def pookalam():
    """A round carpet of petals on the floor."""
    x, y, r = POOKALAM; n = fine(48, 16); a = np.arange(n) * 2 * np.pi / n; u0, v0, u1, v1 = SHEET['pookalam']; q = np.r_[[(0, 0)], np.c_[np.cos(a), np.sin(a)]]; i = np.arange(n)
    return [Part(np.c_[q * r + [x, y], np.full(n + 1, S + .0165)], np.c_[np.zeros(n, int), i + 1, (i + 1) % n + 1], c=(1, 1, 1), kind='print', uv=(q * .97 + 1) / 2 * [u1 - u0, v1 - v0] + [u0, v0]), only(1, lambda: ring(r - .004, r + .012, 0, 360, S + .0150, 48, LEAF, 'petal').move(x, y, 0))]


# the places of the prints on the sheet: (u0, v0, u1, v1), v upwards (details_print.py draws them)
SHEET = dict(rug=(.0, .0, .375, 1.), runner=(.379, .002, .621, .498), pookalam=(.625, .5, .875, 1.), damask=(.379, .502, .621, .998), welcome=(.879, .5, .999, .84))
POOKALAM, TABLES, URLI = (-2.22, 2.64, .60), ((2.90, 1.92), (-3.28, 1.82)), (-1.42, 3.42)
EASEL = (6.64, .42, 1.5)
LAMPS = ((-1.90, 1.02, 1.), (1.90, 1.02, 1.), (-2.72, .95, .9), (2.72, .95, .9))   # x, y, size; five wicks each


def still():
    x, y = TABLES[0]
    return [flag('ground', floor(), pads(), carpets(), pookalam(), dais()), flag('slender', rails(), lamps_in_steps(), frame(), toran(), aisle(), petals((0, 260, 900)[shapes.LEVEL])),
            sofa(), [lamp(a, b, k=k) for a, b, k in LAMPS], urli(*URLI), umbrella(-3.98, .42, CRIMSON, seed=1), umbrella(3.98, .42, CRIMSON, seed=2), umbrella(*polar(162.5, 9.62)[:2], ORANGE, 2.3, .58, 2.5, 3), umbrella(*polar(8, 9.62)[:2], TEAL, 2.3, .58, 2.5, 4),
            table(*TABLES[0]), cake(x, y), table(*TABLES[1], .40), presents(TABLES[1][0] + .02, TABLES[1][1]), speaker(4.72, .52, .5, 118), speaker(-4.62, 1.36, .5, 48), film(1.42, 3.25, 252), only(1, lambda: microphone(-1.25, 2.40, -90)), easel(*EASEL, -90)]


def build(): return {'still': group(still())}


BLOSSOM = {'orange': ((.80, .17, .006), (.72, .12, .004)), 'yellow': ((.80, .42, .010), (.82, .50, .03)), 'white': ((.80, .76, .66), (.76, .68, .52)), 'rose': ((.62, .03, .09), (.72, .10, .20)), 'pink': ((.78, .28, .36), (.80, .40, .44))}
def flowers():
    """The blossoms that come with the details: (x, y, z, radius, colour) each. The curtain of flowers itself is older (stage.py in tools/mockups)."""
    R = np.random.default_rng(31); out = []; names = list(BLOSSOM); add = lambda p, r, k: out.append((*p, r * R.uniform(.85, 1.12), names.index(k)))
    def swag(a, b, sag, k=('orange', 'yellow'), r=.030, step=.047, twist=0.):
        """A garland hanging between two points."""
        a, b = np.asarray(a, float), np.asarray(b, float); n = max(3, int((np.linalg.norm(b - a) + 2.6 * sag * sag / max(np.linalg.norm(b - a), .1)) / step))
        for i, t in enumerate(np.linspace(0, 1, n)): add(a + (b - a) * t - [0, 0, 4 * sag * t * (1 - t)] + R.normal(0, .004, 3), r, k[(i // 3) % len(k)])
    for i, x in enumerate(POSTS):   # garlands wound round the posts
        for q in range(2):
            for t in np.arange(0, 1, .0165): a = (t * 3.1 + q * .5) * 2 * math.pi + i; w = .125 / max(abs(math.cos(a)), abs(math.sin(a))) + .028; add((x + w * math.cos(a), .30 + w * math.sin(a), .50 + t * 2.12), .030, ('orange', 'white')[q])
    for i in range(4):   # the side towards the road: swags under the beam with short strings between them
        a, b = POSTS[i] + .12, POSTS[i + 1] - .12
        for h, c in ((3.50, ('orange', 'orange', 'yellow')), (3.52, ('white', 'white', 'rose'))): swag((a, .085, h), (b, .085, h), .34 if h < 3.51 else .19, c, .032)
        for x in np.linspace(a, b, 9):
            for t in np.arange(0, .24 + .30 * (1 - abs(2 * (x - a) / (b - a) - 1)), .048): add((x, .105, 3.47 - t), .026, 'yellow' if t < .04 else 'orange')
    for x in np.arange(-1.52, 1.53, .046): add((x, 1.472, S + .125), .025, ('orange', 'white', 'yellow', 'white')[int((x + 1.6) / .046) % 4])   # along the edge of the couple's place
    for a, s in ((45, 1), (135, -1)):   # on the handrails
        u, v = polar(a, 1), polar(a + 90 * s, 1); at = lambda r, z: u * r + v * -.56 + [0, 0, z]; q = [at(R0 + i * DEPTH + .16, RISE * (i + 1) + .90) for i in range(TIERS)]
        for p0, p1 in zip(q, q[1:]): swag(p0, p1, .13, ('orange', 'yellow', 'orange', 'white'), .027)
    for i in range(TIERS):   # in the pots beside the runner
        for s in (-1, 1):
            if (i + (s > 0)) % 2: continue
            x, y, z = s * .62, R0 + i * DEPTH + .29, RISE * (i + 1) + .15; c = (('orange', 'yellow'), ('yellow', 'white'), ('rose', 'pink'))[(i + (s > 0)) % 3]
            for k in range(26): a = k * 2.399; w = .118 * math.sqrt((k + .5) / 26); add((x + w * math.cos(a), y + w * math.sin(a), z + .085 * (1 - (w / .13) ** 2)), .031, c[k % 2])
    x, y = URLI   # floating in the bowl
    for k in range(17): a = k * 2.399 + .4; w = .245 * math.sqrt((k + .4) / 17); add((x + w * math.cos(a), y + w * math.sin(a), S + .0125 + .172), .030, ('orange', 'rose', 'yellow', 'white', 'pink')[k % 5])
    for x, y, k in LAMPS:   # round the feet of the lamps
        for a in np.arange(0, 360, 14.4): add((x + .205 * k * math.cos(math.radians(a)), y + .205 * k * math.sin(math.radians(a)), S + .034), .024, 'orange' if int(a / 14.4) % 2 else 'yellow')
    x, y = TABLES[0]; h = .0
    for r, z in ((.150, .13), (.105, .235), (.0, .345)):   # on the cake
        for a in (np.arange(3) * 40 + 200 + z * 300 if r else [0]): add((x + r * math.cos(math.radians(a)), y + r * math.sin(math.radians(a)), S + .7725 + z + .012), .021, ('rose', 'pink')[int(a) % 2])
    for a in np.arange(0, 360, 15): add((x + .474 * math.cos(math.radians(a)), y + .474 * math.sin(math.radians(a)), S + .575 - .03 * abs(math.sin(math.radians(a * 3)))), .021, ('pink', 'white')[int(a / 15) % 2])
    for dx, dz, r in ((-.24, .84, .036), (-.17, .87, .030), (-.28, .77, .028), (.24, .06, .034), (.17, .04, .028), (.28, .12, .028)): add((EASEL[0] - dx, EASEL[1] - .12, EASEL[2] + .60 + dz), r, ('rose', 'pink', 'white')[int(abs(dx) * 100) % 3])   # on the board
    return np.array(out)


def wicks(): return [(x + .158 * k * math.cos(math.radians(i * 72 + 18)), y + .158 * k * math.sin(math.radians(i * 72 + 18)), S + .0125 + k * (.992 * 1.32 / 1.215 + .030)) for x, y, k in LAMPS for i in range(5)]
