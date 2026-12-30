from live_paths import *
import OpenEXR,numpy as np
def channels(path):
    ch={}
    for p in OpenEXR.File(path,separate_channels=True).parts: ch.update({k:np.asarray(v.pixels,'f4') for k,v in p.channels.items()})
    return ch
def get(ch,tag,c='RGB'): return np.stack([next(v for k,v in ch.items() if tag in k and k.endswith('.'+x)) for x in c],-1)
