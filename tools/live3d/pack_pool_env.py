"""raw/pool_env.exr -> out/sky/around.webp : the panorama that cars, windows and water mirror; left edge = north, cube-root coded like the sky (1 = 36)"""
from live_paths import *
import sys; from exr import *; from PIL import Image; import os
D=LIVE; c=get(channels(D+'raw/pool_env.exr'),'Combined'); H,W=c.shape[:2]; c=np.roll(c,-W//2,axis=1); e=(np.clip(c/36.,0,1)**(1/3)*255+.5).astype('u1')
o=WEB+'sky/pool.webp'; Image.fromarray(e).save(o,quality=80,method=6); print(W,H,os.path.getsize(o)//1024,'KB; mean light from above',c[:H//2].mean((0,1)).round(3),'below',c[H//2:].mean((0,1)).round(3))
