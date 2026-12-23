# Native or web: the blur and motion test (2 Dec 2026)

Omar's question: does a native Android app give clearly smoother, more real blur and animation on his phone than the web app? He said "Yes, you can try" to one rough test. This file holds the evidence. The choice itself (web, native, or both) is his and goes in `docs/BRIEF.md` when he makes it.

## The test
One rough screen, built twice from the same numbers, so only the technology differs. It is a tech test, not a design: the colours and layout are a neutral guess of mine, not a look Omar approved.
- **Native:** Kotlin and Jetpack Compose (Google's own toolkit for Android screens), in `tools/native-blur-test/app/`. Release build, asks for the screen's fastest refresh rate.
- **Web:** one HTML page, `tools/native-blur-test/web/index.html`, opened in the phone's Chrome.
- **Same on both:** coloured cards that scroll by themselves (and by finger) over three drifting colour blobs; a frosted-glass bar at the top and a frosted-glass sheet you can drag and catch mid-flight; a "Tick set" button that rolls the number, fills a ring, pulses its stroke, squeezes the button and throws 14 dots; blur strength chips (Off, 12, 24, 40) and a switch to stop the motion; a frame meter (frames per second and slow frames in the last 5 seconds).
- **How the blur works:** web uses CSS `backdrop-filter: blur()`. Native records everything behind the glass into a layer and blurs it live with the phone's graphics chip (`RenderEffect`, Android 12+). No library on either side. Android's blur takes a "radius" while CSS takes a strength (sigma); the native code converts so both blur by the same amount.
- **Same motion:** the native springs are Compose springs; the web page runs the same spring maths (same damping and stiffness) every frame.

## How to run it
Double-click `tools/native-blur-test/run.bat` with the phone connected by USB debugging or paired Wi-Fi debugging. It builds the app, installs it, and opens the web version in the phone's Chrome through the cable (`adb reverse`, nothing is published).

## What is verified (2 Dec, on the PC)
- The native app builds (Gradle, offline from the PC's cache except two small libraries) and runs on the PC's Android emulator: live blur, drag, tick animation and burst all work. Screenshots checked.
- The web page runs in Chromium: same screen, drag, tick and burst work, no errors.
- **Not verified:** smoothness, banding and blur quality. The emulator has no real graphics chip (it showed about 27 fps) and the PC's browser pane is a background preview, so neither number means anything. Only Omar's S26 Ultra can judge this ("needs phone").

## On the phone (2 Dec, S26 Ultra, Android 17, paired over Wi-Fi)
Measured with the phone's own frame records (`dumpsys SurfaceFlinger --latency`: when each frame actually reached the screen) and, for native, `dumpsys gfxinfo`. Nothing touching the screen unless it says so.

| What | Frames on screen | Slow frames |
|---|---|---|
| Native, blur 24 | 120 fps (8.3 ms per frame) | 0 (gfxinfo: 0 janky, 0 missed deadlines over 1,326 frames) |
| Native, blur 40 | 120 fps | 0 |
| Native, blur 40, scrolling | 120 fps | 0 |
| Web twin in Chrome, blur 24 | 60 fps (16.7 ms per frame) | every frame misses 120 |
| Web twin, blur off | 60 fps | same: the blur is not the cause |
| Web twin, finger scrolling | about 65 fps (page meter) | |
| Pure CSS animation in Chrome, nothing else on the page | 60 fps | |
| Pure CSS animation in Chrome, finger moving | 120 fps | 0 |

What this means:
- **Android holds Chrome at 60 Hz whenever no finger is on the screen.** The phone's display service lists a frame-rate cap of 60 Hz on Chrome's app id (`frameRateOverride uid=10292 frameRateHz=60`) and lifts it only while a finger moves. The native app gets 120 Hz all the time. So everything that moves by itself in the web app runs at 60 on Omar's phone, however it is built: a tick animation after the finger lifts, a sheet settling, the rest timer, the Coach's reply arriving, the morning opening.
- While a finger moves, Chrome can reach 120, but only for browser-driven animation (CSS, transforms, scrolling). Script-driven frames stay near 60 (`docs/LESSONS.md` lesson 6, confirmed here: about 65).
- Live blur costs the native app nothing measurable at 120 Hz, even at the strongest setting. GPU time per frame was 13 to 17 ms at the 99th percentile, which the phone hides by working on two frames at once (0 missed deadlines). Blur is not free, though: a screen with many glass layers would need measuring.
- Native can drive any property at 120 (the ring's stroke, numbers, layout). On the web only transforms and opacity reach 120, and only while touched.

Fairness notes:
- The web twin drives its motion from script, which Chrome caps near 60 even with a finger down. The pure CSS probe settles the hands-off case: browser-driven animation is held at 60 too. The twin was not rebuilt with CSS, so during a drag it shows web slightly worse than web's best.
- The installed PWA (Aven runs as one) renders through Chrome, so it very likely gets the same cap. Not tested.
- Not checked: whether the 60 Hz cap on Chrome is a phone setting Omar could turn off.
- A native bug was fixed before these numbers: the native blur showed faint sharp text through the glass near the screen edges, because off-screen parts were empty when blurred. They are now filled with the page colour.

## Omar's verdict
2 Dec 2026, after reading the measurements: "Native is clearly better, I don't think I need to test it."

This verdict rests on the measured frame rates, not on a hands-on comparison: he did not try the two side by side. The numbers settle smoothness. They don't show how the blur looks to him (banding, softness, tint); that still needs his eyes once a real native screen exists.

It is evidence for the stack decision, not the decision itself. Which native route to take (for example Kotlin and Compose for Android only, or a cross-platform one, given the Coach is TypeScript and friends may use iPhones) is still open, and goes in `docs/BRIEF.md` when Omar decides.

## Third version: React Native (Expo), 3 Dec
After the verdict Omar asked which native route is easiest, since some friends may have iPhones. React Native with Expo runs on both phones and keeps the app in TypeScript, so the same screen was built a third time to see whether it keeps up with Compose.
- **Where:** `tools/native-blur-test/rn/` (`App.tsx` is the whole screen). Double-click `rn/run-rn.bat`. The heavy build files live in `D:\aven2-build\` because C: is nearly full (Omar's idea); only the source is in the repo.
- **Libraries (current versions, 3 Dec):** Expo SDK 58 with React Native 0.88. Blur: `expo-blur` 58 (`BlurTargetView` + `BlurView`, which uses Android's own `RenderEffect` blur through the Dimezis BlurView library). Springs and the frame loop: Reanimated 4.7, on the UI thread. Sheet drag: Gesture Handler 3.3. Blobs, ring and burst: Skia 2.14, drawn on the UI thread. Same numbers, springs and blur strength as the other two (the code converts expo-blur's "intensity" into the same blur).
- **Small differences, not fixable without patching the library:** the white tint is 0.44 instead of 0.45, and the library adds a faint grain texture to the glass.
- **Building on Windows needed two setup steps:** Windows long file paths turned on (Omar ran `turn-on-long-paths.bat`, 2 Dec) and CMake 3.31.6 in the Android SDK. Without them the build stops on a file path over 260 characters. Every React Native project on this PC needs both.
- **Size:** the app is 41 MB (Compose: a few MB). The first build downloaded about 2 GB and took about 10 minutes; later builds take about a minute.

Two mistakes of mine, found and fixed on the phone:
- **Crash on dragging the panel.** "Blur test (RN) keeps stopping" (Omar saw it). The log: `[Worklets] Tried to synchronously call a Remote Function`. The panel's release code runs on the UI thread, and it called a small helper (`spring()`) that was an ordinary JavaScript function, which React Native does not allow from that thread. Marking the helper as a UI-thread function (`'worklet'`) fixed it: 0 crashes since, over dozens of drags, taps and scrolls. It is a rule of how Reanimated works, not a stability problem in React Native, but it is the kind of mistake React Native allows and Compose does not. Earlier measurements were cut short by this crash, not by Omar using his phone as I first thought: after the crash my test swipes went into the app behind it.
- **Grey shade at the ends of the top glass bar.** `BlurTargetView`'s own background is not part of what the glass blurs, so the gaps around the cards blurred in as see-through. Fixed by putting the page colour inside it as a child (the same kind of edge fix the Compose version needed).

| What (S26 Ultra, after both fixes unless marked) | Frames on screen | Slow frames |
|---|---|---|
| React Native, blur 24, hands-off | 121 fps (8.3 ms) | 0 over 5 samples; gfxinfo 0 janky of 894 frames, 0 missed vsync |
| React Native, blur 40, hands-off (before the fixes) | 121 fps | 0; 0 janky of 933 |
| React Native, blur 24, finger scrolling the cards | 121 fps | 0 over 5 samples; 0 janky of 894 |
| React Native, blur 24, tapping Tick set repeatedly | 121 fps | 0 gaps; 12 janky of 864 (1.4 %) |
| **React Native, dragging the glass panel up and down** | 107 to 121 fps | about 1 slow frame a second, one second with 16; 36 janky of 1,754 (2.1 %) |
| **Compose, the same drags, same moment** | 118 to 121 fps | 1 slow frame in 8 seconds; 1 janky of 1,770 (0.06 %) |

What this means:
- **React Native keeps up with Compose on everything that moves by itself, on scrolling and on tapping:** 120 Hz all the time (the display lists 120 Hz for it, not Chrome's 60 Hz cap), and live blur costs nothing visible.
- **Dragging the glass panel was where it fell behind, and that is now fixed** (next section): about one dropped frame a second before the fix, none after.
- **Blur quality:** after the fix, the glass looks like the Compose one in phone screenshots: real, live, smooth, no banding seen. Judged from screenshots, not by Omar's eye.

Not checked: iPhone (needs a Mac or Expo's cloud build); a side-by-side of the two blurs at exactly the same scroll position.

## The drag frame drops: the cause, and a setting that sharply reduces them (3 Dec)
Omar: "Okay, let's just go with it." (the go-ahead for this check, smoothness being very important to him). Measured with `tools/native-blur-test/measure/measure.py` (new: same SurfaceFlinger method, plus where each slow frame spent its time), run by `measure/drag-matrix.sh`: 8 one-second samples per row, swipes alternating up and down, nobody touching the phone (the swipes are sent by the PC), each app restarted fresh before each row.

| Drag test, same moment | Late gaps between frames (over 12.5 ms) | gfxinfo janky |
|---|---|---|
| React Native as before, blur 24 | 9 of 1,008 (0.9 %), 1 or 2 in every sample | 8 of 1,335 |
| React Native as before, **blur off** | 9 of 1,008 (0.9 %) | 9 of 1,365 |
| Compose, blur 24 | 0 of 1,008 | 0 of 1,349 |
| **React Native with the fix**, blur 24 | **0 of 1,008** | 1 of 1,356 |
| React Native with the fix, repeated | **0 of 1,000** | 1 of 1,364 |

- **One drop per swipe:** each sample holds exactly one swipe, and before the fix the blur 24 run had 1 or 2 late gaps in every sample (the blur-off run in 7 of 8). So the drop very likely comes with each drag, though the log does not show where in the drag it fell, nor confirm the panel moved.
- **Not the blur:** with blur off the drag dropped exactly as many frames. The doc's earlier guess (each glass panel re-blurring the whole screen) was wrong for this.
- **What sharply reduces it:** one Reanimated setting, `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` (Reanimated is React Native's animation library). One line in `rn/package.json` (`reanimated.staticFeatureFlags`), a rebuild, nothing else changed. Why it works, from Reanimated's docs and source, not measured here: by default each new panel position goes through React Native's shared layout tree, which recalculates layout; the setting writes it straight to the view instead. The docs mention up to 4 times more frames in an artificial test.
- **With the setting on:** 0 late gaps in two runs (16 swipes); Compose also had 0. That is the only count on which they are level, not proof that they are equal: gfxinfo still counts 1 janky frame per run (Compose 0), and its reported 99th-percentile frame time was 15 and 18 ms (Compose 13). Sixteen scripted swipes is a quick check, not proof. The old build was always measured first and never re-run after the fixed one, so a change over the session (heat, background work) is not ruled out, though 0 against 9 is a clear gap. The two builds measured differ only in that setting (same app code, checked by file hashes); the button change below came after and was not in these runs.
- **Hands-off with the setting on** (the list scrolling under the glass by itself): 120 Hz, 0 late gaps in 3 samples. (The log's "121 fps" divided frames by the time between first and last, one too many; it is 120.) One thing to watch: in that run each frame took about 19 ms from start to finish, mostly graphics-chip time (16 ms), yet still came out every 8.3 ms because Android overlaps frames. The drag runs took about 10 to 11 ms a frame. "gpu-issue+swap" is time from sending the drawing to the frame being done, not pure graphics-chip work, and it covers only the app's last ~120 frames, so it does not show which frames were late. I have not found why this run was slower. It held, but it may mean little room to spare, so measure real heavy screens the same way.
- **The setting's catch: taps.** Reanimated's docs (feature flags page, read 3 Dec) say moves made this way are not seen by React Native's touch system, so React Native's own `Pressable` on a moved view can start a press and then silently drop the tap. The fix they recommend: buttons from `react-native-gesture-handler` (`Pressable`, `Touchable`, `GestureDetector`), which ask the real Android view. The test screen's buttons sit on the moving panel, so they now use gesture-handler's `Pressable`. Also from the docs: values written this way can be a frame out of step with layout changes, and later layout animations can start from stale values (another flag, `TRACK_SYNCHRONOUS_PROPS_IN_LAYOUT_ANIMATIONS`, exists for that).
- **What it does not cover:** only some properties take the fast path (Reanimated's list, checked in its source): transform (position, scale, rotation), opacity, elevation, background, border and shadow colours, corner rounding, outline. Text colour, sizes and anything that changes layout still go the slow way, so screens should move things with transforms. iPhone has its own matching setting (`IOS_SYNCHRONOUSLY_UPDATE_UI_PROPS`), not tested here. The fixed build's compile log shows the setting on (and off in the old one).
- **How the measuring could mislead (from GPT's review, checked):** SurfaceFlinger keeps only the last 128 frames (about 1.07 s at 120 Hz). Each sample waited 1.05 s plus the adb delay before reading, so the first frames of a swipe, maybe the very moment it starts, could have been pushed out before being read. The baseline still showed its drops, but some may have been missed. `measure.py` now waits 0.85 s and prints where in the window each late gap falls. The log's gfxinfo lines appear twice because the run used the version before that was cleaned up; the numbers are the same.
- **Limits of this test:** one phone, one build each, one 15-minute session, phone temperature not recorded. The swipes were 300 ms straight lines sent by the PC: no real finger, no fling. Only about a third of each one-second sample is dragging, so 0.9 % understates how often frames dropped during a drag. The longer 2 Dec drag test (36 janky of 1,754) was not re-run with the fix.
- A row with "Moving: off" is not in the table: with nothing moving, Android sends no frames between swipes, so its numbers (about 70 fps) measure idle time, not smoothness.
- **For the real app:** turn this setting on from the start, use gesture-handler's buttons everywhere, and re-run `drag-matrix.sh`-style checks on each heavy screen. Still to do on the phone: a real-finger drag, and a tap on the panel's button right after dragging it.
- **Second opinions:** Fable (a Claude model) first, then one outside call to GPT (gpt-6.2-sol, about $0.014, from a cloud thread, verbatim in `native-drag-2026-12-03/gpt-review.md`). GPT's verdict: "sound with fixes": keep React Native, treat the setting as a promising default to confirm, not a proven fix. Its points are applied above. Its cheapest proof, an off, on, off test on builds where only the setting differs, plus taps after a drag, is ready as `measure/sitting.sh` and waits for the phone. The Codex check stays owed until Omar says to use it.

### Proof run (3 Dec, 08:05; GPT's suggested test)
Two builds that differ only in the setting (gesture-handler buttons in both), each checked on the phone by file hash, swapped back and forth, 8 swipes per row, the new 0.85 s window. Log: `native-drag-2026-12-03/sitting.log`.

| Run | Late gaps (over 12.5 ms) | Samples with a late gap |
|---|---|---|
| Setting off, round 1 | 7 of 986 | 5 of 8 |
| **Setting on, round 1** | **1 of 1,000** | 1 of 8 (the first swipe after opening) |
| Setting off, round 2 | 7 of 908 | 6 of 8 |
| **Setting on, round 2** | **1 of 897** | 1 of 8 (the first swipe after opening) |

- **The drops follow the setting:** they fall from 7 to 1 when it is on and come back when it is off, twice, in alternating order. So the earlier result was very likely not a change over the session, and this is the evidence that the setting is the cause. It is two runs per setting on one phone, with off always first in each pair (Codex).
- **Not quite zero:** with the setting on, the very first swipe after the app opens had one late gap, both times; every later swipe had none. Most likely first-use warm-up (a first-time cost, not checked). The earlier on-runs (0 of 1,008) used the longer window that may have missed it.
- **Taps after a drag: 6 of 6 counted** in all three setups (setting on with gesture-handler buttons, setting on with React Native's own `Pressable`, setting off). The dropped-tap problem in Reanimated's docs did not show here, but these taps came 1.5 s after the panel stopped. The docs describe taps during or right after an animation, so gesture-handler buttons stay the rule.
- Still not tested: a real finger, and flings.
- **Codex check (3 Dec, verbatim in `native-drag-2026-12-03/codex-review.md`):** the evidence supports "sharply reduced" on this phone, not "removes": 7/986 → 1/1,000 → 7/908 → 1/897 late gaps, a late gap in 11 of 16 setting-off samples against 2 of 16 with it on. The method measures the screen's rhythm well but can't place a hitch inside a drag: nothing logs when the finger lands and lifts or checks the panel moved, so "one drop per second of dragging" has no measured base. The tap result holds only for taps after the panel settled (React Native's own `Pressable` also counted 6 of 6), so it says nothing for or against gesture-handler during motion; gesture-handler stays the rule because of Reanimated's docs, not this test.
- **The test that would settle it (Codex):** real fingers on the same phone, alternating which build goes first, drags and flings, and a tap on the moving button right after release, with touches, panel position, frames and button presses logged on one timeline. Not run, on purpose: Omar has had enough measuring sessions and called the drag "very, very smooth", so run it only if he ever feels a drag catch (decided 3 Dec).
