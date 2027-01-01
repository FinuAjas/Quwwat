"""Bodies, places, colours x light -> two plain containers for encode.mjs: people (middle + far detail, garlands, bulbs, wires) and people-near (full detail)"""
from live_paths import *
import numpy as np,json,sys,os; from scipy.spatial import cKDTree
S=LIVE; R=S+'raw/'; L=json.load(open(R+'people_list.json'))+json.load(open(R+'decor_list.json')); J=json.load(open(R+'people_lod.json')); B=open(R+'people_lod.bin','rb').read(); Z=np.load(R+'people_light.npz'); soft_,sun_,start=Z['soft'],Z['sun'],Z['start']; U=6000; CM=10.; MOVE=.3
f4=lambda q:np.frombuffer(B,'<f4',q[1],q[0]).reshape(-1,3); u4=lambda q:np.frombuffer(B,'<u4',q[1],q[0])
class Box:
    def __init__(s): s.b=bytearray()
    def put(s,a,kind):
        a=np.ascontiguousarray(a); o=len(s.b); s.b+=a.tobytes()
        while len(s.b)%4: s.b.append(0)
        return dict(o=o,n=len(a),s=int(a.nbytes//len(a)),t=kind)
def pos(v): q=np.zeros((len(v),4),'<i2'); q[:,:3]=np.round(v*U); return q
code=lambda c:np.round(np.cbrt(np.clip(np.asarray(c,'f8')/CM,0,1))*255)
def col(c): q=np.zeros((len(c),4),'u1'); q[:,:3]=code(c); return q
def idx(t,n): return t.astype('<u2' if n<65536 else '<u4')
def smooth(x,t,nr,it):
    """evens out the noise of the soft light between neighbours that face the same way"""
    e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; w=np.maximum((nr[e[:,0]]*nr[e[:,1]]).sum(1),0)**2+1e-3; n=len(x); W=np.bincount(e[:,0],w,n)+1.
    for _ in range(it): x=(x+np.stack([np.bincount(e[:,0],w*x[e[:,1],k],n) for k in range(3)],1))/W[:,None]
    return x
def folds(E,v,k):
    """the inside of narrow folds: cloth lets some of the light around it through, so it is never quite black"""
    i=np.nonzero(k>=6)[0]
    if len(i)<32: return E
    d,n=cKDTree(v[i]).query(v[i],k=32,distance_upper_bound=.09); ok=np.isfinite(d); g=np.where(ok[...,None],E[i][np.where(ok,n,0)],0).sum(1)/ok.sum(1)[:,None]; E=E.copy(); E[i]=np.maximum(E[i],.22*g); return E
def visible(E,v,k):
    """weights for the simpler levels: points under a hem or a sleeve, black because nothing reaches them, must not darken the cloth or skin beside them"""
    y=E.mean(1); w=np.ones(len(v))
    for h in np.unique(k):
        i=np.nonzero(k==h)[0]; d,n=cKDTree(v[i]).query(v[i],k=min(24,len(i)),distance_upper_bound=.05); ok=np.isfinite(d); w[i]=np.clip(y[i]/(.4*np.where(ok,y[i][np.where(ok,n,0)],0).max(1)+1e-6),.02,1)
    return w
def group(q):
    """about ten people per mesh, so each mesh can choose its own detail"""
    p=np.array(q['M'])[:2,3]; z=q['zone']
    if z=='wedding': c=np.array([-32.05,-10.65]); a=(np.degrees(np.arctan2(*(p-c)[::-1]))+360)%360; return 'wedding-stage' if np.array(q['M'])[2,3]<5.6 else f'wedding-{int(a//50)}'
    return ('play-0' if p[0]<-75 else 'play-1') if z=='play' else z
def moves(b):
    """way of every vertex from the pose with the hands apart to the one with the hands together; cloth that was draped differently follows the skin under it"""
    A,Bp=[np.load(R+f'people/{b[:-1]}{k}.npz',allow_pickle=True) for k in 'AB']; pa,pb=A['pos'],Bp['pos']; d=np.zeros_like(pa); ok=np.zeros(len(pa),bool); la,lb=[[str(x).replace(b[:-1]+k,'') for x in z['lab']] for z,k in((A,'A'),(Bp,'B'))]
    for m,l in enumerate(la):
        ia,ib=np.unique(A['tri'][A['mat']==m]),np.unique(Bp['tri'][Bp['mat']==m])
        if l==lb[m] and l[:2] not in('sl','ku','hj'): d[ia]=pb[ib]-pa[ia]; ok[ia]=True   # draped cloth is numbered differently in the two poses
    if not ok.all():
        skin=np.zeros(len(pa),bool); skin[np.unique(A['tri'][A['mat']==la.index('skin')])]=True; under=skin&ok&(A['ao']<.12)   # without the open hands
        g=~ok; w,i=cKDTree(pa[under]).query(pa[g],k=40); w=np.exp(-.5*((w-w[:,:1])/.012)**2); d[g]=(d[under][i]*w[...,None]).sum(1)/w.sum(1)[:,None]
        t=A['tri'][g[A['tri']].all(1)]; e=np.r_[t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]; e=np.r_[e,e[:,::-1]]; n=np.maximum(np.bincount(e[:,0],minlength=len(pa)),1)[:,None]
        for _ in range(12): d[g]=(.4*d+.6*np.stack([np.bincount(e[:,0],d[e[:,1],k],len(pa)) for k in range(3)],1)/n)[g]
        print('follows the skin',b,int(g.sum()))
    t=cKDTree(pa); return lambda v:d[t.query(v)[1]]
mid,near=Box(),Box(); bodies={};nb={};people=[];np_=[]; use=sorted({q['body'] for q in L}); mean=[]
for b in use:
    j=J[b]; v=f4(j['pos']); n0,n1,n2=j['verts']; bodies[b]=dict(pos=mid.put(pos(v[:n1]),'v'),idx=[mid.put(idx(u4(j['idx'][1]),n1),'i'),mid.put(idx(u4(j['idx'][2]),n1),'i')],n=[n1,n2]); nb[b]=dict(pos=near.put(pos(v),'v'),idx=near.put(idx(u4(j['idx'][0]),n0),'i'))
for i,q in enumerate(L):
    b=q['body']
    j=J[b]; v=f4(j['pos']); nr=f4(j['nor']); out={o['name']:o for o in j['outfits']}; a=f4(out[q['mesh']]['col']).copy(); t=u4(j['idx'][0]).reshape(-1,3); s0,s1=start[i],start[i+1]; so=smooth(soft_[s0:s1],t,nr,4); su=smooth(sun_[s0:s1],t,nr,1); k=u4(j['kind']); E=folds(so+su,v,k)
    c=a*E; lit=visible(E,v,k); mean.append(c.mean(0)); M=np.array(q['M'])[:3]; p=dict(body=b,M=[round(float(x),5) for x in M.ravel()],group=group(q)); e=dict(col=near.put(col(c),'v')); p['col']=[]
    for lv in(1,2):
        m=j['verts'][lv]; w=np.zeros(len(v),int)   # mean colour of the points around, of the same kind: skin under the hair must not lighten it
        for h in np.unique(k): i=np.nonzero(k==h)[0]; g=i[i<m]; w[i]=g[cKDTree(v[g]).query(v[i])[1]] if len(g) else m
        n=np.bincount(w,lit,m+1); around=np.stack([np.bincount(w,c[:,h]*lit,m+1) for h in range(3)],1)/np.maximum(n,1e-9)[:,None]; at=w[:m]; own=at<m   # two points at the same place share one mean: counted alone, the second would have no colour and stay black
        p['col'].append(mid.put(col(np.where(own[:,None],around[np.minimum(at,m-1)],c[:m])),'v'))
    if q.get('clap') is not None:
        mv=moves(b)(v); m=np.zeros((len(v),4),'i1'); m[:,:3]=np.clip(np.round(mv/MOVE*127),-127,127); p['clap']=round(q['clap'],3); p['move']=mid.put(m[:j['verts'][1]],'v'); e['move']=near.put(m,'v')
    people.append(p); np_.append(e)
z=np.load(R+'flowers.npz'); FL=np.load(R+'flower_light.npy'); c0=np.array([-32.2,-10.5,7.0]); back=FL[:,[1,0,3,2,5,4]]; c=z['colour'][:,None]*(.68*FL+.32*back); q=np.zeros((len(FL),4),'<i2'); q[:,:3]=np.round((z['at']-c0)*U); q[:,3]=np.round(z['size']*1e4); lt=np.zeros((len(FL),20),'u1'); lt[:,:18]=code(c).reshape(-1,18); order=np.lexsort((z['at'][:,2].round(1),z['at'][:,0].round(2)))
far=np.arange(len(FL))%3==0
fl=dict(count=len(FL),at=mid.put(q[order],'v'),light=mid.put(lt[order],'v'),origin=[float(x) for x in c0])
glow=json.load(open(R+'glow.json')); G=[dict(r=r,c=[round(x*e,2) for x in c],at=[[round(float(x),3) for x in g[:3]] for g in glow if g[3]==r]) for r,c,e in((.024,(1,.62,.27),26.),(.011,(1,.50,.13),70.))]
wires=json.load(open(R+'wires.json'))
json.dump(dict(unit=U,bright=CM,move=MOVE,bodies=bodies,people=people,flowers=fl,glow=G,wires=wires),open(R+'people_mid.json','w')); json.dump(dict(bodies=nb,people=np_),open(R+'people_near.json','w')); open(R+'people_mid.bin','wb').write(mid.b); open(R+'people_near.bin','wb').write(near.b); from collections import Counter; print('raw KB',len(mid.b)//1024,len(near.b)//1024,len(people),Counter(p['group'] for p in people)); print('mean colour',np.mean(mean,0).round(3),'flowers',c.mean((0,1)).round(3))
