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
Double-click `tools/native-blur-test/run.bat` with the phone plugged in by USB (USB debugging on). It builds the app, installs it, and opens the web version in the phone's Chrome through the cable (`adb reverse`, nothing is published).

## What is verified (2 Dec, on the PC)
- The native app builds (Gradle, offline from the PC's cache except two small libraries) and runs on the PC's Android emulator: live blur, drag, tick animation and burst all work. Screenshots checked.
- The web page runs in Chromium: same screen, drag, tick and burst work, no errors.
- **Not verified:** smoothness, banding and blur quality. The emulator has no real graphics chip (it showed about 27 fps) and the PC's browser pane is a background preview, so neither number means anything. Only Omar's S26 Ultra can judge this ("needs phone").

## On the phone
_Waiting for the phone to be plugged in._ To fill in: frame meter on both sides at each blur strength, the system's own frame report for the native app (`adb shell dumpsys gfxinfo dev.aven2.blurtest`), and Omar's verdict in his words.
