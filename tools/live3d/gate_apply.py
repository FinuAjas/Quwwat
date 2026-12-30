"""Puts the road outside the south gate into the opened offline scene: new terrain, road parts, trees and piers out of the way."""
from live_paths import *
import bpy,json,numpy as np
from road_joints import heights,ROADS
D=LIVE
def mesh(name,V,F,C=None):
    m=bpy.data.meshes.new(name); m.from_pydata(V.tolist(),[],F.tolist()); m.polygons.foreach_set('use_smooth',[True]*len(F))
    if C is not None: a=m.color_attributes.new('Col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.c_[C,np.ones(len(C))].astype('f4').ravel())
    m.update(); return m
def apply():
    G=np.load(D+'raw/gate_road.npz'); E=json.load(open(D+'raw/tree_edits.json')); B=json.load(open(D+'raw/bad_piers.json')); sc=bpy.context.scene.collection; ob=bpy.data.objects
    t=ob['Terrain']; mat=t.data.materials[0]; m=mesh('Terrain_new',G['tV'],G['tF'],G['tC']); m.materials.append(mat); t.data=m
    for name,k,src,c in(('Road_Outside','r','Road_Surface',None),('Road_Outside_Shoulders','s','Road_Shoulders',G['soil']),('Road_Outside_Markings','m','Road_Markings',None),('Road_Wedge','w','Road_Surface',None)):
        V,F=G[k+'V'],G[k+'F']; m=mesh(name,V,F,None if c is None else np.repeat(c[None],len(V),0)); m.materials.append(ob[src].data.materials[0]); uv=m.uv_layers.new(name='UV'); uv.data.foreach_set('uv',V[F.ravel(),:2].astype('f4').ravel()); o=ob.new(name,m); sc.objects.link(o)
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
        elif o.type=='MESH' and o.name.split('.')[0] not in('tree','Terrain','Road_Outside','Road_Outside_Shoulders','Road_Outside_Markings','Road_Wedge') and o.matrix_world.translation.y<-81:
            p=np.array(o.matrix_world.translation[:2]); 
            if np.linalg.norm(G['P']-p,axis=1).min()<5: dead.append(o); print('cleared',o.name,p.round(1))
    for o in dead: ob.remove(o,do_unlink=True)
    bpy.context.view_layer.update(); print('gate: trees gone %d, smaller %d, on new ground %d, piers %d'%tuple(n),flush=True)
