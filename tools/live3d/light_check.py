"""Does the picture of the ground's light still fit the scene? After something was added or moved its shadow may be missing, or an old one may lie around.
light_check.py bake   bakes the ground once more, small (5 minutes), and compares; without `bake` it compares with the last one -> a list of places, and raw/light_check.png
(blue: a shadow is missing on the page, red: an old one is still there). To mend them: ground_spots.py with rectangles around the places, pack_light.py, publish.py.
Not a fault: the water of the pool (its picture holds the light on the surface), painted lines, the feet of trees, and slopes in full sun (the picture ends at 6)."""
from live_paths import *
import subprocess; import numpy as np; from light_code import from_picture; from PIL import Image; from scipy.ndimage import label, find_objects, gaussian_filter
SRC = LIVE + 'raw/light_896.npy'; WIDE = 224; WEST, NORTH = -96, -84   # metres; x and z of the corner at the top left
if __name__ == '__main__':
    if 'bake' in sys.argv: subprocess.run([sys.executable, '-B', HERE + '/ground_light.py', '4', '96'], check=True)
    new = np.load(SRC).astype('f4').mean(-1); H, W = new.shape; k = W / WIDE
    p = from_picture(Image.open(WEB + 'ground-light.webp').convert('RGB')).mean(-1)[:round(H * 4096 / W)]
    a, b = np.cbrt(np.asarray(Image.fromarray(p).resize((W, H), Image.BOX))), np.cbrt(np.minimum(new, 6)); edge = gaussian_filter(np.hypot(*np.gradient(gaussian_filter(a, .8))), 1.2)
    d = gaussian_filter(b - a, 1.3); d = np.sign(d) * np.maximum(0, np.abs(d) - edge * .35)   # the edge of a shadow may sit half a point aside
    lab, n = label(np.abs(d) > .045, np.ones((3, 3))); found = []
    for i, s in enumerate(find_objects(lab), 1):
        m = lab[s] == i; area = m.sum() / k ** 2; v = float(d[s][m].mean())
        if area * abs(v) > .15: found.append((area * abs(v), area, [s[1].start / k + WEST, s[1].stop / k + WEST, s[0].start / k + NORTH, s[0].stop / k + NORTH], v))
    print(len(found), 'places where the light differs')
    for _, area, (x0, x1, z0, z1), v in sorted(found, reverse=True)[:40]: print(f'{area:6.1f} m²  x {x0:.1f} to {x1:.1f}, z {z0:.1f} to {z1:.1f}  {"shadow missing" if v < 0 else "old shadow"} {v:+.2f}   ground_spots: {x0 - 2:.0f},{-z1 - 2:.0f},{x1 + 2:.0f},{-z0 + 2:.0f}')
    w = np.clip(np.abs(d) / .15, 0, 1)[..., None]; im = np.repeat((np.clip(a / 1.82, 0, 1) * 200)[..., None], 3, -1) * (1 - w) + np.where((d > 0)[..., None], [255, 40, 40], [60, 90, 255]) * w
    Image.fromarray(im.astype('u1')).resize((W * 2, H * 2), Image.LANCZOS).save(LIVE + 'raw/light_check.png')
