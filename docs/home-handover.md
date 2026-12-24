# Home: handover to the session that polishes the whole app

(The same text as `aven2/home-back-2026-12-24/HANDOVER.md` in the shared folder.)

24 Dec 2026, 03:50. Omar, 03:41: **"The big number is not how I want it, but let's just settle it. That's a little polish we can do in the big polish one."**

So Home's look is settled, the number is not. It is not a yes to the live app. At 03:56 he said how the number should be: big, behind the scene, like before. **The rule and the stills are at the top of section 2. He has seen `for-omar-1.jpg` and asked one thing of it (the forest, 15:42), then: "we need to stop polishing this for now. We need to have it in the full polish session." So nothing more is drawn on Home until that session.**

All files: shared folder `aven2/home-back-2026-12-24/` unless a path says otherwise.

## 1. Which files are the look

| | Link | Files |
|---|---|---|
| **The Home he approved** (23 Dec 00:56, "Yes, looks very good") | https://claude.ai/artifact/R2zwJKwNNSYrMZpeXKBXma | `aven2/home-swipe-up-2026-12-22/` |
| **The same Home with a smaller number**, his newest link (03:30) | https://claude.ai/artifact/66kk3cJeS8xo8fLx1br4Ac | `page/`; where that is newer than the link, the link's own two files are in `on-his-link/` |
| The first sketch he loved (22 Dec 00:56, "Holy shit, that's fucking amazing") | https://claude.ai/artifact/RJukdxnd4ptUntokHuyULk | `aven2/home-rises-LOVED-2026-12-22/` |

- Never publish over any of the three, and never change their folders.
- `page/` is complete, pictures included. `build.py`, then `glass.py` makes it from the approved page: every difference from what he approved is a line in those two files.
- **In the test app** (branch `claude/project-thread-iod8cl`, `src/native/home/page/`): the approved Home on his real records, with the approved number, plus the glass without colour. **The smaller number is not in the app.** Two different sets of code: carry changes over one by one, never copy a whole file. The app has parts the page doesn't: `trend()` (the weight line), his own records, still pictures while it loads, a rehearsal of the first swipe.
- All pictures of the places: `aven2/home-app-pictures-2026-12-23/home-pictures.zip`.

## 2. The big number

### The rule now (24 Dec, 03:56): big and part of the scene again

His words, 03:49: "Does the number disappear by itself sometimes, or is there always a number?" 03:56: "Yes, use logic for everything ... we still haven't figured out on which layout it should be. Maybe we should bring it back like before. Like, it was behind the scenes, it was beautiful and everything like that. And also the forest one is also beautiful ... It has to look embedded in with all the ones. And also, like the coach quotes and the things coach say to me, it doesn't have to be embedded. Numbers can also be invented by the coach, to show me ... And words like that besides it ... Maybe it shouldn't go small if nothing touches it anyway. But if anything touches it, it can just shift up. Oh, maybe I have a big widget someday I swap to and it actually touches it. What do you suggest?"

The rule told back to him from that (1, 2, 4 and 5 are his words; that 3 means small and not shifted up is Claude's suggestion, from his "Ew, bro" on version 5):
1. Big, the approved size, and part of the scene in every place: it stands on or behind something real.
2. On a swipe up it stays exactly where it is as long as nothing touches it.
3. Only where a widget would touch it does it go small under the Coach's words. Never big and shifted up.
4. When there is nothing worth showing it is gone; only the scene and the Coach's words are left.
5. The Coach picks the number and the few words beside it ("invented" is read as chosen), always from real data, never made up. The Coach's sentence at the top is plain text, not part of the scene.

**Drawn as stills, not moved, not on a link, he has not said yes to them:** `aven2/home-embedded-2026-12-24/` (README, `pictures/for-omar-1.jpg` to `-3.jpg` with all 13 places, `embed.py` that makes the working page from `page/`: `low` is the final one). Scenes, clouds and land untouched, nothing added.

Where it stands (part of the screen's height at 412 x 892; `LAND` in `embed.py`):

| Place | Its foot | Stands |
|---|---|---|
| Salt flat | 47.8 % | behind the mountain |
| City | 54.8 % | behind the towers |
| Mountain lake | 46.2 % | behind the white peaks |
| Barley field | 52.2 % | on the far edge of the field, in front of the hill |
| Island | 54.5 % | on the water in front of the island, mirrored |
| Cliffs | 52.0 % | out at sea, at the horizon, 14 % of the width further right, so the cliff covers only the lower part of the first digit |
| Ice | 41.5 % | behind the edge of the glacier |
| Bridge | 58.6 % | on the bridge, behind the train |
| Desert | 43.6 % | behind the dune, 14 % of the width further left |
| Hot springs | 54.0 % | on the plain, the steam drifts over it |
| Waterfall | 51.8 % | in the sea, behind the green cliff |
| Peaks above the clouds | 50.3 % | in the sea of clouds, in front of the peaks |
| Forest | 64.5 % | **WRONG in these stills: it hangs in the mist above the leaves. Omar, 24 Dec 15:42: "Why did you remove this from the ground? It was good before."** See the first line under "Still weak" |

**Digits:** two digits stand in the widest drawing, three (112, 62.5) one narrower, four and times (1947, 7:40) two narrower; at the cliffs and in the desert numbers of three digits and more go one further. So long numbers stand taller and the land hides less. Whoever makes it move: the drawing changes between places, so swap it unseen in a flight.

**The widgets decide rule 2.** As they are today they touch it in 7 places on 412 x 892 (city, barley, island, cliffs, bridge, hot springs, forest), in 9 on the OnePlus in the app (360 x 804: also waterfall and peaks) and in all but the ice and the desert on a small phone (360 x 708). If they begin just under the line where the numbers stand (55 % of the screen), it stays in 11 of 13 places on every size: 412 x 892, 360 x 804, 412 x 757 and 360 x 708. That costs 25 of the two small tiles' 186 height on a big phone; on a small one they become 107 high with the drawing small beside the name. Bridge and forest stand lower than that, so there it goes small. The coordinator said yes to the lower widgets (04:51); Omar has not been asked yet.

**A shorter number at the bridge was tried and dropped** (squeezed from below like the iPhone's clock, 82 % as tall): it hangs right above the glass with nothing under it, the same as the 30 he turned down on 23 Dec 22:12 ("it just looks bad"). When the widgets cover what it stands on, it goes small.

**Still weak:**
- **THE FOREST, FIRST THING TO FIX.** The one he liked (23 Dec 22:11 "That stands on the ground and the trees are there", 22:37 "very well done there") has the forest framed closer: `zoom: 1.25, pan: [-0.044, -0.070]` in `src/native/home/page/places.js`, with the near trunks from `WOOD` in `home.js`. That is what the test app still shows. When the page went back to the first approved pictures (24 Dec 00:31), that framing got lost, but the number's foot kept its height, so since then it stands in the mist: in his newest link and in these stills. The fix is the app's framing back, not a new spot for the number. Picture of the good one: `aven2/home-number-up-2026-12-23/place-goes-up-forest.jpg`, left. Check then what a swipe up does there.
- The desert: in 112 the 2 is told by its curve and its long stroke, its foot is still behind the dune. Higher up the 1s float over the ground; in front of the dune it looks pasted on.
- The salt flat with 62.5: the mountain hides the loop of the 6. Whole numbers are fine. Not moved, because this is the picture he approved; showing 63 there or taking another place that morning would solve it.
- The bridge and the forest stand low, so there it always goes small on a swipe up, also with lower widgets.
- Nothing has moved yet: not the way between big and small, not a flight between two places. Looked at in the final version, on 412 x 892: all 13 places by day with 112, opened and swiped up; 1947 and 62.5 in all but the forest; the cliffs and the desert also at night, on 360 x 804 and on 360 x 708. The other places on small phones and at night were looked at one round earlier, before the narrower digits. Not on a phone.

Small things that came with it, in `embed.py` only: the words beside the number are always white at the waterfall (dark ones vanished on the cliff), sun and moon step aside down to the last line of those words, and the haze at the number's foot is half as strong.

### Every version he has seen before that

One sheet with all of them and his words: `pictures/every-number-he-has-seen.jpg`. Don't make any of these again as they are.

| | What it did | His words |
|---|---|---|
| 1 | **Approved page.** 234 high (on 412 x 892), starts 24 from the left, stands behind the land. Swipe up: the cards come up under it, it only lifts where they would cover it | 23 Dec 00:56 "Yes, looks very good." 05:59, on the forest: "Why is it like not in the middle? Maybe behind, a little behind the trees. Some of the numbers." 14:27: "Why is there a black thing under the numbers?" and "Maybe become smaller or just move upwards, smaller or something like that? What do you think?" |
| 1b | The place and the number step back together (04:18), https://claude.ai/artifact/TqqWzpZLq3xX2uP3WKu6sF | Never answered |
| 2 | Goes up and gets small under the sentence (15:06), https://claude.ai/artifact/8LpQBQd5KH9r7TRmk7buCR | 15:32 "This looks very good, but maybe ... Like before it touches, it still moves ... it stretches the clock and shrinks the clock, and it's so seamless." |
| 3 | The same, foot gives way first, digits shorter and then smaller (16:06, same link) | 16:31 "It looks very good. It can still do some polish, but it looks good." |
| 4 | The same, sharp ground behind the cards (17:09, 18:37, same link). Shown beside version 1 | 18:57 "Uh, with this example, it actually looks more aesthetics before, or like you can push back if you want." |
| 5 | Keeps its size, slides up onto the cards where they would cover it (19:17, same link) | 21:53 "Yes, I think it's fine. If you use the logic." Then on the picture, 21:57: "Ew, bro. That doesn't look good." 21:59: "Is the number always going to be there? ... Is it a good idea? ... The 30, it just looks bad." |
| 6 | The whole place goes up with the number in it (22:05, pictures) | 22:10 "Why is it even that low at the first place?" 22:11 "the forest one actually makes sense. That stands on the ground and the trees are there. But the other one doesn't really make sense. It's too low." |
| 7 | Same top everywhere, reaches down to the ground, up to 400 high; the foot goes up with the finger (22:27), https://claude.ai/artifact/TCLmp6qSpKbsXq7QPsqMoJ | 22:30 "That number is way too tall on the home screen. Should we even have a huge number there?" 22:31 "It looks cool, but it's kind of a hassle that we need to have it this much." |
| 8 | Three sizes side by side: loved size, small, none (about 22:35, pictures) | 22:37 "Yes, it's the behind the scenes. And also the where there's trees, the forest. It was very well done there ... How do we still make it beautiful, but make it seamless and make it look good everywhere?" |
| 9 | Loved size behind something in every place, with banks of cloud and fog put in for it (23:00, 23:20, pictures) | 23:38 "it looks fine, but now there's fog on the ones I liked ... some of them you can't really see the number right ... make it a little more obvious in some of the mountains ... I liked when it stood on the ground." |
| 10 | Stands still on top, gets shorter from below; clouds and moved peaks (24 Dec 00:03), https://claude.ai/artifact/TJmT2pLCUzbnuuG8obLMpC | 00:31 "It's not even [centered] ... when I swipe up, like why it's just there? Should we just make it small like before? Or what do you suggest? ... You fucking ruined the scenes ... You just needed to make the numbers a little smaller." |
| 11 | **Newest.** Approved scenes. 85 % of the size (199 high), in the middle. Swipe up: goes up under the sentence and gets small (111 high), same spot in all 13 places | 03:41 "The big number is not how I want it, but let's just settle it." |

### What his words agree on
- It stands on or behind something real. The forest is his best example, both times: on the ground, between the trees.
- In the middle. All digits easy to read, also at the mountains.
- Not taller than on the approved page. "A little smaller."
- No fog, cloud, shadow or moved land for the number's sake. **The scenes are finished.**
- One rule for every place: "something universal ... with the animations and how it shrinks ... Not something with a wallpaper."
- The movement is one movement, starts before the cards touch it, and is seamless.

### Where his words pull apart
- **Small on a swipe up.** He asked for it (14:27, 00:31) and liked it moving (15:32, 16:31), but beside the big one the big one was "more aesthetics" (18:57), and version 11, small again, is not it either. So "small" alone is not the answer, and neither is "stays big" (5, 10).
- **Whether it must always be there.** He asked twice (21:55, 21:59) and never got to choose on Home.

### How to start (Claude's advice, not his)
1. Start from the rule at the top of this section and its stills, not from version 11. If he has answered on the stills, his answer wins.
2. Get his yes on the stills first, then on how high the widgets may stand, since rule 2 hangs on it. Only then the movement.
3. The movement has one job: from big in the scene to small under the sentence, only in the places where a widget would touch it. Food and Health already do that beside their title, and that he likes: "it smoothly ... shrinks, you know, the calorie level up besides the today, and that's very good here also with the food."
4. Always show it beside version 1. No score.

## 3. What moves, and how

Full rules: repo `docs/DESIGN.md` 0.6 and 0.13. The ones that must survive:

1. **One value for a swipe up.** It follows the finger 1:1, then a spring: response 0.46 up, 0.40 down. Cards, number and glass all hang on it. His complaint before that: "like it's two different movements, like to the side then up."
2. **The pill becomes the cards.** One piece of glass that stretches and parts into three. A thing appears only when there is room for it.
3. **A tapped card grows into its page** from where it lies and goes home the same way. Touch and hold lifts a card, sideways swaps it.
4. **Sideways moves through the day:** sun, light and shadows go with the finger, the number sets and the next one rises. This is what he loved first.
5. **A finished workout flies to the next place.** The place is completely ready before it takes off.
6. **One landing.** Pulled too far, the number goes 1 % past at most, the cards 3 %. `land()` and the cards' give in `glass.py`.
7. **Back** closes Sleep, then the cards, then leaves. Each layer puts its own step in the history, in the touch that opens it. In the app Android's own Back has to do the same: there it is `AVEN.back()`.
8. **The last moving picture is the resting picture.**

## 4. Finished, but not on his link

- **Waterfall:** the small words beside the number are narrower, so they stay clear of the cliff's edge. In `page/`. Seen at 412 and 360 wide; not on a phone, and not while flying to or from the waterfall.
- **Sharp from the start:** every opening of Home begins in full sharpness, and the first swipe is prepared unseen. In the test app's code only (commit f98d6c1), comes with the next build. Not on a phone.
- **On the link but not in the app:** everything of version 11, light glass until the place is dark (see 5), one landing, Back in steps on the page, 1947 without a comma and the .5 of 62.5 small and high.

## 5. The glass on Home

Version 3 of the shared glass (`aven2/one-glass-2026-12-23/`): plain blur, no colour of its own, a light and a dark one for the whole screen. Blur only inside the glass and under the navigation bar, everything else sharp ("that's for all of the things", 23 Dec 17:11).

New on this page, and needed by every screen that shows a place: **dark glass in front of a red sky turns brown.** So at the bridge, in the city, the barley field and the peaks above the clouds the glass stays light, with dark words, until the sun is 3 to 5 degrees down, evening and morning. The other nine places turn at the height they always did. The turn takes about a second, the whole screen at once, never under a finger. Values: `INK` in `glass.py`. Pictures: `pictures/bridge-through-the-evening.jpg`. He has it on his link and has said nothing about it.

## 6. Still weak

- **The number.** See 2.
- **Bridge and waterfall lose pictures in a quick swipe:** 57 to 62 a second on the OnePlus, longest gap 42 ms. The unseen preparing from the app may already help; try that first.
- **The small words beside the number** ("protein left today") lie on moving sky, so white cloud behind them is the hardest case.
- **Widgets you can resize** (`aven2/home-widgets-resize-2026-12-23/`) still use number version 5, which is out. They need the rule at the top of section 2: a stack that would touch the number makes it small. He has not seen that page.
- **Never seen on his S26.** Only on the OnePlus.
- **Kept on purpose:** the Coach's words at the top stay exactly as they are (22:32). The Coach's own look waits for him.

## 7. How to look before he does

- All 13 places, at rest and pulled up, at noon, 15:40, sunset, night and 04:30, on 412 x 892, 412 x 757 (Chrome on the OnePlus) and 360 x 708. Lay every scene beside the approved page: nothing but the named thing may differ.
- `tools/`: `long.cjs` (long pulls and flicks), `backkey.cjs`, `hold.cjs` and `turn.cjs` (light to dark), `sun.sh` and `sun.py` (a place through the evening), `finger.cjs`, `run.sh`, `apppage.cjs` (the app's own page with a sample day). They need the page on a local server (`URL_`).
- Write test times with `+01:00`, or they are an hour wrong.
