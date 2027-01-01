"""Step 8: people who walk, talk and look round -> public/goodhope3d/people.bin, people.json (and people-near for close up).

Everybody is dressed once, in a quiet standing pose, with the clothes of the design pictures (tools/mockups/build_people.py),
then cleaned up (mockups/lib/tidy.py) and simplified in three steps (live3d/people_lod.mjs) like the people of Mountain Courtyard.
Every point keeps one colour. The browser moves the bodies with 24 bones; their positions through a step or a gesture are
worked out here from curves of how hips, knees and ankles turn when people walk.

    python people.py [names]
"""
import json
import subprocess
import sys

import bpy
import numpy as np
from common import *
from webfile import WebFile, oct8, to_three

MOCK = os.path.join(HERE, '..', 'mockups')
sys.path[:0] = [os.path.join(MOCK, 'lib'), MOCK]
SRC = open(os.path.join(MOCK, 'build_people.py')).read().split("if grp=='g1':")[0]
ARGV, sys.argv = sys.argv, ['build_people.py', 'none']
cast = {'__file__': os.path.join(MOCK, 'build_people.py'), '__name__': 'cast'}
exec(compile(SRC, 'build_people.py', 'exec'), cast)
sys.argv = ARGV
import human as H
import humanbl as B
import drape as D
import tidy
from bl import mesh_data

KEEP = ['root', 'spine05', 'spine03', 'spine01', 'neck01', 'head', 'clavicle.L', 'clavicle.R', 'upperarm01.L', 'upperarm01.R', 'upperarm02.L', 'upperarm02.R', 'lowerarm01.L', 'lowerarm01.R', 'lowerarm02.L', 'lowerarm02.R', 'wrist.L', 'wrist.R',
        'upperleg01.L', 'upperleg01.R', 'lowerleg01.L', 'lowerleg01.R', 'foot.L', 'foot.R']
SLOT = {n: i for i, n in enumerate(KEEP)}
F, Per, Pose = cast['F'], cast['Per'], H.Pose
STAND = dict(uaL=(.30, -1, .02), faL=(.16, -1, .20), uaR=(.30, -1, .02), faR=(.16, -1, .20), thL=(.07, -1, .02), shL=(.03, -1, -.03), thR=(.07, -1, .02), shR=(.03, -1, -.03))


def near_bone(i):
    """the kept bone a bone belongs to"""
    while H.BN[i] not in SLOT:
        i = H.PAR[i]
        if i < 0:
            return 0
    return SLOT[H.BN[i]]


TO = np.array([near_bone(i) for i in range(len(H.BN))])

# cloth is one layer thick here
D.solid = lambda V, F, t=0: (V, F)
Per.cloth = lambda s, v, f, m, uvs=1, uv=None: s.raw(v, [f], D.cyl_uv(v, uvs) if uv is None else uv, m)

def draped(make):
    """a robe, skirt or pair of trousers from drape.py, without the places where the cloth went through itself"""
    def robe(p, *a, **k):
        shell, v, f = make(p, *a, **k)
        v, was, left = D.untangle(v, f, shell)
        log('   cloth of', p.name, 'crossing itself at', was, '->', left)
        return shell, v, f
    return robe


D.robe = draped(D.robe)

# ---------------------------------------------------------------- the cast
DONE = []
Per.save = lambda s, hide=None: DONE.append((s, hide))
neutral = lambda out=1., **k: Pose(**{q: ((v[0] * out, *v[1:]) if q[:2] in ('ua', 'fa') else v) for q, v in STAND.items()}, **k)


GOLD = (.41, .27, .090)
BORDER = {}  # fabric -> (colour, width along the lower edge, width along the other open edges), metres


def no_collar(p):
    """under a headscarf the dress ends below the neck: a collar would show under the chin as soon as the head is bent"""
    V, Fs, *more = p.parts[-1]
    p.parts[-1] = (V, [f[V[f][..., 2].max(1) < D.joint(p, 'neck01')[2] - .02] for f in Fs], *more)


def no_feet(p, hidden):
    """under a floor-length skirt: the cloth does not know the feet, and the shoes of somebody who walks would come through it"""
    p.parts = [q for q in p.parts if not q[3].name.startswith('shoe')]
    return hidden | (H.zup(p.V)[:, 2] < .45)


def saree(name, seed, c, tone='wheat', hair='elvs_reverse_french_braid_bun', **b):
    p = Per(name, 'female', neutral(1.25), seed, tone, **b).head(hair)
    p.robe(.045, F('silk' + name, c, rough=.42, sheen=.1), flare=.045, sleeve=.42, neck=.0, ease=.010)
    p.pallu(F('pal' + name, tuple(x * .9 for x in c), rough=.40, sheen=.1))
    BORDER['silk' + name], BORDER['pal' + name] = (GOLD, .065, .014), (GOLD, .016, .016)
    p.save(no_feet(p, D.covered(p, arms=False)))


def abaya(name, seed, c, sc, tone='wheat', **b):
    p = Per(name, 'female', neutral(1.35), seed, tone, **b).head()
    p.robe(.045, F('ab' + name, c, rough=.72), flare=.07, sl_ease=.022, bell=.012, neck=.005)
    no_collar(p)
    p.hijab(F('hj' + name, sc, rough=.75))
    p.save(no_feet(p, D.covered(p, neck=True)))


def kurta(name, seed, c, c2, leg, sc=None, hair='long01', tone='wheat', hem=.42, **b):
    p = Per(name, 'female', neutral(1.4), seed, tone, **b).head(None if sc else hair, shoe='shoes03', low=True)
    p.salwar(F('sl' + name, leg))
    p.robe(hem, F('ku' + name, c), flare=.10, sleeve=.86, neck=.005 if sc else .035)
    if c2:
        BORDER['ku' + name] = (c2, .035, .016)
    if sc:
        no_collar(p)
        p.hijab(F('hj' + name, sc, rough=.75), front=.22, side=.18, back=.19)
    p.save(D.covered(p, arms=False, neck=bool(sc)))


def suit(name, seed, outfit, tone, hair, shoe, tint=None, dye=False, sex='male', out=1.1, **b):
    k = {q: b.pop(q) for q in ('low', 'st') if q in b}
    p = Per(name, sex, neutral(out), seed, tone, **b).head(hair, shoe=shoe, **k)
    (p.wear(outfit, tint, dye) if tint else p.wear(outfit)).save()


def m_mundu():
    p = Per('m_mundu', 'male', neutral(1.1), 12, 'brown', beard=.8, muscle=.55, weight=.62, height=.6).head('short02', shoe='shoes03', low=True)
    p.wear('male_casualsuit01', (1.5, 1.55, 1.62), True, above=p.waist() + .005)  # tucked in
    p.mundu(F('mundu', (.80, .79, .74), (.62, .42, .12), rough=.85))
    p.save()


def m_old():
    p = Per('m_old', 'male', neutral(1.2), 13, 'wheat', 'old', beard=.0, weight=.6, height=.45).head('short04', tint=(.30, .29, .28), grey=.6, shoe='shoes03', low=True)
    p.salwar(F('slold', (.78, .77, .72)), hem=.06)
    p.robe(.40, F('kuold', (.80, .79, .75), rough=.85), flare=.05, sleeve=1.0, neck=.018)
    p.save(D.covered(p))


def girl():
    p = Per('girl', 'female', neutral(1.9), 33, 'wheat', 'child', height=.2, weight=.5).head('ponytail01', shoe='shoes02')
    p.salwar(F('slgi', (.75, .70, .62)), ease=.014, hem=.10)
    p.robe(.42, F('frock', (.72, .30, .045)), flare=.16, sleeve=.34, fitted=True)
    BORDER['frock'] = ((.80, .68, .46), .030, .014)
    p.save(D.covered(p, arms=False))


CAST = dict(
    m_shirt=lambda: suit('m_shirt', 11, 'male_casualsuit01', 'brown', 'short01', 'shoes06', beard=.85, muscle=.55, weight=.55),
    boy=lambda: suit('boy', 25, 'male_casualsuit04', 'brown', 'short02', 'shoes04', (.95, .62, .25), True, out=1.3, age='child', height=.3, weight=.5),
    f_saree2=lambda: saree('f_saree2', 42, (.36, .05, .16), tone='brown', hair='elvs_french_braid_variation', height=.5, weight=.55),
    f_kurta=lambda: kurta('f_kurta', 21, (.050, .19, .18), GOLD, (.70, .62, .45), height=.55),
    f_abaya_walk=lambda: abaya('f_abaya_walk', 14, (.010, .011, .016), (.070, .165, .185), height=.55, weight=.55),
    girl=girl, m_mundu=m_mundu,
    m_stripe=lambda: suit('m_stripe', 23, 'male_casualsuit03', 'brown', 'short02', 'shoes05', beard=.95, muscle=.6, weight=.55, height=.62),
    f_kurta_h=lambda: kurta('f_kurta_h', 22, (.36, .045, .10), None, (.62, .55, .45), (.60, .52, .42), tone='fair', height=.5),
    m_old=m_old,
    f_abaya2=lambda: abaya('f_abaya2', 43, (.060, .075, .11), (.50, .47, .42), tone='fair', height=.6, weight=.5),
    m_tee=lambda: suit('m_tee', 24, 'male_casualsuit06', 'dark', 'short04', 'shoes04', (.95, .95, 1.0), beard=.5, muscle=.6, height=.6),
)
ROBES = {'f_saree2': 1., 'f_abaya_walk': 1., 'm_mundu': 1., 'f_abaya2': 1., 'girl': .5, 'f_kurta': .5, 'f_kurta_h': .5, 'm_old': .5}  # clothes that hang free of the legs


# ---------------------------------------------------------------- movement
def curve(points):
    """periodic smooth curve through (share of the step, value)"""
    from scipy.interpolate import CubicSpline
    t, v = zip(*points)
    return CubicSpline([*t, t[0] + 1], [*v, v[0]], bc_type='periodic')


HIP = curve([(0, 29), (.12, 23), (.30, 5), (.50, -15), (.62, -8), (.75, 16), (.87, 30), (.95, 30)])
KNEE = curve([(0, 3), (.13, 17), (.28, 8), (.40, 5), (.52, 14), (.62, 38), (.72, 60), (.84, 34), (.95, 4)])
FOOT = curve([(0, -18), (.08, -2), (.15, 0), (.40, 0), (.50, 14), (.60, 42), (.66, 50), (.78, 16), (.90, -10)])  # angle of the sole to the ground: + = heel up
rad = np.radians


def walking(t, size=1., arms=22, bend=20, hold=None, lean=2., sway=1.):
    """pose at share t of a step cycle; the left heel touches the ground at 0"""
    k = {}
    for s, u in (('L', t), ('R', t + .5)):
        h, n, f = HIP(u % 1) * size, KNEE(u % 1) * (.35 + .65 * size), FOOT(u % 1) * (.3 + .7 * size)
        k['th' + s] = (.035, -np.cos(rad(h)), np.sin(rad(h)))
        k['sh' + s] = (.012, -np.cos(rad(h - n)), np.sin(rad(h - n)))
        k['fo' + s] = float(f + h - n)  # turned from the shin
        w = -np.cos(2 * np.pi * (u + .02))  # the arm swings against the leg on its side
        a, b = arms * w * size + 3, bend + 12 * w
        k['ua' + s] = (.17, -np.cos(rad(a)), np.sin(rad(a)))
        k['fa' + s] = (.10, -np.cos(rad(a + b)), np.sin(rad(a + b)))
    c = np.cos(2 * np.pi * t)
    k.update(root=(lean, -1.6 * np.sin(2 * np.pi * t) * sway, 5. * c * size * sway), spine=(0, 1.6 * np.sin(2 * np.pi * t) * sway, -10. * c * size * sway), neck=(-lean, 0, 5. * c * size * sway))
    for q, v in (hold or {}).items():
        k[q] = v(t) if callable(v) else v
    return k


def quiet(t, base, sway=1., look=16, seed=0):
    """standing: the weight goes from one foot to the other, the chest rises, the head turns"""
    s = lambda n, p=0.: np.sin(2 * np.pi * (n * t + p + seed * .137))
    k = {**STAND, **base}
    out = {}
    for q, v in k.items():
        if q[:2] in ('ua', 'fa'):
            v = np.array(v, float)
            out[q] = tuple(v + [0, 0, .025 * s(2, .1 if q[-1] == 'L' else .3) * sway])
        else:
            out[q] = v
    out['root'] = (0, 1.3 * s(1) * sway, 2.5 * s(1, .2) * sway)
    out['spine'] = tuple(np.array(k.get('spine', (0, 0, 0)), float) + [.9 * s(2), -1.5 * s(1) * sway, 0])
    out['neck'] = tuple(np.array(k.get('neck', (0, 0, 0)), float) + [2.5 * s(2, .4), 0, look * (.65 * s(1, .35) + .35 * s(2, .7))])
    return out


def talking(t, base, seed=0):
    k = quiet(t, base, 1., 10, seed)
    s = lambda n, p=0.: np.sin(2 * np.pi * (n * t + p))
    b = np.array(k['faL'], float)
    k['faL'] = tuple(b + [.10 * s(3, .2), .22 * s(2), .05 * s(3)])
    k['uaL'] = tuple(np.array(k['uaL'], float) + [.03 * s(2, .3), 0, .07 * s(2)])
    return k


PHONE = dict(uaR=(.36, -1, .30), faR=(-.42, .42, .80), hdR=(-.35, .55, .75), uaL=(.30, -1, .02), faL=(.16, -1, .22), neck=(18, 0, -5), curl=(18, 45))
RAIL = dict(uaL=(.34, -1, .34), faL=(.10, -.52, 1), uaR=(.34, -1, .34), faR=(.10, -.52, 1), neck=(4, 0, 0), spine=(5, 0, 0), curl=(34, 34))
CLASP = dict(uaL=(.36, -1, .12), faL=(-.62, -.42, .80), uaR=(.36, -1, .12), faR=(-.62, -.38, .84), curl=(30, 30))
LEAD = dict(uaL=(.40, -1, .12), faL=(.30, -.35, .55), curl=(40, 18))
WIDE = dict(thL=(.17, -1, .05), shL=(.08, -1, -.03), thR=(.12, -1, .0), shR=(.05, -1, -.04))
TALK = dict(uaL=(.34, -1, .22), faL=(.12, .02, 1), uaR=(.30, -1, -.02), faR=(.14, -1, .22), curl=(24, 24))

# clip name -> (frames, seconds or None for a walk, pose at a share of the clip)
CLIPS = dict(
    m_shirt=dict(walk=(18, None, lambda t: walking(t))),
    boy=dict(walk=(18, None, lambda t: walking(t, .95, 26, 26))),
    f_saree2=dict(walk=(18, None, lambda t: walking(t, .66, 13, 26))),
    f_kurta=dict(walk=(18, None, lambda t: walking(t, .78, 17, 24))),
    f_abaya_walk=dict(walk=(18, None, lambda t: walking(t, .62, 12, 24)), stand=(20, 7.0, lambda t: quiet(t, {**CLASP, 'neck': (3, 0, 0)}, .8, 14, 7))),
    girl=dict(walk=(18, None, lambda t: walking(t, .85, 22, 22)), stand=(20, 5.0, lambda t: quiet(t, dict(neck=(-6, 0, 0)), 1.6, 26, 8))),
    m_mundu=dict(walk=(18, None, lambda t: walking(t, .72, 18, 18)), talk=(20, 7.2, lambda t: talking(t, {**TALK, **WIDE, 'neck': (0, 0, 6)}, 1))),
    m_stripe=dict(talk=(20, 6.4, lambda t: quiet(t, {**CLASP, **WIDE, 'neck': (2, 0, -6)}, 1., 9, 2)), walk=(18, None, lambda t: walking(t))),
    f_kurta_h=dict(stand=(20, 8.0, lambda t: quiet(t, PHONE, .8, 9, 3))),
    m_old=dict(stand=(20, 9.0, lambda t: quiet(t, {**RAIL, **WIDE}, .7, 22, 4))),
    f_abaya2=dict(stand=(20, 8.6, lambda t: quiet(t, RAIL, .8, 20, 5))),
    m_tee=dict(stand=(20, 7.4, lambda t: quiet(t, {**PHONE, **WIDE}, 1., 8, 6)), walk=(18, None, lambda t: walking(t, .9, 20, 20, hold={q: PHONE[q] for q in ('uaR', 'faR', 'hdR', 'neck', 'curl')}))),
)


def bones(p, pose):
    """3 x 4 matrices of the kept bones for a pose, measured in the unposed body (metres, Blender axes), and the lift that puts the lowest point of the body on the ground"""
    G, X, HH = Pose(**pose).solve(p.P)
    V = H.skin(p.P, H.WB, G, X, HH)
    dy = -V[np.unique(H.BF)][:, 1].min()
    M = np.zeros((len(KEEP), 3, 4))
    for n, i in SLOT.items():
        b = H.BI[n]
        M[i, :, :3] = G[b]
        M[i, :, 3] = X[b] + [0, dy, 0] - G[b] @ HH[b]
    return M, V + [0, dy, 0]


C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]]) * .1  # MakeHuman (dm, y up) -> Blender (m, z up)
full = lambda M: np.concatenate([M, np.tile([0, 0, 0, 1.], (*M.shape[:-2], 1, 1))], -2)


def relative(M, M0):
    """from the standing pose to another one, in three.js axes and metres"""
    R = full(M) @ np.linalg.inv(full(M0))
    R[..., :3, 3] *= .1
    return R[..., :3, :]  # MakeHuman's own axes are the ones of three.js: x left, y up, z forward


# ---------------------------------------------------------------- one person -> points with colour, normal and bones
TROUSER_HEM = {'boy': .085}  # cut off at this height, where the suit hides the shoes
SHOES = dict(m_shirt=((.050, .028, .016), .022), boy=((.30, .035, .030), .018), girl=((.22, .030, .060), .016), m_stripe=((.090, .045, .022), .024), m_tee=((.55, .55, .56), .026))  # upper, height of the sole; the others keep their black leather
SOLE = (.030, .028, .026)

LEVELS = (12000, 2600, 700)  # triangles from close up to far away; children have fewer
PLAIN = {}


def plain(m, what='colour'):
    """makes a material shine in its own colour, or in the share of it that is not a hole; False when it has no holes"""
    nt = m.node_tree
    if m.name not in PLAIN:
        em = nt.nodes.new('ShaderNodeEmission')
        pb = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        mix = next((n for n in nt.nodes if n.type == 'MIX_SHADER' and n.inputs[0].is_linked and any(l.from_node.type == 'BSDF_TRANSPARENT' for i in n.inputs[1:] for l in i.links)), None)
        c = pb.inputs['Base Color']
        PLAIN[m.name] = em, c.links[0].from_socket if c.is_linked else tuple(c.default_value), mix and mix.inputs[0].links[0].from_socket
        nt.links.new(em.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
    em, colour, hole = PLAIN[m.name]
    v = colour if what == 'colour' else hole
    if v is None:
        return False
    for l in list(em.inputs[0].links):
        nt.links.remove(l)
    if isinstance(v, tuple):
        em.inputs[0].default_value = v
    else:
        nt.links.new(v, em.inputs[0])
    return True


def baked(o, name):
    me = o.data
    a = me.color_attributes.get(name) or me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    me.color_attributes.active_color = a
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='EMIT', target='VERTEX_COLORS')
    c = np.empty(len(me.vertices) * 4, 'f4')
    me.color_attributes[name].data.foreach_get('color', c)
    return c.reshape(-1, 4)[:, :3]


def bordered(V, F_, lower, width):
    """cloth with a border along its open edges: points (new ones along the inner edge of the border), triangles, and which points belong to the border"""
    from scipy.spatial import cKDTree
    e, c = D.edges(F_)
    a, b = V[e[c == 1][:, 0]], V[e[c == 1][:, 1]]
    rim = np.concatenate([a + (b - a) * t for t in np.arange(0, 1, .2)])
    d, i = cKDTree(rim).query(V)
    q = np.c_[V, d - np.where(rim[i, 2] < V[:, 2].min() + .2, lower, width)]
    q, F_ = D.split(q, F_, q[:, 3])
    return q[:, :3], F_, q[:, 3] < 1e-4


def seam(q, t, edge, colour):
    """the border becomes a piece of its own, with its own points along the seam: its colour does not run into the cloth, and the simpler levels keep it"""
    gold = edge[t].all(1)
    own = np.unique(t[gold])
    to = np.zeros(len(edge), 'i8')
    to[own] = np.arange(len(own)) + len(edge)
    q = {a: np.concatenate([v, v[own]]) for a, v in q.items()}
    q['col'][len(edge):] = colour
    q['group'][len(edge):] += 1
    return q, np.where(gold[:, None], to[t], t)


def weights(p, name, V, kind, W):
    """bone shares per point: from the body for close-fitting parts, spread out for loose cloth"""
    from scipy.sparse import coo_matrix
    if W is not None:
        w = np.zeros((len(V), len(KEEP)))
        W = W.tocoo()
        np.add.at(w, (W.row, TO[W.col]), W.data)
        return w / np.maximum(w.sum(1, keepdims=True), 1e-9)
    Vb, F_ = V
    from scipy.spatial import cKDTree
    used = np.unique(H.BF)
    body = H.zup(p.V)[used]
    wb = np.zeros((H.NV, len(KEEP)))
    WB = H.WB.tocoo()
    np.add.at(wb, (WB.row, TO[WB.col]), WB.data)
    d, i = cKDTree(body).query(Vb, k=6, workers=-1)
    q = 1 / (d + .004) ** 2
    w = (wb[used][i] * q[..., None]).sum(1) / q.sum(1)[:, None]
    # smooth along the cloth
    e = np.concatenate([F_[:, [0, 1]], F_[:, [1, 2]], F_[:, [2, 0]]])
    n = len(Vb)
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    A.data[:] = 1
    deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]
    for _ in range(14):
        w = .4 * w + .6 * (A @ w) / deg
    loose = ROBES.get(name, 0) if kind == 'robe' else 0
    if loose:
        J = lambda b: D.joint(p, b)
        hip, knee, ankle = J('upperleg01.L')[2], J('lowerleg01.L')[2], J('foot.L')[2]
        z, x = Vb[:, 2], Vb[:, 0]
        wide = abs(J('upperleg01.L')[0]) * 1.5
        ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
        left = ss(-wide, wide, x)
        down = ss(hip + .06, hip - .22, z)  # 0 at the hip, 1 on the thigh
        below = ss(knee + .10, ankle, z)
        s = np.zeros_like(w)
        t = .88 * down
        s[:, SLOT['root']] = 1 - t
        for side, share in (('L', left), ('R', 1 - left)):
            s[:, SLOT['upperleg01.' + side]] = t * share * (1 - .62 * below)
            s[:, SLOT['lowerleg01.' + side]] = t * share * .62 * below
        k = ss(hip + .10, hip - .02, z)[:, None]
        # sleeves that hang beside the hip stay with the arm
        arm = w[:, [SLOT[b] for b in KEEP if 'arm' in b or 'wrist' in b]].sum(1)[:, None]
        k = k * (1 - np.clip(arm * 1.6 - .3, 0, 1))
        w = w * (1 - k) + s * k
    return w


def dress(name):
    DONE.clear()
    W_ = []
    put, raw = B.Person.put, B.Person.raw
    B.Person.put = lambda s, V, W: (W_.append(W), put(s, V, W))[1]
    CAST[name]()
    B.Person.put = put
    return DONE[0], W_


def person(name):
    """somebody dressed: the person, and a dict of points, normals, triangles, part of each triangle, names of the parts, colour, how solid (hair), bone shares, group (a number per garment and border)"""
    (p, hide), W_ = dress(name)
    keep = ~p.dele[H.BF].any(1)
    if hide is not None:
        keep &= ~hide[H.BF].any(1)
    skin = B.m_skin(p.sex, p.age, *B.TONES[p.tone])
    parts = [(H.zup(p.V), [H.BF[keep]], H.BUV[H.BU[keep]].reshape(-1, 2), skin, 1)] + p.parts
    body = B.beard(p.P) * p.k.get('beard', 0)
    W_ = [H.WB] + W_
    out = {k: [] for k in ('pos', 'nor', 'tri', 'mat', 'col', 'alpha', 'bones', 'group')}
    k, at = 0, 0
    for j, (V, Fs, U, m, sub) in enumerate(parts):
        V, label = np.asarray(V), m.name.split('.')[0]
        proxied = k < len(W_) and W_[k].shape[0] == len(V)
        if label in BORDER:
            V, t, edge = bordered(V, np.concatenate(Fs), *BORDER[label][1:])
            Fs, U = [t], D.cyl_uv(V)
        if proxied:
            w = weights(p, name, V, 'body', W_[k])
            k += 1
        else:
            w = weights(p, name, (V, np.concatenate(Fs)), 'robe' if V[:, 2].min() < D.joint(p, 'upperleg01.L')[2] - .1 and np.ptp(V[:, 2]) > .45 else 'cloth', None)
        # only the points in use; the finer mesh gets the bones of the points around
        used = np.unique(np.concatenate([f.ravel() for f in Fs]))
        to = np.zeros(len(V), 'i8')
        to[used] = np.arange(len(used))
        more = {f'bone{i}': w[used, i] for i in range(len(KEEP))}
        if j == 0:
            more['beard'] = body[used]
        me = mesh_data(f'{name}_{j}', V[used], [to[f] for f in Fs], uv=U, mats=[m], attrs=more)
        if sub:
            me = B.subdiv(me, sub)
        n = len(me.vertices)
        get = lambda what, a, v: (what.foreach_get(a, v), v)[1]
        me.calc_loop_triangles()
        q = dict(pos=get(me.vertices, 'co', np.empty(n * 3, 'f4')).reshape(-1, 3), nor=get(me.vertex_normals, 'vector', np.empty(n * 3, 'f4')).reshape(-1, 3),
                 bones=np.stack([get(me.attributes[f'bone{i}'].data, 'value', np.empty(n, 'f4')) for i in range(len(KEEP))], 1))
        t = get(me.loop_triangles, 'vertices', np.empty(len(me.loop_triangles) * 3, 'i4')).reshape(-1, 3)
        o = bpy.data.objects.new(me.name, me)
        bpy.context.scene.collection.objects.link(o)
        plain(m)
        q['col'] = baked(o, 'plain')
        q['group'] = np.full((n, 1), 2. * j, 'f4')
        if label == 'shoe' and name in SHOES:  # laces and seams are finer than the points
            q['col'][:] = np.where(q['pos'][:, 2:] < q['pos'][:, 2].min() + SHOES[name][1], SOLE, SHOES[name][0])
        q['alpha'] = baked(o, 'holes')[:, :1] if plain(m, 'holes') else np.ones((n, 1), 'f4')
        bpy.data.objects.remove(o)
        if label in BORDER:
            q, t = seam(q, t, edge[used], BORDER[label][0])
            n = len(q['pos'])
        if label == 'cloth' and name in TROUSER_HEM:
            size, below = np.cumsum([v.shape[1] for v in q.values()]), TROUSER_HEM[name] - q['pos'][:, 2]
            all_, t = D.split(np.c_[np.concatenate(list(q.values()), 1), below], t, below)
            t = t[all_[t, -1].mean(1) < 0]
            q, n = dict(zip(q, np.split(all_, size, 1))), len(all_)
        for a, v in q.items():
            out[a].append(v)
        out['tri'].append(t + at)
        out['mat'].append(np.full(len(t), j))
        at += n
        log('  ', name, m.name, 'points', len(V), '->', n, 'triangles', len(t), 'with bones of the body' if proxied else 'loose')
    out = {k: np.concatenate(v) for k, v in out.items()}
    return p, {**out, 'alpha': out['alpha'][:, 0], 'group': out['group'][:, 0].round().astype(int), 'lab': [m.name.split('.')[0] for *_, m, _ in parts]}


def sky(P, N, I, bounces):
    """how much of an even sky every point sees past the rest of the body"""
    from lightbake import bake
    w = bpy.data.worlds.get('even') or bpy.data.worlds.new('even')
    w.use_nodes = True
    bpy.context.scene.world = w
    next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (1, 1, 1, 1)
    grey = bpy.data.materials.get('grey') or bpy.data.materials.new('grey')
    o = bpy.data.objects.new('body', mesh_data('body', P, I, mats=[grey]))
    bpy.context.scene.collection.objects.link(o)
    a = bake(P + N * .004, N, 48, bounces=bounces).mean(1)
    bpy.data.objects.remove(o)
    return a


def shade(P, N, I, kind):
    a = sky(P, N, I, 2)
    a = np.clip(a / np.percentile(a, 98), 0, 1)
    # cloth lets some of the light around it through: the inside of narrow folds is never black
    from scipy.spatial import cKDTree
    i = np.nonzero(kind == 6)[0]
    d, n = cKDTree(P[i]).query(P[i], k=32, distance_upper_bound=.09)
    ok = np.isfinite(d)
    a[i] = np.maximum(a[i], .55 * np.where(ok, a[i][np.where(ok, n, 0)], 0).sum(1) / ok.sum(1))
    return a


def simpler(bodies):
    """cleaned bodies -> for each: points from the most to the least important, and the triangles of the three levels"""
    store, base = tidy.Store(), os.path.join(WORK, 'people_')
    J = {n: store.body(b, [n]) for n, b in bodies.items()}
    open(base + 'src.bin', 'wb').write(b''.join(store.parts))
    json.dump(J, open(base + 'src.json', 'w'))
    subprocess.run(['node', os.path.join(HERE, '..', 'live3d', 'people_lod.mjs'), base + 'src', base + 'lod', ','.join(map(str, LEVELS))], check=True)
    raw, L = open(base + 'lod.bin', 'rb').read(), json.load(open(base + 'lod.json'))
    get = lambda q, t: np.frombuffer(raw, t, q[1], q[0])
    return {n: dict(pos=get(l['pos'], '<f4').reshape(-1, 3), nor=get(l['nor'], '<f4').reshape(-1, 3), kind=get(l['kind'], '<u4'), col=get(l['outfits'][0]['col'], '<f4').reshape(-1, 3),
                    source=get(l['from'], '<u4'), points=l['verts'], levels=[get(q, '<u4').reshape(-1, 3) for q in l['idx']]) for n, l in L.items()}


def spread(P, group, m, *values):
    """values of the first m points: the mean of all points around them, of the same garment (skin under the hair must not lighten it, a scarf not the dress)"""
    from scipy.spatial import cKDTree
    w = np.zeros(len(P), int)
    for h in np.unique(group):
        i = np.nonzero(group == h)[0]
        g = i[i < m]
        w[i] = g[cKDTree(P[g]).query(P[i])[1]] if len(g) else m
    n = np.maximum(np.bincount(w, minlength=m + 1)[:m], 1)
    return [np.stack([np.bincount(w, v[:, c], m + 1)[:m] / n for c in range(v.shape[1])], 1) for v in values]


def main(names):
    out, near = WebFile('people'), WebFile('people-near')
    B_, info = [], {}
    still = undump('people_place') if os.path.exists(os.path.join(WORK, 'people_place.json')) else {}  # from people_light.py
    frames, who, bodies, shares, groups = 0, {}, {}, {}, {}
    for name in names:
        who[name], q = person(name)
        solid = q['alpha'][q['tri']].mean(1) > .45
        ao = sky(q['pos'], q['nor'], q['tri'][solid & ~np.isin(q['mat'], [i for i, l in enumerate(q['lab']) if l == 'brow'])], 0)
        bodies[name] = tidy.prepare(name, q['pos'], q['nor'], q['tri'], q['mat'], q['lab'], ao / np.percentile(ao, 99), q['alpha'], [q['col']], layers=1)
        shares[name], groups[name] = (q[a][bodies[name]['source']] for a in ('bones', 'group'))
        log(name, 'triangles', len(q['tri']), '->', len(bodies[name]['tri']))
    for name, l in simpler(bodies).items():
        p, P, N, Col, kind, levels = who[name], l['pos'], l['nor'], l['col'], l['kind'], l['levels']
        W, group = shares[name][l['source']], groups[name][l['source']] * 10 + kind
        A = shade(P, N, levels[0], kind)
        o = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, o, 1)
        w = np.round(w / w.sum(1, keepdims=True) * 255)
        w[:, 0] += 255 - w.sum(1)
        M0, V0 = bones(p, p.k and neutral_of(p))
        sole = max(0, -P[kind == 5][:, 2].min()) if (kind == 5).any() else 0  # the bare foot stands on the ground: with shoes everybody is a little taller
        clips = {}
        for clip, (n, seconds, pose) in CLIPS[name].items():
            Ms, foot = [], []
            for f in range(n):
                k = pose(f / n)
                k.setdefault('curl', (18, 18))
                M, V = bones(p, k)
                Ms.append(relative(M, M0))
                foot.append([V[H.BM['joints'][q]].mean(0)[2] * .1 for q in ('toe2-1.L____head', 'toe2-1.R____head')] if 'toe2-1.L____head' in H.BM['joints'] else [0, 0])
            clips[clip] = dict(at=frames, frames=n)
            if seconds:
                clips[clip]['seconds'] = seconds
            else:  # metres per cycle: how fast the standing foot goes back
                z = np.array(foot)[:, 0]
                a = np.arange(n) / n
                q = (a > .14) & (a < .42)
                clips[clip]['metres'] = round(float(-np.polyfit(a[q], z[q], 1)[0]), 3)
            frames += n
            B_.append(np.array(Ms) + [[0, 0, 0, 0], [0, 0, 0, sole], [0, 0, 0, 0]])
        T3 = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1)
        # MakeHuman looks along +z, which is three.js +z as well: Blender's -y
        P3, N3 = T3(P), T3(N)
        for i, t in enumerate(levels):
            m = l['points'][i]
            c, a = spread(P, group, m, Col, A[:, None]) if i else (Col, A[:, None])
            (out if i else near).mesh(f'{name}.{i}', dict(position=(np.round(P3[:m] / 1e-4), 'i2'), normal=(oct8(N3[:m]), 'i1', True), colour=(np.round(np.sqrt(np.clip(np.c_[c, a], 0, 1)) * 255), 'u1', True), bone=(o[:m], 'u1'), weight=(w[:m], 'u1', True)), index=t.ravel())
        info[name] = dict(clips=clips, tall=round(float(P3[:, 1].max()), 2))
        if name in still:
            info[name]['light'] = still[name]
        log(name, 'points', len(P), 'triangles', [len(t) for t in levels], clips)
    M = np.concatenate(B_)  # frames x bones x 3 x 4
    assert np.abs(M[..., 3]).max() < 4, 'a move of more than 4 m'
    out.raw('bones', dict(m=(np.round(M * np.array([32000, 32000, 32000, 8000]) / np.array([1.02, 1.02, 1.02, 1])).reshape(len(M) * len(KEEP), 12), 'i2')))
    out.meta = dict(people=info, bones=len(KEEP), frames=len(M), scale=1e-4)
    out.write()
    near.write()


def neutral_of(p):
    return p.pose_k


# remember the pose somebody was dressed in
_init = Per.__init__


def init(s, name, sex, ps, *a, **k):
    s.pose_k = dict(ps.k)
    _init(s, name, sex, ps, *a, **k)


Per.__init__ = init

if __name__ == '__main__':
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 4
    main(sys.argv[1:] or list(CAST))
