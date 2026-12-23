# Every button in Aven, and the parts every screen shares

Made 23 Dec 2026 after Omar asked: "plan how the buttons are going to work, because when I go in the train section and I click on the buttons, it doesn't really happen anything ... It should be very, very good animations and seamless animations. Like it's not only the train section, it's the whole app." And: "Seamless connected animations that look beautiful."

- Try it: https://claude.ai/artifact/EcNmyd3xca6sK7YaN14wsV (private to Omar). Home, Train, Food and Health with one top, one bottom, one kind of card, day and evening.
- The short version for Omar: https://claude.ai/artifact/CbTztzRwZ91ksGSPoDQms6
- Source of that page: shared folder `aven2/one-app-2026-12-23/page/`.
- **Status: proposed by Claude. Omar has not said yes to this look.** Nothing here goes into a screen or the app before he does.
- Which screens exist: `docs/APP-MAP.md`. The movement numbers: `docs/MOTION.md`. (Both still on their own branches.)

Marks: ✓ works on the page above · ◐ opens there, but what is inside is only a picture or a sentence · ○ planned, not made.

## Seven rules for every button

1. **What you touch becomes what opens.** It grows out of the exact card, tile or icon, and its picture and name travel along.
2. **It goes back into where it came from.** The X, Android's back, a swipe down and a tap beside it are all the same movement.
3. **It answers at once.** It gives a little under your finger (0.12 s) and springs back, with a small buzz.
4. **Change your mind any time.** Back or X while it is still opening turns it round from where it is. A second tap on the same thing does nothing extra.
5. **Doing beats asking.** One tap does it. The bar at the bottom then says what happened, with Undo, for 4 seconds. No "are you sure?".
6. **Nothing just appears or disappears.** Every step below names what carries over.
7. **Never an empty screen.** With nothing to show there is one line that says so and the one button that fills it.

With less motion switched on in Android, everything fades in 0.2 s instead.

## From one place to the next: what carries over

| Step | What carries over |
|---|---|
| Any tab to any tab ✓ | The old cards become the new cards. The mountain lake glides to its new height. The big number sinks behind the mountain and the next one rises. The white marker slides under the icon. |
| Home to Train ✓ | The room comes up around you, the same lake is now in its window. The "Log" piece stretches into "Start push". |
| Train to Food ✓ | "Start push" splits into the three round icons. |
| Food to Health ✓ | The bar with Add food sinks into the navigation bar. |
| Home to any other tab ✓ | The second round button comes out of the You button. |
| Scrolling down ✓ | The title and the big number become one small piece of glass, top left, and it keeps the words: "Health 7 h 40 asleep", "Health asleep by 23:00", "Today 1947 left", "Train Push". A bare 23:00 says nothing. Home keeps its sentence and its big number. |
| Opening a page ✓ | The card is the page. Its name and picture travel, the You button turns into X. |
| Opening something small ✓ | It grows out of the icon, and the icon turns into X where it is. |
| Logging a meal ✓ | The bowl flies up to the others, the card makes room, the number runs down and the bars run up. |
| Start to the workout ○ | You walk up to the bench, the bar with Start becomes the workout's strip. The look belongs to the workout thread. |
| Workout pulled down ○ | It becomes the bar at the bottom, on every tab, until you finish. |

## On every screen

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Home, Train, Food, Health | Change tab. Tap the one you are on: back to the top. | | ✓ |
| Coach | Grows out of its round button. Its look waits for Omar. | Always has one line to say | ◐ |
| You (top right) | The You page grows out of it | | ◐ |
| Small title piece (after scrolling) | Back to the top | | ✓ |
| Undo in the bar | Takes back the last thing you did | Bar goes back by itself after 4 s | ✓ |
| Running workout in the bar | Back into the workout | Not there without a workout | ○ |

## Home

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Next meal (name) | What is in it, and other choices | "What did you eat?" and Add food | ◐ other choices missing |
| Log | Logs it. The number runs down. | Goes once everything is logged | ✓ |
| Swipe up | Your week, sleep and weight come up | | ✓ |
| Swipe sideways | Through your day (in the Home Omar said yes to, not on this page) | | ○ |
| Your week, one day in it | The week, or that day | No plan yet: "New routine" | ✓ |
| Sleep, Weight | Their page, the same one as in Health | "No night from the watch yet" / "Add your weight" | ✓ |
| The big number | Takes you to Food, the number travels | | ○ |

## Train

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Start push | Into the workout | No plan today: next training, with Start | ◐ waits for the workout's look |
| Adjust | Shorter, swap one, leave one out, swap with another day. Just for today. | | ◐ says it, the list does not change yet |
| An exercise | Its page: today's weight and why, since October, how to do it, swap | First time: how to do it comes first | ✓ |
| How to do it, Swap | Grow out of their own button | Own exercise: "Add a note" | ◐ only bench press has content |
| Your week, one day in it | The week, or that day | Rest day says Rest | ✓ |
| Move it, Rest that day | Pick a day, says what moves with it | | ◐ says it, the week does not change yet |
| Stronger since October | Every lift. One lift opens its exercise page. | "Two trainings and this fills up" | ◐ no way on to the exercise yet |
| Muscles | Sets for each muscle, last 7 days | Same line | ✓ |
| Last workouts, one of them | The list, or that workout. Tap a set to fix it. | "Your first workout shows up here" | ◐ fixing a set missing |
| Calendar | Your trainings by day. A day opens that day. | | ◐ a day only says its date |

## Food

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Add food | Type, or tap what you often eat | "Type anything, for example 200 g chicken" | ◐ typing does not search yet |
| Microphone, barcode, camera | Grow out of their own icon and log by themselves | Camera refused: one line and a button to allow it | ◐ pictures only |
| Log my usual | Logs it, the bowl flies up | No usual yet: only Log something else | ✓ |
| Log something else | Add food | | ✓ |
| Lunch ⌄ | Log it as another meal | | ◐ says it, the card does not change yet |
| Skip | On to the next meal | | ✓ |
| Eaten today, one meal | The day, or that meal. Tap a food to change how much. | "Nothing logged yet" and the next meal | ◐ changing how much missing |
| Eat it again, Delete | Logs it again, or folds it away | | ◐ says it, nothing changes yet |
| Water, + | The page, or a glass more at once | | ✓ |
| Last 7 days | Your week against your goal | Days not logged are gaps, never zero | ✓ |
| Copy this day, Add a note | Pick a day, or write | | ◐ |
| Calendar | Another day | Days before you started are gray | ◐ a day only says its date |

## Health

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Sleep, Heart, Steps, Cardio, Weight | Their page, out of the card, in the card's own colour | "Nothing from the watch yet" and Connect | ✓ |
| Fresh, A bit, Very | Marks it, and says what changes in training | Goes once you have trained | ✓ |
| Remind me at 22:45 | Sets the reminder, the button says so | | ✓ |
| Last 7 days | The three weeks side by side | Fewer than three nights: no average | ✓ |
| Type a weight | Number pad with the last weight filled in | | ◐ the pad is missing |
| + | Weight, sleep, a walk or a run, water | | ◐ the fields are missing |

## You, the workout, the first day

| Button | What it does | |
|---|---|---|
| Your goal, Reminders, Watch, Settings | Each row becomes its own page | ○ (pictures exist in the You thread) |
| Your week, Weight | The same pages as in Train and Health | ✓ |
| Done, Skip, + and -, the exercise's name, Finish | See `docs/APP-MAP.md`, "The workout's ways in and out". Same seven rules. | ○ |
| The first day | One question screen, then your week. The Coach asks (his words, 22 Dec). | ○ |

## The shared parts (for whoever builds a screen)

- **Top.** Nothing behind it. Round buttons 48, 36 from the top, 14 from the right, 8 apart, each with its own blur. Title 28/600 at 24 from the left. Content dissolves between 98 and 48 px from the top with a mask on the list, never with blur.
- **Title piece.** 48 high at 14 from the left. One line in ordinary digits: title 17/600, number 17/600, words 15/500. The tall digits go up in one straight path (left edge, height and size together, 1:1 with the finger) and are gone into the glass at 80% of the swipe; the line comes from 74%, so the same number never shows twice. When a finger lets go in the app: Home's spring, response .46 opening and .40 closing, damping 1 (`aven2/home-number-up-2026-12-23/`). Compared on 412 x 892 and 360 x 708 with the same line without glass under the title: there the cards run through the words on the small phone. The thin tall digits were hard to read this small.
- **Health's big number.** In the middle, behind the mountain, its feet 5 px behind the first card. Five cuts of the same digits (`tall-a` to `tall-e`); the widest that stays under 256 px is used, so 7 h 40 and 23:00 are equally tall.
- **Bottom.** Navigation bar 60 high, 14 from the bottom. Main bar 60 high, 84 from the bottom, so 10 between them. Health and the swiped-up Home have only the navigation bar; there the list fades out in the 10 px above it. Coach 60 round. Blur that grows downwards only in the lowest 70 px.
- **Between the bars** only the place shows. Lists run on behind both bars and are seen softly through their glass: the list's mask is the two bar shapes plus everything above the main bar's middle.
- **Glass of bars and round buttons.** Blur 14, saturation 1.5. Day: white .44 to .24, night: light blue .20 to .16; Train day white .52 to .34, Train night neutral .42 to .46. A 1 px light on the rim, strongest top left (.80 day, .42 night), almost gone in the middle.
- **Cards.** Corners 30, inside 20, 10 between, 14 from the sides. Their glass is a soft copy of the place, moved so it always lines up; no live blur per card. A tint only on a card about one measurement of your body. Train has no tint.
- **Pages and pop-ups** are one box that changes its x, y, width and height together (spring `open` in, `close` back). What is inside grows with it by width, so no word is ever cut. Old words are gone by 28 %, new ones come between 32 and 82 %.
- **Tab change.** Seven travelling boxes at most. What stands on a card rides with that card. A card without a partner comes out of its neighbour, or out of the main bar.

## What would make the app better, in this order

1. **Buttons that change something must change what you see.** Adjust, Move it, Swap and Delete now only say it. This is the biggest hole, and it is logic we already have (`docs/INVENTORY.md`).
2. **Typing food.** The most used thing in the app, and the search is not on any sketch yet.
3. **The room as pictures.** Train's 3D room took 14 to 15 s to open the first time on the PC. The same room cut into flat layers opened in under 1 s here, also with the processor slowed down six times. If it feels as good on the phone, use it in the app.
4. **The opened pages.** Many are half empty at the bottom. One line from the Coach and the next useful step belong there, once his look is decided.
5. **The other twelve places.** Home has thirteen, the other tabs only the lake.
6. **One name for one thing.** "Your week", "Last 7 days" and "Last workouts" mean three things but sound alike.
7. **Sound and buzz.** One small buzz for a tap, a stronger one for something finished. Never tried on his phone.

## What was wrong before (measured on the four sketches, 23 Dec)

Titles at two heights (37 and 66), left edges 20 and 24, three colours of round button, main bar 60 and 64 high, card corners 22, 24 and 30, a chosen tab you could hardly see in Train, a full panel in Train and Food but floating cards in Health.

## Checked

Every button on the four screens was pressed by a script: 67 by day, 65 in the evening. Each one answers, closes and leaves nothing behind. 20 screens compared pixel by pixel before opening and after closing: 20 exactly the same by day, 19 in the evening (the last one differs by an amount nobody can see). Also: swipe down, back and X in the middle of a movement, double taps, four tabs in a row, two sizes (412 x 892, 360 x 708), less motion, a slow connection. Not felt on a phone, not seen by GPT.

Two traps found on the way. A list that runs on behind the bars needs a gap that shows no half words between the bars and beside the Coach button. The soft pictures behind the cards must be loaded before the first card shows, or a card has no glass for a moment.
