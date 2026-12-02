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
- **Dragging the glass panel is where it falls behind.** Compose stays clean; React Native drops about one frame a second, with the occasional short burst. Still close to 120 and far smoother than the web's 60, but it is a real, measured gap, and the first one to watch on a screen with more glass. A likely cause: each React Native glass panel re-blurs the whole screen every frame (that is how the blur library works), so a moving panel costs more than in Compose, where each panel blurs only its own area. Not tested further.
- **Blur quality:** after the fix, the glass looks like the Compose one in phone screenshots: real, live, smooth, no banding seen. Judged from screenshots, not by Omar's eye.

Not checked: iPhone (needs a Mac or Expo's cloud build); a side-by-side of the two blurs at exactly the same scroll position.
