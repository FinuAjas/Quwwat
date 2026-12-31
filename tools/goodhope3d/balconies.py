"""Step 14: what one sees of the rooms from outside without looking through a window -> balconies.bin: chairs and tables on
the sit-outs, and the lobby round the lift, which one sees through the back door and from the back stairs.

The same things as in the rooms (steps 9 to 12 come first); the furniture has fewer triangles and one colour per part. One
storey is written ("floor"), and the place behind the lift, which has a door on the ground floor ("ground", "upper");
src/goodhope/shell.js puts them together on every floor and leaves out the one whose real rooms are on view.
"""
import io
import json
import subprocess

import numpy as np
from common import *
from backstairs import MATS as BACK, OLD_BAY, PASSAGE, after, carve
from interior import SIDES
from PIL import Image
from rooms_pack import soften, spread, zone
from webfile import WebFile, oct8, to_three

TRIANGLES = dict(cane=760, sidetable=220, bowl=130)
STUFF = {'cane': ('cane', 'caneseat'), 'sidetable': ('blackmetal', 'blackmetal'), 'bowl': ('bowl', 'bowl')}  # dark and light parts
CORE = {'wall': 'corewall', 'ceiling': 'corewall', 'lobbytile': 'corefloor', 'marble': 'coremarble', 'steel': 'coresteel', 'brushed': 'coresteel', 'sill': 'coredark', 'blackglass': 'coredark'}
MATS = ['cane', 'caneseat', 'blackmetal', 'bowl', 'lamp'] + sorted(set(CORE.values()))


def fewer(P, N, I, n):
    f = os.path.join(WORK, 'balcony_')
    P.astype('f4').tofile(f + 'p'), N.astype('f4').tofile(f + 'n'), I.astype('u4').tofile(f + 'i')
    json.dump([dict(position=f + 'p', normal=f + 'n', index=f + 'i', levels=[dict(triangles=n, error=.05, out=f + 'o', sloppy=True)])], open(f + 'job', 'w'))
    subprocess.run(['node', os.path.join(HERE, 'simplify.mjs'), f + 'job'], check=True)
    return np.fromfile(f + 'o', 'u4').astype(int)


def outside(name, M):
    """does this piece stand on a balcony?"""
    x, y = M[0, 3], M[1, 3]
    d = SIDES['R' if x > 14.2 else 'L']
    u, v = (29 - x if x > 14.2 else x), min(y, 15.9 - y)
    return name in TRIANGLES and 0 < x < 29 and not 12.09 < x < 16.32 and v < (1.7 if u < d['b'] + .075 else .1 if u < d['s'] - .075 else 2.76)


def core(info, d, A, S):
    """the large faces round the lifts, with the light of their corners"""
    from scipy.spatial import cKDTree
    r = load('rooms')
    P, N, m = r['P'].astype('f8'), r['N'].astype('f8'), np.array(info['mats'])[r['mat']]
    n, a = face_normals(P)
    q = (zone(P.mean(1) + n * .08) == 4) & (P[..., 1].max(1) > 9.9) & (a > .02) & np.isin(m, list(CORE))
    E = np.zeros((len(P), 3, 3))
    c, bad = A['light'][S['corner'][0]:S['corner'][1]].astype('f8').copy(), d['hid'][S['corner'][0]:S['corner'][1]]
    E[np.flatnonzero(d['rest'])] = spread(c, bad, d['P'][S['corner'][0]:S['corner'][1]])[d['inv']].reshape(-1, 3, 3)
    f = q & d['flat']  # walls and floors: the mean of the light picture round each corner
    ok = ~d['hid'][S['flat'][0]:S['flat'][1]] & A['asked'][S['flat'][0]:S['flat'][1]]
    at, no, li = d['P'][S['flat'][0]:S['flat'][1]][ok], d['N'][S['flat'][0]:S['flat'][1]][ok], A['light'][S['flat'][0]:S['flat'][1]][ok]
    i = cKDTree(np.c_[at, no]).query(np.c_[P[f].reshape(-1, 3), np.repeat(n[f], 3, 0)], k=80)[1]
    E[f] = li[i].mean(1).reshape(-1, 3, 3)
    cut = carve(P[q], [OLD_BAY, (np.array(PASSAGE[0]) - .01, np.array(PASSAGE[1]) + .1)])
    P, N, E, m = after(P[q], *cut), after(N[q], *cut), after(E[q], *cut), after(m[q], *cut[:2])
    log('lifts', len(P), 'triangles')
    return dict(P=P.reshape(-1, 3), N=N.reshape(-1, 3), L=E.reshape(-1, 3), m=np.repeat([MATS.index(CORE[k]) for k in m], 3), r=np.full(len(P) * 3, .5))


def main():
    info, d, A, S = undump('rooms'), load('rooms_points'), load('rooms_closed'), undump('rooms_sets')
    geo, uvs = load('pieces'), load('pieces_uv')
    part = lambda s: s[S['piece'][0]:S['piece'][1]]
    P, bad, who = part(d['P']), part(d['hid']) | ~part(A['asked']), d['who']
    L = soften(part(A['light']).astype('f8'), P, part(d['N']), bad, who)
    start = np.r_[0, np.cumsum(np.bincount(who))]
    meta = json.load(open(os.path.join(PUBLIC, 'rooms.json')))
    pics, where = open(os.path.join(PUBLIC, 'rooms-pictures.bin'), 'rb').read(), meta['pictures']['rooms-pictures']
    shape = {}
    for name in TRIANGLES:
        a, n = where[meta['kinds'][name]['colour']]
        im = np.asarray(Image.open(io.BytesIO(pics[a:a + n])).convert('RGB').resize((128, 128), Image.BOX), float) / 255
        uv = np.clip(uvs[name + '.uv'] if name + '.uv' in uvs else geo[name + '.uv'], 0, 1)
        c = im[np.minimum((uv[:, 1] * 128).astype(int), 127), np.minimum((uv[:, 0] * 128).astype(int), 127)] ** 2.2
        I = fewer(geo[name + '.P'], geo[name + '.N'], geo[name + '.I'], TRIANGLES[name])
        t = c[I].reshape(-1, 3, 3).mean(1)
        light = t.mean(1) > .30
        log(name, len(geo[name + '.I']) // 3, '->', len(I) // 3, 'triangles; colours', *(np.round(t[k].mean(0), 3) if k.any() else '-' for k in (~light, light)))
        shape[name] = I, light
    rows = {k: [] for k in ('P', 'N', 'L', 'm', 'r')}
    for i, (name, M) in enumerate(info['items']):
        M = np.array(M)
        if not outside(name, M):
            continue
        I, light = shape[name]
        a, b = start[i], start[i + 1]
        l = spread(L[a:b].copy(), bad[a:b], P[a:b])
        rows['P'].append(geo[name + '.P'][I] @ M[:3, :3].T + M[:3, 3])
        n = geo[name + '.N'][I] @ np.linalg.inv(M[:3, :3])
        rows['N'].append(n / np.linalg.norm(n, axis=1, keepdims=True))
        rows['L'].append(l[I])
        rows['m'].append(np.repeat(np.where(light, MATS.index(STUFF[name][1]), MATS.index(STUFF[name][0])), 3))
        rows['r'].append(np.full(len(I), (i * .37) % 1))
    for k, v in core(info, d, A, S).items():
        rows[k].append(v)
    parts, bay = dict(floor={k: np.concatenate(v) for k, v in rows.items()}), load('backbay')
    look = np.array([MATS.index(dict(CORE, white='corewall', down='lamp').get(m, 'corewall')) for m in BACK])
    for end in ('upper', 'ground'):  # behind the lift: a door on the ground floor, the glass front further up
        q = {k: np.concatenate([bay[f'{end}.{k}'], bay[f'{end}.passage.{k}']]) for k in ('P', 'N', 'mat', 'light')}
        parts[end] = dict(P=q['P'].reshape(-1, 3), N=q['N'].reshape(-1, 3), L=q['light'].reshape(-1, 3), m=np.repeat(look[q['mat']], 3), r=np.full(q['mat'].size * 3, .5))
    out, all_ = WebFile('balconies'), np.concatenate([to_three(r['P']) for r in parts.values()])
    mid = np.round((all_.min(0) + all_.max(0)) / 2, 2)
    for name, r in parts.items():
        p = to_three(r['P'])
        out.mesh(name, dict(position=(np.round((p - mid) / .0005), 'i2'), info=(np.c_[oct8(to_three(r['N'])), r['m'], np.round(r['r'] * 127)], 'i1'), light=(np.round(np.sqrt(np.clip(np.c_[r['L'], np.zeros(len(p))] / 3, 0, 1)) * 255), 'u1', True)), scale=.0005, middle=mid.tolist())
    out.meta = dict(materials=MATS)
    out.write()


if __name__ == '__main__':
    main()
