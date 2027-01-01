"""Puts the road outside the south gate into the opened offline scene: new terrain, road parts, trees and piers out of the way; also the walls along the banks and the ends of the kerbs (road_banks.py, kerb_ends.py)."""
from live_paths import *
import bpy,json,numpy as np
from road_joints import heights,ROADS; import land
D=LIVE
def mesh(name,V,F,C=None):
    m=bpy.data.meshes.new(name); m.from_pydata(V.tolist(),[],F.tolist()); m.polygons.foreach_set('use_smooth',[True]*len(F))
    if C is not None: a=m.color_attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.c_[C,np.ones(len(C))].astype('f4').ravel())
    m.update(); return m
def apply():
    G=land.gate(); E=json.load(open(D+'raw/tree_edits.json')); B=json.load(open(D+'raw/bad_piers.json')); sc=bpy.context.scene.collection; ob=bpy.data.objects
    t=ob['Terrain']; mat=t.data.materials[0]; m=mesh('Terrain_new',G['tV'],G['tF'],G['tC']); m.materials.append(mat); t.data=m
    for name,k,src,c in(('Road_Outside','r','Road_Surface',None),('Road_Outside_Shoulders','s','Road_Shoulders',G['soil']),('Road_Outside_Markings','m','Road_Markings',None),('Road_Wedge','w','Road_Surface',None)):
        V,F=G[k+'V'],G[k+'F']; m=mesh(name,V,F,None if c is None else np.repeat(c[None],len(V),0)); m.materials.append(ob[src].data.materials[0]); uv=m.uv_layers.new(name='UV'); uv.data.foreach_set('uv',V[F.ravel(),:2].astype('f4').ravel()); o=ob.new(name,m); sc.objects.link(o)
    for name,like,V,F,U in land.added():
        m=mesh(name,V,F); m.polygons.foreach_set('use_smooth',[False]*len(F)); m.materials.append(ob[like].data.materials[0]); uv=m.uv_layers.new(name='UV'); uv.data.foreach_set('uv',(np.asarray(V)[F.ravel(),:2] if U is None else U[F.ravel()]).astype('f4').ravel()); sc.objects.link(ob.new(name,m))
    for o in ob:
        if o.type=='MESH' and o.name.startswith('Bollards'): p=np.array(o.matrix_world.translation); q=land.moved(p[None])[0]; M=o.matrix_world.copy(); M.translation=q; o.matrix_world=M; np.abs(q-p).max()>.01 and print('post',p.round(2),'->',q.round(2))
    o=ob['Road_Shoulders']; V=np.empty(len(o.data.vertices)*3,'f4'); o.data.vertices.foreach_get('co',V); V=V.reshape(-1,3); M=np.array(o.matrix_world); W=V@M[:3,:3].T+M[:3,3]; Q=np.array([(p[0],-p[2],p[1]) for l in json.load(open(D+'raw/road_banks.json')) for p in l])   # the strips of earth along the roads end at the walls (as in export_site.mjs): sunk into the ground
    m=np.array([((np.hypot(*(Q[:,:2]-p[:2]).T)<2.2)&(np.abs(Q[:,2]-p[2])<.6)).any() for p in W]); W[m,2]-=3; I=np.linalg.inv(M); o.data.vertices.foreach_set('co',(W@I[:3,:3].T+I[:3,3]).astype('f4').ravel()); o.data.update(); print('strips of earth: points at walls',int(m.sum()),'of',len(m))
    for name in ROADS:   # the roads inside, level with each other where they meet
        o=ob[name]; V=np.empty(len(o.data.vertices)*3,'f4'); o.data.vertices.foreach_get('co',V); M=np.array(o.matrix_world); I=np.linalg.inv(M); W=V.reshape(-1,3)@M[:3,:3].T+M[:3,3]; old=W[:,2].copy(); W[:,2]=heights(W,name); o.data.vertices.foreach_set('co',(W@I[:3,:3].T+I[:3,3]).astype('f4').ravel()); o.data.update(); print(name,'points moved',int((W[:,2]-old>.005).sum()))
    T=[o for o in ob if o.name.split('.')[0]=='tree']; P=np.array([o.matrix_world.translation[:] for o in T]); n=[0,0,0,0]; dead=[]
    for i,p in E['at'].items():
        d=np.hypot(P[:,0]-p[0],P[:,1]+p[2]); j=int(d.argmin())
        if d[j]>.15: print('no tree at',p,d[j]); continue
        o=T[j]; g=int(i) in E['gone']
        if g: dead.append(o); n[0]+=1; continue
        M=o.matrix_world.copy()
        if i in E['small']:
            for r in range(3):
                for c in range(3): M[r][c]*=E['small'][i]
            n[1]+=1
        if i in E['height']: M[2][3]=E['height'][i]; n[2]+=1
        o.matrix_world=M
    for o in list(ob):
        if o.name.startswith('PlotBoundary_Piers') and any(np.hypot(o.matrix_world.translation.x-x,o.matrix_world.translation.y-y)<.4 for x,y in B): dead.append(o); n[3]+=1
        # low plants and stones on the new road
        elif o.type=='MESH' and o.name.split('.')[0] not in('tree','Terrain','Bank_Walls','Road_Outside','Road_Outside_Shoulders','Road_Outside_Markings','Road_Wedge') and o.matrix_world.translation.y<-81:
            p=np.array(o.matrix_world.translation[:2]); 
            if np.linalg.norm(G['P']-p,axis=1).min()<5: dead.append(o); print('cleared',o.name,p.round(1))
    for o in dead: ob.remove(o,do_unlink=True)
    bpy.context.view_layer.update(); print('gate: trees gone %d, smaller %d, on new ground %d, piers %d'%tuple(n),flush=True)
