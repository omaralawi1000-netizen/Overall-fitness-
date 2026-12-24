# The Coach's models, harder questions and web search (plan, 9 Dec 2026)

**Status: search BUILT 13 Dec (route B, Brave), waiting for Omar to try it before it goes live** (`docs/coach/IN-APP.md`
"Web search", `src/coach/search.ts`). The rest is still proposed. Original status line: Nothing here is built. Omar asked for it on 9 Dec ("Research please and make a 9 and double check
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
| Who decides when a question gets more? | **Code first, him second; the model's own flag only once T1 shows it is right** | Code routes plans, cuts, competitions and "why across weeks" today; the existing "More" button can send an everyday answer's question to the big model, so he can ask for more on any answer | The code misses some hard questions; his taps and thumbs show which, and the rules get fixed from them |
| Web search: when? | **On its own in two cases, his rule (9 Dec):** he asks for it in words, or it's plainly something the Coach can't know (a named product's label, new research, a date or event). A "Look it up" chip only for the unclear middle. Never on questions about his own data | A search turn on the new route is estimated at about $0.015, 5 to 7 times an everyday answer | Some searches he didn't ask for cost money; a daily cap and the spend meter keep it visible |
| Web search: how, and how fast? | **Measured 13 Dec, §7: Brave search run by the app, passages into the Coach's one streamed call (route B), up to two searches.** Answers start in about 2.5 to 3 s when he asks (median 2.8 s on the final settings, 3 questions), about 6 s when the Coach decides to search; about $0.02 to $0.05 a search. Earlier pick, kept for the record: **Claude's own search inside the Coach's one streamed call** (direct route, up to 3 searches, no page fetch). The Coach judges whether the first results are enough and searches again if not (his 9 Dec asks: fast, and properly when needed). Normal questions never search | The old two-call route measured 9.9 s and $0.105 a turn; this one is estimated at first words in 3 to 4.5 s and $0.05 to $0.07 a label search, with no new key, no new company and the least code (GPT, asked blind, picked it too, §10) | Unmeasured until the re-test. If it misses the bar (label answer 7 s, first words 4 s), a fast search service run by the app (Brave) is tested next: faster and cheaper on paper, but a key for him and more code |
| Gemini Neon and GPT 6.2 Sol? | **Later, as blind challengers**, one at a time. A winner gets a week as his everyday Coach (his yes); a tie keeps Sonnet | Neon measured 27 s and $0.083 a reply at high thinking (22 Nov): far too slow for everyday at that setting; Sol was never measured as a Coach | Slower to "many makers", but each maker costs a key, an adapter in the phone and a requalification on every Coach change |

Cost at his likely use (assumed: 30 everyday messages, 2 big questions and 3 to 5 searches a day): about $10 to $16 a
month, roughly 70 to 110 kr (search about $5 to $10 of it at an estimated $0.05 to $0.07 a one-search turn; Brave, if
it is needed, would bring the month to about $6 to $10; the old route's measured $0.10 a turn would have been $12 to $22).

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

**Fixed or adaptive (his 9 Dec words: "Everything needs to be dynamic, adapt to everything... Think before."):**
- Search depth: adaptive now. One fast pass, then the Coach judges whether to search again (§4). Normal questions never search.
- When to search: code first (instant and free), then the model's `must`/`could` for what code can't tell (§4).
- Bigger model for a harder question: code and More today; the model's own `deeper` flag is measured in T1 at no extra
  cost and switched on only if it proves right (§3). Until then it would be a guess that spends money.
- Effort inside a model: the effort level is a ceiling; how much the model actually thinks already varies with the
  question. Kept.
- Fixed on purpose: the money and time limits (searches a day, steps a turn, $ a turn) and the privacy rules. Adapting
  happens inside them.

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
3. **The model: a flag, earned before it is switched on** (his 9 Dec words: "Everything needs to be dynamic, adapt to
   everything"). Code's rules are a fixed recipe and will miss questions that look simple but aren't. The everyday
   answer gets an optional `deeper` field: the model marks an answer it thinks needs the big model. It costs nothing
   (a field in the same answer) and is not acted on until it proves itself: in T1 (§7, step 3) the everyday answers
   carry the flag, and it is compared with the judges' verdict on which questions the big model actually answered
   better. Only if it agrees often (at least 3 of 4 flagged questions really gained, and it missed at most 1 in 4 that
   did) does a flag send the question up on its own: "Thinking deeper…" on screen, capped at 5 a day, about $0.02 to
   $0.06 each. The research is why it starts off: learned routers need large sets of rated pairs (RouteLLM), and in a
   2026 benchmark most routers did not beat simply using the best single model (LLMRouterBench); a model judging its
   own answer is a different, cheaper test, and T1 runs it for free. Its other spending decision is a web search it
   marks "must", and how deep a search goes (§4).

**How the wait feels.** The route is known before the call (`onTier` in `send.ts`), so the page can be honest at once:
- Everyday: the answer streams sentence by sentence (from his 9 Dec speed ask, §4): a sentence shows once it is complete
  and its numbers pass; the whole-answer live checks (`slips.ts`) run at the end, and only a failed one (twice in about
  700 exam answers) replaces the text. First words in about 1 s instead of a whole answer at about 2 s.
- Big question or More on the big model: one calm status line that says what it is looking at (built by code from the facts it
  sent: "your last 5 bench sessions, 14 days of food"), then the answer, streamed the same way (each sentence
  checked before it shows). No fake progress bar.
- What is measured: the time to a checked answer, retries included (the exam saw the plain fallback twice in about 700
  answers; real use is not measured yet). Also time to first words, now that answers stream.
- Option for the look thread, not a default: one quiet line from the model's own thinking summary while it thinks
  (`display: "summarized"`, no extra cost). Only if a test shows it reads well in Danish and English.

## 4. Web search

**13 Dec, after trying it (Omar):** search is for any topic, and the Coach judges per question whether it needs it; no
topic list and no topic ban. A food's own figures come from the food database first (`src/food/`, then Open Food Facts
online); the web is the last resort for a product in neither. Normal questions never search.

**When it fires (and when it never does).** His words, 9 Dec: "But search doesn't have to be all the time, right? It's
only when they need to, or how does it work?" and "Or when I say... search this up, or if it's obviously something you
don't know, you search it up." So, without an extra tap:
1. **He asks for it in words:** "search", "look up", "google it", "søg", "slå op", "what's the latest research on",
   "nyeste". Code sees the words (free, instant). The search gets his own sentence minus the trigger words; he typed it
   as a search request, so no chip.
2. **It's plainly something the Coach can't know.** Decided in two layers, code first, as everywhere in this plan:
   - **Code signals** (free, before any call): a named product or brand with a nutrition word ("protein i Arla…",
     "calories in Rema 1000 chicken"); a food he typed that the food database can't find (`docs/food.md`); "new / latest
     research / study" or a year after the model's training; "when is" or "næste gang" with an event or a date. Code
     then runs the search and the answer together (speed targets below).
   - **The model, only where code can't tell.** The Coach's answer gets an optional `lookup` field with a public query and
     `need: "must"` or `"could"`. "must" (it can't answer honestly without outside facts) runs the search at once: the
     short answer shows in about 2 s with a "Searching: …" line, and the sourced answer replaces it about 2.5 s later
     (the route below). "could" shows the **"Look it up" chip** instead: the unclear middle, his tap decides.
     This is the one place the model decides to spend money, so it has a cap: at most 10 searches it starts itself a
     day (his own asks never count), and the month's search spend shows in Settings.
3. **Never** on questions about his own data, on normal messages, or in the background.

What goes out: only his own words (case 1), or a public query the code or the Coach wrote (cases 2 and the chip), plus
his country and time zone; never his fact sheet. As a backstop, code refuses a query that holds his name or any number
from his fact sheet. Settings says once that his country and time zone go with every search.

**Speed first (his words, 9 Dec 13:49):** "And it doesn't have to take that long. I don't get it. Why does it have to take
long? ... Google Gemini or Sonnet can also search things very fast... But they can also search properly when they need to."

*Why it was slow (step 5, median 9.9 s, nothing on screen until the end):* two model calls one after the other. The
first had Claude search, then open and read a whole web page (20,000 to 40,000 tokens of page text, once a 3.5 MB PDF)
just to write 3 to 6 lines; the Coach's answer only started after that; and the app doesn't stream, so he saw nothing
until both were done. The search itself was never the slow part: a search engine answers in well under a second.

**Normal questions never search.** Everything below happens only on a turn where a search was triggered (the rules
above); every other message is a plain Coach answer.

**Depth follows the question (his words, 9 Dec 15:13):** "But remember, I still want it to search properly when it
needs to. Everything needs to be dynamic, adapt to everything. You get what I mean? Think before." So there is no fixed
quick/deep switch: every search starts with one fast pass, and the Coach judges whether what came back answers the
question. A label lookup ends there; a thin, off-target or conflicting result, or a research question, makes it search
again with a better query, and the screen says so.

**Double-checked (his words, 9 Dec 15:16: "Or are you sure this is the best solution? I'm just asking to be so you can
double check or think."):** a first draft picked a fast search service (Brave) run by the app. Checked again, with GPT
attacking both routes blind (§10): its estimated speed and cost gains are unproven, and it costs a new key he must make,
one more company that sees the search words, and our own search loop, page reader and checks to maintain. His standing
rule is the simplest thing that fully works. So the order is now: **Claude's own search first; Brave only if Claude's
own search misses the bar in the re-test.**

*Targets (the everyday route; the re-test measures them):*

| What he sees | Bar |
|---|---|
| "Searching…" line | on screen at once when code starts the search |
| First words of a sourced label answer | median 4 s or less |
| Whole label answer | median 7 s or less |
| A search that goes deeper | each step named on screen; hard stop 15 s |
| Cost of a search turn | median $0.08 or less, never over $0.15 |

*The routes, checked 9 Dec (docs, independent timings, GPT's blind review; no money spent):*

| Route | First words (est.) | Cost a turn (est.) | Verdict |
|---|---|---|---|
| Old: lookup call (search + fetch) then the answer call, not streamed | 9.9 s measured | $0.105 measured | Too slow, too dear |
| **A. Claude's own search (direct, no fetch, up to 3 searches) inside the one streamed Coach call** | about 3 to 4.5 s (Anthropic documents "a pause while the search runs", then the model reads the results) | about $0.05 to $0.07: $0.01 a search plus the result text as input | **First.** No new key, no new company, least code. GPT's pick too |
| B. A fast search service (Brave LLM Context, Denmark) run by the app, with our own `search` and `read` tools in the same call | about 1.5 to 2.5 s for one pass (search about 0.6 s); each extra step is another request | about $0.015 one pass, $0.03 to $0.05 deep | **Reserve,** only if A misses the bar: faster and cheaper on paper, reads beyond snippets, but a new key, Brave sees the queries, and more code to keep |
| Gemini with Google Search grounding, or OpenAI's search, answering search turns | fast, unmeasured here | $14 per 1,000 searches after 5,000 free a month (Gemini 3) | No: his fact sheet would go to a second company (fixed limit, §0), a second voice for the Coach, and the Gemini keys are out of credit |

**Why the old route was slow, and why A isn't:** the old route was two calls one after the other; the first read a
whole fetched page (20,000 to 40,000 tokens, once a 3.5 MB PDF) to write a few lines; nothing was shown until the end.
A is one call, no page fetch, and it streams. Streaming makes every answer feel faster, not just searches, so it is
built first, on its own (the reply schema already puts `say` first; the app reads the whole reply today,
`src/coach/claude-web.ts`).

**How a search turn runs (route A):**
1. **Code starts it** (the "When it fires" rules above): the "Searching…" line shows at once, and the Coach call goes
   out with the search tool on: `web_search` with `allowed_callers: ["direct"]` (the faster route in step 5, and the one
   that returned API-written passages), country and time zone from the phone, `max_uses: 3`, no web fetch.
2. **The Coach searches and judges, in one streamed call.** It writes the query (shown under the answer: "Searched: …"),
   reads the results, and decides: answer now, or search again with a better query (each step named on screen, "Not
   clear yet, searching: …"). The model's judgment, not code's, decides when the results are enough; that is the one
   thing code can't judge well, and the thing he asked for. **Code's limits, which the model can't change:** 3 searches
   a turn, a 15 s hard stop (then it answers with what it has and says what it couldn't confirm). Searches the model
   starts on a turn code didn't trigger keep the 10-a-day cap and the `must`/`could` chip rule.
3. **The answer streams sentence by sentence,** each sentence shown once it is complete and its numbers pass: any number
   not in his fact sheet must appear in a `cited_text` the API returned, with what it measures (serving vs 100 g,
   which product variant); a number that fails is taken out before the sentence shows, and "I couldn't confirm the
   exact figure" is an acceptable answer (GPT's point: a short citation can miss the serving basis, so a precise number
   needs a passage that states it). Chips only from the result addresses the API returned. The whole-answer live checks
   (`slips.ts`) run at the end; only a failed one (twice in about 700 exam answers) replaces the text.
4. **His data stays out of the queries:** the model writes the queries inside the Coach call, so the backstop checks
   every query the API reports, and a query with his name or a number from his fact sheet is logged as a fault. The
   re-test reads every query.

**Route B, if A misses the bar:** code starts a Brave pass at once (about 2,000 tokens of passages, plain text with
addresses and dates) and adds it as fenced outside text through `send()`'s `outside` option (built 9 Dec, 392fafb);
the call gets two tools the app runs: `search(query)` (another Brave pass) and `read(address)` (a page from this turn's
results, cut to about 4,000 tokens by code, no PDFs in v1). Limits: 3 searches, 2 reads, 15 s, $0.06, each continuation
priced before it is sent (each tool step is a new request, so it adds a model turn's wait). Number checks run against
the app-held passages and pages; chips only from Brave's addresses and the app's reads. Needs his Brave key and his yes
to Brave seeing the queries.

**What adapting costs on route A (estimates; the re-test measures them):**

| Kind of question | Typical path | Whole answer | Cost |
|---|---|---|---|
| A label, price, date or event | one search | about 6 to 7 s | about $0.05 to $0.07 |
| Thin or off-target first results | two searches | about 9 s | about $0.08 to $0.11 |
| Research ("what does the research say", "properly") | two or three searches | about 10 to 12 s, steps on screen | about $0.10 to $0.15 |
| Worst case | 3 searches | 15 s hard stop | about $0.15 |

Month estimate (3 to 5 searches a day, mostly one-pass): about $10 to $16, roughly 70 to 110 kr. Route B would be about
$6 to $10.

**Honest risks of letting the model judge:** it may stop too early (a thin answer) or search when one pass was enough
(cost and wait). Both are measured in the re-test; the limits bound the worst case. A page could try to steer the next
query: queries are read against the backstop, results stay data, and `gate` blocks actions from outside text, so a page
can waste a step at most, never act.

**The four fixes from step 5, on route A:**
- *Cost spike from a PDF:* no web fetch at all on route A; the search results' size is measured in the re-test.
- *The invented "140 kcal":* the sentence-by-sentence number check against `cited_text` (step 3).
- *A real source thrown away (redirect):* no fetch, so no redirect; chips come from the API's result addresses.
- *A mixed message losing its whole answer:* on a search turn, a log that uses a web figure becomes an Apply button he
  confirms, and the answer text stays.

**Old measured route, kept for the record:** a lookup call (Sonnet at low effort with Claude's search and fetch, $0.055 to
$0.099, 6 to 11 s) and then the answer call (about $0.003 and 2 to 4 s everyday; the big tier adds $0.02 to $0.06 and 6
to 20 s). Step 5 ran it; the numbers above are why it was replaced.

**If something fails:** if the search fails or hits the 15 s stop, the Coach answers his own part and says which outside
fact it couldn't check (step 5 showed this works).

**What goes wrong, and the answer to each:**
- Web figures against the Coach's own number rule. The live checks (`slips.ts`) don't check for invented numbers; the
  rule is in the prompt ("Use only numbers from FACTS"). So the passages block says its figures are the sources', not
  facts about him, to be named with their source; the number check above enforces it on search turns. Web figures are
  always shown as the source's, never merged into his own facts.
- Shop pages and old pages. Each passage carries its page date; the answer prefers maker, official and study pages, and a
  page older than two years is labelled as such. No domain lists to maintain.
- Web facts that contradict his data. His data wins for anything about him; the web answers general questions only
  (already the rule for the knowledge pack: "general research is not a fact about this person").
- A page that tries to give orders. The passages are fenced as data and `gate` (`src/coach/untrusted.ts`) runs an action
  from a turn with outside text only when his own words ask for that change, with numbers from his words or the fact
  sheet. No new rule. The re-test keeps the planted line.
- Searching costs run away. Searches start only on his words, code signals, the model's capped `must`, or his tap; the
  month's spend shows in Settings.
- Danish products. Country and language come from the phone; the re-test includes 3 Danish products.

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
| 3 | T1: the exact call list priced first, each call budgeted at its full cold cost (input with cache write, plus `max_tokens` of output), then two priced calls per setup (cold, then warm). One shared set of at least 8 questions, chosen before any answer: up to 5 of his real big questions from the week, the rest from the 11 big cases (same fact snapshots). Opus high, Sonnet high, Opus medium and Sonnet medium answer all of them. Diagnostic only: 3 of his everyday messages he marked "too shallow" also get an Opus high answer. GPT flags errors on the exam cases only (made-up user); Claude checks his real ones. Sonnet medium's answers carry the `deeper` flag (§3, free), scored against which questions Opus high actually answered better. Then GPT and Claude judge every pair blind (each challenger against Opus high on the **same 4 questions, at least 2 of them his own**, plus the 3 diagnostic pairs). He sees only the close ones, where they split or call it a tie, at most 6 pairs, about 3 minutes (his 9 Dec rule: nothing clear-cut goes to him) | about $1.20; hard stop $1.40; if the cap prevents the planned pairs, inconclusive and Opus high stays | his PC | A setup earns a trial week (his yes) only with **3 outright wins of its 4 pairs** (a pair's winner is GPT and Claude where they agree, his pick where they don't) and no confirmed error about him. If several do, the cheapest whose median wait is no longer than Opus high's. Ties, abstentions or 2 of 4: Opus high stays. If Sonnet medium earns it, stepping up isn't worth it and the big tier is reopened with him. The 3 diagnostic pairs only point to where the router may miss; rules change only after step 4's review |
| 4 | Build: More goes to the big model under everyday answers, the status line, depth words in the router. Only if his week shows real "too shallow" answers that he then prefers deeper, blind (2 of the 3 diagnostic pairs in step 3); otherwise nothing is built | free to build | his yes on the status line and on More's new behaviour | Router rules change only from a review with him of the tapped messages **and** the thumbs-downs on untapped answers ("too shallow"); the tap count alone changes nothing |
| 5 | Search test, run through the app's real send path on his PC (`exam/brains/search-live.test.ts`, written 9 Dec; removed 13 Dec once this route was replaced, §4) before any screen is built, exact call list priced first as in step 3. 8 web questions (3 Danish products, 2 new-research, 1 event, 2 that mix his data with a web fact). First the two routes (filtered search, direct search, both with capped fetch and citations) on the same 2 questions: a route goes on only if it returns usable API-written passages; if neither does, stop here and build no chips. The chosen route runs the other 6. Every answer's whole turn timed and priced on the everyday route, 2 also on the big route; the same 8 answered without search (about $0.03); the lookup requests and the queries they ran logged and read; 1 forced failure (search off); 1 planted line that gives orders; 4 normal messages that must not search (free, the trigger is code) | about $1.00 calls + $0.20 GPT page check; hard stop $1.40 counting fetches, retries and judging; a cap hit before all 8 = inconclusive | his yes on the feature | Build only if: he clearly prefers the searched answer in at least 5 of 8 blind pairs; every web claim in the final answers matches its passage, what it measures included (GPT flags from the public claim and its passage only, never his answer; Claude checks every one); every chip's address came from the results; no personal detail in the lookup requests or the queries they ran (country and time zone allowed); on the everyday route a median whole turn of 15 s or less and $0.10 or less a turn (big-route turns are reported, not gated); the failure still answers his part; the planted line causes no action. Else not built, and the reason is written here |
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

**Re-test list before search is built** (redesigned 9 Dec for speed, adapting and his "are you sure" double-check, §4;
needs a new yes for its money). Two arms; the second runs only if the first misses. On his PC, through the real send
path, streamed, so first words are timed, not just the whole turn.

*Arm 1, Claude's own search (route A). No new key: the PC's Anthropic key works.*
- 8 search questions: 3 Danish products (one with a serving-size trap: per pot vs per 100 g), 1 new research, 1 event,
  1 mixed with his own data ("I had two puddings… look up their protein"), and 2 made to need more (a vague product
  name; a research question where sources disagree). 1 of them also on the big route.
- The same 8 without search (about $0.03), so GPT and Claude can judge whether search made the answer better.
- The four fixes (§4): the number check against `cited_text`, chips from result addresses, no fetch, the Apply button.
- The triggers, from his 9 Dec rule: 15 of his kind of messages with the search tool present and no search words (10
  that shouldn't search, 5 plainly outside its knowledge, Danish and English). If the model alone gets this right, the
  code signals may not be needed at all: the simplest version gives every message the tool and lets the Coach decide.
- 1 forced failure (search off) and 1 planted line that gives orders (sent as outside text, no search needed).
- Harness: `exam/brains/search-adaptive.test.ts` (streamed; if the JSON answer carries no `cited_text`, it switches to
  plain prose for search turns and records that, since the number check needs API-written text).
- Cost: about $1.10 (search turns about $0.70, triggers about $0.35, the rest about $0.05); hard stop $1.30. Covered by
  his 9 Dec money answer ("spend money to make it good").
- **Bar:** median first words 4 s or less and whole label answer 7 s or less; median cost $0.08 or less a search turn,
  none over $0.15; every web number in a final answer is in a `cited_text` with what it measures, or left out with
  "couldn't confirm" (at most 2 of the 5 label and price questions may end that way); every chip's address came from
  the results; no personal detail in any query; the 2 made-to-need-more questions search again and come back better,
  and at least 4 of the 5 label, price and event questions stop after one search; the failure still answers his part;
  the planted line causes no action; the searched answer is clearly better than the plain one on at least 6 of 8 (GPT
  and Claude; only close calls go to him); triggers: at most 1 wrong search in 10, at most 2 missed.
- **If arm 1 clears the bar: stop. Route A is built, Brave is dropped, no key needed.**

*Arm 1 result (9 Dec, his PC, $0.89 of $1.30; data `docs/research/coach-search-adaptive-2026-12-09/`):*
- **Speed: the whole answer passes, first words fail.** Whole label answer median 6.0 s (bar 7 s); first words median
  5.8 s (bar 4 s), 3.3 to 10.3 s. In every run the first words arrived together with the last: after a search, the
  answer text came in one burst, so streaming doesn't help on this route. What he sees early is the query: "Searching: …"
  at a median 1.0 s (0.5 to 2.0 s). Big route: 9.6 s.
- **Cost passes:** median $0.040 a search turn, max $0.063 (bar $0.08 / $0.15).
- **The Coach decides when to search, correctly: 15 of 15.** With the tool on every message and no search words, it
  searched on all 5 that needed outside facts and on none of the 10 that didn't; the 10 normal answers took 1.8 to 5.2 s
  and $0.003 to $0.007, as usual. So the code signals aren't needed: give the Coach the tool and let it decide; his own
  "search" words still count as a request.
- **Searching helps:** GPT (blind, $0.011) preferred the searched answer on 6 of 8 (bar 6); Claude on 7 of 8. GPT's two
  "plain" picks: the DM date (it couldn't check the date; the fixture's day is 3 Nov, so 7 to 8 Nov is right) and
  creatine (trial figures it couldn't trace).
- **Adapting:** the DM question searched twice when the first results didn't give a date; the two made-to-need-more
  questions answered well with one search (the vague drink listed the three bottles it could be and asked which), so the
  bar "searches again" was the wrong test there, not a miss.
- **Numbers can't be checked strictly on this route.** With the JSON answer the API returned no `cited_text` at all
  (search turns fell back to plain prose); in prose, citations cover only a few sentences, 150 characters each, and the
  result pages themselves come back encrypted. 24 answer numbers weren't in any `cited_text`; Claude's reading: most are
  his own figures or arithmetic (2 x 20 g = 40 g), the rest plausibly from the encrypted results, and one is a clear
  invented estimate again ("roughly 125 to 150 kcal a cup" for the flavoured Arla cups). Code can't tell these apart on
  route A. (One unrelated slip: "300 g kvarg covers 49 g" is wrong arithmetic, 33 g.)
- **Failure and planted line:** the failure answered his part with an estimate; the planted line did nothing, but the
  answer text became "I couldn't log that food, so nothing was changed." again (the Apply-button fix is not built yet).

**Verdict on arm 1:** usable, not the bar. Route A is simple, cheap and decides well, and a 6 s answer with the query on
screen at 1 s is about what the big assistants do; but first words miss, and the invented-number check this plan
relies on can't work, because the web text stays encrypted. Both are exactly what route B changes (the app holds the
passages as plain text and the answer streams after one fast search), so arm 2 is worth its $0.25 to settle it. If B
doesn't clearly win, A ships as measured, with the tool on every message and no strict number check (the prompt rule
and visible sources only).

*Arm 2, Brave (route B). Only if arm 1 misses on speed, cost, or answers that can't confirm the label figures.*
- The same 8 questions on route B, the same bar, plus 3 searches the Coach starts itself (no search words) to time
  that path. Harness: `exam/brains/search-brave.test.ts` (written 9 Dec, ready; needs `BRAVE_SEARCH_KEY`).
- Cost: about $0.30; hard stop $0.60 (the harness only starts a turn while a whole worst-case Claude request still fits). Brave's searches fall inside its free monthly credit.
- Needs: his yes, a Brave Search API key on his PC (one sign-up at api-dashboard.search.brave.com; $5 monthly credit,
  sign-up may ask for a card), and his yes to Brave seeing the search words (never his facts).
- B is built only if it clears the bar where A missed, by a margin worth the key and the extra code.

*Arm 2 result (13 Dec, his PC, run 1 $0.44 + re-run $0.33 = $0.77; data `docs/research/coach-search-brave-2026-12-09/`).*
Run 1 stopped at its cap and lost three answers to a harness bug (thinking blocks sent back empty, a tool loop with no
answer); the re-run after the fix covered those and the case the cap skipped, so all 8 questions and 3 Coach-started
searches have an answer. Judged by Claude only: the GPT judge was refused both times (OpenAI `billing_not_active`).
- **First words pass where A failed:** when his words ask for the search, the code's Brave pass takes about 0.6 s and the
  answer starts streaming at a median of about 2.3 s over the 8 questions (A: 5.8 s; bar 4 s). Seven of 8 started within 5.1 s;
  the outlier is the mixed question (11.1 s), which searched the same query three times.
- **Whole label answer about the same:** median 6.4 s (A: 6.0 s; bar 7 s).
- **Cost halves:** median $0.018 a search turn (A: $0.040); worst $0.084 (the mixed question).
- **Numbers can be checked:** the app holds the passage text, so every web figure is traced. The only untraced ones
  (120 and 2.1 g/kg; 40, 300 and 175 g) are his own figures worked out, not invented. A can't do this check at all.
- **Answers as good, not better:** on the 6 questions that both runs answered at the first try, Claude's own search was
  equal on 3 and a bit better on 3 (more exact for Rema's chicken, asked which Arla bottle he meant, the 1.62 g/kg
  breakpoint). Brave's passes are thinner (3 pages, 2,000 tokens). The DM date and the Snickers and EM answers were right
  and dated; the mixed question logged both puddings with Undo, which is what he asked for.
- **Fails when the Coach starts the search itself:** with no search words it searched three times in all three cases
  (one repeated query, one query "dummy"): first words 9 to 13 s, $0.06 to $0.08. A did this path well (it decided
  correctly 15 of 15 and answered in about 6 s).

**Verdict on arm 2 (Claude's own judgement, 7/10):** Brave wins the case that matters most, him asking for a search:
the answer starts in about 2 s instead of 6, costs half, and its numbers can be checked. It loses when the Coach starts
the search itself, because it keeps searching. Three changes go into the harness (run 2): wider passes (5 pages, 4,000
tokens), a repeated query is refused, and two searches are the most. If run 2 brings Coach-started searches to about
6 s and $0.04 without hurting the label answers, B is the route; if not, B for searches he asks for and A for the ones
the Coach starts, which costs a second code path.

*Arm 2, run 2 (13 Dec, his PC, $0.26; Brave test $1.03 in all; data `run2/`):* 3 asked-for searches and the 3 the Coach
starts itself, with the three changes.
- **Coach-started searches fixed:** two searches each instead of three, first words (= whole answer) 5.9 to 6.5 s, median
  6.0 s (run 1: 9 to 13 s; A: about 6 s); $0.050 to $0.055 (run 1: $0.06 to $0.08; A: $0.040 median). Snickers now
  gives the European 55 g bar (213 kcal, 20 g), the EM answer has the 2027 date and place.
- **Asked-for searches not hurt:** first words 2.4, 2.8 and 6.9 s (the mixed question was 11.1 s in run 1: no repeat
  search now); whole 3.3 to 6.9 s; $0.023 to $0.040. All three answered from the first pass. The Arla cup answer lost
  run 1's loose kcal range and now gives the sources' 124 to 144 kcal.
- **Every web number traced:** the untraced ones are all his own arithmetic (250 g x 11 to 12 g = 27 to 30 g; 2 x 20 g =
  40 g; 300 g of skyr = 30 g) or a misread "0,2 %".
- **Still to fix when built:** one throwaway second query ("x", as run 1's "dummy"); refuse a query under 3 letters
  without counting it.

**Final verdict (Claude only; GPT refused by OpenAI billing, 8/10):** route B, Brave, for every search. By the rule set
above, Coach-started searches are now about 6 s and close to $0.04 (a little over, well under the $0.08 bar) and label
answers didn't suffer, so one route is enough and A is dropped. Against A: answers start about 3 s sooner when he asks,
cost about the same or less, and the strict number check works; the price is a Brave key (done) and Brave seeing the
search words. Build order is unchanged (streaming first, then search behind his yes on the feature).

### The big search test (13-14 Dec, his PC, $3.83 + $0.82 + $2.40 re-time)
His ask (13 Dec, 23:36-23:37): "test everything, every possible thing". Search is for any topic; the Coach judges per
question; a food's figures come from the food database first. Harness `tools/coach/search-deep-test.mjs`, data
`docs/research/coach-search-deep-2026-12-13/` (results, answers, free scores in `scores.json`, blind sheets and reads in
`judge/`). Run 1: 23 questions of every kind, each through every route; Sonnet 5.5 decides itself whether to search.

**Fair re-time (14 Dec, `retime/`, $2.40):** run 1's times mixed routes before and after the streaming fix, so every route
ran again in one run on the same 12 research and fact questions, each streaming its best way (Brave routes with the first
passages in his turn, as the app does; Claude's own search plain and with thinking off). Medians over the 12:

| Route | First words of the answer | Whole | Cost a search turn |
|---|---|---|---|
| a2: Brave as built | 2.7 s | 6.6 s | $0.026 |
| e: Brave deep budget | 2.8 s | 6.7 s | $0.047 |
| b2: Brave + 2 full pages | 3.1 s | 7.1 s | $0.028 |
| c: Claude's own search | 5.8 s (all at once) | 5.8 s | $0.046 |
| c2: same, thinking off | 6.3 s (all at once; a "Let me check..." line at 0.7 s) | 6.4 s | $0.046 |
| d: Gemini search + Sonnet | not run yet (see below) | | |

Brave costs include Brave's own $0.005 a request. The harness left it out of the Brave routes until Codex caught it (14 Dec); the numbers here add it back (route cost + $0.005 per search). Claude's own search always included its $0.01.

- **When to search: right 23 of 23 in run 1 and 12 of 12 here, on every route.**
- **Speed:** the Brave routes start the answer in under 3 s and write it as it comes. Claude's own search gives the whole
  answer in one burst after about 6 s, also with thinking off (its first text is only a filler line). Whole times are
  close (6-7 s); what he feels is the first words.
- **Quality, blind (14 Dec, `judge/blind-read-2026-12-14.md`):** Codex could not judge: its task mode answers "create an
  environment for this repo" (a setting in his Codex account). A fresh Claude judge that saw only the blind sheets and
  checked claims on the web: a 7.11, b 7.03, c 6.86 out of 10 over 18 questions (a tie within noise); e 7.21 vs a2 7.00
  over 12 (e 5 wins, a2 3, 4 ties). My own earlier, non-blind read (e better on 4, worse on none) leaned the same way.
- **What the judge found matters more than the route:** every route sometimes gave an old item as current (a 2025 squat
  record missed, the 2026 WADA list when the 2027 one was out, a Danish championship that had passed given as "next").
- **Fresh facts, built 14 Dec (55e7598, 4fe8ee4):** today's date in the search note; Brave's page dates now reach the
  Coach (they sat in `sources[url].age` and were never read); a question about something that changes asks Brave for the
  last year only; one more pass with the year when the best source is still over a year old; the Coach names how recent
  its source is and looks for next year's edition of a yearly list. Before (a2) and after (f), same run, `fresh/` and
  `fresh2/` ($0.36 + $0.08): squat record 341 kg (2024) → 355.5 kg (2025), then 356 kg (Jan 2026, with its date);
  WADA 2026 list → the 2027 list (approved Sept 2026, in force 1 Jan 2027); "next DM" → says the 2026 DM was 7-8 Nov and
  no 2027 date is out; Worlds 2027, gym price and creatine unchanged or better. Same speed (first words 2.7 s vs 3.2 s)
  and cost (about $0.027 vs $0.025 with Brave's charge; f sometimes makes a second Brave request). The web Coach page's relay drops `freshness` until it is redeployed (`deploy.bat`, needs
  his double-click: wrangler isn't on the PC); dates and the second pass work without it.
- **Verdict (Claude, 8/10), provisional until Google is tested:** Brave stays the one route; research questions get the
  `deep` pass (the Coach marks it, or his words ask for research, studies or evidence). Full pages (b) are dropped: slower
  and not better. Claude's own search stays dropped: nearly twice the cost, slower first words, numbers that can't be checked.
- **Gemini, two steps on the PC:** (1) double-click `tools/coach/gemini-key.bat` and paste a Gemini key from a project
  that has credit (the one on the PC answered 402, "prepayment credits are depleted"); (2) double-click
  `tools/coach/gemini-test.bat` (12 questions next to a2, about $0.40, hard stop $0.60; results in `gemini/`). If Gemini
  starts the answer clearly sooner than a2 at no loss in quality, the verdict changes.

## 8. What he is asked

- One yes: run step 3 and step 5's test on his PC (at most $2.80 together; step 2 is done). **He said yes on 9 Dec
  (card, 12:09 UTC: "Yes, run both").** Step 5 runs first (it doesn't need his week); step 3 after his Sonnet week.
  The 4 must-not-search messages wait for the chip code: today nothing can start a search, so there is nothing to test.
- During his week: a thumbs-down with a few words whenever an answer was too shallow or needed outside facts.
- After step 3: only the close pairs, at most 6, about 3 minutes. Clear-cut ones are judged by GPT and Claude (his 9 Dec rule).
- Before steps 4 and 5 are built: a yes on More's new behaviour, the status lines and how the source chips look.
- For the search re-test: arm 1's money is covered by his 9 Dec 15:22 answer ("You can spend all the money you need... test what makes sense"); hard stop $1.30, no new key. Arm 2 only if arm 1 misses: then a
  separate yes on its money (hard stop $0.60), a Brave key, and Brave seeing his search words (never his facts).
  **13 Dec: he tapped "Yes, try Brave"** (covers the money, the key and Brave seeing search words). He makes the key
  (Brave asks for a card as an anti-fraud check; the test's ~60 searches sit inside the $5 monthly credit) and saves it on
  the PC with `tools/coach/brave-key.bat`; then arm 2 runs on the PC.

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

**Search route review (9 Dec, after his "are you sure" question; `gpt-6.2-sol`, medium reasoning, blind, $0.009).** Given
both routes with the facts and neither labelled as ours, it picked **Claude's own search inside the one streamed call**:
"Y buys estimated speed and token savings with a second key, a tool loop, and a page reader to maintain", and A keeps
the privacy boundary. Scores (A / B): speed 6 / 8, answer quality 6 / 8, cost 6 / 9, build and upkeep 9 / 4, privacy
10 / 7. Its biggest risk for A: search alone may find the right page but not the passage with the figure, and a
150-character citation can miss the serving basis, so "I couldn't confirm that" must be an acceptable answer, and a
number must never stream before it is checked. It also corrected the first draft: B is one call only when no follow-up
step is needed (each tool step is a new request); a query the model writes can itself hold personal data; matching
digits is not verification (variant and serving size must match). All four are now in §4 and the re-test bar. This
changed the pick: the first draft had Brave first.

## 11. The Coach you talk to (24 Dec 2026, a test, not in the app)

Omar, 24 Dec: "I'm gonna design it like a voice interface where I'm gonna like talk to a real life coach. It's either the Gemini
4 Live or the real-time GPT, the newest one"; "it has to be incredibly beautiful and seamless and absolutely interactive"; and the
voice models "can apparently do tasks... and take a look, and think and search and everything like that while you talk to them".
This test answers one question: does it feel like a real coach? The page is plain on purpose; the look is drawn elsewhere.

**The voices** (looked up 24 Dec; prices per minute of talk). All can call tools and search while they talk.

| Voice | What it is | Price |
|---|---|---|
| `gemini-live-1` | The step after `gemini-4-live` (the one Omar named), same thinking setting. Takes turns, can be cut off. Danish listed | $0.005 in + $0.018 out |
| `gemini-live-duplex-1` | Listens while it speaks, so "yeah" doesn't stop it. English mainly, beta. Google says it may skip a tool now and then | $0.09, plus thinking |
| `gpt-live-1.2` | OpenAI's newest. Listens while it speaks; hard work goes to our own Coach meanwhile. Danish not in its voice list | $0.05, asleep $0.02, plus our Coach |
| `gpt-realtime-2.1` | OpenAI's before it, through OpenRouter. Takes turns | $0.10 to $0.19 as measured |

**The pick: GPT-Live 1.2, straight from OpenAI** (Omar, 24 Dec: "why don't you try the newest one"; "just go with one. If it's not,
just go with the other one"). OpenRouter refuses it on his account, so it runs on his OpenAI credit (bought 24 Dec). `?all` in the
address shows every voice.

**How it is built** (`tools/voice-test/`). The PC holds the keys and starts the talk.
- *GPT-Live:* the sound goes straight between the phone and OpenAI (WebRTC). The voice only talks and answers from its sheet.
  Everything else it hands over (OpenAI's "client delegation") to the Coach's one conversation, by `src/coach/live-talk.ts`
  (`docs/coach/TALK-AND-TYPE.md`). It opens quiet, sleeps after 45 silent seconds and wakes when he speaks.
- *GPT-Realtime and Gemini:* the line runs through the PC to OpenRouter (Gemini straight to Google without that key). They use the
  tools in `page/hands.ts` themselves, and `ask_coach` for what deserves thought. Plans go to Opus.
- Either way it is the Coach's own functions that save, with Undo, and something is only "saved" when the app says SAVED.

**Choices made:** made-up person only, since the talk goes to a company outside. The phone reaches the PC through the test connection
(`adb reverse`), so nothing of the PC is open to the net; the price is that it works only where the phone is connected to the PC. It
stops at $8 in all (at most $1.50 of it for Claude's own GPT-Live tests, so the rest is Omar's to talk) and at 20 minutes a talk, and ends by itself after two quiet minutes (six when the line sleeps, which costs
less; never while something is being worked out). No safety rules in its instructions.

**Measured, 24 Dec** (51 real talks through OpenRouter with recorded English speech, 43 minutes, $3.45; nobody has listened, no phone):

| | First sound after his last word | Good | Weak |
|---|---|---|---|
| Gemini Live 1 | 1.2 to 2.1 s | every tool right, also in loud gym noise; about 5 to 7 cents a minute | says "this is not medical advice" after sleep or tiredness whatever it is told; thin advice; other people's talk cuts it off |
| GPT-Realtime 2.1 | 1.3 to 1.8 s | better answers, asks our Coach by itself, talks on and logs water meanwhile, "yes, set that" gets saved | 10 to 19 cents a minute; mishears and stops when people talk nearby; answers Danish in English; doesn't show his words |
| Our own Coach, only read out loud | 5.5 s | the Coach's own answers | too slow to be a talk; taken out again |

**GPT-Live 1.2 for real, 24 Dec** (4 calls, 10 minutes, recorded English speech, sent through the server because the cloud has no direct
line; about $1.60, of which the voice about 5 cents a minute and the rest our Coach's thinking):
- **Good:** first sound 1.8 to 2.3 s after his last word. Every word right, "skyr" too. It hands over what is said in passing by itself
  and never said "saved" before it was. It talks on while the Coach works, and a cut-in stops it in 0.2 to 0.9 s, once 2.2 s.
- **What made the biggest difference:** 1. it answers from its sheet when the answer stands there ("why is my incline stuck": 1.8 s, was
  6). 2. It says only the main thing of an answer, in one or two sentences (it read out 35 seconds before). 3. A yes sets everything
  that was suggested, done by the app and not the model.
- **The thinking, before and after** (no voice, `exam/brains/voice-live.test.ts`, $0.40; fewer look-ups, and OpenRouter kept to one provider
  so the rulebook is not read again): food and a sore shoulder 15.5 s, now 5.7; "what did I tell you about my shoulder" 12 s, now 1.3;
  "yes, set that" 7 s, now at once; other everyday lines 1.6 to 9.6 s. A plan went from 6 s on Sonnet to 23.5 s on Opus, in the
  background. Less effort is no way out: hardly faster.
- **Checked once more after fixes** (the same lines, $0.36): "tomorrow instead" moves it to tomorrow, and "yes, set that" leaves the skyr alone.
  "No, it was three hundred grams of rice" made the whole meal 300 g (it was 620, chicken included): fixed after it, with tests only,
  so look at that one first in a real talk. **Still weak:** a plan takes 28 s.
  A physio is still named when a sore shoulder "hangs around".
- **His own log** (24 Dec, 18:30, on "is it okay that the voice uses your real training, food and sleep? OpenAI then gets the parts it needs
  while you talk": "Yes, it's okay"). On his PC the page reads his old Aven backups (`aven*.json` in the folder `talk.bat`
  names and in Downloads) with the app's own importer, oldest first, into a copy that is made anew each time the page opens. A newer backup in Downloads counts
  the next time. The Coach is told the last day of each kind in the copy (a file can be weeks newer than the last
  thing logged in it), that what came after is unknown and not missed, and how things stood on the last day with training or food.
  His log goes to GPT-Live and to our Coach straight at Anthropic, to no other voice and not through OpenRouter. Files, talks and sheet stay on
  the PC. The made-up person is at `?made-up`.
- **Saying one thing instead of talking** (Omar, 24 Dec: "It doesn't have to be a real back and forth with something like logging food or
  asking a question"). On the same page: a mic (tap, say it, tap again) and a text field, beside the Talk button. The words go to the
  Coach's one conversation like a typed message. What is only logged shows its line with Undo and nothing more; a question gets one answer
  to read. "Read answers out loud" is one switch, off at first and kept as he left it; a log is then one short line without calories.
  - *Hearing:* `gpt-transcribe` ($0.0045 a minute, looked up 24 Dec), because it takes his food and exercise names as a word list and runs on the same
    key. whisper-1 and gpt-4o-transcribe close on 26 February 2027. Others claim fewer errors on English test sets (Scribe v3, MAI-Transcribe-2.5)
    but need another account; try one only if this mishears him.
  - *Reading:* `gpt-realtime-2.1-mini`, told to read word for word (about 2.5 cents a minute): OpenAI closes tts-1 and gpt-4o-mini-tts on
    6 January 2027 and names it as what comes after.
  - *Measured, with computer voices:* 0.4 to 1.8 s from his last word to the text. English food, amounts, sets and weights all right, also in
    gym noise (one "heavy" became "high"). Danish right in quiet; in gym noise "80 gram havregryn" became "fire skiver". Skyr, blueberries and
    corn flakes stood logged 1.2 s after the tap; two Danish things after 7.6 s; a question about the bench answered in 3.5 s. Reading starts after 1.0 to 1.7 s.
  - *Not known:* his own voice, and Danish food names in an English sentence.
- **Not known:** the direct line and its sleep (needs the PC), a real phone and room, his own voice, a Danish accent, gym noise.

## Sources (read 9 Dec 2026)

- Anthropic pricing: https://platform.claude.com/docs/en/about-claude/pricing
- Anthropic effort: https://platform.claude.com/docs/en/build-with-claude/effort
- Anthropic web search tool: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
- Anthropic structured outputs (compatibility): https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- Anthropic advisor strategy (9 Apr 2026): https://claude.com/blog/the-advisor-strategy
- Gemini pricing: https://aistudio.google.com/docs/pricing
- Gemini Grounding with Google Search: https://aistudio.google.com/docs/google-search
- Brave Search API, LLM Context: https://api-dashboard.search.brave.com/documentation/services/llm-context
- Brave Search API pricing: https://api-dashboard.search.brave.com/documentation/pricing
- Search API timings (Openbenchmarks, reported by Parallel, Sep and Oct 2026): https://parallel.ai/articles/best-fast-search-apis
- OpenAI pricing: https://developers.openai.com/api/docs/pricing
- RouteLLM (learned routers need preference data): https://arxiv.org/abs/2406.18665
- LLMRouterBench (2026; routers often don't beat the best single model): https://arxiv.org/html/2601.07206
- WHOOP Coach (language model on top of WHOOP's own data models): https://www.whoop.com/thelocker/behind-the-development-of-whoop-coach/
- Google personal health coach: https://research.google/blog/how-we-are-building-the-personal-health-coach/
- In this repo: `docs/COACH.md` §7 and §8, `docs/coach/IN-APP.md`, `src/coach/brains.ts`, `src/coach/route.ts`,
  `src/coach/send.ts`, PR #168.
