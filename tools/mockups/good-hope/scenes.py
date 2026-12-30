"""What is in each Good Hope picture."""
import numpy as np
import interior
from house import F, GoodHope


# (kind, x, y, heading in degrees, paint). Traffic keeps to the left: towards +x on the plot side of the road
TRAFFIC = [('SUV', -1.2, -15.55, 180, 'White'), ('Sedan', 21.5, -12.0, 0, 'Red'), ('Hatch', 47, -15.5, 180, 'Blue'), ('Sedan', 74, -12.1, 0, 'Silver'), ('SUV', 98, -15.5, 180, 'Grey')]
YARD = [('Hatch', 8.3, -8.6, 84, 'Silver'), ('SUV', 27.2, -3.2, 180, 'Grey'), ('Sedan', -4.4, -3.3, 0, 'Pearl')]
PEOPLE = [  # (name, (x, y), looking towards or angle, height to start looking for the floor)
    ('f_saree2', (24.4, -9.25), 180, 0), ('f_kurta', (24.9, -9.75), 172, 0), ('m_shirt', (-6.6, -9.3), 0, 0), ('boy', (-7.3, -9.05), 4, 0),
    ('m_mundu', (12.3, -7.4), (9, -12), 0), ('f_abaya_walk', (15.0, -3.6), 96, 0), ('girl', (15.75, -3.95), 100, 0), ('m_stripe', (17.6, -2.0), (15, -2.6), 0),
    ('f_kurta_h', (8.9, 1.25), -100, 3.7), ('m_old', (20.6, 1.2), -95, 9.8), ('f_abaya2', (1.7, .55), -120, 6.75), ('m_tee', (11.0, 1.2), -70, 12.85)]


def rooms_behind_windows(w, floors=range(5), flats=('LF', 'RF')):
    a, b = interior.typical(flats=flats, seed=2), interior.typical(flats=flats, seed=9, shift=1)
    for n in floors:
        w.furnish((a, b)[n % 2], n)


def flock(w, rows, dist, right, up, kinds=('egret_glide', 'egret_down', 'egret_up', 'egret_mid'), heading=-70, size=1.15):
    """egrets in a loose line, placed as seen from the camera"""
    f = w.tgt - w.cam
    f = f * [1, 1, 0] / np.hypot(f[0], f[1])
    r, h0, g = np.array([f[1], -f[0], 0]), np.degrees(np.arctan2(f[1], f[0])), np.random.default_rng(4)
    out = []
    for i in range(rows):
        p = w.cam + f * (dist + i * 1.6 + g.normal(0, .5)) + r * (right + i * 2.1 + g.normal(0, .3)) + [0, 0, up - i * .45 + g.normal(0, .25)]
        out.append((kinds[i % len(kinds)], p, h0 + heading + g.normal(0, 3), g.normal(0, 5), g.uniform(1, 4), size))
    return out


def outside(sh):
    """the whole building from across the road, with traffic, people and birds"""
    w = surroundings(sh)
    rooms_behind_windows(w)
    w.life(TRAFFIC + YARD, PEOPLE, flock(w, 7, 62, 8, 14) + [('kite_glide', w.cam + np.array([13., 27., 13.5]), 150, -20, 3, 1.1)])
    return w


def walk(sh):
    """eye level, just inside the gate"""
    w = surroundings(sh)
    rooms_behind_windows(w)
    w.life([c for c in TRAFFIC if abs(c[1] - w.cam[0]) > 6] + [('SUV', 25.4, -3.3, 180, 'Grey')], [('m_shirt', (9.3, -4.6), 28, 0), ('boy', (9.9, -5.1), 30, 0), ('f_saree1', (12.75, .25), (9, -6), 0), ('f_kurta', (17.8, -4.4), 188, 0),
           ('m_mundu', (12.35, -7.3), (9, -5), 0), ('f_kurta_h', (8.9, 1.25), -100, 3.7), ('m_old', (20.6, 1.2), -95, 6.75)], flock(w, 6, 46, *sh.get('birds', (26, 19))))
    return w


def cutaway(sh):
    """the building opened at the third storey, to look into its four flats"""
    n = sh['level']
    top = F(n) + sh['cut']
    w = GoodHope(sh)
    w.building(top)
    w.ground()
    w.index()
    w.plants(top)
    w.horizon()
    w.light()
    w.furnish(interior.typical(sh['cut']), n)
    rooms_behind_windows(w, range(n))
    w.life(TRAFFIC + YARD, [p for p in PEOPLE if p[3] < F(n) - 1], [])
    return w


def top(sh):
    """the plot from straight above, for the plan of the routes"""
    w = surroundings(sh, horizon=False)
    w.life(TRAFFIC + YARD, [p for p in PEOPLE if p[3] < 1], [])
    return w


def surroundings(sh, horizon=True):
    w = GoodHope(sh)
    w.building()
    w.ground()
    w.index()
    w.plants()
    if horizon:
        w.horizon()
    w.light()
    return w


def room(sh):
    """inside one flat or the lobby; openings lists where daylight comes in: (axis, from, to, sill, top, position, inward)"""
    w = surroundings(sh)
    n = sh['level']
    f = interior.typical(flats=sh['flats'])
    w.furnish(f, n)
    w.lamps(f, n, sh['box'], *sh.get('lamps', (9., 5.)))
    for axis, a0, a1, z0, z1, p, inward in sh.get('openings', ()):
        w.portal(axis, a0, a1, F(n) + z0, F(n) + z1, p, inward)
    if sh.get('life'):
        w.life(TRAFFIC + YARD, [p for p in PEOPLE if p[3] < 1], flock(w, 6, 45, *sh['life']))
    return w


def plan(sh):
    """one furnished floor, looked at from straight above, to check it against the plan"""
    w = GoodHope(sh)
    w.furnish(interior.typical(2.2), 2)
    w.light()
    return w


def build(name, sh):
    return globals()[sh.get('scene', name)](sh)
