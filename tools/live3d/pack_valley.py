"""Valley floor (light x colour, 1.4 km square) -> ground-valley.webp and, for phones, ground-valley-small.webp: cube root of radiance / 3"""
from live_paths import *
import numpy as np,os; from exr import *; from PIL import Image; from scipy.ndimage import median_filter,gaussian_filter
ch=channels(LIVE+'raw/valley_1536.exr'); L=(get(ch,'Diffuse Direct')+get(ch,'Diffuse Indirect'))*get(ch,'Diffuse Color'); m=median_filter(L,size=(3,3,1)); L=np.where(L>m*2+.02,m,L)
z=LIVE+'raw/valley_part.npz'
if os.path.exists(z):   # around the road outside the south gate
    z=np.load(z); i0,i1,j0,j1=z['at']; q=z['L'].astype(L.dtype); y,x=np.mgrid[0:q.shape[0],0:q.shape[1]]; w=np.clip(np.minimum(np.minimum(x,q.shape[1]-1-x),np.minimum(y,q.shape[0]-1-y))/6,0,1)[...,None]; b=L[j0:j1,i0:i1]; print('gate part: before',b.mean().round(4),'after',q.mean().round(4)); b[:]=b*(1-w)+q*w
print(L.shape,'p1 p50 p99 max',np.percentile(L,[1,50,99,100]).round(4)); 
half=np.stack([np.asarray(Image.fromarray(L[...,k].astype('f4')).resize((1024,1024),Image.BOX)) for k in range(3)],-1)
for l,name,q in((L,'ground-valley.webp',78),(half,'ground-valley-small.webp',74)):
    x=np.cbrt(np.clip(l/3,0,1))*255; r=np.random.default_rng(1).random(x.shape[:2])[...,None]-.5; o=WEB+name; Image.fromarray(np.clip(np.round(x+r),0,255).astype('u1')).save(o,quality=q,method=6,use_sharp_yuv=True); print(name,os.path.getsize(o)//1024,'KB')
