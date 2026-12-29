# Food: the database, logging and totals (data and logic, no screens)

Started 3 Dec 2026 (thread "Build the food database", step 6 of the plan started early because it needs no look). Code in
`src/food/`, tests in `tests/food/`, build scripts in `tools/food/`. No screens: the look is undecided.

## The plan

### Where the foods come from (all free, no keys, no paid service)
1. **The official Danish food database** (DTU Food, "Fødevaredatabasen", FCDB 6.1, June 2026): 1,390 foods measured or
   calculated by DTU, with Danish and English names, per 100 g. Licence CC BY 4.0: free to use, also in a released app,
   as long as the app credits "DTU Food, The Danish Food Composition Database" (an About line is enough). This replaces
   old Aven's 601 hand-typed "approximate" foods as the base for plain foods (skyr, rugbrød, kyllingebryst, havregryn).
   DTU's main values are used (energy counts alcohol and fibre; for some foods the label values are odd).
2. **Danish products from Open Food Facts** (ODbL): the 3,660 products sold in Denmark with calories, packed by old
   Aven on 12 Oct 2026 (Cheasy, Arla, Lurpak, Kohberg...). They give brands and barcodes offline. Refreshing the pack is a
   later step (the full dump is about 1 GB).
3. **Old Aven's 601 foods**: kept only for what DTU doesn't give: typical portions ("1 egg ~55 g", "1 slice rugbrød"),
   everyday words ("æg", "eggs", "maelk"), and dishes DTU lacks. Their numbers stay labelled approximate.
4. **Online Open Food Facts** for a barcode or product not in the pack (free, needs internet). A later stage.
5. **Your own foods, recipes and saved meals**: engine records (`foodItem`) like everything else you enter (stage 4b).
USDA is dropped: it needs a server and a key, and old Aven never had it live.

### Search: instant and offline
Everything is in the app, so search needs no internet. About 5,000 foods fit in memory; each gets its words folded once
(æ/ø/å, "aa", accents, Danish and English names, brand), and a search scans that index. Measured 3 Dec: the index
takes about 70 ms to build once (done at start-up), then a search takes about 2 ms on the cloud machine; a test fails
above 5 ms. The phone's JavaScript engine is slower, so the aim there is one frame (8 ms at 120 Hz), checked on the
phone once a screen exists. Ranking: your own and recent foods first, then DTU,
then products, then approximate ones; whole-word matches beat partial ones; shorter, plainer names beat long ones.

### Logging
A logged food is the engine's existing `food` record (`docs/engine/DATA-MODEL.md`), written as one action with Undo, so
it saves offline on the phone's SQLite through the shared engine like a set does. Its numbers are copied in when you
log it, so a later database update never changes your history. "200 g skyr og to æg" goes through the existing parser
(`src/engine/parse/food.ts`) and then to the best food for each part. Amounts that are guessed (one banana, two eggs)
are marked as estimates.

A meal is copied with `copyFoods`, a whole day with `copyDay(records, { from, to }, { tz })` (24 Dec): each food keeps its meal and the
time it was eaten, so what is usual for him isn't learned wrong. "That's everything today" is not copied.

Said to the Coach there is no list to pick from, so `src/food/sure.ts` is stricter: the words must be a food's whole name and
not differ much between the foods they could mean; otherwise the Coach asks (`docs/coach/IN-APP.md` "Without a key").

### Goals by date (24 Dec)
A new goal counts from the day it is set. `settings.targets` is the goal of now, `settings.targetsWas` what it was until which
day, and `targetsOn(settings, day)` (`src/engine/target-days.ts`) is the only thing a screen should ask. The day's page, the weekly
review and the Coach's protein days do. Old Aven's own list of calorie goals comes in with the import. The Coach's chart draws today's line.

### Totals
For a day and for each meal: the sums, and for every nutrient whether it's a full total or only "at least" (some food
had no value), whether estimates went in, and whether the day is marked complete. **A logged day is never assumed to
be all you ate** (Omar, 2 Dec: "if I only ate 300 calories... don't automatically assume that this is all what I
ate"). So a total is "logged so far" until the day is marked complete, and averages use complete days only, or say
they're partial. The Coach already follows this rule in `src/coach/facts.ts`; totals live in one place so the app and
the Coach agree.

### Stages (each stops with a short report)
1. Food database + offline search (DTU + products + old portions and words), with tests.
2. Logging: log, change, delete with Undo, from a picked food or from words.
3. Totals for a day, a meal and a week, for the app and the Coach.
4. Barcode (offline pack first, then online), usual foods from the log; then own foods, recipes, saved meals, refreshing the product pack.

### Stage 2 done (3 Dec): logging
`src/food/log.ts`, tests `tests/food/log.test.ts`. Each function returns one engine action for `engine.run()`: log one or
several foods as one Undo, change the amount, meal, day or the food itself, remove with one Undo. Tested on the real
engine: saved, back after closing and reopening, Undo restores the old numbers. Decisions:
- A logged food copies its numbers and keeps `foodRef` (which food it came from), so a later library update never
  rewrites your history, and a change of amount is worked out from the food again.
- Marked as an estimate: a typical portion ("2 æg", "en banan"), any old typed-in food. Not an estimate: grams said,
  a pack's own serving, and millilitres of a drink turned into grams by its density (milk 1.03 g/ml).
- From words: `readFood()` reads "200 g skyr og to æg" with the engine's parser, finds each food, and works out the
  amount. Only parts that are sure are ready to log; the rest come back as "not found", "unsure which" (with choices)
  or "needs grams" (200 ml of leverpostej). Nothing is guessed. Danish plurals and definite forms count ("to bajere").
- A food with no meal goes where the hour puts it, with the Coach's hours (before 10 breakfast, before 14 lunch,
  17 to 22 dinner, else snack).
- Not yet: "toast with butter" in one row is asked about, not split into two foods; a product with no serving size
  ("1 arla skyr") needs grams.

### Stage 3 done (3 Dec): totals
`src/food/totals.ts`, tests `tests/food/totals.test.ts`. For a day: the sums, per meal too, and a status: `empty`
(nothing logged: unknown, never 0 kcal), `partial` (logged so far) or `complete` (marked complete). Per nutrient:
`whole`, `atLeast` (the day is open, or a food had no value for it) or `unknown`. Averages use complete days when there
are 3 or more, otherwise they say they're only what was logged. "Left of a target" is an "at most" while the day is
open. The Coach's fact sheet (`src/coach/facts.ts`) now gets its per-day food totals from here, so the app and the
Coach can't add up differently; its tests and outputs are unchanged.

### Stage 4, first half (3 Dec): barcode, online lookup, your usual foods
- `src/food/online.ts`: a barcode is looked up in the offline pack first, then on Open Food Facts (free, no key).
  Name search online only when you tap "Look online": Danish products first, then anywhere, at most 8 requests a
  minute (their limit is about 10). Crowd data whose calories don't match its own macros is left out. Results say
  plainly: found, not found, busy, or no internet. The fetch is passed in, so tests never touch the network.
- `src/food/recent.ts`: your usual foods come from your own log (no new storage): what you eat often and lately gets a
  search boost, and a product looked up online once can be found again offline, because its numbers are in the log.
- Later: refreshing the product pack from the Open Food Facts dump.

### Stage 4, second half (3 Dec): your own foods, recipes and saved meals
- One new engine record, `foodItem` (agreed with the phone-app thread, which merges it): `own`, `recipe` or `meal`.
  No migration needed; backup, restore and Undo work as for every record. Shape: docs/engine/DATA-MODEL.md.
- `src/food/items.ts`: add, change and remove them; log a saved meal in one go (one Undo); save a logged breakfast as a
  meal. An own food or a recipe becomes a normal library food (`itemFoods`), so search, barcode and logging treat it
  like any other, with a small lead in search. A recipe's numbers per 100 g come from its ingredients and its cooked
  weight; a nutrient one ingredient lacks stays unknown for the dish.
- Old Aven's custom foods, recipes and saved meals now come over on import (`old:foodItem:…` ids, so importing again
  never doubles), and old logged foods that came from one point at the new record. A food with no calories is left
  out and counted, not guessed.

### Outside check (Codex, 3 Dec): five findings, all fixed
Each could log the wrong thing without asking: "3 mandler" became three handfuls; "hakket oksekød 5%" lost the 5 %;
"raw chicken" picked gizzard over heart on a coin toss; a negative amount was accepted when changing an imported food;
baked salmon and cooked brown rice were dropped as "duplicates". Now: counts use the single item, a fat % said picks
the food with that %, two different foods (calories more than 15 % apart) scoring the same are asked about, amounts
must be above 0, and only an old food with exactly an everyday food's name is dropped. Tests: `tests/food/log.test.ts`.

Second Codex pass (4 more, all fixed): a recipe with a typical-size ingredient now logs as an estimate (in grams too);
changing a logged own food to another of its portions works it out from your food, or asks, never scales the old
portion; a scanned product whose numbers don't add up says so (`badData`) instead of being offered; a day marked
complete with nothing logged counts as 0 in averages (an unmarked empty day still counts as unknown).
Third pass (2, fixed): a food rebuilt from your log keeps its "estimate" mark, and correcting a typical portion to a
weighed amount clears it.
Fourth pass (2, fixed): the offline pack now drops the 29 products whose calories contradict their own macros (same
check as online; 3,631 kept), and that check counts alcohol (7 kcal a gram), so whisky and gin are no longer called typos.
Fifth pass (2, fixed): grapes, strawberries, blueberries, peanuts and walnuts got a single-item portion before the
handful ("3 grapes" is 15 g, not 240 g), and a product serving of several pieces keeps its count ("2 slices (114 g)").

### Harsh score before starting (3 Dec, Claude): 7 of 10
Strong: official measured Danish data instead of numbers typed from memory, everything offline, built on the engine
that already saves on the phone. **Biggest weakness: portions and store products.** DTU gives grams, not "one egg" or
"one slice", so everyday amounts still rest on old Aven's typical sizes; and only 3,660 Danish products have calories in
Open Food Facts, so many Netto, Rema and Lidl own brands won't be found until you scan or add them. Nothing here has run
on the phone yet.

### Name search moved to Open Food Facts' search service (22 Dec)
The old address (`world.openfoodfacts.org/cgi/search.pl`) turned searches away with a 503 ("account needed"): 4 of 7
in the first check, 3 of 7 spaced 7 s apart in the second. Their API docs send full-text search to Search-a-licious
(`search.openfoodfacts.org`), which answered every time. Barcodes stay on the product API. Only the typed words and
the generic app name are sent.
- The service doesn't look in the brand when the other words are in the product's name ("cheasy skyr" and "schulstad
  rugbrød" found nothing), so `searchQuery()` also tries each word, and each pair, as the brand. Every typed word is
  quoted, so brackets, colons and "AND" are just text.
- A request gives up after 10 s. Refused (429, 5xx) says busy; a sign-in page or another non-answer says it failed.
- Checked against the real service: skyr, rugbrød, mælk, æg, leverpostej, kærgården, koldskål, brand + food and more.
  Like the old address it doesn't read "rugbrod" as "rugbrød"; the app's own foods (searched first) do.
- Not known: the service states no rate limit, so the old cap of 8 a minute stays. Their docs also ask apps that use
  the API to fill in a short usage form; do that before a release.

## The screens (6 Dec)
Omar, 6 Dec: build the whole app without him correcting each piece, split over threads; "The whole motion is just bad...
very stiff, and it snaps into place." Food is one of those threads. Code `src/native/screens/food/`; what they show is
worked out in `src/food/day.ts` (tests `tests/food/day.test.ts`), so the phone only draws it.
- **The Food tab** (`FoodScreen`): the day's title, the week (a pill slides to the day you pick; a dot is a logged day,
  a coloured dot a complete one), the day's number with its bar and macros, the four meals, and "Add food · Scan" by the
  thumb. Swipe the day sideways for another day: it follows the finger, rubber-bands past today, and the next day glides
  in from the side it should. Tap a food to change it, swipe it left to remove it; every change shows Undo.
- **Honest numbers** (his 2 Dec rule): a day with nothing logged says "Nothing logged yet" and shows a dash, never
  0 kcal. While the day is open the number is "≥", the line says "Logged so far", and what's left is "Up to … left".
  "That's everything I ate" marks the day complete (one Undo); then the numbers are whole. A food without a value for a
  macro makes that macro "≥" even on a complete day. Estimated foods show "≈".
  A day with nothing logged can be marked "I ate nothing this day"; only then is it a real zero (and counts in averages).
- **Adding** (`AddFood`, one sheet that follows the finger and leaves at its speed): search (offline, instant; your
  usual foods first, each with a "+" that logs what you had last time), several foods typed at once ("200 g skyr og
  2 æg") read into a card that logs the sure ones and asks about the rest, Open Food Facts when the offline list has
  nothing, barcode (offline pack and your foods first, then online; not found or bad numbers offers "add it as your own
  food" with the barcode filled in), your own foods (edit from their amount page), recipes (ingredients, servings, cooked
  weight) and saved meals (save from a meal's menu, log in one tap).
- **The amount dial** (`Dial`): a ruler under a fixed mark. It follows the finger, keeps going when flicked, lands on a
  whole step where iOS would land the flick, and rubber-bands past its ends. The big number is written on the UI thread,
  so it counts with the finger. Grams count in fives, portions in halves; switching from "2 eggs" to grams keeps 110 g.
- **Motion rules kept**: only transform, opacity and colour animate; numbers roll on a spring instead of being replaced;
  the calorie bar's colour follows its value (calm, warm near the goal, clear once over); every tap is `Press`.
- **The look is not food's own**: the tab sits in the shell's `Screen` (large title, cards, backdrop), adding opens in
  the shell's `ModalSheet`, Undo is the shell's toast, and colours and type come from `ui/theme.ts` through
  `screens/food/look.ts` (which only adds the meter colours and the macro dots). Nothing here is approved.
- **Motion judge round (6 Dec), fixed**: a flicked dial now coasts (decay) and then settles on a step instead of lunging
  to a projected spot; the finger owns the dial while it touches it, and a bare tap settles it. A day swipe can be caught
  mid-flight, swaps as soon as the old day is off screen and hands its speed to the new one. Going back a page in the add
  sheet slides the right way. Rubber-band releases carry the slowed speed, chip text fades its colour, the week pill
  jumps (not slides) when the week changes, and the dial reports at most every 40 ms. Kept for the phone to judge: the
  spring that moves meal rows when one is added or removed.
- **Credit**: the page ends with "Food data: DTU Food · Open Food Facts contributors"; the full lines (`FOOD_CREDITS`)
  belong in the app's About too.
- Fixed on the way (found by rendering it): "200 g ris" and "250 g pasta" logged the raw food, about three times the
  calories of cooked. A food that comes raw and cooked is now asked about unless the words say which (`log.ts`).
- Known gaps: "en banan" and "a banana" aren't read as words by the shared parser (the search still finds banana); a
  food logged without grams from an old import can't be changed on the dial (it says so); the Coach can't yet open
  this tab on a meal (the shell's `openFood(meal)` passes `startMeal`).

### Harsh score (6 Dec, Claude): 7 of 10
Seen working end to end in a phone-width browser (logging, removing with Undo, swiping days, the dial, words, own food,
recipe, meal menu). **Biggest weakness: nothing has been felt on his phone.** The dial and the swipes are the parts
that decide whether it feels alive or stiff, and only the S26 at 120 Hz can say. The look waits for the shared style.
