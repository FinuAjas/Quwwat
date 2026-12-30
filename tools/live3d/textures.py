"""Small repeating textures for the live scene. usage: textures.py  -> out/tex/*.webp"""
from live_paths import *
import numpy as np,os,math; from PIL import Image; from scipy.ndimage import gaussian_filter
D=LIVE; A=MOCK+'/dl/enviro/package/asset/'; O=D+'out/tex/'; os.makedirs(O,exist_ok=True); rng=np.random.default_rng(4)
def save(a,n,q=88,**k): a=np.clip(a*255+.5,0,255).astype('u1'); Image.fromarray(a).save(O+n,quality=q,method=6,**k); print(n,a.shape,os.path.getsize(O+n)//1024,'KB')
# ---------------------------------------------------------------- clay roof tiles: relief of 8 x 6 overlapping tiles, repeating
def roof(n=512,nx=8,ny=6,cw=.2365,ch=.315):
    xs=np.array([0,.012,.028,.045,.062,.078,.095,.118,.135,.152,.170,.200,.224,.238])-.119; zs=np.array([.004,.018,.030,.0345,.030,.017,.005,.004,.0105,.0105,.004,.003,.0045,.004]); ys=np.array([0,.006,.10,.405])-.02; lip=np.array([-.004,.003,0,0]); th=math.atan2(.019,ch)
    W,H=nx*cw,ny*ch; s=2; X,Y=np.meshgrid((np.arange(n*s)+.5)/(n*s)*W,(np.arange(n*s)+.5)/(n*s)*H); Z=np.full(X.shape,-1.); I=np.zeros(X.shape,int)
    for j in range(ny):
        for i in range(nx):
            yaw=rng.normal(0,.011); tl=th+rng.normal(0,.006); dz=rng.normal(0,.0016); x0,y0=(i+.5)*cw,(j+.1)*ch
            dx=(X-x0+W/2)%W-W/2; dy=(Y-y0+H*.3)%H-H*.3; a=dx*math.cos(yaw)+dy*math.sin(yaw); b=(-dx*math.sin(yaw)+dy*math.cos(yaw))/math.cos(tl)
            z=np.interp(a,xs,zs)+np.interp(b,ys,lip)-math.sin(tl)*b+dz; z=np.where((a>xs[0])&(a<xs[-1])&(b>ys[0])&(b<ys[-1]),z,-1); m=z>Z; Z[m]=z[m]; I[m]=j*nx+i
    Z=np.maximum(Z,-.03); d=W/(n*s); f=gaussian_filter(rng.normal(0,1,Z.shape),2.2,mode='wrap'); f/=f.std(); Z=Z+f*.00035
    gx=(np.roll(Z,-1,1)-np.roll(Z,1,1))/(2*d); gy=(np.roll(Z,-1,0)-np.roll(Z,1,0))/(2*H/(n*s)); N=np.stack([-gx,-gy,np.ones_like(gx)],-1); N/=np.linalg.norm(N,axis=-1)[...,None]
    ao=np.zeros_like(Z)
    for k in range(16):
        c,q=math.cos(k*math.pi/8),math.sin(k*math.pi/8); h=np.zeros_like(Z)
        for r in(3,6,10,16,26,40): h=np.maximum(h,(np.roll(Z,(-int(round(q*r)),-int(round(c*r))),(0,1))-Z)/(r*d))
        ao+=1/(1+h*h)/16
    dn=lambda v: v.reshape(n,s,n,s,-1).mean((1,3)); N=dn(N); N/=np.linalg.norm(N,axis=-1)[...,None]; ao=dn(ao)[...,0]; h=dn(Z)[...,0]
    print('roof relief',Z.min().round(3),Z.max().round(3),'ao',ao.min().round(2),ao.mean().round(2)); save(np.dstack([N[...,0]*.5+.5,N[...,1]*.5+.5,ao]),'roof.webp',90); save(np.clip((h+.03)/.08,0,1),'roof-height.webp',85); np.save(D+'raw/roof_h.npy',h)
# ---------------------------------------------------------------- repeating cloud noise with the statistics of the mockup's fractal noise (mean .5, spread ~.11)
def noise(n=512):
    def f(cyc,rough,oct_):   # cycles per picture of the largest feature, gain per octave, octaves
        o=np.zeros((n,n)); a=1; t=0
        for k in range(oct_):
            c=cyc*2**k
            if c>n//3: break
            fx=np.fft.fftfreq(n)*n; r=np.hypot(*np.meshgrid(fx,fx)); w=np.exp(-((np.log2(np.maximum(r,1e-6)/c))/.42)**2); s=np.fft.ifft2(np.fft.fft2(rng.normal(0,1,(n,n)))*w).real; o+=s/s.std()*a; a*=rough
        return o/o.std()
    R,G,B=f(3,.68,7),f(6,.62,6),f(40,.65,3); C=np.dstack([R,G,B]); save(np.clip(.5+C*.155,0,1),'noise.webp',90)
def photo(src,name,n,q=82,crop=None):
    a=np.asarray(Image.open(A+src).convert('RGB').resize((n,n),Image.LANCZOS),'f4')/255; print(name,'mean (linear)',(a**2.2).reshape(-1,3).mean(0).round(4)); save(a,name,q); return a
if __name__=='__main__':
    roof(); noise(); photo('rock_05_2k_jpg/rock_05_diff_2k.jpg','stone.webp',512); photo('sandstone_cracks_2k_jpg/sandstone_cracks_diff_2k.jpg','sandstone.webp',512); photo('Wood027_2K-JPG/Wood027_2K_Color.jpg','wood.webp',512)
