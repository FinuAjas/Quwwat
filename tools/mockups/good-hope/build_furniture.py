"""Turns the downloaded furniture into one Blender library: furn.blend.

Every piece becomes one mesh that stands on z = 0, centred on its footprint, facing -y.
usage: python build_furniture.py [--sheet]   (--sheet also renders a contact sheet to check the pieces)
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, '..', 'lib'), HERE]
import bpy
import numpy as np
from mathutils import Matrix
from bl import reset
from get_furniture import OUT, PICKS
from paths import S

LIBRARY = os.path.join(S, 'furn.blend')
WALL = ('art', 'mirror', 'clock')  # hang on a wall: origin in the middle of the back
HANG = ('fan', 'pendant')          # hang from the ceiling: origin at the top


def load(name, model, size):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT, model + '.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    parts = [o for o in new if o.type == 'MESH']
    for o in parts:
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix()
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    me = o.data
    v = np.empty(len(me.vertices) * 3, 'f4')
    me.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    lo, hi = v.min(0), v.max(0)
    mid = (lo + hi) / 2
    if name.startswith(WALL):
        shift = (-mid[0], -hi[1], -mid[2])
    elif name.startswith(HANG):
        shift = (-mid[0], -mid[1], -hi[2])
    else:
        shift = (-mid[0], -mid[1], -lo[2])
    me.transform(Matrix.Translation([float(x) for x in shift]))
    me.name = name
    for mat in me.materials:
        mat.name = 'abo_' + name
        for node in mat.node_tree.nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                im = node.image
                if max(im.size) > size:
                    k = size / max(im.size)
                    im.scale(max(1, int(im.size[0] * k)), max(1, int(im.size[1] * k)))
                    im.pack()
    me.use_fake_user = True
    for x in list(new):
        if x.name in bpy.data.objects:
            bpy.data.objects.remove(x)
    return me, hi - lo


def throws(dims):
    """a folded blanket over the foot of every bed, laid on the real shape of the bed"""
    from mathutils.bvhtree import BVHTree
    from scipy.ndimage import gaussian_filter, maximum_filter
    import gh_mats
    from bl import mesh_data
    colours = dict(bedA=(.085, .135, .070), bedB=(.115, .175, .100), bedC=(.42, .20, .045))
    for name, c in colours.items():
        me, (w, d, _) = bpy.data.meshes[name], dims[name]
        v = np.empty(len(me.vertices) * 3, 'f4')
        me.vertices.foreach_get('co', v)
        bv = BVHTree.FromPolygons(v.reshape(-1, 3).tolist(), [list(p.vertices) for p in me.polygons])
        x, y = np.arange(-w / 2 - .02, w / 2 + .021, .011), np.linspace(-d / 2 + .20, -d / 2 + .86, 56)
        h = np.array([[(bv.ray_cast((a, b_, 3), (0, 0, -1))[0] or (0, 0, 0))[2] for b_ in y] for a in x])
        top = float(np.median(h[np.abs(x) < w * .3]))
        rng = np.random.default_rng(3)
        z = np.maximum(maximum_filter(h, (5, 3)), top - .30)
        z = gaussian_filter(z, (1.1, 2.5)) + .012
        folds = gaussian_filter(rng.normal(size=z.shape), (9, 3.5))
        z += .007 * np.clip(folds / folds.std(), -1, 2)
        yy = np.broadcast_to(y, z.shape) + .010 * np.sin(np.linspace(0, 9, len(x)))[:, None]
        g = np.stack([np.broadcast_to(x[:, None], z.shape), yy, z], -1)
        i, j = np.meshgrid(np.arange(len(x) - 1), np.arange(len(y) - 1), indexing='ij')
        q = (i * len(y) + j).ravel()
        uv = np.stack(np.broadcast_arrays(x[:, None], y[None]), -1).reshape(-1, 2)
        me2 = mesh_data('throw_' + name, g.reshape(-1, 3), np.stack([q, q + len(y), q + len(y) + 1, q + 1], -1), uv=uv, mats=[gh_mats.fabric('throw_' + name, c, 0, 330)])
        me2.use_fake_user = True
        print(name, 'mattress top', round(top, 3))


def main():
    reset()
    dims = {}
    for name, (model, size) in PICKS.items():
        me, d = load(name, model, size)
        dims[name] = d
        print(f'{name:10s} {model} {d.round(2)} {len(me.polygons)}', flush=True)
    throws(dims)
    bpy.ops.wm.save_as_mainfile(filepath=LIBRARY, compress=True)
    print(round(os.path.getsize(LIBRARY) / 1e6), 'MB')
    if '--sheet' in sys.argv:
        sheet(dims)


def sheet(dims):
    from bl import G, camera, cycles, obj, plain
    names = list(PICKS)
    cols, cell = 10, 1.0
    for i, n in enumerate(names):
        d = dims[n]
        k = .82 / max(d)
        x, z = i % cols * cell, -(i // cols) * cell
        M = np.diag([k, k, k, 1.0])
        a = math.radians(-32)
        R = np.eye(4)
        R[:2, :2] = [[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]
        M = R @ M
        M[:3, 3] = (x, 0, z - (0 if n.startswith(WALL) else -.38 if n.startswith(HANG) else .38))
        obj(bpy.data.meshes[n], n, M)
    g = G('world', True)
    b = g.n('Background')
    b.inputs[0].default_value = (1, 1, 1, 1)
    b.inputs[1].default_value = .8
    bpy.context.scene.world = g.done(b.outputs[0])
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy = 2.5
    o = bpy.data.objects.new('sun', l)
    o.rotation_euler = (math.radians(50), 0, math.radians(-30))
    bpy.context.scene.collection.objects.link(o)
    rows = (len(names) + cols - 1) // cols
    cx, cz = (cols - 1) / 2, -(rows - 1) / 2
    cam = camera((cx, -40, cz + 14), (cx, 0, cz), 50)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = cols
    s = cycles(1600, 160 * rows, 24, .05)
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'JPEG'
    s.render.filepath = os.path.join(S, 'furn_sheet.jpg')
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
