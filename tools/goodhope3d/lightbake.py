"""Works out the light that arrives at any list of points, with Blender Cycles.

Every point becomes a tiny triangle that owns one pixel of a picture; Cycles "bakes" that picture. The triangles are
invisible to all other rays, so points can be placed anywhere: in a grid on a wall, at the corners of a window frame,
on every leaf of a plant. The result is irradiance / pi, the brightness of a white matt surface at that point.
"""
import bpy
import numpy as np
from bl import mesh_data, obj
from common import log

SIDE = 1024


def _probe_material():
    m = bpy.data.materials.new('probe')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out, d = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs[0].default_value = (.8, .8, .8, 1)
    t.links.new(d.outputs[0], out.inputs[0])
    tex = t.nodes.new('ShaderNodeTexImage')
    t.nodes.active = tex
    return m, tex


def settings(spp, bounces=5, clamp=0., threads=4):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    c = s.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.use_denoising = 'CPU', spp, False, False
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = bounces + 1, bounces, 2, 4, 24
    c.sample_clamp_indirect, c.sample_clamp_direct = clamp, 0
    c.caustics_reflective = c.caustics_refractive = False
    c.blur_glossy, c.use_light_tree = 1., True
    s.render.use_persistent_data = False
    s.render.threads_mode, s.render.threads = 'FIXED', threads
    return s


def bake(P, N, spp=64, passes=('DIRECT', 'INDIRECT'), bounces=5, clamp=12., size=.0012, threads=4, chunk=SIDE * SIDE):
    """light at points P with normals N -> (n, 3)"""
    P, N = np.asarray(P, 'f8'), np.asarray(N, 'f8')
    s = settings(spp, bounces, clamp, threads)
    out = np.zeros((len(P), 3), 'f4')
    mat, tex = _probe_material()
    for a in range(0, len(P), chunk):
        p, n = P[a:a + chunk], N[a:a + chunk]
        k = len(p)
        h = np.where(np.abs(n[:, 2:3]) < .9, [[0, 0, 1.]], [[1., 0, 0]])
        t = np.cross(n, h)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        b = np.cross(n, t)
        ang = np.array([0, 2 * np.pi / 3, 4 * np.pi / 3])
        V = (p[:, None] + size * (np.cos(ang)[None, :, None] * t[:, None] + np.sin(ang)[None, :, None] * b[:, None])).reshape(-1, 3)
        rows = -(-k // SIDE)
        i = np.arange(k)
        px = np.stack([i % SIDE + .5, i // SIDE + .5], -1)
        uv = (px[:, None] + .42 * np.stack([np.cos(ang), np.sin(ang)], -1)[None]).reshape(-1, 2) / [SIDE, rows]
        im = bpy.data.images.new('probe', SIDE, rows, alpha=False, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        tex.image = im
        o = obj(mesh_data('probe', V, np.arange(3 * k).reshape(-1, 3), uv=uv, smooth=False, mats=[mat]), 'probe')
        o.visible_diffuse = o.visible_glossy = o.visible_transmission = o.visible_volume_scatter = o.visible_shadow = False
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        s.render.bake.margin = 0
        s.render.bake.use_clear = True
        s.render.bake.use_selected_to_active = False
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=set(passes), margin=0, use_clear=True)
        px = np.empty(SIDE * rows * 4, 'f4')
        im.pixels.foreach_get(px)
        out[a:a + chunk] = px.reshape(-1, 4)[:k, :3]
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
        tex.image = None
        bpy.data.images.remove(im)
        log('baked', a + k, 'of', len(P), 'points at', spp, 'samples')
    bpy.data.materials.remove(mat)
    return out


def sun_and_sky(sun=True, sky=True):
    """switch the lights of the scene on or off"""
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT' and o.data.type == 'SUN':
            o.hide_render = not sun
    w = bpy.context.scene.world
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    if 'keep' not in w:
        w['keep'] = bg.inputs[1].default_value
    bg.inputs[1].default_value = w['keep'] if sky else 0.


def without_sunlight(P, N, spp=64, **k):
    """everything except the sun's direct light, which the live model adds itself"""
    sun_and_sky(True, True)
    a = bake(P, N, spp, ('INDIRECT',), **k)
    sun_and_sky(False, True)
    b = bake(P, N, max(4, spp // 2), ('DIRECT',), **k)  # plain sky light is far less noisy
    sun_and_sky(True, True)
    return a + b
