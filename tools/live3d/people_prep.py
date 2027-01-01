"""raw/people/*.npz -> raw/people_src.bin/.json : one entry per body, cleaned up (mockups/lib/tidy.py), with the colours of all its outfits
usage: people_prep.py [names of bodies...]"""
from live_paths import *
import json
import os
import sys

import numpy as np
from scipy.sparse import coo_matrix
from scipy.spatial import cKDTree
from tidy import Store, bordered, prepare, seam, soles, split

D = LIVE
P = D + 'raw/people/'
DRAPED = ('ab', 'hj', 'veil', 'ku', 'frock', 'sl', 'silk', 'pal', 'lehe', 'sher', 'mundu')  # clothes made by drape.py
STANDING = ('f_', 'm_', 'w_', 'k_cheer', 'k_reach', 'k_run', 'boy', 'girl', 'groom')  # the others sit
GOLD, SAND = (.41, .27, .090), (.62, .56, .48)
# borders of clothes: colour, width along the lower edge, width along the other open edges (metres)
BORDER = dict(silk=(GOLD, .065, .014), pal=(GOLD, .016, .016), lehe=(GOLD, .070, .016), veil=(GOLD, .018, .014), sher=(GOLD, .026, .012))
TRIM = dict(f_kurta=GOLD, w_push=(.50, .38, .12), c_f4A=SAND, c_f4B=SAND, s_f4=SAND, girl=(.75, .66, .50), k_swing_g=(.75, .60, .52), k_ride_g=(.72, .68, .55), k_run_g=(.62, .13, .08), k_sit_g=(.72, .62, .68), k_cheer_g=(.07, .26, .22))  # of a kurta or a frock
# shoes, whose laces and patterns are finer than the points: upper, height of the sole. The others keep their black leather
SOLE, WHITE, RED, BLUE, ROSE = (.030, .028, .026), (.50, .49, .48), (.30, .035, .030), (.030, .075, .21), (.22, .030, .060)
SHOES = dict(m_shirt=((.050, .028, .016), .022), m_stripe=((.090, .045, .022), .024), m_photo=((.075, .070, .066), .024), m_tee=((.55, .55, .56), .026), **{b: ((.070, .038, .020), .024) for b in ('s_m2', 'c_m2A', 'c_m2B')},
             **{b: (c, .018) for b, c in dict(boy=RED, s_boy=(.055, .055, .060), k_swing_b=BLUE, k_slide=WHITE, k_ride_b=(.055, .055, .060), k_run_b=(.36, .075, .020), k_sit_b=BLUE, k_cheer_b=WHITE, k_reach=RED).items()},
             **{b: (c, .016) for b, c in dict(girl=ROSE, k_swing_g=WHITE, k_ride_g=ROSE, k_run_g=WHITE, k_sit_g=(.17, .060, .20), k_cheer_g=RED).items()})
CRUMPLED = ('m_old', 'groom')  # their trousers
HEM = .080  # wide trousers end here, where they would touch the shoe
LONG = ('bride', 'f_abaya2', 'f_abaya_walk', 'f_saree1', 'f_saree2', 'm_mundu')  # they stand in clothes that reach the ground: nobody can see their feet, which only came through the hem

files = sorted(f[:-4] for f in os.listdir(P) if f.endswith('.npz'))
bases = [f for f in files if '.' not in f]
if len(sys.argv) > 1:
    bases = [b for b in bases if b in sys.argv[1:]]


def outside(v, q, n):
    """how many of the points v lie outside the cloth with the points q and normals n"""
    d, i = cKDTree(q).query(v)
    return int((((v - q[i]) * n[i]).sum(1) > -.003).sum())


class Body:
    """the points (a dict of arrays with one row per point) and triangles of a body; `colours` = how many outfits it has"""
    def __init__(s, z, albedo):
        s.q = dict(pos=z['pos'], nor=z['nor'], ao=z['ao'][:, None], alpha=z['alpha'][:, :1] if 'alpha' in z.files else np.ones((len(z['pos']), 1), 'f4'), **{f'c{i}': a for i, a in enumerate(albedo)})
        s.tri, s.mat, s.lab, s.colours = z['tri'], z['mat'], [str(l) for l in z['lab']], len(albedo)

    def parts(s, *names):
        return [q for q, l in enumerate(s.lab) if l.startswith(names) and (s.mat == q).any()]

    def points(s, part):
        return np.unique(s.tri[s.mat == part])

    def paint(s, i, c=None):
        """the colour c, or the one most of these points have"""
        for k in range(s.colours):
            s.q[f'c{k}'][i] = np.median(s.q[f'c{k}'][i], 0) if c is None else c

    def put(s, part, t, label=None):
        """other triangles for a part; with a label they become a part of their own"""
        if label:
            s.lab.append(label)
            s.tri, s.mat = np.r_[s.tri, t], np.r_[s.mat, np.full(len(t), len(s.lab) - 1)]
        else:
            s.tri, s.mat = np.r_[s.tri[s.mat != part], t], np.r_[s.mat[s.mat != part], np.full(len(t), part)]

    def split(s, part, g, values=None):
        """new points where g = 0; returns the triangles of the part and g for all points"""
        size = np.cumsum([v.shape[1] for v in s.q.values()])
        v, t = split(np.c_[np.concatenate(list(s.q.values()), 1), g], s.tri[s.mat == part], g)
        s.q = {a: x.astype('f4') for a, x in zip(s.q, np.split(v[:, :-1], size[:-1], 1))}
        return t, v[:, -1]

    def one_layer(s):
        """draped cloth has an inner copy 2.5 mm behind the outer one: drop it. Its prints are finer than the points: plain cloth"""
        for part in s.parts(*DRAPED):
            i = s.points(part)
            n = len(i) // 2
            a, b = i[:n], i[n:]
            if len(i) % 2 or abs(np.median(np.linalg.norm(s.q['pos'][a] - s.q['pos'][b], axis=1)) - .0025) > .0004:
                print('  not doubled', s.lab[part])
                continue
            if s.q['ao'][b].mean() > s.q['ao'][a].mean():
                a, b = b, a  # the outer one is the one that sees the sky, whichever way the cloth was made
            s.put(part, s.tri[(s.mat == part) & np.isin(s.tri, a).all(1)])
            s.paint(a)

    def smooth(s, part, times, above=-1):
        """takes the crumples out of a piece of cloth (above this height); its edges and its size stay (Taubin)"""
        i, t = s.points(part), s.tri[s.mat == part]
        place, w = np.unique(s.q['pos'][i].round(4), axis=0, return_inverse=True)  # points at the same place move together
        new = np.zeros(len(s.q['pos']), int)
        new[i] = w.ravel()
        t = new[t]
        e, n = np.unique(np.sort(np.r_[t[:, :2], t[:, 1:], t[:, ::2]], 1), axis=0, return_counts=True)
        e, edge = e[e[:, 0] != e[:, 1]], np.unique(e[n == 1])
        near = coo_matrix((np.ones(len(e) * 2), (e.ravel(), e[:, ::-1].ravel())), (len(place),) * 2).tocsr()
        size, p = np.maximum(near.sum(1).A1, 1)[:, None], place.astype(float)
        much = np.clip((p[:, 2:] - above) / .1, 0, 1)
        much[edge] = 0
        for f in (.5, -.53) * times:
            p += much * f * (near @ p / size - p)
        side, n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), np.zeros_like(p)
        for k in range(3):
            np.add.at(n, t[:, k], side)
        n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
        if (n[w.ravel()] * s.q['nor'][i]).sum(1).mean() < 0:
            n = -n
        s.q['pos'][i], s.q['nor'][i] = p[w.ravel()], n[w.ravel()]

    def border(s, part, colour, lower, width):
        t, size = s.tri[s.mat == part], np.cumsum([v.shape[1] for v in s.q.values()])
        v, t, edge = bordered(np.concatenate(list(s.q.values()), 1), t, lower, width)
        s.q = {a: x.astype('f4') for a, x in zip(s.q, np.split(v, size[:-1], 1))}
        s.q, t, own = seam(s.q, t, edge)
        new = (t >= own).any(1)
        s.put(part, t[~new])
        s.put(part, t[new], 'trim')
        s.paint(np.arange(own, len(s.q['pos'])), colour)

    def hems(s, cuff=None):
        """wide trousers reach down to the shoes, which were made for bare legs and would come through: both end in a straight line"""
        leg, shoe = s.parts('sl'), s.parts('shoe')
        if not leg or not shoe or (s.points(leg[0]).size and s.q['pos'][s.points(leg[0]), 2].min() > HEM):
            return
        z = lambda: s.q['pos'][:, 2]
        t, g = s.split(leg[0], z() - (cuff(s.q['pos']) if cuff else HEM))
        over = (g[t] > -1e-4).all(1)
        if cuff:  # her front shoe has no upper: the end of the trouser leg takes its place
            black = np.median(s.q['c0'][s.points(shoe[0])], 0)
            edge = g < 1e-4
            s.q, t, own = seam(s.q, t, edge)
            new = (t >= own).any(1)
            s.put(leg[0], t[~new])
            s.put(leg[0], t[new], 'shoe')
            s.paint(np.arange(own, len(z())), black)
            return
        s.put(leg[0], t[over])
        if z()[s.points(shoe[0])].max() < .10:
            t, g = s.split(shoe[0], z() - (HEM + .006))
            s.put(shoe[0], t[(g[t] < 1e-4).all(1)])


J, store = {}, Store()
for b in bases:
    z = np.load(P + b + '.npz', allow_pickle=True)
    outfits = [f for f in files if f.split('.')[0] == b]
    o = Body(z, [np.load(P + f + '.npz')['alb'] if f != b else z['alb'] for f in outfits])
    o.one_layer()
    for part in o.parts(*DRAPED):  # the small dents and crumples that the simulation left; skirts keep their pleats
        o.smooth(part, 30 if b in CRUMPLED and o.lab[part].startswith('sl') else 10, .85 if o.lab[part].startswith(('lehe', 'silk', 'mundu')) else -1)
    pos = o.q['pos']
    # feet of women who sit in a long skirt: smaller, so that the shoes stay inside it
    shoe = o.parts('shoe')
    lift = 0
    if b in ('s_f1', 's_f2', 's_f3'):
        sh, ids = o.points(shoe[0]), o.points(o.parts('ab', 'silk')[0])
        ids = ids[pos[ids][:, 2] < .25]
        was = outside(pos[sh], pos[ids], o.q['nor'][ids])
        for side in (pos[sh][:, 0] > 0, pos[sh][:, 0] <= 0):
            i = sh[side]
            m = np.array([pos[i][:, 0].mean(), pos[i][:, 1].max() - .02, .045])
            pos[i] = m + (pos[i] - m) * [.62, .55, .62]
        print('  shoe points outside the skirt', was, '->', outside(pos[sh], pos[ids], o.q['nor'][ids]))
    if b in LONG:
        cloth = o.parts('lehe', 'ab', 'silk', 'mundu')[0]
        if shoe:
            lift = max(0, -float(pos[o.points(shoe[0]), 2].min()))
            o.put(shoe[0], np.zeros((0, 3), int))
        skin = o.parts('skin')[0]
        t = o.tri[o.mat == skin]
        o.put(skin, t[(pos[t][..., 2] > .55).any(1)])
        t = np.sort(o.tri[o.mat == cloth], 1)
        e, n = np.unique(np.r_[t[:, :2], t[:, 1:], t[:, ::2]], axis=0, return_counts=True)
        low = pos[np.unique(e[n == 1]), 2]
        low = low[low < .3]
        lift = min(lift, max(0, -float(np.percentile(low, 98)) - .002))  # the hem stays on the ground all round
        print('  long clothes: feet left out, hem', low.min().round(3), 'to', low.max().round(3), 'lift', round(lift, 3))
        shoe = []
    o.hems((lambda p: np.where(p[:, 1] < -.15, .135, .100)) if b == 'w_push' else None)
    if shoe and b in SHOES:
        i = o.points(shoe[0])
        o.paint(i, np.where(soles(o.q['pos'][i], SHOES[b][1])[:, None], SOLE, SHOES[b][0]))
    for name, (colour, lower, width) in {**BORDER, **({'ku': (TRIM[b], .035, .016), 'frock': (TRIM[b], .026, .014)} if b in TRIM else {})}.items():
        for part in o.parts(name):
            o.border(part, colour, lower, width)
    if b in LONG:
        o.q['pos'][:, 2] += lift
    elif shoe and b.startswith(STANDING):  # made with bare feet on the ground: with shoes everybody is a little taller
        lift = max(0, -float(o.q['pos'][o.points(shoe[0]), 2].min()))
        o.q['pos'][:, 2] += lift
    q = o.q
    p = prepare(b, q['pos'], q['nor'], o.tri, o.mat, o.lab, q['ao'][:, 0], q['alpha'][:, 0], [q[f'c{i}'] for i in range(o.colours)], layers=1, depth=.010)
    p['kind'] = np.where(p['kind'] == 6, 6 + p['part'], p['kind']).astype('u4')  # 6 and more: pieces of clothing, each with a number of its own, so that their colours stay apart
    J[b] = {**store.body(p, outfits), 'lift': lift}  # people_bake.py lifts them in its scene as well
    print(b, 'tris', len(o.tri), '->', len(p['tri']), 'verts', len(p['pos']), 'outfits', len(outfits), {int(k): int((p['kind'] == k).sum()) for k in np.unique(p['kind'])}, flush=True)
open(D + 'raw/people_src.bin', 'wb').write(b''.join(store.parts))
json.dump(J, open(D + 'raw/people_src.json', 'w'))
