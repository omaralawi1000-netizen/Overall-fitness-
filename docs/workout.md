# The workout (React Native app)

The Train tab and the live workout in the phone app. Built 6 Dec 2026 by the workout thread ("Build the workout
screen") after Omar's words that day: "build the whole app if it's ready. I don't want to keep correcting you" and
"when I swipe up, it's very stiff, and it snaps into place. I don't like that."

**The look is not approved.** Colours, type and sizes come from the app's shared look (`src/native/ui/theme.ts`, owned by
the home thread) through `src/native/screens/train/look.ts`, so a new look changes that file only. "Done" (the tick, the
current set, the rest) is the app's colour for training, `DATA.train` (the same green the home uses for it), with a
near-black green for words on it so they stay sharp; big numbers use the shared thin type. The gold for a new best and
the red for taking something away are still the workout's own placeholders.

## Where things are
- Logic, no screen: `src/engine/training.ts` (tests `tests/engine/training.test.ts`), on top of the session, slot and set
  records in `src/engine/workout.ts`. Last time, new bests, the suggestion for today (ported from old Aven; it looks past a light week or a bad day and eases in after weeks away: `docs/progress-numbers.md`), today's
  routine from the plan, starting a routine or an empty workout, add, swap, remove and move an exercise, the next set,
  the tally and the summary.
- Screens: `src/native/screens/train/`. `index.ts` exports `TrainScreen` (the tab), `WorkoutLayer` (drawn over the whole
  app by `App.tsx`) and `beginWorkout`. `WorkoutLayer` registers `startWorkout` with `nav.provide()`, so the home and the
  Coach start a workout by name.
- Words in English and Danish: `words.ts`. The workout shows the app's language, English like every other page until
  the app has a language switch (`APP_LANG` in `data.ts`), so one build never mixes the two (assembler, 6 Dec). The data link (one engine, every change one action with Undo through the
  app's note): `data.ts`.

## How it behaves
- **Starting.** The Train tab shows an open workout first (tap to go back into it), else a workout finished today
  ("Push done", its sets and kilos), else today's planned routine with its exercises and Start, then every routine (tap to see what's in it, Start from there), an empty workout, and the last
  six finished workouts. Starting plans each exercise's sets from last time and the suggestion, and warm-ups climb to the working weight
  (half of it for 10, then heavier and shorter, in 2.5 kg steps); one workout at a time.
- **The live workout is one sheet.** It comes up full screen. Pull it down by its top and it follows the finger; let go
  and it springs, at the finger's speed and without bounce, to where the flick would land: full, or small, where its top
  becomes a bar resting on the tab bar (name, clock, rest left). Tap or pull the bar up to come back. Nothing is swapped
  on the way: the header and the bar cross-fade as the same sheet moves, and the sheet's clipping edge travels with
  transforms only. A workout already open when the app starts comes up as the small bar.
- **Focus is what the workout opens on** (6 Dec, after Omar's picks: of eight real workout screens he refused every
  set table, light or dark, and loved one picture, a small frosted pill over a full-screen wallpaper; his other words:
  "very beautiful but still practical"). The day's sharp picture fills the sheet, the next set's numbers sit on it
  big and thin with the exercise above and "Set 2 of 3 · Last 80 kg × 7" under it (tap the numbers for the pad), and
  one glass pill at the bottom holds the dots of that exercise's sets and the tick. A tick turns the same pill deep
  green with −15, +15 and Skip while the rest counts down big on the picture, a lighter band draining in the pill; at
  zero the count turns green ("Go", how far over) and the pill offers the next set's tick on the green. "All
  exercises 2/6" above the pill opens the list (the picture blurs back, the header's glass fades in); tapping the
  list's bottom bar, or Back, returns to Focus. The list is the full table below. In Focus the header has no glass and
  no progress line (the pill above says "2/6"), and the picture sits a header higher than on the home so its sun is
  never behind a button.
- **Logging a set is one tap** on its check: the values are what you typed, else the plan, else last time. The disc
  scales in on the touch itself (it doesn't wait for the save), the check draws itself, the row turns green (gold and "★ New best" for a record, with a stronger buzz), and
  "+2.5 kg" or "+1 reps" takes the place of last time's numbers on that row. Tap a done check to take it back. Tap a value to open the number pad.
- **The number pad** has a big thin rolling number (each digit rolls on a spring; a comma in Danish), − and + steps
  (2.5 kg, 5 lb, 1 rep, 5 s, 0.1 km), a drag left or right across the number to scrub (a tick per step, the ruler under
  it slides with the finger, a flick carries on), and keys where the
  first key replaces the value. "Log set" logs it, closing it any other way keeps the numbers. A cleared number is gone,
  never kept from before; clear a logged set's reps (or its weight on a lift) and the set is no longer done, its numbers
  waiting on it.
- **Rest** starts on each tick from the exercise's rest time (none when it is 0, and the last set's timer stops). The bar at the bottom turns deep green and a lighter band
  drains with the clock, to an end time that is stored, so a locked phone comes back to the right second. −15, +15, skip. The last three
  seconds each pulse and tick, zero turns the bar deep green ("Go") and counts how far over you are, for three minutes; then it goes back to
  saying what's next. The bar says what's next ("Rest → Set 3"): the
  first open set after the last one you ticked (by time, so going back to an earlier set carries on from there), so a warm-up you skipped doesn't hold it up. Tapping the bar opens that set in Focus, also while the rest counts and at "Go" (23 Dec; before, only the bar without a clock did). A
  bodyweight exercise shows only its reps until you add weight in the pad. When the next set moves to another exercise, its card glides up.
  The phone itself knows about the rest too, so it is heard with the phone locked: "When the phone is locked" below.
- **Changing the workout:** tap an exercise's name for swap (same main muscle first), move up or down, rest time and
  remove (with Undo). Tap a set number to make it a warm-up or a working set, or delete it. "Add exercise" at the end.
  A swap with sets done keeps them and moves the rest to the new exercise. The rep range goes along, except to or from an exercise done for time or distance (then 8 to 12).
- **Finishing is a hold** (a tap never ends a workout; it says "Hold Finish to end the workout", 23 Dec): the fill runs while you hold and springs back if you let go. A
  workout with nothing logged is thrown away instead (with Undo). "Throw away" at the bottom is a longer hold. Pause
  stops the clock and the rest; logging a set resumes it. A new workout waits until the last finish or Undo is really
  saved, so a finish that fails (the workout comes back, with a note) never leaves two open.
- **The summary** cross-fades in on the same sheet: one true headline ("New best." with the record in a line under it,
  else the biggest of this routine, else more than last time, else the how-many-th workout this month), time, sets and
  kilos (without the help of an assisted machine) in big thin numbers counting up one after another,
  new bests springing in gold (a best by estimated one-rep max shows whole kilos with "≈" and says it is an
  estimate), each exercise's best set in its own measure (a run's km and time, a hold's seconds).

## When the phone is locked (22 Dec 2026)
The open workout is on the lock screen, and can be done from there: **Done**, **+30** and **Skip** during a rest, **Done**
between rests, **Resume** when it is paused. It works with Aven closed, because the phone's own part of Aven (the core,
`src/native/modules/aven-core`) runs beside the app and saves the tap itself. Aven puts it into history as soon as it runs.
Who saves what, and why a set can't be lost or counted twice: `docs/contracts.md`, "Who saves what".

| What happens | What the phone does |
|---|---|
| A workout is open | Its name, the next exercise, "Set 2 · 80 kg × 8". The numbers are the ones a tick in Aven would log |
| Done on the lock screen | That set is saved with the numbers shown and its rest starts. A short buzz says it counted. Within 8 s of it another Done doesn't count (nobody does a set that fast, a restless finger does), unless Skip was pressed in between |
| The next set has no numbers yet | No Done, but "Open Aven": a set is never logged with a guess |
| +30, Skip | The rest gets longer, or ends. The old alarm goes, nothing rings twice |
| A wrong Done taken back (in Aven or with "Fix set" on the watch) | The rest it had ended is back where it would have been by now, everywhere, with its buzzes; a pause in between doesn't count. Run out meanwhile: it shows as over, without a sound. None comes back after Start or Skip, or when it began over 30 minutes ago |
| Anything changed in Aven (tick, untick, −15, swap, add, delete, move, pause, Undo, finish) | The lock screen follows at once. A button drawn before the change does nothing any more |
| The same set done in Aven and on the lock screen | One set. What was typed in Aven stays |
| Ten seconds left of a rest of half a minute or more (29 Dec) | Two short buzzes, no sound, nothing on the screen; the same locked, in another app and in Aven. Said once; +30 says it again before the new end |
| Rest over, phone locked or another app open | "Rest over" with the next set and a Done, a tone and three long buzzes, and the locked screen lights for about 6 s (since 23 Dec; the two reminders too). It stays dark when the phone is covered (pocket, face down) and in Do Not Disturb. The card stays until the workout moves on or he is back in Aven. What follows when he does nothing: "Still talking" below |
| Rest over with Aven open in front of him | The tone and three shorter beats; the screen already says Go |
| Aven swiped away, or its memory taken by Android, in the middle of a set | Everything keeps working: the workout lives in the phone's own process |
| That process killed too | Android starts it again, or the alarm does; what was saved is all still there. The button's line, the state and the answer are saved in one step |
| Force stop in the phone's settings | Android itself silences the app until he opens it. Then the workout is back; a rest just over (20 s) rings, an older one stays quiet |
| The phone restarts | After the first unlock the workout is back, with its rest and its alarm |
| The clock is set or wrong | The rest is as long as it was |
| The alarm comes late | It still rings up to three minutes late, as long as the screen would say Go; after that never. The reminders after it: the same three minutes |
| Aven is updated in the middle of a workout | The workout stays open and comes back on the lock screen |
| No sign of him for two hours | It leaves the lock screen, nothing is closed. The next change in Aven brings it back. Its clock stands at the last sign of him and goes on from there at the next set or pause: the hours away count as a pause (24 Dec) |
| Two workouts open (old data) | The one started last is on the lock screen |
| Notifications switched off | No buttons and no message, but still the buzz. Android asks when a workout is open and stops asking after two noes. While they are off, a short note with "Turn on" says so, at most once each time Aven starts. Only "Rest over" switched off in the phone's settings: nothing, as he chose, and no "ten seconds left" either |
| Vibrate, silent, Do Not Disturb, music | Vibrate: the tone still sounds, on the alarm volume (as in old Aven), and it buzzes. Silent: still buzzes; the tone is up to the phone. Do Not Disturb: comes through if he lets alarms through, Android's normal setting. Music dips for the tone and carries on |

**Told apart without looking** (Omar, 29 Dec: "Feel it without looking. Yes, that makes sense."): count them. One: the set
counted. Two short: ten seconds left. Three: go. Four slow ones only when a rest was missed. The numbers are in `Surfaces.kt`,
the ten seconds in `Almost.kt`. The watch gets the same three when its app is built.

### Still talking (23 Dec 2026)
Omar, 23 Dec: "I keep forgetting ... I'm just talking for like 15 minutes straight." Three cards at most, in one place, each
taking the last one's; then quiet. `Nudge.kt` has the times, `Core.remind` says them. In the test app only.

| Since the rest ended | What the phone does |
|---|---|
| 0:00 | "Rest over · Overhead Press", under it "Set 1 · 52.5 kg × 10", Done |
| from then on | While he is on the phone the workout stays in the live bar and counts up how long he is over, on phones that have one |
| 2:00 | "Still resting? · Overhead Press", the same second line, a longer buzz, on top of whatever app he is in. Done, +2 min |
| 5:00 | "Still training? · Overhead Press", the same second line. Done, +2 min, Finish |
| after that | Nothing rings again until he does something |

- **One glance, folded:** what happened, then what is next, the same on all three. When the first line is too long the exercise is cut, never the weight and reps.
- **Two minutes, not one:** walking over, the set and tapping Done take up to a minute and a half. At one minute it would go
  off in the middle of a set he did on time. A timed or a long set next (a 20 min run) gets its own time on top.
- **Anything he does starts over:** Done, +30, Skip, a change in Aven. **+2 min** (the machine is taken) is a new rest. Swiping a
  card away is not an answer: the next one still comes.
- **Locked: always one card, always with Done in sight, never a need to unfold** (Omar, 24 Dec: "put the done button just without being expanded"). Not only when
  the rest is over: before the first set ("Back Squat", "Warm-up · 40 kg × 8"), in a rest ("Rest 01:45 · Back Squat", counting down), after Skip, paused (Resume stands there), and
  unlocked and locked again. Unfolded it has the other buttons.
  - *Why it is one rule:* Android's plain card, the only kind the live bar takes, hides Done until it is unfolded. And no app can tell whether a OnePlus really draws its live bar.
    So nothing is guessed: **locked it is our own card, unlocked it is Android's plain one**, in the live bar where there is one. It changes over when he locks or unlocks (`Surfaces.build`, `WorkoutService.look`).
  - *What it costs:* no live bar while the phone is locked; there the card says the same and has Done.
  - At 0, 2 and 5 minutes the reminder is the one card. Once he has unlocked, the workout's own takes over with the same words and buttons (a phone leaves a card he has already seen off the lock screen).
- **Skip, then talking:** only the question, five minutes after the Skip. Before the first set of the day nothing, he may be warming up.
  **Every set done, never finished:** one question after ten minutes, with Finish. **Paused:** nothing.
- **Finish** there ends the workout at the last set, not now, so the talking isn't training, and says "Workout saved · 5 of 9 sets"
  for a minute. Undo is in Aven.
- **In Aven, screen on:** no card. The tone at two minutes; the question waits until he has left.
- **On a call:** Android gives a soft beep instead of the sound (its own rule, not tried); in Aven it is a buzz.
- **Exact alarms not allowed** (a Play build can lose them): the workout's own timer says them, and the phone stays awake inside until the last one.
- **Too much?** The phone's settings have "Reminder when you missed it" as a kind of its own: off, and Rest over still rings.
- **All notifications off:** one more buzz at two minutes, no question. The phone was off or asleep: only the newest, and nothing over three minutes late.

- **The look and sound are placeholders:** Android's plain notification, the phone's own notification tone, old Aven's
  buzz. They are Omar's to choose; the words and buttons are in `Surfaces.kt` and `Words.kt`.
- **The alarm icon** shows in the status bar during a rest and until the last reminder, because it is a real alarm clock: the one kind that came on
  time on both his phones (`docs/native-app.md`, "The evening slot"). So the phone's "next alarm" is Aven's during a
  rest, unless his own comes sooner; a home screen that shows his next alarm must leave Aven's own out (tapping it opens Aven).
- **Changing the weight or the reps** is not on the lock screen: Done logs what it shows. A wrong number is put right in Aven.
- Android 9 and older get no lock-screen workout and no alert.
- A new workout screen calls the functions in `docs/engine/LOGGING.md`, "The running workout"; the lock screen follows by itself.
- What is tested and what still needs the phone: `docs/native-app.md`, "The workout on the lock screen".

## Motion rules followed
Gestures follow the finger, carry its speed and settle on a spring (`src/motion/physics.ts`: projection, rubber band).
Only transform, opacity and colour animate. Taps go through gesture-handler (`ui/Press`), never React Native's
Pressable, on anything that moves. Springs: `look.ts` `M` (tick 0.28 s with a hair of settle, the sheet 0.42 s no
bounce) on top of `src/motion/tokens.ts`.

## Known limits
- The pad, picker and menus use their own sheet (`TrainSheet.tsx`), built to the same motion as the shell's
  `ui/ModalSheet.tsx`. The shell's sheet has no "closed by a drag" callback, and the pad saves its numbers when it
  closes, so it can't be used yet; one sheet for the app is the aim.
- The small bar is the full sheet's top, full width, resting on the floating tab bar. A floating pill like the tab
  bar would need the sheet's width and corners to animate, which are layout, not transform.
- The live workout's header shows the clock and sets done; the kilos lifted are in the summary (they cut the line off).
- Focus shows the next set only; skipping ahead to another set or exercise is done from the list.
- Plate maths from old Aven is not in yet. Two exercises in turn and notes on an exercise work, but this screen has no button for them: `docs/INVENTORY.md`, "Buttons to place".
