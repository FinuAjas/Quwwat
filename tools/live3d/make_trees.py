"""Tree list for the live scene -> raw/orig_trees.bin (add_pots.py makes the final trees.bin): same places as today's plants, species as in the mockups. trees.bin = x,y,z (int16), scale, variant+mirror, two tints"""
from live_paths import *
import sys,json; import site_io,numpy as np
from scipy.interpolate import LinearNDInterpolator
D=LIVE; O={o['name']:o for o in site_io.load()}; r=np.random.default_rng(7)
V=site_io.baked(O['Terrain']); _,i=np.unique(V[:,:2].round(3),axis=0,return_index=True); V=V[i]; hgt=LinearNDInterpolator(V[:,:2],V[:,2])
NAMES=['mangoA','mangoB','mangoC','jackA','jackB','teakA','rainA','rainB','ashoka','cocoA','cocoB','cocoC','arecaA','arecaB']; ID={n:i for i,n in enumerate(NAMES)}
HT=dict(mangoA=9.48,mangoB=8.95,mangoC=12.01,jackA=11.42,jackB=13.64,teakA=14.56,rainA=11.66,rainB=9.61,ashoka=12.23,cocoA=15.31,cocoB=16.97,cocoC=13.36,arecaA=12.47,arecaB=13.33)
mp=dict(oakA=['mangoA','mangoC','mangoB'],oakB=['jackA','jackB','jackB','teakA'],oakC=['mangoB','rainB','jackB'],rain=['rainA','rainB'],cypress=['ashoka'],palm=['cocoA','cocoB','cocoC'],areca=['arecaA','arecaB'])
rows=[]; stay=[]; own={}   # own: the trees of the gardens, and those of the bed where the parking bays end; each group with random numbers of its own, so that all others stay as they were
for k,o in O.items():
    if not k.startswith('Trees_'): continue
    t=k[6:].replace('_mid','').replace('_garden','').replace('_bed',''); M=site_io.to_z(o['M']); uh=np.ptp(o['P'][:,1])
    if t in('shrub','flowering','flower','hedge'): continue
    for m in M:
        p=m[:3,3]; sc=np.linalg.norm(m[:3,0])
        if k.endswith('_garden'): new,rg=own.setdefault('_bed_' in k,([],np.random.default_rng(4711))); w=mp[t][rg.integers(len(mp[t]))]; new.append((p[0],p[1],p[2]-.12,max(uh*sc,5.5)/HT[w]*rg.uniform(.94,1.1),ID[w])); continue
        stay+=[not site_io.gone(m)]*(2 if t.startswith('far') else 1)   # trees taken out for the gardens still use up their random numbers
        if t.startswith('far'):
            for _ in range(2): w=['mangoC','rainA','jackB','teakA','mangoA','rainB','cocoB','rainA','mangoC'][r.integers(9)]; q=p[:2]+r.normal(0,5.2,2); z=hgt(*q); z=p[2]-.5 if np.isnan(z) else float(z); rows.append((q[0],q[1],z-.3,r.uniform(12,19)/HT[w],ID[w]))
        else: w=mp[t][r.integers(len(mp[t]))]; rows.append((p[0],p[1],p[2]-.12,max(uh*sc,5.5)/HT[w]*r.uniform(.94,1.1),ID[w]))
looks=lambda r,n: (r.integers(0,2,n),r.normal(0,1,n),r.normal(0,1,n))
T=np.array(rows); stay=np.array(stay); A=[a[stay] for a in(T,*looks(r,len(T)))]; T,mir,b,h=(np.concatenate(q) for q in zip(A,*((np.array(new),*looks(rg,len(new))) for new,rg in own.values()))); n=len(T)
# neighbours next to each other in memory: sort along a coarse grid, so tiles of the forest can be skipped when out of view
g=64; o=np.lexsort((T[:,0],np.floor(T[:,0]/g),np.floor(T[:,1]/g))); T,mir,b,h=T[o],mir[o],b[o],h[o]
xyz=np.stack([T[:,0],T[:,2],-T[:,1]],1); q=np.round(xyz*np.array([40,100,40])).astype('<i2'); s=np.clip(np.round(T[:,3]*80),1,255).astype('u1'); v=(T[:,4].astype('u1')|(mir.astype('u1')<<7)); tb=np.clip(np.round(128+b*32),0,255).astype('u1'); th=np.clip(np.round(128+h*32),0,255).astype('u1')
open(D+'raw/orig_trees.bin','wb').write(np.array([n],'<u4').tobytes()+q.tobytes()+s.tobytes()+v.tobytes()+tb.tobytes()+th.tobytes()); print(n,'trees',4+n*10,'bytes; scale',T[:,3].min().round(2),T[:,3].max().round(2),'y',xyz[:,1].min().round(1),xyz[:,1].max().round(1)); print({NAMES[i]:int((T[:,4]==i).sum()) for i in range(14)})
np.savez(D+'raw_trees.npz',T=T,mir=mir)
