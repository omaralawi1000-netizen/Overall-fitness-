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

# Second review, gpt-6.2-astra high (10 Dec 2026; Omar's rule: every GPT run on Astra High)

At 2da42ee plus the CLAUDE.md rule. Cost $0.236.

**No unintended live Coach change found.** `src/coach/brains.ts:113–117` switches quick and deep to Sonnet and leaves big on Opus. `src/coach/send.ts:74–81` still routes before selecting the brain: Sonnet gets the short rulebook, full cards and default medium effort; Opus keeps high effort. No retry, action, key-handling or request-format logic changed. The meter selects the existing Sonnet row at `src/coach/claude-web.ts:14`, including the correct **$0.10/M cache-read** rate.

Two gaps in the new live test:

- **`exam/brains/send-live.test.ts:31–35` — the model assertion does not verify routing or the model on the wire.** `send()` selects the brain from `COACH_BRAINS[tier]` and returns that same `brain.model` as `answer.model` (`src/coach/send.ts:74–75,108`). If “why am I so tired” were misrouted to Sonnet instead of Opus, the assertion would still pass. Give the default cases independent expected tiers and check the outbound Messages body’s `model` against the expected model.
- **`exam/brains/send-live.test.ts:32–37` — a local fallback passes as a model answer.** After a failed answer check and retry, `send()` can substitute fallback text and return `ok: true` with `fellBack: true` (`src/coach/send.ts:98,108`). The script prints that text as `Coach:` and reports only `retried`. For an end-to-end proof of a usable model answer, fail on `a.fellBack`; a successful retry can still pass.

**NIT** `exam/brains/send-live.test.ts:6,16`: the spend warning says “a few cents on Sonnet,” but the default set includes the Opus case, measured at $0.056 by itself (`docs/PROGRESS.md:21`).

**NIT** `docs/COACH.md:205–207`: “Gemini first” and “A small model routes” still read as current Coach behavior. The new text at `docs/COACH.md:217–219` says the phone Coach calls only Claude, and `src/coach/send.ts:74–81` computes the tier before the model call. Mark the older bullets as historical.

## What was done
- `send-live.test.ts`: the default cases carry the tier each must route to; every model the send path actually called is
  checked against that tier's brain; a shown fallback fails the run; the cost line says about $0.06.
- `docs/COACH.md` §7: "Gemini first" and "A small model routes" are marked as the early plan.

## Follow-up rounds (gpt-6.2-astra high, 10 Dec)
- Round 3 ($0.074): the wire check read claudeAsk's argument, not the request body; an id outside the expected list checked
  its tier against itself; the reported-model check had been dropped. All three fixed (the model is read from each outgoing
  request body through `fetchFn`, at least one request is required, a case needs an expected tier, both checks kept).
- Round 4 ($0.072): `id:tier:extra` and inherited names like `constructor` passed as a tier. Fixed.
- Round 5 ($0.02) at 10dc9f1: **CLEAN**. GPT spend on PR #168 in all: about $0.46.
