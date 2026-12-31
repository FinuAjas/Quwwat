"""Reads the calibration lines (stdin) and updates the per-type gains in data/leaf_match.json, then in trees.json."""
from live_paths import *
import sys,json,re,os
f=HERE+'/data/leaf_match.json'; g=json.load(open(f)) if os.path.exists(f) else {}
for n,a,b in re.findall(r'(\w+) sun ([\d.,]+) sky ([\d.,]+)',sys.stdin.read()):
    q=[float(x) for x in (a+','+b).split(',')]; o=g.get(n,[1]*6); g[n]=[round(x/max(y,.05),3) for x,y in zip(o,q)]
open(f,'w',newline='\n').write('{\n'+',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k,v in g.items())+'\n}\n'); print(len(g),'plants')
for p in(LIVE+'out/plants/trees.json',WEB+'plants/trees.json'):
    d=json.load(open(p)); [d['types'][n].__setitem__('match',v) for n,v in g.items() if n in d['types']]; json.dump(d,open(p,'w'),separators=(',',':'))
