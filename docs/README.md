# Map of everything

Read this first to find anything. Then open only the file for the topic you're working on.

## Start here (repo)
- `docs/BRIEF.md`: the whole job. `docs/PROGRESS.md`: what's done and the exact next step.
- `docs/TASTE.md`: the tests the judges check. `docs/VISION.md`: what Aven 2 is.
- `docs/COACH.md`: the Coach rulebook. `docs/coach/ANSWER-BAR.md`: the 14 rules every Coach answer must pass, with examples; `docs/coach/VOICE.md`: how the Coach sounds. `docs/coach/IN-APP.md`: the Coach in the app (the page, the send path, the key, thumbs and the export to test cases). `docs/coach/MODELS-AND-SEARCH.md`: the plan (proposed 9 Dec) for which model answers what, when a question gets a better model or more effort, and web search, with prices checked that day, tests, costs and stop rules. `exam/`: the Coach exam (`v1/` conversations and harness, `v2/CASES.md` the 50 cases of the Coach quality exam, `judge/` judges and report (`pairwise.ts`: the blind judge that compares two answers in both orders, checked first on the Answer Bar's own Good/Bad pairs), `checks/` code checks, `providers.ts` model calls and spend cap, `yardstick/` the catch rate: yes/no catch lists for the 20 tuning cases (`gate-lists.ts`: the 30 gate cases, `CATCH_SET=gate`), the two-checker yes/no checker, the hand-read it is held to, and the 6-pair blind page for people; see `docs/COACH.md` §8 "The yardstick"), `live/` thumbs-downs from the phone turned into held-out cases (`from-feedback.ts`), `brains/` the brain qualification: one command runs a model through the cases with both rulebooks beside the current brain and writes a verdict with where to tune (`docs/COACH.md` §8 "Switching the brain").
- `docs/INTERVIEW.md`: Omar's Checkpoint 1 answers. `docs/INVENTORY.md`: every old-Aven feature and what Aven 2 does with it. `docs/LESSONS.md`: lessons from old Aven.
- `docs/concepts.md`: the twelve concepts in words. `docs/blur-test-plan.md`: how blur is tested (both go when their pages in `site/` are archived).
- `.claude/agents/`: the judges. `.claude/skills/`: design and motion skills.

## Engine (logic, data and tests; no design)
- `docs/engine/SPEC.md`: the engine spec, its review and decisions. `docs/engine/PROGRESS.md`: plan, rule → test table, next step.
- `docs/engine/DATA-MODEL.md`: the data model in plain words. `docs/engine/old-logic-map.md`: every old-Aven module, port or drop.
- Code `src/engine/`, debug page `src/debug/` (live at `/engine/`), tests `tests/engine/`. `npm run verify` checks all.
- The Coach brain: `src/coach/` (`facts.ts` the one fact sheet, `findings.ts` what stands out in it with the next step as a number, `playbooks.ts` 15 situation cards picked by code, `brains.ts` the models it can run on (rulebook, effort, at most 10 notes each, what the exam measured) and which one answers each route tier, `slips.ts` the six live answer checks (one of them, a copied card example, is only measured, never retried) and the one-retry guard, `actions.ts` validate → apply → verify → Undo, `untrusted.ts` untrusted input as data, `send.ts` the app's send path, `claude-web.ts` the call from the phone, `feedback.ts` thumbs), tests `tests/coach/`. Rules: `docs/COACH.md` §2–3 and `docs/coach/ANSWER-BAR.md`.
- `docs/parser-examples.md`: what the instant parser reads, row by row (checked by a test). Code `src/engine/parse/`, tests `tests/parse/`.
- Browser check: `tests/e2e/engine-page.mjs` (39 checks in real Chromium; see `docs/engine/PROGRESS.md`).

## The app
- `docs/PORTING.md`: Window as the app: where each file is, what changed from the artifact, and the rules the build must keep.
- Code `src/app/` (page, styles, `main.js`, `stage.js`, `public/`; the Coach page `coach.html`, `coach.ts`, `coach.css`), built to `dist/app/` and live at `/app/`. Coach page check: `node tests/e2e/coach.mjs`. Config `tools/vite.app.config.ts`. Browser check: `npm run build && npm run test:app` (`tests/e2e/app.mjs`).

## Design
- `docs/inspiration/notes.md`: what Omar likes. `docs/inspiration/web-references.md`: his web links. The numbered images are screenshots.
- `docs/inspiration/motion-library.md`: 117 watched animations in two rounds, sorted by motion job, top 3 per job, links and notes (clips and design stills in the shared folder).
- `docs/design-round-2026-11-01.md`: the final design round's decision (rules triaged, Coach ladder, navigation, two directions, PWA limits). Wins over the design bar.
- `docs/keepers.md`: ideas Omar explicitly approved after prototypes (only his yes adds one).
- `docs/taste-log.md`: every test, prototype and rejection with his reasons, in his words. Keepers = approved ideas to build from; the log = the whole history, noes included. Read it before every design round.
- `docs/research/design-bar-2026-11-01.md`: the design bar.
- `docs/research/taste-2026-11-01.md`: what Omar loves in old Aven (seven reviewers, two rounds) and the taste test link.
- `docs/history/`: old material, history not direction (`old-aven-review.md`).

## Tools and filing
- `tools/looks/` and `tools/round/`: screenshot and clip scripts (`shot.mjs`, `clip.mjs`, `banding.py`) used for the look and round pages.
- `tools/hero-render/`: `tone.py` tones and crops the photograph behind `/_prototypes/summit/` for a time of day (peach morning, blue dusk). `scene.py` renders 3D pictures with Blender as a Python module (the walls, folds and barbell of the Reed, Silk and Studio looks that Omar rejected on 12 Nov; kept in case the wallpapers have to be our own pictures); `cut.py` makes a cut-out of the barbell from a mask render, so type can sit behind it; `tojpg.py` turns the 16-bit render into a JPEG with a little noise so smooth light shows no bands.
- `tools/coach/brave-key.bat`: double-click once on the PC to keep Omar's Brave Search key in `%APPDATA%\Aven\brave-search.key` (never in the repo); the Coach search test `exam/brains/search-brave.test.ts` reads it.
- `tools/hooks/stop-check.mjs`: Stop hook that blocks "done" while `npm run verify` fails (skips when nothing changed). `tools/hooks/protect-files.mjs`: Claude Code hook (wired in `.claude/settings.json`) that blocks edits to the files that define the checks (tsconfig, vite and knip config, workflows, the filing test, the hook itself) so a check can't be weakened to pass. Ask Omar first. `knip.json`: the dead-code scan (unused files and dependencies) that `npm run verify` runs.
- `tests/repo/layout.test.ts`: the filing check inside `npm run verify`. Fails if a file lands outside the allowed top-level folders, a video, zip or file over 2 MB is committed, a doc, page or tool folder is missing from this map, or this map points at a path that doesn't exist. Rules: "Filing" in `CLAUDE.md`.

## Research
- `docs/research/tech-scan-2026-11-01.md`: pricing, voice, memory, motion, food data. Its links aren't repeated in `sources/`.
- `docs/research/blind-pairs-reviews-2026-12-01.md`: three outside AIs (Codex, Gemini, Fable) judge the 6 blind pairs of 22 Nov in full: winner per pair, better replies, each coach's habits, and what is wrong with the test. What was changed because of it: `docs/COACH.md` §8.
- `docs/research/blind-panel-2026-12-01.md`: the same three judge 22 pairs of the 1 Dec exam answers blind (before against the fixed cards, and copied answers against their retries), with the key and each verdict in full; the exact packet they read is `blind-panel-2026-12-01-packet.md`. What was changed because of it: `docs/COACH.md` §8.
- `docs/research/runs-2026-12-01/`: the catch reports behind the 1 Dec brain table (one folder per run, each with `catch-report.md` for the tuning cases and `catch-report-gate.md` for the gate cases) and `table.mjs`, which recomputes the table; its `README.md` says which run is which. `opus-vs-fable/`: Opus against Fable on the big cases, judged blind (its `README.md`: the result and every case; `answers-and-verdicts.md`: every answer and verdict; `pair-exam-report.md` and `pair-calibration-report.md`: the exam's own reports). `rule-test/`: today's rules against slim rules, judged blind by an Answer Bar judge and a neutral one (its `README.md`: the result and where each wins; `pair-exam-report.md` and `pair-exam-neutral-report.md`: every case; `pair-calibration-report.md` and `pair-calibration-neutral-report.md`: the gates; `leanplus-vs-today-neutral-report.md` and `leanplus-vs-slim-neutral-report.md`: the slim-plus follow-up). Raw answers and verdicts stay on Omar's PC.
- `docs/research/coach-brain-probe-2026-12-09/`: six single calls run on the PC for the Coach's model and search plan (Sonnet 5.5 web search with and without the JSON format, a research question, Sonnet medium against Opus high on a hard plan, Sonnet with the Opus advisor): `probe.mjs` the script, `probe-results.json` status, time, cost, block types, search result links and answer text per call, `console.txt` its output.
- `docs/research/coach-search-test-2026-12-09/`: the Coach web search test (plan step 5, run on the PC 9 Dec by the harness search-live.test.ts, removed 13 Dec once its two-call route was replaced; in git history before e941346): `results.json` every lookup's request, the queries it ran, result and fetched addresses, API-written passages, kept and dropped lines, and each answer with and without search; `console.txt` its output. Stopped at its $1.20 cap after 5 of 8 questions; the verdict is in `docs/coach/MODELS-AND-SEARCH.md` §7.
- `docs/research/coach-search-adaptive-2026-12-09/`: the search re-test, arm 1 (Claude's own search inside the streamed Coach call, run on the PC 9 Dec by `exam/brains/search-adaptive.test.ts`): `results.json` every turn timed to first query, first words and whole answer, with cost, queries, citations and the answers with and without search; `console.txt` its output; `gpt-pairs.txt` GPT's blind searched-vs-plain picks (6 of 8 searched). Verdict in `docs/coach/MODELS-AND-SEARCH.md` §7. Arm 2 (Brave) is `exam/brains/search-brave.test.ts`, not run.
- `docs/research/sources/`: link lists, one line per link, references not rules:
  `claude-code.md`, `coach-ai.md`, `health-data.md`, `food.md`, `competitors.md`, `privacy.md`.

## Live pages (`site/`, published by `.github/workflows/pages.yml`)
Base: https://omaralawi1000-netizen.github.io/Overall-fitness-/
- `/_prototypes/blind-a/` (`site/_prototypes/blind-a/`): "Tide", the first blind workout screen (2 Nov), drawn with `liquid.js`.
- `/_prototypes/blind-b/` (`site/_prototypes/blind-b/`): "Cast", a workout screen built blind on 2 Nov (no taste docs, by Omar's ask): every number is liquid metal drawn by one WebGL2 canvas (`cast.js`). It melts into the next value, is re-cast white-hot when a set is logged and cools to chrome over the rest, turns gold on a record, and sinks and rises between exercises. `?rest=8` shortens every rest, `?fps` shows the frame rate.
- `/_prototypes/workout/` (`site/_prototypes/workout/`): the workout screen where the picture is this set's equipment, drawn live in 3D (the bar with the exact plates, dumbbells, or a cable stack with the pin), sharp on top and blurring into the colour field under the numbers; the depth sits one tap away. `thumbs.html` redraws the small pictures in `thumbs/`.
- `/_prototypes/heat/` (`site/_prototypes/heat/`): one workout screen in the Heat look with frosted glass and six colour themes; every moment is built from a hearted clip, and the depth (Coach, last time, all sets, whole workout, the exercise page) sits one tap away. `/_prototypes/slice/` and `/_prototypes/premium/` are the earlier workout prototypes; the rejected frost round (`/_prototypes/frost/`) stays only because `/_prototypes/today/` uses its files; the wide round is in Git history.
- `/_prototypes/blind-c/` (`site/_prototypes/blind-c/`): "Sand", a blind workout screen (2 Nov): every number is poured from lit sand grains in WebGL2, the rest countdown drains into today's strata, a record turns gold and does a medal turn. `?rest=8` shortens rests, `?lang=da` is Danish.
- `/_prototypes/summit/` (`site/_prototypes/summit/`): the Oura-inspired look of 12 Nov, asked for by Omar after he rejected Reed and Silk: a real photograph as a full-screen wallpaper that follows the clock, with calm frosted glass on top. A still of the live workout screen only (the one screen a fresh judge scored 8); Today waits for his yes. The photo in `img/` is by Connor Scott McManus on Pexels (free licence), toned with `tools/hero-render/tone.py`.
- `/_prototypes/pitwall/` (`site/_prototypes/pitwall/`): "Pitwall", style 5 of the ten-style round of 15 Nov: sports-broadcast telemetry. A clickable Today and live workout in one file, where every set races the same set from your last session (the ghost): a result plate per set, a race strip with a live time gap, a rest clock with tenths, and a result sheet. `?lang=da` is Danish, `?rest=8` shortens rests, `?screen=workout` opens the workout. Notes and judge score: `docs/taste-log.md`, entry of 15 Nov.
- `/_prototypes/window/` (`site/_prototypes/window/`): "Aven Window", the Today build of 3 Nov (v6): a real photo of Copenhagen lit by the real sun, moon and weather (`photo.jpg` + `mask.png`, one WebGL canvas), readiness as a serif word that fills with light, a draggable day arc, and Train, Fuel, Health and Coach as frosted-glass screens over the same photo, with the workout inside it. Ported from the build's `today-window.zip` (app files only; its tests and the original photo stay in the shared folder), which includes the four Codex fixes of 3 Nov. The build is still iterating, so expect updates. Photo: "Kallur lighthouse, Kalsoy, Faroe Islands" by Olegs Jonins, Unsplash. Settings are kept in memory only (no browser storage on `site/`). `?lang=da` is Danish, `?rest=8` shortens rests.
- `/round/` (`site/round/`): the final design round: Day line, Rooms and the Ordinary control.
- `/looks/` (`site/looks/`): three clickable looks, Ink, Ink rich, Heat (history: superseded by /round/).
- `/concepts/` (`site/concepts/`): the concept prototypes.
- `/blurtest/` (`site/blurtest/`): blur tests for his phone.
- `/engine/` (built from `src/debug/` into `dist/engine/`): the engine's bare debug page. Uses only `a2` storage.

## Shared project folder (outside the repo)
Lives in the project's shared folder under `aven2/`. Not in git.
- `aven2/design-review-2026-11-01/`: the design review: shared brief, three directions (light, ink, instrument), research, navigation, critic and skeptic notes.
- `aven2/taste-2026-11-01/`: the taste work: brief, debate files, 48 old-Aven screenshots, old-Aven films, round screenshots, and the taste test page source (`taste-test/`).
- `aven2/motion-evidence/`: real app recordings (Hevy, Strong, Flighty, Ladder and others), a clip and a still for each, plus `chapters.json`. Clips artifact: https://claude.ai/artifact/Sow9V4qvaMQtwmC2VLCusy
- `aven2/motion-library/`: the motion library's clips, frame sheets and per-source notes (`_brief.md` explains them). Phone page: https://claude.ai/artifact/5qeq9tDy2qe2fmJsyWVNHg
- `aven2/design-inspiration-2026-11-02/`: 33 design stills with `notes.md`.
- `aven2/research/aven2-tech-scan.html`: the tech scan as a page.
- `aven2/2026-11-01-blank-page.md` and `aven2/2026-11-01-best-six.md`: the blank-page ideas and the best six.
- `aven2/real-details.md`: Omar's real details. `aven2/removal-diff.md`: the removal diff.
- `e2/` (beside `aven2/`): the Coach exam's paid runs, one folder each with answers, judge reports and spend ledgers: `stage3/` (8 Nov, Coach vs Opus), `fable-2026-11-09/` (Fable 5.2 on the 11 big cases; result in `docs/COACH.md` §8), `check-2026-11-12/` (10 cases against Opus), `stage1-2026-11-12/` (the reset plan's stage 1: the Coach against bare Sonnet and against Opus in the same format), `smoke-2026-11-12/` (a 5-cent test of PR #100's low-food finding on Sonnet), `yardstick-2026-11-12/` (the yardstick's first baseline: catch rates of the saved answers, both checkers' verdicts, and the blind page's key, which must never be shown to a tester), `gateA-2026-11-22/` (findings v1 before and after on Sonnet: answers, verdicts, REPORT.md), `panel-2026-11-13/` (five simulated readers on the same 6 pairs, played by Sonnet and by Opus; it names which reply is which, so it never reaches a tester).

## Local folder App-UI-Library (Omar's PC, outside the repo)
For big visual files only: screenshots, clips, inspiration images, prototype zips. Docs and decisions live in the repo only, never only here. Its README points other AIs (Codex, Gemini) to `docs/README.md`, `docs/BRIEF.md` and `docs/PROGRESS.md`. Nothing here is the source of truth.

Read only the reference file for the topic you're working on.
