# What Aven 2 still needs: the one list

From the first open to a friend installing it, ranked by what matters most for Omar using it every day.
Checked against the code in the night of 22 December 2026, and every part held against old Aven a second time that afternoon.
**What was finished since is marked, state 23 December, 04:45 his time.** On 24 December the newest code (3843d0e) and old Aven's were read
against each other again, everything but the Coach; what the list had wrong or missed is in the items, marked *24 Dec* (section 9).

**This is the only list.** It replaces the feature inventory of 27 October that stood in this file, `FEATURES-PLAN.md`
(PR #163), `everything-list-2026-12-06.md` in the shared folder, and the "what is missing" parts of PRs #163, #166, #170
and #182. Those still say *how* to build a thing. What is open, and what comes first, is decided here.
Whoever puts a piece into the phone app changes its line here in the same go. Nobody starts a second list.

**How to read it**
- *The test app* is the newest of everything: PR #200, `claude/project-thread-jh9bwa` (3843d0e on 24 December). *The phone app* is what came
  before it, `claude/home-oneplus-fixes` at 3737211: "Today" in an item means that one. *The live page* is `main`; nothing below is on it.
- The steps, never mixed: *logic ready* (written and tested on its own branch, no screen calls it), then *in the test app*
  (built into one app with a plain button, PR #200; run on GitHub's emulator, most of it on the OnePlus), then *on the OnePlus*, then
  *passed on his S26*. Only the last means done.
- **Claude**: can be finished without Omar. **Eyes**: needs his eyes or a yes. **Hands**: needs something only he can do.
- **New**: in no earlier plan or list.

## 1. In short

**Before Aven 2 can replace old Aven on his phone** (ranked by what he would miss most, not by what is built first)**:**

1. The screens, in a look he loves (the home is approved and in the test app; five to go, eyes)
2. A workout that runs with the phone in his pocket (works on the locked OnePlus, the ringing steps are left; then one gym session)
3. Moving from old Aven without losing anything (in the test app, then his hands on the day)
4. Planning and changing the week by hand, with a break (in the test app, then eyes)
5. Everything logged in seconds and fixable, also without AI (in the test app, then eyes)
6. A copy that leaves the phone (paused, needs three clicks from him)
7. One Coach that understands what he says, fixes instead of adding and can look back in his log (in the test app; the
   understanding is being worked on, its exam still to come)
8. The watch and his sleep in the app (Claude, then his yes on the phone)
9. You: settings, goals, the weekly review (in the test app, then eyes)
10. One app with all of it, proven on the OnePlus, then a week on his own phone

**The longest wait is his yes on the screens:** five of the ten (3, 4, 5, 8, 9) have most of their logic in the test app,
behind plain buttons that are nobody's design. A yes alone isn't enough: 2, 3, 6 and 10 have to pass on a phone. None of the ten
has passed its whole test yet; 2 and 10 are the closest.

**The order of work** (the one answer to "what's next?"):

1. **One app out of all the branches (10). Done:** PR #200, with plain buttons, the locked workout (2), the Coach that looks back (7)
   and since 23 December the approved home (1).
2. **First milestone: one ordinary Thursday on the OnePlus.** Bring in his old data. Type breakfast in flight mode. Train with
   the phone locked. Correct dinner. Install a newer version over it in the middle of the workout. Restart. Everything is
   still there and every number is right. Plain buttons are fine. **It passed on GitHub's emulator on 22 December (28 of 28,
   made-up data). On the OnePlus nothing was lost, doubled or moved, and on 23 December the locked phone and the update in the
   middle of a workout passed too.** Still to do there: the steps that ring, a restart and his voice (`docs/native-app.md`, "The
   ordinary Thursday on the OnePlus"), then the same day with the new home in it. It is also the rehearsal for moving day.
3. **Being worked on beside it:** the Coach understands anything he says (7).
   **Free to start** (Claude, nobody has them yet): **first of all the reader for the watch's data (8)**, because without it Health and
   half of what Home says in the morning stay empty (*24 Dec*); then first numbers, a spending limit and delete everything
   (9), a memory per exercise (13), full Danish with a switch (23), real place and
   weather (18).
4. **Each screen goes in when he has said yes to it (1).** What is left of 4, 5 and 9 comes with its screen.
   **Buttons to place** (*24 Dec:* the logic is written and tested, the designed screens have no button for it yet; whoever polishes a screen puts it there. How to call each: `docs/engine/LOGGING.md`):

   | What | Where it belongs | Call |
   |---|---|---|
   | "That was fewer": the reps he really did, up to three to tap | Workout, right after Done, gone by itself after the next tap | `justLogged`, then `changeSet` |
   | Two exercises in turn, on and off | Workout, the exercise's menu; the pair shown as one | `pairExercise` |
   | A note on an exercise, and last time's | Workout, the exercise's menu; last time's note under the name | `noteExercise`, `exerciseNotes` |
   | A note on the whole workout | Workout, the finish page | `fixWorkout` with `note` |
   | One glass of water | Food, and Home if it has room; two more sizes behind a long press | `glasses`, `logWater` |
   | Copy the whole day to another day | Food, the day's own menu | `copyDay` |
   | All workouts, with search | Train, under the last few | `workoutMonths`; plain page there already |
   | Write down a night, in hours | Health, on the sleep page, and where last night is "not measured" | `logSleep`; plain button there already |

5. **His hands, once each:** the gym session (2), the final key (3), three Google clicks (6), Android's health question (8).
6. **Moving day (3), then seven days with only Aven 2 (10).**

## 2. Before it can replace old Aven

### 1. The screens, in a look he loves · Eyes
- **Where each one stands, 23 December.** The rest of the test app is in plain pages that are nobody's design.
  - *Home:* approved ("Yes, looks very good") and in the test app on his own records (`docs/native-app.md` "The home"). Next: the
    OnePlus. A try where the place steps back on a swipe up is with him.
  - *Food:* the layout is settled ("Yes, this is actually good"). The moving page is in its fourth round; then scan, camera and
    voice, then his yes to building it.
  - *Train:* the gym room, the wood floor and the 32 drawn figures are liked. The walk from Home into the gym is with him; the
    blur behind the exercises and the swipe up for more are being drawn.
  - *Workout:* nothing chosen. Options from Claude and from Codex are being drawn, with the gym floor and without it.
  - *Health:* single widgets on a soft background; two options are being drawn.
  - *You, goals, weekly review:* still pictures since 22 December, no verdict yet.
  - One set of rules for movement (`docs/MOTION.md`, #206), and the screens now keep a shared note of what each one does, so
    they fit together (his wish, 23 December).
- **Missing.** A yes per screen, then the build. After those: the first day, the lock screen and the app icon. The
  Coach's own look waits until he asks for it, and every screen leaves room for it.
- **Better this time.** One line that says what matters now, instead of a stack of cards he has to arrange. A running workout
  always wins, and a practice opens its own log. The line may change; the way to food and workout never moves and is
  always one tap, also when the line guesses wrong.
- **What came out wrong on the old home is right on this one,** each with a test in `tests/home/`: the flight after Finish, a nap
  in the night's place, pounds, a sick week, a practice that opened Train, a first day with nothing to tap, a day without a
  plan, and the calories left, which take the number's place once protein is reached. He hasn't tried those last two.
- **Small, being fixed (his question, 23 December):** the alarm card on the home reads as if the alarm were already set, and Undo stays
  too long. It should say plainly what happened, then go. On his design page the alarm is only pretend; in the test app it should
  set the phone's own, not tried on a phone yet.
- **Done when** he has said yes to each screen on his phone, a stranger finds Start workout and Log food within five
  seconds, and the home holds 60 on the OnePlus and 120 while he swipes on his S26, without getting hot.

### 2. A workout that runs with the phone in his pocket · Claude, then hands
- **Today.** Every tap is saved at once, so a closed app or a restart loses nothing. Number pad, swap with the right weight
  for the new exercise, warm-ups, next weights, new bests and the summary work.
- **In the test app** (#201, #200): the workout on the lock screen with its countdown, Done, +30 and Skip there, also after he
  swiped Aven away; a rest alert he hears over his music and feels; and the question for permission that the app never asked. After Android's "Force stop" nothing can
  ring until Aven is opened again.
- **Passed on the locked OnePlus, 22 and 23 December:** Done, +30 and Skip, also with the app fully closed; a fast double press logs one
  set (one more case, 0.14 s apart, logged two; fixed 23 December, not tried on the phone again); a new version put on in the middle of the workout loses nothing; afterwards every set is there once. Fixed on the way: a
  scroll pressed the button it began on, "Rest over" came as two cards, a tap on Finish did nothing.
- **Missing.**
  - The steps that ring or need his hands (about 15 minutes with the OnePlus): Done after a rest (took three presses on the version
    before the fix), unlocking during an alert, a restart in the middle of a rest, music, three long rests with the screen off. The
    steps are in `docs/native-app.md`, "The workout on the lock screen". The plan calls this Stage 1, and he has only said yes to
    Stage 0: nothing goes live before he says so.
  - *24 Dec:* the screen going dark in the middle of a set is fixed (branch `claude/project-thread-gwdq5b`): it stays on while a workout runs, until ten minutes after the last
    sign of him. In the workout screen already, not tried on a phone.
  - *24 Dec:* **a miss is saved as a hit.** Done saves the reps that were asked for, so 7 done of 10 becomes 10 unless he opens the
    set and corrects it, and the next weight goes up on it. Everything that decides his next weight stands on this. After Done, one
    tap for "fewer". **Logic ready** (branch `claude/project-thread-gwdq5b`); the button goes with the new workout screen. On the lock screen the card's three places are taken
    (Done, +30, Skip), so "fewer" there would have to take the place of one of them during the rest: a choice for the workout screen's thread.
  - A "try the alert" button. Samsung can mute an app without saying so, and he should hear that at home, not after his first
    heavy set.
  - A workout left open overnight is saved as fifteen hours of training (logic ready, #191: Finish must call it).
- **Better this time.** Done says what it saves ("82.5 × 8"), and the set can be corrected right after, also on the lock
  screen. When the rest is over the clock counts on, and he is reminded twice, then left alone (23 Dec, "I keep forgetting"; `docs/workout.md`, "Still talking"). Each exercise keeps its own usual rest; +30 on
  one hard set stays with that set. How: #166 §1.
- **Done when** he trains one whole session on his S26 with the phone locked: every set, every rest alert and one
  correction from the lock screen, over music. On the OnePlus first, with Aven killed twice in the middle and nothing lost.

### 3. Moving from old Aven without losing anything · in the test app, then hands
- **Today.** The import shows what it will do, adds no doubles and has one Undo. But a second import never updates what
  came in the first time, and on a new phone the empty settings beat the ones in the file. Both found on 22 December. **New.**
- **In the test app** (`claude/project-thread-o07w0h`, #200): a second import brings in what changed. Changed in both apps: his newest
  phone wins and the report says so. Deleted here stays deleted. His real files of 2 November and 3 December went through it on the
  PC on 22 December, none damaged; that showed one more fault, fixed since, so they have to go through once more.
- **Missing.**
  - The final app id and app-signing key first, so his data moves once and never again (master plan 3.5, PR #163).
  - Before moving day: a place in the data, or his yes to leave it in old Aven, for: progress photos, weekly
    reviews, old Coach chats, dictation choices, training goal and equipment. *24 Dec:* what he wrote on a day comes along now, food in a
    meal of his own keeps that meal's name (it came in as "Meal_k3j9"), and the report names what stays: favourites, body water, bone and
    temperature, and the watch workouts he deleted. The reader for the watch (8) needs that last list, or they come back.
  - The watch's detail by the minute (heart, sleep stages) was never in old Aven's backup. It has to be read again from
    Android (8), or old nights keep only their totals.
- **Better this time.** The backup says what is in it, how old it is and where it lies (#166 §9.1).
- **Done when** his real file goes onto an empty Aven 2 on the OnePlus, then a newer file on top of it. Workouts, sets, food
  days and weigh-ins count the same as in old Aven, five old workouts look the same side by side, and a backup from there
  gives the same on another empty install.

### 4. Planning and changing the week by hand · in the test app, then eyes
- **Today.** Routines and days only arrive by import. The Coach can move, skip or shorten a workout. No button can add a
  routine or change a day, and a rotation never moves on.
- **In the test app**, under Train → Your week and Change your routines (#198, `docs/week.md`): make, copy and change routines, own exercises, a day with a workout,
  extras and a sport at their own times, move, swap, skip, a starter week without AI. Workouts in turn on any day, with how
  many a week; next follows what he did. Under an old workout: keep what went differently in its routine, or save it as a new one.
- **Missing.** Its real screens, with exercises dragged into order as in old Aven (today: Move up, Move down). *24 Dec:*
  putting two exercises together in a routine is written, with a plain switch, and the workout and the lock screen then go back and forth between them (branch `claude/project-thread-gwdq5b`). *24 Dec:* "legs today instead", where push takes the leg day, is written
  (`doInstead` in `src/engine/week.ts`) but only the Coach reaches it; chosen by hand, push just falls out of the week. Train's settled drawing needs it.
- *24 Dec:* **an exercise of his own could be made, but never renamed, corrected or deleted,** though the logic was there. Now with Edit beside it in the list
  he picks from (branch `claude/project-thread-gwdq5b`). Copying a built-in one is still only logic.
- **Fixed 22 Dec:** the note on an exercise and a pair from old Aven were lost when the workout started. They now come along,
  and the note shows on the finished workout's page. The workout screen itself doesn't show either yet.
- **Better this time.** Lifting and wrestling live in one week. A change for one day happens at once, with Undo. A change for
  every week shows the new week first. **New:** a break for a sick week, a holiday or a sore shoulder: nothing counts as
  missed, and nothing nags.
- **Done when** he moves one Thursday, changes every Thursday and takes a week off without asking the Coach, and the home,
  Train and the Coach say the same about what comes next.

### 5. Everything logged in seconds and fixable, also without AI · in the test app, then eyes
- **Today.** Workouts and food by hand. Weight and water only through the Coach. Sport, runs and body measurements not at
  all. Only the last six workouts show, and none can be opened. Food logged on the wrong day has to be deleted and typed
  again.
- **In the test app:** all of it by hand under You → Your log, plus fixing, repeating or typing in an old workout (#191,
  `docs/engine/LOGGING.md`); every old workout under Recent opens. A typed line such as "200 g skyr", "løb 5 km på 28 min i
  går" or "undo" to the Coach without a key (#197).
- **On the home since 23 December:** the usual meal in one tap. *24 Dec:* it logged only one food of it (the skyr, not the blueberries) and then
  the button was gone. Now it logs everything he eats together on most of those days, and says so (branch `claude/project-thread-gwdq5b`).
- **Missing.** Its real screens. The same button on Food, and water in one tap, on the home too: old Aven has
  both. *24 Dec:* both, copying a whole day, and every
  workout there is with a search are **logic ready** (branch `claude/project-thread-gwdq5b`); Train has a plain "All workouts". A day to choose when fixing food. A bar scanned once is found again without
  internet, and the number under a barcode can be typed when the camera can't read it. One meal copied to another day than today. The home's sport card, Finish and "still training?" have to call the new functions.
- **Missing too: a slip is asked about while he types.** A weigh-in 3 kg off his last week is already kept out of his trend and
  goal (`src/engine/bodyweight.ts`), but nobody tells him. For food there is no check: old Aven noticed one item above 1,500
  kcal, five times his usual amount, and the same thing twice within two minutes. One quiet "82 or 72?", never a stop.
- **Missing too (Omar, 22 Dec): a reminder after wrestling** (✓ 29 Dec by asking the Coach; the form for how it went is separate)**.** He doesn't wear the watch there, so he types how long it was and how
  hard, and maybe how tired he is the day after. For whoever builds it: he didn't want a 1 to 10 scale. The Health design asks in three
  words (not seen or approved by him yet): Easy, Normal or Hard after practice, which fit an activity's `intensity` as it is (1 to 3,
  `src/engine/model.ts`), and Fresh, A bit tired or Very tired the next morning, which has no place in the data yet. A skipped answer
  stays unknown, never easy or fresh. Timing and sources: `docs/DESIGN.md` 10.1 on branch `claude/project-thread-fl5czk`.
- **Logging by talking is "a main thing I want to do" (Omar, 23 December).** With the Coach that is item 7; without it, the typed line above.
- **Better this time.** A practice in ten seconds, and the watch's copy joins it later instead of doubling it. What he
  doesn't say stays unknown, never zero.
- **Not known yet:** whether the microphone on his keyboard understands Danish without internet. Two minutes on his S26. If
  it doesn't, typing has to be quick enough, and he feels that before the switch, not after.
- **Done when** a whole day (breakfast, water, practice, weigh-in, dinner) takes about a minute in total in flight mode, also
  dictated if his keyboard can, and yesterday's wrong amount, meal and day can each be fixed.

### 6. A copy that leaves the phone · paused, hands
- **Today.** Seven daily copies in a folder on the same phone, and a file he can save by hand. A lost phone loses it all.
- **Written, paused** until just before the switch (`claude/project-thread-4dp01c`): a copy in his own Google Drive, 14
  tests, never run on a phone. Needs three one-time clicks from him.
- *24 Dec,* **a way without the three clicks** (Claude's pick, not built): Android itself copies an app's files to the phone owner's Google account, free,
  about once a day on Wi-Fi, locked with the phone's own PIN, and puts them back when the app is installed on a new phone
  ([Google's page](https://developer.android.com/identity/data/autobackup), read 24 December). It is already switched on in Aven, but only for small
  settings files: the workouts and food are left out (`docs/native-app.md`, checkpoint 1). At most 25 MB per app, so it has to be the newest daily copy, packed small, not all seven.
  It works for friends too, with nothing to set up. How to try it without touching his data is worked out step by step (`docs/native-app.md`, "Android's
  own copy"): made-up data in an app of its own, GitHub's phone first. It needs the final key (3), because another key gets nothing back. The Drive copy stays as the one he can see and open.
- **Better this time.** One notice when the last copy is old, with the button to copy now. Not every morning.
- **Done when** an empty install on the OnePlus gets everything back from Drive. Only the Coach's key is typed in again: it is
  left out of every copy on purpose.

### 7. One Coach that understands him, fixes instead of adding, and can look back · in the test app, exam to come
- **Today there are two.** The phone's has dates, set logging, check-ins and shorter workouts. The live page's has the new
  search and answers that appear word by word (#176). No record says the phone's was ever run through the exam.
- **New, tested in both:** "500 ml water", then "no, 250 ml", keeps 500 and adds 250 on the live page while it says
  "Changed it to 250 ml.". On the phone nothing is changed, and the button it offers would add 250 more. "3 eggs", then "no,
  2 eggs", can save five in both. The live page puts "yesterday's breakfast" on today; the phone refuses it in Danish.
- **In the test app** (#199, #200): one brain for both, and a correction changes the entry, with Undo. All the app's tests pass
  on it. On the OnePlus (23 December, typed, without a key): "400 ml water", then "no, 250 ml" changed that entry, and Undo took it back.
  Still to come: the Coach exam, and real answers on a phone, which need his Claude key there.
- **In the test app since 22 Dec: it can look back** (#205, `docs/coach/IN-APP.md`
  "Looking back"). Before, each question got one fixed page of facts, so "what did I eat last Tuesday?", "how heavy was my
  bench in October?" and "what did you say about creatine?" had no answer. Now the Coach looks in his own log when a
  question needs it, any dates, and says so when nothing was logged. Still missing: how the app itself works (item 16).
- **Being worked on since 23 December: it understands anything he says.** His words: "It's not just about food. Like about anything", and it
  should use logic "instead of just being dumb". Food, sets, weight, sleep, wrestling, a change to the plan, several of them in one
  sentence, words the microphone got wrong; at one o'clock it's lunch. 1,000 sentences with the right answer decided first;
  the Coach is scored before and after, on half of them unseen.
- **Since 23 Dec it understands him in his own words** (`docs/coach/IN-APP.md` "In his own words"): food, water, weight, sport, sets, sleep and
  measurements, several at once, misheard words included, logged at once with Undo. 445 hidden test sentences: 88% right (30% before, on a sample).
- **Since 25 Dec a log doesn't wait for the Coach** (PR #224, `docs/coach/IN-APP.md` "Logging fast"): the phone saves what it can read, also while the Coach
  is still thinking; other food goes to a small silent helper that only picks from the app's food list; a mic button uses the phone's own hearing. An outside
  check found eleven faults (undo and "no, 300 g" on the wrong entry, lines lost without a word, plans saved as eaten, a nap over the night), all fixed. Still to
  come: the helper with his real key, and the mic with his voice.
- **Since 29 Dec it understands rambling, and learns his words** (in the test app, `docs/coach/IN-APP.md` "He rambles, the AI understands"). "I want the AI to
  understand what I'm saying even though I'm just yapping or a normal person wouldn't understand it." Not tried with the real Coach yet.
- **WANTED BY OMAR, 29 Dec: the app learns from him.** "The coach can learn one time and then do it, or the app learns over time also." "This is not just words,
  it's learning from what I do in the app, what happens, how much time I spend, what I click." On the five ideas: "Yes, all of them sounds good actually."
  It learns mostly from what he logs, skips, changes and undoes, less from taps and time. Since the evening of 29 Dec Home may change between two openings, and the Coach decides what it says: `docs/adaptive.md`, its first step is in the test app behind a switch, on no phone yet. In this order:
  1. ✓ *In the test app, 29 Dec*, not tried with the real Coach yet (`docs/coach/IN-APP.md`): **tell the whole day in one go** in the evening, and everything lands in the right place, with one Undo.
  2. ✓ *Logic, 29 Dec, for the test app* (`docs/patterns.md`), not on a phone yet. *Wanted most:* **what he doesn't see himself**, with how sure the app is: "especially if it can notice something without me even noticing myself,
     like if I slept … for example, if I log a meal before my workout many days in a row, and it sees what I log and how I've trained that day."
  3. **Ready before he asks:** what he usually does at this hour is on top when he opens the app. *Built for meals, 29 Dec, on no phone yet:* the first step of `docs/learning.md`.
  4. **Stop asking what he always skips,** and put first what he always picks. *Planned:* the second step there.
  5. **"What I've noticed":** everything it learned on one page, each with keep or wrong. *Planned:* the third step there; its look goes to Omar first.
- **Better this time.** Say it wrong, say it right, and the log is right. "No, two" means what he just logged, and the answer
  shows what changed ("Dinner: 3 eggs → 2") with Undo. It asks only when it isn't clear which entry he means.
- **Done when** the joined Coach scores at least as high in the exam as the live one, the wrong answers above come out right
  in Danish and in English, what it still gets wrong of the 1,000 is rare and never a wrong entry without a word, and it answers the three questions above from his own log, or says that nothing was logged.

### 8. The watch and his sleep in the app · Claude, then hands
- **First, for whoever builds the reader: three things from its first day, because they can't be made up for later.**
  - It keeps the night's heart readings and sleep stages with their times, not only the averages. Without them there is
    never a curve of the night with its lowest point, which old Aven had.
  - It asks Android once for older data too. Without that yes only the last 30 days come.
  - It notes the day's step count each time it reads. Samsung doesn't share steps by the hour (Google's page), so this is
    the only sure way to say "more than you usually have by now". Today a half day is held against whole days.
- **Built 24 December, tried on GitHub's phone with a pretend watch, not on his** (branch `claude/project-thread-l8i1sw`, `docs/health.md` "What comes in from the watch"): the reader with the three
  things above, late, changed and deleted records, one practice for two loggers and splitting them again, weight and food out to Samsung Health (his yes, 24 Dec), and a plain
  watch page: connect, last synced, sync now, what Android has switched off, disconnect.
- **In the test app**, under Health → Sleep and recovery (#195, `docs/health.md`): last night, his normal, heart rate asleep, steps, what stands out, rest per
  muscle, sleep against lifts. Tried twice on 22 December on his real history: four answers were wrong the first time (full
  nights called short, for one), the fixes held the second time, and one more (a long nap taken for the night) is fixed too.
- *24 Dec:* **a night can be written down by hand now** (branch `claude/project-thread-gwdq5b`): his watch has no night on more than half the days, and until now only the Coach
  could write one, which the watch then replaced without a word, also with a night it had stopped measuring.
  What he writes down wins now, whatever the watch says.
- **Missing.** His yes to Android's question and a week on his phone. Then blood oxygen, VO2 max and heart rate asleep each against his own usual range (all in old Aven; sleep
  length already has one), the night's heart drawn as a curve (the readings are kept), and the real screens.
- **Not known yet:** whether last night is there in the morning before Samsung Health has been opened. If not, the home
  has to say so. Tested first, because it decides what the morning can show.
- **What can come:** steps, sleep stages, blood oxygen, VO2 max, workouts with heart rate, and from the watch's body scan
  body fat and calories at rest. Resting heart rate, heart rate variability, breathing and skin temperature have never
  arrived from Samsung (`docs/research/watch-data-2026-12-22.md`). Lean mass, body water
  and bone aren't on
  [Samsung's list](https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect)
  either, so old Aven's rows for them were probably always empty; one look in his backup settles it. Lean mass can be worked
  out from weight and body fat.
- **Better this time.** Numbers against his own normal, with their age. A missing night is "not known", never bad. No
  readiness score.
- **Done when** seven mornings in a row match Samsung Health once the watch has synced, "not here yet" is shown as just that,
  and a practice logged on both sides is there once.

### 9. You: settings, goals, the weekly review · in the test app, then eyes
- **Today.** You holds the backup and a page for building. No settings, no goals, no history.
- **In the test app**, under You: every setting with Undo (#190); goals with a pace, new bests, week totals, sets per muscle and the
  weekly review (#193, `docs/progress-numbers.md` there). Tried on his real history: five answers were wrong (a few minutes
  of moving counted as a training session, for one). Four are fixed and held in a second run, the last comes with the
  import (3).
- **Missing.** The screens (being drawn). What he really burns a day, worked out from his food and weight: the Coach already
  gets it once there are enough full days (`src/coach/facts.ts`), but no screen shows it. Show it with how sure it is, and
  at a reached goal weight, what keeps him there. Only shown: calories that adjust themselves are later, by his word. A goal
  for sleep, if it stays in the drawing: weight, a lift and workouts a week have their numbers, sleep doesn't. Plus three
  things nobody has built, and one that is:
  - Targets kept by date, so a new calorie goal doesn't rewrite how last month looks. *24 Dec:* **logic ready** (branch `claude/project-thread-gwdq5b`), and old
    Aven's list of calorie goals comes along with the import (3). No button needed: the day's page and the weekly review use it by themselves.
  - **New:** the first daily calories and protein worked out from height, weight, age and goal.
  - Delete everything, with a copy first (*24 Dec:* the deleting itself is only written for the web page's storage, not for the phone's).
  - What the Coach costs this month, with a limit. It counts today, but nothing stops it.
- *24 Dec:* **every page but Home and Food stayed on yesterday** when the app was left open over night: Train offered yesterday's
  workout, and "last night" was the night before, until something was saved. Fixed for all of them in one place (branch `claude/project-thread-gwdq5b`).
- *24 Dec, read line by line:* the numbers behind goals, the weekly review and Health hold up. Two faults, both fixed: a holiday counted as a failed week for "three times a week", and a
  lift he had swapped out because it stood still came back as next week's "beat your best".
- **Better this time.** The weekly review only draws conclusions from days with enough logged, and picks at most three things
  for next week. After a week with too little logged it says so and picks none.
- **Done when** every setting can be changed and undone, a new calorie goal leaves last week as it looked, and the Sunday
  review shows numbers he can count himself.

### 10. One app with all of it, proven · Claude, then hands
- **Today.** All of it is one app in PR #200 (branch `claude/project-thread-jh9bwa`), with a plain button for each part
  that had none. GitHub builds it and taps through the whole ordinary Thursday (passed 22 December, 28 of 28). Most of it ran on
  the OnePlus too, the locked phone and the update mid-workout included. The version with the new home and the fixes (3b8e4eb) is
  on GitHub's test phone now and goes on the OnePlus after that. Nothing of it is on `main`.
- **Missing.**
  - The rest of the ordinary Thursday on the OnePlus: the steps that ring, a restart, his voice.
  - The problem log (#194) is in it, with You → Send a report. It has to be on from the first day, so a crash in the switch week leaves a trace.
  - **New: how a fix reaches his phone.** Every version goes from his PC today. In the switch week a fix has to arrive the
    same day, also with the PC off. Claude's pick: Google Play's internal testing, a private channel for up to 100 invited
    people. Updates come through the Play Store, by themselves or with one tap on Update. It is also the way to friends (27)
    and to the watch app (11). It costs 25 dollars once and his ID, and Google may object to the lock-screen part, so that is
    tried first. His yes.
  - **New: the way back.** If he returns to old Aven on Thursday, Monday to Wednesday exist only in Aven 2. A plain list of
    everything that changed since the switch, also fixes to older days, to read and type over, is enough.
  - **Three years of data, never tried on a phone.** Even to show today, the app first loads all three years. Exact steps:
    1. In `tests/engine/fixtures/madeUp.ts` make 156 weeks instead of 10 and write the file out (about 40,000 records).
    2. Bring it in on the OnePlus with the next build (`tools/native-app/data-proof.mjs`, step "in").
    3. Time five cold starts, twenty ticked sets, opening Train and Food, one Coach question and the daily copy. Do the same
       with ten weeks of data.
    4. Aim: home drawn within 2 seconds, a tick within a tenth of a second, no visible hitch during the copy. If not, the
       app should load the last months first and the rest behind it.
- **Done when** the ordinary Thursday above passes on the OnePlus, then three days on three years of data without a crash or a
  hitch, a day with it costs no more battery than a day with old Aven, and one fix has reached his S26 with the PC off and
  his data intact. Then he uses only Aven 2 for seven days, old Aven's reminders off and the app itself untouched, and
  doesn't open it once.

## 3. The first weeks

11. **Done on his wrist** (Claude, hands). His own wish, 6 and 9 December. Starts as soon as item 2 has passed the OnePlus.
    The buzz was on time 19 of 19 on his watch, and a phone notification shows no buttons there, so it is a small watch app:
    this set, Done, Undo, rest. A late tap can't tick the wrong set: every Done names its set. The watch shows whether a tap
    has arrived, so he doesn't tap twice when the phone is out of reach. How: #166 §2.
12. **The next set is right** (Claude). In the test app: after a light week, a bad day or a long break the next weight now makes
    sense (#193, re-tested). *24 Dec:* pull-ups and dips with weight on, and lifts with the machine's help, only ever asked for one more rep, 13, 14, 15, in both apps.
    Now they move like the rest: at the top of the range more weight, or less help. His own smallest jump per lift came along from old Aven but could
    not be seen or changed; now under You → Strength → the lift (both on branch `claude/project-thread-gwdq5b`). Missing: a plank or a run
    only asks for the same again; warm-ups in plates he can load, his last numbers beside each substitute when the machine
    is taken, two exercises in turn, timed sets that count down, "how many more could you?" only when it changes something.
    Old Aven also had "only what my equipment allows" in the exercise list; the app has no place for his equipment yet.
    **New, from the apps other people use:** which plates go on each side of the bar, a shorter rest after a warm-up (today
    it gets the full rest), and a drop set marked as one, so next time its lighter part isn't planned as an
    ordinary set. A failed set needs no mark: fewer reps already say it.
13. **Each exercise has its own page and memory** (Claude, eyes). Tap the name: the last times with dates, am I getting
    stronger, best sets, how to do it. **New:** its own rest, the seat or pin of the machine, for dumbbells whether the
    kilos are per hand, and a note that comes back (see the fault in 4). An injury he told the Coach about shows beside the lift it concerns.
    Today the app keeps only the weight jump per lift (#193).
14. **Food without a label** (Claude, eyes). A dish somebody else cooked, or a restaurant plate, saved as a range and marked
    as a guess; a photo of the nutrition label read on the phone; favourites, his own meal names, jump to a date. Also from
    old Aven: fibre, sugar, saturated fat and salt for the day (kept, not shown), his own corrected copy of a food with
    wrong numbers, more than one portion size on it. **New:** what is left of the day after this portion, before he logs it.
    The Danish
    product list is from October and nothing renews it. A photo of the plate goes to the Coach (16).
15. **Fix last week's mistake** (Claude). **New:** a list of recent changes, each with Undo. The app keeps them all, and Undo
    already refuses to overwrite something newer. Today the button is gone after eight seconds. (On a new phone the list
    starts empty.)
16. **The Coach does what he asks for** (Claude). **Rule since 24 Dec, told to Omar: first everything the old Coach could do, then the new things.** (Before that this
    line said matching the old one was not the aim. He saw it himself: "Last time I checked, that's already in the code.")
    - **Old Coach against new, from both codebases (24 Dec).** The logic is taken over, not the look. In the new app nearly everything on this list can be done *by hand*;
      what is missing is the Coach's hand for it. Ranked by how often he'd use it. **✓ = built 24 Dec** (`docs/coach/IN-APP.md`, "In the app"), in the test app with this branch's pull request.
      *The new Coach can already:* log food, calories, water, weight, measurements, sets, sport on any day, and what the old one couldn't: sleep; change an amount, put another food in its place, delete; start and
      shorten a workout; swap, add, remove, reorder in a routine or the open workout; build, rename, delete routines; the week, one day, sports, breaks, gear; calorie, protein and water targets; notes with an end date;
      look up everything logged and old talks; five charts; the web; Undo.
      1. ✓ *Many times a day:* **a photo of the plate** (or of a label, a machine, a program: the old one read all four); a food or a whole meal **to another meal or day**, or copied; "that's all I ate today".
      2. ✓ *Every workout:* **finish it, throw it away, pause, go on**; the rest (start, skip, longer); a note on an exercise; "that set was 8, not 10", also last week's; delete or rename a workout.
      3. ✓ *Every week:* **a goal with a number and a date**, how it stands, the plan that was agreed and whether it holds, "done" or "dropped"; **open the right page and know how the app works** ("where do I change my target?");
         **change any setting** (carbs, fat, fibre, default rest, units, language, name, height, when the day starts).
      4. ✓ (the two charts stand in the Coach's plain card; their look waits). *Now and then:* save a meal, log a saved one by name; a recipe with its numbers from real foods; a food of his own from a label; a day built from muscles ("chest and triceps tomorrow"); a copy of a routine;
         an exercise of his own; the weight jump of a lift; a chart of volume and of time on the mat; a promise ("log every day this week") that is counted and closed.
      5. ✓ but for the backup and the habit of swapping back; it speaks when the Coach is opened, not on Home. *By itself, without being asked:* the old one put a note on Today for: a missed or open workout, heavy legs next to wrestling, a stuck lift, a muscle with little work, protein low for days, a goal off its pace or reached, no weigh-in, an old injury
         ("still true?"), a backup. It learned from what he kept moving or swapping back (twice = a habit). It asked for a goal when there was none. One daily reminder for training (✓ 24 Dec, better than the old one: only on days with something planned, and it says what is first).
      6. *Voice, partly:* it listened, read aloud and had a full voice screen. ✓ Listening: a mic button with the phone's own hearing (25 Dec, PR #224). Reading aloud and the voice screen belong to the live voice, tried on the PC first.
      Left out on purpose: colours, backgrounds and cards on Today (the new app has none), favourite foods (what he eats often comes first by itself), calories trimmed after a heavy day (his word, 2 Dec: later).
    - **Exercise swaps (Omar, 22 Dec):** "many exercises are actually good for a swap right now... it's like training the same thing", and "I can
      just ask it, is it a good idea to swap this for this, and what should I swap it for?" So: the Coach spots exercises in the week that
      train the same thing, answers that question with one pick and the reason, and makes the swap with one tap and Undo.
      *There already:* a swap in a routine that keeps sets, reps and rest (`editRoutine`, `do: 'swap'`, `src/engine/routines.ts`) and one in the
      running workout (`src/engine/liveWorkout.ts`), both with Undo; muscles and equipment per exercise; sets per muscle
      (`src/progress/read.ts`); how each lift moves; and the Coach can look his routines up (item 7).
      *Added 24 Dec, logic, test app only:* the kind of movement per exercise, stand-ins best first, what a routine does twice and what the week leaves out (`src/engine/stand-ins.ts`), and
      the Coach swaps, by order or by button, for good, for a day or in the open workout. *Missing:* the swap list on the workout's own screen.
    - **The Coach changes the plan (Omar, 24 Dec: "It needs to do absolutely everything"):** routines, the week, breaks, a whole new plan, one Undo each (`docs/coach/IN-APP.md`, "Changing the plan"). Logic, test app only.
    - **After that, what a real coach still has** (24 Dec: Claude Opus, Codex and Gemini Neon each made a list; this is the three compared, best first). The weeks played with the Coach (24 Dec) decide the final order.
      1. ✓ *Did it work?* (24 Dec, test app only, `docs/coach/IN-APP.md`) Every change keeps why it was made and what it should do. Weeks later: it worked, it didn't, never really tried, or can't tell, and what now. What is solved stops coming up. Old Aven did this for goals only
         ("we agreed 9 reps; it's been 8, 8, 8, 8"). Here it only asks after the next workout, when he asked it to. All three call this the difference between an assistant and a coach (item 17).
      2. ✓ *The first talk* (item 21): goal, days, sports, gear, one question at a time; and it takes over a program he pastes or photographs. Old Aven had a form.
      3. *Knows his gym and his body:* what each place has, seat and pin, what he hates, what hurts. One truth when he and the watch disagree about a night, and one meaning of "stuck".
      4. ✓ *Reminders on the phone* (29 Dec, test app only), set by talking, for a time or after a sport.
      5. ✓ when the Coach is opened. *Speaks first:* one line at the right moment, quiet otherwise. On other screens it goes with the Coach's look.
      6. *Knows what he is looking at:* "is this worth doing?" on an exercise, a meal or a chart (old Aven: a long press).
      How he logs food, his words, 24 Dec: "Sometimes tap my usual meal if that's what I ate. Say it out loud, like 500 grams of skyr, 200 grams of blueberries or something like that. And sometimes also take a photo."
      Later: patterns over months, plans for a tournament or a trip that end by themselves, running plans. The calendar: ✓ 29 Dec. Left out, all agree: automatic calorie changes, form-checking from video, social feeds.
17. **The Coach looks ahead and looks back, quietly** (Claude, eyes). One line on the home, one after a workout, one on
    Sunday. The part worth the most: every change it makes keeps its reason and what it expected, and weeks later the Coach
    compares. "You finished both shorter sessions; the sick Thursday didn't count." It says "too early" or "can't tell" when
    that's the truth (#166 §7.3). Old Aven never did that. ✓ 24 Dec, test app only (`docs/coach/IN-APP.md`, "Did it work?"), with
    what old Aven did do, on his own ask of 26 October: while he loses weight it watches whether his main lifts fall, the early sign of losing muscle, and says so.
    The app already works out five things without AI (`src/coach/findings.ts`: a stalled lift, fewer workouts, a goal off its
    pace, a heavy week, a food log too thin to trust), but they only come up when he asks. The home says one line
    per moment (`src/home/moments.ts`) and none of them is one of these yet. Old Aven also noticed: heavy legs the day before or after wrestling,
    a muscle that gets little work, many hard weeks in a row, a week without a weigh-in, a goal reached, and an old note about
    an injury ("Still true?"). Memory also lost "add something the Coach should know" by hand.
18. **The home knows where he is** (Claude, one permission for the place). Sun and place are fixed to Aarhus and there is no
    weather yet, though the picture he loves is made to follow both. Without internet it shows the sun only. His next alarm
    is read and set (23 Dec); his calendar comes only if a screen really uses it.
19. **His body over time** (Claude, eyes). Weight as a trend with an odd weigh-in marked and easy to fix (5), measurements,
    body fat from the watch, progress photos that stay on the phone, without the place they were taken. Photos have no place
    in the data yet.
20. **Quick ways in** (Claude, eyes). Hold the icon for Start workout, Log food, Ask the Coach. A widget only if he misses
    one.

## 4. Before a friend gets it

21. **The first open** (Claude, eyes). Language, then two ways: "Bring my data" or "Start my first week". A few questions, and
    a usable day without AI; the Coach's talk is the nicer way when there is a key. Nothing exists today but a starter plan
    under Train. From old Aven, and missing there: which weekdays he can train (it asks only how many, though
    `src/engine/starter.ts` takes the days), the sports he already does, skip for each question, and all of it again later. Old
    Aven also kept his goal, experience and equipment; the new plan forgets them, so the Coach never hears of them. Each
    permission is asked where it's first needed, not all at the start.
    **Omar, 22 Dec:** his goal is "something the coach should ask you when you start using the app", so the Coach's talk asks for the goal
    (stronger, bigger, leaner), the sports with their days and times, and the program he follows now.
    *There already:* the questions (`docs/COACH.md` §6), goals as memory the Coach reads, sports with days and times in the week, routines,
    and a starter week from the same answers. *Built 24 Dec, needs a key:* the talk itself, the first week from it,
    first calories and protein, and a program read from a photo or a paste (`docs/coach/IN-APP.md`, "The first talk"). *25 Dec:* all
    of old Aven's questions and more, with answers to tap, skip, and the rest on later days, and the same talk without a key or internet. *Missing:* the first screen with the two ways.
22. **It looks like an app** (eyes). **New:** there is no icon, launch picture or version number yet (the notifications have a plain barbell since 23 Dec).
23. **Danish all the way** (Claude, then a Danish reader). The app is fixed to English and doesn't listen to the language
    setting. About 60 texts and the camera question have no Danish.
24. **A Coach for friends** (his yes). **Until this is there no friend can use the Coach's AI:** Omar pays, and his key can't be put in
    their app. They get the first talk, the plan and what the phone can do by itself. Their own Claude key with a short guide, or an invite through a small server of his
    that passes questions on, keeps nothing and has a limit per friend. Before the first message, in plain words: what is
    sent, and to whom. "Continue without the Coach" is just as visible.
25. **It works for other people** (Claude). Big text, a screen reader, less motion everywhere (only the home respects it), a
    smaller and slower phone, pounds everywhere (only Train shows them), miles, a person with no sport and no gym. Every
    chart also as a plain table of numbers, which is what a screen reader can read. Old Aven had it on five charts.
26. **The right to use everything** (hands). **New:** nobody wrote down where the 13 place photos come from. Also the food
    data's credit lines, the fonts and any exercise figures. Decided before the first friend, not after. The name matters only
    before a public release: an American credit card company is called Aven too.
27. **Getting it onto their phone** (hands). By Play's internal testing (item 10): an invite link, and updates through the
    Play Store. By a file: Samsung stops it until the friend switches Auto Blocker off, and from 2027 Google wants the maker
    registered everywhere (free for up to 50 phones, Google's page of 30 November). The well-known "12 testers for 14 days"
    only counts for a public release. Checked with Google on 22 December.
28. **Three to five people use it for a week** (hands), and the exam gets fresh cases first.

Android only. An iPhone version costs a paid account, a second build and a second phone to test on.

**Good, for later:** a round timer for the mat, a competition day as one entry, a spoken cue in headphones, his data as a
spreadsheet, left and right side logged apart.

**Wishes from the night of 23 December, written down, not planned yet**
- Widgets on Health that he can make bigger or smaller, moving as well as the rest.
- Reminders and his calendar through the Coach ("That would be fucking useful"). Android allows both once he says yes to its
  question; alarms he made himself mostly can't be changed. ✓ Built 29 Dec after his yes, test app only (`docs/coach/IN-APP.md`).
- The bar at the bottom of each screen carries one suggestion from the Coach at a time, by the Coach's own rules, and nothing when there is
  nothing worth saying. Today that bar shows the next useful thing without the Coach. Belongs with 17.

## 5. The back end: where every gap stands

| Gap | In the code today | What's left | Without him? |
|---|---|---|---|
| The running workout isn't on the phone's own core | In the test app, #201; Done, +30 and Skip passed on the locked OnePlus | The ringing steps in item 2 | The OnePlus partly, then the gym session |
| Nothing leaves the phone (#182, gap 1) | Drive copy written, 14 tests, never compiled or run | Compile, run on the OnePlus, his three Google clicks | Only the compiling |
| The app slows as data grows (gap 2) | Fixed for saving a set and Undo (#185, in the phone app). Opening, the Coach's facts and the daily copy still read everything | The three-year test in item 10 | Yes |
| Old Coach chats were thrown away (gap 3) | Fixed live (#183) and on the phone (#184), also in the backup | A page to read and search them | Yes, then eyes |
| Nothing records a failure (gap 4) | In the test app, #194 | Make it crash on purpose on the OnePlus (a screen, the app, no memory) and read the report | Yes |
| Friends need a search key too (relay) | Only a small server for search, in #176, not switched on | One server for both keys, with a limit per friend | Can be written; switching it on is his |
| A model that is retired stops every Coach (relay) | The app picks a model per question, from names written into it | For friends the server picks. Until then: an update | Same |
| Importing again changes nothing | In the test app, `claude/project-thread-o07w0h` | The OnePlus | Yes |
| An empty new phone beats the backup | In the test app, same branch | The OnePlus | Yes |
| Corrections add instead of fix | Fixed in the joined Coach (#199); a typed one passed on the OnePlus | The Coach exam | Yes |
| The Coach sees one fixed page of facts and can't look back | Fixed: it looks in his log for any dates, in the test app (#205) | The Coach exam, then the phone | Yes |
| The new numbers were only tried on made-up data | Run twice on his real backups on 22 December, read only. First nine wrong answers, eight of them fixed; the fixes held, and the few small ones the second run found are fixed too (#193, #195) | The ninth comes with the import | Yes |
| Targets have no history | Open. The import skips the old ones | Item 9 | Yes |
| Nothing reads the watch's data | Built 24 December, tried with a pretend watch only | Item 8 | His yes to Android, then a week on his phone |
| The phone never rang with the screen locked, and never asked if it may | In the test app, #201; a rest that ran out on the locked OnePlus gave its alert | The rest of the phone test in `docs/native-app.md` | With his hands |
| Next weight after an unusual week | In the test app, #193 | The OnePlus | Yes |
| Food search by name failed at times | Fixed, in the test app (#189) | The OnePlus | Yes |
| Danish products are from October | One snapshot, nothing renews it | Renew it with a release now and then, his own scanned foods first | Yes |
| The build existed on one PC only | GitHub builds a test version and starts it, #188 | A version for real phones: the 13 places need a private spot (the repo is public) and the key a safe one | Mostly |
| The signing key | One test key anyone could copy | The final app-signing key, the same one for a file and for Google Play, or he has to install again. A second safe copy: lost outside the Play Store = no more updates | No |

The 13 places themselves are safe: `home-rises-2026-12-22/` in the shared folder holds all of them at full size, day to night
(115 files, 45 MB, checked).

**Handled well, nothing to do:** full storage, a restart in the middle of a workout, a new way of storing the data (a copy
first, then all or nothing), a plan changed while a workout runs, clock changes and travel, doubles after a retried save,
food after midnight, amounts nobody knows, Danish decimals ("82,5"), assisted lifts (less weight is progress), a late tap on
an old set, Undo of something that changed since, the Coach's memory after a restore.

## 6. What waits for Omar

**His eyes or a yes**, nothing urgent
- To feel on his phone: the walk from Home into the gym, https://claude.ai/artifact/UtxGFjQ8bBKS5NBU2n4geE, and whether the home feels
  better when the place steps back (https://claude.ai/artifact/TqqWzpZLq3xX2uP3WKu6sF) than the approved one
  (https://claude.ai/artifact/R2zwJKwNNSYrMZpeXKBXma).
- Coming to him, one screen at a time: the workout options, two for Health, the fourth round of Food, then You.
- The app map, 36 screens: https://claude.ai/artifact/WsYLa6PDChW9XkD8eM4nK9
- The Coach's web search (#176), after its real answers were tested on the PC.
- Google Play's internal testing for his own phone (item 10): 25 dollars once.
- When the Coach's own look starts. The app icon.
- Smaller: rest sound, what Samsung's "Stop" should do to a running workout.

**His hands**
- About 15 minutes with the OnePlus unlocked and headphones ready, for the steps that ring (2).
- One gym session with the locked phone on his S26, then the switch week.
- The final app id and key, before moving day. Three Google clicks for the Drive copy, right before the switch.
- Android's question about health data, and two checks on the watch the watch thread asked for.
- `deploy.bat` when friends get search.
- A Dane who reads the Coach's Danish, and three to five testers.

## 7. Every old Aven feature, and where it is now

Most of what says *logic ready* below is in the test app since PR #200; the numbered item it points to says which.

All 247 features of old Aven (v0.1.184 on 27 October; nothing new came after). Numbers point to the items above.
This is the list for the last check before old Aven is closed. That count lumps details together, so areas get a second look,
screen by screen. By now all of them have had it. It found about 40 missing details, most of them small.

**Home** (looked at twice)
- Works: date, food so far today, today's workout before and during it, the last workout, the Coach and You one tap away.
- In the test app since 23 December: the workout after it's finished, calories left, something to start on a day without a plan (1).
- Logic ready: water, week strip, missed workouts and moving them, sets per muscle, new bests, weight and its trend (4, 5, 9).
- Missing: usual foods in one tap (5), how long a workout takes, its muscles, and the next one with what to beat (4).
- Folded into the Coach's line: Coach pin, briefing, health line, training reminder, notes and nudges, daily insights,
  week in review (17).

**Workout** (looked at twice)
- Works: full page that swipes down to a bar with the rest on every page, rename, clock with pause, sets and kilos,
  one-exercise view and list, add set and warm-up, change or delete a set, swap, move, remove, rest per exercise in this
  workout, number pad that logs, the plan's numbers in one tap, last time beside each set, untick, a tick wakes a paused
  clock, rest −15 and +15 and skip, haptics, new best at once, stuck and "why this weight" lines, finish by holding, throw
  away with Undo, empty workout, summary with records and last time.
- Logic ready: rest, sound, Done, +30 and Skip on the lock screen, "still training?", fix a finished one, workout detail,
  delete, repeat (2, 5); keep a change in the routine, or save the workout as a new one (4).
- Logic ready since *24 Dec*, buttons to place (1): two exercises in turn, exercise note, a miss in one tap. The screen stays on by itself.
- Missing: effort (12: old Aven's own numbers for it are kept); injury
  flag (13); sets by voice (16); note, planned against done and next time in the summary (5).
- Goes another way: the check-in form after a workout became a question from the Coach, only when it helps.
- Left to the new design: status bar, progress line, Finish glow, card sheen, gliding outline, jump to the next set, the last
  seconds of the rest, the change between list and one exercise, the day that fills in the week after a workout.
- Rule to keep: one way to tick a set, whether by tap, voice, Coach, lock screen or watch.

**Train** (looked at twice)
- Works: routines with what's in them, when each was last done, start, exercise search in both languages, by muscle, substitutes first.
- Logic ready: make, copy and order routines, own exercises, fixed days, rotation, one-off days kept out of the list, sport
  days, missed ones, sport and cardio with rounds and effort, starter plan (4, 5), weight step per lift (13).
- Missing: screens for all of that, picking several exercises at once, the muscles of each routine on its row, dragging into
  order (4); only what his equipment allows, by kind of
  equipment and movement (12); exercise page with chart and steps, muscle map (13).

**Food** (looked at twice)
- Works: day by day with swipe and week strip, total with macros, meals, swipe to delete with Undo, copy a meal to today,
  clear a meal, one sheet to add, search in both languages with 1,390 official Danish foods and 3,660 Danish products
  offline, online search, barcode, quick add, own foods, saved meals, recipes by cooked weight, last time's amount in one
  tap, "that's everything today".
- Logic ready since *24 Dec*, buttons to place (1): water in one tap, copying a whole day.
- Missing: scanned products again offline, a barcode typed by hand, one meal copied to another day (5);
  favourites, own meal names, notes on a day, jump to a date, the day's fibre, sugar, saturated fat and salt, a corrected
  copy of a food, several portions (14); plate photo, dictation and its remembered choices, recipes with a shopping list from the Coach (16); each day against
  its own target (9).
- Goes another way: heavy-day watching is the Coach's judgement per person, not a switch (old `eating.ts`).

**Coach** (looked at twice)
- Works: chat kept on the phone, actions with Undo, memory he can read, change and delete, check-ins he allowed, thumbs with
  a why, think deeper, stop, try again, new chat, charts, web links, the right model by itself, a line that says a big
  question takes longer, chats in the backup.
- Logic ready: food, water, weight, sport, starting and moving a workout, and undo, typed without a key (5); answers that
  appear word by word (7).
- In the test app since 22 December: looking anything up, his usual foods, notes, sets per muscle, records and measurements too (7).
- Missing: how the app works (16);
  speaking first, adding a memory by hand (17); most of the old 56 actions, talking, the full voice screen, reading aloud
  (one voice, not 30), Undo by voice, photos, "ask the Coach about this" by holding anything, plan a day, a photo of a program (16); first questions to tap, the
  next message while it answers, searching old chats, habits learned from Undo (17); spending limit (9); what is sent, before
  the first message (24).
- Kept for the voice part: his own lifts and foods as hints for the speech recognition (old `sttNames.ts`), cleaning the
  recording first (old `audioprep.ts`), and one conversation for voice and chat (old `thread.ts`).
- Its few safety lines stay as they are (no age rules since 1 December).

**Progress and health** (looked at twice)
- Logic ready: goals with a pace, new bests, trends per lift, sport minutes, kilos per week, weekly review, sleep and its
  score, heart rate asleep, steps, measurements, weight and measurements for an earlier day (5, 8, 9). A wrong weigh-in kept
  out of the trend, and what he burns a day: only the Coach hears of them (5, 9).
- Missing: every screen; the night by the minute (heart with its lowest point, stages), steps against his usual by this hour,
  oxygen, VO2 max and heart rate asleep against his own range, body fat and calories at rest, his day in 24 hours, and the
  watch page: connect, last synced, sync now, reading while closed (8); charts with 4 weeks to all, earlier reviews, what
  keeps a reached weight (9); charts as a table (25); progress photos (19).
- Goes another way: the ready score. The data from Samsung can't carry one, so Health says what stands out instead.
- Can't come from Samsung: body water, bone (8).

**Settings and data** (You looked at twice)
- Works: backup, restore with a look first and Undo, daily copies, import from old Aven, the Claude key in Android's safe, a
  save that fails says so.
- Logic ready: name, birth year, height, sex, goal weight, targets, units, language, week start, day start, default rest.
- Missing: the settings page itself, less motion everywhere, rest sound, haptics on or off, delete everything, what leaves
  the phone, version and what's new, credits (9, 22, 26).

**First day and app shell** (looked at twice)
- Works: four tabs, back closes the top sheet, sheets that can be caught, toasts with Undo, haptics, the page behind sinks.
- Logic ready: a starter week without AI, with a plain form (4, 21).
- Missing: the first day, and doing it again; which weekdays, his sports, his answers kept (21), shortcuts (20), launch
  picture (22), a friendly page when a screen breaks,
  "there is an update", a test app beside the real one (10).
- Gone with the web app: persistent storage, Danish loaded separately, glow and dither machinery, `#hc=` addresses, the
  American food list through a server, the Android wrapper.

## 8. Left out, and why

**Cut with his yes on 27 October (1 to 6), and what he changed (7)**
1. Looks: 8 palettes, 9 backgrounds, glow strength, colours per tab. The chosen design decides, in light and dark.
   Colour themes are out too (his no, 22 December).
2. Ordering and switching the cards on Today. One fixed, well-chosen home.
3. Fixed reminders and forms: training reminder, form after a workout, heavy-day switch. The Coach decides when to ask.
4. Separate places for notes and reviews. One Coach voice.
5. Wrestling and "never lighter" built in. Learned per person instead: your sports, your way of training.
6. Building tools in Settings (rest traces, stutter recorder, frame meter). A hidden page.
7. Later, not first: Google Drive copy (now item 6), exercise figures (drawn and liked since, 22 December) and clips, demo data, the workout's breathing light.
   Changed by him: the backup file came first, and the watch right after the core.

**Left out now** (Claude's call; any of them comes back if he misses it)
- Rep counting by the watch: often wrong, and one wrong count costs more than a tap.
- A readiness number, streaks by the day, badges, a feed, a share card: they reward the app, not the training. Weeks in a
  row stays, and a break doesn't end it.
- Adding burned calories to what he may eat: the watch guesses, and eating it back is how a cut stalls.
- Accounts and sync: one person, one phone. A file moves it. The data is built so sync can come later.
- Choosing AI models, thinking levels, extra keys, microphones and 30 voices, and a line saying which AI answered: the app
  picks the right one. A key for speech comes back only if the phone's own Danish isn't good enough (16).
- Switches for two workout views, water amounts, how pages move, the frame rate and online food search: the design decides,
  the water button remembers his last amounts, and online search only runs when he asks for it.
- Route maps: nothing he uses reads them. (Food into Health Connect was here too; he wants it, 24 December.)
- A world food list and exercise videos: thousands of doubtful entries and a lot of space. Danish foods he can trust, and
  the drawn figures.
- A guest mode for a friend who borrows the phone: start an empty workout and throw it away.
- Only if a friend asks: import from Hevy, Strong or MyFitnessPal, cycle tracking, an app lock, tablets.

**Paused or later by his word:** the Coach's own look, the Drive copy, calorie targets that adjust themselves, live voice (the
unmerged `claude/live-orb` branch in old Aven, for its logic only). The master plan's later stages (#163) are still a
proposal; this list is the order until he says otherwise. **Not added:** safety or teen rules.

## 9. How this was checked

- Code read and run on the phone branch and `main`, not only the plans. Odd weeks were played through with small tests:
  second import, light week, five weeks off, one bad day, sick week, corrections in both Coaches, a night-long workout, Danish
  amounts.
- On 22 December in the afternoon Omar asked whether Health and Train had really been held against old Aven. The threads that
  draw Health, Train, the workout and You each sent what they missed here, Food its feature list. The Coach, the home and the
  first day came after. All of it was checked in both apps' code, and every text on old Aven's screens was read once more.
  About a third was already there
  or written without a button (weight for an earlier day, wrong weigh-ins, what he burns a day, when a routine was last done,
  workouts a week, saving a workout as a routine). The rest is in the items now.
- On 23 December, at night, he asked "Have we forgotten anything?" and whether there was still a big list. What was finished since the
  morning before is marked, from the test app's own notes and the OnePlus test, and his wishes from that night are written down.
  Not gone through point by point again: "So we do not have to recheck it. It's an actual good list."
- On 24 December he said it plainly: "You don't take a look at the code, see what's already implemented". So the code itself was read, not the plans: the engine,
  the week, workouts, food, home, strength and all the plain pages of the test app, and old Aven's data, workout, settings and every text on its screens. Looked for: what old Aven had and
  this one lost, what is written but no button reaches, and what goes wrong on an ordinary day. The list held up; about ten things were wrong or
  missing. The import, backups, goals, the weekly review and the Health maths were read line by line
  after that, the same night. Not read here: the Coach (its own thread) and the lock-screen core. Nothing was run on a phone.
- Codex (GPT) then read the same code from outside, the same night: 6 of 10, 36 faults, each checked and real. All that aren't the Coach's are fixed in the code
  (`docs/PROGRESS.md`, 24 Dec), but two: **after the phone's clock was set back by hand**, the newest change is not the first one in the history and "undo" can take an older one; and an app older than a
  backup file would describe it wrongly, which can't happen while there is one version of the data. Do that one before the first change of the data's version.
- GPT (`gpt-6.2-astra`, high) first wrote its own list of 56 situations without seeing ours. Most were handled. It added:
  undoing an old mistake, targets by date, the odd weeks, no first day, big text and a screen reader.
- Then it lived 21 days with this list once and tried to break it three times. **All three times it gave 6 of 10, with new
  faults each time.** First: nothing said when a piece is done (now every one of the ten has a "Done when"). Second: three
  answers to "what's next?" (now one order of work and a first milestone). Third: "ready" meant too many things (now three
  steps). The real faults were fixed after each round; the text after the third was not judged again. About $1.30 in all.
- **Claude's own score: 7.5.** Biggest weakness: it is built from code, plans and played-through weeks. Nobody has lived one
  whole day in Aven 2 yet, so the first ordinary Thursday will find things no list has.
- **Where GPT and Claude disagree.** GPT would put off live weather and any growth of the places, the server for friends, and
  the Coach looking back at its own changes, because a better week doesn't prove the change caused it. The places and their
  weather stay, because he loves them. The server stays an open choice for him (24). Looking back stays, with "can't tell" as
  an allowed answer. GPT also says 20 phones where Google's own page of 30 November says 50. GPT is right about no readiness
  score, no sync and no world food list.
