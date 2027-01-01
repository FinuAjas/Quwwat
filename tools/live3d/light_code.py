"""How the light on the ground is kept in a picture. src/hero/ground.js turns it back (LIGHT_OF there, `brightest`, `sun` and `spread` in config.js).

The picture holds the cube root of light / 6: fine steps in the dark. WebP is rough with colours (half the resolution, coarse steps),
which showed as pink and green blotches in the shade. So the colour of the sun is divided out, which leaves sunlit ground grey, and the
colours that remain are kept three times as strong as they are: when the shader makes them weak again, the faults of the compression
shrink with them."""
import numpy as np

BRIGHTEST, SPREAD = 6., 3.
SUN = np.array([1., .934, .840], 'f4') / .96   # cube root of the colour of sunlit ground, with a little room above it


def to_picture(light):
    v = np.cbrt(np.clip(light / np.maximum(light.max(-1, keepdims=True), BRIGHTEST), 0, 1)) / SUN   # brighter spots, such as a steep ramp facing the sun, keep their colour
    grey = np.minimum(v.mean(-1, keepdims=True), 1)
    d = (v - grey) * SPREAD
    room = np.where(d > 0, (1 - grey) / np.maximum(d, 1e-6), grey / np.maximum(-d, 1e-6)).min(-1, keepdims=True)   # a colour too strong for the picture becomes as strong as it can be
    noise = np.random.default_rng(1).random(v.shape[:2])[..., None] - .5   # against steps in soft shadows
    return np.clip(np.round((grey + d * np.minimum(room, 1)) * 255 + noise), 0, 255).astype('u1')


def from_picture(picture):
    v = np.asarray(picture).astype('f4') / 255
    grey = v.mean(-1, keepdims=True)
    return ((grey + (v - grey) / SPREAD) * SUN) ** 3 * BRIGHTEST
