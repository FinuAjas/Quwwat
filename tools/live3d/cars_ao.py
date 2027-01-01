"""how much sky and ground light reaches each car vertex (standing alone on tarmac) -> raw/cars_ao.json; `near`: the cars for close views, windows let the light in -> raw/cars_near_ao.json"""
from live_paths import *
import sys,json; from probes import *
NEAR='near' in sys.argv; D=LIVE+'raw/'; SRC='cars_near' if NEAR else 'cars_lod'; J={k:m for k,m in json.load(open(D+SRC+'.json')).items() if not k.endswith('G')}; B=open(D+SRC+'.bin','rb').read(); reset(); W=bpy.data.worlds.new('w'); bpy.context.scene.world=W; W.use_nodes=True; n=W.node_tree.nodes; b=next((k for k in n if k.bl_idname=='ShaderNodeBackground'),None) or n.new('ShaderNodeBackground'); b.inputs[0].default_value=(1,1,1,1); b.inputs[1].default_value=1
o=next((k for k in n if k.bl_idname=='ShaderNodeOutputWorld'),None) or n.new('ShaderNodeOutputWorld'); W.node_tree.links.new(b.outputs[0],o.inputs[0]); road=plain('road',(.07,.07,.07),.9); obj(mesh_data('road',np.array([[-400,-400,0],[400,-400,0],[400,400,0],[-400,400,0.]]),np.array([[0,1,2],[0,2,3]]),mats=[road]),'road'); body=plain('body',(.25,.25,.25),.6); out={}; at=0; P=[];N=[]
for i,(k,m) in enumerate(J.items()):
    g=lambda q,t: np.frombuffer(B,t,m[q][1],m[q][0]); V=g('pos','f4').reshape(-1,3); F=g('idx','u4').reshape(-1,3); X=V+[i*9,0,0]; obj(mesh_data(k,X,F,mats=[body],smooth=False),k); P.append(X); N.append(g('nor','f4').reshape(-1,3))
r=light(np.concatenate(P),np.concatenate(N),('sky',),192 if NEAR else 128,.005 if NEAR else .015,.003 if NEAR else .01)['sky'].mean(1)
for k,m in J.items(): out[k]=r[at:at+m['n']]; at+=m['n']; print(k,m['n'],'ao p5/50/95',np.percentile(out[k],[5,50,95]).round(2))
json.dump({k:[round(float(x),4) for x in v] for k,v in out.items()},open(D+('cars_near_ao.json' if NEAR else 'cars_ao.json'),'w'))
