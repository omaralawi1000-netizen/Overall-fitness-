# TASTE: the tests the judges check

Omar's latest words win over this file, over older docs and over any skill (Omar, 1 Nov 2026). This file turns the "Design" and "Firm rules" parts of docs/BRIEF.md into checks a judge can run. If this file and BRIEF.md ever disagree, BRIEF.md wins and this file gets fixed.

**Blank page (Omar, 1 Nov).** Aven 2's design starts from zero. Old Aven is a reference for features, data and lessons only. Its look ("old Aven ingredients": near-black, one soft glow, clear glass, italic serif, orange accent) was retired by Omar on 9 Nov 2026: "No, delete that." It is never a brief or a rule. No colour, colour ban, material, glass recipe, orb rule, layout, navigation, typography or motion restriction comes from it. `site/lab/`, `docs/history/old-aven-review.md` and old Aven's style guide are history, not direction. Phone facts stay, as test cases.

Omar judges everything on his phone. Anything only the phone can show (blur, banding, smoothness at 120 Hz, touch feel) is marked **needs phone**, never passed or failed from headless screenshots.

## 1. The bar
- A top Apple designer finds nothing to wince at.
- Someone seeing it for the first time asks "what app is that?"
- Never generic or template-looking. Judged per screen, not by a list of banned colours.
- Every screen meets the full standard: settings, empty states, errors and rare flows included. Nothing gets a lesser version.
- No placeholders and no dead buttons. If it's in the UI, it works.

## 2. New, but obvious
- Every unusual idea passes the **5-second test**: a stranger understands the screen and the next action within 5 seconds.
- No gimmicks. Beautiful but confusing is a fail.
- Inspiration (docs/inspiration/) shows what Omar likes. Never copy a screen. If a reference can be beaten, beat it.

## 3. What Omar wants, in his words (1 Nov), checked on every screen
1. **The best-looking blur that stays smooth on his phone.** Where blur is part of the design, fix lag with a better blur method, not by removing it. → needs phone
2. **Zero banding.** Noise or dither is allowed when the blur test needs it. → needs phone
3. **See-through materials where they're beautiful.** Not everywhere by rule.
4. **Colours judged per screen** by whether they look beautiful and alive. No global colour bans.
5. **Big thumb targets.**
6. **Instant tap response:** a visible response on the very next frames.
7. **Calm but expressive motion that can be caught mid-gesture:** interruptible, velocity carried over, no restart from zero.

## 4. Motion tests
- One shared set of springs, defined in DESIGN.md once it exists. The springs themselves are new. New one-off timings are a defect unless DESIGN.md allows them.
- Off-screen animation is paused.
- Seamless settle: the last moving frame and the first still frame are the same picture.
- Browser-driven motion (Omar, 1 Nov): everything that moves on its own runs in the browser's compositor, through CSS transitions, the Web Animations API (springs sampled into keyframes or `linear()`), or Motion's hardware-accelerated springs, so it reaches 120 Hz. Never a script loop that sets a style every frame (`requestAnimationFrame`) for anything that moves: on his phone, Chrome runs those at about 60 fps (LESSONS 6). The only exception is direct tracking: while a finger drags something, it follows the finger, and the moment the finger lets go, a browser-driven spring takes over with the finger's speed. An interrupted animation hands its current position and speed to the next one.

## 4b. Materials (Omar, 1 Nov: decided by the blur test)
- **Glass is A: plain live blur.** `backdrop-filter: blur() saturate(1.5)` with a tint and an edge highlight, no grain. Omar chose it on his phone (1 Nov, final.html): next to B (the same plus about 5% grain) A keeps the colour richer and cleaner, and the grain made dark glass look grey without removing the faint rings he saw on both. Measured: live blur cost nothing over the no-blur baseline (A 64, B 65, E 65 script fps with a finger on screen; the screen showed 120 Hz). Details: docs/blur-test-plan.md.
- **Banding is checked per screen.** The risk case is a dark, slow gradient behind glass: Chrome on his phone draws in 8 bits, so such gradients can show rings. Fix the source first (draw the background dithered, like the Atmosphere sky in site/concepts/kit.js `paintSky`). Grain on the glass (B's tile, about 5%) is allowed only if a screen still shows rings after that.
- **D (a picture blurred in advance) is allowed only over a background that doesn't scroll**, such as a fixed sky, never over content that moves under it, because the page doesn't show through.
- **E (no blur: tint and an edge highlight) is allowed where blur isn't beautiful**, and as the fallback for battery saver or reduced transparency.
- **C (a blurred copy of the page) is not used**: it was the heaviest method and the only one that stuttered (4 hitches, worst frame 67 ms).
- Judges flag rings behind glass (→ needs phone), backgrounds drawn without dithering behind glass, and D over moving content.

## 4c. How things open (Claude's wording, 24 Dec; Omar on the idea behind it, 17:19: "Yes, to make it look good")
His question: "the most logical way to have, if it's a small pop-up or full screen pop-up" (24 Dec 17:18). One test decides: **does he change one thing, or does he look?**

| | When | What it is |
|---|---|---|
| **In its place** | One tap says it all | Nothing opens. The glass of water fills, the row unfolds, the bar at the bottom says what happened, with Undo. |
| **Small pop-up** | He sets or picks one thing and is back | Grows out of what he tapped. The screen stays visible behind it. At most about half the screen high, never the full width, and **it never scrolls a list** (a number wheel may turn). |
| **Full screen** | He reads, compares, searches or changes several things | The widget or card itself grows until it is the page, and shrinks back into its own place. |

Laws that hold for all three:
1. **If it would have to scroll, it is a full screen.** That settles every case nobody thought of.
2. **Never a pop-up on a pop-up.** If a small one needs more, that same glass grows to the full screen. A small one may open over a full page (the + on the Weight page).
3. **The widget is the button.** Tapping a widget opens its page from every size, small, square, wide, big or out of a stack; it is the same page and the same movement. A + on a widget is the quick way: it opens the small pop-up and never the page.
   **He can choose, widget by widget** (24 Dec 17:22: "when I have a small widget, it can still animate very good into a pop-up or full screen or something like that if I set it to that, so it animates everything"). While editing, each widget has one switch: opens as a pop-up, or full screen. It starts on full screen. The pop-up is the top of that same page in a smaller glass: the number, the chart, one line from the Coach. Pull it up and the same glass grows into the full page.
4. Deeper in a page (a night in Sleep, a set list in a workout) the line he tapped opens in the same way. Back goes one step up, the X closes the whole page.
5. The phone's Back, a swipe down, the X and a tap beside it are the same movement: back into where it came from. If he has moved or resized that widget meanwhile, it goes back to where it is now.
6. Frosted from the first picture. Name, picture, number and line travel; nothing is swapped for a copy.

Every place in the app:

| Small pop-up | Full screen | In its place |
|---|---|---|
| Log a weight | A Health widget: Sleep, Heart, Steps, Workouts, Recovery, Weight, All your data | A glass of water |
| How much of one food | A night, a day, a workout, a year inside those pages | Log my usual |
| A meal he has eaten: change, eat again, delete | Add food (it searches) | Skip a meal |
| Adjust today's training | An exercise: how to, its history, swap | Done with a set |
| A day still to come: move it, rest | A day that has passed | Tap a reminder on or off |
| A note | Your week and the month | Pick another week |
| Camera, barcode | A goal and what it stands on | Ask the Coach (it answers on the screen he is on) |
| The little calendar | The weekly review | |
| You, behind the round button: goals, Settings, Watch | Settings, the Watch | |
| Write down a night the watch missed | The running workout | |
| Log wrestling: three words | | |
| Which widget to add, while editing | | |

**Between the four tabs (Omar, 31 Dec):** one movement for everything on the screen. To Train the wallpaper pulls back and shows the gym, the old number sinks behind the land and the word comes in; the way back is the same in reverse; Food and Health are of the same family. The tap answers in the first picture, about 0.7 s in all, quick at first and soft at the end, and it can be turned round or tapped over at any moment. Nothing is swapped in one picture.

His own words that this has to keep: Health's widgets are pages, "a little pop-up is not worth it" (23 Dec 23:47); the weight is "Like a little pop-up" (24 Dec 16:15); camera and barcode, "It's not a full screen", and profile and calendar the same way (23 Dec 01:10); never a sheet over the full width, "It's not widgets anymore" (23 Dec 22:19); "it still needs to expand in a very good way in every size" (23 Dec 17:26). Everything else in the table is Claude's placing.

## 5. Signature moments
These get the most care, and each has its own motion spec in DESIGN.md:
- the Coach listening and answering
- ticking a set
- the rest timer
- finishing a workout
- the Coach's reply arriving
- a new record
- opening the app in the morning

## 6. Gym reality
- Ticking a set takes exactly one tap. No swipe or long-press ticks a set (a test, Omar 1 Nov).
- Language: Danish and English for every string. Metric units, DKK, Danish foods first.

## 7. The phone: test cases (firm)
- Galaxy S26 Ultra, Chrome, installed as a PWA. 120 Hz, 384 css px wide, DPR 3.75. Judge layouts at 384 px wide.
- Target 120 fps. No flicker, no black frames, no layout jumps. Ever.
- Known problems, to be solved by design from day one (facts in docs/LESSONS.md 1–10), not patched later:
  - Soft gradients and blur show **banding** in its Chrome. → needs phone.
  - Adding or dropping layers mid-animation causes **black frames**. Layers that animate exist before the motion starts and stay until it ends.
  - Blur has a performance cost. Count blurred layers and measure them on the phone. → needs phone.
- The PWA must feel installed, never like a website (no tap flash, no text selection on buttons, no 100vh jump, no zoom on input focus, safe areas respected).

## 8. Data and keys (firm)
- Storage: every localStorage key and IndexedDB name starts with `a2` (Omar, 27 Oct; never `aven…`, because old Aven's "Delete everything" wipes every key starting with `aven`). Never write to Aven's keys or databases; they are only read, during the one-way import.
- Import from Aven is one-way and read-only: Aven's backup file, plus a one-tap "copy my Aven data in".
- Never commit real data: the repo is public. Tests use fake data built from Aven's backup format.
- API keys are typed into Settings and stay on the phone: never in code, commits, logs or backups. The Gemini key the environment injects as a header is only for tests and is never put in code, commits or logs.
- The app works without paid services; AI keys stay optional.

## 9. Build rules that affect what judges see
- Port the logic, rebuild the UI. Every screen, component and style is new. Old Aven's glow/dither code isn't ported; new noise or dither is fine when the blur test shows it's needed.
- Once DESIGN.md is approved, it changes only by proposal (reason, before/after, Omar's yes). A silent change to it is a defect.
- Playwright through the npm package in scripts, not the Playwright MCP.

## How a judge reports
- Score 1–10.
- Defects listed most serious first, each with: what is wrong, where (file:line or screenshot + timestamp), and the smallest fix.
- "needs phone" for anything in sections 3, 4 or 7 that only the real phone can show.
- Judges never edit files.
