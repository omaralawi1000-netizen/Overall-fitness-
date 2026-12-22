# Health: the numbers behind sleep and recovery (logic only, no screens)

Started 22 Dec 2026 (thread "Work out sleep and recovery"). Code in `src/health/`, tests in `tests/health/`. The screens
are drawn in the thread "Design the health section". Training totals, records and goals are not here.

## The starting point
- A night arrives from the watch on fewer than half the days. Resting heart rate and HRV have never arrived. So nothing
  here depends on them, and a missing night is a normal answer, never a bad one.
- Every number says which day it is from and what it is made of. A guess carries `estimate: true`.
- Nothing here tells anyone to train less.

## There is no readiness score
Omar dropped the old one on 16 Oct 2026, and the data can't carry a new one:
- Scores like Oura's and Whoop's lean on heart rate and HRV: of 14 such scores from 10 makers, 86% use HRV and 79% resting
  heart rate. No maker shows its formula, and how well they work is not established
  ([Doherty 2025](https://doi.org/10.1515/teb-2025-0001)). We have neither number, and no night on most days.
- What people say about how they feel follows their training better than most body measurements do
  ([Saw 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC4789708/)). So one honest question ("How do you feel?") would beat a made-up percentage.
- Comparing this week's load with the last four as a ratio ("acute to chronic") to foretell injuries doesn't hold up
  ([Impellizzeri 2020](https://pubmed.ncbi.nlm.nih.gov/32502973/)), so it isn't used. A big week is only named as one.

What exists instead: `bodyNow`, the facts that stand out today, each with its own numbers.

## The numbers

| Ask | Function | Gives |
|---|---|---|
| Last night, normal, week, score | `sleepNow` in `src/health/sleep.ts` | below |
| Heart rate asleep, and after hard sport | `sleepingHeart` in `src/health/heart.ts` | the nights that have it, the usual, the comparison |
| Steps | `stepsNow` in `src/health/steps.ts` | 56 days, the last 14 against the six weeks before |
| Does anything stand out today | `bodyNow` in `src/health/recovery.ts` | `clear`, `notable` or `unknown`, with notes |
| Rest since each muscle was trained | `muscleRest` in `src/health/recovery.ts` | hours, sets and a guess |
| Does short sleep show in your lifts | `sleepAndLifts` in `src/health/sleepAndLifts.ts` | `lower`, `nothingClear` or `tooFew` |
| What was trained, each practice once | `trained` in `src/health/training.ts` | used by the ones above |

All take the records and a clock (`today`, `now`, time zone) and change nothing. For the watch sync there are two helpers:
`nightFromStages` (a night's minutes from its stages in order) and `asleepAverage` (its average heart rate).

### Last night
One of five answers: `known`, `notYet` (it may still come: until an hour after the usual time to get up), `missing`,
`partial` (the watch only has a piece) and `conflict` (two equal sources more than 30 minutes apart).
- A night belongs to the calendar day it ended on. Pieces with under two hours between them are one night; the time between counts as awake.
- What the person typed wins over the watch. Then a source with stages, then the longest. Nothing is counted twice.
- Under three hours, or under five hours and ending three hours before the usual time to get up, reads as a watch that
  stopped (`partial`), unless the person typed it.
- Naps count in the day's total and are also given apart. Old Aven's day totals can't be taken apart (`napsInside`).
- The usual night needs 7 nights from the last 60 days, the week's average 3 nights of the 7. Always shown with how many nights it stands on.

### The sleep score (Aven's own estimate)
Starts at 100. Each hour short of the need (8 hours, can be set) costs 20 points, so 7 hours gives 80 and never 100
(Omar, 20 Oct). Up to 10 more for lying awake (from 30 to 90 minutes) and up to 10 for sleeping far from the usual time
(from 1 to 3 hours off, needs 7 nights with times). Every lost point is named. No night, no score.
Deep and REM sleep never count: watches guess them too badly. Against a sleep lab six wearables agreed only a little to
moderately on stages (kappa 0.21 to 0.53) and saw 29 to 52% of the time awake
([Schyvens 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12038347/)). Total sleep is better, about 17 minutes too long on
average ([Lee 2025](https://doi.org/10.5664/jcsm.11460)). No good study of stages on a Galaxy Watch was found.
The weights are a judgement, not from a study.

### Heart rate asleep
A night counts with at least 20 readings spread over three quarters of its hours; each hour weighs the same. The usual needs 7 nights.
Nights after hard sport are compared with the others from 5 against 7, and called clearly different from 3 beats.

### What stands out today
| Note | When |
|---|---|
| `shortNight` | under 5 hours |
| `shortNights` | last night and the one before both under 6 hours |
| `sleepingHeart`, `restHr` | 7 beats or more over the usual (7 values) |
| `hrv` | a quarter or more under the usual (7 values) |
| `bigWeek` | the last 7 days at least 1.5 times, and an hour more than, the middle one of at least 4 earlier weeks |
| `hardSport` | hard sport of half an hour or more, yesterday or today |

`clear` means a night is known and nothing measured stands out. It never means "ready". `unknown` means no night and
nothing else to name. `notChecked` says what was missing. Sport is hard when the person said so, or when its
average pulse was at least 80% of the highest they reach (from 10 activities with a pulse). The 5 hours, 7 beats and quarter
were agreed with Omar on 19 Oct; the others are judgements.

### Rest since each muscle was trained
Counts from the last day with at least three working sets where the muscle is the main one: `recovering` under 48
hours, `maybe` to 72, then `back`. In studies strength is back after one to three days, later after sets to failure
([Morán-Navarro 2017](https://pubmed.ncbi.nlm.nih.gov/28965198/), [Goulart 2021](https://pubmed.ncbi.nlm.nih.gov/32594858/),
[Belcher 2019](https://pubmed.ncbi.nlm.nih.gov/30779596/)), sometimes four
([Ferreira 2017](https://pubmed.ncbi.nlm.nih.gov/28595855/)). It is a rule of thumb about time, the same for everybody, so
never draw it as a percentage or a filling muscle. Sport isn't in it: wrestling tires muscles, but nothing says which.

### Does short sleep show in your lifts
A bad night costs little strength on average: one review puts 6 hours or less at about 3% off, but for a night that was
only cut short, not lost, the drop wasn't clearly different from nothing ([Craven 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/)).
People differ, so Aven looks at the person's own workouts. Each lift's best set of the day (as an estimated one-rep max) is
held against the nearest sessions of the same lift before and after, leaving out those after short nights. Days after under 6
hours are then set against the rest. It answers from 8 days of each kind, and says `lower` only when the gap is
at least 1% and bigger than chance would explain. It shows that two things go together, not that one causes the other.

## What the watch sync has to save
On `sleep`: `minutes`, the stage totals, `stageList` (the stages in order) and `avgHr`. Nights from before that have only totals, so
their stages can't be drawn over time.

## Honest limits
- Not yet run on Omar's real data; the tests use made-up records.
- Which people log hard training decides much of `bigWeek` and `hardSport`. What isn't logged isn't seen.
- `docs/PROGRESS.md` has the state and the next step.
