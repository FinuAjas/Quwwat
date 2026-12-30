"""finish.py view W H out.png|jpg [flip] [key=val..] : denoise (OIDN) + the same colour finish as rt/post.wgsl"""
import sys,ctypes as C,numpy as np,glob,os
from PIL import Image
from scipy.ndimage import gaussian_filter
R=os.environ.get('GH_WORK','/tmp/good-hope-3d')+'/'; v,W,H,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; kw=dict(a.split('=') for a in sys.argv[5:] if '=' in a)
G=dict(exp=1.75,sat=1.25,con=1.42,sh=1.35,sht=.035,sharp=.35,bloom=.04,vig=.1,grain=.005,r=.97,g=1,b=1.08,mixraw=.0); G.update({k:float(x) for k,x in kw.items()})
OW=W;OH=H
if "cw" in kw: W,H=int(kw["cw"]),int(kw["ch"])
acc=np.fromfile(R+f'rend/{v}_acc.bin','f4').reshape(H,W,4); c=np.ascontiguousarray(acc[...,:3]/acc[...,3:]); alb=np.fromfile(R+f'rend/{v}_alb.bin','f4').reshape(H,W,3); nrm=np.fromfile(R+f'rend/{v}_nrm.bin','f4').reshape(H,W,3)
def oidn(c,alb,nrm):
    L=os.environ['OIDN_LIB']; l=C.CDLL(L+'/libOpenImageDenoise.so.2',mode=C.RTLD_GLOBAL); vp=C.c_void_p
    for n in('oidnNewDevice','oidnNewFilter'): getattr(l,n).restype=vp
    d=vp(l.oidnNewDevice(1)); l.oidnCommitDevice(d); o=np.zeros_like(c)
    def run(imgs,opts):
        f=vp(l.oidnNewFilter(d,b'RT'))
        for n,a in imgs: l.oidnSetSharedFilterImage(f,n,a.ctypes.data_as(vp),3,C.c_size_t(W),C.c_size_t(H),C.c_size_t(0),C.c_size_t(0),C.c_size_t(0))
        for n,x in opts: l.oidnSetFilterBool(f,n,C.c_bool(x))
        l.oidnCommitFilter(f); l.oidnExecuteFilter(f); m=C.c_char_p(); e=l.oidnGetDeviceError(d,C.byref(m)); assert not e,m.value
    a2=np.zeros_like(alb); n2=np.zeros_like(nrm); run([(b'albedo',alb),(b'output',a2)],[]); run([(b'normal',nrm),(b'output',n2)],[]); run([(b'color',c),(b'albedo',a2),(b'normal',n2),(b'output',o)],[(b'hdr',True),(b'cleanAux',True)]); return o
if not int(G.get('nodn',0)): d=oidn(c,alb,nrm); c=d*(1-G['mixraw'])+c*G['mixraw']
c=c.astype('f4'); l=np.array([.3,.6,.1],'f4'); q=np.pad(c,((1,1),(1,1),(0,0)),'edge'); b=(q[1:-1,:-2]+q[1:-1,2:]+q[:-2,1:-1]+q[2:,1:-1])*.17+(q[:-2,:-2]+q[:-2,2:]+q[2:,:-2]+q[2:,2:])*.08
l0,l1=c@l,b@l; c=c*np.clip(1+G['sharp']*(l0-l1)/np.maximum(l0+l1,1e-4),.6,1.5)[...,None]
k=OW/640; m=np.minimum(c,30); bl=sum(w*gaussian_filter(m,(s*k,s*k,0),truncate=2.5) for w,s in((.62,2.2),(.28,8),(.10,22))) if G['bloom'] else 0; c=c*(1-G['bloom'])+bl*G['bloom']
y,x=np.mgrid[0:H,0:W].astype('f4'); r2=((x+.5)/W-.5)**2*4+(((y+.5)/H-.5)*H/W*2)**2; t=np.clip((r2-.15)/1.25,0,1); c*=(1-G['vig']*t*t*(3-2*t))[...,None]
Y=np.array([.2126,.7152,.0722],'f4'); c=c*np.array([G['r'],G['g'],G['b']],'f4')*G['exp']; c*=(1+G['sh']*np.exp(-(c@Y)/G['sht']))[...,None]
M=np.array([[.842479062253094,.0423282422610123,.0423756549057051],[.0784335999999992,.878468636469772,.0784336],[.0792237451477643,.0791661274605434,.879142973793104]],'f4'); I=np.array([[1.19687900512017,-.0528968517574562,-.0529716355144438],[-.0980208811401368,1.15190312990417,-.0980434501171241],[-.0990297440797205,-.0989611768448433,1.15107367264116]],'f4')
a=np.clip((np.log2(np.maximum(c,1e-9)@M)+12.47393)/16.499999,0,1); a2=a*a; a4=a2*a2; a=15.5*a4*a2-40.14*a4*a+31.96*a4-6.868*a2*a+.4298*a2+.1191*a-.00232
g=(a@Y)[...,None]; a=np.maximum(0,g+G['sat']*(np.maximum(a,0)**G['con']-g)); a=np.clip(a@I,0,1)
n=np.random.default_rng(1).triangular(-1,0,1,(H,W,1)).astype('f4'); L=a.mean(2,keepdims=True); a+=n*G['grain']*(.35+L*(1-L)*2.6)
im=Image.fromarray((np.clip(a,0,1)*255+.5).astype('u1'))
if 'flip' in sys.argv: im=im.transpose(Image.FLIP_LEFT_RIGHT)
im.save(out,**({'quality':93} if out.endswith('jpg') else {}))
