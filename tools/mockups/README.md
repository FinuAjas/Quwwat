# Mockups of a photoreal look

Two sets: [Mountain Courtyard](#mountain-courtyard) and [Good Hope Flats](#good-hope-flats).

## Mountain Courtyard

`docs/previews/mockup-*.jpg` show how the 3D model on the home page could look. They are still pictures, rendered
offline with Blender's Cycles engine. **Nothing on the site uses them.**

The scripts read the model files in `public/models/`, so the terrain, roads, buildings, pool, amphitheatre and parking
are the real ones. Trees, cars, rocks, birds and people are swapped for detailed versions. These extras exist only in
the pictures: string lights, wedding flowers and lamps, potted palms, more flower beds, puddles, fallen leaves and the
blue sports car.

| Picture | Shot name |
|---|---|
| `mockup-1-home.jpg` | `home` (same camera as the home page) |
| `mockup-2-street.jpg` | `drive` |
| `mockup-3-pool.jpg` | `pool` |
| `mockup-4-wedding.jpg` | `wed` |
| `mockup-5-hillside.jpg` | `hill` |

`mockup-before-after.jpg` puts the live view of that time next to `home`. `mockup-home-page.jpg` shows `home` inside the real home
page, with the other pictures (and a small `play` render of the playground) in the tour buttons.

### Make a picture again

Needs Python 3.13, about 10 GB of free memory and 2 GB of disk space. Tested on Linux only. Run from the project folder:

```
python -m pip install -r tools/mockups/requirements.txt
python tools/mockups/get_assets.py
python tools/mockups/build_all.py
python tools/mockups/shot.py drive 1920 1080 96 --sky
python tools/mockups/finish.py drive
```

`get_assets.py` downloads the free assets. `build_all.py` builds the trees, cars, rocks, birds and people (about
10 minutes, once). `shot.py` renders (10 to 20 minutes on 4 processor cores; use `640 360 24` for a quick look).
`finish.py` adds haze, glow and colour, and writes `out/<shot>/<shot>.png`.

Everything lands in `.cache/mockups/`, which git ignores. Set `MOCKUP_WORK` to use another folder. Cameras, sun and
clouds are in `shots.py`; people, flowers and lights are placed in `lib/stage.py`.

## Good Hope Flats

`docs/previews/good-hope-mockup-*.jpg` show how a 3D model of Good Hope Flats could look: from outside, on foot around
the building, and inside. They are still pictures too. **Nothing on the site uses them.** The live 3D model on the Good
Hope page is made from the same scene: see [`../goodhope3d/README.md`](../goodhope3d/README.md).

| Picture | Shot name |
|---|---|
| `good-hope-mockup-1-outside.jpg` | `outside` |
| `good-hope-mockup-2-walk-around.jpg` | `walk` |
| `good-hope-mockup-3-floor.jpg` | `cutaway` |
| `good-hope-mockup-4-living.jpg` | `living` |
| `good-hope-mockup-5-kitchen.jpg` | `kitchen` |
| `good-hope-mockup-6-bedroom.jpg` | `bedroom` |
| `good-hope-mockup-7-sit-out.jpg` | `sitout` |
| `good-hope-mockup-8-lift-lobby.jpg` | `lobby` |
| `good-hope-mockup-page-*.jpg`, `-phones.jpg`, `-routes.jpg` | the pictures above inside the site's own header and controls, and the plan of who moves where (`page/`) |

What is real and what is made up:

- The building, garden, gates and road come from the approved Good Hope model in `Good Hope/3d-model/`. Its plants are
  swapped for detailed ones in the same places.
- The rooms follow the typical floor plan: walls, doors, windows and room sizes. Furniture, colours, tiles, kitchen
  units, the lift doors and the lobby finishes are suggestions, not a specification.
- Cars, people, birds, the field across the road and the hills are only there to bring the pictures to life.

### Make a picture again

First build the Mountain Courtyard library as above (`get_assets.py`, `build_all.py`): the trees, cars, people and birds
are shared. Then, from the project folder:

```
python tools/mockups/good-hope/get_furniture.py
node tools/mockups/good-hope/export_model.cjs .cache/mockups/gh/export
python tools/mockups/good-hope/build_furniture.py
python tools/mockups/good-hope/build_garden.py
python tools/mockups/good-hope/shoot.py living 1920 1080 64 --sky
python tools/mockups/good-hope/finish.py living
```

`export_model.cjs` needs Playwright with Chromium. Cameras and light are in `shots_gh.py`, the rooms in `interior.py`,
and people and cars in `scenes.py`. The page mockups also need these pictures:

| Shot names | Size and samples | Used for |
|---|---|---|
| `gate`, `right`, `back`, `left`, `above` | `640 360 40` | buttons with the outside views |
| `phone-outside`, `phone-walk`, `phone-living` | `585 1266 56` | phones |
| `top` | `1920 1080 40` | plan of who moves where |

When all pictures are there, the page mockups are made with:

```
python tools/mockups/good-hope/publish.py
python tools/mockups/good-hope/shots_gh.py > tools/mockups/good-hope/page/cameras.js
node tools/mockups/good-hope/page/compose.cjs
```

## Credits

- **Car Concept**, © 2024 Darmstadt Graphics Group GmbH, model and textures by Eric Chadwick,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the
  [Khronos glTF sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept).
  Changed: logos removed, new paint. Its wheels and seats are also used on the other cars.
  **Keep this credit wherever the pictures are published.**
- **Amazon Berkeley Objects** (furniture, lamps, rugs and pictures in the Good Hope rooms),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Data and 3D models: Amazon.com. Dataset built by Matthieu
  Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu Arora (Amazon.com), Jasmine Collins and Jitendra Malik (UC
  Berkeley). [Project page](https://amazon-berkeley-objects.s3.amazonaws.com/index.html). Changed: smaller textures,
  some new colours and sizes, blankets added. **Keep this credit wherever the pictures are published.**
- People: body, skin, hair and clothes data from [MakeHuman](http://www.makehumancommunity.org) (CC0), through `ara3d-data`.
- Ground and wood textures: Poly Haven and ambientCG (CC0), through `aframe-enviropacks` (MIT, Zach Capalbo).
- Bark texture: `@dgreenheck/ez-tree` (MIT, Daniel Greenheck).
