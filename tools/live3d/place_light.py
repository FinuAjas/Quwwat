"""Light around every low plant and rock, from six sides (sky and bounced sunlight), with those plants and rocks taken away. -> raw/orig_places.bin.first + orig_places.json (rock_light.py and add_pots.py go on from there)
file: per item 12 float32 (3 x 4 matrix, Blender axes), then 18 bytes light (6 sides x rgb, square root of value / 2.5), 1 byte type, 1 byte 0"""
from live_paths import *
from bake_world import *; import probes,json; opened(); T=['hedgeA','hedgeB','shrubA','shrubB','bougA','bougB','bedA','bedB','rock0','rock1','rock2','rock3','rock4','rock5']; HT=dict(hedgeA=1.3,hedgeB=1.3,shrubA=1.5,shrubB=1.3,bougA=1.5,bougB=1.5,bedA=.55,bedB=.5); items=[]
for cn in('trees','rocks'):
    for o in bpy.data.collections[cn].objects:
        n=o.data.name.split('.')[0]
        if n in T: items.append((T.index(n),np.array(o.matrix_world))); o.hide_render=True
items.sort(key=lambda q:q[0]); print('items',len(items),flush=True); P=[];N=[];O=[]
for t,M in items:
    s=np.linalg.norm(M[:3,0]); n=T[t]; h=HT[n]*s if n in HT else .75*s; c=M[:3,3]+np.array([0,0,h*.55]); r=(.55 if n[:3]!='bed' else .4)*s
    for d,q in(((0,-1,0),r),((0,1,0),r),((-1,0,0),r),((1,0,0),r),((0,0,1),h*.5),((0,0,-1),h*.25)): P.append(c);N.append(d);O.append(q)   # south, north, west, east, up, down
l=probes.light(np.array(P),np.array(N,float),('sky','bounce'),96,off=np.array(O),size=.03); L=(l['sky']+l['bounce']).reshape(-1,6,3); np.save(D+'raw/place_light.npy',L); print('mean',L.mean((0,2)).round(3),'max',L.max().round(2))
rec=np.zeros(len(items),dtype=[('M','<f4',12),('l','u1',18),('t','u1'),('z','u1')]); rec['M']=[M[:3].ravel() for _,M in items]; rec['l']=(np.sqrt(np.clip(L/2.5,0,1))*255+.5).astype('u1').reshape(-1,18); rec['t']=[t for t,_ in items]; open(D+'raw/orig_places.bin.first','wb').write(rec.tobytes()); json.dump(dict(types=T,count=len(items),light=2.5),open(D+'raw/orig_places.json','w')); print('saved',len(rec.tobytes())//1024,'KB')
