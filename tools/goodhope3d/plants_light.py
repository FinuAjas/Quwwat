"""Light on the plants (step 5, middle part).

`own`: light at every leaf inside its own plant, relative to the open: front and back in an evenly bright world, and what
the other leaves pass on when the sun shines. `place`: light from six sides where each plant stands, with all buildings,
trees and walls but without the small plants, and the share of the sun there.
"""
import bpy
import numpy as np
from common import *
from bl import obj
from lightbake import bake, sun_and_sky, without_sunlight

SIX = np.array([[0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]], 'f8')  # south (towards the road), north, west, east, up, down

SPOTS = dict(suv=(27.2, -3.2, .8), sedan=(-4.4, -3.3, .8), road0=(-20, -12, .8), road1=(2, -12, .8), road2=(16, -15.5, .8), road3=(34, -12, .8), gate=(8.7, -5.2, .8))


def sun_light(direction, strength):
    from mathutils import Vector
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy, d.angle = strength, .01
    o = bpy.data.objects.new('sun', d)
    o.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def own():
    from plants_pack import KINDS
    from shell import stage
    w = stage()
    w.shot.update(camclear=0, clear=[], far=1e9)
    w.plants(only={'pot1', 'pot2', 'pot3'})
    lib = {k: w.F[k] for k in KINDS}
    s, d, out = bpy.context.scene, load('plants'), {}
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    world = bpy.data.worlds.new('even')
    world.use_nodes = True
    s.world = world
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (1, 1, 1, 1)
    for name, me in lib.items():
        o = obj(me, name)
        P, N = [], []
        if f'{name}.foot' in d:
            foot, mid, tip, side = (d[f'{name}.{k}'].astype('f8') for k in ('foot', 'middle', 'tip', 'side'))
            n = np.cross(side, tip - foot)
            n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
            P += [mid + n * .003, mid - n * .003]
            N += [n, -n]
        solid = f'{name}.sP' in d
        if solid:
            P.append(d[f'{name}.sP'] + d[f'{name}.sN'] * .004)
            N.append(d[f'{name}.sN'])
        cut = np.cumsum([len(p) for p in P])[:-1]
        P, N = np.concatenate(P), np.concatenate(N)
        bg.inputs[1].default_value = 1.
        even = bake(P, N, 48, bounces=4)
        bg.inputs[1].default_value = 0.
        scatter = np.zeros_like(even)
        for a in (0, 120, 240):
            e = np.radians(24)
            sun = sun_light((np.cos(np.radians(a)) * np.cos(e), np.sin(np.radians(a)) * np.cos(e), np.sin(e)), np.pi)
            scatter += bake(P, N, 16, ('INDIRECT',), bounces=4) / 3
            bpy.data.objects.remove(sun)
        even, scatter = np.split(even, cut), np.split(scatter, cut)
        if f'{name}.foot' in d:
            out[f'{name}.leaf'] = np.concatenate([even[0], even[1], (scatter[0] + scatter[1]) / 2], 1).astype('f4')  # front rgb, back rgb, passed on rgb
        if solid:
            out[f'{name}.solid'] = np.concatenate([even[-1], scatter[-1]], 1).astype('f4')
        log(name, {k[len(name) + 1:]: v.mean(0).round(2).tolist() for k, v in out.items() if k.startswith(name + '.')})
        bpy.data.objects.remove(o)
    save('plants_own', **out)


def place(spp):
    import outside
    from plants_pack import KINDS
    g, r, low = load('garden'), load('ring'), load('plants')
    rows = []
    for name in KINDS:
        size = np.concatenate([low[k].reshape(-1, 3) for k in (f'{name}.middle', f'{name}.sP') if k in low])
        mid, rad = np.median(size, 0), np.percentile(np.hypot(size[:, 0], size[:, 1]), 80)
        for src in (g, r):
            for M in src.get(name, ()):
                rows.append((name, M, M[:3, :3] @ mid + M[:3, 3], rad * np.linalg.norm(M[:3, 2])))
    small = tuple(k for k in KINDS if k not in ('gulmohar', 'royal', 'royalB'))
    outside.NOT_SOLID = outside.NOT_SOLID + ('royal', 'gulmohar', 'areca1', 'areca2', 'ixora', 'bougain', 'hibiscus', 'croton', 'green', 'duranta', 'hedge', 'fountain', 'lily', 'dracaena', 'fiddle', 'pot', 'shrub', 'banana')
    keep = outside.ring
    outside.ring = lambda w: {k: v for k, v in keep(w).items() if k not in small}
    w = outside.build(cars=False)
    log('scene without small plants; what is left:', sorted({o.data.name.split('.')[0] for o in bpy.data.collections['plants'].objects}))
    at = np.array([q[2] for q in rows])
    P, N = np.repeat(at, 6, 0), np.tile(SIX, (len(at), 1))
    extra = np.array(list(SPOTS.values()), 'f8')  # cars: parked ones and a few places on the road
    P, N = np.concatenate([P, np.repeat(extra, 6, 0)]), np.concatenate([N, np.tile(SIX, (len(extra), 1))])
    cube = without_sunlight(P, N, spp).reshape(-1, 6, 3)
    cube, more = cube[:len(at)], cube[len(at):]
    dump('cars_place', {k: v.tolist() for k, v in zip(SPOTS, more.round(4))})
    sun = np.array([-.5108, -.7574, .4067])
    sun /= np.linalg.norm(sun)
    rad = np.array([q[3] for q in rows])
    around = np.array([[0, 0, 0], [.7, 0, 0], [-.7, 0, 0], [0, .7, 0], [0, -.7, 0], [0, 0, .5]])
    Q = (at[:, None] + around[None] * rad[:, None, None]).reshape(-1, 3)
    sun_and_sky(True, False)
    share = bake(Q, np.tile(sun, (len(Q), 1)), 16, ('DIRECT',))[:, 1].reshape(-1, 6)
    share = (share / np.percentile(share, 99)).clip(0, 1).mean(1)
    save('plants_place', who=np.array([q[0] for q in rows]), M=np.array([q[1] for q in rows]), cube=cube, sun=share)
    log(len(rows), 'plants; light from above', np.percentile(cube[:, 4].mean(1), [5, 50, 95]).round(3), 'sun', np.percentile(share, [5, 50, 95]).round(2))


def main():
    import sys
    if 'place' not in sys.argv:
        own()
    if 'own' not in sys.argv:
        place(384)
