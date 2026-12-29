# Patterns they don't see themselves

Omar, 29 Dec 2026: "especially if it can notice something without me even noticing myself, like if I slept … for example, if I log a meal
before my workout many days in a row, and it sees what I log and how I've trained that day."

The app looks through the person's own log for what goes together with how they lift, says it once when the Coach is opened, says how
sure it is, and offers a small test to find out. Worked out on the phone, without the AI. Code: `src/progress/patterns.ts` (the counting),
`src/coach/patterns.ts` (the words), the test in `src/coach/worked.ts`. Tests: `tests/progress/patterns.test.ts`, `tests/coach/patterns.test.ts`.

What it says: "I noticed something in your log. After 7 hours of sleep or more you lift about 4 % more, a rep or two (54 days with it, 52
without). That is hardly chance, but it may not be the reason. Want to test it for eight weeks? 7 hours of sleep before your workouts. I count."

## What it looks at
How a day's lifts went: each lift's best set against the line between the same lift's nearest sessions before and after
(`offTheLine`, shared with `sleepAndLifts`), averaged over the day. So getting stronger is not taken for something else. The newest two sessions of a lift don't count yet.

| Question | Known only when |
|---|---|
| The night before: 6, 6½, 7 or 7½ hours or more | that night is known ([health.md](health.md)) |
| Carbs in the four hours before | a meal before it is logged with its time, and every food in it has carbs |
| Time since the last food | the same |
| A food they often have before (the three most common) | the same |
| Food or nothing before | food is logged, or the day is marked as whole and has none before |
| How much they ate the day before | that day is marked as whole |
| Nothing trained the day before | always; it says "no training logged" |
| The time of day | the workout has a time |

- **Not logged is unknown, never zero.** Food put on a day afterwards has no time of its own, so that day says nothing about food before training.
- **Where the line goes** (6½ or 7 hours, 40 or 60 g) follows from what splits their days most evenly, never from how the lifts went.
- **Never said:** that less sleep, less food the day before or no day off would be better.

## How it stays honest
- **Many questions, one looks true by chance.** All of them are judged together: how the lifts went is dealt out again 1,000 times inside the same four weeks, and a pattern
  has to beat the biggest thing chance finds among all questions. It has to be one that at most 6 in 1,000 patternless logs show ("It can still be chance"), or 1.5 in 1,000 ("That is hardly chance").
- **Looking every day finds something sooner or later.** It looks once in four weeks, on fixed Sundays, at the last year.
- **Enough of both:** 8 days with it and 8 without, in at least three stretches of four weeks that have both, and at least 1.5 %. The number is pulled a little towards nothing, because what stands out is often partly luck.
- **Two things that change together:** when another question, the weekend or a big training week was there on mostly the same days and explains it as well, that is said with it ("so it can be that too"), and the two are one pattern.
- **It goes together, it is never "because".** A hard week at school can take both the sleep and the lifts; the log can't see that.

## The test
One tap starts it: every other workout with it, for eight weeks, so everything else falls evenly on both sides. For sleep it is just aiming for more; the short nights that come anyway are what it is compared with, so that one shows less. Only new days
count. Then the Coach says "So it holds for you", "So it was most likely chance", or asks. It is one of the things being tried
([coach/IN-APP.md](coach/IN-APP.md), "Did it work?"), one at a time, and Undo takes it away. What has been tested is not brought up again for 300 days; one left without an answer comes back after twelve weeks at the earliest. Sleep or food stays out when they asked not to hear about it.

## How often it is right
Counted 29 Dec on made-up people who train three or four times a week for 13 months (`tests/progress/people.ts`). Each was looked at 13 times, once in four weeks.

| 200 people with no pattern at all | Told of one in a whole year |
|---|---|
| an ordinary log | 8 (4 in 100) |
| nearly everything logged | 9 (4.5 in 100) |
| form and habits both swing by the week | 9 (4.5 in 100) |

| 100 people with a real one | Found within the year | Told of a wrong one |
|---|---|---|
| an hour more sleep gives 2 % | 88, half of them within 6 looks | 2 |
| the same, only 4 in 10 nights known | 68 | 2 |
| an hour more sleep gives 1 % | 30 | 1 |
| 40 g more carbs gives 3 % | 100 | 0 |
| oats before give 4 % | 76 | 0 |
| the same, only a third of the meals logged | 42 | 2 |
| training the day before costs 4 % | 61; most of the others hardly ever train two days in a row | 0 |

- **Hard weeks that take sleep, food and form at once** (200 people): 21 were told of a pattern, mostly sleep. It really goes together there, but it isn't the reason. That is what the careful words and the test are for.
- **The test** (150 people each, eight weeks): a real 4 % was confirmed for 94 in 100, a real 2 % for 49. With nothing there it said "it holds" to 3 in 100, "chance" to 77, and asked the rest.
- These are made-up people. Real logs are messier, so expect it to find less. It has not run on Omar's own data yet.

Count again: `PEOPLE=200 npx vitest run tests/progress/patterns.test.ts` (writes `/tmp/patterns-count.txt`).

## Not in it
Other results than lifting (sleep after a late workout, the weight), and a page with everything it noticed: that is number 5 of
Omar's five ideas ([INVENTORY.md](INVENTORY.md)). `patterns(t)` and `patternNote` give such a page what it needs.
