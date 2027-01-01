"""Banks of earth that lay over kerbs, a lane and a parking bay: the land is cut back to the kerb, and a stone wall holds it. The walls under the kerbs of kerb_ends.py are made here too.
gate_road.npz, kerb_ends.json -> raw/road_banks.npz: the land (tV, tF, tC), the walls (wV, wF, wU: points, triangles, metres along the wall and up; `structures_fix.py Bank_Walls`
gives them their light) and posts that had to move (from, to); raw/road_banks.json: the lines the walls stand on. x east, y north, z up."""
from live_paths import *
import bpy,json,numpy as np,site_io; from mathutils.bvhtree import BVHTree; from scipy.ndimage import gaussian_filter1d,maximum_filter1d
from road_joints import ROADS; from land import split,cut
THICK,LIP,SLAB=.30,.03,.07   # of the wall; how far its covering slab sticks out; how thick that is
G=np.load(LIVE+'raw/gate_road.npz'); V,F,C=G['tV'].astype('f8'),G['tF'].astype('i8'),G['tC'].astype('f8'); E=json.load(open(LIVE+'raw/kerb_ends.json')); z_up=lambda p: np.asarray(p,'f8').reshape(-1,3)[:,[0,2,1]]*[1,-1,1]
tree=lambda T: BVHTree.FromPolygons(T.reshape(-1,3).tolist(),np.arange(len(T)*3).reshape(-1,3).tolist()); old=BVHTree.FromPolygons(V.tolist(),F.tolist())
def H(p): q=old.ray_cast((p[0],p[1],300.),(0,0,-1))[0]; return q[2] if q else np.nan
# ---- asphalt and kerbs as they lie now
def part(n): v=site_io.baked(ROADS[n]).astype('f8').copy(); v[:,2]=G['z'+n]; return v[np.asarray(ROADS[n]['F'])]
def level(T): n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); return T[np.abs(n[:,2])>.7*np.linalg.norm(n,axis=1)+1e-9]
circle={o['name']:site_io.baked(o).astype('f8')[np.asarray(o['F'])] for o in site_io.load() if o['name'].startswith('TurningHead')}; ends={k:z_up(E[k]['p'])[np.array(E[k]['f'])] for k in('kerb','road','tip')}
ROAD=np.concatenate([part('Road_Surface'),level(circle['TurningHead_Surface']),ends['road']]); KERB=np.concatenate([level(part('Road_Kerbs')),level(circle['TurningHead_Kerb']),level(ends['kerb'])]); ROAD,KERB=[T[~((np.abs(T.mean(1)[:,:2]-(-40,-21)).max(1)<14)&(T[...,2].mean(1)<2.9)&(T[...,2].mean(1)>2.4)&(np.ptp(T[...,2],axis=1)<1e-3))] for T in(ROAD,KERB)]   # without the underside of the turning circle
sheets=tree(np.concatenate([ROAD,KERB]))
def lowest(p): q=sheets.ray_cast((p[0],p[1],-100.),(0,0,1))[0]; return q[2] if q else np.nan   # the lowest asphalt or kerb there
# ---- the lines the walls stand on: inner edges of the kerbs, the bank on the left
LINES=dict(
    west=[(-37.999,-37.711,-3.13),(-36.414,-36.557,-3.046),(-34.846,-35.396,-2.953),(-33.241,-34.201,-2.854),(-31.646,-33.017,-2.75),(-30.066,-31.839,-2.47),(-28.507,-30.661,-1.927),(-26.975,-29.478,-1.402),(-25.484,-28.289,-.844),(-24.056,-27.093,-.255),(-22.759,-25.908,.353)],   # road to the West Pergola Gate, below the turning circle
    garden=[(-25.649,-16.003,2.806),(-23.754,-15.274,2.583),(-21.895,-14.559,2.405),(-20.023,-13.834,2.212),(-18.151,-13.109,2.009),(-16.263,-12.382,1.801),(-14.404,-11.668,1.593),(-12.601,-10.955,1.391),(-10.793,-10.204,1.198),(-8.892,-9.415,1.018),(-6.95,-8.65,.85)],   # access road, below the garden of the amphitheatre
    bay=[(28.372,14.75,-.83),(30.263,15.59,-.86),(32.177,16.415,-.881),(32.452,15.77,-.879),(33.24,13.95,-.879)])   # round the corner of the last parking bay
class Line:
    def __init__(s,P):
        s.P=np.asarray(P,'f8'); d=np.diff(s.P[:,:2],axis=0); s.l=np.linalg.norm(d,axis=1); s.t=d/s.l[:,None]; s.n=np.c_[-s.t[:,1],s.t[:,0]]; s.s=np.r_[0,np.cumsum(s.l)]
        a=np.r_[s.n[:1],s.n]; b=np.r_[s.n,s.n[-1:]]; s.m=(a+b)/(1+(a*b).sum(1))[:,None]   # at the corners: where two walls of the same thickness meet
    def at(s,q,d=0.):
        """the point q metres along the line and d metres behind it"""
        i=int(np.clip(np.searchsorted(s.s,q,'right')-1,0,len(s.l)-1)); f=(q-s.s[i])/s.l[i]; p=s.P[i]+(s.P[i+1]-s.P[i])*f; n=s.m[i] if f*s.l[i]<1e-3 else s.m[i+1] if (1-f)*s.l[i]<1e-3 else s.n[i]; return np.array([*(p[:2]+n*d),p[2]])
    def field(s,X):
        """for points X: how far behind the line they are (negative: in front), and how far along it"""
        best=np.full(len(X),np.inf); out=np.full(len(X),np.inf); q=np.zeros(len(X))
        for i in range(len(s.l)):
            r=X[:,:2]-s.P[i,:2]; u=np.clip(r@s.t[i],0,s.l[i]); d=np.linalg.norm(r-u[:,None]*s.t[i],axis=1); side=r@s.n[i]; nearer=(d<best-1e-9)|((d<best+1e-9)&(np.abs(side)>np.abs(out)*.999)&(u>0)); best[nearer]=d[nearer]; out[nearer]=(np.sign(side)*d)[nearer]; q[nearer]=(s.s[i]+u)[nearer]
        return out,q
# ---- the walls: strips of stone between two lines, divided every 35 cm
W=[]
def strip(low,high,uv_low,uv_high,out):
    """low, high = points along the two sides, out = about where its front looks"""
    low,high=np.asarray(low),np.asarray(high); n=len(low); v=np.r_[low,high]; i=np.arange(n-1); f=np.r_[np.c_[i,i+1,n+i+1],np.c_[i,n+i+1,n+i]]; c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); flip=(c@np.asarray(out,'f8'))<0 if np.ndim(out)==1 else (c*np.r_[out[:-1],out[:-1]]).sum(1)<0; f[flip]=f[flip][:,::-1]; W.append((v,f,np.r_[uv_low,uv_high]))
RUNS=[]
for name,P in LINES.items():
    L=Line(P); q=np.linspace(0,L.s[-1],int(L.s[-1]/.1)+1); over=np.array([H(L.at(a,.02))-L.at(a)[2] for a in q]); on=q[over>.04]; a,b=max(on[0]-.15,0),min(on[-1]+.15,L.s[-1]); S=np.linspace(a,b,int(np.ceil((b-a)/.35))+1); S=np.unique(np.r_[S,[c for c,m in zip(L.s[1:-1],L.m[1:-1]) if a<c<b and np.linalg.norm(m)>1.02]].round(4))   # a wall from the first to the last place where earth lay on the kerb
    K=np.array([L.at(c) for c in S]); land=np.array([H(L.at(c,THICK-.03)) for c in S]); T=np.maximum(land+.06-K[:,2],.10); T=np.maximum(T,np.interp(S,q,gaussian_filter1d(maximum_filter1d(np.interp(q,S,T),13),9)))+K[:,2]; n=np.array([L.at(c,1.)-L.at(c) for c in S]); n/=np.linalg.norm(n,axis=1)[:,None]; side=lambda d,h: np.c_[np.array([L.at(c,d)[:2] for c in S]),h]; u=S-S[0]; const=lambda h: np.c_[u,np.full(len(u),h)]
    strip(side(0,K[:,2]-.08),side(0,T-SLAB),np.c_[u,K[:,2]-.08],np.c_[u,T-SLAB],-n); strip(side(0,T-SLAB),side(-LIP,T-SLAB),const(.05),const(.08),(0,0,-1)); strip(side(-LIP,T-SLAB),side(-LIP,T),const(.08),const(.15),-n); strip(side(-LIP,T),side(THICK+.01,T),const(.02),const(.20),(0,0,1)); strip(side(THICK+.01,T),side(THICK+.01,T-.35),const(.02),const(.20),n)
    for i,t in((0,-1),(-1,1)):   # its two ends
        e=[side(-LIP if h else 0,T)[i] for h in(0,1)]; lo=np.array([[*side(0,T)[i][:2],K[i,2]-.08],[*side(THICK,T)[i][:2],K[i,2]-.08]]); hi=np.array([[*side(0,T)[i][:2],T[i]],[*side(THICK,T)[i][:2],T[i]]]); d=L.t[0 if i==0 else -1]*t; strip(lo,hi,np.c_[[0,THICK],lo[:,2]],np.c_[[0,THICK],hi[:,2]],(*d,0))
    RUNS.append((name,L,a,b)); print(f'{name:8} wall {b-a:5.1f} m, height over the kerb {np.round(T-K[:,2],2).tolist()}')
for w in E['walls']:   # those under the kerbs at the junctions; their front looks to `out`
    top,foot=z_up(w['top']),z_up(w['foot']); out=z_up(w['out'])[0]; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(top[:,:2],axis=0),axis=1))]; n=np.repeat(out[None],len(top),0); t=np.diff(top[:,:2],axis=0); t/=np.linalg.norm(t,axis=1)[:,None]; g=np.c_[-t[:,1],t[:,0]]; g*=np.sign(g[0]@out[:2]); n[:-1,:2]=g; n[-1,:2]=g[-1]
    strip(foot,top,np.c_[s,foot[:,2]],np.c_[s,top[:,2]],n); P=top[::-1] if Line(top).n[0]@out[:2]>0 else top; L=Line(P); RUNS.append(('junction',L,0.,L.s[-1]))
json.dump([[[round(float(c),3) for c in(p[0],p[2],-p[1])] for p in(L.at(q) for q in np.linspace(a,b,int((b-a)/.5)+2))] for _,L,a,b in RUNS],open(LIVE+'raw/road_banks.json','w'))   # where they stand, for export_site.mjs (x, y, z of the web page)
wV=np.concatenate([v for v,f,u in W]); k=np.cumsum([0]+[len(v) for v,f,u in W]); wF=np.concatenate([f+a for (v,f,u),a in zip(W,k)]); wU=np.concatenate([u for v,f,u in W])
# ---- the land
near=lambda X,r: np.min([np.where(np.abs(L.field(X)[0])<1e9,np.abs(L.field(X)[0]),np.inf) for _,L,_,_ in RUNS],axis=0)<r
n0=len(F)
for most,r in((1.6,4.),(.8,.9)):
    for _ in range(5):
        size=np.linalg.norm(V[F]-np.roll(V[F],-1,1),axis=2).max(1); big=size>most; c=V[F].mean(1); pick=np.zeros(len(F),bool); pick[big]=near(c[big],r)
        if not pick.any(): break
        V,F,C=split(V,F,C,lambda c,pick=pick: pick)
for name,L,a,b in RUNS:   # edges exactly behind the face of the wall and inside it: all the height between them stays hidden there
    for d in(.05,.24):
        f,q=L.field(V); f=np.where((q>a+1e-6)&(q<b-1e-6)&(np.abs(f)<3),f,99.); V,F,C,_=cut(V,F,C,f,d)
mine=np.where(near(V,5.))[0]; zone=V[mine]; z=zone[:,2].copy(); low=np.array([lowest(p) for p in zone]); m=~np.isnan(low); z[m]=np.minimum(z[m],low[m]-.05); print('land over asphalt and kerbs: points lowered',int((z<zone[:,2]-1e-6).sum()))
for name,L,a,b in RUNS:   # under the kerb in front of a wall and just behind its face: below that kerb, also in the joints between its stones
    if name=='junction': continue   # no kerb at its foot, but open ground
    f,q=L.field(zone)
    for k in np.where((f>=-.70)&(f<=.05+1e-3)&(q>a-.02)&(q<b+.02))[0]: z[k]=min(z[k],L.at(q[k])[2]-.07)
was=V[mine,2].copy(); V[mine,2]=z
rng=np.random.default_rng(1); T=np.concatenate([ROAD,KERB]); area=lambda T: np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1)/2
def over(T,many):
    """`many` points per square metre on the triangles T: which triangle each lies on, and the triangle of the land that covers it there (-1: none)"""
    A=area(T); i=rng.choice(len(T),int(A.sum()*many),p=A/A.sum()); u=rng.random((len(i),2)); m=u.sum(1)>1; u[m]=1-u[m]; P=T[i,0]+(T[i,1]-T[i,0])*u[:,:1]+(T[i,2]-T[i,0])*u[:,1:]; h=np.array([lowest(p) for p in P]); ok=(h==h)&(h>P[:,2]-.3); i,P=i[ok],np.c_[P[ok,:2],h[ok]]; t=BVHTree.FromPolygons(V.tolist(),F.tolist()); hit=[t.ray_cast((*p[:2],300.),(0,0,-1)) for p in P]
    return i,np.array([q[2] if q[0] is not None and q[0][2]>p[2]+.004 else -1 for q,p in zip(hit,P)])
i,bad=over(T,25); T=T[near(T.mean(1),6.)|np.isin(np.arange(len(T)),i[bad>=0])]
for _ in range(10):   # a triangle whose corners lie beside a kerb can still cross it: divided and its new points lowered, until none is left
    i,bad=over(T,150); bad=np.unique(bad[bad>=0])
    if not len(bad): break
    n=len(V); long=np.linalg.norm(V[F[bad]]-np.roll(V[F[bad]],-1,1),axis=2).max(1)>.10; pick=np.zeros(len(F),bool); pick[bad[long]]=True; print('triangles through a kerb or a lane',len(bad),'divided',int(long.sum()))
    for k in np.unique(F[bad[~long]]): h=min((q for q in(lowest(V[k]+d) for d in np.array([(0,0,0),(.06,0,0),(-.06,0,0),(0,.06,0),(0,-.06,0)])) if q==q),default=np.nan); V[k,2]=min(V[k,2],h-.05) if h==h else V[k,2]
    if long.any():
        V,F,C=split(V,F,C,lambda c,pick=pick: pick)
        for k in range(n,len(V)): h=lowest(V[k]); V[k,2]=min(V[k,2],h-.05) if h==h else V[k,2]
print('triangles',n0,'->',len(F),'points lowered',int((was-z>.01).sum()),'by at most',(was-z).max().round(2),'m')
# ---- what stands where the wall is now: posts move to the kerb in front of it
moves=[]
for o in site_io.load():
    if not o['inst'] or o['name'].startswith(('Trees_','Cars_','People_')): continue
    for M in site_io.to_z(o['M']):
        p=M[:3,3]
        for name,L,a,b in RUNS:
            f,q=L.field(p[None])
            if np.abs(M[:3,:3]).sum()<1e-6 or name=='junction' or not(a<q[0]<b and -.05<f[0]<THICK+.1 and abs(p[2]-H(p))<1.5): continue
            to=L.at(q[0],-.35); assert o['name']=='Bollards',(o['name'],p); moves.append([*p,*to]); print('   post',p.round(2).tolist(),'->',to.round(2).tolist())
np.savez(LIVE+'raw/road_banks.npz',tV=V.astype('f4'),tF=F.astype('i4'),tC=C.astype('f4'),wV=wV.astype('f4'),wF=wF.astype('i4'),wU=wU.astype('f4'),posts=np.array(moves).reshape(-1,6)); print('walls: triangles',len(wF))
