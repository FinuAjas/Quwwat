"""Path-traced light on every person and decoration of world2.blend, at the points of the live models, plus the garlands and a picture of the carpet. Only the light: colours are multiplied in people_pack.py.
-> raw/people_light.npz (soft = sky + bounced light, sun; one block per person), raw/flower_light.npy, raw/bq_light.npz, raw/stage.exr     usage: people_bake.py [spp]"""
from live_paths import *
from bake_world import *; import probes,json
R=D+'raw/'; spp=int(sys.argv[1]) if len(sys.argv)>1 else 48; L=json.load(open(R+'people_list.json'))+json.load(open(R+'decor_list.json')); J=json.load(open(R+'people_lod.json')); B=open(R+'people_lod.bin','rb').read(); f4=lambda q:np.frombuffer(B,'<f4',q[1],q[0]).reshape(-1,3)
P=[];N=[];O=[];n=0; start=[0]
for q in L:
    b=J[q['body']]; M=np.array(q['M']); v=f4(b['pos']); nr=f4(b['nor']); k=np.frombuffer(B,'<u4',b['kind'][1],b['kind'][0])
    P.append(v@M[:3,:3].T+M[:3,3]); m=M[:3,:3]/np.linalg.norm(M[:3,0]); N.append(nr@m.T); O.append(np.where(k==1,.012,.004)); n+=len(v); start.append(n)
z=np.load(R+'flowers.npz'); X6=np.array([(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)],float); F=len(z['at']); P.append(np.repeat(z['at'],6,0)); N.append(np.tile(X6,(F,1))); O.append(np.repeat(z['size']*1.2,6))
bq=[np.array(M) for M in json.load(open(R+'bq.json'))]; S6=np.array([(0,-1,0),(0,1,0),(-1,0,0),(1,0,0),(0,0,1),(0,0,-1)],float); P.append(np.repeat([M[:3,3]+[0,0,.35] for M in bq],6,0)); N.append(np.tile(S6,(len(bq),1))); O.append(np.tile([.34,.34,.34,.34,.32,.1],len(bq)))
P,N,O=map(np.concatenate,(P,N,O)); print('points',len(P),'people',len(L),'flowers',F,'pots',len(bq),flush=True); t=time.time(); bpy.ops.wm.open_mainfile(filepath=D+'world2.blend'); print('opened',round(time.time()-t,1),flush=True)
l=probes.light(P,N,('sun','bounce','sky'),spp,off=O,size=.003); soft=(l['sky']+l['bounce']).astype('f4'); sun=l['sun'].astype('f4'); np.savez(R+'people_light.npz',soft=soft[:n],sun=sun[:n],start=np.array(start)); np.save(R+'flower_light.npy',(soft+sun)[n:n+F*6].reshape(F,6,3)); np.savez(R+'bq_light.npz',light=soft[n+F*6:].reshape(-1,6,3),M=np.array(bq)); print('saved light',soft.mean(0).round(3),sun.mean(0).round(3),flush=True)
# the carpet and the petals from straight above: x along the backdrop (7.8 m), y towards the guests (3.9 m)
matte(); s=bpy.context.scene
for o in bpy.data.objects:
    if o.type in('MESH','CURVE'): o.visible_camera=o.name.split('.')[0] in('rug','petal')
c=bpy.data.cameras.new('st'); c.type='ORTHO'; c.ortho_scale=7.8; co=bpy.data.objects.new('st',c); s.collection.objects.link(co); C=np.array([-32.051,-10.654]); e=np.array([-.70711,.70711]); co.location=(*(C+e*2.15),40); co.rotation_euler=(0,0,math.pi/4); s.camera=co; sc=cycles(1024,512,96,.01,denoise=True,bounces=(5,4,1,2,12),clamp=6); s.render.film_transparent=True; s.view_settings.view_transform='Raw'; f=s.render.image_settings; f.media_type='IMAGE'; f.file_format='OPEN_EXR'; f.color_mode='RGBA'; f.color_depth='16'; s.render.filepath=R+'stage.exr'; bpy.ops.render.render(write_still=True); print('stage picture done',round(time.time()-t,1),flush=True)
