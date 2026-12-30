"""Collects the finished pictures: all of them as jpg for the page mockups, the main ones also in docs/previews."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'lib')]
from PIL import Image
from paths import REPO, S

PICTURES = os.path.join(S, 'pictures')
MAIN = dict(outside='1-outside', walk='2-walk-around', cutaway='3-floor', living='4-living', kitchen='5-kitchen', bedroom='6-bedroom', sitout='7-sit-out', lobby='8-lift-lobby')

os.makedirs(PICTURES, exist_ok=True)
for d in sorted(os.listdir(os.path.join(S, 'out'))):
    name = d[3:]
    png = os.path.join(S, 'out', d, name + '.png')
    if not d.startswith('gh_') or not os.path.exists(png):
        continue
    im = Image.open(png).convert('RGB')
    im.save(os.path.join(PICTURES, name + '.jpg'), quality=94, subsampling=0)
    if name in MAIN and im.width >= 1900:
        im.save(os.path.join(REPO, 'docs', 'previews', f'good-hope-mockup-{MAIN[name]}.jpg'), quality=90)
    print(name, im.size)
