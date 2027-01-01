"""The light on chosen parts once more (structures.py does it for all of them).
usage: structures_fix.py <prefix,prefix> <longest edge m, or auto> [spp] [name]   (prefix:edge sets one of its own) -> raw/structures_<name, or fix>.npz
auto = edges and random numbers (which windows are lit) as in structures.py; with a name, the road outside the south gate is in the scene"""
from live_paths import *
import sys,time,land; from structures import *
if __name__=='__main__':
    pre,LEN,spp=[(a+':').split(':')[:2] for a in sys.argv[1].split(',')],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 160; t=time.time(); rng=np.random.default_rng(3); R={}
    w=land.added()[0]; walls=dict(name=w[0],mat='Wall_Stone',P=w[2].astype('f8'),F=w[3],UV=w[4],C=None,M=np.linalg.inv(site_io.Z)[None],inst=False)   # the walls of road_banks.py
    for o in site_io.load()+[walls]:
        n=o['name']; mine=[e for p,e in pre if n.startswith(p)]
        if n.startswith(SKIP) or not (mine or LEN=='auto'): continue
        T=parts(o,rng)
        if n=='Bollards' and len(sys.argv)>4: T[...,:3]=land.moved(T[...,:3].reshape(-1,3)).reshape(-1,3,3)
        if mine: R[n]=(o['mat'],divide(T,float(mine[0]) if mine[0] else edge(n) if LEN=='auto' else float(LEN)))
    bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); print('opened',round(time.time()-t,1),'s',flush=True)
    if len(sys.argv)>4: __import__('gate_apply').apply()
    np.savez(D+f'raw/structures_{sys.argv[4] if len(sys.argv)>4 else "fix"}.npz',**bake_parts(R,spp)); print('done',round(time.time()-t,1),'s',flush=True)
