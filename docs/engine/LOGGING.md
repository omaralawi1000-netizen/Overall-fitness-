# Logging and fixing by hand

What any screen, the Coach or a widget calls to write or fix something, and to run a workout. No design here.
Code: `src/engine/log.ts` (weight, water, measurements, what is on a day), `src/engine/logActivity.ts` (sport),
`src/engine/logWorkout.ts` (workouts), `src/engine/when.ts` (the day and the time). Tests: `tests/engine/log.test.ts`,
`tests/engine/log-workout.test.ts`.

## How to call it
```ts
const c = { records: engine.allRecords(), now: Date.now(), tz: deviceTz(), lang };
const r = logWeight(c, { value: 94.4 });
if (r.ok) engine.run(r.action); else show(r.why); // r.field says which box
```
- Every function is pure and gives one action: one line in the history, one Undo (`engine.undo(action.id)`).
- `key: newId()`, made when the sheet opens, makes a double tap on Save save once. Leave it out for a "+ glass" button.
- `why` is a word, never a sentence: `future`, `badDay`, `badTime`, `badNumber`, `empty`, `missing`, `same` (nothing would
  change), `open` (still running), `measure`, `unknownExercise`, `name`. The screen writes the sentence.
- A fix or a delete made from records that have changed since comes back from `commit` as `failed` and writes nothing.
- In a fix, a field left out stays as it is and `null` takes it back to unknown.

## The rules
1. **Not said = not known.** The field is left out: never 0, never "skipped". "I wrestled" is a whole entry. So is "I
   trained on Tuesday", an exercise without sets, or 8 reps without a weight. `trainedSec(session)` and
   `activity.durationSec` are undefined when the length isn't known: say "length not logged", never "0 min".
2. **The day** is the person's, with their day start: at 04:00, Tuesday 01:30 is Monday's. Every screen's "today", its date and its plan follow the same day, the home too (23 Dec: at 01:19 it said the new day while Train and Food kept the old one).
   - Nothing said: now. With a length and no time, the day it began (90 minutes logged at 00:20 is the evening before).
   - A time without a day: the last time the clock said it.
   - A past day without a time: only the day is known. `at` is that day's noon so it sorts, and is **never shown as a
     time**: weigh-ins, water and measurements carry `dateOnly`; workouts and sport have no `startedAt` / `startAt`.
   - Nothing can be logged ahead of now, or before it is over.
   - A fix goes by the clock and the days of the place where it happened.
3. **A fix changes only what was fixed.** A new day keeps the clock time (also over a clock change) and moves the sets
   with it; a new start keeps the length. A length is time trained, so pauses inside it stay pauses. Weigh-ins, water and measurements moved to another day lose their time.
4. **Units**: what was typed is kept beside the stored kg or cm (`entered`); the default is the person's own unit.

## What there is
| | log | fix | remove |
|---|---|---|---|
| weight | `logWeight`; from Home's wheel `onTheScales`: a number set again within the hour puts the one before it right (one of his own, the same day) | `fixWeight` | `removeEntry` |
| water | `logWater` | `fixWater` | `removeEntry` |
| measurements, several at once | `logMeasurements` | `fixMeasurement` | `removeEntry` |
| a night, in hours | `logSleep` | `logSleep` again | `logSleep` with `null` |
| wrestling, run, any sport | `logActivity`, `logPractice` | `fixActivity` | `removeEntry` |
| a workout | `logWorkout` | `fixWorkout` | `deleteWorkout` |
| its exercises | `addExerciseTo` | `correctExercise` | `removeExerciseFrom` |
| its sets | `addSetTo` | `fixSet`, `markNotDone` | `removeSet` |

- `dayLog(records, day)`: everything of these on one day, for a day's page.
- `glasses(records)`: three amounts of water for one tap, his most used first (the first one is for a single button).
- `draftWorkout(records, { routineId, day })`: a sheet for a past day, each exercise with what was done the time before
  that day, ready to hand back as "same as last time" (not how hard it felt: that is new each time). A hint until it is taken.
- **The planned practice.** The home's sport card has the id `activity:<day>:<sport>`; `logPractice(c, id, details?)` logs
  exactly that, so its button must call this and not open Train, where nothing can be done. `plannedPractices(records,
  day)` says which are logged and what the last one was like.
- **The watch and the person logged the same practice**: `samePractice(records, activity)` finds the likely twin (same
  sport and day, times that overlap or start within 15 minutes; without a time, only a watch record and a typed one). Ask, then
  `addToActivity(c, watchId, details, typedId)` puts the effort, rounds and words on the watch's record. What the watch
  measured stays, and what the typed one already said comes along.
- `correctExercise` keeps the numbers, so it refuses an exercise that is counted another way (`measure`).

## A workout left open
One rule, `forgotten(records, session, now)` in `workout.ts`: two hours without a start, a ticked set, a pause or a
resume. (Two hours is Claude's choice, one number in the code.) Home, the Coach and the lock screen should all ask it. It closes nothing by itself.
`finishWorkout(c, id)` is what Finish should call: a forgotten workout ends at its last ticked set (16:00 to 16:50, not to
07:30 the next morning), any other ends now. A forgotten one with nothing ticked answers `empty`: offer to throw it away, or to say how long it was (`{ minutes: 45 }`, still one step and one Undo). An action made from records that have changed since comes back from `commit` as `failed` with nothing written: read the records again and ask once more.
A night already saved as training: `fixWorkout(c, id, { end: 'lastSet' })`.

## The running workout
One function per tap, in `src/engine/liveWorkout.ts` (tests `tests/engine/live-workout.test.ts`), called the same way as above.
**A new workout screen needs only these.** Nothing about the lock screen has to be called: it follows every saved change by itself.

| Tap | Call |
|---|---|
| tick a set, as shown or with typed numbers | `doneSet(c, setId, typed?)`; `best` says it is a new best; `empty` means ask for the numbers |
| untick; type numbers | `undoneSet(c, setId)`; `changeSet(c, setId, typed)`. From an open number pad `logNumbers(c, setId, typed)`: Done, or a correction when the set was logged on the lock screen meanwhile. The pad's own rules (which box, what a digit, a drag, a flick and + do) are `src/engine/pad.ts`; a box for a distance or a weight reads its text with `parseDecimal` ("0,125" is 0.125) |
| the rest to show | `restNow(records, session)`: none once every set is done. The history a set goes by when its exercise comes twice in a workout: `pastOf(past, blockOf(records, slot))` |
| add a set, take one out, warm-up or working | `moreSets(c, slotId)`, `dropSet(c, setId)`, `setKind(c, setId, type)` |
| add, swap, remove, move an exercise | `addExercise`, `swapExercise`, `removeExercise`, `moveExercise` |
| the exercise's rest time | `restTime(c, slotId, bySec)` |
| two exercises in turn, on and off | `pairExercise(c, slotId, on)`: this one with the next; the rest comes after the round |
| a note on the exercise | `noteExercise(c, slotId, text)`; `exerciseNotes(records, slotId)` gives today's and last time's |
| right after Done: "was that all of them?" | `justLogged(records, sessionId)` gives the set and up to three lower numbers of reps; the one he taps goes to `changeSet`. The sets after it follow, so the next Done is true too, and the next workout's weight stands on what he did |
| −15, +15, +30, Skip | `adjustRest(c, id, sec)`, `skipRest(c, id)` |
| pause, resume, rename, throw away | `pauseWorkout`, `resumeWorkout`, `renameWorkout`, `discardWorkout` |
| finish | `finishWorkout` in `logWorkout.ts`, as below |

The workout can change by itself while a screen shows it (a Done on the lock screen), so read it from the records, never from
what was tapped. The screen itself stays on while a workout runs: `useScreenOn(screenOnUntil(records, session))`, one line in the
screen, off again ten minutes after the last sign of him.

## Not here
- `logWorkout.ts` answers `open` for a workout that is still running: use the functions above.
- Moving a rotation on after a workout logged for a past day: that belongs to the plan.
- A running clock for a practice. Nothing keeps one alive today; only finished practices are logged.
