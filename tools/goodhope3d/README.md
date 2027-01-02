# The files of the live Good Hope model

`good-hope-flats.html` shows a live 3D model of Good Hope Flats: from outside, on foot around the building, and inside
with furnished rooms. Its code is in `src/goodhope/` and, for what it shares with Mountain Courtyard, in `src/hero/`.
Its files are in `public/goodhope3d/`. The scripts in this folder make those files from the scene of the approved
pictures (`tools/mockups/good-hope/`).

**Most changes need none of these scripts.** They are changes in the code:

| What | Where |
|---|---|
| Views, their names and cameras, rooms one can choose | `src/goodhope/views.js` |
| Colours and surfaces of the building | `LOOK` in `src/goodhope/shell.js` |
| Brightness and mood of every place, birds, quality levels | `src/goodhope/config.js` |
| How much brighter the picture gets on the shady side of the building | `src/goodhope/eyes.js` |
| Cars: route, number, speed | `src/goodhope/traffic.js` |
| People: who, where, what they do | `src/goodhope/people.js` |
| Names, room sizes and texts in the panels | `src/goodhope/plan.js`, `ui.js`, `dock.js` |
| Tufts of grass and dry leaves | `src/goodhope/grass.js` |
| Cut edges when a floor is opened | `RIM`, `CUT` and the cover over the walls in `src/goodhope/rooms.js`; the same colour and edge in `src/goodhope/shell.js` |
| Daylight on the balconies and back stairs, and in the shafts, of an opened floor | `OPENED` and the lines that use it in `src/goodhope/shell.js`; the numbers come from `opened_light.py` |
| How far away cars, people and plants become simpler | `vehicles.js`, `people.js`, `plants.js` in `src/goodhope/` |
| Look of buttons and panels | `src/styles/flats.css` |
| Blades of grass | `src/goodhope/lawn.js` (shared with Mountain Courtyard: `src/hero/lawn.js`) |
| How soft shadows are, near and far | `src/goodhope/light.js`, `src/hero/lighting.js` |

After such a change only the still pictures (step 15) may need to be taken again, and the picture that WhatsApp and others
show when somebody shares a link (`python tools/share/make.py`).

Options in the address, for tests: `?3d=off` (pictures only, as visitors without 3D see them), `?tier=low`, `mid`, `high` or
`ultra` (phone, simple computer, computer, strong computer), `?debug` (says which level was chosen and how long a picture takes).

## Make the files again

Needed when the building, the rooms, the furniture, the plants or the light change. First build the library and the
`outside` picture as described in [`../mockups/README.md`](../mockups/README.md); the same Python and the same work
folder (`MOCKUP_WORK`, normally `.cache/mockups`) are used here. Also needed: Node.js with the packages `meshoptimizer`
and `playwright` (with Chromium). Steps marked with * photograph the page and need the local server
(`python serve.py`).

Run in this folder, in this order. A step can be repeated alone when nothing before it has changed.

| Step | Command | Makes |
|---|---|---|
| 1 | `shell.py` | building and site as triangles, without faces nobody can see; the two name signs as real letters (`lettering.py`) |
| 2 | `shell_light.py`, `ground_sun.py` | light on them (long) |
| 3 | `shell_pack.py`, `road_marks.py` | `shell.*` (building and site), `shell-light*.webp` and `shell-tone.webp` (how bright the light on its walls is, and its colour), `ground-*.webp`, `road.webp`. This is only a first version of `shell.*`: it is complete after step 9 |
| 4 | `trees_pack.py`, `sky.py`, `around.py hills`, `around.py site`, `around.py write` | big trees, sky, hills, and what glass and cars mirror |
| 5 | `plants_pack.py shapes`, `plants_pack.py light`, `plants_pack.py write`, `wood.py` | garden and balcony plants, light on parked cars; round wood for the flame tree beside the path |
| 6 | `grass.py` | where grass grows, tufts, dry leaves |
| 7 | `walkmap.py` | where visitors can walk outside, and how high the ground is there (people stand on it; `walkmap.py heights` only measures that again) |
| 8 | `people_light.py`, `people.py` | people and their movements. Clothes, hair and shoes are tidied up with the same tools as in Mountain Courtyard (`tools/mockups/lib/tidy.py`); always build all of them together |
| 9 | `rooms.py`, `shell_rest.py`, `backstairs.py stairs`, `halves.py`, then `shell_pack.py` again | the furnished floor; for the building: faces that step 1 missed (ends of sills and railings) or that are inside out in the approved model (edges of its openings), pieces of roof that it leaves open, a real staircase at the back instead of its loose steps, and one even light on walls of which step 1 had taken one half for hidden; all added to `shell.*` |
| 9a | `sight.py`, then `fit.py`, then `weld.py` | **after every run of `shell_pack.py`**: `sight.py 60` starts 240 million lines at the faces of the approved building that `shell.*` lacks (9 min) and adds each face from which one gets out to a visitor, outside or on a balcony, so nobody looks through a gap; `fit.py` works out the light at the corners of small parts from the light on their faces (17 min); `weld.py` closes slits in walls and floors that are as thin as a hair (20 s): cut faces get the same corners as their neighbours |
| 10 | `rooms_pictures.py` | pictures on the furniture |
| 11 | `rooms_light.py points`, `rooms_light.py closed 192`, `rooms_light.py opened 96`, `rooms_frames.py 768`, `backstairs.py bay` | light in the rooms, with the floor closed and opened, and on the window frames (long); the lobby behind the lift and the floor under the stairs, with their light |
| 12 | `rooms_pack.py`, `walkmap.py rooms` | `rooms*` (wall pieces are put into one plane and reach a millimetre over each other, so no daylight shows at the joints), where visitors can walk inside, and which windows they see from there. `rooms_pack.py` also gives the rugs new fringes (`fringe.py`), the staircase its railings (`railing.py`), and makes the cover over the cut walls of an opened floor (`cover.py`, which has to run again alone after `shell_pack.py`) |
| 12a | `opened_light.py` | prints the numbers for `OPENED` in `src/goodhope/shell.js`, which are then copied there by hand. Only needed when the building or its light has changed |
| 13* | `windows.py` | the rooms as seen through the windows from outside (`windows.py 29 3` only takes these two again; the numbers are those of `OPENINGS` in `src/goodhope/windows.js`) |
| 14 | `balconies.py` | balcony furniture, and the lobby round the lift, for every floor |
| 15* | `stills.py` | still pictures and the small pictures on the buttons (`public/assets/images/good-hope/3d/`) |
| last | `manifest.py` | the lists in `src/goodhope/downloads.js`: the model's files and the page's own code (run it after adding a module, too), and packed copies (`.gz`) of the large files; `--check` only compares. The order of the downloads (`ORDER`) is written by hand: what the model needs first comes first |

Only some plants changed: `plants_pack.py light own <names>`, then `write`; a new kind of plant also has to be added to
`NOT_SOLID` in `plants_light.py`, or it stands in its own light and turns black (`plants_pack.py light place` works out only
the light where each plant stands). Only one side of the surroundings changed:
`around.py site <names>` (names in `SITE`), then `write`.
Only the sky changed: `sky.py`, `around.py hills`, `around.py clouds`. Its pictures are stored the same way as those of Mountain
Courtyard (`tools/mockups/lib/skycode.py`, read by `sky()` in `src/hero/lighting.js`).

## Good to know

- Axes in the scripts: x along the front from the left corner, y into the plot, z up, in metres. In the browser y is up
  and z points from the building to the road.
- `unpack.mjs` reads one shape out of a published file, for the steps that build on what the page already shows (`walkmap.py`, `wood.py`).
- The sun is live in the browser. All other light (sky, light thrown back by walls and ground, lamps) is worked out here
  and stored as the brightness of a white wall, so colours can change without a new light run.
- In the approved model four of the tall palms stand on the paved drive, one of them in the side of a parked car. Here they stand on
  the lawn next to it (`MOVED` in `tools/mockups/good-hope/house.py`).
- Where two pieces of wall meet, `shell_pack.py` lets them reach a millimetre over each other (`overlap` in `charts.py`) and
  cuts away the hidden strip behind the joint, and the first centimetres of everything that runs into a wall from behind
  (`buried`). Without this, thin dotted lines ran over the walls.
- Large faces of the building take their light from a picture (`shell-light*.webp`), small ones from their corners (the number
  `light` in `shell.bin`). Where one face shows a dark corner or a slanted edge, this light is wrong, not the surface.
- The `shell.*` in use went through these steps one by one, in several sessions. A new run from step 1 gives the same building
  and the same light, but some triangles are cut in another way; compare pictures before and after.
- For the sun's shadows, the walls stand 6 cm further back than they are drawn (`sunk` in `src/goodhope/shell.js`). Without
  this, every small step in a wall left dark specks on the sunny side.
- An opened floor is the same model, cut off 1.85 m above its floor. The stored light of the building is that of the closed
  house; what comes in from above when it is opened is added in the browser (`OPENED`). The rooms have a second set of light.
- The test browser without a graphics card draws dotted lines along the edges of white walls that real graphics cards do not
  draw: it gets the depth of smoothed edges wrong. To judge edges, take pictures without smoothing (`msaa: 0`
  in `src/goodhope/config.js`) at two or three times the size, and make them smaller.
- The furnished floor exists once. The browser puts it on the floor that is visited; the other floors only have balcony
  furniture, and pictures of rooms behind their windows.
- Inside, the browser only draws what the windows in view can show of the outside (`src/goodhope/outlook.js`). It takes the
  list of windows from `rooms-walk.json`: after a window or an inner door has moved, run step 12 again.
- Furniture is from **Amazon Berkeley Objects** and two cars use parts of **Car Concept**, both CC BY 4.0. The credits at
  the bottom of `good-hope-flats.html` must stay as long as the model is online. All sources:
  [`../mockups/README.md`](../mockups/README.md#credits).
