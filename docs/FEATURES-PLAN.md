# Features inventory: old app against new app (6 Dec 2026)

**The plan itself moved to `docs/MASTER-PLAN.md`** (features and backend, the remake, the Coach, friends, the order,
and which work goes in PC sessions). This file keeps the checked list that plan stands on: every feature, what old
Aven did, and where the new app stands today. The first version of the plan that used to follow the list (five
stages, scored 7 by Claude and 6 by GPT) is in this file's git history.

Checked against the code, not the docs: the new app on `claude/project-thread-uqsbg8` at `4f7b331` (the assembled base,
6 Dec evening) and old Aven (`The-new-Claude-gym-app`, read-only) at `4439876`, including its Android part
(`android/app/src/main/java/app/aven/android/`). `docs/INVENTORY.md` (27 Oct) is the feature-by-feature list of old Aven
with the keep / merge / cut calls Omar approved; this list says where each of those stands **today**.

Words: **Health Connect** is Android's shared health store (Samsung Health copies the watch's data into it). A
**native module** is a small piece of Android code inside the app. **Wear OS** is the watch's system. The master plan
defines the rest.

---

## 1. Inventory: every feature, old app against new app

Legend for **Today** (new app): **built** = works on the phone now; **partly** = the logic or a first version exists but
something real is missing; **missing** = not there. **Way** = how it gets into the new app: **as is** (the old code or
approach works unchanged), **port** (same logic, rewritten for React Native), **differently** (a better way exists now).
Screens get their final surface in the remake (one look, `DESIGN.md`); "built" below means the function, not the look.

### 1a. The phone's own powers (the "backend" Omar means)

| Feature | Old app: how | Today | Way, and why |
|---|---|---|---|
| Rest timer while the app is closed | Web notification handed by Chrome to the Android wrapper, which turned it into its own countdown, ticking every second from a foreground service, plus an exact alarm for "Time for set 2" (`RestNotifications.java` 753 lines, `RestTimerService.java`) | **missing** (rest counts only inside the app, `RestBar.tsx`) | **port, simpler.** Two thirds of the old code fought Chrome's hand-off. Inside a real app: one notification whose countdown Android ticks by itself (chronometer), promoted to a Live Update (lock screen, status-bar chip, Now Bar), one exact alarm for the end. No ticking service needed |
| Rest-over alert with Done ✓, +30 s, Skip (phone, lock screen, watch) | Same Java; a Done ✓ tapped while the page slept was kept and handed to the page when it woke | **missing** | **port.** Same buttons; the tap goes straight into the engine as a normal action with Undo. Phone notifications reach a Galaxy Watch by themselves, so Done ✓ works on the wrist with no watch app |
| Workout running, shown outside the app | Pill inside the app only | **partly** (mini bar inside the app) | **differently.** An ongoing "Workout · 0:42" notification (a Live Update while resting) so the workout survives the app being swiped away and is one tap back |
| Screen stays on during a workout | Browser wake lock | **missing** (`expo-keep-awake` is installed by Expo, not used) | **as is** idea, one line with `expo-keep-awake` |
| "Still training?" after 6 h | Rule in the page | **missing** | **port** (pure logic) + a notification |
| Ask once for notifications | Launcher asked before the site opened | **missing** | **port.** Ask the first time it matters (first rest), never at launch |
| Watch and phone health data in | Health Connect reader in Java: steps, calories, distance, floors, resting HR, HRV, sleep with stages, weight, body fat, VO2 max, SpO2, breathing, skin temperature, body composition, workouts with HR, routes; minute-by-minute heart and steps for recent days; walked back two years over several opens (`HealthSync.java` 803 lines). Handed to the page in the address (`#hc=`), parsed by `healthSync.ts` and `watchDetail.ts` | **partly** (the data model has `sleep`, `healthDay` and `activity` with Health Connect ids; his 671 watch activities came in through the old backup on 3 Dec; nothing new arrives) | **port.** The Java reader moves into a native module almost line for line (it is proven on his phone and watch). The address hand-off goes: the module returns the data straight to the engine. The page's checks (`healthSync.ts`) port as is. Duplicate handling already exists in `src/engine/importOld.ts` (Health Connect ids) |
| Read the watch while the app is closed | `HealthJob.java`: every 30 min, battery not low, survives a restart; data waited in the wrapper until the page opened | **missing** | **port, one job for everything.** One background job (Android's WorkManager through `expo-background-task`) reads Health Connect, saves into the engine, then lets the Coach look (see 1c). Same permission (`READ_HEALTH_DATA_IN_BACKGROUND`) |
| Weight and food totals into Health Connect | `HealthWrite.java`, on Sync now | **missing** | **port**, after a test that Samsung Health really shows them; then automatic after each weigh-in and once a day for food |
| Live heart rate during a workout | Not done (only after the workout, from Health Connect) | **missing** | **new; differently.** See `docs/MASTER-PLAN.md` 3.3: the watch app first as a remote, live heart rate as a later step |
| Home-screen shortcuts (food, voice, photo, sport, workout) | Web app manifest shortcuts | **missing** | **port** with Android app shortcuts (`expo-quick-actions` or a few lines in the config plugin) |
| Updates without a cable | The website updated itself | **missing** (every update is `run.bat` over the PC's cable/Wi-Fi debugging) | **differently.** Over-the-air updates (`expo-updates`). JavaScript changes arrive by themselves; only native changes need a new install |
| Beta copy next to the real app | `/beta/` with its own storage (`beta.ts`) | **missing** | **differently.** A second app id (`dev.aven2.app.beta`, own name and icon) from the same code, so a trial never touches his data |
| Launch, status bar, back gesture | PWA + Chrome | **built** (`App.tsx`, `nav.ts`) | done |

### 1b. Data, backup and safety of his data

| Feature | Old app: how | Today | Way, and why |
|---|---|---|---|
| Offline saving with Undo | IndexedDB | **built** (SQLite, one engine, every change an action with Undo) | done; tested on both stores |
| Backup to a file, restore with preview | Export/import JSON | **built** (Lab: save, bring in, preview; Codex-checked) | done; screen gets the look |
| Automatic daily backup | Not in old app | **built** (to a picked folder, keeps 7 proven copies) | done |
| Coach talk, memory and spend in the backup | Inside the one store | **partly**: memory cards are in the engine (backed up), but the conversation, ratings and spend live in `aven2-coach.db` and are **not in the backup** | **fix**: add them to the backup file, so a lost phone doesn't lose the Coach's talk |
| Bring in old Aven | — | **built** (all four of his files, every order, no doubles) | done |
| Google Drive backup | Google sign-in from the page, one file in his Drive (`drive.ts`) | **missing** | **differently, later.** First test whether the auto-backup folder picker can pick a Drive folder (free, no sign-in code). If not, Google sign-in with a free OAuth client |
| Export his data | The backup file | **built** (the backup is the full export, plain JSON) | a CSV for spreadsheets is cheap if he wants it; not planned |
| Delete everything | Settings | **missing** | **port** (engine call + confirm) |
| Storage full / error banner | Banner | **partly** (engine recognises a full disk) | screen part with the look |
| Sync between two phones | None | **missing** | **not needed now.** Each person has one phone; a new phone restores from a backup. The data model already carries what a merge needs (`rev`, `stamp`), so it can come later with no rebuild |
| Progress photos (phone only) | IndexedDB | **missing** | **port** into the app's own storage, never uploaded; in the backup only if he asks (size) |

### 1c. The Coach acting on its own

| Feature | Old app: how | Today | Way, and why |
|---|---|---|---|
| Coach chat with actions and Undo | 56 actions (`agent.ts`, 2,588 lines) | **partly**: chat, brains (Haiku everyday, Opus big), checks, Apply, More, thumbs and memory are built; **13 actions** (log food, water, weight, fix food, set target, move session, skip sessions, shorten workout, remember, forget, check-ins) | **port the rest** into the tested action layer (`src/coach/actions.ts`): start/finish/pause a workout, log sets and the current set, rest controls, edit/replace/move food, saved meals, recipes, routines and schedule, exercises, activities, measurements, settings, navigate, show a chart, plan a day, undo last. One test per action, as the 13 have |
| The daily brief on the home | Coach pin + "today notes" from rules (`nudges.ts`) + an AI insight once a day | **partly**: the home's brief is rule-based (`src/home/brief.ts`, honours "missing logs are unknown"); findings exist (`src/coach/findings.ts`); the Coach doesn't write the brief | **differently**: the rules pick what matters (free, instant, offline); the Coach's cheap model words it once each morning and when something real changes, cached, so the home never waits. No key: the rule text is shown |
| Noticing things and speaking first | Rules on the phone + AI insights; background steps 3–6 of the living coach were never built (needed the Android wrapper) | **partly**: the check-in ladder exists (`src/coach/check-in.ts`, `coachItem` with stages and quiet topics) | **new, now possible**: the background job (1a) runs the findings after each health read; when something is worth saying, the Coach writes one line to the home and, rarely, a notification (see questions). Never a fixed reminder, never safety nagging |
| Sunday review | Week review sheet (`weekReview.ts`, `stats.ts`) | **missing** | **port** the numbers (pure code); the big brain writes the verdict once a week |
| Goals with numbers and pace | `goals.ts` (living coach step 2, shipped) | **partly** (memory cards carry a `goal` plan in the model) | **port** the pace and check-in logic |
| Heavy-day noticing | `eatingWatch.ts` + `verdict.ts` | **missing** | **port as Coach judgement** (INVENTORY: generic, per person), following the 2 Dec rule that a gap in the log is not the truth |
| Sleep score, Ready score | `scores.ts`, `recovery.ts` (against your own normal) | **missing** | **port as is** (pure code); needs Health Connect data flowing |
| Plan a day ("chest and triceps tomorrow") | `planDay.ts` | **missing** | **port** (pure) as an action |
| Web search with sources | Source chips | **partly** (`src/coach/web-research.ts`) | screen with the look |
| Charts in answers | `agentCharts.ts` | **partly** (`ChartCard.tsx` exists) | finish with the look |
| Voice: talk to the Coach, dictate sets and food | Groq Whisper, browser speech, cleaning the audio, vocabulary hints from his own lifts and foods (`groq.ts`, `audioprep.ts`, `sttNames.ts`) | **missing** | **port the hints and cleaning; differently for the recogniser**: Android's own speech recogniser on the phone (free, no key, Danish and English) first, Groq Whisper when a key exists |
| Read answers aloud | Gemini TTS (`tts.ts`) | **missing** | **later**; Android's own voice first (free), Gemini voice with a key |
| Photo of a plate → estimate; photo of a program → routine | Gemini/OpenAI vision | **missing** | **port** (needs a key; always shown as an estimate) |
| Long-press anything → "Ask the Coach" | `askAbout.ts` | **missing** | **port** with the look (a shared gesture in `Press`) |
| Spend tracking and a monthly limit | `spend.ts` | **partly** (spend shown in the Coach's settings; no limit) | **port** the limit (friends pay for their own key) |

### 1d. Training, food, progress, health, settings, onboarding

| Feature | Old app | Today | Way |
|---|---|---|---|
| Live workout (sets, rest, focus, summary, records) | Full | **built** (logic + first screens; supersets, notes and plate maths missing, `docs/workout.md` on `zgbpwe`) | finish the three; surface in the remake |
| Train tab: routines, history | Full | **partly** (routine list, recent sessions) | routine editor, schedule (weekdays / rotation / sport days; the `plan` record exists), reschedule missed, exercise search with filters, custom exercises, exercise detail with e1RM chart, muscle map: **port** logic now, screens with the look |
| Activity log (wrestling rounds, cardio, any sport) | Full | **missing** (the `activity` record exists) | **port** |
| Food: search, log, barcode, own foods, recipes, saved meals, totals | Full | **built** (`src/food/`, DTU FCDB 6.1 + 3,660 Danish products offline, Open Food Facts online, draft PR #154) | done; surface in the remake |
| Food database updates | Rebuilt by hand | **missing** | a script re-pulls the Open Food Facts Danish pack and checks DTU for a new release; ships with an over-the-air update. Every few months, no server |
| Data credits in About | — | **missing** (DTU's licence requires its credit, `docs/food.md`; Open Food Facts' data needs its ODbL credit) | add with Settings |
| Progress: charts, records, trends, weekly reviews | Full | **missing** | **port** the numbers now (pure code, `stats.ts`, `derive.ts`), screens with the look |
| Health section: sleep, heart, steps, week, weight, body | Full (needs the watch) | **missing** (no screen, no new data) | Health Connect sync first (master plan Stage 2), pages with the look. Tab or not is his design pick |
| Bodyweight, measurements | Sheets | **partly** (bodyweight logging; measurement record exists) | screens with the look |
| Settings: profile, targets, units, language, rest default, meals, water amounts, theme, motion, AI keys | Full | **missing** (the `settings` record holds language, units, rest default, targets, name; the Coach's own settings sheet holds the key) | **port** the logic now; one Settings page with the look |
| Danish | Every string in `da.ts` | **partly** (English only in the app by choice on 6 Dec, `APP_LANG`; the Coach answers in both) | turn on the language switch once the screens are final, so each string is translated once |
| Onboarding for a new person | 6-step form + starter plan | **missing** | **differently** (Omar, 27 Oct): a short talk with the Coach, a few big tap answers when there is no key, the Coach proposes the first week. Logic now, screens with the look |
| Friends with their own key or none | Keys in Settings | **partly** (the Coach takes a key in its settings; logging works with no key) | onboarding's key step; install link and over-the-air updates (1a) |
| Demo data | Toggle | **missing** | later, only if friends need it to try the app |
