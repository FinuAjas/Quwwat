"""Step 12: the furnished floor with its light -> public/goodhope3d/rooms.bin, rooms.json, rooms-light.webp, rooms-open.webp.

Light is stored as brightness of a white wall. In the pictures every flat area has a brightness of its own that counts as
white, so dark rooms keep fine steps; lists hold a common exponent as the fourth byte."""
import json
import os
import subprocess

import numpy as np
from PIL import Image
import charts
from common import *
from webfile import WebFile, oct8, to_three

HERE = os.path.dirname(os.path.abspath(__file__))
WIDTH = 2048
THIN = ('linen', 'sheer', 'greencloth', 'ochrecloth')
GLASS = ('glass', 'frost', 'mirror')
X0, X1, MID = 12.17, 16.24, 7.95


def zone(P):
    """0-3: flats A-D (front left, front right, back left, back right), 4: lobby and stairs, with its side of the flats' doors"""
    x, y = P[..., 0], P[..., 1]
    door = ((np.abs(y - MID) < 1.12) & (P[..., 2] < 2.3)) * .135
    return np.where((x > X0 - door) & (x < X1 + door), 4, (x >= X1) * 1 + (y > MID) * 2)


def rgbe(E):
    m = np.maximum(E.max(-1), 1e-6)
    e = np.ceil(np.log2(m))
    return np.c_[np.clip(np.round(E / 2. ** e[:, None] * 255), 0, 255), np.clip(e + 128, 0, 255)]


def spread(E, bad, P):
    """places inside something take the light of the nearest open ones"""
    from scipy.spatial import cKDTree
    if bad.any() and not bad.all():
        d, i = cKDTree(P[~bad]).query(P[bad], k=3)
        w = 1 / (d + .01) ** 2
        E[bad] = (E[~bad][i] * w[..., None]).sum(1) / w.sum(1)[:, None]
    return E


def soften(E, P, N, bad, group=None, reach=.09, times=2):
    """averages the light of neighbouring corners that face the same way, but not across the edge of a shadow"""
    from scipy.spatial import cKDTree
    good = np.flatnonzero(~bad)
    if len(good) < 40:
        return E
    p, n, g = P[good], N[good], group[good] if group is not None else np.zeros(len(good), int)
    dist, i = cKDTree(np.c_[p, g * 9.]).query(np.c_[p, g * 9.], k=32, distance_upper_bound=reach)
    none = i == len(good)
    i[none] = 0
    w0 = np.exp(-dist.clip(0, 1) ** 2 / (.5 * reach * reach)) * np.clip((n[:, None] * n[i]).sum(-1), 0, 1) ** 6 * ~none
    out = E.copy()
    for _ in range(times):
        e = out[good]
        l = np.log(e.sum(1) + 2e-3)
        w = w0 * np.exp(-((l[:, None] - l[i]) / .9) ** 2)
        out[good] = (e[i] * w[..., None]).sum(1) / w.sum(1)[:, None]
    return out


def picture(d, L, light, asked, name, half, quality):
    """the light picture; returns for every area what counts as white"""
    import denoise
    a, b = undump('rooms_sets')['flat']
    n = len(L['used'])
    E, ok = np.zeros((n, 3)), L['used'].copy()
    E[L['used']] = light[a:b]
    ok[L['used']] &= ~d['hid'][a:b] & asked[a:b]
    E = denoise.clean(L, E, ok)
    k = len(L['size'])
    own = L['own']
    top = np.full(k, 1e-3)
    np.maximum.at(top, own[ok], E[ok].max(1))
    p99 = np.array([np.percentile(v, 99.7) if len(v) else 1e-3 for v in np.split(E.max(1)[np.argsort(own, kind='stable')], np.cumsum(np.bincount(own, minlength=k))[:-1])])
    white = np.minimum(top, p99 * 1.25).clip(2e-3)
    im = charts.picture(L, np.sqrt(np.clip(E / white[own][:, None], 0, 1)), WIDTH)
    out = Image.fromarray((np.clip(im + (np.random.default_rng(2).random(im.shape[:2])[..., None] - .5) / 255, 0, 1) * 255 + .5).astype('u1'))
    if half:
        out = out.resize((WIDTH // 2, im.shape[0] // 2), Image.BOX)
    out.save(os.path.join(PUBLIC, name + '.webp'), quality=quality, method=6)
    out.resize((out.width // 2, out.height // 2), Image.BOX).save(os.path.join(PUBLIC, name + '-small.webp'), quality=quality - 4, method=6)
    log(name, out.size, os.path.getsize(os.path.join(PUBLIC, name + '.webp')) // 1024, 'KB')
    return white, im.shape[0]


def main():
    d, info, r = load('rooms_points'), undump('rooms'), load('rooms')
    L = {k[2:]: v for k, v in d.items() if k.startswith('L_')}
    L['height'] = int(L['height'])
    S = undump('rooms_sets')
    A = load('rooms_closed')
    try:
        B = load('rooms_opened')
    except FileNotFoundError:
        B = dict(light=A['light'], asked=A['asked'])
        log('no light yet for the opened floor')
    whiteA, H = picture(d, L, A['light'], A['asked'], 'rooms-light', False, 84)
    whiteB, _ = picture(d, L, B['light'], B['asked'], 'rooms-open', True, 82)
    part = lambda s, k: s[S[k][0]:S[k][1]]
    mats, P, N = info['mats'], r['P'].astype('f8'), r['N'].astype('f8')
    mat = np.array(mats)[r['mat']]
    out = WebFile('rooms')
    n, _ = face_normals(P)
    z = zone(P.mean(1) + n * .08)

    # light of corners and cloth
    inv = d['inv']
    pts = part(d['P'], 'corner')
    e = {}
    for key, s in (('A', A), ('B', B)):
        c, bad = part(s['light'], 'corner').astype('f8').copy(), part(d['hid'], 'corner') | ~part(s['asked'], 'corner')
        bk, badk = part(s['light'], 'back').astype('f8').copy(), part(d['hid'], 'back') | ~part(s['asked'], 'back')
        back = np.zeros_like(c)
        c, bk = soften(c, pts, part(d['N'], 'corner'), bad), soften(bk, part(d['P'], 'back'), part(d['N'], 'back'), badk)
        back[d['is_thin']] = spread(bk, badk, part(d['P'], 'back'))
        e[key], e[key + 'back'] = spread(c, bad, pts)[inv], back[inv]
    rest = np.flatnonzero(d['rest'])
    own = np.full(len(P), -1)
    own[d['flat']] = np.arange(int(d['flat'].sum()))
    isl = np.full(len(P), -1)
    chart = np.unique(charts.islands(P)[d['flat']], return_inverse=True)[1].ravel()
    isl[d['flat']] = chart
    corner = np.zeros((len(P), 3, 2))
    corner[d['flat']] = L['corner'] / [WIDTH, H]
    light = {k: np.zeros((len(P), 3, 3)) for k in e}
    for k in e:
        light[k][rest] = e[k].reshape(-1, 3, 3)
    # faces that reach beyond the light picture end at its border
    flat = d['flat'].copy()
    w = np.flatnonzero(flat)
    out_, of, c2, P2, N2, uv2 = charts.inside(corner[w] * [WIDTH, H], WIDTH, H, P[w], N[w], r['uv'][w].astype('f8'))
    flat[w[out_]] = False
    of = w[of]
    P, N, corner = np.concatenate([P, P2]), np.concatenate([N, N2]), np.concatenate([corner, c2 / [WIDTH, H]])
    mat, isl, z, flat = np.r_[mat, mat[of]], np.r_[isl, isl[of]], np.r_[z, z[of]], np.r_[flat, np.ones(len(of), bool)]
    r = dict(uv=np.concatenate([r['uv'], uv2]), mat=np.r_[r['mat'], r['mat'][of]], r=np.r_[r['r'], r['r'][of]])
    gone = np.r_[np.isin(np.arange(len(d['flat'])), w[out_]), np.zeros(len(of), bool)]
    light = {k: np.concatenate([v, np.zeros((len(of), 3, 3))]) for k, v in light.items()}
    log(len(out_), 'faces cut at the border of the light picture')
    STEP = .0005
    glass, thin = np.isin(mat, GLASS), np.isin(mat, THIN)
    for q in range(5):
        for kind, sel in (('flat', flat), ('cloth', thin & ~flat), ('glass', glass), ('corner', ~flat & ~thin & ~glass)):
            s = sel & (z == q) & ~gone
            if not s.any():
                continue
            p3, n3 = to_three(P[s].reshape(-1, 3)), to_three(N[s].reshape(-1, 3))
            mid = np.round((p3.min(0) + p3.max(0)) / 2, 2)
            streams = dict(position=(np.round((p3 - mid) / STEP), 'i2'), info=(np.c_[oct8(n3), np.repeat(r['mat'][s], 3), np.round(np.repeat(r['r'][s], 3) * 127)], 'i1'))
            if kind != 'glass':
                streams['uv'] = (np.round(((r['uv'][s].reshape(-1, 2) + 32) % 64 - 32) * 512), 'i2')
            f = lambda k: (rgbe(light[k][s].reshape(-1, 3)), 'u1')
            if kind == 'flat':
                w = isl[s]
                streams['lightUv'] = (np.c_[np.round(corner[s].reshape(-1, 2) * 65535), np.repeat(np.stack([whiteA[w], whiteB[w]], -1) / 8 * 65535, 3, 0).round()], 'u2', True)
            elif kind == 'corner':
                streams['light'], streams['open'] = f('A'), f('B')
            elif kind == 'cloth':
                streams['light'], streams['back'], streams['open'] = f('A'), f('Aback'), (rgbe((light['B'][s] + light['Bback'][s]).reshape(-1, 3) / 2), 'u1')
            out.mesh(f'{kind}.{q}', streams, scale=STEP, middle=mid.tolist(), kind=kind, zone=q)

    # furniture: each piece once, in a good order
    geo, uv, look = load('pieces'), load('pieces_uv'), load('pieces_look')
    pics = undump('pictures')
    names = sorted({k.split('.')[0] for k in geo})
    jobs = []
    for name in names:
        f = os.path.join(WORK, 'order_' + name)
        geo[name + '.I'].astype('u4').tofile(f + '.src')
        jobs.append(dict(index=f + '.src', out=f))
    json.dump(jobs, open(os.path.join(WORK, 'order.json'), 'w'))
    subprocess.run(['node', os.path.join(HERE, 'reorder.mjs'), os.path.join(WORK, 'order.json')], check=True)
    order, kinds = {}, {}
    for name, j in zip(names, jobs):
        I, m = np.fromfile(j['out'] + '.i', 'u4'), np.fromfile(j['out'] + '.m', 'u4').astype('i8')
        old = np.zeros(len(m), 'i8')
        old[m] = np.arange(len(m))  # new corner -> old corner
        order[name] = old
        for e_ in ('.src', '.i', '.m'):
            os.remove(j['out'] + e_)
        p3 = to_three(geo[name + '.P'][old].astype('f8'))
        mid = (p3.min(0) + p3.max(0)) / 2
        step = float(np.abs(p3 - mid).max() / 32000)
        s = dict(position=(np.round((p3 - mid) / step), 'i2'), normal=(oct8(to_three(geo[name + '.N'][old])), 'i1', True))
        plant = name + '.C' in geo
        if plant:
            s['tint'] = (np.round(np.sqrt(np.clip(geo[name + '.C'][old], 0, 1)) * 255), 'u1', True)
        else:
            k = name + '.uv'
            s['uv'] = (np.round(np.clip(uv[k] if k in uv else geo[k], 0, 1)[old] * 65535), 'u2', True)
            s['look'] = (look[name][old], 'u1', True)
        out.mesh('piece.' + name, s, index=I, scale=step, middle=mid.round(5).tolist(), fixed=True)
        t = pics['pieces'].get(name, {})
        kinds[name] = dict(plant=plant, **{q: t[q] for q in ('colour', 'relief') if q in t})
    who, items, first, at = d['who'], [], [], 0
    fA, fB = [], []
    pP = part(d['P'], 'piece')
    lA, lB = part(A['light'], 'piece').astype('f8').copy(), part(B['light'], 'piece').astype('f8').copy()
    badA, badB = part(d['hid'], 'piece') | ~part(A['asked'], 'piece'), part(d['hid'], 'piece') | ~part(B['asked'], 'piece')
    leafy = d['leafy']
    for l, s, bad in ((lA, A, badA), (lB, B, badB)):  # leaves: the mean of both sides
        u, b2 = part(s['light'], 'under'), part(d['hid'], 'under') | ~part(s['asked'], 'under')
        w1, w2 = (~bad[leafy]).astype(float)[:, None], (~b2).astype(float)[:, None]
        l[leafy] = (l[leafy] * w1 + u * w2) / np.maximum(w1 + w2, 1e-6)
        bad[leafy] = (w1 + w2)[:, 0] == 0
    lA, lB = (soften(l, pP, part(d['N'], 'piece'), b, who) for l, b in ((lA, badA), (lB, badB)))
    start = np.r_[0, np.cumsum(np.bincount(who))]
    T = np.array([[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1.]])  # Blender -> three.js axes
    for i, (name, M) in enumerate(info['items']):
        a, b = start[i], start[i + 1]
        o = order[name]
        for l, bad, to in ((lA, badA, fA), (lB, badB, fB)):
            v = l[a:b].copy()
            to.append(rgbe(spread(v, bad[a:b], pP[a:b])[o]))
        M3 = T @ np.array(M) @ T.T
        items.append(dict(name=name, zone=int(zone(np.array(M)[:3, 3])), low=bool(info['low'][i]), first=int(at), m=np.round(M3[:3].ravel(), 5).tolist()))
        at += b - a
    out.raw('lightA', dict(l=(np.concatenate(fA), 'u1')))
    out.raw('lightB', dict(l=(np.concatenate(fB), 'u1')))
    out.meta = dict(materials=mats, picture=[WIDTH, int(H)], white=8, kinds=kinds, items=items, pictures=pics['files'])
    out.write()
    size = os.path.getsize(os.path.join(PUBLIC, 'rooms.bin'))
    log('rooms.bin', size // 1024, 'KB', {k: sum(m['indices'] for m in out.meshes if m['name'].startswith(k)) // 3 for k in ('flat', 'corner', 'cloth', 'glass', 'piece')})


if __name__ == '__main__':
    main()
