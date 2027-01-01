#!/usr/bin/env python3
"""
Every step from the project's model (public/models) to the files of the live scene (public/live3d), in order.

    python tools/live3d/build.py                       # list the steps
    python tools/live3d/build.py pack_light publish    # run these steps, in the order of the list
    python tools/live3d/build.py --part ground         # run one part
    python tools/live3d/build.py --all                 # everything (hours, see README.md)

The output of a step goes to <working folder>/logs/<step>.log. The first step that fails stops the run.
"""
import argparse
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
LIVE = Path(os.environ.get('LIVE3D_WORK') or ROOT / '.cache' / 'live3d').resolve()
MOCK = Path(os.environ.get('MOCKUP_WORK') or ROOT / '.cache' / 'mockups').resolve()
TREES = 'mangoA,mangoB,mangoC,jackA,jackB,teakA,rainA,rainB,ashoka,cocoA,cocoB,cocoC,arecaA,arecaB'

# Whose body to turn into plain arrays, and in which scene each one is found. '' = everybody in the file.
CAST = {
    'world.blend': 'm_shirt m_old m_mundu f_abaya_walk m_tee m_stripe f_kurta_h f_kurta boy m_suit groom bride f_saree1 f_saree2 '
                   'f_abaya2 s_m1 s_m2 s_m3 s_boy s_f1 s_f2 s_f3 s_f4 s_boy.001 ' + ' '.join(
                       f's_{who}.00{n}' for who, last in (('m1', 7), ('m2', 7), ('m3', 6), ('f1', 6), ('f2', 6), ('f3', 6), ('f4', 7))
                       for n in range(1, last + 1)),
    'world2.blend': 'c_f4A c_m1A c_m2A.001 w_hold w_push m_photo m_shirt.001 boy.001 k_ride_b.001 k_ride_g.001 k_run_b.001 s_boy.002 '
                    's_m1.008 s_m2.008 s_m2.009 s_m3.007 s_m3.008 c_m1A.001 c_m1A.002 c_f4A.001 s_f1.007 s_f1.008 s_f2.007 s_f2.008 '
                    's_f3.007 s_f3.008 s_f4.008 s_f4.009',
    'cast_la.blend': '', 'cast_lb.blend': '', 'cast_lc.blend': '', 'cast_ld.blend': '',
    'cast_le.blend': 'c_m1B c_m2B c_m2A', 'cast_lg.blend': 'c_f4B', 'cast_lh.blend': 'girl',
}


def scene(name):
    return str((LIVE if name.startswith('world') else MOCK) / name)


def people():
    """One command per 17 people, so that several can run at the same time."""
    for file, names in CAST.items():
        names = names.split()
        for i in range(0, max(len(names), 1), 17):
            yield f"people_src.py {scene(file)} people {' '.join(names[i:i + 17])}".strip()


# (part, step, command, what it makes). The commands of a list do not depend on each other: four of them run at a time.
STEPS = [
    ('trees', 'make_sky', 'make_sky.py', 'the sky as a light source'),
    ('trees', 'pack_sky', 'pack_sky.py', 'sky pictures'),
    ('trees', 'bake_impostors', f'bake_impostors.py {TREES} 8 256 40', 'every tree photographed from 64 directions'),
    ('trees', 'pack_impostors_128', f'pack_impostors.py 128 {TREES}', 'tree pictures for desktops'),
    ('trees', 'pack_impostors_64', f'pack_impostors.py 64 {TREES}', 'tree pictures for phones'),
    ('trees', 'make_trees', 'make_trees.py', 'where every tree stands'),
    ('scene', 'world', 'bake_world.py build', 'world.blend: the site with trees, plants, rocks, cars, people'),
    ('scene', 'valley', 'bake_world.py valley 1536 24', 'light and colour of the valley floor'),
    ('scene', 'cast', [f'cast_live.py l{group}' for group in 'abcdefgh'], 'children playing, families, clapping guests'),
    ('scene', 'details_print', 'details_print.py', 'signs, panels and printed cloth of the play area and the wedding stage'),
    ('scene', 'details_model', 'details.py model', 'the play equipment and everything on the wedding stage'),
    ('scene', 'world2', 'world2.py', 'world2.blend: the same scene with these people and things'),
    ('gate', 'gate_road', 'gate_road.py', 'the road outside the south gate'),
    ('gate', 'kerb_ends', 'kerb_ends.py', 'kerbs that close the gaps at junctions'),
    ('gate', 'road_banks', 'road_banks.py', 'the land cut back from kerbs and lanes, stone walls along the banks'),
    ('gate', 'ground_kind', 'ground_kind.py', 'what covers the ground where'),
    ('gate', 'gate_trees', 'gate_trees.py', 'trees and wall piers in the way of that road'),
    ('buildings', 'textures', 'textures.py', 'roof, stone, wood and noise textures'),
    ('buildings', 'structures', 'structures.py 128', 'light on every building, wall and pergola'),
    ('buildings', 'structures_fix', 'structures_fix.py Amphi_ .5 160', 'the amphitheatre, finer'),
    ('buildings', 'structures_gate', 'structures_fix.py SouthGate,SecurityCabin,Sign_South 1.0 160 gate', 'the south gate with its sign and road'),
    ('buildings', 'structures_gate2', 'structures_fix.py SouthGate_Roof,SouthGate_Ridge,SecurityCabin_Roof,SecurityCabin_Ridge 1.0 160 gate2',
     'the gate roofs'),
    ('buildings', 'structures_garden',
     'structures_fix.py PrayerHall,Garden_,Pergola_3,Pergola_4,Pergola_5,Street_Lamps,Benches,PlotBoundary:1.0 auto 160 garden',
     'the two gardens and what stands in them, the wall around the plot'),
    ('buildings', 'structures_banks', 'structures_fix.py Bank_Walls:.5,Bollards auto 160 banks', 'the walls along the banks, the posts beside them'),
    ('buildings', 'pool_bakes', 'pool_bakes.py 256 48 96', 'light on the fountain and the water, view from the pool'),
    ('buildings', 'pack_structures', 'pack.py structures', 'all baked parts in one file'),
    ('buildings', 'export_site', 'export_site.mjs {out}/site.glb', 'site.glb'),
    ('details', 'details_light', 'details.py light 48', 'light on the play equipment and the wedding stage'),
    ('details', 'details_ground', 'details.py ground 28', 'light on the ground there, 1.6 cm per pixel'),
    ('details', 'blossoms', 'blossoms.py', 'marigolds and roses for close views'),
    ('details', 'details_pictures', 'details.py pictures', 'details-*-light*.webp, surface/prints*.webp'),
    ('details', 'export_details', 'export_details.mjs', 'details-*.bin'),
    ('cars', 'cars_live', 'cars_live.py .016', 'car bodies and wheels'),
    ('cars', 'cars_split', 'cars_split.py', 'without the faces nobody sees'),
    ('cars', 'cars_lod', 'cars_lod.mjs', 'three levels of detail'),
    ('cars', 'cars_ao', 'cars_ao.py', 'own shading'),
    ('cars', 'cars_near', 'cars_live.py .0105 near', 'the cars for close views: open lamps, seats, finer wheels'),
    ('cars', 'cars_near_split', 'cars_split.py near', 'their windows apart'),
    ('cars', 'cars_near_lod', 'cars_lod.mjs near', 'without needless triangles'),
    ('cars', 'cars_near_ao', 'cars_ao.py near', 'their own shading'),
    ('cars', 'cars_place', 'cars_place.py', 'where they stand, and the light there'),
    ('cars', 'export_cars', 'export_cars.mjs {web}/cars.glb', 'cars.glb'),
    ('cars', 'export_cars_near', 'export_cars.mjs {web}/cars-near.glb near', 'cars-near.glb'),
    ('cars', 'env_probe', 'env_probe.py -14 4 1.6 1024 96', 'what paint and glass mirror'),
    ('cars', 'pack_env', 'pack_env.py', 'sky/around.webp'),
    ('cars', 'pack_pool_env', 'pack_pool_env.py', 'sky/pool.webp'),
    ('people', 'people_src', list(people()), 'every person as plain arrays'),
    ('people', 'decor_src', 'decor_src.py', 'garlands, flower pots and string lights'),
    ('people', 'people_prep', 'people_prep.py', 'one entry per body, with the colours of all its clothes'),
    ('people', 'people_lod', 'people_lod.mjs', 'three levels of detail'),
    ('people', 'people_bake', 'people_bake.py 40', 'light on everybody'),
    ('people', 'people_pack', 'people_pack.py', 'colours times light'),
    ('people', 'encode_people', 'encode.mjs {live}/raw/people_mid {out}/people', 'people.bin'),
    ('people', 'encode_people_near', 'encode.mjs {live}/raw/people_near {out}/people-near', 'people-near.bin'),
    ('plants', 'plants_data', f"plants_near.py data {','.join(TREES.split(',')[:9])},hedgeA,hedgeB,shrubA,shrubB,bougA,bougB,bedA,bedB",
     'close-up trees and shrubs'),
    ('plants', 'plants_photo', 'plants_near.py photo mangoB,jackA,rainB,teakA,ashoka,hedgeA,shrubA,shrubB,bougA,bougB,bedA,bedB', 'their leaves'),
    ('plants', 'palm_leaves', 'palms_near.py pictures', 'palm leaves'),
    ('plants', 'palms_near', 'palms_near.py bananaA,arecaA,arecaB,cocoA,cocoB,cocoC', 'close-up palms and bananas'),
    ('plants', 'tufts_near', 'tufts_near.py wildA,wildB,wildC,fernA,fernB', 'grass tufts and ferns'),
    ('plants', 'pack_near_trees', 'pack_near.py trees', 'plants/trees.*'),
    ('plants', 'pack_near_low', 'pack_near.py low', 'plants/low.*'),
    ('plants', 'pack_bark', 'pack_bark.py', 'bark'),
    ('plants', 'match', 'match.py', 'brightness of close-up trees = brightness of the far ones'),
    ('rocks', 'rocks_src_0', 'rocks_src.py 0,1,2', 'boulders'),
    ('rocks', 'rocks_src_3', 'rocks_src.py 3,4,5', 'boulders'),
    ('rocks', 'rocks_smooth', 'rocks_smooth.py', 'without the tiny pits that break up into odd facets'),
    ('rocks', 'rocks_lod', 'rocks_lod.mjs', 'three levels of detail'),
    ('rocks', 'rock_texture', 'rock_texture.py', 'stone texture'),
    ('rocks', 'place_light', 'place_light.py', 'where low plants and rocks stand, and the light there'),
    ('rocks', 'rock_light', 'rock_light.py', 'better light for the rocks'),
    ('rocks', 'add_pots', 'add_pots.py', 'plants in pots; trees cleared for the gate road'),
    ('ground', 'pack_kind', 'pack_kind.py', 'ground-kind.png'),
    ('ground', 'detail', 'detail.py', 'grass, soil and asphalt close up'),
    ('ground', 'ripples', 'ripples.py', 'water ripples and the light net on the pool floor'),
    ('ground', 'ground_light', 'ground_light.py 18.2857143 16', 'light on the ground, 5 cm per pixel'),
    ('ground', 'ground_light_gate', 'ground_light.py 18.2857143 16 -96 -112 128 -50', 'the same around the gate road'),
    ('ground', 'valley_part', 'valley_part.py', 'the valley floor around the gate road'),
    ('ground', 'ground_spots', 'ground_spots.py 32 -39,-49,-27,-40 43.5,-45.5,55.5,-36 -78,38,-12,84 -27,-18,48,58 '
     '-83,23.8,-67,39.8 -44,-22.7,-20,1.3 -40,-41,-20,-22.5 -38,-27,-6,-7.5 27,9.5,41,20',
     'finer: where wall piers were removed, the garden of the prayer hall, the garden of the long pergola and the roads around it, '
     'the play area, the amphitheatre, the walls along the banks'),
    ('ground', 'pack_light', 'pack_light.py', 'ground-light*.webp'),
    ('ground', 'pack_valley', 'pack_valley.py', 'ground-valley*.webp'),
    ('birds', 'birds_src', 'birds_src.py', 'egret and kite'),
    ('birds', 'birds_bin', 'birds_bin.py', 'birds.bin'),
    ('birds', 'birds_lod', 'birds_lod.mjs 1500', 'fewer triangles'),
    ('publish', 'publish', 'publish.py', 'copies everything into public/live3d and updates the download list'),
]


def run(step, command):
    words = command.format(out=LIVE / 'out', live=LIVE, web=ROOT / 'public' / 'live3d').split()
    program = ['node'] if words[0].endswith('.mjs') else [sys.executable, '-u']
    (LIVE / 'logs').mkdir(parents=True, exist_ok=True)
    with open(LIVE / 'logs' / f'{step}.log', 'a', encoding='utf-8') as log:
        return subprocess.run([*program, str(HERE / words[0]), *words[1:]], stdout=log, stderr=subprocess.STDOUT,
                              stdin=subprocess.DEVNULL, cwd=HERE).returncode


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('steps', nargs='*', help='names of the steps to run')
    ap.add_argument('--part', help='run one part: ' + ', '.join(dict.fromkeys(s[0] for s in STEPS)))
    ap.add_argument('--all', action='store_true', help='run everything')
    args = ap.parse_args()
    unknown = set(args.steps) - {s[1] for s in STEPS}
    if unknown or (args.part and args.part not in {s[0] for s in STEPS}):
        ap.error('unknown: ' + ', '.join(sorted(unknown) or [args.part]))
    chosen = [s for s in STEPS if args.all or s[1] in args.steps or s[0] == args.part]
    if not chosen:
        for part, step, command, makes in STEPS:
            print(f'{part:10} {step:20} {makes}')
        return 0
    for _, step, command, makes in chosen:
        start = time.time()
        print(f'{step}: {makes} ...', end=' ', flush=True)
        (LIVE / 'logs' / f'{step}.log').unlink(missing_ok=True)
        with ThreadPoolExecutor(4) as pool:
            codes = list(pool.map(lambda one: run(step, one), [command] if isinstance(command, str) else command))
        if any(codes):
            print(f'FAILED, see {LIVE / "logs" / f"{step}.log"}')
            return 1
        print(f'{time.time() - start:.0f} s')
    return 0


if __name__ == '__main__':
    sys.exit(main())
