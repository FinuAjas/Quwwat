"""Light at any list of points: every point gets a tiny white square that owns one texel of a picture, and Cycles bakes that picture.
The squares are invisible to all light rays, so they never shade each other or the scene."""
from live_paths import *
import sys,time
from bl import *
def squares(P,N,size=.012,off=.012):
    P=np.asarray(P,'f8'); N=np.asarray(N,'f8'); N=N/np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]; n=len(P); W=int(np.ceil(np.sqrt(n))); a=np.where(np.abs(N[:,2:])<.9,[[0,0,1.]],[[1.,0,0]]); u=np.cross(a,N); u/=np.linalg.norm(u,axis=1)[:,None]; v=np.cross(N,u); c=P+N*(np.asarray(off).reshape(-1,1) if np.ndim(off) else off)
    V=np.stack([c-u*size-v*size,c+u*size-v*size,c+u*size+v*size,c-u*size+v*size],1).reshape(-1,3); F=np.arange(4*n).reshape(-1,4); i=np.arange(n); x,y=(i%W)/W,(i//W)/W; e=1/W; uv=np.stack([np.c_[x,y],np.c_[x+e,y],np.c_[x+e,y+e],np.c_[x,y+e]],1).reshape(-1,2)
    im=bpy.data.images.new('probe',W,W,alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'; m=bpy.data.materials.new('probe'); m.use_nodes=True; t=m.node_tree; b=next(k for k in t.nodes if k.bl_idname=='ShaderNodeBsdfPrincipled'); b.inputs['Base Color'].default_value=(1,1,1,1); b.inputs['Specular IOR Level'].default_value=0; b.inputs['Roughness'].default_value=1; q=t.nodes.new('ShaderNodeTexImage'); q.image=im; t.nodes.active=q; q.select=True
    me=mesh_data('probes',V,F,uv=uv,mats=[m],smooth=False); o=obj(me,'probes')
    for k in('visible_diffuse','visible_glossy','visible_transmission','visible_volume_scatter','visible_shadow'): setattr(o,k,False)
    return o,im,W
def bake(o,im,W,n,kind,spp):
    """kind: 'sky' = light from the sky, direct and bounced; 'bounce' = sunlight after its first bounce; 'sun' = direct sunlight. Returns irradiance / pi"""
    sc=bpy.context.scene; sun=[l for l in bpy.data.objects if l.type=='LIGHT']; bg=[k for k in sc.world.node_tree.nodes if k.bl_idname=='ShaderNodeBackground'][0].inputs[1]; keep=bg.default_value
    for l in sun: l.hide_render=(kind=='sky')
    if kind!='sky': bg.default_value=0
    sc.render.engine='CYCLES'; c=sc.cycles; c.samples=spp; c.use_adaptive_sampling=False; c.max_bounces,c.diffuse_bounces,c.glossy_bounces,c.transmission_bounces,c.transparent_max_bounces=5,4,1,2,12; c.sample_clamp_indirect=6; c.use_denoising=False; c.device='CPU'; c.caustics_reflective=c.caustics_refractive=False; c.debug_use_compact_bvh=True; sc.render.threads_mode='FIXED'; sc.render.threads=4; sc.render.use_persistent_data=False
    for q in bpy.context.view_layer.objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active=o; t=time.time(); f={'sky':{'DIRECT','INDIRECT'},'bounce':{'INDIRECT'},'sun':{'DIRECT'}}[kind]
    bpy.ops.object.bake(type='DIFFUSE',pass_filter=f,margin=0,use_clear=True); x=np.empty(W*W*4,'f4'); im.pixels.foreach_get(x); x=x.reshape(W*W,4)[:n,:3].copy()
    for l in sun: l.hide_render=False
    bg.default_value=keep; print('probes',kind,n,'spp',spp,round(time.time()-t,1),'s mean',x.mean(0).round(3),flush=True); return x
def light(P,N,kinds=('sky','bounce','sun'),spp=64,off=.012,size=.012):
    o,im,W=squares(P,N,size,off); r={k:bake(o,im,W,len(P),k,spp) for k in kinds}; bpy.data.objects.remove(o); return r
