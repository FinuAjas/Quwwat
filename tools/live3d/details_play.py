"""The children's play area, built the way real equipment is: steel tubes with caps and clamps, boards of coloured plastic with round
edges and holes, moulded slides, chains, springs. Places and colours follow the plan (blue tower with a dark blue, a light blue, a yellow and
an orange arm, red see-saw, red and blue carousel, green climbing dome).

Own frame: x east, y north, z above the pad (7.5 m); the floor is a disc of 6.8 m radius whose top lies at G. `build()` gives lists of parts:
'still', and one for each thing that moves (they turn about the points in PIVOT, see src/model/play.js)."""
from shapes import *
import shapes

G = .2                                  # top of the floor
T = (-1.9, 2.3)                         # the tower
SWING, BEAM = (1.6, -1.6), 2.7          # middle of the swings' beam, its height
SEATS = (-.8, .8)
ROUND = (-2.4, -4.0)                    # the carousel
SEESAW, SEEDIR = (2.9, 3.7), (.7071, -.7071)
DOME = (4.15, -3.6)
RIDERS = {'elephant': (-4.6, -1.5, 25), 'car': (5.25, -.75, 160)}   # x, y, the way it looks in degrees from east
PIVOT = {'swing0': (SWING[0] + SEATS[0], SWING[1], BEAM), 'swing1': (SWING[0] + SEATS[1], SWING[1], BEAM), 'round': (*ROUND, G)}

BLUE, NAVY, SKY, RED, ORANGE, YELLOW = map(rgb, ('#1c6fb8', '#1f3c94', '#63b5da', '#cc2027', '#f05f1c', '#fdbf23'))
GREEN, LEAF, WHITE, GREY, DARK, PURPLE = map(rgb, ('#6cab3a', '#557a5c', '#efeadd', '#8b9298', '#23262a', '#7d4fa0'))
STEEL, WOODY = (.46, .47, .48), rgb('#a87440')


# ---------------------------------------------------------------- shapes that come back
def star(r, n=5, inner=.45, x=0., y=0., a0=90): a = np.radians(a0 + np.arange(2 * n) * 180 / n); q = np.where(np.arange(2 * n) % 2, r * inner, r); return np.c_[x + q * np.cos(a), y + q * np.sin(a)]
def flower(r, n=5, amp=.24, x=0., y=0., k=40): a = np.arange(k) * 2 * np.pi / k; q = r * (1 - amp + amp * np.cos(n * a)); return np.c_[x + q * np.cos(a), y + q * np.sin(a)]
def heart(s, x=0., y=0., k=24): t = np.arange(k) * 2 * np.pi / k; return np.c_[x - s * np.sin(t) ** 3, y + s * (.8125 * np.cos(t) - .3125 * np.cos(2 * t) - .125 * np.cos(3 * t) - .0625 * np.cos(4 * t))]
def smooth(P, n=60): return curve(np.c_[np.asarray(P, float), np.zeros(len(P))], n, True)[:, :2]


def upright(p, side):
    """A board modelled lying down (x to the right, y up as seen from outside) stood up on the side s, n, e or w of something."""
    return p.turn(90, 'X').turn({'s': 0, 'e': 90, 'n': 180, 'w': 270}[side])


def collar(x, y, z, r=.057, c=DARK, toward=None):
    """A clamp round a post, with the head of its bolt."""
    return only(1, lambda: [lathe([(r, 0), (r + .012, .003), (r + .014, .012), (r + .014, .05), (r + .012, .059), (r, .062)], 18, c, 'plastic').move(x, y, z), toward and bolt((x + toward[0] * (r + .013), y + toward[1] * (r + .013), z + .031), (*toward, 0), .013)])


def post(x, y, top, r=.057, c=BLUE, cap=YELLOW, foot=GREY):
    """A round steel post with a cap of plastic and a cover over its foot."""
    return [tube([(x, y, G - .02), (x, y, top)], r, 20, cap=False, c=c, kind='gloss'), lathe([(r + .002, 0), (r + .008, .004), (r + .009, .03), (r * .95, .055), (r * .6, .078), (0, .088)], 20, cap, 'plastic').move(x, y, top - .03),
            foot and lathe([(r * 2.05, 0), (r * 2.0, .010), (r * 1.25, .036), (r * 1.08, .062), (r, .066)], 20, foot, 'plastic').move(x, y, G)]


def slide(at, yaw, width, lanes, c, z0=1.765, z1=.46, steep=36, run0=.20, run1=.40, wave=0.):
    """A moulded slide: from the deck at `at` into the direction `yaw`, down to a flat end. Its bed is `width` wide per lane."""
    L = (z0 - z1) / math.tan(math.radians(steep)); line = [(-.05, z0), (run0, z0), (run0 + L, z1), (run0 + L + run1, z1), (run0 + L + run1 + .06, z1 - .035)]
    if wave: line[2:2] = [(run0 + L * .40, z0 + (z1 - z0) * .47), (run0 + L * .60, z0 + (z1 - z0) * .53)]
    P = bend([(x, 0, z) for x, z in line], .55, 7); a = width * lanes / 2; e = a + .005; bed = lambda x: float(np.interp(x, np.asarray(P)[:, 0], np.asarray(P)[:, 2])); down = lambda x: math.atan((bed(x - .04) - bed(x + .04)) / .08)   # height and slope of the bed
    top = [(-e - .062, .165), (-e - .028, .176), (-e, .160), (-e + .008, .11), (-e + .022, .035), (-e + .065, .002)]
    for i in range(1, lanes): m = -a + i * width; top += [(m - .07, 0), (m - .035, .022), (m - .018, .062), (m, .072), (m + .018, .062), (m + .035, .022), (m + .07, 0)]
    top += [(-x, z) for x, z in top[5::-1]]; under = [(e + .078, .13), (e + .080, .055), (e + .064, .052), (e + .060, .12), (e + .036, .145), (e + .026, .10), (e + .012, .015), (e - .03, -.035), (e - .09, -.045)]
    q = sweep(top + under + [(-x, z) for x, z in under[::-1]], P, c=c, kind='plastic', crease=50); ribs = [rbox(.03, 2 * a, .05, .008, 1, c, 'plastic').at(Matrix.Translation((run0 + L * k, 0, bed(run0 + L * k))) @ Matrix.Rotation(down(run0 + L * k), 4, 'Y') @ Matrix.Translation((0, 0, -.064))) for k in ((.18, .38, .58, .78) if shapes.LEVEL else ())]
    x = run0 + L * .72; z = bed(x) - .062 / math.cos(down(x)); leg = [tube([(x, s * a * .62, G), (x, s * a * .62, z)], .022, 10, c=STEEL) for s in (-1, 1)] + [tube([(x, -a * .95, z), (x, a * .95, z)], .022, 10, c=STEEL)]
    return each([q, ribs, leg], lambda p: p.turn(yaw).move(*at))


# ---------------------------------------------------------------- the tower
def roof():
    """Moulded plastic: four hollow slopes with flutes, a rolled edge, a flag on top."""
    n = (6, 12, 24)[shapes.LEVEL] + 1; u = np.linspace(-1, 1, n); U, V = np.meshgrid(u, u, indexing='ij'); q = (np.abs(U) ** 7 + np.abs(V) ** 7) ** (1 / 7); r = np.minimum(q, 1); k = np.maximum(np.abs(U), np.abs(V)); w = np.where(np.abs(U) > np.abs(V), V, U) / np.maximum(k, 1e-6)
    z = .74 * (.42 * (1 - r) + .58 * (1 - r) ** 2) + (.016 * np.cos(w * np.pi * 5) * np.sin(np.clip(k, 0, 1) * np.pi) if shapes.LEVEL else 0); s = .98; P = np.stack([U * s, V * s, z], -1)
    e = np.r_[P[0, :-1], P[:-1, -1], P[-1, :0:-1], P[:0:-1, 0]]; flagz = .74
    out = [slab(P, .022, BLUE, 'plastic', 50, (0, 0, -1)), tube(e[::max(1, (n - 1) // 12)] + [0, 0, -.008], .024, 8, True, c=BLUE, kind='plastic'), lathe([(.10, 0), (.10, .02), (.05, .05), (.045, .09), (.062, .115), (.062, .15), (.04, .185), (0, .195)], 18, YELLOW, 'plastic').move(0, 0, flagz - .035), tube([(0, 0, flagz + .1), (0, 0, flagz + .74)], .011, 8, c=STEEL), ball(.022, 10, 6, YELLOW).move(0, 0, flagz + .75)]
    a, b = np.meshgrid(np.linspace(0, 1, fine(12)), np.linspace(-1, 1, fine(6)), indexing='ij'); out.append(sheet(np.stack([.012 + a * .44, .035 * np.sin(a * 6.5) * a + .02 * a, flagz + .60 + b * .115 * (1 - a * .92) - a * a * .05], -1), RED).turn(-28))
    return each(out, lambda p: p.move(*T, 3.13))


def tower():
    x0, y0 = T; h, deck = .70, 1.75; out = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = x0 + sx * h, y0 + sy * h; out += [post(x, y, 3.20), [collar(x, y, z, toward=(sx * .7071, sy * .7071)) for z in (1.64, 2.02, 2.62, 2.96)]]
    out += [rbox(1.33, 1.33, .045, .015, 2, rgb('#3c4a63'), 'rubber').move(x0, y0, deck - .0225), [rbox(1.28, .045, .10, .008, 1, BLUE).move(x0, y0 + s * .655, deck - .09) for s in (-1, 1)], [rbox(.045, 1.28, .10, .008, 1, BLUE).move(x0 + s * .655, y0, deck - .09) for s in (-1, 1)]]
    out.append(only(2, lambda: [rbox(.012, 1.2, .010, .003, 1, rgb('#59688a'), 'rubber').move(x0 - .58 + i * .0967, y0, deck + .001) for i in range(13)]))
    # a board per side: x to the right as seen from outside, y = height above the deck
    def side(s, *parts): d = {'s': (0, -h), 'n': (0, h), 'e': (h, 0), 'w': (-h, 0)}[s]; return each([upright(p, s) for p in group(*parts)], lambda p: p.move(x0 + d[0], y0 + d[1], deck))
    w, o, up = .625, .31, .80; arch = [(-o, 0), (-o, up - o)] + [(-o * math.cos(a), up - o + o * math.sin(a)) for a in np.linspace(.2, math.pi - .2, 12)] + [(o, up - o), (o, 0)]
    crown = [(x, 1.0 + .10 * math.cos(x / w * math.pi) + .02 * math.cos(x / w * math.pi * 3)) for x in np.linspace(w, -w, 25)]
    out.append(side('s', plate([(-w, .03), *[(a, b + .03) for a, b in arch], (w, .03), *crown], (), .019, .004, 2, RED, 'plastic'), [plate(flower(.105, 6), [circle(.032, 14)], .012, .003, 1, YELLOW, 'plastic').move(s * .468, .62, .0155) for s in (-1, 1)], [plate(circle(.05, 16), (), .012, .003, 1, WHITE, 'plastic').move(s * .468, .34, .0155) for s in (-1, 1)], [plate(circle(.03, 12), (), .012, .003, 1, SKY, 'plastic').move(s * .468, .17, .0155) for s in (-1, 1)],
        plate(star(.085), (), .012, .003, 1, YELLOW, 'plastic').move(0, .93, .0155), [bolt((s * .575, y, .012), (0, 0, 1), .011) for s in (-1, 1) for y in (.12, .88)]))
    wave_ = [(-w, .86)] + [(x, .90 + .045 * math.cos(x / w * math.pi * 4)) for x in np.linspace(-w + .04, w - .04, 33)] + [(w, .86), (w, 1.22)] + [(x, 1.24 + .05 * math.cos(x / w * math.pi)) for x in np.linspace(w - .03, -w + .03, 17)] + [(-w, 1.22)]
    out.append(side('e', plate(wave_, [star(.10, x=-.38, y=1.08), circle(.075, 20, 0, 1.085), star(.10, x=.38, y=1.08)], .019, .004, 2, GREEN, 'plastic'), [bolt((s * .58, y, .012), (0, 0, 1), .011) for s in (-1, 1) for y in (.95, 1.17)]))
    out.append(side('n', plate(wave_, [heart(.09, x=-.38, y=1.08), circle(.075, 20, 0, 1.085), heart(.09, x=.38, y=1.08)], .019, .004, 2, ORANGE, 'plastic'), [bolt((s * .58, y, .012), (0, 0, 1), .011) for s in (-1, 1) for y in (.95, 1.17)]))
    ring = circle(.41, 40, 0, .39); out.append(side('w', plate([(-w, -.10), (w, -.10), *[(x, y) for x, y in crown]], [ring], .019, .004, 2, YELLOW, 'plastic'), plate(circle(.50, 40, 0, .39), [ring], .02, .006, 1, NAVY, 'plastic').move(0, 0, .016), [bolt((.455 * math.cos(a), .39 + .455 * math.sin(a), .026), (0, 0, 1), .011) for a in np.arange(10) * math.pi / 5]))
    # noughts and crosses under the deck, on the west side; white, because yellow drums cannot be told from the yellow floor behind them
    xo = [rbox(1.24, .05, .05, .01, 1, BLUE).move(0, y, 0) for y in (-1.12, -.44)] + [tube([(-.60, y, 0), (.60, y, 0)], .011, 8, c=STEEL) for y in (-.96, -.78, -.60)]
    if shapes.LEVEL == 0: xo.append(rbox(1.02, .15, .50, .01, 0, WHITE, 'plastic').turn(90, 'X').move(0, -.78, 0))
    for i in range(3 if shapes.LEVEL else 0):
        for j in range(3):
            x, y, a = -.36 + i * .36, -.96 + j * .18, ((i * 2 + j) % 3) * 120 + 15; q = [lathe([(.0, 0), (.076, 0), (.082, .006), (.082, .254), (.076, .26), (0, .26)], 20, WHITE, 'plastic').move(0, 0, -.13)]
            q.append(only(1, lambda: tube(np.c_[circle(.045, 18), np.zeros(18)], .009, 6, True, c=NAVY, kind='plastic').turn(90, 'X').move(0, -.083, 0) if (i + j) % 2 else [tube([(-.04, -.084, -.045), (.04, -.084, .045)], .009, 6, c=RED, kind='plastic'), tube([(-.04, -.084, .045), (.04, -.084, -.045)], .009, 6, c=RED, kind='plastic')]))
            xo += each(q, lambda p: p.turn(a - 90).turn(90, 'Y').move(x, y, 0))
    out.append(side('w', xo))
    return out + [roof()]


def climb():
    """The light blue ramp with holds and a knotted rope, north of the tower."""
    x0, y0 = T[0], T[1] + .67; foot, top = V3(x0, y0 + 1.52, G), V3(x0, y0 + .02, 1.76); u = top - foot; L = np.linalg.norm(u); u /= L; n = np.cross(V3(-1, 0, 0), u); M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = (-1, 0, 0), u, n, (foot + top) / 2; R = np.random.default_rng(4); out = [plate(rrect(1.0, L + .06, .06), (), .026, .006, 2, SKY, 'plastic').at(M)]
    for i in range(7 if shapes.LEVEL else 0):
        for j in range(2 + i % 2):
            x, y = ((j - .5) * .52 if i % 2 == 0 else (j - 1) * .36) + R.uniform(-.05, .05), -L / 2 + .16 + i * .285 + R.uniform(-.04, .04); c = (RED, YELLOW, GREEN, ORANGE, PURPLE)[int(R.integers(5))]; k = R.uniform(.85, 1.15); h = ball(.062 * k, 14, 9, c, 'plastic')
            if shapes.LEVEL == 2: h.soft(.012, .05, i * 3.1 + j)
            out += [h.scale(1.15, .8, .72).turn(R.uniform(-50, 50)).move(x, y, .018).at(M), bolt((np.array(M) @ [x, y, .018 + .045 * k, 1])[:3], n, .010)]
    for s in (-1, 1):
        x = x0 + s * .53; out.append(tube(bend([foot + [s * .53, .03, .0], top + [s * .53, .03, .05], (x, y0 + .02, 2.52), (x - s * .02, y0 - .28, 2.56)], .22, 7), .021, 12, c=ORANGE, kind='gloss')); out += [tube([foot + u * L * k + [s * .53, 0, 0], foot + u * L * k + [s * .46, 0, 0]], .012, 6, c=STEEL) for k in (.12, .5, .88)]
    P = np.array([(np.array(M) @ [.02 * math.sin(k * 9), y, .04, 1])[:3] for k, y in enumerate(np.linspace(-L / 2 + .25, L / 2 + .02, 14))]); out.append(tube(np.r_[P, [(x0, y0 + .015, 2.02), (x0, y0 + .01, 2.60)]], .012, 8, c=rgb('#d9c49a'), kind='cloth')); out += [ball(.027, 10, 7, rgb('#d9c49a'), 'cloth').at(on(P[i], u)) for i in range(0, 14, 3) if shapes.LEVEL]
    return out


def tunnel():
    """The dark blue tube slide, west of the tower."""
    x0, y0 = T[0] - .67, T[1]; P = curve([(x0, y0, 2.14), (x0 - .40, y0, 2.13), (x0 - 1.02, y0 - .02, 1.80), (x0 - 1.72, y0 - .14, 1.33), (x0 - 2.32, y0 - .45, .97), (x0 - 2.70, y0 - .85, .84), (x0 - 2.92, y0 - 1.20, .825)], 45); T_ = frames(P)[0]; out = [pipe(P, .402, .022, 32 if shapes.LEVEL else 24, NAVY, 'plastic')]; n = len(P); cut = [int(n * k) for k in (.17, .37, .57, .77)]
    for i in cut if shapes.LEVEL else ():   # the joints between the moulded pieces, with their bolts
        q = [lathe([(.395, -.024), (.436, -.022), (.440, -.017), (.440, -.003), (.434, 0), (.440, .003), (.440, .017), (.436, .022), (.395, .024)], 32, NAVY, 'plastic')] + [bolt((.422 * math.cos(a), .422 * math.sin(a), .022), (0, 0, 1), .010) for a in np.arange(12) * math.pi / 6]; out += each(q, lambda p: p.at(on(P[i], T_[i])))
    e = tube(np.c_[circle(.399, 32), np.zeros(32)], .020, 8, True, c=NAVY, kind='plastic').at(on(P[-1], T_[-1])); i = int(n * .57); q = P[i]
    return out + [e, post(q[0], q[1] - .47, q[2] + .12, .045, YELLOW, YELLOW), post(q[0], q[1] + .47, q[2] + .12, .045, YELLOW, YELLOW), tube([(q[0], q[1] + .47 * s, q[2] - .47 + .0 * s) for s in (-1, 1)], .024, 10, c=STEEL)]


# ---------------------------------------------------------------- swings
def swings():
    x0, y0 = SWING; z = BEAM; out = [tube([(x0 - 1.86, y0, z), (x0 + 1.86, y0, z)], .048, 18, c=GREEN, kind='gloss')]
    for s in (-1, 1):
        x = x0 + s * 1.70; out.append(ball(.088, 18, 12, YELLOW, 'plastic').move(x, y0, z - .01))
        for t in (-1, 1): foot = V3(x + s * .06, y0 + t * .98, G); out += [tube([foot, (x, y0, z - .02)], .040, 16, cap=False, c=GREEN, kind='gloss'), lathe([(.10, 0), (.098, .012), (.062, .045), (.050, .075), (.044, .08)], 18, GREY, 'plastic').move(*foot), lathe([(.043, 0), (.058, .004), (.060, .02), (.060, .14), (.055, .15), (.043, .152)], 16, YELLOW, 'plastic').at(on(foot + (V3(x, y0, z) - foot) * .915, V3(x, y0, z) - foot))]
        a, b = (V3(x + s * .06 * .5, y0 + t * .98 * .5, G + (z - G) * .5) for t in (-1, 1)); out.append(tube([a, b], .026, 12, c=GREEN, kind='gloss'))
    for c in SEATS:
        for s in (-.22, .22): x = x0 + c + s; out += [lathe([(.048, -.022), (.057, -.020), (.057, .020), (.048, .022)], 16, DARK, 'plastic').turn(90, 'Y').move(x, y0, z), rbox(.026, .03, .05, .006, 1, STEEL, 'steel').move(x, y0, z - .068), only(1, lambda: tube([(x - .018, y0, z - .075), (x + .018, y0, z - .075)], .008, 6, c=STEEL))]
    return out


def seat(i):
    """One seat with its two chains, hanging from the beam (it moves)."""
    x, y0 = SWING[0] + SEATS[i], SWING[1]; ys, zs, c = y0 - .18, .752, (RED, BLUE)[i]; t = np.linspace(-1, 1, 15); P = np.c_[x + t * .235, np.full(15, ys), zs - .022 + .030 * (t ** 4 + .35 * t * t)]
    out = [sweep([(-.080, -.011), (.080, -.011), (.088, -.004), (.088, .004), (.080, .011), (-.080, .011), (-.088, .004), (-.088, -.004)], P if shapes.LEVEL else P[::7], c=c, kind='rubber', crease=60)]
    for s in (-1, 1):
        e = V3(x + s * .228, ys, zs + .03); out += [chain(e + [-s * .008, 0, .055], (x + s * .22, y0, BEAM - .095), .0072, .017, STEEL), only(1, lambda: tube([e + [0, -.055, -.022], e + [-s * .006, 0, .055], e + [0, .055, -.022]], .0055, 6, c=STEEL)), rbox(.012, .13, .035, .004, 1, STEEL, 'steel').move(*(e + [.002 * s, 0, -.024])), only(2, lambda: tube([(x + s * .22, y0, BEAM - .10), (x + s * .22, y0, BEAM - .078)], .012, 8, c=STEEL))]
    return out


# ---------------------------------------------------------------- the carousel
def carousel():
    x0, y0 = ROUND; n, out = 8, []; seg = (2, 3, 5)[shapes.LEVEL]
    for i in range(n):
        a = np.radians(np.linspace(i * 45, i * 45 + 45, seg + 1)); V = np.r_[[(0, 0, .335)], np.c_[1.12 * np.cos(a), 1.12 * np.sin(a), np.full(seg + 1, .335)]]; out.append(Part(V, np.array([(0, k + 1, k + 2) for k in range(seg)]), c=(RED, BLUE)[i % 2], kind='rubber'))
    flag('ground', out)   # its light comes from the picture of the ground, so the shadow of the canopy stays where it is while the floor turns
    out += [lathe([(.30, .16), (1.09, .245), (1.15, .255), (1.158, .27), (1.158, .325), (1.150, .338), (1.115, .340), (1.10, .336)], 48, STEEL, 'steel'), lathe([(.16, 0), (.16, .02), (.09, .05), (.09, .2), (.30, .2)], 24, GREY, 'gloss'), only(2, lambda: [rbox(.95, .010, .006, .002, 1, STEEL, 'steel').move(.60, 0, .336).turn(i * 45) for i in range(8)])]
    out += [tube([(0, 0, .3), (0, 0, 2.30)], .045, 18, c=YELLOW, kind='gloss'), lathe([(.13, .335), (.128, .35), (.07, .385), (.048, .42)], 20, GREY, 'plastic'), lathe([(.045, .90), (.20, .905), (.285, .915), (.295, .93), (.285, .945), (.12, .95), (.06, .975), (.046, 1.0)], 28, YELLOW, 'plastic')]
    for i in range(4):   # hoops to hold on to
        a = math.radians(i * 90 + 45 / 2); d, s = V3(math.cos(a), math.sin(a), 0), V3(-math.sin(a), math.cos(a), 0); f = lambda r, w, z: d * r + s * w + [0, 0, z]
        out.append(flag('slender', tube(bend([f(.98, -.19, .33), f(.98, -.19, 1.02), f(.98, .19, 1.02), f(.98, .19, .33)], .16, 7), .0165, 12, c=STEEL))); out += [lathe([(.036, 0), (.034, .008), (.0165, .014)], 12, GREY, 'plastic').move(*f(.98, w, .336)) for w in (-.19, .19) if shapes.LEVEL]
        out.append(flag('slender', tube([f(.98, 0, 1.02), f(.05, 0, 1.12)], .0125, 10, c=STEEL)))
    m, rad = 24 if shapes.LEVEL else 16, (3, 5, 9)[shapes.LEVEL]   # the canopy: eight panels, red and blue, with a scalloped edge
    for i in range(n):
        a = np.radians(np.linspace(i * 45 - .1, i * 45 + 45.1, m // 4 + 1)); r = np.linspace(.03, 1, rad); w = np.abs(np.sin((a - math.radians(i * 45)) * 4)); A, R_ = np.meshgrid(a, r, indexing='ij'); flat = np.cos(math.radians(22.5)) / np.cos(A - math.radians(i * 45 + 22.5)); q = 1.24 * R_ * (1 + (flat - 1) * .8)
        z = 2.42 - .40 * R_ ** 1.35 + .03 * np.sin(np.pi * R_) - .035 * R_ * w[:, None]; c = (RED, BLUE)[i % 2]; P = np.stack([q * np.cos(A), q * np.sin(A), z], -1); out.append(sheet(P[:, ::-1], c, 'cloth'))
        e = P[:, -1]; drop = np.array([.0, .06, .115])[None, :, None] * np.r_[[(0, 0, -1.)]][None] * (.72 + .28 * w[:, None, None]); out.append(sheet(e[:, None] + drop, WHITE, 'cloth')); out.append(tube([(0, 0, 2.25), (1.22 * math.cos(math.radians(i * 45)), 1.22 * math.sin(math.radians(i * 45)), 2.008)], .009, 6, c=STEEL))
    out += [lathe([(.05, 0), (.07, .012), (.045, .045), (.03, .06), (.05, .09), (.05, .12), (.03, .15), (0, .16)], 16, YELLOW, 'plastic').move(0, 0, 2.40)]
    return each(out, lambda p: p.move(x0, y0, G))


# ---------------------------------------------------------------- see-saw, climbing dome, spring animals
def seesaw():
    d = V3(*SEEDIR, 0); a = math.degrees(math.atan2(d[1], d[0])); tilt = 9.17; z = .72; q = []
    q += [rbox(2.98, .075, .10, .012, 2, RED).move(0, 0, 0)]
    for s in (-1, 1):
        q += [rbox(.36, .27, .035, .016, 2, YELLOW, 'plastic').move(s * 1.40, 0, .073), sweep([(-.13, 0), (.13, 0), (.13, .02), (-.13, .02)], bend([(s * 1.50, 0, .075), (s * 1.61, 0, .10), (s * 1.66, 0, .25)], .06, 4), up=(-s, 0, .3), c=YELLOW, kind='plastic', crease=50)]
        q += [tube(bend([(s * 1.03, -.17, .27), (s * 1.03, -.05, .30), (s * 1.03, .05, .30), (s * 1.03, .17, .27)], .05, 4), .014, 10, c=STEEL), tube([(s * 1.05, 0, .04), (s * 1.03, 0, .30)], .016, 10, c=STEEL), [tube([(s * 1.03, t * .17, .27), (s * 1.03, t * .075, .294)], .021, 10, c=DARK, kind='rubber') for t in (-1, 1)], rbox(.09, .11, .13, .02, 1, DARK, 'plastic').move(s * 1.45, 0, 0), only(2, lambda: [bolt((s * 1.40 + x, .0, .092), (0, 0, 1), .011) for x in (-.10, .10)])]
    each(q, lambda p: p.turn(tilt, 'Y'))   # the end in the direction of SEEDIR is down
    q += [tube([(0, -.16, 0), (0, .16, 0)], .034, 14, c=STEEL), [rbox(.13, .020, .60, .008, 1, RED).move(0, s * .095, -.24) for s in (-1, 1)], lathe([(.19, 0), (.19, .01), (.17, .018), (0, .018)], 24, STEEL, 'steel').move(0, 0, G - z), [bolt((.15 * math.cos(b), .15 * math.sin(b), G - z + .018), (0, 0, 1), .012) for b in np.radians((45, 135, 225, 315))]]
    for s in (-1, 1): q.append(tube(np.c_[circle(.17, fine(24, 8), s * 1.50), np.full(fine(24, 8), G - z + .02)], .055, 12, True, c=DARK, kind='rubber'))   # half-sunk tyres soften the landing
    return each(q, lambda p: p.turn(a).move(*SEESAW, z))


def dome():
    """A climbing dome: the edges of a finely divided icosahedron, green bars and yellow joints."""
    f = (1 + 5 ** .5) / 2; V = np.array([(-1, f, 0), (1, f, 0), (-1, -f, 0), (1, -f, 0), (0, -1, f), (0, 1, f), (0, -1, -f), (0, 1, -f), (f, 0, -1), (f, 0, 1), (-f, 0, -1), (-f, 0, 1)]) / math.hypot(1, f); M = np.array(Vector(V[5].tolist()).rotation_difference(Vector((0, 0, 1))).to_matrix()); V = V @ M.T; near = [(i, j) for i in range(12) for j in range(i) if np.linalg.norm(V[i] - V[j]) < 1.2]
    tri = [(i, j, k) for i in range(12) for j in range(i) for k in range(j) if all(p in near for p in ((i, j), (i, k), (j, k)))]; pts, edges = {}, set(); key = lambda p: tuple(np.round(p / np.linalg.norm(p), 4) + 0.)
    for t in tri: a, b, c = V[list(t)]; ab, bc, ca = map(key, (a + b, b + c, c + a)); a, b, c = map(key, (a, b, c)); edges |= {tuple(sorted(e)) for e in ((a, ab), (ab, b), (b, bc), (bc, c), (c, ca), (ca, a), (ab, bc), (bc, ca), (ca, ab))}
    r = 1.12; low = -.02; edges = [e for e in edges if min(e[0][2], e[1][2]) > low]; keep = {p for e in edges for p in e}; out = [tube([np.array(a) * r, np.array(b) * r], .0155, 10, cap=False, c=LEAF, kind='gloss') for a, b in sorted(edges)]
    for p in sorted(keep): q = np.array(p); out.append(only(1, lambda: ball(.032, 12, 8, YELLOW, 'plastic').move(*(q * r)))); out.append(lathe([(.075, 0), (.072, .01), (.03, .03), (.02, .05)], 14, GREY, 'plastic').move(q[0] * r, q[1] * r, 0) if p[2] < .05 else None)
    return each(out, lambda p: p.turn(11).move(*DOME, G + .012))


def spring(): return [coil(.085, .0115, .33, 6, 8, 14, DARK, 'gloss').move(0, 0, G + .02), lathe([(.155, 0), (.155, .012), (.145, .018), (0, .018)], 24, STEEL, 'steel').move(0, 0, G), only(2, lambda: [bolt((.125 * math.cos(b), .125 * math.sin(b), G + .018), (0, 0, 1), .011) for b in np.radians((45, 135, 225, 315))]), rbox(.36, .20, .02, .006, 1, STEEL, 'steel').move(0, 0, G + .355)]


def rider(kind):
    """A board in the shape of an animal (or a car) on both sides of a seat, on a steel spring. Looks along x."""
    up = lambda p, y: p.turn(90, 'X').move(0, y, 0)
    if kind == 'elephant':
        body = smooth([(-.38, .17), (-.35, .02), (-.33, -.17), (-.20, -.18), (-.17, -.05), (-.02, -.03), (.13, -.06), (.15, -.18), (.28, -.17), (.31, .02), (.37, .06), (.43, .00), (.50, -.08), (.60, -.07), (.62, .02), (.57, .01), (.53, .01), (.52, .11), (.50, .26), (.42, .40), (.29, .45), (.17, .40), (.10, .29), (-.05, .24), (-.20, .27), (-.32, .26)], 96)
        ear = smooth([(-.02, .13), (.10, .15), (.13, .01), (.06, -.13), (-.06, -.11), (-.11, .03)], 30); c, c2 = rgb('#5f86b8'), rgb('#e88aa8'); skin = [(ear, c2, .24, .24, 1), (circle(.021, 14), WHITE, .40, .30, 1), (circle(.010, 10), DARK, .407, .30, 2)] + [(circle(.022, 10), WHITE, x, -.135, 1) for x in (-.30, -.235, .185, .245)]; hx, hz = .16, .47
    else:
        body = smooth([(-.52, -.02), (-.42, -.09), (.0, -.09), (.44, -.09), (.54, -.02), (.53, .10), (.40, .17), (.22, .20), (.13, .30), (.02, .33), (-.05, .24), (-.22, .20), (-.36, .22), (-.50, .20), (-.55, .08)], 80); c = RED; skin = [(circle(.115, 28), DARK, x, -.08, 1) for x in (-.30, .31)] + [(circle(.060, 20), YELLOW, x, -.08, 2) for x in (-.30, .31)] + [(circle(.035, 14), WHITE, .47, .07, 1), (rrect(.42, .035, .015), WHITE, .0, .02, 1), (circle(.075, 24), WHITE, .0, .11, 1), (star(.062), BLUE, .0, .11, 2)]; hx, hz = .20, .39
    out = spring(); z = .62; y = .135
    for s in (-1, 1):
        out.append(up(plate(body, (), .019, .004, 2, c, 'plastic'), s * y))
        out += [up(plate(q, (), .012 * layer, .0015, 1, col_, 'plastic'), 0).move(x, s * (y + .0095), h) for q, col_, x, h, layer in skin if shapes.LEVEL or np.ptp(q) > .2]
        out.append(tube([(hx - .02, s * .13, hz - .06), (hx, s * .29, hz)], .014, 10, c=STEEL)); out.append(tube([(hx - .008, s * .19, hz - .036), (hx, s * .295, hz + .001)], .020, 10, c=DARK, kind='rubber'))
        out.append(tube([(.10, s * .13, -.12), (.10, s * .30, -.12)], .015, 10, c=STEEL)); out.append(rbox(.09, .13, .018, .006, 1, DARK, 'rubber').move(.10, s * .235, -.10))
    out += [rbox(.30, .25, .035, .014, 2, YELLOW, 'plastic').move(-.12, 0, .215 if kind == 'car' else .24), rbox(.035, .25, .20, .014, 2, YELLOW, 'plastic').turn(-12, 'Y').move(-.29, 0, .30), rbox(.34, .25, .03, .01, 1, STEEL, 'steel').move(0, 0, -.045)]
    k = len(group(spring())); g = group(out); each(g[k:], lambda p: p.move(0, 0, z)); x, y, a = RIDERS[kind]
    return each(g, lambda p: p.turn(a).move(x, y, 0))


# ---------------------------------------------------------------- small things
def toadstool(x, y, h, r, seed=0):
    R = np.random.default_rng(seed); k = h * .55; cap = [(r * .42, 0), (r * .92, -.012), (r, .01), (r * .985, .04), (r * .87, k * .42), (r * .62, k * .72), (r * .32, k * .92), (0, k)]; out = [lathe([(r * .55, 0), (r * .50, .02), (r * .36, .07), (r * .33, h - k)], 18, WHITE, 'plastic'), lathe(cap, 26, RED, 'plastic').move(0, 0, h - k)]
    for i in range(9 if shapes.LEVEL else 0):
        t = (.22, .55, .55, .55, .55, .84, .84, .84, .84)[i]; a = i * 2.4 + R.uniform(-.2, .2); q = np.interp(t, np.linspace(0, 1, 5), [k, k * .92, k * .72, k * .42, .04]); w = np.interp(t, np.linspace(0, 1, 5), [0, r * .32, r * .62, r * .87, r * .985]); p = V3(w * math.cos(a), w * math.sin(a), h - k + q); d = V3(p[0] * k / r, p[1] * k / r, (q + .02) * r / k + .02); out.append(lathe([(.030 * (1 - .4 * t) + .008, -.004), (.026 * (1 - .4 * t) + .006, .004), (0, .007)], 12, WHITE, 'plastic').at(on(p, d / np.linalg.norm(d))))
    return each(out, lambda p: p.move(x, y, G))


def pencil(x, y, h, r, c):
    """A post like a crayon."""
    tip = lathe([(r * .30, h + r * 2.4), (0, h + r * 3.4)], 12, c, 'gloss'); w = lathe([(r * 1.004, h - .002), (r * .30, h + r * 2.405)], 18, rgb('#dcb27c'), 'wood', 60)
    return each([lathe([(r * 1.7, 0), (r * 1.6, .015), (r * 1.05, .03)], 14, GREY, 'plastic'), lathe([(r, 0), (r, h)], 6, c, 'gloss', 20), w, tip, only(1, lambda: lathe([(r * 1.03, h - .16), (r * 1.03, h - .11)], 18, WHITE, 'gloss'))], lambda p: p.move(x, y, .12))


def entrance():
    """Crayons along the side of the road, and the arch one walks in through."""
    out = []; cols = (RED, YELLOW, GREEN, BLUE, ORANGE, PURPLE, SKY); gate = -10.5; half = 9.6; r = 7.25; k = 0
    for a in np.arange(-56, 34, 6.6):
        if abs(a - gate) < half + 1.5: continue
        out.append(pencil(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), .72, .062, cols[k % 7])); k += 1
    q = [pencil(s * 1.24, 0, 2.28, .085, c) for s, c in ((-1, BLUE), (1, RED))]; n = 21; t = np.linspace(-1, 1, n); up_ = np.c_[t * 1.36, 2.72 + .30 * (1 - t * t)]; lo = np.c_[t * 1.36, 2.36 + .22 * (1 - t * t)]; board = np.r_[lo, up_[::-1]]
    q.append(plate(board, (), .030, .006, 1, WHITE, 'gloss').turn(90, 'X')); q.append(only(1, lambda: [tube(np.c_[l[:, 0], np.full(n, y), l[:, 1]], .016, 8, c=BLUE, kind='gloss') for l in (lo, up_) for y in (0,)]))
    word = "CHILDREN'S PARK"; w = np.array([.62 if ch == ' ' else .34 if ch in "'I" else 1.06 if ch == 'P' else 1.0 for ch in word]); s = (np.cumsum(w) - w / 2) / w.sum() * 2 - 1
    for side in (1, -1):
        for ch, u, i in zip(word, s, range(20)):
            if ch == ' ': continue
            u = u * .90; z = 2.54 + .26 * (1 - u * u) + (.07 if ch == "'" else 0); p = letters(ch, .225, .014, c=(RED, BLUE, GREEN, ORANGE, PURPLE)[i % 5], kind='gloss')
            if p: q.append(p.turn(math.degrees(-math.atan(.52 * u / 1.36))).turn(90, 'X').move(u * 1.36, -.020, z).turn(0 if side > 0 else 180))
    q += [plate(flower(.15, 6, .22), (), .03, .006, 1, YELLOW, 'plastic').turn(90, 'X').move(0, 0, 3.09), only(1, lambda: [plate(circle(.055, 18), (), .05, .006, 1, ORANGE, 'plastic').turn(90, 'X').move(0, 0, 3.09)])]
    a = math.radians(gate); each(q, lambda p: p.turn(gate + 90).move(r * math.cos(a), r * math.sin(a), 0))
    return out + q


def wheel(r, w=.03, c=DARK, hub=WHITE): return [tube(np.c_[circle(r - w * .5, 24), np.zeros(24)], w * .5, 10, True, c=c, kind='rubber'), lathe([(0, -w * .3), (r * .42, -w * .32), (r - w, -w * .18), (r - w, w * .18), (r * .42, w * .32), (0, w * .3)], 16, hub, 'plastic')]


def scooter(x, y, yaw, c=SKY, lying=0):
    """A child's kick scooter on its stand."""
    q = [plate(rrect(.36, .11, .045), (), .022, .006, 1, c, 'plastic').move(.0, 0, .075), only(2, lambda: plate(rrect(.27, .075, .03), (), .004, .001, 1, DARK, 'rubber').move(0, 0, .088)), each(wheel(.055, .026), lambda p: p.turn(90, 'X').move(-.23, 0, .055)), each(wheel(.065, .028), lambda p: p.turn(90, 'X').move(.29, 0, .065)), tube(bend([(.17, 0, .075), (.24, 0, .11), (.265, 0, .20)], .04, 4), .016, 10, c=c, kind='gloss'), tube([(.29, 0, .065), (.225, 0, .66)], .014, 10, c=STEEL), tube([(.225, -.15, .66), (.225, .15, .66)], .011, 10, c=STEEL), [tube([(.225, s * .08, .66), (.225, s * .165, .66)], .016, 10, c=RED, kind='rubber') for s in (-1, 1)]]
    return each(q, lambda p: p.turn(lying, 'X').move(0, 0, .02 if lying else 0).turn(yaw).move(x, y, G))


def bucket(x, y):
    r = lathe([(.0, .004), (.062, .004), (.066, .01), (.088, .145), (.096, .150), (.096, .158), (.086, .158), (.080, .148), (.060, .014), (0, .012)], 20, BLUE, 'plastic'); t = np.radians(np.linspace(0, 180, 13)); h = tube(np.c_[.093 * np.cos(t), .05 * np.sin(t) + .02, .15 + .07 * np.sin(t)], .004, 6, c=WHITE, kind='plastic')
    spade = [tube([(0, 0, 0), (.15, 0, 0)], .008, 8, c=RED, kind='plastic'), plate(smooth([(.13, -.035), (.20, -.04), (.25, 0), (.20, .04), (.13, .035)], 20), (), .006, .002, 1, RED, 'plastic'), tube([(0, -.03, 0), (0, .03, 0)], .008, 8, c=RED, kind='plastic')]
    return each([r, h] + each(spade, lambda p: p.turn(40).move(.17, -.10, .010)), lambda p: p.move(x, y, G))


def sandals(x, y, yaw, c, k=1.):
    """A pair of small sandals left on the floor."""
    sole = smooth([(-.075, -.022), (-.03, -.020), (.03, -.030), (.07, -.026), (.085, .004), (.05, .030), (-.02, .022), (-.075, .022), (-.088, 0)], 26); out = []
    for s in (-1, 1): t = np.linspace(-1, 1, 9); out += each([plate(sole * [1, s], (), .014, .004, 1, c, 'rubber').move(0, 0, .009), tube(np.c_[np.interp(np.abs(t), [0, 1], [.055, .0]), t * .027, .018 + .022 * (1 - t ** 2)], .0045, 6, c=WHITE, kind='rubber')], lambda p: p.turn(s * 9 + (22 if s > 0 else 0)).move(.0 if s < 0 else .03, s * .045, 0))
    return each(out, lambda p: p.scale(k).turn(yaw).move(x, y, G))


def rucksack(x, y, z, yaw, c, c2):
    """A school bag leaning somewhere."""
    q = [rbox(.17, .28, .36, .07, 3, c, 'cloth').move(0, 0, .18), rbox(.07, .22, .17, .03, 2, c2, 'cloth').move(.105, 0, .115), tube(bend([(.02, -.04, .355), (.02, -.035, .40), (.02, .035, .40), (.02, .04, .355)], .03, 3), .008, 6, c=c2, kind='cloth'), only(2, lambda: tube([(.088, -.10, .24), (.095, 0, .255), (.088, .10, .24)], .004, 6, c=STEEL)), [tube(curve([(-.08, s * .08, .33), (-.13, s * .10, .22), (-.12, s * .11, .10), (-.075, s * .11, .04)], 12), .015, 6, c=c2, kind='cloth', flat=(1, .35)) for s in (-1, 1)]]
    return each(q, lambda p: p.turn(-10, 'Y').turn(yaw).move(x, y, z))


def pram(x, y, yaw, c=rgb('#2e5f74'), c2=rgb('#d8cdb8')):
    """A pushchair: tubes, four wheels, a fabric seat with a hood, a basket."""
    q = []
    for s in (-1, 1): q += [each(wheel(.085, .034), lambda p: p.turn(90, 'X').move(.36, s * .21, .085)), each(wheel(.115, .036), lambda p: p.turn(90, 'X').move(-.30, s * .235, .115)), tube(bend([(.36, s * .19, .10), (.10, s * .19, .46), (-.28, s * .19, .84), (-.44, s * .17, .98)], .12, 5), .0125, 10, c=STEEL), tube([(-.30, s * .215, .115), (.10, s * .19, .50)], .0115, 10, c=STEEL)]
    q += [tube(bend([(-.44, -.17, .98), (-.485, -.13, 1.01), (-.485, .13, 1.01), (-.44, .17, .98)], .04, 4), .017, 10, c=DARK, kind='rubber'), tube([(-.30, -.23, .115), (-.30, .23, .115)], .009, 8, c=STEEL), tube([(.10, -.19, .46), (.10, .19, .46)], .010, 8, c=STEEL)]
    line = bend([(.40, 0, .27), (.27, 0, .30), (.20, 0, .47), (-.06, 0, .45), (-.27, 0, .92)], .08, 6); w = np.linspace(-1, 1, fine(9)); P = np.array([[p + V3(0, v * .175, .045 * v ** 4) for v in w] for p in line]); q.append(slab(P, .022, c, 'cloth', 60))
    a = np.radians(np.linspace(5, 118, fine(12))); b = np.linspace(-1, 1, fine(11)); hood = np.array([[(-.13 - .30 * math.cos(t + .25) * (1 - .10 * v * v) + .0, v * .185, .78 + .30 * math.sin(t + .25) * (1 - .32 * abs(v) ** 4) - .02 * v * v) for v in b] for t in a]); q.append(sheet(hood, c)); q += [tube(hood[i], .006, 6, c=c2, kind='cloth') for i in (0, -1)]
    q.append(rbox(.42, .32, .11, .03, 2, c, 'cloth').move(-.06, 0, .20)); q.append(only(1, lambda: rbox(.26, .28, .05, .02, 2, c2, 'cloth').turn(-60, 'Y').move(-.16, 0, .66)))
    return each(q, lambda p: p.turn(yaw).move(x, y, G))


def bin_(x, y, yaw, c=GREEN, z=G):
    """A litter bin with a hood."""
    q = [lathe([(.17, 0), (.19, .02), (.20, .05), (.20, .62), (.207, .63), (.207, .66), (.19, .665)], 28, c, 'plastic'), lathe([(.207, .86), (.207, .885), (.19, .93), (.12, .975), (0, .99)], 28, DARK, 'plastic'), [tube([(.18 * math.cos(a), .18 * math.sin(a), .62), (.18 * math.cos(a), .18 * math.sin(a), .88)], .012, 8, c=STEEL) for a in np.radians((60, 180, 300))], only(1, lambda: [plate(circle(.075, 24), (), .008, .002, 1, WHITE, 'plastic').turn(90, 'Y').turn(0).move(.198, 0, .38), lathe([(.2015, .54), (.2045, .543), (.2045, .575), (.2015, .578)], 28, WHITE, 'plastic')]), lathe([(0, .5), (.18, .5), (.195, .66)], 20, DARK, 'dark')]
    return each(q, lambda p: p.turn(yaw).move(x, y, z))


def balloons(p, seed, n=6, h=1.1):
    """A bunch of balloons on strings, tied to something at p."""
    R = np.random.default_rng(seed); out = []; cols = (RED, YELLOW, SKY, GREEN, ORANGE, WHITE, PURPLE); p = np.asarray(p, float)
    for i in range(n if shapes.LEVEL else 4):
        a = i * 2.399 + R.uniform(-.3, .3); w = .17 * math.sqrt(i + .4); q = p + [w * math.cos(a) + .10, w * math.sin(a) + .05, h - .16 * w / .17 * .5 + R.uniform(-.06, .06)]; r = R.uniform(.115, .14); d = (q - p) / np.linalg.norm(q - p); b = lathe([(.004, -.020), (.012, -.016), (.006, 0), (.02, .012), (r * .55, r * .42), (r * .88, r * .92), (r, r * 1.35), (r * .93, r * 1.80), (r * .68, r * 2.18), (r * .33, r * 2.40), (0, r * 2.46)], 20, cols[(i + seed) % 7], 'gloss', 60)
        out += [b.at(on(q, d)), only(1, lambda: tube(curve([p, (p + q) / 2 + [.02 * math.sin(i), .02, 0], q], 8), .0016, 3, c=WHITE, kind='cloth'))]
    return out


def still():
    a = math.radians(-10.5); gate = V3(7.25 * math.cos(a), 7.25 * math.sin(a), 0); t = V3(-math.sin(a), math.cos(a), 0)
    return [tower(), slide((T[0], T[1] - .67, 0), -90, .50, 1, ORANGE), slide((T[0] + .67, T[1], 0), 0, .50, 2, YELLOW, wave=1), climb(), tunnel(), flag('slender', swings(), dome(), entrance()), seesaw(), rider('elephant'), rider('car'), [toadstool(*q, seed=i) for i, q in enumerate(((2.55, 1.05, .34, .19), (3.25, .62, .46, .22), (4.05, .85, .38, .20), (4.62, 1.45, .28, .17)))],
            only(1, lambda: [scooter(.55, 5.35, 200), scooter(-3.9, 4.35, 60, RED, 78), bucket(-4.35, .15), sandals(-.95, 4.75, 100, rgb('#e2508c')), sandals(-1.02, -1.30, 160, BLUE, 1.15), sandals(-3.05, 3.65, 30, GREEN), rucksack(-5.05, 5.05, .12, -40, RED, DARK), rucksack(-5.35, 4.72, .12, -48, PURPLE, SKY)]), only(1, lambda: pram(-1.05, -5.75, 65)), bin_(5.35, 5.35, 225, GREEN, .12), flag('slender', balloons(gate - t * 1.24 + [0, 0, 2.35], 1), balloons(gate + t * 1.24 + [0, 0, 2.35], 4))]


def build(): return {k: group(f()) for k, f in (('still', still), ('swing0', lambda: seat(0)), ('swing1', lambda: seat(1)), ('round', carousel))}
