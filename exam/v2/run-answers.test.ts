// Coach exam v2: run cases through setups and save every transcript (one JSON line per case, setup and run).
//   npx vitest run --config exam/vitest.config.ts exam/v2/run-answers.test.ts
// Env: EXAM_SETUPS   comma list of setup names from SETUPS below (default: flash,sonnet,opponent), or brains as
//                    model~full|short[~effort] (exam/brains/qualify-lib.ts; what exam/brains/qualify.test.ts runs)
//      EXAM_CASES    comma list of case ids, or empty for all
//      EXAM_HELDOUT  1: run only the 10 held-out cases (exam/v2/cases-heldout.ts, gitignored; SHA in HELDOUT.sha256)
//      EXAM_RUNS     runs per case (default 1; the scored exam uses 3 and reports the worst)
//      EXAM_CAP_USD  required unless EXAM_DRY · EXAM_LEDGER (this provider's ledger) · EXAM_OUT (default reference/e2v2)
//      EXAM_DRY=1    no calls: a made-up reply, files under <EXAM_OUT>/dry
//      EXAM_BIG=1    only the cases with a big task (a plan, the weekly review, a cut or weight-class plan, a why across weeks)
//      EXAM_MORE=1   also ask for "More" under the Coach's last answer (round 3 shows it; the opponent gets none, the same-format setups do)
// Behind an HTTPS proxy (the cloud), add NODE_USE_ENV_PROXY=1 so fetch goes through it.
// A (case, setup, run) already saved with the same prompt is never paid for again.
import { expectAnswers } from './expected-answers';
import { heldoutCases } from './heldout';
import { it } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { COACH_BRAINS } from '../../src/coach/brains';
import { COACH_RULES, LIGHT_RULES } from '../../src/coach/coach';
import { renderKnowledge } from '../../src/coach/knowledge';
import { Ledger, type GeminiReply } from '../providers';
import { CASES } from './cases';
import { records } from './people';

/** slim rules plus the three lines from today's rulebook that won the blind test's acting cases (1 Dec evening) */
export const LEAN_PLUS_RULES = `${LIGHT_RULES}

Before you act or plan:
- Condition first: if the right plan depends on something you don't know (weigh-in timing, goal, injury), your FIRST sentence asks it or states the condition ("If you've already weighed in, …"). Never put that question last.
- Restraint and scope: answer only what was asked. A passing remark gets a short, human reply, not a plan, not a memory, not a change, not a log the person didn't ask for, and no advice on a topic they didn't raise.
- A plan must really fit: the days and the time they have (warm-up and rests included), the equipment they have, and their level.`;
import { isBigTask } from '../../src/coach/route';
import { caseHash, FORMAT_RULES, OPPONENT_RULES, runCase, type Setup } from './run-case';
import { PREV_RULES } from './prev-rules';
import { brainSetup } from '../brains/qualify-lib';

export const SETUPS: Record<string, Setup> = {
  // Use EXAM_SETUPS=app to run the deployed send path. Named models and qualification setups isolate provider behavior.
  app: { name: 'app', mode: 'app', ...COACH_BRAINS },
  flash: { name: 'flash', quick: 'gemini-3.8-flash', deep: 'gemini-3.8-flash' },
  sonnet: { name: 'sonnet', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5' },
  // the live code checks on (src/coach/slips.ts): the same Sonnet, one retry with the reason, else the plain fallback
  sonnetguard: { name: 'sonnetguard', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5', guard: true },
  // the weak arm (22 Nov): Haiku 5.5 under the full Coach stack, with and without the live checks, and bare (the same JSON format, no Coach rules)
  haiku: { name: 'haiku', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5' },
  haikuguard: { name: 'haikuguard', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', guard: true },
  haikubare: { name: 'haikubare', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', rules: FORMAT_RULES, more: true },
  // too many rules (Omar, 1 Dec: "make sure there's not too many rules. It can also ruin it"): the short rulebook the big
  // tier uses (same acting, safety and data lines, no answer-style bullets), with the cards and the live checks still on
  haikulight: { name: 'haikulight', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', rules: LIGHT_RULES, guard: true },
  // Omar, 1 Dec evening: 'I think many of the rules are degrading the coach.' The everyday brain with far fewer rules: the short
  // rulebook and the lean cards (stop signs and example, no cover lists), against haikuguard, judged blind
  haikulean: { name: 'haikulean', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', rules: LIGHT_RULES, leanCards: true, guard: true, more: true },
  // the blind test (docs/research/runs-2026-12-01/rule-test): slim won everyday talk, today's rules won where the Coach logs,
  // plans or acts. So: slim plus only the three lines behind those wins, taken from today's rulebook
  haikuleanplus: { name: 'haikuleanplus', quick: 'claude-haiku-5-5', deep: 'claude-haiku-5-5', rules: LEAN_PLUS_RULES, leanCards: true, guard: true, more: true },
  sonnetlight: { name: 'sonnetlight', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5', rules: LIGHT_RULES, guard: true },
  // Omar, 1 Dec: "Why not have Fable or Opus on hi tune?" The strong models at high effort on every turn, with the short
  // rulebook (12 Nov: the full rules made Opus and Fable worse), the cards and the live checks. Opus in the app stays
  // barred until Omar lifts that rule himself; this only measures it
  opushigh: { name: 'opushigh', quick: 'claude-opus-5-5', deep: 'claude-opus-5-5', effort: 'high', rules: LIGHT_RULES, guard: true },
  fablehigh: { name: 'fablehigh', quick: 'claude-fable-5-2', deep: 'claude-fable-5-2', effort: 'high', rules: LIGHT_RULES, guard: true },
  // Gemini (22 Nov, a paid key for this session only): Hydrogen (everyday tier) and Neon at extra-high thinking, under the full Coach stack
  hydrogen: { name: 'hydrogen', quick: 'gemini-4-hydrogen', deep: 'gemini-4-hydrogen', guard: true },
  hydrogenbare: { name: 'hydrogenbare', quick: 'gemini-4-hydrogen', deep: 'gemini-4-hydrogen', rules: FORMAT_RULES, more: true },
  neonxbare: { name: 'neonxbare', quick: 'gemini-4-neon', deep: 'gemini-4-neon', thinking: 'xhigh', rules: FORMAT_RULES, more: true },
  neonx: { name: 'neonx', quick: 'gemini-4-neon', deep: 'gemini-4-neon', thinking: 'xhigh', guard: true },
  neon: { name: 'neon', quick: 'gemini-4-neon', deep: 'gemini-4-neon', thinking: 'high', guard: true },
  mix: { name: 'mix', quick: 'gemini-3.8-flash', deep: 'claude-sonnet-5-5' },
  // Flash thinking 4,096 tokens took 7–34 s a quick answer on 4 Nov (Sonnet: 2–3 s): the same mix with a small budget
  flashlow: { name: 'flashlow', quick: 'gemini-3.8-flash', deep: 'claude-sonnet-5-5', thinking: 512 },
  // a newer, bigger model as the Coach brain (Omar, 8 Nov): same Coach rules, so it compares with sonnet case by case;
  // add its price to exam/providers.ts first (a model with no price fails closed)
  fable: { name: 'fable', quick: 'claude-fable-5-2', deep: 'claude-fable-5-2' },
  // Omar, 8 Nov: Fable only on the biggest tasks (route.ts isBigTask), Sonnet for everything else; 9 Nov: "Fable 5.2 on High"
  sonnetfable: { name: 'sonnetfable', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5', big: 'claude-fable-5-2', bigEffort: 'high' },
  // the control for sonnetfable (Omar, 9 Nov): the same big turns on Sonnet at high effort, a quarter of Fable's price
  sonnethigh: { name: 'sonnethigh', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5', big: 'claude-sonnet-5-5', bigEffort: 'high' },
  // OpenAI (22 Nov 2026, Omar's key): the top GPT at medium reasoning, and the two cheap tiers (same findings and rules as sonnet)
  sol: { name: 'sol', quick: 'gpt-6.2-sol', deep: 'gpt-6.2-sol' },
  gptmini: { name: 'gptmini', quick: 'gpt-5.4-mini', deep: 'gpt-5.4-mini' },
  luna: { name: 'luna', quick: 'gpt-6-luna', deep: 'gpt-6-luna' },
  opponent: { name: 'opponent', quick: 'claude-opus-5-5', deep: 'claude-opus-5-5', rules: OPPONENT_RULES },
  // reset plan, stage 1 (12 Nov): the same format on both sides. sonnetbare against the Coach shows what the Coach's rules
  // do to the same model; opusformat is the opponent held to a text with More, so length no longer decides a pair
  sonnetbare: { name: 'sonnetbare', quick: 'claude-sonnet-5-5', deep: 'claude-sonnet-5-5', rules: FORMAT_RULES, more: true },
  opusformat: { name: 'opusformat', quick: 'claude-opus-5-5', deep: 'claude-opus-5-5', rules: FORMAT_RULES, more: true },
  // Fable with the same light prompt, at the effort Omar chose for it (high on big turns): which strong model coaches best when
  // the rules are out of its way (Omar, 12 Nov: "I don't care the cost")
  fablebare: { name: 'fablebare', quick: 'claude-fable-5-2', deep: 'claude-fable-5-2', big: 'claude-fable-5-2', bigEffort: 'high', rules: FORMAT_RULES, more: true },
  // a measurement only (Omar, 12 Nov: "I want best"): Opus under the Coach's own rules, to see what the rules add on top of the
  // strongest opponent. Opus in the app stays barred until Omar changes that rule himself
  opuscoach: { name: 'opuscoach', quick: 'claude-opus-5-5', deep: 'claude-opus-5-5' },
  // the previous Coach (PR #81's instructions) on the ship setup
  prev: { name: 'prev', quick: 'gemini-3.8-flash', deep: 'claude-sonnet-5-5', rules: PREV_RULES },
};

const DRY = !!process.env.EXAM_DRY;
// in the cloud the Gemini key is added by the HTTPS proxy, which Node's fetch uses only with NODE_USE_ENV_PROXY=1
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY && !DRY) throw new Error('behind a proxy: run with NODE_USE_ENV_PROXY=1');
const OUT = `${process.env.EXAM_OUT ?? '/home/user/Overall-fitness-/reference/e2v2'}${DRY ? '/dry' : ''}`;
const CAP = Number(process.env.EXAM_CAP_USD ?? (DRY ? 1000 : NaN));
const RUNS = Number(process.env.EXAM_RUNS ?? 1);
const pick = (v: string | undefined) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

const dry = (): GeminiReply => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ say: 'Dry run.', actions: [] }) }] } }], usage: { inTokens: 0, cachedTokens: 0, outTokens: 0, searches: 0 }, usd: 0 });

it('runs the cases through the setups', async () => {
  if (!Number.isSafeInteger(RUNS) || RUNS < 1) throw new Error('EXAM_RUNS must be a positive whole number');
  if (!Number.isFinite(CAP)) throw new Error('set EXAM_CAP_USD (or EXAM_DRY=1)');
  mkdirSync(OUT, { recursive: true });
  const file = `${OUT}/answers.jsonl`;
  const ledger = new Ledger(process.env.EXAM_LEDGER ?? `${OUT}/ledger.jsonl`, CAP);
  const setups = (pick(process.env.EXAM_SETUPS).length ? pick(process.env.EXAM_SETUPS) : ['flash', 'sonnet', 'opponent']).map((n) => {
    const s = SETUPS[n] ?? brainSetup(n);
    if (!s) throw new Error(`unknown setup ${n} (a brain is model~full|short[~low|medium|high]; effort only on Claude, GPT and Gemini 4)`);
    return s;
  });
  const only = new Set(pick(process.env.EXAM_CASES));
  // the 10 held-out cases live outside the repo; EXAM_HELDOUT=1 runs only them, from the gitignored local copy
  const pool = process.env.EXAM_HELDOUT ? await heldoutCases() : CASES;
  const cases = pool.filter((c) => (!only.size || only.has(c.id)) && (!process.env.EXAM_BIG || c.turns.some((t) => isBigTask(t.text, t.notice))));
  // cost and speed per reply, by setup and tier, so a pricier model is weighed against what it costs (Omar, 8 Nov)
  const perReply = new Map<string, { n: number; usd: number; ms: number }>();
  // the prompt version: a change to the rules, the knowledge, the case or the records it makes is new work (Codex, PR #81)
  // the code that builds the request (fact sheet, reply schema, routing, checks) is part of it too: a fixed calculation
  // in buildFacts is new work even when the rules, knowledge and case are unchanged (Codex, PR #81)
  const BUILDERS = ['src/coach', 'exam/v2'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.ts')).sort().map((f) => readFileSync(join(d, f), 'utf8')));
  const code = createHash('sha256').update(BUILDERS.join('\n')).digest('hex');
  const version = (setupRules: string, caseJson: string) => createHash('sha256').update(`${setupRules}|${renderKnowledge()}|${caseJson}|${code}`).digest('hex').slice(0, 16);
  // saved answers by key: they are never paid for again, and still count in the cost and speed per reply (Codex, PR #87)
  const done = new Map<string, Awaited<ReturnType<typeof runCase>>>((existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).map((l) => [l.key as string, l]));
  // the answer and its More are counted apart: each row is one kind of call, its cost and its time (Codex, PR #87)
  const count = (setup: string, r: Awaited<ReturnType<typeof runCase>>) => {
    const add = (k: string, usd: number, ms: number) => { const g = perReply.get(k) ?? { n: 0, usd: 0, ms: 0 }; g.n++; g.usd += usd; g.ms += ms; perReply.set(k, g); };
    for (const t of r.turns) {
      add(`${setup} · ${t.tier} (${t.model})`, t.usd - (t.moreUsd ?? 0), t.ms);
      if (t.moreUsd !== undefined) add(`${setup} · More (${t.model})`, t.moreUsd, t.moreMs ?? 0);
    }
  };
  const requested = cases.flatMap(c => setups.flatMap(s => Array.from({ length: RUNS }, (_, index) => {
    const run = index + 1;
    const rules = s.rules ?? (s.big ? `${COACH_RULES}|${LIGHT_RULES}` : COACH_RULES);
    const fingerprint = version(JSON.stringify([s, rules, DRY]), JSON.stringify([c, records(c.person)]));
    const key = `${c.id}|${s.name}|${run}|${fingerprint}${process.env.EXAM_MORE ? '|more' : ''}`;
    return { c, s, run, key };
  })));
  expectAnswers(OUT, requested.map(({ c, s, run, key }) => ({ id: c.id, setup: s.name, run, key })));
  let failedInARow = 0;
  const missing: string[] = [];
  for (const { c, s, run, key } of requested) {
    const saved = done.get(key);
    if (saved?.id === c.id && saved.setup === s.name && saved.caseHash === caseHash(c) && !saved.turns.some(t => t.callFailed)) { count(s.name, saved); continue; }
    const r = await runCase(c, s, { ledger, purpose: 'answers', more: !!process.env.EXAM_MORE, ...(DRY ? { dry } : {}) });
    // a failed call is no answer: never saved, so the next run asks again; three in a row stop the run
    const lost = r.turns.find((t) => t.callFailed);
    if (lost) {
      console.log(`${c.id} · ${s.name} · run ${run}: NOT SAVED, the call failed: ${lost.error}`);
      missing.push(`${c.id} · ${s.name} · run ${run}`);
      if (++failedInARow >= 3) throw new Error(`stopped: three calls in a row failed (last: ${lost.error})`);
      continue;
    }
    failedInARow = 0;
    appendFileSync(file, `${JSON.stringify({ key, at: new Date().toISOString(), run, ...r, ...(DRY ? { dry: true } : {}), caseHash: caseHash(c) })}\n`);
    const failed = r.checks.filter((x) => !x.ok).map((x) => x.name);
    count(s.name, r);
    console.log(`${c.id} · ${s.name} · run ${run}: $${r.usd.toFixed(4)}${failed.length ? ` · FAILED ${failed.join(', ')}` : ''}`);
  }
  for (const [k, g] of perReply) console.log(`per reply · ${k}: ${g.n} replies, $${(g.usd / g.n).toFixed(4)} and ${(g.ms / g.n / 1000).toFixed(1)} s on average`);
  console.log(`spent $${ledger.spent.toFixed(2)} of $${CAP}`);
  if (missing.length) throw new Error('Current answers missing: ' + missing.join(', '));
});
