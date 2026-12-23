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
- Backups: the Lab's "Save a backup" (share it to Drive). The files he brought in from stay in his phone's Downloads, with copies on the PC in `D:\aven2-build\omar-backups\` (outside git, never committed).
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

## Home layout guesses (3 Dec, on his phone)
**Verdict (3 Dec): all three rejected.** He wants it beautiful at first sight with little on the first screen, the information further down by scrolling, and a short text brief of the day (his words in `docs/taste-log.md`). Replaced the same day, twice. First a version where the next-thing card was the top of a pull-up glass sheet; Omar: "My vision is not this like not a pop-up thing." Now (his vision, taste log 3 Dec): one scrolling page. First view: a stand-in mountain wallpaper (morning, day or evening, drawn by `tools/native-app/stand-in-sky.py`, nothing to license, sky kept empty where the text sits), a short brief that follows the moment (`src/native/home/brief.ts`; rules for now, the Coach writes it later; tap it to flip through example moments) and the next thing to do as a glass card at the bottom. Scrolling brings the widgets up (food, workout, body) while the wallpaper sinks back (scales down, drifts slower than the page) and blurs. The blur is a fade to a pre-blurred copy of the picture, so the effect is only opacity and transform and costs nothing per frame. Two coordinator extras, each with a switch at the bottom of the page: the brief shrinks into a line on a glass bar at the top, and the scroll settles on either the calm view or the widgets. Found on the phone: inside the blur target an absolute-fill image draws at the picture's own size (about four times too big), so the wallpaper is sized from the screen. Still a guess until he reacts.

**Second pass (3 Dec, after "It doesn't look great at all", taste log 3 Dec).** Same structure, new finish (`home/look.ts` holds the wallpapers, the type and both glass tones; `home/Pane.tsx` the glass pane; `home/Wallpaper.tsx` the picture and its push-back):
- **The push-back you can see.** As the widgets arrive the wallpaper shrinks to 90 % into a card whose corners round off to 44 dp, drifts up 18 dp, darkens and fades to its blurred copy, over a darker, larger, blurred copy of itself. Values in `PUSH`.
- **Real glass on every widget**: live blur of the wallpaper (ui/Glass), a light tint, a sheen from the top, a bright 1 px top edge and a wide soft drop shadow (RN's `boxShadow` and `backgroundImage`, drawn by Android). Light glass with dark ink on the morning and day pictures, dark glass with white ink on the evening one (`tone` per wallpaper).
- **The brief is part of the picture**: it lives in the blur target, so glass sliding over it blurs it for real. A headline (Geist Light 38) and one or two sentences under it (`title` and `body` in `brief.ts`), on a soft wash so it reads over any photo.
- **Motion tied to the finger**: each widget rises into place within 140 dp of scrolling into view (from 24 dp lower, 98.5 % size and faint), and the brief recedes and dissolves. Nothing repeats the brief at the top (cut 3 Dec: "the brief is already there"); only a short fade under the status bar. On open (650 ms) the picture settles from close up and the card and brief rise in quickly one after another; text swaps use the quick spring (0.22 s). Made snappier on 3 Dec after "animations are not snappy". On open the three widgets come in one after another (his Control Center clip), and the bars draw in as their widget rises (his "stats draw in" clip). The page always scrolls far enough for the widgets to settle just under the status bar, with even 14 dp gaps. With Places, the picture behind the widgets is only half blurred (fully blurred it went flat navy-grey on his phone and the glass read as grey boxes), the frost behind the glass is lighter (blur 16, was 25) and the dark glass tint is 0.28 (was 0.36). The fade under the clock blends into the colour at the top of the picture (light by day, dark by night) and the status bar follows the picture's tone; a navy fade sat as a dark band over the daytime sky on his phone (6 Dec). The scroll is the phone's own and keeps its fling speed; only when it comes to rest between the calm view and the widgets does it glide on (Apple no-bounce spring, 0.5 s) the way it was heading, and a touch stops the glide. Until 6 Dec it was forced onto two stops with fast deceleration, which he called "very stiff, and it snaps into place".
- **Type**: Geist (light, regular, medium, semibold), embedded through expo-font, with tabular numbers.
- **Stand-in wallpaper redrawn** at the phone's own size with depth (haze, mist in the valleys, lit crests, a soft sun). To use his own picture: swap the files in `WALLPAPERS`.
- Built in its own folder (`D:\aven2-build\home`) so it never touches the main app thread's build.

**Redesign (6 Dec, after "Just do it the way you think would be beautiful").** Same page and motion, new look on top of his wallpaper, built from his own picks (taste log 6 Dec). The look lives in `home/look.ts` for every screen to share; the widget pieces in `home/widgets.tsx`.
- **Glass:** white frost by day (tint 44 %, so the field behind turns to light instead of a beige slab), ink-blue by night; a sheen from the top, a rim lit along the top edge with a faint hairline all round, and a deep soft shadow (26 dp down, 50 blur). One radius (28), one padding (18), one gap (12) for every widget (`SIZE`).
- **Layout:** the next thing to do (a dot in its part's colour, the title, the detail and the one dark button on the page), then Food (kcal left as one big number, Protein and Eaten as two slim levels), then Training (today's workout or rest, and the week as seven marks: done, planned, sport, rest) beside Water, then Body (weight and its trend line). Each widget's action is a small round glass button at its top right. Room is kept at the bottom for the app's tab bar (`TAB_ROOM`, 86 dp above the phone's edge); the next card sits right above it.
- **Type:** Geist ExtraLight (200, added to the app) for the big numbers only, Light for the brief's headline and the workout's name, Medium for labels; each widget's name is in its part's colour.
- **Colour:** one colour per part of the day (food amber, protein coral, water blue, training green, body violet; `DATA`), only on its label and in its own data. His motion language: "colour lives in controls and follows their value, it doesn't flood the room".
- **Data draws in as its widget arrives**, tied to the scroll: digits roll into place, the big ones first, and only the changed digits roll when a number changes (`Roll`); levels fill; the week's marks pop in one by one; the weight line draws itself and ends on a dot for today (Skia); the water rises to the day's share.
- **The water widget is a glass of water** (Skia): a liquid with a lit surface that rises to the day's share (a thin film at none, never quite to the brim), moves slowly and sloshes when the page is scrolled, then calms. It animates only while the widgets are up. Text over the water turns white.
- With no weigh-ins yet the Body widget says "Weigh in" over a faint dotted line where the trend will draw.
- **On his phone, 15:32 to 15:36:** first "miles off", then, with Places switched on, "it's not miles off" (taste log 6 Dec). A base that needs real work, not a finished look. From here he picks between real versions on his phone.
- **Places is on from the start** (his "Where's the places?"); the switch behind a held finger on the brief still turns it off.
- **Swipe sideways on the calm view to move between his 13 places** (his "it's only one place"). The brief's small line says which place it is. A still of the place being left covers the change and fades once the new place is drawn, so it is a soft cross-fade, never a cut; the page itself is never faded. The place is kept for the next start. Finishing a workout will still fly to the next place.
- **The glass follows what is behind it** (his field place turned the white glass a muddy beige on his phone, 6 Dec). Checked on the PC over all 13 places by day, dusk, dawn and night, with his own page rendered headless and the app's glass simulated on it: over light ground the glass is white over a picture with its colour brought back (`frost` in `look.ts`, a filter on the frost layer only), which reads as lit (first 56 % white with saturate 1.7; on the emulator at 16:38 the field still turned it beige, so it is now the tab bar's cool white at 76 % with saturate 1.5 and brighten 14 %: the next card went from 184, 172, 166 to 199, 198, 201 over the same field, screenshots in `docs/research/home-screens-2026-12-06/`); over dark ground it is smoked (a neutral dark at 40 %, saturate 1.35), which keeps the place's colour, where white went grey or mauve and the old ink-blue went lavender. The page measures how bright the ground behind the widgets is on a tiny copy of each still (lower 85 %) and the glass switches only past 0.34 / 0.40, so it never flickers. The brief keeps the page's own ink, since it sits on the sky.
- **Contrast check, 6 Dec** (the skills review asked for text over bright places). Measured on the PC over the same 13 places × 4 times, every pixel a pane can sit on, WCAG ratios, 10 % worst / median. Before: grey text on white glass 3.9 / 4.5, the coloured labels 2.2–3.3 / 3.1–4.7, white text on smoked glass over half-lit dawn and dusk places 4.4 (grey 3.1). After: grey text darker (72 % on white glass, 80 % on smoked), the labels' deep colours darker, faint text 50 %, and smoked glass only over truly dark ground (below 0.34; white glass over the half-lit places kept dark text at 7.7 or better and also looked cleaner there than the smoke): white glass ink 8.7 / 12.3, grey 4.9 / 5.9, labels 3.6–4.0 / 5.1–5.8; smoked glass ink 8.4 / 12.2, grey 6.1 / 8.5, labels 4.1–5.4 / 6.0–7.8. The brief: its second line went from 72 % to 84 % of the ink and the wash behind it a little stronger (top 44 %, was 34 %); median of its body text 4.5 → about 6. Still weak: one place (the fourth, `p03`) has bright and dark detail right under the brief, where its body text measures 2.6–3.3 at the worst spots. Faint text (the "/ goal" after a level, the week letters) stays secondary, about 3 to 1.
- **No button says "isn't built yet"** (review, 6 Dec). The water + and the next card's "Add water" log a glass (250 ml, the same record the Coach writes) with Undo in the note; the Health numbers are plain until the Health section exists. The round + buttons are 38 to the eye and 48 to the finger (the app's smallest touch; they were 34).
- **A place for his watch's data** (his "this is going to sync all my data from my watch"): last night's sleep, today's steps and the resting heart rate, read from the data's `healthDay` and `sleep` records (`homeNumbers().health`), in rose, the colour of a heartbeat (`DATA.health`). The full home has a Health widget after Body; the clean card a Health row. Example numbers until the watch syncs; with real data and no watch it says to connect one. Its numbers are plain, not buttons, until the app has a Health section, which he wants (the shell's to add).
- **Clean or full, to flip on his phone** (his "some information, but also I want to keep it clean"): the four widgets, or one card for the day (`home/Today.tsx`: kcal left, protein and water side by side over slim bars, then a row for today's training with the week and a row for his weight with its line). Hold a finger on the brief, then "Clean home". He picks; the other goes. The clean card is the default since the design review of 6 Dec (it scored 7 against the widgets' 5, and is closest to his marks on other apps' homes: a full picture, one small frosted piece, little text). The brief keeps every number with its unit on one line ("300 kcal" never leaves "kcal" alone).
- The widgets start rising only where they come out from behind the tab bar, so nothing shows under the bar in the calm view (the Food number did on his phone). Example moments carry a day with something in it (a share of his own goals), so the widgets draw something; his weigh-ins are kept when there are any.

**His Places wallpaper in the home (3 Dec, test).** Omar's live "Places" wallpaper (v10: 13 photo places with sky, weather, sun and moon drawn in WebGL2; made in another session, its hand-off is `HANDOFF-TO-APP.md` in his `Projects/Aven/Development/home-wallpaper/` folder) now runs behind the home, as its own page inside a WebView (`home/Places.tsx`). This is a measured test, not the final way: if it isn't smooth on his S26 or the glass can't blur it, its drawing gets rebuilt natively.
- **Not in the repo.** The page and its 115 pictures (about 45 MB) are copied into the app at build time by `plugins/withPlaces.js`, from that folder (or `AVEN_PLACES_DIR`), the same file list as the live artifact. If the folder is missing, the app builds without it and the home keeps the stand-in. A new version from the wallpaper session (for example a redrawn place) comes in by rebuilding the app, nothing else; only if that session renames the page or its file list (`publish_files_v2.json`) does `withPlaces.js` need the new name.
- **The page's own text, bar and buttons are hidden**; the app draws its own. Two things come back: "ready" once the picture is lit, and its ink (dark or light text, picked by the page from the real contrast under the text), which then sets the glass and brief tone.
- **Push-back is the same** (the card shrinks, rounds, darkens). Its blur is one live full-screen blur over the page that fades in as you scroll, since a live picture has no pre-blurred copy.
- A switch at the bottom turns it off (back to the stand-in), and a button flies to the next place, as finishing a workout will.
- **First try crashed on his phone (3 Dec, 13:19).** The page sat inside the blur target, and on the S26 (Vulkan) a WebView drawn into a blur or a faded layer kills the app's render thread; the emulator draws with OpenGL and hid it. Now the page is drawn above the blur target and below the glass, and nothing above it is faded, clipped round or blurred: it only moves on and off the screen (`LiveWallpaper` in `home/Wallpaper.tsx`). The page posts a 540 px still of itself every 2 s; the glass blurs that still, and as you scroll the page fades into its blurred still and hands over (at 30 % of the push-back) to the sinking card, which is the same still. Seen on his phone: no crash.
- **The page has no viewport tag** (the artifact host adds one), so in a WebView it laid out 980 px wide and showed its desktop phone frame; `Places.tsx` adds the tag and keeps the stage full-screen.
- **Not wired yet:** the real "workout finished" event, his location (the page falls back to its default spot) and the weather call's permission. Unknowns to measure on the phone: frame rate inside a WebView, whether the widgets' glass blurs it, battery and heat.

Omar asked how to make the layout and organisation "fucking beautiful and like amazing" and handed the call over ("I don't know, what do you think?"), then said yes to trying arrangements: "Okay, it's better to start than never. Let's let's try it." So the app opens on three guesses he switches between with pills at the top (A, B, C, and Lab for the sheet, data check and backups). They decide arrangement only: what sits where, what is big, where the thumb lands. Grey boxes, no colour, type, icons or wallpaper; every screen says "not a design". Numbers are his own once a backup is brought in, otherwise example numbers shaped like his old app's day (and the screen says which). Code: `src/native/home/`.

What they are grounded in: the today-screen research (`aven2/design-bar-2026-11-01/research/B-today-screens.md` in the shared folder: a fixed hero of one to three numbers, one written "today" line under it, a Coach reachable from everywhere, and the gap nobody fills, one "do this now" item), the keepers (a quiet Coach: a dot and an Ask bar; calm hero screens with one big number), his liked screens (Oura's one thin number with a written line, Opal and WHOOP's single object) and old Aven's Today (kcal left, macros, quick adds, today's workout with a play button).

- **A, one big number (7/10).** Calm: kcal left as the hero, the Coach line under it, protein and water small, today's workout and the Ask bar down by the thumb. Closest to what he liked (Oura). Weakness: food is the hero on a training day, and the workout sits low.
- **B, the next thing first (7/10).** What to do now is the hero (today's workout, with the Coach's note inside it and a big Start), and the numbers shrink to one strip. The idea no big app does yet. Weakness: on a rest day the hero has little to say, so it needs a good empty state.
- **C, thumb deck (6/10).** A glance at the top, then the four things he does most (food, water, workout, weigh-in) as big tiles in the thumb's half. Fastest one-handed. Weakness: tiles read as a control panel, the opposite of the calm screens he liked.

My pick before he feels them: B's idea with A's calm, so the hero changes through the day (the workout before training, kcal left after). His phone decides.

**Smoothness on his phone (3 Dec evening, adb gfxinfo, the same six scroll swipes each run):**
- Places off: median frame 17-18 ms, about 12-21% late frames (120 Hz needs 8.3 ms).
- Places on, page at its own scale (3): 31-34 ms median, about half the frames late. The WebView's drawing happens inside the app's own frames, so the page's full-screen WebGL at 60 fps is paid by the home's scroll.
- Fixes: the page is paused while the widgets cover it (its animation frames wait in a queue; with the widgets up it draws nothing), and it draws at 2.5 pixels per point at most (19 ms median, the same as Places off). Watch for "soft".
- The glass's live blur was the rest: 18 ms median and 20% late frames with it, 12 ms and 3% with the blur switched off (20:43). So the home's panes now show painted frost (`src/native/home/frost.tsx`): a blurred copy of the wallpaper, placed where the real one is behind each pane and moving with it. A switch (hold the brief) brings the live blur back to compare.

**Today's number inside the place (6 Dec evening, technical prep for the new home; look not decided).** The leading home
concept stands the day's number inside the Places picture, behind the skyline. Findings:
- **A cut-out on top can't do it.** The page moves its picture every frame: a 2.5 % breathing zoom about the horizon
  (about three minutes a cycle), a drift of up to 1.8 % across, and a march through the depth map that moves near things
  more than far ones; then flights between places. A still land cut-out laid over the WebView slides off the skyline by
  tens of pixels, and sending the page's motion to the app every frame would cost the bridge.
- **So the page draws it.** `src/native/plugins/placesHome.js` (named `placesNumber.js` until 9 Dec) is a text patch that `withPlaces.js` applies when it
  copies the page into the app (his wallpaper folder is never changed; if the page changes so the patch no longer fits,
  the build copies it as it is and says so). The finishing pass draws the text at each pixel's own line of sight into
  the picture (the same `iA` the land is drawn from), so it can't slip, whatever the drift, zoom, scroll or flight.
  It shows only where the place's own sky mask says sky; places with no sky (the beech forest) use the depth map, the
  text standing at a depth (`z`). It goes in before the weather, motes, mist, night floor and film grade, so those fall
  on it. All 16 texture units are taken, so it borrows unit 11 (the night plate, which only the scene pass reads) for
  that one draw and gives it back.
- **The app's handle (9 Dec, for the home of DESIGN.md 9):** `await window.__num({ parts: [{ t: '64' }, { u: 'kg' }], label, px, left })`
  or `window.__num(null)`. The number is left-aligned at `left` with its 15.5 px label and chevron above it, 168 px
  (durations 150) in Geist ExtraLight, units at 17 % in Regular, top-aligned, its foot `sink` (18 %) behind a per-place
  skyline table measured from the masks. It rises from behind the land on the calm spring and sinks when it leaves (a new
  number waits for the old one to sink); changed digits roll. Its ink is read off the picture behind it once a second
  (dark on a bright sky, white otherwise, with a margin so a cloud doesn't flip it) with a soft glow of the opposite
  colour, and posted to the app (`numInk`), with where it stands on screen (`numRect`) so the app can lay a button over it.
  `window.__frost(y)` blurs the place more and more from `y` (0 top, 1 bottom) down, from the scene's own mip levels, on
  the same spring; `window.__scene({ place, hour })` picks the place and the hour; `window.__step(by)` moves one place.
- **All 13 places checked** (headless, his page): day drifted fully left, dusk fully right, night; clean edges behind
  hills, peaks, cliffs, glaciers and the city's towers (`docs/research/places-stills-2026-12-06/number-in-place-test-*`).
  On the phone build it works in the app on the emulator too (`number-in-app-emulator.jpg`).
- **Cost:** on the PC GPU at the phone's size (1080 × 2340), 2.0 ms a frame with and without, within noise, in four
  places. The emulator can't judge smoothness (12 to 16 fps for the page with or without, its GPU is emulated); it
  needs one gfxinfo run on his phone, like the 3 Dec measurements above. Expected cost there: one texture read over a
  small rectangle, nothing else.
- **Known limits:** the number covers anything drawn in the sky (clouds, stars, the barley field's wind turbines), and
  the lakes don't mirror it (that would need it in the scene pass). The colour, size, weight and font are the design's
  call; a plain white goes faint against a bright sunset sky.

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
- `ui/Stack.tsx`: pushed pages slide in from the right on the push spring (about 0.42 s, no bounce); a swipe right from anywhere on the page takes it back, the page under it sliding out from a third to the left under a lifting shade.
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
  you did. In Health: Sleep and recovery. A planned sport on the home opens its log.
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
core down. `Surfaces.promote` asks for it only from 36.1 (same fix as PR #192).
It also found that the workout wasn't on Android 16's lock screen at all: stock Android 16 hides every low-importance
notification there unless the phone's owner turns "show silent notifications" on (Android's own code,
`KeyguardNotificationVisibilityProvider`). The workout's channel is now normal importance with no sound and no buzz, under a
new id. Seen on stock Android only; OxygenOS and One UI have their own lock screens.

**One ordinary Thursday** (`data-proof.mjs <emulator> thursday <test-build.apk> <the same, one version up>`): one day of
his, tapped and typed on the real screens, with made-up data and the phone's clock set to Thursday 3 December. Old Aven's
file in through the phone's own file picker; breakfast and a corrected water typed to the Coach with Aven's internet taken away
(Android's own firewall, not flight mode, so real flight mode is only tried on the phone); the
planned workout, with one rest spent on a locked phone; a newer version installed in the middle of it; dinner typed and
the salmon corrected; the phone restarted. Then the whole of the app's data is read and compared: the old data unmoved,
each food, set and glass there once with the right number, and the pages showing the same sums. At the end every plain
page is opened once. A step that fails keeps a picture and the words that were on the screen, and the day goes on.

**Use it on another branch:** merge `claude/project-thread-5ct3a3` into it (or cherry-pick), then push. The result shows
on the commit as "phone-build". Pictures, the checks and the emulator's log are on the run's page for 7 days as
`phone-build-results`; the app is not kept.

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
- the same file a second time changes nothing, and a conversation already on the phone is kept, never overwritten;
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
- **The watch app over the Data Layer.** `Wrist.kt` in the core takes one watch message (the contracts' request, source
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
| The Android side on a pretend Android (`CorePhoneTest`, Robolectric, 34 cases): `gradlew :aven-core:testDebugUnitTest` | **Tested** on the computer: two taps, kills, restart in a rest, the clock set, late alarms, forgotten workouts, notifications off |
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
2. Lock. **Done**, twice as fast as you can: one set, its rest starts. **+30**: half a minute more. **Skip**: the rest is gone, silence.
3. Swipe Aven away, lock, wait a minute. **Done** again. Open Aven: the set is there.
4. Done on the lock screen, let the rest run out: tone and buzz at zero, within 1 s. **Done** on that alert logs the next set.
5. Go on until the exercise never done before is next: "Open Aven" instead of Done.
6. Two taps at once: Aven open beside the notification shade, tick the set and press Done in the shade together. One set.

What Aven changes, seen on the lock screen each time:
7. Tick two sets out of order; untick one; −15; swap the exercise; add one; delete a set; move one up. Then Undo.
8. Pause, lock for 90 s: silence. **Resume** on the lock screen: it rings when the rest that was left is over.
9. At "Rest over" there is one card with the next set and Done, not a folded pair (changed 23 Dec); swipe it away and the workout's own card has Done again. Unlock into Aven during "Rest over": it goes. Turn the screen on without unlocking instead: it stays.

The hard ones:
10. Done, then at once `adb shell am kill <app id>` and `adb shell am crash <app id>`: the set is there, the rest rings.
11. Active apps, Stop, in a rest: note what happens (Samsung and OnePlus differ), then open Aven: nothing lost, no late ring if over 20 s.
12. A 5 min rest, restart the phone, unlock: workout and countdown are back, it rings on time. Done works before Aven is opened.
13. In a rest, set the clock an hour ahead, then back to automatic: the rest is as long as it was.
14. Install a newer test build over it in the middle of a workout: the workout is still open, on the lock screen too.
15. Leave a workout alone for over two hours: gone from the lock screen, still open in Aven. Tick a set: it is back.
16. Finish on the screen, and discard another: nothing left in the shade, no alarm icon (`adb shell dumpsys alarm | grep dev.aven2`).

Sound and place:
17. In Aven, screen on, through zero: the tone once, no banner. Another app open: a banner with the tone.
18. Notifications off, one rest: a buzz only. Ringer on vibrate, then silent, then Do Not Disturb: as the table says.
19. Music over headphones, then the speaker: it dips, the tone is heard, it comes back.
20. Still on the table, unplugged, screen off, three rests of 3 min in a row: each within 1 s.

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
| 2 | Flight mode on, Wi-Fi off. Coach button: type "60 g oats and 200 g skyr", then "500 ml water", then "no, 250 ml" | Each answered at once. The last says water went from 500 to 250. Food shows 374 kcal and 32 g protein; You → Your log shows water 250 ml (not on the Food page) |
| 3 | Say the same breakfast with the keyboard's microphone, still in flight mode, then Undo | Whether the keyboard writes it without internet (not known yet), and Undo leaves the 374 as it was |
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

## The home of DESIGN.md 9, built as a feel test (9 Dec, emulator only)
Built on the PC emulator from section 9, on the test Thursday (`src/home/thursday.ts`), not on his phone and with no look
approved. `src/home/story.ts` decides what shows; one presenter (`src/home/present.ts`) owns the "shown once" hold and
binds each button to one occurrence (`set:<workout>:<set id>`, `rest:<workout>:<after set id>`, the day's meal) with
its own Undo.
- **Files:** `src/native/home/Home.tsx` (the page: date, line, You, the number's tap area, the pill, the frost and the
  glass), `feel.ts` (the demo world and its 10 moments), `Places.tsx` (the WebView and its calls), the number and frost
  drawn inside his Places page by `src/native/plugins/placesHome.js`, `src/home/lines.ts` (a line that won't fit drops
  its last sentence, never cuts one), the Health tab's first page (`screens/health/`, "Not synced yet" until real data).
- **Driving it:** it opens on the moment nearest the clock; long-press the date for the next moment, long-press You for
  Danish. Start, Done and Skip run the real presenter; the last Done flies to the next place of the journey.
- **Checked on the emulator:** all 10 moments against the frames (line, number, pill, glass tone, frost, bar and Coach);
  Log → "Logged · Undo" → the pill slides behind the bar; Start → Done ×4 with the rest timer and Skip → the flight →
  "You made it to Beech forest." with 66 kg rising. Danish at font scale 1.3 fits everywhere; at 2.0 the caps hold.
- **Text measured** in Playwright with Geist at 360, 384 and 412 dp, at 1.0 and 1.3, every line and pill text of the
  story in both languages (102 texts): at 1.0 all fit; at 1.3 four lines broke into three rows and one Danish pill
  detail ran out, fixed by the line fallback and the pill's own shrink (to 0.8).
- **Frame time:** on the PC GPU (412×892 at 2.5×, d3d11) the number and frost add nothing measurable (1.65–2.65 ms a
  frame with or without them). The emulator draws the WebGL page at 12–16 fps with or without the home, so its frame
  times (median 46 ms) say nothing; the real number needs his S26.
- **One design-judge round: 6/10.** Fixed from it: the number in the beech forest was torn where the trunks' depth
  steps (it now reads the picture without the depth there); the ink is now chosen by measured contrast against the worst
  part of the picture behind the number and label, leaving out the number's own strokes (it used to read the mean light,
  including itself), with a stronger glow when even the better ink is weak, and a near halo for the small label.
  Not taken: the judge's Danish rewording ("romaskinen" is a rowing machine, rows are "roning"); "5 h 50" keeps its
  form (the story core's, as in the frames).
- **Second pass (9 Dec, night), the gaps that needed no design decision:**
  - The flight after a workout is now the 1.5 s melt of 9.4: the next place opens out of this one under the same sky
    and light, with no climb, push or orbit (`window.__melt(1500)`, added by the patch; the page's own 4.5 s flight is
    unchanged). The result rises once the melt has played out.
  - 15:20 was lit as day because the Places page puts its sun over Utrecht unless told otherwise (sunset about 50 min
    later than Copenhagen); not story.ts. The demo Thursday now passes Copenhagen (`WHERE` in `feel.ts`), so 14:40 is
    low warm sun and 15:20 dusk, as in the frames. On his data this becomes his phone's place.
  - The bar's labels follow the home's language (Hjem, Træning, Mad, Sundhed, Coach); the language the home and bar
    show lives in `lang.ts` (`useShownLang`), still English until the app has its switch.
  - Tapping the line opens the Coach with the whole line as its first message, in the Coach's voice, and it enters the
    conversation the brain sees, so "why?" is answered against it (`lead` in `src/coach/chat.ts`, tested).
  - Not built, on purpose: the meal sheet (a new sheet with three new commands, skipped / something else / not sure
    how much, that touch the food data: a feature, not a gap) and his real data (an adapter from the engine to the
    story's facts; it touches his data, so it gets its own careful step with Codex).
- **Still wrong, honestly:** the number's legibility over mid-tone places (16:25 over the dusk city: navy 2.3, white
  1.8 against the brightest/darkest 15 %; in the forest "rows" sits on a dark trunk) waits for the design rule being
  written into DESIGN.md 9. Also: the number has no press feedback; the bar's glass switches tone without a crossfade;
  no tab tick after a logged meal leaves; the number breathes with the place by about 2 dp, so it doesn't sit exactly
  on the line's 24 dp edge; a Coach opened from the line with no key or data shows the line, and the key card only
  once he sends. Day glass over the wheat and the night bar's visibility need his phone.
- **Third pass (9 Dec, early morning): DESIGN.md 9.6 built, and the all-places sweep it asks for.**
  - Built as written: solid navy `#0d1a2c` or white, chosen and veiled per 9.6.3 and 9.6.4, measured per digit and per
    label word within 3 dp of the visible strokes, with the ink hidden (a second, offscreen draw of the same frame;
    `numPasses` in the patch). The ink and veil are drawn after the page's weather and grade (drawn before it, white
    came out grey in the forest mist). Hard cut on a switch; less veil eases away over 0.6 s. Read once a second when
    still, four times a second while drifting; a read costs about 8-10 ms of the page's thread on the emulator, done
    from a pixel buffer so the frame doesn't wait. The old glow and halo are gone.
  - Fixes the first checks needed: the number fits the screen's width at font scale 1.3 ("kg" ran off); a decimal
    point hidden by the land lifts the whole number until it shows (whole CSS px, at most 0.6 of the digits' share
    behind the land; "62.5" must not read "625"); a short run is judged by its tile's median, so a single star behind a
    stroke no longer counts as a lost stretch (it had made the night city navy with a big pale glow).
  - The sun is Aarhus's (`WHERE` in `feel.ts`, 9.6.9), so 15:20 is low sun and 16:25 dusk.
  - **The sweep** (PC, Playwright on the real page through the same patch): 13 places, every 10 min of 15 Dec and 15
    Jun, the drift's two ends and middle, six values (102.5 kg, 102,5 kg, 10 h 45, 7 t 38, 169 g, 64 kg with their
    longest labels) at font scale 1.0 and 1.3: 134,784 checks. After the run fix below: below the pass none, below the
    aim 4 (beech forest), with any veil 18 %. The emulator (the real app, every hour, 22,464 checks) picks the same ink
    as the PC in 95.7 % of matched checks, veils within 0.2 in 95 %, none below the aim. It does **not** reach 9.6.7's
    zero defects. Three kinds, none fixable by placement alone:
    1. *A small bright thing behind one glyph flipped the whole number to a heavily veiled navy.* The moon (December
       evenings, about 16:30-21:00 in every place), a train's headlight (rail bridge, June midnight), and on the
       emulator, which draws its stars bigger, even stars: white missed on one glyph and navy won with digits
       0.16-0.24 and label 0.32-0.40, a big pale glow over a night sky that white reads at 7:1. Half of it came from
       counting short runs in the ink choice, which 9.6.3 doesn't do (point 7 has the check flag them); now they are
       only flagged (3,971 checks, 2.9 %), and the night barley field and city stay white with no veil on the emulator.
       What is left is the moon or a light fully behind one small glyph (a label word, the decimal point), where white
       fails even the pass: heavy-veil checks in December went from 4,130 to 2,148. A per-glyph veil (only the glyph in
       front of the moon gets one) would answer it; that is a rule change.
    2. *Twilight: the label passes through mid-grey sky.* Where the sky behind the label is near luminance 0.2, neither
       solid ink reaches 4.5:1 (navy and white both give about 4.2), so the label needs a veil above 0.15 that shows as
       a pale strip (barley field 07:50: label 0.26 navy; white would need a 0.40 dark glow on the digits and still
       only pass). It is a property of the sky, not the place: a December twilight lasts over an hour each side, and
       a June night in Aarhus never gets darker than nautical twilight, so the rail bridge and others show it all
       night. Moving the number can only move when it happens. Splitting the ink (digits one, label the other) would
       have cleared about a quarter of these frames with no veil; it breaks 9.6.3's one ink.
    3. *Faroe cliffs: the cliff hides "kg".* The cliff rises above the number on the right and covers the last digit
       and the unit of a five-character value at 168 dp in every frame (3,456 checks, the place's only defect). The
       photo is barely wider than the screen, so the picture cannot be panned; the number would have to fit the room
       left of the cliff (about 0.8 of the width, so about 135 dp, under 9.6's 150).
    Label veil above 0.15 over smooth sky (kinds 1 and 2): 7,620 checks, 5.7 %. Also counted, not a rule defect: a
    digits veil above 0.15 in 6.4 % of checks, two thirds of them in the beech forest
    (the trunks), where it reads as a soft darkening around the strokes.
  - These three need a decision on the rule (the coordinator asked that legibility answers not be invented here); the
    frames and counts are what to decide from. Sweep tools are scratch, not in the repo; the patch's test API
    (`__numCheck`, which also returns each ink's own fit) is what they call.
