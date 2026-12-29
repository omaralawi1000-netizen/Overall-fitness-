# Home that is ready when he is

**A plan, 29 Dec 2026. Nothing here is built.** Omar: "I want it to be adaptive … It shows the widgets when you need them … they move around … Also the text",
"everybody is different, so they need to adapt to it". And later the same evening: "The coach can get them itself. I want the coach to be independent. I don't
want it to be fixed on anything … the morning, should it not be my summary of what's going on today? … That's what I want the coach to decide that day."
How the app learns from him is [learning.md](learning.md); this is what Home does with it.

## The one way
**The Coach decides what Home says. What he usually opens decides which widget stands on top. The app keeps the figures true and the screen still.**

1. **The Coach writes Home itself:** the line, the big number, the button, and what a tap on the line gives. No list of subjects, no order, no ready-made
   sentences. A morning can be the whole day in a line, one important thing, his night, breakfast, a win, a question, or nothing. Silence is a real answer.
2. **It thinks before he opens the app,** and writes the day ahead in a few **pages** ("until the workout starts", "from 17 on"). He never waits.
3. **The widget on top follows his habits,** counted. The Coach lifts another one only when its line is about it.
4. **Nothing changes while he looks.** Only between two openings.
5. **What he placed by hand wins,** always.
6. **The app owns only what must be right:** the figures, his own arrangement, the undo, and what stands there without internet or a key. Today's five moments
   (`src/home/moments.ts`) stay for that, and for looking back and ahead in the day.

## What the Coach gets, and gives back
**Gets**, as facts, never as orders: who he is and what he told it; last night and what is usual; what is done, planned and missed; what the next workout asks for;
food and weight; the calendar, if he allowed it; what he usually opens at each hour; what it said the last days and what happened after; its own notebook.

**Gives:** one to five pages: from, to, until what · the line (75 characters, two lines on the phone) · what a tap gives (often nothing) · which number · which button ·
another widget on top, if the line is about it. Between the pages Home shows the numbers without words.

**Checked by the app before it shows:** every figure must be in what the Coach got (`inventedPersonalNumbers` in `src/coach/slips.ts` does this for answers already); figures that
move are written as [left] or [steps] and filled in when he opens; the number exists and doesn't count down to something that has begun. A page that fails is left out.

**What its instructions must hold** (each of these was a real fault in the test): lead with the newest thing that matters to him; say each thing once; advice only when today's
facts call for it; the number is the one the line is about; never claim a cause; not logged is unknown; pages are true whatever happened since; the tap is empty unless it gives
something new. The text itself lies with the test (below) as `RULES-next.md`.

## When it thinks
| When | Why |
|---|---|
| once in the morning, when the night has come in from the watch, or when he is usually up | the big one: what is this day about? |
| when something real changed: a workout finished, a planned one long past, a plan moved, a break or illness told, a new clash in the calendar | the pages it wrote no longer fit |
| in a talk with him | the answer can carry new pages, at no extra call |

- **Never more than four a day,** half an hour apart, and never for a meal or a glance. In the test 34 thoughts covered 26 days.
- **The last one of a day also writes tomorrow's first page,** without the night. So something of the Coach's stands there when he wakes before the watch has handed over.
  That happens: Samsung says itself that sleep reaches the phone and Health Connect late at times ([Samsung](https://developer.samsung.com/health/blog/en/managing-sleep-data-with-samsung-health-and-health-connect)).
- **Is he quicker than the Coach?** The page from the night before, or the app's own words. The new one waits for the next opening.
- The phone wakes the app for this by itself. The permission to read the watch in the background is in the app already (`Watch.kt`); the waking isn't.

## What it costs
- **An estimate, not measured:** about 5,000 pieces of text in and 1,300 out, at Sonnet's price ($2 and $10 a million, [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)): 2 to 2.5 cents a thought, as much as a message
  (2.5 cents, measured 29 Dec). **Two or three a day: about 40 cents a week, $1.50 to $2 a month (10 to 15 kr).** Opus costs double.
- It spends on his key without him pressing anything. So it needs his yes, a switch, and its own line in Settings where the month's spend stands.
- The widgets and the counting cost nothing.

## Not the same every day, and learning from what he ignores
- **It sees its own last fourteen days:** what it said, and what the app saw after: he did it, did something else, opened the tap, answered, struck it out, or *can't tell*.
- **No tap isn't a no** (Omar, 23 Dec). A line that was only read looks the same as one that was ignored, so it is written down as "can't tell".
  What counts: he does the opposite twice, leaves a question three times, or says it.
- **A notebook of eight short lines** about how to coach him ("bored of hearing about sleep"). Written by the Coach, only about how to talk to him, never a claim about his body
  ([patterns.md](patterns.md) counts those). He can read it and strike lines out on the page "What I've noticed" (step three in learning.md).

## The widgets
**Two change places, the rest stand still.** The one he needs goes to the wide place on top, where it shows more; the one that lives there goes to its place, small. Both sizes are in the app
already. When the time is over they are back. Letting all of them move was right just as often, and the thing he looked for had moved nearly twice as often (12 against 7 in 100).

**Who goes up, in this order:** 1. what is going on (a workout under way or next, a night just in, the weigh-in he does most mornings, a meal he logs around now); 2. what he opens most at this part
of *his* day, counted from when he got up and not from the clock: at least four times and half of them; 3. what he opens most at all.

- **Back within ten minutes:** the same picture, unless something was logged or finished.
- **Moved by hand:** that is the new arrangement, and the trade goes on around it. Hold the top one, *Keep it here*: it never trades again until he says so.
- **A widget with nothing in it never goes up.** Somebody without a watch never sees sleep there.

**It isn't new to him by surprise:** pictures of the two changing places go to Omar before it is built.

## Place
**Not now.** Knowing "at the gym" made the top widget right in 1 to 2 more of 100 openings for strangers, and in none for his kind of week: the plan and the hour already say it.
- What it would cost: "while using the app" is enough if the phone is only asked when Aven opens, so next to no battery. Knowing it *before* he opens needs "all the time"
  ([Android](https://developer.android.com/develop/sensors-and-location/location/permissions)), which is a lot to ask of a friend for that little.
- Trips come from the calendar, from what he says, and from the phone's time zone.
- If it ever comes: only "at the gym", learned from where he starts workouts, kept on the phone, never a trail, never sent.
- One thing to fix for friends anyway: the sun on Home is Aarhus for everybody (`HERE` in `src/home/told.ts`).

## Day one, and the weeks after
- **Day one:** the answers from the first talk are enough for the Coach. "Half marathon in May. First stop, Saturday's run." The widgets go by what is going on.
- **First week:** the top widget is right in about half of the openings (51 of 100). **After four weeks:** 64.
- **For friends:** the same for everybody, and each one's own. Somebody who logs no food never hears about protein.

## When it is wrong
- **Hold the line:** *Why this?* (the one sentence the Coach wrote beside it) · *Not this again* (goes in the notebook, with Undo).
- **Hold the top widget:** *Why?* ("You open this most evenings") · *Keep it here* · *Not at this time*.
- **Or say it:** "stop talking about my sleep". It holds at once.
- **Off:** one switch, and Home is as it is today.

## A week, as the stand-in Coach really wrote it
| | What Home said |
|---|---|
| Tuesday, record in reach | "Bench 62.5 today. See if a 9th rep is in there." |
| Wednesday, mum's birthday | "Your mum's birthday today. Catch her before school." |
| Thursday, school until late | "Group project at 2, Pull at 4." |
| a missed workout | "No gym this morning? It can wait. Want a new slot?" |
| a trip | "Enjoy Jonas's. See you Tuesday." The next days: nearly silent |
| ill | "How's the throat? Training's off today." |
| all five sessions done | "All five sessions done. First week ever." (clumsy, and it stands as it was) |

**A nurse on night shifts, no food, no weight:** the day starts at 15:00 when she gets up. "Emma weekend. Go have fun." · "Last night shift. Then Skagen."
**A father without a watch, losing weight:** "You're ahead of your own pace. No need to eat any less." · "Morten's home sick. Go only if the morning allows."

## Tested, free, on made-up people
**The widget on top**, `tools/learning/home.ts`: 300 strangers drawn by lot, four months, each opening for one thing. Of 100 openings the right widget was on top:

| | right | moved for nothing |
|---|---|---|
| your week always on top (as today) | 22 | 0 |
| what they open most, always on top | 47 | 1 |
| the same clock for everybody (sleep in the morning, food at noon …) | 39 | 34 |
| what they open most at this hour | 56 | 16 |
| **the plan** | **62** | 17 |
| the plan and "at the gym" | 64 | 16 |

A clock for everybody is worse than standing still. The plan beat standing still with their favourite on top for 268 of 300.

**The words**, by helpers playing the Coach (Sonnet), one day at a time without seeing the next:
- **Round one,** four people, 26 days. A judge saw each morning beside what the app says today, in random order: **the Coach's 26 of 26 times.** But 50 faults in its whole days: said again (9), nagging (6),
  wrong figures or facts (6), doctor talk (4).
- **Round two,** better instructions, 18 other days: 7.2 of 10 on average, 23 faults: **3 wrong facts** (one: "two nights left" where it was one), said again 4, nagging 1, doctor talk 0.
- **The widget on top, chosen by the Coach:** right in 50 of 89 openings, by counting 67. In round two, with the counting as the start and the Coach free to choose another: 45 of 75, counting alone 50. That is why habits decide it.

**What this doesn't show:** the people, their days and why they open the app are invented here. The judge is a Claude too, and could tell the two styles apart. The real Coach, a real person and the price
are untried. Days, answers and verdicts: `aven2/adaptive-2026-12-29/` in the shared folder.

## How others do it
- **Oura** picks what stands first through the day, by goals and what changed ([Oura](https://ouraring.com/blog/new-oura-app-experience/)). The closest to this.
- **Samsung's Now Brief** is what to stay away from: "even my Galaxy S26 Ultra can't make Now Brief look useful" ([SammyFans](https://www.sammyfans.com/2026/03/22/even-my-galaxy-s26-ultra-cant-make-now-brief-look-useful/amp/)). It fills a fixed set of cards every day, whether there is something to say or not.
- **Google's health coach** got called wordy, and more so the more it knew ([Pulse](https://www.pulse.bot/wellness/news/google-healths-ai-coach-falls-short-of-replacing-personal-trainers-c50d721a-1c28-4296-9486-db6753cbb39f/)). Hence 75 characters and silence.
- **Microsoft's menus that rearranged themselves** felt random, and most customers turned them off; "unless it does a perfect job", it is "usually worse than no customization at all"
  ([Jensen Harris](https://learn.microsoft.com/en-us/archive/blogs/jensenh/combating-the-perception-of-bloat-why-the-ui-part-3-2)). Hence two that trade and the rest still.

## What to build, in this order
1. **The Coach writes Home,** in the test app, behind a switch: the facts, the pages, the check, thinking in the morning and after a real change. The look stays as it is: the line, the number and the button are there.
   First with stand-ins on new days, then a week on his own phone and key.
2. **The two widgets that trade places,** after he has said yes to pictures.
3. **Hold: why, not this again, keep it here,** and the notebook on "What I've noticed".

**Is it working?** After two weeks: does he read it and want to know what it says tomorrow? One question to him, not a count. If he has struck out more than one line in five, or a wrong fact got
through twice, it goes back to the app's own words until that is fixed.

## Score
**8 of 10.** The biggest weakness: an independent Coach will sometimes say something slightly off, and no check catches all of it: figures yes, "two nights left" no.
Second: nobody real has used it. Codex and Gemini haven't seen it yet.
