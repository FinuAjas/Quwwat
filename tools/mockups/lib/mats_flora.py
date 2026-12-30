from bl import *
def leaf_mat(name,stops,trans=(.17,.30,.035),rough=.36,tw=.36,vein=1.0,ivar=.035,spec=.5,back=(.09,.13,.05),vbands=11,sat=1.0):
    g=G(name); r=g.attr('r'); ir=g.rnd(); c=g.ramp(r,stops); c=g.hsv(c,g.add(g.mul(g.sub(ir,.5),ivar),.5),sat,g.rng(ir,0,1,.78,1.22))
    u=g.sep(g.uv()); d=g.ma('ABSOLUTE',g.sub(u[0],.5)); mid=g.smooth(d,.0,.045,1,0); side=g.ma('SINE',g.mul(g.sub(g.mul(u[1],vbands),g.mul(d,9)),6.283)); sv=g.smooth(side,.72,1.0); v=g.ma('MAXIMUM',mid,g.mul(sv,.45))
    c=g.mix(g.mul(v,.28*vein),c,(.30,.38,.12)); bf=g.geo('Backfacing'); c2=g.mix(bf,c,g.mix(.55,c,back))
    n=g.bump(g.mul(v,-1),.25*vein,.004); p=g.pb(c2,g.mix(bf,rough,.6),n,Specular_IOR_Level=spec); t=g.bsdf('Translucent',Color=g.mix(.35,trans,g.mix(.5,c,trans,'MULTIPLY')),Normal=n); return g.done(g.mixs(tw,p,t))
def bark_mat(name,tex='bark_brown_02_2k_jpg/bark_brown_02',tint=(1,1,1),scale=(1,.55),path=None,bumpd=.02,moss=.35,dark=1):
    g=G(name); u=g.uv(); base=path or f'{TEX}/{tex}_diff_2k.jpg'; c=g.tex(base,u,(*scale,1)); c=g.mix(1,c,tint,'MULTIPLY'); c=g.hsv(c,.5,.75,dark)
    if path: h=g.bw(c)
    else: h=g.tex(f'{TEX}/{tex}_disp_2k.jpg',u,(*scale,1),data=True)
    nzs=g.sep(g.geo('Normal'))[1]; ms=g.mul(g.smooth(g.noise(g.pos(),1.7,5,.65),.48,.68),moss); c=g.mix(ms,c,(.055,.075,.02)); c=g.mix(g.smooth(g.noise(g.pos(),4.5,6,.7),.60,.72,0,.45),c,(.30,.31,.27))
    return g.done(g.pb(c,.88,g.bump(h,.9,bumpd),Specular_IOR_Level=.25))
def palm_trunk(name,c1=(.20,.17,.135),c2=(.10,.083,.065),ring=6.0,green=0):
    g=G(name); u=g.uv(); s=g.sep(u); rings=g.ma('PINGPONG',g.add(g.mul(s[1],ring),g.mul(g.noise(u,3,3),.22)),1.0); fib=g.noise(g.map(u,(60,3,1)),1,4,.7); c=g.mix(g.smooth(rings,.05,.5),c2,c1); c=g.mix(g.mul(fib,.55),c,c2); c=g.mix(g.smooth(g.noise(g.pos(),2.2,6,.7),.52,.68,0,.55),c,(.33,.33,.29))
    if green: c=g.mix(green,c,(.12,.20,.05))
    h=g.add(g.mul(rings,.6),g.mul(fib,.4)); return g.done(g.pb(c,.85,g.bump(h,.7,.02),Specular_IOR_Level=.3))
GR=[(0,(.105,.175,.024)),(.28,(.052,.112,.017)),(.72,(.030,.075,.013)),(.955,(.026,.062,.012)),(1,(.24,.17,.03))]
def library():
    m={}
    m['bark']=bark_mat('bark',dark=.8); m['bark2']=bark_mat('bark2',path=EZ+'/lib/assets/bark/willow_color_1k.jpg',scale=(1,.6),dark=.7,moss=.5)
    m['mango']=leaf_mat('mango',GR); m['jack']=leaf_mat('jack',[(0,(.12,.19,.028)),(.35,(.062,.128,.020)),(1,(.034,.083,.016))],trans=(.20,.33,.04),rough=.32)
    m['rain']=leaf_mat('rain',[(0,(.15,.215,.04)),(.4,(.082,.150,.026)),(1,(.045,.100,.018))],trans=(.24,.36,.05),rough=.45,vein=.6)
    m['teak']=leaf_mat('teak',[(0,(.17,.21,.045)),(.5,(.10,.145,.030)),(.9,(.075,.11,.025)),(1,(.20,.15,.05))],trans=(.26,.33,.06),rough=.55)
    m['ashoka']=leaf_mat('ashoka',[(0,(.09,.17,.024)),(.5,(.034,.092,.015)),(1,(.020,.062,.011))],rough=.28)
    pst=[(0,(.13,.20,.022)),(.3,(.070,.130,.016)),(.62,(.055,.100,.014)),(.8,(.16,.145,.025)),(.95,(.22,.145,.055)),(1,(.17,.105,.045))]
    m['cocoleaf']=leaf_mat('cocoleaf',pst,trans=(.26,.34,.04),rough=.30,tw=.30,vein=.7,vbands=0); m['cocostem']=plain('cocostem',(.23,.22,.05),.45); m['cocotrunk']=palm_trunk('cocotrunk'); 
    g=G('nut'); m['nut']=g.done(g.pb(g.ramp(g.attr('r'),[(0,(.13,.19,.03)),(.55,(.26,.20,.035)),(1,(.20,.10,.03))]),.4,g.bump(g.noise(g.tc(),18),.2,.01)))
    m['arecaleaf']=leaf_mat('arecaleaf',[(0,(.10,.19,.025)),(.4,(.055,.125,.018)),(1,(.10,.13,.02))],trans=(.22,.34,.04),rough=.3,tw=.3,vbands=0); m['arecatrunk']=palm_trunk('arecatrunk',(.24,.235,.17),(.15,.14,.09),5.0,.25); m['arecashaft']=plain('arecashaft',(.10,.19,.045),.3)
    m['bananaleaf']=leaf_mat('bananaleaf',[(0,(.15,.27,.03)),(.45,(.085,.185,.022)),(1,(.20,.18,.03))],trans=(.30,.46,.04),rough=.28,tw=.42,vbands=60,vein=.8); m['bananastem']=plain('bananastem',(.17,.19,.05),.45)
    m['hedge']=leaf_mat('hedge',[(0,(.12,.21,.022)),(.35,(.052,.125,.016)),(1,(.026,.076,.012))],rough=.42,vein=.5,spec=.3)
    m['shrub']=leaf_mat('shrub',[(0,(.10,.17,.03)),(.4,(.045,.10,.018)),(1,(.028,.070,.014))],rough=.48,spec=.3)
    m['croton']=leaf_mat('croton',[(0,(.33,.20,.015)),(.3,(.30,.055,.015)),(.6,(.10,.10,.015)),(1,(.05,.085,.015))],trans=(.35,.15,.03),rough=.3)
    def petal(n,a,b): g=G(n); r=g.attr('r'); c=g.mix(r,a,b); return g.done(g.mixs(.4,g.pb(c,.55),g.bsdf('Translucent',Color=c)))
    m['bougain']=petal('bougain',(.50,.015,.17),(.62,.06,.30)); m['ixora']=petal('ixora',(.62,.055,.012),(.70,.16,.015)); m['marigold']=petal('marigold',(.75,.25,.008),(.80,.42,.01)); m['white']=petal('white',(.72,.70,.62),(.78,.74,.66)); m['flame']=petal('flame',(.62,.035,.008),(.72,.10,.012))
    m['lawn']=leaf_mat('lawn',[(0,(.105,.170,.022)),(.5,(.062,.122,.018)),(.93,(.050,.095,.016)),(1,(.20,.17,.06))],trans=(.21,.34,.04),rough=.42,vein=0,tw=.34,ivar=.02)
    m['wild']=leaf_mat('wild',[(0,(.13,.185,.03)),(.5,(.085,.13,.024)),(.8,(.12,.125,.035)),(1,(.27,.21,.09))],trans=(.25,.33,.06),rough=.5,vein=0,ivar=.03); m['seed']=plain('seed',(.32,.25,.13),.8)
    m['fern']=leaf_mat('fern',[(0,(.12,.215,.028)),(.6,(.062,.135,.018)),(1,(.13,.12,.03))],trans=(.22,.36,.04),rough=.45,vein=.4); m['fernstem']=plain('fernstem',(.10,.09,.03),.6)
    return m
def plants(which=None):
    """name -> (generator, [materials by slot])"""
    import flora as f; B=f.broadleaf
    D=dict(
     mangoA=(lambda:B(11,10,10,.20,11,'dome','lance',.19,.058,10,5200,D=.25,thin=.0165,twigs=3),['bark','mango']), mangoB=(lambda:B(12,9,8.4,.22,9,'dome','lance',.19,.056,10,4600,D=.23,thin=.0165,twigs=3),['bark2','mango']), mangoC=(lambda:B(13,12,12.5,.20,14,'dome','lance',.20,.062,10,6200,D=.29,thin=.0165,twigs=3,tl=(.26,.6)),['bark','mango']),
     jackA=(lambda:B(21,11,8.0,.20,9,'tall','ellip',.145,.080,10,5000,D=.25,thin=.0165,twigs=3),['bark2','jack']), jackB=(lambda:B(22,13,9.4,.24,10,'tall','ellip',.15,.085,10,5600,D=.28,thin=.0165,twigs=3,tl=(.25,.58)),['bark','jack']),
     teakA=(lambda:B(31,14,8.5,.30,9,'tall','ellip',.29,.18,6,4600,D=.29,thin=.0165,droop=.7,twigs=2,tl=(.25,.6)),['bark2','teak']),
     rainA=(lambda:B(41,12,16,.30,20,'umbrella','ellip',.10,.048,12,7000,D=.29,thin=.0165,droop=.3,twigs=3,tl=(.26,.6)),['bark','rain']), rainB=(lambda:B(42,10,13,.30,16,'umbrella','ellip',.10,.048,12,6000,D=.26,thin=.0165,droop=.3,twigs=3),['bark2','rain']),
     ashoka=(lambda:B(51,12,3.4,.05,10,'tall','lance',.22,.042,12,3600,D=.20,thin=.0165,droop=1.6,twigs=3,tl=(.25,.55)),['bark2','ashoka']),
     cocoA=(lambda:f.coconut(1,12),['cocotrunk','cocoleaf','cocostem','nut']), cocoB=(lambda:f.coconut(2,13.5,24,4.8),['cocotrunk','cocoleaf','cocostem','nut']), cocoC=(lambda:f.coconut(3,10,27,4.5),['cocotrunk','cocoleaf','cocostem','nut']),
     arecaA=(lambda:f.areca(1),['arecatrunk','arecaleaf','arecashaft']), arecaB=(lambda:f.areca(2,12,9),['arecatrunk','arecaleaf','arecashaft']), bananaA=(lambda:f.banana(1),['bark','bananaleaf','bananastem']),
     hedgeA=(lambda:f.bush(1,(2.35,1.05,1.25),17000,.05,.027,box=True),['bark','hedge']), hedgeB=(lambda:f.bush(2,(2.35,1.05,1.25),17000,.05,.027,box=True),['bark','hedge']),
     shrubA=(lambda:f.bush(3,(2,2,1.5),12000,.085,.040),['bark','shrub']), shrubB=(lambda:f.bush(4,(1.8,1.9,1.3),10000,.11,.042,'lance'),['bark','croton']), bougA=(lambda:f.bush(5,(2.2,2.2,1.6),9000,.06,.036,flower=2300,fl=.036),['bark','shrub','x','x','bougain']), bougB=(lambda:f.bush(6,(2.4,2.0,1.5),9000,.06,.036,flower=1700,fl=.036),['bark','shrub','x','x','white']),
     bedA=(lambda:f.bush(7,(1.1,1.0,.5),3600,.055,.030,flower=420,fl=.026),['bark','hedge','x','x','ixora']), bedB=(lambda:f.bush(8,(1.1,1.1,.45),3600,.05,.022,'lance',flower=360,fl=.028),['bark','shrub','x','x','marigold']),
     lawnA=(lambda:f.grass_patch(1,.5,2600,(.028,.062)),['x','lawn']), lawnB=(lambda:f.grass_patch(2,.5,2600,(.030,.070)),['x','lawn']), wildA=(lambda:f.grass_patch(3,.8,420,(.22,.62),.0046,5,.95,16),['x','wild','seed']), wildB=(lambda:f.grass_patch(4,.7,360,(.16,.42),.0044,4,1.0),['x','wild','seed']), wildC=(lambda:f.grass_patch(5,.5,260,(.10,.28),.0040,3,1.1),['x','wild','seed']),
     fernA=(lambda:f.fern(1),['x','fern','fernstem']), fernB=(lambda:f.fern(2,10,.55),['x','fern','fernstem']))
    return {k:v for k,v in D.items() if not which or k in which}
def make(which=None,M=None):
    M=M or library(); M.setdefault('x',M['bark']); out={}
    for k,(fn,ms) in plants(which).items():
        P,n=fn(); V,F,uv,r,mi=P.data(); me=mesh_data(k,V,F,uv=uv,attrs={'r':r},mats=[M[x] for x in ms],midx=mi); out[k]=me; me['H']=float(V[:,2].max()); me['leaves']=int(n); me['W']=float((np.percentile(V[:,0],98)-np.percentile(V[:,0],2)))
    return out
