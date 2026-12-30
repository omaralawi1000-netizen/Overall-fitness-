# The workout on his watch

30 Dec 2026. **Look picked: the left one, the gym floor behind set and rest. How it behaves: PROPOSED. Nothing is built or installed on his watch before his yes.**
His words: "I wanted to like buzz and I want to see the live timer... clever things that would genuinely help me... be more effective and efficient in the gym." On pulse in the rest: "I don't know if it's good. We can test it."
Pictures and how to remake them: shared folder `aven2/watch-2026-12-30/`. Wrestling: he trains without the watch, so nothing there may depend on it.

## What his watch can do
Galaxy Watch Ultra 47 mm (SM-L705F), round, 480 × 480, Wear OS 6 on 9 Dec. It has **no turning crown**: a touch edge, three side buttons. The orange button takes only Samsung's own list; no proof that an app can be put on it.

**Without an app on the watch**
- Rest over should already reach it, with Done, as an ordinary notification. By the code and Google's rules; **never seen on his watch**. Usually only while the phone isn't in use, and only if Galaxy Wearable allows Aven.
- The live timer doesn't: a card that stays put (`setOngoing`) isn't sent to the watch. Our own buzz patterns don't travel either.
- Wear OS 7 (One UI 9 Watch, coming to his model since about 20 Dec) can show phone Live Updates, but Google says "not guaranteed" and our locked-phone card is our own layout, which can't be one.

**With our own app: proven on his wrist 9 Dec** (`native-app.md`, "Stage 0, the watch proving step"; must-haves in `contracts.md`, "Open points for the watch app"): the buzz came on time 19 of 19, arm down too; it survives being killed; Done works; pulse is live, about 2 s behind.

**Not proven:** the real link between his phone and watch (only the emulator's), and what a workout costs in battery.

## The look
The phone's floor, tall digits and white button. Dark floor = rest. The sun comes out = go, so one glance is enough. Buzzes as on the phone: one = counted, two short = ten seconds left, three = go, four slow = the missed rest.

| In the gym | What happens |
|---|---|
| Set finished, sweaty hand | Done fills the bottom edge, about a third of the height is touchable |
| Did 7, not 8 | Tap the number, roll it or slide round the edge. No plus and minus |
| Wrong tap | "Fix set 1" stands on top for the first 15 s of the rest; after that a tap on the pulse opens it |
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

### There for the whole workout (Omar, 30 Dec: "can it continue staying in the now bar when I have a training session? ... just in the tiny text, what's going on ... Like maybe it says bench.") PROPOSED, picture 8

| Moment | The bar says |
|---|---|
| Lifting, or before the first set | `Bench 2/4` |
| Rest | `1:12 Bench`, running down |
| Rest, another exercise next | `0:48 Row`: the name is always what he does next |
| Late | `Go 0:20`, counting up |
| Paused | `Paused` |
| Finished, thrown away, or no sign of him for two hours | gone |

- **Length:** nobody writes a limit for the watch. Google's advice for the same kind of chip on the phone is 7 characters, with no promise. So: at most about ten, one word per exercise ("Pulldown", "Incline"), and `Set 2/4` for an exercise without a short name. The time stands first, so that if something is cut it is the name. `watch-proof.mjs link-words` shows where Samsung cuts.
- **Time and text together:** one line with two places, a text and a running time (`Status` with `TextPart` and `TimerPart` or `StopwatchPart`). The watch draws the time itself; the app only speaks up when something changes, a few times per set. If several patterns are given, the first complete one is used, not the one that fits.
- **App closed:** the line belongs to the notification, not to the app's screen, so leaving the app doesn't remove it. Killed on purpose on 9 Dec, the test app came back by itself. Force stop, or blocked notifications, takes it away.
- **Started on the phone, watch app never opened:** the watch app has to be woken by the phone and put the line up. Not tried; the first thing to prove when building.
- **Something else running:** with a stopwatch or music, Samsung may show only signs, and a tap opens a list. We can't change that.

## Buzzes: it gets him to the bar, and stops when he lifts (PROPOSED)
Omar, 30 Dec: "just because it doesn't need to be annoying, it still has to be effective. And use logic." Pictures 6 and 7.

| When | Wrist | Phone |
|---|---|---|
| Done | one light tick | nothing |
| 10 s left; **30 s when the next exercise is another one** | two short | nothing |
| Go | three | shows Go on top if he is using it, no buzz |
| 20 s later, arm not raised and nothing pressed | the same three, stronger, once | nothing |
| 2 min over | four long | shows it too |
| 5 min over | last one | buzzes too, "Still training?" |
| Watch off, flat or not answering | | the phone does all of it |

Start or Done stops everything. +2 min when the bar is taken. Never both at once before five minutes. Another app open: Aven doesn't take the screen, the rest runs in the bar. Weak spot: a set started without pressing Start gets the 20 s and perhaps the 2 min buzz; the first is skipped once he has looked at the watch.

## Pulse
Shown small and saved with each set. **It never changes the rest by itself.** After a couple of weeks of real workouts, check whether a high pulse at the start of a set goes with fewer reps. Only then may it advise. The studies disagree: rest by pulse gave more reps than a fixed minute, but those men also rested longer; a fixed three minutes beat pulse in another.

Counting reps comes last, maybe never: miscounts are reported, and leg moves are often missed.

## Build, in steps (each ends on his wrist)
1. **One short watch test** (below): the Now Bar and the phone link in one go.
2. **Timer, buzzes and Done.** The first version worth wearing.
3. **Phone in the locker.** The biggest piece, see below.
4. Fix, other reps and weight, missed rest, arm down, 15 %.
5. Pulse, saved for two weeks, then checked.
6. Rep counting, only if the rest proved itself.

What step 3 changes in today's code: `Wrist.kt` sends only the next set's id, exercise and rest end, and holds one unsent Done. A second Done made offline would be refused as stale (`Rules.kt`, `forRev != stateRev`). So the watch needs the whole workout with kilos and reps, its own rest, and a list of sets with their own times. The restless-finger rule sits in `Receivers.kt` and must cover the watch too. When the watch buzzes, the phone stays quiet.

## The watch test, ready to run after his yes (about ten minutes)
A bare timer, no Aven look, in the small test app from 9 Dec (its linked build). **It only looks:** his Samsung's test app holds his real log, so the app on the watch can't write a set, and `link-proof` (which makes a pretend workout) now refuses a Samsung. It passed 4 of 4 on a pretend watch on the PC (30 Dec, told by the PC thread, before the three later fixes here); it has not run on a real one.

Every command first asks the address whether it is a watch and stops if not: the watch app has the same id as the phone's test app, so `link-uninstall` aimed at the Samsung would have removed his log.

**On the PC** (repo's `tools/native-app`, this branch):
1. `gradle :app:assembleLinkedDebug` in `watch-proof/` (Gradle 9.4.1 worked here). It needs the test key in `~/.aven2-keys`.
2. `adb pair <address> <code>`, `adb connect <address>`, then `AVEN_WATCH=<address>`.
3. `node tools/native-app/watch-proof.mjs link-install`, then `link-bar first`.
4. He switches the bar to "Icon and text". `link-bar text`, and once more with music playing: `link-bar music`.
5. `link-uninstall`, and he turns Wireless debugging off.

It reports four things (does the watch reach the phone, does the phone answer, does one tap open the app, did the buzz come on time) and saves three pictures of the watch face each time. Two of them are four seconds apart: the number must have moved. No answer from the phone can also mean its build lacks the listener.

**Omar:** watch on, near the PC, same Wi-Fi.
1. Watch: Settings, Developer options, Wireless debugging, Pair new device. Read out the code and the address while that screen is open.
2. Nothing to allow, normally: the PC gives the app notifications and activity, **not pulse**, and he has to say yes to those two first (asked, not answered 30 Dec). If Samsung still blocks its notifications, the PC says so and he turns them on in Settings, Notifications.
3. When asked: Settings, Advanced features, Now bar, pick the app, "Icon and text". Later: start some music.
4. Say if you felt the buzz.

**Not in this test:** whether Rest over already reaches the watch. He sees that at his next real workout with the test app: does the watch buzz when the phone is locked?

## Score (Claude's own, 30 Dec): 8.5 of 10
Weakest: never seen on a wrist. Thin digits, sweat and sliding round the edge are guesses until then. Next: battery is not measured.

## Sources
Now Bar text: [ongoing activity](https://developer.android.com/training/wearables/ongoing-activity), [which pattern is used](https://developer.android.com/reference/androidx/wear/ongoing/Status.Builder), [seven characters](https://developer.android.com/reference/android/app/Notification.Builder#setShortCriticalText(java.lang.String)).
Google: [what reaches the watch](https://developer.android.com/training/wearables/notifications/bridger), [Live Updates](https://developer.android.com/training/wearables/notifications/live-updates), [always-on](https://developer.android.com/training/wearables/always-on), [phone link](https://developer.android.com/training/wearables/data/overview), [one-handed gestures](https://developer.android.com/training/wearables/compose/one-handed-gestures). Samsung: [orange button](https://www.samsung.com/au/support/mobile-devices/customise-quick-button/), [rep counting](https://developer.samsung.com/health/blog/en/2022/02/16/tracking-exercises-with-galaxy-watch). [The update on his watch](https://www.sammobile.com/news/galaxy-watch-ultra-stable-one-ui-9-watch-update-released/). Pulse: [for](https://www.asep.org/asep/asep/JEPonlineFEBRUARY2017_Andrew_Buskard.pdf), [against](https://research.uok.ac.ir/_Pages/ResearchEn.aspx?Id=15919).
