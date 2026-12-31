"""Reads the project's GLB files (quantized, instanced) into plain numpy arrays. Y-up metres in, Blender Z-up metres out.
Cars, plants and rocks that the source model has taken out (`removed`, see takeOut in src/model/geom.js) come back as matrices of
size 0 in their old places: every step draws one random sequence over all items, so it has to count them and then leave them out (gone)."""
import json, struct, numpy as np
CT={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
from paths import MODELS
FILES=['mountain-courtyard.glb','mountain-courtyard-vegetation.glb','mountain-courtyard-details.glb']
Z=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1.]])          # Y-up -> Z-up
def _acc(g,b,i):
    a=g['accessors'][i]; v=g['bufferViews'][a['bufferView']]; dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]
    o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride') or dt.itemsize*n
    raw=np.frombuffer(b,'u1',count=st*(a['count']-1)+dt.itemsize*n,offset=o)
    if st==dt.itemsize*n: r=raw.view(dt).reshape(a['count'],n)
    else: r=np.lib.stride_tricks.as_strided(raw,(a['count'],st))[:,:dt.itemsize*n].copy().view(dt).reshape(a['count'],n)
    r=r.astype('f8') if dt.kind=='f' or a.get('normalized') else r
    if a.get('normalized'): r=np.maximum(r/np.iinfo(dt).max,-1)
    return r
def trs(t=(0,0,0),q=(0,0,0,1),s=(1,1,1)):
    x,y,z,w=q; m=np.eye(4)
    m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])*np.array(s); m[:3,3]=t; return m
def gone(m): return abs(m[0,0])+abs(m[1,0])+abs(m[2,0])<1e-6     # an item that has been taken out
def load(files=FILES):
    out=[]
    for f in files:
        first=len(out)
        d=open(MODELS+f,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; g=json.loads(d[20:20+n]); b=d[20+n+8:]
        par={c:i for i,nd in enumerate(g['nodes']) for c in nd.get('children',[])}
        def world(i):
            nd=g['nodes'][i]; m=np.array(nd['matrix']).reshape(4,4).T if 'matrix' in nd else trs(nd.get('translation',(0,0,0)),nd.get('rotation',(0,0,0,1)),nd.get('scale',(1,1,1)))
            return world(par[i])@m if i in par else m
        cut={n:np.array(at,int) for nd in g['nodes'] for n,at in nd.get('extras',{}).get('removed',{}).items()}
        for i,nd in enumerate(g['nodes']):
            if 'mesh' not in nd: continue
            W=world(i); inst=nd.get('extensions',{}).get('EXT_mesh_gpu_instancing')
            if inst:
                A={k:_acc(g,b,v) for k,v in inst['attributes'].items()}; N=len(next(iter(A.values())))
                T=A.get('TRANSLATION',np.zeros((N,3))); R=A.get('ROTATION',np.tile([0,0,0,1.],(N,1))); S=A.get('SCALE',np.ones((N,3)))
                IM=np.stack([W@trs(T[k],R[k],S[k]) for k in range(N)]); at=cut.get(nd.get('name'),())
                if len(at): IM=np.insert(IM,at-np.arange(len(at)),np.diag([0,0,0,1.]),axis=0)
            else: IM=W[None]
            for p in g['meshes'][nd['mesh']]['primitives']:
                at={k:_acc(g,b,v) for k,v in p['attributes'].items()}
                P=at['POSITION'].astype('f8'); idx=_acc(g,b,p['indices']).ravel().astype('i8') if 'indices' in p else np.arange(len(P))
                # quantized positions carry their de-quantising transform in the node: keep the mesh in real metres
                out.append(dict(name=nd.get('name',f'n{i}'),mat=g['materials'][p['material']]['name'],P=P,F=idx.reshape(-1,3),
                    N=at.get('NORMAL'),UV=at.get('TEXCOORD_0'),C=at.get('COLOR_0'),M=IM,inst=bool(inst)))
        names=list(cut)
        for n in names:   # a mesh whose items are all gone: an empty one in its place
            if len(cut[n]) and not any(o['name']==n for o in out[first:]):
                before=names[:names.index(n)]; i=max((k+1 for k,o in enumerate(out) if k>=first and o['name'] in before),default=first)
                out.insert(i,dict(name=n,mat='',P=np.zeros((0,3)),F=np.zeros((0,3),'i8'),N=None,UV=None,C=None,M=np.tile(np.diag([0,0,0,1.]),(len(cut[n]),1,1)),inst=True))
    return out
def to_z(M): return Z@M
def baked(o):
    """World-space Z-up vertices of a non-instanced part."""
    M=Z@o['M'][0]; return o['P']@M[:3,:3].T+M[:3,3]
