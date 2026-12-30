import sys,time; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; from bl import *; import nature as N
t=time.time(); reset(); L=N.library(); print([ (m.name,len(m.polygons)) for m in L],round(time.time()-t,1)); 
for m in L: m.use_fake_user=True
bpy.data.libraries.write(S+'/nature.blend',set(L)); D={m.name:m for m in L}
