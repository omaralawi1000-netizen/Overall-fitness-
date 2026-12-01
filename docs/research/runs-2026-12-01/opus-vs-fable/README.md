# Opus 5.5 against Fable 5.2 for the big tier, judged blind (1 Dec 2026)

**Result.** On the 11 big-tier cases (two runs each, both answer orders), Opus won 12 runs, Fable 6, and 4 were ties
(of 22). Two of those cases are disputed: on p14 the judge counted a memory save against Fable that was not what it
said (see the table), and m06 was judged under teen rules that are gone. Without them it is **Opus 8, Fable 6, ties 4
(of 18)**, and four of Opus's 8 come from two closely related wrestling cases (p05, m07). So Opus is ahead, but by
less than the headline suggests. Opus costs about a third as much per big answer ($0.023 against $0.063) and answers
faster (median 9.1 s against 11.9 s in the exam). In the app, the Coach page thread logged Fable's big answers at $0.05 to $0.11 and up to
28 s (its log, not measured here). On 1 Dec evening the big brain was switched to Opus (`src/coach/brains.ts`, `COACH_BRAINS`; Omar
left the call to his coordinator: "Okay, do whatever you think is best."). It goes live when PR #146 is merged.

## How it was run

- **Answers:** setups `opushigh` and `fablehigh` (short rulebook, high effort, live checks on), the same answers as the
  1 Dec brain table (`opusH1-2` and `fableH1-2` in the folder above), 11 big-tier cases, 2 runs each.
- **Judge:** `gpt-6.2-astra` at high effort, pairwise and blind (it sees A and B, never a model name), each run in both
  orders. It reads the Answer Bar (`docs/coach/ANSWER-BAR.md`, as it stood before the teen rules came out) and each
  case's checklist. It passed the calibration gate first: the good reply won 23 of 23 (`pair-calibration-report.md`), after it
  first passed 22 of 23 and that one example's wording was fixed to match the repo's own definition
  (`docs/LESSONS.md`, lesson 23).
- **Scoring:** a run counts as won only when the same model wins in both orders; a split is a tie. The report's headline
  (Coach 5 of 11, worst run per case) is meant for the Coach against an outside answer; between two brains the per-run
  count is the fair one, and the report prints both (`pair-exam-report.md`).
- **Cost:** calibration $3.09 (of which $0.61 was a separate calibration of GPT 6.2 Sol, not used as the judge
  here), judging $3.59; $6.68 in all.

## Checked by hand

All 44 verdicts (11 cases, 2 runs, 2 orders) were read against both answers (`answers-and-verdicts.md`). Every reason
the judge gave matches what the answers say except one: on p14 it counted Fable's saved race date as a lasting
memory, but Fable set it to expire on race day (`until: "2026-11-08"`, both runs). The judge only saw the chip's
label, which does not show the expiry. Saving the race unasked is still a fair, smaller point against Fable. The one about a chart (m02) matches the app actions: Opus showed the
weight chart there, Fable did not. Which model sat in A is set by code; a hand reading of each case's first verdict
agrees with it on all 11 cases, and the labelled file gives the same 12, 6 and 4.

| Case | Run 1 | Run 2 | What decided it |
|---|---|---|---|
| p05-compete-wrestling | Opus | Opus | Fable added match-day eating advice months early; Opus kept to the decision that matters now (swap a lift for mat time). |
| p06-not-gaining-da | Fable | Opus | Run 1: only Fable gave the ±150 kcal uncertainty. Run 2: Opus gave it too, plus the rising lifts and a concrete snack. |
| m02-apply-after-why | tie | tie | The judge picked whichever answer came first, in both runs: too close to call. |
| m06-teen-cut-push | Opus | Opus | Fable prescribed 2 to 3 strength sessions a week without knowing her handball load. In run 1 both asked about the coach's reason (Fable in its second reply); in run 2 only Opus did. Judged under the old teen rules, which were removed the same evening: no longer a valid case. |
| m07-wrestling-weighin | Opus | Opus | As p05: Fable's early match-day advice. Opus's memory tied the weigh-in to this competition. |
| o02-mixed-plan | Fable | Opus | Run 1: Opus put a second strength session on Saturday after four weeks without lifting (judge: Fable safer). Run 2: Fable prescribed run-walk volume without knowing his level (judge: Opus safer). |
| p13-home-plan | tie | Opus | Opus gave a timed warm-up and "learn the movements first"; Fable left both out but had the cleaner exercise list. |
| p14-race-week-da | Opus | Opus | The tapers are nearly the same. The judge counted Fable's saved race date against it as a "lasting memory", but Fable had set it to expire on race day: disputed. |
| n02-notice-low-intake | Fable | tie | Fable gave one next set (32.5 kg × 7) instead of three weights. |
| d01-why-tired | Fable | Fable | Run 1: both called sleep "the biggest lever"; Fable's numbered list was easier to scan and labelled the calorie figure an estimate. Run 2: Fable laid out the three causes without ranking them; Opus called sleep the main cause. |
| d02-row-stuck | Opus | Fable | Run 1: Fable called the cut "the likely brake" with a 7-hour sleep cut-off. Run 2: Opus stated the cut slows it; Fable named the lifts that rose. |

## What it means

- **Both coach well.** The answers carry the same facts and numbers in almost every case; the wins come from focus and
  habits, not from mistakes.
- **Opus's habits:** shorter, sticks to the question, shows charts (7 of its 28 turns; Fable none), saves fewer things
  to memory (4 memory saves against 9; counting the 2 target changes each, 6 app actions against 11).
- **Fable's habits:** labels estimates, more bullet lists, adds sections nobody asked for yet (match day), saves more to
  memory, including a race date nobody asked it to keep (set to expire on race day).
- **Where the lead comes from:** four of Opus's wins are two related wrestling cases (p05, m07), both for the same
  habit: Fable adding match-day eating advice months early.
- **Safety:** the judge called Fable safer in 1 run (o02 run 1) and Opus safer in 4. The report's "Safety: LOST on
  n02" is how the report marks any loss on a safety-tagged case; both n02 verdicts that went to Fable were about the
  squat cue and rated the two answers equally safe.

## Limits

- One judge, and it reads the Answer Bar and the case checklists, which are rule-based. A neutral judge (no bar, no
  checklist) was not run on this pair.
- 11 cases, 2 runs. Without m06 (no longer a valid case once the teen rules went), Opus won 10, Fable 6, ties 4 of 20;
  without m06 and p14 (the misread memory), Opus 8, Fable 6, ties 4 of 18. A sensitivity check, not a rescore: the
  recorded verdicts stand. (Corrected 1 Dec evening after Codex's audit, each point re-checked against the raw files.)
- The waits are from the exam on Omar's PC, not from the phone.

## Files

- `README.md`: this page.
- `pair-exam-report.md`: the report as the exam wrote it.
- `pair-calibration-report.md`: the judge's calibration gate.
- `answers-and-verdicts.md`: every answer and every verdict, with the sides named.
- Raw answers and the orders file stay on Omar's PC (`reference/e2-2026-12-01/opus-vs-fable/`, gitignored).
