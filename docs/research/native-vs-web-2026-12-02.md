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
- **Size:** the app is 41 MB (Compose: a few MB). The first build downloaded about 2 GB and took about 10 minutes.

| What (S26 Ultra, same method as above) | Frames on screen | Slow frames |
|---|---|---|
| React Native, blur 24, hands-off | 121 fps (8.3 ms) | 0 over 5 samples; gfxinfo 0 janky of 930 frames, 0 missed vsync |
| React Native, blur 40, hands-off | 121 fps | 0; 0 janky of 933 |
| React Native, blur 40, finger scrolling the cards | 120 to 121 fps | 1 gap over 12.5 ms in 5 s; 6 janky of 936 (0.6%) |
| React Native, blur 40, tapping Tick set repeatedly | 120 to 121 fps | 1 gap in 5 s; 5 janky of 911 (0.5%) |
| React Native, dragging the glass sheet | 124 fps over the one short sample | 0 (only 0.24 s measured, see below) |

What this means:
- **React Native keeps up with Compose on smoothness here.** It gets 120 Hz all the time (the display lists a 120 Hz rate for it, like Compose, not the 60 Hz cap Chrome gets), and live blur at full strength costs nothing visible. GPU time per frame was 17 ms (99th percentile) at blur 24 and 7 ms at blur 40, about the same as Compose.
- **It is a touch less clean under load:** about 1 slow frame in 5 seconds while scrolling or tapping, against 0 for Compose. Tapping causes a few slow frames on the JavaScript side ("slow UI thread": 4) because the button press goes through JavaScript before the springs start. Nobody would notice 1 frame in 600, but it is the difference that shows up first when a screen gets heavier.
- **Blur quality:** real live blur, smooth and banding-free in the phone screenshot. Compared with the Compose screenshot, the React Native top bar shows a grey shade near its left and right edges that Compose does not have. Not explained yet; it may be the shadow or the library's edge handling.

Not checked:
- The sheet drag got only one short sample. During the measurement Omar started using his phone, so the test taps went into his apps and I stopped.
- The grey edge on the top bar, and a side-by-side of the two blurs at the same scroll position.
- iPhone: not tested (needs a Mac or Expo's cloud build).
