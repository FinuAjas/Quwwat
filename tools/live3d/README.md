# How the live 3D scene is made

The home page loads the files in `public/live3d/`. This folder holds everything that produces them from the model in
`public/models/`, so nobody has to change those files by hand.

**You do not need any of this to run or edit the website.** It is only for changes to the 3D scene itself: moving a
building, other trees, another time of day.

## The idea

A phone cannot work out in real time how light bounces between walls, trees and grass. So that is done once, here, with
Blender's Cycles engine, and the result is stored:

| In the scene | Where its light comes from |
|---|---|
| Buildings, walls, pergolas, cars, people, low plants, rocks | sky light and bounced light are stored per point or per object; direct sun is real time, with a real-time shadow |
| Ground, roads, lawns, valley floor | a picture of the light seen from above (`ground-light*.webp`, `details-*-light*.webp`, kept as `light_code.py` describes; `ground-valley*.webp`) |
| Trees in the distance | photographs of each tree from 64 directions (`trees/`), on cards cut along the outline of the tree (`tree_outlines.py`) |
| Trees close by, palms, shrubs, grass | modelled branches with photographed leaves (`plants/`); `pack_near.py` widens the trunks into root feet where they stand on the ground |
| Paint, glass and water | a panorama from the middle of the site (`sky/around.webp`) |
| The sky itself | two pictures (`sky/sky-dome.webp`, `sky/sky-horizon*.webp`); `tools/mockups/lib/skycode.py` stores them so that the compression leaves no coloured tiles in the blue, `tidy` in `tools/mockups/lib/cloudsky.py` leaves out scraps of cloud |
| The play equipment and the wedding stage | sky light, bounced light and the share of the sun per point; what one stands on takes its light from the picture of the ground, which is three times as fine there (`details-*-light*.webp`) |

All of it belongs to **one moment: a late afternoon, sun 20° above the horizon in the west-south-west**. Another time of
day means running the steps again with another sun, not changing a setting. `src/hero/config.js` (`LIGHT`) holds the same
sun and sky for the real-time part.

## The two places in full detail

The children's play area and the amphitheatre hold what visitors look at from a few metres away, so they are modelled down
to bolts, chains and cushions:

- `details_play.py`: the tower with its slides and climbing wall, swings, carousel, see-saw, climbing dome, spring riders, toadstools,
  posts and arch. `details_stage.py`: the carpeted stage, sofa, lamps, umbrellas, welcome board, cushions, handrails, garlands.
  `shapes.py` is the small modelling kit both use, `details_print.py` draws the signs and prints.
- Every piece exists in three finenesses: `details-far` comes with the first picture, `details-play` and `details-stage` follow on
  desktops, `details-*-small` on phones when somebody goes there (`src/hero/details.js`).
- The plain boxes in `src/model/structures.js` only mark where the equipment stands. When a swing or the carousel moves, change
  `src/model/play.js` **and** `details_play.py`: the moving parts hang on the nodes of the model.
- `benches.py` keeps hedges and bushes clear of every bench: those that would grow through one step back or aside, or go.
- `people_lod.mjs` gives the faces more triangles than the clothes, because faces are what one looks at from close by.
- The arch, the coloured posts, the toadstools and the things for the wedding are ideas of ours. They are not on the plan.

## People

Everybody is dressed once by a cloth simulation (`tools/mockups/lib/drape.py`), in the pose of the scene. What a simulation leaves
behind would show from close by, so `people_prep.py` tidies up before anything is simplified: small dents and crumples are smoothed
away, doubled cloth becomes one layer, borders of sarees and dresses get points of their own (so they stay sharp lines), wide trousers
end in a straight hem above the shoe, hair ends in a clean line, and shoes have a sole. What it shares with the people of Good Hope
Flats is in `tools/mockups/lib/tidy.py`. Under clothes that reach the ground, feet and trouser legs are left out: they came through
the hem. Whoever stands is lifted by the thickness of the soles; `people_bake.py` lifts them in its
scene, too, or chins and sleeves would turn black.

## Cars

The bodies come from the library of the mockup pictures (`tools/mockups/lib/cars.py`). `cars_live.py` turns them into models for the
browser, `cars_split.py` takes out what nobody can see, `cars_lod.mjs` thins them out, `cars_ao.py` adds the shade a car throws on itself.

- `cars.glb` holds each car in three finenesses for the distance. The two coarser ones come from a plain body of their own (`far` in
  `cars.py`: no joints, no slats, lamps and number plates as areas on the body); `cars_lod.mjs` pins the borders between the colours
  before it thins out half a car, then mirrors it. Thinned out like the finest one, white cars got black triangles. `cars-near.glb` (the same steps with `near`) is the one for close
  views: open lamps, seats and dashboard, brake discs, finer wheels. The browser loads it when somebody comes within 34 m of a car;
  `CLOSE`, `MANY` and `FETCH` in `src/hero/cars.js` say from where on it is used and for how many cars at once.
- The shadow of a car that drives is worked out on the road, pixel by pixel (`CAR_SHADE` in `src/hero/ground.js`): two boxes with
  rounded edges stand for its body and cabin. `car_shade.py` finds the boxes whose shadow has the outline of the real model's.
- `cars_row.py` keeps parked neighbours apart. The bays of the curved rows are narrow, and with real mirrors some cars stood in each
  other. So one car stands in another bay than in the model, a few are turned round, and some give way by up to a hand's breadth.

## Roads, kerbs, banks and rocks

The roads of the model are separate sheets, and its land runs on below and beside them. These steps make them meet:

- `road_joints.py`, `road_ramps.mjs`: roads that meet lie at the same height, and where one ends a little above another, a smooth
  slope leads down.
- `kerb_ends.py`: kerbs go on at junctions until they close.
- `road_banks.py` (with `land.py`): where earth lay on a kerb or a lane, it is cut back, and a low stone wall holds the bank.
- `rocks_smooth.py`: the sculpted boulders are full of pits smaller than a triangle of the thinned out ones, which then point
  anywhere. It fills them and smooths the rest, like granite worn by rain; size and footprint stay, so their shadows still fit.
- `repairs.mjs` (used by `export_site.mjs`) mends small things of the model while it is written for the browser: the veranda gets its
  foundation down to the ground, sills that lay inside a roof go, the barrier at Nellamkandi Gate gets its post, strips of earth lie
  on the land (lifted where a lawn came through them; `pack_kind.py` then grows no grass there) and end at the walls, and painted
  lines lie flat on the road. It also closes what shows as a hairline from above: gaps
  and low steps between two sheets of asphalt, and joints of the land where its triangles do not share their points.
- `pack_light.py` takes the thin dark lines beside the painted ones, and those along the closed gaps, out of the picture of the
  ground's light. `export_site.mjs` writes down where the gaps were (`raw/road_seams.json`), so run it first.

The roadsides themselves (`src/hero/ground.js`) and the blades of grass on the lawns (`src/hero/lawn.js`) are made in the browser.

## Run it

Needs Python 3.13, Node.js 20 or newer, 16 GB of memory and about 10 GB of disk space. Tested on Linux only.

```
python -m pip install -r tools/mockups/requirements.txt
npm install --prefix tools/live3d
python tools/mockups/get_assets.py
python tools/mockups/build_all.py
python tools/live3d/build.py
```

The last command only lists the steps. Then:

```
python tools/live3d/build.py pack_light publish
python tools/live3d/build.py --part people
python tools/live3d/build.py --all
```

`--all` takes about three hours on 4 processor cores. The slowest steps are the light on the ground (35 minutes), the
bodies of all people (30), the light on them (20) and the tree photographs (15). Work files and logs go to `.cache/live3d/`, which git ignores
(`LIVE3D_WORK` chooses another folder). `publish` copies the results into `public/live3d/`, packs the large models
(`site.glb` → `site.glb.gz`: visitors download the packed copy, the original is for tools and old browsers) and updates the
download list in `src/hero/prefetch.js` (after adding a module to `src/hero`, run `python tools/live3d/manifest.py`: the scene's code
is listed there as well). If there are new photographs of trees, it also works out their outlines again (a few
minutes). After that, make new loading pictures: `python tools/build_assets.py`, and the pictures that WhatsApp and others show
when somebody shares a link: `python tools/share/make.py cards`. The small pictures in the bar of views are made by the page
itself: start `python serve.py` and open `http://localhost:5173/mountain-courtyard.html?poster=thumbs`.

Good Hope Flats uses some of these files too (cars, tree pictures, birds, surfaces). When one of them changes, also run
`python tools/goodhope3d/manifest.py` and look at that page.

The packing and exporting steps, `ground_spots` and the other short steps were run from this folder on the stored work files
and gave the files in `public/live3d/`. The long renders (light on buildings, people, plants and ground, tree photographs)
are the scripts that made those files, but they were not repeated from here from beginning to end.

## What depends on what

| Change | Steps to run again |
|---|---|
| Something in `public/models/` moved, or was added | `make_trees`, then every part except `trees`, `plants` and `birds`; or only what is near it, see below |
| Colours of roofs, walls or stone | nothing: change `surfaces` in `src/hero/config.js` (the light they throw on their surroundings stays as it was) |
| Clothes or people | parts `scene`, `people`, `ground` |
| Something in the play area or on the wedding stage | `details_print`, `details_model`, `world2`, part `details`, then `decor_src`, `people_prep`, `people_lod`, `people_bake`, `people_pack`, both `encode_…` steps, `ground_spots`, `pack_light`, `publish` |
| Only the clean-up or the colours of people (`people_prep.py`) | `people_prep`, `people_lod`, `people_bake`, `people_pack`, both `encode_…` steps, `publish` |
| The road outside the south gate, kerbs, banks | parts `gate`, `buildings`, `rocks`, `ground` |
| Height of a road where two roads meet (`road_joints.py`) | `gate_road`, `ground_kind`, `pack_structures`, `export_site`, `add_pots`, `pack_kind`, `ground_spots`, `pack_light`, `publish` |
| Shape of the cars | `cars_live`, `cars_split`, `cars_lod`, `cars_ao`, the four `cars_near…` steps, `export_cars`, `export_cars_near`, `publish`; for another outline also `car_shade.py`, whose numbers go to `BODIES` in `src/hero/ground.js` |
| Where the cars park (`cars_row.py`) | `cars_place`, `ground_spots` with rectangles around them (the shade under a car is in the picture of the ground's light), `pack_light`, `publish` |
| The way the cars drive | nothing: change `traffic` in `src/hero/config.js` |
| A file in `public/live3d/` replaced by hand | `python tools/live3d/manifest.py` |

### When only a part of the site changed

Baking everything again takes hours and makes the light a little different everywhere. `changes.py` keeps a change to its
surroundings: beyond 14 m every building, plant, car and person keeps the light it had. The two gardens (the long pergola and the
prayer hall, `src/model/gardens.js`) were added this way.

1. Before anything else copy the work folder: `cp -a .cache/live3d .cache/live3d_old`.
2. Save the changed model (`tools/model-builder.html?save`), then run `make_trees`, `gate_road`, `python tools/live3d/changes.py
   heights .cache/live3d_old`, and `ground_kind`, `gate_trees`, `world` and `world2`.
3. `python tools/live3d/changes.py find .cache/live3d_old` lists what came, went or moved.
4. New light: `structures_garden` for the parts that are new (their names are in `build.py`), `python tools/live3d/changes.py
   relight .cache/live3d_old` for the old buildings next to them, then `place_light`, `rock_light`, `cars_place` and `people_bake`.
5. `python tools/live3d/changes.py keep .cache/live3d_old` puts the old light back wherever nothing changed nearby.
6. `ground_spots` with rectangles around the change (they are in `build.py`), then all steps that pack, export or encode something,
   and `publish`.
7. `python tools/live3d/light_check.py bake` bakes the whole ground once more, small, and lists the places where the published picture
   of its light does not fit the scene any more: shadows that are missing, or left over from something that is gone.

`data/gate_trees.json` lists the trees next to the south gate that were removed or made smaller by hand.
`data/leaf_match.json` makes close-up trees as bright as their photographs from afar (`match.py`).

## Limits to keep in mind

- three.js 0.170 reads vertex data only in version 0 of the meshopt format. `encode.mjs` writes that version.
- Positions are metres. Blender's axes are x east, y north, z up; three.js uses x east, y up, z south.
- Names of zones, `hotspotId`s, the `Hotspots` points and `Terrain` come from the model and must stay: labels, clicks and
  camera tours look for them.

## Credits

CC0 files need no credit; they are listed so that the origin stays clear. The licence of the bark picture (MIT) asks for its
notice to be kept: it is in `LICENSE-ez-tree.txt`.

- People: body, skin, hair and clothes data from [MakeHuman](http://www.makehumancommunity.org) (CC0), through `ara3d-data`.
- Soil, grass, rock, wood and paving textures: [Poly Haven](https://polyhaven.com) and
  [ambientCG](https://ambientcg.com) (CC0), through `aframe-enviropacks` (MIT, Zach Capalbo).
- Bark: [`@dgreenheck/ez-tree`](https://www.npmjs.com/package/@dgreenheck/ez-tree) (MIT, Daniel Greenheck).
- Trees, palms, plants, cars, birds, rocks, buildings and the sky are generated by the scripts in this project.
  The cars here have their own wheels: nothing of the *Car Concept* model used in the mockup pictures is in the live scene.
