"""The mockup scene plus everybody the live scene needs: children playing, families on the benches, clapping guests. world.blend -> world2.blend and raw/people_list.json"""
from live_paths import *
from bake_world import *; import glob,json,decor as X
opened(); R=np.random.default_rng(77); C=bpy.data.collections['people']; DC=bpy.data.collections['decor']; P_={}; LIST=[]; AT=np.array([-75.,31.8,7.5])
def base(n):
    if n not in P_:
        me=bpy.data.meshes.get(n)
        if me is None:
            for f in sorted(glob.glob(world.HERE+'/cast_*.blend')):
                with bpy.data.libraries.load(f,link=False) as (a,b): b.meshes=[m for m in a.meshes if m==n]
                if b.meshes: me=world.tidy(b.meshes[0]); break
        P_[n]=me
    return P_[n]
def verts(me): v=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',v); return v.reshape(-1,3)
# bodies that sit upright, straight over their origin: height of the seat (the cloth of a long skirt sags below it) and how far behind the
# edge of a step they sit, so that calves and skirt hang in front of the stone; metres, measured on the finished bodies
SIT=dict(m1=(.47,.305),m2=(.475,.31),m3=(.45,.305),f1=(.385,.258),f2=(.385,.268),f3=(.385,.258),f4=(.39,.278),boy=(.31,.185))
def hips(n,ride=False):
    """where the seat touches: (y, z) in the body's own frame"""
    if n[:2] in('s_','c_'): return 0.,SIT[n[2:].rstrip('AB')][0]
    v=verts(base(n)); top=v[:,2].max(); y=v[v[:,2]>top*.62][:,1].mean(); w=.05 if ride else .16; q=v[(np.abs(v[:,1]-y)<.10)&(np.abs(v[:,0])<w)&(v[:,2]<top*.62)]; return y,float(np.percentile(q[:,2],1))
def place(n,p,yaw,zone,hip=None,pitch=0.,k=1.,outfit=None,**extra):
    me=outfit or base(n); T=Matrix.Translation(tuple(float(q) for q in p))@Matrix.Rotation(yaw,4,'Z')@Matrix.Rotation(pitch,4,'X')@Matrix.Scale(k,4)
    if hip: T=T@Matrix.Translation((0,-hip[0],-hip[1]))
    o=bpy.data.objects.new(n,me); o.matrix_world=T; C.objects.link(o); o['zone']=zone
    for a,b in extra.items(): o[a]=b
    return o
rel=lambda x,y,z:AT+[x,y,z]; look=lambda p,t:math.atan2(t[0]-p[0],-(t[1]-p[1]))
# ---- who is already there; world.blend may be older than the bodies in cast_*.blend
def renew():
    """exchanges every body that has been made anew since; everybody keeps the colours of their clothes"""
    have={}; [have.setdefault(o.data.name.split('.')[0],set()).add(o.data.name) for o in C.objects]; new=[]
    for f in sorted(glob.glob(world.HERE+'/cast_*.blend')):
        with bpy.data.libraries.load(f,link=False) as (a,b): names=[m for m in a.meshes if m in have]; b.meshes=names[:]
        for name,me in zip(names,b.meshes):
            me=world.tidy(me); v,w=verts(me),verts(bpy.data.meshes[name])
            if len(v)==len(w) and np.abs(v-w).max()<1e-3: bpy.data.meshes.remove(me); continue
            for q in sorted(have[name],key=lambda q:(q!=name,q)):     # the body itself first, then its copies in other colours
                old=bpy.data.meshes.get(q); c=me if q==name else me.copy(); ms={}; [ms.setdefault(m.name.split('.')[0],[]).append(m) for m in old.materials]
                for i,m in enumerate(c.materials): k=ms.get(m.name.split('.')[0]); c.materials[i]=k.pop(0) if k else m
                old.user_remap(c); bpy.data.meshes.remove(old); c.name=q
            new.append(name)
    print('new bodies',new,flush=True)
renew()
for o in C.objects: 
    q=o.matrix_world.translation; o['zone']='play' if np.hypot(q.x-AT[0],q.y-AT[1])<12 else 'wedding' if np.hypot(q.x+32.05,q.y+10.65)<11.5 else 'pool' if q.y>25 else 'drive'
# ---- playground: everybody on or beside the equipment of details_play.py (x east, y north of the middle; looking direction in degrees from east)
import details, details_play as DP, details_stage as DS; from time import time as now_; t0_=now_()
G=DP.G; deg=lambda a:math.radians(a+90); tx,ty=DP.T
for o,(x,y),t in zip([o for o in C.objects if o['zone']=='play'],((3.25,.62),(.20,4.35),(-4.30,-3.70),(4.10,-1.95),(4.80,4.20),(-5.40,2.80),(4.00,5.40)),((1.0,1.0),(.2,8.),DP.ROUND,(4.1,-3.6),(0,0),(0,0),(0,0))):   # those the mockup already had: one stands on a toadstool, one hops, two watch
    top=G+(.455 if (x,y)==(3.25,.62) else 0); o.matrix_world=Matrix.Translation(tuple(rel(x,y,top)))@Matrix.Rotation(look((x,y),t),4,'Z')
v=verts(base('k_slide')); tip=math.radians(36-26.8); c_,s_=math.cos(tip),math.sin(tip); Y,Z=v[:,1]*c_-v[:,2]*s_,v[:,1]*s_+v[:,2]*c_; bd=np.abs(v[:,0])<.19; hy=hips('k_slide')[0]*c_-hips('k_slide')[1]*s_; y0=.72-hy
bed=lambda y:np.where(y>ty-.87,1.765,np.where(y<ty-.87-(1.765-.46)/math.tan(math.radians(36)),.46,1.765-(ty-.87-y)*math.tan(math.radians(36))))   # height of the orange slide along its length
place('k_slide',rel(tx,y0,float((bed(y0+Y[bd])-Z[bd]).max())+.004),0.,'play',pitch=tip)
place('k_cheer_b',rel(tx+.08,ty-.10,1.75),.5,'play'); place('boy',rel(tx+.05,5.02,G),.12,'play',outfit=X.dress(base('boy'),R)); place('k_cheer_g',rel(-3.05,-1.15,G),look((-3.05,-1.15),(tx,.7)),'play')
sx,sy=DP.SWING
for i,n in enumerate(('k_swing_g','k_swing_b')): place(n,rel(sx+DP.SEATS[i],sy-.18,.752),0.,f'swing{i}',hip=hips(n))
place('w_push',rel(sx+DP.SEATS[0]-.28,sy+1.28,G),.22,'play'); c=np.array(DP.SEESAW); d=np.array(DP.SEEDIR)*1.42
for n,p in(('k_ride_g',(*(c+d),.61)),('k_ride_b',(*(c-d),1.01))): place(n,rel(*p),look(p,c),'play',hip=hips(n,True))
def riding(n,which,z,**k): x,y,a=DP.RIDERS[which]; a_=math.radians(a); place(n,rel(x-.12*math.cos(a_),y-.12*math.sin(a_),z),deg(a),'play',hip=hips(n,True),**k); return x,y,a
x,y,a=riding('k_ride_b','elephant',.88,outfit=X.dress(base('k_ride_b'),R)); riding('k_ride_g','car',.85,outfit=X.dress(base('k_ride_g'),R)); place('m_shirt',rel(x+1.06*math.cos(math.radians(a-84)),y+1.06*math.sin(math.radians(a-84)),G),deg(a+90),'play',outfit=X.dress(base('m_shirt'),R))
rx,ry=DP.ROUND
for n,a in(('k_sit_g',-22.5),('k_sit_b',157.5)): p=(rx+math.cos(math.radians(a))*.93,ry+math.sin(math.radians(a))*.93,.535); place(n,rel(*p),deg(a),'riders',hip=hips(n))
place('k_run_b',rel(rx+math.cos(math.radians(228))*1.85,ry+math.sin(math.radians(228))*1.85,G),deg(228-90),'play'); place('k_run_g',rel(-.45,.62,G),deg(12),'play'); place('k_run_b',rel(1.00,.95,G),deg(4),'play',outfit=X.dress(base('k_run_b'),R)); place('w_hold',rel(2.3,-4.75,G),-2.3,'play'); place('k_reach',rel(1.93,-4.42,G),-2.3+.3,'play'); place('m_photo',rel(.20,-5.35,G),math.pi*.92,'play')
# ---- families on the benches
import site_io; bn=site_io.to_z(w_o['M']) if (w_o:=next((o for o in site_io.load() if o['name']=='Benches'),None)) else []
who=[('s_f4',-.40),('s_m1',.36)],[('s_f2',.25)],[('s_m2',-.3)],[('s_f1',-.36),('s_boy',.30)],[('s_m3',.1)],[('s_f3',-.35),('s_f4',.33)],[('s_m1',-.36),('s_f2',.36)],[('s_f3',.3)],[('s_m2',-.33),('s_m3',.36)],[('s_f1',.25)]
for M,L in zip(bn,who):
    x,f=M[:3,0]/np.linalg.norm(M[:3,0]),np.cross(M[:3,0],[0,0,1]); f/=np.linalg.norm(f); q=M[:3,3]; zone='play' if np.hypot(*(q[:2]-AT[:2]))<12 else 'wedding' if np.hypot(q[0]+32.05,q[1]+10.65)<11.5 else 'prayer'
    for n,off in L: place(n,q+x*off-f*.02+[0,0,.485],math.atan2(f[0],-f[1]),zone,hip=hips(n),outfit=X.dress(base(n),R))
# ---- family and photographer at the stage (as in the wedding picture)
A=np.array([-34.70,-12.97]); B=np.array([-29.75,-8.02]); d=(B-A)/np.linalg.norm(B-A); n_=np.array([-d[1],d[0]]); CC=stage.C; Z0=5.05; pt=lambda a,b:CC+d*a+n_*b; fa=math.atan2(n_[1],n_[0]); face=lambda a:math.atan2(math.cos(a),-math.sin(a))
for n,a,b,t in(('f_saree1',1.74,1.62,-28),('m_suit',-1.40,1.66,-30),('m_old',-2.10,1.55,-38),('girl',1.08,1.98,-34)): place(n,(*pt(a,b),Z0+.013),face(fa+math.radians(t)),'wedding')
p=pt(-.92,2.95); place('m_photo',(*p,Z0+DS.TOP),look(p,pt(0,1.80)),'wedding')
for o in C.objects:   # the couple stands on the carpet in front of the sofa
    if o['zone']=='wedding' and o.name.split('.')[0] in('bride','groom'): o.matrix_world=Matrix.Translation((*(n_*.75),DS.TOP))@o.matrix_world
# ---- every guest on the steps sits on one of the cushions, the legs in front of the step
from scipy.optimize import linear_sum_assignment; ctr=np.array(details.PLACES['stage'][1])[:2,3]; stage_=[o for o in C.objects if o['zone']=='wedding' and 5.2<o.matrix_world.translation.z<7.1]; ring=lambda o:min(DS.TIERS-1,int(np.hypot(*(np.array(o.matrix_world.translation)[:2]-ctr))-DS.R0-.10))
for i in range(DS.TIERS):
    who_=[o for o in stage_ if ring(o)==i]; free=[a for a,k in DS.SEATS if k==i]
    if not who_: continue
    ang=np.array([(math.degrees(math.atan2(*(np.array(o.matrix_world.translation)[:2]-ctr)[::-1]))-45)%360 for o in who_]); q=np.abs(ang[:,None]-np.array(free)[None]); r_,c_=linear_sum_assignment(q); print('step',i,'guests',len(who_),'cushions',len(free),'moved by at most',(q[r_,c_].max()*math.pi/180*(DS.R0+i)).round(2),'m')
    for k,j in zip(r_,c_):   # turned round the middle of the stage, then in or out
        o=who_[k]; n=o.data.name.split('.')[0]; T=Matrix.Translation((*ctr,0))@Matrix.Rotation(math.radians(free[j]-ang[k]),4,'Z')@Matrix.Translation((*(-ctr),0))@o.matrix_world; h=hips(n); w=np.array(T@Vector((0,h[0],h[1])))[:2]-ctr; u=np.array([math.cos(math.radians(free[j]+45)),math.sin(math.radians(free[j]+45))]); T=Matrix.Translation((*(u*(DS.R0+i*DS.DEPTH+SIT[n[2:]][1]*o.matrix_world.to_scale()[0])-w),0))@T; T.translation.z+=4.8+DS.RISE*(i+1)+DS.PAD-float((T@Vector((0,h[0],h[1]))).z); o.matrix_world=T
# ---- some of the seated guests clap
seat=[o for o in C.objects if o['zone']=='wedding' and o.data.name.split('.')[0] in('s_m1','s_m2','s_f1','s_f4') and o.matrix_world.translation.z<7.4]; K={}
for o in seat:
    if R.random()>.42: continue
    b=o.data.name.split('.')[0]; n='c_'+b[2:]+'A'; h0,h1=hips(b),hips(n); j=int(R.integers(3)); 
    if (n,j) not in K: K[n,j]=base(n) if j==0 else X.dress(base(n),R)
    M=o.matrix_world@Matrix.Translation((0,h0[0]-h1[0],h0[1]-h1[1])); o.data=K[n,j]; o.name=n; o.matrix_world=M; o['clap']=float(R.uniform(0,6.28))
# ---- planters and string lights at the pool (as in the pool picture)
print('areca meshes',[(m.name,len(m.polygons)) for m in bpy.data.meshes if 'areca' in m.name.lower()])
a,b=np.array([-48.9,27.0]),np.array([-33.8,34.95])
for t in np.linspace(0,1,7)[:-1]: X.bulbs(None,(*(a+(b-a)*t),10.05),(*(a+(b-a)*(t+1/6)),10.05),.30,.30,e=30)
pt=X.pot(); pt.name='potP'; ar=next(m for m in bpy.data.meshes if m.name.split('.')[0]=='arecaA')
for x,y,k in((-27.6,39.24,1.),(-31.9,34.55,1.05),(-26.6,41.0,.9),(-24.2,45.0,1.),(-55.2,28.5,1.1)): obj(pt,'potP',Matrix.Translation((x,y,7.65))@Matrix.Scale(k,4),DC); obj(ar,'arP',Matrix.Translation((x,y,7.65+.42*k))@Matrix.Rotation(x*2,4,'Z')@Matrix.Scale(.42*k,4),DC)
# ---- a ball for the children
V,F=X.lathe([(.0001,-.13)]+[(.13*math.cos(a),.13*math.sin(a)) for a in np.linspace(-1.45,1.45,15)]+[(.0001,.13)],24); m=plain('ball',(.60,.06,.02),.4); o=obj(mesh_data('ball',V,F,mats=[m]),'ball',Matrix.Translation(tuple(rel(1.28,-3.80,G+.13))),DC)
# ---- the detailed play equipment and stage decorations in place of the plain ones
print('people placed',round(now_()-t0_),'s',flush=True); details.place(); print('details placed',round(now_()-t0_),'s',flush=True)
for o in C.objects: LIST.append(dict(mesh=o.data.name,body=o.data.name.split('.')[0],zone=o['zone'],clap=o.get('clap'),M=[list(r) for r in o.matrix_world]))
json.dump(LIST,open(D+'raw/people_list.json','w')); from collections import Counter; print('people',len(LIST),Counter(q['zone'] for q in LIST),'clapping',sum(q['clap'] is not None for q in LIST),'different',len({q['mesh'] for q in LIST}),flush=True)
bpy.ops.wm.save_as_mainfile(filepath=D+'world2.blend',compress=False); print('saved',os.path.getsize(D+'world2.blend')//2**20,'MB')
