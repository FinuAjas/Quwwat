"""Step 9c: closes the slits in the walls and floors of the building that are as thin as a hair (after sight.py and fit.py).

Where a face was cut (hidden parts left out, openings for windows and stairs), a neighbour may have one long edge beside two
short ones. All corners lie on a grid of one millimetre, so the corner between the short edges is up to half a millimetre
beside the long one: seen from near, a row of faint dots. Here the long edges get these corners, too. Thin wedges that were
left out, and other gaps of a few millimetres in one plane, get a strip of their own. Light and pattern stay as they are.

    python weld.py            changes public/goodhope3d/shell.*; then manifest.py
"""
import sys

import numpy as np
import shapely
from scipy.spatial import cKDTree

from common import log
from webfile import Packed, oct8, unit

NEAR = .9  # mm: a corner that was moved onto the grid is at most this far from where it was
GAP = 4.5  # mm: narrower gaps in a plane are closed
STEP = 40.  # mm between the places where an edge looks for corners


def open_edges(Q):
    """Q: corners on the grid (n, 3, 3). -> face and number of the first corner of every edge that only one face has"""
    _, v = np.unique(Q.reshape(-1, 3), axis=0, return_inverse=True)
    v = v.reshape(-1, 3)
    e = np.sort(np.stack([v, np.roll(v, -1, 1)], -1), -1).reshape(-1, 2)
    _, first, count = np.unique(e, axis=0, return_index=True, return_counts=True)
    one = first[(count == 1)]
    one = one[e[one, 0] != e[one, 1]]
    return one // 3, one % 3


def corners_on(A, B, V):
    """-> for every edge A-B the corners of V that lie on it, in order: lists of (share of B, number in V)"""
    d = B - A
    long = np.linalg.norm(d, axis=1)
    n = np.maximum(np.ceil(long / STEP).astype(int), 1)
    of = np.repeat(np.arange(len(A)), n)
    t = (np.concatenate([np.arange(k) for k in n]) + .5) / n[of]
    near = cKDTree(V).query_ball_point(A[of] + d[of] * t[:, None], STEP / 2 + NEAR + 1, workers=-1)
    k = np.array([len(x) for x in near])
    pair = np.unique(np.stack([np.repeat(of, k), np.concatenate([np.array(x, int) for x in near])], 1), axis=0)
    e, v = pair.T
    s = ((V[v] - A[e]) * d[e]).sum(1) / long[e] ** 2
    off = np.linalg.norm(V[v] - A[e] - d[e] * s[:, None], axis=1)
    ok = (off < NEAR) & (s * long[e] > 1.5) & ((1 - s) * long[e] > 1.5)
    e, v, s = e[ok], v[ok], s[ok]
    o = np.lexsort([s, e])
    return e[o], v[o], s[o]


def split(face, on):
    """face: three corners as shares of the old corners and their places; on: for each of its edges the corners on it.
    -> the small faces that take its place. A new edge runs from a corner in the middle of an edge to the opposite one"""
    todo, out = [(face, on)], []
    while todo:
        (W, Q), on = todo.pop()
        k = max(range(3), key=lambda i: len(on[i]))
        if not on[k]:
            out.append((W, Q))
            continue
        i = len(on[k]) // 2
        w, q = on[k][i]
        a, b, c = k, (k + 1) % 3, (k + 2) % 3
        todo.append((([W[a], w, W[c]], [Q[a], q, Q[c]]), [on[k][:i], [], on[c]]))
        todo.append((([w, W[b], W[c]], [q, Q[b], Q[c]]), [on[k][i + 1:], on[b], []]))
    return out


def weld(Q):
    """-> the faces to take away; for the ones that come instead: whose place they take, shares of its corners, corners"""
    face, at = open_edges(Q)
    A, B = Q[face, at].astype('f8'), Q[face, (at + 1) % 3].astype('f8')
    V = np.unique(np.concatenate([A, B]), axis=0)
    e, v, s = corners_on(A, B, V)
    on = {}
    for i, j, t in zip(e, v, s):
        on.setdefault(face[i], [[], [], []])[at[i]].append((np.eye(3)[at[i]] * (1 - t) + np.eye(3)[(at[i] + 1) % 3] * t, V[j]))
    of, W, P = [], [], []
    for f, more in on.items():
        for w, q in split(([*np.eye(3)], [*Q[f].astype('f8')]), more):
            n = np.cross(q[1] - q[0], q[2] - q[0])
            if not n.any():
                continue
            if n @ np.cross(Q[f, 1] - Q[f, 0], Q[f, 2] - Q[f, 0]) < 0:  # thinner than the grid
                w, q = w[::-1], q[::-1]
            of.append(f), W.append(w), P.append(q)
    return np.array(list(on), int), np.array(of, int), np.array(W).reshape(-1, 3, 3), np.round(np.array(P)).astype(int).reshape(-1, 3, 3)


def planes(Q, N):
    """-> lists of faces that lie in one plane and look the same way, with its axes"""
    n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]).astype('f8')
    long = np.linalg.norm(n, axis=1)
    ok = np.flatnonzero(long > .5)
    n = n[ok] / long[ok, None]
    n *= np.where((n * N[ok].mean(1)).sum(1) < 0, -1, 1)[:, None]
    d = (n * Q[ok].mean(1)).sum(1)
    _, group = np.unique(np.round(n * 120).astype(int), axis=0, return_inverse=True)
    o = np.lexsort([d, group.ravel()])
    new = (np.diff(group.ravel()[o]) > 0) | (np.diff(d[o]) > 1.2)
    for g in np.split(o, np.flatnonzero(new) + 1):
        up = n[g].mean(0) / np.linalg.norm(n[g].mean(0))
        a = np.cross(up, [0, 0, 1] if abs(up[2]) < .9 else [1, 0, 0])
        a /= np.linalg.norm(a)
        yield ok[g], a, np.cross(up, a)


def strips(Q, N):
    """-> for the strips that close the gaps: the face beside each, its share of that face's corners, corners"""
    of, W, P = [], [], []
    square = dict(join_style='mitre', mitre_limit=2)
    for g, a, b in planes(Q, N):
        flat = np.stack([Q[g] @ a, Q[g] @ b], -1)
        faces = shapely.make_valid(shapely.polygons(flat))
        whole = shapely.union_all(faces)
        gaps = whole.buffer(GAP / 2, **square).buffer(-GAP / 2, **square).difference(whole.buffer(.02))
        for gap in shapely.get_parts(gaps):
            if gap.area < 2 or gap.length < 60:
                continue
            strip = gap.buffer(1, **square)  # reaches under both sides, as its corners lie on the grid, too
            hull = strip.convex_hull
            strip = hull if hull.area < 1.3 * strip.area else strip
            near = np.flatnonzero(shapely.distance(faces, gap) < .1)
            best = g[near[np.argmax(shapely.area(shapely.intersection(faces[near], gap.buffer(1.5))))]]
            T = Q[best].astype('f8')
            share = np.linalg.inv(np.c_[T @ a, T @ b, np.ones(3)])
            for t in shapely.get_parts(shapely.constrained_delaunay_triangles(strip)):
                c = np.array(t.exterior.coords)[:3]
                w = np.c_[c, np.ones(3)] @ share
                q = np.round(w @ T)
                if np.cross(q[1] - q[0], q[2] - q[0]).any():
                    of.append(best), W.append(w), P.append(q)
    return np.array(of, int), np.array(W).reshape(-1, 3, 3), np.array(P).astype(int).reshape(-1, 3, 3)


def mixed(rows, of, W, Q, m):
    """the streams of a mesh at the new corners"""
    out = {}
    for key, v in rows.items():
        old = v.reshape(-1, 3, v.shape[1])[of].astype('f8')
        if key == 'light':  # the page squares it before it is spread over the face
            new = np.sqrt(np.maximum(np.einsum('tcs,tsx->tcx', W, old ** 2), 0))
        else:
            new = np.einsum('tcs,tsx->tcx', W, old)
        if key == 'position':
            new[..., :3] = (Q - np.round(np.array(m['middle']) * 1000)) / (np.array(m['scale']) * 1000)
        if key == 'info':
            n = np.einsum('tcs,tsx->tcx', W, unit(v.reshape(-1, 3, v.shape[1])[of]))
            same = (np.ptp(old[..., :2], axis=1) == 0).all(-1)
            new[~same, :, :2] = oct8(n[~same])
        most = np.iinfo(v.dtype)
        out[key] = np.clip(np.round(new), most.min, most.max).reshape(-1, v.shape[1]).astype(v.dtype)
    return out


def main():
    f = Packed('shell')
    names = [m['name'] for m in f.file['meshes'] if m['name'].startswith('building') and m['kind'] != 'glass']
    part = {n: f.read(n)[:2] for n in names}
    grid = lambda m, rows: np.round(rows['position'][:, :3] * np.array(m['scale']) * 1000 + np.array(m['middle']) * 1000).astype(int).reshape(-1, 3, 3)

    def put(gone, of, W, P):
        """takes faces away and adds pieces of them, each in the mesh it belongs to"""
        start = 0
        for n in names:
            m, rows = part[n]
            count = len(rows['position']) // 3
            mine, new = gone[(gone >= start) & (gone < start + count)] - start, (of >= start) & (of < start + count)
            keep = np.ones(count, bool)
            keep[mine] = False
            more = mixed(rows, of[new] - start, W[new], P[new], m)
            part[n] = m, {k: np.concatenate([v[np.repeat(keep, 3)], more[k]]) for k, v in rows.items()}
            start += count

    for _ in range(4):  # a new corner can lie on the edge of a third face
        gone, of, W, P = weld(np.concatenate([grid(*part[n]) for n in names]))
        log('faces with a corner of others on an edge', len(gone), 'become', len(of))
        if not len(gone):
            break
        put(gone, of, W, P)
    of, W, P = strips(np.concatenate([grid(*part[n]) for n in names]), np.concatenate([unit(part[n][1]['info']).reshape(-1, 3, 3) for n in names]))
    log('faces of strips in narrow gaps', len(of))
    put(np.zeros(0, int), of, W, P)
    for n in names:
        f.change(*part[n])
    if 'dry' not in sys.argv:
        f.write()


if __name__ == '__main__':
    main()
