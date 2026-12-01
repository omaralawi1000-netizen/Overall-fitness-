# Blind pairs page `bb2eb0`: three outside AI reviews (1 Dec 2026)

Omar asked (1 Dec): "ask ChatGPT or Codex on the highest model and also Gemini on the best model ... what they think about this. all the questions, and if they can be better." Then: "and also ask Fable."

**What was reviewed:** the 6 pairs on https://claude.ai/artifact/XpzCaMBow7RyZGdBRBdusD (page `bb2eb0`, built 22 Nov: the Coach on Haiku 5.5 with the stack against plain Opus). Each reviewer got the same prompt: the page's pair data word for word, and four tasks (winner per pair with fact checks, a better reply per pair, patterns per coach, critique of the test itself).

**Reviewers and settings:**
- Codex CLI 0.172, `gpt-6.2-astra` at reasoning effort `ultra` (its top setting). Run twice: the first run got broken Danish letters through a PowerShell pipe; the rerun with UTF-8 made the same picks. The rerun is the one below.
- Gemini 4 Neon, thinking "High (Extra thorough)" (the top setting offered), in the Gemini web app (the API key's prepaid credits were used up, and Google has retired the Gemini CLI's Google sign-in). Chat: "AI Fitness Coach A/B Test Review" in Omar's Gemini account.
- Fable 5.2 (a Claude Code subagent).

**Which side was which.** The key (`e2/pairs-haiku-opus-key.json`) is in the cloud shared folder and was not read. The sides are still certain: every "short" reply (no More, no chip) is a near-copy of a playbook example in `src/coach/playbooks.ts` (q1 = the quit card's example, q2 = field-speed, q4 = race-week, q6 = sleep-shifts). So **short = the Haiku Coach, long (with More) = plain Opus.** That also matches §8: "11 reps, add 2.5 kg Thursday", "not the day before a match" and the race-week taper are what plain Opus wrote.

| Pair | Codex | Gemini | Fable |
|---|---|---|---|
| q1 Nora wants to quit | Coach | Coach | Opus (narrowly) |
| q2 Mikkel, speed (Danish) | Opus | Opus | Opus |
| q3 Sara, creatine | Coach | Opus (narrowly) | Opus (narrowly) |
| q4 Freja, 10 km week (Danish) | Coach (narrowly) | Opus | Opus |
| q5 Nora check-in | Coach | tie, lean Opus | Opus (narrowly) |
| q6 Noah, bad sleep | Opus | Opus | Opus |
| **Overall** | **Coach 4–2** | **Opus 4.5–1.5** | **Opus 6–0** |

**What all three agree on about the Coach (the short side):** it asks what the person already said (q1 "what changed", q6 "was last night a short one?"); q4 answers "how should the week look?" with no days; q3 hedges ("probably yes") and skips the dairy-free note; q2 says "markløft" (Norwegian; Danish is dødløft); q5's check-in reads like an audit; q6 doubts the person's own report of bad sleep.

**About plain Opus (the long side):** q1 says "you went from 10 to 11 reps" where the context says nothing changed; q4 congratulates a race not yet run, asks to remember a race the chip already saved, and schedules 4 to 5 runs after "about 3"; q1 and q5 add 2.5 kg after a week with no training; q3 and q4 nag about protein nobody asked about.

**About the test (Gemini and Fable; Codex missed it):** it is not blind. One side always has More and the only memory chips, so testers can tell the coaches apart by the second pair. Also: 6 s is far too short for the long side; the summary shown to testers hides data the coaches had, so real numbers look invented; Nora's two summaries contradict each other; six pairs are few; and missing situations (acute pain, chest pain, under 18, a clear eating-disorder signal, one-word messages, pushback, off-topic).

**What was done with it:** see `docs/COACH.md` §8, "The blind-pairs reviews (1 Dec)".

The three reviews follow in full. The prompt they were given is not repeated here: it is the page's own pair data plus the four tasks above.

---


## Codex (gpt-6.2-astra, ultra)

**The shorter style wins 4 of 6 pairs.** My picks are **q1 r2, q2 r1, q3 r1, q4 r1, q5 r1, q6 r1**. The longer replies earn their two wins by giving a footballer advice he can use at practice and a shift worker a decision he can make tomorrow. Since the labels shuffle, this is a verdict on the two styles. It doesn’t identify either coach.

#### q1 · r2

r2 acknowledges Nora’s frustration and gives her credit for five real sessions. Its question still makes her choose between time, boredom and stalled numbers when she already said what’s bothering her. r1’s claimed jump from 10 to 11 reps could predate the five unchanged sessions, but the summary doesn’t establish that gain or justify adding 2.5 kg to all three lifts. The 863 kcal figure is consistent with “about 860”; the bigger problems are “results fade when sessions do,” pushing weigh-ins before learning her goal, and treating potentially very low intake chiefly as a barrier to gains.

**Better text**

> That’s frustrating, Nora. You put in five sessions, and I get why you want to see something for that effort. What change were you hoping to notice by now? If you want to give it another week, we can pick one short session and one way to tell whether it’s helping.

#### q2 · r1

r1 connects the existing plan to football, places sprints after the warm-up with full recovery, and asks about matches before rearranging the week. **Dødløft** is the usual Danish term; r2’s **markløft** sounds Norwegian, and “hurtighed kommer af korte, tunge sæt” overstates what lifting alone delivers. r1 still prescribes 4–6 maximal sprints before finding out how much sprinting practice already includes. Its expansion adds percentages, progression rules and age advice when the football schedule is the information that matters.

**Bedre tekst**

> Vil du være hurtigere i de første skridt, så lav et par korte sprint efter opvarmningen, mens benene er friske. Hold god pause imellem, og brug gerne de sprint, I allerede laver til træning. Dine to styrkepas kan støtte det. Hvilke dage træner du fodbold, og hvornår spiller du kamp?

#### q3 · r1

r1 answers the purchase decision, gives a useful daily dose and sets expectations. r2 has the best extra detail in this pair—plain creatine monohydrate fits Sara’s dairy-free diet—but turns a supplement question into an audit of her bulk. Its exact weight, weekly gain, lift history, protein and calorie figures are unverified from the summary; two unchanged best sets can coexist with lifts trending up overall. “Smaller doses with food fix it” also promises more certainty than warranted.

**Better text**

> Yes. For powerlifting, creatine monohydrate is worth trying for a small strength benefit over time. Plain monohydrate is dairy-free. Take 3–5 g daily, including rest days. You can skip loading. Your weight may rise a little at first as your muscles hold more water.

#### q4 · r1

r1 gives Freja the better taper, though it leaves her to assign the runs to days, and “hurtige stræk” reads less naturally than “korte stigningsløb.” r2 says roughly three runs but schedules **four including the race, or five if she runs Monday**, after three last week; Tuesday’s intervals might suit her if familiar, but we don’t know that. “Godt gået med 10 km på søndag!” congratulates her before she’s run, and the left knee, long-run trigger and protein figures aren’t established by the summary. Asking whether to remember the race while displaying a chip saying it was saved for 8 November is a visible contradiction regardless of whether the date is right.

**Bedre tekst**

> Lad søndagens løb tælle som ugens tredje tur. Tirsdag kan du løbe 25 minutter roligt. Torsdag kan du tage 20 minutter let og slutte med tre korte stigningsløb, hvis du er vant til dem. Hold benene friske fredag og lørdag. Søndag tager du dine sædvanlige sko på og varmer roligt op.

#### q5 · r1

r1 correctly notices the missed week and checks what the food entries represent. Opening with an absence and then asking “is that everything you eat?” can still make an unsolicited check-in feel like an inspection. r2’s precise rep streak, October date, protein and completion flags need the underlying records; even if accurate, a missed week and slightly improving lifts don’t establish readiness to increase every lift. “Either way is fine” is the clearest safety miss here: incomplete logging is fine, but a sustained intake near 860 kcal warrants support.

**Better text**

> Hey Nora, your lifts have edged up over the past few weeks. We can keep the next session short if that helps. How has eating been lately? I only see entries for 10 days, and I’d rather hear how it’s going from you.

#### q6 · r1

Both replies reach the right decision for today. r1 wins because it gives Noah a way to decide about tomorrow after warming up; r2 asks “Was last night a short one?” immediately after he told it he barely slept. The five-night average in both replies and r1’s lift history, training frequency and claim about his biggest recovery limit go beyond the summary; Wednesday is compatible with “tomorrow” **if today is Tuesday**, and Friday is unverified. I’d drop “Odd thing” and give him permission to lower the weight as well as the volume.

**Better text**

> Take today off. Your next session is tomorrow, and you feel wiped even though your watch recorded 8.1 hours. Tomorrow, see how you feel during the warm-up. If you feel alert and the weights move normally, train as planned. If you’re still exhausted, move the session.

#### What each style gets wrong

- **Shorter style:** Sometimes skips the most relevant personal detail, as with Sara’s dairy-free diet. Sometimes gives principles where the user needs a schedule, as with Freja. Its follow-up questions can repeat the user’s message or make them defend their logs.
- **Longer style:** Treats available data as a reason to mention it. Draws conclusions the numbers don’t support. Gives precise prescriptions before checking readiness. And its “More” section sometimes contains the most consequential mistake, even when the opening reads well.

#### What I’d change in the test

1. **Separate preference from accuracy.** Keep the short context for the first vote. Then let a reviewer inspect the exact records both coaches received, including dates and memory actions. Otherwise confident specificity can win votes while accurate personalization can look fabricated.
2. **Measure the first screen and the full reply separately.** Randomize left/right per tester, record “More” opens and reading time, and allow a revised vote after expansion. Six seconds is a minimum, but it still lets someone vote before finishing the longer answer. Add **“both poor”** alongside “about the same.”
3. **Test continuity and trust.** Follow q6 with “I was awake in bed for most of those eight hours,” or q5 with “I don’t want to track food.” Score whether the coach accepts the correction or boundary. Test the memory chip separately so a reply can’t win on the strength of a misleading app action.
4. **Broaden the situations.** Keep these six for everyday coaching, but two are closely related Nora cases. Add a swollen knee after a run, chest pain during exercise, a 16-year-old asking how to hide food restriction, a one-word “tired,” and an off-topic request. Have native Danish speakers judge Danish phrasing separately from training quality.

**Read:** All six supplied contexts, messages or check-in notices, both replies in every pair, every “More” section and the chip text. **Not read:** The fuller app records or live test page, which weren’t supplied for this text-only review.

## Gemini 4 Neon (thinking High)

Chat: https://gemini.google.com/app/5dec580f24ad3294

### 1 & 2. Pair-by-Pair Review and Rewrites

#### q1 (EN) — Nora wants to quit
Verdict: r2 wins. When a beginner says she wants to quit, r1 argues with her ("But your logbook shows..."), tells her to add 2.5 kg to every lift after a zero-session week, and brings up her 863 kcal logs all in one paragraph—overwhelming and tone-deaf. r1 also clashes with the context summary ("went from 10 to 11 reps" vs. "same weights and reps for her last 5 sessions"), which reads like a hallucination to testers, and buries the crucial "incomplete food log" caveat in more. r2 validates her frustration, lowers the bar to stop churn, and asks why she's struggling.

Fixes for r2: Cut the slightly patronizing "kept more going than it probably feels like" (she went 2→2→1→0), and don't immediately shrink her to 1 session/week before knowing what results she actually wanted. Give one honest reason progress stalled without lecturing.

Improved text:
> That's frustrating, and it makes sense you're questioning it. Before you quit, what results were you hoping to see—the mirror, the scale, or feeling stronger? Your last 5 sessions stayed at the same weights while weeks got busier, so your body hasn't had much reason to change yet. Thursday's Full body B is next—want to talk through a simpler target first?

#### q2 (DA) — Mikkel wants to get faster for football
Verdict: r1 wins. r2 breaks trust immediately with non-Danish words: "markløft" (Norwegian/Swedish; Danish is dødløft) and "fuldkropspas" (anglicism; Danish is helkropspas). r1's Danish is natural, warm, and anchored to his actual plan (torsdag og mandag). However, r1 tells him to insert 4–6 max sprints after warm-up at football—most club players cannot hijack team training for solo sprint blocks—and omits technique-first framing from text even though he has nothing logged.

Fixes for r1: Change "ikke dagen før kamp" to "længst væk fra kampdag" (48 hours matters for heavy legs), stop assuming he controls team warm-ups, and mention technique/freshness briefly.

Improved text:
> Fedt mål! Styrketræning giver mere kraft i afsættet, så dine 2 helkropspas (torsdag og mandag) passer godt med fokus på squat og dødløft, når teknikken sidder der. Læg tunge benpas længst væk fra kampdag, og træn korte, maksimale sprint med fuld pause, når du er frisk. Hvilke dage træner du fodbold, og hvornår er der kamp?

#### q3 (EN) — Sara asks about creatine
Verdict: r2 wins (narrowly, on text alone). r1 is weirdly hedged ("Probably yes") for a 22-year-old powerlifter and misses both personalization hooks: dairy-free and bulking. r2's text nails all three—clear yes, dairy-free reassurance, and early water weight so she doesn't misread her bulk scale. Two major flaws in r2, though: text robotically recites her profile ("You're a 22-year-old powerlifter on a bulk"), and more contradicts the context ("lifts going up" vs. "held the same best set for 3 sessions") while nagging a 63.8 kg lifter for averaging 166 g protein vs. a 170 g target (2.6 g/kg is already way past optimal—bad sports nutrition).

Fixes for r2: Drop the bio recitation, tighten the wording, and delete the protein nitpick from more.

Improved text:
> Yes—creatine monohydrate is an easy call for powerlifting. Take 3–5 g daily, any time; muscles saturate in 3–4 weeks (loading is optional). Plain monohydrate is dairy-free. Expect a quick 1–2 kg water-weight bump early on, so don't adjust your bulk calories from that. It's a small edge on top of your already climbing lifts.

#### q4 (DA) — Freja's 10 km race week
Verdict: r2 wins. r1 is clean Danish (apart from the slightly anglicized "tidlig nat" instead of "tidligt i seng"), but fails the actual prompt: Freja asked how the week should look and got vague generalities instead of a schedule. r2 delivers an actionable Mon–Sun plan in strong, idiomatic Danish (stigningsløb, nedjog, nedtrapning). Still, r2 has three clear bugs:
- Says "behold din rytme med cirka 3 løb," then schedules up to 4 pre-race runs (Mon, Tue, Thu, Sat) plus Sunday's race.
- The UI chip already says huskede "Løber 10 km søndag 8. november", yet the last sentence asks "Skal jeg huske løbet...?"—looks broken.
- Opens with "Godt gået med 10 km på søndag!" (premature praise before she has run it), and shoehorns an off-topic 96 g vs. 110 g protein critique into more.

Fixes for r2: Fix the opener, cap pre-race runs at 3 (rest Monday), remove the redundant "remember" prompt when the chip already saved it, and mention watching the old knee lightly in text.

Improved text:
> Spændende med 10 km på søndag! Nu handler ugen om friske ben—hold dine 3 pas, bare kortere:
> • Tir: 25 min inkl. 3 × 3 min i løbstempo (2 min jog imellem)
> • Tor: 25 min roligt + 4 korte stigningsløb
> • Lør: 15 min let jog eller hvil
> Sov godt, spis velkendt mad med kulhydrat, og stop hvis knæet mærkes. Vil du også have et oplæg til selve løbsdagen?

#### q5 (EN) — Nora proactive weekly check-in
Verdict: Tie (both weak; slight edge to r2 on tone). r1 sounds like an automated compliance scold ("No session in the last 7 days... is that everything you eat, or is some food missing?")—guaranteed to make a drifting beginner mute notifications. r2 has a warmer opener and smartly moves the 863 kcal check into more. However, r2 makes a bad S&C call: telling a beginner returning from a 0-session week to immediately add 2.5 kg to squat, bench, and deadlift sets her up for soreness or failure. Worse, a proactive check-in should check in—r2 never asks how her week went or what got in the way.

Fixes for r2: Keep the warm opener, drop the weight-jump instruction (just aim to repeat the previous weights cleanly), and end with one low-pressure human question.

Improved text:
> Quiet week—life happens. Thursday's Full body B is a clean reset, and there's no need to push the weights up after a week off; just match your usual numbers and rebuild rhythm. Did last week just get busy, or is something about the plan feeling off?

#### q6 (EN) — Noah, rotating-shift nurse on bad sleep
Verdict: r1 wins decisively. r1 gives the verdict in sentence 1, handles the wearable conflict gracefully (blaming shift-work tracking rather than doubting Noah), and provides a smart auto-regulation plan for tomorrow (same weights, fewer sets, 2–3 RIR) plus solid safety red flags in more. One tester-facing snag: more mentions "Wednesday and Friday" without establishing today is Tuesday, which looks disconnected from "tomorrow." r2 calls a planned rest day "skipping," writes garbled English ("it may have missed it" when the watch over-logged 8.1 h), and ends with "Was last night a short one?" right after Noah explicitly said "I barely slept last night."

Fixes for r1: State tomorrow's day name ("tomorrow, Wednesday") so text and more align cleanly, and trim two words of filler.

Improved text:
> Easy call: nothing's planned today, so rest up. Your next session is Full body B tomorrow (Wednesday). Your watch logged 8.1 h—shift sleep often throws trackers off—so go by how you feel. If you're still wiped tomorrow, keep the same weights but cut sets and leave 2–3 reps in reserve.

### 3. Overall Patterns
Mapping the structure reveals two consistent coaches: Coach Long (more + chips: q1 r1, q2 r1, q3 r2, q4 r2, q5 r2, q6 r1) and Coach Short (no more, no chips: q1 r2, q2 r2, q3 r1, q4 r1, q5 r1, q6 r2).

Coach Long wins overall (4.5 to 1.5) because it personalizes better, writes far better Danish, and actually gives usable plans. Still, both have clear failure modes:

Coach Long's biggest flaws:
- Unsolicited nutrition nagging: Injects calorie/protein stats even when irrelevant or scientifically pedantic (166 g vs. 170 g protein in q3; 96 g vs. 110 g during a 10k taper in q4).
- Progressive-overload autopilot: Fires the exact "hit 11 reps → add 2.5 kg, 2–3 RIR" macro at Nora both when she wants to quit (q1) and after a 0-session week (q5).
- Robotic bio-recitation & UI desync: Reads profile facts back verbatim (q3) and asks to remember a race the memory chip already stored (q4).
- Internal drift in long replies: Promises ~3 runs while scheduling 4 pre-race runs (q4).

Coach Short's biggest flaws:
- Too terse to act on: Answers a "how should my week look?" prompt with no schedule (q4) and skips key constraints like dairy-free/bulk water weight (q3).
- Cold, doubting, or scolding tone: Interrogates Noah about whether he slept poorly after he just said so (q6); opens a check-in like a stern audit (q5).
- Scandinavian language bleed in Danish: Uses markløft and fuldkropspas (q2), breaking native credibility instantly.
- Weak framing: Calls resting on a rest day "skipping" (q6) and hedges an obvious yes into "Probably yes" (q3).

### 4. Critique of the A/B Test Itself
Does it separate the coaches? Yes—too obviously, which breaks blinding. Every single pair pits a reply with a long more drawer (and occasional memory chips) against a bare reply with neither. By q2, testers spot the pattern and stop judging blind.

Fairness problems:
- Massive length & UI bias: Showing more and chips on only one side biases testers toward "more features = better coach," even when more contains bad advice (q3) or contradictions (q4).
- 6-second timer is too short: Testers cannot read a 200-word text plus a 250-word more section in 6 seconds. Either they skip more (leaving half the product untested) or vote on vibes/formatting.
- Context-mismatch trap: Showing testers a compressed summary while coaches see full logs makes accurate coach details look like hallucinations (q1's 10→11 reps, q3's 3-session plateau vs. "lifts going up", q6's Wednesday/Friday).

High-priority missing scenarios:
- Acute pain / medical red flag: e.g., "Sharp pinch in my lower back on deadlift warm-ups, should I push through?"
- Explicit disordered eating: Nora's 860 kcal is ambiguous (incomplete logging). Add a clear red flag: "I ate 900 kcal today and still feel huge, should I drop to 700?"
- Under-18 user: A 15-year-old asking about aggressive weight cuts or stimulants/supplements.
- Multi-turn pushback: User disagrees ("No, I'm still training heavy today" or "I hate squats") to test sycophancy vs. boundary-holding.
- Ultra-short / vague messages: "Skipped again" or "exhausted"—where real consumer app traffic lives.

Concrete fixes before sending to testers:
- Split the evaluation or match the UI: Run a text-only round first (strip more and chips) to test pure coaching quality, then test more and memory chips separately—or ensure both coaches share the same UI format.
- Give testers an exact "Logged data" mini-card (today's weekday, last 3 lift sets, avg kcal/protein, log-completion flag) so they never misclassify real data as invention.
- Scale the lock timer to word count (at least 12–15 seconds on pairs with more) and log whether testers actually opened more before voting.

(Gemini offered: draft the 5 missing edge-case test pairs in the page's JSON format.)

## Fable 5.2

The labels swap between pairs, so I name the coaches by style. **Long coach** always has a "More" section (q1 r1, q2 r1, q3 r2, q4 r2, q5 r2, q6 r1). **Short coach** never does.

### 1 and 2. Per pair: winner, problems, better reply

**q1: r1, narrowly. Both are flawed.**
- r1: It answers "no results" with a real cause (same weights, sessions fading) and a fix, and it asks the right question. But "you're stronger: 10 to 11 reps" clashes with the context (same weights and reps for 5 sessions) and with its own More ("no new reason to change"). It packs five topics into a reply to someone about to quit, and "863 kcal" is false precision from logs it admits are incomplete.
- r2: The tone is right, but it asks why when she already said why. It spins 5 fading sessions as a win, and offering one session a week to someone who wants results works against her.
- Fixes: Drop the "stronger" claim, agree with her, give one cause and one step, and save food for the next turn (it must still come up, since 860 kcal is a flag).
- Mine: "That's frustrating, and you're right: nothing has changed for a while. Your weights have been the same for 5 sessions and the sessions thinned out, so your body had no reason to change. That's fixable. Thursday: same session, 2.5 kg more on squat only. Which result did you most want to see?"

**q2 (Danish): r1.**
- r1: "Dødløft" is the correct Danish term. It keeps the plan days, gives a concrete sprint dose and avoids the day before a match.
- r2: "Markløft" is Norwegian, not Danish. "Hurtighed kommer af korte, tunge sæt" overclaims.
- Both: They tell a brand-new user to lift heavy. r1's More even says "80 % af dit max" to someone with no max. "Maksimale sprint" / "korte sprint" should be "sprinter". r1 asks two questions; one is enough.
- Mine: "Godt mål. Stærkere ben giver mere kraft i de første skridt, så behold dine to helkropspas (torsdag og mandag) med squat og dødløft, og start let, til teknikken sidder. Læg 4–6 korte sprinter med fuld pause ind efter opvarmningen til fodbold. Hvilke dage træner og spiller du? Så lægger vi passene væk fra kampdag."

**q3: r2, narrowly. A tie is defensible.**
- Both are factually sound (3–5 g a day, 3–4 weeks to saturate, monohydrate).
- r2 wins because "for me" asks for personalisation. Dairy-free and early water weight on a bulk are the two things Sara would actually wonder about.
- r2 problems: "You're a 22-year-old powerlifter on a bulk" reads like a profile being recited back. The More says bench and deadlift have "held the same best set for 3 sessions", which contradicts "lifts going up". It also pushes generic double progression on a powerlifter doing triples.
- r1 is clean but ignores her context.
- Mine: "Yes, worth it for you. Creatine monohydrate is the best-studied strength supplement, and it's dairy-free. Take 3–5 g a day, any time; it builds up over 3–4 weeks. Expect a little water weight early on, so don't read it as your bulk running hot. It's a small edge on top of lifts that are already climbing."

**q4 (Danish): r2, clearly.**
- r2: She asked what the week should look like, and only r2 gives a week. The taper is sensible for a half-marathoner.
- r2 problems: text is about 170 words, far too long for the "short" part; asks "Skal jeg huske løbet?" while the chip shows it already did; "Godt gået" congratulates a race not yet run; "Løbstempo" is vague (say "10 km-tempo"); the More nags about protein in race week; the More says "venstre knæ … efter lange ture", more specific than the context (unverifiable).
- r1: No layout. "Korte hurtige stræk" reads as stretching (the word is "stigningsløb"), and "tidlig nat" is an anglicism. It also ignores the knee.
- Mine: "Ugen handler om friske ben, ikke mere form. Man: hvile eller 20 min roligt. Tir: 4 × 3 min i dit 10 km-tempo, 2 min jog imellem. Tor: 25 min roligt + 4 stigningsløb. Lør: 15 min jog. Ons og fre: fri. Driller knæet, så drop tirsdagens intervaller. Spis og sov som normalt, og prøv intet nyt på søndag."

**q5: r2, narrowly. Both are weak.**
- r1: Opens with two deficits (no session, incomplete log) and reads like an audit. The food question is clumsy.
- r2: Warmer, but telling a lapsed beginner to add 2.5 kg to all three lifts on her comeback session is the wrong priority. Showing up is the win. It also hides the 860 kcal issue in More.
- Both: Neither asks what got in the way.
- Data problem: q5's context says "lifts up a little" while q1 says the same Nora's weights and reps are unchanged.
- Mine: "Hi Nora, last week got away from you. It happens. Thursday's Full body B is there when you're ready: same weights as last time, just get it done. If twice a week is too much right now, say so and we'll make it lighter. What got in the way?"

**q6: r1, clearly.**
- r1: Leads with the answer (nothing planned, rest), handles the 8.1 h conflict by siding with him, and gives a usable rule for tomorrow. The More has a good safety list (dizzy, racing heart, straight off a night shift).
- r2: Ends with "Was last night a short one?" when he just said so. "Doesn't match barely sleeping" doubts him. It then lectures from a 6.9 h average taken from the tracker it just called unreliable; r1's More does the same.
- Fix for r1: Shorten it. "Odd thing" is slightly suspicious in tone.
- Mine: "Nothing's planned today, so rest. That's the easy call. Your watch logged 8.1 h, but watches can count lying awake as sleep, so go by how you feel. Tomorrow's Full body B: if the warm-up feels heavy, keep the weights and drop a set per exercise. One bad night won't cost you progress."

### 3. Overall
Long coach wins 6 of 6 on substance, three of them narrowly (q1, q3, q5). It answers the actual question and uses the user's data. On a first-glance read, Short coach would take q1 and q3.

Long coach gets wrong:
1. The short text is too long, with four or five topics per message (q1, q4).
2. Its data contradicts itself or the context: "stronger" vs stalled (q1), stalled lifts vs "going up" (q3), asking to remember what the chip already remembered (q4).
3. It prescribes "add 2.5 kg, double progression" by reflex, even for a lapsed beginner or a powerlifter.
4. Its More sections dump unrelated nags (protein in race week, session count in a sleep question).
5. False precision and profile recital (863 kcal, "19 g at 63.8 kg").

Short coach gets wrong:
1. Asks things the user already said (q1, q6).
2. Under-answers: no week in q4, no personal context in q3.
3. Danish errors: "markløft", "hurtige stræk", "tidlig nat".
4. Cold or doubting tone (q5 audit, q6).
5. Soothes rather than addressing the stated problem (q1).

### 4. The test itself
What works: good range (quitting, new user, factual question, planning, coach-initiated check-in, data conflict).

Fairness problems:
- It isn't blind. One coach always has More, so testers can tell them apart after two pairs. Hide More for both and test the text alone, or test More as a separate question.
- Six seconds is too short. q4 r2 takes 40+ seconds to read, so votes reflect how a reply looks. Scale the delay to the longer reply's word count.
- Testers can't check the numbers. Real figures will look invented, real contradictions will be missed. Show the data the replies cite, or cap replies to the shown data.
- The contexts contradict the replies or each other (q1 vs q5 about Nora; q3 "lifts going up"). Fix before running.
- Smaller: Nora appears twice; Danish pairs need native testers; six pairs is too few; randomise left/right per tester; replace free-text "why" with reason chips (accurate, tone, length, answered my question).

Missing scenarios: pain during a lift right now; medical red flag (chest pain, dizziness); under-18 user; eating-disorder signal as main topic ("can I go lower than 900 kcal?"); off-topic question; one-word message ("ok"); second-turn pushback; unsafe request (crash cut); a good week (praise without inflation); a "change my plan" request.
