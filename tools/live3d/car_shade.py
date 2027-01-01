"""The shadow of a car on the move, worked out per pixel of the road (src/hero/ground.js): finds two rounded bodies per kind of car whose shadow has the outline of the real model's.

  python car_shade.py [suv|sedan|hatch ...]      reads raw/cars_lod.bin (cars_lod.mjs), prints the numbers for SHADES in src/hero/ground.js

Each body is a box with rounded edges: middle, half its size without the rounding, size of the rounding (left, up, ahead), in metres. What the sun cannot reach is
where its ray comes closer to the box than the rounding. Compared for 13 directions of driving, the sun as low as on the site (20 degrees)."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_fill_holes
from scipy.optimize import minimize
from live_paths import *

SUN = np.array([-207.2, 88.9, 129.5]); LOW = np.arctan2(SUN[1], np.hypot(SUN[0], SUN[2]))   # CONFIG.sun.position in src/hero/config.js
STEP, WAYS = .08, np.radians(np.arange(0, 181, 15)); DISC = np.hypot(*np.mgrid[-4:5, -4:5]) < 4.5   # the simplified car has no floor: slits of light up to 70 cm wide are closed


def model(kind):
    """Points (left, up, ahead) and triangles."""
    j, b = json.load(open(f'{LIVE}raw/cars_lod.json'))[kind + '1'], open(f'{LIVE}raw/cars_lod.bin', 'rb').read()
    return np.frombuffer(b, np.float32, j['pos'][1], j['pos'][0]).reshape(-1, 3)[:, [1, 2, 0]], np.frombuffer(b, np.uint32 if j.get('wide') else np.uint16, j['idx'][1], j['idx'][0]).reshape(-1, 3)


def truth(P, F):
    """Points on the ground around the car and whether they lie in its shadow, for every direction: (points, towards the sun, shadow)."""
    at, to, dark = [], [], []
    for a in WAYS:
        s = np.array([np.cos(LOW) * np.sin(a), np.sin(LOW), np.cos(LOW) * np.cos(a)]); q = P[:, [0, 2]] - s[[0, 2]] * (P[:, 1:2] / s[1]); lo = q.min(0) - .5; n = np.ceil((q.max(0) + .5 - lo) / STEP).astype(int)
        im = Image.new('L', tuple(n * 4)); d = ImageDraw.Draw(im); k = (q - lo) / STEP * 4
        for t in F: d.polygon([tuple(k[i]) for i in t], fill=255)
        im = binary_fill_holes(binary_closing(np.pad(np.asarray(im.resize(tuple(n), Image.BOX)) > 127, 9), DISC))[9:-9, 9:-9] * 1.0; x, z = np.meshgrid(lo[0] + (np.arange(n[0]) + .5) * STEP, lo[1] + (np.arange(n[1]) + .5) * STEP)
        at.append(np.stack([x, 0 * x, z], -1).reshape(-1, 3)); to.append(np.broadcast_to(s, at[-1].shape)); dark.append(im.ravel())
    return np.concatenate(at), np.concatenate(to), np.concatenate(dark)


def hides(p, d, c, h, r, soft=.05, steps=3):
    """The same as in the shader: how much of the sun a rounded box hides from the points p."""
    d = (d + 1e-4) / r; p = (p - c) / r; h = h / r; a, b = (-h - p) / d, (h - p) / d; t = np.clip((np.minimum(a, b).max(1) + np.maximum(a, b).min(1)) / 2, 0, 9)   # the middle of the way through the box, or past it
    for _ in range(steps):   # the place on the ray that is closest to the box: an axis counts as soon as the ray is at the face, or the search would jump to and fro across an edge
        v = p + d * t[:, None]; on = (np.abs(v) > h - 1e-3) * d; t = np.maximum(t - ((v - np.clip(v, -h, h)) * on).sum(-1) / np.maximum((on * on).sum(-1), 1e-3), 0)
    v = p + d * t[:, None]; v = v - np.clip(v, -h, h); k = np.sqrt((v * v).sum(-1)); far = (k - 1) * np.maximum(k, .5) / np.maximum(np.sqrt(((v / r) ** 2).sum(-1)), 1e-3)   # metres outside the rounded box
    e = np.clip(far / soft / 2 + .5, 0, 1); return 1 - e * e * (3 - 2 * e)


def unpack(x):
    """16 numbers -> two bodies: (middle, half size, rounding) each."""
    out = []
    for b in x.reshape(2, 8): r = np.maximum(b[5:8], .05); out.append((np.array([0, b[0], b[1]]), np.maximum(b[2:5], .01), r))
    return out


def shade(x, p, d):
    s = np.zeros(len(p))
    for c, h, r in unpack(x): s = np.maximum(s, hides(p, d, c, h, r))
    return s


if __name__ == '__main__':
    for kind in sys.argv[1:] or ['suv', 'sedan', 'hatch']:
        P, F = model(kind); p, d, dark = truth(P, F); lo, hi = P.min(0), P.max(0); print(kind, lo.round(2), hi.round(2), len(p), 'points')
        off = lambda x: np.abs(shade(x, p, d) - dark).sum() / dark.sum()
        mid, half, top = (lo[2] + hi[2]) / 2, (hi[2] - lo[2]) / 2, hi[1]
        x = np.array([.58, mid, .45, .10, half - .6, .45, .22, .60, top - .45, mid - .25, .30, .10, half * .36, .35, .30, .60]); print('start', round(off(x), 4))
        for turn in range(7):
            simplex = np.vstack([x] + [x + np.eye(16)[i] * (.08 if turn % 2 else -.06) for i in range(16)]); x = minimize(off, x, method='Nelder-Mead', options={'maxfev': 700, 'initial_simplex': simplex, 'xatol': 1e-4, 'fatol': 1e-6}).x; print(turn, round(off(x), 4), flush=True)
        print(kind, 'wrong', round(100 * off(x), 2), '% of the shadow'); print(json.dumps([[*map(lambda v: [round(float(q), 3) for q in v], b)] for b in unpack(x)]), flush=True)
