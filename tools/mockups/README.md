# Mockups of a photoreal look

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

## Make a picture again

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

## Credits

- **Car Concept**, © 2024 Darmstadt Graphics Group GmbH, model and textures by Eric Chadwick,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the
  [Khronos glTF sample assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept).
  Changed: logos removed, new paint. Its wheels and seats are also used on the other cars.
  **Keep this credit wherever the pictures are published.**
- People: body, skin, hair and clothes data from [MakeHuman](http://www.makehumancommunity.org) (CC0), through `ara3d-data`.
- Ground and wood textures: Poly Haven and ambientCG (CC0), through `aframe-enviropacks` (MIT, Zach Capalbo).
- Bark texture: `@dgreenheck/ez-tree` (MIT, Daniel Greenheck).
