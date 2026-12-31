# Home that is ready when he is

**Plan of 29 Dec 2026, Omar's yes the same evening** ("Yes, it can.": the Coach thinks by itself on his Anthropic key. Then: "But it has to be worth it. It has to be fucking amazing.").
Steps one and two are built in the test app: the Coach writes behind a switch, and the new Home shows all its words at the top. On no phone yet. The widgets that trade aren't built.
His words: "I want it to be adaptive … It shows the widgets when you need them … they move around … Also the text", "everybody is different, so they need to adapt to it".
And: "The coach can get them itself. I want the coach to be independent. I don't want it to be fixed on anything … the morning, should it not be my summary of what's going on today? …
That's what I want the coach to decide that day." How the app learns from him is [learning.md](learning.md); this is what Home does with it.

## The one way
**The Coach decides what Home says. What he usually opens decides which widget stands on top. The app keeps the figures true and the screen still.**

1. **The Coach writes Home itself:** the line, the words that run on after it, the big number, the button, and what a tap gives. No list of subjects, no order, no ready-made
   sentences. A morning can be the whole day told in a few sentences, one important thing, his night, breakfast, a win, a question, or nothing. Silence is a real answer.
2. **It thinks before he opens the app,** and writes the rest of the day in a few **pages** ("until the workout starts", "from 17 on"). He never waits.
3. **The widget on top follows his habits,** counted. The Coach lifts another one only when its line is about it.
4. **Nothing changes while he looks.**
5. **What he placed by hand wins,** always.
6. **The app owns only what must be right:** the figures, his no's, his own arrangement, the undo, what it costs, and what stands there without internet or a key. Today's five
   moments (`src/home/moments.ts`) stay for that, and for looking back and ahead in the day.

## What the Coach gets, and gives back
**Gets**, as facts, never as orders: why it was woken; what he told it earlier that may matter today; last night and what is usual; what is done, planned and not logged; what the next workout
asks for; food and weight; the calendar, if he allowed it; what it said the last days and what the app saw after; his no's; its own notebook. **And it can look further back itself**, with the
same look into his log as in a talk (`src/coach/look-back.ts`), three times a thought at most.

**Gives:** one to five pages: from, to, until what · the line (56 characters, two rows on the phone; it stands on its own) · **the brief**, the rest of what it says, right after the line: 180 characters together · what a tap gives (often nothing) · which number · which button · another widget on top,
if the line is about it · what it is about · why. Between the pages Home shows the numbers without words. No words at all is said on purpose (`quiet`), so it never looks like a failure.

**The words are the Coach's, the figures the app's.** Each fact has a name, and the Coach writes "{slept} asleep, a good one"; the app puts the figure in when it shows. So a wrong figure can't
be written, and what moves (calories left, steps) is right when he opens. Looking for wrong figures afterwards, as planned first, caught 6 of 216. A figure the Coach writes itself, a name that
doesn't exist, a line longer than two rows or a page that runs past the next workout sends the answer back once, with what is wrong; what still fails is left out.

## How much it says, and where
Omar, 29 Dec: "Why is it not so many words? Is it capped to this many words?", then "**It should be dynamic. The coach decides.**" 30 Dec, on a picture of the longer words on their own glass low on Home:
"I don't think I'm gonna read all of that … Why can it be at the top?", then "**why can't there be more text on top?**" So the card low on Home is out, before it was built.

- **One place: the top, under the date.** The line and the brief run on as one text. More only after a tap.
- **The Coach decides the length,** very often one or two rows, on a full day four or five. Every sentence must be worth reading: something to do, or something he didn't know. The main thing, not the whole day.
- **The number never moves and never shrinks for the words.** The app measures the room between the date and the number, in the place that stands there. Up to two rows keep today's size (23); longer words are a little
  smaller (20, then 18.5). What still doesn't fit goes behind the tap, a whole sentence at a time from the end, so the Coach puts the most important first. A sentence is never cut.
- **The first rows stay clear of the profile button,** the ones below it use the whole width.
- **How much there is room for,** measured in the sketch with the phone's own bar on top (33 points on 412 x 891): four rows at the lake and in one more place, five or more in nine of the thirteen, three in the dunes and at the glacier.
  A number of three digits stands higher and can cost a row. Two rows always fit: in the tightest places on a small phone (360 x 708) only the line stands. That is why it must stand on its own.
- **What stood there counts as said.** The screen tells the Coach how many sentences it had room for; the ones behind the tap count only when he opened them.
- **His yes, 30 Dec 05:51, to `top/three-moments.jpg`** (shared folder): "Yes, I do like it, but it can always be better." Built the same morning (`HomeWords.kt`); the old Home keeps the line alone.
- **Letters at low sun:** the sky behind them was held for noon and night, and is neither in between. The land now gives the words more while the sun is within a few degrees of the horizon (`strength` in `HomeStage.kt`). Measured in the app's own
  pictures, 13 places at eight heights of the sun, the worst twentieth of the ground behind the words: dark letters at least 6.1 to 1 (was 5.1, the city at first light), white ones at least 4.1 (was 3.3, the forest in the morning).

## The button above the bar
Omar, 30 Dec: "The thing there where it says set alarm or log food or something, is it always permanent there? … what should we do with it?" The rule was the coordinator's choice; it stood in the picture he said yes to. Built for the new Home in `src/home/button.ts`, tried hour by hour in `tests/home/button.test.ts`:
- **It shows only when there is one clear thing to do now.** Otherwise the bottom is calm and nothing stands there. The five dots come only while he swipes through the day. Food can always be logged from Food and from the Coach.
- **It is chosen when he opens Home and stays while he looks,** also past the hour. Only his own tap changes it: then it says it is done and gives Undo, and it is gone the next time he opens.

- **The words agree with it** (`agree` in `button.ts`, 30 Dec): the test phone read "Have lunch and you're ready for Pull" over a button that said Start. The button has the last word, because it goes by his own hours and stands still while he looks:
  over Start the words are about the training, over a meal's Log before a training they say that meal comes first. What the Coach wrote is never changed.
- **Words and button pick the session by one rule** (`sessionNow` in `src/home/today.ts`, 31 Dec): the one about to start or under way, then the practice just over, then what is still to come. Before, each chose its own, and "Wrestling is on for today" stood over Dinner, "dinner is next" over Wrestling. So when the words name something that can be logged now, the button logs it; a night's fact or a meal that is in stays, and the session follows it as a second sentence.
- **A sport without a time has no hour at which it is over.** It was taken to run from 16:00 for its usual length, so it had no button before about 17:30 and pushed dinner aside after that. Now it waits like a workout without a time, until 21:30, and dinner comes first while it is due.
- **With a workout running, the whole row opens it,** not only its button. A swipe up still brings the widgets.

| When | The button |
|---|---|
| a meal he usually has around now isn't logged (from three quarters of an hour before his own time, breakfast an hour and a half, to two hours after) | Log |
| a workout with a time: from an hour and a quarter before to an hour and a half after | Start; it goes before a meal in the last half hour |
| a workout without a time: from three hours before he usually trains, from 10 when nobody knows when that is | Start, when no meal is due |
| the scale, by his own rhythm on it, before 11 | Log |
| a sport without a time: from 13, or as soon as the words name it, until 21:30 | Log, when no meal is due |
| the last half hour before a practice, and at it | none; for three hours after it: Log |
| a workout is under way | the small strip, as before |
| evening, tomorrow has a time to get up, no alarm set | Set; a dinner the words still ask for goes first |
| a dinner he always logs, forgotten, after 20 when nothing else is left | Log |
| the alarm is set, the meals are in, a rest day's afternoon | none |
| somebody new, before the first talk | Talk: without it nothing else works |
| the Coach's page asks for one | that one, if it can still be done |
| no habits known yet | Log around the usual meal times, for two weeks at most if he never logs food |

## When it thinks
| When | Why |
|---|---|
| at his usual hour to get up, night or no night | the big one: what is this day about? The watch is asked first |
| when the night comes in after that | the line was written without it |
| when something real changed: a workout finished, a planned one long past, the plan or a break changed, he told it something about himself | what stood there may no longer be true |

- **A real change takes all pages down at once,** also when no new thought comes. The app's own words stand meanwhile.
- **Never more than four a day,** half an hour apart, never for a meal or a glance.
- **Failed isn't silent.** No internet, no answer: the app's own words stand and it tries again, later each time, six tries a day at most. A late night or a phone that slept is caught up on when he opens.
- **Is he quicker than the Coach?** A new line may fade in where nothing of the Coach's stood, in the first four seconds and before he touches anything. It never replaces words he may be reading; else it waits for the next opening.
- **An answer lost on the way** (the internet gone after it was asked) may still be on the bill, so it is counted as the most a thought costs.
- The phone wakes the app about every half hour while it isn't used (`expo-background-task`); mostly the app only sees that nothing is due, and sleeps on. Android may let it wait until he picks the phone up.

## What it costs, and the stop
- **Opus for the morning, Sonnet for the rest.** Blind, twelve days: Opus with the newest rules preferred 7 times, Sonnet with the older 3, the same 2.
- **An estimate until his own phone has counted:** 4.4 to 6.4 cents an Opus morning, 2.2 to 2.5 cents the others.
- **The longer brief** adds about 1 kr a month (an estimate from when it held 280 characters; it is shorter now). **Looking back on ordinary days** adds about 2 (an estimate: 15 looks where there were 10, in 18 thoughts).
- **The app counts every try and stops by itself at $2.20 a month (about 14 kr).** Is it spending faster than the month goes, mornings go to Sonnet too. At the stop it thinks no more that month,
  and the app's own words stand. What it has cost stands in Settings under its switch, and in the month's total.
- The widgets and the counting cost nothing.

## Not the same every day, and learning from what he ignores
- **It sees its own last fourteen days:** what it said, and what the app saw after: he did it, opened the tap, struck it out, never saw it, or *can't tell*.
- **No tap isn't a no** (Omar, 23 Dec). A line that was only read looks the same as one that was ignored, so it is written down as "can't tell".
- **His no's are the app's list, not the Coach's memory.** *Not this again* is a no to that line. *Nothing more about …* is a no to the subject, until he brings it up. *That's wrong* is its own. The Coach gets them every time and can't change them.
- **A notebook of eight short lines** about how to coach him. Written by the Coach, only about how to talk to him, never a claim about his body ([patterns.md](patterns.md) counts those). He can read it and strike lines out.

## The widgets
**Decided 29 Dec by the coordinator, not by Omar** (shown pictures of both ways, he said "Why are you asking me?"), so it is easy to change: **two change places, the rest stand still.** The one he needs goes to the wide place on top, where it shows more; the one that lives there goes to its place, small. Both sizes are in the app
already. When the time is over they are back. Letting all of them move was right just as often, and the thing he looked for had moved more often (12 against 8 in 100).

**Who goes up, in this order:** 1. what is going on (a workout under way or next, a night just in, the weigh-in he does most mornings, a meal he logs around now); 2. what he opens most at this part
of *his* day, counted from when he got up and not from the clock: at least four times and half of them; 3. what he opens most at all.

- **Back within ten minutes:** the same picture, unless something was logged or finished.
- **Moved by hand:** that is the new arrangement, and the trade goes on around it. **One he drags to the top stays there** until he lets it trade again.
- **A widget with nothing in it never goes up.** Somebody without a watch never sees sleep there.

**First only notes.** In step one the app writes down for two weeks each time he came to Home and what he opened first; what each rule would have put on top is worked out from that list and his log. Home stands still. If counting doesn't beat "his favourite, always on top" for *him*,
the widgets stay where they are.

## Place
**Not now.** Knowing "at the gym" made the top widget right in 1 to 2 more of 100 openings for strangers, and in none for his kind of week: the plan and the hour already say it.
- What it would cost: "while using the app" is enough if the phone is only asked when Aven opens, so next to no battery. Knowing it *before* he opens needs "all the time"
  ([Android](https://developer.android.com/develop/sensors-and-location/location/permissions)), which is a lot to ask of a friend for that little.
- Trips come from the calendar, from what he says, and from the phone's time zone.
- If it ever comes: only "at the gym", learned from where he starts workouts, kept on the phone, never a trail, never sent.
- One thing to fix for friends anyway: the sun on Home is Aarhus for everybody (`HERE` in `src/home/told.ts`).

## Day one, and the weeks after
- **Day one:** the answers from the first talk are enough for the Coach. "Half marathon in May. First stop, Saturday's run." The widgets go by what is going on.
- **First week:** the top widget is right in about half of the openings (48 of 100). **After four weeks:** 62.
- **For friends:** the same for everybody, and each one's own. Somebody who logs no food never hears about protein.

## When it is wrong
- **Tap the line** (the new Home): more, when there is more, and why it says it · *Talk about it* · *Not this again* · *Nothing more about …* · *That's wrong*, the no's with Undo. The line goes at once.
  One tap for all of it, because holding the land already does something else.
- **In Settings, The Coach writes Home:** the switch, the month's cost, what came of its lines, its notes and his no's, each taken away with a tap.
- **Hold the top widget** (step three): *Why?* ("You open this most evenings") · *Keep it here* · *Not at this time*.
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
**The widget on top**, `tools/learning/home.ts`: 300 strangers drawn by lot, four months, each opening for one thing, the rules knowing only what a phone knows. Of 100 openings the right widget was on top:

| | right | moved for nothing |
|---|---|---|
| your week always on top (as today) | 22 | 0 |
| what they open most, always on top | 47 | 1 |
| the same clock for everybody (sleep in the morning, food at noon …) | 39 | 34 |
| what they open most at this hour | 54 | 17 |
| **the plan** | **60** | 17 |
| the plan and "at the gym" | 62 | 17 |

A clock for everybody is worse than standing still. The plan beat standing still with their favourite on top for 261 of 300.

**The words**, by helpers playing the Coach, one day at a time without seeing the next, judged blind by another helper:
- **One** (4 people, 26 days): each morning beside what the app says today: **the Coach's 26 of 26 times.** But 50 faults: said again, nagging, wrong figures, doctor talk. **Two** (18 days): 7.2 of 10, 3 wrong facts.
- **Three** (12 days, the figures by name, looks in the log, thoughts later in the day): 24 thoughts, 32 pages. 4 sent back once and right the second time, none left out, **no wrong figure**. 6.3 of 10 beside the next.
- **Four**, better instructions for the same helper: no real lift. **Five**, Opus with the newest rules: 37 pages, 2 sent back once, no wrong figure, 6.9 of 10. The best: "99.9 kg this morning, Karim. The scale just lost a
  whole digit." "128 over 82, down from 144 over 92. Best call of the year, Karim." The weak: a dull ordinary morning, and "Shift done" where nobody knew.
- **Six**, the free length: 24 moments, 3 people, each beside the short line with a tap. The longer was preferred 16 times, the short 7. But 18 of its 50 sentences were padding, said again or wrong.
- **Seven**, stricter about padding: preferred 18 times of 24. Of 57 sentences 33 told something new, 20 were thin, 2 said again, 2 wrong ("the last step", "first evening at home since Sunday"). 7.5 of 10 with a brief, 6 without; in 15 of
  25 moments without one something important was missing. So longer said more, but a third could still go. Its last advice (start with the thing to do; "last", "first" and "only" after looking at every day) went into round eight.
- **Eight**, the words at the top (30 Dec, line and brief 110 characters together, two people): nothing sent back. Read by its maker only, no judge: shorter and livelier. "No squats today? Then save them for next week. Your legs have a match on
  Saturday." "Your last squats were both 77.5 kg x 7. One more rep today breaks the tie." Weak: "Early November it was 7.5 kg x 4."
- **Nine**, only ordinary days (30 Dec; 3 people, 18 openings with nothing special, Sonnet writing, room for 180): the wording from round eight beside one that says what an ordinary day is for. The new one preferred 11 times, the old 7; 6.6 against 5.8 of 10.
  The judge's complaints: yesterday's protein read back as a fault, how-to nobody asked for, results read out like a receipt.
- **Ten**, those three forbidden and shorter asked for, the same days, another judge, beside round eight again: **preferred 14 of 18 times, 7.2 against 5.7**, 13 lines at 7 or better where the old had 4. "Only the last rep is new today." "120 kg x 10. Unstuck."
  "2.3 kg more of you to bump into." Weak: "As November began, you weighed 101.9 kg.", and food hung on the end of a win. Two half sentences against those came in after it, not judged. The rules were sharpened on these same days, so a new person will do a little worse.
- **The widget on top, chosen by the Coach:** right in 50 of 89 openings, by counting 67. That is why habits decide it.

**What this doesn't show:** the people, their days and why they open the app are invented. The helpers and the judges are Claudes, and the marks of different rounds can't be compared. The real Coach, a real person and
the price are untried. Days, answers and verdicts: `aven2/adaptive-2026-12-29/` in the shared folder.

## How others do it
- **Oura** picks what stands first through the day, by goals and what changed ([Oura](https://ouraring.com/blog/new-oura-app-experience/)). The closest to this.
- **Samsung's Now Brief** is what to stay away from: "even my Galaxy S26 Ultra can't make Now Brief look useful" ([SammyFans](https://www.sammyfans.com/2026/03/22/even-my-galaxy-s26-ultra-cant-make-now-brief-look-useful/amp/)). It fills a fixed set of cards every day, whether there is something to say or not.
- **Google's health coach** got called wordy, and more so the more it knew ([Pulse](https://www.pulse.bot/wellness/news/google-healths-ai-coach-falls-short-of-replacing-personal-trainers-c50d721a-1c28-4296-9486-db6753cbb39f/)). Hence no filling up, and silence.
- **Microsoft's menus that rearranged themselves** felt random, and most customers turned them off; "unless it does a perfect job", it is "usually worse than no customization at all"
  ([Jensen Harris](https://learn.microsoft.com/en-us/archive/blogs/jensenh/combating-the-perception-of-bloat-why-the-ui-part-3-2)). Hence two that trade and the rest still.

## What to build, in this order
1. **The Coach writes Home** (built, `src/coach/day/`): the facts with names, the pages and their check, the look back, when to think, pages down on a change, the no's, the cost and its stop. With it, unseen: what he opens first is noted.
2. **The words at the top, all of them, and the button that comes and goes** (built 30 Dec, after his yes): `HomeWords.kt` (measures, steps the type, drops from the end), `button.ts` (when there is one).
3. **The two widgets that trade,** if the notes say it is worth it for him.
4. **The notebook on "What I've noticed"**, and *stop talking about …* from a talk into the same list of no's.

## Is it worth it?
His bar: "It has to be fucking amazing." So it must earn its place on his own phone, not in a test. **What would make it worth it:** at least twice a week a line he couldn't have got from a number on the screen
(something from weeks ago, two things put together, the one thing this day is about), and no wrong fact.
- **Counted by the app, the first two weeks:** days with a line, lines he opened, lines he struck out and which kind. Settings shows it under the switch.
- **After two weeks one question to him:** would you miss it? The counts can't say it alone, for a good line needs no tap.
- **It goes off, or is redone, when:** he wouldn't miss it · he strikes out more than one line in five · *That's wrong* is right twice about a fact · it reaches the stop before the month is over in both halves of it.

## Score
**8 of 10.** The look is 9 on the computer's pictures. The biggest weakness: everything about the words is shown on made-up people by helpers and judges that are Claudes; on an ordinary day about one line in four is still only fine. Second: it can still say something
slightly off that no figure shows ("Shift done"). Gemini read the first version and found the figure check, the missed morning and the old pages; all three are changed above. Codex hasn't seen it (out of use until 5 Jan).
