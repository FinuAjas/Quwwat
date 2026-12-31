"""Buildings, walls, pergolas, amphitheatre ... for the live scene: large faces are divided, pieces nobody can see are dropped,
and every vertex stores the sky light and the bounced light that reach it (direct sun comes from the shadow map).
usage: structures.py [spp]  -> raw/structures.npz   (structures_fix.py does the same for chosen parts)"""
from live_paths import *
import sys,os; from probes import *; import site_io; from arch import window_uv; from world import grain_uv
D=LIVE;
SKIP=('Trees_','Cars_','Rocks_','People_','Terrain','Road_','TurningHead','Pool_Water','Pool_Deck','Fountain_','Play_Surface','Play_Rim','Garden_Paths','Garden_Walks','Play_Swing','Play_Roundabout')
LEN=dict(MainBuilding=.8,PrayerHall=.8,Pergola=1.2,Amphi=.9,PlotBoundary=2.2,WestGate=1.0,SouthGate=1.0,SecurityCabin=1.0,Garden=.8)
def corners(V,F,uv,r=None,C=None):
    """(faces, 3, 12): position, normal (smooth across edges below 35 degrees), uv, random, colour"""
    P=V[F]; n=np.cross(P[:,1]-P[:,0],P[:,2]-P[:,0]); a=np.linalg.norm(n,axis=1); ok=a>2e-7; F,P,n,a,uv=F[ok],P[ok],n[ok],a[ok],uv.reshape(-1,3,2)[ok]; u=n/a[:,None]; N=np.zeros_like(P); vf=[[] for _ in range(len(V))]
    for f,t in enumerate(F):
        for k in range(3): vf[t[k]].append(f)
    for f,t in enumerate(F):
        for k in range(3): q=np.array(vf[t[k]]); w=u[q]@u[f]>math.cos(math.radians(35)); m=(u[q[w]]*a[q[w]][:,None]).sum(0); N[f,k]=m/np.linalg.norm(m)
    T=np.zeros((len(F),3,12)); T[...,:3]=P; T[...,3:6]=N; T[...,6:8]=uv; T[...,9:]=1
    if r is not None: T[...,8]=r[F]
    if C is not None: T[...,9:]=C[F]
    return T
def parts(o,rng):
    n,mat=o['name'],o['mat']
    if o['inst']:
        out=[]
        for m in site_io.to_z(o['M']): V=np.asarray(o['P'],'f8')@m[:3,:3].T+m[:3,3]; out.append(corners(V,o['F'],box_uv(V,o['F']),C=None if o['C'] is None else np.asarray(o['C'])[:,:3]))
        return np.concatenate(out)
    V=site_io.baked(o).astype('f8'); F=o['F']
    if n=='Amphi_Steps': _n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); F=F[_n[:,2]>-.9*np.linalg.norm(_n,axis=1)-1e-9]; V=V.copy(); V[np.abs(V[:,2]-5.05)<.004,2]-=.008
    if mat=='Glass': V,F,uv,r=window_uv(V,F,rng); return corners(V,F,uv,r)
    if o.get('UV') is not None: return corners(V,F,np.asarray(o['UV'])[F].reshape(-1,2))
    V,F=weld(V,F,1e-3); return corners(V,F,grain_uv(V,F,rng) if mat in('Timber_Frame','Timber_Pergola') else box_uv(V,F))
def divide(T,L):
    """split every edge longer than L in the middle, again and again; neighbours split the same way, so no gaps appear"""
    for _ in range(12):
        e=np.linalg.norm(T[...,:3]-np.roll(T[...,:3],-1,1),axis=2)>L; k=e.sum(1)
        if not (k>0).any(): break
        out=[T[k==0]]; m=(T+np.roll(T,-1,1))/2
        for s in range(3):
            q=(k==1)&e[:,s]; a,b,c,ab=T[q,s],T[q,(s+1)%3],T[q,(s+2)%3],m[q,s]; out+=[np.stack([a,ab,c],1),np.stack([ab,b,c],1)]
            q=(k==2)&~e[:,(s+2)%3]; a,b,c,ab,bc=T[q,s],T[q,(s+1)%3],T[q,(s+2)%3],m[q,s],m[q,(s+1)%3]; out.append(np.stack([ab,b,bc],1)); d=(np.linalg.norm((ab-c)[:,:3],axis=1)<np.linalg.norm((a-bc)[:,:3],axis=1))[:,None,None]
            out+=[np.where(d,np.stack([a,ab,c],1),np.stack([a,ab,bc],1)),np.where(d,np.stack([ab,bc,c],1),np.stack([a,bc,c],1))]
        q=k==3; a,b,c=T[q,0],T[q,1],T[q,2]; ab,bc,ca=m[q,0],m[q,1],m[q,2]; out+=[np.stack(x,1) for x in((a,ab,ca),(ab,b,bc),(ca,bc,c),(ab,bc,ca))]; T=np.concatenate(out)
    T[...,3:6]/=np.linalg.norm(T[...,3:6],axis=2)[...,None]; return T
def lift(nm): return .11 if nm.endswith('_Roof') else .02 if nm.endswith('_Ridge') else .012   # the mockup's roof tiles stand up to 8 cm above the roof plane
def edge(nm): return next((v for s,v in LEN.items() if nm.startswith(s)),1.5)   # longest edge of a part, metres
def seen(R):
    """{part: which of its triangles any light reaches}; the others are buried in the ground or lie inside another wall. Measured without the
    trees: under the forest behind the prayer hall it is so dark that its real walls would count as hidden, and the hall would get holes"""
    W=((1/3,1/3,1/3),(.8,.1,.1),(.1,.8,.1),(.1,.1,.8),(.45,.45,.1),(.1,.45,.45),(.45,.1,.45)); w=len(W); P=[];N=[];O=[]
    for nm,(m,T) in R.items():
        n=np.cross(T[:,1,:3]-T[:,0,:3],T[:,2,:3]-T[:,0,:3])
        for q in W: P.append(np.einsum('nij,i->nj',T[...,:3],q)); N.append(n); O.append(np.full(len(T),lift(nm)))
    trees=[o for o in bpy.data.collections['trees'].objects if not o.hide_render]
    for o in trees: o.hide_render=True
    P,N,O=map(np.concatenate,(P,N,O)); L=[]; k=0; out={}
    for a in range(0,len(P),10**6): r=light(P[a:a+10**6],N[a:a+10**6],('sky','bounce'),16,O[a:a+10**6]); L.append((r['sky']+r['bounce']).max(1))   # a million at a time: 16 GB of memory are enough
    L=np.concatenate(L)
    for o in trees: o.hide_render=False
    for nm,(m,T) in R.items(): out[nm]=L[k:k+w*len(T)].reshape(w,-1).max(0)>.004; k+=w*len(T)
    return out
def bake_parts(R,spp):
    """R = {part: (material, divided triangles)}, in the opened scene -> {'part|V' points, '|F' triangles, '|L' light, '|mat'}"""
    see=seen(R); B={}; P=[];N=[];O=[]
    for nm,(m,T) in R.items():
        n=len(T); T=T[see[nm]]; key=np.concatenate([np.round(T[...,:3]*1000),np.round(T[...,3:6]*60),np.round(T[...,6:8]*400),np.round(T[...,8:9]*255),np.round(T[...,9:]*255)],-1).reshape(-1,12).astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); V=T.reshape(-1,12)[ix]; F=inv.reshape(-1,3)
        c=np.repeat(T[...,:3].mean(1),3,0)-T[...,:3].reshape(-1,3); d=np.linalg.norm(c,axis=1); c*=np.minimum(.25,.10/np.maximum(d,1e-6))[:,None]; s=np.zeros((len(V),3)); np.add.at(s,inv,c); s/=np.bincount(inv,minlength=len(V))[:,None]
        B[nm]=(m,V,F); P.append(V[:,:3]+s); N.append(V[:,3:6]); O.append(np.full(len(V),lift(nm))); print(f"{nm:24s} {m:16s} triangles {n:6d} -> {len(F):6d}, points {len(V)}",flush=True)
    r=light(np.concatenate(P),np.concatenate(N),('sky','bounce'),spp,np.concatenate(O)); L=r['sky']+r['bounce']; k=0; out={}
    for nm,(m,V,F) in B.items():
        l=L[k:k+len(V)].copy(); k+=len(V); dark=l.max(1)<.006
        for _ in range(4):   # points buried in the ground or another wall take the light of their neighbours
            if not dark.any(): break
            s=np.zeros_like(l); c=np.zeros(len(V))
            for i,j in((0,1),(1,2),(2,0),(1,0),(2,1),(0,2)): g=~dark[F[:,j]]; np.add.at(s,F[g,i],l[F[g,j]]); np.add.at(c,F[g,i],1)
            f=dark&(c>0); l[f]=s[f]/c[f][:,None]*.8; dark&=~f
        out[nm+'|V']=V.astype('f4'); out[nm+'|F']=F.astype('i4'); out[nm+'|L']=l.astype('f4'); out[nm+'|mat']=np.array(m)
    return out
if __name__=='__main__':
    spp=int(sys.argv[1]) if len(sys.argv)>1 else 128; t0=time.time(); rng=np.random.default_rng(3); R={}
    for o in site_io.load():
        if not o['name'].startswith(SKIP): R[o['name']]=(o['mat'],divide(parts(o,rng),edge(o['name'])))
    print('prepared',len(R),'parts',sum(len(q[1]) for q in R.values()),'triangles',round(time.time()-t0,1),'s',flush=True)
    bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); out=bake_parts(R,spp)
    np.savez(D+'raw/structures.npz',**out); os.path.exists(D+'raw/structures_near.npz') and os.remove(D+'raw/structures_near.npz')   # corrections by changes.py: now part of the whole
    L=np.concatenate([out[n+'|L'] for n in R]); print('total triangles',sum(len(out[n+'|F']) for n in R),'points',len(L),'light p50/p99',np.percentile(L.mean(1),[50,99]).round(2),round(time.time()-t0,1),'s')
