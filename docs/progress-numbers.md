# The numbers behind Train, goals and the weekly review

Code: `src/progress/`. Tests: `tests/progress/`. Built 22 Dec 2026, no screens: any design calls these functions.

**The one rule.** What is logged is what is known, never all that happened. Every number that can be unknown carries a
trust: `whole`, `atLeast` (something wasn't written down) or `unknown` (then there is no number, not a 0). Nothing here says
"missed": the app knows a session wasn't logged, not that it didn't happen.

## How to call it
```ts
const t = readTraining(records, { now, tz });   // read once per change, then ask as often as you like
```
| You want | Call | In |
|---|---|---|
| a lift's history, best sets, estimate | `liftSessions(t, id)` | `lifts.ts` |
| going up, steady, stuck, down | `liftStatus(t, id)` | `lifts.ts` |
| all lifts at a glance | `strength(t)` | `lifts.ts` |
| standing records, best kilos per rep count | `liftRecords(t, id)`, `repBests(t, id)` | `lifts.ts` |
| records that fell in some days | `recordsBetween(t, from, to)` | `lifts.ts` |
| what the next workout will ask for | `nextTarget(t, id)` | `lifts.ts` |
| the one best thing about a workout | `standout(t, workoutId)` | `lifts.ts` |
| a week's totals; what is usual | `week(t, day)`, `usualWeek(t, day)` | `week.ts` |
| weeks in a row | `streak(t)` | `week.ts` |
| training per day, sets per muscle | `trainingDays(t, from, to)`, `muscleSets(t, workouts)` | `read.ts` |
| planned against done | `planned(t, from)` | `planned.ts` |
| goals | `goals(t)`, `goalView(t, card)`, `goalProblem`, `addGoal`, `changeGoal`, `endGoal`, `removeGoal` | `goals.ts` |
| the weekly review | `reviewDue(t)`, `review(t, day)`, `pickFocus` | `review.ts` |
| a plain line, English and Danish | `focusLine`, `paceLine`, `standoutLine`, `targetLine` | `words.ts` |

## Lifts
- **Best set** is by the lift's own measure: weight and reps (estimated one-rep max), reps (bodyweight, with added weight
  counted), least help (assisted), time, distance. The estimate is shown only from sets of 12 reps or fewer.
- **Direction** looks at the last 8 weeks and needs 4 sessions over 2 weeks. Up = more than 1 % from the first two sessions to
  the last two. Stuck = no better best set for 4 sessions and 3 weeks (or the Coach's own rule, `isStuck`), unless the
  weight itself went up (the reps start over then), or a lighter weight or the sets together reached more reps than ever.
  It never contradicts the next target: not "up" while that says it stood still, not "stuck" while that says the weight goes up. The percentage is there only for up and down. Down = three sessions in a row under 95 % of what the two or three
  before them were usually at. One light day between heavy ones is left out. After 3 weeks away it starts over.
- Bodyweight lifts are compared at one body weight, today's: the same pull-ups while losing weight read as steady, not weaker.
- **What to aim for next** (`suggest` in `src/engine/training.ts`, which the live workout uses too): as before, and new on 22
  Dec: one bad day or a light week of up to eight days (set 1 at 90 % or less) is looked past, back to the sets before it; after 3
  weeks away the weight starts 10 % lower than the last normal workout, after 8 weeks 20 %. And the weight goes up only when
  set 1 reached the top of the range and no other set fell under the bottom of it. `targetLine` says why in one line.
  A workout where under half of a lift's planned sets were done is looked past, and since 24 Dec the line says so ("Last time was cut short, so this follows the time before"). Its first set
  counts after all when it was heavier and stronger than that day asked for: after one set of pull-ups at +20 kg × 6 it asks for +20 × 7, not the +12.5 × 8 from the workout before.
  "Stood still for three workouts" means set 1 and the sets together, the same number of sets each time. The step is their own for that exercise
  (`settings.weightSteps`, kg per exercise id, from old Aven's weight jumps) else the jump they made themselves twice in a row, else 1 kg for dumbbells under 10 kg and 2 kg from there, 5 kg on a squat or deadlift from 100 kg, 2.5 kg for the rest.
  Since 24 Dec weight hung on a bodyweight lift, and the help on an assisted one, follow the same rule at the top of the range (`less-help`: one step less help, by the
  machine's own jump once seen twice). Bodyweight alone keeps asking for one more rep. **Heavy and light days in turn** (24 Dec, `ownKind`): when a weight comes back after another one at
  least 10 % apart, today goes only by the days of its own kind: the ones whose reps are in today's range, else the ones whose turn it is. **The same exercise twice in one workout** goes first by first, second by second
  (`pastOf`), in the targets, the "last time" and on the lock screen. The jump per lift is set in kg by `setWeightStep` (`src/engine/settings.ts`).
- **Records: one rule, `bestsIn` in `src/engine/training.ts`** (24 Dec), for the "Best" in the workout, the finish screen, Home, the weekly review and the Coach: heavier than ever, or more reps than
  ever with that weight or a heavier one. A lift with a weight has one per workout: the weight, else the estimate, else "60 kg × 17". With your own body it can have two, from two sets: the most extra weight and
  the most reps ever. They are replayed in order, so a workout typed in later takes its place in time.
  The first time a lift is done is a starting point, never a record. A weight written without its reps is no record, but it
  is what the next one has to beat. Two workouts on one day are compared only when both have a time.
- **A light week** (a deload) is told from the lifting: two workouts or more, and either the lifts at 90 % or less of the six
  weeks before, or 65 % or less of the usual sets with hardly any planned set left open. It never counts as getting weaker.
  Two such weeks in a row are the new level, so a real drop does show (a break of two weeks between them starts the count again). "What they were" is the middle of the weeks' bests.
- Runs and machines are compared by distance or time only; pace is not looked at.

## A week
- **Planned against done** comes from the week plan (`src/engine/week.ts`): done also when it was moved, done up to three
  days beside its day or later that week, or another workout took its place (one workout is one
  session: a late Push on Pull's day leaves the Pull open). What is left is `notLogged`, or `off` when they said they didn't. Null when
  there was no plan that week. A flexible rotation is held against how many a week, without the workout that
  did a set day, this week's or last week's. A break owes nothing.
- A workout counts on the day it started. A practice typed and recorded by the watch is one (`practicesOf`). Walks, warm-ups,
  stretching and recovery are kept apart (`easy`), and so are bike rides and unnamed activities under 15 minutes that only the
  watch recorded (`lightOnly`). Cardio the watch saw start within 20 minutes after lifting is the end of that workout (`partOf`):
  its minutes count, a second session it is not. What he logs himself always counts. Most of what the watch recorded inside a workout logged here
  (rowing, a run) is part of that workout; wrestling, a swim and a hike never are.
- Kilos are weight × reps, warm-ups included, as on the finish screen, but without the help of an assisted machine (the finish
  screen still counts that help). `unloadedSets` says how many sets had no kilos to count, so "0 kg" never stands alone.
- A workout's own number of sets ("9 sets") is `ticked`: warm-ups too, as Train and the lock screen count. `sets` holds only the working sets, and a screen that shows them says so.
- Muscle sets: 1 for the main muscle, ½ for each other one. Cardio is left out. An exercise with no muscle is `unsorted`,
  and then the others are at least that many.
- Kinds: `first`, `empty`, `back` (two weeks or more without training before it), `light`, `normal`. Usual = the mean of up to 4
  ordinary weeks among the 8 before (the very first one is left out), null until there are 2. Compare only a finished week with it.
- Weeks in a row = 2 sessions or more, workouts and sport alike. The running week never breaks it, a break he set is stepped
  over, and "kept of the last 12" stays when a week is empty.
- A workout left running over 5 hours has no known length.

## Goals
A goal is a memory card with `goal` (as before, so the Coach reads it). New optional field: `goal.weekly`
(`lifting`, `sport`, `any`) for so many sessions a week. Goals saved only as words keep working and can get a number later.
- **Lift:** kilos at the goal's own reps, reps at a load, seconds or metres. `reached` only by a real set; `ready` when the
  estimate is there. Against its date: ahead (1.3 × the needed rate or more), on pace (¾ or more), behind. No verdict before 4
  sessions over 2 weeks, or just after a break. Done a day after its date is still `reached`, with the day (`reachedOn`).
- **Weight:** judged by the same function as the Coach (`judgeWeightGoal` in `src/engine/bodyweight.ts`, moved out of
  `src/coach/facts.ts` unchanged), except that the first two weeks say "too early" here.
- **So many a week:** a week with a break in it only counts when it got there anyway, and this week on a break is no verdict (`paused`), never "behind" (24 Dec).
- Where it started is saved with the goal. A new number or date keeps the start; something else to measure starts today.

## The weekly review
Due from noon on the week's last day and all of the next day. Up to three things for next week, best first: planned sessions
nothing was logged for, a lift with a goal that isn't getting there or a stuck lift, planned sets left open, protein (only from
whole days), a muscle that dropped to under half of usual, logging food (only when under 4 days have any). With none of them: keep going. A stuck lift is only named while it is still one of his: done in the
last two weeks and not taken out of its routine since (24 Dec: a lift he had swapped out for standing still came back as "beat your best" for eight weeks). Before a week off
there is nothing to train for, so only food can come up. A light week, a first
week and the first days back judge no lift, set or muscle.

What he picks is saved for its week as a memory card with the new optional field `focus`, so the Coach sees it too. A week
later each one is `yes`, `no` (known), `notLogged`, `running` or `unknown`. With nothing picked it is held against
nothing. "Log everything you eat" is `no` only when too many days are empty: a day with food on it may well be all of it.

## Known limits
- A flexible rotation keeps one number of workouts a week: changing it changes how earlier weeks are held against it.
- One practice recorded twice, once just before and once just after the day starts anew, counts as two.
- A goal that was changed (a lift, a weight) is shown for older weeks as it is now, or as words before its number was set. Calories,
  protein and the other daily numbers do keep their days (24 Dec, `docs/food.md`).

## Not in here
Calories burned per lift, recovery percentages or a readiness score: nothing measured supports them. Sleep comes from
`src/health/`. The daily calories and protein worked out from a goal are not built.
