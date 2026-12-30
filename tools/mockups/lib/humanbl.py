"""Blender side of the people: skin, hair, cloth materials and one joined mesh per person."""
from bl import *; import human as H, os
def cat(kind,i): return next(o for o in H.CAT[kind] if o['id']==i)
_c={}
def cached(k,f):
    if k not in _c: _c[k]=f()
    return _c[k]
def m_skin(sex,age='young',tone=(1,1,1),afr=.45,name=None,wet=0):
    k=('skin',sex,age,tuple(tone),afr,wet)
    def f():
        g=G('skin'); u=g.uv(); a=g.tex(f'{H.TX}skin_{age}_caucasian_{sex}_bare.jpg',u); b=g.tex(f'{H.TX}skin_{age}_african_{sex}_bare.jpg',u); c=g.mix(afr,a,b); c=g.mix(1,c,tone,'MULTIPLY'); p=g.tc('Object'); c=g.mix(1,c,g.ramp(g.noise(p,9,5,.65),[(.3,(.90,.88,.86)),(.7,(1.08,1.06,1.05))]),'MULTIPLY'); por=g.add(g.mul(g.voro(p,900),.6),g.mul(g.noise(p,420,3,.7),.7)); n=g.bump(por,.16,.0011)
        bd=g.attr('beard'); st=g.smooth(g.add(g.mul(bd,.95),g.mul(g.sub(g.noise(p,900,2,.7),.5),1.7)),.34,.80); st=g.mul(st,g.smooth(bd,.02,.30)); c=g.mix(g.mul(st,.80),c,(.022,.016,.013)); ro=g.mix(st,g.rng(g.noise(p,30,4,.6),.3,.7,.38,.56),.62); ro=g.bw(ro); return g.done(g.pb(c,g.mul(ro,1-.55*wet),n,Subsurface_Weight=.16,Subsurface_Radius=(1.0,.32,.16),Subsurface_Scale=.009,Specular_IOR_Level=.42,Coat_Weight=.10+.5*wet,Coat_Roughness=.32-.2*wet))
    return cached(k,f)
def m_hair(tex,tint=(.055,.040,.032),grey=0):
    def f():
        g=G('hair'); u=g.uv(); t=g.n('TexImage'); t.image=bpy.data.images.load(H.TX+tex,check_existing=True); g.set(t.inputs[0],u); l=g.bw(t.outputs[0]); c=g.mix(1,g.ramp(l,[(0,.25),(.25,.8),(.7,2.2)]),tint,'MULTIPLY'); 
        if grey: st=g.noise(g.map(g.tc('Object'),(1,1,.15)),260,3,.7); c=g.mix(g.smooth(st,.5+.25*(1-grey)-.15,.62+.2*(1-grey)),c,(.42,.41,.40))
        s=g.pb(c,.36,None,Specular_IOR_Level=.55,Anisotropic=.5); a=g.smooth(t.outputs[1],.18,.62); return g.done(g.mixs(a,g.bsdf('Transparent'),s))
    return cached(('hair',tex,tuple(tint),grey),f)
def m_alpha(tex,tint=(.03,.022,.018),k=1.):
    def f(): g=G('brow'); t=g.n('TexImage'); t.image=bpy.data.images.load(H.TX+tex,check_existing=True); g.set(t.inputs[0],g.uv()); return g.done(g.mixs(g.mul(t.outputs[1],k),g.bsdf('Transparent'),g.pb(tint,.6)))
    return cached(('br',tex,tuple(tint)),f)
def m_eye():
    def f(): g=G('eye'); c=g.tex(H.TX+'eyes_darkbrown.png',g.uv()); return g.done(g.pb(g.mix(1,c,(.86,.82,.80),'MULTIPLY'),.22,None,Coat_Weight=1.,Coat_Roughness=.01,Subsurface_Weight=.1,Subsurface_Scale=.004))
    return cached(('eye',),f)
def m_cloth(mat,tint=None,dye=False,rough=None,weave=1400,satin=0,val=1,sat=1):
    def f():
        g=G('cloth'); u=g.uv(); T=H.TX; src=mat.get('dye') if dye and mat.get('dye') else mat['diffuse']; c=g.tex(T+src,u); c=g.hsv(c,.5,sat,val)
        if tint is not None: c=g.mix(1,c,tint,'MULTIPLY')
        n=None
        if mat.get('normal'): n=g.nmap(g.tex(T+mat['normal'],u,data=True),1.0)
        p=g.tc('Object'); w=g.bump(g.add(g.mul(g.noise(p,weave*.25,2,.6),.6),g.mul(g.noise(p,55,4,.6),.8)),.22,.0012,n); w=g.bump(g.noise(g.vm('ADD',p,g.scalev(g.noise(p,4,2,k='Color'),.25)),7,3,.55),.35,.012,w); return g.done(g.pb(c,rough or (.42 if satin else .82),w,Sheen_Weight=.0 if satin else .22,Sheen_Roughness=.5,Specular_IOR_Level=.4 if satin else .25,Anisotropic=.4 if satin else 0))
    return cached(('cl',mat['diffuse'],tint and tuple(tint),dye,rough,satin,val,sat),f)
def m_fabric(name,c,c2=None,kind='plain',rough=.8,sheen=.25,scale=1,metal=(.62,.42,.12)):
    """own fabrics for draped cloth: plain, border (saree), print, silk"""
    def f():
        g=G(name); p=g.tc('Object'); u=g.sep(g.uv()); n1=g.noise(p,60,4,.6); base=c
        if kind=='print': v=g.voro(p,30*scale,k='Color'); d=g.voro(p,30*scale); base=g.mix(g.smooth(d,.34,.28),c,g.mix(g.sep(v)[0],c2,tuple(min(1,x*1.7+.05) for x in c2)))
        gold=None
        if kind in('border','silk'):
            e=g.ma('MINIMUM',u[1],g.sub(1,u[1])); bd=g.smooth(e,.052,.046); pat=g.smooth(g.ma('SINE',g.mul(u[0],260)),.1,.4); ps=g.sep(p); lu=g.mul(g.ma('ARCTAN2',ps[0],g.mul(ps[1],-1)),3.6); lv=g.mul(ps[2],13.5); cell=g.vm('SUBTRACT',g.vm('FRACTION',g.comb(g.add(lu,g.mul(g.ma('FLOOR',lv),.5)),lv,0)),(.5,.5,0)); motif=g.vm('LENGTH',g.vm('MULTIPLY',cell,(1.15,.8,0)),None,1); bt=g.mul(g.smooth(motif,.115,.085),.85 if kind=='silk' else 0.); base=g.mix(bd,c,c2 or metal); gold=g.ma('MAXIMUM',g.mul(bd,g.add(.55,g.mul(pat,.45))),bt); base=g.mix(gold,base,metal)
        nn=g.bump(g.add(g.mul(n1,.7),g.noise(p,500,2)),.18,.0011); return g.done(g.pb(base,rough if gold is None else g.bw(g.mix(gold,rough,.32)),nn,0 if gold is None else g.mul(gold,.85),Sheen_Weight=sheen*min(1,.15+3*max(c)),Sheen_Roughness=.4,Specular_IOR_Level=.35,Subsurface_Weight=0))
    return cached(('fab',name,tuple(c),c2 and tuple(c2),kind),f)
def m_shoe(mat,tint=None): return cached(('shoe',mat['diffuse'],tint and tuple(tint)),lambda:(lambda g:g.done(g.pb(g.mix(1,g.tex(H.TX+mat['diffuse'],g.uv()),tint or (1,1,1),'MULTIPLY'),.4,None,Coat_Weight=.15)))(G('shoe')))
def subdiv(me,k=1):
    o=obj(me); m=o.modifiers.new('s','SUBSURF'); m.levels=k; m.render_levels=k; dg=bpy.context.evaluated_depsgraph_get(); dg.update(); n=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); return n
class Person:
    def __init__(s,name,P,pose,**k):
        s.name=name; s.P=P; s.k=k; s.G,s.X,s.H=pose.solve(P); s.parts=[]; s.dele=np.zeros(H.NV,bool); s.k.setdefault('sex','male')
        V=H.skin(P,H.WB,s.G,s.X,s.H); foot=V[np.unique(H.BF)][:,1].min() if pose.k.get('ground',True) else 0; s.dy=-foot+pose.k.get('lift',0); s.V=V+[0,s.dy,0]
    def put(s,V,W): return H.skin(V,W,s.G,s.X,s.H)+[0,s.dy,0]
    def proxy(s,file,mat,off=1.0,sub=1,dele=True,filt=None):
        q=cached(('px',file),lambda:H.Proxy(file)); W=cached(('pw',file),q.weights); V=s.put(q.fit(s.P,off),W); F,U=H.faces(q.fs,q.fv,q.fu,q.uv,None if filt is None else filt(q,V)); s.parts.append((H.zup(V),F,U,mat,sub)); 
        if dele and len(q.dele): s.dele[q.dele]=True
        return q,V
    def raw(s,V,F,U,mat,sub=0): s.parts.append((V,F,U,mat,sub))
    def finish(s,skin,sub=1,hide=None):
        k=~s.dele[H.BF].any(1)
        if hide is not None: k&=~hide[H.BF].any(1)
        s.parts.insert(0,(H.zup(s.V),[H.BF[k]],H.BUV[H.BU[k]].reshape(-1,2),skin,sub)); objs=[]; bd=beard(s.P)*s.k.get('beard',0)
        for i,(V,F,U,m,sb) in enumerate(s.parts):
            u=np.unique(np.concatenate([f.ravel() for f in F])); mp=np.zeros(len(V),int); mp[u]=np.arange(len(u)); me=mesh_data(f'{s.name}_{i}',V[u],[mp[f] for f in F],uv=U,mats=[m],attrs={'beard':bd[u]} if i==0 else None); me=subdiv(me,sb) if sb else me; objs.append(obj(me,f'{s.name}_{i}'))
        bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=bpy.context.view_layer.objects.active; o.data.name=s.name; me=o.data; bpy.data.objects.remove(o); me.use_fake_user=True; return me
def beard(P):
    J=H.BM['joints']; g=lambda n:P[J[n]].mean(0); m=(g('oris05____tail')+g('oris01____tail'))/2 if 'oris05____tail' in J else g('jaw____tail'); hd=g('head____head'); R=(P-m); x,y,z=np.abs(R[:,0]),R[:,1],R[:,2]; ss=lambda a,b,t:(lambda q:q*q*(3-2*q))(np.clip((t-a)/(b-a),0,1)); ck=ss(.42,-.02,y-np.clip(x-.30,0,1)*1.0)*ss(-1.05,-.55,y); lips=ss(1.25,.85,np.sqrt((x/.27)**2+((y+.02)/.105)**2)); front=ss(-1.15,-.75,z); tash=ss(.26,.16,y)*ss(.04,.09,y)*ss(.36,.26,x); cheek=ss(.08,.24,x); return np.clip(np.maximum(ck*np.maximum(cheek,ss(-.10,-.20,y)),tash)*front*(1-lips),0,1)*(np.isin(np.arange(H.NV),np.unique(H.BF)))
TONES=dict(fair=((.88,.77,.68),.18),wheat=((.80,.67,.56),.34),brown=((.74,.60,.49),.52),dark=((.70,.57,.47),.72))
