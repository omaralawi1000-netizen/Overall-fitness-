# The real app in React Native (from 3 Dec 2026)

Omar, 3 Dec, on setting up the real React Native app: "Yes, set up everything properly. ... I want this to be very, very polished ... exceptional with the best animations." React Native with Expo was decided the same day (`docs/BRIEF.md`, Stack).

The look is not decided. Omar is having the home-screen wallpapers made elsewhere and has not chosen icons or layout. Until he has seen a rough version on his phone and said yes, every screen in the app is a plain placeholder, labelled as one.

## Where things are
- `src/native/`: the Expo app. `App.tsx` puts it together (see "How the app is put together"); the home is `home/`, each tab's part is in `screens/`, and the placeholder "Lab" is `screens/you/Lab.tsx`. `data/` connects the shared engine to the phone's SQLite (stage 2). `coach/` is the Coach (stage 3, `docs/coach/IN-APP.md` "On the phone"); any screen opens it with `openCoach()` from `coach/open.ts`. `ui/` holds the building blocks every real screen will use: `Press` (every tap), `Glass` and `GlassBackdrop` (live blur), `Sheet` (drag, flick, catch, rubber band), `FrameMeter` (a building tool, not part of any design). `plugins/withPhoneSetup.js` builds for the phone's chip and asks for its fastest refresh rate (120 Hz).
- `src/motion/`: plain TypeScript shared by the app and the tests. `physics.ts` is Apple's motion physics; `tokens.ts` the starting springs and press values. Tests: `tests/motion/physics.test.ts`.
- `tools/native-app/run.bat`: Omar double-clicks it with the phone connected. It copies the source to `D:\aven2-build\app` (C: is nearly full), installs the packages, checks the types, builds a release app and puts "Aven 2" on the phone. `run.bat build` only builds.

## Omar's data on the phone (real from 3 Dec, 12:13)
Aven 2 on his phone holds his real data since he brought in old Aven's backup on 3 Dec. From then on:
- Install only over the top (`adb install -r`, which run.bat does): the data stays. Never uninstall Aven 2, never "Clear storage", never `pm clear`: each one deletes his data. If an install fails (for example "signatures do not match"), stop and fix the build; never uninstall to get past it.
- Every build folder signs with the same key (Expo's template key), so builds from `D:\aven2-build\app` and `D:\aven2-build\home` update each other in place (checked 3 Dec: the 11:23 update kept the app's data).
- The data is `aven2.db` in the app's own storage, which a release build doesn't let adb read. The launch check uses its own throwaway file and never touches it.
- Backups: You, "Save a backup" (since step 76 Android's own save window: Drive, Downloads or anywhere). The files he brought in from stay in his phone's Downloads, with copies on the PC in `D:\aven2-build\omar-backups\` (outside git, never committed).
- Automatic backup (3 Dec, the coordinator's call under Omar's "You decide"): on by default. Once a day, three seconds after the app opens or comes back to the front, a full backup is written as a new file, `aven2-auto-<day>-<time>.json`, to the folder he picks once in the Lab's "Your data" card (Android keeps the permission), or inside the app (`backups/` in its own storage) until he picks one; that copy is lost if the app is removed, and the card says so. The card lists every saved copy ("not found" when its file is missing), and tapping one shows what it would bring back, then "Bring it in", the same steps as a picked file. A copy counts only once it is read back whole, its digest (SHA-256 of the whole file) taken, and written down; only then do old ones go, and only in the same place. Deleting keeps anything not proven safe to delete: each run reads every copy of that place and compares digests; only copies proven to be the same bytes count, the newest 7 of those and the one holding the most records stay, and older proven ones are deleted, each looked at again right before and only while the backup is on. A copy that can't be read just now is left alone and takes none of the 7 places; a changed file is no longer the app's and is forgotten, never deleted; a missing one is marked and forgotten after two weeks. Records are counted, not bytes (a backup can grow while records are deleted); that protects the fullest copy, not every record ever kept: a record deleted and another added leave the count the same. No copy is made while the app holds no records, or data from a newer version it can't fully read. If the folder fails, that day gets one copy inside the app and the card says why; after any failure the next automatic try waits an hour (a clock set back doesn't stretch it, in the same run of the app or after a restart). Settings are kept in SQLite (all or nothing); if they can't be read, or are in a shape this version doesn't know, nothing is copied or deleted until the next start; if a new copy can't be written down, its file is taken back and nothing more is written until the app opens again. A copy that would not pass the restore check is kept (it is still his data) but never counts among the 7, and no old copy goes that day; the fullest copy is looked at again before each delete; more than 11 copies kept in one place puts a warning on the card; a write cut short is taken back only when the file holds the start of its own text. Codex looked four times on 3 Dec and blocked each. After the third, deleting was turned round from "delete unless something looks wrong" to "keep unless proven safe"; the fourth confirmed its three High points from the third were fixed and found new ones that mostly need abnormal conditions (a damaged database row, another app editing the folder mid-scan, settings saved in an odd shape, a phone too full to save settings, a backup file without its date). Those were fixed as above, and the rounds stopped there, like the importer's. Known limits, accepted: a write cut short whose delete fails too, or a file that can't be read back at all, stays unlisted (only taking space); a file swapped in during the few milliseconds between the last look and the delete would be deleted; picking a new folder while a copy is being made can put two copies in it; the digest is of the text as read, so a byte change that reads as the same text is not seen; a folder Android names only by a number shows as that number; the backup is built and checked on the JS thread once a day, tens of milliseconds each for his 2,126 records (Codex measured 33 ms for building it on a PC). Tests (3 Dec, after the fourth look): the whole daily run moved into `src/engine/autoBackup.ts` with the phone's files, settings, clock and engine handed in, and `tests/engine/auto-backup-run.test.ts` runs it day by day on a stand-in phone with the faults Codex found by hand (23 tests: a fullest copy that fails one read or changes mid-check, a copy changed right before its delete, moved, unreadable and edited files, a phone that says a readable file isn't there, a list that can't be saved, Turn off while checking, while exporting and while the folder fails, a phone too full to save anything, a slow failure, odd settings, a cut-off or swapped write, a change between the check and the copy, an unrestorable copy, refused deletes, a failing folder and a newly picked one, two copies in the same second, a clock set back). Each of 29 safety rules was broken on purpose once and a test failed every time. Writing them found one more: a clock set back held off retries until the app restarted; fixed. A fifth Codex look checked the move: no behaviour change on a phone beyond that fix (the folder inside the app is now made once per start, as before the move); it named gaps in the first 19 tests, now closed. Not in these tests, the phone's own side: the folder picker, the timer after opening, the Lab's previews, a folder changed while a copy is being made. One limit made plain: Turn off stops every delete of an old copy, but the copy being made at that moment is still taken back if its write fails or its list can't be saved. Checked on the emulator after the move: the old settings load, picking the folder saves a copy that passes the restore check, a restart makes no second copy that day, the copy preview opens. Rules and the run `src/engine/autoBackup.ts` (tests `tests/engine/auto-backup.test.ts` and `tests/engine/auto-backup-run.test.ts`); Android's files, settings, folder picker and timing `src/native/data/autoBackup.ts`.
- What came in on 3 Dec: old Aven's export that day held only his first day of workouts and food (4 Oct, the same as his 5 Oct backup) plus the watch's data; his full October (20 workouts, 202 food entries, 10 weigh-ins, routines, memory) is in his 2 Nov backup. The build he imported with was older than the saved-foods import, so his saved meal didn't come over; bringing the same file in again adds it.
- A later old Aven file can give the watch's activities new ids (old Aven re-syncs Health Connect after a reset: 107 of the same activities in his 2 Nov and 3 Dec files). The import treats an activity with a Health Connect id as that id (all its copies in a file come in once) and one without as its own old id (old Aven makes ids unique, so two hand-logged entries are two, however alike). It is already here when a record carries its old id or its Health Connect id. Otherwise, so that one brought in before Health Connect's id was kept is still recognised, an activity with a Health Connect id and a record without one (or the other way round) are the same when type, name, start and length all match; each record pairs with one activity and as many pair as can, so the order the files come in never decides. Of several records that are one activity, one still here wins, then one deleted by hand (it stays deleted), then one an Undo took back. A record here keeps its Health Connect id when a copy without one brings it back. Codex checked it five times (3 Dec); each round's cases are tests on both databases, and taking out any one of these rules makes a test fail. Its fifth look found all of the fourth round's cases fixed and preview and write agreeing in 768 checks over every order of four made-up files, and still asked for more; what is left needs files old Aven doesn't make (a watch activity and a hand-logged one at exactly the same type, name, start and length, or one old id with two Health Connect ids), and is listed above `sameActivities` in `src/engine/importOld.ts`. Checked on copies of all four of his files (5 Oct, 25 Oct, 2 Nov, 3 Dec) in all 24 orders, both on a fresh install and from the phone as it is today (48 runs): every run ends at 2,126 records and 671 activities (643 + 135 - 107), none doubled, every preview equal to what was written, and each file a second time adds nothing (`tests/engine/backup-import.test.ts`). Known limit: activities brought in by the builds before this fix kept no Health Connect id, and a match by type, name, start and length is not remembered, so a later file holding a different activity at exactly that start and length could pair with it instead; watch starts do not change.

## Decisions (3 Dec)
- **Libraries** (the versions measured on the S26 Ultra on 2-3 Dec, `docs/research/native-vs-web-2026-12-02.md`): Expo SDK 58, React Native 0.88, Reanimated 4.7 (every animation runs on the UI thread), Gesture Handler 3.3, Skia 2.14 (anything drawn: rings, liquid shapes, bursts, charts), expo-blur 58 (live glass through Android's own blur).
- **Reanimated's `ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS` is on** in every build (`src/native/package.json`), because it sharply reduces the dropped frames when dragging a glass panel: off, on, off, on on the phone gave 7, 1, 7, 1 late gaps per 8 PC-sent swipes (`docs/research/native-vs-web-2026-12-02.md`; Codex agrees with "sharply reduced", not "removed"). A real-finger run is still to do.
  With it on, never animate an `Image` itself (`Animated.Image`): its props written on the main thread make the picture send an event that Reanimated takes inside its own write, and the app froze until Android closed it (two ANRs on the OnePlus, 13 Dec). Fade a view around a plain Image instead; `tests/repo/native-rules.test.ts` checks it.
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

## The home (23 Dec 2026)
The page Omar approved on 23 Dec ("Yes, looks very good") on his own records. The look and the motion: `docs/DESIGN.md` 0.
Every home before it (3 Dec's three guesses, 6 Dec's widgets, 9 Dec's story of DESIGN.md 9) is out of the code; git has them.

**Three parts, each knows one thing**
- **What it says:** `src/home/home.ts` makes one plain object (`HomeDay`) from the records and the clock: five moments
  (`moments.ts`), the week and the widgets (`cards.ts`), the open workout, the last one finished. `today.ts` reads the day,
  `usual.ts` what they usually eat and when they train. Missing is said as missing, never as zero. Danish and English.
- **What it looks like:** `src/native/home/page/`: the page, WebGL and all, in a WebView. It only draws a `HomeDay` and says
  what was touched. The app calls `AVEN.day/insets/pause/hold/back`; the page posts `press`, `tab`, `coach`, `you`, `ink`,
  `layer`, `at`. It draws its own bar, pill and open workout, because glass there is made from the place behind it.
- **What a press does:** `src/native/home/Home.tsx`. Two presses write (a usual meal, back from a break: `src/home/press.ts`),
  each one engine action, decided from the records at the press and never twice, with Undo in the pill for 10 s, as in every note. The rest open
  something: the workout, a practice's own log, Food, a lift's history, the phone's clock (`data/phoneClock.ts`).
- **The alarm is the phone's, not ours.** Set hands the time to the phone's own clock app, for the next time it is that
  o'clock (so it isn't offered while that is still today). The pill says "Alarm set for 06:30" only once Android itself
  names a new next alarm, whoever set it; if that never comes, it asks him to look. Then the button is Change, which opens
  the clock's list. No Undo: Android has no sure way to take an alarm away again. **Not tried on a phone yet.**

**Rules that cost something to learn**
- **Nothing may fade, clip, round or blur the WebView.** On the S26 (Vulkan) that kills the app's drawing; the emulator hides
  it (3 Dec). It only moves on and off the screen, and it waits while something covers it (`pictureCover`).
- **Whatever the chip does for the first time stops every picture** (0.4 to 0.9 s on the OnePlus for a new place). So it is
  done while the place rests (`prep` in `page/places.js`), and a flight waits on the ground for it, never in the air.
- **Fetch early, so that wait stays short.** The pictures of the place after next come in during the flight (`early`), and a
  place's own pictures are unpacked three at a time (`lane`). While a finger rests on the place, or a flight is asked for, the
  pictures go on the chip at once. The number lifts 10 px the moment the hold counts (`loosed`), so the wait never looks dead.
- **One drawing program for all 13 places where the browser can't make programs in the background** (`ONE` in `page/places.js`;
  the OnePlus can't). A program for each place stood the phone still for 0.3 to 0.7 s on every quick flight after the first. The
  shared one is made once behind the still picture. So a new `#ifdef F_...` in the shader also needs something that switches it
  off for the other places while it runs (a strength of 0, or `HAS(...)`), and it may read 16 pictures at most. After a change:
  `node tools/native-app/home-programs.cjs <pictures>` draws every place both ways and names what differs. `?each` and `?one`
  after the address choose by hand; `HOME.log()` in the console tells what a phone made, loaded and waited for.
- **Something that follows the light must follow in steps** (0.002 is too small to see). The light never stands still, and one
  spring that never rests keeps the whole page awake: nothing gets prepared, and the phone never slows down to save power.
- **On the home the app's own bar is only names** (`ui/TabBar.tsx`): Android's screen reader finds the tabs there, and it stands
  where the page's bar was when you leave. Over a page that slides in on Home (You) it is drawn only where that page already
  lies (`pageEdge` in `ui/Stack.tsx`), so the two bars are never seen through each other. Same place, size and drawings on both: change `SIZE` in `ui/theme.ts` and `layout` in
  `page/home.js` together, and the icons in `tools/native-app/icons.mjs` and `TABS`.
- **A canvas has no words for a screen reader:** `home/Spoken.tsx` lays every word and button over it, unseen. If the page can't
  run at all, the same part shows itself and works.
- **The clock was slow.** Three years of records asked Android's calendar for every one of them; `wallClock` now asks once a
  day (`src/engine/time.ts`). On the build computer a home on 14,900 records went from 0.52 s to 0.09 s.
- **The pictures are not in git** (116, 45 MB, and 208 small stills, 8 MB): shared folder `aven2/home-app-pictures-2026-12-23/`.
  Unpack them on the computer that builds and point `AVEN_PLACES_DIR` there. A signed build stops without all 324 of them
  (28 Dec: one without them went on the OnePlus and Home was black at every start); `--plain-sky` builds without, for GitHub's emulator.
- **It never opens on nothing** (23 Dec). The moving place needs seconds on a cold start, so the page first stands on a still of
  it in the light of the hour: the last picture it kept if that is under 40 minutes old, else the two nearest of nine heights of the
  sun, laid over each other (`stand` in `places.js`). Date, sentence, pill and bar are on it at once, on glass made of the still
  (`frost`, `wait` in `home.js`), and a tap counts from the first second; swipes wait for the place. It takes over after three quick
  pictures in a row, so its first slow ones are never seen, and then the number rises. Without the stills (an older set) it
  opens on the plain photo as before. **When a place's look changes, make its stills again:** `tools/native-app/home-stills.cjs`.
  Left for another tab before it is ready, it puts no picture on the chip for 0.7 s, so the app's own movement has the phone to
  itself, and then goes on behind it (`putUp`). `Home.tsx` gives up on the page only after 25 s. How long it takes on a phone is not known yet.
- **A movement ends on the picture that stays.** A spring without bounce aims a hair past its end and stops when it gets there,
  so the last pixel doesn't creep for half a second, and what it leaves stands on whole pixels of the phone (`HAIR`, `pixel`).

- **Every opening starts in full sharpness; a phone that can't keep up goes one small step softer, never at once and never for good.**
  The page counts late pictures only while something moves. Two swipes with a fifth of 40 late, or one with half of them, and it
  steps down by one once nothing slides; after half a minute of quiet it steps back up by one, and waits three times longer each
  time that was too much. Nothing is remembered between openings: until 24 Dec one busy moment made the next opening soft
  (`places.js`: `softer`, `sharper`). Never under two thirds of the screen's own pixels.
- **The first swipe has nothing left to build.** Once, while nothing moves, the widgets are laid out unseen for three pictures
  (`dry` in `wPaint`, home.js).
- **What stands together has to agree** (Omar, 23 Dec: "see if it actually makes sense"): the night's time and "be asleep by",
  the sentence and the widget under it, a planned meal and its moment. `tests/home/moments.test.ts` and `cards.test.ts` hold
  the pairs that once didn't.

- **A night is blue, never gray** (23 Dec, nobody asked; Omar: "if you see something that can be better ... don't hesitate to fix it").
  A warm town glow over a cool sky, or gold light laid over blue, meets in the middle as gray. So the Danish places have a
  deeper sky and little glow (`NSKY`, `dome` in `places.js`). **But the land keeps its own colour under it:** a field turned all blue was
  "too blue ... make it a balanced look" (Omar, 23 Dec). Barley, sand and leaves stay barley, sand and leaves, only darker, and
  still water takes its colour from the sky. Check a new place at 04:30 before anything else.
- **The glass has no colour of its own** (`glassFor` in `home.js`, `uWz`, `uWm`, `uGlassSky` in `index.html`). `LIT` holds how bright each place is
  at nine heights of the sun, and that picks light or dark, for words and glass together, and how strong. A new place needs its row: `light.py`
  in the shared folder `aven2/one-glass-2026-12-23/`. The glass's springs move only for steps of 0.002 (`near`): one that followed the light exactly never rested.
- **`uTrain` is 0.5 when no train runs** (01 to 05), not 0: the bridge's water needs its own fix with or without a train.
- **In the forest the number stands in the middle, a little behind the trees** (Omar, 23 Dec: "Why is it like not in the middle? Maybe
  behind, a little behind the trees. Some of the numbers"). Number and unit are centred together between two near trunks, whose edges are
  traced (`WOOD` in `home.js`); a trunk may take a sliver of the outer digit, never so much that it reads as another number. It stands
  in the leaves: the photo's own leaves lie over its feet (`numFa`), with no drawn shadow ("Why is there a black thing under the numbers?",
  23 Dec) and no mirror. A number wider than the gap gets up to 14% smaller so both ends show (`startOf` gives left edge and size). The place is framed for it (`zoom`, `pan`), stays day until the sun is nearly
  down (`dayEl`), and one trunk had to be brought nearer in the depth picture (`trunk`). The unit is white there and on the
  island, where dark land comes in behind it.
- **Lists in a shader are vec4** (`uQ`, `uS`): the OnePlus reads a list of single floats wrong when the index changes per digit.
- **A moment without a number** (a first day) has no digits: nothing is cleared in the sky for it.
- **Proposed, not in the app:** the number makes way for the widgets, on the widgets' own value (1:1 with the finger, spring response
  0.46 open, 0.40 close). Its foot rises from the first moment, so the air between never closes; the digits get shorter first, then the
  whole number goes up and gets smaller, to the left edge at 24, 20 under the sentence, 84 tall. A soft lag (response 0.35) presses it a
  little going up and stretches it a little coming down. The digits are drawn from outlines at every height, never squashed. The gradient
  blur grows with the finger and stays off the number. Reduced motion: it fades out below and in above. Formulas and files: shared folder
  `aven2/home-number-up-2026-12-23/README.md`; his words: `docs/taste-log.md`, 23 Dec 14:27 and 15:32.
- **The sentences that come round every day take turns** (`src/home/say.ts`, `tests/home/say.test.ts`): never the same one two days
  running, each counted from the records, and none that nags or repeats what the number says.
- **The weather is in the page but off.** Looked at in four places: by day rain, snow, fog and cloud all turn the whole Home gray.
  If it comes, it has to add to the light (snow falling through it), not take it away.

**Not in it yet:** the weather (above) and where he is (sun and sky are Aarhus's), and the place moving back on a swipe up.
`home/look.ts`, `Pane.tsx`, `frost.tsx` and `brief.ts` are left from the 6 Dec home: the Coach and the plain pages still use them.

## The new Home, native (from 24 Dec 2026)
Omar, 24 Dec 23:10: "Yes, you can try it. But please make sure it's properly done... if you change the home screen's look later, that should be pretty easy." It is a yes to trying it in the test app, not to its look. His list of what he wants different comes when the whole sketch is drawn (25 Dec 03:35).

**In the test app behind a switch:** You → Settings → "Try the new Home" (off at first; `src/native/home/NativePlaces.tsx`). Off, or if it can't start, the old Home is there.

**How it is made:** `src/native/modules/aven-home/` (Kotlin).
- `land/`: the place, the big number in it and the trip to the next place, drawn by the graphics chip on a thread of its own.
- `stage/`: everything that moves, and where it is. Every movement is a spring that can be caught. Knows nothing of Android.
- `ui/`: what stands on the glass: words, widgets, pages. A piece is drawn once and then only moved, until what it says changes.
- `phone/`: Android itself: the surface, the finger, the glass (the phone's own drawing, Android 13 and up; older phones get it from the chip).
- **The look is one file:** `android/src/main/assets/look/look.json`: colours by day and night, type, sizes, corners, how the glass is made, shadows, and how the main things spring. The places' numbers come from the sketch with `tools/native-app/home-lab/export-land.cjs`, the figures with `export-shapes.cjs`.

**What it is told:** one piece of plain data, `Told` in `src/home/told.ts`, with every word and number ready to draw. It knows no records and no rules. The phone puts three things of its own in front: `list` (how he has set out his widgets), `place` and `flown` (which place he is at, and the workout that last took him on), `knows` (that he has pulled the days before out once). A moment's `then` is what the Coach says right after its line, sentence by sentence; Home answers with `stood`, the ones it had room for. An empty `line` means no button: the glass is gone, the dots sink to the bar and the water rings there (`HomeStage.bare`). What it says back is what the old Home said (`Said` in `home/Places.tsx`).

**Week, month and year on a page** (steps, sleep, weight, heart; only as far back as something is known): worked out in `src/home/far.ts`, and only when a page is opened, because a year of nights takes a moment and most days nobody asks. Home says which page (`open`), and gets the stretches back (`far`); they are worked out again if the day changes while the page is open. Drawn by `ui/Far.kt` as one long strip he steps back from: the week's seven bars grow small and are the last of the month, the month becomes one bar of the year, a night becomes the last bar of its week. Today isn't counted in what a day is on average, since it isn't over.

**One day on a page** (`ui/Pick.kt`; not in the sketch): a tap on a bar, or a finger slid along the days, and the page's big number becomes that day's, with which day it was and the average, or how far from now. The rest of the bars step back; on a line the dot goes there. The same day again, or a tap beside the bars, brings the page back as it was. In a year of months it is the month. A night without a bar has a small plus, and a tap there opens the small pop-up for that very night. The words come with the stretches (`said`, `usual`, `open` in `FarTold`), so a page with only one stretch gets one too.

**A page that is open when something is written down** goes over to the new day without closing. Opened from the big number, it stays the page it was, also when the number behind it is now about something else.

**The small pop-up for his weight** (`stage/Weigh.kt`, `ui/WeighPiece.kt`; the sketch's, part for part): the plus on the weight widget makes the widget itself grow over the lower part of the screen, its number becomes the middle of a wheel, a tap on it brings keys, and Done or a pull puts it back. Home says `weigh` with the number in his own unit; the app saves it as any weigh-in and its note with Undo comes once the pop-up is closed. The widget shows the new number at once; if the app doesn't confirm it within 10 seconds it goes back to what is really saved. The wheel's limits, his last weigh-ins and "Down 0.4 this week" are told as `weigh` in the weight widget. "Log" on the pill brings the widgets up until the weight widget is whole and opens the same pop-up there; without a weight widget it opens the app's own sheet (`sets` on the moment says which pill it is).

**Blur, edges and openings since his first verdict** (30 Dec 23:01, on his Samsung: "there is not enough blur behind the widgets", "there's still the blob behind the buttons", "it's not seamless", "a lot of wasted space"). Seen on a computer; not on a phone yet, and he has not said yes.
- **The glass is the first one again** (31 Dec, on drawn before-and-after pictures: "It's better before"). A stronger blur was tried and is out; `glass.blur` in `look.json` is the one setting.
- **Why his phone showed something else:** the glass takes the land from the softened sizes the chip makes of it (`generateMipmap`). On a real phone the glass read the sharp land instead: a torn copy of the trees, no haze. Tried nine ways on the OnePlus: the chip's softened copies are right every time, and only the glass's own reading of them goes wrong (why the phone does that is not known; no error is told). A pretend phone and the computer never show it. **Home makes the softened pictures itself now** (`Land.soften`, `Scene.soft`: a quarter, an eighth, a sixteenth and a thirty-second of the land, each a texture of its own), so there is no size left to choose wrongly. It costs nothing that can be measured (OnePlus: 12 ms a picture with and without). Measured there, fine detail left in the glass (the drawing: 0.95 in the place `al`, 0.86 in `sf`): before 1.69 and 1.07, now 1.01 and 0.89.
- **Behind anything that opens, the words of the other widgets step back and their glass goes darker, but it stays whole** (`Widgets.step`). It used to go a third see-through, and the sharp mountain showed through it (found on the OnePlus, 31 Dec).
- **No squares in the blur, no stairs on the mountains** (31 Dec, seen on the OnePlus). The chip gives the nearest dot where it is asked to blend four, though it is set to blend; drawn that way on purpose on a computer, the squares come in the same places. That is also why it never used its softened copies (above). Why it does that is not known: one program reading a picture in two ways was the guess, and mending that changed nothing. **The land's program now reads single dots and mixes them itself** (`blend` and `DOT` in `land.frag`; `export-land.cjs` writes them in). On the OnePlus the squares went from 1.41 to 0.30 at 22:00 and from 2.07 to 0.60 at noon, a right drawing gives 0.28 and 0.60. RULE: where softness or an enlarged picture of the land matters, never trust the chip to blend. The check is `tools/native-app/home-lab/squares.py`, on a true screenshot of an opened page; the amount of fine detail alone missed this.
- **The land lives for half a minute from the moment he sees it,** not only after a touch (`Land.seen`; as in the sketch), and **never goes to sleep before its pictures are in** (`PictureLoader.brings`). Before 31 Dec it stood still about a second after opening, so water and mist didn't move until he touched it, and the Milky Way, which arrives late, was missing on most starts. In the home lab `--es tries late=5` makes the stars and the Milky Way that many seconds late: they must still come (at the lake, `--ef hour 1`).
- **One night, one sky** (`Sky.night`, `Sky.nightView`): which way the stars are seen is chosen from the date and the place, never from the minute Home is opened. Until 31 Dec the seconds of the clock could tip it between two ways that were as good as each other, so the Milky Way was there on some starts. Of two such ways he gets the one that shows more of the Milky Way before midnight. The aurora belongs to the night too, so it doesn't come or go at one o'clock.
- **At night the big number ends at the mountain's edge:** half of it shone through the edge as a thin white rim (`numOn` in `land.frag`). Night only.
- **The page behind something opened stays sharp** (`glass.veil` is 0; above 0 it goes soft, `Panes.veil`). Only to be tried mildly, and shown as a picture from a real phone first.
- **A sharper land doesn't pay:** the full sharpness of the screen takes 20 ms a picture instead of 12, falls to 41 to 46 a second and looks nearly the same.
- **The mountains' edge at night has no dots any more** (31 Dec, `land.frag`, from the sketch): rock, ice and snow keep their own light up to the sky; only at night. Two limits are ours: never in the city (it bit a lamp), and never darker than the old rule made it (holes in the peak at `sf`). Put in by hand: `export-land.cjs` doesn't run on today's sketch, which has moved on, and a whole new export would bring changes nobody has looked at here.
- **The next widgets wait just below the screen** when Home rests, and come up with the finger (`Widgets.waits`); nothing looks out behind the bar. While it moves, the page runs under the bar.
- **No strip and no fade at the bar or the top.** The page runs to every edge at full strength; only what lies behind a floating button is softened, inside its own shape (`Under`). Phones before Android 13 keep the old fades (`HomeStage.through`).
- **The big number stays on the screen** however many widgets he has, and Home comes to rest where the bar cuts no widget (`Widgets.rests`). A page rests where its number is whole (`Roll.stops`); its name comes to the top once the number has gone by.
- **The big number opens without a box:** it travels, and the page comes in behind it (`Widgets.comes`).
- **It goes in and out behind the land** (31 Dec, `NumberPage.behind`). The digits that fly are cut at the same edge as the land's own: the rocks, the mountain, the line they stand on, with the land's slow breathing in it (`Land.breath`). That edge sinks as they come out and rises before they are back. Their reflection and light on the water go and come slowly by themselves (`stage.echo`, the second number of `uNumE`), so nothing is there or gone at once. The digits are the land's own until 1 to 2 hundredths of the way.
- **The way back never paints the place** (31 Dec, `Land.pair`). Painting it takes a rested chip about 39 ms, and it fell in the middle of the closing, when the number's reflection began to come. So while a page stands open and nothing moves, the place is painted once more with the whole reflection in it (two pictures, since the water mirrors the one before). On the way back the two only fade into each other. Anything that changes the number throws the pair away, and then it closes as before.
- **What he looks at stays what he looks at** (31 Dec, `HomeStage.set`). A sport done early moves its moment to another place in the day; Home follows the moment by its name, not by its number in the row.
- **A session without its hours was over when he wrote it down** (31 Dec, `sessionsOf` in `src/home/today.ts`). Judo or a workout logged without a time was put at 18:00 or 15:00 before, so everything until then was taken as over: another sport the same day, a planned workout, lunch. Now Home says what he did for about 45 minutes and goes on with what is left, which it names under it ("Pull is still to come today."). The Coach was always told right.
- **The receipt stands on the glass that is already there** (31 Dec, `Note.whole`). Out of a small pop-up it comes in that pop-up's own glass while it becomes the pill, and the glass waits up to 0.9 s for it when saving is slow. Where the pill stands, only the words change places, both ways. Where none stands it is a tick that grows into the line, as before. When it is said is Home's to decide, not a timer's in `Log.tsx`.
- **The receipt's glass is never empty** (31 Dec, `Small.holds`). What he logged keeps its name on the glass from Save until the line comes, and the two change places while the glass sinks. The name says nothing about being saved; only the line does, and it comes when it is. Home sends the line before it works the same day out again, which took over 100 ms.
- **The words at the top are laid out once** (31 Dec, `NumberStand.edge`). While the big number changes, the room beside it is measured against the number it ends as. Measured against the half-changed one, "1" on its way to "1:30", the line came broken one way and then again another way.
- **`land.frag` never reads outside a list** (31 Dec). A pixel with no glass over it used place -1 in the list of panes, and NVIDIA's compiler refused the "frost" program for it ("array index out of bounds"; the 13 places themselves were fine). Now every such read has a floor, and loops run upwards with a fixed end, without `continue`. `export-land.cjs` does it for every new export. All 13 places draw the same, dot for dot, and 28 of 28 programs compile and link on the PC's NVIDIA card (27 before; not seen drawn there).
- **No flash of daylight in a dark room** (31 Dec, `HomeStage.sunTop`). When it is dark outside and the light runs by itself from one hour to another, the sun comes no higher than where it sets out or where it is going, or than 7 degrees under the horizon. Swiping through the day by finger, and the light that comes round when he opens Home, are as they were.
- **A pop-up out of a plus is that plus** on its way (31 Dec, `SmallPiece.plus`): its glass is never an empty circle, and the last bit of the way it gives way to the button that stands there.
- **Digits are ahead of the page they fly to** (`Digits.ahead`): small before the words around their place come. Home's words are gone before the page's are there (`Widgets.free`), by day the number changes colour only when its page is behind it, and a minute that passes while something is open never shows two digits on each other (`NumberStand.unseen`).
- **Old and new words never lie on each other** in the bottom button: the old are gone before the new come, and a word that is at both ends stays.
- **What stands beside a widget's number and under it on the page goes round the number:** down first, then in under it (`Face.down`). **The weight's line** never passes under its number on the small widget: the pop-up's goes beside it, then the widget's own comes. Without dates under it the line begins with the first weigh-in, so a few days are a line and not a stub; one weigh-in has none.
- **The pill becomes its pop-up** (`Small.row`): its glass grows, its words become the title, its button becomes Save. Everything else grows whole out of what was tapped, over it.
- **A small pop-up says what helps him answer** (`lines` in `src/home/small.ts`): a missed night his usual times and the nights on either side; a sport or workout the last time and the week; the alarm when he usually gets up, last night and what the day holds.
- **Nothing says "1 h 15 less" without than what,** every circle of the week has its day, and Sleep leaves out how long he slept only while the big number says it.
- **The night glass is clearer and less blue** (his yes, 31 Dec): `docs/DESIGN.md` 0.4. All glass here goes by that one rule; the plus, the X and Week/Month lie on the page's glass and follow it.
- **The bent glass of the buttons** (Night/Week/Month/Year, plus, X, the bar) is untouched until he has said yes to the new one in the sketch.

**Three more small pop-ups** (`stage/Small.kt`, `ui/SmallPiece.kt`; words and limits in `src/home/small.ts`, told as `small`): the alarm, out of the night's own number, with how much sleep each hour leaves; a night nobody measured, from the plus on the sleep page; a workout done without the app, from the plus on the week page. Each is there only when it makes sense: no alarm when the phone has one, no night from before his first one, no chips without a routine or a sport. What he chose comes back in minutes (`pressOf`).

**What was just done is said in one line over the bar** (`stage/Note.kt`, `ui/NotePiece.kt`; words in `src/home/note.ts`; the sketch's one Undo): a tick that opens into "81.4 kg logged, down 0.9 this week" with Undo, ten seconds as everywhere in the app. It keeps off the widget it is about, a pull down lets it go, and a second one takes the first one's place. A tick means it is so; "Check your alarm" has none. Only what Home itself does is said there; as soon as he is somewhere else, or a sheet opens over Home, it is handed to the app's own note with the time it has left. A widget that is told something new goes over to it softly, and one that is told the same isn't touched.

**A phone may allow a program as few as 224 numbers** (a single one counts as four). The sketch's last pass had 257 on 25 Dec and did not start on the OnePlus. Ours has 219: at most 20 panes of glass (`LandInput.PANES`), and the gym's own things left out by `export-land.cjs`. If a phone refuses the land all the same, Home gives way to a still picture with the same words.

**Decided on 25 Dec, measured on the OnePlus: way B,** the land by the chip and the glass by the phone's own drawing. Under a finger 114 to 125 pictures a second (the sketch in a web view: about 60), opening 0.26 s, 137 MB, one picture a second when nobody touches it. Way C (all in one drawing) is only for phones before Android 13.
- That phone gives 60 pictures a second to anything nobody touches, and 120 as soon as a finger is on it; asking for more doesn't help.
- The land needs 13 ms for a picture when the chip is awake and about 39 when it has rested, so at the start of a movement it holds its last picture for a moment and the glass goes first.
- Android calls Back only if the app says so: `android:enableOnBackInvokedCallback="false"`, or a page over Home closes the app.
- A finger is read on one view that stands still, never on something that moves away from under it.

**The trip to the next place** comes after a finished workout (once, up to 45 minutes after, only when nothing is open) or when he holds the bare land. A finger on the way makes it go twice as fast. The next place's pictures, about 100 MB on the chip, are fetched only when a trip is wanted.
One thing is better than in the sketch: on the way out of the forest the number stays whole (there its lower half was cut off at the next horizon).

A held finger is answered at once, the next place is made ready at rest, and if its pictures aren't there yet the trip waits among the clouds; it never cuts.

**What the OnePlus found in the first version, and the rules that came of it** (25 Dec):
- **Nothing crosses anything, also on the way.** Where a widget changes size, two things that would meet take turns: the one that needs the room first, then the other. That is why `Week`, `WeighPiece`, `Trend` and `Sleep` each work out what is free.
- **A small widget's line stands beside the number only when it has a button in the corner** (weight); without one it stands beside the name (heart).
- **What the scales said is written to the tenth everywhere** (81.0, `scales` in `src/home/today.ts`), as on the wheel; how much it changed is not (1 kg).
- **A stack shows how many it holds:** small dots along its foot, the front one dark. Not on a small one, which has no room; there the edges under it say it.
- **A new moment of the day changes only what is another:** words and number, never the whole screen.
- **The clock at the opening is the phone's own:** 10:14 until it is 10:15.
- **Bars end with the newest day there is,** not with a row of gaps, and a month's days melt into the year's one bar.
- **Weighed more than once in a day, Home says the newest,** as the Coach does; a day gone by keeps its first, the one the trend goes by. A number set again on the wheel within the hour puts the one before it right (`onTheScales`), or tomorrow's trend would run on the slip. One too far from the others is kept and says so.
- **Two pieces that meet are both cut** (`strip` in `phone/PhoneKit.kt`): a layer alone is rounded outwards to whole pixels, so where a page fades one row was drawn twice, a bright line. What takes away (the fade itself) reaches past the cut, or its last row is only half covered and stays whole. And a shape that is there only for its shadow has the shadow's own faint colour: a black one shows as a thin grey rim where its soft edge is cut out (`shade`).
- **A movement counts from where the finger set off,** not from the first move that was long enough: on a busy phone a quick flick is only a move or two.
- **The land goes on by itself as soon as nothing moves.** It used to wait 60 ms after every movement: that was the "longest gap" the OnePlus measured, never the pop-up.
- **The mountain's fine steps:** ours and the sketch's are the same picture at the same sharpness on a computer. The sketch in Chrome lowers its own sharpness when it is busy, which may be what hid them there. Not proven; a cut-out in full size of both is the way to tell.
- **Holes beside uneven columns** are the person's own arrangement; the next widget that fits is already put there. The same in the sketch.
- **The button says "Log" for a run and wrestling,** not "Start": Aven can't follow a run, so "Start" would promise what it doesn't do.

**Watching it move.** In the test app: `adb shell setprop log.tag.aven-home DEBUG`, start the app again, then `adb logcat -s aven-home`. Each movement gives one line: how long it moved, how many pictures, the longest wait between two and when it came, how many waits of more than 25 ms, and how long after the finger the first picture came. What the land does by itself afterwards isn't counted. A finger that a program puts there (`adb shell input`) gets 60 pictures a second on the OnePlus, a real one 120, so a rate only counts with a real finger. `tools/native-app/home-lab/measure.mjs` reads the same from the app "Home try".

**How it opens.** While the app starts, a still of his place stands there, in the light he last saw; the land takes over from it without a seam. Nothing of Home is drawn before the day is told, because only then is it known which place and which words. The glass comes in once something lies behind it, or after 1.5 s.
- **The light comes round to now:** the first time he opens it in a day the light sets out from night, through sunrise, to the hour it is (3.4 s); later the same day it goes on from where he last looked (1 to 2 s). The number is there at once, so nothing waits for it, and a finger makes it hurry. Not when the phone's own animations are turned off.
- **At rest nothing is drawn:** once a second Home looks whether the day has gone on, and draws only if something is another than before (or after 30 s, for the light).
- `src/native/ui/SystemBars.tsx` colours the clock at the top and the phone's three buttons at the bottom together, and takes away the white strip Android lays under those.
- **Weight and heart** are drawn as a calm line where there is no room for every day (a small widget), and as every weigh-in where there is.

**What the OnePlus found in the second version (8.5 of 10), and the rules that came of it** (27 Dec):
- **While something is open, Home's moment stands still** (`HomeStage.stays`): a page read in the evening stays the evening's, and he comes back to it. A button that has only just appeared doesn't answer yet (`HomeWords.sure`), and a finger that comes down just as Home goes back to now turns it round.
- **The alarm has to go through the phone's own clock app.** Some clocks (OnePlus) open their own page although they are asked not to; `AlarmTrip.kt` in `aven-core` brings him back to the same moment, also when that alarm was there already. Tried with a made-up clock app that does what OnePlus's does.
- **Never black on the way back:** the land keeps its last picture while he is in another app (Android 14 and up), and the phone shows Home only when the place stands on it (`LandThread.fill`).
- **The page under an opening workout stands still** until it is covered (`TrainScreen`, `away`).
- **A night typed by hand keeps when he fell asleep and got up,** not only its length. Taking it away leaves no empty day behind.
- **"That's ... done for today" names what was finished last.** A set that is a warm-up is called that. In the summary warm-ups count, as everywhere in the app (`docs/progress-numbers.md`).
- **What is told while something lies over Home stands there at once when it is uncovered;** nothing fades over then.
- **What the wheel comes to stands above it** in every small pop-up, and each has a cross.
- **"Log" on a planned sport opens a small pop-up with one wheel, how long.** The longer form is still on the Log page.
- **The workout pulled down is one rounded pill over the bar, on every screen** (`WorkoutLayer.tsx`). Train has no card about it any more. On Home, with the widgets up, the line over the bar carries it, with the rest counting down.
- **What a workout usually takes** is learned only from real ones: at least ten minutes, and a minute and a half for each set.
- **Read aloud** (`ui/Read.kt`, `src/native/home/Spoken.tsx`): Home tells each thing on it with its words and its place when it has come to rest; what is chosen comes back as a finger on that same place. Wheels go up and down a line at a time, the big number to the next moment of the day.
- **A spring ends within a hundredth of what it moves** (`Spring.step`). One that moves hundreds of points could stop just short of its end, for ever "moving": Home then drew sixty pictures a second with nobody there. In a trial with 200 of them 91 never ended.
- **The land stands still where nobody sees it** (under a whole page, behind another screen) and is drawn once more whole there, so that on the way back the glass has the chip for itself for the first 200 ms. Expected to take away the 40 ms waits; to be measured on the OnePlus. The log line also says how much of a wait was Home's own work.

**After the round of 27 Dec on the third version.** That report was about the OLD Home, the coordinator confirmed (its "Swap" button and "Swipe up for your week" are only in the old page, and it always goes back to now). The sentences are shared, so those finds held:
- **Is it the new one?** The switch is off after a fresh install. `adb shell dumpsys activity dev.aven2.test | grep -c AvenHomeView` gives 1 or more when the new Home stands there. Check this first in every try.
- **A short visit to another tab keeps the moment.** Back within 20 seconds (`HomeView.COVERED`, as long as an untouched Home waits) he finds Home as he left it; after that, or when a workout began or ended or another moment became now meanwhile, it opens at now.
- **"Near the usual" is one limit everywhere,** 20 minutes (`say.ts`, `NEAR_NIGHT`). A night that is longer than usual and still the shortest of the week is said as both.
- **A number that counts shows what it counts:** the week's page lists every one of "19 done this week".
- **Two lifts done in turn** are named so in the workout ("In turn with Overhead press"), and Home names the one that is next after every set. "Last set" is said only when none of that lift is left.
- **A record never reads "114 kg, was 114 kg":** when whole kilos hide the gain, the estimate has one decimal.
- **No hint in the hour after a workout** (`told.ts`, `proud`; `HomeStage.hints`): a new best is never swapped for "Pull down to see...".
- **`asks: 'alarm'` on a moment:** a tap on the pill's words opens the small wheel for another alarm time, just as a tap on the night's number does. The button still sets the time that stands there.
- **Without any nights** a tap on the empty Sleep widget opens the pop-up for last night. **With only old weigh-ins** Weight says so instead of asking him to begin.

With the switch on the new Home got 9.1 of 10. What that look found, and the rules that came of it:
- **A goal weight has a side he comes from** (`cards.ts`, `weightGoal`): a cut that went past its number is reached, never "1 kg to go". A number without a start (the old settings) takes the side he was last on. Back over it again, there is something to go once more.
- **"Finish when you're ready" only when no set is open** (`running.ts`, `nextBare`): a lift that never had a weight says "Front squat, set 1 of 3. Pick a weight." with its reps as the number, a timed set which one it is, and an empty workout asks for the first exercise.
- **The best month is named only when its bar is the tallest one there.** A month with under ten nights isn't named, and then no other month is either: the sentence keeps to the best night.
- **"Usually 7 h 12 asleep":** time awake isn't in it, so it is less than from the usual bedtime to the usual time up.
- **No number twice on the week's page:** when this week and the last seven days are the same number, the sentence says only what comes next. A day's name stands at its first session only.
- **A number from an earlier day is paler** (`old` in `BarsTold`), and with nothing new for a week no bar is lit.
- **Month to Year:** what is left of a month is cut to round corners while its days grow into one bar (`Far.kt`, `cut`).
- **The bar at the bottom** goes over from Home's own to the app's in 240 ms on another tab (`TabBar.tsx`, `SHOW`); 110 looked like a jump from blue to black. Over a page pushed on Home it doesn't fade: the page brings it along.
- **Back to now after 20 seconds, but the evening's now is the night:** from about an hour and a quarter before the time to go to bed (earlier with an early alarm). After setting the alarm in the evening Home rightly stays there. While he reads his widgets it waits two minutes.

### Between the tabs: one land that zooms to the gym (plan, 31 Dec; nothing built)
The idea: from Home to Train the land moves in to the gym as one connected movement. **Waits for Omar's yes to that movement in the sketch;** nothing here starts before it. In the app four parts are missing:
1. **One land behind all tabs.** Today it lives inside Home's own view and stops on the other tabs.
2. **Screens that let it through.** Train and Food are still the old, solid screens with a background of their own.
3. **A gym the land can go into:** a picture for it, and the way there.
4. **One movement for land, bar and content,** led by the finger and turned around in the middle like any other.

Order (Claude's proposal, the coordinator agrees): after his yes, 1 and 4 with the old screens left solid, measured on the OnePlus. The zoom itself comes with the new Train screen: before that it would end behind a solid page.

## How the app is put together (from 6 Dec)
Omar, 6 Dec: "Can't you just build the whole app? ... I don't want to keep correcting you", then "Don't do everything in one thread." So the app is built in parts, one thread each, and one thread (the assembler) puts them together and is the only one that installs on his phone.

**Base branch: `claude/project-thread-uqsbg8`** (worktree `reference/worktrees/app`). Every part branches from it and merges it in whenever it moves; the assembler merges each part back in.

**Who owns what (so no two threads edit the same file):**
- Home thread ("Make the home screen beautiful"): `src/native/home/*`, and the look: the contents of `src/native/ui/theme.ts`. Omar, 6 Dec: "I don't like how the home screen looks right now. Just do it the way you think would be beautiful." Nothing in the app's look is approved yet.
- Workout thread ("Build the workout screen"): `src/native/screens/train/*`. Exports `TrainScreen` (the Train tab) and `WorkoutLayer` (the live workout, drawn over everything), and registers `startWorkout` with `nav.provide()`. How it behaves: `docs/workout.md`.
- Food thread ("Build the food screens", cloud): `src/native/screens/food/*`. Exports `FoodScreen` and registers `openFood`. Food logic stays in `src/food/`.
- Health (requirement, not built): Omar, 6 Dec: "I need to have an, you know, a health or something section. I don't know if that's the train section, but because you, of course, forgot. I believe you forgot, but, this is going to sync all my data from my watch and, you know, based on my data, help me with everything." He also said design comes first: "We need to set up the design first before we talk about how things are going to work." Whether Health is its own tab or what You becomes is his design pick, so the tab set stays one list in `nav.ts` (`TABS`, `TAB_NAMES`); no watch sync until the design is set.
- Progress, history and settings, and the Coach in the app: their own threads later. The You tab (`src/native/screens/you/`) holds the data card (backups) and the Lab until then.
- Assembler: `App.tsx`, `nav.ts`, the shell pieces in `src/native/ui/` (except the contents of `theme.ts`), `tools/native-app/run.bat`. A part that needs a shell piece changed asks the assembler.

**Handing work over:** push the part's branch, then tell the assembler (through the coordinator) the branch, the commit and what to check. The assembler merges it into the base, builds, checks it on the emulator, then installs on Omar's phone with his yes.

**One path to the phone:** only the assembler installs on Omar's phone, from `D:\aven2-build\app` (`run.bat`). Part threads check on the PC's emulator: `run.bat emu <name>` builds an x86 copy in `D:\aven2-build\emu-<name>` and installs it on the running emulator, so no two threads share a build folder. Each thread also keeps to its own emulator (6 Dec: two threads on one emulator restarted each other's app mid-test): `run.bat emu <name> emulator-NNNN` installs only there; without a serial it refuses when more than one emulator runs. Taken: `emulator-5554` (`KeepThisLine_API35`) is the assembler's, `emulator-5580` (`AvenWorkout`, files in `D:\aven2-build\avd-workout`) the workout thread's. A new thread makes its own AVD on a free port. The food thread, in the cloud, pushes and the assembler builds and checks for it.

**The shell (6 Dec, assembler).** Every move between screens goes through `nav.ts`: `go(tab)`, `push(page)`, `openSheet(render)`, `toast(text, undo)`, and jobs other parts ask for by name (`startWorkout`, `openFood`, `weighIn`; a part registers the ones it does with `provide`). Android's back closes the sheet, then the top page, then goes to the home tab. Motion follows one rule Omar gave the same day ("when I swipe up, it's very stiff, and it snaps into place. I don't like that"): anything the finger moves follows the finger exactly, and on release a spring carries on at the finger's own speed to wherever the flick would land (iOS's projection, `motion/physics.ts`), never a snap, and a touch catches it mid-flight.
- `ui/TabBar.tsx`: a floating bar (Home, Train, Food, You) with the Coach as a round button beside it. Tap a tab, or slide a finger along the bar: the highlight follows, each tab lights as it passes (a phone tick at each), and the release springs to the tab the flick lands on.
- `ui/Tabs.tsx`: tabs stay alive once opened; the one coming in rises from 98.5 % and fades up on the calm spring. The home is never faded (its live wallpaper is a WebView, and a faded WebView crashed his S26 on 3 Dec): it lies underneath and is moved off the screen while covered.
- `ui/Stack.tsx`: pushed pages slide in from the right on the push spring (about 0.42 s, no bounce); a swipe right from anywhere on the page takes it back, the page under it sliding out from a third to the left under a lifting shade. A page that has much to read slides in empty and fills in (`Soon`).
- `ui/ModalSheet.tsx`: sheets from the bottom, sized to what they hold, dragged down by the grip or `SheetHeader`, rubber-banding upward, the shade tied to where the sheet is, riding above the keyboard.
- `ui/Toast.tsx`: a note above the tab bar, with Undo when there is one; swipe it down to let it go.
- `ui/Screen.tsx`: a page on the blurred wallpaper of the hour, with a large title that shrinks into the top bar as you scroll (tied to the scroll), `Card` and `Section`. Cards are tinted fills, not live blurs: the backdrop is already blurred and still, so live blur would cost frames for nothing (the home measured 18 ms frames with live glass, 12 ms without, 3 Dec).
- `ui/theme.ts`: every colour, type size, radius and bar fill for pages outside the home; today it points at the home's first finish. `ui/Icon.tsx`: line icons drawn by `tools/native-app/icons.mjs`. `ui/haptics.ts`: the phone's ticks (expo-haptics).
- Not yet: the tab bar is a frosted fill, not a live blur, because it also floats over the home's WebView, which must never sit inside a blur.

## Plain pages (22 Dec 2026)
`src/native/screens/plain/`: the parts that worked underneath but had no button, in today's plain style, so they can be
tried before their design exists. **Not a design, and not approved by Omar as one.** Each later gets replaced by its own
screen; the logic stays where it is (`src/engine/`, `src/progress/`, `src/health/`), and these files only call it.
- Under You: Your log (log or fix anything by hand, any day), Goals, Weekly review, Strength (and one page per lift),
  Settings, Send a report. In Train: Your week, Change your routines, an old workout (tap it under Recent), Log a workout
  you did. In Health: Sleep and recovery, Watch. A planned sport on the home opens its log.
- `kit.tsx`: rows, buttons, forms and menus. Every change goes through `save` there: one saved action, a note with Undo,
  and the reason in words when it can't be done. `say.ts`: every word in both languages, and reading a typed date or time.
- To swap one: replace the import where it is opened (`screens/you/index.tsx`, `train/TrainScreen.tsx`,
  `health/index.tsx`, `App.tsx`) and delete the file. Nothing else knows about them.

## Stage 0, checkpoint 1: pinned versions, signed builds, the phone's build (6 Dec 2026)
Omar approved Stage 0 of the master plan (`docs/MASTER-PLAN.md`, PR #163) on 6 Dec, 21:37. Checkpoint 1 is "ground":
the exact commit, the tool versions checked against Expo's own list, one repeatable signed build, and what is on his
phone today. Branch `claude/project-thread-dch17p` (worktree `reference/worktrees/stage0`), started from
`claude/project-thread-uqsbg8` at `4f7b33142b9a6c317a0c0d11386b93612ae4f642`. The native core owns the Android setup
files (master plan section 13).

**Step plan (written first):** read the plan; own worktree, build folder and emulator; check every version against
Expo's official pages and Expo's own checker; fix what is off and pin it; one build command that builds a commit
exactly and checks its own signature; a privately signed build installed on my emulator; ask Omar before reading his
phone, then read the installed build's certificate, id and backup settings; write it here.

### Pinned versions (checked 6 Dec against the official pages)
Sources: Expo's SDK table `https://docs.expo.dev/versions/latest/` (SDK 58: React Native 0.88, React 19.3.0, Node
22.13 or newer; Android 7+, compileSdk 37, targetSdk 36), Expo's SDK 58 release notes `https://expo.dev/changelog/sdk-58`
("Node.js 22.13 or newer on the 22 line, 24.3 or newer on the 24 line, or Node.js 26 and later"; odd versions not
supported), React Native 0.88's setup page (`reactnative.dev/docs/set-up-your-environment`, versioned source
`version-0.88/_getting-started-windows-android.md`: JDK 17 recommended), and Expo's own checker, `npx expo install
--check` plus `npx expo-doctor` (20 checks), which compare every package with the list shipped inside `expo` 58.1.1
(the newest 58 release on npm on 6 Dec).

| What | Pinned | Where it is fixed |
|---|---|---|
| Expo SDK | 58.1.1 | `src/native/package-lock.json` |
| React Native / React | 0.88.1 / 19.3.0 | lock file (Expo's list: the same) |
| Reanimated / Worklets | 4.7.1 / **0.13.0** | lock file; Worklets was 0.13.2, see below |
| Gesture Handler, Skia, WebView, Safe Area, Keyboard Controller | 3.3.0, 2.14.0, 14.0.1, 5.11.x, 1.22.7 | lock file (all on Expo's list) |
| TypeScript | 6.0.3 | lock file (expo-doctor passes it) |
| Lock file | sha256 `ed17d6b5d0a49ee637210daa1009827b8c54938145849fcc71ab5804b4e4e583` | written into every build record |
| Android levels | min 24, target 36, compile 37, build-tools 37.0.0, NDK 27.1.12297006 | React Native 0.88's `libs.versions.toml` |
| Gradle / Android Gradle Plugin / Kotlin | 9.4.1 / 9.2.1 / 2.2.0 | the generated project (prebuild) |
| PC tools | Node 26.13.0, npm 11.20.0, JDK 17.0.20.1 (Microsoft), CMake 3.31.6, adb 37.0.1 | checked by the build script |

- **One package was off.** Expo's checker: `react-native-worklets@0.13.2 - expected version: 0.13.0`. Pinned to 0.13.0
  so the checker is clean (the master plan's rule: an unsupported set is replaced by a supported one). What is lost:
  0.13.1 and 0.13.2 only changed Bundle Mode file writing, a test-tool path and a nightly version bump (their GitHub
  release notes, 28 Oct and 30 Nov), none of which this app uses, and Reanimated 4.7.x accepts any 0.13.x (its
  `compatibility.json`). The 3 Dec drag measurements ran on 0.13.2; nothing they measured is touched by the difference.
  After the pin both checkers pass with nothing to report.
- **The GitHub check `verify-native` was red** on the base branch ("TS2688: Cannot find type definition file for
  'node'"). Cause: the step ran `npx --prefix src/native tsc --noEmit` from the repository's root, so TypeScript used
  the root `tsconfig.json` (which asks for Node's types, not installed in that job) instead of the app's. Fix:
  `-p src/native` in `.github/workflows/verify.yml`. Reproduced on the PC with the root `tsconfig.json` beside the
  app (old command: exit 2 with that error; new: exit 0). No guarded file changed. Not yet seen green on GitHub,
  because the check only runs on pull requests and this branch has none.
  Seen green on GitHub on 13 Dec (PR #173's runs). Since then (13 Dec, "Make the checks test the phone app"):
  `verify.yml` runs on every push to a branch other than main, `verify-native` also bundles the app's JavaScript for
  Android (`expo export`, no emulator), and a third job `verify-rules` runs the Kotlin rules tests on a plain JVM
  (`tools/native-ci`). Not covered by GitHub: the Android build itself, the emulator proofs and the phone.
  The phone's own workout code (locked phone, alarms, reminders) can be tried in twenty seconds without an emulator: `tools/native-ci/phone/run.sh` (fetches Google's Android tools once; needs Java and Gradle).

### The one signed build: `tools/native-app/build-signed.bat`
Double-click (or `node tools/native-app/build-signed.mjs`). It never installs on his phone; that stays `run.bat`'s job
and the assembler's. Each run:
1. checks Node, JDK 17 and the Android SDK against the table above;
2. takes the source of one commit from git (`git archive`, default HEAD; unsaved edits are never built) into
   `D:\aven2-build\signed`;
3. installs the packages exactly as locked (`npm ci`, only when the lock file changed), runs Expo's checker and the
   type check, and stops if either complains;
4. generates the Android project from scratch (`expo prebuild --clean`);
5. signs with the chosen profile (below) through Android Gradle Plugin's injected signing, written into that build
   folder's `gradle.properties` only, so no password is on a command line and the repository's files stay as they are;
6. builds the release app (no Gradle daemon, four workers: the first try at full speed ran the PC out of memory
   compiling Skia beside three emulators);
7. checks what came out: one signer, its certificate equal to the key it was meant to use, the app id, version and
   SDK levels, and the backup settings in the manifest; any mismatch stops it;
8. copies the app to `D:\aven2-build\signed\out\aven2-<profile>-<commit>-<abi>.apk` with a JSON record beside it
   (commit, lock hash, tools, package versions, app id, certificate, backup settings, the app's own hash);
9. with `--install emulator-NNNN`, installs on that emulator only (it refuses anything that is not an emulator).

**Profiles** (keys live in `%USERPROFILE%\.aven2-keys`, never in the repository or a build folder):
- `sample`: `dev.aven2.app` signed with the React Native template's public sample key, exactly how the build on his
  phone is signed today. Needed once more, for the in-between update of the move (master plan 3.5, E8a).
- `test`: a throwaway private key (RSA 4096) under its own id `dev.aven2.test`, made by `--make-test-key`, for
  emulator proofs. A private-key profile refuses the id `dev.aven2.app`, so it can never be mistaken for an update of
  his app.
- The final id and its private key are not made yet: that is the move's work (checkpoint 2), with Omar choosing where
  the one safe copy of the key lives.

**Proof, 6 Dec, 22:08:** commit `e7e9ed5`, profile `test`, x86_64: built, signed (certificate SHA-256
`f192af69359aa9d182807d879548378da9c568affc9346da9bf76693ea7aa8d7`, the throwaway key), installed with `adb install -r`
on my emulator `emulator-5590` (`AvenStage0`, Android 15, files in `D:\aven2-build\avd-stage0`), opened (cold start
965 ms), process alive, React Native running ("Running main"), no crash in the log. Package flags on the emulator:
`ALLOW_BACKUP`, signature scheme 2.

**Proof, 6 Dec, 22:18:** commit `8f8e110`, profile `sample`, x86_64: built, signed with the template's public sample
key (certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, the well-known React
Native debug key that anyone can download), installed and opened on `emulator-5590` as `dev.aven2.app`. This is the
fingerprint the phone's copy is expected to show.

Found on the way:
- **Only signature scheme v2 is applied** (no v3). Fine for a fresh id with its own key; it means key rotation (plan
  option (a)) would need v3 switched on first. The move (option (b)) does not.
- **Backup is on in every build today, but only for small settings files.** The manifest Expo generates has
  `allowBackup="true"` with expo-secure-store's rules: Android's cloud backup and phone-to-phone transfer include only
  the app's shared preferences, minus SecureStore (where the AI key is). The databases (`aven2.db`, the Coach's
  `aven2-coach.db`) and the in-app `backups/` folder are not in them. The phone read (below) confirmed it: Android is not backing up his
  workouts.

### Android's own copy: how to try it without touching his data (worked out 24 Dec 2026, nothing built or run)
The idea and why: `docs/INVENTORY.md`, 6. Read for it on 24 December: Google's pages on
[the copy](https://developer.android.com/identity/data/autobackup) and [testing it](https://developer.android.com/identity/data/testingbackup).

**What has to be built first** (small, one session):
1. One file beside the seven daily copies, `android-copy/aven2.json`, written over each time a daily copy has passed its check (a new file
   first, then renamed, so half a file is never picked up).
2. Our own rules file instead of expo-secure-store's (`configureAndroidBackup: false`): the shared settings as today, never the
   Coach's key, plus that one file; the same for moving to a new phone by cable.
3. On an empty app with that file in it: "A copy from Tuesday, 214 workouts. Bring it in?", through the import that already exists
   (`readBackupFile`, `bringIn`). **While that question is open the daily copy must not write over the file,** or the empty phone's copy
   replaces the real one. This is the one way to lose everything, so it gets its test first.

**Size:** 25 MB per app. Measured: a logged food is 1.1 kB in the file with its history, a glass of water 0.6 kB. A full day of his is
then about 20 kB, so 7 to 8 MB a year (estimate). Unpacked it lasts about three years; packed it is a tenth. Pack it before that.

**The try, in an app of its own:** id `dev.aven2.copytest` with a throwaway key, made-up data. `dev.aven2.app` and `dev.aven2.test` are never named
in a command, and `bmgr wipe`, `bmgr init` and `backupnow --all` are never used: they reach other apps' copies.
1. *On GitHub's test phone first,* where nothing can be harmed, with Android's own practice store (nothing leaves the phone):
   `bmgr list transports` (write down the one with the star), `bmgr transport com.android.localtransport/.LocalTransport`,
   `settings put secure backup_local_transport_parameters 'is_encrypted=true'`, `bmgr backupnow dev.aven2.copytest` (must say
   `with result: Success`), uninstall that app, install the same file, open it.
   Right when: it asks about the copy, and after Yes the counts are the same as before.
2. *The same on the OnePlus.* Look first if `bmgr list transports` has the practice store; not every maker keeps it. Afterwards put the one with the star back
   (`bmgr transport <name>`) and `settings delete secure backup_local_transport_parameters`, so the phone's own copies go on as before.
3. *What else must hold:* signed with another key it brings nothing back and the app starts empty without an error. The Coach's key is not in
   the file. A copy made in the middle of a workout: Android may stop the app for it, so the workout has to be there afterwards with every set.
   (Today's builds already let Android do this, for the settings files; the try shows if it matters.) An empty app that is opened,
   left alone a day and copied again still has the old file.
4. *Google's real store, last:* the same with the starred one left on. It needs a Google account with backup on in the OnePlus, the made-up data goes to that
   account, and Omar says yes to that first.

**His own phone** only after the final app id and key (`docs/INVENTORY.md`, 3): Android gives a copy back only to the same id signed with the same key.

### The build on GitHub (22 Dec 2026)
`.github/workflows/phone-build.yml` (the file is Omar's yes, 22 Dec). On a push to any branch but main that changes the
app, a GitHub machine builds that commit with the same script as the PC (`build-signed.mjs`, test profile, x86_64) and
runs the start-up test on an Android 16 emulator (his OnePlus's version). It never touches main or the public site, and it is separate from
`verify.yml`, so a red phone build doesn't hide a green `verify`.

**The start-up test** (`data-proof.mjs <emulator> start <test-build.apk>`; it also runs on the PC): the app opens and
draws its home; ten weeks of made-up data go in; then every record is compared after the app is stopped and opened,
killed right after a save, updated over the top, and after the phone itself restarts; no crash or freeze on the way.
"Draws its home" means its words can be seen in the picture: Android lists them while the opening screen still covers them.

**Then S1a** (`core-proof.mjs`): Done tapped on the locked phone, with the app itself not running. Its first run here found
a real crash: on the first Android 16 (36.0) the call that asks for a Live Update doesn't exist, and it took the workout's
core down. Since 23 Dec it is asked for without that call ("The live bar", below).
It also found that the workout wasn't on Android 16's lock screen at all: stock Android 16 hides every low-importance
notification there unless the phone's owner turns "show silent notifications" on (Android's own code,
`KeyguardNotificationVisibilityProvider`). The workout's channel is now normal importance with no sound and no buzz, under a
new id. Seen on stock Android only; OxygenOS and One UI have their own lock screens.

**The watch on GitHub's phone** (`data-proof.mjs <emulator> watch <test-build.apk> <fake-watch.apk>`, 24 Dec): a pretend watch app (`tools/native-app/fake-watch/`)
puts made-up nights, steps, a run, a gym session and a weigh-in into the phone's real Health Connect. Aven is connected with its own button and Android's own question, and must hold
exactly those, once; then weight and food go out, another app copies the weigh-in, and a night is deleted. It says nothing about what Samsung Health hands over.

**The Kotlin core on a computer** (`tools/native-app/kotlin-tests.sh`, 29 Dec): compiles it and runs its tests in half a minute, in the cloud too, so run it before every push that touches `modules/aven-core`. The files that need Expo stay out.

**The first talk on GitHub's phone** (`data-proof.mjs <emulator> friends <test-build.apk>`, 25 Dec): three friends with no key and no data play the Coach's whole first talk, one of them in Danish and leaving half way, and a fourth brings an old backup in. After every answer the next question has to stand in sight, with the keyboard away when there is something to tap. A picture of each, in `friends-results`; look at them, they show what the checks can't.

**One ordinary Thursday** (`data-proof.mjs <emulator> thursday <test-build.apk> <the same, one version up>`): one day of
his, tapped and typed on the real screens, with made-up data and the phone's clock set to Thursday 3 December. Old Aven's
file in through the phone's own file picker; breakfast and a corrected water typed to the Coach with Aven's internet taken away
(Android's own firewall, not flight mode, so real flight mode is only tried on the phone); the
planned workout, with one rest spent on a locked phone; a newer version installed in the middle of it; dinner typed and
the salmon corrected; the phone restarted. Then the whole of the app's data is read and compared: the old data unmoved,
each food, set and glass there once with the right number, and the pages showing the same sums. At the end every plain
page is opened once, and the Coach writes Home once with a made-up answer in Claude's place (`proof/home.json`: nothing is
sent or paid): its page in Settings, the line, why it says it, a no and taking it back. A step that fails keeps a picture and the words that were on the screen, and the day goes on.

**Use it on another branch:** merge `claude/project-thread-5ct3a3` into it (or cherry-pick), then push. The result shows
on the commit as "phone-build", once per machine: since 31 Dec two of them build the same commit side by side, one for the long
Thursday and one for the rest (start-up and updates over old data, the first talk, the watch, the lock screen). Nothing is left
out; the answer should come in about 1 h 20 instead of 2 h 10. Pictures, the checks and the emulator's log are on the run's page for 7 days as
`phone-build-results-thursday` and `phone-build-results-the-rest`; the app is not kept. Building the app takes about twenty minutes;
after 45 the run stops, because the machine is then too slow for the checks to mean anything (b63db254, 30 Dec: 85 minutes, and
the app was too slow to answer a tap). Start it again; it says nothing about the app.

**The repo is public, so anyone can read what a run prints or keeps.** No secrets are used, the signing key is made on
the machine and thrown away with it, and the data is made up. Keep it that way: never add his data, his keys or his
real signing key here. GitHub's standard machines are free and unlimited for public repos
(docs.github.com, "GitHub-hosted runners", checked 22 Dec); larger ones are not.

**Not covered:** smoothness, blur, touch, Samsung's and OnePlus's own rules, and the Places wallpaper (its pictures are not
in the repo, so this build shows the stand-in sky). Expo's version check is skipped (`--as-built`): it compares with
Expo's list of the day, which would turn an untouched branch red; the PC build still runs it.

**When the emulator itself dies:** it did in five runs on 22 Dec, each time the moment the Coach opened. The emulator's
`swiftshader` graphics can't draw live blur; on `swangle` the whole day held, so every step now uses `swangle`. Not the app,
not flight mode, not memory. Android also can't list a screen that changes every second, so test builds can slow their clocks
(`proof/slow-clocks`, and `still` for the lock screen's countdown). If one dies anyway (exit code 3), the Thursday starts again on a fresh one. The results keep each emulator's log
(`emulator-*.log`), the phone's own log (`phone-*.log.gz`) and the time of every tap.

Without `slow-clocks` a very slow pretend phone (no graphics chip) seems to lose every ticked set: the workout's clock redraws five times a second, and that goes before the saving, which then takes minutes (27 Dec). Nothing is lost, and on a real phone it takes no time.

**Why not Android 17, his S26's version:** its emulator images (37.0 and 37.2) crash their own screen system whenever the
screen is read on a machine with no graphics card. Tried 22 Dec with every software setting (`swiftshader`, `swangle`,
`lavapipe`); Android 16 held in the same trial. Android 17 stays with the PC's emulator and his phone.

**Downloads:** Maven Central refused GitHub's shared machines ("429 Too Many Requests"; it had turned `verify-rules` red
since 14 Dec). Both builds now use Google's copy of it (`tools/native-app/mirror.init.gradle`,
`tools/native-ci/settings.gradle.kts`). The PC build is unchanged.

### The build on his phone (read 8 Dec 2026, 23:23, with Omar's yes)
Omar said yes on 8 Dec (23:21, "Yes, take a look.") to a read-only look. Nothing was installed, opened, changed or
deleted; the app's package file was copied to the PC to read its certificate, and that copy is deleted.
- **Phone:** Galaxy S26 Ultra (SM-S948B), **Android 17, API 37.0**, One UI 9.0 (`ro.build.version.oneui=90000`),
  build `CP2A.260605.016.S948BXXS6BZK1`, security patch 2026-11-05, arm64-v8a. The master plan's "Android 16 / One UI
  8.5" is out of date; the emulator image for checkpoint 2 is Android 17 API 37.0 (google_apis x86_64), which matches,
  so no gate needs a rerun on another image.
- **Aven 2:** `dev.aven2.app`, version 0.1.0 (code 1), min 24 / target 36, first installed 3 Dec 09:21, last updated 6
  Dec 18:25, installed by adb (no store). Signed with scheme v2 only, by the **public React Native debug key**
  (certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, `CN=Android Debug`), the same
  as the `sample` profile. Anyone can sign an app with that key, so the final app gets its own private key and a new
  id, and his data moves over by the move chain (plan option (b), gate E8a), not by installing over the top.
- **Android's backup:** on for the phone (Google's backup service, set up), and `dev.aven2.app` is in the list it has
  backed up (last pass recorded 7 Dec 19:44). But the app's rules (`secure_store_backup_rules`,
  `secure_store_data_extraction_rules`) include only its shared preferences minus SecureStore, for cloud backup and for
  phone-to-phone transfer alike. **His workouts, food and Coach (`aven2.db`, `aven2-coach.db`) and the in-app
  `backups/` copies are not in Android's backup.**
- **The automatic backup's folder: none set.** Aven 2 holds no folder permission (Android lists persisted folder
  permissions per app; other apps' show, Aven 2 has none), so its daily copies go inside the app (`backups/`), which a
  release build doesn't let adb read and which goes if the app is removed. No `aven2-auto-*.json` file exists in his
  shared storage.
- **Backup files outside the app** (all in Downloads, names and times only): `aven-backup-2026-10-01.json` to
  `aven-backup-2026-11-02.json` (six files), then `aven-backup-2026-12-03.json` (12:08, 50 KB) and a copy
  `aven-backup-2026-12-03 (1).json` (12:13). These are the old Aven files he brought in on 3 Dec. **So nothing he has
  logged in Aven 2 since 3 Dec has a copy outside the app**, unless he shared one to Drive with "Save a backup" (a
  phone read can't see Drive). The fix is his, on the phone: pick a folder once in the
  Lab's "Your data" card (the app then saves a copy there straight away and every day after).
- **8 Dec, 23:31, Omar: "Okay, it's done."** He reports he picked the backup folder. Not yet checked on the phone
  (that needs his yes for another read): a file `aven2-auto-<day>-<time>.json` should now be in the folder he picked.

### His second phone, a OnePlus (paired 9 Dec 2026, 18:15)
OnePlus 11, model CPH2449, Android 16 (API 36), OxygenOS 16 (`CPH2449_16.0.5.1301(EX01)`), arm64-v8a, 1080x2412. Omar:
"This one you can use all you want and test whenever you want." So every check that isn't Samsung- or watch-specific
runs here, never on the S26. Reach it by serial (`192.168.0.164:<port>`); the port changes when its Wi-Fi toggles, and
`adb mdns services` lists it as `adb-df1fe393-...`; the pairing is saved, so `adb connect` with the port shown under its
Wireless debugging is enough. Pairing trap seen on 9 Dec: the PC first could not reach it at all (ARP failed, "protocol
fault" on pairing) until its Wi-Fi was turned off and on.

### His watch (read 9 Dec 2026, 09:13, paired over Wi-Fi debugging with his code)
Omar: "The watch you can test all you want." Read first; then the throwaway watch test app went on it (see "Stage 0, the
watch proving step" below). None of his own apps, data or settings were changed.
- **Model:** `SM-L705F`, **Galaxy Watch Ultra, LTE, 47 mm** (Samsung sells the 2024 and the 2025 edition under this
  same number; the colour suffix that would tell them apart is not readable over adb). Device `projectx2ul`, round
  480×480 screen, density 340.
- **Software:** Wear OS on **Android 16, API 36** (Wear platform release 5, so Wear OS 6), **One UI 8 Watch**
  (`ro.build.version.oneui=80000`), build `BP2A.250325.020.L705FXXS3BZF4`, security patch 2026-07-05.
- **Health paths on the watch:** Google **Health Services** (`com.google.android.wearable.healthservices` 0.99.6,
  feature `health_services`), **Health Connect** (`com.android.healthconnect.controller`, Android 16's built-in),
  **Samsung Health** for the watch (`com.samsung.android.wear.shealth` 7.1.4) and the Samsung Health Monitor app (ECG
  and blood pressure). Sensors: heart rate, accelerometer, gyroscope, barometer, compass, light, step counter and
  detector.
- **Phone side:** Galaxy Wearable (`com.samsung.android.app.watchmanager`) with the Watch7-family plugin
  (`com.samsung.wearable.watch7plugin`). The phone's notifications reach the watch through it; whether the workout's
  ongoing notification shows there with working buttons is a test still to run.
- Reach it again: `adb mdns services` lists it as `adb-RFAXC064XTT-...` (`_adb-tls-connect`); IP and port change.

## Stage 0, checkpoint 2: the rehearsals with no phone (8–9 Dec 2026)
All on throwaway installs on my emulator, never his phone. Emulator: AVD `AvenStage0A17`, **Android 17, API 37.0**
(google_apis x86_64, `pixel_9`), the same Android as his phone, run headless with `-gpu host` (the software renderer,
`swiftshader_indirect`, froze Android's system process twice while it read the screen). Every run's record is in
`D:\aven2-build\proofs\` (not in git). The drivers: `tools/native-app/core-proof.mjs` (S1a to S1c, through the test
build's door into the core) and `tools/native-app/data-proof.mjs` (E8a, E8c, E9a, E9c, through the proof runner,
`src/native/data/proofRunner.ts`, which only a test or `--proof` build has).

| Gate | Result | Record |
|---|---|---|
| S1a: Done on the lock screen, phone locked, app's JavaScript gone | **pass, 11 of 11** (rerun on the fixed build `ec9183b`) | `core-proof-s1a-2026-12-09T01-20-37-056Z.json` |
| S1b: the four ways the app can be closed mid-rest | **pass, 12 of 12** after one app fix | `core-proof-s1b-2026-12-08T23-41-56-319Z.json` |
| S1c: the core killed at 17 points inside a step | **pass, 17 of 17** | `core-proof-s1c-2026-12-09T00-31-23-862Z.json` |
| E9a: today's backup file out, clean install, in | **pass, 6 of 6**, all 1,086 records identical | `data-proof-e9a-2026-12-09T00-31-38-203Z\` |
| E9c: the fuller file (Coach, held workout step, cut-short files) | **pass, 13 of 13** | `data-proof-e9c-2026-12-09T00-33-13-534Z\` |
| E8a: the move as the real chain | **pass, 7 of 7**, 1,086 records and the Coach conversation equal | `data-proof-e8a-2026-12-09T01-19-20-300Z\` |
| E8c: an additive change and the way back | **pass, 10 of 10** with the contracts' restore fix (first run 8 of 9, see below) | `data-proof-e8c-2026-12-09T01-37-47-228Z\` |
| Kotlin core on every journal case of the contracts | **pass** (all 15 cases in `journal-cases.json` at PR #165's `b6825dc`, plus the traces and repair checks) | the build's unit tests |

**S1a.** The core starts a workout; the app's process is killed (only the core's runs); the phone is locked. The real
notification's Done is tapped on the lock screen (Android 17's lock screen shows a small notification pill, so the
driver taps it open first). Set 1 is saved by the core with no JavaScript running, the notification redraws with set 2
and the rest counting down, promoted, public on the lock screen, with +30 s and Skip. The same Done tapped again changes
nothing; a request made against the old revision is refused as stale. On opening, the app records the lock-screen Done
into history once.

**S1b**, each way with a 20 s rest running:
- *Swipe from recent apps*: on stock Android 17 neither process dies (the core's foreground service keeps both); the
  card goes, the alarm rings on time. **Found a bug here:** reopening the app did not record the core's lines into
  history. The app's recording step (`src/native/data/coreRecord.ts`) marked a run as going *after* starting it; a run
  with nothing to record finished at once and cleared the mark before it was set, so every later run in that process
  waited forever on the empty one. It only shows when the process lives on (the swipe). Fixed (`ec9183b`), passes.
- *Out of memory* (both processes killed): Android restarts the core's service within 3 s; the alarm rings on time.
- *Stop from Android's active-apps list* (`stop-app`): everything stops and the notification goes, but the alarm
  survives; at the rest's end the core comes back, alerts, and the notification is back.
- *Force stop*: Android cancels the alarms; nothing happens until the app is opened, which puts it right.
- In every way, set 1 is in history exactly once after opening, and the notification is back.

**S1c**, the core killed (test build's `crashAt`) at 17 points: after saving a start; inside set.done before arming,
after arming, after saving, after cancelling, after notifying; set.adjust before arming and after saving; a screen edit
after saving; rest.add after arming, saving, cancelling; the rest's end after saving; before and after asking Android
to alert; after saving the alert; finishing. Each time: each step once, in order, the alarm matching the running rest,
one alert per rest that ended (two allowed only when the kill came between asking and saving that it asked), the
notification shown (let go after finishing). Except the kill right after a start (the service was not running yet),
Android restarted the core by itself every time. Four first-run misses were mistakes in my checks, not the core: a
screen edit sent as a lock-screen tap (the core rightly refuses it), and a 20 s rest ending while the check read (the
checks now wait out a rest that ends within 5 s).

**E9a.** Ten weeks of made-up data (1,086 records, every one of the 18 kinds; made by
`tests/engine/proof-data.test.ts`, written with `AVEN_WRITE_PROOF_DATA=1`) brought in through the app's own "Bring in a
backup" path, saved out the way the share sheet's file is made, the app uninstalled and installed clean, the file brought
back: every record identical, field for field, counts equal.

**E9c**, the fuller backup file (`src/engine/backup.ts` `Extras`, still format 1: a build that doesn't know the extras
reads the records and ignores them). The written list: every kind of record (memory, the Coach's ping history and
settings are records); the Coach's own store (its conversation, ratings and spend; never the Claude key, which stays in
the phone's secure storage); a workout's steps that history doesn't hold yet; photos: none in the app yet. Checked on
the emulator:
- the file carries all four Coach keys and the held workout step, with where history stood (`after`, the contracts'
  recovery cut-off);
- on a clean install it comes back: every record, the Coach conversation item by item (4 of 4 messages, ratings,
  spend), and the held step replayed into history after where history stood (set 2 done, nothing doubled);
- the same file a second time changes nothing, and a conversation already on the phone is kept, never overwritten
  (since 25 Dec only the Coach's first questions make way: `docs/engine/DATA-MODEL.md`, "A backup after the first talk");
- a half file and a whole-looking file with half its records are both refused with a plain reason, and change nothing.
- *A save arriving mid-export* is proven by the engine tests (`tests/engine/backup-extras.test.ts`: the extras are
  read first, then the records, so a step saved in between is in both and recording it twice adds nothing), not on the
  emulator, where the timing can't be forced.
- A record's revision number is this phone's own counter: a restored record starts again at 1. By design.

**E8a**, the move as the real chain, with no phone. Three apps:
1. *The phone's build*: commit `7528f1d` (what his phone runs, version code 1), `dev.aven2.app`, signed with the public
   sample key exactly like his copy (`aven2-sample-7528f1d-x86_64.apk`). Its two databases were filled with the same
   ten weeks of made-up data plus a four-message Coach conversation, written by that commit's own engine
   (`D:\aven2-build\proofs\data\phone-build\`, generator `make-data.test.ts` there, outside git). It opened them and
   kept running.
2. *The export-only update*: the same id, the same key, version code 2 (`aven2-sample-2365c19-v2-proof-x86_64.apk`). It
   is the phone's build plus only what the fuller file needs: the Coach store in "Save a backup" and in the daily copy.
   Kept as `tools/native-app/move/e8a-export-only.patch` (against `7528f1d`). The rehearsal build also has the proof
   runner (`--proof`) so the driver can press "Save a backup"; the one for his phone is built without it.
3. *The final app*: today's build (`ec9183b`), under its own id and key (the test id stands in for the final one).

Installed over the top, the update kept the data; its file held all 1,086 records and the Coach conversation item by
item; the final app, installed clean, took the file in (with the plain summary a person would see) and then held every
record, field for field, and the same conversation. **So the move works as the plan drew it.** What still needs his
phone is E8b (the same chain on the S26 with his real data) and the final id's key.

**E8c**, an additive change and the way back. Build A (`ec9183b`, version 1) held the made-up data and saved a file
(`pre.json`). Build B (version 2, `tools/native-app/move/e8c-additive.patch`) adds a new kind (`photo`) and a new field
on sets (`rpe`), same format number, and wrote one of each. Build C (version 3, today's code `7648a42` with a higher
number: the recovery build, which knows neither) installed over B:
- C opened and read everything, B's photo and rpe included (1,087 records), and its own write to the set B changed
  kept B's field (the engine merges a change into the stored record, it never rewrites it from what it knows);
- `pre.json` restored on a clean C: every record up to the file, nothing more (loss limited to entries after the file,
  as planned).
- **Found and fixed:** the first run (`7648a42` as C, 8 of 9) showed C could not bring back a file *it made itself*
  while it held B's photo: the check of each record refused an unknown kind ("unknown kind photo. Nothing was
  changed."), so after a way-back the person's newest file was refused by the very build they were on. The contracts
  thread fixed the rule (PR #165 at `99be887`: a record of an unknown kind is checked on its common fields only and
  carried through restore untouched; a broken record still refuses the whole file; `docs/engine/DATA-MODEL.md`
  section 7). Rerun with C built from this branch plus `99be887` (local branch `e8c-recovery`, commit `10cbff2`):
  **10 of 10**. C takes its own file back on the same install with nothing doubled, and on a clean install restores
  it whole, B's photo and rpe included (every field equal but the revision counter, which restarts on restore).

**Findings for later stages:**
- The lock-screen Done is bound to the revision it was drawn for. A second tap on a notification that has already
  redrawn is a new tap on the next set (the app has no way to tell a double tap from two taps). Worth a short guard
  time in the notification before it accepts the next set's Done; for the workout thread.
- `USE_EXACT_ALARM` (this build's permission) can't be withdrawn by the person, so S1c's "exact alarms withdrawn" case
  doesn't apply to this build. A Play build asks for `SCHEDULE_EXACT_ALARM` instead and must handle its withdrawal.
- The keep-awake mode (`awake`) is untested; every run here used `idle` (setExactAndAllowWhileIdle).
- Samsung's own swipe, battery and sleeping-apps rules are S1b's phone cases (checkpoint 3); stock Android 17 keeps
  the processes on a swipe.
- This branch must take PR #165's `99be887` (or main once it lands) before any build for his phone, so restore
  carries unknown kinds (E8c above).
- Expo published new patch versions on 9 Dec (expo 58.1.2 and three modules), so Expo's checker now fails every build
  against the pinned 58.1.1. Rehearsal builds use `--as-built` (skips that one check, builds exactly as locked); moving
  the pins is a separate, tested change, not done mid-checkpoint.
- The emulator froze twice while a build compiled beside it, and one build ran out of memory compiling Skia. Build
  with the emulator off, then start it.
- Local branches `e8a-export-only` and `e8c-additive` (never pushed) hold the two patches above as commits.

## Stage 0, checkpoint 3: on his phone (9 Dec 2026, in progress)
Omar's yes: "My phone is free." (06:29), "Just do it." (06:38, for the separate test app). His phone, Galaxy S26 Ultra,
Android 17, One UI 9.0, build `CP2A.260605.016.S948BXXS6BZK1`, reached over Wi-Fi debugging. Only the test app
(`dev.aven2.test`, its own id and private test key) went on it; Aven 2 and his data were not touched. The build:
`aven2-test-4de010a-arm64-v8a.apk`, from local branch `phone-test` = this branch (`ab2e290`) plus the contracts' restore
fix (PR #165, `99be887`). Exact alarms come from `USE_EXACT_ALARM` (granted, can't be withdrawn), so S1d's "exact
alarms not allowed" case is not applicable to this build. Driver: `tools/native-app/phone-proof.mjs`; records in
`D:\aven2-build\proofs\phone-proof-*` (not in git). The driver never changes his lock settings; screenshots are cropped
to the test app's own notification and the Now Bar, so none of his other notifications are kept.

| Gate | Result | Record |
|---|---|---|
| Backup folder (his report "Okay, it's done.") | **landed**: folder "Aven 1" held by Aven 2 (persisted 8 Dec 23:30); `aven2-auto-2026-12-08-233046.json`, 176 KB, format 1, 239 records with a checksum (copied to a temp folder to count, then deleted) | phone read, 06:30 |
| P1: the lock screen | **7 of 7**: locked; the notification public, counting down, promoted as a Live Update; the shade over the lock screen shows it with Done, +30 and Skip, and **all three work with the phone locked** (the core's revision moves, the lock screen stays). **Not in the Now Bar**: Samsung's own items there ("Morning brief", "Sleep comfortably") | `phone-proof-p1-2026-12-09T08-08-06-512Z.json`, `phone-proof-p1-shade.png`, `phone-proof-p1-now-bar.png` |
| S1d, `idle` (setExactAndAllowWhileIdle), normal lock | **6 of 6** rests of 60–120 s asked to sound 19–96 ms after due (pass mark 2 s); 3 ended by the alarm, 3 by the service's own timer. Rests 1–2 off the charger, 3–6 on it (he plugged in at 09:13) | `phone-proof-run-idle-normal-2026-12-09T08-18-27-742Z.json` |
| S1b: force stop (`am force-stop`, the same as Settings' Force stop) | **4 of 4**: both processes stop; the rest-over does not sound while stopped (Android cancelled the alarm); on opening, the workout is there with set 1 done once, and the notification is back | `phone-proof-force-stop-2026-12-09T08-20-03-886Z.json` |
| S1d: `clock`, `awake`; forced deep idle; one rest after 30 untouched minutes | to do | |
| S1e: six unplugged rests in a row | to do | |
| S1b: swipe away, Samsung's Active apps Stop (his hands) | to do | |
| V1: his own check in his hand | to do | |

**Found on the phone and fixed (`ab2e290`):** Android's "boot completed" arrives without a restart (here right after the
test app's data was cleared). The core sent it straight to the paused notice, without comparing the boot count and
without the core's lock, so a workout started at that moment showed "Workout paused". It now goes through `repair`,
which checks the boot count under the lock.

**Learned for the driver:** a workout started from adb while the app is in the background can't start its foreground
service (Android 12+ rule); a real one starts from the open app, so the driver opens the app first. Samsung's lock
screen shows notifications as icons until the shade is opened, and goes dark about 10 s after waking.

**For the workout thread:** on the lock screen the title "Test 2 · set 2 of 4" runs into the countdown ("01:10") with no
gap (see `phone-proof-p1-shade.png`).

**What is left and how long:** about 70 minutes with the phone untouched (`phone-proof.mjs <serial> night`: the
`clock` and `awake` methods, six 60 s rests each, one 31-minute rest, then S1e if off the charger; nothing faked, every
run's journal kept on the phone and read later with `collect` if the link drops), about 20 attended minutes for the
forced deep idle runs (forcing needs the link to put it back), and about 10 minutes of his hands (V1, swipe away, Active
apps Stop).

### Recording stalled after its first pass (fixed 13 Dec)
The review of 10 Dec (`docs/research/review-2026-12-10.md` on PR #170, finding 1) found that once the app had told the
core "recorded through line N", the next pass got only the lines after N, could not find where history stopped, and
parked every later line as "line 1 is missing". Fix: each pass starts after the line before its batch
(`recordedBefore` in `src/contracts/record.ts`, used by `coreRecord.ts`), since the core hands over only lines after its
mark. The outside review (Codex) then found four edge cases, all fixed with tests: a line the app can't read now stops
its own workout (`readUnrecorded`) instead of being marked past; a recovery file's cut-off starts after the rest timer's
own lines (`backup.ts`); workout ids are looked up as own keys. **Proof:** W1 now closes and reopens the app a second
time after another watch Done. Emulator, old build ab55fc0: parked, `line 1 is missing`
(`core-proof-w1-2026-12-13T13-36-28-061Z.json`); fixed build 4abe888: 14 of 14
(`core-proof-w1-2026-12-13T13-57-15-182Z.json`). Not yet on a phone.

### The evening slot (9 Dec 2026, 18:00–20:45 Copenhagen)
His S26 from 18:00 with the new test build (`aven2-test-ab55fc0-arm64-v8a.apk`, named "Aven 2 test"), until he said at
19:11 "Stop fucking taking over my phone": he was still using it while the driver tapped, swiped and opened screens.
Everything stopped at once; deep idle and the battery were put back and checked. **Rule from it: driving the S26's
screen needs his word, right then, that he is not using it; after a stop, nothing touches the S26 or the watch until he
says go.** From 19:15 the checks that are not Samsung's own ran on his OnePlus (above).

| Phone | Check | Result | Record |
|---|---|---|---|
| S26 | Forced deep idle, `idle`, `clock`, `awake` (3 × 60 s each) | **9 of 9** asked 13–71 ms after due | `phone-proof-run-{idle,clock,awake}-deep-idle-2026-12-09T17-04/18-03/18-07*.json` |
| S26 | The two rest-over sounds (`sounds`), read from the phone's vibration record; ringer "normal" (read, never changed) | both played: the notification one as usage NOTIFICATION, the alarm one as usage ALARM; the alert's Done recorded set 2 once (the phone was unlocked at the time) | `phone-proof-sounds-2026-12-09T17-59-53-118Z.json` |
| S26 | Swipe away, Active apps Stop, by script | **not proven**: the scripted screen steps did not land; the rest-over sounded on time anyway | `phone-proof-s1b-*-2026-12-09T18-09/18-10*.json` |
| OnePlus | Normal lock, `idle`, `clock`, `awake` (60, 90, 120 s) | **9 of 9** on time | `phone-proof-run-*-normal-2026-12-09T18-29/18-34/18-40*.json` |
| OnePlus | Still, unplugged, `idle` (setExactAndAllowWhileIdle) | **late**: 61 s, 17 s (put right by repair), 153 s, then one never came (3 of 6 ended); forced deep idle the same (70 s late, then stalled; `awake` 68 s late) | `phone-proof-run-idle-unplugged-2026-12-09T18-58-51-776Z.json`, `…idle-deep-idle-…18-44-17…`, `…awake-deep-idle-…18-48-44…` |
| OnePlus | Still, unplugged, `clock` (setAlarmClock) | **6 of 6** on time (37–52 ms), and forced deep idle **3 of 3** (46–51 ms) | `phone-proof-run-clock-unplugged-2026-12-09T19-18-30-988Z.json`, `…clock-deep-idle-…19-22-37…` |
| OnePlus | Lock screen (P1) | the workout notification public, counting down, promoted; **+30 and Skip work locked**; Done not confirmed (the script did not find the shade row) | `phone-proof-p1-2026-12-09T19-39-00-100Z.json` |
| OnePlus | The two sounds, ringer on vibrate | both buzzed (NOTIFICATION, ALARM); the alert's Done recorded set 2 once **with the phone locked** | `phone-proof-sounds-2026-12-09T19-40-56-805Z.json` |
| OnePlus | Force stop | everything stops; on opening, set 1 once and the notification back | `phone-proof-force-stop-2026-12-09T19-42-16-297Z.json` |
| OnePlus, 13 Dec (test build `ed87d5a`) | Normal lock, `clock`, 20 s rests | **3 of 3** on time, the phone locked and dozing (woke 22–33 ms after due) | `phone-proof-run-clock-normal-2026-12-13T21-00-00-724Z.json` |
| OnePlus, 13 Dec | Force stop | **4 of 4** (the gate first failed falsely: it counted the journal's lines from earlier runs; it now counts only its own run's) | `phone-proof-force-stop-2026-12-13T21-04-11-593Z.json` |
| OnePlus, 13 Dec | Lock screen (P1) | **7 of 7**: Done, +30 and Skip all work locked. Done's earlier "nothing happened" was the driver: finding the button took several screen reads, the OnePlus lock screen went dark meanwhile, and the tap only woke it. The driver now wakes the screen right before each tap | `phone-proof-p1-2026-12-13T21-14-26-080Z.json` |

**What it says:** the `idle` kind (the core's default) is not enough on OnePlus once the phone sits still unplugged:
OxygenOS holds it back by minutes, and once dropped it. The `clock` kind (an alarm clock, which also shows the alarm
icon) was on time on both phones in every condition so far. Which kind the real core uses is a Stage 1 decision; the
evidence points to `clock`. **OnePlus traps for the driver:** the shell may not clear app data or grant permissions
(install with `-g`), so the driver finishes the last workout instead of clearing, and reads each workout's own alerts.

**Still to do on the S26, only on his go:** swipe away and Active apps Stop (by his hand or by script while he is not
using it), the watch checks and `link-proof`, and the overnight run.

## Stage 0, the watch proving step (9 Dec 2026, 09:30–10:35, on his watch)
Asked by the project chat while his phone was busy: prove the risky parts of a watch app with a throwaway test app, no
real screens and no look. His watch (above), worn by him the whole time, over Wi-Fi debugging. The test app
`dev.aven2.watchtest` (`tools/native-app/watch-proof/`, Kotlin, plain Views; built to `D:\aven2-build\watch-proof\`)
holds a workout in a foreground service of type health, shows the rest as an Ongoing Activity (`androidx.wear:wear-ongoing`
1.1.0, a countdown timer part), times the rest with an alarm, buzzes through the vibrator with alarm usage, takes Done on
its screen, and reads heart rate from a Health Services exercise (`health-services-client` 1.0.0, weightlifting, heart rate
only; it never starts if another app's exercise is running). Every event goes to the app's own log; the driver
`tools/native-app/watch-proof.mjs` judges each run from that log plus the watch's own vibration history and its service
and notification state, polled every ~20 s. Records: `D:\aven2-build\proofs\watch-proof-*` (not in git; pictures cropped
so none of his notifications or calendar are kept). "Wrist down" = the screen off (`KEYCODE_SLEEP`, then the watch dozes
by itself); all rests below ended with the screen off.

| Test | Result | Record |
|---|---|---|
| Rest-over buzz on time, `clock` kind (setAlarmClock) | **19 of 19 rests** on time across 6 runs: 13–44 ms after due; every buzz played in full (~2 s, usage ALARM) per the watch's own vibration history | every `watch-proof-run-clock-*` |
| `idle` kind (setExactAndAllowWhileIdle), natural doze | **3 of 3**: 18–29 ms | `watch-proof-run-idle-3x60-nohr-natural-2026-12-09T09-18-11-133Z.json` |
| Both kinds, deep idle forced (`deviceidle force-idle deep`, put back after each run; checked unforced at the end) | **`idle` 3 of 3** back to back, 15–20 ms, each fired with the watch still in deep idle (no rationing seen while the workout's foreground service runs); **`clock` 3 of 3**, 16–32 ms, and each one brings the watch out of deep idle | `watch-proof-run-idle-3x60-nohr-deep-2026-12-09T09-32-56-412Z.json`, `watch-proof-run-clock-3x60-nohr-deep-2026-12-09T09-36-15-882Z.json` |
| Countdown alive with the wrist down | **all checks**: service in the foreground and the notification posted at every poll; the Ongoing Activity shows as the workout's icon at the bottom of his watch face | `watch-proof-face-chip.png` |
| Done | the icon on the face opens the app (1 tap); Done there counts and starts the next rest | `watch-proof-done-2026-12-09T08-58-07-573Z.json` |
| Heart rate, default | live with the screen on (every 1 s, first reading 1.5–3.5 s after start). **Wrist down: nothing arrives**; 250 readings came in one batch when the screen woke | `watch-proof-run-clock-4x60-hr-2026-12-09T08-51-36-547Z.json` |
| Heart rate, 5-second mode (`BatchingMode.HEART_RATE_5_SECONDS`, which his watch supports) | **live with the wrist down**: about every 5 s, 2 s behind (median), 4–7 s at worst; 45–69 bpm | `watch-proof-run-clock-3x60-hr5-2026-12-09T09-03-01-157Z.json` |
| App killed mid-rest (`kill -9`, what a low-memory close does) | **9 of 9**: Android restarted it 2 s later; the next rest-over on time; heart rate **unbroken** (Health Services kept the exercise running while the app was dead and handed over the held readings) | `watch-proof-run-clock-3x60-hr5-kill-2026-12-09T09-11-41-124Z.json` |
| Swiped away in Samsung's recent apps | kept running (same process, still in the foreground) | `watch-proof-swipe-and-stop-2026-12-09T09-14-30Z.json` |
| Samsung's "active in background" → Stop | the process and service die, but the alarm stays: the rest-over still buzzed (841 ms late, a cold start) and the workout brought itself back | same |

**Found on his watch (true for the real watch app too):**
- **Samsung turned the new app's notifications off by itself**, 2 s after install: "AllowedList from phone has no
  dev.aven2.watchtest. So set as blocked state." (the watch's log). The phone's Galaxy Wearable keeps the list of watch
  apps allowed to notify. While blocked, the workout still ran and buzzed on time, but the countdown icon was missing
  (`watch-proof-face-blocked.png`). Turning it back on from the watch stuck (the phone answered "allowed"). The real
  watch app must check this at the start of a workout and say so, never assume it.
- **Wear OS keeps the workout's notification out of the notification list** once it carries an Ongoing Activity (as
  Google's docs say); it shows only as the icon on the face. So on the wrist, Done is in the app (or a Tile), never a
  notification button.
- **Heart rate needs the 5-second mode** for anything live during rests; the default holds it all until the wrist comes
  up. Cost in battery: not measured yet.
- **A relaunch after the process was killed replays the first launch's request** (Android rebuilds the screen from it):
  the first kill run started a new workout over the old one when the screen was next opened. Fixed in the test app (a
  rebuilt screen ignores it); the real app's screens must do the same.
- Samsung's Stop does not stop a workout held by an alarm. Whether the real app should respect that Stop is a design
  question for the workout thread.
- Install with permissions granted up front (`adb install -g`); `pm grant` afterwards did not undo Samsung's block.
- The watch drops Wi-Fi debugging when it naps; the driver reconnects and retries.

**Needs his phone (in his next slot, below):**
- W1: does the phone's workout notification reach the watch, and with which buttons? Google's docs say an ongoing
  notification is never bridged; the rest-over alert should arrive.
- W3: on the wrist, when is the rest-over felt compared with the phone?
- Done on the wrist reaching the phone's Kotlin core, both ways: a Done on the bridged rest-over alert, and the watch
  app sending Done over the Wear Data Layer (below).
- A superseded wrist button pressed after its replacement arrived (each phone button already has its own identity, below).
- W0, W12, W13 from the planning thread: his Galaxy Wearable notification settings, Quick button settings, and a
  Samsung Health session and what reaches Health Connect.

### Done on the wrist reaching the phone's core
Two ways in, both in test builds only (no screens, nothing in his real app):
- **A Done on the rest-over alert.** The alert is the one phone notification that reaches the watch. The door's
  `alertTry` (`{"sound":"notification"|"alarm","done":true|false}`) gives it a Done for the next set, drawn like every
  other button (its own address per workout, revision and action), and can move its sound to the alarm stream (channel
  "Rest over (alarm sound)", `USAGE_ALARM`), which also sounds with the phone on vibrate. `Surfaces.alert`.
- **The watch app over the Data Layer** (replaced 30 Dec by two letters and the real watch app: `docs/watch.md`, "How the two stay one"; `/aven/cmd`, `link-proof` and the linked build are gone). `Wrist.kt` in the core takes one watch message (the contracts' request, source
  `watch`) and answers with the core's answer plus what the watch shows (`Wrist.summary`: workout, revision, next set,
  rest end time). Test builds carry `WristListener` (a `WearableListenerService` in the core's process,
  `play-services-wearable` 19.0.0) that receives `/aven/cmd` and replies on `/aven/answer`. The watch test app's
  **linked** build (`assembleLinkedDebug`: app id `dev.aven2.test` and the phone test app's key, which the Data Layer
  requires; `Link.kt`) shows the phone's rest and the next set, sends Done with the revision it last saw, and keeps a Done
  it could not send, resending it with the same requestId until answered. The plain build (`assembleAloneDebug`) is the
  one the proving step above used.
- **A real Wear OS emulator pair can't run here:** pairing an emulator watch needs the Wear OS companion app from the
  Play Store on the phone emulator, which needs a Google sign-in. So the core's side is proven on an emulator through the
  door's `wrist` method (exactly the function the listener calls; `core-proof.mjs <emulator> w1`), and the transport on
  his own paired phone and watch in the slot (`watch-proof.mjs link-proof`), with the same five cases.

| Proof (Android 17 emulator, test build `ab55fc0`, 9 Dec 2026) | Result | Record |
|---|---|---|
| W1: the wrist's way into the core, the app's process killed (no JavaScript) | **13 of 13**: the watch's ask changes nothing; a watch Done records set 1 once, starts the rest, and the reply carries the rest's end time and set 2; the line says `watch`; the phone's notification moves on too; the same Done again counts once; a Done made against revision 1 is refused as stale and the reply shows the workout as it is; offline then back with nothing changed: the held Done is recorded once even sent twice; offline then back after set 3 was done on the phone: the watch's Done is refused, set 3 once, set 4 untouched, and the watch is told revision 4; lines in order; on opening, the app records the three Dones into history once each | `core-proof-w1-2026-12-09T10-00-21-933Z.json` |
| W2: the rest-over alert trials | **5 of 5**: alarm sound on its own channel (`USAGE_ALARM`) with a Done for set 2, and that Done records set 2 once and starts the next rest; notification sound (`USAGE_NOTIFICATION_EVENT`) with no buttons, as today | `core-proof-w2-2026-12-09T10-02-30-552Z.json` |
| S1a again on this build | **11 of 11** (nothing broken by the new parts) | `core-proof-s1a-2026-12-09T10-03-07-632Z.json` |

On this emulator image the shell could not kill the app's process (`Operation not permitted`), so the driver now takes
`adb root` itself (emulators only). Test builds are now named "Aven 2 test" (they were "Aven 2", the same as his real
app), so in his recent apps and Active apps he can tell them apart.

### His next slot, in order
Nothing here touches Aven 2 or its data: the phone gets only the test app (`dev.aven2.test`), the watch only the test
apps. I drive everything over Wi-Fi debugging; he never runs anything.

1. **Setup, me, 3 minutes.** Phone: the new test build (`aven2-test-ab55fc0-arm64-v8a.apk`, `phone-proof.mjs <phone>
   install`). Watch: the linked build (`watch-proof.mjs link-install`). Check the watch app's notifications are allowed
   (Samsung blocks new watch apps; the proving step above).
2. **His 10 minutes, at the start, so he is free after.**
   - Sound, twice: `rest 30 notification done`, then `rest 30 alarm done`, the phone on vibrate in his hand. Which one
     did he hear or feel, and does the alert's Done work with the phone locked (V1)?
   - Swipe away (S1b): during a rest, swipe the test app away in recent apps; the rest-over must still come.
   - Active apps Stop (S1b): during a rest, the shade's Active apps, Stop; then open the test app again.
   - The watch on his wrist (`wrist notification`): the rest-over arrives on the watch (W1), when compared with the phone
     (W3), its Done tapped on the watch records the set once, and a superseded wrist Done is refused.
   - W0, W12: he opens Galaxy Wearable's notification settings and the watch's Quick button settings, one screenshot
     each. W13 (a Samsung Health session) only if there is time.
(30 Dec: `link-proof` writes a pretend workout and his Samsung now holds his real log, so it refuses a Samsung. Use `link-bar`, `docs/watch.md`.)
3. **20 attended minutes, me, phone face down off the charger.** `link-proof` (Done from the watch app over the real
   Data Layer: once, a duplicate, offline then back, a stale one; about 3 min), then the forced deep idle runs: `run idle
   deep-idle`, `run clock deep-idle`, `run awake deep-idle` (forcing needs the link up to put it back).
4. **The night, about 70 minutes untouched, unplugged.** `night`: the `clock` and `awake` methods under a normal lock,
   one rest after 31 untouched minutes, then S1e's six rests. Read in the morning with `collect` if the link dropped.
5. **After:** the checkpoint 3 verdict; the test apps stay on for Stage 1 only if the workout thread needs them.

**What he does with his hands (plain):**
1. Hold the phone on vibrate. Tell me when it buzzes. It happens twice, in two different ways.
2. When it says Rest over, press Done on the lock screen.
3. During the next rest, open recent apps and swipe "Aven 2 test" away. Then wait.
4. During the next rest, pull down from the top, tap Active apps, and Stop "Aven 2 test". Wait, then open it.
5. Put the watch on. When it buzzes, look at it: did it buzz before, with or after the phone?
6. Send me two screenshots: Galaxy Wearable's notifications page and the watch's Quick button page.
7. Put the phone face down, unplugged, and leave it for the night.

**The planning thread's five findings, checked:**
1. Ongoing phone notifications are not bridged: **true per Google's docs**; to be seen on his watch in W1.
2. The rest-over uses the notification sound: **true** (`Surfaces.kt`, channel "Rest over", `USAGE_NOTIFICATION_EVENT`
   with the default notification sound), so it follows his phone's sound mode. The watch test used alarm usage and
   always buzzed. Which one to use is a Stage 1 decision.
3. S1d rests 3–6 ran plugged in: **true**; the unplugged, still runs are in his next slot (`night` and the forced deep
   idle runs).
4. Each button needs its own PendingIntent identity: **already so** (`Surfaces.button`: an address per workout, revision
   and action), and S1a proved an old revision's button is refused. The wrist version is in the slot list.
5. W0, W1, W3, W12, W13: listed above.

## The problem log (22 Dec)

So a crash leaves a trace. Rules in `src/engine/problemLog.ts` (tests `tests/engine/problem-log.test.ts`), the app's side
in `src/native/data/problems.ts`, Android's in `ProblemLog.kt`, `ProblemRules.kt` (JVM tests) and `ProblemSetup.kt` of
the core module.

- **Caught:** errors no code handled, a screen that crashes, failed background tasks, Java crashes in the app's and the
  workout core's process, and what Android says ended them (freeze, crash outside Java, no memory; Android 11+). Also the
  quiet failures: opening the data, a save, the backup, recording the live workout.
- **Never kept:** an error's message. Only the kind of error, a label from a fixed list, a code of a known shape, and
  function, file and line. Everything is cleaned again when a report is made.
- **Stays on the phone:** in the no-backup folder, at most 40 entries of 4 KB, a repeat only counts up.
- **Send a report:** `prepareReport()` gives the text for him to read, `sendReport()` opens Android's share sheet with
  that text. Nothing is sent by itself. No screen calls them yet: the button's place and look come with the design.
  `forgetProblems()` empties the log.
- **Not covered:** a failed Coach answer (shown on screen already), and the watch app. Not yet tried on a phone or
  emulator.
## The workout on the lock screen (22 Dec 2026, no phone used)
The real workout now runs on the core proven in Stage 0, so Done, +30 and Skip work on the lock screen. How it behaves in every
case: `docs/workout.md`, "When the phone is locked". Who saves what: `docs/contracts.md`. It replaces the first version of the
rest alert, which only followed the screen. This is what the plan calls Stage 1; Omar has approved Stage 0 in writing, not
Stage 1, so it is work on a branch until he says so.

**Decided:** the `clock` kind of alarm is the default (the evening slot's evidence: `idle` came minutes late or never on the
still, unplugged OnePlus). The rest-over sounds on the alarm volume, so a phone on vibrate is heard.

| | State |
|---|---|
| The rules: TypeScript and Kotlin give the same answer | **Tested**: the hand-written cases and random runs (`core-traces.test.ts`, `RulesTest`); GitHub runs both |
| The hand-over (`live.test.ts`) | **Tested**: 45 cases (two taps at once, a wiped core, a full phone, an update, a restart, an exercise swapped, the clock set) and 100 random workouts of taps on both sides, kills and restarts on every run, 9,000 once; no set lost, doubled or unticked by itself |
| The Android side on a pretend Android (`CorePhoneTest`, Robolectric, 76 cases): `gradlew :aven-core:testDebugUnitTest` | **Tested** on the computer: two taps, kills, restart in a rest, the clock set, late alarms, forgotten workouts, notifications off |
| The app with it, built whole and run on an Android emulator | **Passed, 17 of 17** on Android 16 (22 Dec, `4d7e166`, run 51076817984): Done, +30 and Skip tapped on the locked phone with Aven killed, each set in history once. The workout part of "One ordinary Thursday", from the real screen, passed too (22 Dec, `3d8f892`, run 51139446433) |
| Any real phone or watch: waking on time, sound, buzz, music, Samsung's and OnePlus's own rules | **Not tested** for this code. The pieces under it are proven on both phones (the evening slot), this wiring is not |

**On GitHub's emulator** (`phone-build.yml`, on every push): `core-proof.mjs <emulator> s1a` does it on the locked phone with Aven
killed: Done, +30, Skip and Done again by tapping the notification's own buttons, an old button refused, then Aven opened:
each set in history once. After that a Done with Aven only in the background reaches history without opening it. "One ordinary
Thursday" spends one rest of the real screen's workout locked. By hand, on any emulator: `s1b` (kills, restart), `s1c`
(killed at each step of saving), `w1` (the watch's path), `w2` (the alert and its Done).

**The phone test, in order (OnePlus, about 30 minutes, when it is free; ask before the S26).** A separate test build, never
Aven 2 itself; remove an older test build first (Android keeps its old buzz). `adb logcat -s AvenCore` shows each line the core
saves. Start a workout of three exercises, one of them never done before, rest 60 s. After each step, look in Aven that every
set is there **once, with the right numbers**: that is what fails the test at once, whatever else works.

Buttons, on the locked phone:
1. Install it plainly, without `-g`. First workout: Android's question appears. Say no: the note with "Turn on" shows and
   leads to the setting. Turn them on. The workout shows on the lock screen with the next set's weight and reps.
2. Lock. **Done**, twice as fast as you can: one set, its rest starts. The same on the card at "Rest over" (on 23 Dec 0.14 s apart logged two sets, because the card was
   redrawn between them; now a Done within 8 s of the last one doesn't count). Tap on steadily for five seconds: still one set, and only that one buzzes. Then Skip and
   Done at once: two sets. Without Skip, Done after ten seconds: the next set. **+30**: half a minute more. **Skip**: the rest is gone, silence.
3. Swipe Aven away, lock, wait a minute. **Done** again. Open Aven: the set is there.
4. Done on the lock screen, let the rest run out: tone and buzz at zero, within 1 s. **Done** on that alert logs the next set.
5. Go on until the exercise never done before is next: "Open Aven" instead of Done.
6. Two taps at once: Aven open beside the notification shade, tick the set and press Done in the shade together. One set.

What Aven changes, seen on the lock screen each time:
7. Tick two sets out of order; untick one; −15; swap the exercise; add one; delete a set; move one up. Then Undo.
8. Pause, lock for 90 s: silence. **Resume** on the lock screen: it rings when the rest that was left is over.
9. At "Rest over" there is one card with the next set and Done, not a folded pair (changed 23 Dec), swipe the card away and the workout's own card has Done again. **Locked: one card, with OnePlus's live switch on and off**, at 0, 2 and 5 min (on 23 Dec the live card stood beside "Still resting?", two Dones). Turn the screen on without unlocking: it stays, and at 0, 2 and 5 min it is above every card that came before it, half a minute later too (on 24 Dec "Rest over" sank under an older one). **Unlock, open another app, lock again: one card with the same words, Done in sight without unfolding, and nothing sounds or buzzes** (on 24 Dec it was folded without Done); unfolded, after 2 min with +2 min too, after 5 with Finish. **Done in sight, folded, the rest of the time too, live switch on and off** (new 24 Dec): locked before the first set ("Back Squat" and the set), in a rest ("Rest 01:45 · Back Squat", counting down every second), after Skip, and paused (Resume). Lock and unlock in a rest: the live bar comes back within a second or two, the card doesn't blink and there are never two. On the phone in another app at zero: a card comes down, the live bar says "Go"; lock it: one card. Unlock into Aven: the card goes.
9b. Do nothing after a rest, phone in the pocket: buzz at 0, a longer one at 2 min ("Still resting?"), "Still training?" at 5 min, then silence for ten. Once more with another app open: each comes down over it. +2 min on the second; Finish on the third (Aven then shows the workout ended at its last set). Do one set at a normal pace: no reminder in the middle of it.

The hard ones:
10. Done, then at once `adb shell am kill <app id>` and `adb shell am crash <app id>`: the set is there, the rest rings.
11. Active apps, Stop, in a rest: note what happens (Samsung and OnePlus differ), then open Aven: nothing lost, no late ring if over 20 s.
12. A 5 min rest, restart the phone, unlock: workout and countdown are back, it rings on time. Done works before Aven is opened.
13. In a rest, set the clock an hour ahead, then back to automatic: the rest is as long as it was.
14. Install a newer test build over it in the middle of a workout: the workout is still open, on the lock screen too.
15. Leave a workout alone for over two hours: gone from the lock screen, still open in Aven. Tick a set: it is back, and its clock goes on from where it stood (on 24 Dec it jumped from 5:27 to 2:33:52).
16. Finish on the screen, and discard another: nothing left in the shade, no alarm icon (`adb shell dumpsys alarm | grep dev.aven2`).

Sound and place:
17. In Aven, screen on, through zero: the tone once with three short beats (step 70), no banner. Another app open: a banner with the tone.
18. Notifications off, one rest: a buzz only. Ringer on vibrate, then silent, then Do Not Disturb: as the table says.
19. Music over headphones, then the speaker: it dips, the tone is heard, it comes back.
20. Still on the table, unplugged, screen off, three rests of 3 min in a row: each within 1 s, and the screen lights each time for about
    6 s, with the phone's own "wake the screen for a notification" off (it was off on the OnePlus, so it stayed dark three times up to 23 Dec). Then once
    in a pocket, once face down and once in Do Not Disturb: dark, with tone and buzz as before. `adb logcat -s AvenCore` says why, after "screen:". If it
    says "asked for, but the phone kept it dark", turn on Settings → Special app access → Turn screen on for the test app and note it: Android's guide
    asks for that switch, the first Android 16 doesn't check it ([PowerManager](https://developer.android.com/reference/android/os/PowerManager#ACQUIRE_CAUSES_WAKEUP)).

Opening and looks (all changed after the round of 23 Dec):
21. The live bar, on a fresh install or with the app's data cleared: start a workout, allow notifications, log a set: in the rest the note about the second switch; "Turn on" opens the
    right page. Switch on, start a rest, go to the phone's home screen: the capsule has the time left ("1:50", in steps of ten), opened it has the set. Screen off for
    half a minute and on: the time is right at once. Rest over: "Go". No rest: "92.5×8".
22. Open Aven from fully closed: dark blue at once, no white.
23. A workout between sunrise and sunset, then one after dark: numbers and mountain belong to the same time of day.
24. Pause, then tap the empty place left of Finish: nothing. The name itself opens "Name", with the box and Save above the keyboard; Save closes both.
    Make the paused workout small: the bar says "Paused", with a grey dot and no rest standing still.
25. Leave a workout open overnight. Home shows the day as usual with "Still open, 4 of 10 sets" and Open; no clock of 14 hours, no lunch in the evening.
26. Scroll a list, set the phone's clock an hour back, tap things in lists: they work. Then the clock back to automatic.
27. The Coach changes the plan (needs a key; made-up data). a) "Swap cable flies for pec deck": it says what it did, the routine has the pec deck, Undo brings the flies back. b) Start a workout and say
   "the rack is taken": another exercise in this workout only, on the lock screen too, and the routine stays as it was. c) "Make me a 4 week plan": it is written out first, nothing is saved before the button;
   after the tap the week on Home and in Train is the new one, and one Undo brings all of the old week back.
28. What the whole-app reading fixed (24 Dec; made-up data, no key). a) Open Train, set the phone's date to tomorrow, come back: Train and Your week show tomorrow's day at once. b) Skyr and blueberries as breakfast
   on five days: Home offers "Skyr and blueberries", Log puts both in, Undo takes both out. c) Pull-ups with 10 kg for 12: the next workout asks for 12.5 kg. d) Under You, Strength, a lift: Weight jump can be set and
   emptied. e) Make an exercise, then Edit beside it in the list: the name changes; Delete takes it out of its routine, and Undo brings both back.
29. Home's sharpness (24 Dec): close Aven fully and open it five times: the place is sharp at once, every time. The first swipe up after each opening is as even as the second. Then ten quick swipes up and
   down: if the place got softer, half a minute of quiet makes it sharp again.
30. What old Aven had, back again (24 Dec; made-up data, no key). a) With the phone's screen set to go dark after 30 seconds, start a workout and leave it on the table: it stays on through a rest and a minute more. Pause it, and it
   goes dark as usual. b) Train, Change your routines, an exercise, "In turn with the next one": in the workout Done goes from the first to the second without a rest, then rests. The same with the phone locked: Done twice, one rest.
   c) A finished workout, an exercise, "Write a note"; Train, All workouts: every month is there, and "bench" finds only the ones with bench in them. d) Change the calorie goal: today has the new one, yesterday still the old.
31. The number pad and the end of a workout (24 Dec, Codex's list 4, 5 and 27; made-up data). a) Start a workout, tap the reps of the next set and type 6, leave the pad open and lock the phone. Press Done on the locked
   screen, unlock, press "Log set": the set says 6, and the next one isn't ticked. b) On the pad, flick the weight sideways and tap the reps while the number still runs: the weight stops where it is, on a mark, and the reps don't move.
   Again, and type 9 while it runs: the weight is 9. Again, and press "Log set" while it runs: what you saw last is what was saved. c) Do every set. After the last one nothing counts down and nothing buzzes, in the app or locked.
   Then add a set: the rest that was left counts down again.
32. The watch, on the S26 (the OnePlus has no watch, there it only shows that the page opens and asks). a) Health → Watch → Connect, Android's question once: "Allow all", Allow, then on the second page both switches (past data and background), Allow: "Last synced" gets a time, "Older days" ends at "All here".
    b) Last night's hours, today's steps and the newest watch workout match Samsung Health. c) In the morning, before opening Samsung Health: is last night there? d) Weight and food: off in the test app; in the real app a weigh-in
    typed in Aven shows in Samsung Health, once, and is still once in Aven an hour later. e) "I slept 6 hours" to the Coach: that is the night's length now. f) A wrestling practice typed and one on the watch: one line in Your log; "Not the same practice as the other one" in its menu splits them.
33. The Coach's hands (needs a key; made-up data). a) Open the Coach: at most one thing is brought up; its button does what the words say, one Undo takes it back. b) "My usual breakfast" is logged at once. "Move lunch to yesterday" moves it. c) In a workout
   say "90 for 7": the set is in, and the answer is about the next set of that lift. "That was 8, not 7" changes it. "That's it, I'm done" ends it at once. d) "Chest and triceps tomorrow": a button or done, and only tomorrow has it, not next week. e) "Where do I change
   the rest timer?": a button opens Settings. f) The camera button: take a photo of a plate; the small picture stands over the field with a ✕; send it with "Add a word" left empty: the foods are logged with amounts, and the picture stands in the talk after closing Aven. g) On an empty Aven the Coach says
   hello and asks one thing at a time; "I play football Tuesdays at 7" stands in Your week right after.
34. The reminder to train (made-up data, no key). a) Type "remind me to train at" and a time three minutes ahead, on a day with a workout; allow notifications if asked; close Aven and lock the phone: the card comes on the minute and names the workout and its first set. b) Tap it: Aven opens. c) Again, but start the workout before the time: nothing comes.
   d) Tomorrow morning it still comes by itself, Aven not opened since. e) "Don't remind me any more": Settings says Off.
35. Did it work? (needs a key). a) "Swap bench press for incline dumbbell press for good, I'm stuck": the Coach does it and says it will look in about three weeks. b) "Is anything being tried right now?": it names that swap and how it stands. c) Undo under the swap: asked again, nothing is being tried.
36. Two exercises in turn (24 Dec; made-up data, no key). a) On a phone that is stuck (an "in turn" workout from `859bbdc7` or older): put the build over the top, open Aven once, start any workout: its card is on the lock screen and the rest rings.
   b) In a routine, "In turn with the next one" on the first exercise; start it, log a set, lock: the card names the other exercise, Done logs it, then comes the rest. Finish, start an ordinary workout, lock: its own card and its own rest.
   c) "+ Add set" on pull-ups without weight and on plank adds a set each time. d) Train: unfold a routine whose card is just above the bar at the bottom: the page moves up until its Start is in sight.
37. The small finds of 24 Dec (made-up data, no key). a) Settings, language Danish, change the calorie goal: the Undo line is in English. b) Train, All workouts: a back arrow; "Find"; the same number of sets as on Train.
   c) Finish a short first workout: Home says its name once. d) In a workout tap the weight, close, tap the reps: the pad opens on the one tapped, big and in the list. e) Add exercise, type "zzz": it says nothing is called that.
   f) Food: swipe the week's row to the right: a week earlier, the same weekday; to the left: back, never past today. Touch the page while it moves: the row comes back too. A tap on a day still works.
   g) Undo stands ten seconds everywhere: on Home after Log, on Food, on Train, in Settings.
   h) The usual dinner not logged, a workout just finished: on Home swipe back to dinner, Log: the page stays on dinner with its Undo in sight and its header is never "in 20 min"; Undo: still on dinner. The same on breakfast in the evening.
   i) Remove a food, open the next one at once: nothing lies on Breakfast, Lunch, Dinner; close it: the Undo is back for ten seconds. In a workout, delete a set, tap a weight: nothing lies on the number pad.
   j) A pull-up set with +12.5 kg that is a best: "★ Best" in full. Finish: "12 reps, +12.5 kg, was 11, +10 kg".
   k) Your week: do another workout than today's, then Move today's to tomorrow; also "move legs to tomorrow" to the Coach. Your log, delete a workout: the page goes back by itself, with Undo.
38. The reminder to train on the minute (24 Dec). a) Set one 3 minutes ahead, lock: within a second or two of the minute; the alarm sign shows until then. b) Set one 2 hours ahead: no alarm sign; the phone's alarm list (`adb shell dumpsys alarm`, `dev.aven2.core.TRAIN`)
   has an ordinary one 75 minutes before it. Leave the phone locked and still: from about an hour before, the sign; the card on the minute. c) Restart the phone in between, and move the workout to tomorrow in between: the same, and no sign left behind.
39. New bests, the row of days (24 Dec, made-up data). a) Pull-ups: one workout 5 kg × 8, the next 10 kg × 6: "★ Best" in the set, "+10 kg, was +5 kg" at the end, "A new best on pull-up: +10 kg" on Home, and
   the Coach says it when it finishes the workout. b) An exercise never done before: no "Best" on its second set. c) Food, swipe the row of days: the title is "Thu 26 November" on one line and the row stays where it
   is, also with the largest text. d) Two quick swipes right after each other: two weeks.
40. Files in, the live bar's note, names (24 Dec, made-up data). a) You → bring in one file, then a second: from the tap on "Bring it in" until it is done the card says only "Bringing it in…", with no Undo, no
   Cancel and no second file; "Taking it back…" the same way. b) Close the page while it says that and open it again: it still says so, then what came in. c) Close the page and open it later, also after a force
   stop: "Brought in today at …" with its Undo, which takes back that file and no other. d) Force stop in the middle of a big file: the count is the old one or the whole new one, never between, and the card says which.
   e) "Save a backup" no longer takes the Undo away. f) OnePlus, app data cleared, first workout: no note at the start; about two seconds into the first rest, with the number pad closed, "See your rest in every app";
   it goes after ten seconds, sinks away for the number pad, and is not on the finish screen or Home. g) An empty workout, the very first: "Your first workout in Aven", and Home says "That’s your workout done."
41. Speed with years in it (24 Dec, his own data already on the OnePlus). From the tap until the page is there: Home, Strength, Weekly review, All workouts, Food, Health, Sleep and recovery, the Coach. Goal: the page
   slides in at once, its content before the slide has ended or right after, and Home as quick as the others. a) Stay on Home over a new minute: nothing stutters, a tap in that second answers. b) Tap a row twice
   quickly: one page. c) Swipe back while a page is still filling in: it goes, nothing is left behind. d) No flicker and no dropped frames in the slide when the content comes, by day and by night (the old way it slid in ready made: compare a short page such as Goals). e) Start an empty workout: the card says "Add your first
   exercise". Throw it away: the Coach's top line has the same count as All workouts. f) Strength: "Looks at the last 8 weeks." under the summary.
42. What the try of 41 found (24 Dec, made-up data). a) Food: two quick swipes to the right on the row of days, with 0, 0.1, 0.2 and 0.3 s between them: two weeks back. Two to the left: home again, never past today. b) The same on the
   page under it: two quick swipes, two days. A page caught with a finger on its way out and let go: it goes on; swiped back: it stays. c) Pull-ups with +10 kg × 12 on every set, finish; then one set at +20 kg × 6 of three, finish:
   the next workout asks for +20 kg × 7. One weak set instead: it keeps +12.5 kg × 8 and says "Last time was cut short, so this follows the time before". d) The pull-up list: "6, +20" in the last column, "6 reps, +20 kg" everywhere else in the
   app (the lock screen still says "20 kg × 6"). e) Two empty workouts with different lifts: no "Last time" at the end of the second. With the same lifts: it is there. f) You: "Your data" and the line after "Save a backup" say the same number.
   g) Tap a row and swipe back at once: the new page goes, the page under it stays. With two pages open, two quick swipes back: both go. h) Food: a swipe that starts on the big calorie number, and one on the grams of
   protein, carbs or fat, changes the day; a tap on a meal's number opens its menu; a page or a sheet pulled with the finger on a number moves. i) Food opened before breakfast, breakfast logged, yesterday and back: a tap on Breakfast opens only its menu; holding it does the same. j) You, Your data: every day reads "today", "yesterday" or "24 Dec", never 2026-12-24.
   k) Food: swipe to yesterday and touch the page with a still finger as it leaves: it stops, and goes on to yesterday when the finger lifts. The same after a tap on a day further back, and after a week's swipe: it lands on that day.
   l) A meal's menu open, then Back: the menu goes and Food stays; Back again: Home. With the menu open, tap Train and come back to Food: no menu. "Clear breakfast", then Undo: all of it is back. m) Touch a sheet (Add food) while it opens: it opens
   all the way; while it closes: it closes. Tap Start and touch the workout as it comes up: it comes all the way up. n) A copy with one record says "1 record".
   o) Tap "Log set" twice quickly: one set, and the rest runs. Tap Skip twice quickly: the rest goes, no set is logged. In Add food, tap Log twice quickly: one food. p) The day's log, "Log something", then a line in the menu: the menu goes down while
   the form comes up, no blink. q) Coach, the gear, Memory with many notes: comes up from below the screen and goes all the way down. r) Throw a note down with the finger: it goes on down. s) Finish a workout, close the summary and touch it as it goes: it goes.
43. The Coach's first talk (25 Dec), on an empty app without a key. a) Open the Coach: it asks what you are after, with answers to tap; type one instead: that works too. b) Say "wrestling monday and wednesday 18.30" when it asks about other
   sports: both days stand in the week it makes, with the time. c) It ends the first part with a week behind a button; tap it: the week is in Train and the next question comes by itself. d) In the middle of it, "I weigh 82 kg": logged as a
   weigh-in, and the question stands there again. e) "Skip this one" and "Just start" do what they say. f) Close Aven halfway and open it again: it goes on where it was. With a key it is the real Coach that asks; that has not been played since its last fixes.
44. Logging fast (25 Dec), in the Coach. **Without a key:** a) "200 g skyr and 100 g blueberries": saved the moment it is sent, with one Undo. b) "500 ml water", and in an open workout "92.5 x 6", then "same again": the same. c) "200 g rice and": nothing is
   saved, a small "And…?" stands there; add "150 g chicken" and send: one receipt with both. d) "200 g chicken": counted as cooked; tap "Weighed raw": the calories change, and tapping again changes them back. e) The mic: the first tap asks for the microphone, then say
   "two hundred grams of skyr": the words stand in the field while you talk, and it sends itself. Tap the same button while you talk: it sends what it heard. Tap the cross on the left instead: nothing is sent. f) The same in Danish with Aven in Danish. **With a key:** g) "a bowl of
   oatmeal with milk and a banana": the foods are named under your line at once, the receipt comes after about a second, with "about" on what you didn't say. h) Ask something big ("make me a plan for next week") and, while it thinks, type "300 ml water": saved at once, above the waiting
   answer. i) Flight mode, "a big plate of lasagne": it says it logs this by itself; internet back on: it does, on the right day. j) "I didn't eat the rice", "should I eat pasta?": nothing is saved.
   **Also (25 Dec, after the outside check), without a key:** k) "200 g rice", "500 ml water", then "no, 250 ml": the water changes, the rice doesn't. "undo" takes back the last thing said, so it is 500 ml again; a second "undo": the water goes. l) In an open workout "Bench 95 x 8", "10 reps", "no, 8 reps", "3x8 90 kg", "warm up 60 for 10": each saved at once.
   m) The mic: "five hundred grams of skyr", a breath, "and two hundred grams of blueberries": both are logged, the mic listens on for 3 seconds after each. Say nothing at all: it stops by itself after 10. Listen for a beep when it starts listening again, and how long a breath may last.
   n) Danish without the phone's Danish pack: a line above the field says the sound may leave the phone; after the first time Android offers the pack once. o) Refuse the microphone twice: the line has a button to the phone's settings. **With a key:** p) Flight mode, a question, internet back on: "No answer yet. Try again" stays under it
   until it is answered, also after the app was closed. q) At noon "I'm having 200 g chicken and rice for dinner": not saved as eaten. r) At six in the evening "I slept from 1 to 5": the night from the watch stays.
45. What the try of 42 and 43 found (25 Dec). a) In a workout, tap the words "Log set": the set is logged, as with the round tick. b) Food, Add food, and tap at once where the sheet is coming up: it stays. With the sheet up, a tap beside it closes it. The same in Train's sheets,
   the Coach's gear and Memory. c) Add food comes straight up, not also in from the right; close it while the keyboard is up: both go down together. d) You, Weight, add one: a short sheet right over the keyboard, the number ready to type. Water, sleep and a goal in one or two fields the same.
   e) The Coach's gear says "1 note", Memory says "Goal"; no grey line under the sheets' lower corners, and the answers to tap can be read low on the screen. f) A backup brought in after the first talk (made-up data): talk until it has made a week and calories, then You, Your data, bring in a file with a week,
   calories and a conversation of its own. Before the tap it names what goes; after it the week, calories, protein and conversation are the file's, the talk's workouts are gone from Train, its notes and weigh-in are still there. Undo: the talk's week, calories and conversation are back.
   g) Home's line about a finished workout and its own summary name the same difference with last time (they compared with two different workouts of the same name). h) You, Settings, Goal weight is the one from Goals; a tap changes it there, and Home follows. No Language row until the app has Danish.
46. The first talk after its first try (25 Dec), on an empty app without a key. a) Home, "Talk": the first question is in sight, with answers to tap and no word about a key. b) Type an answer: the keyboard goes when the next one has answers to tap. c) "I play a sport": it asks which and when. d) At "How long can a workout take?" write
   "wrestling is 18.30 to 20, otherwise an hour": an hour, and the wrestling isn't lost. e) "My shoulder is sore and my knee is not great": the week leaves out the presses and squats that load them and says so. f) One button, "Put it in"; the end is read from its top and leads Home. g) Close it half way: Home says "Go on where you stopped".
   h) A new phone: "I've used Aven before", the file, "Your Aven data is in".
47. Undo of a backup asks first (27 Dec), with made-up data. a) You, Your data, bring in a file, then Undo: "Take back 1,422 records?" with what goes and what stays; nothing has happened yet, and a second quick tap where Undo stood does nothing. b) "Keep it": all still there. c) Undo again, "Take it back": the count drops, and "Put it back" stands there.
   d) Leave the page, close Aven, come back: "Put it back" is still there. Tap it: the same count as before, and the Coach's conversation is the file's again. e) Bring a file in, log a water, a weigh-in and a set in one of its workouts, change one of its foods, then Undo and take it back: those four stay, with that workout. "Put it back": everything is there, those four as you left them.
   f) Save a backup before and after two rounds of that: the file grows by a little, not by a megabyte.
48. What the OnePlus found in 44 and 45 (27 Dec), without a key. a) Start a workout, log a food in Food, go Home: the running workout is still there. b) A pair of exercises: "80 x 6", then "same again" until its sets are done: always the exercise just done; after the last it names it and asks. c) "Bench 3x8 80 kg" in that pair: the other
   of the pair is next, not what follows. d) "warm up 60 for 10" after a Bench set: a warm-up on Bench. "60 for 10" with Neck bridge next: it asks. e) "Bench 105 x 8" when the last was 80: a question and one button, "Log 105 kg × 8 reps". f) "cancel the workout": gone at once with Undo when nothing is ticked, else it asks. "same again" after a food or water: once more? No key card for any of them.
   g) "why am I tired": the key card holds your words, the field is empty for the next line; "500 ml water" then is just that. h) "200 g skyr" is the skyr you usually eat; "200 g rice" a minute after "200 g rice and 150 g chicken" asks "Again?". i) "Weighed raw" on that line changes the rice too. j) Undo keeps its place on a receipt with two lines; "undo" gives one line.
   k) A day, Sleep: a short sheet with hours and minutes side by side and the keyboard up. l) Goals, "Cut to 80 kg by Christmas": change it to 79 and 31/1 2027: "Cut to 79 kg by 31 Jan 2027". m) Food's search field is English and not cut off.
49. The second round (27 Dec): the first talk, sets and Home, on an app without data or a key. a) Type every answer to the first questions (goal, name, sport, length): the keyboard slides away, then the next question rises and stands whole above the message field with its last line ("Just start, the rest later"). b) Tap answers on and off: nothing on the page moves; Send is wide and pale until something is picked, and "Skip this one" is words, not a button like the answers. c) "Wrestling tuesday and thursday", then "Which other days": Tuesday and Thursday aren't offered. d) "Wrestling is 18.30 to 20, otherwise an hour": it says both, the week has 18:30, and What the Coach knows has 18:30–20:00. e) The hello is two lines; the answer to the goal is about that goal. f) In a workout, "8 reps" on an exercise without a weight asks for the weight, and so does "12, 12, 10"; once there is a weight both are saved with it. g) "12 pull ups" is saved without the belt from last time; with the belt on today the line says "+25 kg × 6". h) A best on pull-ups while the deadlift stays the same: Home shows the pull-ups and names them, as the summary does. i) With a screen reader, Home's week is read as it is drawn, day by day.
50. The third round (27 Dec), on an app without data or a key, installed new so Android hasn't asked about notifications yet; best on a Sunday. a) Give five training days, then "18:00": Android asks first. Say no: the answer says that the time is kept and that no reminder can come yet, the receipt says "once notifications are on", and so does the last page. Later "remind me to train at 17" says it again, with a button to the phone's settings. With a yes it all reads as before.
   b) "No time" after five days talks about five days. c) "What are your days like?" comes before your weight, and "I sit most of the day" gives fewer calories than skipping it; the question about your weight has an example to copy. d) The last typed answer before the week: the week opens with "Here is your first week" and Monday in sight. e) "I have a match on 16 January" stands on the last page. f) After it the line under "Coach" is no longer "Getting to know you". g) Train, Your week, on that Sunday: "Next week", with the workouts in it.
   h) Calories look the same in the talk and on Food (3,150). i) What the Coach knows reads as your own notes. j) Bring a backup in after that talk: the number it takes away is the number that goes, each one named, in a few short lines without arrows. Undo and "Put it back": the same count of records as right after it came in. k) Ask "how was my week" without a key: the card says what the Coach will answer then, with your words between the quotes.
51. The rest of the evening's finds (27 Dec). a) A routine with a warm-up first, like Deadlift: say "deadlift 120 x 5" before the warm-up. The workout, both Homes and the lock screen go on with set 2, and with the last set done the workout is over. The warm-up can still be ticked, or told afterwards ("deadlift warm up 60 for 8"); Undo of set 1 asks for it again.
   b) Pause in a rest, set the phone's clock an hour on, carry on: the rest has what it had left, and the workout is as long as it was. Set the clock back.
52. What the OnePlus found in 46 to 49, played through on the app of that evening (27 Dec), without a key. a) Log in your own words: "had a skyr and a banana", "bench 80 for 8, felt easy", "jeg spiste to æg": saved, or one short question; the key card only for what needs thinking. b) "Bench 130 x 8" when the last was 80 asks; "Bench 80 x 8" just after "Bench 105 x 8" was asked about answers it. c) "200 g skyr" on an app with your own skyr is yours; "weighed raw", said or tapped, changes the rice on that line too.
   d) "I've used Aven before", the file: "Your Aven data is in", what it holds in one sentence, Open Home. With a reminder in the file and notifications off it says so, with a button. e) The number of workouts is the same there, in Your data, All workouts and the backup's text: finished ones with at least one set. f) "1,302" everywhere in English, "1.302" in Danish.
   g) Your log, a day, a workout, Add a set: a short sheet, the keyboard up, the last set's weight and reps in it. h) The same day shows its night (Save without a change saves nothing; what the watch measured stays) and its foods; a tap on a food opens it. i) In a workout, "500 ml water", then "same again": it asks whether you mean the water; "same set" is the set. j) Undo a food that "Again?" asks about: the question goes. k) Undo in the Coach: "Undone" stands where the button was, nothing jumps.
   l) Add food with the keyboard up: "Logged…, Undo" lies above the keyboard for its ten seconds, and the usual foods don't change places. m) The last set done: one "All exercises". n) A goal has its date once, with the year. o) "I want to build muscle, I also wrestle": the answer says the wrestling counts. p) On a slow phone, and after Android's own question about notifications, the answers to tap stand above the message field with the keyboard away.
53. The last finds before Omar's own walk through the app (27 Dec, night), without a key. a) In a workout: "potatoes", then "200", is 200 g of potatoes; "one more at 80" is the exercise you just did; "3 sets of bench at 75 kilos, 8 8 and 7" and "failed at 7 with 85" go with one Send. b) "only got 5 hours of sleep", "two slices of rye bread with ham", "a latte and a cinnamon bun", "1 burrito", "small bag of peanuts", "pasta with tomato sauce": logged, or one short question with a button that logs a normal portion. A food the app doesn't know is named. c) "200 g skyr" on the phone with the made-up data is "Skyr natural".
   d) Your data, Undo of a backup: "Keep it" and "Take it back" slide into sight above the bar, and the question, the answer and "Put it back" say the same number. A backup with a reminder in it names its time. e) The first talk after nine in the evening on a training day: the last page and Home name the same next workout. "I have a match on 16 January" told beside something else isn't asked about again. "Goal" is only the goal. f) A lunch logged at 23:15: no "Dinner covers the rest". "set 1 of 3" never breaks over two lines.
   g) Train: a plank says "2 × 40 s", or "2 sets" when no time is set, never "2 × 1". h) Your week, opened on a Sunday when the plan starts next week or on a day in the middle of its first week: no empty "No plan yet" days on top. i) Home to You and back, slowly by hand too: the two bars are never seen through each other.
54. What the OnePlus found in `65fcee4f` (28 Dec, morning), without a key. a) Ask for something that leaves a question open ("pasta with tomato sauce", "slept badly"), then say a whole new line ("200 g skyr", "only got 5 hours of sleep"): the new line is logged as if nothing was open. b) The same sleep twice: "That sleep is already in your log." c) In a workout: "potatoes" (your usual is logged), then "200": 200 g of potatoes; "8" is still a set. d) "Two slices of rye bread with ham" with your own rye bread: only the ham's grams are asked, with a button. e) "A latte and a cinnamon bun": logged as usual sizes, said so; then "250 ml" changes the latte. "A big latte" is a big one.
   f) Your data: Undo says "Looking at what goes…" the moment you tap it, a file or a saved copy "Reading it…", Save "Making it…", and the question itself comes much sooner. A backup on a phone without settings names the reminder's time too. g) "75 kg × 8" in the Coach, "Overhead press" on Home and "1 warm-up" in a routine never break over two lines; a plank without a time says "2 sets" there too. h) The first talk's last page says "Tap Start on Home" only while Home shows Start; else the workout is "under Train when you’re ready".
   i) Building: a signed build stops when Home's pictures are missing or not all there (`--plain-sky` for GitHub's, which has none).

55. What the OnePlus found in `971f7f0f` (28 Dec, morning), without a key, in and out of a workout. a) "500 ml water", "a latte" or "200 g skyr", then "another one": that once more, with a button; after a bench set it is one more set. b) "Water", then "500", "no, 250" or "2 glasses". c) "Slept 6 hours", then "no, 6.5"; "ran 5 km", then "28 min", or just "28". d) "Pasta with tomato sauce", then "200 g of each", "the sauce was 100 g" (it asks for the pasta) or "no wait, 200 g skyr".
   e) "200 g skyr", "2 eggs", then "the skyr was 250": the skyr changes. "200 g chicken and 200 g rice", then "no, 150": it asks which one. f) "A cinnamon bun": a bakery bun of 85 g; "a barebells cinnamon bun" is the bar. g) "Barbell Bench Press, set 1 · 75 kg × 8 reps": where the line breaks, the dot is gone. "350 → 250 ml" and the ham button's kcal are whole.
   h) From `2f38856a`: "200 g skyr", then "no, 7": it asks how much skyr, and "150" is the answer. i) In a workout "two more" offers two more sets of what you just did; "2 more reps" one set with two reps more. j) Skyr eaten this morning too: "200 g skyr", "2 eggs", "the skyr was 250" changes the last one.
   k) From `929944fd`: "300 ml milk", "no, 7", "250" is "300 → 250 ml", never grams; so are "no, 250" and "the milk was 250", for juice, beer, coffee and soda too. "A glass of milk" says "about 200 ml". "250 g", or milk said in grams, stays in grams. "330 ml coca cola" is 330 ml of soft drink with sugar.
   l) From `24f346e9`: "300 ml milk", then "250 g" (or "no, 250 g") says "300 ml → 250 g", and the entry is in grams from then on; "300 g milk", "no, 250 ml" says "300 g → 250 ml". m) "330 ml cola" (or "a coke", "a pepsi", "200 g bread"): the choices are buttons with their own names and the calories of as much as you said, no list with numbers. One tap logs it; "None of these" logs nothing; writing "the second one" still works. The keyboard goes away so the buttons are all in sight.
56. Talking to the Coach the way people talk (Omar, 29 Dec: "very, very natural"), without a key; his own sentences first. a) In a workout: "log that", "log it, but log one more rep", "you know what, just delete my old set" (with several sets done it asks which one, with a button each). b) "Log the same food as yesterday from lunch today", then "you know what, undo that, just log a banana", then "make it two" (240 g). c) In a workout: "log a banana" is a banana and never a set, "log it and a banana" is both, "undo that, just log a banana" after a set takes the set back; "log it, no wait, a banana" is only the banana. d) "I got 5 on the last one", "the first one was 85", "squats now", "skip bench", "what do I have left?", "finished the workout". e) Half sentences: "same but no rice", "yesterday's breakfast without oats", "that was yesterday", "only half", "double it", "leave it where it was". f) Nothing may be logged from "don't log that", "should I log it?", "I'll do 85 next week", "my mate got 100 for 5". g) Try twenty of your own, in both languages, and write down every line that did the wrong thing: a wrong entry is worse than "I didn't get that". The answer should come at once also on a phone with years in it.
57. What came with the learned words (29 Dec), with a key where it says so. a) Without a key: "my shake is 40 g whey with 300 ml milk", then "had my shake": both foods, once; the Coach's memory shows it as "Your word". b) With a key: "the usual bar", then "no, the Barebells", then "the usual bar" again: Barebells at once. Undo of the correction takes the word back too. c) With a key, tell a whole mixed story with a correction in the middle ("..., no wait, only half", "don't log the beer"): what you ate and did stands there, the rest doesn't. d) Weigh yourself just after the day starts: Home takes the number and stops asking. e) From the outside check: finished set, tap the reps, tap the dimmed point, Back: the set stays done. Two fast taps on a food's plus, or on Add exercise: one each. Leave the number pad open, lock, finish the workout from the lock screen, start a new one: no pad over it. A recipe with the same ingredient twice: swipe the first away, the second stays and can be swiped. Your log, Log something, Sleep at once: it opens.
58. The whole day in one go, and patterns (29 Dec), made-up data. a) With a key, in the evening: tell a whole day by typing (weight, three meals, a workout "at five", a drink, "two litres of water"). Each thing on its meal, the said times in the receipt and in the log. b) Tell the same day again: nothing twice, "Already in your log: …". c) "Undo all" under the answer, and in a new try "undo that": the whole day is gone, what was in before stays. d) The same by the mic, with pauses of two to three seconds to think: it waits and sends one message; a short line ("log 80 for 8") still goes at once. e) Health, "Sleep and your lifts", on a phone with a year of data: the page and the Coach open as fast as before. A pattern itself is only brought up when the log has one (`docs/patterns.md`). f) The new Home: turn the phone's text size or leave and come back many times while something moves; no crash (Codex's find, never seen). g) Samsung Health: "take out what Aven put there" empties all of it.
59. What the OnePlus found in `e10f9880` (29 Dec), made-up data. a) Without a key, with a food logged just before: "200 g skyr, or no, 300" is 300 g and the food before stays as it was; "a banana, no wait, an apple" is an apple; "I forgot I had two eggs" adds the eggs; "undo that, just log a banana" while "Again?" stands there takes nothing old away. The same with a key: the AI does it. b) "Skip the butter", "make it two" and "only one" right after the question or the food they are about. c) Your log, Log something, and at once a tap where Sleep ends up (66 to 420 ms): nothing opens until the list is up, never Weight or Sport. The same on a food's own menu and the exercise menu. d) Add food, Mine: the name on one line, the kilocalories under it, both from the left, as under Usual. e) In a new recipe, swipe an ingredient away: "Removed …" with Undo under the list, and Undo puts it back in its place. f) Open the number pad on a set, pull the shade down and press Done there: the pad now says Save, and what was typed is still in it. g) A second workout the same day, started with the Coach's button: a button to open it comes under "Started …". Not changed: a Done in the notification within 8 seconds of the last one still doesn't count, and with Aven in front it doesn't ask to finish; that question comes when he has left Aven.
60. Reminders, alarms and the calendar (29 Dec), made-up data and a made-up event or two in the phone's calendar. Works without a key unless it says so. a) "remind me to stretch in 3 minutes": Android asks about notifications the first time. Lock the phone, swipe Aven away: the card comes within the minute, with Done and In an hour. Tap In an hour: it goes, and is back an hour later. b) "remind me to buy skyr in 10 minutes", restart the phone and unlock it: it comes. The same with battery saving on, and with the phone turned off past the time: then it comes late, with "This was for 17:00" under it. c) "remind me to buy skyr at 5", "make it 6", "what reminders do I have", "delete it"; "remind me to call the dentist at 8" asks which 8 when both are still ahead. d) "remind me to drink water after my workout", start a workout and finish it on the lock screen: it comes. With a key: "10 min after wrestling". e) "wake me at 7" and "wake me at 6:30 every weekday": look in the phone's clock for the time, the days and the name. No Undo; the answer says where to turn it off. f) "put wrestling in my calendar friday from 18:30 to 20:00": Android asks about the calendar now and not before. Say no once: the answer says it isn't in. Allow it: the event is there, once, in the Google calendar; Undo takes it out. g) With a key: "move it to 19", then ask to move or delete an event the calendar app made: a button first, and Undo puts it back. One with a guest: it says no. h) With a key: put an exam on a training day at the usual time, then ask "what does my week look like?": one suggestion as a button; tap it, and "time to train" comes at the new time. i) "what have I got tomorrow" without a key shows the day. j) Look: the card's words fit, in Danish too.
61. What the real Coach got wrong, and meals to pick from (29 Dec), made-up data. Without a key: a) in a workout, "did 60 for 8, 8 and 7" ticks three sets, also when two are the same ("12, 12 and 10"); "that's me done for today" ends the workout and ticks nothing. b) "What can I eat right now?": meals as buttons that suit the hour. Tap one, Undo, tap another, and in a new try say "the second one": exactly that meal goes in, once. Look at how three or four long buttons sit in one answer. With a key, if there is one on the phone (each message costs a cent or two, so a handful at most): c) one clear order in odd words: the app's line with Undo is the whole answer, with no words after it. d) A question with something to log: the words appear while they are written, in the card that was waiting, without a jump, a blink or the list moving when the answer is finished; what is logged shows before them. e) Read slowly up in the talk while words arrive: the list stays where the finger left it. f) Close the Coach while words arrive and open it again: one whole answer, nothing twice.
62. Three meals to pick from (29 Dec), on a phone with at least two weeks of food in it. a) Add food at a meal: up to three whole meals stand on top of the usual foods, with calories and amounts, over the keyboard. Tap one: a page slides in with its foods ticked, other foods he has at that meal under them, and Log with the calories at the bottom. Nothing is logged yet. b) The tick takes a food out and in, the calories follow, no row moves. Tap a food: its amount, Done, back with the new one. "+ Add another food": search, scan, own food, "Add to the meal". Log: it goes in as it stands, the sheet closes, one Undo. c) Lowest on that page: why it is offered, with a count that is true. "Not any more": back in the list it is gone, Undo brings it back. "Never" the same. d) Log only the coffee, open the same meal again: the rest of a breakfast with that coffee, and no other. e) Add one food with its + while the three stand there: the rows don't move. Then open a meal that has it: it isn't in twice. f) Fill in yesterday's dinner: yesterday's three. g) A weekend against a weekday. h) Home names a meal only when it was like it at five of the last six and the very same foods at four; "log my usual breakfast" to the Coach. i) The single foods: the ones of this meal first. j) A long name and four foods: nothing cut off that matters.
63. Unfinished things and the search (29 Dec). a) New recipe, three ingredients, Back, close the sheet, stop the app: New recipe still has them. "Start over" empties it, with Undo. After Save the next one is empty. b) The same with New food and its numbers. c) "200 g skyr" and "skyr 200 g": skyr, no gin, no salmon; "2 eggs", "7up", "1,5% milk" as before. d) The milk is called "Milk, partly skimmed, conventional (not organic), 1.5 % fat".
64. Times of day (29 Dec): "remind me to train at 22.00", "I trained from six to seven", "I had skyr at 8 and wrestled at half past six". Aven answers. It closed itself on all of these up to `98f8f26a`, also in `031b2530`: the phone's JavaScript (Hermes) gives `matchAll` no named groups. `tests/like-the-phone.ts` makes every test here behave like that; 126,156 readings of 8,900 lines were the same on Hermes and on the computer afterwards.
65. The note with Undo waits for him (29 Dec, in the build after `62997989`): log a food, turn the screen off for half a minute, open the phone again: the note is still there with Undo, for ten seconds more. The same after a look in another app. After more than ten minutes away it is gone.
66. The OnePlus's sixteen finds in `62997989` (29 Dec), made-up data, without a key. **Reminders and alarms:** a) "remind me to buy skyr at 20", "make it 21", "delete it": it is off the list. b) Two reminders, the later one first: "what reminders do I have" says them in order of time; "delete the skyr reminder" takes that one. c) In an hour, pressed on the locked phone: the list has it at its new time. d) "remind me to stretch in 40 minutes", then "wake me at 7 in the morning": the alarm is set and the Coach says so; plain "wake me at 7" is the morning too. **Calendar** (GitHub's phone does this with one made up there): e) "what have I got tomorrow", "put wrestling in my calendar friday from 18:30 to 20:00", "move it to 19", "undo that", "delete it"; also the other way round ("friday 18:30 to 20 wrestling in my calendar"). **Times:** f) "ate a banana at 14:30", then "no, at 15": the food's time follows; "went for a walk from 7.15 to 8" is 45 minutes. g) "What can I eat right now?" on a day over its calories: it says by how much and stays small; no "raw" in a name. h) "log my usual breakfast" with breakfasts that differ: nothing is logged and it says why.
67. Food's pages (29 Dec). a) "skyr 200 g" in the search has the same "Log it" card as "200 g skyr". b) Mine, New recipe, Back or Save: Mine again. Type "sky", open a food, Back: "sky" is still there with its list. c) New food, fill in two fields: "Start over" stands under Save; tap it, Undo, all is back. Tap it again, close, open New food: empty. d) A usual meal, "Never suggest it for dinner", let its Undo go. Under the suggested meals stands "1 meal you said no to"; tap it, "Suggest again": the meal is back among them, with an Undo.
68. The locked phone (29 Dec). a) The last set done: the workout's card says "Every set is done" with Finish in sight at once (up to `62997989` it came with the reminder ten minutes later). A tap within three seconds of the last Done doesn't count. b) Number pad open, lock, Done and Finish on the card, unlock: the workout is saved, no pad stands there, a new one starts clean. c) Pull-ups with weight, 12 reps last time in a range of 6 to 10: "+2.5 kg on every set: set 1 hit 12 last time". The suggestion was right; only the sentence said the top of the range.
69. The numbers during a rest (29 Dec, the build after `bc97f866`). In a rest, and in the three minutes after it, a tap on the line under the clock ("→ Set 2 · 17 reps") opens the number pad on the reps. Before, only the big numbers and "All exercises" did.
70. Buzzes that tell him where he is without looking (29 Dec): one, two, three. a) Phone locked in a pocket, a rest of a minute or more: Done gives one short buzz, ten seconds before the end two short ones, at the end three long ones with the tone. Is it easy to tell them apart through the pocket? b) The same with another app open, and with Aven open (there the three are shorter, and the last three seconds no longer tick). Never two on top of each other. c) +30 in the last ten seconds: the two short ones come again ten seconds before the new end. Skip or Pause: nothing more comes. d) A rest under half a minute: only the end. e) Silent and vibrate: all three are felt. Do Not Disturb: as the end of a rest always did (through when alarms are let through). f) "Rest over" switched off in the phone's settings: neither the two nor the three.
71. What `bc97f866` still lacked (29 Dec, without a key). a) "wake me at 7" twice, then once more after it was deleted in the clock: the clock has it every time, and the Coach never answers with something about numbers or exercises. "Set another alarm for 8": it is set, and he hears that the one at 7 rings too unless he turned it off. "Make it 8:30" sets that one as well. b) "wake me on friday at 7" from another day: it says why the clock can't, and what to do. c) The same reminder or calendar entry twice: "set already"; taken out of the calendar by hand and asked for again, it is put in again. d) Where he adds food, "1 meal you said no to" stands under all the foods and says for which meal. Still to look at from before: the sentence under a raised weight (68 c), the Undo note with the screen off (65), 66 e and 68 b.
72. The Coach writes Home (29 Dec, needs the Claude key; a few cents a thought). Settings, The Coach writes Home, On: within a minute or two Last thought has a time and This month a cost; Off again: Home says what it always said. a) On, close Aven, open it a few minutes later: the line is another one than today's fixed words, in two lines at most, and every figure in it is right. b) It never changes while Home is looked at, also past the hour. c) A tap on the line (the new Home) opens the brief, when the Coach wrote one, and why it says it; each no takes the line away at once, Undo brings it back, and Settings lists the no. d) Log what the line asks for: it goes. Finish a workout: the line from before is gone at once. e) No internet, a wrong key: the app's own words, no error on Home, and Last thought says it didn't get through. f) Aven closed overnight, on battery, with the watch on: the morning's line stands at the first look, about last night. g) Talk about it opens the Coach with that line. h) (30 Dec, the new Home) All of the words stand at the top under the date, one to five rows, clear of the profile button and of the number, also in the dunes and at the glacier, where there is least room; what is missing comes on a tap. i) The button above the bar is there when a usual meal, a workout or tomorrow's alarm is due, and otherwise nothing is; it doesn't come or go while Home is looked at; after a tap there is a tick with Undo, and it is gone at the next opening. j) Pulling the widgets up works from the empty water too. k) The words read easily outdoors at first light, in the city and in the forest.
73. What `3d24ac54` still lacked (30 Dec, the build after `4c1a2249`). a) Between midnight and four, or until the hour his day starts if that is later: "200 g skyr" to the Coach, and Add food on Food, go under Snacks of the day before, never under its breakfast. After that: breakfast of the new day. b) Phone in light mode, Home in its night look, the Coach opened from Home, and the workout pulled up over it: the clock and battery at the top can be read, and are right again on Home when it closes. c) Alarms at four or more times, then one more: he hears the two set last and "and 2 more", with commas. d) Known: the OnePlus's clock keeps both when the same time is asked for twice. Aven sets it again on purpose, since no app may ask the clock if the first still stands.
74. What `246bfd34` still lacked (30 Dec, the build after it). a) An alarm in the phone's clock for the morning, a workout started, a set logged, Skip, Home, the night page: "Alarm set for 07:05", also while Aven's own alarm (a rest, or the question five minutes after a Skip) is the next to ring. Aven keeps the alarm it saw before its own went in front (`Alarms.keep`, `Alarms.wakes`). When it can't know (it was opened from Aven meanwhile, or nothing was set before the workout) it says "Is your alarm set?" with Look, and **never offers Set**: a second alarm is worse than a question. The same when any other alarm rings first, for the oven say. After the workout it looks again by itself. A reminder of Aven's own stands aside for the look, so then it always knows. *Left:* an alarm changed in the clock during a rest, without going through Aven, shows the old time until the workout's own alarm is gone. b) At night "remind me to stretch at 6:30" is the next 6:30; by day it is the evening's; "tomorrow at 6:30" can be both, and is asked. Calendar events at 6 stay the evening's. c) "Remind me to stretch in an hour", "in half an hour", "om halvanden time". d) Settings, The Coach writes Home: a switch instead of an arrow, no rows of zeros while it is off, two sentences less. "Try the new Home" and "Send my weight and food" have the same switch. e) The workout dragged down slowly from Home at night: the clock and the battery take Home's ink as the sheet's edge passes them, and the workout's when it is back up. *With the button that comes and goes (30 Dec, the build with step 75):* on the new Home only an alarm still to be set has a button at night; "Alarm set for" and "Is your alarm set?" stand on the old Home, and on the new one nothing does.
75. The watch's first reading, and every build over the one before (30 Dec, the build after `b63db254`). On 30 Dec `246bfd34` went on Omar's own Samsung, so **from then on every build must update over it without losing anything**: `tests/engine/older-build.test.ts` opens the database that build's own code wrote (made-up data, watch reading cut off halfway) with today's code. A change to how data is saved gets a file of its own beside it. a) Health > Watch said only "Reading…" for minutes. Now "Last synced" has its time as soon as the last two weeks are in, and "Older days" says "Back to 12 Aug" with "Come in so far: 212 nights, 40 workouts…" and that it goes on the next time if he leaves. Leaving in the middle used to stop it for up to five minutes; now it goes on at once. Why it is slow, and what is asked less: `docs/health.md`, "What comes in from the watch". b) Old Aven's file and the watch, in both orders (`tests/health/old-and-watch.test.ts`): with the same ids nothing was ever doubled; with new ids from Health Connect every workout was, and now isn't. Undo of the file used to keep the watch's older workouts out for good; now they are read again. *Only a phone can say:* how long the first reading takes now.
76. What his own watch showed on the first day (30 Dec, the build after `5ff2d677`; no saved data changes shape). a) **Sleep:** a late morning sleep said "Not measured" (07:12 to 10:03 on 30 December, 06:23 to 08:40 on 25 December). Now any sleep is said, and Health, Your log, Home and the Coach read the same minutes. 7 December said 3 h 17 on one page and "The watch isn't sure" on another; now it reads the same everywhere. Rules: `docs/health.md`, "Sleep at any hour". b) **"Save a backup"** opened the share window, which never tells whether anything was saved, so "Backup made with 1,412 records" stood there after closing it. It now opens Android's own save window: "Backup saved with N records" only when every byte is written, "No backup saved: the window was closed" otherwise, and a half-written file is deleted. c) Steps say "None yet" instead of "Not synced yet" once the watch has been read. d) Resting heart rate and HRV have no empty place any more: Samsung Health doesn't share them. *Only a phone can say:* the save window (close it; save to Downloads; save to Drive without a connection), and on his Samsung 30 December (2 h 51 or what the watch counted as asleep) and 25 December (2 h 09).
77. What the OnePlus found in `5ff2d677` (30 Dec, the build after `a22e62c7`; no saved data changes shape). a) **New Home, a workout running:** a tap anywhere on "Pull, Rest 2:41" opens the workout, at once and every time; before, only "Open" did and the words pulled the widgets up. A swipe up on it still brings the widgets, and the line over them opens the workout too. b) **"Remind me at 6:30"** at 22:35 is tomorrow 06:30, at 17:00 today 18:30, never a question; "tomorrow at 6:30" is still asked about. c) **Words and button:** from 10, with a workout without a time and lunch not due yet, "Today is Pull." stands over Start; from lunch's hour "Have lunch and you're ready for Pull." over Log. d) **The screen reader** reads only the page he is on: with Train opened before, a workout started and made small, go to Home, You and Settings; nothing of Train or of the workout's own page is listed. Tabs that are out are moved off the screen now, so changing tab fast, back and forth, is worth a look too. e) **The five dots** over the button are gone at now; they come while he swipes sideways, stay while he looks at another hour, and go when he is back.
78. Five small finds from the OnePlus in `a22e62c7` (30 Dec, the build after `231e61a1`; no saved data changes shape). a) **Backup, one count:** You, Save a backup says "Backup saved with 2,037 records"; opening that file right after says "2,037 are here already", not the deleted ones on top (2,178). b) **A sleep length typed over the watch's:** 3 h 10 over 07:12 to 10:03 shows 3 h 10 and "as you wrote it", without the times and the minutes awake it has no room for; 2 h 30 still shows both, and the watch's own night is back when it is removed. c) **How much, a food with usual numbers** (chicken breast): "Typical values", once; one from the DTU with a usual portion still says "DTU · typical values". d) **Without the Coach's key**, "I slept from 7:12 to 10:03 this morning" is logged as 2 h 51 with its times, in Danish too, and stays the one sleep when the watch saw it as well; after a whole night it goes beside it as a nap; said late in the evening without "this morning" it is one question with the hours in it. e) **A backup file with something changed in it** (a made-up one, one digit changed): "Something in this file changed after it was saved, so Aven can't trust what it says. Try another backup. Nothing was changed."
79. What Omar's own phone showed with the old log in it (30 Dec, the build after step 78; no saved data changes shape). a) **Water goal:** the old file says `waterMl: 2` and means litres. A goal up to 10 in a file is read as litres, and one that came in as "2 ml" is put right the first time Aven opens, only if he hasn't changed it since (`mendWaterGoal`). Taking the old log back still works after that. On a phone: Settings, goals, water says 2 l (2,000 ml) after the update, and so do Food and Home. b) **Usual night:** no "usual" and no bedtime from a few short nights; rules in `docs/health.md`. The old log's nights were counted all along, but it ends on 2 November and only the last 60 days were looked at; now it looks half a year back when they hold too few. On a phone: Health, sleep, says a usual night of ordinary length from many nights, or "N more full nights needed"; Home never says "Be asleep by 04:15" from it. c) **Undo of the old log:** it has asked first since 25 December and goes away after seven days; now the question says what leaves the phone, "64 workouts, 912 sets, ...", and that everything he logged himself stays. d) **Two records at the same time from the watch** (two walks at 22:09) count once, in Train, the week and for the Coach.
80. The faults the OnePlus found in `231e61a1` (30 Dec, the build after `1e66d08b`; no saved data changes shape). a) **The trip to a new place:** finish a workout and tap Home: from about 2 to 4 seconds after the tap the clouds in the lower half are clouds right out to the left edge, no flat streaks. (The clouds' picture goes round in a circle, and the phone's chip let it end at its edge. Making it end there on a computer gave the same streaks, left only and up to half the width; now the drawing goes round by itself, and looks the same on a chip that does and one that doesn't. That the chip mixed it up with another picture in the same slot, number 5, is a guess; it has a slot of its own now, 16.) "min trained" fades while the number is carried past the words, and never stands against them. b) **A swipe up that begins on the running workout** (on its words, on Open) brings the widgets; a tap anywhere on it still opens it, also right after coming from Train and with a paused workout, whose row used not to answer for half a second after its words changed. On the other tabs the small bar is still pulled up into the workout. c) **The finished workout:** `uiautomator dump --compressed` has that page only, nothing of Home or the tabs; the same under the open workout and under the Coach. Close it and Home is read again. d) **Tabs:** 7 to 12 taps at 16 a second end on the last one tapped, page and highlight. Two causes: Home tapped just after another tab was swallowed, since Home still thought it was there; and a second tap on the same tab could send the highlight back to the one before. e) **The open workout dragged down**, slowly, on Train and on Home, light and dark: its page is whole down to the screen's edge all the way, the bar shows only as the page fades in the last quarter, and no straight line cuts it off at the bottom. (It was held above the bar by a frame that rose while the finger went down.) On its way it can still be turned round, the bar under the small strip answers at once when it has landed, and Done on the finished workout slides the whole page out at the bottom.
81. What the OnePlus found in `ec3174c9` (30 Dec, waits for the next real change; no saved data changes shape). **A weight goal follows the latest weigh-in:** one of 79 kg that was reached once and stands at 93.1 kg today said "Reached, 100 %". Now it is an open goal again, with "reached 20 Oct" beside it and the way there counted from today; back at 79 it is reached again. A day up to a kilo over it changes nothing (half the way, when the way was under two kilos). With its date behind it the page says the date has passed and when it was reached; the Coach knows it was reached in time and that the weight has moved since, and no longer says "You did it". *Left on purpose:* at 19 taps a second 3 of 46 rounds on the tabs ended on an earlier one, page and highlight together; at 6 to 8 a second, which is as fast as a person taps, all 14 were right.
82. Sleep after a short night (30 Dec, from Omar's own phone, the build with step 81; no saved data changes shape). Rules in `docs/health.md`. a) **The score** said 0 for every night of three hours or less, with "−100 short of your need". Now a night of 2 h 30 is about 14 of 100, a worse night is always lower than a better one, and the reason is in hours: "5 h 30 min short of your need (−86)". Seven hours is still 80. b) **The usual night** comes from the full nights only, with how many were too short to count. *On his phone:* Health, Sleep and recovery: the usual night is longer than before the update, and Home's "less than usual", the bedtime and the Coach follow the same number.
83. The phone's side of the watch (30 Dec, `docs/watch.md`; branch `claude/project-thread-rvt2s9`). Saved data: a set may now carry `restAfter`, the rest he really took after it; old records are untouched and stay valid. a) **Without a watch nothing should feel different:** Done, +30, Skip and the three buzzes at Go, locked and open, as in steps 69 to 71. b) **The real rest:** Done, wait, press Start or Done on the next set, finish; the backup shows `restAfter` with the seconds on the sets that had a rest. Undo of a Done takes it away. c) **"Last time"** goes to the phone's own part with each set, for the watch only; nothing on the phone shows it. d) **With his watch:** the steps in `docs/watch.md`, "The watch test". Never write a pretend workout on his own Samsung: `watch.mjs` sends them to the watch only.
84. The new Home after his first look (31 Dec, branch `claude/project-thread-9cfas7`; no saved data changes shape). Rules: "Blur, edges and openings since his first verdict". Only with the new Home on (`dumpsys activity dev.aven2.test | grep -c AvenHomeView` is 1 or more). a) **The glass:** widgets up, day and night, a true screenshot beside the drawing (`aven2/home-native-2026-12-30/why-blur/2-cause/`): haze behind the words, no torn copy of the trees. Also behind an open pop-up (the plus on Weight) and behind More widgets. b) **At rest** nothing looks out behind the bar or Coach, at every stop of a long list; the next widgets come up with the finger, without a jump, a gap or one that comes late, also while editing. c) **Under the buttons** the page runs to every edge; nothing softened outside a button's own shape. d) **Openings, on film:** the big number (tap and pulled back), the bottom pill into its pop-up, a missed night, a workout, a sport, the alarm: each grows out of what was tapped and goes back into it. e) **The small pop-ups** say what helps him answer, in English and Danish; a long line isn't cut; Save writes one record and Undo takes it away. f) **Smooth** as before under a finger.
85. What the OnePlus found in `5209120e` (31 Dec, the build after `8dc6d19e`; no saved data changes shape). a) **A tick by mistake:** tick a set, take it back, tick the right one: the rest of the set before runs on to the real next set (47 s, not cut at 19). The last set of a workout keeps no rest, also when Start was pressed after it. Over 30 minutes is no rest. The countdown comes back too, at the time it would have been at: tick set 1, 20 s later tick set 2 by mistake, take it back: set 1's rest runs on in Aven, on the card and on the watch, and buzzes at ten seconds and at its end. Taken back after that end: it shows as over and nothing buzzes. Try it from Aven, and with "Fix set" on the watch. b) **Corners:** All exercises, tick and untick: the kg and reps boxes stay round; so does the dot under a day on Food after its first food (`docs/LESSONS.md`, "Building the native app"). c) **Portions:** the dial says "8 × slice", the line and the receipt "8 × slice (about 360 g)", the same on Food, in recipes, ready meals and from the Coach; one is still "1 slice ~45 g". d) **How much:** the four meals stand with the Log button, so a long name never hides the chosen one. e) **"2 skiver rugbrod"** after English lines is answered in Danish. f) **In the search** the same words give a "Log it" card also when the bread he usually eats has no slice of its own: a slice weighs what the library's rye bread does, shown as "about 90 g" before it is logged. An amount that can't be worked out shows the card with "how much?".
86. "Last night" is one night everywhere (31 Dec, found on the OnePlus in `5209120e`; no saved data changes shape). Rule: `docs/health.md`, "Last night". a) With a night the watch cut short (2 h 30) after a known one (3 h 10), at 04:30 as well as at 09:00: the old Home's Sleep card says "2 h 30, at least, last night", the new Home "2 h 30 last night, maybe more than the watch got", Health 2 h 30 with "The watch may have missed some of it". 3 h 10 stands under the day before, nowhere as last night. The last bar is 2:30 under Today, 3:10 one back; the plus on the widget's page still puts in the whole night. Home pulled down once more late in the day or before five: "2:30 Last night", "3:10 Yesterday", and the watch's piece in words. b) Between four and five with nothing in yet: "3 h 10 yesterday" and "This night isn't in from your watch yet". c) The alarm's "Last night" line is only there when last night is known. d) Ask the Coach how you slept: at least 2.5 hours, maybe more. e) A log with only a nap and no night at all closed the new Home; it says the nap now.
87. The openings mended and the clearer night glass (31 Dec, branch `claude/project-thread-9cfas7`; no saved data changes shape; seen on a computer only). With the new Home on, on film, day and night. a) **Big number into the alarm and back:** on closing it goes in behind the rocks with no switch to see, the reflection comes with it over about a third of the way; on opening no letter or button is cut at the left, and the number stays clear of "Last night". Once with the minute changing while it is open. b) **The other numbers** (protein, a lift, the night; pulled back too): no words over each other, nothing under the number. c) **The bottom button**, alarm and wrestling, both ways. d) **Sleep** (a night that was less than usual) and **Weight**, small and square: nothing goes under the number; three weigh-ins are a line. e) **Smoothness of a) both ways:** the land now draws while the reflection goes, where it used to hold still; no more late pictures than `42381e53`. f) **Night glass:** true screenshots at 22:00 in a few places, a page and a pop-up; sunset and day look as before. g) **The Milky Way:** ten starts at 22:00 at the lake show the same sky.
88. The closing without a stutter, and what the OnePlus found in `f46c292f` (31 Dec, branch `claude/project-thread-9cfas7`; no saved data changes shape; seen on a computer and a pretend phone only). With the new Home on. a) **Closing the big number** (alarm at night, protein), by Back and by the cross, after the page has stood open for 5 s or more: no late picture at 150 to 235 ms. The line per movement (`setprop log.tag.aven-home DEBUG`) says "place painted 0 times" or nearly for the closing. In the lab app the same with `--es tries pair=0` is the old way, to compare. b) **Closing it at once,** within a second of opening: as before, never worse. c) **A missed night and Workout** from the plus on their page, and a missed night from a free day in the graph: on the way back the circle has its plus the whole time and never jumps, by day and at night; also when it is saved. d) **Save the wrestling pop-up on a moment that isn't now** (the afternoon, pressed in the morning, a sport without a time in the plan): Home stays at wrestling and says it is done, and the line with Undo stands there. The missing line was never seen on a computer: film it. e) **The exercise page:** the number passes no dates under its graph.
89. Two small finds of the OnePlus on `d1407812` (31 Dec; no saved data changes shape; seen on a computer only). a) **Slices of his own bread:** with an own food "Rye bread" that has no slice size, logged once or more, search "2 slices rye bread" and "2 skiver rugbrod": the card says "about 90 g" with "Log it", not "how much?". It only knew the library's bread by its Danish name. The same for "Schulstad rugbrød". A "Pumpkin bread" still asks, for a slice of white bread is no measure for it. b) **Changing a logged food with a long name:** the name is written smaller, whole, with its other name on one line, and the button says "Save · 214 kcal", so the calories are in sight whatever the name and follow the dial.
90. The second sport, the receipt and the light (31 Dec, branch `claude/project-thread-9cfas7`; no saved data changes shape; seen on a computer only). With the new Home on. a) **Two things on one day:** log Wrestling without a time from its moment later in the day, on a day that also has Judo or a workout: Home says wrestling is done, then goes on with the rest of the day, and nothing planned is gone. The same with a workout logged without a time. The old Home reads the same day, so look there too. b) **The receipt:** on film from Save until it stands. The pop-up's glass sinks into the button's place without ever being gone or empty for long, and the tick, the words and Undo come in it. Leave it alone for ten seconds: its words go and the button's own come, on the same glass. Undo, and pulling it down with a finger, work as before. c) **The light:** in the dark (before 7 or after 17), Save from a moment at 16:00 and one at 18:30, and Undo after it: the sky goes to now without getting brighter than a dim dusk. By day it runs as before. d) **Smoothness** of b) and c): no late pictures while the pop-up closes.
91. The receipt again (31 Dec, branch `claude/project-thread-9cfas7`, what the OnePlus found in step 90; no saved data changes shape; seen on a computer only). With the new Home on. a) **Never empty:** on film from Save until the line stands, three times: the name ("Wrestling, Today") is on the glass the whole way down, and gives way to the tick, the words and Undo. Not two texts readable on each other. b) **Once:** the words at the top fade in one time, whole, after logging one sport while another is left that day. c) **The dark sky** from step 90 c, after 17:00. (On the PC's NVIDIA card `land.frag` is done: 28 of 28 programs pass.)
92. A food nobody knows, typed with its slices (31 Dec, a find of the OnePlus on `6497359f`; no saved data changes shape; seen on a computer only, in the build after it). Food, +, "2 slices pumpkin bread": the button says Add “pumpkin bread” as your own food, with room at both ends, on two lines when the name is long, and the new food is called "pumpkin bread". The list and "Look online" look for the bread too, not for "slices". Same for "en skive", "2 glas", "1 spsk". "2 glass noodles" still looks for glass noodles. The same build, the Coach's first talk: "I stopped playing football because of my knee" no longer gets "Football counts as training too"; "I play football" still does.
93. Words and button about the same thing (31 Dec, found by the OnePlus on `6497359f`; no saved data changes shape; tests only so far). With the new Home on, open Home fresh each time. a) **A sport without a time:** in the afternoon "Judo is on for today" has Judo, Log. While dinner is due the words are about dinner and the button is Dinner; when dinner is in, "There's still time for judo" has Judo, Log again. b) **A sport with a time and one without:** from an hour and a quarter before, everything is about the one with the time; at practice no button; after it "How was wrestling?" with Wrestling, Log. c) **Late:** "How was …?" only stands over that sport's Log; over the alarm it says when to sleep. d) **After bedtime, with training the next day:** "Sleep now and be fresh for it." stands only right after the training's name; alone, or after "How was …?", it is "Sleep now and be fresh tomorrow." (found on `aa1835e0`).

### The live bar and Samsung's Now Bar (read up 23 Dec 2026, nothing tried on the S26 for this)
The workout asks Android for a Live Update, and it fits all of [Android's rules](https://developer.android.com/develop/ui/views/notifications/live-update):
ongoing, a standard style, a title, no layout of our own, no colour, not a silent-most channel. So the workout's own card is
standard while he is on the phone. The loud card and, since 24 Dec, the workout's own card on a locked phone have our layout, with Done in sight, and are never in a live bar
(`docs/workout.md`, "Locked"). For the Now Bar on a locked Samsung that means: not there, also if Samsung ever lets Aven in; then it is a choice between the two.
- **The OnePlus shows it since `7b03ad4`** (23 Dec, 20:01, with its own switch on): a black capsule at the top, which opens into a card with the buttons.
  Before that it never did, though this page said so. Our fault: Aven asked only from Android
  36.1 on, and that phone says 36.0. Android has the live bar from 36.0; only the *call* that asks for it came with 36.1. So Aven now writes the request
  into the notification itself (`android.requestPromotedOngoing`), which can't crash. The very first 16.0 code doesn't know that request and wants a
  coloured notification instead; then, and only then, Aven colours it (`Surfaces.promoted` asks the phone whether the card will do).
- **On a OnePlus there is also a switch for each app**, off to begin with: Settings → Notifications & Quick Settings → Live Alerts → the app → "Show
  Live Updates on Live Alerts" ([Android Authority](https://www.androidauthority.com/oxygenos-16-features-3607625/),
  [MakeUseOf](https://www.makeuseof.com/i-found-4-oxygenos-features-so-useful-im-confused-why-oneplus-doesnt-show-them/)). With it off nothing shows,
  and no app can tell: Android answers "allowed" either way and nothing in the phone's settings changes. So on a OnePlus Aven says it itself, in the first
  rest with nothing open over the screen, for ten seconds, and once more in a later workout unless he tapped it; "Turn on" opens the page (`liveBarSoon`; the switch is the second row).
- **What the OnePlus makes of our card:** closed it shows the title ("Back Squat") and no clock; opened it shows title, clock, the small label and the buttons,
  but not the text with the set. So there the small label says both ("Rest · Set 1 · 92.5 kg × 8"), and the closed one gets Android's short text
  (`android.shortCriticalText`): the time left while resting, "Go" when it is over, the next set otherwise ("92.5×8"). **Not seen on the phone yet:** whether it shows
  that short text instead of the title. The time goes in steps of ten seconds, and only while the screen is on: drawn by the workout's own service, which is there
  anyway, so nothing wakes the phone. Other phones draw the running clock there themselves and get no text during a rest.
- **On a Samsung that isn't enough.** One UI 8 and 9 show a Live Update in the Now Bar and the status bar only for apps on Samsung's own list,
  or for every app with **Developer options → Live notifications for all apps** on. Reported the same way by three other apps:
  [Home Assistant](https://github.com/home-assistant/android/issues/6559) (S25 Ultra, One UI 8),
  [AndroidAPS](https://github.com/nightscout/AndroidAPS/issues/5407) (S25 Ultra, One UI 9: Android says yes, Samsung shows nothing until the switch is on) and
  [a tester on an S26 Ultra](https://appliance-autonotify.rhizomatics.org.uk/usage/mobile_platforms/) (One UI 8, tried both ways). An article of August says the list is gone; the reports say it isn't.
- It explains 9 Dec: on his S26 the test card was accepted as a Live Update and was not in the Now Bar.
- **To try, with his yes:** the switch on, one rest. For friends later: ask Samsung to put Aven on the list.
- Android 17 has a style of its own for timers and workouts (`MetricStyle`). One tester left it out on Samsung; not used here.

## The ordinary Thursday on the OnePlus (written 22 Dec 2026, mostly done the same evening)
**Result, 22 Dec, `3d8f892`:** nothing lost, doubled or moved. Rows 3 (his voice), 5 (the locked phone) and 9 (restart) were not run; they
come with the lock-screen steps, in one sitting with Omar. Smoothness, sound and buzz were not judged. What looked wrong was in the words
and counts, fixed after it (`docs/PROGRESS.md`). Two steps below asked for things the app doesn't show and are corrected: old weigh-ins and
water are under You → Your log, not on the home or the Food page.

One day of his on a real phone, about 35 minutes. The same day passed by itself on GitHub's emulator (above; 22 Dec, `3d8f892`, 28 of 28); this is
for what an emulator can't tell: the real keyboard, a really locked phone in a pocket, OnePlus's own rules, and how it feels.
**Made-up data only, in the test app (`dev.aven2.test`), never in Aven 2 itself.** Only after the coordinator says the phone is
free. It leaves the phone's clock alone, so "today" is the real day.

**Get ready (on the PC, nothing on the phone yet)**
1. Check out the newest commit of PR #200 whose "phone-build" is green. If Expo's version check stops the build (newer patch versions came out, 23 Dec), add `--as-built`:
   the phone then gets exactly the packages GitHub tested. Newer packages come in their own change, with the whole day run again. Then `AVEN_WRITE_PROOF_DATA=1 npx vitest run tests/engine/proof-data.test.ts`: it
   writes the made-up old-Aven file (`made-up-old-aven.json` in the proofs folder's `data`).
2. `node tools/native-app/build-signed.mjs --profile test --abi arm64-v8a --and-newer`: two builds of the same app, the second
   one version up. Keep both; the second is for step 6.
3. If an older test app is on the phone, look that it holds nothing but made-up data, then remove it (Android keeps an old
   app's alert settings). Install the first build plainly, without `-g`. Copy the made-up file to the phone's Downloads.

**The day.** Write down for each step: right or wrong, what the screen said, and a picture of anything odd.

| # | Do | It must show |
|---|---|---|
| 1 | You (top right) → Bring in a backup → the file → read the list → Bring it in | "Brought in: …", then old workouts under Recent in Train. The last weigh-in is on its own day in You → Your log (the home doesn't show weight) |
| 2 | Flight mode on, Wi-Fi off. Coach button: type "60 g oats and 200 g skyr", then "500 ml water", then "no, 250 ml" | Each answered at once. The last says water went from 500 to 250. Food shows 360 kcal and 32 g protein (the skyr is the one the backup knows, 63 kcal per 100 g); You → Your log shows water 250 ml (not on the Food page) |
| 3 | Say the same breakfast with the keyboard's microphone, still in flight mode, then Undo | Whether the keyboard writes it without internet (not known yet), and Undo leaves the 360 as it was |
| 4 | Flight mode off. Train → Push → Start. Say yes to notifications. Log three sets | "3/9" on the workout, a rest counting down after each |
| 5 | Lock the phone right after a set. Turn the screen on without unlocking and tap Done there, then screen off, in a pocket, wait the rest out | **The running workout with its countdown shows on the lock screen** (stock Android 16 hid it until 22 Dec; fixed, but only seen on the emulator), and Done starts the next rest. A tone and a buzz at its end. Unlock: the same workout, one set more, none twice |
| 6 | Install the second build over the first, in the middle of the workout. Open the app | "Open the workout" is there, with every set logged so far. No set twice |
| 7 | Log the rest, hold to finish | The summary with 9 sets. Train says "Push done" |
| 8 | Food → Add food → "300 g boiled potatoes and 180 g salmon" → Log all 2. Tap the salmon, drag 180 to 150, Save | Both on the list, the day's number drops when the salmon is saved, and the note says "180 g → 150 g" |
| 9 | Restart the phone. Open the app | Home, Food, Train and You → Your log all say the same as before |
| 10 | You → each row, Train → Your week and Change your routines, Health → Sleep and recovery | Each page opens. Change one thing on Your week, then Undo it |
| 11 | You → Save a backup → Files | The file is kept: it is compared with the day on the PC |

**It has passed when** every row is right and the file from step 11 holds each food, glass and set once, with the old data unmoved.
**After it:** the test app may stay for the lock-screen tests; nothing of his was ever in it.
**Not in this test:** his real data (that is moving day's own test, `docs/INVENTORY.md` item 3), looks, and the S26.

## Stages
1. **Foundation (done 3 Dec, this branch).** The Expo app, the motion module with tests, `Press`, `Glass`, `Sheet`, `FrameMeter`, the placeholder screen, the double-click build.
2. **Data and offline saving (in progress, 3 Dec).** Done so far:
   - The engine talks to one small storage interface (`src/engine/store.ts`) with two backends: IndexedDB for the web (the old code, moved, same behaviour) and SQLite for the app (`src/engine/sqlite.ts`, same four stores, each value as JSON text, actions read back by time then id, like IndexedDB's index).
   - The engine, workout, backup-import and app-store test suites run a second time on SQLite (`tests/engine/sqlite-backend.test.ts`, Node's built-in SQLite) and all pass. A full disk is now also recognised from SQLite's own error ("database or disk is full"), so the phone shows the same "out of space" message; the two full-disk tests fail the way each backend really fails (`diskFull` in `tests/engine/helpers.ts`).
   - In the app: `src/native/data/expoSql.ts` (expo-sqlite, each engine transaction on its own exclusive connection, WAL with full sync so a crash never leaves a half-written file) and `src/native/data/polyfills.ts` (what Hermes may lack: secure random ids and SHA-256 via expo-crypto, `structuredClone` as a JSON copy, which is exact because the engine only keeps plain JSON data).
   - The placeholder sheet runs a data check on every launch, on the phone, in a throwaway database (`src/native/data/selfTest.ts`): time zones, a save, the save still there after reopening, undo, a backup with its checksum.
   - The real database (`src/native/data/db.ts`), any backup file brought in and a backup saved out through the share sheet (`src/native/data/backups.ts`, the first card in the Lab), checked by Codex. Omar's data is in since 3 Dec (see "Omar's data on the phone").
3. **The Coach in the app (built 3 Dec, waiting for Omar's key).** A move, not a rewrite: the phone runs the web page's own conversation code (`src/coach/chat.ts`, the same brain, rulebook, checks, actions with Undo, Apply, More, thumbs), so the exam's score carries over unchanged. The phone only draws it (`src/native/coach/`) and keeps its talk on the phone (`aven2-coach.db`), the key in the phone's secure storage. Opened from the Lab's "Talk to the Coach" for now. Beside it, "Coach preview · made-up answers" opens the same screen on a throwaway database with scripted answers (no key, nothing kept), to see and judge every state: an answer with its sources, a logged water with Undo, an offer to Apply, an error with Retry (`demoAsk` in `src/coach/selfCheck.ts`). The Lab's launch check also runs the Coach once on a throwaway database with a scripted answer, no key and no network (`src/coach/selfCheck.ts`): an answer, a logged water, its Undo. Details: `docs/coach/IN-APP.md` "On the phone".
4. **Screens.** Only after Omar's wallpapers and his yes on a rough version on his phone.

## Score before going ahead (3 Dec, Claude)
7 of 10. The libraries are the ones measured at 120 Hz on his phone, the physics are Apple's measured numbers with tests, and nothing here fixes a look he hasn't approved. Biggest weakness: none of it has been felt on his phone yet in the form of a real app. A real app has navigation, many glass layers, a keyboard and long lists, and the drag fix is likely, not proven. The placeholder screen is the first check of that; real screens will be the real one.

## State on 6 Dec evening, and the list the remake has to beat
Omar checked the assembled app on his phone on 6 Dec (19:12): "nothing is absolutely polished about the app. I need you to
make the app again. After you've decided on the home screen look, we have to make the app." So the second phone install
was **not** done; his phone still has the first assembled build. Everything is pushed to `claude/project-thread-uqsbg8`
(last: `de228d5`, the Living Coach merge, the Codex fixes, the Coach in the app's one language, the workout's glass mini
bar). **What carries over** into the remake: everything under the surface (engine, data and backups, food logic and
counting, workout logic, the Coach, navigation, gestures and springs, the build setup). **What gets redone**: every
screen's surface, in the one look being settled in the home-concepts thread (DESIGN.md).

Walked screen by screen on the emulator (`emulator-5554`, night wallpaper, a live workout running), looking at it as he
would. Every item is something you can see; the remake is done when none of them is true.

**Everywhere**
- **Materials are mixed.** Painted-frost cards (lighter at the bottom), see-through bars with no blur (the tab bar, the
  workout bar, Food's add bar), solid near-black page headers, a white solid Coach button, dark solid Train cards. No two
  surfaces on one screen are the same glass.
- **Bars stack and see-through text collides.** On Food three bars pile up at the bottom (add food, the workout, the tab
  bar); the meal cards behind them read through ("Breakfast", "Add to breakfast", "Lunch" over "Add food" and "Workout").
  On Train the last Recent row reads through the workout bar. The collapsed page title ("Today", "You") is a dark band
  the content shows through ("22 g Protein", "Your data" behind the title). Pages don't leave room to scroll their last
  card clear of the bars, and content runs under the system navigation (a white card edge peeks under Food).
- **The workout bar doesn't belong to the tab bar.** It runs edge to edge with square bottom corners, while the tab bar
  is an inset pill with a separate circle beside it; two widths, two shapes, a gap between.
- **Buttons have five styles**: white pills (Log food, Bring in a backup, Pick a folder), tinted pills (Turn off, Undo),
  an outlined pill (That's everything I ate), green circles (workout open, log set) and a plain text row (+ Add to
  lunch). Nothing says which is the main action.
- **Type has no system.** Thin huge numerals (home headline, Food's 126), bold page titles (Train, Today, You), spaced
  capitals on some kickers only (BACK TO YOUR WORKOUT, BACK SQUAT), grey section labels (Routines, Recent, For building).
- **Numbers are written two ways**: "2,474" on the home, "2 474" on Food. Food shows "≥ 126 kcal".
- **Each screen has a different picture**: barley field on the home, a dusk blur on Train, Food, You and the Coach,
  mountains in the workout, at the same hour.
- **Tab switches cross-fade** with the old page dimmed on top of the new one; the tab bar's pill slides on its own.
- **No buttons in the tab bar for actions**: Omar wants the bar to carry buttons too ("The navbar needs also buttons. Use
  logic.").

**Home**
- The brief contradicts itself: "Training done." while a workout is running (1:03:09 on the bar), and the week row says
  "Rest · Done today".
- One number three times: 2,474 kcal in the headline sentence, the Dinner card and the Food column.
- Mixed framings side by side: Food "2,474 kcal left", Protein "22 g of 170 g", the headline "148 g of protein left".
- The date line carries the wallpaper's name ("Sunday 6 December · Barley field").
- Half the first screen is empty sky; the brief is not "at the top left" where he asked for it.
- The weight row shows an empty dotted line (no trend); the Health row is a placeholder ("Connect your watch").
- Week dots in three colours (green, blue, green) with no meaning shown.

**Train**
- The live workout shows twice: a "Back to your workout" card at the top and the workout bar at the bottom, both
  "Workout 1:03".
- The default name "Workout" everywhere; Recent mixes "Push" and "Workout" sessions with volumes (750 kg) that mean
  nothing at a glance.
- The "Back to your workout" card is solid near-black, the routine card frosted purple: two materials one under the other.

**Food**
- The bottom stack described above; the add bar floats over the meal cards instead of belonging somewhere.
- The day strip is a different design from the home's week row (numbers and a pill vs. letters and dots).
- Carbs and Fat show a bare dash; "Up to 2 474 left" and "Goal 2 600" sit under a "Logged so far" number.
- The credits line ("Food data DTU Food · Open Food Facts") runs under the tab bar.

**You**
- Only backup and a "For building · Lab" row: no profile, goals, units or settings. Developer words ("46 records on this
  phone", "Saved copies… 6 records").
- A paragraph of backup explanation in the middle of the card; four buttons in two styles.

**Coach**
- The data line under the title ("4 workouts · 5 foods logged") reads like a debug line.
- The header band has visible grain; while the sheet rises, the page behind shows through its top.
- A log receipt carries thumbs up and down; the send button is a grey blurred circle.

**Workout (open)**
- The strongest screen, but: the name is "Workout", the weight shows a thin "—" instead of last time's weight, the
  "Log set" pill puts the dots, the words and the tick in one row so it's unclear what to press, and the mountains
  don't match the home's picture.

Not judged here: smoothness and blur (the emulator runs at 60 Hz and draws blur differently; those are judged on his
phone).
