"""drop what nobody sees, one vertex per (place, material, smooth normal) -> raw/cars_src.bin/.json for the simplifier
`near`: the cars for close views, windows apart (kind + N, kind + G) -> raw/cars_near_src.bin/.json"""
from live_paths import *
import sys,json; import numpy as np; import cars as K
NEAR='near' in sys.argv; NAME='raw/cars_near_src' if NEAR else 'raw/cars_src'; UNDER=99
D=LIVE; z=np.load(D+NAME+'.npz'); J={}; f=open(D+NAME+'.bin','wb'); at=0
def put(a):
    global at; a=np.ascontiguousarray(a); r=[at,a.size]; f.write(a.tobytes()); at+=a.nbytes; return r
def save(k,V,F,N,L,edges=3):
    lab=np.repeat(L,3); i=F.ravel(); key=np.c_[np.round(V[i]*(5e4 if NEAR else 2e4)),lab,np.round(N[i]*edges)].astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); VV,NN,LL=V[i][ix],N[i][ix],lab[ix]; FF=inv.reshape(-1,3); FF=FF[(FF[:,0]!=FF[:,1])&(FF[:,1]!=FF[:,2])&(FF[:,0]!=FF[:,2])]; print(k,len(FF),'tris',len(VV),'verts')
    J[k]=dict(n=len(VV),pos=put(VV.astype('f4')),nor=put(NN.astype('f4')),lab=put(LL.astype('u4')),idx=put(FF.astype('u4')))
for k in('sedan','suv','hatch'):
    V,F,N,L=[z[k+'|'+c] for c in'VFNL']; P=V[F]; n=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); a=np.linalg.norm(n,axis=1); keep=(a>1e-10)&(L!=UNDER)
    if NEAR: g=L==K.GLASS; keep&=L<100; save(k+'N',V,F[keep&~g],N,L[keep&~g]); save(k+'G',V,F[keep&g],N,L[keep&g])
    else: keep&=~np.isin(L,[K.SEAT,K.DASH,K.INNER,K.LAMP,K.LAMPW,K.TAILIN,K.LED,K.RLED]); save(k,V,F[keep],N,L[keep])
    if not NEAR:
        for part in('body','l1','l2'): V,F,N,L=[z[f'{k}|{part}|{c}'] for c in'VFNL']; save(f'{k}|{part}',V,F[L!=UNDER],N,L[L!=UNDER],0 if part=='body' else 3)   # half a car, plain: the body smooth all over, so that it is one surface per colour
json.dump(J,open(D+NAME+'.json','w'))
