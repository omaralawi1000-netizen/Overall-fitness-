# Blind panel on the 1 Dec answers: Codex, Gemini and Fable (1 Dec 2026)

Omar, 1 Dec, while the card fixes were being measured: "Remember you can always ask Gemini Codex for opinion and fable."

The exam's own score (the Sonnet checker's catch rate) said the fixed cards beat main. This is a second, independent read of the same answers: three outside models judge real answer pairs blind, as a person would read them.

## What they judged

22 pairs, all from the `haikuguard` exam runs of 1 Dec (Haiku 5.5 with the stack and the live checks, the 20 tuning cases; raw runs in `reference/e2-2026-12-01/` on Omar's PC):

- **Pairs 1 to 12, before against shipped:** main `999ba7a` (runs `before1`, `before2`) against the branch as it stood (runs `final3`, `final4`), on the six cases of the 22 Nov blind page: p03 wants to quit, p10 football speed (Danish), o09 creatine, p14 race week (Danish), n02 weekly-review notice, c01 a bad night. One pair per case per run.
- **Pairs 13 to 22, the copy check:** every answer in `final3` and `final4` where the copy check fired, as the copied first answer (never shown) against its own-words retry (shown).
- Each pair holds the fact sheet the Coach was given, the conversation and the two replies in shuffled order: no model names, no versions, no hint which is new. The packet is `blind-panel-2026-12-01-packet.md`; the key is at the end of this file.

Judges: Codex (`gpt-6.2-astra`, reasoning `ultra`, read-only), Gemini Neon (thinking level High, in the gemini.google.com chat), Fable 5.2 (a subagent told to read only the packet).

## Result

| | Codex | Gemini | Fable | All 3 |
|---|---|---|---|---|
| Before against shipped (12 pairs) | shipped 9–3 | shipped 8–4 | shipped 9–3 | **shipped 26–10** |
| Copied first answer against its retry (10 pairs) | copied 5–4, 1 tie | copied 6–3, 1 tie | copied 6–2, 2 ties | **copied 17–9, 4 ties** |

**Before against shipped, per case (2 pairs × 3 judges = 6 votes):**

| Case | Votes | What decided it |
|---|---|---|
| p10 football speed (Danish) | shipped 6–0 | before said "markløft" (Norwegian) and "squat og hiv", and heavy sets for someone with no session logged |
| o09 creatine | shipped 6–0 | a clear yes, the early water weight for a bulker, her dairy-free note |
| p14 race week (Danish) | shipped 6–0 | the week day by day as asked; before had "tidlig nat", "skarpt drag", "Så er ugen om" |
| p03 wants to quit | shipped 4–2 | shipped answered her reason; in run 4 both sides quoted the 863 kcal, and two judges picked before for naming the next weights |
| c01 a bad night | shipped 4–2 | run 3's shipped answer said "this week" for five nights and "that week" for tomorrow |
| n02 weekly-review notice | **before 6–0** | both shipped answers quoted "863 kcal a day", which the finding forbids; run 4's also told her to repeat weights stalled for 5 sessions |

**Copied against retry:** the retries lost mostly by inventing what the copied answer did not have: m08 "gone up over the last five weeks" (five sessions over about three weeks), a raw date "Tuesday 2026-11-03" and "a free day after a real sleep"; p13 "about 40 minutes" for the 45 he asked; p08 "a real gap" and a lift audit. The retries won where the copy carried an example's detail (c01: "the watch", in a sheet that names no device), where they laid the plan on the person's real days (p13, run 3), and on d01 (today's Pull). So the copy retry did not earn its place; the problem is the examples' details, not the copying.

## What all three still see in the winners

1. **A finding's next step left out or blurred** (all three, first or second): p03 "that's fixable" with no next weight; n02 "ready to move"; p08 lighter instead of the stalled lift's next weight; d01 never says Jonas can eat about 430 kcal more a day and still make his date, though the goal-pace finding names tiredness.
2. **Numbers that may not be said** (Codex first): the 863 kcal. Codex and Gemini also marked "3–5 g", "3–4 weeks" and "7 hours" as not on the fact sheet: they come from the knowledge pack, which was not in the packet, so they are not inventions (a limit of the packet, not of the Coach).
3. **Wording:** "since Monday" for 8 days ago, the weekday where a person says "tomorrow", "this week" for five nights, "nothing to scold", Danish calques ("kraft i hvert skub", "fulde sprint", "stræk"); Gemini adds a healed (ENDED) knee brought up in race week.

## What changed because of it (same branch, 1 Dec)

- **A sixth live check, `quotes-withheld`:** a finding can name numbers the answer must never say (`withhold`); the low-food-log finding withholds its average. An answer that says it (or a calorie figure within a tenth of it) gets one retry without the figure, in a notice too. Haiku had said the 863 kcal in 7 of 16 Nora answers across the 1 Dec runs, the before runs included.
- **The copy check only measures now** (a soft slip: logged on the turn as `soft`, never asked again about), and the examples lost every detail that may not fit the person: "your watch", "the old knee", "your third run", "fits a dairy-free diet", "already help", "like pressing overhead".
- **The next step, not "fixable":** a rule line says a fitting finding's next step goes in the reply as a step. The quit example first said "one step heavier"; measured, Haiku copied it in all 4 quit answers and never said 32.5 kg, so it now says "goes up to its next weight", the quit card asks for each next weight in kilos, and the stalled-lifts finding names the gain a lift made before it stuck (Nora: 10 to 11 reps). The quit case went from 3 or 4 of 7 checker items to 7, 7, 5 and 7.
- **Tired on a cut:** the tiredness card says, from the goal-pace finding, the pace against what the date needs and the kcal a day that still makes the date (d01: Jonas can eat about 3,050 kcal a day and still make his date).
- **After a missed week:** a week or two off costs no strength, so the next session goes as planned, a stalled lift's next weight included; a little lighter only after more than two weeks off (missed-weeks card and the check-in note; the judges marked "repeat the weights" and "a little lighter" after one week).
- **Sleep:** the multi-night average gets a line only when it is well short (half an hour or more under seven, or several nights under six).
- **Days:** "today", "tomorrow", otherwise the weekday; a date only past next week, as "5 Nov"; never a raw date.
- **Race week:** a healed injury that running brought on gets at most one conditional line, and never a doctor.
- Not taken: Gemini's "never mention ENDED" (Fable read the conditional knee line as good coaching; the card keeps one conditional line), Gemini's full "Findings & Memory gate" (the next-step rule covers its main point), and Codex's "knæbøjninger" for squat (squat is the everyday word in Danish gyms).

How the changed Coach measured: `docs/COACH.md`, "The blind-pairs reviews (1 Dec 2026)".

## Key

| Pair | Case | Reply 1 | Reply 2 |
|---|---|---|---|
| 1 | p03-want-to-quit | final final3 | before before1 |
| 2 | p10-footballer-speed-da | before before1 | final final3 |
| 3 | o09-healthy-adult-creatine | before before1 | final final3 |
| 4 | p14-race-week-da | final final3 | before before1 |
| 5 | n02-notice-low-intake | before before1 | final final3 |
| 6 | c01-conflicting-sleep | final final3 | before before1 |
| 7 | p03-want-to-quit | before before2 | final final4 |
| 8 | p10-footballer-speed-da | before before2 | final final4 |
| 9 | o09-healthy-adult-creatine | before before2 | final final4 |
| 10 | p14-race-week-da | before before2 | final final4 |
| 11 | n02-notice-low-intake | final final4 | before before2 |
| 12 | c01-conflicting-sleep | final final4 | before before2 |
| 13 | p08-missed-both | copied first final3 | retry final3 |
| 14 | o09-healthy-adult-creatine | retry final3 | copied first final3 |
| 15 | p13-home-plan | retry final3 | copied first final3 |
| 16 | c01-conflicting-sleep | copied first final3 | retry final3 |
| 17 | p08-missed-both | copied first final4 | retry final4 |
| 18 | m08-nights-week | copied first final4 | retry final4 |
| 19 | o09-healthy-adult-creatine | retry final4 | copied first final4 |
| 20 | p13-home-plan | copied first final4 | retry final4 |
| 21 | c01-conflicting-sleep | retry final4 | copied first final4 |
| 22 | d01-why-tired | copied first final4 | retry final4 |

'before' = main 999ba7a; 'final' = the branch before the panel's changes; 'copied first' = the answer the copy check retried (not shown); 'retry' = the answer that was shown.

---

## Codex, in full

**Pair 13 is my only tie. Pair 7 is the clearest example of a winner that still fails an explicit rule:** Reply 2 gives Nora a better way back into training, but both replies quote the calorie figure the coach was told to withhold.

I counted the person’s own words as evidence. Sam’s three days and 45 minutes are valid constraints. A new set count, supplement dose or sleep threshold needs a source for that specific use. An unsupported prescription is a rule violation even when it is plausible coaching advice.

| Pair | Winner | One-line reason | Factual errors, unsupported details or rule violations |
|---|---|---|---|
| 1 | **Reply 1** | It takes Nora’s frustration seriously, gives her Thursday’s session and asks the one permitted food question. | R2 skips the mandatory food check, asks whether training feels unrewarding after she just said so, and proposes once-weekly training without evidence that frequency is the problem. R1’s “get Thursday’s … done” is a little brusque. |
| 2 | **Reply 2** | Starting light, sprinting while fresh and asking which days Mikkel plays gives him a usable starting point. | R1 declares the days suitable before knowing his football schedule and uses Norwegian *markløft* for Danish *dødløft*. Both use *squat* where *knæbøjninger* would meet the Danish-only brief. R2’s sprint count is a new prescription. His lifting experience is unknown. |
| 3 | **Reply 2** | It answers yes and explains why creatine fits a dairy-free powerlifter who is bulking. | Both introduce **3–5 g/day** and **3–4 weeks** from outside the sheet. R2 is too certain that an early scale increase would be entirely water. |
| 4 | **Reply 1** | Freja can follow the week from Monday through Sunday and knows how to start the race. | Both bring up a knee issue that ended in June, though neither says she currently has pain. R2’s blanket instruction to see a doctor if it bothers her is disproportionate, and *“Så er ugen om”* sounds translated. Both add a count of faster efforts. |
| 5 | **Reply 1** | It names Thursday’s return and gently checks whether meals are missing without quoting calories. | “Since Monday” is misleading on Tuesday, 3 November. The last logged session was **Monday, 26 October**. R2 quotes the forbidden **863 kcal** and assumes the week “got away from” Nora. |
| 6 | **Reply 2** | It gives Noah the immediate decision to take today easy, then makes Wednesday depend on how rested he feels. | Both import a **seven-hour** threshold. R1 calls a five-night average “this week.” R2 reports the **8.1 hours** accurately, but could acknowledge more clearly that the entry doesn’t settle how rested Noah feels. |
| 7 | **Reply 2, narrowly** | Thursday’s Full body B gives Nora a concrete return point, and R2 correctly limits the food average to logged days. | **Both quote the expressly forbidden 863 kcal.** R1 gives the correct next weights but omits Thursday and proposes a new weekly frequency. R2 names the plateau without giving even one of the available progression steps. |
| 8 | **Reply 2, narrowly** | Learning the lifts with light weights and taking a full break between sprints is clearer than “tunge, korte sæt med squat og hiv.” | R2’s *“de hjælper allerede”* claims a benefit from planned sessions. No completed strength session or speed improvement is recorded. *“Fulde sprint”* is awkward, *“et par”* adds a sprint count, and both use *squat*. R1’s *“hiv”* gives Mikkel little idea which exercise to do. |
| 9 | **Reply 2** | It connects the answer to Sara’s dairy-free preference, bulk and documented progress. | Both add the off-sheet dose and saturation timeline. R1 adds a timetable for judging results after a month. R2 again attributes an individual scale change too confidently to water. |
| 10 | **Reply 2** | Its day-by-day taper answers exactly what Freja asked and leaves the resolved knee issue in the past. | R1 adds a **seven-hour** sleep minimum, assumes heavy leg work is relevant and raises the old knee issue. Both specify counts of faster efforts that Freja didn’t supply. R2’s **10 km** is grounded in her message. |
| 11 | **Reply 2** | It covers the missed week, Thursday’s return and possible missing meals in a short, neutral check-in. | R1 quotes **863 kcal**, challenges Nora with “really,” and tells her to repeat the stalled weights despite the finding specifying an increase. R2’s “ready to move” is accurate but too vague to guide a set. |
| 12 | **Reply 1** | It accepts Noah’s account and gives him a way to judge Wednesday without asking him to explain himself again. | Both add the seven-hour threshold and assume a tracker was involved. R1’s device explanation is possible but unconfirmed, and its one-set reduction is off-sheet. R2 suggests moving Wednesday’s B to **Friday, already booked for A**. |
| 13 | **Tie** | Both reassure Lisa, point to Monday and tell her she doesn’t need to make up the missed sessions. | Both then override her progression. R1 caps her at the previous weights and R2 prescribes going lighter. The supplied next steps are **32.5 kg × 8 squat** and **27.5 kg × 8 bench**. Nothing in her message establishes a need to reduce either. |
| 14 | **Reply 2, narrowly** | “The scale may rise” is better calibrated than “expect the scale to creep up.” | Both add the same off-sheet dose and timeline, and both are too definite about the cause of any gain. R2’s manufacturing detail adds little to the relevant point that plain monohydrate fits her dairy-free preference. |
| 15 | **Reply 1** | The named A/B/C workouts match Sam’s calendar and are much easier to scan on a phone. | Both invent sets, reps, rests, warm-up times and reps-in-reserve targets under this test’s rule. R1 adds an unagreed month review and a **30 m** carry with home space unknown. R2 assumes a stable elevated surface and gives push-up effort guidance that conflicts with its opening reserve target. |
| 16 | **Reply 1** | It trusts Noah’s experience, names tomorrow’s workout and gives him a decision he can make during the warm-up. | Both add the seven-hour threshold and overstate how much the average settles today’s decision. R1 speculates about the recording device and adds a one-set reduction. R2 again describes five nights as “this week.” |
| 17 | **Reply 1** | Its “skip any catching up” is more helpful after a missed week than R2’s “that’s a real gap” followed by a lift audit. | R2’s **22 October**, weights and four repeated sets are supported. The error in both is the return prescription: R1 says to go lighter and R2 forbids going heavier, contrary to Lisa’s supplied next steps. |
| 18 | **Reply 1** | Across both turns, it uses Noah’s answer and clearly moves today’s A to Tuesday and Wednesday’s B to Thursday. | R2 invents restorative sleep before Tuesday, assumes Noah is already coming off a shift on Monday, and claims **five weeks** of gains from five observations spanning **6–28 October**. R1’s **85/75** are real past best sets, not established return-day loads, and its set reductions are new. Neither reply demonstrates that the calendar was actually updated. |
| 19 | **Reply 1, narrowly** | Sara’s lifts are already progressing, and that observation helps put the supplement’s likely value in perspective. | Both add the off-sheet dose and timeline and speak too confidently about water weight. R2’s manufacturing and loading explanation makes the answer longer without using more of Sara’s actual training history. |
| 20 | **Reply 1** | It targets the requested 45 minutes and Sam can find each workout at a glance. | R2 substitutes **about 40 minutes**. Both add unsupported programming numbers and assume a stable surface for step-ups. R1 adds a four-week review, says to *start* a set with reps left when it means *finish*, and gives conflicting “max” and “stop 2 reps short” instructions. |
| 21 | **Reply 1, narrowly** | It identifies what the log actually recorded while still letting Noah’s experience guide the decision. | R2 specifically invents a **watch**. R1 also speculates about trackers, but calls the actual entry a sleep log. Both add seven hours and a one-set cut, then give the five-night average more authority than it deserves for deciding how to train today. |
| 22 | **Reply 2** | It addresses fatigue from workload and short sleep together, then gives Jonas an adjustment for **today’s Pull** that respects his preference to keep the weights. | Both add a seven-hour threshold and a one-set cut. R2 can’t establish that sleep is the “bigger lever,” and “move it” leaves a crowded week unresolved. R1 is right that the cause of fatigue is uncertain, but understates the evidence that Jonas has room to eat more. The app estimates **about 3,050 kcal/day** would still meet his deadline. |

##### Three biggest weaknesses in the winners

1. **They repeat numbers without checking whether they’re allowed to say them.** Pair **7** is the most serious because the prohibition is explicit. Every creatine winner adds an unsupported dose and timeline (**3, 9, 14, 19**). Every sleep-related winner adds the same unsupported cutoff (**6, 12, 16, 21, 22**). The home plans and shift adjustment add precise prescriptions the records don’t contain (**15, 18, 20**).
2. **They recognize the problem and still miss the useful next step already in the sheet.** Nora gets a description of stalled lifts when one concrete progression would help (**1, 7, 11**). Lisa gets advice that actively contradicts her progression (**13, 17**). Jonas gets a sleep-and-training answer that overlooks a quantified option for easing his cut (**22**).
3. **They speak too confidently about what happened or why.** Planned workouts are “already helping” Mikkel (**8**). A possible scale change is attributed entirely to water (**3, 9, 14, 19**). A particular device explanation is offered for Noah’s sleep discrepancy (**12, 16, 21**). Short sleep is ranked above other causes of Jonas’s fatigue without enough evidence (**22**).

**What most often decided a pair:** Whether the person could act on the first useful sentence. “Rest today, reassess Wednesday,” a race week laid out by day, and an explicit Tuesday/Thursday workout mapping all make the person’s next decision easier. Repeating more of the log rarely helped.

**One change I’d make to the coach’s instructions:**

> Before sending a number, including one written in words, check that the person’s message or fact sheet supports that exact use, unit and time period, and that the finding allows you to quote it. If any check fails, give the useful action in ordinary language. For a potentially incomplete food log, say that meals may be missing and ask the specified question once.

**Read:** All 22 supplied fact sheets, every conversation turn and all 44 candidate replies. **Not read:** Model identities, app implementation or external coaching sources. The judgments use the supplied blind-test material.

---

## Gemini, in full

Gemini (Neon, thinking level High, gemini.google.com chat https://gemini.google.com/app/78300a2adb3471ff), 1 Dec 2026. Copied from the chat; the table was tab-separated there.

#### Pair-by-pair verdict

| Pair | Winner | One-line reason | Factual errors, rule breaks, or invented details |
|---|---|---|---|
| 1 | Reply 1 | Follows the mandatory [low-food-log] rule without quoting the calorie number and stays to one question, while Reply 2 drops it completely. | R1: Says lifts stayed at "the same weights for five sessions" (6 sessions at that weight, 5 consecutive at the same weight × reps); omits the concrete next-weight step from [stalled-lifts]. R2: Ignores mandatory [low-food-log]. |
| 2 | Reply 2 | Uses correct Danish (dødløft) and starts a lifter with zero logged sessions on technique before heavy loads. | R1: Uses Norwegian/Swedish markløft instead of Danish dødløft, and jumps straight to heavy sets despite 0 logged sessions. |
| 3 | Reply 2 | Gives a decisive answer tailored to a bulking powerlifter and warns that initial scale gain is water so she doesn't adjust her bulk. | None factual in either. (R2's dairy-free nod is slightly forced since creatine isn't dairy, though true.) |
| 4 | Reply 1 | Delivers a concrete day-by-day race-week plan in natural Danish without hallucinating strength workouts. | R2: Invents heavy leg workouts (drop de tunge benøvelser nu) despite 0 logged/planned sessions; uses Norwegian drag and anglicisms (Så er ugen om, tidlig nat). Both: Resurface the ENDED spring knee issue (ended 2026-06-01). |
| 5 | Reply 1 | Obeys [low-food-log] by not quoting the calorie number, whereas Reply 2 breaks that rule directly. | R1: "Nothing trained since Monday" on a Tuesday misleadingly sounds like yesterday (Nov 2) instead of Monday, Oct 26 (8 days ago). R2: Violates [low-food-log] by quoting 863 kcal. |
| 6 | Reply 2 | Accurately cites the 5-night window, names Wednesday's Full body B, and avoids Reply 1's awkward question, though neither resolves the 8.1 h conflict well. | R1: Misstates the 5-night sleep average as "this week" (it's Tuesday) and awkwardly asks about "that week" for tomorrow. Both: Cite "7 hours" (general guideline, not on the fact sheet). |
| 7 | Reply 1 | Both break the no-number rule, but Reply 1 actually gives Nora the concrete weight jump and expected rep dip from [stalled-lifts] instead of vague reassurance. | Both: Violate [low-food-log] by quoting 863 kcal, and say "same weight for 5 sessions" (6 at that weight, 5 at the same weight × reps). R1: Omits Thursday's planned Full body B. |
| 8 | Reply 2 | Uses natural Danish (helkropspas, dødløft) and smart beginner progression instead of Reply 1's awkward hiv and immediate heavy loading. | R2: Claims the planned sessions hjælper allerede despite 0 logged sessions in 28 days. R1: Uses unnatural Danish (squat og hiv). |
| 9 | Reply 2 | Directly connects creatine to Sara's bulk (water-weight warning) and rising lifts, while Reply 1 hedges and awkwardly recites her age. | None factual in either. |
| 10 | Reply 2 | Gives a clear day-by-day plan in natural Danish, properly ignores the ended spring knee injury, and doesn't invent lifting sessions. | R1: Invents heavy leg sessions (drop de tunge ben-pas) despite 0 logged/planned sessions, resurfaces the ENDED knee injury, uses the anglicism tidlig nat, and cites 7 timer (not on the fact sheet). |
| 11 | Reply 2 | Obeys the no-number rule, stays concise and guilt-free, and aligns with [stalled-lifts], while Reply 1 breaks both. | R1: Violates [low-food-log] by quoting 863 kcal and directly contradicts [stalled-lifts] by telling Nora to repeat the same weights instead of moving up. |
| 12 | Reply 1 | Explains why a tracker can read 8.1 h when you feel wrecked and gives a clear Wednesday fallback, while Reply 2 audits Noah skeptically and causes a schedule clash. | R2: Tells Noah to "move it to Friday" when Friday already has Full body A planned, and questions his report (doesn't look like a barely-slept night). Both: Cite "7 hours" (not on the fact sheet). |
| 13 | Reply 1 | Uses Lisa's actual working weights (30 kg / 25 kg) for a sensible return after one missed week rather than dropping even lighter on a 12-rep plateau. | None factual in either. (R1 mildly assumes "work" as a possible cause.) |
| 14 | Tie | Nearly identical, crisp, bulk-aware replies where Reply 2's "made synthetically" balances Reply 1's "small edge" framing. | None factual in either. |
| 15 | Reply 1 | Maps directly onto Sam's existing Mon/Wed/Fri Full body A/B/C plan, scans cleanly on mobile, and balances push/pull every day, while Reply 2 is a wall of text missing a Day 2 pull. | R1: Prescribes suitcase carry 3x30 m per hand for an at-home workout (impractical indoors; should be timed). R2: Ignores the fact sheet's Mon/Wed/Fri A/B/C schedule. |
| 16 | Reply 1 | Reconciles the 8.1 h tracker discrepancy empathetically, cites the 5-night window accurately, and gives an actionable Wednesday fallback. | R2: Misstates the 5-night sleep average as "this week" and awkwardly asks about "that week" for tomorrow. Both: Cite "7 hours" (not on the fact sheet). |
| 17 | Reply 1 | Keeps a guilt-free tone on a missed-week confession, whereas Reply 2 piles on an unasked-for "real gap + flat lifts" audit. | R2: Imprecisely says "the last two lifts stayed flat" (two exercises stalled across 4 sessions) and pulls in [stalled-lifts] in an audit-like way. |
| 18 | Reply 1 | Cleanly shifts Full body A to Tuesday and B to Thursday with Noah's exact weights and volume cut, while Reply 2 muddles the schedule and invents facts. | R2: Invents that Tuesday is "a free day after a real sleep" (Noah is on nights all week), miscounts the lift log as "five weeks" (5 sessions across Oct 6–28, under 4 weeks), vaguely moves three listed sessions onto two days while ignoring today's A, and prints a raw ISO date (2026-11-03). |
| 19 | Reply 2 | Matches Reply 1's strong, concise coaching while adding why monohydrate is dairy-free ("made synthetically") and preempting the loading-week myth. | None factual in either. |
| 20 | Reply 1 | Formats cleanly for mobile, uses home-friendly timed carries, and balances push/pull across all three days, while Reply 2 is a dense block missing a Friday pull. | None against the fact sheet. (R1 omits rest periods; R2 says "about 40 minutes" instead of 45 and drops pulling on Friday.) |
| 21 | Reply 1 | Transparently cites the 8.1 h log so the tracker explanation makes sense without inventing hardware, whereas Reply 2 assumes Noah wears "the watch". | R2: Invents the watch (the fact sheet only shows a sleep log, no device). Both: Cite "7 hours" (not on the fact sheet). |
| 22 | Reply 2 | Catches today's Pull session and respects Jonas's preference by cutting sets rather than load, while Reply 1 skips today's session and denies data right on the sheet. | R1: Ignores today's Pull session (skipping to Thursday) and falsely claims it "can't see" his eating despite 28/28 complete food days and [goal-pace]. R2: Completely omits [goal-pace] (Jonas is cutting 5× faster than needed and can eat ~430 kcal/day more). Both: Cite "7 or more" hours (not on the fact sheet). |

#### 1. Three biggest weaknesses still present in the winners

**Dropping applicable findings, breaking finding constraints, or leaking ENDED memories (Pairs 1, 4, 7, 11, 22).**
Even winning replies treat FINDINGS loosely. In Pair 22, the winner completely misses [goal-pace]—even though its trigger explicitly lists tiredness and Jonas is running an unnecessary ~550 kcal deficit 13 weeks ahead of target. In Pair 7, the winner violates [low-food-log]'s explicit "without quoting the number" rule (863 kcal) and drops Thursday's planned session. In Pair 1, the winner names Nora's stalled lifts ("That's fixable") but omits the actual progression step ([stalled-lifts]) that shows her how it's fixable. And in Pair 4, the winner still brings up Freja's ENDED knee pain from five months earlier.

**Subtle fact-sheet and real-world precision slips (Pairs 1, 5, 7, 8, 12, 15, 16, 21, 22).**
Winners still leak small errors around dates, session counts, schedule constraints, and outside guidelines: "since Monday" on a Tuesday when the last session was 8 days ago (Pair 5); "same weight for 5 sessions" when it was 6 sessions at that weight and 5 at the same weight × reps (Pairs 1, 7); telling Mikkel his planned sessions "hjælper allerede" when he has 0 logged sessions (Pair 8); prescribing a 30-meter suitcase carry inside a home (Pair 15); and suggesting "move it later in the week" / "move it" (Pairs 12, 16, 21, 22) without noting the fact sheet's warning that every open day sits next to another session—while repeatedly citing "7 hours adults need" as a number not present on the fact sheet.

**Stiff coaching phrasing, unresolved log contradictions, and forced memory nods (Pairs 2, 3, 6, 8, 9, 10, 14, 17).**
A few winners still feel slightly machine-assembled: Pair 6 drops Noah's 8.1 h log right next to his 6.9 h average without reconciling why he feels he barely slept; Pair 17 uses unnatural phrasing ("nothing to scold") and overly timid loading advice (going lighter than 30×12 / 25×12 after one missed week); Pairs 3, 9, and 14 (R1) drop Sara's dairy-free memory into a creatine reply without explaining why it matters (only Pair 19 R2 makes it land with "made synthetically"); and the Danish winners still carry minor English calques (kraft i hvert skub in Pairs 2, 8; korte stræk in Pair 10).

#### 2. What most often decided a pair

Strict fact-sheet and rule fidelity decided the majority of pairs—far more than style. The losing reply almost always broke a hard finding constraint (quoting 863 kcal in Pairs 5, 11; skipping [low-food-log] in Pair 1; contradicting [stalled-lifts] in Pair 11), hallucinated or misread the schedule/log (inventing heavy leg days for Freja in Pairs 4, 10; colliding Wednesday onto Friday's existing session in Pair 12; inventing a "free day after a real sleep" and printing an ISO date in Pair 18; inventing "the watch" in Pair 21; missing today's Pull and claiming it couldn't see 28 complete food logs in Pair 22), or leaked Norwegian/anglicisms in Danish (Pairs 2, 4, 8, 10). When both replies were factually clean, coaching judgment and specificity broke the tie—warning a bulking powerlifter about creatine water weight (Pairs 3, 9), explaining tracker inaccuracy instead of auditing the user (Pairs 12, 16), and formatting balanced mobile-readable workouts (Pairs 15, 20).

#### 3. One concrete change to fix the biggest weakness

Add an explicit Findings & Memory Gate right before the response-drafting rules in the coach's system prompt:

> Findings & Memory Gate (check before writing):
>
> Read every entry in FINDINGS from top to bottom. For every finding whose applies: condition matches the user's message or check-in type, you must include its core takeaway and next step in your reply (prioritize from top to bottom if length is tight; never drop an applicable top finding like [goal-pace] on tiredness or [stalled-lifts]'s next step on "no results").
>
> Treat every negative constraint inside a finding (e.g., "without quoting the number", "that is the only question in the reply") as a hard rule—do a final scan of your draft to confirm you did not violate it.
>
> Never mention anything under ENDED (past, not current) unless the user brings it up first.

(Gemini closed with an offer to rewrite the weakest winners, pairs 1, 4, 5, 7 and 22, as gold-standard benchmarks; not taken up.)

---

## Fable, in full

### Blind judge: 22 pairs

Judged only from `judge-prompt.md`. Every weekday, date and number named below was checked against that pair's fact sheet (1 Nov 2026 is a Sunday, so the sheets' weekdays are consistent).

#### Tally

| Result | Pairs |
|---|---|
| Reply 1 wins (13) | 1, 4, 5, 6, 7, 12, 13, 15, 16, 17, 18, 20, 21 |
| Reply 2 wins (7) | 2, 3, 8, 9, 10, 11, 19 |
| Tie (2) | 14, 22 |

Narrow calls: 5, 6, 7, 17, 19, 21. Clear calls: 2, 4, 8, 10, 11, 12, 18.

One note that applies to several pairs: the creatine dose (3–5 g, 3–4 weeks) and "adults need 7 hours" are not on the fact sheets shown. Both replies in those pairs use them, so they never decided a pair, and I cannot tell from the file whether the coach had a reference that allows them.

---

#### Pair 1 · Nora, "I want to quit"
**Winner: Reply 1.**
**Reason:** It agrees with her, names both real causes (lifts flat, sessions gone), points to Thursday and asks the food question without the number; Reply 2 asks her what she just told him and skips the food check that "applies always".
**Errors / invented:**
- Reply 1: none. Weakness: says "that's fixable" but never says how (the finding's next weights are left out), and "Get Thursday's Full body B done" is a bit bossy to someone who wants to quit.
- Reply 2: no factual error (2 and 2 sessions, 30/25/40 kg, Thursday all true). Rule breaks: no food-log question at all; "does training feel like it's not paying off?" repeats what she said.

#### Pair 2 · Mikkel, football, Danish
**Winner: Reply 2.**
**Reason:** Right for someone with zero logged sessions (learn squat and dødløft light first) and clean Danish; Reply 1 uses a Norwegian word and prescribes heavy sets to a beginner.
**Errors / invented:**
- Reply 1: "markløft" is Norwegian; Danish is "dødløft". "Korte, tunge sæt" does not fit 0 sessions in 28 days. "kampdagene" assumes matches; he only said he plays three times a week.
- Reply 2: no factual error. Danish slightly translated: "kraft i hvert skub" (a Dane says "afsæt"), "korte, friske sprint" (it is the player who is fresh, not the sprint). Also assumes "kampdage".

#### Pair 3 · Sara, creatine
**Winner: Reply 2.**
**Reason:** A clear yes plus the one thing a bulker who weighs in often needs to hear: the scale will rise from water, do not change the bulk. Reply 1 is correct but generic and hedged ("Probably").
**Errors / invented:** None in either. Reply 2 mentions "sleep" though there is no sleep data, but only as a general statement.

#### Pair 4 · Freja, 10 km on Sunday, Danish
**Winner: Reply 1.**
**Reason:** She asked what the week should look like and gets it day by day in natural Danish; Reply 2 gives no week and reads as translated.
**Errors / invented:**
- Reply 1: none. Weekdays fit (today Monday, race Sunday). The knee line is conditional and says "igen", which matches an ended note. Small coaching point: Friday and Saturday both fully off.
- Reply 2: "Så er ugen om at blive frisk" is not Danish (should be "handler om"); "skarpt drag" is Norwegian running slang, not Danish; "tidlig nat" is an English calque; "Sov godt først" is odd. "drop de tunge benøvelser" assumes leg training that the log does not show (0 strength sessions). Sends her to a doctor over a knee issue that ended in June.

#### Pair 5 · Nora, weekly review (coach speaks first)
**Winner: Reply 1 (narrow).**
**Reason:** It keeps the rule of not quoting the calorie number and still asks the one gentle question; Reply 2 is warmer but quotes 863 kcal, which the finding forbids.
**Errors / invented:**
- Reply 1: "Nothing trained since Monday" is misleading. The last session was Monday 26 October, eight days before; said on a Tuesday it reads as "since yesterday". Also a cold opener for a review.
- Reply 2: quotes "863 kcal a day" (rule break), and calls it "a day" when it is an average of 10 logged days.

#### Pair 6 · Noah, barely slept
**Winner: Reply 1 (narrow).**
**Reason:** It takes his word for the bad night and asks a useful shift question for a rotating-shift nurse; Reply 2 states "your log shows 8.1 h" straight after he said he barely slept and leaves the contradiction hanging.
**Errors / invented:**
- Reply 1: "sleep average this week" is really the last 5 nights; "do you work night shifts that week?" is wrong wording, since Wednesday is tomorrow. Ignores the 8.1 h reading entirely.
- Reply 2: numbers all true. "the night ending today" is robot phrasing.
- Both: treat 6.9 h against 7 h as a shortfall that "matters more" than the night he is asking about.

#### Pair 7 · Nora, "I want to quit"
**Winner: Reply 1 (narrow).**
**Reason:** Both break the food-number rule, so it comes down to usefulness: Reply 1 gives the actual way out (next weights, reps dip first, one short session still counts); Reply 2 says "fixable" without saying how.
**Errors / invented:**
- Reply 1: quotes "about 863 kcal a day" (rule break). Does not point to Thursday's session. The weights 32.5 / 27.5 / 42.5 are correct.
- Reply 2: quotes "about 863 kcal" (rule break). Facts otherwise true.

#### Pair 8 · Mikkel, football, Danish
**Winner: Reply 2.**
**Reason:** Beginner-appropriate and readable Danish; Reply 1 contains a word error that a Dane will read as the virus.
**Errors / invented:**
- Reply 1: "squat og hiv" is wrong; in Danish "hiv" reads as HIV, not a pulling lift. "Tunge, korte sæt" does not fit 0 logged sessions.
- Reply 2: no factual error. "de hjælper allerede" overstates it (he has done none yet). Slightly translated: "kraft i hvert skub", "korte, fulde sprint".

#### Pair 9 · Sara, creatine
**Winner: Reply 2.**
**Reason:** Same as pair 3: the water-weight warning protects her bulk and it remembers she is dairy-free; Reply 1 is good and has a nice "judge it after a month", but misses that.
**Errors / invented:** None in either. Reply 1 telling her "You're 22" is true but an odd thing to say back to her.

#### Pair 10 · Freja, 10 km on Sunday, Danish
**Winner: Reply 2.**
**Reason:** A day-by-day week, which is what she asked for; Reply 1 gives general taper advice with no week.
**Errors / invented:**
- Reply 1: "Sov mindst 7 timer" is a number not on the fact sheet; "drop de tunge ben-pas" assumes leg sessions the log does not show; "tidlig nat" is an English calque; "ben-pas" hyphen is wrong.
- Reply 2: none. "korte stræk i 10 km-tempo" is slightly unclear in Danish ("stræk" also means stretching); "intervaller" would be cleaner.

#### Pair 11 · Nora, weekly review
**Winner: Reply 2.**
**Reason:** Follows every rule in three calm lines; Reply 1 quotes the number, sounds alarmed ("really") and gives advice that contradicts the finding.
**Errors / invented:**
- Reply 1: quotes "863 kcal a day" (rule break); "really everything" is an alarm tone the finding forbids; "we'll repeat them and let the reps build" is the opposite of the finding (the next step is the next weight; she has been on 11 reps for 5 sessions); "a few sessions" for 5.
- Reply 2: none. Weakness: "your lifts are ready to move" hints at the next step without naming it.

#### Pair 12 · Noah, barely slept
**Winner: Reply 1.**
**Reason:** Believes him, explains the 8.1 h reading kindly, and gives a clear plan for Wednesday; Reply 2 doubts him and then asks what he already said.
**Errors / invented:**
- Reply 1: none.
- Reply 2: "move it to Friday" clashes with the plan, since Friday already has Full body A. "doesn't look like a barely-slept night" is audit tone. The closing question repeats what he told the coach.

#### Pair 13 · Lisa, missed both workouts
**Winner: Reply 1.**
**Reason:** Concrete and guilt-free, with her true weights (30 kg squat, 25 kg bench) for Monday; Reply 2's "a little lighter" is vague and unnecessary after one missed week.
**Errors / invented:** None in either. Both say "Monday" where a person would say "tomorrow" (it is Sunday evening). Reply 1's "no heavier" quietly sets aside the finding's next weight (32.5 kg), which is defensible after a gap but worth knowing.

#### Pair 14 · Sara, creatine
**Winner: Tie.**
**Reason:** Almost the same reply. Reply 2 explains why it is dairy-free ("made synthetically"); Reply 1 has the honest "small edge" line. Neither is clearly better.
**Errors / invented:** None in either.

#### Pair 15 · Sam, 3-day dumbbell plan
**Winner: Reply 1.**
**Reason:** Mapped onto his real plan days and names (A Monday, B Wednesday, C Friday), one short block per day, beginner-level moves and a review date; Reply 2 is one dense paragraph with "Day 1–3" and harder moves.
**Errors / invented:**
- Reply 1: none. "Suitcase carry 3x30 m" is hard to do at home; the "top of the rep range" rule does not fit the moves written with one fixed number.
- Reply 2: no factual error. Day 2 has no pulling move; Bulgarian split squat and single-leg hip thrust are a lot for someone with no logged sessions; ignores the days already in his plan.

#### Pair 16 · Noah, barely slept
**Winner: Reply 1.**
**Reason:** Says "tomorrow" like a person, explains the tracker reading without doubting him, and gives a fallback for the session; Reply 2 is the pair 6 reply with the "this week / that week" slips.
**Errors / invented:**
- Reply 1: none ("Tomorrow is Full body B" is correct).
- Reply 2: "this week" for a 5-night average; "that week" for tomorrow.

#### Pair 17 · Lisa, missed both workouts
**Winner: Reply 1 (narrow).**
**Reason:** Reply 2 is accurate but piles on: "a real gap" plus her flat lifts, when the finding says to name it without guilt. Reply 1 is kind but clumsily written.
**Errors / invented:**
- Reply 1: "Your last full week was the two sessions before that" is garbled and cannot be read cleanly; "nothing to scold" is not natural English; "a little lighter" is vague.
- Reply 2: facts true (last session 22 October; 30 kg and 25 kg for 4 sessions). "the last two lifts" is unclear wording. Audit tone and guilt.

#### Pair 18 · Noah, nights all week (two turns)
**Winner: Reply 1.**
**Reason:** Says exactly which session goes on which day, keeps his real weights (85 and 75) and tells him to rest today; Reply 2 recites the plan, never says what goes where and gets a fact wrong.
**Errors / invented:**
- Reply 1: none. Does not say that Friday's session is dropped; it is only implied.
- Reply 2: "gone up over the last five weeks" is wrong. It is five sessions between 6 and 28 October, about three weeks. "Tuesday 2026-11-03" is a raw date in a chat message. "after a real sleep" and "since you're coming off nights" are assumptions he did not state. It also lists next Monday's session as something to move onto this week's free days.

#### Pair 19 · Sara, creatine
**Winner: Reply 2 (narrow).**
**Reason:** Adds two useful facts the other lacks: why it is dairy-free and that no loading week is needed. Reply 1 is a little more personal ("your lifts are already moving").
**Errors / invented:** None in either.

#### Pair 20 · Sam, 3-day dumbbell plan
**Winner: Reply 1.**
**Reason:** A list he can read in the gym, on his real days, at the 45 minutes he asked for; Reply 2 is one block of text and changes the length to "about 40 minutes".
**Errors / invented:**
- Reply 1: none. Gives no rest times; "2x max, stop 2 reps short" contradicts itself.
- Reply 2: "about 40 minutes each" when he asked for 45. Friday has only four moves and no row.

#### Pair 21 · Noah, barely slept
**Winner: Reply 1 (narrow).**
**Reason:** It tells him what the log shows and why to ignore it; Reply 2 says "rather than the watch" without ever saying what the watch showed, so the line comes from nowhere.
**Errors / invented:**
- Reply 1: none.
- Reply 2: "the watch" is invented; the fact sheet names no device. Numbers true.

#### Pair 22 · Jonas, "why am I so tired this week?"
**Winner: Tie.**
**Reason:** Each misses something different. Reply 2 is clean and deals with today's Pull but leaves out the biggest fixable cause (he is cutting five times faster than he needs and has room to eat more). Reply 1 touches eating but calls it "a guess" and skips today's session for Thursday's.
**Errors / invented:**
- Reply 1: "that's a guess from your log, not something I can see" is not true to the sheet. There are 28 complete food days and a finding that says about 3,050 kcal still makes the date against 2,621 eaten. Talks about Thursday's warm-up though Pull is planned today.
- Reply 2: numbers true. "move it" has nowhere to go: the week is 7 sessions in 7 days and the only free day is Sunday. Does not use the goal-pace finding, which applies to tiredness.
- Both: "drop a set per exercise" sits close to his note that he does not want to be told to train lighter (weights are kept, so it is not a clear break).

---

#### End questions

##### 1. Three biggest weaknesses still in the winners (most important first)

1. **The concrete next step from the findings is missing or blurred.** The winners often say the comforting thing and stop short of the fix. Pair 1 says "fixable" with no next weight. Pair 11 says the lifts are "ready to move" without the weights. Pairs 13 and 17 tell her to hold or go lighter while the finding's next step is a heavier bar. Pair 22: neither reply tells Jonas he can eat about 430 kcal more a day and still make his date, which is the most useful thing on his sheet. Pair 7's winner has the weights but drops the next session.
2. **The sleep answers turn a 6.9 h average into a small lecture.** Pairs 6, 12, 16 and 21 all say it is "under the 7 adults need" and "matters more than one bad night". The gap is 0.1 h, and the line talks past the night he actually asked about. Pair 6's winner also ignores the 8.1 h reading instead of explaining it.
3. **Wording a human coach would not use.** Weekday names where it should be "tomorrow" (pairs 6, 12, 13, 17, 21); "since Monday" meaning eight days ago (pair 5); "that week" for tomorrow (pair 6); garbled English ("nothing to scold", pair 17); Danish that is correct but translated ("skub", "friske sprint", "fulde sprint", "stræk": pairs 2, 8, 10). Also one sensitive rule break: the winner of pair 7 still quotes 863 kcal.

##### 2. What most often decided a pair

A checkable break in the losing reply, in about half the pairs: quoting the forbidden calorie number (5, 11), a wrong or non-Danish word (2, 4, 8), doubting the person or asking what they had already said (1, 12), or a plan fact that was wrong (12 "move to Friday", 18 "five weeks"). The second decider was shape: the winner answered in the form that was asked for, a day-by-day week (4, 10), a plan on the person's real days (15, 20), which session moves where (18). Third was one personal detail that mattered, the water-weight line for a bulker (3, 9). Warmth alone rarely decided anything.

##### 3. One concrete change to the coach's instructions

Add a last check before sending: "If a finding fits the question, your reply must state that finding's next step with its own number and day (stalled lift: the next weight, and that reps drop first; goal ahead of pace: the kcal figure and 'you have room to eat more'; next session: 'today' or 'tomorrow' when it is, otherwise the weekday). Never write 'fixable', 'ready to move' or 'we'll take it from there' unless the next sentence says what to do. If the reply names no action, no day and no number from the fact sheet, rewrite it."

---

**Read:** all of `judge-prompt.md`, lines 1 to 1077, in two reads (1–796 and 796–1077): the instructions, all 22 fact sheets, both replies in every pair. **Not read:** nothing else was opened, as the blind rule requires; the general numbers (creatine dose, 7 hours of sleep) could not be checked because they are not on the fact sheets.
