"""Where a visitor can walk (step 7): walk.png (outside) and rooms.png (furnished floor), one pixel per 0.1 / 0.05 m.

Red = height of the floor (0 to 2.55 m in steps of 1 cm), green = 255 where one can stand.
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, distance_transform_edt, label
from common import *
from backstairs import HOLES, KEEP, OLD_BAY, OLD_STAIRS, PARAPET, WALL, X0, XE, after, bay, carve


def samples(P, step):
    """points on triangles, at most `step` apart"""
    e = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1)
    out = []
    for k in (1, 2, 4, 8, 16, 32, 64, 128, 256):
        q = P[(e > step * k / 2 if k > 1 else True) & (e <= step * k if k < 256 else True)]
        if not len(q):
            continue
        i, j = np.meshgrid(np.arange(k + 1), np.arange(k + 1), indexing='ij')
        ok = i + j <= k
        b = np.stack([i[ok], j[ok]], -1) / k
        for a in range(0, len(q), max(1, 4_000_000 // len(b))):
            t = q[a:a + max(1, 4_000_000 // len(b))]
            out.append((t[:, None, 0] * (1 - b.sum(1))[None, :, None] + t[:, None, 1] * b[None, :, :1] + t[:, None, 2] * b[None, :, 1:]).reshape(-1, 3))
    return np.concatenate(out)


def outside():
    x0, y0, x1, y1, s = -16., -11.0, 38., 27.5, .1
    W, H = round((x1 - x0) / s), round((y1 - y0) / s)
    cell = lambda p: (((y1 - p[:, 1]) / s).astype(int), ((p[:, 0] - x0) / s).astype(int))
    inside = lambda p: (p[:, 0] > x0) & (p[:, 0] < x1) & (p[:, 1] > y0) & (p[:, 1] < y1)
    P = np.concatenate([load('shell_building')['P'], load('shell_ground')['P']])
    P = P[(P[..., 2].min(1) < 2.4)]
    n, a = face_normals(P)
    ground = np.zeros((H, W), 'f4')
    up = samples(P[(n[:, 2] > .85)], s / 2)
    up = up[inside(up) & (up[:, 2] < .75) & (up[:, 2] > -.2)]
    order = np.argsort(up[:, 2])
    j, i = cell(up[order])
    ground[j, i] = np.maximum(up[order, 2], 0)
    side = samples(P[n[:, 2] < .85], s / 2.5)
    side = side[inside(side)]
    j, i = cell(side)
    h = side[:, 2] - ground[j, i]
    block = np.zeros((H, W), bool)
    q = (h > .30) & (h < 1.75)
    block[j[q], i[q]] = True
    block = binary_dilation(block, iterations=1)
    d = distance_transform_edt(~block) * s
    X, Y = x0 + (np.arange(W) + .5) * s, y1 - (np.arange(H) + .5) * s
    ok = d > .30
    # plants and parked cars
    g, low = load('garden'), load('plants')
    yy, xx = np.meshgrid(Y, X, indexing='ij')
    for name, r in dict(boxhedge=.55, ixora=.5, hibiscus=.7, crotonS=.45, duranta=.45, green=.6, bougA=.8, royal=.35, royalB=.35, arecabig=.5, lily=.3, fountain=.35, gulmohar=.45, pot3=.4, mangoA=.5, mangoB=.5, mangoC=.5, jackA=.5, jackB=.5, rainA=.5, rainB=.5, teakA=.4, cocoA=.4, cocoB=.4, cocoC=.4, bananaA=.7, shrubA=.8).items():
        for M in g.get(name, ()):
            if M[2, 3] < 1 and x0 < M[0, 3] < x1 and y0 < M[1, 3] < y1:
                k = np.linalg.norm(M[:3, 2])
                if name == 'boxhedge':  # long and narrow
                    q = np.linalg.inv(M[:2, :2]) @ np.stack([xx.ravel() - M[0, 3], yy.ravel() - M[1, 3]])
                    ok &= ~((np.abs(q[0]) < .95) & (np.abs(q[1]) < .60)).reshape(H, W)
                else:
                    ok &= np.hypot(xx - M[0, 3], yy - M[1, 3]) > r * k + .2
    for cx, cy, lx, ly in ((27.2, -3.2, 2.55, 1.15), (-4.4, -3.3, 2.55, 1.15)):
        ok &= ~((np.abs(xx - cx) < lx) & (np.abs(yy - cy) < ly))
    ok &= ~((xx > -.1) & (xx < 29.1) & (yy > 0.05) & (yy < 15.95)) | ((xx > 14.3) & (xx < 16.1) & (yy < 1.35))
    ok &= ((xx > -12.4) & (xx < 35.3) & (yy > -8.6) & (yy < 23)) | ((yy <= -8.6) & (yy > -10.7) & (xx > -15.6) & (xx < 37.6))  # the plot and the footpath
    # only what can be reached from the gate, with steps of at most 20 cm
    flat = np.zeros((H, W), 'i4')
    reach = np.zeros((H, W), bool)
    j, i = cell(np.array([[8.7, -5., 0]]))
    reach[j[0], i[0]] = ok[j[0], i[0]]
    while True:
        new = reach.copy()
        for dj, di in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            r = np.roll(reach, (dj, di), (0, 1))
            gr = np.roll(ground, (dj, di), (0, 1))
            new |= r & ok & (np.abs(ground - gr) < .2)
        if (new == reach).all():
            break
        reach = new
    write('walk', reach, ground, (x0, y0, x1, y1), s)


def rooms():
    """the furnished floor with its balconies; glass doors to them count as open"""
    from interior import SIDES
    x0, y0, x1, y1, s = -.5, -2.0, 29.5, 17.9, .05
    W, H = round((x1 - x0) / s), round((y1 - y0) / s)
    cell = lambda p: (((y1 - p[:, 1]) / s).astype(int), ((p[:, 0] - x0) / s).astype(int))
    F2 = .6 + 3.05 * 2
    P = load('rooms')['P'].astype('f8')
    B = load('shell_building')
    Q, names = B['P'].astype('f8'), np.array([m.replace('gh_', '') for m in undump('shell_building')])
    parts = [after(P, *carve(P, [OLD_STAIRS, OLD_BAY])), bay(False).get()['P'], after(Q, *carve(Q, HOLES, ~np.isin(names[B['mat']], KEEP))) - [0, 0, F2]]
    geo = load('pieces')
    for name, M in undump('rooms')['items']:
        if not name.startswith(('rug', 'throw', 'pil')):
            M = np.array(M)
            parts.append((geo[name + '.P'] @ M[:3, :3].T + M[:3, 3])[geo[name + '.I']])
    P = np.concatenate(parts)
    P = P[(P[..., 2].max(1) > .16) & (P[..., 2].min(1) < 1.7)]
    q = samples(P, s / 2.2)
    q = q[(q[:, 2] > .16) & (q[:, 2] < 1.7) & (q[:, 0] > x0) & (q[:, 0] < x1) & (q[:, 1] > y0) & (q[:, 1] < y1)]
    block = np.zeros((H, W), bool)
    block[cell(q)] = True
    X, Y = x0 + (np.arange(W) + .5) * s, y1 - (np.arange(H) + .5) * s
    yy, xx = np.meshgrid(Y, X, indexing='ij')
    for side, d in SIDES.items():  # the glass doors
        for back in (False, True):
            u, v = xx if side == 'L' else 29 - xx, yy if not back else 15.9 - yy
            if not (side == 'R' and back):
                block &= ~((u > d['door'][0] + .06) & (u < d['door'][1] - .06) & (v > 2.3) & (v < 2.95))
            block &= ~((u > .24 + .05) & (u < 1.18 - .05) & (v > 1.45) & (v < 1.95)) & ~((v > .42 + .05) & (v < 1.18 - .05) & (u > d['b'] - .12) & (u < d['b'] + .30))
    ok = distance_transform_edt(~block) * s > .215
    ok &= (xx > 0) & (xx < 29) & (yy > -1.9) & (yy < 17.8)
    ok &= ~((xx > 12.4) & (xx < 15.0) & (yy > 1.5) & (yy < 5.72))  # the stairs
    ok &= ~((xx > X0 - .3) & (xx < XE + .2) & (yy > WALL) & (yy < PARAPET))  # the stairs at the back, and the opening in the floor beside them
    lab, _ = label(ok)
    keep = np.zeros_like(ok)
    for x, y in ((8.6, 3.2), (29 - 8.6, 3.2), (8.6, 12.7), (29 - 8.6, 12.7), (14.2, 8.)):
        j, i = cell(np.array([[x, y]]))
        near = np.hypot(xx - x, yy - y) + 9 * ~ok
        k = np.unravel_index(near.argmin(), near.shape)
        keep |= lab == lab[k]
        log('from', (x, y), 'free', (lab == lab[k]).sum() * s * s, 'm2')
    write('rooms-walk', keep, np.zeros((H, W)), (x0, y0, x1, y1), s)


def write(name, ok, ground, rect, s):
    im = np.zeros((*ok.shape, 3), 'u1')
    im[..., 0], im[..., 1] = (ground * 100).round().clip(0, 255), ok * 255
    path = os.path.join(PUBLIC, name + '.png')
    Image.fromarray(im).save(path, optimize=True)
    json.dump(dict(rect=rect, step=s), open(os.path.join(PUBLIC, name + '.json'), 'w'))
    Image.fromarray(np.stack([ok * 200, ok * 200 + (ground * 80).clip(0, 55).astype('u1'), (ground * 300).clip(0, 255)], -1).astype('u1')).resize((ok.shape[1] * 2, ok.shape[0] * 2), 0).save(os.path.join(WORK, name + '_view.png'))
    log(name, ok.shape, 'free', ok.mean().round(3), 'floor', np.unique(ground[ok].round(2))[:12], os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    if 'rooms' in sys.argv:
        rooms()
    else:
        outside()
