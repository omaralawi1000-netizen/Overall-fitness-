# Train and Food: handover to the session that polishes the whole app

24 Dec 2026, 03:05. Both LOOKS are settled by Omar. Neither is a yes to the app, and nobody has moved or tapped these versions yet.

- **Food**, 02:55: "The food, yeah, it looks fine. It still needs a lot of polishing... that comes at the last, when you need the polishing of the whole app, like making all of the widgets look the same, like the same glass, the same tint... The look is fine... we have this settled now."
- **Train**, 02:57, after pictures 2 and 3 of round three: "Yes, this is settled... some of it needs a lot of polishing."

After his yes on Train, two things were still made better: the wrestling room (a real mat instead of a flat oval) and the light cards (less white). Picture 2 with both was sent to him at 03:01, he has not said anything about it. The pictures he saw are in `round-3/shown-to-omar-0255/`.

All files: shared folder `aven2/train-food-pick-2026-12-24/`.

## 1. Which files are the look

| | Look | Made with |
|---|---|---|
| Train | `round-3/2-the-gym-changes-with-the-day.jpg`, `1`, `3`, and `stills/` | `round-3/make/week.html` + `week.js` |
| Train on a small phone | `round-3/5-small-phone.jpg` | the same page at 360 x 708 |
| Food | `round-2/5-food-for-omar.jpg` (the three he saw), `round-2/3-food.jpg` | `round-2/make/food.html` + `food-lay.js` |

Round one, and Train's pictures in round two, are history. How each Train screen works is in `round-3/README.md`.

The liked moving pages stay as they are. Never publish over them. Their code is where the movement comes from:
- Train `UtxGFjQ8bBKS5NBU2n4geE`, code in `aven2/train-switch-2026-12-23/`
- Food `9taR9UsELLYFJjKFiG6Lcr`, code in `aven2/food-kit-2026-12-24/` (its `CARDS.md` says what breaks when the panel becomes cards)

## 2. What is only a picture

Everything in rounds two and three. No button works, the numbers are examples, nothing ran on a phone.

- **Rooms that exist:** push by day and night, legs by day, pull by day, wrestle at night, rest in late sun. Missing: the other lights for legs, pull, wrestle and rest. The scene draws them: `round-3/make/room-kit.zip`, `day.sh <name> <day> <day|night|dusk> 2 22 '<settings>'` (settings per room in `fin2.sh`, `fin3.sh`, `fin4.sh`), 1 to 3 minutes a room on 4 cores. `pip install bpy` is enough.
- **Each room is in layers**, so only the equipment and the word have to move: `round-3/make/layers/` (floor, word, front) and `make/place/` (window, sill, racks). `roomday.py` puts them together with the right colours.
- **Not drawn, Train:** a past day when tapped (the "done" card with See workout), what comes on a pull up in the new layout, the opened workout, the Adjust pop-up, another week.
- **Not drawn, Food:** an empty morning ("Nothing yet", 2500 left), after dinner (four meals, "Today is logged", 598 left).

## 3. What has to move, and how

His words decide the first three. The rest is Claude's plan, not seen by him.

1. **The way in from Home stays exactly as it is** (24 Dec: "very smooth animation when you go to train"). Then the cards float up one after another.
2. **The gym changes with the day** ("Yes, the gym should change with the day. Of course it should"). Swipe sideways or tap a day. The window, the walls and the days stand still. The equipment and the word go out with the finger and the next day's come in, the equipment a little faster than the word because it is nearer. The card's words change once the old ones are gone. It must follow the finger and be able to turn back halfway.
3. **Food: the calories shrink up beside Today** on a swipe up. "The sleep section, when I scroll up, it smoothly... shrinks, you know, the calorie level up besides the today, and that's very good here also with the food." Take it from Health's page (`aven2/health-moving-2026-12-23/`, `topWay` and `gapAt` in `src/health.js`). The number no longer goes into Add food.
4. **PUSH on a swipe up:** open. There is no rule from Home to take over: Home is settled without one. Decide it together with Home's number in this session (`aven2/home-back-2026-12-24/HANDOVER.md`, section 2).
5. **Pull up on Train:** Start stays under the thumb; strength, muscles and last workouts come from under it. A card's edge should show there, so he knows there is more.
6. **The card opens the whole workout** by growing out of where it lies, an exercise grows out of its box, Adjust is a small pop-up.
7. **"Do legs today":** the two days change places in the row, the title turns to Today, the glass button becomes the filled Start.
8. **The last moving picture is the resting picture.** Nothing is switched when it lands. That was his biggest complaint about Food.

## 4. To fix in the polish

- **One glass.** Train by day: blur 9 and the matrix in `week.js`. Night: blur 26, saturate .45, brightness .62, rgba(56,76,138,.23). Food's night cards are a little bluer: give them Train's.
- **Train by day is a touch warm** since the wood shows through. He has turned beige down before, so look at that first beside Home.
- **Food's breakfast card is empty on the right.** Idea: 553 kcal and the protein there, right aligned.
- **Food on a small phone:** the big number is missing, and the chosen tab sits between Food and Health.
- **Food at the very bottom:** the Dinner card and "Skip" stand under the round buttons. Let the pull rest where no card is behind them.
- **Train on a small phone:** the mat and shoes are mostly behind the card.
- **Food's hops on the OnePlus** (Lunch 2 px, Add food 3, Breakfast 1): `aven2/oneplus-findings-2026-12-23.md`.

## 5. Rules for both

Seven days as round figures: filled = the day you look at, ring = today when you look at another, tick = logged, rest gets no tick. One filled button on a screen. Blue only when a weight goes up. No people in the rooms. No colour in the glass, and the soft fade only under the navigation bar. Round buttons 36 from the top, 8 apart, first letter 26 from the left, cards end at 730 of 892.

## 6. How he logs food (answered 24 Dec, 03:00)

"Sometimes tap my usual meal if that's what I ate. Say it out loud, like 500 grams of skyr, 200 grams of blueberries or something like that. And sometimes also take a photo."

So all three, depending on the day, and Food stays as drawn: "Log my usual" is the big button, and the microphone and the camera are always in sight in Add food. What he says out loud comes with grams, several foods in one sentence.
