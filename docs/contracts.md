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
| The workout journal | The running workout's ordered list of what happened, and the core's saved state | `src/contracts/journal.ts` (formats and the core's rules), `src/contracts/record.ts` (the engine records lines into history), `src/contracts/live.ts` (keeps the core in step with the open workout) | `src/contracts/examples/journal-cases.json` | `tests/contracts/journal.test.ts`, `record.test.ts`, `live.test.ts`, `core-traces.test.ts` |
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
- **Two owners.** `core`: the live workout (Start, Done, change the next set, +30, Skip, Pause, Resume, Undo, edit, Finish,
  the hand-over `workout.adopt`, and the phone's own three). The native core decides those when they are tapped outside Aven. `engine`: everything else, decided by today's tested Coach
  pipeline (validate, check against the data as it is, apply as one Undo-able action, verify by reading back).
- **One envelope for every request:** `requestId`, `command`, `params`, `source` (screen, lock, watch, coach, voice,
  system), `atWall`. Core commands also carry `workoutId`, `forRev` (the revision the button was drawn for) and
  `atMono` (time since the phone started).
- **The request id is the button.** Each drawn button gets its own id. A retry or a double tap of the same button
  gets the first answer again, never a second change. For engine commands the request id is the action id.
- All of the Coach's actions are in the list (a new Coach action that is missing fails to compile in the test).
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
  `owed` (alert owed), then `settled` once Android was asked to sound, or once it was too late and it was left quiet: more
  than 20 seconds past the end when it is found by accident, three minutes when its own alarm (or the service Android
  started again) came late. A rest handed over within 2 seconds of its end still rings: the app was a moment behind. `repair()` says what to do on every way back in: re-arm, end a rest nobody
  recorded, ask again, or stay quiet.
  The reminders after a missed rest are not lines: they change nothing in the workout, so the core keeps them to itself
  (`Core.remind`), tied to the revision; Finish on the last one is an ordinary `workout.finish` with `end: lastSet`.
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

### Who saves what (format 2, 22 Dec 2026)
The plan (2.2) made the core the only owner of a running workout, the app's screen included. **Built otherwise: history
first.** A lost or doubled set is the worst thing that can happen, and this way there is never a tap waiting on a second program.

- **Tapped in Aven:** saved in history first, as always (`src/engine/liveWorkout.ts`), with the engine's own Undo. Then the
  core gets the whole open workout with `workout.adopt`: every set in order, what is done, the rest, whether it is paused.
- **Tapped outside Aven** (lock screen, later the watch): the core decides and saves its line first. The app records the
  lines into history as soon as it runs, and **always before it tells the core anything**.
- So once the lines are in, history knows at least as much as the core, and handing it over whole can take nothing away. A
  hand-over that got lost is made good by the next one. A tap in the very moment of a hand-over makes it `stale`: the line
  is recorded and the workout handed over again.
- **What the app can't read never stands in the way** (24 Dec): a state it can't read keeps only which workout it is and
  where it stands (`readHeld`), enough to close it or hand it over anew. Logged sets are lines, not the state, so none is
  lost. A line it can't read (a newer Aven's) is kept, and only its own workout waits for it.
- **Never twice:** a set has one id, and a line fills in that set; it never adds one. Ticked on the lock screen and in Aven at
  once is one set, with what was typed in Aven. A line read twice is recorded once (`lastRecorded`, `highestLine`).
- **Taken out in Aven, done on the lock screen, in the same moment:** he did it, so the set and its exercise come back.
- A core that was wiped, or a phone with a restored backup, starts from history: `afterSeq` keeps its line numbers going up.
- **A line history can't take** (an older backup put back in the middle of a workout: the set isn't there) is kept in the core and
  noted in the problem log. It holds back its own workout while that is the open one, never another. Nothing repairs it by itself.
- **Swapped in Aven in the same moment as a Done on the lock screen:** the line says which exercise the set was done on
  (`exerciseId`). If the slot holds another one by then, the set gets a slot of its own for the old exercise, just before the new one.
  Ticked on the new exercise as well: he did both, so both are kept. The new exercise keeps the plan it got with the swap.
- **Swapping, adding, deleting, reordering, −15 and ticking out of order** need no command of their own: they reach the core
  as the list after the change. The lock screen itself can only do the next set, so its buttons stay simple.
- **A set the phone cannot log by itself** (no weight known yet) has an empty plan; the lock screen says "Open Aven".

What format 2 added: `workout.adopt`, `workout.pause`, `workout.resume`, `clock.moved`; `done` and `out` on a set, `paused`
and `clock` on the state, `lang` and `unit`. Format 1 lines are still read. An older core leaves a format 2 file alone.

**Clocks.** Each state keeps which start of the phone it belongs to and how far the wall clock was from the time since start.
When either changed (a restart, or the clock set by hand; another time zone changes neither), `clock.moved` puts every time in the state
right before anything else is decided. A restart keeps the rest's end by the wall clock; a clock set by hand keeps it by the
time since start, so the rest is as long as it was.
The line says which times the core had (`sets`, `paused`), because history may hold newer ones by then: a set he ticked in Aven
after the clock was set is right already and is left alone. Until that line is in history, a hand-over is refused as stale
(`clockSetAt`): its times would still be the old clock's.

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
3. **Undo walks back Done, set changes and edits**, one at a time. A Done keeps the rest it ended (`rest` in its undo entry, moved along by a pause, a restart and the clock), so Undo gives that back with a new alarm, or `settled` when its time is past. +30, Skip and Finish can't be undone from the
   workout (the time has passed); after Finish the engine's normal Undo works on history.
4. **Alarm tickets are `<workoutId>#<revision>`.** Never reused, since revisions only go up and workout ids are unique.
5. **The last set starts no rest.**
6. **The snapshot's running number is the engine's action counter**, not a separate counter: no extra write, can't drift.
7. **Today's number is kcal left** (kcal logged when no target is set). A guess until the home's look is settled.

## Open points for checkpoint 2

- **Phone restart: settled 22 Dec** by `clock.moved` (above).
- **Where the core keeps its journal and answers: settled**, its own SQLite file in the `:core` process (`Store.kt`).
  Lines and answers are cleared a week after their workout is closed and in history.
- **The Coach logging a set by words during a running workout: settled 22 Dec.** It keeps writing to the engine; the
  hand-over carries it to the lock screen like any other change in the app.
- **The engine working out an edit without saving: not needed** with history first.
- **Supersets: settled 24 Dec, without a new journal format.** The list handed over was already set by set in the order he
  does them, so two exercises in turn are a list that goes back and forth (A1, B1, A2, B2), each set with its own rest: none
  in the middle of a round. Only `workout.adopt` may bring such a list (`readSets(raw, handed)` in `journal.ts`, the same in
  `Rules.kt`), because history has the pair itself (`supersetGroup` on the slots) and takes nothing about it back from the
  core. `workout.edit` still refuses it. Old journals read as before.
- **One rest per exercise** (native session): history keeps the rest on the exercise, not on each set, so outside a
  hand-over the core refuses a list where sets of one exercise have different rests. A longer rest after one hard set needs history to
  keep a rest per set first.
- **The Coach's notice door** (plan 3.4) shares the core's store but is not one of these three contracts.

**A set the watch brings late** (30 Dec): the core writes `set.done`, `undo.last` or `workout.finish` for a workout that is over, or that isn't the one it holds, or whose next set is another by now, as the next line of that workout (`FromWrist.late`; not a request, so `decide()` and its cases are as before). Such a Done has no `rest` in its effect, so history leaves the rest alone. What history does with it when the workout was finished or thrown away: `docs/watch.md`, "Never dropped" (`tooLate` in `record.ts`). A core that no longer knows the workout numbers the line by the clock, above any number it can have used. **A set may also carry `last`** (30 Dec): the same set the last time he did the exercise, for the watch to show; nothing is worked out from it.

## Open points for the watch app (from the watch proving step on his watch, 9 Dec 2026)

Proven on his Galaxy Watch Ultra (Wear OS 6, One UI 8 Watch) with a throwaway test app; results, records and the test
app in `docs/native-app.md` "Stage 0, the watch proving step". What the real watch app must build in (built 30 Dec in `src/watch/`, how: `docs/watch.md`;
pulse is not in it):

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
