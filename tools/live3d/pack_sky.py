"""sky pictures for the live scene: cube-root coded, so dark blue and bright cloud both keep their steps"""
from live_paths import *
import numpy as np,os; from PIL import Image
from scipy.ndimage import gaussian_filter1d,median_filter
D=LIVE; z=np.load(D+'sky.npz'); M=36.; os.makedirs(D+'out/sky',exist_ok=True)
def store(x,name,q=88):
    p=D+'out/sky/'+name+'.webp'; Image.fromarray((np.clip(x/M,0,1)**(1/3)*255+.5).astype('u1')).save(p,quality=q,method=6,use_sharp_yuv=True); print(name,x.shape,os.path.getsize(p)//1024,'KB')
def resize(x,W,H): return np.stack([np.asarray(Image.fromarray(x[...,k]).resize((W,H),Image.LANCZOS)) for k in range(3)],-1)
b=median_filter(z['band'],size=(3,3,1)); H,W=b.shape[:2]; lo,hi=z['el']
r=int((hi-.5)/(hi-lo)*H); soft=gaussian_filter1d(b[r],60,axis=0,mode='wrap'); k=np.clip((np.arange(H-r)/(H-r)*3),0,1)[:,None,None]; b[r:]=b[r]*(1-k)+soft*k # below the horizon the sky is made of upright stripes: it fades out of its lowest row instead
store(resize(b,6144,round(6144*H/W)),'sky-horizon'); store(resize(b,4096,H//2),'sky-horizon-small') # 4096 = the widest picture every phone takes
store(z['dome'],'sky-dome')
