# GPT review of PR #168 (9 Dec 2026)

Codex was at its usage limit (11:40 and 15:06 UTC), so `gpt-6.2-sol` (high reasoning) reviewed the PR diff at 4c5c2d7 plus
`src/coach/brains.ts`, `send.ts` and `claude-web.ts` in full, asked for bugs and anything that could change live Coach
behaviour beyond the model swap. Cost $0.064.

## Its review, verbatim

1. **The swap makes Sonnet’s cache-read price affect the live spend meter.** `src/coach/claude-web.ts:14` lists Sonnet at `$2/M` for input and `$0.10/M` for cache reads. At Anthropic’s standard cache-hit rate of 10% of base input, that should be `$0.20/M` unless this model has a pricing exception. `costOf` uses the listed rate directly (`src/coach/claude-web.ts:56–59`), so the meter and the new smoke test would both undercount the cached-input portion. Verify the tariff before relying on the **$0.002–$0.003** estimate in `docs/PROGRESS.md:22`, and label it as the result of two live samples, not a general per-answer cost.

2. **The live smoke test can pass without verifying the switch.** `exam/brains/send-live.test.ts:29–35` checks only `sent.ok` and prints the tier and model. If all three cases were routed to Opus, the test could still pass. A blank or comma-only `SEND_CASES` also produces an empty list (`:15`), so with a key set the test passes without making a request. Reject an empty list and assert the expected tier and model for the default cases. The run described in `docs/PROGRESS.md:21` is an observed result, not a regression check the script enforces.

Other than using Sonnet’s existing price entry, I found no unintended live behavior change. Quick and deep retain medium effort and the short rulebook, with the intended full cards; big remains Opus at high effort. Routing, retries, action handling, key handling, and request construction are unchanged.

## What was done
1. Not a bug: Anthropic lists Sonnet 5.5 cache reads at $0.10 per million (an exception to the usual tenth of input), so
   `claude-web.ts` is right. The cost line in PROGRESS.md now says it was measured on a few answers.
2. Fixed in `exam/brains/send-live.test.ts`: an empty `SEND_CASES` is refused, and every answer must come from the brain
   `COACH_BRAINS` names for its tier.
