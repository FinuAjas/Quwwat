"""The sky of the outside mockup as a full panorama, before the hills are added (see around.py)."""
import numpy as np
from common import *
import cloudsky
import shots_gh

LOW, HIGH = -1., 48.
WIDTH = 6144


def directions(az, el):
    """compass bearing (0 = +y) and height, both in degrees -> unit vectors"""
    a, e = np.radians(az), np.radians(el)
    return np.stack([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)], -1)


def graded(c):
    """the colours of the clouds in the mockups"""
    k = shots_gh.CLOUDS
    l = (c @ np.array([.2126, .7152, .0722]))[..., None]
    w = np.clip((c[..., :1] - c[..., 2:]) / (c[..., :1] + 1e-6) * 1.6, 0, 1)
    return np.maximum(l + (c - l) * k[0], 0) * (1 + w * np.array([.05, -k[1], k[2]]))


if __name__ == '__main__':
    d = shots_gh.DAY
    s = cloudsky.Sky(el=d['sun'][0], az=d['sun'][1], **d['sky'])
    log('sky ready')
    # left edge = north = +y, as in src/hero/lighting.js
    gone = None
    for name, W, H, lo, hi in (('dome', 3072, 768, 0., 90.), ('strip', WIDTH, round(WIDTH / 360 * (HIGH - LOW)), LOW, HIGH)):
        az, el = np.meshgrid((np.arange(W) + .5) / W * 360, hi - (np.arange(H) + .5) / H * (hi - lo))
        rays = directions(az, np.maximum(el, .03))
        c = np.concatenate([s.rad(rays[i:i + 48], 90, 0.) for i in range(0, H, 48)])
        c, out = cloudsky.tidy(c, s.plain(rays), hi, lo, dome=gone)
        gone = out if gone is None else gone  # the strip follows the dome where both are seen
        save('sky_' + name, sky=graded(c).astype('f2'), lo=lo, hi=hi, T=s.T, E=s.E, amb=s.amb, sun=s.sun)
        log(name, c.shape, 'brightest', c.max().round(2))
