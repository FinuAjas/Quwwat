"""Assembles the whole site as a photoreal scene for one shot."""
from bl import *; import site_io, arch, time, os, subprocess, json
from mathutils.bvhtree import BVHTree
HERE=S
def lib(path,names=None):
    with bpy.data.libraries.load(path,link=False) as (a,b): b.meshes=[m for m in a.meshes if names is None or m in names]
    return {m.name.split('.')[0]:m for m in b.meshes if m}
def grain_uv(V,F,rng,sc=1):
    """wood grain follows the longest side of every separate board"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n=len(V); e=np.r_[F[:,:2],F[:,1:]]; k,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False); ax=np.zeros((k,3)); o=np.argsort(l); sp=np.split(o,np.searchsorted(l[o],np.arange(1,k)))
    for i,s in enumerate(sp): Q=V[s]-V[s].mean(0); ax[i]=np.linalg.svd(Q,full_matrices=False)[2][0]
    fl=l[F[:,0]]; N=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N/=np.linalg.norm(N,axis=1)[:,None]+1e-12; a=ax[fl]; b=np.cross(N,a); bl=np.linalg.norm(b,axis=1); b=np.where(bl[:,None]<.3,np.cross(N,[.577,.577,.577]),b); off=rng.random((k,2))*9; P=V[F]; return (np.stack([np.einsum('fvi,fi->fv',P,a),np.einsum('fvi,fi->fv',P,b)],-1)+off[fl][:,None]).reshape(-1,2)
class World:
    def __init__(s,shot):
        s.t=time.time(); reset(); s.shot=shot; s.rng=np.random.default_rng(shot.get('seed',1)); s.O={o['name']:o for o in site_io.load()}; s.cam=np.array(shot['pos'],float); s.tgt=np.array(shot['target'],float); s.c=col('site'); s.sun=s.sunvec(); s.dir=shot['dir']; os.makedirs(s.dir,exist_ok=True)
    def log(s,*a): print(f'[{time.time()-s.t:5.1f}s]',*a,flush=True)
    def sunvec(s): e,a=map(math.radians,s.shot.get('key',s.shot['sun'])); return np.array([math.sin(a)*math.cos(e),math.cos(a)*math.cos(e),math.sin(e)])
    def arch(s):
        r=s.rng; w=s.shot.get('wet',0); gl=s.shot.get('glow',1.0); A=arch; M={}
        P=lambda z,**k:A.m_plaster(f'pl{z}',z0=z,**k)
        M['MainBuilding_Walls']=P(7.55); M['PrayerHall_Walls']=P(12.35); M['SecurityCabin_Walls']=P(-19.1); M['SouthGate_Pillars']=P(-19.8)
        trim=A.m_plaster('trim',(.76,.69,.56),.6,-99); M.update(Wall_Trim=trim); tile=A.m_tile(); stone=A.m_stone('stone',(1.0,.94,.86),val=1.05); M.update(Roof_Tile=tile,Wall_Stone=stone,Timber_Frame=A.m_wood('joinery',(1.05,.95,.85)),Glass=A.m_window(gl),Metal=A.m_metal(),Pool_Coping=A.m_stone('coping',(.50,.56,.54),.6,.45,(.10,.11,.10),.006,sat=.12,val=1.2,rough=.35),Amphi_Seat=A.m_stone('seat',(1.75,1.70,1.56),1.2,.5,(.22,.20,.16),.008,'sandstone_cracks_2k_jpg/sandstone_cracks',.28,.78,.75),Amphi_Stage=A.m_stone('stage',(1.0,.95,.86),.9,.6,(.16,.14,.11),.008,'sandstone_cracks_2k_jpg/sandstone_cracks',.32,.80,.7),Timber_Pergola=A.m_wood('pergola',(2.0,.62,.42),val=1.15,rough=.45,wear=.35),Shade_Canvas=A.m_paint('canvas',(.42,.035,.02),.8,0,.1),Gate_Iron=A.m_paint('iron',(.018,.02,.022),.4,.2,.2),Boundary_Wall=A.m_plaster('bwall',(.60,.56,.46),1.2,-99,algae=.75),Terrain=A.m_ground(),Ground_Shoulder=A.m_ground('shoulder'),Paving_Road=A.m_asphalt('asphalt',w,base=s.shot.get('road',.052)),Road_Marking=A.m_asphalt('line',0,line=True),Paving_Path=A.m_paver('path',(.27,.085,.042),(.37,.13,.065)),Paving_Stone=A.m_paver('flags',(.40,.355,.285),(.50,.45,.365),.6,.6,(.16,.14,.11),grout=.008,var=.3),Paving_Kerb=A.m_paver('kerb',(.30,.20,.145),(.38,.26,.19),.6,.6,(.08,.07,.06),lambda g:g.comb(g.mul(g.ma('ARCTAN2',g.sub(g.sep(g.pos())[1],24),g.add(g.sep(g.pos())[0],27)),38),0,0),0,.8,.006,.3),Site_Furniture=A.m_vcol(),Sign_Face=plain('sign',(.8,.78,.7),.5),
          Play_Surface=A.m_paint('epdm',(.62,.33,.02),.85,0,.0),Play_Green=A.m_paint('pg',(.05,.23,.08)),Play_Red=A.m_paint('pr',(.45,.03,.02)),Play_Blue=A.m_paint('pb',(.02,.10,.36)),Play_Yellow=A.m_paint('py',(.70,.38,.01)))
        s.M=M; bc=col('tiles'); tm,rm=A.tile_mesh(tile),A.ridge_mesh(tile); nt=0; s.ol=None
        skip=('Trees_','Cars_','Rocks_','People_','Pool_Deck','Pool_Water','Fountain_Spray')
        for n,o in s.O.items():
            if n.startswith(skip): continue
            mat=M.get(n) or M[o['mat']]
            if o['inst']: V,F=weld(o['P'],o['F'],1e-4) if o['C'] is None else (o['P'],o['F']); me=mesh_data(n,V,F,colr=o['C'],mats=[mat]); me.set_sharp_from_angle(angle=math.radians(35)); instances(n,me,site_io.to_z(o['M']),s.c); continue
            V=site_io.baked(o); F=o['F']
            if n=='Amphi_Steps': _n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); F=F[_n[:,2]>-.9*np.linalg.norm(_n,axis=1)-1e-9]; V=V.copy(); V[np.abs(V[:,2]-5.05)<.004,2]-=.008
            if n=='Road_Surface':
                from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
                k_=np.round(V/1e-3).astype('i8'); _,iv=np.unique(k_,axis=0,return_inverse=True); iv=iv.ravel(); f_=iv[F]; m_=iv.max()+1; e_=np.r_[f_[:,:2],f_[:,1:]]; _,lb=connected_components(coo_matrix((np.ones(len(e_)),(e_[:,0],e_[:,1])),(m_,m_)),False); V=V.copy(); V[:,2]-=.0025*lb[iv]
            if n=='Terrain':
                s.ol=A.outline(s.O['Pool_Water']); V=A.sink_terrain(V,s.ol); s.terrV,s.terrF,s.terrC=V,F,o['C']; mesh(n,V,F,mat,s.c,colr=o['C']); continue
            if n=='Road_Shoulders': mesh(n,V,F,mat,s.c,colr=o['C']); continue
            if o['mat']=='Glass': V,F,uv,rr=A.window_uv(V,F,r); mesh(n,V,F,mat,s.c,uv=uv,attrs={'r':rr},smooth=False); continue
            if n.endswith('_Roof'): nt+=A.tile_roof(V,F,tm,rm,bc,r)[0]
            V,F=weld(V,F,1e-3); wood=o['mat'] in('Timber_Frame','Timber_Pergola'); uv=grain_uv(V,F,r) if wood else box_uv(V,F); ob=mesh(n,V,F,mat,s.c,uv=uv);
            if n=='Pergola_5': r.random((9,2))   # it lost nine boards to the gardens: their random numbers are still drawn, so that every plant after it stays the same
            ob.data.set_sharp_from_angle(angle=math.radians(35))
            if n=='Pool_Ladder': ob.data.set_sharp_from_angle(angle=math.radians(80)); ob.data.materials.clear(); ob.data.materials.append(A.m_metal('chrome',(.78,.79,.80),.12)); q_=ob.modifiers.new('s','SUBSURF'); q_.levels=q_.render_levels=2; continue
            if wood or o['mat'] in('Wall_Stone','Wall_Trim','Amphi_Seat','Amphi_Stage','Boundary_Wall','Wall_Plaster','Pool_Coping') and len(F)<4000: b=ob.modifiers.new('bev','BEVEL'); b.width=.008 if wood else .014; b.segments=2; b.limit_method='ANGLE'; b.harden_normals=True; b.use_clamp_overlap=True
        s.log('architecture, tiles',nt); A.pool(s.O,s.c,s.sun,r,s.dir); A.fountain(s.c,r); s.log('pool')
    def ground(s):
        """what lies on top at (x,y)? used to keep plants off roads and roofs"""
        V=[];F=[];s.tag=[];n=0; s.tn=[]
        for k,o in s.O.items():
            if k.startswith(('Trees_','Cars_','Rocks_','People_','Fountain_Spray','Shade_','Pergola','Street','Bollards')) or 'Ridge' in k: continue
            if o['inst']: continue
            v=s.terrV if k=='Terrain' else site_io.baked(o); f=o['F']; V.append(v);F.append(f+n);n+=len(v); s.tag.append(np.full(len(f),len(s.tn)));s.tn.append(k)
        s.tag=np.concatenate(s.tag); s.bv=BVHTree.FromPolygons(np.concatenate(V).tolist(),np.concatenate(F).tolist())
        c=s.terrC[:,:3]; s.terrGr=c[:,1]/(c.sum(1)+1e-6); s.terrL=c.mean(1); s.nT=len(s.terrF)
    def hit(s,x,y,top=90):
        q=s.bv.ray_cast((float(x),float(y),float(top)),(0,0,-1)); 
        if q[0] is None: return None
        return q[0][2],q[1],s.tn[s.tag[q[2]]],q[2]
    def scatter(s,meshes,centre,R,dens,name,test,size=(.8,1.2),fall=1.5,tilt=.8,sink=.0,rmin=0,c=None):
        r=s.rng; n=int(np.pi*R*R*dens); rad=R*np.sqrt(r.random(n)); keep=(r.random(n)<np.clip((1-rad/R)*fall,0,1))&(rad>=rmin); a=r.random(n)*6.283; P=np.c_[centre[0]+rad*np.cos(a),centre[1]+rad*np.sin(a)][keep]; Ms=[[] for _ in meshes]
        for x,y in P:
            h=s.hit(x,y)
            if h is None or not test(h,x,y): continue
            N=np.array(h[1]); N=N if N[2]>0 else -N; U=N*tilt+np.array([0,0,1.])*(1-tilt); U/=np.linalg.norm(U); th=r.random()*6.283; X=np.cross([-math.sin(th),math.cos(th),0],U); X/=np.linalg.norm(X); Y=np.cross(U,X); k=r.uniform(*size); M=np.eye(4); M[:3,0]=X*k;M[:3,1]=Y*k;M[:3,2]=U*k*r.uniform(.9,1.1); M[:3,3]=(x,y,h[0]-sink*k); Ms[r.integers(len(meshes))].append(M)
        t=0
        for m,q in zip(meshes,Ms):
            if q: instances(name,m,np.array(q),c or col('scatter')); t+=len(q)
        s.log(name,t); return t
    def lawn(s,h,lo=.555,hi=1): 
        if h[2] not in('Terrain','Road_Shoulders'): return False
        if h[2]=='Road_Shoulders': return False
        i=s.terrF[h[3]-s.tf0] if h[3]>=s.tf0 and h[3]<s.tf0+s.nT else None
        if i is None: return False
        return lo<s.terrGr[i].mean()<=hi and s.terrL[i].mean()>.055
    def plants(s,far=True):
        s.F=lib(HERE+'/flora.blend'); L=s.F; r=s.rng; c=col('trees'); H={k:m['H'] for k,m in L.items()}
        mp=dict(oakA=['mangoA','mangoC','mangoB'],oakB=['jackA','jackB','jackB','teakA'],oakC=['mangoB','rainB','jackB'],rain=['rainA','rainB'],cypress=['ashoka'],palm=['cocoA','cocoB','cocoC'],areca=['arecaA','arecaB'],shrub=['shrubA','shrubB'],flowering=['bougA','bougA','bougB'],flower=['bedA','bedB'],hedge=['hedgeA','hedgeB']); n=0; ex=s.shot.get('clear',[]); s.trees=[]
        for k,o in s.O.items():
            if not k.startswith('Trees_'): continue
            t=k[6:].replace('_mid','').replace('_garden','').replace('_bed',''); M=site_io.to_z(o['M']); uh=np.ptp(o['P'][:,1]); buck={}
            for m in M:
                if site_io.gone(m):   # taken out for the gardens: only its random numbers
                    r.integers(len(mp[t])); low=t in('hedge','shrub','flowering','flower'); r.random(1 if t=='hedge' else 2 if low else 4); r.normal(0,1,0 if low else 2); continue
                p=m[:3,3].copy(); sc=np.linalg.norm(m[:3,0]); yaw=math.atan2(m[1,0],m[0,0])
                if any((p[0]-x)**2+(p[1]-y)**2<q*q for x,y,q in ex): continue
                if np.hypot(p[0]-s.cam[0],p[1]-s.cam[1])<s.shot.get('camclear',3) and t not in('hedge','flower'): continue
                if t.startswith('far'):
                    if not far: continue
                    for j in range(2):
                        w=['mangoC','rainA','jackB','teakA','mangoA','rainB','cocoB'][r.integers(7)]; q=p+np.r_[r.normal(0,5.2,2),-.5]; k_=r.uniform(12,19)/H[w]; buck.setdefault(w,[]).append(s.mat(q,r.random()*6.28,k_))
                    continue
                w=mp[t][r.integers(len(mp[t]))]; ht=uh*sc
                if t=='hedge': buck.setdefault(w,[]).append(s.mat(p,yaw,r.uniform(.95,1.05)));continue
                if t in('shrub','flowering','flower'): buck.setdefault(w,[]).append(s.mat(p,r.random()*6.28,ht/H[w]*r.uniform(.95,1.2))); continue
                k_=max(ht,5.5)/H[w]*r.uniform(.94,1.1); s.trees.append((p[0],p[1],p[2],ht)); buck.setdefault(w,[]).append(s.mat(p-[0,0,.12],r.random()*6.28,k_,r))
            for w,q in buck.items(): instances(w,L[w],np.array(q),c); n+=len(q)
        s.log('plants',n)
    @staticmethod
    def mat(p,yaw,k,r=None):
        M=np.eye(4); a,b=math.cos(yaw)*k,math.sin(yaw)*k; M[:3,:3]=[[a,-b,0],[b,a,0],[0,0,k]]
        if r is not None: M[:3,:3]*=np.array([r.uniform(.93,1.08),r.uniform(.93,1.08),1]); t=np.eye(3); t[0,2],t[1,2]=r.normal(0,.03,2); M[:3,:3]=t@M[:3,:3]
        M[:3,3]=p; return M
    def cover(s,centre,R=34,lawn=6,wild=.0,fern=.0,litter=0,wildlawn=.0,R2=None):
        L=s.F; s.tf0=int(np.argmax(s.tag==s.tn.index('Terrain')))
        if lawn: s.scatter([L['lawnA'],L['lawnB']],centre,R,lawn,'lawn',lambda h,x,y:s.lawn(h),(.95,1.45),2.2,1)
        T=lambda h:h[2]=='Terrain'; 
        def forest(h):
            if h[2]!='Terrain': return False
            i=s.terrF[h[3]-s.tf0]; return s.terrL[i].mean()<.062 or s.terrGr[i].mean()<.53
        if wild: s.scatter([L['wildA'],L['wildB'],L['wildC']],centre,R2 or R*1.6,wild,'wild',lambda h,x,y:forest(h),s.shot.get('wsize',(.6,1.35)),2,.3,rmin=s.shot.get('wmin',0))
        if wildlawn: s.scatter([L['wildC'],L['wildB']],centre,R,wildlawn,'wildl',lambda h,x,y:T(h),(.45,.9),2,.4)
        if fern: s.scatter([L['fernA'],L['fernB']]+([L['shrubA']] if 'wsize' not in s.shot else []),centre,R2 or R*1.6,fern,'fern',lambda h,x,y:forest(h),s.shot.get('fsize',(.7,1.5)),2,.3,rmin=s.shot.get('wmin',0)); 0
        if wildlawn: s.scatter([L['lawnA'],L['lawnB'],L['wildC']],centre,R,3.2,'verge',lambda h,x,y:h[2]=='Road_Shoulders' and np.sin(x*1.7+2*np.sin(y*.9))+np.sin(y*1.3+x*.4)>-.35,(.55,1.25),2,1)
        if litter:
            me=leaf_litter(s.rng); s.scatter(me,centre,R*.8,litter,'litter',lambda h,x,y:h[2] in('Road_Surface','Road_Kerbs','Road_Shoulders','Pool_Deck','TurningHead_Surface','Terrain'),s.shot.get('leafsize',(.45,.95)),1.6,1,sink=-.004)
    def light(s):
        sh=s.shot; p=s.dir+'/sky.npz'; z=np.load(p); im=bpy.data.images.load(s.dir+'/sky.exr'); im.colorspace_settings.name='Non-Color'; g=G('world',True); e=g.n('TexEnvironment'); e.image=im; b=g.n('Background'); g.t.links.new(e.outputs[0],b.inputs[0]); b.inputs[1].default_value=sh.get('skygain',1.0); w=g.done(b.outputs[0]); bpy.context.scene.world=w; w.cycles.sampling_method='MANUAL'; w.cycles.sample_map_resolution=1024
        l=bpy.data.lights.new('sun','SUN'); c=z['T']*z['E']; m=float(c.max()); l.energy=m*sh.get('sungain',1.0); l.color=(c/m).tolist(); l.angle=math.radians(sh.get('sunsize',.9)); o=bpy.data.objects.new('sun',l); o.matrix_world=Vector(s.sun).to_track_quat('Z','Y').to_matrix().to_4x4(); bpy.context.scene.collection.objects.link(o)
    def shoot(s,w=1280,h=720,spp=48,thr=.04,out=None,save=False,regions=()):
        sh=s.shot; camera(sh['pos'],sh['target'],sh['lens'],sh.get('fstop'),sh.get('focus'),shift=sh.get('shift',(0,0))); sc=cycles(w,h,spp,thr); sc.render.film_transparent=True; vl=sc.view_layers[0]; vl.use_pass_z=True; vl.use_pass_mist=True; ms_=bpy.context.scene.world.mist_settings; ms_.start=0; ms_.depth=8000; ms_.falloff='LINEAR'; f=sc.render.image_settings; f.media_type='MULTI_LAYER_IMAGE'; f.file_format='OPEN_EXR_MULTILAYER'; f.color_depth='32'; f.exr_codec='ZIP'; sc.render.filepath=out or s.dir+'/raw.exr'
        if save: bpy.ops.wm.save_as_mainfile(filepath=s.dir+'/scene.blend')
        s.log('objects',len(bpy.data.objects),'rendering')
        for i,(x0,y0,x1,y1) in enumerate(regions): sc.render.use_border=True; sc.render.use_crop_to_border=False; sc.render.border_min_x,sc.render.border_max_x,sc.render.border_min_y,sc.render.border_max_y=x0/w,x1/w,1-y1/h,1-y0/h; sc.render.filepath=s.dir+f'/patch{i}.exr'; bpy.ops.render.render(write_still=True); s.log('patch',i)
        if not regions: bpy.ops.render.render(write_still=True); s.log('rendered')
def leaf_litter(rng):
    import flora as fl; out=[]; g=G('dryleaf'); m=g.done(g.pb(g.ramp(g.rnd(),[(0,(.20,.10,.03)),(.4,(.27,.17,.05)),(.7,(.13,.07,.03)),(.9,(.30,.24,.06)),(1,(.10,.14,.03))]),.6))
    for i in range(4): T,F,U=fl.leaf_template('lance' if i%2 else 'ellip',4,fold=.16,bend=rng.uniform(-.12,.06)); out.append(mesh_data(f'dry{i}',T*[.045+.02*(i%2==0),.13,.13],F,uv=U,mats=[m]))
    return out
# ------------------------------------------------------------ cars, rocks, people, birds
PAINT=dict(White=(.74,.74,.72),Silver=(.40,.41,.42),Black=(.007,.007,.008),Red=(.27,.007,.009),Blue=(.010,.040,.150),Teal=(.008,.085,.095),Bronze=(.20,.085,.030),Grey=(.075,.08,.085),Orange=(.50,.10,.008),Pearl=(.66,.60,.50))
def _cars(s,skip=()):
    K={k:lib(f'{HERE}/car_{k.lower()}.blend')[k.lower()] for k in('SUV','Hatch','Sedan')}; s.K=K; c=col('cars'); r=np.random.default_rng(5); n=0
    for k,o in s.O.items():
        if not k.startswith('Cars_'): continue
        _,t,p=k.split('_')
        for m in site_io.to_z(o['M']):
            q=m[:3,3]
            if any((q[0]-x)**2+(q[1]-y)**2<d*d for x,y,d in skip): continue
            pc=p if r.random()>.12 else ['Teal','Bronze','Grey'][r.integers(3)]
            if site_io.gone(m): continue
            pc=s.shot.get('swap',{}).get(pc,pc) if np.hypot(q[0]-s.cam[0],q[1]-s.cam[1])<16 else pc; s.car(t,(q[0],q[1],q[2]),m[:3,2],pc,m[:3,1]); n+=1
    s.log('cars',n)
def _car(s,t,pos,fwd,paint='White',up=(0,0,1),steer=0):
    X=np.array(fwd,float); X/=np.linalg.norm(X); Z=np.array(up,float); Z/=np.linalg.norm(Z); Y=np.cross(Z,X); Y/=np.linalg.norm(Y); M=np.eye(4); M[:3,0],M[:3,1],M[:3,2],M[:3,3]=X,Y,np.cross(X,Y),pos; o=obj(s.K[t],t,M,col('cars')); o.color=(*(PAINT[paint] if isinstance(paint,str) else paint),1); return o
def _rocks(s,extra=()):
    L=s.N; r=np.random.default_rng(8); c=col('rocks'); n=0
    for k,o in s.O.items():
        if not k.startswith('Rocks_'): continue
        for m in site_io.to_z(o['M']):
            w=np.linalg.norm(m[:3,0])*np.ptp(o['P'][:,0]); i=int(r.integers(6)); me=L[f'rock{i}']; sz=np.array(me.dimensions) if hasattr(me,'dimensions') else None; k_=w/2.6*r.uniform(.95,1.25); M=s.mat(m[:3,3]-[0,0,.30*k_],r.random()*6.28,k_); T=np.eye(4); t=r.normal(0,.10,2); T[0,2],T[1,2]=t; M[:3,:3]=(T@M)[:3,:3]
            if not site_io.gone(m): obj(me,'rock',M,c); n+=1
    for i,p,yaw,k_ in extra: obj(L[f'rock{i}'],'rockx',s.mat(np.array(p,float)-[0,0,.26*k_],yaw,k_),c)
    s.log('rocks',n+len(extra))
TROUSERS=('m_shirt','m_stripe','m_tee','boy','m_suit','m_photo','s_m1','s_m2','s_m3','s_boy')
def tidy(me):
    """take away the part of each shoe and sock that sits inside the trouser leg, so nothing pokes through the cloth"""
    import hair; hair.grow(me)
    if me.name.split('.')[0] not in TROUSERS: return me
    n=len(me.vertices); V=np.empty(n*3,'f4'); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); mi=np.empty(len(me.polygons),int); me.polygons.foreach_get('material_index',mi); nm=[m.name for m in me.materials]
    sh=np.isin(mi,[i for i,q in enumerate(nm) if q.startswith('shoe')]); cl=np.isin(mi,[i for i,q in enumerate(nm) if q.startswith('cloth')])
    if not sh.any() or not cl.any(): return me
    C=np.empty(len(mi)*3,'f4'); me.polygons.foreach_get('center',C); C=C.reshape(-1,3); from collections import Counter
    e=Counter(k for f,o in zip(me.polygons,cl) if o for k in f.edge_keys); B=V[np.unique([v for k,c in e.items() if c==1 for v in k])]; cv=V[np.unique([v for f,o in zip(me.polygons,cl) if o for v in f.vertices])]
    S=C[sh]; far=S[np.argmax(np.linalg.norm(S-S.mean(0),axis=1))]; a,b=far,S[np.argmax(np.linalg.norm(S-far,axis=1))]
    for _ in range(12): g=np.linalg.norm(S-a,axis=1)<np.linalg.norm(S-b,axis=1); a,b=S[g].mean(0),S[~g].mean(0)
    kill=np.zeros(len(mi),bool); si=np.where(sh)[0]
    for q,c0 in((g,a),(~g,b)):
        ring=B[np.linalg.norm(B-c0,axis=1)<.27]
        if len(ring)<6: continue
        c=ring.mean(0); d=cv-c; r=np.linalg.norm(d,axis=1); u=d[(r>.12)&(r<.24)].mean(0); u/=np.linalg.norm(u); kill[si[q]]=((S[q]-c)@u)>.03
    print('tidy',me.name,'removed',int(kill.sum()),'of',int(sh.sum()))
    if kill.any(): import bmesh; bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.faces[i] for i in np.where(kill)[0]],context='FACES'); bm.to_mesh(me); bm.free()
    return me
def _person(s,name,xy,face,z=None,k=1.):
    """face: point to look at, or a compass-free angle in degrees (0 = +x)"""
    me=s.P_.get(name)
    if me is None:
        import glob
        for f in sorted(glob.glob(HERE+'/cast_*.blend')):
            with bpy.data.libraries.load(f,link=False) as (a,b): b.meshes=[m for m in a.meshes if m==name]
            if b.meshes: me=b.meshes[0]; break
        assert me is not None,name; tidy(me); s.P_[name]=me
    a=math.radians(face) if np.isscalar(face) else math.atan2(face[1]-xy[1],face[0]-xy[0]); h=s.hit(xy[0],xy[1],z+1.2 if z is not None else 90) if z is None or z>-900 else None; zz=h[0] if h else (z or 0); M=s.mat(np.array([xy[0],xy[1],zz]),a+math.pi/2,k); return obj(me,name,M,col('people'))
def _birds(s,L):
    """(kind_pose, position, heading deg, bank deg, pitch deg, scale)"""
    for n,p,h,b,pt,k in L: R=(Matrix.Rotation(math.radians(h),4,'Z')@Matrix.Rotation(math.radians(-pt),4,'Y')@Matrix.Rotation(math.radians(b),4,'X')); M=np.array(R); M[:3,:3]*=k; M[:3,3]=p; obj(s.N[n],n,M,col('birds'))
def _nature(s): s.N=lib(HERE+'/nature.blend'); s.P_={}
def _plant(s,name,x,y,h,yaw=0.,z=None,sink=.03): q=s.hit(x,y); obj(s.F[name],name,s.mat(np.array([x,y,(q[0] if z is None else z)-sink]),yaw,h/s.F[name]['H']),col('trees'))
World.plant=_plant;World.cars=_cars;World.car=_car;World.rocks=_rocks;World.person=_person;World.birds=_birds;World.nature=_nature
