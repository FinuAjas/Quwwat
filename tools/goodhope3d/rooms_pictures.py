"""Step 10: the pictures on the furniture, cut to the part that is used and made smaller
-> public/goodhope3d/rooms-pictures.bin (WebP pictures one after the other) and work/pictures.json; the same at half size.
Also work/pieces_look.npz: how rough, metallic and bright each corner is."""
import io
import json
import os

import bpy
import numpy as np
from PIL import Image
from common import *
from rooms import CUSHIONS, LIB, PLANTS
from world import lib

BIG = dict(sofa3=1024, sofa2=1024, sofaB=1024, sofaC=1024, bedA=1024, bedB=1024, bedC=1024, rugA=1024, rugB=1024, rugBed=896, dtable=1024, coffee=1024, arm=768, armB=768, dchair=768, dchairB=640, cane=768, coffeeB=768, dtableB=768)
SMALL = dict(bowl=192, candle=192, jar=192, jarB=192, vaseA=192, vaseB=256, pan=256, sidetable=320, tlamp=256, tlampB=256, pendant=256, floorlamp=256, floorlampB=256, fan=256, mirrorA=192, planterA=320, planterC=320, artE=320, artA=384, nightA=448, nightB=448)
RELIEF = dict(sofa3=768, sofa2=768, sofaB=768, sofaC=768, bedA=768, bedB=768, bedC=768, rugA=768, rugB=768, rugBed=512, arm=512, armB=512, dchair=384, dchairB=384, cane=512, pilA=256, pilC=256, pilE=256, planterA=256, planterC=256)  # pieces whose cloth or weave needs a normal map
OTHER = 384


def pixels(im):
    a = np.empty(im.size[0] * im.size[1] * 4, 'f4')
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)[..., :3]  # first row = bottom


def cut(a, lo, hi):
    """the part between the uv corners lo and hi; pictures repeat outside 0..1"""
    H, W = a.shape[:2]
    x, y = np.arange(int(np.floor(lo[0] * W)), int(np.ceil(hi[0] * W))), np.arange(int(np.floor(lo[1] * H)), int(np.ceil(hi[1] * H)))
    return a[np.ix_(y % H, x % W)], np.array([x[0] / W, y[0] / H]), np.array([(x[-1] + 1) / W, (y[-1] + 1) / H])


def shrink(a, size):
    H, W = a.shape[:2]
    k = min(1., size / max(H, W))
    w, h = max(8, round(W * k / 4) * 4), max(8, round(H * k / 4) * 4)
    return np.stack([np.asarray(Image.fromarray(a[..., c].astype('f4')).resize((w, h), Image.LANCZOS)) for c in range(3)], -1)


def flat_picture(name, a, size):
    """picture of a cushion from the front and from behind"""
    from mathutils.bvhtree import BVHTree
    d = load('flat_' + name)
    P, U = d['P'].astype('f8'), d['uv']
    bv = BVHTree.FromPolygons(P.reshape(-1, 3).tolist(), np.arange(len(P) * 3).reshape(-1, 3).tolist())
    lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0)
    H, W = a.shape[:2]
    n = size // 2
    out = np.zeros((size, 2 * n, 3))
    have = np.zeros((size, 2 * n), bool)
    for side in (0, 1):
        for j in range(size):
            for i in range(n):
                u, v = (i + .5) / n, (j + .5) / size
                q = (u - .02) / .96 if side == 0 else 1 - (u - .02) / .96
                x, z = lo[0] + q * (hi[0] - lo[0]), lo[2] + (v - .01) / .98 * (hi[2] - lo[2])
                h = bv.ray_cast((x, lo[1] - 1, z) if side == 0 else (x, hi[1] + 1, z), (0, 1 if side == 0 else -1, 0))
                if h[0] is None:
                    continue
                t = P[h[2]]
                w = np.linalg.lstsq(np.c_[t, np.ones(3) * 1].T, np.r_[np.array(h[0]), 1], rcond=None)[0]
                uv = w @ U[h[2]]
                out[j, side * n + i] = a[int(uv[1] * H) % H, int(uv[0] * W) % W]
                have[j, side * n + i] = True
    from scipy.ndimage import distance_transform_edt
    i, j = distance_transform_edt(~have, return_distances=False, return_indices=True)
    return out[i, j]


def main():
    F_, geo = lib(LIB + '/furn.blend'), load('pieces')
    names = sorted({k.split('.')[0] for k in geo} - set(PLANTS))
    THROWS = dict(throw_bedA=[.085, .135, .070], throw_bedB=[.115, .175, .100], throw_bedC=[.42, .20, .045])  # colours of build_furniture.throws()
    blobs, small, table, look = [], [], {}, {}

    def store(key, a, q):
        a = np.clip(a[::-1], 0, 1)  # top row first
        im = Image.fromarray((a * 255 + .5).astype('u1'))
        for to, k, qual in ((blobs, 1, q), (small, 2, q - 4)):
            f = io.BytesIO()
            (im if k == 1 else im.resize((max(4, im.width // 2), max(4, im.height // 2)), Image.LANCZOS)).save(f, 'WEBP', quality=qual, method=6)
            to.append((key, f.getvalue()))
        return im.size

    for name in names:
        m = F_[name].materials[0]
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        uv, info = geo[f'{name}.uv'].astype('f8'), {}
        src = lambda i: (b.inputs[i].links[0].from_node if b.inputs[i].links else None)
        base = src('Base Color')
        if base is None or base.type != 'TEX_IMAGE':  # the throws on the beds: one colour, woven
            info['colour'] = THROWS[name]
            table[name] = info
            look[name] = np.tile([230, 0, 0], (len(uv), 1))
            continue
        a = pixels(base.image)
        size = BIG.get(name) or SMALL.get(name) or OTHER
        if name in CUSHIONS:
            a, new = flat_picture(name, a, size), uv
        else:
            a, lo, hi = cut(a, uv.min(0) - .002, uv.max(0) + .002)
            new = (uv - lo) / (hi - lo)
        info['colour'] = name + '.c'
        info['size'] = store(info['colour'], shrink(a, size), 80 if name in BIG else 78)
        if name in RELIEF and name not in CUSHIONS:
            n_, _, _ = cut(pixels(src('Normal').inputs['Color'].links[0].from_node.image), uv.min(0) - .002, uv.max(0) + .002)
            n_ = shrink(n_, RELIEF[name]) * 2 - 1
            n_ /= np.maximum(np.linalg.norm(n_, axis=-1, keepdims=True), 1e-6)
            info['relief'] = name + '.n'
            store(info['relief'], n_ * .5 + .5, 78)
        geo[f'{name}.uv'] = np.c_[new[:, 0], 1 - new[:, 1]].astype('f4')
        # roughness and metal, averaged over a small neighbourhood
        rm = src('Roughness').inputs[0].links[0].from_node.image
        o = shrink(pixels(rm), 128)
        k = lambda q: o[(np.clip(uv[:, 1] % 1, 0, .999) * o.shape[0]).astype(int), (np.clip(uv[:, 0] % 1, 0, .999) * o.shape[1]).astype(int), q] if name not in CUSHIONS else np.full(len(uv), o[..., q].mean())
        glow = np.zeros(len(uv))
        e = src('Emission Color')
        if e is not None and e.type == 'TEX_IMAGE':
            g = shrink(pixels(e.image), 128).max(-1)
            glow = g[(np.clip(uv[:, 1] % 1, 0, .999) * g.shape[0]).astype(int), (np.clip(uv[:, 0] % 1, 0, .999) * g.shape[1]).astype(int)]
            info['glow'] = round(float(b.inputs['Emission Strength'].default_value), 3)
        look[name] = np.round(np.clip(np.stack([k(1), k(2), glow], -1), 0, 1) * 255)
        table[name] = info
        log(name, info, 'rough', look[name][:, 0].mean().round(), 'metal', look[name][:, 1].mean().round())
    save('pieces_uv', **{k: v for k, v in geo.items() if k.endswith('.uv')})
    save('pieces_look', **{k: v.astype('u1') for k, v in look.items()})
    out = {}
    for part, name in ((blobs, 'rooms-pictures'), (small, 'rooms-pictures-small')):
        at, where = 0, {}
        with open(os.path.join(PUBLIC, name + '.bin'), 'wb') as f:
            for key, data in part:
                f.write(data)
                where[key] = [at, len(data)]
                at += len(data)
        out[name] = where
        log(name, at // 1024, 'KB', len(part), 'pictures')
    dump('pictures', dict(pieces=table, files=out))


def wood():
    """the wood of floors and doors, sharper than the one the outside uses"""
    import gh_mats
    f = os.path.join(PUBLIC, 'rooms-wood.webp')
    Image.open(gh_mats.WOOD).convert('RGB').resize((1024, 1024), Image.LANCZOS).save(f, quality=84, method=6)
    log('rooms-wood.webp', os.path.getsize(f) // 1024, 'KB')


if __name__ == '__main__':
    wood()
    main()
