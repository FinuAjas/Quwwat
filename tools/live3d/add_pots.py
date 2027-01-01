"""Plants in pots: two bougainvilleas on the stage -> places.bin, five small palms at the pool -> trees.bin (both files are rebuilt from the untouched originals)"""
from live_paths import *
import numpy as np,json; from road_joints import heights; S=LIVE; P=WEB
J=json.load(open(S+'raw/orig_places.json')); b=open(S+'raw/orig_places.bin','rb').read(); dark=np.frombuffer(b,'u1').reshape(-1,68)[:,48:66].max(1)==0; b=np.frombuffer(b,'u1').reshape(-1,68)[~dark].tobytes(); J['count']-=int(dark.sum()); print('plants that stood inside a wall, where no light gets, left out:',int(dark.sum())); z=np.load(S+'raw/bq_light.npz'); print({k:z[k].shape for k in z.files},J)
rec=np.zeros(len(z['M']),dtype=[('M','<f4',12),('l','u1',18),('t','u1'),('z','u1')]); rec['M']=z['M'][:,:3].reshape(-1,12); rec['l']=(np.sqrt(np.clip(z['light'].reshape(-1,18)/J['light'],0,1))*255+.5).astype('u1'); rec['t']=J['types'].index('bougA'); old=np.frombuffer(b,dtype=rec.dtype); g=np.load(S+'raw/gate_road.npz')['P']; at=old['M'][:,[3,7]]; free=~((at[:,1]<-78)&(np.linalg.norm(at[:,None]-g[None],axis=2).min(1)<6.5)); print('off the road',int((~free).sum())); old=old[free].copy(); old['M'][:,11]=heights(old['M'][:,[3,7,11]],'Terrain'); b=old.tobytes(); J['count']=int(free.sum())+len(rec)
for d in(S+'out/',P): open(d+'places.bin','wb').write(b+rec.tobytes()); json.dump(J,open(d+'places.json','w'))
print('light',z['light'].reshape(-1,6,3).mean(-1).round(2),'at',rec['M'][:,[3,7,11]],'size',np.linalg.norm(rec['M'][:,[0,4,8]],axis=1))
T=[t['name'] for t in json.load(open(P+'trees/128/trees.json'))['trees']]; q=open(S+'raw/orig_trees.bin','rb').read(); n=int(np.frombuffer(q,'<u4',1)[0]); pos=np.frombuffer(q,'<i2',n*3,4).reshape(-1,3); by=np.frombuffer(q,'u1',n*4,4+n*6).reshape(4,n)
new=[(-27.15,38.7,1.),(-31.9,34.55,1.05),(-26.2,40.6,.9),(-24.2,45.0,1.),(-55.2,28.5,1.1)]; pn=np.array([[round(x*40),round((7.65+.42*k)*100),round(-y*40)] for x,y,k in new],'<i2'); bn=np.array([[round(.42*k*80),T.index('arecaA')|((i&1)<<7),128,128+8*(i-2)] for i,(x,y,k) in enumerate(new)],'u1').T
# room for the road outside the south gate (gate_trees.py)
E=json.load(open(S+'raw/tree_edits.json')); by=by.copy(); pos=pos.copy()
for i,k in E['small'].items(): by[0,int(i)]=round(by[0,int(i)]*k)
for i,y in E['height'].items(): pos[int(i),1]=round(y*100)
keep=np.ones(n,bool); keep[E['gone']]=False; pos,by=pos[keep],by[:,keep]; n=int(keep.sum())
out=np.uint32(n+len(new)).tobytes()+np.r_[pos,pn].astype('<i2').tobytes()+np.concatenate([by,bn],1).astype('u1').tobytes(); 
for d in(S+'out/trees.bin',P+'trees/trees.bin'): open(d,'wb').write(out)
print('trees',n,'->',n+len(new),T.index('arecaA'),len(q),len(out))
