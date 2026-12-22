# The Food screen

Started 22 Dec 2026, thread "Design the food section". **Nothing here is approved yet**: Omar has three still pictures to pick
from. No animation and no app build before his pick and a second yes. The logic it stands on is `docs/INVENTORY.md` (PR #196) and `src/food/` (PRs #154, #155).

## What he asked for (22 Dec, his words)
- "It has to be ... something you can understand ... a normal person can understand ... a little more normal, like other apps, but of course in a better way."
- "Put the things in front of you." Only the home stays minimal. Floating bars over the scene are fine.
- Pictures first: "you have some pictures to decide from, then we pick and maybe tweak."

## What the best food apps share
Read on 22 Dec 2026 from their App Store pages and pictures (MyFitnessPal 26.50, MacroFactor 5.8, Yazio 26.50, Lifesum 24.2,
Cal AI 26.50, Lose It! 18.6, Cronometer 4.60, fatsecret 11.11). Seen in pictures, not used by hand.
1. The day on top, with a way to other days.
2. One big number: calories left.
3. Protein, carbs and fat in a row, eaten against target.
4. The meals in order, with what was in them, and pictures where they exist.
5. One clear way to add: search, barcode, photo, voice, just the calories.
6. Water, the week and the smaller numbers lower down.

**Lesson of the year:** MyFitnessPal's April 2026 redesign hid the diary behind "View all" and made plain tasks take more taps; users
complained loudly (piunikaweb.com/2026/04/24/myfitnesspal-new-update-complaints). MacroFactor's logger suggests foods by the hour,
remembers the last amount and shows what is left after the plate (macrofactor.com/new-food-logger).

## Where every feature goes (Claude's proposal)
- **Kept:** calories left, protein, carbs, fat; fibre, sugar, saturated fat and salt one tap deeper; four meals with his own names;
  day by day and a calendar; water; last 7 days; search in Danish and English; barcode; photo of a plate or label; voice; just the
  calories; own foods; recipes; saved meals; favourites; copy a meal or a day; fix amount, meal or day; Undo; a note on the day.
- **Better:** his usual meal waits in its place with one Log button. A meal that isn't logged says so, is never zero, and yesterday's
  missing one is asked about once. A portion shows what is left after it. Water is one tap.
- **New:** every meal has a picture put together from the foods in it (real photographs), and the food falls into the bowl on Log. A restaurant
  meal can be a guess with a range. Ideas that fit what is left.
- **Dropped:** burned calories added to the budget (watches guess), fasting timer, badges and streaks, community, food ratings, ready-made
  meal plans, medicine tracking, the heavy-day switch (the Coach does it). Calories that adjust by themselves are for later (his words, 2 Dec).

## The three layouts (stills, 22 Dec)
Same day (1,290 of 2,500 kcal eaten, dinner still to come), same place (barley, noon), same shared parts.

| | On top | Good | Weak | GPT, blind |
|---|---|---|---|---|
| **A, your day in order** | What have I eaten? | Closest to what people know; the whole day on one screen; usual dinner one tap | Water and the week are a short scroll down | 9.0 |
| **B, next meal first** | What do I eat now? | The most beautiful food; fastest for a usual meal | What he ate is small; makes no sense for past days | 8.0 |
| **C, numbers first** | How am I doing? | Most information without scrolling | Meals are one tap away; boxes cover the place | 8.3 |

Claude's pick is A. Scores are GPT Astra (high), blind, on stills, before two last small fixes (the usual dinner moved to the end of the list; the goal
added inside C's ring). In its first look it gave 8.8, 7.9 and 7.2. Not felt on a phone.

**Open for the winner:** "kcal left" is white straight on the sky and too faint at sunset (also over the brightest place at noon; measured 1.5 to 2.5, wanted at least 3); the home's trick of turning
the label dark or light by the sky behind it solves it. Then a full day with long names, an empty day, all 13 places, the Add food sheet, and last the motion.

## Files
Pictures and everything to make them again: shared folder `aven2/food-options-2026-12-22/` (`src/gen.py` builds the three pages from one set of
numbers, `src/bowl.py` and `src/meals.py` make the bowls). The first idea, a glass that fills with the day, is in `aven2/food-bowl-2026-12-22/`.

**Photo credits (Unsplash License):** chicken Natalia Gusakova; minced beef Tomoyo S; rice, oats and beans Łukasz Rawa; green beans I Baihaqi;
potatoes Jossuha Théophile; broccoli Bozhin Karaivanov, Miles Peacock and Mockup Graphics; banana gabbiistudios; eggs unsplash.com/photos/Ocfa8b8iluQ. No AI pictures.
