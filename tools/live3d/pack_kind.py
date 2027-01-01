"""Kind of ground at every quarter metre -> out/ground-kind.png. 0 roofs and other, 40 lawn, 80 forest floor and wild slopes, 120 bare earth, 160 asphalt, 200 paving, 240 play surface; soft change between lawn and the rest is lost on purpose (nearest kind)"""
from live_paths import *
import numpy as np; from PIL import Image; from scipy.ndimage import median_filter
z=np.load(LIVE+'raw/ground_kind.npz'); K,G,N=z['K'],z['G'],z['N']; n=list(z['names']); o=np.zeros(K.shape,'u1'); T=K==n.index('Terrain'); s=G.sum(-1)+1e-6; gr=G[...,1]/s; L=G.mean(-1)
print('green share',np.percentile(gr[T],[5,25,50,75,95]).round(3),'light',np.percentile(L[T],[5,25,50,75,95]).round(3)); o[T]=80; o[T&(gr>.50)&(L>.05)]=40; o[T&(G[...,0]>G[...,1]*1.05)]=120
def put(names,v): 
    for a in names: 
        if a in n: o[K==n.index(a)]=v
put(['Road_Surface','TurningHead_Surface','Road_Markings','Road_Outside'],160); put(['Pool_Deck','Pool_Coping','Amphi_Steps','Amphi_Stage','Amphi_Seats','Amphi_Risers','Garden_Paths','Garden_Walks','Garden_Edging','Garden_Coping','Garden_Walls','TurningHead_Kerb','Road_Kerbs','Fountain_Base'],200); put(['Road_Shoulders','Road_Outside_Shoulders'],120); put(['Play_Surface','Play_Rim'],240)
import json; from PIL import ImageDraw   # the kerbs and the asphalt that close the gaps at junctions (kerb_ends.py)
E=json.load(open(LIVE+'raw/kerb_ends.json')); im=Image.fromarray(o); d=ImageDraw.Draw(im); px=lambda p: ((p[0]+96)/224*im.width-.5,(p[2]+84)/196*im.height-.5)
for kind,v in(('road',160),('kerb',200)):
    for f in E[kind]['f']:
        q=[E[kind]['p'][i] for i in f]
        if abs(E[kind]['n'][f[0]][1])>.5: d.polygon([px(p) for p in q],fill=v)
o=np.array(im)
o=median_filter(o,3); Image.fromarray(o).save(LIVE+'out/ground-kind.png',optimize=True); import os; print({int(a):int(b) for a,b in zip(*np.unique(o,return_counts=True))},os.path.getsize(LIVE+'out/ground-kind.png')//1024,'KB',o.shape)
c=np.zeros(o.shape+(3,),'u1'); 
for v,q in {0:(60,60,60),40:(90,200,60),80:(30,90,30),120:(180,110,60),160:(110,110,120),200:(220,210,190),240:(230,90,160)}.items(): c[o==v]=q
Image.fromarray(c).save('t_kind.png')
