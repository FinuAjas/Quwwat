"""The whole site as in the mockup pictures, with the live scene's own trees and sun, ready for baking.
usage: bake_world.py ground <px per metre> <spp> | terrain <px> <spp>"""
from live_paths import *
import sys,os,time
import numpy as np,json,math; from bl import *; import shots,world,stage,OpenEXR,site_io
D=LIVE; EL,AZ=20.,238.
RECT=(-96.,-84.,128.,84.)   # x0,y0,x1,y1 of the detailed ground picture (metres, y = north)
def shot():
    sh=dict(shots.get('home')); sh.update(sun=(EL,AZ),dir=MOCK+'/out/live',name='home'); d=sh['dir']
    if not os.path.exists(d+'/sky.exr'): z=np.load(D+'sky.npz'); OpenEXR.File({'compression':OpenEXR.ZIP_COMPRESSION,'type':OpenEXR.scanlineimage},{'RGB':z['eq'].astype('f4')}).write(d+'/sky.exr'); np.savez(d+'/sky.npz',T=z['T'],E=z['E'],amb=z['amb'],sun=z['sun'])
    return sh
NAMES=['mangoA','mangoB','mangoC','jackA','jackB','teakA','rainA','rainB','ashoka','cocoA','cocoB','cocoC','arecaA','arecaB']
def trees(w,near=None):
    z=np.load(D+'raw_trees.npz'); T,mir=z['T'],z['mir']; a=math.radians(AZ); side=np.array([-math.cos(a),math.sin(a)]); S=np.eye(3); S[:2,:2]-=2*np.outer(side,side); c=col('trees'); w.trees=[]; n=0; w.F=world.lib(world.HERE+'/flora.blend')
    for i,t in enumerate(T):
        if near and (t[0]<RECT[0]-near or t[0]>RECT[2]+near or t[1]<RECT[1]-near or t[1]>RECT[3]+near): continue
        M=np.eye(4); M[:3,:3]=(S if mir[i] else np.eye(3))*t[3]; M[:3,3]=t[:3]; o=bpy.data.objects.new('tree',w.F[NAMES[int(t[4])]]); o.matrix_world=Matrix(M.tolist()); c.objects.link(o); w.trees.append((t[0],t[1],t[2],8)); n+=1
    w.log('trees',n)
def lowplants(w):
    """hedges, shrubs and flower beds, placed as in the mockup"""
    keep=w.O; w.O={k:o for k,o in keep.items() if not k.startswith('Trees_') or k.startswith(('Trees_shrub','Trees_flower','Trees_hedge'))}; t=w.trees; w.plants(far=False); w.O=keep; w.trees=t
def build(near=None,people=True):
    sh=shot(); w=world.World(sh); w.sit={}; w.arch(); w.ground(); trees(w,near); lowplants(w); w.nature(); w.light(); w.K=None; w.cars([]); w.rocks()
    stage.poolside(w,False); stage.driveway(w); stage.playing(w); stage.wedding(w,False); __import__('benches').clear(); w.log('built',len(bpy.data.objects)); return w
def ortho(x0,y0,x1,y1,z=140.):
    c=bpy.data.cameras.new('top'); c.type='ORTHO'; c.ortho_scale=max(x1-x0,y1-y0); c.clip_end=400; o=bpy.data.objects.new('top',c); o.location=((x0+x1)/2,(y0+y1)/2,z); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera=o
GROUND=('Terrain','Road_','Pool_Deck','Pool_Coping','Play_Surface','Play_Rim','TurningHead','Garden_Paths','Garden_Walks','Garden_Edging','Garden_Coping','Garden_Walls','Bank_Walls','MainBuilding_Plinth','PrayerHall_Plinth','SecurityCabin_Plinth','Amphi_Seats','Amphi_Risers','Amphi_Steps','Amphi_Wall','Amphi_Stage','Detail_ground_')
def passes(vl):
    vl.use_pass_diffuse_direct=vl.use_pass_diffuse_indirect=vl.use_pass_diffuse_color=True; vl.use_pass_normal=True; vl.use_pass_z=True
def out(path,w,h):
    s=bpy.context.scene; f=s.render.image_settings; f.media_type='MULTI_LAYER_IMAGE'; f.file_format='OPEN_EXR_MULTILAYER'; f.color_depth='16'; f.exr_codec='ZIP'; s.render.filepath=path; bpy.ops.render.render(write_still=True)
def isground(o): return o.name.startswith(GROUND) or o.name.split('.')[0] in('fill','rug')
def matte():
    """only diffuse light on the ground surfaces: it looks the same from every side"""
    for o in bpy.data.objects:
        if o.type=='MESH' and isground(o):
            for m in o.data.materials:
                if m and m.node_tree:
                    for n in m.node_tree.nodes:
                        if n.bl_idname=='ShaderNodeBsdfPrincipled':
                            for k in('Specular IOR Level','Coat Weight','Metallic'):
                                q=n.inputs[k]
                                for l in list(q.links): m.node_tree.links.remove(l)
                                q.default_value=0
def opened():
    t=time.time(); bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); print('opened',len(bpy.data.objects),round(time.time()-t,1),'s',flush=True)
def ground(k,spp,rect=RECT,name='ground'):
    matte()
    seen=0; t=time.time()
    for o in bpy.data.objects:
        if o.type in('MESH','CURVE'): v=isground(o); o.visible_camera=v; seen+=v
    x0,y0,x1,y1=rect; ortho(*rect); W,H=int(round((x1-x0)*k)),int(round((y1-y0)*k)); sc=cycles(W,H,spp,.02,denoise=True,bounces=(5,4,1,2,12),clamp=6); sc.render.film_transparent=True; passes(sc.view_layers[0]); sc.cycles.filter_width=1.0; print(name,W,H,'visible',seen,flush=True); out(D+f'raw/{name}_{W}.exr',W,H); print('rendered',round(time.time()-t,1),'s',flush=True)
if __name__=='__main__':
    mode=sys.argv[1]
    if mode=='build':
        w=build(near=130)
        for m in bpy.data.meshes: m.use_fake_user=False
        bpy.ops.wm.save_as_mainfile(filepath=D+'world.blend',compress=False); w.log('saved',os.path.getsize(D+'world.blend')//2**20,'MB')
        ground(4,24)
    if mode=='valley':
        sh=shot(); w=world.World(sh); w.sit={}; w.arch(); w.ground(); trees(w); w.light(); ground(float(sys.argv[2])/1400.,int(sys.argv[3]),(-700.,-700.,700.,700.),'valley')
    if mode=='ground': opened(); ground(float(sys.argv[2]),int(sys.argv[3]))
