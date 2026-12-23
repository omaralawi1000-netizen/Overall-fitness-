# Every button in Aven, and the parts every screen shares

Made 23 Dec 2026 after Omar asked: "plan how the buttons are going to work, because when I go in the train section and I click on the buttons, it doesn't really happen anything ... It should be very, very good animations and seamless animations. Like it's not only the train section, it's the whole app." And: "Seamless connected animations that look beautiful."

- **Try it: https://claude.ai/artifact/JyMKjJHSa2e5itxPeucBeH** (private to Omar, made 23 Dec, 23:14). All four screens as floating widgets, day and evening. The version before it, with Food and Train as a full sheet, stays as it was: https://claude.ai/artifact/EcNmyd3xca6sK7YaN14wsV
- The short version for Omar: https://claude.ai/artifact/CbTztzRwZ91ksGSPoDQms6
- Source of the new page, its pictures and checks: shared folder `aven2/one-app-floating-2026-12-23/`. Of the older one: `aven2/one-app-2026-12-23/`.
- Before and now side by side, part by part, with the pick and the reason: https://claude.ai/artifact/XVAe8Z8yrx27vaZVydD7xE
- **Status: third round, the floating widgets, sent 23 Dec 23:15, no answer yet, so nothing here is approved.** Claude's own score 8.5. Weakest: nobody has felt it on a phone. Why a third round, Omar on the second (23 Dec, 22:22 to 22:38): "It's not widgets anymore"; "some of it got worse... some of them should be, full screen pop-ups, and some of them should be just little pop-ups... it's not easing"; "Before, you showed me a sketch... it was just floating widgets, and I swipe up. And also the same with food. Don't you think that's the look?"; "Many of the screens were already good."
- Which screens exist: `docs/APP-MAP.md`. The movement numbers: `docs/MOTION.md`. (Both still on their own branches.)

Marks: ✓ works on the page above · ◐ opens there, but what is inside is only a picture or a sentence · ○ planned, not made.

## Three kinds of pop-up, and none where it can be done in place

Omar: "many pop-ups. How are they going to be? ... we need to use logic, what makes sense." Before: 35 things opened something, 18 of them a whole new screen. Now 30 open something, 4 of them a whole screen.

| Kind | When | What it looks like |
|---|---|---|
| **In its place** | The card already shows it, or it is one tap | Nothing opens. The glass of water fills, How to do it and Swap unfold inside the card, Move it shows the days under the button. |
| **Small** | One quick choice, or a tool | Grows out of the button: Adjust, Log it as, Copy, Add a note, +, Food's other days, microphone, barcode, camera. |
| **The card grows** | You want to know more about that card | The card itself gets bigger and the screen stays behind it: a meal, an exercise, a day, a past workout, Stronger, Muscles. X, a tap beside it, back or a swipe down. |
| **The whole screen** | You stay there a while, or it is longer than a screen | Every widget of Health (Sleep, Heart, Steps, Cardio, Weight, Last 7 days), Add food, Your week (the calendar button in Train) and You. Later the workout. |

- A card that grows keeps its title and X still while its contents scroll. It stands clear of the wide button at the bottom, or covers all of it, never half.
- Never a pop-up on a pop-up.
- **Health has no small pop-ups.** Omar, 23 Dec 23:47: "There's a fuck ton of data you need. So a little pop-up is not worth it ... I want to be able to see the data when I want to." The widget itself grows into the page, the other widgets stay where they are until the page covers them, and on the way back they are already there. The thread "Get the health look right" draws the pages; in the page with all four screens they are still small cards until then.
- Cut because the card already shows it: the Eaten today page, the Water page, the Last workouts page. How to do it, Swap and Move it lost their own pop-ups.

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
| Train to Food ✓ | Card becomes card: the exercises become Eaten today. "Start push" becomes Add food. |
| Food to Health ✓ | The bar with Add food sinks into the navigation bar. |
| Home to any other tab ✓ | The second round button comes out of the You button. |
| Scrolling down ✓ | The cards slide up over the number. Title and number become one small piece of glass with the words: "Today 1947 kcal left", "Train Push 60 min", "Health 7 h 40 asleep". |
| A card that grows ✓ | It is the same card. Picture, name and calories travel, in the same order small and large: a bowl above its name, a figure left of it. Everything else comes in around them. |
| Opening the whole screen ✓ | The card is the page. Its name travels, the You button turns into X. |
| Opening something small ✓ | It grows out of the icon, and the icon turns into X where it is. |
| Logging a meal ✓ | The bowl flies up to the others, the card makes room, the number runs down and the bars run up. |
| Start to the workout ○ | You walk up to the bench, the bar with Start becomes the workout's strip. The look belongs to the workout thread. |
| Workout pulled down ○ | It becomes the bar at the bottom, on every tab, until you finish. |

## On every screen

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Home, Train, Food, Health | Change tab. Tap the one you are on: back to the top. | | ✓ |
| Coach | Grows out of its round button. Its look waits for Omar. | Always has one line to say | ◐ |
| You (top right) | The You page grows out of it: your goals with a ring, the last 12 weeks, then Your week, Reminders, Watch, Settings | | ◐ |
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
| A day in your week | That day | No plan yet: "New routine" | ✓ |
| Sleep, Weight | Their page, the same one as in Health | "No night from the watch yet" / "Add your weight" | ✓ |
| The big number | Takes you to Food, the number travels | | ○ |

## Train

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Start push | Into the workout | No plan today: next training, with Start | ◐ waits for the workout's look |
| Adjust | Shorter, swap one, leave one out, swap with another day. Just for today. | | ✓ the list, the minutes, the week and the calendar change, with Undo. Swap with another day waits: each day needs its own word on the wall, only PUSH is drawn. |
| An exercise | The card grows: today's weight and why, since October | First time: how to do it comes first | ✓ |
| How to do it, Swap | Unfold inside that card | Own exercise: "Add a note" | ✓ all seven exercises; a swap changes the tile, the weight and the figure |
| A day in your week | That day | Rest day says Rest | ✓ |
| Move it, Rest that day | The days unfold under the button, says what moves with it | | ✓ the week changes on Train, on Home and in the calendar |
| Stronger since October | Every lift. One lift opens its exercise page. | "Two trainings and this fills up" | ◐ no way on to the exercise yet |
| Muscles | Sets for each muscle, last 7 days | Same line | ✓ |
| One of the last workouts | That workout. Tap a set to fix it. | "Your first workout shows up here" | ◐ fixing a set missing |
| Calendar | Your week, on the whole screen: the seven days with their training, the month under them. A day opens that day. | | ✓ tap a day in the month and it says what you did there; opening that day is missing |

## Food

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Add food | Type, or tap what you often eat | "Type anything, for example 200 g chicken" | ◐ typing does not search yet |
| Your meals, in Add food | Logs that whole meal as the one you are at now, the meal of the hour first | | ✓ with Undo |
| Microphone, barcode, camera | Grow out of their own icon and log by themselves | Camera refused: one line and a button to allow it | ◐ pictures only |
| Log my usual | Logs it, the bowl flies up | No usual yet: only Log something else | ✓ |
| Log something else | Add food | | ✓ |
| Lunch ⌄ | Log it as another meal | | ✓ |
| Skip | On to the next meal | | ✓ |
| A meal under Eaten today | That meal. Tap a food to change how much. | "Nothing logged yet" and the next meal | ◐ changing how much missing |
| Eat it again, Delete | Logs it again, or folds it away | | ✓ the number, the bars, the bowls and Home follow, with Undo |
| Water, + 250 ml | A glass more at once, the water rises in its tile | | ✓ |
| Last 7 days | Your week against your goal | Days not logged are gaps, never zero | ✓ |
| Copy this day, Add a note | Pick a day, or write | | ◐ |
| Calendar | Another day | Days before you started are gray | ✓ tap a day and it says what you did there; opening that day is missing |

## Health

| Button | What it does | With nothing to show | |
|---|---|---|---|
| Sleep, Heart, Steps, Cardio, Weight | Each on the whole screen, in the card's own colour, with everything the watch sends | "Nothing from the watch yet" and Connect | ◐ Sleep works, the others are still a card that grows |
| Fresh, A bit, Very | Marks it, and says what changes in training | Goes once you have trained | ✓ |
| Remind me at 22:45 | Sets the reminder, the button says so | | ✓ |
| Last 7 days | The three weeks side by side | Fewer than three nights: no average | ✓ |
| Type a weight | Number pad with the last weight filled in | | ◐ plus and minus 0.1 kg from the last weight; typing is missing |
| + | Weight, sleep, a walk or a run, water | | ◐ weight and a walk work, sleep opens its page |

## You, the workout, the first day

| Button | What it does | |
|---|---|---|
| A goal: 78 kg, Bench, Wrestling, Sleep | What it stands on: Weight, Stronger, that day, Sleep. A ring shows how far you are | ✓ changing a goal is missing |
| Reminders | On or off, right there | ✓ which reminders is missing |
| Watch | A card with when it last synced and what it brought. Sync now changes the time | ✓ |
| Settings | A card with four choices that change where they stand: rest between sets, weight steps, buzz, last backup | ✓ the long list of settings is a picture in the You thread |
| Your week, Weight | The same pages as in Train and Health | ✓ |
| Done, Skip, + and -, the exercise's name, Finish | See `docs/APP-MAP.md`, "The workout's ways in and out". Same seven rules. | ○ |
| The first day | One question screen, then your week. The Coach asks (his words, 22 Dec). | ○ |

## The shared parts (for whoever builds a screen)

- **Top.** Nothing behind it. Round buttons 48, 36 from the top, 14 from the right, 8 apart, each with its own blur. Title 28/600 at 24 from the left. Content dissolves between 98 and 48 px from the top with a mask on the list, never with blur.
- **Food and Train are floating cards**, the same card as in Home and Health: the place shows round them and between them. (Until 23 Dec 22:22 they were one full-width sheet. He turned that down.) Their contents and order are those of their own pages.
- **Where a swipe stops** (`rests()` in `app.js`). Every place where nothing is cut is a place to rest, so the page never slides far when it is let go (a slow 200 px swipe on Train slid back 85 px when there was one stop per card; now about 50 at most). Each point of the page gets a score: a line cut by the title's glass or a bar, a line right under the glass, words showing between the title and the round buttons, a filled button behind glass, a card half gone. A card whole under the title, 96 px from the top, is preferred. Stops are 26 to 104 px apart; in a long list the least bad one is taken. The browser glides there itself (scroll snap, proximity).
- **The title has finished changing at the first stop** (`linkTop()`, `by`): never "Push 60 min" half faded. On a short screen the change is quicker, up to 150 px on a tall one.
- **A card on its way out fades while its foot passes 124 to 90 px from the top**, so nothing of it shows between the title and the round buttons. The whole card, never a strip or a blur over the page.
- **Food on a short screen** (less than 56 px for the digits, a page under about 700 px high): "1947 kcal left of 2500" is one line under Today. Tall digits of 20 px behind the mountain said nothing.
- **Title piece.** 48 high at 14 from the left. One line in ordinary digits: title 17/600, number 17/600, words 15/500. The tall digits go up in one straight path (left edge, height and size together, 1:1 with the finger) and are gone into the glass at 80% of the swipe; the line comes from 74%, so the same number never shows twice. When a finger lets go in the app: Home's spring, response .46 opening and .40 closing, damping 1 (`aven2/home-number-up-2026-12-23/`). Compared on 412 x 892 and 360 x 708 with the same line without glass under the title: there the cards run through the words on the small phone. The thin tall digits were hard to read this small.
- **Health's big number.** In the middle, behind the mountain, its feet 5 px behind the first card. Five cuts of the same digits (`tall-a` to `tall-e`); the widest that stays under 256 px is used, so 7 h 40 and 23:00 are equally tall.
- **Bottom.** Navigation bar 60 high, 14 from the bottom. Main bar 60 high, 84 from the bottom, so 10 between them. Health and the swiped-up Home have only the navigation bar. Coach 60 round.
- **The fade starts at the navigation bar's top edge**, 74 px from the bottom, on every screen, and nothing above it is hidden or blurred. Omar, 23 Dec 17:11: "I only want it like under the navigation bar ... So just text disappear under that only. Everything else should stay sharp because there's blur, so the text will still be readable." The list's mask is full to 74 px, .45 at 40 px and gone at 8 px. Under that a blur that grows downwards, lowest 70 px. No blur gradient behind a widget or a card.
- **Between the bars: solve it by placing, not with more blur.** What lies under the fold in Food and Train (below the next meal, from "Your week") waits a little lower while the page rests, and catches up during the first stretch of the scroll. How far is searched on each phone (`clear()`, `faults()` and `hold()` in `app.js`): no word, button or chart may stand cut above, between or beside the bars, and no dark circle may lie behind the navigation bar, where it reads as a stain. On 412 x 892 Food waits 97 px by day and 56 in the evening, Train 87. Looked at on 412 x 892, 384 x 824 and 360 x 708, day and evening.
- **No filled button may rest behind a bar.** Behind glass a dark button is a smudge, a white one at night a pale patch (seen on the OnePlus in Food). On phones under 806 px of page height the next-meal card is a little tighter (bowl 64, class `.tg`), so the card and both buttons stand whole above Add food: by day from 680 px, in the evening with three meals from 720. On shorter ones the two buttons fade out just before they reach the bar and come back with the scroll (`fade()`). On the same phones "kcal left of 2500" is one line, or the mountain covers the second one.
- **Glass: one recipe for every place**, made by the thread "Design Home's widgets in every size": `aven2/one-glass-2026-12-23/README.md`, version 3 (numbers, CSS, how a new place gets its strength by measuring). Not a yes for the app.
  - **Light glass, new.** Omar, 23 Dec 17:31, on version 2 with its thick white: "I feel like the white one doesn't really have blur." No plain white over it any more. The place behind it is lifted by the light of its own sky until dark words can stand on it, so its light, dark and colours stay. Blur 18 px, 24 for the big sheet of the gym. Cards and sheets carry it as a finished picture (`glass3.py`, the matrix from `glass.js`).
  - **Light glass over the wooden floor** came out peach, and he has turned warm glass down. The dark glass there by day is brown, and one dark panel between three light screens. So the lifted light is cooled: 40 % of the wood's own colour instead of 62, the sky in the window (measured at the lake) as the light, and 40 % of that light's colour laid over all of it (`lift(..., .4, .4)`). Compared with seven other mixes, beside Food and Health.
  - **Where the lifted blue gets brighter than the screen can show, make it paler, do not cut it off.** Cutting off only the blue leaves the green, and the light round the sun turned turquoise in Food's sheet (`lift()` in `glass3.py`).
  - **Bars and round buttons lie on the place and on finished cards.** The recipe would lift those cards a second time and turn them white or yellow. So the bars blur live, `blur(18px) saturate(1.2)`, with one even layer: `rgba(199,224,255,.61)` at the lake, `rgba(255,255,255,.42)` in the gym. Next to a card it looks the same.
  - **Pop-ups by day** lie on glass and on dark buttons: 28 px and white .62. With less, a navy button behind them is a gray smudge.
  - **Dark glass, unchanged:** one flat layer `rgba(28,35,68,.50)`, 26 px with saturate 1.3, pop-ups 34 px.
  - Second line of words 84 % by day, 78 % in the evening. The blue of an increase is `#1d56da` by day. Every word on the four screens measured on what is really behind it: at least 4.5 to 1 (`words.cjs`).
- **The same lit edge everywhere**, on bars, buttons, cards and boxes (1.2 px). On a box it comes only as it leaves something that has none and is gone again before it lands on it, or a thin line vanishes in the last frame.
- **The gym at night.** The plain recipe over warm wood is brown, and he has turned brown down. The glass stays as it is; in the blurred picture under the panel the lamp's light runs out about 150 px below the panel's top (`glass.py`).
- **Cards.** Corners 30, inside 20, 10 between, 14 from the sides. Their glass is a soft copy of the place, moved so it always lines up; no live blur per card. A tint only on a card about one measurement of your body. Train has no tint.
- **Pages and pop-ups** are one box that changes its x, y, width and height together. A tap opens on `open` and closes on `close`: fast at the start, a long soft end, never past its place. What is inside grows with it by width, so no word is ever cut.
- **A throw** keeps the finger's speed, arrives on `thrown` (.36/.78), and the card it lands on gives way a little and comes back (`bounce` .34/.48, push 130 to 370 by the speed) with a small buzz.
- **A picture that stands above its name small and beside it large** (a day, a meal in the evening) goes to its place inside the card in the first 60 % and grows with the card from there. The words of the card come with it, between 20 and 66 %. Before, the figure lay over the words, or the card was empty until it had passed.
- **All pop-ups wear the glass of the cards** (the finished picture of the place), the small ones too. Live blur over food by night turned olive.
- **Landing: nothing may change after the last movement.** What Omar saw as "jumps back to another design" had three causes, all in how it was built, none in the speed. (1) A copy travelled and was swapped for the real thing at the end: now the card itself travels. (2) Place, width and height each stopped at their own moment: now all six stop in the same frame, on whole points of the screen. (3) The worst one, on every tab change to and from Train: the browser drew the whole background again, a little sharper, 2 to 9 frames after everything stood still. Big pictures that move or change size are therefore handed over once, at the size they rest in, with `createImageBitmap` and a `bitmaprenderer` canvas, and after that only moved. Not a `2d` canvas: the browser sends that to the screen again in every frame, and a tab change got 3 to 6 times heavier (measured with the processor slowed down 4 times). Two small ones of the same kind: a bar that moves on half points leaves its words soft after it has stopped, so everything moves on whole points; and the gym has to be pushed out of the picture completely before it is switched off, or a black band blinks behind the bar (seen on the OnePlus). Test: `late.cjs` and `late2.cjs` keep taking pictures of the resting screen in real time, `jump.cjs` with `jump.py` finds a frame that changes more than the ones before it (all in `aven2/one-app-2026-12-23/tools/`).
- **Ready before it is needed** (all found on the OnePlus, 23 Dec, none of them visible in a test browser). A phone can show one frame before a new layer is drawn: a bar with square corners and no words, a bowl that is gone, a dark bar without its text.
  - What will fade already has its own layer at rest (`will-change: opacity` on the two layers of glass in every bar, on the words in the bars and on the titles). `layers.cjs` lists what the browser has to make at a tap.
  - What a closing box lands on is drawn from the last quarter of the way, at opacity .003 (`.near`), not hidden until the end. Pictures in cards have `decoding="sync"`.
  - The gym is there at .002 from the moment the finger goes down, and shows when its wall stands above the panel. Before that it was only dark bits beside a panel that was still growing. The panel is full width first (spring .24 for x and width).
  - **Nothing new at the press.** Everything that travels when a box closes gets its copy and its own layer while the box is open, never at the tap that closes it. That was the blink on closing Add food and Breakfast; 12 of 12 films clean on the OnePlus since 1798048798-9d8b. Two traps: a copy takes over `visibility: visible` written on the piece itself and then lies on top unseen, and a CSS transition meant for the bar also runs on the copy (`.old * { transition: none }`). `laybox.cjs` counts the new layers at the closing tap.
  - A card that only fades away keeps its size. A card that changes size is drawn again in every frame: Health to Train went from 326 to 207 ms of drawing in the first 0.4 s (`stall.cjs`, test browser, processor slowed down four times).
  - **See-through pictures: plain `img`, not the canvas below.** In the evening the barbell stood in a black box on the OnePlus, 10 of 10 visits; as a plain picture 0 of 8. Chrome's exact reason is not known. A layer that holds nothing but one picture is still drawn anew at every other size, so in the test browser the gym got a touch sharper 5 to 10 frames after landing. One unseen point beside the picture (`.gp::before`) stops that.
- **Made before it moves** (OnePlus, 23 Dec 23:25: every opening skipped 3 or 4 pictures, exactly when it moves fastest; Omar's "it's not easing"). The spring was fine. At the tap the whole box was built, and in the first two pictures the phone drew all its words, photos and its shadow, while the spring already ran on real time. Closing draws the same box and never skipped.
  - `prepare()` builds the box while the finger is still down, unseen (`NEAR`, `inert`). `open()` takes it if it still fits. A finger that moves 9 px or a scroll throws it away.
  - `calm(n)`: the springs stand still until n pictures have been drawn, then for 9 pictures no step is longer than 1/60 s. A late picture makes it wait, never leap. Tab changes use it too.
  - Chrome holds every timer back about 100 ms after a finger lands. Count pictures instead (`soon()`).
  - A shadow has one size and is stretched with `transform`; a new width in every picture is drawn anew in every picture.
  - Something that gives under the finger (`scale`) is placed with the `translate` property, not with `transform`, or the press pulls it aside and the box opens from and closes into the wrong place.
- **The back button.** One step is kept in reserve in the browser's history as long as the app is used (`latch()`), so opening and closing cost nothing. Writing it 0.4 s after the opening was wrong: back pressed at once left the app (`backb.cjs`).
- **The phone's picture memory.** On the OnePlus parts of Train stayed empty in the evening, in 5 of 10 visits. The page kept the day pictures and the evening pictures at once. Hide the light that is not showing (`visibility`, not only opacity) and never draw a canvas larger than its picture. Train in the evening went from 346 to 56 MB of tiles, measured in a test browser with `mem.cjs`. Confirmed on the OnePlus: no empty parts any more. With the see-through pictures as plain ones it is 83 MB; at 74 MB the OnePlus was still clean.
- **When the screen changes size or light**, Home stays swiped up if it was. Before, it jumped to the top.
- **What travels together keeps its order.** A picture that stands left of its name on the card and right of it in the pop-up has to cross it. Lay the pop-up out like the card, only larger, and give all of them one clock.
  - Measure a travelling word on the word itself, not on its box with the room around it. Else it hops where the big word hands over to the small one (up to 15 points, 152 for "Start push").
  - A button on a card has no blur of its own. The pop-up keeps its blur until it no longer lies over other words.
- **Tab change.** One spring for the place, the cards and their glass (.52, back from Train .58, into Train .68). The cards keep their order: row by row from the top, the nearest that fits, never across each other ("Sleep" lay over "Heart" for 0.1 s when each card simply took the nearest). A wide card may split in two. A card without a partner keeps its place in the row of cards, or sinks 40 px and fades. What stands on a card rides with that card. What the new screen brings comes with its words on it:
  - **Never an empty card.** Old and new overlap: the new words start before the old ones are quite gone. Empty glass for 50 to 100 ms reads as a hole (OnePlus, 23 Dec).
  - Out of the main bar everything rises whole, at the size it rests in, and goes back down whole with its words.
  - A filled button never passes behind a bar either. It shows once the bar it lies in has come clear of the navigation bar, with its word on it (`upClear`).
  - An old card without a partner leaves with its words, glass and all, before the new words come.
  - The gym is drawn only above its own panel. Drawn behind the whole screen, its floor showed round the bars and beside Health's cards. Only on the way to Home the whole room sinks away.
  - The word on the big button rolls: the old one leaves upwards while the new one comes from below.
  - Each other screen is drawn once, unseen, while the page rests (`ahead`), so the first visit has nothing left to make ready.

## What would make the app better, in this order

1. **Typing food.** The most used thing in the app, and the search is not on any sketch yet.
2. **The room as pictures.** Train's 3D room took 14 to 15 s to open the first time on the PC. The same room cut into flat layers opened in under 1 s here, also with the processor slowed down six times. If it feels as good on the phone, use it in the app.
3. **The opened pages.** Many are half empty at the bottom. One line from the Coach and the next useful step belong there, once his look is decided.
4. **The other twelve places.** Home has thirteen, the other tabs only the lake.
5. **One name for one thing.** "Your week", "Last 7 days" and "Last workouts" mean three things but sound alike.
6. **Sound and buzz.** One small buzz for a tap, a stronger one for something finished. Never tried on his phone.

## What was wrong before (measured on the four sketches, 23 Dec)

Titles at two heights (37 and 66), left edges 20 and 24, three colours of round button, main bar 60 and 64 high, card corners 22, 24 and 30, a chosen tab you could hardly see in Train, a full panel in Train and Food but floating cards in Health.

## Checked

Third round (floating), 23 Dec, in a test browser on a computer: every button pressed and closed again day and evening with nothing left behind; everything that logs or changes, with Undo; every tab change and most openings, closings and throws filmed; stops of a swipe with a real finger at 412 x 757, 412 x 892 and 360 x 708.

On the OnePlus, 23 Dec 23:25 (version 1798064080-adee, 360 wide): Breakfast grows out of its tile and lands exactly, also after three throws; closing 58 to 60 pictures a second; swiping 60 to 67. Faults: skipped pictures at every opening (55 to 59 a second, worst 33 ms; Sleep 46 to 50, worst 92), Your week cut at the right edge, crossing words from Food to Health, a slide back of 85 px on Train, rests halfway through the title. 1798067195-e5c6 (24 Dec 00:06) answers them; tested in a test browser only, the phone run is asked for. Not explained: cards on Food with glass but no words for two pictures, seen once.

Second round, 23 Dec, in a test browser on a computer:
- Every button that changes something pressed, day and evening. Each says what it did, and Undo brings back the same words.
- Every button on the four screens opened and closed, nothing left behind.
- Swipe down, back and X in the middle of a movement, double taps, four tabs in a row.
- Every opening, closing and tab change filmed frame by frame. Once something has landed nothing changes any more, except when Start closes: about 2,000 points at the edge of the words shift a little in the last frame. In the last frame of a few other closings words move by less than half a point of the screen.
- Three phone sizes at rest, day and evening.

**On the OnePlus, 23 Dec evening** (Chrome, versions up to 1798046833-3de2): tab changes 57 to 59 frames a second (first round 48 to 57), Health to Train 52 with one stop of 92 ms, evening Home to Train 59, scrolling not sticky, nothing gets sharper after landing, the light glass clean and easy to read. The faults it found are answered since. 1798048798-9d8b: closing Add food, Breakfast and You clean in 12 of 12 films, 59 to 60 a second, worst frame 34 ms. 1798050807-90ee: 55 to 61 pictures a second, closing worst 27 ms, Home to Train worst 28. It showed seven faults for a few frames each (the gym's floor behind Health's cards, words and pictures crossing in closings). 1798052832-d86f answers them and passed there by day: nothing a person would clearly notice, closing worst 27 ms, the first Home to Health 75 and 58 ms (was 92), Train and Food 25 to 29. The evening look was not rerun.

**Not checked:** Omar's own phone, and no other model has looked at it.

Trap: the soft pictures behind the cards must be loaded before the first card shows, or a card has no glass for a moment.
