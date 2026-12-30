"""Camera, light and mood of every mockup. Blender axes: x east, y north, z up."""
import numpy as np
import os,sys; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]
from paths import S as WORK
R=WORK+'/out/'
def yup(v): return (v[0],-v[2],v[1])
_t=np.array([-27.3,8,-21.75]); _p=_t+(np.array([-47,165,145.])-_t)/1.1
S=dict(
 home=dict(pos=yup(_p),target=yup(_t),lens=36/(2*np.tan(np.radians(35)/2)*16/9),sun=(17,238),sky=dict(cover=.30,seed=(3,1),mie=1.2),sungain=1.9,skygain=.85,glow=1.1,ev=.56,fog=(.00018,60),grade=dict(punch=1.34,sat=1.40)),
 pool=dict(pos=(-25.6,45.0,9.05),target=(-45,33.6,9.75),lens=22,key=(11.5,283),sun=(6.2,283),sky=dict(cover=.36,seed=(13,5),mie=1.4),glow=1.6,ev=.35,fog=(.0006,50)),
 drive=dict(pos=(-4.6,6.7,8.0),target=(-20,11.2,9.25),lens=25,sun=(5.5,250),sky=dict(cover=.34,seed=(11,3),mie=1.4),swap=dict(Red='Silver',Bronze='White'),glow=1.8,wet=.36,road=.036,ev=.35,fog=(.0006,50)),
 wed=dict(seatclear=4.3,pos=(-30.3,-3.2,8.05),target=(-33.1,-11.0,6.55),lens=28,key=(14,262),sun=(6.5,262),sky=dict(cover=.34,seed=(5,4),mie=1.4),glow=1.8,ev=.55,fog=(.0006,50)),
 hill=dict(wsize=(.28,.62),fsize=(.35,.75),wmin=.9,pos=(-24,81,14.75),target=(-30,28,8.6),lens=26,key=(14,294),sun=(6.5,294),sky=dict(cover=.35,seed=(21,4),mie=1.4),glow=1.6,ev=.66,grade=dict(punch=1.36,sat=1.22,wb=(.965,1.,1.06)),fog=(.0004,50),clear=[(-25.5,68,9),(-27,75,5),(-34,83,6),(-41,88,7)]),
 play=dict(pos=(-64.6,18.6,12.6),target=(-75,31.8,8.6),lens=30,sun=(17,238),sky=dict(cover=.30,seed=(3,1),mie=1.2),glow=1.1,ev=.45,fog=(.0004,50)),
)
def get(n): s=dict(S[n]); s['name']=n; s['dir']=R+n; s['pos']=[float(x) for x in s['pos']]; s['target']=[float(x) for x in s['target']]; s['lens']=float(s['lens']); return s
