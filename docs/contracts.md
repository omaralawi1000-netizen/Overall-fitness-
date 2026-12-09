# The three shared contracts (DRAFT)

**Status: DRAFT, 6 Dec 2026.** Drafted in Stage 0, checkpoint 1 of `docs/MASTER-PLAN.md` (section 7). They stay draft
until the native session (thread "Prove the native core", on the PC) and the Coach thread sign them off at
checkpoint 2, after the rehearsals. Until then other threads may only build throwaway examples on them.

**Owner:** the thread "Draft the shared contracts". Nobody else edits these files; others ask (MASTER-PLAN.md section 13).

Where the plan and this file differ, the plan wins, except for the decisions listed below, which are this owner's
calls and wait for sign-off.

## What they are, in short

Three formats meet in the middle of the app. Every screen, the lock screen, the watch, the Coach and voice talk
through them, so they can never disagree.

| Contract | What it is | Code | Runnable examples | Tests |
|---|---|---|---|---|
| The command list | Every named change to his data, who decides it, its parameters, its Undo | `src/contracts/commands.ts`, `src/contracts/run.ts` | `src/contracts/examples/commands.json` | `tests/contracts/commands.test.ts` |
| The workout journal | The running workout's ordered list of what happened, and the core's saved state | `src/contracts/journal.ts` (formats and the core's rules), `src/contracts/record.ts` (the engine records lines into history) | `src/contracts/examples/journal-cases.json` | `tests/contracts/journal.test.ts`, `tests/contracts/record.test.ts` |
| The day snapshot | One small file about today, for the widget, the watch's idle screen and Coach notices | `src/contracts/snapshot.ts` | `src/contracts/examples/day-snapshot.json` | `tests/contracts/snapshot.test.ts` |

Shared: `src/contracts/format.ts` (every file carries `kind` and a `format` number; a newer side reads older files,
an older side that meets a newer file leaves it alone and says "update Aven"). Within one format, a field it doesn't
know is refused (`bad_value` for a set in a request), never carried along: a new field comes with a new format number.

The JSON example files are the part the Kotlin side runs too. The TypeScript in `src/contracts/` is the reference:
the Kotlin core must give the same answer on every case in `journal-cases.json` and accept or turn away the same
requests in `commands.json`.

## 1. The command list

- Every command has a name (`area.verb`, for example `set.done`, `water.log`), a plain description, an owner, its
  parameters with their ranges, how it is undone, and the surfaces allowed to send it.
- **Two owners.** `core`: the live workout (Start, Done, change the next set, +30, Skip, Undo, edit, Finish, and the
  rest timer's own two). The native core decides those. `engine`: everything else, decided by today's tested Coach
  pipeline (validate, check against the data as it is, apply as one Undo-able action, verify by reading back).
- **One envelope for every request:** `requestId`, `command`, `params`, `source` (screen, lock, watch, coach, voice,
  system), `atWall`. Core commands also carry `workoutId`, `forRev` (the revision the button was drawn for) and
  `atMono` (time since the phone started).
- **The request id is the button.** Each drawn button gets its own id. A retry or a double tap of the same button
  gets the first answer again, never a second change. For engine commands the request id is the action id.
- All 15 of the Coach's actions are in the list (a new Coach action that is missing fails to compile in the test).
  Until each has its own implementation they run through the Coach's pipeline (`run.ts`).

## 2. The workout journal

- **The core decides, once.** `decide(state, request)` accepts or refuses on the spot. An accepted request becomes one
  journal line, saved in one step with the core's new state. Refusals: `stale` (made for an old revision),
  `not_next`, `bad_value`, `nothing_to_log`, `nothing_to_undo`, `no_rest`, `old_ticket`, `not_due`, `finished`,
  `other_workout`, `already_running`, `no_workout`, `invalid`.
- **A line says what happened, fully,** so the engine never decides anything: the numbers a Done logged, the new
  plan after a change, the whole list after an edit, which line an Undo reverted, the rest after the line, the alarm
  to arm (before saving, beside the old one) and the one to cancel (after saving).
- **The core's state** (`CoreState`) is the only thing the lock screen, the wrist and the workout screen draw a
  running workout from: the sets, the rest (both clocks, its alarm ticket, its phase), the revision, the line number.
- **Rests.** Timed on the time-since-start clock; the wall clock is kept for after a restart. A rest that runs out is
  `owed` (alert owed), then `settled` once Android was asked to sound, or once it was too late (more than 20 seconds
  past the end) and it was left quiet. `repair()` says what to do on every way back in: re-arm, end a rest nobody
  recorded, ask again, or stay quiet.
- **The engine's side** (`record.ts`): lines are recorded in order as one action each, with the id
  `journal:<workoutId>:<seq>`. That saved action is the "recorded" mark: the engine asks its own database which lines
  it already has, so nothing extra sits on the workout record and his own Undo of a recorded change still works.
  Reading twice records nothing twice. A line that can't be recorded is parked with its reason, and every later line of that
  workout waits behind it; other workouts in the same batch carry on. A missing line stops its workout the same way.
  A recovery file restored on a clean install brings back history but not those journal actions, so the file also
  carries the last line its history holds for each workout (its cut-off), passed as `after`; recording carries on from
  there (from whichever is later, the cut-off or the saved actions).

The plan's worked examples (section 2.2's table) that belong to the core are cases in `journal-cases.json`: the
delete-versus-wrist-Done race both ways, +30 on a rest whose alarm is about to fire, two Done taps, Undo then an old
button, the wrist weight change then Done, Finish then anything. The engine-side ones (killed after Done but before
history, a blocked line, a gap) are in `record.test.ts`.

## 3. The day snapshot

- One file, `kind: "aven.day"`: the day, today's number, the brief (headline of at most 60 characters, cut at a word),
  the next thing to do with the action a tap starts, the workout he could start next, food, water and health.
- **Written to a spare file and swapped in whole.** Never over a newer one, never over a file from a newer Aven.
- **The running number** is the engine's own action counter as saved on disk when it was built, read in the same
  database read as the data, so a change still being saved is never in it. Then the time it was built for. More
  data wins; with the same data, the later build wins. So a background save that started before an app-open and
  finishes after it can't replace the app-open's snapshot, and a surface ignores one older than what it shows.
- **It never describes a running workout.** While the core runs one, every surface draws it from the core's state and
  ignores the snapshot's `next` and `workout`.

## Decisions made in this draft (wait for sign-off)

1. **The rest timer's own lines don't raise the revision.** The plan says every accepted line raises it. Then a Done
   tapped in the same second a rest ends would be refused as stale. `rest.alarm` and `rest.alerted` change no set, so
   they keep the revision (they still get a line number). Every other line raises it.
2. **"Skip" means skip the rest** (`rest.skip`). Removing a set is an edit.
3. **Undo walks back Done, set changes and edits**, one at a time. +30, Skip and Finish can't be undone from the
   workout (the time has passed); after Finish the engine's normal Undo works on history.
4. **Alarm tickets are `<workoutId>#<revision>`.** Never reused, since revisions only go up and workout ids are unique.
5. **The last set starts no rest.**
6. **The snapshot's running number is the engine's action counter**, not a separate counter: no extra write, can't drift.
7. **Today's number is kcal left** (kcal logged when no target is set). A guess until the home's look is settled.

## Open points for checkpoint 2

- **Phone restart** (native session): the time-since-start clock starts again, so `repair()` covers the same boot
  only. The restart path is designed with S1b and E7.
- **Where the core keeps its journal and answers** (native session): SQLite or files, the native side's choice; the
  JSON shapes here are the contract. Lines and answers are cleared a week after their workout is closed and in history.
- **The Coach logging a set by words during a running workout** (Coach thread): today `set.log` writes to the engine.
  While the core owns the workout it must become `set.done`, `set.adjust` or `workout.edit` sent to the core.
- **The engine working out an edit without saving** (plan 2.2): the core takes the whole resulting list; the helper
  that works it out from today's training functions is not written yet.
- **Supersets** (native session and Coach thread; they come back with the remake, stage 3). The format can hold them
  without breaking old journals. The list is already set by set, in the order he does them, and every set names its
  exercise (`slotId`), so a superset is just a list that alternates (A1, B1, A2, B2). History can already keep one:
  each exercise stays one slot with its sets in order, and the slots share the engine's `supersetGroup`. The change,
  when it lands: journal format 2 adds an optional `supersetGroup` on each set; the core then accepts a list that
  alternates only between exercises with the same group (still refused otherwise); recording sets `supersetGroup` on
  the slots and puts the slots in order of first appearance. Format 1 files stay valid as they are (they never
  alternate) and are read by the new core unchanged; an old core meeting a format 2 file says "update Aven" instead of
  misreading it (`readFormat`, already tested). Until then the core refuses a list that alternates.
- **One rest per exercise** (native session): history keeps the rest on the exercise, not on each set, so the core
  refuses a list where sets of one exercise have different rests. A longer rest after one hard set needs history to
  keep a rest per set first.
- **The Coach's notice door** (plan 3.4) shares the core's store but is not one of these three contracts.

## Open points for the watch app (from the watch proving step on his watch, 9 Dec 2026)

Proven on his Galaxy Watch Ultra (Wear OS 6, One UI 8 Watch) with a throwaway test app; results, records and the test
app in `docs/native-app.md` "Stage 0, the watch proving step". What the real watch app must build in:

- **Samsung can switch the watch app's notifications off by itself.** Two seconds after install the watch logged
  "AllowedList from phone has no dev.aven2.watchtest. So set as blocked state.": the phone's Galaxy Wearable keeps the
  list of watch apps allowed to notify, and a new app missing from it is blocked. The workout still runs and buzzes, but
  the countdown icon on the face (the Ongoing Activity) is gone. The watch app checks its notification permission at
  the start of every workout and, if it is off, says so in plain words with the way to turn it on; it never assumes.
- **A screen rebuilt after the process was killed replays its first launch.** Android rebuilds the screen from the
  request that first opened it, so a launch that carried a command (start a workout, log a set) runs again: in the test
  it started a new workout over the running one. Screens act on a launch's command only on a fresh launch, never on a
  rebuilt one (`savedInstanceState` present, or launched from history), and clear the command once used. This holds for
  the phone app's screens too.
- **Live heart rate during rests needs Health Services' 5-second mode** (`BatchingMode.HEART_RATE_5_SECONDS`, which his
  watch supports). By default nothing arrives while the wrist is down; it all comes in one batch when the screen wakes
  (250 readings in one go in the test). With the 5-second mode it arrived 2 s behind (7 s at worst). Battery cost not
  measured yet. Heart rate readings carry their own time since boot; the app keeps that time, not the arrival time.
- **Health Services keeps the exercise running when the app dies**: after a kill the app came back in 2 s and the
  readings had no gap. On restart the watch app re-attaches to its exercise instead of starting a new one.
- **Done on the wrist lives in the app (or a Tile), not on a notification**: Wear OS keeps a notification that carries an
  Ongoing Activity out of the notification list and shows it as the icon on the face; one tap on it opens the app.
- **Samsung's "Stop" in its "active in background" list doesn't end a workout held by an alarm**: the process dies, the
  alarm stays, and the rest-over still buzzes and brings the workout back. Whether a Stop there should end the workout
  is open (workout thread).
- **Alarm kinds on the watch**: both `clock` (setAlarmClock) and `idle` (setExactAndAllowWhileIdle) rang on time (13–44
  ms) with the wrist down and in forced deep idle, with the workout's foreground service running. The buzz uses the
  vibrator with alarm usage, so it plays whatever his notification settings are.
