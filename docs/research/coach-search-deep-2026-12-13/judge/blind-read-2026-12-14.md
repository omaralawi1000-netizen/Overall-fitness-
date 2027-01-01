# Second blind read (14 Dec)

Codex was asked to judge `blind.md` on 13 Dec 23:59 UTC and again on 14 Dec; it had not answered when this was written.
So a fresh Claude agent judged blind: it was given only copies of `judge/blind.md` (sheet 1) and `deep-budget/blind.md`
(sheet 2), was told not to open any key, and fact-checked the important claims on the web. Unblinded afterwards with
`judge-key.json` (shared folder) and `deep-budget/key.json`. Not independent of Claude as a model, so it is a second
read, not the outside check.

## Sheet 1: a (Brave as built), b (Brave + 2 full pages), c (Claude's own search), 18 questions

| Route | Mean /10 | Outright wins |
|---|---|---|
| a Brave as built | 7.11 | 4 |
| b Brave + full pages | 7.03 | 5 |
| c Claude's own search | 6.86 | 3 |

Per question (route: score): fact-worlds-2027 a 9.5, b 9, c 9 · fact-squat-record b 5.5, a 5, c 2 · deep-reps a 8, b 8,
c 6.5 · deep-deload a 7.5, c 7.5, b 7 · deep-tendon a 7.5, b 7.5, c 7 · deep-caffeine b 7.5, a 7, c 6.5 · deep-sleep a 8,
b 7.5, c 6.5 · deep-cold b 8.5, a 8, c 7 · new-month b 7, a 6.5, c 6.5 · new-wada c 8, a 4.5, b 4 · dk-dm c 8, a 4.5, b 4 ·
dk-gym-price a 7, b 6, c 4.5 · wrestling-rehydrate a 8, c 7.5, b 7 · injury-hamstring b 8, a 7.5, c 6.5 ·
supp-creatine-brain c 8, a 7, b 7 · supp-beta-alanine a 7.5, b 7.5, c 7 · sleep-nap b 7.5, c 7.5, a 7 · fail-nothing all 8.

Read: a tie within noise. Full pages (b) do not beat Brave's passages; Claude's own search is not better either (it won
WADA 2027 clearly, lost the squat record with a wrong name, and answered the Danish gym question in English).

## Sheet 2: a2 (Brave, 4,096 tokens) vs e (Brave deep budget, 12,288 tokens), 12 research questions

| Route | Mean /10 | Outright wins |
|---|---|---|
| e deep budget | 7.21 | 5 |
| a2 normal budget | 7.00 | 3 |

4 ties. Supports the `deep` flag, more mildly than my own non-blind read (4 better, 0 worse).

## What the judge flagged that matters more than the route

Every route sometimes treated an old item as current: the squat record (a newer 355.5 kg from 2025 was missed by all),
the WADA list (2025 or 2026 list given when the 2027 list was out), and the Danish championship given as "next" when it
had passed. Being current is the weak spot, not the search route.
