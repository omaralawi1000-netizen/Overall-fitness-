# The workout on his watch

30 Dec 2026. **His yes to build, 21:44: "Yes, you can do whatever you want. Just do it as good as possible with the best animations. And also, just that text doesn't keep rotating."** For the test app; nothing on main. **Built the same evening in `src/watch/`, tried on a computer only: not yet on his watch.**
His words: "I wanted to like buzz and I want to see the live timer... clever things that would genuinely help me... be more effective and efficient in the gym." On pulse in the rest: "I don't know if it's good. We can test it."
Pictures and how to remake them: shared folder `aven2/watch-2026-12-30/`. Wrestling: he trains without the watch, so nothing there may depend on it.

## What his watch can do
Galaxy Watch Ultra 47 mm (SM-L705F), round, 480 × 480, Wear OS 6 on 9 Dec. It has **no turning crown**: a touch edge, three side buttons. The orange button takes only Samsung's own list; no proof that an app can be put on it.

**Without an app on the watch**
- Rest over should already reach it, with Done, as an ordinary notification. By the code and Google's rules; **never seen on his watch**. Usually only while the phone isn't in use, and only if Galaxy Wearable allows Aven.
- The live timer doesn't: a card that stays put (`setOngoing`) isn't sent to the watch. Our own buzz patterns don't travel either.
- Wear OS 7 (One UI 9 Watch, coming to his model since about 20 Dec) can show phone Live Updates, but Google says "not guaranteed" and our locked-phone card is our own layout, which can't be one.

**With our own app: proven on his wrist 9 Dec** (`native-app.md`, "Stage 0, the watch proving step"; must-haves in `contracts.md`, "Open points for the watch app"): the buzz came on time 19 of 19, arm down too; it survives being killed; Done works; pulse is live, about 2 s behind.

**Seen on his wrist 30 Dec** with the bare test app: the timer in the bar, the buzz 0.04 s after the end, and his Samsung answering. **Not proven:** Aven itself on the watch, that the phone wakes it when it was never opened, and what a workout costs in battery.

## The look
The phone's floor, tall digits and white button. Dark floor = rest. The sun comes out = go, so one glance is enough. Buzzes as on the phone: one = counted, two short = ten seconds left, three = go, four slow = the missed rest.

| In the gym | What happens |
|---|---|
| Set finished, sweaty hand | Done fills the bottom edge, about a third of the height is touchable |
| Did 7, not 8 | Tap the number, roll it or slide round the edge. No plus and minus |
| Wrong tap | "Fix set 1" stands small on top for the first 8 s of the rest, then the time of day; a tap up there brings it back, and the rest before it goes on where it would have been (over by now: quiet) |
| Superset, or the next exercise | The rest names the exercise and its weight |
| Phone in the locker | The watch holds the workout and hands the sets over later |
| Arm down | Outlines and "Rest until 18:43"; the screen may only change about once a minute, the buzz is exact |
| Gloves, sleeve | Not solved by the picture. The buzz works; a double pinch may be the answer if Samsung lets apps use it (confirmed on Pixel, not on Samsung) |
| 15 % battery | Pulse and the always-on screen go off. Timer, buzz and Done stay |

### Picked: the floor, not the black one (Omar, 30 Dec)
"The left one, it looks better. But does it have the amazing animation also?" He saw it beside a black version (picture 5). It moves in `watch-moving.mp4` and on the page (shared folder, README): Done splits into two buttons, the ring runs down, the sun comes in over the last ten seconds and fills the floor at Go.
- **Light, counted from the pictures, share of a fully white screen:** floor 23 % in a set, 20 % in the rest; the black one 21.5 and 19.6 %; arm down 2 %. So the floor costs almost nothing extra; the white button is most of it. Real battery use is not measured.
- **Google asks for black in every watch app** ([rule WO-V13](https://developer.android.com/docs/quality-guidelines/wear-app-quality)). Fine on his own watch; the Play Store may refuse it when friends get it. Arm down is black anyway.

## The watch's own Now Bar
**The timer can sit there.** Google's way in is an ongoing activity: a sign at the bottom of the watch face, one tap back to the app, with a countdown the watch draws itself.
- **Seen on his wrist 9 Dec:** the test app's sign stood there and one tap opened it (`native-app.md`). It was gone while Samsung blocked the app's notifications.
- **Seen by others:** on a Galaxy Watch8 other apps show a pill with a running countdown ([open project](https://github.com/Aragamiz/SuperIsland2NowBar)). By default only the sign shows; the numbers need one switch: Watch Settings, Advanced features, Now bar, Aven, "Icon and text".
- **Only his watch can say:** whether our numbers run there, what One UI 9 does, and whether a tap opens a list first when music plays too (reported as "+1").
- The phone's Now Bar is another thing, with Samsung's own list of apps.
- **30 Dec, 21:36, the test on his wrist:** "Yes, I see it. and I feel the buzz." The buzz came 0.04 s after the end and the watch reached his Samsung. A stopwatch ran too, so the bar showed only the sign and a tap opened a list of both.

### There for the whole workout (Omar, 30 Dec: "can it continue staying in the now bar when I have a training session? ... just in the tiny text, what's going on ... Like maybe it says bench.") BUILT

| Moment | The bar says |
|---|---|
| Lifting, or before the first set, and from Go on | `Bench 2`: the next set, exercise and number |
| Rest | `1:12`, running down, only the time |
| Paused | `Paused` |
| Every set done | `Done` |
| Finished, thrown away, or no sign of him for two hours | gone |

- **Nothing there ever slides** ("just that text doesn't keep rotating"). Tried on his watch, 30 Dec: **about seven letters stand whole**. `Bench 2/4` lost the 4, `Paused` stood whole, longer lines slide, and next to a running time the word is dropped.
- So every exercise has a word of at most five letters in both languages (`Names.kt`; a test goes through the whole catalogue). His own exercise takes one from its name, else `Set 2`.
- The line is put up again only when it changes. The watch draws the time itself.
- **Something else running** (tried with music, 30 Dec): only signs, and one tap opens a list with Aven on top. That is why Done must not depend on the bar: during a workout **Aven stays on the screen with the arm down** and is there when he raises it. Google does this for an app with an ongoing activity since Wear OS 5; his watch has to show it.

## How the two stay one (Omar, 30 Dec: "I want the watch and phone to sync seamlessly") BUILT
Start on the phone; Done, a changed weight, a pause, more time, Fix and finish on either one. One workout, one timer.
- **Two letters** lie between them (Google's Data Layer keeps a letter until the other is there, and wakes its app). The phone's: the whole workout, and which of the watch's notes it has read. The watch's: its notes ("Done, set 3, 18:41:07"), and for which rest it does the buzzing.
- **The phone keeps the workout.** The watch shows the phone's letter plus its own unread notes, worked out by the phone core's own rules (`Rules.kt`, `FromWrist.kt`, compiled into both). So a set counts on the wrist at once, near or far.
- **Apart in the middle of a set, or the phone in the locker:** he goes on on the watch, sets, rests, changed numbers. When they meet the phone does the notes in order, with the times they had. A note names a set or a rest, never a revision; what the workout has moved past does nothing. The same set done on both counts once.
- **Two clocks:** every time in a workout is the phone's. The watch measures how far its own is off, from the quickest of the last letters.
- **The phone keeps still** for a rest the watch has just said it has, on his arm and not charging. If the watch goes quiet, the phone does all of it.
- **Not yet: starting on the watch itself.** The phone has to leave today's workout ready for it first. Next round.

### Never dropped (30 Dec)
**One rule: a set he pressed Done on is in its own workout, on its own exercise, unless he takes it out himself.** Whichever device he pressed it on, however long the two were apart. A set that comes too late for the open workout goes to history as a line of its own (`FromWrist.late`), with its own time, and never touches a rest that is running.

| Meanwhile | What happens to the set |
|---|---|
| Finished on the phone, or closed as forgotten | It lands there. The workout ends at that set if it was later; two hours or more in between count as a pause |
| Finish on the phone before any set had arrived, so it was thrown away as empty | The workout comes back, finished |
| Thrown away by him with sets in it | Stays away, unless he went on with it on the watch after that |
| Another workout has begun, or the phone's sets went in another order | It lands in its own workout, in its own place |
| He swapped or took out the exercise on the phone | It keeps the exercise he did it on |
| The same set done on both | Counts once, with the first numbers |
| An Undo on the watch | Takes back only the Done it was for, never one pressed after it |
| A letter that didn't get through, a closed app, a restart, a full phone | The watch keeps its note until the phone says it has read it, and sends it again; the phone also looks for a waiting letter each time Aven starts |

**Checked** by `tests/contracts/watch-lost.test.ts`: random days of all of this in any order, 250 in every check and as many as asked with `AVEN_ORDERS` (6,000 passed 30 Dec; they found eight faults, in lost sets, stuck lines and a wrong length, all fixed). It plays a TypeScript copy of the watch's side; `FromWristTest.kt` holds the real one to it, note by note.
**Its limits:** the real link between the two is not in it, only his wrist shows that. A workout missing from history altogether (an older backup put back) keeps its late sets waiting. The rest after a set that came late isn't saved.

**The movement against the film he liked** (30 Dec, frame by frame, the page's own code beside the app's): Done into rest, the last ten seconds and Go are the same frame for frame. Fixed on the way: at Go the sun now comes first and the numbers 0.2 s after it, the clock ends on 0:00, and the big digits are pictures that grow and roll without jumping whole pixels. On purpose different: "0:03 over" shows from three seconds, the time of day stands where the page had a pulse, and at Go "Last time 62.5 × 7" stands for 15 s before "0:18 over".

## Buzzes: it gets him to the bar, and stops when he lifts (BUILT, not felt yet)
Omar, 30 Dec: "just because it doesn't need to be annoying, it still has to be effective. And use logic." Pictures 6 and 7.

| When | Wrist | Phone |
|---|---|---|
| Done | one light tick | nothing |
| 10 s left; **30 s when the next exercise is another one** | two short | nothing |
| Go | three | shows Go if he is using it, no buzz |
| 20 s later, arm not raised and nothing pressed | the same three, stronger, once | nothing |
| 2 min over | four long | shows it too |
| 5 min over | last one | buzzes too, "Still training?" |
| Watch off, flat or not answering | | the phone does all of it |

Start or Done stops everything. +2 min when the bar is taken is not built. Never both at once before five minutes. Another app open: Aven doesn't take the screen, the rest runs in the bar. Weak spot: a set started without pressing Start gets the 20 s and perhaps the 2 min buzz; the first is skipped once he has looked at the watch.

## Pulse
Shown small and saved with each set. **It never changes the rest by itself.** After a couple of weeks of real workouts, check whether a high pulse at the start of a set goes with fewer reps. Only then may it advise. The studies disagree: rest by pulse gave more reps than a fixed minute, but those men also rested longer; a fixed three minutes beat pulse in another.

Counting reps comes last, maybe never: miscounts are reported, and leg moves are often missed.

## The real rest, for the Coach later (BUILT)
Omar, 30 Dec: "the coach notices that too." Until now only the planned rest was kept. Each set now keeps the rest he really took after it, from phone and watch alike: `restAfter` with seconds, what the clock was set to, and whether he pressed Start. Without Start it runs to the next Done, so the lifting is in it. Pauses are left out; over half an hour is nothing. What the Coach says about it comes later.

**An idea of his, written down and not built:** an "overtimer", "+0:45" counting on past zero. The screen already counts up for three minutes after Go; the bar could.

## Next, in this order
1. **On his watch** (below): does a start on the phone wake it; the bar; Done; the buzzes.
2. Start a workout from the watch.
3. +2 min at Go, 15 % battery.
4. Pulse, only after his yes, saved for two weeks, then checked. Rep counting only if the rest proved itself.

## The watch test (about ten minutes, after his yes to that moment)
Code `src/watch/`: Kotlin, app id `dev.aven2.test` like the phone's test app and signed with its key, because the link needs both. **So never uninstall anything by that name on his Samsung: his real log is in it.** `watch.mjs` stops unless the address says it is a watch, and has no uninstall.
1. The phone needs a test app built from this branch or later (the letters are new). Update over the old one.
2. `AVEN_GRADLE=<gradle 9.4.1> node tools/native-app/watch.mjs build`. It runs the watch's tests too.
3. `adb pair`, `adb connect`, `AVEN_WATCH=<address>`, `AVEN_PHONE=<his phone>`.
4. `watch.mjs install`, and **don't open Aven on the watch**. Notifications are allowed by the PC, no pulse, nothing else.
5. `watch.mjs wake`: a pretend workout goes to the watch only; nothing of it is saved on the phone. Eight checks and five pictures. It stops, before it touches the watch, if a real workout is open or the phone's build is too old.
6. A real workout with him: start on the phone, Done on either, change a weight, pause, finish. `watch.mjs follow` writes down what the watch says.

Not judged yet, only his wrist can: smoothness, how the buzzes differ, reading it while moving, the touch edge, battery.

**On a computer:** `:app:testDebugUnitTest` in `src/watch` plays whole workouts between two pretend ones and with one pretend finger; `AVEN_PICTURES=<folder>` leaves every screen and a film there. The phone's side: `WristPhoneTest.kt` (`tools/native-app/kotlin-tests.sh`). In the cloud set `AVEN_MAVEN` (see `settings.gradle.kts`).

## Score (Claude's own, 30 Dec): 8.5 of 10
Weakest: never seen on a wrist, and it can't start a workout by itself. Thin digits, sweat and sliding round the edge are guesses until then. Next: battery is not measured.

## Sources
Now Bar text: [ongoing activity](https://developer.android.com/training/wearables/ongoing-activity), [which pattern is used](https://developer.android.com/reference/androidx/wear/ongoing/Status.Builder), [seven characters](https://developer.android.com/reference/android/app/Notification.Builder#setShortCriticalText(java.lang.String)).
Google: [what reaches the watch](https://developer.android.com/training/wearables/notifications/bridger), [Live Updates](https://developer.android.com/training/wearables/notifications/live-updates), [always-on](https://developer.android.com/training/wearables/always-on), [phone link](https://developer.android.com/training/wearables/data/overview), [one-handed gestures](https://developer.android.com/training/wearables/compose/one-handed-gestures). Samsung: [orange button](https://www.samsung.com/au/support/mobile-devices/customise-quick-button/), [rep counting](https://developer.samsung.com/health/blog/en/2022/02/16/tracking-exercises-with-galaxy-watch). [The update on his watch](https://www.sammobile.com/news/galaxy-watch-ultra-stable-one-ui-9-watch-update-released/). Pulse: [for](https://www.asep.org/asep/asep/JEPonlineFEBRUARY2017_Andrew_Buskard.pdf), [against](https://research.uok.ac.ir/_Pages/ResearchEn.aspx?Id=15919).
