"""Small corrections of the ground light: usage: ground_spots.py <spp> [+] x0,y0,x1,y1 ... (metres) -> raw/spots.npz (rows and columns of the 4096 px picture); with + the older ones stay"""
from live_paths import *
from ground_light import *; import gate_apply,cars_row
K=4096/224
if __name__=='__main__':
    spp=int(sys.argv[1]); t=time.time(); bpy.ops.wm.open_mainfile(filepath=D+'world2.blend'); gate_apply.apply(); cars_row.apply(); white(); more='+' in sys.argv; out=dict(np.load(D+'raw/spots.npz')) if more else {}; n0=len(out)//2
    for o in bpy.data.objects:
        if o.type not in('MESH','CURVE'): continue
        o.visible_camera=isground(o)
        if o.get('zone') in('swing0','swing1','riders') or o.name.startswith(MOVING): o.visible_shadow=o.visible_diffuse=False
    for n,a in enumerate((q for q in sys.argv[2:] if q!='+'),n0):
        x0,y0,x1,y1=map(float,a.split(',')); i0,i1,j0,j1=round((x0+96)*K),round((x1+96)*K),round((84-y1)*K),round((84-y0)*K); W,H=i1-i0,j1-j0; ortho(i0/K-96,84-j1/K,i1/K-96,84-j0/K); sc=cycles(W,H,spp,0,denoise=True,bounces=(5,4,1,2,12),clamp=6); c=sc.cycles; c.denoiser='OPENIMAGEDENOISE'; c.denoising_input_passes='RGB_ALBEDO_NORMAL'; c.denoising_prefilter='FAST'; c.use_auto_tile=False; c.filter_width=1.0; sc.render.film_transparent=False; sc.render.use_persistent_data=True
        f=sc.render.image_settings; f.media_type='IMAGE'; f.file_format='OPEN_EXR'; f.color_depth='16'; f.exr_codec='ZIP'; p=f'/dev/shm/spot_{n}.exr'; sc.render.filepath=p; bpy.ops.render.render(write_still=True); ch=OpenEXR.File(p).channels(); q=ch['RGBA'].pixels if 'RGBA' in ch else ch['RGB'].pixels; out[f'{n}']=np.asarray(q,'f4')[...,:3]; out[f'{n}at']=np.array([i0,i1,j0,j1]); os.remove(p); print(n,W,H,round(time.time()-t,1),'s',flush=True)
    np.savez(D+'raw/spots.npz',**out)
