from live_paths import *
import numpy as np,json; R=LIVE+'raw/'; z=np.load(R+'birds_src.npz'); b=bytearray(); J={}
def put(a): o=len(b); b.extend(np.ascontiguousarray(a).tobytes()); return [o,a.size]
v={p:z[f'egret_{p}_v'] for p in('up','mid','down')}; J=dict(mid=put(v['mid'].astype('<f4')),up=put(v['up'].astype('<f4')),down=put(v['down'].astype('<f4')),col=put(z['egret_c'].astype('<f4')),idx=put(z['egret_t'].astype('<u4')))
open(R+'birds.bin','wb').write(b); json.dump(J,open(R+'birds.json','w'))
