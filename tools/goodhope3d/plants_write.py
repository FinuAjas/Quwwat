"""The last part of step 5: public/goodhope3d/plants (first third of every leaf list, stems, places) and plants-more (the rest)."""
import numpy as np
from common import *
from plants_pack import FOLD, KINDS, LEAF, SOLID
from webfile import WebFile, oct8, to_three

FIRST, MAX = .36, 3.  # share of the leaves in the first file; brightest light that can be stored (square root)
root = lambda v, top: np.sqrt(np.clip(v / top, 0, 1)) * 255
GREY = np.array([.25, .6, .15])


def main():
    d, own, pl = load('plants'), load('plants_own'), load('plants_place')
    a, b = WebFile('plants'), WebFile('plants-more')
    kinds, names = {}, list(pl['who'])
    for name in KINDS:
        info = dict(solid=[])
        pos = np.concatenate([d[k].reshape(-1, 3) for k in (f'{name}.foot', f'{name}.tip', f'{name}.sP') if k in d])
        scale = float(np.abs(pos).max() / 32000)
        info['scale'] = scale
        info['ball'] = [round(float(v), 3) for v in (*to_three((pos.max(0) + pos.min(0)) / 2), np.linalg.norm(pos - (pos.max(0) + pos.min(0)) / 2, axis=1).max())]
        if f'{name}.foot' in d:
            foot, mid, tip, side = (to_three(d[f'{name}.{k}']) for k in ('foot', 'middle', 'tip', 'side'))
            L = own[f'{name}.leaf']
            reach, wide = float(np.abs(np.r_[mid - foot, tip - foot]).max()), float(np.abs(side).max())
            info.update(reach=reach, wide=wide, light=1.2, scatter=max(.05, float(np.percentile(L[:, 6:] @ GREY, 99.5))))
            grey = L[:, :3] @ GREY
            info['tint'] = [round(float(v), 3) for v in (L[:, :3].mean(0) + L[:, 3:6].mean(0)) / ((L[:, :3] + L[:, 3:6]) @ GREY).mean()]
            info['glow'] = [round(float(v), 3) for v in L[:, 6:].mean(0) / (L[:, 6:] @ GREY).mean()]
            what = d[f'{name}.mat'].astype(int) * 16 + d[f'{name}.points'].astype(int)
            rows = dict(foot=np.round(foot / scale), bend=np.c_[np.round((mid - foot) / reach * 127), d[f'{name}.r'] * 127], tip=np.c_[np.round((tip - foot) / reach * 127), np.zeros(len(foot))],
                        side=np.c_[np.round(side / wide * 127), np.zeros(len(foot))], light=np.c_[root(grey, 1.2), root(L[:, 3:6] @ GREY, 1.2), root(L[:, 6:] @ GREY, info['scatter']), what])
            kind = dict(foot='i2', bend='i1', tip='i1', side='i1', light='u1')
            k = int(np.ceil(len(foot) * FIRST))
            for f, s in ((a, slice(None, k)), (b, slice(k, None))):
                f.raw('leaf.' + name, {q: (v[s], kind[q]) for q, v in rows.items()})
            info['leaves'] = len(foot)
            if name in FOLD:
                info.update(fold=FOLD[name], rim=[round(float(v), 3) for v in own[f'{name}.rim']])
        if f'{name}.sP' in d:
            P, N, M, L = to_three(d[f'{name}.sP']), to_three(d[f'{name}.sN']), d[f'{name}.sM'], own[f'{name}.solid']
            for i in range(3):
                t = d[f'{name}.s{i}']
                if not len(t):
                    info['solid'].append(None)
                    continue
                f = t.ravel()
                a.mesh(f'solid.{name}.{i}', dict(at=(np.c_[np.round(P / scale), M][f], 'i2'), dir=(oct8(N)[f], 'i1'), light=(np.c_[root(L[:, :3] @ GREY, 1.2), root(L[:, 3:] @ GREY, 1.2)][f], 'u1')))
                info['solid'].append(len(t))
        q = [i for i, n in enumerate(names) if n == name]
        if not q:
            continue
        C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])
        M4 = pl['M'][q]
        R, T = C @ M4[:, :3, :3] @ C.T, M4[:, :3, 3] @ C.T
        a.raw('place.' + name, dict(m=(np.concatenate([R, T[:, :, None]], 2).reshape(-1, 12), 'f4'), cube=(np.c_[root(pl['cube'][q].reshape(-1, 18), MAX), pl['sun'][q] * 255, np.zeros(len(q))], 'u1')))
        kinds[name] = info
    mats = {m: dict(ramp=[[s[0], *s[1]] for s in v[0]], through=v[1], thin=v[2], rough=v[3]) for m, v in LEAF.items()}
    a.meta = dict(kinds=kinds, leaf=mats, leafs=list(LEAF), solid=[*SOLID, *LEAF], colour={k: v for k, v in SOLID.items()}, light=MAX, first=FIRST)
    a.write()
    b.write()
    # the cars: two parked ones, and the average of a few places on the road for the moving ones; order of cars.js: front, back, left, right, top, bottom of the car
    c = undump('cars_place')  # south, north, west, east, up, down
    turn = lambda v, o: [[round(float(x), 4) for x in v[i]] for i in o]
    road = np.mean([c[k] for k in ('road0', 'road1', 'road2', 'road3')], 0)
    parked = [dict(kind=1, paint=7, at=[27.2, 0, 3.2], fwd=[-1, 0, 0], up=[0, 1, 0], light=turn(c['suv'], (2, 3, 0, 1, 4, 5))),
              dict(kind=0, paint=0, at=[-4.4, 0, 3.3], fwd=[1, 0, 0], up=[0, 1, 0], light=turn(c['sedan'], (3, 2, 1, 0, 4, 5)))]
    json.dump(dict(parked=parked, road=turn(road, (3, 2, 1, 0, 4, 5))), open(os.path.join(PUBLIC, 'cars.json'), 'w'))
    log({f: os.path.getsize(os.path.join(PUBLIC, f)) // 1024 for f in os.listdir(PUBLIC) if f.startswith('plants')}, 'KB')
