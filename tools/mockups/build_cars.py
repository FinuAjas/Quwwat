import sys,time; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; from bl import *; import carbl
t=time.time(); reset(); CC=carbl.concept(); M=carbl.mats(); kinds=sys.argv[1].split(','); h=float(sys.argv[2]) if len(sys.argv)>2 else .0105; me=[carbl.assemble(k,CC,M,h) for k in kinds]; print([len(m.polygons) for m in me],round(time.time()-t,1))
for o in list(CC.values()): bpy.data.objects.remove(o)
for m in me: m.use_fake_user=True
bpy.data.libraries.write(f'{S}/car_{sys.argv[1]}.blend',set(me)); 
