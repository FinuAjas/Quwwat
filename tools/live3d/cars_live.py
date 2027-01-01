"""The mockup's three car bodies with wheels of our own, as plain arrays for the live scene (label per triangle). -> raw/cars_src.npz
With them half of each in a plain version for the simpler levels of detail (`far`). `near`: finer ones for close views, with lamps one looks into, seats, dashboard and lining behind the windows -> raw/cars_near_src.npz"""
from live_paths import *
import sys,numpy as np,time
import cars as K; D=LIVE; ALLOY=20; LINING=21; BOLT=22; BEAM=23; UNDER=99
def tube(P,r,n=8):
    P=np.array(P,float); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; r=np.broadcast_to(r,len(P)); a=np.cross(T,[0,0,1.]); q=np.linalg.norm(a,axis=1)[:,None]; a=np.where(q<1e-3,[1.,0,0],a/np.maximum(q,1e-9)); b=np.cross(T,a); th=np.arange(n)*2*np.pi/n; V=(P[:,None]+(np.cos(th)[None,:,None]*a[:,None]+np.sin(th)[None,:,None]*b[:,None])*r[:,None,None]).reshape(-1,3); F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(P)-1) for j in range(n)]
    F=[t for f in F for t in((f[0],f[1],f[2]),(f[0],f[2],f[3]))]; m=len(V); V=np.r_[V,P[:1],P[-1:]]; F+=[(m,(j+1)%n,j) for j in range(n)]+[(m+1,(len(P)-1)*n+j,(len(P)-1)*n+(j+1)%n) for j in range(n)]; return V,np.array(F)
ss=K.ss
def superell(c,s,e=(.7,.7),n=(10,14)):
    u=np.linspace(-np.pi/2,np.pi/2,n[0]);v=np.linspace(-np.pi,np.pi,n[1],endpoint=False); f=lambda w,m:np.sign(w)*np.abs(w)**m; U,W=np.meshgrid(u,v,indexing='ij'); V=np.stack([s[0]*f(np.cos(U),e[0])*f(np.cos(W),e[1]),s[1]*f(np.cos(U),e[0])*f(np.sin(W),e[1]),s[2]*f(np.sin(U),e[0])],-1).reshape(-1,3)+c; a,b=n; F=[(i*b+j,i*b+(j+1)%b,(i+1)*b+(j+1)%b,(i+1)*b+j) for i in range(a-1) for j in range(b)]; return V,np.array([t for q in F for t in((q[0],q[1],q[2]),(q[0],q[2],q[3]))])
def fnorm(V,F): return np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
class Acc:
    def __init__(s): s.V=[];s.F=[];s.N=[];s.L=[];s.n=0
    def add(s,V,F,lab,N=None,mirror=False,flat=False):
        V=np.asarray(V,float);F=np.asarray(F); lab=np.broadcast_to(lab,len(F))
        if flat: V=V[F].reshape(-1,3); F=np.arange(len(V)).reshape(-1,3); N=np.repeat(fnorm(V,F),3,0)
        elif N is None: fn=fnorm(V,F); N=np.zeros_like(V); [np.add.at(N,F[:,i],fn) for i in range(3)]
        N=N/(np.linalg.norm(N,axis=1)[:,None]+1e-12)
        for q in([1,1,1],[1,-1,1])[:2 if mirror else 1]: q=np.array(q); s.V.append(V*q);s.F.append((F if q[1]>0 else F[:,::-1])+s.n);s.N.append(N*q);s.L.append(lab);s.n+=len(V)
def revolve(prof,n):   # prof: (radius, y) from the inner to the outer side, discs that face outwards from the rim to the middle; the axle is the y axis
    p=np.array(prof,float); a=np.arange(n)*2*np.pi/n; m=len(p); V=np.stack([np.outer(np.cos(a),p[:,0]),np.tile(p[:,1],(n,1)),np.outer(np.sin(a),p[:,0])],-1).reshape(-1,3); F=[]
    for i in range(n):
        for j in range(m-1): q=(i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+j+1,i*m+j+1); F+=[(q[0],q[2],q[1]),(q[0],q[3],q[2])]
    return V,np.array(F)
def wheel(R,kind,hw=.112):
    """outer side towards +y; centre at the origin"""
    out=[]; r=.685*R; V,F=revolve([(r,-hw),(.80*R,-hw),(.94*R,-hw*.94),(R,-hw*.72),(R,hw*.72),(.94*R,hw*.94),(.80*R,hw),(r,hw*.93)],40); out.append((V,F,K.RUB,False))
    V,F=revolve([(r*.90,-hw*.6),(r*.94,hw*.55),(r*.985,hw*.80),(r*1.005,hw*.93)],40); out.append((V,F,ALLOY,False)); V,F=revolve([(r*.95,-hw*.1),(1e-3,-hw*.1)],24); out.append((V,F,K.GAP,False)); V,F=revolve([(r*.60,hw*-.05),(r*.59,hw*.02),(.03,hw*.02)],24); out.append((V,F,ALLOY,False))   # dark inside, brake disc
    spokes={'sedan':(10,.030,.040),'hatch':(7,.045,.050),'suv':(5,.062,.085)}[kind]; n,w0,w1=spokes
    for i in range(n):
        for d in((0,) if kind!='suv' else(-.16,.16)):
            a=2*np.pi*i/n+d; c,s=np.cos(a),np.sin(a); q=[]
            for rr,w,y0,y1 in((.12*r,w0,hw*.30,hw*.62),(.55*r,(w0+w1)/2*.85,hw*.42,hw*.70),(.97*r,w1*.9,hw*.45,hw*.80)):
                for t,y in((-w/2,y0),(w/2,y0),(w/2*.72,y1),(-w/2*.72,y1)): q.append((c*rr-s*t,y,s*rr+c*t))
            q=np.array(q); f=[]
            for k in(0,4):
                for j in range(4): a_,b_,c_,d_=k+j,k+(j+1)%4,k+4+(j+1)%4,k+4+j; f+=[(a_,b_,c_),(a_,c_,d_)]
            f=np.array(f); m=fnorm(q,f); o=q[f].mean(1)-q.mean(0); f=np.where((np.einsum('ij,ij->i',m,o)<0)[:,None],f[:,::-1],f); out.append((q,f,ALLOY,True))
    V,F=revolve([(.20*r,hw*.25),(.20*r,hw*.60),(.16*r,hw*.72),(1e-3,hw*.74)],16); out.append((V,F,ALLOY,False)); return out
def finewheel(R,kind,hw=.112):
    """for close views: rounder, a face that curves inwards, edges that catch the light, a hub with its five bolts; centre at the origin, outer side towards +y"""
    out=[]; r=.685*R; V,F=revolve([(r,-hw*.9),(.80*R,-hw*1.01),(.92*R,-hw*.97),(.965*R,-hw*.88),(.99*R,-hw*.77),(R,-hw*.64),(R,hw*.64),(.99*R,hw*.77),(.965*R,hw*.88),(.92*R,hw*.97),(.86*R,hw*1.02),(.80*R,hw*1.03),(.74*R,hw),(.71*R,hw*.90),(r,hw*.86)],64); out.append((V,F,K.RUB,False))
    V,F=revolve([(r*.90,-hw*.6),(r*.915,hw*.45),(r*.945,hw*.74),(r*.965,hw*.87),(r*.985,hw*.90),(r*1.006,hw*.87)],64); out.append((V,F,ALLOY,False))                                         # barrel and lip
    V,F=revolve([(r*.95,-hw*.15),(1e-3,-hw*.15)],32); out.append((V,F,K.GAP,False)); V,F=revolve([(r*.67,hw*-.04),(r*.66,hw*.06),(.03,hw*.06)],40); out.append((V,F,ALLOY,False))            # dark inside, brake disc
    n,w0,w1=dict(sedan=(10,.026,.036),hatch=(7,.040,.048),suv=(5,.040,.052))[kind]; face=lambda q:hw*(.50+.30*q**1.6)                                                                          # how far out the face of the wheel lies, q = share of the radius
    for i in range(n):
        for d in((0,) if kind!='suv' else(-1,1)):
            a=2*np.pi*i/n; c,s=np.cos(a),np.sin(a); rings=[]
            for q in(.24,.38,.54,.70,.84,.93,.975):
                w=w0+(w1-w0)*q+.014*ss(.80,1,q)+.016*ss(.36,.22,q); o=d*(.020+.050*q)*(R/.35) ; y=face(q); e=.0045
                rings.append([(q*r*c-t*s,yy,q*r*s+t*c) for t,yy in((o-w/2,y-.034),(o-w/2,y-e),(o-w/2+e*1.3,y),(o+w/2-e*1.3,y),(o+w/2,y-e),(o+w/2,y-.034))])
            q=np.array(rings).reshape(-1,3); m=6; f=[]
            for k in range(len(rings)-1):
                for j in range(m-1): u=(k*m+j,k*m+j+1,(k+1)*m+j+1,(k+1)*m+j); f+=[(u[0],u[1],u[2]),(u[0],u[2],u[3])]
            f=np.array(f); g=fnorm(q,f); o=q[f].mean(1)-np.array([0,-1,0])-np.einsum('ij,j->i',q[f].mean(1),[c,0,s])[:,None]*np.array([c,0,s]); f=np.where((np.einsum('ij,ij->i',g,o)<0)[:,None],f[:,::-1],f); out.append((q,f,ALLOY,True))
    h=face(.24); V,F=revolve([(.080,h-.040),(.078,h-.010),(.070,h-.002),(.031,h-.004),(.029,h+.001),(.024,h+.005),(1e-3,h+.005)],30); out.append((V,F,ALLOY,False))
    for i in range(5):
        a=2*np.pi*(i+.5)/5; V,F=revolve([(.0095,0),(1e-3,0)],8); out.append((V+[.051*np.cos(a),h-.0015,.051*np.sin(a)],F,BOLT,False))
    return out
def lowwheel(R,hw=.112):
    r=.69*R; V,F=revolve([(r,hw*.80),(.9*R,hw),(R,hw*.7),(R,-hw)],12); out=[(V,F[:,::-1],K.RUB,False)]; V,F=revolve([(1e-3,hw*.62),(r*1.01,hw*.78)],12); return out+[(V,F[:,::-1],ALLOY,False)]
def farwheel(R,kind,n,hw=.112):
    """for cars seen from far away: tyre, rim, and spokes as flat blades before the dark; `n` = corners of the circle"""
    r=.685*R; out=[]; V,F=revolve([(r,hw*.86),(.93*R,hw),(R,hw*.66),(R,-hw)][:: -1],n); out.append((V,F,K.RUB,False)); V,F=revolve([(r*.90,hw*.50),(r*1.01,hw*.84)],n); out.append((V,F[:,::-1],ALLOY,False))
    V,F=revolve([(r*.92,hw*.1),(1e-3,hw*.1)],n); out.append((V,F,K.GAP,False)); m,w0,w1=dict(sedan=(10,.030,.040),hatch=(7,.045,.050),suv=(10,.060,.050))[kind]; m,w0,w1=(m,w0,w1) if n>14 else (5,.055,.085); q=[];f=[]
    for i in range(m):
        a=2*np.pi*(i+(.18 if i%2 else -.18)*(kind=='suv' and n>14))/m; c,s=np.cos(a),np.sin(a); k=len(q); q+=[(c*x-s*t,y,s*x+c*t) for x,t,y in((.0,-w0/2,hw*.66),(.0,w0/2,hw*.66),(.97*r,w1/2,hw*.78),(.97*r,-w1/2,hw*.78))]; f+=[(k,k+1,k+2),(k,k+2,k+3)]
    q,f=np.array(q),np.array(f); g=fnorm(q,f); out.append((q,np.where((g[:,1]<0)[:,None],f[:,::-1],f),ALLOY,True)); return out
def surf(b,x,z): q=b.V[:,1]>.35; V=b.V[q]; i=np.argmin((V[:,0]-x)**2+(V[:,2]-z)**2); return V[i,1]
def surf_x(b,y,z,s): q=b.V[:,0]*s>.8; V=b.V[q]; i=np.argmin((V[:,1]-y)**2+(V[:,2]-z)**2); return V[i,0]
def foot(b,x0,y0,top,n=(7,12)):
    """what carries the side mirror: from inside the door, which leans far inwards at this height, to the housing"""
    y=surf(b,x0+.015,top)-.04; h=(y0-.01-y)/2; V,F=superell((x0+.015,y+h,top+.018),(.036,h,.017),(.5,.45),n); V[:,2]+=(V[:,1]-y-h)/h*.014; return V,F
def lean(G,at,deg):
    """tips a part backwards around a point"""
    V,F=G; a=np.radians(deg); q=V-at; return np.stack([q[:,0]*np.cos(a)-q[:,2]*np.sin(a),q[:,1],q[:,0]*np.sin(a)+q[:,2]*np.cos(a)],-1)+at,F
def onglass(b,y,z):
    """the point of the windscreen at this height and distance from the middle, and its normal"""
    i=np.unique(b.F[b.L==K.GLASS]); i=i[(b.V[i,0]>.1)&(b.N[i,0]>.12)]; d=(b.V[i,1]-abs(y))**2+(b.V[i,2]-z)**2; k=np.argsort(d)[:6]; w=1/(d[k]+1e-6); w/=w.sum(); P=(b.V[i[k]]*w[:,None]).sum(0); N=(b.N[i[k]]*w[:,None]).sum(0); m=np.array([1,np.sign(y) or 1,1]); return P*m,N/np.linalg.norm(N)*m
LAMPS=dict(sedan=[(33,.694,.027),(44,.737,.027)],suv=[(33,.822,.031),(44.5,.868,.031)],hatch=[(33,.727,.027),(45,.780,.027)]) # lenses in a headlamp: degrees around the nose, height, radius
def inside(b,p,D,kind,A):
    """what one sees through the lamps and windows"""
    top=p['belt']; dl=p['dlo'][0][0]; w=p['beltw']; xc=max(q[0] for q in p['lower'])-1.05; i=np.unique(b.F[np.isin(b.L,(K.LAMP,K.LED))]); v=b.V[i]
    for deg,z,r in LAMPS[kind]:
        k=np.argmin(((np.degrees(np.arctan2(v[:,1],v[:,0]-xc))-deg)/57.3)**2+(v[:,2]-z)**2); a=np.radians(deg*.30); ax=np.array([np.cos(a),np.sin(a),0]); sd=np.array([-np.sin(a),np.cos(a),0])
        for prof,l in(([(r*1.20,-.03),(r*1.22,.014),(r*1.12,.020),(r*1.0,.012),(r*.98,.0)],K.CHROME),([(r*.99,.004),(r*.86,.013),(r*.62,.021),(r*.33,.026),(1e-3,.0275)],BEAM)):
            V,F=revolve(prof[::-1],20); A.add(v[k]+V[:,1:2]*ax+V[:,:1]*sd+V[:,2:]*[0,0,1.],F,l,None,True)
    def seat(x,y,hw,heads):
        A.add(*superell((x+.24,y,top-.42),(.27,min(hw,.51),.085),(.45,.35),(8,14)),K.SEAT); A.add(*lean(superell((x,y,top-.13),(.075,hw,.33),(.40,.45),(9,14)),(x,y,top-.42),19),K.SEAT)
        for q in heads: A.add(*lean(superell((x-.005,y+q,top+.255),(.046,.125,.080),(.5,.55),(8,12)),(x,y,top-.42),17),K.SEAT)
    xs=p['doors'][0][4][0]-.02; rear=dict(sedan=-.97,suv=-.97,hatch=-.93)[kind]
    for y in(.37,-.37): seat(xs,y,.245,(0,))
    seat(rear,0,.57,(.34,-.34)); a0,a1=p['ax'][0]-p['R']-.07,p['ax'][1]+p['R']+.07; A.add(*superell(((a0+a1)/2,0,p['sill']+.05),((a0-a1)/2,w-.03,.10),(.3,.15)),K.DASH); A.add(*superell((-.30,0,p['sill']+.05),(1.42,.49,.10),(.3,.15)),K.DASH)   # the floor, narrow between the wheels
    x0,x1=dict(sedan=(-1.0,-1.66),suv=(-1.03,-2.0),hatch=(-.99,-1.72))[kind]; A.add(*superell(((x0+x1)/2,0,top-.075),((x0-x1)/2,w-.15,.03),(.2,.25)),K.DASH)                                                                                                              # shelf behind the seats
    A.add(*superell((dl-.34,0,top-.17),(.30,w-.07,.15),(.45,.30),(12,20)),K.DASH); A.add(*superell((.10,0,top-.38),(.42,.11,.12),(.3,.3)),K.DASH)
    t=np.linspace(0,2*np.pi,29); c=np.array([dl-.70,-.37,top-.015]); u=np.array([np.sin(np.radians(25)),0,np.cos(np.radians(25))]); A.add(*tube([c+.178*(np.cos(q)*np.array([0,1.,0])+np.sin(q)*u) for q in t],.0135,7),K.DASH); A.add(*lean(superell(c-[-.02,0,0],(.022,.060,.055),(.6,.6),(8,12)),c,-25),K.DASH)   # the wheel sits on the right-hand side
    for q in((-1,0,.1),(1,0,.1),(0,0,-1)): A.add(*tube([c+[.012,0,0],c+.17*(q[1]*0+q[0]*np.array([0,1.,0])+q[2]*u)],.014,6),K.DASH)
    P,N=onglass(b,.001,D['wtop']-.075); A.add(*superell(P*[1,0,1]-[.075,0,0],(.012,.115,.032),(.5,.5),(8,12)),K.TRIM)
    for y0,y1 in((-.50,.10),(.06,.60)):                                                                                                                                                   # wipers
        q=[onglass(b,y0+(y1-y0)*s,D['cowl']+.018+.055*s) for s in np.linspace(0,1,9)]; A.add(*tube([P+N*.013 for P,N in q],.0062,6),K.TRIM); A.add(*tube([P+N*(.016+.014*np.sin(np.pi*min(1,s*1.6))) for (P,N),s in zip(q[:6],np.linspace(0,.62,6))],.0068,6),K.TRIM)
    f=b.F; c=b.V[f].mean(1); q=np.isin(b.L,(K.PAINT,K.TRIM,K.GAP,K.PLAST))&(c[:,2]>top-.32)&(c[:,0]<dl+.02); A.add(b.V-b.N*.022,f[q][:,::-1],np.where(c[q,2]>top-.02,LINING,K.DASH),-b.N,True)
def make(kind,h,near=False):
    b,parts,DD=K.build(kind,h); p=b.p; A=Acc(); lim=.86 if near else .6; b.cut(np.maximum(b.N[:,2]+lim,(b.V[:,2]-.5)*4),UNDER) # the floor goes; along an even line, so that the lower edge of the body stays clean
    A.add(b.V,b.F,b.L,b.N,True)
    for v,f,n,l in parts[:0 if near else None]: A.add(v+n*.0008,f,l,n,True) # close up the lamps stand open and the paint of light on their insides stands for the glass
    for ax in p['ax']:
        for V,F,l,flat in(finewheel if near else wheel)(p['R'],kind): A.add(V+[ax,p['W']-.125,p['R']],F,l,None,True,flat)
        for V,F,l,flat in lowwheel(p['R']): A.add(V+[ax,p['W']-.125,p['R']],F,l+100,None,True,flat)
    top=p['belt']; dl=p['dlo'][0][0]
    if near: inside(b,p,DD,kind,A)
    z=top+.075; x0=dl-.24; y0=p['W']+.035; V,F=superell((0,0,0),(.075,.115,.078),(.55,.62),(14,20)); V[:,0]=np.where(V[:,0]<-.025,-.025-(-.025-V[:,0])*.12,V[:,0]); V[:,1]*=1-.25*(V[:,0]>0)*V[:,0]/.075; up=V[F].mean(1)[:,2]>-.028; back=V[F].mean(1)[:,0]<-.024; A.add(V+[x0,y0+.055,z],F,np.where(back,K.MIRR,np.where(up,K.PAINT,K.TRIM)),None,True); A.add(*foot(b,x0,y0,top),K.TRIM,None,True)
    for q,xh in zip(p['doors'],(.07,-.93 if kind!='sedan' else -.98)): zh=top-.135; A.add(*superell((xh,surf(b,xh,zh)+.022,zh),(.105,.011,.013),(.6,.6),(8,12)),K.PAINT if kind!='suv' else K.CHROME,None,True)
    for s,zp in((1,DD['plate'][0]),(-1,DD['plate'][1])): xs=surf_x(b,0,zp,s); A.add(*superell((xs+s*.012,0,zp),(.008,.25,.056),(.15,.15),(6,16)),K.PLATE)
    if kind=='suv':
        zt=lambda x,y: b.V[(np.abs(b.V[:,0]-x)<.03)&(np.abs(b.V[:,1]-abs(y))<.03)&(b.N[:,2]>.2),2].max(); A.add(*tube([(x,.605-.02*abs(x+.5),zt(x,.58)+(.028 if -1.55<x<.12 else -.01)) for x in np.r_[.20,.12,np.linspace(.05,-1.5,8),-1.56,-1.64]],.013,6),K.CHROME,None,True)
    return np.concatenate(A.V),np.concatenate(A.F),np.concatenate(A.N),np.concatenate(A.L),p
def far(kind,h):
    """half a car (the other half is its mirror image) for the two simpler levels of detail: the body, and per level what stands apart from it"""
    b,_,D_=K.build(kind,h,True); p=b.p; b.cut(np.maximum(b.N[:,2]+.6,(b.V[:,2]-.5)*4),UNDER); out=dict(body=(b.V,b.F,b.N,b.L)); top=p['belt']; x0=p['dlo'][0][0]-.24; y0=p['W']+.035; zt=lambda x,y: b.V[(np.abs(b.V[:,0]-x)<.03)&(np.abs(b.V[:,1]-y)<.03)&(b.N[:,2]>.2),2].max()
    for l,(n,m) in enumerate((((6,8),20),((4,6),12)),1):
        A=Acc(); V,F=superell((0,0,0),(.050,.105,.075),(.55,.62),n); A.add(V+[x0+.015,y0+.055,top+.075],F,np.where(V[F].mean(1)[:,2]>-.028,K.PAINT,K.TRIM))
        for ax in p['ax']:
            for V,F,lab,flat in farwheel(p['R'],kind,m): A.add(V+[ax,p['W']-.125,p['R']],F,lab,None,False,flat)
        if l==1: A.add(*foot(b,x0,y0,top,(4,6)),K.TRIM)
        if l==1 and kind=='suv': A.add(*tube([(x,.605-.02*abs(x+.5),zt(x,.58)+(.030 if -1.55<x<.12 else -.01)) for x in(.20,.10,-.35,-.9,-1.5,-1.64)],.014,3),K.CHROME)
        out[f'l{l}']=tuple(np.concatenate(q) for q in(A.V,A.F,A.N,A.L))
    return out
if __name__=='__main__':
    h=float(sys.argv[1]) if len(sys.argv)>1 else .016; near='near' in sys.argv; out={}
    for k in('sedan','suv','hatch'):
        t=time.time(); V,F,N,L,p=make(k,h,near); out.update({k+'|V':V.astype('f4'),k+'|F':F.astype('i4'),k+'|N':N.astype('f4'),k+'|L':L.astype('i4')}); print(k,'tris',len(F),'size',(V.max(0)-V.min(0)).round(2),'low',V[:,2].min().round(3),'labels',np.bincount(L[L<100],minlength=22).tolist(),round(time.time()-t,1),'s',flush=True)
        if not near: out.update({f'{k}|{part}|{c}':q.astype('i4' if c in 'FL' else 'f4') for part,g in far(k,h).items() for c,q in zip('VFNL',g)})
    np.savez(D+('raw/cars_near_src.npz' if near else 'raw/cars_src.npz'),**out)
