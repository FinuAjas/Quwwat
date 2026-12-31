"""Egret in four wing poses (same points in the same order) and a kite -> raw/birds_src.npz"""
from live_paths import *
import sys; from bl import *; import nature; out={}
for k,f in(('egret',nature.egret),('kite',nature.kite)):
    for p in('up','mid','down','glide'):
        M=f(p); me=nature.bird_mesh(M,k+p,plain('b',(1,1,1))); me.calc_loop_triangles(); v=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',v); t=np.empty(len(me.loop_triangles)*3,'i4'); me.loop_triangles.foreach_get('vertices',t); C=np.concatenate(M.C); out[f'{k}_{p}_v']=v.reshape(-1,3); out[f'{k}_t']=t.reshape(-1,3); out[f'{k}_c']=np.asarray(C)[:,:3]
        print(k,p,len(v)//3,len(t)//3,'size',np.ptp(v.reshape(-1,3),0).round(2),'min',v.reshape(-1,3).min(0).round(2),flush=True)
np.savez(LIVE+'raw/birds_src.npz',**out)
