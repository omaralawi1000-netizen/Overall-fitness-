# GPT's reviews of the app map (22 Dec 2026)

`gpt-6.2-astra`, high effort, word for word. Reviewed: the map in `docs/APP-MAP.md`. Rounds 1 to 3 judged the first version (56 screens); from round 4 the second, fixed between rounds. Two names with a and b are two reads of the same version; 7 and 8 are the same version, because round 8's fixes failed to load. A few points were left on purpose: GPT wanted Swap on the set screen; it sits behind the lift's name instead.

## Round 1

1) 7.4/10 — The four tabs have clear jobs, and the workout can take over without stranding you, but several everyday tasks lead to a screen that does the wrong job.

2) Five worst problems, worst first:

1. You can find a lift without being able to add it. A friend building Pull without the Coach taps New routine → Add exercise → Row and lands on Row’s strength history. There’s no “Add to Pull.” During a workout, “Add exercise” instead opens a picker that swaps a lift. Smallest fix: keep one picker, but name the action for the task: “Add to Pull,” “Add to this workout,” or “Replace Row.” Browsing from Train should still open the history.

2. Planning wrestling and recording wrestling are treated as the same task. Tap next Tuesday’s practice in Your week and you get a finished-practice report. Tap “Add a sport day” and you can start a timer or save a practice, not schedule Tuesdays at 17:00. Give a planned day a small sheet for routine or sport, time, and repeat. Link to the practice report only once there’s a real session.

3. Food has a shortcut for logging breakfast but no clear way to correct one ingredient. After Undo expires, try removing skyr while keeping the oats. The meal sheet offers whole-meal answers like “I skipped it,” and the amount sheet ends in “Log.” Give the existing meal sheet a logged version: one row per food, Add item, and Save change or Remove for the selected item. Keep the one-tap usual breakfast on Home.

4. A late watch reading has no useful destination. When sleep stops arriving, Health can tell you it’s old, but Settings → Watch: On leads back to “Turn it on.” Make that same destination useful after connection: show the source, last successful sync, and a way to reconnect. Link there from the late-reading message.

5. Home promises a past it deletes. At 16:00 you swipe back to check lunch, but lunch disappears both when logged and when its time passes. Expire the prompt, not the way back: on a backward swipe, show “Lunch — logged” or “Lunch — not logged,” linked to that meal in Food. Neither needs to compete with what’s next.

3) Keep progress spread, with one weekly review. The natural place to ask “Are my rows improving?” is beside the lift; the weekly page already serves the different question, “How am I doing overall?”

4) Biggest weakness: the map is clearer about where information lives than what a tap will change. Reuse the screens, but make it unmistakable whether you’re planning something, recording it, or correcting an existing record.

## Round 2

1) SCORE: 7.4/10 — The four tabs give things sensible homes, and the workout can get out of the way without getting lost. Several everyday tasks, though, lead to the right subject but the wrong action.

2) Five worst problems, worst first:

1. You can build a list of lifts, but not a routine. A friend without an AI key adds Row to Pull and wants 3 × 6–8 at 64 kg. Tapping Row opens lifetime progress; nowhere on the routine can they set that prescription. Fix: edit sets, rep range and starting weight directly on the routine row. Make “View progress” the secondary action. No separate routine editor needed.

2. A planned session loses its type and date when it’s time to record it. At 17:00 on wrestling day, Home offers a snack; starting practice means looking under Train → Earlier → Log something else. Conversely, “I did it, log it” for Friday’s missed Push opens the practice/run logger. Fix: give the dated session in Train the right action: “Start practice” opens the timer; “Log Friday’s Push” opens Friday’s routine as a fill-in set list. Surface the former on Home when practice is due.

3. Saving a recipe and eating it are crossed. At dinner, Add food → Yours → Bolognese opens the recipe editor, not “How many portions?” In reverse, “Add an ingredient” opens a picker whose usual-food tap logs something eaten. Fix: keep one picker, but make the calling task determine the action: “Add to recipe” returns to the draft; choosing a saved recipe from dinner opens Amount in portions and logs to dinner.

4. Skipping rest can invent a set. On the phone, Skip ends the countdown. On the lock screen, Skip and Done both trigger the set-logging action. That false set then counts toward strength progress. Fix: route “Skip rest” to the same action everywhere; only “Done set” records reps.

5. Health hides the way to get data along with the missing data. A watchless friend can type sleep times on Sleep, but can’t reach Sleep from empty Health. When a connected watch is late, the walkthrough says to tap the watch, but Health has no connection row. Fix: hide empty readings, not actions. Keep “Log sleep” available and show “Watch · last synced…” linking to the existing connection sheet.

3) Keep progress spread. “Are my rows improving?” belongs beside the lift; “How did my whole week go?” is a different question, already answered by the weekly review.

4) Biggest weakness: the predicted day has a clearer route than the actual day. Accept the suggested lunch or start Pull on time and it takes one tap. Eat a different saved meal or record Pull a day late and the app forgets what you came to do. Fix those handoffs before adding destinations.

## Round 3

1) SCORE: 7.4/10 — Starting a planned workout or logging a usual lunch takes one tap; the structure is much weaker when the day doesn’t go to plan.

2) Five worst problems, worst first:

1. Food loses the distinction between “didn’t eat” and “didn’t log.” You ate lunch but forgot to log it. The notification says “You haven’t eaten since 8.” Once Home moves on, Food → Lunch → Add doesn’t offer the “I ate, not sure how much” answer that Home had. Fix: open the existing meal sheet from an unlogged meal in Food, with Add food as its first action. Until answered, say “Lunch isn’t logged” and label remaining amounts “based on what you logged.”

2. A missed prompt expires along with the route to log the workout. You did Friday’s Push and remember it the following Friday. The missed row has disappeared, All sessions only lists saved sessions, and “Just start lifting” starts one now. Fix: add “Log a past session” to All sessions. Pick a date and routine, then reuse the existing backfill page. Let the reminder expire, not the ability to record the session.

3. The weekly planner can’t schedule the week onboarding just created. A friend accepts Full body and Thursday football, then wants a second football practice on Saturday. Plan a day offers Pull, Push, Legs, Wrestling and Rest. Fix: populate that sheet from the person’s routines and sports, plus “Other activity” and Rest. Keep it a planner, not a logger.

4. Watchless Health treats weight as an entry form rather than a history. After a month of weigh-ins, tapping Weight still opens Add weight instead of the trend. Phone steps are also absent even though Movement says the phone can count them. Fix: route Weight to the body page, keep Add weight there, and show Steps whenever the phone supplies them. Hide unavailable readings, not usable destinations.

5. Ending a workout is filed under exercises. You have to leave after four of six lifts. The set screen offers Done, which records another set; the actual finish control is inside All exercises. Fix: put “Finish workout” directly on the set and rest screens as a secondary action leading to the existing summary. Keep the pill for the next set.

3) Progress: keep it spread, with one weekly review. Between sets I want my row history, not a progress dashboard; on Sunday I want to see how lifting, wrestling, eating and sleep fit together.

4) Biggest weakness: Home is designed around the right principle for a reminder, but not for a record. “What’s next?” should change by the hour. “Where do I go to enter, check or correct what happened?” should have the same answer a week later.

## Round 4

1) SCORE: 7.3/10 — Starting Pull, logging sets and getting back to dinner is clear. Logging something the app didn’t predict, or correcting it later, is much less reliable.

2) Five worst problems, worst first:

1. An unplanned session opens as the wrong activity. A friend without a watch tries to log Sunday’s wrestling practice through Train → All sessions → “Add one you didn’t log.” That opens Push with bench and shoulder-press sets already filled in. The wrestling form exists, but not on this path. Fix: when entering from History, start the same Session page with “What did you do?” and a date. Preselect Push only when entering from a planned Push day.

2. An unknown barcode sends you in a circle. Offline, scan an unfamiliar yoghurt: Camera sends you to New food, but “Per 100 g → Read the pack” sends you back to the barcode camera. You’re holding the nutrition label and have nowhere to type its numbers. Fix: put editable calories, protein, carbs and fat on New food. Save the barcode with them and continue to Amount for the meal you were logging.

3. Weight has a chart but no usable record of entries. Log 87.4 instead of 78.4 and, after Undo expires, Body offers a trend and another Add, not a way to correct that reading. During a workout, even Add disappears because the workout owns the pill on both Health and Body. Fix: give Body a dated list of editable weigh-ins with its own Add row. Keep the pill as a shortcut, not the only entrance.

4. Choosing today’s lift silently changes another day. On Monday, “Do something else instead → Legs” sounds like a change to Monday. The walkthrough says it also moves Pull to Wednesday. Undo reverses the swap; it doesn’t let you keep Wednesday as planned. Fix: make “Legs today only” and “Swap with Wednesday’s Legs” explicit choices in the day sheet.

5. You treats having a goal as a prerequisite for unrelated tasks. Skip goals and its stated empty state is just “New goal,” although it’s also the home of backup, settings and the weekly review. Even Food’s “Your daily numbers” opens a dated body-weight goal rather than independent nutrition targets. Fix: keep Daily targets, Weekly review and Settings on You permanently. Only the goals list should become empty.

3) Keep progress spread. “Is my bench improving?” belongs beside my lifts in Train; the weekly review is enough for the different question, “How did training, eating and recovery fit together?”

4) Biggest weakness: the structure is better at telling me what to do next than letting me tell it what actually happened. Let a prompt disappear when its moment passes; keep the underlying record easy to find, add to and correct.

## Round 5

1) 7.6/10 — The four tabs give each record a clear home, and a workout can stay active without trapping you in it. The gaps show up when you deviate from the plan or need to correct it.

2) Five worst problems, worst first:

1. “Today’s Pull” opens the wrong editor. On Monday you tap “What’s in it” to drop a curl because you have 35 minutes. You land in the reusable Pull routine, where “Take it out” doesn’t say whether the curl disappears today or every Monday. Open the same list scoped to today’s session. Keep “Edit routine for future sessions” explicit and separate.

2. There’s no live set log to correct. During set three you remember that set one was six reps, not eight. Rest’s Undo is too late, “All 6 exercises” shows counts, and the number pad edits the current set. You can fix the record after Finish, but not when you notice the mistake. Let each lift in the workout list expand to its completed sets; tapping one edits it without advancing the workout.

3. Train can record an extra practice but can’t start it. Finish Pull, then get invited to wrestle that evening. Start has disappeared; today offers “Add something else you did,” which backfills a session rather than opening the practice clock. Add “Start another session” to the completed-day sheet, using the existing routine/activity picker without changing the schedule.

4. Saved food management is buried inside logging. To change how many portions your bolognese makes on meal-prep Sunday, the mapped route is to find it as if you’re eating it, open “How much,” then change the recipe. Give Food a searchable “My foods and recipes” list that opens the existing editor directly. Keep one-tap logging for mealtimes.

5. Detail links lose the context that made you tap. In an earlier weekly review, “Protein” opens the last seven days and “Sleep” opens last night. In wrestling history, tapping “Average 148” opens resting heart rate. These are different answers, not deeper ones. Open weekly details on the selected week; expand practice heart-rate data inside that session, or leave the average unlinked if there’s nothing more.

3) Keep progress spread, with one weekly review. “Is my row improving?” belongs beside the row and its training history; the weekly page earns its place by relating that change to food, sleep and weight.

4) Biggest weakness: the app is clearer about what happens next than about what a tap will change. “This set,” “today’s session,” “the recurring routine” and “the week I selected” need to remain distinct all the way through an edit or drill-down.

## Round 6

1) SCORE: 7.4/10 — The planned day is easy to follow, and pulling a live workout down to the pill is an excellent handoff. Changing the plan is much less clear than following it.

2) Five worst problems, worst first:

1. There’s no way to change your normal week after setup. If wrestling moves from Thursday to Wednesday for the season, the day sheet changes “only this Thursday,” and editing a routine changes its exercises, not its place in the week. Add “Edit usual week” to Train’s week strip. Reuse the first-week editor; keep the day sheet for exceptions.

2. An extra workout is easiest to start only after you’ve finished one. Want to go for a run this morning and still do Pull this afternoon? Train offers Start Pull, the day sheet offers replacements, and history offers retrospective logging. The right picker already exists under “Start another session” on a completed day. Expose it as “Start an extra session” on any day, with an empty lifting workout among its choices. Leave the planned workout and its pill alone until the extra session starts.

3. Food hides a useful fact to avoid claiming one it doesn’t know. Yesterday’s breakfast and lunch contain 92 g of logged protein. Missing dinner means the final total is unknown, not that those 92 g disappeared. Show “92 g logged · dinner unknown” on that day. Keep incomplete days out of full-day averages; don’t make someone reconstruct a subtotal from meal rows.

4. Weekly review links lose the week they’re reviewing. Open an October review and tap Protein: the destination is “Last 7 days.” Tap Trained: it’s all sessions, newest first. Sleep correctly opens on the selected week. Pass that same week to each destination and label the date range there. No new progress screens needed.

5. Health can’t explain a partly working connection. If steps arrive but resting heart rate never does, the missing row disappears. The watch can say “Last sent today” without telling you whether it has ever supplied heart rate. Keep a “Watch and data sources” entry on Health even when connected. Use the existing watch sheet to show the source and last reading for each measurement.

3) Keep progress spread. “Is my row improving?” belongs one tap from the row I’m training; the weekly review serves the different question, “How did training, eating and recovery fit together?”

4) Biggest weakness: The app gives the expected next action a consistent home, but not the ordinary alternative. Starting Pull deserves the pill. Starting something else without rewriting the day deserves a predictable place in Train, whether or not Pull is finished.

## Round 7a

1) 7.3/10 — The four tabs have clear jobs, and pulling a workout down to log food without losing your set is excellent. The routes for doing something other than the suggested next action are less complete.

2) Five worst problems, worst first:

1. Logging an ordinary food has no clear lookup path. A friend with no AI key eats an unpackaged apple. Add food accepts text, but there’s no shown step from typing “apple” to choosing a matching food and entering its weight. Creating a new food shouldn’t be necessary. Smallest fix: show matching foods as you type in the existing sheet; tapping one opens How much.

2. Making a routine and scheduling it don’t join up. Create “Upper B” in Train, then try to put it on every Friday. The day sheet offers Pull, Push, Legs and Other, not the routine you just made. Smallest fix: populate the day’s choices from your saved routines, with “Only this Friday / Every Friday” above the choices that commit the change.

3. Watch setup stops one step short of diagnosing a failure. Android grants access, but Sleep still says “never.” “Ask again” and “open your watch’s own app” don’t tell you whether that app actually shares sleep. Smallest fix: in Your watch, name the data source, distinguish “access off” from “no sleep supplied,” and link to the relevant sharing settings.

4. A fully logged food day can disappear from the averages. Someone who eats lunch and dinner but leaves Breakfast blank looks identical to someone who forgot breakfast. “I skipped it” exists, but it’s buried inside Add food, and Last 7 days doesn’t identify which day needs attention. Smallest fix: show “Day fully logged” on the dated Food screen so unused meal slots needn’t be individually dismissed.

5. Run opens the wrong activity. Choose Run before Pull and the timer says Wrestling, with “Next round.” Backfill a run and the session form likewise asks for rounds rather than distance. Smallest fix: pass the selected sport into the existing timer and session page; show duration and optional distance for runs, rounds for wrestling.

3) Keep progress spread, with one weekly review. “Is my bench going up?” belongs beside Bench in Train; the weekly page earns its place by answering a different question: “How did training, food and recovery fit together?”

4) Biggest weakness: the app is better at telling me what to do next than letting me keep an accurate record when my day differs from its plan. The next-action pill is worth keeping; the paths underneath it need to work just as well without a suggestion or the Coach.

## Round 7b

1) 7.4/10 — The four tabs give things sensible homes, and the workout can take over without trapping you. The gaps show up when your actual day differs from the suggested one.

2) Five worst problems, worst first:

1. Backfilling a workout can manufacture progress. On Friday you did Push but don’t remember your reps. “I did it” fills in last time’s sets; “Log it” can turn those guesses into Friday’s lift history, despite the promise that unknown sets stay unknown. Save attendance on its own. Show previous numbers as hints, with an explicit “Same as last time” action to copy them.

2. Ordinary food lookup has no clear result to inspect. With no AI key and no packet to scan, you type “rice.” The map offers text entry, usuals and a portion sheet, but no choice between dry rice, cooked rice and your saved recipe. Make typing show matching foods in the existing Add food sheet; selecting one opens its amount and nutrition before logging.

3. The calendar can start a second session but can’t plan one. Suppose wrestling moves onto Wednesday and you still intend to lift that morning. Wednesday offers wrestling under “Do something else instead”; “Start something extra” is a live-workout command, not a scheduling tool. Let a day hold two planned entries. “Plan another” can reuse the activity picker and the existing once/every-week choice.

4. A connected watch that has never delivered sleep is a dead end. “Ask again now” and opening the watch app won’t help if its companion app isn’t sharing sleep with Android. In “Your watch,” show the source beside each data type and distinguish “not shared” from “shared, last sent yesterday.” For the former, link to the relevant sharing settings.

5. Food confuses an unused meal slot with an unfinished diary. Someone who logs all three meals but never snacks can lose complete days from the weekly average unless they mark the unused slot skipped. Put “Done logging” on the day, not inside each meal. Keep partial-day totals visible and label exactly which days the average includes.

3) Keep progress spread, with one weekly review. When deciding what to row next, you want row history in Train; the weekly page earns its place by showing what happened to strength, food, sleep and weight together.

4) Biggest weakness: the app is clearer about what it expects than what it knows. A planned lift can become a recorded result, while a genuinely complete food day can disappear from an average. That undermines the Coach even if its advice is beautifully delivered.

## Round 8a

1) 7.4/10 — Home gives you a next action without becoming a dashboard, and the workout can take over without trapping you. The structure is less reliable when you depart from the suggested week or meal.

2) Five worst problems, worst first:

1. You build “Upper B” for Wednesdays, but can’t put it on Wednesday. The routine has Start but no scheduling action; the day sheet offers Pull, Push, Legs and sports, not the routines you’ve actually made. Smallest fix: populate the day sheet from your routines and put a “Scheduled on” link in the routine itself. Keep the existing once/every-week choice.

2. A friend without an AI key wants to log 180 g of cooked rice. Add food has a text field, but the mapped choices are usual meals and recipes; there’s no clear plain-food search result leading to How much. “My foods and recipes” takes them into editing, not logging. Smallest fix: have the existing field return individual foods, including saved ones. Tapping “Rice, cooked” should lead to grams, with no barcode or meal interpretation required.

3. You choose Run before Pull and land on a wrestling clock. This isn’t just a stray title: the live screen counts rounds, its End action is for wrestling, and the saved Run state also describes wrestling. Smallest fix: carry the selected activity through the existing timer and session page. A run needs elapsed time and End; rounds belong to practice. No separate running section needed.

4. You record practice yourself; the watch sends a slightly different time later. The map promises one session, but if you get two entries—or the watch recording is attached to the wrong practice—history offers editing and deletion, not a way to fix the match. “Your watch” tells you when practices arrived, not which one was used. Smallest fix: on the affected session, show “Recorded by” and let you attach or detach the watch recording there.

5. You lock the phone just after logging a set. The phone’s rest state offers Skip or Undo; the lock screen offers both Skip rest and Set done; the wrist shows Rest and Done together. It’s unclear which set Done will count. Smallest fix: mirror the phone’s state everywhere. During rest, offer Skip rest; once lifting, identify the exercise and set number beside Done.

3) Keep progress spread, with one weekly review. “Is my row improving?” belongs beside the lift and its history; the weekly page earns its place by answering the different question of how training, food and recovery went together.

4) Biggest weakness: the suggested path is clearer than the path you choose yourself. Starting the suggested Pull session is effortless. Getting a routine you made onto the calendar, or getting the run you chose back as a run in history, should be just as dependable.

## Round 8b

1) 7.6/10 — The four tabs give people clear places to look, and pulling a live workout down to the pill is an excellent handoff. The weaker paths are the ones where today doesn’t match the plan.

2) Five worst problems, worst first:

1. Remembering a workout is not the same as remembering every rep. On Friday’s missed Push, “I did it” opens a session filled with last time’s sets. If I remember going but not what I benched, “Log it” turns those guesses into strength history. Let me log the session with unknown sets; offer “Same sets as last time” as an explicit shortcut.

2. I can build a routine I can’t schedule. I save “Upper B,” tap next Thursday in Train, and get a list of named alternatives that doesn’t include it. “Other” commits a change rather than opening my routines. Populate the day sheet from my saved routines and use that same list for extra workouts.

3. Choosing Run turns it into wrestling. On “Start something extra,” I pick Run before Pull. The timer says “Wrestling,” counts rounds, and the Run session detail still says “80 min of wrestling.” Keep the shared timer and session page, but carry the chosen activity through Start, End, and history. A run needs elapsed time, not a round counter.

4. Maintaining a recipe ends in the wrong task. From “My foods and recipes,” I change Bolognese from four portions to six for next week. “Save, pick amount” sends me toward logging it even though I never chose a meal. From the library, Save should return to the library. Only ask how much I ate when I came from a meal.

5. Watch troubleshooting stops one step too early. I grant Aven access, steps arrive, but sleep says “never” because my watch app isn’t sharing sleep. “Ask again now” can’t fix that, and opening the watch app doesn’t tell me what to change. In “Your watch,” show the source for each reading, or “No source sharing sleep,” with a link to the relevant sharing settings.

3) Keep progress spread, with one weekly review. “Is my bench improving?” belongs beside my bench history in Train; the weekly page earns its place by answering a different question: “How did training, eating, and recovery fit together?”

4) Biggest weakness: the app sometimes knows which screen comes next but forgets why I went there. Editing a recipe is not eating it; confirming I trained is not confirming my reps. Preserve those distinctions before adding any more screens.

## Round 9a

1) 7.3/10 — The four tabs give people a clear place to look, and pulling a workout down to log a shake is excellent; changing a plan or correcting the record is less reliable.

2) Five worst problems, worst first:

1. Moving practice can change the wrong session. Thursday wrestling moves permanently to Wednesday. The suggested path starts on Wednesday, where “Every Wednesday → Wrestling” edits the Legs slot. It never says what happens to Legs or removes Thursday’s practice. Start from Thursday’s practice instead: “Move to…” → Wednesday. Show the resulting week, including whether Legs stays or swaps, and keep the existing once/every-week choice.

2. Backfilling a session can turn “I went” into invented training data. Pick Wrestling for last Friday and the form shows 80 minutes, six rounds and “Hard,” with “Log it” underneath. The lifter who remembers only attending gets “Just that I trained”; the wrestler doesn’t. Open every backfill with only the date and activity filled. Let attendance alone be a valid record.

3. An answered meal isn’t necessarily a measured meal. Log breakfast and lunch, then choose “Ate, not sure what” for dinner. All three meals are now answered, which qualifies the day for the weekly average even though dinner’s calories are unknown. Let that answer retire the Home prompt, but leave the day out of the intake average. “Skipped dinner” can count; “unknown dinner” cannot.

4. Routine editing tools live inside the running workout. If I want to pair two exercises every Pull day, “Move, pair or remove” is available after Start, where I’m editing this session. The routine page only lets me edit individual lifts. Reuse the workout’s list editor on the routine page so I can save the order and pairs once.

5. Watch setup diagnoses a delay but not a missing source. A friend can see last night’s sleep in the watch app, grant Aven permission, and still see “Never.” Asking again won’t help if the watch app isn’t supplying sleep to Android. On “Your watch,” identify the supplying app for each metric and distinguish “not supplied” from “late,” with a route to the source setting or manual sleep entry.

3) Keep progress spread. “Is my bench improving?” belongs beside bench history in Train; the weekly review earns its place by answering the different question, “How did training, food and recovery fit together?”

4) Biggest weakness: The app is clearer about what to do next than about what a tap changes. Before committing, I should know whether I’m changing one workout or every Wednesday, and whether I’m dismissing a prompt or adding a number to my history.

## Round 9b

1) Score: 7.5/10 — The four tabs give each record a clear home, and pulling a workout down without ending it is a strong choice. Changing the plan is less reliable than following it.

2) Five worst problems, worst first:

1. Moving practice can change the wrong session. The walkthrough says to move Tuesday wrestling by choosing “Every Wednesday” → “Wrestling.” That edits Wednesday’s Legs slot; it never identifies Tuesday’s practice as the one being moved. Put “Move to…” on the original practice, with a destination and “this time / every week.” If Legs is already there, offer to keep both or swap them.

2. An unknown dinner can count as zero in practice. Log breakfast and lunch, then choose “Ate, not sure what” for dinner. All three meals are now “answered,” so the weekly rule counts the day despite the missing calories and protein. Let that answer dismiss the dinner prompt without including the day in nutrient averages.

3. A watch can be connected to the phone but invisible to Aven. A friend grants Android access and sees steps, but those came from the phone; no watch sleep arrives. “Ask again now” doesn’t tell them whether their watch app is sharing sleep in the first place. In “Your watch,” name the source for each metric and link to the watch app’s sharing setup when no source is supplying it.

4. You can start an improvised lift but can’t log one afterwards. “Start something extra” offers “Empty workout.” In History → “Add one you didn’t log,” the choices are named routines or “Other,” which opens a timed sport. Add “Unplanned lifting” to that picker and open a blank past session with “Add exercise.”

5. Exercise order is editable in the wrong place. If I want pull-ups before rows every Monday, “Move, pair or remove” exists in the running workout, not in the Pull routine. Reuse that control in the routine editor, where the existing “every time” title already explains what will change.

3) Keep progress spread. When deciding what to bench next, I want bench history beside the lift; the weekly review already serves the different need of seeing training, food and recovery together.

4) Biggest weakness: The next tap is clearer than its consequences. “Every Wednesday” sounds precise even when it changes the wrong session; “I ate” settles a reminder without settling the calorie total. Keep the fast taps, but distinguish what the user has answered from what the app can actually change or count.

## Round 10

1) 7.7/10 — Starting a planned workout or logging a usual meal is unusually direct; the structure is less reliable when two sessions, two foods or two versions of a plan could fit the same tap.

2) Five worst problems, worst first:

1. A day can contain two planned sessions, but it still behaves like it contains one. Move wrestling onto Legs day and choose “Keep both.” After Legs, the completed-day sheet offers “Start something extra,” even though wrestling isn’t extra. Smallest fix: list both sessions on the existing day sheet, each with its own time and status. The pill starts the next unfinished one.

2. Food search drops a distinction that matters to the diary. “Rice, cooked” and “Rice, dry” show 130 versus 354 kcal per 100 g, then both open the same Rice amount state. At the point of logging 100 g, you can’t verify which value you’re saving. Carry the selected food through to the amount sheet and meal entry; show “Rice, cooked · 100 g · 130 kcal.”

3. “Every Monday” sends you to the wrong place. If Pull is scheduled Monday and Friday, “Change it for every Monday” opens “Pull, every time.” Removing Monday’s curls can change Friday too. Smallest fix: label the existing link “Edit Pull for all days.” Keep Monday-only recurring changes on the day sheet, where the schedule lives.

4. You can correct a weight more easily than a set count. Backfill Friday’s Push after doing four bench sets instead of the planned three. The past-session editor lets you change the three rows or add another exercise, but not add a fourth set to bench. Put “Add set” and “Remove set” in that editor, then save exactly the sets entered.

5. Watch reconciliation only works in one direction. If a late watch import appears beside the wrestling practice you entered, “Recorded by” can split a combined session, but neither separate record offers a way to join them. Add “Match to another session” beside the source in session details. That’s where someone investigating a double-counted practice will look, not in watch settings.

3) Keep progress spread. “Is my bench improving?” belongs beside bench history in Train; the weekly review earns its place by answering the different question, “How did training, food, sleep and weight fit together?”

4) Biggest weakness: the app is clearer about what to do next than about what that action will change. Keep the one-tap actions, but name their exact subject and scope before the tap: Wednesday’s wrestling practice, cooked rice, or Pull on all days.

## Round 11

1) 7.7/10 — Starting Pull, swapping a lift and logging lunch are clear; the structure is less reliable when the user’s day differs from the example day.

2) Five worst problems, worst first:

1. Finishing a session can make the day look finished. Run before Pull and the app promises Pull stays planned. Yet the completed-day sheet offers “Start something extra,” and Train says Start goes away after you train. Pull isn’t extra. Mark sessions done individually: today should now show “Run · Done” and “Pull · Start,” with the pill pointing to Pull.

2. New routines don’t follow you out of the routine library. Create “Upper B,” then try to add it as Wednesday’s second session or backfill it on Sunday. Both choices list Pull, Push and Legs, not Upper B. “Other lifting” makes you reconstruct it. Populate those choices from the user’s saved routines, with an empty workout still available.

3. Reviewing food forces you into editing it. At dinner, “2,033 kcal left” answers what you can still eat. It doesn’t tell you how many calories lunch accounted for. The meal sheet lists foods and amounts; you have to open portion editors and add the numbers yourself. Put calories eaten versus target on Food, and show the meal total and each food’s contribution on the existing meal sheet.

4. A late watch makes an unrelated reading look stale. Health shows yesterday’s 8,240 steps while Your Watch says the phone sent steps today at 12:20. A user checking synchronization gets two different answers. Use the latest reading and timestamp for each metric independently; missing sleep should withhold the rested score, not roll steps back a day.

5. Water can disappear as a capability, not just a prompt. Someone who ignored water logging wants to start using it during wrestling practice. Once the Water row vanishes, Food has no stated route to the first glass that would bring it back. Keep Water available under Add in Food; let only its shortcut disappear.

3) Keep progress spread, with one weekly review. A lifter deciding Monday’s row weight needs the trend beside the lift; the weekly page serves the different job of comparing training, food, sleep and weight.

4) Biggest weakness: the app is better at “do what I suggest now” than “let me choose what I need.” The pill can be temporary and opinionated. The underlying actions need stable homes even when they aren’t the next thing.

## Blind comparison, X = old, Y = new (last of two rounds)

X: 7.9/10. Y: 8.6/10. I’d build Y.

Y is easier when tired. Both start Pull and log a set in one tap. The difference comes when the machine is taken: in Y it’s Swap → Cable row; in X you first have to guess that Swap lives under “This exercise.”

Y also has less clutter where it matters most: during a set and when logging a different lunch. X has one useful advantage: “Just start lifting” is right there on Train.

For X to reach 9:
1. Make the name “Pull” open today’s choices, not just the Pull routine. If I choose Legs, tell me where Pull goes and whether next Monday changes.
2. Put Swap directly on the set screen. Keep Finish in the header instead of repeating it in the set and exercise list.
3. When logging Friday’s workout, show last Friday’s numbers as a reference, not as completed sets. Let “I trained” stand without rep counts.

For Y to reach 9:
1. Give Train a direct “Start something else” entry that says “Pull stays planned.” Don’t bury an unplanned practice under Today → Something extra first.
2. Offer “Add weight” when a weigh-in is due, not every day by default. Likewise, don’t offer to “fix” missing blood oxygen if nothing uses it.
3. Make the collapsed workout button say “Resume Pull,” distinct from Done or Skip. Test it on a phone: ask someone between sets to log a shake and return, without hints. Whether they discover the controls and trust they’re on the right set cannot be settled on paper.

## Blind comparison, X = new, Y = old (last of two rounds)

X: 8.6/10. Y: 7.5/10.

X is easier for a tired lifter and has less clutter. When the row machine is taken, X goes straight from Swap to a replacement: two taps. Y makes you open “This exercise” first, yet gives Finish three places: the header, the set and the exercise list. Both get the ordinary set right; X wins when the plan changes.

X needs three things to reach 9:
1. Borrow Y’s “Today” label, not its extra buttons. Use it under Train’s week to show “Run done · Pull still planned.” Put the full routine list behind “Routines” so today’s session doesn’t compete with its template.
2. Let “I don’t use a watch” retire the connection prompt. Lead Health with manual sleep, phone steps and weight; keep watch setup in You.
3. Test the split pill on a phone after a hard set. Can someone choose Legs without accidentally starting Pull, then log a shake and resume the right set? Discoverability can’t be settled on paper. If people miss the name tap, label it “Change session.”

Y needs three things to reach 9:
1. Remove detours: expose Swap on the set, keep Finish in the header, and send a meal-name tap straight to alternatives rather than offering the usual again.
2. Make Pull’s name open choices for today: replace it, shorten it just once, or run first. Say where Pull ends up before the tap.
3. Show last week’s weights as references, not prefilled history. Let someone save only the sets they remember, explicitly confirm “Same as last time,” or simply record that they trained.

The first blind round, before the last fixes: new 8.7 and 8.7, old 8.0 and 7.8.
