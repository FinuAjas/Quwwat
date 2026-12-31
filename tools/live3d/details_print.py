"""Draws everything that is woven or printed at the wedding stage on one sheet: the couple's carpet, the runner, a damask cloth, the carpet of
petals (pookalam) and the board that welcomes the guests. The places on the sheet are in details_stage.SHEET. -> out/details-print.png"""
from live_paths import *
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, Q = 2048, 1024, 3        # size of the sheet, and how much finer things are drawn
CRIMSON, WINE, GOLD, CREAM, NAVY, GREEN, ROSE, IVORY = (150, 22, 36), (92, 13, 26), (203, 155, 76), (236, 221, 190), (31, 44, 84), (74, 100, 58), (212, 118, 116), (240, 230, 211)
rng = np.random.default_rng(5)
xy = lambda x, y, a, r: (x + r * math.cos(a), y + r * math.sin(a))


class Sheet:
    """A drawing whose left half is mirrored to the right (and its upper half downwards)."""
    def __init__(s, w, h, back): s.w, s.h = w * Q, h * Q; s.im = Image.new('RGB', (s.w, s.h), back); s.d = ImageDraw.Draw(s.im)
    def poly(s, P, c): s.d.polygon([(x * Q, y * Q) for x, y in P], fill=c)
    def line(s, P, c, w): s.d.line([(x * Q, y * Q) for x, y in P], fill=c, width=max(1, int(w * Q)), joint='curve')
    def box(s, x0, y0, x1, y1, c): s.d.rectangle([x0 * Q, y0 * Q, x1 * Q, y1 * Q], fill=c)
    def disc(s, x, y, r, c): s.d.ellipse([(x - r) * Q, (y - r) * Q, (x + r) * Q, (y + r) * Q], fill=c)
    def petal(s, x, y, a, l, w, c): t = np.linspace(0, math.pi, 9); L = l * (1 - np.cos(t)) / 2; B = w * np.sin(t) ** .8; P = np.r_[np.c_[L, B], np.c_[L, -B][::-1]]; ca, sa = math.cos(a), math.sin(a); s.poly([(x + p * ca - q * sa, y + p * sa + q * ca) for p, q in P], c)
    def rose(s, x, y, r, cols, n=8, a0=0., heart=GOLD):
        """A blossom of several rings of petals."""
        for k, c in enumerate(cols):
            q = r * (1 - k / len(cols) * .92)
            for i in range(n): s.petal(x, y, a0 + (i + .5 * (k % 2)) * 2 * math.pi / n, q, q * 1.9 / n * 1.15, c)
        s.disc(x, y, r * .13, heart)
    def vine(s, P, c, w, leaf=None, size=8, gap=16):
        """A tendril with leaves on both sides."""
        P = np.asarray(P, float); s.line(P, c, w); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        for i, t in enumerate(np.arange(gap * .5, d[-1], gap)): x, y = np.interp(t, d, P[:, 0]), np.interp(t, d, P[:, 1]); x2, y2 = np.interp(t + 1, d, P[:, 0]), np.interp(t + 1, d, P[:, 1]); s.petal(x, y, math.atan2(y2 - y, x2 - x) + (.9 if i % 2 else -.9), size, size * .26, leaf or c)
    def mirror(s, x=True, y=True):
        a = np.array(s.im); w, h = s.w // 2, s.h // 2
        if x: a[:, s.w - w:] = a[:, :w][:, ::-1]
        if y: a[s.h - h:] = a[:h][::-1]
        s.im = Image.fromarray(a); s.d = ImageDraw.Draw(s.im)
    def done(s, wool=.05): a = np.asarray(s.im.resize((s.w // Q, s.h // Q), Image.LANCZOS), float); h, w = a.shape[:2]; n = rng.normal(0, 1, (h, w)); n = n + np.asarray(Image.fromarray(rng.normal(0, 1, (h // 8 + 1, w // 8 + 1)).astype('f4')).resize((w, h), Image.BICUBIC)) * .7; return np.clip(a * (1 + wool * n[..., None]), 0, 255)


def spiral(x, y, a, r, turns=1.1, s=1, n=26): t = np.linspace(0, 1, n); q = r * (1 - .86 * t); b = a + s * t * turns * 2 * math.pi; cx, cy = x + r * math.cos(a + math.pi), y + r * math.sin(a + math.pi); return np.c_[cx + q * np.cos(b), cy + q * np.sin(b)]


def rug(w, h):
    s = Sheet(w, h, WINE); cx, cy = w / 2, h / 2; bands = [(0, WINE), (9, GOLD), (13, NAVY), (17, CRIMSON), (58, GOLD), (61, NAVY), (76, GOLD), (79, CRIMSON)]
    for e, c in bands: s.box(e, e, w - e, h - e, c)
    mid = 37.5
    for along, fixed in ((np.arange(mid, cx + 40, 42), None), (None, np.arange(mid, cy + 40, 42.2))):   # the wide border: blossoms joined by a wave of leaves
        for i, t in enumerate(along if along is not None else fixed): x, y = (t, mid) if along is not None else (mid, t); s.rose(x, y, 15.5, (CREAM, ROSE, GOLD) if i % 2 else (GOLD, NAVY, CREAM), 8)
    t = np.linspace(0, cx + 30, 160); s.vine(np.c_[t + mid, mid + 15 * np.sin(t / 42 * math.pi)], GREEN, 1.6, GREEN, 10, 13); t = np.linspace(0, cy + 30, 220); s.vine(np.c_[mid + 15 * np.sin(t / 42.2 * math.pi), t + mid], GREEN, 1.6, GREEN, 10, 13)
    for i, t in enumerate(np.arange(mid, cx + 40, 42)): s.rose(t, mid, 14, (CREAM, ROSE, GOLD) if i % 2 else (GOLD, NAVY, CREAM), 8)
    for i, t in enumerate(np.arange(mid, cy + 40, 42.2)): s.rose(mid, t, 14, (CREAM, ROSE, GOLD) if i % 2 else (GOLD, NAVY, CREAM), 8)
    for t in np.arange(68.5, cx + 9, 11): s.poly([(t - 4, 68.5), (t, 64), (t + 4, 68.5), (t, 73)], GOLD)
    for t in np.arange(68.5, cy + 9, 11): s.poly([(68.5, t - 4), (64, t), (68.5, t + 4), (73, t)], GOLD)
    P = [(x, y) for y in range(118, int(cy) + 60, 84) for x in range(118, int(cx) + 60, 84)]   # the field: tendrils and small blossoms
    for i, (x, y) in enumerate(P):
        for k in range(4): a = k * math.pi / 2 + .5; s.vine(spiral(x + 26 * math.cos(a), y + 26 * math.sin(a), a, 15, .95, 1 if k % 2 else -1), GREEN if (i + k) % 3 else GOLD, 1.5, GREEN, 7.5, 9.5)
        s.rose(x, y, 14, (CREAM, ROSE, CRIMSON) if (i % 2) else (GOLD, CREAM, NAVY), 6 if i % 2 else 8, .3); s.rose(x + 42, y + 42, 8, (ROSE, CREAM), 6)
    lobe = lambda r, sy, n, amp: [(cx + r * (1 + amp * abs(math.cos(n * t / 2)) - amp) * math.cos(t), cy + r * sy * (1 + amp * abs(math.cos(n * t / 2)) - amp) * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 400)]
    for r, c in ((226, GOLD), (221, NAVY), (176, GOLD), (172, CREAM), (126, GOLD), (122, WINE)): s.poly(lobe(r, 1.36, 16, .10), c)   # the medallion in the middle
    for i in range(32): a = (i + .5) * 2 * math.pi / 32; x, y = cx + 196 * math.cos(a), cy + 196 * 1.36 * math.sin(a); s.rose(x, y, 11, (CREAM, ROSE) if i % 2 else (GOLD, CRIMSON), 6, a)
    for i in range(24): a = i * 2 * math.pi / 24; x, y = cx + 146 * math.cos(a), cy + 146 * 1.36 * math.sin(a); s.rose(x, y, 14, (CRIMSON, ROSE, GOLD) if i % 2 else (NAVY, GOLD, CREAM), 8, a)
    for i in range(16): a = i * math.pi / 8; s.vine(spiral(cx + 92 * math.cos(a), cy + 92 * 1.36 * math.sin(a), a, 13, .9, 1 if i % 2 else -1), GOLD, 1.6, GREEN, 8, 9)
    s.rose(cx, cy, 74, (GOLD, CREAM, ROSE, CRIMSON, GOLD), 12); r = 150   # the corners
    q = lambda r: [(79, 79), (79 + r, 79)] + [(79 + (r - 9 * abs(math.sin(k * 4))) * math.cos(k), 79 + (r - 9 * abs(math.sin(k * 4))) * math.sin(k)) for k in np.linspace(0, math.pi / 2, 60)] + [(79, 79 + r)]; s.poly(q(r), GOLD); s.poly(q(r - 5), NAVY); s.rose(79 + 52, 79 + 52, 34, (CREAM, ROSE, CRIMSON, GOLD), 10)
    for k in np.linspace(.12, math.pi / 2 - .12, 5): s.rose(79 + 117 * math.cos(k), 79 + 117 * math.sin(k), 13, (GOLD, CRIMSON, CREAM), 7, k)
    s.mirror(); return s.done(.055)


def runner(w, h):
    s = Sheet(w, h, WINE); c = w / 2
    for e, col in ((6, GOLD), (12, WINE), (52, GOLD), (57, (165, 24, 38))): s.box(e, -5, w - e, h + 5, col)
    n = 10; g = h / n
    for i in range(-1, n + 1): y = (i + .5) * g; s.poly([(32 - 13, y), (32, y - g * .36), (32 + 13, y), (32, y + g * .36)], GOLD); s.poly([(32 - 7, y), (32, y - g * .19), (32 + 7, y), (32, y + g * .19)], CRIMSON); s.disc(32, y + g / 2, 3.2, CREAM)
    for j in range(-1, 5):
        for i in range(3): y = (j + (.5 if i % 2 else 0)) * h / 4 + h / 8; x = 57 + (c - 57) * (i + .5) / 2.5; s.rose(x, y, 15, (GOLD, (165, 24, 38), GOLD), 8); [s.petal(x, y, a + math.pi / 4, 27, 3.4, GOLD) for a in np.arange(4) * math.pi / 2]; s.rose(x, y, 12, (CREAM, GOLD), 8)
    s.mirror(True, False); return s.done(.055)


def damask(w, h):
    s = Sheet(w, h, (238, 226, 204)); d = (213, 190, 150); e = (225, 207, 173)
    for x, y in ((0, 0), (w / 2, h / 2), (0, h), (w / 2, -h / 2), (w / 2, h * 1.5)):
        t = np.linspace(-1, 1, 60)
        for k in (-1, 1): s.line(np.c_[x + k * (w / 4) * (1 + np.cos(t * math.pi)) / 1.0 - k * w / 4 * 0, y + t * h / 2], d, 7); s.line(np.c_[x + k * (w / 4) * (1 + np.cos(t * math.pi)) * .86, y + t * h / 2 * .86], e, 3)
        s.rose(x, y, 74, (d, (238, 226, 204), d, e), 10, heart=d); [s.petal(x, y + k * 60, k * math.pi / 2, 92, 17, d) for k in (-1, 1)]; [s.vine(spiral(x + k * 88, y + m * 40, 0 if k > 0 else math.pi, 27, 1.0, k * m), d, 5, d, 22, 22) for k in (-1, 1) for m in (-1, 1)]
    s.mirror(); return s.done(.02)


def pookalam(n):
    """Thousands of petals laid out in rings."""
    w = n * 2; im = Image.new('RGB', (w, w), (60, 74, 30)); d = ImageDraw.Draw(im); OR, YE, WH, MA, PU, GR, RE = (232, 104, 14), (246, 180, 22), (242, 234, 218), (176, 20, 78), (98, 36, 110), (64, 104, 40), (186, 22, 26); R = w / 2
    def colour(r, a):
        k = lambda n_, p=0.: .5 + .5 * math.cos(a * n_ + p)
        if r > .94: return GR
        if r > .80: return OR if (r - .80) / .14 < .35 + .65 * k(16) else WH
        if r > .74: return MA
        if r > .50: return YE if r - .50 < .22 * k(8) ** .6 else (PU if r - .50 < .22 * k(8, math.pi) ** .7 else GR)
        if r > .45: return WH
        if r > .24: return RE if r - .24 < .20 * k(8, math.pi) ** .7 else OR
        if r > .19: return WH
        return YE if r > .09 else RE
    for _ in range(26000):
        a, r = rng.uniform(0, 2 * math.pi), math.sqrt(rng.random()) * .995; c = np.array(colour(r, a)) * rng.uniform(.70, 1.12); x, y = R + r * R * math.cos(a), R + r * R * math.sin(a); b, l, m = rng.uniform(0, 6.283), rng.uniform(7, 13), rng.uniform(3, 5.5); t = np.linspace(0, 2 * math.pi, 8, endpoint=False); d.polygon([(x + l * math.cos(q) * math.cos(b) - m * math.sin(q) * math.sin(b), y + l * math.cos(q) * math.sin(b) + m * math.sin(q) * math.cos(b)) for q in t], fill=tuple(int(v) for v in np.clip(c, 0, 255)))
    return np.asarray(im.resize((n, n), Image.LANCZOS), float)


def welcome(w, h):
    s = Sheet(w, h, (250, 244, 232)); s.line([(12, 12), (w - 12, 12), (w - 12, h - 12), (12, h - 12), (12, 12)], GOLD, 2.2); f = lambda size: ImageFont.truetype(os.path.join(REPO, 'Good Hope/logo/Fonts/DMSerifDisplay-Regular.ttf'), int(size * Q))
    def text(y, t, size, c): s.d.text((s.w / 2, y * Q), t, font=f(size), fill=c, anchor='mm')
    text(h * .43, 'Welcome', 52, (138, 28, 40)); text(h * .565, 'to our wedding', 24, (92, 74, 48)); s.line([(w * .34, h * .645), (w * .66, h * .645)], GOLD, 1.6); s.rose(w / 2, h * .645, 9, (ROSE, CREAM), 6)
    for cx, cy, m in ((38, 40, 1), (w - 40, h - 42, -1)):
        for i, (dx, dy, r) in enumerate(((0, 0, 25), (38, -5, 18), (-5, 40, 18), (66, -8, 11), (-8, 68, 11), (25, 27, 12))): [s.petal(cx + m * dx, cy + m * dy, a, r * 1.55, r * .34, GREEN) for a in np.arange(3) * 2.1 + i]
        for i, (dx, dy, r) in enumerate(((0, 0, 25), (38, -5, 18), (-5, 40, 18), (66, -8, 11), (-8, 68, 11), (25, 27, 12))): s.rose(cx + m * dx, cy + m * dy, r, ((190, 40, 58), ROSE, (232, 170, 160), CREAM) if i % 2 == 0 else (CREAM, (240, 200, 190), ROSE), 9, i)
    return s.done(.008)


if __name__ == '__main__':
    sys.path.insert(0, HERE); from details_stage import SHEET
    out = np.full((H, W, 3), 128.)
    for k, f in (('rug', rug), ('runner', runner), ('damask', damask), ('pookalam', lambda w, h: pookalam(w)), ('welcome', welcome)):
        u0, v0, u1, v1 = SHEET[k]; x0, x1, y0, y1 = round(u0 * W), round(u1 * W), round((1 - v1) * H), round((1 - v0) * H); p = f(x1 - x0, y1 - y0); e = 6
        a, b, c, d = max(0, y0 - e), min(H, y1 + e), max(0, x0 - e), min(W, x1 + e); out[a:b, c:d] = np.pad(p, ((y0 - a, b - y1), (x0 - c, d - x1), (0, 0)), 'edge')   # a few pixels more, so that nothing foreign shines in at the edges
    Image.fromarray(out.astype('u1')).save(LIVE + 'out/details-print.png'); print('print sheet', W, H)
