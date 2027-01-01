"""The sculpted boulders are full of pits smaller than a triangle of the simplified ones, which then point anywhere: odd bright facets, smeared stone.
Here every pit narrower than 2 x CLOSE is filled and the rest smoothed, like granite that rain has worn. Size and footprint stay, so the light baked into the ground still fits.
raw/rocks_src?.bin/.json -> raw/rocks_smooth.bin/.json (same layout: position, direction, colour, openness; triangles)"""
from live_paths import *
import json,numpy as np
from scipy import ndimage as ni; from scipy.spatial import cKDTree; from skimage.measure import marching_cubes
H,CLOSE,SOFT=.03,.20,.075 # metres: voxel, half the width of the pits that are filled, softness of what is left
def noise(shape,cell,seed):
    r=np.random.default_rng(seed); n=[int(np.ceil(s/cell))+3 for s in shape]; return ni.map_coordinates(r.normal(size=n),np.meshgrid(*[np.arange(s)/cell+.5 for s in shape],indexing='ij'),order=3)
meta=[];buf=bytearray()
for part in '03':
    raw=open(LIVE+f'raw/rocks_src{part}.bin','rb').read()
    for m in json.load(open(LIVE+f'raw/rocks_src{part}.json')):
        f=np.frombuffer(raw,'<f4',m['nv']*10,m['at']).reshape(-1,10); t=np.frombuffer(raw,'<u4',m['nt']*3,m['at']+m['nv']*40).reshape(-1,3); v=f[:,:3].astype(float); pad=CLOSE*2+.3; lo=v.min(0)-pad; n=np.ceil((v.max(0)+pad-lo)/H).astype(int)
        a,b,c=v[t[:,0]],v[t[:,1]],v[t[:,2]]; P=np.concatenate([a,(a+b)/2,(b+c)/2,(c+a)/2,(a+b+c)/3]); g=np.zeros(n,bool); g[tuple(np.floor((P-lo)/H).astype(int).T)]=True
        lab,_=ni.label(~g); solid=lab!=lab[0,0,0]                                    # everything the air cannot reach
        k=np.arange(n[2]); any_=solid.any(2); first=solid.argmax(2); last=n[2]-1-solid[:,:,::-1].argmax(2); solid=any_[...,None]&(k>=first[...,None])&(k<=last[...,None]) # some are open underneath: filled from the lowest to the highest point
        out=ni.distance_transform_edt(~solid)*H; big=out<=CLOSE; solid=ni.distance_transform_edt(big)*H>CLOSE # closing
        d=ni.distance_transform_edt(~solid)*H-ni.distance_transform_edt(solid)*H; d=ni.gaussian_filter(d,SOFT/H)
        s=sum(map(ord,m['name'])); r1,r2,r3=noise(n,.62/H,s),noise(n,.27/H,s+1),noise(n,.12/H,s+2)
        d=d+.030*(1-2*np.abs(np.tanh(r1)))+.010*r2+.004*r3                           # broad worn edges, dents, unevenness
        p,tri,nor,_=marching_cubes(d,0,spacing=(H,)*3); p=p+lo+H/2
        gr=np.stack([ni.map_coordinates(q,((p-lo-H/2)/H).T,order=1) for q in np.gradient(ni.gaussian_filter(d,1.2))],1); gr/=np.linalg.norm(gr,axis=1)[:,None]
        w=np.cross(p[tri[:,1]]-p[tri[:,0]],p[tri[:,2]]-p[tri[:,0]])
        if (w*gr[tri[:,0]]).sum(1).mean()<0: tri=tri[:,::-1]
        dist,j=cKDTree(v).query(p,40); W=np.exp(-(dist/.09)**2)[...,None]+1e-9; al=(f[j,6:9]*W).sum(1)/W.sum(1); ao=np.percentile(f[j,9],80,axis=1) # the pits' darkness goes with the pits
        q=dict(name=m['name'],nv=len(p),nt=len(tri),at=len(buf),H=float(p[:,2].max())); buf+=np.c_[p,gr,al,ao].astype('<f4').tobytes()+tri.astype('<u4').tobytes(); meta.append(q)
        print(q,'size',(p.max(0)-p.min(0)).round(2),'was',(v.max(0)-v.min(0)).round(2),'colour',al.mean(0).round(3),'openness',ao.mean().round(2),flush=True)
open(LIVE+'raw/rocks_smooth.bin','wb').write(buf); json.dump(meta,open(LIVE+'raw/rocks_smooth.json','w'))
