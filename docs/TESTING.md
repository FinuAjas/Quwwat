# Site test log

Manual + scripted browser test of `index.html`, run against `python serve.py` (http://localhost:5173) in the
Claude desktop app's built-in browser (Chromium). Each run adds a section at the top; open items are carried
forward until they are fixed.

---

## Run 14 — 2027-01-02

**Reason:** with Run 13 online, Good Hope was still stopped on the owner's computer, and Chrome then refused 3D to both models for a while. On the owner's phone the 3D works. New wish: the 3D has to run on **any device, also on weak ones**.
**Scope:** **both 3D models** (Mountain Courtyard on `index.html` and `mountain-courtyard.html`, Good Hope on `good-hope-flats.html`) in every test below.
**Note:** again no real NVIDIA card, so the stop itself could not be brought about, and its cause is **not proven**. Weak devices were imitated: a processor that draws everything, a processor made six times slower, a graphics card made artificially slow, little memory,
old browser versions. Still not tested: a real RTX 50 card, a real cheap phone, an old iPhone.

### What the new screenshot shows

The small print of Run 13 said: "Good Hope, ultra, on screen, 8 s · Web page caused context loss and was blocked · NVIDIA GeForce RTX 5050 Laptop GPU, Chrome 159, 2561 × 1255".

1. The gentler shadows of Run 13 were not enough. The 8 seconds count from opening the page; the model had been on screen for three to five of them.
2. At that moment Good Hope prepared its rooms in the background: about 25 shader programs and dozens of pictures, while the model was being drawn. While a model loads, 60 to 80 programs are built without any trouble. So building **while drawing** is the most likely trigger.
3. Mountain Courtyard has only been refused on that computer, never stopped by itself: Chrome refuses 3D to the whole site for two minutes after such a fault.

### Repaired

| Fault or risk | Now | Files |
|---|---|---|
| Both, RTX 50 cards under Windows: began with `ultra` and were stopped | They begin with the **safe version**, as sharp as the better ones and with real trees. Everything is ready before the model appears, nothing is built while it is drawn; the rooms come when somebody opens them, and the model stands still for that moment | `src/hero/tier.js`, `prepare.js`, both `config.js`, both `app.js` |
| Both: the restart after a stop used the same graphics card again | First the safe version, then the **second graphics card** that most laptops have, then the lightest version, and only then pictures | `src/hero/tier.js`, `scene.js` |
| Both: "Your browser has paused 3D for a few minutes" did not say how long, nor what exactly helps | A countdown ("The model starts again by itself in 1:45") and the name of the button that ends the pause at once: the reload button of the browser | `src/hero/tier.js`, both `main.js` |
| Both, weaker phones and laptops: the speed control measured with the wrong number of pixels. The picture was blurrier than necessary, and some devices were shown photographs although they can draw the model | It measures correctly: at the lower levels 1.4 to 2 times as many points in each direction, at the same speed or a little faster | `src/hero/performance.js` |
| Both: devices with hardly any graphics power (the cheapest phones, old office laptops), and browsers without a graphics card, got pictures, or a model that stuttered | The new **lightest version**: blurrier while the view moves, sharp as soon as it rests, and nothing is drawn while nothing changes. It starts by itself, also without any graphics card | `src/hero/tier.js`, `performance.js`, both `config.js`, both `app.js` |
| Both: the short speed test of the site gave up at a value that many cheap phones exceed | The limit follows from measurements with the lightest version | `src/hero/tier.js` |
| Both: phones with little memory | 2 GB: the safe version. 1 GB: the lightest one | `src/hero/tier.js` |
| Both: older browsers that do not know import maps, `OffscreenCanvas` or `Array.at` (Chrome before 92, Firefox before 108, Safari before 16.4) got pictures | They get the model (tested down to Chromium 88 of January 2021) | `src/hero/modules.js` (new), `fresh.js`, `ground.js` |
| Good Hope: the table with the looks of the rooms lay inside the shader, one of the largest programs | It is a small picture now; no point differs by more than one step of brightness | `src/goodhope/rooms.js` |
| Both: one picture that failed ended the animation for good | It goes on with the next one | `src/hero/performance.js`, both `app.js` |
| Both: a browser that goes on without its graphics card after faults gave no sign of it | The lightest version, and a line over it that says what to do: close all windows of the browser and open it again | `src/hero/tier.js`, both `main.js`, `hero.css` |
| Both: the small print did not say what the graphics card was doing | Level, second, the last program or picture it was busy with, and how long ago the last picture was drawn | `src/hero/tier.js` |

The order, from the best version to none: `ultra`, `high`, `mid`, `low`, `safe`, `second card`, `lightest`, pictures. To look at the new ones: `?tier=low&lean=strong` (the safe one on a good card), `?tier=low&lean` (on other devices), `?tier=low&lean=second`, `?tier=low&lean=weak` at the end of the address.

### Checked

| | Checked, both models unless stated | Result |
|---|---|---|
| ✅ | The case of the owner: a card that calls itself RTX 5050, with and without the note that the version online has left in the browser | Both models begin with the safe version, sharp, with everything ready |
| ✅ | Programs built while the model is drawn, in tours through all views, floors and rooms of the safe version | None (before, Good Hope: about 25 in the seconds of the stop) |
| ✅ | Size of the largest shader program in Microsoft's compiler, in steps | Good Hope: stopped version 1,777, safe version 1,215; the version of 31 December, which ran on the owner's card, 1,508. Mountain Courtyard: 1,436 and 736; 31 December 735 |
| ✅ | Windows Chrome 160, the graphics process really ended, as after a crash of the driver | Back by itself after 7 (Good Hope) and 10 seconds (Mountain Courtyard); with both models in two tabs after 11 and 13 |
| ✅ | Good Hope there, the rooms in the safe version, where nothing of them is prepared any more | Open 6 seconds after the first press on "Inside", every further flat or room within 1 second |
| ✅ | The same crash twice in a row | Countdown, then back by itself; with the reload button of the browser at once (live after 3 and 5 seconds) |
| ✅ | What a page begins with, 25 cases for each model as real visits: first, second and third stop, one or two graphics cards, second tab, notes of earlier versions, other browser version or card, 3D refused, little memory, slow card, no card | As described above |
| ✅ | **No graphics card at all**, the processor draws everything (4 cores), real clicks | On screen after 5 (Good Hope) and 8 seconds; 3 to 4.5 pictures a second while dragging, sharp 1 to 2 seconds after it; every view, all rooms, on foot, labels work |
| ✅ | Graphics cards made artificially slow, phone size, 2 pixels per point | Where the version online gave up and showed photographs (15 ms + 110 ms per million pixels), the model now runs with 19 pictures a second; with a third of that power still 7 a second |
| ✅ | Speed control, version online and now, on three pretended weaker cards | Good Hope `low` 0.95 → 1.87 points per point of the page at 30 pictures a second; Mountain Courtyard `mid` 0.62 → 0.90 (41 → 45 a second), `low` 0.95 → 1.32 (53 a second) |
| ✅ | A processor six times slower | On screen after 10 seconds |
| ✅ | Memory on a phone with 360 × 800 points, estimate from the WebGL calls | Good Hope 164 MB on the graphics card (209 in the rooms), Mountain Courtyard 146 (158) |
| ✅ | The lightest version never shows an old picture: after every control compared with one drawn anew | Up to date everywhere; what still differs is less than a tenth of a point of movement |
| ✅ | The lightest version in Firefox and in the engine of Safari, really drawn | Runs, rests when nothing moves, no errors |
| ✅ | Chromium 88, 95 and 106, and a browser without import maps | Both models with rooms start in 3 to 5 seconds |
| ✅ | What the models ask of a graphics card at most | 70 of 224 values, 9 of 16 pictures, 10 of 16 inputs: within what every card with WebGL 2 has to offer |
| ✅ | Look of `ultra`, `mid` and `low`, version online and now, 18 places compared point by point | The same; only people who walk and labels that fade in differ |
| ✅ | Every control of both models (views, labels, mouse, keys, phone; rooms, floors, on foot) in the safe and in the lightest version, and the most important ones at `ultra` | All work, no errors |
| ✅ | In the two new versions: two presses in a row, also into the middle of a change; 45 seconds of random use on computer and phone; the graphics card taken away at any moment | No errors; the last press counts |
| ✅ | 100 flights begun at any millisecond, and a picture that fails on purpose | The model goes on |
| ✅ | The line over the model in nine sizes from 320 × 568 to 1920 × 1080, and all messages in eight | Nothing overlaps |
| ✅ | The site updated while somebody is on it, from the version that is online now, in Chromium, Firefox and the engine of Safari | Live again by itself |
| ✅ | The tests of Runs 12 and 13 again, about 300 jobs with the new ones: files missing, slow line, all window sizes, forms, menu, print, going back to a page | As before |
| ⏳ | The owner's computer, and a real cheap phone | To be looked at once this is online. If the model is stopped again, one screenshot with the small print is enough |

### Worth knowing

- **Not proven:** that building programs while drawing was what the driver of the RTX 5050 broke down over. If the model is stopped there again, it comes back by itself with the second graphics card or in the lightest version, and the small print names the last thing the card was busy with.
- The safe version has fewer points, simpler shadows and (Mountain Courtyard) two cars that drive instead of five. Once it has held on the owner's computer for some days, `?tier=ultra` shows whether the best one can come back there.
- Pictures instead of the model remain where a browser has no WebGL 2 at all: iPhones with iOS 14 or older, for instance, or a computer whose browser has neither a graphics card nor a replacement for it. With the data saver of a phone switched on, the button "Load 3D model" comes first.
- After several faults in a row Chrome refuses 3D for two minutes, and after more of them until all of its windows are closed. Driver news for RTX 50 cards: see Run 13.

---

## Run 13 — 2027-01-02

**Reason:** on the owner's computer both live models were still stopped after Run 12: Good Hope with "The live 3D model was stopped by the device", Mountain Courtyard, open in a second tab, with "Interactive 3D is not available in this browser".
**Scope:** **both 3D models** (Mountain Courtyard on `index.html` and `mountain-courtyard.html`, Good Hope on `good-hope-flats.html`) in every test below.
**Note:** for the first time also in the **Windows version of Chrome** (152, 158, 159, 160) with Direct3D 11 and Microsoft's shader compiler. It ran under Wine, and a processor did the work of the graphics card. The stop itself could not be
brought about there, so the cause on the owner's computer (very probably a laptop with an RTX 5050) is **not proven**. Most likely it is the program for soft shadows that came with releases 28 and 29 on 1 and 2 January, together with the
graphics driver: until then the live model ran on that computer, and the reports came after them. Still not tested: a real NVIDIA card.

### How the two screenshots came about

1. The graphics card is taken away from the model once. The automatic restart of Run 12 took the level `high`, which draws its shadows with the same program as `ultra`: it was stopped again.
2. After two such faults within two minutes Chrome refuses 3D to every page, so also to the other model in the second tab. That page did not know why and said that 3D is not available.

### Repaired

| Fault or risk | Now | Files |
|---|---|---|
| Both: the loops of the soft shadows had changing starts and steps and skipped turns, which graphics drivers can trip over | Plain loops that count one by one up to a fixed number. The picture is the same | `src/hero/lighting.js` |
| Both: all 70 to 80 shader programs were translated at the same time; every processor core was busy, and the page stood still for up to 3 seconds | At most half as many as there are processor cores (3 to 8), after a stop two. If one program cannot be built, the others go on; before, the model then did not start at all | `src/hero/prepare.js`, both `config.js` |
| Both: on very fast screens (120 pictures a second and more) the strongest cards drew every single one, also while nothing moved | At rest every second one, about half the work; while the view moves as before | `src/hero/performance.js` |
| Both: after a stop the model came back in nearly the same quality | It comes back in the **safest version**: simple shadows, fewer points, trees as photographs (Good Hope: only the nearest are real) | `src/hero/tier.js`, both `config.js` |
| Both: every tab had to find out for itself that the model gets stopped | The site remembers it for both models and all tabs, for two weeks, as long as graphics card and browser version stay the same. After a minute without trouble the next page starts one step better, but not above `low`. Where Chrome has just refused 3D, the safest version comes too | `src/hero/tier.js` |
| Both: "Interactive 3D is not available in this browser", also where the browser had only switched it off after several faults | "Your browser has switched off its 3D graphics. Close all of its windows and open it again to see the live model." | `src/hero/tier.js`, both `main.js` |
| Both: a screenshot of the message did not show what had happened | Small print below it: model, level, second of each stop, graphics card, browser | the same, `hero.css`, `flats.css` |

To look at the safest version: `?tier=low&lean` at the end of the address.

### Checked

| | Checked, both models unless stated | Result |
|---|---|---|
| ✅ | Windows Chrome 160: the graphics process really ended once, as after a crash of the driver | Back by itself in the safest version after 7 (Good Hope) and 9 to 10 seconds |
| ✅ | The same with both models open in two tabs, the case of the owner | Both back by themselves after 10 to 12 seconds |
| ✅ | The same twice in a row | Message, button and small print; then Chrome refuses 3D for two minutes, the page says so, and the model comes back by itself |
| ✅ | Windows Chrome 160: first visit at `ultra`, old and new version in turns, a fresh browser each time, two rounds | Good Hope 5.3 and 5.2 seconds (before 5.3 and 5.5), standstill of the page 0.2 (before 0.5). Mountain Courtyard 8.5 and 8.1 (before 8.8 and 8.7), standstill 0.3 (before 3.0) |
| ✅ | The shader programs in Microsoft's compiler | No errors; the largest ones are as big as before (within 1 %) |
| ✅ | Shadows, four places of each model at `ultra` and three at `mid`, old and new version compared point by point | Equal: ten of fourteen pictures to the last point; in the others at most 0.2 % of the points differ, as much as between two runs of the old version |
| ✅ | What the site remembers, 14 cases as real visits: first and second stop, second tab, both tabs at once, a minute without trouble, after ten minutes, an hour, two weeks, another browser version, another card, 3D refused, card switched off, page closed by a phone | As described above |
| ✅ | Graphics card taken away in 57 tests while loading, in every kind of view, hidden, after waking up, while typing | First time back by itself, second time message and button; typed text is kept |
| ✅ | All messages in eight sizes from 320 × 568 to 1920 × 1080 | Nothing overlaps |
| ✅ | Every control of both models (views, labels, mouse, keys, phone; all rooms, floors, on foot), in the safest version and at `ultra` | All work, no errors |
| ✅ | The safest version on a computer, three views of each model beside the level `low` | Close to it; trees right in front of the camera are softer |
| ✅ | The tests of Run 12 again, 156 in all: files missing, slow line, update of the site from the version that is online now, Firefox, the engine of Safari, going back to a page, all window sizes, forms, print | As in Run 12 |
| ⏳ | The owner's computer | To be looked at once this is online. If the model is stopped there again, a screenshot with the small print shows where to go on |

### Worth knowing

- After several faults in a row Chrome keeps 3D switched off until **all** of its windows are closed and it is opened again. No page can change that.
- For RTX 50 cards NVIDIA has published repaired drivers after freezes and black screens in browsers (hotfix 621.12, newer: 621.47 of 1 December 2026). Updating the driver is worth a try on such a computer.

## Run 12 — 2027-01-02

**Reason:** after Run 11 the whole project was to be checked again for faults like "The live 3D model was stopped by the device", or any other.
**Scope:** all five pages; **both 3D models** (Mountain Courtyard on `index.html` and `mountain-courtyard.html`, Good Hope on `good-hope-flats.html`) in every test below.
**Note:** scripted, in Chromium, in Firefox 162 and in WebKitGTK (the engine of Safari), all **without a graphics card**. Not tested: a real graphics card, a real iPhone or
Android phone, Safari itself. Why the browser took the graphics card away in the case of Run 11 is still not known; the faults marked with * could make it more likely, but that is not proven.

### Found and repaired: the live model stops, or does not come back

| Fault | Now | Files |
|---|---|---|
| Both: the graphics card was taken away while the model was still loading: an empty picture, or "Preparing…" for ever beside "Show it again" | The pictures, the message and the button stay | both `main.js`, both `app.js` |
| Both *: pages one had left kept their model on the graphics card; with both models visited, 1,175 MB | Given back when the page is left (404 MB); going back starts the model again in 4 seconds | `src/hero/tier.js`, both `app.js` |
| Both *: while the window was being resized, 5,100 MB (Good Hope) and 2,900 MB (Mountain Courtyard) of graphics memory were asked for in 40 steps; most pictures in between were empty | 460 and 210 MB, no empty pictures; sharp again after moving the window to a finer screen | `src/hero/scene.js`, `performance.js`, both `app.js` |
| Both *: the quality chosen for one graphics card was kept when the browser ran on another one, or on none | Chosen again | `src/hero/tier.js` |
| Good Hope *: entering a room gave the graphics card one very long job | Cut into parts, the longest about a third | `src/goodhope/reflections.js`, `app.js` |
| Both: after two crashes of the graphics process Chrome blocks 3D for two minutes; "Show it again" then did nothing | The page says so, and the model comes back by itself when Chrome allows it | `src/hero/tier.js`, both `main.js` |
| Good Hope: taken away while one changed places, the tour went on behind the picture: the bar said "Inside", a panel without function lay over the picture | The tour ends with the model | `src/goodhope/app.js`, `tour.js` |
| Good Hope: with pictures in place of the model the arrow keys still went to the model, the page could not be scrolled with them | They scroll the page | `src/goodhope/ui.js` |
| Both: within ten minutes after an update of the site a browser could still have some of the old scripts, which did not fit the new ones: "Loading 3D model…" for ever, without a button | The page fetches the current files and starts again by itself; the same when a flat is opened on a page that was open during the update | `src/hero/fresh.js` (new), all pages, both `main.js`, `src/goodhope/tour.js` |
| Both: browsers too old for the scripts also went on loading for ever, or offered a "Try again" that never helped | The page with its picture, or "Interactive 3D is not available in this browser" | `src/hero/fresh.js`, `tier.js`, both `main.js`, all pages |
| Both: a line that fell silent left "Loading 3D model…" for ever; so did a start script that did not arrive | "Try again" after 45 seconds, or at once | both `main.js`, `src/hero/tier.js`, all pages |
| Good Hope in Safari: if the rooms could not be fetched once, "try again" failed until the page was loaded again | Works | `src/goodhope/downloads.js` |

### Found and repaired: use

| Fault | Now | Files |
|---|---|---|
| Both: the title and the header lay invisibly over the model and its labels; a press where labels touch went to the wrong one | What one sees is what one presses | `hero.css`, `pages.css`, `src/hero/labels.js`, `src/goodhope/ui.js` |
| Both: drags, two fingers and the mouse wheel did nothing, or zoomed the whole page, when they began on a label | Work everywhere | `src/hero/scene.js` |
| Good Hope: two quick presses (a small picture right after "Inside", a label or "Walk around" twice) led to the wrong place, an error, or buttons that did not fit the place | The last press counts | `src/goodhope/main.js`, `tour.js` |
| Mountain Courtyard: zooming or the compass during a flight stopped it half-way, but the small picture stayed marked; a label pressed during a flight could leave the view half-way | The mark goes; the label always leads to its place | `src/hero/controls.js`, `ui.js`, `hotspots.js` |
| Good Hope: until the first change of place the view could be pushed far off the plot; the sit-out of flat B could not be reached on foot | Limits from the start; reachable | `src/goodhope/tour.js`, `tools/goodhope3d/walkmap.py`, `public/goodhope3d/rooms-walk.png` |
| Good Hope on phones: no way to see that the page goes on below the model | The same arrow as on Mountain Courtyard | `flats.css`, `src/goodhope/dock.js` |
| Good Hope on phones: the sentence under the name touched the bar (2 pixels); labels were hidden although there was room for them, "Go inside" on the front view of small phones for instance | 12 pixels; in 372 places looked at, nine labels more and none less | `flats.css`, `src/goodhope/ui.js` |
| Both on phones held sideways with the browser's bars on the screen, and on very small ones: parts over each other, WhatsApp cut off, the last links of the menu out of reach | Nothing overlaps, the menu scrolls | `hero.css`, `flats.css`, `pages.css` |
| Forms: the first press on "Send" was lost when the field before it had a mistake; on phones the answer could be below the edge of the screen | Never lost, always visible | `src/pages/site.js`, `pages.css` |
| Jumps inside the site ended with the first line under the header | Below it | `pages.css` |
| The page script never arrives: the text below the model stayed invisible | It shows after 8 seconds | `pages.css`, `src/pages/site.js` |
| Good Hope: the menu was hard to read over bright clouds (contrast 2.7 to 3.8) | 3.8 to 6.1 | `pages.css` |
| All pages, printed or saved as PDF: empty sheets, only what one had already scrolled to, and no picture | A picture in place of the model, all text, plans and maps | `pages.css` |
| High contrast mode: the WhatsApp button was a white square | Green with its sign | `pages.css` |

### Checked

| | Checked, both models unless stated | Result |
|---|---|---|
| ✅ | Graphics card taken away in 71 tests: at six moments of loading, outside, on foot, on an opened floor, in a room, during a change of place or a flight, while typing, in a hidden tab, after waking up; for the first and for the second time | First time: the model starts again by itself. Second time within ten minutes: pictures, message and a button that works. Typed text is kept |
| ✅ | The same in Firefox and in the engine of Safari, also going back to a page with a model | The same |
| ✅ | The browser's graphics process really ended, twice | First time back by itself; second time the message, and back by itself after 116 (Good Hope) and 119 seconds |
| ✅ | Each file of the models missing once (61 and 70 files), start scripts missing, downloads that hang or break off, slow line, data saver, WebGL switched off, JavaScript switched off | The model runs without the part, or pictures with a message that is true |
| ✅ | The site updated while somebody is on it: from either model to the other, loading the page again, a flat on an open page; a site that changes all the time; scripts a browser cannot read. In Chromium, Firefox and the engine of Safari, each with its cache | Live again by itself after 4 to 15 seconds; never more than five new starts in ten minutes; text typed into the form is not lost |
| ✅ | Graphics memory (estimate from the WebGL calls, 2 pixels per point) | Long tours: the same after the first round and after the fourth; while resizing see above |
| ✅ | Good Hope, every control as a visitor uses it: 6 views, 5 floors, all rooms of 4 flats and the lobby, on foot, phone | 730 checks |
| ✅ | Mountain Courtyard, the same: 9 views, labels, mouse, keys, phone, on both pages | 272 checks |
| ✅ | Two presses in a row, every pair of controls, also into the middle of a change | 434 pairs on Good Hope, 489 on Mountain Courtyard |
| ✅ | Random use: 33 runs, more than 10,000 actions, computer and phone, all qualities | No error, no growth |
| ✅ | 1,550 points on labels pressed | 0 led somewhere else |
| ✅ | All five pages at phone, tablet and computer sizes in all three browsers, with the site's own typefaces (earlier runs had used replacements) | Nothing cut off, covered or wider than the screen; no errors |
| ✅ | Menu (155 checks), forms (104, and 96 presses on "Send"), jumps (30), arrow to the page below (96), 57 links inside the site | All right |
| ✅ | Sharing and contact details on all five pages: preview pictures, titles, descriptions, telephone, mail, WhatsApp | The same everywhere, every picture exists |
| ✅ | Accessibility (axe-core) | Only contrast of the menu over the picture, which the tool cannot judge; measured beside the letters 3.8 or more |
| ✅ | Printed in Chromium and Firefox, from every place in the models | Complete |
| ✅ | Look of both models: 24 places photographed in the published version and now, 17 as on a computer, 7 as on a phone | The models are the same. Changed on purpose: clearer menu letters; on phones Good Hope's arrow and a little more space |

**Open, not changed:** `about.html` still says "Placeholder copy — to be replaced with approved text before launch"; "Full address to be confirmed" stands on `index.html`,
`mountain-courtyard.html` and `contact.html`; the enquiry forms open the visitor's mail program or WhatsApp, there is no server that keeps them. The Google map on the pages could not be loaded in the test
environment, only the frame around it was checked. New faults were looked for until a complete round of the final code (158 jobs) brought none.

---

## Run 11 — 2027-01-02

**Reason:** on a computer, Good Hope showed "The live 3D model was stopped by the device" and stayed on pictures until the button was clicked.
**Cause:** the browser took the graphics card away from the page. Why it did so is not known; it did not happen in the test browser.
**Note:** scripted in headless Chromium **without a graphics card**; the loss was brought about with `WEBGL_lose_context`.

| | Checked | Result |
|---|---|---|
| ✅ | Graphics memory asked for by Good Hope (estimate from the WebGL calls, 2000 x 975 page, 2 pixels per point) | mid 0.44 GB, with the opened floor 0.60 GB; ultra 0.98 and 1.14 GB |
| ✅ | Graphics card taken away once, both projects | the model starts again by itself, in a simpler version |
| ✅ | A second time within ten minutes, both projects | pictures with the button, no endless loading; the button brings the model back |
| ✅ | While the visitor reads further down (Good Hope) | the page is left alone until the model is in view again |
| ✅ | With something typed into the enquiry form (Good Hope) | not loaded again by itself: the button appears, the text stays |
| ✅ | The browser refuses WebGL after the loss (Good Hope) | pictures with the button, not "not available in this browser" |

---

## Run 10 — 2027-01-01

**Build:** pull request 29 (branch `claude/lucid-bardeen-bmotya`) merged with `main` after pull request 28 (Run 9). Both had rebuilt the drawing of
the two 3D models in different ways, so only one could stay.
**Kept from `main`:** how the models are drawn (shadows, speed control, sharpness, trees, lawns, cars, people, sky) and the model of Mountain Courtyard.
**Kept from pull request 29:** the building, staircase and opened floors of Good Hope, the labels of Mountain Courtyard, and the repairs of the pages.
**Left out:** its own versions of shadows, leaves, lawn, speed control and cars, and its repairs of the files of Mountain Courtyard.
**Note:** scripted in headless Chromium **without a graphics card**. The long test series of both branches were made before the merge and were not repeated;
below is only what was checked afterwards.

### Kept from `claude/lucid-bardeen-bmotya`: the 3D models

| Fault | Now | Files |
|---|---|---|
| Good Hope: thin dotted lines where two pieces of wall meet, daylight on the inner window frames | Gone | `tools/goodhope3d/charts.py`, `shell_pack.py`, `public/goodhope3d/shell.*` |
| Good Hope, opened floor: stepped edges, small white triangles and gaps in the cut walls, dashed lines on louvres and pillars seen from behind, surfaces that flickered through each other | One closed cover over all cut walls, smooth edges | `tools/goodhope3d/cover.py` (new), `src/goodhope/rooms.js`, `src/goodhope/shell.js`, `src/hero/prepare.js` |
| Good Hope, opened floor seen from behind: balconies, back stairs and the shafts between the bathrooms nearly black, although the storeys above them are gone | Daylight falls in from above. On the balconies, its brightness is now 10 to 15 % off an exact calculation instead of 40 to 65 % | `src/goodhope/shell.js`, `tools/goodhope3d/opened_light.py` (new) |
| Good Hope, living rooms: the fringes of the rugs were hard, dark spikes | Threads | `tools/goodhope3d/fringe.py` (new), `public/goodhope3d/rooms.*` |
| Once in more than 100 starts of the test browser, a room came up with the sun shining through its walls and with black lamps: the browser had lost what it had just drawn aside. The cause was not found; it may lie in the test browser. | Noticed and drawn again | `src/hero/prepare.js`, `src/goodhope/app.js`, `src/goodhope/reflections.js` |
| Mirrors and glass did not show the trees; foam and mirrored clouds in the pool had hard outlines; cloud edges were square; on fast screens cars and people moved at half speed | Repaired | `src/goodhope/mirrors.js`, `reflections.js`, `src/hero/water.js`, `lighting.js`, both `app.js` |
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

### Kept from `claude/lucid-bardeen-bmotya`: the pages

| Fault | Now | Files |
|---|---|---|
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
| ✅ | Good Hope at high, mid and low: front, back, from above, gate, on foot, living room, lobby, an opened floor | all start and draw, no errors from page or shaders; high and low looked at |
| ✅ | Good Hope, moving: outside, opened floor, living room, on foot, outside again | arrives everywhere, no errors |
| ✅ | Mountain Courtyard at high, mid and low | starts and draws, no errors |
| ✅ | Mountain Courtyard, all 8 labels | each leads to its own view, and the right small picture is marked |
| ✅ | All five pages without 3D at 390×844, 844×390 and 1280×800 | no errors, nothing sticks out, no broken picture, every link within a page has its target |
| ✅ | `python tools/build_assets.py --report` | desktop 8.5 MB of 11, phone 7.0 MB of 7: **hardly any room left on phones** |
| ✅ | Good Hope's still pictures and its preview for shared links | taken again, they show the merged building |

### Open items (carry forward)

1. **Real devices, Safari and Firefox** — speed and sharpness of the merged version have to be looked at there; `?debug` shows the numbers.
2. The open items of Run 9.

---

## Run 9 — 2027-01-01

**Build:** branch `claude/quirky-faraday-ml6415`, after pull request 27: a complete test of all five pages and both 3D models, and everything fixed that was
found. Most of it concerns the quality of the picture in the 3D models.
**Pages:** `index.html`, `mountain-courtyard.html`, `good-hope-flats.html`, `about.html`, `contact.html`, each with and without 3D.
**Viewports:** 13 sizes from 320×568 to 2560×1440, phones with three pixels per point, upright and sideways. **Tiers:** ultra, high, mid, low, and low for phones with little memory.
**Note:** as in Runs 7 and 8, scripted in headless Chromium **without a graphics card**: no frame rates. The views of both models were also drawn with a second graphics driver
(Mesa's OpenGL), because each driver forgives other mistakes.

### Fixes in both 3D models

| Fix | Files |
|---|---|
| On phones the picture was drawn with too few pixels and with jagged edges, and power saving was mistaken for a slow device, which made it blurred for good. The speed control now counts whether pictures come in step with the screen, recognises power saving, and gives sharpness back as soon as it can. | `src/hero/performance.js`, `src/hero/post.js`, `src/hero/tier.js` |
| Shadows had grain in them or hard steps. They are now drawn in two layers, near things and distant leaves, soft and without grain. | `src/hero/lighting.js`, `src/goodhope/light.js` |
| Patterns on ground and walls broke up into blocks of 2×2 pixels close up. | `src/hero/ground.js`, `src/goodhope/shell.js` |
| Lawns were a flat picture from eye level. Real blades of grass stand near the camera now, on phones too. | `src/hero/lawn.js`, `src/goodhope/lawn.js` |
| Leaves of hedges and shrubs were squares close up. | `src/hero/garden.js`, `src/goodhope/plants.js` |
| People: headscarves looked like hoods with holes, some had the colour of skin; gold borders and hairlines were blurred; shoes stood in the ground; cloth was crumpled or torn at sleeves and hems. | `tools/mockups/lib/drape.py`, `tools/mockups/lib/tidy.py`, `tools/live3d/people_prep.py`, `tools/goodhope3d/people.py` |
| A phone that ran out of memory while loading tried the same again and failed again. It now gets a lighter model the next time, and pictures with a button if that fails, too. The same when the rooms of Good Hope are too much for it. | `src/hero/tier.js`, `src/hero/main.js`, `src/goodhope/main.js`, `src/goodhope/app.js` |
| When the device took its graphics memory back, the picture stayed black. Now a message with a button appears. | `src/hero/app.js`, `src/goodhope/app.js` |
| Trunks stood on the ground like posts, and hovered on slopes. They end in root feet that reach into it. | `tools/live3d/pack_near.py` |
| The blue of the sky showed pink and violet tiles on phones, and small scraps of cloud looked like bits of paper. | `tools/mockups/lib/skycode.py`, `tools/mockups/lib/cloudsky.py`, `src/hero/lighting.js` |
| Cars looked like toys from close by: sunlight leaked through the bodywork onto the tyres, long stray triangles ran through every car, lower edges were ragged, lamps and windows flat, hubs and posts beside the windscreen missing, black tyres grey, white and red paint burnt out. They are rebuilt, and a finer set of them is loaded when somebody comes near. | `tools/mockups/lib/cars.py`, `tools/live3d/cars_live.py`, `cars_lod.mjs`, `cars_split.py`, `cars_ao.py`, `src/hero/cars.js` |
| The soft edge of a shadow on a wall showed a fine grid of 2×2 pixels. | `src/hero/lighting.js` |
| Black marks on some clothes, and toes that came through long hems. | `tools/mockups/lib/tidy.py`, `tools/live3d/people_prep.py`, `tools/goodhope3d/people.py` |
| From further away than 45 m on phones and 70 m on computers, cars were a heap of black and white shards, in every view of the whole site. Their simple shapes are made from a plain body of their own now (at most 1.7 cm off), lamps and windows are as bright as on the detailed cars, and `cars.glb` got smaller. | `tools/mockups/lib/cars.py`, `tools/live3d/cars_live.py`, `cars_split.py`, `cars_lod.mjs`, `src/hero/cars.js` |
| The side mirrors of all three cars hung in the air, 9 to 11 cm beside the door. They stand on a foot now. The sun shone into the wheel arches of cars that drive. | `tools/live3d/cars_live.py`, `src/hero/cars.js` |

### Fixes in Mountain Courtyard's model

| Fix | Files |
|---|---|
| Trees in the near distance were flat photographs, on phones all of them. Real branches and leaves now reach much further, as bright as the photographs they replace. | `src/hero/forest.js`, `src/hero/trees.js`, `tools/live3d/match.py` |
| Rocks were full of odd bright facets. | `tools/live3d/rocks_smooth.py` |
| The ground looked like camouflage from above, with a seam around the plot. Roadsides were hard plates. | `src/hero/ground.js` |
| Earth lay on 22 m² of lanes and 17 m² of kerbs, up to 3 m deep beside West Pergola Gate. It is cut back, and low stone walls hold the banks. | `tools/live3d/road_banks.py` |
| Kerbs stopped short at junctions; roads that meet left a step. | `tools/live3d/kerb_ends.py`, `tools/live3d/road_ramps.mjs` |
| Walls lost their shade in still pictures, such as the small pictures of the views. | `src/hero/prepare.js` |
| Names of places flew around before the first picture was there; some were cut off at the edge of the screen. | `src/hero/labels.js` |
| Painted lines hovered over the asphalt and threw shadows of their own; most of their paint was worn off. | `tools/live3d/repairs.mjs`, `src/hero/ground.js` |
| One could see under the veranda of the convention centre, sills lay black inside a roof, the barrier at Nellamkandi Gate had no post, a bush stood black inside a wall, and strips of earth cut through the walls. | `tools/live3d/repairs.mjs` |
| Hairline gaps between sheets of asphalt and in the land, with a dark thread in the light beside them. 53 m of gaps and 59 open joints are closed. | `tools/live3d/repairs.mjs`, `tools/live3d/pack_light.py` |
| Strips of earth beside the roads ended in sharp flakes. They fade into the grass. | `src/hero/ground.js` |
| Stone and boundary walls had dark blotches like camouflage; roofs looked flat in the shade; timber, iron and steel were patchy. | `src/hero/surfaces.js` |
| Parked cars stood so close that the mirrors of six pairs went through each other, in one pair the bodies, too. One car has another bay now, seven are turned round, some give way by up to 9 cm; the light on the ground there is worked out again. | `tools/live3d/cars_row.py` |
| The shade of trees fell on walls and lawns in coarse steps, and not at all on rocks. | `src/hero/lighting.js`, `src/hero/trees.js` |
| Shadows on the ground had pink, green and violet blotches from the compression of the picture. Its colours are stored relative to the sun's and three times stronger now: errors in the shade went from 4.1 % to 1.9 % on phones and from 3.1 % to 1.4 % on computers, at the same file size. | `tools/live3d/light_code.py`, `src/hero/ground.js` |
| The flower arch of the wedding threw no shadow, and around the pool deck lay a black rim of an older version. Every spot whose things have moved since is worked out again; a new check finds such places. | `tools/live3d/ground_spots.py`, `tools/live3d/light_check.py` |
| A potted palm grew through the edge of the roof by the pool, and the palm pots there were funnels without earth. | `tools/live3d/add_pots.py` |
| Beside the garden of the long pergola, the lawn came through the strip of earth in sharp corners (14 m of hard edges, now 4 m), and grass grew on bare earth. `site.glb` got 17 KB smaller. | `tools/live3d/repairs.mjs`, `tools/live3d/export_site.mjs`, `tools/live3d/pack_kind.py` |
| On phones, hedges and flowering shrubs further away than 22 m had few, oversized leaves with holes between them, and changed their shape visibly on the way closer; the wedding stage and the playground did so at 40 m. Shrubs are fuller at every distance, and both places show all their details from 75 m, as on computers. | `src/hero/garden.js`, `src/hero/details.js` |
| The shadow of a car on the move was cut out of two boxes, with sharp corners. It has the rounded outline of the real car and a soft edge, like the shadows of the parked cars. | `src/hero/ground.js`, `tools/live3d/car_shade.py` |
| From further away, only every second or third flower of the garlands at the wedding stage was drawn: they looked thin, and filled up while one came closer. They are full at every distance, and phones show real petals, too. | `src/hero/people.js`, `src/hero/blossoms.js`, `src/hero/details.js` |
| Somebody standing right at the camera was dissolved into a pattern of dots. They fade softly. | `src/hero/people.js` |

### Fixes in Good Hope's model

| Fix | Files |
|---|---|
| The flame tree beside the path had a trunk with four sides and flat leaves. It has round wood, feathery leaves and flowers with five petals. | `tools/goodhope3d/wood.py`, `src/goodhope/plants.js` |
| On phones the garden had simple trees only. | `src/goodhope/plants.js` |
| Four tall palms stood on the paved drive, one of them in the side of the parked white car. They stand on the lawn beside it. | `tools/mockups/good-hope/house.py`, `public/goodhope3d/plants.*`, `walk.png`, `ground-near.webp` |
| People sank into the footpath. The height of the ground is now measured from what is drawn. | `tools/goodhope3d/walkmap.py`, `src/goodhope/people.js` |
| People were the same few dolls seen from close by; their detailed bodies now come on phones as well, once somebody is near. | `tools/goodhope3d/people.py`, `src/goodhope/people.js` |
| Whoever had been in a room and went back outside saw the building paler and flatter than before, until the page was loaded again. The place and its light now change together behind the fade. Two quick presses could mix two places; only the last one counts. | `src/goodhope/tour.js` |

### Fixes in the pages

| Fix | Files |
|---|---|
| On the home page and the page of Mountain Courtyard the menu was gone as soon as one scrolled. It stays, as on the other three pages. | `index.html`, `mountain-courtyard.html` |
| The logo of Mountain Courtyard was a small picture, blurred on sharp screens. It is the vector drawing from the project's own logo files now. | `public/assets/logos/mountain_courtyard_logo_white.svg` |
| First pictures and photos were too small for the screens of today's phones, those of Good Hope by half. All are taken anew from the repaired models. | `public/assets/images/` |
| An iPhone zoomed in at every field of the enquiry form; the field a check jumps to could end up under the menu. | `src/styles/pages.css` |
| Links in the footer, the address lines and the button "Enquire Now" were too small for a finger on phones. | `src/styles/pages.css`, `src/styles/hero.css` |
| Small golden titles, "optional", notes and example texts in fields were too pale to read well (contrast below 4.5 : 1). | `src/styles/pages.css` |
| The text about Mountain Courtyard still promised something to read behind every label. The cards are gone since Run 8. | `mountain-courtyard.html` |
| No "Skip to content" for keyboard users on the two pages that begin with the model of Mountain Courtyard. | `index.html`, `mountain-courtyard.html` |
| The plan of Good Hope's plot was a small picture, too. It is drawn sharply on every screen. | `public/assets/images/good-hope/plot.svg`, `good-hope-flats.html` |
| On a phone held sideways the model of Mountain Courtyard was 560 points high, more than the screen: the small pictures, the logo and a part of "Skip intro" lay below the edge, and iPhones showed the camera positions for upright phones. It is as high as the screen now, with everything within reach, and the camera keeps so much distance that a chosen place fits in between, with its label. | `src/styles/hero.css`, `src/hero/config.js`, `src/hero/hotspots.js`, `src/hero/labels.js`, `index.html`, `mountain-courtyard.html` |
| On phones the same model fills the screen, and a finger on it turns the view, so there was hardly a way to the page below. An arrow at the bottom leads there. | `index.html`, `mountain-courtyard.html`, `src/styles/hero.css`, `src/styles/pages.css`, `src/hero/labels.js` |

### Results

| | Check | Result |
|---|---|---|
| ✅ | All functions of the five pages: links, menus with mouse, finger and keyboard, forms with right and wrong entries, answers, photos, map buttons, plans | 197 of 197 |
| ✅ | Layout of the five pages in 13 sizes: nothing off screen, cut off, covered or too small for a finger; contrast; picture sizes | nothing open but first pictures that are a little soft on very large sharp screens |
| ✅ | Whole visits with both models: start, every place, close views, tour, "reduce motion" | 7 of 7 (ultra, high, low) without errors |
| ✅ | All 8 places of Mountain Courtyard: the camera ends where the place can be seen, starting from three views; no label covers another one or a button; the chosen place always shows its own, and its light goes out by itself | 24 of 24 and 8 of 8 each: desktop, phone upright and sideways |
| ✅ | Labels whole inside the screen in about 30 views each: upright, sideways, beside the notch | 699 labels, none cut off |
| ✅ | Good Hope: every way between outside, on foot, opened floors, rooms and lobby, and back: same light and camera as on a fresh page | 49 of 49 (before: 27) |
| ✅ | Mountain Courtyard: four views before and after a tour through six places | the same picture, phone and desktop |
| ✅ | Turning the phone while the models run | picture, size and lens right at once |
| ✅ | The new arrow: tap and swipe, five sizes, both pages, with and without 3D | 15 of 15 |
| ✅ | A crash while loading or later, graphics memory taken away, second crash | lighter model, then pictures with a button; both projects |
| ✅ | Closest distance with the + button | 6.0 m in all four tiers |
| ✅ | Moving cars, one full lap: wheels on the road, nobody and nothing in the way | |
| ✅ | Second graphics driver (Mesa): both models outside, close up and in rooms | no errors, same pictures |
| ✅ | `tools/validate-model.html`: 27 passed | 1 warning: 43 materials, budget 40 |
| ✅ | Gzipped copies: same bytes as the originals in every situation | 6 situations |
| ✅ | `python tools/build_assets.py --report` | desktop 8.5 MB of 11, phone 7.0 MB of 7; later, for close views: desktop 9.1 MB, phone 1.7 MB |

#### Quality tiers

| Tier | draw calls | triangles | right up close (6 m) |
|---|---|---|---|
| low (phone 390×844) | 97–276 | 0.96–2.39 M | 157–268, 2.18–2.69 M |
| mid (1440×900) | 119–250 | 1.16–1.67 M | 198–282, 2.03–2.70 M |
| high (1440×900) | 131–285 | 1.24–1.98 M | 225–295, 2.58–3.86 M |
| ultra (1440×900) | 131–287 | 1.27–2.73 M | 225–295, 2.65–4.28 M |

Counted like the table of Run 7. There are more triangles than in Run 8, because trees, shrubs and cars show their real shape further away; the speed control
takes pixels away first where a device cannot keep up.

### Open items (carry forward)

As in Run 7. Frame rates on real phones and computers can only be measured there.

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
