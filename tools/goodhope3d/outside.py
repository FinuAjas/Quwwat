"""The outside scene for working out light: building, ground, garden, trees all round, parked cars, furnished rooms."""
import bpy
import numpy as np
import lettering
from common import *
from bl import col, instances
from shell import stage

NOT_SOLID = ('lawn', 'wild', 'litter', 'tuft')  # grass is drawn as blades in the live model, so it casts nothing here
PARKED = [('SUV', 27.2, -3.2, 180, 'Grey'), ('Sedan', -4.4, -3.3, 0, 'Pearl')]


def ring(w, near=34, far=330, gap=8.0, seed=12):
    """trees on all sides, by the rules of the mockups: not on the plot, the road, the field across the road or a house.
    Returns {kind: 4x4 matrices}"""
    r = np.random.default_rng(seed)
    c = np.array([14.5, 6.])
    rad, pts = near, []
    while rad < far:
        step = gap * (1 + rad / 420)
        n = int(2 * np.pi * rad / step)
        a = np.linspace(0, 2 * np.pi, n, endpoint=False) + r.normal(0, .35 * step / rad, n)
        q = rad + r.normal(0, .35 * step, n)
        pts.append(np.c_[c[0] + q * np.cos(a), c[1] + q * np.sin(a)])
        rad += step * .9
    P = np.concatenate(pts)
    x, y = P.T
    ok = ~((x > -19) & (x < 42) & (y > -8) & (y < 27)) & ~((y > -23) & (y < -5)) & ~((y <= -23) & (y > -49) & (x > -44) & (x < 84))
    ok &= ~((np.abs(x - 107) < 40) & (y > 26) & (y < 60)) & (r.random(len(P)) < .92)
    grove = (y < -23) & (y > -75)
    old = np.array(w.trees)
    ok &= np.linalg.norm(P[:, None] - old[None], axis=-1).min(1) > 5.5
    P, grove = P[ok], grove[ok]
    kinds = ['mangoA', 'mangoB', 'mangoC', 'jackA', 'jackB', 'teakA', 'rainA', 'rainB', 'cocoA', 'cocoB', 'cocoC', 'arecaA', 'arecaB']
    p = np.array([3, 3, 3, 3, 3, 2, 3, 3, 7, 7, 6, 2, 2.])
    put = {}
    for q, i, g in zip(P, r.choice(len(kinds), len(P), p=p / p.sum()), grove):
        if g and r.random() < .72:
            i = 8 + r.integers(3)
        put.setdefault(kinds[i], []).append(w.mat(np.array([*q, -.1]), r.random() * 6.28, r.uniform(.85, 1.3), r))
    low = P[(r.random(len(P)) < np.where(grove, .95, .55)) & (np.hypot(*(P - c).T) < 130)]
    for q in low:
        put.setdefault(('shrubA', 'green', 'bananaA')[r.integers(3)], []).append(w.mat(np.array([*(q + r.normal(0, 3, 2)), -.05]), r.random() * 6.28, r.uniform(1.0, 1.9)))
    return {k: np.array(v) for k, v in put.items()}


def solid_plants(w):
    kinds = {it['what'] for it in w.info['instances'] if it['what'] != 'ground' and not it['what'].startswith(NOT_SOLID)}
    w.plants(only=kinds)


def build(rooms=True, trees=True, cars=True, light=True):
    w = stage()
    w.building()
    w.ground()
    lettering.replace()
    w.index()
    w.shot.update(camclear=0, clear=[], far=1e9)
    solid_plants(w)
    if trees:
        for name, M in ring(w).items():
            near = np.hypot(M[:, 0, 3] - 14.5, M[:, 1, 3] - 6) < 140
            instances('ring_' + name, w.F[name], M[near], col('ring'))
    if light:
        w.light()
    if rooms:
        import scenes
        scenes.rooms_behind_windows(w, flats=('LF', 'RF', 'LB', 'RB'))
    if cars:
        w.life(PARKED)
    return w


if __name__ == '__main__':  # the list of everything that grows: name -> 4x4 matrices
    w = build(rooms=False, trees=False, cars=False, light=False)
    out = {}
    for o in bpy.data.collections['plants'].objects:
        out.setdefault(o.data.name.split('.')[0], []).append(np.array(o.matrix_world))
    save('garden', **{k: np.array(v) for k, v in out.items()})
    save('ring', **ring(w))
    for k, v in sorted(load('garden').items()):
        log(k, len(v))
    log('ring', {k: len(v) for k, v in load('ring').items()})
