# Aven 2 design rules

**Status, 22 Dec 2026: the home look has his heart, the build has not had his yes.** On the moving sketch "your day
rises and sets" he said (22 Dec, 00:56): "Holy shit, that's fucking amazing. I mean, if you can make it even better, you
can do that, but fucking good work." It is the first home look he loves. So: keep it, only improve it, never redesign it.
What he saw is a sketch in a browser; it goes into the app only after his yes to a build on his phone.
- The page: https://claude.ai/artifact/RJukdxnd4ptUntokHuyULk. The exact version, frozen, with its source:
  `aven2/home-rises-LOVED-2026-12-22/` in the shared folder (never change it).
- **Section 0 is the look he loved, with the values read out of its code. Where an older section says something else,
  section 0 wins** (sections 1 to 14 come from the December plan and were never approved as a look; their logic for
  which story shows, section 9.3, still holds).
- The Coach's own look is his to start later ("I want to wait for the coach because I want to have something special for
  the coach", 22 Dec 00:57). The Coach button and ask bar below are placeholders: don't develop them, and leave room for
  the Coach on every screen.

His tests for every element, in his words (6 Dec):
- "Use logic. Make sense of it. It has to be beautiful and also make sense on the screen and the motion seamless."
- "If there's text, it has to give a meaning. It has to be beautiful and to be supposed to be there."
- "Some tabs should not be at 12 AM. They should just disappear on their own." and later "I didn't mean everything
  should disappear. There still could be something."
- "some information, but also I want to keep it clean"; "a brief on my day, at the top left"; "The navbar needs also
  buttons."

History: concept 11 "Home" and 12 "Tabs" (https://claude.ai/artifact/UDBjibwVqZHXYET7NV2UmQ, shared folder
`aven2/home-concepts-2026-12-06/`) set the first bar and the number behind the skyline; the audit of 11 is
`docs/research/home-11-audit-2026-12-06.md`. The home plan page is https://claude.ai/artifact/RSAW5Xn9xrQ2iAK5cDTqHs
(frames in `aven2/home-plan-2026-12-06/`).

## 0. The look he loved

### 0.1 What makes it work (carry these to every screen)
1. **The place is real and it carries the screen.** One live picture, full bleed, with the true sun for the hour. There
   is no panel, card or tint between him and it. Everything else is small, or is part of the scene.
2. **One big thing, made of the scene's own light.** The number is not on top of the picture. It stands in it: the land
   covers its foot, haze softens it, the sun wraps round it, still water mirrors it, clouds clear behind it. It is the
   only big thing on the screen.
3. **One moment at a time.** One line (why), one number (how much), one pill (what to do). To see more he moves in time;
   nothing is added to the screen.
4. **Motion means something.** Dragging sideways moves the day: the sun, the light, the shadows and the hour. The number
   sets like the sun and the next one rises. No motion is decoration, and nothing snaps.
5. **It answers his hand in the world, not only in the control.** A finger on the water leaves rings. A pressed button
   sends a ring out from itself. Glass lights up under the finger.
6. **Very little text, in whole sentences, that says something he didn't know.** No labels like "Insight", no chips.
7. **Glass only where he taps:** the pill, the bar, the Coach. Words and numbers never sit in a box.

**For the workout screen:** 2, 4, 5, 6 and 7 are the family likeness, not the layout. It gets its own lifting-first
screen: one big thing in the same tall digits, the same glass and springs, the same place and light so it is one world.
What it does not need to copy: the five moments, the swipe through the day, the line at the top left.

### 0.2 Type
- **Words: Geist.** The line 23/28, weight 500, −.018em, balanced over at most 2 lines, 318 wide. Date 14, weight 600.
  Pill title 16/20, 600. Pill second line 13.5/17, 500. Button 16, 600. Tab and Coach labels 11/13, 500 (600 when
  chosen). A tab's title 34/38, 500, −.025em. Tabular figures wherever a number can change.
- **The number: tall digits, cut from Roboto Flex** (opsz 144, YTFI 788, so the figures are taller than a normal face
  allows). Three cuts keep the same height whatever the length: 1 or 2 digits wdth 72, wght 400; 3 digits wdth 58, 400;
  hours and minutes wdth 49, 390. Height (cap) = 26 % of the screen, at most 62 % of its width: about 218 on a 384 × 832
  screen. Letter gap 1.2 % of the size. This replaces the thin 150 to 168 Geist number of section 5.
- **Hours and minutes** are never "7:40", which reads as a clock. They are "7ʰ40 min": a small raised h (14 % of the
  digit height, at most 27, Geist 500) close to the hours and a wider gap after it.
- **The unit** stands at the number's top right, 13 px away: unit 27/27, weight 500; under it the label, 14/17, at most
  two short lines ("rows, / 8 reps", "protein / left today").

### 0.3 Colour and ink
- No accent colour anywhere. Colour comes only from the place.
- Day ink `#0f1b38`, second `rgba(15,27,56,.76)`, no shadow. Night ink `#f6f8ff`, second `rgba(242,246,255,.88)`, with a
  soft shadow `0 1px 14px rgba(8,16,40,.30)`; over busy ground `0 0 3px rgba(8,16,40,.5), 0 1px 12px rgba(8,16,40,.5)`.
- The switch follows the light behind the words (dark ink from the sun about 5° up), and crossfades in 0.45 s. It does
  not switch while haze passes in a flight.
- **The number is always light:** white by day, warm white `(1, .955, .89)` at golden hour, cool white `(.90, .93, 1)` with
  a faint glow at night. So white reads by day, the sky behind it is a deeper blue there, as through a polarising filter,
  with a very wide soft edge (never a visible patch), and the clouds drift out of it.
- Main button: day `#14244a` with white text; night white with `#0f1b38`. Quiet button (Undo, Finish too early): ink at
  10 % by day, white at 16 % at night.

### 0.4 Glass (one liquid material)
- Light glass by day, smoked blue glass after dusk; it turns with the ink (spring 0.5).
- Blurs the live scene 9 px in the middle and 3 px at the rim. The outer 15 px bend the picture in (refraction, 30 px at
  the very edge), which is what makes it read as glass and not as a grey box.
- Day: the blurred picture, saturation × 1.25, mixed 46 % (over light) to 68 % (over dark land) with `(.955, .975, 1)`.
  Night: mixed 40 to 70 % with `(.05, .075, .175)`, plus a trace of light. Never flat, never grey-black.
- Rim: 1.5 px, lit from the side the sun is on, strongest where it faces the light. The pill's rim is strong (.62), the
  bar's and Coach's quiet (.13): one bright glass thing at a time. Shadow: soft, 22 px, 7 px down, 10 % by day and 20 %
  at night.
- Under a finger it glows (a 62 px pool of light at the thumb) and swells 1.5 to 2.5 px.
- Glass appears by condensing: it clears in whole, starting 9 px small. It never slides in as a box.

### 0.5 Layout (384 × 832)
- Text starts at 24 from the left. Date at the top (20 under the status bar), the line right under it. You: a plain
  glyph top right, 48 touch area.
- Pill: 14 from both sides, 64 high, corners 32, 12 above the bar. Its button is 50 high, at least 84 wide.
- Bar: 14 from the left, 60 high, 14 above the bottom inset, four tabs with icon and word (Home, Train, Food, Health).
  Coach: its own 60 circle, 14 from the right, 10 from the bar.
- Five small dots over the pill are the day's moments; the chosen one is a short bar.
- The number's left edge is 24. Its base line belongs to each place (0.7).

### 0.6 Motion
Everything that moves is a spring (critically damped unless named), read at its live value, so it can be caught and
turned round at any moment. Seconds = the spring's response.

| What | Value |
|---|---|
| Moving through the day after a drag | 0.52, keeps the finger's speed; a flick goes at most 2 moments; the drag is 1:1 over 74 % of the width (at most 320 px) per moment |
| The day by a tap on a dot, or back to now | 0.6 |
| Ends of the day | give a little (42 %, then less), then hold |
| Number rising the first time / after a flight | 1.0 / 0.95; sinking 0.6 |
| Digits | set and rise one after another: each starts a little later (30 % spread over the number). Outgoing first digit first, incoming the same way. A changed value moves only the digits that differ, 0.62 |
| Words changing hands between moments | 0.30, halfway, so there is always something to read; they drift 16 px with the finger |
| New words in place | word by word, 32 ms apart, 420 ms, from 5 px blur and 5 px down, `cubic-bezier(.2,.7,.2,1)`; the old line fades in 160 ms |
| Pill content changing | old lifts 7 px and fades in 180 ms, new rises 7 px in 300 ms |
| Press | down 0.16, back 0.34; buttons scale to .955 in 120 ms |
| Tapping the button that does the thing | the pill gives a small push (spring 0.34, damping 0.55) and one ring runs out over the water |
| Chosen tab | a lens slides under it: 0.36, damping 0.86, stretching a little with speed |
| Another tab | the place frosts (up to 26 px blur) 0.45, the number sinks 0.6; back: 0.8 |
| Coach (placeholder) | bar shrinks to a Home button while Coach stretches to an ask bar: 0.44 / 0.38 out, 0.38 / 0.42 back. Near each other the two glasses join like drops and let go |
| Haptics | 5 ms passing a moment, 8 undo, 12 log, 14 start, 20 finish |
| Doing nothing for 20 s | it drifts back to now, 0.8 |

- **Opening (3.4 s, once):** the light runs from the morning (or from when he last looked) to now, slow while the sun is
  low, quick through the flat of the day, with a long soft landing. The number is up within the first second. The hour
  runs in the corner where the date will stand. Line, unit and glass come at 66 %, when the light has reached now,
  because they are about now. A touch makes it six times as fast. Coming back within 25 minutes shows no opening.
- **Finishing a workout** flies to the next place in 3.4 s: the number sinks, haze passes, the new land is there, and the
  number rises with what he just did. The pill stays the whole way.
- **Rings on water:** a ring where he touches, a wake where he draws, a wider one from the button; gone after 4 s.
- **Reduced motion:** no opening, no sliding digits, no drift: the same states crossfade; rings at a third.
- Every screen refresh while something moves, 60 a second at rest.

### 0.7 The number in each place
One placement per place, never per value (9.6.6 still holds). Behind the land where the skyline carries it, in front
elsewhere (his pick, 9 Dec). The base line stands so that the land covers a little of the feet and never a digit's
shape. Only open, still water mirrors the number (the salt flat); where land fills the water its reflection would be
scraps that read as dirt, so the water there mirrors the clean sky. Sun and moon keep their real height and hour and
step aside from the number and its label.

### 0.8 Words
- The line says why, or something he didn't know: "You slept an hour longer than usual.", "Have lunch and you're ready
  for Pull at 15:20.", "Rows are ready to go up. Last time was 62 kg."
- The pill names the real thing with what it saves ("Chicken and rice / 54 g protein"), and its button is one verb: Log,
  Start, Finish, Set, Undo. When it is done, the pill says it ("Logged") with Undo for 8 s, then what comes next with its
  time.
- Behind him a moment is told in the past, ahead of him as the plan. The date stands for now; elsewhere the hour and how
  far away it is ("12:00 3 h ago").

### 0.9 What to check before any screen in this look is shown
- No word appears about "now" while the light is still elsewhere. No scraps of the number in water or behind leaves. No
  rim bright enough to pull the eye from the one big thing. Nothing in a box that isn't tappable. Every number adds up
  through the whole day, also after midnight.
- Open on his phone: smoothness at 120 Hz, banding in the night sky, touch feel. It has only been seen in a browser.

## 1. The idea
His place is the screen. On the home, one story at a time is told by at most three things: a line at the top left (the
why), one number standing in the place behind the skyline, and one pill at the bottom (the thing to do). Each comes only
with a reason and leaves on its own. The bar and the Coach button stay. Every other tab sits on the same place, blurred,
so the app is always one world.

## 2. The place on every screen
- **Home:** the place is sharp, full screen, live (sky, light, weather follow the real clock and his location). Places is
  on by default. Below the horizon it melts into a progressive frost in its own colours, starting just above the pill
  (lower when there is no pill). The foreground cutout sits above the number so the number stands behind the skyline.
- **Every other tab, the Coach and sheets:** the same place at the same moment, blurred 12 px (saturate 1.15, just soft
  enough that the horizon still reads as a silhouette) with a tint by part of the day: day `rgba(214,230,238,.34)`, dusk
  `rgba(30,26,60,.52)`, night `rgba(6,10,28,.46)`. Never a different picture, never a flat colour.
- **Workout:** the same blurred place (its own lifting-first layout comes later, on the same ground).
- Calm zones stay free on Home: nothing in the top 30 % except the date and the line, nothing in the bottom 22 % except
  the pill and the bar.

## 3. Glass follows the light (Omar chose this, 6 Dec 20:37)
*The values that count are in 0.4. The table is the December plan's flat version, for tabs whose glass can't read the live scene.*

One material that follows the place's light: light frost with dark ink by day, smoked glass with white ink after dusk.
Each has a 1 px light top edge, a hairline rim and a soft shadow. No solid fills, no outlines, no grain.

| | Day | Dusk and night |
|---|---|---|
| Pill (the one thing to do; casts the only real shadow) | `rgba(250,251,253,.66)`, blur 24, saturate 1.08, brightness 1.06 | `rgba(16,20,42,.44)`, blur 24, saturate 1.2 |
| Bar and Coach button (one step quieter) | `.58` of the same | `.34` of the same |
| Selected tab | `rgba(13,26,44,.12)` | `rgba(255,255,255,.14)` |
| Ink on the glass | `#0d1a2c`, secondary `rgba(13,26,44,.82)` | `#fff`, secondary `rgba(255,255,255,.80)` |
| Button | `#0d1a2c` with white text | `#fff` with `#0d1a2c` text |

The switch follows the wallpaper's measured contrast (`window.__ink`), not a clock rule, and crossfades over 0.6 s.
Everything floating over the live place blurs live. A group that scrolls on a tab's already-blurred, still background
uses the same fill without live blur. Battery saver or reduced transparency: the same fill at +.16 opacity, no blur.

## 4. Ink (text colour)
- Over the place: dark ink `#0d1a2c` by day, white after dusk, picked by real contrast behind the text (`window.__ink`). The number and its label follow 9.6 (the label's dark ink is `#02050b`).
  Secondary over the place: `rgba(13,26,44,.80)` / `rgba(255,255,255,.86)`, with a soft glow of the opposite colour.
- On glass: the glass's own ink (section 3).
- Every text passes 4.5:1 (3:1 at 24 px and up), measured on the frames.
- **The only colour is the place's.** No accent colours, no green ticks or red warnings. Good and bad are said in words.
  A colour is added only with a reason written here.

## 5. Type: one scale, Geist
*Home sizes and the number: 0.2 wins. The rest of the table is for the other tabs until they are drawn in this look.*

Tabular numbers everywhere a number can change.

| Role | Size / line | Weight |
|---|---|---|
| The number (Home) | 150 to 168 | Geist ExtraLight (230 on the page; 200 file, check on phone) |
| Units of the number (kg, g, h, m) | 17 % of the number, top-aligned, small gap | 420 |
| Total number (a tab's one figure) | 40 / 1.0 | 300 Light |
| The line (Home) | 26 / 1.17, −.022em | 380 |
| Page title | 32 / 1.05, −.025em | 400 |
| Pill title | 17 | 500 |
| Number label, button | 15.5 | 500 / 550 |
| Pill subtitle, date line | 14 | 400 / 500 |
| Row title | 15.5 | 500 |
| Tab label, Coach label | 12 | 550 |

No serif, no spaced capitals, no bold page titles.

## 6. Space, size, corners
*Home: 0.5 wins (14 at the sides, pill 64, bar 60).*

- Side margin 16. Text that starts the screen (date line, the line, page title) sits at 24.
- Touch: 48 dp at the smallest for anything tappable (the line, the number with its label, You, each tab, Coach, every
  button). The pill's button is 46 high inside a 66 high pill, so its hit area is the full pill height.
- Corners are half the height: buttons 23, pill 33, bar and Coach 31, groups 26, totals 28.
- Screens leave room so the last thing scrolls clear above the bar and the pill.

## 7. The bar (one shape)
*Sizes: 0.5 wins. The rules about what is in it hold.*

- An inset glass pill, 62 high, 16 from the left, 88 from the right, 28 above the bottom edge. Four tabs with icon and
  12 px label: **Home, Train, Food, Health**. It stays at every hour.
- Beside it a separate 62 px glass circle: **Coach** (waveform icon and the word). It opens the Coach on top of any
  screen, with the home's line as context when there is one.
- **You** (profile, goals, units, backup, settings) is a plain glyph at the top right, no glass disc, 48 dp touch area.
- Nothing else is a bar. A running workout is the pill, 16 above the bar, never edge to edge, never a second bar. At most
  two floating things at the bottom: the pill and the bar.

## 8. Buttons (one set)
- **Primary:** the glass's button colour (section 3), 46 high, 15.5 px, soft shadow. One per screen at most, and it
  lives in the pill when there is one. Its label is one verb: Log, Start, Done, Skip, Open.
- **Icon button:** 44 glass circle inside 48 dp (add to a meal, close).
- **Text action:** 15 px medium, only inside sheets for "Undo" and "Cancel".
No outlined, tinted or coloured buttons, and no chips on the home.

## 9. Home
**What it is for:** one look tells him what matters now and lets him do it. Then it gets out of the way of his place.
The rules below are code: `src/home/story.ts` picks the story, `tests/home/story.test.ts` replays a normal Thursday and
the ways a day goes differently, in English and Danish. When this section and the code disagree, fix both in one change.

### 9.1 Always there
The place, the date line ("Thursday 10 Dec", top left at 24), You (top right), the bar and the Coach button. The place's
name is not in the date line; it shows once, in the line, the day a workout flies him there.

### 9.2 Three slots, filled by one story at a time
*In the loved look the label stands at the number's top right (0.2), and he can swipe to the day's other moments (0.6); now is always where it opens.*

- **The line** (under the date): at most two lines, one sentence or one " | " break per line, at most 44 characters per
  line in English and in Danish. It says the why: something no other slot says. Times and time spans may be in it ("Pull at 15:20",
  "in 3 hours"); amounts (grams, kilos) never are: they belong to the number. Tapping it opens the Coach with that line as context, to answer, argue or undo.
- **The number** (left-aligned at 16, its foot behind the skyline, at most about 20 % of its height hidden): the one
  number of the story, from real data only, with a 15.5 px label above it in the form "subject · fact" ("rows · target
  for 8 reps", "protein today · goal 160 g", "until your alarm · 06:30") ending in a small chevron. The Places page draws
  it (`window.__num`), so it stays locked to the skyline through drift, zoom and flights. Its ink and, only where
  needed, a veil of the place itself follow the picture behind its strokes (9.6). It is one button (label and value read together); tapping opens its tab.
- **The pill** (16 from both sides, 106 above the bottom, 66 high): the one thing to do now. The title names the thing,
  the subtitle shows exactly what the button saves ("1 wrap · 42 g protein"), the button is one verb.

The three slots answer one question and never repeat each other. Two moments are summaries by design: the morning
(the day ahead, a short night, breakfast) and the day's close (bed, tomorrow, the day's total). A slot with no reason
stays empty and closes up; a story with nothing in any slot doesn't win.

### 9.3 Which story shows (decided in code, never by the AI)
The app picks the story from his data. The Coach model may reword the line within its limits when online; it never
picks the story, invents a number or adds a slot. Every line has a written template in English and Danish, so the home
works offline and without an AI key. The first story in this list that applies wins.

| # | Story | When | Line | Number | Pill |
|---|---|---|---|---|---|
| 0 | First open | no data at all | "Tell the Coach what you / ate or trained today." (tap opens the Coach) | none | none |
| 1 | Workout running | started, not finished (a lifting session left running yields at bedtime; a practice keeps End) | none | none | working: "Rows · 64 kg × 8" / "Set 3 of 4" / **Done**; resting: "Rest 1:12" / "Next: Rows · 64 kg × 8" / **Skip**; no tick for 45 min: "Pull is paused" / **Open**; wrestling or any timed practice: "Wrestling" / "In progress · 40 min" / **End** |
| 2 | Just trained | 90 min after it ends, once, only with something to say, never over a session due now | the arrival ("You made it to City Bay."), if it flew him | the key lift against its target, or a new best | none |
| 3 | Start window | 30 min before a session until 2 h after; with two due, the on-time one | the target's reason ("You had reps left / on rows last week.") | the key lift's target | the session / **Start** |
| 4 | After bedtime | bedtime until he wakes | the next fixed point ("Work at 07:00.", "Work on Monday at 07:00."), else the next session, else "No plans saved for Friday." | time until his phone's alarm, if set | none |
| 5 | Morning | waking until the first fixed point, at most 3 h | the day ("Work in 20 min. Pull at 15:20.", "Rest day."), or only a saved plan change ("Pull is one set shorter today.") | sleep, only when 1 h+ under his usual over 7+ nights | breakfast, if due |
| 6 | Meal not logged | 45 min after a usual meal, nothing logged or answered | "Did you eat lunch? Pull is at 15:20." | none | his usual meal / **Log** |
| 7 | Behind | after 18:00, at least one meal logged, earlier meals settled with known amounts, logged + usual meals to come miss the goal by 5 g or more | how to close it ("Dinner and a skyr / get you there.", "A skyr gets you there."); when nothing closes it, "Dinner alone won't / close it today." once, then the evening goes on | protein left now, "goal 160 g" | the next usual meal when it is due, or the extra that closes it |
| 8 | Meal now | a usual meal's time ±45 min, not logged | why now ("Pull is in 3 hours. / Good time for lunch.", "This dinner gets you / to your protein goal.") or none | none | his usual meal / **Log** |
| 9 | Before training | up to 3 h before, but only after work or class ends | as 3 | as 3 | as 3 |
| 10 | Session missed | 2 h past its time, not started | "No Pull logged yet." (before 21:00) / "No Pull logged today." (once): no log is not proof it didn't happen | none | **Start** before 21:00 (Train has Log, Move and Skip), then none |
| 11 | Day closes | 90 min before bedtime | "Bed by 23:30. Work at 07:00." | the day's protein, once, only if every usual meal is logged or skipped | none |
| 12 | Coach notice | a quiet moment, at most one a day, once | the notice | the number it is about, if one | none |
| 13 | Quiet | nothing above | the nearest thing ahead ("Class at 13:00.", "Legs on Saturday at 11:00.", "Rest day." first only when today has no session at all); with nothing planned, "Anything planned today?" once; then one true thing (below) | protein logged today, in that fallback | none |

Rules behind the table:
- **Real data only.** A missing meal is never counted as zero; the line asks. A meal is settled when it is logged, skipped,
  or eaten with an unknown amount ("not sure how much" in the meal sheet); an unknown amount stops any gap or total for
  that day. A day with a gap gets no total.
- **Usual meal** = one he confirmed, or logged at least 4 times at that hour in 14 days. Anything less gets no one-tap guess.
  On his data (14 Dec, `src/home/real.ts`): the same food in the same meal within an hour of its usual time on 4 of the
  last 14 days, and only one with a protein value, since the pill says what Log saves. The clock wraps at midnight
  (23:50 and 00:10 are one habit). Before his day-start hour the home makes no goal claim: the total still belongs to the
  day before.
- **Behind needs his usual meals.** Without them a meal he didn't log can't be told from one he didn't eat, so story 7
  makes no gap claim (14 Dec, missing data is not truth). A usual meal just after midnight, before his day-start hour,
  counts in today's protein still to come, even when this morning's one is logged.
- **Sessions with no time.** His plan has days, not hours, so a planned workout or sport day has no time and none is
  invented: it is never "due" by the clock; on its day it offers **Start** (opening Train) from 05:00 to 21:00 after
  meals and timed sessions (Start writes it, below), is named "Pull today." before 05:00, says "No Pull logged today." once after 21:00, and reads
  "Legs tomorrow." / "Legs on Saturday." ahead. A rotation names only today's. Until sleep, wake, alarm and fixed
  points have a source, stories 4, 5 and 11 don't show on his data.
- **A button says what its tap does** (14 Dec, phone test). On his data the home writes four things itself, each as the
  same engine action Train or Food writes, with its own Undo for 4 s on the pill: **Start** (today's planned workout,
  from its routine), **Done** (the set it showed, with the numbers it showed, resuming a paused workout as Train does),
  **Skip** (the rest it showed) and **Log** (his usual meal copied as he last logged it, on the day that meal counts on).
  Every other pill (a sport day, End, a paused workout) only opens Train or Food, so its button reads **Open** / **Åbn**.
- **Start brings the workout up** (14 Dec, phone test: the home's Undo was out of reach behind the workout). The reason
  to press Start is to train, so it opens the workout as Train's Start does, and its Undo travels with it: the note
  above everything says "Started Push · Undo" for its usual time. Done, Skip and Log keep the person on the home, with
  Undo on the pill. Start waits for writes still on their way (an Undo bringing a thrown-away workout back) before it
  decides, so two workouts are never open.
- **Two things never overlap.** Every note the home raises (an Undo, a failed save, "Workout thrown away") stands 8 dp
  above the pill, and above a minimised workout's bar when it shows; with no pill it sits in its usual place.
- **A press is decided at the press.** It reads his records as they are then, never what the pill showed a minute ago.
  It writes nothing when its thing has already happened (the set ticked in Train, the meal logged in Food, a second tap)
  or no longer fits (the rest ended, the day turned, another workout is open, a weighed lift with no load known yet);
  the tap then opens the screen instead, unless this home did it a moment ago (a double tap does nothing, it never
  jumps away from the Undo). A press taken back in Train or Food is free to press again.
  One press is one engine write, so a killed app leaves it whole or not at all; a write that fails is said with Try
  again; an Undo the engine can't take back is said, never silent. Everything is on the phone, so being offline changes
  nothing.
- **Nothing empty is drawn.** A pill line with nothing true to say is left out, not drawn blank: a routine with no
  exercises shows its name alone; a meal with no portion shows its protein alone; a workout with a blank name is
  "Workout" / "Træning".
- **Meal windows:** due from 45 min before to 45 min after its time; "not logged" from then until the next meal's window
  or 3 h; every food prompt ends at bedtime. "Answered" (other food, skipped) settles a meal like a log.
- **Training first:** the start window beats meal prompts. The before-training story waits until work or class is over
  (fixed points marked busy); a meal line may still name the session, because it is the meal's reason.
- **Sessions** are picked per story from the ones whose window applies, so a missed morning lift never hides evening
  wrestling. Wrestling or anything without a key lift has no number and runs as a timed practice (no sets, no rest, no
  pause guess). A workout left running yields to the night and waits in Train. A plan change shows only once
  the training engine has saved it, never as a guess. A moved or cancelled session drops out and the next one shows.
- **Shown once** means once per visit: a story is marked seen after 1.5 s in the foreground, keeps showing for the rest
  of that visit (no flicker while he looks), and doesn't come back on the next visit. A newly due session, bedtime, a
  cancelled session, corrected data or anything he does ends that hold at once. Coach notices keep two facts: this
  notice was delivered, and today's one notice is used.
- **Never empty** (his 6 Dec "There still could be something... Use logic, bro."). After bedtime the bar and one useful
  thing stay. With nothing planned, the home asks once, then says one true thing from what it knows (14 Dec): the protein
  he logged today ("protein logged today · goal 160 g", only when every amount today is known), else his last workout
  ("Last workout: Pull, 3 days ago."), else "Tell the Coach what you ate or trained today." Nothing is guessed.
- **Buttons are bound to what they showed.** Each pill carries the exact command for one occurrence (this day's lunch
  with its portion, set 3 with its load, the rest after set 2, a session id). The app commits it once under its own
  transaction id and Undo reverses that transaction, never a fresh look-up. Loads keep their decimal (62.5 kg).
- **Clocks:** plans are wall-clock times; rest, inactivity and the alarm countdown come from an elapsed clock (the alarm
  is passed as its display time plus minutes left), so a clock change never bends them. Waking is the first unlock after his night's sleep, whatever the hour (early shifts).
- **Meal pills:** tapping the title opens a small sheet: something else, skipped, not sure how much.
- **Wording:** sentences, not labels; never "you should". The number has a spoken label for TalkBack ("5 hours 50 minutes
  until your alarm at 06:30").

- **Ink** is measured separately for the line, the number (9.6) and the glass, with hysteresis so a passing cloud doesn't
  make it flicker. The bar and the pill sit on Android's real insets (gesture bar or three buttons).

### 9.4 Motion (his "the motion seamless")
*Values: 0.6 wins. What each change means, below, still holds.*

Springs are `calm` (0.38 s, no overshoot) unless named. Everything can be caught mid-motion; nothing restarts from zero.
- **A story changes:** the old line lifts 6 px and fades; the new line rises 8 px into place. A slot that stays the same
  doesn't move.
- **The number** rises from behind the skyline and leaves by sinking behind it. A changed value rolls only the digits
  that changed.
- **The pill** arrives from 12 px lower with a fade and morphs in place when its content changes.
- **Log or Done** commits at once. The label blurs across to "Logged" (or the rest timer) with Undo attached on the
  pill; Undo never blocks the timer. The pill is held as a short-lived state tied to that one command, while the story
  underneath already moved on; after 4 s a logged meal pill slides down behind the bar while its tab icon ticks once. A
  second tap does nothing, Undo reverses that command only, and a newly due workout replaces the held pill at once.
- **Tapping the number** opens its tab out of the number; **tapping the line** opens the Coach out of the line (it
  becomes the first message). Android's predictive back runs the same motion in reverse, following the finger.
- **A workout ends:** the UI fades out (0.25 s), the place melts to the next one in 1.5 s under one continuous sky (same
  clock, same light, only the land changes), then the result number rises behind the new skyline and the line fades in.
  Opening the app in the middle of that lands on the finished state; nothing replays.
- **Press:** 0.97 on the next frame, back in 150 ms.
- **Reduced motion:** every move becomes a crossfade with the same end state; the number appears in place.

### 9.5 Sizes that can't break
- Largest system text: the line scales up to 1.3×, the layout is measured at both ends of the font range, and a line
  that would pass two lines drops its last sentence (each template puts the point first). The number never scales.
- Danish lines obey the same limits (checked in `tests/home/story.test.ts`).

### 9.6 The number stays readable over every place (decided 9 Dec, checked on real stills and swept on the PC)
The digits (150-168 dp, Geist ExtraLight) and their 15.5 dp label sit straight on the live photo, with the land's
cutout in front of the digits' foot. No box, panel or blur behind them, ever: the place is his.
1. **What is measured:** only the picture that touches the text, with the ink hidden. For each digit, and for each
   word of the label, the pixels within 3 dp of its visible strokes (above the land's cutout: the hidden foot, the
   land and the margin never count). Contrast is WCAG relative luminance in linear sRGB. Within a glyph the worst 5 %
   decide (white ink: the 95th percentile of luminance; navy: the 5th), and the weakest glyph decides for the whole:
   one digit crossing a trunk is enough to act. A decimal point and a unit ("h", "kg") are glyphs of their own: "62.5"
   must not read as "625". A label word is over **smooth sky** when, after a flat gradient fitted across its own
   background is taken away, the 95th and 5th percentiles of what is left (luminance + 0.05) are within 1.35× of each
   other: a plain gradient is smooth, only real texture is not.
2. **Targets:** pass at digits 3:1 and label 4.5:1 (WCAG large and normal text), everywhere; aim at 3.3 and 4.8, so a
   PC-to-phone difference never drops a pass. Inks are solid, never see-through: digits navy `#0d1a2c` or white; the
   label's dark ink is a deeper navy, `#02050b`. Over an even sky, navy `#0d1a2c` and white both give only about 4.2:1
   where the sky's luminance is near 0.2 (twilight; a whole June night in Aarhus), which no veil can fix without
   showing; with `#02050b` the better of the two label inks gives at least 4.52:1 on any even sky. At 15.5 dp the
   difference from `#0d1a2c` doesn't show.
3. **Ink**, in tiers: first one ink that passes digits and label within the caps (4); only if neither does, a split
   that passes. Within a tier: no veil first, then the least veil (digits first, then label), then an ink that reaches
   the aim over one that reaches only the pass. So the label takes the other ink only when neither ink passes both.
   That happens where the sky behind the label, higher up, sits on the other side of luminance 0.18 from the sky
   behind the digits: at dusk navy digits under a white label (alpine lake at dusk), on a bright night white digits
   under a navy label (barley field at night). The split is a fallback, never a style: whenever one ink passes both,
   one ink. The held inks stay while they reach the aims with no more veil than the other needs + 0.10 (so a cloud
   doesn't flip them); a pass always beats holding. An ink switches as a cut, with its veil already at strength, never
   a crossfade (a navy-to-white fade passes through grey).
4. **Veil, only for a glyph whose ink still misses its aim:** the place itself, toned in linear light under that
   glyph's strokes only. Each digit and each label word has its own strength, so one word over a bright patch doesn't
   veil the rest. Navy lifts the place (screen toward white, 90 %), white deepens it (multiply, so the hue stays the
   place's). Shape: the glyph's strokes grown 9 dp then Gaussian-blurred σ 9 dp for a digit; grown 5 dp, σ 4 dp for a
   label word. Strength, in steps of 0.02: the least that reaches the aim; if the cap allows only the pass, the least
   that reaches the pass; otherwise the glyph fails (8). The cap is 0.40 over textured ground (trunks, cloud edges,
   city), where a veil hides in the texture, and **0.06 for a label word over smooth sky**, where more shows as a pale
   strip (the sweep's 7,620 checks). Where veils overlap they combine by the larger, never the sum, and the glyphs are
   scored on the final picture; the 0.06 cap holds for whatever veil ends up under a smooth word. So a word's veil
   never reaches its neighbour: it fades to nothing across the gap, reaching zero at the gap's middle (beech forest:
   "your" over trunks takes its 0.3 while "alarm" beside it over the mist stays clean). This replaces the build's
   fixed glow and its near halo.
5. **Small lights stay clear of the text.** The page draws its moon, stars and moving lights at least 12 dp clear of
   the text's box (digits, unit and label, gaps included), measured from the light's edge: the moon moves along its
   own height to the side with more free sky, 24 dp clear of the chevron, and stays there for that place and hour; no
   star is drawn in the box. That also stops a star in the gap of "5 h 50" reading as a decimal point. A light baked
   into the photo is handled by its glyph's own veil (4). Debounce only while the current inks and veils still pass: a
   better choice must hold 2 s before it replaces a passing one, but a failing reading is corrected on the next frame.
   While the place drifts, a read checks the ground the strokes will cross before the next read (the strokes swept
   over that 0.25 s), so a bright edge can't slip in between reads.
6. **Each place has one placement, decided once, never per value.** A number that sits behind the land on Monday and
   in front of it on Tuesday in the same place doesn't make sense, so the PC decides each place's placement ahead of
   time, over every value the stories can show (every glyph layout and the longest value of each story, EN and DA, so
   the Danish comma too), both phone widths (360 and 412 dp), the whole drift range and font scale 1.0 and 1.3.
   **Behind** (the depth): the foot sinks 0.18 of the digits' height behind the skyline; where the land rises higher,
   the place gets one lift in whole dp, the largest any of those values needs, so that no glyph loses more than 20 %
   of its height, no identifying stroke is hidden (the bottom turn of 2, 3, 5, 6, 8, 9 and 0, the tail of g) and a
   decimal point or comma clears the land by 2 dp. The lift is at most 0.30 of the digits' height (then the digits
   stand on the land); it is the same for every value, so the number's height in a place never changes. **In front**:
   if any of those values needs more, the place's number always stands in front of its land, its foot where the sink
   would put it (0.18 below the skyline) and drawn over the land, as among the beech trunks: the land is the place's
   backdrop, and readability over it follows 1-4 like any textured ground. **Split** (Faroe only, if it holds): in
   front of the cliff, foot behind the near land below it, kept only if the place's mask separates the two for every
   value at both widths; otherwise in front. The table of places and their placement is part of the check (8) and is
   redone when a place's photo or mask changes. A raised point and a smaller number were weighed and not taken (a
   raised point reads as a multiplication dot or a Danish thousands mark), and the number never changes size, in any
   place.
7. **When it is read:** once a second while the place is still, four times a second while it drifts or zooms, and at
   once on a scene change, a flight's landing (the number is hidden during the flight), a new value or label, and a
   font-scale change.
8. **The check.** The PC renders all 13 places through the real page every 10 minutes of a December day and a June
   day, at the drift's two ends and its middle, with every distinct glyph layout and the longest value of every story,
   at font scale 1.0 and 1.3. A defect: a glyph under its pass; a veil above 0.40; a label-word veil above 0.06 over
   smooth sky; a glyph more than 20 % hidden; a hidden decimal point; a place whose placement changes with the value;
   a run of stroke one stroke-width long whose own background is under the pass (not used to choose the ink, but every
   one gets a recorded look, and it blocks release if it costs a digit, the point, a unit or a label character). It
   runs on the round-2 build with the real cutouts, then densely around ink switches, lifts and the worst twilight
   frames, at both width extremes and with the drift's interior, not only its ends; it records the worst frame for
   each kind of defect. It ships at zero defects. Then the same ink-hidden crops are read on the S26 and compared, and
   he looks at it in motion on the worst five frames: weakest stroke, most visible veil, an ink switch, a split ink.
9. **Measured.** Round 1 (21 stills of 6 places, 07:00 to 23:30, "2140", "5 h 50", "62.5"): all pass with one ink; the
   sweep then found 0 below the pass in 134,784 checks but three kinds of defect: the twilight label strip, a light
   behind one glyph, and the Faroe cliff. Round 2 (the same stills, "2140", "5 h 50", "102.5"): all 63 pass at the
   full 4.5; label-word veils over smooth sky at most 0.06; 11 to 15 of 21 need no veil; the most veil is 0.32, over
   the beech trunks; two split inks (alpine lake at dusk, barley field at night, where "rows" over the Milky Way's
   glow still takes a 0.22 lift: the one frame to watch on the phone). Twilight barley (a still graded to the 07:50
   sky): navy throughout, the label at 4.50 with 0.12 on the digits only, against a 0.20 strip under round 1. Moon
   behind "06:30": round 1 gives navy with a 0.36 glow; kept clear, white with no veil.
10. **Why the first build failed:** it scored the worst 15 % of the whole box around the text, which took in the land
    in front of the foot, the city's lights and the glow margin.
11. **The light is the real sun's.** In Aarhus on 10 Dec the sun is 1.5° up at 15:20 and sets at 15:37; civil dusk
    (−6°) is about 16:30. So 15:20 is a low-sun day and 16:25 dusk; `src/home/story.ts` has no light in it.
12. **Judged:** GPT (blind): round 1 7.3 rule / 8.2 look, round 2 8.1 / 8.6; after the sweep, round 3 7.6 / 8.5 (it
    rejected a lowered label pass and pointed to a deeper navy), round 4 8.4 / 8.7; its last points are folded in. Not
    9 until the round-2 sweep shows zero defects and he sees it on the S26 in motion: "rows" over the night barley's
    glow, the 4.50 twilight label, Faroe's number standing in front of the cliff and barley's "102.5" standing on its
    land (both decided after the round-2 build found 6 unmeetable as first written). Tools and frames:
    `aven2/home-plan-2026-12-06/readability/` (`render4.py`, round 1; `round2/render6.py`, round 2, is the check in
    Python the PC ports).

## 10. Tabs (Train, Food, Health, You, the Coach)
- **Top:** date or context line (13) and a large page title (32) at the top left in the clear band; the you button at the
  top right. When content scrolls under it, the title moves into a 52 px quiet-glass top bar with live blur, centred,
  17 px. Never a solid band, never content reading through.
- **Body:** the thing to do now comes before history: the pill first when it is the point of the tab (Train), or
  right after the tab's one total (Food's kcal left, Health's last night); then labelled groups. Every tab that has a next
  step for this hour shows it as the pill (Health at night: "Bed by 23:30 / Remind me"). A group is the bar's glass weight with rows; rows are at least 54 high with a hairline between them
  (`rgba(255,255,255,.10)`); title left, value right.
- The live workout shows in one place only: the pill above the bar. Train never adds its own "back to your workout" card.

### 10.1 Health, with the Coach in it (look: his yes 23 Dec 17:18, the first two blocks with a date of 23 Dec; the rest is history)
Omar, 22 Dec 14:58, on the three layouts before it (list, tiles, bar): no pick, leans to tiles, the list "too cluttered". And the main point: the
Coach has to be "very, very relevant" here. Open Health and it "summarizes the whole thing, how it's been"; open sleep, "a short message for me";
open fitness, "how my cardio have been and what I've been doing"; "recommendations and concise things".
Pictures, source, every message and the function behind it: `aven2/health-coach-2026-12-22/` in the shared folder (second round, 18:45; the first is in
`round-1/`). A sister of Food, Train and You: one number standing in the place, the sheet from 304 of 892, the same glass, the same bars.

**22 Dec, 21:00: the layout below, polished, waits for his word** (`aven2/health-polished-2026-12-22/`). He called it better than the three
that came after it (20:49; his words and the scores in `taste-log.md`). What the polish adds:
- Every widget has its own small picture on its floor: a line for heart and weight, figures for cardio, the hours of the day for steps.
- Nothing is shown twice on the first screen, and every number says what it means in a few words ("Usually 56 after wrestling"). A number that is still
  growing is held against the same time of day ("Usually 2900 by now"), never against a whole day.
- The week is two rows: how he slept, what he trained. A night without data says "No record".
- Tapping a widget opens a full screen, not a pop-up. Later the widget grows into that screen without a cut ("seamless"); no motion before his yes to the layout.

**Inside a widget** (`aven2/health-inside-2-2026-12-22/`; he found the big place there "a lot of wasted space", 21:06. Redrawn after Gemini Neon and
Codex looked at it, sent 21:51. The strip is Claude's and Codex's pick, Gemini wants no wallpaper; open)
- A thin strip of the place (to 140 of 892) with the title, then the number on the glass, the Coach's short message, the first picture. Swiping up slides the
  place away and the number moves into the header ("7 h 40 last night"). Tall land stands lower in the strip, so the title reads against sky.
- **No floating bar inside.** A thing to do stands where its reason is, as a row: dashed ring, name, one filled button ("In bed by 23:00 tonight / Remind me"
  under the early nights, "Easy cardio? / Pick a day" under the sessions). A dashed ring is a suggestion, a filled one is done, as on Food and Train.
- **Order**, what he came for first: Sleep = when you slept (7 nights), early nights, last night's stages. Heart = 14 nights, month by month, in training.
  Weight = the curve to the goal, strength, then rows for food, body fat, waist. Steps = the day adding up against a usual day of the same name, last 7 days,
  month by month. Cardio = the sessions, week by week, how hard. Last row on each: everything ("All nights"). Heart and Steps have no plus: only the watch writes them.
- **A row stays only if it tells him something he can use.** Out for that reason: sleep against lifts without a finding, two bars for one difference,
  a fitness number, weekends against weekdays, a usual day as its own chart.
- **Windows:** "Last 7 days" for training and steps is the seven full days before today, as on Train. Sleep and heart show the last seven nights, last night
  included. Weeks are Train's weeks; the running one says "so far". Gains in strength are at the same reps.
- **Say what was measured, not why:** "in bed early, and slept an hour more than usual", not "an early night gave you an hour". A guess about time says "at this pace".
- **Heart rate in training shows only when there is one.** Without it, Cardio keeps minutes and how hard he said it was, and Heart ends at the months.
  He does not wear the watch when he wrestles (22:55), so no wrestling heart rate on any page, and no minutes split into easy, moderate and hard.
- **A morning without a night:** the last recorded night stands there in grey with its day ("night to Wednesday"), the message says last night wasn't recorded,
  and the row under it asks "When did you sleep? A rough guess is fine". On the main screen Sleep becomes a widget and weight takes the place.
- **Wrestling is typed** (his idea, 22:55; the numbers are the coordinator's and Claude's): about 30 minutes after practice one reminder asks how long
  and how hard, in three words (Easy, Normal, Hard; 1 to 10 was too much for him, 23:38); the next morning one tap: fresh, a bit tired, very tired. Skipping is fine and never counts as easy or fresh. Half an hour is
  better than right away, and it holds up less well for grappling than for striking ([combat sports, a conference paper](https://www.atlantis-press.com/article/125991672.pdf));
  10 minutes gave the same answer in eight boxers ([JSSM 2014](https://jssm.org/jssm-13-59.xml-Fulltext)). Three words fit `Activity.intensity` as it is (1 to 3); only the tiredness next day still needs a place.
- Idea, not drawn (Codex and Gemini): one mark in the day for sick, sore or away, so an odd week explains itself on every page.

**Every widget opens a full page with all the watch's data (drawn 24 Dec, still pictures, HE HAS NOT SEEN THEM; they wait for Health's turn. For what opens they win over the blocks below)**
His words, 23 Dec 23:47: "Movement, very good. But you fucked up the widgets when you open them. The things disappear ... There's a fuck ton of data ... So a little pop-up is not worth it ... I want to be able to see the data when I want to. Of course, it needs to look good and organized ... the animations can be a lot better when you pop up the thing." 23:50: "the workouts I made, and what should be essential in the health." Pictures, code, tools: `aven2/health-pages-2026-12-24/`. What is in Health and where is Claude's pick.
- **First screen as he said yes to it.** One pull up: Workouts (the last three, each opens), Recovery, Weight. A second: "All your data", five lines and the way to the rest. Cardio and "Last 7 days" are gone as widgets; Workouts and Steps say it.
- **A page is always read the same way:** name, graph, one number, what it means against usual, then cards. Night or Day, Week, Month, Year in a bar at the bottom with the Coach beside it. A page without those choices has only the X. Every night, day, workout and kind of data opens too.
- **Only what the watch passes on** (`docs/research/watch-data-2026-12-22.md`). All your data ends with what stays in Samsung Health. Steps, distance and calories are per day, never per hour. No recovery score. A missing night is an empty place, never zero.
- **Nothing disappears:** what a widget shows stands on its page too, and moves there itself. The code measures the places on the real page, so page and movement cannot drift apart.
- **The name stands still, the page moves under it** and fades out there, and so do the X and the bar. Buttons lie over the page in the drawing order, or their blur blurs nothing.
- **Lists:** what it is on the left, the number on the right. Past bars in the page's own colour, softer; today in full, also when today is only a stump. "Stronger colour is newer" on the body, because darker is wrong in the evening. A night has the name of the day he woke up. One usual night (6 h 45) and one newest pulse everywhere.
- **A line chart has a smallest height,** so one percent of blood oxygen never looks like a fall.
- **To fix when Health goes on** (the coordinator looked, 24 Dec 00:28): "Fitness 47.9" has to say what it measures (VO2 max) and whether it is good; rows under a page's name must be gone before they reach its letters.
- **Nothing he liked may get lost.** Cardio and "Last 7 days" were in the pull up of the look he said yes to. Say so when he gets the pictures; if he misses them they come back.
- **On hold:** the growing from widget to page. Written, not looked at. **Weakest:** pictures only, not on a phone, no outside check. Claude: 9.

**It moves (made 23 Dec, evening; the LOOK has his yes; the pull up "Movement, very good", 23:47; the opened cards are OUT, see the block above; nothing goes into the app before he says so)**
His words, 17:18, on the pictures of 14:55: "Yes, it looks good. It looks fine. Of course, it needs some polish ... you have double checked that everything is seamless? Like when I pull up the widgets ... or tap ... The clock is shrinks and stretches and everything like that into its place ... it's very good. It can always use some polish. This is two scenes anyway, only." Page: https://claude.ai/artifact/RsJejAJciCDNixfvoaYCdN (private). Source, tools, pictures and every value: `aven2/health-moving-2026-12-23/`.
- **One picture, worked out new every time.** Place, number and glass are drawn together from a few springs, so the last moving picture is the resting one. Nothing is switched when it lands.
- **The number shrinks by the same share with every point of the pull.** Top at power 2.3, the room over the Sleep widget grows with the square (`topWay`, `gapAt`). Before that it lost half its height in the last 13 points, and that read as two numbers.
- **The dark colour by day fills the digits from the top down, only as far as the finger has pulled** (36 to 17 high, in the forest 64 to 30). No timed flip, so it can never blink on a slow pull. In the evening everything stays white.
- **The ending is one line under the title, without glass** ("7 h 40 asleep", "Asleep by 23:00 tonight"). Claude's pick; `docs/BUTTONS.md` planned a small piece of glass round it. Phones narrower than 412 or shorter than 800 get the same screen a little smaller, so no card runs through the line.
- **Tap:** a widget grows from where it lies, its words go straight from their closed place to their open one, in the same order. X, a pull down, a tap beside it or the phone's back button closes it. Only Sleep fills the screen. A tap on the big number opens Sleep. What the big number says must also stand on the page that covers it: opened Sleep says "7 h 40" by day too.
- **Words may come later than the line, never earlier.** "Asleep by" fades in over 0.4 s once the digits stand still; within 60 ms it read as a jerk. On the way down it goes first.
- **Under the navigation bar words end at once** (13 points), and only the widget's own soft colour glows through the bar's glass. Half-readable words between the tab names look like a fault.
- **Every digit stays readable.** Land may cover the feet, not the lower half of two digits: the island is framed so its mountain stands beside them.
- **Glass:** the shared one, version 3 (`aven2/one-glass-2026-12-23/`), with Health's soft colours on it. A colour takes the place's colour away where it stands, so two colours never make mud. The light edge is about half as bright as the shared one (.34), because he disliked borders on Health. The forest by day keeps light glass and dark words, as in the picture he said yes to. Weight is a soft mint, no longer turquoise.
- **A mark means what stands beside it.** The red dot in Heart is the lowest of the night, so it only comes with "49 at 03:45" when the widget opens; beside "57 bpm" it read as 57.
- **The same night, the same words as on Home:** "55 min more than usual".
- **Checked on a computer:** slow, fast, flicked, too far, down: the same resting numbers every time; 13 places day and evening; 15 situations from real use. On the OnePlus (the version before these last fixes): 20 swipes without a stop, 60 a second, no flash and no jump on landing. **Weakest:** no outside check; Heart, Steps, Cardio and Weight open as cards, not full pages. Claude: look 9, movement 9.

**Room to breathe, the number fully behind the land, and one line on a swipe up (drawn 23 Dec, sent 14:55; HIS YES TO THE LOOK 17:18, not to the app; it wins over the blocks below where they differ)**
His words, 14:03: "there's a lot of wasted space ... can be shifted a little upwards, like with the widgets and the clock and everything." 14:30, on the answer to that: "doesn't really look right. Maybe it still needs some space ... there can be a little waste of space, a little. It just needs to look good." 14:31: "When you swipe up, the big number becomes a small number ... some of them are not all in the background. It's not fully in the background of objects." 14:34: "when I swipe up, would I want still to see the message, or is that still useful?" Stills only. Every position, value, picture and source: `aven2/health-look-3-2026-12-23/`. The glass is the one below, unchanged; he said nothing about it.
- **One height in every place, day and evening** (points on 412 x 892): sentence to 140, about 56 of air, number from 196, widgets from 420, ending 12 above the bar. Three rows at rest: Sleep, Heart, the one thing for now with Steps. **One swipe** (260 up, nothing changes size) brings "Last 7 days", Cardio and Weight.
- **What stands in front covers the number cleanly.** Trace the land's edge in the picture that is really shown; the place's own mask lay up to 15 pixels beside the cliff at another crop, so the number was cut in empty sky. Feet always hidden, the two dots of a clock both clear of the land, never half. **In the forest** the number stands between two trunks with none behind it, the first digit goes a little behind the left one.
- **Swipe up: the number becomes one short line under the title,** "7 h 40 asleep" or "Asleep by 23:00 tonight", on the spot of the Coach's sentence, which fades. The same digits all the way: they lose their stretched shape while they shrink. Claude's pick after drawing three: a small tall number looks thin beside the title, and nothing at all loses the one thing that says when to be asleep. Agreed since (15:03): in every screen title and words end together in one small piece of glass, "Health asleep by 23:00", because on a small phone a card runs through the bare line (`docs/BUTTONS.md`, PR 210). Home owns the movement.
- **The number always fills the same room,** 240 wide in the middle; of five cuts of the same digits the one that fills it best is used, so 7 40 and 23:00 are equally tall. On a day without a sentence it starts higher, the widgets never move.
- **Checked:** forest, mountains, coast and desert, day and evening, with and without a sentence, eight numbers, small words in widgets at least 4.5, beside Home and Food. **Weakest:** the swipe can't be felt in a still. Never on a phone, no outside check. Claude: 9.
- Buttons at the top and the bottom edge come from the shared set for the whole app.

**Blur you can see, the soft colours back, the number in the middle (drawn 23 Dec, sent 08:26, NO VERDICT ON THE GLASS YET; positions and the two stops are replaced by the block above)**
His words, 05:56: "I can't really see the blur, and you removed the gradients." 05:59: "7 hours 40. Why is it like not in the middle? Maybe behind, a little behind the trees. Some of the numbers ... the forest evening one, 23. The same situation here." Stills only. Pictures, source, masks and values: `aven2/health-look-2026-12-23/`.
- **Glass:** one real blur of what is behind the widget (13 by day, 14 in the evening, on a 412 wide screen), mixed with white by day and deep blue in the evening. How much is mixed in follows the wide neighbourhood, not the point itself, so dark ground is lifted while trunks and mountains stay visible as big soft shapes. Those shapes are made a little stronger, never weaker.
- **Colour:** a light shade of the widget's own colour, as light as the glass itself, strongest at the icon and fading right and down. A faint rest stays all over; without it the far end turns gray or khaki. "Last 7 days" has its three colours under its three numbers. Weight's green-blue, the orange of "How tired are you?" and the week's three colours are Claude's pick.
- **No border, no glow.** One wide soft shadow and one thin line of light on the top edge.
- **The big number:** its digits stand in the middle of the screen. The first swipe keeps them there, smaller; the second puts the small number in line with the title. The feet go 5 behind the Sleep widget, never stop just above it.
- **Behind the trees:** one slim tree stands in front of the first digit, as dark as the big tree beside it, with a soft shade on the digit. If what covers a number is pale, the cut looks like a mistake. A tree covers a whole stroke or nothing, only on digits with an open left side (7, 4, 1, 2, 3), and the right end stays clear.
- **The forest is framed 1.12 closer,** so the clearing is wider and the number can be bigger. Home does the same.
- **Checked:** ten numbers from 1:57 to 22:15; every small word at least 4.7 against the worst 2 percent behind it, the 22 point numbers at least 4.3; beside Home in the forest and the mountains. **Weakest:** never on a phone, no outside check (OpenAI billing is off). Coast and desert still have the number to the left. Claude: 9.

**Clear flat glass, from Home's (drawn 23 Dec, sent 05:47. NOT APPROVED, 05:56: "I can't really see the blur, and you removed the gradients." To fix: blur that is clearly visible, and the soft colour by each icon back, still without borders or a glow. It wins over the blocks below)**
His words on the thick glass, 05:34: "You can see it yourself. It doesn't really look that good. Maybe because I said to make it like 3D ... Looks awful." Stills only. Pictures, source and values: `aven2/health-now-first-2026-12-22/clear-glass/`.
- **Glass:** a true, wide blur of the place (15 by day, 18 in the evening, on a 412 wide screen), then one calm tone. By day it is lifted to pale blue-white (0.79 to 1.0 in lightness) with the colour of that place's sky mixed in; brown and orange from the ground are taken out. **The forest by day has no added blue** (sent 05:49): neutral white, blur 11, every widget equally light whatever the ground does (`even` in `glass.py`), and the trunks show through as softer and darker bands. In the evening it is deep blue and the light parts of the place still show. No glow inside, no corner colour, no line round it: one hair of light along the top edge.
- **Depth comes from the shadow only:** one soft shadow (16 down, 36 soft, 20 % by day; 12, 32, 26 % in the evening) plus a very small close one by day. Buttons inside a widget lie flat. "3D" from him means depth, never a glow.
- **The place is framed as on Home.** The forest is not moved up any more: that filled the lower half with dark leaves, which is what turned the glass muddy. Natural misty colours by day; in the evening Home's blue, as in the test app since ea0ef80.
- **The big number** starts at 24, in line with the title, in the forest too. Its feet are tucked 7 behind the Sleep widget (Home's evening does the same). In the mountains it stands behind the peaks as before.
- **Widgets at rest:** Sleep, Heart with the night's graph (186 x 188), the one thing for now, Steps. First swipe adds "Last 7 days", second adds Cardio and Weight.
- **Checked:** words at least 4.7 in the forest, mountains, desert and evening coast. **Weakest:** the coast by day, where the label beside the number lies half on the cliff (2.4 to 2.8, not shown to him, fix before a build); never on a phone. No outside check (OpenAI: "billing not active"). Claude: 9. The first forest day picture (05:47, pale blue and solid) was an 8.5 and is replaced by `4-forest-natural`.

**Thicker glass that floats, one roundness, the swipe up in two stops, and the line at the top (drawn 23 Dec, sent 05:27. THE GLASS IS REJECTED, 05:34, "Looks awful"; the roundness, the lining up, the two stops and the line at the top still hold)**
His words, 05:08 to 05:09: to more widgets on the swipe up, "Okay, fine. But the widgets just need a little bit more blur behind them"; "should it summarize at the top my health? What should it say throughout the day?"; "have shadow, so they're 3D almost floating"; "everything is aligned beautifully ... everything has the same roundness ... Fresh, a bit, very. It should have the same radius." Stills only. Pictures, source and values: `aven2/health-now-first-2026-12-22/floating-glass/`.
- **Swipe up: MORE WIDGETS, his "Okay, fine".** Two stops: the first shows "Last 7 days" and keeps the place and a large number, the second adds Weight and the number becomes the small one at the top. On both the number lines up with the title at the left (24). B (Sleep big on top) is the layout; the card about A or B is withdrawn, because every picture since uses B.
- **OUT. Glass:** blur 34 (was 17). What looked like too little blur was two hard teal patches where trunks lay behind the glass: the natural colours split brown from green after the blur, so inside glass that split is now wide and soft (`gb` in `patch_ten.py`).
- **OUT. Floating, with no line:** light from above inside the edge (`glow` .45 day, .7 night, `gr` 9) and two soft shadows, one close (3 down, 12 soft) and one far (16 down, 46 soft). The round buttons and the small buttons are the same glass with the same light.
- **One roundness:** 30 on every widget and bar. What lies inside follows the same corner: 30 less the space round it, so buttons with 10 round them get 20. Small widgets are 88 high now (were 74), so those buttons are 40 high.
- **Lined up:** text 18 in from the widget's edge on both sides, title and value the same distance from top and bottom, the three columns of the week end at the right edge.
- **The line at the top:** it sums up, at most two lines, one sentence on each. It never says what a widget under it already shows, never grades him ("a strong week"), and changes only when something new comes in: the night, a weigh-in, his answer about tiredness. Otherwise the morning's line stands, also in the evening. Shared with the thread "Make it one Coach everywhere", which owns the words for all screens.
  - Normal morning: "Down 0.4 kg this week. Your pulse is steady." After wrestling: "Down 0.4 kg this week. Your pulse is up from wrestling." Short night: "Your week is still close to 7 h a night." Very tired: "You slept as usual. Maybe it's last night's wrestling." Weight up: "Up 0.6 kg this week, still down for the month."
  - Motivation is a true fact he has earned, such as "Your lowest weight since October", and only when his records show it (Claude's proposal).
- **Checked:** words on glass at least 4.8 in the forest, mountains, coast and desert, day and evening, also pulled up. **Weakest:** outside the glass, "asleep last night" on the dark trunk (3.0 before its soft light), the same words on the coast's cliff (2.4 to 2.8, white with a shadow), the line at the top in the evening forest (3.5 before its shadow). Never on a phone. No outside check: the OpenAI account answers "billing not active". Claude's own score: 8.8.
- **When it moves:** a widget changing size follows `docs/MOTION.md` section 3, "A widget changes size".

**The swipe up, and the forest again (drawn 23 Dec, sent 05:04, his "Okay, fine" to concept 1 at 05:08; it wins over the block below where they differ)**
His words, 04:41 to 04:43: the big number, "why is it so far down? ... it doesn't look that good behind that trees"; the blue evening forest, "is it supposed to be blue? ... what color should be natural?";
"give me some concepts for the when I swipe up ... also midway ... a full screen? Or a halfway screen? Or ... more things that come up as widgets?"; "make sure they look good, and use logic". Still pictures only. Pictures, source and values: `aven2/health-now-first-2026-12-22/swipe-up/`.
- **Three concepts, asked which one.** 1 More widgets: the number shrinks to the top, everything slides up with the finger, "Last 7 days" and Weight come under it. 2 A sheet that stops halfway: the week slides over last night's widgets, the place and the number stay. 3 One full page: last night, the week, weight, tonight, closed with X.
- **Claude picks 1 (8.6):** the same idea as Home (swipe for more, tap to go deeper), last night stays on screen, and widgets that can be made bigger need a page that can keep going. **GPT Astra, blind, both orders, picks 2 both times** (look and logic: sheet 7 and 8, widgets 6 and 6 to 7, page 5 and 4): a swipe should show one thing, the week, and not stack more widgets. Those scores are from before the fixes it asked for: "a night" and "a day" with the averages, a name for the bars, the number kept big above the sheet, dark small words in the morning.
- **The week is the last seven days next to the seven before:** 6 h 54 a night (9 min more), 53 bpm (the same), 8800 steps a day (600 fewer). Words, no arrows and no good or bad colours.
- **The number in the beech forest stands on the leaves, between the trunks.** Trunks in front of the digits are OUT. The place is moved up 215 so its leaf floor shows above the widgets; only the foot goes into a low, uneven rim of leaves (`leaves.py`). Clear air between 7 and 40, or it reads "740".
- **Glass has no colour of its own.** It takes what lies behind it. The blue came from a tint in the glass plus the navy floor Home lays under this place at night. Both are gone on Health: brown leaves, gray-green trunks (`nat` in `lay.py`), slate in the mountains at night. Health's evening forest is now less blue than Home's; Home is left alone, and should get the same if he likes this.
- **Checked:** words on glass at least 4.5 at rest, midway and up by day. **Weakest:** the small white "h" in the morning mist (1.5 to 1.9 without its shadow); in the evening pulled up, two gray words on the Sleep widget are 3.6 and 4.3, to fix before a build; never on a phone.

**Sharp place, real blur in the widgets, last night inside Sleep (drawn 23 Dec, sent 04:37, NO VERDICT YET; it wins over everything below it)**
His words, 04:04 to 04:10: the blurred ground is a "smudge" and "some of the scenes is gray", remove it; the widgets keep "real blur", with "a little bit of color, of course";
the Sleep widget "just showed me the last 7 days ... show me the analytics how I slept today ... when I click it ... it shows me the last 7 days"; widgets that can be small or big;
the big clock "behind the trees a little ... instead of fading in"; "give me a couple of options, pictures first". So: pictures only, no motion, no build. Pictures, source and values: `aven2/health-now-first-2026-12-22/sharp/`.
- **The place is sharp from top to bottom.** Blur only inside glass. A widget is a true blur (17 px) of what lies behind it, made lighter and a little stronger in colour, never washed with flat white: white over dark forest is what turned it gray. At night the same blur, a little cooler. Shadow light: 6 down, 22 soft, 10 % by day, 18 % at night. No line round anything.
- **Two versions, asked which one.** A: the one thing for now on top ("How tired are you?", in the evening the bedtime reminder), then Sleep and Heart. B: Sleep big on top, then four small ones; everything fits above the tab bar. Claude picks B (8.8); GPT Astra, blind, both orders, picks B both times (8 against 6).
- **Sleep shows last night itself:** its stages through the night, the deep blocks strongest. The big number says 7 h 40 by day, so the widget says what is new ("1 h more than usual", or deep sleep). In the evening the big number is about tonight, so the widget says "7 h 40 last night". The seven nights stand on Sleep's page.
- **Three sizes on one grid** (412 wide, 12 between): small 186 x 74 = one number; medium 186 x 160 = last night; big 384 x 160 = the same with more of it. A size shows what fits, never a squeezed copy. Idea, not built: hold a widget as on Home, pull its corner, it snaps to the next size and its parts move and grow while the others make room. No free sizes.
- **OUT on his word of 04:41 (see above): the number stands behind the trees in the beech forest.** Every trunk covers a few pixels of a digit's edge, never a whole stroke, so it is clearly behind and still reads. By day 254 high from x 68, in the evening 147 high from x 90; the near trunks are cut out of the picture as a mask (`trunks.py`), the foot goes behind the first widget. Home fades its number there (`front: 1, soft: .13`); left alone, because he approved Home. One more place fades a little (`gs`).
- **Numbers must hold at that hour:** steps say "so far" by day and "usually 9400" in the evening.
- **Checked:** every word on glass at least 4.5 in mountains, forest, coast and desert, day and evening. **Weakest:** the small words beside the big number where the coast's cliff meets the sky (2.2 to 2.7, white with a shadow); buttons in the small "How tired are you?" are 32 px high, so the tap area has to be larger than they look; never on a phone.

**What stays from the soft background (sent 23 Dec 03:27; its soft ground is OUT):** single widgets; the widget's own colour in the corner by its icon, gone before the middle (day: sleep `#8463ff`, heart `#ff6f93`, steps `#4f8dff`, cardio `#ff8a5e`, 42 %; night: the icon's colour, 26 %); a round + beside the profile, no Add bar; last night's sleep as the big number by day, 23:00 in the evening; Sleep on the whole screen with the X where the profile was; one made-up person, Home's (7 h 40, 22:52 to 06:32, usually 6 h 45, 81.9 kg, wrestling Monday and Wednesday 18:30).
- **Motion, only after his yes:** the big number shrinks from the mountains to the top of the page, same digits all the way, while the widget grows until its edges have left the screen; X runs it backwards. From Home to Health the place moves back a little, one movement; Home's try, not felt by Omar yet: 0.88 round its horizon, response 0.46 in, 0.40 out, damping 1 (`aven2/home-steps-back-2026-12-23/README.md`).

**Before it: floating on the place (sent 23 Dec 01:31).** His words 01:34: "I didn't mean individual floating buttons. It's the borders"; Sleep as two bars is out ("what the fuck is that"). Pictures in `floating/`. What stays from it: no lines, no shadow between bars, the tab bar, round buttons and soft edges are ONE shared set owned by Food, and what slides under the bar goes softly out of focus.

**Last night first (drawn 22 Dec, after his words of 23:46, NO VERDICT YET; its order and content stay, its sheet, corner lights and pink are out, see above)**
Pictures and source: `aven2/health-now-first-2026-12-22/second/`.
- **The front shows now, a tap shows why, further down is how it has been.** His words: "When I wake up, I want to see the insights ... I see the whole last 7 days at one site ... it doesn't really make sense."
  So no titles by time any more; every tile says its own time (last night, today, last 7 days).
- **Sleep tile (polished 23 Dec, 00:15):** last night as one capsule from night blue to morning pink with the times in it, his usual night in grey under it, and one sentence ("Awake only 12 min, half your usual").
  The stages stand on Sleep's page only: a front that shows the same chart as the page is the mistake he named. It is the same capsule he drags when a night is missing. A missed night: the seven nights stand there instead.
- **The question comes after the news.** In the morning Sleep stands first, then "How tired are you?". When something is missing, or in the evening, the question comes first. Then Heart and Steps, Cardio and Weight, All measurements.
- **The past is grey, now has the colour.** In every small chart only the mark he reads is coloured. Steps show yesterday until the day has got going.
- **Sleep page:** the stages, "During the night" (only what the front didn't say: deep sleep, heart), Tonight with one button and its reason, then the last 7 nights and the early nights.
- **Everything you add sits in one bar at the thumb,** like Add food: Add, and Weight and Cardio written out, in one tap. A round plus was drawn next to it: it covers today's steps and costs a tap (GPT prefers the bar too). The plus at the top is gone. What opens grows out of that bar
  and always stands at the same height, just above the tabs.
- **A list over the page: a little blur and a little dark** (2 px and a fifth darker, in blue, never grey), both. His words, 23 Dec 00:02: "I actually like that." No blur at all was wrong ("I didn't say it should be gone").
- **Typing a weight or a night:** the page's glass sinks, the whole place opens, and the big number in the landscape is the one under the thumb. The card holds only the control and Save.
  From his library: Family's one sheet that changes its content and height, and the plus that opens out of itself (Not Boring).
- **A light in the corner of each tile** (his idea; made better on 23 Dec after "Can it be better?"): sleep violet, heart rose, steps teal, cardio blue, weight sand. It comes from the icon, is strongest there, turns a little in colour on its way,
  is caught by the edge of the glass and leaves at the opposite corner. All five have the same lightness and strength. A tile with nothing from last night has no light. On Sleep's page it follows along.
- GPT disagrees: it wants the number inside the card, Add at the top instead of a bar at the bottom, and "7 h 40 min" on one line in the sky.

**Sorted by time (drawn 22 Dec, sent 23:23, his answers of 23:38 and 23:46 changed it, see above)**
Pictures and source: `aven2/health-by-time-2026-12-22/`. The first look at other apps he asked for (23:02):
- Everyone puts a short summary first and slow things elsewhere: Apple's new Health has Insights and a separate Longevity tab
  ([MacRumors](https://macrumors.com/guide/ios-27-health-app-new-features)); Oura shows today's scores and one highlight that changes with the hour
  ([Oura](https://ouraring.com/blog/new-oura-app-experience/)); Samsung an Energy Score with tips
  ([Samsung](https://news.samsung.com/us/samsung-health-app-evolves-with-ai-powered-proactive-intelligence-to-help-users-stay-ahead-of-their-health/)).
  Google's long Coach texts were hated and are being cut, with more numbers in view ([PhoneArena](https://www.phonearena.com/news/google-scrambles-to-fix-google-health-launch-issues-after-fitbit-users-revolt_id180685)).
- Most lead with a score. Aven doesn't: the watch misses nights. It says it in words ("A good night, an hour more than usual").
The screen, top to bottom:
- **The number in the place is what you just finished, always measured:** the night in the morning, the day's steps from 18:00. A missed night: the week's
  average from the recorded nights, and it says from how many. No watch: steps all day. Never a guess in the big type (a forecast for tonight was drawn and dropped).
- **The Coach's sentence, then one card with one question**, gone once answered: "How tired are you?" the morning after practice, "How hard was wrestling?" after it
  (Easy, Normal, Hard, minutes filled in, one tap logs it; it is the app's own `Activity.intensity` 1 to 3), "When did you sleep?" after a missed night, a bedtime reminder in the evening. It replaces the floating bar.
- **Last 7 days:** Sleep wide with seven nights and hours, then Cardio and Steps, always the same seven columns, today last. **Last 8 weeks:** Weight and Heart as
  lines. Bars are days, lines are the long run. "Your week" is gone. Last row "All measurements".
- **The wide widget and the big number are about the same thing,** so without a watch the wide one is Steps, Sleep says "No nights yet", and Heart isn't there.
- **Missing** is a word under its day and an empty column, never a mark that looks like data. Only a night or practice that can be added now gets a dashed plus.
- **One plus at the top** (the calendar is gone): Weight, Sleep, Cardio, Measurements, Photo, each with when it was last done. Weight opens on the last one, slide or type, Save.
  A typed night opens on his usual times, counts as a guess and stays out of the average.
- **Nothing blurs the page when something opens** (his words, 23:38: "a little too much blur", "more like expands and seamless"). Only the glass itself is frosted.
  The plus turns into a cross and the list grows out of it; tap Weight and that same glass grows wider and taller, over a light dim; a missed night has
  no window at all, its question card opens where it stands and pushes the rest down. For the moving version: one movement, never sideways first and then
  up (his words on Home's widgets, 23:35: "it's like two different movements").
- **Sports and days are asked, never built in** (his words: "this is not just for me"). The app asks after a sport at the end of its usual time.
- Cardio without heart rate: sessions with "Hard" and how tired next day, then what that adds up to: one row per word, one dot per practice, fuller = more tired
  ("Hard ones leave you very tired, after 3 of 4, never after the others").
  Heart: 8 weeks on nights without wrestling, then the 14 nights with practice marked. No advice to train lighter.
- Open: gym days under the nights (GPT asked for them all six times; Claude left them to Train), and an evening nudge to charge the watch after two missed nights in a row (not drawn).

**The overview**
- **Last night's sleep stands in the place** ("7 40, min asleep last night"); a tap opens Sleep. No night recorded: the number the Coach talks about
  (weight). First day: steps, the one thing the phone already knows. The number in the place never stands on a tile as well.
- **The Coach's words come first on the glass**: one sentence (21), one smaller (16), never more than three lines, and always room for three, so the
  tiles stand still from day to day. Round 1 had them in the sky, over a mist: hard to read over island lagoon and cloud spill, and no number to land on.
- **Four tiles**: heart, fitness, weight, steps. Name, value, and the comparison that explains it: "Usually 56 after wrestling", not "Usually 51".
- **Your week** has no box: sleep, heart, training and steps, one column a day, today marked (Codex's idea). The first screen ends on its sleep row.
- **One floating bar with one thing to do now** ("In bed by 23:00 / You wrestle tomorrow / Remind me"). It never repeats the message.
- Scrolled: weight curve to the goal, blood oxygen, body fat, waist, photos, all measurements. A new kind of data becomes a row there.
- A heart dot is red only after wrestling; every other night is grey. Cardio is blue and lifting grey, with a key where minutes are shown.

**What the Coach may say**
1. Never read a tile out loud: give the cause, join two things, say where it is heading, or say what to do.
2. Order: something out of the ordinary today, two things that belong together, a goal that is off, a change over weeks, a win, then "as usual".
3. The right comparison stands next to the number (57 against 56 after wrestling, not against 51).
4. A missing night is never zero and never the headline. It is told once, in the bar, which asks for it; the tiles show the last known value, greyed,
   as "Night before last".
5. On an ordinary day it says so in one line. No readiness score, never "ready", never advice to train lighter.
6. From about 18:00 it turns to the night ahead. "As usual" only about what is known at that hour.
7. Code picks the message and fills in the numbers. Without an AI key these exact words show; with one, the Coach may reword, never add a number.

**What the app still lacks for it** (the rest is in `src/health/`, PR #195, and `src/progress/`, PR #193): "no easy cardio in 4 weeks with two hard
practices a week" with its reason from a playbook; a trend for cardio fitness, which is only a stored number today; the evening switch; the
reminder; a bedtime guess typed by hand on the first day; one small glass picture per place and hour.

**Same as in the three layouts**
- Every number opens the same kind of page: week, month, year; the trend, the single measurements, and Log.
- A value says how it compares with your usual, or its date if it isn't from today. No record is two small dashes in every row of the week.
- All other text is on frost, 4.5 to 1 over all 13 places at 8, 12, 16 and 23 (measured).
- Colours: sleep violet, heart red, cardio and steps blue, lifting grey, weight in ink.

**Scores:** GPT Astra, blind, second round against the first: the second, 8 against 7. The whole set: 7.7, then 8 after fixes (overview 8, sleep 8.5,
fitness 7.5, ordinary day 8, no night 8.5, evening 8.5, first day 7). Its last three points are fixed since and not judged again. Round 1 had 7.5.
Weakest: beech forest by day, where the white number fades into the bright fog, as on every screen with a standing number. Not on a phone, no motion.
The three layouts before it: `aven2/health-options-2026-12-22/`.

**What the apps do today (searched 22 Dec).** Shortcuts with values on top, one headline, one block per family with the number against
your own average, one place with all data, a page per number:
[Apple](https://9to5mac.com/2026/09/16/ios-27-2-introduces-apple-health-app-overhaul-heres-whats-new/),
[Samsung](https://www.androidauthority.com/samsung-health-app-2026-update-hands-on-3679261/) (disliked: a card on top you can't remove, buried
buttons), [Oura](https://ouraring.com/blog/new-oura-app-experience/) (went from five tabs to three),
[Google](https://support.google.com/fitbit/answer/17068213?hl=en-AU), [WHOOP](https://www.whoop.com/us/en/thelocker/the-all-new-whoop-home-screen/).

**From old Aven.** Kept: sleep stages and times against your usual, heart rate asleep, steps, weight with trend and goal pace, weigh-ins for
earlier days, six measurements, private photos, body scan, cardio fitness, blood oxygen, watch workouts, the 24-hour day view, hold a
number to ask the Coach. Better: history and age on every number, unknown is never zero, a night can be added or corrected. New: All numbers,
hours since each muscle was trained, short sleep against your lifts. Dropped: readiness score (his call, 16 Oct), total calories burned,
route map, food written to Health Connect. Resting heart rate, HRV, breathing, skin temperature and floors get a row only when they arrive.

The rules for missing data and "How the rest of the app hangs on it" in 10.1b still hold where they are not about water and depths.

### 10.1b Health: under the surface (22 Dec; layout dropped, "too minimal and too unique"; its data rules stay)
The moving version: https://claude.ai/artifact/SQka2pQzb5HcNPAMv2WyPB, its source `aven2/health-under-the-surface-2026-12-22/`
in the shared folder. It uses section 0 (type, glass, ink, springs) and replaces the title and grouped rows above for this tab.

**The idea.** Your body lies under the surface of the place you already see on Home. Tap Health and the camera sinks: the
land and the sun stay, the water rises. Three depths, always in this order: **Night** (at the surface), **Heart** (in open
water), **Weight** (on the bottom). One depth fills the screen: one line, one number, one drawing, one pill. The three words
above the pill say where you are; a tap or a drag goes there. No cards, no score, no dashboard.

**What each depth shows**
- **Night:** hours slept stand in the sky like the home's number. Under the water one line shows how deep you slept, minute
  by minute. Awake is always *at* the surface and moves with it, however short it was. A finger along the line turns the
  sky into the sky at that minute; a tap in the water shows the hours per stage. The arrow at the top left goes to older nights.
- **Heart:** heart rate asleep, one light per recorded night over the last 30. Only last night's light is big. The pill can
  show the nights after wrestling.
- **Weight:** the trend, the pace and the goal. If it goes the wrong way, the line says so and the pill offers the one thing
  that changed in the same weeks (steps in the sample), as something that happened together, never as the cause.
- **The top left** always says where the big number comes from and how old it is. A tap there lists what came in last.

**Rules for missing data (they come before the look)**
1. Unknown is empty water and no number in the sky. Never zero, never "no sleep", never a bad score.
2. A morning without a record is the common one: a night arrives on fewer than half the days. The screen says so in one line,
   and the pill lets you add the night. Early in the morning the phone can't tell "not here yet" from "no record", so the
   words must not promise that it will come ("No sleep record for last night").
3. No depth nobody measured. A typed night gets two lights at the surface with their times and a soft light between them, no
   line, and the number says "your guess". A night with only a from and a to says "in bed", not "asleep"; no score, and it
   stays out of the averages.
4. A night typed because none came is a guess: the watch's own record replaces it when it arrives, and the screen says so. A night
   typed to correct a record that was already there wins over the watch. Only a whole record replaces a guess, never a piece of the
   night or a nap. A guess has no score and stays out of the averages. Correcting starts from the record's own times, never an empty
   form (times that miss the record would count as a second sleep). A corrected night shows its hours and times, no line and no heart
   rate: those belong to the watch's times. The code for this is `typedAs` in `src/health/` (`docs/health.md`).
5. A record that stops halfway stays on screen; only the missing end is asked for and saved, as a guess.
6. Nights whose naps are mixed in (`napsInside`) show hours only: no times, no line.
7. An afternoon sleep under five hours, begun between 12 and 18, is a nap: last night is still missing then.
8. "Nothing from your watch since..." needs every kind of data to be old, not only sleep. Then the pill opens Samsung Health first;
   if nothing new comes, it offers to add the night.
9. "Your usual" needs 7 nights. Averages say how many nights they stand on, bedtime from `normal.timedNights`. "Higher
   after wrestling" needs 5 such nights, 7 others and 3 beats between them, always with the count; else "no clear difference yet".
10. Heart rate asleep starts empty on the day the sync starts. Under 7 nights the Heart depth isn't there at all, and Night leads
    straight to Weight.
11. A goal date only with 4 weigh-ins over 2 weeks and a pace of 0.1 kg a week or more in the right direction.
12. "Nothing stands out" is never written as "you're ready". No readiness number, and never advice to train lighter.

**How the rest of the app hangs on it (decided 22 Dec with the app map's thread; not drawn in the sketch yet)**
- **Ways in.** The Health tab opens the depth that has something to say today. Everything else names its depth: Home's sleep number
  always opens last night, "Weigh in" in You opens Weight with the ruler out and goes back to You after Save. Only Home dives; from any
  other page you arrive at the depth itself, without passing the others.
- **From the weekly review** it opens on that week: Night on the week's last recorded night, Weight with that week lit on the trend.
  The top left names the week, the pill's button goes back to the review. A week without a record gets no link. Nights go back as far
  as there are records (the sketch stops at nine).
- **Fixing old records** sits behind the pill's name, as everywhere in the app. On Night: this night's times, delete it, add a night, then
  all nights. On Weight: all weigh-ins, newest first; a tap opens the same ruler on that day, with Delete. Always with Undo. A record
  that was deleted stays away when the watch syncs again.
- **Waist and photos** are rows in Weight's sheet, first as "Add waist or a photo". Each opens its own page: the big number never turns
  from kilos into centimetres. Those pages are not designed.
- **The watch** lives in the list behind the top left: turn it on, what came last of each kind, and "Never came" for a kind that never
  did, which opens Samsung Health's sharing setting. Late and never are different words.
- **No watch.** A depth with nothing in it isn't there: Night needs one night (measured or typed), Heart needs seven, Weight is always
  there. With only Weight, Health goes straight to it, the three words are gone and the top left says "Connect your watch". A night can
  still be typed from that list. After two weeks without any night, the tab opens on Weight and Night waits above it.

**Touch and motion**
- White button: it does something. Quiet button: it only shows, hides, goes back or undoes.
- One dive carries everything. The home's number sets behind the land before Health's rises. Every movement can be caught by a
  finger halfway and turned round. A depth you only pass says nothing.
- The night draws itself once, in under a second, both times standing from the start. After that it is simply there.
- Where the finger meets a moment awake, one ring runs along the waterline with a soft tick. Never for a guess.
- "Slide along the line" shows on the first measured night and leaves for good after the first slide.
- Reduced motion: no camera; the water closes and opens on the next depth.
- Small text needs 4.5:1 on the real picture in daylight (`tools/contrast.cjs` beside the source); where it fails, the water gets
  darker there, never a box.
- The Coach button and ask bar are the home's placeholders; its look waits for Omar.

## 11. Numbers and words
- One formatter for every number, by app language: English "1,460", Danish "1.460". Never a space as separator.
- Units after a no-break space: "45 g", "54 bpm", "78.4 kg" (Danish "78,4 kg"). "%" directly after the number.
- Times 24-hour ("16:30"), ranges with spaced en dash ("23:41 – 07:05"). Durations "7 h 24 min", "55 min"; "1:03:09"
  only for a running clock. A duration and a time range never share a line.
- A sum is a number, never "≥" or "Up to". Missing data shows a word ("Not logged yet"), never a bare dash.
- Words come from the Coach's language: no developer words ("records", "Lab") anywhere he can see.

## 12. Motion
*For the home and anything drawn in its look, 0.6 is the table. The springs below are the app's current ones.*

Springs are the ones in `src/motion/tokens.ts`: `calm` 0.38 s for anything that moves, `sheet` 0.35, `push` 0.42,
`quick` 0.22, `reward` for records only; press scale 0.97 on the next frame, release 150 ms. New one-off timings are a
defect. The home's motion is section 9.4.
- **Tab switch:** the bar's selected pill slides with `calm`; the new page slides 24 px and fades in over the same place
  (the blurred place itself never moves or flashes). No dimmed old page on top.
- **Big number change:** digits roll (numbers have weight), never a hard swap.
- **Title collapse:** follows the scroll exactly; the top bar's glass fades in as content reaches it.
- Signature moments (TASTE.md section 5) each get their own spec here when they are built.

## 13. The remake list, settled
From docs/native-app.md "State on 6 Dec evening" (branch `claude/project-thread-uqsbg8`):
- Mixed materials → section 3 (one glass that follows the light, one blur rule).
- See-through bars, text reading through, stacked bars → sections 3, 7 (bars always live blur; at most the pill + the bar).
- Workout bar edge to edge → section 7 (it is the pill, same margins).
- Five button styles → section 8.
- No type system → section 5.
- "2,474" and "2 474", "≥ 126" → section 11.
- A different picture on every screen → section 2.
- Page titles colliding with content → section 10.
- Tab cross-fade with the old page on top → section 12.
- No buttons in the bar → section 7 (four tabs + Coach).
- Home brief contradicting itself, one number three times, mixed framings, place name in the date line, brief not top
  left → section 9.
- Train showing the live workout twice → sections 7, 10.
- Food's day strip differs from Home → one week row (Train's seven letters with ticks) is the only day strip.
- Week dots in three colours → section 4 (white only: a filled tick for done, a small dot for rest, a ring for a planned
  session, today's letter in full white).
- "You" holding only backup and a dev row → section 7 (top-right glyph with profile, goals, units, backup, settings),
  section 11 (no developer words).
- Coach header reading like a debug line → the Coach page uses the tab top (section 10): "Coach" title, his last-seen
  line ("Knows your last 30 days") as the context line, no counts.

## 14. Still open (needs the phone or Omar)
- His feel of the loved home on a phone (smoothness, glass, touch), then his yes or no to building it.
- The loved look in all 13 places (the sketch he saw has 4: salt flat, city bay, alpine lake, barley field).
- Frame time of the live blur and the number in all 13 places on the S26.
- The number's readability sweep (round 2) over all 13 places on the PC, then the worst five frames on his phone (9.6).
- Workout screen layout (its own thread), and the signature-moment specs.
