"""Blender side of the cars: materials, wheels, mirrors, seats, final joined meshes."""
from bl import *; import cars as K
def m_paint():
    g=G('carpaint'); oi=g.n('ObjectInfo').outputs['Color']; p=g.tc('Object'); s=g.sep(p); fl=g.voro(p,900,k='Color'); f=g.sep(fl)[0]; base=g.mix(1,oi,g.ramp(f,[(0,.86),(1,1.14)]),'MULTIPLY'); lum=g.bw(oi)
    dust=g.mul(g.smooth(s[2],.75,.18),g.rng(g.noise(p,3,6,.7),.3,.7,.12,.55)); drop=g.smooth(g.noise(p,40,4,.75),.66,.72,0,.25); film=g.mul(g.smooth(g.noise(p,1.3,5,.65),.4,.7),.05); d=g.add(g.add(dust,film),g.mul(drop,g.smooth(s[2],.95,.3))); c=g.mix(d,base,(.30,.22,.15))
    n=g.bump(g.noise(p,55,2),.012,.0006); return g.done(g.pb(c,g.mix(d,.38,.75),n,g.mul(g.mul(g.rng(lum,.02,.7,.55,.0),g.rng(g.sub(g.ma('MAXIMUM',g.sep(oi)[0],g.ma('MAXIMUM',g.sep(oi)[1],g.sep(oi)[2])),g.ma('MINIMUM',g.sep(oi)[0],g.ma('MINIMUM',g.sep(oi)[1],g.sep(oi)[2]))),.05,.25,1,.45)),g.sub(1,d)),Coat_Weight=g.sub(1,g.mul(d,.8)),Coat_Roughness=g.add(.018,g.mul(d,.35)),Coat_IOR=1.55))
def m_glass(name='carglass',tint=(.42,.47,.45)):
    g=G(name); fr=g.fres(1.52); t=g.bsdf('Transparent',Color=tint); r=g.bsdf('Glossy',Color=(1,1,1),Roughness=.004); front=g.sub(1,g.geo('Backfacing')); return g.done(g.mixs(g.mul(g.add(g.mul(fr,.96),.03),front),t,r))
def m_lens(name,tint): g=G(name); return g.done(g.mixs(g.add(g.mul(g.fres(1.5),.9),.04),g.bsdf('Transparent',Color=tint),g.bsdf('Glossy',Color=(1,1,1),Roughness=.01)))
def mats():
    def p(n,c,r,m=0,**k): return plain(n,c,r,metal=m,**k)
    def em(n,c,e): g=G(n); return g.done(g.adds(g.pb((.6,.6,.6),.3),g.emit(c,e)))
    g=G('plast'); q=g.tc('Object'); n=g.noise(q,260,3,.7); d=g.mul(g.smooth(g.sep(q)[2],.6,.15),g.rng(g.noise(q,4,5,.7),.3,.7,.1,.6)); plast=g.done(g.pb(g.mix(d,(.018,.018,.019),(.20,.15,.10)),.62,g.bump(n,.25,.0008)))
    M={K.PAINT:m_paint(),K.GLASS:m_glass(),K.TRIM:p('gloss',(.006,.006,.007),.08,Coat_Weight=1.),K.LAMP:p('lampin',(.10,.10,.11),.22,.7),K.LAMPW:p('lampw',(.30,.30,.31),.18,1),K.TAILIN:p('tailin',(.16,.012,.010),.25,.3),K.GRIL:p('grille',(.010,.010,.011),.55),K.PLAST:plast,K.GAP:p('gap',(.003,.003,.003),.9),K.CHROME:p('chrome',(.72,.72,.74),.09,1),K.LENS:m_lens('lens',(.93,.95,.97)),K.RLENS:m_lens('rlens',(.62,.05,.035)),K.PLATE:p('plate',(.72,.72,.70),.35),K.INNER:p('inner',(.045,.040,.036),.8),K.LED:em('led',(.92,.96,1),4),K.RLED:em('rled',(1,.045,.02),2.2),K.MIRR:p('mirror',(.85,.86,.88),.01,1),K.RUB:p('rubber',(.016,.016,.017),.78),K.SEAT:p('seat',(.20,.135,.085),.55),K.DASH:p('dash',(.022,.021,.020),.6)}; M[20]=p('alloy',(.42,.42,.44),.30,.95); return [M[i] for i in range(21)]
def tube(P,r,n=8,cap=True):
    P=np.array(P,float); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; r=np.broadcast_to(r,len(P)); a=np.cross(T,[0,0,1.]); q=np.linalg.norm(a,axis=1)[:,None]; a=np.where(q<1e-3,[1.,0,0],a/np.maximum(q,1e-9)); b=np.cross(T,a); th=np.arange(n)*2*np.pi/n; V=(P[:,None]+(np.cos(th)[None,:,None]*a[:,None]+np.sin(th)[None,:,None]*b[:,None])*r[:,None,None]).reshape(-1,3); F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(P)-1) for j in range(n)]; F=[t for f in F for t in((f[0],f[1],f[2]),(f[0],f[2],f[3]))]
    if cap: m=len(V); V=np.r_[V,P[:1],P[-1:]]; F+=[(m,(j+1)%n,j) for j in range(n)]+[(m+1,(len(P)-1)*n+j,(len(P)-1)*n+(j+1)%n) for j in range(n)]
    return V,np.array(F)
def superell(c,s,e=(.7,.7),n=(28,40)):
    u=np.linspace(-np.pi/2,np.pi/2,n[0]);v=np.linspace(-np.pi,np.pi,n[1],endpoint=False); f=lambda w,m:np.sign(w)*np.abs(w)**m; U,W=np.meshgrid(u,v,indexing='ij'); V=np.stack([s[0]*f(np.cos(U),e[0])*f(np.cos(W),e[1]),s[1]*f(np.cos(U),e[0])*f(np.sin(W),e[1]),s[2]*f(np.sin(U),e[0])],-1).reshape(-1,3)+c; a,b=n; F=[(i*b+j,i*b+(j+1)%b,(i+1)*b+(j+1)%b,(i+1)*b+j) for i in range(a-1) for j in range(b)]; return V,np.array([t for q in F for t in((q[0],q[1],q[2]),(q[0],q[2],q[3]))])
class Acc:
    def __init__(s): s.V=[];s.F=[];s.N=[];s.L=[];s.n=0
    def add(s,V,F,lab,N=None,mirror=False):
        V=np.asarray(V,float);F=np.asarray(F)
        if N is None: fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N=np.zeros_like(V); [np.add.at(N,F[:,i],fn) for i in range(3)]; N/=np.linalg.norm(N,axis=1)[:,None]+1e-12
        s.V.append(V);s.F.append(F+s.n);s.N.append(N);s.L.append(np.broadcast_to(lab,len(F)));s.n+=len(V)
        if mirror: q=np.array([1,-1,1]); s.V.append(V*q);s.F.append(F[:,::-1]+s.n);s.N.append(N*q);s.L.append(np.broadcast_to(lab,len(F)));s.n+=len(V)
    def mesh(s,name,mats): return mesh_data(name,np.concatenate(s.V),np.concatenate(s.F),mats=mats,midx=np.concatenate(s.L),N=np.concatenate(s.N))
def tri_of(o,M=None):
    me=o.data; me.calc_loop_triangles(); V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); F=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',F); F=F.reshape(-1,3); m=np.array(o.matrix_world) if M is None else M; return V@m[:3,:3].T+m[:3,3],F
def concept():
    import logging; logging.disable(50); old=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=S+'/dl/car-concept/CarConcept.glb'); return {o.name:o for o in bpy.data.objects if o not in old and o.type=='MESH'}
def surf_y(b,x,z):
    q=b.V[:,1]>.35; V=b.V[q]; i=np.argmin((V[:,0]-x)**2+(V[:,2]-z)**2+0*V[:,1]); return V[i,1],b.N[q][i]
def surf_x(b,y,z,s): q=b.V[:,0]*s>.8; V=b.V[q]; i=np.argmin((V[:,1]-y)**2+(V[:,2]-z)**2); return V[i,0]
def assemble(kind,CC,M,h=.0105):
    b,parts,D=K.build(kind,h); p=b.p; A=Acc(); A.add(b.V,b.F,b.L,b.N,True)
    for v,f,n,l in parts: A.add(v+n*.0008,f,l,n,True)
    # wheels, from the openly licensed concept car
    P=[('Mesh_95',K.RUB),('WheelRearRRim',None),('WheelRearRBrakeDisc',K.CHROME),('WheelRearRBrakePad',K.PLAST)]; Q=[(tri_of(CC[n]),l) for n,l in P]; T=Q[0][0][0]; c=(T.min(0)+T.max(0))/2; R=max(np.hypot(T[:,1]-c[1],T[:,2]-c[2])); hw=(T[:,0].max()-T[:,0].min())/2; k=p['R']/R; kw=.112/hw
    for a in p['ax']:
        for (V,F),l in Q:
            d=V-c; X=np.c_[a+d[:,1]*k,-d[:,0]*kw*1.0,p['R']+d[:,2]*k]; X[:,1]+=p['W']-.125; X=X if True else X; lab=20 if l is None else l; vol=np.einsum('ij,ij->',X[F[:,0]]-X.mean(0),np.cross(X[F[:,1]]-X.mean(0),X[F[:,2]]-X.mean(0))); A.add(X,F if vol>0 else F[:,::-1],lab,None,True)
    # seats, dashboard, dark tub
    for n in('InteriorSeatsColor1','InteriorSeatsColor2','InteriorSeatsFrame1','InteriorSeatsFrame2'):
        V,F=tri_of(CC[n]); front=V[F].mean(1)[:,1]<.25
        for fr_ in(True,False):
            f=F[front==fr_]; 
            if len(f): u,i=np.unique(f,return_inverse=True); v=V[u]; X=np.c_[-v[:,1]*.92+(.02 if fr_ else -.12),v[:,0]*.80,(v[:,2]-.10)*1.02+p['sill']+.05+(.10 if kind=='suv' else .02)]; X[:,2]=np.minimum(X[:,2],p['belt']+.30); A.add(X,i.reshape(-1,3),K.SEAT if 'Color' in n else K.DASH)
    top=p['belt']; A.add(*superell((p['dlo'][0][0]-.36,0,top-.17),(.27,p['beltw']-.09,.15),(.4,.4)),K.DASH); A.add(*superell((p['dlo'][0][0]-.10,0,top-.12),(.22,p['beltw']-.14,.055),(.4,.4)),K.DASH); A.add(*superell((-.25,0,p['sill']+.02),(1.45,p['beltw']-.03,.16),(.3,.3)),K.DASH)
    a=np.linspace(0,2*np.pi,33); A.add(*tube(np.c_[.66+.07*np.sin(a),-.36+.185*np.cos(a),top+.02+.175*np.sin(a)],.014,8,False),K.DASH)
    # mirrors
    z=top+.075; x0=p['dlo'][0][0]-.24; y0=p['W']+.035; V,F=superell((0,0,0),(.075,.115,.078),(.55,.62)); V[:,0]=np.where(V[:,0]<-.025,-.025-(-.025-V[:,0])*.12,V[:,0]); V[:,1]*=1-.25*(V[:,0]>0)*V[:,0]/.075; up=V[F].mean(1)[:,2]>-.028; back=V[F].mean(1)[:,0]<-.024; lab=np.where(back,K.MIRR,np.where(up,K.PAINT,K.TRIM)); A.add(V+[x0,y0+.055,z],F,lab,None,True); A.add(*tube([(x0+.02,p['beltw']+.0,top+.02),(x0+.01,y0-.02,z-.045)],.020),K.TRIM,None,True)
    # handles, plate, antenna, wipers, rails
    for q,xh in zip(p['doors'],(.07,-.93 if kind!='sedan' else -.98)):
        zh=top-.135; y,n=surf_y(b,xh,zh); A.add(*superell((xh,y+.022,zh),(.105,.011,.013),(.6,.6),(12,24)),K.PAINT if kind!='suv' else K.CHROME,None,True)
        for s in(-.085,.085): A.add(*superell((xh+s,y+.008,zh),(.012,.018,.010),(.7,.7),(8,12)),K.TRIM,None,True)
    for s,zp in((1,D['plate'][0]),(-1,D['plate'][1])): xs=surf_x(b,0,zp,s); A.add(*superell((xs+s*.012,0,zp),(.008,.25,.056),(.15,.15),(10,24)),K.PLATE); A.add(*superell((xs+s*.006,0,zp),(.010,.262,.066),(.15,.15),(10,24)),K.PLAST)
    def ztop(x,y): q=(np.abs(b.V[:,0]-x)<.03)&(np.abs(b.V[:,1]-abs(y))<.03)&(b.N[:,2]>.2); return b.V[q,2].max() if q.any() else 1.
    xa=-1.35 if kind!='sedan' else -.95; za=ztop(xa,0); A.add(*tube([(xa+.08,0,za-.004),(xa+.02,0,za+.022),(xa-.045,0,za+.052),(xa-.075,0,za+.050)],[.020,.022,.012,.004]),K.TRIM)
    for y1,y2 in((.60,-.02),(-.02,-.60)):
        L=[]; 
        for t in np.linspace(0,1,12): y=y1+(y2-y1)*t; xw=p['dlo'][0][0]+.0-.02+.05*(1-abs(y)); L.append((xw,y,ztop(xw,y)+.012))
        A.add(*tube(L,.007),K.PLAST)
    if kind=='suv': A.add(*tube([(x,.605-.02*abs(x+.5),ztop(x,.58)+(.028 if -1.55<x<.12 else -.01)) for x in np.r_[.20,.12,np.linspace(.05,-1.5,12),-1.56,-1.64]],.013),K.CHROME,None,True)
    return A.mesh(kind,M)
