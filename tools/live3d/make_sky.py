"""golden cloudy sky for the live scene: full sphere at low size for light and reflections, a sharp band for the horizon"""
from live_paths import *
import sys; import numpy as np, cloudsky as C, time
t=time.time(); s=C.Sky(el=20,az=238,cover=.30,seed=(3,1),mie=1.2); x=s.equirect(1024,50); print('equirect',x.shape,time.time()-t,flush=True)
W=8192; el0,el1=-1.0,24.0; H=int(W*(el1-el0)/360); az=(np.arange(W)+.5)/W*2*np.pi; el=np.radians(el1-(np.arange(H)+.5)/H*(el1-el0)); c=np.cos(el)[:,None]; d=np.stack([c*np.sin(az)[None],c*np.cos(az)[None],np.repeat(np.sin(el)[:,None],W,1)],-1); b=s.rad(d,80); b0=s.plain(d); print('band',b.shape,time.time()-t,flush=True)
w=2048; h=512; a=(np.arange(w)+.5)/w*2*np.pi; e=np.pi/2-(np.arange(h)+.5)/h*np.pi/2; c=np.cos(e)[:,None]; d=np.stack([c*np.sin(a)[None],c*np.cos(a)[None],np.repeat(np.sin(e)[:,None],w,1)],-1); q,gone=C.tidy(s.rad(d,80),s.plain(d),90.,0.); b,_=C.tidy(b,b0,el1,el0,dome=gone); print('dome',q.shape,time.time()-t,flush=True) # horizon to zenith, left edge = north
np.savez(LIVE+'sky.npz',eq=x.astype('f4'),band=b.astype('f4'),dome=q.astype('f4'),T=s.T,E=s.E,amb=s.amb,sun=s.sun,el=(el0,el1))
h,w=x.shape[:2]; ph=np.pi/2-(np.arange(h)+.5)/h*np.pi; dw=np.cos(ph)*(np.pi/h)*(2*np.pi/w); up=ph>0; E=(x[up]*(np.sin(ph[up])*dw[up])[:,None,None]).sum((0,1)); print('T',s.T,'sky irradiance on level ground',E,'mean radiance',(x[up]*dw[up][:,None,None]).sum((0,1))/2/np.pi, 'band min max',b.min(),b.max())
