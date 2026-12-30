"""The light around every rock once more: the rocks are sunk into the ground, so the measuring points go above the ground, outside the stone. -> raw/orig_places.bin"""
from live_paths import *
from bake_world import *; import probes,json,gate_apply; from mathutils.bvhtree import BVHTree
opened(); gate_apply.apply(); J=json.load(open(D+'raw/orig_places.json')); f=D+'raw/orig_places.bin'
dt=[('M','<f4',12),('l','u1',18),('t','u1'),('z','u1')]; r=np.frombuffer(open(f+'.first','rb').read(),dtype=dt).copy(); rk=np.array([i for i in range(len(r)) if J['types'][r['t'][i]].startswith('rock')]); names={'hedgeA','hedgeB','shrubA','shrubB','bougA','bougB','bedA','bedB','rock0','rock1','rock2','rock3','rock4','rock5'}
R=json.load(open(D+'out/rocks.json')); B=open(D+'out/rocks.bin','rb').read(); X={q['name']:np.frombuffer(B,'<i2',q['levels'][0]['n']*3,q['levels'][0]['pos']).reshape(-1,3)/R['unit'] for q in R['rocks']}
for cn in('trees','rocks'):
    for o in bpy.data.collections[cn].objects:
        if o.data.name.split('.')[0] in names: o.hide_render=True
t=bpy.data.objects['Terrain'].data; V=np.empty(len(t.vertices)*3,'f4'); t.vertices.foreach_get('co',V); V=V.reshape(-1,3); bv=BVHTree.FromPolygons(V.tolist(),[tuple(p.vertices) for p in t.polygons]); P=[];N=[]
for i in rk:
    M=r['M'][i].reshape(3,4); q=X[J['types'][r['t'][i]]]@M[:,:3].T+M[:,3]; lo,hi=q.min(0),q.max(0); c=(lo+hi)/2; g=bv.ray_cast((c[0],c[1],300.),(0,0,-1))[0]; g=g[2] if g else lo[2]; z=g+max(.15,(hi[2]-g)*.5); h=(hi-lo)/2+.06
    for d in((0,-1,0),(0,1,0),(-1,0,0),(1,0,0)):
        p=np.array([c[0]+d[0]*h[0],c[1]+d[1]*h[1],z]); k=bv.ray_cast((p[0],p[1],300.),(0,0,-1))[0]; p[2]=max(p[2],(k[2] if k else -99)+.12); P.append(p); N.append(d)
    P+= [np.array([c[0],c[1],max(hi[2],g)+.06]),np.array([c[0]-.7*h[0],c[1]-.7*h[1],z])]; N+=[(0,0,1),(0,0,-1)]
l=probes.light(np.array(P),np.array(N,float),('sky','bounce'),128,off=.01,size=.03); L=(l['sky']+l['bounce']).reshape(-1,6,3); print('before',((r['l'][rk]/255.)**2*2.5).reshape(-1,6,3).mean((0,2)).round(3),'after',L.mean((0,2)).round(3),'max',L.max().round(2)); r['l'][rk]=(np.sqrt(np.clip(L/2.5,0,1))*255+.5).astype('u1').reshape(-1,18); open(f,'wb').write(r.tobytes()); print('rocks',len(rk),'saved',flush=True)
