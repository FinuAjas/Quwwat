"""Copies the finished files from the working folder into public/live3d and updates the download list (manifest.py).
Some steps write their file straight into public/live3d; this one is for all others."""
from live_paths import *
import filecmp,glob,shutil,subprocess
OUT=LIVE+'out/'; PLAN=[(LIVE+'raw/cars_place.json','cars.json'),(OUT+'trees.bin','trees/trees.bin')]
PLAN+=[(OUT+f,f) for f in('ground-kind.png','people-near.bin','people-near.json','people.bin','people.json','places.bin','places.json','rocks.bin','rocks.json','site.glb','stage.webp')]
for src,dst in(('sky/','sky/'),('plants/','plants/'),('tex/','surface/'),('128/','trees/128/'),('64/','trees/64/')): PLAN+=[(f,dst+os.path.basename(f)) for f in sorted(glob.glob(OUT+src+'*'))]
new=0
for src,dst in PLAN:
    if not os.path.exists(src): print('not built here, kept as it is:',dst); continue
    if os.path.exists(WEB+dst) and filecmp.cmp(src,WEB+dst,False): continue
    os.makedirs(os.path.dirname(WEB+dst),exist_ok=True); shutil.copyfile(src,WEB+dst); new+=1; print('new:',dst)
print(new,'of',len(PLAN),'files changed'); sys.exit(subprocess.run([sys.executable,os.path.join(HERE,'manifest.py')]).returncode)
