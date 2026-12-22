# The Train screen

Drawn 22 Dec 2026. **One screen that joins the three layouts was sent to Omar at 17:43 and again, improved, at 19:00; no yes yet.** No app code and no motion before his yes.
Pictures, figures and source: shared folder `aven2/train-layouts-2026-12-22/joined/` (README there); the three first layouts are one folder up. Shared parts: `aven2/you-normal-2026-12-22/kit/`.

## Why it changed
The first sketch (22 Dec, night) showed one giant word over the live place and hid the rest behind swipes. His words: "the training screen, it's too minimal ...
Too minimal and too unique ... put the things in front of you ... A normal person can understand." Only the home stays minimal. The place, the frost and the motion stay.

## What the best gym apps share (App Store pages and help pages, read 22 Dec 2026)
- **Today first:** Ladder, Boostcamp, Fitbod. **Plan or week first:** MacroFactor Workouts, Nike Training Club. **Dashboard:** MacroFactor, Hevy's statistics.
- **Library first:** Hevy, Strong. For someone with a fixed week that is a choice to make every day, so ours is one tap away instead.
- **Expected everywhere:** last time beside each exercise, sets filled in, repeat an old workout, rest timer, supersets, warm-ups, plates, how-to, records,
  estimated one-rep max, volume, sets per muscle, the whole history.
- Sources: App Store listings of Hevy, Strong, Fitbod, Boostcamp, MacroFactor Workouts, Ladder, Alpha Progression, Nike Training Club; help.macrofactorapp.com
  (articles 276, 288, 322); hevyapp.com/features/gym-routines; help.fitbod.me (editing workouts); boostcamp.app/compare/workout-tracking.

## The joined screen (22 Dec, second round 19:00)
His words on the three layouts, 14:54: "I like this actually. It's not bad", but "a little more unique or creative ... maybe some icons", the overview "a scroll away", the week "implemented in a better way".
14:58: "The week can look much better ... fitness icons ... in a very good way".

- **Same positions as Food** (the screen he is happy with): title, big word, page edge and bars, so nothing jumps between tabs.
- **The week is the page's own edge**, rising as seven columns in front of the place. Height = minutes. Blue with a tick = logged, dark (white at night) = today, pale = to come, dashed "?" = not logged, never a zero.
  Every day has a drawn figure and the workout's name. Two trainings = two figures in one column. With larger phone text only today keeps its name.
- **Under it today's exercises:** a figure per movement, sets, last time, today's target on the right. "Up from" only when the weight goes up. Then Start and Other; after a saved workout View workout and Another.
- **Beside the big word: what the day trains** ("Chest, shoulders, triceps"), never the date again; after the workout "Done in 58 min".
- **One scroll down:** his workouts; the best lift with its line; his muscles on a drawn body, front and back; and the month with the same figures and a key.
  The 7 days are the full days before today until today's workout is saved.
- **Muscles:** solid blue = goal met, pale = not yet, and one line names what is behind ("Behind: legs and core"). Shades in between were not understood.
- **Strength and muscles** open one page: every main lift with its line since October, and the same body large with sets against the goal per muscle.
- **Drawn too:** rest day, wrestling day, two trainings, done, a day not logged (asks, never assumes), a friend's first day, long names, Danish, larger text.
- **First day:** no numbers and no zeros; Strength and Muscles say in words when they fill in.
- **Checked:** 13 places at four times of day and pictures in rain, snow and fog. Text on the page and bars never under 4.5 to 1.
- **The places:** in the beech forest the mist now deepens from the word up, and the sun only melts into the letters right beside it, so a long word stays whole
  (`joined/src/tools/shader-changes.diff`, only in Train's own copy of the shader).
- **Scores, second round:** GPT Astra blind, both orders, against the 17:43 version: top 8.5 against 8 (slight), scrolled 8.5 against 7.5 (clear). Beside Food (9) the top still gets 8. Claude 8.7.
  Weakest: the figures at their smallest size (redrawn since, see below). Never on a phone, no motion.
- **Tried and dropped:** the scroll in two calmer steps, a large calendar first. It lost to the one-screen overview in both orders (7 to 7.5 against 8.5).

## The training figures (one set for Train, You, Health and the workout)
His words, 22 Dec 20:10, on seeing them on You: "Yes, figures like train, they look good ... if they're in the app, I'm completely fine with that ... if you can maybe make it better, tweak them so they look even better, that would be excellent."
A yes to the figures, not to the Train screen. All 21 were redrawn at 20:30; he has not judged the new ones yet.

- **File:** `joined/figures.js` (and single SVGs in `joined/figures/`), 24 x 24, one filled shape in the text colour. The days (push, pull, legs, upper) reuse an exercise. Old set: `joined/older/sent-18-54/`.
- **One person, 21 poses.** They are generated from one body with fixed proportions (`joined/src/tools/figures/`), so a new exercise is a new pose, never a separate drawing.
- **Two strengths:** the person full, the equipment and the other wrestler at 60 %. The eye finds the person first, also at 22 px.
- **Gaps:** a thin gap where a limb crosses equipment, none where a hand holds it. With a gap at the hand the bar fell apart into dashes.
- **Rest** is a lounger with a parasol: without the parasol GPT read it as a bench crunch, twice.
- **Smallest size:** 22 px. Smaller than 20 px: a dot.
- **Checked:** GPT Astra blind, old against new in both orders: clearly the new set (small 8.5 against 7 to 7.5). Naming them at 24 px without words: 21 of 21, before 20. Claude 8.8.
  After the comparison: thinner cables, the deadlift's knees, the parasol, and a pull-up that hangs under the bar (at 27 px it had read as standing with the arms out). Named again after that: 21 of 21. Weakest: face pull and pushdown lean on their name. Never on a phone.
- **Still to draw:** leg press, leg curl, leg extension, push-up, dip, hip thrust, calf raise, walk, swim.

## The three layouts
Same sample data, same place, same look. Scores out of 10: Claude / GPT Astra (second round, stills only, never on a phone).

| Layout | What is in front | Holds it back | Score |
|---|---|---|---|
| A · today first | week row, today's exercises with last time and target, Start; workouts, strength, muscles, history on scroll | overlaps with the home | 8.3 / 8.2 |
| B · the week (recommended) | three days back, the place with today in the middle, three days ahead; doors to Workouts, Strength, History | other weeks only through History | 8.8 / 8.8 |
| C · overview | Start, coming days, strength line, sets per muscle, workouts, calendar | the busiest; today's exercises on another page | 8.4 / 8.6 |

Why B: the home already starts today's workout, so Train earns its tab by showing how lifting, wrestling and rest fit together.

## Where everything goes (the same whichever he picks)
- **Main screen:** today, the week, workouts, strength, last sessions.
- **A day:** start, move, swap for another workout, shorten to the time he has, rest instead, add a sport. Every change says "just today" or "every week", with Undo.
- **A workout:** exercises, sets, warm-ups, rep range, rest, supersets, notes, order, which days it repeats, copy, delete.
- **An exercise (one page, also opened from the live workout):** how to do it, last time, next target and why, best, estimated max, line, sessions, swap, weight step.
- **All workouts and sports. All exercises:** search, muscle, equipment, only what his gym has, own exercises, substitutes.
- **Strength:** all lifts (up, steady or stuck), new bests, sets per muscle against his usual, kilos and sessions per week, sport minutes, numbers as a table.
- **History:** calendar and months. A session: fix, note, repeat, save as a new workout or update the old one, delete. An old session is logged here too.
- **Plan:** fixed week or rotation, sport days, sessions per week, a break for sickness or holiday.

## Against old Aven
- **Kept:** fixed days or rotation, starter plan, routines, the exercise library with own exercises and swaps, sport log, session history that can be fixed and repeated, records and trends.
- **Better:** a day without a log is asked about, never called missed (missing data is not the truth); changes say how far they go; shorten to time; sport and lifting in one week.
- **New:** a break, sets per muscle against his usual, an extra session on a lifting day.
- **Moved or dropped:** calorie and body weight charts go to Food and Health; the separate wrestling and cardio tiles go into the week; no readiness score, no day streaks; exercise figures later.
- **Not in the one list (`docs/INVENTORY.md`) when checked 22 Dec:** the "only my equipment" filter, muscles and last-done date on workout rows, supersets and a note while editing a workout,
  update-or-new when saving an old session, a sessions-per-week target, a table behind each chart.

## Checked, and still open
- Checked: 9,412 texts over all 13 places at four hours, lowest contrast 5.25 to 1. Long names and nine-exercise workouts fit, with names shortened by "…".
- Open: the exercise page, a way to other weeks, moving a training to another day. Drawn after his yes, then the moving version.
