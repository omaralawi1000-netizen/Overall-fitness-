# How every feature gets better (9 Dec 2026)

**Status: PROPOSED. Nothing here is built, approved or merged.** Only Stage 0 of the master plan is approved
(`docs/MASTER-PLAN.md`, PR #163). This is a list Omar picks from. Looks are his: what a screen, notification or watch
face shows and how it is arranged is his call within what Android allows; ideas here say what things *do*, and every
look question is listed in section 13.

Omar, 9 Dec: "if features can be even better, like the rest timer on lock screen, where there are extra features and
everything, think of everything that could be better. no, literally." And: "don't forget about the watch also, the
watch integration and everything, how to do it on the watch. Think of everything. I mean it."

How each idea is written:
- **Tag:** **[new]** not in the master plan or old Aven; **[better]** improves something already planned; **[port]**
  old Aven had it; **[planned]** already in the master plan, listed only so it isn't lost (no credit taken);
  **[experiment]** worth a test, not a promise.
- **What / Why for him / Cost / Stage / Proof.** Cost: S = under half a build session, M = about one, L = several.
  Stage = master plan stage (0 proving, 1 gym with the phone locked, 1b watch app, 2 body data, 3 remake, 4 Coach on
  its own, 5 friends, 6 later). Proof: *measured* (on his own watch or phone, with the record named), *verified*
  (current Android, Wear OS or Samsung documentation, or our own code and runs; section 15) or *assumed* (only his
  phone or watch will tell).
- Every idea keeps his rules: a set is ticked with exactly one tap; unknown is unknown, never zero; normal logging
  works offline with no AI key; Danish and English ("82,5" and "82.5" are the same load everywhere); no new safety
  rules.

★ marks the few real game-changers.

---

## 0. In short: the best ideas, ranked

**First, the proof gate (not a feature): one acceptance workout on his S26 and Ultra.** Android's rules say a phone's
*ongoing* notification is **not** sent to a watch (Live Updates may be, from Wear OS 7, at the maker's choice), and his
Ultra runs Wear OS 6. So today's running-workout notification most likely never reaches his wrist, and today's rest-over
alert, which does, has **no buttons**. Before anything on the lock screen or wrist is designed, one short workout records,
step by step, what he could *reach and feel* and what the phone *committed*: set 1 with no rest-over before it (what is
under his finger when he racks the bar?), a missed target on set 2 corrected with the app's JavaScript gone, the next
target after that, +30 on a rest already over, an accidental double Done, finish. Each step is marked: works on the
phone, works on the wrist, needs the unlock, needs a watch app. This decides what to build, port or cut, and must not
push aside the approved Stage 0 proofs (signing, the move, restore).

*The watch half is already partly measured* (9 Dec, a throwaway test app on his Ultra, `docs/native-app.md` "Stage 0,
the watch proving step"; 2.2a): the rest-over buzz is on time with the wrist down (19 of 19, under 50 ms late, also in
forced deep idle), the countdown lives on as an icon on his watch face, one tap opens the app and Done there counts and
starts the next rest, and live heart rate works wrist-down in Health Services' 5-second mode. Wear OS also hides a
watch workout's notification from the list, so **Done on the wrist lives in a watch app (or Tile), not on a
notification.** Still open, in his next phone slot: Done on the watch reaching the *phone's* core, and what the phone's
own notifications do on his wrist (W1, W3).

1. ★ **A set logged truthfully, with the phone in the pocket** [new for the correction; Done and the journal are
   planned]. Done commits one exact set in one tap and says what it logs ("Done · 82.5 × 8", 1.4). Before Done he can
   change it to what he actually did ("85 × 6", 1.25); after Done he can still **correct that named set** ("it was 6",
   "failed at 0", "skipped", "reps unknown", 1.5). Bests and targets follow, also with the app's JavaScript gone (3.1).
   The test he can feel: a coached session with an unexpected load and a missed target, phone locked. Cost M. Stage 1.
2. **A rest-over he notices** [port]. Today's core rings through the notification sound, which is silent on vibrate.
   Old Aven rang on the alarm volume and dipped the music, after his phone was found silent on 18 Oct. And the core's
   default alarm kind is rationed when the phone is idle, which can matter for back-to-back short rests (1.9). A timer
   he misses is a failed timer: this is a pass condition for Stage 1, not polish. Cost S to M. Stage 1.
3. **The set loop on his wrist** [planned watch app; new: what edits mean]. His main wish: see the target, change
   weight or reps, Done, next rest, with truthful recovery when the link drops (2.9 to 2.13). Measured on his watch: the
   buzz, the face icon, Done in the app, surviving a kill (2.2a). Not yet: the watch talking to the phone's core. The
   notification path (2.3) is now at most a stopgap for Stage 1 before the watch app exists. Cost L. Stage 1b.
4. **A busy gym doesn't break the plan** [new]. Park an exercise and come back to the exact set waiting; do sets out of
   order; take a substitute from his own history on *that* exercise; add an exercise that isn't in the plan, or start
   an empty workout. (3.5, 3.6, 3.12.) Cost M. Stage 3.
5. ★ **His real week, lifting and wrestling planned together** [new]. First deliverable: practice logged in ten
   seconds (4.1), because the watch is often off on the mat and an unlogged practice must not read as rest. Then he
   names fixed practices, meets, the lifting slot that matters most and which slots can move; when the week changes,
   the Coach offers one rearrangement that fits, or asks which commitment moves when none does. His history comes later
   as comparisons, never as a rule from a few bad Fridays. (4.1, 4.3, 4.6.) Cost M. Stages 3 and 4.
6. **The Coach checks whether its change helped** [new]. Each change keeps its reason and what it expected; at the next
   fair comparison it shows the numbers and lets him keep or drop it, no claim of cause. (7.3.) Cost M. Stage 4.
7. **The rest clock tells the truth** [new]. +30 means the same before and after the rest ends; ending a rest early
   never logs a set; a late Done can be moved back; overtime is a number; Undo puts back the rest that was running.
   No extra tap per set. (1.8, 1.16, 1.17, 1.18, 1.24.) Cost S to M. Stage 1.
8. **His Danish groceries, offline, from the first label** [new]. Photograph a nutrition label, the phone reads it
   offline and he confirms; next time the barcode is one scan with no network. Batch cooking by cooked weight, with an
   optional DKK price. (5.3 to 5.5.) Cost M. Stage 3.
9. **A backup line that says what is in it** [better]. Latest copy, the last change inside it, and which copy a restore
   was last tested on, as separate facts. On 8 Dec his phone had no backup folder at all. (9.1.) Cost S. Stage 1.

Not ranked: rest on the always-on display with Android 17's metric style (1.1; Live Updates are already planned, the
new style is a side-by-side probe after the gate, his look call); Coach messages with the action inside (7.1); his
usual meal in one tap (5.1); heart-rate-ready rest stays the master plan's experiment (2.15); a 10-second warning buzz
waits until one rest-over has been proven on his wrist (1.10).

---

## 1. The lock-screen rest timer and the running workout

What exists today (branch `claude/project-thread-dch17p`, `Surfaces.kt`): an ongoing notification, title "Bench press
· set 3 of 5", text "82.5 kg × 8 reps", countdown on the notification's own timer, buttons Done, +30, Skip, Live
Update requested; a separate "Rest over" alert with the default notification sound and **no buttons**. Proven on the
Android 17 emulator: Done with the app's JavaScript gone, old buttons refused, every kill point (S1a to S1c). The core's
own comment says the look of these is Stage 1's work. Nothing below changes the core's rules (one owner, journal,
revision per button); it adds what is shown, which buttons exist, and a few new journal lines (correct a set, move a
set's end time) that go through the same queue.

### What it shows

**1.1 Metric style on Android 17** [new]. *What:* Android 17's `MetricStyle`: up to three values, for example Rest (a
live countdown Android ticks itself, `Metric.TimeDifference.forTimer`, on the same time-since-boot clock the core
uses), Next ("82.5 × 8") and Set ("3 of 5"), Rest marked as the critical one for the status chip. *Why:* the rest on
the always-on display without waking the phone. *Cost:* S to M (fallback to today's layout below Android 17).
*Stage:* 1. *Proof:* verified that the API exists and can be promoted to a Live Update. Assumed, and checked one by
one in 1.23: whether Android promotes it, what the chip, lock screen, always-on display and Samsung's Now Bar each
actually draw, and whether Danish labels fit. **(look: his call**, against 1.2.)

**1.2 Or: a bar of the whole workout** [port]. Android 16's `ProgressStyle`: one segment per set, points where the
exercise changes. Old Aven used it on his phone. Can't be combined with 1.1 in one notification. *Cost:* S. *Stage:* 1.

**1.3 It always says what is next** [new]. The notification names the next set and its numbers, and says when the
next set is a new exercise. A comparison ("last 80 × 8") appears only when there is a fair one; with no history or no
prescribed load it is left out or says "unknown", never a number made up to fill the line. Where each part sits is his
call. *Cost:* S. *Stage:* 1.

**1.4 The button says what it logs** [port]. "Done · 82.5 × 8" instead of "Done" (old Aven: "Done ✓ 80 kg × 8").
*Why:* a lock-screen Done logs a set he can't see; the numbers on the button make a wrong log visible before the tap.
*Cost:* S. *Stage:* 1. If Samsung cuts the label short, the text line carries the numbers (1.23 checks).

**1.5 ★ Correct the set he just did** [new]. *What:* Done always commits the planned set in one tap. Then, during the
rest, a "Fix" action changes *that named* set, without touching the next one or restarting the rest. Android's reply
action offers ready-made choices: "8 ✓, 7, 6, 5", "failed (0)", "skipped", "did it, reps unknown". These are four
different truths: a real 0 at 100 kg is lifting data and counts against the next target; skipped is not an attempt;
unknown reps is neither a zero nor a skip, and can't set a best or move a target. The fix is a journal line like any
other. *Why:* the most common real change in a gym is fewer reps than planned. Today that set would be saved as planned
and his history would lie. *With the app's JavaScript gone* (the case the core is built for): the native core can't run
the TypeScript progression or the set parser. Two ways, decided by the native thread: a small progression rule in
Kotlin that passes the same shared test cases as the TypeScript one (as the contracts already do for the journal), or
targets worked out ahead and handed to the core. A one-set lookup isn't enough if he corrects two sets in a row before
the app wakes. Free text waits for the app and is then parsed by `src/engine/parse/workout.ts`. Worked example to prove:
plan 3 × 8 at 82.5; set 1 done; set 2 corrected to 6; set 3 shows what the rule says for today (often the same load:
an unchanged target can be right); set 3 corrected to 5; the *next session's* target comes from all three. If this
can't be shown with JavaScript dead, the promise narrows to "the record is fixed now, targets update when the app
opens". *Cost:* M.
*Stage:* 1. *Proof:* verified that reply actions with choices exist. Assumed: whether his lock screen allows a reply
without unlocking (an Android setting; 1.23). If it needs the unlock, the fix also lives on the wrist and in the app,
and Done stays one tap either way.

**1.25 Change the set before ticking it** [new]. While loading the bar or after racking it, he can set what he
actually did (more reps too, a different load) without logging anything; Done then commits exactly that, in one tap.
Fix stays for mistakes found afterwards. *Why:* if he knows it was 85 × 6, logging 82.5 × 8 first starts a wrong
history and could announce a false best. *Cost:* M. *Stage:* 1 (in the app and the watch app; on the lock screen only
as far as reply choices allow).

**1.6 The set after Done is confirmed in words** [port]. For a few seconds: "Set 2 ✓ 80 × 8 · rest 2:45 · then set 3".
*Cost:* S. *Stage:* 1.

**1.7 A best is named carefully** [new]. Before the set: "82.5 × 8 · would be your best logged set". After Done: "Best
logged set: 82.5 × 8". Never "new record" from a guess, never from a warm-up. *Why:* the real number at the moment it
matters, his "real wins with the real numbers". *Cost:* S. *Stage:* 1.

**1.8 Overtime is a number, not a nag** [new]. When the rest runs out, the countdown becomes "+0:40", a live count-up
(`forStopwatch`) from the rest's end. *Cost:* S. *Stage:* 1. *Proof:* verified API.

### Sound and buzz

**1.9 Rest-over he notices** [port]. *What:* play the rest-over on the alarm stream with a short music dip, as old
Aven's `clicks()` did, with a switch. Today the core uses the notification channel's sound
(`USAGE_NOTIFICATION_EVENT`), which is silent on vibrate. *Why:* old Aven's own note: "a notification's sound stays
silent with the phone on vibrate or silent", found on his phone 18 Oct. *Honest limits:* the alarm stream still obeys
his alarm volume, Do Not Disturb and where the audio is routed; it is checked by him hearing it (P2), not by a log.
And the timing: the core's default alarm kind (`idle`, `setExactAndAllowWhileIdle` in `Alarms.kt`) is rationed when
Android puts a still, unplugged phone into idle, so several short rests in a row may not all ring on time; the core
also has a `clock` kind (`setAlarmClock`: not rationed, but a user-visible wall-clock alarm, not a quiet elapsed-time
timer). Test: back-to-back 1-minute rests with the phone unplugged and still, recording Android's actual idle state;
once in a natural locked workout and once with idle forced; write down deadline, when the core received it, and when
he heard and felt it. Screen off is not the same as idle; S1d ran plugged. On his watch both kinds were on time even in
forced deep idle (2.2a); the phone's unplugged runs are in his next slot. *Cost:* S. *Stage:* 1, before his first locked workout.

**1.10 A warning before the end, only if he wants it** [experiment]. One soft tap 10 seconds before the end. *Honest
limit:* the same rationing as 1.9, worse: a second alarm 10 seconds before the first is not dependable in idle, so the
warning would only come while the phone is awake, and never at the cost of the real rest-over. Ask him after a real workout before building. *Cost:* S. *Stage:* 1.

**1.11 A spoken cue in headphones** [planned, master plan question 4]. "Set 3. 82,5 for 8." Default off. *Stage:* 4.

### Rest that thinks

**1.12 Rest per exercise: his preference first, learning second** [new]. Each exercise has its own rest he sets once
(squat 3:00, curls 1:15). Later, when several comparable sets suggest it, the Coach offers a reversible change. The
app keeps three numbers apart: the prescribed rest, how long the timer ran, and Done-to-Done (which includes the next
set itself, so it is never called "rest"). No extra tap per set to measure rest. *Cost:* M. *Stage:* 1 for the per-exercise number, 4 for the offers.

**1.13 A short set may earn a longer rest** [experiment]. When a set falls short, the Coach may *offer* +30 for the
next rest ("+30? last set short"), one tap. Only made automatic if he says so. A missed rep doesn't prove that more rest
was needed. *Cost:* S after 1.5. *Stage:* 1.

**1.14 Timed sets count down** [new]. Planks, holds, carries: the set counts down and cues the end. Only Done records
the set (he may have dropped the hold early; a planned time is not an observed one), then the rest starts. The plan
already has `durationSec`. *Cost:* S to M. *Stage:* 1 or 3.

**1.15 "Still training?" with an honest end** [port, better]. After a long silence: "Still training? [Finish at last
set] [Keep going]"; in the app also "Finish now" and an editable time. *Why:* the last logged set isn't proof he left
then, so he chooses. *Cost:* S. *Stage:* 1.

**1.16 "Racked it 30 s ago"** [new]. *What:* when he taps Done late, a choice moves that set's end and the rest's
deadline back together (−15, −30, −60 s). He can also restart a rest (after a call, say) without rewriting how long
the last one actually ran. *Why:* the deadline he follows is right without a tap on every set. *Cost:* M (a new
journal line). *Stage:* 1.

### Buttons: which, where, when

**1.17 One table of what each surface can do** [new]. Which actions exist, per phase, per surface, and which set each
one acts on. Android allows at most three buttons; "Fix" is a reply action and may need the unlock (1.23). Three jobs
are never mixed: **Done** logs a set; **End rest** stops the rest and its cue (he started early) and logs nothing;
**Skip set** records that a set wasn't done. This is a behaviour table; wording and order are his.

| Phase | Phone, ongoing (lock screen) | Rest-over alert (bridged) | "Current set" note (bridged, 2.3) | Watch app (1b) |
|---|---|---|---|---|
| Before set 1 | Done (set 1), Skip set | none | Done (set 1) | all, plus weight and reps |
| First seconds after Done | Undo (that set), End rest, Done (next) | none | Undo, Done (next) | all |
| Resting | Fix (last), End rest or +30, Done (next) | none | Fix (last), Done (next) | all |
| Rest over | Fix (last), +30, Done (next) | Fix (last), +30, Done (next) | replaced by the alert | all |
| After the last set | Fix (last), Add a set, Finish | none | Finish | all |

Every button carries its set and revision, and each button is its own pending action on Android (the identity, not
just the extras, must differ, or an old visible button can pick up new contents). Test: press a superseded wrist
button after its replacement has posted; it is refused, never applied to the current set. *Cost:* S. *Stage:* 1.
*Proof:* assumed until the gate (section 0) shows what is reachable on each.

**1.18 A mistaken second Done is one tap to undo** [better]. Checkpoint 2 found that a fast second tap is a real Done
on the next set (`docs/native-app.md`). For a few seconds after Done, Undo takes the Fix slot (table above). Undo,
worked through: the set is removed, any best or target change it caused is withdrawn, the rest it started is cancelled
and the rest that was running before comes back with its original deadline, not a fresh one. If another real set has
landed since, Undo is no longer offered and Fix corrects the named set without rewinding later work. Two deliveries of
the same old button (the revision check) and two taps on two valid buttons (this Undo) are tested separately. A short
guard after a redraw only if his real workouts show accidental doubles. *Cost:* S to M. *Stage:* 1.

**1.19 Tapping the notification opens the current set,** not the home [new]. *Cost:* S. *Stage:* 1.

**1.24 +30 means one thing everywhere** [new]. With 12 s left, +30 moves the deadline 30 s later. After the rest is
over (say +0:40), +30 means "30 s from now", not a deadline already 10 s in the past. Every rest-over cue belongs to one
rest: a watch reconnecting never plays an old rest-over for a set that has moved on. *Cost:* S. *Stage:* 1.

**1.20 One status row that says what works** [better]. In the app: lock-screen controls, Live Update allowed (Android
has a direct screen for it, verified), exact alarms, battery unrestricted, and the watch as "seen working on <date>"
or "not verified" ("allowed" and "seen working" are different facts). Where Android has a public screen for a setting,
one tap opens it; for One UI and Galaxy Wearable options without one, the row gives the manual path.
*Cost:* S. *Stage:* 1.

### Getting in and out

**1.21 Start from the shade** [new]. A Quick Settings tile "Start workout" (today's planned session, or the last one).
*Proof:* assumed until tested locked: each way of starting (tile, notification button, a message from the watch) may
have different rights to start a background service, so each is proven on its own. *Cost:* S. *Stage:* 1 or 6.

**1.22 After a phone restart, the truth about the rest** [better]. Android resets the time-since-boot clock on a
restart. The core already saves the rest's wall-clock end (`endsAtWall`): if that time is still ahead, "Continue"
restores the rest from it; if it is past, the rest shows as over; if the clock can't be trusted, it says "rest time
unknown". *Cost:* S. *Stage:* 1.

**1.23 Check every surface, not "the notification"** [new]. Before the look is chosen, one run on his S26 records
separately: does Android promote it (`FLAG_PROMOTED_ONGOING`), what the status chip shows, the lock screen collapsed
and expanded, the always-on display, the Now Bar, which buttons need the unlock, and how Danish text is cut. Screens
shot per surface. Today's notification is checked in Stage 0; metric style side by side is a separate probe.
*Cost:* S. *Stage:* 0 checkpoint 3 or start of 1.

---

## 2. The watch, for his Galaxy Watch Ultra

**His words (6 Dec):** "I want to see my rest timer and a button I can click... to say I'm done, and it just does
it... it starts a new rest timer... Or I can also adjust the weight and everything like that, and it updates, if
that's possible. If that's not possible, I can just take the set from my watch, from a notification." **(9 Dec):** "the
watch integration and everything, how to do it on the watch. Think of everything."

**His watch (read over adb on 9 Dec, 09:15, by the "Prove the native core" thread):** Galaxy Watch Ultra (SM-L705F,
LTE, 47 mm), **Wear OS 6** on Android 16, One UI 8 Watch, Samsung Health 7.1.4, Health Services on board, sensors for
heart rate, motion, barometer and compass; paired through Galaxy Wearable. Phone: S26 Ultra, Android 17. He released
the watch for testing ("The watch you can test all you want").

What this exact watch means:
- **The running workout notification will most likely not reach it.** Android: the system does not bridge "ongoing
  notifications ... except for Live Updates ... depending on the Wear OS version and device manufacturer"; Live Updates
  on watches start with Wear OS 7. *Verified* (Android's bridging and Wear Live Updates pages). Samsung's own bridge
  may differ: *assumed* until W1.
- **What may reach it: ordinary notifications**, like the rest-over alert, with their buttons. Old Aven built the
  wrist path on exactly that ("Time for set 2" with Done ✓, then a quiet "Set 2 ✓ · 50 kg × 8" note). *Eligible for
  bridging is not the same as shown with its buttons, or felt:* Galaxy Wearable's notification settings (including
  whether phone notifications go to the watch while the phone is in use), watch modes and the channel's settings all
  decide. Until there is a watch app, part of the routing is his phone's settings, not ours.
- **Wear OS 6 today, 7 later.** Ongoing Activity (an icon on the watch face that leads back to the app) and Tiles now;
  Live Updates on the face and Wear Widgets with Wear OS 7, which reports put in beta for the Ultra with an update
  around the end of 2026 (assumed). Build for the OS he has. Google documents a Tile-plus-Widget path (verified), but
  a way back into the app, a countdown on the face, a Tile or Widget and a complication are four separate things, and
  each one's refresh, buttons and visibility on his face get checked after any update.
- **Measured on it (9 Dec, 2.2a):** alarms buzz on time wrist-down even in deep idle; the workout shows as an icon on
  the face; Wear OS keeps that workout's notification out of the list; heart rate is live wrist-down only in the
  5-second mode; Samsung blocked a new app's notifications on its own until re-allowed.
- **No rotating bezel** (assumed from the line-up; only Classic models have one): weight changes are plus and minus.
- **LTE and Wi-Fi:** it can reach the phone by more than Bluetooth, which matters for tests (W7).
- **Double pinch** exists on the Ultra (reviews of it); which notification button it presses is chosen by the system,
  not by us (W4).
- **Watches on the mat:** wrestlers usually take watches off for live wrestling (assumed; he can say). So the watch
  can't be the only way wrestling gets in (section 4).

### 2.1 The three ways to the wrist, and what each can do

| | Notification on the watch (no watch app) | Aven watch app (small, phone stays owner) | Health data from the watch |
|---|---|---|---|
| How | Wear OS shows the phone's *non-ongoing* notifications with their buttons | A Wear OS app talking to the phone's workout core over Wear's Data Layer | Watch → Samsung Health on the phone → Health Connect → Aven |
| Rest countdown | Only what a short note can carry (a time or a countdown in a non-ongoing note; whether it ticks on the watch: W8) | Yes: measured alive wrist-down as an icon on his face | No |
| Done that logs the set and starts the next rest | Only if the quiet note and the alert show with buttons and are findable when he racks (W2, W14) | Measured inside the watch (one tap on the face icon, Done counts, next rest starts); reaching the phone's core not yet | No |
| Fix weight and reps | Reps only, through the reply choices, if the watch shows them (W5) | Yes: plus and minus in plate steps, reps choices | No |
| Phone out of reach | Nothing arrives | Shows "last known", buzzes at the last known end, keeps the unconfirmed tap (2.10) | Syncs later |
| Rest-over buzz | The phone's alert, mirrored; his Galaxy Wearable settings decide | From the watch itself: measured 19 of 19 on time wrist-down | No |
| Heart rate | No | Possible live (5-second mode, ~2 s behind, measured), but only while it owns the watch's exercise, not beside Samsung Health's | After the workout, in batches |
| Cost / stage | S, Stage 1 | L, Stage 1b | M to L, Stage 2 |

### 2.2a Measured on his watch (9 Dec)

A throwaway test app on his Ultra, worn by him, no real screens (`docs/native-app.md` "Stage 0, the watch proving
step", branch `claude/project-thread-dch17p`; records on his PC under `D:\aven2-build\proofs\watch-proof-*`):

| What | Result |
|---|---|
| Rest-over buzz, alarm-clock kind | 19 of 19 rests on time, 13 to 44 ms late, every buzz played in full |
| Rest-over buzz, idle kind | 6 of 6, including forced deep idle (no rationing while the workout's service runs) |
| Countdown, wrist down | alive as the workout's icon on his face at every check |
| Done | one tap on the icon opens the app; Done there counts and starts the next rest |
| Heart rate, default | nothing while the wrist is down; 250 readings arrived in one batch on wake |
| Heart rate, 5-second mode | live wrist-down, about 2 s behind, 7 s at worst; battery cost not measured |
| Killed mid-rest | back in 2 s, next rest-over on time, heart rate unbroken (9 of 9) |
| Swiped away / Samsung's background Stop | kept running / still buzzed (cold start, 841 ms late) and came back |

What this changes in the ideas:
- **Done on the wrist = the watch app (or a Tile).** Wear OS keeps a watch workout's notification out of the list once it
  carries an Ongoing Activity (as Google documents), so there is no wrist notification button to design for. 2.3 stays
  only as a possible stopgap for the phone's own alerts, and only if W1 shows they arrive with buttons.
- **The watch can be trusted to buzz.** Timing on the watch is not the risk; the link to the phone is.
- **Heart-rate-ready rest (2.15) is technically possible** on his watch in the 5-second mode, with two prices: battery
  (unmeasured) and owning the watch's exercise instead of Samsung Health.

**2.23 The watch app checks it is allowed to notify** [new, found on his watch]. Samsung blocked the test app's
notifications 2 s after install ("AllowedList from phone has no ..."), and the face icon disappeared until it was
re-allowed (it stuck). The real watch app checks this at the start of every workout and says so in one line, with the
way to fix it; it never assumes. *Cost:* S. *Stage:* 1b.

**2.24 A relaunch never starts a second workout** [new, found on his watch]. After a kill, Android replayed the first
launch's request and the test app started a new workout over the old one. Every screen (watch and phone) ignores a
replayed launch and returns to the running workout. *Cost:* S. *Stage:* 1 and 1b.

**2.25 What Samsung's "Stop" means** [open decision]. Samsung's background Stop doesn't stop a workout held by an
alarm: the rest-over still buzzed and the workout came back. Should Aven respect his Stop (end or pause the workout) or
keep going? A behaviour choice for him and the workout thread; recommended: treat Stop as "pause, ask on next open",
because he may have pressed it to stop the buzzing. Listed in section 13.

### 2.2 Step 1, no watch app (Stage 1)

**2.3 Done on the notifications that can reach the wrist** [port, better; old Aven's way; now a stopgap only, see
2.2a]. *What:* two non-ongoing
notifications, one replacing the other, never stacked. A quiet "current set" note from the start of the workout and
after each Done ("Set 2 ✓ 80 × 8 · next: set 3 · 82.5 × 8", buttons Fix and Done), so **set 1 also has a Done** with no
rest-over before it. Then the rest-over alert, which buzzes, with Done, +30 and Fix (1.17). *Why:* today the alert has
no buttons and nothing exists before set 1, so the wrist can do nothing. *Cost:* S. *Stage:* 1. *Proof:* verified that
non-ongoing notifications bridge by default and that a cancelled notification's buttons can still be pressed on the
watch for a moment (Android says to keep their receivers valid; the core's revision check refuses stale ones).
Assumed until the gate: Samsung shows the quiet note with its buttons, the note is still findable when he racks the
bar three minutes later, and raising the wrist gets him to it fast (W1, W2, W14).

**2.4 Fix the reps on the wrist** [new]. The same "8 ✓, 7, 6" choices as 1.5, on the watch. *Cost:* none beyond 1.5.
*Proof:* assumed (W5).

**2.5 Where the rest-over is felt** [new]. In step 1 this is mostly his Galaxy Wearable settings; Aven can only say
what they are and point to them. With the watch app: wrist, phone or both, the watch buzzes itself and the mirrored
copy is held back (bridge tags, verified). Nothing confirms that a wrist actually vibrated, so the promise is which
device schedules the cue and what happens on reconnect (a cue for a rest the phone already ended is dropped), tested
by what he feels (W3, W7), not "he will always feel it". *Cost:* M across 1 and 1b.

**2.6 Double pinch: test, don't design for it** [experiment]. Samsung's gesture presses a button the system picks;
off by default. W4 only records what it does on our alert. Not offered as a way to log sets: one tap stays the rule.

**2.7 A failed wrist tap: what is and isn't kept** [planned]. In step 1 the revision rule stops a wrong write, but a
tap that never reaches the phone is simply gone, and the mirrored notification has no outbox and no "sent?" screen.
Only the watch app (2.10) can keep a tap and report it.

### 2.8 Step 2, the Aven watch app (Stage 1b, his main wish)

The master plan's rules stay: the phone owns the workout, each tap is a journal line with the revision and a short
ticket, the watch counts down on its own clock corrected for the link, every tap ends confirmed, refused or not
confirmed. On top:

**2.9 The coached set on the wrist** [new]. The exercise, which set, the Coach's numbers for this set, a fair
comparison when there is one, Done, and "Fix last" (layout his call). The same loop as section 0 idea 1. Hevy's Wear OS app logs sets from the watch; the
difference here is the set his Coach picked and a correction that updates the plan. *Cost:* part of 1b.

**2.10 The tap whose answer got lost** [better]. The plan already says the watch asks the phone what became of a tap.
Make it concrete: the watch keeps the tap's ticket and which set it was for, and shows "not confirmed" until the
phone has checked that ticket against its saved history (no answer is not a "no"). If the phone says it was never
logged and the workout has moved on, the watch offers to log it *for that set*, reusing the same ticket so a delayed
original can't also count; never replayed on the current set. *Cost:* M. *Stage:* 1b.

**2.11 What an edit means** [new]. Changing the weight on the wrist asks once: this set only, or the rest of today's
sets of this exercise. The template never changes silently; the Coach's original numbers are kept for comparison.
*Cost:* S to M. *Stage:* 1b and 3.

**2.12 Weight in plate steps** [new]. Big plus and minus in the step his gym uses (2.5 kg, or 5 kg for lower body from
100 kg, the rule in `nextStep()`), reps as big choices, and what to change on the bar ("+1.25 each side") rather than
the whole plate list (3.3). *Cost:* part of 1b. **(look: his call)**

**2.13 Back to the set in one tap** [new]. While a workout runs, an Ongoing Activity puts an Aven icon on the watch face
that opens the current set (required by Wear's quality rules for workout apps, verified). *Measured on his watch:* the
icon stays on the face wrist-down and one tap opens the app (2.2a). It is a way back, not a guaranteed number on his
face. What counts is the time from raising the wrist to seeing the current target, with
Samsung Health in front, the screen asleep, or a weight edit half done (the draft for that set comes back, or it says
the set has moved on). W14 measures it. A Live Update on Wear OS 7 is a separate build, not this one carried over.
*Cost:* S inside 1b.

**2.14 Between workouts: one card** [new]. A Tile from the phone's day snapshot: today's session and time, and
[Start] (starts on the phone; proven locked, see 1.21). Nothing else until the workout path is good. *Cost:* M.
*Stage:* 1b or 6. **(look: his call)**

**2.15 Heart-rate-ready rest** [experiment, from the master plan]. If live heart rate ever exists (master plan step 3),
first only *show* heart rate beside a normal timer and check whether it predicts his next comparable set better than
time alone; only then let it change the rest. *Measured on his watch:* the 5-second mode gives live heart rate with
the wrist down, about 2 s behind; the default mode gives nothing until the wrist comes up (2.2a). Honest limits: only
one app at a time may own an active Health Services exercise (verified; the test app refused to start beside another
app's), so it would replace Samsung Health's workout for that session; the battery cost is not measured yet (W11).
*Cost:* L. *Stage:* 1b at the earliest for showing it, 6 for letting it change the rest.

**2.16 Heart rate around the sets, after the fact** [experiment]. From Health Connect after the workout: the session's
heart-rate trace with his Done taps marked on it. Done marks a set's end, not its start, and the peak lands after it,
so nothing per set is claimed until known effort windows and dense enough samples earn it. Never live on the wrist. *Cost:* M. *Stage:* 2. *Proof:* assumed (P3).

**2.17 Say a set or a food to the watch** [experiment]. Speech fills in the set; one tap on Done still commits it.
Speech first, parser second: works offline only if Danish
on-device recognition works on the watch, which is unproven. Typed and tapped input always stays. *Cost:* M. *Stage:* 4.

**2.18 Not doing** (and why): rep counting by wrist motion (unreliable, and it breaks the one-tap rule); auto-start by
location (needs location access, and a Live Update must be started by him); logging sets on the watch alone in step 2
(two owners could disagree); Samsung's Sensor SDK for raw heart rate (testing works in developer mode, but giving
it to anyone else needs Samsung's partner approval; not worth it before 2.15 has a reason); building on
the Ultra's orange Quick button (Samsung may limit what it can open; W12 just looks).

### 2.19 Watch data into the app (Stage 2)

**2.20 What arrives, and when** [planned, with one addition]. Health Connect names the app that wrote a record,
not necessarily the watch; which device, which types and how much history is readable is checked per record type. Watch → Samsung Health on the phone (at Samsung's pace,
"for battery reasons") → Health Connect on the phone → Aven's reader. Samsung documents steps, exercise, heart rate and
sleep as shared; sleep stages, resting heart rate, variability, oxygen, skin temperature and inner detail of a session
are unknown until P3. Addition: capture one real wrestling practice and one strength session recorded on the watch,
and write down exactly what arrives (type, start and end, which heart-rate and calorie records come with it).
*Verified:* the path and that timing is Samsung's.

**2.21 Linked, not merged** [better]. A watch session overlapping an Aven workout is a *candidate* link. When it is
clear the app links them and shows it; when not, he links or separates with one tap. Linking two workouts does not
settle energy: a session doesn't own every heart-rate or calorie record that overlaps it, and active and total energy
don't add. Each shown total names its source and energy type. Tested with an overlap, a record arriving late, and a
deletion. *Stage:* 2.

### 2.22 Tests to run on his watch now

He released the watch; the "Prove the native core" thread can run these on the S26 and the Ultra. The watch-only
parts are done (2.2a); W0, W1, W3, W12 and W13 ride along in his next phone slot. Unmarked tests use the Stage 0 test
build as it is. "probe" needs a small extra test build (his yes on that build), and "app" needs the
watch app, so it waits for Stage 1b. Results go to `docs/native-app.md`.

| # | Test | What it settles |
|---|---|---|
| W0 | Write down his Galaxy Wearable notification settings (Aven allowed, "while using phone", modes) | What the rest decides on |
| W1 | Start a workout on the phone. On the watch: does the *ongoing* workout notification appear? Does the rest-over alert appear, and with what? | Whether only non-ongoing notices reach his wrist (expected) |
| W2 | probe: a rest-over alert with Done; tap it on the watch, phone locked in a pocket | Set logged once, next rest started, delay from tap to phone redraw |
| W3 | Let a rest run out; he wears the watch and says when he felt it | Delay of the wrist buzz against the phone (clocks aligned first; what he felt, not only log lines) |
| W4 | probe (needs the alert with Done): double pinch on, during the alert | Which button the gesture presses |
| W5 | probe: a reply action with choices ("8 ✓, 7, 6") | Choices shown on the watch, and the right reps logged |
| W6 | probe: tap a bridged Done after the phone already moved on | Refused as stale; nothing logged |
| W7 | app: cut every link (Bluetooth, Wi-Fi *and* LTE on the watch), tap, restore; separately, lose only the phone's answer | What the watch shows; nothing lost, nothing doubled |
| W8 | probe: a quiet note with a countdown; watch screen off, raised again | Whether a bridged countdown ticks on the watch |
| W9 | probe: metric style on the phone (Android 17) | What survives on the watch (Google says metrics don't) |
| W10 | A Samsung Health strength workout running on the watch at the same time (Done part: probe) | Our alert still arrives; Done works once the probe has it |
| W11 | Matched workouts, same Samsung Health activity, display mode and radios, with and without Aven | Watch battery Aven costs (one hour alone proves nothing) |
| W12 | Look at the Quick button's settings | Whether a sideloaded app can be picked (no design depends on it) |
| W13 | A wrestling or strength session recorded by Samsung Health on the watch | When and what reaches Health Connect on the phone (by eye in Health Connect's own screen until Stage 2's reader) |
| W14 | probe: rack, raise the wrist, find Done; with Samsung Health in front, and three minutes after the note arrived | Seconds from raising the wrist to the tap; whether the note is still there |
| W15 | app: restore an older phone backup while the watch holds an unconfirmed Done | The old ticket stays refused (the restored history has its own identity) |
| W16 | app: the same script as W14 with the watch app gone ambient and Samsung Health active | Time shown, and the tap path back to the set (wrist-down icon and one-tap return already measured without Samsung Health, 2.2a) |
| W17 | app: Done on the watch reaching the phone's Kotlin core over the Data Layer, phone locked in a pocket | Logged once on the phone, next rest on both, delay; the step the watch proof could not cover |

---

## 3. The workout in the app

**3.1 The next set is decided for him, offline** [new]. *What:* the numbers for each set come from progression logic
that already exists in the Coach's code (`nextStep`, `nextReps` in `src/coach/findings.ts`), finished into a full rule
before it goes on a Done button:
- *Compares like with like:* working sets only (no warm-ups), same exercise, same rep range, same equipment.
- *Across the work, not one set:* top of the range on all prescribed working sets → the next step up; a mixed session
  (8, 8, 6) → same load; a real 0 counts, "reps unknown" doesn't.
- *Step in the unit of the equipment:* total on a barbell, per hand on dumbbells, a stack step on machines; on assisted
  machines "harder" means *less* assistance; if his gym lacks the step, the nearest he can load, said plainly.
- *Cold start:* no fair history → no invented target; he enters today's load once and it starts from there.
- *Sets have roles:* a top set and back-off sets are compared and progressed separately (a heavier 6 then two lighter
  8s is not a failed 3 × 8), and he can mark a prescription "hold", not "progress". Start from one of his real
  programmes, not a universal rule.
- *Today versus next session:* a correction mid-workout changes today's next set only when the rule says so; most of
  the time it changes the next session (worked example in 1.5).
- One tap shows why. With the phone locked and the app's JavaScript gone, the native core needs the same rule (1.5).

*Why:* this is what turns the lock-screen Done (1.4) and the wrist (2.9) into coaching, with no network and no key.
*Cost:* M (Track P, pure logic with tests: a mixed session, an assisted lift, a gym without the step). *Stage:* 1 for
the numbers, 3 for the "why".

**3.2 Warm-up sets written for him** [port]. From the working weight, in plates he can load ("bar × 10, 50 × 5, 70 ×
3"); marked as warm-ups, never records. *Cost:* S to M. *Stage:* 3.

**3.3 What to change on the bar** [new]. With his bar and plates in Settings: the smallest change per side from what is
on the bar now ("+1.25 each side"), not only the final list, but only when the app knows what is on the bar; after he
parked the lift or someone else used it, it shows the load to build instead. Separate conventions for barbell total,
dumbbell per hand, machine stacks and assisted machines, and each gym's own machines remembered with their steps (two
stacks marked 60 kg needn't be the same). *Cost:* M. *Stage:* 3.

**3.4 Last time beside each set** [port]. "last 80 × 8". *Cost:* S. *Stage:* 3. **(look: his call)**

**3.5 Do it out of order** [new]. Park bench, do rows now, come back to the exact bench set waiting, with how long since
his last bench set. Nothing is marked skipped and the plan isn't rewritten. The lock screen and wrist follow. *Cost:* M
(a reorder line through the core's edit path). *Stage:* 3.

**3.6 "The bench is taken"** [new]. One tap shows the substitutes he has done before, each with his last comparable
set on *that* exercise and when it was. No conversion between two lifts is invented; with no history he picks the
load. *Cost:* M. *Stage:* 3, Coach version 4.

**3.7 "I have 25 minutes"** [port]. One button and a Coach sentence that trim the rest, keeping the main lifts
(`shortFinish`, the Coach's `shorten_workout`). *Cost:* S. *Stage:* 3.

**3.8 Notes that come back at the right moment** [new]. A note on an exercise ("left shoulder pinches at the bottom")
comes back the next time he reaches that exercise (where it shows is his call). *Cost:* S to M. *Stage:* 3.

**3.9 Effort only when it changes the plan** [new]. After the last set of a main lift, optional "how many more? 0 1 2
3+"; never needed to tick a set; asked only where it changes the next suggestion. *Cost:* M. *Stage:* 3.

**3.10 The finish says what moved** [new]. What went up and by how much, what didn't, from real numbers; one Coach line.
*Cost:* S. *Stage:* 3. **(look: his call)**

**3.11 Supersets and alternating lifts** [planned, better]. When they come, two clocks: the move to the next station,
and the time since the last set *of the same lift*. If he wants three minutes between bench sets, rows in between don't
reset the bench clock. The question on his wrist is "can I go back to bench yet?", not only what comes next. *Cost:* M.
*Stage:* 3.

**3.12 An empty workout, or an exercise that isn't in the plan** [new]. Start empty or add an exercise mid-workout,
also with the phone locked afterwards. It starts from his last comparable set if there is one, otherwise he enters
today's load and reps once (on the phone, or on the wrist with the watch app). Done stays one tap; his program is never
edited behind his back. *Why:* in an unfamiliar gym a coached app should still be a perfect blank logbook. *Cost:* M.
*Stage:* 3.

**3.13 Fix a finished workout** [new]. After Finish he can fix, insert or move a set (the one he remembers in the
locker room). Bests and future targets are recomputed; what the Coach prescribed at the time is kept; an inserted set
with no time doesn't invent a rest. *Cost:* M. *Stage:* 3.

---

## 4. Wrestling and other activities

**4.1 Practice logged in ten seconds** [new]. After practice, one entry: drilling, live, or both; rounds or roughly how
long; optional effort (easy, normal, brutal). If a watch session arrives later, it attaches to that entry instead of
counting a second practice. *Why:* the watch is often off on the mat, and an unlogged practice must not read as rest.
*Cost:* S to M. *Stage:* 3 (the existing `check_in` after wrestling can ask it in 4).

**4.2 A round timer at the mat edge** [new]. On the phone: the time left in a round readable from the mat edge (how,
his call), rounds and breaks, start and end tones on the alarm stream; the same on the watch app for drilling when he wears it. It saves "timer ran 6 × 3 min", which is not
the same as "6 rounds wrestled" until he confirms. *Cost:* M. *Stage:* 3 (phone), 1b (wrist).

**4.3 ★ His real week, lifting and wrestling planned together** [new]. *What:* he names his fixed practices, any meet,
and which lifting slots can move. When the week changes ("Thursday practice moved to Friday"), the Coach offers one
rearrangement that actually fits: the important lift and its progression kept, nothing on the meet day, the before
and after in words, with Undo. Works from week one; the clash check exists (`clashes`, `planNotes` in
`src/coach/findings.ts`). Later, his own history (hard live rounds and the next leg session) is *shown* as the
comparable sessions and what differed, never turned into a rule from a few bad Fridays, because day, programme and
practice load move together. He names which session matters most and which slots can't move; when no rearrangement
fits, the Coach asks which commitment can move instead of quietly dropping work. *Why:* nothing else he uses knows both sides of his week. *Cost:* M. *Stages:* 3 (his
week), 4 (offers).

**4.4 The weight-class goal with a pace** [port]. His goal ("2 kg by December") as trend weight against the pace he
needs and what that means for today's food target (`goals.ts`). The brief's one fixed rule stays (no starving, skipped
meals or water cuts); nothing else is added. *Cost:* M. *Stage:* 3 and 4.

**4.5 Runs and other sports** arrive the same way and count in the same week view (10.3). *Stage:* 2.

**4.6 A meet is one event** [new]. A competition day kept as one entry with optional bouts and a quick note on
what to work on at the next practice; filled in afterwards without the watch. Only confirmed bouts, not four hours at
the venue, count as wrestling in the week. *Cost:* S to M. *Stage:* 3.

---

## 5. Food

**5.1 His usual meal in one tap** [new]. By time of day and weekday, the meal he usually eats now is one tap away, as
a whole ("skyr, oats, banana"). One tap logs it; a long press opens the amounts. `src/food/recent.ts` keeps recents.
*Cost:* S to M. *Stage:* 3.

**5.2 Copy a meal or a day** [port]. *Cost:* S. *Stage:* 3.

**5.3 Danish groceries offline, from his own labels** [new]. A barcode he has scanned before comes back from his own
saved per-100 g label with no network; an unknown one can be typed in from the label without an account or a key.
*Cost:* S to M. *Stage:* 3.

**5.4 Batch cooking by cooked weight** [new]. Save a recipe's ingredients and the cooked weight once; log today's
portion in grams. Optional: the DKK price and pack size of his own groceries, so a portion shows its price and protein
offline; an unknown price stays unknown. No price feed, no key. A batch keeps its own version: a new label, price or
cooked weight applies to future portions, never to yesterday's bowl. Per 100 ml and per 100 g are kept apart.
*Cost:* M. *Stage:* 3.

**5.5 Photo of a nutrition label → a food, offline first** [new]. On-device text reading plus a Danish label parser
drafts the per-100 g or per-100 ml values with no network and no key; he confirms the column, units and any unclear
digits. A cloud model is an optional second step (front of pack, odd layouts). This is what fills 5.3 from day one.
*Cost:* M. *Stage:* 3. *Proof:* assumed until tried on ten of his real labels.

**5.6 "I don't know how much"** [better]. "A plate of pasta" saved as an estimate with a range, marked, totals shown
as "about". The home rules already handle unknown amounts (`src/home/story.ts`, PR #164). *Cost:* M. *Stage:* 3.

**5.7 What fits what's left, said honestly** [port]. "Logged so far: 110 g protein of 170. Your usual options for
dinner: ..." It speaks of what is logged, never of what he "ate". *Cost:* S to M. *Stage:* 4.

**5.10 Days that count for the weekly look** [new]. "Foods logged" and "a day he says is complete enough to compare"
are different. Only the second, with trend weight, feeds any look back at his targets; a missed canteen lunch never
reads as eating less. *Cost:* S to M. *Stage:* 4.

**5.8 Say it** [planned]. Voice to the existing offline parser; offline only where on-device Danish recognition works
(P8). *Stage:* 4.

**5.9 Water** [later]. One quick way, counted once, after the workout path is good (not on three surfaces at once).

---

## 6. Health and body

**6.1 Morning read against his own normal** [port]. Sleep, resting heart rate and variability against his own recent
mornings (`recovery.ts`, `scores.ts`), each number with its age, which measurements arrived, and how many comparable
mornings it rests on (30 days is not 30 measurements). *Stage:* 2 then 3.

**6.2 A plan change from the morning read** [later]. Only once there is a decision he would make differently from
seeing the numbers alone; until then, the numbers. *Stage:* 4 or later.

**6.3 Trend weight** [new]. Today's weigh-in and the trend kept apart (how they're drawn is his call); the Coach talks
about the trend. *Cost:* S. *Stage:* 3.

**6.4 Late and changed health data** [planned]. Records kept by their own ids, late samples, edits and deletions
handled (master plan 3.2). Listed so nothing above is promised before P3.

---

## 7. The Coach

**7.1 Messages with the action inside** [better]. Planned: Coach actions with Undo and a moving bar from his reactions.
New: the exact action as a button in the message ([Start Pull], [Move to Friday], [Log your usual shake]), checked at
the moment of the tap (refused if the day has moved on), with Undo one tap away in the app. *Cost:* M. *Stage:* 4.

**7.2 One line after a workout** [new]. The finish notification carries one sentence from the real numbers. *Cost:* S.
*Stage:* 4.

**7.3 It checks whether its change helped** [new]. Every change the Coach makes keeps its reason and what it expected.
Next comparable session: "Last time 6 at 80; today 8 at 80, with the rest timer set to 3:00 instead of 2:00." It names
what was measured (the timer setting), never "you rested longer" unless he said so. He keeps or drops the change. No claim
that the change caused it. *Cost:* M. *Stage:* 4.

**7.4 What it noticed, visible and editable** [better]. The Coach's memory shows patterns it noticed, in measured
terms ("on squats you start the next set about 3:10 after Done"), marked as noticed, each editable. *Cost:* S to M. *Stage:* 4.

**7.5 "Why did you ping me?"** [planned]. *Stage:* 4.

**7.7 One suggestion, one outcome, on any device** [new]. A suggestion shown on the phone and the watch has a single
result: if he acts on the wrist, the phone copy doesn't count as ignored; if it's unknown whether he even saw it, the
Coach learns nothing from the silence. The master plan learns from reactions, so a second device without this would
slowly teach it wrong. *Cost:* M. *Stage:* 4 (1b if the watch shows suggestions).

**7.6 Android's assistant calling Aven** [later]. AppFunctions lets Gemini call an app's commands; verified to be in a
limited preview. Revisit at Stage 6; the one command list makes it cheap then.

---

## 8. Home, widget, shortcuts

**8.1 Home-screen widget** [planned]. **(look: his call)** *Stage:* 3 or 6.

**8.2 App shortcuts** [port]: Start workout, Log food, Ask Coach. *Cost:* S. *Stage:* 3.

**8.3 Quick Settings tile** [new]: Start workout (1.21). *Cost:* S. *Stage:* 1 or 6.

---

## 9. His data

**9.1 A backup line that says what is in it** [better]. On You, three separate facts: when the latest copy was
written, the last change inside *that* copy (so a correction or deletion from yesterday is visibly in or out), and
which copy (its date) a restore was last tested on; never
worded so a restore test seems to cover a newer copy. (Stage 0's E9a and E9c are the first restore proof.) No folder, or no copy
for three days: the Coach says so once, with [Pick a folder]. *Why:* on 8 Dec his phone had no backup folder; nothing
logged since 3 Dec had a copy outside the app. *Cost:* S. *Stage:* 1.

**9.2 A copy before every risky moment** [planned]. *Stage:* 0 on.

---

## 10. Progress and history

**10.1 Each exercise answers "am I getting stronger?"** [port]. Estimated max over time, best sets, a plain sentence.
**(look: his call)** *Stage:* 3.

**10.2 Stalls found fairly** [port, better]. A lift is called stalled only when like working sets at the same target
stopped improving; warm-ups, changed rep ranges, a different machine or an easy week don't count. The reset offered is
the one the workout screen would offer. *Stage:* 3.

**10.3 The week in one view** [planned]. Lifting, mat time, food, sleep, real numbers; the Sunday review reads from it.
*Stage:* 4.

---

## 11. Settings, onboarding, friends

- Every gym number per person: bar weight, plates, rest per exercise, step size (3.3, 1.12). *Stage:* 3.
- Onboarding as a short Coach talk [planned]. Friends and the watch app: Google Play is the sensible way to install
  and update it, not a technical must; a phone and watch pair can be installed by hand for testing, as long as both
  have the same app id and signing key (the Data Layer needs that) [planned].

---

## 12. Considered and left out

- **A custom-drawn notification:** Live Updates refuse custom layouts, and Android 17 tightens limits on them. Verified.
- **The watch items in 2.18.**
- **A buzz for every event** (warning, rest over, record): prove one rest-over on his wrist first; a record need not
  interrupt a set.
- **Streaks and badges:** Claude's judgement, not his statement: they reward opening the app, not training, and his
  bar is "a smart friend, not a script". He can overrule.
- **Any new health or safety rule:** none (his 1 Dec rule).

---

## 13. Questions for Omar (looks and taste only)

1. On the lock screen: **three live numbers** (1.1) or **a bar of the whole workout** (1.2)? Best answered by trying
   both for one workout each.
2. The rest-over: old Aven's clicks or something new; on the wrist, the phone or both; ring on silent (old Aven did)?
3. What each lock-screen slot and button says, and in which order (1.1, 1.3, 1.4, 1.17), within what Android draws.
4. The watch screens: set, plus and minus, the between-workouts card (2.9, 2.12, 2.14).
5. The finish, the exercise page, the home widget, where notes and his usual meal sit (3.10, 10.1, 8.1, 3.8, 5.1).
6. Does he wear the watch on the mat? (Decides how much of 4.1 and 4.2 sits on the wrist.)
7. Not a look, a behaviour: when he presses Samsung's "Stop" on a running workout, should Aven pause and ask, or keep
   going (2.25)?

---

## 14. Score and outside check

**Claude's honest score: 8/10.** The ideas are specific to him (his Ultra on Wear OS 6, his wrestling week, Danish
labels, the native core as it is), each has a stage, a cost and a proof status, and the weakest claims were cut back.
**Biggest weakness:** most of the lock-screen and wrist ideas rest on how his S26 and Ultra actually behave, which no
document settles. Until the acceptance workout in section 0 runs, ranks 1, 3 and 7 are well-argued guesses. Second: the
progression rule (3.1) is a specification, not yet tested on one of his real programmes.

**Outside check:** GPT (gpt-6.2-astra, high effort, blind: it saw the rules, the master plan's summary and this doc,
not Claude's score). Three rounds: **7.7, 7.4, 7.8.** Each round found new, finer gaps; the third round's fixes are in
this version but unscored, and a fourth round was not run because the gains had become small. Cost about $0.5.
After the check, the watch section was rebuilt on the measurements from his own watch (2.2a); that update was not
re-scored.

What it changed (all applied): the proof gate before any design; set 1 has no rest-over, so the wrist needs a Done
before it (2.3); the dead-JavaScript claim (1.5, 3.1); idle alarm rationing hits real rests, not only a warning (1.9);
+30, End rest, Skip and Undo given one meaning each (1.17, 1.18, 1.24); change a set before Done (1.25); failed,
skipped and unknown kept apart; the action table; no "at least once" wrist promise; "not confirmed" is not "no"
(2.10); energy totals name their source (2.21); set roles and cold start in progression; substitutes from his own
history on that exercise only; offline label reading first (5.5); Play is not required to install a watch app.

Where it disagreed and what stands:
- **Ranking:** it put the watch app's set loop above the notification path on the wrist, and the heard rest-over above
  the metric-style display. Agreed; the ranking was changed.
- **The star on the lifting-and-wrestling week:** round 2 wanted it removed (too little data to learn from); round 3
  kept it once it was reframed as "his stated week first, his history later as comparisons". It stands, reframed.
- **Double pinch:** it called offering pinch-to-log a break of the one-tap rule. Agreed: test only.
- **Not taken:** none of its findings were rejected outright. Some are noted but left for the stage they belong to
  (Samsung Health data origin per record type, battery comparisons, the backup-restore-with-watch case W15).

---

## 15. Sources (checked 9 Dec 2026)

Android and Wear OS (developer.android.com):
- Live Updates: https://developer.android.com/develop/ui/views/notifications/live-update
- Metric style (Android 17): https://developer.android.com/develop/ui/views/notifications/metric-style
- `Notification.Metric.TimeDifference`: https://developer.android.com/reference/android/app/Notification.Metric.TimeDifference
- Bridging to Wear OS (ongoing notifications aren't bridged): https://developer.android.com/training/wearables/notifications/bridger
- Live Updates on Wear OS: https://developer.android.com/training/wearables/notifications/live-updates
- Ongoing Activity on Wear OS: https://developer.android.com/training/wearables/ongoing-activity
- Wear Widgets and migration from Tiles: https://developer.android.com/training/wearables/widgets ,
  https://developer.android.com/training/wearables/widgets/migration
- Health Services, active exercise: https://developer.android.com/health-and-fitness/guides/health-services/active-data
- Health Connect training plans and exercise segments:
  https://developer.android.com/health-and-fitness/guides/health-connect/develop/training-plans

Samsung:
- Samsung Health data through Health Connect: https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect
- Samsung Health Sensor SDK (partner requirement): https://developer.samsung.com/health/sensor/overview.html
- Double pinch on the Watch Ultra (review): https://www.droid-life.com/2024/09/16/galaxy-watch-ultra-double-pinch-gesture-new-favorite-thing/
- Now Bar in One UI 9 (reports, not official): https://www.sammobile.com/news/now-bar-one-ui-9-support-three-more-types-third-party-apps/
- One UI 9 Watch / Wear OS 7 eligibility (reports): https://www.sammobile.com/news/samsung-galaxy-watch-one-ui-9-watch-wear-os-7-eligibility/

Other apps (their own pages, not neutral):
- Hevy on Wear OS: https://www.apkmirror.com/apk/hevy-gym-workout-tracker/hevy-gym-log-workout-tracker-wear-os
- MacroFactor July 2026 (label photos): https://macrofactor.com/mm-july-2026/
- AppFunctions: https://android-developers.googleblog.com/2026/02/the-intelligent-os-making-ai-agents.html

Our own code and runs: `Surfaces.kt`, `Core.kt` and `docs/native-app.md` on `claude/project-thread-dch17p`
(checkpoint 2); old Aven's `android/app/src/main/java/app/aven/android/RestNotifications.java` (read-only reference);
`src/coach/findings.ts`, `src/coach/actions.ts`, `src/engine/workout.ts` on `claude/project-thread-uqsbg8`; the watch
read of 9 Dec 09:15 (coordinator).
