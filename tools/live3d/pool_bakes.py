"""Three small bakes at the pool, world opened once: light per vertex on the fountain, light on the water surface, and the panorama the water mirrors.
usage: pool_bakes.py [spp vertex] [spp picture] [spp panorama] -> raw/structures_fountain.npz, raw/light_water.npy + .json, raw/pool_env.exr"""
from live_paths import *
from bake_world import *; import structures as S
from probes import light as probe
if __name__=='__main__':
    a,b,c=(list(map(int,sys.argv[1:4]))+[256,48,96])[:3] if len(sys.argv)>3 else (256,48,96); t=time.time(); rng=np.random.default_rng(3);
    o=next(o for o in site_io.load() if o['name']=='Fountain_Base'); T=S.divide(S.parts(o,rng),.35); print('fountain',len(T),'triangles',flush=True)
    bpy.ops.wm.open_mainfile(filepath=D+'world2.blend'); print('opened',round(time.time()-t,1),'s',flush=True)
    names=[q.name for q in bpy.data.objects if 'ountain' in q.name or 'spray' in q.name.lower() or 'drop' in q.name.lower() or 'Pool_W' in q.name]; print(names,flush=True)
    for q in bpy.data.objects:
        if 'spray' in q.name.lower() or 'drop' in q.name.lower() or q.name=='Fountain_Spray': q.hide_render=True
        if q.get('zone') in('swing0','swing1','riders') or q.name.startswith(('Play_Swing_0','Play_Swing_1','Play_Roundabout_Steel')): q.visible_shadow=q.visible_diffuse=False
    # 1. the fountain's stones
    key=np.concatenate([np.round(T[...,:3]*1000),np.round(T[...,3:6]*60),np.round(T[...,6:8]*400)],-1).reshape(-1,8).astype('i8'); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.reshape(-1); V=T.reshape(-1,12)[ix]; F=inv.reshape(-1,3)
    cen=np.repeat(T[...,:3].mean(1),3,0)-T[...,:3].reshape(-1,3); d=np.linalg.norm(cen,axis=1); cen*=np.minimum(.25,.10/np.maximum(d,1e-6))[:,None]; s=np.zeros((len(V),3)); np.add.at(s,inv,cen); s/=np.bincount(inv,minlength=len(V))[:,None]
    r=probe(V[:,:3]+s,V[:,3:6],('sky','bounce'),a,.012); L=r['sky']+r['bounce']; nm='Fountain_Base'; np.savez(D+'raw/structures_fountain.npz',**{nm+'|V':V.astype('f4'),nm+'|F':F.astype('i4'),nm+'|L':L.astype('f4'),nm+'|mat':np.array(o['mat'])}); print('fountain light',L.mean(0).round(3),np.percentile(L.mean(1),[1,50,99]).round(3),len(V),flush=True)
    # 2. light on a white sheet at the height of the water
    water=next(q for q in bpy.data.objects if q.name.startswith('Pool_Water')); water.hide_render=True; k=4096/224.; x0,y0=-96.,-84.; i0,i1=int((-57.5-x0)*k),int((-22.-x0)*k)+1; j0,j1=int((26.-y0)*k),int((48.-y0)*k)+1; rect=(x0+i0/k,y0+j0/k,x0+i1/k,y0+j1/k)
    m=bpy.data.materials.new('sheet'); m.use_nodes=True; n=m.node_tree; e=next(q for q in n.nodes if q.bl_idname=='ShaderNodeOutputMaterial'); w=n.nodes.new('ShaderNodeBsdfDiffuse'); w.inputs['Color'].default_value=(1,1,1,1); n.links.new(w.outputs[0],e.inputs['Surface'])
    P=np.array([[rect[0]-1,rect[1]-1,7.715],[rect[2]+1,rect[1]-1,7.715],[rect[2]+1,rect[3]+1,7.715],[rect[0]-1,rect[3]+1,7.715]]); sheet=obj(mesh_data('sheet',P,np.array([[0,1,2,3]]),mats=[m],smooth=False),'sheet')
    for q in('visible_diffuse','visible_glossy','visible_transmission','visible_volume_scatter','visible_shadow'): setattr(sheet,q,False)
    was={q.name:q.visible_camera for q in bpy.data.objects if q.type in('MESH','CURVE')}
    for q in bpy.data.objects:
        if q.type in('MESH','CURVE'): q.visible_camera=q is sheet or q.name==sheet.name
    ortho(*rect); W,H=i1-i0,j1-j0; sc=cycles(W,H,b,0,denoise=True,bounces=(5,4,1,2,12),clamp=6); q=sc.cycles; q.denoiser='OPENIMAGEDENOISE'; q.denoising_input_passes='RGB_ALBEDO_NORMAL'; q.denoising_prefilter='FAST'; q.filter_width=1.0; sc.render.film_transparent=False
    f=sc.render.image_settings; f.media_type='IMAGE'; f.file_format='OPEN_EXR'; f.color_depth='16'; f.exr_codec='ZIP'; p='/dev/shm/light_water.exr'; sc.render.filepath=p; bpy.ops.render.render(write_still=True); ch=OpenEXR.File(p).channels(); A=ch['RGBA'].pixels if 'RGBA' in ch else ch['RGB'].pixels; L=np.asarray(A,'f2')[...,:3]; np.save(D+'raw/light_water.npy',L); json.dump(dict(i0=i0,j0=j0,W=W,H=H),open(D+'raw/light_water.json','w')); print('water',W,H,np.percentile(L.astype('f4').mean(-1),[5,50,99]).round(3),round(time.time()-t,1),'s',flush=True)
    # 3. what the water mirrors: everything but the fountain, seen from just above the water in the middle of the pool
    for q in bpy.data.objects:
        if q.name in was: q.visible_camera=was[q.name]
        if q.name.startswith('Fountain'): q.hide_render=True
    sheet.hide_render=True; water.hide_render=False; water.visible_camera=False
    cam=bpy.data.cameras.new('pano'); cam.type='PANO'
    for q in(cam,getattr(cam,'cycles',None)):
        try: q.panorama_type='EQUIRECTANGULAR'; print('set on',q); break
        except Exception as x: print(x)
    cam.clip_end=4000; q=bpy.data.objects.new('pano',cam); q.location=(-39.75,36.75,7.76); q.rotation_euler=(math.pi/2,0,0); bpy.context.scene.collection.objects.link(q); bpy.context.scene.camera=q
    sc=cycles(1024,512,c,.02,denoise=True,bounces=(5,3,2,2,12),clamp=6); sc.render.film_transparent=False; out(D+'raw/pool_env.exr',1024,512); print('panorama',round(time.time()-t,1),'s',flush=True)
