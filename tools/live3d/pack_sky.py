"""sky pictures for the live scene (how brightness and colours are stored: mockups/lib/skycode.py)"""
from live_paths import *
import numpy as np,os; from PIL import Image
from scipy.ndimage import gaussian_filter1d,median_filter
import skycode
D=LIVE; z=np.load(D+'sky.npz')
def store(x,name,q): print(name,x.shape,skycode.store(x,D+'out/sky/'+name+'.webp',q),'KB')
def resize(x,W,H): return np.stack([np.asarray(Image.fromarray(x[...,k]).resize((W,H),Image.LANCZOS)) for k in range(3)],-1)
b=median_filter(z['band'],size=(3,3,1)); H,W=b.shape[:2]; lo,hi=z['el']
r=int((hi-.5)/(hi-lo)*H); soft=gaussian_filter1d(b[r],60,axis=0,mode='wrap'); k=np.clip((np.arange(H-r)/(H-r)*3),0,1)[:,None,None]; b[r:]=b[r]*(1-k)+soft*k # below the horizon the sky is made of upright stripes: it fades out of its lowest row instead
store(resize(b,6144,round(6144*H/W)),'sky-horizon',82); store(resize(b,4096,round(4096*H/W)),'sky-horizon-small',80) # 4096 = the widest picture every phone takes
store(z['dome'],'sky-dome',82)
