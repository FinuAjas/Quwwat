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
def hips(n,ride=False):
    """where the seat touches: (y, z) in the body's own frame"""
    v=verts(base(n)); top=v[:,2].max(); y=v[v[:,2]>top*.62][:,1].mean(); w=.05 if ride else .16; q=v[(np.abs(v[:,1]-y)<.10)&(np.abs(v[:,0])<w)&(v[:,2]<top*.62)]; return y,float(np.percentile(q[:,2],1))
def place(n,p,yaw,zone,hip=None,pitch=0.,k=1.,outfit=None,**extra):
    me=outfit or base(n); T=Matrix.Translation(tuple(float(q) for q in p))@Matrix.Rotation(yaw,4,'Z')@Matrix.Rotation(pitch,4,'X')@Matrix.Scale(k,4)
    if hip: T=T@Matrix.Translation((0,-hip[0],-hip[1]))
    o=bpy.data.objects.new(n,me); o.matrix_world=T; C.objects.link(o); o['zone']=zone
    for a,b in extra.items(): o[a]=b
    return o
rel=lambda x,y,z:AT+[x,y,z]; look=lambda p,t:math.atan2(t[0]-p[0],-(t[1]-p[1]))
# ---- who is already there
for o in C.objects: 
    q=o.matrix_world.translation; o['zone']='play' if np.hypot(q.x-AT[0],q.y-AT[1])<12 else 'wedding' if np.hypot(q.x+32.05,q.y+10.65)<11.5 else 'pool' if q.y>25 else 'drive'
# ---- playground
G=.2; v=verts(base('k_slide')); t=.506; yaw=0.; y0=-1.0; lift=max(( -(-v[:,1]*-1+0)*0+0))if False else None
sl=lambda y:1.25+(y+.58)*t   # height of the slide's surface along it (relative to the play area)
bd=v[np.abs(v[:,0])<.19]; z=float((sl(y0+bd[:,1])-bd[:,2]).max()); place('k_slide',rel(-2.2,y0,z),0.,'play')
place('k_cheer_b',rel(-2.15,1.05,1.75),.5,'play'); place('boy',rel(-2.2,2.95,G),0.,'play',outfit=X.dress(base('boy'),R)); place('k_cheer_g',rel(-3.35,-2.9,G),math.pi/2,'play')
for i,(n,x) in enumerate((('k_swing_g',1.70),('k_swing_b',3.30))): place(n,rel(x,-2.08,.752),0.,f'swing{i}',hip=hips(n))
place('w_push',rel(1.42,-.62,G),.22,'play'); c=np.array([1.9,2.9])
for n,p in(('k_ride_g',(.62,2.28,.61)),('k_ride_b',(3.18,3.52,1.01))): place(n,rel(*p),look(p,c),'play',hip=hips(n,True))
place('k_ride_b',rel(-4.28,-1.6,1.01),.5,'play',hip=hips('k_ride_b',True),outfit=X.dress(base('k_ride_b'),R)); place('k_ride_g',rel(3.88,.40,1.01),.5,'play',hip=hips('k_ride_g',True),outfit=X.dress(base('k_ride_g'),R)); place('m_shirt',rel(-5.15,-2.2,G),.5+math.pi/2,'play',outfit=X.dress(base('m_shirt'),R))
for n,a in(('k_sit_g',.9),('k_sit_b',3.9)): p=(-1.2+math.cos(a)*.93,-3.5-math.sin(a)*.93,.535); place(n,rel(*p),math.atan2(math.cos(a),math.sin(a)),'riders',hip=hips(n))
a=2.4; place('k_run_b',rel(-1.2+math.cos(a)*1.85,-3.5-math.sin(a)*1.85,G),math.atan2(-math.sin(a),math.cos(a)),'play'); place('k_run_g',rel(-.55,-.45,G),2.2,'play'); place('k_run_b',rel(.55,.85,G),2.3,'play',outfit=X.dress(base('k_run_b'),R)); place('w_hold',rel(2.3,-4.75,G),-2.3,'play'); place('k_reach',rel(1.93,-4.42,G),-2.3+.3,'play'); place('m_photo',rel(-.6,-5.3,G),math.pi*.92,'play')
# ---- families on the benches
import site_io; bn=site_io.to_z(w_o['M']) if (w_o:=next((o for o in site_io.load() if o['name']=='Benches'),None)) else []
who=[('s_f4',-.40),('s_m1',.36)],[('s_f2',.25)],[('s_m2',-.3)],[('s_f1',-.36),('s_boy',.30)],[('s_m3',.1)],[('s_f3',-.35),('s_f4',.33)],[('s_m1',-.36),('s_f2',.36)],[('s_f3',.3)],[('s_m2',-.33),('s_m3',.36)],[('s_f1',.25)]
for M,L in zip(bn,who):
    x,f=M[:3,0]/np.linalg.norm(M[:3,0]),np.cross(M[:3,0],[0,0,1]); f/=np.linalg.norm(f); q=M[:3,3]; zone='play' if np.hypot(*(q[:2]-AT[:2]))<12 else 'wedding' if np.hypot(q[0]+32.05,q[1]+10.65)<11.5 else 'prayer'
    for n,off in L: place(n,q+x*off-f*.02+[0,0,.485],math.atan2(f[0],-f[1]),zone,hip=hips(n),outfit=X.dress(base(n),R))
# ---- family and photographer at the stage (as in the wedding picture)
A=np.array([-34.70,-12.97]); B=np.array([-29.75,-8.02]); d=(B-A)/np.linalg.norm(B-A); n_=np.array([-d[1],d[0]]); CC=stage.C; Z0=5.05; pt=lambda a,b:CC+d*a+n_*b; fa=math.atan2(n_[1],n_[0]); face=lambda a:math.atan2(math.cos(a),-math.sin(a))
for n,a,b,t in(('f_saree1',1.62,.95,-28),('m_suit',-1.55,1.0,-30),('m_old',-2.35,1.15,-38),('girl',1.02,1.45,-34)): place(n,(*pt(a,b),Z0),face(fa+math.radians(t)),'wedding')
p=pt(1.72,3.05); place('m_photo',(*p,Z0),look(p,pt(0,1.05)),'wedding')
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
for x,y,k in((-27.15,38.7,1.),(-31.9,34.55,1.05),(-26.2,40.6,.9),(-24.2,45.0,1.),(-55.2,28.5,1.1)): obj(pt,'potP',Matrix.Translation((x,y,7.65))@Matrix.Scale(k,4),DC); obj(ar,'arP',Matrix.Translation((x,y,7.65+.42*k))@Matrix.Rotation(x*2,4,'Z')@Matrix.Scale(.42*k,4),DC)
# ---- a ball for the children
V,F=X.lathe([(.0001,-.13)]+[(.13*math.cos(a),.13*math.sin(a)) for a in np.linspace(-1.45,1.45,15)]+[(.0001,.13)],24); m=plain('ball',(.60,.06,.02),.4); o=obj(mesh_data('ball',V,F,mats=[m]),'ball',Matrix.Translation(tuple(rel(.6,-.35,G+.13))),DC)
for o in C.objects: LIST.append(dict(mesh=o.data.name,body=o.data.name.split('.')[0],zone=o['zone'],clap=o.get('clap'),M=[list(r) for r in o.matrix_world]))
json.dump(LIST,open(D+'raw/people_list.json','w')); from collections import Counter; print('people',len(LIST),Counter(q['zone'] for q in LIST),'clapping',sum(q['clap'] is not None for q in LIST),'different',len({q['mesh'] for q in LIST}),flush=True)
bpy.ops.wm.save_as_mainfile(filepath=D+'world2.blend',compress=False); print('saved',os.path.getsize(D+'world2.blend')//2**20,'MB')
