"""Kind of ground at every quarter metre -> out/ground-kind.png. 0 roofs and other, 40 lawn, 80 forest floor and wild slopes, 120 bare earth, 160 asphalt, 200 paving, 240 play surface; soft change between lawn and the rest is lost on purpose (nearest kind)"""
from live_paths import *
import os; import numpy as np; from PIL import Image; from scipy.ndimage import median_filter
z=np.load(LIVE+'raw/ground_kind.npz'); K,G,N=z['K'],z['G'],z['N']; n=list(z['names']); o=np.zeros(K.shape,'u1'); T=K==n.index('Terrain'); s=G.sum(-1)+1e-6; gr=G[...,1]/s; L=G.mean(-1)
print('green share',np.percentile(gr[T],[5,25,50,75,95]).round(3),'light',np.percentile(L[T],[5,25,50,75,95]).round(3)); o[T]=80; o[T&(gr>.50)&(L>.05)]=40; o[T&(G[...,0]>G[...,1]*1.05)]=120
def put(names,v): 
    for a in names: 
        if a in n: o[K==n.index(a)]=v
put(['Road_Surface','TurningHead_Surface','Road_Markings','Road_Outside','Road_Wedge','Road_Surface_Ends','Road_Surface_Tips'],160); put(['Pool_Deck','Pool_Coping','Amphi_Steps','Amphi_Stage','Amphi_Seats','Amphi_Risers','Garden_Paths','Garden_Walks','Garden_Edging','Garden_Coping','Garden_Walls','TurningHead_Kerb','Road_Kerbs','Road_Kerbs_Ends','Bank_Walls','Fountain_Base'],200); put(['Road_Shoulders','Road_Outside_Shoulders'],120); put(['Play_Surface','Play_Rim'],240)
if os.path.exists(LIVE+'raw/strips.json'):   # the strips of earth as export_site.mjs laid them: a little further up the banks than in the model
    import json; j=json.load(open(LIVE+'raw/strips.json')); P=np.array(j['at']); e=np.array(j['earth']); Z=z['Z']; was=o.copy(); st=.25
    for t in j['tri']:
        x,y,h=(P[t][:,0]+96)/st-.5,(84+P[t][:,2])/st-.5,P[t][:,1]; gx,gy=np.meshgrid(np.arange(max(0,int(np.ceil(x.min()))),min(o.shape[1]-1,int(x.max()))+1),np.arange(max(0,int(np.ceil(y.min()))),min(o.shape[0]-1,int(y.max()))+1)); d=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
        if abs(d)<1e-9 or not gx.size: continue
        u=((y[1]-y[2])*(gx-x[2])+(x[2]-x[1])*(gy-y[2]))/d; v=((y[2]-y[0])*(gx-x[2])+(x[0]-x[2])*(gy-y[2]))/d; w=1-u-v; on=(np.minimum(np.minimum(u,v),w)>=0)&(u*e[t[0]]+v*e[t[1]]+w*e[t[2]]>.45)&(u*h[0]+v*h[1]+w*h[2]>Z[gy,gx]-.02)&np.isin(o[gy,gx],(40,80)); o[gy[on],gx[on]]=120
    print('earth instead of lawn or forest floor on',round(float((was!=o).sum()*st*st),1),'m²')
o=median_filter(o,3); Image.fromarray(o).save(LIVE+'out/ground-kind.png',optimize=True); import os; print({int(a):int(b) for a,b in zip(*np.unique(o,return_counts=True))},os.path.getsize(LIVE+'out/ground-kind.png')//1024,'KB',o.shape)
c=np.zeros(o.shape+(3,),'u1'); 
for v,q in {0:(60,60,60),40:(90,200,60),80:(30,90,30),120:(180,110,60),160:(110,110,120),200:(220,210,190),240:(230,90,160)}.items(): c[o==v]=q
Image.fromarray(c).save('t_kind.png')
