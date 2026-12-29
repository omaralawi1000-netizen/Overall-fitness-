# How Aven learns from the person who uses it

**A plan, 29 Dec 2026. Nothing here is built unless it says so.** Omar: "the coach keeps and the app keeps like learning from me and
everything like that in a very very good way. Which way would that be, and how would it be the best way possible?" It holds three of his
five ideas together (ready before he asks, stop asking what he always skips, "What I've noticed"); the other two are built
([INVENTORY.md](INVENTORY.md), [patterns.md](patterns.md)).

## The one way
**The app plays a quiet guessing game against the log.** Before he eats, trains or answers, it guesses in silence what he will do. Then it
looks at what he really did. Only guesses that keep coming true are used, and first where a wrong one costs him nothing. What he *says* is
true at once. Everything it uses can be seen, asked "why?", and struck out with one tap or one sentence.

1. **Told once is enough. Seen has to come true a few times.** "You told me" and "I noticed" are never mixed up on the screen.
2. **One learner, one list of questions.** What does he eat now? When does he train on a Monday? How long does he rest after squats? Does
   he answer this question? Each is one row: what counts as the same, which kinds of day matter, where the answer shows, what a wrong one
   costs. A new thing to learn is a new row, not a new rule in another file.
3. **Worked out from the log every time, not kept.** Take a wrong log away and the lesson built on it goes too. A better rule works on the
   whole old log at once, also one brought in from a backup. Only what the log can't show is kept: his yes or no to a lesson, and what was
   offered and what he did with it.
4. **The app counts, the AI understands words.** An idea from the AI is only a thing to look at; the app counts it on new days before
   anybody hears of it.
5. **It gets things ready and he confirms.** It never writes down something it didn't see, or it would soon be learning from its own
   guesses. Doing something by itself needs his yes, once, and shows every time.
6. **Screens stand still.** What stands in a fixed place changes, never the place.

## What is worth learning
The test: **would something be different tomorrow because of it?** If not, it isn't kept.

| Learn | From | Then |
|---|---|---|
| His words ("my shake") | what he says, and what he corrects | understood next time (built, `src/coach/learned-words.ts`) |
| What he has at each meal, how much, on which kind of day | the food log | ready with one tap |
| When he eats, trains, writes things down | the times in the log | the right thing at the right hour |
| How he really trains: rests, first weights, jumps, swaps, what he drops | the workout log, what he changes | filled in his way |
| What he doesn't want to hear or be asked | no answer three times, or "don't ask" once | it stops |
| How he wants to be talked to | his words and thumbs | the Coach's length and tone |
| What works for his body | [patterns.md](patterns.md) and "Did it work?" | one careful sentence and a test |

**Not worth it:** a single odd day, his mood or character, why he didn't log, what a tap "means".

**Taps and time**, which he asked about, say less than they seem to: how long somebody looks at a page has no steady link with how useful
it was ([Kelly and Belkin](https://doi.org/10.1145/1008992.1009057)), and no tap doesn't mean not useful (Omar, 23 Dec). Three things are
worth keeping, as counts per day, on the phone, never sent to the AI: what he searches for and doesn't find, how long he really rests and
trains (already in the log), and which page he opens first at an hour (for one offer: "Open on Food at lunch?").

## From seen once to trusted
The numbers are where to start, not laws. How sure it must be depends on what a wrong guess costs him ([Horvitz](https://erichorvitz.com/chi99horvitz.pdf): do nothing, ask or act, by the price of each mistake).

| The app | A wrong one costs | Needs |
|---|---|---|
| puts it among three to pick from | a glance | seen once |
| fills in a number he can change (grams, weight, rest) | one change | last time, or the same change made twice |
| says one thing out loud (the button on Home) | trust | right at least half of the last times like this one |
| stops asking something | he misses it | three times in a row without an answer; it then waits on a page, and tries again after four weeks |
| asks "should I always do this?" | an interruption | right five of the last six; asked once |
| does it by itself | a wrong log | his yes |
| says something about his body | a wrong belief | the strict count in [patterns.md](patterns.md) |
| changes his plan or goal | weeks | always his yes |

"The last times like this one" is played back from the log: *what would I have said before each of the last ten, and was that right?* So it
knows how good it is from the first day, on an old log too, and can say it: "right 9 of the last 10 weekdays".

- **Kinds of day:** this weekday; a day with a workout, with practice, or neither; weekday or weekend; any day. The one with the best record speaks.
- **The meal's own day counts, not the moment he writes it.** Yesterday's dinner put in this morning gets yesterday's three.
- **What he looked up himself counts four times as much as a tap on the app's guess.** Without that it holds on to what it said itself.
- **For now, or from now on?** "My knee hurts today" ends by itself. The Coach says which it took it for ("until Sunday"), so he can put it right.

## How it forgets
- **By times, not by days.** The latest times count most. Leg day comes once a week and breakfast every day, so days would be unfair to one of them.
- **Not logged is unknown,** never a no. Sick days, holidays and days without a log count for nothing.
- **"My days are different now"** (a new job, summer, an injury) starts a new page: what it had *seen* starts over, what he *told* stays. It is the
  fastest way by far to put it right (below). The Coach may ask it once after a long gap, in the line it already has there ("should the week look different for now?").
- **Told, but he does something else:** four of the last five times otherwise, and the Coach asks once: "You said Fridays, but it has been Saturdays lately. Change it?"
- **Not seen for 120 days:** not used. The log itself is never touched.

## How a wrong guess is put right
- **By itself:** he logs something else, and that is a miss. Whatever is wrong more often than right is no longer said.
- **One tap:** hold the guess: *Why?* ("Your last 5 of 6 Mondays"), *Not any more*, *Never*. Not any more: gone until he has done it himself twice again. Never is never. Undo on both.
- **One sentence:** "stop suggesting skyr", "that was only because practice was cancelled" (that day stops counting).
- **The page "What I've noticed":** you told me, I noticed (with how often it was right), and what went quiet.

## What the app counts and what the AI is asked
| The app, free and without internet | The AI |
|---|---|
| guesses, plays back, forgets, goes quiet | turns his sentence into a lesson or a correction, and says for how long |
| picks the few lessons that matter for a message | uses them, and says "you told me" or "I noticed" |
| counts whether an idea holds, on new days only | at most once a week: up to two ideas of what to look at |

The best model noticed that something it remembered was out of date in only 55 of 100 cases ([STALE](https://arxiv.org/abs/2605.06527)). So what still holds is the app's job.

## The first week
| Day | What he feels |
|---|---|
| 1 | Said once, it holds. A friend who told the Coach his usual breakfast has it ready |
| 2 | "Same as yesterday" is among the three, with the amounts he had |
| 4 | The first right guess, mostly breakfast |
| 5 to 7 | Rests and weights are filled in the way he changed them; a question he let stand three times is gone |
| Sunday | Three lines: "This week I learned", each with keep or wrong, and how often it guessed right |

**No finding about his body in week one.** Gemini suggested one from two short nights; two is chance. The first reward is less work.

## With a thin log, and for friends
- It counts times it knows, so gaps slow it down and don't make it wrong. Somebody who logs one meal in three gets the first right guess on day
  12 instead of 4, and it is still among the three nearly as often (56 against 59 in 100).
- Guesses make logging cheaper, and that is what makes the log less thin. It is why the meals come first.
- **Friends:** the answers in the first talk are "told", so they hold from day one; one question more is worth it: "What do you eat on a normal
  day?" Everybody starts with an empty page. Nothing goes from one person to another.
- **Words for friends, to be checked before they join:** "Your log stays on your phone. When you talk to the Coach, what it needs to answer goes to Claude. What you tap and for how long never does."

## What it costs
- **Guessing: nothing.** One guess with its playback took 0.2 thousandths of a second on a computer; not measured on a phone. It runs after a save, never while he waits for a tap.
- **The Coach:** about twelve short lines more to read, some 300 tokens: under a tenth of a cent a message (a message costs about 2.5 cents, measured 29 Dec).
- **The weekly look:** about 3 cents a week (8,000 tokens in, 1,000 out, at the everyday model's price of 9 Dec), not measured. Only when there are at least four new days.

## Played through on made-up people
Free, no AI: `tools/learning/play.ts` (`FROM=1000`, 30 of each; the rule was tuned on others). Fourteen kinds of people, four months, a guess before every meal. "Right" is the same meal, give
or take one food. In 100 logged meals:

| | Today's rule: said, right / wrong | The plan: said, right / wrong | The plan: among three |
|---|---|---|---|
| eats much the same | 33 / 40 | 25 / 19 | **59** |
| logs one meal in three | 12 / 8 | 23 / 17 | **56** |
| cooks a new big pot every Sunday | 32 / 49 | 26 / 20 | **62** |
| another breakfast on training days | 27 / 45 | 29 / 16 | **59** |
| never the same thing | 1 / 12 | 0 / 1 | 22 |

**What it changed in the plan:**
- **Three to pick from beat one clever guess.** These people vary, so with one guess nobody could get more than about 47 of 100 meals. Three in a fixed place get 59, and *any* sensible count does that.
  Where it stands matters more than how clever it is. So the three are as plain as can be: **what he had last time, and the two he has most often on a weekday or in the weekend.**
  Anybody can understand that, and it never needs explaining. The playback only decides whether one is said out loud, and that one then stands first.
- **Breakfast is easy, dinner isn't.** Said out loud and right: breakfast 67 in 100, dinner 2. Among three: 85 and 32. So at dinner it mostly keeps quiet and shows the three.
- **Three skips, not two.** For a question somebody answers half of the time, going quiet after two loses 79 of 100 answers, after three 63. Somebody who never answers is asked five times in four months instead of four. The Coach's notices use two today.
- **Telling beats tapping.** A new job on day 60: the new breakfast is among the three on day 2 whatever he does. Said out loud it is right on day 8 by itself, day 7 after *Not any more*, **day 4** when he says his days are different.

**Where it goes wrong:**
- **After a change** it says about 16 wrong breakfasts in two months; 11 of them nobody could have guessed. Told: 9.
- **He takes a guess that isn't quite what he ate.** With 3 in 10 wrong guesses taken, 8 in 100 logs are untrue (15 with today's rule). The app can't see it. The button must say exactly what it logs, with amounts.
- **He tells the Coach something that isn't so.** The first right guess comes on day 8, later than if he had said nothing (day 4). It recovers by itself.
- **Back after two months:** right on day 1 if he eats the same, day 7 if not.
- The numbers hardly move when the rule's own numbers do. But these are made-up people: what they show is which way is better, not how good it will be.

## What the app learns today
All built, each with its own rule. Only the first two can be seen by him, and none can be asked why.

| What | Rule | Where |
|---|---|---|
| things he told the Coach | at once | `MemoryCard`, `docs/COACH.md` §1 |
| his words | his own at once, an everyday word the second time | `src/coach/learned-words.ts` |
| the usual meal on Home's button | 4 of the last 14 days | `src/home/usual.ts` |
| usual foods, in the same order at breakfast and dinner | often, half after 30 days | `src/food/recent.ts` |
| usual amount | 3 times in 120 days, most of them close | `src/food/recent.ts` |
| which food a word means | logged 3 times | `src/food/sure.ts` |
| which meal it is at this hour | 4 days in 90, 60 in 100 | `src/coach/actions.ts` |
| when and how long he trains | the middle of the last 8 and 5 | `src/home/usual.ts` |
| his own weight jumps, a better or worse level | twice in a row | `src/engine/training.ts` |
| notices left alone | two, then a month | `src/coach/notice.ts` |
| whether a change worked, patterns | weeks, strictly counted | `src/coach/worked.ts`, `src/progress/patterns.ts` |

They stay where they work. They move over to the one learner when that part is built, one at a time, each with its tests. The old app also learned
from moved, swapped and undone things ([INVENTORY.md](INVENTORY.md) item 16); that comes back as rows here.

## How others do it
- **Google Nest** needs two similar changes: two weekdays in a row teach all weekdays, and it follows less quickly after the first week ([Google](https://support.google.com/googlehome/answer/9247510)). Its newer one lets people choose between doing it and suggesting it.
- **MacroFactor** shows what you often have around this hour, on top, and a swipe takes one away for that hour ([help](https://help.macrofactorapp.com/)). The nearest to our three; it doesn't know training days.
- **Fitbod** learns from what you skip, replace and take out, beside "more" and "less" you say yourself ([Fitbod](https://fitbod.me/blog/recommend-more-less-exclude)).
- **WHOOP** (May 2026) has a page with all it remembers, to edit, delete or turn off; something over is remembered but no longer coached on ([WHOOP](https://www.whoop.com/us/en/thelocker/my-memory-whoop/)). It is what you *told* it. We add how often a guess was right. **Oura** lets you see and delete too.
- **Copying the likely thing into one fixed place was faster and liked best; moving things around wasn't** ([Gajos and others, 2006](https://kgajos.seas.harvard.edu/papers/kgajos-avi06.pdf)).
- **People eat the same things:** for the middle MyFitnessPal user 40 in 100 foods were ones from the week before; at breakfast 50, at dinner 17, and weekdays more than weekends ([Liu and others, 2019](https://arxiv.org/abs/1909.07683)).
- **Suggestions wear off:** a tip to walk gave 66 % more steps at first and 14 % over the whole study ([HeartSteps, 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6401341/)). So less of what is ignored, and nothing that talks every day.
- **Typing it all in is a main reason people stop with health apps** ([Krebs and Duncan, 2015](https://mhealth.jmir.org/2015/4/e101/)).
- **Systems that learn from what they themselves suggested make people more alike without serving them better** ([Chaney and others, 2018](https://arxiv.org/abs/1710.11214)). That is why a tapped guess counts a quarter.

## What Codex and Gemini said
Both got the same open question on 29 Dec, alone, without seeing this answer and with nothing from his log.
- **All three of us agree:** told once holds; seen needs repeats; the app counts and the AI reads words; Undo on everything; not logged is never a no; no training of a model, no map of his taps.
- **Taken from Codex:** a new job or injury starts a new page without losing the old one; keep *when it happened* apart from *when he wrote it down* (the log already does); ask the app too whether what it learned really helped him.
- **Taken from Gemini:** three skips, not two; "for now" or "from now on" on everything said; a wrong guess may not come straight back; "you told me" apart from "I noticed" (all three had it).
- **Not taken:** Codex's half-life in calendar days (a quiet month would wipe true things) and its $0 a day (it took the AI to run on the phone); Gemini's card about his body on day 7, shortcuts that move around by themselves, counting hits without misses, and pages where he stalls as a sign (a phone put down looks the same).

## What to build, in this order
**First: three to pick from, and it remembers what he took.** Felt in days.
1. The guess and its playback, in one file with its list of questions, tested on the made-up people here. Meals first.
2. Three whole meals with their amounts on top of the "Usual" list where he adds food, for this meal and this kind of day, one tap each, one Undo. Home's button says the first one only when it is right at least half the time. No new look: the row and the button are there.
3. A log made from a guess is marked as one. This can't be made up later, so it goes in now.
4. Hold a guess: *Why?*, *Not any more*, *Never*.
5. Played over an old log on Omar's PC, free, before it goes on a phone. The numbers stay out of the repo.

**Second: it stops asking, and the Coach knows what it knows.**
1. One rule for every question and notice: three in a row without an answer and it waits on a page.
2. "My days are different now", "stop suggesting…", "that was only because…", said to the Coach.
3. The few lessons that matter go with each message; "You said Fridays, but…" once.

**Third: the page "What I've noticed"** and Sunday's three lines. Omar sees the look first.

**Then:** rests, first weights, swaps and dropped exercises as rows; "log this every weekday" with his yes; the weekly idea from the AI.

**Is it working?** Two weeks after the first step is on his phone: at least half of his logged meals come from the three, what is said out loud is right at least
half the time, and no wrong guess stays longer than a week. If fewer than a third come from the three, the place is wrong: fix that before building the page.

## Score
**8.5 of 10.** The biggest weakness: it learns only from what gets logged, and its first proof is on made-up people. If nobody logs, it has nothing to be good
at. That is why the first step makes logging cheaper instead of making the app look clever.
