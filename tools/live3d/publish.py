"""Copies the finished files from the working folder into public/live3d and updates the download list (manifest.py).
Some steps write their file straight into public/live3d; this one is for all others. After new photographs of the trees it also
works out their outlines again (tree_outlines.py), which are part of trees.json on the site."""
from live_paths import *
import filecmp,glob,json,shutil,subprocess
OUT=LIVE+'out/'; PLAN=[(LIVE+'raw/cars_place.json','cars.json'),(OUT+'trees.bin','trees/trees.bin')]
PLAN+=[(OUT+f,f) for f in('ground-kind.png','people-near.bin','people-near.json','people.bin','people.json','places.bin','places.json','rocks.bin','rocks.json','site.glb')]+[(f,os.path.basename(f)) for f in sorted(glob.glob(OUT+'details-*')) if not f.endswith('details-print.png')]   # the print sheet itself goes to surface/
for src,dst in(('sky/','sky/'),('plants/','plants/'),('tex/','surface/'),('128/','trees/128/'),('64/','trees/64/')): PLAN+=[(f,dst+os.path.basename(f)) for f in sorted(glob.glob(OUT+src+'*'))]
def same(a,b):
    if not a.endswith('trees.json'): return filecmp.cmp(a,b,False)
    a,b=(json.load(open(f,encoding='utf-8')) for f in(a,b)); return {k:v for k,v in b.items() if k!='outline'}=={k:v for k,v in a.items() if k!='outline'}
new=[]
for src,dst in PLAN:
    if not os.path.exists(src): print('not built here, kept as it is:',dst); continue
    if os.path.exists(WEB+dst) and same(src,WEB+dst): continue
    os.makedirs(os.path.dirname(WEB+dst),exist_ok=True); shutil.copyfile(src,WEB+dst); new.append(dst); print('new:',dst)
print(len(new),'of',len(PLAN),'files changed')
if any(f.startswith(('trees/128/','trees/64/')) for f in new) and subprocess.run([sys.executable,os.path.join(HERE,'tree_outlines.py')]).returncode: sys.exit('tree_outlines.py failed')
sys.exit(subprocess.run([sys.executable,os.path.join(HERE,'manifest.py')]).returncode)
