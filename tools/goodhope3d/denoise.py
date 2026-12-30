"""Takes the noise out of light pictures with the denoiser that is built into Blender.

Every flat area is laid out with a rim that mirrors its own edge, so that nothing bleeds in from its neighbours.
"""
import os

import bpy
import numpy as np
from common import *
import charts

RIM, FIELD, SIDE = 16, 80, 3072


def _run(im):
    """one HDR picture (height, width, 3) through the compositor's Denoise node"""
    h, w = im.shape[:2]
    s = bpy.data.scenes.new('denoise')
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.file_format, s.render.image_settings.color_mode, s.render.image_settings.color_depth = 'OPEN_EXR', 'RGB', '32'
    a = bpy.data.images.new('noisy', w, h, alpha=False, float_buffer=True)
    a.colorspace_settings.name = 'Non-Color'
    a.pixels.foreach_set(np.concatenate([im[::-1], np.ones((h, w, 1), 'f4')], -1).astype('f4').ravel())
    raw = os.path.join(WORK, 'noisy.exr')
    a.filepath_raw, a.file_format = raw, 'OPEN_EXR'
    a.save()
    t = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    t.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    i, d, o = t.nodes.new('CompositorNodeImage'), t.nodes.new('CompositorNodeDenoise'), t.nodes.new('NodeGroupOutput')
    i.image = bpy.data.images.load(raw)
    i.image.colorspace_settings.name = 'Non-Color'
    d.inputs['HDR'].default_value = True
    t.links.new(i.outputs[0], d.inputs['Image'])
    t.links.new(d.outputs[0], o.inputs[0])
    s.compositing_node_group, s.render.use_compositing, s.render.use_sequencer = t, True, False
    s.render.filepath = os.path.join(WORK, 'clean.exr')
    s.render.compositor_device = 'CPU'
    bpy.ops.render.render(write_still=True, scene=s.name)
    b = bpy.data.images.load(s.render.filepath)
    b.colorspace_settings.name = 'Non-Color'
    px = np.empty(w * h * b.channels, 'f4')
    b.pixels.foreach_get(px)
    out = px.reshape(h, w, -1)[::-1, :, :3].copy()
    for x in (a, b, i.image):
        bpy.data.images.remove(x)
    bpy.data.node_groups.remove(t)
    bpy.data.scenes.remove(s)
    return out


def smooth(raw, ok, fine):
    """One area: averages over as wide a neighbourhood as the light allows. Starting from very wide averages, narrower ones
    are only believed where they differ by more than the noise can explain (edges of shadows, cones of lamps).
    raw = noisy light (h, w, 3), ok = where it is known, fine = the denoiser's result, the narrowest candidate on large areas"""
    from scipy.ndimage import gaussian_filter
    m = ok.astype('f8')
    g = lambda a, s: gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s, mode='mirror')
    mean = lambda a, s: g(a * (m[..., None] if a.ndim == 3 else m), s) / np.maximum(g(m, s), 1e-4)[(...,) + (None,) * (a.ndim - 2)]
    lum = lambda a: a @ np.array([.3, .5, .2])
    wide = mean(raw, 4)
    raw = np.minimum(raw, 6 * wide + 1e-4)  # single very bright pixels
    mid = mean(raw, 2)
    V = mean(lum(raw - mid) ** 2, 6) * 1.05 + 1e-12  # noise of one pixel
    out = mean(raw, 9)
    for s in (6., 4., 2.7, 1.8, *([None] if min(m.shape) >= 48 else [])):  # on small areas the denoiser takes noise for a pattern
        a = fine if s is None else mean(raw, s)
        k = 4 * np.pi * (s or 1.3) ** 2 * np.clip(g(m, s or 1.3), .1, 1)  # pixels in this average
        d = lum(a - out)
        sure = g(d * d, max(s or 0, 1.5)) / (V / k)
        w = np.clip((sure - 2.) / 4, 0, 1)
        out = out + (g(w * w * (3 - 2 * w), 1))[..., None] * (a - out)
    return out


def clean(L, light, ok, passes=1):
    """light of every pixel of a layout (charts.layout), ok = where it was worked out -> the same without noise.
    Small areas are repeated as in a mirror until the denoiser sees enough of them to tell noise from a pattern"""
    w, h, off = L['size'][:, 0].astype(int), L['size'][:, 1].astype(int), L['off']
    ok, raw = ok.astype(bool), light.astype('f8')
    light = raw.copy()
    charts._fill(light, ok, w, h, off)
    n = np.flatnonzero(np.minimum(w, h) >= 2)
    rim = lambda s: np.maximum(RIM, (FIELD - s + 1) // 2)
    rx, ry = rim(w), rim(h)
    at, H = charts.pack([(int(w[k] + 2 * rx[k]), int(h[k] + 2 * ry[k])) for k in n], SIDE)
    im = np.zeros((int(H), SIDE, 3), 'f4')
    for (x, y), k in zip(at, n):
        im[y:y + h[k] + 2 * ry[k], x:x + w[k] + 2 * rx[k]] = np.pad(light[off[k]:off[k + 1]].reshape(h[k], w[k], 3), ((ry[k], ry[k]), (rx[k], rx[k]), (0, 0)), 'symmetric')
    for _ in range(passes):
        im = _run(im)
    out = light.copy()
    for (x, y), k in zip(at, n):
        s = slice(off[k], off[k + 1])
        if ok[s].any():
            out[s] = smooth(raw[s].reshape(h[k], w[k], 3), ok[s].reshape(h[k], w[k]), im[y + ry[k]:y + ry[k] + h[k], x + rx[k]:x + rx[k] + w[k]].astype('f8')).reshape(-1, 3)
    log('cleaned', len(n), 'of', len(w), 'areas in a sheet of', SIDE, 'x', int(H))
    return np.maximum(out, 0)
