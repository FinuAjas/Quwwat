"""Architecture + ground: photoreal materials and the geometry the real-time model leaves out."""
from bl import *; import site_io, bmesh
from scipy.spatial import Delaunay
E_=TEX
def box_like(o): V=site_io.baked(o); return V,o['F']
# ------------------------------------------------------------ materials
def m_plaster(name='plaster',base=(.70,.60,.44),dirt=1.0,z0=7.5,algae=.0):
    g=G(name); p=g.pos(); s=g.sep(p); big=g.noise(p,.35,5,.6); fine=g.noise(p,38,3,.6); mid=g.noise(p,4.2,6,.68)
    streak=g.noise(g.map(p,(3.2,3.2,.16)),1,6,.7); stv=g.smooth(streak,.50,.78); n=g.sep(g.geo('Normal')); side=g.sub(1,g.ma('ABSOLUTE',n[2]))
    low=g.smooth(g.add(g.sub(s[2],z0),g.mul(g.sub(mid,.5),.9)),0,1.1,1,0)
    c=g.mix(g.rng(big,.3,.7,0,1),tuple(x*.93 for x in base),tuple(min(1,x*1.06) for x in base)); c=g.mix(g.mul(g.mul(stv,side),.34*dirt),c,(.30,.26,.19)); c=g.mix(g.mul(low,.30*dirt),c,(.28,.19,.12)); c=g.mix(g.mul(g.smooth(mid,.62,.8),.16*dirt),c,(.42,.36,.27))
    if algae: c=g.mix(g.mul(g.smooth(g.add(g.mul(streak,.6),g.mul(mid,.5)),.50,.66),algae),c,(.045,.047,.032)); c=g.mix(g.mul(g.smooth(mid,.5,.7),algae*.55),c,(.10,.115,.045))
    return g.done(g.pb(c,g.rng(mid,.3,.7,.72,.9),g.bump(g.add(g.mul(fine,.35),g.mul(mid,.65)),.35,.006),Specular_IOR_Level=.35))
def m_tile():
    g=G('rooftile'); r=g.rnd(); p=g.pos(); n=g.noise(p,3.1,6,.68); f=g.noise(p,55,3,.65); lich=g.smooth(g.noise(p,1.15,7,.72),.50,.66); spot=g.smooth(g.noise(p,16,5,.75),.60,.70)
    c=g.ramp(r,[(0,(.235,.060,.026)),(.22,(.34,.088,.034)),(.5,(.415,.115,.042)),(.78,(.36,.105,.045)),(.93,(.27,.085,.044)),(1,(.48,.175,.075))]); c=g.mix(g.rng(n,.35,.7,0,.42),c,(.135,.045,.026)); c=g.mix(g.mul(lich,.40),c,(.080,.062,.038)); c=g.mix(g.mul(spot,.32),c,(.33,.30,.21)); ao=g.n('AmbientOcclusion',samples=4); g.set(ao.inputs['Distance'],.07); c=g.mix(g.smooth(ao.outputs['AO'],.25,.95,.75,0),c,(.028,.018,.012))
    return g.done(g.pb(c,g.rng(n,.3,.7,.50,.78),g.bump(g.add(f,g.mul(n,1.5)),.35,.004),Specular_IOR_Level=.38))
def m_stone(name='stone',tint=(1,1,1),bw=.46,bh=.22,mort=(.20,.18,.15),grout=.014,tex='rock_05_2k_jpg/rock_05',sat=.55,val=.95,rough=.8):
    g=G(name); u=g.uv(); w=g.scalev(g.vm('SUBTRACT',g.noise(u,3,3,k='Color'),(.5,.5,.5)),.03); uu=g.vm('ADD',u,w); b=g.n('TexBrick',offset=.5); g.set(b.inputs['Vector'],uu)
    for k,v in {'Scale':1,'Mortar Size':grout,'Mortar Smooth':.25,'Bias':0,'Brick Width':bw,'Row Height':bh,'Color1':(0,0,0),'Color2':(1,1,1),'Mortar':(.5,.5,.5)}.items(): g.set(b.inputs[k],v)
    t=g.tex(f'{E_}/{tex}_diff_2k.jpg',u,(.55,.55,1)); t=g.hsv(t,.5,sat,val); rb=g.bw(b.outputs['Color']); c=g.mix(1,t,tint,'MULTIPLY'); c=g.mix(1,c,g.ramp(rb,[(0,.70),(.5,1.0),(1,1.35)]),'MULTIPLY'); c=g.mix(b.outputs['Fac'],c,mort); c=g.mix(g.mul(g.smooth(g.noise(g.pos(),1.4,6,.7),.52,.72),.45),c,(.055,.06,.03))
    h=g.add(g.mul(g.sub(1,b.outputs['Fac']),1),g.mul(g.bw(t),.8)); return g.done(g.pb(c,rough,g.bump(h,.8,.012),Specular_IOR_Level=.35))
def m_wood(name='joinery',tint=(1,1,1),sc=(.9,.9),val=1.0,rough=.42,coat=.15,wear=.3,sat=1):
    g=G(name); u=g.uv(); c=g.tex(E_+'/Wood027_2K-JPG/Wood027_2K_Color.jpg',u,(*sc,1)); c=g.hsv(g.mix(1,c,tint,'MULTIPLY'),.5,sat,val); w=g.mul(g.smooth(g.noise(g.pos(),6,6,.72),.55,.72),wear); c=g.mix(w,c,tuple(x*.33 for x in (.62,.45,.30)))
    return g.done(g.pb(c,g.add(rough,g.mul(w,.35)),g.bump(g.tex(E_+'/Wood027_2K-JPG/Wood027_2K_Roughness.jpg',u,(*sc,1),data=True),.25,.002),Coat_Weight=coat,Coat_Roughness=.2))
def m_asphalt(name='asphalt',wet=0.0,base=.052,line=False,polish=True):
    """aggregate, tar, cracks, stains; wet>0 adds damp patches and puddles"""
    g=G(name); p=g.pos(); xy=g.vm('MULTIPLY',p,(1,1,0)); st=g.voro(xy,95,k='Distance'); sc=g.voro(xy,95,k='Color'); st2=g.voro(xy,210,k='Distance'); big=g.noise(xy,.16,6,.62); mid=g.noise(xy,1.4,6,.66); fin=g.noise(xy,24,4,.7)
    stone=g.smooth(st,.18,.46,1,0); tone=g.ramp(g.sep(sc)[0],[(0,base*.65),(.6,base*1.35),(.86,base*2.2),(1,base*4.2)]); c=g.mix(g.mul(stone,.85),(base*.52,base*.52,base*.54),tone); c=g.mix(1,c,g.ramp(big,[(.30,(.70,.70,.72)),(.52,(1.02,1.0,.98)),(.72,(1.42,1.36,1.26))]),'MULTIPLY'); c=g.mix(g.mul(g.smooth(mid,.54,.76),.30),c,(.105,.088,.066))
    w=g.vm('ADD',xy,g.scalev(g.noise(xy,1.1,5,.65,k='Color'),.9)); e=g.voro(w,.30,'DISTANCE_TO_EDGE'); ck=g.mul(g.smooth(e,.0008,.0052,1,0),g.smooth(g.noise(xy,.23,3),.47,.58)); e2=g.voro(w,1.7,'DISTANCE_TO_EDGE'); ck2=g.mul(g.smooth(e2,.002,.011,1,0),g.smooth(g.noise(xy,.31,3,dist=.4),.60,.68)); crack=g.ma('MAXIMUM',ck,g.mul(ck2,.8)); c=g.mix(g.mul(crack,.85),c,(.012,.011,.010)); oil=g.smooth(g.noise(xy,.85,4,.55,dist=.6),.66,.76); c=g.mix(g.mul(oil,.45),c,(.016,.015,.014))
    h=g.sub(g.add(g.mul(stone,.55),g.mul(g.sub(1,st2),.25)),g.mul(crack,2.2)); ro=g.rng(fin,.3,.7,.74,.93)
    if line:
        wr=g.add(g.mul(fin,.5),g.mul(mid,.62)); k=g.smooth(wr,.50,.64); paint=g.mix(g.rng(mid,.3,.7,0,1),(.60,.59,.54),(.74,.73,.69)); paint=g.mix(g.mul(stone,.10),paint,(.3,.3,.28)); c=g.mix(k,paint,c); h=g.mix(k,.75,h); h=g.bw(h); ro=g.mix(k,.55,ro); ro=g.bw(ro)
    n=g.bump(h,.85,.0035)
    if wet:
        pm=g.noise(xy,.34,5,.55,dist=.25); lvl=1-wet; pud=g.smooth(pm,.475+.17*lvl,.505+.17*lvl); damp=g.smooth(pm,.33+.15*lvl,.50+.15*lvl); rip=g.bump(g.noise(xy,9,2),.02,.01); c=g.mix(g.mul(damp,.55),c,g.mix(1,c,(.42,.42,.43),'MULTIPLY')); c=g.mix(pud,c,(.012,.012,.012)); ro=g.mix(damp,ro,.34); ro=g.mix(pud,ro,.015); ro=g.bw(ro); a=g.pb(c,ro,n,Specular_IOR_Level=.5); b=g.pb((.010,.010,.009),.012,rip,Specular_IOR_Level=.55,IOR=1.333); return g.done(g.mixs(pud,a,b))
    return g.done(g.pb(c,ro,n,Specular_IOR_Level=.42))
def m_ground(name='ground',litter=.5):
    """keeps the site's own ground colours (vertex colours) and adds scanned grass / soil / leaf litter detail"""
    g=G(name); p=g.pos(); col_=g.attr('Col','Color'); s=g.sep(col_); lum=g.bw(col_); gr=g.ma('DIVIDE',s[1],g.add(g.add(s[0],s[1]),g.add(s[2],1e-4))); soil=g.smooth(gr,.46,.55,1,0); wood=g.smooth(lum,.055,.10,1,0); wood=g.mul(wood,g.sub(1,soil))
    a=g.tex(E_+'/aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg',p,.16,box=True); a2=g.tex(E_+'/aerial_grass_rock_2k_jpg/aerial_grass_rock_diff_2k.jpg',p,.037,box=True,rot=(0,0,.7)); f=g.tex(E_+'/forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg',p,.30,box=True)
    ga=g.rng(g.mul(g.bw(a),g.bw(a2)),.012,.10,.45,1.55); fa=g.rng(g.bw(f),.10,.42,.55,1.45); nz_=g.noise(p,.9,7,.72); fin=g.noise(p,14,5,.75)
    grass=g.mix(1,col_,g.comb(ga,ga,g.mul(ga,.9)),'MULTIPLY'); grass=g.mix(g.rng(fin,.35,.7,.0,.5),grass,g.mix(1,grass,(1.25,1.05,.55),'MULTIPLY')); red=g.mix(nz_,(.135,.055,.024),(.235,.115,.055)); earth=g.mix(1,red,g.comb(fa,fa,fa),'MULTIPLY'); flo=g.mix(g.smooth(nz_,.38,.62),(.036,.027,.014),(.075,.052,.026)); flo=g.mix(1,flo,g.comb(fa,fa,fa),'MULTIPLY'); flo=g.mix(g.smooth(fin,.48,.66,0,.6),flo,(.030,.050,.012))
    c=g.mix(soil,grass,earth); c=g.mix(g.mul(wood,.85),c,flo); return g.done(g.pb(c,.93,g.bump(g.add(g.mul(fin,.6),g.mul(ga,.4)),.8,.05),Specular_IOR_Level=.2))
def m_paver(name,c1,c2,bw=.22,bh=.11,mort=(.10,.085,.07),uvw=None,offset=.5,rough=.8,grout=.006,var=.4,damp=0):
    g=G(name); u=uvw(g) if uvw else g.vm('MULTIPLY',g.pos(),(1,1,0)); b=g.n('TexBrick',offset=offset); g.set(b.inputs['Vector'],u)
    for k,v in {'Scale':1,'Mortar Size':grout,'Mortar Smooth':.2,'Brick Width':bw,'Row Height':bh,'Color1':(0,0,0),'Color2':(1,1,1),'Mortar':(.5,.5,.5)}.items(): g.set(b.inputs[k],v)
    r=g.bw(b.outputs['Color']); n=g.noise(g.pos(),5.5,6,.7); f=g.noise(g.pos(),70,3,.7); c=g.mix(r,c1,c2); c=g.mix(1,c,g.ramp(n,[(.3,1-var),(.55,1.0),(.75,1+var*.7)]),'MULTIPLY'); c=g.mix(b.outputs['Fac'],c,mort); c=g.mix(g.mul(g.smooth(g.noise(g.pos(),.6,6,.7),.54,.72),.35),c,(.05,.048,.028))
    ro=g.rng(n,.3,.7,rough-.1,min(1,rough+.1)); 
    if damp: dm=g.smooth(g.noise(g.pos(),.8,4,.55),.45,.58); c=g.mix(g.mul(dm,damp),c,g.mix(1,c,(.45,.45,.47),'MULTIPLY')); ro=g.bw(g.mix(g.mul(dm,damp),ro,.12))
    return g.done(g.pb(c,ro,g.bump(g.add(g.sub(1,b.outputs['Fac']),g.mul(f,.25)),.7,.006),Specular_IOR_Level=.4))
def m_window(glow=1.0):
    """glass over a shallow fake room: curtains at the sides, dark or lit interior; UV = 0..1 per pane, r = per-window random"""
    g=G('window'); u=g.sep(g.uv()); r=g.attr('r'); lit=g.smooth(r,.30,.36); I=g.sep(g.geo('Incoming')); N=g.geo('Normal'); 
    par=g.scalev(g.vm('SUBTRACT',g.geo('Incoming'),g.scalev(N,g.vm('DOT_PRODUCT',g.geo('Incoming'),N,1))),1); hx=g.sep(par); x=g.add(u[0],g.mul(g.add(hx[0],hx[1]),-.18)); z=g.add(u[1],g.mul(hx[2],-.25)); op=g.add(.20,g.mul(g.ma('FRACT',g.mul(r,17.3)),.26)); cur=g.ma('MAXIMUM',g.smooth(u[0],g.sub(op,.012),op,1,0),g.smooth(u[0],g.sub(1,op),g.add(g.sub(1,op),.012)))
    fold=g.add(.62,g.mul(g.ma('SINE',g.mul(u[0],95)),.30)); cc=g.scalev(g.mix(g.ma('FRACT',g.mul(r,7.7)),(.66,.56,.40),(.58,.40,.26)),fold); room=g.mix(g.smooth(z,.0,.55),(.055,.034,.018),(.21,.15,.095)); lamp=g.smooth(g.vm('LENGTH',g.comb(g.sub(x,.52),g.mul(g.sub(z,.80),1.5),0),None,1),.02,.30,1,0); bx=lambda v,lo,hi: g.mul(g.smooth(v,g.sub(lo,.007),g.add(lo,.007)),g.smooth(v,g.sub(hi,.007),g.add(hi,.007),1,0)); fr=lambda k: g.ma('FRACT',g.mul(r,k)); px=g.add(.34,g.mul(fr(31.7),.12)); cab=g.mul(g.smooth(z,.235,.250,1,0),.88); pic=g.mul(bx(x,px,g.add(px,.20)),bx(z,.47,.71)); inn=g.mul(bx(x,g.add(px,.022),g.add(px,.178)),bx(z,.50,.68)); room=g.mix(cab,room,(.028,.017,.010)); room=g.mix(g.mul(pic,.85),room,(.040,.022,.012)); room=g.mix(g.mul(inn,.9),room,(.150,.120,.080))
    e1=g.scalev(g.mix(1,g.mix(cur,room,g.scalev(cc,.42)),(1,.66,.34),'MULTIPLY'),g.mul(lit,3.4*glow)); e2=g.scalev((1,.72,.40),g.mul(g.mul(g.ma('POWER',lamp,2.2),lit),g.mul(g.sub(1,cur),7*glow))); inner=g.adds(g.emit(g.vm('ADD',e1,e2),1),g.bsdf('Diffuse',Color=g.mix(cur,g.scalev(room,.25),g.scalev(cc,.8))))
    n=g.bump(g.noise(g.pos(),1.1,2),.05,.02); gl=g.bsdf('Glossy',Color=(.92,.95,1),Roughness=.012,Normal=n); return g.done(g.mixs(g.ma('MAXIMUM',g.fres(1.5,n),.07),inner,gl))
def m_vcol(name='furn',rough=.5): g=G(name); c=g.attr('Col','Color'); n=g.noise(g.pos(),18,5,.7); return g.done(g.pb(g.mix(1,c,g.ramp(n,[(.3,.7),(.7,1.2)]),'MULTIPLY'),g.rng(n,.3,.7,rough-.1,rough+.15),g.bump(n,.1,.002)))
def m_paint(name,c,rough=.35,coat=.3,wear=.35,metal=0): g=G(name); n=g.noise(g.pos(),7,7,.75); w=g.mul(g.smooth(n,.60,.70),wear); cc=g.mix(w,g.mix(g.rng(n,.3,.7),tuple(x*.82 for x in c),tuple(min(1,x*1.1) for x in c)),(.16,.11,.08)); return g.done(g.pb(cc,g.add(rough,g.mul(w,.4)),g.bump(g.noise(g.pos(),60,3),.06,.001),metal,Coat_Weight=coat,Coat_Roughness=.15))
def m_metal(name='steel',c=(.55,.56,.57),rough=.28): g=G(name); n=g.noise(g.pos(),25,4,.7); return g.done(g.pb(c,g.rng(n,.3,.7,rough-.08,rough+.12),None,1))
# ------------------------------------------------------------ roof tiles
def tile_mesh(mat):
    xs=np.array([0,.012,.028,.045,.062,.078,.095,.118,.135,.152,.170,.200,.224,.238]); zs=np.array([.004,.018,.030,.0345,.030,.017,.005,.004,.0105,.0105,.004,.003,.0045,.004]); ys=np.array([0,.006,.10,.20,.30,.405]); lip=np.array([-.004,.003,0,0,0,0]); T=.013
    top=np.array([(x-.119,y-.02,z+l) for y,l in zip(ys,lip) for x,z in zip(xs,zs)]); n=len(xs); m=len(ys); V=np.r_[top,top-[0,0,T]]; F=[(j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i) for j in range(m-1) for i in range(n-1)]; b=n*m; F+=[(b+i,b+i+1,i+1,i) for i in range(n-1)]; F+=[(i+b+j*n+n-1,i+b+j*n+n-1+n,i+j*n+n-1+n,i+j*n+n-1) for i in(0,) for j in range(m-1)]; F+=[(j*n,(j+1)*n,b+(j+1)*n,b+j*n) for j in range(m-1)]
    me=mesh_data('tile',V,F,mats=[mat]); me.set_sharp_from_angle(angle=math.radians(50)); return me
def ridge_mesh(mat):
    a=np.linspace(-.12,np.pi+.12,13); ys=np.array([0,.01,.03,.36]); rr=np.array([.150,.156,.146,.126]); V=[]; 
    for s in(0,-.014):
        for y,r in zip(ys,rr): V+=[(np.cos(t)*(r+s),y,np.sin(t)*(r+s)*.86-.035) for t in a]
    n=13; F=[(j*n+i,(j+1)*n+i,(j+1)*n+i+1,j*n+i+1) for j in range(3) for i in range(n-1)]; b=4*n; F+=[(i,i+1,b+i+1,b+i) for i in range(n-1)]; me=mesh_data('ridgetile',V,F,mats=[mat]); return me
def intri(P,T2,eps):
    out=np.zeros(len(P),bool)
    for A,B,C in T2:
        s=np.sign((B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0])); r=np.ones(len(P),bool)
        for p,q in((A,B),(B,C),(C,A)): L=np.hypot(*(q-p))+1e-9; r&=s*((q[0]-p[0])*(P[:,1]-p[1])-(q[1]-p[1])*(P[:,0]-p[0]))/L>-eps
        out|=r
    return out
def tile_roof(V,F,tile,ridge,c,rng,rows=.315,cols=.2365):
    n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); A=np.linalg.norm(n,axis=1); n=n/np.maximum(A,1e-9)[:,None]; up=(n[:,2]>.5)&(A>.1); key=np.round(np.c_[n,(n*V[F[:,0]]).sum(1)],2); Ms=[]; count=0
    for k in np.unique(key[up],axis=0):
        t=np.where(up&(key==k).all(1))[0]; N=n[t].mean(0); N/=np.linalg.norm(N); e=np.cross([0,0,1.],N); e/=np.linalg.norm(e); u=np.cross(N,e); o=V[F[t[0],0]]; W=V[F[t]]; T2=np.stack([(W-o)@e,(W-o)@u],-1); lo=T2.reshape(-1,2).min(0); hi=T2.reshape(-1,2).max(0)
        a=np.arange(lo[0]-.1,hi[0]+.1,cols); b=np.arange(lo[1]-.05,hi[1]+.05,rows); X,Y=np.meshgrid(a,b); P=np.c_[X.ravel(),Y.ravel()]; hit=sum(intri(P+d,T2,.05).astype(int) for d in((-.1,.0),(.1,.0),(-.1,.3),(.1,.3)))>=3; edge=(P[:,1]<lo[1]+.1)&(intri(P+[0,.12],T2,.05)); P=P[hit|edge]
        th=math.atan2(.019,rows); ct,st=math.cos(th),math.sin(th); 
        for q in P:
            yaw=rng.normal(0,.007); tl=th+rng.normal(0,.004); E=e*math.cos(yaw)+u*math.sin(yaw); U0=-e*math.sin(yaw)+u*math.cos(yaw); U=U0*math.cos(-tl)+N*math.sin(-tl)*-1*-1; U/=np.linalg.norm(U); NN=np.cross(E,U); M=np.eye(4); M[:3,0]=E; M[:3,1]=U; M[:3,2]=NN; M[:3,3]=o+e*q[0]+u*q[1]+N*(.034+rng.normal(0,.0012)); Ms.append(M)
    # hips and ridges: edges shared by two different roof planes
    Ed={}
    for t in np.where(up)[0]:
        for a,b in((0,1),(1,2),(2,0)):
            p,q=tuple(V[F[t,a]].round(2)),tuple(V[F[t,b]].round(2)); Ed.setdefault(tuple(sorted((p,q))),[]).append(t)
    R=[]
    for (p,q),ts in Ed.items():
        if len(ts)!=2 or np.allclose(n[ts[0]],n[ts[1]],atol=.02): continue
        p,q=np.array(p),np.array(q); 
        if p[2]>q[2]: p,q=q,p
        L=np.linalg.norm(q-p); d=(q-p)/L; N=n[ts[0]]+n[ts[1]]; N/=np.linalg.norm(N); x=np.cross(d,N)
        for i in range(int(L/.315)+1):
            M=np.eye(4); tl=.055; D=d*math.cos(tl)-N*math.sin(tl); M[:3,0]=np.cross(D,N); M[:3,1]=D; M[:3,2]=np.cross(M[:3,0],D); M[:3,3]=p+d*(i*.315)+N*(.055+rng.normal(0,.003)); R.append(M)
    instances('t',tile,np.array(Ms),c); 
    if R: instances('r',ridge,np.array(R),c)
    return len(Ms),len(R)
# ------------------------------------------------------------ windows: one UV square + one random number per pane box
def window_uv(V,F,rng):
    Vw,Fw=weld(V,F,1e-3); from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n=len(Vw); e=np.r_[Fw[:,:2],Fw[:,1:]]; k,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False); lo=np.full((k,3),1e9); hi=-lo; np.minimum.at(lo,l,Vw); np.maximum.at(hi,l,Vw); fl=l[Fw[:,0]]; P=Vw[Fw]; ax=np.zeros((k,3)); 
    for c in range(k): Q=Vw[l==c]; h=Q[:,:2]-Q[:,:2].mean(0); ax[c,:2]=np.linalg.svd(h,full_matrices=False)[2][0]
    s=np.einsum('fvi,fi->fv',P,ax[fl]); a0=np.full(k,1e9);a1=-a0; np.minimum.at(a0,np.repeat(fl,3),s.ravel()); np.maximum.at(a1,np.repeat(fl,3),s.ravel()); u=(s-a0[fl][:,None])/(a1-a0)[fl][:,None]; v=(P[...,2]-lo[fl][:,None,2])/(hi-lo)[fl][:,None,2]; return Vw,Fw,np.stack([u,v],-1).reshape(-1,2),rng.random(k)[l]
# ------------------------------------------------------------ pool
def outline(o):
    W=site_io.baked(o); e={}; 
    for f in o['F']:
        for a,b in((f[0],f[1]),(f[1],f[2]),(f[2],f[0])): p,q=tuple(W[a].round(3)),tuple(W[b].round(3)); e.setdefault(tuple(sorted((p,q))),[]).append((p,q))
    nx={v[0][0]:v[0][1] for v in e.values() if len(v)==1}; s=next(iter(nx)); L=[s]; 
    while nx[L[-1]]!=s: L.append(nx[L[-1]])
    P=np.array(L); a=np.sum(P[:,0]*np.roll(P[:,1],-1)-np.roll(P[:,0],-1)*P[:,1]); return P if a>0 else P[::-1]
def inpoly(P,poly):
    x,y=P[:,0],P[:,1]; r=np.zeros(len(P),bool); j=len(poly)-1
    for i in range(len(poly)): xi,yi=poly[i][:2]; xj,yj=poly[j][:2]; c=((yi>y)!=(yj>y))&(x<(xj-xi)*(y-yi)/(yj-yi+1e-12)+xi); r^=c; j=i
    return r
class Waves:
    def __init__(s,rng,fc,amp=1.0,n=46):
        l=np.exp(rng.uniform(np.log(.16),np.log(2.4),n)); a=rng.normal(.6,1.1,n); s.k=2*np.pi/l; s.d=np.c_[np.cos(a),np.sin(a)]; s.a=amp*.0021*l**.95*rng.uniform(.5,1.2,n); s.p=rng.random(n)*6.28; s.fc=np.array(fc); s.amp=amp
    def __call__(s,x,y):
        h=np.zeros_like(x);gx=np.zeros_like(x);gy=np.zeros_like(x)
        for k,d,a,p in zip(s.k,s.d,s.a,s.p): t=k*(x*d[0]+y*d[1])+p; c=np.cos(t)*a*k; h+=a*np.sin(t); gx+=c*d[0]; gy+=c*d[1]
        dx,dy=x-s.fc[0],y-s.fc[1]; r=np.hypot(dx,dy)+1e-3
        for lam,A,ph in((.42,.0058,0),(.27,.0034,1.7),(.68,.0050,4)): k=2*np.pi/lam; e=A*s.amp*np.exp(-r/4.2)*np.clip((r-1.0)/.6,0,1); t=k*r+ph; h+=e*np.sin(t); c=e*k*np.cos(t)/r; gx+=c*dx; gy+=c*dy
        return h,gx,gy
def caustics(w,lo,hi,depth,sun,path,res=70,ss=3):
    W=int((hi[0]-lo[0])*res); H=int((hi[1]-lo[1])*res); out=np.zeros((H,W)); s=-np.array(sun)/np.linalg.norm(sun)
    for j in range(ss):
        for i in range(ss):
            x=lo[0]+(np.arange(W)+(i+.5)/ss)/res; y=lo[1]+(np.arange(H)+(j+.5)/ss)/res; X,Y=np.meshgrid(x,y); h,gx,gy=w(X,Y); n=np.stack([-gx,-gy,np.ones_like(gx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); c=-(n@s); e=1/1.333; k=1-e*e*(1-c*c); t=e*s+(e*c-np.sqrt(np.maximum(k,0)))[...,None]*n; q=(depth+h)/-t[...,2]; U=((X+t[...,0]*q-lo[0])*res).astype(int); Q=((Y+t[...,1]*q-lo[1])*res).astype(int); ok=(U>=0)&(U<W)&(Q>=0)&(Q<H); np.add.at(out,(Q[ok],U[ok]),1)
    from scipy.ndimage import gaussian_filter; o=gaussian_filter(out,1.1)/(ss*ss); s0=np.array(sun)/np.linalg.norm(sun); from PIL import Image; Image.fromarray((np.clip(o/4,0,1)**.5*255).astype('u1')[::-1]).save(path); return W,H
def pool(O,c,sun,rng,cdir,glow=0):
    ol=outline(O['Pool_Water']); zt=ol[0,2]; fl=6.15; ctr=ol[:,:2].mean(0); inner=ctr+(ol[:,:2]-ctr)*1.004; m=len(inner); V=np.r_[np.c_[inner,np.full(m,fl)],np.c_[inner,np.full(m,9.)]]; F3=[(i,(i+1)%m,m+(i+1)%m,m+i) for i in range(m)]
    bm=bmesh.new(); vs=[bm.verts.new(v) for v in V]; [bm.faces.new([vs[i] for i in f]) for f in F3]; bm.faces.new(vs[:m][::-1]); bm.faces.new(vs[m:]); me=bpy.data.meshes.new('cut'); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); cut=obj(me,'cut',None,c)
    dv,df=weld(*box_like(O['Pool_Deck']),1e-3); dm=mesh('Pool_Deck',dv,df,None,c,smooth=False); md=dm.modifiers.new('b','BOOLEAN'); md.object=cut; md.operation='DIFFERENCE'; md.solver='EXACT'; dg=bpy.context.evaluated_depsgraph_get(); nm=bpy.data.meshes.new_from_object(dm.evaluated_get(dg)); dm.modifiers.clear(); dm.data=nm; bpy.data.objects.remove(cut)
    lo=ol.min(0)[:2]-.3; hi=ol.max(0)[:2]+.3; w=Waves(rng,(-39.75,36.75)); _cc=S+'/caustic_%.1f_%.1f.png'%(np.degrees(np.arcsin(sun[2])),np.degrees(np.arctan2(sun[0],sun[1]))); (os.path.exists(_cc) or caustics(w,lo,hi,zt-fl,sun,_cc)); __import__('shutil').copy(_cc,cdir+'/caustic.png')
    g=G('mosaic'); p=g.pos(); s=g.sep(p); N=g.sep(g.geo('Normal')); hor=g.smooth(N[2],.5,.6); u=g.mix(hor,g.comb(g.add(s[0],s[1]),s[2],0),g.comb(s[0],s[1],0)); b=g.n('TexBrick',offset=0); g.set(b.inputs['Vector'],u)
    for k,v in {'Scale':1,'Mortar Size':.0016,'Mortar Smooth':.2,'Brick Width':.05,'Row Height':.05,'Color1':(0,0,0),'Color2':(1,1,1),'Mortar':(.5,.5,.5)}.items(): g.set(b.inputs[k],v)
    r=g.bw(b.outputs['Color']); wn=g.n('TexWhiteNoise',noise_dimensions='3D'); g.set(wn.inputs[0],g.vm('FLOOR',g.scalev(u,20))); r=wn.outputs[0]; cc=g.ramp(r,[(0,(.05,.30,.42)),(.35,(.10,.44,.55)),(.7,(.20,.58,.66)),(.93,(.36,.70,.74)),(1,(.55,.80,.80))]); cc=g.mix(b.outputs['Fac'],cc,(.55,.62,.60)); dep=g.sub(zt,s[2]); ab=g.comb(*[g.ma('EXPONENT',g.mul(dep,-k)) for k in(.72,.115,.06)]); cc=g.mix(1,cc,ab,'MULTIPLY'); under=g.smooth(s[2],zt-.02,zt+.01,1,0)
    uvc=g.comb(g.ma('DIVIDE',g.sub(s[0],lo[0]),hi[0]-lo[0]),g.ma('DIVIDE',g.sub(s[1],lo[1]),hi[1]-lo[1]),0); ti=g.n('TexImage',extension='EXTEND'); ti.image=bpy.data.images.load(cdir+'/caustic.png'); ti.image.colorspace_settings.name='Non-Color'; g.set(ti.inputs[0],uvc); ca=g.mul(g.ma('POWER',g.bw(ti.outputs[0]),2),4); wal=g.add(.55,g.mul(g.smooth(g.noise(g.comb(g.mul(g.add(s[0],s[1]),5),g.mul(s[2],2.2),0),1,3,dist=1.5),.5,.72),1.5)); ca=g.bw(g.mix(hor,wal,ca)); cc=g.mix(g.mul(under,.9),cc,g.scalev(cc,ca)); mos=g.done(g.pb(cc,.25,None,Specular_IOR_Level=.3))
    dk=m_paver('deck',(.50,.43,.33),(.62,.55,.43),.6,.6,(.22,.19,.15),lambda g:g.map(g.vm('MULTIPLY',g.pos(),(1,1,0)),1,0,(0,0,math.radians(28))),0,.62,.005,.22,damp=.75); nm.materials.clear(); nm.materials.append(dk); nm.materials.append(mos)
    for f in nm.polygons: q=f.center; f.use_smooth=False; f.material_index=int(q.z<zt+.0 and q.z>fl-.02 and not (f.normal.z>.5 and q.z>fl+.4) and bool(inpoly(np.array([[q.x-f.normal.x*-.05,q.y-f.normal.y*-.05]]),ol[:,:2])[0]))
    X,Y=np.meshgrid(np.arange(lo[0],hi[0],.075),np.arange(lo[1],hi[1],.075)); P=np.c_[X.ravel(),Y.ravel()]; P=P[inpoly(P,ctr+(ol[:,:2]-ctr)*.998)]; seg=np.concatenate([np.linspace(a,b,max(2,int(np.hypot(*(b-a))/.075)),endpoint=False) for a,b in zip(inner,np.roll(inner,-1,0))]); P=np.r_[P,seg]; D=Delaunay(P).simplices; cen=P[D].mean(1); D=D[inpoly(cen,inner)]; h,_,_=w(P[:,0],P[:,1]); q=P[D]; ar=(q[:,1,0]-q[:,0,0])*(q[:,2,1]-q[:,0,1])-(q[:,1,1]-q[:,0,1])*(q[:,2,0]-q[:,0,0]); D[ar<0]=D[ar<0][:,::-1]
    g=G('Water'); n=g.bump(g.noise(g.vm('MULTIPLY',g.pos(),(1,1,0)),7.5,4,.55,dist=.5),.16,.02); wt=g.pb((.93,.985,1),.0,n,Transmission_Weight=1,IOR=1.333); wm=g.done(g.mixs(g.lp('Is Shadow Ray'),wt,g.bsdf('Transparent',Color=(.86,.95,.97)))); mesh('Pool_Water',np.c_[P,zt+h],D,wm,c); return ol
def sink_terrain(V,ol,pad=1.75,z=4.6):
    d=np.full(len(V),1e9); A=ol[:,:2]; B=np.roll(A,-1,0)
    near=(V[:,0]>A[:,0].min()-4)&(V[:,0]<A[:,0].max()+4)&(V[:,1]>A[:,1].min()-4)&(V[:,1]<A[:,1].max()+4); i=np.where(near)[0]; P=V[i,:2]; m=np.full(len(i),1e9)
    for a,b in zip(A,B): t=np.clip(((P-a)@(b-a))/((b-a)@(b-a)+1e-12),0,1); m=np.minimum(m,np.linalg.norm(P-a-t[:,None]*(b-a),axis=1))
    k=i[inpoly(P,A)|(m<pad)]; V=V.copy(); V[k,2]=np.minimum(V[k,2],z); return V
def fountain(c,rng,ctr=(-39.75,36.75),z0=9.95,n=26000):
    """drops on ballistic arcs, stretched along their motion like a 1/125 s photograph"""
    t=rng.random(n)**.8; ring=rng.integers(0,3,n); v=np.array([4.4,3.6,2.4])[ring]*rng.normal(1,.035,n); el=np.radians(np.array([86,72,58])[ring]+rng.normal(0,2.2,n)); a=rng.random(n)*6.28; a=np.where(ring==0,a,np.round(a/(2*np.pi/18))*(2*np.pi/18)+rng.normal(0,.035,n)); T=t*(2*v*np.sin(el)/9.8+.22); r=v*np.cos(el)*T; z=z0+v*np.sin(el)*T-4.9*T*T; ok=z>7.7; vz=v*np.sin(el)-9.8*T; p=np.c_[ctr[0]+np.cos(a)*r,ctr[1]+np.sin(a)*r,z]+rng.normal(0,.012,(n,3)); d=np.c_[np.cos(a)*v*np.cos(el),np.sin(a)*v*np.cos(el),vz]; p,d=p[ok],d[ok]; s=np.linalg.norm(d,axis=1); d/=s[:,None]; L=s/125*rng.uniform(.7,1.6,len(s)); R=np.exp(rng.normal(np.log(.0042),.45,len(s))); u=np.cross(d,[.3,.2,.9]); u/=np.linalg.norm(u,axis=1)[:,None]; w=np.cross(d,u); th=np.arange(5)*2*np.pi/5
    ring_=lambda k,q:p[:,None]+d[:,None]*(L*k)[:,None,None]+(np.cos(th)[None,:,None]*u[:,None]+np.sin(th)[None,:,None]*w[:,None])*(R*q)[:,None,None]; V=np.concatenate([p[:,None]-d[:,None]*(L*.5+R)[:,None,None],ring_(-.35,1),ring_(.35,1),p[:,None]+d[:,None]*(L*.5+R)[:,None,None]],1); F=[(0,1+(i+1)%5,1+i) for i in range(5)]+[(11,6+i,6+(i+1)%5) for i in range(5)]; F4=[(1+i,1+(i+1)%5,6+(i+1)%5,6+i) for i in range(5)]; k=np.arange(len(p))[:,None,None]*12; g=G('spray'); m=g.done(g.mixs(.45,g.pb((1,1,1),.02,Transmission_Weight=1,IOR=1.333),g.adds(g.bsdf('Translucent',Color=(.85,.9,.95)),g.bsdf('Transparent',Color=(.3,.3,.3))))); return mesh('Spray',V.reshape(-1,3),[(np.array(F)[None]+k).reshape(-1,3),(np.array(F4)[None]+k).reshape(-1,4)],m,c)
