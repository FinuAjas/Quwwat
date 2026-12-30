import sys,json,os,subprocess; import os; sys.path[:0]=[os.path.join(os.path.dirname(os.path.abspath(__file__)),'lib'),os.path.dirname(os.path.abspath(__file__))]; import shots
n,W,H,spp=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); sh=shots.get(n); os.makedirs(sh['dir'],exist_ok=True); json.dump(sh,open(sh['dir']+'/shot.json','w'))
if '--sky' in sys.argv or not os.path.exists(sh['dir']+'/sky.npz'): print(subprocess.run([os.environ.get('MOCKUP_SKY_PYTHON',sys.executable),os.path.join(os.path.dirname(os.path.abspath(__file__)),'sky_for.py'),sh['dir']+'/shot.json',str(W),str(H),'1' if W>=1600 else '.5'],capture_output=True,text=True).stdout.strip())
import world, stage; w=world.World(sh); stage.build(w); reg=[tuple(map(int,a.split(','))) for a in next((k[9:] for k in sys.argv if k.startswith('--patches=')),'').strip('=').split(';') if a]
if reg: json.dump(reg,open(sh['dir']+'/patches.json','w'))
if not reg and os.path.exists(sh['dir']+'/patches.json'): os.remove(sh['dir']+'/patches.json')
w.shoot(W,H,spp,.05 if W<1600 else .03,regions=reg)
