"""raw EXR + sky plate -> graded picture"""
import sys,json; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; import numpy as np, post, shots

from scipy.ndimage import zoom,gaussian_filter
n=sys.argv[1]; sh=shots.get(n); d=sh['dir']; r=post.read(d+'/raw.exr'); 
import OpenEXR; f=OpenEXR.File(d+'/raw.exr',separate_channels=True); ch={}
for p in f.parts: ch.update({k:v.pixels for k,v in p.channels.items()})
if __import__('os').path.exists(d+'/patches.json'):   # small areas that were rendered again
    for i,(x0,y0,x1,y1) in enumerate(json.load(open(d+'/patches.json'))):
        q={k:v.pixels for p in OpenEXR.File(d+f'/patch{i}.exr',separate_channels=True).parts for k,v in p.channels.items()}; m=np.zeros(r['rgb'].shape[:2]); h_,w_=m.shape; m[y0+4*(y0>0):y1-4*(y1<h_),x0+4*(x0>0):x1-4*(x1<w_)]=1; m=gaussian_filter(m,1.5); m[:y0]=m[y1:]=0; m[:,:x0]=m[:,x1:]=0; b=m>.5   # soft edge, but only where there is something new
        for k in ch: ch[k]=np.where(b,q[k],ch[k]) if ('Depth' in k or 'Mist' in k) else ch[k]*(1-m)+q[k]*m
    r=dict(r,rgb=np.stack([next(np.asarray(v,'f4') for k,v in ch.items() if k.endswith('Combined.'+c)) for c in 'RGB'],-1))
a=np.asarray(next(v for k,v in ch.items() if k.endswith('Combined.A')),'f4')[...,None]; rgb=r['rgb']; z=np.load(d+'/sky.npz'); pl=z['plate']; H,W=rgb.shape[:2]
sg=sh.get('skygrade',(1.34,.19,.08)); _l=(pl@np.array([.2126,.7152,.0722]))[...,None]; _w=np.clip((pl[...,:1]-pl[...,2:])/(pl[...,:1]+1e-6)*1.6,0,1); pl=np.maximum(_l+(pl-_l)*sg[0],0); pl=pl*(1+_w*np.array([.05,-sg[1],sg[2]])); 
if pl.shape[:2]!=(H,W): pl=np.stack([zoom(pl[...,k],(H/pl.shape[0],W/pl.shape[1]),order=1)[:H,:W] for k in range(3)],-1)
cam=np.array(sh['pos']); sun=z['sun']; E=float(z['E']); rho,Hs=sh.get('fog',(.0008,50)); 
_m=next(np.asarray(v,'f8') for k,v in ch.items() if '.Mist.' in k); _m=_m[...,0] if _m.ndim==3 else _m; dist=8000*np.clip(1-(1-_m)/np.maximum(a[...,0],1e-3),0,1)*(a[...,0]>0); dist=np.minimum(dist,6000)
_f=np.array(sh['target'],float)-cam; _f/=np.linalg.norm(_f); _r=np.cross(_f,[0,0,1]); _r/=np.linalg.norm(_r); _u=np.cross(_r,_f); _sx,_sy=sh.get('shift',(0,0)); _X,_Y=np.meshgrid(((np.arange(W)+.5)/W-.5+_sx)*36/sh['lens'],(-((np.arange(H)+.5)/H-.5)*H/W+_sy)*36/sh['lens']); dr=_f+_X[...,None]*_r+_Y[...,None]*_u; dr/=np.linalg.norm(dr,axis=-1,keepdims=True)
_z=next(np.asarray(v,'f8') for k,v in ch.items() if '.Depth.' in k); _z=(_z[...,0] if _z.ndim==3 else _z)/np.maximum(dr@_f,.2); _ok=_z<1e6
from scipy.ndimage import minimum_filter,maximum_filter
_lo=minimum_filter(np.where(_ok,_z,1e9),5); _hi=maximum_filter(np.where(_ok,_z,-1),5); _own=np.where(_ok,_z,_hi); dist=np.where(_hi>0,np.where((dist<_lo*.97)|(dist>_hi*1.03),np.minimum(_own,6000),dist),dist)   # the averaged distance is wrong on glass: use the plain depth there

z0=sh.get('fog0',0.); t=dr[...,2]*dist/Hs; k=np.where(np.abs(t)>1e-3,(1-np.exp(-np.clip(t,-20,20)))/np.where(np.abs(t)<1e-3,1,t),1); od=rho*np.exp(-(cam[2]-z0)/Hs)*k*dist; od=np.clip(od,0,6)[...,None]*np.array([.86,1.0,1.22]); c=np.clip((dr@sun),-1,1); hg=lambda g:.0795775*(1-g*g)/(1+g*g-2*g*c)**1.5; ph=(.7*hg(.72)+.3*hg(.0))[...,None]
ins=z['T']*E*ph*sh.get('fogsun',.42)+z['amb']*E*1.0; Tr=np.exp(-od); x=rgb*Tr+ins*(1-Tr)*a+pl*(1-a)
np.save(d+'/lin.npy',x.astype('f2')) if '--keep' in sys.argv else None
ev=float(sys.argv[2]) if len(sys.argv)>2 and sys.argv[2][0] in '-0123456789.' else sh['ev']; g=sh.get('grade',{}); x=x*2**ev*np.array(g.get('wb',(1.0,1.0,1.0))); x=post.bloom(x,g.get('thr',1.1),g.get('bloom',.10)); y=post.agx(x,g.get('slope',(1.0,.985,.985)),g.get('sat',1.36),g.get('punch',1.26))
_L=(y@np.array([.2126,.7152,.0722]))[...,None]; _s=np.clip(1-_L*2.2,0,1)**1.5; _h=np.clip(_L*1.7-.7,0,1); y=np.clip(y*(1+_s*np.array(g.get('sh',(-.07,.01,.07)))+_h*np.array(g.get('hi',(.02,-.005,-.015)))),0,1)
_b=np.stack([gaussian_filter(y[...,k],.9*W/1920+.25) for k in range(3)],-1); y=np.clip(y+np.clip(y-_b,-.06,.06)*g.get('sharp',.55),0,1)
yy,xx=np.mgrid[0:H,0:W]; q=((xx/W-.5)**2*1.1+(yy/H-.5)**2*1.1)[...,None]; y=y*(1-q*g.get('vig',.42)); rng=np.random.default_rng(1); y=y+gaussian_filter(rng.normal(0,1,(H,W)),.6)[...,None]*g.get('grain',.010)*(1-y*.6); 
_g=np.clip((y[...,1:2]-np.maximum(y[...,:1],y[...,2:]))*5.,0,1)*g.get('greens',.8); _q=(y@np.array([.2126,.7152,.0722]))[...,None]; y=y*(1-_g)+_g*np.clip((_q+(y-_q)*.80)*np.array([1.07,.955,.92]),0,1); post.save(y,d+f'/{n}.png'); print(n,'ev',ev,'median',np.median(x).round(3),'p99',np.percentile(x,99).round(2))
