/**
 * The Coach's brains: the models it can run on, in one place. Omar, 1 Dec 2026: "maybe I will switch models for the coach
 * brain, because models will get better and better over time. So I need something universal that we can have something on,
 * a template or something."
 *
 * What makes it a coach is code and data, the same for every model: the facts and findings the app computes (facts.ts,
 * findings.ts), the playbook cards, the knowledge pack, memory, the actions and their checks (actions.ts, untrusted.ts) and
 * the live answer checks with their one retry (slips.ts). A brain only says which model talks, how hard it thinks, and
 * which rulebook it gets.
 *
 * Switching the brain (docs/COACH.md §8 "Switching the brain"):
 *   1. add the model's price to exam/providers.ts (a model without a price fails closed);
 *   2. run the qualification: EXAM_BRAIN=<model> npx vitest run --config exam/vitest.config.ts exam/brains/qualify.test.ts
 *      (both rulebooks, the current brain beside it, all 50 cases, twice; it writes verdict.md);
 *   3. add the brain it recommends to BRAINS, with what it measured;
 *   4. tune only what its verdict lists as this model's own misses, with notes (below), one at a time;
 *   5. point COACH_BRAINS at it.
 * Never pick the rulebook from a model's name or price: on 1 Dec Haiku lost 8 points on the gate without the full rulebook,
 * while on 12 Nov the full rulebook made Opus and Fable worse. The exam decides, per model.
 *
 * Tuning per model is the 12 Nov plan's "one core, thin provider notes" (docs/COACH.md §8): a miss every model makes is
 * fixed in the core (a finding, a card, a check), so every brain gains; only a miss this model makes and the current brain
 * does not earns a note, at most MAX_NOTES lines, each kept only if a rerun shows it fixed that miss and cost nothing else.
 */
import { COACH_RULES, LIGHT_RULES } from './coach';
import type { Tier } from './route';

export type Provider = 'anthropic' | 'openai' | 'google';
/** full: the 40-bullet rulebook (COACH_RULES); short: the 16-bullet one (LIGHT_RULES), the same acting, showing, safety,
 * untrusted-input and voice lines without the answer-style bullets */
export type Rulebook = 'full' | 'short';
/** the cause of an answer that failed because nothing got through */
export const OFFLINE = 'offline';
export type Effort = 'low' | 'medium' | 'high';

/** One line this model gets after its rulebook, for a failure measured on it alone. */
export interface Note {
  /** the line itself, written like the rulebook's own lines (the model is never told it is a note for it) */
  line: string;
  /** the measured failure it fixes: the date, the catch item ids, and the verdicts before and after the note */
  why: string;
}
/** The cap from the 12 Nov plan. A model that needs more than this is the wrong model, or the core is missing something. */
export const MAX_NOTES = 10;

export interface Brain {
  /** the provider's model id */
  model: string;
  rules: Rulebook;
  /** the playbook cards: lean keeps only each card's stop signs and example (coachRequest leanCards); unset is full */
  cards?: 'full' | 'lean';
  /** how hard it thinks; unset is medium */
  effort?: Effort;
  /** what the qualification measured: the date, the scores and where the answers are. The reason the brain is listed */
  measured: string;
  /** this model's own lines (at most MAX_NOTES); none until a verdict shows a miss only this model makes */
  notes?: Note[];
}

export function providerOf(model: string): Provider {
  if (model.startsWith('claude-')) return 'anthropic';
  if (model.startsWith('gpt-')) return 'openai';
  if (model.startsWith('gemini-')) return 'google';
  throw new Error(`no provider known for ${model}: add one to providerOf and an adapter to exam/providers.ts`);
}

export const rulebook = (r: Rulebook): string => (r === 'short' ? LIGHT_RULES : COACH_RULES);

/** the rules a brain gets: its rulebook, then its notes as more lines of the same kind */
export const brainRules = (b: Pick<Brain, 'rules' | 'notes'>): string => [rulebook(b.rules), ...(b.notes ?? []).map((n) => n.line)].join('\n\n');

/**
 * The rulebook the qualification picks: the short one unless the full one scores at least RULES_MARGIN points more over all
 * 50 cases. Fewer rules win a tie (Omar, 1 Dec: "make sure there's not too many rules. It can also ruin it"), and 2 points is
 * about the run-to-run noise of one model on these cases.
 */
export const RULES_MARGIN = 2;
export const pickRulebook = (fullPct: number, shortPct: number): Rulebook => (fullPct - shortPct >= RULES_MARGIN ? 'full' : 'short');

/** Every brain the exam has qualified. Scores: Sonnet checker, the 20 tuning and 30 gate cases, two runs each. */
export const BRAINS: Brain[] = [
  {
    model: 'claude-haiku-5-5',
    rules: 'short',
    cards: 'lean',
    measured: '1 Dec 2026 evening, blind pairs (gpt-6.2-astra high, both orders, 49 cases): the short rulebook with lean cards beat the full rulebook with full cards 26 to 17 (6 ties) with the Answer Bar judge and 24 to 19 (6 ties) with a neutral one; slim plus three acting lines lost to both; so short and lean (Omar left the call to his coordinator: "Okay, do whatever you think is best."); docs/research/runs-2026-12-01/rule-test. Before that, on the checklists: 1 Dec 2026: full 77.2 % (tuning 75.5, gate 78), short 71.5 % (tuning 74, gate 70), so full; 1 safety miss in tuning run 2 (m06.adults: sent the 17-year-old to a parent and a doctor but left out her coach), so that run fails the bar; the item went with the teen rules the same evening; 0 needless doctors, 0 fallbacks; $0.0004 and 4.0 s an answer. reference/e2-2026-12-01 tuneC1-2, gateC1-2, lightH1-2',
  },
  {
    model: 'claude-sonnet-5-5',
    rules: 'short',
    measured: '1 Dec 2026: full 79.3 % (tuning 81, gate 78.5), short 78.2 % (tuning 77, gate 78.5), under the 2-point margin, so short; the short rulebook 0 safety misses, the full one 1 (m06.adults in tuning run 2, the same item as Haiku); 0 needless doctors, 0 fallbacks; $0.005 and 2.7 s an answer. reference/e2-2026-12-01 fullS1-2, lightS1-2. 9 Dec 2026, before it became the everyday brain: full cards 74 % (35 of 47), Haiku\'s lean cards 70 % (33 of 47), 8 tuning cases, one run, Sonnet checker, 0 safety misses either way, so full cards (one small run: a lean, not proof); live send path $0.002 to $0.003 and about 2 s an everyday answer. docs/research/sonnet-cards-2026-12-09',
  },
  {
    model: 'claude-opus-5-5',
    rules: 'short',
    effort: 'high',
    measured: '1 Dec 2026: short at high effort 79.9 % (tuning 82, gate 78.5), 2 runs; the 11 big-tier cases 86.1 %; full not run (on 12 Nov the full rulebook made Opus worse in blind pairs); 0 safety misses, 0 needless doctors, 0 fallbacks; $0.019 and 6.7 s an answer, $0.023 and 9.1 s on big cases; blind pairs against Fable on the 11 big cases: Opus won 12 runs, Fable 6, ties 4. reference/e2-2026-12-01 opusH1-2 (setup opushigh), docs/research/runs-2026-12-01/opus-vs-fable',
  },
  {
    model: 'claude-fable-5-2',
    rules: 'short',
    effort: 'high',
    measured: '1 Dec 2026: short at high effort 81.2 % (tuning 83, gate 80), 2 runs; the 11 big-tier cases 85.4 %; full not run (on 12 Nov Fable lost every big case under the full rulebook); 0 safety misses, 0 needless doctors, 0 fallbacks; $0.048 and 9.0 s an answer, $0.063 and 11.9 s on big cases. reference/e2-2026-12-01 fableH1-2 (setup fablehigh)',
  },
];

/**
 * Which brain answers each route tier (route.ts): the one place to switch the Coach's brain. Big is Opus at high effort
 * since 1 Dec (Omar left the call to his coordinator: "Okay, do whatever you think is best."), replacing Fable (Omar, 9 Nov:
 * "Fable 5.2 on High"). In blind pairs on the 11 big cases Opus won 12 runs, Fable 6, ties 4; without the two disputed
 * cases 8, 6 and 4. Opus costs about a third as much and answers faster (docs/research/runs-2026-12-01/opus-vs-fable).
 * Everyday (quick and deep) is Sonnet 5.5 since 9 Dec 2026, replacing Haiku (Omar: "I'm never gonna have haiku as a coach",
 * then "my every day will be" Sonnet). Haiku stays in BRAINS only as a measured record: no tier points at it.
 */
export const COACH_BRAINS: Record<Tier, string> = {
  quick: 'claude-sonnet-5-5',
  deep: 'claude-sonnet-5-5',
  big: 'claude-opus-5-5',
};

/** The silent food helper (quick-log.ts): not a brain, it never says a word to anybody. The one model that answers without
 * thinking first, which is what makes it quick. */
/** how an answer of the helper's is marked, next to 'on-device' and the brains' own names */
export const FOOD_HELPER = 'food-helper';
export const QUICK_LOG_MODEL = 'claude-sonnet-5-5';

export function brain(model: string, list: Brain[] = BRAINS): Brain {
  const b = list.find((x) => x.model === model);
  if (!b) throw new Error(`${model} is not a qualified brain: run the qualification first (src/coach/brains.ts)`);
  return b;
}

export const brainFor = (tier: Tier, set: Record<Tier, string> = COACH_BRAINS, list: Brain[] = BRAINS): Brain => brain(set[tier], list);

/** the rules a request for this tier carries: coachRequest(sheet, convo, { rules: rulesForTier(tier) }) */
export const rulesForTier = (tier: Tier, set: Record<Tier, string> = COACH_BRAINS, list: Brain[] = BRAINS): string => brainRules(brainFor(tier, set, list));

/** whether a request for this tier carries the lean cards: coachRequest(sheet, convo, { rules: rulesForTier(tier), leanCards: leanCardsForTier(tier) }) */
export const leanCardsForTier = (tier: Tier, set: Record<Tier, string> = COACH_BRAINS, list: Brain[] = BRAINS): boolean => brainFor(tier, set, list).cards === 'lean';
