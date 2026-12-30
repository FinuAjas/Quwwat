"""Cycles materials for Good Hope Flats: the approved outside colours, and the finishes inside.

Colours are linear. The outside ones are the values in Good Hope/3d-model/rt/lib/mats.js.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib'))
import bpy
import numpy as np
from PIL import Image
from bl import G, TEX
import arch

WOOD = f'{TEX}/Wood027_2K-JPG/Wood027_2K_Color.jpg'
WOOD_H = f'{TEX}/Wood027_2K-JPG/Wood027_2K_Roughness.jpg'
_mean = {}


def mean_linear(path):
    if path not in _mean:
        a = np.asarray(Image.open(path).convert('RGB').resize((256, 256)), 'f4') / 255
        _mean[path] = np.where(a > .04045, ((a + .055) / 1.055) ** 2.4, a / 12.92).reshape(-1, 3).mean(0)
    return _mean[path]


def times(c, k):
    return tuple(min(1., x * k) for x in c)


# ------------------------------------------------------------------ outside
def plaster(name, base, dirt=.3, rough=.8, bump=.35):
    """painted render, almost new: faint weather streaks, slightly uneven"""
    g = G(name)
    p = g.pos()
    big, mid, fine = g.noise(p, .45, 5, .6), g.noise(p, 4.2, 6, .68), g.noise(p, 45, 3, .6)
    streak = g.smooth(g.noise(g.map(p, (2.6, 2.6, .13)), 1, 6, .7), .52, .80)
    up = g.sep(g.geo('Normal'))[2]
    side = g.sub(1, g.ma('ABSOLUTE', up))
    c = g.mix(g.rng(big, .3, .7), times(base, .95), times(base, 1.04))
    c = g.mix(g.mul(g.mul(streak, side), .26 * dirt), c, times(base, .55))
    c = g.mix(g.mul(g.smooth(mid, .60, .82), .20 * dirt), c, times(base, .68))
    c = g.mix(g.mul(g.smooth(up, .5, .95), .38 * dirt), c, times((.42, .40, .36), .8))
    return g.done(g.pb(c, g.rng(mid, .3, .7, rough - .06, rough + .06), g.bump(g.add(g.mul(fine, .4), g.mul(mid, .6)), bump, .004), Specular_IOR_Level=.35))


def brick(name='brick', base=(.135, .0075, .0060)):
    """the red facing brick, 235 x 78 mm"""
    g = G(name)
    u = g.uv()
    b = g.n('TexBrick', offset=.5)
    g.set(b.inputs['Vector'], u)
    for k, v in {'Scale': 1, 'Mortar Size': .0055, 'Mortar Smooth': .3, 'Bias': 0, 'Brick Width': .235, 'Row Height': .078, 'Color1': (0, 0, 0), 'Color2': (1, 1, 1), 'Mortar': (.5, .5, .5)}.items():
        g.set(b.inputs[k], v)
    r, n, f = g.bw(b.outputs['Color']), g.noise(g.pos(), 9, 6, .7), g.noise(g.pos(), 80, 3, .7)
    c = g.ramp(r, [(0, times(base, .62)), (.45, base), (.8, times(base, 1.35)), (1, (.170, .014, .010))])
    c = g.mix(1, c, g.ramp(n, [(.3, .78), (.55, 1.), (.75, 1.25)]), 'MULTIPLY')
    c = g.mix(b.outputs['Fac'], c, (.105, .022, .018))
    h = g.add(g.sub(1, b.outputs['Fac']), g.mul(f, .3))
    return g.done(g.pb(c, .82, g.bump(h, .8, .006), Specular_IOR_Level=.3))


def curtain_wall(name='blueglass'):
    """blue reflective glass: every pane leans a touch differently, so the reflection breaks up at the joints"""
    g = G(name)
    s = g.sep(g.uv('JS'))
    cell = g.comb(g.ma('FLOOR', s[0]), g.ma('FLOOR', s[1]), 0)
    w = g.n('TexWhiteNoise', noise_dimensions='3D')
    g.set(w.inputs['Vector'], cell)
    lean = g.scalev(g.vm('SUBTRACT', w.outputs['Color'], (.5, .5, .5)), .0075)
    soft = g.scalev(g.vm('SUBTRACT', g.noise(g.pos(), .9, 2, k='Color'), (.5, .5, .5)), .007)
    n = g.vm('NORMALIZE', g.vm('ADD', g.vm('ADD', g.geo('Normal'), lean), soft))
    deep = g.pb((.010, .042, .170), .10, n, Specular_IOR_Level=.4)
    mirror = g.bsdf('Glossy', Color=(.50, .70, 1.), Roughness=.004, Normal=n)
    outside_ = g.mixs(g.ma('MAXIMUM', g.fres(1.9, n), .52), deep, mirror)
    # from the rooms behind it you can see out through the blue
    through = g.mixs(.06, g.bsdf('Transparent', Color=(.34, .52, .80)), g.bsdf('Glossy', Color=(1, 1, 1), Roughness=.01))
    return g.done(g.mixs(g.geo('Backfacing'), outside_, through))


def thin_glass(name, tint=(.93, .955, .945), ior=1.5, rough=.0, wave=.004, view=1.):
    """one sheet of glass that lets light and shadows through; view < 1 darkens only what the camera sees through it,
    the way a photographer balances a bright window with a room"""
    g = G(name)
    n = g.bump(g.noise(g.pos(), 1.3, 2), .04, wave)
    t = g.bsdf('Transparent', Color=tint if view == 1 else g.mix(g.lp('Is Camera Ray'), tint, times(tint, view)))
    m = g.bsdf('Glossy', Color=(1, 1, 1), Roughness=rough, Normal=n)
    f0 = ((ior - 1) / (ior + 1)) ** 2 * 1.9  # both faces of the sheet; worked out from the angle, so it is the same from both sides
    return g.done(g.mixs(g.add(f0, g.mul(1 - f0, g.ma('POWER', g.lw(.5, 'Facing', n), 5))), t, m))


def grain(g, u, target, scale=(.9, .9), contrast=1.0):
    """the scanned wood, moved to another colour but keeping its grain"""
    m = mean_linear(WOOD)
    c = g.tex(WOOD, u, (*scale, 1))
    c = g.mix(1, c, tuple(t / x for t, x in zip(target, m)), 'MULTIPLY')
    return g.mix(contrast, target, c) if contrast < 1 else c


def wood(name, target, scale=(.9, .9), rough=.42, coat=.12, contrast=.8, vary=.16, uvname=''):
    g = G(name)
    r = g.attr('r')
    u = g.vm('ADD', g.uv(uvname), g.comb(g.mul(r, 7.3), g.mul(r, 3.9), 0))
    c = grain(g, u, target, scale, contrast)
    c = g.hsv(c, .5, 1, g.rng(r, 0, 1, 1 - vary, 1 + vary))
    n = g.bump(g.tex(WOOD_H, u, (*scale, 1), data=True), .22, .0015)
    return g.done(g.pb(c, rough, n, Coat_Weight=coat, Coat_Roughness=.25, Specular_IOR_Level=.45))


def slabs(name, w, h, c1, c2, joint, rough=.8, gap=.004, offset=0., var=.18, bump=.5, uv='xy', coat=0.):
    """rectangular paving or tiles in metres"""
    g = G(name)
    u = g.vm('MULTIPLY', g.pos(), (1, 1, 0)) if uv == 'xy' else g.uv()
    b = g.n('TexBrick', offset=offset)
    g.set(b.inputs['Vector'], u)
    for k, v in {'Scale': 1, 'Mortar Size': gap, 'Mortar Smooth': .15, 'Bias': 0, 'Brick Width': w, 'Row Height': h, 'Color1': (0, 0, 0), 'Color2': (1, 1, 1), 'Mortar': (.5, .5, .5)}.items():
        g.set(b.inputs[k], v)
    r, n, f = g.bw(b.outputs['Color']), g.noise(g.pos(), 3.5, 6, .7), g.noise(g.pos(), 70, 3, .7)
    c = g.mix(r, c1, c2)
    c = g.mix(1, c, g.ramp(n, [(.3, 1 - var), (.55, 1.), (.75, 1 + var * .7)]), 'MULTIPLY')
    c = g.mix(b.outputs['Fac'], c, joint)
    ro = g.bw(g.mix(b.outputs['Fac'], g.rng(n, .3, .7, max(.03, rough - .07), min(1, rough + .07)), .9))
    h_ = g.add(g.sub(1, b.outputs['Fac']), g.mul(f, .12 if rough > .5 else .0))
    return g.done(g.pb(c, ro, g.bump(h_, bump, .004), Specular_IOR_Level=.45, Coat_Weight=coat, Coat_Roughness=.05))


def herringbone_maps(folder):
    """a tileable herringbone: red = random per paver, green = 1 on the paver and 0 in the joint"""
    path = os.path.join(folder, 'herringbone.png')
    if not os.path.exists(path):
        n, cells = 1024, 16
        k = n // cells
        y, x = np.mgrid[0:n, 0:n]
        fx, fy = (x + .5) / k, (y + .5) / k
        i, j = np.floor(fx).astype(int), np.floor(fy).astype(int)
        d = (i - j) % 4
        ox, oy = np.where(d < 2, i - d, i), np.where(d == 2, j - 1, j)
        w, h = np.where(d < 2, 2, 1), np.where(d < 2, 1, 2)
        edge = np.minimum(np.minimum(fx - ox, ox + w - fx), np.minimum(fy - oy, oy + h - fy))
        rnd = np.random.default_rng(3).random((cells, cells))[oy % cells, ox % cells]
        im = np.stack([rnd, np.clip((edge - .035) / .05, 0, 1), np.zeros_like(rnd)], -1)
        Image.fromarray((im * 255).astype('u1')).save(path)
    return path


def pavers(name, folder, c1, c2, joint, size=.105):
    g = G(name)
    s = g.sep(g.tex(herringbone_maps(folder), g.vm('MULTIPLY', g.pos(), (1, 1, 0)), 1 / (16 * size), data=True))
    n, f, big = g.noise(g.pos(), 5, 6, .7), g.noise(g.pos(), 90, 3, .7), g.noise(g.pos(), .5, 5, .6)
    c = g.mix(s[0], c1, c2)
    c = g.mix(1, c, g.ramp(n, [(.3, .80), (.55, 1.), (.75, 1.16)]), 'MULTIPLY')
    c = g.mix(1, c, g.ramp(big, [(.32, .82), (.55, 1.02), (.72, 1.12)]), 'MULTIPLY')
    c = g.mix(g.sub(1, s[1]), c, joint)
    return g.done(g.pb(c, g.rng(n, .3, .7, .68, .86), g.bump(g.add(s[1], g.mul(f, .25)), .7, .005), Specular_IOR_Level=.4))


def lawn_ground(name, a=(.070, .105, .026), b=(.115, .125, .040), soil=(.135, .082, .046), bare=.25):
    g = G(name)
    p = g.pos()
    t = g.tex(f'{TEX}/aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg', p, .22, box=True)
    k = g.rng(g.bw(t), .04, .22, .55, 1.4)
    n, f = g.noise(p, .55, 6, .68), g.noise(p, 13, 5, .75)
    c = g.mix(g.smooth(n, .35, .68), a, b)
    c = g.mix(g.smooth(g.noise(p, .9, 7, .72), .60 - bare * .3, .74 - bare * .2), c, soil)
    c = g.mix(1, c, g.comb(k, k, g.mul(k, .92)), 'MULTIPLY')
    return g.done(g.pb(c, .95, g.bump(g.add(f, k), .8, .04), Specular_IOR_Level=.15))


def forest(name):
    """a wooded hillside seen from far away"""
    g = G(name)
    p = g.pos()
    crowns, big = g.voro(p, .055), g.noise(p, .0021, 5, .6)
    c = g.mix(g.smooth(big, .4, .62), (.026, .055, .014), (.062, .088, .022))
    c = g.mix(1, c, g.ramp(crowns, [(0, 1.45), (.5, 1.), (.9, .45)]), 'MULTIPLY')
    c = g.mix(g.smooth(g.noise(p, .0045, 4, .6), .64, .70), c, (.13, .125, .05))
    return g.done(g.pb(c, .95, g.bump(g.mul(crowns, -1), 1, 9), Specular_IOR_Level=.05))


def outside(folder, wet=0., view=1.):
    """material name in mats.js -> Blender material"""
    paint, metal = arch.m_paint, arch.m_metal
    M = dict(
        white=plaster('gh_white', (.80, .785, .745), .55), ochre=plaster('gh_ochre', (.400, .255, .050), .5), slate=plaster('gh_slate', (.038, .055, .088), .4, .62),
        greywall=plaster('gh_greywall', (.64, .645, .64), .3), soffit=plaster('gh_soffit', (.80, .79, .765), .1), tan=plaster('gh_tan', (.365, .282, .182), .5),
        concrete=plaster('gh_concrete', (.36, .36, .35), .9), coping=plaster('gh_coping', (.58, .57, .54), .7), kerb=plaster('gh_kerb', (.46, .45, .42), .9),
        bwall=plaster('gh_bwall', (.235, .275, .325), .7, .85, .9), housewall=plaster('gh_house', (.70, .655, .565), 1.),
        brick=brick(), wood=wood('gh_slat', (.150, .036, .018), (.7, .7), .5, .1, .85, .22, 'JS'), batten=wood('gh_batten', (.30, .155, .072), (.8, .8), .42, .15, .85, .22, 'JS'),
        black=paint('gh_black', (.018, .019, .021), .42, .15, .0), frame=paint('gh_frame', (.78, .775, .75), .32, .2, .0), plastic=paint('gh_plastic', (.028, .028, .030), .45, 0, 0),
        glass=thin_glass('gh_glass', view=view), smoke=thin_glass('gh_smoke', (.16, .175, .195)), blueglass=curtain_wall(), darkglass=G_dark('gh_darkglass'),
        floor=slabs('gh_floor', .6, .6, (.50, .47, .41), (.55, .52, .455), (.30, .28, .24), .28, .0025, 0, .06, .3),
        asphalt=arch.m_asphalt('gh_asphalt', wet, base=.060), path=slabs('gh_path', .6, .6, (.36, .345, .32), (.43, .415, .385), (.12, .115, .10), .84, .005, 0, .2, .8),
        drive=pavers('gh_drive', folder, (.215, .200, .188), (.325, .300, .280), (.075, .068, .058)), paving=pavers('gh_paving', folder, (.20, .19, .17), (.27, .26, .235), (.07, .065, .055)),
        soil=lawn_ground('gh_soil'), verge=lawn_ground('gh_verge', (.052, .098, .018), (.090, .118, .026), (.150, .092, .050), .20),
        steel=metal('gh_steel', (.56, .57, .58), .30), alloy=metal('gh_alloy', (.52, .53, .55), .30), gold=paint('gh_gold', (.64, .47, .22), .38, .2, 0), chrome=metal('gh_chrome', (.75, .76, .78), .10),
        lamp=lamp('gh_lamp', (1., .74, .42), 9.), letters=paint('gh_letters', (.86, .85, .82), .35, .2, 0), nameplate=granite('gh_nameplate', (.020, .024, .026), (.05, .055, .06), .16),
        fabricwhite=fabric('gh_fabric', (.74, .72, .67), 0), pot=ceramic('gh_pot', (.70, .69, .67), .4), terra=ceramic('gh_terra', (.40, .155, .075), .75), rubber=paint('gh_rubber', (.022, .022, .023), .8, 0, 0))
    return M


def G_dark(name):
    g = G(name)
    return g.done(g.pb((.020, .026, .032), .04, None, Specular_IOR_Level=.8))


# ------------------------------------------------------------------ inside
def lamp(name, c, e):
    g = G(name)
    return g.done(g.emit(c, e))


def paint(name, base, rough=.62, bump=.10):
    """rolled wall paint"""
    g = G(name)
    n = g.noise(g.pos(), 1.1, 5, .6)
    c = g.mix(g.rng(n, .3, .7), times(base, .97), times(base, 1.025))
    return g.done(g.pb(c, rough, g.bump(g.noise(g.pos(), 170, 3, .6), bump, .0010), Specular_IOR_Level=.4))


def oak_floor(name, target=(.42, .255, .135), rough=.26):
    """1.2 m planks laid along the house"""
    g = G(name)
    u = g.uv()
    b = g.n('TexBrick', offset=.37, offset_frequency=2)
    g.set(b.inputs['Vector'], u)
    for k, v in {'Scale': 1, 'Mortar Size': .0012, 'Mortar Smooth': .1, 'Bias': 0, 'Brick Width': 1.25, 'Row Height': .148, 'Color1': (0, 0, 0), 'Color2': (1, 1, 1), 'Mortar': (.5, .5, .5)}.items():
        g.set(b.inputs[k], v)
    r = g.bw(b.outputs['Color'])
    q = g.vm('ADD', u, g.comb(g.mul(r, 9.7), g.mul(r, 5.3), 0))
    c = grain(g, q, target, (.62, .85), .85)
    c = g.mix(1, c, g.ramp(r, [(0, (.80, .78, .76)), (.35, (.96, .95, .94)), (.7, (1.06, 1.05, 1.04)), (1, (1.20, 1.17, 1.12))]), 'MULTIPLY')
    c = g.mix(b.outputs['Fac'], c, times(target, .22))
    h = g.add(g.sub(1, b.outputs['Fac']), g.mul(g.tex(WOOD_H, q, (.62, .85, 1), data=True), .25))
    ro = g.rng(g.noise(g.pos(), 2.2, 5, .7), .3, .7, rough - .05, rough + .10)
    return g.done(g.pb(c, ro, g.bump(h, .35, .0014), Specular_IOR_Level=.5, Coat_Weight=.12, Coat_Roughness=.12))


def marble(name, base=(.72, .70, .66), vein=(.36, .33, .29), scale=1.0, rough=.10):
    g = G(name)
    p = g.scalev(g.pos(), scale)
    w = g.vm('ADD', p, g.scalev(g.vm('SUBTRACT', g.noise(p, 1.4, 6, .6, k='Color'), (.5, .5, .5)), 1.1))
    v = g.smooth(g.ma('ABSOLUTE', g.sub(g.noise(w, 1.15, 5, .55), .5)), .0, .055, 1, 0)
    v2 = g.smooth(g.ma('ABSOLUTE', g.sub(g.noise(w, 3.1, 5, .6), .5)), .0, .03, 1, 0)
    c = g.mix(g.noise(p, .8, 5, .6), times(base, .9), times(base, 1.08))
    c = g.mix(g.mul(v, .55), c, vein)
    c = g.mix(g.mul(v2, .22), c, vein)
    return g.done(g.pb(c, rough, None, Specular_IOR_Level=.55))


def granite(name, base=(.016, .017, .018), fleck=(.16, .165, .17), rough=.10):
    g = G(name)
    c = g.sep(g.voro(g.pos(), 420, k='Color'))[0]
    d = g.noise(g.pos(), 60, 4, .7)
    k = g.mul(g.smooth(c, .80, .93), g.smooth(d, .42, .62))
    return g.done(g.pb(g.mix(k, base, fleck), rough, None, Specular_IOR_Level=.55))


def ceramic(name, c, rough=.06, coat=.3):
    g = G(name)
    return g.done(g.pb(c, rough, None, Specular_IOR_Level=.55, Coat_Weight=coat, Coat_Roughness=.03))


def laminate(name, c, rough=.22):
    g = G(name)
    return g.done(g.pb(c, rough, g.bump(g.noise(g.pos(), 2.0, 2), .02, .003), Specular_IOR_Level=.5))


def fabric(name, c, trans=.30, weave=900, rough=.9):
    g = G(name)
    s = g.sep(g.uv())
    w = g.add(g.ma('SINE', g.mul(s[0], weave)), g.ma('SINE', g.mul(s[1], weave)))
    n = g.bump(g.add(g.mul(w, .25), g.noise(g.pos(), 40, 3)), .18, .0008)
    v = g.noise(g.pos(), 9, 4, .6)
    col = g.mix(g.rng(v, .3, .7), times(c, .93), times(c, 1.05))
    p = g.pb(col, rough, n, Sheen_Weight=.25, Sheen_Roughness=.5, Specular_IOR_Level=.2)
    return g.done(g.mixs(trans, p, g.bsdf('Translucent', Color=col, Normal=n)) if trans else p)


def sheer(name, c=(.90, .89, .86), open_=.42):
    """voile: part of the light goes straight through"""
    g = G(name)
    facing = g.lw(.35, 'Facing')
    a = g.ma('MAXIMUM', g.sub(open_, g.mul(facing, .5)), .06)
    cloth = g.mixs(.6, g.bsdf('Diffuse', Color=c), g.bsdf('Translucent', Color=c))
    return g.done(g.mixs(a, cloth, g.bsdf('Transparent', Color=(1, 1, 1))))


def steel(name, c, rough):
    g = G(name)
    n = g.noise(g.pos(), 1.6, 3, .5)
    return g.done(g.pb(c, g.rng(n, .3, .7, rough - .02, rough + .03), None, 1.))


def mirror(name):
    g = G(name)
    return g.done(g.bsdf('Glossy', Color=(.90, .92, .91), Roughness=.0))


def lift_steel(name):
    g = G(name)
    s = g.sep(g.uv())
    n = g.noise(g.comb(g.mul(s[0], 900), g.mul(s[1], 4), 0), 1, 3, .6)
    return g.done(g.pb((.60, .60, .59), g.rng(n, .3, .7, .18, .30), g.bump(n, .06, .0008), 1.))


def inside():
    p, m = arch.m_paint, steel
    return dict(
        wall=paint('in_wall', (.80, .775, .725)), ceiling=paint('in_ceiling', (.86, .855, .84), .7, .05), sage=paint('in_sage', (.255, .300, .225)), sand=paint('in_sand', (.56, .435, .295)), blue=paint('in_blue', (.20, .27, .33)),
        cut=paint('in_cut', (.045, .060, .052), .7, 0), outer=plaster('in_outer', (.80, .785, .745), .3), skirting=laminate('in_skirting', (.74, .72, .68), .3),
        oak=oak_floor('in_oak'), tile=slabs('in_tile', .6, .6, (.62, .595, .545), (.66, .635, .585), (.40, .38, .34), .12, .0016, 0, .05, .15, 'uv'), lobbytile=slabs('in_lobbytile', .8, .8, (.50, .51, .47), (.55, .56, .515), (.30, .30, .27), .08, .0016, 0, .08, .15, 'uv'),
        greentile=slabs('in_greentile', .3, .3, (.075, .150, .108), (.100, .190, .138), (.25, .29, .25), .12, .0028, 0, .12, .3, 'uv'), greenfloor=slabs('in_greenfloor', .3, .3, (.135, .225, .170), (.165, .265, .205), (.25, .28, .25), .3, .0028, 0, .12, .3, 'uv'),
        whitetile=slabs('in_whitetile', .3, .6, (.74, .73, .70), (.77, .76, .73), (.50, .49, .46), .08, .002, 0, .03, .3, 'uv'), subway=slabs('in_subway', .20, .066, (.70, .705, .67), (.76, .765, .73), (.44, .44, .41), .07, .0024, .5, .05, .5, 'uv'),
        balcony=slabs('in_balcony', .3, .3, (.40, .435, .36), (.45, .485, .405), (.24, .26, .21), .4, .003, 0, .1, .4, 'uv'),
        teak=wood('in_teak', (.270, .125, .055), (.9, .9), .34, .25, .9, .10), oakwood=wood('in_oakwood', (.40, .235, .120), (.9, .9), .42, .05, .8, .10), walnut=wood('in_walnut', (.115, .050, .022), (.9, .9), .38, .1, .9, .1),
        white=laminate('in_white', (.80, .79, .765)), cream=laminate('in_cream', (.72, .68, .60), .3), green=laminate('in_green', (.115, .165, .115), .35), greylam=laminate('in_greylam', (.30, .31, .30), .4),
        granite=granite('in_granite'), step=granite('in_step', (.34, .335, .32), (.16, .16, .155), .22), sill=granite('in_sill', (.022, .024, .024), (.12, .125, .12), .14), quartz=marble('in_quartz', (.74, .725, .69), (.46, .43, .38), 1.6, .12), marble=marble('in_marble', (.60, .555, .47), (.30, .235, .165), .9, .09),
        steel=m('in_steel', (.60, .60, .60), .24), brushed=lift_steel('in_brushed'), chrome=m('in_chrome', (.80, .81, .82), .07), brass=m('in_brass', (.72, .49, .21), .22), black=p('in_black', (.016, .016, .017), .38, .1, 0), blackglass=ceramic('in_blackglass', (.006, .006, .007), .03),
        ceramic=ceramic('in_ceramic', (.82, .82, .80)), clay=ceramic('in_clay', (.40, .17, .085), .7, 0), plastic=laminate('in_plastic', (.80, .80, .78), .35), mirror=mirror('in_mirror'), glass=thin_glass('in_glass'), frost=thin_glass('in_frost', (.80, .86, .84), 1.5, .35),
        linen=fabric('in_linen', (.60, .53, .42), .28), sheer=sheer('in_sheer'), greencloth=fabric('in_greencloth', (.105, .165, .095), .15), ochrecloth=fabric('in_ochrecloth', (.50, .27, .055), .15), whitecloth=fabric('in_whitecloth', (.80, .79, .76), .2), towel=fabric('in_towel', (.70, .62, .50), .0, 420),
        soil=paint('in_soil', (.035, .024, .016), 1, 1), paper=paint('in_paper', (.78, .77, .73), .8, 0), red=laminate('in_red', (.40, .030, .018), .4), orange=laminate('in_orange', (.60, .185, .018), .42), lime=laminate('in_lime', (.215, .300, .035), .42), coir=fabric('in_coir', (.135, .080, .038), .35), yellow=laminate('in_yellow', (.62, .36, .03), .4), leaf=laminate('in_leaf', (.055, .125, .022), .45), bluebook=laminate('in_bluebook', (.04, .10, .20), .6),
        cove=lamp('in_cove', (1., .70, .40), 6.), down=lamp('in_down', (1., .80, .56), 40.), bulb=lamp('in_bulb', (1., .68, .36), 26.), sign=lamp('in_sign', (.95, .97, 1.), 3.))
