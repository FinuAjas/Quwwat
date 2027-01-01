"""How the skies of both live models are stored: the logarithm of the brightness, and the colours twice as strong as they are.

A picture file has 256 steps per colour, and the compression rounds the colours of every square of 16 dots. With a cube root
one such step was 6 % of the red in a blue sky: the squares showed as pink and violet tiles. Now every step is about 2 %, at
the same size. Read by `sky` in src/hero/lighting.js, which has the same three numbers.
"""
import os

import numpy as np

DARK, HIGH, VIVID = .08, 24., 2.  # below DARK the steps are even ones, so black stays black; the brightest value (the sun's surroundings are white beyond); how much the colours are strengthened
STOPS = np.log2(HIGH / DARK + 1)


def code(c):
    p = np.log2(np.maximum(c, 0) / DARK + 1) / STOPS
    grey = (p @ np.array([.299, .587, .114]))[..., None]
    return np.clip(grey + (p - grey) * VIVID, 0, 1)


def decode(p):
    grey = (p @ np.array([.299, .587, .114]))[..., None]
    return np.maximum(DARK * (2 ** ((grey + (p - grey) / VIVID) * STOPS) - 1), 0)


def store(c, path, quality):
    """writes a WebP picture; returns its size in KB. No noise against bands: at any useful size the compression turns it into small squares"""
    from PIL import Image
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray((code(np.asarray(c, 'f4')) * 255 + .5).astype('u1')).save(path, quality=quality, method=6, use_sharp_yuv=True)
    return os.path.getsize(path) // 1024
