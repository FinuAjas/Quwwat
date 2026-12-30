"""Water ripples (slopes) and the light net they throw on the pool floor, both repeating every 4 m -> surface/water.webp (red, green = slope x, y) and surface/caustics.webp"""
from live_paths import *
import numpy as np,os; from PIL import Image; from scipy.ndimage import gaussian_filter
T=4.; O=WEB+'surface/'; rng=np.random.default_rng(8); W=[]
while len(W)<64:
    lam=np.exp(rng.uniform(np.log(.17),np.log(1.7))); a=rng.normal(.6,1.15); m,n=np.round(T/lam*np.cos(a)),np.round(T/lam*np.sin(a)); r=np.hypot(m,n)
    if r<2 or any((q[0]==m and q[1]==n) for q in W): continue
    lam=T/r; W.append((m,n,.0024*lam**.95*rng.uniform(.5,1.2),rng.random()*6.283))
def field(x,y):
    h=np.zeros_like(x);gx=np.zeros_like(x);gy=np.zeros_like(x)
    for m,n,a,p in W: t=2*np.pi*(m*x+n*y)/T+p; c=np.cos(t)*a*2*np.pi/T; h+=a*np.sin(t); gx+=c*m; gy+=c*n
    return h,gx,gy
px=512; x=(np.arange(px)+.5)/px*T; X,Y=np.meshgrid(x,x); h,gx,gy=field(X,Y); R=.5; print('slope rms',gx.std().round(3),gy.std().round(3),'max',np.abs(gx).max().round(2),'height',h.std().round(4))
im=np.stack([.5+gx/(2*R),.5+gy/(2*R),np.full_like(gx,.5)],-1); im=np.asarray(Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')).resize((256,256),Image.LANCZOS)); Image.fromarray(im).save(O+'water.webp',quality=88,method=6)
ss=6; res=px/T; s=-np.array([.0,.9397,.342]); out=np.zeros((px,px)); depth=1.55; e=1/1.333   # light from one side at 20 degrees
s=-np.array([np.sin(np.radians(238))*np.cos(np.radians(20)),np.cos(np.radians(238))*np.cos(np.radians(20)),np.sin(np.radians(20))])
for j in range(ss):
    for i in range(ss):
        x=(np.arange(px)+(i+.5)/ss)/res; y=(np.arange(px)+(j+.5)/ss)/res; X,Y=np.meshgrid(x,y); h,gx,gy=field(X,Y); n=np.stack([-gx,-gy,np.ones_like(gx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); c=-(n@s); k=1-e*e*(1-c*c); t=e*s+(e*c-np.sqrt(np.maximum(k,0)))[...,None]*n; q=(depth+h)/-t[...,2]; U=((X+t[...,0]*q)*res).astype(int)%px; V=((Y+t[...,1]*q)*res).astype(int)%px; np.add.at(out,(V,U),1)
o=gaussian_filter(out,1.0,mode='wrap')/(ss*ss); print('net mean',o.mean().round(3),'p1 p50 p99',np.percentile(o,[1,50,99]).round(2)); c=(np.sqrt(np.clip(o/4,0,1))*255).astype('u1'); Image.fromarray(c).save(O+'caustics.webp',quality=62,method=6); print([(f,os.path.getsize(O+f)//1024) for f in('water.webp','caustics.webp')]); Image.fromarray(np.concatenate([np.asarray(Image.fromarray(im).resize((512,512)))[...,0],c],1)).save(LIVE+'t_water.png')
