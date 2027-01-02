"""Writes geometry for the browser: named meshes with small-integer attributes, compressed by encode.mjs.

    f = WebFile('shell')
    f.mesh('walls', dict(position=(P, 'i2'), light=(L, 'u1', True)), scale=.001)
    f.write()

makes public/goodhope3d/shell.bin and shell.json; src/goodhope/files.js reads them. Packed(name) reads such a file again and
changes some of its meshes.
"""
import json
import os
import subprocess
import tempfile

import numpy as np
from common import PUBLIC, WORK, log

HERE = os.path.dirname(os.path.abspath(__file__))
TYPES = dict(i1=np.int8, u1=np.uint8, i2=np.int16, u2=np.uint16, f4=np.float32)


def oct8(n):
    """unit vectors -> two signed bytes"""
    n = n / np.maximum(np.abs(n).sum(-1, keepdims=True), 1e-9)
    a, b, c = n[..., 0], n[..., 1], n[..., 2]
    low = c < 0
    sa, sb = np.where(a >= 0, 1, -1), np.where(b >= 0, 1, -1)
    x, y = np.where(low, (1 - np.abs(b)) * sa, a), np.where(low, (1 - np.abs(a)) * sb, b)
    return np.stack([np.round(x * 127), np.round(y * 127)], -1).astype('i1')


def unit(q):
    """the other way round"""
    a = q[..., :2].astype('f8') / 127
    c = 1 - np.abs(a).sum(-1)
    low = np.maximum(-c, 0)[..., None] * np.where(a >= 0, 1, -1)
    n = np.concatenate([a - low, c[..., None]], -1)
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-9)


def to_three(p):
    """Blender axes -> three.js axes"""
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def from_three(p):
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


class WebFile:
    def __init__(s, name):
        s.name, s.meshes, s.tmp = name, [], os.path.join(WORK, 'pack_' + name.replace('/', '_'))
        s.meta = {}
        os.makedirs(s.tmp, exist_ok=True)

    def _store(s, a):
        f = os.path.join(s.tmp, f'{len(os.listdir(s.tmp))}_{np.random.randint(1 << 30)}.raw')
        np.ascontiguousarray(a).tofile(f)
        return f

    def mesh(s, name, streams, index=None, **info):
        """streams: name -> (array of n rows, type, normalized). Without an index, every three rows are a triangle and
        equal rows are merged"""
        rows, layout = [], []
        for key, v in streams.items():
            a, t = v[0], v[1]
            a = np.asarray(a).astype(TYPES[t])
            a = a.reshape(len(a), -1)
            pad = (-a.shape[1] * a.itemsize) % 4 // a.itemsize
            if pad:
                a = np.c_[a, np.zeros((len(a), pad), a.dtype)]
            rows.append(a)
            layout.append(dict(name=key, type=t, size=a.shape[1], normalized=bool(v[2]) if len(v) > 2 else False))
        if index is None:
            raw = np.concatenate([np.ascontiguousarray(a).view('u1').reshape(len(a), -1) for a in rows], 1)
            key = np.ascontiguousarray(raw).view(np.dtype((np.void, raw.shape[1]))).ravel()
            _, first, inv = np.unique(key, return_index=True, return_inverse=True)
            index, rows = inv.ravel(), [a[first] for a in rows]
            t = index.reshape(-1, 3)
            index = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel()
        for l, a in zip(layout, rows):
            l['file'] = s._store(a)
        s.meshes.append(dict(name=name, vertices=len(rows[0]), indices=len(index), index=s._store(index.astype('u4')), streams=layout, info=info))

    def raw(s, name, streams, **info):
        """lists without triangles, such as places of plants"""
        s.mesh(name, streams, index=np.zeros(0, 'u4'), **info)

    def write(s, change=False):
        """change: the file is there, and only these meshes of it are new"""
        os.makedirs(os.path.dirname(os.path.join(PUBLIC, s.name)), exist_ok=True)
        job = os.path.join(s.tmp, 'job.json')
        json.dump(dict(out=os.path.join(PUBLIC, s.name), meshes=s.meshes, meta=s.meta, change=change), open(job, 'w'))
        subprocess.run(['node', os.path.join(HERE, 'encode.mjs'), job], check=True)
        for f in os.listdir(s.tmp):
            os.remove(os.path.join(s.tmp, f))
        log(s.name, os.path.getsize(os.path.join(PUBLIC, s.name + '.bin')) // 1024, 'KB', {m['name']: (m['vertices'], m['indices'] // 3) for m in s.meshes})


class Packed:
    """a finished file: its meshes as triangles, in metres and Blender's axes"""
    def __init__(s, name):
        s.name, s.file, s.out = name, json.load(open(os.path.join(PUBLIC, name + '.json'))), WebFile(name)

    def read(s, name):
        """-> what the file says about this mesh, its streams with three rows for every triangle, corners (n, 3, 3), the ways they look"""
        m = next(m for m in s.file['meshes'] if m['name'] == name)
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(['node', os.path.join(HERE, 'decode.mjs'), os.path.join(PUBLIC, s.name), tmp, name], check=True)
            index = np.fromfile(f'{tmp}/{name}.index', 'u4')
            rows = {k['name']: np.fromfile(f"{tmp}/{name}.{k['name']}", TYPES[k['type']]).reshape(m['vertices'], k['size'])[index] for k in m['streams']}
        P = from_three(rows['position'][:, :3] * np.array(m['scale']) + m['middle'])
        return m, rows, P.reshape(-1, 3, 3), from_three(unit(rows['info'])).reshape(-1, 3, 3)

    def change(s, m, rows):
        s.out.mesh(m['name'], {k['name']: (rows[k['name']], k['type'], k['normalized']) for k in m['streams']})

    def write(s):
        s.out.write(change=True)
