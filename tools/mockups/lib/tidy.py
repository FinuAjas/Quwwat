"""From a dressed person to one the browser can draw: used for the people of both live models (live3d/people_prep.py, goodhope3d/people.py).

The browser knows one colour per point, and no pictures. So eyebrows are painted on the skin, hair is cut out of its cards, prints finer
than the points become their mean colour, hidden layers of cloth go, and the eyes are replaced by clean balls.
"""
import math

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HAIR, GREY = np.array([.030, .019, .012]), np.array([.24, .235, .23])
CHECKED = ('m_photo', 'm_stripe', 's_m2', 'c_m2A', 'c_m2B')  # shirts with checks: one even colour
PICTURE = ('boy', 's_boy', 'k_reach', 'k_slide', 'k_cheer_b', 'k_run_b', 'k_sit_b', 'k_ride_b', 'k_swing_b', 'm_tee')  # shirts with a picture: plain
TROUSERS = np.array([(.070, .127, .240), (.360, .255, .140), (.080, .082, .092), (.034, .048, .095)])  # jeans, beige, grey, dark blue
# part of the clothes: metres, share of the mean colour. Any less, and a small print turns into large stains
PRINT = dict(silk=(.030, .8), sher=(.030, .8), lehe=(.030, .8), veil=(.030, .8), frock=(.060, .9), ku=(.060, .9))
SKIN_KINDS = dict(skin=0, hair=1, eye=2, brow=3, strand=4, shoe=5)  # everything else is cloth: 6


def blur(p, c, s):
    """the colours c at the points p, averaged over about s metres"""
    g, i = np.unique(np.round(p / (s * .5)).astype(int), axis=0, return_inverse=True)
    i = i.ravel()
    n = np.bincount(i).astype('f8')
    q = np.stack([np.bincount(i, p[:, k]) for k in range(3)], 1) / n[:, None]
    a = np.stack([np.bincount(i, c[:, k]) for k in range(3)], 1) / n[:, None]
    d, j = cKDTree(q).query(p, k=min(64, len(q)))
    w = np.exp(-d * d / (2 * s * s)) * n[j]
    return (a[j] * w[..., None]).sum(1) / w.sum(1)[:, None]


def eyeballs(p, first):
    """two balls in place of the eyes with the points p, for points numbered from `first` on: points, normals, colours, triangles,
    triangles of the simple ones. Seen from 6 m an eye is 7 pixels wide."""
    s = (p - p.mean(0)) @ np.linalg.eigh(np.cov((p - p.mean(0)).T))[1][:, 2]
    V, N, C, T, S = [], [], [], [], []
    ring = ((22, (.050, .024, .012)), (30, (.60, .55, .52)), (58, (.56, .50, .47)), (82, (.36, .22, .18)))  # degrees from the middle of the pupil: edge of the iris, white, white, corners
    for q in (p[s > 0], p[s <= 0]):
        m = np.linalg.lstsq(np.c_[2 * q, np.ones(len(q))], (q ** 2).sum(1), rcond=None)[0][:3]
        r = np.linalg.norm(q - m, axis=1)
        g = (q[r.argmax()] - m) / r.max()
        u = np.cross(g, [0, 0, 1.])
        u /= np.linalg.norm(u)
        w = np.cross(u, g)
        o = first + len(V)
        V.append(m + g * (r.max() + 2e-4))
        N.append(g)
        C.append((.006, .005, .005))
        for a, c in ring:
            for k in range(8):
                d = g * math.cos(math.radians(a)) + (u * math.cos(k * math.pi / 4) + w * math.sin(k * math.pi / 4)) * math.sin(math.radians(a))
                V.append(m + d * (np.median(r) + (r.max() - np.median(r)) * max(0, 1 - a / 34) + 2e-4))
                N.append(d)
                C.append(c)
        for t, step in ((T, 1), (S, 2)):
            for k in range(0, 8, step):
                n = (k + step) % 8
                t.append((o, o + 1 + n, o + 1 + k))
                for h in ((0, 1), (1, 2), (2, 3)) if step == 1 else ((0, 1), (1, 3)):
                    a, b = 1 + 8 * h[0], 1 + 8 * h[1]
                    t += [(o + a + k, o + a + n, o + b + n), (o + a + k, o + b + n, o + b + k)]
    return np.array(V), np.array(N), np.array(C), np.array(T), np.array(S)


def edges(t):
    return np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]


def split(V, F, g):
    """adds a line of points where g = 0 and keeps everything: what changes there (the colour of a border) gets a clean edge. V may have any number of columns"""
    g = np.where(np.abs(g) < 1e-5, -1e-5, g)
    s = g[F] < 0
    c = s.sum(1)
    m = (c > 0) & (c < 3)
    if not m.any():
        return V, F
    f, s, r = F[m], s[m], np.arange(m.sum())
    odd = np.where(c[m] == 1, np.argmax(s, 1), np.argmin(s, 1))  # the corner that is alone on its side
    a, b, d = f[r, odd], f[r, (odd + 1) % 3], f[r, (odd + 2) % 3]
    U, inv = np.unique(np.sort(np.r_[np.c_[a, b], np.c_[a, d]], 1), axis=0, return_inverse=True)
    inv = inv.ravel() + len(V)
    t = (g[U[:, 0]] / (g[U[:, 0]] - g[U[:, 1]]))[:, None]
    ab, ad = inv[:len(a)], inv[len(a):]
    return np.r_[V, V[U[:, 0]] * (1 - t) + V[U[:, 1]] * t], np.r_[F[~m], np.c_[a, ab, ad], np.c_[ab, b, d], np.c_[ab, d, ad]]


def bordered(V, F, lower, width):
    """cloth (triangles F) with a border along its open edges, `lower` metres wide at the bottom and `width` elsewhere: points (new ones along
    the inner edge of the border; V starts with x, y, z and may have more columns), triangles, and which points belong to the border"""
    e, c = np.unique(np.sort(edges(F), 1), axis=0, return_counts=True)
    a, b = V[e[c == 1][:, 0], :3], V[e[c == 1][:, 1], :3]
    rim = np.concatenate([a + (b - a) * t for t in np.arange(0, 1, .2)])
    d, i = cKDTree(rim).query(V[:, :3])
    q = np.c_[V, d - np.where(rim[i, 2] < V[np.unique(F), 2].min() + .2, lower, width)]
    q, F = split(q, F, q[:, -1])
    return q[:, :-1], F, q[:, -1] < 1e-4


def seam(q, t, edge):
    """The border (the points `edge` of the triangles t) becomes a piece of its own, with its own points along the seam: its colour does not run
    into the cloth, and the simpler levels keep it. q: a dict of arrays, one row per point. Returns q, t, and where the border's own points begin."""
    gold, n = edge[t].all(1), len(edge)
    own = np.unique(t[gold])
    to = np.zeros(n, 'i8')
    to[own] = np.arange(len(own)) + n
    return {a: np.concatenate([v, v[own]]) for a, v in q.items()}, np.where(gold[:, None], to[t], t), n


def soles(p, thick):
    """which points of a pair of shoes belong to the soles, `thick` metres from the ground. Somebody who walks lifts a heel: the ground is tilted for that shoe."""
    m = p[[p[:, 0].argmin(), p[:, 0].argmax()]]
    for _ in range(12):
        side = np.linalg.norm(p[:, None] - m, axis=-1).argmin(1)
        m = np.stack([p[side == k].mean(0) if (side == k).any() else m[k] for k in (0, 1)])
    low = np.zeros(len(p), bool)
    for k in (0, 1):
        q = p[side == k]
        if len(q) < 9:
            continue
        along = np.linalg.eigh(np.cov((q - q.mean(0)).T))[1][:, 2]
        up = np.array([0, 0, 1.]) - along * along[2]
        h = q @ (up / np.linalg.norm(up))
        low[side == k] = (h < h.min() + thick) & (abs(along[2]) < .85)
    return low


def scalp(pos, nor, hair, alpha, skin, C):
    """The skin under the hair takes the hair's colour and fades out over 5 mm at its edge: no bald spots between the strands, which are cut
    out of the cards triangle by triangle, and no jagged hairline. hair: triangles, skin: points; the colours C are changed in place."""
    rng = np.random.default_rng(1)
    a, b, c = (pos[hair[:, k]] for k in range(3))
    n = np.ceil(np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2 / .003 ** 2).astype(int).clip(1, 80)
    t = np.repeat(np.arange(len(hair)), n)
    u, v = rng.random((2, len(t)))
    u, v = np.where(u + v > 1, 1 - u, u), np.where(u + v > 1, 1 - v, v)
    w = np.stack([1 - u - v, u, v], 1)
    at, thick = (pos[hair[t]] * w[..., None]).sum(1), (alpha[hair[t]] * w).sum(1)
    near = skin[(pos[skin] > at.min(0) - .02).all(1) & (pos[skin] < at.max(0) + .02).all(1)]
    d, i = cKDTree(at).query(pos[near], k=160, distance_upper_bound=.014)
    ok = np.isfinite(d)
    i = np.where(ok, i, 0)
    above = ((at[i] - pos[near][:, None]) * nor[near][:, None]).sum(-1)  # how far the hair is over the skin, and how far beside it
    beside = np.sqrt(np.maximum(np.where(ok, d, 1) ** 2 - above ** 2, 0))
    k = (thick[i] * np.clip((.007 - beside) / .005, 0, 1) * (ok & (above > -.003) & (above < .012))).max(1)
    k = (k * k * (3 - 2 * k) * .92)[:, None]
    for c in C:
        c[near] = c[near] * (1 - k) + c[np.unique(hair)].mean(0) * .85 * k


def tuck(pos, nor, tri, kind, seen, depth=.006, reach=.02):
    """Skin under clothes moves `depth` metres inwards, so that it does not come through the cloth when the body bends. Where the
    skin comes out of a sleeve or a collar nothing changes."""
    import bpy  # without it there is no mathutils
    from mathutils.bvhtree import BVHTree
    sk = tri[kind == 0]
    sk = sk[seen[sk].any(1)]
    cloth = tri[kind == 6]
    if not len(sk) or not len(cloth):
        return pos
    tree = BVHTree.FromPolygons(pos.tolist(), cloth.tolist())
    under = np.zeros(len(pos))
    for i in np.unique(sk):
        under[i] = tree.ray_cast((pos[i] - nor[i] * .003).tolist(), nor[i].tolist(), reach + .003)[0] is not None
    e = edges(sk)
    e = np.r_[e, e[:, ::-1]]
    n = np.maximum(np.bincount(e[:, 0], minlength=len(pos)), 1)
    free = under < .5  # the ring beside the open skin stays where it is, the next ones follow step by step
    free[e[free[e[:, 1]], 0]] = True
    move = np.where(free, 0, under)
    for _ in range(3):
        move = np.where(free, 0, .5 * move + .5 * np.bincount(e[:, 0], move[e[:, 1]], len(pos)) / n)
    return (pos - nor * (move * depth)[:, None]).astype(pos.dtype)


def prepare(b, pos, nor, tri, mat, lab, ao, alpha, C, cuff=None, layers=2, depth=.006):
    """b: name of the body; mat: number of the part per triangle, lab: names of the parts; ao: how open every point is (0 to 1);
    alpha: how solid (hair); C: list of colours, one per outfit (changed in place). cuff: which points of a trouser leg lie on the shoe;
    layers: 2 = draped cloth has an inner copy behind it, and prints; 1 = it has neither. depth: how far skin moves in under clothes. Returns a dict: pos, nor, kind per point, tri,
    eyes0 and eyes1 = triangles of the fine and of the simple eyes, colours, source = the old point (for new ones the nearest) and part of each point"""
    lab = [str(l) for l in lab]
    kind = np.array([SKIN_KINDS.get(l, 6) for l in lab])[mat]
    part = lambda q: np.unique(tri[mat == q])
    count = len(pos)
    # eyebrows and, much less, lashes: darken the skin they lie on
    sk = np.unique(tri[kind == 0])
    br = sorted((part(q) for q, l in enumerate(lab) if l == 'brow' and (mat == q).any()), key=lambda i: -pos[i][:, 2].mean())
    for bw, far, dark in zip(br, (.0055, .0025), (.6, .35)):
        d, _ = cKDTree(pos[bw]).query(pos[sk], distance_upper_bound=far)
        k = np.clip((far - d) / (far * .66), 0, 1) * np.isfinite(d) * dark
        for c in C:
            c[sk] = c[sk] * (1 - k[:, None]) + np.array([.02, .014, .01]) * k[:, None]
    # laces and patterns of shoes are finer than the points and would turn into stains
    sh = np.unique(tri[kind == 5])
    if len(sh):
        for c in C:
            c[sh] = c[sh] * .1 + blur(pos[sh], c[sh], .015) * .9
    # a trouser leg that hangs over the shoe: the part around the shoe takes the shoe's colour
    leg = [q for q, l in enumerate(lab) if l.startswith('sl') and (mat == q).any()]
    if leg and len(sh):
        i = part(leg[0])
        d = cKDTree(pos[sh]).query(pos[i], distance_upper_bound=.04)[0]
        i = i[cuff(pos[i]) if cuff else np.isfinite(d) & (pos[i][:, 2] < .082)]
        for c in C:
            c[i] = np.median(c[sh], 0)
    # hair: one colour with the lights and shades of its picture (grey for the old man)
    ha = np.unique(tri[kind == 1])
    if len(ha):
        for c in C:
            l = c[ha].mean(1)
            l = l / max(l.mean(), 1e-4)
            c[ha] = (GREY if 'old' in b else HAIR) * np.clip(l, .55, 1.7)[:, None]
        scalp(pos, nor, tri[kind == 1], alpha, sk, C)
    # draped cloth has an inner copy 2.5 mm behind the outer one: drop it
    inner, soft = np.zeros(len(pos), bool), np.zeros(len(pos), bool)
    for q, l in enumerate(lab if layers > 1 else []):
        if l in ('skin', 'hair', 'eye', 'brow', 'strand', 'shoe', 'cloth', 'brass', 'camera', 'lens', ''):
            continue
        ids = part(q)
        n = len(ids) // 2
        if len(ids) % 2 or n < 9:
            continue
        a, c_ = ids[:n], ids[n:]
        d = np.linalg.norm(pos[a] - pos[c_], axis=1)
        if ao[c_].mean() > ao[a].mean():
            a, c_ = c_, a  # the outer one is the one that sees the sky, whichever way the cloth was made
        if np.median(np.abs(d - .0025)) < .0004:
            inner[c_] = True
        else:
            print('  not doubled', b, l, np.median(d).round(4))
        if l.startswith(('frock', 'ku')):
            soft[ids] = True
    # printed cloth: soften the print to what the points can carry
    if soft.any():
        e = edges(tri[soft[tri].all(1)])
        e = np.r_[e, e[:, ::-1]]
        cnt = np.bincount(e[:, 0], minlength=len(pos))
        for c in C:
            for _ in range(3):
                c[soft] = (.4 * c + .6 * np.stack([np.bincount(e[:, 0], c[e[:, 1], k], len(pos)) for k in range(3)], 1) / np.maximum(cnt, 1)[:, None])[soft]
    # stripes and small gilded dots are finer than the triangles: mostly their mean colour
    for q, l in enumerate(lab):
        if not (mat == q).any():
            continue
        if l == 'cloth' and b in CHECKED + PICTURE:  # the shirt is the upper part of the suit
            t = tri[mat == q].ravel()
            at, w = np.unique(np.round(pos[t] * 2e3).astype(int), axis=0, return_index=True, return_inverse=True)[1:]
            w = w.ravel()
            e = w.reshape(-1, 3)
            w = connected_components(coo_matrix((np.ones(len(e) * 2), (e[:, :2].T.ravel(), e[:, 1:].T.ravel())), shape=(w.max() + 1,) * 2), False)[1][w]
            *lower, shirt = sorted((np.unique(t[w == k]) for k in range(w.max() + 1)), key=lambda i: pos[i][:, 2].mean())
            if b in PICTURE:  # the picture on a T-shirt is as fine as the triangles and would turn into splinters: a plain shirt, with the seams at collar, sleeves and hem
                e, k = np.unique(np.sort(np.r_[e[:, :2], e[:, 1:], e[:, [2, 0]]], 1), axis=0, return_counts=True)
                k = np.clip((cKDTree(pos[t[at[np.unique(e[k == 1])]]]).query(pos[shirt])[0] - .02) / .02, 0, 1)[:, None]
                for v, c in enumerate(C):
                    c[shirt] = c[shirt] * (1 - k) + np.median(c[shirt], 0) * k
                    if b == 'm_tee':
                        continue  # he wears jeans already
                    for i in lower:
                        l_ = c[i].mean(1)
                        c[i] = TROUSERS[(PICTURE.index(b) + v) % 4] * np.clip(l_ / l_.mean(), .6, 1.5)[:, None]  # the boys' suits have one colour: trousers of their own
                continue
            for c in C:  # checks as fine as those of these shirts turn into blotches: one even colour. The trousers keep theirs
                m = c[shirt].mean(0)
                c[shirt] = np.maximum(m.mean() + (m - m.mean()) * 1.6, .008) * 1.35  # the average of a pattern is paler and darker than cloth dyed in one colour
                for i in lower:
                    c[i] = c[i].mean(0) * .45 + (c[i] * .2 + blur(pos[i], c[i], .018) * .8) * .55  # washed-out patches look like spots of light
            continue
        s, share = next((v for k, v in PRINT.items() if l.startswith(k)), (0, 0)) if layers > 1 else (0, 0)
        if s:
            i = part(q)
            share = np.full(len(i), share)
            if l.startswith('pal'):  # the gold border of a saree end keeps its edge
                e, ct = np.unique(np.sort(edges(tri[(mat == q) & ~inner[tri].any(1)]), 1), axis=0, return_counts=True)
                share[cKDTree(pos[np.unique(e[ct == 1])]).query(pos[i])[0] < .022] = 0
            for c in C:
                c[i] = c[i] * (1 - share)[:, None] + blur(pos[i], c[i], s) * share[:, None]
    # what nobody can see goes
    seen = ao > .015
    ey = np.unique(tri[kind == 2])
    if len(ey):  # the lining of the mouth is as red as a mouth, and in some faces it comes through the cheeks beside the nose: small islands of visible skin
        mid = pos[ey].mean(0)
        t = tri[(kind == 0) & (np.linalg.norm(pos[tri].mean(1) - mid, axis=1) < .10)]
        t = t[seen[t].any(1)]
        w = connected_components(coo_matrix((np.ones(len(t) * 2), np.r_[t[:, :2], t[:, 1:]].T), shape=(len(pos),) * 2), False)[1]
        n = np.bincount(w[t[:, 0]], minlength=w.max() + 1)
        inside = np.unique(t[n[w[t[:, 0]]] < n.max() * .2])
        seen[inside] = False
        tri, kind, mat = (a[~np.isin(tri, inside).any(1) | (kind != 0)] for a in (tri, kind, mat))
    pos = tuck(pos, nor, tri, kind, seen, depth)
    # the blouse under the loose end of a saree; the depths of narrow folds, where cloth has only one layer
    under = np.isin(mat, [q for q, l in enumerate(lab) if l.startswith('silk')]) | ((layers < 2) & (kind == 6))
    for k in range(9):
        seen[tri[seen[tri].any(1) & (under | (k < 2))]] = True  # what lies just behind an edge can be seen through the gap
    keep = np.isin(kind, [0, 1, 5, 6]) & seen[tri].any(1) & ~inner[tri].any(1) & ~((kind == 1) & (alpha[tri].mean(1) < .45))
    T, K, M = tri[keep], kind[keep], mat[keep]
    # close the eye sockets behind the eyeballs, so simpler levels can drop the eyes
    E = [np.zeros((0, 3), int)] * 2
    if len(ey):
        e = edges(T[K == 0])
        _, ix, ct = np.unique(np.sort(e, 1).astype('i8') @ [len(pos), 1], return_index=True, return_counts=True)
        bd, mid = e[ix[ct == 1]], pos[ey].mean(0)
        add, extra = [], []
        for c0 in (pos[ey][pos[ey][:, 0] > mid[0]].mean(0), pos[ey][pos[ey][:, 0] <= mid[0]].mean(0)):
            near = bd[np.linalg.norm(pos[bd].mean(1) - c0, axis=1) < .024]
            if len(near) < 6:
                continue
            w = connected_components(coo_matrix((np.ones(len(near)), near.T), shape=(len(pos),) * 2), False)[1][near[:, 0]]  # the nostrils may have an edge as well
            near = near[w == min(np.unique(w), key=lambda k: np.linalg.norm(pos[near[w == k]].mean((0, 1)) - c0))]
            i = len(pos) + len(extra)
            extra.append(pos[np.unique(near)].mean(0))
            add.append(np.c_[near[:, 1], near[:, 0], np.full(len(near), i)])
        if extra:  # dark, for the level without eyeballs
            m = len(extra)
            front = nor[ey].mean(0)
            pos = np.r_[pos, np.array(extra, 'f4')]
            nor = np.r_[nor, np.tile(front / np.linalg.norm(front), (m, 1)).astype('f4')]
            C = [np.r_[c, np.full((m, 3), .045, 'f4') * [1.3, 1, .8]] for c in C]
            A = np.concatenate(add)
            T, K, M = np.r_[T, A], np.r_[K, np.zeros(len(A), int)], np.r_[M, np.full(len(A), lab.index('skin'))]
        V, N, c_, *E = eyeballs(pos[ey], len(pos))
        pos, nor, C = np.r_[pos, V.astype('f4')], np.r_[nor, N.astype('f4')], [np.r_[c, c_.astype('f4')] for c in C]
    # only the points that are still in use, numbered again
    n = len(T)
    u, inv = np.unique(np.r_[T, E[0]], return_inverse=True)
    inv = inv.reshape(-1, 3)
    at = np.zeros(len(pos), int)
    at[u] = np.arange(len(u))
    T, E = inv[:n], [at[e] for e in E]
    vk = np.zeros(len(u), 'u4')
    vk[T.ravel()] = np.repeat(K, 3)
    vk[E[0].ravel()] = 2
    vm = np.zeros(len(u), int)
    vm[T.ravel()] = np.repeat(M, 3)
    source = np.where(u < count, u, 0)
    if (u >= count).any():
        source[u >= count] = cKDTree(pos[:count]).query(pos[u[u >= count]])[1]
    return dict(pos=pos[u], nor=nor[u], kind=vk, tri=T, eyes0=E[0], eyes1=E[1], colours=[c[u] for c in C], source=source, kinds=K, part=vm)


class Store:
    """arrays one after the other in one file, each with [where it starts, how many numbers]: what people_lod.mjs reads"""
    def __init__(s):
        s.parts, s.at = [], 0

    def put(s, a):
        a = np.ascontiguousarray(a)
        r = (s.at, int(a.size))
        s.parts.append(a.tobytes())
        s.at += a.nbytes
        if s.at % 4:
            s.parts.append(b'\0' * (4 - s.at % 4))
            s.at += 4 - s.at % 4
        return r

    def body(s, p, names):
        f = lambda a: s.put(a.astype('f4'))
        i = lambda a: s.put(a.astype('u4'))
        return dict(n=len(p['pos']), pos=f(p['pos']), nor=f(p['nor']), kind=i(p['kind']), idx=i(p['tri']), eyes0=i(p['eyes0']), eyes1=i(p['eyes1']), outfits=[dict(name=n, col=f(c)) for n, c in zip(names, p['colours'])])
