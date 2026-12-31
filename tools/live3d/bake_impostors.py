"""Renders one plant from N x N directions over the upper hemisphere (hemi-octahedral grid).
Passes per view: light from the sun only, light from the sky only, coverage, depth. Writes raw/<name>.npz"""
from live_paths import *
import sys,os,time,math
from bl import *; import OpenEXR
SUN=(20.,238.)   # elevation, compass bearing
def sunvec(): e,a=map(math.radians,SUN); return np.array([math.sin(a)*math.cos(e),math.cos(a)*math.cos(e),math.sin(e)])
def oct_dir(u,v):
    """u,v in 0..1 -> unit vector on the upper hemisphere (z up)"""
    x,y=u*2-1,v*2-1; px,py=(x+y)/2,(x-y)/2; z=1-abs(px)-abs(py); d=np.array([px,py,max(z,0)]); return d/np.linalg.norm(d)
def basis(d):
    r=np.cross([0,0,1.],d); n=np.linalg.norm(r); r=r/n if n>1e-4 else np.array([1.,0,0]); return r,np.cross(d,r)
def neutral(mats):
    for m in mats:
        t=m.node_tree
        for n in list(t.nodes):
            if n.bl_idname=='ShaderNodeObjectInfo':
                v=t.nodes.new('ShaderNodeValue'); v.outputs[0].default_value=.5
                for l in list(n.outputs['Random'].links): t.links.new(v.outputs[0],l.to_socket)
def setup(me,px,spp):
    s=bpy.context.scene; o=obj(me,'tree'); o.location=(0,0,0)
    V=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',V); V=V.reshape(-1,3); lo,hi=np.percentile(V,.02,0),np.percentile(V,99.98,0); lo[2]=min(0,lo[2]); c=np.array([(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,(lo[2]+hi[2])/2]); R=float(np.percentile(np.linalg.norm(V-c,axis=1),99.9))*1.02
    cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=2*R; cam.clip_start=.01; cam.clip_end=10*R; co=bpy.data.objects.new('c',cam); s.collection.objects.link(co); s.camera=co
    l=bpy.data.lights.new('sun','SUN'); l.energy=1; l.angle=math.radians(1.2); lo_=bpy.data.objects.new('sun',l); lo_.matrix_world=Vector(sunvec()).to_track_quat('Z','Y').to_matrix().to_4x4(); s.collection.objects.link(lo_)
    # sky: brighter overhead (neighbours hide the horizon in a forest), dim ground bounce from below; irradiance on level ground = 1
    g=G('w',True); z=g.sep(g.geo('Incoming'))[2]; z=g.mul(z,-1); up=g.smooth(z,0,.85,.30,1.0); lum=g.mix(g.smooth(z,-.05,.05),(.10,.10,.10),up); b=g.n('Background'); g.t.links.new(lum,b.inputs[0]); zz=(np.arange(2000)+.5)/2000; k=np.clip(zz/.85,0,1); k=.30+.70*k*k*(3-2*k); irr=2*np.pi*(k*zz).mean(); b.inputs[1].default_value=1/irr; w=g.done(b.outputs[0]); s.world=w
    vl=s.view_layers[0]
    for n in('sun','sky'): vl.lightgroups.add(name=n)
    lo_.lightgroup='sun'; w.lightgroup='sky'
    cycles(px,px,spp,0,denoise=False,bounces=(6,4,2,4,8),clamp=4); s.render.film_transparent=True; s.render.use_persistent_data=True; s.cycles.filter_width=1.2
    vl.use_pass_mist=True; m=w.mist_settings; m.start=0; m.depth=4*R; m.falloff='LINEAR'; f=s.render.image_settings; f.media_type='MULTI_LAYER_IMAGE'; f.file_format='OPEN_EXR_MULTILAYER'; f.color_depth='16'; f.exr_codec='ZIP'
    return co,c,R
def shoot(co,c,R,d,path):
    r,u=basis(d); p=c+d*2*R; M=np.eye(4); M[:3,0]=r; M[:3,1]=u; M[:3,2]=d; M[:3,3]=p; co.matrix_world=Matrix(M.tolist()); bpy.context.scene.render.filepath=path; bpy.ops.render.render(write_still=True)
    ch={}
    for q in OpenEXR.File(path,separate_channels=True).parts: ch.update({k:np.asarray(v.pixels,'f4') for k,v in q.channels.items()})
    g=lambda t,c_:next(v for k,v in ch.items() if t in k and k.endswith('.'+c_))
    a=np.clip(g('.Combined.','A'),0,1); mi=next(v for k,v in ch.items() if '.Mist.' in k); mi=mi[...,0] if mi.ndim==3 else mi
    dep=1-(1-mi)/np.maximum(a,1e-3)                       # 0..1 over 4R, averaged over the covered part
    h=(.5-np.clip(dep,.25,.75))*4                         # height towards the viewer: +1 = front of the sphere, -1 = back
    return np.stack([g('Combined_sun','R'),g('Combined_sun','G'),g('Combined_sun','B')],-1),np.stack([g('Combined_sky','R'),g('Combined_sky','G'),g('Combined_sky','B')],-1),a,h
def load(name,f=MOCK+'/flora.blend'):
    with bpy.data.libraries.load(f,link=False) as (a,b): b.meshes=[name]
    m=b.meshes[0]; neutral(m.materials); return m
if __name__=='__main__':
    names,N,px,spp=sys.argv[1].split(','),int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); D=LIVE+'raw/'
    only=[int(x) for x in sys.argv[5].split(',')] if len(sys.argv)>5 else None
    for name in names:
        if not only and os.path.exists(D+name+'.npz'): print('have',name); continue
        reset(); t=time.time(); me=load(name); co,c,R=setup(me,px,spp); S=np.zeros((N*px,N*px,3),'f4'); K=S.copy(); A=np.zeros((N*px,N*px),'f4'); H=A.copy(); tmp=f'/dev/shm/imp_{os.getpid()}.exr'
        for j in range(N):
            for i in range(N):
                if only and j*N+i not in only: continue
                s,k,a,h=shoot(co,c,R,oct_dir(i/(N-1),j/(N-1)),tmp); y=slice(j*px,(j+1)*px); x=slice(i*px,(i+1)*px); S[y,x]=s;K[y,x]=k;A[y,x]=a;H[y,x]=h
        n512=px*2; bpy.context.scene.render.resolution_x=bpy.context.scene.render.resolution_y=n512; bpy.context.scene.cycles.samples=32; _,_,sa,_=shoot(co,c,R,sunvec(),tmp)
        np.savez(D+(name if not only else name+'_test')+'.npz',sun=S.astype('f2'),sky=K.astype('f2'),a=A.astype('f2'),h=H.astype('f2'),shadow=sa.astype('f2'),c=c,R=R,N=N,px=px); os.remove(tmp); print(name,'R',round(R,2),'c',c.round(2),'time',round(time.time()-t,1),flush=True)
