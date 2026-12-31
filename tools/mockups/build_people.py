"""The people of Mountain Courtyard. usage: build_people.py group  -> cast_group.blend"""
import sys,time; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; from bl import *; import human as H, humanbl as B, drape as D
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
if grp=='g1':
    p=Per('m_shirt','male',pose('swing','walk',neck=(2,0,8)),11,'brown',beard=.85,muscle=.55,weight=.55).head('short01',shoe='shoes06').wear('male_casualsuit01'); p.save()
    p=Per('m_mundu','male',pose('down','stand',neck=(0,0,-14),spine=(0,3,0)),12,'brown',beard=.8,muscle=.55,weight=.62,height=.6).head('short02',shoe='shoes03',low=True); p.wear('male_casualsuit01',(1.5,1.55,1.62),True,above=p.waist()-.09); p.mundu(F('mundu',(.80,.79,.74),(.62,.42,.12),rough=.85)); p.save()
    p=Per('m_old','male',pose('clasp','stand',neck=(4,0,10)),13,'wheat','old',beard=.0,weight=.6,height=.45).head('short04',tint=(.30,.29,.28),grey=.6,shoe='shoes03',low=True); p.salwar(F('slold',(.78,.77,.72)),hem=.06); p.robe(.40,F('kuold',(.80,.79,.75),rough=.85),flare=.05,sleeve=1.0); p.save(cov(p))
    abaya('f_abaya_walk',pose('swing','short',1.55,neck=(0,0,12)),14,(.010,.011,.016),(.40,.21,.18),height=.55,weight=.55)
if grp=='g2':
    kurta('f_kurta',pose('talk','stand',1.5,neck=(0,6,-16)),21,(.050,.19,.18),(.62,.40,.10),(.70,.62,.45),height=.55)
    kurta('f_kurta_h',pose('phone','stand',1.6,neck=(18,0,-6)),22,(.36,.045,.10),None,(.62,.55,.45),(.60,.52,.42),tone='fair',height=.5)
    p=Per('m_stripe','male',pose('talk','wide',neck=(0,-4,18)),23,'brown',beard=.95,muscle=.6,weight=.55,height=.62).head('short02',shoe='shoes05').wear('male_casualsuit03'); p.save()
    p=Per('m_tee','male',pose('phone','wide',neck=(20,0,-8)),24,'dark',beard=.5,muscle=.6,height=.6).head('short04',shoe='shoes04').wear('male_casualsuit06',(.95,.95,1.0)); p.save()
    p=Per('boy','male',pose('lead','walk',neck=(-4,0,10)),25,'brown','child',beard=0,height=.3,weight=.5).head('short02',shoe='shoes04').wear('male_casualsuit04',(.95,.62,.25),True); p.save()
if grp=='g3':
    p=Per('groom','male',pose('down','stand',1.25,neck=(0,0,-10)),31,'wheat',beard=.95,muscle=.6,weight=.52,height=.58).head('short01',shoe='shoes03',low=True,st=(.9,.6,.35)); p.salwar(F('slgr',(.72,.66,.52)),ease=.016,hem=.06); p.robe(.44,F('sher',(.74,.64,.47),(.60,.42,.16),'silk',rough=.5,sheen=.1),edge=True,flare=.035,sleeve=1.0,ease=.013,neck=.055); p.buttons(); p.save(cov(p))
    p=Per('bride','female',pose('clasp','stand',neck=(6,0,10)),32,'fair',height=.55,weight=.45).head(shoe=None); p.robe(.005,F('lehe',(.30,.010,.016),(.62,.36,.08),'silk',rough=.45,sheen=.1),edge=True,flare=.30,sleeve=1.0,sl_ease=.012,ease=.009,frames=40); p.hijab(F('veil',(.40,.016,.020),(.66,.42,.12),'silk',rough=.5,sheen=.1),front=.25,side=.21,back=.60); p.save(cov(p,neck=True))
    p=Per('girl','female',pose('down','short',2.3,neck=(-6,0,-12)),33,'wheat','child',height=.2,weight=.5).head('ponytail01',shoe='shoes02'); p.salwar(F('slgi',(.75,.70,.62)),ease=.014,hem=.10); p.robe(.42,F('frock',(.72,.30,.045),(.85,.75,.55),'print',scale=1.4),flare=.36,sleeve=.45); p.save(cov(p,arms=False))
    p=Per('m_suit','male',pose('clasp','wide',neck=(0,0,14)),34,'brown',beard=.9,muscle=.58,weight=.6,height=.6).head('short02',shoe='shoes03').wear('male_elegantsuit01'); p.save()
if grp=='g4':
    saree('f_saree1',pose('clasp','stand',neck=(0,0,-14)),41,(.020,.16,.075),height=.52,weight=.6); saree('f_saree2',pose('talk','short',1.45,neck=(0,4,16)),42,(.36,.05,.16),tone='brown',hair='elvs_french_braid_variation',height=.5,weight=.55)
    abaya('f_abaya2',pose('phone','stand',1.6,neck=(8,0,12)),43,(.060,.075,.11),(.50,.47,.42),tone='fair',height=.6,weight=.5)
if grp=='g5':
    p=Per('m_photo','male',pose('photo','wide',neck=(4,0,0),spine=(3,0,0)),71,'brown',beard=.7,muscle=.55,weight=.55,height=.6).head('short02',shoe='shoes05').wear('male_casualsuit03',(.80,.90,1.0)); import carbl
    w=(D.joint(p,'finger2-1.L')+D.joint(p,'finger2-1.R'))/2+np.array([0,-.035,.0]); blk=plain('camera',(.012,.012,.013),.45); gl=plain('lens',(.01,.012,.03),.03,Coat_Weight=1.)
    for q,s,e in(((0,.004,0),(.070,.022,.044),(.13,.13)),((0,.0,.052),(.022,.022,.015),(.3,.3)),((-.056,-.012,-.004),(.017,.032,.042),(.3,.35)),((0,.026,.047),(.015,.006,.011),(.3,.3)),((.036,.002,.047),(.012,.012,.006),(.2,1.))): V,Fq=carbl.superell(w+np.array(q),s,e,(16,28)); p.raw(V,[Fq],np.zeros((len(V),2)),blk)
    a=np.linspace(0,2*np.pi,33)[:-1]; R=[(.0,.0),(.036,.0),(.036,-.045),(.041,-.047),(.041,-.095),(.036,-.097),(.033,-.090),(.0,-.086)]; V=np.array([[r*np.cos(t),y,r*np.sin(t)] for r,y in R for t in a])+w; Fq=np.array([(i*32+j,i*32+(j+1)%32,(i+1)*32+(j+1)%32,(i+1)*32+j) for i in range(7) for j in range(32)]); p.raw(V,[Fq[:192]],np.zeros((len(V),2)),blk); p.raw(V,[Fq[192:]],np.zeros((len(V),2)),gl); V,Fq=carbl.superell(w+np.array([.0,.0265,-.006]),(.036,.0018,.026),(.1,.1),(16,28)); p.raw(V,[Fq],np.zeros((len(V),2)),gl); p.save()
if grp=='s1':
    p=Per('s_m1','male',pose('lap','sit',neck=(0,0,-8),spine=(4,0,0)),51,'brown',beard=.8,weight=.6).head('short01',shoe='shoes03',low=True).wear('male_casualsuit01'); p.save()
    p=Per('s_m2','male',pose('lap','sit',neck=(4,0,10),spine=(8,0,0)),52,'dark',beard=.9,weight=.55).head('short02',shoe='shoes05').wear('male_casualsuit03',(.62,.72,1.0)); p.save()
    p=Per('s_m3','male',pose('cross','sit',neck=(0,4,4),spine=(-4,0,0)),53,'wheat',beard=.95,weight=.6).head('short04',shoe='shoes03').wear('male_elegantsuit01'); p.save()
    p=Per('s_boy','male',pose('lap','sit',neck=(-4,0,12)),54,'brown','child',height=.3).head('short02',shoe='shoes04').wear('male_casualsuit04',(.35,.75,.95),True); p.save()
if grp=='s2':
    abaya('s_f1',pose('lap','sit',neck=(0,0,8)),61,(.012,.013,.02),(.52,.42,.30),flare=.03); saree('s_f2',pose('lap','sit',neck=(2,0,-10)),62,(.42,.17,.02),tone='brown'); 
if grp=='s3':
    abaya('s_f3',pose('lap','sit',neck=(4,0,-6),spine=(5,0,0)),63,(.10,.035,.055),(.62,.45,.42),tone='fair',flare=.03); kurta('s_f4',pose('lap','sit',neck=(0,3,10)),64,(.03,.10,.30),(.75,.70,.60),(.60,.58,.52),(.55,.60,.62),hem=.50)
for m in OUT: m.use_fake_user=True
bpy.data.libraries.write(f'{S}/cast_{grp}.blend',set(OUT)); print('SAVED',grp,[m.name for m in OUT],round(time.time()-t0,1))
