# Site test log

Manual + scripted browser test of `index.html`, run against `python serve.py` (http://localhost:5173) in the
Claude desktop app's built-in browser (Chromium). Each run adds a section at the top; open items are carried
forward until they are fixed.

---

## Run 9 — 2027-01-01

**Build:** branch `claude/lucid-bardeen-bmotya`: a complete test of both 3D models and of all pages; everything it found is repaired.
**Pages:** all five. **Viewports:** 320×568 to 2560×1440, phones and tablets upright and sideways, with touch. **Tiers:** ultra, high, mid, low.
**Note:** scripted in headless Chromium **without a graphics card**, like the runs before: times only compare two versions on the same machine. Firefox and Safari could not be tested.

### Quality of the 3D models: what was wrong

| Fault | Now | Files |
|---|---|---|
| **Good devices could get the simple model.** A device that was only busy in the first second while the page loaded kept the simplest model for good; some phones went back and forth between two versions. | A rough start is measured again, and full detail comes back (14 to 23 s in the slowest case). Nothing goes back and forth. | `src/hero/performance.js` |
| Phones drew 1.5 dots for each dot of the page: everything a little soft. | 2 dots | both `config.js` |
| Shadows of the sun were grainy, had steps, and were equally hard near and far. | No grain, no steps, softer with distance. Light spots under window hoods and dark specks on sunny walls are gone. | `src/hero/shade.js` (new), `src/hero/lighting.js`, `src/goodhope/shell.js` |
| Close trees were blurry photographs; they changed with a jump, and one could look through a palm trunk. | Leaves drawn by the browser, soft change, closed trunks | `src/hero/leaves.js` (new), `src/hero/forest.js`, `src/hero/trees.js`, `public/live3d/trees/` |
| Lawn, wild grass and forest floor: flat cards, repeated patterns, dots in the sun | Blades that stand on the lawn round the visitor, leaves and twigs on the forest floor, calm in the sun | `src/goodhope/grass.js`, `src/goodhope/shell.js`, `src/hero/ground.js`, `tools/goodhope3d/grass.py` |
| Good Hope: thin dotted lines where two pieces of wall meet, daylight on the inner window frames | Gone | `tools/goodhope3d/charts.py`, `shell_pack.py`, `public/goodhope3d/shell.*` |
| Good Hope, opened floor: stepped edges, small white triangles and gaps in the cut walls, dashed lines on louvres and pillars seen from behind, surfaces that flickered through each other | One closed cover over all cut walls, smooth edges | `tools/goodhope3d/cover.py` (new), `src/goodhope/rooms.js`, `src/goodhope/shell.js`, `src/hero/prepare.js` |
| Good Hope, opened floor seen from behind: balconies, back stairs and the shafts between the bathrooms nearly black, although the storeys above them are gone | Daylight falls in from above. On the balconies, its brightness is now 10 to 15 % off an exact calculation instead of 40 to 65 % | `src/goodhope/shell.js`, `tools/goodhope3d/opened_light.py` (new) |
| Good Hope, living rooms: the fringes of the rugs were hard, dark spikes | Threads | `tools/goodhope3d/fringe.py` (new), `public/goodhope3d/rooms.*` |
| Once in more than 100 starts of the test browser, a room came up with the sun shining through its walls and with black lamps: the browser had lost what it had just drawn aside. The cause was not found; it may lie in the test browser. | Noticed and drawn again | `src/hero/prepare.js`, `src/hero/lighting.js`, `src/goodhope/reflections.js` |
| Wood grain ran across some boards, dotted gaps along roof ridges and wall edges, blotchy plaster, roof and brick, shiny patches on railings | Repaired | `tools/live3d/grain.mjs`, `tools/live3d/seams.mjs` (both new), `src/hero/surfaces.js`, `public/live3d/site.glb` |
| Cars seen from above lost parts of their windows on phones; dark joints between the panels broke up into dots; the lower edge of the bodies was ragged | Repaired | `src/hero/cars.js`, `src/goodhope/vehicles.js` |
| Mirrors and glass did not show the trees; foam and mirrored clouds in the pool had hard outlines; cloud edges were square; on fast screens cars and people moved at half speed | Repaired | `src/goodhope/mirrors.js`, `reflections.js`, `src/hero/water.js`, `lighting.js`, both `app.js` |
| Mountain Courtyard: a man stood on the water of the pool, two flower pots hung over the edge of the terrace, the lift barrier stood the wrong way round and in the ground, parking lines ran over a kerb, black lines at the foot of some walls | Repaired | `src/model/structures.js`, `src/model/roads.js`, `tools/live3d/`, `public/live3d/` |
| Good Hope, name on the tower and on the plate at the gate: streaky, crumpled letters with stepped curves. They came from a coarse picture. | Real letters: same lettering, size and place, smooth curves, their own light | `tools/goodhope3d/lettering.py` (new), `public/goodhope3d/shell.*` |
| Good Hope, staircase: looking down one saw a black hole; slots between the storeys, at the top step and at the back door; a dark outline beside the yellow walls; a large dark patch with a stepped edge on the yellow wall beside the entrance | Closed; the wall has one even tone | `tools/goodhope3d/rooms_pack.py`, `src/goodhope/rooms.js`, `shell.js`, `public/goodhope3d/rooms.*` |
| Good Hope, staircase: the rods of the railing hung in the air beside the steps; no railing at the second flight, the landing and the passage; no handrail on an opened floor | One handrail from storey to storey, as on the floor plan, its rods bolted to the steps; railings beside the passage | `tools/goodhope3d/railing.py` (new) |
| Good Hope, top of the staircase: the outlines of the sign and of a window showed through the yellow wall, a dark bar across the stairs, sunlight through a wall | Gone | `src/goodhope/shell.js`, `rooms.js` |
| Good Hope, opened floor: through the stairwell one looked down to black and to the lawn | The real stairs of the two storeys below, with their own light | `src/goodhope/rooms.js`, `shell.js`, `tour.js` |
| Good Hope, opened floor: a hair-thin dark red dotted line in the corner of two living rooms; a thin dark mark at the top of a wall in the lobby | Gone | `src/goodhope/shell.js`, `tools/goodhope3d/rooms_pack.py` |
| Good Hope: walls of which one half was lighter than the other, with a slanted edge between them; a black strip under the beam over the front entrance, black thresholds | One even light on each wall; these narrow faces have light of their own | `tools/goodhope3d/halves.py` (new), `shell_pack.py`, `public/goodhope3d/shell*` |
| Good Hope: edges of windows that faded to black, wood slats with dark streaks, smudges on the back stairs and on the edges of four back balconies | The light is measured on the faces and no longer only at their corners | `tools/goodhope3d/fit.py` (new), `backstairs.py` |
| Good Hope: gaps one could look through. Below the glass of four ground-floor windows, at eye height, the view went metres deep into the hollow building; slots under all side windows, small triangles in the balcony walls beside the yellow tower, seen from outside and from the balcony, a corner above the back door, the inner sides of railing posts | Closed. Of 48 million lines of sight from missing pieces to visitors outside and on the balconies, 7,292 went through such gaps before; now 20 do, all at single dots | `tools/goodhope3d/sight.py` (new) |
| Good Hope: thin dotted lines down the blue fins, the tower and under slabs, where hidden wall pieces came through a wall by a millimetre; a wrong blue band over the back door | Gone | `tools/goodhope3d/charts.py`, `src/goodhope/shell.js` |
| Good Hope: slits as thin as a hair (0.1 to 0.5 mm) across balcony floors, the roof and the tower, where cut faces did not meet exactly: rows of faint dots from near | Closed: 25 m of them in the published version, 206 m after the hidden pieces in the line above were cut away, 2 m now, with the same colour behind | `tools/goodhope3d/weld.py` (new) |
| Both models: the slanted joints of paving, tiles and brick broke up into chains of tiny dots | Clean lines | `src/hero/ground.js`, `src/goodhope/shell.js`, `rooms.js` |
| Both models: small dark step-shaped notches at the edge of sun patches | Gone. Things at a middle distance were counted twice, as a soft and as a crisp shadow | `src/hero/shade.js` |
| Mountain Courtyard, in browsers that mix noise into pictures which a page reads back (Brave, private windows of Firefox and Safari): a third of the wild grass stood in other places, some of it could stand at the edge of the road | The plan of the ground is read with a margin | `src/hero/garden.js` |

### The pages: what was wrong

| Fault | Now | Files |
|---|---|---|
| When the device took the graphics card away (phones do that after a change of app, computers after sleep), the model stayed black or frozen. | The still picture appears at once and the model comes back by itself, otherwise with a button. | `src/hero/tier.js`, both `main.js` |
| The Mountain Courtyard page told visitors to click for an info card that no longer exists. | "Drag to look around, and choose a label to go to that place." | `index.html`, `mountain-courtyard.html` |
| The button "Fullscreen" did nothing on iPhones. | It is not shown where the browser cannot do it. | `src/hero/ui.js`, `src/styles/hero.css` |
| Labels and footer headings too pale to read easily; the compass letter touched the rim on phones | Darker, moved | `src/styles/` |
| No way past the menu with the keyboard; headings out of order; buttons without a name for screen readers | "Skip to" links, order, names | all pages |
| Without JavaScript, empty boxes and forms that did nothing | Everything can be read, forms open the mail app | all pages, `src/styles/` |
| Forms accepted phone numbers of one digit and dates in the past. | 7 to 15 digits, today or later | `src/pages/site.js` |
| The note "The rooms could not be loaded" stayed for ever. | It goes after seven seconds or with the next click. | `src/goodhope/tour.js`, `ui.js` |
| With "reduce motion" switched on, the rings round the labels still pulsed. | Nothing moves. | `src/styles/hero.css` |
| Mountain Courtyard, labels in the model: "Visitor Parking" did nothing from some places or showed the whole site from far away; "Swimming Pool" showed a pool half hidden by a roof; from some sides, trees stood in front of the play area and the prayer hall. | Every label leads to the same view as the small picture of that place, which is then marked. Whoever is already there, and closer, stays. A tap beside the thin stem of a label means what one sees there. | `src/hero/hotspots.js`, `labels.js`, `controls.js`, `ui.js`, `config.js` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | Good Hope: 6 views, 20 places on foot, 20 rooms, 3 opened floors, near and far, at ultra or high, mid and low | looked at one by one, no faults left |
| ✅ | Mountain Courtyard: 9 views, 12 close-ups at 6 m, each at high, mid and low | the same |
| ✅ | Good Hope: all five storeys opened, from the front and from behind, and every balcony, the back stairs and both shafts close up | the same |
| ✅ | Good Hope before and after the last repairs, picture against picture: 36 views on a computer, 20 on a phone | at most 1.5 % and 0.4 % of the pixels differ. The largest places looked at one by one: only what was repaired, and people who had walked on |
| ✅ | Shadows and reflections lost on purpose, both models, computer and phone | noticed and drawn again, the same picture afterwards |
| ✅ | All shader programs of both models at every level, through the compiler that browsers on Windows use | no errors. Getting ready takes longer than before: Good Hope 11 s of processor time instead of 8.3 s, Mountain Courtyard 9 s instead of 6 s; phone level 7.3 and 5.1 s. Browsers spread it over several cores and keep the result |
| ✅ | All 52 pictures of the site taken again: still pictures, loading pictures, buttons, previews for shared links | show the models as they are now |
| ✅ | Links | 547, none broken |
| ✅ | Layout: five pages at 10 to 20 window sizes: nothing sticks out, is cut off or lies on something else | no faults |
| ✅ | WhatsApp button covers nothing, at the top and at the end of the page | no faults |
| ✅ | Both forms: empty, wrong, filled in, special characters | 86 of 86 |
| ✅ | Menus, skip links, back and forward | 52 of 52 |
| ✅ | Mountain Courtyard: all 8 labels from six starting points, by mouse, finger and keyboard | always the view of that place, and the right small picture marked |
| ✅ | Keyboard only, also with the model running | every button can be reached, nothing is lost |
| ✅ | Accessibility (axe-core), computer and phone | 0 problems (one false alarm: the menu of the About page lies on the green banner) |
| ✅ | Clicks on logos, WhatsApp, email, "Contact Us", "Back to top" | right page, number, text and address |
| ✅ | Graphics card taken away once, twice, for good; files missing or line gone | still picture with a message and a button, or the model comes back |
| ✅ | Turning the phone, changing the window size, pages without JavaScript, "reduce motion" | no faults |
| ✅ | Speed control, simulated 792 times for devices of different speed | none goes back and forth, all end at the best level they can hold |
| ✅ | Memory after going round several times | constant |
| ✅ | What the simplest phones must support (WebGL 2): pictures per material, values passed on, settings, attributes | at most 12 of 16, 11 of 15, 84 of 224, 10 of 16 |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 43 materials, budget 40 |
| ✅ | `python tools/build_assets.py --report` | desktop 8.4 MB of 11, phone 6.8 MB of 7; later, for close views: desktop 8.8 MB, phone 0.8 MB |
| ⚠️ | HTML validator | only one hint about style on two pages |

#### Time for one picture, published version → now (ms, drawn by the processor)

| Good Hope Flats | front | from above | on foot | living room | lobby | opened floor |
|---|---|---|---|---|---|---|
| mid (960×540) | 1148 → 1340 | 1077 → 1283 | 1061 → 1131 | 846 → 866 | 673 → 932 | 2002 → 1563 |
| low (390×700) | 449 → 494 | 561 → 619 | 477 → 481 | 344 → 344 | 231 → 232 | 818 → 727 |

| Mountain Courtyard | aerial | main building | pool | prayer hall | south gate |
|---|---|---|---|---|---|
| mid (960×540) | 1155 → 1059 | 1085 → 1083 | 1005 → 1001 | 870 → 963 | 860 → 853 |
| low (390×700) | 712 → 619 | 517 → 516 | 550 → 524 | 402 → 406 | 481 → 482 |

Seen from outside, Good Hope needs up to a fifth more work than before on a computer and a tenth more on a phone: soft shadows (the
largest part), fuller grass, a lawn with blades, real leaves on the near trees. The speed control evens this out. The lobby shows more
of the outside than before and still costs less than any view from outside. The opened floor needs a fifth less.

### Open items (carry forward)

1. **Real devices** — how fast and how sharp the models are on an ordinary phone and an office computer can only be seen there. `?debug` shows the numbers. Safari and Firefox need a look, too.
2. **Mountain Courtyard's full address** — still "to be confirmed" on four places of the site.
3. **About page** — the text is still marked as a placeholder.
4. **The forms need a mail app**, as in Run 6.
5. The points of Run 4 that concern the plan of Mountain Courtyard.

---

## Run 8 — 2026-12-31

**Build:** branch `claude/quirky-faraday-ml6415`, on top of Runs 5 to 7: what still looked wrong from the closest distance (6 m), and the info card taken out.
**Pages, viewports, tiers:** as in Run 7. **Note:** scripted in headless Chromium **without a graphics card**, like Run 7: no frame rates.

### Changes made in this run

| Change | Files |
|---|---|
| The info card that opened at a click on a place (name, text, tags, "Enquire") is gone. A click still flies there. The place and its label light up for five seconds. | `src/hero/labels.js` (was `popups.js`), `src/hero/hotspots.js`, `src/hero/content.js` (deleted), `src/styles/` |
| Labels could reach into the menu bar or into each other, because their size was only guessed. Near the menu a label now slides down along its stem, neighbours move apart, and the label of the chosen place comes before the others. | `src/hero/labels.js`, `src/styles/hero.css` |
| Faces were too coarse for close views, on phones hardly more than a patch of skin. They now get far more triangles than the clothes. In the sun, dark hair looked fair on phones. | `tools/live3d/people_lod.mjs`, `tools/live3d/people_pack.py` |
| Clothes: prints and checks on shirts were smeared, the boys' trousers all looked the same, and raised sleeves and a girl's dress had torn edges. | `tools/live3d/people_prep.py`, `tools/live3d/cast_live.py`, `tools/mockups/lib/drape.py` |
| Hedges and bushes grew through five benches. They now step back or aside. | `tools/live3d/benches.py` |
| Cloth from the first pictures of the wedding stuck out of the lawn beside the long red pergola. | `tools/mockups/lib/stage.py`, `tools/live3d/decor_src.py` |
| Stones in walls that stand at an angle, like the one under the stage, were stretched, and some were cut in two. | `tools/live3d/structures.py` |
| Moving cars were always drawn in their plain version, with beige tyres. | `src/hero/cars.js`, `src/hero/config.js` |
| In the sun, black loudspeakers looked grey and red wood pink. | `src/hero/details.js`, `src/hero/surfaces.js` |
| The nine site photos, both loading pictures and the picture for shared links were taken again. | `public/assets/images/` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | 3D scene loads, a click on a place flies there without a card, its light goes out by itself, tour runs, all 9 pictures of the strip are there; the + button brings the camera to 6.0 m at both places and the detailed version is shown there; no errors or warnings in the console | home page: ultra, high, low, high and low with "reduce motion"; Mountain Courtyard: high, low |
| ✅ | All 8 places: the camera ends where the place can be seen, starting from the aerial view, the main building and a low angle | 24 of 24 on a desktop, 24 of 24 on a phone |
| ✅ | After a click on each place: no card, no label covers another one, the menu, the map buttons, the logo or the small pictures (1280×720, 390×844, 844×390) | 8 of 8 each |
| ✅ | Labels and places react to a click and to a tap; a place under the mouse lights up | 8 of 8 each |
| ✅ | Moving cars, one full lap: distances and wheels as in Run 7 | |
| ✅ | Pages without 3D, desktop and phone: no errors, no hidden parts, no sideways scroll | 10 of 10 |
| ✅ | Good Hope Flats, which shares the code for light, surfaces and cars: same pictures as before in 3 views, except for darker tyres (0.3 % of the pixels) and people who walk; tour outside and through the rooms without errors | pictures: high; tour: high, low |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 43 materials, budget 40 |
| ✅ | Gzipped copies: same bytes as the originals in every situation of Run 7 | 6 situations, 9 files each |
| ✅ | `python tools/build_assets.py --report` | desktop 8.4 MB of 11, phone 6.8 MB of 7; later, for close views: desktop 8.8 MB, phone 0.8 MB |

#### Quality tiers

| Tier | draw calls | triangles | right up close (6 m) |
|---|---|---|---|
| low (phone 390×844) | 81–272 | 0.41–0.95 M | 129–232, 0.85–1.38 M |
| mid (1440×900) | 98–259 | 0.60–1.35 M | 174–265, 1.45–2.12 M |
| high (1440×900) | 114–271 | 0.76–1.42 M | 187–281, 1.53–2.20 M |
| ultra (1440×900) | 116–273 | 0.93–1.44 M | 189–279, 1.59–2.38 M |

Counted like the table of Run 7.

### Open items (carry forward)

As in Run 7.

---

## Run 7 — 2026-12-31

**Build:** branch `claude/quirky-faraday-ml6415`: visitors can zoom right up to everything, and the children's play area and the
amphitheatre are modelled down to bolts, chains and cushions.
**Pages:** `index.html`, `mountain-courtyard.html`, `good-hope-flats.html`; without 3D also `about.html`, `contact.html`.
**Viewports:** 1440×900, 1280×720, 1280×800, 390×844 (phone, with touch). **Tiers:** ultra, high, low; low and high also with "reduce motion".
**Note:** as in Runs 3 and 4, scripted in headless Chromium **without a graphics card**: no frame rates.

### New

| What | Details | Files |
|---|---|---|
| Zoom | Up to 6 m from everything (before: 35 m), towards what is under the cursor or between two fingers. The camera climbs over walls, roofs, steps and parked cars; trees and people right in front of it make way; the view close up is lower, and it no longer begins to turn by itself. | `src/hero/controls.js`, `src/hero/obstacles.js`, `src/hero/forest.js`, `src/hero/trees.js`, `src/hero/popups.js` |
| Children's play area | Play tower with roof and flag, two slides, a tunnel slide and a climbing ramp; swings on chains; carousel with a striped roof; see-saw; climbing dome; spring riders; toadstools; soft floor in several colours with safety zones and hopscotch; crayon posts and an arch at the entrance; scooter, pushchair, school bags, balloons | `tools/live3d/details_play.py`, `src/hero/ground.js`, `src/model/play.js` |
| Amphitheatre | Marble stage with carpet, sofa, brass lamps, umbrellas, flower carpet (pookalam), cake and gift tables, loudspeakers, microphone and film camera; carved and gilded timber frame with mango leaves; on the steps a red runner, seat cushions, lanterns, flower pots, small lights and handrails with garlands; welcome board | `tools/live3d/details_stage.py` |
| Garlands | Close up every marigold and rose has petals | `src/hero/blossoms.js`, `tools/live3d/blossoms.py` |
| Light | Worked out again for both places, for every point of the new things and three times as fine on the ground | `tools/live3d/details.py`, `src/hero/details.js` |
| Loading | A plain version of both places comes with the first picture. Desktops fetch the detailed one afterwards, phones a lighter one when the camera comes near. Phones also get a smaller picture of the valley floor. | `src/hero/details.js`, `src/hero/packed.js` |
| Views | "Recreation Zone" shows the play area itself, with its entrance in front; choosing "Amphitheatre" shows the stage from the seats' side instead of the back of the wall, "Children's Play Area" shows the whole place | `src/hero/config.js`, `src/hero/hotspots.js` |

The arch, the coloured posts, the toadstools and everything for the wedding are ideas; the site plan does not show them.

### Fixes made in this run

| Fix | Files |
|---|---|
| Close up, faces had holes instead of eyes, some shoes were missing and one looked through the gap between headscarf and face. | `tools/live3d/people_prep.py`, `src/hero/people.js` |
| Guests in the amphitheatre sat 10 to 30 cm too far back, with their calves inside the stone. | `tools/live3d/world2.py` |
| The dress of a clapping guest broke into pieces while she clapped. | `tools/live3d/people_pack.py` |
| The slopes of the south gate's roof did not reach its edges. | `src/model/structures.js` |
| Soil and lawn looked grainy close up. | `src/hero/ground.js` |
| Black and blue dots in the garlands on phones. | `src/hero/people.js`, `src/hero/surfaces.js` |
| Clothes had flaws that show now that visitors come this close: the bride's skirt was open at the back, sarees had frayed sleeves and holes at neck and hem, the hands of girls with bent arms were wrapped in cloth, their tights lay on top of the shoes, and narrow folds were black slits. | `tools/mockups/lib/drape.py`, `tools/live3d/people_prep.py`, `tools/live3d/people_pack.py`, `tools/live3d/world2.py` |
| The joints between wall stones looked like small stairs close up. | `src/hero/surfaces.js` |
| The inside of bushes and potted plants was a blur close up, and some bushes were bald on one side (the large one behind the amphitheatre, for example). | `src/hero/garden.js`, `tools/live3d/pack_near.py` |
| Grain in the shade of trees, on things right in front of the camera (less of it now). | `src/hero/lighting.js` |
| The size report counts what is loaded later for close views. | `tools/build_assets.py` |
| The nine site photos, both loading pictures and the picture for shared links were taken again. | `public/assets/images/` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | 3D scene loads, card opens, tour runs, all 9 pictures of the strip are there; no errors or warnings in the console | home page: ultra, high, low, high and low with "reduce motion"; Mountain Courtyard: high, low |
| ✅ | The + button brings the camera to 6.0 m at the amphitheatre and at the play area, and the detailed version is shown there | the same seven visits |
| ✅ | Phone: the detailed versions are fetched when the camera comes near, not before | aerial view: none; main building: amphitheatre; play area: both |
| ✅ | All 8 places: the camera ends where the place can be seen, starting from the aerial view, the main building and a low angle | 24 of 24 on a desktop, 24 of 24 on a phone |
| ✅ | No label covers the open card and the card stays clear of the menu bar (1280×720) | 8 of 8 |
| ✅ | Labels and the places themselves react to a click (1280×800) and to a tap (390×844); a place under the mouse or a chosen one lights up in its own colours | 8 of 8 each |
| ✅ | Moving cars, one full lap (984 m, 144.4 s), measured with the page's own code: never closer to the play area's things than 1.04 m, to the amphitheatre's than 1.52 m, to a person than 0.42 m; wheels at most 3 cm below the road | |
| ⚠️ | The same: at a small step in the parking drive a wheel is up to 24 cm above the road for a moment | as in Run 4 |
| ✅ | Pages without 3D (`?3d=off`, About, Contact, Good Hope Flats), desktop and phone: no errors, no hidden parts, no sideways scroll | 10 of 10 |
| ✅ | Good Hope Flats, which shares the light and surface code: same pictures as before in 3 views (0.2 % of the pixels differ slightly), tour outside and through the rooms without errors | pictures: high; tour: high, low |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 43 materials, budget 40 |
| ✅ | Gzipped copies: same bytes as the originals; also when the host unpacks or refuses them, when a copy is damaged and in browsers that cannot unpack them | 6 situations, 9 files each |
| ✅ | `python tools/build_assets.py --report` | desktop 8.4 MB of 11, phone 6.8 MB of 7; later, for close views: desktop 8.5 MB, phone 0.8 MB |
| ✅ | Again after the merge with Runs 5 and 6: Mountain Courtyard looks the same as before the merge, Good Hope the same as in Run 6; both places also load in the new order of downloads and when the line breaks off once; no file is fetched twice; the WhatsApp button stays clear of the cards | 7 and 8 pictures (high, low), no difference; all 8 cards at 1280×720 and 390×844 |
| ⚠️ | On phones, and on computers so slow that the scene drops to "low", trees right in front of the camera are soft photographs | as before; real leaves there would cost too much |

#### Quality tiers

| Tier | draw calls | triangles | the same on Run 4's version | right up close (6 m) | scene files |
|---|---|---|---|---|---|
| low (phone 390×844) | 81–272 | 0.41–0.96 M | 107–277, 0.41–0.92 M | 129–232, 0.84–1.37 M | 5.7 MB, then 0.8 MB when the camera comes near |
| mid (1440×900) | 98–259 | 0.60–1.31 M | 98–264, 0.59–1.04 M | 174–265, 1.41–2.08 M | 7.2 MB, then 8.3 MB for close views |
| high (1440×900) | 114–271 | 0.76–1.38 M | 118–276, 0.75–1.08 M | 187–281, 1.48–2.15 M | the same |
| ultra (1440×900) | 116–273 | 0.93–1.40 M | 118–278, 0.92–1.11 M | 187–278, 1.54–2.31 M | the same |

Range over six camera presets, and over four close views of the two places. Counted with `?still`, which keeps full detail; without a
graphics card the scene lowers its detail by itself, so the numbers in Run 4 are smaller than those measured here for the same version.

### Open items (carry forward)

1. **Frame rate on real devices** — as in Run 3 item 1. The two places are heavier close up now, so this matters more than before.
2. **What still differs from the plan** — as in Run 4 item 2.
3. **Link preview** — as in Run 5 item 2.
4. **Road outside the south gate, map pin, long cache headers** — as in Run 3 items 2, 3 and 5.
5. **The forms need a mail app, full address of Mountain Courtyard** — as in Run 6 items 1 and 2.

---

## Run 6 — 2026-12-31

**Build:** branch `claude/lucid-bardeen-bmotya`: WhatsApp button, real email address, logo of Good Hope.
**Pages:** all five. **Viewports:** 27 window sizes from 1920×1080 down to 320×568, phones also held sideways.
**Note:** scripted in headless Chromium without a graphics card, like Run 5. WhatsApp and the mail app are not in the test environment: the links were followed up to their address and text.

### Changes

| Change | Files |
|---|---|
| The logo in the header of the Good Hope page led to the Mountain Courtyard page. It now leads to the Good Hope page. | `good-hope-flats.html` |
| "Contact Us" on the Good Hope page, in the menu and at the bottom, led to the wedding enquiry form of Mountain Courtyard. It now leads to the enquiry form on the same page. | `good-hope-flats.html` |
| WhatsApp button (+91 85939 90207) with a first sentence that names the project. On the 3D model it is the last button at the right edge; further down, and on the other pages, it stands in the bottom corner, beside "Back to top". | all pages, `src/styles/`, `src/pages/site.js` |
| Enquiries go to finudeveloper@gmail.com. If no mail app opens, the message under the form offers to send the same text on WhatsApp. | `src/pages/site.js`, `contact.html`, `good-hope-flats.html` |
| Mountain Courtyard: on windows lower than about 800 px (most laptops) the last buttons at the right edge lay hidden under the small pictures. They now stay above them. | `src/styles/hero.css` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | Logo, WhatsApp buttons, number, email, "Back to top" clicked on all five pages, computer and phone | right page, number, text and address |
| ✅ | "Contact Us" on the Good Hope page, in the menu and at the bottom, at seven window sizes, also with the model running | the form "Ask about a flat", without loading the page again |
| ✅ | Both forms: empty, then filled in | empty ones are not sent; the mail and the WhatsApp text hold everything that was typed |
| ✅ | WhatsApp button and the buttons beside it at 27 window sizes; with the model running, while only pictures are shown, and at the end of the page | nothing lies on anything else |
| ✅ | Good Hope with the model running at four sizes: outside, on foot, opened floor, rooms | buttons, panels and labels clear of each other |
| ✅ | Mountain Courtyard at 1280×600 and 390×844: 9 views, 5 labels with their cards | no errors |
| ✅ | Good Hope: outside → opened floor → flat → kitchen → walking with the keys, scrolling the page | no errors |

### Open items (carry forward)

1. **The forms need a mail app** — "Send enquiry" opens the visitor's mail app with everything filled in, and the visitor presses Send there. Sending without a mail app needs a form service or a server.
2. **Mountain Courtyard's full address** — still "to be confirmed" on the site.
3. Items 1, 2 and 4 of Run 5.

---

## Run 5 — 2026-12-31

**Build:** branch `claude/lucid-bardeen-bmotya`: both 3D models made faster (loading and drawing), faults in the Good Hope model removed.
**Pages:** `good-hope-flats.html`, `mountain-courtyard.html`, `index.html`; without 3D also `about.html`, `contact.html`.
**Viewports:** 1920×950 down to 800×600, tablets 1024×768 and 768×1024, phones 390×844, 844×390 and 667×375 (with touch). **Tiers:** high, mid, low.
**Note:** scripted in headless Chromium **without a graphics card**. The times below compare two versions on the same machine; they are not the times of a real phone or computer.

### Speed

Time for one picture, version of this morning → now (ms, drawn by the processor):

| Good Hope Flats | front | from above | on foot | opened floor | living room | kitchen |
|---|---|---|---|---|---|---|
| computer quality (`high`) | 980 → 760 | 1103 → 852 | 955 → 748 | 1541 → 1236 | 1677 → 430 | 1195 → 502 |
| phone quality (`low`) | 546 → 462 | 835 → 624 | 597 → 516 | 1041 → 889 | 929 → 347 | 926 → 353 |

| Mountain Courtyard | aerial | main building | amphitheatre | recreation | west gate |
|---|---|---|---|---|---|
| computer quality (`high`) | 1451 → 931 | 1158 → 874 | 871 → 624 | 1018 → 770 | 739 → 553 |
| phone quality (`low`) | 1478 → 853 | 1230 → 745 | 854 → 570 | 1057 → 635 | 1068 → 590 |

Loading over a line of 10 Mbit/s, from a test server that works like the real host (HTTP/2, packed text), with a processor slowed down 4 times (phone) or 2 times (computer):

| | until all is loaded and built, phone | until the model is on screen, computer |
|---|---|---|
| Good Hope Flats | 10.2 → 6.8 s | 22.4 → 12.1 s |
| Mountain Courtyard | 16.5 → 7.4 s | 26.7 → 14.5 s |

What was done:

| Change | Files |
|---|---|
| The code comes first and the files follow in the order in which the model is put together. All at once they shared the line, and the building, which everything waits for, came last. | `src/hero/prefetch.js`, `src/goodhope/downloads.js`, both `manifest.py` |
| Shaders are prepared while the files are still loading, and all of them before the model is shown: nothing is compiled while somebody looks. | `src/hero/prepare.js` |
| The sharpness of the picture follows the device, in motion and at rest; on slow devices the model gets simpler as well. | `src/hero/performance.js` |
| One lean drawing chain instead of several passes; a middle quality level for office computers. | `src/hero/post.js`, `src/hero/tier.js` |
| Rooms only draw what can be seen through their windows; fewer triangles in the building and the trees. | `src/goodhope/outlook.js`, `src/goodhope/sight.js`, `tools/goodhope3d/`, `src/hero/forest.js` |
| Devices that are far too slow keep the pictures, with a button to start the model anyway. | `src/hero/main.js`, `src/goodhope/main.js` |

### Fixes made in this run

| Fix | Files |
|---|---|
| One dropped connection during loading, and the model gave up ("could not be loaded"). It now asks again, a little later; the bar never goes back. | `src/hero/prefetch.js` |
| The panel "Look inside" lay on flats A and C and hid their labels on small laptop windows, tablets and phones held sideways. | `src/styles/flats.css`, `src/goodhope/views.js` |
| Good Hope had no real back staircase and back entrance; some walls had gaps and light leaked in. | `tools/goodhope3d/` |
| Shaded walls and the shady side of the building were too dark and blotchy; edges of sunlight on walls and floors were jagged. | `tools/goodhope3d/`, `src/goodhope/light.js` |
| Plants on the sit-outs were black, palms too flat. | `tools/goodhope3d/plants_light.py`, `src/goodhope/plants.js` |
| Labels lay over the logo, over each other or half outside the picture on phones. | `src/goodhope/ui.js` |
| Stripes in the sky, and an empty strip between the forest and the horizon. | `tools/live3d/make_sky.py`, `src/hero/lighting.js` |
| The walk on phones began in front of a wall. | `src/goodhope/views.js` |
| Small pictures of the views showed repeated strips at their edges. | `src/styles/hero.css`, `src/styles/flats.css` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | Good Hope: 88 pictures of the rooms and 13 from outside, compared with the version before each change | only the intended differences |
| ✅ | Mountain Courtyard: 9 views, the same | unchanged by the new loading |
| ✅ | Labels: 1,023 camera positions each at 390×844, 900×650 and 1366×700 | none cover each other |
| ✅ | Good Hope: outside → opened floor → flat → kitchen → walking with the keys, scrolling the page | no errors |
| ✅ | Mountain Courtyard: 9 views, 8 labels, the cards open inside the window (1280×720, phone) | no errors |
| ✅ | No shader is built after the model is on screen | high and low, both models |
| ✅ | All shaders through the Windows compiler (Direct3D) | no errors |
| ✅ | Downloads: line gone for two seconds, every first request refused, host busy, packed copies missing or damaged, browser that cannot unpack | the model loads in all cases |
| ✅ | Nothing is downloaded twice; the rooms are there before somebody on a phone looks inside | |
| ✅ | Devices without a graphics card: pictures, "Load 3D anyway" starts the model | both models, computer and phone |
| ✅ | Pages without 3D, desktop and phone | 10 of 10 (the Google map is blocked in the test environment) |
| ✅ | `python tools/build_assets.py --report` | desktop 8.3 MB of 11.0, phone 6.9 MB of 7.0 |

### Open items (carry forward)

1. **Real devices** — how fast and how sharp the models are on an ordinary phone and an office computer can only be seen there. `?debug` shows the numbers.
2. **Link preview** — checked on the published site: https works, and all five pages hand out their title, text, picture (1200×630, under 280 KB) and tab icon. The card itself can only be seen in WhatsApp, which may keep the old one of links that were shared before.
3. **Placeholder contact details and address** — the enquiry forms still use `enquiries@mountaincourtyard.example`, which does not exist.
4. The points of Run 4 that concern Mountain Courtyard.

---

## Run 4 — 2026-12-31

**Build:** branch `claude/quirky-faraday-ml6415`: the 3D model matched with the site plan (`public/assets/images/site-render.webp`) in
four places, two visible mistakes removed, link preview and tab icon added.
**Pages:** `index.html`, `mountain-courtyard.html`, `good-hope-flats.html`; without 3D also `about.html`, `contact.html`.
**Viewports:** 1440×900, 1280×720, 1280×800, 390×844 (phone, with touch). **Tiers:** ultra, high, low; low and high also with "reduce motion".
**Note:** as in Run 3, scripted in headless Chromium **without a graphics card**: no frame rates.

### Matched with the plan

| On the plan | Now in the model | Files |
|---|---|---|
| Three zebra crossings around the amphitheatre | In front of the hall, at the top of the parking drive and at its foot | `src/model/roads.js` |
| A garden around the long red pergola | Terraces with walks, stairs, walls, trees and flower beds on the slope between the ring road and the access road, instead of parked cars | `src/model/gardens.js`, `src/model/garden-build.js`, `src/model/terrain.js` |
| Curved paths in front of the prayer hall | Curved walks with steps from both doors and from a round place between them, instead of one path; a footpath along the ring road | the same |
| Planting beside the convention centre | The ring road bends closer to the hall there and has no parking bays any more: trees, hedges and lawn | `src/model/layout.js`, `src/model/garden-build.js` |

### Fixes made in this run

| Fix | Files |
|---|---|
| Black marks on the wedding carpet: its picture lay the wrong way round, so the dark spots under the couple's shoes showed at the guests' end. | `src/hero/people.js` |
| The steps of the prayer hall hung above the path. They now stand on paved courts. | `src/model/terrain.js`, `src/model/gardens.js` |
| A shared link had no picture and no title, and the browser tab no icon. | `*.html`, `public/assets/icons/`, `public/assets/images/share/`, `src/hero/capture.js` |
| A patch of light that belongs on the pool lay on the ground in front of the hall, and the water had the wrong light. | `tools/live3d/pack_light.py` |
| Strips of soil beside the roads stood in the air wherever the land falls away (up to 7.7 m). They follow the ground now. | `src/model/roads.js` |
| One could look under the kerbs: they had no front. | `src/model/roads.js` |
| A moving car passed a child with only 5 cm to spare. Its line runs further away now (0.5 m, and never less than 0.3 m to anybody). | `src/hero/config.js` |
| Trees of the forest around the plot grew out of the ring road's asphalt (15 of them), out of its kerb and through the prayer hall's roof, and a boulder lay on the kerb against a parked car. The planting now keeps clear of roads, kerbs and the hall. | `src/model/vegetation.js`, `src/model/rocks.js` |
| The fronts of outdoor steps were lit like flat ground. | `src/hero/ground.js` |
| Parts of the buildings were missing: the underside of the main building's eaves (from below one saw the sky between wall and roof), a piece of the boundary wall, and many narrow strips along roof edges, ridges and ledges. | `tools/live3d/structures.py` |
| The sign at the south gate was nearly black and lacked a part of its post, and a thin line of soil crossed the road there. | `tools/live3d/structures.py`, `tools/live3d/build.py`, `tools/live3d/gate_road.py` |
| "Visitor Parking" and "Prayer Hall" showed little of these places. | `src/hero/config.js` |
| The nine site photos and both loading pictures were taken again. | `public/assets/images/` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | 3D scene loads, card opens, tour runs, all 9 pictures of the carousel are drawn; no errors or warnings in the console | home page: ultra, high, low, high and low with "reduce motion"; Mountain Courtyard: high, low |
| ✅ | All 8 places: the camera ends where the place can be seen, starting from the aerial view, the main building and a low angle | 24 of 24 on a desktop, 24 of 24 on a phone (the play area from the low angle: upper half, as before, a tree covers the rest) |
| ✅ | No label covers the open card and the card stays clear of the menu bar (1280×720) | 8 of 8 |
| ✅ | Labels and the play area itself react to a click (1280×800) and to a tap (390×844) | |
| ✅ | Moving cars, one full lap (984 m, 144.4 s), measured with the page's own code: always on asphalt; never closer to each other than 0.50 m, to a person than 0.34 m, to a parked car than 0.38 m; wheels at most 3 cm below the road | |
| ⚠️ | The same: at a small step in the parking drive a wheel is up to 24 cm above the road for a moment | hardly visible; left as it is |
| ✅ | Pages without 3D (`?3d=off`, About, Contact, Good Hope Flats), desktop and phone: no errors, no hidden parts, no sideways scroll | 10 of 10 |
| ✅ | Good Hope Flats, which shares code with this scene: same pictures as before in 3 views (only the people move), tour outside and through the rooms without errors | pictures: high; tour: high, low |
| ✅ | Gaps in the buildings: the pieces that the scene leaves out as hidden, drawn in colour and looked at from about 900 places in the open, 2 to 20 m in front of the walls | 137 tiny ones can be seen (26 of 40 pixels or more). Buildings that did not change: about 5,100 before, 131 now |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 43 materials, budget 40 |
| ✅ | Gzipped copies: same bytes as the originals; also when the host unpacks or refuses them, when a copy is damaged and in browsers that cannot unpack them | 6 situations, 9 files each |
| ✅ | `python tools/build_assets.py --report` | desktop 10.6 MB of 10.7, phone 6.7 MB of 6.8 |

#### Quality tiers

| Tier | draw calls | triangles | scene files |
|---|---|---|---|
| low (phone 390×844) | 101–155 | 0.37–0.69 M | 5.8 MB |
| high (1440×900) | 120–179 | 0.60–1.03 M | 9.6 MB, then 2.8 MB of people for close views |
| ultra (1440×900) | 120–181 | 0.61–1.06 M | the same |

Range over six camera presets.

### Open items (carry forward)

1. **Frame rate on real devices** — as in Run 3 item 1.
2. **What still differs from the plan** — the amphitheatre is about a third smaller; the access road has no bays at the foot of the pergola garden (the ground drops 7 m there and the bank needs the room); the parking drive has room for three bays instead of seven; the crossings at the drive lie 2.5 m and 3.5 m beside their places on the plan; the plan's road opening at the upper right is not built, and the road behind West Pergola Gate ends after a few metres. The last two need to know where these roads lead.
3. **Link preview** — can only be tried once the change is on quwwatgroup.com. WhatsApp may keep showing the old preview of links that were shared before.
4. **Road outside the south gate, placeholder contact details, map pin, long cache headers** — as in Run 3 items 2 to 5.

---

## Run 3 — 2026-12-30

**Build:** branch `claude/quirky-faraday-ml6415`: the live 3D model rebuilt with path-traced light, photoreal trees, people, cars,
pool, rocks and birds (`tools/live3d/README.md` tells how it is made).
**Pages:** `index.html`, `mountain-courtyard.html`; without 3D also `about.html`, `contact.html`, `good-hope-flats.html`.
**Viewports:** 1440×900, 1280×720, 1280×800, 390×844 (phone, with touch). **Tiers:** ultra, high, low; low and high also with "reduce motion".
**Note:** scripted run in headless Chromium **without a graphics card** (software rendering, about one picture a second). What the
page does, what it looks like, what it downloads and how much it draws is reliable; frame rates are not, so none are given.

### Fixes made in this run

| Fix | Files |
|---|---|
| Moving cars drove through the edge of the play area, a hedge and each other, sank into the road or hovered above it. New line for the whole lap, wheels that follow the road, start times that keep the cars apart, and shadows that lie on the ground. | `src/hero/config.js`, `src/hero/life.js`, `src/hero/ground.js` |
| The parking drive met the ring road with a step and a dark strip, and a wedge of soil lay on the hairpin road. | `tools/live3d/road_joints.py` |
| The access road ended at the south gate. A short stretch of road now leads through it and on into the trees. | `tools/live3d/gate_road.py` |
| With "reduce motion" switched on, the ground and all roads were missing (a shader did not compile). | `src/hero/ground.js` |
| Choosing a place from a low angle could end in front of a roof or in the trees. The camera now rises as far as needed to see most of the place. | `src/hero/hotspots.js`, `src/hero/controls.js` |
| A tree right in front of the camera filled the whole picture. It now dissolves. | `src/hero/forest.js`, `src/hero/trees.js` |
| All pictures of the carousel were drawn in one go, which could stall the opening flight, and large pictures were made for the Site Images gallery although its tabs are gone since 19 November. Now one small picture at a time; the large ones only if the tabs come back. | `src/hero/app.js`, `src/hero/capture.js`, `src/hero/performance.js` |
| Labels of nearer places lay on top of the open info card, and the card could slide under the menu bar. | `src/hero/popups.js`, `src/styles/hero.css` |
| The nine site photos and both loading pictures still showed the old model. | `public/assets/images/` |
| Many web hosts send `.glb` and `.bin` files uncompressed. The large ones are now also stored gzipped and unpacked by the browser: 1.0 MB less on phones, 1.1 MB less on desktops. | `src/hero/prefetch.js`, `tools/live3d/manifest.py` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | 3D scene loads, card opens, tour runs; no errors or warnings in the console | home page: ultra, low, high and low with "reduce motion"; Mountain Courtyard: high, low |
| ✅ | All 8 places: label opens its card, the camera ends where the place can be seen, starting from the aerial view, the main building and a low angle | 24 of 24 |
| ✅ | No label covers the open card and the card stays clear of the menu bar (1280×720) | 8 of 8 |
| ✅ | Phone: labels and the play area itself react to a tap; the card opens as a bottom sheet | |
| ✅ | All 9 pictures of the carousel are drawn | |
| ✅ | Site Images gallery still works when its tabs are put back: 12 pictures, next / previous, 3D paused behind it | |
| ✅ | Moving cars, one full lap (993 m, 145.5 s), measured with the page's own code: always on asphalt; never closer to each other than 0.44 m, nor than 0.21 m to a person; wheels at most 2 cm below the road | |
| ⚠️ | The same: at a small step in the ring road a wheel is up to 25 cm above the road for a moment | hardly visible; left as it is |
| ✅ | Pages without 3D (`?3d=off`, About, Contact, Good Hope Flats), desktop and phone: no errors, no hidden parts, no sideways scroll | 10 of 10 |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 42 materials, budget 40 |
| ✅ | Gzipped copies: same bytes as the originals; also when the host unpacks or refuses them, when a copy is damaged and in browsers that cannot unpack them | 6 situations, 9 files each |
| ✅ | `python tools/build_assets.py --report` | desktop 10.3 MB of 10.7, phone 6.4 MB of 6.8 |

#### Quality tiers

| Tier | draw calls | triangles | scene files |
|---|---|---|---|
| low (phone 390×844) | 101–151 | 0.31–0.76 M | 5.6 MB |
| high (1440×900) | 120–177 | 0.57–1.18 M | 9.4 MB, then 2.8 MB of people for close views |
| ultra (1440×900) | 121–180 | 0.57–1.21 M | the same |

Range over six camera presets. Run 1 had 326–345 draw calls and 1.6–1.7 M triangles on high and ultra. The new scene has more work
per pixel instead (light, water, leaves), so fewer triangles do not prove that it is faster.

### Open items (carry forward)

1. **Frame rate on real devices** — open the page with `?debug` on the development laptop, on an ordinary laptop and on at least one iPhone and one Android phone. If a device is too slow, start with the tier limits in `src/hero/tier.js`. (Also Run 1 item 4.)
2. **Download** — the scene grew from 1.3 MB to 9.4 MB (phones 5.6 MB): about 9 s (phones 6 s) on 4G at 9 Mbit/s before it replaces the loading picture. Long cache headers for `public/` make every later visit fast.
3. **Road outside the south gate** — drawn without a plan. Correct `tools/live3d/gate_road.py` if the real road lies differently.
4. **Placeholder contact details** — address, phone and `enquiries@mountaincourtyard.example` (the form sends to this address).
5. **Map pin** — as in Run 2 item 4.
6. Run 2 items 1 and 3 about the size of the models are settled: the host no longer has to compress them. It still should compress `.html`, `.css`, `.js` and `.svg`.

---

## Run 2 — 2026-12-02

**Build:** branch `p3-south-area`, on top of `494151c` (site made Mountain Courtyard only, minimal look) plus this run's fixes.
**Pages:** `index.html`, `about.html`, `contact.html`. **Viewports:** 320, 375, 768, 1024, 1440 px wide.
**Note:** the app's browser pane was off screen for this run, so it delivered scroll events and animation frames late;
timings below are relative (before / after), not absolute.

### Fixes made in this run

| Fix | Files |
|---|---|
| "Enquire" button in every 3D info card linked to `#contact`, which no longer exists (did nothing). Now opens `contact.html#enquire`. | `src/hero/popups.js` |
| Info-card button had grown to full size with the new button style; small size restored. | `src/styles/pages.css` |
| Sections jumped past (a `#location` link, End key, dragging the scrollbar) could stay invisible: the reveal used an observer that can miss skipped elements. Reveal is now by position on load, scroll and resize. | `src/pages/site.js` |
| Enquiry form at 1024 px: "Preferred date (optional)" wrapped and pushed its box 11 px lower than Occasion / Guests; the native date box was also 2 px taller. Row aligned, one-line fields fixed at 48 px. | `src/styles/pages.css` |
| Earliest allowed event date used UTC, so in India between midnight and 05:30 it still allowed yesterday. Uses the local date now. | `src/pages/site.js` |
| Two images without width / height (layout could jump while they load). | `index.html`, `about.html` |
| Enquiry form had no heading for screen-reader navigation; hidden "Enquiry form" heading added. | `contact.html`, `src/styles/pages.css` |

### Speed changes

| Change | Effect | Files |
|---|---|---|
| Draco, KTX2 and Meshopt decoders are imported only when a model file lists their extension. The models use none of them. | 7 fewer CDN files (24 → 17) | `src/hero/loader.js`, `tools/validate-model.js` |
| The post-processing helpers imported by the first three.js modules are preloaded with them instead of one level later. | three.js finished ~330 ms sooner in this run (477 → 145 ms after start) | `src/hero/prefetch.js` |
| Dev server serves brotli (quality 11, cached in `.cache/br/`) when the browser accepts it, gzip otherwise. | models 1.88 MB → 1.27 MB; home page 2.16 MB → 1.59 MB | `serve.py`, `.gitignore` |
| Site plan on the home page: 900 px version for normal screens (`srcset`), full 1600 px kept for large ones. | 117 KB → 43 KB | `index.html`, `public/assets/images/site-render-900.webp` |
| About page aerial photo uses the phone poster on phones (already downloaded for the banner). | 172 KB less on phones | `about.html` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | Every internal link, anchor, image, script and stylesheet on the 3 pages resolves | |
| ✅ | No sideways scroll, no header overlap, nothing off screen at 320 / 375 / 768 / 1024 / 1440 px on all 3 pages | 15 of 15 |
| ✅ | 3D model loads, 8 labels, presets, info card open / Escape, zoom, reset, labels toggle, 9 preset thumbnails | |
| ✅ | Enquiry form: name, phone, email, occasion, past date, 0 / 2.5 guests all rejected with a message; valid values accepted; every field has a label | |
| ✅ | Location map loads (Nellamkandi, near Koduvally) on home and contact pages | |
| ✅ | Mobile menu opens, closes on outside click / Escape / link tap | |
| ✅ | No console errors from the site's own code | |
| ⚠️ | Browser message "Transition was aborted because of invalid state" on page changes | Raised by Chrome's page-change fade while the pane is off screen; not catchable from page code. Check in a visible Chrome / Edge window. |
| ⚠️ | Submitting the form opens the visitor's mail app | not triggered here (it would open the mail app on this computer) |

### Open items (carry forward)

1. **Production hosting** — serve the `.glb`, `.js`, `.css`, `.html` and `.svg` files with brotli (precompressed if the host allows) and long cache headers for `public/` (the dev server sends `no-store`). Without brotli the 3D models are a third larger.
2. **Placeholder contact details** — address, phone and `enquiries@mountaincourtyard.example` (the form sends to this address).
3. **Model size** — the models are 1.27 MB with brotli; meshopt compression in the model build could roughly halve that again (the decoder now loads only when a file needs it).
4. **Map pin** — the map searches "Nellamkandi"; set exact coordinates once the site pin is confirmed (`MAP_Q` in the location block).
5. Run 1 items 3 and 4 (fullscreen in a normal browser window, real phones) still apply. Run 1 items 1 and 2 are gone with the old header.

---

## Run 1 — 2026-11-18

**Build:** branch `p3-south-area`, on top of `f3ce45b` plus this run's changes (desktop zoom, label distances,
fullscreen error, small-phone nav, re-rendered posters).
**Viewports:** desktop 1440×900, tablet 768×1024 (portrait), phones 414×896, 375×812, 320×640.
**Tiers:** high (most checks), low and ultra (load + framing + frame rate).

### Changes made in this run

| Change | Files |
|---|---|
| Desktop / big screens (landscape, wider than 760 px) show the model 10% larger: every desktop preset sits 1/1.1 of its authored distance from its target. Phones and portrait screens keep their `mobile` presets unchanged. | `src/hero/config.js` (`DESKTOP_ZOOM`, `closer()`), `src/hero/controls.js` |
| Label fade distances scaled by the same 1.1 on desktop, so the same labels show at each preset as before the zoom. | `src/hero/popups.js` |
| A refused fullscreen request no longer throws an uncaught promise error. | `src/hero/ui.js` |
| Small phones: the menu button was pushed off the right edge at 375 px (only 8 px visible). Logos, "Enquire Now" and the button now fit at ≤420 px; below 360 px "Enquire Now" is hidden ("Contact Us" stays in the menu). | `src/styles/hero.css` |
| Poster images re-rendered (the desktop opening frame changed with the zoom). | `public/assets/images/hero-poster*.webp` |

### Results

Legend: ✅ pass · ❌ fail (open) · 🔧 failed, fixed in this run · ⚠️ not testable in this environment

#### Load
| | Check | Result |
|---|---|---|
| ✅ | Loader finishes, poster fades out | `loader is-done` |
| ✅ | No horizontal page scroll (1440, 768, 414, 375, 320 px) | all widths |
| ✅ | Canvas present and sized | 1440×900 |
| ✅ | Images load (gallery image is lazy, loads when opened) | |
| ✅ | Intro plays and lands on the aerial preset; "Skip intro" shown, skipping lands in ~0.65 s | |
| ✅ | Console: no errors from the page (after the fullscreen fix) | |

#### Desktop zoom (new)
| | Check | Result |
|---|---|---|
| ✅ | Aerial view 10% closer | 209.0 m (authored 229.9, ×1.100) |
| ✅ | Main Building preset 10% closer | 68.4 m (authored 75.2, ×1.100) |
| ✅ | Recreation preset 10% closer | 58.9 m (authored 64.8, ×1.100) |
| ✅ | Reset button returns to the zoomed aerial view | 209.0 m |
| ✅ | Phone (375×812) aerial view unchanged | 213.2 m (authored 213.2) |
| ✅ | Phone Main Building preset unchanged | 80.7 m (authored 80.7) |
| ✅ | Portrait tablet (768×1024) uses the unchanged mobile framing | 213.2 m |
| ✅ | Low and ultra tiers land on the same zoomed view | 209.0 m |
| 🔧 | Labels at the aerial view match the pre-zoom behaviour | Gate labels were brighter after the zoom; fixed by scaling the fade distances (now 0.71 / 0.38 opacity vs 0.65 / 0.38 before) |

#### Navigation
| | Check | Result |
|---|---|---|
| ✅ | Mobile menu closes on outside click and on Escape | |
| ✅ | Menu button hidden on desktop | |
| ❌ | "Contact Us" and "Enquire Now" link to `#contact`, but the page has no element with `id="contact"` | **open** — clicking does nothing |
| ❌ | "Goodhope Luxury Flates" has `href=""` (reloads this page); label reads "Flates" (likely "Flats") | **open** — needs the real URL and spelling |

#### View tabs and gallery
| | Check | Result |
|---|---|---|
| ✅ | Site Images tab shows the gallery; 3D rendering pauses while it is open | frame counter stopped |
| ✅ | Gallery has the site render plus 3 captured 3D views | `1 / 4` |
| ✅ | Next / previous arrows cycle and wrap; keyboard ← → work | |
| ✅ | Gallery image has alt text | |
| ✅ | 3D tab returns and rendering resumes | |

#### Map controls and presets
| | Check | Result |
|---|---|---|
| ✅ | Preset thumbnails get captured backgrounds | |
| ✅ | Each preset flies to its view and highlights its thumbnail; arrows step through presets | |
| ✅ | Zoom in ×0.7 / zoom out ×1.4, clamped to 35–480 m | 209→146→205 m |
| ✅ | Compass turns the view to north (click and Enter); needle follows the heading | 0.00° |
| ✅ | Labels button toggles labels off / on, reports `aria-pressed` | |
| 🔧 | Fullscreen: when the browser refuses (here: the app's browser pane), the page threw "Uncaught (in promise) TypeError: Permissions check failed" | fixed: no unhandled rejection now |
| ⚠️ | Fullscreen actually entering fullscreen | the in-app browser pane refuses fullscreen; check once in Chrome / Edge |

#### Hotspots and info cards
| | Check | Result |
|---|---|---|
| ✅ | 8 labels, one per hotspot | |
| ✅ | Clicking a label opens its card (title, text, tags), camera flies to it, label highlighted, preset highlight cleared | |
| ✅ | Close button and Escape close the card | |
| ✅ | All 8 hotspots have card copy | |
| ✅ | Scrolling over the model before clicking it shows "Click the model, then scroll to zoom" | |

#### Phones and tablet
| | Check | Result |
|---|---|---|
| 🔧 | Menu button fully on screen at 375 px | was at 368–397 px of 376; now 322–360 |
| ✅ | Same at 414 px (361–399 of 415) and 320 px (267–305 of 321, "Enquire Now" hidden) | |
| ✅ | Menu opens, shows The Venue, About Us, Location, Contact Us; tapping a link closes the menu | |
| ✅ | Hotspot card opens as a bottom sheet that fits the screen width | 12–364 of 376 px |
| ✅ | Overlays (tabs, thumbnails, map controls, copy, nav) do not overlap | |

#### Still-image mode (`?3d=off`, also what data-saver visitors get)
| | Check | Result |
|---|---|---|
| ✅ | Poster stays, with "Load 3D model" button | |
| ✅ | Portrait poster used on a portrait tablet | `hero-poster-mobile.webp` |
| ✅ | No three.js, app code or models downloaded | |
| ✅ | Site Images gallery works without 3D | `1 / 1` |
| ✅ | "Load 3D model" starts the scene | |

#### Keyboard and accessibility
| | Check | Result |
|---|---|---|
| ✅ | ← → move between the 3D / Site Images tabs | |
| ✅ | Visible labels focusable, hidden ones not | |
| ✅ | Canvas has `role="application"` and a usage label | |
| ✅ | Every button has an accessible name; every image has alt text; one `h1` | |
| ✅ | Document title and meta description present | |

#### Quality tiers (1440×900 emulated in the app's browser pane, `?debug` HUD)
| Tier | fps | draw calls | triangles |
|---|---|---|---|
| low | 141 | 165 | 0.76 M |
| high | 123 | 345 | 1.58 M |
| ultra | 105 | 326 | 1.70 M |

These numbers come from the development laptop (RTX 5050) and are only a smoke test, not a phone benchmark.

### Open items (carry forward)

1. **No contact section** — "Contact Us" / "Enquire Now" point at `#contact`, which does not exist on the page.
2. **Goodhope project link** — empty `href`, and the label spelling "Flates".
3. **Fullscreen** — confirm it enters fullscreen in a normal Chrome / Edge window (the in-app browser blocks it).
4. **Real devices** — phone checks above are emulated viewports; try the page on at least one real iPhone and Android phone (touch rotate / pinch zoom, tier choice, frame rate).

### How to re-run

1. `python serve.py`, open http://localhost:5173 (add `?debug` for the fps / draw-call HUD, `?tier=low|high|ultra` to force a tier, `?3d=off` for still-image mode).
2. Walk the tables above at desktop (≥1280 px wide), portrait tablet and phone (375 px) sizes.
3. After any change to the camera presets or the look, re-render the posters: open `?tier=ultra&poster` with serve.py running (or `python tools/build_assets.py`).
