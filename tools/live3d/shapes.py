"""A small modelling kit for the details of the play area and the wedding stage (details_play.py, details_stage.py): rounded boxes, bent
tubes, plates with holes, turned and swept shapes, cloth, chains, letters. z is up, everything in metres.

A Part is a list of triangles with normals; every point has a colour (linear) and a kind of material (KINDS). `cloth` parts are thin: light
comes through them, and they are seen from both sides.

`level(n)` sets how fine everything is that is made after it: 2 = for close views, 1 = for phones, 0 = from afar (round things get few sides,
edges are sharp, and what is small is left out: those functions return None, which `group` drops)."""
from live_paths import *
import math
from bl import *
from mathutils.geometry import tessellate_polygon
from mathutils import noise

KINDS = ('matte', 'plastic', 'gloss', 'steel', 'brass', 'wood', 'cloth', 'silk', 'petal', 'glow', 'rubber', 'floor', 'print', 'glass', 'dark', 'lantern')
KIND = {k: i for i, k in enumerate(KINDS)}
V3 = lambda *p: np.array(p, float)
LEVEL = 2


def level(n):
    global LEVEL
    LEVEL = n


def fine(n, least=3):
    """How many sides or steps something gets that has n of them close up."""
    return max(least, int(round(n * (.36, .6, 1.)[LEVEL])))


def only(at, make):
    """The parts make() gives, from this level on."""
    return make() if LEVEL >= at else None


def rgb(h, k=1.):
    """A colour from its code on the screen, k times as bright."""
    s = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return tuple(np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4) * k)


def thin(P, e, closed=False):
    """A line of points without those that lie closer than e to the straight line between their neighbours."""
    P = np.asarray(P, float)
    if closed: k = int(np.argmax(np.linalg.norm(P - P[0], axis=1))); return np.r_[thin(P[:k + 1], e)[:-1], thin(np.r_[P[k:], P[:1]], e)[:-1]] if k > 0 else P
    if len(P) < 3: return P
    d = P[-1] - P[0]; q = P - P[0]; l = np.linalg.norm(d); a = np.linalg.norm(q - (q @ d)[:, None] * d / l ** 2, axis=1) if l > 1e-9 else np.linalg.norm(q, axis=1); k = int(np.argmax(a))
    return np.r_[thin(P[:k + 1], e)[:-1], thin(P[k:], e)] if a[k] > e else P[[0, -1]]


def quads(F):
    """Triangles of a list of four-sided faces."""
    F = np.asarray(F)
    return F if F.shape[1] == 3 else np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])


def creased(V, F, deg=35):
    """Points split where faces meet at more than `deg` degrees: which old point each new one was, the triangles, the normals."""
    V, F = np.asarray(V, float), np.asarray(F)
    a = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
    me = mesh_data('t', V, F[a > 1e-10])
    me.set_sharp_from_angle(angle=math.radians(deg))
    n = len(me.loops); N = np.empty(n * 3, 'f4'); i = np.empty(n, 'i4')
    me.corner_normals.foreach_get('vector', N); me.loops.foreach_get('vertex_index', i); N = N.reshape(-1, 3); bpy.data.meshes.remove(me)
    _, ix, inv = np.unique(np.c_[i, np.round(N * 100).astype(int)], axis=0, return_index=True, return_inverse=True)
    return i[ix], inv.reshape(-1, 3), N[ix].astype(float)


class Part:
    ground = False      # one stands or sits on it: it takes its light from the picture of the ground (ground_light.py)
    slender = False     # the camera may come close to it, or look through it (src/hero/obstacles.js)

    def __init__(s, V, F, N=None, c=(.5, .5, .5), kind='matte', crease=35, cloth=False, uv=None, weldby=1e-4):
        F = quads(F); V = np.asarray(V, float)
        if N is None:
            k = np.round(V / weldby).astype('i8'); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True) if uv is None else (0, np.arange(len(V)), np.arange(len(V)))
            F = inv.ravel()[F]; F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
            i, F, N = creased(V[first], F, crease); V = V[first][i]; uv = None if uv is None else np.asarray(uv, float)[first][i]
        s.V, s.F, s.N, s.uv, s.cloth = V, np.asarray(F), np.asarray(N, float), uv, cloth
        s.C = np.tile(np.asarray(c, float), (len(V), 1)); s.K = np.full(len(V), KIND[kind])

    def paint(s, c, kind=None):
        s.C = np.array(np.broadcast_to(np.asarray(c, float), s.V.shape)); s.K = s.K if kind is None else np.full(len(s.V), KIND[kind]); return s

    def at(s, M):
        """Moved, turned or stretched by a 4x4 matrix."""
        M = np.array(M, float); A = M[:3, :3]; s.V = s.V @ A.T + M[:3, 3]; N = s.N @ np.linalg.inv(A); s.N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-12)[:, None]
        if np.linalg.det(A) < 0: s.F = s.F[:, ::-1]
        return s

    def move(s, x=0, y=0, z=0): s.V = s.V + V3(x, y, z); return s
    def turn(s, deg, axis='Z'): return s.at(Matrix.Rotation(math.radians(deg), 4, axis if isinstance(axis, str) else Vector(axis)))
    def scale(s, *k): k = k * 3 if len(k) == 1 else k; return s.at(np.diag([*k, 1.]))

    def copy(s):
        q = object.__new__(Part); q.__dict__ = {a: (b.copy() if isinstance(b, np.ndarray) else b) for a, b in s.__dict__.items()}; return q

    def soft(s, amount, size=.3, seed=0.):
        """Uneven like something made by hand: points move by up to `amount`."""
        d = np.array([noise.noise_vector(Vector((p / size + seed).tolist())) for p in s.V]); s.V = s.V + d * amount; return s


def group(*parts):
    """A flat list of parts from nested lists."""
    return [p for q in parts if q is not None for p in (group(*q) if isinstance(q, (list, tuple)) else [q])]


def flag(name, *parts):
    """Marks parts as 'ground' or 'slender'."""
    return each(parts, lambda p: setattr(p, name, True))


def each(parts, f):
    for p in group(parts): f(p)
    return group(parts)


# ---------------------------------------------------------------- solids
def rbox(x, y, z, r=.01, seg=1, c=(.5, .5, .5), kind='gloss'):
    """A box with rounded edges, its middle at the origin."""
    h = np.array([x, y, z], float) / 2; r = min(r, *(h * .98)); V, F, N, n = [], [], [], 0; seg = (0, min(seg, 1), seg)[LEVEL]
    if seg == 0: a, base = np.array([-45., 45.]), np.array([-1., 1.])
    else: a = np.r_[np.linspace(-45, 0, seg + 1), np.linspace(0, 45, seg + 1)]; base = np.r_[-np.ones(seg + 1), np.ones(seg + 1)]
    t, m = np.tan(np.radians(a)), len(a)
    for ax in range(3):
        for s in (1, -1):
            u, v = (ax + 1) % 3, (ax + 2) % 3; d = np.zeros((m, m, 3)); d[..., u] = t[:, None]; d[..., v] = t[None]; d[..., ax] = s; d /= np.linalg.norm(d, axis=2)[..., None]
            p = np.zeros((m, m, 3)); p[..., u] = base[:, None] * (h[u] - r); p[..., v] = base[None] * (h[v] - r); p[..., ax] = s * (h[ax] - r)
            if seg == 0: p[..., u] = base[:, None] * h[u]; p[..., v] = base[None] * h[v]; p[..., ax] = s * h[ax]; d[...] = 0; d[..., ax] = s
            else: p += d * r
            i = np.arange((m - 1) * m).reshape(m - 1, m)[:, :-1].ravel() + n; f = np.c_[i, i + m, i + m + 1, i + 1]; V.append(p.reshape(-1, 3)); N.append(d.reshape(-1, 3)); F.append(quads(f if s > 0 else f[:, ::-1])); n += m * m
    return Part(np.concatenate(V), np.concatenate(F), np.concatenate(N), c, kind)


def frames(P, closed=False, up=None):
    """Tangent and two directions across at every point of a line; without `up` they turn as little as possible."""
    P = np.asarray(P, float); T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    if up is not None: A = np.cross(T, up); A /= np.linalg.norm(A, axis=1)[:, None]; return T, A, np.cross(A, T)
    a = np.cross(T[0], V3(0, 0, 1) if abs(T[0][2]) < .9 else V3(1, 0, 0)); A = [a / np.linalg.norm(a)]
    for t in T[1:]: a = A[-1] - t * (A[-1] @ t); A.append(a / np.linalg.norm(a))
    A = np.array(A); return T, A, np.cross(T, A)


def rings(n, m, closed=False):
    """Four-sided faces between n rings of m points."""
    i = np.arange((n if closed else n - 1) * m).reshape(-1, m); j = np.roll(i, -1, 1); return np.stack([i, j, (j + m) % (n * m), (i + m) % (n * m)], -1).reshape(-1, 4)


def tube(P, r=.02, n=10, closed=False, cap=True, c=(.5, .5, .5), kind='steel', flat=None):
    """A rod along the points P, r = radius (one, or one per point). flat = (share across, share up) squeezes it."""
    P = np.asarray(P, float); m = len(P); r = np.broadcast_to(np.asarray(r, float), (m,)); n = fine(n, 3 if r.max() < .03 else 5); cap = cap and (LEVEL > 0 or r.max() > .04); T, A, B = frames(P, closed); a = np.arange(n) * 2 * np.pi / n
    N = A[:, None] * np.cos(a)[None, :, None] + B[:, None] * np.sin(a)[None, :, None]; q = (1, 1) if flat is None else flat
    V = P[:, None] + (A[:, None] * np.cos(a)[None, :, None] * np.asarray(q[0]).reshape(-1, 1, 1) + B[:, None] * np.sin(a)[None, :, None] * np.asarray(q[1]).reshape(-1, 1, 1)) * r[:, None, None]; F = quads(rings(m, n, closed)); V, N = V.reshape(-1, 3), N.reshape(-1, 3)
    if cap and not closed:
        for e, s in ((0, -1), (m - 1, 1)):   # a slightly domed end
            k = len(V); ring = V[e * n:e * n + n]; V = np.r_[V, P[e] + (ring - P[e]) * .72 + T[e] * s * r[e] * .30, [P[e] + T[e] * s * r[e] * .38]]; N = np.r_[N, N[e * n:e * n + n] * .5 + T[e] * s * .8, [T[e] * s]]
            i = np.arange(n); j = (i + 1) % n; o = e * n; f = np.r_[quads(np.c_[o + i, o + j, k + j, k + i]), np.c_[k + i, k + j, np.full(n, k + n)]]; F = np.r_[F, f if s > 0 else f[:, ::-1]]
    N = N / np.linalg.norm(N, axis=1)[:, None]; return Part(V, F, N, c, kind)


def bend(P, R=.1, seg=5):
    """The corners of a line of points, rounded with the radius R."""
    P = [np.asarray(p, float) for p in P]; out = [P[0]]; seg = fine(seg, 1)
    for a, b, c in zip(P, P[1:], P[2:]):
        u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); u, v = u / lu, v / lv; half = math.acos(np.clip(u @ v, -1, 1)) / 2
        if half > 1.55: out.append(b); continue
        d = min(R / math.tan(half), lu * .49, lv * .49); q = d * math.tan(half); m = b + (u + v) / np.linalg.norm(u + v) * math.hypot(d, q); p0, p1 = b + u * d - m, b + v * d - m; w = math.acos(np.clip(p0 @ p1 / q / q, -1, 1))
        out += [m + (p0 * math.sin(w * (1 - t)) + p1 * math.sin(w * t)) / math.sin(w) for t in np.linspace(0, 1, seg + 1)]
    return np.array(out + [P[-1]])


def curve(P, n=24, closed=False):
    """n points on a smooth line through P."""
    n = fine(n, 3); P = np.asarray(P, float); k = len(P); Q = np.r_[P[-1:], P, P[:2]] if closed else np.r_[[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]]; t = np.linspace(0, k if closed else k - 1, n, endpoint=not closed); i = np.minimum(t.astype(int), (k if closed else k - 1) - 1); u = (t - i)[:, None]; a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
    return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - 3 * c + d - a) * u ** 3)


def lathe(P, n=24, c=(.5, .5, .5), kind='gloss', crease=40):
    """A profile [(radius, height), ...] from the foot up, turned about the z axis."""
    P = np.array(P, float); P = thin(P, min((.012, .003)[LEVEL], P[:, 0].max() * .3)) if LEVEL < 2 else P; P[:, 0] = np.maximum(P[:, 0], 1e-5); n = fine(n, 5); a = np.arange(n) * 2 * np.pi / n
    V = np.stack([P[:, None, 0] * np.cos(a), P[:, None, 0] * np.sin(a), np.repeat(P[:, 1:2], n, 1)], -1).reshape(-1, 3); return Part(V, rings(len(P), n), c=c, kind=kind, crease=crease)


def ball(r=.05, n=14, m=8, c=(.5, .5, .5), kind='gloss'): a = np.linspace(-np.pi / 2, np.pi / 2, m); return lathe([(r * math.cos(t), r * math.sin(t)) for t in a], n, c, kind, 180)


def circle(r, n=24, x=0., y=0.): a = np.arange(n) * 2 * np.pi / n; return np.c_[x + r * np.cos(a), y + r * np.sin(a)]
def rrect(w, h, r=.05, n=4, x=0., y=0.):
    """The outline of a rectangle with round corners."""
    return np.concatenate([np.c_[x + sx * (w / 2 - r) + r * np.cos(a), y + sy * (h / 2 - r) + r * np.sin(a)] for sx, sy, s in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in [np.radians(np.linspace(s, s + 90, n + 1))]])


def plate(out, holes=(), t=.02, bevel=.004, seg=1, c=(.5, .5, .5), kind='gloss', crease=30):
    """A flat board with this outline and these holes, edges rounded, lying in the x-y plane with its middle at height 0."""
    if LEVEL < 2: e = (.012, .004)[LEVEL]; out = thin(out, e, True); holes = [thin(q, e, True) for q in holes if np.ptp(q, axis=0).min() > (.12, .03)[LEVEL]]; bevel = (0, bevel)[LEVEL]
    cu = bpy.data.curves.new('p', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = max(t / 2 - bevel, 0); cu.bevel_depth = bevel; cu.bevel_resolution = seg - 1
    for q in (out, *holes): q = np.asarray(q, float); s = cu.splines.new('POLY'); s.points.add(len(q) - 1); s.points.foreach_set('co', np.c_[q, np.zeros(len(q)), np.ones(len(q))].ravel()); s.use_cyclic_u = True
    return from_curve(cu, c, kind, crease)


def from_curve(cu, c, kind, crease):
    o = bpy.data.objects.new('p', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); V, F = read(me)
    bpy.data.objects.remove(o); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me); return Part(V, F, c=c, kind=kind, crease=crease)


def read(me):
    V = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', V); me.calc_loop_triangles(); F = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('vertices', F); return V.reshape(-1, 3).astype(float), F.reshape(-1, 3)


_fonts = {}
def letters(text, size=.2, t=.01, font='/usr/share/fonts/opentype/inter/Inter-Bold.otf', c=(.8, .8, .8), kind='gloss', bevel=.0015, gap=1.):
    """Letters lying in the x-y plane, centred."""
    if LEVEL == 0: return None
    if font not in _fonts: _fonts[font] = bpy.data.fonts.load(font)
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = text; cu.font = _fonts[font]; cu.size = size; cu.extrude = max(t / 2 - bevel, 0); cu.bevel_depth = bevel; cu.bevel_resolution = 0; cu.resolution_u = (1, 1, 3)[LEVEL]; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = gap; return from_curve(cu, c, kind, 30)


def sweep(profile, P, up=(0, 0, 1), closed=True, ends=True, c=(.5, .5, .5), kind='plastic', crease=35):
    """A closed cross-section [(to the right, up), ...] drawn along the points P. With closed=False only the line itself, as one side of a surface."""
    Q, P = np.asarray(profile, float), np.asarray(P, float)
    if closed and LEVEL < 2: Q = thin(Q, (.02, .006)[LEVEL], True)
    if closed and (Q[:, 0] * np.roll(Q[:, 1], -1) - Q[:, 1] * np.roll(Q[:, 0], -1)).sum() > 0: Q = Q[::-1]
    T, A, U = frames(P, up=np.asarray(up, float)); n, m = len(P), len(Q); V = (P[:, None] + A[:, None] * Q[None, :, :1] + U[:, None] * Q[None, :, 1:]).reshape(-1, 3); F = rings(n, m)
    if not closed: F = F[np.arange(len(F)) % m != m - 1]
    F = quads(F)
    if closed and ends: f = np.array(tessellate_polygon([[Vector((*q, 0)) for q in Q]])); u, v = Q[f[:, 1]] - Q[f[:, 0]], Q[f[:, 2]] - Q[f[:, 0]]; f = f if (u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum() > 0 else f[:, ::-1]; F = np.r_[F, f, f[:, ::-1] + (n - 1) * m]
    return Part(V, F, c=c, kind=kind, crease=crease)


def sheet(P, c=(.5, .5, .5), kind='cloth', cloth=True, crease=180, wrap=False):
    """A surface from a grid of points (a, b, 3); as cloth it is thin and seen from both sides."""
    P = np.asarray(P, float); a, b = P.shape[:2]
    if wrap: F = rings(b, a); P = P.transpose(1, 0, 2)
    else: i = np.arange((a - 1) * b).reshape(a - 1, b)[:, :-1].ravel(); F = np.c_[i, i + b, i + b + 1, i + 1]
    return Part(P.reshape(-1, 3), F, c=c, kind=kind, crease=crease, cloth=cloth)


def slab(P, t=.02, c=(.5, .5, .5), kind='plastic', crease=40, down=None):
    """A shell of the thickness t: a grid of points (a, b, 3) as its upper side, `down` = which way it grows (else against its normals)."""
    P = np.asarray(P, float); a, b = P.shape[:2]; i = np.arange((a - 1) * b).reshape(a - 1, b)[:, :-1].ravel(); F = np.c_[i, i + b, i + b + 1, i + 1]; n = a * b
    if down is None: d = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)); d = -d / np.maximum(np.linalg.norm(d, axis=2), 1e-9)[..., None]
    else: d = np.broadcast_to(np.asarray(down, float), P.shape)
    g = np.arange(n).reshape(a, b); e = np.r_[g[0, :-1], g[:-1, -1], g[-1, :0:-1], g[:0:-1, 0]]; f = np.roll(e, -1)
    return Part(np.r_[P.reshape(-1, 3), (P + d * t).reshape(-1, 3)], np.r_[F, F[:, ::-1] + n, np.c_[f, e, e + n, f + n][:, ::-1]], c=c, kind=kind, crease=crease)


def pipe(P, r, t=.02, n=24, c=(.5, .5, .5), kind='plastic'):
    """A hollow tube, open at both ends; r = outer radius."""
    o, i = tube(P, r, n, cap=False, c=c, kind=kind), tube(P, r - t, n, cap=False, c=c, kind=kind); i.F = i.F[:, ::-1]; i.N = -i.N; n = len(o.V) // len(P); a = np.arange(n); b = (a + 1) % n; out = [o, i]
    for s, k in ((-1, 0), (1, len(o.V) - n)):
        V = np.r_[o.V[k:k + n], i.V[k:k + n]]; F = np.c_[a, b, b + n, a + n]; out.append(Part(V, F[:, ::-1] if s < 0 else F, c=c, kind=kind))
    return out


# ---------------------------------------------------------------- small things
def chain(a, b, r=.0075, step=.017, c=(.5, .5, .5), kind='steel'):
    """Links seen flat and edge-on in turn."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if LEVEL == 0: return tube([a, b], r, 3, c=c, kind=kind)
    n = max(3, int(np.linalg.norm(b - a) / step / (2, 2, 1)[LEVEL]) + 1); P = a + (b - a) * np.linspace(0, 1, n)[:, None]; i = np.arange(n) % 4
    return tube(P, r, 4, cap=False, c=c, kind=kind, flat=(np.choose(i, (1.15, .75, .45, .75)), np.choose(i, (.45, .75, 1.15, .75))))


def coil(R=.06, r=.009, h=.3, turns=6, n=7, per=12, c=(.02, .02, .02), kind='gloss'):
    if LEVEL == 0: return lathe([(R, 0), (R, h)], 12, c, kind)
    t = np.linspace(0, 1, int(turns * fine(per)) + 1); e = np.clip((t - .06) / .88, 0, 1); return tube(np.c_[R * np.cos(t * turns * 2 * np.pi), R * np.sin(t * turns * 2 * np.pi), r + (h - 2 * r) * e], r, n, c=c, kind=kind)


def bolt(p, d, r=.012, c=(.45, .46, .47), kind='steel'):
    """The round head of a bolt at p, pointing in the direction d."""
    if LEVEL < 2: return None
    q = lathe([(r, 0), (r, r * .35), (r * .7, r * .75), (0, r * .85)], 7, c, kind); return q.at(Matrix.Translation(Vector(np.asarray(p, float).tolist())) @ Vector(np.asarray(d, float).tolist()).to_track_quat('Z', 'Y').to_matrix().to_4x4())


def on(p, d=(0, 0, 1), roll=0.):
    """Matrix that puts something standing on the origin at p, its z axis along d."""
    return Matrix.Translation(Vector(np.asarray(p, float).tolist())) @ Vector(np.asarray(d, float).tolist()).to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(math.radians(roll), 4, 'Z')


# ---------------------------------------------------------------- together
def arrays(parts):
    """All parts as one: V, N, C, K, F, cloth, ground, slender (one value per point), uv (-1 where there is none)."""
    parts = group(parts); s = np.cumsum([0] + [len(p.V) for p in parts]); cat = lambda f: np.concatenate([f(p) for p in parts])
    return dict(V=cat(lambda p: p.V), N=cat(lambda p: p.N), C=cat(lambda p: p.C), K=cat(lambda p: p.K), F=np.concatenate([p.F + o for p, o in zip(parts, s)]), cloth=cat(lambda p: np.full(len(p.V), p.cloth)), ground=cat(lambda p: np.full(len(p.V), p.ground)), slender=cat(lambda p: np.full(len(p.V), p.slender)), uv=cat(lambda p: p.uv if p.uv is not None else np.full((len(p.V), 2), -1.)))


def divide(D, L, where=None):
    """Splits edges longer than L in the middle until none is left (only those `where(A, B, length)` picks, if given), so that light and shade
    can change along large faces. D has one row per point in every array but F; whatever else is in it is halved along."""
    keys = [k for k in D if k != 'F']; W = [np.asarray(D[k], float).reshape(len(D['V']), -1) for k in keys]; at = np.cumsum([0] + [w.shape[1] for w in W]); A = np.concatenate(W, 1); T = A[D['F']]; iv, inn = at[keys.index('V')], at[keys.index('N')]
    for _ in range(12):
        l = np.linalg.norm(T[..., iv:iv + 3] - np.roll(T[..., iv:iv + 3], -1, 1), axis=2); e = l > L
        if where is not None: e &= where({k: T[..., a:b] for k, a, b in zip(keys, at, at[1:])}, {k: np.roll(T[..., a:b], -1, 1) for k, a, b in zip(keys, at, at[1:])}, l)
        k = e.sum(1)
        if not k.any(): break
        out = [T[k == 0]]; m = (T + np.roll(T, -1, 1)) / 2
        for s in range(3):
            q = (k == 1) & e[:, s]; a, b, c, ab = T[q, s], T[q, (s + 1) % 3], T[q, (s + 2) % 3], m[q, s]; out += [np.stack([a, ab, c], 1), np.stack([ab, b, c], 1)]
            q = (k == 2) & ~e[:, (s + 2) % 3]; a, b, c, ab, bc = T[q, s], T[q, (s + 1) % 3], T[q, (s + 2) % 3], m[q, s], m[q, (s + 1) % 3]; out.append(np.stack([ab, b, bc], 1)); d = (np.linalg.norm((ab - c)[:, iv:iv + 3], axis=1) < np.linalg.norm((a - bc)[:, iv:iv + 3], axis=1))[:, None, None]
            out += [np.where(d, np.stack([a, ab, c], 1), np.stack([a, ab, bc], 1)), np.where(d, np.stack([ab, bc, c], 1), np.stack([a, bc, c], 1))]
        q = k == 3; a, b, c = T[q, 0], T[q, 1], T[q, 2]; ab, bc, ca = m[q, 0], m[q, 1], m[q, 2]; out += [np.stack(x, 1) for x in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))]; T = np.concatenate(out)
        if where is not None: break   # one step at a time: what the new points are like has to be found out first
    A = T.reshape(-1, T.shape[2]); A[:, inn:inn + 3] /= np.maximum(np.linalg.norm(A[:, inn:inn + 3], axis=1), 1e-9)[:, None]; scale = np.concatenate([np.full(b - a, dict(V=2e4, N=100., C=500., uv=4e3).get(k, 100.)) for k, a, b in zip(keys, at, at[1:])]); _, ix, inv = np.unique(np.round(A * scale).astype('i8'), axis=0, return_index=True, return_inverse=True); A = A[ix]
    out = {k: (A[:, a:b] if np.ndim(D[k]) > 1 else A[:, a]) for k, a, b in zip(keys, at, at[1:])}
    for k in ('K',): out[k] = out[k].round().astype(int)
    for k in ('cloth', 'ground', 'slender'): out[k] = out[k] > .5
    F = inv.reshape(-1, 3); return {**out, 'F': F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]}


LOOK = dict(matte=(.85, 0), plastic=(.38, 0), gloss=(.25, 0), steel=(.35, 1), brass=(.22, 1), wood=(.5, 0), cloth=(.9, 0), silk=(.5, 0), petal=(.6, 0), glow=(.5, 0), rubber=(.9, 0), floor=(.3, 0), print=(.8, 0), glass=(.05, 0), dark=(.9, 0), lantern=(.3, 0))
def materials():
    """One Blender material per kind, with the colour of the points; for the scene the light is computed in, and for test pictures."""
    out = []
    for k in KINDS:
        name = f'detail_{k}'; m = bpy.data.materials.get(name)
        if m is None:
            g = G(name); col_ = g.attr('Col', 'Color'); r, metal = LOOK[k]
            if k in ('glow', 'lantern'): m = g.done(g.emit(col_, 6 if k == 'glow' else 1.5))
            elif k in ('cloth', 'silk', 'petal'): m = g.done(g.mixs(.35, g.pb(col_, r), g.bsdf('Translucent', Color=col_)))
            else: m = g.done(g.pb(col_, r, None, metal))
        out.append(m)
    return out


def to_object(parts, name, c=None, M=None):
    D = parts if isinstance(parts, dict) else arrays(parts); me = mesh_data(name, D['V'], D['F'], colr=np.clip(D['C'], 0, 1), mats=materials(), midx=D['K'][D['F'][:, 0]], N=D['N']); return obj(me, name, M, c)


def volume(p):
    """Positive when the outside of a closed part looks outwards."""
    a, b, c = (p.V[p.F[:, k]] - p.V.mean(0) for k in range(3)); return float((a * np.cross(b, c)).sum() / 6)
