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
  Name search online only when the offline search has nothing: Danish products first, then anywhere, at most 8 a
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
