"""Where a visitor can walk (step 7): walk.png (outside) and rooms.png (furnished floor), one pixel per 0.1 / 0.05 m.

Red = height of the floor (0 to 2.55 m in steps of 1 cm), green = 255 where one can stand. The furnished floor also gets a
table of the windows and doors one can look out of from every spot (src/goodhope/outlook.js).

    python walkmap.py            outside (after shell_pack.py: the heights are those of the published ground)
    python walkmap.py heights    outside, only the heights
    python walkmap.py rooms      the furnished floor
"""
import base64
import subprocess
import sys
import tempfile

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


def drawn_ground(rect, s):
    """height of the ground that the browser draws (shell.bin), or of a step on it, under the middle of every pixel"""
    import bpy  # noqa: F401  (mathutils needs it)
    from mathutils.bvhtree import BVHTree
    shell, V, T, n = os.path.join(PUBLIC, 'shell'), [], [], 0
    with tempfile.TemporaryDirectory() as tmp:
        for m in json.load(open(shell + '.json'))['meshes']:
            if m.get('kind') == 'glass' or not m.get('indices'):
                continue
            to = os.path.join(tmp, 'mesh.json')
            subprocess.run(['node', os.path.join(HERE, 'unpack.mjs'), shell, m['name'], to], check=True)
            d = json.load(open(to))
            p = np.array(d['position'], 'f8').reshape(-1, 4)[:, :3] * m['scale'] + m['middle']
            t = np.array(d['index']).reshape(-1, 3)
            k = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
            t = t[np.abs(k[:, 1]) > .85 * np.linalg.norm(k, axis=1)]
            V.append(p)
            T.append(t + n)
            n += len(p)
    tree = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(T).tolist())
    x0, y0, x1, y1 = rect
    out = np.zeros((round((y1 - y0) / s), round((x1 - x0) / s)), 'f4')
    for j in range(out.shape[0]):
        for i in range(out.shape[1]):
            hit = tree.ray_cast((x0 + (i + .5) * s, .75, (j + .5) * s - y1), (0, -1, 0), 1.)[0]
            out[j, i] = max(hit[1], 0) if hit else 0
    return out


def heights():
    d, im = json.load(open(os.path.join(PUBLIC, 'walk.json'))), np.array(Image.open(os.path.join(PUBLIC, 'walk.png')))
    write('walk', im[..., 1] > 0, drawn_ground(d['rect'], d['step']), d['rect'], d['step'])


def outside():
    x0, y0, x1, y1, s = -16., -11.0, 38., 27.5, .1
    W, H = round((x1 - x0) / s), round((y1 - y0) / s)
    cell = lambda p: (((y1 - p[:, 1]) / s).astype(int), ((p[:, 0] - x0) / s).astype(int))
    inside = lambda p: (p[:, 0] > x0) & (p[:, 0] < x1) & (p[:, 1] > y0) & (p[:, 1] < y1)
    P = np.concatenate([load('shell_building')['P'], load('shell_ground')['P']])
    P = P[(P[..., 2].min(1) < 2.4)]
    n, a = face_normals(P)
    ground = drawn_ground((x0, y0, x1, y1), s)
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
    room = distance_transform_edt(~block) * s
    ok = (room > .215) | ((room > .20) & (np.abs(xx - 17.1) < .05) & (np.abs(yy - 2.45) < .05))  # the second: flat B, out to the sit-out past the chair beside the door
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
    write('rooms-walk', keep, np.zeros((H, W)), (x0, y0, x1, y1), s, sight=sight(keep, xx, yy))


def openings():
    """All windows and doors through which one looks out of a flat, seven per flat, as in OPENINGS of src/goodhope/windows.js:
    x0, x1, y0, y1, z0, z1 of the hole in the inner face of the wall (one of x and y does not change)."""
    from interior import SIDES
    out = []
    for right, back in ((0, 0), (1, 0), (0, 1), (1, 1)):
        d = SIDES['R' if right else 'L']
        b = d['b']
        for axis, a0, a1, z0, z1, at in (('u', 3.2, 4.62, 1., 2.24, .15), ('v', .24, 1.18, 0, 2.18, 1.82), ('v', 1.45, 2.74, 1.12, 2.27, 1.82), ('u', .42, 1.18, 0, 2.15, b + .15),
                                         ('v', *d['bay'], 1., 2.13, .22), ('v', *d['door'], 0, 2.25, 2.87), ('v', *d['window'], 1.1, 2.25, 2.87)):
            u, v = ((at, at), (a0 - .02, a1 + .02)) if axis == 'u' else ((a0 - .02, a1 + .02), (at, at))
            x, y = sorted(29 - k for k in u) if right else u, sorted(15.9 - k for k in v) if back else v
            out.append((*x, *y, z0 - .02, z1 + .02))
    return out


def sight(ok, xx, yy, step=.5):
    """For every square of `step` metres: which of the flat's seven openings can be seen from there (one bit each), past the
    walls and doors. Furniture and curtains count as nothing, and what one sees from the squares next to it counts too."""
    import bpy  # noqa: F401  (mathutils needs it)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from rooms_pack import GLASS, THIN, zone
    r = load('rooms')
    P = r['P'].astype('f8')
    n, _ = face_normals(P)
    z, solid = zone(P.mean(1) + n * .08), ~np.isin(np.array(undump('rooms')['mats'])[r['mat']], GLASS + THIN)
    holes = openings()
    k = round(step / (xx[0, 1] - xx[0, 0]))
    H, W = -(-ok.shape[0] // k), -(-ok.shape[1] // k)
    seen = np.zeros((H, W), 'u1')
    own = zone(np.stack([xx, yy, np.ones_like(xx)], -1))
    for q in range(4):
        T = P[solid & (z == q)]
        bv = BVHTree.FromPolygons(T.reshape(-1, 3).tolist(), np.arange(len(T) * 3).reshape(-1, 3).tolist())
        mine = np.zeros((H, W), 'u1')
        for j in range(H):
            for i in range(W):
                a = (slice(j * k, j * k + k), slice(i * k, i * k + k))
                free = np.argwhere(ok[a] & (own[a] == q))
                if not len(free):
                    continue
                c = free[[np.argmin(np.abs(free - m).sum(1)) for m in ([k / 2, k / 2], [0, 0], [0, k], [k, 0], [k, k])]]
                eyes = [Vector((xx[a][tuple(e)], yy[a][tuple(e)], h)) for e in np.unique(c, axis=0) for h in (1.3, 1.7)]
                for b, (x0, x1, y0, y1, z0, z1) in enumerate(holes[q * 7:q * 7 + 7]):
                    goals = [Vector((x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, z0 + (z1 - z0) * v)) for u in (.03, .25, .5, .75, .97) for v in (.04, .35, .65, .96)]
                    if any(bv.ray_cast(e, (g - e).normalized(), (g - e).length - .03)[0] is None for e in eyes for g in goals):
                        mine[j, i] |= 1 << b
        for b in range(7):
            mine |= binary_dilation(mine >> b & 1, np.ones((3, 3))).astype('u1') << b
        inside = np.zeros((H, W), bool)
        for j, i in np.argwhere(own == q):
            inside[j // k, i // k] = True
        seen[inside] |= mine[inside]
        log('flat', q, 'squares', int((mine > 0).sum()), 'openings seen from one', np.bincount([bin(v).count('1') for v in mine[mine > 0]]))
    flip = lambda x0, x1, y0, y1, z0, z1: [round(float(v), 3) for v in (x0, z0, -y1, x1, z1, -y0)]  # three.js axes, from the floor up
    return dict(step=step, size=[W, H], openings=[flip(*o) for o in holes], seen=base64.b64encode(seen.tobytes()).decode())


def write(name, ok, ground, rect, s, **more):
    im = np.zeros((*ok.shape, 3), 'u1')
    im[..., 0], im[..., 1] = (ground * 100).round().clip(0, 255), ok * 255
    path = os.path.join(PUBLIC, name + '.png')
    Image.fromarray(im).save(path, optimize=True)
    json.dump(dict(rect=rect, step=s, **more), open(os.path.join(PUBLIC, name + '.json'), 'w'))
    Image.fromarray(np.stack([ok * 200, ok * 200 + (ground * 80).clip(0, 55).astype('u1'), (ground * 300).clip(0, 255)], -1).astype('u1')).resize((ok.shape[1] * 2, ok.shape[0] * 2), 0).save(os.path.join(WORK, name + '_view.png'))
    log(name, ok.shape, 'free', ok.mean().round(3), 'floor', np.unique(ground[ok].round(2))[:12], os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    if 'rooms' in sys.argv:
        rooms()
    elif 'heights' in sys.argv:
        heights()
    else:
        outside()
