# Patterns they don't see themselves

Omar, 29 Dec 2026: "especially if it can notice something without me even noticing myself, like if I slept … for example, if I log a meal
before my workout many days in a row, and it sees what I log and how I've trained that day."

The app looks through the person's own log for what goes together with how they lift, says it once when the Coach is opened, says how
sure it is, and offers a small test to find out. Worked out on the phone, without the AI. Code: `src/progress/patterns.ts` (the counting),
`src/coach/patterns.ts` (the words), the test in `src/coach/worked.ts`. Tests: `tests/progress/patterns.test.ts`, `tests/coach/patterns.test.ts`.

What it says: "I noticed something in your log. After 7 hours of sleep or more you lift about 4 % more, a rep or two (54 days with it, 52
without). That is hardly chance, but it may not be the reason. Want to test it? 7 hours of sleep before your workouts. I count. It can take
eight weeks, because lifts go up and down by themselves too, but you hear along the way how it looks."

## What it looks at
How a day's lifts went: each set of a lift, the first against first sets and the second against second ones, held against the line between the same lift's nearest sessions before and after
(`offTheLine`, shared with `sleepAndLifts`), averaged over the day. (Until 29 Dec it was the best set. Somebody who repeats the same top set shows a good day only in the sets after it.) So getting stronger is not taken for something else. The newest two sessions of a lift don't count yet.

| Question | Known only when |
|---|---|
| The night before: 6, 6½, 7 or 7½ hours or more | that night is known ([health.md](health.md)) |
| Carbs in the four hours before | a meal before it is logged with its time, and every food in it has carbs |
| Time since the last food | the same |
| A food they often have before (the three most common) | the same |
| Food or nothing before | food is logged, or the day is marked as whole and has none before |
| How much they ate the day before | that day is marked as whole |
| Nothing trained the day before | always; it says "no training logged" |
| The time of day | the workout has a time. Asked also when they mostly train at one time and only now and then at another |

- **Not logged is unknown, never zero.** A time they said counts. Food without one, put on another day or told together with other meals in one go, has no time. That day then says nothing about how much or how long ago; a meal that is sure still counts as "ate" and as that food. Old Aven kept only when something was written down, so its food goes by the same rules.
- **Where the line goes** (6½ or 7 hours, 40 or 60 g) is, among the lines with two sides that really differ, the one that splits their days most evenly, never from how the lifts went.
- **What is missing is said as it is:** the Coach knows whether too few nights are known, too few meals have a time, the days aren't marked as whole, or it is nearly always the same. Not just "too few days".
- **A very short night** counts when they get up that early more often ([health.md](health.md)). Before 29 Dec most real early mornings were taken for a watch that stopped, and those are the shortest nights.
- **Never said:** that less sleep, less food the day before or no day off would be better.

## How it stays honest
- **Many questions, one looks true by chance.** All of them are judged together: how the lifts went is dealt out again 1,000 times inside the same four weeks, and a pattern
  has to beat the biggest thing chance finds among all questions. It has to be one that at most 6 in 1,000 patternless logs show ("It can still be chance"), or 1.5 in 1,000 ("That is hardly chance").
- **Looking every day finds something sooner or later.** It looks once in four weeks, on fixed Sundays, at the last year.
- **Enough of both:** 8 days with it and 8 without, in at least three stretches of four weeks that have both, and at least 1.5 %. The number is pulled a little towards nothing, because what stands out is often partly luck.
- **Two things that change together:** when another question, the weekend or a big training week was there on mostly the same days and explains it as well, that is said with it ("so it can be that too"), and the two are one pattern.
- **It goes together, it is never "because".** A hard week at school can take both the sleep and the lifts; the log can't see that.

## The test
One tap starts it: every other workout with it, for up to eight weeks, so everything else falls evenly on both sides. For sleep it is just aiming for more; the short nights that come anyway are what it is compared with, so that one shows less. Only new days
count.
- **From week 4, once:** a first word as soon as there are four days on each side ("So far it points the same way ... It is too early to trust, so keep going"), mostly in week 5. By week 6 it says so if too little is logged. It is no answer: with nothing there, it still pointed the same way for 23 in 100.
- **From week 6:** a very clear one is over (at most 1 in 100 by chance).
- **Week 8:** the answer.

Then the Coach says "So it holds for you", "So it was most likely chance", or asks. It is one of the things being tried
([coach/IN-APP.md](coach/IN-APP.md), "Did it work?"), one at a time, and Undo takes it away. What has been tested is not brought up again for 300 days; one left without an answer comes back after twelve weeks at the earliest. Sleep or food stays out when they asked not to hear about it.

## How often it is right
Counted 29 Dec on made-up people who train three or four times a week for 13 months (`tests/progress/people.ts`). Each was looked at 13 times, once in four weeks.

| 200 people with no pattern at all | Told of one in a whole year |
|---|---|
| an ordinary log (600 people) | 23 (4 in 100) |
| nearly everything logged | 8 (4 in 100) |
| form and habits both swing by the week | 10 (5 in 100) |
| the same top set for weeks (800 people) | 25 (3 in 100) |
| one workout in five in the morning | 6 (3 in 100) |
| mornings with a set less of everything | 7 (3.5 in 100) |

| 100 people with a real one | Found within the year | Told of a wrong one |
|---|---|---|
| an hour more sleep gives 2 % | 88 | 1 |
| the same, only 4 in 10 nights known | 74 | 4 |
| the same, with the same top set for weeks | 89 (69 by the best set) | 5 |
| an hour more sleep gives 1 % | 30 | 1 |
| 40 g more carbs gives 3 % | 95 | 1 |
| the same, with the same top set for weeks | 95 (72 by the best set) | 3 |
| oats before give 4 % | 64 | 0 |
| the same, with the same top set for weeks | 67 (37 by the best set) | 1 |
| oats, only a third of the meals logged | 42 | 1 |
| mornings are 4 % better, one workout in five | 100 (never asked before) | 1 |
| training the day before costs 4 % | 61; most of the others hardly ever train two days in a row | 0 |

"Found" means the right question, or carbs for a food and the other way round.

- **Hard weeks that take sleep, food and form at once** (200 people): 20 were told of a pattern, mostly sleep. It really goes together there, but it isn't the reason. That is what the careful words and the test are for.
- **How long until it says something** (100 people each, from the first day they log, of those it was found for): half within 29 weeks for sleep at 2 % an hour, carbs at 3 % and oats at 4 %; 41 to 45 weeks with a thin log. At 26 weeks it had found 35, 45 and 25 in 100. Somebody who brings a year of old data along starts with that year.
- **The test, as it runs in the app** (oats before every other workout, 400 people with nothing there, 200 for each real one):

| in 100 | "It holds" | already said before week 8 | "Chance" | It asks |
|---|---|---|---|---|
| a real 4 % | 95 | 89 | 0 | 5 |
| a real 2 % | 62 | 37 | 11 | 27 |
| nothing there | 6 | 2 | 72 | 21 |
| a real 4 %, with the same top set for weeks | 92 | 79 | 1 | 7 |

- **Why not shorter:** the newest two sessions of a lift have no later ones to be held against, so after three weeks there are about 4 days to compare, after four 7. At four weeks only 31 to 34 in 100 had enough days at all, and a real 4 % was clear for 26 in 100.
- These are made-up people. Real logs are messier, so expect it to find less.

Count some of these again: `PEOPLE=200 npx vitest run tests/progress/patterns.test.ts` (writes `/tmp/patterns-count.txt`).

## Idea, not built
Much of what it can't tell comes from one thing: nobody knows when the food was eaten. When a day is told in one go, the Coach could ask one short question, only on a day with a workout: "Which of that did you have before training?" Omar decides.

## Not in it
Other results than lifting (sleep after a late workout, the weight), and a page with everything it noticed: that is number 5 of
Omar's five ideas ([INVENTORY.md](INVENTORY.md)). `patterns(t)` and `patternNote` give such a page what it needs.
