# The week, routines and the starter plan

How planning behaves, in plain words. Logic only: no screen uses the new parts yet, so any design can call them.
Code: `src/engine/week.ts` (the week), `week-words.ts` (what a change will do, as a sentence), `routines.ts`,
`own-exercises.ts`, `starter.ts`. Tests: `tests/engine/week.test.ts` and `routines.test.ts`.

## How to call it
- Every change is one function that takes the records and answers `{ ok: true, type, label, ops }`, ready for
  `engine.run` or `engine.commit`, or `{ ok: false, why }`. One change is one action, so it has one Undo.
- To show a change before the tap: read the week from `after(records, change)`, or say it with
  `consequence(records, change, today)` ("Pull moves to Friday", in English and Danish). Neither saves anything.
- `weekPlan`, `dayPlan`, `notLogged` and `whichOne` read. Home, the Coach and the numbers use the same answer.

## A day
- A day has at most one main workout, any number of extra sessions, and its sports. Each is done on its own: a run in the
  morning does not tick off Pull. Of two runs planned on one day, the one done is the one nearest in time.
- `state` says the day in one word: `now`, `planned` (something is still ahead), `done`, `other` (trained, but not what
  was planned), `off` (they said they didn't train), `notLogged`, or why it is free: `rest`, `open` (a flexible
  rotation, any day will do), `paused` (a break), `none` (no plan at all, which is not a rest day).
- **Nothing logged is unknown, never missed.** `didNotTrain` answers it, and nothing asks about that day again. A workout
  logged later wins over it.
- Before the plan was made there was no plan, so nothing is ever open on those days. Changing the repeating week never
  changes what earlier weeks had (`earlier` on the plan), and a routine deleted later is still in the weeks that had it.
- One done within three days of its day, or later that week (Monday's Pull on Tuesday), is not asked about. Each workout
  answers for one planned day; `caughtUp` says which.
- One done before something else was added or moved to that same day (Push in the morning, Legs added for the afternoon)
  doesn't settle the new one: it stays logged, and the new one is still to do (`apart` on the plan).
- A walk is listed and leaves a rest day a rest day.

## Moving, once or every week
- **Once** changes two dates. The next weeks are as always. Moving it back leaves no trace.
- A day that has a workout answers `taken` with the choices: swap, both, replace. One whose day has passed can't be
  swapped, because nothing can go to a day that is over.
- A sport shares its day with a workout unless `swap` is asked for; then the two days trade workouts (wrestling moved from
  Tuesday to Wednesday puts Pull on Tuesday).
- **Every week** counts from this week when the session and its new day are still ahead. Monday's Pull that passed unlogged,
  moved to Thursdays from that Monday itself, is on this Thursday too: that is what was asked, and it is not asked about
  as Monday's any more. Otherwise (done already, also when it was done sooner that week, the new day over or in a break, something put there by hand) this week
  stays as it is and `startsOn` says from when, so nothing is planned twice or lost. A sport and a workout that trade days
  start in the same week.
- Later weeks that were changed by hand keep their change: moved stays moved, skipped stays skipped, and a day's own copy
  goes along with its session.
- A guest that leaves a day gives it back as it was: a workout skipped there stays skipped.
- What is done or under way never moves. A date that has the same workout, or the same sport at the same time, by hand is
  never given a second one by a weekly move: that week stays whole as it was. A week moves whole or not at all, a sport
  and the workout it trades with together.
- `replace` takes the other workout off that day, with any change made to it for that day only. Undo brings both back.
- A time set for one date goes along when that sport changes weekday.
- A workout the Coach made for one day can't be every week (`missing`): copy it first, then it is a routine.

## Breaks
`pause` from a day to a day, or until they say they are back, with a reason (ill, holiday, injury, other). It may start in
the past. It covers lifting and sport. The plan under it is hidden, not deleted. Training done in it still counts.
Where two breaks overlap the newer one counts, and the days only the older one had keep it. `resume` ends the break and any
that runs straight on from it.

## A flexible rotation
The next one is the one after the last one finished, worked out from the workouts themselves. So an Undo, or a workout
logged a day late, moves it too. A workout that isn't in the order changes nothing.
A deleted routine keeps its place in `rotation.order` and is passed over, so deleting the one just done doesn't start the
round again. `nextInRotation` is the one after everything done so far; `routineFor` today is the one done today.

## Routines
- **Only today:** the day gets its own copy (`oneOff`, `basedOn`), and later changes for that day go into it. It moves
  and goes with its day. A workout from it counts as the routine's.
- **Every time:** the routine changes. Asked from a day's own copy, both change.
- `workoutChanges` lists what a workout did differently from its routine (swapped, left out, added, sets, warm-ups, rest,
  order), each with the edits that would keep it. Sets skipped or cut to save time are not a change, and neither is what
  was already for that day only.
- `shorten(routine, minutes)`: two sets of each big lift first, then their other sets, then the small exercises. A minute
  less never brings anything back.
- Two routines never have one name: the second Pull is "Pull 2". `suggestName` offers one from what is in it.
- Deleting one takes it off the week, the rotation and coming days. Its workouts stay.

## Exercises of your own
Made, copied from any exercise, changed, deleted. Deleting one takes it out of its routines in the same action; sets done
stay in the history with its name. Making it again under the same name brings the same one back. How it is logged can't
change once sets are done (60 seconds would become 60 kilos). It can't be deleted while it is in an open workout.

## The starter plan
`buildStarter` takes a goal, days (which, or how many), experience, equipment, sports and minutes, and gives routines and a
week to look at. `saveStarter` saves it as one action beside the routines already there. No AI: 1 to 3 days full body, 4
upper and lower, 5 or 6 push, pull, legs. Days picked for them stay off sport days, and leg days off the day before
wrestling or running where the week allows and it doesn't cost a free Sunday. Up to 4 days, the first workout they come to is an A, whatever day they start (`from`). It is a conventional place to begin, ported from old Aven, not a tailored plan.

## Sports
- `ActivityType` holds the ones with a type of their own (wrestling, run, ...) and `NamedSport` 17 more: football, handball, basketball, volleyball, badminton, tennis, padel, boxing, mma, bjj, judo, climbing, dance, gymnastics, crossfit, yoga, pilates.
- **In the plan** a named sport is its own word. **In the log** it stays `type: 'other'` with the name ("Football, Cup final"), as old data and backups have it. Everything that compares the two goes through `kindOf` (`src/engine/parse/sport.ts`), so logged football settles planned football.
- `sportText(t, lang)` is its name in a sentence. Which ones tire the legs: `LEG_SPORTS` in `starter.ts`.

## A workout for one day
`makeDay(records, { today, day, name, items })` puts a workout on one date and in no week: the main one of the day, or an extra beside one that is done. `pickFor(records, focus, skip)` fills it from muscles: what he has done before and his own gear first, a big lift before the small ones, a muscle said "some" of with one exercise.

## Stand-ins (`src/engine/stand-ins.ts`)
What can take the place of an exercise, best first, for the Coach and for the swap list of the workout.
- Each exercise has a kind of movement finer than its muscle (`patternOf`): a row and a pulldown are both a pull and don't replace each other; flat, incline and low presses
  are three things; a fly is not a press. Worked out from the catalogue's own fields and ids, so a new exercise needs nothing extra.
- Order: the same movement, then the same kind on the same muscle, then what else it trains. One he has done before and gear he already uses win between two alike. One another day has
  already goes down; one this routine has is never offered. A plank never replaces a crunch, a shrug a pulldown, or a press a face pull.
- `gear` keeps only what can be done there. `gearIn` reads it from words ("dumbbells, no bench", "elastikker"); bodyweight always works, but pull-ups, dips and hanging need a bar, and a bench is there unless they say not.
- `planCheck`: exercises of one routine with the same movement, planned sets a week per muscle (a helping muscle counts half), and muscles with none. It counts the plan, not what was done.
- His own exercises are found by name but not offered as stand-ins yet: the app doesn't know their movement.

## Not included
- Supersets of more than two are kept and taken in turn, but the switch pairs one exercise with the next one.
- A change is worked out from the records as they are and saved right away. Every record it changes is guarded, so one
  changed elsewhere in between stops it. What it only read (is this exercise in an open workout?) is not checked again.
- Two workouts on the same weekday every week: one is weekly, the other is added per date.
- The Coach moves and skips with its own `move_session` and `skip_sessions`, as tuned, on the same plan; everything else it does with `change_plan` (`docs/coach/IN-APP.md`, "Changing the plan").
