"""Trees and piers that stand in the way of the road outside the south gate, and the ones around it on the reshaped slope."""
from live_paths import *
import bpy,sys,json; import site_io,numpy as np; from mathutils.bvhtree import BVHTree
D=LIVE; R=WEB; G=np.load(D+'raw/gate_road.npz'); P=G['P']
T=[t['name'] for t in json.load(open(R+'trees/128/trees.json'))['trees']]; b=open(D+'raw/orig_trees.bin','rb').read(); n=int(np.frombuffer(b,'<u4',1)[0]); q=np.frombuffer(b,'<i2',n*3,4).reshape(-1,3)/[40,100,40]; by=np.frombuffer(b,'u1',n*4,4+n*6).reshape(4,n)
d=np.linalg.norm(q[:,None,[0,2]]*[1,-1]-P[None],axis=2).min(1); E=json.load(open(HERE+'/data/gate_trees.json')); near=lambda x,z:int(np.argmin(np.hypot(q[:,0]-x,q[:,2]-z)))
gone=set(np.where((d<6.2)&(q[:,2]>76))[0].tolist())|{near(*a) for a in E['gone'][:12]}|{near(44.1,82.2),near(45.1,79.9)}; small={near(x,z):k for x,z,k in E['small'][:9]+[(47.9,79.6,.55),(39.4,85.5,.6)]}
for i in np.where((d>=6.2)&(d<8.2)&(q[:,2]>76)&(by[0]/80>.75))[0]: small.setdefault(int(i),.62)
small={i:k for i,k in small.items() if i not in gone}; bv=BVHTree.FromPolygons(G['tV'].tolist(),G['tF'].tolist()); H=lambda x,y:bv.ray_cast((x,y,300.),(0,0,-1))[0][2]
move={int(i):round(H(q[i,0],-q[i,2])-.12,2) for i in np.where((d<15)&(q[:,2]>76))[0] if int(i) not in gone}; move={i:y for i,y in move.items() if abs(y-q[i,1])>.10}
print('gone',len(gone),[(T[by[1,i]&127],q[i,[0,2]].round(1).tolist()) for i in sorted(gone)]); print('small',len(small),[(T[by[1,i]&127],q[i,[0,2]].round(1).tolist(),k) for i,k in sorted(small.items())]); print('moved in height',len(move),[(round(q[i,1],2),y) for i,y in list(move.items())[:12]])
json.dump(dict(gone=sorted(gone),small={str(i):k for i,k in small.items()},height={str(i):y for i,y in move.items()},at={str(i):q[i].round(2).tolist() for i in set(gone)|set(small)|set(move)}),open(D+'raw/tree_edits.json','w'))
# piers of the boundary wall that stand in the middle of a road
o=next(o for o in site_io.load() if o['name']=='PlotBoundary_Piers'); M=site_io.to_z(o['M']); z=np.load(D+'raw/ground_kind.npz'); K,N=z['K'],list(z['names']); road=[N.index(a) for a in('Road_Surface','TurningHead_Surface','Road_Markings') if a in N]; bad=[]
for i,m in enumerate(M):
    x,y=m[0,3],m[1,3]; j0,i0=int((84-y)/.25),int((x+96)/.25); w=K[max(j0-4,0):j0+5,max(i0-4,0):i0+5]; s=np.isin(w,road).mean() if w.size else 0
    if s>.35 or np.linalg.norm(P-[x,y],axis=1).min()<4.6 and y<-79.5: bad.append((i,round(float(x),1),round(float(y),1),round(float(s),2)))
print('piers',len(M),'on a road:',bad); json.dump([(b[1],b[2]) for b in bad]+E['piers'],open(D+'raw/bad_piers.json','w'))
