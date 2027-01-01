"""Parked neighbours must not touch: the model puts its cars into the bays like boxes, but ours have mirrors, and the bays of the curved rows are narrow.
One car leaves the narrowest row for a free bay. Where two others come closer than a hand's breadth one of them is turned round (then a mirror has the other
one's door beside it, not its mirror), and what is still missing they give way sideways, a few centimetres each. Used where the cars are placed (cars_place.py)
and, with apply(), in the scene for the ground light; `cars_row.py <cars.json>` puts an existing list in order."""
import sys, json
import numpy as np
KINDS = ('sedan', 'suv', 'hatch')
BODY = [(-2.34, 2.22, .91, 1.08), (-2.22, 2.19, .95, 1.11), (-1.89, 2.04, .90, 1.07)]  # of each: back, front, half the width, and the same with mirrors
MIRROR = (.80, .96)   # from where to where along the car those reach out
FREE = .07            # metres between neighbours
MOVED = {(-60.347, 18.666): (-41.17, 48.94, 7.325, .3600, -.9330)}  # a car's place in the model (x, y, metres) -> its bay here, the height of the road there, and where it looks


def outline(kind):
    a, b, w, m = BODY[kind]; s = np.concatenate([np.arange(a + .25, b - .2, .1), [a + .25, b - .2]]); p = [(s, s * 0 + w), (np.array([MIRROR[0], .88, MIRROR[1]]), np.full(3, m)), (np.array([a, b]), np.full(2, w * .6))]
    s, t = (np.concatenate(v) for v in zip(*p)); return np.concatenate([np.stack([s, t], 1), np.stack([s, -t], 1)])


def gap(a, b):
    """how far two cars are apart (negative: they touch); a car = [kind, x, y, direction x, direction y]"""
    d = 9.
    for p, q in ((a, b), (b, a)):
        o = outline(p[0]); x = p[1] + p[3] * o[:, 0] - p[4] * o[:, 1] - q[1]; y = p[2] + p[4] * o[:, 0] + p[3] * o[:, 1] - q[2]; s, t = x * q[3] + y * q[4], np.abs(-x * q[4] + y * q[3]); lo, hi, w, m = BODY[q[0]]
        for lo, hi, w in ((lo, hi, w), (*MIRROR, m)): u, v = np.maximum(lo - s, s - hi), t - w; d = min(d, float(np.where((u > 0) & (v > 0), np.hypot(u, v), np.maximum(u, v)).min()))
    return d


def order(cars):
    """cars = [(kind, place, forward, up), ...], all with z up -> (place, forward, up, turned round?, metres from where it was) of each"""
    flat = lambda v: np.array(v[:2]) / np.hypot(*v[:2]); c = [[k, *p[:2], *flat(X)] for k, p, X, _ in cars]; n = len(c); turned = [False] * n; bay = {}
    for i, q in enumerate(c):
        for (x, y), new in MOVED.items():
            if np.hypot(q[1] - x, q[2] - y) < .05: bay[i] = new; q[1:] = *new[:2], *flat(new[3:])
    high = [bay[i][2] if i in bay else q[1][2] for i, q in enumerate(cars)]; near = [(i, j) for i in range(n) for j in range(i) if np.hypot(c[i][1] - c[j][1], c[i][2] - c[j][2]) < 2.7 and abs(high[i] - high[j]) < 1]
    lack = lambda: sum(max(0, .15 - gap(c[i], c[j])) ** 2 for i, j in near) + .0004 * sum(turned)
    def turn(i): c[i][3] *= -1; c[i][4] *= -1; turned[i] = not turned[i]
    now = lack()
    while True:
        best = (now, None)
        for i in sorted({k for p in near for k in p}):
            turn(i); v = lack(); turn(i)
            if v < best[0] - 1e-6: best = (v, i)
        if best[1] is None: break
        now = best[0]; turn(best[1])
    for _ in range(400):
        worst = 0
        for i, j in near:
            miss = FREE - gap(c[i], c[j])
            if miss <= 0: continue
            worst = max(worst, miss); side = np.array([-c[i][4], c[i][3]]); side *= np.sign(side @ (np.array(c[i][1:3]) - c[j][1:3]))
            for k, s in ((i, 1), (j, -1)): c[k][1] += s * side[0] * miss * .5; c[k][2] += s * side[1] * miss * .5
        if worst < .002: break
    out = []
    for i, ((k, p, X, Z), q) in enumerate(zip(cars, c)):
        p, X, Z = (np.array(v, float) for v in (p, X, Z)); d = float(np.hypot(q[1] - p[0], q[2] - p[1]))
        if i in bay: p, X, Z = np.array([q[1], q[2], high[i]]), np.array([q[3], q[4], 0.]), np.array([0., 0., 1.])
        elif turned[i] or d > 1e-4: p = np.array([q[1], q[2], p[2] - ((q[1] - p[0]) * Z[0] + (q[2] - p[1]) * Z[1]) / Z[2]]); X = -X if turned[i] else X
        out.append((p, X, Z, turned[i], d))
    print(f'parked cars: {len(bay)} in another bay, {sum(turned)} turned round, {sum(1e-3 < o[4] < 1 for o in out)} moved by up to {max([0, *(o[4] for o in out if o[4] < 1)]) * 100:.0f} cm', flush=True); return out


def apply():
    """the same in the open Blender scene"""
    import bpy; from mathutils import Matrix
    cars = [(KINDS.index(o.data.name.split('.')[0].lower()), o) for o in bpy.data.objects if o.type == 'MESH' and o.data.name.split('.')[0].lower() in KINDS and o.users_scene]; unit = lambda v: np.array(v[:3]) / np.linalg.norm(v[:3])
    for (_, o), (p, X, Z, t, d) in zip(cars, order([(k, np.array(o.matrix_world.translation), unit(o.matrix_world.col[0]), unit(o.matrix_world.col[2])) for k, o in cars])):
        if not t and d < 1e-4: continue
        s = o.matrix_world.to_scale()[0]; m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = X * s, np.cross(Z, X) * s, Z * s, p; o.matrix_world = Matrix(m.tolist())
    bpy.context.view_layer.update(); print('cars in the scene', len(cars), flush=True)


if __name__ == '__main__':
    f = sys.argv[1]; L = json.load(open(f)); z = lambda v: [v[0], -v[2], v[1]]; r = lambda v, n: [round(float(v[0]), n), round(float(v[2]), n), round(-float(v[1]), n)]
    for q, (p, X, Z, t, d) in zip(L, order([(q['kind'], z(q['at']), z(q['fwd']), z(q['up'])) for q in L])):
        if t or d > 1e-4: q.update(at=r(p, 3), fwd=r(X, 4), up=r(Z, 4)); a = q['light']; q['light'] = [a[1], a[0], a[3], a[2], *a[4:]] if t else a
    json.dump(L, open(f, 'w'))
