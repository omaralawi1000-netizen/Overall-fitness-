# Places stills, 6 Dec 2026 (no app on top, for the five home concepts)

Clean frames of Omar's Places wallpaper with nothing on top, for mock-ups of how the home could sit on the photo. Rendered
from his own Places page (`home-wallpaper/home/places/aven_home_places.html` on his PC) in headless Chromium on the GPU,
frozen through the page's own test hook (`window.__set`: place, hour, clear weather, test time 40) with the page's own
labels hidden. Each is 1080 × 2340, the shape of his phone's screen. The page uses today's season (winter), so the hours
below are winter light: the sun is 15° up at 13:00, 4° up at 15:48, on the horizon at 16:21 and far below at 22:30.

Not his phone: these are the page's own drawing at one moment; on the phone the picture also drifts, breathes and moves
(mist, water, stars, motes). The clouds and stars are the page's live sky, not the photo's.

| File | Place, time | Why it's here |
|---|---|---|
| `01-barley-field-day.jpg` | Barley field, 13:00 | Light ground by day: pale gold field, bright sky with cumulus. |
| `02-barley-field-sunset.jpg` | Barley field, 15:48 | Low sun: warm, the field turns copper. |
| `03-barley-field-night.jpg` | Barley field, 22:30 | Night: the Milky Way over a grey-silver field. |
| `04-alpine-lake-day.jpg` | Alpine lake, 13:00 | The lake mirrors the peaks and clouds; a dark forest band across the middle. |
| `05-alpine-lake-dusk.jpg` | Alpine lake, 16:21 | Dusk: blue sky, pink clouds and peaks. |
| `06-alpine-lake-night.jpg` | Alpine lake, 22:30 | Night: deep blue, stars, the peaks lit by the sky. |
| `07-salt-flat-day.jpg` | Salt flat, 13:00 | The lightest ground of all 13: sky and its mirror fill almost the whole screen. |
| `08-beech-forest-day.jpg` | Beech forest, 13:00 | Dark ground by day: dark trunks, misty light, dark red leaf floor. |
| `09-desert-dunes-sunset.jpg` | Desert dunes, 15:48 | Warm sunset: one big dune, half in shadow. |
| `10-city-bay-night.jpg` | City bay, 22:30 | Night with city lights mirrored in the bay; the darkest frame. |

## Depth layers (`depth-layers/`)

The places have no separate sky, far ground and foreground pictures. Each place has one depth map (white near, black
far) and one mask (red = sky, green = water) that the page uses. For the barley field and the Alpine lake these are
re-cut here to line up pixel for pixel with the stills above (the page shows each photo 2.5 % zoomed, centred on the
horizon; checked by tinting the sky matte over the stills: its edge follows the hills, the peaks and the tree tops). The
same mattes fit every still of that place.

| File | What it is |
|---|---|
| `barley-field-sky-matte.png` | White where the sky is (the page's wind turbines stand in the sky, so they count as sky). |
| `barley-field-depth.png` | Depth: black sky, the far hills and the field's far edge one flat dark grey, the barley getting whiter toward the bottom. |
| `alpine-lake-sky-matte.png` | White where the sky is; the peaks and the forest are not sky. |
| `alpine-lake-water-matte.png` | White where the lake is. |
| `alpine-lake-depth.png` | Depth: black sky, the peaks and the forest one flat dark grey, the lake getting whiter toward the bottom. |
| `01-barley-field-day-land-cutout.webp` | Still 01 with the sky cut away (transparent): everything in front of the sky. |
| `03-barley-field-night-land-cutout.webp` | The same for still 03. |
| `04-alpine-lake-day-land-cutout.webp` | Still 04 with the sky cut away: peaks, forest and lake. |
| `06-alpine-lake-night-land-cutout.webp` | The same for still 06. |

To put the day's number behind the land: the still, then the number, then the matching land cut-out on top. Tried on
01 and 06: the number stands behind the hill line and behind the peaks, with clean edges. For a number behind the near
barley only, threshold the depth map instead of using the sky matte.

## The number drawn inside the live page (later, 6 Dec)

The cut-outs above only fit a frozen frame. The live page breathes (2.5 % zoom over about three minutes), drifts up to
1.8 % sideways, and shifts near things more than far ones; a cut-out laid on top slides off the skyline. So the page
now draws the number itself (`src/native/plugins/placesNumber.js`, see `docs/native-app.md`). These two sheets are
that, rendered from the page: all 13 places, top row 13:00 drifted fully left, middle row 16:21 drifted fully right,
bottom row 22:30. A plain white "72" in the default spot (30 % of it behind the land), so the look is not a proposal.

| File | Places |
|---|---|
| `number-in-place-test-1-of-2.jpg` | Barley field, beech forest, rail bridge, waterfall cliffs, steam vent, glacier lagoon, cloud spill |
| `number-in-place-test-2-of-2.jpg` | Sea cliffs, Alpine lake, desert dunes, salt flat, island lagoon, city bay |
| `number-in-app-emulator.jpg` | The same patch in the app (the current build, not the new home), barley field live at 20:41 on the emulator: the number behind the hill, under the app's own text and tab bar. |
| `number-with-label.jpg` | The number in Geist with its unit and a label above (Alpine lake 12:40, barley field 16:12, city bay 22:36), headless. Sizes from the draft concept 11, not an approved look. |
