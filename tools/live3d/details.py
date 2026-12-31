"""The detailed play area and wedding stage (details_play.py, details_stage.py) in the scene, and the light on them.

    details.py model         details_play.py and details_stage.py in three finenesses -> raw/details_model.pkl
    place()                  called by world2.py: takes the plain equipment, the old carpet and the old lamps out of the scene, puts the new things in
    details.py light [spp]   world2.blend -> raw/details.json/.bin: both places in three finenesses (2 = close up, 1 = phones, 0 = from afar),
                             every point with its light: from the sky and thrown back by the surroundings, and its share of the sun
    details.py ground [spp]  world2.blend -> raw/fine_<place>.npy: the light on the ground once more, finer
    details.py pictures      -> out/details-<place>-light*.webp and out/tex/prints*.webp"""
from live_paths import *
import json, time
import shapes, probes
from shapes import *
from mathutils.bvhtree import BVHTree
import details_play, details_stage

PLACES = {'play': (details_play, Matrix.Translation((-75., 31.8, 7.5))), 'stage': (details_stage, Matrix.Translation((-32.01, -10.71, 4.8)) @ Matrix.Rotation(math.radians(45), 4, 'Z'))}
MOVES = {'swing0': 'Play_Swing_0', 'swing1': 'Play_Swing_1', 'round': 'Play_Roundabout'}     # nodes of the live model (src/model/play.js)


def model():
    """raw/details_model.pkl: {(place, level): {name: arrays}} in each place's own frame; what the camera may pass through is kept apart. (Done in an empty scene: in the full one the letters take minutes.)"""
    import pickle; reset(); out = {}
    for p in PLACES:
        for lv in (0, 1, 2):
            shapes.level(lv); q = out[p, lv] = {}
            for k, parts in PLACES[p][0].build().items():
                for n, some in ((k, parts),) if k != 'still' else (('still', [x for x in parts if not x.slender]), ('slender', [x for x in parts if x.slender])): q[n] = arrays(some); print(p, lv, n, 'triangles', len(q[n]['F']), 'points', len(q[n]['V']))
    pickle.dump(out, open(LIVE + 'raw/details_model.pkl', 'wb'))


def pieces(place, level):
    import pickle
    if not hasattr(pieces, 'all'): pieces.all = pickle.load(open(LIVE + 'raw/details_model.pkl', 'rb'))
    return pieces.all[place, level]


def place():
    old = [o for o in bpy.data.objects if (o.name.startswith('Play_') and not o.name.startswith(('Play_Surface', 'Play_Rim'))) or o.name.split('.')[0] in ('rug', 'petal', 'lamp') or o.name.startswith('Detail_')]
    print('taken out', sorted({o.name.split('.')[0] for o in old}), len(old)); bpy.data.batch_remove(old); c = col('details')
    sheet_ = LIVE + 'out/details-print.png'; m = bpy.data.materials.get('detail_print')
    for p, (mod, M) in PLACES.items():
        for k, D in pieces(p, 2).items():
            for g in (0, 1, 2):   # what one stands on (1) apart from the rest; the hoops of the carousel (2) too, because they throw no fixed shadow
                f = np.where(D['ground'][D['F'][:, 0]] > 0, 1, 2 * (D['slender'][D['F'][:, 0]] > 0) * (k == 'round')) == g
                if not f.any(): continue
                u, inv = np.unique(D['F'][f], return_inverse=True); E = {a: b[u] for a, b in D.items() if a != 'F'}; E['F'] = inv.reshape(-1, 3); o = to_object(E, MOVES[k] + '_Steel' * (g == 2) if k in MOVES and g != 1 else 'Detail_' + 'ground_' * g + p + '_' + k, c, M)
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
    def solid(p):
        """The place with its floor and steps, to find out which points lie inside something."""
        V, F, n, mid = [], [], 0, np.array(PLACES[p][1])[:3, 3]
        for D in [A[p, 2, k] for k in pieces(p, 2)]: V.append(D['V']); F.append(D['F'] + n); n += len(D['V'])
        for o in bpy.data.objects:
            if o.type != 'MESH' or not o.name.startswith(('Amphi_', 'Play_Surface', 'Play_Rim', 'Terrain')): continue
            m = o.data; m.calc_loop_triangles(); v = np.empty(len(m.vertices) * 3, 'f4'); m.vertices.foreach_get('co', v); f = np.empty(len(m.loop_triangles) * 3, 'i4'); m.loop_triangles.foreach_get('vertices', f); W = np.array(o.matrix_world); v = v.reshape(-1, 3) @ W[:3, :3].T + W[:3, 3]; f = f.reshape(-1, 3); f = f[np.linalg.norm((v[f].mean(1) - mid)[:, :2], axis=1) < 16]; V.append(v); F.append(f + n); n += len(v)
        return BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(F).tolist(), all_triangles=True)
    around = {p: solid(p) for p in PLACES}
    def inside(tree, p, n):
        """Is the back of a surface the first thing one sees from there, straight ahead or above?"""
        for d in (Vector(n), Vector((0, 0, 1))):
            hit, normal, _, _ = tree.ray_cast(p, d, .15)
            if hit is not None and normal.dot(d) > 0: return True
        return False
    def spots(q):
        """Where the light of every point is measured: just above it, a little towards the middle of its faces. Further along where that
        would be inside something, like the end of a bar in its joint or the foot of a post in the floor."""
        D = A[q]
        if 'at' in D: return D['at']
        F, V, N = D['F'], D['V'], D['N']; c = V[F].mean(1); m = np.zeros_like(V); n = np.bincount(F.ravel(), minlength=len(m)); [np.add.at(m, F[:, i], c) for i in range(3)]; d = m / np.maximum(n, 1)[:, None] - V; d -= (d * N).sum(1)[:, None] * N; l = np.maximum(np.linalg.norm(d, axis=1), 1e-6)
        at = np.zeros_like(V); todo = np.arange(len(V)); first = None
        for share, far in ((.35, .010), (.35, .03), (.4, .06), (.45, .12), (.5, .25)):
            x = V[todo] + d[todo] * np.minimum(share, far / l[todo])[:, None] + N[todo] * .0035; bad = np.array([inside(around[q[0]], a, b) for a, b in zip(x.tolist(), N[todo].tolist())], bool)
            if first is None: at[:] = x; first = int(bad.sum())
            at[todo[~bad]] = x[~bad]; todo = todo[bad]
            if not len(todo): break
        print('  hidden points', *q, first, 'left', len(todo), 'of', len(V), flush=True); D['at'] = at; return at
    def ask(which, kinds, spp, todo=None):
        """Light of all points of these pieces (or only the ones in todo), measured in one go."""
        P, N = [], []
        for q in which:
            D = A[q]; s = spots(q); i = slice(None) if todo is None else todo[q]; P.append(s[i]); N.append((np.broadcast_to(S, s.shape) if kinds == ('sun',) else D['N'])[i])
        P.append(np.array([[-50., 10., 300.]])); N.append(S[None]); r = probes.light(np.concatenate(P), np.concatenate(N), kinds, spp, off=.0015, size=.002); at = np.cumsum([0] + [len(x) for x in P]); ask.full = r[kinds[-1]][-1]; return {q: {k: r[k][a:b] for k in kinds} for q, a, b in zip(which, at, at[1:])}
    for fixed in (True, False):
        which = [q for q in A if (q[2] in ('still', 'slender')) == fixed]; still(fixed); new = {q: np.ones(len(A[q]['V']), bool) for q in which}
        for q in which: A[q]['sun'] = np.zeros(len(A[q]['V'])) if fixed else np.ones(len(A[q]['V']))   # what moves gets its sun from the live shadow map
        for step in range(6 if fixed else 0):
            r = ask(which, ('sun',), 12 if step < 5 else 16, new); full = ask.full.mean()
            for q in which: A[q]['sun'][new[q]] = np.clip(r[q]['sun'].mean(1) / full, 0, 1)
            if step == 5: break
            grown = 0
            for q in which:   # halve the edges along which sun turns to shade
                D = A[q]; short = ((.30, .10, .045), (.30, .10, .045), (.40, .12, .05))[0][0] if q[1] == 0 else (.12 if q[1] == 1 else .045); n = len(D['V']); g = D['ground']
                if q[1] == 0: new[q] = np.zeros(n, bool); continue
                E = divide({k: x for k, x in D.items() if k != 'at'}, short, lambda a, b, l: (np.abs(a['sun'][..., 0] - b['sun'][..., 0]) > .34) & (a['ground'][..., 0] < .5)); old = {tuple(x) for x in np.round(np.c_[D['V'], D['N']] * 5e3).astype('i8').tolist()}; new[q] = np.array([tuple(x) not in old for x in np.round(np.c_[E['V'], E['N']] * 5e3).astype('i8').tolist()]); A[q] = E; grown += len(E['V']) - n
            print('step', step, 'new points', grown, 'all', sum(len(A[q]['V']) for q in which), round(time.time() - t0), 's', flush=True)
        for q in which: A[q]['soft'] = 0
        turns = 1 if fixed else 4; ride = [] if fixed else [(o, o.matrix_world.copy()) for o in bpy.data.objects if o.get('zone') == 'riders' or o.name.startswith('Play_Roundabout')]; hub = PLACES['play'][1] @ Matrix.Translation(details_play.PIVOT['round'])
        for t in range(turns):   # the carousel gets the average of four positions
            T = hub @ Matrix.Rotation(t * math.pi / 2, 4, 'Z') @ hub.inverted(); R = np.array(T)
            for o, m in ride: o.matrix_world = T @ m
            here = {q: (A[q]['V'], A[q]['N'], spots(q)) for q in which if q[2] == 'round'}
            for q in here: A[q]['V'] = A[q]['V'] @ R[:3, :3].T + R[:3, 3]; A[q]['N'] = A[q]['N'] @ R[:3, :3].T; A[q]['at'] = A[q]['at'] @ R[:3, :3].T + R[:3, 3]
            r = ask(which, ('sky', 'bounce'), max(16, spp // turns))
            for q in here: A[q]['V'], A[q]['N'], A[q]['at'] = here[q]
            for q in which: A[q]['soft'] = A[q]['soft'] + (r[q]['sky'] + r[q]['bounce']) / turns
        for o, m in ride: o.matrix_world = m
        print('soft light', round(time.time() - t0), 's', flush=True)
    ask([], ('sun',), 64); print('full sun', ask.full.round(3))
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
    L = sum(r.values()).reshape(-1, 6, 3); L = c[:, None] * (.68 * L + .32 * L[:, [1, 0, 3, 2, 5, 4]])   # light comes through the petals, as in people_pack.py
    J['blossoms'] = dict(at=put(v.astype('f4')), size=put(f[:, 3].astype('f4')), light=put(L.reshape(-1, 18).astype('f4')), kind=[int(i) for i in f[:, 4]]); json.dump(J, open(LIVE + 'raw/details.json', 'w')); print('done', round(time.time() - t0), 's', at // 2 ** 20, 'MB')


FINE = {'play': (-83., 23.8, -67., 39.8), 'stage': (-42.9, -18.5, -24.2, .2)}   # west, south, east, north in metres, as in src/hero/config.js (ground.fine)


def ground(spp, W=1024):
    """raw/fine_<place>.npy: the light on the ground (ground_light.py) once more, with sharp shadows for views from close by"""
    from ground_light import white, MOVING, isground, ortho; import OpenEXR, gate_apply
    t0 = time.time(); bpy.ops.wm.open_mainfile(filepath=LIVE + 'world2.blend'); gate_apply.apply(); white()
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        o.visible_camera = isground(o)
        if o.get('zone') in ('swing0', 'swing1', 'riders') or o.name.startswith(MOVING): o.visible_shadow = o.visible_diffuse = False
    for p, rect in FINE.items():
        ortho(*rect); sc = cycles(W, W, spp, 0, denoise=True, bounces=(5, 4, 1, 2, 12), clamp=6); c = sc.cycles; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; c.denoising_prefilter = 'FAST'; c.use_auto_tile = False; c.filter_width = 1.; sc.render.film_transparent = False; sc.render.use_persistent_data = True
        f = sc.render.image_settings; f.media_type = 'IMAGE'; f.file_format = 'OPEN_EXR'; f.color_depth = '16'; f.exr_codec = 'ZIP'; q = f'/dev/shm/fine_{p}.exr'; sc.render.filepath = q; bpy.ops.render.render(write_still=True); ch = OpenEXR.File(q).channels(); L = np.asarray((ch['RGBA'] if 'RGBA' in ch else ch['RGB']).pixels, 'f4')[..., :3]; os.remove(q); np.save(LIVE + f'raw/fine_{p}.npy', L.astype('f2')); print(p, L.shape, 'mean', L.mean((0, 1)).round(3), 'max', L.max().round(2), round(time.time() - t0), 's', flush=True)


def pictures():
    """What export_details.mjs does not write: the light pictures, the sheet of prints"""
    from PIL import Image; from scipy.ndimage import median_filter; M = 6.; O = LIVE + 'out/'
    for p in FINE:
        L = np.load(LIVE + f'raw/fine_{p}.npy').astype('f4'); m = median_filter(L, size=(3, 3, 1)); L = np.where(L > m * 2.5 + .05, m, L)
        for n, k, q in ((f'details-{p}-light', 1, 86), (f'details-{p}-light-small', 2, 80)):
            l = L.reshape(L.shape[0] // k, k, L.shape[1] // k, k, 3).mean((1, 3)); x = np.cbrt(np.clip(l / np.maximum(l.max(-1, keepdims=True), M), 0, 1)) * 255; r = np.random.default_rng(1).random(x.shape[:2])[..., None] - .5   # the same code as pack_light.py
            Image.fromarray(np.clip(np.round(x + r), 0, 255).astype('u1')).save(f'{O}{n}.webp', quality=q, method=6, use_sharp_yuv=True); print(n, l.shape[:2], os.path.getsize(f'{O}{n}.webp') // 1024, 'KB')
    im = Image.open(O + 'details-print.png').convert('RGB')
    for n, w, q in (('prints', 2048, 82), ('prints-small', 1024, 74), ('prints-far', 512, 70)): im.resize((w, w // 2), Image.LANCZOS).save(f'{O}tex/{n}.webp', quality=q, method=6, use_sharp_yuv=True); print(n, os.path.getsize(f'{O}tex/{n}.webp') // 1024, 'KB')


def even(x, F, N, V, rounds=4):
    """Takes the grain out of the soft light: neighbours that face the same way share it."""
    e = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]; e = np.r_[e, e[:, ::-1]]; w = np.maximum((N[e[:, 0]] * N[e[:, 1]]).sum(1), 0) ** 3 / (1 + (np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1) / .12) ** 2) + 1e-4; n = len(x); W = np.bincount(e[:, 0], w, n) + .8; y = x.copy()
    for _ in range(rounds): y = (y * .8 + np.stack([np.bincount(e[:, 0], w * y[e[:, 1], k], n) for k in range(3)], 1)) / W[:, None]
    return y


if __name__ == '__main__': dict(model=model, light=lambda: lights(int(sys.argv[2]) if len(sys.argv) > 2 else 96), ground=lambda: ground(int(sys.argv[2]) if len(sys.argv) > 2 else 64), pictures=pictures)[sys.argv[1]]()
