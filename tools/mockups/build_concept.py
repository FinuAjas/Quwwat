"""hero car from the CC-BY 4.0 'Car Concept' (Eric Chadwick / Darmstadt Graphics Group), every logo removed, own materials"""
import sys; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; from bl import *; import carbl, cars as K
reset(); CC=carbl.concept(); M0=carbl.mats(); steer=math.radians(float(sys.argv[1])) if len(sys.argv)>1 and sys.argv[1][0]!='-' else math.radians(17)
def p(n,c,r,m=0,**k): return plain('cc_'+n,c,r,metal=m,**k)
def em(n,c,e,b=(.02,.02,.02)): g=G('cc_'+n); return g.done(g.adds(g.pb(b,.15),g.emit(c,e)))
im={i.name:i for i in bpy.data.images}; g=G('cc_tread'); t=g.n('TexImage'); t.image=im['Image_12']; t.image.colorspace_settings.name='Non-Color'; nm=g.n('NormalMap'); g.t.links.new(t.outputs[0],nm.inputs['Color']); nm.inputs['Strength'].default_value=1.0; q=g.tc('Object'); dust=g.rng(g.noise(q,7,5,.7),.35,.7,0,.35); tread=g.done(g.pb(g.mix(dust,(.013,.013,.014),(.12,.095,.07)),.8,nm.outputs[0]))
blk=p('blk',(.010,.010,.011),.45); INT=p('int',(.016,.015,.015),.55); TAN=p('tan',(.23,.095,.035),.5)
R={'Brake':p('brake',(.55,.012,.008),.35,.3),'Brakelight':em('bl',(1,.035,.015),5),'Dashboard':em('dash',(.25,.65,1),.7),'Disc':p('disc',(.5,.5,.5),.32,1),'Floormat':INT,'Glass':M0[K.GLASS],'Hardware':p('hw',(.27,.27,.27),.45,1),'Headlight':em('hl',(.90,.95,1),16),'Interior 1':INT,'Interior 2':INT,'Interior 3 Carmine':TAN,'License':p('plate',(.70,.70,.68),.4),'Material_2':blk,'Mechanical':p('mech',(.03,.03,.03),.6,.2),'Mirror':M0[K.MIRR],'Paint 1 Carmine':M0[K.PAINT],'Paint 2 Carmine':p('p2',(.012,.012,.013),.22,.4,Coat_Weight=1.),'Panel Sides':INT,'Rim1':p('rim1',(.010,.010,.011),.25,.5),'Rim2':p('rim2',(.60,.60,.62),.14,1),'Signallight':em('sig',(1,.22,.01),1.2),'Tireside':M0[K.RUB],'Tiretread':tread}
for o in list(CC.values()):
    if 'Emblem' in o.name: bpy.data.objects.remove(o); continue
    for s in o.material_slots: s.material=R[s.material.name]
CC={o.name:o for o in bpy.data.objects if o.type=='MESH'}
# bake world transforms, turn the front wheels, then join
W={}
for n,o in CC.items():
    Mw=np.array(o.matrix_world); me=o.data=o.data.copy(); V=np.array([v.co for v in me.vertices]); V=V@Mw[:3,:3].T+Mw[:3,3]; W[n]=V
def wheel(s): return [n for n in W if n.startswith(f'WheelFront{s}')]
tyre={}; 
for n in ('Mesh_89','Mesh_91','Mesh_93','Mesh_95'): c=(W[n].min(0)+W[n].max(0))/2; tyre[('F' if c[1]<0 else 'R')+('L' if c[0]>0 else 'R')]=(n,c); print(n,c.round(3))
for s in 'LR':
    names=wheel(s); c0=np.concatenate([W[n] for n in names]).mean(0); key='FL' if c0[0]>0 else 'FR'; tn,c=tyre[key]; a=steer; Rz=np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]])
    for n in names+[tn]: W[n]=(W[n]-c)@Rz.T+c
fw=np.array([[0,-1,0],[1,0,0],[0,0,1.]])  # -Y front -> +X
for n,o in CC.items():
    X=(W[n]-[0,-.24,0])@fw.T; o.parent=None; o.matrix_world=Matrix.Identity(4); fl=np.linalg.det(np.array(o.matrix_world)[:3,:3])<0; o.data.vertices.foreach_set('co',X.ravel()); 
    if 'custom_normal' in o.data.attributes: 
        with bpy.context.temp_override(object=o,active_object=o,selected_editable_objects=[o]): bpy.ops.mesh.customdata_custom_splitnormals_clear()
    o.data.set_sharp_from_angle(angle=math.radians(38)); o.data.update()
L=list(CC.values()); 
with bpy.context.temp_override(active_object=L[0],object=L[0],selected_objects=L,selected_editable_objects=L): bpy.ops.object.join()
o=L[0]; me=o.data; me.name='concept'; V=np.array([v.co for v in me.vertices]); print('concept',len(me.polygons),V.min(0).round(3),V.max(0).round(3)); o.data.transform(Matrix.Translation((0,0,-float(V[:,2].min()))))
bpy.data.libraries.write(S+'/car_concept.blend',{me},compress=True)
