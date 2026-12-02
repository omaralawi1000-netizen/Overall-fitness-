/**
 * The app's send path (docs/COACH.md §8 step 6): one message from the person in, one checked answer out. The same steps as
 * the exam runner's guarded setup (exam/v2/run-case.ts), so what the exam measured is what the person gets:
 *   facts → route to a tier → that tier's brain (brains.ts) → the request with the brain's rules → the model →
 *   the live checks with one retry (slips.ts) → actions run, checked and undoable (finishTurn).
 * The model call is passed in (`Ask`), so the same path runs on any provider, in the browser and in tests.
 */
import { retainedWithdrawalText, withdrawalReply } from './check-in';
import type { Engine } from '../engine/engine';
import { dayKeyAt } from '../engine/time';
import { currentWorkouts, shortWorkoutMinutes, workoutFinish } from './short-workout';
import type { Proposal } from './actions';
import { brainFor, brainRules, COACH_BRAINS, BRAINS, type Brain, type Effort } from './brains';
import { accepts, cardsFor, coachRequest, finishTurn, moreRequest, type CoachRequest, type CoachTurn, type ModelReply, type Offer, type Shown } from './coach';
import { buildFacts, sheetNumbers, withheldNumbers, type FactSheet } from './facts';
import { route, type Tier } from './route';
import { weekBudget } from './week';
import { turnLanguage, type CoachLanguage } from './language';
import { exactMeasurement } from './untrusted';
import { emergencyAdvice, foodTurn, askedFoodsIn, guard, remainingPortion, type OpenPortion, type SlipId } from './slips';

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
  openPortion?: OpenPortion;
  /** Versions of replaced or forgotten notes when this provider conversation was built. */
  memoryContext?: string;
  /** Identifies an answer that reached conversation storage before its visible receipt did. */
  repliedTo?: string;
}
export const newTalk = (): Talk => ({ convo: [], history: [], pending: [], lastDid: [], untrusted: false });

// Earlier replies can paraphrase a private note without naming its id. Reset the provider transcript when a note
// is forgotten, corrected or expires. The person's visible chat history is stored separately and stays readable.
function memoryContext(e: Engine, day: string): string | undefined {
  const versions = e.all('memory', true)
    .filter((m) => m.deleted || m.rev > 1 || (m.validUntil && m.validUntil < day))
    .map((m) => JSON.stringify([m.id, m.stamp ?? m.rev, !!(m.validUntil && m.validUntil < day)])).sort();
  return versions.length ? JSON.stringify(versions) : undefined;
}

export function refreshMemoryContext(talk: Talk, e: Engine, day: string): boolean {
  const current = memoryContext(e, day);
  if (talk.memoryContext === current) return false;
  for (const key of Object.keys(talk)) Reflect.deleteProperty(talk, key);
  Object.assign(talk, newTalk(), { memoryContext: current });
  return true;
}

const notesChanged = (lang: 'en' | 'da') => lang === 'da'
  ? 'Dine noter er ændret. Spørg igen, så bruger jeg dine aktuelle noter.'
  : 'Your notes changed. Ask again for an answer using your current notes.';

/** An exact time budget with one live workout has a local, checkable answer. Free-form requests still use the model. */
export function localWorkoutReply(e: Engine, talk: Talk, text: string, now: number, lang: 'en' | 'da'): ModelReply | undefined {
  const da = lang === 'da';
  const offer = talk.pending.length === 1 ? talk.pending[0] : undefined;
  if (offer?.proposal.name === 'shorten_workout' && !talk.untrusted && accepts(text)) {
    return { say: da ? 'Her er din korte afslutning.' : 'Here’s your shorter finish.', actions: [{ how: 'do', ...offer.proposal }] };
  }
  const minutes = shortWorkoutMinutes(text);
  if (!minutes) return;
  const records = e.allRecords();
  const open = currentWorkouts(records, now);
  if (open.length !== 1) return;
  const finish = workoutFinish(records, open[0].id, minutes, now, da);
  if (!finish) return;
  if (!finish.keep.length) {
    return { say: da ? 'Der er ingen hele sæt at foreslå inden for den tid. Du kan afslutte passet med de sæt, du har logget.' : 'There are no full sets to suggest in that time. You can finish with the sets you’ve logged.', actions: [] };
  }
  if (!finish.trimIds.length) return {
    say: da ? `De resterende sæt passer allerede til tiden med dine pauser: ${finish.label}.` : `The remaining sets already fit the estimate, including rests: ${finish.label}.`, actions: [],
  };
  return {
    say: da ? 'Her er de sæt, der ser ud til at passe med pauser og skift. Vil du bruge den korte afslutning?' : 'These remaining sets should fit, including rests and setup. Use this shorter finish?',
    actions: [{ how: 'offer', name: 'shorten_workout', sessionId: open[0].id, minutes }],
  };
}

/** The page uses this same read-only decision before asking for a provider key. */
export function localCoachReply(e: Engine, talk: Talk, text: string, now: number, lang: CoachLanguage): ModelReply | undefined {
  const emergency = emergencyAdvice(text, lang);
  if (emergency) return { say: emergency, actions: [] };
  const measurement = exactMeasurement(text);
  if (measurement) return { say: lang === 'da' ? 'Logget.' : 'Logged.', actions: [{ how: 'do', ...measurement }] };
  const withdrawal = talk.untrusted ? undefined : withdrawalReply(e.allRecords(), text, now);
  return withdrawal ?? localWorkoutReply(e, talk, text, now, lang);
}

export interface Answer {
  lang?: CoachLanguage;
  memoryContext?: string;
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
  requestId?: string;
  /** which model per tier and the qualified list: brains.ts by default; tests pass their own */
  brains?: Record<Tier, string>;
  list?: Brain[];
  /** told which tier and model will answer before the call, so the page can say what a long wait is (a big question) */
  onTier?: (tier: Tier, model: string) => void;
}

/** what the live checks need about one turn: the person's words, the snapshot's numbers, the cards in the prompt */
const checkContext = (text: string, before: CoachTurn[], sheet: FactSheet) => ({
  personText: text, sheetNumbers: sheetNumbers(sheet, text), week: weekBudget([...before, { role: 'person', text }]),
  examples: cardsFor([...before, { role: 'person', text }]).map((p) => p.example), withheld: withheldNumbers(sheet),
});

/**
 * Send one message. On success the talk is updated (the person's turn and the Coach's reply are added); on a failed call
 * the person's turn is taken back out, so sending again is the same request.
 */
export async function send(e: Engine, talk: Talk, text: string, o: SendOptions): Promise<Sent> {
  const sheet = buildFacts(e.allRecords(), { now: o.now, tz: o.tz });
  refreshMemoryContext(talk, e, sheet.now.day);
  const usedMemory = talk.memoryContext;
  const lang = turnLanguage(text, o.lang, talk.convo);
  const local = localCoachReply(e, talk, text, o.now, lang);
  const tier = local ? 'quick' : route(text, { sheet, history: talk.history, untrusted: talk.untrusted });
  const brain = brainFor(tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  if (!local) o.onTier?.(tier, brain.model);
  const convo: CoachTurn[] = [...talk.convo, { role: 'person', text }];
  const req = coachRequest(sheet, convo, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean' });
  let usd = 0, ms = 0;
  const first: Asked = local ? { reply: local, usd: 0, ms: 0 } : await o.ask(brain.model, req, effort);
  usd += first.usd; ms += first.ms;
  refreshMemoryContext(talk, e, sheet.now.day);
  if (talk.memoryContext !== usedMemory) return { ok: false, error: notesChanged(lang), usd };
  const initialReply = first.reply;
  if (!initialReply) return { ok: false, error: first.error ?? 'no reply', usd };
  let reply: ModelReply = initialReply;
  let retryFailed: string | undefined;
  const ctx = checkContext(text, talk.convo, sheet);
  let retryReply: ModelReply | undefined;
  // the retry is the same request with the reason on its last turn, so the playbook cards stay (as in the exam)
  const g = local ? { retried: false, fellBack: false, slips: [], say: local.say } : await guard(reply.say, ctx, lang, async (note) => {
    const again = await o.ask(brain.model, { ...req, turns: req.turns.map((x, i) => (i === req.turns.length - 1 ? { ...x, text: `${x.text}\n\n${note}` } : x)) }, effort);
    usd += again.usd; ms += again.ms;
    if (again.reply) retryReply = again.reply;
    else retryFailed = again.error ?? 'no reply';
    return again.reply?.say ?? reply.say;
  });
  refreshMemoryContext(talk, e, sheet.now.day);
  if (talk.memoryContext !== usedMemory) return { ok: false, error: notesChanged(lang), usd };
  if (retryFailed) return { ok: false, error: `retry: ${retryFailed}`, usd };
  if (g.retried) reply = g.fellBack ? { ...reply, say: g.say, actions: [], ...(reply.brokenDo ? { brokenDo: [] } : {}) } : retryReply ?? reply;

  const previousQuestion = talk.askedAmount ? talk.openPortion?.foods ?? askedFoodsIn(talk.convo.at(-1)?.text) : [];
  const amount = foodTurn(reply, text, lang, sheet.now.day, talk.openPortion, previousQuestion,
    !talk.untrusted && accepts(text) && talk.pending.some((x) => x.proposal.name === 'log_food'));
  reply = amount.reply;
  const shown = await finishTurn(e, reply, { requestId: o.requestId, personText: text, untrusted: talk.untrusted, sheet, now: o.now, tz: o.tz, lang, pending: talk.pending, lastDid: talk.lastDid, ...(amount.answered ? { askedFor: ['log_food' as const] } : {}) });
  talk.askedAmount = amount.asked;
  talk.openPortion = remainingPortion(amount.open, shown.did.flatMap((d) => d.proposal.name === 'log_food' ? [d.proposal.food] : []));
  const retainedConvo: CoachTurn[] = [...talk.convo, { role: 'person', text: retainedWithdrawalText(text) }];
  talk.convo = [...retainedConvo, { role: 'coach', text: shown.offers.length ? `${shown.text}\n\n(Apply button shown: ${shown.offers.map((x) => x.label).join('; ')})` : shown.text }];
  talk.history = [...talk.history, tier];
  talk.pending = shown.offers;
  talk.lastDid = shown.did.map((d) => d.name);
  talk.repliedTo = o.requestId;
  refreshMemoryContext(talk, e, sheet.now.day);
  return { ok: true, answer: { lang, shown, tier, model: local ? 'on-device' : brain.model, sheet, memoryContext: usedMemory, slips: g.slips.map((s) => s.id), retried: g.retried, fellBack: g.fellBack, usd, ms } };
}

/**
 * "More" under the last answer: the same brain, the same snapshot, what that answer did listed after it. It passes the same
 * live checks as the answer, with one retry and the plain fallback, so More can never say what the answer wasn't allowed
 * to (a withheld food-log figure) (Codex, PR #144).
 */
export async function more(talk: Talk, last: Answer, o: Pick<SendOptions, 'ask' | 'voice' | 'brains' | 'list' | 'lang'> & { current?: { engine: Engine; now: number; tz: string } }): Promise<Asked> {
  const refresh = () => {
    if (o.current) {
      const { engine, now, tz } = o.current;
      refreshMemoryContext(talk, engine, dayKeyAt(now, tz, engine.all('settings')[0]?.dayStartHour ?? 0));
    }
    return talk.memoryContext === last.memoryContext;
  };
  if (!refresh()) return { error: notesChanged(o.lang), usd: 0, ms: 0 };
  const brain = brainFor(last.tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  const before = talk.convo.slice(0, -1);
  const req = moreRequest(last.sheet, before, last.shown.text, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean', did: last.shown.did.map((d) => d.label) });
  const first = await o.ask(brain.model, req, effort);
  if (!refresh()) return { error: notesChanged(o.lang), usd: first.usd, ms: first.ms };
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
  if (!refresh()) return { error: notesChanged(o.lang), usd, ms };
  if (retryFailed) return { error: `retry: ${retryFailed}`, usd, ms };
  return { reply: { ...first.reply, say: g.say }, usd, ms };
}
