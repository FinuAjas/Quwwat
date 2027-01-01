"""Where grass grows, the tufts of wild grass, and the dry leaves on road and paths (step 6): public/goodhope3d/grass.png and litter.*"""
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
from common import *
from webfile import WebFile

C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]])  # y-up to z-up
RECT, STEP = (-40., -52., 88., 64.), .25  # Blender x0, y0, x1, y1
KIND = dict(wild1=.55, wild2=.9, wild3=.4, tuft1=.8, tuft2=.6, tuft3=.9)


def lawn(W, H, k=5):
    """how much of every cell is open soil between the walls of the plot (0..1): nothing lies or stands on it and no roof is above"""
    im, roof = Image.new('L', (W * k, H * k)), Image.new('L', (W * k, H * k))
    for name in ('shell_ground', 'shell_building'):
        P, mat, names = load(name)['P'], load(name)['mat'], undump(name)
        z = P[..., 2]
        low = (z.min(1) < .4) & ~np.isin(mat, [i for i, n in enumerate(names) if n in ('gh_soil', 'gh_verge')])
        for draw, pick in ((ImageDraw.Draw(im), low), (ImageDraw.Draw(roof), z.min(1) > 14)):
            for t in (P[pick][..., :2] - [RECT[0], RECT[3]]) * [k / STEP, -k / STEP]:
                draw.polygon([tuple(q) for q in t], fill=1, outline=1)
        if name == 'shell_ground':
            walls = P[mat == names.index('gh_bwall')].reshape(-1, 3)
    x, y = RECT[0] + (np.arange(W * k) + .5) * STEP / k, RECT[3] - (np.arange(H * k) + .5) * STEP / k
    inside = (x > walls[:, 0].min()) & (x < walls[:, 0].max()) & ((y > walls[:, 1].min()) & (y < walls[:, 1].max() + 8))[:, None]  # open at the back: the lawn goes on below the trees
    return (inside & (np.asarray(im) == 0) & (np.asarray(roof) == 0)).reshape(H, k, W, k).mean((1, 3))


def main():
    from shell import stage
    w = stage()
    W, H = round((RECT[2] - RECT[0]) / STEP), round((RECT[3] - RECT[1]) / STEP)
    m = np.zeros((H, W))
    x, y = RECT[0] + (np.arange(W) + .5) * STEP, RECT[3] - (np.arange(H) + .5) * STEP
    litter, tufts, r, r2 = [], [], np.random.default_rng(3), np.random.default_rng(8)
    for it in w.info['instances']:
        M = np.array(it['M']).reshape(3, 4)
        p, size = C @ M[:, 3], np.linalg.norm(M[:, 0])
        if it['what'] in KIND:
            v = KIND[it['what']]
            half = .53 * size if it['what'][0] != 't' else .28 * size
            i = np.flatnonzero(np.abs(x - p[0]) < half + STEP / 2)
            j = np.flatnonzero(np.abs(y - p[1]) < half + STEP / 2)
            m[np.ix_(j, i)] = np.maximum(m[np.ix_(j, i)], v * min(size, 1.2) / (1.06 if it['what'][0] != 't' else 1))
            if it['what'][0] in 'wt':  # as in the approved pictures: five tufts per patch across the road, one elsewhere
                A = C @ M[:, :3] @ C.T
                for _ in range(1 if it['what'][0] == 't' or p[1] > -17 else 5):
                    q = p + A @ [r2.uniform(-.5, .5), r2.uniform(-.5, .5), 0] * (it['what'][0] == 'w')
                    tufts.append((q[0], -q[1], r2.uniform(.16, .34) * min(size, 1.15) * dict(wild3=.8, tuft3=1.2).get(it['what'], 1), r2.random()))
        elif it['what'] == 'litter':
            A = C @ M[:, :3] @ C.T
            for _ in range(11):
                q = p + A @ [r.uniform(-1, 1), r.uniform(-1, 1), 0]
                litter.append((q[0], q[2] + .012, -q[1], r.uniform(.45, .95)))
    # the field across the road goes on to the grove; the approved list stops at y = -35
    far = (y[:, None] < -17.4) & (y[:, None] > -50) & (x[None] > -40) & (x[None] < 88)
    bumps = gaussian_filter(r.normal(size=(H, W)), 6)
    m = np.where(far, np.maximum(m, np.clip(.62 + bumps / bumps.std() * .22, .25, 1)), m)
    more = np.c_[r2.uniform(RECT[0], RECT[2], 1100), -r2.uniform(-50, -35, 1100), r2.uniform(.16, .36, 1100), r2.random(1100)]
    tufts = r2.permutation(np.r_[np.array(tufts), more])  # phones draw only the first ones
    im = np.zeros((H, W, 3), 'u1')
    im[..., 0], im[..., 1] = lawn(W, H) * 255, (gaussian_filter(m, .6) * 200).clip(0, 255)
    Image.fromarray(im).save(os.path.join(PUBLIC, 'grass.png'), optimize=True)
    a = np.array(litter)
    f = WebFile('litter')
    f.meta = dict(grass=dict(rect=RECT))
    f.raw('litter', dict(at=(np.c_[np.round(a[:, :3] * 200), np.round(a[:, 3] * 200)], 'i2')))
    f.raw('tufts', dict(at=(np.c_[np.round(tufts[:, :2] * 200), np.round(tufts[:, 2:] * 20000)], 'i2')))
    f.write()
    log(im.shape, len(a), 'leaves', len(tufts), 'tufts', {k: os.path.getsize(os.path.join(PUBLIC, k)) // 1024 for k in ('grass.png', 'litter.bin', 'litter.json')}, 'KB')


if __name__ == '__main__':
    main()
