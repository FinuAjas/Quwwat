"""Low plants keep clear of the benches. The model lets its hedges and shrubs grow right where the benches stand, and from close by one sees
branches come through seat and backrest. A plant that reaches into a bench steps aside or back, whichever is shorter; a hedge is cut slimmer
there as well, so that the bench gets its niche. A shrub that would have to go further than FAR gives way altogether.
Works on the objects of the scene (bake_world.py build), before any light is measured."""
import bpy, numpy as np, site_io
from mathutils import Matrix
LOW = ('hedgeA', 'hedgeB', 'shrubA', 'shrubB', 'bougA', 'bougB', 'bedA', 'bedB')
LONG, BACK, FRONT, FAR, SLIM = .93, .40, .38, (.5, .75), .68   # half a bench, what it takes up behind and in front of its middle; the longest step back (there may be a wall) and aside, in metres; depth of a hedge behind a bench


def seats():
    """Middle, direction of the seat and direction it faces, for every bench."""
    for o in site_io.load():
        if o['name'] in ('Benches', 'Garden_Benches'):
            for m in site_io.to_z(o['M']): a = m[:2, 0] / np.linalg.norm(m[:2, 0]); yield m[:3, 3], a, np.array([a[1], -a[0]])


def points(me, cache={}):
    if me.name not in cache: v = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', v); cache[me.name] = v.reshape(-1, 3)[:: max(1, len(me.vertices) // 4000)]
    return cache[me.name]


def clear():
    """Returns {name of the object: its new matrix, or None where it has been taken out}."""
    done = {}; plants = [o for o in bpy.data.collections['trees'].objects if o.data.name.split('.')[0] in LOW]
    for c, a, f in seats():
        for o in plants:
            M = np.array(o.matrix_world); d = M[:3, 3] - c
            if o.name in done and done[o.name] is None or np.hypot(*d[:2]) > 3.2 or abs(d[2]) > .6: continue
            def reach(M):
                """How far the plant has to go back, or aside, to leave the bench free (0 = it does not touch it)."""
                p = points(o.data) @ M[:3, :3].T + M[:3, 3] - c; p = p[(p[:, 2] > .04) & (p[:, 2] < 1.)]; x, y = p[:, :2] @ a, p[:, :2] @ f; q = (np.abs(x) < LONG) & (y > -BACK) & (y < FRONT)
                if q.sum() < 4: return 0., 0.
                side = np.sign(M[:2, 3] @ a - c[:2] @ a) or 1.; return max(0., y[np.abs(x) < LONG].max() + BACK), LONG - (x * side)[(y > -BACK) & (y < FRONT)].min()
            back, aside = reach(M)
            if not back: continue
            if o.data.name.startswith('hedge') and aside > .25: M[:3, 1] *= SLIM; back, aside = reach(M)[0], 9.   # its depth is along its own y
            step = min((x, i) for i, x in enumerate((back, aside)) if x <= FAR[i]) if back <= FAR[0] or aside <= FAR[1] else None
            if not step: done[o.name] = None; continue
            M[:2, 3] += a * (np.sign(d[:2] @ a) or 1.) * aside if step[1] else -f * back
            o.matrix_world = Matrix(M.tolist()); done[o.name] = M
    for n, M in done.items():
        if M is None: bpy.data.objects.remove(bpy.data.objects[n])
    print('plants at the benches: moved', sum(M is not None for M in done.values()), 'taken out', sum(M is None for M in done.values()), flush=True); return done
