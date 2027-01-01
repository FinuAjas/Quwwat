"""what goes into each shot beyond the common world"""
import numpy as np, math
from bl import *; import decor as X, world as Wd
C=np.array([-32.051,-10.654]); polar=lambda a,r:C+r*np.array([math.cos(math.radians(a)),math.sin(math.radians(a))])
def seated(w,names,L):
    """L: list of (angle, front edge radius, seat height)"""
    rng=np.random.default_rng(21); V={}; c=col('people'); last=None; deck=[]
    for a,r,z in L:
        if len(deck)<4: q=[(n,j+(len(V)>len(names)*3)*100) for n in names if n!='s_boy' for j in range(7)]+[('s_boy',j) for j in range(2)]; rng.shuffle(q); deck+=[(str(n),int(j)) for n,j in q]
        i=next((i for i,d in enumerate(deck) if d[0]!=last),0); k=deck.pop(i); n=k[0]; last=n
        if k not in V: me=w.base(n); V[k]=me if k[1]==0 else X.dress(me,rng)
        q=w.sit[n]; p=polar(a,r); f=math.radians(a+180+rng.normal(0,5)); s=rng.uniform(.96,1.04); M=w.mat(np.array([p[0],p[1],z-q[1]*s]),f+math.pi/2,s); M[:3,3]+=M[:3,:3]@np.array([0,q[0],0]); obj(V[k],n,M,c)
    w.log('guests',len(L),'variants',len(V))
def base(w,n):
    """cast mesh; for seated people also (offset that brings the back of the knee to the seat edge, seat height)"""
    import glob
    if n not in w.P_:
        for f in sorted(glob.glob(Wd.HERE+'/cast_*.blend')):
            with bpy.data.libraries.load(f,link=False) as (a,b): b.meshes=[m for m in a.meshes if m==n]
            if b.meshes: w.P_[n]=Wd.tidy(b.meshes[0]); break
        if n.startswith('s_'):
            v=np.empty(len(w.P_[n].vertices)*3,'f4'); w.P_[n].vertices.foreach_get('co',v); v=v.reshape(-1,3); y0=v[:,1].min(); hipz=v[v[:,1]>v[:,1].max()-.30]; q=v[(v[:,2]<.62)&(v[:,2]>.30)]; back=v[v[:,2]>.8][:,1].mean(); s=v[(v[:,1]>back-.12)&(v[:,1]<back+.12)][:,2].min(); w.sit[n]=(-(back-.24),float(s)); print(n,'seat z',round(float(s),3),'torso y',round(float(back),3),'front y',round(float(y0),3),len(w.P_[n].polygons))
    return w.P_[n]
Wd.World.base=base
def wedding(w,full=True):
    rng=np.random.default_rng(4); cc=col('decor'); A=np.array([-34.70,-12.97]); B=np.array([-29.75,-8.02]); d=(B-A)/np.linalg.norm(B-A); n=np.array([-d[1],d[0]]); L=np.linalg.norm(B-A); Z0=5.05; w.sit=getattr(w,'sit',{})
    # curtain of flowers behind the couple
    M=[X.marigold('mgO',[(0,(.80,.17,.006)),(.75,(.72,.12,.004))],seed=1),X.marigold('mgY',[(0,(.80,.42,.010)),(.7,(.82,.50,.03))],seed=2),X.marigold('mgW',[(0,(.80,.76,.66)),(.8,(.76,.60,.50))],seed=3)]; Q=[[],[],[]]
    def put(k,p,s=1.): m=np.array(Matrix.Rotation(rng.uniform(0,6.28),4,'Z')@Matrix.Rotation(rng.uniform(-.5,.5),4,'X')); m[:3,:3]*=s*rng.uniform(.85,1.12); m[:3,3]=p; Q[k].append(m)
    for i,s in enumerate(np.arange(.24,L-.2,.105)):
        u=s/L; ln=3.02 if .27<u<.73 else 1.7+.9*abs(math.sin(i*.55)); k=[0,1,0,2][i%4]; o=n*.10; sw=rng.normal(0,.01)
        for t in np.arange(0,ln,.050): put(k if t<ln-.16 else 1,(A[0]+d[0]*(s+sw*t)+o[0],A[1]+d[1]*(s+sw*t)+o[1],8.36-t))
    for k in range(4):
        a,b=k*L/4+.02,(k+1)*L/4-.02
        for t in np.linspace(0,1,46):
            for j in range(3): s=a+(b-a)*t; p=A+d*s+n*(.20+.03*math.cos(j*2.1)); put([0,1,2][(j+int(t*9))%3],(p[0],p[1],8.52-.50*4*t*(1-t)+.035*math.sin(j*2.1+t*30)),1.25)
    for x in(0,L/4,L/2,3*L/4,L):
        p=A+d*x+n*.17
        for j in range(75 if full else 30): v=rng.normal(0,1,3); v/=np.linalg.norm(v); put(rng.integers(3),(p[0]+v[0]*.17,p[1]+v[1]*.17,8.46+v[2]*.15),1.7)
    for m,q in zip(M,Q): instances('mg',m,np.array(q),cc)
    # swagged cloth over the beam and down the end posts; the live scene has garlands of flowers there instead (tools/live3d/details_stage.py)
    if full:
        ivory=X.silk('ivory',(.80,.70,.56)); rose=X.silk('rose',(.62,.17,.16))
        for k in range(4):
            u=np.linspace(0,1,70); v=np.linspace(0,1,40); U,V_=np.meshgrid(u,v); s=k*L/4+U*L/4; sag=(.10+.62*V_)*4*U*(1-U); z=8.55-sag-.10*V_; off=.26+.05*np.sin(V_*38+3*np.sin(U*3+k))*(.3+.7*np.sin(np.pi*U))+.06*np.sin(np.pi*U); P=np.stack([A[0]+d[0]*s+n[0]*off,A[1]+d[1]*s+n[1]*off,z],-1); X_=X.grid(P); mesh('swag',*X_,ivory if k%2==0 else rose,cc)
        for x,sg in((-.06,1),(L+.06,-1)):
            a=np.linspace(0,2*np.pi,90); v=np.linspace(0,1,60); U,V_=np.meshgrid(a,v); r=.15+.055*np.sin(U*11+2*np.sin(V_*5))-.06*np.exp(-((V_-.45)/.07)**2)+.10*V_**2; P=np.stack([A[0]+d[0]*x+r*np.cos(U),A[1]+d[1]*x+r*np.sin(U),8.5-3.44*V_],-1); mesh('col',*X.grid(P),ivory,cc)
    # stone under the small gaps at the foot of the aisles
    a=np.radians(np.linspace(40,230,120)); R=np.array([3.2,4.4]); P=np.stack([np.stack([C[0]+r*np.cos(a),C[1]+r*np.sin(a),np.full(120,5.046)],-1) for r in R]); V,F=X.grid(P); mesh('fill',V,F,w.M['Amphi_Stage'],cc,uv=V[:,:2].copy())
    # carpet, petals, lamps
    e=-n; P0=C+n*.35; wd=.75; q=np.array([P0-d*wd,P0+d*wd,P0+d*wd+n*3.6,P0-d*wd+n*3.6]); g=G('rug'); u=g.sep(g.uv()); ed=g.ma('MINIMUM',g.ma('MINIMUM',u[0],g.sub(1.5,u[0])),g.ma('MINIMUM',u[1],g.sub(3.6,u[1]))); pat=g.smooth(g.ma('SINE',g.mul(g.add(u[0],u[1]),40)),.2,.5); m=g.done(g.pb(g.mix(g.mul(g.smooth(ed,.13,.12),g.smooth(ed,.05,.06)),(.27,.012,.016),g.mix(pat,(.50,.28,.06),(.20,.01,.012))),.9,g.bump(g.noise(g.uv(),400,2),.5,.002),Sheen_Weight=.4)); V=[(*p,z) for z in(Z0+.012,Z0) for p in q]; mesh('rug',V,np.array([(0,1,2,3),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]),m,cc,uv=np.array([(0,0),(1.5,0),(1.5,3.6),(0,3.6)]*2,float),smooth=False)
    g=G('petal'); c=g.ramp(g.rnd(),[(0,(.52,.015,.03)),(.4,(.72,.16,.22)),(.65,(.78,.35,.02)),(.85,(.78,.70,.62))],'CONSTANT'); m=g.done(g.mixs(.3,g.pb(c,.5),g.bsdf('Translucent',Color=c))); pet=mesh_data('petal',np.array([(-.5,0,0),(-.35,.5,.12),(0,.75,.18),(.35,.5,.12),(.5,0,0),(0,-.45,.05)])*.030,[np.array([(0,1,2),(0,2,5),(2,3,4),(2,4,5)])],mats=[m]); Ms=[]
    for _ in range(1500 if full else 200):
        r=abs(rng.normal(0,1.25))+.1; a=math.radians(rng.uniform(48,222)); p=C+n*.9+r*np.array([math.cos(a),math.sin(a)]); 
        if np.hypot(*(p-C))>3.9 or (p-C)@n<.25: continue
        M_=np.array(Matrix.Rotation(rng.uniform(0,6.28),4,'Z')@Matrix.Rotation(rng.normal(0,.25),4,'X')); M_[:3,:3]*=rng.uniform(.7,1.3); M_[:3,3]=(*p,Z0+.016); Ms.append(M_)
    instances('petal',pet,np.array(Ms),cc); lm=X.lamp(); pt=X.pot((.66,.62,.55),.24,.42)
    for x,y in((L*.23,.75),(L*.77,.75),(L*.08,1.0),(L*.92,1.0)): p=A+d*x+n*y; obj(lm,'lamp',w.mat(np.array([*p,Z0]),0,1.05),cc)
    for x in(-.02,1.02): 
        p=A+d*L*x+n*.55; obj(pt,'pot',w.mat(np.array([*p,Z0]),0,1),cc); obj(w.F['bougA'],'bq',w.mat(np.array([*p,Z0+.36]),x*3,.42),cc)
    # warm string lights to slim poles behind the last row
    pole=cached_pole(); 
    for a in(62,98,135,172,208): p=polar(a,10.18); obj(pole,'pole',w.mat(np.array([*p,8.3]),0,1),cc)
    for i,a in enumerate((62,98,135,172,208)): p=polar(a,10.18); s=A+d*L*(1-(i+.5)/5); X.bulbs(w,(*s,8.62),(*p,11.0),.75)
    for a,b in zip((62,98,135,172),(98,135,172,208)): X.bulbs(w,(*polar(a,10.18),11.0),(*polar(b,10.18),11.0),.55)
    # the couple, family, photographer
    fa=math.degrees(math.atan2(n[1],n[0])); p=lambda a,b:tuple(C+d*a+n*b); w.person('groom',p(-.33,1.05),fa-32,Z0); w.person('bride',p(.33,1.05),fa-44,Z0)
    if full:
        w.person('f_saree1',p(1.62,.95),fa-28,Z0); w.person('m_suit',p(-1.55,1.0),fa-30,Z0); w.person('m_old',p(-2.35,1.15),fa-38,Z0); w.person('girl',p(1.02,1.45),fa-34,Z0); w.person('m_photo',p(1.72,3.05),p(0,1.05),Z0)
    # guests on the stone steps, aisle left free
    L_=[]; r2=np.random.default_rng(6)
    for r,z,a0,a1,dn in((5.14,5.8,66,206,.94),(6.14,6.3,60,210,.62),(7.14,6.8,58,212,.86),(8.14,7.3,56,214,.45)):
        a=a0
        while a<a1:
            if abs(a-135)>7.5*5.6/r and r2.random()<dn and abs(a-90)>3 and abs(a-180)>3: L_.append((a,r,z))
            a+=math.degrees(r2.uniform(.60,.74)/r)
    seated(w,['s_m1','s_m2','s_m3','s_boy','s_f1','s_f2','s_f3','s_f4'],[q for q in L_ if w.keep(polar(q[0],q[1]))])
def keep(w,p): return np.hypot(p[0]-w.cam[0],p[1]-w.cam[1])>w.shot.get('seatclear',1.5)
Wd.World.keep=keep
def cached_pole(): V,F=X.lathe([(.0,0),(.05,0),(.05,.02),(.024,.03),(.020,2.72),(.028,2.73),(0,2.76)],16); return X.cached('pole',lambda:mesh_data('pole',V,F,mats=[plain('pole',(.02,.02,.022),.4,metal=.6)]))
def poolside(w,near=True):
    P=[('f_kurta',(-33.0,45.30),(-41.,39.5)),('m_tee',(-45.6,42.7),(-40.,38.)),('f_abaya_walk',(-29.9,37.0),(-26.,43.)),('m_shirt',(-30.6,36.35),(-26.,43.)),('girl',(-28.55,38.2),(-24.,45.)),('f_saree2',(-39.2,31.75),(-37.5,32.8)),('f_kurta_h',(-37.7,32.55),(-39.6,31.8)),('m_old',(-43.7,29.9),(-40,34)),('f_abaya2',(-44.9,43.4),(-40,38)),('boy',(-46.55,42.2),(-41,40.5)),('m_mundu',(-53.6,30.6),(-45,35)),('f_saree1',(-53.2,31.6),(-45,36))]
    for n,p,t in P:
        if w.keep(p): w.person(n,p,t,7.8)
    if near:
        # bulbs along the pergola front, planters between the posts
        a,b=np.array([-48.9,27.0]),np.array([-33.8,34.95])
        for t in np.linspace(0,1,7)[:-1]: X.bulbs(w,(*(a+(b-a)*t),10.05),(*(a+(b-a)*(t+1/6)),10.05),.30,.30,e=30)
        pt=X.pot(); 
        for x,y,k in((-27.6,39.24,1.),(-31.9,34.55,1.05),(-26.6,41.0,.9),(-24.2,45.0,1.),(-55.2,28.5,1.1)): obj(pt,'pot',w.mat(np.array([x,y,7.65]),0,k),col('decor')); obj(w.F['arecaA'],'ar',w.mat(np.array([x,y,7.65+.42*k]),x*2,.42*k),col('decor'))
def driveway(w):
    for n,p,t in(('f_kurta',(-24.6,7.55),(-15,9.)),('m_stripe',(-25.5,8.0),(-16,9.2)),('f_abaya_walk',(-18.7,8.15),(-26,6.)),('boy',(-18.2,7.45),(-26,5.6)),('m_mundu',(-22.8,7.1),(-24.6,7.9)),('f_saree1',(-26.6,7.0),(-24.6,7.5)),('m_suit',(-21.6,8.35),(-10,8.)),('f_kurta_h',(-29.4,6.5),(-20,8.)),('m_shirt',(-12.6,6.75),(-6,5.9))):
        if w.keep(p): w.person(n,p,t,7.4)
def playing(w):
    r=np.random.default_rng(3)
    for n,p,t in(('girl',(-72.6,33.5),(-75,31)),('boy',(-74.2,34.2),(-71,30)),('girl',(-79.6,28.6),(-76,31)),('boy',(-70.6,28.0),(-75,31)),('f_abaya2',(-70.2,36.0),(-75,31)),('f_kurta',(-80.4,34.6),(-75,31)),('m_tee',(-71.0,37.2),(-75,31))): w.person(n,p,t,8.)
def hidepalm(w,px,half,W=1920,H=1080):
    """take out palms whose tips would peek over the roof at this pixel (near ones lean, so look wider there)"""
    f=(w.tgt-w.cam)/np.linalg.norm(w.tgt-w.cam); r=np.cross(f,[0,0,1]); r/=np.linalg.norm(r); d=f+r*(px[0]/W-.5)*36/w.shot['lens']; a=math.atan2(d[1],d[0])
    for o in bpy.data.collections['trees'].objects:
        q=o.matrix_world.translation; v=np.array([q.x-w.cam[0],q.y-w.cam[1]])
        if o.name.lower().startswith(('coco','areca')) and np.hypot(*v)>12 and abs((math.atan2(v[1],v[0])-a+math.pi)%(2*math.pi)-math.pi)<math.radians(half if np.hypot(*v)>110 else 9): o.hide_render=True; print('hidden palm',o.name,np.round(v+w.cam[:2],1))
def island(w):
    # planting on the tip of the traffic island
    for i,(x,y,h,k) in enumerate(((-17.75,3.72,.42,'bedA'),(-18.3,3.35,.55,'bedB'),(-18.75,3.75,.45,'bedA'),(-18.9,2.75,.62,'fernA'),(-19.35,3.3,.85,'shrubB'),(-19.7,2.35,.60,'bedB'),(-20.0,3.15,.70,'bedA'),(-20.35,2.0,.75,'fernB'),(-20.8,2.75,1.0,'shrubA'),(-20.9,1.55,.62,'bedA'),(-21.4,2.2,1.25,'bougA'),(-21.6,1.1,.80,'bedB'),(-22.2,1.75,1.1,'shrubB'),(-19.2,2.1,.42,'bedA'),(-20.15,1.35,.45,'bedB'),(-17.45,4.02,.30,'bedB'))): w.plant(k,x,y,h,i*1.7)
def opensun(w,half,far,keep):
    """trees between the scene and the low sun stop casting shadows, except a few that leave dapples"""
    r=np.random.default_rng(2); sb=math.atan2(w.sun[1],w.sun[0]); c=w.tgt if w.shot['name']!='hill' else w.cam
    for o in bpy.data.collections['trees'].objects:
        q=o.matrix_world.translation; d=np.array([q.x-c[0],q.y-c[1]]); a=(math.atan2(d[1],d[0])-sb+math.pi)%(2*math.pi)-math.pi
        if abs(a)<half and np.hypot(*d)<far and r.random()>keep: o.visible_shadow=False
def rel(w,D,X_,Z): f=(w.tgt-w.cam)*[1,1,0]; f/=np.linalg.norm(f); r=np.array([f[1],-f[0],0]); return w.cam+f*D+r*X_+np.array([0,0,Z])
def flock(w):
    """(pose, distance, right, up, heading relative to the view (0 = away, -90 = to the right), bank, pitch, size)"""
    f=w.tgt-w.cam; h0=math.degrees(math.atan2(f[1],f[0])); E=['egret_glide','egret_down','egret_up','egret_mid']
    L=dict(pool=[(0,12,.6,4.3,-62,8,4,1.),(1,13.2,1.7,5.0,-60,-6,3,1.),(2,14.6,3.0,5.1,-64,4,2,1.),(3,14.2,4.4,4.5,-60,0,3,1.),(1,17,3.6,6.8,-62,5,3,1.)],drive=[(0,17,-7.6,6.4,-40,6,3,1.),(2,18.5,-6.4,7.4,-42,-4,3,1.),(1,20,-4.9,7.9,-40,5,2,1.),(3,19,-8.9,7.6,-42,2,2,1.)],wed=[(2,19,-6.2,5.0,40,-6,4,1.),(0,20.5,-4.9,5.9,42,4,3,1.),(1,22,-3.4,6.2,40,3,3,1.),(3,23,-6.0,7.4,42,-3,3,1.)],hill=[(0,8.6,-2.9,.95,-100,10,3,1.),(1,10.2,-1.5,1.75,-98,-8,3,1.),(2,11.4,.1,1.35,-102,6,2,1.),(3,12.8,1.7,2.25,-100,0,2,1.),(1,15.2,3.6,1.95,-98,4,2,1.)],home=[(0,60,-15,-33,-70,6,2,1.15),(1,63,-12.4,-34.6,-68,-6,2,1.15),(2,66,-9.8,-36.8,-72,4,2,1.15),(3,64,-13.6,-37.5,-70,0,2,1.15),(1,69,-7.4,-37.6,-69,5,2,1.15),(0,72,-4.6,-40,-70,-5,2,1.15),(2,68,-17,-36.5,-71,2,2,1.15)]).get(w.shot['name'],[])
    w.birds([(E[k],rel(w,D,x,z),h0+h,b,p,s) for k,D,x,z,h,b,p,s in L])
    if w.shot['name']=='hill': w.birds([('kite_glide',rel(w,6.8,2.55,1.12),h0+118,-22,3,1.05),('kite_mid',rel(w,19,-6.5,6.5),h0+40,-18,0,1.)])
HERO=(.0,.185,.240)
def build(w):
    n=w.shot['name']; w.sit={}; w.arch(); w.ground(); w.plants(); w.nature(); w.light(); w.K=None
    skip=[]; 
    if n=='drive': skip=[(3.2,6.3,2.5),(-.1,4.8,2.5)]
    w.cars(skip); w.rocks(w.shot.get('rocks',()))
    w.K['concept']=Wd.lib(Wd.HERE+'/car_concept.blend')['concept']
    if n=='drive': w.car('concept',(-12.4,9.9,7.165),(.978,.195,.010),HERO); w.car('SUV',(-33.5,2.8,6.73),(.985,.16,.0),'White'); w.car('Sedan',(-29.0,7.2,6.72),(-.98,-.17,0),'Red') if 0 else None; driveway(w); w.cover((-14,2),30,lawn=7,wildlawn=.6,litter=.7); wedding(w,False); island(w); hidepalm(w,(600,345),2.2)
    if n=='pool': poolside(w); opensun(w,.45,900,.10); w.cover((-37,36),30,lawn=7,wildlawn=.5,litter=.4)
    if n=='wed': wedding(w); opensun(w,.5,900,.12); w.cover((-34,-16),30,lawn=6,wildlawn=.6,litter=.5)
    if n=='hill':
        poolside(w,False); opensun(w,.6,900,.07)
        for i,x,y,yaw,k in((1,-27.9,75.4,.5,1.15),(0,-21.0,75.9,2.2,1.05),(3,-24.0,76.3,1.,.50),(5,-30.8,76.0,2.6,.8),(2,-19.1,77.4,.3,.75),(4,-25.6,74.3,4.,.62),(5,-22.9,77.3,.4,.24),(3,-26.4,77.0,3.,.27)): z=w.hit(x,y)[0]; obj(w.N[f'rock{i}'],'rockh',w.mat(np.array([x,y,z-.24*k]),yaw,k),col('rocks'))
        w.cover((w.cam[0],w.cam[1]-3),13,lawn=11,wild=2.6,fern=.55,wildlawn=2.4,litter=.6,R2=15)
    if n=='play': playing(w); w.cover((-72,26),22,lawn=7,wildlawn=.5,litter=.3)
    if n=='home': w.car('concept',(-24.5,4.6,6.82),(.978,.195,.010),HERO); poolside(w,False); driveway(w); playing(w); wedding(w,False)
    flock(w); w.birds(w.shot.get('birds',()))
