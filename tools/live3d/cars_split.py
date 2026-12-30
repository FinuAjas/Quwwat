"""drop what nobody sees, one vertex per (place, material, smooth normal) -> raw/cars_src.bin/.json for the simplifier"""
from live_paths import *
import sys,json; import numpy as np; import cars as K
D=LIVE; z=np.load(D+'raw/cars_src.npz'); J={}; f=open(D+'raw/cars_src.bin','wb'); at=0
def put(a):
    global at; a=np.ascontiguousarray(a); r=[at,a.size]; f.write(a.tobytes()); at+=a.nbytes; return r
for k in('sedan','suv','hatch'):
    V,F,N,L=[z[k+'|'+c] for c in'VFNL']; P=V[F]; n=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); a=np.linalg.norm(n,axis=1); n/=np.maximum(a,1e-12)[:,None]; c=P.mean(1)
    keep=(a>1e-10)&~np.isin(L,[K.SEAT,K.DASH,K.INNER,K.LAMP,K.LAMPW,K.TAILIN,K.LED,K.RLED])&~((n[:,2]<-.6)&(c[:,2]<.5)&(L!=K.RUB)); F,L=F[keep],L[keep]
    lab=np.repeat(L,3); i=F.ravel(); key=np.c_[np.round(V[i]*2e4),lab,np.round(N[i]*3)].astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); VV,NN,LL=V[i][ix],N[i][ix],lab[ix]; FF=inv.reshape(-1,3); FF=FF[(FF[:,0]!=FF[:,1])&(FF[:,1]!=FF[:,2])&(FF[:,0]!=FF[:,2])]; print(k,len(FF),'tris',len(VV),'verts')
    J[k]=dict(n=len(VV),pos=put(VV.astype('f4')),nor=put(NN.astype('f4')),lab=put(LL.astype('u4')),idx=put(FF.astype('u4')))
json.dump(J,open(D+'raw/cars_src.json','w'))
