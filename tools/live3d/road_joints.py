"""Where two pieces of road meet with a step. The road from the hairpin starts 12 cm below the access road, with a wedge of bare soil in
between: it rises to the same height, and a piece of asphalt closes the wedge. Used by gate_road.py, which stores the result;
heights(V, kind) moves any points (x east, y north, z up). (The ramp of the parking drive is in the model itself: `ramp` in src/model/layout.js.)"""
from live_paths import *
import site_io,numpy as np
ROADS={o['name']:o for o in site_io.load() if o['name'].startswith('Road_')}
S=site_io.baked(ROADS['Road_Surface']); _f=np.asarray(ROADS['Road_Surface']['F'])
def _pieces():
    """the road surface in connected pieces: a list of triangle corners (n, 3, 3) each"""
    up=list(range(len(S)))
    def root(a):
        while up[a]!=a: up[a]=up[up[a]]; a=up[a]
        return a
    seen={}
    for i,v in enumerate(map(tuple,S.round(3))): up[root(i)]=root(seen.setdefault(v,i))
    for a,b,c in _f: up[root(b)]=root(a); up[root(c)]=root(a)
    r=np.array([root(f[0]) for f in _f]); return [S[_f[r==k]] for k in dict.fromkeys(r)]
_,ACCESS,_,_,HAIRPIN=_pieces()[:5]   # ring, access road, parking drive, road to the west gate, road from the hairpin; then the rounded corners
def over(T,p):
    """height of the triangles T above the points p (n, 2), nan beside them"""
    out=np.full(len(p),np.nan)
    for a,b,c in T:
        d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-9: continue
        u=((b[1]-c[1])*(p[:,0]-c[0])+(c[0]-b[0])*(p[:,1]-c[1]))/d; v=((c[1]-a[1])*(p[:,0]-c[0])+(a[0]-c[0])*(p[:,1]-c[1]))/d; m=(u>-1e-6)&(v>-1e-6)&(u+v<1+1e-6); out[m]=np.fmax(out[m],(u*a[2]+v*b[2]+(1-u-v)*c[2])[m])
    return out
def beside(T,p):
    """distance to the triangles T seen from above, and their height at the nearest point"""
    e=np.concatenate([T,np.roll(T,-1,1)],-1).reshape(-1,6); t=np.linspace(0,1,24)[:,None,None]; q=(e[None,:,:3]*(1-t)+e[None,:,3:]*t).reshape(-1,3); d=np.linalg.norm(p[:,None]-q[None,:,:2],axis=2); i=d.argmin(1); return d[np.arange(len(p)),i],q[i,2]
JOINTS=((ACCESS,HAIRPIN,6.,.14,(37,6),12),)   # upper road, lower road, length of the ramp, highest step, where (x, y), points looked at (metres around it)
ABOVE=dict(Road_Surface=0,Road_Markings=.03,Road_Kerbs=.04,Road_Shoulders=-.03,Terrain=-.12)   # usual height over the road
def heights(V,kind):
    """the new z of points that belong to `kind` (a key of ABOVE)"""
    V=np.asarray(V,'f8'); z=V[:,2].copy()
    for upper,lower,length,step,at,far in JOINTS:
        close=lambda T: T[np.linalg.norm(T[...,:2]-np.array(at),axis=2).min(1)<far+12]; upper,lower=close(upper),close(lower)
        near=np.where(np.linalg.norm(V[:,:2]-np.array(at),axis=1)<far)[0]; p=V[near,:2]; d,h=beside(upper,p); m=d<length; near,p,d,h=near[m],p[m],d[m],h[m]
        if not len(near): continue
        side,_=beside(lower,p); on=over(lower,p); side=np.where(np.isnan(on),side,0); top=over(upper,p); under=~np.isnan(top); reach=1-np.clip((side-2.4)/2.6,0,1)   # full height on the road, its kerb and shoulder, then back to the old land
        lift=np.clip(h-(z[near]-ABOVE[kind]),0,step)*(1-np.where(under,0,d)/length)*reach
        if kind=='Road_Surface':   # only the lower road itself; under the upper one it stays just out of sight. (5 cm: the light scene lays every piece of road a little lower than the one before)
            mine=(np.abs(V[near][:,None]-lower.reshape(-1,3)[None])<(2e-3,2e-3,5e-2)).all(2).any(1); lift=np.where(mine,np.where(under,top-.03-z[near],lift),0)
        else: lift=np.where(under,0,lift)
        z[near]+=lift
    return z
def wedge():
    """asphalt over the bare soil between the access road and the road from the hairpin: corners and triangles"""
    a,b=ACCESS.reshape(-1,3)[:2]; c,d=HAIRPIN.reshape(-1,3)[:2]; u,v=(b-a)[:2],(d-c)[:2]; s=np.linalg.solve(np.c_[u,-v],(c-a)[:2])[0]; p=a+(b-a)*s
    d=d.copy(); d[2]=heights(d[None],'Road_Surface')[0]; w=np.array([-u[1],u[0]])/np.linalg.norm(u); w*=np.sign(w@(ACCESS[...,:2].reshape(-1,2).mean(0)-a[:2])); e=np.array([v[1],-v[0]])/np.linalg.norm(v); e*=np.sign(e@(HAIRPIN[...,:2].reshape(-1,2).mean(0)-d[:2]))
    low=lambda q,k: np.r_[q[:2]+k*.35,q[2]-.02]; P=np.array([a,d,p,low(a,w),low(p,w),low(d,e),low(p,e)]); F=np.array([[0,1,2],[3,0,2],[3,2,4],[1,5,6],[1,6,2]])
    n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]])[:,2]; F[n<0]=F[n<0][:,::-1]; return P.astype('f4'),F.astype('i4')
if __name__=='__main__':
    for k in ABOVE:
        V=site_io.baked(ROADS[k]) if k!='Terrain' else np.load(LIVE+'raw/gate_road.npz')['tV']; q=heights(V,k)-V[:,2]; m=np.abs(q)>.005; print(f'{k:15} points moved {m.sum():4} of {len(V)}, up to {q.max():.2f} m, down to {q.min():.2f} m')
    P,F=wedge(); print('wedge',P.round(2).tolist())
