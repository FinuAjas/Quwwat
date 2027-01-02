"""Step 12a: the light that the balconies get when a storey is opened ("Look inside") -> numbers for `OPENED` in
src/goodhope/shell.js

The stored light of the building is that of the closed house. With a storey opened, the sky and the sunny walls round about
shine into its balconies from above, and without that they stay nearly black at the back. This script works out the true
light at many places on the balconies of some storeys, and prints the six numbers (one for every direction in which a face
can look) that come closest to it when they are added to the stored light. It also prints how much there is to add further
down, in the shafts between the bathrooms and on the back stairs: the shader has a simple curve for each of them. Half a
minute for each storey.

    python opened_light.py [0 2 4]
"""
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
from common import *  # first: it tells Python where the parts of the mockups are

SIDES = dict(L=(3.24, 6.55), R=(3.42, 6.865))  # b and s in src/goodhope/plan.js
TYPES = dict(i1=('i1', 127), u1=('u1', 255), i2=('i2', 32767), u2=('u2', 65535), f4=('f4', 1))
WAYS = {'right': (1, 0, 0), 'left': (-1, 0, 0), 'to the road': (0, 0, 1), 'back': (0, 0, -1), 'up': (0, 1, 0), 'down': (0, -1, 0)}
brightness = lambda c: c @ [.3, .5, .2]
shown = lambda v: np.clip(v, 1e-4, 3) ** (1 / 2.2)  # as bright as the eye sees it


def building():
    """the walls of shell.bin: corners, normals and a function for the stored light at any place on a triangle"""
    from PIL import Image
    file = json.load(open(f'{PUBLIC}/shell.json'))
    grey = lambda name: np.asarray(Image.open(f'{PUBLIC}/{name}.webp').convert('RGB'))[:, :, 0] / 255.

    def pick(picture, uv):
        h, w = picture.shape
        x, y = np.clip(uv[:, 0] * w - .5, 0, w - 1.001), np.clip(uv[:, 1] * h - .5, 0, h - 1.001)
        a, b = x.astype(int), y.astype(int)
        u, v = x - a, y - b
        return (picture[b, a] * (1 - u) + picture[b, a + 1] * u) * (1 - v) + (picture[b + 1, a] * (1 - u) + picture[b + 1, a + 1] * u) * v

    light, tone = grey('shell-light'), grey('shell-tone')
    with tempfile.TemporaryDirectory() as tmp:
        for m in file['meshes']:
            if m['name'] not in ('building.flat', 'building.corner'):
                continue
            subprocess.run(['node', f'{HERE}/decode.mjs', f'{PUBLIC}/shell', tmp, m['name']], check=True)
            s = {}
            for q in m['streams']:
                kind, top = TYPES[q['type']]
                s[q['name']] = np.fromfile(f"{tmp}/{m['name']}.{q['name']}", kind).reshape(m['vertices'], q['size']) / (1. if q['name'] == 'position' else top)
            i = np.fromfile(f"{tmp}/{m['name']}.index", 'u4').reshape(-1, 3)

            def stored(t, w, m=m, s=s, i=i):
                at = lambda a: np.einsum('ij,ijk->ik', w, a[i[t]])
                if m['kind'] == 'corner':
                    return at(s['light'][:, :3] ** 2 * file['lightMax'])
                uv = at(s['lightUv'])
                all_ = (np.exp2(pick(light, uv[:, :2]) * np.log2(1 + file['lightMax'] / file['shade'])) - 1) * 3 * file['shade']
                red, blue = pick(tone, uv[:, 2:4]) / file['tones'], pick(tone, uv[:, 2:4] + [.5, 0]) / file['tones']
                return np.maximum(all_[:, None] * np.stack([red, 1 - red - blue, blue], 1), 0)

            o = s['info'][:, :2]
            n = np.c_[o, 1 - np.abs(o).sum(1)]
            low = n[:, 2] < 0
            n[low, :2] = (1 - np.abs(o[low][:, ::-1])) * np.where(o[low] >= 0, 1, -1)
            black = np.round(s['info'][i[:, 0], 2] * 127) == file['materials'].index('black')  # railings: too thin and dark to count
            yield (s['position'][:, :3] * np.array(m['scale']) + m['middle'])[i], n[i[:, 0]], black, stored


def on_balcony(P):
    """is this place in the air over a balcony? As `roomAt` == 8 in src/goodhope/plan.js, without what lies outside"""
    x, y = P[:, 0], -P[:, 2]
    right = x > 14.2
    u, v = np.where(right, 29 - x, x), np.minimum(y, 15.9 - y)
    b, s = (np.where(right, SIDES['R'][k], SIDES['L'][k]) for k in (0, 1))
    return (u > .02) & (v > .02) & ((x < 12.095) | (x > 16.315)) & np.where(u < b + .075, v < 1.70, (u > s - .075) & (v < 2.76))


def in_shaft(P):
    """between the bathrooms, at both ends of the building"""
    return (np.minimum(P[:, 0], 29 - P[:, 0]) > .02) & (np.minimum(P[:, 0], 29 - P[:, 0]) < 3.3) & (np.abs(-P[:, 2] - 7.95) < .7)


def on_stairs(P):
    """over the opening in the floor for the back stairs"""
    return (P[:, 0] > 17.35) & (P[:, 0] < 20.55) & (-P[:, 2] > 13.25) & (-P[:, 2] < 15.02)


def places(level, parts, over, low=-.1, high=1.84, each=60, seed=3):
    """places on all faces with the air of `over` in front of them, so many per square metre: where, direction, stored light"""
    fl, rng, out = .6 + 3.05 * level, np.random.default_rng(seed), []
    for V, N, black, stored in parts:
        g, a = face_normals(V)
        k = np.flatnonzero((V[:, :, 1].min(1) < fl + 1.85) & (V[:, :, 1].max(1) > fl + low) & (a > 2e-4) & ~black)
        t = np.repeat(k, np.minimum(np.ceil(a[k] * each).astype(int), 6000))
        r = rng.random((len(t), 2))
        r = np.where(r.sum(1, keepdims=True) > 1, 1 - r, r)
        w = np.c_[1 - r.sum(1), r]
        p, n = np.einsum('ij,ijk->ik', w, V[t]), g[t] * np.sign(np.einsum('ij,ij->i', g[t], N[t]))[:, None]
        q = over(p + n * .06) & (p[:, 1] > fl + low) & (p[:, 1] < fl + high)
        out.append((p[q], n[q], stored(t[q], w[q])))
    return [np.concatenate(v) for v in zip(*out)]


def true_light(level, P, N, samples=400):
    """the same places in the scene of the opened storey, with the real staircase at the back (backstairs.py)"""
    import bpy  # before bmesh
    import bmesh
    from mathutils import Vector
    import backstairs
    import lightbake
    import rooms
    import rooms_light
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rooms_light.LEVEL, rooms_light.Z0 = level, .6 + 3.05 * level
    top = rooms_light.Z0 + rooms.CUT
    w = rooms_light.opened()
    before = {o.name for o in bpy.data.objects}
    backstairs.refit(w)
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in before and o.data.polygons]:  # the new parts reach over the cut
        b = bmesh.new()
        b.from_mesh(o.data)
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=Vector((0, 0, top)), plane_no=Vector((0, 0, 1)), clear_outer=True)
        b.to_mesh(o.data)
        b.free()
    turned = lambda a: np.c_[a[:, 0], -a[:, 2], a[:, 1]]  # three.js -> Blender
    p, n = turned(P) + turned(N) * .004, turned(N)
    light = lightbake.bake(p, n, samples, ('INDIRECT',), clamp=6.)
    lightbake.sun_and_sky(False, True)
    return light + lightbake.bake(p, n, samples, ('DIRECT',), clamp=6.)


def main():
    from scipy.optimize import least_squares
    parts, got, deep = list(building()), [], {'shaft, metres below the cut': [], 'stairs, metres below the floor': []}
    for level in [int(a) for a in sys.argv[1:]] or [0, 2, 4]:
        sets = [places(level, parts, on_balcony), places(level, parts, in_shaft, -6.), places(level, parts, on_stairs, -2.6, 0.)]
        P, N, old = (np.concatenate(v) for v in zip(*sets))
        new, ends = true_light(level, P, N), np.cumsum([0] + [len(s[0]) for s in sets])
        log('storey', level, len(P), 'places')
        parted = [[v[a:b][brightness(new[a:b]) > .05] for v in (P, N, old, new)] for a, b in zip(ends, ends[1:])]  # the darker ones lie inside something
        got.append(parted[0])
        for (name, v), (p, n, o, w), top in zip(deep.items(), parted[1:], (1.85, 0.)):
            v.append(np.c_[.6 + 3.05 * level + top - p[:, 1], n[:, 1], brightness(w) - brightness(o)])
    P, N, old, new = (np.concatenate(v) for v in zip(*got))
    sort = np.where(-P[:, 2] < 7.95, 0, np.where(P[:, 0] > 16.3, 2, 1))  # balconies to the road, at the back on the left, and with the stairs: all count the same
    weight = np.sqrt(1 / np.bincount(sort)[sort])
    weight /= np.sqrt((weight ** 2).mean())
    X = np.stack([np.clip(N @ np.array(v), 0, 1) ** 2 for v in WAYS.values()], 1)
    fit = lambda a, b: least_squares(lambda q: (shown(a + X @ q) - shown(b)) * weight, [.8] * len(WAYS), loss='soft_l1', f_scale=.1).x
    q = fit(brightness(old), brightness(new))
    tint = [round(float(np.median(fit(old[:, j], new[:, j])[:5] / q[:5])), 2) for j in range(3)]
    to = {k: round(float(v), 2) for k, v in zip(WAYS, q)}
    log(f"OPENED = {{ below: {[to[k] for k in ('left', 'down', 'back')]}, above: {[to[k] for k in ('right', 'up', 'to the road')]}, colour: {tint} }}")
    for k, name in enumerate(('to the road', 'at the back, left', 'at the back, right')):
        off = lambda v: round(float(np.abs(shown(v) - shown(brightness(new)))[sort == k].mean()), 3)
        log(f'balconies {name}: error {off(brightness(old))} without, {off(brightness(old) + X @ q)} with these numbers')
    for name, v in deep.items():
        d, up, more = np.concatenate(v).T
        for what, k in (('walls', np.abs(up) < .3), ('looks up', up > .7), ('looks down', up < -.7)):
            log(f'light to add in the {name}, {what}:', {a: round(float(np.median(more[s])), 2) for a in (.25, .75, 1.25, 2., 3., 4.5, 6.) if (s := k & (np.abs(d - a) < .25)).sum() > 20})


if __name__ == '__main__':
    main()
