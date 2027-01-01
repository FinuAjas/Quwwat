"""The fringes of the living-room rugs, used by rooms_pack.py.

The library's rugs have fringes of round yarn. Reduced to a few triangles, only flat, pointed strips were left of them, some
nearly black: from the sofa they looked like the keys of a piano. They are taken off here and replaced by tassels of three
strands, which lie on the floor, no two alike. Their colour is the yarn in the rug's own picture; their light is that of the
rug's edge beside them, so nothing has to be calculated again.
"""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

PITCH = .026  # from one tassel to the next
WIDTH = .0070, .0060, .0036  # of a strand: at the rug, half way, at its end
# end = where the rug ends (from its middle), half = half its width, long = length of a tassel, yarn = light spots in the rug's picture whose threads the strands show:
# middle u, v and size; thread = width of a strand in the picture
RUGS = dict(
    rugA=dict(end=1.436, half=1.178, long=.058, thread=.006, yarn=[(.160, .173, .260, .026), (.472, .173, .255, .026)]),
    rugB=dict(end=1.414, half=1.208, long=.082, thread=.002, yarn=[(.816, .764, .008, .028), (.609, .612, .008, .028), (.962, .746, .008, .028), (.962, .249, .008, .028), (.963, .393, .008, .028), (.582, .712, .008, .028)]))


def fringe(name, P, N, I, uv, look):
    """corners P (Blender's axes, x along the rug), N, uv, look and triangles I of a rug -> the same with new fringes, and a
    function that turns light on the old corners into light on the new ones"""
    r, rng = RUGS[name], np.random.default_rng(len(name) + ord(name[-1]))
    # the old strips: small parts that reach over the end of the rug
    same = np.unique(np.round(P * 1e4).astype('i8'), axis=0, return_inverse=True)[1].reshape(-1)
    a, b = same[I[:, [0, 1]]].ravel(), same[I[:, [1, 2]]].ravel()
    part = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(same.max() + 1,) * 2), directed=False)[1][same]
    wide = np.array([np.ptp(P[part == k, 1]) for k in range(part.max() + 1)])
    far = np.array([np.abs(P[part == k, 0]).max() for k in range(part.max() + 1)])
    strip = ((far > r['end'] + .02) & (wide < .1))[part]
    I = I[~strip[I[:, 0]]]
    kept = np.unique(I)
    number = np.zeros(len(P), 'i8')
    number[kept] = np.arange(len(kept))
    n = len(kept)
    out = dict(P=[P[kept]], N=[N[kept]], uv=[uv[kept]], look=[look[kept]], I=[number[I]])
    source, share = [np.c_[kept, kept]], [np.zeros(n)]
    for side in (-1, 1):
        rim = np.flatnonzero((N[:, 2] > .5) & (P[:, 0] * side > r['end'] - .06) & ~strip)  # upper corners along this end
        rim = rim[np.argsort(P[rim, 1])]
        count = round(2 * r['half'] / PITCH)
        y = ((np.arange(count) + .5) / count * 2 - 1)[:, None] * r['half'] + np.array([-1, 0, 1]) * .0070  # tassel, strand
        long, lean = r['long'] * rng.uniform(.88, 1.08, (count, 1)), rng.normal(0, .10, (count, 1))
        spread = np.array([-1, 0, 1]) * .0030
        wave = rng.normal(0, .0016, (count, 3))
        at = np.stack([y, y + spread * .4 + lean * long * .45 + wave, y + spread + lean * long + rng.normal(0, .0026, (count, 3))], -1)  # tassel, strand, row
        out_ = np.stack([np.zeros((count, 3)), np.repeat(long * .5, 3, 1), long * rng.uniform(.90, 1.0, (count, 3))], -1)
        high = np.stack([np.full((count, 3), .0070), .0034 + np.array([0, .0010, 0]) + rng.uniform(0, .0010, (count, 3)), .0016 + np.array([0, .0008, 0]) + rng.uniform(0, .0008, (count, 3))], -1)
        strips = at.reshape(-1, 3), out_.reshape(-1, 3), high.reshape(-1, 3)
        m = len(strips[0])
        half = np.array(WIDTH) / 2 * rng.uniform(.9, 1.1, (m, 1))
        p = np.stack([np.stack([side * (r['end'] + strips[1]), strips[0] + k * half, strips[2]], -1) for k in (-1, 1)], 2)  # strand, row, edge, xyz
        normal = np.broadcast_to(np.array([[0, -.7, 1.], [0, .7, 1.]]) / np.hypot(.7, 1), p.shape)  # as round as yarn
        u, v, du, dv = np.array(r['yarn'])[rng.integers(0, len(r['yarn']), m)].T
        ends = (u + (du - r['thread']) * rng.uniform(-.5, .5, m))[:, None] + np.array([-.5, .5]) * r['thread']
        along = v[:, None] + np.array([-.5, 0, .5]) * dv[:, None] * np.where(rng.random(m) < .5, 1, -1)[:, None]
        t = np.stack([np.broadcast_to(ends[:, None], (m, 3, 2)), np.broadcast_to(along[:, :, None], (m, 3, 2))], -1)
        quad = np.array([[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5]])
        tri = (quad if side > 0 else quad[:, ::-1])[None] + np.arange(m)[:, None, None] * 6 + n
        p, normal, t = p.reshape(-1, 3), normal.reshape(-1, 3), t.reshape(-1, 2)
        k = np.clip(np.searchsorted(P[rim, 1], p[:, 1]), 1, len(rim) - 1)
        y0, y1 = P[rim[k - 1], 1], P[rim[k], 1]
        source.append(np.c_[rim[k - 1], rim[k]])
        share.append(np.clip((p[:, 1] - y0) / np.maximum(y1 - y0, 1e-6), 0, 1))
        for key, v in dict(P=p, N=normal, uv=t, look=look[rim[k]], I=tri.reshape(-1, 3)).items():
            out[key].append(v)
        n += len(p)
    source, share = np.concatenate(source), np.concatenate(share)[:, None]
    done = {k: np.concatenate(v).astype(dict(P=P, N=N, uv=uv, look=look, I=I)[k].dtype) for k, v in out.items()}
    return done, lambda light: light[source[:, 0]] * (1 - share) + light[source[:, 1]] * share
