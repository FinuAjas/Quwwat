"""Every person of the mockup scene as plain arrays: own colour, cut-out hair, how open each spot is. -> raw/people/<name>.npz
usage: people_src.py <blend> <collection> [names...]   (names: only these meshes)"""
from live_paths import *
import sys,os,time
from bl import *
S=LIVE; O=S+'raw/people/'; os.makedirs(O,exist_ok=True)
def principled(t): return [n for n in t.nodes if n.type=='BSDF_PRINCIPLED']
def rewire(m,mode):
    """material -> plain emission of its base colour, or of its opacity"""
    m=m.copy(); t=m.node_tree; out=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output); e=t.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=1; pb=principled(t); src=None; const=None
    if mode=='alb':
        if pb: s=pb[0].inputs['Base Color']; src=s.links[0].from_socket if s.is_linked else None; const=tuple(s.default_value)
        else: const=(.5,.5,.5,1)
    else:
        mix=[n for n in t.nodes if n.type=='MIX_SHADER' and any(l.from_node.type=='BSDF_TRANSPARENT' for i in n.inputs if i.is_linked for l in i.links)]; const=(1,1,1,1)
        if mix: s=mix[0].inputs[0]; src=s.links[0].from_socket if s.is_linked else None; const=(s.default_value,)*3+(1,)
    if src is not None: t.links.new(src,e.inputs[0])
    else: e.inputs[0].default_value=const
    t.links.new(e.outputs[0],out.inputs['Surface']); return m
def bake(o,kind,spp,attr):
    me=o.data; a=me.color_attributes.get(attr) or me.color_attributes.new(attr,'FLOAT_COLOR','POINT'); me.color_attributes.active_color=a; sc=bpy.context.scene; sc.render.engine='CYCLES'; c=sc.cycles; c.samples=spp; c.use_denoising=False; c.use_adaptive_sampling=False; c.device='CPU'; c.debug_use_compact_bvh=False; sc.render.threads_mode='FIXED'; sc.render.threads=4; sc.render.bake.target='VERTEX_COLORS'; sc.render.bake.margin=0
    for q in bpy.context.view_layer.objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.bake(type=kind); x=np.empty(len(me.vertices)*4,'f4'); a=me.color_attributes[attr]; a.data.foreach_get('color',x); return x.reshape(-1,4)[:,:3].copy()
def arrays(me):
    n=len(me.vertices); v=np.empty(n*3,'f4'); me.vertices.foreach_get('co',v); nn=np.empty(n*3,'f4'); me.vertex_normals.foreach_get('vector',nn); me.calc_loop_triangles(); k=len(me.loop_triangles); t=np.empty(k*3,'i4'); me.loop_triangles.foreach_get('vertices',t); mi=np.empty(k,'i4'); me.loop_triangles.foreach_get('material_index',mi); return v.reshape(-1,3),nn.reshape(-1,3),t.reshape(-1,3),mi
def bald(me):
    import bmesh; k=[i for i,m in enumerate(me.materials) if m and m.name.startswith('strand')]
    if k: bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.material_index in k],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS'); bm.to_mesh(me); bm.free()
def one(me,geo=True):
    t0=time.time(); bald(me); o=obj(me,'one'); keep=list(me.materials); lab=np.array([m.name.split('.')[0] if m else '' for m in keep]); hair=any(l in('hair','brow') for l in lab); D={}
    for mode in ['alb']+(['alpha'] if hair and geo else []):
        for i,m in enumerate(keep): me.materials[i]=rewire(m,mode)
        D[mode]=bake(o,'EMIT',4,mode)
    if geo:
        bpy.context.scene.world.light_settings.distance=5
        for i,m in enumerate(keep): me.materials[i]=keep[i]
        D['ao']=bake(o,'AO',48,'ao')[:,0]; v,n,t,mi=arrays(me); D.update(pos=v,nor=n,tri=t,mat=mi,lab=lab)
    bpy.data.objects.remove(o); bpy.context.view_layer.update(); print(me.name,len(me.vertices),round(time.time()-t0,1),'s mean colour',D['alb'].mean(0).round(3),flush=True); return D
if __name__=='__main__':
    src,cn=sys.argv[1],sys.argv[2]; only=sys.argv[3:]; reset(); 
    if not bpy.context.scene.world: bpy.context.scene.world=bpy.data.worlds.new('w')
    with bpy.data.libraries.load(src,link=False) as (a,b): b.meshes=[m for m in a.meshes if (m in only if only else m.split('.')[0].startswith(('m_','f_','s_','k_')) or m.split('.')[0] in('boy','girl','groom','bride'))]
    done={f[:-4] for f in os.listdir(O)}
    for m in b.meshes:
        base=m.name.split('.')[0]
        if m.name in done and not only: continue
        np.savez_compressed(O+m.name+'.npz',**one(m,geo=(m.name==base or base+'.npz' not in os.listdir(O))))
