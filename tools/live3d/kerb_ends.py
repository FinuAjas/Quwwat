"""Kerbs that stop short at junctions go on until they meet. Where one road lies higher than the other, a low stone wall under the upper kerb
holds the bank, and the two kerbs end in one nose (the asphalt beyond it: road_ramps.mjs). -> raw/kerb_ends.json in the web page's coordinates (x east, y up, z south):
points, normals and triangles for export_site.mjs; `walls` = the lines along their foot and their top for road_banks.py; pack_kind.py marks the kerbs in the map of ground kinds"""
from live_paths import *
import numpy as np,json
WIDE,HIGH=.70,.061   # as the kerbs of the model: a flat stone, six centimetres above the road
out={k:dict(p=[],n=[],f=[]) for k in('kerb','road','tip')}; WALLS=[]   # tip = asphalt that road_ramps.mjs makes, only for pack_kind.py
def face(kind,pts,n):
    """a flat convex piece whose front looks along n"""
    o=out[kind]; i=len(o['p']); pts=[np.asarray(p,float) for p in pts]; n=np.asarray(n,float); n/=np.linalg.norm(n); o['p']+=[p.round(4).tolist() for p in pts]; o['n']+=[n.round(4).tolist()]*len(pts)
    for k in range(1,len(pts)-1):
        c=np.cross(pts[k]-pts[0],pts[k+1]-pts[0]); o['f'].append([i,i+k,i+k+1] if c@n>0 else [i,i+k+1,i+k])
up=np.array([0,1.,0]); lift=lambda p,h: np.asarray(p,float)+up*h
def across(line,side):
    """for every point the level direction across the line, on its left (side=1) or right (-1), seen from above with north up"""
    P=np.asarray(line,float); d=np.gradient(P[:,[0,2]],axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; return np.c_[d[:,1],np.zeros(len(P)),-d[:,0]]*side
def kerb(line,side,first=None,last=None,wide=None):
    """a kerb along the edge of a road; first, last = inner corners of the kerbs it joins. Returns its inner edge."""
    P=np.asarray(line,float); A=across(P,side); w=np.full(len(P),WIDE) if wide is None else np.asarray(wide,float); inner=P+A*w[:,None]+up*HIGH
    for i,c in((0,first),(-1,last)):
        if c is not None: inner[i]=[c[0],P[i,1]+HIGH,c[1]]
    for i in range(len(P)-1):
        if max(w[i],w[i+1])<.02: continue
        n=-(A[i]+A[i+1]); face('kerb',[lift(P[i],-.05),lift(P[i+1],-.05),lift(P[i+1],HIGH),lift(P[i],HIGH)],n); face('kerb',[lift(P[i],HIGH),lift(P[i+1],HIGH),inner[i+1],inner[i]],up)
    return inner
def wall(top,foot,side):
    """the face under the inner edge of a kerb, down to the heights `foot`"""
    top=np.asarray(top,float); WALLS.append(dict(top=top.round(4).tolist(),foot=np.c_[top[:,0],foot,top[:,2]].round(4).tolist(),out=across(top,side)[0].round(4).tolist()))
def steps(line,every=.35):
    """more points along a line"""
    P=np.asarray(line,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[:,[0,2]],axis=0),axis=1))]; t=np.linspace(0,s[-1],max(2,int(np.ceil(s[-1]/every))+1)); return np.c_[[np.interp(t,s,P[:,k]) for k in range(3)]].T
def reach(p,d,line):
    """how far it is from p along d (level) to the line, inf if it is not met"""
    best=np.inf; L=np.asarray(line,float)[:,[0,2]]; p,d=np.asarray(p)[[0,2]],np.asarray(d)[[0,2]]
    for a,b in zip(L[:-1],L[1:]):
        M=np.c_[d,a-b]
        if abs(np.linalg.det(M))<1e-9: continue
        t,u=np.linalg.solve(M,a-p)
        if t>-1e-6 and -1e-6<=u<=1+1e-6: best=min(best,t)
    return best
def wedge(upper,lower,side,first_u,first_l,behind,foot,nose=None):
    """the two kerbs between two roads that meet in a point. upper, lower = the edges of the two roads from the end of their kerb to that point; `side` = where the other road lies, seen along the upper edge.
    behind = inner edge of the upper kerb behind its end, foot = heights of the ground there: as far back the bank needs its wall.
    The kerbs end in a nose where 40 cm are left between the roads; with `nose` it goes on this wide along the whole upper edge, which may then reach beyond that point"""
    U,L=steps(upper,.2),steps(lower,.2); AU=across(U,side); room=np.array([reach(p,d,np.r_[[lower[0]-(np.asarray(lower[1])-lower[0])*2],np.asarray(lower)]) for p,d in zip(U,AU)]); room[-1]=0; n=int(np.argmax(room<.40)) if nose is None else len(U); U,AU,room=U[:n],AU[:n],room[:n]
    w=np.minimum(WIDE,room) if nose is None else np.maximum(np.minimum.accumulate(np.minimum(WIDE,room)),nose); inner=kerb(U,side,first_u,wide=w); ground=np.array([L[np.argmin(np.linalg.norm(L[:,[0,2]]-p[[0,2]],axis=1)),1] for p in inner])-.12
    wall(np.r_[np.asarray(behind,float),inner,lift(U[-1],HIGH)[None]],np.r_[foot,ground,ground[-1]],side)   # the last piece is the nose itself
    if nose is None: face('tip',[U[-1],L[np.argmin(np.linalg.norm(L[:,[0,2]]-inner[-1][[0,2]],axis=1))],lower[-1],upper[-1]],up)
    AL=across(L,-side); edge=np.r_[np.asarray(behind,float),inner]; free=np.array([reach(p,d,edge) for p,d in zip(L,AL)]); m=min(int(np.argmax(free[1:]<.05))+3,len(L)-1); wl=np.minimum(WIDE,np.where(np.isfinite(free),free,0)+.12)[:m+1]; wl[:-3]=np.where(np.isfinite(free[:m-2]),wl[:-3],WIDE)   # a little under the wall, so that no earth shows between
    kerb(L[:m+1],-side,first_l,wide=wl)
# ---- the two junctions below the amphitheatre
wedge([(-25.895,4.394,15.515),(-27.31,3.55,16.95),(-28.07,3.316,17.735),(-28.42,3.208,18.09)],[(-25.395,2.745,16.656),(-27.31,3.04,17.42),(-28.07,3.07,17.735)],1,(-25.397,16.003),(-25.65,16.003),
    [(-22.6,5.14,13.14),(-24.0,4.83,14.58)],[4.4,2.7],nose=.36)   # as far as the upper road lies more than 10 cm higher
wedge([(-21.002,2.523,22.466),(-19.12,2.36,21.74),(-17.24,2.17,21.02),(-16.67,2.11,20.80)],[(-19.616,1.463,23.664),(-18.13,1.80,22.14),(-16.67,1.865,20.80)],-1,(-20.752,23.12),(-20.124,23.181),
    [(-22.63,2.82,23.84)],[2.0])
# ---- beside the turning circle
C=[(-28.362,3.10,25.433),(-28.72,3.10,25.62),(-29.08,3.10,25.93),(-29.35,3.10,26.24),(-29.548,3.10,26.525)]; kerb(C,1,(-28.094,26.082),(-28.899,26.9)); face('road',[(-28.72,3.098,24.58),*[lift(p,-.002) for p in C],(-29.243,3.098,26.054),(-28.921,3.098,25.277)],up)
C=[(-36.49,3.10,15.345),(-36.0,3.10,15.30),(-35.55,3.10,15.18),(-35.12,3.10,14.93)]; kerb(C,1,(-36.55,14.62),(-35.62,14.44)); face('road',[(-34.6,3.098,15.47),*[lift(p,-.002) for p in C[::-1]]],up)   # where the road along the amphitheatre comes in
# ---- two stretches without a kerb, along the access road
kerb(steps([(6.848,.122,11.804),(7.9,.09,11.04),(8.75,.05,10.56),(9.7,.0,10.25),(10.784,-.072,9.876)],.6),-1,(7.252,12.376),(11.044,10.525))
kerb(steps([(35.562,-.92,-3.5),(36.5,-.91,-3.905),(37.4,-.92,-4.32),(38.3,-.94,-4.88),(39.791,-.986,-6.14)],.6),-1,(35.843,-2.859),(40.246,-5.607))
# ---- between the last parking bay and the access road: along the bay, round the corner, along the road
a=np.linspace(0,1,9)[:,None]; c,b,d=np.array((34.94,-12.52)),np.array((34.02,-12.13)),np.array((35.58,-11.76)); arc=c+(b-c)*(1-a)+(d-c)*a; arc=c+(arc-c)/np.linalg.norm(arc-c,axis=1)[:,None]
bay=[(33.24,-.94,-13.95)]+[(x,-.945,z) for x,z in arc]+[(36.83,-.97,-12.77),(38.35,-1.0,-14.05),(39.87,-1.042,-15.359)]; kerb(bay,1,None,(39.421,-15.896))   # further up the land stands higher than the bay: a wall (road_banks.py)
tip=(34.55,-.945,-10.9); P=[tip]+[(x,-.945,z) for x,z in arc]; face('road',P,up)
json.dump(dict(out,walls=WALLS),open(LIVE+'raw/kerb_ends.json','w')); print({k:(len(v['p']),len(v['f'])) for k,v in out.items()},'walls',len(WALLS))
