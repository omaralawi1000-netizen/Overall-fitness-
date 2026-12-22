# How Aven moves

The one motion guide, for every screen (Home, Food, Train, Health, Workout, You). Made 22 Dec 2026. If another file gives a
different spring, press or buzz, this one wins. What belongs only to the home's own scene stays in `docs/DESIGN.md` 0.6.

**His words (22 Dec).** "how things start off fast and slow down at the end. So it feels like very human and good." ·
"Every animation has to be seamless and connected, like Apple does." · On Apple: "we can also make it better our own." ·
On the clips he hearted: "Take it with a grain of salt ... Some of the animations you've done here are actually better."

**Status.** The moving home is the only motion he has said he loves. The numbers here are Claude's, taken from that home
and from Apple's rules. Tested in a browser where it says so, not yet on a phone.

## 1. The rules
1. **Answer the finger at once.** Something shows on touch down, on the next frame. The action happens on lift.
2. **Fast start, slow end.** Use a spring from section 2. Never a slow start (ease-in), never a pause before moving.
3. **What you touch is what moves.** The tapped thing becomes the next thing. Never swap two pictures or cut.
4. **It goes back where it came from,** along the same path.
5. **You can always grab it.** Tap, drag or go back in the middle of a move and it turns from where it is, at the speed it
   has. Never lock the screen until a move ends. The data changes at the tap, not at the end of the move.
6. **While a finger is down, it is 1:1.** On lift, the move goes on at the finger's speed.
7. **A tap never overshoots.** Only a flick may, by about 1 %.
8. **What he does often is short.** Logging, tabs and plus or minus never make him wait. Long moves are for rare moments.
9. **One big move at a time.** Everything else stands still or fades. The place behind never jumps, flashes or gets a dark lid.
10. **At rest, only the place lives.** No looping buttons, cards or icons.

## 2. The springs
Response = how quick it feels, in seconds. Damping 1 = no overshoot. Mass is always 1.

| Name | Use it for | Response / damping | Stiffness / damping | 90 % there | 99 % there |
|---|---|---|---|---|---|
| `press` | finger down on a button | .16 / 1 | 1542 / 78.5 | 0.10 s | 0.17 s |
| `release` | finger up again | .34 / 1 | 341.5 / 37.0 | 0.21 s | 0.36 s |
| `small` | icons, ticks, lifting a tile, words changing hands | .30 / 1 | 438.6 / 41.9 | 0.19 s | 0.32 s |
| `move` | **the default:** rows, bars, tabs, a sheet changing height | .38 / 1 | 273.4 / 33.1 | 0.24 s | 0.40 s |
| `open` | a tile, card or sheet opening | .46 / 1 | 186.6 / 27.3 | 0.29 s | 0.49 s |
| `close` | the same thing going back | .40 / 1 | 246.7 / 31.4 | 0.25 s | 0.42 s |
| `flick` | open or close **after a flick** | .40 / .82 | 246.7 / 25.8 | 0.20 s | 0.38 s |
| `lens` | the glass lens under the chosen tab | .36 / .86 | 304.6 / 30.0 | 0.19 s | 0.26 s |
| `number` | digits of a changed value | .62 / 1 | 102.7 / 20.3 | 0.38 s | 0.66 s |

- **Own formula:** stiffness = (2π / response)², damping = 4π × damping ratio / response.
- **Small fades may be fixed in time:** under 300 ms, under 24 px, and nothing a finger can grab. Use
  `cubic-bezier(.2,.7,.2,1)`. Old content out in 160 ms, new content in over 300 ms while rising 8 px or less.
- **Even speed (linear) only for real time,** like the light during a rest.
- A new number needs a reason written in the screen's own doc. The home's scene has its own (DESIGN.md 0.6).

## 3. What each movement does

**Tap a tile, card, picture or bar: it grows into its page.** `open`, back with `close`.
- Finger down: small buttons shrink to .955, tiles to about .98, rows only light up.
- On lift the page is drawn exactly on top of the tile (same place, size, corners, colour) and the tile hides in that same
  frame. One value from 0 to 1 drives everything.
- It gets wide first (done by about 40 % of the way), then tall. That keeps the outline clean.
- What both have (number, picture, bars, line) travels across. Other old text is gone by 25 %. New text comes between
  35 % and 80 %.
- Going back, measure where the tile is **now**. The list may have scrolled or changed. If the tile is gone, shrink a
  little and fade.

**Tap a plain text row or a setting:** the page slides in from the right and goes back to the right. Same two springs.

**Sheet:** comes from the bottom, or out of the button that opened it. It follows a finger down 1:1 from anywhere that
isn't scrolling. Pulled past its top it gives a little (rubber band, section 4).

**Swipe:** the thing goes the way the finger goes. A small tug at the start shows where it will end. Section 4 has the numbers.

**Log:** counts at the tap, with Undo in the same place. The thing he logged goes to where it counts, then the number
rolls. He can already do the next thing. Undo plays the same path back.

**A number changes:** only the digits that differ roll, `number`. Up when it grows, down when it shrinks. Quick taps aim
the same roll at the newest value. They never line up in a queue.

**Big number into the header on scroll:** it follows the scroll exactly, without a spring. If the finger lets go half way,
it settles to the nearer end.

**Change tab:** the lens slides (`lens`), the new page comes in 24 px or less with a fade, `move`. The place stays.

**Lists:** neighbours glide to make room, `move`. A removed row fades in 160 ms. When several things come in, at most five,
30 to 40 ms apart, all started within 0.2 s.

**Hold to move, hide or swap:** the tile lifts a little while he holds, so he knows something is coming. At 0.45 s it buzzes
and is his. It follows 1:1, the others glide away with `move`, and it lands with the finger's speed. A normal button does
the same job.

**Android back:** button or edge swipe runs exactly the same close.

**Less motion switched on in the phone:** everything becomes a 0.2 s fade to the same end. Nothing flies, rolls or drifts.

## 4. Fingers: the numbers

| What | Value |
|---|---|
| It counts as a swipe after | 10 px (Home's day: 7). Then follow from that point, so nothing jumps |
| Finger speed | measured over the last 90 ms; 0 if the finger stood still for more than 70 ms |
| Where it will land | position + speed × 0.5 s (speed in px per s). Pick the nearest stop to **that**, not to the finger |
| Past the end (rubber band) | `(1 − 1 / (x × .55 / size + 1)) × size`, x = how far past. Let go at the speed the thing had, not the finger |
| Never too fast | one flick moves at most one page, or two moments on Home |
| Keep clear | no own sideways swipe within 24 px of the left or right edge (Android's back) |
| Touch size | 48 px or more. He can slide off to cancel and slide back on |
| Every gesture | also has a plain button |

## 5. The buzz
Same buzz, same meaning, in the exact frame it is seen. If it isn't in the table, it doesn't buzz.

| Meaning | Web, ms | In the app (Android's own) |
|---|---|---|
| passing a step or a moment | 5 | `Segment_Tick` |
| undo | 8 | `Gesture_End` |
| logged, set done | 12 | `Confirm` |
| start a workout | 14 | `Confirm` |
| picked up after a hold | 16 | `Long_Press` |
| workout finished, new record | 20 | `Confirm`, in the frame it lands |
| can't do that | none, a small shake | `Reject` |

## 6. Six moments that are Aven
The hearted clip and our own version were laid side by side and the better one was kept. Ours won five times: in a clip the
effect lies on the screen, in ours the thing itself moves. **Each happens only in its own place.**

| Moment | Better one | What to take from the clip |
|---|---|---|
| **1. The number rises and sets.** It comes up from behind the land, the light runs through the day | **Ours, he loves it** (Home). Clips: `r2n-solar-dial-day-scrub`, `60fps-push-rep-digit-roll` | nothing, ours is ahead |
| **2. What you tap becomes the page** | **Ours** (Home's swipe up, Food's second round). Clip: `r2-days-card-to-page` | the picture is the first thing you follow; the words change once it is on its way |
| **3. Food falls into the bowl** when you log it, piece by piece, then the number rolls | **Ours** (Food). Clips: `r2-eimi-card-sheet-to-list`, `r2-family-continue-confirm` | the amount itself travels to its new row |
| **4. The bar lifts and lands** when a set is done | **Ours** (Workout). Clip: `60fps-not-boring-hold-to-tick` | the feeling of weight: it lands once, hard, then is still |
| **5. Rest is sunlight crossing the floor** and touching the bar at zero | **Ours** (Workout, he likes the floor). Clips: `web-headspace-breathing`, `galleries-watch-breath-countdown` | nothing, ours also tells the time |
| **6. A record** | **Both.** Ours in the moment: the light turns gold and never stops the workout. The clips where records are kept: a metal object you can turn, lit by the same light (`r2-tick-games-apple-badge-flip`, `r2-tick-games-cred-milestone-glow`) | the turn, and its back with date and weight. No confetti |

- Only 1 is loved. He likes the gym floor as a look; its motion, and 2, 3, 4 and 6, wait for his verdict.
- Weakest today: 6. In the film the gold is close to normal sunlight and is gone within a second or two.
- The Coach has no moment here on purpose. He wants to start that himself.
- All hearts stay a library, never a rule. Beat them or leave them. Clips are never copied in and never in git.

## 7. Building it

**Web sketch**
- One spring value drives a whole move. Read its live value and speed when something interrupts.
- Move with `transform`, `opacity` and `clip-path`. Never animate width, height, top or the blur strength.
- One big live blur at a time. Freeze the place while a page opens over it.
- Prepare pictures before the move, in a worker. Nothing heavy in the first 100 ms after a tap.
- `touch-action: none` areas also need `touchmove` with `preventDefault`, or Chrome swallows taps for about a second after a
  flick. More phone facts: `aven2/shared-speed-2026-12-22/FIXES-22-DEC.md` in the shared folder.
- A spring may switch something off only when it has really stopped, or the last frame jumps.

**The app (React Native, Reanimated)**
- `withSpring(to, { mass: 1, stiffness, damping, velocity })`. **Always give mass 1.** The built-in mass is 4 and makes every
  number in section 2 wrong. In the repo: `appleSpring(response, 1 − damping)`.
- Give `velocity` on every release, in the same unit as the value (for a 0 to 1 value: px per s ÷ distance).
- Animate transform, opacity, colour and corner radius. They take the fast path on Android. Width and height go through
  layout, so for "grow" try one floating box with a page of fixed size inside, and measure it first. Not tried yet.
- Tap things with the gesture handler's Pressable. Buzz with `performAndroidHapticsAsync`.
- The app's old `sheet` .35, `push` .42, `quick` .22 and 150 ms release give way to section 2 when each screen is built.
- Android's finger-following back preview is not checked yet. Until then back runs `close`.

**Speed:** 60 frames a second steady on the OnePlus, 120 is the aim on his S26. At 60 a big `open` jumps up to 59 px in one
frame. That is fine for one big soft thing, but thin lines and small text must fade while it is fast.

## 8. Check your own screen
Do this at 412 × 892 and 360 × 708. A no is a fault to fix before he sees it.

1. Press and hold every button: does it answer at once? Slide off: is it cancelled?
2. Slow the page down ten times and open everything. Does the thing you touched become the new thing? Any cut, double
   picture, flash or jump in the first or last frame?
3. Close it. Does it land exactly on the spot it came from, also after the list was scrolled or changed?
4. Tap close, back or drag at 100 ms into an opening. Does it turn from where it is, without a jump or a wait?
5. Drag slowly, stop, let go: does it go to the nearer end? Flick: does it carry on at your speed?
6. Drag too far: does it give, more and more stiffly?
7. Tap plus five times fast and Log twice fast. Right number, one log, no queue?
8. Log, then Undo at once. Same path back, right sums?
9. Do the most common thing ten times in a row. Is anything in the way or getting old?
10. Wait ten seconds. Does only the place move?
11. Turn on "less motion". Does everything still work with fades?
12. Film it on the OnePlus: 60 steady, nothing over 32 ms while something moves.

## 9. Where it comes from
Read directly on 22 Dec: Apple's design guide on [motion](https://developer.apple.com/design/human-interface-guidelines/motion),
[haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics) and
[gestures](https://developer.apple.com/design/human-interface-guidelines/gestures) (most of it), and Apple's talks
[Designing Fluid Interfaces](https://developer.apple.com/videos/play/wwdc2018/803/),
[Animate with springs](https://developer.apple.com/videos/play/wwdc2023/10158/),
[Enhance your UI animations and transitions](https://developer.apple.com/videos/play/wwdc2024/10145/) and about 60 % of
[Meet Liquid Glass](https://developer.apple.com/videos/play/wwdc2025/219/).
- **From Apple:** answer at once, always interruptible, same path back, no overshoot on a tap, about 80 % damping after a
  flick, land by speed, 10 px before a swipe, short motion on frequent things, a buzz that matches what is seen.
- **Not from Apple:** the seconds in section 2 (our loved home), the .55 rubber band (measured by others), the six moments.
- Our own sources: the loved home (`aven2/home-rises-LOVED-2026-12-22/`), his hearts (`docs/keepers.md`,
  `docs/inspiration/motion-library.md`).
