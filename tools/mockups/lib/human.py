"""People from CC0 MakeHuman data: own reader, body mixing, clothes fitting, posing."""
import numpy as np, gzip, json, struct, os, functools
from paths import S
A=S+'/dl/ara3d/package/assets/'; TX=A+'textures/'
TY={'Uint32Array':'<u4','Uint16Array':'<u2','Uint8Array':'u1','Float32Array':'<f4','Int16Array':'<i2'}
def pack(p):
    b=gzip.open(A+p).read(); n=struct.unpack('<I',b[4:8])[0]; j=json.loads(b[8:8+n]); d=b[8+n:]; return j['meta'],{a['name']:np.frombuffer(d,TY[a['type']],a['length'],a['offset']) for a in j['arrays']}
CAT=json.load(open(A+'catalog.json')); BM,BA=pack('base.pack'); TM,TA=pack('targets.pack'); P0=BA['positions'].reshape(-1,3).astype('f8'); NV=len(P0)
@functools.lru_cache(None)
def target(n):
    if n not in TM['targets']: return None
    o,c,s=TM['targets'][n]
    if c==0: return None
    f=lambda k:((np.cumsum((TA[k+'hi'][o:o+c].astype('i8')<<8)|TA[k+'lo'][o:o+c])+32768)%65536-32768)*s
    return np.cumsum(TA['idx'][o:o+c].astype('i8')),np.stack([f('x'),f('y'),f('z')],-1)
def add(P,n,w):
    t=target(n)
    if t is not None and abs(w)>1e-4: P[t[0]]+=t[1]*w
    return P
def tri(v,a,b,c): return {a:max(0,1-2*v),b:1-abs(2*v-1),c:max(0,2*v-1)}
def body(sex='male',age='young',age2=None,agew=0,race=dict(caucasian=.6,african=.22,asian=.18),muscle=.5,weight=.5,height=.5,prop=.6,extra=()):
    """muscle, weight, height, prop: 0..1 with .5 average"""
    P=P0.copy(); ages={age:1-agew}; 
    if age2: ages[age2]=agew
    mu=tri(muscle,'minmuscle','averagemuscle','maxmuscle'); we=tri(weight,'minweight','averageweight','maxweight')
    for a,wa in ages.items():
        for r,wr in race.items(): add(P,f'macrodetails/{r}-{sex}-{a}',wa*wr)
        for m,wm in mu.items():
            for w,ww in we.items():
                q=wa*wm*ww
                if q<1e-4: continue
                add(P,f'macrodetails/universal-{sex}-{a}-{m}-{w}',q); add(P,f'macrodetails/height/{sex}-{a}-{m}-{w}-'+('maxheight' if height>.5 else 'minheight'),q*abs(2*height-1)); add(P,f'macrodetails/proportions/{sex}-{a}-{m}-{w}-'+('idealproportions' if prop>.5 else 'uncommonproportions'),q*abs(2*prop-1))
    for n,w in extra: add(P,n,w)
    return P
BN=[b['name'] for b in BM['bones']]; BI={n:i for i,n in enumerate(BN)}; PAR=np.array([BI.get(b['parent'],-1) for b in BM['bones']]); 
ORD=[]; 
def _o():
    ch={}; [ch.setdefault(p,[]).append(i) for i,p in enumerate(PAR)]; st=[*ch[-1]]
    while st: i=st.pop(); ORD.append(i); st+=ch.get(i,[])
_o()
def skinw():
    from scipy.sparse import csr_matrix
    o=BA['wOff']; return csr_matrix((BA['wVal'].astype('f8'),BA['wBone'].astype('i4'),o.astype('i8')),(NV,len(BN)))
WB=skinw()
def joints(P): J=BM['joints']; H=np.array([P[J[b['head']]].mean(0) for b in BM['bones']]); T=np.array([P[J[b['tail']]].mean(0) for b in BM['bones']]); return H,T
def rot(ax,deg): ax=np.asarray(ax,float); ax=ax/np.linalg.norm(ax); a=np.radians(deg); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
def arc(a,b):
    a=a/np.linalg.norm(a); b=np.asarray(b,float)/np.linalg.norm(b); v=np.cross(a,b); c=a@b; s=np.linalg.norm(v)
    return np.eye(3) if s<1e-7 else rot(v/s,np.degrees(np.arctan2(s,c)))
class Pose:
    """x is the person's left, y up, z forward. Limb directions are given for the left side; right side mirrors x."""
    def __init__(s,**k): s.k=k
    def solve(s,P):
        H,T=joints(P); k=s.k; n=len(BN); G=np.zeros((n,3,3)); X=np.zeros((n,3)); L={}
        sp=np.array(k.get('spine',(0,0,0)),float); nk=np.array(k.get('neck',(0,0,0)),float); curl=k.get('curl',(18,18)); eul=lambda e:rot([0,1,0],e[2])@rot([1,0,0],e[0])@rot([0,0,1],e[1])
        for i in ORD:
            nm=BN[i]; p=PAR[i]; Gp=np.eye(3) if p<0 else G[p]; X[i]=H[i] if p<0 else Gp@(H[i]-H[p])+X[p]; R=np.eye(3); d=T[i]-H[i]; sd=1 if nm.endswith('.L') else -1; f=np.array([sd,1,1]); S='L' if sd>0 else 'R'; b=nm.split('.')[0]
            def aim(v): 
                D=Gp@d if b not in L.get('lim',{}) else Gp@d; return arc(Gp@d,np.asarray(v,float)*f)
            if nm=='root': R=eul(k.get('root',(0,0,0)))
            elif b in('spine04','spine03','spine02'): R=eul(sp/3)
            elif b in('neck01','neck02','head'): R=eul(nk/3)
            elif b=='clavicle' and 'cl'+S in k: R=rot([0,0,1],sd*k['cl'+S])
            elif b=='upperarm01' and 'ua'+S in k: u=T[BI['upperarm02.'+S]]-H[i]; R=arc(Gp@u,np.asarray(k['ua'+S],float)*f); R=rot(np.asarray(k['ua'+S],float)*f,sd*k.get('ut'+S,0))@R
            elif b=='lowerarm01' and 'fa'+S in k: u=T[BI['lowerarm02.'+S]]-H[i]; R=arc(Gp@u,np.asarray(k['fa'+S],float)*f); R=rot(np.asarray(k['fa'+S],float)*f,sd*k.get('ft'+S,0)*.5)@R
            elif b=='lowerarm02' and 'ft'+S in k: R=rot(np.asarray(k['fa'+S],float)*f,sd*k['ft'+S]*.5)
            elif b=='wrist' and 'hd'+S in k: u=H[BI['finger3-1.'+S]]-H[i]; R=arc(Gp@u,np.asarray(k['hd'+S],float)*f)
            elif b.startswith('finger'):
                c=curl[0 if sd>0 else 1]; fi=int(b[6]); w=BI['wrist.'+S]; across=G[w]@(H[BI['finger2-1.'+S]]-H[BI['finger5-1.'+S]]); a=across/np.linalg.norm(across); c=c if np.isscalar(c) else c[fi-1]; R=rot(a,-sd*c*(1. if fi>1 else .35)*(1.15 if b[-1]=='2' else .9)) if fi>1 else rot(G[w]@((H[BI['finger3-1.'+S]]-H[w])/np.linalg.norm(H[BI['finger3-1.'+S]]-H[w])),sd*c*.5)
            elif b=='upperleg01' and 'th'+S in k: u=T[BI['upperleg02.'+S]]-H[i]; R=arc(Gp@u,np.asarray(k['th'+S],float)*f); R=rot(np.asarray(k['th'+S],float)*f,sd*k.get('tt'+S,0))@R
            elif b=='lowerleg01' and 'sh'+S in k: u=T[BI['lowerleg02.'+S]]-H[i]; R=arc(Gp@u,np.asarray(k['sh'+S],float)*f)
            elif b=='foot' and 'fo'+S in k: R=rot(Gp@np.array([1.,0,0]),k['fo'+S])
            G[i]=R@Gp
        return G,X,H
def skin(P,W,G,X,H):
    """P in the unposed body frame, W sparse weights"""
    o=np.zeros_like(P); W=W.tocsc()
    for b in range(W.shape[1]):
        a,z=W.indptr[b],W.indptr[b+1]
        if a==z: continue
        i=W.indices[a:z]; o[i]+=W.data[a:z,None]*((P[i]-H[b])@G[b].T+X[b])
    return o
class Proxy:
    def __init__(s,file):
        m,a=pack(file); s.m=m; s.r=a['refs'].reshape(-1,3).astype(int); s.w=a['weights'].reshape(-1,3).astype('f8'); s.o=a['offsets'].reshape(-1,3).astype('f8'); s.fs=a['faceSizes'].astype(int); s.fv=a['faceVerts'].astype(int); s.fu=a['faceUVs'].astype(int); s.uv=a['uvs'].reshape(-1,2); s.dele=a.get('deleteVerts',np.zeros(0)).astype(int)
    def fit(s,P,off=1.0):
        sc=np.array([abs(P[int(q[0])][i]-P[int(q[1])][i])/q[2] if q else 1. for i,q in enumerate(s.m['scale'])]) if s.m.get('scale') else np.ones(3); return (P[s.r]*s.w[...,None]).sum(1)+s.o*sc*off
    def weights(s):
        from scipy.sparse import csr_matrix, diags
        n=len(s.r); M=csr_matrix((np.clip(s.w,0,None).ravel(),(np.repeat(np.arange(n),3),s.r.ravel())),(n,NV))@WB; t=np.asarray(M.sum(1)).ravel(); return diags(1/np.maximum(t,1e-9))@M
def faces(fs,fv,fu,uv,keep=None):
    """-> list of (quads),(tris) with per-corner uvs"""
    st=np.r_[0,np.cumsum(fs)[:-1]]; F=[];U=[]
    for k in(4,3):
        q=np.where(fs==k)[0]
        if keep is not None: q=q[keep[q]]
        if len(q): ix=st[q][:,None]+np.arange(k); F.append(fv[ix]); U.append(uv[fu[ix]].reshape(-1,2))
    return F,np.concatenate(U) if U else np.zeros((0,2))
BF=BA['faceVerts'].reshape(-1,4).astype(int); BU=BA['faceUVs'].reshape(-1,4).astype(int); BUV=BA['uvs'].reshape(-1,2)
def zup(V): return np.stack([V[:,0],-V[:,2],V[:,1]],-1)*.1
