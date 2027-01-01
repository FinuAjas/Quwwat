"""Path-traced light on every person and decoration of world2.blend, at the points of the live models, plus the garlands. Only the light: colours are multiplied in people_pack.py.
-> raw/people_light.npz (soft = sky + bounced light, sun; one block per person), raw/flower_light.npy, raw/bq_light.npz     usage: people_bake.py [spp]"""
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
# whoever was lifted by the thickness of the soles (people_prep.py) stands higher in this scene too: else the points under a chin or an arm would lie inside the body, and black
obj=[o for o in bpy.data.objects if o.type=='MESH']; at=np.array([o.matrix_world.translation[:] for o in obj],float); up=[(obj[np.abs(at-np.array(q['M'])[:3,3]).max(1).argmin()],J[q['body']]['lift']*q['M'][2][2]) for q in L if J[q['body']]['lift']>0]
for o,h in up: o.location.z+=h
print('lifted',len(up),'up to',round(max(h for _,h in up),3),flush=True)
l=probes.light(P,N,('sun','bounce','sky'),spp,off=O,size=.003); soft=(l['sky']+l['bounce']).astype('f4'); sun=l['sun'].astype('f4'); np.savez(R+'people_light.npz',soft=soft[:n],sun=sun[:n],start=np.array(start)); np.save(R+'flower_light.npy',(soft+sun)[n:n+F*6].reshape(F,6,3)); np.savez(R+'bq_light.npz',light=soft[n+F*6:].reshape(-1,6,3),M=np.array(bq)); print('saved light',soft.mean(0).round(3),sun.mean(0).round(3),flush=True)
