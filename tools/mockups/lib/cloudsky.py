"""Physically based sky + ray-marched volumetric clouds. Radiance for any ray direction (z up). numba, 4 threads."""
import numpy as np, math, numba as nb
from numba import njit, prange
Rg=6360e3; Rt=6440e3; BR=np.array([5.802e-6,13.558e-6,33.1e-6]); OZ=np.array([.65e-6,1.881e-6,.085e-6]); FM=dict(fastmath=True,cache=True)
@njit(**FM)
def med(h,mie):
    r=math.exp(-h/8000.); m=math.exp(-h/1200.)*mie; o=max(0.,1-abs(h-25000.)/15000.); s=np.empty(3); e=np.empty(3)
    for i in range(3): s[i]=BR[i]*r; e[i]=BR[i]*r+4.44e-6*m+OZ[i]*o
    return s,3.996e-6*m,e
@njit(**FM)
def ray_top(r,mu,R): d=r*r*(mu*mu-1)+R*R; return -r*mu+math.sqrt(d) if d>0 else 0.
@njit(**FM)
def trans(h,mu,mie,n=40):
    r=Rg+h; 
    if mu<0 and r*r*(mu*mu-1)+Rg*Rg>0 : return np.zeros(3)
    L=ray_top(r,mu,Rt); od=np.zeros(3); dt=L/n
    for i in range(n):
        t=(i+.5)*dt; hh=math.sqrt(r*r+t*t+2*r*mu*t)-Rg; _,_,e=med(max(hh,0.),mie)
        for k in range(3): od[k]+=e[k]*dt
    return np.exp(-od)
@njit(parallel=True,**FM)
def trans_lut(mie,NH=48,NM=256):
    o=np.zeros((NH,NM,3))
    for i in prange(NH):
        for j in range(NM): o[i,j]=trans((i/(NH-1))**2*79e3,-.2+1.2*(j/(NM-1))**1.0,mie)
    return o
@njit(**FM)
def T(lut,h,mu):
    a=math.sqrt(max(h,0)/79e3)*(lut.shape[0]-1); b=(mu+.2)/1.2*(lut.shape[1]-1); i=min(max(int(a),0),lut.shape[0]-2); j=min(max(int(b),0),lut.shape[1]-2); u=min(max(a-i,0),1); v=min(max(b-j,0),1)
    return (lut[i,j]*(1-v)+lut[i,j+1]*v)*(1-u)+(lut[i+1,j]*(1-v)+lut[i+1,j+1]*v)*u
@njit(parallel=True,**FM)
def ms_lut(lut,mie,alb,N=24):
    o=np.zeros((N,N,3)); nd=64
    for a in prange(N):
        for b in range(N):
            h=(a/(N-1))**2*60e3+5; mus=-.2+1.2*b/(N-1); L2=np.zeros(3); F=np.zeros(3); sx=math.sqrt(max(0,1-mus*mus))
            for d in range(nd):
                z=1-2*(d+.5)/nd; ph=d*2.399963; s=math.sqrt(1-z*z); dx=s*math.cos(ph); r=Rg+h; disc=r*r*(z*z-1)+Rg*Rg; hit=z<0 and disc>0; Lm=(-r*z-math.sqrt(disc)) if hit else ray_top(r,z,Rt); n=20; dt=Lm/n; tr=np.ones(3)
                for i in range(n):
                    t=(i+.5)*dt; rr=math.sqrt(r*r+t*t+2*r*z*t); hh=rr-Rg; sr,sm,e=med(max(hh,0),mie); mm=(r*mus+t*(z*mus+dx*sx))/rr; Ts=T(lut,hh,mm)
                    for k in range(3):
                        st=math.exp(-e[k]*dt); sc=sr[k]+sm; f=(1-st)/max(e[k],1e-12); L2[k]+=tr[k]*Ts[k]*sc*f*.0795775/nd*4*math.pi*.0795775*4*math.pi/ (4*math.pi)*1.0; F[k]+=tr[k]*sc*f/nd; tr[k]*=st
                if hit:
                    Ts=T(lut,0.,mus)
                    for k in range(3): L2[k]+=tr[k]*Ts[k]*max(mus,0)*alb/math.pi/nd
            for k in range(3): o[a,b,k]=L2[k]/(1-min(F[k],.97))
    return o
@njit(**FM)
def lut2(l,h,mu):
    N=l.shape[0]; a=math.sqrt(max(h,0)/60e3)*(N-1); b=(mu+.2)/1.2*(N-1); i=min(max(int(a),0),N-2); j=min(max(int(b),0),N-2); u=min(max(a-i,0),1); v=min(max(b-j,0),1)
    return (l[i,j]*(1-v)+l[i,j+1]*v)*(1-u)+(l[i+1,j]*(1-v)+l[i+1,j+1]*v)*u
@njit(**FM)
def hg(c,g): return .0795775*(1-g*g)/(1+g*g-2*g*c)**1.5
@njit(**FM)
def atmos(d,sun,lut,ms,mie,g,maxd,h0,n=36):
    """in-scatter and transmittance along d up to maxd (unit solar irradiance)"""
    r=Rg+h0; mu=d[2]; disc=r*r*(mu*mu-1)+Rg*Rg; L=ray_top(r,mu,Rt); 
    if mu<0 and disc>0: L=min(L,-r*mu-math.sqrt(disc))
    L=min(L,maxd); c=d[0]*sun[0]+d[1]*sun[1]+d[2]*sun[2]; pr=.0596831*(1+c*c); pm=hg(c,g)*.93+hg(c,-.3)*.07; o=np.zeros(3); tr=np.ones(3); t0=0.
    for i in range(n):
        t1=L*((i+1)/n)**2; dt=t1-t0; t=(t0+t1)*.5; t0=t1; rr=math.sqrt(r*r+t*t+2*r*mu*t); hh=max(rr-Rg,0.); sr,sm,e=med(hh,mie); ms_=(r*sun[2]+t*c)/rr; Ts=T(lut,hh,ms_); Ms=lut2(ms,hh,ms_)
        for k in range(3): st=math.exp(-e[k]*dt); f=(1-st)/max(e[k],1e-12); o[k]+=tr[k]*f*(Ts[k]*(sr[k]*pr+sm*pm)+Ms[k]*(sr[k]+sm)); tr[k]*=st
    return o,tr
# ------------------------------------------------------------ tileable noise volumes
@njit(**FM)
def h3(x,y,z,s):
    n=(x*374761393+y*668265263+z*2147483647%1000003+s*1274126177)&0x7fffffff; n=((n^(n>>13))*1274126177)&0x7fffffff; n=((n^(n>>15))*668265263)&0x7fffffff; return (n^(n>>16))/2147483647.
@njit(**FM)
def worley(x,y,z,f,s):
    x*=f;y*=f;z*=f; ix=int(math.floor(x));iy=int(math.floor(y));iz=int(math.floor(z)); m=9.
    for a in(-1,0,1):
        for b in(-1,0,1):
            for c in(-1,0,1):
                X=(ix+a)%f;Y=(iy+b)%f;Z=(iz+c)%f; dx=ix+a+h3(X,Y,Z,s)-x; dy=iy+b+h3(X,Y,Z,s+1)-y; dz=iz+c+h3(X,Y,Z,s+2)-z; m=min(m,dx*dx+dy*dy+dz*dz)
    return 1-min(math.sqrt(m),1.)
@njit(**FM)
def vnoise(x,y,z,f,s):
    x*=f;y*=f;z*=f; ix=int(math.floor(x));iy=int(math.floor(y));iz=int(math.floor(z)); u=x-ix;v=y-iy;w=z-iz; r=0.; U=u*u*u*(u*(u*6-15)+10);V=v*v*v*(v*(v*6-15)+10);W=w*w*w*(w*(w*6-15)+10)
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                X=(ix+a)%f;Y=(iy+b)%f;Z=(iz+c)%f; p=h3(X,Y,Z,s)*6.2831853; q=h3(X,Y,Z,s+7)*2-1; k=math.sqrt(max(0.,1-q*q)); g=math.cos(p)*k*(u-a)+math.sin(p)*k*(v-b)+q*(w-c); r+=g*(U if a else 1-U)*(V if b else 1-V)*(W if c else 1-W)
    return r
@njit(parallel=True,**FM)
def vol_base(n,s):
    o=np.empty((n,n,n),np.float32)
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                x=i/n;y=j/n;z=k/n; p=0.;a=1.;t=0.
                for q in range(5): p+=vnoise(x,y,z,4<<q,s+q)*a; t+=a; a*=.55
                p=min(max(p/t*1.5+.5,0.),1.); w=worley(x,y,z,4,s+40)*.625+worley(x,y,z,8,s+50)*.25+worley(x,y,z,16,s+60)*.125; o[i,j,k]=max(0.,w+p*(1-w))*.62+w*.38
    return o
@njit(parallel=True,**FM)
def vol_detail(n,s):
    o=np.empty((n,n,n),np.float32)
    for i in prange(n):
        for j in range(n):
            for k in range(n): x=i/n;y=j/n;z=k/n; o[i,j,k]=worley(x,y,z,4,s)*.55+worley(x,y,z,8,s+9)*.3+worley(x,y,z,16,s+19)*.15
    return o
@njit(**FM)
def tri(v,x,y,z):
    n=v.shape[0]; x=(x-math.floor(x))*n;y=(y-math.floor(y))*n;z=(z-math.floor(z))*n; i=int(x);j=int(y);k=int(z); a=x-i;b=y-j;c=z-k; i%=n;j%=n;k%=n; I=(i+1)%n;J=(j+1)%n;K=(k+1)%n
    return ((v[i,j,k]*(1-c)+v[i,j,K]*c)*(1-b)+(v[i,J,k]*(1-c)+v[i,J,K]*c)*b)*(1-a)+((v[I,j,k]*(1-c)+v[I,j,K]*c)*(1-b)+(v[I,J,k]*(1-c)+v[I,J,K]*c)*b)*a
@njit(**FM)
def ss(a,b,x): t=min(max((x-a)/(b-a),0.),1.); return t*t*(3-2*t)
@njit(**FM)
def fbm2(x,y,s,o=5):
    r=0.;a=.5
    for q in range(o): r+=a*vnoise(x*(1<<q)/64.,y*(1<<q)/64.,.37+.11*q,64,s+q)*1.6; a*=.5
    return r
# P: 0 base,1 top,2 cover,3 scale,4 dens,5 seedx,6 seedy,7 erode,8 cirrus cover,9 cluster scale
@njit(**FM)
def dens(x,y,h,V,D,P,fine):
    if h<=0 or h>=1: return 0.
    n=fbm2((x+P[5])/P[9],(y+P[6])/P[9],3,4); cov=P[2]+n*.95; 
    if cov<=.02: return 0.
    cov=min(cov,1.); tp=min(max(.35+cov*.75,.3),1.); H=h/tp
    if H>=1: return 0.
    gr=ss(0.,.09,H)*ss(1.,.25,H)**.75; z=P[0]+h*(P[1]-P[0]); s=P[3]; b=tri(V,(x+P[5])/s,(y+P[6])/s,z/s); d=b*gr-(1-cov)*.92; d=d/(1-(1-cov)*.92+1e-3)
    if d<=0: return 0.
    if fine:
        f=tri(D,(x+z*.3)/(s*.13),y/(s*.13),z/(s*.13)); m=ss(.0,.22,H); f=(1-f)*(1-m)+f*m; e=P[7]*(1-ss(.1,.75,d)*.75); d=(d-f*e)/(1-f*e)
        if d<=0: return 0.
    return min(d*1.35,1.)*P[4]*(.45+.75*H)
@njit(parallel=True,**FM)
def render(dirs,sun,lut,ms,mie,g,V,D,P,h0,amb,nstep,disc):
    N=dirs.shape[0]; out=np.zeros((N,3),np.float32); cb=P[0]; ct=P[1]
    for q in prange(N):
        d=dirs[q].copy(); mir=False
        if d[2]<.0005: d[2]=.0005
        o,tr=atmos(d,sun,lut,ms,mie,g,1e9,h0); c=d[0]*sun[0]+d[1]*sun[1]+d[2]*sun[2]; r=Rg+h0
        # high cirrus veil
        tc=ray_top(r,d[2],Rg+8200.); x=d[0]*tc; y=d[1]*tc; w=fbm2((x*.8+y*.5+P[5])/21000,(y*.8-x*.5)/6200,71,5)+.55*fbm2(x/5200,y/2100,91,5); ci=ss(.02,.62,w+P[8]-.3)*.42*math.exp(-tc/190e3)*(P[8]>0)
        if ci>0:
            Ts=T(lut,8200.,sun[2]+.045); ph=hg(c,.72)*.75+.25*.0795775*1.8
            for k in range(3): L=Ts[k]*ph*2.6+amb[k]*.9; o[k]=o[k]*(1-ci*.55)+L*ci*tr[k]*.95+o[k]*ci*.0
        ta=ray_top(r,d[2],Rg+cb); tb=ray_top(r,d[2],Rg+ct); tb=min(tb,ta+34000.); L=np.zeros(3); Tc=1.; wd=0.; ws=1e-9
        if ta<130e3:
            n=nstep; j=h3(q,17,3,5); dt=(tb-ta)/n; t=ta+dt*j; big=True
            while t<tb and Tc>.008:
                px=d[0]*t;py=d[1]*t; alt=math.sqrt((r+d[2]*t)**2+px*px+py*py)-Rg; h=(alt-cb)/(ct-cb); s=dens(px,py,h,V,D,P,False)
                if s<=0: t+=dt; continue
                st=min(dt*.5,140.); s=dens(px,py,h,V,D,P,True)
                if s>1e-6:
                    od=0.; ls=55.; lt=0.
                    for a in range(7):
                        lt+=ls*.5; qx=px+sun[0]*lt;qy=py+sun[1]*lt; hh=(alt+sun[2]*lt-cb)/(ct-cb); od+=dens(qx,qy,hh,V,D,P,a<3)*ls; lt+=ls*.5; ls*=1.75
                    Ts=T(lut,alt,sun[2]+.012); E=0.;aa=1.;bb=1.;cc=1.
                    for a in range(4): E+=aa*(hg(c,.78*cc)*.6+hg(c,-.22*cc)*.4)*math.exp(-od*bb); aa*=.62;bb*=.32;cc*=.55
                    pw=1-.75*math.exp(-s*260.); e=math.exp(-s*st); f=(1-e)*Tc; am=(.38+.62*h)*math.exp(-s*30)
                    for k in range(3): L[k]+=f*(Ts[k]*E*pw*3.4+amb[k]*am*1.05)
                    wd+=f*t; ws+=f; Tc*=e
                t+=st
        if Tc<.999:
            D_=wd/ws; oi,ti=atmos(d,sun,lut,ms,mie,g,D_,h0,14)
            for k in range(3): o[k]=o[k]*Tc+(L[k]*ti[k]+oi[k]*(1-Tc))
        if disc>0 and c>.99995: 
            for k in range(3): o[k]+=tr[k]*disc*Tc**2*(1-ci)*ss(.99995,.999965,c)
        for k in range(3): out[q,k]=o[k]
    return out
class Sky:
    def __init__(s,el=9.,az=285.,mie=1.6,g=.78,cover=.42,base=1100,top=3600,scale=5200,dens_=.055,erode=.42,cirrus=.45,seed=(0,0),cluster=17000,h0=120,E=20.,ground=.18):
        """az: compass bearing of the sun (0 north, 90 east); output is radiance for solar irradiance E"""
        e,a=math.radians(el),math.radians(az); s.sun=np.array([math.sin(a)*math.cos(e),math.cos(a)*math.cos(e),math.sin(e)]); s.lut=trans_lut(mie); s.ms=ms_lut(s.lut,mie,ground); s.mie=mie; s.g=g; s.E=E; s.h0=h0
        s.V=vol_base(128,int(seed[0])%1000+11); s.D=vol_detail(64,5); s.P=np.array([base,top,cover,scale,dens_,seed[0]*977.,seed[1]*1313.,erode,cirrus,cluster],float); n=200; z=(np.arange(n)+.5)/n; p=np.arange(n)*2.39996; d=np.c_[np.sqrt(1-z*z)*np.cos(p),np.sqrt(1-z*z)*np.sin(p),z]; s.amb=np.mean([atmos(x,s.sun,s.lut,s.ms,mie,g,1e9,1500.)[0] for x in d],0); s.T=trans(float(h0),s.sun[2],mie)
    def rad(s,d,steps=90,disc=0.):
        sh=d.shape[:-1]; d=d.reshape(-1,3).astype('f8'); d/=np.linalg.norm(d,axis=1,keepdims=True); return render(d,s.sun,s.lut,s.ms,s.mie,s.g,s.V,s.D,s.P,float(s.h0),s.amb,steps,disc).reshape(sh+(3,))*s.E
    def plain(s,d):
        """the same sky without its low clouds"""
        P=s.P.copy(); s.P[2]=-9.; x=s.rad(d,1); s.P=P; return x
    def equirect(s,W=4096,steps=70,ground=(.05,.065,.035)):
        """Blender's equirectangular layout: centre column looks along -Y... u=.5 -> +Y? handled by rotation in the world shader"""
        H=W//2; th=(np.arange(W)+.5)/W*2*np.pi-np.pi; ph=np.pi/2-(np.arange(H)+.5)/H*np.pi; c=np.cos(ph)[:,None]; d=np.stack([c*np.cos(-th),c*np.sin(-th),np.repeat(np.sin(ph)[:,None],W,1)],-1); up=d[...,2]>-.02; o=np.zeros((H,W,3),'f4'); o[up]=s.rad(d[up],steps); hz=o[int(H*.49):int(H*.5)].mean(0); lo=~up; E_=(s.T*s.sun[2]*s.E+s.amb*np.pi*s.E)/np.pi*np.array(ground); o[lo]=(E_+0*o[lo]); return o
def tidy(x,plain,hi,lo,smallest=14.,dome=None,shared=6.):
    """Leaves out the crumbs of cloud: alone in the sky and lit from behind, pieces of a few degrees look like bits of paper.
    x, plain: the same full circle of sky (rows from hi to lo degrees) with and without low clouds; smallest: in square degrees. Returns the sky and what was taken out of it.
    dome: what was taken out of the picture up to the zenith. It decides about the pieces in the topmost degrees of a strip, where the page blends the two."""
    from scipy.ndimage import label,gaussian_filter,binary_dilation
    H,W=x.shape[:2]; el=hi-(np.arange(H)+.5)/H*(hi-lo); L,n=label((np.abs(x-plain)>.004*plain.max(-1,keepdims=True)).any(-1),np.ones((3,3)))
    for a,b in zip(L[:,0],L[:,-1]):   # left and right edge are the same bearing
        if a and b and a!=b: L[L==b]=a; L[:,-1][L[:,-1]==b]=a
    area=np.bincount(L.ravel(),np.repeat(np.cos(np.radians(el))*(360/W)*((hi-lo)/H),W),n+1); out=area<smallest
    if dome is not None:
        h,w=dome.shape; up=el>hi-shared; l=L[up]; yy,xx=np.nonzero(l); gone=dome[np.clip(((90-el[up][yy])/90*h).astype(int),0,h-1),((xx+.5)/W*w).astype(int)]; k=l[yy,xx]; seen=np.bincount(k,None,n+1); out=np.where(seen>0,np.bincount(k,gone,n+1)>.5*seen,out)
    out[0]=False; gone=out[L]; u=gaussian_filter(binary_dilation(gone,iterations=3).astype('f4'),1.,mode=('nearest','wrap'))*((L==0)|gone); return x*(1-u[...,None])+plain*u[...,None],gone
def persp(campos,target,lens,w,h,sensor=36.,shift=(0,0)):
    f=np.array(target,float)-campos; f/=np.linalg.norm(f); r=np.cross(f,[0,0,1]); r/=np.linalg.norm(r); u=np.cross(r,f); x=((np.arange(w)+.5)/w-.5+shift[0])*sensor/lens; y=-((np.arange(h)+.5)/h-.5)*sensor/lens*h/w+shift[1]*sensor/lens; X,Y=np.meshgrid(x,y); return f+X[...,None]*r+Y[...,None]*u
