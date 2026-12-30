"""raw/people/*.npz -> raw/people_src.bin/.json : one entry per body, hair cut out of its cards, hidden cloth layers removed, eyebrows painted on the skin; colours of all its outfits
usage: people_prep.py [names of bodies...]"""
from live_paths import *
import sys,os,json,glob; import numpy as np; from scipy.spatial import cKDTree
D=LIVE; P=D+'raw/people/'; files=sorted(f[:-4] for f in os.listdir(P) if f.endswith('.npz')); bases=[f for f in files if '.' not in f]; 
if len(sys.argv)>1: bases=[b for b in bases if b in sys.argv[1:]]
HAIR=np.array([.030,.019,.012]); J={}; B=[]; at=0
def put(a):
    global at
    a=np.ascontiguousarray(a); r=(at,int(a.size)); B.append(a.tobytes()); at+=a.nbytes
    if at%4: k=4-at%4; B.append(b'\0'*k); at+=k
    return r
for b in bases:
    z=np.load(P+b+'.npz',allow_pickle=True); pos,nor,tri,mat,lab,ao=z['pos'],z['nor'],z['tri'],z['mat'],z['lab'],z['ao']; al=z['alpha'][:,0] if 'alpha' in z.files else np.ones(len(pos)); var=[f for f in files if f.split('.')[0]==b]; C=[np.load(P+f+'.npz')['alb'] if f!=b else z['alb'] for f in var]
    kind=np.array([0 if str(l)=='skin' else 1 if str(l)=='hair' else 2 if str(l) in('eye',) else 3 if str(l)=='brow' else 4 if str(l)=='strand' else 5 if str(l)=='shoe' else 6 for l in lab])[mat]
    # eyebrows and lashes: darken the skin they lie on
    sk=np.unique(tri[kind==0]); bw=np.unique(tri[kind==3]); 
    if len(bw):
        d,i=cKDTree(pos[bw]).query(pos[sk],distance_upper_bound=.006); k=np.clip((.006-d)/.004,0,1)*np.isfinite(d); k*=.75
        for c in C: c[sk]=c[sk]*(1-k[:,None])+np.array([.02,.014,.01])*k[:,None]
    # hair: the strands cover the cap, so the cap takes their colour (grey for the old man)
    ha=np.unique(tri[kind==1])
    if len(ha):
        grey='old' in b; base=HAIR if not grey else np.array([.24,.235,.23])
        for c in C: l=c[ha].mean(1); l=l/max(l.mean(),1e-4); c[ha]=base*np.clip(l,.55,1.7)[:,None]
    # draped cloth has an inner copy 2.5 mm behind the outer one: drop it
    inner=np.zeros(len(pos),bool); soft=np.zeros(len(pos),bool)
    for q,l in enumerate(lab):
        if str(l) in('skin','hair','eye','brow','strand','shoe','cloth','brass','camera','lens',''): continue
        ids=np.unique(tri[mat==q]); n=len(ids)//2
        if len(ids)%2 or n<9: continue
        a,c_=ids[:n],ids[n:]; d=np.linalg.norm(pos[a]-pos[c_],axis=1)
        if np.median(np.abs(d-.0025))<.0004: inner[c_]=True
        else: print('  not doubled',b,l,np.median(d).round(4))
        if str(l).startswith(('frock','ku')): soft[ids]=True
    # printed cloth: soften the print to what the vertices can carry
    if soft.any():
        t=tri[soft[tri].all(1)]; e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; cnt=np.bincount(e[:,0],minlength=len(pos))
        for c in C:
            for _ in range(3): c[soft]=(.4*c+.6*np.stack([np.bincount(e[:,0],c[e[:,1],k],len(pos)) for k in range(3)],1)/np.maximum(cnt,1)[:,None])[soft]
    open_=ao>.015; keep=np.isin(kind,[0,1,2,5,6])&(open_[tri].any(1))&~inner[tri].any(1); keep&=~((kind==1)&(al[tri].mean(1)<.45)); T=tri[keep]; K=kind[keep]
    # close the eye sockets behind the eyeballs, so simpler levels can drop the eyes
    ey=np.unique(tri[kind==2]); 
    if len(ey):
        t=T[K==0]; e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; key=np.sort(e,1).astype('i8')@[len(pos),1]; un,ix,ct=np.unique(key,return_index=True,return_counts=True); bd=e[ix[ct==1]]; mid=pos[ey].mean(0); L=pos[ey][pos[ey][:,0]>mid[0]].mean(0); R=pos[ey][pos[ey][:,0]<=mid[0]].mean(0); add=[]; extra=[]
        for c0 in(L,R):
            near=bd[(np.linalg.norm(pos[bd].mean(1)-c0,axis=1)<.024)]
            if len(near)<6: continue
            i=len(pos)+len(extra); extra.append(pos[np.unique(near)].mean(0)); add.append(np.c_[near[:,1],near[:,0],np.full(len(near),i)])
        if extra:
            m=len(extra); pos=np.r_[pos,np.array(extra,'f4')]; nor=np.r_[nor,np.tile(nor[ey].mean(0)/np.linalg.norm(nor[ey].mean(0)),(m,1)).astype('f4')]; C=[np.r_[c,np.full((m,3),.045,'f4')*[1.3,1,.8]] for c in C]; A=np.concatenate(add); T=np.r_[T,A]; K=np.r_[K,np.zeros(len(A),int)]
    u,inv=np.unique(T,return_inverse=True); T=inv.reshape(-1,3); vk=np.zeros(len(u),'u4'); vk[T.ravel()]=np.repeat(K,3)
    J[b]=dict(n=len(u),pos=put(pos[u].astype('f4')),nor=put(nor[u].astype('f4')),kind=put(vk),idx=put(T.astype('u4')),outfits=[dict(name=f,col=put(c[u].astype('f4'))) for f,c in zip(var,C)]); print(b,'tris',len(tri),'->',len(T),'verts',len(u),'outfits',len(var),{int(k):int((K==k).sum()) for k in np.unique(K)},flush=True)
open(D+'raw/people_src.bin','wb').write(b''.join(B)); json.dump(J,open(D+'raw/people_src.json','w'))
