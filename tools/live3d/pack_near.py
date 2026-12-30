"""raw/near/* -> small web files for the close-up plants.
usage: pack_near.py trees|low   -> out/plants/<set>.webp (colour over coverage over leaf directions), <set>.bin, <set>.json"""
from live_paths import *
import numpy as np,sys,json,os,struct; from PIL import Image; from pack_impostors import pushpull,down
D=LIVE+'raw/near/'; O=LIVE+'out/plants/'; os.makedirs(O,exist_ok=True); which=sys.argv[1]; U=1800.; CS=.42; LS=dict(vis=1.,sky=1.,bounce=.03)
nz=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
ramp=lambda s:(lambda t:np.stack([np.interp(t,[a for a,_ in s],[c[i] for _,c in s]) for i in range(3)],-1))
COCO=ramp([(0,(.13,.20,.022)),(.3,(.070,.130,.016)),(.62,(.055,.100,.014)),(.8,(.16,.145,.025)),(.95,(.22,.145,.055)),(1,(.17,.105,.045))]); ARECA=ramp([(0,(.10,.19,.025)),(.4,(.055,.125,.018)),(1,(.10,.13,.02))]); NUT=ramp([(0,(.13,.19,.03)),(.55,(.26,.20,.035)),(1,(.20,.10,.03))])
W=1024; rows=[]; cells={}; y=0
def cell(c,a,n): 
    """c colour, a coverage, n direction (h,w,*) -> filled so edges never pick up black"""
    h,w=a.shape; s=128; p=np.zeros((max(h,w),)*2+(6,),'f4'); q=np.zeros((max(h,w),)*2,'f4'); p[:h,:w]=np.dstack([c,n]); q[:h,:w]=np.where(a>.06,a,0); f=pushpull(p,q)[:h,:w]; return f[...,:3],a,nz(f[...,3:]+1e-6)
def put(name,cs,**k):
    """cs: list of equal cells laid out in rows"""
    global y; h,w=cs[0][1].shape; per=W//w; cells[name]=dict(y=y,w=w,h=h,n=len(cs),per=per,**k)
    for r in range(0,len(cs),per):
        R=[np.zeros((h,W,3),'f4'),np.zeros((h,W),'f4'),np.zeros((h,W,3),'f4')]; R[2][...,2]=1
        for i,c in enumerate(cs[r:r+per]):
            for a,b in zip(R,c): a[:,i*w:i*w+w]=b
        rows.append(R); y+=h
def photos(kind):
    z=np.load(D+f'photo_{kind}.npz'); im=z['img'].astype('f4'); A=np.clip(im[0,...,3],0,1); col=im[0,...,:3]/np.maximum(A,1e-3)[...,None]; nn=im[2,...,:3]/np.maximum(im[2,...,3:],1e-3)*2-1
    put(kind,[cell(col[v,j],A[v,j],nn[v,j]) for v in(0,1) for j in range(A.shape[1])],S=round(float(z['S']),4),ext=[[round(float(x),3) for x in e] for e in z['ext']],k=A.shape[1])
def pack_dir(v): return np.clip(np.round(nz(v)*127),-127,127).astype('i1')
def u8(v,s=1.): return (np.sqrt(np.clip(np.asarray(v)/s,0,1))*255+.5).astype('u1')
buf=bytearray(); types={}
def add(a): 
    while len(buf)%4: buf.append(0)
    o=len(buf); buf.extend(np.ascontiguousarray(a).tobytes()); return o
if which=='trees':
    for k in('mango','jack','rain','teak','ashoka'): photos(k)
    for k,rp in(('coco',COCO),('areca',ARECA)):
        z=np.load(D+f'frond_{k}.npz'); c=z['col'].astype('f4')*rp(np.array(.3)); a=z['a'].astype('f4'); h,w=a.shape; f=cell(c,a,z['n'].astype('f4')); put('frond_'+k,[f],base=[round(float(x),4) for x in rp(np.array(.3))])
    names=dict(mangoA='mango',mangoB='mango',mangoC='mango',jackA='jack',jackB='jack',teakA='teak',rainA='rain',rainB='rain',ashoka='ashoka'); bark=dict(mangoA=0,mangoB=1,mangoC=0,jackA=1,jackB=0,teakA=1,rainA=0,rainB=1,ashoka=1)
else:
    for k in('hedge','shrubA','shrubB','bougA','bougB','bedA','bedB'): photos(k)
    for k in('wildA','wildB','wildC','fernA','fernB'):
        z=np.load(D+f'tuft_{k}.npz'); im=z['img'].astype('f4'); A=np.clip(im[:,0,...,3],0,1); col=im[:,0,...,:3]/np.maximum(A,1e-3)[...,None]; nn=im[:,2,...,:3]/np.maximum(im[:,2,...,3:],1e-3)*2-1; put(k,[cell(col[j],A[j],nn[j]) for j in range(3)],size=[round(float(z['w']),3),round(float(z['h']),3)])
        if 'top' in z.files: im=z['top'].astype('f4'); A=np.clip(im[0,...,3],0,1); put(k+'_top',[cell(im[0,...,:3]/np.maximum(A,1e-3)[...,None],A,im[2,...,:3]/np.maximum(im[2,...,3:],1e-3)*2-1)],size=[round(2.04*float(z['R']),3)]*2,z=round(float(z['H'])*.62,3))
    names=dict(hedgeA='hedge',hedgeB='hedge',shrubA='shrubA',shrubB='shrubB',bougA='bougA',bougB='bougB',bedA='bedA',bedB='bedB'); bark={}
rng=np.random.default_rng(4)
def verts(P,N,extra): 
    """position 3 x int16, direction 3 x int8, then bytes"""
    n=len(P); return dict(pos=add(np.round(P*U).astype('<i2')),dir=add(pack_dir(N)),**{k:add(v) for k,v in extra.items()},n=n)
for name,kind in names.items():
    z=np.load(D+name+'.npz'); c=cells[kind]; ext=z['hi']-z['lo']; mid=(z['lo']+z['hi'])/2; m=z['m']+z['x']*mid[:,:1]+z['y']*mid[:,1:2]+z['z']*mid[:,2:3]; pe=np.array(c['ext']); n=len(m)
    # the best fitting of the photographed bunches (with a little chance, so neighbours differ), scaled to this bunch's size
    cost=np.abs(np.log(ext[:,None]/pe[None])).sum(2)+rng.random((n,len(pe)))*.8; v=cost.argmin(1); sc=np.clip(ext/pe[v],.6,1.5); order=rng.permutation(n)
    rec=np.zeros(n,dtype=[('p','<i2',3),('x','i1',3),('z','i1',3),('s','u1',3),('v','u1'),('l','u1',4)]); rec['p']=np.round(m*U); rec['x']=pack_dir(z['x']); rec['z']=pack_dir(z['z']); rec['s']=np.round(sc/1.5*255); rec['v']=v
    if which=='trees': b=z['bounce'].mean(0); rec['l']=np.stack([u8(z['vis']),u8(z['skyF']),u8(z['skyB']),u8(z['bounce'][:,1],.03)],1); extra=dict(tint=[round(float(q),3) for q in b/b[1]],bark=bark[name])
    else: rec['l']=np.stack([np.full(n,255,'u1'),u8(z['skyF']),u8(z['skyB']),np.zeros(n,'u1')],1); extra={}
    t=dict(kind=kind,H=round(float(z['H']),3),cards=[add(rec[order]),n],**extra); P=z['BV']; F=z['BF']; assert len(P)<65535
    if which=='trees': t['solid']=dict(**verts(P,z['BN'],dict(uv=np.round(z['BU']*2000).clip(-32000,32000).astype('<i2'),light=np.stack([u8(z['Bsun']),u8(z['Bsky']),u8(z['Bbounce'][:,1],.03),np.zeros(len(P),'u1')],1))),index=[add(F.astype('<u2')),F.size])
    else: nn=np.zeros_like(P); e=P[F]; fn=np.cross(e[:,1]-e[:,0],e[:,2]-e[:,0]); [np.add.at(nn,F[:,i],fn) for i in range(3)]; t['solid']=dict(**verts(P,nn,{}),index=[add(F.astype('<u2')),F.size])
    types[name]=t; print(name,'bunches',n,'scale',sc.mean(0).round(2),'triangles',n*4+len(F))
if which=='trees':
    for name in('cocoA','cocoB','cocoC','arecaA','arecaB'):
        z=np.load(D+name+'.npz'); co=name[:4]=='coco'; st=z['strips']; s=st.reshape(-1,15); rp=COCO if co else ARECA; base=rp(np.array(.3)); K=z['K']; r=z['R']; col=np.zeros((len(K),3))
        col[K==0]=(.17,.145,.115) if co else (.20,.19,.13); col[K==1]=(.23,.22,.05) if co else (.10,.19,.045); col[K==2]=NUT(r[K==2]); old=(K==1)&(r>.75); col[old]=(.20,.13,.05)
        t=dict(kind='frond_coco' if co else 'frond_areca',strips=dict(shape=list(st.shape[:3]),**verts(s[:,:3],s[:,3:6],dict(uv=np.stack([(np.clip(s[:,6],0,1)*255+.5).astype('u1'),(s[:,7]*255+.5).astype('u1')],1),tint=(np.clip(rp(s[:,8])/base/4,0,1)*255+.5).astype('u1'),light=np.stack([u8(s[:,9]),u8(s[:,10]),u8(s[:,11]),u8(s[:,13],.03)],1)))),tint=[round(float(q),3) for q in s[:,12:].mean(0)/s[:,13].mean()],bark=2 if co else 3)
        F=z['F']; t['solid']=dict(**verts(z['V'],z['N'],dict(uv=np.round(z['U']*2000).clip(-32000,32000).astype('<i2'),colour=np.c_[u8(col,.42),np.where(K==0,255,0).astype('u1')],light=np.stack([u8(z['sun']),u8(z['sky']),u8(z['bounce'][:,1],.03),np.zeros(len(K),'u1')],1))),index=[add(F.astype('<u2')),F.size]); types[name]=t; print(name,'triangles',len(F)+(st.shape[1]-1)*4*st.shape[0]//1)
H=y+(-y)%2; pad=lambda a:np.pad(a,((0,H-len(a)),(0,0))+((0,0),)*(a.ndim-2)); C,A,N=[pad(np.concatenate([r[i] for r in rows])) for i in range(3)]
grey=np.zeros((H+H//2,W),'f4'); grey[:H]=A; h2=down(N,2); grey[H:,:W//2]=h2[...,0]*.5+.5; grey[H:,W//2:]=h2[...,1]*.5+.5; im=np.concatenate([np.sqrt(np.clip(C/CS,0,1)),np.repeat(grey[...,None],3,-1)]); f=O+which+'.webp'; Image.fromarray((np.clip(im,0,1)*255+.5).astype('u1')).save(f,quality=int(sys.argv[2]) if len(sys.argv)>2 else 76,method=6)
json.dump(dict(unit=U,colour=CS,bounce=.03,size=[W,H],cells=cells,types=types),open(O+which+'.json','w'),separators=(',',':')); open(O+which+'.bin','wb').write(buf); print(which,'atlas',W,H,os.path.getsize(f)//1024,'KB data',len(buf)//1024,'KB json',os.path.getsize(O+which+'.json')//1024,'KB')
