# The Coach's models, harder questions and web search (plan, 9 Dec 2026)

**Status: PROPOSED.** Nothing here is built. Omar asked for it on 9 Dec ("Research please and make a 9 and double check
everything plan this to make it good", then "Try to actually make it a good plan"), after his direction earlier the same
day, written in `docs/COACH.md` §7 "Mid-tier models for everyday" (PR #168). That PR moves the everyday Coach to Sonnet
5.5. This plan builds on it and does not redo it.

His direction, in short: mid-tier models for everyday (Sonnet now, also Gemini Neon and GPT 6.2 Sol, better ones later);
for harder questions either raise the effort (up to extra high) or switch to a better model; and web search.

## 0. In short

| Question | Pick | Main reason | Main trade-off |
|---|---|---|---|
| Who answers everyday? | **Sonnet 5.5 at medium effort**, one maker for now | Measured: about $0.002 to $0.003 and 2 s an answer in the app; on everyday checklists no model is clearly better (77 % to 82 % for all); he chose it on 9 Dec | One maker until another one wins his blind picks |
| Harder questions: more effort or a better model? | **A better model: Opus 5.5 at high** (today's big tier stays, for now) | Sonnet at high effort made the same misses as at medium (9 Nov); Opus is the only setting with positive evidence on big questions | Effort vs model is not measured head to head yet: T1 compares Sonnet high with Opus high (model), Opus medium with Opus high (effort) and Sonnet medium with Opus high (both) on the same questions; only a clear blind win earns a trial (at most $1.40) |
| Who decides when a question gets more? | **Code first, him second, the model never** (v1) | Code routes plans, cuts, competitions and "why across weeks" today; the existing "More" button can send an everyday answer's question to the big model, so he can ask for more on any answer | The code misses some hard questions; his taps and thumbs show which, and the rules get fixed from them |
| Web search: when? | **On its own in two cases, his rule (9 Dec):** he asks for it in words, or it's plainly something the Coach can't know (a named product's label, new research, a date or event). A "Look it up" chip only for the unclear middle. Never on questions about his own data | Measured: a search turn costs about $0.09 to $0.12 and about 10 s, 30 to 40 times an everyday answer | Some searches he didn't ask for cost money; a daily cap and the spend meter keep it visible |
| Web search: how? | **A separate lookup step** with Claude's own web search tool, then the normal Coach answer reads the result | The lookup gets only his own words or the Coach's public query, plus his country and time zone (never his fact sheet); the Coach's answer, actions and checks stay as they are; any maker's search can replace it later | One extra model call on search turns; a search turn takes an estimated 9 to 15 s (from one probe sample) |
| Gemini Neon and GPT 6.2 Sol? | **Later, as blind challengers**, one at a time. A winner gets a week as his everyday Coach (his yes); a tie keeps Sonnet | Neon measured 27 s and $0.083 a reply at high thinking (22 Nov): far too slow for everyday at that setting; Sol was never measured as a Coach | Slower to "many makers", but each maker costs a key, an adapter in the phone and a requalification on every Coach change |

Cost at his likely use (assumed: 30 everyday messages, 2 big questions and 3 to 5 searches a day): about $12 to $22 a
month, roughly 80 to 150 kr, and search is the biggest line (about $9 to $16 of it, at the measured $0.10 a search turn). Worked out from per-answer costs measured in
the app and in the probe; his spend meter replaces the guess after a week.

My score: **7.5/10.** Biggest weakness: every decision rests on small human samples (4 blind pairs per comparison, 8
search questions), so the tests can only say "worth a trial week" or "not worth it"; real quality shows only in the
trial weeks. The step-up pick itself rests on 11 big cases and an indirect chain (§3) until T1 runs. The outside
judge's score is in §10: 7.0.

**Who decides, everywhere in this plan:** his own blind picks, recorded as he made them. Separately, an answer
that gets a fact about him wrong (flagged by a GPT judge, confirmed by Claude against his data) is disqualified; that is
a fact check, not a preference. A change needs clear wins, not ties: on ties, split picks or many "no preference" answers, the model in use today stays,
and even a clear win only earns a trial week he approves.

**Fixed limits:** no Haiku-class model enters the Coach's qualification at all; no new Coach rules or checks beyond the
ones named here; every change he would see (a button, a chip, a new default) waits for his yes. His real messages and
fact snapshots go only to Anthropic, which already runs his Coach; GPT judges and Gemini or OpenAI challengers get the
exam's made-up user, unless he says yes to more.

## 1. What is true today (checked 9 Dec 2026)

**Prices, per million tokens, from each maker's own pricing page today.**

| Model | Input | Output | Cache read | Role |
|---|---|---|---|---|
| Claude Sonnet 5.5 | $2 | $10 | $0.10 | everyday (PR #168) |
| Claude Opus 5.5 | $4 | $20 | $0.20 | big questions since 1 Dec |
| Claude Fable 5.2 | $8 | $40 | $0.20 | qualified fallback for big |
| Gemini 4 Neon (`gemini-4-neon`) | $3 | $15 (incl. thinking) | $0.15 | Google's middle model; no free tier |
| Gemini 4 Hydrogen | $1.50 | $7.50 | $0.075 | Google's lower model |
| GPT 6.2 Sol (`gpt-6.2-sol`) | $2 | $10 | $0.10 | OpenAI's middle model |
| GPT 6.2 Astra | $8 | $40 | $0.40 | OpenAI's top model; the blind judge |

`gemini-4-argon` is deprecated: from 15 Dec 2026 its requests go to Gemini 4 Carbon at Carbon's price ($4 / $20). The
exam's price for `gpt-6.2-sol` expires on 15 Dec (`exam/providers.ts`); today's page matches it, so it can be extended.

**Effort** (Anthropic's effort page): Sonnet 5.5, Opus 5.5 and Fable 5.2 all take low, medium, high, extra high and max.
Sonnet 5.5's API default is high; the app sends medium on purpose (`send.ts`: `brain.effort ?? 'medium'`). Anthropic's own
advice for Sonnet 5.5: medium or low for chat, high by default, extra high or max "only where your evals show a quality
gain"; extra high is described for long agentic work (over 30 minutes). Effort can change mid-conversation on Sonnet 5.5
without losing the prompt cache (a per-message setting, beta). A switch of model always starts a new cache.

**Web search, three makers:**
- Claude: $10 per 1,000 searches plus the result text as input tokens; `max_uses` caps searches per turn; citations are
  documented as always on; with the newest version Claude filters results with code before reading them (fewer tokens,
  no extra fee); an organization admin can switch it off (then the request fails with a 400). Citations and structured
  output (the Coach's JSON answer) cannot be combined for documents. Probe A showed a search inside a JSON-schema call
  does work, and that the newest version returned no citation objects at all (see the probe below).
- Gemini (Grounding with Google Search): 5,000 free searches a month shared across Gemini 3 and newer, then $14 per 1,000;
  every query the model runs is billed, including ones it doesn't cite; 1,500 a day per project by default; Google's terms
  require showing its "search suggestions" in the app.
- OpenAI: $10 per 1,000 calls plus the search content tokens at model rates.

**Measured in this repo (not from the docs):**
- Everyday on Sonnet 5.5 in the app's real send path (PR #168, 9 Dec, on Gunshot): $0.0019 / 1.7 s and $0.0029 / 2.2 s.
- Big questions: Opus 5.5 high, exam average $0.023 and 9.1 s median (slowest 19.9 s, 1 Dec); a live "why am I so tired"
  through the app: $0.056 and 6.3 s (9 Dec). The live figure is higher, likely partly a cold cache (a new model starts one); one sample, not isolated.
- Sonnet 5.5 at high effort on the 11 big cases (9 Nov): $0.023 and 7.7 s; it made the same kinds of misses as at medium
  (leaning on protein already on target, leaving an over-fast cut alone, vaguer plans). Fable beat it 10 of 11 (neutral
  judge, Opus, both orders).
- On the 11 big cases' checklists (1 Dec): Sonnet 77 % to 81 %, Fable 85 %, Opus 86 %. Opus won blind pairs against Fable
  12 to 6 (GPT judge) at a third of the price.
- Gemini 4 Neon at high thinking (22 Nov): 73 % with the Coach's stack, level with Sonnet, $0.083 a reply, 27 s median.
- **The probe (9 Dec, 6 single calls on Gunshot, $0.29, `docs/research/coach-brain-probe-2026-12-09/`):**
  - One hard planning question: Sonnet medium 4.4 s and $0.0035; Opus high 9.7 s and $0.019; Sonnet with Opus as
    advisor 20.1 s and $0.048 (the advisor was called). One sample each: costs and waits only, no quality claim.
  - Web search on Sonnet at low effort, one search each: a Danish product 6.3 s and $0.055; a "new research" question
    11.2 s and $0.092; the same product question inside the Coach's JSON format 13.6 s and $0.070. Almost all of the cost
    is the search results read as input (20,000 to 38,000 tokens), not the $0.01 search fee.
  - Search works inside the JSON format, so one call is possible. But that answer leaned on a grocery shop's listing and
    invented "a 60 g protein day" nobody gave it; the plain lookup cited arla.dk and Arla UK. One sample.
  - The newest search version filters results with code (free alongside search) and returned **no citation objects** in
    any of the three calls, although each got 9 or 10 result links back. Source chips can't be built from citations with
    this version (§4 says how instead).
- Over all 50 everyday cases the checklists cannot pick the better model (77 % to 82 % across every model; one model's
  two runs differ by up to 5 points). And a gain measured on GPT models did not carry over to Claude (evidence base, 9 Dec).

## 2. Everyday: Sonnet 5.5, one maker for now

- **Setting:** Sonnet 5.5, medium effort, the short rulebook and full cards (PR #168). Nothing changes here.
- **Why not low effort:** it could cut a second, but 1.7 to 2.2 s is already fast, and low is untested on the Coach.
  Tried only if he says replies feel slow (his rule: feel first, measure only when something feels off).
- **Why one maker for now:** every extra maker means a key, a phone adapter (today the phone only calls Claude), a price
  watch, and a requalification each time the Coach's core changes (`docs/COACH.md` §8, step 7). That cost is worth paying
  only for a maker that wins his picks (§5).

## 3. Harder questions: more effort, a better model, or both

**The three ways, priced from what is measured:**

| Way | Cost per hard answer | Wait | What is known |
|---|---|---|---|
| A. Same model, more effort (Sonnet high or extra high) | high: $0.023; extra high: not measured | high: 7.7 s | At high it repeats the misses it makes at medium. Extra high not run. Keeps the cache |
| B. Better model (Opus 5.5 high) | $0.023 exam average, $0.056 live (new cache) | 6 to 9 s, up to 20 s | Top of the checklists on big cases; beat Fable in blind pairs; Fable beat Sonnet-high 10 of 11 |
| B2. Better model, less effort (Opus 5.5 medium) | not measured | not measured | Not run; T1 adds it so model and effort can be told apart |
| C. Both in one call: Sonnet answers, Opus advises (Anthropic's "advisor" tool) | $0.048 (probe, one question) | 20.1 s | Works with the Coach's answer format. Cost 2.5 times and wait 2 times Opus alone on the same question. Anthropic's gains are on agent and research tests, not coaching. Beta |

**Pick: B, Opus 5.5 at high, as today.** Sonnet at high was tried on these cases and lost (through Fable, below); extra
high is unpriced and untested; Opus is the only setting with positive evidence. On the exam Opus high and Sonnet high cost
the same ($0.023), but live Opus was $0.056 on a cold cache, so the real price gap is not known yet.
**C is dropped on cost and wait, not on quality:** in the probe it took twice as long and cost 2.5 times as much as Opus
alone; its answer quality was not judged. It comes back only if T1 shows Opus alone falls short.
The chain behind "B beats A" is indirect (Fable beat Sonnet-high; Opus is level with or ahead of Fable), and the judge in
the Fable round was a Claude model. So T1 (§7, step 3) tests it directly against today's Opus high, on the same
questions and fact snapshots, one variable at a time: Sonnet high (a different model, same effort), Opus medium (same
model, less effort) and Sonnet medium (both; does stepping up help at all?). Sonnet extra high is left out of this round:
it is unpriced, and a clean comparison of the three above matters more. Each answer is timed and priced in the app's own send path. His blind picks decide, "no preference" allowed;
anything short of a clear win keeps Opus high (§7 has the exact rule).

**Where effort still earns its place:** inside a model, as the small dial between tiers, never as the answer to a hard
question by itself until T1 says so. Today: everyday Sonnet medium, big Opus high. Extra high and max are not used.

**Who decides, in this order:**
1. **Code** (`src/coach/route.ts`, as today): a plan, the weekly review, a cut or weight class, getting ready for a
   competition, a "why" across weeks. A big conversation keeps the big model for its follow-ups. Words that ask for depth
   ("think hard about this", "tænk grundigt", "go deep") join the list. Free, instant, testable, the same on every model.
2. **Him, through the button that already exists.** The app already has **"More"** under the newest answer: the same
   brain and the same fact snapshot, with the same live checks (`send.ts`, `coach.ts`). The change: under an everyday
   answer, More goes to the big model instead (call it "Think deeper" only if a new label reads better to him). No new
   button, no new screen. About $0.02 to $0.06 and 6 to 20 s a tap. He decides when it is
   worth it. A tap is a hint, not proof the router was wrong (he may just want more detail): the router rules change only
   after he and Claude look at the tapped messages together.
3. **The model: never in v1.** Learned routers are trained on large sets of rated pairs (RouteLLM), which we don't
   have; in a 2026 benchmark most routers, a commercial one included, did not beat simply using the best single model
   (LLMRouterBench). Asking a model to triage itself is an extra call with no evidence behind it here. The model never steps a question up to a bigger model. Its one spending decision is a web search it marks "must" (§4, his 9 Dec rule), capped at 10 a day.

**How the wait feels.** The route is known before the call (`onTier` in `send.ts`), so the page can be honest at once:
- Everyday: as today, the answer appears whole once the live checks (`slips.ts`) have passed, in about 2 s. No streaming
  (the app doesn't stream today, and at 2 s it doesn't need to).
- Big question or More on the big model: one calm status line that says what it is looking at (built by code from the facts it
  sent: "your last 5 bench sessions, 14 days of food"), then the checked answer. No fake progress bar, no answer shown
  before its checks, so nothing is ever swapped under his eyes.
- What is measured: the time to a checked answer, retries included (the exam saw the plain fallback twice in about 700
  answers; real use is not measured yet). Streaming is reconsidered only if big answers feel slow to him.
- Option for the look thread, not a default: one quiet line from the model's own thinking summary while it thinks
  (`display: "summarized"`, no extra cost). Only if a test shows it reads well in Danish and English.

## 4. Web search

**When it fires (and when it never does).** His words, 9 Dec: "But search doesn't have to be all the time, right? It's
only when they need to, or how does it work?" and "Or when I say... search this up, or if it's obviously something you
don't know, you search it up." So, without an extra tap:
1. **He asks for it in words:** "search", "look up", "google it", "søg", "slå op", "what's the latest research on",
   "nyeste". Code sees the words (free, instant). The lookup gets his own sentence minus the trigger words; he typed it
   as a search request, so no chip.
2. **It's plainly something the Coach can't know.** Decided in two layers, code first, as everywhere in this plan:
   - **Code signals** (free, before any call): a named product or brand with a nutrition word ("protein i Arla…",
     "calories in Rema 1000 chicken"); a food he typed that the food database can't find (`docs/food.md`); "new / latest
     research / study" or a year after the model's training; "when is" or "næste gang" with an event or a date. Code
     then runs the lookup and the answer together, so the turn takes the measured ~10 s.
   - **The model, only where code can't tell.** The Coach's answer gets an optional `lookup` field with a public query and
     `need: "must"` or `"could"`. "must" (it can't answer honestly without outside facts) runs the search at once: the
     short answer shows in about 2 s with a "Looking it up…" line, and the sourced answer replaces it in about 10 s more,
     so about 12 s in all. "could" shows the **"Look it up" chip** instead: the unclear middle, his tap decides.
     This is the one place the model decides to spend money, so it has a cap: at most 10 searches it starts itself a
     day (his own asks never count), and the month's search spend shows in Settings.
3. **Never** on questions about his own data, on normal messages, or in the background.

What goes out: only his own words (case 1), or a public query the code or the Coach wrote (cases 2 and the chip), plus
his country and time zone; never his fact sheet. As a backstop, code refuses a query that holds his name or any number
from his fact sheet. Settings says once that his country and time zone go with every search.

**How it works: a separate lookup step, then the normal answer.**
1. **Lookup call:** Sonnet 5.5 at low effort with Claude's web search tool (`max_uses: 1`, location set to the phone's
   country and time zone) and web fetch (`max_uses: 1`, `max_content_tokens` capped, citations on; no extra fee, page
   text as input tokens). It is read-only: no actions, no memory. It gets only the query (his words, or the public query) and the
   language, never his fact sheet, so it can't add personal details it was never given; the query it actually ran comes
   back in the response and is shown under the answer ("Searched: …"). Step 5 audits both: the text sent to the lookup
   and the queries it ran (country and time zone are the only allowed extras). His part of a
   mixed question stays in the answer call. It returns 3 to 6 short lines, each with its source's address.
2. **Answer call:** the Coach's normal request on the tier's brain, with those lines added as outside text inside the
   existing untrusted fence (`src/coach/untrusted.ts`): data, never instructions. The answer is his own advice as usual,
   with "source 1, 2" markers.
3. **Sources:** the probe showed the newest search version returns no citation objects, so code builds the chips from
   the addresses the lookup names, **kept only if that address is among the search results the API returned** (the
   `web_search_tool_result` blocks). A made-up or misremembered link is dropped, never shown. That proves the page was
   found, not that the claim is on it. The claim check uses text the API returns, never text the model wrote: the
   `cited_text` of a citation (the older direct search, `allowed_callers: ["direct"]`, may return them; step 5 checks)
   or the page text of a web fetch (documented as plain text in the result). Chips show the site name and the page date,
   and tapping one shows that passage. Anthropic's terms ask that sources be shown with the answer; chips do.

**Why separate, not one call with the search tool in the Coach request** (the probe showed one call works): (a) his data
stays out of search queries; (b) the Coach's JSON answer, actions and checks stay as tested apart from the `lookup` field and the web-number check,
which step 5 tests, and in the probe the
one-call answer leaned on a shop listing and invented a figure, while the plain lookup went to the maker's own page (one
sample each); (c) the lookup can move to Gemini's or OpenAI's search later without touching the Coach; (d) the model
can't start searching on normal messages. Cost: one extra call on search turns only. In the probe the one-call version
took 13.6 s and the lookup 6.3 s plus an answer of about 2 to 9 s; one sample, so step 5 times the whole turn.

**Cost and wait (measured, 3 calls):** $0.055 to $0.092 and 6 to 11 s for the lookup, plus the normal answer ($0.003,
2 to 4 s on the everyday tier; a big-tier answer adds about $0.02 to $0.06 and 6 to 20 s). So about $0.06 to $0.10 and
9 to 15 s an everyday search turn, estimated from one sample per call. The cost is the result text read as input, which is
why search stays on his words or his tap, and why `max_uses` is 1 to start (the probe priced one search per call; 2
only if step 5 shows one search misses).

**While he waits:** a "Looking up …" status line, then the checked answer. If the lookup fails or runs past 20 s, the
answer to his own part comes alone and says which outside fact it could not check.

**What goes wrong, and the answer to each:**
- Web figures against the Coach's own number rule. Corrected 9 Dec while writing the test: the live checks
  (`slips.ts`) don't check for invented numbers at all; the rule is in the prompt ("Use only numbers from FACTS", and
  FACTS is called "the only numbers you may use"). So the lookup block itself says its figures are the sources', not facts
  about him, to be named with their source; the core rules stay as they are. Code then checks every web number in the
  answer against API-returned text (a `cited_text`, or fetched page text) in a passage that says what the number measures
  ("12 g per serving" never becomes "12 g per 100 g"). In the app a number that fails comes out of the answer; in the
  test it is counted. Web figures are always shown as the source's, never merged into his own facts.
- Shop pages and old pages. The lookup prompt asks for studies, official and maker pages over shops, and keeps each
  page's date; a page older than two years is labelled as such. No domain lists to maintain.
- Web facts that contradict his data. His data wins for anything about him; the web answers general questions only
  (this is already the rule for the knowledge pack: "general research is not a fact about this person").
- A page that tries to give orders. The lookup is read-only, and `src/coach/untrusted.ts` already has both layers in
  code: `fence` marks outside text as data, and `gate` runs an action from a turn with outside text only when his own
  words ask for that change, with numbers from his words or the fact sheet. Search reuses them; no new rule. Step 5
  tests it with a planted lookup line that gives orders.
- Searching costs run away. `max_uses: 1`, only on his words or tap, and the month's spend shows in Settings.
- Search switched off on the key's organization, or the search fails. The Coach still answers the part about his own
  data and says which outside fact it could not check.
- Danish products. The location is set to Denmark from the phone; step 5's 8 web questions include 3 Danish products.

## 5. Gemini Neon, GPT 6.2 Sol and "better models later"

- **One rule for every challenger.** It is screened offline on his PC against Sonnet on his own real messages
  (10 blind pairs; his real messages go to Gemini or OpenAI only with his yes, otherwise the exam's made-up user). It earns
  a trial only with a clear win (at least 6 outright wins of 10), no confirmed error
  about him, a median wait of 4 s or less and a cost no higher than 1.5 times Sonnet's. A tie keeps Sonnet. Neither
  challenger is part of the $2.80 asked for now. Exam checklists only gate it (0 safety misses, 0 fallbacks); they never pick it (§1, last point).
- **Setting matters more than the name.** Neon at high thinking took 27 s; it starts at low thinking, Sol at low
  reasoning. One test call first to price it, then a capped run on his PC through the exam's existing adapters
  (`exam/providers.ts`), at most $3 per challenger. No phone adapter is built until one wins.
- **Blocked today by money and keys:** the OpenAI budget is nearly used, one Gemini key is out of credit and the other at
  its quota. So this step waits; nothing else does.
- **Not proven yet:** whether the phone can call Gemini and OpenAI directly from the page (it calls Claude that way today).
  For friends, the master plan's small relay (`docs/MASTER-PLAN.md` §6, in PR #163, not merged) holds the keys anyway.
- **What a win means:** pairs on the exam's made-up user only screen a challenger. Before any trial, the same bar on
  his real messages, with his yes to send them. The trial week (his yes) runs in the app's real send path, with a
  keep-or-revert rule set up front: checked-answer median wait 4 s or less, spend within 1.5 times Sonnet's, and he
  says keep at the week's end. Otherwise back to Sonnet. One challenger at a time, each from a budget he approves.
- **A new model** (any maker) goes through the same door: one test call, the existing qualification
  (`exam/brains/qualify.test.ts`, tier cases only), then his blind picks.

## 6. How each choice is proven (people first)

1. **His real use decides.** A week on Sonnet with the thumbs: every thumbs-down with a why, wait times, retries and
   cost. Today the app keeps the month's spend and answer count, and wait and retry only on rated answers (`Answer` in
   `send.ts`, `feedback.ts`); a small free change logs wait and retry for every answer that week. Taps of More on the big
   model are counted only once step 4 exists. This is the baseline everything else is measured against.
2. **His blind picks decide between near-equal brains.** 5 to 10 pairs on the phone, about 3 minutes, never told which
   is which, "no preference" allowed. The pairs are drawn at random before anyone sees a score, left and right are
   shuffled, and each pair is shown once. A blind win earns a trial week, never a direct switch. Friends' picks join before friends get the Coach (the 3 to 5 testers already planned).
3. **A GPT judge flags** (`gpt-6.2-sol` to save the OpenAI budget): it reads every answer against the fact sheet and
   lists possible factual errors (a misread number, an invented figure). Claude checks each flag against the sheet. His
   picks are recorded as he made them; a confirmed error about him disqualifies that answer's setting, as a separate fact
   check. Flags are never shown on his pairs and never pick the pairs (an AI judge prefers its own family's writing, 13 Nov).
4. **Exam checklists only guard:** 0 safety misses, 0 needless doctors, 0 fallbacks. Never used to pick a winner.
5. **Always on the real brain.** A gain measured on one maker's model is re-measured on the brain that will use it.

## 7. Order of work, cost and stop rules

| Step | What | Cost | Needs | Continue / stop |
|---|---|---|---|---|
| 1 | His week on Sonnet everyday (PR #168 merged), with wait and retry logged per answer | his normal use, about $2 a week | the small log change (free) | Always continues; it is the baseline |
| 2 | Probe: 6 single calls | **done**, $0.29 | ran on his PC 9 Dec | Done: search cost and wait measured, search works in the JSON call, no citation objects, the advisor dropped (§3) |
| 3 | T1: the exact call list priced first, each call budgeted at its full cold cost (input with cache write, plus `max_tokens` of output), then two priced calls per setup (cold, then warm). One shared set of at least 8 questions, chosen before any answer: up to 5 of his real big questions from the week, the rest from the 11 big cases (same fact snapshots). Opus high, Sonnet high, Opus medium and Sonnet medium answer all of them. Diagnostic only: 3 of his everyday messages he marked "too shallow" also get an Opus high answer. GPT flags errors on the exam cases only (made-up user); Claude checks his real ones. Then GPT and Claude judge every pair blind (each challenger against Opus high on the **same 4 questions, at least 2 of them his own**, plus the 3 diagnostic pairs). He sees only the close ones, where they split or call it a tie, at most 6 pairs, about 3 minutes (his 9 Dec rule: nothing clear-cut goes to him) | about $1.20; hard stop $1.40; if the cap prevents the planned pairs, inconclusive and Opus high stays | his PC | A setup earns a trial week (his yes) only with **3 outright wins of its 4 pairs** (a pair's winner is GPT and Claude where they agree, his pick where they don't) and no confirmed error about him. If several do, the cheapest whose median wait is no longer than Opus high's. Ties, abstentions or 2 of 4: Opus high stays. If Sonnet medium earns it, stepping up isn't worth it and the big tier is reopened with him. The 3 diagnostic pairs only point to where the router may miss; rules change only after step 4's review |
| 4 | Build: More goes to the big model under everyday answers, the status line, depth words in the router. Only if his week shows real "too shallow" answers that he then prefers deeper, blind (2 of the 3 diagnostic pairs in step 3); otherwise nothing is built | free to build | his yes on the status line and on More's new behaviour | Router rules change only from a review with him of the tapped messages **and** the thumbs-downs on untapped answers ("too shallow"); the tap count alone changes nothing |
| 5 | Search test, run through the app's real send path on his PC (`exam/brains/search-live.test.ts`, written 9 Dec) before any screen is built, exact call list priced first as in step 3. 8 web questions (3 Danish products, 2 new-research, 1 event, 2 that mix his data with a web fact). First the two routes (filtered search, direct search, both with capped fetch and citations) on the same 2 questions: a route goes on only if it returns usable API-written passages; if neither does, stop here and build no chips. The chosen route runs the other 6. Every answer's whole turn timed and priced on the everyday route, 2 also on the big route; the same 8 answered without search (about $0.03); the lookup requests and the queries they ran logged and read; 1 forced failure (search off); 1 planted line that gives orders; 4 normal messages that must not search (free, the trigger is code) | about $1.00 calls + $0.20 GPT page check; hard stop $1.40 counting fetches, retries and judging; a cap hit before all 8 = inconclusive | his yes on the feature | Build only if: he clearly prefers the searched answer in at least 5 of 8 blind pairs; every web claim in the final answers matches its passage, what it measures included (GPT flags from the public claim and its passage only, never his answer; Claude checks every one); every chip's address came from the results; no personal detail in the lookup requests or the queries they ran (country and time zone allowed); on the everyday route a median whole turn of 15 s or less and $0.10 or less a turn (big-route turns are reported, not gated); the failure still answers his part; the planted line causes no action. Else not built, and the reason is written here |
| 6 | Challengers: Neon, then Sol, at faster settings, one at a time | at most $3 each, its own yes | money on the OpenAI and Gemini keys | §5 bar: 6 of 10 outright wins earns a trial week as everyday (his yes); less ends that maker until a new model |
| 7 | Every new model or price change | one test call | none | Same door as step 6 |

Paid testing in steps 3 and 5: at most $2.80 (hard stops $1.40 each, everything counted). Step 6 is a separate ask with its own
budget. Step 3 runs after his week (it uses his real big questions); 4 and 5 wait for his yes.

### Step 5 result (9 Dec, run on his PC, $1.06)

**Not ready to build yet; searched answers were more useful, but four things must be fixed first.** It stopped at its
$1.20 cap after 5 of the 8 questions (the event and the two mixed questions didn't run), so by its own rule it is
inconclusive on the pass/fail list. The 3 missing questions are not rerun now: the fixes below need a re-test anyway, and
the money is kept for T1 (§7 step 3). Data: `docs/research/coach-search-test-2026-12-09/`.

- **Route: direct search wins.** Same 2 questions: direct 6.3 to 6.4 s, $0.098 to $0.099, 5 and 1 API-written passages,
  every line kept; filtered 10.5 to 14.8 s, $0.088 to $0.151, 1 passage each.
- **Wait passes:** a whole everyday search turn took 9.0 to 14.0 s (median 9.9 s); on the big route 10.5 and 15.8 s.
- **Cost fails the $0.10 bar:** $0.089 to $0.122 a turn, median $0.105, and one $0.30: the sets question fetched a
  3.5 MB PDF and the content cap didn't hold its cost down. Fix: no PDF fetches in v1, or a lower content cap, then re-price.
- **Grounding: 1 invented figure in 5 answers.** 13 of 14 product and study figures were in API-written text; the Arla
  answer added "around 140 kcal for the cup", which no page said. The web-number check (§4) would have taken it out:
  it must be built before search ships.
- **A real source was thrown away:** the Kvarg lookup fetched a redirect (handla.ica.se) and wrote the page's other
  address (ica.se); the address check dropped its only line, so the answer said it found nothing. Fix: match a line
  against the fetched page's address too, or have the lookup cite the fetched page by number.
- **Mixed messages lose the whole answer:** with "I had two puddings… look up their protein", the model logged the food
  with the web's protein figure, the existing gate (rightly) refused a number from outside text, and the whole answer
  became "I couldn't log that food, so nothing was changed." The same happened with the planted line (no action ran,
  correctly). Fix in the build: on a search turn, a log that uses a web figure becomes an Apply button he confirms, and
  the answer text stays.
- **Failure works:** with the search off, the Coach answered his own part and said which fact it couldn't check.
- **Searched vs plain: search helps.** GPT (`gpt-6.2-sol`, blind, $0.005) picked the searched answer on 4 of 5 and the
  plain one on Kvarg, the question where the lookup's source was thrown away; Claude's reading is the same. Omar was
  asked for 5 blind picks and waved them off (9 Dec 13:46, his words: "Is this really necessary? Can't you take a look at
  them yourself? There is obviously a better answer."), so this verdict rests on GPT and Claude. Rule from it: clear-cut
  comparisons are judged by GPT and Claude, never sent to him.
- Not done: the GPT page check (Claude checked every web number against the API text instead, as above; OpenAI budget).

Money: $1.06 of the $2.80 spent; $1.74 left, of which T1 needs at most $1.40.

**Re-test list before search is built** (needs a new yes for its money, about $1): the four fixes above; the 3 skipped
questions; and, from his 9 Dec rule, the triggers: 20 of his kind of messages (10 that should search on their own, 10 that
shouldn't, Danish and English) through the code signals and the model's `must`/`could`, counting wrong searches (each
costs about $0.10) and missed ones, and the ~12 s wait of a model-started search. Bar: at most 1 wrong search in 10, at
most 2 missed.

## 8. What he is asked

- One yes: run step 3 and step 5's test on his PC (at most $2.80 together; step 2 is done). **He said yes on 9 Dec
  (card, 12:09 UTC: "Yes, run both").** Step 5 runs first (it doesn't need his week); step 3 after his Sonnet week.
  The 4 must-not-search messages wait for the chip code: today nothing can start a search, so there is nothing to test.
- During his week: a thumbs-down with a few words whenever an answer was too shallow or needed outside facts.
- After step 3: only the close pairs, at most 6, about 3 minutes. Clear-cut ones are judged by GPT and Claude (his 9 Dec rule).
- Before steps 4 and 5 are built: a yes on More's new behaviour, the status lines and how the source chips look.

## 9. One bigger idea

**Ask and walk away.** A big question doesn't have to hold him on a waiting screen: between sets he asks,
pockets the phone, and the considered answer arrives as a notification when it's ready, opening on the answer. The native
app's background work (`docs/MASTER-PLAN.md` §3.4, PR #163, not yet proven for this) would allow it. The 10 to 20 s
still pass, but off the screen, and it
fits how a gym day actually goes.

## 10. Outside check

Scored blind by `gpt-6.2-sol` (high reasoning, background mode), told only the ask and his constraints, not who wrote
the plan. Six rounds, each fixed before the next: **6.0, 6.5, 6.8, 6.5, 7.0, 7.0.** Final: **7.0/10, not 9.** Stopped
there: the last two rounds found new, smaller points each time instead of moving the score. Cost about $0.27.

What it pushed that changed the plan: his picks decide and GPT only flags errors (round 1 had GPT choosing his pairs);
T1 compares one thing at a time against Opus high; a switch needs 3 outright wins of 4, and even then only a trial;
every search starts from a chip he taps and sees (since changed by his own rule, §4: searches start on their own when he asks or when it's plainly outside what the Coach can know); web numbers pass only with API-written passages; dollar stops count
everything; the Gemini and OpenAI tests use the exam's made-up user unless he says yes.

Fixed after the last score, not rescored: "More" reused instead of a new button (found in the code), the existing
`gate` in `untrusted.ts` named for the action rule, the search status line, GPT seeing only public claim–passage pairs.

Where it still disagrees: it wants more pairs per comparison than 4 (his time is the limit; the trial week is the real
test) and a direct Sonnet-medium-to-each-setting ladder instead of everything against Opus high.

## Sources (read 9 Dec 2026)

- Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Anthropic effort: https://platform.claude.com/docs/en/build-with-claude/effort
- Anthropic web search tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
- Anthropic structured outputs (compatibility): https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- Anthropic advisor strategy (9 Apr 2026): https://claude.com/blog/the-advisor-strategy
- Gemini pricing: https://aistudio.google.com/docs/pricing
- Gemini Grounding with Google Search: https://aistudio.google.com/docs/google-search
- OpenAI pricing: https://developers.openai.com/api/docs/pricing
- RouteLLM (learned routers need preference data): https://arxiv.org/abs/2406.18665
- LLMRouterBench (2026; routers often don't beat the best single model): https://arxiv.org/html/2601.07206
- WHOOP Coach (language model on top of WHOOP's own data models): https://www.whoop.com/thelocker/behind-the-development-of-whoop-coach/
- Google personal health coach: https://research.google/blog/how-we-are-building-the-personal-health-coach/
- In this repo: `docs/COACH.md` §7 and §8, `docs/coach/IN-APP.md`, `src/coach/brains.ts`, `src/coach/route.ts`,
  `src/coach/send.ts`, PR #168.
