"""raw/<plant>.npz -> small web pictures: colour of the sunlit leaves, and one grey picture holding coverage, sky light and depth."""
from live_paths import *
import numpy as np,sys,json,os
from PIL import Image
from scipy.ndimage import zoom,gaussian_filter
D=LIVE
def down(a,k):
    h,w=a.shape[:2]; return a.reshape(h//k,k,w//k,k,-1).mean((1,3)).reshape((h//k,w//k)+a.shape[2:])
def up2(f,shape):
    """double the size smoothly (each new texel mixes the four nearest old ones)"""
    p=np.pad(f,((1,1),(1,1),(0,0)),mode='edge'); g=np.repeat(np.repeat(p,2,0),2,1); g=(g[:-1]+g[1:])/2; g=(g[:,:-1]+g[:,1:])/2; g=(g[:-1]+g[1:])/2; g=(g[:,:-1]+g[:,1:])/2; g=g[1:1+shape[0],1:1+shape[1]]
    return np.pad(g,((0,shape[0]-g.shape[0]),(0,shape[1]-g.shape[1]),(0,0)),mode='edge') if g.shape[:2]!=tuple(shape) else g
def pushpull(c,w):
    """fill empty texels with the colours around them (c: h,w,n  w: h,w weights 0..1), so edges never pick up black"""
    lv=[(c*w[...,None],w)]
    while lv[-1][0].shape[0]>1:
        a,b=lv[-1]; h,x=a.shape[0]//2,a.shape[1]//2; lv.append((a[:h*2,:x*2].reshape(h,2,x,2,-1).sum((1,3)),b[:h*2,:x*2].reshape(h,2,x,2).sum((1,3))))
    f=None
    for a,b in lv[::-1]:
        m=a/np.maximum(b,1e-6)[...,None]
        if f is not None: k=np.clip(b,0,1)[...,None]; m=m*k+up2(f,m.shape[:2])*(1-k)
        f=m
    return f
CROWN=dict(mangoA=5.,mangoB=4.,mangoC=6.,jackA=3.6,jackB=3.9,teakA=3.8,rainA=8.,rainB=6.4,ashoka=1.6,cocoA=4.5,cocoB=4.3,cocoC=4.2,arecaA=2.,arecaB=2.)
HT=dict(mangoA=9.48,mangoB=8.95,mangoC=12.01,jackA=11.42,jackB=13.64,teakA=14.56,rainA=11.66,rainB=9.61,ashoka=12.23,cocoA=15.31,cocoB=16.97,cocoC=13.36,arecaA=12.47,arecaB=13.33)
def pack(name,px,q=80,qg=78):
    z=np.load(D+f'raw/{name}.npz'); N=int(z['N']); k=int(z['px'])//px; g=lambda n:z[n].astype('f4'); S,K,A=down(g('sun'),k),down(g('sky'),k),down(g('a'),k); H=down(g('h')*g('a'),k)/np.maximum(A,1e-3)
    ca=S/np.maximum(A,1e-3)[...,None]; kl=(K@np.array([.2126,.7152,.0722]))/np.maximum(A,1e-3); m=A>.85; tint=K[m].sum(0); tint=tint/(tint@np.array([.2126,.7152,.0722])); ss=float(np.percentile(ca[m].max(-1),99.6)); ks=float(np.percentile(kl[m],99.8))
    # a little crispness, to make up for the blending of neighbouring views on screen (weighted by coverage, so edges stay clean)
    def crisp(v,amt): d=v.ndim==3; f=lambda x:gaussian_filter(x,1.1,mode='nearest'); q=f(A)+1e-4; b=np.stack([f(v[...,c]*A)/q for c in range(3)],-1) if d else f(v*A)/q; return np.maximum(v+(v-b)*amt,v*.25)
    ca,kl=crisp(ca,.9),crisp(kl,.7)
    w=np.where(A>.08,A,0); out_c=[];out=dict(ca=np.zeros_like(ca),kl=np.zeros_like(kl),H=np.zeros_like(H))
    for j in range(N):
        for i in range(N):
            y,x=slice(j*px,j*px+px),slice(i*px,i*px+px); f=pushpull(np.dstack([ca[y,x],kl[y,x],H[y,x]]),w[y,x]); out['ca'][y,x]=f[...,:3]; out['kl'][y,x]=f[...,3]; out['H'][y,x]=f[...,4]
    enc=lambda v,s:(np.sqrt(np.clip(v/s,0,1))*255+.5).astype('u1'); W=N*px; hW=W//2; col=enc(out['ca'],ss); sky=enc(down(out['kl'],2),ks); hh=(np.clip(down(out['H'],2)*.5+.5,0,1)*255+.5).astype('u1'); al=(np.clip(A,0,1)*255+.5).astype('u1')
    grey=np.zeros((W+hW,W),'u1'); grey[:W]=al; grey[W:,:hW]=sky; grey[W:,hW:]=hh; im=np.concatenate([col,np.repeat(grey[...,None],3,-1)],0)
    os.makedirs(D+f'out/{px}',exist_ok=True); f=D+f'out/{px}/{name}.webp'; Image.fromarray(im).save(f,quality=q,method=6); sh=np.clip(z['shadow'].astype('f4'),0,1)
    c=z['c']; return dict(name=name,c=[round(float(v),3) for v in c],R=round(float(z['R']),3),N=N,sun=round(ss,5),sky=round(ks,5),tint=[round(float(v),3) for v in tint],crown=CROWN[name],H=HT[name],dense=.35 if name[:4] in('coco','arec') else .9),sh,os.path.getsize(f)
if __name__=='__main__':
    px=int(sys.argv[1]); names=sys.argv[2].split(','); meta=[];sh=[];tot=0
    for n in names:
        n,_,use=n.partition('='); m,s,b=pack(use or n,px); m['name']=use or n; meta.append(m); sh.append(s); tot+=b; print(n,b//1024,'KB',m['c'],m['R'],m['sun'],m['sky'],m['tint'])
    k=256; c=4; r=(len(sh)+c-1)//c; at=np.zeros((r*k,c*k),'f4')
    for i,s in enumerate(sh): f=s.shape[0]//k; at[i//c*k:i//c*k+k,i%c*k:i%c*k+k]=down(s,f)
    Image.fromarray((at*255+.5).astype('u1')).save(D+f'out/{px}/shadow.webp',quality=70,method=6); json.dump(dict(px=px,shadow=[c,r],trees=meta),open(D+f'out/{px}/trees.json','w')); print('total KB',tot//1024,'shadow KB',os.path.getsize(D+f'out/{px}/shadow.webp')//1024)
