# How Aven fits together

Every screen, what it is for, and how you move between them. Structure only: it says nothing about the look.
Made 22 Dec 2026 after Omar asked: "how is the app going to be structured, organized, and everything like that? ... Have you made a plan for that?"

- Tap-through version (grey on purpose, private to Omar): https://claude.ai/artifact/WsYLa6PDChW9XkD8eM4nK9
- Its files: shared folder `aven2/app-map-2026-12-22/page/`. Everything needed to build from is written out below.
- Status: second version, proposed by Claude. Omar saw the first (56 screens, 7.5) and set the bar (22 Dec, 01:28 his time): "I want it to be at least a 9 out of 10. I don't get why you also have to use logic and make sense of it. You get what I mean? So it's good user experience. And it of course has to look very, very beautiful. no clutter, But still very good. You know what I mean? But it's still a very good app." He has not reviewed the second yet. The first is kept in `page-v1/`.

## His newest rule, 22 Dec 14:05

"the home screen can only, of course, has to be minimal, but everything else also has to, you know, put the things in front of you ... A normal person can understand ... a little more normal, like other apps, but of course in a better way."

What it means for this map (Claude's reading):
- Every screen except Home shows its content and scrolls. A swipe, a pull or a hold may be a shortcut, never the only way.
- So the pill's **name** can't be the only door to something. Whatever sits behind it also needs a button or a row you can see: "Other" beside Start in Train, a visible way out of the workout besides pulling down, swap on the exercise itself.
- What still holds: which screens exist, what lives where, the workout's ways in and out, and the rules below.
- The grey map gets redrawn once he has picked the layouts, not before.

## How you move

- **Four tabs**: Home, Train, Food, Health. The Coach button sits beside them. "You" is top right on every tab.
- **Pages** slide over a tab. **Sheets** are for quick things and close themselves, with Undo. **The workout** covers the whole app.
- **One pill at the bottom**, never two. Its button does the next thing. Tapping its **name** opens something else to pick, everywhere except inside the workout. Proposed, from the You sketch: a small arrow after the name on every pill that opens more, so people find it. A running workout takes it on every screen ("Resume").
- **Swiping sideways on Home** moves through the day, never between tabs.

## The workout's ways in and out

- In: Start on Home, in Train or on a routine (straight in, no stop on the way), the lock screen, the running pill, and opening Aven mid-workout, which opens the workout (the test build opens Home with a small bar; change that).
- Out: pull down and it becomes the pill everywhere. Finish sits in the workout's header and goes to the summary, and from there Home flies to the next place. "Not finished yet" goes back in.
- **The set and the rest are one screen** that changes by itself. Only the lift, the number and Done (or Skip) are on it; the rest also has plus, minus and Undo. Tapping the number opens the pad. Tapping the lift's **name** opens one sheet: this lift first (its done sets to fix, the likeliest swap one tap away, its page with how to do it, note and history), then the others to jump to. Agreed with the workout design thread, 22 Dec.
- **Inside the workout the whole pill is Done or Skip**, so a tired thumb can't miss. Pulling down is a gesture (and Android's back), not a button.
- The lock screen and the watch show exactly the phone's state: the rest, or the set with Done. Skipping the rest never records a set.
- Wrestling has its own running screen: a clock, rounds, End. What the watch recorded and what was typed become one practice.

## Rules that hold it together

- **Everything lives in one place.** Strength in Train, weight in Health, targets in You. Other screens link there. "Your week in review" (in You, offered on Home on Sundays) is the only page where it all meets. There is no separate Progress page: between sets you want that lift's history, not a dashboard. GPT chose the same.
- **Every change says how far it goes**: this set, just today, only this Monday or every Monday. A short day never changes the routine. Doing Legs today says "Pull moves to Wednesday" before the tap.
- **Planning, logging and fixing never look the same.** A shared picker names its task ("Add to Pull", "Replace the row", "Add to the recipe").
- **A reminder can expire, a record can't.** Home stops asking about lunch or Friday's Push, but either can still be added a week later from Food or All sessions.
- **Not logged is unknown**, never "didn't eat" or zero. A day with a missing or unsure meal shows what is known and stays out of averages, until he says "that was everything". Logging an old workout shows last time's numbers but never saves them as done unless he says it was the same.
- **Each session is done on its own.** A morning run doesn't finish Pull.
- **Everything can be fixed or deleted later**: sets, sessions, meals, weigh-ins, sleep, recipes, watch matches.
- **No night from the watch, no score.**
- **A missed session shows in Train only**, as one row.
- **Nothing is asked on day one that can wait.** The watch is asked for in Health, notifications at the first workout. Day one is one question screen and a week.
- **It works without a watch, internet or AI.** Only the Coach's own answers and food photos wait.

## The Coach: open on purpose

Omar, 22 Dec 2026 (00:57 his time): "The coach, I want to wait for the coach because I want to have something special for the coach. The coach is the overall app. You get what I mean? It's everywhere because it's so knowledge based, and that's why I this is a like this is a like health app, but also like s so AI focused because you know what I'm trying to do with that coach itself, how it's going to be."

So the Coach is not one more screen on this map. Every screen below lists what it could know, say and do there. Its form, look and place wait for him. Don't design it until he says so.

## Every screen (36)

### Home: What matters right now?
- **Home** (tab). One sentence, one number, one button. Tap the button to do it, or its name to do something else.
  - Leaves by itself: What it asks goes once it’s done or its time has passed. Swipe back and that part of the day is still there.
  - When empty: It asks one question, once. It never shows a row of zeros.
  - Coach: knows Your whole day: sleep, plan, food, how last week went. Could say: The one sentence at the top. That is already the Coach talking. Could do: Move a session, change dinner, or answer you right there.

### Train: What am I training, and am I getting stronger?

**State, 22 Dec (sent as still pictures 17:43, no answer yet; the grey map still shows the old version):** `docs/train-screen.md`, PR #204. The swiping sketch is off: "Too minimal and too unique" (14:05). On the three stills after it he said "I like this actually. It's not bad", with more character and a better week (14:54).
- One page that scrolls: the week as seven columns, today's exercises with last time and today's target, Start and Other. Below: his workouts, strength, sets in the last 7 days, the month.
- So the pages below stay: a day, a workout, an exercise, all workouts, history. A day not logged is asked about, never called missed. Every change says "just today" or "every week".
- Not drawn yet: the exercise page, a way to other weeks, moving a training to another day.

- **Train** (tab). Your week on top: tap any day, swipe for last week or next. Then your strength, your routines and what you’ve done.
  - Leaves by itself: A session you didn’t log waits here for a week, then the row goes. Each session is done on its own: after a morning run, Start still says Pull. When all of today is done, Start goes.
  - When empty: No routines yet: “New routine”, and Start opens an empty workout.
  - Coach: knows Every set you’ve done, which lifts are stuck, what wrestling does to your legs. Could say: “Rows are ready to go up. Bench has stood still for three weeks.” Could do: Build a routine, move a day, make today shorter.
- **A day** (sheet). Tap any day. Today: do something else, and see what it does to your week before you tap. Every list here holds the routines you made yourself. Ahead of you: what’s planned, and change it, once or every week. Behind you: what you did, and log it.
  - Leaves by itself: Closes itself when you pick, with Undo.
  - When empty: A free day says Rest, with the same choices.
  - Coach: knows The days around it, matches, and how rested you are. Could say: “Legs the day before wrestling is why Thursdays feel heavy.” Could do: Take “wrestling moved to 18:00 this week”.
- **A routine** (page). What’s in it. Opened from today, changes are for today only. Opened from your routines, they’re for every time. The title says which.
  - Leaves by itself: Start goes while another workout is running.
  - When empty: A new routine is a name and “Add exercise”.
  - Coach: knows What this routine trains, and what it forgets. Could say: “No rear delts in your week. Swap one curl?” Could do: Write the whole routine from one sentence.
- **An exercise** (page). One lift: how to do it, is it going up, what’s next. Also a tap away in the middle of a set.
  - Leaves by itself: Nothing.
  - When empty: Never done it: how to do it comes first, no empty chart.
  - Coach: knows Every set since you started, and what helped last time you got stuck. Could say: Why it’s stuck, and the one thing to change. Could do: Set next time’s target.
- **Pick an exercise** (sheet). One list for the whole app. The top line says what a tap does: open it, add it, or swap to it.
  - Leaves by itself: Closes itself after a pick.
  - When empty: No match offers “Make your own”.
  - Coach: knows What’s free, what you’re good at, what hurts. Could say: “Cable row. Start at 59.” Could do: Swap it and set the weight.
- **A session** (page). One lifting session, practice or run, on any day. Tap anything to fix it. Logging an old one is the same page: from a planned day it knows the lifts, otherwise it first asks what you did. It never fills in numbers you didn’t say.
  - Leaves by itself: Rows with nothing in them don’t show. What the watch recorded and what you typed become one session.
  - When empty: A lift you leave blank stays unknown.
  - Coach: knows How it compares with the last ten. Could say: What went well, what slipped. Could do: Fix “that was 60, not 64”, or fill in “same as last week”.
- **All sessions** (page). Everything you’ve trained, newest first. Lifting, wrestling and runs in one list.
  - Leaves by itself: Nothing.
  - When empty: “Your first session shows up here.”
  - Coach: knows All of it, years back. Could say: Nothing unless you ask. Could do: Find “that day my bench was good”.

### The workout: What do I lift next?

**State, 22 Dec (being redrawn, no picture sent yet; the grey map still shows the old version):** the sketch with only the lift, the number and Done fell under the same verdict, "put the things in front of you". The plan (Claude's, not his words): his place with the number and the loaded lift on top; under it one sheet with the exercise, its sets (last time, kg, reps, tick), the rest and what's next; one big button. The logic below still holds: straight in, set and rest on one screen, Finish that can be taken back, numbers that can be fixed.

- **The workout** (full screen). One screen: the lift, the number, Done. It turns into your rest by itself. Everything else is behind the lift’s name.
  - Leaves by itself: The app’s bar. Pull the workout down and the rest of the app is there.
  - When empty: Started with nothing planned: it opens on picking the first exercise.
  - Coach: knows Today’s target, last time, your shoulder, how the last set went. Could say: The rest is the moment for a word: you’re standing still. Could do: Change the weight, swap the machine, log “8 at 64”.
- **Change the numbers** (sheet). The one place to change a lift’s numbers: this set, the plan, or an old session.
  - Leaves by itself: Plates only show for a barbell.
  - When empty: First time on a lift: it’s blank, not a guess.
  - Coach: knows Your target. Could say: Silent. You’re mid-set. Could do: Take the number by voice.
- **This lift and the rest** (sheet). Tap the lift’s name. This lift first: swap it, fix a set, see how to do it. The others are below, one tap to jump.
  - Leaves by itself: Nothing moves by itself here.
  - When empty: “Add exercise” alone.
  - Coach: knows How much time you have, and which machine you usually swap to. Could say: “25 minutes left? Do these three.” Could do: Shorten the rest of the workout, or swap for you.
- **Finished** (full screen). One true headline. Then it flies you to the next place on Home.
  - Leaves by itself: Shown once. After that it’s a session in Train.
  - When empty: No sets ticked: nothing is saved.
  - Coach: knows Every set against last time. Could say: The honest headline, and what changes next time. Could do: Set the next targets.
- **Practice or run** (full screen). Wrestling has no sets. So: a clock, a round button, and End. A run shows time and distance instead.
  - Leaves by itself: Goes when you end it. Nobody has to use it: the watch can record practice by itself.
  - When empty: No rounds counted: only the time is saved.
  - Coach: knows That you’re on the mat. Could say: Silent the whole time. Could do: Afterwards, ask how it went, if it helps.

### Food: What have I eaten, and what is left?

**Picked by Omar, 22 Dec 14:52: "Your day in order"**, as still pictures (15:04: "I'm very happy with the food section"): `docs/food-screen.md`, PR #203. It fits the screens below. Three differences are Claude's choices, and he hasn't answered on them:
- Add food and a logged meal are full pages without the tab bar, not sheets.
- The usual next meal opens in place on the Food tab, to leave a food out or change an amount, for today only.
- In Add food, single foods gather in a tray and are logged together. A whole meal is still one tap.

- **Food** (tab). What’s left, then the day meal by meal. Tap a meal to log it, or to fix it.
  - Leaves by itself: Nothing. Water and snack stay where they are. A day with a meal missing shows what’s logged, says what isn’t, and stays out of your averages.
  - When empty: Your meals, each with Add.
  - Coach: knows What you usually eat, and what training needs. Could say: “Beef and potatoes tonight and you’re there.” Could do: Log “200 g skyr and two eggs”, suggest dinner, fix a mistake.
- **Add food** (sheet). What you usually eat at this hour is on top, one tap. Or type and pick from the matches, or point the camera. Typing works without AI.
  - Leaves by itself: Closes itself when it’s logged, with Undo.
  - When empty: New person: common Danish foods instead of your usual.
  - Coach: knows Your usual portions. Could say: Silent. You’re in a hurry. Could do: Understand a whole meal in one sentence.
- **Camera** (sheet). Point it at a barcode or a plate. It works out which. Barcodes work without internet.
  - Leaves by itself: Plates need internet and an AI key. Without them it only looks for barcodes.
  - When empty: Not found: add it once, known forever.
  - Coach: knows What you usually put on that plate. Could say: Says it’s a guess when it’s a guess. Could do: Reading a plate is the Coach looking.
- **How much** (sheet). Your last amount is filled in. Change it, or just log.
  - Leaves by itself: Nothing.
  - When empty: First time: a normal portion.
  - Coach: knows Your usual amount. Could say: Silent. Could do: Take “a big bowl”.
- **A logged meal** (sheet). What was in it. Tap one food to fix it.
  - Leaves by itself: Nothing. A meal you eat often becomes one of your usuals by itself.
  - When empty: Can’t be empty.
  - Coach: knows What it was made of. Could say: Silent. Could do: Fix “no banana today”.
- **New food or recipe** (sheet). Type what the pack says, or photograph the label. A barcode you just scanned is remembered with it.
  - Leaves by itself: Nothing.
  - When empty: Only a name and calories are needed.
  - Coach: knows Nothing needed. Could say: Silent. Could do: Turn a recipe link into a recipe.
- **Last 7 days** (page). Seven days against your goal. A day counts when its three meals are logged or skipped, or you said “that’s everything”. A meal you weren’t sure about leaves the day out. The rest are gaps, not zeros, and it says which.
  - Leaves by itself: Nothing.
  - When empty: Fewer than three logged days: no average yet.
  - Coach: knows Your heavy days, and what comes before them. Could say: “Weekends are where the protein goes missing.” Could do: Change the target.

### Health: How is my body doing?

**State, 22 Dec (no pick yet; the grey map still shows the old version):** `docs/DESIGN.md` section 10.1 on branch `claude/project-thread-fl5czk`. The sketch with three depths under water is off, "too minimal and too unique". Of three still layouts he said "I don't know which one to pick" (14:58): tiles "look minimal", the bar on top "also looks fine", the list is "too cluttered".
- New from him, the main point: the Coach leads here. A short message on Health sums it all up, and Sleep and fitness each have their own.
- The same in every layout: each number opens its own page, and a new kind of data becomes a row, never a new tab. No readiness score.
- The rules for missing data and for how the rest of the app hangs on Health (jumps in, the weekly review, old records, waist and photos, the watch, no watch) are in section 10.1b there. What it says about water and depths is dropped.

- **Health** (tab). How rested you are and why, on one page. The button adds your weight, and goes once you’ve done it today.
  - Leaves by itself: A row with no source doesn’t show. No number at all until there are 7 nights to compare with.
  - When empty: One row to turn on the watch, and what works without one.
  - Coach: knows Your nights, heart, practices and food at the same time. Nobody else sees all of it. Could say: What today’s numbers mean for today, in a sentence. Could do: Believe you when you say “I don’t feel like that”.
- **Sleep** (page). Last night, and your normal. From the weekly review it opens on that week.
  - Leaves by itself: Sleep stages only with a watch.
  - When empty: Type when you slept and woke.
  - Coach: knows What your late nights have in common. Could say: “Two nights under six hours, then your bench drops.” Could do: Hold you to “bed by 23:30”.
- **Heart or steps** (page). One number from your watch, your normal, and how it’s moving.
  - Leaves by itself: Only what your watch really sends.
  - When empty: Not in the list without a source. The phone counts steps by itself.
  - Coach: knows What’s normal for you. Could say: Only when it changes. Could do: Explain it in plain words.
- **Weight and body** (page). The trend, not today’s jump. Waist and photos live here too, once you use them.
  - Leaves by itself: Waist and photos only show once you’ve added one. Photos never leave the phone.
  - When empty: One button: Add.
  - Coach: knows Weight, food and strength together. It never sees the photos. Could say: “On pace for March. Keep eating like this.” Could do: Change the calorie target.
- **Add weight** (sheet). Last weight filled in. Nudge and save.
  - Leaves by itself: Closes itself.
  - When empty: First time: blank.
  - Coach: knows Nothing needed. Could say: Silent. Could do: Take “78 4” by voice.
- **Your watch** (sheet). Off: one sentence why, then Android asks. On: what it last sent of each thing. Late and never are two different things: the second opens the watch app’s sharing setting.
  - Leaves by itself: The question goes once it’s on.
  - When empty: Can’t be empty.
  - Coach: knows Nothing. Could say: Silent. Could do: Nothing.

### You: Where am I going, and how is the app set up?

**State, 22 Dec (sent as still pictures 17:45, no answer yet; the grey map still shows the old version):** shared folder `aven2/you-day-2026-12-22/`, and `docs/research/you-goals-review-2026-12-22.md` on branch `claude/project-thread-jvdcs3`.
- You has no bar of its own any more: one page that scrolls, in Food's arrangement. Settings is a gear.
- The weekly review and a goal are pages from there. The floating bar says "Your week is ready" when it is, "Weigh in" on other days.
- The weight chart, measurements and photos stay in Health, lifts in Train. You links to them.

- **You** (page). The long view: where you’re going, your week, and the few settings. Top right on every tab.
  - Leaves by itself: A reached goal gets its moment, then moves into that week.
  - When empty: No goals yet: that part is just New goal. Daily numbers, your week and settings are always here, goal or not.
  - Coach: knows What you said you wanted, and what you actually did. Could say: Whether you’re on pace, plainly. Could do: Set or change a goal from a sentence.
- **Goal or daily numbers** (sheet). A number and a date. Your daily protein and calories stand on their own: with a goal they’re worked out, without one you type them.
  - Leaves by itself: Closes itself.
  - When empty: Three examples to start from.
  - Coach: knows If it’s realistic for you. Could say: “March works if you keep eating like this.” Could do: Work out the daily numbers.
- **Your week in review** (page). Training, food, sleep and weight on one page. The only place they all meet. Home offers it on Sundays.
  - Leaves by itself: Home offers it Sunday and Monday, then it waits here.
  - When empty: A quiet week says so in one line, and skips what it doesn’t know.
  - Coach: knows The whole week, and the ones before. Could say: It writes this page. Could do: Change next week’s plan.
- **What it knows about you** (page). What you’ve told it, in plain sentences. Change or delete any of it.
  - Leaves by itself: Things with an end date go by themselves.
  - When empty: “Nothing yet. Tell it something.”
  - Coach: knows This is its memory. Could say: Where each thing came from. Could do: Forget anything you ask it to.
- **Settings and backup** (page). Few, on one page. Is my data safe, and how do I get it back.
  - Leaves by itself: Nothing.
  - When empty: Everything has a sensible start.
  - Coach: knows Nothing. Could say: Silent. Could do: Change a setting if you say so. Your data stays in your hands.

### First day: What do you want, and when can you train?
- **Hello** (full screen). What you want, and which days. One screen, a few taps, no typing.
  - Leaves by itself: Never comes back.
  - When empty: Skipping is fine: you can lift without answering.
  - Coach: knows Nothing yet. That’s the point. Could say: It could ask these itself. Open, with the rest of the Coach. Could do: Turn answers into goals.
- **Your first week** (full screen). Here’s a week. Change it or go.
  - Leaves by itself: Never comes back. The week lives in Train.
  - When empty: Works with no AI: a ready-made plan by goal and days.
  - Coach: knows Everything you just said. Could say: Why this plan, in a line. Could do: Change it while you talk.

### Outside the app: Can I do it without opening Aven?
- **Lock screen** (outside the app). Shows exactly what the workout shows. First the rest, then the set with Done, without unlocking.
  - Leaves by itself: Goes when the workout is finished.
  - When empty: Only shows during a workout.
  - Coach: knows Same as inside. Could say: Silent. The buzz is enough. Could do: Nothing.
- **On your wrist** (outside the app). Shows exactly what the phone shows: the rest, or the set with Done.
  - Leaves by itself: Goes when the workout is finished.
  - When empty: No workout: today’s session and Start.
  - Coach: knows Same as inside. Could say: Silent. Could do: Take a spoken set, later.
- **A message** (outside the app). Rare. It says one thing and can do it right there.
  - Leaves by itself: Goes by itself when it’s no longer true.
  - When empty: Most days there isn’t one.
  - Coach: knows When you’re asleep, training or busy. Could say: This is the Coach speaking first. Could do: The button does it.

## Everyday things, in taps

- Log your usual lunch: 1
- Start today’s workout: 1
- Tick a set: 1
- Eat something else: 2 (was 3)
- Swap a taken machine: 2 (was 3)
- Do Legs today instead: 2 (was 5)
- Leave early: 2
- Add your weight: 3 (was 4)
- Log Friday’s session: 4
- Scan a yoghurt: 4

## Days walked (18)

- **A normal training day**: You wake up. Home says how you slept. One tap logs breakfast. At noon it’s about lunch. One tap. At 15:20 it’s about Pull. Start goes straight in. Lift, tap Done. One tap per set. The same screen turns into your rest, by itself. One headline, then Home flies you to a new place. Training is gone from Home. Dinner is next. At night only sleep and tomorrow are left. *What it changed:* The set and the rest were two screens. Now it’s one that changes.
- **You want Legs, not Pull**: Home says Pull, but you feel like Legs. Tap its name. It says “Legs, Pull moves to Wednesday”. One tap and it’s done. *What it changed:* This took a trip through two pages. Now it’s two taps from Home.
- **The machine is taken**: Someone’s on the row. Tap its name. What you’d most likely swap to is on top, with your last weight. Second tap, and you’re lifting. *What it changed:* It took three taps through a menu. Now it’s two, with no extra button on your set.
- **Mid-workout, phone locked**: You tick a set and lock the phone. It counts down and buzzes. Tick the next set without unlocking. Open Aven and you’re on the right set. *What it changed:* The test app opens on Home here. It should open in the workout.
- **A shake in the middle of a workout**: You want to log a shake. Pull the workout down. It becomes the button at the bottom. In Food, tap Snack. The shake is on top. One tap. Tap the button and you’re back on your set. *What it changed:* Food’s button and the workout’s button piled up. Now there’s only ever one.
- **Only 25 minutes**: Pull takes 55 minutes and you have 25. Tap its name. Tap what’s in it today. Take out what you won’t reach. It says “just today”, so next time Pull is whole again. *What it changed:* This opened the routine itself, so a short day would have changed every Monday.
- **You ticked the wrong number**: You ticked 8 reps last set. It was 6. Tap the lift’s name. Tap “Done so far”. Fix it. Your next set waits. Right after ticking, Undo is even closer. *What it changed:* You could only fix a set after finishing. Now you can during.
- **You have to leave early**: Four of six lifts in, you have to go. Tap Finish. What you did is saved. Tapped it by mistake? “Not finished yet” takes you back. *What it changed:* Finish was hidden in a list, behind a hold. Now it’s on the workout.
- **A wrestling day**: Home is about 17:00 and eating before it. At 17:00 the button starts practice. Or don’t tap at all, the watch records it. No sets. A clock, rounds, End. Afterwards it’s one session, from the watch and you together. Home knows it was hard and offers a shorter Legs tomorrow. *What it changed:* Looking at a practice and logging one were two screens. Now it’s the same page.
- **You ate something else**: Not your usual lunch. Tap its name. Tap the wrap, type it, or point the camera. Skipped it? Say so here too. *What it changed:* There was a menu in between. Gone.
- **You forgot dinner yesterday**: In Food, go back a day. It shows what it knows, 92 g, and says dinner isn’t logged. Tap it. The same sheet as always. It lands on yesterday. *What it changed:* The map had no way back to yesterday’s food. Now the date is on top.
- **You trained but didn’t log it**: Friday’s Push is one row in Train. No red, no guilt. Tap “I did it”. Last time’s numbers are shown, not assumed. Same again is one tap. Can’t remember? Just log that you trained. *What it changed:* Three separate screens did parts of this. Now it’s one day and one session.
- **Practice moves to Wednesdays**: Thursday’s practice moves for the whole season. Tap Thursday. Tap “Move to…”. You see what each day already has. Tap Wednesday. Wednesday has Legs. Swap them or keep both, once or every week. *What it changed:* You could change one Wednesday, and nothing said what happened to Legs.
- **A run before Pull**: You feel like a run, and Pull stays for later. Tap Train, then today. Tap “Something extra first”. It says Pull stays. Pick the run. Pull stays where it was. *What it changed:* The only way was to replace Pull. Now an extra session is just extra.
- **A week with nothing logged**: No guilt and no zeros. One question, and today’s session. No food logged is unknown, never zero. The review says what the watch saw and skips the rest. *What it changed:* Nothing this round. It held.
- **The watch is late**: Home says the night hasn’t arrived, and moves on to breakfast. Health shows the last it knows, and how old it is. No score. Tap the watch to ask again, and what to do if nothing comes. *What it changed:* A score without last night’s sleep looks right and is wrong. No night, no number.
- **A friend’s first day**: What do you want, and which days. No account, no typing. A week that fits. Take it or change it. Home already has something to do. No watch? Health still works, with one row for later. *What it changed:* Three screens of questions became one.
- **No internet, no AI**: Home works. Its sentence has a ready-made version. The whole workout works. Barcodes work for Danish products. *What it changed:* Reading a plate can’t work offline, so the camera only looks for barcodes then.

## Honest score

Claude 8.5. Not the 9 he asked for.

GPT (`gpt-6.2-astra`, high), two ways:
- **Blind, old map against new, both orders, two rounds:** new 8.7, 8.7, 8.6, 8.6; old 8.0, 7.8, 7.9, 7.5. It picked the new one every time, for a tired lifter and for less clutter. A few small points from the last round were fixed after it, unscored. So was moving Swap off the set screen and behind the lift's name, which GPT had liked on the screen; it is still two taps for the likeliest swap.
- **Hunting only for the five worst faults:** 7.3 to 7.7 over eleven reads. It finds five more each time, and most were real, so nearly all were fixed (about 40). This number barely moves because the question asks for faults.

What holds it back from 9, in GPT's words and mine: whether a tired person finds the pill's name, and lands back on the right set, "cannot be settled on paper". The Coach isn't designed, and Health has never run on real watch data. GPT's answers in full: `docs/research/app-map-gpt-2026-12-22.md`.
