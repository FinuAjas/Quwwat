"""Unbranded family cars: a three-view smooth hull, meshed finely, then cut into glass, lamps, trim and doors."""
import numpy as np, math
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.interpolate import PchipInterpolator, splprep, splev
from skimage.measure import marching_cubes
import shapely.geometry as sg, shapely
def smax(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.maximum(a,b)+h*h*k*.25
def smin(a,b,k): return -smax(-a,-b,k)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def curve(P,n=600,s=0.0):
    P=np.array(P,float); t,_=splprep([np.r_[P[:,0],P[0,0]],np.r_[P[:,1],P[0,1]]],s=s,per=True,k=3); return np.stack(splev(np.linspace(0,1,n,endpoint=False),t),-1)
def soft(P,r=.05,n=10):
    """polygon with rounded corners (radius per point allowed as third value)"""
    P=[(*p,r) if len(p)==2 else p for p in P]; out=[]; m=len(P)
    for i in range(m):
        a,b,c=np.array(P[i-1][:2]),np.array(P[i][:2]),np.array(P[(i+1)%m][:2]); u=a-b;v=c-b; lu,lv=np.linalg.norm(u),np.linalg.norm(v); q=min(P[i][2],lu*.49,lv*.49); p0=b+u/lu*q;p2=b+v/lv*q; t=np.linspace(0,1,n)[:,None]; out.append((1-t)**2*p0+2*t*(1-t)*b+t*t*p2)
    return np.concatenate(out)
class Field2:
    """signed distance to a closed outline, sampled smoothly"""
    def __init__(s,poly,lo,hi,h=.004,blur=1.2):
        from skimage.draw import polygon2mask
        s.lo=np.array(lo);s.h=h; n=((np.array(hi)-lo)/h).astype(int)+1; q=(np.asarray(poly)-lo)/h; m=polygon2mask(tuple(n),q); d=(distance_transform_edt(~m)-distance_transform_edt(m)); d=np.where(d>0,d-.5,d+.5)*h; s.d=gaussian_filter(d,blur).astype('f4')
    def __call__(s,u,v): return map_coordinates(s.d,[np.clip((u-s.lo[0])/s.h,0,s.d.shape[0]-1),np.clip((v-s.lo[1])/s.h,0,s.d.shape[1]-1)],order=1)
def polyfield(poly,U,V):
    """exact signed distance of points to a polygon (negative inside)"""
    P=np.asarray(poly,float); pts=np.c_[U.ravel(),V.ravel()]; d=np.full(len(pts),1e9); ins=np.zeros(len(pts),bool); x,y=pts.T
    for a,b in zip(P,np.roll(P,-1,0)):
        e=b-a; L=e@e+1e-15; t=np.clip(((pts-a)@e)/L,0,1); d=np.minimum(d,((pts-a-t[:,None]*e)**2).sum(1)); c=((a[1]>y)!=(b[1]>y))&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1]+1e-15)+a[0]); ins^=c
    return (np.sqrt(d)*np.where(ins,-1,1)).reshape(np.shape(U))
SPEC=dict(
 suv=dict(ax=(1.31,-1.31),R=.352,W=.905,lower=[(1.98,.235),(2.12,.32),(2.165,.50),(2.150,.70),(2.085,.86),(1.93,.945),(1.55,1.005),(1.05,1.055),(.4,1.06),(-.5,1.075),(-1.5,1.10),(-1.98,1.09),(-2.125,1.0),(-2.155,.80),(-2.215,.60),(-2.19,.40),(-2.05,.27),(-1.6,.215),(0,.20),(1.5,.205)],
   green=[(1.24,.96),(.80,1.30),(.42,1.545),(.12,1.615),(-.45,1.640),(-1.1,1.625),(-1.68,1.575),(-1.93,1.50),(-2.02,1.33),(-2.10,1.05),(-1.9,.93),(0,.90)],belt=1.075,roofw=.655,beltw=.835,sweep=(.34,.20),crown=.045,
   side=[[(1.02,1.115,.05),(.36,1.515,.10),(-.02,1.55,.05),(-.05,1.105,.02)],[(-.13,1.105,.02),(-.10,1.555,.04),(-1.02,1.545,.05),(-1.06,1.125,.03)],[(-1.13,1.13,.03),(-1.09,1.54,.04),(-1.55,1.505,.12),(-1.80,1.20,.06),(-1.70,1.14,.04)]],
   dlo=[(1.10,1.095,.05),(.38,1.545,.12),(-.45,1.583,.6),(-1.60,1.535,.14),(-1.90,1.19,.07),(-1.74,1.115,.05)],doors=[[(.98,.36,.04),(1.04,.70,.1),(1.02,1.09,.05),(.36,1.56,.10),(-.09,1.59,.04),(-.09,.33,.05)],[(-.09,.33,.05),(-.09,1.59,.04),(-1.08,1.58,.06),(-1.10,1.02,.12),(-.86,.62,.15),(-.80,.33,.08)]],clad=.105,sill=.40),
 hatch=dict(ax=(1.225,-1.225),R=.305,W=.862,lower=[(1.86,.18),(1.98,.27),(2.02,.44),(2.005,.62),(1.935,.765),(1.78,.85),(1.45,.918),(1.0,.970),(.4,.975),(-.5,.995),(-1.3,1.02),(-1.70,1.01),(-1.82,.92),(-1.85,.72),(-1.885,.54),(-1.86,.35),(-1.74,.23),(-1.4,.18),(0,.165),(1.4,.17)],
   green=[(1.20,.88),(.76,1.20),(.36,1.415),(.05,1.480),(-.45,1.500),(-.98,1.475),(-1.42,1.415),(-1.62,1.35),(-1.72,1.20),(-1.80,.97),(-1.6,.86),(0,.82)],belt=.99,roofw=.615,beltw=.79,sweep=(.36,.22),crown=.045,
   side=[[(.98,1.025,.05),(.32,1.385,.10),(-.05,1.415,.05),(-.08,1.015,.02)],[(-.16,1.017,.02),(-.13,1.42,.04),(-.88,1.40,.06),(-1.16,1.16,.10),(-1.12,1.045,.05)]],
   dlo=[(1.06,1.005,.05),(.34,1.415,.12),(-.40,1.447,.5),(-1.00,1.415,.14),(-1.33,1.12,.08),(-1.20,1.025,.05)],doors=[[(.93,.30,.04),(.99,.62,.1),(.97,1.0,.05),(.32,1.43,.10),(-.12,1.455,.04),(-.12,.28,.05)],[(-.12,.28,.05),(-.12,1.455,.04),(-.98,1.44,.08),(-1.10,.98,.12),(-.86,.58,.14),(-.80,.28,.08)]],clad=0,sill=.26),
 sedan=dict(ax=(1.325,-1.325),R=.318,W=.875,lower=[(2.05,.175),(2.17,.27),(2.205,.44),(2.180,.60),(2.09,.73),(1.90,.805),(1.50,.875),(1.02,.935),(.4,.945),(-.5,.965),(-1.3,.995),(-1.80,1.035),(-2.17,1.035),(-2.30,.95),(-2.315,.75),(-2.335,.56),(-2.30,.36),(-2.16,.24),(-1.7,.185),(0,.165),(1.5,.17)],
   green=[(1.26,.84),(.80,1.14),(.34,1.355),(0,1.435),(-.45,1.462),(-.90,1.435),(-1.28,1.335),(-1.62,1.17),(-1.92,.99),(-1.7,.85),(0,.80)],belt=.965,roofw=.600,beltw=.795,sweep=(.38,.24),crown=.042,
   side=[[(1.02,.985,.05),(.30,1.335,.10),(-.06,1.370,.05),(-.09,.982,.02)],[(-.17,.984,.02),(-.14,1.375,.04),(-.80,1.350,.10),(-1.12,1.20,.10),(-1.20,1.03,.05)],],
   dlo=[(1.10,.965,.05),(.32,1.365,.12),(-.42,1.403,.5),(-.86,1.375,.14),(-1.30,1.17,.12),(-1.50,1.03,.05),(-1.30,.995,.05)],doors=[[(.97,.31,.04),(1.03,.60,.1),(1.01,.96,.05),(.30,1.38,.10),(-.13,1.415,.04),(-.13,.28,.05)],[(-.13,.28,.05),(-.13,1.415,.04),(-.86,1.39,.10),(-1.26,1.14,.10),(-1.18,.92,.12),(-.95,.58,.14),(-.86,.28,.08)]],clad=0,sill=.27))
class Body:
    def __init__(s,kind,h=.0105):
        p=SPEC[kind]; s.p=p; s.kind=kind; lo=np.array([-2.55,-.02,.02]); hi=np.array([2.5,1.12,1.82]); n=((hi-lo)/h).astype(int)+1; x=lo[0]+np.arange(n[0])*h; y=lo[1]+np.arange(n[1])*h; z=lo[2]+np.arange(n[2])*h; X,Y,Z=np.meshgrid(x,y,z,indexing='ij'); X=X.astype('f4');Y=Y.astype('f4');Z=Z.astype('f4'); W=p['W']; t=(Y/W)**2
        fl=Field2(curve(p['lower'],1600),(-3.2,-.3),(3.2,2.2)); fg=Field2(curve(p['green'],1600),(-3.2,-.3),(3.2,2.2)); xf=max(q[0] for q in p['lower']); xr=min(q[0] for q in p['lower']); sf,sr=p['sweep']
        sx=X+sf*t**1.35*ss(.2,xf,X)-sr*t**1.35*ss(-.2,xr,-X*-1)*0-(-sr)*0; sx=np.where(X>0,X+sf*t**1.35*ss(.1,xf*.95,X),X-sr*t**1.35*ss(.1,-xr*.95,-X))
        d_side=fl(sx,Z+p['crown']*t*ss(.7,.95,Z))
        # width of the lower body against height, with a shoulder line and tucked sills; slightly waisted along the length
        zz=np.array([.0,.18,.30,.46,.62,.74,.84,.93,1.02,1.2,1.7]); b=p['belt']; k=np.array([.86,.915,.962,.985,.997,1.0,.992,.976,.945,.90,.80]); zc=.1+(zz-.1)*(b/1.0); wz=PchipInterpolator(zc,k*W); w=wz(np.clip(Z,0,1.7)); taper=1-.050*ss(.9,xf,X)**2*1.0-.055*ss(.9,-xr,-X)**2; hip=.016*np.exp(-((X-p['ax'][1])/.55)**2)*np.exp(-((Z-.80*b)/.16)**2)+.012*np.exp(-((X-p['ax'][0])/.5)**2)*np.exp(-((Z-.76*b)/.15)**2); scoop=.026*np.exp(-((Z-.47*b)/.11)**2)*ss(-1.05,-.5,X)*ss(1.10,.5,X)+.011*np.clip(1-np.abs(Z-(.800+.022*X*-1)*b)/.075,0,1)*(Z<(.800-.022*X)*b)*ss(-1.9,-1.5,X)*ss(1.75,1.3,X); d_w=(Y-w*taper-hip+scoop)*.985
        body=smax(d_side,d_w,.16)
        # greenhouse
        zr=max(q[1] for q in p['green']); u=np.clip((Z-p['belt'])/(zr-p['belt']),-.6,1.2); gw=p['beltw']+(p['roofw']-p['beltw'])*(u*.72+.28*np.clip(u,0,1.2)**2); gx=np.where(X>0,X+.30*t*ss(-.1,1.1,X),X-.22*t*ss(.6,1.9,-X)); d_g=fg(gx,Z+.05*t); gw=gw*(1-.10*ss(-.6,-2.0,X)*1.0-.03*ss(.5,1.2,X)); d_gw=(Y-gw)*.95; gh=smax(d_g,d_gw,.15); d=smin(body,gh,.035)
        # arches: rounded flare, then the wheel well
        for a in p['ax']:
            r=np.hypot(X-a,Z-p['R']); ra=p['R']+.055; fla=.020*np.exp(-((r-ra-.03)/.055)**2)*ss(.5,.75,Y); d=d-fla; well=smax(r-ra,.52-Y,.02); d=smax(d,-well,.018)
        s.vol=gaussian_filter(d,1.1); s.lo=lo; s.h=h; v,f,_,_=marching_cubes(s.vol,0,spacing=(h,)*3); v=v+lo
        for _ in range(3): g=s.grad(v); v=v-(s.val(v)/np.maximum((g*g).sum(1),.3))[:,None]*g
        v[np.abs(v[:,1])<h*.6,1]=0; f=f[(v[f][:,:,1].max(1)>1e-6)]; n_=s.grad(v); n_/=np.linalg.norm(n_,axis=1)[:,None]; fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); 
        if ((fn*n_[f[:,0]]).sum(1)).mean()<0: f=f[:,::-1]
        s.V,s.F,s.N=v,f,n_; s.L=np.zeros(len(f),int)
    def val(s,v): return map_coordinates(s.vol,((v-s.lo)/s.h).T,order=1,mode='nearest')
    def grad(s,v,e=None):
        e=e or s.h*1.3; o=np.zeros_like(v)
        for i in range(3): a=v.copy();b=v.copy(); a[:,i]+=e;b[:,i]-=e; o[:,i]=(s.val(a)-s.val(b))/(2*e)
        y0=np.abs(v[:,1])<s.h*.6; o[y0,1]=0; return o
    def cut(s,g,label,only=None,flip=False):
        """split triangles where field g (per vertex) crosses zero; faces with g<0 (and in `only`) get `label`"""
        F,L=s.F,s.L; ok=np.ones(len(F),bool) if only is None else np.isin(L,only); g=np.where(np.abs(g)<1e-5,1e-5,g); sg_=g[F]<0; c=sg_.sum(1); whole=ok&(c==3); L=L.copy(); L[whole]=label; mix=ok&(c>0)&(c<3); fm=F[mix]; lm=L[mix]; sm=sg_[mix]
        if len(fm)==0: s.L=L; return
        odd=np.where(c[mix]==1,np.argmax(sm,1),np.argmin(sm,1)); r=np.arange(len(fm)); a=fm[r,odd]; b=fm[r,(odd+1)%3]; d=fm[r,(odd+2)%3]
        def new(p,q): lo_=np.minimum(p,q);hi_=np.maximum(p,q); return lo_,hi_
        E=np.r_[np.c_[new(a,b)],np.c_[new(a,d)]]; U,inv=np.unique(E,axis=0,return_inverse=True); inv=inv.ravel(); t=g[U[:,0]]/(g[U[:,0]]-g[U[:,1]]); t=t[:,None]; nv=s.V[U[:,0]]*(1-t)+s.V[U[:,1]]*t; nn=s.N[U[:,0]]*(1-t)+s.N[U[:,1]]*t; nn/=np.linalg.norm(nn,axis=1)[:,None]+1e-12; k=len(s.V); ab=inv[:len(a)]+k; ad=inv[len(a):]+k; inside=c[mix]==1
        F2=np.r_[F[~mix],np.c_[a,ab,ad],np.c_[ab,b,d],np.c_[ab,d,ad]]; la=np.where(inside,label,lm); lb=np.where(inside,lm,label); s.V=np.r_[s.V,nv]; s.N=np.r_[s.N,nn]; s.F=F2; s.L=np.r_[L[~mix],la,lb,lb]
    def inset(s,label,depth,wall,push=None):
        """drop one region into the body and close the step with a wall"""
        R=s.L==label; f=s.F[R]; 
        if not len(f): return
        used=np.unique(f); mp=np.full(len(s.V),-1); mp[used]=np.arange(len(used))+len(s.V); e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; key=np.sort(e,1); U,inv,c=np.unique(key,axis=0,return_inverse=True,return_counts=True); bd=e[c[inv.ravel()]==1]; bd=bd[~((s.V[bd[:,0],1]<1e-6)&(s.V[bd[:,1],1]<1e-6))]; dv=-s.N[used]*depth if push is None else np.array(push)*depth
        s.V=np.r_[s.V,s.V[used]+dv]; s.N=np.r_[s.N,s.N[used]]; F=s.F.copy(); F[R]=mp[f]; w=np.r_[np.c_[bd[:,0],bd[:,1],mp[bd[:,1]]],np.c_[bd[:,0],mp[bd[:,1]],mp[bd[:,0]]]]; s.F=np.r_[F,w]; s.L=np.r_[s.L,np.full(len(w),wall)]
    def region(s,label):
        f=s.F[s.L==label]; u,i=np.unique(f,return_inverse=True); return s.V[u].copy(),i.reshape(-1,3),s.N[u].copy()

# ------------------------------------------------------------ regions (angles in degrees around the nose / tail)
def sym(P): P=[tuple(p) for p in P]; return P+[(-p[0],*p[1:]) for p in P[::-1]]
DET=dict(
 suv=dict(cowl=1.095,wtop=1.545,wb=.735,wt=.585,ws=(1.10,.40),rear=dict(kind='z',b=1.165,t=1.50,wb=.665,wt=.585),head=[(23,.765,.01),(22,.80,.008),(38,.850,.02),(55,.905,.02),(60,.900,.01),(55,.845,.03),(41,.765,.03)],drl=[(23,.788),(38,.838),(56,.892),(56.5,.884),(38,.826),(23,.777)],
   tail=[(30,.985,.015),(30,1.055,.02),(58,1.115,.02),(72,1.110,.01),(66,1.03,.04),(50,.985,.03)],grille=sym([(.435,.765,.03),(.47,.72,.03),(.40,.585,.05)]),low=sym([(.50,.44,.03),(.58,.40,.03),(.52,.315,.03)]),fog=[(33,.60,.02),(47,.625,.02),(46,.50,.03),(35,.49,.03)],hood=sym([(.70,1.145,.05),(.775,1.55,.2),(.745,1.90,.10),(.50,2.035,.15)]),gate=sym([(.60,1.60,.10),(.70,1.10,.10),(.71,.86,.05),(.62,.60,.05)]),plate=(.51,.70),flap=(-1.50,.93)),
 hatch=dict(cowl=1.005,wtop=1.415,wb=.70,wt=.545,ws=(1.05,.34),rear=dict(kind='z',b=1.065,t=1.355,wb=.61,wt=.53),head=[(24,.655,.01),(23,.695,.008),(37,.755,.02),(55,.822,.02),(61,.822,.01),(56,.75,.03),(42,.66,.03)],drl=[(24,.672),(38,.735),(57,.808),(57.5,.799),(38,.722),(24,.662)],
   tail=[(40,.90,.02),(38,.985,.02),(58,1.045,.03),(72,1.03,.01),(68,.93,.04),(54,.865,.03)],grille=sym([(.42,.635,.02),(.44,.605,.02),(.40,.56,.02)]),low=sym([(.56,.44,.05),(.60,.36,.04),(.48,.255,.04)]),fog=[(37,.45,.02),(49,.47,.02),(47,.36,.03),(39,.35,.03)],hood=sym([(.67,1.065,.05),(.735,1.45,.2),(.70,1.76,.10),(.45,1.885,.15)]),gate=sym([(.55,1.45,.10),(.655,1.0,.10),(.665,.75,.05),(.58,.52,.05)]),plate=(.485,.66),flap=(-1.42,.86)),
 sedan=dict(cowl=.970,wtop=1.365,wb=.71,wt=.535,ws=(1.08,.32),rear=dict(kind='x',b=-1.70,t=-1.06,wb=.665,wt=.535),head=[(25,.635,.01),(24,.672,.008),(37,.720,.02),(55,.788,.02),(62,.790,.01),(56,.72,.03),(42,.635,.03)],drl=[(25,.652),(38,.703),(57,.776),(57.5,.767),(38,.690),(25,.642)],
   tail=[(20,.885,.012),(20,.935,.012),(48,.975,.02),(70,.985,.01),(66,.90,.03),(48,.855,.03)],grille=sym([(.43,.640,.03),(.47,.605,.03),(.39,.48,.05)]),low=sym([(.55,.36,.04),(.60,.30,.04),(.50,.235,.03)]),fog=[(38,.44,.02),(50,.46,.02),(48,.345,.03),(40,.335,.03)],hood=sym([(.68,1.075,.05),(.75,1.5,.2),(.72,1.90,.10),(.46,2.055,.15)]),gate=sym([(.67,-1.74,.05),(.70,-2.0,.1),(.66,-2.255,.05)]),plate=(.47,.72),flap=(-1.62,.86)))
PAINT,GLASS,TRIM,LAMP,LAMPW,TAILIN,GRIL,PLAST,GAP,CHROME,LENS,RLENS,PLATE,INNER,LED,RLED,MIRR,RUB,SEAT,DASH=range(20)
def build(kind,h=.0105,far=False):
    """`far`: for cars seen from far away: no joints, no slats, lamps and number plates as areas on the body, frames of the windows as dark as the panes"""
    b=Body(kind,h); p=b.p; D=DET[kind]; zz=b
    x=lambda:b.V[:,0]
    def pf(poly,U,V,ok): return np.where(ok,polyfield(poly,U,V),1.)
    def side(poly,ymin=.35,ny=.05): return pf(poly,b.V[:,0],b.V[:,2],(b.V[:,1]>ymin)&(b.N[:,1]>ny))
    def fr(poly,s=1): return pf(poly,b.V[:,1],b.V[:,2],(b.V[:,0]*s>.3)&(b.N[:,0]*s>.12))
    xc=max(q[0] for q in p['lower'])-1.05; xk=min(q[0] for q in p['lower'])+1.05
    def ang(poly,s=1): c=xc if s>0 else xk; a=np.degrees(np.arctan2(b.V[:,1],(b.V[:,0]-c)*s))/57.3; q=soft([(t[0]/57.3,*t[1:]) for t in poly],.01,8); return pf(q,a,b.V[:,2],((b.V[:,0]-c)*s>.15)&(b.N[:,2]<.93))
    # black lower body / arch cladding first, so later cuts can sit on it
    Ra=p['R']+.055; sil=p['sill']; 
    def clad():
        V=b.V; g=V[:,2]-(sil+.05*ss(1.5,2.1,np.abs(V[:,0])) if kind=='suv' else p['sill']-.02); 
        if p['clad']:
            for a in p['ax']: g=np.minimum(g,np.where(V[:,1]>.45,np.hypot(V[:,0]-a,V[:,2]-p['R'])-(p['R']+p['clad']),1.))
        return g
    b.cut(clad(),PLAST,[PAINT])
    for a in p['ax']: b.cut(np.where(np.hypot(b.V[:,0]-a,b.V[:,2]-p['R'])<Ra+.004,np.where(b.V[:,1]>.45,np.maximum(np.hypot(b.V[:,0]-a,b.V[:,2]-p['R'])-Ra-.001,b.V[:,1]-10),1.),np.hypot(b.V[:,0]-a,b.V[:,2]-p['R'])-Ra-.001),PLAST,[PAINT])
    if far:
        b.cut(side(soft(p['dlo'],.06)),GLASS,[PAINT]); b.cut(fr(soft(sym([(D['wt'],D['wtop'],.05),(D['wb'],D['cowl'],.06)]),.05))-.018,GLASS,[PAINT]); b.cut((np.abs(np.degrees(np.arctan2(b.N[:,1],b.N[:,0]))-49)-12.5)/57.3,PAINT,[GLASS])
        r=D['rear']; q=soft(sym([(r['wt'],r['t'],.05),(r['wb'],r['b'],.06)]),.05); b.cut((fr(q,-1) if r['kind']=='z' else pf(q,b.V[:,1],b.V[:,0],(b.N[:,2]>.3)&(b.V[:,2]>p['belt']+.02)))-.012,GLASS,[PAINT])
        b.cut(ang(D['head'])-.004,LENS,[PAINT,PLAST]); b.cut(ang(D['tail'],-1)-.004,RLENS,[PAINT,PLAST]); b.cut(fr(soft(D['grille'],.03))-.004,GRIL,[PAINT,PLAST]); b.cut(fr(soft(D['low'],.03))-.006,GRIL,[PAINT,PLAST]); b.cut(ang(D['fog'])-.005,GRIL,[PAINT,PLAST])
        for s_,zp in((1,D['plate'][0]),(-1,D['plate'][1])): b.cut(fr([(-.25,zp-.056),(.25,zp-.056),(.25,zp+.056),(-.25,zp+.056)],s_),PLATE,[PAINT,PLAST,GRIL])
        return b,[],D
    # side glazing: gloss-black surround, then the panes
    b.cut(side(soft(D_:=p['dlo'],.06)),TRIM,[PAINT]); 
    for q in p['side']: b.cut(side(soft(q)),GLASS,[TRIM])
    ws=soft(sym([(D['wt'],D['wtop'],.05),(D['wb'],D['cowl'],.06)]),.05); f=lambda g_:g_; b.cut(fr(ws)-.018,TRIM,[PAINT]); b.cut(fr(ws)+.012,GLASS,[TRIM,PAINT])
    for a0,a1,l,on in((32,67,TRIM,[GLASS]),(36.5,61.5,PAINT,[TRIM,GLASS])): b.cut((np.abs(np.degrees(np.arctan2(b.N[:,1],b.N[:,0]))-(a0+a1)/2)-(a1-a0)/2)/57.3,l,on)   # the posts beside the windscreen, in the colour of the body with a black edge along the panes
    r=D['rear']
    if r['kind']=='z': q=soft(sym([(r['wt'],r['t'],.05),(r['wb'],r['b'],.06)]),.05); b.cut(fr(q,-1)-.012,TRIM,[PAINT]); b.cut(fr(q,-1)+.014,GLASS,[TRIM])
    else: q=soft(sym([(r['wt'],r['t'],.05),(r['wb'],r['b'],.06)]),.05); ge=lambda:pf(q,b.V[:,1],b.V[:,0],(b.N[:,2]>.3)&(b.V[:,2]>p['belt']+.02)); b.cut(ge()-.012,TRIM,[PAINT]); b.cut(ge()+.014,GLASS,[TRIM])
    # doors, bonnet, boot
    def gap(fn,w=.0024,only=(PAINT,PLAST)):
        keep=b.L.copy(); g=fn(); b.cut(g-w,100,list(only)); g=fn(); b.cut(g+w,101,[100]); 
    def lines(fn,w=.0024):
        for lab in (PAINT,PLAST):
            g=fn(); T=200+lab; b.cut(g-w,T,[lab]); g=fn(); b.cut(g+w,300+lab,[T]); b.L[b.L==T]=GAP; b.L[b.L==300+lab]=lab
    for q in p['doors']: lines(lambda q=q:side(soft(q),.3,.42))   # on the sides only: on the roof the line would spread into a stain
    hood=soft(D['hood'],.05); lines(lambda:pf(hood,b.V[:,1],b.V[:,0],(b.N[:,2]>.2)&(b.V[:,0]>.8)&(b.V[:,2]>.55)),.0028)
    gate=soft(D['gate'],.05); lines((lambda:pf(gate,b.V[:,1],b.V[:,2],(b.N[:,0]<-.12)&(b.V[:,0]<-1.2))) if kind!='sedan' else (lambda:pf(gate,b.V[:,1],b.V[:,0],(b.N[:,2]>.2)&(b.V[:,0]<-1.3))),.0028)
    fx,fz=D['flap']; th=np.linspace(0,2*np.pi,40,endpoint=False); fl=np.c_[fx+.075*np.cos(th)*np.abs(np.cos(th))**-.3*.9,fz+.075*np.sin(th)*np.abs(np.sin(th)+1e-3)**-.3*.9]; lines(lambda:side(fl,.5),.0018)
    # lamps
    parts=[]
    b.cut(ang(D['head'])-.004,TRIM,[PAINT,PLAST,GAP]); b.cut(ang(D['head']),LAMP,[TRIM]); lens=b.region(LAMP); parts.append((*lens,LENS)); b.inset(LAMP,.050,LAMPW); 
    b.cut(ang([(*q,.003) for q in D['drl']]),LED,[LAMP]); 
    b.cut(ang(D['tail'],-1)-.004,TRIM,[PAINT,GAP,PLAST]); b.cut(ang(D['tail'],-1),TAILIN,[TRIM]); parts.append((*b.region(TAILIN),RLENS)); b.inset(TAILIN,.030,TAILIN)
    tl=np.array([q[:2] for q in D['tail']]); mid=tl.mean(0); inn=mid+(tl-mid)*[.90,.42]; b.cut(ang([(*q,.008) for q in inn],-1),RLED,[TAILIN]); inn2=mid+(tl-mid)*[.80,.16]; b.cut(ang([(*q,.006) for q in inn2],-1),TAILIN,[RLED])
    # grilles with slats left standing proud
    G_=soft(D['grille'],.03); b.cut(fr(G_)-.012,CHROME if kind!='hatch' else TRIM,[PAINT,PLAST]); b.cut(fr(G_),GRIL,[CHROME,TRIM]); L_=soft(D['low'],.03); b.cut(fr(L_)-.006,TRIM,[PAINT,PLAST]); b.cut(fr(L_),GRIL,[TRIM])
    for zc in np.arange(.22,.82,.034):
        g=np.where((b.V[:,0]>.3)&(b.N[:,0]>.12),np.maximum(np.abs(b.V[:,2]-zc)-.0065,0)+np.where(np.abs(b.V[:,2]-zc)<.0065,np.abs(b.V[:,2]-zc)-.0065,0),1.); b.cut(np.where((b.V[:,0]>.3)&(b.N[:,0]>.12),b.V[:,2]-zc-.0065,1.),400,[GRIL]); b.cut(np.where((b.V[:,0]>.3)&(b.N[:,0]>.12),b.V[:,2]-zc+.0065,1.),GRIL,[400]); b.L[b.L==400]=TRIM
    b.inset(GRIL,.045,GRIL); b.cut(ang(D['fog'])-.005,PLAST,[PAINT]); b.cut(ang(D['fog']),GRIL,[PLAST]); 
    return b,parts,D
