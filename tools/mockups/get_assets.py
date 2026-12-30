"""Downloads the free assets the mockups use into <work folder>/dl (about 230 MB unpacked) and checks them."""
import base64, hashlib, io, os, sys, tarfile, urllib.request
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib'))
from paths import S

NPM = 'https://registry.npmjs.org/'
PACKS = [  # folder, address, sha512 as published by npm
    ('enviro', NPM + 'aframe-enviropacks/-/aframe-enviropacks-0.10.0.tgz',
     'H57XYEUktJr6TeqXJ0HYUiqrgudrK61s+UwVbYKlE1H6Qjc/bT5oW50StLSWmhGakkdyag47190HSAewMOfR2A=='),
    ('eztree', NPM + '@dgreenheck/ez-tree/-/ez-tree-1.1.0.tgz',
     '6pvS6hD6B6h00dm0SnkgYeT4ABU5Y1Z9M44p1tXiV5C0eKrQy2sKECXshoaUv0qAOqYVL68w/PwadUxDFDiHUg=='),
    ('ara3d', NPM + 'ara3d-data/-/ara3d-data-1.4.0.tgz',
     'qgfC8Y6zxFBqHnEQpLPBw77ork592V7IMYHe+UEmNWWqC7qPsPvtYW8VvFeMNxkH7yOGXRmckuMUQL0u1udtGQ=='),
]
CAR = ('https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/'
       '6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CarConcept/glTF-Binary/CarConcept.glb')
CAR_SHA256 = 'c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b'


def fetch(url):
    print('downloading', url)
    with urllib.request.urlopen(url) as r:
        return r.read()


for name, url, sha in PACKS:
    folder = os.path.join(S, 'dl', name)
    if os.path.isdir(folder):
        continue
    data = fetch(url)
    if base64.b64encode(hashlib.sha512(data).digest()).decode() != sha:
        sys.exit(f'{url}: the file is not the expected one, stopping')
    os.makedirs(folder)
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        t.extractall(folder, filter='data')

car = os.path.join(S, 'dl', 'car-concept', 'CarConcept.glb')
if not os.path.exists(car):
    data = fetch(CAR)
    if hashlib.sha256(data).hexdigest() != CAR_SHA256:
        sys.exit(f'{CAR}: the file is not the expected one, stopping')
    os.makedirs(os.path.dirname(car), exist_ok=True)
    with open(car, 'wb') as f:
        f.write(data)
print('assets are in', os.path.join(S, 'dl'))
