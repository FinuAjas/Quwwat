"""Step 12: the furnished floor with its light -> public/goodhope3d/rooms.bin, rooms.json, rooms-light.webp, rooms-open.webp.

Light is stored as brightness of a white wall. In the pictures every flat area has a brightness of its own that counts as
white, so dark rooms keep fine steps. A light picture consists of three grey ones, one above the other: brightness (square
root), share of red and share of blue; as one colour picture it would show wrong colours in dark places. Lists hold a common
exponent as the fourth byte."""
import json
import os
import subprocess

import numpy as np
from PIL import Image
import charts
from common import *
import cover
import fringe
import railing
from backstairs import MATS as BACK, OLD_BAY, OLD_STAIRS, after, carve
from webfile import WebFile, oct8, to_three

HERE = os.path.dirname(os.path.abspath(__file__))
WIDTH = 2048
SHARE = 1.6  # the shares of red and blue are stored times this
THIN = ('linen', 'sheer', 'greencloth', 'ochrecloth')
GLASS = ('glass', 'frost', 'mirror')
BUILT = ('wall', 'ceiling', 'sage', 'subway', 'tile', 'greentile', 'whitetile', 'greenfloor', 'oak', 'lobbytile', 'marble', 'step', 'skirting')  # what the building itself is made of
X0, X1, MID = 12.17, 16.24, 7.95
LANDING = (12.5, 1.62, 15.03, 3.2)  # of the stairs, half way between two storeys
CEIL, CUT = 2.80, 1.85  # height of the ceilings, and where the opened floor is cut (interior.py, rooms.py)


def zone(P):
    """0-3: flats A-D (front left, front right, back left, back right), 4: lobby and stairs, with its side of the flats' doors"""
    x, y = P[..., 0], P[..., 1]
    door = ((np.abs(y - MID) < 1.12) & (P[..., 2] < 2.3)) * .135
    return np.where((x > X0 - door) & (x < X1 + door), 4, (x >= X1) * 1 + (y > MID) * 2)


def reach(P, n):
    """the sides of openings in the outer walls go on to the outer face; the mockup leaves a gap of 12 mm there"""
    P = P.copy()
    c = P.mean(1)
    right, back = c[:, 0] > (X0 + X1) / 2, c[:, 1] > MID
    v = np.where(back[:, None], 2 * MID - P[..., 1], P[..., 1])
    for inner, outer, far in ((2.662, 2.65, 2.87), (1.612, 1.6, 1.82)):
        q = (np.abs(n[:, 1]) < .1) & (np.abs(v - inner) < 1.5e-3).any(1) & (v > inner - .002).all(1) & (v < far + .002).all(1) & (np.abs(c[:, 0] - 14.5) > 2.6)
        P[..., 1] = np.where(q[:, None] & (np.abs(v - inner) < 1.5e-3), np.where(back[:, None], 2 * MID - outer, outer), P[..., 1])
    # the same gap is between the side walls of the stairs and the yellow walls at the front
    side = (np.abs(n[:, 0]) > .9) & ((np.abs(P[..., 0] - X0) < 1.5e-3).all(1) | (np.abs(P[..., 0] - X1) < 1.5e-3).all(1)) & ~back
    P[..., 1] = np.where(side[:, None] & (np.abs(P[..., 1] - 2.662) < 1.5e-3), 2.65, P[..., 1])
    # the landing between two storeys begins 2.5 mm above the last step before it: one would see the lawn through the slit
    x0, y0, x1, y1 = LANDING
    low = (np.abs(P[..., 2] - 1.375) < 1e-3) & (P[..., 0] > x0 - .01) & (P[..., 0] < x1 + .01) & (P[..., 1] > y0 - .01) & (P[..., 1] < y1 + .01)
    P[..., 2] = np.where(low, 1.3625, P[..., 2])
    # and the last step of the flight that comes up ends 1 cm before the edge of the floor and 2.5 mm under it
    last = (np.abs(P[..., 1] - 5.74) < 1.5e-3) & (P[..., 0] > x0 - .01) & (P[..., 0] < 13.65) & (P[..., 2] > -.5) & (P[..., 2] < -.1)
    P[..., 1] = np.where(last, 5.7505, P[..., 1])
    edge = (np.abs(P[..., 1] - 5.75) < 1.5e-3).all(1) & (n[:, 1] < -.9)
    P[..., 2] = np.where(edge[:, None] & (np.abs(P[..., 2] + .15) < 1.5e-3), -.154, P[..., 2])
    return P


def stairwell(P, n, mat, flat):
    """Two places at the stairs that the mockup leaves open: the wall beside them goes down only to the floor, 17 cm above
    the wall of the storey below, and the floor ends 3 cm before the first step. Corners of the missing faces, and for
    each of them the face it continues with its weights there: the light is the one at the edge of that face."""
    (x0, _, x1, _), edge = LANDING, 5.75
    at = P.mean(1)
    parts = [((mat == 'wall') & (n[:, 0] > .9) & (np.abs(at[:, 0] - x0) < 1e-3) & (at[:, 2] < CEIL),
              [(x0, 1.6, -.171), (x0, edge, -.171), (x0, edge, 0), (x0, 1.6, 0)], lambda q: q * [1, 1, 0]),
             ((mat == 'lobbytile') & (n[:, 2] > .9) & (np.abs(at[:, 2]) < 1e-3) & (at[:, 1] > edge),
              [(x1 - 1.1, 5.7195, -.0005), (x1 + .001, 5.7195, -.0005), (x1 + .001, edge + .002, -.0005), (x1 - 1.1, edge + .002, -.0005)], lambda q: np.c_[q[:, 0], np.full(4, edge + .001), np.zeros(4)])]
    new, of, w, wl = [], [], [], []
    for like, q, lit in parts:
        like = np.flatnonzero(like & flat)
        k = like[face_normals(P[like])[1].argmax()]
        q = np.array(q)
        bary = lambda p: np.linalg.lstsq(np.r_[P[k].T, np.ones((1, 3))], np.r_[p.T, np.ones((1, 4))], rcond=None)[0].T
        for t in ([0, 1, 2], [0, 2, 3]):
            new.append(q[t]), of.append(k), w.append(bary(q)[t]), wl.append(bary(lit(q))[t])
    return np.array(new), np.array(of), np.array(w), np.array(wl)


def ceiling_border(P, n, mat):
    """The lowered border of the living rooms' ceilings is made of boxes that touch each other. Their upper and inner sides,
    bright from the hidden lights, would show from below as thin lines along the edges: only what one can see stays."""
    P, c, lo, hi = P.copy(), P.mean(1), P.min(1), P.max(1)
    size = hi - lo
    border = (mat == 'ceiling') & (lo[:, 2] > CEIL - .151) & (hi[:, 2] < CEIL - .089)
    unseen = border & (n[:, 2] > .9)
    for q in range(4):
        below = border & (n[:, 2] < -.9) & (zone(c) == q)
        a, b = lo[below][:, :2].min(0), hi[below][:, :2].max(0)
        side = border & (np.abs(n[:, 2]) < .1) & (c[:, :2] > a - .002).all(1) & (c[:, :2] < b + .002).all(1)
        outside = ((np.abs(c[:, :2] - a) < .002) & (n[:, :2] < -.9) | (np.abs(c[:, :2] - b) < .002) & (n[:, :2] > .9)).any(1)
        round_light = (size[:, 2] > .05) & (size[:, :2].max(1) > .1) & ((n[:, :2] * ((a + b) / 2 - c[:, :2])).sum(1) > 0)
        unseen |= side & ~outside & ~round_light
        for i in np.flatnonzero(below & (size[:, 0] > .1) & (size[:, 1] > .1) & (np.abs(c[:, 1] - (a + b)[1] / 2) < 1)):  # the two long pieces reach a little over the others
            P[i, :, 1] += np.sign(P[i, :, 1] - (a + b)[1] / 2) * .003
    log('sides of the ceiling border that nobody sees', int(unseen.sum()), 'of', int(border.sum()))
    # the edges of the ceilings themselves stand in the planes of the walls and would show as a dark hairline at their top; only the stairwell has open ones
    edge = (mat == 'ceiling') & (np.abs(n[:, 2]) < .1) & (lo[:, 2] > CEIL - .005)
    open_ = (zone(c) == 4) & ((np.abs(c[:, 1] - 5.75) < .002) & (n[:, 1] < -.9) | (np.abs(c[:, 0] - 15.03) < .002) & (n[:, 0] < -.9))
    unseen |= edge & ~open_
    log('edges of the ceilings inside the walls', int((edge & ~open_).sum()), 'of', int(edge.sum()))
    return P, unseen


def flush(P, mat, gap=.0003):
    """The mockups pull faces that cover each other a hair apart (kit.py, `apart`). Where such pieces follow one another
    their edges show as thin dark lines: walls, floors and ceilings go back into their planes, unless another material lies on them."""
    from kit import crossing
    n, a = face_normals(P)
    s = np.flatnonzero((a > 1e-7) & (np.abs(n).max(1) > .9999))
    axis = np.abs(n[s]).argmax(1)
    way = np.sign(n[s, axis])
    at, layer = P[s, 0, axis].copy(), np.zeros(len(s), int)
    for ax in range(3):
        for w in (1, -1):
            q = np.flatnonzero((axis == ax) & (way == w))
            v = np.unique(np.round(at[q], 5))
            for i in q:  # from layer to layer up to the one in front, which is where it belongs
                while True:
                    j = v[np.abs(v - (at[i] + w * gap)).argmin()]
                    if abs(j - at[i] - w * gap) > 2.5e-5:
                        break
                    at[i], layer[i] = j, layer[i] + 1
    plane = np.unique(np.c_[axis, way, np.round(at, 4)], axis=0, return_inverse=True)[1].ravel()
    seen = (P[s][..., 2].min(1) < CEIL - .005) & (P[s][..., 2].max(1) > .005)  # neither above the ceilings nor under the floors
    P, moved, kept = P.copy(), 0, 0
    for k in np.unique(plane[(layer > 0) & np.isin(mat[s], BUILT)]):
        own = np.flatnonzero(plane == k)
        flat = [i for i in range(3) if i != axis[own[0]]]
        Q = P[s[own]][:, :, flat].astype(float)
        for i in np.flatnonzero((layer[own] > 0) & np.isin(mat[s[own]], BUILT)):
            over = np.flatnonzero((layer[own] < layer[own[i]]) & (mat[s[own]] != mat[s[own[i]]]) & seen[own])
            if len(over) and crossing(np.repeat(Q[i][None], len(over), 0), Q[over]).any():
                kept += 1
            else:
                P[s[own[i]], :, axis[own[i]]] = at[own[i]]
                moved += 1
    log('faces put back into their planes', moved, 'left behind another material', kept)
    return P


def doubled(P, mat, group, high):
    """Where wall pieces meet they often lie on each other in the same plane. A piece that others of its kind cover
    completely only costs time, and its edge shows as a faint dotted line: it is left out."""
    n, a = face_normals(P)
    s = np.flatnonzero((a > 1e-7) & np.isin(mat, BUILT) & (np.abs(n).max(1) > .9999))
    kind = np.unique(mat, return_inverse=True)[1]
    plane = np.unique(np.c_[np.round(n[s]) + 0., np.round(np.einsum('ij,ij->i', P[s, 0], n[s]), 4), kind[s], group[s]], axis=0, return_inverse=True)[1].ravel()
    B = np.array([[i + .02, j + .02, 9 - i - j + .02] for i in range(10) for j in range(10 - i)])  # spots all over the triangle
    B /= B.sum(1, keepdims=True)
    out = np.zeros(len(P), bool)
    for k in np.unique(plane):
        own = s[plane == k]
        flat = [i for i in range(3) if i != np.abs(n[own[0]]).argmax()]
        T = P[own].astype(float)[:, :, flat]
        box = np.c_[T.min(1), T.max(1)]
        V = np.round(T, 4)
        for t in np.argsort(a[own], kind='stable'):
            mate = [q for q in range(len(own)) if q != t and len({tuple(v) for v in V[t]} & {tuple(v) for v in V[q]}) == 2 and abs(a[own[q]] - a[own[t]]) < 1e-6]
            pair = [t] + mate[:1]  # a rectangle stays or goes as a whole
            if out[own[pair]].any():
                continue
            q = B @ T[pair]
            q = q.reshape(-1, 2)
            near = ~out[own] & (box[:, 0] <= q[:, 0].max()) & (box[:, 2] >= q[:, 0].min()) & (box[:, 1] <= q[:, 1].max()) & (box[:, 3] >= q[:, 1].min())
            near[pair] = False
            if not high[own[t]]:
                near &= ~high[own]  # what stays when the floor is opened needs a cover that stays, too
            if not near.any():
                continue
            A, C, D = (T[near][:, j] for j in range(3))
            side = lambda p, r: (r[:, 0] - p[:, 0]) * (q[:, None, 1] - p[:, 1]) - (r[:, 1] - p[:, 1]) * (q[:, None, 0] - p[:, 0])
            f = np.stack([side(A, C), side(C, D), side(D, A)])
            if ((f >= -1e-9).all(0) | (f <= 1e-9).all(0)).any(1).all():
                out[own[pair]] = True
    log('faces that lie on others left out', int(out.sum()))
    return out


def lap(P, mat, by=.001, behind=.003):
    """Where pieces of one plane meet, each reaches a millimetre over the next one: no daylight comes through the joint.
    And what ends at the back of a wall's surface ends three millimetres behind it: its edge would show through as a dotted line."""
    n, a = face_normals(P)
    s = np.flatnonzero((a > 1e-7) & np.isin(mat, BUILT) & (np.abs(n).max(1) > .9999))
    turn, dist = np.round(n[s]) + 0., np.einsum('ij,ij->i', P[s, 0], n[s])
    planes, plane = np.unique(np.c_[turn, np.round(dist, 4)], axis=0, return_inverse=True)
    plane = plane.ravel()
    by_place = {(*(int(x) for x in q[:3]), int(round(q[3] * 1e4))): k for k, q in enumerate(planes)}
    V = np.unique(np.round(P[s].reshape(-1, 3), 4), axis=0, return_inverse=True)[1].reshape(-1, 3)
    of = [np.flatnonzero(plane == k) for k in range(len(planes))]
    S, kind = P[s].astype(float), mat[s]

    def covered(k, spots):
        """which of the spots lie on a face of this plane"""
        flat = [i for i in range(3) if not planes[k][i]]
        (A, B, C), q = (S[of[k]][:, j][:, flat] for j in range(3)), spots[:, flat]
        side = lambda p, r: np.sign((r[:, 0] - p[:, 0]) * (q[:, None, 1] - p[:, 1]) - (r[:, 1] - p[:, 1]) * (q[:, None, 0] - p[:, 0]))
        f = np.stack([side(A, B), side(B, C), side(C, A)])
        return ((f >= 0).all(0) | (f <= 0).all(0)).any(1)

    P, over, back = P.copy(), 0, 0
    for k, own in enumerate(of):
        T, m = S[own], planes[k][:3]
        sides, ways = {}, {}
        for t, v in enumerate(V[own].tolist()):
            for i in range(3):
                sides.setdefault((min(v[i], v[(i + 1) % 3]), max(v[i], v[(i + 1) % 3])), []).append((t, i))
        piece = list(range(len(own)))  # triangles that hang together move together
        def top(t):
            while piece[t] != t:
                t = piece[t]
            return t
        for at in sides.values():
            for t, _ in at[1:]:
                piece[top(t)] = top(at[0][0])
        for (u, w), at in sides.items():
            if len(at) > 1:
                continue
            t, i = at[0]
            d = T[t, (i + 1) % 3] - T[t, i]
            out = np.cross(d, m)
            if np.linalg.norm(out) < 1e-4:
                continue
            out /= np.linalg.norm(out)
            spots, much = T[t, i] + np.array([.04, .2, .4, .6, .8, .96])[:, None] * d, 0
            if covered(k, spots + out * .002).any():  # the wall goes on there
                much = by
            elif np.abs(out).max() > .9999 and kind[own[t]] != 'step':  # (the stairs' side walls are seen from both sides)
                r, h = np.round(out) + 0., spots[0][2]
                if (r[2] < 0 and h < .02) or (r[2] > 0 and h > CEIL - .2):  # nobody sees the floor from below
                    continue
                for j in (0, -1, 1):
                    q = by_place.get((*(int(x) for x in r), int(round(spots[0] @ r * 1e4)) + j))
                    if q is not None and covered(q, np.r_[spots + m * .002, spots - m * .002]).all():
                        much = -behind
                        break
            if much:
                for q in (u, w):
                    ways.setdefault((top(t), q), []).append((out, much))
        for t, v in enumerate(V[own].tolist()):
            for i in range(3):
                O = sorted(ways.get((top(t), v[i]), []), key=lambda o: -o[1])
                O = [o for j, o in enumerate(O) if all(o[0] @ p[0] < .999 for p in O[:j])]
                O = [o for o in O if all(o[0] @ p[0] > -.99 for p in O)]
                if O:
                    d = np.linalg.lstsq(np.array([o[0] for o in O]), np.array([o[1] for o in O]), rcond=None)[0]
                    P[s[own[t]], i] += d * min(1, 2.5 * max(abs(o[1]) for o in O) / max(np.linalg.norm(d), 1e-9))
                    over, back = over + (O[0][1] > 0), back + (O[-1][1] < 0)
    log('joints closed: corners moved', over, 'behind a wall', back, 'of', 3 * len(s))
    return P


def enclosed(P, n, hidden, mat):
    """of the faces that got no light: those that lie inside something or touch it (not deep folds of curtains, not what
    stands in a glass jar), and those one only sees through a narrow joint, like the front of a cupboard between its doors"""
    import bpy  # noqa: F401  (mathutils needs it)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    solid = P[~np.isin(mat, GLASS)]
    bv = BVHTree.FromPolygons(solid.reshape(-1, 3).tolist(), np.arange(len(solid) * 3).reshape(-1, 3).tolist())
    B = np.array([[i + .12, j + .12, 6 - i - j + .12] for i in range(7) for j in range(7 - i)])  # spots all over the triangle
    B /= B.sum(1, keepdims=True)
    rng = np.random.default_rng(3)
    D = rng.normal(size=(12, 3))
    D /= np.linalg.norm(D, axis=1, keepdims=True)
    out = hidden & ~np.isin(mat, THIN + GLASS)
    for i in np.flatnonzero(out):
        for o in (B @ P[i] + n[i] * .0004).tolist():
            for d in D:
                h = bv.ray_cast(o, Vector(d if d @ n[i] > 0 else -d), 6.)
                if h[0] is None or (h[3] > .003 and h[1].dot(Vector(d if d @ n[i] > 0 else -d)) < 0):  # open space in front of it
                    out[i] = False
                    break
            if not out[i]:
                break
    area, joint = face_normals(P)[1], np.zeros(len(P), bool)
    for i in np.flatnonzero(out & (area > 1e-3)):
        u = rng.random((int(np.clip(area[i] / 5e-5, 200, 6000)), 2))
        u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u)
        d, seen = Vector(n[i]), 0
        for o in (P[i, 0] + u @ (P[i, 1:] - P[i, 0]) + n[i] * .0004).tolist():
            h = bv.ray_cast(o, d, 6.)
            seen += h[0] is None or (h[3] > .012 and h[1].dot(d) < 0)
        joint[i] = seen > 1
    out &= ~joint
    log('hidden faces', int(hidden.sum()), 'of these inside others', int(out.sum()), 'in joints', int(joint.sum()))
    return out, joint


def rgbe(E):
    m = np.maximum(E.max(-1), 1e-6)
    e = np.ceil(np.log2(m))
    return np.c_[np.clip(np.round(E / 2. ** e[:, None] * 255), 0, 255), np.clip(e + 128, 0, 255)]


def spread(E, bad, P):
    """places inside something take the light of the nearest open ones"""
    from scipy.spatial import cKDTree
    if bad.any() and not bad.all():
        d, i = cKDTree(P[~bad]).query(P[bad], k=3)
        w = 1 / (d + .01) ** 2
        E[bad] = (E[~bad][i] * w[..., None]).sum(1) / w.sum(1)[:, None]
    return E


def outcasts(E, P, N, bad, group):
    """corners that touch something get no light and would show as dark stars and dots"""
    from scipy.spatial import cKDTree
    good = np.flatnonzero(~bad)
    if len(good) < 40:
        return bad
    p, l = np.c_[P[good], N[good] * .15, group[good] * 90.], E[good].sum(1)
    i = cKDTree(p).query(p, k=9)[1][:, 1:]
    same = group[good][i] == group[good][:, None]
    near = np.nanmedian(np.where(same, l[i], np.nan), 1)
    out = bad.copy()
    out[good[l < near * .12]] = True
    return out


def soften(E, P, N, bad, group=None, reach=.09, times=2):
    """averages the light of neighbouring corners that face the same way, but not across the edge of a shadow"""
    from scipy.spatial import cKDTree
    good = np.flatnonzero(~bad)
    if len(good) < 40:
        return E
    p, n, g = P[good], N[good], group[good] if group is not None else np.zeros(len(good), int)
    dist, i = cKDTree(np.c_[p, g * 9.]).query(np.c_[p, g * 9.], k=32, distance_upper_bound=reach)
    none = i == len(good)
    i[none] = 0
    w0 = np.exp(-dist.clip(0, 1) ** 2 / (.5 * reach * reach)) * np.clip((n[:, None] * n[i]).sum(-1), 0, 1) ** 6 * ~none
    out = E.copy()
    for _ in range(times):
        e = out[good]
        l = np.log(e.sum(1) + 2e-3)
        w = w0 * np.exp(-((l[:, None] - l[i]) / .9) ** 2)
        out[good] = (e[i] * w[..., None]).sum(1) / w.sum(1)[:, None]
    return out


def picture(d, L, light, asked, name, half, quality):
    """the light picture; returns for every area what counts as white"""
    import denoise
    a, b = undump('rooms_sets')['flat']
    n = len(L['used'])
    E, ok = np.zeros((n, 3)), L['used'].copy()
    E[L['used']] = light[a:b]
    ok[L['used']] &= ~d['hid'][a:b] & asked[a:b]
    for y in (6.63, 9.31):  # the lobby's light strips: the thin bright line beside them is finer than these pictures
        p = L['pos']
        ok &= ~((p[:, 2] > 2.75) & (np.abs(p[:, 1] - y) < .11) & (p[:, 0] > 12.60) & (p[:, 0] < 15.82) & (L['nor'][:, 2] < -.9))
    E = denoise.clean(L, E, ok)
    k = len(L['size'])
    own = L['own']
    top = np.full(k, 1e-3)
    np.maximum.at(top, own[ok], E[ok].max(1))
    p99 = np.array([np.percentile(v, 99.7) if len(v) else 1e-3 for v in np.split(E.max(1)[np.argsort(own, kind='stable')], np.cumsum(np.bincount(own, minlength=k))[:-1])])
    half_ = np.array([np.median(v) if len(v) else 1 for v in np.split(E[ok].max(1)[np.argsort(own[ok], kind='stable')], np.cumsum(np.bincount(own[ok], minlength=k))[:-1])])
    white = np.minimum(np.minimum(top, p99 * 1.25), half_ * 8).clip(2e-3)
    s = np.sqrt(np.clip(E / white[own][:, None], 0, 1))
    share = s / np.maximum(s.sum(1, keepdims=True), 1e-5) * SHARE
    lit = s.max(1) > .004  # without light a pixel has no colour either
    for file, times, q in ((name, int(half), quality), (name + '-small', int(half) + 1, quality - 4)):
        im = np.concatenate([charts.picture(L, v[:, None], WIDTH, lit, times, empty)[..., 0] for v, empty in ((s.mean(1), 0), (share[:, 0], SHARE / 3), (share[:, 2], SHARE / 3))])
        path = os.path.join(PUBLIC, file + '.webp')
        Image.fromarray((np.clip(im + (np.random.default_rng(2).random(im.shape) - .5) / 255, 0, 1) * 255 + .5).astype('u1')).save(path, quality=q, method=6)
        log(file, im.shape[1], 'x', im.shape[0], os.path.getsize(path) // 1024, 'KB')
    return white, L['height']


def main():
    d, info, r = load('rooms_points'), undump('rooms'), load('rooms')
    L = {k[2:]: v for k, v in d.items() if k.startswith('L_')}
    L['height'] = -(-int(L['height']) // 8) * 8  # halves and quarters of it are whole numbers
    S = undump('rooms_sets')
    A = load('rooms_closed')
    try:
        B = load('rooms_opened')
    except FileNotFoundError:
        B = dict(light=A['light'], asked=A['asked'])
        log('no light yet for the opened floor')
    whiteA, H = picture(d, L, A['light'], A['asked'], 'rooms-light', False, 88)
    whiteB, _ = picture(d, L, B['light'], B['asked'], 'rooms-open', True, 86)
    part = lambda s, k: s[S[k][0]:S[k][1]]
    mats, P, N = info['mats'], r['P'].astype('f8'), r['N'].astype('f8')
    mat = np.array(mats)[r['mat']]
    out = WebFile('rooms')
    n, _ = face_normals(P)
    P = reach(P, n)
    z = zone(P.mean(1) + n * .08)
    P, unseen = ceiling_border(P, n, mat)
    # what is inside others is only drawn when the floor is opened (one looks into the cut walls)
    inner, joint = enclosed(P, n, r['hidden'].astype(bool), mat)
    unseen |= inner & (r['closed'].astype(bool) | (P[..., 2].min(1) > CUT + .02))

    # light of corners and cloth
    inv = d['inv']
    pts = part(d['P'], 'corner')
    e = {}
    for key, s in (('A', A), ('B', B)):
        c, bad = part(s['light'], 'corner').astype('f8').copy(), part(d['hid'], 'corner') | ~part(s['asked'], 'corner')
        bk, badk = part(s['light'], 'back').astype('f8').copy(), part(d['hid'], 'back') | ~part(s['asked'], 'back')
        back = np.zeros_like(c)
        hang = np.array([1., 1., .4])  # cloth: folds hang down, so the light is averaged further along them
        t = d['is_thin']
        c[t], bk = soften(c[t], pts[t] * hang, part(d['N'], 'corner')[t], bad[t], reach=.13, times=3), soften(bk, part(d['P'], 'back') * hang, part(d['N'], 'back'), badk, reach=.13, times=3)
        bad = outcasts(c, pts, part(d['N'], 'corner'), bad, np.zeros(len(c)))
        c, bk = soften(c, pts, part(d['N'], 'corner'), bad), soften(bk, part(d['P'], 'back'), part(d['N'], 'back'), badk)
        back[d['is_thin']] = spread(bk, badk, part(d['P'], 'back'))
        e[key], e[key + 'back'] = spread(c, bad, pts)[inv], back[inv]
    rest = np.flatnonzero(d['rest'])
    own = np.full(len(P), -1)
    own[d['flat']] = np.arange(int(d['flat'].sum()))
    isl = np.full(len(P), -1)
    chart = np.unique(charts.islands(r['P'].astype('f8'))[d['flat']], return_inverse=True)[1].ravel()  # as when the light was laid out
    isl[d['flat']] = chart
    corner = np.zeros((len(P), 3, 2))
    corner[d['flat']] = L['corner'] / [WIDTH, H]
    light = {k: np.zeros((len(P), 3, 3)) for k in e}
    for k in e:
        light[k][rest] = e[k].reshape(-1, 3, 3)
    # strips beside the outer walls that were taken for hidden: lit like what is next to them, the outer walls included
    lost = np.flatnonzero(~d['flat'] & ~d['rest'] & ~np.isin(mat, GLASS + ('cove', 'down', 'bulb', 'sign')))
    f = d['L_used'].astype(bool)
    F, G = load('light_building'), load('baked_building.flat')
    out_ = (F['L_pos'][F['L_used']][:, 2] > 6.6) & (F['L_pos'][F['L_used']][:, 2] < 9.8) & ~G['hid'] & (G['light'].sum(1) > .06)
    q = np.flatnonzero(~d['hid'][S['flat'][0]:S['flat'][1]] & A['asked'][S['flat'][0]:S['flat'][1]] & (part(A['light'], 'flat').sum(1) > .012))
    at = np.concatenate([part(d['P'], 'flat')[q], F['L_pos'][F['L_used']][out_] - [0, 0, 6.7]])
    no = np.concatenate([part(d['N'], 'flat')[q], F['L_nor'][F['L_used']][out_]])
    from scipy.spatial import cKDTree
    dist, i = cKDTree(np.c_[at, no]).query(np.c_[P[lost].reshape(-1, 3), np.repeat(n[lost], 3, 0)], k=24)
    for k, s in (('A', A), ('B', B)):
        l = np.concatenate([part(s['light'], 'flat')[q], G['light'][out_]])
        light[k][lost] = (l[i].mean(1) * np.exp(-dist.mean(1) / .5)[:, None]).reshape(-1, 3, 3)
    log('faces without light of their own', len(lost))
    # deep folds of the curtains that were taken for hidden: a little darker than the cloth next to them
    a, b = (np.flatnonzero(np.isin(mat, THIN) & s) for s in (d['rest'], ~d['rest'] & ~d['flat']))
    i = cKDTree(P[a].reshape(-1, 3)).query(P[b].reshape(-1, 3), k=6)[1]
    for k in light:
        light[k][b] = light[k][a].reshape(-1, 3)[i].mean(1).reshape(-1, 3, 3) * .8
        light[k][joint] *= .3
    # faces that reach beyond the light picture end at its border
    flat = d['flat'].copy()
    w = np.flatnonzero(flat)
    out_, of, c2, P2, N2, uv2 = charts.inside(corner[w] * [WIDTH, H], WIDTH, H, P[w], N[w], r['uv'][w].astype('f8'))
    flat[w[out_]] = False
    of = w[of]
    P, N, corner = np.concatenate([P, P2]), np.concatenate([N, N2]), np.concatenate([corner, c2 / [WIDTH, H]])
    mat, isl, z, flat = np.r_[mat, mat[of]], np.r_[isl, isl[of]], np.r_[z, z[of]], np.r_[flat, np.ones(len(of), bool)]
    high = np.r_[r['closed'], r['closed'][of]]  # left out when the floor is opened
    inner, unseen = np.r_[inner, inner[of]], np.r_[unseen, unseen[of]]
    r = dict(r, uv=np.concatenate([r['uv'], uv2]), mat=np.r_[r['mat'], r['mat'][of]], r=np.r_[r['r'], r['r'][of]])
    gone = unseen | np.r_[np.isin(np.arange(len(d['flat'])), w[out_]), np.zeros(len(of), bool)]
    light = {k: np.concatenate([v, np.zeros((len(of), 3, 3))]) for k, v in light.items()}
    log(len(out_), 'faces cut at the border of the light picture')
    # the second staircase belongs to the building, and what lies behind the lift is made anew further down (backstairs.py)
    cut, of, w = carve(P, [OLD_STAIRS, OLD_BAY])
    more = lambda v: np.concatenate([v, v[of]])
    mix = lambda v: np.concatenate([v, np.einsum('tcs,ts...->tc...', w, v[of]).astype(v.dtype)])
    P, N, corner, light = mix(P), mix(N), mix(corner), {k: mix(v) for k, v in light.items()}
    mat, isl, z, flat, high, inner, gone = (more(v) for v in (mat, isl, z, flat, high, inner, gone))
    r = dict(r, uv=mix(r['uv']), mat=more(r['mat']), r=more(r['r']))
    gone[cut] = True
    keep = np.setdiff1d(np.arange(len(r['oP'])), carve(r['oP'], [OLD_STAIRS])[0])
    r.update({k: r[k][keep] for k in ('oP', 'oN', 'omat', 'ouv', 'or_')})
    log('old stairs and what was behind the lift', len(cut), 'faces cut into', len(of))
    p2, of, w, wl = stairwell(P, face_normals(P)[0], mat, flat & ~gone)
    more = lambda v: np.concatenate([v, v[of]])
    mix = lambda v, w=w: np.concatenate([v, np.einsum('tcs,ts...->tc...', w, v[of]).astype(v.dtype)])
    P, N, corner, light = np.concatenate([P, p2]), more(N), mix(corner, wl), {k: more(v) for k, v in light.items()}
    mat, isl, z, flat, high, inner, gone = (more(v) for v in (mat, isl, z, flat, high, inner, gone))
    r = dict(r, uv=mix(r['uv']), mat=more(r['mat']), r=more(r['r']))
    STEP = .0005

    def extra(name, p3, n3, m, l1, l2, uv=None, turn=0, **more):
        """triangles that are not part of the furnished floor, with the light of their corners"""
        p3, n3 = to_three(p3.reshape(-1, 3)), to_three(n3.reshape(-1, 3))
        mid, n_ = np.round((p3.min(0) + p3.max(0)) / 2, 2), len(p3)
        out.mesh(name, dict(position=(np.round((p3 - mid) / STEP), 'i2'), info=(np.c_[oct8(n3), np.full(n_, m), np.round(np.full(n_, turn) * 127)], 'i1'), uv=(np.zeros((n_, 2)) if uv is None else np.round(((uv.reshape(-1, 2) + 32) % 64 - 32) * 512), 'i2'), light=(rgbe(l1.reshape(-1, 3)), 'u1'), open=(rgbe(l2.reshape(-1, 3)), 'u1')),
                 scale=STEP, middle=mid.tolist(), kind='corner', **more)

    # the window frames as seen from the rooms
    try:
        fr = load('rooms_frames')
    except FileNotFoundError:
        fr = None
        log('no window frames yet')
    if fr is not None:
        mats = mats + ['frame']
        fz = zone(fr['P'].mean(1) + 0.)
        fl = soften(fr['light'].reshape(-1, 3).astype('f8'), fr['P'].reshape(-1, 3), fr['N'].reshape(-1, 3), fr['light'].reshape(-1, 3).sum(1) < 1e-4, reach=.12)
        for q in range(4):
            s = fz == q
            extra(f'frame.{q}', fr['P'][s].astype('f8'), fr['N'][s], len(mats) - 1, fl.reshape(-1, 3, 3)[s], fl.reshape(-1, 3, 3)[s], zone=q, frame=True)
    # a strip of stone under the doors of the flats, where the floors of lobby and flat leave a gap as wide as the wall; it goes on under the frames
    steps = [(x, y) for x in (12.02, 16.24) for y in (6.938, 8.038)]
    sp = np.array([[[(x, y, -.002), (x + .15, y, -.002), (x + .15, y + .924, -.002)], [(x, y, -.002), (x + .15, y + .924, -.002), (x, y + .924, -.002)]] for x, y in steps]).reshape(-1, 3, 3)
    up = (part(d['N'], 'flat')[:, 2] > .9) & (part(d['P'], 'flat')[:, 2] < .1) & ~d['hid'][S['flat'][0]:S['flat'][1]] & A['asked'][S['flat'][0]:S['flat'][1]]
    i = cKDTree(part(d['P'], 'flat')[up]).query(sp.mean(1), k=400)[1]
    under = [np.repeat(np.median(part(s['light'], 'flat')[up][i], 1)[:, None] * k, 3, 1) for s, k in ((A, .35), (B, .8))]
    extra('step.4', sp, np.tile([0, 0, 1.], (len(sp), 3, 1)), mats.index('black'), *under, zone=4)
    # what only the opened floor has: the lift cabin, a board on top of the wardrobes. Lit by the open sky, a little less further down.
    near = (part(d['N'], 'flat')[:, 2] > .9) & (np.abs(part(d['P'], 'flat')[:, 2]) < .02) & (np.abs(part(d['P'], 'flat')[:, 0] - 14.2) < 1.9) & (np.abs(part(d['P'], 'flat')[:, 1] - 8) < 2) & part(B['asked'], 'flat')
    sky = np.median(part(B['light'], 'flat')[near], 0)
    oz = zone(r['oP'].mean(1) + 0.)
    ol = sky * (np.where(np.abs(r['oN'][..., 2:]) > .7, 1, .75) * (1 + .25 * r['oP'][..., 2:] / 1.84))
    for q in np.unique(oz):
        s = oz == q
        extra(f'opened.{q}', r['oP'][s].astype('f8'), r['oN'][s], np.repeat(r['omat'][s], 3), ol[s], ol[s], uv=r['ouv'][s], turn=np.repeat(r['or_'][s], 3), zone=int(q), opened=True)
    # behind the lift: on the ground floor there is a clear glass door, further up the blue front
    b = load('backbay')
    for name in ('ground', 'upper'):
        p, n_, m = (b[f'{name}.{k}'] for k in ('P', 'N', 'mat'))
        level = np.abs(n_[..., 2:]) > .7
        p = p.astype('f8')
        if name == 'ground':  # up to the frame of the back door, or one could look out beside it
            p[..., 1] = np.where(np.abs(p[..., 1] - 14.185) < 1e-3, 14.1895, p[..., 1])
        p = lap(p, np.array(BACK)[m])
        extra(f'back.{name}', p, n_, np.repeat([mats.index(BACK[i]) for i in m], 3), b[f'{name}.light'], sky * np.where(level, 1, .75) * (1 + .25 * p[..., 2:] / 1.84),
              uv=np.where(level, p[..., :2], np.stack([p[..., 0] + p[..., 1], p[..., 2]], -1)), turn=.37, zone=4, ground=name == 'ground')
    # the railings of the stairs, in place of the old one
    old = np.isin(mat, ('teak', 'black')) & (np.abs(P[..., 0] - 13.86) < .03).all(1) & (np.abs(P[..., 1] - 4.46) < 1.3).all(1)
    lit = [railing.light(P[old & ~inner], N[old & ~inner], light[k][old & ~inner]) for k in 'AB']
    gone |= old
    for name, p, n_, t, m, how in railing.parts():
        extra(name, p, n_, np.repeat([mats.index(i) for i in m], 3), *(l(p, n_) for l in lit), uv=t, turn=.37, zone=4, **how)
    log('old handrail', int(old.sum()), 'faces, new railings', sum(len(v[1]) for v in railing.parts()))
    glass, thin = np.isin(mat, GLASS), np.isin(mat, THIN)
    w = np.flatnonzero(~gone & ~inner)
    P[w] = flush(P[w], mat[w])
    gone[w] |= doubled(P[w], mat[w], z[w], high[w])
    w = np.flatnonzero(~gone & ~inner)
    P[w] = lap(P[w], mat[w])
    for q in range(5):
        for kind, sel, name in [(k, s & t, f'{k}.{q}' + end) for t, end in ((~high & ~inner, ''), (high & ~inner, '.high'), (inner, '.inner'))
                                for k, s in (('flat', flat), ('cloth', thin & ~flat), ('glass', glass), ('corner', ~flat & ~thin & ~glass))]:
            s = sel & (z == q) & ~gone
            if not s.any():
                continue
            p3, n3 = to_three(P[s].reshape(-1, 3)), to_three(N[s].reshape(-1, 3))
            mid = np.round((p3.min(0) + p3.max(0)) / 2, 2)
            streams = dict(position=(np.round((p3 - mid) / STEP), 'i2'), info=(np.c_[oct8(n3), np.repeat(r['mat'][s], 3), np.round(np.repeat(r['r'][s], 3) * 127)], 'i1'))
            if kind != 'glass':
                streams['uv'] = (np.round(((r['uv'][s].reshape(-1, 2) + 32) % 64 - 32) * 512), 'i2')
            f = lambda k: (rgbe(light[k][s].reshape(-1, 3)), 'u1')
            if kind == 'flat':
                w = isl[s]
                streams['lightUv'] = (np.c_[np.round(corner[s].reshape(-1, 2) * 65535), np.repeat(np.stack([whiteA[w], whiteB[w]], -1) / 8 * 65535, 3, 0).round()], 'u2', True)
            elif kind == 'corner':
                streams['light'], streams['open'] = f('A'), f('B')
            elif kind == 'cloth':
                streams['light'], streams['back'], streams['open'] = f('A'), f('Aback'), (rgbe((light['B'][s] + light['Bback'][s]).reshape(-1, 3) / 2), 'u1')
            out.mesh(name, streams, scale=STEP, middle=mid.tolist(), kind=kind, zone=q, **(dict(high=True) if name.endswith('high') else dict(opened=True) if name.endswith('inner') else {}))

    # furniture: each piece once, in a good order
    geo, uv, look = load('pieces'), load('pieces_uv'), load('pieces_look')
    pics = undump('pictures')
    names = sorted({k.split('.')[0] for k in geo})
    relight = {}  # rugs with new fringes: how the light on their old corners becomes the light on the new ones
    for name in fringe.RUGS:
        rug, relight[name] = fringe.fringe(name, geo[name + '.P'], geo[name + '.N'], geo[name + '.I'], uv[name + '.uv'] if name + '.uv' in uv else geo[name + '.uv'], look[name])
        look[name], uv[name + '.uv'] = rug.pop('look'), rug.pop('uv')
        geo.update({f'{name}.{k}': v for k, v in rug.items()})
    jobs = []
    for name in names:
        f = os.path.join(WORK, 'order_' + name)
        geo[name + '.I'].astype('u4').tofile(f + '.src')
        jobs.append(dict(index=f + '.src', out=f))
    json.dump(jobs, open(os.path.join(WORK, 'order.json'), 'w'))
    subprocess.run(['node', os.path.join(HERE, 'reorder.mjs'), os.path.join(WORK, 'order.json')], check=True)
    order, kinds = {}, {}
    for name, j in zip(names, jobs):
        I, m = np.fromfile(j['out'] + '.i', 'u4'), np.fromfile(j['out'] + '.m', 'u4').astype('i8')
        old = np.zeros(len(m), 'i8')
        old[m] = np.arange(len(m))  # new corner -> old corner
        order[name] = old
        for e_ in ('.src', '.i', '.m'):
            os.remove(j['out'] + e_)
        p3 = to_three(geo[name + '.P'][old].astype('f8'))
        mid = (p3.min(0) + p3.max(0)) / 2
        step = float(np.abs(p3 - mid).max() / 32000)
        s = dict(position=(np.round((p3 - mid) / step), 'i2'), normal=(oct8(to_three(geo[name + '.N'][old])), 'i1', True))
        plant = name + '.C' in geo
        if plant:
            s['tint'] = (np.round(np.sqrt(np.clip(geo[name + '.C'][old], 0, 1)) * 255), 'u1', True)
        else:
            k = name + '.uv'
            s['uv'] = (np.round(np.clip(uv[k] if k in uv else geo[k], 0, 1)[old] * 65535), 'u2', True)
            s['look'] = (look[name][old], 'u1', True)
        out.mesh('piece.' + name, s, index=I, scale=step, middle=mid.round(5).tolist(), fixed=True)
        t = pics['pieces'].get(name, {})
        kinds[name] = dict(plant=plant, **{q: t[q] for q in ('colour', 'relief') if q in t})
    who, items, first, at = d['who'], [], [], 0
    fA, fB = [], []
    pP = part(d['P'], 'piece')
    lA, lB = part(A['light'], 'piece').astype('f8').copy(), part(B['light'], 'piece').astype('f8').copy()
    badA, badB = part(d['hid'], 'piece') | ~part(A['asked'], 'piece'), part(d['hid'], 'piece') | ~part(B['asked'], 'piece')
    leafy = d['leafy']
    for l, s, bad in ((lA, A, badA), (lB, B, badB)):  # leaves: the mean of both sides
        u, b2 = part(s['light'], 'under'), part(d['hid'], 'under') | ~part(s['asked'], 'under')
        w1, w2 = (~bad[leafy]).astype(float)[:, None], (~b2).astype(float)[:, None]
        l[leafy] = (l[leafy] * w1 + u * w2) / np.maximum(w1 + w2, 1e-6)
        bad[leafy] = (w1 + w2)[:, 0] == 0
    before = badA.sum()
    badA, badB = (outcasts(l, pP, part(d['N'], 'piece'), b, who) for l, b in ((lA, badA), (lB, badB)))
    log('corners of furniture without light', int(badA.sum() - before))
    lA, lB = (soften(l, pP, part(d['N'], 'piece'), b, who) for l, b in ((lA, badA), (lB, badB)))
    start = np.r_[0, np.cumsum(np.bincount(who))]
    T = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])  # Blender -> three.js axes
    for i, (name, M) in enumerate(info['items']):
        a, b = start[i], start[i + 1]
        o = order[name]
        for l, bad, to in ((lA, badA, fA), (lB, badB, fB)):
            v = spread(l[a:b].copy(), bad[a:b], pP[a:b])
            to.append(rgbe((relight[name](v) if name in relight else v)[o]))
        M3 = T @ np.array(M) @ T.T
        items.append(dict(name=name, zone=int(zone(np.array(M)[:3, 3])), low=bool(info['low'][i]), first=int(at), m=np.round(M3[:3].ravel(), 5).tolist()))
        at += len(o)
    out.raw('lightA', dict(l=(np.concatenate(fA), 'u1')))
    out.raw('lightB', dict(l=(np.concatenate(fB), 'u1')))
    out.meta = dict(materials=mats, picture=[WIDTH, int(H)], white=8, share=SHARE, kinds=kinds, items=items, pictures=pics['files'])
    out.write()
    size = os.path.getsize(os.path.join(PUBLIC, 'rooms.bin'))
    log('rooms.bin', size // 1024, 'KB', {k: sum(m['indices'] for m in out.meshes if m['name'].startswith(k)) // 3 for k in ('flat', 'corner', 'cloth', 'glass', 'piece')})
    cover.main(PUBLIC)


if __name__ == '__main__':
    main()
