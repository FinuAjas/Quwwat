"""raw/people/*.npz -> raw/people_src.bin/.json : one entry per body, hair cut out of its cards, hidden cloth layers removed, eyebrows painted on the skin,
new eyeballs (eyes0 = triangles of the fine ones, eyes1 = of the simple ones, both on the same points); colours of all its outfits
usage: people_prep.py [names of bodies...]"""
from live_paths import *
import sys,os,json,glob,math; import numpy as np; from scipy.spatial import cKDTree; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
D=LIVE; P=D+'raw/people/'; files=sorted(f[:-4] for f in os.listdir(P) if f.endswith('.npz')); bases=[f for f in files if '.' not in f]; 
if len(sys.argv)>1: bases=[b for b in bases if b in sys.argv[1:]]
HAIR=np.array([.030,.019,.012]); CHECKED=('m_photo','m_stripe','s_m2','c_m2A','c_m2B'); PICTURE=('boy','s_boy','k_reach','k_slide','k_cheer_b','k_run_b','k_sit_b','k_ride_b','k_swing_b','m_tee'); TROUSERS=np.array([(.070,.127,.240),(.360,.255,.140),(.080,.082,.092),(.034,.048,.095)])   # jeans, beige, grey, dark blue
PRINT=dict(silk=(.030,.8),sher=(.030,.8),lehe=(.030,.8),veil=(.030,.8),frock=(.060,.9),ku=(.060,.9))   # part of the clothes: metres, share of the mean colour. Any less, and a small print turns into large stains
J={}; B=[]; at=0
def put(a):
    global at
    a=np.ascontiguousarray(a); r=(at,int(a.size)); B.append(a.tobytes()); at+=a.nbytes
    if at%4: k=4-at%4; B.append(b'\0'*k); at+=k
    return r
def blur(p,c,s):
    """the colours c at the points p, averaged over about s metres"""
    g,i=np.unique(np.round(p/(s*.5)).astype(int),axis=0,return_inverse=True); i=i.ravel(); n=np.bincount(i).astype('f8'); q=np.stack([np.bincount(i,p[:,k]) for k in range(3)],1)/n[:,None]; a=np.stack([np.bincount(i,c[:,k]) for k in range(3)],1)/n[:,None]
    d,j=cKDTree(q).query(p,k=min(64,len(q))); w=np.exp(-d*d/(2*s*s))*n[j]; return (a[j]*w[...,None]).sum(1)/w.sum(1)[:,None]
def eyeballs(p,first):
    """two balls in place of the eyes with the points p, for points numbered from `first` on: points, normals, colours, triangles, triangles of the simple ones. Seen from 6 m an eye is 7 pixels wide."""
    s=(p-p.mean(0))@np.linalg.eigh(np.cov((p-p.mean(0)).T))[1][:,2]; V,N,C,T,S=[],[],[],[],[]; ring=((22,(.050,.024,.012)),(30,(.60,.55,.52)),(58,(.56,.50,.47)),(82,(.36,.22,.18)))   # degrees from the middle of the pupil: edge of the iris, white, white, corners
    for q in(p[s>0],p[s<=0]):
        m=np.linalg.lstsq(np.c_[2*q,np.ones(len(q))],(q**2).sum(1),rcond=None)[0][:3]; r=np.linalg.norm(q-m,axis=1); g=(q[r.argmax()]-m)/r.max(); u=np.cross(g,[0,0,1.]); u/=np.linalg.norm(u); w=np.cross(u,g); o=first+len(V); V.append(m+g*(r.max()+2e-4)); N.append(g); C.append((.006,.005,.005))
        for a,c in ring:
            for k in range(8): d=g*math.cos(math.radians(a))+(u*math.cos(k*math.pi/4)+w*math.sin(k*math.pi/4))*math.sin(math.radians(a)); V.append(m+d*(np.median(r)+(r.max()-np.median(r))*max(0,1-a/34)+2e-4)); N.append(d); C.append(c)
        for t,step in((T,1),(S,2)):
            for k in range(0,8,step):
                n=(k+step)%8; t.append((o,o+1+n,o+1+k))
                for h in((0,1),(1,2),(2,3)) if step==1 else((0,1),(1,3)): a,b_=1+8*h[0],1+8*h[1]; t+=[(o+a+k,o+a+n,o+b_+n),(o+a+k,o+b_+n,o+b_+k)]
    V,N,T,S=np.array(V),np.array(N),np.array(T),np.array(S); return V,N,np.array(C),T,S
def outside(v,q,n):
    """how many of the points v lie outside the cloth with the points q and normals n"""
    d,i=cKDTree(q).query(v); return int((((v-q[i])*n[i]).sum(1)>-.003).sum())
for b in bases:
    z=np.load(P+b+'.npz',allow_pickle=True); pos,nor,tri,mat,lab,ao=z['pos'],z['nor'],z['tri'],z['mat'],z['lab'],z['ao']; al=z['alpha'][:,0] if 'alpha' in z.files else np.ones(len(pos)); var=[f for f in files if f.split('.')[0]==b]; C=[np.load(P+f+'.npz')['alb'] if f!=b else z['alb'] for f in var]
    kind=np.array([0 if str(l)=='skin' else 1 if str(l)=='hair' else 2 if str(l) in('eye',) else 3 if str(l)=='brow' else 4 if str(l)=='strand' else 5 if str(l)=='shoe' else 6 for l in lab])[mat]
    # eyebrows and, much less, lashes: darken the skin they lie on
    sk=np.unique(tri[kind==0]); br=sorted((np.unique(tri[mat==q]) for q,l in enumerate(lab) if str(l)=='brow' and (mat==q).any()),key=lambda i:-pos[i][:,2].mean())
    for bw,far,dark in zip(br,(.0055,.0025),(.6,.35)):
        d,i=cKDTree(pos[bw]).query(pos[sk],distance_upper_bound=far); k=np.clip((far-d)/(far*.66),0,1)*np.isfinite(d)*dark
        for c in C: c[sk]=c[sk]*(1-k[:,None])+np.array([.02,.014,.01])*k[:,None]
    # feet of women who sit in a long skirt: smaller, so that the shoes stay inside it
    sh=np.unique(tri[kind==5]); hem=[q for q,l in enumerate(lab) if str(l).startswith(('ab','silk')) and (mat==q).any()]
    if b in('s_f1','s_f2','s_f3'):
        ids=np.unique(tri[mat==hem[0]]); ids=ids[:len(ids)//2]; ids=ids[pos[ids][:,2]<.25]; was=outside(pos[sh],pos[ids],nor[ids])
        for side in(pos[sh][:,0]>0,pos[sh][:,0]<=0): i=sh[side]; m=np.array([pos[i][:,0].mean(),pos[i][:,1].max()-.02,.045]); pos[i]=m+(pos[i]-m)*[.62,.55,.62]
        print('  shoe points outside the skirt',was,'->',outside(pos[sh],pos[ids],nor[ids]))
    # a trouser leg that hangs over the shoe: the part around the shoe takes the shoe's colour
    leg=[q for q,l in enumerate(lab) if str(l).startswith('sl') and (mat==q).any()]
    if leg and len(sh):
        i=np.unique(tri[mat==leg[0]]); d=cKDTree(pos[sh]).query(pos[i],distance_upper_bound=.04)[0]; i=i[pos[i][:,2]<np.where(pos[i][:,1]<-.15,.135,.100) if b=='w_push' else np.isfinite(d)&(pos[i][:,2]<.082)]   # w_push: her front shoe has no upper
        for c in C: c[i]=np.median(c[sh],0)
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
        if ao[c_].mean()>ao[a].mean(): a,c_=c_,a   # the outer one is the one that sees the sky, whichever way the cloth was made
        if np.median(np.abs(d-.0025))<.0004: inner[c_]=True
        else: print('  not doubled',b,l,np.median(d).round(4))
        if str(l).startswith(('frock','ku')): soft[ids]=True
    # printed cloth: soften the print to what the vertices can carry
    if soft.any():
        t=tri[soft[tri].all(1)]; e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; cnt=np.bincount(e[:,0],minlength=len(pos))
        for c in C:
            for _ in range(3): c[soft]=(.4*c+.6*np.stack([np.bincount(e[:,0],c[e[:,1],k],len(pos)) for k in range(3)],1)/np.maximum(cnt,1)[:,None])[soft]
    # stripes and small gilded dots are finer than the triangles: mostly their mean colour
    for q,l in enumerate(lab):
        if str(l)=='cloth' and b in CHECKED+PICTURE:   # the shirt is the upper part of the suit
            t=tri[mat==q].ravel(); at_,w=np.unique(np.round(pos[t]*2e3).astype(int),axis=0,return_index=True,return_inverse=True)[1:]; w=w.ravel(); e=w.reshape(-1,3); w=connected_components(coo_matrix((np.ones(len(e)*2),(e[:,:2].T.ravel(),e[:,1:].T.ravel())),shape=(w.max()+1,)*2),False)[1][w]
            *lower,shirt=sorted((np.unique(t[w==k]) for k in range(w.max()+1)),key=lambda i:pos[i][:,2].mean())
            if b in PICTURE:   # the picture on a T-shirt is as fine as the triangles and would turn into splinters: a plain shirt, with the seams at collar, sleeves and hem
                e,k=np.unique(np.sort(np.r_[e[:,:2],e[:,1:],e[:,[2,0]]],1),axis=0,return_counts=True); k=np.clip((cKDTree(pos[t[at_[np.unique(e[k==1])]]]).query(pos[shirt])[0]-.02)/.02,0,1)[:,None]
                for v,c in enumerate(C):
                    c[shirt]=c[shirt]*(1-k)+np.median(c[shirt],0)*k
                    if b=='m_tee': continue   # he wears jeans already
                    for i in lower: l=c[i].mean(1); c[i]=TROUSERS[(PICTURE.index(b)+v)%4]*np.clip(l/l.mean(),.6,1.5)[:,None]   # the boys' suits have one colour: trousers of their own
                continue
            for c in C:   # checks as fine as those of these shirts turn into blotches: one even colour. The trousers keep theirs
                m=c[shirt].mean(0); c[shirt]=np.maximum(m.mean()+(m-m.mean())*1.6,.008)*1.35   # the average of a pattern is paler and darker than cloth dyed in one colour
                for i in lower: c[i]=c[i]*.2+blur(pos[i],c[i],.018)*.8
            continue
        s,share=next((v for k,v in PRINT.items() if str(l).startswith(k)),(0,0))
        if s:
            i=np.unique(tri[mat==q])
            share=np.full(len(i),share)
            if str(l).startswith('pal'): t=tri[(mat==q)&~inner[tri].any(1)]; e=np.sort(np.r_[t[:,:2],t[:,1:],t[:,[2,0]]],1); e,ct=np.unique(e,axis=0,return_counts=True); share[cKDTree(pos[np.unique(e[ct==1])]).query(pos[i])[0]<.022]=0   # the gold border of a saree end keeps its edge
            for c in C: c[i]=c[i]*(1-share)[:,None]+blur(pos[i],c[i],s)*share[:,None]
    open_=ao>.015
    under=np.isin(mat,[q for q,l in enumerate(lab) if str(l).startswith('silk')])   # the blouse under the loose end of a saree
    for k in range(9): m=open_[tri].any(1)&(under|(k<2)); open_[tri[m]]=True   # what lies just behind an edge can be seen through the gap
    keep=np.isin(kind,[0,1,5,6])&(open_[tri].any(1))&~inner[tri].any(1); keep&=~((kind==1)&(al[tri].mean(1)<.45)); T=tri[keep]; K=kind[keep]
    # close the eye sockets behind the eyeballs, so simpler levels can drop the eyes
    ey=np.unique(tri[kind==2]); 
    if len(ey):
        t=T[K==0]; e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; key=np.sort(e,1).astype('i8')@[len(pos),1]; un,ix,ct=np.unique(key,return_index=True,return_counts=True); bd=e[ix[ct==1]]; mid=pos[ey].mean(0); L=pos[ey][pos[ey][:,0]>mid[0]].mean(0); R=pos[ey][pos[ey][:,0]<=mid[0]].mean(0); add=[]; extra=[]
        for c0 in(L,R):
            near=bd[(np.linalg.norm(pos[bd].mean(1)-c0,axis=1)<.024)]
            if len(near)<6: continue
            i=len(pos)+len(extra); extra.append(pos[np.unique(near)].mean(0)); add.append(np.c_[near[:,1],near[:,0],np.full(len(near),i)])
        if extra:   # dark, for the level without eyeballs
            m=len(extra); pos=np.r_[pos,np.array(extra,'f4')]; nor=np.r_[nor,np.tile(nor[ey].mean(0)/np.linalg.norm(nor[ey].mean(0)),(m,1)).astype('f4')]; C=[np.r_[c,np.full((m,3),.045,'f4')*[1.3,1,.8]] for c in C]; A=np.concatenate(add); T=np.r_[T,A]; K=np.r_[K,np.zeros(len(A),int)]
    E=[np.zeros((0,3),int)]*2
    if len(ey): V,N,c_,*E=eyeballs(pos[ey],len(pos)); pos=np.r_[pos,V.astype('f4')]; nor=np.r_[nor,N.astype('f4')]; C=[np.r_[c,c_.astype('f4')] for c in C]
    n=len(T); u,inv=np.unique(np.r_[T,E[0]],return_inverse=True); inv=inv.reshape(-1,3); at_=np.zeros(len(pos),int); at_[u]=np.arange(len(u)); T,E=inv[:n],[at_[e] for e in E]; vk=np.zeros(len(u),'u4'); vk[T.ravel()]=np.repeat(K,3); vk[E[0].ravel()]=2
    J[b]=dict(n=len(u),pos=put(pos[u].astype('f4')),nor=put(nor[u].astype('f4')),kind=put(vk),idx=put(T.astype('u4')),eyes0=put(E[0].astype('u4')),eyes1=put(E[1].astype('u4')),outfits=[dict(name=f,col=put(c[u].astype('f4'))) for f,c in zip(var,C)]); print(b,'tris',len(tri),'->',len(T),'verts',len(u),'outfits',len(var),{int(k):int((K==k).sum()) for k in np.unique(K)},flush=True)
open(D+'raw/people_src.bin','wb').write(b''.join(B)); json.dump(J,open(D+'raw/people_src.json','w'))
