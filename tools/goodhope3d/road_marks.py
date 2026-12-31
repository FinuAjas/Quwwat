"""Cracks (red) and oil stains (green) of the road, a picture that repeats every 12 metres."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from common import *

N, SIZE = 1024, 12.


def noise(rng, cells, octaves=5, rough=.6):
    """cloudy noise that repeats, 0 mean, about 1 wide"""
    out, a = np.zeros((N, N)), 1.
    for o in range(octaves):
        k = cells << o
        if k > N // 2:
            break
        g = rng.normal(size=(k, k))
        y, x = np.mgrid[0:N, 0:N] * (k / N)
        out += a * map_coordinates(g, [y, x], order=3, mode='grid-wrap')
        a *= rough
    return out / out.std()


def edges(p, pts):
    """distance to the border between the two nearest points, on a repeating plane"""
    q = np.concatenate([pts + [i * SIZE, j * SIZE] for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, i = cKDTree(q).query(p, k=2)
    a, b = q[i[:, 0]], q[i[:, 1]]
    m = (a + b) / 2
    n = b - a
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return np.abs(((m - p) * n).sum(1))


if __name__ == '__main__':
    rng = np.random.default_rng(8)
    y, x = (np.mgrid[0:N, 0:N] + .5) * SIZE / N
    wx, wy = noise(rng, 6) * .16, noise(rng, 6) * .16
    p = np.stack([(x + wx).ravel(), (y + wy).ravel()], -1)
    big = edges(p, rng.random((11, 2)) * SIZE).reshape(N, N)
    fine = edges(p, rng.random((330, 2)) * SIZE).reshape(N, N)
    s = lambda v, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    crack = (1 - s(big, .002, .011)) * s(noise(rng, 3), -.1, .6)
    crack = np.maximum(crack, .8 * (1 - s(fine, .002, .012)) * s(noise(rng, 3), .75, 1.35))
    crack = np.clip(gaussian_filter(crack, .6, mode='wrap') * 1.25, 0, 1)
    oil = s(noise(rng, 9, 4, .5), 1.35, 2.1)
    im = np.stack([crack, oil, np.zeros_like(oil)], -1)
    os.makedirs(PUBLIC, exist_ok=True)
    path = os.path.join(PUBLIC, 'road.webp')
    Image.fromarray((im * 255).astype('u1')).save(path, quality=70, method=6)
    log('cracks', crack.mean().round(4), 'oil', oil.mean().round(4), os.path.getsize(path) // 1024, 'KB')
