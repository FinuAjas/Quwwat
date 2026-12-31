"""raw/<name>.npz with keys 'mesh|field' -> raw/<name>.bin + .json for the exporter (Z-up metres -> Y-up)"""
from live_paths import *
import sys,json,numpy as np
D=LIVE
def pack(name):
    z=dict(np.load(D+f'raw/{name}.npz')); J={}; import os
    for e in('fountain','fix','gate','gate2','garden','near'):
        if os.path.exists(D+f'raw/{name}_{e}.npz'): z.update(np.load(D+f'raw/{name}_{e}.npz'))
    b=open(D+f'raw/{name}.bin','wb'); at=0
    def put(a):
        nonlocal at; a=np.ascontiguousarray(a); r=[at,a.size]; b.write(a.tobytes()); at+=a.nbytes; return r
    for nm in sorted({k.split('|')[0] for k in z}):
        if nm=='PlotBoundary_Piers':
            F=z[nm+'|F']; c=z[nm+'|V'][F][...,:2].mean(1); bad=json.load(open(D+'raw/bad_piers.json')); ok=np.linalg.norm(c[:,None]-np.array(bad)[None],axis=2).min(1)>.8; print('piers on a road: faces dropped',int((~ok).sum())); u,inv=np.unique(F[ok],return_inverse=True); z[nm+'|F']=inv.reshape(-1,3); z[nm+'|V']=z[nm+'|V'][u]; z[nm+'|L']=z[nm+'|L'][u]
        V=z[nm+'|V']; L=z[nm+'|L']; up=lambda a: np.stack([a[:,0],a[:,2],-a[:,1]],-1).astype('f4')
        J[nm]=dict(mat=str(z[nm+'|mat']),n=len(V),pos=put(up(V[:,:3])),nor=put(up(V[:,3:6])),uv=put(V[:,6:8].astype('f4')),rnd=put(V[:,8].astype('f4')),col=put(V[:,9:12].astype('f4')),light=put(L.astype('f4')),idx=put(z[nm+'|F'].astype('u4')))
    json.dump(J,open(D+f'raw/{name}.json','w')); print(name,len(J),'meshes',at//2**20,'MB')
if __name__=='__main__':
    pack(sys.argv[1])
    G=np.load(D+'raw/gate_road.npz'); b=open(D+'raw/gate_road.bin','wb'); J={}; at=0
    for k in('t','r','s','m','w'):
        V,F=G[k+'V'].astype('f8'),G[k+'F']; n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N=np.zeros_like(V)
        for i in range(3): np.add.at(N,F[:,i],n)
        N/=np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]; up=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],-1).astype('f4'); C=G['tC'] if k=='t' else np.repeat(G['soil'][None],len(V),0); r={}
        for q,a in(('pos',up(V)),('nor',up(N)),('col',np.round(np.clip(C,0,1)*255).astype('f4')),('idx',F.astype('u4'))): a=np.ascontiguousarray(a); r[q]=[at,a.size]; b.write(a.tobytes()); at+=a.nbytes
        J[k]=r
    J['heights']={}
    for k in G.files:
        if k.startswith('zRoad_'): a=np.ascontiguousarray(G[k].astype('f4')); J['heights'][k[1:]]=[at,a.size]; b.write(a.tobytes()); at+=a.nbytes
    b.close(); json.dump(J,open(D+'raw/gate_road.json','w')); print('gate road',at//1024,'KB')
