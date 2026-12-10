# Aven 2 design rules (DRAFT, waits on Omar's yes)

**Status: proposed 6 Dec 2026, not approved. Its home (concept 11) was rejected as it stands on 6 Dec 19:52** ("No. If
you take a look at it yourself, you probably think this is bad. You need to plan this out properly."). The home is being
planned again in its own thread; the audit of 11 is `docs/research/home-11-audit-2026-12-06.md`. Read sections 9 and 10
as input, not rules. The rest (glass, type, bar, buttons, numbers, the remake list) stands as a proposal.
Omar's test for every element, 6 Dec 19:51: "If there's text, it has to give a meaning. It has to be beautiful and to
be supposed to be there... And also remember, some of the things are dynamics. Some of the things appear because the
coach..."

**Earlier status: proposed 6 Dec 2026, not approved.** Written so the app can be remade from one place, as Omar asked on 6 Dec
19:12 ("Organize everything so it's made properly... After you've decided on the home screen look, we have to make the
app."). BRIEF.md says DESIGN.md is written after his yes, so nothing here is built into the app until he picks this look.
Once he says yes it changes only by proposal (BRIEF.md, TASTE.md).

Where it comes from: concept 11 "Home" and concept 12 "Tabs" on the concepts page
(https://claude.ai/artifact/UDBjibwVqZHXYET7NV2UmQ, files in the shared folder `aven2/home-concepts-2026-12-06/`).
Concept 11 grew out of 10 "Calm with glass pills", which grew out of 5 "Inside the place" (the depth he liked) and 9
"Calm" (his "copy Aura style, but make it different"). Scores: design judge 8.8, GPT 8.3 (home); see the taste log.

## 1. The idea
His place is the screen. Everything else is a little smoked glass resting on it, and there is very little of it. One
number for the moment stands behind the skyline, the Coach says one line at the top left, and one live pill at the bottom
holds the one thing to do now. Every other tab sits on the same place, blurred, so the app is always one world.

## 2. The place on every screen
- **Home:** the place is sharp, full screen, live (sky, light, weather). Below the horizon it melts into a progressive
  frost in its own colours. The foreground cutout sits above the big number so the number stands behind the skyline.
- **Every other tab, the Coach and sheets:** the same place at the same moment, blurred 12 px (saturate 1.15, just soft
  enough that the horizon still reads as a silhouette) with a tint by part of the day: day `rgba(214,230,238,.34)`, dusk `rgba(30,26,60,.52)`, night `rgba(6,10,28,.46)`. Never a
  different picture, never a flat colour.
- **Workout:** the same blurred place (its own lifting-first layout comes later, on the same ground).
- Calm zones from the wallpaper hand-off stay free on Home: nothing busy in the top 30 % except the brief, nothing in the
  bottom 22 % except the live pill and the bar.

## 3. Glass: one material, two weights
Smoked glass: a dark, slightly blue tint, a 1 px light top edge, a hairline rim, a soft shadow. No white frost, no solid
fills, no outlines, no grain.

| Weight | Used for | Fill (dusk and night) | Fill (day) | Edge and shadow |
|---|---|---|---|---|
| Quiet | chips, groups, the nav bar, the Coach button, the you button, the top bar | `rgba(36,40,70,.46)` → `rgba(18,20,42,.56)` | `rgba(24,54,92,.40)` → `rgba(16,38,70,.50)`; on blurred tabs and for chips `rgba(20,44,76,.60)` → `rgba(14,32,60,.68)` | top edge `inset 0 1px 0 rgba(255,255,255,.26)`, rim `.5px rgba(255,255,255,.07)`, shadow `0 1px 1px rgba(0,4,16,.08)` |
| Hero | the one live pill per screen, nothing else | same as quiet | `rgba(16,24,40,.54)` → `rgba(10,16,30,.64)` | top edge `.40`, inner glow, shadow `0 2px 4px rgba(0,4,16,.18), 0 18px 36px -10px rgba(0,4,16,.46)` |

**When it blurs.** Anything that floats over something that moves or is sharp blurs live (24 px, saturate 1.45, 1.3 by
day): the nav bar, the Coach button, the top bar, the live pill, and everything on Home. A group that scrolls on a tab's
already-blurred, still background is the same fill without live blur (the picture behind it is already soft), and
without a cast shadow: only the live pill casts one, so lift always means "this is the thing to do". Battery
saver or reduced transparency: the same fill at +.16 opacity, no blur (TASTE.md option E).

Day glass is darker than it looks right: lighter glass failed 4.5:1 on white text every time it was tried.

## 4. Ink (text colour)
- Over the place: dark ink `#0d1a2c` by day, white after dusk, picked by real contrast behind the text (the wallpaper
  reports it as `window.__ink`). Secondary over the place: `rgba(13,26,44,.84)` / `rgba(255,255,255,.92)`.
- On glass: always white. Secondary `rgba(255,255,255,.84)`, tertiary `.80`. Nothing dimmer than `.80` for text.
- Every text passes 4.5:1 (3:1 at 24 px and up), checked on the three test places and the stress words.
- **The only colour is the place's.** No accent colours, no green ticks or red warnings. Progress is a white fill on a
  `rgba(255,255,255,.18)` track; good and bad are said in words ("+2 kg", "2 lower than last week"). A colour is added
  only with a reason written here (a record moment may earn one).

## 5. Type: one scale, Geist
Geist is already embedded (src/native/home/look.ts). Tabular numbers everywhere a number can change.

| Role | Size / line | Weight (app file) |
|---|---|---|
| Big number (Home) | 124 | 250 → Geist 200 ExtraLight (check on phone) |
| Total number (a tab's one figure, e.g. kcal left) | 40 / 1.0 | 300 Light |
| Page title | 32 / 1.05, −.025em | 400 Regular |
| Brief | 21 / 1.24 | 400 Regular |
| Pill title | 17 | 550 → 500 Medium |
| Row title | 15.5 | 500 Medium |
| Big-number label, button | 15 | 550 → 500 Medium |
| Chip | 14 (value 550) | 400 / 500 |
| Pill subtitle | 13.5 | 400 |
| Row detail, section label, date line | 13 | 400 (label 550) |
| Tab label, Coach label, legend | 12 | 550 → 500 Medium |

No serif, no spaced capitals, no bold page titles, no grey labels on the place (labels follow ink, section 4).

## 6. Space, size, corners
- Side margin 16. Text that starts the screen (date line, brief, page title) sits at 24 so it lines up inside the glass.
- Gap between objects 12; section label 8 above its group.
- Touch: 44 at the smallest (chips, row buttons, the you button), 48 for buttons, 52 for tab hit areas, 64 for the bar.
- Corners are half the height: chips 22, buttons 24, live pill 36, bar and Coach 32, groups 26, totals 28.
- Screens leave room so the last thing scrolls clear above the bars (bar 64 + gap 26 + live pill 72 + 12 + 24).

## 7. The bar (one shape)
- An inset pill, 64 high, 16 from both sides, 26 above the bottom edge, quiet glass, live blur. Four tabs with icon and
  label: **Home, Train, Food, Health**. The active tab gets a `rgba(255,255,255,.16)` pill behind it.
- Beside it a separate 64 px glass circle: **Coach** (spark icon + the word). It opens the Coach on top of any screen.
- "You" (profile, goals, units, backup, settings) is the round button at the top right of every tab, not a tab.
- Nothing else is a bar. A running workout docks as the live pill just above the bar (same margins, 12 above it), never
  edge to edge, never a second bar. At most two floating things at the bottom: the live pill and the bar.

## 8. Buttons (one set)
- **Primary:** white pill `#fff`, ink `#0d1a2c`, 48 high, 15 px medium, soft shadow. One per screen at most, and it lives
  in the live pill when there is one.
- **Icon button:** 44 glass circle (you, add to a meal, close).
- **Chip:** 44 glass pill with a number and one fixed word; tapping opens its tab.
- **Text action:** white 15 px medium, only inside sheets for "Undo" and "Cancel".
No outlined, tinted or coloured buttons.

## 9. Home
Reading order: date line → brief → chips → the big number → the live pill → the bar.
- **Only what matters now (Omar, 6 Dec 19:48: "Some tabs should not be at 12 AM. They should just disappear on their
  own.").** Every chip, the live pill and every reminder has hours when it applies and leaves the screen on its own
  outside them, with no tap and no setting: no food pill or "Start pull" at midnight; after bedtime the home is the
  place, the date and at most one thing (or nothing). An empty slot closes up; nothing shows a placeholder instead.
  Reading: he means what sits on the screen, not the bar's four buttons, which stay put so his thumb always finds them;
  if he means the bar too, that is his call.
- **Date line:** "Sunday 6 Dec". The place's name is shown only when he arrives at a new place, not every day.
- **Brief:** written by the Coach from his data for this moment. One or two lines, 60 characters at most. It never
  repeats a number shown on the same screen and never contradicts a running workout (it reads the live state first).
- **Chips:** at most two, under the brief. Each is a number and one fixed word ("7 h 40 sleep" drops "min" to fit, "1,460 kcal left",
  "104/160 g protein", "✓ Pull 54 min"). Never a sentence.
- **Big number:** the one number for this moment (protein to go, today's lift target, time to bed) with a 15 px label
  above. Its foot sits behind the skyline. The Places page draws it itself, so it stays locked to the skyline through the
  drift, zoom and flights: the app calls `window.__num({ text, x, y, h, sink, op, color, z, font })` (docs/native-app.md
  on branch `claude/project-thread-9ui1hs`, "Today's number inside the place"). Settings: Geist ExtraLight, about 124 px
  on screen, centred, sink 20 to 30 % so the skyline grazes the foot and never covers more than a third; colour follows
  the ink (section 4), and on a bright sunset it takes the dark ink rather than fading white. Places without sky (the
  beech forest) stand it at a depth (`z`). Accepted limits: it covers clouds, stars and the wind turbines behind it, and
  lakes don't mirror it. The label is drawn by the app, above it.
- **Live pill:** hero glass, 72 high, icon well 48, title 15 characters at most, subtitle 22 at most, one white button
  with a 1 to 2 word verb ("Log food", "Start pull", "Remind me"). It changes through the day; when a workout runs, it is
  the workout (time and next set) and its button opens it.

## 10. Tabs (Train, Food, Health, You, the Coach)
- **Top:** date or context line (13) and a large page title (32) at the top left in the clear band; the you button at the
  top right. When content scrolls under it, the title moves into a 52 px quiet-glass top bar with live blur, centred,
  17 px. Never a solid band, never content reading through.
- **Body:** the thing to do now comes before history: the live pill first when it is the point of the tab (Train), or
  right after the tab's one total (Food's kcal left, Health's last night); then labelled groups. Every tab that has a next
  step for this hour shows it as the live pill (Health at night: "Bed by 23:30 / Remind me"). A group is quiet glass with rows; rows are at least 54 high with a hairline between them
  (`rgba(255,255,255,.10)`); title left, value right.
- The live workout shows in one place only: the docked live pill. Train never adds its own "back to your workout" card.

## 11. Numbers and words
- One formatter for every number, by app language: English "1,460", Danish "1.460". Never a space as separator.
- Units after a no-break space: "45 g", "54 bpm", "78.4 kg" (Danish "78,4 kg"). "%" directly after the number.
- Times 24-hour ("16:30"), ranges with spaced en dash ("23:41 – 07:05"). Durations "7 h 24 min", "55 min"; "1:03:09"
  only for a running clock. A duration and a time range never share a line.
- A sum is a number, never "≥" or "Up to". Missing data shows a word ("Not logged yet"), never a bare dash.
- Words come from the Coach's language: no developer words ("records", "Lab") anywhere he can see.

## 12. Motion
Springs are the ones in `src/motion/tokens.ts`: `calm` 0.38 s for anything that moves, `sheet` 0.35, `push` 0.42,
`quick` 0.22, `reward` for records only; press scale 0.97 on the next frame, release 150 ms. New one-off timings are a
defect.
- **Tab switch:** the bar's active pill slides with `calm`; the new page slides 24 px and fades in over the same place
  (the blurred place itself never moves or flashes). No dimmed old page on top.
- **Brief change:** old line fades up and out, new line fades in from 8 px below (`calm`); chips that stay glide to their
  new place, new chips grow from 0.97.
- **Live pill change:** the pill keeps its place and morphs its width and content (`calm`); the button label crossfades.
- **Big number change:** digits roll (numbers have weight), never a hard swap.
- **Title collapse:** follows the scroll exactly; the top bar's glass fades in as content reaches it.
- **Place change after a workout:** the 1.5 s melt from the wallpaper; UI fades to 0 during it and back with `calm`.
- Signature moments (TASTE.md section 5) each get their own spec here when they are built; none is specced yet.

## 13. The remake list, settled
From docs/native-app.md "State on 6 Dec evening" (branch `claude/project-thread-uqsbg8`):
- Mixed materials → section 3 (one smoked glass, two weights, one blur rule).
- See-through bars, text reading through, stacked bars → sections 3, 7 (bars always live blur; at most live pill + bar).
- Workout bar edge to edge → section 7 (it docks as the live pill, same margins).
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
- "You" holding only backup and a dev row → section 7 (top-right button with profile, goals, units, backup, settings),
  section 11 (no developer words).
- Coach header reading like a debug line → the Coach page uses the tab top (section 10): "Coach" title, his last-seen
  line ("Knows your last 30 days") as the context line, no counts.

## 14. Still open (needs the phone or Omar)
- His yes on this look.
- The big number in all 13 places is drawn and checked on a PC (see section 9); still to see on the S26, with one frame
  time check. Blur and banding of the frost, seen on the S26.
- Weight 250 vs Geist's 200 file for the big number.
- Workout screen layout (its own thread), and the signature-moment specs.
