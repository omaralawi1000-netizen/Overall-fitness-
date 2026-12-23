# The Food screen

Started 22 Dec 2026, thread "Design the food section". **Picked by Omar on 22 Dec, 14:52: A, "Your day in order".** On 23 Dec, 02:08, Omar said yes to the layout with one card for the next meal ("Yes,
this is actually good"), so there are no new versions of those two. The **moving version** is a private page to try on the phone (below), in its fifth round since 23 Dec, 08:55, no answer to that one yet.
Nothing is in the app: that needs another yes. The logic it stands on is `docs/INVENTORY.md` (PR #196) and `src/food/` (PRs #154, #155). Omar's words in full: `docs/taste-log.md`.
**Since 24 Dec, 00:40, the thread "Pick the best of Train and Food" owns this screen** and starts from the moving page as it is. To change that page: `aven2/food-kit-2026-12-24/`. What breaks if the panel becomes floating cards: `CARDS.md` in the same folder.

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
- **Order:** title, calendar and You as two round buttons; the big number; protein, carbs, fat; "Eaten today" as a row of tiles; one card for the next meal with "Log my usual", "Log something else" and Skip;
  below the edge water, the last 7 days, fibre, sugar, saturated fat, salt, copy the day, a note. Add food and the tab bar float.
- **Which meal** (Claude's rule; Omar asked how it knows): 04:00 to 10:30 breakfast, to 14:30 lunch, to 17:00 snack, then dinner until 04:00. After midnight counts for the evening before. One tap on the name changes it. Voice logging uses the same hours.
- **Position** (412 × 892): number top 131, foot 281; sheet top 304. "Shift the large number a little more on top", "you also have to move the page a little".
- **Scrolled:** the panel rises to the top of the screen in the same movement and fills it. The title and the two buttons stay where they are, and the Add bar says "1210 kcal left".
- **The glass** is made from the place itself, so its colours shine through: "see-through blur", "a little like the one, the light one", "it should be on
  every scene". Light while the sun is above about -3°, dark from blue hour. The same glass on full pages and the slim header. Shared kit: `glass.js`.
- **The place always stays readable:** the title and the two buttons share one ink, dark or white by the sky behind them; the words beside the number choose their own.
- **The usual meal** opens before it is logged: leave a food out or change an amount, for today only; the saved meal never changes. The numbers on top stay what is logged.
- **Add food:** meals he often has at this hour, then single foods with the amount from last time. A whole meal is one tap. Single foods gather in a tray with
  one Log, and meals join the tray once it has something in it. Search, voice, barcode and camera are always there.
- **A day that isn't complete:** a meal with a guess says so in a small second line. Not logged is never zero: the week leaves that day out and says which. A
  forgotten dinner is asked about once, next morning, and can be closed.
- **Over the goal:** a full bar and "129 kcal over", no red, no scolding.
- **Later, one tap away:** a tap on carbs or fat turns the figure on each meal into that one; Undo after every log (8 s); typing grams; one tap to yesterday.

## The moving version (fifth round, 23 Dec, morning)
Private page: https://claude.ai/artifact/9taR9UsELLYFJjKFiG6Lcr. Source: `aven2/food-moving-2026-12-23/` (README first). Made on the loved home's live place, all 13 places, day and night, rain and snow. Apart from the layout, all of it is Claude's proposal.
Glass, sizes, pop-ups, landing and scrolling are shared by all screens: `aven2/shared-glass-2026-12-23/README.md`. Since 23 Dec, 14:04, the thread "Make the whole app feel like one" owns the bars, round buttons, glass and bottom edge. Food keeps its top and bottom as they are until it hands over the new ones.
- **It lands on its own picture** (Omar's "biggest problem", 05:43). The last moving frame and the first still frame are the same, for every opening and closing. What made it hop was never the spring, it was what got switched when the spring was done: text on half a pixel, a copy in another weight, a shadow added at the end. The seven rules are in the shared README.
- **One move for everything that opens.** What you tap is what grows, all four edges on one value, and it goes back the same way: a meal, the next meal, Add food, water, last 7 days. A finger can pull an opened page down, and a move can be turned round half way.
- **Small tools are pop-ups out of their own icon:** camera, barcode, voice, profile, calendar. The page stands still behind them. The picture closes in round the plate, only the plate moves to its place, and on Log the pop-up becomes the meal.
- **Log:** the card for the next meal becomes a tile in "Eaten today", the big number rolls down behind the land, the three bars fill. Undo waits 8 seconds after every change and runs the same way back. After any log the page returns to the top, so the change is seen.
- **The bars are the place's own glass:** no line, no colour of their own, two soft shadows, none between the two bars. The lowest 88 px get softer towards the edge (2, 4, 9, 18 px), and in the gap between the bars the page fades into its own ground, because half a word there looks like a mistake. Nothing lies behind the clock.
- **An opened meal** has picture, name and total side by side. Change an amount and the pieces in the bowl change with it.
- Barcode, camera and voice are samples: a sketch can't use the phone's camera or microphone, and the page says so.
- **Water** is a tile that fills. In **Last 7 days** a finger slides over the days. A day without food says "Not logged" and is left out of the average.
- **It opens at once** (23 Dec, 10:05, found by filming the page from its first paint). Before: a flash of the half-built screen, a brown waiting picture, a dark strip at the bottom and a short black sky, and 9 to 10 seconds on the test computer until everything stood. Now the first paint is the place out of focus, it clears after half a second to a second, and the whole screen stands and can be tapped, on a still picture in the light of the hour. The big number rises when the place comes alive. How: "The first second" in the shared README. Not measured on a phone.
- **Between Food and Home** the old words are gone before the new ones come, and the tab bar stays while the panel passes behind it.
- **Words never cross words.** A word that stays behind is gone before a moving one gets there, a new one comes only where the moving piece has left, and a word and its copy never show at the same time (that looks bold for a moment). Film it frame by frame to see it.
- **A trap:** a box with a mask, a filter, or opacity under 1 round a blurred layer switches the blur off. Fade the layers, never the box.
- **On a short phone** (360 × 708) everything is a little tighter, so the next meal's buttons stand above the floating bars. Try every screen with floating bars at that size.
- Not in it yet: typing to search, other days, just calories, eating out, my meals, notes, moving or copying a meal.
- **Checked** in a browser without a phone: landing frame by frame at 412 × 892, 360 × 708 and in the desktop window; log, undo, skip, change of meal; swipes; less motion; all 13 places at 08, 12, 16 and 22. Claude: 9.
- **The OnePlus has run the first two rounds** and found faults, among them bowls that turned too bright, Log standing still for 70 to 150 ms, and a sentence from the home over "Today". All fixed since. Rounds three and four were never on a phone.
- **Round five on the OnePlus** (23 Dec, about 16:45): it opens in 0.85 to 1.4 seconds without a flash. Still wrong: at the end of an opening Lunch steps 2 pixels, Add food 3 and Breakfast 1; openings run at 45 to 56 pictures a second; Water shows in a strip under "Add to breakfast" while a meal opens. The list: `aven2/oneplus-findings-2026-12-23.md`. Not fixed yet, handed to the new thread.
- **Open:** how it feels in the hand; an outside check (the OpenAI billing is off); a browser without scroll timelines.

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
Shared folder `aven2/food-moving-2026-12-23/`: the moving version, rounds four and five (`aven2/food-moving-2026-12-22/`: rounds one to three). `aven2/shared-glass-2026-12-23/`: the glass all screens share. `aven2/food-day-2026-12-22/`: `day2/` (the finished pictures and what makes them, README first), `bowls/` (the bowl maker, coverage, photo ids),
`glass/`, `higher/`. The three layouts: `aven2/food-options-2026-12-22/`. The first idea, a glass that fills with the day: `aven2/food-bowl-2026-12-22/`.
The moving version has the shared fixes from `aven2/shared-speed-2026-12-22/FIXES-22-DEC.md`.

**Photo credits (Unsplash License):** chicken Natalia Gusakova; minced beef Tomoyo S; rice, oats and beans Łukasz Rawa; green beans I Baihaqi;
potatoes Jossuha Théophile; broccoli Bozhin Karaivanov, Miles Peacock and
Mockup Graphics; banana gabbiistudios; eggs unsplash.com/photos/Ocfa8b8iluQ. Coffee Monaz Hastam; apple Анна Ширяева; cinnamon roll Anhelina Vasylyk; pizza Fernando Andrade;
bar Alex Saks; fries Somia Lone; salad Nikolett Emmert; salmon mxx; cola Mona Jain; juice Glen Carrie; burger Micael Afonso; fried egg Jonathan Cooper; open sandwich Loa Kon;
soup Jametlene Reskp; berries Dare Artworks; blueberries Yura Batiushyn; pasta Divani; noodles Nebular; rye bread Robert Zunikoff; cottage cheese Gennady Zakharin;
whole banana Mockup Graphics; beer Jakub Żerdzicki; fork Sehajpal Singh. Skyr and peanut butter are drawn.
The wood in the camera and barcode samples is from Poly Haven (CC0); the plate and the pack on it are made in Blender. No AI pictures.
