"""The mockup's three car bodies with wheels of our own, as plain arrays for the live scene (label per triangle). -> raw/cars_src.npz"""
from live_paths import *
import sys,numpy as np,time
import cars as K; D=LIVE; ALLOY=20
def tube(P,r,n=8):
    P=np.array(P,float); T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; r=np.broadcast_to(r,len(P)); a=np.cross(T,[0,0,1.]); q=np.linalg.norm(a,axis=1)[:,None]; a=np.where(q<1e-3,[1.,0,0],a/np.maximum(q,1e-9)); b=np.cross(T,a); th=np.arange(n)*2*np.pi/n; V=(P[:,None]+(np.cos(th)[None,:,None]*a[:,None]+np.sin(th)[None,:,None]*b[:,None])*r[:,None,None]).reshape(-1,3); F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(P)-1) for j in range(n)]
    F=[t for f in F for t in((f[0],f[1],f[2]),(f[0],f[2],f[3]))]; m=len(V); V=np.r_[V,P[:1],P[-1:]]; F+=[(m,(j+1)%n,j) for j in range(n)]+[(m+1,(len(P)-1)*n+j,(len(P)-1)*n+(j+1)%n) for j in range(n)]; return V,np.array(F)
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
def revolve(prof,n):   # prof: (radius, y) from the inner to the outer side; the axle is the y axis
    p=np.array(prof,float); a=np.arange(n)*2*np.pi/n; m=len(p); V=np.stack([np.outer(np.cos(a),p[:,0]),np.tile(p[:,1],(n,1)),np.outer(np.sin(a),p[:,0])],-1).reshape(-1,3); F=[]
    for i in range(n):
        for j in range(m-1): q=(i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+j+1,i*m+j+1); F+=[(q[0],q[2],q[1]),(q[0],q[3],q[2])]
    return V,np.array(F)
def wheel(R,kind,hw=.112):
    """outer side towards +y; centre at the origin"""
    out=[]; r=.685*R; V,F=revolve([(r,-hw),(.80*R,-hw),(.94*R,-hw*.94),(R,-hw*.72),(R,hw*.72),(.94*R,hw*.94),(.80*R,hw),(r,hw*.93)],40); out.append((V,F,K.RUB,False))
    V,F=revolve([(r*.90,-hw*.6),(r*.94,hw*.55),(r*.985,hw*.80),(r*1.005,hw*.93)],40); out.append((V,F,ALLOY,False)); V,F=revolve([(1e-3,-hw*.1),(r*.95,-hw*.1)],24); out.append((V,F,K.GAP,False)); V,F=revolve([(.03,hw*.02),(r*.55,hw*.02)],24); out.append((V,F,K.CHROME,False))   # dark inside, brake disc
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
    V,F=revolve([(1e-3,hw*.74),(.13*r,hw*.72),(.17*r,hw*.60),(.17*r,hw*.25)],16); out.append((V,F,ALLOY,False)); return out
def lowwheel(R,hw=.112):
    r=.69*R; V,F=revolve([(r,hw*.80),(.9*R,hw),(R,hw*.7),(R,-hw)],12); out=[(V,F[:,::-1],K.RUB,False)]; V,F=revolve([(1e-3,hw*.62),(r*1.01,hw*.78)],12); return out+[(V,F[:,::-1],ALLOY,False)]
def surf(b,x,z): q=b.V[:,1]>.35; V=b.V[q]; i=np.argmin((V[:,0]-x)**2+(V[:,2]-z)**2); return V[i,1]
def surf_x(b,y,z,s): q=b.V[:,0]*s>.8; V=b.V[q]; i=np.argmin((V[:,1]-y)**2+(V[:,2]-z)**2); return V[i,0]
def make(kind,h):
    b,parts,DD=K.build(kind,h); p=b.p; A=Acc(); A.add(b.V,b.F,b.L,b.N,True)
    for v,f,n,l in parts: A.add(v+n*.0008,f,l,n,True)
    for ax in p['ax']:
        for V,F,l,flat in wheel(p['R'],kind): A.add(V+[ax,p['W']-.125,p['R']],F,l,None,True,flat)
        for V,F,l,flat in lowwheel(p['R']): A.add(V+[ax,p['W']-.125,p['R']],F,l+100,None,True,flat)
    top=p['belt']; dl=p['dlo'][0][0]; A.add(*superell((dl-.36,0,top-.17),(.27,p['beltw']-.09,.15),(.4,.4)),K.DASH); A.add(*superell((-.25,0,p['sill']+.02),(1.45,p['beltw']-.03,.16),(.3,.3)),K.DASH)
    z=top+.075; x0=dl-.24; y0=p['W']+.035; V,F=superell((0,0,0),(.075,.115,.078),(.55,.62),(14,20)); V[:,0]=np.where(V[:,0]<-.025,-.025-(-.025-V[:,0])*.12,V[:,0]); V[:,1]*=1-.25*(V[:,0]>0)*V[:,0]/.075; up=V[F].mean(1)[:,2]>-.028; back=V[F].mean(1)[:,0]<-.024; A.add(V+[x0,y0+.055,z],F,np.where(back,K.MIRR,np.where(up,K.PAINT,K.TRIM)),None,True); A.add(*tube([(x0+.02,p['beltw']+.0,top+.02),(x0+.01,y0-.02,z-.045)],.020,6),K.TRIM,None,True)
    for q,xh in zip(p['doors'],(.07,-.93 if kind!='sedan' else -.98)): zh=top-.135; A.add(*superell((xh,surf(b,xh,zh)+.022,zh),(.105,.011,.013),(.6,.6),(8,12)),K.PAINT if kind!='suv' else K.CHROME,None,True)
    for s,zp in((1,DD['plate'][0]),(-1,DD['plate'][1])): xs=surf_x(b,0,zp,s); A.add(*superell((xs+s*.012,0,zp),(.008,.25,.056),(.15,.15),(6,16)),K.PLATE)
    if kind=='suv':
        zt=lambda x,y: b.V[(np.abs(b.V[:,0]-x)<.03)&(np.abs(b.V[:,1]-abs(y))<.03)&(b.N[:,2]>.2),2].max(); A.add(*tube([(x,.605-.02*abs(x+.5),zt(x,.58)+(.028 if -1.55<x<.12 else -.01)) for x in np.r_[.20,.12,np.linspace(.05,-1.5,8),-1.56,-1.64]],.013,6),K.CHROME,None,True)
    return np.concatenate(A.V),np.concatenate(A.F),np.concatenate(A.N),np.concatenate(A.L),p
if __name__=='__main__':
    h=float(sys.argv[1]) if len(sys.argv)>1 else .016; out={}
    for k in('sedan','suv','hatch'):
        t=time.time(); V,F,N,L,p=make(k,h); out.update({k+'|V':V.astype('f4'),k+'|F':F.astype('i4'),k+'|N':N.astype('f4'),k+'|L':L.astype('i4')}); print(k,'tris',len(F),'size',(V.max(0)-V.min(0)).round(2),'low',V[:,2].min().round(3),'labels',np.bincount(L[L<100],minlength=21).tolist(),round(time.time()-t,1),'s',flush=True)
    np.savez(D+'raw/cars_src.npz',**out)
