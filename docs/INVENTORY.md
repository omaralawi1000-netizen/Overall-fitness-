# What Aven 2 still needs: the one list

From the first open to a friend installing it, ranked by what matters most for Omar using it every day.
Checked against the code in the night of 22 December 2026.

**This is the only list.** It replaces the feature inventory of 27 October that stood in this file, `FEATURES-PLAN.md`
(PR #163), `everything-list-2026-12-06.md` in the shared folder, and the "what is missing" parts of PRs #163, #166, #170
and #182. Those still say *how* to build a thing. What is open, and what comes first, is decided here.
Whoever puts a piece into the phone app changes its line here in the same go. Nobody starts a second list.

**How to read it**
- *The phone app* is the newest Android code: `claude/home-oneplus-fixes` at 3737211. *The live page* is `main`.
- *Logic ready*: written and tested tonight on its own branch. No screen calls it, and it is not in the phone app yet.
- **Claude**: can be finished without Omar. **Eyes**: needs his eyes or a yes. **Hands**: needs something only he can do.
- **New**: in no earlier plan or list.

## 1. In short

Before Aven 2 can replace old Aven on his phone, in this order:

1. The screens, in a look he loves (eyes)
2. A workout that runs with the phone in his pocket (Claude, then one gym session)
3. Moving from old Aven without losing anything (Claude, then his hands on the day)
4. Planning and changing the week by hand, with a break (logic ready, then eyes)
5. Logging and fixing everything by hand, also without AI (logic ready, then eyes)
6. A copy that leaves the phone (paused, needs three clicks from him)
7. One Coach that fixes instead of adding (Claude)
8. The watch and his sleep in the app (Claude, then his yes on the phone)
9. You: settings, goals, the weekly review (logic ready, then eyes)
10. One version with all of it, proven on the OnePlus, then a week on his own phone

**The bottleneck is his yes on the screens.** Four of the ten (4, 5, 8, 9) have their logic ready and no screen to press it
on. The rest can move without him until the gym session.

**Can start without him, and no thread has it yet:** the workout on the phone's own core (2), the reader for the watch's data
(8), targets by date, first numbers, spending limit and delete everything (9), merging tonight's branches (10), a memory per
exercise (14), the list of recent changes (19), real place, weather and next alarm (18), a language switch with full
Danish (25).

## 2. Before it can replace old Aven

### 1. The screens, in a look he loves · Eyes
- **Today.** He loves the first moving home (22 Dec). The second home and the second round of the workout screen wait for
  his verdict. Food, Health, Train and You are being drawn tonight. The phone app still wears the look he turned down.
- **Missing.** A yes per screen, then the build. After the home: the first day, the lock screen and the app icon. The
  Coach's own look waits until he asks for it, and every screen leaves room for it.
- **Better this time.** One line that says what matters now, instead of a stack of cards he has to arrange.
- **For whoever builds the home**, exact lines that come out wrong today (`src/home/story.ts`, `src/home/real.ts`):
  - Pull finished on a Thursday, and the home says "Pull on Thursday.", meaning next week's. A saved workout never reaches
    `finished` or the new place, so the flight to the next place never plays on real data.
  - It always says kg, also for someone on pounds.
  - A sick week says "No Push logged today." every evening, one session after the other.
  - "Wrestling [Open]" opens Train, where nothing can be done with a practice. At 21:30 it says "No Wrestling logged today."
  - A new person sees "Tell the Coach what you ate or trained today." and the next day "Anything planned today?", with
    nothing to tap. A day with nothing planned is called a rest day.

### 2. A workout that runs with the phone in his pocket · Claude, then hands
- **Today.** Every tap is saved at once, so a closed app or a restart loses nothing. Number pad, swap, warm-ups, next
  weights, new bests and the summary work.
- **Being finished tonight:** a countdown on the lock screen and a rest alert he hears and feels, also with Aven closed, and
  the question for permission that the app never asked (PR #192).
- **Missing.**
  - **Done, +30 and Skip on the lock screen.** Old Aven has them. The phone's own core can do it, proven on both his phones
    on 9 December, but the real workout doesn't use that core yet, and the core knows no pause, no −15 and no set ticked out
    of order (master plan 2.2). The biggest open job in the back end: Done on his wrist (11) waits for it too.
  - The screen goes dark in the middle of a set. Old Aven kept it on.
  - A workout left open overnight is saved as fifteen hours of training (logic ready, #191: Finish must call it).
  - A finished workout can't be opened, fixed or repeated (logic ready, #191).
- **Better this time.** Done says what it saves ("82.5 × 8"), and the set can be corrected right after, also on the lock
  screen. When the rest is over the clock counts on instead of nagging. Each exercise keeps its own rest. How: PR #166 §1.

### 3. Moving from old Aven without losing anything · Claude, then hands
- **Today.** The import shows what it will do, adds no doubles and has one Undo. A restore checks the file and keeps a copy
  from before it.
- **Missing** (being built tonight):
  - **New:** a second import never updates what came in the first time. Tested: a changed target, a new training day, a
    routine with more sets and a corrected food all stayed old, and the report said "already here". His phones hold imports
    from 3 and 13 December, so on moving day his plan would be weeks old.
  - **New:** on a new phone the empty settings win over the ones in the file.
  - Named as "comes later", with nowhere to go yet: target history, progress photos, weekly reviews, daily notes, old
    Coach chats, weight jumps and dictation choices. Each gets a home, or his yes to leave it in old Aven.
  - A restore clears the Undo history.
- **Then once:** the final app id and signing key. His data moves with that a last time (master plan 3.5).
- **Better this time.** The backup says what is in it, how old it is and where it lies (PR #166 §9.1).

### 4. Planning and changing the week by hand · logic ready, then eyes
- **Today.** Routines and days only arrive by import. The Coach can move, skip or shorten a workout. No button can add a
  routine or change a day, and a rotation never moves on.
- **Logic ready** (`claude/project-thread-t2hs6o`, `docs/week.md` there): make, copy and change routines, own exercises, a
  day with a workout, extras and a sport at their own times, move, swap, skip, a rotation that follows what he did, and a
  starter week without AI.
- **Better this time.** Lifting and wrestling live in one week. Every change says whether it is only this Thursday or every
  Thursday, and shows the week before he taps. **New:** a break for a sick week, a holiday or a sore shoulder. Nothing counts
  as missed, and nothing nags.

### 5. Logging and fixing everything by hand, also without AI · logic ready, then eyes
- **Today.** Workouts and food by hand. Weight and water only through the Coach. Sport, runs and body measurements not at all.
- **Logic ready:** all of it, plus an old workout typed in later (#191, `docs/engine/LOGGING.md` there). A typed line such as
  "2 eggs and a skyr" without a key is being built.
- **Missing.** The buttons. The home's sport card, Finish and "still training?" have to call the new functions.
- **Better this time.** A practice in ten seconds, and the watch's copy joins it later instead of doubling it. What he
  doesn't say stays unknown, never zero.

### 6. A copy that leaves the phone · paused, hands
- **Today.** Seven daily copies in a folder on the same phone, and a file he can save by hand. A lost phone loses it all.
- **Written, paused** until just before the switch (`claude/project-thread-4dp01c`): a copy in his own Google Drive, 14
  tests, never run on a phone. Needs three one-time clicks from him.
- **Better this time.** It tells him by itself when the last copy is old.

### 7. One Coach that fixes instead of adding · Claude
- **Today there are two.** The phone's has dates, set logging, check-ins and shorter workouts. The live page's has the new
  search and answers that write themselves in (PR #176). No record says the phone's was ever run through the exam.
- **New, tested in both:** "500 ml water", then "no, 250 ml", keeps 500 and adds 250 on the live page while it says
  "Changed it to 250 ml.". On the phone nothing is changed and the button it offers would add 250 more. "3 eggs", then "no, 2
  eggs", can save five in both. The live page also puts "yesterday's breakfast" on today; the phone gets that right.
- **Missing** (being built tonight): one Coach on the phone branch, corrections that change the entry, one exam run.
- **Better this time.** Say it wrong, say it right, and the log is right.

### 8. The watch and his sleep in the app · Claude, then hands
- **Today.** The Health tab shows three rows, filled only by old Aven's import. Nothing in the app reads Android's Health
  Connect yet.
- **Logic ready:** last night, his normal, heart rate asleep, steps, what stands out, rest per muscle, sleep against lifts
  (`claude/project-thread-brd6wj`, `docs/health.md` there).
- **Missing.** The reader itself: records kept by their own ids, late and changed ones, the practice the watch recorded
  matched to the one he typed, and nothing that old Aven wrote there itself, or his weigh-ins come in twice. Then his yes to
  Android's question.
- **What can come:** steps, sleep stages, blood oxygen, VO2 max, workouts with heart rate. Resting heart rate, heart rate
  variability, breathing and skin temperature have never arrived from Samsung.
- **Better this time.** Numbers against his own normal, with their age. A missing night is "not known", never bad. No
  readiness score.

### 9. You: settings, goals, the weekly review · logic ready, then eyes
- **Today.** You holds the backup and a page for building. No settings, no goals, no history.
- **Logic ready:** every setting with Undo (#190); goals with a pace, new bests, week totals, sets per muscle and the
  weekly review (`claude/project-thread-3ry10q`, `docs/progress-numbers.md` there).
- **Missing.** The screens (being drawn tonight). Plus four things nobody has built:
  - Targets kept by date, so a new calorie goal doesn't rewrite how last month looks. Old Aven had this.
  - **New:** the first daily calories and protein worked out from height, weight, age and goal.
  - Delete everything, with a copy first.
  - What the Coach costs this month, with a limit. It counts today, but nothing stops it.
- **Better this time.** The weekly review only draws conclusions from days with enough logged, and picks at most three things
  for next week.

### 10. One version with all of it, proven · Claude, then hands
- **Today.** Tonight's work lies on about twelve branches, and `claude/home-real-data` isn't in the newest one either.
- **Missing.** One branch, one build, the start-up test on GitHub (#188), then the OnePlus.
- **Three years of data, never tried on a phone.** On a PC the opening reads everything. Exact steps:
  1. In `tests/engine/fixtures/madeUp.ts` make 156 weeks instead of 10 and write the file out (about 40,000 records).
  2. Bring it in on the OnePlus with the next build (`tools/native-app/data-proof.mjs`, step "in").
  3. Time five cold starts, twenty ticked sets, opening Train and Food, one Coach question and the daily copy. Do the same
     with ten weeks of data.
  4. Aim: home drawn within 2 seconds, a tick within a tenth of a second, no visible hitch during the copy. If not, the
     app should load the last months first and the rest behind it.
- **Then the switch week** on his S26: import on day one, old Aven's reminders off, a week with Aven 2 only, old Aven
  untouched as the way back.

## 3. The first weeks

11. **Done on his wrist** (Claude, hands). His own wish, 6 and 9 December. The buzz was on time 19 of 19 on his watch and a
    Done button inside a watch app works; a phone notification shows no buttons there. So it is a small watch app: this set,
    Done, Undo, rest. It waits for the core in item 2. How: PR #166 §2.
12. **The Coach can do what the app can** (Claude). 15 actions today, 56 in old Aven: routines, sport, measurements, goals,
    meals, fixing old entries. Then by voice and with a photo. The phone app has no microphone yet, and Claude doesn't turn
    speech into text, so that needs a pick: the phone's own Danish recognition first, a paid one if it's poor.
13. **The Coach speaks first, quietly** (Claude, eyes). One line on the home, one after a workout, one on Sunday. The part
    worth the most: **it checks whether its own change helped**. Every change keeps its reason and what it expected, and the
    Coach looks back at it weeks later (PR #166 §7.3). Old Aven never did that.
14. **Each exercise has its own page and memory** (Claude, eyes). Am I getting stronger, best sets, how to do it, the last
    times. **New:** its own rest, its smallest weight step, the seat or pin of the machine, and a note that comes back. An
    injury he told the Coach about shows beside the lift it concerns. Today the app keeps nothing per exercise.
15. **All his history** (Claude, eyes). Today the last six workouts, and they can't be opened. Every workout and practice,
    with fix, repeat and save as a routine.
16. **The next set is right** (Claude). Logic ready: after a light week, a bad day or a long break the next weight now makes
    sense (`claude/project-thread-3ry10q`, re-tested). Still missing: warm-ups in plates he can load, his own last numbers when
    the machine is taken, two exercises in turn, timed sets that count down, "how many more could you?" only when it
    changes something.
17. **Food in one tap** (Claude, eyes). His usual breakfast offered at breakfast, on the home too; a water button;
    favourites and his own meal names; a photo of the nutrition label read on the phone; "a plate of pasta" as a range. A
    bar scanned once should be found again without internet; today it isn't. A photo of the plate stays an estimate and
    comes last. The Danish product list is from October and nothing renews it.
18. **The home knows where he is** (Claude, one permission). Sun and place are fixed to Aarhus and there is no weather yet,
    though the design says it follows him. Also his next alarm (leaving out Aven's own rest alarm), bedtime and school hours
    from his calendar.
19. **Fix yesterday's mistake** (Claude). **New:** a list of recent changes, each with Undo. The app keeps them all; today the
    button is gone after eight seconds.
20. **The app notices when it fails** (Claude). Logic ready: a crash leaves a trace on the phone and Send a report shows him
    the text first (`claude/project-thread-c2ae5e`). Not tried on a phone.
21. **Quick ways in** (Claude, eyes). Hold the icon for Start workout, Log food, Ask the Coach; a tile; a widget.
22. **His body over time** (Claude, eyes). Weight as a trend, measurements, progress photos that stay on the phone. Photos
    have no place in the data yet.

## 4. Before a friend gets it

23. **The first open** (Claude, eyes). Language, then "bring my data" before anything else is made, a few questions, a first
    week. All of it without AI; the Coach's talk is the nicer way when there is a key. Nothing exists today.
24. **It looks like an app** (eyes). **New:** there is no icon, launch picture, notification icon or version number yet.
25. **Danish all the way** (Claude, then a Danish reader). The app is fixed to English, about 60 texts have no Danish, and
    so has the camera question.
26. **A Coach for friends** (his yes). Their own Claude key with a short guide, or an invite through a small server of his
    with a limit per friend. Before the first message, in plain words: what is sent, and to whom.
27. **It works for other people** (Claude). Big text, a screen reader, less motion everywhere (only the home respects it), a
    smaller and slower phone, pounds and miles, a person with no sport and no gym.
28. **The right to use everything** (hands). **New:** nobody wrote down where the 13 place photos come from. Also the food
    data's credit lines, the fonts and any exercise figures. This is decided before the first friend, not after.
29. **Getting it onto their phone** (hands). Samsung blocks apps from outside the store; Google wants developers verified
    from 2027; the Play Store wants 12 testers for 14 days. Then how updates arrive (master plan, part D).
30. **Three to five people use it for a week** (hands), and the exam gets fresh cases first.

Android only. An iPhone version costs a paid account, a second build and a second phone to test on.

**Good, for later:** a round timer for the mat, a competition day as one entry, a spoken cue in headphones, his data as a
spreadsheet, weight written to Health Connect.

## 5. The back end: where every gap stands

| Gap | In the code today | What's left | Without him? |
|---|---|---|---|
| The running workout isn't on the phone's own core | Core proven on both phones, used only by test scripts | Item 2. No thread has it | Yes, then the gym session |
| Nothing leaves the phone (#182, gap 1) | Drive copy written, 14 tests, never compiled or run | Compile, run on the OnePlus, his three Google clicks | Only the compiling |
| The app slows as data grows (gap 2) | Fixed for saving a set and Undo (#185, in the phone app). Opening, the Coach's facts and the daily copy still read everything | The three-year test in item 10 | Yes |
| Old Coach chats were thrown away (gap 3) | Fixed live (#183) and on the phone (#184), also in the backup | A page to read and search them | Yes, then eyes |
| Nothing records a failure (gap 4) | Logic ready, `claude/project-thread-c2ae5e` | Force one crash of each kind on the OnePlus | Yes |
| Friends need a search key too (relay) | Only a small server for search, in PR #176, not switched on | One server for both keys, with a limit per friend | Can be written; switching it on is his |
| A model that is retired stops every Coach (relay) | The model's name is fixed in the app | The server picks the model. Until then: an update | Same |
| Importing again changes nothing | Open, tested | Item 3 | Yes, tonight |
| An empty new phone beats the backup | Open | Item 3 | Yes, tonight |
| Corrections add instead of fix | Open in both Coaches, tested | Item 7 | Yes, tonight |
| Targets have no history | Open. The import skips the old ones | Item 9 | Yes |
| Nothing reads the watch's data | Open | Item 8 | Yes, then his yes to Android |
| The phone never rang with the screen locked, and never asked if it may | Logic ready, PR #192 | The phone test in its `docs/native-app.md` | OnePlus yes, S26 is his |
| Next weight after an unusual week | Logic ready | Goes in with item 10 | Yes |
| Food search by name failed at times | Fixed, PR #189 | Goes in with item 10 | Yes |
| Danish products are from October | One snapshot, nothing renews it | Renew it with a release now and then, his own scanned foods first | Yes |
| The build existed on one PC only | GitHub builds and starts it, PR #188 | The 13 places are missing there: the repo is public, so they need a private spot | Mostly |
| The signing key | One test key | The final key with a second safe copy. Lost key = no more updates | No |

The 13 places themselves are safe: `home-rises-2026-12-22/` in the shared folder holds all of them at full size, day to night
(115 files, 45 MB, checked).

**Handled well, nothing to do:** full storage, a restart or an update in the middle of a workout, clock changes and travel,
doubles after a retried save, food after midnight, amounts nobody knows, the Coach's memory after a restore.

## 6. What waits for Omar

**His eyes or a yes**
- The second home: https://claude.ai/artifact/MoHKox8eXubaBXmPLxoMRu
- The workout screen's second round, then Food, Health, Train and You when they come.
- The app map, 36 screens: https://claude.ai/artifact/WsYLa6PDChW9XkD8eM4nK9
- The Coach's web search, after trying it (PR #176).
- When the Coach's own look starts. The app icon.
- Smaller: rest sound, colour themes, exercise figures (a paid set costs $299), what Samsung's "Stop" should do to a running
  workout.

**His hands**
- One gym session with the locked phone on his S26, then the switch week.
- Three Google clicks for the Drive copy, right before the switch.
- Android's question about health data, and two checks on the watch the watch thread asked for.
- `deploy.bat` when friends get search. The final app id and key, together.
- A Dane who reads the Coach's Danish, and three to five testers.

## 7. Every old Aven feature, and where it is now

All 247 features of old Aven (v0.1.184 on 27 October; nothing new came after). Numbers point to the items above.
This is the list for the last check before old Aven is closed.

**Home**
- Works: date, food so far today, today's workout in all its states, the last workout, the Coach and You one tap away.
- Logic ready: water, week strip, missed workouts and moving them, sets per muscle, new bests, weight and its trend (4, 5, 9).
- Missing: usual foods in one tap (17), how long a workout takes, its muscles, and the next one with what to beat (4).
- Folded into the Coach's line: Coach pin, briefing, health line, training reminder, notes and nudges, daily insights,
  week in review (13).

**Workout**
- Works: full page that swipes down to a bar with the rest on every page, rename, clock with pause, sets and kilos,
  one-exercise view and list, add set and warm-up, change or delete a set, swap, move, remove, rest per exercise in this
  workout, number pad that logs, the plan's numbers in one tap, last time beside each set, untick, rest −15 and +15 and
  skip, haptics, new best at once, stuck and "why this weight" lines, finish by holding, throw away with Undo, empty
  workout, summary with records and last time.
- Being finished tonight: rest on the lock screen and the sound (2).
- Logic ready: "still training?", fix a finished one, workout detail, delete, repeat (2, 15).
- Missing: Done, +30 and Skip on the lock screen, screen on (2); exercise note, injury flag (14); supersets, effort (16);
  sets by voice (12); note, planned against done, next time and save as a routine in the summary (15).
- Goes another way: the check-in form after a workout became a question from the Coach, only when it helps.
- Left to the new design: status bar, progress line, Finish glow, card sheen, gliding outline, jump to the next set, the last
  seconds of the rest, the change between list and one exercise.

**Train**
- Works: routines with what's in them, start, exercise search in both languages, by muscle, substitutes first.
- Logic ready: make, copy and order routines, own exercises, fixed days, rotation, one-off days kept out of the list, sport
  days, missed ones, sport and cardio with rounds and effort, starter plan (4, 5).
- Missing: screens for all of that, picking several exercises at once (4); full history (15); exercise page with chart, steps
  and weight step, muscle map (14).

**Food**
- Works: day by day with swipe and week strip, total with macros, meals, swipe to delete with Undo, copy a meal to today,
  clear a meal, one sheet to add, search in both languages with 1,390 official Danish foods and 3,660 Danish products
  offline, online search, barcode, quick add, own foods, saved meals, recipes by cooked weight, last time's amount in one
  tap, "that's everything today".
- Missing: water button, favourites, own meal names, notes on a day, scanned products again offline (17); plate photo,
  dictation and its remembered choices, recipes with a shopping list from the Coach (12, 17); each day against its own
  target (9).
- Goes another way: heavy-day watching is the Coach's judgement per person, not a switch (old `eating.ts`).

**Coach**
- Works: chat kept on the phone, actions with Undo, memory he can read, change and delete, check-ins he allowed, thumbs with
  a why, think deeper, stop, try again, new chat, charts, web links, the right model by itself, chats in the backup.
- Missing: most of the old 56 actions, talking, the full voice screen, reading aloud (one voice, not 30), Undo by voice,
  photos, "ask the Coach about this" by holding anything, plan a day, a photo of a program (12); answers that write
  themselves in (7); first questions to tap, the next message while it answers, searching old chats, habits learned from
  Undo (13); spending limit (9); what is sent, before the first message (26).
- Kept for the voice part: his own lifts and foods as hints for the speech recognition (old `sttNames.ts`), cleaning the
  recording first (old `audioprep.ts`), and one conversation for voice and chat (old `thread.ts`).
- Its few safety lines stay as they are (no age rules since 1 December).

**Progress and health**
- Logic ready: goals with a pace, new bests, trends per lift, sport minutes, kilos per week, weekly review, sleep and its
  score, heart rate asleep, steps, measurements (8, 9).
- Missing: every screen; heart and body pages, his day in 24 hours, charts with 4 weeks to all, earlier reviews, progress
  photos (8, 22); connecting the watch (8).
- Goes another way: the ready score. The data from Samsung can't carry one, so Health says what stands out instead.

**Settings and data**
- Works: backup, restore with a look first and Undo, daily copies, import from old Aven, the Claude key in Android's safe, a
  save that fails says so.
- Logic ready: name, birth year, height, sex, goal weight, targets, units, language, week start, day start, default rest.
- Missing: the settings page itself, theme light or dark, less motion everywhere, rest sound, delete everything, what leaves
  the phone, version and what's new, credits (9, 24, 28).

**First day and app shell**
- Works: four tabs, back closes the top sheet, sheets that can be caught, toasts with Undo, haptics, the page behind sinks.
- Missing: the first day, and doing it again (23), shortcuts (21), launch picture (24), a friendly page when a screen breaks
  (20), "there is an update" (29), a test app beside the real one (10).
- Gone with the web app: persistent storage, Danish loaded separately, glow and dither machinery, `#hc=` addresses, the
  Android wrapper.

## 8. Left out, and why

**Cut with his yes on 27 October (1 to 6), and what he changed (7)**
1. Looks: 8 palettes, 9 backgrounds, glow strength, colours per tab. The chosen design decides, in light and dark.
2. Ordering and switching the cards on Today. One fixed, well-chosen home.
3. Fixed reminders and forms: training reminder, form after a workout, heavy-day switch. The Coach decides when to ask.
4. Separate places for notes and reviews. One Coach voice.
5. Wrestling and "never lighter" built in. Learned per person instead: your sports, your way of training.
6. Building tools in Settings (rest traces, stutter recorder, frame meter). A hidden page.
7. Later, not first: Google Drive copy (now item 6), exercise figures and clips, demo data, the workout's breathing light.
   Changed by him: the backup file came first, and the watch right after the core.

**Left out now** (Claude's call; any of them comes back if he misses it)
- Rep counting by the watch: often wrong, and one wrong count costs more than a tap.
- A readiness number, streaks by the day, badges, a feed, a share card: they reward the app, not the training. Weeks in a
  row stays, and a break doesn't end it.
- Adding burned calories to what he may eat: the watch guesses, and eating it back is how a cut stalls.
- Accounts and sync: one person, one phone. A file moves it. The data is built so sync can come later.
- Choosing AI models, thinking levels, extra keys and 30 voices: the app picks the right one.
- Two workout views to switch between, a setting for water amounts, one for how pages move, a frame-rate switch: the design
  decides, and the water button remembers his last amounts.
- Route maps, writing food into Health Connect: nothing he uses reads them.
- A world food list and exercise videos: thousands of doubtful entries and a lot of space. Danish foods he can trust, and
  figures later if he picks a set.
- Only if a friend asks: import from Hevy, Strong or MyFitnessPal, cycle tracking, an app lock, tablets.

**Paused or later by his word:** the Coach's own look, the Drive copy, calorie targets that adjust themselves, live voice (the
unmerged `claude/live-orb` branch in old Aven, for its logic only), stages 1 to 5 of the master plan (Stage 0 is approved).
**Not added:** safety or teen rules.

## 9. How this was checked

- Code read and run on the phone branch and `main`, not only the plans. Odd weeks were played through with small tests:
  second import, light week, five weeks off, one bad day, sick week, corrections in both Coaches, a night-long workout.
- GPT (`gpt-6.2-astra`, high) first wrote its own list of 56 situations without seeing ours. Most were handled. It added:
  undoing an old mistake, targets by date, the odd weeks, no first day, big text and a screen reader.
- **Where GPT and Claude disagree.** GPT would leave out the watch app, the plate photo, and any growth of the places.
  The watch app stays, because Omar asked for it twice. The plate photo stays, last in line, as an estimate. The places stay,
  because he loves them. GPT is right about no readiness score, no sync and no world food list.
