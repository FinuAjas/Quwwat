"""The light on chosen parts once more (structures.py does it for all of them).
usage: structures_fix.py <prefix,prefix> <longest edge m, or auto> [spp] [name]   (prefix:edge sets one of its own) -> raw/structures_<name, or fix>.npz
auto = edges and random numbers (which windows are lit) as in structures.py; with a name, the road outside the south gate is in the scene"""
from live_paths import *
import sys,time; from structures import *
if __name__=='__main__':
    pre,LEN,spp=[(a+':').split(':')[:2] for a in sys.argv[1].split(',')],sys.argv[2],int(sys.argv[3]) if len(sys.argv)>3 else 160; t=time.time(); rng=np.random.default_rng(3); R={}
    for o in site_io.load():
        n=o['name']; mine=[e for p,e in pre if n.startswith(p)]
        if n.startswith(SKIP) or not (mine or LEN=='auto'): continue
        T=parts(o,rng)
        if mine: R[n]=(o['mat'],divide(T,float(mine[0]) if mine[0] else edge(n) if LEN=='auto' else float(LEN)))
    bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); print('opened',round(time.time()-t,1),'s',flush=True)
    if len(sys.argv)>4: __import__('gate_apply').apply()
    np.savez(D+f'raw/structures_{sys.argv[4] if len(sys.argv)>4 else "fix"}.npz',**bake_parts(R,spp)); print('done',round(time.time()-t,1),'s',flush=True)
