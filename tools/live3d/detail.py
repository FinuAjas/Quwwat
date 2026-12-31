"""Fine structure of the ground, seen from straight above, as one repeating picture (1.6 m wide): red = lawn, green = forest floor, blue = asphalt. Mid grey = no change."""
from live_paths import *
import sys; from bl import *; import bake_impostors as I; from PIL import Image; from scipy.ndimage import gaussian_filter
S=MOCK+'/'; W=1.6; px=768
def lawn():
    reset(); s=bpy.context.scene; ms=[I.load(n) for n in('lawnA','lawnB')]; rng=np.random.default_rng(3)
    for i in range(50):
        p=(np.array([i%5,i//5%5])+.5+rng.uniform(-.3,.3,2)+(i>=25)*.5)*W/5%W; a=rng.random()*6.283; k=rng.uniform(1.0,1.5)
        for dx in(-W,0,W):
            for dy in(-W,0,W):
                q=p+[dx,dy]
                if -.45<q[0]<W+.45 and -.45<q[1]<W+.45: o=obj(ms[i%2],'l'); o.matrix_world=Matrix.Translation((*q,0))@Matrix.Rotation(a,4,'Z')@Matrix.Scale(k,4)
    obj(mesh_data('g',np.array([[-3,-3,0],[5,-3,0],[5,5,0],[-3,5,0.]]),np.array([[0,1,2,3]]),mats=[plain('g',(.05,.04,.02),1)]),'g'); l=bpy.data.lights.new('sun','SUN'); l.energy=3; l.angle=math.radians(1.5); so=bpy.data.objects.new('sun',l); so.matrix_world=Vector((-.62,-.39,.68)).to_track_quat('Z','Y').to_matrix().to_4x4(); s.collection.objects.link(so)
    g=G('w',True); b=g.n('Background'); b.inputs[0].default_value=(.8,.9,1,1); b.inputs[1].default_value=1.; s.world=g.done(b.outputs[0]); cam=bpy.data.cameras.new('c'); cam.type='ORTHO'; cam.ortho_scale=W; co=bpy.data.objects.new('c',cam); s.collection.objects.link(co); s.camera=co; co.location=(W/2,W/2,5); cycles(px,px,48,0,denoise=False,bounces=(3,2,1,2,4),clamp=4); s.view_settings.view_transform='Raw'; f=s.render.image_settings; f.file_format='OPEN_EXR'; f.color_depth='16'; s.render.filepath='/dev/shm/lawn.exr'; bpy.ops.render.render(write_still=True)
    import OpenEXR; ch=OpenEXR.File('/dev/shm/lawn.exr').channels(); a=ch['RGBA'].pixels if 'RGBA' in ch else ch['RGB'].pixels; return np.asarray(a,'f4')[...,:3]
def norm(L,big,gain):
    """keep only the fine structure, centred on .5"""
    L=np.log(np.maximum(L,1e-4)); L=L-gaussian_filter(L,big,mode='wrap'); return np.clip(.5+L/L.std()*gain,0,1)
a=lawn(); print('lawn mean',a.mean((0,1)).round(3)); Lw=a@np.array([.2126,.7152,.0722]); Image.fromarray((np.clip(a/np.percentile(a,99),0,1)**(1/2.2)*255).astype('u1')).save(LIVE+'t_lawn.png')
f=np.asarray(Image.open(S+'dl/enviro/package/asset/forrest_ground_03_2k_jpg/forrest_ground_03_diff_2k.jpg').convert('RGB').resize((px,px),1),'f4')/255; f=(f**2.2)@np.array([.2126,.7152,.0722])
r=np.random.default_rng(1); n=lambda s:(lambda q:(q-q.mean())/q.std())(gaussian_filter(r.normal(size=(px,px)),s,mode='wrap')); st=n(1.1)+.7*n(2.2)+.35*n(5); asph=np.clip(.5+.13*np.where(st>0,st*1.1,st*.8),0,1)
im=np.stack([norm(Lw,24,.17),norm(f,40,.17),asph],-1); im=np.asarray(Image.fromarray((im*255+.5).astype('u1')).resize((512,512),1)); o=WEB+'surface/ground-detail.webp'; Image.fromarray(im).save(o,quality=70,method=6); print(os.path.getsize(o)//1024,'KB',im.mean((0,1)).round(1)); Image.fromarray(im).save(LIVE+'t_detail.png')
