"""The road outside the south gate: a graded strip that leaves the gate, turns west-south-west along the hillside (towards the evening sun)
and disappears under the trees. The terrain is divided finer there and shaped to it.
-> raw/gate_road.npz: new terrain (V, F, C) and the road, shoulders and markings (V, F, C); new heights of the roads inside where they meet (road_joints.py)"""
from live_paths import *
import bpy,sys; import site_io,numpy as np; from mathutils.bvhtree import BVHTree
D=LIVE; O={o['name']:o for o in site_io.load() if o['name'] in('Terrain','Road_Shoulders','Road_Markings')}
o=O['Terrain']; V=site_io.baked(o).astype('f8'); F=np.asarray(o['F']); C=np.asarray(o['C'])[:,:3].astype('f8'); bv=BVHTree.FromPolygons(V.tolist(),F.tolist())
def H(x,y): p=bv.ray_cast((x,y,300.),(0,0,-1))[0]; return p[2] if p else np.nan
# ---- centre line: straight out of the gate, a bend of 11 m radius, along the slope, a last bend out of sight
def line(step=.5):
    p=np.array([37.5,-78.75]); a=np.degrees(np.arctan2(-6.98,-.52))%360; P=[p.copy()]; A=[a]
    for L,r in((5.,0),(np.radians(a-212)*11,-11),(24.,0),(np.radians(30)*30,30),(8.,0)):
        n=max(1,int(round(L/step)))
        for i in range(n): a+=0 if r==0 else np.degrees(L/n/r); p=p+L/n*np.array([np.cos(np.radians(a)),np.sin(np.radians(a))]); P.append(p.copy()); A.append(a)
    return np.array(P),np.radians(np.array(A))
P,A=line(); S=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; T=np.c_[np.cos(A),np.sin(A)]; R=np.c_[T[:,1],-T[:,0]]   # R points to the right of travel
h=np.array([H(*p) for p in P]); k=15; pad=np.pad(h,k,mode='edge'); z=np.array([pad[i:i+2*k+1].mean() for i in range(len(h))]); w=np.clip(S/9,0,1); w=w*w*(3-2*w); z=-18.50*(1-w)+z*w; print('length',S[-1].round(1),'end',P[-1].round(1),'height along',z[::12].round(2),'land',h[::12].round(2))
# ---- terrain
def dist(xy):
    d=np.linalg.norm(xy[:,None]-P[None],axis=2); i=d.argmin(1); return d[np.arange(len(xy)),i],i
def split(V,F,C,keep):
    """divide the edges of all triangles for which keep(centre) holds; neighbours get the same middle points, so nothing tears"""
    c=V[F].mean(1); on=keep(c); e=np.sort(np.stack([F,np.roll(F,-1,1)],-1),-1).reshape(-1,2); key=e[:,0].astype('i8')*len(V)+e[:,1]; marked=np.unique(key[np.repeat(on,3)]); q=np.searchsorted(marked,key); q[q==len(marked)]=0; hit=(marked[q]==key).reshape(-1,3); mid=np.where(hit,len(V)+q.reshape(-1,3),-1)
    a,b=marked//len(V),marked%len(V); V2=np.r_[V,(V[a]+V[b])/2]; C2=np.r_[C,(C[a]+C[b])/2]; out=[F[hit.sum(1)==0]]
    for f,m in zip(F[hit.any(1)],mid[hit.any(1)]):
        n=(m>=0).sum()
        if n==3: out.append(np.array([[f[0],m[0],m[2]],[m[0],f[1],m[1]],[m[2],m[1],f[2]],[m[0],m[1],m[2]]]))
        elif n==1: s=int(np.argmax(m>=0)); A_,B_,C_=f[s],f[(s+1)%3],f[(s+2)%3]; out.append(np.array([[A_,m[s],C_],[m[s],B_,C_]]))
        else: s=(int(np.argmax(m<0))+1)%3; A_,B_,C_=f[s],f[(s+1)%3],f[(s+2)%3]; ab,bc=m[s],m[(s+1)%3]; out.append(np.array([[ab,B_,bc],[A_,ab,bc],[A_,bc,C_]]))
    return V2,np.concatenate(out),C2
for r in(16,13,11):
    near=lambda c,r=r: (dist(c[:,:2])[0]<r)&(np.abs(c[:,0])<80)&(c[:,1]<-60)
    size=np.linalg.norm(V[F]-np.roll(V[F],-1,1),axis=2).max(1); V,F,C=split(V,F,C,lambda c: near(c)&(size>1.5)); print('faces',len(F))
on=(V[:,1]<-79.4)&(np.abs(V[:,0])<90); d,i=dist(V[on,:2]); side=np.einsum('ij,ij->i',V[on,:2]-P[i],R[i]); half=5.1; slope=.62; t=z[i]-.10; H0=V[on,2]; run=np.maximum(d-half,0); lo,hi=t-run*slope,t+run*slope; new=np.clip(H0,lo,hi); past=(i>=len(P)-1)&(d>half); new[past]=H0[past]; V[on,2]=new; print('moved',int((np.abs(new-H0)>.02).sum()),'cut',(new-H0).min().round(2),'fill',(new-H0).max().round(2))
# bare laterite on the cut and beside the road, as next to the roads inside
soil=np.asarray(O['Road_Shoulders']['C'])[:,:3].mean(0).astype('f8'); print('soil colour',soil.round(3)); g=np.clip(1-(d-3.4)/3.2,0,1)[:,None]*np.where(past,0,1)[:,None]; cc=C[on]; C[on]=cc*(1-g)+soil*g
# ---- road, shoulders, markings
def strip(a,b,n,dz,s0=0,s1=1e9):
    m=(S>=s0)&(S<=s1); q=np.linspace(a,b,n+1); X=P[m][:,None]+R[m][:,None]*q[None,:,None]; Z=np.repeat((z[m]+0)[:,None],n+1,1)+np.interp(q,*dz)[None]; W=np.concatenate([X,Z[...,None]],-1); r,c=W.shape[:2]; I=np.arange(r*c).reshape(r,c); a_,b_,c_,d_=I[:-1,:-1],I[1:,:-1],I[1:,1:],I[:-1,1:]; F_=np.concatenate([np.stack([a_,b_,c_],-1).reshape(-1,3),np.stack([a_,c_,d_],-1).reshape(-1,3)]); W=W.reshape(-1,3); q_=W[F_]; 
    if np.cross(q_[:,1]-q_[:,0],q_[:,2]-q_[:,0])[:,2].mean()<0: F_=F_[:,::-1]
    return W.astype('f4'),F_.astype('i4')
flat=((-99,99),(0,0)); shoulder=((-5.2,-3.5,3.5,5.2),(-.22,-.012,-.012,-.22)); out=dict(tV=V.astype('f4'),tF=F.astype('i4'),tC=C.astype('f4'),P=P,z=z,soil=soil)
out['rV'],out['rF']=strip(-3.5,3.5,8,flat); out['rV'][:9]=np.c_[out['rV'][:9,:2]-.03*T[0],np.full(9,-18.488)]   # it begins under the end of the road inside (at -18.484), so no soil shows between them
a=strip(-5.2,-3.5,3,shoulder); b=strip(3.5,5.2,3,shoulder); out['sV']=np.r_[a[0],b[0]]; out['sF']=np.r_[a[1],b[1]+len(a[0])]
MV=[];MF=[];n=0
for s in np.arange(3.,S[-1]-5,6.):
    v,f=strip(-.09,.09,1,((-9,9),(.012,.012)),s,s+2.); MV.append(v); MF.append(f+n); n+=len(v)
out['mV'],out['mF']=np.concatenate(MV),np.concatenate(MF); from road_joints import heights,wedge,ROADS   # and the places inside where two roads meet with a step
out['tV'][:,2]=heights(out['tV'],'Terrain'); out['wV'],out['wF']=wedge(); out.update({'z'+k:heights(site_io.baked(o),k).astype('f4') for k,o in ROADS.items()})
np.savez(D+'raw/gate_road.npz',**out); print({k:v.shape for k,v in out.items()})
m=O['Road_Markings']; q=site_io.baked(m); e=q[np.abs(q[:,1]+66)<6]; print('dashes inside, lengths',np.unique(e.round(2),axis=0)[:14].tolist())
