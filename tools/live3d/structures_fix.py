"""Bake chosen parts again: divided first, then faces nobody can see are dropped (long faces that are partly buried stay whole).
usage: structures_fix.py <prefix> <longest edge m> [spp] -> raw/structures_fix.npz"""
from live_paths import *
from bake_world import *; import structures as S
from probes import light as probe
if __name__=='__main__':
    pre,LEN,spp=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]) if len(sys.argv)>3 else 160; t=time.time(); rng=np.random.default_rng(3); R={}
    for o in site_io.load():
        if o['name'].startswith(tuple(pre.split(','))) and not o['name'].startswith(S.SKIP): R[o['name']]=[o['mat'],S.divide(S.parts(o,rng),LEN)]
    print({k:len(q[1]) for k,q in R.items()},flush=True); bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); print('opened',round(time.time()-t,1),'s',flush=True)
    if len(sys.argv)>4: __import__('gate_apply').apply()
    W=((1/3,1/3,1/3),(.8,.1,.1),(.1,.8,.1),(.1,.1,.8),(.45,.45,.1),(.1,.45,.45),(.45,.1,.45)); P=[];N=[];O=[]   # O = how far above the face the light is measured: the tiles stand above the roof plane
    for nm,(m,T) in R.items():
        n=np.cross(T[:,1,:3]-T[:,0,:3],T[:,2,:3]-T[:,0,:3])
        for w in W: P.append(np.einsum('nij,i->nj',T[...,:3],w)); N.append(n); O.append(np.full(len(n),S.lift(nm)))
    r=probe(np.concatenate(P),np.concatenate(N),('sky','bounce'),16,np.concatenate(O)); L=(r['sky']+r['bounce']).max(1); k=0; w=len(W); P=[];N=[];O=[]
    for nm,q in R.items():
        T=q[1]; n=len(T); seen=L[k:k+w*n].reshape(w,n).max(0)>.004; k+=w*n; T=T[seen]; key=np.concatenate([np.round(T[...,:3]*1000),np.round(T[...,3:6]*60),np.round(T[...,6:8]*400),np.round(T[...,8:9]*255),np.round(T[...,9:]*255)],-1).reshape(-1,12).astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); V=T.reshape(-1,12)[ix]; F=inv.reshape(-1,3)
        c=np.repeat(T[...,:3].mean(1),3,0)-T[...,:3].reshape(-1,3); d=np.linalg.norm(c,axis=1); c*=np.minimum(.25,.10/np.maximum(d,1e-6))[:,None]; s=np.zeros((len(V),3)); np.add.at(s,inv,c); s/=np.bincount(inv,minlength=len(V))[:,None]; q[1]=V; q.append(F); P.append(V[:,:3]+s); N.append(V[:,3:6]); O.append(np.full(len(V),S.lift(nm))); print(nm,n,'->',len(F),'vertices',len(V),flush=True)
    r=probe(np.concatenate(P),np.concatenate(N),('sky','bounce'),spp,np.concatenate(O)); L=r['sky']+r['bounce']; k=0; out={}
    for nm,(m,V,F) in R.items():
        l=L[k:k+len(V)].copy(); k+=len(V); dark=l.max(1)<.006
        for _ in range(4):
            if not dark.any(): break
            s=np.zeros_like(l); c=np.zeros(len(V))
            for i,j in((0,1),(1,2),(2,0),(1,0),(2,1),(0,2)): g=~dark[F[:,j]]; np.add.at(s,F[g,i],l[F[g,j]]); np.add.at(c,F[g,i],1)
            f=dark&(c>0); l[f]=s[f]/c[f][:,None]*.8; dark&=~f
        out[nm+'|V']=V.astype('f4'); out[nm+'|F']=F.astype('i4'); out[nm+'|L']=l.astype('f4'); out[nm+'|mat']=np.array(m)
    np.savez(D+f'raw/structures_{sys.argv[4] if len(sys.argv)>4 else "fix"}.npz',**out); print('done',round(time.time()-t,1),'s',flush=True)
