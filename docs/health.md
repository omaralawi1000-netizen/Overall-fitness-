# Health: the numbers behind sleep and recovery, and the watch

Started 22 Dec 2026 (thread "Work out sleep and recovery"). Code in `src/health/`, tests in `tests/health/`. The screens
are drawn in the thread "Design the health section"; plain pages until then. Training totals, records and goals are not here.

## The starting point
- A night arrives from the watch on fewer than half the days. Resting heart rate and HRV have never arrived, and Samsung Health
  doesn't share them: neither is in [Samsung's own table](https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect)
  of what it writes to Health Connect, and a [Samsung moderator says it](https://us.community.samsung.com/t5/Samsung-Apps-and-Services/Samsung-Health-shows-Resting-HR-but-does-not-write-it-to-Health/td-p/3450476)
  of resting heart rate (read 30 Dec). So nothing here depends on them, no screen keeps a place for them until one comes
  (another watch may send them), and a missing night is a normal answer, never a bad one.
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
data. The watch sync uses two of its helpers:
`nightFromStages` (a night's minutes from its stages in order) and `asleepAverage` (its average heart rate).

### Last night
One of five answers: `known`, `notYet` (it may still come: until an hour after the usual time to get up), `missing`,
`partial` (the watch only has a piece) and `conflict` (two equal sources more than 30 minutes apart).
- A night belongs to the calendar day it ended on, in the time zone it was slept in. Pieces with under two hours between
  them are one night, also across midnight; the time between counts as awake. Somebody up at 03:45 sees that night right
  away, even when their day starts at four.
- **One last night for every screen (31 Dec).** Home's own day begins at five at the earliest, and between the app's day start and five it still
  called the night before "last night", while Health was on the new one. Home, its small pop-ups, the alarm's lines and the Coach now read it on the app's day
  like Health (`night` and `nightly` in `src/home/today.ts`); only the page of Home's own morning shows the night that day began with. A `partial` night is last night with
  what the watch got and "maybe more", never the last whole one, and its bar is that piece (it counts in no average). Without any, the newest night goes by its own day.
- What the person typed wins over the watch, whenever they typed it. Then a source with stages, then the longest. Nothing is counted twice.
- A night typed as so many hours, on the page or to the Coach (`logSleep`, 24 Dec), is saved on the day itself (`healthDay.sleepSaid`) and is that long, whatever the watch
  says before or after. The watch's own record stays underneath: its times are shown when that length fits inside them (30 Dec: to the minute), its minutes awake when there is room for them too, its stages
  when the two are within half an hour, its pulse unless the typed length is more than half an hour too long for it. Times they told themselves ("from 7:12 to 10:03") are kept and shown before the watch's. A nap they tell goes beside the night (`napOwnMin`), once, and never stands in for it.
- Under three hours, or under five hours and ending three hours before the usual time to get up, reads as a watch that
  stopped (`partial`), unless the person typed it, or got up within half an hour of that time at least twice more: in the ten days around it, or on the
  same weekday in the eight weeks around it. On made-up people 4 of 883 early Mondays are lost that way (612 before) and 37 of 624 in early stretches (457 before);
  of 149 nights where the watch really stopped, 17 are taken for real (16 before), and 79 of 415 when it stops every fourth night (45 before).
- Without a total, the time asleep comes from the stages. With only a from and a to, the length is that whole stretch, marked `fromTimes` (`night`, or `nap` for a nap beside a measured night): say "in bed", not "asleep".
  It was at most that, so it gets no score and is left out of the averages, but under 5 hours in bed is still a short night. Times the person
  typed are taken at their word.
- **Sleep at any hour is said (30 Dec).** On his Samsung a sleep from 07:12 to 10:03 read "Not measured". A sleep of an hour and a half or more, begun between six and
  noon, is that day's night when the day has no whole one (three hours, or typed) of its own. Shorter, or after a whole night, it is a nap. When the day holds only a nap, or a piece
  of a night, every screen says those minutes.
- **A night in two pieces is one night:** while the night so far is under five hours, a piece with five hours or less between them joins it. The time between counts as awake and never as sleep.
- **One answer for a day:** Health, Your log, Home and the Coach all ask `nightOn` or `sleepNow`, and a night reads the same from any later day: whether the watch stopped is
  judged by the sixty days on both sides of it. `tests/health/any-hour.test.ts` holds them to each other.
- Apart from that, a sleep outside midnight to six is a nap when it is under three hours, or under five and begun between noon and six in the evening.
  Begun in the morning or evening it counts as the night from three hours: that is more often a late or early night than a nap, though the data can't prove it.
- Naps count in the day's total (and so in the score and the week) and are also given apart. A nap never makes a short night long: the
  notes about short nights look at the night alone. A nap that arrives, however long, never replaces a total that was already there. Old Aven kept a day's whole total but only the
  times of its longest sleep. When the total is longer than those times (`napsInside`), the rest was a nap or more of the night, and nothing
  says which. So such a night is only called short when the whole total is under the line, and its times never count as a
  bedtime: don't show them as one, and don't draw them.
- **The usual night comes from the full nights only** (four hours or more): length, range, bedtime and getting up (30 Dec). The shorter ones used to be in the
  middle, the range and the times, and only the question whether there were enough looked at full ones. The page says how many were left out (`short`).
  When the full ones aren't in the majority, that person's usual may really be that short: then nights under four hours count too if they were most likely whole. That is, written down by hand,
  or three hours or more, begun between six in the evening and six in the morning, and still asleep at four. One that stopped before four, or began in the morning, is more often a watch that ran out or was put on late.
  Somebody who sleeps by day and under four hours has to type a week of it.
- The usual night needs 7 full nights (four hours or more) from the last 60 days, and more full ones than short ones: a few pieces of nights are
  missing data, not a habit (Omar's phone, 30 Dec: "2 h 38, up at 11:45" from eight of them). When 60 days hold too few it looks half a year back. Until there is one
  nothing says "usual", and Home plans a bedtime only from the alarm and the need of eight hours. The week's average needs 3 nights of the 7. Always shown with how many nights it stands on: `nights` for the length,
  `timedNights` (often fewer) for bedtime and getting up.

### The sleep score (Aven's own estimate)
Out of 100. Against the need (8 hours, can be set) 7 hours gives 80 and never 100 (Omar, 20 Oct), 6 gives 62, 5 gives 46, 4 gives 31, 3 gives 19 and 2 gives 10:
the first hour costs most and it only comes to 0 without any sleep. Until 30 Dec it was 20 points an hour in a straight line, so everything from three hours down said 0.
Up to a tenth of that goes for lying awake (from 30 to 90 minutes) and up to a tenth for sleeping far from the usual time
(from 1 to 3 hours off, needs 7 nights with times). The page says each reason in hours, with its points behind it. Every lost point is named. No night, no score.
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
The Coach looks at sleep together with food, days off and the hour, and at more than one length of night: [patterns.md](patterns.md). When that finds something about sleep, the page shows it too.
`liftDays` says how many days there were in all, so the screen can say "from 24 of your 90 lifting days".

Tried on 2,400 made-up lifters (a year, three workouts a week, under half the nights known): with no real effect it said
`lower` for 1 to 4 in 100, also when form swings hard for weeks; a real drop of 4% was found in 81 of 100, one of 2% in 31. That is how it does on
made-up logs, not a promise for one person. So `nothingClear` never means "sleep doesn't matter for you". Asked again every week, a false
`lower` gets likelier, so ask it once a month at most.

## What comes in from the watch (24 Dec 2026)
Samsung Health puts the watch's numbers into Android's Health Connect; Aven reads them there. Kotlin hands over what is there and decides nothing
(`Watch.kt` in `src/native/modules/aven-core/`); every rule is TypeScript with tests: `src/health/watch.ts` (what a reading changes), `sync.ts` (when, and
what to do when it fails), `send.ts` (what goes out). What the watch can send at all: `docs/research/watch-data-2026-12-22.md`.

**When.** On opening Aven and on coming back to it, at most every five minutes, or with "Sync now" (Health → Watch). The last 14 days are read again each time,
because the watch hands things over late. The first time everything older comes too, two years back, a month at a time and the newest first; an interrupted one goes on where it stopped, as soon as Aven is in front again.
A kind switched on later, or that couldn't be read at first, gets its older days as well; after two months away they all come again. While Aven is closed only the day's steps are noted, about once an hour.

**Why the first reading takes minutes (30 Dec).** On his Samsung it said "Reading…" for more than three. Our own part is small: two years of made-up numbers
go through the rules and into the database in under a second on a computer. The rest is questions to Health Connect: one per night for its pulse and three per workout, over a
thousand in two years. Android answers an app's questions one at a time, so asking several at once wins nothing, and an app in front may ask 2,000 in a quarter of an hour
([thread scheduler](https://android.googlesource.com/platform/packages/modules/HealthFitness/+/refs/heads/main/service/java/com/android/server/healthconnect/HealthConnectThreadScheduler.java),
[rate limiter](https://android.googlesource.com/platform/packages/modules/HealthFitness/+/refs/heads/main/framework/java/android/health/connect/ratelimiter/RateLimiter.java)).
So a workout's numbers are now one question instead of three; the nights stay one each, since their pulse is what the sleep page draws. It still takes minutes, so the page says what has come in and how far back it is.
**Not measured on a phone:** each piece now writes one line to the phone's log, tag `aven-watch`: days, questions, and milliseconds per kind, never a health number.

**Missing is unknown, never zero.** Each kind says for itself whether it was read, switched off or failed. Switched off or failed changes nothing that is
there. A reading that is empty all through deletes nothing either.

**One truth, in this order:**
| What | Rule |
|---|---|
| A night the person typed | It wins, always, in every number. If the watch's own length is within 30 minutes, its stages and pulse are still shown with it, and its times when the typed length fits inside them |
| Two apps for the same night | The person, then the one with stages, then Samsung Health, then the longest. Never added up |
| Two records of the watch's own at the same time | Count once when they lie over each other and are about as long, or the shorter is a walk in the middle of the other; the sport speaks, not the walk. A run inside a walk of hours stays a run. The Coach counts them the same way (`oncePractice`) |
| The same practice typed and on the watch | Counts once. They are one when their times meet, or, without a time, when the watch has 15 minutes or more of something unnamed and a wrestling or other practice was typed. What the person said wins; the watch fills in pulse and calories |
| That was wrong | "Not the same practice as the other one" in the menu on the day's page (`tellApart`), and it stays so |
| Strength training on the watch | Not saved: Aven has the workout set by set. Under 3 minutes: not saved |
| "Martial arts" on the watch | Wrestling for someone who wrestles, else "other" |
| Steps | Health Connect's own total for the day, so phone and watch don't count twice. A day from old Aven only ever goes up |
| Something the person changed or deleted | Stays as they left it. A watch workout deleted in old Aven stays deleted too |
| A workout from old Aven | The watch fills in what it lacks, until the person changes it: what they cleared stays empty |
| The same workout under two of Health Connect's ids (it gives new ones when it was emptied and filled again, and old Aven's file has those from before) | One: they start in the same minute and last as long. Old Aven's record stays, in either order, and the watch fills in what it lacks |
| Old Aven's file taken back with Undo | As if it never came: the watch is read again from the start, so its workouts and weigh-ins come from there |
| Something deleted on the watch | Goes from Aven, unless the person had changed it |
| What Aven itself wrote there | Never read back: not from old Aven, not from the test app, and not a copy of a weigh-in under another app's name |

**What is kept from the first day,** because it can't be fetched later: the night's heart readings and stages with their times, when a night arrived
(`arrivedAt`, for "is last night there in the morning?"), and the day's step count at each reading, so "usual by now" compares half a day with half days.

What the sync does isn't in the list of changes and "undo" never takes it back: nobody did it.

### Weight and food to Samsung Health
Omar, 24 Dec, asked whether to keep old Aven's sending: "Yes, I do keep that." One weigh-in a day and one entry a meal, the last 90 days, when Aven syncs and when it is closed.
A change replaces the same entry, a delete takes it out, also when the first try broke off halfway. A meal with a food of unknown calories is sent with what is known. What came from the watch or from old Aven's file isn't sent
(old Aven had sent it already). Off by default in the test app, or everything would be there twice. Turning it off asks whether to leave or take out what is there. Taking out takes out everything Aven ever put there: what is older than 90 days stays as it is, but its name is kept (Codex, 29 Dec).

### Only his own phone can prove
What Samsung Health really hands over, how far back, whether last night is there in the morning before Samsung Health was opened, whether Android runs the
hourly step note on time, and whether Samsung Health shows the weight and food (its own sync from Health Connect must be on). GitHub's phone has a real Health Connect but a
pretend watch (`docs/native-app.md`, "The watch on GitHub's phone").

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
