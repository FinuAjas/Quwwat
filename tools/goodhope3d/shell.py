"""Step 1: the building and the site as triangles, without the faces nobody can ever see.

Writes shell_building.npz and shell_ground.npz to the work folder: corners P, normals N, material number, random number
per part, and the slat / glass coordinates of the approved model.
"""
import shutil

import bpy
import numpy as np
from common import *
import house
import interior
import lightbake
import shots_gh


def stage(name='outside', model=True):
    """the empty mockup scene for one of the approved shots; model=False: only its sun and its sky, without plants and surfaces"""
    sh = shots_gh.get(name)
    sh['dir'] = os.path.join(WORK, 'stage_' + name)
    os.makedirs(sh['dir'], exist_ok=True)
    for f in ('sky.exr', 'sky.npz'):
        shutil.copy(os.path.join(LIBRARY, 'out', 'gh_' + name, f), sh['dir'])
    if model:
        return house.GoodHope(sh)
    house.reset()
    w = object.__new__(house.World)
    w.shot, w.dir = sh, sh['dir']
    w.sun = w.sunvec()
    return w


def white_world():
    w = bpy.data.worlds.new('white')
    w.use_nodes = True
    next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (1, 1, 1, 1)
    bpy.context.scene.world = w


def spread(P, N, step):
    """points spread over triangles, at most `step` apart: positions, normals, number of the triangle"""
    n, a = face_normals(P)
    edge = np.linalg.norm(P - np.roll(P, 1, 1), axis=2).max(1)
    out = []
    for k in (1, 2, 4, 8, 16, 32):
        q = np.flatnonzero((edge > step * k / 2 if k > 1 else True) & (edge <= step * k if k < 32 else True))
        if not len(q):
            continue
        i, j = np.meshgrid(np.arange(k), np.arange(k), indexing='ij')
        low = i + j < k
        b = np.stack([(i[low] + 1 / 3) / k, (j[low] + 1 / 3) / k], -1)
        up = i + j < k - 1
        b = np.concatenate([b, np.stack([(i[up] + 2 / 3) / k, (j[up] + 2 / 3) / k], -1)])
        w = np.c_[1 - b.sum(1), b]
        out.append((np.einsum('ftx,st->fsx', P[q], w).reshape(-1, 3), np.repeat(n[q], len(w), 0), np.repeat(q, len(w))))
    return tuple(np.concatenate(x) for x in zip(*out))


def fewer(o, angle):
    """straighten curves a little: corners that turn less than `angle` degrees go"""
    import bmesh
    import math
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(angle), use_dissolve_boundaries=False, verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    me = bpy.data.meshes.new(o.name)
    bm.to_mesh(me)
    bm.free()
    for m in o.data.materials:
        me.materials.append(m)
    o.data = me


if __name__ == '__main__':
    w = stage()
    w.building()
    w.ground()
    site = [o for o in bpy.data.collections['site'].objects if o.type == 'MESH']
    for o in site:  # letters: far too many corners on their curves
        for part, angle in (('gold', 14), ('letters', 9)):
            if o.name.endswith(part):
                before = len(o.data.polygons)
                fewer(o, angle)
                log(o.name, before, '->', len(o.data.polygons), 'faces')
    parts = {}
    for name, objects in (('building', [o for o in site if o.name.startswith('building')]), ('ground', [o for o in site if not o.name.startswith('building')])):
        d, names = harvest(objects)
        d['js'] = harvest(objects, 'JS')[0]['uv']
        parts[name] = d, names
        log(name, len(d['P']), 'triangles')
    # what does the outside world shine on, with furnished rooms behind the windows and no ground in the way?
    for o in site:
        if not o.name.startswith('building') and not any(k in o.name for k in ('bwall', 'house', 'white')):
            bpy.data.objects.remove(o)
    f = interior.typical(seed=2)
    for n in range(5):
        w.furnish(f, n)
    white_world()
    for name, (d, names) in parts.items():
        if name == 'building':
            P, N, tri = spread(d['P'], d['N'], .5)
            got = lightbake.bake(P + N * .004, N, 24, ('DIRECT',), bounces=1).max(1)
            seen = np.zeros(len(d['P']), 'f4')
            np.maximum.at(seen, tri, got)
            keep = seen > .004
            for i, m in enumerate(names):
                q = d['mat'] == i
                log(f'{m:14s} {q.sum():6d} -> {(q & keep).sum():6d}')
            d = {k: v[keep] for k, v in d.items()}
            q = (got > .004) & keep[tri]
            save('shell_seen', at=P[q].astype('f4'), tri=(np.cumsum(keep) - 1)[tri[q]])
        save('shell_' + name, **d)
        dump('shell_' + name, names)
        log(name, len(d['P']), 'triangles kept')
