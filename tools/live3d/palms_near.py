"""Close-up palms and bananas. Every frond becomes a curved strip (tip, middle, rib, middle, tip) that follows the real leaflets; the leaflets themselves are in a picture (leaflet number across, length along).
usage: palms_near.py <names>  -> raw/near/<name>.npz ; also draws raw/near/frond_<kind>.npz"""
from live_paths import *
from plants_near import *
UP=np.array([0,0,1.])
class Rec(flora.Parts):
    def __init__(s): super().__init__(); s.blocks=[]
    def add(s,V,F,uv,mat,r=None): super().add(V,F,uv,mat,r); s.blocks.append((mat,np.asarray(V,'f8').reshape(-1,3).copy(),None if r is None else np.ravel(r).copy(),np.asarray(F).copy()))
def record(name):
    keep=flora.Parts,flora.frond; recs=[]; fr=[]
    flora.Parts=lambda:recs.append(Rec()) or recs[-1]
    def frond(P,*a,**k): b=len(P.blocks); keep[1](P,*a,**k); fr.append((b,a,k))
    flora.frond=frond
    try: mats_flora.plants([name])[name][0]()
    finally: flora.Parts,flora.frond=keep
    return recs[0].blocks,fr
def smooth(t,X,at,w):
    k=np.exp(-.5*((at[:,None]-t[None])/w)**2); k/=k.sum(1,keepdims=True); 
    # local straight-line fit keeps the ends from shrinking
    X=X.reshape(len(t),-1); o=np.empty((len(at),X.shape[1]))
    for i in range(len(at)):
        W=k[i]; tm=(W*t).sum(); xm=(W[:,None]*X).sum(0); s=(W[:,None]*(t-tm)[:,None]*(X-xm)).sum(0)/max((W*(t-tm)**2).sum(),1e-9); o[i]=xm+s*(at[i]-tm)
    return o
def tube(q,r,m,cap=False):
    dd=nz(np.gradient(q,axis=0)); u=nz(np.cross(dd[0],[.3,.9,.1])); a=np.linspace(0,2*np.pi,m+1); V=[];N=[];F=[]
    for j in range(len(q)): u=nz(u-dd[j]*(u@dd[j])); w=np.cross(dd[j],u); nn=np.cos(a)[:,None]*u+np.sin(a)[:,None]*w; V.append(q[j]+nn*r[j]); N.append(nn)
    for j in range(len(q)-1): i=np.arange(m); c=j*(m+1); F+=[np.c_[c+i,c+i+1,c+i+m+2],np.c_[c+i,c+i+m+2,c+i+m+1]]
    return np.concatenate(V),np.concatenate(N),np.concatenate(F),np.tile(a/(2*np.pi),len(q))
OCT=np.array([[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1.]]); OF=np.array([[0,2,4],[2,1,4],[1,3,4],[3,0,4],[2,0,5],[1,2,5],[3,1,5],[0,3,5]])
def data(name):
    t0=time.time(); reset(); me=I.load(name); bl,fr=record(name); coco=name.startswith('coco'); ban=name.startswith('banana'); check=np.concatenate([b[1] for b in bl]); V=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); assert len(check)==len(V) and np.abs(check-V).max()<.01,(name,len(check),len(V))
    # solid parts: kind 0 trunk, 1 crown shaft / stems / ribs, 2 nuts, 3 banana blades; strips: kind 9
    S=dict(V=[],N=[],F=[],K=[],U=[],R=[]); n=0
    def solid(v,nr,f,k,u,r):
        nonlocal n; S['V'].append(v); S['N'].append(nr); S['F'].append(f+n); S['K'].append(np.full(len(v),k)); S['U'].append(u); S['R'].append(np.broadcast_to(r,len(v))); n+=len(v)
    strips=[]
    if ban:
        i=0
        while i<len(bl):
            mat,v,r,f=bl[i]
            if mat==2 and len(v)==16*13: q=v.reshape(16,13,3)[:,:-1]; c=q.mean(1); rr=np.linalg.norm(q-c[:,None],axis=2).mean(1); k=[0,5,10,15]; a=tube(c[k],rr[k],7); solid(a[0],a[1],a[2],1,np.c_[a[3],np.repeat(c[k][:,2],8)],.45)
            elif mat==2: q=v.reshape(-1,3,3); k=np.unique(np.r_[0:len(q):6,len(q)-1]); w=q[k]; m_=len(k); vv=w.reshape(-1,3); ff=np.array([(x*3+y,x*3+y+1,(x+1)*3+y+1,(x+1)*3+y) for x in range(m_-1) for y in range(2)]); ff=np.concatenate([ff[:,[0,1,2]],ff[:,[0,2,3]]]); solid(vv,np.tile(-UP,(len(vv),1)),ff,1,np.zeros((len(vv),2)),.2)
            else:
                q=v.reshape(-1,3,3); k=np.unique(np.r_[0,len(q)-1]) if len(q)<5 else np.unique(np.r_[0,(len(q)-1)//2,len(q)-1]) if len(q)<12 else np.unique(np.linspace(0,len(q)-1,4).round().astype(int)); w=q[k]; m_=len(k); vv=w.reshape(-1,3); ff=np.array([(x*3+y,x*3+y+1,(x+1)*3+y+1,(x+1)*3+y) for x in range(m_-1) for y in range(2)]); ff=np.concatenate([ff[:,[0,1,2]],ff[:,[0,2,3]]]); nn=np.zeros_like(vv); e=vv[ff]; fn=np.cross(e[:,1]-e[:,0],e[:,2]-e[:,0]); [np.add.at(nn,ff[:,c],fn) for c in range(3)]; nn=nz(nn); nn*=np.where(nn[:,2:].mean()<0,-1,1); solid(vv,nn,ff,3,np.c_[np.tile([0,.5,1],m_),np.zeros(3*m_)],r.reshape(-1,3)[k].ravel())
            i+=1
    else:
        firsts={b for b,_,_ in fr}; trunk=[b for b in bl if b[0]==0][0][1]; sides=17 if coco else 13; q=trunk.reshape(-1,sides,3)[:,:-1]; c=q.mean(1); rr=np.linalg.norm(q-c[:,None],axis=2).mean(1); m=len(c)
        k=np.unique(np.r_[0,3,8,np.linspace(16,m-1,9).round().astype(int)]) if coco else np.unique(np.r_[0,np.linspace(0,int(.9*m)-1,7).round().astype(int)]); a=tube(c[k],rr[k],8 if coco else 6); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))][k]; solid(a[0],a[1],a[2],0,np.c_[a[3],np.repeat(L,9 if coco else 7)],.5)
        if not coco: k=np.unique(np.linspace(int(.9*m),m-1,4).round().astype(int)); a=tube(c[k],rr[k],6); solid(a[0],a[1],a[2],1,np.c_[a[3],np.zeros(len(a[0]))],.2)
        for b in bl:
            if b[0]==3: c=b[1].mean(0); r_=(b[1].max(0)-b[1].min(0))/2; solid(c+OCT*r_*1.12,OCT.copy(),OF,2,np.zeros((6,2)),float(b[2][0]))
        P3=[];N3=[];own=[]
        for f,(b,a,kw) in enumerate(fr):
            rib=bl[b][1].reshape(18,4,3); c=rib.mean(1); w=np.linalg.norm(rib[:,0]-rib[:,2],axis=1)/2; k=[0,3,7,12,17]; age=float(bl[b][2][0]); t_=tube(c[k],w[k]*np.array([1,1,1,1,.6]),3); solid(t_[0],t_[1],t_[2],1,np.zeros((len(t_[0]),2)),age)
            for sd in(0,1):
                l=bl[b+1+sd][1].reshape(-1,15,3); base,mid,tip=l[:,1],l[:,7],l[:,13]; s_=nz(l[:,8]-l[:,6]); d=nz(tip-base); nn=nz(np.cross(s_,d)); nn*=np.where(nn[:,2:]<-.2,-1,1)*1.; ar=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]; pr=np.array([ar[np.argmin(np.linalg.norm(c-x,axis=1))] for x in base]); seg=np.linalg.norm(base[:,None]-c[None],axis=2); tt=np.empty(len(base))
                for i,x in enumerate(base):
                    j=int(np.argmin(seg[i])); j=min(max(j,0),16); d0=c[j+1]-c[j]; tt[i]=(ar[j]+np.clip((x-c[j])@nz(d0),-.3,.3))/ar[-1]
                strips.append(dict(f=f,side=sd,t=tt,base=base,mid=mid,tip=tip,n=nn,age=age,o=len(P3)*0)); P3+= [base*.35+mid*.65,mid*.35+tip*.65]; N3+=[nn,nn]
    s=bpy.context.scene; obj(me,'plant'); light_world(False); kw=dict(off=.006,size=.004); SV=lambda n_:np.broadcast_to(I.sunvec(),(n_,3)); out={k:np.concatenate(v) for k,v in S.items()}
    l=probes.light(out['V'],out['N'],('sky','bounce','sun'),32,off=.03,size=.006); out.update(sky=l['sky'].mean(1),bounce=l['bounce'],sun=l['sun'].mean(1))
    if ban: vis=probes.light(out['V'],SV(len(out['V'])),('sun',),32,off=.03,size=.006)['sun'].mean(1); bk=probes.light(out['V'],-out['N'],('sky',),32,off=.03,size=.006)['sky'].mean(1); out.update(vis=vis,skyB=bk)
    if strips:
        P=np.concatenate(P3); N=np.concatenate(N3); f_=probes.light(P,N,('sky','bounce'),16,**kw); b_=probes.light(P,-N,('sky','bounce'),16,**kw); v_=probes.light(P,SV(len(P)),('sun',),16,**kw)['sun'].mean(1); Q=np.c_[v_,f_['sky'].mean(1),b_['sky'].mean(1),(f_['bounce']+b_['bounce'])/2]; sec=9 if coco else 6; o=0; X=[]
        for q in strips:
            k=len(q['t']); a=Q[o:o+k]; b=Q[o+k:o+2*k]; o+=2*k; at=np.linspace(q['t'].min(),q['t'].max(),sec); w=.055; g=lambda A:smooth(q['t'],A,at,w); lt=[g(a),(g(a)+g(b))/2,g(b)]; X.append(np.stack([np.c_[g(q['base']),nz(g(q['n'])),at,np.full(sec,0.),np.full(sec,q['age']),lt[0]],np.c_[g(q['mid']),nz(g(q['n'])),at,np.full(sec,.5),np.full(sec,q['age']),lt[1]],np.c_[g(q['tip']),nz(g(q['n'])),at,np.full(sec,1.),np.full(sec,q['age']),lt[2]]],1))
        out['strips']=np.array(X)   # (fronds*2, sections, 3, [pos3, normal3, u, v, age, vis, skyF, skyB, bounce3])
    np.savez(D+name+'.npz',**out); print('PALM',name,'solid triangles',len(out['F']),'strips',out['strips'].shape if strips else 0,'vis',(out['strips'][...,9].mean() if strips else out['vis'].mean()).round(3),round(time.time()-t0,1),'s',flush=True)
def leaflets(kind,W=512,H=128,ss=6):
    """the picture of one half of a frond: leaflet columns side by side, rib at the top, tips at the bottom"""
    rng=np.random.default_rng(5); coco=kind=='coco'; n=86 if coco else 34; L=4.6 if coco else 2.1; lw=.05 if coco else .075; w_,h_=W*ss//2,H*ss//2; col=np.zeros((h_,w_,3),'f4'); a=np.zeros((h_,w_),'f4'); nr=np.zeros((h_,w_,3),'f4'); y=(np.arange(h_)+.5)/h_; x=(np.arange(w_)+.5)/w_
    tt=np.linspace(0,1,n+2)[1:-1]+rng.normal(0,.0025,n); prof=np.interp(tt,[0,.17,.45,.78,1],[.55,.95,1,.72,.3]); fw=np.interp(tt,[0,1],[.35,1.5]); wid=np.minimum(1,np.minimum(y*8+.02,(1-y)*1.9+.03)); stops=mats_flora.library.__code__ and None
    for i in rng.permutation(n):
        if rng.random()<.03: continue
        cx=tt[i]+rng.normal(0,.006)*y+rng.normal(0,.004)*y**2; hw=lw*(.6+.4*prof[i])/2/np.cos(np.arctan(fw[i]))/L*wid*rng.uniform(.9,1.1); d=(x[None]-cx[:,None])/np.maximum(hw[:,None],1e-5); end=rng.uniform(.80,1.0); m=(np.abs(d)<1)&(y[:,None]<end); sh=.80+.4*rng.random(); mid=np.abs(d)<.12; c=np.where(mid[...,None],1.35,1.)*sh*(1-.12*np.abs(d)[...,None])*np.ones(3); f=.55; q=np.stack([np.sign(d)*-f,np.zeros_like(d),np.ones_like(d)],-1); q[...,0]+=rng.normal(0,.2); q[...,1]+=rng.normal(0,.12); q=nz(q); col[m]=c[m]; nr[m]=q[m]; a[m]=1
    f=lambda A:A.reshape(H,ss//2,W,ss//2,-1).mean((1,3)); al=f(a[...,None]); c=f(col*a[...,None])/np.maximum(al,1e-4); q=nz(f(nr*a[...,None])+1e-6); np.savez(D+'frond_'+kind+'.npz',col=c.astype('f2'),a=al[...,0].astype('f2'),n=q.astype('f2')); print('FROND',kind,'cover',al.mean().round(3))
if __name__=='__main__':
    if sys.argv[1]=='pictures': leaflets('coco'); leaflets('areca',256,128)
    else:
        for n in sys.argv[1].split(','): data(n)
