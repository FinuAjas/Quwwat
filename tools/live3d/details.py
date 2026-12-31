"""The detailed play area and wedding stage (details_play.py, details_stage.py) in the scene, and the light on them.

    place()                  called by world2.py: takes the plain equipment, the old carpet and the old lamps out of the scene, puts the new things in
    details.py light [spp]   world2.blend -> raw/details.json/.bin: both places in three finenesses (2 = close up, 1 = phones, 0 = from afar),
                             every point with its light: from the sky and thrown back by the surroundings, and its share of the sun"""
from live_paths import *
import json, time
import shapes, probes
from shapes import *
import details_play, details_stage

PLACES = {'play': (details_play, Matrix.Translation((-75., 31.8, 7.5))), 'stage': (details_stage, Matrix.Translation((-32.01, -10.71, 4.8)) @ Matrix.Rotation(math.radians(45), 4, 'Z'))}
MOVES = {'swing0': 'Play_Swing_0', 'swing1': 'Play_Swing_1', 'round': 'Play_Roundabout'}     # nodes of the live model (src/model/play.js)


def pieces(place, level):
    """{name: arrays} of a place in its own frame; what the camera may pass through is kept apart."""
    shapes.level(level); out = {}
    for k, parts in PLACES[place][0].build().items():
        if k != 'still': out[k] = arrays(parts); continue
        for n, q in (('still', [p for p in parts if not p.slender]), ('slender', [p for p in parts if p.slender])): out[n] = arrays(q)
    shapes.level(2); return out


def place():
    old = [o for o in bpy.data.objects if (o.name.startswith('Play_') and not o.name.startswith(('Play_Surface', 'Play_Rim'))) or o.name.split('.')[0] in ('rug', 'petal', 'lamp') or o.name.startswith('Detail_')]
    print('taken out', sorted({o.name.split('.')[0] for o in old}), len(old)); [bpy.data.objects.remove(o) for o in old]; c = col('details')
    sheet_ = LIVE + 'out/details-print.png'; m = bpy.data.materials.get('detail_print')
    for p, (mod, M) in PLACES.items():
        for k, D in pieces(p, 2).items():
            for g in (False, True):
                f = D['ground'][D['F'][:, 0]] == g
                if not f.any(): continue
                u, inv = np.unique(D['F'][f], return_inverse=True); E = {a: b[u] for a, b in D.items() if a != 'F'}; E['F'] = inv.reshape(-1, 3); o = to_object(E, f"{MOVES.get(k, 'Detail_' + ('ground_' if g else '') + p + '_' + k)}", c, M)
                l = np.empty(len(o.data.loops), 'i4'); o.data.loops.foreach_get('vertex_index', l); o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', E['uv'][l].astype('f4').ravel())
    m = bpy.data.materials['detail_print']; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(sheet_); i.image.pack(); t.links.new(i.outputs[0], b.inputs['Base Color'])


def lights(spp):
    t0 = time.time(); bpy.ops.wm.open_mainfile(filepath=LIVE + 'world2.blend'); sun = next(o for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'SUN'); S = np.array(sun.matrix_world)[:3, 2]; S /= np.linalg.norm(S); print('opened', round(time.time() - t0, 1), 'sun', S.round(3), flush=True)
    A = {}
    for p, (mod, M) in PLACES.items():
        R = np.array(M)
        for lv in (2, 1, 0):
            for k, D in pieces(p, lv).items():
                th = D['cloth']; f = th[D['F'][:, 0]]; n = len(D['V']); D['side'] = np.ones(n)   # cloth gets a second side, so each has its own light
                if f.any(): u, inv = np.unique(D['F'][f], return_inverse=True); E = {a: b[u] for a, b in D.items() if a != 'F'}; E['N'] = -E['N']; E['side'] = -E['side']; D = {a: np.concatenate([D[a], E[a]]) for a in E} | {'F': np.concatenate([D['F'], inv.reshape(-1, 3)[:, ::-1] + n])}
                D['V'] = D['V'] @ R[:3, :3].T + R[:3, 3]; D['N'] = D['N'] @ R[:3, :3].T; A[p, lv, k] = divide(D, (1.2, .8, .6)[lv])
    moving = [o for o in bpy.data.objects if o.get('zone') in ('swing0', 'swing1', 'riders') or o.name.startswith(('Play_Swing_0', 'Play_Swing_1'))]
    def still(on):   # what moves throws no fixed shadow on what stands still
        for o in moving: o.visible_shadow = o.visible_diffuse = not on
    def spots(D):
        """Where the light of every point is measured: just above it, a little towards the middle of its faces."""
        F = D['F']; c = D['V'][F].mean(1); m = np.zeros_like(D['V']); n = np.bincount(F.ravel(), minlength=len(m)); [np.add.at(m, F[:, i], c) for i in range(3)]; d = m / np.maximum(n, 1)[:, None] - D['V']; l = np.linalg.norm(d, axis=1); return D['V'] + d * (np.minimum(.35, .010 / np.maximum(l, 1e-6)))[:, None] + D['N'] * .0035
    def ask(which, kinds, spp, todo=None):
        """Light of all points of these pieces (or only the ones in todo), measured in one go."""
        P, N = [], []
        for q in which:
            D = A[q]; s = spots(D); i = slice(None) if todo is None else todo[q]; P.append(s[i]); N.append((np.broadcast_to(S, s.shape) if kinds == ('sun',) else D['N'])[i])
        if not sum(map(len, P)): return {q: {k: np.zeros((0, 3)) for k in kinds} for q in which}
        P.append(np.array([[-50., 10., 300.]])); N.append(S[None]); r = probes.light(np.concatenate(P), np.concatenate(N), kinds, spp, off=.0015, size=.002); at = np.cumsum([0] + [len(x) for x in P]); ask.full = r[kinds[-1]][-1]; return {q: {k: r[k][a:b] for k in kinds} for q, a, b in zip(which, at, at[1:])}
    for fixed in (True, False):
        which = [q for q in A if (q[2] in ('still', 'slender')) == fixed]; still(fixed); new = {q: np.ones(len(A[q]['V']), bool) for q in which}
        for q in which: A[q]['sun'] = np.zeros(len(A[q]['V']))
        for step in range(6):
            r = ask(which, ('sun',), 12 if step < 5 else 16, new); full = ask.full.mean()
            for q in which: A[q]['sun'][new[q]] = np.clip(r[q]['sun'].mean(1) / full, 0, 1)
            if step == 5: break
            grown = 0
            for q in which:   # halve the edges along which sun turns to shade
                D = A[q]; short = ((.30, .10, .045), (.30, .10, .045), (.40, .12, .05))[0][0] if q[1] == 0 else (.12 if q[1] == 1 else .045); n = len(D['V']); g = D['ground']
                if q[1] == 0: new[q] = np.zeros(n, bool); continue
                E = divide(D, short, lambda a, b, l: (np.abs(a['sun'][..., 0] - b['sun'][..., 0]) > .34) & (a['ground'][..., 0] < .5)); old = {tuple(x) for x in np.round(np.c_[D['V'], D['N']] * 5e3).astype('i8').tolist()}; new[q] = np.array([tuple(x) not in old for x in np.round(np.c_[E['V'], E['N']] * 5e3).astype('i8').tolist()]); A[q] = E; grown += len(E['V']) - n
            print('step', step, 'new points', grown, 'all', sum(len(A[q]['V']) for q in which), round(time.time() - t0), 's', flush=True)
        r = ask(which, ('sky', 'bounce'), spp)
        for q in which: A[q]['soft'] = r[q]['sky'] + r[q]['bounce']
    full = ask(which, ('sun',), 64); print('full sun', ask.full.round(3))
    J = dict(sun=[float(x) for x in ask.full], parts=[]); B = open(LIVE + 'raw/details.bin', 'wb'); at = 0
    def put(a): nonlocal at; a = np.ascontiguousarray(a); r = [at, a.size]; B.write(a.tobytes()); at += a.nbytes; return r
    for (p, lv, k), D in A.items():
        th = D['cloth']; soft = even(D['soft'], D['F'], D['N'], D['V'])
        if th.any():   # what falls on one side of a cloth shines through to the other
            from scipy.spatial import cKDTree; i = np.nonzero(th)[0]; a, b = i[D['side'][i] > 0], i[D['side'][i] < 0]; s0, u0 = soft.copy(), D['sun'].copy()
            for x, y in ((a, b), (b, a)): j = y[cKDTree(D['V'][y]).query(D['V'][x])[1]]; soft[x] = s0[x] * .72 + s0[j] * .28; D['sun'][x] = np.maximum(u0[x], u0[j])
        piv = np.array(PLACES[p][1])[:3, 3] if k in ('still', 'slender') else np.array(PLACES[p][1])[:3, 3] + details_play.PIVOT[k]; up = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], -1).astype('f4')
        J['parts'].append(dict(place=p, level=lv, name=k, origin=[float(piv[0]), float(piv[2]), float(-piv[1])], n=len(D['V']), pos=put(up(D['V'] - piv)), nor=put(up(D['N'])), col=put(np.clip(D['C'], 0, 1).astype('f4')), kind=put((D['K'] + 32 * D['ground'] + 64 * D['cloth']).astype('f4')), soft=put(soft.astype('f4')), sun=put(D['sun'].astype('f4')), uv=put(np.clip(D['uv'], 0, 1).astype('f4')), idx=put(D['F'].astype('u4')))); print(p, lv, k, 'points', len(D['V']), 'triangles', len(D['F']), 'light', soft.mean(0).round(3), 'sun', D['sun'].mean().round(3))
    f = details_stage.flowers(); M = np.array(PLACES['stage'][1]); names = list(details_stage.BLOSSOM); R = np.random.default_rng(5); v = f[:, :3] @ M[:3, :3].T + M[:3, 3]; X6 = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float); r = probes.light(np.repeat(v, 6, 0), np.tile(X6, (len(v), 1)), ('sky', 'bounce', 'sun'), spp, off=np.repeat(f[:, 3] * 1.2, 6), size=.002); c = np.array([details_stage.BLOSSOM[names[int(i)]][int(R.random() < .3)] for i in f[:, 4]]) * R.uniform(.85, 1.15, (len(f), 1))
    np.savez(LIVE + 'raw/details_flowers.npz', at=v, size=f[:, 3], colour=c, light=sum(r.values()).reshape(-1, 6, 3)); json.dump(J, open(LIVE + 'raw/details.json', 'w')); print('done', round(time.time() - t0), 's', at // 2 ** 20, 'MB')


def even(x, F, N, V, rounds=4):
    """Takes the grain out of the soft light: neighbours that face the same way share it."""
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]; e = np.r_[e, e[:, ::-1]]; w = np.maximum((N[e[:, 0]] * N[e[:, 1]]).sum(1), 0) ** 3 / (1 + (np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1) / .12) ** 2) + 1e-4; n = len(x); W = np.bincount(e[:, 0], w, n) + .8; y = x.copy()
    for _ in range(rounds): y = (y * .8 + np.stack([np.bincount(e[:, 0], w * y[e[:, 1], k], n) for k in range(3)], 1)) / W[:, None]
    return y


if __name__ == '__main__': lights(int(sys.argv[2]) if len(sys.argv) > 2 else 96)
