# Features and backend plan (6 Dec 2026)

Omar, 6 Dec: "what about the features, the notifications, the live workout data pooling, the everything? ... Can't we
start some of it right now? You know, the backend?", then "we actually need to do this in a very, very polished way. So
please plan this out first", and "Do you still have access to my old app? ... It has all the backend. It has all of it."

This is that plan. It covers what sits **under** the screens: the parts that don't depend on the look, so they can move
while the look is settled in its own thread. It does not build anything; Omar approves it first.

Checked against the code, not the docs: the new app on `claude/project-thread-uqsbg8` at `4f7b331` (the assembled base,
6 Dec evening) and old Aven (`The-new-Claude-gym-app`, read-only) at `4439876`, including its Android part
(`android/app/src/main/java/app/aven/android/`). `docs/INVENTORY.md` (27 Oct) is the feature-by-feature list of old Aven
with the keep / merge / cut calls Omar approved; this plan says where each of those stands **today** and how it gets done.

---

## In short (for Omar)

- **The engine is strong, the plumbing is missing.** Logging, food, the workout's logic, backups and the Coach's brain are
  built and tested. What the old app did *with the phone itself* is not there yet: no notifications at all, no watch or
  Health Connect sync, nothing that runs while the app is closed, no settings, no onboarding, no voice.
- **Most of the old app's phone code can be carried over.** Its Android part (rest-timer notification, Health Connect
  reader, half-hourly background read, writing weight and food back) is plain Java that already worked on your phone and
  watch. In the new app it moves into the app itself and gets simpler, because it no longer has to go through Chrome.
- **Live heart rate during a workout is the one big unknown.** Health Connect is not live: Samsung Health hands the
  watch's data over in batches. Real live heart rate needs a small app on the watch itself. We test first, then decide.
- **No server, no paid accounts needed** for any of it. Your data is stored only on the phone; with a key, the Coach
  sends the AI a summary of it to answer (section 5 lists exactly what leaves the phone).
- **Five stages**, each ending in something you can feel on the phone. Stage 1 (notifications, rest timer on the lock
  screen and the watch, watch data coming in) can start tonight because it doesn't depend on the look.

Words used below, defined once:
- **Backend**: the parts you don't see: saving, syncing, notifications, background work, the Coach's thinking.
- **Health Connect**: Android's shared health store. Samsung Health copies your watch's data into it; Aven reads it there.
- **Native module**: a small piece of Android code (Kotlin or Java) inside the React Native app, for things JavaScript
  can't do alone, like a notification that counts down on the lock screen.
- **Background job**: work Android lets the app do while it's closed. Android decides the exact moment (to save battery),
  never more often than every 15 minutes.
- **Exact alarm**: Android's "ring at exactly this second" timer. The only way a rest-over buzz is on time when the
  phone is locked.
- **Live Update**: Android 16's live notification: a countdown on the lock screen and a chip in the status bar. On your
  S26 it also shows in Samsung's Now Bar.
- **Wear OS app**: an app that runs on the watch itself.
- **Over-the-air update (OTA)**: a new version of the app's JavaScript downloaded by the app itself, no cable or PC.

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
| Live heart rate during a workout | Not done (only after the workout, from Health Connect) | **missing** | **new; differently.** See 2.4: test what Health Connect gives mid-workout, then a small Wear OS app if needed |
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
| Health section: sleep, heart, steps, week, weight, body | Full (needs the watch) | **missing** (no screen, no new data) | Health Connect sync first (Stage 1), pages with the look. Tab or not is his design pick |
| Bodyweight, measurements | Sheets | **partly** (bodyweight logging; measurement record exists) | screens with the look |
| Settings: profile, targets, units, language, rest default, meals, water amounts, theme, motion, AI keys | Full | **missing** (the `settings` record holds language, units, rest default, targets, name; the Coach's own settings sheet holds the key) | **port** the logic now; one Settings page with the look |
| Danish | Every string in `da.ts` | **partly** (English only in the app by choice on 6 Dec, `APP_LANG`; the Coach answers in both) | turn on the language switch once the screens are final, so each string is translated once |
| Onboarding for a new person | 6-step form + starter plan | **missing** | **differently** (Omar, 27 Oct): a short talk with the Coach, a few big tap answers when there is no key, the Coach proposes the first week. Logic now, screens with the look |
| Friends with their own key or none | Keys in Settings | **partly** (the Coach takes a key in its settings; logging works with no key) | onboarding's key step; install link and over-the-air updates (1a) |
| Demo data | Toggle | **missing** | later, only if friends need it to try the app |

---

## 2. The missing pieces, one by one

Each: what it is, what it needs first, what's risky or unknown, how Claude tests it without Omar's hands, and what done
looks like.

### 2.1 Rest timer and workout notifications
- **What:** lock the phone mid-rest and see the countdown on the lock screen, as a chip in the status bar and in the Now
  Bar; at zero the phone (and the watch) buzz with "Time for set 2" and Done ✓, +30 s and Skip. While a workout runs, a
  quiet ongoing notification brings you back in one tap. The screen stays on during a workout.
- **Needs:** a native module (Kotlin, in the app), `expo-keep-awake`, the workout's rest start/stop events
  (`src/native/screens/train/data.ts`, owned by the workout thread: three call sites).
- **The one rule that makes it safe (from the outside review):** the app's JavaScript may be asleep or killed when a
  button is tapped. So the native side keeps the rest's end time and a small queue of taps on the phone, each tap naming
  the workout, the set and which rest it belongs to. When the app wakes it replays the queue through one engine path that
  ignores a tap twice or a tap for a rest that's already over, so a late or doubled Done ✓ can never tick the wrong set.
  The old app kept Done ✓ taps the same way; this makes it a written contract with tests.
- **Risky / unknown:** Samsung's battery saver can delay alarms of apps it puts to sleep. The old app used an exact
  "allow while idle" alarm (`setExactAndAllowWhileIdle`) and it worked on his phone; the same kind is used, never the
  alarm-clock kind (it shows an alarm icon). Android can throttle such alarms when they come close together in deep
  sleep, so back-to-back short rests get their own test. Live Updates need One UI 8 or newer, and he can switch them off
  per app; the plain notification still works then, and the Now Bar and the watch copy are tested on the device, not
  assumed. Exact-alarm permission: outside the Play Store `USE_EXACT_ALARM` is granted at install; the code still checks
  and, if it's refused, says so and falls back to an in-app rest only.
- **Test without him:** on the PC's emulator: start a rest, lock the screen, force deep sleep
  (`adb shell dumpsys deviceidle force-idle`), check the alarm fires on time (`dumpsys alarm`), the notification's
  buttons tick the right set in the engine (unit tests on the action), kill the app mid-rest and check the Done ✓ still
  lands when it reopens. Separately: swiped away, killed by Android, force-stopped, after a restart, with Do Not Disturb,
  with the alarm permission revoked, and five 30-second rests in a row in deep sleep. A Wear OS emulator paired to the
  phone emulator shows the bridged alert. All on a release build, not a debug one.
- **Done:** on his phone, a whole rest with the phone locked: countdown visible, buzz on the second, Done ✓ from the
  lock screen or the watch ticks the set, and the app shows it when opened. Ten rests in a row with no miss.

### 2.2 Health Connect sync (watch and phone data in, weight and food out)
- **What:** the watch's sleep, heart, steps and workouts come in by themselves; opening the app shows last night and
  today. His weigh-ins and food totals appear in Samsung Health.
- **Needs:** a native module (port of `HealthSync.java` and `HealthWrite.java`), engine code that saves what comes in
  (port `healthSync.ts`, `watchDetail.ts`), the permissions screen text (Google requires a privacy page, old
  `PrivacyActivity.java` ports).
- **Risky / unknown:** Samsung Health sometimes copies into Health Connect late (developers report hours, rarely a day);
  the app must never treat "not arrived yet" as "didn't happen" (his 2 Dec rule), and shows how fresh the watch data is.
  Without the history permission the app sees only 30 days before the day it was first allowed, so that permission is
  asked with the rest. Background reads need Android 15+ (his S26 has it) and are checked as a feature, not assumed;
  any permission he leaves off just leaves that kind of data out. The old reader re-read the last 14 days each time,
  which catches edits; the new one also uses Health Connect's change list (a token that says what was added, edited or
  deleted since last time), so a sleep Samsung corrects later is corrected here too. Writing weight and food back: first
  a test that Samsung Health actually shows them, with stable ids so an edit replaces and a delete removes, before it
  runs by itself.
- **Test without him:** the Android emulator has Health Connect; a test app writes made-up sleep, heart, steps and
  workouts; tests check every type lands once, a second read adds nothing, and a workout already brought in from the old
  backup (same Health Connect id) isn't doubled. His real data is checked only by him opening the app once.
- **Done:** on his phone, after one night: last night's sleep with stages, today's steps and resting heart are in the
  app without touching anything, and the 671 activities are still 671.

### 2.3 The background job and the Coach acting on its own
- **What:** about every 30 to 60 minutes (Android picks), the app reads Health Connect, saves, and lets the findings run.
  Each morning the home's brief is usually ready before he opens the app; it is always refreshed when the app opens,
  so a skipped job only means a few seconds' older brief, never a wrong one. A health sync never waits for an AI call. When something
  is really worth saying (a stall, a poor night before a heavy day, a goal off pace) the Coach says it on the home, and
  rarely as a notification.
- **Needs:** 2.2 (data flowing), `expo-background-task`, the findings and brief code that exist, a notification
  channel for the Coach. **Order inside it (outside review, agreed):** first the rule-written brief, fed by fresh health
  data and never contradicting the live state; the Coach's wording (one cheap AI call a morning) is added only if a
  blind comparison shows it reads better. The Coach reads data the health sync has already saved; it doesn't depend on
  the job's timing.
- **Risky / unknown:** Android may skip or delay jobs (low battery, the app swiped away, Samsung's sleeping-apps list).
  Everything must also run when the app opens, so a skipped job only means a slightly older brief. The AI call in the
  background spends from the person's own key: one cheap call a day.
- **Test without him:** run the job on the emulator on demand (`adb shell cmd jobscheduler run`), with made-up data
  that should and shouldn't produce a line; check the brief never contradicts the live state (the 6 Dec bug: "Training
  done" while a workout ran); the Coach exam's checks on the worded brief.
- **Done:** he wakes up, opens the app, and the brief already knows last night's sleep and today's plan; a week with no
  more than the notifications he chose.

### 2.4 Live data from the watch during a workout
- **What:** heart rate on the workout screen while he lifts (and rest that can follow his heart coming down), the rest
  timer on his wrist, tick a set from the watch.
- **Needs:** his watch model (question 1). Step 1 needs nothing built: one test workout to see how fresh heart rate is
  in Health Connect mid-session. Step 2, only if that's too slow (likely): a small Wear OS app (Kotlin, not React
  Native: watches run their own apps) using Google's Health Services, which streams heart rate once a second and sends
  it to the phone over the watch's own link. It can show the rest countdown and a Done ✓ button too.
- **Risky / unknown:** whether a Samsung Health workout and ours can run at the same time on the watch (Health Services
  allows one workout at a time); battery on the watch; installing on the watch needs its developer mode switched on once
  (his hands, two minutes). Samsung's own sensor kit is not used: shipping it to friends needs Samsung's partner
  approval; Google's Health Services doesn't.
- **Test without him:** a Wear OS emulator paired to a phone emulator; Health Services has made-up heart data on the
  emulator, so the whole stream (watch → phone → workout screen) is tested without a real wrist.
- **Done:** a real workout where the heart rate on the phone is never more than a few seconds behind the watch, and the
  watch lasts a full session.

### 2.5 Coach actions (from 13 to everything old Aven could do)
- **What:** "start push day", "log 80 for 8", "add 30 seconds", "swap bench for dumbbell press", "move Thursday to
  Friday", "plan chest tomorrow": the Coach does it, with Undo.
- **Needs:** nothing new; the action layer and its tests exist. Some actions need their screens' logic first (routines,
  schedule, activities).
- **Risky:** each action is a way to change his data; every one gets the same validate → apply → verify → Undo test,
  and Codex reviews each batch. **In batches by how often they're used** (outside review, agreed): the workout ones
  first (start, log sets, rest, finish), then food edits, then routines and schedule, each after its normal tap flow
  works offline.
- **Test without him:** unit tests per action plus Coach exam cases that need them.
- **Done:** every action in old Aven's list has a test, and the exam's action cases pass.

### 2.6 Onboarding, settings and friends
- **What:** a friend installs from a link, has a short talk with the Coach (or taps a few answers with no key), gets a
  first week, and updates arrive by themselves. One Settings page for everything else.
- **Needs:** the look for the screens; the logic (what is asked, what is saved, defaults, the first plan) can start now.
  Over-the-air updates (`expo-updates`) and an install link (a GitHub release).
- **Risky:** Google will require apps installed outside the Play Store to come from a verified developer; Denmark is
  in the 2027 wave, and Google's free "limited distribution" account covers up to 20 phones. Nothing to do yet.
- **Test without him:** a fresh emulator run through onboarding in Danish and English, with and without a key, ending
  with a plan saved; an update published to the emulator and picked up on the next open.
- **Done:** a friend's phone, no cable, from link to first logged set in under five minutes.

### 2.7 Everything else old Aven did
Progress and Health pages, records and trends, sleep and Ready scores, weekly review, exercise detail, routine editor
and schedule, activity log, measurements, progress photos, voice, read aloud, food photo estimates, long-press "Ask the
Coach", home shortcuts, Drive backup, the Beta copy. Each one's logic is pure code in old Aven and ports with tests;
each one's screen waits for the look.

---

## 3. Order of work

### Stages (each ends in something he can feel)

1. **"The phone works for you when it's closed"** (start now; no look needed: notifications are Android's own UI).
   Rest timer and workout notifications (2.1), screen stays on, Health Connect sync in (2.2; writing back comes after
   its Samsung test), the Coach's talk in the backup, and a plain, labelled status row in the You tab (watch connected,
   last sync, notifications allowed), because permissions can't wait for the redesign. Also a test of whether the
   automatic backup can go to a Google Drive folder: seven copies on the phone don't help if the phone is lost. **He feels:** a locked-phone rest with the countdown on the lock screen and Done ✓ on the watch; his
   sleep and steps in the app without doing anything.
2. **"The Coach notices"** (start now on logic; the home card shows in today's home and moves to the new one). The
   background job (2.3), the worded morning brief, findings speaking first, goals with pace, Sunday review numbers, the
   remaining Coach actions (2.5). **He feels:** a brief that already knows his night and his plan; the Coach doing
   anything old Aven's Coach could, with Undo.
3. **"Live from the watch"** (after his watch answer; parallel with 2). The one-workout test, then the watch app (2.4).
   **He feels:** heart rate live on the workout screen, the rest on his wrist.
4. **"For friends"** (logic now, screens with the look). Over-the-air updates, Beta copy, Settings logic, onboarding
   logic, language switch, DTU credit, delete everything. **He feels:** updates without the PC; a friend set up alone.
5. **"Everything old Aven had"** (with the remake's screens). Progress, Health pages, scores, weekly review, exercise
   detail, routine editor, activities, measurements, photos, voice, food photos, long-press, shortcuts, Drive.

Stages 1 and 2 don't wait for the look. Their only screens are Android's notifications and today's home card, which
the remake later restyles without touching the logic.

### Threads: what can run in parallel

Following Omar's rule (6 Dec: "Don't do everything in one thread"), and the base branch rule in `docs/native-app.md`
(on `uqsbg8`): each thread owns its files, branches from `claude/project-thread-uqsbg8`, and the assembler merges.

- **"Phone notifications and rest timer"** (Stage 1): owns `src/native/modules/rest/` and its config plugin. Asks the
  workout thread for the three rest call sites. On Omar's PC (Gunshot) because it needs builds and the emulator.
- **"Watch and health data sync"** (Stage 1, then the background job of Stage 2): owns `src/native/modules/health/`,
  the engine's health saving, and **the one background job** (both the sync and the Coach run in it, so one owner).
  On Gunshot.
- **"Coach on its own"** (Stage 2): owns `src/coach/` and `src/home/brief.ts` logic: actions, worded brief, findings,
  goals, Sunday review. Hooks into the background job through one function the health thread provides. Cloud is fine
  (no builds needed until the end). Opus, per Omar's Coach rule.
- **"Watch app"** (Stage 3): owns a new `src/wear/` (its own small Android project). Fully separate. On Gunshot.
- **The assembler** owns `app.json`, the manifests the plugins produce, the release builds on his phone and the
  contracts between the engine and the native parts (the tap queue in 2.1, the saved-health shape in 2.2), so the two
  native threads can't drift apart. **Stage 4** runs there too, after Stage 1 merges.
- **Stage 5** belongs to the remake's screen threads; the pure logic ports (scores, stats, plan a day) can go to the
  Coach thread or a small "port old logic" thread in the cloud.

Must be one thread each: the two native modules each touch Android's manifest through their own config plugin, so they
stay in separate folders and the assembler adds one line per plugin to `app.json`. The background job has one owner.
Coach actions and the brief share `src/coach/`, so they are one thread.

### What needs Omar first
- Which watch (question 1) before Stage 3.
- How often the Coach may notify (question 3) before Stage 2's notifications go on (the brief on the home needs nothing).
- His yes on this plan before any of it starts.

### What waits
- Every screen (the look).
- Sync between phones, Drive backup, demo data, iPhone (see questions).

---

## 4. Questions only Omar can answer (each has a default, so nothing waits)

1. **Which watch do you wear?** (On the watch: Settings → About watch.) **Default:** a Galaxy Watch 4 or newer. Old
   Aven's code already read "Galaxy Watch → Samsung Health → Health Connect", and the plan is the same for all of those.
2. **Do you want a small Aven app on the watch** for live heart rate, the rest countdown and ticking sets from the
   wrist? **Default:** yes, built only if the one-workout test shows Health Connect can't give live heart rate on its
   own. Done ✓ on the watch works either way, through the phone's notification.
3. **How often may the Coach send you a notification?** **Default:** at most one a day, never between 22:00 and 08:00,
   only when something is worth it; the rest timer and the running workout always notify. If you swipe its messages
   away, it sends fewer.
4. **Will any friend use an iPhone?** **Default:** Android only for now. iPhone needs a Mac and Apple's developer
   account ($99 a year); the code is ready for it later.

Not asked, decided: no sync between phones for now (backups cover a new phone; the data is ready for sync later).

---

## 5. Costs that aren't obvious

- **What leaves the phone, said plainly:** with an AI key, each Coach question goes to the AI company of that key
  (Anthropic today) **together with a summary of the person's data** the Coach needs to answer: bodyweight and its
  trend, food totals, training and activity facts (`src/coach/facts.ts`, sent by `src/coach/send.ts`); the planned
  morning brief would send the same kind of summary, plus sleep and heart numbers once the watch syncs. A voice clip
  goes to Groq only if a Groq key is set; a backup goes to Drive only if he picks a Drive folder; a barcode goes to Open
  Food Facts. Without a key nothing about his health leaves the phone, and the raw watch data (minute-by-minute heart,
  sleep stages, routes) is never sent anywhere. This list goes into the privacy text.
- **No server.** Nothing here needs one. Health data, notifications, the background job and backups all stay on the
  phone. The Coach calls the AI straight from the phone with the person's own key, as today.
- **No paid accounts needed.** Health Connect, Google's Health Services on the watch, over-the-air updates (Expo's free
  plan covers 1,000 people a month), Open Food Facts and DTU's data are free. Building stays on his PC (Gunshot).
- **AI for the Coach acting on its own:** one cheap call a morning for the brief (Haiku about $0.0003 a reply, so cents
  a month) and one big call a week for the Sunday review (Opus, roughly $0.05 to $0.10 each). Paid from each person's
  own key; without a key the rule-written brief is free.
- **Speech:** Android's own recogniser is free. Groq's Whisper has a free tier; only with a key.
- **Only if wanted later:** Google Play listing ($25 once; not needed, the install link works), Apple developer
  account for iPhone friends ($99 a year, plus a Mac), Google's developer verification for installs outside the Play
  Store (Denmark from 2027; the free hobbyist account covers 20 phones). Samsung's own sensor and data kits are free to
  try but need Samsung's partner approval to give to friends, which is why the plan uses Google's instead.

---

## 6. Score and outside check

**Claude's harsh score: 7 of 10.** The inventory is checked against both codebases, Stage 1 reuses Java that already
worked on his phone and watch, nothing needs money or a server, and the threads don't share files.
**Biggest weakness:** the two things he asked about most, notifications that never miss and live watch data, depend on
Samsung's battery behaviour and on how fast Samsung Health hands data over. Neither can be proven on an emulator, only
on his phone and wrist. The plan meets that with a cheap test before each big build and with the old app's evidence,
but until his real phone shows ten good rests and one live-heart workout, those parts are likely, not certain.

### Outside check (GPT, `gpt-6.2-sol`, 6 Dec, one blind read of this plan and `docs/INVENTORY.md`)
**Its score: 6 of 10.** Its biggest weakness: no written contract between Android and the workout engine. A tap on
Done ✓ can arrive while the app's JavaScript is asleep or dead, late or twice, and must never tick the wrong set.

**Taken in** (the plan above already says so): the tap queue replayed through one engine path (2.1); the old app's
"allow while idle" alarm instead of the alarm-clock kind, plus tests for back-to-back rests in deep sleep, force-stop,
restart, Do Not Disturb and a revoked permission, all on a release build (2.1); Health Connect's change list for
edits and deletes, history counted from the first allow, a feature check for background reads, and a Samsung test
before writing back (2.2); no promise that the brief is ready before opening, rules first and AI wording only if it
reads better, and the Coach reading saved data instead of riding the job (2.3); Coach actions in batches by use
(2.5); a plain status row for permissions in Stage 1; a backup that can leave the phone; the Open Food Facts credit; a
plain list of what leaves the phone; the assembler owning the contracts between the threads.

**Where Claude disagrees:**
- *"Defer the watch app."* It is already conditional: built only if the one-workout test shows Health Connect can't
  give live heart rate. Omar asked for live workout data by name, so it stays in the plan as Stage 3.
- *"Defer over-the-air updates."* For Omar they remove the PC and cable from every update and they cost nothing; they
  stay in Stage 4, which is already after the phone plumbing.
- *"Prefer `SCHEDULE_EXACT_ALARM` because `USE_EXACT_ALARM` is restricted on the Play Store."* True for the Play Store;
  the app is installed outside it. The code checks the permission either way and falls back to an in-app rest.
- *"Resolve the old safety rules against 'no new rules'."* Settled by Omar on 1 Dec ("No safety focus"): the Coach keeps
  its rules as on main, and this plan adds none. Nothing to resolve here.

**Score after the review: 7 of 10 (Claude), GPT 6 before its points were taken in.** The weakness above stays the
honest one: only his phone and wrist can prove the rest timer never misses and the heart rate is live.
