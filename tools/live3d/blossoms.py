"""Four marigolds and four roses from the front, for the garlands seen from close by (src/hero/blossoms.js) -> out/tex/blossoms.webp
512 x 256 px, one blossom per 128 px: grey = square root of the brightness (0.385 on average, the colour comes from the page), alpha = outline."""
from live_paths import *
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter
Q = 640; CELL = 128                      # drawn five times as large


def petal(R, at, ang, long, wide, frill, lobes):
    """Outline of a petal whose tip points in the direction ang; at = middle of its tip."""
    t = np.linspace(-1, 1, 41); edge = np.sqrt(np.clip(1 - np.abs(t) ** 2.6, 0, 1)) * (1 + frill * np.sin(t * math.pi * lobes + R.uniform(0, 6)) + R.normal(0, frill * .25, 41)); x = np.r_[t * wide, .28 * wide, -.28 * wide]; y = np.r_[edge * long * .5, -long, -long]
    c, s = math.cos(ang - math.pi / 2), math.sin(ang - math.pi / 2); return np.c_[at[0] + c * x - s * y, at[1] + s * x + c * y]


def paint(petals, veins, shade, soft):
    """petals = [(outline, brightness at the tip, at the foot, tip, direction)] from the back to the front; every one throws a soft shadow on those behind it."""
    L = np.zeros((Q, Q)); A = np.zeros((Q, Q)); yy, xx = np.mgrid[0:Q, 0:Q]; X = (xx + .5) / Q * 2 - 1; Y = (yy + .5) / Q * 2 - 1
    for P, tip, foot, at, ang, long in petals:
        q = (P + 1) / 2 * Q; x0, y0 = np.maximum(np.floor(q.min(0) - 14).astype(int), 0); x1, y1 = np.minimum(np.ceil(q.max(0) + 14).astype(int), Q)
        if x1 <= x0 or y1 <= y0: continue
        im = Image.new('L', ((x1 - x0) * 2, (y1 - y0) * 2)); ImageDraw.Draw(im).polygon([tuple(p) for p in (q - [x0, y0]) * 2], fill=255); m = np.asarray(im.resize((x1 - x0, y1 - y0), Image.BOX), float) / 255; i = np.s_[y0:y1, x0:x1]
        L[i] *= 1 - shade * gaussian_filter(m, soft) * (1 - m); t = ((X[i] - at[0]) * math.cos(ang) + (Y[i] - at[1]) * math.sin(ang)) / long; u = ((Y[i] - at[1]) * math.cos(ang) - (X[i] - at[0]) * math.sin(ang)) / long
        v = foot + (tip - foot) * np.clip(1 + t * 1.15, 0, 1) ** 1.3; v = v * (1 + veins * np.sin(u * 46 + at[0] * 40)) * (1 - .20 * np.clip(np.abs(u) * 1.6, 0, 1)); L[i] = L[i] * (1 - m) + v * m; A[i] = np.maximum(A[i], m)
    return L, A


def marigold(R):
    n = 190; out = []
    for i in range(n):
        k = 1 - i / n; r = .80 * k ** .55; a = i * 2.39996 + R.normal(0, .16); at = np.array([math.cos(a), math.sin(a)]) * r * R.uniform(.93, 1.05); size = .15 + .13 * k
        out.append((petal(R, at, a + R.normal(0, .22), size * 1.25, size * R.uniform(.62, .86), .16, R.choice([2, 3])), R.uniform(.70, 1.10), .10 + .08 * (1 - k), at, a, size * 1.35))
    return paint(out, .10, .80, 7)


def rose(R):
    out = []; a = R.uniform(0, 6)
    for i, (r, size) in enumerate([(.62, .56)] * 6 + [(.50, .50)] * 6 + [(.37, .42)] * 5 + [(.25, .33)] * 5 + [(.14, .24)] * 4 + [(.06, .15)] * 3):
        a += 2.39996 * .47 + R.normal(0, .12); at = np.array([math.cos(a), math.sin(a)]) * r * R.uniform(.94, 1.06); out.append((petal(R, at, a + R.normal(0, .10), size * .72, size * R.uniform(.92, 1.10), .035, 1.5), R.uniform(.80, 1.06), .10, at, a, size * .95))
    return paint(out, 0, .95, 11)


if __name__ == '__main__':
    sheet = np.zeros((2 * CELL, 4 * CELL, 2))
    for row, kind in enumerate((marigold, rose)):
        for c in range(4):
            L, A = kind(np.random.default_rng(10 * row + c)); L *= .385 / (L[A > .5].mean()); k = Q // CELL; a = A.reshape(CELL, k, CELL, k).mean((1, 3)); l = (L * A).reshape(CELL, k, CELL, k).mean((1, 3)) / np.maximum(a, 1e-3)
            i = distance_transform_edt(a < .4, return_indices=True)[1]; l = l[i[0], i[1]]; sheet[row * CELL:(row + 1) * CELL, c * CELL:(c + 1) * CELL] = np.stack([np.sqrt(np.clip(l, 0, 1)), a], -1)
    g = np.round(sheet * 255).astype('u1'); f = LIVE + 'out/tex/blossoms.webp'; Image.fromarray(np.dstack([g[..., 0]] * 3 + [g[..., 1]]), 'RGBA').save(f, quality=84, method=6, alpha_quality=85, exact=True); print('blossoms', g.shape, os.path.getsize(f) // 1024, 'KB')
