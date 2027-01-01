"""Pictures of the surroundings for the live model.

    python sky.py                 clouds (dome and strip)
    python around.py hills        forested hills on all sides
    python around.py site         what windows, glass and cars mirror: the whole scene as a panorama
    python around.py write        public/goodhope3d/sky/*.webp, for phones in sky/small
    python around.py clouds       only the sky with its hills (sky-dome and sky-horizon), without the panorama of `site`

All of them are full circles, left edge = north (+y in Blender, -z in three.js). `around` stores brightness as a cube root (1 = 36).
"""
import sys

import numpy as np
from common import *

HILL_LOW, HILL_HIGH, WIDTH = -1., 9., 6144
SITE_LOW, SITE_HIGH, SITE_WIDTH = -40., 50., 3072
# the half towards the road as the front glass sees it, the other half as the glass at the back sees it: place, from bearing, to bearing (0 = south)
SITE = dict(site_front=((14.5, -1.0, 8), -96, 96), site_back_a=((14.5, 17.3, 8), -180, -84), site_back_b=((14.5, 17.3, 8), 84, 180))
FOG, FOG_HEIGHT = .00022, 60.


def pano(path, at, width, low, high, spp, west_east=(-180, 180)):
    """a panorama facing the road (-y) into an EXR file; the middle is south"""
    import bl
    import bpy
    from mathutils import Matrix, Vector
    a0, a1 = west_east
    s = bl.cycles(round(width * (a1 - a0) / 360), round(width * (high - low) / 360), spp, .02, bounces=(5, 3, 3, 6, 24))
    s.render.film_transparent = True
    c = bpy.data.cameras.new('pano')
    c.type = 'PANO'
    where = c if hasattr(c, 'panorama_type') else c.cycles
    where.panorama_type = 'EQUIRECTANGULAR'
    where.latitude_min, where.latitude_max = np.radians(low), np.radians(high)
    where.longitude_min, where.longitude_max = np.radians(a0), np.radians(a1)
    c.clip_start, c.clip_end = .05, 20000
    o = bpy.data.objects.new('pano', c)
    o.matrix_world = Matrix.Translation(at) @ Vector((0, -1, 0)).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    s.collection.objects.link(o)
    s.camera = o
    v = s.view_layers[0]
    v.use_pass_z = True
    f = s.render.image_settings
    f.media_type, f.file_format, f.color_depth, f.exr_codec = 'MULTI_LAYER_IMAGE', 'OPEN_EXR_MULTILAYER', '32', 'ZIP'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log('rendered', path, s.render.resolution_x, s.render.resolution_y)


def hills():
    import bpy
    from bl import col, mesh
    from scipy.ndimage import gaussian_filter
    from shell import stage
    import gh_mats
    stage(model=False).light()
    r = np.random.default_rng(12)
    na, nr = 2200, 170
    ang = np.linspace(0, 2 * np.pi, na, endpoint=False)
    R = np.geomspace(420, 7500, nr)
    noise = np.zeros((na, nr))
    for k, amp in ((70, 1.), (28, .46), (12, .20), (4, .06)):
        g = gaussian_filter(r.normal(size=(na, nr)), (k, k * .30), mode=('wrap', 'nearest'))
        noise += amp * g / g.std()
    # low in front (towards the river and the town), higher behind the building: Koduvally lies in a valley of the Ghats
    side = .62 + .30 * np.cos(ang - np.radians(65)) + .12 * np.cos(2 * ang + 1.)
    rise = np.interp(R, [420, 1200, 2600, 5200, 7500], [0, 10, 125, 340, 430])
    H = np.maximum(rise * np.clip(side[:, None] + .27 * noise, .05, 1.6), 0) - 1
    crown = gaussian_filter(r.normal(size=(na, nr)), 1.0, mode=('wrap', 'nearest'))
    H += crown / crown.std() * np.interp(R, [420, 1500], [1.5, 7])
    V = np.stack([14.5 + R * np.cos(ang)[:, None], -6 + R * np.sin(ang)[:, None], H], -1)
    i, j = np.meshgrid(np.arange(na), np.arange(nr - 1), indexing='ij')
    b, n = (i * nr + j).ravel(), ((i + 1) % na * nr + j).ravel()
    mesh('hills', V.reshape(-1, 3), np.stack([b, n, n + 1, b + 1], -1), gh_mats.forest('gh_forest'), col('hills'))
    log('hills')
    pano(os.path.join(WORK, 'hills.exr'), (14.5, -14, 8), WIDTH, HILL_LOW, HILL_HIGH, 48)


def site():
    import outside
    w = outside.build()
    log('scene')
    for name in [a for a in sys.argv if a in SITE] or SITE:
        at, a0, a1 = SITE[name]
        pano(os.path.join(WORK, name + '.exr'), at, SITE_WIDTH, SITE_LOW, SITE_HIGH, 48, (a0, a1))


def layers(path):
    import OpenEXR
    ch = {}
    for p in OpenEXR.File(path, separate_channels=True).parts:
        ch.update({k: np.asarray(v.pixels, 'f4') for k, v in p.channels.items()})
    get = lambda end: next(v for k, v in ch.items() if k.endswith(end))
    z = next(v for k, v in ch.items() if '.Depth.' in k)
    return np.stack([get('Combined.' + c) for c in 'RGB'], -1), get('Combined.A')[..., None], np.minimum(z[..., 0] if z.ndim == 3 else z, 20000)


def bearings(W, H, low, high, a0=0., a1=360.):
    from sky import directions
    az, el = np.meshgrid(a0 + (np.arange(W) + .5) / W * (a1 - a0), high - (np.arange(H) + .5) / H * (high - low))
    return directions(az, el)


def haze(rgb, a, dist, d, height, q):
    """the same air as in the mockups (finish.py) and the live model (lighting.js)"""
    t = d[..., 2] * dist / FOG_HEIGHT
    small = np.abs(t) < 1e-3
    k = np.where(small, 1, (1 - np.exp(-np.clip(t, -20, 20))) / np.where(small, 1, t))
    T = np.exp(-np.clip(FOG * np.exp(-height / FOG_HEIGHT) * k * dist, 0, 6)[..., None] * [.86, 1., 1.22])
    c = np.clip(d @ (q['sun'] / np.linalg.norm(q['sun'])), -1, 1)
    hg = lambda g: .0795775 * (1 - g * g) / (1 + g * g - 2 * g * c) ** 1.5
    into = q['T'] * float(q['E']) * (.7 * hg(.72) + .3 * hg(0.))[..., None] * .42 + q['amb'] * float(q['E'])
    return rgb * T + into * (1 - T) * a


def resize(c, W, H):
    from PIL import Image
    return np.stack([np.asarray(Image.fromarray(c[..., k].astype('f4')).resize((W, H), Image.LANCZOS)) for k in range(3)], -1)


def store(c, name, quality):
    from PIL import Image
    path = os.path.join(PUBLIC, 'sky', name + '.webp')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    v = np.clip(np.maximum(c, 0) / 36, 0, 1) ** (1 / 3) * 255
    # no noise against bands here: at any useful size the compression turns it into small squares
    Image.fromarray((v + .5).clip(0, 255).astype('u1')).save(path, quality=quality, method=6, use_sharp_yuv=True)
    log(name, c.shape, os.path.getsize(path) // 1024, 'KB')


def clouds():
    """the sky itself is stored with finer steps than what it is mirrored in: see mockups/lib/skycode.py"""
    import skycode
    keep = lambda c, name, quality: log(name, c.shape, skycode.store(c, os.path.join(PUBLIC, 'sky', name + '.webp'), quality), 'KB')
    dome, strip = load('sky_dome'), load('sky_strip')
    sky, lo, hi = strip['sky'].astype('f4'), float(strip['lo']), float(strip['hi'])
    H, W = sky.shape[:2]
    rgb, a, z = layers(os.path.join(WORK, 'hills.exr'))
    d = np.roll(bearings(W, rgb.shape[0], HILL_LOW, HILL_HIGH), W // 2, 1)  # the EXR's middle is south
    veil = haze(rgb, a, z, d, 8., strip)
    veil, a = np.roll(veil, W // 2, 1), np.roll(a, W // 2, 1)
    r0 = round((hi - HILL_HIGH) / (hi - lo) * H)
    n = min(len(veil), H - r0)
    sky[r0:r0 + n] = veil[:n] + sky[r0:r0 + n] * (1 - a[:n])
    if r0 + n < H:
        sky[r0 + n:] = sky[r0 + n - 1]
    save('sky_full', sky=sky.astype('f2'))
    keep(sky, 'sky-horizon', 82)
    keep(resize(sky, 4096, round(H * 4096 / W)), 'small/sky-horizon', 80)  # 4096 = the widest picture every phone takes
    dm = dome['sky'].astype('f4')
    keep(dm, 'sky-dome', 82)
    keep(resize(dm, 2048, 512), 'small/sky-dome', 80)
    return sky, dm, lo, hi, strip


def write():
    sky, dm, lo, hi, strip = clouds()
    W, H = SITE_WIDTH, SITE_WIDTH // 2
    whole = np.zeros((H, W, 3), 'f4')
    el = 90 - (np.arange(H) + .5) / H * 180
    big, mid = resize(sky, W, round((hi - lo) / 180 * H)), resize(dm, W, H // 2)
    s0 = round((90 - hi) / 180 * H)
    whole[:H // 2] = mid
    fade = np.clip((hi - el) / 6, 0, 1)[:, None, None]
    e = min(H, s0 + len(big))
    whole[s0:e] = whole[s0:e] * (1 - fade[s0:e]) + big[:e - s0] * fade[s0:e]
    whole[e:] = np.array([.05, .065, .035]) * 6
    row = round((90 - SITE_HIGH) / 180 * H)
    out, weight = np.zeros_like(whole), np.zeros((H, W, 1), 'f4')
    for name, ((*_, height), a0, a1) in SITE.items():
        rgb, a, z = layers(os.path.join(WORK, name + '.exr'))
        h, w = rgb.shape[:2]
        az = 180 + a0 + (np.arange(w) + .5) / w * (a1 - a0)  # bearing: 180 = south
        v = haze(rgb, a, z, bearings(w, h, SITE_LOW, SITE_HIGH, 180 + a0, 180 + a1), height, strip)
        cols = np.round(az / 360 * W - .5).astype(int) % W
        soft = np.clip(np.minimum(az - az[0], az[-1] - az) / 12, 0, 1) if name == 'site_front' else np.clip(1 - np.minimum(np.abs(az - 84), np.abs(az - 276)) / 12 * (np.abs(az - 180) < 96), 0, 1)
        soft = np.maximum(soft, 1e-4)[None, :, None].astype('f4')
        view = v + whole[row:row + h][:, cols] * (1 - a)
        np.add.at(out, (slice(row, row + h), cols), view * soft)
        np.add.at(weight, (slice(row, row + h), cols), np.broadcast_to(soft, (h, w, 1)))
    full = np.where(weight > 0, out / np.maximum(weight, 1e-6), whole)
    last = row + round((SITE_HIGH - SITE_LOW) / 180 * H)
    if last < H:  # straight down: the road
        full[last:] = full[last - 1:last].mean(1, keepdims=True)
    save('around', c=full.astype('f2'))
    store(full, 'around', 86)
    store(resize(full, W // 2, H // 2), 'small/around', 86)


if __name__ == '__main__':
    dict(hills=hills, site=site, write=write, clouds=clouds)[sys.argv[1]]()
