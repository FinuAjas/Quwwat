"""Light on the people who stand still, from six sides (as for the parked cars in plants_light.py).

Writes work/people_place.json, which people.py copies into people.json. Places as in src/goodhope/people.js."""
from common import *
from lightbake import without_sunlight

F = lambda n: .6 + 3.05 * n
PLACES = dict(m_mundu=(12.3, -7.3, 0), m_stripe=(17.6, -2.05, 0), f_kurta_h=(8.9, 1.18, F(1)), m_old=(20.6, 1.12, F(3)), f_abaya2=(1.7, .5, F(2)), m_tee=(11.0, 1.12, F(4)))
SIX = np.array([[0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]], 'f8')  # south (towards the road), north, west, east, up, down


def main():
    import outside
    outside.build(cars=False)
    at = np.array([[x, y, z + h] for x, y, z in PLACES.values() for h in (.75, 1.45)])
    light = without_sunlight(np.repeat(at, 6, 0), np.tile(SIX, (len(at), 1)), 768).reshape(len(PLACES), 2, 6, 3).mean(1)
    dump('people_place', {k: v.round(4).tolist() for k, v in zip(PLACES, light)})
    for k, v in zip(PLACES, light):
        log(k, 'south', v[0].round(2), 'north', v[1].round(2), 'up', v[4].round(2), 'down', v[5].round(2))


if __name__ == '__main__':
    main()
