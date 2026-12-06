# Aven 2: the whole road ahead (master plan, 6 Dec 2026)

**Status: Stage 0 (the proving sprint) APPROVED by Omar, 6 Dec 2026 21:37, his tap on "Yes, start Stage 0".
Nothing is built yet. Everything after Stage 0 is still proposed and depends on Stage 0's results; each look and
each reduced promise remains his to accept.**

Omar, 6 Dec: "There's so much that we need to do. We need to plan this properly... We need to brainstorm and plan this
properly", "this can be implemented in a much better way now because... this is a native", "How often should the coach
notify you? I don't know. That's dynamic. The coach knows that", "please don't go under 9", and "Can't you make the
plans
for the future? And also tell me if I should make a session for something, because it seems like it's better at making
things in independent local sessions."

This is that plan: one road for the backend, the remake of every screen, the Coach, friends and release, and the order.
It replaces the plan part of `docs/FEATURES-PLAN.md`, which stays as the checked list of old app against new app.
Checked against the code (new app on `claude/project-thread-uqsbg8` at `4f7b331`, old Aven read-only at `4439876`) and
against Android's and Samsung's current documentation (sources at the end).

---

## 0. In short (for Omar)

- **Native changes the design, not only the speed.** The old app faked phone powers through Chrome. The new one can
  have a real workout service: the rest timer sits on your lock screen (and in Samsung's Now Bar if Samsung allows it
  for our app), counts down by itself, and you tick sets with "Done" without opening the app. That is Stage 1 and it
  does not depend on the look.
- **Your watch answer is in.** First, with no watch app: the rest-over buzz and Done on your wrist from the phone's
  notification (your fallback, inside Stage 1). Then a small Aven watch app: the rest timer, Done, and changing weight
  and reps on the wrist, with the phone updating. Both are possible. Samsung Health keeps tracking your heart rate as
  today.
- **One rule holds the app together.** Every way of changing your data (a tap, the Coach, a lock-screen button, the
  watch, your voice) goes through the same named actions with Undo, and a running workout has one ordered list of what
  happened. So the lock screen, the wrist and the app can never disagree about your sets.
- **The Coach decides when to speak, from how you react.** No "once a day", no fixed quiet hours in the code. It
  learns which pings you act on and which you swipe away, predicts your sleep from your own data, and you can tell it
  in plain words what to stop or keep. Whatever it holds back is still the brief when you open the app.
- **The remake is one builder, one pass, after your yes on the home.** Home alone on your phone, then a small kit of
  shared pieces (one glass, one bar, one button set, motion built in), then every screen rebuilt from that kit. You
  look three times. A check in the code stops any screen from inventing its own style.
- **Yes, make sessions on your PC: three, not five threads.** The native core (in three sittings), the remake, and
  the watch app. The Coach's brain and the pure maths stay as cloud threads, because they have clean edges and need no
  phone. Section 8 says why.
- **It starts with a proving sprint, not a build.** The outside reviewer was right that the riskiest native parts
  must be proven on a real build before anything rests on them: a lock-screen Done that survives the app being
  killed, a rest that ends on time on a sleeping phone, moving to a private signing key and a final app id without
  losing data, and a backup that really restores.
- **No server and no paid account until friends.** Then two small choices that are yours: a one-time 25 dollar Google
  Play account, and a tiny relay so friends get a Coach without making their own AI key.
- **Score: 8.5 from me, 8.9 from the outside reviewer (GPT, nine rounds, started at 5.6). Not the 9 you asked
  for.** Its verdict: ready to approve the proving sprint. What keeps it under 9 on paper is small and listed in
  section 12. What no paper can give is the promise itself, a rest signal on time on your locked phone and a buzz
  on your wrist: those are earned in Stage 0 on your phone, by tests named in section 12.

Words used below, defined once:
- **Native**: code that talks to Android directly (written in Kotlin), instead of going through a browser.
- **Service**: a part of the app Android keeps running while the screen is off, with a visible notification.
- **Live Update**: Android 16's lock-screen and status-bar notification for something in progress (a ride, a timer).
  Android decides whether an app's notification gets that treatment, and Samsung decides separately whether it also
  appears in the Now Bar.
- **Health Connect**: Android's shared health store. Samsung Health copies the watch's data into it; Aven reads it
  there.
- **Engine**: Aven's own core (already built and tested): it saves every change as an action that can be undone.
- **Command**: one named change to your data, like "log this set" or "add this food".
- **Journal**: the ordered list of everything that happened in a running workout, kept safe on disk.
- **Background work**: things the app does while closed. Android picks the moment; repeating work can be asked for
  no more often than every 15 minutes, and nothing is promised.
- **Emulator**: a pretend phone running on a computer. Lets us test without your phone.
- **Signing key**: the secret that proves an update comes from us. Android refuses an update signed by anyone else.

---

## 1. Where we stand (checked 6 Dec)

- **Built and tested:** the engine (records, Undo, backup and automatic backup), food logic and the Danish food
  database, workout logic, the Coach's brain (Haiku for everyday, Opus for big questions, 13 actions), first screens
  for home, food, workout, Coach.
- **Missing:** notifications of any kind, anything that runs while the app is closed, Health Connect and watch data,
  settings, onboarding, voice, Danish, most of the Coach's old actions (old app: 56), progress and history screens.
- **Rejected by Omar on 6 Dec:** the assembled app's surface ("nothing is absolutely polished... make the app again").
  Everything under the surface carries over.
- **Waiting on Omar:** his verdict on home concepts 11 and 12 (`docs/DESIGN.md` draft, PR #159), two answers on the
  Coach look (PR #162). His watch answer of 6 Dec is built into section 3.3.

The full feature-by-feature list (old app, new app, how each gets done) is `docs/FEATURES-PLAN.md` section 1 and
`docs/INVENTORY.md`. This plan does not repeat it; section 3.8 maps every remaining old feature to a stage.

---

## 2. The spine: how a native Aven is put together

Three ways were on the table.

1. **Everything in JavaScript**, with ready-made notification and health libraries. Least work. Fails exactly where
   Omar would feel it: when Android has put the app's JavaScript to sleep, a "Done" tap on the lock screen waits or is
   lost, and reading three days of heart rate through JavaScript is slow.
2. **Move the engine into Kotlin.** Most robust on paper. Throws away a tested engine and the Coach's code, and ends
   iPhone later. Not worth it.
3. **JavaScript keeps the truth, a thin native layer owns time and the phone's surfaces.** Chosen.

### 2.1 The four rules

- **One truth.** The engine (JavaScript, the phone's SQLite) is the only place saved data is changed. Native code
  never writes the engine's database. No two writers.
- **One ordered journal for the live workout.** While a workout runs, there is one ordered list of what happened,
  kept on disk by the native workout core. *Every* change goes into it first, whoever makes it: a Done on the lock
  screen, a weight change on the watch, an edit on the phone's screen, Undo, Finish. The engine's "one truth" is the
  saved history; the journal is how a running workout gets into it. Section 2.2 is the detail.
- **A snapshot out, for the day.** Whenever the day changes, the engine writes one small file: today's number and
  brief, the next thing to do, and the workout he could start next. The widget, the watch's idle screen and Coach
  notices draw from it without needing JavaScript awake.
- **The running workout is drawn from the core, and only from the core.** From Start to Finish, the current set, the
  rest and which buttons exist come from the core's own saved state at its latest revision. The engine's snapshot
  has no say over a running workout, so a stale one arriving late can never make the lock screen or the wrist step
  back.
- **Kotlin stays thin.** The native core holds the clock, the running workout's list of sets, and the journal. All
  rules about what a workout or a day *is* stay in the engine, in one language, with the tests that already exist.

Why this shape: every later surface (watch, widget, voice, "Hey Google, log water in Aven") becomes one more way to
write a journal line or read the snapshot, instead of a new special case.

**One list of commands.** Today the screens call engine functions directly and the Coach has its own 13 actions. They
merge into one list: each command has a name, a plain description, a check ("is this valid now?"), the change, a
verification, and its Undo. Screens, the Coach, notification buttons, the watch and voice all use the same list.

### 2.2 The live workout: one owner, one order, one decision

Two outside reviews pressed on the same point: who decides that a set happened? The answer has to be one party.

- **The native core decides, and only the core.** For a short, fixed list of live commands (Done, change the next
  set's weight or reps, +30, Skip, Undo the last one, Finish) the core accepts or refuses on the spot and keeps the
  order. The checks are simple enough to live in Kotlin: is this the current workout, is this the set that is next,
  is the number sane. Once the core has accepted a line, it is a fact.
- **The engine records facts; it does not judge them a second time.** It reads accepted lines in order and writes
  them into history. It never refuses one. (If a line cannot be recorded because of a bug, it is parked and shown as
  a fault to fix, not quietly dropped. That is a defect path, not a decision.)
- **Two different states, said honestly on screen.** "Saved on the phone": the line is in the journal, safe on disk,
  and the lock screen and wrist already show the result. "In history": the engine has recorded it, so charts and the
  Coach see it. The gap is normally a blink; after the app was killed it lasts until the next open.
- **Every tap carries a request id and the revision it was made for.** The core's state has a revision number that
  goes up with every accepted line. Buttons are redrawn with the new revision each time. So an old button, a retry or
  a late message from the wrist is refused, because its revision is no longer current; it can never log a set after
  an Undo made that set current again. The same request id arriving twice is answered with the first answer.
- **Edits from the phone's screen use the same queue, and are committed by the core.** For a swap, an added or
  deleted set or a reorder, the engine first *works out* the new list of sets without saving anything, and hands the
  core "edit, made for revision N, resulting list attached". The core checks the workout and that N is still current,
  then saves the edit and its new state together in one step. If the app dies before that step, nothing happened. If
  it dies after, the edit is a fact like any other line. If a tap got in first, N is stale: the screen refreshes and
  he repeats the edit on what is really there. Buttons never have to be paused and nothing can be left locked.
- **Start works the same way.** The engine prepares the workout id and the first list of sets; the core's "start"
  line, saved with its first state, is the moment ownership passes to the core. Finish hands it back.
- **History is recorded in order, and stops at a fault.** If a line cannot be recorded, the engine does not skip
  past it; later lines of that workout wait behind it and the fault is shown. Nothing is recorded out of order.
- **The core saves the line and its new state in one step on disk,** so a crash can never leave them disagreeing.
  The engine notes the last line it recorded in the same step as recording it, so reading twice changes nothing.
- **Old buttons are really old.** Android can quietly reuse a notification button and hand it the newest contents,
  which would defeat the revision check. So each revision's buttons are created as distinct buttons, and the test
  taps the real notification buttons, not only the code behind them.
- **The timer is part of the saved state, and alarms are armed before and cancelled after.** Every alarm Aven ever
  sets gets its own ticket that is never used again. For a new rest, or a +30, the order is: arm the new alarm
  *beside* the old one, save the rest with its end time and the new ticket in the same step as the line, then cancel
  the old alarm. A crash at any point leaves at least the alarm that matches what is saved. When an alarm fires, it
  goes through the same one-at-a-time line as Done, Skip and +30, and is ignored unless its ticket is the one saved
  with the current rest. On every way back in (the service starting, the phone restarting, the app opening, any
  button), the core compares alarms and notification with the saved state and repairs them. Where exact-alarm
  access is something the user grants (the Play-style build, not the PC build's automatic permission), taking it
  away stops the app and cancels its alarms; nothing can be re-armed at that moment, and the repair runs the next
  time Android lets the app run. That path is tested on the build that actually uses the granted kind. What can still
  fail after all
  this: Aven hands Android the request to sound and buzz, and what Android then does with his settings is outside
  the app. That last step is checked by him hearing and feeling it (the Stage 0 verdict and P2), not by a log line.
- **Three different things, never mixed up: the rest ended, Android was asked to alert, he heard and felt it.**
  When a rest runs out the core saves "rest over, alert owed" in one step, then asks Android to sound and buzz, then
  crosses "owed" off. If the app dies anywhere around that (also after the alarm fired but before that save) and comes
  back within about
  twenty seconds of the rest's end, it asks again (a rare second chime is accepted over a silent rest-over). If it
  comes back later than that, it shows
  "rest over" with how long ago and stays quiet. Exactly-once sound is not promised by anyone on Android and is not
  claimed here.
- **Finish and tidy-up.** The core lets go of the workout when the Finish line is saved. A normal backup file is
  only written once every accepted line is in history. If a fault is parked, the app offers a separate *recovery
  file* instead, which also carries the unrecorded lines and what is needed to replay them, so nothing is left out
  and the two kinds of file are never confused. Journal lines and request answers are cleared a week after their
  workout is closed and fully
  in history.

Worked examples (each becomes a test):

| Situation | What happens |
|---|---|
| He deletes set 3 on the screen while a wrist Done for set 3 is on its way | Whichever reaches the core first wins, and the other is refused as made for an old revision. Delete first: the wrist shows the real next set. Done first: the set is logged, the screen refreshes, and he can still delete it. |
| +30 on a rest whose alarm is about to fire | +30 moves the rest's end time and replaces the alarm. If the old alarm still fires, it sees the end time is in the future and does nothing. |
| Two Done taps for the same set (double tap, or wrist and phone together) | The first is accepted and raises the revision. The second was made for the old revision and is refused. |
| Undo after a wrist Done, then the old Done button is tapped again | Undo makes the set "next" again at a new revision. The old button's revision is stale: refused. |
| The app is killed after Done was saved but before the engine recorded it | The line is in the journal. At the next start the engine records it once. The lock screen was already right. |
| The app is killed while an edit is being prepared | The core never received it: nothing changed, buttons keep working, he edits again. |
| The app is killed right after the core saved an edit | The edit and its new list are in the journal; the engine records it at the next start. |
| Finish while lines are still unrecorded | Finish is the last line. The core accepts nothing more for that workout. The engine records the earlier lines, then closes it. |
| He changes the weight on the wrist, then Done | Two lines in order: "next set 82.5 kg", then Done, which logs 82.5. |
| The core accepts an edit while JavaScript is asleep-then-dead, and an older day snapshot arrives afterwards | Nothing on the lock screen or wrist changes: the running workout is drawn from the core only. |

### 2.3 What is promised, by situation

Android does not let any app promise everything. Two facts shape this table. A foreground service keeps the app
alive but does **not** keep a sleeping phone's processor awake, so on a locked phone it is an alarm that has to wake
it. And when the app's process dies, its service notification may go with it. Whether a notification stays, and
whether a button on it can wake the app again, differ by how the app died; both are tested per case (S1b), not
assumed.

| Situation | What Aven does | Promise |
|---|---|---|
| Phone locked, app alive (the normal case in a gym) | An exact alarm wakes the phone at the rest's end; the service's own timer covers it when the phone is awake anyway; whichever comes first wins | Target: rest-over signal within 2 seconds. Stage 0 has to show this on his phone before Stage 1 is called ready |
| Exact alarms not allowed (a setting he can change; a store version must ask for it) | The service tries to hold the processor awake during rests instead. That costs battery and Android can still overrule it on a phone that has sat untouched for long | Timing is only promised in the modes that passed S1d; the app says which mode it is in |
| He swipes the app away from recent apps; Android kills it for memory; he stops it from Samsung's "active apps" list | These are three different cases for Android and each is tested on its own (S1b). Where the alarm survives and is allowed to restart the service, the notification returns in the same state. An exact alarm is not a general permit to restart a service, so the restart is tested apart from the alarm firing | Progress saved in all three. Automatic return is promised only for the cases S1b shows it for. Otherwise: everything is there when he opens Aven |
| Notifications are not allowed for Aven | No lock-screen or wrist controls are possible. The workout works inside the app, which says so and offers the one tap to allow | An honest message, no silent failure |
| The phone restarts mid-workout | Android clears all timers. Aven's start-up hook shows "Workout paused, tap to continue" if Android runs it; otherwise he sees it when he opens the app. A rest that ran out meanwhile shows as over | Nothing lost; no automatic resume |
| He force-stops Aven in Settings | Android forbids any restart until he opens the app, and on Android 15 and newer also cancels its alarms; rest and reminder alarms are armed again when he opens it. (This is not assumed for a swipe-away or the active-apps Stop, which S1b tests) | Restored when opened |
| The Live Update is not shown, or not in the Now Bar | A normal lock-screen notification with the same buttons | A bonus, not a gate |
| The phone needs unlocking for a button | Some buttons (typing a new weight) may ask for the unlock, depending on his lock-screen settings | Done works locked if Android allows it; P1 records which buttons do |
| Do Not Disturb | The chime and buzz go out as a notification alert, so Android applies his own rules to them | P2 checks the real path with his settings |

Rests are timed on the phone's time-since-start clock, so changing the time or the time zone cannot break a rest.
The wall-clock time is saved too, for after a restart.

### 2.4 Versions

The journal and the snapshot carry a format number. A newer side reads older files. An older side that meets a newer
file leaves it untouched and says "update Aven" rather than misreading it. This matters once screens update over the
internet (section 6) while the native part stays the same: every such update states which native version it needs and
is only offered to installs that have it. The update service does not check data formats for us, so the release
script does: an over-the-internet update whose data-format number differs from the installed build's is refused
before it is published.

---

## 3. Part A: features and backend, rethought for native

Each area: what Omar gets, the ways considered, the pick, what can go wrong on a real phone, how it is proven.
Tests are named E (provable on an emulator or in the cloud, no hands needed), S (the Stage 0 proof on a real build)
or P (only his phone or watch can settle). All are in section 9.

### 3.1 The workout with the phone locked

**What Omar gets.** Start a workout and the phone can stay locked on the bench. The lock screen shows the exercise,
the set and the rest counting down. "Done" logs the planned set and starts the next rest. "+30" and "Skip" do what
they say. "Change" lets him type or say a new weight and reps ("82.5 8") right in the notification. Rest over: a short
chime and a buzz. (Stage 1 uses the notification's own sound; how it mixes with his music is what P2 listens for.
Making music dip on purpose would be a separate piece of audio work, done only if he wants it.) The screen stays awake
while the workout screen is open.

**Ways considered.**
- A ready-made JavaScript notification library. Quick, but its buttons are handled by JavaScript, which Android may
  have paused, and Android 16's Live Updates are not properly covered.
- The old app's way: a Java notification plus exact alarm, driven from a web page. It worked, with a chain of
  workarounds for Chrome that are no longer needed.
- **Pick: a native workout service** inside a small Kotlin module of the app (a custom build, which Aven 2 already
  is; this never ran in Expo Go). It runs from the Start tap to Finish as a foreground service of Android's "health"
  type, the type meant for exercise trackers. That type has conditions: it must be declared, and the app must hold one
  of a short list of permissions. The plan uses the high-rate sensor permission, which Android lists for it and which
  needs no prompt; Stage 0 confirms it on his phone. (Passing Android's check is not the same as Google Play approving
  the use. The Play declaration has to rest on what the app really does, or the Play build uses the no-service
  fallback of section 6.)
- **The notification.** On Android 16 it asks to be promoted to a Live Update, which needs its own permission in the
  app, a notification that qualifies, and the user not having switched promotion off. Whether Android promotes it, and
  whether Samsung then shows it in the Now Bar, are two separate results that P1 records. Otherwise it is a normal
  ongoing notification with the same buttons. Android draws the countdown itself from the end time. The builder
  checks Android's promotion rules against the real notification, with its countdown and buttons, before P1.
- **What ends a rest on a sleeping phone.** An exact alarm. For the version installed from the PC the app declares
  the automatic exact-alarm permission; Stage 0 checks that his phone really reports it as allowed. Three ways are
  timed against each other on his phone, each named so the result is not a matter of opinion: Android's
  `setExactAndAllowWhileIdle` (meant for this, but rationed on an idle phone), `setAlarmClock` (treated most
  leniently by Android, but meant for alarm clocks and shows an alarm icon, so only a candidate if the first fails),
  and the service keeping
  the processor awake with its own timer (works in ordinary screen-off use, can be overruled on a long-idle phone).
  Each is approved or not on its own, and two-second timing is only promised in modes that passed.

**What can go wrong on a real phone** is the table in 2.3. Three more:
- Android holds back some alarms on a phone that has sat still for a long time, and limits how often they may fire
  then. A gym phone is picked up every few minutes, so this should not bite; Stage 0 measures it rather than assume.
- For a Google Play release the automatic alarm permission is reserved for a few kinds of app (alarms, timers,
  calendars). Whether a workout timer qualifies is Play's call and is not assumed: the Play build plans on asking
  him to allow exact alarms in Android's settings, and has the keep-awake mode if he says no.
- "Signal sent" is not "signal felt". The app can log that the alarm fired and that it asked Android for sound and
  vibration. Whether he heard and felt it is his word after the workout (P2).

**How it is proven.**
- E1: tests of the core's state machine and journal: every row of 2.2 and 2.3, plus a kill at every step.
- E2: the engine side: lines recorded exactly once and in order; a parked line is shown, never lost.
- E3: emulator scripts: idle mode, kill mid-rest, swipe away, restart, notifications denied, exact alarms denied,
  battery saver.
- **Stage 0, on a real signed build, four separate proofs** (gates S1a to S1d in section 9): Done with no JavaScript
  running; what really happens in each kind of "killed" (does the notification come back, by which path, how fast);
  a kill at every hand-over (start, tap, edit, finish) between "saved on the phone" and "in history"; and a series of
  rests in a row with the screen off on his Samsung, in each wake mode and with exact alarms allowed and not.
- P1, P2 on his phone. P2 is one normal workout; the app logs itself and he says how it felt.

### 3.2 Health data from the watch and phone

**What Omar gets.** Sleep, heart rate, steps, calories and the workouts his watch recorded (wrestling included) arrive
in Aven by themselves. The Health tab is real. The Coach knows he wrestled on Tuesday even if he logged nothing, which
is his "missing logs are not the truth" rule made real. Weight, food and Aven's own workouts are written to Health
Connect so other apps can use them.

**Ways considered.**
- A JavaScript Health Connect library, called from the app and from background work. One language, but every
  background read has to start JavaScript and push thousands of heart-rate points through it.
- Samsung's own Health Data SDK. Has Samsung-only numbers (energy score, body composition). Needs Samsung's partner
  approval to give to anyone else, so friends could not use it. Not now.
- **Pick: a small Kotlin reader, ported from the old app's `HealthSync.java`.** A background worker asks Health
  Connect "what changed since last time" (so edits and deletions are caught), keeps the raw points in its own store
  with Health Connect's own id for each record, and hands the engine short daily summaries. Because every summary
  remembers which records it was built from, a deleted or corrected record repairs the summary, and if the "what
  changed" marker expires (it does after about a month unused) the reader re-reads and repairs instead of doubling.

**Health Connect is not a dependable live feed from Samsung, and the plan does not treat it as one.** What Samsung
Health hands over, and when, is Samsung's choice. So the first job of Stage 2 on his phone is to *find out*: the app
logs which kinds of record actually appear and how long after the fact (test P3), and this table gets filled with
facts before anything is built on it.

| Data | Expected from | How Aven reads it | Known today |
|---|---|---|---|
| Sleep with stages | watch, through Samsung Health | records and changes | Samsung lists it as shared; delay unknown (P3) |
| Steps | phone and watch | Health Connect's daily total, which removes overlap between sources by its priority list for this kind of data | shared |
| Calories burned | Samsung Health | one chosen source, or Health Connect's total if a test with overlapping sources shows it adds up right for this kind | shared |
| Heart rate through the day | watch | raw points in the reader's store | shared, in batches |
| Resting heart rate, variability, oxygen, skin temperature | Samsung Health | records, if they appear | unknown: P3 logs what appears |
| Workouts from the watch (wrestling, runs) | watch | records and changes | shared; inner detail (laps, sets) partly |
| Weight, body fat | scale or typed in Samsung Health | records | shared |
| **Written by Aven:** weight, each meal, water, each strength workout | Aven | saved with Aven's own stable id and a version, so an edit updates and a delete removes, and a retry never doubles | Whether Samsung Health *shows* them: unknown (P4) |

Until P4b says otherwise, the app's words are "written to Health Connect", never "synced to Samsung Health".

**Rules that keep a day from being convincingly wrong.**
- *Totals are only trusted where Health Connect removes overlap itself* (steps, activity and sleep totals). For
  everything else Aven picks one source per kind of data and says which.
- *For the kinds Aven itself writes (weight, meals, water, strength workouts) no provider total is ever used.*
  The number on screen is added up by Aven from single records after its own duplicate rules (the echo rule, and
  old-Aven records already imported), because a source list cannot remove one echoed record. Provider totals are
  used only for kinds Aven never writes (steps, sleep, heart rate). E4 checks the number shown, with an echo and
  an old-Aven duplicate present, not only that the reader flagged them.
- *Aven's own writes never come back in.* Raw records written by Aven are skipped by their writer tag. Totals are
  asked for with an explicit list of the sources to include (every source seen except Aven; if that list is empty,
  there is no total). Aven's totals are not expected to match Samsung Health's to the digit, and the app says whose
  number it shows. If Samsung Health re-publishes something Aven wrote under its
  own name (an echo), that record is treated as the echo and not as a second entry. This rule is switched on only
  for a source and a kind of data where P4a actually saw an echo, and only for a record of the same kind that matches
  an Aven write in value and time and appeared after it. A match that is not certain is kept and flagged for him,
  never thrown away. A real second measurement from a source that does not echo is always kept.
- *A watch workout and an Aven workout at the same time are one workout,* when it is believable: the watch session
  is of a kind that fits (a strength or "other workout" session against a lifting workout, not a walk), it started
  and ended near the Aven workout, and it covers more than half of the shorter of the two. Then it is attached and
  supplies heart rate and calories. Anything less certain stays a separate entry, flagged for him; a short walk
  inside a long workout is never swallowed.
- *Writes are as careful as reads.* Each write, edit and delete Aven owes Health Connect is noted on disk in the
  same step as the change in Aven itself, in order, and crossed off only when Health Connect confirms it. A delete
  that finds the entry already gone counts as done. The rule that makes this true: for any one entry, only one call to
  Health Connect is ever under way at a time;
  what Aven keeps is the latest wanted state of that entry (including "deleted", kept as a marker); and after any
  call whose outcome is unclear, Aven reads the entry back and puts it right. So an old write still in flight when
  a delete is accepted cannot bring the entry back: when it lands, the read-back sees it and removes it.
- *The same holds across a crash.* Before each call, the entry is marked "outcome unknown" on disk. Every record
  Aven writes carries Aven's own fixed id for that entry, so after a restart it can be found again without
  guessing. A "deleted" marker is kept until a read-back has shown the record gone. After any restart, every
  entry still marked unknown is read back and put right before new calls go out. If Android does not allow that
  read in the background, the entry waits, marked pending, and is repaired the next time the app is open; it is
  never assumed done. One read-back does not prove an interrupted call can no longer land, so the wanted state
  stays the authority: the entry (and a "deleted" marker) is checked again at each later health read for a day,
  and anything that turns up against it is put right then. Records with Aven's own id are never read in as new
  entries, so a late arrival cannot double anything meanwhile. Tested in Stage 2 with the app killed during a
  real Health Connect call, not only in a made-up one; a kind that cannot be put right reliably is not written.
- *Reading keeps its place honestly.* Each batch of changes and the marker for "read up to here" are saved together,
  with the list of days that still need recomputing, so a crash can neither skip records nor forget a day. Whether
  Samsung Health then shows it is an observation (P4b), not the measure of success.
- *For each kind that is switched on, six things are written down* before it is used: how far back it can be read,
  which source or which total is used (tested with overlapping sources for that kind, not inferred from steps),
  where its day begins and ends, how long raw points are kept (90 days), that any change recomputes the days it
  touches, and that a rebuilt copy only takes over after it has been compared.
  A watch session with no Aven workout becomes an activity marked "from the watch", distinct from one he logged.
- *What can no longer be checked is kept, and marked.* When the "what changed" marker expires or a permission
  changes, the readable window is re-read into a fresh copy, compared, and only then swapped in. Older summaries are
  kept as they were and marked "from earlier, can't be re-checked", never silently replaced or dropped. The same
  goes for any repair: rebuild beside, compare, swap; never wipe first.
- *Nothing slips between the first read and the changes after it.* The reader takes its "what changed" marker
  *before* the first full read, then applies every change since the marker. A record that changed during the read
  is seen twice, which is harmless because records are stored by their own id.
- *Each kind of data has a switch.* It is off until P3 shows that kind really arrives on his phone. The Coach only
  uses a kind that is on, and says how old the number is.

**What can go wrong on a real phone.**
- Data arrives late. Every number shows its age; the Coach treats "not arrived yet" as unknown, never as "no sleep".
- History: by default, other apps' records can only be read back to 30 days before he first gives permission, plus
  everything after (records Aven itself wrote stay readable). The app
  asks for the extra history permission once, in the Health tab, with one sentence why, and first checks the phone
  supports it. The same check-then-ask goes for reading in the background.
- *Health Connect knows an app by its id.* Aven 2 has never written there, and Health Connect is only switched on
  after the move to the final app id (P7), so the final id is the only Aven 2 identity that ever writes. Records
  the old Aven app wrote belong to old Aven: the new app can read them like any other source, cannot edit or
  delete them, and keeps them out of totals wherever the same entries already came in through the backup file.
  If he wants them gone, that is done from old Aven or Health Connect's own screen before old Aven is removed.
  E5 has a case for it: old-Aven records beside the same entries imported, counted once. The one way a second
  Aven 2 identity could appear later is the separate-id Play route (3.5), which has its own rule for this.
- A permission is withdrawn without notice. The status row says what is off and offers the one tap to fix it.
- Samsung's battery saving puts the app to sleep. The app logs when its background work really ran; only if runs go
  missing does it ask for the "unrestricted" battery setting, once.
- Aven reads back what Aven wrote. Every record carries who wrote it; Aven skips its own.
- Days and nights: sleep that crosses midnight belongs to the morning; the day starts at his day-start hour.

**How it is proven.**
- E4: the reader against a fake Health Connect with made-up data: an old write that lands only *after* the first
  repair read found nothing (it must still end up as wanted), changes, deletions, an expired marker and a
  deletion that happened while it was expired, a change during the first read, a write and a delete each interrupted
  by a crash (including after Health Connect did it but before Aven noted it), a later edit overtaking a retry, an
  old write held in flight while a delete is accepted and then landing just before a crash (the entry must end up
  absent), a crash between reading a batch and saving it, permission withdrawn mid-way, a restore from backup, entries
  the old Aven left in Health Connect under
  its own name, overlapping sleeps, naps, time-zone
  and clock changes, own-record filter, a genuine same-minute second measurement, write retries, edits and deletes
  for every kind Aven writes (water included).
- E5: on an emulator with real Health Connect: a test tool inserts records, the worker runs, the summaries match.
- P3, P4a and P4b on his phone. P4a is four separate checks (weight, a meal, water, a workout), each including an
  edit, a delete, a read-back and a look for echoes; P4b notes what Samsung Health shows. P3 is three ordinary days
  plus one deliberate sample of each rarer kind that is to be
  switched on, so "it never arrived" is not concluded from three days of chance.

### 3.3 The watch

**What Omar asked for (6 Dec, his words):** "I want to see my rest timer and a button I can click... to say I'm done,
and it just does it... it starts a new rest timer... Or I can also adjust the weight and everything like that, and it
updates, if that's possible. If that's not possible, I can just take the set from my watch, from a notification."

Both are possible. He did not ask for live heart rate here, so that moves to an optional extra.

His watch: he said Galaxy Watch Ultra from 2022; the Ultra is from 2024 and the 2022 top model is the Watch5 Pro. Both
run Wear OS. The exact model and software version are read from his phone the next time he lends it (no quiz), before
any watch work starts.

**Ways considered.**
- **Step 1, inside Stage 1, no watch app:** Wear OS mirrors phone notifications to the wrist. The rest-over alert and
  its Done button should appear there, and Done starts the next rest on the phone, whose rest-over alert again reaches
  the wrist. This is his fallback, and it comes first because it is nearly free. It is not guaranteed: what a watch
  mirrors (buzz, buttons, a running countdown) depends on the watch and its settings. Test P5a shows what his does.
- A third-party heart-rate broadcast app on the watch. Exists, unreliable, not ours. Rejected.
- **Step 2, a small Aven watch app (his main wish):** shows the exercise, the set, weight and reps, and the rest
  counting down. Done on the wrist. Weight and reps adjustable with plus and minus (and by turning, on watches that
  have something to turn). A buzz when rest is over, from the watch itself.
- **Step 3, optional later:** live heart rate to the phone, and running a whole workout with the phone in the locker.

**How step 2 stays simple and correct.**
- **The phone stays the owner** (section 2.2). The watch app is a remote control plus a display: each tap is a journal
  line sent to the phone's core. A tap shows as "sending" until the phone confirms it. If the phone is out of reach,
  the buttons say so and wait; the watch does not log on its own in step 2 (that is step 3, and it is where two
  devices could disagree).
- **The rest timer runs on the watch itself, by a stated rule.** Two devices never share a clock. So the phone sends
  "this rest has so many seconds left, as of now". The watch does a quick there-and-back with the phone to learn how
  far apart the two clocks are and how long a message takes, and counts down on its own clock with that corrected
  (the leftover uncertainty is shown in the test results, not hidden). The watch asks again on every change, on
  reconnecting, and every half minute while the screen is on. If the
  phone has been out of reach for more than a few seconds the watch marks the timer "last known". It still buzzes at
  the last known end (short dropouts are the common case), and says so; if the phone had meanwhile skipped or extended
  the rest, the watch corrects itself the moment the link is back.
- **A wrist tap has exactly three ends: confirmed, refused, or not confirmed.** "Not confirmed" means the watch got
  no answer; the phone may or may not have saved it. So the watch never guesses: it shows "not confirmed", and before
  the button works again it fetches the real state from the phone and asks what became of that request id.
- **The phone, not the watch, makes sure nothing runs late.** Every state the phone sends to the wrist carries a
  short-lived ticket on the phone's own clock, tied to the revision. A tap must hand that ticket back. A tap that
  crawls in after the ticket ran out, or for an old revision, is refused by the phone, whatever the watch did.
- **The link, named.** State travels as a synced item (Wear's Data Layer keeps it and delivers it when the link is
  back). Taps travel as messages to a listener in the phone app that Android starts without the screen and that
  passes them to the core. Answers come back by request id. A ticket stays good until the phone's next state or a
  short time after the rest's end, whichever is first. With no rest running, or once a rest has ended, the watch
  fetches a fresh state and ticket before any button works.
- **Who buzzes: both, to begin with.** The phone keeps its own vibration even when the watch app is running, because
  a watch saying "I will buzz" can still be put to sleep before it does. Only if P5b shows the wrist buzz arriving
  every time, including with the watch screen off, does a setting appear to quieten the phone.
- **Fresh before trusted.** State that arrives from the watch's own memory after a gap is "last known": the watch
  shows it as such and does a fresh round trip with the phone before it calls the timer current or lets a button
  work; waking the watch from sleep counts as a gap. The error from clocks and the link together has a budget of
  one second, measured in E6 and P5c. If the wrist
  cannot hold that, the watch app ships as a remote and a display, and the phone stays the one that alerts.
- **No clash with Samsung Health.** Step 2 does not record an exercise on the watch, so he can keep Samsung Health
  tracking heart rate and calories for the workout exactly as today, and that data reaches Aven through 3.2.
- **Starting it:** first version, he opens Aven on the watch (or taps "open on watch" from the mirrored notification).
  Opening it automatically from the phone is tried in the watch session and kept only if his watch allows it
  reliably. A message from the phone is not, by itself, permission to start things on a watch.
- **Android's rule for a phone app and its watch app to talk:** same app id and the same signing key. So the app id
  and private key from 3.5 are settled *before* any watch work. (Through Google Play, the key that counts is the one
  Play signs with, which section 6 covers.)

**What can go wrong.** The link drops (the watch shows it and catches up from the phone on return). The watch app is
closed by the watch (it reopens into the current state from the phone's snapshot; nothing lives only on the watch).
An old workout is still on the watch when a new one starts on the phone (the phone's workout id wins; the watch
resets). Installing on a watch without Google Play needs a developer setting on the watch: fine for Omar from his PC,
and the main reason friends would need the Play route in section 6.

**Step 3, if he wants it later.** Live heart rate uses Google's Health Services on the watch. Honest limits: only one
app may record an exercise on a watch at a time, so it would replace Samsung Health's tracking for that workout (Aven
would then write the workout and its heart rate to Health Connect itself); readings arrive in small batches, about
every 5 seconds at best on watches that offer that mode, never as a guaranteed stream; wrist heart rate lags and
misreads under heavy grip. The watch would keep its own time-stamped buffer and send again after a dropped link.

**If nothing reaches the wrist** (mirroring off on his watch and no watch app yet): the honest fallback is the
phone's own controls.

**How it is proven.** E6: the watch app's logic and the link on a watch emulator paired with a phone emulator: a
dropped link, a link that drops in the last seconds of a rest, a +30 or Skip just before the link drops, the watch
app killed with its screen off right after it said it was ready, a reply that gets lost after the phone saved the tap,
a tap that arrives late, a watch app closed with its screen off, clocks that disagree, a double tap, a Skip on the
phone during a dropout, an old session. P5a in Stage 1; P5b on his watch in the watch stage.

**The one game-changer idea in this plan:** rest that ends when his heart is ready. With step 3, the rest could
finish early or late depending on how fast his heart rate comes back down, with the set time as the outer limit. No
web app could do that. It is an idea to test after step 3 exists (wrist lag may make it worse than a plain timer),
not a promise.

### 3.4 Work while the app is closed

**The path, named.** Two pieces, each doing what it is good at.
1. *A Kotlin worker* (Android's WorkManager) reads Health Connect into the reader's own store. It needs no
   JavaScript. Each summary it produces gets a running number.
2. *One named background task that starts the engine without a screen* (Expo's background task, which runs the app's
   JavaScript inside Android's scheduled work). It does "the engine's turn": record any journal lines, take in all
   health summaries after the last number it took (in one database step, together with that number), recompute what
   stands out, let the Coach decide (5.3), write the snapshot, set up future notices.

"The engine's turn" is the same function whether it runs in the background or because he opened the app. The engine
has **one writer**: every change to saved data, from the screen, the journal or the background, is saved in short
steps, one at a time. That is enforced in the database itself, not only in memory, so it holds even if Android
happens to run a background copy of the app's JavaScript while the screen's copy is starting. The second simply
waits behind the first. A call to the AI is never made while a save is in progress: the
turn saves, asks the AI with nothing held open, and saves the answer in a new short step after checking the state
again. The snapshot is written to a spare file and swapped in whole, so no surface ever reads half of one.

Android runs both when it chooses. For repeating work the shortest spacing an app may ask for is 15 minutes; there is
no promised longest, and none is assumed.

**The hand-over between the two pieces, named.** The Kotlin worker gives every summary a running number and raises a
"new data" mark in its store. The background task, each time Android runs it (and every app-open), takes everything
above the last number it took. If a run fails, the mark stays up and the next run retries; nothing depends on the two
running in any order.

**The test is the whole chain, with a target, in two parts.** *P6a, Stage 2:* a test record with a known time is put
into Health Connect; the worker picks it up, the background task cold-starts the engine, and a test brief and a test
notice reach the door. Measured from the moment the record was put in. *P6b, Stage 4:* the same with a real Coach
candidate through the real decision and delivery. Target for both: done within an hour, in at least four of five
ordinary tries across three days. That is a check that it works on his phone, not a reliability figure. Forced cases
(an interruption mid-run, an app-open during a run, a retry) are run separately. "It ran on most days" is not the
pass mark.

**If that target is missed on his phone,** the fallback is stated now: health is still
collected natively, the brief refreshes when he opens the app, notices that were scheduled earlier still fire, and
*fresh decisions by the Coach while the app is closed are not available*. The app says which mode it is in.

**Two kinds of notification, kept apart.** The workout's own notifications (the running timer, the rest-over alert,
their buttons) belong to the workout core and follow section 2 only; nothing below applies to them. *Coach notices*
(a reminder, something it noticed, the weekly review) all go through one door.

**The Coach's door.** Whether a Coach notice was scheduled hours ago or decided a second ago, it is shown by one
native function, which decides at the last moment from the latest saved state and the workout journal. Its order of
checks, top wins:

| # | Check | Result |
|---|---|---|
| 1 | Coach notices switched off in You, or notifications or the Coach's channel not allowed in Android | not posted; logged as "not posted"; never counted as a reaction |
| 2 | He said "stop" for this kind | never posted |
| 3 | Past its time, or a "cancel if" event happened (also if it is only in the journal so far, such as a workout started from the lock screen) | dropped |
| 4 | A workout is running, or the app is open | not posted as a notification; it appears in the app |
| 5 | A reminder he asked for at a set time | attempted at that time, even if he is predicted asleep: he asked. Rows 1 to 4 and the rules below still apply |
| 6 | Predicted asleep | held until predicted awake (also reminders he asked for without a time) |
| 7 | Everything else | the bar decides (5.3) |

- *Timed reminders have a named scheduler.* One he asked for at a set time uses an exact alarm where exact alarms
  are allowed, so it is scheduled for the requested time (Android can still delay or drop it on an idle or stopped
  phone); where they are not, it uses Android's ordinary alarm, which Android may delay by a lot
  on an idle phone, and the app says so when he sets it. Notices the Coach schedules for itself always use the
  ordinary, inexact kind.
- *One store, one order.* Coach notices live in the same native store as the workout journal, and the door runs on
  the same one-at-a-time line as the workout core. Checking "is a workout running", claiming the notice *and asking
  Android to post it* are one step on that line. A Start can only land wholly before it (the notice is not posted)
  or wholly after it (the Start then removes the notice it makes untrue).
- *A reminder he asked for is never lost to row 4.* If the app is open at its time, it is shown in the app, and
  counts as delivered once the screen reports it was drawn. If a workout is running with the app closed, it waits and
  is posted when the workout is
  finished, if it is still true by then.
- *Snapshots carry a running number.* A slower turn can never overwrite a newer snapshot, and surfaces ignore one
  older than what they show.
- *After a crash, two different rules.* For the Coach's own notices: at most once. The door writes "attempting" to
  disk before it posts, and if the app dies in between, that notice is not tried again; a rare missed ping (it is
  still in the brief) is chosen over one that sounds twice. For a reminder he asked for: the engine saves it together
  with his request, and it is copied into the native store
  under the same fixed id (a crash on either side of that copy is repaired by copying again). It stays owed until
  one of two things is recorded: the app's own screen reports that it actually drew the reminder, or the door asked
  Android to post it while notifications were allowed. Neither means "he saw it", and the app being open is not
  enough on its own. It
  is tried again (same notification, so a card is replaced, though it may sound twice) whenever the app next runs:
  the start-up hook, an app-open, any background turn, a permission coming back. The promise is that it is not
  forgotten, not that Android always lets it through on the minute.
- *A reminder can change or be cancelled, so each one carries a revision number.* A cancel or an edit takes effect
  in the native store: it is written there first, with a higher revision and the old alarm cancelled, and only
  then recorded by the engine and shown to him as done. If the app dies in between, the engine adopts the native
  store's newer revision at its next run. So an old alarm can never wake the door into posting something he has
  cancelled. The door refuses anything older than the revision it holds, and a "drawn on screen" report counts
  only for the revision it names, so it cannot clear a newer one. On every way back in, cards already on screen
  are checked against the store, and one whose reminder was cancelled or changed is taken down or replaced.
- *What happens to scheduled notices when things change* (each is an expected result in E7): after a restart of the
  phone, reminders he asked for are armed again by Aven's start-up hook or at the next run, and the Coach's own are
  worked out afresh at the next turn; if exact-alarm access is withdrawn, Android cancels the exact alarms itself and
  gives the app no moment to react, so at Aven's next run timed reminders are armed again as ordinary alarms and he
  is told they may be late; if notifications are switched off, nothing is posted and nothing
  is learned; a reminder held back during a workout is posted at Finish if still true, else dropped as expired.
- *Three separate marks:* claimed, post requested, reacted. A claim that was interrupted is not "he ignored it", so a
  failed post never teaches the Coach anything. An AI answer that comes back late goes through the same door: if the
  workout has started meanwhile, row 3
  or 4 catches it.

**Ways considered.** A constant background service (kills battery, and Android forbids it for this). Push messages
from a server (needs a server). **Pick: the two pieces above plus pre-scheduled notices through one door.**

**How it is proven.** E7: a made-up week replayed in tests: logs, health arriving late, a planned workout started
early from the lock screen, a late AI answer, a crash between "attempting" and posting, a cancel during delivery, a
background turn and an app-open at the same moment, a workout Start landing just before and just after a delivery;
pass, by kind = for the Coach's own notices, never a second post attempt after an unclear crash; for reminders he
asked for, still owed after a crash on either side of the post request, tried again only while still true, gone once
expired; for both, none after a state change the app knew about, the rest-over alert never blocked by the door, and
every surface showing the same numbers. Also replayed: a phone restart, a permission lost and regained, a crash on
either side of copying a reminder to the
native store, a stale copy of a reminder arriving after its cancel (pass: nothing posts, a posted card is taken
down), a crash right after a cancel reached the native store and before the engine recorded it, with the old alarm
then firing while the app stays closed (pass: nothing posts; the engine adopts the cancel later), a crash between a
workout's Start and the removal of a notice that Start should have cleared (pass: it is
cleared at the next way in), and a crash between the app opening and the reminder being drawn. P6a and P6b on
his phone.

### 3.5 Backup, the signing key, and never losing his data

**What holds what.**

| | Backup file (already built; also the automatic copies to his folder) | Android's cloud backup (to add) | Neither |
|---|---|---|---|
| Workouts, food, weight, plans, settings (the engine) | yes | yes | |
| The Coach's conversation, memory, ping history | to add | yes | |
| Raw heart-rate points | no | no | re-read from Health Connect |
| A running workout's journal, pending notices | no (a normal file waits until all of it is in history; the separate recovery file carries it) | no | short-lived by design |
| The AI key | no | no | he types it again |
| Progress photos | separate export | no (too big) | |

- **Android's cloud backup** is free, kept in his Google account (encrypted with his screen lock on phones and
  accounts where that is on), and can restore when the app is installed fresh, if a backup exists and the phone's
  restore conditions are met. Its limits are real: 25 MB per app (over
  that it stops backing up, so the app watches its own size and warns), Android alone picks when it runs, it depends
  on his backup setting being on, and only the newest copy is kept. It is a second net under the backup file, not a
  replacement.
- **Off until proven.** Checkpoint 1 read today's builds: Android's backup is switched on in them, but its rules
  cover only the app's small settings files. The databases (workouts, food, the Coach's talk) and the in-app
  backups folder are not in it. So Android is most likely **not** backing up his workouts today, and the backup
  file with its daily copies is the only real backup he has; the phone's own copy confirms it at the phone read.
  The first build with the final app id ships with Android's cloud backup and phone-to-phone transfer switched
  off. They are switched on in Stage 2, after E9b, with rules that name what goes in (the databases) and leave
  out the AI key, the running workout's files and raw health points.
- **The signing key and the app's final id: three separate things to prove, not one.**
  1. *What is on his phone today.* The builds are signed with a public sample key that ships with the tools (anyone
     could sign an "update"), under a development app id. Stage 0 first reads the exact certificate and id off the
     installed app rather than trust the notes.
  2. *The move.* Two ways. (a) Key rotation: Android (9 and newer) lets an app change keys and keep its data. But the
     signing tool by default only uses the new key from Android 13 up, so older phones would still check the old
     public key, so friends on older phones would not be protected, and the
     development id would be permanent. Checkpoint 1 also found today's builds carry only the older signature
     kind, which cannot rotate at all until the newer one is switched on. The final app's first build has the
     newer kind on, checked by the build's own signature check, so a key change stays possible later. (b)
     **Recommended: a fresh final app id, signed with a private key from its
     first build, and his data moved across by backup file.** The old app stays installed and untouched until the
     new one is checked (record counts match, he has looked), and only then does he remove the old one himself. This
     is the simpler thing to reason about, it fixes the id for good, and it uses a path (export, import) that is
     already built. The hard hop is getting a *complete* file out of the app that is on his phone today, whose
     backup does not carry the Coach's conversation yet. So the chain is: the app as installed, then an update with
     the same id and the same (sample) key that only adds the fuller export and changes no saved data, then the full
     file out, then the final app, then a comparison of contents. That exact chain is rehearsed on a throwaway
     install with realistic made-up data before his phone is touched. If the in-between update cannot be installed,
     he is told exactly what would and would not come across, and nothing moves without his yes to that. That
     in-between update is the one and only further build ever signed with the public key. If the move fails, the old
     app is pinned at its last good build and stays his app until the move passes; later stages are not delivered
     through the public key.
  3. *Google Play later.* Play signs apps with a key it holds (the app-signing key), which is not the key used to
     upload. A Play update only installs over a PC-installed build, and the watch app only talks to the phone app, if
     that Play key is the same as ours. Play offers that for a new app, but it is only **proven** when a Play update
     has actually installed over a PC-installed build, phone and watch, which needs the account (Stage 5). Until
     then it is labelled provisional. The decision is made before anything is published there: same id and same key
     if the proof passes, otherwise the Play version gets its own id and data moves by the rehearsed backup-file
     move. Version numbers follow one rising series across both routes. That later move is not the same as the
     Stage 0 one: by then the PC app has been writing to Health Connect, and those records belong to its id; the
     Play app cannot edit or delete them. So the rule is: before the move, the PC app removes the records it
     wrote (only it can) and that is checked by read-back; the Play app then writes them fresh from the imported
     data. If a removal cannot be confirmed, the Play app does not republish that kind and treats the old records
     as another source, counted once. This is rehearsed on a throwaway install with Health Connect writes already
     in place before that route is accepted.
  The private key lives on his PC and in one safe copy of his choosing, never in the repository (which is public).
- **Going back from a bad build.** Android refuses an install with a lower version number, and older code cannot
  read a newer data format. So two rules. Data-format changes are additive only (new fields and kinds), and "additive"
  is not taken on trust: for every data-format change that ships, the recovery build (the last good code with a
  higher number) must be shown to open, read *and write* the changed data without losing the new parts (E8c, run
  again each time). And the app writes a backup file by itself before every data-format change, so the last
  resort is restoring that file, with the stated cost that entries made after it are lost. A change that cannot be
  additive ships only together with a tested way back.
- **A screen update over the internet must never change the data format;** only a full install may. The update
  service does not police that, so the release script does two things before publishing: it compares the declared
  format number, and it runs the *previous* screens against data the new ones have touched, to show they still
  read and write it.
- **Rules that stay:** install only over the top, never uninstall, never clear storage, a fresh backup file before
  every native update.

**How it is proven, before his phone is touched.**
- E8a: the move, on a throwaway install with realistic made-up data, as the real chain: the build as installed
  today, the same-id update that adds the fuller export, the file out, the final app in, counts and contents
  compared. (Key rotation, E8b, is rehearsed only if the move fails and rotation becomes the plan.)
- E8c: going back: a build with an additive data-format change, then the recovery build over it, which must open,
  read and write the data; and separately the restore of the pre-change backup file.
- E9a: today's backup file: out, clean install, in. E9c: the expanded backup file, checked against a written list
  of everything that must be in it (every kind of record, the Coach's conversation, memory and ping history,
  settings, and photos as their own files). It is made the way it will be made on his phone: the exact build he has,
  then the export-only update, then the file. The file is one consistent moment: the app stops saving for the
  instant it takes to fix a cut-off, everything is copied as of that cut-off, and the cut-off (with the journal's
  position, for a recovery file) is written into the file. Tested with a save arriving mid-export and with an
  export interrupted half-way (a half file is never left looking whole). Plus one recovery file made
  with a deliberately blocked journal line, restored and replayed.
- E9b: Android's cloud backup on an emulator (backup now, wipe, restore), with its include and exclude rules for
  cloud and for phone-to-phone transfer checked separately. It depends on the phone, the Google account and its
  settings, so a real restore is only called proven after one has happened on a spare or reset device; until then it
  is "expected", and the backup file stays the one proven way. If it fails or is never proven, the outcome is fixed
  (section 13): the backup file is the only backup and he is told so.
- P7: the move on his phone. Only after E9c (the backup file carries everything, Coach included), with no workout
  running, after a fresh backup file. The old app stays in place and stays the app he uses until P7 has passed.

### 3.6 Small native powers worth having

All are surfaces over the same commands and the snapshot, so each is small. In order of value:
- **Haptics** (the phone's fine vibration) on set done, records, pickers. With the remake's kit.
- **A home-screen widget:** today's number, the brief, one button. Drawn natively from the snapshot.
- **App shortcuts** (long-press the icon): Start workout, Log food, Ask Coach.
- **Voice in:** hold the Coach button and talk. Android's own speech recognition first (on some phones and languages
  it works on the phone, on others it uses the network; the app checks and says which), then the instant parser for
  "80 for 8" so logging needs no AI. Test P8 checks Danish and gym noise. Fallback: cloud transcription with a key.
- **Share into Aven:** share a recipe link or a food photo from any app to the Coach.
- **Later, one line each:** spoken answers, a watch tile, and letting Android's assistant call Aven's commands (a new
  Android feature; which phones, languages and entry points really support it is checked when it is taken up).

### 3.7 Settings, onboarding, languages

Nothing is tied to Omar: goals, units, day-start hour, language, split, watch or none, AI or none are all settings
with sane starts. Onboarding is a short first conversation with the Coach that can be skipped into plain taps, and
works with no AI and no network. Permissions are asked at the moment they matter (notifications at the first Start
workout, Health Connect when opening Health), each with one sentence why. All text sits in one table from the first
remake screen on, so Danish is filling in a column, not a rebuild. The screens are built in the remake pass; making
them right for someone who is not Omar, and Danish, is the friends stage.

### 3.8 The rest of old Aven, mapped

| Old feature | New way | Stage |
|---|---|---|
| Supersets, set notes, plate maths, warm-ups | engine logic exists or small; screens in the remake pass | 3 |
| Routines editor, schedule, split, plan a day | commands plus remake screens (3); by the Coach, batch 3 (4) | 3 and 4 |
| Activities (wrestling, runs) | engine has them; watch-recorded ones arrive through Health Connect | 2 |
| History, records, charts, stats | port `stats.ts`, `goals.ts` as tested logic (cloud); screens in the remake pass | 3 |
| Recovery and readiness scores | port `scores.ts`, `recovery.ts` once health data flows; shown with what they rest on | 2 then 3 |
| Weekly review | port `weekReview.ts`; the Coach writes it; arrives through the notice system | 4 |
| Measurements, progress photos | engine kinds exist; photos stay on the phone, outside cloud backup; screens in remake | 3 |
| Saved meals, recipes, own foods, barcode | logic done (PR #154); screens in the remake pass | 3 |
| Eating-pattern watch, nudges | folded into findings and the notice system, no separate feature | 4 |
| Voice, spoken answers | 3.6 | 4 |
| Google Drive backup | replaced by Android's cloud backup plus the folder copies | 2 |
| Spend tracking for AI | exists in the Coach database; shown in You | 3 |
| Danish | 3.7 | 5 |

---

## 4. Part B: the remake of every screen

**The lesson it is built on.** The assembled app was made by parallel builders before one look existed, and Omar saw
the seams at once. The old app, made in one pass, was more coherent. So: one look, one kit, one builder.

**Step 0. Lock the look (Omar's yes).** Concept 11 "Home" and 12 "Tabs" are drawn and `docs/DESIGN.md` is drafted
(PR #159). Per his rule, nothing is built from it until he has seen it on his phone and said yes.
He already has the concept page on his phone (the cheap look; his verdict on it is pending). After his yes there:
**Viewing 1: the home alone, as a real screen in the app on his phone,** with his data and his Places wallpaper. This
is also where blur and smoothness are judged (test P9), because no computer shows those truthfully. A no costs one
screen, not an app.

**Step 1. The kit.** A small set of shared pieces in `src/native/ui/`, each with its motion and haptics built in, so a
screen cannot get them wrong: the place behind everything (sharp on Home, blurred elsewhere), glass in its two weights,
the bar with the Coach button, the live pill, the button set, chips, groups and rows, the page top that collapses into
a glass bar, sheets, toasts, number text (one formatter, rolling digits), inputs and the number pad, the week row, the
progress track, icons. Plus a hidden "Kit" page that shows every piece in every state.
**Viewing 2: the kit and two real screens (the workout and a food day) on his phone.**

**Step 2. One builder, one pass.** One long session rebuilds every screen from the kit, in this order: workout, food,
train, health, you (with settings), Coach, onboarding. It builds against the command list and ready-made data for each
screen, which
the engine side prepares beforehand (section 7, track C), so screens for features still being built show honest empty
states instead of fake data. **Viewing 3: the whole app.**

**What keeps it one taste, mechanically.**
- A check inside `npm run verify`: no colours, font sizes, corner sizes or animation timings anywhere outside the kit.
  A screen that invents its own style fails the build. This is the one-taste rule made automatic.
- Picture tests: every kit piece and every screen is photographed on an emulator in day, dusk and night; any change
  shows up as a difference to approve.
- The list the remake has to beat (`docs/native-app.md`, "State on 6 Dec evening"): done when no item is true.
- Outside judges before each viewing: the design judge, GPT, and the ui-review skill; the bar is 9, shown with scores.
- Motion: every moving piece is checked against the App UI Library's method on his PC before he sees it.
- **Looking right is not working right.** Before the one pass starts, every screen gets a sheet: its made-up data,
  the commands it uses, the states it must show (empty, loading, full, error, permission refused) and what "done"
  means. The whole app then has to pass, on the emulator: one complete workout and one complete food day from start
  to finish, permissions refused, the largest text size, the screen reader, and Android's Back from every screen.
  Screenshots and judges' scores do not prove any of that; these runs do.

**What can go wrong.** Live blur on four floating surfaces at 120 frames a second may be too heavy on some screens
(P9 decides early, at Viewing 1; the fallback in DESIGN.md is the same glass without blur). The workout screen's own
layout is still open (he handed that look to another session); the builder uses DESIGN.md's ground for it unless that
session delivers something he prefers. The Coach's look waits on his two answers; until then the Coach uses the
DESIGN.md spark button, and its states are built so the final look is a skin (section 5.5).

---

## 5. Part C: the Coach

His bar: a smart friend, not a script; direct, evidence-based, knows him, knows when to say nothing, acts with Undo,
notices on its own, one Coach for everything, few rules, works for friends too. Nothing below adds a rule to it.

### 5.1 The brain
Stays as tested: Haiku for everyday, Opus for big questions, swappable. One change: answers **stream** (the text
appears as it is written) so the Coach feels alive and its "thinking" and "answering" states are real, not faked.
Every brain change still has to pass the exam on two models.

### 5.2 What it can do (13 actions today, 56 in the old app)
Not a port of 56. With the one command list (section 2), an action is a command with a description. They are added in
batches by what Omar actually asks for, each batch passing the exam before it ships:
1. **In the gym:** start and finish a workout, log a set, fix the last set, rest longer or skip, swap an exercise.
2. **Food edits:** change, move, copy, delete a food; saved meals and recipes.
3. **Planning:** make and edit routines, the week's schedule, plan a day, add wrestling or a run.
4. **The app itself:** open a screen, show a chart or an exercise, change a setting.
Cheap models choose worse from a long list. So code picks the handful of commands that fit the moment (in a workout,
the gym ones), the way playbooks are picked today. The exam gets a pass mark per action, on both models: it picked
the right action, the change it made is the one asked for, a command made for an old state is refused, and Undo
puts it back.

### 5.3 Noticing on its own: how it decides to speak
Omar: "That's dynamic. The coach knows that." So there is no schedule and no cap written in the code.

1. **Code finds candidates** from his data (the existing findings): a planned session is near, protein is far behind
   late in the day, short sleep before a heavy day, a record is within reach, a week has gone quiet.
2. **Each candidate knows three things:** what it is worth if he acts, until when it is still true, and whether he has
   already heard it.
3. **One moving bar: "is this worth interrupting him?"** It moves with his reactions. Acting on a ping lowers the bar
   for that kind. Swiping it away or ignoring it raises it. Telling the Coach "stop the water reminders" removes the
   kind; "remind me about creatine" pins it. Each sent ping raises the bar for the next one, which works against bursts.
   A new person starts with a careful bar and it finds its level within about two weeks. The starting values are the
   only numbers in the code, and they are starting points, not limits.
4. **His real life sets the quiet times.** Sleep and wake come from his watch data, not from a clock in the code. A
   workout in progress or the app being open means no ping; it shows in the app instead.
5. **The Coach makes the last call when it can.** With a key and network, the borderline candidates go to the Coach
   with his recent reactions, and it decides say or hold and writes the words. Without, rules decide and write. The
   words are AI-written only if a blind test says they are better than the rule-written ones.
6. **Silence loses nothing.** Whatever is held back is the brief when he opens the app.
7. **He can ask.** "Why did you ping me?" and "What will you ping me about?" get straight answers, because the policy
   is stored as plain notes in the Coach's memory, and he can change it in words.

**How it is proven (E10).** The first policy is written down as a versioned file before it is tuned: the score
ranges, how fast reactions fade, how long after a ping an action still counts as caused by it, what counts as "near
the bar", and what happens offline. The replays then have expected decisions to be checked against, not just
outcomes to look at. Reminders he asked for, and the Coach's deliberate re-tries of a quiet kind, are counted
separately from ordinary learned pings. Made-up people replayed over 60 days: one who ignores everything (pings fade
to none),
one who acts on everything (the useful ones keep coming), one who only cares about training (only those survive), one
with shifting sleep (no ping during predicted sleep), and one who never touches a ping (they fade). Reported as
measured pings per day for each, with the busiest single day, not as a promise of a number.
Then his own week on the phone: thumbs on each ping feed the same learning.

**The mechanism, exactly.**

- *A reaction is one of five things, and only what the phone can really see:* **acted** (he tapped the ping's button,
  or did the thing within its window: logged the food, started the workout), **opened** (tapped it, did nothing
  after), **dismissed** (swiped it away), **told** (said stop, less, more or keep in words, or thumbs), and
  **untouched** (it ran out without being touched). Android does not say whether a notification was looked at.
  So untouched counts as a *weak* "not useful", much weaker than a dismissal, because many untouched pings in a row
  are themselves the signal. A ping that was never posted (row 1 of the door in 3.4) counts as nothing. The app cannot
  know more than that: under Do Not Disturb the card is still there to be seen, so it counts like any other.
- *The score for each kind of ping* (training, food, sleep, records, plan) is a running count: acted counts for it,
  dismissed against, untouched slightly against, opened slightly for, told overrides everything. Old reactions fade
  (half their weight after about two weeks), so the Coach follows a changed life instead of a past habit.
- *The bar* is one number per person. A learned ping is sent when (its worth now) times (how he responds to that
  kind) is above the bar. Every ping that is sent lifts the bar, and it sinks back over the following hours. So the
  more that was just sent, the more the next one has to be worth. A new person starts with a high bar.
- *Worth now* comes from the finding: how big the gap is and how soon it stops being true.
- *Kinds don't go dead.* A kind that has been silent a long time drifts back toward neutral, so the Coach tries it
  once more and learns from that one reaction. Dismissed again, it stays quiet for longer each time.

**Who decides what (one table, no exceptions).**

| Case | Who decides | Notes |
|---|---|---|
| He said "stop" for a kind | nobody: it is never sent | until he says otherwise; learning cannot undo it |
| He said "remind me" (a reminder he asked for) | he did: at the time he gave, or at the first good moment if he gave none | skips the bar, but lifts it for learned pings; still goes through the one door in 3.4 |
| Clearly above the bar | rules send it, rules or the Coach word it | no AI needed |
| Clearly below the bar | rules hold it | it stays in the brief |
| Near the bar, key and network there | the Coach: send now, hold or drop, plus the words | it sees the candidate, the scores, his last reactions; asked at most a few times a day, counted in his visible spend |
| Near the bar, AI slow (over 5 seconds), offline, or over budget | rules | never waits |
| Predicted asleep, workout running, or app open | the one door in 3.4 holds it | its table has the exact order, including reminders he asked for |
| Never posted (door row 1) | counts as nothing | the only case the app can truly know |

- *Sleep is a prediction with a stated confidence,* built from his own last weeks by weekday. Without a watch, or
  with late data, it falls back to the hours he actually uses Aven and to a sleep time he can set in You. The Coach
  never claims to know he is asleep; the tests check "no ping during *predicted* sleep", which is what can be known.
- *What is stored* (plain, in the Coach's database, exportable): per kind the counts and last change, the bar, every
  ping with its reason, its reaction, and what was held back. That is what answers "why did you ping me?".
- *Honest limits.* The first two weeks for a new person are a careful guess. The starting numbers are the only
  numbers in the code; they are tuned once on the made-up people in E10 and then on Omar's own first weeks. Bursts
  are made unlikely by the rising bar, not impossible by a cap; E10 reports the most pings any made-up person got in
  one day so the real figure is on the table.

### 5.4 The daily brief
Top left on Home, one or two lines, 60 characters at most (DESIGN.md section 9). Computed instantly by rules when the
app opens, so it is never blank and never waits; rewritten by the Coach when a key and network are there. It reads
the live state first (never "training done" during a workout) and never repeats a number already on the screen.

### 5.5 How it shows itself
The Coach's core reports one of six states: resting, listening, thinking, answering, acting, has-something-to-say.
The look is a skin over those states. The recommended look (a guess, not approved) is the small living dot glyph in
its glass pill from his four references; it waits on his two answers (PR #162). Because the states come first, the
look can be chosen or changed later without touching the brain.

### 5.6 Still open on the Coach (carried, not forgotten)
His six blind picks, a native Danish read, three to five human testers before friends get it, the evidence-based
knowledge base (awaiting his yes), private review of his own Coach chats (awaiting his yes).

---

## 6. Part D: friends, then one day a release

Nothing here is priced or promised as final. It is designed far enough that nothing done before it has to be redone,
and each choice below gets measured before Omar is asked to pick.

**For 3 to 5 friends (Stage 5).**
- **Getting the app on a phone.** Route A, free: a download link on GitHub (the repository is public) and an in-app
  "new version" prompt. It is not one tap: the friend has to allow installs from that source, and on Samsung phones
  possibly switch off "Auto Blocker", which blocks such installs on many Samsung set-ups. Route B: a Google Play
  developer account (25
  dollars once, roughly 175 kr, with an identity check). Its internal-testing channel installs and updates like a
  store app for up to 100 invited people, without the 14-day test a public release needs (set-up and processing
  still take some time).
- **Getting the watch app on a friend's watch.** Only route B is realistic; without Play it needs a developer setting
  and a computer. So: phone-only friends can start on route A; the first friend who wants the watch app is the moment
  for route B. A route is only offered to friends after it has passed both a clean install and an update over an
  existing install, on a phone that is not Omar's.
- **Installing outside the store is getting stricter.** Google is rolling out a rule, country by country from late
  2026 and wider from 2027, that app makers be verified even for installs outside Play. A Play account helps, but
  having one does not by itself register an app that is handed out from the PC; there is a free small-scale tier.
  Checked again at Stage 5 for Denmark and for the exact app id, key and route chosen.
- **Updates without a cable.** Screens and logic can update over the internet (Expo's update service; free at this
  size as far as its public terms go, re-checked then). Limits, stated now: it cannot change native code or the data
  format, each update names the native version it needs, and it can fall back if a new version crashes on start but
  it cannot undo a mistake that already changed saved data. That is why data-format changes ride only on full
  installs (3.5).
- **Trying things before they reach his real app.** "Aven Beta" is a second app with its own app id and its own
  storage, next to the real one, as in old Aven. New builds go there first; the real app changes only after his yes.
- **A Coach for friends.** Asking a friend to make an AI key is a wall. Choices: (a) own key; (b) a tiny relay that
  holds Omar's key; (c) the phone's built-in AI (free and private, but only on the newest phones, weaker, with
  usage limits, Danish unproven). **Recommended: (b), and the app works fully without AI for anyone who prefers
  that.** This
  is the one place a small server is truly needed, and it is Omar's call at that stage. What (b) must pass before any
  friend uses it (these are gates, section 13): an invite code per friend that can be switched off; a spending limit
  per friend enforced *on the
  relay*, not in the app; a written line on what the relay, its host's logs and the AI company keep (the relay itself
  is built to keep nothing but counts); and a price worked out from measured use, including background calls and
  retries. A first guess, to be replaced by the measurement: five friends at 30 everyday replies a day is about 10 kr
  a month on the everyday model; big questions cost more and count against the limit.
- **Two build settings, written down before Stage 1:** "from the PC" and "for Play". They differ in the exact-alarm
  permission (automatic against asked-for) and in what is declared for the workout service, and the sheet says which
  gym features remain if either is refused.
- **Before any Play track is offered:** the workout service's declared use and the health-data declarations are
  reviewed against Play's rules (Android accepting something on the phone is not Play accepting it); if Play does not
  accept the service, the Play build ships without the lock-screen service until that is resolved. The signing
  decision of 3.5 is made before the first upload, with the key Play will sign with and the matching phone and watch
  ids written down. The thing tested is the file Play actually delivers, both variants inspected: a clean install, an
  update over a PC-installed build, starting a workout, exact alarms refused, and the phone and watch finding each
  other. If the same-id route fails, the other route is a new phone-and-watch pair with its own id and a tested
  import, not a change to the listing. If the Play build has to ship without the workout service, this is what it
  does, and the
  listing says so: the workout is run on the phone's screen while the app is open; no workout controls on the lock
  screen and none through a mirrored notification; the rest-over signal only while the app is on screen; the watch
  app as a remote only while the phone app is open, and only if that exact build passed its test. For every build that
  is actually
  delivered (from the PC, from Play with the service, from Play without it), one written sheet says what works
  in each of five situations: phone open, phone locked, mirrored notification on the watch, the watch app, and
  exact alarms refused. Friends get the sheet for the build they have.
- **Rights to what is in the box.** Before anything is handed to anyone: a real check of the terms for the Danish
  food data (DTU: attribution), Open Food Facts (its database licence has share-alike duties), the Places photographs
  and the font. A credits page is part of it, not all of it. Anything that fails the check is replaced first.
- **What friends must not hit:** anything tied to Omar, English-only text, a missing credit, a permission asked
  without a reason.

**A public release (not planned now, listed so nothing surprises later).** A newer personal Play account (the kind
Omar would open) must run a closed test with at least 12 testers for 14 days running before it can *apply* for a
public release; older and organisation accounts are not held to that. Also needed: a
privacy policy page, declarations for health data and for the workout service, and a data-safety form. On exact
alarms: the Play build asks the user for the access (`SCHEDULE_EXACT_ALARM`); the automatic permission
(`USE_EXACT_ALARM`) is the restricted one that needs Play's approval, and is used only in the PC build. Accounts, sync
between phones and paid
plans are where a real server and real costs begin. iPhone needs Apple's 99 dollars a year and an iPhone to test on
(builds can be made in the cloud). None of that is
designed here, on purpose.

---

## 7. Part E: the order, what runs side by side, what ends on his phone

Four tracks. They meet at the contracts in section 2: the command list, the journal and the snapshot.

- **Track L, the look:** home yes, kit, one-pass remake. Gated by Omar's viewings.
- **Track N, native core:** key, workout service, health data, background work, backup. Not gated by the look.
- **Track C, Coach and contracts (cloud):** the command list, Coach action batches, the notice decision with its
  made-up people, the brief, streaming.
- **Track P, pure maths (cloud):** ports of stats, goals, scores, recovery, weekly review, each with tests.

**Stage 0 is a proving sprint, not a build.** The first outside review said it plainly: this plan is ready for a
focused proof of the risky native parts, not yet for building the whole app from. So that is the first stage, and the
later stages only start on what it proves.

| Stage | What gets done | Ends on his phone as | Needs from Omar |
|---|---|---|---|
| **0. Prove the risky parts** | Three checkpoints, below. Contracts drafted then signed off, build settings pinned, the final app id and private key, the lock-screen proofs (S1a to S1e and V1), the move and the way back (E8a, E8c), the backup round trips (E9a, E9c), the health-type service accepted. Ends with a verdict: locked workout approved, or phone-open only. | a few hours with the phone on the desk while scripts run; later, separately, the move | yes on this plan; the phone on the desk for an afternoon (nothing for him to do), five minutes with it in his hand (V1), and a yes before the move |
| **1. Gym with the phone locked** | Workout service, lock-screen timer, Done, +30, Skip, Change, chime, wrist mirroring, status row | one normal workout with the phone locked | train as usual; say how it felt |
| **1b. The watch app (his ask)** | Step 2 of 3.3: set, weight and reps, rest timer, Done and adjust on the wrist | a workout run from the wrist | the watch on Wi-Fi debugging once |
| **2. Your body's data flows in** | Health Connect reader, the facts table filled (P3), summaries, write-back, cloud backup, real numbers for Health | waking up to last night's sleep in Aven | grant Health Connect once |
| **3. The remake** | Viewing 1 home, Viewing 2 kit and two screens, Viewing 3 whole app (onboarding and settings screens included) | the new app, three looks | three verdicts |
| **4. The Coach on its own** | notices, the Coach's own brief, action batches 1 to 3, streaming, voice in, Coach look | a Coach that speaks up and can run the gym by voice | thumbs on pings; Coach look answers |
| **5. Friends** | friend-proofing (nothing tied to Omar), Danish, updates over the internet, Beta app, relay, rights check, credits | a friend installs it | Play account and relay: yes or no |
| **6. Later** | what is left of 3.8, Coach action batch 4, watch step 3, widget and shortcuts if not earlier, release work | | |

How they overlap: Stages 0, 1 and 2 are Track N. Stage 1b is its own session and starts when Stage 1's journal
works on his phone. Stage 3 follows his verdicts and does not wait for N. Tracks C and P run throughout, but only on
inputs that are fixed (the contracts first). Stage 4 starts when the kit exists and data flows. If the look takes
long, Stages 1 to 2 still reach his phone with a plain temporary status page, so nothing waits on taste.

**Where each cross-stage item lives (so nothing is built twice or forgotten).** Onboarding and settings *screens*:
Stage 3, in the one pass. Making them right for someone who is not Omar, and Danish: Stage 5. The status row: a plain
version in Stage 1, its kit version in Stage 3. The Coach's ping settings in You: Stage 4 on a Stage 3 screen.

**Stage 0 in three checkpoints.** Each gate ends as *pass*, *fallback* (its stated fallback is now the plan) or
*blocked* (stop and tell Omar), and says what it unlocks.
1. *Ground.* The starting point is `claude/project-thread-uqsbg8` in `omaralawi1000-netizen/Overall-fitness-` at
   commit `4f7b33142b9a6c317a0c0d11386b93612ae4f642`; if that cannot be fetched and built, that is the first stop.
   The exact commit anyone can fetch, the build that is on his phone today with its certificate and where
   it stores each thing, the tool versions checked against Expo's supported list, who owns the native build and the
   one command that repeats it, a signed build that installs, and the three contracts drafted from section 2.
   If Expo does not support the
   versions as they stand, a supported set is pinned and the clean signed build repeated before any contract is
   drafted against it. Written down with every proof: the build command, the lock file, the app id, the
   certificate's fingerprint and the phone's exact software. Unlocks: checkpoint 2. Until the contracts are signed
   off, other threads only get throwaway examples.
2. *Rehearsals, no phone.* On throwaway installs, on an emulator image of the phone's own Android version
   (checkpoint 1's emulator was Android 15; the right image is a download of about 1.5 GB): S1a, S1b, S1c, E8a,
   E8c, E9a, E9c. The contracts are corrected
   by what was learned and signed off as runnable examples (commands, journal, snapshot, including an old revision,
   a blocked line and an app-open during a background save). Unlocks: shared building against the contracts, and
   the phone visits.
3. *His phone, two separate visits.* First the device proofs: S1d by script with the phone on the desk; the
   Samsung's own ways of stopping an app (S1b) on the phone itself; **S1e,** six unplugged rests in a row run over
   Wi-Fi with nobody touching it; and **V1,** his own check: unplugged, locked, in his hand, about five minutes, tap
   Done on the real notification, see the next
   rest, hear and feel the rest-over. Then, only if he says go, the move (P7).
   Unlocks: Stage 1 as "locked workout approved" or as "phone-open only" (section 13). The move unlocks everything
   installed after it. If it fails, the old app stays his app at its last good build, the final app exists only as
   a test copy with made-up data (never a second place he logs into), and the move is fixed and repeated before
   Stage 1 reaches him.

**Stage 0 log.** Checkpoint 1, 6 Dec 22:20: versions pinned, one repeatable signed build command, signed builds
installed on an emulator, contract drafts in PR #165. Open: reading the build on his phone (waits for his yes),
and the fixed `verify-native` check not yet seen green. Write-up: `docs/native-app.md`, "Stage 0, checkpoint 1",
on branch `claude/project-thread-dch17p`. Checkpoint 2 not started.

**Next sprint (one focus).** Stage 0. Deliverable: the proofs in its row, written up with evidence. Success: its
gates in section 9 are each pass or fallback, none blocked, and the contracts are signed off. Size: one workstream in
three sittings, one per checkpoint. Review: after each checkpoint's write-up. What it pushes out: everything else on
Track N waits for it, on purpose; the look, the Coach and the maths
keep moving in the cloud.

---

## 8. Sessions or threads: the answer

Omar's observation is right, and here is why. A long independent session on his PC keeps one head on the whole job:
one taste, no hand-offs that lose detail, and it has the real build tools, the emulator and (when lent) the phone.
Parallel threads each solve their part well and leave seams between them, which is exactly what he saw on 6 Dec.
The cost of one long session: it can drift with nobody checking, and it loses detail when its memory fills. Both are
handled the same way: the work is cut at natural checkpoints, each ending in a commit, a written state and a gate.

| Piece | How to run it | Why |
|---|---|---|
| **Native core** (Stages 0, 1, 2) | one workstream on the PC, strictly one sitting after another: Stage 0's three checkpoints, then the workout, then health and backup | every part touches the same Android setup, build and device tests; split across threads they would fight over the build and the phone. Three sessions, not one marathon, so each starts fresh from a written state |
| **Remake every screen** (Stage 3, kit and one pass) | one builder on the PC, after his yes on the home; a checkpoint after the kit and after each screen | one taste; needs the emulator and phone builds; the style check keeps it honest |
| **Watch app** (Stage 1b) | its own session on the PC | separate small app, needs his watch connected |
| The look (home lock, DESIGN.md, Coach look) | cloud threads, as now | the design tools only load in the cloud; small, visual, back-and-forth with him |
| The contracts (command list, journal, snapshot) | one cloud thread that owns them | both sides build against them; one owner, sign-off from the native session and the Coach thread before anyone builds on them |
| Coach brain, notices, exam | cloud threads | tested without a phone; the AI keys work there |
| Pure maths ports | cloud threads, can be several | each is a file with tests; started only once its inputs are fixed |
| Friends relay | one small cloud thread, at Stage 5 | tiny and separate |

So: **yes, make sessions on the PC for the native core, the remake and the watch app.** Start the native core's
first session when this plan is approved. Start the remake when the home has his yes.

Rules so PC sessions do not trip over each other: separate work folders and separate build folders, the emulator by
default, the phone only when Omar lends it and to one session at a time, and one owner of the Android setup files
(the native core) with the others asking for changes rather than editing them. One heavy build at a time: a
full-speed build beside three emulators ran the PC out of memory, so the build script is held to four workers.

What each session is handed: its section of this plan as the brief, the signed-off contracts, `docs/DESIGN.md` once
approved, the list the remake has to beat, and the gates it must pass. No look is described to the remake session
beyond DESIGN.md and his own words.

**Model for each (his rule: build threads on high, look-defining on extra high).** Kit: the strongest setting.
Screens and native core: Opus on high. Maths ports: Sonnet on high. Anything touching his data: Opus.

---

## 9. How it is proven

**Two different kinds of yes.** A test passing proves the thing works. It does not prove Omar likes it. For the look
and the feel, his own yes on his phone is the gate; an AI judge's 9 is only the bar for being allowed to show him.

**Without Omar's hands (the default).**
1. Logic tests in `npm run verify` for everything that is logic: journal, snapshot, health summaries, the notice
   decision with its made-up people.
2. Android tests in the cloud: the repository is public, so GitHub can run builds, Kotlin tests and emulator
   scripts on every change at no cost. The build stops depending on his PC being on.
3. Emulator scripts: idle mode, kill, swipe away, restart, permissions withdrawn, battery saver, clock changes,
   Health Connect test data.
4. **The app keeps its own log.** For every rest: when the timer fired and when sound and vibration were requested.
   Every background run and health read with its time. A status row in You shows it in plain words ("Rest signals:
   on time, 42 of 42", "Watch data: 25 min old"), with the app and Android version. His normal use becomes the test.
   What the log cannot know (did he hear it, did the wrist buzz) is asked once, after the workout.
5. Outside review: GPT and Codex on every plan and every important change, scores shown, disagreements told.

**The gates.** Each has a build, a setup, a pass mark, the evidence kept, and what happens if it fails.

| Gate | On what | Setup | Pass | Evidence | If it fails |
|---|---|---|---|---|---|
| S1a | real signed build | lock; make sure no JavaScript is running; tap the real notification's Done; then tap a button kept from an earlier state | set saved by the core; notification shows the next rest; the old button is refused | journal, system log | the lock-screen Done is redesigned and S1a run again; if it still fails, the verdict is "phone-open only" (Omar's to accept) |
| S1b | same, then the Samsung-only cases on his phone | mid-rest, each on its own, noting exactly which screen and button was used: swipe away from recent apps; kill for memory; stop from Samsung's active-apps list; force-stop | per case, what really happens: does the service and its notification return, by which path, how fast | system log, timings | per case: where it does not return, the promise is "progress saved, back when you open Aven" |
| S1c | same | kill at each hand-over: after start, after a tap, while an edit is prepared, after an edit is saved, after finish; and around a rest: before and after the alarm is set, the line saved, the notification updated, and on both sides of asking Android to alert; then look once *without* reopening and once after | history holds each thing exactly once, in order; nothing left locked. Before an alarm has fired: the saved rest still has an armed alarm at every cut. After an alarm has fired but before "rest over, alert owed" was saved: the next time the app is allowed in, it finds the run-out rest and applies the ask-again-or-stay-quiet rule; whether the app came back unaided is recorded, not promised. Around asking Android to alert, the written expected result per cut: one "rest over" record, never two; cut before the ask and back inside the retry window with the alert still owed: it asks once; back outside the window: no late chime, the rest shows as over; cut after the ask was recorded: no second ask; cut after Android was asked but before that was recorded: inside the window one more ask is expected and a second chime is accepted, outside it none, and in both exactly one "rest over" record. "Still has an armed alarm" applies to the two alarm methods; in keep-awake mode the timer dies with the app, so the expected result is "rest shown as over when the app is next let in", with no timing promised. Also: exact-alarm access withdrawn during an armed rest, on the build that asks for that access (pass: the app says the mode changed; the rest is over at its time if the app is alive, otherwise shown as over on the way back in) | journal and engine log | a block, not a fallback: nothing that uses the native core is installed for real use, locked or phone-open, until S1c passes |
| V1 | his phone, unplugged, locked, in his hand, no JavaScript running (shown by the native log, not assumed from a dark screen) | start a test workout; tap Done on the real notification; wait out one rest | the next rest appears; he hears the chime and feels the buzz at its end | his word plus the log | verdict is "phone-open only" until it passes |
| S1e | his phone, **unplugged** (the scripts reach it over Wi-Fi), screen off, the same signed build, the chosen wake method, ordinary notification, no JavaScript running | six rests in a row, unattended: the run is started on the phone and nothing talks to it until it is over; the log is collected afterwards | every rest-over within 2 seconds by the app's own log, measured at the moment the alert was requested, not when the alarm fired | the app's log with the phone's software version | verdict is "phone-open only" |
| S1d | his phone, on the desk, run by script (plugged in or not is noted, because it can change how the phone sleeps; this gate picks the wake method, S1e and V1 decide the verdict) | six rests in a row of 60 to 120 seconds, screen off; repeated for each wake method (allow-while-idle alarm, alarm-clock alarm, keep-awake timer) under normal lock, forced idle, and exact alarms not allowed (combinations that cannot exist are marked not applicable); plus one rest after 30 untouched minutes | per method and condition: every signal within 2 seconds, yes or no; scheduled time, wake time and alert-request time logged separately | the app's log | each method is approved on its own; timing is promised only where it passed; an alarm-clock pass alone is a fallback to weigh, not an automatic choice; if none passes under normal lock, the verdict is "phone-open only" (section 13) |
| E8a | throwaway install | the real chain: today's build with realistic made-up data, the same-id update that adds the fuller export, file out, final app in | counts and contents equal, Coach conversation included | both exports compared | if the in-between update cannot install: list what can and cannot move, ask Omar; or rotation (E8b) |
| E8b | throwaway install | only if rotation becomes the plan: key rotation over the old build | data intact; old key no longer accepted | system log, export | stay on the move (E8a) |
| E8c | throwaway install | additive data-format change, then the recovery build over it; separately, restore the pre-change file. Run again for every data-format change that ships | recovery build opens, reads and writes the data with nothing lost; restore works, loss limited to entries after the file | exports compared | that data-format change does not ship |
| E9a | throwaway install | today's backup file: out, clean install, in | everything today's file holds is back | exports compared | fix before any native update reaches him |
| E9c | throwaway install: the exact build on his phone, then the export-only update | the expanded backup file: out, clean install, in; a save arriving mid-export; an export interrupted; plus a recovery file with a deliberately blocked journal line | everything on the written list (records, Coach conversation, memory, ping history, settings, photo files) is back, compared item by item; the blocked line replays | exports compared | the move (P7) does not happen until this passes |
| P7 | his phone | after E8a and E9c; no workout running; fresh backup file; the rehearsed move; old app left installed | all data in the new app, compared by counts and contents; he has looked | comparison report plus his eyes | the old app is untouched and stays the app he uses; fix and repeat |
| P1 | his phone, on the exact Android and One UI version read off it | start a test workout, lock | timer on the lock screen; for each button: works locked, needs unlock, or missing; promoted as Live Update yes or no; in the Now Bar yes or no | screenshots | normal notification is the fallback; buttons that need an unlock are moved or dropped |
| P2 | his phone | one normal workout, phone locked, music on | every rest where the app was alive: sound and vibration *requested* within 2 seconds of the rest's end (the request time, as in S1e, not just the timer firing); no lost or doubled set; he says he heard and felt it | the app's log, his word | per failed rest the log says why (killed, idle, denied); fix that path |
| P5a | his watch | during P2 | what arrives on the wrist: buzz, Done, countdown, each yes or no | his word or a photo | the watch app (1b) covers it |
| P3 | his phone | three normal days | the facts table in 3.2 filled: which records, how late | the app's log | the Health tab shows only what really arrives, with its age |
| P4a | his phone | Aven writes one weight, one meal, one water, one workout; then edits and deletes each; once with the app killed during a call | each write, edit and delete is found by read-back in Health Connect exactly as Aven holds it; no echo comes back as a new entry | the reader's log | must pass per kind: a kind that fails is not written to Health Connect at all |
| P4b | his phone | the same entries, looked up in Samsung Health | shown yes or no, per kind: an observation, not a pass mark | screenshots | words stay "written to Health Connect"; echo rule tightened |
| P6a | his phone, Stage 2 | a test record with a known time put into Health Connect, five ordinary tries over three days; forced cases separately | test brief and test notice at the door within an hour of the record going in, four of five | the app's log | ask for the battery setting once and repeat; else the fallback in 3.4 |
| P6b | his phone, Stage 4 | the same with a real Coach candidate through the real decision and delivery | the same mark | the app's log | the fallback in 3.4: no fresh Coach decisions while closed |
| P5b | his watch, controls | one workout with the watch app; walking away from the phone once; a tap after the watch has slept past its ticket | with the phone in reach: every wrist Done is confirmed and the set is in the phone's core and then in history, and at least two changes of weight and of reps on the wrist followed by Done end up in history with exactly those values (a watch that only refuses does not pass). With the link cut or the ticket stale: every wrist tap confirmed, refused or shown as not confirmed, none carried out late; waking the watch fetches a fresh state before Done works; the timer corrects itself on return | both logs | step 1 (the mirrored notification) if P5a passed, else the phone's own controls |
| P5c | his watch, wrist alert | the same workout; once with the link cut in the last seconds of a rest; once with the watch screen off and the watch app killed mid-rest | measured: the watch asked for its buzz within a second of the phone's rest-end *after* adding the clock uncertainty of the round trip (a result that only passes if the uncertainty is ignored is a fail); logged per case as link lost, screen off or app killed, each judged on its own; felt: he says the buzz came, each time | both logs; separately his word | the watch app ships as remote and display and does not make its own rest-over buzz; the phone keeps alerting (it does anyway); no setting to quieten the phone |
| P8 | his phone | five spoken lines in a gym, Danish and English | sets and foods understood; says whether it worked on the phone or over the network | transcript | typed and tapped logging is always there; cloud transcription with a key as a setting |
| P9 | his phone | Viewing 1, the home, then the heaviest glass screen | he feels it is smooth; the app's own frame log of that heaviest screen is kept either way and names where, if he feels a stutter | his word first, then the log | the DESIGN.md fallback: same glass without live blur on that surface |

Emulator and cloud tests named in this plan: E1 core and journal, E2 engine side, E3 device scripts, E4 and E5 health
reader, E6 watch link, E7 a replayed week, E8a to E8c the move and the way back, E9a to E9c backups, E10 notice
decision, E11 kit style check, E12 picture tests. S1a to S1e and V1 are the Stage 0 proofs on a real build.

---

## 10. Questions for Omar (each has a default, nothing waits)

Asked one at a time in the thread, not all at once.
1. **The watch: answered 6 Dec.** Rest timer, Done, and adjusting weight on the wrist, with the notification as the
   fallback. That is step 1 inside Stage 1 and the watch app as Stage 1b (section 3.3).
2. **Viewing 1:** his yes or no on home concept 11 on the phone. Default: none, the look is his.
3. **Later, at Stage 5:** the Play account (25 dollars once) and the friends relay. Default: free link first; relay
   yes once it has been measured.
4. **Later, at Stage 4:** a spoken cue in his headphones when rest is over. Default: off, one switch.
5. **Later, only if he wants it:** live heart rate from the watch (step 3 of 3.3). Default: not built; Samsung
   Health keeps tracking it and Aven reads it after.

---

## 11. Costs

- **Money now: none.** Later, his choice: Play account 25 dollars once; friends' AI, a first guess of about 10 kr a
  month for five friends, replaced by a measured figure before he decides; iPhone one day needs Apple's 99 dollars
  a year and an iPhone to test on.
- **His time:** three verdicts on the look, the phone on the desk for an afternoon in Stage 0 (nothing to do but
  one look) and then for installs,
  one normal workout and a word on how it felt, a few screenshots, granting Health Connect once, the watch on Wi-Fi
  debugging once.
- **Claude usage:** the PC sessions are the big spend. Each works in steps that end in a commit, so a usage limit
  loses nothing and he can stop after any step.
- **Upkeep:** Android changes every year (this year: Live Updates, health permissions). The thin native layer and
  the self-measuring status row are what keep that cheap: when something breaks, the app says what.
- **What leaves the phone:** with a key, each Coach question sends the AI a summary of his data; barcode lookups send
  the barcode; Android's backup stores an encrypted copy in his Google account; the update check. Nothing else.

---

## 12. Score and outside check

**My own score: 8.5 out of 10, as a plan to start from.** Why not higher:
1. **The biggest weakness: the two things Omar will feel first cannot be known from paper.** Whether the rest signal
   comes on time on his locked Samsung, and whether his wrist buzzes. The plan does not promise them. It names the
   tests that settle them and what he gets if they fail (below).
2. Part B is a way of working, not a look. The look is still his to choose, and two home looks were rejected today.
3. The Coach's notice numbers (how fast scores fade, where the bar starts) are first guesses until E10 and a real week.
4. It is long. A builder has to work from section 13's checklist, not from memory of the prose.

**Outside score: 8.9 out of 10, twice in a row.** GPT (`gpt-6.2-sol`), sent the plan blind with names removed, told
to be harsh and to give no credit for claims. It is below the 9 Omar asked for and is reported as 8.9.

| Round | Score | What it said was wrong (short) | What changed |
|---|---|---|---|
| 1 | 5.6 | the running workout had two owners; Android behaviour promised that cannot be guaranteed; the key move could strand his data; proofs measured intent, not result | the spine of section 2 (one owner, journal, promise table); the gates of section 9 |
| 2 | 7.2 | still two parties deciding a set; proof of one happy tap; key move, way back and Play are three proofs; background work was one sentence | the core decides, the engine records; S1 gates; 3.5 split in three; 3.4 written out |
| 3 | 7.7 | the timer test could pass without a gym-like run; crash hole in a screen edit; the door would block the gym alert; watch mixed up "no reply" and "nothing happened" | S1d conditions; prepared edits; workout alerts outside the door; three ends for a wrist tap |
| 4 | 8.1 | Stage 0 could report success without the core experience; alarm not crash-safe; rehearsal skipped the hardest hop of the move | the two verdicts; alarm tickets; the export-only update in the chain; P6 split by stage |
| 5 | 8.4 | alarm order on +30; backup contract contradicted itself; notice claims against delivery; Play fallback not a route | arm-beside-then-cancel; recovery file; claim and post in one step; two build sheets |
| 6 | 8.7 | rest-over alert hole after a consumed alarm; verdict mixed plugged and unplugged tests; export not one consistent moment | "alert owed" state; S1e and V1; export cut-off; fallback gates into section 13 |
| 7 | 8.8 | snapshot looked like a second owner of the live workout; reminder could count as delivered unseen; wrist gate not measurable | native core as only live source; owed-until-drawn; P5c; the fallback table |
| 8 | 8.9 | expected results at a few crash points; reminder cancel; Health Connect after a restart; the app-id move as Health Connect sees it; one outcome per gate | all applied (S1c, revisions, restart contract, 3.2 identity note, P4a and P4b, section 13 rows) |
| 9 | 8.9 | a cancel could lose to an old alarm; one missing S1c cut; a write landing after the first repair read; cloud backup on before it is proven; totals for kinds Aven writes; the no-service Play build | all applied, **not sent back for another score** |

Round 9 by part: order and sessions 9.4, remake process 9.3, watch 9.0, backup and signing 9.0, proof system 8.9,
backend 8.8, workout service 8.8, Coach 8.8, friends and release 8.8, health data 8.7, background and notices 8.4.
Its verdict, word for word: "Ready to approve Stage 0, with strong gates and fallbacks for the work that follows; not
quite a 9 because a few of those gates still don't cover the failure they claim to settle." It also said the rest is
"paper fixes; none requires building before approval."

**Why the reviewing stopped at 8.9.** Rounds 7, 8 and 9 moved the score by 0.1, 0.1 and 0. Each round finds one more
layer of crash cases; that does not end, and it stopped changing what gets built first. The round 9 fixes are in the
text above but nobody outside has scored them. The honest number is 8.9.

**Where the reviewer disagreed with Omar's decisions.** Round 1: it would set a narrow boundary for consequential
food and training advice before friends use the app, rather than wait for something to go wrong. Round 2: it would
give a future public Coach fixed limits on interrupting and extra care on high-stakes health advice. Neither was
added: his standing rule is no safety rules unless something broke in real use, and the Coach decides how often it
speaks. It said neither lowered its score. Rounds 3 to 9: no disagreement.

**What only his phone and watch can settle, and by which test.**

| Question | Test | If it fails |
|---|---|---|
| Does Done work from the lock screen with the app dead? | S1a, then V1 in his hand | phone-open workout only |
| Does the rest signal come within 2 seconds on a locked, unplugged phone? | S1d picks the wake method, S1e six rests in a row, P2 one real workout | phone-open workout only, or the mode that passed |
| What does Samsung do when the app is swiped away or stopped? | S1b | "progress saved, back when you open Aven" for that case |
| Does the timer show on the lock screen and in the Now Bar? | P1 | an ordinary notification with the same buttons |
| Does his watch show the notification with Done? | P5a | the watch app (1b) covers it |
| Do wrist taps always end as confirmed, refused or not confirmed? | P5b | the watch app is not shipped |
| Does the wrist buzz arrive on time? | P5c | the phone keeps alerting; the watch is remote and display |
| Which watch data really arrives, and how late? | P3, three normal days | only what arrives is shown |
| Does his data survive the move to the final app? | E8a and E9c rehearsed, then P7 | the old app stays his app |
| Can the Coach think while the app is closed? | P6a, P6b | it refreshes when opened |
| Is the remade app smooth? | P9, his feel first | the same glass without live blur |

**Cost of the outside review.** Nine GPT calls, about 235,000 tokens (word pieces) in and 25,000 out, which at the
listed
price (2 dollars per million in, 10 out) is about 0.72 dollars, roughly 5 kr.

**Codex.** Reviewed the pull request this plan is in (#163). First pass: four findings, all taken. P2 now measures
when the alert was requested, not only that the timer fired; P5b needs working wrist commands, not only safe
refusals; the people-judging-the-Coach step of 5.6 is in the Stage 5 checklist; and the separate-id Play route has
a rule and a rehearsal for Health Connect records written under the old id. Later passes are in the pull request.

**History.** The first version of this plan (features and backend only) is in the git history of
`docs/FEATURES-PLAN.md`: 7 from me, 6 from GPT.

---

## 13. Owners, ways back, and what people are told

**This is the one binding checklist.** A stage is done only when every line passes or has triggered its stated
fallback. Where another section says something looser, this table wins.

| Stage | Done when |
|---|---|
| 0 | every gate is pass or fallback, none blocked. Checkpoint 1: commit and tool versions pinned in `docs/native-app.md` with the official pages they were checked against, the installed build's certificate, id and backup settings read off the phone's copy, signed build installs, contracts drafted. Checkpoint 2: S1a, S1b, S1c, E8a, E8c, E9a, E9c; contracts signed off by the native session and the Coach thread. Checkpoint 3: S1d, S1b's Samsung cases, P1 and V1 on his phone, ending in one of two written verdicts. **Locked workout approved** needs all of: S1e passed (six unplugged rests in the mode that will ship); V1 passed (his own check of the real Done, the sound and the buzz); a usable ordinary notification; S1c's ordered recovery. Otherwise **phone-open workout only**, and Stage 1 goes ahead on that smaller promise only if Omar accepts it. Then P7 **passed** (not merely run); until it has, the old app stays his app at its last good build and Stage 1 does not reach him |
| 1, if locked workout approved | the two build settings sheets written; E1, E2, E3 pass in the cloud; P2 (log plus his word) and P5a; the status row shows the log |
| 1, if phone-open only | the same sheets and E1, E2; one normal workout with the app open: no lost or doubled set, rest signals on time while the screen is on, his word; locked-phone items are listed as open, not passed |
| 1b | E6 passes; P5b (controls) passes, or 1b closes as not shipped (table below); P5c (wrist alert) passes or has set its fallback |
| 2 | E4, E5 pass (including rebuild-beside-then-swap and the first-read hand-over); E9b passes or has set its fallback; the facts table in 3.2 filled from P3; P4a for weight, meal, water and workout separately (P4b noted); P6a; the six written facts for each kind switched on; each kind of data switched on only if it arrived |
| 3 | E11 and E12 pass; the full workout, the full food day, refused permissions, largest text, screen reader and Back all pass on the emulator with real storage and real commands, not the screens' made-up data; no item on the remake list is still true; judges at 9; **his yes at each of the three viewings**; P9; onboarding and settings screens exist |
| 4 | E7 and E10 pass (E10 against its written expected decisions); P6b; action batches 1, 2 and 3 each pass the per-action marks on two models; a week of his own thumbs reviewed; P8; the Coach look chosen by him |
| 5 | each route offered: a clean install and an update over an install, on a phone that is not his; if the relay is chosen: an invite switched off stops working, the spending limit holds on the relay itself, and what it keeps matches what friends are told; a friend installs, sets up and logs a day with no help; before the first friend gets the Coach, what 5.6 carries is done or changed by Omar in his own words: his six blind picks and the three to five human testers; Danish read by a Dane; rights check done; if Play is used, before any friend is invited: the signing set-up written down before the first upload; on an internal track with nobody else on it, the files Play delivers for phone and watch pass a clean install, an update over the PC-installed builds, pairing, and a workout with exact alarms refused; the service's declared use reviewed against Play's rules; if the same-id route fails, the separate-id pair and its import are proven first, including the rehearsal with existing Health Connect writes (3.5) |
| 6 | per item, when it is taken up: Coach action batch 4, watch step 3, widget, shortcuts, the rest of 3.8, release work |

**When a gate ends in its fallback, this is what follows.** Each reduced scope is Omar's to accept; nobody else
signs it off.

| If | Then |
|---|---|
| Stage 0 verdict is "phone-open only" | Stage 1 ships on the smaller promise. The watch app (1b) goes ahead only as a display and remote while the phone app is open, after its own proof of exactly that; wrist control of a locked phone waits for the locked verdict |
| P7 has not passed | nothing after Stage 0 is installed for real use; the move is fixed and repeated |
| P5a fails (nothing mirrored to the wrist) | Stage 1 is still done; the wrist waits for 1b |
| P5b fails (wrist controls) | 1b closes as "not shipped": mirroring if P5a passed, else the phone's controls. It is not counted as a passed watch build |
| P5c fails (wrist alert) | 1b ships as remote and display with the watch's own rest-over buzz switched off; the phone keeps alerting |
| S1a still fails after its redesign | the verdict is "phone-open only"; lock-screen Done is listed as not available |
| S1c fails (history not exactly once, in order) | a block: no build that uses the native core reaches him, on any promise, until it passes |
| E9b fails or is never proven on a real device | Android's cloud backup is not offered as a safety net; the backup file with its automatic copies is the one backup, and he is told so |
| P4a fails for a kind | Aven does not write that kind to Health Connect; reading is unaffected |
| A kind of health data never arrives (P3) | only what depends on that kind is switched off; the rest of Stage 2 and Stage 4 go on |
| P6a or P6b misses its target | Stage 2 and Stage 4 close on "refreshes when opened"; fresh Coach decisions while closed are listed as not available |
| Play does not accept the service or the signing route | section 6's stated fallbacks; friends are not invited before one route has passed |

**One owner per shared thing.** The command list, the journal and snapshot formats: the contracts thread; others ask,
nobody else edits. The Android setup files: the native core. The kit: the remake builder. DESIGN.md: changes only by
proposal to Omar. Merges into the shared branch: the assembler thread, as today.

**Ways back.**
- *The move goes wrong:* the old app is still installed and untouched at its last good build; he stays on it until
  the move passes. He is never left logging into two apps.
- *A bad native build:* the recovery build (last good code, higher number), which can read the data because format
  changes are additive. Under that: the backup file the app wrote before the change, at the cost of what was
  entered after it.
- *A bad update over the internet:* the last good version is published again. If the bad one already changed saved
  data wrongly, Undo and the backup file are the repair, which is why updates over the internet are never allowed to
  change the data format.
- *The health store goes wrong:* rebuild the readable part beside it, compare, swap. Older summaries that can no
  longer be re-read are kept and marked, never wiped (3.2).
- *A ping misfires:* every ping is stored with its reason; one switch in You turns all pings off.

**What each person is told before data leaves the phone.** Before the first use of the Coach with AI, one screen: a
summary of your data goes to the AI company to answer; this also happens when the Coach thinks in the background;
photos or links you share to the Coach are sent too; the app works without all of it. If voice uses the network
(Android's speech recognition may, depending on the phone and language; cloud transcription always does), it says so
where voice is switched on. For friends on the relay: the same, plus what the relay keeps. Asked once, changeable in
You.

**Versions.** The plan was written against what the assembled branch uses today (Expo SDK 58, React Native 0.88.1,
Reanimated 4.7.1 in `src/native/package.json`) and Android 16 on One UI 8.5. That is a starting point, not a
compatibility proof. Checkpoint 1 pinned the set against Expo's list (one change: the worklets package to 0.13.0).
The notes disagree on his phone's Android version (16 with One UI 8.5, or 17); the phone read settles it, the
gates then name the real one, and the rehearsals run on an emulator of that version. Stage 0 names the exact commit,
checks it against Expo's supported list, and pins the lock file,
the build settings and the phone's exact software into
`docs/native-app.md`; every proof is valid for those and is run again when one changes.

---

## Sources (checked 6 Dec 2026)

Android developer documentation: foreground service types, Live Updates, exact alarms, Health Connect (background
reads, history, changes), Auto Backup, Wear OS Health Services (ExerciseClient, 5-second heart-rate batching), Wear
Data Layer, `apksigner` key rotation, ML Kit GenAI device list. Samsung: Samsung Health and Health Connect, Samsung
Health Data SDK terms, One UI 8 and 8.5 Now Bar with Live Updates. Google Play Console help: testing requirements for
new personal accounts. Android Developers Blog: developer verification timeline. Expo: updates, background tasks.
