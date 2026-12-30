"""Render one Good Hope mockup: python shoot.py <shot> <width> <height> <samples> [--sky] [--patches=x0,y0,x1,y1;...]"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'lib')]
import shots_gh

name, W, H, spp = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
sh = shots_gh.get(name)
os.makedirs(sh['dir'], exist_ok=True)
json.dump(sh, open(sh['dir'] + '/shot.json', 'w'))
if '--sky' in sys.argv or not os.path.exists(sh['dir'] + '/sky.npz'):
    py = os.environ.get('MOCKUP_SKY_PYTHON', sys.executable)
    r = subprocess.run([py, os.path.join(HERE, '..', 'sky_for.py'), sh['dir'] + '/shot.json', str(W), str(H), '1' if W >= 1600 else '.5'], capture_output=True, text=True)
    print(r.stdout.strip(), r.stderr.strip()[-600:])
patches = [tuple(map(int, a.split(','))) for k in sys.argv if k.startswith('--patches=') for a in k[10:].split(';') if a]
note = sh['dir'] + '/patches.json'
if patches:
    json.dump(patches, open(note, 'w'))
elif os.path.exists(note):
    os.remove(note)

import scenes

w = scenes.build(name, sh)
w.shoot(W, H, spp, .05 if W < 1600 else .03, regions=patches)
