# Outside review of the drag fix (GPT, 3 Dec 2026)

Omar's rule: important work gets a non-Claude check. Codex was out of usage, so this is one OpenAI API call made from the cloud thread "Get GPT to check the drag fix".

- **Model:** gpt-6.2-sol, reasoning effort medium, one call, no retries.
- **Input:** `review-prompt.txt` in this folder (write-up, method, raw log, `drag-matrix.sh`), plus `tools/native-blur-test/measure/measure.py` and five extra questions (A to E below): blur as cause, the fix, "matches Compose", known downsides of the flag, cheapest next test.
- **Tokens:** 7,459 in, 992 out (266 of them reasoning). Cost about $0.014 at OpenAI's listed $1 / $5 per million tokens (about $0.025 if the higher $2 / $10 rate some price sites list applies).

## GPT's review, verbatim

**Verdict: sound with fixes.** Keep React Native as the app’s route. Treat the flag as a promising default to validate, not a confirmed fix or proof of Compose parity.

1. **The capture can miss the drag.** SurfaceFlinger’s latency history holds about 128 entries, and the 1.05-second wait at 120 Hz nearly fills it before ADB overhead. Early frames can roll out. The script doesn’t timestamp when the swipe actually happens or verify that the panel moves. The log shows late gaps in swipe *samples*, not one drop *during each drag*. Capture the full gesture and check panel motion and input lag, not just presentation cadence.
2. **The flag wasn’t cleanly isolated.** Every baseline run preceded the fixed build; repeating the fixed build doesn’t control for run order. “Nothing else changed” also needs reconciling with the switch to gesture-handler buttons. The runner doesn’t verify the installed build or the resulting blur and motion settings. Use otherwise identical builds, verify the screen state, and alternate flag off and on.
3. **The timing breakdown doesn’t establish a cause.** It covers a recent subset of app frames, not the specific late presentation gaps. “GPU issue + swap” is elapsed time, not pure GPU work; neither it nor the GPU percentile establishes warming. The flag can bypass React Native’s normal update path for eligible props, but the log doesn’t show that layout recalculation caused the drops.
4. **Fix the metric labels and reconcile the script with the log.** The table counts gaps, not frames. The script divides frame count by the span *between* frames, inflating the reported 121 fps; use gap count, which gives roughly 120 Hz. The 15/18/13 ms numbers are reported 99th-percentile frame durations, not draw times for the slowest 1%. The log repeats `gfxinfo` lines that the supplied script would deduplicate; pin down which revision ran.
5. **Make the rollout conditional on real input tests.** On a representative heavy screen, repeat the longer workload with real drags and flings, then test taps and accessibility activation on moved controls. Use gesture-handler controls where the hit-testing issue applies; this test doesn’t justify replacing every button.

**A. Blur:** The nine late gaps with blur off argue that blur wasn’t necessary for the observed problem. They don’t show that blur has no cost or can’t contribute under heavier load.

**B. The flag:** Zero late gaps across the retained windows of 16 scripted swipe attempts is encouraging. Sixteen is enough for a smoke test, not enough to establish causality or reliability.

**C. Compose:** “Both recorded zero gaps over 12.5 ms in this test” is fair. “Matches Compose” implies equivalence the test can’t establish, even on that metric.

**D. Downsides:** High confidence: the fast path covers only eligible props, and synchronous updates can get out of step with layout commits or leave stale starting values for layout animations. Plausible but unverified here: visible jumps when those updates coincide, or regressions in other interactions on transformed views. Test the app’s exact Reanimated version and controls.

**E. Cheapest next test:** Run an off–on–off comparison on the same phone with verified flag-only builds. Capture each whole swipe with timestamps and confirm that the panel follows it. If the late gaps disappear and then return, confidence in the flag goes up substantially.
