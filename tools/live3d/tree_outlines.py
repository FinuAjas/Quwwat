"""Outlines of the tree photographs (public/live3d/trees): eight corners per tree and viewing direction.

A tree in the forest is a flat card with photographs of it. Most of a square card is empty, but the graphics card has to
look at every pixel of it. This works out how far the tree really reaches, for each of the 64 directions it was
photographed from, and writes that as "outline" into trees.json (base64: one byte per tree, row, column and corner;
255 = 1.25 times the card's half width; corners every 45 degrees, counted from the right, anticlockwise).
src/hero/forest.js cuts its cards along these outlines.

It repeats what the shader there does (three photographs, shifted by their depth, blended), for many directions around
each of the 64. Run it again after changing the photographs: python tools/live3d/tree_outlines.py
"""
import base64
import json
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.optimize import linprog

DIR = Path(__file__).resolve().parents[2] / 'public/live3d/trees'
N, CORNERS, MOST, GRID, MARGIN = 8, 8, 1.25, 48, 0.03


def direction(g):  # octDir in forest.js
    e = np.asarray(g, float) / (N - 1) * 2 - 1
    p = np.array([e[0] + e[1], e[0] - e[1]]) / 2
    d = np.array([p[0], p[1], max(1 - abs(p[0]) - abs(p[1]), 0)])
    return d / np.linalg.norm(d)


def basis(d):  # octBasis
    r = np.array([-d[1], d[0], 0.0])
    n = np.linalg.norm(r)
    r = r / n if n > 1e-4 else np.array([1.0, 0, 0])
    return r, np.cross(d, r)


def halves(a, levels):
    out = [a]
    for _ in range(levels):
        a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
        out.append(a)
    return out


def look(img, cell, uv):
    size = img.shape[0]
    return map_coordinates(img, [(cell[1] + uv[..., 1]) / N * size - 0.5, (cell[0] + uv[..., 0]) / N * size - 0.5], order=1, mode='nearest')


def outline(name, px=128):
    im = np.asarray(Image.open(DIR / f'{px}/{name}.webp').convert('RGB'))[..., 0].astype('f4') / 255
    w = N * px
    cover, depth = halves(im[w:2 * w], 3), halves(im[2 * w:, w // 2:] * 2 - 1, 2)
    depth = [depth[0]] + depth  # half the size already
    s = (np.arange(GRID) + 0.5) / GRID * 2 - 1
    x, y = np.meshgrid(s, s)
    radius, angle = np.hypot(x, y), np.arctan2(y, x) % (2 * np.pi)
    ways = np.linspace(0, 2 * np.pi, 97)[:-1]
    result, seen = np.zeros((N, N, CORNERS)), []
    for j in range(N):
        for i in range(N):
            hit = np.zeros((GRID, GRID), bool)
            for ox in (-0.55, -0.18, 0.18, 0.55):
                for oy in (-0.55, -0.18, 0.18, 0.55):
                    g = np.clip([i + ox, j + oy], 0, N - 1)
                    d = direction(g)
                    r, u = basis(d)
                    q = x[..., None] * r + y[..., None] * u
                    b = np.minimum(np.floor(g), N - 2)
                    f = g - b
                    b1 = b + ([1, 0] if f[0] > f[1] else [0, 1])
                    share = np.array([1 - f.max(), abs(f[0] - f[1]), f.min()])
                    for far, power in ((6.0, 3), (1e4, 7)):
                        ray = q - d * far
                        ray /= np.linalg.norm(ray, axis=-1, keepdims=True)
                        weight = share ** power
                        weight = np.maximum(weight / weight.sum() - 0.05, 0)
                        weight /= weight.sum()
                        for level in range(4):
                            total = np.zeros((GRID, GRID))
                            for cell, k in zip((b, b1, b + 1), weight):
                                if k < 0.002:
                                    continue
                                pd = direction(cell)
                                pr, pu = basis(pd)
                                along = ray @ pd
                                p = q - ray * ((q @ pd) / along)[..., None]
                                uv = np.stack([0.5 + 0.5 * (p @ pr), 0.5 - 0.5 * (p @ pu)], -1)
                                tilt = np.stack([0.5 * (ray @ pr) / along, -0.5 * (ray @ pu) / along], -1)
                                uv = uv + tilt * look(depth[level], cell, np.clip(uv, 0.01, 0.99))[..., None]
                                inside = ((uv > 0.004) & (uv < 0.996)).all(-1)
                                total += look(cover[level], cell, np.clip(uv, 0, 1)) * inside * k
                            hit |= total > 0.05
            seen.append(hit.mean() * 4)
            rho, phi = radius[hit] + MARGIN, angle[hit]
            most = np.zeros(len(ways))
            np.maximum.at(most, np.rint(phi / (2 * np.pi) * len(ways)).astype(int) % len(ways), rho)
            # corners as near to the middle as possible, so that the straight lines between them pass outside of everything seen
            step, rows, limits = 2 * np.pi / CORNERS, [], []
            for a, m in zip(ways, most):
                if m <= 0:
                    continue
                k = int(a / step) % CORNERS
                t = a - k * step
                row = np.zeros(CORNERS)
                row[k] += np.sin(step - t) / np.sin(step)
                row[(k + 1) % CORNERS] += np.sin(t) / np.sin(step)
                rows.append(row)
                limits.append(1 / m)
            a = linprog(-np.ones(CORNERS), A_ub=np.array(rows), b_ub=np.array(limits), bounds=[(1 / MOST, 1 / 0.05)] * CORNERS)
            result[j, i] = 1 / a.x if a.status == 0 else MOST
    area = 0.5 * np.sin(2 * np.pi / CORNERS) * (result * np.roll(result, -1, -1)).sum(-1)
    return name, np.minimum(np.ceil(result / MOST * 255), 255).astype('u1'), area, np.array(seen).reshape(N, N)


def main():
    names = [t['name'] for t in json.loads((DIR / '128/trees.json').read_text())['trees']]
    with Pool(4) as pool:
        found = {n: (o, a, s) for n, o, a, s in pool.imap_unordered(outline, names)}
    rim = np.array([[max(abs(i - 3.5), abs(j - 3.5)) > 2 for i in range(N)] for j in range(N)])  # seen from about the ground up to 45 degrees
    for n in names:
        _, area, seen = found[n]
        print(f'{n:8} card {100 * area[rim].mean() / 4:3.0f} % of the square, tree {100 * seen[rim].mean() / 4:3.0f} %; from above {100 * area[~rim].mean() / 4:3.0f} %, {100 * seen[~rim].mean() / 4:3.0f} %')
    text = base64.b64encode(np.stack([found[n][0] for n in names]).tobytes()).decode()
    if '--check' in sys.argv:
        return
    for px in (128, 64):
        file = DIR / f'{px}/trees.json'
        meta = json.loads(file.read_text())
        assert [t['name'] for t in meta['trees']] == names
        meta['outline'] = text
        file.write_text(json.dumps(meta), encoding='utf-8', newline='\n')
    print('written', len(text), 'letters')


if __name__ == '__main__':
    main()
