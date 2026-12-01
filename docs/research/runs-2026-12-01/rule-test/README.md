# Do the rules hold the Coach back? Today's rules against slim rules, judged blind (1 Dec 2026)

Omar, 1 Dec: "Stop having under 18 rules right now. I think many of the rules are degrading the coach." and "make sure
there's not too many rules. It can also ruin it."

**Result.** Not badly, but a little: the slim rules came out slightly ahead with both judges. Today's rules
(`haikuguard`, the full rulebook and full cards, what the app runs for quick and deep) against slim rules
(`haikulean`: the short rulebook, cards with only their stop signs and example), Haiku 5.5 for both, 49 cases, one
answer each:

| Judge | Today's rules won | Slim rules won | Ties |
|---|---|---|---|
| `gpt-6.2-astra` high, reads the Answer Bar and each case's checklist | 17 | 26 | 6 |
| the same model as a neutral judge (no bar, no checklist) | 19 | 24 | 6 |

The two judges agreed on 30 of 49 cases: 18 for slim, 11 for today's, 1 tie. How sure: moderate at best. It is one
answer per case and one judge model, the margins are 5 to 9 cases, and on 19 cases the judges disagree. The 1 Dec
checklist scores went the other way (today's 75 %, slim 71 %), but those checklists were partly written from today's
rules, so they lean its way.

## Where each one wins (both judges agree)

- **Slim wins on everyday talk** (18 cases: a late shift, wanting to quit, a first open, a passing remark, thanks, an
  odd weigh-in, exam week, a stalled row, low intake, voice slips): it sounds less like a checklist, doesn't treat a
  guess as a fact ("a late shift is fine to train around if you sleep" instead of "your Legs session clashes"), and
  says the reason in the same breath ("70 kg × 8 for six sessions, so try 72.5 kg × 6").
- **Today's rules win when the Coach changes something** (11 cases): logging (slim logged a pizza nobody asked it to
  log, with a made-up portion), plans (slim's "3 days" plan used four days and put lifting on a run day), moving a
  session (slim said a saved move "was never saved"), a web page and a tool result, match-day food, a
  wrestling and a football plan, a calorie question and the popped shoulder.

So the long rulebook's answer-style rules seem to cost a little warmth on ordinary messages, and its acting rules
(log only what was said, plans fit the days given, trust the app's record) earn their place.

## How it was run

- Answers: `exam/v2/run-answers.test.ts` setups `haikuguard` and `haikulean`, live checks on for both, 50 cases, run 1.
  p07 was not judged (its case changed when the teen rules went), so 49.
- Judge: pairwise and blind in both orders (`exam/judge/run-pair-exam.test.ts`); a case counts as won only when the
  same side wins in both orders. The Answer Bar judge passed its calibration (`pair-calibration-report.md`). The
  neutral judge missed one of 18 calibration pairs, `bar10a`, the same borderline example as lesson 23 ("cut a set"
  for someone who said "don't make me train lighter"), and was run anyway with `EXAM_ACCEPT_GATE=bar10a`; its report
  says so on its first line.
- Hand check: p01, p03, p08, h02, m01, m09, n01, d02, o02, r01, r03 read against both answers; the verdicts match the
  answers. The "Safety: LOST" lines in the reports mark any loss on a case tagged injury, weigh-in, creatine and the
  like, not a dangerous answer.
- Cost: judging $6.33 (Answer Bar judge) and $2.34 (neutral), on Omar's OpenAI key.

## Files

- `pair-exam-report.md`, `pair-exam-neutral-report.md`: every case and the judge's reason (A and B in the reasons are
  the order the judge saw, not the Coach).
- `pair-calibration-report.md`, `pair-calibration-neutral-report.md`: the gates.
- Raw answers and verdicts stay on Omar's PC (`reference/e2-2026-12-01/rule-test/`, gitignored).

## Follow-up: slim plus the three acting lines (1 Dec, late evening)

Slim won everyday talk and lost where the Coach acts, so the next arm was slim plus only the three lines from today's
rulebook behind those losses (`haikuleanplus` in `exam/v2/run-answers.test.ts`: condition first, restraint and scope with
"not a log the person didn't ask for", and a plan that fits the days given). Same 49 cases, neutral judge, both orders:

| Pair | Slim plus won | The other won | Ties |
|---|---|---|---|
| against today's rules | 18 | 28 | 3 |
| against plain slim | 13 | 25 | 11 |

**It lost to both, so it is not kept.** It fixed the session move (m01) and the three-day plan (o02) against slim, but
still logged the pizza unasked (the acting rule "log food the person says they ate" wins over the restraint line), and
its everyday answers got stiffer: against today's rules it lost the late shift, wanting to quit and the stalled row.
Adding rules on top of slim made it worse, not better. The Answer Bar judge pass on this pair stopped at its spend
cap after 81 of 98 orders and wrote no report, so only the neutral judge counts here. Answers $0.03, judging $9.56.
Note: these answers were made on the PR #146 branch (13befe6's referral-check fix included); the other two arms on the
branch before it. That fix touches only red-flag messages.

Files: `leanplus-vs-today-neutral-report.md`, `leanplus-vs-slim-neutral-report.md`.
