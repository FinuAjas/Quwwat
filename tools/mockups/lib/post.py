"""EXR passes -> finished image: aerial haze, bloom, grade, grain. All numpy."""
import OpenEXR, numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, zoom
from PIL import Image
def read(p):
    f=OpenEXR.File(p,separate_channels=True); P={}
    for part in f.parts:
        for k,v in part.channels.items(): P[(part.header.get('name','') and '')+k]=np.asarray(v.pixels,'f4')
    def get(tag,chs):
        for sfx in chs:
            ks=[k for k in P if tag in k and k.split('.')[-1] in sfx]
            if len(ks)>=len(sfx): return np.stack([P[next(k for k in ks if k.split('.')[-1]==c)] for c in sfx],-1)
        return None
    return dict(rgb=get('Combined',['RGB']),z=get('Depth',['Z','V','X']),pos=get('Position',['XYZ','RGB']),dc=get('DiffCol',['RGB']) ,keys=list(P))
def agx(x,look=(1,1,1.0),sat=1.0,punch=1.0):
    """AgX-like filmic curve (Troy Sobotka's fit by B. Wrensch) with an adjustable look."""
    M=np.array([[0.842479062253094,0.0784335999999992,0.0792237451477643],[0.0423282422610123,0.878468636469772,0.0791661274605434],[0.0423756549057051,0.0784336,0.879142973793104]])
    Mi=np.array([[1.19687900512017,-0.0980208811401368,-0.0990297440797205],[-0.0528968517574562,1.15190312990417,-0.0989611768448433],[-0.0529716355144438,-0.0980434501171241,1.15107367264116]])
    x=np.maximum(x,1e-10)@M.T; lo,hi=-12.47393,4.026069; x=np.clip((np.log2(np.maximum(x,1e-10))-lo)/(hi-lo),0,1); x2=x*x; x4=x2*x2
    y=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232
    y=np.maximum(y,0)**punch*np.array(look); l=(y@np.array([.2126,.7152,.0722]))[...,None]; y=l+(y-l)*sat; y=np.maximum(y@Mi.T,0); return np.clip(y,0,1)   # display-referred, gamma 2.2-ish
def bloom(x,thr=1.2,strength=.12,sizes=(2,6,18,48,110),tint=(1,.93,.85)):
    l=x.max(-1,keepdims=True); b=x*np.clip((l-thr)/np.maximum(l,1e-6),0,1); b=np.minimum(b,40); out=0; h,w=x.shape[:2]
    for i,s in enumerate(sizes):
        d=max(1,int(s/3)); c=b[:h//d*d,:w//d*d].reshape(h//d,d,w//d,d,3).mean((1,3)); g=np.stack([gaussian_filter(c[...,k],s/d,mode='nearest') for k in range(3)],-1)
        g=np.stack([zoom(g[...,k],(h/g.shape[0],w/g.shape[1]),order=1)[:h,:w] for k in range(3)],-1); out=out+g*(np.array(tint)**(i*.6))/len(sizes)
    return x+out*strength*len(sizes)
def save(y,path,size=None,q=93):
    im=Image.fromarray((np.clip(y,0,1)*255+.5).astype('u1'))
    if size: im=im.resize(size,Image.LANCZOS)
    im.save(path,quality=q,subsampling=0) if path.endswith('jpg') else im.save(path)
def simple(exr,out,ev=0): r=read(exr); save(agx(r['rgb']*2**ev),out); return r
