"""Boulders and birds."""
from bl import *
from scipy.ndimage import map_coordinates
def fbm(P,f,seed,o=5,g=.5):
    """cheap smooth 3-D noise on points: rotated value-noise octaves"""
    rng=np.random.default_rng(seed); r=np.zeros(len(P)); a=1.;t=0
    for i in range(o):
        L=rng.normal(size=(24,24,24)); Q=np.linalg.qr(rng.normal(size=(3,3)))[0]; q=(P@Q)*f+rng.random(3)*24; r+=a*map_coordinates(L,(q%24).T,order=3,mode='grid-wrap'); t+=a; a*=g; f*=2.03
    return r/t
def cubesphere(n):
    u=np.linspace(-1,1,n); A,B=np.meshgrid(u,u,indexing='ij'); A=np.tan(A*np.pi/4);B=np.tan(B*np.pi/4); V=[];F=[]; i=np.arange(n*n).reshape(n,n); q=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1).reshape(-1,4)
    for k in range(6): s=1 if k<3 else -1; ax=k%3; p=np.empty((n,n,3)); p[...,ax]=s; p[...,(ax+1)%3]=A; p[...,(ax+2)%3]=B; V.append(p.reshape(-1,3)); F.append((q if s>0 else q[:,::-1])+k*n*n)
    V=np.concatenate(V); V/=np.linalg.norm(V,axis=1)[:,None]; F=np.concatenate(F); key=np.round(V*1e5).astype(int); _,a,b=np.unique(key,axis=0,return_index=True,return_inverse=True); return V[a],b.ravel()[F]
_disp={}
def dispmap(name):
    if name not in _disp: im=bpy.data.images.load(f'{TEX}/{name}'); a=np.empty(im.size[0]*im.size[1]*4,'f4'); im.pixels.foreach_get(a); _disp[name]=a.reshape(im.size[1],im.size[0],4)[...,0]; bpy.data.images.remove(im)
    return _disp[name]
def tri_disp(P,N,m,sc):
    H,W=m.shape; w=np.abs(N)**4; w/=w.sum(1)[:,None]; o=np.zeros(len(P))
    for k,(a,b) in enumerate(((1,2),(0,2),(0,1))): o+=w[:,k]*map_coordinates(m,[(P[:,b]*sc%1)*(H-1),(P[:,a]*sc%1)*(W-1)],order=1,mode='wrap')
    return o
def vnorm(V,F): 
    n=np.cross(V[F[:,2]]-V[F[:,0]],V[F[:,3]]-V[F[:,1]]); N=np.zeros_like(V); [np.add.at(N,F[:,i],n) for i in range(4)]; return N/(np.linalg.norm(N,axis=1)[:,None]+1e-12)
def boulder(seed,size=(1.6,1.2,.95),n=110,facets=9,disp='rock_05_2k_jpg/rock_05_disp_2k.jpg',rough=1.):
    rng=np.random.default_rng(seed); D,F=cubesphere(n); d=np.full(len(D),1e9); 
    # rounded polyhedron: soft minimum over random planes, then layers of erosion
    pl=rng.normal(size=(facets,3)); pl/=np.linalg.norm(pl,axis=1)[:,None]; pl=np.r_[pl,[[0,0,1.],[0,0,-1.]]]; h=rng.uniform(.62,1.0,len(pl)); k=11.; c=np.maximum(D@pl.T,1e-3); d=np.log(np.exp(-0*c).sum(1)*0+np.exp(k*(c/h)).sum(1))/k; r=1/d; V=D*r[:,None]*np.array(size)
    N=vnorm(V,F); s=float(np.mean(size)); V=V+N*(fbm(V/s,1.1,seed,3)*.16*s)[:,None]; N=vnorm(V,F); cr=fbm(V/s,2.0,seed+5,4,.55); V=V+N*(-np.exp(-(cr/.035)**2)*.045*s*rough+fbm(V/s,5,seed+1,4,.55)*.030*s*rough)[:,None]; N=vnorm(V,F); lay=V@(np.array([.25,.15,1.])/1.05); V=V+N*(np.sin(lay*9/s+fbm(V/s,1.6,seed+3,3)*5)*.010*s*rough)[:,None]; N=vnorm(V,F); m=dispmap(disp); V=V+N*((tri_disp(V,N,m,.42)-.5)*.11*min(1.,s))[:,None]; V[:,2]-=V[:,2].min(); return V,F
def m_rock(name='boulder',moss=.5,tone=(1,1,1),tex='rock_05_2k_jpg/rock_05',sc=.42):
    g=G(name); p=g.tc('Object'); w=g.pos(); c=g.tex(f'{TEX}/{tex}_diff_2k.jpg',p,sc,box=True); c2=g.tex(f'{TEX}/{tex}_diff_2k.jpg',p,sc*.21,box=True,rot=(.4,.2,.8)); c=g.mix(.45,c,g.mix(1,c,g.scalev(c2,3.0),'MULTIPLY')); c=g.hsv(c,.5,.55,1.35); c=g.mix(1,c,tone,'MULTIPLY'); n=g.sep(g.geo('Normal')); big=g.noise(w,.9,6,.66); fine=g.noise(p,13,6,.72)
    stk=g.smooth(g.noise(g.map(p,(2.4,2.4,.28)),1.4,6,.7),.50,.72); c=g.mix(g.mul(stk,.55),c,(.022,.022,.020)); li=g.smooth(g.add(g.mul(g.noise(p,5.5,7,.75),.75),g.mul(big,.3)),.565,.615); c=g.mix(g.mul(li,.60),c,(.30,.31,.25)); li2=g.smooth(g.noise(p,8.3,6,.7,dist=.4),.63,.67); c=g.mix(g.mul(li2,.55),c,(.34,.20,.045))
    ms=g.mul(g.smooth(g.add(g.mul(n[2],.62),g.add(g.mul(big,.65),g.mul(fine,.35))),.98,1.22),moss*1.6); mc=g.mix(fine,(.020,.034,.007),(.085,.115,.020)); c=g.mix(ms,c,mc); s=g.sep(p)[2]; dirt=g.smooth(g.add(s,g.mul(g.sub(fine,.5),.25)),.22,.0); c=g.mix(g.mul(dirt,.75),c,(.12,.055,.026)); pt=g.smooth(g.geo('Pointiness'),.44,.50,.55,1); c=g.mix(1,c,g.comb(pt,pt,pt),'MULTIPLY')
    h=g.add(g.bw(g.tex(f'{TEX}/{tex}_diff_2k.jpg',p,sc,box=True)),g.mul(g.mul(ms,fine),1.2)); return g.done(g.pb(c,g.bw(g.mix(ms,.80,.95)),g.bump(h,.75,.03),Specular_IOR_Level=.35))
# ------------------------------------------------------------ birds
def feather(L,w,bend=.05,cam=.10,n=9,tip=.75):
    t=np.linspace(0,1,n); prof=np.minimum(1,(t/.14))**.7*np.where(t>tip,np.sqrt(np.clip(1-((t-tip)/(1-tip))**2,0,1)),1.); prof[-1]=.05; V=[]
    for s in(-1,-.45,0,.55,1.25): V.append(np.c_[t*L,s*w*.5*prof,-cam*w*s*s-bend*L*t*t+(.004 if s==0 else 0)*np.ones(n)])
    V=np.concatenate(V); F=[(a*n+i,a*n+i+1,(a+1)*n+i+1,(a+1)*n+i) for a in range(4) for i in range(n-1)]; return V,np.array(F),np.tile(t,5)
def frame(x,z): x=np.asarray(x,float); x=x/np.linalg.norm(x); y=np.cross(z,x); y/=np.linalg.norm(y); return np.stack([x,y,np.cross(x,y)],1)
class Mesh:
    def __init__(s): s.V=[];s.F=[];s.C=[];s.n=0
    def add(s,V,F,C): s.V.append(V);s.F.append(np.asarray(F)+s.n);s.C.append(np.broadcast_to(np.asarray(C,float),(len(V),3)));s.n+=len(V)
    def loft(s,P,R,C,m=16,sq=None):
        P=np.array(P,float); 
        from scipy.interpolate import CubicSpline
        t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; u=np.linspace(0,t[-1],len(P)*6); p=CubicSpline(t,P)(u); r=np.maximum(np.interp(u,t,R),.0008); q=np.interp(u,t,sq if sq is not None else np.ones(len(P))); c=np.stack([np.interp(u,t,np.array(C)[:,k]) for k in range(3)],-1); T=np.gradient(p,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; y=np.cross([0,0,1.],T); y/=np.linalg.norm(y,axis=1)[:,None]+1e-9; z=np.cross(T,y); a=np.arange(m)*2*np.pi/m; V=(p[:,None]+(np.cos(a)[None,:,None]*y[:,None]+np.sin(a)[None,:,None]*z[:,None]*q[:,None,None])*r[:,None,None]).reshape(-1,3); F=[(i*m+j,i*m+(j+1)%m,(i+1)*m+(j+1)%m,(i+1)*m+j) for i in range(len(p)-1) for j in range(m)]; s.add(V,F,np.repeat(c,m,0))
def wing(M,side,sp,flap,sweep,col,tipc,under,fold=0.,npri=10,nsec=13,chord=.30):
    """sp half span; flap angle of arm and hand (deg)"""
    a1,a2,a3=np.radians(flap); sh=np.array([.03,.035*side,.02])*sp*2.2; e=lambda a,sw:np.array([np.sin(sw),np.cos(a)*np.cos(sw)*side,np.sin(a)*np.cos(sw)]); el=sh+e(a1,np.radians(-18+sweep))*sp*.26; wr=el+e(a2,np.radians(22+sweep))*sp*.30; ha=wr+e(a3,np.radians(-6-fold+sweep))*sp*.16; up=lambda a:np.array([0,-np.sin(a)*side,np.cos(a)])
    rng=np.random.default_rng(4)
    def put(o,d,z,L,w,c0,c1,bend=.05): V,F,t=feather(L,w,bend); R=frame(d,z); q=(V*np.array([1,side,1]))@R.T+o; F=F if side>0 else F[:,::-1]; M.add(q,F,np.asarray(c0)*(1-t[:,None])**1+np.asarray(c1)*t[:,None])
    for i in range(npri):
        t=i/(npri-1); o=wr+(ha-wr)*t; ang=np.radians(82-88*t**.85-fold*.9*t+sweep*.0); out=e(a3,0); d=-np.array([1.,0,0])*np.sin(ang)+out*np.cos(ang); L=sp*(.36+.20*np.sin(np.pi*min(1,t*.86+.05)))*(1-.12*t); put(o-up(a3)*.004*sp*i*.3,d+up(a3)*.10*t,up(a3),L,sp*.075,col,tipc,-.05-.05*t)
    for i in range(nsec):
        t=(i+.5)/nsec; o=el+(wr-el)*t if True else 0; d=np.array([-1.,.0,0])+e(a2,0)*(.02+.16*t)-.02*up(a2); put(o,d,up(a2),sp*chord*(1.05+.05*t),sp*.085,col,col,.10)
    for i in range(6): t=(i+.5)/6; o=sh+(el-sh)*t; d=np.array([-1.,0,0])+e(a1,0)*(-.10+.1*t); put(o,d,up(a1),sp*chord*(.80+.22*t),sp*.095,col,col,.10)
    for layer,(q,wd,off) in enumerate(((.68,.07,.006),(.44,.055,.012),(.24,.05,.016))):
        for seg,(A,B,a,n) in enumerate(((sh,el,a1,7),(el,wr,a2,11),(wr,ha,a3,7))):
            for i in range(n):
                t=(i+.5)/n; o=A+(B-A)*t+up(a)*off*sp*.8; d=np.array([-1.,0,0])+e(a,0)*((.04+.16*t) if seg<2 else (.25+.9*t)); put(o,d,up(a),sp*chord*q*(1 if seg<2 else .95),sp*wd*1.25,np.asarray(col)*(1.0+.12*layer),np.asarray(col)*(.92+.1*layer),.08)
    P=[sh+(sh-el)*.25,sh,el,wr,ha,ha+(ha-wr)*.6]; M.loft(P,np.array([.030,.036,.026,.017,.010,.003])*sp*1.5,[np.asarray(col)*1.05]*6,10,[.8]*6)
def egret(pose,seed=0):
    M=Mesh(); w=(.80,.79,.75); sp=.50; flap=dict(glide=(8,2,-4),up=(48,34,52),down=(-22,-30,-12),mid=(24,10,18))[pose]; [wing(M,s,sp,flap,0,w,w,w,npri=10,nsec=12,chord=.30) for s in(-1,1)]
    M.loft([(-.20,0,.0),(-.13,0,.0),(-.02,0,.0),(.08,0,.005),(.15,0,.012),(.195,0,-.012),(.185,0,-.045),(.215,0,-.045),(.265,0,.0),(.315,0,.012)],[.006,.038,.062,.056,.036,.026,.022,.019,.017,.020],[w]*10,14,[.8,.85,.95,.95,1,1,1,1,1,1]); M.loft([(.31,0,.012),(.335,0,.012),(.375,0,.006),(.42,0,-.002)],[.020,.016,.008,.001],[(.8,.79,.75),(.75,.55,.10),(.72,.42,.03),(.55,.30,.02)],10)
    for y in(-.018,.018): M.loft([(-.12,y,-.03),(-.24,y,-.022),(-.40,y,-.02),(-.47,y,-.022)],[.008,.006,.0045,.004],[(.02,.02,.02)]*4,6)
    for i in range(9): t=(i-4)/4; V,F,k=feather(.11,.034,.02); R=frame((-1,.30*t,-.03),(0,0,1)); M.add(V@R.T+[-.14,.006*i-.024,.012],F,w)
    return M
def kite(pose,seed=0):
    M=Mesh(); ch=(.23,.070,.022); dk=(.030,.018,.013); wh=(.78,.75,.70); sp=.60; flap=dict(glide=(12,5,10),up=(40,26,44),down=(-18,-24,-8),mid=(20,8,24))[pose]; [wing(M,s,sp,flap,-4,ch,dk,ch,fold=8,npri=10,nsec=13,chord=.34) for s in(-1,1)]
    M.loft([(-.22,0,.0),(-.14,0,.0),(-.02,0,.0),(.08,0,.004),(.14,0,.012),(.185,0,.016),(.215,0,.012)],[.010,.042,.066,.058,.038,.031,.018],[ch,ch,(.45,.30,.2),wh,wh,wh,wh],14,[.8,.85,.95,.95,1,1,1]); M.loft([(.210,0,.014),(.232,0,.008),(.240,0,-.012)],[.014,.009,.001],[(.45,.42,.25),(.40,.38,.28),(.1,.1,.08)],8)
    for i in range(12): t=(i-5.5)/5.5; V,F,k=feather(.23-.02*abs(t),.052,.02,tip=.82); R=frame((-1,.42*t,-.02),(0,0,1)); M.add(V@R.T+[-.17,.004*(i-5.5),.004-.0008*abs(i-5.5)],F,np.asarray(ch)*1.15*(1-k[:,None]*.1)+np.array([.10,.07,.05])*k[:,None]**4)
    return M
def m_bird():
    g=G('bird'); c=g.attr('Col','Color'); p=g.tc('Object'); n=g.noise(p,70,4,.65); c=g.mix(1,c,g.ramp(n,[(.3,.78),(.7,1.15)]),'MULTIPLY'); a=g.pb(c,.72,g.bump(n,.2,.002),Sheen_Weight=.2); return g.done(g.mixs(.22,a,g.bsdf('Translucent',Color=c)))
def bird_mesh(M,name,mat): me=mesh_data(name,np.concatenate(M.V),np.concatenate(M.F),colr=np.concatenate(M.C),mats=[mat]); me.set_sharp_from_angle(angle=math.radians(60)); return me
def library():
    mb=m_bird(); out=[]
    for p in('glide','up','down','mid'): out+=[bird_mesh(egret(p),'egret_'+p,mb),bird_mesh(kite(p),'kite_'+p,mb)]
    mr=m_rock('boulder',.55); m2=m_rock('laterite',.35,(1.15,.92,.78),'mossy_rock_2k_jpg/mossy_rock',.5)
    for i,(sz,fa) in enumerate((((1.7,1.25,1.0),9),((1.2,1.1,.85),8),((2.1,1.3,.8),10),((1.0,.8,.9),7),((1.4,1.25,.7),12),((.9,.75,.55),8))): V,F=boulder(20+i*7,sz,120 if i<5 else 90,fa); out.append(mesh_data(f'rock{i}',V,F,mats=[mr if i!=4 else m2]))
    for i in range(3): V,F=boulder(90+i,(.16,.13,.09),26,6,rough=.8); out.append(mesh_data(f'pebble{i}',V,F,mats=[mr]))
    return out
