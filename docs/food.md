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
5. **Your own foods, recipes and saved meals**: a later stage, as engine records like everything else you enter.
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
4. Barcode (offline pack first, then online), own foods, recipes, saved meals, refreshing the product pack.

### Harsh score before starting (3 Dec, Claude): 7 of 10
Strong: official measured Danish data instead of numbers typed from memory, everything offline, built on the engine
that already saves on the phone. **Biggest weakness: portions and store products.** DTU gives grams, not "one egg" or
"one slice", so everyday amounts still rest on old Aven's typical sizes; and only 3,660 Danish products have calories in
Open Food Facts, so many Netto, Rema and Lidl own brands won't be found until you scan or add them. Nothing here has run
on the phone yet.
