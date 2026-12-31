"""What a car or a window mirrors: a full panorama from the middle of the site. usage: env_probe.py x y height_above_ground width spp -> raw/env.exr"""
from live_paths import *
import sys,os,time; from bake_world import *
if __name__=='__main__':
    x,y,h,W,spp=float(sys.argv[1]),float(sys.argv[2]),float(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]); opened(); dg=bpy.context.evaluated_depsgraph_get(); hit,p,n,i,o,m=bpy.context.scene.ray_cast(dg,(x,y,60),(0,0,-1)); print('stands on',o.name if hit else None,p,flush=True)
    c=bpy.data.cameras.new('pano'); c.type='PANO'
    for q in(c,getattr(c,'cycles',None)):
        try: q.panorama_type='EQUIRECTANGULAR'; print('set on',q); break
        except Exception as e: print(e)
    c.clip_end=4000; q=bpy.data.objects.new('pano',c); q.location=(x,y,p.z+h); q.rotation_euler=(math.pi/2,0,0); bpy.context.scene.collection.objects.link(q); bpy.context.scene.camera=q; t=time.time()
    sc=cycles(W,W//2,spp,.02,denoise=True,bounces=(5,3,2,2,12),clamp=6); sc.render.film_transparent=False; out(D+'raw/env.exr',W,W//2); print('rendered',round(time.time()-t,1),'s',flush=True)
