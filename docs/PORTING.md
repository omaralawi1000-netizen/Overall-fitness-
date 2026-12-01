# The app: Aven One on real data

Since 1 Dec 2026 the app at `/app/` is Aven One (the design plan: `docs/one-app-2026-11-15.md`; the prototype was PR #134): Today is the live Aarhus sky, the workout is its own dusk world with the ridge. It replaced Window (3 Nov), whose files were deleted in the same change. Omar's words for it (1 Dec): "a beautiful home screen... relaxing... it just feels alive... when I'm in the workout screen, it's a workout screen."

## Where things are
- `src/app/index.html`: the markup (Today, the workout, the record and finish screens, the pop-ups). `src/app/app.css`: all styles, the self-hosted `@font-face` rules on top.
- `src/app/main.js`: the screen. It only draws; every number comes from `day.ts`, every change goes through `store.ts`.
- `src/app/day.ts`: what the screen shows, worked out from the records and the clock (tests: `tests/app/day.test.ts`). Today's plan with each set's weight, last time, each lift's best, the race, today's done session with its bests, and the three numbers (sleep, protein, weight).
- `src/app/store.ts`: the screen's workout, foods and weigh-ins, written as engine records (tests: `tests/app/store.test.ts`, including "the Coach sees a finished workout").
- `src/app/public/`: `img/` (the sky photographs, one per light and weather, loaded only when the sky needs them), `fonts/` (Hanken Grotesk and Bricolage Grotesque for the app, Geist for the Coach page; Latin only, SIL OFL), `photo.jpg` (the Coach page), manifest, icons, `sw.js`.
- The Coach page (`coach.html`, `coach.ts`, `coach.css`) belongs to the Coach work; the app's Coach button and "Log anything with the Coach" open it.
- Build: `npm run build`. Dev: `npm run dev:app`. Config: `tools/vite.app.config.ts`.
- Checks: `npm run build && npm run test:app` (`tests/e2e/app.mjs`: 25 checks in real Chromium on Jonas, a made-up six-week history in old Aven's format, `tests/engine/fixtures/jonas.ts`). `SHOTS=dir` also saves a screenshot of each screen.
- Live: https://omaralawi1000-netizen.github.io/Overall-fitness-/app/ (installable).

## Where the data comes from
- Everything is in the engine (IndexedDB `a2.data`), the same records the Coach reads. Old Aven is copied in with one tap (or on the Coach page) and after that topped up quietly on each open, after the entrance. Old Aven itself is only read.
- Today's plan: the weekly plan (with its moves and cleared days), a one-off routine, or the next routine in a rotation (which moves on when that routine is finished). No plan today: the next one within two weeks. No routines at all: Today says so and offers to bring old Aven.
- Assisted lifts (the weight is the help) move on by taking one step of help away, and never count as a best.
- Each set's weight: the same set last time; when every set reached the top of the rep range, one step more and back to the bottom of the range. The step is the smallest jump this person has used on the lift (2.5 kg when unknown). A lift never done starts at the empty bar (barbell) or nothing.
- A best: a set that beats the best so far by estimated one-rep max. A first time is not a best. Today counts them from the data, so a reload shows the same.
- The race: last time's set times, both clocks starting at the first working set (the warm-up never counts). A session typed in afterwards has no real set times and gets no race.
- No number is ever made up: with nothing logged a tile shows a dash and a card says what to log.
- Keys on the phone (all `a2:`): `app.lang` (the language picked here), `app.rest` (a running rest, so it survives the app being killed), `app.wx` (the last weather), `coach.aven` (old Aven was brought in), `weights.moved` (Window's weigh-ins were moved into the engine once; `a2:weights` is only read for that).

## Rules this build keeps
- **Motion is springs and transforms.** Springs are sampled into CSS `linear()` and played with the Web Animations API, on transform and opacity only. Every pop-up grows out of what was tapped. Nothing animates layout: the weigh-in card measures its new place and glides there by transform.
- **Glass is recipe A**: plain live `backdrop-filter` blur, tinted by the picture, with a top edge highlight. Never animated blur.
- **Every change has an Undo** in the toast (food, weigh-in), and a set has its own Undo on the rest face.
- **Sets save as they are tapped**, offline. A workout left open comes back where it was, with its rest still running from its real end time.
- **The first frame waits for the entrance** (`.booting`), and a slow database never holds the sky back (900 ms).
- **Strings in two languages**: every string has its Danish twin in `STR` in `main.js`.
- **No API key in the code.** The weather is Open-Meteo (free, no key), the only outside call.

## Not in yet (next stages, in this order)
1. Food: search and the food database, meals, portions, the full day (Today has two quick adds and the Coach for now).
2. Progress and history: past workouts, each lift over time, weight over time.
3. The rest of old Aven: routines editor, warm-ups, timed and distance exercises (a plank, a row for metres: left out of the workout until they can be logged as time or distance), settings, health beyond weight and sleep.
