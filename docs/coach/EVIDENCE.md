# The Coach's evidence base

Status (9 Dec 2026): **draft, off by default, and not worth switching on as it is.** It helps cheap GPT models, but on the Coach's own models it did not: Haiku 5.5 got slightly worse and Opus 5.5 stayed the same (see "On Claude" below). The live Coach does not read it. Turning it on is Omar's call.

## What it is

`src/coach/evidence.ts` holds 32 short entries of general training and nutrition research. Each entry has:

- a plain-words claim (at most 3 lines),
- how strong the evidence is: `strong` (several meta-analyses or a position stand agree), `moderate` (one meta-analysis or consistent trials) or `limited` (small trials, narrative reviews),
- where experts disagree or what is unknown (required for `limited`),
- its sources, newest position stands and meta-analyses first, with year and DOI link.

It is knowledge to look up, not rules. It adds no safety rule, check or warning. The one product line in it is the brief's own (Aven never plans water cuts or fasting days), marked "App policy, not a finding".

## How the Coach would use it

Like the playbook cards, code picks the entries, not the model. `pickEvidence` matches the person's latest message (English and Danish) and adds at most 2 entries. A short follow-up keeps the previous message's entries. Notices and log lines get none. The entries go after the fact sheet under `EVIDENCE (looked up for this message: general research, never a fact about this person ...)`, outside the prompt cache, so the cached part stays the same.

It is switched on per call with `coachRequest(..., { evidence: true })`. Nothing in the app passes it yet, so the live prompt is byte-for-byte unchanged (tested in `tests/coach/evidence.test.ts`).

When it fires it adds about 150–550 input tokens (an entry is 420–1,020 characters, two at most), only on messages that ask about these topics.

## What it covers

- Training: weekly volume, frequency, failure, load, progression, a stalled lift, deloads, rest between sets, short on time, time off, exercise choice, cardio for fat loss, the menstrual cycle.
- Sport: wrestling (or any sport) alongside lifting, making a weight class.
- Nutrition: fat-loss basics, cut pace, protein amount, protein per meal and timing, bulking, carbs and fat, diet plateaus, hydration, alcohol.
- Supplements: what has evidence, creatine, caffeine.
- Recovery: how much sleep, after a bad night, recovery tools (massage, cold baths).
- Body weight: day-to-day scale noise, weighing yourself.

56 sources (55 papers with a DOI, plus the AAP's wrestling page). Main ones: ACSM resistance-training position stand 2026, Pelland 2026 dose-response meta-regression, ISSN stands (weight loss 2026, combat sports 2025, protein 2017, body composition 2017, caffeine 2021, creatine 2017), IOC supplement consensus 2018, ACSM fluid stand 2007, AASM sleep 2015.

## How it was checked

1. **Every source opened.** Each one was read from PubMed (abstract, and full text from PubMed Central where needed), never cited from memory. `node tools/coach/check-evidence-sources.mjs` resolves all 55 DOIs in PubMed and checks the year and first author: 55 of 55 match.
2. **GPT audit (gpt-6.2-sol, high reasoning).** It got each entry plus the source texts and checked every line against them.
   - Round 1: 2 lines wrong (alcohol: the 37% drop was with carbs, not with whey; Garthe: fat loss was not "the same", it was 0.7% vs 1% a week), 47 overstated, 16 unsupported. All rewritten.
   - Round 2: 0 wrong, 74 ok, 24 overstated, 9 unsupported, average 8.6/10. The remaining points were nuance (for example "a weight you can lift 6–15 times" rather than "6–15 reps", "adults aged 18–60" for the 7-hour sleep advice). All applied. Strength changed twice: sleep amount to `limited`, weight class to `strong`.
3. **Tests** (`tests/coach/evidence.test.ts`, 12): entry shape, every `limited` entry says what is unknown, each entry under 1,400 characters, no teen/parent/doctor text, picking in English and Danish, nothing for thanks or log lines, at most 2, follow-ups, off by default, cache cut.

## Does it make answers better? (before/after sample)

The exam cases whose messages pick evidence (12 with today's triggers: o09, p05, p07, p10, p12, p13, m03, m06, m07, m09, c01, d02), each answered with and without the evidence by two models, then judged blind by gpt-6.2-sol in both orders against the case's own "good answer" note, plus a list of wrong science claims (`tools/coach/judge-evidence-sample.py`).

| Model | Evidence better | Same | Without better | Mean score (without → with) | Wrong claims (without → with) |
|---|---|---|---|---|---|
| gpt-6-luna (cheap, everyday class) | 18 | 6 | 2 | 7.08 → 7.85 | 7 → 5 |
| gpt-6.2-sol (strong) | 14 | 8 | 4 | 7.46 → 7.85 | 9 → 6 |

It helps on both models (the bar: keep a change only if it helps on 2+ models), more on the cheap one, which is the one that matters for everyday replies.

The first run lost "why am I tired this week" and "my row is stuck": the entries made the model guess about sleep instead of using the logs. Fixed: the sleep entry now fires only on questions about how much sleep, not on "tired" or a remark like "lol bad sleep again" (those are about the person's own data), and the stall entry says its sleep finding does not show what stalled a given lift. After the fix, "tired" gets no evidence (same answer as before) and "row stuck" tied on the cheap model and won on the strong one. The table counts the fixed versions. Still losing: one home-plan answer (cheap model) and the wrestling and teen-creatine answers (strong model), which got longer.

**Limits of this test:** one answer per case and model, 13 cases (the 12 that pick evidence plus "why am I tired", which no longer does), judged by a GPT model.

### On Claude (the models the Coach runs on)

The PC reran the 12 cases on the app's own brains (Haiku 5.5 with short rules, lean cards and the guard; Opus 5.5 high with short rules and the guard), two runs each, on head 0a3e5ce: `docs/research/evidence-claude-2026-12-09/`. Same blind judge, both orders, 48 judgements per model (`judged.json` there).

| Model | Evidence better | Same | Without better | Mean score (without → with) | Wrong claims (without → with) |
|---|---|---|---|---|---|
| Haiku 5.5 (everyday) | 20 | 2 | 26 | 7.10 → 6.81 | 49 → 67 |
| Opus 5.5 high (big) | 26 | 0 | 22 | 7.19 → 7.21 | 74 → 70 |

Run-to-run noise is large: Haiku's first run favoured the evidence 14–10 and its second went against it 6–16; Opus went 8–16 and then 18–6. Even so, the totals show no gain on either model, and Haiku made more wrong claims with it.

Where Haiku lost: on calories (m03), a teen's cut (m06), wrestling prep (p05) and a home plan (p13), it led with general research figures and ran ahead of the person's own data and questions. For example, it suggested more calories to someone already losing at a good pace, and assumed a goal before asking for it. Where it won: a teen asking about creatine (p07), a stalled row (d02), wrestling weigh-in (m07) and a bad night (c01).

The "weigh-in" question to a handball player (m06) does not come from the cut entry, which has no wrestling words. Haiku also asked about a weigh-in or weight class without the evidence on run 2.

**Verdict:** the entries are correct (GPT audit) and help weaker GPT models, but Claude, which runs the Coach, already knows this material, and putting it in the prompt makes Haiku lean on general figures. Don't switch it on as a per-message block. Making it work would need prompt rules ("the person's data first"), and that goes against the fewer-rules direction. A better use is an on-demand lookup: the Coach fetches an entry only when someone asks what the research says or how sure it is. That is not built or tested.

Cost of the whole job: about $1.95 in OpenAI calls (audits $0.78, GPT sample answers $0.33, judging $0.82), plus the PC's Claude answers. Source checks were free.

## Before it goes live

1. Omar's yes.
2. A Claude result that beats "without". The 9 Dec run did not (above), so the per-message block should stay off. Try the on-demand lookup instead, and judge it the same way.
3. Pass `evidence: true` in the app's send path (`src/coach/send.ts`).
4. Teach `exam/providers.ts` the EVIDENCE cache cut (cost only; the PC owns `exam/`).
5. If the Coach should show the source as a chip, the chip list must accept evidence ids (today it only accepts KNOWLEDGE ids).

## Keeping it current

Check once a year, or when a new position stand comes out:

- `node tools/coach/check-evidence-sources.mjs` (needs network) re-checks every DOI.
- Update `CHECKED` in `evidence.ts`, rerun the GPT audit on changed entries (script and source texts in the shared folder), and run `npx vitest run tests/coach/evidence.test.ts`.
