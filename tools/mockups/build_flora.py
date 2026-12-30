import sys; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]
from bl import *; import mats_flora as mf
reset(); me=mf.make(); [setattr(m,'use_fake_user',True) for m in me.values()]
bpy.ops.wm.save_as_mainfile(filepath=S+'/flora.blend',compress=False); print({k:(m['leaves'],len(m.polygons)) for k,m in me.items()})
