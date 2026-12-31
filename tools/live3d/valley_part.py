"""The valley floor picture once more around the new road outside the south gate -> raw/valley_part.npz (light x colour)"""
from live_paths import *
from bake_world import *; import gate_apply; from exr import channels,get
s=1400/1536; i0,i1,j0,j1=745,835,852,918; rect=(-700+i0*s,700-j1*s,-700+i1*s,700-j0*s)
bpy.ops.wm.open_mainfile(filepath=D+'world2.blend'); gate_apply.apply(); ground(1/s,512,rect,'vpart'); W=i1-i0; ch=channels(D+f'raw/vpart_{W}.exr'); L=(get(ch,'Diffuse Direct')+get(ch,'Diffuse Indirect'))*get(ch,'Diffuse Color'); np.savez(D+'raw/valley_part.npz',L=L,at=(i0,i1,j0,j1)); print('valley part',L.shape,np.percentile(L,[5,50,95]).round(3))
