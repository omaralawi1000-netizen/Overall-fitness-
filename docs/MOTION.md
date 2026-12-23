# How Aven moves

The one motion guide, for every screen (Home, Food, Train, Health, Workout, You). Made 22 Dec 2026. If another file gives a
different spring, press or buzz, this one wins. What belongs only to the home's own scene stays in `docs/DESIGN.md` 0.6.

**His words (22 Dec).** "how things start off fast and slow down at the end. So it feels like very human and good." ·
"Every animation has to be seamless and connected, like Apple does." · On Apple: "we can also make it better our own." ·
On the clips he hearted: "Take it with a grain of salt ... Some of the animations you've done here are actually better."

**Status.** The moving home is the only motion he has said he loves. The numbers here are Claude's, taken from that home
and from Apple's rules. The formulas and the opening, catching, swiping and
number moves pass in a browser at both sizes (section 7). Omar felt the four moves of `touch/` on his own phone on 22 Dec:
"Very good, very good. It needs still a lot of polish." His next words became rules 7 and 11. The version with the new landings
ran at 60 on the OnePlus, and he said on 23 Dec: "Yes, they feel good now. It's just the button can be a little faster."
So buttons got quicker numbers here (`button`, and the menu out of a button at .54). Those numbers are Claude's reading, not felt yet;
the `touch/` page keeps the old ones, he said it needn't change.

## 1. The rules
1. **Answer the finger at once.** Something shows on touch down, on the next frame. The action happens on lift.
2. **Fast start, slow end.** Use a spring from section 2. Never a slow start (ease-in), never a pause before moving.
3. **What you touch is what moves.** The tapped thing becomes the next thing. Never swap two pictures or cut.
4. **It goes back where it came from,** along the same path.
5. **You can always grab it.** Tap, drag or go back in the middle of a move and it turns from where it is, at the speed it
   has. Never lock the screen until a move ends. The data changes at the tap, not at the end of the move.
6. **While a finger is down, it is 1:1.** On lift, the move goes on at the finger's speed.
7. **A tap lands softly, a throw lands with a bounce.** Tapped or closed with the cross: no overshoot. Swiped or thrown: it arrives
   with speed and its place gives way a little (section 3, landing). Never a hard stop at the end: that is what feels stiff.
8. **What he does often is short.** Logging, tabs and plus or minus never make him wait. Long moves are for rare moments.
9. **One big move at a time.** Everything else stands still or fades. The place behind never jumps, flashes or gets a dark lid.
10. **At rest, only the place lives.** No looping buttons, cards or icons.
11. **What lands is felt by what is near it.** The seat dips, its neighbour gets a nudge just after, what stands on it hops one by
    one. Only for a throw and for a big moment like Log set, never for plus and minus. His words: "it's supposed to bounce a little.
    It doesn't feel alive."
12. **The last moving frame is the resting screen.** Nothing is swapped, sharpened, shadowed or cropped at the end. His words on
    Food, 23 Dec: "your biggest problem right now is that when it settles, it has a different screen". How: section 7, settling.

## 2. The springs
Response = how quick it feels, in seconds. Damping 1 = no overshoot. Mass is always 1.

| Name | Use it for | Response / damping | Stiffness / damping | within 10 % | within 1 % |
|---|---|---|---|---|---|
| `press` | finger down on a button | .16 / 1 | 1542 / 78.5 | 0.10 s | 0.17 s |
| `release` | finger up again, for large things; a small button uses `button` | .34 / 1 | 341.5 / 37.0 | 0.21 s | 0.36 s |
| `small` | icons, ticks, lifting a tile, words changing hands | .30 / 1 | 438.6 / 41.9 | 0.19 s | 0.32 s |
| `move` | **the default:** rows, bars, tabs, a sheet changing height | .38 / 1 | 273.4 / 33.1 | 0.24 s | 0.40 s |
| `open` | a tile, card or sheet opening | .46 / 1 | 186.6 / 27.3 | 0.29 s | 0.49 s |
| `close` | the same thing going back | .40 / 1 | 246.7 / 31.4 | 0.25 s | 0.42 s |
| `flick` | open or close **after a flick** | .40 / .82 | 246.7 / 25.8 | 0.20 s | 0.38 s |
| `thrown` | going back **after any swipe or throw**; ends in a landing | .36 / .78 | 304.6 / 27.2 | | |
| `button` | a small button let go: quicker than a landing (his words, 23 Dec) | .26 / .55 | 584.0 / 26.6 | | |
| `bounce` | the landing: a seat, small hops | .34 / .48 | 341.5 / 17.7 | | |
| `lens` | the glass lens under the chosen tab | .36 / .86 | 304.6 / 30.0 | 0.19 s | 0.26 s |
| `number` | digits of a changed value | .62 / 1 | 102.7 / 20.3 | 0.38 s | 0.66 s |
| `number`, workout | the weight you lift: quicker, and it stretches a little at the top | .46 / .70 | 186.6 / 19.1 | | |

- The last two columns: from standing still, the time until it stays that close to its end. `lens` and `flick` pass it by
  about 0.5 and 1 %. `number` is for a big calm number; one that is tapped fast (plus, minus) uses .42.
- **Own formula:** stiffness = (2π / response)², damping = 4π × damping ratio / response.
- **Small fades may be fixed in time:** under 300 ms, under 24 px, and nothing a finger can grab. Use
  `cubic-bezier(.2,.7,.2,1)`. Old content out in 160 ms, new content in over 300 ms while rising 8 px or less.
- **Even speed (linear) only for real time,** like the light during a rest.
- A new number needs a reason written in the screen's own doc. The home's scene has its own (DESIGN.md 0.6).

## 3. What each movement does

**Tap a tile, card, picture or bar: it grows into its page.** `open`, back with `close`.
- Finger down: buttons shrink to .955, bare icons without a plate to about .88 (less can't be seen), tiles to about .98, rows only light up.
- On lift the page is drawn exactly on top of the tile (same place, size, corners, colour) and the tile hides in that same
  frame. One value from 0 to 1 drives everything.
- **All four edges run on the same value,** so it is one movement. Wide first and then tall felt to him like "two different movements,
  like to the side then up" (Home, 22 Dec). Draw the growing tile as its own sheet above its neighbours.
- **The neighbours: fade or push?** If the place still fills the screen without them (Home's widgets), they fade out in the first third
  while the tile grows over them. If they are the screen (a list, like Food), the growing thing pushes them out of the way at full
  strength; fading them left an empty page for 0.1 s.
- What both have (number, picture, bars, line) travels across. Other old text is gone by 25 %. New text comes between
  35 % and 80 %, so the card is never empty: something he knows is always on its way.
- **Words and pictures never cross.** If a picture's path runs over text, the picture starts sideways a little later, and the text
  shows only where the picture isn't: tie its opacity to the free space between them, 0 at 2 px and full at 26 px.
- **A panel is never empty on the way.** Something from the new page is there from about 25 %, and on the way back until 30 % is left.
- **A list moves as one.** Every block goes the same distance; only the fades may be staggered, or the rows run over each other.
- New text hangs from the thing that travels and moves with it. If it stands still and waits, the number runs over it.
- Going back, measure where the tile is **now**. The list may have scrolled or changed. If the tile is gone, shrink a
  little and fade.

**Tap a plain text row or a setting:** the page slides in from the right and goes back to the right. Same two springs.

**Glass that splits (a small menu out of a round button).** One value from 0 to 1, spring .54 / 1 open and .40 / 1 back.
To 0.56 a drop rises out of the button and a neck holds them together, thinner and thinner. At 0.56 it lets go: both halves
get a small jolt (.42 / .42, a few px) and one buzz of 5. From 0.5 the drop opens to all sides at once. The rows come from
the button's side, one by one, from 0.66. The glass is clear while it moves and frosts as it lands. Closed with a tap, back is the same film
backwards. Thrown down, it gets narrow and falls into the button as one piece, and the button takes the bounce. Only for a round button that opens a short menu; never for a page.

**A small tool out of its icon (camera, barcode, voice, profile, calendar).** From Food's page, not judged by Omar yet; sizes and places
are in `aven2/shared-glass-2026-12-23/README.md`. It starts as the icon's own 48 px circle, all four edges and the corners on one
value. `open`, `close`, and `thrown` when swiped away. The icon's sign fades to an X in the same spot, a picture is there from the first
frame, words fade in from 12 to 62 %. The page behind stands still under a light shade. A result changes the pop-up's height; it never closes and
opens again, and a photo turns into the result inside it instead of shrinking away on an empty panel. Logging from it is one move: the pop-up
becomes the logged tile (proposal, not built).

**A page that rests on a panel (Food):** scrolling up takes the panel all the way to the top, its corners going from 30 to 0 on the
same value as the scroll. It never stops half way with the content cut off under it (his question, 23 Dec).

**Sheet:** comes from the bottom, or out of the button that opened it. It follows a finger down 1:1 from anywhere that
isn't scrolling. A list longer than its sheet scrolls first and then takes the sheet along in the same pull. From then on the list's
own scrolling is stopped, or both move. After such a scroll a flick closes only if the sheet itself has moved over 60 px. Pulled past its top it gives a little (rubber band, section 4).

**Swipe:** the thing goes the way the finger goes. A small tug at the start shows where it will end. Section 4 has the numbers.

**Log:** counts at the tap, with Undo in the same place. The thing he logged goes to where it counts, then the number
rolls. He can already do the next thing. Undo plays the same path back.

**A number changes:** only the digits that differ roll, `number`. Up when it grows, down when it shrinks. Quick taps aim
the same roll at the newest value. They never line up in a queue. The new digit starts up when the old one is nearly gone, so there is no empty moment. A clock
is different: only the digit that ticks changes, by a short fade with a 10 % move.

**Big number into the header on scroll:** it follows the scroll exactly, without a spring. If the finger lets go half way,
it settles to the nearer end.

**Plus and minus:** act on lift, so a pull that starts on the button changes nothing. Held for 0.34 s it runs by itself.

**Change tab:** the lens slides (`lens`), the new page comes in 24 px or less with a fade, `move`. The place stays.

- **The word changes colour exactly where the lens covers it.** The same words lie on top of each other twice, light and dark, and the
  lens cuts the upper ones. So a letter can be half and half on the way. Never a colour fade beside a sliding lens. Also for
  switches with two or three choices. Only needed where the chosen word has another colour.

**A widget changes size.** The bigger size shows **more**, it isn't the small one stretched.
- Both sizes are laid out before it moves. One value, `move`, drives all four edges and every neighbour. The edge uncovers the new
  parts as it passes, and covers them again on the way back. Nothing is squeezed or cut off at rest, and nothing fades in after it has stopped.
- What both sizes have (icon, name, number) keeps its size and glides to its new place. A picture is cropped, never stretched.
  What sits in a corner stays that far from its corner. Something only the small one has is gone by 40 %.
- **The gap never changes.** What the widget takes is what the others give, in the same frame. One that has to go to the next row
  glides there behind the growing one, which lies on top.
- Pulled by its corner it follows the finger 1:1 and settles in the nearest size. Turned round half way, all of it turns together.

**Lists:** neighbours glide to make room, `move`. A removed row stops taking up room at once, so the others close the gap **while** it
fades in 160 ms, not after. When several things come in, at most five,
30 to 40 ms apart, all started within 0.2 s.

**Hold to move, hide or swap:** the tile lifts a little while he holds, so he knows something is coming. At 0.45 s it buzzes
and is his. It follows 1:1, the others glide away with `move`, and it lands with the finger's speed. A normal button does
the same job.

**Android back:** button or edge swipe runs exactly the same close.

**Less motion switched on in the phone:** everything becomes a 0.2 s fade to the same end. Nothing flies, rolls or drifts.

**Landing: something swiped or thrown home.** His words on the first version: closing with the cross "feels fine", but swiped down
"it doesn't feel alive". The cause was a hard stop: the end was cut off at 0, so all speed vanished in one frame.
- Go home on `thrown`, starting at the finger's speed. When it touches its place, stop it there and hand its speed to the seat:
  push = 130 + 240 × (1 − e^(−speed / 900)) px per s on `bounce`. That is a dip of 4 to 11 px (`hit()` in `motion.js`).
- In the dip the tile gets a little lower and wider. The bar under it gets 45 % of the push 0.05 s later. Bars or dots on it hop
  one by one, 0.02 to 0.045 s apart. One buzz of 8 in the frame it lands.
- It must travel, not only shrink: its lower edge goes down too, never up against the finger, and never over another button.
- Pulled past its place with the finger, it gives like a rubber band (section 4), also at the small end.

**A big moment: Log set.** Cause and effect, in this order: the button springs back, the weight drops behind the land, it hits
(buzz 16, a ring of light runs over the water, the glass edges light up), the glass and the bars bob just after, and the
new numbers jump up one by one, 0.035 s apart. The screen has no number for less than 0.1 s.

## 4. Fingers: the numbers
px here means CSS px on the web and dp in the app.

| What | Value |
|---|---|
| It counts as a swipe after | 10 px (Home's day: 7). Then follow from that point, so nothing jumps |
| Finger speed | measured over the last 90 ms, and the point just before; 0 if the finger stood still for more than 70 ms. Take a sample on down, every move and lift, with the event's own time, not the clock when your code runs |
| Where it will land | position + speed × 0.5 s (speed in px per s). Pick the nearest stop to **that**, not to the finger. A clear flick (over 450 px per s) always goes its own way |
| Past the end (rubber band) | `(1 − 1 / (x × .55 / size + 1)) × size`, x = how far past. Let go at the speed the thing had, not the finger |
| Never too fast | one flick moves at most one page, or two moments on Home |
| Keep clear | no own sideways swipe within 24 px of the left or right edge, or inside Android's own back zone if that is wider |
| Touch size | 48 px or more. He can slide off to cancel and slide back on |
| Every gesture | also has a plain button |

## 5. The buzz
Same buzz, same meaning, in the exact frame it is seen. If it isn't in the table, it doesn't buzz.

| Meaning | Web, ms | In the app (Android's own) |
|---|---|---|
| passing a step or a moment | 5 | `Segment_Tick` |
| undo; something thrown lands in its place | 8 | `Gesture_End` |
| logged, set done | 12 | `Confirm` |
| start a workout | 14 | `Confirm` |
| picked up after a hold; the weight hits after Log set | 16 | `Long_Press` |
| workout finished, new record | 20 | `Confirm`, in the frame it lands |
| typing a key | 5 | `Keyboard_Tap` |
| rest is over (the phone may lie on the bench) | 40, 70, 40, 70, 90 | a pattern of its own |
| can't do that | none, a small shake | `Reject` |

## 6. Five moments that are Aven
The hearted clip and our own version were laid side by side and the better one was kept. Ours won all five: in a clip the
effect lies on the screen, in ours the thing itself moves. **Each happens only in its own place.**

| Moment | Better one | What to take from the clip |
|---|---|---|
| **1. The number rises and sets.** It comes up from behind the land, the light runs through the day | **Ours, he loves it** (Home). Clips: `r2n-solar-dial-day-scrub`, `60fps-push-rep-digit-roll` | nothing, ours is ahead |
| **2. What you tap becomes the page** | **Ours** (Home's swipe up, Food's second round). Clip: `r2-days-card-to-page` | the picture is the first thing you follow; the words change once it is on its way |
| **3. Food falls into the bowl** when you log it, piece by piece, then the number rolls | **Ours** (Food). Clips: `r2-eimi-card-sheet-to-list`, `r2-family-continue-confirm` | the amount itself travels to its new row |
| **4. The bar lifts and lands** when a set is done | **Ours** (Workout). Clip: `60fps-not-boring-hold-to-tick` | the feeling of weight: it lands once, hard, then is still |
| **5. Rest is sunlight crossing the floor** and touching the bar at zero | **Ours** (Workout, he likes the floor). Clips: `web-headspace-breathing`, `galleries-watch-breath-countdown` | nothing, ours also tells the time |

- Only 1 is loved. He likes the gym floor as a look; its motion, and 2, 3 and 4, wait for his verdict.
- These are the extra. **The everyday moves in section 3 come first** (his words, 22 Dec: "Focus on the little details after
  we did the fundamentals"). A screen that fails section 8 gets no special moment.
- **Later, not now:** records. Two hearts to start from: `r2-tick-games-apple-badge-flip` and
  `r2-tick-games-cred-milestone-glow` (a metal object you can turn). No confetti.
- The Coach has no moment here on purpose. He wants to start that himself.
- All hearts stay a library, never a rule. Beat them or leave them. Clips are never copied in and never in git.

## 7. Building it

**Ready to use:** `aven2/motion-2026-12-22/` in the shared folder. `touch/` is a page with four of these moves to feel. `motion.js` has every number and formula here (springs,
finger speed, landing, rubber band, grow), `index.html` is a plain test page with a "10 times slower" button, and
`node check.cjs` taps, drags and interrupts it and answers yes or no. Copy what you need. A screen that already moves well
keeps its own code and only takes the numbers.

**Web sketch**
- One spring value drives a whole move. Read its live value and speed when something interrupts.
- One slow frame must not break it: a flick still counts when only one move arrived.
- Move with `transform`, `opacity` and `clip-path`. Never animate width, height, top or the blur strength.
- One big live blur at a time. Freeze the place while a page opens over it.
- Prepare pictures before the move, in a worker. Nothing heavy in the first 100 ms after a tap.
- A canvas at opacity 0 is not put on the screen, so its fade-in starts on black. Draw about three frames first, then fade.
- The first second: film from the very first paint. Start on a tiny blurred picture of the place, inside the page itself, then the whole
  screen at once, and let only the live place and the big number come late. If the blur fails, use the sky's own colours, never gray.
- Changing tab: the old title is gone (about 0.1 s) before the new words start (0.23 s). The tab bar never fades while a panel passes
  behind it. Food does both; its numbers: `aven2/shared-glass-2026-12-23/README.md`. Not yet judged by Omar or tried on a phone.
- Where nothing scrolls: `touch-action: none` and also `touchmove` with `preventDefault`, or Chrome swallows taps for about a
  second after a flick (seen on our own phones). In a list, a sideways swipe uses `pan-y pinch-zoom` instead. More phone facts: `aven2/shared-speed-2026-12-22/FIXES-22-DEC.md` in the shared folder.
- A box with a mask or opacity under 1 around a blurred layer switches that blur off. Fade the blurred layers themselves.
- In a shader, read a picture with `textureLod` when it happens inside an `if` or a loop. With plain `texture` the OnePlus drew thin white
  boxes around every digit; a normal computer shows nothing wrong.
- Never a list of single floats (`uniform float a[12]`) read inside a loop: on the OnePlus the values came back far too big. Use a list of
  `vec4` and read `.x`. Both faults only show on the phone, so look at a sharp screenshot from the OnePlus, not only at the numbers.
- Never cut a spring off at 0 or 1 to hide the overshoot. Either let it pass, or hand the speed on (section 3, landing).
- A label that changes twice quickly must end on the last word: remember what it should say, not only what it says now.
- A spring may switch something off only when it has really stopped, or the last frame jumps.

**Settling (rule 12).** Seen by filming Food frame by frame: every page stood still and then hopped once, 0.65 to 0.75 s in.
- Text between two pixels is soft and snaps sharp when the move stops. From about 98.5 % set text to whole device pixels, counted from
  where it really lies: `round((base + x) * dpr) / dpr - base`, and scale 1 once within 0.012. Never round a picture, it would step.
- Let a 0 to 1 spring without a bounce aim 0.0018 past its goal and stop when it gets there. Then it arrives instead of creeping the last pixel. Let the edges arrive a hair early (value × 1.004), or a thin line of the page behind stays.
- Going home, the tile's own words, thin lines and shadow ride along and take over between 42 and 10 %. A bigger, bolder copy that is swapped
  at the end is what looks like "a different screen". A shadow is mixed from one to the other, never switched on.
- Proof: compare each frame with the one before. The last ones must fade out evenly, with no late peak. Food's fifth round does all this
  and went from 1.2 to 0.0, day and night. Not checked on a phone.
- Check the evening too: there the tiles are narrow, and a picture that runs faster than its panel's edge gets cut in half on the way.
- A word and its copy never show together, or it looks bold for a moment. Swap them in one frame, at the same spot.
- A number and its title keep their order on the way. If one is faster, look at the move in both directions.

**The app (React Native, Reanimated)**
- `withSpring(to, { mass: 1, stiffness, damping, velocity })`. **Always give mass 1.** In version 4 the built-in mass is 4 and makes every
  number in section 2 wrong. In the repo: `appleSpring(response, 1 − damping)`.
- Give `velocity` on every release, in the same unit as the value (for a 0 to 1 value: px per s ÷ distance).
- Animate transform, opacity, colour and corner radius. They are the cheap ones. Width and height go through
  layout, so for "grow" try one floating box with a page of fixed size inside, and measure it first. Not tried yet.
- Tap things with the gesture handler's Pressable. Buzz with `performAndroidHapticsAsync`.
- The app's old `sheet` .35, `push` .42, `quick` .22 and 150 ms release give way to section 2 when each screen is built.
- Android's finger-following back preview is not checked yet. Until then back runs `close`.

**Glass.** On the web: one WebGL2 canvas that draws the place and all glass on it, with words and buttons as normal HTML on top
(`touch/` in the shared folder). Shapes that join and split are one formula, never two pictures. This is also how Liquid
Glass UI (liquidglass.onemorethink.dev, MIT) does it, and we only learned from it. It is made for a place we draw ourselves; it
can't bend ordinary HTML that moves behind it. In the app its parts can't be used: the same shape has to be redrawn as a
shader (Skia is the likely way). Not tried yet, so no app screen may depend on the split until it has run on the OnePlus.

**Speed:** a new frame every 16.7 ms on the OnePlus (60 a second), 8.3 ms is the aim on his S26 (120). Measure with a frame
trace; a film is only for looks. A big `open` over 700 px jumps up to 59 px in one frame at 60. That is fine for one big soft
thing, but thin lines and small text must fade while it is fast.

## 8. Check your own screen
Do this at 412 × 892 and 360 × 708. A no is a fault to fix before he sees it.

1. Press and hold every button: does it answer at once? Slide off: is it cancelled?
2. Slow the page down ten times and open everything. Does the thing you touched become the new thing? Any cut, double
   picture, empty card, squeezed text or picture, text over text or over a picture, flash or jump in the first or last frame?
   Lay the last moving frame on the resting screen: same picture, by day and at night, opening and closing?
3. Close it. Does it land exactly on the spot it came from, also after the list was scrolled or changed?
4. Tap close, back or drag at 100 ms into an opening. Does it turn from where it is, without a jump or a wait?
5. Drag slowly, stop, let go: does it go to the nearer end? Flick: does it carry on at your speed, and land with a small bounce?
6. Drag too far: does it give, more and more stiffly?
7. Tap plus five times fast: right number, no queue? Tap Log twice by accident: one log. Log two different things fast: two logs.
8. Log, then Undo at once. Same path back, right sums?
9. Do the most common thing ten times in a row. Is anything in the way or getting old?
10. Wait ten seconds. Does only the place move?
11. Turn on "less motion". Does everything still work with fades?
12. On the OnePlus: 60 steady in a frame trace while something moves?

## 9. Ideas from the moving clips, not decided
Looked through on 22 Dec for the screens that want them. Each has to earn its place in its own screen.
- **Today, progress:** finger on a graph lights only the piece it touches and the rest dims (`r2n-revolut-glow-graph-scrub`).
- **Tick a set:** the done set folds into one line and the next opens in the same spot (`r2-tick-games-google-setup-steps`).
- **How hard was it:** one thumb over a rising hill, and the word changes with it (`60fps-apple-effort-slider-colour`).
- **Numbers typed in:** the new digit drops in from below while the rest makes room (`60fps-family-keypad-digits`).
- **Sheets:** one sheet that changes height and content instead of a second one on top (`r2-family-tray-heights`).
- **Something rare is done** (a workout finished, a week closed): a wave of light starts at the button and runs up through the card in
  about 0.35 s. Text bends and blurs only in the narrow band it passes, and behind it the new content already stands. The light
  dies out at the edges over 0.6 s and the button never moves. For us only in the place's own light, never rainbow, and never
  for a set or a meal. It needs a shader and has to be measured on the OnePlus first (`libraries.dev`, Distortion waves).
- **Coach, for when he starts it:** a soft glow that rises with the voice from the bottom edge of the ask bar
  (`libraries.dev`, Voice); old value crossed out, new one beside it, Apply becomes Undo in the same button
  (`r3-warm-ember-coach-apply-undo`); the ask bar opens into the talk (`web-dribbble-halden-ask-bar`).

## 10. Where it comes from
Read directly on 22 Dec: Apple's design guide on [motion](https://developer.apple.com/design/human-interface-guidelines/motion),
[haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) and
[gestures](https://developer.apple.com/design/human-interface-guidelines/gestures) (most of it), and Apple's talks
[Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/),
[Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158/),
[Enhance your UI animations and transitions](https://developer.apple.com/videos/play/wwdc2024/10145/) and about 60 % of
[Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/).
- **From Apple:** answer at once, always interruptible, same path back, no overshoot on a tap, about 80 % damping after a
  flick, land by speed, 10 px before a swipe, short motion on frequent things, a buzz that matches what is seen.
- **Not from Apple:** the seconds in section 2 (our loved home), the .55 rubber band (measured by others), the five moments.
- **From his links of 23 Dec** (`docs/inspiration/web-references.md`): the widget that uncovers more, the even gap, the word under
  the lens, the gap that closes during the fade. The clips were read frame by frame. The springs are ours; nobody has felt these in Aven yet.
- Our own sources: the loved home (`aven2/home-rises-LOVED-2026-12-22/`), his hearts (`docs/keepers.md`,
  `docs/inspiration/motion-library.md`).
