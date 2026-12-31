"""The six boulders: colour and openness per point, ready for simplification -> raw/rocks_src'+sys.argv[1][0]+'.bin/.json"""
from live_paths import *
import sys,json; sys.argv=['x']+sys.argv[1:]
from people_src import rewire,bake,arrays; from bl import *
S=LIVE; reset()
with bpy.data.libraries.load(MOCK+'/nature.blend',link=False) as (a,b): b.meshes=[f'rock{i}' for i in map(int,sys.argv[1].split(','))]
meta=[];buf=bytearray()
for me in b.meshes:
    o=obj(me,'r'); m=me.materials[0]; g=obj(mesh_data('g',np.array([[-9,-9,.02],[9,-9,.02],[9,9,.02],[-9,9,.02]]),np.array([[0,1,2,3]]),mats=[plain('g',(.1,.1,.05),1)]),'g'); w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.light_settings.distance=2.; bpy.context.view_layer.update()
    ao=bake(o,'AO',24,'ao')[:,0]; me.materials[0]=rewire(m,'alb'); bpy.data.objects.remove(g); bpy.context.view_layer.update(); al=bake(o,'EMIT',2,'alb'); v,n,t,mi=arrays(me); al=np.clip(al,0,1); q=dict(name=me.name,nv=len(v),nt=len(t),at=len(buf),H=float(v[:,2].max()),mean=[round(float(x),4) for x in al.mean(0)]); buf+=np.c_[v,n,al,ao].astype('<f4').tobytes()+t.astype('<u4').tobytes(); meta.append(q); print(q,'ao',ao.mean().round(3),flush=True); bpy.data.objects.remove(o); bpy.context.view_layer.update()
open(S+'raw/rocks_src'+sys.argv[1][0]+'.bin','wb').write(buf); json.dump(meta,open(S+'raw/rocks_src'+sys.argv[1][0]+'.json','w'))
