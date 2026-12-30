"""Camera, light and mood of the Good Hope mockups. Blender axes: x along the front, y into the plot, z up."""
import os
import sys

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib')]
from paths import S as WORK

SKY = dict(cover=.35, seed=(21, 4), mie=1.3)
ROOM = dict(punch=1.10, sat=1.14, bloom=.05, thr=1.8, vig=.16, greens=.35, grain=.006, sharp=.6)
OUT = dict(punch=1.24, sat=1.30, bloom=.035, thr=2.6, vig=.26, greens=.6)
FLOOR2 = .6 + 2 * 3.05
CLOUDS = (1.22, -.03, .34)  # more colour in the sky, and white clouds instead of pink ones
DAY = dict(sun=(24, 214), sky=SKY, skygrade=CLOUDS, ev=-.85, fog=(.00022, 60), sungain=1.5, skygain=.9, grade=OUT)


def inside(pos, target, lens, box, openings, flats=('LF',), **more):
    """a view in a room of the third storey, with upright verticals; heights are above that floor"""
    s = dict(scene='room', level=2, flats=flats, box=box, openings=openings, pos=(pos[0], pos[1], FLOOR2 + pos[2]), target=(target[0], target[1], FLOOR2 + pos[2]), lens=lens, shift=(0, target[2]),
             sun=(24, 205), sky=SKY, ev=2.3, fog=(.0002, 60), view=.17, camclear=0, grade=ROOM)
    return {**s, **more}


SHOTS = dict(
    living=inside((8.90, 7.55, 1.38), (6.35, 3.9, -.045), 18.5, (3.3, 2.8, 12.1, 8), [('x', 7.02, 8.80, 0, 2.25, 2.62, 1), ('x', 9.98, 11.27, 1.1, 2.25, 2.62, 1)], sun=(25, 166)),
    kitchen=inside((9.32, 5.98, 1.45), (11.35, 3.35, -.05), 17.5, (9.1, 2.8, 12.1, 6.2), [('x', 9.98, 11.27, 1.1, 2.25, 2.62, 1), ('x', 7.02, 8.80, 0, 2.25, 2.62, 1)], ev=2.65),
    bedroom=inside((2.44, 5.27, 1.45), (1.02, 2.42, -.07), 17, (.1, 1.8, 3.3, 5.6), [('x', .24, 1.18, 0, 2.18, 1.57, 1), ('x', 1.45, 2.74, 1.12, 2.27, 1.57, 1), ('y', 3.20, 4.62, 1.0, 2.24, -.03, 1)], sun=(25, 194), ev=2.35, view=.16),
    sitout=inside((6.98, 2.22, 1.42), (10.9, .35, -.03), 20, (0, 0, 0, 0), [], ev=-.05, view=1., sun=(22, 214), skygrade=CLOUDS, grade=OUT, life=(10, 12)),
    lobby=inside((16.02, 5.35, 1.45), (13.35, 9.75, -.03), 19, (12, 2.5, 16.4, 13), [], flats=('LF', 'RF', 'LB', 'RB'), ev=1.75, lamps=(40., 5.)),
    plan=dict(pos=(14.5, 7.9, 70), target=(14.5, 7.95, 6), lens=68, sun=(52, 200), sky=SKY, ev=-.5, fog=(0., 60)),
    cutaway=dict(level=2, cut=1.85, pos=(7.6, -11.2, 43.5), target=(14.6, 7.3, 7.2), lens=33, shift=(-.045, 0), sun=(47, 212), sky=SKY, ev=-1.0, fog=(.00005, 60), sungain=1.3, grade=OUT),
    walk=dict(pos=(3.6, -7.75, 1.62), target=(14.2, -.9, 1.62), lens=17.5, shift=(0, .10), sun=(26, 214), sky=SKY, ev=-.8, fog=(.0002, 60), skygrade=CLOUDS, sungain=1.4, camclear=1.2, clear=[(12., -1.9, 1.)], grade=OUT),
    top=dict(pos=(5.2, 2.0, 150), target=(5.2, 2.05, 0), lens=78, sun=(50, 214), sky=SKY, ev=-.5, fog=(0., 60), grade=OUT),
    outside=dict(pos=(-17, -43, 9.5), target=(10.8, -4, 7.7), lens=28.5, **DAY),
    # small pictures for the buttons on the page
    gate=dict(scene='outside', pos=(6.5, -20.5, 1.7), target=(13.6, 0, 1.7), lens=21, shift=(0, .15), **DAY),
    right=dict(scene='outside', pos=(50, -33, 8.5), target=(20.5, -1, 7.6), lens=31, **DAY),
    left=dict(scene='outside', pos=(-26, -21, 9), target=(3, 4.4, 7.6), lens=31, **DAY),
    back=dict(scene='outside', pos=(41, 32, 9.5), target=(16.6, 13.4, 8.2), lens=21, **{**DAY, 'ev': .5}),
    above=dict(scene='outside', pos=(-13, -38, 47), target=(13.5, 2.5, 3), lens=34, **DAY),
)
# upright pictures for phones
SHOTS.update({
    'phone-outside': dict(scene='outside', pos=(-15, -44, 8.5), target=(12.6, -2, 8.5), lens=45, shift=(0, -.20), **DAY),
    'phone-walk': dict(scene='walk', pos=(6.6, -8.1, 1.62), target=(14.6, -.6, 1.62), lens=30, shift=(0, .34), birds=(15, 50), **{k: v for k, v in SHOTS['walk'].items() if k not in ('pos', 'target', 'lens', 'shift')}),
    'phone-living': {**SHOTS['living'], 'pos': (8.95, 7.6, FLOOR2 + 1.38), 'target': (6.55, 3.6, FLOOR2 + 1.38), 'lens': 26, 'shift': (0, -.10)},
})


def get(name):
    s = dict(SHOTS[name])
    s['name'], s['dir'] = name, os.path.join(WORK, 'out', 'gh_' + name)
    s['pos'], s['target'], s['lens'] = [float(v) for v in s['pos']], [float(v) for v in s['target']], float(s['lens'])
    return s


if __name__ == '__main__':  # the cameras for the page mockups: python shots_gh.py > page/cameras.js
    import json
    cams = {n: dict(pos=get(n)['pos'], target=get(n)['target'], lens=get(n)['lens'], shift=list(get(n).get('shift', (0, 0)))) for n in SHOTS}
    print('const CAMERAS = ' + json.dumps(cams) + ';')
