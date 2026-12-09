# The evidence base on Claude: Haiku 5.5 and Opus 5.5 answers (9 Dec 2026)

The before/after sample of `docs/coach/EVIDENCE.md`, rerun on the models the Coach really runs on. Made on Omar's PC (the
cloud Anthropic key returned 401 that day). Judged blind by gpt-6.2-sol in both orders (`tools/coach/judge-evidence-sample.py`;
no non-Claude judge worked on the PC, so the judging ran in the cloud): **no gain on Claude, keep it off.** The numbers and
the verdicts: `docs/coach/EVIDENCE.md`, "On Claude".

## What was run

- **Brains as in the app** (`src/coach/brains.ts`): Haiku 5.5 with the short rulebook, the lean cards and the live checks
  (setup `haikulean`); Opus 5.5 at high effort with the short rulebook and the live checks (setup `opushigh`). Each with
  the evidence on: `haikuleanev`, `opushighev` (`exam/v2/run-answers.test.ts`; `Setup.evidence` passes
  `evidence: true` to `coachRequest`). Both models answered every case, whatever its route tier, so each model is
  compared with itself.
- **Cases:** the 12 that pick evidence on PR #167's head `0a3e5ce`: o09, p05, p07, p10, p12, p13, m03, m06, m07, m09, c01,
  d02. **Two runs** of each (one answer per case was a limit of the GPT sample), so 48 pairs: 24 Haiku, 24 Opus.
- One answer was retried by the live checks (m06, Haiku with evidence, run 2: "sends away"); no fallbacks, no errors.

## Files

- `answers.jsonl`: 96 answers in the judge's input format (`id`, `setup` = `haiku-r1`, `haiku-r2`, `opus-r1`, `opus-r2`,
  `ev`, `good`, `facts`, `turns`, `says`). Judge with
  `python3 tools/coach/judge-evidence-sample.py docs/research/evidence-claude-2026-12-09/answers.jsonl judged.json`.
- `answers-old-triggers.jsonl`: answers made on the first head (`58e9e61`) that today's triggers no longer produce:
  "why am I so tired this week?" (d01) and "lol bad sleep again" (r01) with and without the old sleep entry, and "why is
  my row stuck?" (d02) with the old stall entry. Kept for the two questions the GPT sample lost.
- Run 1's d02 answers with evidence were made again on `0a3e5ce` (its stall entry changed); every other run-1 prompt is
  the same on both heads (only the sleep and stall entries changed).

## Cost

$1.44 on Anthropic for all answers (both heads, both runs, two test calls): Haiku $0.03 for 70 calls ($0.0004 each),
Opus $1.41 for 69 calls ($0.02 each). Judging the 48 pairs in both orders should cost about $0.50 on gpt-6.2-sol.

## A first read (Claude reading Claude's answers: not blind, not the verdict)

Read by hand before the judge's numbers came in. It decides nothing; the GPT judge does.

- **On Claude the evidence changes little.** Most pairs say the same thing in nearly the same words, on both models.
  Average length: Haiku 82 → 80 words, Opus 115 → 120.
- **Small gains seen:** Haiku dropped a needless "check with your doctor" for a healthy adult on creatine (o09, run 1);
  a short nap tip after a bad night (c01: Opus in both runs, Haiku in one).
- **Small losses seen:** Haiku with the cut-pace entry asked a 17-year-old handball player about her weigh-in and weight
  class and wrote "on the mat" (m06, run 1; run 2 also asked about a weigh-in, and one run without the evidence asked
  whether it was for a weight class). Haiku with evidence offered to move m03's target to 2,420 kcal in run 2, where the
  case note says the current target already fits. Opus's wrestling answer (m07, run 2) got much longer with the evidence,
  as on GPT.
- **"Why am I so tired this week?" (d01):** on Claude the old sleep entry did not cause guessing. With and without it,
  both models used the logs (6.3 hours on average, under 6 on three of five nights, 7 sessions in 7 days). Opus's "adults
  need 7 or more" appears without the evidence too (it comes from the knowledge pack). With today's triggers d01 picks no
  evidence, so the question is closed.
- **"Why is my row stuck?" (d02):** Jonas has no sleep log in this case, only the note that he works split shifts. With
  the old stall entry Haiku added "your cut and short nights can add to it", a guess (1 of 1 run; without the evidence
  it named only the cut). With the fixed entry Haiku named only the cut, in both runs. Opus names short sleep from split
  shifts as a likely brake **with and without** the evidence, in all four answers: that is Opus's own habit from the
  memory note, not the evidence.

## The judge against this read

The judge saw more than this read did. Haiku with the evidence lost overall (20 better, 26 worse, 2 ties; more wrong
claims, 49 → 67) and lost m03, m06, p05 and p13 in all four judgements, by leading with general figures before the
person's own data; Opus came out even (26 to 22, wrong claims 74 → 70). The runs disagreed a lot, so one answer per case
would have misled either way. The read above was right on d01 and d02 and on m06 being a loss.
