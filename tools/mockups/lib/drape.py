"""Loose clothing: a shell grown around the posed body, trimmed at the hems, then draped by Blender's cloth solver."""
from bl import *; import human as H
from mathutils.bvhtree import BVHTree
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import shapely.geometry as sg, shapely
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
DOM=np.asarray(H.WB.argmax(1)).ravel(); NAME=np.array([n.split('.')[0] for n in H.BN]); BONE=NAME[DOM]; ARM2=['upperarm01','upperarm02','lowerarm01','lowerarm02']; HAND=['wrist']+[f'metacarpal{i}' for i in range(1,5)]+[f'finger{i}-{j}' for i in range(1,6) for j in range(1,4)]
class Shell:
    """signed distance to the body: s.D without the arms, s.A the arms and hands"""
    def __init__(s,V,h=.013,pad=.17,extra=None,only=None):
        s.V=V; s.used=np.unique(H.BF); fb=np.isin(BONE[H.BF],ARM2+HAND).all(1); T=lambda q:np.r_[q[:,[0,1,2]],q[:,[0,2,3]]]; Fb=T(H.BF[~fb]); Fa=T(H.BF[fb]); VV=V
        if extra is not None: VV=np.r_[V,extra[0]]; Fb=np.r_[Fb,extra[1]+len(V)]
        q=VV[np.unique(np.r_[Fb.ravel(),Fa.ravel()])]; s.lo=q.min(0)-pad; s.lo[2]=min(s.lo[2],0)-.03; hi=q.max(0)+pad
        if only is not None: s.lo[2]=only
        s.h=h; s.n=np.ceil((hi-s.lo)/h).astype(int)+1; s.ax=[s.lo[i]+np.arange(s.n[i])*h for i in range(3)]; s.D=s.dist(VV,Fb); s.A=s.dist(VV,Fa); s.kd=cKDTree(V[s.used])
    def dist(s,V,F,R=.13):
        from scipy.ndimage import label
        u=V[np.unique(F)]; lo=np.maximum(((u.min(0)-R-s.lo)/s.h).astype(int),0); hi=np.minimum(((u.max(0)+R-s.lo)/s.h).astype(int)+2,s.n); G_=np.stack(np.meshgrid(*[s.ax[i][lo[i]:hi[i]] for i in range(3)],indexing='ij'),-1); sh=G_.shape[:3]; G_=G_.reshape(-1,3); c=V[F].mean(1); d0,_=cKDTree(np.r_[u,c]).query(G_,distance_upper_bound=R,workers=2); bv=BVHTree.FromPolygons(V.tolist(),F.tolist()); D=np.full(len(G_),R,'f4'); sg_=np.ones(len(G_),bool)
        for i in np.where(np.isfinite(d0))[0]:
            r=bv.find_nearest(G_[i].tolist()); v=G_[i]-np.array(r[0]); D[i]=np.sqrt(v@v); sg_[i]=v@np.array(r[1])>=0
        D=D.reshape(sh); far=D>1.05*s.h; l,_n=label(far); out=np.unique(np.r_[l[0].ravel(),l[-1].ravel(),l[:,0].ravel(),l[:,-1].ravel(),l[:,:,-1].ravel(),l[:,:,0].ravel()]); out=out[out>0]; inside=far&~np.isin(l,out)
        # far voxels that only the normals call inside, but which are open to the air, stay outside
        big=np.bincount(l.ravel()); pos=np.where(far,~inside,sg_.reshape(sh)); D=np.where(pos,D,-D); full=np.full(s.n,R,'f4'); full[lo[0]:hi[0],lo[1]:hi[1],lo[2]:hi[2]]=np.clip(D,-R,R); return full
    def at(s,F,v): return map_coordinates(F,((v-s.lo)/s.h).T,order=1,mode='nearest')
    def column(s,ztop,ease=.03,flare=.0,zbot=0,bones=('upperleg01','upperleg02','lowerleg01','lowerleg02','pelvis','root','spine05','spine04','foot')+tuple(f'toe{i}-{j}' for i in range(1,6) for j in range(1,4)),pleat=0,back=0):
        """hanging tube below ztop: each level at least as wide as everything above it"""
        q=s.V[s.used]; b=BONE[s.used]; q=q[np.isin(b,bones)]; out=np.full(s.n,.5,'f4'); X,Y=np.meshgrid(s.ax[0],s.ax[1],indexing='ij'); poly=None; P2=shapely.points(X.ravel(),Y.ravel())
        for k in range(s.n[2]-1,-1,-1):
            z=s.ax[2][k]
            if z>ztop+.10 or z<zbot-.05: continue
            sl=q[np.abs(q[:,2]-z)<.022]
            if len(sl)>=3: hl=sg.MultiPoint(sl[:,:2]).convex_hull; poly=hl if poly is None else shapely.unary_union([poly,hl]).convex_hull
            if poly is None: continue
            e=ease+flare*max(0,ztop-z); pp=poly.buffer(e); d=shapely.distance(P2,pp); ins=shapely.contains(pp,P2); d=np.where(ins,-shapely.distance(P2,pp.exterior),d).reshape(X.shape); out[:,:,k]=d
            poly=poly.simplify(.003)
        return out
    def lap(s,ztop):
        from scipy.ndimage import distance_transform_edt as edt
        o=(s.D<0)&(s.ax[2][None,None,:]<ztop); o=np.maximum.accumulate(o,0)&np.maximum.accumulate(o[::-1],0)[::-1]; o=np.maximum.accumulate(o[:,:,::-1],2)[:,:,::-1]&np.maximum.accumulate(o,2)|o; d=np.where(o,-edt(o),edt(~o))*s.h; return gaussian_filter(d,1.2).astype('f4')
    def surface(s,D,blur=1.0):
        d=gaussian_filter(D,blur); v,f,_,_=marching_cubes(d,0,spacing=(s.h,)*3); v=v+s.lo; fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); g=np.stack([map_coordinates(d,((v[f[:,0]]+e-s.lo)/s.h).T,order=1)-map_coordinates(d,((v[f[:,0]]-e-s.lo)/s.h).T,order=1) for e in np.eye(3)*s.h],-1)
        if (fn*g).sum(1).mean()<0: f=f[:,::-1]
        return v,f
    def label(s,v): _,i=s.kd.query(v,workers=2); return BONE[s.used][i],s.used[i]
def cut(V,F,g):
    """keep the part where g<0, with a clean edge"""
    g=np.where(np.abs(g)<1e-5,-1e-5,g); s=g[F]<0; c=s.sum(1); keep=F[c==3]; m=(c>0)&(c<3); fm=F[m]; sm=s[m]; cm=c[m]
    if len(fm)==0: return clean(V,keep)
    odd=np.where(cm==1,np.argmax(sm,1),np.argmin(sm,1)); r=np.arange(len(fm)); a=fm[r,odd];b=fm[r,(odd+1)%3];d=fm[r,(odd+2)%3]; E=np.sort(np.r_[np.c_[a,b],np.c_[a,d]],1); U,inv=np.unique(E,axis=0,return_inverse=True); inv=inv.ravel(); t=(g[U[:,0]]/(g[U[:,0]]-g[U[:,1]]))[:,None]; nv=V[U[:,0]]*(1-t)+V[U[:,1]]*t; k=len(V); ab=inv[:len(a)]+k; ad=inv[len(a):]+k; i=cm==1
    return clean(np.r_[V,nv],np.r_[keep,np.c_[a,ab,ad][i],np.c_[ab,b,d][~i],np.c_[ab,d,ad][~i]])
def clean(V,F,biggest=True):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n=len(V); e=np.r_[F[:,:2],F[:,1:]]; k,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)),False); c=np.bincount(l[F[:,0]],minlength=k); F=F[l[F[:,0]]==c.argmax()] if biggest else F; u,i=np.unique(F,return_inverse=True); return V[u],i.reshape(-1,3)
def simulate(V,F,pin,bodyV,bodyF,frames=34,shrink=-.05,bend=.6,mass=.28,tens=14,quality=5,damp=2.,extra=None,selfc=False,dist=.004):
    """gravity drape; pin is 0..1 per vertex"""
    sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=frames; sc.render.fps=24; cobj=[]
    for n,(bv,bf) in enumerate([(bodyV,bodyF)]+(extra or [])): o=mesh(f'coll{n}',bv,bf); m=o.modifiers.new('c','COLLISION'); o.collision.thickness_outer=.005; o.collision.thickness_inner=.03; o.collision.cloth_friction=8; cobj.append(o)
    o=mesh('cloth',V,F); vg=o.vertex_groups.new(name='pin'); 
    for w in np.unique(np.round(pin,1)):
        if w>0: vg.add(np.where(np.round(pin,1)==w)[0].tolist(),float(w),'REPLACE')
    m=o.modifiers.new('cl','CLOTH'); c=m.settings; c.quality=quality; c.mass=mass; c.tension_stiffness=c.compression_stiffness=tens; c.shear_stiffness=tens*.35; c.bending_stiffness=bend; c.air_damping=damp; c.tension_damping=c.compression_damping=6; c.shear_damping=4; c.vertex_group_mass='pin'; c.pin_stiffness=1; c.shrink_min=shrink; k=m.collision_settings; k.distance_min=dist; k.collision_quality=3; k.use_self_collision=selfc; k.self_distance_min=.003; m.point_cache.frame_start=1; m.point_cache.frame_end=frames
    for f in range(1,frames+1): sc.frame_set(f)
    dg=bpy.context.evaluated_depsgraph_get(); me=o.evaluated_get(dg).data; W=np.empty(len(me.vertices)*3,'f4'); me.vertices.foreach_get('co',W); W=W.reshape(-1,3).astype('f8'); [bpy.data.objects.remove(x) for x in cobj+[o]]; sc.frame_set(1); return W
def solid(V,F,t=.0025):
    """gives the cloth a visible edge thickness"""
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N=np.zeros_like(V); [np.add.at(N,F[:,i],fn) for i in range(3)]; N/=np.linalg.norm(N,axis=1)[:,None]+1e-12; n=len(V); e=np.r_[F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]; U,inv,c=np.unique(np.sort(e,1),axis=0,return_inverse=True,return_counts=True); b=e[c[inv.ravel()]==1]; return np.r_[V,V-N*t],np.r_[F,F[:,::-1]+n,np.c_[b[:,1],b[:,0],b[:,0]+n],np.c_[b[:,1],b[:,0]+n,b[:,1]+n]]
ARM=['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02']; HAND=['wrist']+[f'metacarpal{i}' for i in range(1,5)]+[f'finger{i}-{j}' for i in range(1,6) for j in range(1,4)]
def joint(p,n): i=H.BI[n]; return H.zup((p.X[i]+[0,p.dy,0])[None])[0]
def short_sleeves(p,s,arms,sleeve,ease,room=.015):
    """The field of the arms without everything beyond the end of a sleeve that stops above the elbow. (Cutting it off afterwards is not enough: the hand of
    a bent arm is as near to the shoulder as the sleeve, and where an arm touches the body the cut would open the dress.) Returns the field and the two ends."""
    ends={}; cell=np.argwhere(arms<ease+.05); x=s.lo+cell*s.h; lab,idx=s.label(x); side=np.array([H.BN[DOM[i]][-1] for i in idx]); beyond=np.full(len(x),-1.)
    for S in('L','R'):
        sh,el,wr=joint(p,'upperarm01.'+S),joint(p,'lowerarm01.'+S),joint(p,'wrist.'+S); L1=np.linalg.norm(el-sh); t=sleeve*(L1+np.linalg.norm(wr-el))
        if t>=L1: return arms,{}
        d=(el-sh)/L1; ends[S]=(sh+d*t,d); m=side==S; far=m&np.isin(lab,['lowerarm01','lowerarm02']+HAND); beyond[m]=((x[m]-sh)@d)-t-room; beyond[far]=.1
    out=arms.copy(); i=tuple(cell.T); out[i]=np.maximum(out[i],beyond); return out,ends
def round_neck(p,v,grow=0.,wide=.088,front=.088,back=.058,deep=.10):
    """a round neckline, seen from above an oval around the neck: > 0 inside of it"""
    n0=joint(p,'neck01'); x,y=v[:,0]-n0[0],v[:,1]-n0[1]; g=(1-np.hypot(x/(wide+grow),y/np.where(y<0,front+grow,back+grow)))*.08; return np.minimum(g,v[:,2]-n0[2]+deep)
def trouser_ends(p,v,f,hem):
    """a foot in the air or with its toes up (running, on a swing): its trouser leg ends above its own ankle, not at a height above the ground"""
    rest=(p.H[H.BI['foot.L']][1]-p.P[np.unique(H.BF)][:,1].min())*.1; leg={S:(joint(p,'lowerleg01.'+S),joint(p,'foot.'+S)) for S in'LR'}
    def away(S): k,a=leg[S]; t=np.clip((v-k)@(a-k)/((a-k)@(a-k)),0,1); return np.linalg.norm(v-k-t[:,None]*(a-k),axis=1)
    for S,o in('LR','RL'):
        k,a=leg[S]; g=np.where((away(S)<away(o))&(np.linalg.norm(v-a,axis=1)<.16),(v-a)@((a-k)/np.linalg.norm(a-k))+hem-rest,-1.)
        if g.max()>.03: v,f=cut(v,f,g)
    return v,f
def reach(p,hem,flare=.05,skirt_ease=.035,seated=False,**_):
    """how far a skirt stands out from the body: the shell needs that much room around it, or the skirt is cut open where the room ends"""
    return .17 if seated else max(.17,skirt_ease+flare*max(0,joint(p,'upperleg01.L')[2]+.05-hem)+.06)
def mend(v,f,size=.06):
    """closes small holes that cutting left behind"""
    e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; _,inv,c=np.unique(np.sort(e,1),axis=0,return_inverse=True,return_counts=True); nxt=dict(e[c[inv.ravel()]==1].tolist()); add=[]; new=[]
    while nxt:
        a=next(iter(nxt)); ring=[a]; b=nxt.pop(a)
        while b!=a and b in nxt: ring.append(b); b=nxt.pop(b)
        if b==a and np.linalg.norm(np.ptp(v[ring],0))<size: k=len(v)+len(new); new.append(v[ring].mean(0)); add+=[(j,i,k) for i,j in zip(ring,ring[1:]+ring[:1])]
    return (np.r_[v,new],np.r_[f,add]) if new else (v,f)
def relax(v,f,s,pin,rounds=14):
    """takes small pits and creases out of draped cloth and lifts it off the body where it sank in; edges and what is pinned stay"""
    from scipy.sparse import coo_matrix,diags
    n=len(v); e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; U,inv,c=np.unique(np.sort(e,1),axis=0,return_inverse=True,return_counts=True); free=(1-np.clip(pin,0,1))[:,None]; free[np.unique(U[c==1])]=0; e=np.r_[U,U[:,::-1]]; W=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr(); W=diags(1/np.maximum(np.asarray(W.sum(1)).ravel(),1))@W
    B=np.minimum(s.D,s.A); g=np.gradient(B,s.h)
    for i in range(rounds):
        for k in(.5,-.52): v=v+(W@v-v)*free*k
        if i%4==3: d=s.at(B,v); G_=np.stack([s.at(q,v) for q in g],-1); G_/=np.linalg.norm(G_,axis=1)[:,None]+1e-6; v=v+G_*(np.clip(.009-d,0,.012)*(d>-.06))[:,None]*free
    return v
def robe(p,hem=.10,ease=.016,flare=.05,sleeve=1.0,neck=.035,top=None,skirt_ease=.035,shell=None,frames=34,shrink=-.05,bend=.6,sim=True,closing=.035,sl_ease=.016,bell=.0,trousers=False,pinz=None,coll=None,seated=False,fitted=False,smooth=False):
    """fitted: tailored above the waist, only the skirt hangs. p Person; hem height above ground; sleeve 0..1 of arm length; top: None (from the neck) or waist height for a mundu / skirt"""
    V=H.zup(p.V); s=shell or Shell(V); waist=joint(p,'spine05')[2]+.02; hip=joint(p,'upperleg01.L')[2]; Z=s.ax[2][None,None,:]
    if trousers: B=np.maximum(gaussian_filter(s.D,.6)-ease,Z-(top+.05)); sf=None
    else:
        D=s.D-ease; Dc=gaussian_filter(s.D,closing/s.h)-ease*.6; col=s.column(hip+.05,skirt_ease,flare,hem) if not seated else s.lap(hip+.10)-skirt_ease*.55; arms,ends=short_sleeves(p,s,s.A-sl_ease,sleeve,sl_ease) if top is None else (s.A-sl_ease,{}); low=np.clip((joint(p,'upperarm01.L')[2]-.16-Z)/.10,0,1); arms=arms-bell*low
        if top is not None: B=np.maximum(np.minimum(D,col),Z-(top+.05))
        else: T=smin(smin(D,Dc,.03),col,.05); T=np.where(low>0,np.maximum(T,-(s.A-sl_ease-bell*low-.021*low)),T); B=np.where(low>0,np.minimum(T,arms),smin(T,arms,.035))
    v,f=s.surface(B,.8); v,f=cut(v,f,hem-v[:,2]); v,f=trouser_ends(p,v,f,hem) if trousers else (v,f)
    if top is None:
        for S in('L','R'):
            sh,el,wr=joint(p,'upperarm01.'+S),joint(p,'lowerarm01.'+S),joint(p,'wrist.'+S); L1=np.linalg.norm(el-sh);L2=np.linalg.norm(wr-el); t=sleeve*(L1+L2)
            if t<L1: o=sh+(el-sh)*t/L1; d=(el-sh)/L1
            else: o=el+(wr-el)*(t-L1)/L2; d=(wr-el)/L2
            if S in ends: v,f=cut(v,f,np.where(np.linalg.norm(v-ends[S][0]-((v-ends[S][0])@d)[:,None]*d,axis=1)<.085,np.where(((v-ends[S][0])@d<.03)&(s.at(s.A,v)<np.minimum(s.at(s.D,v),sl_ease+.012)),(v-ends[S][0])@d,-1.),-1.)); continue   # only the lid at the end of the sleeve
            lab,idx=s.label(v); side=np.array([H.BN[DOM[i]][-1]==S for i in idx]); isarm=(s.at(s.A,v)<s.at(s.D,v)+0)&(s.at(s.A,v)<sl_ease+bell+.012)&side&np.isin(lab,ARM2+HAND); g=np.where(isarm,(v-o)@d,-1.); g=np.where(isarm&(np.linalg.norm(v-o,axis=1)>.5),-1.,g); v,f=cut(v,f,g)
        n0=joint(p,'neck01'); hd=joint(p,'head'); d=(hd-n0)/np.linalg.norm(hd-n0); d=d*.75+np.array([0,-.0,.25]); d/=np.linalg.norm(d); lab,idx=s.label(v); g=np.where(np.isin(lab,['neck01','neck02','neck03','head','jaw'])|((np.linalg.norm(v-n0,axis=1)<.16)&(s.at(s.D,v)<s.at(s.A,v)+.01)),(v-n0)@d-neck,-1.) if neck>0 else round_neck(p,v); v,f=cut(v,f,g); v,f=mend(v,f); lab,idx=s.label(v); pin=np.where((v[:,2]>joint(p,'upperarm01.L')[2]+.012)&~np.isin(lab,HAND+['lowerarm01','lowerarm02','upperarm02']),1.,0); pin=np.maximum(pin,np.where(np.linalg.norm(v-n0,axis=1)<.13,1.,0)); pin=np.maximum(pin,np.clip((v[:,2]-waist+.04)/.06,0,1)) if fitted else pin
    else: v,f=cut(v,f,v[:,2]-top); pin=(v[:,2]>top-.035).astype(float)
    if sim: F2=np.r_[H.BF[:,[0,1,2]],H.BF[:,[0,2,3]]]; v=simulate(v,f,pin,V,F2,frames=frames,shrink=shrink,bend=bend,extra=coll)
    if sim and (seated or smooth): v=relax(v,f,s,pin)
    if top is None and not trousers and not seated:
        from scipy.sparse import coo_matrix,diags
        n=len(v); e=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; Wm=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(n,n)).tocsr(); Wm.data[:]=1; Wm=diags(1/np.maximum(np.asarray(Wm.sum(1)).ravel(),1))@Wm; dA=s.at(s.A,v); dD=s.at(s.D,v); el=joint(p,'upperarm01.L')[2]-.17; sk=np.clip((el-v[:,2])/.05,0,1)*(dA>sl_ease+bell+.004); g=np.clip((.115-dA)/.05,0,1)*sk; 
        for _ in range(60): g=np.maximum(g*sk,.985*(Wm@g)*sk)
        gD=np.stack(np.gradient(s.D,s.h),0); on=g>.02
        for it in range(160):
            v=v+(Wm@v-v)*(g*.75)[:,None]
            if it%8==7:
                for _ in range(2):
                    d=s.at(s.D,v[on]); G_=np.stack([s.at(gD[i],v[on]) for i in range(3)],-1); G_[:,2]*=.2; G_/=np.linalg.norm(G_,axis=1)[:,None]+1e-6; v[on]+=G_*np.clip(.016-d,0,.02)[:,None]
    return s,v,f
def cyl_uv(v,scale=1.):
    c=v[:,:2].mean(0); a=np.arctan2(v[:,0]-c[0],-(v[:,1]-c[1])); return np.stack([a*.30*scale,v[:,2]*scale],-1)
def hijab(p,s=None,drop=.24,back=.20,ease=.017,over=None,open_=(.068,.098),folds=1.,seed=0,loose=.0):
    """headscarf: smooth closed hull of head, neck and shoulders with an opening for the face"""
    V=H.zup(p.V); s=Shell(V,.0095,.05,over,only=joint(p,'upperarm01.L')[2]-.42) if s is None else s; hd=joint(p,'head'); n0=joint(p,'neck01'); D0=np.minimum(s.D,s.A); D=np.minimum(D0,gaussian_filter(D0,.032/s.h)+.004); D=np.minimum(D,gaussian_filter(D,.05/s.h)+.012)-ease-loose; up=np.array([0,0,1.]); eyeL,eyeR=joint(p,'eye.L'),joint(p,'eye.R'); e=(eyeL+eyeR)/2; rt=(eyeL-eyeR); rt/=np.linalg.norm(rt); fw=e-(hd+[0,0,.03]); fw-=rt*(fw@rt); fw/=np.linalg.norm(fw); u=np.cross(fw,rt); u=u if u[2]>0 else -u; v,f=s.surface(D,1.); lab,idx=s.label(v); f=f[~np.isin(lab,['lowerarm01','lowerarm02']+HAND)[f].any(1)]; v,f=clean(v,f)
    sh=joint(p,'upperarm01.L')[2]; hw=abs(joint(p,'upperarm01.L')[0]-joint(p,'upperarm01.R')[0])/2; fr=np.clip(-(v-n0)@np.array([0,1.,0])/.10,-1,1); lat=np.clip(np.abs(v[:,0]-n0[0])/(hw*.96),0,1.4); a0=np.arctan2(v[:,0]-n0[0],n0[1]-v[:,1])
    lowf=lambda v:(lambda fr,lat,a0:sh+.05-(drop*(.5+.5*fr)+back*(.5-.5*fr)+.05)*np.sqrt(np.clip(1-lat**2.0,0,1))+.014*np.sin(a0*2+seed)+.9*np.clip(lat-.97,0,1))(np.clip(-(v-n0)@np.array([0,1.,0])/.10,-1,1),np.clip(np.abs(v[:,0]-n0[0])/(hw*.80),0,1.6),np.arctan2(v[:,0]-n0[0],n0[1]-v[:,1])); v,f=cut(v,f,np.where(v[:,2]<sh+.085,lowf(v)-v[:,2],-1.)); lab,idx=s.label(v)
    r=v-(e-u*.030); a=(r@rt)/open_[0]; b=(r@u)/np.where(r@u>0,open_[1]*.82,open_[1]*.90); g=np.where(r@fw>-.045,1-np.sqrt(a*a+b*b),-1.); v,f=cut(v,f,g*.07)
    a=np.arctan2(v[:,0]-n0[0],n0[1]-v[:,1]); hgt=(v[:,2]-n0[2]); rng=np.random.default_rng(seed); fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); N=np.zeros_like(v); [np.add.at(N,f[:,i],fn) for i in range(3)]; N/=np.linalg.norm(N,axis=1)[:,None]+1e-12; w=np.zeros(len(v)); belo=np.clip((.13-hgt)/.12,0,1)
    for i in range(5): c=rng.uniform(-.5,.5); k=rng.uniform(22,60); w+=np.sin(k*(hgt+c*np.abs(a)*.12*np.sign(np.sin(a+.6)))+rng.uniform(0,6)+1.5*np.sin(a*2+i))*rng.uniform(.5,1)/5
    v=v+N*(w*.0085*folds*belo+.0016*np.sin(70*(v@u)+4*np.sin(9*a))*(1-belo))[:,None]; p.huv=np.stack([np.arctan2(v[:,0]-n0[0],n0[1]-v[:,1])*.3,np.clip((v[:,2]-lowf(v))*1.1,0,.5)],-1); return s,v,f
def scarf(p,over=None,front=.28,side=.20,back=.25,ease=.016,open_=(.068,.098),folds=1.,seed=0,N=230,frames=40,bend=.12,colliders=None,slope=.16):
    """headscarf in one piece: a fitted hood, flowing into a round cape that gravity lays over shoulders and chest"""
    V=H.zup(p.V); s=Shell(V,.0095,.05,None,only=joint(p,'neck01')[2]-.16); hd=joint(p,'head'); n0=joint(p,'neck01'); D0=np.minimum(s.D,s.A); D=np.minimum(D0,gaussian_filter(D0,.032/s.h)+.004); D=np.minimum(D,gaussian_filter(D,.05/s.h)+.012)-ease; eyeL,eyeR=joint(p,'eye.L'),joint(p,'eye.R'); e=(eyeL+eyeR)/2; rt=(eyeL-eyeR); rt/=np.linalg.norm(rt); fw=e-(hd+[0,0,.03]); fw-=rt*(fw@rt); fw/=np.linalg.norm(fw); u=np.cross(fw,rt); u=u if u[2]>0 else -u
    v,f=s.surface(D,1.); zc=n0[2]+.030; v,f=cut(v,f,zc-v[:,2]); r=v-(e-u*.030); a=(r@rt)/open_[0]; b=(r@u)/np.where(r@u>0,open_[1]*.82,open_[1]*.90); v,f=cut(v,f,np.where(r@fw>-.045,1-np.sqrt(a*a+b*b),-1.)*.07)
    # soft wrapping folds on throat and crown
    ang=lambda q,c:np.arctan2(q[:,0]-c[0],c[1]-q[:,1]); a=ang(v,n0); hgt=v[:,2]-n0[2]; rng=np.random.default_rng(seed); nrm=lambda v,f:(lambda N:N/(np.linalg.norm(N,axis=1)[:,None]+1e-12))(sum((lambda M,i:(np.add.at(M,f[:,i],np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])),M)[1])(np.zeros_like(v),i) for i in range(3))); w=np.zeros(len(v)); belo=np.clip((.13-hgt)/.12,0,1)
    for i in range(5): c=rng.uniform(-.5,.5); k=rng.uniform(22,60); w+=np.sin(k*(hgt+c*np.abs(a)*.12*np.sign(np.sin(a+.6)))+rng.uniform(0,6)+1.5*np.sin(a*2+i))*rng.uniform(.5,1)/5
    ed=np.clip((hgt-.030)/.02,0,1); v=v+nrm(v,f)*((w*.0075*folds*belo+.0016*np.sin(70*(v@u)+4*np.sin(9*a))*(1-belo))*ed)[:,None]
    # its lower edge, in order
    e2=np.r_[f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]; U,inv,c=np.unique(np.sort(e2,1),axis=0,return_inverse=True,return_counts=True); bd=np.unique(e2[c[inv.ravel()]==1]); bd=bd[np.abs(v[bd,2]-zc)<.004]; cen=v[bd].mean(0); th=ang(v[bd],cen); o=np.argsort(th); bd,th=bd[o],th[o]; r0=np.hypot(*(v[bd,:2]-cen[:2]).T)
    T=np.linspace(-np.pi,np.pi,N,endpoint=False); R0=np.interp(T,np.r_[th-2*np.pi,th,th+2*np.pi],np.r_[r0,r0,r0]); co=np.cos(T); L=side+(front-side)*np.clip(co,0,1)**1.2+(back-side)*np.clip(-co,0,1)**1.2; L*=1+.07*np.sin(T+rng.uniform(0,6))+.03*np.sin(3*T+rng.uniform(0,6)); K=int(max(front,back)/.0085); n=len(v); rho=np.arange(1,K+1)/K; Q=[]
    for q in rho: R=R0+q*L; Q.append(np.c_[cen[0]+R*np.sin(T),cen[1]-R*np.cos(T),np.full(N,zc)-slope*q*L+.004*np.sin(7*T+rng.uniform(0,6))*q])
    F=[]; i=j=0; m=len(bd); off=int(np.searchsorted(T,th[0])); A=np.r_[th,th[0]+2*np.pi]; B=np.r_[T,T+2*np.pi][off:off+N+1]; ib=np.r_[bd,bd[0]]; jb=n+(np.arange(off,off+N+1)%N)
    while i<m or j<N:
        if j>=N or (i<m and A[i+1]<=B[j+1]): F.append((ib[i],ib[i+1],jb[j])); i+=1
        else: F.append((ib[i],jb[j+1],jb[j])); j+=1
    a_=np.arange(N); b_=(a_+1)%N
    for k in range(K-1): x=n+k*N; F+=list(zip(x+a_,x+b_,x+N+a_))+list(zip(x+b_,x+N+b_,x+N+a_))
    F=np.array(F); X=np.r_[v,np.concatenate(Q)]; cn=np.cross(X[F[:,1]]-X[F[:,0]],X[F[:,2]]-X[F[:,0]]); F=F if cn[:,2].sum()>0 else F[:,::-1]; f=np.r_[f,F]; fo=np.zeros(len(X)); pin=np.r_[np.clip((v[:,2]-zc-.004)/.03,0,1),np.zeros(N*K)]
    uv=np.r_[np.c_[a*.3,np.full(n,.5)],np.c_[np.tile(T*.3,K),np.clip((1-np.repeat(rho,N))*np.tile(L,K)*1.1,0,.5)]]; FA=['lowerarm01','lowerarm02']+HAND; F2=np.r_[H.BF[:,[0,1,2]],H.BF[:,[0,2,3]]]; F2=F2[~np.isin(BONE[F2],FA).any(1)]; us=np.unique(H.BF)
    if over is not None: _,q=cKDTree(V[us]).query(over[0]); bad=np.isin(BONE[us][q],FA); over=(over[0],over[1][~bad[over[1]].any(1)])
    W=simulate(X,f,pin,V,F2,frames=frames,shrink=-.02,bend=bend,mass=.22,tens=9,damp=1.2,extra=[over] if over is not None else None,dist=.004,quality=6); return s,W,f,uv
def split(V,F,g):
    """adds a line of points where g=0 and keeps everything: what changes there (the colour of a border) gets a clean edge"""
    g=np.where(np.abs(g)<1e-5,-1e-5,g); s=g[F]<0; c=s.sum(1); m=(c>0)&(c<3); fm,sm,cm=F[m],s[m],c[m]
    if len(fm)==0: return V,F
    odd=np.where(cm==1,np.argmax(sm,1),np.argmin(sm,1)); r=np.arange(len(fm)); a=fm[r,odd]; b=fm[r,(odd+1)%3]; d=fm[r,(odd+2)%3]; U,inv=np.unique(np.sort(np.r_[np.c_[a,b],np.c_[a,d]],1),axis=0,return_inverse=True); inv=inv.ravel(); t=(g[U[:,0]]/(g[U[:,0]]-g[U[:,1]]))[:,None]; k=len(V); ab=inv[:len(a)]+k; ad=inv[len(a):]+k
    return np.r_[V,V[U[:,0]]*(1-t)+V[U[:,1]]*t],np.r_[F[~m],np.c_[a,ab,ad],np.c_[ab,b,d],np.c_[ab,d,ad]]
def shawl(p,s,side=1,ease=.034,width=.30,drop=.55,border=(.046,.052)):
    """dupatta / saree end: diagonal band over one shoulder, hanging at the back. s = shell of the body with the blouse; the arms are left out, so that hands
    in front of the body do not pull at the cloth. border: where across the band its gold border ends (see m_fabric)"""
    D=np.minimum(s.D,gaussian_filter(s.D,.035/s.h))-ease; v,f=s.surface(D,1.2); v,f=cut(v,f,round_neck(p,v,.012))
    for S in('L','R'): # an armhole: the sleeve comes out of it halfway to the elbow
        a,e=joint(p,'upperarm01.'+S),joint(p,'lowerarm01.'+S); q=(e-a)/np.linalg.norm(e-a); t=(v-a)@q; v,f=cut(v,f,np.minimum(t-.52*np.linalg.norm(e-a),.098-np.linalg.norm(v-a-t[:,None]*q,axis=1)))
    sh=joint(p,'upperarm01.L' if side>0 else 'upperarm01.R'); hp=joint(p,'upperleg01.R' if side>0 else 'upperleg01.L'); d=(sh-hp); d[1]=0; L=np.linalg.norm(d); d/=L; n=np.array([d[2],0,-d[0]])*side; across=lambda v:(v-(sh+hp)/2)@n+.02
    v,f=cut(v,f,np.abs(across(v))-width/2); v,f=cut(v,f,hp[2]+.02-v[:,2])
    for b in border: v,f=split(v,f,np.abs(across(v))-width*(.5-b))
    p.puv=np.stack([v@d,np.clip(across(v)/width+.5,0.004,.996)],-1); return v,f

def covered(p,keep_hands=True,legs=True,neck=False,arms=True,low=-.05):
    """body vertices that clothes hide completely; without a scarf (neck=False) the skin around the neckline stays"""
    b=['spine01','spine02','spine03','spine04','spine05','root','pelvis','breast','clavicle','shoulder01']+(['upperarm01','upperarm02','lowerarm01'] if arms else [])+(['upperleg01','upperleg02','lowerleg01'] if legs else [])+(['neck01'] if neck else []); hid=np.isin(BONE,b)
    if not neck: V=H.zup(p.V); n0=joint(p,'neck01'); d=joint(p,'head')-n0; d=d/np.linalg.norm(d)*.75+np.array([0,0,.25]); d/=np.linalg.norm(d); hid&=~((np.linalg.norm(V-n0,axis=1)<.19)&((V-n0)@d>low))
    return hid
