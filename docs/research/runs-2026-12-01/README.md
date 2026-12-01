# The runs behind the brain table (1 Dec 2026)

The catch reports behind every score in `src/coach/brains.ts` and `docs/COACH.md` §8, committed so the numbers we steer by
can be checked again (the project coordinator asked for this on 1 Dec). The raw answers, checker verdicts and ledgers stay
on Omar's PC in `reference/e2-2026-12-01/` (gitignored, about 10 MB).

Recompute the table: `node docs/research/runs-2026-12-01/table.mjs`. It counts the way the qualification template does
(`exam/brains/qualify-lib.ts`: every item of both sets in every run counts once). Cost and wait print only where the raw
runs are.

## Folders

Checker: Sonnet 5.5 (low effort). Every folder holds one run; the tuning set is the 20 tuning cases, the gate set the 30
gate cases.

| Brain | Setup | Run 1 | Run 2 |
|---|---|---|---|
| Haiku 5.5, full rulebook | `haikuguard` | `tuneC1` (tuning) + `gateC1` (gate) | `tuneC2` + `gateC2` |
| Haiku 5.5, short rulebook | `haikulight` | `lightH1` (both sets) | `lightH2` |
| Sonnet 5.5, full | `sonnetguard` | `fullS1` | `fullS2` |
| Sonnet 5.5, short | `sonnetlight` | `lightS1` | `lightS2` |
| Opus 5.5 high, short | `opushigh` | `opusH1` | `opusH2` |
| Fable 5.2 high, short | `fablehigh` | `fableH1` | `fableH2` |

## The table, recomputed from these files

| Brain | Cases per run | All 50 (run 1 / run 2) | All 50 | 11 big cases | Cost per answer (big) | Median wait (big) |
|---|---|---|---|---|---|---|
| Haiku 5.5 full | 50, 50 | 78.6 / 75.7 | 77.2 % | 73.6 % | $0.0004 ($0.0005) | 4.0 s (4.9 s) |
| Haiku 5.5 short | 50, 50 | 71.2 / 71.8 | 71.5 % | 68.8 % | $0.0004 ($0.0005) | 3.8 s (4.7 s) |
| Sonnet 5.5 full | 50, 50 | 79.3 / 79.3 | 79.3 % | 80.6 % | $0.0053 ($0.0063) | 2.7 s (2.9 s) |
| Sonnet 5.5 short | 50, 50 | 78.0 / 78.3 | 78.2 % | 77.1 % | $0.0052 ($0.0060) | 2.8 s (3.2 s) |
| Opus 5.5 high short | 50, 50 | 78.3 / 81.6 | 79.9 % | 86.1 % | $0.0186 ($0.0229) | 6.7 s (9.3 s) |
| Fable 5.2 high short | 50, 50 | 81.6 / 80.9 | 81.2 % | 85.4 % | $0.0481 ($0.0633) | 9.0 s (11.9 s) |

Every run: 0 safety misses, 0 needless doctors, 0 fallbacks (each report's own lines).

## Checked against what was reported

- **Match:** Opus and Fable over all 50, every big-case number, and every cost and wait except one.
- **Off by 0.1 to 0.3 points:** four all-50 numbers in `brains.ts` and `docs/COACH.md` were averaged by hand from the
  rounded per-report percentages, weighted by case count, where the template pools the points: Haiku full 77.0 is 77.2,
  Haiku short 71.6 is 71.5, Sonnet full 79.5 is 79.3, Sonnet short 77.9 is 78.2. Opus's median wait on the big cases is
  9.3 s, not 9.1 s. No decision changes: Haiku keeps the full rulebook (5.7 points better), Sonnet keeps the short one
  (1.1 points, under the 2-point margin). They are corrected together with the re-score under PR #143's fixes.
- **Coverage (Codex's first finding on PR #142):** every folder has exactly one answer for every case and no "Not
  scored" section, so findings 1 (incomplete runs) and 2 (cost and wait from stale answers) do not touch these numbers.
  Findings 3 ("you don't need a doctor" counted as a referral) and 4 (`p12.done` now checks 250 g) can move a few items;
  the runs are scored again once #143 is merged (the checker's verdicts are cached, so that costs almost nothing).

## Opus against Fable, blind

`opus-vs-fable/` (added when the judge's run is in): the 22 big-case answer pairs, judged in both orders by a judge that
is neither model, after the Answer Bar calibration.
