"""Close-up versions of every plant with separate leaves. Leaves are gathered into small bunches; each bunch becomes two crossing cards that show a photograph of a real bunch
(colour, outline and the direction every leaf faces); branches are rebuilt with few sides from the plant's own skeleton. Light inside the plant is path-traced per bunch.
usage: plants_near.py data <names>   -> raw/near/<name>.npz
       plants_near.py photo <names>  -> raw/near/photo_<kind>.npz"""
from live_paths import *
import sys,os,time; from bl import *; import bake_impostors as I, probes, flora, mats_flora; from scipy.cluster.vq import kmeans2
D=LIVE+'raw/near/'; nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
TREES=dict(mangoA=30,mangoB=30,mangoC=30,jackA=30,jackB=30,teakA=12,rainA=36,rainB=36,ashoka=36); KIND=dict(mangoA='mango',mangoB='mango',mangoC='mango',jackA='jack',jackB='jack',teakA='teak',rainA='rain',rainB='rain',ashoka='ashoka')
BUSH=dict(hedgeA=66,hedgeB=66,shrubA=48,shrubB=40,bougA=52,bougB=52,bedA=40,bedB=40); 
for b in BUSH: KIND[b]={'hedgeA':'hedge','hedgeB':'hedge'}.get(b,b)
def arrays(me):
    n=len(me.vertices); v=np.empty(n*3,'f4'); me.vertices.foreach_get('co',v); k=len(me.polygons); mi=np.empty(k,'i4'); me.polygons.foreach_get('material_index',mi); ls=np.empty(k,'i4'); me.polygons.foreach_get('loop_start',ls); lt=np.empty(k,'i4'); me.polygons.foreach_get('loop_total',lt); lv=np.empty(len(me.loops),'i4'); me.loops.foreach_get('vertex_index',lv); r=np.empty(n,'f4'); me.attributes['r'].data.foreach_get('value',r)
    vm=np.zeros(n,'i4'); 
    for c in range(4): g=lt>c; vm[lv[ls[g]+c]]=mi[g]
    uv=np.empty(len(me.loops)*2,'f4'); me.uv_layers[0].data.foreach_get('uv',uv); vuv=np.zeros((n,2),'f4'); vuv[lv]=uv.reshape(-1,2); return v.reshape(-1,3),vm,r,vuv
def leafs(V,vm):
    """every leaf or petal is 3 x 3 vertices -> vertex ids (n,9), material, middle, direction, normal"""
    ids=np.concatenate([np.where(vm==m)[0].reshape(-1,9) for m in np.unique(vm) if m>0]); L=V[ids]; c=L[:,4]; s=nz(L[:,5]-L[:,3]); d=nz(L[:,7]-L[:,1]); return ids,vm[ids[:,0]],c,d,nz(np.cross(s,d))
def group(name,mat,c,d,nn):
    if name in TREES: n=len(c); return np.arange(n)//TREES[name]
    k=len(c)//BUSH[name]; f=np.c_[c/.16,nn*.45]; rng=np.random.default_rng(1); _,g=kmeans2(f,f[rng.choice(len(f),k,replace=False)],iter=14,minit='matrix',seed=1); _,g=np.unique(g,return_inverse=True); return g
def frames(name,c,d,nn,g,k):
    mean=lambda a:np.stack([np.bincount(g,a[:,i],k) for i in range(3)],1)/np.bincount(g,minlength=k)[:,None]
    m=mean(c); z=nz(mean(nn)); 
    if name in BUSH: ctr=np.median(c,0)*[1,1,.6]; z=nz(z+nz(m-ctr)*.8); x=nz(np.cross([0,0,1.],z)+[1e-4,0,0])   # upright pictures on the sides of a bush
    else: a=mean(d); x=nz(a-z*(a*z).sum(1,keepdims=True)+1e-5)
    return m,x,np.cross(z,x),z
def local(V,ids,g,m,x,y,z):
    P=V[ids].reshape(-1,3); pg=np.repeat(g,9); q=P-m[pg]; return np.stack([(q*x[pg]).sum(1),(q*y[pg]).sum(1),(q*z[pg]).sum(1)],1),pg
def extents(q,pg,k): 
    lo=np.full((k,3),9.); hi=-lo; np.minimum.at(lo,pg,q); np.maximum.at(hi,pg,q); return lo,hi
def light_world(ground=False):
    s=bpy.context.scene; l=bpy.data.lights.new('sun','SUN'); l.energy=math.pi; l.angle=math.radians(1.2); so=bpy.data.objects.new('sun',l); so.matrix_world=Vector(I.sunvec()).to_track_quat('Z','Y').to_matrix().to_4x4(); s.collection.objects.link(so)
    G_=G('w',True); zz=G_.mul(G_.sep(G_.geo('Incoming'))[2],-1); lum=G_.mix(G_.smooth(zz,-.05,.05),(.10,.10,.10),G_.smooth(zz,0,.85,.30,1.0)); b=G_.n('Background'); G_.t.links.new(lum,b.inputs[0]); q0=(np.arange(2000)+.5)/2000; w=np.clip(q0/.85,0,1); w=.30+.70*w*w*(3-2*w); b.inputs[1].default_value=1/(2*np.pi*(w*q0).mean())*np.pi; s.world=G_.done(b.outputs[0])
    if ground: obj(mesh_data('gr',np.array([[-9,-9,0],[9,-9,0],[9,9,0],[-9,9,0.]]),np.array([[0,1,2,3]]),mats=[plain('gr',(.10,.10,.05),1)]),'gr')
# ---- branches: the generator is run again with its tube builder replaced by a recorder
def skeleton(name):
    rec=[]; keep=flora.tubes; flora.tubes=lambda P,p,par,rad,mat,**k:rec.append((p.copy(),par.copy(),rad.copy())); sf=flora.foliage; flora.foliage=lambda *a,**k:0
    try: mats_flora.plants([name])[name][0]()
    finally: flora.tubes=keep; flora.foliage=sf
    return rec[0]
def rdp(q,r):
    keep=np.zeros(len(q),bool); keep[[0,-1]]=True; st=[(0,len(q)-1)]
    while st:
        a,b=st.pop(); 
        if b-a<2: continue
        d=q[b]-q[a]; t=np.clip(((q[a+1:b]-q[a])@d)/max(d@d,1e-9),0,1); e=np.linalg.norm(q[a+1:b]-q[a]-t[:,None]*d,axis=1); i=int(e.argmax()); 
        if e[i]>max(.022,r[a+1+i]*.55): i+=a+1; keep[i]=True; st+=[(a,i),(i,b)]
    return np.where(keep)[0]
def branches(p,par,rad,rmin):
    n=len(p); ch=[[] for _ in range(n)]
    for i in range(1,n): ch[par[i]].append(i)
    main=[max(c,key=lambda j:rad[j]) if c else -1 for c in ch]; starts=[0]+[c for i in range(n) for c in ch[i] if c!=main[i]]; V=[];N=[];U=[];F=[];b=0
    for s in starts:
        if rad[s]<rmin: continue
        ids=[s]
        while main[ids[-1]]>=0 and rad[main[ids[-1]]]>rmin*.55: ids.append(main[ids[-1]])
        q=p[ids]; r=rad[ids].copy()
        if s: q=np.vstack([p[par[s]],q]); r=np.r_[min(rad[par[s]]*.8,r[0]*1.25),r]
        if len(q)<2: continue
        L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; k=rdp(q,r); q,r,L=q[k],r[k],L[k]; m=int(np.clip(round(3+r[0]*26),3,9)); dd=nz(np.gradient(q,axis=0)); u=nz(np.cross(dd[0],[.3,.9,.1])); a=np.linspace(0,2*np.pi,m+1); rep=max(1,round(2*np.pi*r[0]*1.2))
        for j in range(len(q)):
            u=nz(u-dd[j]*(u@dd[j])); w=np.cross(dd[j],u); nn=np.cos(a)[:,None]*u+np.sin(a)[:,None]*w; f=r[j]*(1+(.9*np.clip(1-L[j]/1.0,0,1)**2 if s==0 else 0)); V.append(q[j]+nn*f); N.append(nn); U.append(np.c_[a/(2*np.pi)*rep,np.full(m+1,L[j]*.8)])
            if j: i=np.arange(m); c=b+(j-1)*(m+1); F+= [np.c_[c+i,c+i+1,c+i+m+2],np.c_[c+i,c+i+m+2,c+i+m+1]]
        b+=len(q)*(m+1)
    return np.concatenate(V),np.concatenate(N),np.concatenate(U),np.concatenate(F)
def hull(c,shrink=.17):
    from scipy.spatial import ConvexHull; ctr=np.array([np.median(c[:,0]),np.median(c[:,1]),0]); q=c-ctr; r=np.linalg.norm(q[:,:2],axis=1,keepdims=True); q=np.c_[q[:,:2]*np.clip(1-shrink/np.maximum(r,.05),.2,1),np.maximum(0,q[:,2]*.98-shrink*.8)]; q=np.vstack([q,q*[1,1,0]]); h=ConvexHull(q[np.random.default_rng(0).choice(len(q),260,replace=False)]); P=h.points; F=h.simplices.copy(); e=P[F]; o=np.cross(e[:,1]-e[:,0],e[:,2]-e[:,0]); fl=(o*h.equations[:,:3]).sum(1)<0; F[fl]=F[fl][:,::-1]; ids,inv=np.unique(F,return_inverse=True); return P[ids]+ctr,inv.reshape(-1,3)
def data(name):
    t0=time.time(); reset(); me=I.load(name); V,vm,r,uv=arrays(me); ids,mat,c,d,nn=leafs(V,vm); g=group(name,mat,c,d,nn); k=g.max()+1; m,x,y,z=frames(name,c,d,nn,g,k); q,pg=local(V,ids,g,m,x,y,z); lo,hi=extents(q,pg,k); tree=name in TREES; cnt=np.bincount(g,minlength=k); mean=lambda a:np.bincount(g,a,k)/cnt
    s=bpy.context.scene; obj(me,'plant'); light_world(not tree); sub=np.arange(len(c)); out={}; spp=16; S=np.broadcast_to(I.sunvec(),c.shape); kw=dict(off=.004,size=.003)
    fr=probes.light(c,nn,('sky','bounce') if tree else ('sky',),spp,**kw); bk=probes.light(c,-nn,('sky','bounce') if tree else ('sky',),spp,**kw); out['skyF']=mean(fr['sky'].mean(1)); out['skyB']=mean(bk['sky'].mean(1))
    if tree: out['vis']=mean(probes.light(c,S,('sun',),spp,**kw)['sun'].mean(1)); out['bounce']=np.stack([mean((fr['bounce']+bk['bounce'])[:,i]/2) for i in range(3)],1)
    if tree:
        p,par,rad=skeleton(name); BV,BN,BU,BF=branches(p,par,rad,.013 if name not in('rainA','rainB') else .017); l=probes.light(BV,BN,('sky','bounce','sun'),24,off=.02,size=.004); out.update(BV=BV,BN=BN,BU=BU,BF=BF,Bsky=l['sky'].mean(1),Bbounce=l['bounce'],Bsun=l['sun'].mean(1))
    else: HV,HF=hull(c); out.update(BV=HV,BF=HF)
    np.savez(D+name+'.npz',m=m,x=x,y=y,z=z,lo=lo,hi=hi,cnt=cnt,H=V[:,2].max(),**out); e=(hi-lo).mean(0).round(2); print('DATA',name,'leaves',len(c),'bunches',k,'size',e,'sky',out['skyF'].mean().round(3),out['skyB'].mean().round(3),'vis',out.get('vis',np.zeros(1)).mean().round(3),'bounce',np.ravel(out.get('bounce',np.zeros((1,3))).mean(0)).round(3),'branch triangles',len(out['BF']),round(time.time()-t0,1),'s',flush=True)
# ---- photographs
def emission(m,what):
    m=m.copy(); t=m.node_tree; out=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output); e=t.nodes.new('ShaderNodeEmission')
    if what=='normal':
        q=t.nodes.new('ShaderNodeNewGeometry'); a=t.nodes.new('ShaderNodeVectorMath'); a.operation='MULTIPLY_ADD'; t.links.new(q.outputs['Normal'],a.inputs[0]); a.inputs[1].default_value=(.5,.5,.5); a.inputs[2].default_value=(.5,.5,.5); t.links.new(a.outputs[0],e.inputs[0])
    else:
        n=next((x for x in t.nodes if x.type==('BSDF_PRINCIPLED' if what=='front' else 'BSDF_TRANSLUCENT')),None) or next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); s=n.inputs['Color' if n.type=='BSDF_TRANSLUCENT' else 'Base Color']
        if s.is_linked: t.links.new(s.links[0].from_socket,e.inputs[0])
        else: e.inputs[0].default_value=tuple(s.default_value)
    t.links.new(e.outputs[0],out.inputs['Surface']); return m
def studio(w,h,ortho,spp=64):
    s=bpy.context.scene; cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=ortho; co=bpy.data.objects.new('c',cam); s.collection.objects.link(co); s.camera=co; co.location=(0,0,9); s.world=bpy.data.worlds.new('w'); cycles(w,h,spp,0,denoise=False,bounces=(0,0,0,0,8),clamp=0); s.render.film_transparent=True; s.view_settings.view_transform='Raw'; s.cycles.filter_width=1.0; f=s.render.image_settings; f.file_format='OPEN_EXR'; f.color_depth='16'
def snap():
    import OpenEXR; s=bpy.context.scene; tmp=f'/dev/shm/ph_{os.getpid()}.exr'; s.render.filepath=tmp; bpy.ops.render.render(write_still=True); ch=OpenEXR.File(tmp).channels(); return np.asarray(ch['RGBA'].pixels if 'RGBA' in ch else np.stack([ch[z].pixels for z in 'RGBA'],-1),'f4')
F9=np.array([(i*3+a,i*3+a+1,(i+1)*3+a+1,(i+1)*3+a) for i in range(2) for a in(0,1)])
def photo(name,K=8,px=128,seed=3):
    K=4 if name in BUSH else K; t0=time.time(); reset(); me=I.load(name); V,vm,r,uv=arrays(me); ids,mat,c,d,nn=leafs(V,vm); z_=np.load(D+name+'.npz'); g=group(name,mat,c,d,nn); m,x,y,z,lo,hi=[z_[k] for k in('m','x','y','z','lo','hi')]; ext=hi-lo; med=np.median(ext,0); k=len(m); sc=np.abs(np.log(ext/med)).sum(1); rng=np.random.default_rng(seed); pick=rng.choice(np.argsort(sc)[:max(K*3,k//4)],K,replace=False); S=float(np.percentile(np.maximum.reduce([ext[pick,0],ext[pick,1],ext[pick,2]]),90))*1.02
    q,pg=local(V,ids,g,m,x,y,z); q=q.reshape(-1,9,3); sets={w:[emission(M_,w) if M_ else None for M_ in me.materials] for w in('front','through','normal')} if True else 0; studio(px,px,S); img=np.zeros((3,2,K,px,px,4),'f4')
    for j,u in enumerate(pick):
        li=np.where(g==u)[0]; P=q[li].reshape(-1,3)-(lo[u]+hi[u])/2; F=(F9[None]+np.arange(len(li))[:,None,None]*9).reshape(-1,4); vi=ids[li].ravel()
        for v in(0,1):
            p=P if v==0 else np.stack([P[:,0],P[:,2],-P[:,1]],1); mm=mesh_data('tw',p,F,uv=uv[vi],attrs={'r':r[vi]},mats=list(sets['front']),midx=np.repeat(mat[li],4)); o=obj(mm,'tw')
            for a,w in enumerate(('front','through','normal')):
                for s_ in range(len(mm.materials)): mm.materials[s_]=sets[w][s_]
                img[a,v,j]=snap()
            bpy.data.objects.remove(o)
    np.savez(D+'photo_'+KIND[name]+'.npz',img=img.astype('f2'),S=S,ext=ext[pick],kind=KIND[name]); al=img[0,...,3]; print('PHOTO',KIND[name],'width',round(S,2),'cover',al.mean((1,2,3)).round(3),'colour',(img[0,0,...,:3].sum((0,1,2))/al[0].sum()).round(3),'through',(img[1,0,...,:3].sum((0,1,2))/al[0].sum()).round(3),round(time.time()-t0,1),'s',flush=True)
if __name__=='__main__':
    for n in sys.argv[2].split(','): (data if sys.argv[1]=='data' else photo)(n)
