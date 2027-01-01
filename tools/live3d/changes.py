"""When only a part of the site changed: everything far from the change keeps the light it had, so nothing else looks different.
usage: changes.py heights <old work folder> after make_trees and gate_road: every tree on unchanged ground stands at the height it had
       changes.py find <old work folder>    compares world.blend with the old one -> raw/changes.npy: x (east), y (north) of all that came, went or moved
       changes.py relight <old work folder> new light for the buildings that did not change themselves but stand near a change -> raw/structures_near.npz
                                            (those that an earlier change made anew stay in raw/structures_garden.npz)
       changes.py keep <old work folder>    after the light steps: puts the old light back wherever nothing changed nearby
The old work folder is a copy of LIVE3D_WORK made before the change (raw/, raw_trees.npz and world.blend)."""
from live_paths import *
import sys, json, time, numpy as np
D = LIVE; NEAR, FAR = 6., 14.   # metres: closer than NEAR the light is new, beyond FAR it is the old one


def share(xy):
    """1 where the light is new, 0 where the old one stays"""
    from scipy.spatial import cKDTree
    d = cKDTree(np.load(D + 'raw/changes.npy')).query(np.asarray(xy, 'f8')[:, :2], distance_upper_bound=FAR)[0]
    t = np.clip((FAR - np.minimum(d, FAR)) / (FAR - NEAR), 0, 1); return t * t * (3 - 2 * t)


def objects(file):
    """{(kind, body): places of all objects}, {name: corner points of the parts that exist once}"""
    import bpy
    bpy.ops.wm.open_mainfile(filepath=file, load_ui=False); ob = bpy.data.objects; M = np.empty(len(ob) * 16, 'f4'); ob.foreach_get('matrix_basis', M); M = M.reshape(-1, 4, 4).transpose(0, 2, 1)
    many, one = {}, {}; site = {o.name for o in bpy.data.collections['site'].objects}
    for o, m in zip(ob, M):
        if o.type != 'MESH': continue
        n = o.name.split('.')[0]
        if o.name in site and n == o.name and not any(f'{n}.{i:03d}' in site for i in (1, 2)): v = np.empty(len(o.data.vertices) * 3, 'f4'); o.data.vertices.foreach_get('co', v); one[n] = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        else: many.setdefault((n, o.data.name.split('.')[0]), []).append(np.r_[m[:3, 3], m[:3, 0]])
    return many, one


def find(old):
    from scipy.spatial import cKDTree
    a, b = objects(old + '/world.blend'), objects(D + 'world.blend'); P = []; arr = lambda q: np.array(q, 'f8') if len(q) else np.zeros((0, 6)); lone = lambda A, B: A[cKDTree(B).query(A)[0] > .03] if len(A) and len(B) else A   # 3 cm: smaller differences are rounding
    for x, y in zip(a, b):
        for k in sorted(set(x) | set(y), key=str):
            A, B = arr(x.get(k, [])), arr(y.get(k, [])); p, q = lone(A, B), lone(B, A)
            if len(p) + len(q): print(k, 'only before', len(p), 'only now', len(q)); P += [p[:, :2], q[:, :2]]
    P = np.unique(np.round(np.concatenate(P), 1), axis=0); np.save(D + 'raw/changes.npy', P); print('changed places', len(P), 'x', P[:, 0].min(), P[:, 0].max(), 'y', P[:, 1].min(), P[:, 1].max())


def parts(folder, names):
    z = {}
    for e in names:
        f = folder + f'/raw/structures{e}.npz'
        if os.path.exists(f): z.update(np.load(f))
    return z


OVERLAYS = ('', '_fountain', '_fix', '_gate', '_gate2', '_banks')      # the light of the buildings, later files over earlier ones; after a first change also:
CHANGED = ('_near', '_garden')


def relight(old, spp=160):
    import bpy, structures as S; from probes import light
    z, G, a = parts(D, OVERLAYS + CHANGED[:1]), parts(D, CHANGED[1:]), parts(old, CHANGED[1:]); L = []
    same = {n for n in {k.split('|')[0] for k in G} if all(np.array_equal(a.get(f'{n}|{f}'), G[f'{n}|{f}']) for f in 'VF')}; new = {k.split('|')[0] for k in G} - same; z.update({k: v for k, v in G.items() if k.split('|')[0] in same})
    for nm in sorted({k.split('|')[0] for k in z} - new):
        V, F = z[nm + '|V'], z[nm + '|F']; w = share(V)
        if w.max() <= 0: continue
        T = V[F][..., :3].astype('f8'); c = np.repeat(T.mean(1), 3, 0) - T.reshape(-1, 3); d = np.linalg.norm(c, axis=1); c *= np.minimum(.25, .10 / np.maximum(d, 1e-6))[:, None]; s = np.zeros((len(V), 3)); np.add.at(s, F.ravel(), c); s /= np.maximum(np.bincount(F.ravel(), minlength=len(V)), 1)[:, None]
        i = np.where(w > 0)[0]; L.append((nm, i, w[i], (V[:, :3] + s)[i], V[i, 3:6])); print(nm, len(i), 'of', len(V), 'points', flush=True)
    bpy.ops.wm.open_mainfile(filepath=D + 'world.blend'); __import__('gate_apply').apply()
    r = light(np.concatenate([q[3] for q in L]), np.concatenate([q[4] for q in L]), ('sky', 'bounce'), spp, np.concatenate([np.full(len(q[1]), S.lift(q[0])) for q in L])); r = r['sky'] + r['bounce']; k = 0; out = parts(D, CHANGED[:1])   # what an earlier change made new stays
    for nm, i, w, _, _ in L:
        l = r[k:k + len(i)]; k += len(i); o = z[nm + '|L'].copy(); ok = (l.max(1) >= .006)[:, None]; n = np.where(ok, o[i] * (1 - w[:, None]) + l * w[:, None], o[i]); print(f'{nm:26s} light {o[i].mean():.3f} -> {n.mean():.3f}, largest change {np.abs(n - o[i]).max():.2f}'); o[i] = n
        if nm in same: G[nm + '|L'] = o.astype('f4'); continue
        for f in ('V', 'F', 'mat'): out[f'{nm}|{f}'] = z[f'{nm}|{f}']
        out[nm + '|L'] = o.astype('f4')
    np.savez(D + 'raw/structures_near.npz', **out)
    if same: np.savez(D + 'raw/structures_garden.npz', **G)


def heights(old):
    # the height of far trees is read from the terrain, with triangles that fall another way whenever a point is added anywhere
    from scipy.spatial import cKDTree
    A, B = (np.load(p + '/raw/gate_road.npz')['tV'] for p in (old, D)); P = np.concatenate([B[cKDTree(A).query(B)[0] > .01], A[cKDTree(B).query(A)[0] > .01]])
    a, z = np.load(old + '/raw_trees.npz')['T'], dict(np.load(D + 'raw_trees.npz')); T = z['T']; at = {(r[0], r[1]): r[2] for r in a}; n = 0
    near = cKDTree(P[:, :2]).query(T[:, :2])[0] < FAR if len(P) else np.zeros(len(T), bool)
    b = bytearray(open(D + 'raw/orig_trees.bin', 'rb').read()); y = np.frombuffer(b, '<i2', len(T) * 3, 4).reshape(-1, 3).copy()
    for i, r in enumerate(T):
        h = at.get((r[0], r[1]))
        if h is not None and not near[i]: r[2] = h; y[i, 1] = round(h * 100); n += 1
    b[4:4 + y.size * 2] = y.tobytes(); open(D + 'raw/orig_trees.bin', 'wb').write(b); np.savez(D + 'raw_trees.npz', **z); print('trees', len(T), 'at the old height', n)


def keep(old):
    # buildings made anew: the points that are where they were
    f = D + 'raw/structures_garden.npz'
    if os.path.exists(f):
        z = dict(np.load(f)); a = parts(old, OVERLAYS + CHANGED)
        for nm in sorted({k.split('|')[0] for k in z}):
            if nm + '|V' not in a: continue
            key = lambda V: list(map(tuple, np.c_[np.round(V[:, :3] * 200), np.round(V[:, 3:6] * 20)].astype(int).tolist())); at = {q: i for i, q in enumerate(key(a[nm + '|V']))}; V = z[nm + '|V']; w = share(V); n = 0
            for i, q in enumerate(key(V)):
                if w[i] < 1 and q in at: z[nm + '|L'][i] = z[nm + '|L'][i] * w[i] + a[nm + '|L'][at[q]] * (1 - w[i]); n += 1
            print(nm, 'points', len(V), 'with old light', n)
        np.savez(f, **z)
    # low plants and rocks
    dt = [('M', '<f4', 12), ('l', 'u1', 18), ('t', 'u1'), ('z', 'u1')]; rd = lambda p: np.frombuffer(open(p, 'rb').read(), dtype=dt).copy(); f = 'raw/orig_places.bin'
    if os.path.exists(D + f): a, b = rd(old + '/' + f), rd(D + f); key = lambda r: (r['t'], *np.round(r['M'][[3, 7, 11, 0]], 2)); at = {key(r): r['l'] for r in a}; w = share(b['M'][:, [3, 7]]); n = 0
    for i, r in enumerate(b):
        l = at.get(key(r))
        if l is not None and w[i] <= 0: b['l'][i] = l; n += 1
    open(D + f, 'wb').write(b.tobytes()); print('low plants and rocks', len(b), 'with old light', n)
    # cars
    f = 'raw/cars_place.json'; a, b = (json.load(open(p + f)) for p in (old + '/', D)); at = {tuple(q['at']): q for q in a}; n = 0
    for q in b:
        o = at.get(tuple(q['at']))
        if o and share([[q['at'][0], -q['at'][2]]])[0] <= 0: q['light'] = o['light']; n += 1
    json.dump(b, open(D + f, 'w')); print('cars', len(b), 'with old light', n)
    # people and decorations; long shadows of trees reach further than FAR, so what counts is whether the light really is another one
    f = 'raw/people_light.npz'; a, b = np.load(old + '/' + f), dict(np.load(D + f)); L, O = (json.load(open(p + '/raw/people_list.json')) + json.load(open(p + '/raw/decor_list.json')) for p in (D, old)); n = 0
    key = lambda q: (q['body'], *(int(round(x * 200)) for x in np.array(q['M'])[:3, 3])); at = {}; [at.setdefault(key(q), i) for i, q in enumerate(O)]
    for i, q in enumerate(L):
        k = key(q); o = next((at[c] for c in ((k[0], k[1] + x, k[2] + y, k[3] + z) for x in (0, -1, 1) for y in (0, -1, 1) for z in (0, -1, 1)) if c in at), None); j = slice(b['start'][i], b['start'][i + 1]); m = None if o is None else slice(a['start'][o], a['start'][o + 1])
        same = o is not None and np.allclose(q['M'], O[o]['M'], atol=2e-3) and m.stop - m.start == j.stop - j.start; d = np.abs((b['soft'] + b['sun'])[j].mean(0) - (a['soft'] + a['sun'])[m].mean(0)).max() if same else 0
        if same and d < .035 and share([[q['M'][0][3], q['M'][1][3]]])[0] <= 0: b['soft'][j] = a['soft'][m]; b['sun'][j] = a['sun'][m]; n += 1
        elif same: print('new light:', q['body'], np.round([q['M'][0][3], q['M'][1][3]], 1).tolist(), 'difference', round(float(d), 3))
    np.savez(D + f, **b); print('people and decorations', len(L), 'with old light', n)


if __name__ == '__main__':
    t = time.time(); mode = sys.argv[1]
    dict(heights=heights, find=find, relight=relight, keep=keep)[mode](*map(os.path.abspath, sys.argv[2:3])); print(mode, 'done', round(time.time() - t, 1), 's')
