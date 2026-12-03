# Codex review of the drag result (3 Dec 2026, verbatim)

Codex CLI 0.172.0, read-only, asked whether the drag research supports "the setting removes the drops while dragging" and "taps after a drag all count" (prompt below). Applied in `../native-vs-web-2026-12-02.md`.

## Prompt

```
You are an outside reviewer of a small performance research write-up. Read-only: do not edit anything.
Read these from the git branch origin/claude/project-thread-c4j1qx using `git show origin/claude/project-thread-c4j1qx:<path>`:
docs/research/native-vs-web-2026-12-02.md (the "drag frame drops" section in particular), and every file under docs/research/native-drag-2026-12-03/ (list them with `git ls-tree -r --name-only origin/claude/project-thread-c4j1qx docs/research/native-drag-2026-12-03`), plus the measuring scripts under tools/native-blur-test/measure/ on that branch.
The claim: React Native's ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS setting removes the roughly one-frame-a-second drops while dragging a blurred glass panel on a Samsung S26 Ultra at 120 Hz, and taps after a drag are all counted with gesture-handler buttons.
Judge: does the logged evidence actually support the claim as written? Are the measurements sound (frame counting method, sample size, off-on-off-on order, PC-sent swipes versus a real finger)? What is overclaimed, and what one extra test would settle it? Quote the log numbers you rely on. Under 500 words.
```

## Answer

**The evidence supports “sharply reduced” on this S26 Ultra. “Removes the drops while dragging” goes beyond what was measured.** The tap claim holds for all six gesture-handler taps tested, after the panel had time to settle.

**The strongest evidence is the off–on–off–on run.** In `sitting.log`, the late-gap counts were **7/986 → 1/1,000 → 7/908 → 1/897**. A late gap appeared in **11 of 16** flag-off swipe windows and **2 of 16** flag-on windows. Both flag-on exceptions exceeded 21 ms and occurred in the first window after launch. Warm-up is plausible. Repeating the reversal with hash-checked installs makes gradual session drift a weaker explanation, but there were only two runs per setting on one phone, with off always first in each pair. The thousands of frame gaps are repeated observations within those runs.

**The script measures screen cadence well, but cannot locate a hitch within a drag.** At 120 Hz, adjacent presentations are normally 8.3 ms apart. Counting intervals over 12.5 ms is a reasonable hitch measure. A long interval counts once even if it spans several missed refreshes. The original matrix found **9/1,008** late gaps with the flag off, both with and without blur, versus **0/1,008** and **0/1,000** with it on. Its 1.05-second wait could lose the swipe onset from SurfaceFlinger’s 128-entry history. The revised 0.85-second wait reduces that risk and correctly calculates Hz using intervals. Neither version timestamps actual touch-down and release or verifies panel movement during the frame run. A 300 ms straight PC-sent swipe occupies only part of each window. “One per second of dragging” therefore has no measured denominator.

**The tap result is credible but narrow.** All three configurations logged **6/6**, including ordinary React Native `Pressable` with the flag on. The counter followed the expected `0→1→2→3→4→5→1` sequence. The script waits 1.5 seconds after the swipe command, then locates the button through an accessibility dump before tapping. That demonstrates settled taps and gives no evidence of a gesture-handler advantage during motion.

**One decisive follow-up:** Run a counterbalanced real-finger comparison on the same handset, starting half the blocks with each build. Use repeated drags and flings, then tap the moving button immediately after release. Record touch events, panel position, presented frames, and button activations on one timeline. That gives a late-gap rate during confirmed panel movement and shows whether each immediate tap fires exactly once.

**Read:** The full write-up, all four research-folder files, all five measurement-folder files, and `rn/App.tsx`. **Not read:** No requested files omitted. This was a log review without a handset rerun.