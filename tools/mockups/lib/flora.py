"""Plant generators (numpy). Every plant is dict(V,F,uv,mat,attr) lists merged by build(): real branches, real leaves."""
import numpy as np
from scipy.spatial import cKDTree
UP=np.array([0,0,1.])
nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
class Parts:
    def __init__(s): s.V=[];s.F3=[];s.F4=[];s.uv=[];s.r=[];s.m3=[];s.m4=[];s.n=0
    def add(s,V,F,uv,mat,r=None):
        V=np.asarray(V,'f4').reshape(-1,3); F=np.asarray(F,'i4'); s.V.append(V); s.uv.append(np.asarray(uv,'f4').reshape(-1,2)); s.r.append(np.zeros(len(V),'f4') if r is None else np.asarray(r,'f4').ravel())
        (s.F3 if F.shape[1]==3 else s.F4).append(F+s.n); (s.m3 if F.shape[1]==3 else s.m4).append(np.full(len(F),mat,'i4')); s.n+=len(V)
    def data(s):
        F=[np.concatenate(x) for x in (s.F3,s.F4) if x]; m=np.concatenate([np.concatenate(x) for x in (s.m3,s.m4) if x]); return np.concatenate(s.V),F,np.concatenate(s.uv),np.concatenate(s.r),m
# ---- leaves: a template folded along the midrib, bent by gravity, expanded over many transforms
def leaf_template(kind='lance',seg=4,fold=.25,bend=.35):
    t=np.linspace(0,1,seg+1); w={'lance':np.sin(np.pi*t**.75)**.9,'ellip':np.sin(np.pi*t**.85)**.75,'round':np.sin(np.pi*t**.9)**.6,'strap':np.minimum(1,np.minimum(t*8,(1-t)*3+.05)),'needle':np.minimum(1,(1-t)*4)*np.minimum(1,t*12+.3)}[kind].copy(); w[0]=max(w[0],.06); w[-1]=.0 if kind!='strap' else .03
    y=t; z=-bend*t**2; V=[];uv=[]
    for i in range(seg+1):
        for sx in(-1,0,1): V.append((sx*.5*w[i],y[i],z[i]+abs(sx)*.5*w[i]*fold)); uv.append((.5+sx*.5,t[i]))
    F=[(i*3+a,i*3+a+1,(i+1)*3+a+1,(i+1)*3+a) for i in range(seg) for a in(0,1)]
    return np.array(V),np.array(F),np.array(uv)
def leaves(P,pos,d,n,L,W,rng,mat,tpl,r=None):
    """pos,d(irection),n(ormal) (k,3); L,W length/width"""
    TV,TF,TU=tpl; k=len(pos); d=nz(d); s=nz(np.cross(d,n)); n=np.cross(s,d); L=np.broadcast_to(L,k)[:,None,None]; W=np.broadcast_to(W,k)[:,None,None]
    V=pos[:,None]+s[:,None]*TV[None,:,0:1]*W+d[:,None]*TV[None,:,1:2]*L+n[:,None]*TV[None,:,2:3]*L
    F=(TF[None]+np.arange(k)[:,None,None]*len(TV)).reshape(-1,TF.shape[1]); r=rng.random(k) if r is None else r
    P.add(V,F,np.broadcast_to(TU,(k,)+TU.shape),mat,np.repeat(r,len(TV)))
# ---- branches
def tubes(P,p,par,rad,mat,uvs=(2,1.2),smin=3,smax=14,flare=0):
    n=len(p); ch=[[] for _ in range(n)]
    for i in range(1,n):
        if par[i]>=0: ch[par[i]].append(i)
    d=np.zeros((n,3)); d[0]=UP
    for i in range(1,n): d[i]=p[i]-p[par[i]] if par[i]>=0 else UP
    d=nz(d); main=[max(c,key=lambda j:rad[j]) if c else -1 for c in ch]
    starts=[i for i in range(n) if par[i]<0]+[c for i in range(n) for c in ch[i] if c!=main[i]]
    for s in starts:
        ids=[s]; 
        while main[ids[-1]]>=0: ids.append(main[ids[-1]])
        q=p[ids]; r=rad[ids].copy()
        if par[s]>=0: q=np.vstack([p[par[s]],q]); r=np.r_[min(rad[par[s]]*.8,r[0]*1.25),r]
        if len(q)<2: continue
        dd=np.gradient(q,axis=0); dd=nz(dd); k=int(np.clip(round(3+r[0]*90),smin,smax)); u=np.cross(dd[0],[.3,.9,.1]); u=nz(u); R=[]
        for j in range(len(q)):
            u=nz(u-dd[j]*(u@dd[j])); R.append((u,np.cross(dd[j],u)))
        R=np.array(R); a=np.linspace(0,2*np.pi,k+1); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
        rr=r[:,None]*np.ones(k+1)
        if flare and par[s]<0: hgt=np.clip(1-L/(flare),0,1)[:,None]; rr=rr*(1+hgt**2.2*(.75+.45*np.sin(a*5+1.3)*np.where(np.cos(a*2)>0,1,.6)))
        V=q[:,None]+rr[...,None]*(np.cos(a)[None,:,None]*R[:,None,0]+np.sin(a)[None,:,None]*R[:,None,1]); reps=max(1,round(2*np.pi*r[0]*uvs[0])); U=np.stack(np.broadcast_arrays((a/(2*np.pi)*reps)[None],(L*uvs[1])[:,None]),-1)
        i,j=np.meshgrid(np.arange(len(q)-1),np.arange(k),indexing='ij'); b=i*(k+1)+j; F=np.stack([b,b+1,b+k+2,b+k+1],-1).reshape(-1,4); P.add(V,F,U,mat,np.full(V.shape[:2],.5))
def colonize(rng,A,trunk,D,di,dk,tropism=.10,maxit=400,wob=.25,kids=3):
    p=[np.array(t,float) for t in trunk]; par=[-1]+list(range(len(p)-1)); nk=np.zeros(200000,int); nk[:len(p)-1]=1; A=A.copy(); low=len(p)//3
    for it in range(maxit):
        if len(A)<3: break
        P_=np.array(p); free=np.where(nk[:len(p)]<kids)[0]; free=free[free>=low]; ds,ix=cKDTree(P_[free]).query(A); ok=ds<di
        if not ok.any(): ok=np.zeros(len(A),bool); ok[ds.argmin()]=True
        S=np.zeros((len(p),3)); id_=free[ix[ok]]; np.add.at(S,id_,nz(A[ok]-P_[id_])); act=np.unique(id_); dr=nz(nz(S[act])+UP*tropism+rng.normal(0,wob,(len(act),3))); q=P_[act]+dr*D
        for i,x in zip(act,q): p.append(x); par.append(int(i)); nk[i]+=1
        A=A[cKDTree(q).query(A)[0]>dk]
        if len(p)>26000: break
    return np.array(p),np.array(par)
def radii(par,n,tip,ex=2.3):
    a=np.zeros(n)
    for i in range(n-1,-1,-1):
        if a[i]==0: a[i]=tip**ex
        if par[i]>=0: a[par[i]]+=a[i]
    return a**(1/ex)
def crown_points(rng,n,lobes):
    """lobes: (centre, radii, weight). Points crowd towards each lobe's surface, thin towards the bottom."""
    w=np.array([l[2] for l in lobes],float); w/=w.sum(); out=[]
    for (c,r,_),k in zip(lobes,(w*n).astype(int)):
        v=nz(rng.normal(size=(k,3))); v[:,2]=np.where(v[:,2]<-.35,v[:,2]*.35,v[:,2]); out.append(np.array(c)+v*np.array(r)*(rng.random(k)**.42)[:,None])
    return np.concatenate(out)
def foliage(P,rng,p,par,rad,H,tpl,L,W,per=9,thin=.02,droop=.45,up=.75,mat=1,twigs=2,tl=(.22,.5)):
    """every thin branch node carries leafy side twigs"""
    nc=np.bincount(par[1:],minlength=len(p)); ids=np.where((rad<thin)&(par>=0))[0]; d=nz(p[ids]-p[par[ids]]); k=len(ids)*twigs; b=np.repeat(p[ids],twigs,0); D=np.repeat(d,twigs,0); end=np.repeat(nc[ids]==0,twigs)
    u=nz(np.cross(D,rng.normal(size=(k,3)))); td=nz(D*rng.uniform(.25,1.0,(k,1))+u*rng.uniform(.5,1.1,(k,1))*np.where(end,.6,1)[:,None]+UP*rng.uniform(-.25,.35,(k,1))); ln=rng.uniform(*tl,k)
    q=np.empty((2*k,3)); q[0::2]=b; q[1::2]=b+td*ln[:,None]-UP*(ln*.18*droop)[:,None]; pr=np.full(2*k,-1); pr[1::2]=np.arange(0,2*k,2); sd=nz(np.cross(td,UP)+1e-6); w=.0032; V=np.stack([q[0::2]-sd*w,q[0::2]+sd*w,q[1::2]+sd*w*.5,q[1::2]-sd*w*.5],1); P.add(V,np.arange(4*k).reshape(-1,4),np.zeros((4*k,2))+.5,0,np.full(4*k,.5))
    t=(np.arange(per)+.6)/per; t=np.tile(t,k)+rng.normal(0,.03,k*per); t=np.clip(t,.05,1.02); B=np.repeat(b,per,0); T=np.repeat(td,per,0); LN=np.repeat(ln,per); pos=B+T*(LN*t)[:,None]-UP*(LN*.18*droop*t**2)[:,None]
    a=np.tile(np.arange(per)*2.4,k)+np.repeat(rng.random(k)*6.28,per); u=np.repeat(nz(np.cross(td,rng.normal(size=(k,3)))),per,0); v=np.cross(T,u); out=u*np.cos(a)[:,None]+v*np.sin(a)[:,None]
    ld=nz(out*rng.uniform(.6,1.1,(k*per,1))+T*rng.uniform(.35,1.1,(k*per,1))-UP*droop*rng.uniform(.3,1.5,(k*per,1))+rng.normal(0,.18,(k*per,3))); nn=nz(UP*up+out*.3+rng.normal(0,.38,(k*per,3)))
    sz=rng.uniform(.68,1.15,k*per); r=np.clip(np.repeat(rng.random(k),per)*.55+rng.random(k*per)*.45,0,1); leaves(P,pos,ld,nn,L*sz,W*sz,rng,mat,tpl,r); return k*per
def broadleaf(seed,H=10,W=9,base=.28,lobes=9,shape='dome',leaf='lance',L=.19,Wd=.06,per=9,npts=2600,trunk_r=None,lean=.03,tip=.0050,droop=.45,D=.24,thin=.017,twigs=2,tl=(.22,.5),seg=2):
    rng=np.random.default_rng(seed); P=Parts(); zb=H*base; cz=(H+zb)/2; hr=(H-zb)/2; R=W/2; LB=[]
    if shape=='dome':
        LB.append(((0,0,cz),(R*.62,R*.62,hr*.8),2.2))
        for i in range(lobes):
            a=i*2.4+rng.random()*.6; e=rng.uniform(-.45,.95); rr=R*.62*np.sqrt(max(0,1-e*e*.8)); LB.append(((np.cos(a)*rr,np.sin(a)*rr,cz+e*hr*.62),(R*rng.uniform(.28,.42),)*2+(hr*rng.uniform(.28,.4),),1))
    elif shape=='umbrella':
        for i in range(lobes):
            f=np.sqrt((i+.5)/lobes); a=i*2.4+rng.random()*.5; LB.append(((np.cos(a)*R*.8*f,np.sin(a)*R*.8*f,H-(H-zb)*(.22+.34*f*f)-rng.random()*.5),(R*rng.uniform(.25,.34),)*2+((H-zb)*rng.uniform(.14,.22),),1))
    elif shape=='tall':
        for i in range(lobes):
            f=(i+.5)/lobes; a=i*2.4; rr=R*(.55-.35*abs(f-.45)); LB.append(((np.cos(a)*rr*rng.uniform(.3,1),np.sin(a)*rr*rng.uniform(.3,1),zb+(H-zb)*(.12+.8*f)),(R*rng.uniform(.36,.5),)*2+((H-zb)*.16,),1))
    A=crown_points(rng,npts,LB); A=A[A[:,2]>zb*.75]; k=int(zb*1.0/D)+1; ln=rng.normal(0,lean,2); z=np.linspace(0,zb,k); tr=np.c_[ln[0]*z*(z/zb)+np.sin(z*1.3+seed)*.03*H/10,ln[1]*z*(z/zb)+np.cos(z*1.1+seed)*.03*H/10,z]
    p,par=colonize(rng,A,tr,D,D*7,D*1.75,wob=.28); 
    for _ in range(2):  # relax kinks
        c=np.zeros_like(p); m=np.zeros(len(p)); np.add.at(c,par[1:],p[1:]); np.add.at(m,par[1:],1); g=(m>0)&(np.arange(len(p))>0); q=p.copy(); q[g]=.5*p[g]+.25*c[g]/m[g][:,None]+.25*p[par[g]]; p=q
    r=radii(par,len(p),tip); tr_=trunk_r or H*.021; r=np.where(r>tip*3,tip*3+(r-tip*3)*(tr_-tip*3)/(r[0]-tip*3),r)
    tubes(P,p,par,r,0,flare=H*.09); nl=foliage(P,rng,p,par,r,H,leaf_template(leaf,seg),L,Wd,per,thin,droop=droop,twigs=twigs,tl=tl); return P,nl
# ---- palms
def frond(P,rng,o,az,el,L,lw,ll,npair,droop,rmat,lmat,age,fold=.5,vee=.5,tpl=None,w0=.035):
    """a pinnate frond: arching rachis with paired, folded, hanging leaflets"""
    n=18; t=np.linspace(0,1,n); e=el-droop*(t**1.25); dl=L/(n-1); h=np.array([np.cos(az),np.sin(az),0]); q=np.zeros((n,3)); q[0]=o
    for i in range(1,n): q[i]=q[i-1]+(h*np.cos(e[i])+UP*np.sin(e[i]))*dl
    side=np.cross(h,UP); tw=rng.normal(0,.25)*t[:,None]; q=q+side*tw*L*.12; d=nz(np.gradient(q,axis=0)); s=nz(np.cross(d,UP)+1e-6); up=np.cross(s,d)
    w=w0*(1-t*.88); V=np.stack([q-s*w[:,None],q+up*w[:,None]*.45,q+s*w[:,None],q-up*w[:,None]*.6],1); F=[(i*4+a,i*4+(a+1)%4,(i+1)*4+(a+1)%4,(i+1)*4+a) for i in range(n-1) for a in range(4)]; P.add(V,F,np.zeros((n*4,2))+[.5,.5],rmat,np.full(n*4,age))
    tt=np.linspace(.13,.995,npair)+rng.normal(0,.003,npair); tt=np.clip(tt,0,1); f=tt*(n-1); i=np.minimum(f.astype(int),n-2); g=(f-i)[:,None]; Q=q[i]*(1-g)+q[i+1]*g; DD=nz(d[i]*(1-g)+d[i+1]*g); SS=nz(s[i]*(1-g)+s[i+1]*g); UU=np.cross(SS,DD)
    prof=np.interp(tt,[.1,.25,.5,.8,1],[.55,.95,1,.72,.3]); 
    for sg in(-1,1):
        j=rng.normal(0,.09,(npair,3)); fw=np.interp(tt,[0,1],[.35,1.5])[:,None]; dr=nz(SS*sg+DD*fw+UU*vee*rng.uniform(.5,1.2,(npair,1))-UP*rng.uniform(.05,.4,(npair,1))+j); nn=nz(UU-SS*sg*.35+j); keep=rng.random(npair)>(.02+.10*(age>.8))
        leaves(P,Q[keep],dr[keep],nn[keep],(ll*prof*rng.uniform(.88,1.08,npair))[keep],lw*(.6+.4*prof[keep]),rng,lmat,tpl,np.clip(age+rng.normal(0,.06,keep.sum()),0,1))
def coconut(seed,H=11,nf=26,L=4.6,npair=86):
    rng=np.random.default_rng(seed); P=Parts(); n=46; t=np.linspace(0,1,n); a=rng.random()*6.28; lean=rng.uniform(.05,.2)*H; bx=lean*(t**1.7)+np.sin(t*4+seed)*.10; q=np.c_[np.cos(a)*bx,np.sin(a)*bx,t*H]
    r=.145*(1-.32*t)+.13*np.exp(-t*22); ring=1+.045*(np.arange(n)%2); k=16; d=nz(np.gradient(q,axis=0)); u=nz(np.cross(d,[0,1,.1])); v=np.cross(d,u); an=np.linspace(0,2*np.pi,k+1)
    m=n*4; tt=np.linspace(0,1,m); qq=np.stack([np.interp(tt,t,q[:,i]) for i in range(3)],-1); rr=np.interp(tt,t,r)*(1+.05*(np.sin(tt*H*2*np.pi/.16)>.55)); uu=np.stack([np.interp(tt,t,u[:,i]) for i in range(3)],-1); vv=np.stack([np.interp(tt,t,v[:,i]) for i in range(3)],-1)
    V=qq[:,None]+rr[:,None,None]*(np.cos(an)[None,:,None]*uu[:,None]+np.sin(an)[None,:,None]*vv[:,None]); U=np.stack(np.broadcast_arrays((an/6.283*2)[None],(tt*H*1.2)[:,None]),-1); i,j=np.meshgrid(np.arange(m-1),np.arange(k),indexing='ij'); b=i*(k+1)+j; P.add(V,np.stack([b,b+1,b+k+2,b+k+1],-1).reshape(-1,4),U,0,np.full((m,k+1),.5))
    top=q[-1]; tpl=leaf_template('strap',4,fold=.55,bend=.42)
    for i in range(nf):
        f=i/(nf-1); el=np.interp(f,[0,.25,.6,1],[1.42,1.0,.42,-.45])+rng.normal(0,.07); age=np.interp(f,[0,.55,.86,1],[.12,.35,.6,.97]); frond(P,rng,top+[0,0,.12-.3*f],i*2.4+rng.normal(0,.12),el,L*np.interp(f,[0,.2,1],[.72,1,.98])*rng.uniform(.93,1.05),.05,1.02*L/4.6,npair,np.interp(f,[0,.3,1],[.75,1.35,1.25])*rng.uniform(.85,1.15),2,1,age,tpl=tpl,vee=np.interp(f,[0,.6,1],[.55,.1,-.35]),w0=.045)
    # nuts + sheath fibre
    from math import pi
    th,ph=np.meshgrid(np.linspace(0,2*pi,13),np.linspace(0,pi,9)); S=np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)*1.22],-1).reshape(-1,3); SF=[(i*13+j,i*13+j+1,(i+1)*13+j+1,(i+1)*13+j) for i in range(8) for j in range(12)]
    for c in range(4):
        ca=rng.random()*6.28; cc=top+[np.cos(ca)*.3,np.sin(ca)*.3,-.42]
        for _ in range(rng.integers(5,9)): P.add(S*rng.uniform(.095,.125)+cc+rng.normal(0,.13,3),SF,np.zeros((len(S),2)),3,np.full(len(S),rng.random()))
    P.add(S*[.24,.24,.42]+top-[0,0,.1],SF,S[:,:2]*2,0,np.full(len(S),.5)); return P,nf*npair*2
def areca(seed,H=11,nf=10,L=2.1):
    rng=np.random.default_rng(seed); P=Parts(); m=150; k=12; t=np.linspace(0,1,m); a=rng.random()*6.28; ln=rng.uniform(0,.05)*H; q=np.c_[np.cos(a)*ln*t**2+np.sin(t*5)*.05,np.sin(a)*ln*t**2,t*H]; r=.075*(1-.25*t)*(1+.05*(np.sin(t*H*2*np.pi/.2)>.8)); cs=t>.9; r=np.where(cs,.085*np.interp(t,[.9,.93,1],[.85,1,.45]),r)
    an=np.linspace(0,2*np.pi,k+1); V=q[:,None]+r[:,None,None]*np.stack([np.cos(an),np.sin(an),0*an],-1)[None]; U=np.stack(np.broadcast_arrays((an/6.283)[None],(t*H)[:,None]),-1); i,j=np.meshgrid(np.arange(m-1),np.arange(k),indexing='ij'); b=i*(k+1)+j; F=np.stack([b,b+1,b+k+2,b+k+1],-1).reshape(-1,4); hi=F[:,0]//(k+1)>=int(.9*m); P.add(V,F[~hi],U,0,np.full((m,k+1),.5)); P.add(V,F[hi],U,2,np.full((m,k+1),.2)); tpl=leaf_template('strap',4,fold=.35,bend=.3)
    for i in range(nf): f=i/(nf-1); frond(P,rng,q[-1]+[0,0,-.1*f],i*2.4+rng.normal(0,.15),np.interp(f,[0,1],[1.35,.12]),L*rng.uniform(.9,1.05)*np.interp(f,[0,.2,1],[.75,1,1]),.075,.62,34,np.interp(f,[0,1],[.7,1.3]),2,1,.12+.45*f,tpl=tpl,vee=.45,w0=.022)
    return P,nf*68
def banana(seed,H=3.6,nl=9):
    rng=np.random.default_rng(seed); P=Parts(); 
    for s in range(3):
        o=np.array([rng.normal(0,.5),rng.normal(0,.5),0])*(s>0); h=H*rng.uniform(.5,.72)*(1 if s==0 else .7); m=16;k=12;t=np.linspace(0,1,m); an=np.linspace(0,2*np.pi,k+1); r=.13*(1-.5*t)*(1 if s==0 else .75); V=(o+np.c_[0*t,0*t,t*h])[:,None]+r[:,None,None]*np.stack([np.cos(an),np.sin(an),0*an],-1)[None]; i,j=np.meshgrid(np.arange(m-1),np.arange(k),indexing='ij'); b=i*(k+1)+j; P.add(V,np.stack([b,b+1,b+k+2,b+k+1],-1).reshape(-1,4),np.zeros((m*(k+1),2))+.5,2,np.full(m*(k+1),.45))
        for i in range(nl):
            f=i/(nl-1); az=i*2.4+rng.normal(0,.2); L=H*.62*rng.uniform(.8,1.1); el=np.interp(f,[0,1],[1.45,.35]); dr=np.interp(f,[0,1],[.7,1.9]); n=34; tt=np.linspace(0,1,n); e=el-dr*tt**1.3; hh=np.array([np.cos(az),np.sin(az),0]); q=np.zeros((n,3)); q[0]=o+[0,0,h*(1-.12*f)]
            for a in range(1,n): q[a]=q[a-1]+(hh*np.cos(e[a])+UP*np.sin(e[a]))*L/(n-1)
            s_=np.cross(hh,UP); d=nz(np.gradient(q,axis=0)); up=np.cross(np.broadcast_to(s_,d.shape),d); w=np.interp(tt,[0,.14,.17,.4,.8,1],[.01,.012,.16,.3,.24,.02])*H/3.6
            for sg in(-1,1):  # torn blade: strips that hang at slightly different angles
                cut=np.unique(np.r_[5,np.sort(rng.integers(6,n-2,8)),n-1]); 
                for a0,a1 in zip(cut[:-1],cut[1:]):
                    ii=np.arange(a0,a1+1); hang=rng.uniform(.05,.75); B=q[ii]; mid=B+(s_*sg*np.cos(hang*.5)-UP*np.sin(hang*.5)+up[ii]*.18)*w[ii][:,None]*.5; tipv=B+(s_*sg*np.cos(hang)-UP*np.sin(hang)+up[ii]*.1)*w[ii][:,None]; VV=np.stack([B,mid,tipv],1); c=len(ii); FF=[(x*3+y,x*3+y+1,(x+1)*3+y+1,(x+1)*3+y) for x in range(c-1) for y in range(2)]; UU=np.stack([np.broadcast_to([.5,.5+sg*.25,.5+sg*.5],(c,3)),np.broadcast_to(tt[ii][:,None],(c,3))],-1); P.add(VV,FF,UU,1,np.full(c*3,np.clip(.15+.5*f+rng.normal(0,.05),0,1)))
            wd=.022*(1-tt*.85); V=np.stack([q-s_*wd[:,None],q-up*wd[:,None],q+s_*wd[:,None]],1); P.add(V,[(x*3+y,x*3+y+1,(x+1)*3+y+1,(x+1)*3+y) for x in range(n-1) for y in range(2)],np.zeros((n*3,2))+.5,2,np.full(n*3,.2))
    return P,0
# ---- low plants
def bush(seed,size=(1,1,1),n=5200,L=.055,W=.028,leaf='ellip',box=False,flower=0,fl=.05,rough=.12,mats=(1,4)):
    """n leaves crowded to the surface of a lumpy (or clipped box) volume"""
    rng=np.random.default_rng(seed); P=Parts(); sx,sy,sz=size; k=n
    if box:
        u=rng.uniform(-1,1,(k,3)); ar=np.array([sy*sz,sy*sz,sx*sz,sx*sz,sx*sy]); ax=rng.choice(5,k,p=ar/ar.sum()); u[ax==0,0]=1;u[ax==1,0]=-1;u[ax==2,1]=1;u[ax==3,1]=-1;u[ax==4,2]=1; N=np.zeros((k,3)); N[ax==0]=[1,0,0];N[ax==1]=[-1,0,0];N[ax==2]=[0,1,0];N[ax==3]=[0,-1,0];N[ax==4]=[0,0,1]
        e=np.clip((np.abs(u)-.86)/.14,0,1); N=nz(N+np.sign(u)*e*.8); pos=u*(1-.035*(e.sum(1,keepdims=True)-1).clip(0))*[sx/2,sy/2,sz/2]; pos-=N*(rng.random((k,1))**1.6*rough*1.5); pos+=N*rng.random((k,1))**8*.13; pos[:,2]+=sz/2; pos+=np.sin(pos[:,[1,2,0]]*4.1+seed)*.03+np.sin(pos[:,[2,0,1]]*9.3+seed)*.012
    else:
        m=9; c=np.c_[rng.normal(0,.23,m)*sx,rng.normal(0,.23,m)*sy,rng.uniform(.28,.66,m)*sz]; c[0]=[0,0,.45*sz]; R=rng.uniform(.26,.36,m)*(sx+sy)/2; R[0]=.42*(sx+sy)/2; v=nz(rng.normal(size=(k*3,3))); i=rng.choice(m,k*3,p=R**2/(R**2).sum()); q=c[i]+v*R[i][:,None]*[1,1,.92*sz/((sx+sy)/2)*1.05]
        inside=np.zeros(len(q),bool)
        for j in range(m): inside|=(np.linalg.norm((q-c[j])/[1,1,.96*sz/((sx+sy)/2)],axis=1)<R[j]*.90)&(i!=j)
        g=np.where((~inside)&(q[:,2]>.02))[0][:k]; pos=q[g]; N=v[g]; k=len(g); pos=pos-N*(rng.random((k,1))**2*.16)+N*rng.random((k,1))**7*.16
    tg=rng.normal(0,1,(k,3)); tg=tg-N*(tg*N).sum(1,keepdims=True); d=nz(N*rng.uniform(.2,.9,(k,1))+UP*.45+nz(tg)*.75); nn=nz(N*.85+UP*.5+rng.normal(0,.42,(k,3))); sc=rng.uniform(.65,1.2,k); leaves(P,pos,d,nn,L*sc,W*sc,rng,1,leaf_template(leaf,2,bend=.25),np.clip(rng.random(k)*.8+.2*(1-pos[:,2]/sz),0,1))
    # twigs give the inside something dark and woody
    m=int(60*max(sx,sy)); a=rng.uniform(-.42,.42,(m,2))*[sx,sy]; top=np.c_[a*rng.uniform(.9,1.15,(m,1)),rng.uniform(.5,.92,m)*sz]; bot=np.c_[a*.35,np.zeros(m)]
    if box: bot=np.c_[a,np.zeros(m)]
    p=np.empty((2*m,3)); p[0::2]=bot; p[1::2]=top; par=np.full(2*m,-1); par[1::2]=np.arange(0,2*m,2); tubes(P,p,par,np.tile([.008,.004],m),0,smax=4)
    if flower:
        i=rng.choice(k,flower,replace=False); c=pos[i]+N[i]*.02+UP*.01
        for a in range(5): an=a*2*np.pi/5; u=nz(np.cross(N[i]+1e-3,rng.normal(size=(flower,3)))); w=np.cross(N[i],u); dd=nz(u*np.cos(an)+w*np.sin(an)+N[i]*.55); leaves(P,c,dd,nz(N[i]+rng.normal(0,.15,(flower,3))),fl,fl*.72,rng,mats[1],leaf_template('round',2,bend=.15),np.repeat(rng.random(flower),1))
    return P,k
def grass_patch(seed,size=.5,n=900,h=(.035,.075),w=.0032,clump=0,lean=.6,seedheads=0,tip=0,fall=False):
    rng=np.random.default_rng(seed); P=Parts(); 
    if clump: c=rng.normal(0,size*.16,(clump,2)); pos=c[rng.integers(0,clump,n)]+rng.normal(0,size*.045,(n,2))
    else: pos=rng.uniform(-size/2,size/2,(n,2))
    H=rng.uniform(*h,n)*(1 if not clump else np.exp(-(np.linalg.norm(pos,axis=1)/size)**2*2)); a=rng.random(n)*6.28; out=np.c_[np.cos(a),np.sin(a),0*a]
    if clump: out=nz(np.c_[pos+rng.normal(0,size*.05,(n,2)),np.zeros(n)])
    ln=rng.random(n)[:,None]*lean; seg=3 if h[1]<.15 else 6; t=np.linspace(0,1,seg+1); V=[];U=[]; side=np.c_[-out[:,1],out[:,0],0*a]
    for i in range(seg+1): cen=np.c_[pos,np.zeros(n)]+UP*(H[:,None]*(t[i]-ln*.45*t[i]**2.2))+out*(H[:,None]*ln*t[i]**1.8); ww=w*(1-t[i]**1.6)*H[:,None]**.3*2.1+1e-4; V+= [cen-side*ww,cen+side*ww]
    V=np.stack(V,1); nv=2*(seg+1); T=np.array([(2*i,2*i+1,2*i+3,2*i+2) for i in range(seg)]); F=(T[None]+np.arange(n)[:,None,None]*nv).reshape(-1,4); uv=np.stack([np.tile([0,1],seg+1),np.repeat(t,2)],-1); P.add(V,F,np.broadcast_to(uv,(n,nv,2)),1,np.repeat(rng.random(n),nv))
    if seedheads:
        i=rng.choice(n,seedheads,replace=False); top=np.c_[pos[i],H[i]*(1-ln[i,0]*.45)]+out[i]*(H[i]*ln[i,0])[:,None]
        for b in range(9): leaves(P,top-UP*.012*b+rng.normal(0,.003,(seedheads,3)),nz(out[i]*.4+UP+rng.normal(0,.5,(seedheads,3))),out[i],.03,.006,rng,2,leaf_template('lance',2))
    return P,n
def fern(seed,nf=13,L=.75):
    rng=np.random.default_rng(seed); P=Parts(); tpl=leaf_template('lance',3,fold=.2,bend=.2)
    for i in range(nf):
        f=i/(nf-1); frond(P,rng,np.array([0,0,.02]),i*2.4+rng.normal(0,.2),np.interp(f,[0,1],[1.25,.45]),L*rng.uniform(.75,1.1),.026,.17*L/.75,44,np.interp(f,[0,1],[.9,1.3]),2,1,np.clip(.1+.5*f+rng.normal(0,.08),0,1),tpl=tpl,vee=.12,w0=.004)
    return P,0
