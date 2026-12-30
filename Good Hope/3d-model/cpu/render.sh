#!/bin/bash
# Makes one picture on a Linux computer without a graphics card.
#   ./render.sh front|right|left|back result.png [quality, default 96]
# Needs: g++, libembree-dev, chromium, python3 with numpy, scipy, pillow, and the pyoidn package.
# OIDN_LIB = folder holding libOpenImageDenoise.so.2 (inside the pyoidn package: oidn/lib)
set -e
export GH_WORK=${GH_WORK:-/tmp/good-hope-3d}; H=$(cd "$(dirname "$0")" && pwd); O=$GH_WORK/out; S=$GH_WORK/scene/$1; mkdir -p "$O" "$S" "$GH_WORK/rend"
[ -x "$GH_WORK/pt" ] || g++ -std=c++17 -Ofast -march=native -fno-finite-math-only "$H/pt.cpp" -o "$GH_WORK/pt" -lembree4 -lpthread
[ -f "$O/a_litter.bin" ] || python3 "$H/run_linux.py" bake.html 600
rm -f "$O/$1_"{params,mats,env,bg,insts}.bin "$O/$1_meshes.json" # so a failed export stops here instead of drawing an old scene
python3 "$H/run_linux.py" "export.html?v=$1&bw=1920" 2400
for f in params mats env bg insts; do cp "$O/$1_$f.bin" "$S/$f.bin"; done
python3 -c "
import json,sys
O,S,v=sys.argv[1:]
open(S+'/meshes.txt','w').write(''.join(f'{O}/{f} {n} {t}\\n' for f,n,t in json.load(open(f'{O}/{v}_meshes.json'))))" "$O" "$S" "$1"
"$GH_WORK/pt" "$S" "$GH_WORK/rend/$1" 3840 2160 0 0 3840 2160 ${3:-96}
python3 "$H/finish.py" "$1" 3840 2160 "$2" $([ "$1" = left ] && echo flip)
