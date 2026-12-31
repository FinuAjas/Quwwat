"""The people of Mountain Courtyard. usage: cast.py group  -> cast_group.blend"""
from live_paths import *
import sys,time; from bl import *; import human as H, humanbl as B, drape as D
ONLY=sys.argv[2].split(',') if len(sys.argv)>2 else None
F=B.m_fabric; t0=time.time(); grp=sys.argv[1]; reset(); OUT=[]
Pz=H.Pose
def mir(k): return {a[:-1]+('R' if a[-1]=='L' else 'L') if a[-1] in 'LR' else a:v for a,v in k.items()}
ARMS=dict(down=dict(uaL=(.26,-1,.04),faL=(.12,-1,.24),uaR=(.25,-1,-.02),faR=(.12,-1,.20)),clasp=dict(uaL=(.32,-1,.12),faL=(-.62,-.42,.80),uaR=(.32,-1,.12),faR=(-.62,-.38,.84)),talk=dict(uaL=(.32,-1,.22),faL=(.12,.10,1),uaR=(.25,-1,-.02),faR=(.12,-1,.22)),phone=dict(uaR=(.26,-1,.30),faR=(-.42,.42,.80),uaL=(.26,-1,.02),faL=(.10,-1,.22)),wave=dict(uaL=(.9,.35,.25),faL=(.12,1,.18),uaR=(.25,-1,-.02),faR=(.12,-1,.2)),lead=dict(uaL=(.42,-1,.08),faL=(.30,-1,.16),uaR=(.25,-1,-.02),faR=(.12,-1,.2)),photo=dict(uaL=(.22,-.55,.85),faL=(-.36,.75,.70),uaR=(.22,-.55,.85),faR=(-.36,.75,.70)),swing=dict(uaL=(.27,-1,-.30),faL=(.12,-1,-.02),uaR=(.26,-1,.26),faR=(.06,-.92,.50)),lap=dict(uaL=(.24,-1,.30),faL=(-.12,-.28,1),uaR=(.24,-1,.30),faR=(-.12,-.22,1)),cross=dict(uaL=(.28,-1,.26),faL=(-1,.02,.62),uaR=(.28,-1,.20),faR=(-1,.16,.60)))
LEGS=dict(stand=dict(thL=(.10,-1,.07),shL=(.04,-1,-.05),thR=(.04,-1,.0),shR=(.02,-1,-.04)),wide=dict(thL=(.17,-1,.05),shL=(.08,-1,-.03),thR=(.12,-1,.0),shR=(.05,-1,-.04)),walk=dict(thL=(.03,-1,.40),shL=(.03,-1,.12),foL=-14,thR=(.03,-1,-.24),shR=(.02,-1,-.66),foR=24),short=dict(thL=(.03,-1,.22),shL=(.02,-1,.06),foL=-6,thR=(.03,-1,-.12),shR=(.02,-1,-.34),foR=12),sit=dict(thL=(.16,-.16,1),shL=(.03,-1,.02),thR=(.16,-.16,1),shR=(.05,-1,.10)))
def pose(arms,legs,out=1.,**k): return Pz(**{q:((v[0]*out,)+tuple(v[1:]) if v[0]>0 and v[1]<=-.9 else v) for q,v in ARMS[arms].items()},**LEGS[legs],**k)
def face(rng):
    n=[t for t in H.TM['targets'] if t.split('/')[0] in('head','nose','chin','mouth','forehead','cheek') and '/l-' not in t and '/r-' not in t]; return [(t,float(rng.uniform(.12,.42))) for t in rng.choice(n,9,replace=False) if 'age' not in t]
def smile(w): return [('expression/units/caucasian/mouth-corner-puller',w),('expression/units/caucasian/mouth-upward-retraction',w*.25)]
class Per(B.Person):
    def __init__(s,name,sex,ps,seed,tone='wheat',age='young',beard=0,sm=.35,**b): s.rng=np.random.default_rng(seed); s.tone=tone; s.age=age if age!='child' else 'young'; super().__init__(name,H.body(sex,age,extra=face(s.rng)+smile(sm),**b),ps,sex=sex,beard=beard); s.sh=None; s.sex=sex; s.over=None
    def head(s,hair=None,brow=None,tint=(.050,.036,.028),grey=0,shoe=None,st=None,low=False):
        if hair: h=B.cat('hair',hair); s.proxy(h['file'],B.m_hair(h['material']['diffuse'],tint,grey),sub=0)
        s.proxy(H.CAT['eyeMesh'],B.m_eye())
        for k,i in(('eyebrows',brow or ('eyebrow006' if s.sex=='male' else 'eyebrow010')),('eyelashes','eyelashes01')): e=B.cat(k,i); s.proxy(e['file'],B.m_alpha(e['material']['diffuse']),sub=0)
        if shoe: q=B.cat('shoes',shoe); s.proxy(q['file'],B.m_shoe(q['material'],st),filt=(lambda q,V:np.array([V[q.fv[a:a+n]][:,1].mean()*.1<.085 for a,n in zip(np.r_[0,np.cumsum(q.fs)[:-1]],q.fs)])) if low else None)
        return s
    def wear(s,o,tint=None,dye=False,above=None,**k):
        m=B.cat('outfits',o); f=None
        if above is not None: f=lambda q,V:np.array([V[q.fv[a:a+n]][:,1].mean()*.1>above for a,n in zip(np.r_[0,np.cumsum(q.fs)[:-1]],q.fs)])
        s.proxy(m['file'],B.m_cloth(m['material'],tint,dye,**k),filt=f); return s
    def shell(s,extra=None,pad=.17): s.sh=D.Shell(H.zup(s.V),pad=pad,extra=extra); return s.sh
    def cloth(s,v,f,m,uvs=1,uv=None): vv,ff=D.solid(v,f); s.raw(vv,[ff],D.cyl_uv(vv,uvs) if uv is None else np.r_[uv,uv],m)
    def waist(s): return D.joint(s,'spine05')[2]
    def salwar(s,m,ease=.022,hem=.092): _,v,f=D.robe(s,hem,shell=s.shell(),top=s.waist(),trousers=True,ease=ease); s.cloth(v,f,m); s.leg=(v,f); return s
    def robe(s,hem,m,edge=None,**k):
        leg=getattr(s,'leg',None); room=D.reach(s,hem,**k); sh=s.shell(leg,room) if leg or s.sh is None or room>.17 else s.sh; _,v,f=D.robe(s,hem,shell=sh,coll=[leg] if leg else None,**k); s.over=(v,f)
        vv,ff=D.solid(v,f); uv=D.cyl_uv(vv); lo,hi=vv[:,2].min(),vv[:,2].max(); uv[:,1]=(vv[:,2]-lo)/(hi-lo)*.94+.0 if edge else uv[:,1]; s.raw(vv,[ff],uv,m); return s
    def mundu(s,m,hem=.05): w=s.waist(); _,v,f=D.robe(s,hem,flare=.015,top=w+.05,skirt_ease=.022,ease=.022); s.cloth(v,f,m); return s
    def hijab(s,m,**k): _,v,f,uv=D.scarf(s,over=s.over,seed=int(s.rng.integers(99)),**k); s.cloth(v,f,m,uv=uv); return s
    def pallu(s,m,side=1,width=.30):
        sh=D.Shell(H.zup(s.V),extra=s.over); v,f=D.shawl(s,sh,side,ease=.016,width=width); s.cloth(v,f,m,uv=s.puv); return s
    def buttons(s,n=9,c=(.80,.56,.18)):
        from mathutils.bvhtree import BVHTree
        v,f=s.over; bv=BVHTree.FromPolygons(v.tolist(),f.tolist()); a=D.joint(s,'neck01')+[0,0,.0]; b=D.joint(s,'spine05'); 
        for t in np.linspace(.12,1.05,n):
            q=a+(b-a)*t; r=bv.ray_cast((q[0],q[1]-.6,q[2]),(0,1,0))
            if r[0] is None: continue
            import carbl; V,Fq=carbl.superell(np.array(r[0]),(.008,.005,.008),(1,1),(8,12)); s.raw(V,[Fq],np.zeros((len(V),2)),plain('brass',c,.25,metal=1))
    def save(s,hide=None): OUT.append(s.finish(B.m_skin(s.sex,s.age,*B.TONES[s.tone]),hide=hide)); print(s.name,round(time.time()-t0,1),flush=True)
cov=D.covered; SH=lambda c:tuple(c)
def saree(n,ps,seed,c,gold=(.62,.40,.11),tone='wheat',hair='elvs_reverse_french_braid_bun',**b):
    p=Per(n,'female',ps,seed,tone,**b).head(hair,shoe='shoes03',low=True); sit='s_' in n; p.robe(.035,F('silk'+n,c,None,'silk',rough=.42,sheen=.1,metal=gold),edge=True,flare=.045,sleeve=.42,neck=.0,ease=.010,seated=sit,fitted=True); p.pallu(F('pal'+n,tuple(x*.9 for x in c),None,'silk',rough=.40,sheen=.1,metal=gold)); p.save(cov(p,arms=False,low=-.12))
def abaya(n,ps,seed,c,sc,tone='wheat',flare=.07,**b): p=Per(n,'female',ps,seed,tone,**b).head(shoe='shoes03',low=True); p.robe(.03,F('ab'+n,c,rough=.72),flare=flare,sl_ease=.022,bell=.012,seated='s_' in n); p.hijab(F('hj'+n,sc,rough=.75)); p.save(cov(p,neck=True))
def kurta(n,ps,seed,c,c2,leg,sc=None,hair='long01',tone='wheat',hem=.42,**b):
    p=Per(n,'female',ps,seed,tone,**b).head(None if sc else hair,shoe='shoes03',low=True); p.salwar(F('sl'+n,leg)); p.robe(hem,F('ku'+n,c,c2,'print' if c2 else 'plain'),flare=.10,sleeve=.86,seated='s_' in n); 
    if sc: p.hijab(F('hj'+n,sc,rough=.75),front=.22,side=.18,back=.19)
    p.save(cov(p,arms=False,neck=bool(sc)))

ARMS.update(chain=dict(uaL=(.62,-.50,.60),faL=(.02,1,.06),uaR=(.62,-.50,.60),faR=(.02,1,.06)),up=dict(uaL=(.50,.85,.10),faL=(.22,1,.08),uaR=(.50,.85,.10),faR=(.30,1,.12)),handle=dict(uaL=(.14,-.62,.75),faL=(-.10,-.12,1),uaR=(.14,-.62,.75),faR=(-.10,-.12,1)),runs=dict(uaL=(.16,-1,-.55),faL=(-.05,-.10,1),uaR=(.16,-1,.40),faR=(-.18,.40,1)),push=dict(uaL=(.14,-.50,.85),faL=(-.02,.10,1),uaR=(.14,-.50,.85),faR=(-.02,.16,1)),reach=dict(uaL=(.26,-1,.02),faL=(.12,-1,.2),uaR=(.10,.95,.25),faR=(.0,1,.10)),clapA=dict(uaL=(.30,-1,.46),faL=(-.22,.50,.95),uaR=(.30,-1,.46),faR=(-.22,.56,.95)),clapB=dict(uaL=(.22,-1,.46),faL=(-.60,.46,.80),uaR=(.22,-1,.46),faR=(-.60,.52,.80)),seat=dict(uaL=(.36,-1,-.10),faL=(.16,-1,.10),uaR=(.36,-1,-.10),faR=(.16,-1,.10)))
LEGS.update(swing=dict(thL=(.10,-.08,1),shL=(.03,-.80,.60),thR=(.10,-.08,1),shR=(.04,-.86,.50)),slide=dict(thL=(.12,-.42,1),shL=(.05,-.46,1),thR=(.14,-.40,1),shR=(.05,-.48,1)),ride=dict(thL=(.55,-.42,.72),shL=(.08,-1,-.10),thR=(.55,-.42,.72),shR=(.08,-1,-.10)),run=dict(thL=(.03,-.72,.70),shL=(.02,-1,-.28),foL=-6,thR=(.03,-1,-.34),shR=(.02,-.50,-.86),foR=30))
FIST=dict(curl=(68,68)); OPEN=dict(curl=(6,6))
def boy(n,ps,seed,tint,hair='short02',tone='brown',h=.3,outfit='male_casualsuit04',shoe='shoes04'): p=Per(n,'male',ps,seed,tone,'child',beard=0,height=h,weight=.5).head(hair,shoe=shoe).wear(outfit,tint,True); p.save()
def girl(n,ps,seed,c,c2,leg,tone='wheat',h=.25,hair='ponytail01',seated=False): p=Per(n,'female',ps,seed,tone,'child',height=h,weight=.5).head(hair,shoe='shoes02'); p.salwar(F('sl'+n,leg),ease=.014,hem=.10); p.robe(.22 if seated else .42,F('frock'+n,c,c2,'print',scale=1.4),flare=.26 if seated else .36,sleeve=.45,seated=seated,smooth=True); p.save(cov(p,arms=False))
if grp=='la': boy('k_swing_b',pose('chain','swing',neck=(-6,0,8),spine=(-7,0,0),**FIST),81,(.95,.35,.25)); boy('k_slide',pose('up','slide',neck=(10,0,0),spine=(-20,0,0),**OPEN),82,(.35,.62,.95),tone='wheat',h=.24); boy('k_ride_b',pose('handle','ride',neck=(-6,0,-10),spine=(4,0,0),**FIST),83,(.95,.80,.25),h=.12); boy('k_run_b',pose('runs','run',neck=(-10,0,6),spine=(10,0,0),curl=(50,50)),84,(.30,.80,.45),h=.38); boy('k_sit_b',pose('seat','swing',neck=(-4,0,-14)),94,(.62,.82,.98),h=.22,tone='wheat'); boy('k_cheer_b',pose('up','wide',neck=(-14,0,8),**OPEN),85,(1.,.55,.20),h=.3,tone='wheat')
if grp=='lb': girl('k_swing_g',pose('chain','swing',neck=(-6,0,-8),spine=(-7,0,0),**FIST),86,(.62,.05,.20),(.85,.70,.60),(.70,.62,.55),seated=True); girl('k_ride_g',pose('handle','ride',neck=(-4,0,12),spine=(4,0,0),**FIST),87,(.05,.30,.42),(.85,.80,.65),(.72,.70,.66),h=.14,seated=True)
if grp=='lc': girl('k_run_g',pose('runs','run',neck=(-8,0,-8),spine=(8,0,0),curl=(50,50)),88,(.70,.42,.04),(.80,.20,.12),(.62,.12,.10),h=.32); girl('k_sit_g',pose('seat','swing',neck=(-4,0,14)),89,(.30,.10,.42),(.85,.75,.80),(.70,.66,.62),seated=True); girl('k_cheer_g',pose('up','stand',neck=(-12,0,-8),**OPEN),90,(.75,.62,.05),(.10,.35,.30),(.60,.56,.50),h=.28)
if grp=='lh': girl('girl',pose('down','short',2.3,neck=(-6,0,-12)),33,(.72,.30,.045),(.85,.75,.55),(.75,.70,.62),h=.2)   # the girl of the mockups with smoother cuffs and hem
if grp=='ld': kurta('w_push',pose('push','short',1.3,neck=(4,0,0),**OPEN),91,(.10,.22,.10),(.70,.55,.20),(.66,.60,.48),(.44,.20,.22),height=.5); kurta('w_hold',pose('lead','stand',1.3,neck=(14,0,18)),92,(.42,.09,.05),None,(.60,.52,.40),(.62,.56,.46),height=.52); boy('k_reach',pose('reach','short',neck=(-16,0,-8)),93,(.55,.75,1.),h=.0)
def clap(n,f): # two copies of one person, hands apart and hands together
    for k in 'AB': f(n+k,pose('clap'+k,'sit',neck=(0,0,6 if n[-1] in '13' else -8),spine=(4,0,0),**OPEN))
if grp=='le':
    def c1(n,ps): p=Per(n,'male',ps,51,'brown',beard=.8,weight=.6).head('short01',shoe='shoes03',low=True).wear('male_casualsuit01'); p.save()
    def c2(n,ps): p=Per(n,'male',ps,52,'dark',beard=.9,weight=.55).head('short02',shoe='shoes05').wear('male_casualsuit03',(.62,.72,1.0)); p.save()
    clap('c_m1',c1); clap('c_m2',c2)
if grp=='lf': clap('c_f1',lambda n,ps: abaya(n,ps,61,(.012,.013,.02),(.52,.42,.30),flare=.03))
if grp=='lg': clap('c_f4',lambda n,ps: kurta(n,ps,64,(.03,.10,.30),(.75,.70,.60),(.60,.58,.52),(.55,.60,.62),hem=.50))
for m in OUT: m.use_fake_user=True
bpy.data.libraries.write(f'cast_{grp}.blend',set(OUT)); print('SAVED',grp,[m.name for m in OUT],round(time.time()-t0,1))
