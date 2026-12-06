# Design review of the home and the shared style (6 Dec 2026)

Omar asked for his installed design skills to be used on the phone app before the design goes further ("maybe they
will convince you to redesign the whole thing"). This is that review.

**What was reviewed:** the home on branch `claude/project-thread-9ui1hs` at `5936a5d` (`src/native/home/*`, the look in
`home/look.ts`, the shared style in `src/native/ui/theme.ts`), against `docs/BRIEF.md`, `docs/taste-log.md` and
`docs/native-app.md`.

**How it was seen:** from the code and the docs only. No screenshot of this build was in the repo when the review ran,
and the cloud can't open his phone. So every point below about how it *looks* is read from code, and blur, banding,
contrast over the photo and motion feel are "needs phone". Omar's own reactions on the phone (6 Dec, 15:32 and 15:36)
are the only evidence of how it looks in real life.

**Skills used, one per job:**
- `ui-design-review:ui-review`: the review itself (the checklist in section 2).
- `ui-design-review:ui-compare`: against real apps. The UXKIN library isn't connected and Mobbin is paid-locked, so no
  real screens were opened. The comparison uses what WHOOP and Oura publish about their own home screens (links below)
  and the well-known Apple Health and Fitness pattern.
- `design:ux-copy`: the words on the home.
- Not run yet, on purpose: `design-superpowers:creative` (a new direction) and `design-superpowers:map-design`
  (writing `DESIGN.md`). Both would mean inventing a look before Omar's picks from the thread "Find home screens you
  like" exist, which he asked us not to do ("Instead of guessing, please ask me how I want things to look"). They run
  on his picks.

## 1. Verdict

**Keep the bones, redesign the surface.** Not a whole redesign.

- **Keep:** the page itself (his wallpaper first, a short brief, one next thing to do, scroll and the data rises in),
  the motion engine under it (scroll-tied rise, the soft glide that replaced the stiff snap, painted frost that is cheap
  on his phone, rolling digits) and the water glass.
- **Redesign:** what sits on the picture once you scroll: the grid of five identical frosted boxes, the six category
  colours and the type scale. Do it from his picks, not from Claude's taste.

**Score: 5/10** against his bar, from code, so provisional until screenshots or his phone confirm it (the home thread
scored it 6). The structure and motion code would score about 7; the look pulls it down.

## 2. What the review found, most important first

### Must fix
1. **Below the brief it becomes the look he already turned down.** Five frosted boxes of the same shape on a photo is
   the "photo + boxes" screen of 2 Dec (taste log: "photo + boxes again ... nothing to look at, cheap type") and the
   same frame as Summit and Aven One. Every box has the same weight, so nothing leads. On 6 Dec he called it "miles
   off", then "not miles off" only once his own wallpaper was on: the picture carried it, not the boxes.
2. **Six accent colours.** Food amber, protein coral, water blue, training green, body violet, health rose
   (`DATA` in `look.ts`). They sit only on labels and data, not whole cards, so they don't flood the screen, but with
   all widgets up all six show at once. One colour per category is the Apple Health and Fitness pattern, so it reads as
   "like those", his words for the 1 Nov looks he rejected. His own motion rule says colour follows a control's value;
   it doesn't say every category gets its own.
3. **Buttons that do nothing.** Water's + and Health only show a note ("Adding water isn't built yet", "The Health
   section isn't built yet", `Home.tsx` lines 52-53). The brief says no dead buttons. Hide them until they work.

### Should fix
4. **The brief is the right idea but isn't the star yet.** It's the line he wants the Coach to write, and it is the most
   personal thing on the screen, but today it's rule text (`brief.ts`) and it competes with the cards. Design it for the
   Coach's real length now: large, well-set type, room for two short sentences.
5. **The round buttons are too small.** Each widget's + is 34 dp (`Chip` in `widgets.tsx`) with no extra touch area;
   the app's own style sets 48 as the smallest target (`theme.ts`, `SIZE.touch`). His brief asks for big thumb targets.
6. **Two style files that disagree.** `look.ts` and `theme.ts` each define `SIZE` (radius 28 in one, `card: 28` in the
   other), `theme.ts` defines a type scale (`TYPE`), and `Home.tsx` ignores it with sizes typed inline (19, 14, 30, 56,
   44, 40...). One file should own sizes and type, or every new screen drifts.
7. **Test switches live in the product.** Holding the brief opens switches (shrink, snap, clean, Lab). Fine for
   testing, but they must go before anyone else uses it.

### Nice to have
8. **Two numbers say the same thing.** Food shows "kcal left" big and an "Eaten" level under it: the same calories
   twice. Keep one.
9. **Danish.** I found no Danish version of the home's words; the brief needs every string in both.
10. **Contrast on the frost.** Soft text is 62 % ink and faint text 36 % ink on 44 % white over a photo. The faint one
    is likely under a readable contrast on bright places. Needs phone.

## 3. Compared with real apps (`ui-compare`)

No real screens were opened (see above). What the apps say about their own homes:

| App | First thing you see | The rest | Colour |
|---|---|---|---|
| Oura (Today tab, latest redesign) | "One Big Thing": the most relevant item for today, picked for you | cards reorder so the newest and most relevant come first | quiet; colour on the scores |
| WHOOP (single scrolling home since 2025) | three dials on top: sleep, recovery, strain; a review describes its AI coach writing the morning up "like a friendly text" | My Day, My Plan, then a dashboard you choose and order yourself; long-term health moved to its own Health tab | one grade colour (green, yellow, red) |
| Apple Health / Fitness (platform pattern) | rings or pinned summary | a list of cards, one per category | one colour per category |
| **Aven 2 home** | his wallpaper, a brief, one next action | five fixed boxes, always the same order | six category colours |

- **What most do:** one hero chosen for today, then less. The page changes with the person.
- **Where Aven differs and it helps:** the wallpaper first and a written brief are rarer and more personal than a dial.
  That is the part worth keeping.
- **Worth copying for his Health ask:** WHOOP keeps the home about today and gave long-term health its own tab. That
  fits his watch-fed Health section better than a sixth box on the home.
- **Where it differs and it hurts:** below the brief, Aven is a fixed Apple-style grid, so it loses the "what app is
  that?" moment the brief asks for.

Sources: [WHOOP: the home screen](https://www.whoop.com/us/en/thelocker/the-all-new-whoop-home-screen/),
[Eidos Design: WHOOP app review](https://eidosdesign.substack.com/p/whoop-app-review-morning-grade-ai-coach),
[Telecompaper: Oura app redesign, "One Big Thing"](https://www.telecompaper.com/news/oura-app-redesign-accompanies-new-stress-function-cycle-monitoring-improvements-and-hypertension-plans--1551634).

## 4. The words (`ux-copy`)

- Good, keep: "Nothing logged today. If you ate, add it now while you remember" (it doesn't treat missing data as the
  truth, his 2 Dec rule); the buttons start with a verb ("Log food", "Weigh in").
- Change: "Start" alone on the next card says less than "Start Push" would. "Eaten" duplicates "kcal left" (point 8).
  Food suggestions like "Yoghurt and a banana" are invented by rules; leave them to the Coach.
- Remove: the "isn't built yet" notes (point 3).

## 5. Fixes, ranked by impact

1. **One hero, then quiet.** Replace the five-box grid with one thing for today on top and the rest calmer (fewer
   boxes, one accent colour at a time), shaped by his picks. Biggest gain, needs his picks first.
2. **The basics, now, before any polish:** hide dead buttons, 48 dp targets, readable text on bright places (needs
   phone), one style file for sizes and type, test switches out before release. Raised from third after the outside
   check (section 8): these aren't housekeeping.
3. **Make the brief the star, with the next action right beside it.** One clear priority, not two competing ones.
   Written by the Coach once it is in the app.

## 6. Good enough, leave alone

The scroll and its glide, the painted frost (measured smooth on his phone), Places, the rolling digits, the water glass
(he picked moving water in the 2 Nov taste test: "it would be still so cool") and the honest wording of the brief.

## 7. The bigger idea

**Let the Coach pick the home.** Instead of five fixed widgets, the Coach chooses the one to three things that matter
today and shows only those, in that order: protein on a lifting day, sleep after a short night, weight in a cut week.
It answers three of his own asks at once: "it can change dynamically based on me" (2 Nov), the brief "dynamic, like
from the coach" (6 Dec) and "some information, but also I want to keep it clean" (6 Dec). Oura's Today tab moves this
way; nobody does it with a coach that writes the line on top. One limit, from the outside check: the Coach changes what
is shown, never where the everyday buttons are. "Log food" stays in the same place every day.

## 8. Outside check

Gemini was out of credit (402), so GPT 6.2 Astra read this review and `look.ts` cold (about $0.03). Where it agreed: keep
the bones. Where it disagreed, and what changed:
- "Don't put a 5/10 on a screen you haven't seen." Fair: the score is now marked provisional. It also reads his "not
  miles off" with the wallpaper as a reason to keep the wallpaper, not proof the boxes failed; the 2 Dec rejection of
  photo + boxes is why I still think they do.
- The six colours are on labels and data, not cards. Correct; point 2 now says so.
- "Eaten" and "left" answer different questions. Possible; keep point 8 as nice-to-have.
- Missed: predictability. The Coach may pick what's shown, but everyday controls must not move. Added to section 7.
- Order: fix readability, dead buttons and targets before polishing cards. Agreed; fix 2 raised.

## 9. Next steps

- When his picks from "Find home screens you like" land in `/mnt/project-files/aven2/`, run
  `design-superpowers:creative` on them for the surface, then `design-superpowers:map-design` to write `DESIGN.md`.
- When the home thread commits screenshots, check points 1, 2 and 10 against them and mark which held.
