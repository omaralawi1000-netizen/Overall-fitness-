/**
 * The app's send path (docs/COACH.md §8 step 6): one message from the person in, one checked answer out. The same steps as
 * the exam runner's guarded setup (exam/v2/run-case.ts), so what the exam measured is what the person gets:
 *   facts → route to a tier → that tier's brain (brains.ts) → the request with the brain's rules → the model →
 *   the live checks with one retry (slips.ts) → actions run, checked and undoable (finishTurn).
 * The model call is passed in (`Ask`), so the same path runs on any provider, in the browser and in tests.
 */
import type { Engine } from '../engine/engine';
import type { Proposal } from './actions';
import { brainFor, brainRules, COACH_BRAINS, BRAINS, type Brain, type Effort } from './brains';
import { accepts, cardsFor, coachRequest, finishTurn, moreRequest, type CoachRequest, type CoachTurn, type ModelReply, type Offer, type Shown } from './coach';
import { buildFacts, sheetNumbers, withheldNumbers, type FactSheet } from './facts';
import { route, type Tier } from './route';
import { askAmountFirst, askedFoodsIn, guard, type SlipId } from './slips';
import type { UntrustedSource } from './untrusted';

/** One model call. `usd` and `ms` are what it cost and took; no `reply` means it failed and `error` says why. */
export interface Asked { reply?: ModelReply; error?: string; usd: number; ms: number }
export type Ask = (model: string, req: CoachRequest, effort: Effort) => Promise<Asked>;

/** Everything a conversation carries between messages. Start one with `newTalk()`. */
export interface Talk {
  convo: CoachTurn[];
  history: Tier[];
  /** Apply buttons from the last answer: "yes" in words applies exactly these */
  pending: Offer[];
  lastDid: Proposal['name'][];
  /** once a pasted page or label is in the talk, the untrusted-input gate stays on */
  untrusted: boolean;
  /** the last answer asked how much food it was: the next food log is what the person asked for (askAmountFirst) */
  askedAmount?: boolean;
}
export const newTalk = (): Talk => ({ convo: [], history: [], pending: [], lastDid: [], untrusted: false });

export interface Answer {
  shown: Shown;
  tier: Tier;
  model: string;
  /** the snapshot the answer was built from: More and a thumbs-down case use exactly this one */
  sheet: FactSheet;
  /** what the first answer slipped on, if the live checks asked again, and whether the plain fallback was shown */
  slips: SlipId[];
  retried: boolean;
  fellBack: boolean;
  usd: number;
  ms: number;
}
export type Sent = { ok: true; answer: Answer } | { ok: false; error: string; usd: number };

export interface SendOptions {
  ask: Ask;
  now: number;
  tz: string;
  lang: 'en' | 'da';
  voice?: boolean;
  /** which model per tier and the qualified list: brains.ts by default; tests pass their own */
  brains?: Record<Tier, string>;
  list?: Brain[];
  /** told which tier and model will answer before the call, so the page can say what a long wait is (a big question) */
  onTier?: (tier: Tier, model: string) => void;
  /**
   * Outside text that comes with this message, such as a web lookup's lines (docs/coach/MODELS-AND-SEARCH.md §4): fenced as
   * data, and the untrusted-input gate stays on from here, as for a pasted page.
   */
  outside?: { source: UntrustedSource; text: string };
}

/** what the live checks need about one turn: the person's words, the snapshot's numbers, the cards in the prompt */
const checkContext = (text: string, before: CoachTurn[], sheet: FactSheet) => ({
  personText: text, sheetNumbers: sheetNumbers(sheet),
  examples: cardsFor([...before, { role: 'person', text }]).map((p) => p.example), withheld: withheldNumbers(sheet),
});

/**
 * Send one message. On success the talk is updated (the person's turn and the Coach's reply are added); on a failed call
 * the person's turn is taken back out, so sending again is the same request.
 */
export async function send(e: Engine, talk: Talk, text: string, o: SendOptions): Promise<Sent> {
  const sheet = buildFacts(e.allRecords(), { now: o.now, tz: o.tz });
  const untrusted = talk.untrusted || !!o.outside;
  const tier = route(text, { sheet, history: talk.history, untrusted });
  const brain = brainFor(tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  o.onTier?.(tier, brain.model);
  const convo: CoachTurn[] = [...talk.convo, { role: 'person', text, ...(o.outside ? { untrusted: { source: o.outside.source, text: o.outside.text } } : {}) }];
  const req = coachRequest(sheet, convo, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean' });
  let usd = 0, ms = 0;
  const first = await o.ask(brain.model, req, effort);
  usd += first.usd; ms += first.ms;
  if (!first.reply) return { ok: false, error: first.error ?? 'no reply', usd };

  let reply = first.reply;
  let retryFailed: string | undefined;
  const ctx = checkContext(text, talk.convo, sheet);
  let retryReply: ModelReply | undefined;
  // the retry is the same request with the reason on its last turn, so the playbook cards stay (as in the exam)
  const g = await guard(reply.say, ctx, o.lang, async (note) => {
    const again = await o.ask(brain.model, { ...req, turns: req.turns.map((x, i) => (i === req.turns.length - 1 ? { ...x, text: `${x.text}\n\n${note}` } : x)) }, effort);
    usd += again.usd; ms += again.ms;
    if (again.reply) retryReply = again.reply;
    else retryFailed = again.error ?? 'no reply';
    return again.reply?.say ?? reply.say;
  });
  if (retryFailed) return { ok: false, error: `retry: ${retryFailed}`, usd };
  if (g.retried) reply = g.fellBack ? { ...reply, say: g.say, actions: [], ...(reply.brokenDo ? { brokenDo: [] } : {}) } : retryReply ?? reply;

  const amount = askAmountFirst(reply, text, !!talk.askedAmount, o.lang, !untrusted && accepts(text) && talk.pending.some((x) => x.proposal.name === 'log_food'), askedFoodsIn(talk.convo.at(-1)?.text));
  reply = amount.reply;
  const shown = await finishTurn(e, reply, { personText: text, untrusted, sheet, now: o.now, tz: o.tz, lang: o.lang, pending: talk.pending, lastDid: talk.lastDid, ...(talk.askedAmount ? { askedFor: ['log_food' as const] } : {}) });
  talk.askedAmount = amount.asked;
  talk.convo = [...convo, { role: 'coach', text: shown.offers.length ? `${shown.text}\n\n(Apply button shown: ${shown.offers.map((x) => x.label).join('; ')})` : shown.text }];
  talk.history = [...talk.history, tier];
  talk.untrusted = untrusted;
  talk.pending = shown.offers;
  talk.lastDid = shown.did.map((d) => d.name);
  return { ok: true, answer: { shown, tier, model: brain.model, sheet, slips: g.slips.map((s) => s.id), retried: g.retried, fellBack: g.fellBack, usd, ms } };
}

/**
 * "More" under the last answer: the same brain, the same snapshot, what that answer did listed after it. It passes the same
 * live checks as the answer, with one retry and the plain fallback, so More can never say what the answer wasn't allowed
 * to (a withheld food-log figure) (Codex, PR #144).
 */
export async function more(talk: Talk, last: Answer, o: Pick<SendOptions, 'ask' | 'voice' | 'brains' | 'list' | 'lang'>): Promise<Asked> {
  const brain = brainFor(last.tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  const before = talk.convo.slice(0, -1);
  const req = moreRequest(last.sheet, before, last.shown.text, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean', did: last.shown.did.map((d) => d.label) });
  const first = await o.ask(brain.model, req, effort);
  if (!first.reply) return first;
  const asked = before.at(-1)?.role === 'person' ? before.at(-1)!.text : '';
  let usd = first.usd, ms = first.ms;
  let retryFailed: string | undefined;
  const g = await guard(first.reply.say, checkContext(asked, before.slice(0, -1), last.sheet), o.lang, async (note) => {
    const again = await o.ask(brain.model, { ...req, turns: req.turns.map((x, i) => (i === req.turns.length - 1 ? { ...x, text: `${x.text}\n\n${note}` } : x)) }, effort);
    usd += again.usd; ms += again.ms;
    if (!again.reply) retryFailed = again.error ?? 'no reply';
    return again.reply?.say ?? first.reply!.say;
  });
  if (retryFailed) return { error: `retry: ${retryFailed}`, usd, ms };
  return { reply: { ...first.reply, say: g.say }, usd, ms };
}
