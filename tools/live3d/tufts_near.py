"""Pictures of grass tufts and ferns: three upright cards through the middle and, for ferns, one lying card seen from above. -> raw/near/tuft_<name>.npz"""
from live_paths import *
from plants_near import *
def light_mats(me,what): return [emission(m,what) if m else None for m in me.materials]
def shot(name,W=128,H=96,top=False):
    t0=time.time(); reset(); me=I.load(name); n=len(me.vertices); v=np.empty(n*3,'f4'); me.vertices.foreach_get('co',v); v=v.reshape(-1,3); r=float(np.percentile(np.hypot(v[:,0],v[:,1]),99.5)); h=float(np.percentile(v[:,2],99.8)); w=2*r*1.02; hh=w*H/W; k=max(1,h*1.02/hh); w*=k; hh*=k
    sets={q:light_mats(me,q) for q in('front','through','normal')}; studio(W,H,w); out=[]; views=[0,60,120]+(['top'] if top else [])
    for a in views:
        o=obj(me,'t'); R=Matrix.Rotation(math.radians(-90),4,'X')@Matrix.Rotation(math.radians(-a),4,'Z') if a!='top' else Matrix.Identity(4); o.matrix_world=(Matrix.Translation((0,-hh/2,0)) if a!='top' else Matrix.Identity(4))@R
        if a=='top': bpy.context.scene.camera.data.ortho_scale=2*r*1.02; bpy.context.scene.render.resolution_y=W
        res=[]
        for q in('front','through','normal'):
            for i in range(len(me.materials)): me.materials[i]=sets[q][i]
            res.append(snap())
        out.append(np.stack(res)); bpy.data.objects.remove(o)
    d=dict(img=np.stack(out[:3]).astype('f2'),w=w,h=hh,H=h,R=r)
    if top: d['top']=out[3].astype('f2')
    np.savez(D+'tuft_'+name+'.npz',**d); print('TUFT',name,'w,h',round(w,2),round(hh,2),'H',round(h,2),'cover',d['img'][:,0,...,3].mean().round(3),round(time.time()-t0,1),'s',flush=True)
if __name__=='__main__':
    for n in sys.argv[1].split(','): shot(n,top=n.startswith('fern'))
