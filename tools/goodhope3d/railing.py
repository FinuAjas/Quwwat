"""The railings of the staircase, for rooms_pack.py.

The mockup has one handrail whose rods hang in the air beside the steps; the second flight, the landing and the open edge of
the passage have nothing. Here one handrail goes from storey to storey in the gap between the flights, as on the owner's
floor plan: it turns at every landing and its rods are bolted to the sides of the steps. A second one stands on the steps
and the landing beside the passage, and a low one where the passage ends at the open stairwell.

Metres: x, depth into the plot, height above the floor. The light comes from the corners of the old handrail.
"""
import numpy as np

STOREY, RISE, TREAD = 3.05, 3.05 / 20, .28
FIRST, LANDING = 5.72, STOREY / 2  # depth of the first riser; height of the landing
TURN = FIRST - 9 * TREAD  # depth at which the landing begins
LEFT, RIGHT = 13.94, 15.03  # sides of the lower flight; the upper one is the same, turned by half a turn about AXIS
AXIS = np.array([13.79, (FIRST + TURN) / 2])
GAP, EDGE, PASSAGE = 13.86, 14.975, 15.075  # x of the three railings
BEND = GAP - AXIS[0]  # radius of the turns
SLOPE = LANDING / (FIRST - TURN + np.pi * BEND)  # one slope all the way, the turns included
CUT, OVER = 1.85, 4.1  # where the opened floor is cut, and a depth at which the handrail is a little above that
WOOD, ROD, BOLT = .024, .008, .0055  # radii
RODS = FIRST - .07 - .14 * np.arange(9 * 2)  # two on every step

hand = lambda y: LANDING / 2 + .952 + (AXIS[1] - y) * SLOPE  # height of the handrail above the lower flight …
nose = lambda y: RISE + (FIRST - y) * RISE / TREAD  # … of the line through the edges of its steps …
step = lambda y: RISE * (np.floor((FIRST - y) / TREAD) + 1)  # … and of the steps


class Parts:
    """triangles with their normals, material and place in the picture of the material"""

    def __init__(s):
        s.P, s.N, s.uv, s.mat = [], [], [], []

    def add(s, p, n, uv, mat):
        flip = (np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]) * n.sum(1)).sum(-1) < 0
        for v in (p, n, uv):
            v[flip] = v[flip][:, ::-1]
        s.P.append(p), s.N.append(n), s.uv.append(uv), s.mat.append(np.full(len(p), mat))

    def tube(s, path, r, mat, sides=16, ends=(True, True), at=0.):
        """round bar along a path; ends: closed at the start, at the end; at: where the grain of the wood goes on from"""
        p = np.asarray(path, float)
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1, keepdims=True)
        u = np.cross(t[0], (0, 0, 1.) if abs(t[0][2]) < .9 else (1., 0, 0))
        a = np.arange(sides + 1) / sides * 2 * np.pi
        N = []
        for d in t:
            u = u - d * (u @ d)
            u /= np.linalg.norm(u)
            N.append(np.cos(a)[:, None] * u + np.sin(a)[:, None] * np.cross(d, u))
        N = np.array(N)
        P = p[:, None] + r * N
        uv = np.stack(np.broadcast_arrays(at + np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))][:, None], a * r), -1)
        i, j = (v.ravel() for v in np.meshgrid(np.arange(len(p) - 1), np.arange(sides), indexing='ij'))
        quad = lambda v: np.concatenate([np.stack([v[i, j], v[i + 1, j], v[i + 1, j + 1]], 1), np.stack([v[i, j], v[i + 1, j + 1], v[i, j + 1]], 1)])
        s.add(quad(P), quad(N), quad(uv), mat)
        for k, d, on in ((0, -t[0], ends[0]), (-1, t[-1], ends[1])):
            if on:
                q = np.stack([P[k][[0] * (sides - 2)], P[k][1:-2], P[k][2:-1]], 1)
                s.add(q, np.broadcast_to(d, q.shape).copy(), np.zeros((len(q), 3, 2)), mat)

    def rod(s, x, y, bottom, top, foot=False):
        s.tube([(x, y, bottom), (x, y, top)], ROD, 'black', 8, (not foot, False))
        if foot:
            s.tube([(x, y, bottom), (x, y, bottom + .006)], .019, 'black', 10, (False, True))

    def bolt(s, x, y, z, to):
        """from a rod to the side of the steps, where it ends in a round plate"""
        out = np.sign(x - to)
        s.tube([(x, y, z), (to + out * .005, y, z)], BOLT, 'black', 6, (False, False))
        s.tube([(to, y, z), (to + out * .005, y, z)], .016, 'black', 10, (False, True))

    def turned(s, up):
        """the same for the flight on the other side of the gap"""
        o = Parts()
        half = lambda v: v * [-1, -1, 1]
        o.P, o.N = [half(p) + [2 * AXIS[0], 2 * AXIS[1], up] for p in s.P], [half(n) for n in s.N]
        o.uv, o.mat = s.uv, s.mat
        return o

    def __iter__(s):
        return iter((np.concatenate(s.P), np.concatenate(s.N), np.concatenate(s.uv), np.concatenate(s.mat)))


def joined(*parts):
    o = Parts()
    for p in parts:
        o.P += p.P
        o.N += p.N
        o.uv += p.uv
        o.mat += p.mat
    return o


def flight():
    """the handrail in the gap along the lower flight with its turn at the landing: what the opened floor shows, and the rest"""
    low, high = Parts(), Parts()
    a = np.linspace(0, np.pi, 9)
    turn = np.c_[AXIS[0] + BEND * np.cos(a), TURN - BEND * np.sin(a), hand(TURN) + SLOPE * BEND * a]
    halves(low, high, GAP, turn, False)
    for y in RODS:
        s = low if hand(y) < CUT else high
        s.rod(GAP, y, nose(y) - .235, hand(y))
        s.bolt(GAP, y, nose(y) - .195, LEFT)
    return low, high


def halves(low, high, x, path, end):
    """a handrail in two pieces that meet a little above the cut"""
    a, b = (x, FIRST, hand(FIRST)), (x, OVER, hand(OVER))
    low.tube([a, b], WOOD, 'teak', ends=(True, False))
    high.tube(np.r_[[b], path], WOOD, 'teak', ends=(False, end), at=np.hypot(a[1] - b[1], a[2] - b[2]))


def beside():
    """on the steps and the landing, at the side of the passage"""
    low, high = Parts(), Parts()
    level = LANDING + .895
    bend = AXIS[1] - (level - hand(AXIS[1])) / SLOPE  # where the slope has come to the height it keeps along the landing
    t = np.linspace(0, 1, 6)[:, None]
    a, b, c = (np.array(v) for v in ((EDGE, bend + .1, hand(bend + .1)), (EDGE, bend, level), (EDGE, bend - .1, level)))
    halves(low, high, EDGE, np.r_[a * (1 - t) ** 2 + 2 * b * t * (1 - t) + c * t ** 2, [(EDGE, 1.69, level)]], True)
    for y in RODS:
        (low if hand(y) < CUT else high).rod(EDGE, y, step(y), hand(y), True)
    for y in np.arange(RODS[-1] - .14, 1.7, -.14):
        high.rod(EDGE, y, LANDING, level, True)
    return low, high


def cuts():
    """the cut through both handrails on the opened floor"""
    s = Parts()
    y, a = AXIS[1] - (CUT - .002 - hand(AXIS[1])) / SLOPE, np.arange(17) / 16 * 2 * np.pi
    for x in (GAP, EDGE):
        q = np.c_[x + WOOD * np.cos(a), y + WOOD * np.sqrt(1 + 1 / SLOPE ** 2) * np.sin(a), np.full(17, CUT - .002)]
        t = np.stack([q[[0] * 14], q[1:-2], q[2:-1]], 1)
        s.add(t, np.broadcast_to([0, 0, 1.], t.shape).copy(), t[..., 1::-1] - [y, x], 'teak')
    return s


def passage():
    """at the open edge of the floor: under the flight the rods end at its side, from where it is high enough there is a handrail"""
    s = Parts()
    low = .93
    under = [y for y in RODS if .3 < step(y) - RISE - .09 and nose(y) - .195 < low]
    s.tube([(PASSAGE, under[-1] + .05, low), (PASSAGE, 1.69, low)], WOOD, 'teak')
    for y in under:
        s.rod(PASSAGE, y, 0, min(nose(y) - .155, low), True)
        s.bolt(PASSAGE, y, nose(y) - .195, RIGHT)
    for y in np.arange(under[-1] - .14, 1.7, -.14):
        s.rod(PASSAGE, y, 0, low, True)
    return s


def parts():
    """name, triangles (P, N, uv, material) and when they are seen: high = not when the floor is cut open, opened = only then;
    ground False = not on the ground floor. rail.up is the flight to the next storey, rail.down the one from the storey below:
    the same one again, of which every storey in the staircase shows one (rooms.js)"""
    (low, high), (low2, high2) = flight(), beside()
    up = joined(low, high)
    return [('rail.4', *joined(low, low2), {}), ('rail.4.high', *joined(high, high2), dict(high=True)), ('rail.cut', *cuts(), dict(opened=True)),
            ('rail.up', *up.turned(LANDING), dict(high=True)), ('rail.down', *up.turned(LANDING - STOREY), dict(ground=False)),
            ('rail.side', *passage(), dict(ground=False))]


def light(P, N, L):
    """light for any place and direction, from the corners P, N and the light L on the old handrail and its rods: brighter
    towards the windows, and different from side to side"""
    def terms(p, n):
        near, high = np.clip((5.7 - p[:, 1]) / 2.46, -.05, 1.15), np.clip((p[:, 2] - hand(np.clip(p[:, 1], TURN, FIRST))) / .95, -1, 0)
        return (np.c_[np.ones(len(p)), n][:, :, None] * np.c_[np.ones(len(p)), near, high][:, None]).reshape(len(p), -1)
    A, L = terms(P.reshape(-1, 3), N.reshape(-1, 3)), L.reshape(-1, 3)
    fit = np.linalg.solve(A.T @ A + np.diag([1e-6] + [.02] * (A.shape[1] - 1)) * len(A), A.T @ L)
    low, high = np.percentile(L, 4, 0), np.percentile(L, 98, 0)
    return lambda p, n: np.clip(terms(p.reshape(-1, 3), n.reshape(-1, 3)) @ fit, low, high).reshape(p.shape)
