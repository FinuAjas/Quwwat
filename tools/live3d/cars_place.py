"""where the cars stand (as in the mockup, but neighbours keep their distance: cars_row.py) and the light around each one: six directions, in the car's own frame -> raw/cars_place.json"""
from live_paths import *
import sys,json; from probes import *; import site_io,cars_row
D=LIVE; r=np.random.default_rng(5); L=[]
O={o['name']:o for o in site_io.load()}; KIND=['Sedan','SUV','Hatch']; PAINTS=['White','Silver','Black','Red','Blue','Teal','Bronze','Grey']; SIZE=dict(Sedan=(2.28,.93,1.46),SUV=(2.2,.96,1.66),Hatch=(1.97,.92,1.5))
for k,o in O.items():
    if not k.startswith('Cars_'): continue
    _,t,p=k.split('_')
    for m in site_io.to_z(o['M']):
        pc=p if r.random()>.12 else ['Teal','Bronze','Grey'][r.integers(3)]
        if site_io.gone(m): continue
        X=m[:3,2]/np.linalg.norm(m[:3,2]); Z=m[:3,1]/np.linalg.norm(m[:3,1]); Y=np.cross(Z,X); Y/=np.linalg.norm(Y); Z=np.cross(X,Y); L.append((KIND.index(t),PAINTS.index(pc),m[:3,3],X,Y,Z))
for i,(p,X,Z,_,_) in enumerate(cars_row.order([(k,q,X,Z) for k,_,q,X,_,Z in L])): L[i]=(*L[i][:2],p,X,np.cross(Z,X),Z)
print('cars',len(L)); P=[];N=[]
for k,p,q,X,Y,Z in L:
    a,b,h=SIZE[KIND[k]]
    for n,c,s in((X,(a+.12)*X,Y*b*.6),(-X,-(a+.12)*X,Y*b*.6),(Y,(b+.12)*Y,X*a*.6),(-Y,-(b+.12)*Y,X*a*.6),(Z,(h+.12)*Z,X*a*.3)):
        for j in(-1,0,1): P.append(q+c+s*j+(Z*.75 if n is not Z else 0)); N.append(n)
bpy.ops.wm.open_mainfile(filepath=D+'world.blend'); cars_row.apply(); R=light(np.array(P),np.array(N),('sky','bounce'),192,.0); E=(R['sky']+R['bounce']).reshape(len(L),5,3,3).mean(2); out=[]
up=lambda v:[float(v[0]),float(v[2]),float(-v[1])]
for (k,p,q,X,Y,Z),e in zip(L,E): out.append(dict(kind=k,paint=p,at=[round(v,3) for v in up(q)],fwd=[round(v,4) for v in up(X)],up=[round(v,4) for v in up(Z)],light=[[round(float(v),4) for v in c] for c in e]+[[round(float(v)*.12,4) for v in e[:4].mean(0)]]))
json.dump(out,open(D+'raw/cars_place.json','w')); print('light around the cars: front/back/left/right/top mean',E.mean((0,2)).round(3),'min top',E[:,4].mean(1).min().round(3),'max top',E[:,4].mean(1).max().round(3))
