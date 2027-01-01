"""Good Hope Flats as a photoreal scene: the approved building and site, with real planting, cars, people and birds.

Blender axes: x along the front from the left corner, y into the plot (the front face is y = 0, the road is at
negative y), z up, all in metres.
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'lib')]
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
import arch
import gh_mats
from bl import S, box_uv, col, instances, mesh, mesh_data, obj, reset
from kit import Kit, apart
from world import World, leaf_litter, lib

GH = os.path.join(S, 'gh')
EXPORT = os.path.join(GH, 'export')
FG, STOREY, WIDTH, DEPTH = .6, 3.05, 29.0, 15.9
JS_UV = {'wood', 'batten', 'blueglass'}
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]])  # y-up to z-up

# plant in the approved model -> (plants from the libraries, size factor)
PLANTS = dict(
    mango1=(['mangoA', 'mangoB'], 1.02), mango2=(['mangoC', 'jackA'], .98), tree3=(['jackA', 'mangoB'], .72), tree4=(['jackB', 'teakA'], .97),
    gulmohar=(['gulmohar'], 1.0), raintree=(['rainA', 'rainB'], .98), coco1=(['cocoA'], 1.03), coco2=(['cocoB'], 1.09), coco3=(['cocoC'], .90), coco4=(['cocoB', 'cocoA'], 1.03),
    royal=(['royal', 'royalB'], 1.22), areca1=(['arecabig'], 1.35), areca2=(['arecapot'], 1.08), ixora=(['ixora'], .95), bougain=(['bougA'], .92), hibiscus=(['hibiscus'], .90),
    croton=(['crotonS'], .88), green1=(['green'], .92), green2=(['green', 'shrubA'], .95), duranta=(['duranta'], .78), hedge=(['boxhedge'], .92), fountain=(['fountain'], 1.25),
    lily=(['lily'], .85), dracaena=(['dracaena'], .88), ficus=(['fiddle'], .92), banana1=(['bananaA'], 1.05), banana2=(['bananaA'], .86),
    tuft1=(['wildB'], 1.0), tuft2=(['wildC'], 1.1), tuft3=(['wildA'], 1.1))
# In the approved model four palms stand on the paved drive, one of them in the side of a parked car: (x, y) there -> here, on the lawn beside it
MOVED = {(-11.2, -3.6): (-10.6, -.7), (-5.6, -4.2): (-6.4, -.6), (35.0, -4.6): (35.45, -7.35), (32.2, 1.5): (37.9, 1.2)}


def F(n):
    """height of a floor; 0 = ground floor, 5 = roof"""
    return FG + STOREY * n


def _normals(u):
    a, b = (u & 0xffff) / 65535 * 2 - 1, (u >> 16) / 65535 * 2 - 1
    y = 1 - np.abs(a) - np.abs(b)
    low = y < 0
    a, b = np.where(low, (1 - np.abs(b)) * np.sign(a + 1e-12), a), np.where(low, (1 - np.abs(a)) * np.sign(b + 1e-12), b)
    n = np.stack([a, -b, y], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def read(name, info):
    n = info['meshes'][name]
    p = np.fromfile(f'{EXPORT}/{name}.pos', 'f4').reshape(n, 3, 3) @ C.T
    a = np.fromfile(f'{EXPORT}/{name}.att', 'u4').reshape(n, 8)
    half = np.ascontiguousarray(a[:, 3:6]).view('f2').reshape(n, 3, 2).astype('f4')
    N = _normals(a[:, :3])
    # mirrored parts come with their corners in the wrong order: turn those faces the way their normals look
    wrong = np.einsum('ij,ij->i', np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), N.mean(1)) < 0
    for q in (p, N, half):
        q[wrong] = q[wrong][:, ::-1]
    p -= apart(p)[:, None]
    return dict(P=p, N=N, uv=half, rnd=(a[:, 6] >> 24) / 255., mat=a[:, 7], turned=int(wrong.sum()))


def slits(P, wide=.0045):
    """the open joints between shutters and frames: for each one the two corners of a strip that closes it halfway"""
    g = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    n = g / np.maximum(np.linalg.norm(g, axis=1), 1e-12)[:, None]
    lo, hi = P.min(1), P.max(1)
    out = set()
    for ax in range(3):
        k = np.abs(n[:, ax]) > .99
        box = np.unique(np.round(np.concatenate([lo, hi, np.sign(n[:, ax:ax + 1])], 1)[k], 4), axis=0)  # one line for both halves of a face
        box = box[np.sort(box[:, 3:6] - box[:, :3], axis=1)[:, 2] > .2]
        a, b = box[box[:, 6] > 0], box[box[:, 6] < 0]
        b = b[np.argsort(b[:, ax])]
        first, last = np.searchsorted(b[:, ax], a[:, ax] + 2e-4), np.searchsorted(b[:, ax], a[:, ax] + wide)
        for q, i, j in zip(a, first, last):
            for r in b[i:j]:
                l_, h_ = np.maximum(q[:3], r[:3]), np.minimum(q[3:6], r[3:6])
                l_[ax], h_[ax] = q[ax], r[ax]
                size = h_ - l_
                size[ax] = 1
                thin = int(np.argmin(size))
                if size[thin] < -.005 or size[3 - ax - thin] < .2:
                    continue
                if size[thin] < .008:  # sliding doors in two tracks: the strip lies between them
                    l_[thin], h_[thin], side = h_[thin] - .001, l_[thin] + .001, .012
                else:
                    mid = (l_[thin] + h_[thin]) / 2
                    l_[thin], h_[thin], side = mid - .003, mid + .003, .002
                l_[3 - ax - thin] -= .006  # past the rounded ends
                h_[3 - ax - thin] += .006
                l_[ax], h_[ax] = l_[ax] - side, h_[ax] + side
                out.add(tuple(np.round([*l_, *h_], 4).tolist()))
    return sorted(out)


def clip(P, extra, z):
    """cut triangles at a height and keep what is below; extra arrays are per corner"""
    keep = P[..., 2].max(1) <= z
    cross = ~keep & (P[..., 2].min(1) < z - 1e-5)
    out = [[P[keep]]] + [[e[keep]] for e in extra]
    src = [P[cross]] + [e[cross] for e in extra]
    tri = [[] for _ in src]
    for i in range(len(src[0])):
        h = src[0][i, :, 2]
        poly = [[] for _ in src]
        for a in range(3):
            b = (a + 1) % 3
            if h[a] <= z:
                for q, s in zip(poly, src):
                    q.append(s[i, a])
            if (h[a] <= z) != (h[b] <= z):
                t = (z - h[a]) / (h[b] - h[a])
                for q, s in zip(poly, src):
                    q.append(s[i, a] + (s[i, b] - s[i, a]) * t)
        for j in range(1, len(poly[0]) - 1):
            for t_, q in zip(tri, poly):
                t_.append([q[0], q[j], q[j + 1]])
    for o, t_ in zip(out, tri):
        if t_:
            o.append(np.array(t_))
    return [np.concatenate(o) for o in out]


class GoodHope(World):
    def __init__(s, shot):
        s.t = time.time()
        reset()
        s.shot, s.rng, s.O = shot, np.random.default_rng(shot.get('seed', 1)), {}
        s.cam, s.tgt = np.array(shot['pos'], float), np.array(shot['target'], float)
        s.c, s.sun, s.dir = col('site'), s.sunvec(), shot['dir']
        os.makedirs(s.dir, exist_ok=True)
        s.info = json.load(open(f'{EXPORT}/info.json'))
        s.names = s.info['materials']
        s.M = gh_mats.outside(GH, shot.get('wet', 0.), shot.get('view', 1.))
        s.solid = []  # (name, vertices, faces) used to find out what is underfoot
        s.nature()

    # -------------------------------------------------------- the approved model
    def _parts(s, name, d, cut=None, skip=()):
        for i in np.unique(d['mat']):
            mat = s.names[i]
            if mat in skip:
                continue
            k = d['mat'] == i
            P, N, uv, rnd = d['P'][k], d['N'][k], d['uv'][k], np.repeat(d['rnd'][k][:, None], 3, 1)
            if cut is not None:
                P, N, uv, rnd = clip(P, [N, uv, rnd[..., None]], cut)
                rnd = rnd.reshape(-1, 3)
                if not len(P):
                    continue
            V = P.reshape(-1, 3)
            faces = np.arange(len(V)).reshape(-1, 3)
            me = mesh_data(f'{name}_{mat}', V, faces, uv=box_uv(V, faces), attrs={'r': rnd.ravel()}, mats=[s.M[mat]], N=N.reshape(-1, 3))
            if mat in JS_UV:
                me.uv_layers.new(name='JS').data.foreach_set('uv', uv.ravel().astype('f4'))
            obj(me, None, None, s.c)
            s.solid.append((f'{name}_{mat}', V, faces))

    def building(s, cut=None):
        """cut: height above which everything is taken away"""
        d = read('building', s.info)
        s.log('faces turned round', d.pop('turned'))
        x, y, z = (d['P'][..., i] for i in range(3))
        ochre = d['mat'] == s.names.index('ochre')
        side = ochre & (np.abs(x - x[:, :1]).max(1) < 1e-3) & ((np.abs(x[:, 0] - 12.02) < .01) | (np.abs(x[:, 0] - 16.39) < .01)) & (np.ptp(y, axis=1) > 4)
        s.log('tower side walls replaced', int(side.sum()))
        # the dark sheet right behind the blue glass: without it the stairs get daylight
        sheet = (d['mat'] == s.names.index('black')) & (np.abs(x - 14.2) < 2.1).all(1) & (z > 3.8).all(1) & ((np.abs(y - 1.2) < .05).all(1) | (np.abs(y - DEPTH + 1.2) < .05).all(1))
        s.log('sheet behind the glass', int(sheet.sum()))
        d = {k: v[~(side | sheet)] for k, v in d.items()}
        s._parts('building', d, cut)
        # the tower walls stop where the flats begin, so they do not run through the rooms
        k, top = Kit(3), 19.667
        for x0, x1 in ((12.02, 12.17), (16.24, 16.39)):
            for y0, y1, z0 in ((1.203, 2.65, 0), (2.65, DEPTH - 2.65, 15.6), (DEPTH - 2.65, DEPTH - 1.203, 0)):
                if cut is None or z0 < cut:
                    ways = [(DEPTH - 2.5, DEPTH - 1.5, F(n), F(n) + 2.15) for n in range(5) if cut is None or F(n) + 2.2 < cut] if x0 > 16 and y0 > 9 else []
                    k.wall('y', y0, y1, x0, x1, z0, min(top, cut or top), 'ochre', ways)  # with the way to the back stairs
        # upper floors run up to the glass, with a handrail in front of it
        for n in range(1, 5):
            if cut is None or F(n) + 1 < cut:
                k.box(12.17, 1.22, F(n) - .15, 16.24, 1.62, F(n), 'path')
                for h_ in (.35, .65, .98):
                    k.tube([(12.17, 1.30, F(n) + h_), (16.24, 1.30, F(n) + h_)], .02 if h_ > .9 else .009, 'steel')
        # real shutters overlap where they meet: no daylight through the joints
        for x0, y0, z0, x1, y1, z1 in slits(d['P'][d['mat'] == s.names.index('frame')]):
            if cut is None or z0 < cut - .05:
                k.box(x0, y0, z0, x1, y1, min(z1, cut or z1), 'frame', 0)
        # the wall at the back of the two recesses where the pipes run
        for x0, x1 in ((3.1, 3.38), (25.44, 25.9)):
            k.wall('y', 7.2, 8.7, x0, x1, 0, min(15.6, cut or 15.6), 'white')
        obj(k.mesh('building_fix', s.M), None, None, s.c)
        s.log('building')

    def ground(s):
        s._parts('ground', read('ground', s.info), skip=('concrete',) if s.shot.get('nohouse') else ())
        # broken white line along the middle of the road
        n = np.arange(-12, 20)
        k = Kit(4)
        for i in n:
            k.slab(i * 6. + .4, -13.86, i * 6. + 3.4, -13.74, .001, .004, 'line')
        k.slab(-200, -10.62, 300, -10.54, .001, .004, 'line')
        k.slab(-200, -17.02, 300, -16.94, .001, .004, 'line')
        obj(k.mesh('road_lines', {'line': arch.m_asphalt('gh_line', 0, line=True)}), None, None, s.c)
        s.log('ground')

    def index(s):
        V, faces, n, tag = [], [], 0, []
        s.tn = []
        for name, v, f in s.solid:
            V.append(v)
            faces.append(f + n)
            tag.append(np.full(len(f), len(s.tn)))
            s.tn.append(name)
            n += len(v)
        s.tag = np.concatenate(tag)
        s.bv = BVHTree.FromPolygons(np.concatenate(V).tolist(), np.concatenate(faces).tolist())

    # -------------------------------------------------------- planting
    def plants(s, cut=None, only=None):
        s.F = lib(S + '/flora.blend')
        s.F.update(lib(S + '/garden.blend'))
        for i in (1, 2, 3):
            d = read(f'pot{i}', s.info)
            V = d['P'].reshape(-1, 3)
            f = np.arange(len(V)).reshape(-1, 3)
            s.F[f'pot{i}'] = mesh_data(f'pot{i}', V, f, uv=box_uv(V, f), mats=[s.M[s.names[d['mat'][0]]]], N=d['N'].reshape(-1, 3))
        r, put, clear = np.random.default_rng(7), {}, s.shot.get('clear', [])
        s.trees = []
        dry = leaf_litter(np.random.default_rng(5))
        far = s.shot.get('far', 1e9)
        for it in s.info['instances']:
            what = it['what']
            if what == 'ground' or (only and what not in only):
                continue
            m = np.array(it['M']).reshape(3, 4)
            A, p = C @ m[:, :3] @ C.T, C @ m[:, 3]
            if what == 'royal':
                p[:2] = next((new for old, new in MOVED.items() if np.hypot(p[0] - old[0], p[1] - old[1]) < .1), p[:2])
            dist = np.hypot(*(p[:2] - s.cam[:2]))
            if (cut is not None and p[2] > cut - .3) or dist > far or any((p[0] - x) ** 2 + (p[1] - y) ** 2 < q * q for x, y, q in clear):
                continue
            if dist < s.shot.get('camclear', 2.5) and not what.startswith(('lawn', 'litter')):
                continue

            def add(name, q, B, k):
                M = np.eye(4)
                M[:3, :3], M[:3, 3] = B * k, q
                put.setdefault(name, []).append(M)

            def spin():
                a = r.random() * 6.283
                return np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1.]])

            if what.startswith('lawn'):  # one square metre: four library patches
                for dx in (-.25, .25):
                    for dy in (-.25, .25):
                        add(('lawnA', 'lawnB')[r.integers(2)], p + A @ [dx, dy, 0], spin(), r.uniform(1.0, 1.35) * min(1, np.linalg.norm(A[:, 0]) + .15))
                if r.random() < .10 and p[1] < -17:
                    add('wildC', p, spin(), r.uniform(.5, .9))
            elif what.startswith('wild'):
                w = np.linalg.norm(A[:, 0])
                pick, k = dict(wild1=(['wildC', 'wildB', 'lawnB'], .75), wild2=(['wildB', 'wildA', 'wildC'], .72), wild3=(['wildC', 'lawnA', 'lawnB'], .8))[what]
                for _ in range(5 if dist < 45 else 3 if dist < 80 else 2):
                    q = p + A @ [r.uniform(-.5, .5), r.uniform(-.5, .5), 0]
                    n = pick[r.integers(len(pick))]
                    add(n, q, spin(), k * r.uniform(.7, 1.25) * (1.7 if n[0] == 'l' else min(w, 1.7)))
            elif what == 'litter':
                for _ in range(11):
                    q = p + A @ [r.uniform(-1, 1), r.uniform(-1, 1), 0]
                    add(f'dry{r.integers(4)}', q + [0, 0, .006], spin(), r.uniform(.4, .9))
            elif what.startswith('pot'):
                add(what, p, A, 1)
            else:
                names, k = PLANTS[what]
                if what.startswith(('mango', 'tree', 'rain', 'coco', 'gul')):
                    s.trees.append(p[:2])
                add(names[r.integers(len(names))], p - [0, 0, .02], A, k * r.uniform(.96, 1.05))
        for i, m in enumerate(dry):
            s.F[f'dry{i}'] = m
        c, n = col('plants'), 0
        for name, Ms in put.items():
            instances(name, s.F[name], np.array(Ms), c)
            n += len(Ms)
        s.log('plants', n)

    # -------------------------------------------------------- the rooms
    def furnish(s, floor, level, inside=None):
        """put a furnished floor (interior.Floor) at a storey; the same floor can be used on several storeys"""
        if not hasattr(s, 'furn'):
            s.furn = lib(S + '/furn.blend')
            s.furn.update(lib(S + '/garden.blend', ['arecabig', 'arecapot', 'snake', 'herbs', 'monstera', 'fiddle', 'dracaena']))
            s.I = inside or gh_mats.inside()
        if not hasattr(floor, 'mesh'):
            floor.mesh = floor.finish('floor', s.I)
        up = np.eye(4)
        up[2, 3] = F(level)
        c = col(f'floor{level}')
        fit = np.diag([.9999, .9999, 1, 1])  # a millimetre smaller, so that it never lies in one plane with the building
        fit[:3, 3] = WIDTH / 2 * 1e-4, DEPTH / 2 * 1e-4, F(level)
        obj(floor.mesh, f'floor{level}', fit, c)
        for name, m in floor.items:
            obj(s.furn[name], name, up @ m, c)
        s.log('floor', level, len(floor.items), 'pieces')

    def lamps(s, floor, level, box, spot=9., bulb=5.):
        """real light from the ceiling spots and hanging lamps that lie inside box = (x0, y0, x1, y1)"""
        for kind, p, size, colour, power in floor.lights:
            if not (box[0] < p[0] < box[2] and box[1] < p[1] < box[3]):
                continue
            l = bpy.data.lights.new(kind, 'SPOT' if kind == 'spot' else 'POINT')
            l.color, l.energy, l.shadow_soft_size = colour, power * (spot if kind == 'spot' else bulb), size
            if kind == 'spot':
                l.spot_size, l.spot_blend = np.radians(95), .9
            o = bpy.data.objects.new(kind, l)
            o.location = (p[0], p[1], p[2] + F(level))
            s.c.objects.link(o)

    def portal(s, axis, a0, a1, z0, z1, p, inward):
        """tells the renderer where daylight comes in"""
        l = bpy.data.lights.new('portal', 'AREA')
        l.shape, l.size, l.size_y, l.cycles.is_portal = 'RECTANGLE', a1 - a0, z1 - z0, True
        o = bpy.data.objects.new('portal', l)
        d = Vector((0, inward, 0)) if axis == 'x' else Vector((inward, 0, 0))
        o.matrix_world = Matrix.Translation(((a0 + a1) / 2, p, (z0 + z1) / 2) if axis == 'x' else (p, (a0 + a1) / 2, (z0 + z1) / 2)) @ d.to_track_quat('-Z', 'Z').to_matrix().to_4x4()
        s.c.objects.link(o)

    def horizon(s, near=50, far=700, gap=8.5):
        """trees between the approved garden and the skyline, with forested hills behind them"""
        r = np.random.default_rng(12)
        half = min(75, np.degrees(np.arctan(18 / s.shot['lens'])) + 7)
        d = s.tgt[:2] - s.cam[:2]
        mid = np.arctan2(d[1], d[0])
        rad, pts = near, []
        while rad < far:
            step = gap * (1 + rad / 500)
            n = int(2 * np.radians(half) * rad / step)
            a = mid + np.radians(half) * np.linspace(-1, 1, n) + r.normal(0, .35 * step / rad, n)
            q = rad + r.normal(0, .35 * step, n)
            pts.append(np.c_[s.cam[0] + q * np.cos(a), s.cam[1] + q * np.sin(a)])
            rad += step * .9
        P = np.concatenate(pts)
        x, y = P.T
        # keep the plot, the road, the houses behind and the open field across the road free
        ok = ~((x > -19) & (x < 42) & (y > -8) & (y < 27)) & ~((y > -23) & (y < -5)) & ~((y <= -23) & (y > -49) & (x > -44) & (x < 84))
        ok &= ~((np.abs(x - 107) < 40) & (y > 26) & (y < 60)) & (r.random(len(P)) < .92)
        palms = (y < -23) & (y > -75)  # a coconut grove behind the field
        old = np.array(s.trees)
        ok &= (np.linalg.norm(P[:, None] - old[None], axis=-1).min(1) > 5.5)
        P, palms = P[ok], palms[ok]
        kinds = ['mangoA', 'mangoB', 'mangoC', 'jackA', 'jackB', 'teakA', 'rainA', 'rainB', 'cocoA', 'cocoB', 'cocoC', 'arecaA', 'arecaB']
        w = np.array([3, 3, 3, 3, 3, 2, 3, 3, 7, 7, 6, 2, 2.])
        put = {}
        for p, i, grove in zip(P, r.choice(len(kinds), len(P), p=w / w.sum()), palms):
            if grove and r.random() < .72:
                i = 8 + r.integers(3)
            put.setdefault(kinds[i], []).append(s.mat(np.array([*p, -.1]), r.random() * 6.28, r.uniform(.85, 1.3), r))
        low = P[r.random(len(P)) < np.where(palms, .95, .55)]
        for p in low:
            put.setdefault(('shrubA', 'green', 'bananaA')[r.integers(3)], []).append(s.mat(np.array([*(p + r.normal(0, 3, 2)), -.05]), r.random() * 6.28, r.uniform(1.0, 1.9)))
        for name, Ms in put.items():
            instances(name, s.F[name], np.array(Ms), col('plants'))
        # hills: a fan of ground that rises behind the trees
        from scipy.ndimage import gaussian_filter
        na, nr = 420, 160
        ang = mid + np.radians(half + 10) * np.linspace(-1, 1, na)
        R = np.geomspace(650, 7500, nr)
        noise = np.zeros((na, nr))
        for k, amp in ((26, 1.), (11, .42), (5, .17), (2, .05)):
            g = gaussian_filter(r.normal(size=(na, nr)), (k, k * .55), mode='nearest')
            noise += amp * g / g.std()
        rise = np.interp(R, [650, 1200, 2600, 5200, 7500], [0, 10, 120, 330, 420])
        H = np.maximum(rise * np.clip(.62 + .27 * noise, .05, 1.6), 0) - 2
        crown = gaussian_filter(r.normal(size=(na, nr)), 1.0)
        H += crown / crown.std() * np.interp(R, [650, 1500], [1.5, 7])
        V = np.stack([s.cam[0] + R * np.cos(ang)[:, None], s.cam[1] + R * np.sin(ang)[:, None], H], -1)
        i, j = np.meshgrid(np.arange(na - 1), np.arange(nr - 1), indexing='ij')
        b = (i * nr + j).ravel()
        mesh('hills', V.reshape(-1, 3), np.stack([b, b + nr, b + nr + 1, b + 1], -1), gh_mats.forest('gh_forest'), s.c)
        s.log('horizon', sum(map(len, put.values())))

    # -------------------------------------------------------- life
    def life(s, cars=(), people=(), birds=()):
        if cars:
            World.cars(s)
            for kind, x, y, heading, paint in cars:
                a = np.radians(heading)
                h = s.hit(x, y, 1.2)
                s.car(kind, (x, y, h[0] if h else 0.), (np.cos(a), np.sin(a), 0), paint)
        for p in people:
            s.person(*p)
        if birds:
            s.birds(birds)
        s.log('life')
