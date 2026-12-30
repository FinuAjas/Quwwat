"""Where things live.
LIVE = working folder of these scripts (.cache/live3d; set LIVE3D_WORK for another place), WEB = the files the site loads,
MOCK = working folder of the mockup scripts with the downloaded assets, plants and cars (.cache/mockups; MOCKUP_WORK), which is also the current folder."""
import os,sys
HERE=os.path.dirname(os.path.abspath(__file__)); REPO=os.path.dirname(os.path.dirname(HERE)); TOOLS=os.path.join(REPO,'tools','mockups'); LIB=os.path.join(TOOLS,'lib')
MOCK=os.path.abspath(os.environ.get('MOCKUP_WORK') or os.path.join(REPO,'.cache','mockups')); LIVE=os.path.join(os.path.abspath(os.environ.get('LIVE3D_WORK') or os.path.join(REPO,'.cache','live3d')),''); WEB=os.path.join(REPO,'public','live3d','')
for d in ('raw/near','raw/people','out/tex','out/plants','out/sky','out/64','out/128'): os.makedirs(LIVE+d,exist_ok=True)
os.makedirs(MOCK,exist_ok=True); os.chdir(MOCK); sys.path[:0]=[HERE,LIB,TOOLS]
