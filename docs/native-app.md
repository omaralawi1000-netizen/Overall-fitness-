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
