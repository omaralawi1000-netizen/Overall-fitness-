# The workout on his watch

30 Dec 2026. **PROPOSED: look and plan. Nothing is built, and nothing gets built or installed before Omar has seen the pictures and said yes.**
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
| Keeps talking | Four slow buzzes after two minutes, then +2 min or Done |
| Phone in the locker | The watch holds the workout and hands the sets over later |
| Arm down | Outlines and "Rest until 18:43"; the screen may only change about once a minute, the buzz is exact |
| Gloves, sleeve | Not solved by the picture. The buzz works; a double pinch may be the answer if Samsung lets apps use it (confirmed on Pixel, not on Samsung) |
| 15 % battery | Pulse and the always-on screen go off. Timer, buzz and Done stay |

### More native? (Omar asked 30 Dec: "Should we make it look like more native? Or what do you think?")
PROPOSED, picture 5, no answer yet. Claude's pick: the more native one. Black behind the set and the rest, flat dark second button, the clock on top, a thicker ring in the floor's own sunlight. Aven's tall digits and white button stay. The floor lights up only at Go, for about three seconds, then black with a full ring, so a late glance still says Go. Swipe back leaves the screen without ending the workout; the ring's edge scrolls numbers.
- **For black:** Google asks for it in every watch app ([rule WO-V13](https://developer.android.com/docs/quality-guidelines/wear-app-quality)), and breaking a rule can stop the app in the Play Store. It also uses less battery and hides the edge of the glass. No good reason against it found.
- **The floor at Go bends that rule.** Fine on his own watch. If friends get it through the Play Store it may be refused; then the full ring alone does the job.

## Pulse
Shown small and saved with each set. **It never changes the rest by itself.** After a couple of weeks of real workouts, check whether a high pulse at the start of a set goes with fewer reps. Only then may it advise. The studies disagree: rest by pulse gave more reps than a fixed minute, but those men also rested longer; a fixed three minutes beat pulse in another.

Counting reps comes last, maybe never: miscounts are reported, and leg moves are often missed.

## Build, in steps (each ends on his wrist)
1. **The link**, with the small test app that exists: about 20 minutes with his phone and watch. Also see whether Rest over already arrives today.
2. **Timer, buzzes and Done.** The first version worth wearing.
3. **Phone in the locker.** The biggest piece, see below.
4. Fix, other reps and weight, missed rest, arm down, 15 %.
5. Pulse, saved for two weeks, then checked.
6. Rep counting, only if the rest proved itself.

What step 3 changes in today's code: `Wrist.kt` sends only the next set's id, exercise and rest end, and holds one unsent Done. A second Done made offline would be refused as stale (`Rules.kt`, `forRev != stateRev`). So the watch needs the whole workout with kilos and reps, its own rest, and a list of sets with their own times. The restless-finger rule sits in `Receivers.kt` and must cover the watch too. When the watch buzzes, the phone stays quiet.

## Score (Claude's own, 30 Dec): 8 of 10
Weakest: never seen on a wrist. Thin digits, sweat and sliding round the edge are guesses until then. Next: battery is not measured.

## Sources
Google: [what reaches the watch](https://developer.android.com/training/wearables/notifications/bridger), [Live Updates](https://developer.android.com/training/wearables/notifications/live-updates), [always-on](https://developer.android.com/training/wearables/always-on), [phone link](https://developer.android.com/training/wearables/data/overview), [one-handed gestures](https://developer.android.com/training/wearables/compose/one-handed-gestures). Samsung: [orange button](https://www.samsung.com/au/support/mobile-devices/customise-quick-button/), [rep counting](https://developer.samsung.com/health/blog/en/2022/02/16/tracking-exercises-with-galaxy-watch). [The update on his watch](https://www.sammobile.com/news/galaxy-watch-ultra-stable-one-ui-9-watch-update-released/). Pulse: [for](https://www.asep.org/asep/asep/JEPonlineFEBRUARY2017_Andrew_Buskard.pdf), [against](https://research.uok.ac.ir/_Pages/ResearchEn.aspx?Id=15919).
