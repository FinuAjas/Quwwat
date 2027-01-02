"""The name on the building and on the plate at the gate, as real letters (used by shell.py and outside.py).

The approved model draws these words as a small picture and pulls every dot of it forward, so each curve was a little
staircase and, made simpler for the web, the fronts looked crumpled. Here the same words come from the outlines of the
same font (Liberation Serif Bold, which stands in for Times New Roman Bold), in the same places: flat fronts, smooth
curves, and a fine edge that catches the light.
"""
import os

import bpy
import numpy as np
import shapely
from PIL import ImageFont
from common import log
from bl import mesh_data

FONTS = ('/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', '/usr/share/fonts/truetype/liberation2/LiberationSerif-Bold.ttf',
         'C:/Windows/Fonts/timesbd.ttf', '/System/Library/Fonts/Supplemental/Times New Roman Bold.ttf')
# word, middle, foot, height, wall behind (into the plot), how far it stands out, width of the fine edge; the first six as in
# "Good Hope/3d-model/rt/lib" (building.js and site.js)
WORDS = dict(letters=[('GOOD', 14.18, 17.88, .56, 1.2, .06, .005), ('HOPE', 14.18, 17.17, .56, 1.2, .06, .005)],
             gold=[('GOOD HOPE', 4.175, 1.22, .195, -8.565, .022, .0018), ('LUXURY FLATS', 4.175, .90, .115, -8.565, .018, .0012)])
CAP = .662  # height of a capital, as a share of the font's size
SHARP = np.cos(np.radians(35))


def outline(font, ch, fine):
    """a letter at size 1 as a polygon (x to the right, z up)"""
    c = bpy.data.curves.new(ch, 'FONT')
    c.font, c.body, c.size, c.resolution_u, c.fill_mode = font, ch, 1, fine, 'FRONT'
    o = bpy.data.objects.new(ch, c)
    bpy.context.scene.collection.objects.link(o)
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V, uses, area = np.array([v.co[:2] for v in me.vertices]), {}, sum(p.area for p in me.polygons)
    for p in me.polygons:
        for e in p.edge_keys:
            uses[e] = uses.get(e, 0) + 1
    rim = shapely.polygonize([shapely.LineString(V[list(e)]) for e, n in uses.items() if n == 1])
    bpy.data.objects.remove(o)
    bpy.data.curves.remove(c)
    p = max(rim.geoms, key=lambda g: g.envelope.area)  # the others fill its holes
    assert abs(p.area - area) < 1e-4 * area, ch
    return p


def rings(p):
    """outline and holes, each with the letter on its left"""
    p = shapely.geometry.polygon.orient(p, 1)
    return [np.array(r.coords)[:-1] for r in (p.exterior, *p.interiors)]


def solid(p, wall, deep, edge):
    """one letter as triangles P and normals N, in metres (x to the right, y into the plot, z up)"""
    P, N, inner = [], [], []
    front = wall - deep

    def quad(a, b, c, d, na, nb):
        P.extend([(a, b, c), (a, c, d)])
        N.extend([(na, nb, nb), (na, nb, na)])

    for r in rings(p):
        q = np.roll(r, -1, 0)
        t = q - r
        t /= np.linalg.norm(t, axis=1)[:, None]
        n = np.c_[t[:, 1], -t[:, 0]]  # away from the letter, one for every side
        before = np.roll(n, 1, 0)
        turn = (n * before).sum(1)
        mean = n + before
        mean /= np.linalg.norm(mean, axis=1)[:, None]
        at = lambda i, s: mean[i] if turn[i] > SHARP else n[s]  # round curves, sharp corners
        ins = r - mean * (edge / np.sqrt(np.maximum((1 + turn) / 2, .2)))[:, None]
        inner.append(ins)
        for i in range(len(r)):
            j = (i + 1) % len(r)
            A, B, na, nb = r[i], r[j], at(i, i), at(j, i)
            three = lambda v, y: (v[0], y, v[1])
            quad(three(A, wall), three(B, wall), three(B, front + edge), three(A, front + edge), (na[0], 0, na[1]), (nb[0], 0, nb[1]))
            k = np.sqrt(.5)
            quad(three(A, front + edge), three(B, front + edge), three(ins[j], front), three(ins[i], front), (na[0] * k, -k, na[1] * k), (nb[0] * k, -k, nb[1] * k))
    face = shapely.Polygon(inner[0], inner[1:])
    assert face.is_valid
    T = [np.array(g.exterior.coords)[:3] for g in shapely.constrained_delaunay_triangles(face).geoms]
    assert abs(sum(shapely.Polygon(t).area for t in T) - face.area) < 1e-6 * face.area
    for t in T:
        P.append([(x, front, z) for x, z in t])
        N.append([(0, -1, 0)] * 3)
    P, N = np.array(P, 'f8'), np.array(N, 'f8')
    wrong = np.einsum('ij,ij->i', np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), N.mean(1)) < 0
    P[wrong], N[wrong] = P[wrong][:, ::-1], N[wrong][:, ::-1]
    return P, N


def triangles(part):
    """all words of one material"""
    path = next(f for f in FONTS if os.path.exists(f))
    font, ruler = bpy.data.fonts.load(path), ImageFont.truetype(path, 2048)
    one = {}
    out = []
    for word, middle, foot, height, wall, deep, edge in WORDS[part]:
        size = height / CAP
        left = middle - np.ceil(ruler.getlength(word) / 2048 * 160) / 320 * size
        for i, ch in enumerate(word):
            if ch == ' ':
                continue
            if ch not in one:
                p = outline(font, ch, 16)
                box = ruler.getmask(ch).getbbox()
                up = (box[3] - box[1]) / 2048 / (p.bounds[3] - p.bounds[1])  # Blender's size 1 is not the font's
                one[ch] = shapely.affinity.scale(p, up, up, origin=(0, 0))
            x = left + (ruler.getlength(word[:i + 1]) - ruler.getlength(ch)) / 2048 * size
            p = shapely.affinity.translate(shapely.affinity.scale(one[ch], size, size, origin=(0, 0)), x, foot)
            out.append(solid(shapely.simplify(p, .0006 * size), wall, deep, edge))
    return tuple(np.concatenate(a) for a in zip(*out))


def replace():
    """puts them in the place of the approved model's letters in the scene"""
    for o in bpy.data.collections['site'].objects:
        for part in WORDS:
            if o.type == 'MESH' and o.name.endswith(part):
                P, N = triangles(part)
                k = len(P) * 3
                me = mesh_data(o.name, P.reshape(-1, 3), np.arange(k).reshape(-1, 3), uv=np.zeros((k, 2)), attrs=dict(r=np.ones(k)), mats=list(o.data.materials))
                me.uv_layers[0].name = 'UV'
                me.normals_split_custom_set(N.reshape(-1, 3).tolist())
                log(o.name, len(o.data.polygons), '->', len(me.polygons), 'triangles')
                o.data = me
