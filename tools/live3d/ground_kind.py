"""What lies on top at every half metre of the plot (cars, people, plants and rocks left out). -> raw/ground_kind.npz"""
from live_paths import *
import sys; import bpy,site_io,land,numpy as np,time; from mathutils.bvhtree import BVHTree
V=[];F=[];tag=[];names=[];n=0; TC=None; G_=land.gate(); extra=[dict(name=a,inst=None,V=G_[k+'V'],F=G_[k+'F']) for a,k in(('Road_Outside','r'),('Road_Outside_Shoulders','s'),('Road_Wedge','w'))]+[dict(name=n,inst=None,V=V_,F=F_) for n,_,V_,F_,_ in land.added()]
for o in site_io.load()+extra:
    k=o['name']
    if k.startswith(('Trees_','Cars_','Rocks_','People_','Fountain_Spray','Shade_','Street','Bollards','Hotspot')) or 'Ridge' in k or o['inst']: continue
    v=o['V'] if 'V' in o else site_io.baked(o); f=o['F']
    if k=='Terrain': v,f=G_['tV'],G_['tF']; TC=G_['tC']; TF=f; t0=sum(map(len,F))
    V.append(v);F.append(f+n);n+=len(v);tag.append(np.full(len(f),len(names)));names.append(k)
tag=np.concatenate(tag); t=time.time(); bv=BVHTree.FromPolygons(np.concatenate(V).tolist(),np.concatenate(F).tolist()); x0,y0,x1,y1=-96,-112,128,84; st=.25; W=int((x1-x0)/st); H=int((y1-y0)/st); K=np.full((H,W),-1,'i2'); Z=np.zeros((H,W),'f4'); NZ=Z.copy(); G=np.zeros((H,W,3),'f4')
for j in range(H):
    for i in range(W):
        p,nn,f,_=bv.ray_cast((x0+(i+.5)*st,y1-(j+.5)*st,120.),(0,0,-1))
        if p is None: continue
        K[j,i]=tag[f]; Z[j,i]=p[2]; NZ[j,i]=abs(nn[2])
        if names[tag[f]]=='Terrain': G[j,i]=TC[TF[f-t0]].mean(0)
np.savez(LIVE+'raw/ground_kind.npz',K=K,Z=Z,N=NZ,G=G,names=np.array(names)); u,c=np.unique(K,return_counts=True); print(round(time.time()-t,1),'s',sorted([(int(b),names[a] if a>=0 else 'none') for a,b in zip(u,c)],reverse=True)[:80])
