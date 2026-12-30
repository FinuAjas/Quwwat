"""Builds the plant, car, nature and people libraries that shot.py needs. Finished ones are skipped."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'lib'))
from paths import S

STEPS = [('flora.blend', ['build_flora.py']), ('nature.blend', ['build_nature.py']), ('car_concept.blend', ['build_concept.py'])]
STEPS += [(f'car_{k}.blend', ['build_cars.py', k]) for k in ('suv', 'hatch', 'sedan')]
STEPS += [(f'cast_{g}.blend', ['build_people.py', g]) for g in ('g1', 'g2', 'g3', 'g4', 'g5', 's1', 's2', 's3')]
for out, cmd in STEPS:
    if os.path.exists(os.path.join(S, out)):
        print('have', out)
        continue
    print('building', out, flush=True)
    subprocess.run([sys.executable, os.path.join(HERE, cmd[0]), *cmd[1:]], cwd=S, check=True, stdout=subprocess.DEVNULL)
