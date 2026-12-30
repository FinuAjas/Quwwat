"""Small Blender toolkit: fast meshes, compact shader graphs, instancing, render settings."""
import bpy, numpy as np, math, os, warnings
from mathutils import Matrix, Vector
warnings.filterwarnings('ignore')
from paths import S
TEX=S+'/dl/enviro/package/asset'; EZ=S+'/dl/eztree/package/src'
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def col(name,parent=None):
    c=bpy.data.collections.get(name)
    if not c: c=bpy.data.collections.new(name); (parent or bpy.context.scene.collection).children.link(c)
    return c
def mesh_data(name,V,F,uv=None,colr=None,smooth=True,attrs=None,mats=None,midx=None,N=None):
    """V (n,3); F (m,3|4) array, or list of arrays with mixed sizes. uv/colr per vertex (n,·) or per corner."""
    me=bpy.data.meshes.new(name); V=np.asarray(V,'f4'); Fs=list(F) if isinstance(F,(list,tuple)) and len(F) and isinstance(F[0],np.ndarray) and F[0].ndim==2 else [F]; Fs=[np.asarray(f,'i4') for f in Fs if len(f)]
    loops=np.concatenate([f.ravel() for f in Fs]); sizes=np.concatenate([np.full(len(f),f.shape[1],'i4') for f in Fs]); starts=np.concatenate([[0],np.cumsum(sizes)[:-1]]).astype('i4')
    me.vertices.add(len(V)); me.vertices.foreach_set('co',V.ravel()); me.loops.add(len(loops)); me.loops.foreach_set('vertex_index',loops)
    me.polygons.add(len(sizes)); me.polygons.foreach_set('loop_start',starts); me.polygons.foreach_set('loop_total',sizes)
    if midx is not None: me.polygons.foreach_set('material_index',np.asarray(midx,'i4'))
    me.polygons.foreach_set('use_smooth',np.full(len(sizes),bool(smooth)) if np.isscalar(smooth) else np.asarray(smooth,bool))
    if uv is not None:
        uv=np.asarray(uv,'f4'); l=me.uv_layers.new(name='UV'); l.data.foreach_set('uv',(uv if len(uv)==len(loops) and len(uv)!=len(V) else uv[loops]).ravel())
    if colr is not None:
        c=np.asarray(colr,'f4'); c=np.c_[c,np.ones(len(c),'f4')] if c.shape[1]==3 else c
        a=me.color_attributes.new('Col','FLOAT_COLOR','POINT' if len(c)==len(V) else 'CORNER'); a.data.foreach_set('color',c.ravel())
    for k,v in (attrs or {}).items():
        v=np.asarray(v,'f4'); a=me.attributes.new(k,'FLOAT' if v.ndim==1 else 'FLOAT_VECTOR','POINT' if len(v)==len(V) else 'FACE'); a.data.foreach_set('value' if v.ndim==1 else 'vector',v.ravel())
    me.update(calc_edges=True); me.validate()
    for m in (mats or []): me.materials.append(m)
    if N is not None: me.normals_split_custom_set_from_vertices(np.asarray(N,'f4'))
    return me
def obj(me,name=None,M=None,c=None):
    o=bpy.data.objects.new(name or me.name,me)
    if M is not None: o.matrix_world=Matrix(np.asarray(M,'f8').tolist())
    (c or bpy.context.scene.collection).objects.link(o); return o
def mesh(name,V,F,mat=None,c=None,**k): return obj(mesh_data(name,V,F,mats=[mat] if mat else k.pop('mats',None),**k),name,None,c)
def box_uv(V,F):
    """Per-corner UVs in metres, each face projected along its main axis."""
    V=np.asarray(V,'f8'); F=np.asarray(F); n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); a=np.abs(n).argmax(1); P=V[F]
    u=np.where(a[:,None]==0,P[...,1],P[...,0]); v=np.where(a[:,None]==2,P[...,1],P[...,2]); return np.stack([u,v],-1).reshape(-1,2)
def weld(V,F,tol=1e-4):
    k=np.round(np.asarray(V)/tol).astype('i8'); _,i,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); inv=inv.ravel(); F=inv[F]
    ok=(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2]); return np.asarray(V)[i],F[ok]
def shade_auto(o,deg=35):
    me=o.data; me.shade_smooth() if hasattr(me,'shade_smooth') else None
    try: me.set_sharp_from_angle(angle=math.radians(deg))
    except Exception as e: print('sharp',e)

# ---------------------------------------------------------------- shader graphs
class G:
    """g=G('Name'); every method returns a socket; numbers and colours can be passed where sockets are."""
    def __init__(s,name,world=False):
        s.m=bpy.data.worlds.new(name) if world else bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.x=0
        s.out=s.n('OutputWorld' if world else 'OutputMaterial')
    def n(s,t,**props):
        o=s.t.nodes.new('ShaderNode'+t); s.x+=200; o.location=(s.x,0)
        for k,v in props.items(): setattr(o,k,v)
        return o
    def set(s,sock,v):
        if v is None: return
        if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,sock)
        elif isinstance(v,(tuple,list,np.ndarray)):
            v=[float(x) for x in v]; L=len(sock.default_value) if hasattr(sock.default_value,'__len__') else 1
            sock.default_value=(v+[1.0])[:L] if L>1 else v[0]
        elif sock.type in('RGBA','VECTOR'): sock.default_value=[v]*3+([1.0] if sock.type=='RGBA' else [])
        else: sock.default_value=v
    def pos(s): return s.n('NewGeometry').outputs['Position']
    def geo(s,k): return s.n('NewGeometry').outputs[k]
    def tc(s,k='Object'): return s.n('TexCoord').outputs[k]
    def uv(s,name=''): return s.n('UVMap',uv_map=name).outputs[0]
    def attr(s,name,k='Fac',kind='GEOMETRY'): return s.n('Attribute',attribute_name=name,attribute_type=kind).outputs[k]
    def rnd(s): return s.n('ObjectInfo').outputs['Random']
    def map(s,v,scale=1,loc=0,rot=0):
        o=s.n('Mapping'); s.set(o.inputs['Vector'],v); s.set(o.inputs['Scale'],scale); s.set(o.inputs['Location'],loc); s.set(o.inputs['Rotation'],rot); return o.outputs[0]
    def tex(s,path,v=None,scale=1,data=False,box=False,blend=.25,rot=0,loc=0,k='Color',ext='REPEAT'):
        o=s.n('TexImage',projection='BOX' if box else 'FLAT',extension=ext); im=bpy.data.images.load(path,check_existing=True); o.image=im
        if box: o.projection_blend=blend
        if data: im.colorspace_settings.name='Non-Color'
        s.set(o.inputs[0],s.map(v if v is not None else s.pos(),scale,loc,rot)); return o.outputs[k]
    def noise(s,v=None,scale=1,detail=4,rough=.5,dist=0,k='Fac',lac=2,kind='FBM',w=None):
        o=s.n('TexNoise',noise_type=kind,noise_dimensions='4D' if w is not None else '3D'); o.normalize=True
        if v is not None: s.set(o.inputs['Vector'],v)
        if w is not None: s.set(o.inputs['W'],w)
        for a,b in dict(Scale=scale,Detail=detail,Roughness=rough,Distortion=dist,Lacunarity=lac).items(): s.set(o.inputs[a],b)
        return o.outputs[k]
    def voro(s,v=None,scale=1,feature='F1',rnd=1,k='Distance',metric='EUCLIDEAN',smooth=None):
        o=s.n('TexVoronoi',feature=feature,distance=metric) if feature!='DISTANCE_TO_EDGE' else s.n('TexVoronoi',feature=feature)
        if v is not None: s.set(o.inputs['Vector'],v)
        s.set(o.inputs['Scale'],scale); s.set(o.inputs['Randomness'],rnd)
        if smooth is not None and 'Smoothness' in o.inputs: s.set(o.inputs['Smoothness'],smooth)
        return o.outputs[k]
    def wave(s,v=None,scale=1,dist=0,detail=2,bands='X',prof='SIN',kind='BANDS'):
        o=s.n('TexWave',wave_type=kind,wave_profile=prof); 
        if kind=='BANDS': o.bands_direction=bands
        if v is not None: s.set(o.inputs['Vector'],v)
        s.set(o.inputs['Scale'],scale); s.set(o.inputs['Distortion'],dist); s.set(o.inputs['Detail'],detail); return o.outputs['Fac']
    def ma(s,op,a,b=None,c=None,clamp=False):
        o=s.n('Math',operation=op,use_clamp=clamp); s.set(o.inputs[0],a); s.set(o.inputs[1],b); s.set(o.inputs[2],c); return o.outputs[0]
    def add(s,a,b): return s.ma('ADD',a,b)
    def mul(s,a,b): return s.ma('MULTIPLY',a,b)
    def sub(s,a,b): return s.ma('SUBTRACT',a,b)
    def vm(s,op,a,b=None,k=0):
        o=s.n('VectorMath',operation=op); s.set(o.inputs[0],a); 
        if b is not None: s.set(o.inputs[1],b)
        return o.outputs[k]
    def scalev(s,a,f): o=s.n('VectorMath',operation='SCALE'); s.set(o.inputs[0],a); s.set(o.inputs['Scale'],f); return o.outputs[0]
    def rng(s,v,a,b,c=0,d=1,kind='LINEAR'):
        o=s.n('MapRange',interpolation_type=kind,clamp=True); 
        for k,x in zip(('Value','From Min','From Max','To Min','To Max'),(v,a,b,c,d)): s.set(o.inputs[k],x)
        return o.outputs[0]
    def smooth(s,v,a,b,c=0,d=1): return s.rng(v,a,b,c,d,'SMOOTHSTEP')
    def mix(s,f,a,b,mode='MIX'):
        o=s.n('MixRGB',blend_type=mode); s.set(o.inputs[0],f); s.set(o.inputs[1],a); s.set(o.inputs[2],b); return o.outputs[0]
    def ramp(s,f,stops,interp='LINEAR'):
        o=s.n('ValToRGB'); r=o.color_ramp; r.interpolation=interp
        while len(r.elements)<len(stops): r.elements.new(.5)
        for e,(p,c) in zip(r.elements,stops): e.position=p; e.color=(*c[:3],1) if hasattr(c,'__len__') else (c,c,c,1)
        s.set(o.inputs[0],f); return o.outputs[0]
    def hsv(s,c,h=.5,sat=1,v=1):
        o=s.n('HueSaturation'); s.set(o.inputs['Hue'],h); s.set(o.inputs['Saturation'],sat); s.set(o.inputs['Value'],v); s.set(o.inputs['Color'],c); return o.outputs[0]
    def sep(s,v): o=s.n('SeparateXYZ'); s.set(o.inputs[0],v); return o.outputs
    def comb(s,x=0,y=0,z=0): o=s.n('CombineXYZ'); s.set(o.inputs[0],x); s.set(o.inputs[1],y); s.set(o.inputs[2],z); return o.outputs[0]
    def bw(s,c): o=s.n('RGBToBW'); s.set(o.inputs[0],c); return o.outputs[0]
    def bump(s,h,strength=1,dist=.01,normal=None):
        o=s.n('Bump'); s.set(o.inputs['Height'],h); s.set(o.inputs['Strength'],strength); s.set(o.inputs['Distance'],dist); s.set(o.inputs['Normal'],normal); return o.outputs[0]
    def nmap(s,c,strength=1,uv=''): o=s.n('NormalMap',uv_map=uv); s.set(o.inputs['Color'],c); s.set(o.inputs['Strength'],strength); return o.outputs[0]
    def fres(s,ior=1.45,normal=None): o=s.n('Fresnel'); s.set(o.inputs[0],ior); s.set(o.inputs[1],normal); return o.outputs[0]
    def lw(s,b=.5,k='Facing',normal=None): o=s.n('LayerWeight'); s.set(o.inputs[0],b); s.set(o.inputs[1],normal); return o.outputs[k]
    def pb(s,color=.5,rough=.5,normal=None,metal=0,**k):
        o=s.n('BsdfPrincipled'); s.set(o.inputs['Base Color'],color); s.set(o.inputs['Roughness'],rough); s.set(o.inputs['Normal'],normal); s.set(o.inputs['Metallic'],metal)
        for a,b in k.items(): s.set(o.inputs[a.replace('_',' ')],b)
        return o.outputs[0]
    def bsdf(s,t,**k):
        o=s.n('Bsdf'+t); 
        for a,b in k.items(): s.set(o.inputs[a.replace('_',' ')],b)
        return o.outputs[0]
    def emit(s,c,e=1): o=s.n('Emission'); s.set(o.inputs[0],c); s.set(o.inputs[1],e); return o.outputs[0]
    def mixs(s,f,a,b): o=s.n('MixShader'); s.set(o.inputs[0],f); s.set(o.inputs[1],a); s.set(o.inputs[2],b); return o.outputs[0]
    def adds(s,a,b): o=s.n('AddShader'); s.set(o.inputs[0],a); s.set(o.inputs[1],b); return o.outputs[0]
    def lp(s,k): return s.n('LightPath').outputs[k]
    def done(s,surf=None,disp=None,vol=None,true_disp=False):
        s.set(s.out.inputs['Surface'],surf)
        if vol is not None: s.set(s.out.inputs['Volume'],vol)
        if disp is not None: s.set(s.out.inputs['Displacement'],disp); s.m.displacement_method='BOTH' if true_disp else 'BUMP'
        return s.m
    def disp(s,h,scale=.1,mid=.5): o=s.n('Displacement'); s.set(o.inputs['Height'],h); s.set(o.inputs['Scale'],scale); s.set(o.inputs['Midlevel'],mid); return o.outputs[0]
def plain(name,color,rough=.6,**k): g=G(name); return g.done(g.pb(color,rough,**k))

# ---------------------------------------------------------------- scene
def camera(pos,target,lens=35,fstop=None,focus=None,sensor=36,roll=0,shift=(0,0)):
    c=bpy.data.cameras.new('Cam'); o=bpy.data.objects.new('Cam',c); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera=o
    d=Vector(target)-Vector(pos); q=d.to_track_quat('-Z','Y'); o.matrix_world=Matrix.Translation(Vector(pos))@q.to_matrix().to_4x4()@Matrix.Rotation(roll,4,'Z')
    c.lens=lens; c.sensor_width=sensor; c.sensor_fit='HORIZONTAL'; c.clip_end=20000; c.clip_start=.05; c.shift_x,c.shift_y=shift
    if fstop: c.dof.use_dof=True; c.dof.aperture_fstop=fstop; c.dof.focus_distance=focus or d.length; c.dof.aperture_blades=7
    return o
def fov_lens(vfov,aspect,sensor=36): return sensor/(2*math.tan(math.radians(vfov)/2)*aspect)
def cycles(w,h,spp=64,thr=.03,denoise=True,bounces=(8,3,3,8,24),clamp=8,threads=4,exposure=0):
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=thr>0; c.adaptive_threshold=thr or .01; c.adaptive_min_samples=min(16,spp)
    c.max_bounces,c.diffuse_bounces,c.glossy_bounces,c.transmission_bounces,c.transparent_max_bounces=bounces; c.sample_clamp_indirect=clamp; c.use_denoising=denoise
    c.caustics_reflective=c.caustics_refractive=False; c.blur_glossy=.5; c.use_light_tree=True; s.render.use_persistent_data=False; c.debug_use_spatial_splits=False; c.debug_use_compact_bvh=True
    s.render.resolution_x,s.render.resolution_y,s.render.resolution_percentage=w,h,100; s.render.threads_mode='FIXED'; s.render.threads=threads; s.view_settings.view_transform='Raw'; s.view_settings.exposure=exposure
    return s
def render(path,passes=('z','position','cryptomatte')):
    s=bpy.context.scene; vl=s.view_layers[0]; vl.use_pass_z='z' in passes; vl.use_pass_position='position' in passes; vl.use_pass_diffuse_color='diffcol' in passes; vl.use_pass_mist=False
    s.render.film_transparent=False; f=s.render.image_settings; 
    try: f.media_type='MULTI_LAYER_IMAGE'
    except Exception: pass
    f.file_format='OPEN_EXR_MULTILAYER'; f.color_depth='32' if 'position' in passes else '16'; f.exr_codec='ZIP'; s.render.filepath=path; bpy.ops.render.render(write_still=True)
def instances(name,me,Ms,c=None):
    """Linked duplicates of one mesh at many 4x4 matrices."""
    c=c or bpy.context.scene.collection; r=[]
    for i,M in enumerate(Ms):
        o=bpy.data.objects.new(f'{name}.{i}',me); o.matrix_world=Matrix(M.tolist()); c.objects.link(o); r.append(o)
    return r
