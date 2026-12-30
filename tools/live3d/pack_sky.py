"""sky pictures for the live scene: cube-root coded, so dark blue and bright cloud both keep their steps"""
from live_paths import *
import numpy as np,os; from PIL import Image
from scipy.ndimage import median_filter
D=LIVE; z=np.load(D+'sky.npz'); M=36.; enc=lambda x:(np.clip(x/M,0,1)**(1/3)*255+.5).astype('u1')
eq=np.roll(z['eq'][:256],-256,axis=1); # left edge = north, as in the strip
b=median_filter(z['band'],size=(3,3,1)); os.makedirs(D+'out/sky',exist_ok=True)
Image.fromarray(enc(eq)).save(D+'out/sky/sky-dome.webp',quality=88,method=6); Image.fromarray(enc(b)).save(D+'out/sky/sky-horizon.webp',quality=82,method=6); print([(f,os.path.getsize(D+'out/sky/'+f)//1024) for f in os.listdir(D+'out/sky')],'ground',z['eq'][400,0])
