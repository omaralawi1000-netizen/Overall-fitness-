# Aven 2 data model (engine E1a)

Plain words first, then the exact shape. Code: `src/engine/model.ts`. One person per phone, no accounts. Everything lives
on the phone in IndexedDB under the `a2` prefix (`a2.data`), never under `aven…` (old Aven's "Delete everything" wipes
those).

## 1. Every record carries the same envelope
Whatever it is (a set, a meal, a memory card), a record has:

| Field | Meaning |
|---|---|
| `id` | Unique. Made on the phone when the thing is created. Imported records use `old:<kind>:<old id>`, so a second import finds them. |
| `kind` | What it is (§3). |
| `v` | The schema version it was written with. |
| `at` | When it happened, in milliseconds since 1970 (UTC). |
| `tz` | The phone's time zone when it happened (`Europe/Copenhagen`). With `at` it gives the exact local time. |
| `day` | The day it belongs to (`2026-11-02`), worked out with the person's day start when logged, or chosen by them ("log into yesterday"). Changing the day start later never moves old records (only tonight's, §2). |
| `source` | Who made it: `tap`, `voice`, `coach`, `import`, `watch` or `system`. |
| `createdAt`, `updatedAt` | Bookkeeping times. |
| `rev` | Goes up by one on every change. |
| `deleted` | Present when deleted: `{ at, by }` (the action that deleted it). Deletes are soft: the record stays, hidden. |
| `stamp` | Which write made this state: that action's id, unique on every phone. A copy (restore, import) keeps the stamp of the state it copies. |
| `builtFrom` | For anything derived (a summary, a reminder, a Coach notice): the stamp of each fact it was built from. It is stale (rebuild it or don't show it) whenever any of those facts now has another stamp, is deleted, or is itself stale. Staleness is worked out, never stored (`src/engine/derived.ts`). |

**Units.** Every number field has one fixed unit, written in its name or in the table below: kg, g, ml, kcal, seconds,
metres, cm. Nothing is ever stored in lb, dl or minutes. When someone typed another unit, what they typed is kept beside
it as `entered: { value, unit }` ("180 lb"), so the app can show it back the way they said it.

**Missing is never zero.** A field that is absent means "not known": a nutrient a food doesn't list, a night the watch
didn't record, reps not typed yet. Sums over unknowns say "at least". No code fills a gap with 0.

## 2. Time
- `at` + `tz` is the truth; `day` is decided once, when the record is made.
- **Day start.** The person sets when their day starts (0–6 o'clock). With a 04:00 start, a snack at 01:30 belongs to
  yesterday (ported from old Aven's `dates.ts`/`derive.ts`, now time-zone aware).
- **Changing the day start** between midnight and the old or new start moves "today". What happened in those hours moves
  with it (food, water, weight, a workout with its sets), so nothing vanishes from the screen or sits in the future. A
  planned workout stays. A "day complete" mark follows its food only when none stays behind. Older days never move, and a
  record without a `day` gets the one it was shown on. Every screen reads a workout's day through `sessionDay`, which
  keeps the day decided at the time for a start before 06:00. Nothing is added or removed, and Undo puts the days back.
- **Logging into yesterday** the next morning sets `day` to yesterday and keeps `at` as the real time it was logged.
- **A past day without a time** (logged by hand): `at` is that day's noon, only so it sorts. It is never shown as a time.
  `dateOnly` marks it on weigh-ins, water and measurements; a workout or practice has no `startedAt` / `startAt`. Rules
  and functions: `docs/engine/LOGGING.md`.
- **Corrections recalculate.** Nothing stores a total that could go stale without saying so: day totals are computed from
  the records when asked; anything that is stored (a summary) lists its `builtFrom` and counts as stale when a source
  changes.
- **Timers** store end times, never a countdown (§5).

## 3. The kinds

### Training
**`session`**: one workout.
- `state`: `planned`, `active`, `paused`, `finished`, `abandoned` or `discarded` (plus `deleted` from the envelope).
  "Resumed" is the move from `paused` back to `active`; every move is kept in `events: [{ type, at }]` (`plan`, `start`,
  `pause`, `resume`, `finish`, `abandon`, `discard`), so the whole story is visible.
  - **abandoned**: left unfinished (the person stopped, or it sat untouched too long and they said so). What was done
    stays as history.
  - **discarded**: thrown away by the person. Hidden everywhere, never counted, never offered back on start-up. It comes
    back only through Undo on the discard action, which is visible in the history.
  - **deleted**: a finished workout removed later (soft).
- `name`, `routineId?`, `plannedDay?`, `startedAt?`, `endedAt?`, `pausedMs` (total paused so far), `pausedAt?`,
  `durationSec?` (how long, for one logged afterwards without a start; ask `trainedSec`, which is undefined when unknown).
- `rest`: the rest timer, or absent: `{ startedAt, endsAt, totalSec, afterSetId?, pausedLeftMs? }`.
- **Drafts**: a session that is `active` or `paused` is the draft. On start-up it is offered openly ("Workout in progress:
  resume, finish or discard"), never resumed silently, and nothing is filled in for sets that weren't ticked.

**`slot`**: one exercise in a session, in order. `sessionId`, `exerciseId`, `order`, `note?`, `restSec?`, `supersetGroup?`.

**`set`**: one set. `sessionId`, `slotId`, `order`, `type` (`warmup` or `working`).
- `planned?`: what the plan asked for: `{ reps?, repMin?, repMax?, kg?, durationSec?, distanceM? }`.
- `done?`: what really happened, present only after the tick: `{ reps?, kg?, durationSec?, distanceM?, rpe?, rir?, at }`.
- `skipped?`: `true` when skipped on purpose.
- Planned and done are separate on purpose: "planned 8 × 80, did 6 × 80" stays true forever.

Sets and slots are their own records (not a list inside the session) so that each tick is its own small change: undoing
set 2 can never touch set 3.

**`exercise`**: a custom exercise. The built-in catalogue (about 120, English and Danish names, ids kept from old Aven)
is code, not data. Every exercise has `family` (the movement, e.g. `bench-press`) and `variant` (equipment, grip, angle,
range of motion). **A variation is a separate exercise with its own id**: incline dumbbell press, machine press and barbell
bench are three exercises in one family. Records, plateaus and progress compare only the same id; the family is only for
"swap for" and grouping.

**`activity`**: anything that isn't a lifting workout, including **sport sessions**. `type`: `wrestling`, `run`, `walk`,
`cycle`, `swim`, `row`, `hike`, `mobility`, `other`. Wrestling is the first sport, not a special case. `durationSec?`
(absent = not known), `startAt?`, `distanceM?`, `rounds?`, `intensity?` (1 easy, 2 hard, 3 max), `kcal?` (watch, shown only, never added to
food), `avgHr?`, `maxHr?`, `note?`, `name?`, `hcId?` (Health Connect's own id for a watch activity; it stays put when old Aven
re-syncs and hands out new ids, so a later backup can be matched to what is already here), `plannedAs?` (the planned practice it was logged as, so of two runs on
one day the one that was tapped is done), `app?` (which app wrote it), `changedByHand?` (the person changed a watch activity: the sync leaves it alone) and
`notSame?` (ids the person said are a different practice).

**`routine`** and **`plan`**: the plan. A routine is `{ name, items: [{ id, exerciseId, warmupSets, workingSets, repMin,
repMax, restSec, supersetGroup?, note? }] }`. The plan is one record (`id: plan`) with the weekly days, rotation, one-off
moves and sport days (old Aven's `Schedule`). A multi-step plan edit is one action, so it lands whole or not at all.
Added 22 Dec, all optional, so older data reads as before (rules in `docs/week.md`): on a routine `basedOn` (a one-day copy,
with `oneOff`, of that routine); on the plan `extras` (`{ id, date, routineId | activity, time?, originDate? }`, a session
on one date beside the planned one, or a sport moved there), `sportOff` (`{ date, type }`), `sportTimes` (weekday → sport →
"17:00"), `pauses` (`{ id, from, to?, reason? }`), `notTrained` (days they said they didn't train), `apart` (ids of what was done on a
day before something else was planned for it), `earlier` (the repeating
week and its sport times as they were up to a day) and `rotation.since` (`pointer` is the next one as of then).

### Food and body
**`food`**: one logged food.
- `name`, `meal` (breakfast, lunch, dinner, snacks or the person's own).
- `foodRef?`: which food in a library it came from, when one did.
- `dataSource`: where the numbers came from: `reference` (built-in list), `off` (Open Food Facts), `custom`, `recipe`,
  `quick` (typed calories), `estimate` (an AI or a typical portion).
- `portion`: what was said: `{ amount, unit: 'g' | 'ml' | 'piece' | 'portion', label?, countWord? }`. "2 æg" stays 2
  pieces; "et glas mælk" is 1 glass.
- `grams?` or `ml?`: the amount in the food's own basis, only when known. 1 ml is never assumed to be 1 g: ml becomes g
  only with a known density.
- `state?`: `raw`, `cooked` or `dry`.
- `estimated`: `true` whenever the amount or the numbers are not verified (a typical portion, "one banana" dictated, an
  AI estimate).
- `nutrients`: `{ kcal?, protein?, carbs?, fat?, fibre?, sugar?, satFat?, sodium? }` for this entry. Any key may be
  missing = unknown.

**`foodItem`**: a food of your own, kept to search and log again. `type`:
- `own`: a food you added. `name`, `basis` (g or ml), `per100`, `portions?` (`[{ label, amount }]`), `brand?`,
  `barcode?`, `density?`.
- `recipe`: a dish. `parts` (the ingredients), `servings`, `cookedGrams?` (weighed after cooking; otherwise the
  ingredients' grams added up). Its numbers per 100 g are worked out from the parts, never stored twice.
- `meal`: foods eaten together, logged in one go. `parts`.
- A part is like a logged food: `{ name, foodRef?, dataSource, brand?, portion, grams?, ml?, estimated?, nutrients }`,
  numbers for that amount copied in. Plus `words?` (other names) and `note?`. Code: `src/food/items.ts`.

**`dayNote`** (`id: day:<day>`): what is known about a day as a whole. `foodComplete?: true` only when the person (or the
Coach, with their yes) says the day's log is complete. **A day with food logged is not assumed to be a complete day**;
averages skip days not marked complete, or say they're partial.

**`water`**: `ml`. **`bodyweight`**: `kg` (+ `entered` when typed in lb; `hcId?` and `app?` when it came from Health Connect). **`measurement`**: `part` (waist, chest, hips,
arm, thigh, neck), `cm` (+ `entered` when typed in inches). All three: `dateOnly?` when only the day is known.

### The day around it
**`reminder`**: something he asked to be reminded of. `text`, and either `when` ("2026-12-30T17:00", the phone's own clock, wherever he is) with
`days?` (weekdays, every week from then on), or `after?` (`{ what: 'workout' | a sport, min, every?, ends? }`). `train?`: not a reminder but the time he trains
that one day. What the phone is to say is worked out from these (`src/engine/reminders.ts`), never stored.
**`onPhone`**: what Aven put in the phone's calendar or clock. `what` (`event`, `alarm`), `title`, `start`, `end`, `place?`, `days?`, `off?`; for an event it didn't
make also `eventId` and `was`, so Undo can put it back. Which event it is on this phone stays out of backups (`src/engine/phone.ts`).
**`lesson`**: his no to something the app learned by itself (`docs/learning.md`). `about` (only `meal` so far), `meal` (which one of the day), `foods` (what they are called by, `food/recent.ts` `keyOf`), `name`, `no` (`now`: until he had it twice again, `ever`). A food logged from the app's offer carries `picked` (`three` or `named`); a copy of it doesn't.

### Health
**`sleep`**: one night or nap. `start`, `end` (ms), `minutes?`, `deepMin?`, `remMin?`, `lightMin?`, `awakeMin?`,
`stageList?` (the stages in order: `stage` awake, light, deep, rem or asleep, `at` ms, `min`), `avgHr?` (average heart rate
asleep, only from enough readings; rules in `docs/health.md`), `heart?` (the night's pulse in one list: the average of every five minutes from `start`, empty where nothing was read), `hcId?` (Health
Connect's own id), `app?` (which app wrote it) and `arrivedAt?` (when Aven first saw it).
**`healthDay`** (`id: health:<day>`): the watch's numbers for a day, every one optional: `steps?`, `activeKcal?`,
`restHr?`, `hrv?`, `spo2?`, `respRate?`, `vo2max?`, `bodyFat?`, and so on. `sleepMin?` with `sleepSaid?: true` is a night the
person wrote down or told the Coach (`logSleep`), and wins; the watch's nights are `sleep` records and never touch it.
`napOwnMin?` a nap they typed; `sleepWas?` the night old Aven had for that day, kept so that it comes back when a typed one is taken away; `stepsAt?` the count at each reading (`[minute of the day, steps]`). A missing night or number is simply absent.

### The Coach (shapes now, used in the Coach phase)
**`memory`**: one memory card (COACH.md §1, with the §11 fixes).
- `text` (the person's words), `topic`: `about`, `goal`, `promise`, `preference`, `health`, `life`.
- `scope`: `standing` (true until changed) or `oneOff` (true for one occasion: "finish early Tuesday" never replaces the
  standing schedule).
- `validFrom` (day), `validUntil?` (day; temporary things end by themselves), `lastSeen` (when it was last confirmed
  by data or by the person), `reviewAt?`.
- `origin`: `said` (they told it), `agreed` (they said yes to it), `learned` (computed from data, shown apart).
- `exerciseIds?` (a sore shoulder shows next to the lifts it touches), `goal?` (numbers and pace, old Aven's `GoalPlan`;
  `weekly?` = the target is so many sessions a week: `lifting`, `sport` or `any`), `focus?` (one thing picked in the weekly
  review for the week that starts on `week`: `kind`, `target`, and the lift, muscle or goal it is about; see
  `docs/progress-numbers.md`), `was?` (earlier wordings, newest first).

**`coachItem`**: one thing on the Coach's ladder. `stage`: `observation` → `recommendation` → `proposal` → `accepted`
or `undone` (plus `dismissed` and `expired`, so silence and "no" are learned from too). `text`, `builtFrom` (the facts
behind it), `expiresAt` (a stale notice is never shown), `actionId?` (the change it made when accepted, so Undo is the
real Undo).

### Settings
**`settings`** (one record, `id: settings`): `language` (`en`, `da`), `dayStartHour` (0–6), `weekStart` (0 Sunday, 1
Monday), display units (`kg`/`lb`, `km`/`mi`, `cm`/`in`), `restDefaultSec`, food targets (`kcal?`, `protein?`, …,
`waterMl`), `targetsWas?` (what a target was until which day, `src/engine/target-days.ts`), `name?`, and `body?` (`birthYear`, `sex`, `heightCm`, `goalWeightKg`; all optional). Keys for AI services are never in data, backups or logs: they live in their own storage key (`a2.keys`, later).

Every setting is changed through one table, `src/engine/settings.ts` (`SETTINGS`: allowed values and labels), by
`changeSetting` and `undoSetting`, so a settings screen and the Coach share the same rules. Units only change how a number
is shown and typed; stored kg, m and cm never change. Undoing one unit or one target leaves the others alone.
Not settings yet, added with the feature that reads them: bar and plates, keep screen on, effort scale, rest sound and
vibration, meal names, quick water amounts, allowed notifications and quiet hours, reduced motion, a Coach spend limit.
An exercise's own rest, weight step and notes are not settings: they need their own record.
An import from old Aven and a restore put settings together one by one (§7, §8), so a setting picked here is never lost to
a default, nor the other way round.
Known limit: after a day-start change that moved tonight's entries, Undo of one of those entries' own logging says it
was changed since (undo the setting first, or delete the entry).

## 4. Every change goes through one action log
- An **action** is one thing the person (or the Coach, or an import) did: `{ id, at, tz, source, type, label, changes,
  undoes?, undoneBy?, group?, seq?, saved?, addsOnly?, old?, auto?, picked?, dated? }` (the last six only on imports and restores, §8). `label` is plain words ("Ticked set 2 of Bench press: 8 × 80 kg").
- **Order**: by time, then `seq` (a counter saved with each action in its own transaction), then id. So two actions in
  the same millisecond keep the order they were saved in, and "undo the last one" is always the last one.
- `changes` lists every record it touched, with only the fields that changed: `before` and `after`. A new record has no
  `before`; a deleted one gets `deleted` in `after`.
- **The records and the action are written in the same database transaction.** Either both land or neither does, so the
  history can never disagree with the data. A multi-step change (a plan edit, a restore, an import) is one action, so it
  lands whole or not at all.
- **Exactly once.** The action id is made at the moment of the tap. Writing the same action id twice is a no-op, whether
  the second comes from a reload, a retry or another tab (IndexedDB runs write transactions one at a time across tabs).
  A double tap makes two actions, but a tick sets fields to a value instead of adding to them, so the second tick changes
  nothing and records nothing. Creating a record whose id already exists is refused.
- **Undo reverses only its own change.** Undo checks that every field it would put back still holds the action's
  `after` value. If anything newer changed one of them, Undo stops and lists what changed ("set 2 was edited after
  this"), instead of overwriting newer work. Undoing a creation also stops if a field was added since (a set created by
  "start workout" and then ticked). Nor may it hide or misname what he added
  himself (24 Dec): a workout or exercise he has done a set of his own in since stays, with only that set, while the rest is taken back;
  a swap he has done a set on since, an own exercise or a routine in use, and a redo that would do either are refused whole
  (`neededSince`, `doneOnSwapped`). The app's note says so when an Undo is refused. Undo is itself an action, so it can be undone too. Nothing ever restores an
  old whole-state copy over newer edits.
- **Deleting or changing a fact invalidates what was built on it.** Every write gives a record a new `stamp` (the
  action's id), also an Undo; a restore or import keeps the stamp of the state it copies. A derived record is stale
  whenever a fact's stamp differs from the one in its `builtFrom`. Stamps are unique across phones, so two phones that
  each edited a fact can never look alike (revision counters could). Because nothing stores "stale", no mix of
  changes, Undos and restores can make an old value look fresh: only building it again from the facts as they are now
  does. Undoing a recount puts back the old `builtFrom`, so the old value is stale again.
- **Saving shows its true state.** A change is shown at once as **pending** (the tap is never blocked), becomes
  **saved** only after the database confirms the transaction, and becomes **failed** (kept, with Retry) if the write
  fails, for example a full disk. "Saved" is never shown early.

- **The same is never written down twice** (27 Dec 2026, `packed.ts`). A record that comes back was saved whole, before and
  after, though only `deleted` differed: with 1,422 records each restore added about 0.8 MB to the history for ever. Now an
  action points at the earlier one that already says it (`as`), and changes next to each other that are alike are one line with a
  list of ids. Only what the engine saves and the backup file look like that; every read gives back the very actions, so Undo and
  imports work on what they always did. In, Undo, in, Undo, back: 0.8 to 1.0 MB instead of 2.9. A history from before stays as it is.
- **Undo of a whole file asks first** (`backupFile.ts` `askTakeBack`, "Take back 1,422 records?"), with what goes back to how it was and
  what stays. Afterwards "Put it back" is one tap (`putBackIn`), for a week, until another file comes in. What was logged or changed since
  stays both ways, and so does what it needs. The Coach's conversation goes and comes along (`talkBack`).

## 5. Timers
- The rest timer stores `endsAt` (a clock time), not "seconds left". What the screen shows is always `endsAt − now`, so
  a reload, a locked phone or a slow frame resumes at the right number and the first frame never jumps.
- Pausing the workout pauses the rest: `pausedLeftMs` is kept, and resuming sets a new `endsAt`. −15 / +15 / Skip
  change `endsAt`.
- Workout time is `now − startedAt − pausedMs` (minus the current pause), as in old Aven.
- **No app update in the middle of a workout.** `updateAllowed()` says no while a session is `active` or `paused`, or
  while a save is pending. The service worker will ask it before switching versions (app-shell phase).

## 6. Storage
- **Database `a2.data`**, stores: `records`, `actions`, `meta` (schema version, persistence answer), `snapshots`
  (last-known-good copies).
- **Persistent storage** is asked for once there is real data (Chrome grants installed apps without a prompt).
- **Full disk**: a write that fails with a quota error leaves nothing half-written (the transaction is rolled back), the
  action shows as failed with the reason, and the person is told to export a backup. On the phone (SQLite) a full disk
  can roll the transaction back by itself; nothing more is sent after the first failure, so nothing lands on its own.
- **Crash-safe**: everything that must land together is one transaction.
- **Isolation**: Aven 2 reads and writes only `a2…` names. Its "delete everything" removes only `a2` storage. Old Aven's
  "Delete everything" (keys starting with `aven`, its databases `aven-photos`, `aven-chat`, its watch store) and Aven
  Beta's copy (`aven…` → `beta:…`) can't touch `a2`: tests replay their exact rules. Aven 2's offline cache and service
  worker (app-shell phase) live under `/Overall-fitness-/` with cache names starting `a2-`, apart from old Aven's
  `/The-new-Claude-gym-app/`.

### Speed as the data grows (14 Dec 2026)
Decided by the coordinator under Omar's "decide routine things yourself"; found by the back-end review
(`docs/research/backend-gaps-2026-12-14.md`, gap 2). Each everyday step reads only what it needs:
- **Open** reads every record (the app keeps them in memory) and only the newest actions the history list shows (300),
  never the whole action log. Ties at the cut-off moment are all read, so the list is exactly what reading everything gives.
- **A tick on the screen** already read only its own records (1 ms at any size).
- **A line from the lock screen or the watch** (recorded when the app opens or comes back) reads only its workout: the
  session, its slots and sets, and the line's set (`opsFromWorkout`; `contracts/record.ts`). On SQLite an index on the
  workout id is read out of the saved JSON by SQLite itself (`records_session`, an expression index): nothing saved
  changes, SQLite keeps it current on every write (older app versions' too), and a SQLite without JSON falls back to
  reading all records. On IndexedDB (the web) it reads the slots and sets by the existing `kind` index.
- **Undo** puts only what it changed into memory instead of reading everything again.
- **The Coach** catches up with `refresh()`: one read of the saving-order number (`meta.actionSeq`, raised by every
  change); everything is read again only when another copy of the app saved something in between. A write that finds
  the number skipped (another copy saved first) reads everything again too.
- Nothing about the stored data changed: an existing install and every old backup open as before (tests below).

Measured (`AVEN_BENCH=1 npx vitest run tests/engine/scale.test.ts`, PC, SQLite on disk; Omar had 2,126 records on
14 Dec). Before → after, in ms:

| History | Open | Undo | Lock-screen workout (8 lines) | Coach catch-up (twice a message) |
|---|---|---|---|---|
| 1× (2,067 records, 1,911 actions) | 11 → 5 | 14 → 1 | 91 → 5 | 8 → 0.1 |
| 10× (21,306 / 19,698) | 158 → 54 | 155 → 1 | 1,236 → 5 | 122 → 0.1 |
| 50× (106,212 / 98,196) | 913 → 450 | 1,033 → 1 | 6,755 → 5 | 789 → 0.1 |

The first open after this update builds the index once (18 ms at 10×, 92 ms at 50×). The phone is slower than the PC
(Hermes, expo-sqlite); not measured there. Still growing with history: open (every record is read and kept in memory),
the Coach's fact sheet (`buildFacts`, 47 ms at 10×, per message, while the answer is awaited anyway), the daily backup
(builds the whole file once a day), an import or restore. Guarded by `tests/engine/scale.test.ts`: the rows an
everyday step reads are counted and must not grow with history.

## 7. Schema versions, migrations and backups
- The database and every backup record their schema version. Migrations are plain functions from version n to n+1:
  no clock, no randomness, so running them twice gives the same result. Before any migration (and before a restore or an
  import) a **last-known-good copy** of everything is saved in `snapshots`.
- A database written by a newer version opens **read-only** in an older version: it never writes over data it doesn't
  understand. Every write checks the stored version inside its own transaction, so an older copy that was already open
  (another tab, while the newer one migrated) stops before its next write, snapshots, restores, imports and its own
  migration included.
- **Backup file** (`a2-backup`): `{ app: 'a2-backup', format: 1, schema, exportedAt, counts, records, actions, checksum }`.
  The checksum is SHA-256 over the content, so a damaged or cut-off file is caught before anything is touched. Records
  and actions are read in one transaction, so a save landing meanwhile is either wholly in the file or not at all.
- **A file with a packed history** (§4) says `schema: 2`, though its records are schema 1: an app from before 27 Dec 2026 then says "made by a
  newer Aven 2" instead of misreading it. A file with nothing to pack still says 1 and reads everywhere. The checksum is of the
  unpacked content. **The next real schema is 3.** Known limit: a web page of an older version left open beside a newer one can't show the packed changes in its history.
- **Restore** reads the file and shows a preview first ("found 214 workouts, 1,302 foods; 12 newer than on this phone"),
  then offers **merge** (same id: what a person changed beats what an import only copied, however late that import was; something changed on both phones since it was imported goes to the later change, whole, and the preview names it; of two copies the later read of old Aven counts; otherwise the newer `updatedAt` wins; listed; something deleted on the phone stays deleted) or
  **replace** (the phone becomes the backup). Either one is a single action with Undo, after a last-known-good copy. A
  damaged file, a wrong file or a half-finished restore changes nothing.
- **Settings and the week in a merge** (22 Dec 2026). A new phone makes both records at once, so by date alone its empty ones
  beat the file's. Now each setting is decided by itself: one that only one side really set wins (picked by hand, or not
  the default); one both set goes to the later pick. A week with nothing in it loses to one with something. The preview
  names what comes in and what was kept.
- A restore also carries along what old Aven last said (`Action.old`, `saved`) and which settings were picked by hand (`picked`) and when each last changed (`dated`), so importing from old Aven on the new phone
  still knows which changes are the person's own.
- **Known limit of a merge**: a record changed on both phones is taken whole from the phone that changed it last, so the other
  phone's change to it is lost. For one that came from old Aven the preview says so; for one made in this app it can't tell. One phone is the owner.

### A backup after the first talk (25 Dec 2026; `mergeOld.ts` `onlyTalk`, `madeWay`)
Somebody with a backup can talk with the Coach first. Then the talk's week, calories and goal are minutes old and would beat
the file's by date. So as long as this phone has **only talked** the file wins, for an Aven 2 backup and an old Aven file alike:
- *Only talked:* no workout or food here, and no water, weigh-in or activity logged by hand (one told to the Coach, or read from the watch, doesn't count).
- *What makes way:* the week and every setting that only `coach.*` actions ever wrote, where the file has one of its own. With the
  week go its workouts; with a goal in the file, the talk's goal; with calories or protein, "leave food alone" and the day the Coach would look at them again.
- *What stays:* all of it where the file says nothing, notes, a weigh-in, and whatever the person changed by hand since.
- *The conversation* (`src/coach/history.ts` `talkIn`, `talkBack`): the file's comes in, the first talk goes to the old chats and its questions
  are not asked again. Undo brings the talk back, unless they have written in the other one since.
The preview names what goes. All of it is in the one action of the restore, so one Undo takes it back.

## 8. Import from old Aven
- **Sources**: old Aven's backup file, or the one-tap copy, which reads old Aven's saved data (`aven.v1`) on the same site.
  Both only read; nothing is ever written to an `aven…` key or database.
- **Dry run first**: a report of what would come over, what is skipped and why, before anything is written. It compares
  with what is saved, not with the screen (which can show a change that then fails to save); the write decides again.
- **What comes over**: workouts (sessions → session, slot and set records; ticked sets become `done`, the routine's targets
  become `planned`), custom exercises, routines and the plan, logged food (with its frozen numbers, estimate flag, quick
  entries), own foods, recipes and saved meals (→ `foodItem`; logged foods that came from one point at it), water, bodyweight, measurements, activities (wrestling and the rest), steps and health days, memory notes
  (→ memory cards, goals kept), and settings (language, day start, week start, units, rest, targets, the calorie goals he had before as `targetsWas`, and his own weight jump per exercise as `weightSteps`).
  What he wrote on a day in old Aven's Food menu comes as a day note (24 Dec), which the Coach reads when it looks back, and food in a meal of his own
  keeps that meal's name. Left behind, and the report says so: favourite foods, body water, bone and temperature, and the list of watch workouts he
  deleted (`hcGone`: the reader for the watch should ask for it, or they come back).
  Stairs, warm-ups and recovery come over as what they are; earlier imports, which filed them under "other", are corrected.
- **Skipped, with the reason in the report**: a workout still running in old Aven ("finish it there first"),
  remembered dictation choices (they come with the Food phase; importing again then adds them without duplicates), heavy-day catch-ups (Coach phase), weekly
  reviews, progress photos and the Coach chat archive (Progress and Coach phases), and demo data.
- **Never duplicates**: ids come from the old ids. A record already here is brought up to date (next section); one the person deleted here stays
  deleted; one an Undo took back (Undo of the import itself) comes back when the person imports again. The automatic
  import on every open (Coach page) leaves an Undo alone. Old Aven makes every id unique; if a hand-edited file repeats
  a set id within a workout, the repeat gets its exercise in the id and the first keeps the plain id.
- **One action**: the whole import is one action, so one Undo takes it all back (records edited since are listed and
  left alone unless the person says otherwise). Undo of an import or a restore also leaves what something newer needs: the
  whole workout when a set was added to it, an exercise a routine made since uses, a routine that is on the plan
  (`plan.ts` `heldBack`). The plain `engine.undo` stops and changes nothing then; `undoBringIn` (`backupFile.ts`) takes back
  the rest and says what stayed. **Screens should call `undoBringIn`** (the data card still calls `engine.undo`).
- Old records keep their own day; their time zone is the phone's at import time (old Aven didn't store one).

### Importing again (22 Dec 2026; `mergeOld.ts`, `importOld.ts` `decide`)
Old Aven stays the daily app until the switch, so every later import brings this phone up to date. For each value there are
three versions: what old Aven said at the last import, what is here now, and what old Aven says now.

| Changed since the last import | What happens |
|---|---|
| only in old Aven | it comes in |
| only here | yours stays, nothing is said |
| in both | yours stays, and the report says what old Aven has. Said once, not again at every import |
| deleted here | stays deleted, also when old Aven changed it since (the report says so) |
| deleted in old Aven, untouched here | goes here too, and Undo brings it back |
| deleted in old Aven, but changed or used here | stays, and the report says so. A workout goes or stays whole |

- **What old Aven said last time** is read back from the import actions in the log, so imports made before this existed count
  too. An import notes on its action only what its changes don't already say (`old`), and when the data was saved
  (`saved`, from–to, because a file without a date is only known to be at least as new as the newest thing in it). An import that
  changes nothing leaves a hidden `import.checked` entry, so a conflict is said once. What the import that runs by itself reads
  is marked `auto`: it never brings back what he took back with Undo, one he starts does.
- Values that only make sense together are one value: a food's amount and its numbers, a set's weight and reps, a rep range,
  the rotation's order and whose turn it is. The rest goes field by field: each setting, each weekday, each date, each
  exercise in a routine and each number of it. Fields only Aven 2 has are never touched.
- A new week from old Aven keeps the old one for the days before today (`week.ts` `importedWeek`). A plan day isn't pointed at
  a routine that was deleted here.
- **An older file than the last one** only adds what isn't here (`addsOnly`). When it can't be told which is newer, it is treated the same way and said.
  What such a file added is noted as gone from old Aven, so the next new file neither deletes it nor looks like old Aven started over
  (his phone's order: the small 3 Dec file, the big 2 Nov one, then a fresh one).
- **Never read as deleted**: a list that is missing or damaged, a damaged or still running workout, and the
  Coach's memory once old Aven's list has been full (it then drops its oldest itself). More than 5 and over 20% of a list
  gone at once is kept, and said. More than half of everything gone means old Aven was set up from new: only new things come in, and that is said once,
  with one line naming the settings, week and routines that differ there. A setting changed there after that is said again, not taken: whose it is can't be told.
- **Today's steps**: a health day's numbers follow the later file, so the half day of an earlier export is filled up.
- **Power lost halfway**: it is one transaction, so nothing is written, and the same file can be brought in again.
- The report (`said`) and the write come from the same function; the write runs it again inside its transaction, so a change
  made after the preview counts, and what it says afterwards is what it did.
- The import that runs by itself (Coach page) keeps at most one last-known-good copy a day, so it doesn't push out older ones.
- **What hangs together stays together**: a set done here keeps the exercise it was done under when old Aven swaps that exercise, and
  follows its workout to another day. A restore never deletes a workout, exercise or routine that something on this phone still uses.
- **Known limits**: a routine or week brought in by a restore made before 22 Dec, then changed here, counts as yours whole. Past days
  move for a new day start only when the file brings it here, not the other way round. A week set and cleared again before old Aven
  first came in may be filled by it (said, and Undo takes it back). Once old Aven's memory list has been full (60 cards), an import
  never deletes a card here.
- Tests: `tests/engine/reimport.test.ts` and `reimport-edges.test.ts` (each row above, imports from before this, new phones, power loss, random histories
  in both apps), also on SQLite. `tests/engine/real-old-files.test.ts` reads Omar's real files on the PC where
  they are, and prints counts only: 2 Nov then 3 Dec went in whole on 22 Dec, with nothing damaged and Undo exact.
