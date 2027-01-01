"""Step 3: building and ground with their light -> public/goodhope3d/shell.bin, shell.json and the light pictures."""
import sys

import numpy as np
from PIL import Image
from common import *
import backstairs
import charts
import denoise
import halves
from webfile import WebFile, oct8, to_three

LMAX = 3.  # brightest light that is stored (at the corners of small parts and on the ground as a square root)
SHADE = .02  # the light picture stores brightness on a curve that has as many steps for the shade as for the sunny side
TONES = 1.5  # shares of red and blue are stored this many times larger
WIDTH = 2048
MATS = ['white', 'ochre', 'slate', 'greywall', 'soffit', 'tan', 'concrete', 'coping', 'kerb', 'bwall', 'house', 'brick', 'floor', 'path', 'nameplate',  # flat, painted or tiled
        'slat', 'batten', 'black', 'frame', 'plastic', 'darkglass', 'steel', 'alloy', 'gold', 'chrome', 'letters', 'fabric', 'pot', 'terra', 'rubber', 'lamp',  # small parts
        'step',  # the back stairs
        'glass', 'smoke', 'blueglass',  # one sees through or a mirror
        'asphalt', 'drive', 'paving', 'soil', 'verge', 'line']  # level ground
GLASS = ('glass', 'smoke', 'blueglass')
WALLS = ('white', 'tan', 'ochre', 'greywall', 'soffit', 'slate', 'concrete', 'brick', 'floor', 'path', 'step')
BACK, HALVES = (os.path.join(WORK, k + '.npz') for k in ('backstairs', 'halves'))  # not there yet when this step runs for the first time


def short(names):
    return [n.replace('gh_', '').split('.')[0] for n in names]


def picture(name, im, quality):
    path = os.path.join(PUBLIC, name + '.webp')
    Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype('u1')).convert('RGB').save(path, quality=quality, method=6)
    log(name, im.shape[1], 'x', im.shape[0], os.path.getsize(path) // 1024, 'KB')


def load_part(part):
    d, names = load('shell_' + part), short(undump('shell_' + part))
    a = load('light_' + part)
    L = {k[2:]: v for k, v in a.items() if k.startswith('L_')}
    L['height'] = int(L['height'])
    b, c = load(f'baked_{part}.flat'), load(f'baked_{part}.corner')
    back = part == 'building' and os.path.exists(BACK)
    if back:  # round the back stairs the light was worked out again
        q = load('backstairs')
        for k, v in (('flat', b), ('corner', c)):
            v['light'][q[k + '.at']], v['hid'][q[k + '.at']] = q[k + '.light'], q[k + '.hid']
    E, ok = np.zeros((len(L['used']), 3), 'f4'), L['used'].copy()
    E[L['used']] = b['light']
    ok[L['used']] &= ~b['hid']
    area = np.unique(charts.islands(d['P'].astype('f8'))[a['flat']], return_inverse=True)[1].ravel()  # as in shell_light.py
    if part == 'building' and os.path.exists(HALVES):  # halves of walls that step 1 had left out
        q = load('halves')
        k, n = q['at'], len(q['area'])
        L['used'][k], L['pos'][k], E[k], ok[k] = True, q['pos'], q['light'], ~q['hid']
        d = {key: np.concatenate([d[key], q[key].astype(d[key].dtype)]) for key in ('P', 'N', 'mat', 'r', 'js', 'part')}
        a.update({key: np.r_[a[key], np.full(n, key == 'flat')] for key in ('flat', 'rest', 'level')})
        L['corner'], area = np.concatenate([L['corner'], q['corner']]), np.r_[area, q['area']]
    light = denoise.clean(L, E, ok, dark=(.06, .03))
    L = charts.apart(L, area, WIDTH)
    w = np.flatnonzero(a['flat'])
    over, of, corner, *cut = charts.within(L, area, d['P'][w], d['N'][w], d['js'][w])
    log(part, len(over), 'faces cut along the border of what can be seen of them, into', len(of))
    stay = np.setdiff1d(np.arange(len(w)), over)
    L['corner'], area = np.concatenate([L['corner'][stay], corner]), np.r_[area[stay], area[of]]
    keep, more = np.r_[w[stay], w[of]], [np.concatenate([d[k][w[stay]], v.astype(d[k].dtype)]) for k, v in zip(('P', 'N', 'js'), cut)]
    other = np.flatnonzero(~a['flat'])  # the flat faces first
    d = dict({k: d[k][np.r_[keep, other]] for k in ('mat', 'r', 'part')}, **{k: np.concatenate([v, d[k][other]]) for k, v in zip(('P', 'N', 'js'), more)})
    kind = {k: np.r_[np.full(len(keep), k == 'flat'), a[k][other]] for k in ('flat', 'rest', 'level')}
    # corners inside a wall take the light of the open corners of the same part, or of the triangle's others
    e, hid = c['light'].astype('f8'), c['hid']
    inv = a['inv'].reshape(-1, 3)
    mat = np.array([MATS.index(n) for n in names])[d['mat']]
    p = dict(storey=np.full(len(mat), -1), P=d['P'].astype('f8'), N=d['N'], mat=mat, r=d['r'], js=d['js'], part=d['part'], **kind, L=L, area=area, light=light, e=e, hid=hid, inv=inv)
    if part == 'building':
        p = with_rest(p)
    return with_back(p) if back else p


def add(p, d, mat, light, hid):
    """more faces that carry their light at the corners"""
    n, k = len(d['P']), len(p['e'])
    yes = np.ones(n, bool)
    more = dict(storey=np.full(n, -1), P=d['P'].astype('f8'), N=d['N'], mat=mat, r=np.full(n, .5), js=np.zeros((n, *p['js'].shape[1:])), part=np.full(n, p['part'].max() + 1), flat=~yes, rest=yes, level=~yes, e=light.reshape(-1, 3), hid=hid.ravel(), inv=k + np.arange(3 * n).reshape(-1, 3))
    more.update({key: v for key, v in d.items() if key in ('storey', 'r', 'js', 'part')})
    return dict(p, **{key: np.concatenate([p[key], np.asarray(v).astype(p[key].dtype)]) for key, v in more.items()})


def cut(p, gone, of, w):
    """takes faces away and, if they were cut into pieces, adds these: what backstairs.carve returns"""
    flat, rest = p['flat'], p['rest']
    at, row = np.cumsum(flat) - 1, np.cumsum(rest) - 1  # numbers among the flat faces, among those with light at the corners
    split = lambda v, kind, no, shares=None: backstairs.after(v, no[gone[kind[gone]]], no[of[kind[of]]], shares if shares is None else shares[kind[of]])
    old, n = p['inv'][row[of[rest[of]]]], int(rest[of].sum())
    inv = np.concatenate([backstairs.after(p['inv'], row[gone[rest[gone]]], np.zeros(0, int)), len(p['e']) + np.arange(3 * n).reshape(-1, 3)])
    mix = lambda v: np.einsum('tcs,ts...->tc...', w[rest[of]], v[old])
    return dict(p, L=dict(p['L'], corner=split(p['L']['corner'], flat, at, w)), area=split(p['area'], flat, at), inv=inv, e=np.concatenate([p['e'], mix(p['e']).reshape(-1, 3)]), hid=np.r_[p['hid'], mix(p['hid'].astype(float)).ravel() > .5],
                **{k: backstairs.after(p[k], gone, of) for k in ('storey', 'mat', 'r', 'part', 'flat', 'rest', 'level')}, **{k: backstairs.after(p[k], gone, of, w) for k in ('P', 'N', 'js')})


def with_rest(p):
    """adds the faces of shell_rest.py. The small ones that step 1 missed take the light of the nearest places that face the same way"""
    try:
        q = load('shell_rest')
    except FileNotFoundError:
        log('small faces that step 1 missed are not there yet')
        return p
    half = load('halves') if os.path.exists(HALVES) else None
    if half is not None:  # these have a place in the light picture
        q = {k: np.delete(v, half['join'], 0) for k, v in q.items()}
    closed = q['light'].max(2) < .004  # a corner inside a wall
    t, place = q['turned'], halves.place
    right = dict(zip(place(q['P'][t]), q['N'][t][:, 0]))
    for k in place(half['stay']) if half is not None else ():
        right.pop(k)
    wrong = np.array([i for i, k in enumerate(place(p['P'])) if k in right and right[k] @ p['N'][i, 0] < 0], int)
    p = cut(p, wrong, np.zeros(0, int), np.zeros((0, 3, 3)))
    log('faces added', len(q['P']), 'of these with their own light', int(q['known'].sum()), 'in place of one that is inside out', len(wrong))
    p = add(p, q, np.array([MATS.index(m) for m in short(undump('raw_building'))])[q['mat']], q['light'], closed | ~q['known'][:, None])
    if half is None:
        return p
    gone = np.any([halves.inside(p['P'], p['N'], *c[:3], c[4]) & (p['mat'] == MATS.index(c[3])) for c in halves.CELLS], 0)
    p = cut(p, np.flatnonzero(gone), np.zeros(0, int), np.zeros((0, 3, 3)))
    log('faces made anew in cells', int(gone.sum()), 'into', len(half['cellP']))
    return add(p, dict(P=half['cellP'], N=half['cellN']), np.array([MATS.index(m) for m in short(undump('shell_building'))])[half['cellmat']], half['cellLight'], half['cellHid'])


def with_back(p):
    """the openings for the back stairs, and these stairs (see backstairs.py)"""
    gone, of, w = backstairs.carve(p['P'], backstairs.HOLES, ~np.isin(p['mat'], [MATS.index(m) for m in backstairs.KEEP]))
    log('faces cut for the back stairs', len(gone), 'into', len(of))
    p = cut(p, gone, of, w)
    look, q = np.array([MATS.index(m) if m in MATS else -1 for m in backstairs.MATS]), load('backstairs')
    for n in range(5):
        d = {k: q[f'{n}.{k}'] for k in ('P', 'N', 'mat', 'light')}
        p = add(p, dict(P=d['P'], N=d['N']), look[d['mat']], d['light'], d['light'].max(2) < .002)
    return p


def daylight(P, N, e, tri, frame, pos, nor, val):
    """Long parts have their light measured at their ends, which often lie in a sill or close under a shade, and would be dark over
    their whole length. Window frames get at least .55 of the light on the wall around them (pos, nor, val: places on flat walls),
    and no corner stays black where the other end of its face is lit."""
    from scipy.spatial import cKDTree
    e = e.copy()
    at = np.flatnonzero(frame)
    d, i = cKDTree(np.c_[pos, nor * 2]).query(np.c_[P[at], N[at] * 2], k=48, distance_upper_bound=.9, workers=-1)
    some = np.isfinite(d).sum(1) > 7
    at, d, i = at[some], d[some], i[some]
    v = np.where(np.isfinite(d)[..., None], val[np.minimum(i, len(val) - 1)], np.nan)
    around = np.nanmedian(v, 1) * .55
    dark = e[at].sum(1) < around.sum(1)
    e[at[dark]] = around[dark]
    best, lit = np.zeros(len(e)), np.zeros_like(e)
    for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
        u, w = tri[:, a], tri[:, b]
        ok = (np.linalg.norm(P[u] - P[w], axis=1) > .15) & (e[u].sum(1) < .05) & (e[w].sum(1) > .25)
        for j in np.flatnonzero(ok):
            if e[w[j]].sum() > best[u[j]]:
                best[u[j]], lit[u[j]] = e[w[j]].sum(), e[w[j]] * .45
    e[best > 0] = lit[best > 0]
    log('corners of window frames lit like the wall around them', int(dark.sum()), 'of', int(frame.sum()), '; black ends of lit faces', int((best > 0).sum()))
    return e


def corner_light(p):
    e, hid, inv = p['e'].copy(), p['hid'].copy(), p['inv']
    for _ in range(6):  # spread from open corners to hidden ones along the triangles
        if not hid[inv].any():
            break
        s, k = np.zeros_like(e), np.zeros(len(e))
        good = ~hid[inv]
        n = good.sum(1)
        m = np.einsum('tcx,tc->tx', e[inv], good) / np.maximum(n, 1)[:, None]
        for c in range(3):
            q = hid[inv[:, c]] & (n > 0)
            np.add.at(s, inv[q, c], m[q])
            np.add.at(k, inv[q, c], 1)
        new = hid & (k > 0)
        e[new] = s[new] / k[new][:, None]
        hid &= ~new
    if hid.any():  # whole triangles whose corners are all inside something: the nearest open places that face the same way
        from scipy.spatial import cKDTree
        q = p['rest']
        P, N = np.zeros((len(e), 3)), np.zeros((len(e), 3))
        P[inv], N[inv] = p['P'][q], p['N'][q]
        used = np.zeros(len(e), bool)
        used[inv] = True
        good, need = used & ~hid, used & hid
        L, ok = p['L'], p['L']['used']
        pts = np.concatenate([np.c_[P[good], N[good] * .5], np.c_[L['pos'], L['nor'] * .5][ok][::3]])
        val = np.concatenate([e[good], p['light'].reshape(-1, 3)[ok][::3]])
        d, i = cKDTree(pts).query(np.c_[P[need], N[need] * .5], k=4, workers=-1)
        w = 1 / (d + .02) ** 2
        e[need] = (val[i] * w[..., None]).sum(1) / w.sum(1)[:, None]
        log('corners inside other parts', int(need.sum()), 'lit from', np.median(d[:, 0]).round(3), 'm away')
    # thin bevels in a joint would show as black lines: at least .45 of the light around them; the sides of window frames
    # stand close to the glass and to each other, there it is the light of the frame around them
    from scipy.spatial import cKDTree
    q = p['rest']
    P, N = np.zeros((len(e), 3)), np.zeros((len(e), 3))
    P[inv], N[inv] = p['P'][q], p['N'][q]
    edge = np.linalg.norm(p['P'][q] - np.roll(p['P'][q], 1, 1), axis=2).max(1)
    thin = np.zeros(len(e), bool)
    thin[inv[(2 * face_normals(p['P'][q])[1] / np.maximum(edge, 1e-9) < .025) & (edge > .3)]] = True
    used = np.zeros(len(e), bool)
    used[inv] = True
    ok = p['L']['used']
    val = np.concatenate([e[used], p['light'].reshape(-1, 3)[ok]])
    d, i = cKDTree(np.concatenate([np.c_[P[used], N[used] * .1], np.c_[p['L']['pos'], p['L']['nor'] * .1][ok]])).query(np.c_[P[thin], N[thin] * .1], k=12, workers=-1)
    near = np.median(val[i[:, 2:]], 1)
    share = e[thin].sum(1) / np.maximum(near.sum(1), 1e-6)
    e[thin] = np.where(share[:, None] < .45, near * .45, e[thin])
    log('corners of thin bevels made brighter', int((share < .45).sum()), 'of', int(thin.sum()))
    fr = np.zeros(len(e), bool)
    fr[inv[p['mat'][q] == MATS.index('frame')]] = True
    if fr.any():
        i = cKDTree(P[fr]).query(P[fr], k=60, workers=-1)[1]
        near = np.percentile(e[fr].sum(1)[i], 60, axis=1)
        tone = np.median(e[fr][i], 1)
        dark = e[fr].sum(1) < near * .5
        e[np.flatnonzero(fr)[dark]] = (tone / np.maximum(tone.sum(1), 1e-6)[:, None] * near[:, None] * .5)[dark]
        log('corners of window frames made brighter', int(dark.sum()), 'of', int(fr.sum()))
    e = daylight(P, N, e, inv, fr, p['L']['pos'][ok][::3], p['L']['nor'][ok][::3], p['light'].reshape(-1, 3)[ok][::3])
    return e[inv]


def ground_pictures():
    """level ground: light without the sun (rgb), and beside it the share of the sun that gets there (grey)"""
    rects = undump('ground_rects')
    out = {}
    for name in ('near', 'far'):
        b = dict(load(f'baked_ground.{name}'))
        H, W = b['shape']
        if name == 'near' and os.path.exists(BACK):  # the lawn where steps stood that are gone now
            q = load('backstairs')
            b['light'][q['lawn.at']], b['hid'][q['lawn.at']] = q['lawn.light'], False
        L = dict(size=np.array([[W, H]]), off=np.array([0, W * H]))
        inside = b['hid'] | (b['light'].mean(1) < .04)  # under the footpath's slab
        light = charts.finish(L, b['light'].astype('f8'), ~inside, rad=3 if name == 'near' else 2, tight=.3).reshape(H, W, 3)
        try:
            s = load(f'ground_sun_{name}')['sun'].reshape(H, W)
            from scipy.ndimage import distance_transform_edt
            i, j = distance_transform_edt(inside.reshape(H, W), return_distances=False, return_indices=True)
            s = s[i, j]
        except FileNotFoundError:
            s = np.ones((H, W))
        im = np.concatenate([np.sqrt(np.clip(light / LMAX, 0, 1)), np.repeat(s[..., None], 3, 2)], 1)
        path = os.path.join(PUBLIC, f'ground-{name}.webp')
        Image.fromarray((im * 255 + .5).astype('u1')).save(path, quality=84, method=6)
        log(name, W, H, os.path.getsize(path) // 1024, 'KB')
        out[name] = rects[name]['rect']
    return out


def bars(p):
    """dark bars behind the joints between the blue panes (marked by a slat / glass coordinate of -9): through the open
    joints one saw pieces of the yellow and white walls in the stairs, and from the stairs they were bright lines"""
    q = p['mat'] == MATS.index('blueglass')
    P, out = p['P'][q], []
    for y in np.unique(np.round(P[..., 1], 3)):
        f = P[(np.abs(P[..., 1] - y) < .001).all(1)]
        front = 1 if y < 8 else -1
        y += .004 * front
        for a, lo, hi in ((0, f[..., 2].min(), f[..., 2].max()), (2, f[..., 0].min(), f[..., 0].max())):
            e = np.unique(np.round(f[..., a], 3))
            for g0, g1 in zip(e[1:-1:2], e[2::2]):
                assert g1 - g0 < .03, (y, a, g0, g1)
                c = [(g0 - .012, lo), (g1 + .012, lo), (g1 + .012, hi), (g0 - .012, hi)]
                c = np.array([(u, y, v) if a == 0 else (v, y, u) for u, v in c])
                c = c if (np.cross(c[1] - c[0], c[2] - c[0])[1] < 0) == (front > 0) else c[::-1]
                out += [(c[[0, 1, 2]], -front), (c[[0, 2, 3]], -front)]
    n, no = len(out), np.zeros(len(out), bool)
    N = np.zeros((n, 3, 3))
    N[..., 1] = np.array([d for _, d in out])[:, None]
    log('bars behind the joints of the blue front', n // 2)
    p.update({k: np.concatenate([p[k], v]) for k, v in dict(P=np.array([c for c, _ in out]), N=N, js=np.full((n, 3, 2), -9.), mat=np.full(n, MATS.index('blueglass')), storey=np.full(n, -1), r=np.zeros(n), flat=no, rest=no, level=no).items()})
    return n


def main():
    os.makedirs(PUBLIC, exist_ok=True)
    b, g = load_part('building'), load_part('ground')
    for p in (b, g):  # without this, thin dotted lines ran over the walls
        p['P'][p['flat']] = charts.overlap(charts.flush(p['P'][p['flat']], p['N'][p['flat']]))
        walls = p['flat'] | p['rest'] & np.isin(p['mat'], [MATS.index(m) for m in WALLS])
        p.update(cut(p, *charts.buried(p['P'], walls, p['flat'] | p['rest'], charts.Hidden(p['P']))))
    # one light picture: the building on top, the ground's upright faces below. It only holds the brightness (mean of the three
    # colours); colour changes slowly and lies in a small picture: the share of red on its left half, of blue on the right.
    # Together in one picture with losses, the shade was full of coloured blotches, and corners had glowing lines.
    curve = lambda v: np.log2(1 + np.clip(v, 0, LMAX) / SHADE) / np.log2(1 + LMAX / SHADE)
    for file, times, q in (('shell-light-small', 1, 88), ('shell-light', 0, 90)):
        ims = [charts.picture(p['L'], curve(p['light'].mean(1, keepdims=True)), WIDTH, None, times)[..., 0] for p in (b, g)]
        picture(file, np.concatenate(ims), q)
    H, below = sum(len(im) for im in ims), len(ims[0])
    tones = [charts.small(p['L'], p['area'], p['light'][:, [0, 2]] / np.maximum(p['light'].sum(1), 1e-6)[:, None], p['light'].sum(1), 4, WIDTH // 4) for p in (b, g)]
    tone = np.concatenate([im for im, _ in tones])
    tone = np.concatenate([tone, np.zeros((-len(tone) % 4, *tone.shape[1:]))])
    picture('shell-tone', np.concatenate([tone[..., 0], tone[..., 1]], 1) * TONES, 90)
    out = WebFile('shell')
    out.meta = dict(materials=MATS, lightMax=LMAX, shade=SHADE, tones=TONES, picture=[WIDTH, H], ground=ground_pictures())
    top = {'building': (0, 0), 'ground': (below, len(tones[0][0]))}
    for name, p, (_, small) in (('building', b, tones[0]), ('ground', g, tones[1])):
        uv = np.zeros((len(p['P']), 3, 4))  # places in the light picture and in the one with the colours
        uv[p['flat']] = np.concatenate([p['L']['corner'] + [0, top[name][0]], small + [0, top[name][1]]], -1)
        e = np.zeros((len(p['P']), 3, 3))
        e[p['rest']] = corner_light(p)
        uv = uv / [WIDTH, H, WIDTH // 2, len(tone)]
        # lanterns and ceiling lamps shine by themselves: no light is stored for them
        raw = load('raw_' + name)
        lamp = raw['mat'] == short(undump('raw_' + name)).index('lamp')
        if name == 'building':
            lamp[backstairs.carve(raw['P'], backstairs.HOLES, lamp)[0]] = False
        n = int(lamp.sum())
        yes = np.ones(n, bool)
        p.update({k: np.concatenate([p[k], v]) for k, v in dict(P=raw['P'][lamp].astype('f8'), N=raw['N'][lamp], js=raw['js'][lamp], mat=np.full(n, MATS.index('lamp')), storey=np.full(n, -1), r=raw['r'][lamp], flat=~yes, rest=yes, level=~yes).items()})
        n += bars(p) if name == 'building' else 0
        uv, e = np.concatenate([uv, np.zeros((n, 3, 4))]), np.concatenate([e, np.zeros((n, 3, 3))])
        c = p['P'].mean(1)
        near = (np.abs(p['P'][..., 0] - 11.5) < 27).all(1) & (np.abs(p['P'][..., 1] - 8) < 30).all(1)
        glass = np.isin(p['mat'], [MATS.index(m) for m in GLASS])
        # the sides of the road and of its painted lines: 1 cm high and 500 m long, which some browsers draw as stray dots
        p['rest'] = p['rest'] & ~(np.isin(p['mat'], [MATS.index('line'), MATS.index('asphalt')]) & ~near)
        p['flat'] = p['flat'] & ~(np.isin(p['mat'], [MATS.index('line'), MATS.index('asphalt')]) & ~near)

        def put(key, q, scale, kind):
            if not q.any():
                return
            P, N = to_three(p['P'][q].reshape(-1, 3)), to_three(p['N'][q].reshape(-1, 3).astype('f8'))
            mid = np.round((P.min(0) + P.max(0)) / 2, 2)
            up = min(scale, .001) if kind == 'level' else scale  # layers of the ground lie millimetres apart
            mid[1] = 0 if kind == 'level' else mid[1]
            step = np.array([scale, up, scale])
            ids = np.stack([np.repeat(p['mat'][q], 3), np.round(np.repeat(p['r'][q], 3) * 127)], -1)
            s = dict(position=(np.round((P - mid) / step), 'i2'), info=(np.c_[oct8(N), ids], 'i1'))
            assert np.abs(P - mid).max() / scale < 32767, (key, np.abs(P - mid).max())
            if kind == 'flat':
                s['lightUv'] = (np.round(uv[q].reshape(-1, 4) * 65535), 'u2', True)
            elif kind == 'corner':
                s['light'] = (np.c_[np.round(np.sqrt(np.clip(e[q].reshape(-1, 3) / LMAX, 0, 1)) * 255), np.zeros(q.sum() * 3)], 'u1', True)
            if kind != 'level' and (kind == 'glass' or np.isin(p['mat'][q], [MATS.index('slat'), MATS.index('batten')]).any()):
                s['js'] = (np.round(np.clip(p['js'][q].reshape(-1, 2), -60, 60) * 512), 'i2')
            out.mesh(key, s, scale=step.tolist(), middle=mid.tolist(), kind=kind)

        put(name + '.flat', p['flat'] & near, .001, 'flat')
        put(name + '.corner', p['rest'] & near & (p['storey'] < 0), .001, 'corner')
        for n in range(5):  # edges of windows and doors: the furnished floor has its own
            put(f'{name}.edges.{n}', p['rest'] & (p['storey'] == n), .001, 'corner')
        put(name + '.level', p['level'] & near, .001, 'level')
        put(name + '.glass', glass, .001 if name == 'building' else .01, 'glass')
        put(name + '.far.flat', p['flat'] & ~near, .012, 'flat')
        put(name + '.far.corner', p['rest'] & ~near, .012, 'corner')
        put(name + '.far.level', p['level'] & ~near, .025, 'level')
        for i, m in enumerate(MATS):
            k = p['mat'] == i
            if k.any():
                log(f'{name:9s}{m:10s} flat {int((k & p["flat"]).sum()):6d} corner {int((k & p["rest"]).sum()):6d} level {int((k & p["level"]).sum()):6d} glass {int((k & glass).sum()):5d}')
    out.write()


if __name__ == '__main__':
    main()
