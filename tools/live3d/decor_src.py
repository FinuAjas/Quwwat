"""Decorations (wedding stage, pool terrace) from world2.blend. Cloth, pots, poles and the ball go through the same steps as the people (raw/people/d_<name>.npz + raw/decor_list.json);
marigolds -> raw/flowers.npz, bulbs and flames -> raw/glow.json, wires -> raw/wires.json, flower pots with bougainvillea -> raw/bq.json. (The rest of the wedding stage: details.py.)"""
from live_paths import *
from people_src import *; import json, details, details_stage
R=S+'raw/'; pre=('swag','col','pot','potP','pole','wire','bq','mg','bulb','ball'); reset(); bpy.context.scene.world=bpy.context.scene.world or bpy.data.worlds.new('w')
with bpy.data.libraries.load(S+'world2.blend',link=False) as (a,b): b.objects=[n for n in a.objects if n.split('.')[0] in pre]
for o in b.objects: bpy.context.scene.collection.objects.link(o)
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); rng=np.random.default_rng(5); C=dict(mgO=[(.80,.17,.006),(.72,.12,.004),.75],mgY=[(.80,.42,.010),(.82,.50,.03),.7],mgW=[(.80,.76,.66),(.76,.60,.50),.8]); at=[];sz=[];co=[];glow=[];wires=[];bq=[];out=[];seen={}; fl={k:[] for k in C}
for f in os.listdir(O):
    if f.startswith('d_'): os.remove(O+f)
for o in b.objects:
    k=o.name.split('.')[0]; M=np.array(o.matrix_world); n=o.data.name
    if k=='mg': fl[n].append([*M[:3,3],np.linalg.norm(M[:3,0])]); continue
    if k=='bulb': glow.append([*M[:3,3],.024,1.,.62,.27,26.]); continue
    if k=='bq': bq.append(M.tolist()); continue
    if k=='wire':
        v=np.empty(len(o.data.vertices)*3,'f4'); o.data.vertices.foreach_get('co',v); P=(v.reshape(-1,5,3).mean(1)@M[:3,:3].T+M[:3,3]); P=P[np.unique(np.linspace(0,len(P)-1,max(6,len(P)//4)).round().astype(int))]; wires.append([round(float(x),3) for x in P.ravel()]); continue
    if n not in seen:
        nm='d_'+k+str(sum(1 for q in seen.values() if q[2:].rstrip('0123456789')==k)); seen[n]=nm; me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.name=nm; np.savez_compressed(O+nm+'.npz',**one(me))
    out.append(dict(mesh=seen[n],body=seen[n],zone='play' if k=='ball' else 'pool' if k=='potP' else 'decor',clap=None,M=M.tolist()))
T=np.array(details.PLACES['stage'][1]); glow+=[[*(T@np.array([*w,1.]))[:3],.011,1.,.50,.13,70.] for w in details_stage.wicks()]   # the flames of the brass lamps
for m,a in fl.items(): a=np.array(a); c=C[m]; at.append(a[:,:3]); sz.append(a[:,3]*.034); co.append(np.where((rng.random(len(a))<c[2])[:,None],c[0],c[1])*rng.uniform(.85,1.15,(len(a),1)))
glow=[[round(float(v),4) for v in g] for g in glow]; at,sz,co=map(np.concatenate,(at,sz,co)); np.savez(R+'flowers.npz',at=at,size=sz,colour=co); [json.dump(x,open(R+f,'w')) for x,f in((glow,'glow.json'),(wires,'wires.json'),(bq,'bq.json'),(out,'decor_list.json'))]
from collections import Counter; print('decor',len(out),Counter(q['body'] for q in out),'flowers',len(at),'glow',len(glow),'wires',len(wires),'plants',len(bq))
