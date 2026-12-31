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
    raw, clean = (os.path.join(WORK, f'{k}{os.getpid()}.exr') for k in ('noisy', 'clean'))  # two scripts may run at the same time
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
    s.render.filepath = clean
    s.render.compositor_device = 'CPU'
    bpy.ops.render.render(write_still=True, scene=s.name)
    b = bpy.data.images.load(s.render.filepath)
    b.colorspace_settings.name = 'Non-Color'
    px = np.empty(w * h * b.channels, 'f4')
    b.pixels.foreach_get(px)
    out = px.reshape(h, w, -1)[::-1, :, :3].copy()
    for x in (a, b, i.image):
        bpy.data.images.remove(x)
    os.remove(raw)
    os.remove(clean)
    bpy.data.node_groups.remove(t)
    bpy.data.scenes.remove(s)
    return out


def _planes(img, m, s):
    """For every pixel the plane that fits its neighbourhood best (weights: a bell curve of width s): a slope in the light
    does not disturb it, even at the edge of an area. Returns its height there and how much noise of one pixel is left in it"""
    from scipy.ndimage import gaussian_filter
    f = lambda a, w, order: gaussian_filter(a, w, order=order, mode='constant')
    def moments(a, w):  # sums of a, a dx, a dy, a dx dx, a dx dy, a dy dy
        n = f(a, w, 0)
        return n, w ** 2 * f(a, w, (0, 1)), w ** 2 * f(a, w, (1, 0)), w ** 4 * f(a, w, (0, 2)) + w ** 2 * n, w ** 4 * f(a, w, (1, 1)), w ** 4 * f(a, w, (2, 0)) + w ** 2 * n
    def matrix(a, w):
        n, x, y, xx, xy, yy = moments(a, w)
        return np.stack([n, x, y, x, xx, xy, y, xy, yy], -1).reshape(*a.shape, 3, 3)
    A = matrix(m, s)
    A[..., 0, 0] += 1e-6
    A[..., 1, 1] += .08 * s * s * A[..., 0, 0]  # flatter where only a narrow strip is known
    A[..., 2, 2] += .08 * s * s * A[..., 0, 0]
    e = np.linalg.solve(A, np.broadcast_to(np.array([1., 0, 0])[:, None], (*m.shape, 3, 1)))[..., 0]  # weights of the three sums
    out = np.stack([sum(e[..., i] * t for i, t in enumerate(moments(img[..., c] * m, s)[:3])) for c in range(3)], -1)
    noise = np.einsum('...i,...ij,...j->...', e, matrix(m, s / 2 ** .5), e) / (4 * np.pi * s * s)
    return out, noise


def smooth(raw, ok, fine):
    """One area: averages over as wide a neighbourhood as the light allows. Starting from very wide ones, narrower ones
    are only believed where they differ by more than the noise can explain (edges of shadows, cones of lamps).
    raw = noisy light (h, w, 3), ok = where it is known, fine = the denoiser's result, the narrowest candidate on large areas"""
    from scipy.ndimage import gaussian_filter
    m = ok.astype('f8')
    g = lambda a, s: gaussian_filter(a, (s, s, 0) if a.ndim == 3 else s, mode='mirror')
    mean = lambda a, s: g(a * (m[..., None] if a.ndim == 3 else m), s) / np.maximum(g(m, s), 1e-4)[(...,) + (None,) * (a.ndim - 2)]
    lum = lambda a: a @ np.array([.3, .5, .2])
    raw = np.minimum(raw, 6 * mean(raw, 4) + 1e-4)  # single very bright pixels
    V = mean(lum(raw - mean(raw, 2)) ** 2, 6) * 1.05 + 1e-12  # noise of one pixel
    def fit(s):
        a, noise = _planes(raw, m, s)
        plain = mean(raw, s)
        return np.clip(a, plain * .4, plain * 2.5), noise
    out, _ = fit(9.)
    for s in (6., 4., 2.7, 1.8, 1.2, *([None] if min(m.shape) >= 48 else [])):  # on small areas the denoiser takes noise for a pattern
        a, noise = fit(s) if s else (fine, 1 / (4 * np.pi * 1.3 ** 2))
        d = lum(a - out)
        sure = g(d * d * m, max(s or 0, 1.5) * 1.6) / np.maximum(g(noise * V * m, max(s or 0, 1.5) * 1.6), 1e-12)  # 1 = what noise alone gives; it reaches 3 by chance here and there
        w = np.clip((sure - 3.5) / 5.5, 0, 1)
        w = g(w * w * (3 - 2 * w), 1)
        if s is None:  # where it kept the grain, it is of no use
            h1, h2 = lum(raw - mean(raw, 1.2)), lum(fine - mean(fine, 1.2))
            w = w * (1 - np.clip((mean(h1 * h2, 3) / (mean(h1 * h1, 3) + 1e-9) - .06) / .1, 0, 1))
        out = out + w[..., None] * (a - out)
    # the colour of light changes more slowly than its strength
    soft = mean(out, 6)
    return soft / np.maximum(lum(soft), 1e-6)[..., None] * lum(out)[..., None] * .75 + out * .25


def unseen(raw, ok, share, most):
    """places without any light next to lit ones: gaps between two walls, the space over a ceiling. Nobody sees them, and
    they must not darken the visible strip beside them"""
    from scipy.ndimage import binary_opening, uniform_filter
    lum = raw @ np.array([.3, .5, .2])
    mean = lambda n, m: uniform_filter(lum * m, n, mode='nearest') / np.maximum(uniform_filter(m, n, mode='nearest'), 1e-3)
    m = ok.astype('f8')
    for _ in range(2):  # rows, columns and spots that touch something; single dark pixels are only noise
        dark = (m > 0) & (lum < mean(5, m) * .08)
        for form in ((1, 5), (5, 1), (3, 3)):
            m[binary_opening(dark, np.ones(form))] = 0
    return ok & ((m == 0) | (mean(3, m) < min(mean(5, m).max() * share, most)))


def places(ok, least=9):
    """the separate places in one area, such as two rooms below one ceiling: (box, mask in the box) of each"""
    from scipy.ndimage import find_objects, label
    lab, n = label(ok)
    out = [(box, lab[box] == i) for i, box in enumerate(find_objects(lab), 1)]
    big = [(b, m) for b, m in out if m.sum() >= least and min(m.shape) >= 2]
    return big or [((slice(0, ok.shape[0]), slice(0, ok.shape[1])), ok)]


def clean(L, light, ok, passes=1, dark=(.012, .006)):
    """light of every pixel of a layout (charts.layout), ok = where it was worked out -> the same without noise.
    Small areas are repeated as in a mirror until the denoiser sees enough of them to tell noise from a pattern.
    dark: what is darker than this share of the area's brightest place, and than this, counts as a place nobody sees"""
    w, h, off = L['size'][:, 0].astype(int), L['size'][:, 1].astype(int), L['off']
    ok, raw = ok.astype(bool), light.astype('f8')
    before = ok.sum()
    for k in np.flatnonzero(np.minimum(w, h) >= 2):
        s = slice(off[k], off[k + 1])
        if ok[s].any():
            ok[s] &= ~unseen(raw[s].reshape(h[k], w[k], 3), ok[s].reshape(h[k], w[k]), *dark).ravel()
    log('places nobody sees', int(before - ok.sum()), 'of', int(before))
    # rooms that share a ceiling or a wall are cleaned one by one: light must not come through the wall between them
    from scipy.ndimage import distance_transform_edt
    out = raw.copy()
    charts._fill(out, ok, w, h, off)
    jobs = [(k, box, m) for k in np.flatnonzero(np.minimum(w, h) >= 2) if ok[off[k]:off[k + 1]].any() for box, m in places(ok[off[k]:off[k + 1]].reshape(h[k], w[k]))]
    whole = lambda a, k: a[off[k]:off[k + 1]].reshape(h[k], w[k], *a.shape[1:])
    result = _clean([whole(raw, k)[box] for k, box, m in jobs], [m for k, box, m in jobs], passes)
    have = np.zeros(len(ok), bool)
    for (k, box, m), e in zip(jobs, result):
        whole(out, k)[box][m] = e[m]
        whole(have, k)[box][m] = True
    for k in {k for k, box, m in jobs}:  # what is hidden continues its nearest neighbour
        i, j = distance_transform_edt(~whole(have, k), return_distances=False, return_indices=True)
        out[off[k]:off[k + 1]] = whole(out, k)[i, j].reshape(-1, 3)
    log('cleaned', len(jobs), 'places in', len(w), 'areas')
    return np.maximum(out, 0)


def _clean(raws, oks, passes):
    """noisy pictures and where they are known -> the same without noise"""
    h, w = np.array([m.shape for m in oks]).T
    off = np.r_[0, np.cumsum(w * h)]
    raw, ok = np.concatenate([r.reshape(-1, 3) for r in raws]), np.concatenate([m.ravel() for m in oks])
    light = raw.copy()
    charts._fill(light, ok, w, h, off)
    n = np.arange(len(w))
    rim = lambda s: np.maximum(RIM, (FIELD - s + 1) // 2)
    rx, ry = rim(w), rim(h)
    at, H = charts.pack([(int(w[k] + 2 * rx[k]), int(h[k] + 2 * ry[k])) for k in n], SIDE)
    im = np.zeros((int(H), SIDE, 3), 'f4')
    for (x, y), k in zip(at, n):
        im[y:y + h[k] + 2 * ry[k], x:x + w[k] + 2 * rx[k]] = np.pad(light[off[k]:off[k + 1]].reshape(h[k], w[k], 3), ((ry[k], ry[k]), (rx[k], rx[k]), (0, 0)), 'symmetric')
    for _ in range(passes):
        im = _run(im)
    log('denoised a sheet of', SIDE, 'x', int(H))
    return [smooth(raws[k].astype('f8'), oks[k], im[y + ry[k]:y + ry[k] + h[k], x + rx[k]:x + rx[k] + w[k]].astype('f8')) for (x, y), k in zip(at, n)]
