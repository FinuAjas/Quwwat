"""Four small repeating bark pictures side by side: two trees, coconut, areca."""
from live_paths import *
import numpy as np; from PIL import Image; from scipy.ndimage import gaussian_filter
T=MOCK+'/dl/'; import glob,os
f1=glob.glob(T+'**/bark_brown_02_diff_2k.jpg',recursive=True)[0]; f2=glob.glob(T+'**/bark/willow_color_1k.jpg',recursive=True)[0]; W,H=128,256
def load(f,k): a=np.asarray(Image.open(f).convert('RGB').resize((W,H),3),'f4')/255; a=a**2.2; g=a.mean((0,1)); a=g+(a-g); return a*k/a.mean()
rng=np.random.default_rng(2)
def tile_noise(sx,sy): return (lambda n:(n-n.min())/np.ptp(n))(gaussian_filter(rng.normal(size=(H,W)),(sy,sx),mode='wrap'))
def palm(c1,c2,rings,fib):
    y=(np.arange(H)+.5)/H; w=(tile_noise(9,3)-.5)*.35; t=np.abs(((y[:,None]*rings+w)%1)*2-1); s=np.clip((t-.05)/.45,0,1); s=s*s*(3-2*s); c=np.array(c2)+(np.array(c1)-np.array(c2))*s[...,None]; k=tile_noise(.6,9); c=c*(1-fib*.6*(k[...,None]-.2)); l=np.clip((tile_noise(7,9)-.52)/.2,0,1)[...,None]*.45; return c*(1-l)+np.array([.33,.33,.29])*l
im=np.concatenate([load(f1,.085),load(f2,.075),palm((.20,.17,.135),(.10,.083,.065),6,.55),palm((.24,.235,.17),(.15,.14,.09),5,.35)],1); o=LIVE+'out/plants/bark.webp'; Image.fromarray((np.sqrt(np.clip(im/.42,0,1))*255+.5).astype('u1')).save(o,quality=70,method=6); print(os.path.getsize(o)//1024,'KB',im.shape)
