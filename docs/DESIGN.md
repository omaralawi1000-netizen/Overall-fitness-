# Aven 2 design rules

**Status, 23 Dec 2026: the home look is approved and is being built into the test app.** On 23 Dec, 00:56, about the home with
its widgets on a swipe up (0.13): "Yes, looks very good." At 00:59: "Okay, if you're sure, remember, don't be lazy". Nothing
goes to the live app before his yes on his phone. How it is built: `docs/native-app.md` "The home". Before that, on the moving sketch "your day
rises and sets" he said (22 Dec, 00:56): "Holy shit, that's fucking amazing. I mean, if you can make it even better, you
can do that, but fucking good work." It is the first home look he loves. So: keep it, only improve it, never redesign it.
- The page: https://claude.ai/artifact/RJukdxnd4ptUntokHuyULk. The exact version, frozen, with its source:
  `aven2/home-rises-LOVED-2026-12-22/` in the shared folder (never change it).
- The one he approved, which the app follows: https://claude.ai/artifact/R2zwJKwNNSYrMZpeXKBXma (`aven2/home-swipe-up-2026-12-22/`).
  It is 0.1 to 0.9 plus what 0.11 to 0.13 add (0.10 is the familiar layout for the other screens, on another branch).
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
- **A night sky is deep blue in every place,** never gray or brown, and the land under it keeps its own colour, only darker
  ("it's too blue ... make it a balanced look", 23 Dec, about a field turned all blue). In low sun the sky behind the number is a soft
  lilac, not beige-gray. (In the app since 23 Dec; the page he approved still has the older nights.)
- **No tint of its own in the glass, in any place** (his words, 23 Dec: "you put a tint on it"): see 0.4.
- Main button: day `#14244a` with white text; night white with `#0f1b38`. Quiet button (Undo, Finish too early): ink at
  10 % by day, white at 16 % at night.

### 0.4 Glass (one liquid material)
- Light glass by day, smoked blue glass after dusk; it turns with the ink (spring 0.5).
- Blurs the live scene 26 px in the middle (34 in an open page, less for the light glass) and 4 px at the rim. The outer 15 px bend the picture in (refraction, 30 px at
  the very edge), which is what makes it read as glass and not as a grey box.
- **Two versions, no colour picked by hand** (in the test app since 23 Dec, not judged there yet). Light glass with dark words: no white over it,
  the place behind is lifted to a brightness of .75 to .98 in its own colours. Dark glass with white words: the place held back so its
  brightest part lands on .25, and a breath of the sky's own light. How bright the place is picks one for the whole screen, words included.
  Numbers and pictures: shared folder `aven2/one-glass-2026-12-23/README.md`.
- Between and behind the widgets the place stays sharp. The one soft edge starts at the top of the bar.
- Rim: 1.5 px, lit from the side the sun is on, strongest where it faces the light. The pill's rim is strong (.62), the
  bar's and Coach's quiet (.13): one bright glass thing at a time. Shadow: soft, 22 px, 7 px down, 10 % by day and 20 %
  at night.
- Under a finger it glows (a 62 px pool of light at the thumb) and swells 1.5 to 2.5 px.
- Glass appears by condensing: it clears in whole, starting 9 px small. It never slides in as a box.

### 0.4a One glass for the whole app (test 33, settled by Omar 1 Jan 2027)
His words, 31 Dec 20:48: "many things are different from each other", pop-ups "don't look like glass", X, small buttons and the
bar "have a different tint", the white theme "doesn't really look like glass", at night "just a slightly more blur... Find a
balance", "Is it better to have a tint or not?... I don't really know." Cause: eight separate recipes for glass, each fixed by
itself. **This replaces every colour, blur, edge and shadow number in 0.4, 0.4b and 3.**
His words: "Yes, it's much better" (31 Dec, 23:14) and, beside a calmer one and one with no added colour, "I like the old one better, either way" (1 Jan, 00:47). Both others are out; the tint is not asked about again.
- **One recipe, one place.** Cards, bar, buttons, X, plus, pop-ups, menus, opened pages, the Coach and the workout use the same
  sum. No screen, card or button may set its own blur, glass colour, edge or shadow. (Sketch: `GLASS` in `shared.js`, `glass.css`.)
- **Day:** `0.55 + 0.42 × brightness behind`, its own colours at 0.66, a breath of the sky (0.16). So dark words stay easy to read
  and the place still shows; more colour made Train peach and the round buttons turquoise on the phone (test 30). Before it was lifted to 75 to 98 % and read as a pale panel.
- **Night and sunset:** a dark glass comes to rest on one light of its own, 0.22 in the hue of the hour: a little lighter than what is
  dark behind it, a little darker than what is bright. Saturation 1.2. A soft light in the night's own blue falls in from its upper edge (`--glint`; cards
  in `glsl.js`: 0.05 + 0.06 over 34 px of (0.46, 0.58, 1)), the same for cards and buttons. White light there greyed the bar beside blue cards (test 32). Without that body the small buttons were only a ring on the phone at night, and black at sunset (test 30).
- **Tint:** only that breath of the sky, the same everywhere. A card never has a colour of its own; colour belongs to signs and curves.
- **Blur:** CSS 11 by day, 15 at night (cards: the same softness in the shader). Rule: words that pass under can't be read.
  The rim of floating pieces still bends what goes by (0.4b).
- **Light from the top right on everything:** a lit edge of 1.2 px. **Shadow:** 0 7 22 on everything, 17 % by day, 32 % at night (at 17 % it can't be seen there).
- **Glass on glass stays the same glass:** the sum is chosen so that a second layer hardly changes the colour.
- **A button that lies in glass** is a lighter piece of it (white 40 % by day, 13 % at night) with the same edge. The one main button
  of a screen stays solid. What is chosen in any bar looks the same in every bar (`--pick`: white 72 % by day, pale blue 25 % at night).
- CSS can't hold back a blue that is already full, so floating pieces keep 0.9 of the colour by day; at more the X turned cyan in the sky.

### 0.4b The glass of what floats (30 Dec 2026, his yes)
**Changed the same evening:** on his own phone he said no to how it looks ("mostly just a border"). What still holds: the page
runs to every edge, no strip behind anything, the title as its own small button, glass from first moment to last. What is open:
colour and rim. The next try gives buttons and bars exactly the cards' own glass (test 22b, `#glass=c`), without stronger blur
("We do not need more blur there"). Build the numbers below into the real app only after his yes to pictures from a real phone.
Two kinds of glass, each settled: **widgets, cards and pop-ups** keep 0.4. **Everything that floats over a page and is pressed**
(the bar, the Coach, X, calendar, plus, profile, Night to Year, Move or copy, the Coach's own bar and answers, the camera's
buttons, and a page's title once it stands over the page) is a real piece of glass. On the film, 14:11: "Yes, much better.
Good job. Make sure it's everywhere, also in the coach." Before that, 13:17: "you can see the buttons and everything are
still not glass."
- **The page runs on at full strength to every edge of the screen.** No strip, band, patch, fade or mask behind a button or
  a bar, on any page, pop-up or menu. Only the button's own shape changes what is under it. The last row scrolls clear of the bar.
- **When a page is scrolled, its title comes back as a small glass button of its own,** at the same height as X.
- **Middle:** what lies behind, blurred 8. **Rim, the outer 16 px:** blurred 3 and bent, so what passes under is pulled in from
  up to 17 px further in. The blur first, the bend after it: words must melt into the rim, never turn into smudges.
- **Colour:** no tint of its own. Saturation 1.24 by day, 1.26 at night, with some of the sky's light. By day it lifts what is dark
  to 45 % so dark words stay easy to read; over dark or brown ground (dunes, steam vent, forest, cliffs, glacier) to 53 to 60 %,
  and over brown with little of the sky's blue. At night it holds what is bright to 82 %.
- **Under a pop-up** a button stays whole glass, only its lit edge and its words get dimmer. The round button a pop-up grew out
  of is gone while it is open. When glass has to leave, its words go first, then the glass, then what lay under it.
- **Over gold and warm brown ground by day** (barley, dunes, steam vent, beech forest) its light is cream or warm grey, never lilac.
- **Edge:** 1.2 px, brightest at the top left, a little again at the bottom right. **Shadow:** 0 6 20, 28 % at night, 18 % by day,
  plus a tight one of 1 px. The shadow belongs to the button the whole way.
- **It has its glass from its first moment to its last.** Fade the glass and the words side by side, never the button as a whole
  (a faded or cut thing has nothing to look through, so its glass jumps in at the end).
- Behind the phone's own clock and battery, in the real app: only what passes right there is blurred, about 24 px, with a soft
  lower edge and no colour. In the sketch nothing passes there.
- In the sketch: `shared.js` (`lensOf`, `glassLight`, `GROUND`, `fade`) and the floating block in `shared.css`. In the app it has
  to be made with Android's own blur and a small shader for the rim. **How fast it is on a phone is not measured yet.**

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
| Another tab (sketch, tests 31 and 32, 31 Dec, not judged) | one value for everything: response 0.66, starting speed 0.4, past the middle at 0.18 s, still at 0.55 s. The old number sinks until 0.56 of the way, the new one rises from 0.17 and the old cards fade until 0.46, so the land never lies bare; no word over another; the bar's old words stay about four pictures, until the new ones are painted; a change that is interrupted goes on at its own speed; to Train the whole pull-out |
| A swipe in a list (sketch, test 31, not judged) | one soft spring to the next stop, 0.42 to 0.58 by distance, takes over the finger's speed. Never a time of its own per stop, never a dead halt. A slow drag stays where it is, a very hard swipe goes all the way |
| Another tab (older) | the place frosts (up to 26 px blur) 0.45, the number sinks 0.6; back: 0.8 |
| The Coach's number (test 34) | one number at a time: the page's own is behind the land before the other begins, and the same way back. Small, beside the title, it has no land to hide behind and fades |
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
step aside from the number and its label. **In the forest** number and unit are centred together and stand a little behind the near
trunks ("Why is it like not in the middle? Maybe behind, a little behind the trees. Some of the numbers", 23 Dec), with the
photo's own leaves over the feet and never a drawn shadow ("Why is there a black thing under the numbers?", 23 Dec; in the
app, this version not judged yet).

### 0.8 Words
- The line says why, or something he didn't know: "You slept an hour longer than usual.", "Have lunch and you're ready
  for Pull at 15:20.", "Rows are ready to go up. Last time was 62 kg."
- The pill names the real thing with what it saves ("Chicken and rice / 54 g protein"), and its button is one verb: Log,
  Start, Finish, Set, Undo. When it is done, the pill says it ("Logged") with Undo for 10 s, then what comes next with its
  time.
- Behind him a moment is told in the past, ahead of him as the plan. The date stands for now; elsewhere the hour and how
  far away it is ("12:00 3 h ago").

### 0.9 What to check before any screen in this look is shown
- No word appears about "now" while the light is still elsewhere. No scraps of the number in water or behind leaves. No
  rim bright enough to pull the eye from the one big thing. Nothing in a box that isn't tappable. Every number adds up
  through the whole day, also after midnight.
- Open on his phone: smoothness at 120 Hz, banding in the night sky, touch feel. It has only been seen in a browser.

### 0.11 What "Aven home 3" adds (Claude's and the judges' picks, NOT his yet)
At rest it is the same screen. Values: `aven2/home-rises-max-2026-12-22/` (`src/`, `new/remake*.py`).
- **Earlier numbers on request.** Tap the big number, or pull the water down: the last three rise out of it, each with
  its date on top. A number never changes into another measure when he asks about it.
- **The weight travels.** After Finish the weight he lifted stays in the sky while clouds close and the next place opens.
- **All 13 places, one placement each** (0.7), checked at five times of day and in fog, rain, storm and snow.
- **Weather is real, and the number survives it.** An evening sky held back behind words gets a deeper colour, never
  grey. Fog lies thick at the horizon and thin near him, and dims stars and moon. No cloud may stand in the number's own
  patch of sky. Rain and snow fall in front of the land and behind the digits.
- **The moon keeps its real phase and hour** and steps aside from the number and its label like the sun does. A moon that
  isn't up isn't drawn.
- **Coming back** opens on a picture of the place exactly as he left it, with no jump. The long opening plays once a day.
- **Nothing ever stands still while he can touch the screen.** The next place is made ready only behind the opening
  picture, when the app is out of sight, or inside the clouds of a change of place.

### 0.12 Two gaps decided (Claude's call, 22 Dec, not seen by him)
- **A day without a plan:** the pill shows the next routine in his usual order with Start. Not on a rest day or a break;
  a meal that is due or a running workout comes first; with no routines at all it says "Workout" and Choose.
- **Calories left** take the big number's place once the day's protein is reached. Never both at once, no second number.

### 0.6a Pop-ups and pages that open (test 34, 1 Jan 2027, built in the sketch, not judged)
- **What you touch becomes the next thing.** The glass grows from the button or row itself; its sign, name and number travel to their new place. Closing is the same way back.
- **No miniatures.** Nothing is blown up from a small copy. Letters and buttons have their own size all the way; rows come as the edge of the glass reaches them.
- **One text is gone before the next one comes.** Words never cross words, and a panel is never empty.
- **A page over a page** covers the old one row by row as its edge passes.
- **A page change that turns round halfway** goes back from where it is, but only what is still visible; the rest comes from below.
- **The last moving picture is the resting screen.** No jump at the end.
- **Glass made out of sight stays clear in Chrome** (`backdrop-filter: url()`), until its value changes while it can be seen. `stir` in `shared.js` does that; every new floating piece has to go through it.

### 0.13 Widgets on a swipe up (moving sketch: "very fucking good", polished after it, 22 Dec)
Values: `aven2/home-swipe-up-2026-12-22/src/widgets.js`. Home only.
- **Rest is untouched.** Nothing on Home shows that they exist, except one sentence and a small tug of the glass the first time.
- **One piece of glass.** The pill stretches 1:1 with the finger and parts once there is room below it (at about two
  thirds of the way, with a small buzz). On the way down it joins before the lower two get thin. It never tears.
- **A thing appears only when it has room.** Name and value come together; bars and line unfold in the space between them.
- **A page grows out of its widget in one movement.** All four edges run on one spring value (0.46 open, 0.40 close).
  Never sideways first and then up: he felt that as "two different movements". The growing widget is drawn as a sheet
  of its own above its neighbours, with its own edge and shadow, and they fade out in the first third, words and glass
  together. That is also what keeps the outline free of steps. The bars, the line and the five training figures travel
  into the page; nothing is swapped. Closing runs the same way back.
- **Touch and hold.** It gives 2.4 px at once, rises a little from 0.17 s, and at 0.45 s it is his: 6.5 px larger, 5 px
  higher, a shadow on the others, a buzz of 16 (spring 0.36 / 0.72). The others lose 42 % of their glass and 62 % of
  their words. It slides 1:1 and leans up to 11 px. What goes and what comes overlap, so there is always something to
  read, and both melt away at the edge of the glass, never cut off. When the new one lands, the widget is set down half
  way and the others wake up; 1.1 s later it is over. The Swap button on a page does the same thing.
- **A flick always goes its own way** (over 450 px a second), else the nearer end. Thrown home (0.36 / 0.78) it lands 2
  to 6 px past its place and comes back. Tapped, it never passes its place.
- **Even before fast.** A phone that misses a third of the frames at full speed gets a steady 60 from then on, and
  remembers it for three days. Fewer pixels only if 60 does not hold either, and only while nothing moves.
- **The number stays sharp.** The land goes soft from the bottom up behind the widgets. The number is lifted onto the
  glass edge when the glass would cover it, and sinks behind a page.
- **Every gesture has a plain way too:** the Home tab opens and closes them, a page has an x, and what can be held is said once.
- **At most three, and none repeats the big number.** Your week always stays; the two small ones can be sleep, weight,
  calories, steps or cardio, never the same one twice.
- **After midnight the words follow the calendar.** The day you lived until 05:00 is "yesterday" from 00:00: "Today" in
  Your week moves on, calories and steps say which day they belong to, and nothing claims a goal for a day that is over.
  Two sessions on one day: the second shows its time instead of a second "Today". A sentence names a time only for today.
- **Home always comes back on now.** Left open for hours, it opens on the moment it is, never on the one it was left at,
  and a new day starts clean.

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
**History since 23 Dec:** the home in the app is section 0; its rules are the code in `src/home/` and its tests.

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
  On his data (14 Dec, now `src/home/usual.ts`): the same food in the same meal within an hour of its usual time on 4 of the
  last 14 days, and only one with a protein value, since the pill says what Log saves. Since 24 Dec also what he eats with it, within the
  hour, on two of three of those days and at least four: "Skyr and blueberries", one tap, one Undo. The clock wraps at midnight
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
    (−6°) is about 16:30. So 15:20 is a low-sun day and 16:25 dusk.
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
