# How Aven learns from the person who uses it

**A plan, 29 Dec 2026. Built so far: the first step, "three to pick from". Nothing else here is, unless it says so.** Omar: "the coach keeps and the app keeps like learning from me and
everything like that in a very very good way. Which way would that be, and how would it be the best way possible?" It holds three of his
five ideas together (ready before he asks, stop asking what he always skips, "What I've noticed"); the other two are built
([INVENTORY.md](INVENTORY.md), [patterns.md](patterns.md)).

## The one way
**What he says holds at once. What he does is counted: "5 of your last 6 weekdays". What it learned makes the next thing one tap, and he can
always see why and strike it out.**

1. **"You told me" and "I noticed" are never mixed up.** The first holds at once, the second has to be counted.
2. **One way to count, one list of questions.** What does he eat now? When does he train on Mondays? How long does he rest after squats? Each is
   one row: what counts as the same, which days are alike, where the answer shows. A new thing to learn is a new row, not a new rule in another file.
3. **Counted from the log every time, not kept.** Take a wrong log away and the lesson goes too. It works on an old log from the first minute.
   Only what the log can't show is kept: his yes or no to a lesson, and which questions he let stand.
4. **The app counts, the AI understands words.** The AI turns "I always have skyr before school" into a lesson. It never decides what is true.
5. **It gets things ready, he confirms.** It never writes down something it didn't see. Doing something by itself needs his yes, once, and shows every time.
6. **Nothing moves while he looks.** Between two openings the widget he needs may change places with the one on top; what he placed himself stays ([adaptive.md](adaptive.md)).

The first version of this plan had a cleverer way of guessing. Codex asked whether it beat simply showing the meals he logs most. It was tested on
strangers, and it didn't (below). So the counting is as plain as it can be, and nobody needs it explained.

## What is worth learning
The test: **would something be different tomorrow because of it?** If not, it isn't kept.

| Learn | From | Then |
|---|---|---|
| His words ("my shake") | what he says, and what he corrects | understood next time (built, `src/coach/learned-words.ts`) |
| What he has at each meal, and how much | the food log | ready with one tap |
| When he eats and trains | the times in the log | the right thing at the right hour |
| How he really trains: rests, first weights, jumps, swaps, what he drops | the workout log, what he changes | filled in his way |
| What he doesn't want to be asked or told | no answer three times, or "don't ask" once | it stops |
| How he wants to be talked to | his words and thumbs | the Coach's length and tone |
| What works for his body | [patterns.md](patterns.md) and "Did it work?" | one careful sentence and a test |

**Not worth it:** a single odd day, his mood or character, why he didn't log, what a tap "means".

**Taps and time**, which he asked about, say less than they seem to: how long somebody looks at a page has no steady link with how useful
it was ([Kelly and Belkin](https://doi.org/10.1145/1008992.1009057)), and no tap doesn't mean not useful (Omar, 23 Dec). Three things are
worth it, as counts per day, on the phone, never sent to the AI: what he searches for and doesn't find, how long he really rests and trains
(already in the log), and which page he opens first at an hour (for one offer: "Open on Food at lunch?").

## From seen once to trusted
How much it needs depends on what a wrong guess costs him ([Horvitz](https://erichorvitz.com/chi99horvitz.pdf): do nothing, ask or act, by the price of each mistake).
The numbers are where to start, not laws.

| The app | A wrong one costs | Needs |
|---|---|---|
| puts it among three to pick from | a glance | last time, or often |
| fills in a number he can change (grams, weight, rest) | one change | last time, or the same change made twice |
| says it by name on Home's button | trust | the same **5 of the last 6** times on days like this |
| stops asking something | he misses it | **three in a row** without an answer. It then waits on the page and tries again after four weeks, then after eight |
| asks "should I always do this?" | an interruption | **12 of the last 14**, he logs that meal most days, and it asks once |
| does it by itself | a wrong log | his yes |
| says something about his body | a wrong belief | the strict count in [patterns.md](patterns.md) |
| changes his plan or goal | weeks | always his yes |

- **Days like this:** a weekday or the weekend. Training planned or not was tried too and left out: it gave Home's button two more right names in 100 meals and two more wrong ones, and the three nothing.
- **The meal's own day counts, not when he writes it down.** Yesterday's dinner put in this morning gets yesterday's three.
- **It speaks of what he logged, not of his life:** "of the breakfasts you logged". Somebody who only writes down the breakfasts at home has a habit the app can't see.

## Told, and for how long
- **An end date when it is only for now.** "No squats this week, my knee": the Coach's answer says "Remembered until Sunday", with Undo. No extra tap to confirm.
- **An order holds** ("never suggest skyr") until he takes it back.
- **A description gives way to the log.** "I'm skipping breakfast these days" is true today. When the log says otherwise three times, the Coach asks once: "You said you skip breakfast. Is that over?"

## How it forgets
- **By times, not by days.** The last 6 times decide what is said by name, the last 21 what is often. Leg day comes once a week and breakfast every day; days would be unfair to one of them.
- **Two misses and the name is gone** from Home. The new thing is among the three the next day.
- **Not logged is unknown,** never a no. Sick days and holidays count for nothing.
- **A thing he stopped doing:** three days with other food logged and not that meal, and Home no longer names it, until he has logged that meal again. It is his no to the button, not a claim that he didn't eat.
- **Not seen for 120 days:** not used. The log itself is never touched.

## How a wrong guess is put right
- **By itself:** he logs something else.
- **Two taps:** open the guess: *Why?* ("5 of your last 6 weekdays"), *Not any more* (gone until he has done it twice again himself), *Never*. Undo on both.
- **One sentence:** "stop suggesting skyr", "that was only because practice was cancelled" (that day stops counting).
- **The page "What I've noticed":** you told me, I noticed (with the count), and what went quiet. Each with keep or wrong.

## The first week
What it is like when the steps below are built; day 2 comes with the first of them.

| Day | What he feels |
|---|---|
| 1 | Said once, it holds. A friend who told the Coach his usual breakfast has it ready |
| 2 | Yesterday's breakfast is one tap, with the amounts he had |
| 5 to 7 | Rests and weights are filled in the way he changed them. A question he let stand three times is gone |
| 7 to 10 | Home names his breakfast, when it really is one |

**No finding about his body in week one.** Gemini suggested one from two short nights; two is chance. The first reward is less work.

## With a thin log, and for friends
- Gaps slow it down and don't make it wrong: somebody who logs one meal in three has it among the three nearly as often (56 against 59 in 100).
- Three to pick from make logging cheaper, and that is what makes the log less thin. It is why the meals come first.
- **Friends:** the answers in the first talk are "told", so they hold from day one; one question more is worth it: "What do you eat on a normal
  day?" If that wasn't quite true, it gives way after two other breakfasts. Everybody starts with an empty page. Nothing goes from one person to another.
- **Words for friends, to be checked before they join:** "Your log stays on your phone. When you talk to the Coach, what it needs to answer goes to Claude. What you tap and for how long never does."

## What it costs
- **Counting: nothing,** and no internet. 0.04 thousandths of a second a guess on a computer, so it can't be felt; not measured on a phone. It runs after a save, never while he waits.
- **The Coach:** about twelve short lines more to read, some 300 tokens: under a tenth of a cent a message (a message costs about 2.5 cents, measured 29 Dec).
- No AI looking for ideas by itself. That was in the first version; both others said it chases noise, and patterns are already found by counting.

## Played through on made-up people
Free, no AI: `tools/learning/play.ts` (`FROM=1000`: other people than the ones the rules were tried on). Four months, a guess before every meal. "Right" is
the same meal, give or take one food.

**Strangers:** 150 people with everything drawn by lot: how many dishes they turn between, how often something new, weekends, training days, a pot for days, how much they log, when they change their ways. Of 100 logged meals:

| | By name: right / wrong | Among three |
|---|---|---|
| before (Home's button, 4 of 14 days) | 11 / 17 | 11 |
| simply the three he logs most | none | 39 |
| **the plan** (last time and the two most often; by name at 5 of 6) | 8 / 5 | **43** |
| **as it is built** (the app's own code; Home only when it was also the very same foods at 4 of 6) | 4 / 3 | **44** |
| the clever one that was in the first version | 7 / 5 | none |

**What it says:**
- **Three to pick from beat any one guess,** four times as often right as today's button. Where they stand matters more than how they are picked.
- **The clever one didn't earn its place.** The plan's three beat "the most logged" by only 4 in 100; it stays because it is as simple, and because the new breakfast is there the next day.
- **By name on Home:** right 8 of 13 times for strangers, 16 of 23 for somebody who eats much the same (today: 33 of 72). Mostly breakfast. Dinner is hardly ever named, by itself.

**People with one thing about them** (20 of each; built today → the plan, among three): eats much the same 33 → 59, logs one meal in three 12 → 56, a big pot every Sunday 32 → 62, never the same thing 1 → 22 and never a wrong name (today 11).

**Where it goes wrong:**
- **More than half the time the right meal isn't among the three** for strangers, and dinner is there 28 times in 100. Search, voice and the camera stay as important as they are.
- **New job on day 60:** the new breakfast is among the three on day 2. By name it says about 9 wrong ones in two months, and the new one from day 13.
- **He takes a guess that isn't quite what he ate.** Somebody with a new job who takes 3 in 10 wrong ones gets 3 untrue logs in 100 (today 15). The app can't see it, so the button says exactly what it logs, with amounts.
- **A question he answers half of the time** loses 63 of 100 answers by going quiet after three; after two, as the Coach's notices do today, 79.
- **"Should I always do this?" at 5 of 6 would ask everybody,** also somebody tossing a coin, because it looks again every day. At 12 of 14 it asks a steady person on day 14, and 36 in 100 coin tossers once in four months.
- **Made-up people** show which way is better, not how good it will be for Omar. Not played: amounts, the button going quiet after three days, and the end dates. Those are judgement.

## What the app learns today
All built, each with its own rule. Only the first two can be seen by him, and none can be asked why.

| What | Rule | Where |
|---|---|---|
| things he told the Coach | at once | `MemoryCard`, `docs/COACH.md` §1 |
| his words | his own at once, an everyday word the second time | `src/coach/learned-words.ts` |
| three meals to pick from, and the one on Home's button | last time and most often; by name at 5 of the last 6, the very same foods at 4 of them | `src/home/usual.ts` |
| "my usual breakfast", said to the Coach | nearly the same foods in at least a third of the last 21; else nothing is logged and it says so. Never yesterday's just because it was the last | `src/home/usual.ts` |
| usual foods, in the same order at breakfast and dinner | often, half after 30 days | `src/food/recent.ts` |
| usual amount | 3 times in 120 days, most of them close | `src/food/recent.ts` |
| which food a word means | logged 3 times | `src/food/sure.ts` |
| which meal it is at this hour | 4 days in 90, 60 in 100 | `src/coach/actions.ts` |
| when and how long he trains | the middle of the last 8 and 5 | `src/home/usual.ts` |
| his own weight jumps, a better or worse level | twice in a row | `src/engine/training.ts` |
| notices left alone | two, then a month | `src/coach/notice.ts` |
| whether a change worked, patterns | weeks, strictly counted | `src/coach/worked.ts`, `src/progress/patterns.ts` |

They stay where they work and move over one at a time, each with its tests, only when that makes something better. The old app also learned
from moved, swapped and undone things ([INVENTORY.md](INVENTORY.md) item 16); that comes back as rows here.

## How others do it
- **Google Nest** needs two similar changes: two weekdays in a row teach all weekdays ([Google](https://support.google.com/googlehome/answer/9247510)). Its newer one lets people choose between doing it and suggesting it.
- **MacroFactor** shows what you often have around this hour, on top, and a swipe takes one away for that hour ([help](https://help.macrofactorapp.com/)). The nearest to our three.
- **Fitbod** learns from what you skip, replace and take out, beside "more" and "less" you say yourself ([Fitbod](https://fitbod.me/blog/recommend-more-less-exclude)).
- **WHOOP** (May 2026) has a page with all it remembers, to edit, delete or turn off; something over is remembered but no longer coached on ([WHOOP](https://www.whoop.com/us/en/thelocker/my-memory-whoop/)). We add the count behind it.
- **Copying the likely thing into one fixed place was faster and liked best; moving things around wasn't** ([Gajos and others, 2006](https://kgajos.seas.harvard.edu/papers/kgajos-avi06.pdf)).
- **People eat the same things:** for the middle MyFitnessPal user 40 in 100 foods were ones from the week before; at breakfast 50, at dinner 17, and weekdays more than weekends ([Liu and others, 2019](https://arxiv.org/abs/1909.07683)).
- **Suggestions wear off:** a tip to walk gave 66 % more steps at first and 14 % over the whole study ([HeartSteps, 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341/)). So less of what is ignored, and nothing that talks every day.
- **Typing it all in is a main reason people stop with health apps** ([Krebs and Duncan, 2015](https://mhealth.jmir.org/2015/4/e101/)).
- **AI is bad at knowing when something it remembers is over:** the best one saw it in 55 of 100 cases ([STALE, 2026](https://arxiv.org/abs/2605.06527)). So end dates and counts are the app's job.

## What Codex and Gemini said
Both got the same open question on 29 Dec, alone, with nothing from his log. Then both attacked the first version of this plan: 5 and 6 of 10.
- **All three of us agree:** told once holds; seen needs repeats; the app counts and the AI reads words; Undo on everything; not logged is never a no; no training of a model, no map of his taps.
- **Their faults that were real, and are fixed above:** the clever guessing (out), five of six for "always" (now 12 of 14), told things that live for ever (end dates), a playback that could know the evening in the morning, half right as enough for Home (now 5 of 6), a dropped breakfast named for ever, and the AI's own ideas every week (out).
- **Not taken:** a confirm tap on everything he says (Undo does it without asking); counting an unlogged breakfast as a miss (he may just not have written it down); taps on a guess counting less (only the clever way needed that); a fixed "no dinner on Home" (5 of 6 keeps it quiet by itself, and Friday pizza may still get in); Codex's half-life in calendar days; Gemini's shortcuts that move around.

## What to build, in this order
**First: three to pick from. Built 29 Dec, on no phone yet.** Felt the next day. `src/home/usual.ts` (`mealsFor`), tests `tests/home/usual.test.ts`.
1. One function: for a day and a meal, up to three meals (last time and the two most often on days like this), and the one to say by name, if any. It takes the place of `usualMeals`; "my usual breakfast" to the Coach reads the same.
2. The three stand on top of the "Usual" list where he adds food, for the meal he is adding to: the foods and amounts. A tap opens one, ready: a tick takes a food out or in, a tap on a food changes its amount, up to four other foods he has at that meal stand under it, and one button logs it all, with one Undo. Until something is logged, nothing stands there. No new look: the rows and Home's button are there.
3. On the same page: *Why?*, *Not any more*, *Never*.
4. A food logged from the three says so in its own record (as `plannedAs` does for a practice). That can't be made up later, and it shows whether they help.
5. Played over an old log on Omar's PC, free, before it goes on a phone: `tests/home/usual-replay.test.ts` prints shares in a hundred and no food. Those numbers stay out of the repo.

What was settled while building it:
- **Nothing is logged by picking a meal.** Meals are alike far more often than they are the same, so one tap that saved it would fill the log with things he didn't eat. It opens ready to change instead, and the likely changes are one tap each.
- **Home's button does log with one tap,** so it only names a meal that was the very same foods most of the time.
- **The single foods under the three:** the ones he has at that meal come first. A meal nobody could guess usually has at least one of them.
- **How he mostly has it is what is shown,** with the amounts from the last time he had it like that. Skyr once without the berries is still "Skyr and blueberries".
- **"My usual breakfast"** to the Coach needs less than Home's button, 3 of the last 6, since he asks for it himself.
- **Something in that meal already:** the coffee came first, so only the rest of a breakfast with that coffee is offered. Another lunch is there: no lunches are offered.
- **Snacks more than an hour apart** are two, not one big one.
- **A food without a protein number** no longer keeps a meal off Home; the button then says "At least 20 g protein".
- **The rows stand still** while the sheet is open, and what he added with a + meanwhile isn't logged twice.
- **"Not any more"** ends when he has had it twice again by himself. **"Never"** is for that meal of the day only. Both are a record of their own (`lesson`), with Undo.
- Not in it: what he told the Coach he usually eats ("I always have skyr"), and *Why?* on Home.

**Second: it stops asking, and what he tells it gets an end.**
1. One rule for every question and notice: three in a row without an answer and it waits.
2. "Remembered until Sunday", and the one question when the log says otherwise.
3. "Stop suggesting…" and "that was only because…", said to the Coach.

**Third: the page "What I've noticed".** Omar sees the look first. On a Sunday the Coach says what it learned that week, only when there is something new.

**Then, one row at a time:** rests, first weights, swaps, dropped exercises; "log this every weekday" with his yes.

**Is it working?** Two weeks after the first step is on his phone: at least four in ten logged meals come from the three, and Home's name is right two of three
times. If fewer than one in four come from the three, the place is wrong: fix that before building the page.

## Score
**8 of 10.** The biggest weakness: it learns only from what gets logged, and its proof is made-up people. If nobody logs, it has nothing to be good at.
That is why the first step makes logging cheaper instead of making the app look clever.
