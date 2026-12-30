"""Shared by the scripts that turn the Good Hope mockup scene into the files of the live 3D model.

The scene itself (building, rooms, garden, people, cars) comes from ../mockups/good-hope, so the live model and the
approved pictures are made from the same parts. Everything here works in Blender's axes (x along the front, y into the
plot, z up, metres) and is turned to three.js axes (y up) only when it is written.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
MOCK = os.path.join(HERE, '..', 'mockups')
sys.path[:0] = [HERE, os.path.join(MOCK, 'good-hope'), os.path.join(MOCK, 'lib'), MOCK]
import numpy as np

from paths import S as LIBRARY  # folder of the mockup tools: $MOCKUP_WORK or .cache/mockups

WORK = os.path.join(LIBRARY, 'live')
PUBLIC = os.path.join(HERE, '..', '..', 'public', 'goodhope3d')
os.makedirs(WORK, exist_ok=True)
_t = time.time()


def log(*a):
    print(f'[{time.time() - _t:6.1f}s]', *a, flush=True)


def harvest(objects, uv=None):
    """triangles of Blender objects: corners P, corner normals N, material name index, random number and one uv layer"""
    import bpy
    out, names = [], []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objects:
        me = o.evaluated_get(dg).to_mesh() if o.modifiers else o.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        if not n:
            continue
        get = lambda what, width, kind: (lambda a: (me.loop_triangles.foreach_get(what, a), a.reshape(n, width))[1])(np.empty(n * width, kind))
        loops, verts = get('loops', 3, 'i4'), get('vertices', 3, 'i4')
        mi = get('material_index', 1, 'i4')[:, 0]
        V = np.empty(len(me.vertices) * 3, 'f4')
        me.vertices.foreach_get('co', V)
        CN = np.empty(len(me.loops) * 3, 'f4')
        me.corner_normals.foreach_get('vector', CN)
        M = np.array(o.matrix_world)
        V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        CN = CN.reshape(-1, 3) @ np.linalg.inv(M[:3, :3])
        CN /= np.maximum(np.linalg.norm(CN, axis=1, keepdims=True), 1e-12)
        P, N = V[verts], CN[loops]
        if np.linalg.det(M[:3, :3]) < 0:
            P, N, loops, verts = P[:, ::-1], N[:, ::-1], loops[:, ::-1], verts[:, ::-1]
        local = []
        for m in me.materials:
            name = m.name.split('.')[0]
            if name not in names:
                names.append(name)
            local.append(names.index(name))
        r = np.zeros(len(me.vertices), 'f4')
        if 'r' in me.attributes:
            me.attributes['r'].data.foreach_get('value', r)
        U = np.zeros((n, 3, 2), 'f4')
        layer = me.uv_layers.get(uv) if uv else (me.uv_layers[0] if me.uv_layers else None)
        if layer:
            a = np.empty(len(me.loops) * 2, 'f4')
            layer.data.foreach_get('uv', a)
            U = a.reshape(-1, 2)[loops]
        out.append((P.astype('f4'), N.astype('f4'), np.array(local, 'i4')[mi], r[verts[:, 0]], U, np.full(n, len(out), 'i4')))
    P, N, mat, r, U, part = (np.concatenate(a) for a in zip(*out))
    return dict(P=P, N=N, mat=mat, r=r, uv=U, part=part), names


def face_normals(P):
    g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]).astype('f8')
    a = np.linalg.norm(g, axis=1)
    return g / np.maximum(a, 1e-14)[:, None], a / 2


def save(name, **arrays):
    np.savez(os.path.join(WORK, name + '.npz'), **arrays)


def load(name):
    return dict(np.load(os.path.join(WORK, name + '.npz'), allow_pickle=False))


def dump(name, data):
    json.dump(data, open(os.path.join(WORK, name + '.json'), 'w'))


def undump(name):
    return json.load(open(os.path.join(WORK, name + '.json')))
