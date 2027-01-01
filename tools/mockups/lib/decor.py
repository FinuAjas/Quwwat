"""wedding flowers, fabric, string lights, brass lamps, planters, and re-coloured guests"""
from bl import *; import colorsys
from carbl import tube
def lathe(P,n=40):
    P=np.array(P,float); a=np.arange(n)*2*np.pi/n; V=np.stack([P[:,None,0]*np.cos(a),P[:,None,0]*np.sin(a),np.repeat(P[:,1:2],n,1)],-1).reshape(-1,3); F=[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(P)-1) for j in range(n)]; return V,np.array(F)
def marigold(name,stops,r=.034,n=110,seed=0):
    R=np.random.default_rng(seed); V=[];F=[]; g=(1+5**.5)/2
    for i in range(n):
        z=1-2*(i+.5)/n; t=2*np.pi*i/g; d=np.array([np.sqrt(1-z*z)*np.cos(t),np.sqrt(1-z*z)*np.sin(t),z]); a=np.cross(d,[.3,.5,.81]); a/=np.linalg.norm(a); b=np.cross(d,a); th=R.uniform(0,6.28); a,b=a*np.cos(th)+b*np.sin(th),b*np.cos(th)-a*np.sin(th); w=r*.36; L=r*R.uniform(.86,1.1); k=len(V)
        V+=[d*r*.45-a*w*.5,d*r*.45+a*w*.5,d*L-a*w+b*r*.10,d*L+a*w+b*r*.10,d*L*1.04+b*r*.26]; F+=[(k,k+1,k+3),(k,k+3,k+2),(k+2,k+3,k+4)]
    G_=G('mg_'+name); c=G_.ramp(G_.rnd(),stops,'CONSTANT'); c=G_.mix(G_.mul(G_.noise(G_.tc('Object'),60,2),.5),c,(1,1,1),'OVERLAY'); m=G_.done(G_.mixs(.35,G_.pb(c,.6),G_.bsdf('Translucent',Color=c))); return mesh_data(name,V,np.array(F),mats=[m],smooth=False)
def silk(name,c,rough=.38,trans=.35): g=G(name); n=g.bump(g.noise(g.tc('Object'),220,2),.08,.0006); return g.done(g.mixs(trans,g.pb(c,rough,n,Sheen_Weight=.25),g.bsdf('Translucent',Color=tuple(min(1,x*1.1) for x in c))))
def grid(P):
    a,b=P.shape[:2]; i=np.arange((a-1)*b).reshape(a-1,b)[:,:-1].ravel(); return P.reshape(-1,3),np.c_[i,i+1,i+b+1,i+b]
def glow(name,c,e): g=G(name); return g.done(g.emit(c,e))
def bulbs(w,A,B,sag,step=.42,e=26.,r=.024,c=(1,.62,.27),cn='lights'):
    """catenary of warm bulbs between two points"""
    A,B=np.array(A,float),np.array(B,float); L=np.linalg.norm(B-A); t=np.linspace(0,1,int(L/.12)+2); P=A+(B-A)*t[:,None]; P[:,2]-=sag*4*t*(1-t); V,F=tube(P,.0035,5,False); cc=col(cn); mesh('wire',V,F,cached('wire',lambda:plain('wire',(.012,.012,.012),.6)),cc); t=np.arange(step*.5,L,step)/L; Q=A+(B-A)*t[:,None]; Q[:,2]-=sag*4*t*(1-t)+.045
    me=cached(('bulb',r,e),lambda:(lambda v,f:mesh_data('bulb',v,f,mats=[glow('bulb',c,e)]))(*lathe([(.0001,-r),(r*.6,-r*.8),(r,-r*.1),(r*.8,r*.6),(r*.42,r*1.3),(r*.40,r*1.9),(.0001,r*1.9)],12))); instances('bulb',me,np.array([np.array(Matrix.Translation(q.tolist())) for q in Q]),cc)
_c={}
def cached(k,f):
    if k not in _c: _c[k]=f()
    return _c[k]
def lamp(): 
    """tall brass oil lamp"""
    P=[(0,0),(.17,0),(.175,.012),(.10,.035),(.05,.06),(.032,.10),(.05,.13),(.03,.16),(.024,.30),(.045,.33),(.022,.36),(.020,.62),(.042,.65),(.022,.68),(.022,.84),(.05,.86),(.135,.885),(.140,.90),(.10,.895),(.03,.89),(.018,.95),(.030,.98),(.010,1.05),(0,1.06)]; V,F=lathe(P,48); b=plain('brass',(.78,.50,.16),.18,metal=1); fl=glow('flame',(1,.50,.13),70); v2=[];f2=[]; n=0; v0,f0=lathe([(0,0),(.007,.008),(.009,.018),(.005,.034),(0,.050)],10)
    for i in range(5): a=i*2*np.pi/5; v2.append(v0+[.135*np.cos(a),.135*np.sin(a),.90]); f2.append(f0+n+len(V)); n+=len(v0)
    return mesh_data('lamp',np.r_[V,np.concatenate(v2)],np.r_[F,np.concatenate(f2)],mats=[b,fl],midx=np.r_[np.zeros(len(F),int),np.ones(sum(map(len,f2)),int)])
def pot(c=(.62,.58,.52),r=.27,h=.48):
    """a planter, filled with earth: a low mound of crumbs with points of its own, so that it meets the wall in a sharp edge"""
    from scipy.spatial import Delaunay
    V,F=lathe([(0,0),(r*.68,0),(r*.72,.01),(r*.98,h*.92),(r*1.08,h*.94),(r*1.08,h),(r*.95,h),(r*.92,h*.84)],56); R=np.random.default_rng(3); n,m=620,48; d=np.r_[np.sqrt((np.arange(n)+.5)/n)*r*.90,np.full(m,r*.93)]; a=np.r_[np.arange(n)*2.39996,np.arange(m)*2*np.pi/m]
    E=np.c_[d*np.cos(a),d*np.sin(a)]; E[:n]+=R.normal(0,.004,(n,2)); E=np.c_[E,h*.885+.030*(1-(d/(r*.93))**2)+R.normal(0,.005,n+m)*(d<r*.9)]; K=Delaunay(E[:,:2]).simplices; u,w=E[K[:,1]]-E[K[:,0]],E[K[:,2]]-E[K[:,0]]; K=np.where((u[:,0]*w[:,1]-u[:,1]*w[:,0]>0)[:,None],K,K[:,::-1])
    g=G('pot'); p=g.tc('Object'); wall=g.done(g.pb(g.mix(g.smooth(g.noise(p,5,6,.7),.45,.7),c,tuple(x*.6 for x in c)),.75,g.bump(g.noise(p,60,4),.3,.003))); g=G('soil'); p=g.tc('Object'); q=g.mix(g.smooth(g.noise(p,26,4,.7),.35,.65),(.022,.013,.008),(.060,.038,.022)); soil=g.done(g.pb(g.mix(g.smooth(g.noise(p,90,2),.60,.68),q,(.15,.10,.060)),.95))  # dark earth with lighter crumbs and bits of bark
    return mesh_data('pot',np.r_[V,E],[F,K+len(V)],mats=[wall,soil],midx=np.r_[np.zeros(len(F),int),np.ones(len(K),int)])
def dress(me,rng,shirts=((1,1,1),(.55,.72,1.),(1,.86,.62),(.62,.85,.70),(1.,.66,.62),(.50,.52,.60),(.78,.66,1.)),scarves=((.60,.52,.42),(.27,.38,.26),(.30,.40,.42),(.62,.60,.56),(.42,.24,.34),(.62,.50,.22),(.10,.20,.24)),robes=((.010,.011,.016),(.030,.045,.085),(.085,.022,.034),(.028,.065,.050),(.12,.085,.065),(.055,.050,.055))):
    """same person, another outfit"""
    n=me.copy()
    for i,m in enumerate(n.materials):
        b=m.name.split('.')[0]; 
        if b.startswith(('ab','hj','sl')) or b=='cloth' or b.startswith(('silk','pal','ku','frock','sher')): 
            q=m.copy(); n.materials[i]=q; t=q.node_tree; pb=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED'); s=pb.inputs['Base Color']
            if b.startswith('ab'): s.default_value=(*robes[rng.integers(len(robes))],1)
            elif b.startswith('hj'): s.default_value=(*scarves[rng.integers(len(scarves))],1)
            elif b.startswith('sl'): pass
            elif s.is_linked:
                src=s.links[0].from_socket; h=t.nodes.new('ShaderNodeHueSaturation'); h.inputs['Hue'].default_value=(.5+rng.uniform(-.5,.5)) if b!='cloth' else .5+rng.uniform(-.06,.06); h.inputs['Saturation'].default_value=rng.uniform(.75,1.1); h.inputs['Value'].default_value=rng.uniform(.75,1.2); t.links.new(src,h.inputs['Color']); x=t.nodes.new('ShaderNodeMixRGB'); x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[2].default_value=(*(shirts[rng.integers(len(shirts))] if b=='cloth' else (1,1,1)),1); t.links.new(h.outputs[0],x.inputs[1]); t.links.new(x.outputs[0],s)
    return n
