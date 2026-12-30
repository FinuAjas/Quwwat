"""Step 2b: which share of the sun reaches the level ground (for the far picture, where the live shadows end)."""
import numpy as np
from common import *
import lightbake
import outside

if __name__ == '__main__':
    w = outside.build(rooms=False)
    rects = undump('ground_rects')
    up = w.sun[2] / 1.
    lightbake.sun_and_sky(True, False)
    for name, spp in (('far', 48), ('near', 24)):
        b, g = load(f'baked_ground.{name}'), rects[name]
        H, W = b['shape']
        x0, y0, x1, y1 = g['rect']
        x, y = np.meshgrid(x0 + (np.arange(W) + .5) * (x1 - x0) / W, y1 - (np.arange(H) + .5) * (y1 - y0) / H)
        P = np.stack([x.ravel(), y.ravel(), np.full(x.size, .035)], -1)
        E = lightbake.bake(P, np.tile([0, 0, 1.], (len(P), 1)), spp, ('DIRECT',), bounces=1).mean(1)
        full = np.percentile(E, 99)
        save(f'ground_sun_{name}', sun=np.clip(E / full, 0, 1).astype('f4'))
        log(name, 'share in the sun', (E > full * .5).mean().round(3), 'full', full.round(3), 'sun height', round(float(up), 3))
