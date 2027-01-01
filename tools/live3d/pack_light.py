"""Ground light -> web pictures. usage: pack_light.py [absolute path of light_W.npy] [quality] : ground-light.webp (full) and ground-light-small.webp (2048 wide), cube root of light / 6 (brighter spots, such as a steep ramp facing the sun, keep their colour)"""
from live_paths import *
import sys,os,numpy as np; from PIL import Image; from scipy.ndimage import median_filter,zoom
SRC=sys.argv[1] if len(sys.argv)>1 else LIVE+'raw/light_4096.npy'; OUT=WEB; M=6.; L=np.load(SRC).astype('f4'); R=os.path.dirname(os.path.abspath(SRC))+'/'
if L.shape[1]==4096 and os.path.exists(R+'light_4096_part.npy'):   # the southern part was made anew, 28 m further out, with the road outside the gate
    a=2450; q=np.load(R+'light_4096_part.npy').astype('f4'); N=np.zeros((a+len(q),4096,3),'f4'); N[:len(L)]=L; w=np.clip(np.arange(len(q))/36,0,1)[:,None,None]; w=np.where(np.arange(len(q))[:,None,None]+a>=len(L),1,w); N[a:]=N[a:]*(1-w)+q*w; print('joined',L.shape,'+',q.shape,'->',N.shape); L=N
if L.shape[1]==4096 and os.path.exists(R+'spots.npz'):   # places where a pier of the wall was taken away
    z=np.load(R+'spots.npz')
    for n in range(len(z.files)//2):
        i0,i1,j0,j1=z[f'{n}at']; q=z[f'{n}']; y,x=np.mgrid[0:q.shape[0],0:q.shape[1]]; w=np.clip(np.minimum(np.minimum(x,q.shape[1]-1-x),np.minimum(y,q.shape[0]-1-y))/18,0,1)[...,None]; b=L[j0:j1,i0:i1]; print('spot',n,'before',b.mean().round(3),'after',q.mean().round(3)); b[:]=b*(1-w)+q*w
m=median_filter(L,size=(3,3,1)); L=np.where(L>m*2.5+.05,m,L); print(L.shape,'max',L.max(),'share above',(L>M).mean())
J=os.path.dirname(os.path.abspath(SRC))+'/light_water.json'
if os.path.exists(J) and L.shape[1]==4096:   # inside the pool: the light on the surface of the water, not on the floor under it (rows counted from the north edge: the picture may reach further south than it did when that was measured)
    import json; j=json.load(open(J)); w=np.load(J.replace('.json','.npy')).astype('f4'); k=4096/224; r0=round(168*k)-(j['j0']+j['H']); y,x=np.mgrid[0:j['H'],0:j['W']]; X=(j['i0']+x+.5)/k-96; Z=-((j['j0']+j['H']-y-.5)/k-84); a=np.radians(28.); ox,oz=-39.75,-36.75; dx,dz=X-ox,Z-oz; px=dx*np.cos(a)-dz*np.sin(a); pz=dx*np.sin(a)+dz*np.cos(a); u=1-(px/16)**2; d=np.minimum(pz+6.6*u,4.4*u-pz); m=np.clip(d/.06+.5,0,1)[...,None]; q=L[r0:r0+j['H'],j['i0']:j['i0']+j['W']]; print('water pasted, share',m.mean().round(3),'before',(q*m).sum()/m.sum()/3,'after',(w*m).sum()/m.sum()/3); q[:]=q*(1-m)+w*m
if L.shape[1]==4096:   # the foot of the fountain: no light was measured there; the shade next to it
    k=4096/224; y,x=np.mgrid[0:L.shape[0],0:L.shape[1]]; r=np.hypot((x+.5)/k-96+39.75,84-(y+.5)/k-36.75); ring=(r>1.75)&(r<2.3)&(L.mean(-1)<1.2)&(L.mean(-1)>.05); v=np.median(L[ring],0); print('shade by the fountain',v); m=np.clip((1.85-r)/.12,0,1)[...,None]; L=L*(1-m)+v*m
if L.shape[1]==4096:   # no light gets inside a post or a trunk; on a steep bank its black footprint would show as a spike: the light beside it
    from scipy.ndimage import label,find_objects,binary_dilation,distance_transform_edt,gaussian_filter
    lab,n=label(L.max(-1)<.05); keep=np.zeros(n+1,bool)
    for i,o in enumerate(find_objects(lab)): keep[i+1]=max(o[0].stop-o[0].start,o[1].stop-o[1].start)<=16
    B=binary_dilation(keep[lab],iterations=3); at=distance_transform_edt(B,return_distances=False,return_indices=True); F=L[at[0],at[1]]; G=np.stack([gaussian_filter(F[...,c],2) for c in range(3)],-1); L=np.where(B[...,None],G,L); print('footprints filled',int(keep.sum()),'of',n,'share of the picture',B.mean().round(4))
if L.shape[1]==4096:   # no light inside the walls of the buildings either: where one square of the picture is shared by wall and floor, the foot of the wall showed a black line, and so did the step at the main door, which lies level with the floor round it. The light of the floor beside them, a little darker inwards
    k=4096/224
    for x0,z0,x1,z1,deep in ((-48,-41,-2,-1,.45),(-69,-83,-47,-64,.45),(43,70,51,79,.45),(-24.1,-16.7,-20.1,-14.0,1.3)):
        V=L[int((z0+84)*k):int((z1+84)*k),int((x0+96)*k):int((x1+96)*k)]; lab,n=label(V.max(-1)<.05); big=np.bincount(lab.ravel())/k/k>1; big[0]=False; B=binary_dilation(big[lab],iterations=2); dist,at=distance_transform_edt(B,return_indices=True); rim=B&(dist<deep*k); V[rim]=(V[at[0],at[1]]*(1-.25*np.clip(dist/(.3*k),0,1))[...,None])[rim]; print('foot of the walls, share',rim.mean().round(3))
def write(L,name,q): x=np.cbrt(np.clip(L/np.maximum(L.max(-1,keepdims=True),M),0,1))*255; r=np.random.default_rng(1).random(x.shape[:2])[...,None]-.5; Image.fromarray(np.clip(np.round(x+r),0,255).astype('u1')).save(OUT+name,quality=q,method=6,use_sharp_yuv=True); print(name,L.shape,os.path.getsize(OUT+name)//1024,'KB')
def shrink(L,w): f=L.shape[1]//w; h=L.shape[0]//f; return L[:h*f,:w*f].reshape(h,f,w,f,3).mean((1,3)) if f>1 else L
write(L,'ground-light.webp',int(sys.argv[2]) if len(sys.argv)>2 else 84); write(shrink(L,2048) if L.shape[1]>2048 else L,'ground-light-small.webp',78)
