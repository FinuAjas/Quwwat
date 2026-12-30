"""The small repeating stone picture for close-up rocks -> surface/rock.webp (colour divided by its average, square root, 1 = four times the average) and surface/rock-normal.webp"""
from live_paths import *
import numpy as np; from PIL import Image
A='dl/enviro/package/asset/rock_05_2k_jpg/rock_05_'; R=WEB+'surface/'; small=lambda f:Image.open(A+f).convert('RGB').resize((512,512),Image.LANCZOS)
d=(np.asarray(small('diff_2k.jpg'),'f4')/255)**2.2; q=np.sqrt(np.clip(d/d.mean((0,1))*.25,0,1)); Image.fromarray((q*255+.5).astype('u1')).save(R+'rock.webp',quality=72,method=6); small('nor_2k.jpg').save(R+'rock-normal.webp',quality=76,method=6)
print([(f,os.path.getsize(R+f)//1024,'KB') for f in('rock.webp','rock-normal.webp')])
