# The Food screen

Started 22 Dec 2026, thread "Design the food section". **Picked by Omar on 22 Dec, 14:52: A, "Your day in order"**, as still pictures. Nothing
moves yet and nothing is in the app: the moving version comes after his yes to the finished pictures, the app after another yes. The logic it
stands on is `docs/INVENTORY.md` (PR #196) and `src/food/` (PRs #154, #155). His words in full: `docs/taste-log.md`, 22 Dec.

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

## The picked screen
His words are in quotes. Everything else is Claude's decision, open to his no.
- **Order:** title, calendar and You; the big number; protein, carbs, fat; the meals eaten; his usual next meal with one Log button; below the edge
  water, the last 7 days, fibre, sugar, saturated fat, salt, copy the day, a note. Add food and the tab bar float.
- **Position** (412 × 892): number top 131, foot 281; sheet top 304. "Shift the large number a little more on top", "you also have to move the page a little".
- **Scrolled:** the place and the number leave, a slim header keeps "1210 kcal left".
- **The glass** is made from the place itself, so its colours shine through: "see-through blur", "a little like the one, the light one", "it should be on
  every scene". Light while the sun is above about -3°, dark from blue hour. The same glass on full pages and the slim header. Shared kit: `glass.js`.
- **The place always stays readable:** the title and the two buttons share one ink, dark or white by the sky behind them; the words beside the number choose their own.
- **Your usual meal** sits last, faded with a dashed ring, so it never looks eaten. Tapping it opens the foods in place: leave one out or change an
  amount, for today only; the saved meal never changes. The numbers on top stay what is logged; the paler part of a bar is what this meal would add.
- **Add food:** meals he often has at this hour, then single foods with the amount from last time. A whole meal is one tap. Single foods gather in a tray with
  one Log, and meals join the tray once it has something in it. Search, voice, barcode and camera are always there.
- **A day that isn't complete:** a meal with a guess says so in a small second line. Not logged is never zero: the week leaves that day out and says which. A
  forgotten dinner is asked about once, next morning, and can be closed.
- **Over the goal:** a full bar and "129 kcal over", no red, no scolding.
- **Later, one tap away:** a tap on carbs or fat turns the figure on each meal into that one; Undo after every log (8 s); typing grams; one tap to yesterday.

## Rules for the numbers
- Every food is rounded to a whole number first, then added, so all the sums on a screen can be checked by hand.
- No comma in four digits ("1210"), a comma from 10,000. Limits say "max".
- The pictures use real foods from the app's database. `sums.cjs` reads every number back from the finished page and adds it up; run it before he sees anything.

## Bowls that build themselves
He asked (14:06): "I really like the bowls you've been doing ... But we can't do that for every food, can we?" Then: "something that looks like amazing and not like too hard at the same time."
- Each **kind** of food has one real photo, cut out once (about 80 kinds). The app picks bowl, plate, glass or bread by what it is and lays the pieces by weight. No AI pictures.
- **No photo for it:** an empty plate with a fork, never a wrong food. A meal logged with the camera can show its own photo.
- **How far it goes today** (34 kinds, `kinds.py`): 29% of the 1,390 Danish basic foods and 28% of the 3,660 products. With about 50 more photos: 92% and 76%. That
  counts database rows, not what people eat most. Biggest next: chocolate, cheese, cold cuts, sauce, beef, soda, nuts, jam, wraps, fish.

## How it was checked (22 Dec)
- Text on the glass over all 13 places, day and night: worst 4.5 to 1 (wanted 4.5). Colour bars: worst 2.9 (wanted 3).
- Looked at by eye, English and Danish names. GPT Astra on the finished stills, before its faults were
  fixed: messy day 9, evening 8.5, opened meal 8.5, afternoon 8, morning 8, Add food 7.5, opened dinner 7, scrolled 7. Claude after the fixes: 8.8.
- **Not checked:** phone text one size larger, anything on a real phone, motion.

## The three layouts he picked from
| | On top | GPT, blind |
|---|---|---|
| **A, your day in order (picked)** | What have I eaten? | 9.0 |
| **B, next meal first** | What do I eat now? | 8.0 |
| **C, numbers first** | How am I doing? | 8.3 |

## Files
Shared folder `aven2/food-day-2026-12-22/`: `day2/` (the finished pictures and what makes them, README first), `bowls/` (the bowl maker, coverage, photo ids),
`glass/`, `higher/`. The three layouts: `aven2/food-options-2026-12-22/`. The first idea, a glass that fills with the day: `aven2/food-bowl-2026-12-22/`.
Before the moving version: the fixes in `aven2/shared-speed-2026-12-22/FIXES-22-DEC.md`.

**Photo credits (Unsplash License):** chicken Natalia Gusakova; minced beef Tomoyo S; rice, oats and beans Łukasz Rawa; green beans I Baihaqi;
potatoes Jossuha Théophile; broccoli Bozhin Karaivanov, Miles Peacock and
Mockup Graphics; banana gabbiistudios; eggs unsplash.com/photos/Ocfa8b8iluQ. Coffee Monaz Hastam; apple Анна Ширяева; cinnamon roll Anhelina Vasylyk; pizza Fernando Andrade;
bar Alex Saks; fries Somia Lone; salad Nikolett Emmert; salmon mxx; cola Mona Jain; juice Glen Carrie; burger Micael Afonso; fried egg Jonathan Cooper; open sandwich Loa Kon;
soup Jametlene Reskp; berries Dare Artworks; blueberries Yura Batiushyn; pasta Divani; noodles Nebular; rye bread Robert Zunikoff; cottage cheese Gennady Zakharin;
whole banana Mockup Graphics; beer Jakub Żerdzicki; fork Sehajpal Singh. Skyr and peanut butter are drawn. No AI pictures.
