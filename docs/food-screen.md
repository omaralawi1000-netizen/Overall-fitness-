# The Food screen

Started 22 Dec 2026, thread "Design the food section". **Picked by Omar on 22 Dec, 14:52: A, "Your day in order"**, as still pictures. On 22 Dec at 18:26 Omar gave a free hand
for the evening, so the **moving version** exists as a private page to try on the phone (below). No verdict yet, and nothing is in the app: that needs another yes. The logic it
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

## The moving version (22 Dec, evening)
Private page: https://claude.ai/artifact/9taR9UsELLYFJjKFiG6Lcr. Source: `aven2/food-moving-2026-12-22/` (README first). Made on the loved home's live place, all 13 places, day and night, rain and snow. All of it is Claude's proposal.
- **Log:** the row you tapped becomes the meal in its place, the foods fall into its bowl one kind at a time, the big number rolls down behind the land, the three bars fill. Undo waits 8 seconds after every change and runs the same way back.
- **Scroll:** the place and the number slide away into the slim header; it settles either at rest or fully up, never halfway.
- **One move for everything that opens** (his words, 20:17: "Every animation has to be seamless and connected, like Apple does"). What you tap is what grows: a meal, Add food, the usual dinner, water, last 7 days, barcode, camera, voice. It goes back the same way, a finger can pull an opened page down, and a move can be turned round half way.
- **An opened meal** has no empty top: picture, name and total stand side by side under the slim header. Change an amount and the pieces in the bowl change with it.
- **Barcode, camera, voice** grow out of their own buttons and what they find flies into the bowl. They are samples: a sketch can't use the phone's camera or microphone, and the page says so.
- **Water** and **Last 7 days** are two tiles that open into their own pages. In the week a finger slides over the days. A day without food says "Not logged" and is left out of the average.
- **The bars are clear glass over a soft blur** (third round). Taking the colour down a quarter, the answer to "Is it permanent blue?", made them look gray ("why is the navigation bar gray?"), and the strip of place-coloured glass under them looked blue ("why is it blue under there?"). Now the glass keeps the colour behind it (`blur(12px) saturate(1.2) brightness(1.18)`, 5 to 10% white) and the strip is three layers of blur that grow towards the edge (2, 6, 18 px) with a weak tint of the place, so words stay readable. The same under the title, behind a row that waits above the bars, and at the foot of an opened page.
- **Openings are a drawer** (third round). What stands above the thing you touched goes out over the top edge, what stands below goes out at the bottom, at full strength, and the new page comes to light between them. Fading the day out first left an empty page for a tenth of a second. A page thrown down lands with a small bounce, as the motion guide asks (`aven2/motion-2026-12-22/MOTION.md`).
- **A trap:** a box with a mask, or with opacity under 1, round a blurred layer switches the blur off. Fade the layers, never the box.
- **Add food:** one tap picks a food with the amount from last time, plus and minus change it before you log.
- **The next action is always in reach.** On a short phone (360 × 708, 412 × 780) the usual meal's row would sit under the floating bars, so it waits just above them on its own glass and goes back to its place when you scroll there. After Log it stays 2.6 seconds so the bowl is seen, then the bar shows Undo. Every screen with floating bars should be tried at 360 × 708.
- **After any log** the page returns to the top, so the number change is seen.
- Not in it yet: typing to search, other days, Just calories, Eating out, My meals, notes, moving or copying a meal.
- **Checked** in a browser at 412 × 892, 412 × 780, 384 × 832 and 360 × 708: log, undo, edit, tray, remove, with the sums read back. 360 × 640 works too, but breakfast needs a small scroll there. Reduced motion becomes fades. GPT Astra, blind, on films of it
  before its faults were fixed: looks 8.8, clarity 8.2, motion 8.3. Two of its faults were left on purpose: the coming dinner stands in the list of eaten meals (it is pale and has a Log button), and Undo takes Add food's place for 8 seconds.
- **The OnePlus ran the first version** (22 Dec, 21:05) and showed three faults. The fixes have not been on a phone yet:
  - The bowl turned far too bright a second after opening. The phone's graphics chip dropped the shading. The bowls are now drawn by the processor.
  - Log, Undo, plus and minus stood still for 70 to 150 ms while a bowl was drawn. The drawing now runs beside the page in a worker, and a bowl's falling pieces come as one picture instead of 18.
  - A sentence from the home lay over "Today" for a moment after Log. The home no longer plays anything while Food is open.
- **Second round, checked** in a browser: every button at 412 × 892 and 360 × 708 with the sums read back, closing half way, reduced motion, and every text over the 13 places. GPT Astra, blind, both orders: 8.0 and 8.1 for looks (7.1 and 7.2 before), motion 8.4 (7.0 and 6.9 before).
- **Third round, checked** in a browser: the bottom of the page in all 13 places at 12, 18:30 and 23, every opening and closing, swipes, fast taps, undo, and turning round half way, at 412 × 892 and 360 × 708. All the faults the OnePlus found in the second round are fixed there.
- **Open:** smoothness, blur and touch feel on a phone. The new blur has five more layers than before and has not been measured on one.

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
- **Not checked:** phone text one size larger, anything on a real phone.

## The three layouts he picked from
| | On top | GPT, blind |
|---|---|---|
| **A, your day in order (picked)** | What have I eaten? | 9.0 |
| **B, next meal first** | What do I eat now? | 8.0 |
| **C, numbers first** | How am I doing? | 8.3 |

## Files
Shared folder `aven2/food-moving-2026-12-22/`: the moving version. `aven2/food-day-2026-12-22/`: `day2/` (the finished pictures and what makes them, README first), `bowls/` (the bowl maker, coverage, photo ids),
`glass/`, `higher/`. The three layouts: `aven2/food-options-2026-12-22/`. The first idea, a glass that fills with the day: `aven2/food-bowl-2026-12-22/`.
The moving version has the shared fixes from `aven2/shared-speed-2026-12-22/FIXES-22-DEC.md`.

**Photo credits (Unsplash License):** chicken Natalia Gusakova; minced beef Tomoyo S; rice, oats and beans Łukasz Rawa; green beans I Baihaqi;
potatoes Jossuha Théophile; broccoli Bozhin Karaivanov, Miles Peacock and
Mockup Graphics; banana gabbiistudios; eggs unsplash.com/photos/Ocfa8b8iluQ. Coffee Monaz Hastam; apple Анна Ширяева; cinnamon roll Anhelina Vasylyk; pizza Fernando Andrade;
bar Alex Saks; fries Somia Lone; salad Nikolett Emmert; salmon mxx; cola Mona Jain; juice Glen Carrie; burger Micael Afonso; fried egg Jonathan Cooper; open sandwich Loa Kon;
soup Jametlene Reskp; berries Dare Artworks; blueberries Yura Batiushyn; pasta Divani; noodles Nebular; rye bread Robert Zunikoff; cottage cheese Gennady Zakharin;
whole banana Mockup Graphics; beer Jakub Żerdzicki; fork Sehajpal Singh. Skyr and peanut butter are drawn. No AI pictures.
