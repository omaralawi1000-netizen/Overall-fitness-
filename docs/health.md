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
| Which practices were hard | `hardSport` in `src/health/training.ts` | every practice, with hard, not hard or unknown |

`sleepNow` and `stepsNow` take the records and a clock (`today`, `now`, time zone). The others take what `readTraining`
(`src/progress/read.ts`, the strength numbers) has read once, so training is counted in one place. Nothing here changes
data. For the watch sync there are two helpers:
`nightFromStages` (a night's minutes from its stages in order) and `asleepAverage` (its average heart rate).

### Last night
One of five answers: `known`, `notYet` (it may still come: until an hour after the usual time to get up), `missing`,
`partial` (the watch only has a piece) and `conflict` (two equal sources more than 30 minutes apart).
- A night belongs to the calendar day it ended on, in the time zone it was slept in. Pieces with under two hours between
  them are one night, also across midnight; the time between counts as awake. Somebody up at 03:45 sees that night right
  away, even when their day starts at four.
- A night the person typed is one of two things, saved as `typed` on the record (`typedAs` says which at that moment):
  - a `guess`, typed because the watch had nothing or only a piece. It shows as "your guess", with no score and outside the averages. The
    watch's own record takes its place when it comes (`replacedGuess`: the screen says so). A record that is only a piece, or two that
    disagree, don't replace it;
  - a `correction`, typed while there was a record. It wins over the watch, also when the watch syncs again. No mark counts as this one.
  Both are about the sleep they overlap: a guessed nap says nothing about the night, and a correction that doesn't touch the watch's times
  at all is a second sleep, so a screen that corrects a night starts from the record's own times.
- Then a source with stages, then the longest. Nothing is counted twice.
- Under three hours, or under five hours and ending three hours before the usual time to get up, reads as a watch that
  stopped (`partial`), unless the person typed it.
- Without a total, the time asleep comes from the stages. With only a from and a to, the length is that whole stretch, marked `fromTimes` (`night`, or `nap` for a nap beside a measured night): say "in bed", not "asleep".
  It was at most that, so it gets no score and is left out of the averages, but under 5 hours in bed is still a short night. A correction
  the person typed is taken at its word.
- A sleep outside midnight to six is a nap when it is under three hours, or under five and begun between noon and six in the evening.
  Begun in the morning or evening it counts as the night from three hours: that is more often a late or early night than a nap, though the data can't prove it.
- Naps count in the day's total (and so in the score and the week) and are also given apart. A nap never makes a short night long: the
  notes about short nights look at the night alone. A nap that arrives, however long, never replaces a total that was already there. Old Aven kept a day's whole total but only the
  times of its longest sleep. When the total is longer than those times (`napsInside`), the rest was a nap or more of the night, and nothing
  says which. So such a night is only called short when the whole total is under the line, and its times never count as a
  bedtime: don't show them as one, and don't draw them.
- The usual night needs 7 nights from the last 60 days, the week's average 3 nights of the 7. Always shown with how many nights it stands on: `nights` for the length,
  `timedNights` (often fewer) for bedtime and getting up.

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
A night counts with at least 20 readings spread over three quarters of its hours; each hour weighs the same. With the stages, lying awake is
left out; without them it is the average from falling asleep to getting up. The usual needs 7 nights.
Nights after a day with hard sport are compared with nights after no sport or easy sport, from 5 against 7. What came before a night goes by the clock (up to 18 hours
before falling asleep), or by the date when there is no time. A night after sport of unknown effort is in neither. `clear` needs 3 beats and more than the nights jump by themselves. Sport nobody logged can hide among the
others, so say "no hard sport logged".

### What stands out today
| Note | When |
|---|---|
| `shortNight` | under 5 hours |
| `shortNights` | last night and the one before both under 6 hours |
| `sleepingHeart`, `restHr` | 7 beats or more over the usual (7 values) |
| `hrv` | a quarter or more under the usual (7 values) |
| `bigWeek` | the last 7 days at least 1.5 times, and an hour more than, the middle one of at least 4 earlier weeks, which is two hours or more. Only weeks with the same kinds logged count (lifting, sport), so starting to log is no big week. `atLeast`: a training of unknown length comes on top |
| `hardSport` | hard sport of half an hour or more, or of unknown length, yesterday or today |

`clear` means a night is known and nothing measured stands out. It never means "ready". `unknown` means no night and
nothing else to name. `notChecked` says what was missing. Sport is hard when the person said so, or when its
average pulse was at least 80% of the highest they reach (from 10 activities with a pulse). The 5 hours, 7 beats and quarter
were agreed with Omar on 19 Oct; the others are judgements.

### Rest since each muscle was trained
Hours since the last day with at least three working sets for the muscle, counted as in the strength numbers (1 for the main muscle, a
half for the others). When only the day is known there are no hours (`dayOnly`), and no `usualTime` when it could be either. `usualTime` says whether the time
strength usually needs has passed: `notYet` under 48 hours, `aboutNow` to 72, then `passed`. In studies strength is back after one to
three days, later after sets to failure ([Morán-Navarro 2017](https://pubmed.ncbi.nlm.nih.gov/28965198/),
[Goulart 2021](https://pubmed.ncbi.nlm.nih.gov/32594858/), [Belcher 2019](https://pubmed.ncbi.nlm.nih.gov/30779596/)), sometimes four
([Ferreira 2017](https://pubmed.ncbi.nlm.nih.gov/28595855/)). It is time that passed, the same for everybody, never how recovered this
person is: don't draw it as a percentage or a filling muscle. Sport isn't in it: wrestling tires muscles, but nothing says which.

### Does short sleep show in your lifts
A bad night costs little strength on average: one review puts 6 hours or less at about 3% off, but for a night that was
only cut short, not lost, the drop wasn't clearly different from nothing ([Craven 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/)).
People differ, so Aven looks at the person's own workouts. Each lift's best set of the day (as an estimated one-rep max) is
held against the line between the nearest sessions of the same lift before and after, leaving out those known to follow a short
night, so steady progress is not taken for sleep. Workouts after under 6 hours are then set against those after a longer known
night. The night is the one that ended last before the workout began, at most 18 hours earlier; when that one is only partly known, or the
workout has only a day, it is not used. Short and longer nights are compared inside the same four weeks, so one strong month doesn't decide it, and then the
four-week stretches with each other. It answers from 8 days of each kind in 4 such stretches, and says `lower` only when the gap is at
least 1% and bigger than the stretches differ among themselves, and no single stretch makes more than half of it. It shows that two things go together, not that one causes the other.
`liftDays` says how many days there were in all, so the screen can say "from 24 of your 90 lifting days".

Tried on 2,400 made-up lifters (a year, three workouts a week, under half the nights known): with no real effect it said
`lower` for 1 to 4 in 100, also when form swings hard for weeks; a real drop of 4% was found in 81 of 100, one of 2% in 31. That is how it does on
made-up logs, not a promise for one person. So `nothingClear` never means "sleep doesn't matter for you". Asked again every week, a false
`lower` gets likelier, so ask it once a month at most.

## What the watch sync has to save
On `sleep`: `minutes`, the stage totals, `stageList` (the stages in order) and `avgHr`. Nights from before that have only totals, so
their stages can't be drawn over time.

## Honest limits
- Run twice on Omar's real backups, on his PC, read only (22 Dec). The first run found false short nights, a false bedtime and false big
  weeks from old data; the second confirmed the fixes and found one afternoon sleep read as a short night, fixed since with a test. A hand
  count of `muscleRest` agreed. Whether each `hardSport` is true was not checked.
- `bigWeek` stays silent until there are 4 comparable weeks: on that data 19 of 269 evenings could be judged. That is on purpose. A looser
  rule would have named 5 weeks nobody could vouch for.
- Which people log hard training decides much of `bigWeek` and `hardSport`. What isn't logged isn't seen.
- Checked by GPT (gpt-6.2-astra, high) on 22 Dec: five rounds, 4, 5, 5, 6 and 7 out of 10, the last one after the run on
  real data. Its findings were fixed after each round. Two were not followed. It wanted a sport-only week never held against weeks with
  sport and lifting: they are full weeks, so more minutes than those is still a bigger week. And it wanted a session's comparison days to have a known night too. They only set how strong the person was that week, and with so few nights it would leave almost nothing.
- `docs/PROGRESS.md` has the state and the next step.
