# The real app in React Native (from 3 Dec 2026)

Omar, 3 Dec, on setting up the real React Native app: "Yes, set up everything properly. ... I want this to be very, very polished ... exceptional with the best animations." React Native with Expo was decided the same day (`docs/BRIEF.md`, Stack).

The look is not decided. Omar is having the home-screen wallpapers made elsewhere and has not chosen icons or layout. Until he has seen a rough version on his phone and said yes, every screen in the app is a plain placeholder, labelled as one.

## Where things are
- `src/native/`: the Expo app. `App.tsx` is the placeholder screen. `data/` connects the shared engine to the phone's SQLite (stage 2). `ui/` holds the building blocks every real screen will use: `Press` (every tap), `Glass` and `GlassBackdrop` (live blur), `Sheet` (drag, flick, catch, rubber band), `FrameMeter` (a building tool, not part of any design). `plugins/withPhoneSetup.js` builds for the phone's chip and asks for its fastest refresh rate (120 Hz).
- `src/motion/`: plain TypeScript shared by the app and the tests. `physics.ts` is Apple's motion physics; `tokens.ts` the starting springs and press values. Tests: `tests/motion/physics.test.ts`.
- `tools/native-app/run.bat`: Omar double-clicks it with the phone connected. It copies the source to `D:\aven2-build\app` (C: is nearly full), installs the packages, checks the types, builds a release app and puts "Aven 2" on the phone. `run.bat build` only builds.

## Decisions (3 Dec)
- **Libraries** (the versions measured on the S26 Ultra on 2-3 Dec, `docs/research/native-vs-web-2026-12-02.md`): Expo SDK 58, React Native 0.88, Reanimated 4.7 (every animation runs on the UI thread), Gesture Handler 3.3, Skia 2.14 (anything drawn: rings, liquid shapes, bursts, charts), expo-blur 58 (live glass through Android's own blur).
- **Reanimated's `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` is on** in every build (`src/native/package.json`), because it very likely removes the dropped frames when dragging a glass panel. Not yet proven on the phone: the other thread's off, on, off run (`tools/native-blur-test/measure/sitting.sh`) decides it. If it fails, this setting comes out.
- **Every tap goes through `Press`**, built on gesture-handler's tap gesture, not React Native's `Pressable`: with the setting above, `Pressable` can drop taps on a view that moved. The squeeze starts on the UI thread when the finger lands, so it shows on the next frame.
- **Glass is live blur** (`Glass`), never a pre-blurred picture, because it cost nothing measurable at 120 Hz. Its edge fix from the blur test is built in. Tint, edge, radius and shadow are a look and wait for DESIGN.md.
- **Motion is springs**, using Apple's recipe (`appleSpring(duration, bounce)`, the same mapping as SwiftUI). Everyday motion has no bounce; Apple's playful spring (stiffness 100, damping 8) is kept for rare rewards such as a record. Drags release at the finger's speed, flicks land where iOS would land them (`projection`), and edges rubber-band with Apple's formula.
- **Exact springs, not Apple's 1/60 s steps.** The library left this open (stepped is "exactly Apple", exact is smoother on 120 Hz). The app uses Reanimated's exact spring: on a 120 Hz screen a 60-step spring would need blending between steps, and the two differ only for bouncy springs (24.0 % against 25.4 % overshoot for the playful one; 0 for every calm one). `appleSteps` stays for copying an animation exactly when a reference needs it.
- **Not decided yet, on purpose:** navigation (tabs or not depends on the layout), fonts, colours, icons, haptics strength. They come with the look.

## What the App UI Library can and can't do for the app
Omar thought it holds something that can copy animations exactly, from Apple or elsewhere. Read on 3 Dec (`C:\Users\Omara\Documents\Codex\2026-11-06\https-github-com-f-prompts-chat\outputs\App-UI-Library`):
- **It holds a method, not a library.** On 12 Nov two animations were copied from screen recordings by measuring every frame and rebuilding the motion in code, then comparing picture by picture: Apple Fitness's effort slider (0.78 % of pixels differ on average) and a liquid-glass pill that splits in two (0.29 %). Both are web pages (`aven-design/06-prototypes/`).
- **It holds Apple's real numbers.** `aven-design/04-motion/apple-physics-2026-11-12.md`: apple.com's spring engine, copied and matched to six decimals, plus iOS flick and rubber-band formulas. The code itself was lost with a temporary folder, so `src/motion/physics.ts` is a fresh build from those numbers; it reproduces the measured result (the stepped playful spring overshoots 24.0 %, live apple.com 23.98 %).
- **It holds the references:** about 15 zips of watched clips (`aven-design/04-motion/motion-library.md`) and the motion tokens of 18 Nov.
- **It can't be dropped into the app.** The two copies are web pages that use pictures lifted from the source videos (Apple's art can't ship, and the brief says never copy a screen). What carries over is the motion: everything those copies did (springs, a liquid shape with a neck that splits) can be done in the app with Reanimated and Skia at 120 Hz.
- **So the plan for animations:** once the look is approved, each signature moment (ticking a set, the rest timer, a record, the Coach answering...) gets a reference clip from the library, its motion is measured and rebuilt on our own look, and the copy is checked frame by frame against the clip, then judged on the phone.

## Stages
1. **Foundation (done 3 Dec, this branch).** The Expo app, the motion module with tests, `Press`, `Glass`, `Sheet`, `FrameMeter`, the placeholder screen, the double-click build.
2. **Data and offline saving (in progress, 3 Dec).** Done so far:
   - The engine talks to one small storage interface (`src/engine/store.ts`) with two backends: IndexedDB for the web (the old code, moved, same behaviour) and SQLite for the app (`src/engine/sqlite.ts`, same four stores, each value as JSON text, actions read back by time then id, like IndexedDB's index).
   - The engine, workout, backup-import and app-store test suites run a second time on SQLite (`tests/engine/sqlite-backend.test.ts`, Node's built-in SQLite) and all pass. A full disk is now also recognised from SQLite's own error ("database or disk is full"), so the phone shows the same "out of space" message; the two full-disk tests fail the way each backend really fails (`diskFull` in `tests/engine/helpers.ts`).
   - In the app: `src/native/data/expoSql.ts` (expo-sqlite, each engine transaction on its own exclusive connection, WAL with full sync so a crash never leaves a half-written file) and `src/native/data/polyfills.ts` (what Hermes may lack: secure random ids and SHA-256 via expo-crypto, `structuredClone` as a JSON copy, which is exact because the engine only keeps plain JSON data).
   - The placeholder sheet runs a data check on every launch, on the phone, in a throwaway database (`src/native/data/selfTest.ts`): time zones, a save, the save still there after reopening, undo, a backup with its checksum.
   Still to do: the real database and its start-up, old Aven in through its backup file (the one-tap copy reads the web app's storage, which a phone app can't see), a backup out through the share sheet, and an outside check before calling it done (Omar's data).
3. **The Coach in the app.** The Coach code is plain TypeScript and calls Claude with `fetch`, which React Native has. The key goes in the phone's secure storage. The exam must score the same before and after.
4. **Screens.** Only after Omar's wallpapers and his yes on a rough version on his phone.

## Score before going ahead (3 Dec, Claude)
7 of 10. The libraries are the ones measured at 120 Hz on his phone, the physics are Apple's measured numbers with tests, and nothing here fixes a look he hasn't approved. Biggest weakness: none of it has been felt on his phone yet in the form of a real app. A real app has navigation, many glass layers, a keyboard and long lists, and the drag fix is likely, not proven. The placeholder screen is the first check of that; real screens will be the real one.
