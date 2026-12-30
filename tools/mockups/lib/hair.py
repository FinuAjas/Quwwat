"""Fine hair strands on top of the hair caps: thin ribbons that follow the way the hair is combed."""
from bl import *
import human as H
CROWN=('m_shirt','m_mundu','m_old','m_stripe','m_tee','boy','groom','m_suit','m_photo','s_m1','s_m2','s_m3','s_boy'); LONG=('f_kurta',); BUN=('f_saree1','f_saree2','s_f2','girl')
def material(grey=0):
    g=G('strand'); v=g.attr('hv'); c=g.ramp(v,[(0,(.007,.0045,.003)),(.6,(.022,.014,.009)),(1,(.055,.035,.022))])
    if grey: c=g.mix(g.smooth(v,1-grey-.05,1-grey+.05),c,(.36,.35,.34))
    return g.done(g.pb(c,.40,None,Specular_IOR_Level=.6))
def grow(me,seed=1):
    k=me.name.split('.')[0]; st='crown' if k in CROWN else 'long' if k in LONG else 'bun' if k in BUN else None
    hm=[i for i,m in enumerate(me.materials) if m and m.name.startswith('hair')]
    if st is None or not hm: return me
    for i in hm:   # the cap underneath turns matte so that only the strands shine
        for q in me.materials[i].node_tree.nodes:
            if q.type=='BSDF_PRINCIPLED': q.inputs['Roughness'].default_value=.85; q.inputs['Specular IOR Level'].default_value=.12
    n={'crown':11000,'long':46000,'bun':15000}[st]; L={'crown':.024,'long':.115,'bun':.034}[st]; r=np.random.default_rng(seed+len(k))
    me.calc_loop_triangles(); T=me.loop_triangles; m=len(T); vi=np.empty(m*3,int); T.foreach_get('vertices',vi); li=np.empty(m*3,int); T.foreach_get('loops',li); mi=np.empty(m,int); T.foreach_get('material_index',mi); keep=np.isin(mi,hm); vi=vi.reshape(-1,3)[keep]; li=li.reshape(-1,3)[keep]
    V=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',V); V=V.reshape(-1,3).astype('f8'); U=np.empty(len(me.loops)*2,'f4'); me.uv_layers[0].data.foreach_get('uv',U); U=U.reshape(-1,2)
    A=V[vi]; fn=np.cross(A[:,1]-A[:,0],A[:,2]-A[:,0]); ar=np.linalg.norm(fn,axis=1); fn/=ar[:,None]+1e-12; VN=np.zeros_like(V); [np.add.at(VN,vi[:,i],fn*ar[:,None]) for i in range(3)]; VN/=np.linalg.norm(VN,axis=1,keepdims=True)+1e-12
    t=r.choice(len(vi),n*2,p=ar/ar.sum()); b=r.random((n*2,2)); s=b.sum(1)>1; b[s]=1-b[s]; b=np.c_[1-b.sum(1),b]; P=(A[t]*b[...,None]).sum(1); N=(VN[vi[t]]*b[...,None]).sum(1); uv=(U[li[t]]*b[...,None]).sum(1)
    im=next((q.image for q in me.materials[hm[0]].node_tree.nodes if q.type=='TEX_IMAGE'),None)
    if im is not None and im.filepath.lower().endswith('png'):
        from PIL import Image; a=np.asarray(Image.open(bpy.path.abspath(im.filepath)).convert('RGBA'))[...,3]; h,w=a.shape; al=a[np.clip(((1-uv[:,1]%1)*h).astype(int),0,h-1),np.clip((uv[:,0]%1*w).astype(int),0,w-1)]/255.; ok=al>r.uniform(.35,.9,len(al)); P,N=P[ok],N[ok]
    P,N=P[:n],N[:n]; hz=V[np.unique(vi)]; top=hz[:,2].max(); hd=hz[hz[:,2]>top-.13]; c=np.array([hd[:,0].mean(),hd[:,1].mean(),top-.10]); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-12; N*=np.where(((P-c)*N).sum(1)<0,-1,1)[:,None]
    if st=='crown': d=(P-(c+[0,.045,.10]))/.1; d[:,2]*=.6; d+=[0,0,-.45]
    elif st=='long': d=np.c_[(P[:,0]-c[0])*7*(P[:,2]>top-.06),np.zeros(len(P)),-np.ones(len(P))]; fr=(P[:,1]<c[1]-.005)&(np.abs(P[:,0]-c[0])<.075)&(P[:,2]>top-.16); d[fr]=np.c_[np.where(P[fr,0]>c[0],1.,-1.),np.full(fr.sum(),.75),np.full(fr.sum(),-.55)]
    else: bun=hz[hz[:,1]>hz[:,1].max()-.05].mean(0); d=(bun-P)/.1; near=np.linalg.norm(P-bun,axis=1)<.055; d[near]=np.cross(P[near]-bun,[0,1,.3])
    pr=lambda q:q-(q*N).sum(1)[:,None]*N; un=lambda q:q/(np.linalg.norm(q,axis=1,keepdims=True)+1e-9); d=un(pr(d)); w=np.cross(N,d); j=r.normal(0,{'crown':.26,'long':.05,'bun':.20}[st],len(P)); d=un(d+w*j[:,None]); w=np.cross(N,d)
    ro=r.normal(0,.62 if st!='long' else .85,len(P))[:,None]; w=w*np.cos(ro)+N*np.sin(ro); ln=L*r.uniform(.55,1.25,len(P)); ln=np.where(fr,ln*.42,ln) if st=='long' else ln; lift=np.abs(r.normal(0,.0024,len(P)))*{'crown':1,'long':1.3,'bun':.8}[st]; R=.095 if st!='long' else (.088+.8*np.clip((top-.10-P[:,2])/.10,0,1))[:,None]
    K=4 if st!='long' else 6; tt=np.linspace(0,1,K); wd=np.interp(tt,[0,.33,.67,1],[.00055,.0006,.00045,.00006]); X=[]
    for a,h in zip(tt,wd*(.75 if st=='long' else 1)): s=(ln*a)[:,None]; q=P-N*.001+d*s+N*(-s*s/(2*R)*(.8 if st!='long' else 1.)+(lift*a)[:,None]); X+=[q-w*h,q+w*h]
    X=np.stack(X,1).reshape(-1,3); o=np.arange(len(P))[:,None,None]*2*K; F=(np.array([[2*i,2*i+1,2*i+3,2*i+2] for i in range(K-1)])[None]+o).reshape(-1,4); hv=np.repeat(r.random(len(P)),2*K)
    s=mesh_data('strands',X,F,smooth=True,attrs={'hv':hv}); me.attributes.new('hv','FLOAT','POINT') if 'hv' not in me.attributes else None; k2=len(me.materials); me.materials.append(cached_mat(.6 if k=='m_old' else 0)); s.polygons.foreach_set('material_index',np.full(len(s.polygons),k2))
    import bmesh; bm=bmesh.new(); bm.from_mesh(me); bm.from_mesh(s); bm.to_mesh(me); bm.free(); bpy.data.meshes.remove(s); return me
_M={}
def cached_mat(grey):
    if grey not in _M: _M[grey]=material(grey)
    return _M[grey]
