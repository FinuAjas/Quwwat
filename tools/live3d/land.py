"""The land of the site: dividing its triangles (V points, F triangles, C colours of the points) for gate_road.py and road_banks.py, and what these two steps and kerb_ends.py made, for all later ones."""
from live_paths import *
import json,numpy as np
def gate():
    """the road outside the south gate (gate_road.py), with the land as road_banks.py has cut it back from kerbs and lanes"""
    G=dict(np.load(LIVE+'raw/gate_road.npz')); B=np.load(LIVE+'raw/road_banks.npz'); G.update({k:B[k] for k in('tV','tF','tC')}); return G
def added():
    """what these steps put there besides, as [name, name of the part it looks like, points, triangles, coordinates on the surface or None], z up"""
    B=np.load(LIVE+'raw/road_banks.npz'); E=json.load(open(LIVE+'raw/kerb_ends.json')); up=lambda p: np.asarray(p,'f8').reshape(-1,3)[:,[0,2,1]]*[1,-1,1]
    return [['Bank_Walls','Amphi_Wall',B['wV'],B['wF'],B['wU']]]+[[n,like,up(E[k]['p']),np.array(E[k]['f']),None] for n,like,k in(('Road_Kerbs_Ends','Road_Kerbs','kerb'),('Road_Surface_Ends','Road_Surface','road'),('Road_Surface_Tips','Road_Surface','tip'))]
def moved(P,far=.3):
    """the points P of the bollards (x, y, z), with the posts that stood where a wall stands now in front of it"""
    P=np.array(P,'f8')
    for q in np.load(LIVE+'raw/road_banks.npz')['posts']: P[np.linalg.norm(P[:,:2]-q[:2],axis=1)<far]+=q[3:]-q[:3]
    return P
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
def cut(V,F,C,f,level):
    """divide the triangles along the line where f (a value at every point) passes `level`; returns f too, with the new points"""
    f=np.asarray(f,'f8')-level; f=np.where(np.abs(f)<1e-6,0,f); a=np.sort(np.stack([F,np.roll(F,-1,1)],-1),-1); cross=f[a[...,0]]*f[a[...,1]]<0; key=a[...,0].astype('i8')*len(V)+a[...,1]; E=np.unique(key[cross]); p,q=E//len(V),E%len(V); t=(f[p]/(f[p]-f[q]))[:,None]
    V2=np.r_[V,V[p]*(1-t)+V[q]*t]; C2=np.r_[C,C[p]*(1-t)+C[q]*t]; g=np.r_[f,np.zeros(len(E))]; new=np.where(cross,len(V)+np.searchsorted(E,key),-1); out=[F[~cross.any(1)]]
    for T,N in zip(F[cross.any(1)],new[cross.any(1)]):
        n=(N>=0).sum()
        if n==1: s=int(np.argmax(N>=0)); x,y,z=T[s],T[(s+1)%3],T[(s+2)%3]; out.append(np.array([[x,N[s],z],[N[s],y,z]])); continue
        s=(int(np.argmax(N<0))+1)%3; x,y,z=T[s],T[(s+1)%3],T[(s+2)%3]; u,w=N[s],N[(s+1)%3]; out.append(np.array([[u,y,w],[x,u,w],[x,w,z]]))   # the corner y lies alone on its side
    return V2,np.concatenate(out),C2,g+level
