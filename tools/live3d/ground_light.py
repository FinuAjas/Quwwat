"""Light on everything one can stand on, seen from straight above: irradiance / pi, sun and shadows included, with every car, plant, person and decoration in place.
usage: ground_light.py <px per metre> <samples> [x0 y0 x1 y1] -> raw/light_<width>.npy"""
from live_paths import *
from bake_world import *; import OpenEXR
D=LIVE; MOVING=('Play_Swing_0','Play_Swing_1','Play_Roundabout_Steel')
def white():
    """for the camera every ground surface is plain white, so the picture holds nothing but light; all other rays still meet the real colours"""
    done=set()
    for o in bpy.data.objects:
        if o.type!='MESH' or not isground(o): continue
        for m in o.data.materials:
            if not m or m.name in done or not m.node_tree: continue
            done.add(m.name); t=m.node_tree; e=next(n for n in t.nodes if n.bl_idname=='ShaderNodeOutputMaterial' and n.is_active_output); src=e.inputs['Surface'].links[0].from_socket; lp=t.nodes.new('ShaderNodeLightPath'); d=t.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs['Color'].default_value=(1,1,1,1); d.inputs['Roughness'].default_value=0; x=t.nodes.new('ShaderNodeMixShader')
            t.links.new(lp.outputs['Is Camera Ray'],x.inputs[0]); t.links.new(src,x.inputs[1]); t.links.new(d.outputs[0],x.inputs[2]); t.links.new(x.outputs[0],e.inputs['Surface'])
    print('surfaces',len(done))
if __name__=='__main__':
    k,spp=float(sys.argv[1]),int(sys.argv[2]); rect=tuple(map(float,sys.argv[3:7])) if len(sys.argv)>6 else RECT; t=time.time(); bpy.ops.wm.open_mainfile(filepath=D+'world2.blend'); print('opened',round(time.time()-t,1),'s',flush=True); __import__('gate_apply').apply(); __import__('cars_row').apply(); white(); seen=gone=0
    for o in bpy.data.objects:
        if o.type not in('MESH','CURVE'): continue
        o.visible_camera=isground(o); seen+=o.visible_camera
        if o.get('zone') in('swing0','swing1','riders') or o.name.startswith(MOVING): o.visible_shadow=o.visible_diffuse=False; gone+=1   # they move: no fixed shadow
    x0,y0,x1,y1=rect; ortho(*rect); W,H=int(round((x1-x0)*k)),int(round((y1-y0)*k)); sc=cycles(W,H,spp,0,denoise=True,bounces=(5,4,1,2,12),clamp=6); c=sc.cycles; c.denoiser='OPENIMAGEDENOISE'; c.denoising_input_passes='RGB_ALBEDO_NORMAL'; c.denoising_prefilter='FAST'; c.use_auto_tile=False; c.filter_width=1.0; sc.render.film_transparent=False
    print('light',W,H,'spp',spp,'visible',seen,'moving',gone,flush=True); f=sc.render.image_settings; f.media_type='IMAGE'; f.file_format='OPEN_EXR'; f.color_depth='16'; f.exr_codec='ZIP'; p=f'/dev/shm/light_{W}.exr'; sc.render.filepath=p; bpy.ops.render.render(write_still=True); ch=OpenEXR.File(p).channels(); a=ch['RGBA'].pixels if 'RGBA' in ch else ch['RGB'].pixels; L=np.asarray(a,'f2')[...,:3]; np.save(D+f'raw/light_{W}{"_part" if len(sys.argv)>6 else ""}.npy',L); os.remove(p); print('rendered',round(time.time()-t,1),'s',L.shape,'p5 p50 p99 max',np.percentile(L.astype('f4').mean(-1),[5,50,99,100]).round(3),flush=True)
