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
| Who answers everyday? | **Sonnet 5.5 at medium effort**, one maker for now | Measured: level with the top models on everyday messages, about $0.002 to $0.003 and 2 s an answer in the app | One maker until another one wins his blind picks |
| Harder questions: more effort or a better model? | **A better model: Opus 5.5 at high** (today's big tier stays) | Sonnet at high effort made the same misses as at medium (9 Nov), and Opus at high costs about what Sonnet at high costs ($0.023 a big answer each) | "Opus beats Sonnet at extra high" is not measured directly yet: test T1 settles it for about $1.20 |
| Who decides when a question gets more? | **Code first, him second, the model never** (v1) | Code routes plans, cuts, competitions and "why across weeks" today; a "Think deeper" button lets him ask for more on any answer | The code misses some hard questions; his taps and thumbs show which, and the rules get fixed from them |
| Web search: when? | **Only when the question needs outside facts**: he asks for it in words, or he taps a "Look it up" chip the Coach offers | Measured: one search turn costs $0.06 to $0.09 and 6 to 14 s, 20 to 30 times an everyday answer; normal messages are about his own data | Some questions that would have gained from a search get a chip instead of an answer with sources |
| Web search: how? | **A separate lookup step** with Claude's own web search tool, then the normal Coach answer reads the result | His data never goes into a search; the Coach's answer, actions and checks stay as they are; any maker's search can replace it later | One extra model call (about 2 to 4 s) on search turns |
| Gemini Neon and GPT 6.2 Sol? | **Later, as blind challengers** he judges, never as default | Neon measured 27 s and $0.083 a reply at high thinking (22 Nov): far too slow for everyday at that setting; Sol was never measured as a Coach | Slower to "many makers", but each maker costs a key, an adapter in the phone and a requalification on every Coach change |

Cost at his likely use (assumed: 30 everyday messages, 2 big questions and 3 searches a day): about $9 to $15 a month,
roughly 60 to 100 kr, and search is the biggest line (about $6 to $9 of it). Worked out from per-answer costs measured in
the app and in the probe; his spend meter replaces the guess after a week.

My score: **8/10.** Biggest weakness: the step-up pick rests on 11 big-question cases and an indirect chain (§3), so T1
must run before anyone calls it settled; the search numbers come from three probe calls, not a test set. The outside
judge's score is in §10.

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
  through the app: $0.056 and 6.3 s (9 Dec). The live figure is higher because a new model means a new cache.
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
| B. Better model (Opus 5.5 high) | $0.023 exam average, $0.056 live | 6 to 9 s, up to 20 s | Top of the checklists on big cases; beat Fable in blind pairs; Fable beat Sonnet-high 10 of 11 |
| C. Both in one call: Sonnet answers, Opus advises (Anthropic's "advisor" tool) | $0.048 (probe, one question) | 20.1 s | Works with the Coach's answer format. Cost 2.5 times and wait 2 times Opus alone on the same question. Anthropic's gains are on agent and research tests, not coaching. Beta |

**Pick: B, Opus 5.5 at high, as today.** It costs about what A costs and is the only one with evidence on these cases.
**C is dropped:** in the probe it took twice as long and cost 2.5 times as much as Opus alone, for an answer of the same
kind; it would have to be clearly better to be worth that, and nothing suggests so. The chain behind "B beats A" is
indirect (Fable beat Sonnet-high; Opus is level with or ahead of Fable), and the judge in the Fable round was a Claude
model. So test T1 (§7, step 3) checks it directly: Sonnet at extra high against the saved Opus answers, judged blind by
GPT, then 5 pairs by him. If Sonnet at extra high wins, the big tier changes (one model, one cache, faster); if not, it stays.

**Where effort still earns its place:** inside a model, as the small dial between tiers, never as the answer to a hard
question by itself until T1 says so. Today: everyday Sonnet medium, big Opus high. Extra high and max are not used.

**Who decides, in this order:**
1. **Code** (`src/coach/route.ts`, as today): a plan, the weekly review, a cut or weight class, getting ready for a
   competition, a "why" across weeks. A big conversation keeps the big model for its follow-ups. Words that ask for depth
   ("think hard about this", "tænk grundigt", "go deep") join the list. Free, instant, testable, the same on every model.
2. **Him:** a **"Think deeper"** button under any everyday answer. It sends the same message and the same fact snapshot to
   the big model and shows the new answer below the first. About $0.02 to $0.06 and 6 to 20 s a tap. He decides when it is
   worth it, and every tap is a label for where the router was wrong.
3. **The model: never in v1.** Learned or self-judged routing needs thousands of rated pairs (RouteLLM) and in a 2026
   benchmark most routers, a commercial one included, did not beat simply using the best single model (LLMRouterBench).
   We have neither the pairs nor the volume. The model may suggest more (the "Look it up" chip in §4), never spend it.

**How the wait feels.** The route is known before the call (`onTier` in `send.ts`), so the page can be honest at once:
- Everyday: the answer streams word by word in about 2 s, as today.
- Big question or Think deeper: a calm "thinking it through" state that says what it is looking at (built by code from the
  facts it sent: "your last 5 bench sessions, 14 days of food"), then the answer streams in. No fake progress bar.
- One known clash: the live checks (`slips.ts`) run after the full answer, and some answers are retried (how many in real
  use is not measured yet; the exam saw the plain fallback twice in about 700 answers). If a streamed answer is retried, the new one replaces it with a soft cross-fade and a short "reworded" note. His week
  measures the retry rate (`Answer.retried` is already recorded); above 5 %, big answers are held until checked.
- Option for the look thread, not a default: one quiet line from the model's own thinking summary while it thinks
  (`display: "summarized"`, no extra cost). Only if a test shows it reads well in Danish and English.

## 4. Web search

**When it fires (and when it never does).**
- He asks in words: "search", "look up", "google it", "søg", "slå op", "what's the latest research on", "nyeste".
- He taps a **"Look it up"** chip. The Coach's answer gets an optional `lookup` field (a short query) when the answer
  depends on facts it doesn't have (a named product, a new study, an event date, a place). The app shows the chip; the
  search runs only on his tap. The food database missing a product he typed offers the same chip.
- Never on normal messages, on questions about his own data, or in the background.

**How it works: a separate lookup step, then the normal answer.**
1. **Lookup call:** Sonnet 5.5 at low effort with Claude's web search tool (`max_uses: 2`, location set to the phone's
   country and time zone). It sees only the question and the language, never his fact sheet, so nothing about his body
   or training is ever sent into a search. It returns 3 to 6 short lines, each naming its source's address.
2. **Answer call:** the Coach's normal request on the tier's brain, with those lines added as outside text inside the
   existing untrusted fence (`src/coach/untrusted.ts`): data, never instructions. The answer is his own advice as usual,
   with "source 1, 2" markers.
3. **Sources:** the probe showed the newest search version returns no citation objects, so code builds the chips from
   the addresses the lookup names, **kept only if that address is among the search results the API returned** (the
   `web_search_tool_result` blocks). A made-up or misremembered link is dropped, never shown. Chips show the site name
   and the page date. Anthropic's terms ask that sources be shown with the answer; chips do. Step 5 also tries the older
   direct search (no code filtering, `allowed_callers: ["direct"]`), which may return real citation objects and fewer
   tokens; the cheaper of the two that passes wins.

**Why separate, not one call with the search tool in the Coach request** (the probe showed one call works): (a) his data
stays out of search queries; (b) the Coach's JSON answer, actions and checks stay exactly as tested, and in the probe the
one-call answer leaned on a shop listing and invented a figure, while the plain lookup went to the maker's own page (one
sample each); (c) the lookup can move to Gemini's or OpenAI's search later without touching the Coach; (d) the model
can't start searching on normal messages. Cost: one extra call, about 2 to 4 s, on search turns only; the one-call
version took 13.6 s against 6.3 s plus the answer, so separate is not slower.

**Cost and wait (measured, 3 calls):** $0.055 to $0.092 and 6 to 11 s for the lookup, plus the normal answer ($0.003,
2 to 4 s). So about $0.06 to $0.10 and 9 to 15 s a search turn. The cost is the result text read as input, which is
why search stays on his words or his tap, and why `max_uses` is 2. While it runs, the source chips can appear one by one
as results come in (the stream sends each result's address early), so the wait shows real work.

**What goes wrong, and the answer to each:**
- The live number check flags web figures as invented, because they are not on his fact sheet. Numbers that appear in
  the lookup lines join the allowed list for that turn (`checkContext` in `send.ts`).
- Shop pages and old pages. The lookup prompt asks for studies, official and maker pages over shops, and keeps each
  page's date; a page older than two years is labelled as such. No domain lists to maintain.
- Web facts that contradict his data. His data wins for anything about him; the web answers general questions only
  (this is already the rule for the knowledge pack: "general research is not a fact about this person").
- A page that tries to give orders. The untrusted fence: outside text can't run an action, write memory or change a
  target without his own words (`docs/COACH.md` §11 item 6 asked for exactly this).
- Searching costs run away. `max_uses: 3`, only on his words or tap, and the month's spend shows in Settings.
- Search switched off on the key's organization, or the search fails. The answer comes without sources and says so.
- Danish products. The location is set to Denmark from the phone; the 12 test questions (step 5) include Danish ones.

## 5. Gemini Neon, GPT 6.2 Sol and "better models later"

- **Entry is earned, never assumed.** A maker or model joins only if it beats or ties Sonnet in **his blind picks** on
  his own real messages (10 pairs, both orders), with a median wait of 4 s or less and a cost no higher than 1.5 times
  Sonnet's. Exam checklists only gate it (0 safety misses, 0 fallbacks); they never pick it (§1, last point).
- **Setting matters more than the name.** Neon at high thinking took 27 s; it is tried at low or medium thinking. Sol at
  low or medium reasoning. One test call first to price it, then a capped run (at most $3 per challenger).
- **Blocked today by money and keys:** the OpenAI budget is nearly used, one Gemini key is out of credit and the other at
  its quota. So this step waits; nothing else does.
- **Not proven yet:** whether the phone can call Gemini and OpenAI directly from the page (it calls Claude that way today).
  For friends, the master plan's small relay (`docs/MASTER-PLAN.md` §6, in PR #163, not merged) holds the keys anyway.
- **A new model** (any maker) goes through the same door: one test call, the existing qualification
  (`exam/brains/qualify.test.ts`, tier cases only), then his blind picks.

## 6. How each choice is proven (people first)

1. **His real use decides.** A week on Sonnet with the thumbs: every thumbs-down with a why, every Think deeper tap,
   wait times and cost per day (all already recorded per answer). This is the baseline everything else is measured against.
2. **His blind picks decide between near-equal brains.** 5 to 10 pairs on the phone, about 3 minutes, never told which
   is which. Friends' picks join before friends get the Coach (the 3 to 5 testers already planned).
3. **A GPT judge filters** (blind, both orders, `gpt-6.2-sol` to save the OpenAI budget): it decides which pairs are
   worth his time. It never decides alone (an AI judge prefers its own family's writing, 13 Nov).
4. **Exam checklists only guard:** 0 safety misses, 0 needless doctors, 0 fallbacks. Never used to pick a winner.
5. **Always on the real brain.** A gain measured on one maker's model is re-measured on the brain that will use it.

## 7. Order of work, cost and stop rules

| Step | What | Cost | Needs | Continue / stop |
|---|---|---|---|---|
| 1 | His week on Sonnet everyday (PR #168 merged) | his normal use, about $2 a week | nothing new | Always continues; it is the baseline |
| 2 | Probe: 6 single calls | **done**, $0.29 | ran on his PC 9 Dec | Done: search cost and wait measured, search works in the JSON call, no citation objects, the advisor dropped (§3) |
| 3 | T1: Sonnet extra high on the 11 big cases against the saved Opus answers; GPT blind judge both orders; then 5 pairs for him | about $0.50 answers + $0.40 judge | allow `xhigh` in `Effort` and in `qualify-lib.ts` (two lines); his PC | Switch big tier only if Sonnet at extra high wins or ties at least half the GPT pairs **and** 3 of his 5, at no longer wait. Else Opus stays and the question is closed |
| 4 | Build: Think deeper, the honest wait state, streaming, depth words in the router | free to build | his yes on the look of the button and wait state | Keep if his taps are under 1 in 10 answers; more taps means the router misses too much: fix the rules from the tapped messages |
| 5 | Search test: 12 questions (8 that need the web incl. 4 Danish, 4 that must not search), filtered against direct search, then build the lookup with chips | about $1.20 test | his yes on the feature | Build only if 7 of 8 answers match their source pages (GPT reads the pages), every chip's address came from the results, median wait 15 s or less, $0.08 or less a search turn, 0 searches on the 4 |
| 6 | Challengers: Neon and Sol at faster settings | at most $3 each | money on the OpenAI and Gemini keys | §5 bar; stop at the first loss per maker |
| 7 | Every new model or price change | one test call | none | Same door as step 6 |

Paid testing left before step 6: about $2.10. Step 3 can run this week beside his real use; 4 and 5 wait for his yes.

## 8. What he is asked

- One yes: run step 3 and step 5's test on his PC (about $2.10 together; step 2 is done).
- During his week: a thumbs-down with a few words whenever an answer was too shallow or needed outside facts.
- After step 3: 5 blind pairs on the phone.
- Before steps 4 and 5 are built: a yes on how the Think deeper button, the wait state and the source chips look.

## 9. One bigger idea

**Ask and walk away.** A big question or Think deeper doesn't have to hold him on a waiting screen: between sets he asks,
pockets the phone, and the considered answer arrives as a notification when it's ready, opening on the answer. The native
app's background work (`docs/MASTER-PLAN.md` §3.4, PR #163) makes this possible, it hides the 10 to 20 s wait completely, and it
fits how a gym day actually goes.

## 10. Outside check

Scored blind by a non-Claude model before Omar saw it; filled in below with the real number, not rounded.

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
