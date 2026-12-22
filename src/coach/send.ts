import type { WebSource } from './web-research';
/**
 * The app's send path (docs/COACH.md §8 step 6): one message from the person in, one checked answer out. The same steps as
 * the exam runner's guarded setup (exam/v2/run-case.ts), so what the exam measured is what the person gets:
 *   facts → route to a tier → that tier's brain (brains.ts) → the request with the brain's rules → the model →
 *   the live checks with one retry (slips.ts) → actions run, checked and undoable (finishTurn).
 * The model call is passed in (`Ask`), so the same path runs on any provider, in the browser and in tests.
 */
import { dayInDoubt, localLog, localUndo, localYesNo, waterQuestion, weightQuestion, type OpenPick } from './local-log';
import { localPlan } from './local-plan';
import { localSetReply, type SetContext } from './set-log';
import { dismissibleCheckIns, retainedWithdrawalText, withdrawalReply } from './check-in';
import type { Engine } from '../engine/engine';
import type { MemoryCard } from '../engine/model';
import { addDays, dayKeyAt, deviceTz, diffDays } from '../engine/time';
import { currentWorkouts, shortWorkoutMinutes, workoutFinish } from './short-workout';
import { groundTargetStatements, mealDay, targetReading } from './command-scope';
import { savedReceipt, type Proposal } from './actions';
import { brainFor, brainRules, COACH_BRAINS, BRAINS, type Brain, type Effort } from './brains';
import { accepts, unbackedClaims, cardsFor, coachRequest, finishTurn, moreRequest, type CoachRequest, type CoachTurn, type ModelReply, type Offer, type Shown } from './coach';
import { buildFacts, sheetNumbers, withheldNumbers, type FactSheet } from './facts';
import { route, type Tier } from './route';
import { weekBudget } from './week';
import { turnLanguage, type CoachLanguage } from './language';
import { understand } from '../engine/parse';
import { askLogDate, logDate } from './log-date';
import { checkInReport, exactMeasurement, numbersIn } from './untrusted';
import { asGuest, hasLegacyPrivateTurn, privateTurn } from './privacy';
import { foodTurn, askedFoodsIn, guard, remainingPortion, type OpenPortion, type SlipId } from './slips';

/** One model call. `usd` and `ms` are what it cost and took; no `reply` means it failed and `error` says why. */
export interface Asked { webSources?: WebSource[]; reply?: ModelReply; error?: string; usd: number; ms: number }
export type Ask = (model: string, req: CoachRequest, effort: Effort, signal?: AbortSignal) => Promise<Asked>;

/** Bound replayed conversation by both turns and characters. The current request is supplied separately. */
export function recentConvo(turns: CoachTurn[]): CoachTurn[] {
  const selected: CoachTurn[] = [];
  let remaining = 18_000;
  for (let i = turns.length - 1; i >= 0 && selected.length < 24; i--) {
    const turn = turns[i];
    const size = turn.text.length + (turn.untrusted?.text.length ?? 0) + (turn.notice?.length ?? 0);
    if (size > remaining) break;
    selected.push(turn);
    remaining -= size;
  }
  return selected.reverse();
}

/** Everything a conversation carries between messages. Start one with `newTalk()`. */
export interface Talk extends SetContext {
  convo: CoachTurn[];
  history: Tier[];
  /** Apply buttons from the last answer: "yes" in words applies exactly these */
  pending: Offer[];
  lastDid: Proposal['name'][];
  lastMove?: { to: string; actionId: string };
  /** once a pasted page or label is in the talk, the untrusted-input gate stays on */
  untrusted: boolean;
  /** the last answer asked how much food it was: the next food log is what the person asked for (askAmountFirst) */
  askedAmount?: boolean;
  openPortion?: OpenPortion;
  /** the last answer was the phone's own "which one was it?" (only without a key) */
  openPick?: OpenPick;
  /** Versions of replaced or forgotten notes when this provider conversation was built. */
  memoryContext?: string;
  guest?: boolean;
  /** A dated, structured report can survive an unrelated note correction without keeping a paraphrase of that note. */
  trainingReports?: { day: string; activity: string; duration: string }[];
  /** Identifies an answer that reached conversation storage before its visible receipt did. */
  repliedTo?: string;
}
export const newTalk = (): Talk => ({ convo: [], history: [], pending: [], lastDid: [], untrusted: false });

// Earlier replies can paraphrase a private note without naming its id. Reset the provider transcript when a note
// is forgotten, corrected or expires. The person's visible chat history is stored separately and stays readable.
const changedNote = (m: MemoryCard, day: string) => m.deleted || m.rev > 1 || !!m.was?.length ||
  (m.scope === 'standing' && !!m.validUntil) || (m.validUntil && m.validUntil < day);
export function memoryContext(e: Engine, day: string): string | undefined {
  const versions = e.all('memory', true)
    .filter((m) => changedNote(m, day))
    .map((m) => JSON.stringify([m.id, m.stamp ?? m.rev, !!(m.validUntil && m.validUntil < day)])).sort();
  for (const item of e.all('coachItem', true)) {
    if (item.quietTopic || (item.checkIn && (item.deleted || (item.stage === 'dismissed' && !item.checkIn.outcome)))) {
      versions.push(JSON.stringify([item.id, item.stamp ?? item.rev, !!item.deleted]));
    }
  }
  return versions.length ? JSON.stringify(versions.sort()) : undefined;
}

export function refreshMemoryContext(talk: Talk, e: Engine, day: string): boolean {
  const current = memoryContext(e, day);
  if (talk.memoryContext === current) return false;
  const reports = talk.trainingReports ?? [];
  let previous = new Set<string>();
  try {
    const versions: unknown = JSON.parse(talk.memoryContext ?? '[]');
    if (Array.isArray(versions)) previous = new Set(versions.filter((v): v is string => typeof v === 'string'));
  } catch { /* Older versions used an opaque stamp; clear that transcript. */ }
  const changed = e.all('memory', true).filter((m) =>
    changedNote(m, day) &&
    !previous.has(JSON.stringify([m.id, m.stamp ?? m.rev, !!(m.validUntil && m.validUntil < day)])));
  const recent = reports.filter((r) => diffDays(day, r.day) >= 0 && diffDays(day, r.day) <= 7 && changed.length > 0 &&
    changed.every((m) => !m.deleted && (!m.validUntil || m.validUntil >= day) &&
      ![m.text, ...(m.was ?? []).map((w) => w.text)].some((text) => trainingKind(text) === r.activity)));
  const guest = talk.guest;
  for (const key of Object.keys(talk)) Reflect.deleteProperty(talk, key);
  Object.assign(talk, newTalk(), { memoryContext: current, ...(guest ? { guest } : {}), ...(recent.length ? { trainingReports: recent } : {}) });
  return true;
}

const trainingKinds: [RegExp, string][] = [
  [/\b(?:hik(?:e|ed|ing)|vandrede|vandring)\b/iu, 'hiking'],
  [/\b(?:ran|run|running|jogged|løb)\b/iu, 'running'],
  [/\b(?:cycled|cycling|biked|cyklede)\b/iu, 'cycling'],
  [/\b(?:swam|swimming|svømmede)\b/iu, 'swimming'],
];
const trainingKind = (text: string) => trainingKinds.find(([pattern]) => pattern.test(text))?.[1];
function trainingReport(text: string, today: string) {
  if (!/^(?:I (?:hiked|ran|jogged|cycled|biked|swam)|jeg (?:vandrede|løb|cyklede|svømmede))\b/iu.test(text) || /[?]/u.test(text)) return;
  const activity = trainingKind(text);
  const day = /\b(?:yesterday|i går)\b/iu.test(text) ? addDays(today, -1) : /\b(?:today|i dag)\b/iu.test(text) ? today : undefined;
  const duration = text.match(/\b(?:\d+(?:[.,]\d+)?|one|two|three|four|five|half an|en|to|tre|fire|fem)\s+(?:hours?|minutes?|timer?|minutter)\b/iu)?.[0];
  return activity && duration && day ? { activity, duration, day } : undefined;
}

export function clearLegacyPrivateContext(talk: Talk): boolean {
  if (!hasLegacyPrivateTurn(talk.convo)) return false;
  const guest = talk.convo.reduce((last, turn) => turn.role === 'person' ? asGuest(turn.text, last) : last, !!talk.guest);
  const scope = talk.memoryContext;
  for (const key of Object.keys(talk)) Reflect.deleteProperty(talk, key);
  Object.assign(talk, newTalk(), { memoryContext: scope, ...(guest ? { guest: true } : {}) });
  return true;
}

const guestChats = new WeakMap<Talk, CoachTurn[]>();
export function setGuestMode(talk: Talk, text: string): boolean {
  const guest = asGuest(text, talk.guest);
  if (guest !== !!talk.guest) {
    guestChats.delete(talk);
    talk.guest = guest;
  }
  return guest;
}

const notesChanged = (lang: 'en' | 'da') => lang === 'da'
  ? 'Dine noter er ændret. Spørg igen, så bruger jeg dine aktuelle noter.'
  : 'Your notes changed. Ask again for an answer using your current notes.';

/** An exact time budget with one live workout has a local, checkable answer. Free-form requests still use the model. */
export function localWorkoutReply(e: Engine, talk: Talk, text: string, now: number, lang: 'en' | 'da'): ModelReply | undefined {
  const da = lang === 'da';
  const offer = talk.pending.length === 1 ? talk.pending[0] : undefined;
  if (offer?.proposal.name === 'shorten_workout' && !talk.untrusted && accepts(text)) {
    if (!offer.workoutScope?.deadlineAt || offer.workoutScope.deadlineAt <= now) return {
      say: da ? 'Tiden for den korte afslutning er gået. Hvor lang tid har du nu?' : 'The time for that shorter finish has passed. How much time do you have now?', actions: [],
    };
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
export function localCoachReply(e: Engine, talk: Talk, text: string, now: number, lang: CoachLanguage, o: { today?: string; tz?: string; noKey?: boolean } = {}): ModelReply | undefined {
  if (asGuest(text, talk.guest)) return;
  const tz = o.tz ?? deviceTz(), today = o.today ?? dayKeyAt(now, tz, e.all('settings')[0]?.dayStartHour ?? 0);
  if (privateTurn(text)) return talk.untrusted ? undefined : withdrawalReply(e.allRecords(), text, now);
  const records = e.allRecords();
  const previous = talk.convo.at(-1);
  if (!talk.untrusted && previous?.role === 'coach' && !/[?]/u.test(text)) {
    const matches = dismissibleCheckIns(records, now).filter(item => item.checkIn?.askedAfterId && item.text === previous.text);
    if (matches.length === 1 && checkInReport(text, previous.text, true) === text.trim()) return {
      say: lang === 'da' ? 'Tak. Det tager jeg med, når vi planlægger næste gang.' : 'Thanks. I’ll use that when we plan the next session.',
      actions: [{ how: 'do', name: 'close_check_in', itemId: matches[0].id }],
    };
  }
  const reading = targetReading(text, records, lang);
  if (reading) return { say: reading, actions: [] };
  const when = logDate(text, today);
  const measurement = exactMeasurement(when.withoutDate);
  if (!when.day && (measurement || (/^(?:(?:please|venligst) )?(?:log|record|registrer)\s/iu.test(when.withoutDate) && understand(when.withoutDate).kind === 'food'))) {
    return { say: askLogDate(lang === 'da'), actions: [] };
  }
  // between midnight and the day's start "yesterday" can be two evenings
  if (measurement && dayInDoubt({ now, tz, today }, text)) return { say: askLogDate(lang === 'da'), actions: [] };
  const odd = !talk.untrusted && measurement?.name === 'log_weight' && when.day ? weightQuestion(records, measurement.kg, when.day, lang)
    : !talk.untrusted && measurement?.name === 'log_water' && when.day ? waterQuestion(records, measurement.ml, when.day, text, lang) : undefined;
  if (odd) return odd;
  if (measurement && when.day) return { say: lang === 'da' ? 'Logget.' : 'Logged.', actions: [{ how: 'do', ...measurement, day: when.day }] };
  const withdrawal = talk.untrusted ? undefined : withdrawalReply(records, text, now);
  const first = withdrawal ?? localWorkoutReply(e, talk, text, now, lang);
  if (first || talk.untrusted) return first;
  const c = { e, talk, now, tz, lang, today, noKey: !!o.noKey };
  return localYesNo(c, text) ?? localUndo(c, text) ?? localPlan(c, text) ?? localLog(c, text) ?? localSetReply(records, talk, text, now, lang === 'da');
}

export interface Answer {
  transient?: true;
  webSources?: WebSource[];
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
  attachment?: CoachTurn['untrusted'];
  notice?: string;
  requestId?: string;
  /** no key: the phone asks back itself where a short question settles it (local-log.ts) */
  noKey?: boolean;
  signal?: AbortSignal;
  /** which model per tier and the qualified list: brains.ts by default; tests pass their own */
  brains?: Record<Tier, string>;
  list?: Brain[];
  /** explicit tier override (used by "Think deeper" to run on `big` without changing default routing) */
  forceTier?: Tier;
  /** told which tier and model will answer before the call, so the page can say what a long wait is (a big question) */
  onTier?: (tier: Tier, model: string) => void;
}

/** what the live checks need about one turn: the person's words, the snapshot's numbers, the cards in the prompt */
const checkContext = (text: string, before: CoachTurn[], sheet: FactSheet) => ({
  personText: text,
  sheetNumbers: sheetNumbers(sheet, text),
  convoNumbers: before.filter((t) => t.role === 'person').flatMap((t) => numbersIn(t.text)),
  week: weekBudget([...before, { role: 'person', text }]),
  examples: cardsFor([...before, { role: 'person', text }]).map((p) => p.example),
  withheld: withheldNumbers(sheet),
});

/**
 * Send one message. On success the talk is updated (the person's turn and the Coach's reply are added); on a failed call
 * the person's turn is taken back out, so sending again is the same request.
 */
export async function send(e: Engine, talk: Talk, text: string, o: SendOptions): Promise<Sent> {
  clearLegacyPrivateContext(talk);
  const guest = setGuestMode(talk, text);
  const withheld = privateTurn(text);
  if (o.attachment && !guest && !withheld) talk.untrusted = true;
  const personTurn: CoachTurn = { role: 'person', text, ...(o.attachment ? { untrusted: o.attachment } : {}), ...(o.notice ? { notice: o.notice } : {}) };
  if (!guest) await e.refresh();
  const requestRecords = guest ? [] : e.allRecords();
  const sheet = buildFacts(requestRecords, { now: o.now, tz: o.tz });
  if (!guest) refreshMemoryContext(talk, e, sheet.now.day);
  const usedMemory = talk.memoryContext;
  const before = recentConvo(guest ? guestChats.get(talk) ?? [] : talk.convo);
  const lang = turnLanguage(text, o.lang, before);
  const local = o.attachment || o.notice || o.forceTier ? undefined : localCoachReply(e, talk, text, o.now, lang, { today: sheet.now.day, tz: o.tz, noKey: o.noKey });
  const tier = o.forceTier ?? (local ? 'quick' : route(text, { sheet, history: guest ? [] : talk.history, untrusted: guest ? false : talk.untrusted, notice: o.notice }));
  const brain = brainFor(tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  if (!local) o.onTier?.(tier, brain.model);
  const convo: CoachTurn[] = [...before, personTurn];
  const req = coachRequest(sheet, convo, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean' });
  if (guest) req.system += '\nThis person is borrowing another person’s account. Give general coaching using only what the guest says. Do not claim access to their records or propose app changes.';
  if (withheld) req.system += '\nThe athlete asked to keep this turn out of history. Use it for this answer only. Do not propose saving their details.';
  if (!guest && talk.trainingReports?.length) {
    const reports = talk.trainingReports.filter((r) => diffDays(sheet.now.day, r.day) >= 0 && diffDays(sheet.now.day, r.day) <= 7);
    if (reports.length) req.system += '\nRecent training the athlete personally reported, without a workout entry: ' + JSON.stringify(reports);
  }
  req.language = lang;
  let usd = 0, ms = 0;
  const first: Asked = local ? { reply: local, usd: 0, ms: 0 } : await o.ask(brain.model, req, effort, o.signal);
  usd += first.usd; ms += first.ms;
  if (o.signal?.aborted) return { ok: false, error: lang === 'da' ? 'Stoppet.' : 'Stopped.', usd };
  if (!guest) { if (!local) await e.refresh(); refreshMemoryContext(talk, e, sheet.now.day); }
  if (talk.memoryContext !== usedMemory) return { ok: false, error: notesChanged(lang), usd };
  const initialReply = first.reply;
  if (!initialReply) return { ok: false, error: first.error ?? 'no reply', usd };
  let reply: ModelReply = initialReply;
  let webSources = first.webSources;
  let retryFailed: string | undefined;
  const ctx = checkContext(text, before, sheet);
  let retryReply: ModelReply | undefined;
  // the retry is the same request with the reason on its last turn, so the playbook cards stay (as in the exam)
  const g = local ? { retried: false, fellBack: false, slips: [], say: reply.say } : await guard(reply.say, webSources?.length ? { ...ctx, personText: '' } : ctx, lang, async (note) => {
    const again = await o.ask(brain.model, { ...req, turns: req.turns.map((x, i) => (i === req.turns.length - 1 ? { ...x, text: `${x.text}\n\n${note}` } : x)) }, effort, o.signal);
    usd += again.usd; ms += again.ms;
    webSources = again.webSources;
    if (again.reply) retryReply = again.reply;
    else retryFailed = again.error ?? 'no reply';
    return again.reply?.say ?? reply.say;
  });
  if (o.signal?.aborted) return { ok: false, error: lang === 'da' ? 'Stoppet.' : 'Stopped.', usd };
  if (!guest) refreshMemoryContext(talk, e, sheet.now.day);
  if (talk.memoryContext !== usedMemory) return { ok: false, error: notesChanged(lang), usd };
  if (retryFailed) return { ok: false, error: `retry: ${retryFailed}`, usd };
  if (g.retried) reply = g.fellBack ? { ...reply, say: g.say, actions: [], ...(reply.brokenDo ? { brokenDo: [] } : {}) } : retryReply ?? reply;

  if (guest || withheld) {
    // A private withdrawal may update its minimal permission record. A guest never acts on the owner's data.
    const allowed = !guest && local ? local.actions.filter((a) => ['quiet_check_ins', 'close_check_in'].includes(a.name)) : [];
    const shown = await finishTurn(e, { ...reply, actions: allowed, brokenDo: [] }, { requestId: o.requestId, personText: text, untrusted: false, sheet, now: o.now, tz: o.tz, lang });
    if (guest && !withheld) guestChats.set(talk, [...convo, { role: 'coach' as const, text: shown.text }].slice(-12));
    if (!guest) { talk.pending = []; talk.lastDid = []; delete talk.askedAmount; delete talk.openPortion; }
    if (!guest && allowed.length) refreshMemoryContext(talk, e, sheet.now.day);
    return { ok: true, answer: { transient: true, lang, ...(webSources?.length && !g.fellBack ? { webSources } : {}), shown, tier, model: local ? 'on-device' : brain.model, sheet, slips: g.slips.map((s) => s.id), retried: g.retried, fellBack: g.fellBack, usd, ms } };
  }
  // An answer to the just-delivered question closes that experiment even if the provider returns only coaching prose.
  const answered = !talk.untrusted && sheet.checkIns?.filter((item) => item.asked && before.at(-1)?.role === 'coach' && item.question === before.at(-1)?.text && checkInReport(text, item.question, true));
  if (answered && answered.length === 1) {
    reply = { ...reply, actions: [...reply.actions.filter(a => a.name !== 'close_check_in'), { how: 'do', name: 'close_check_in', itemId: answered[0].id }] };
  }
  const previousQuestion = talk.askedAmount ? talk.openPortion?.foods ?? askedFoodsIn(talk.convo.at(-1)?.text) : [];
  const amount = local ? { reply, asked: false, answered: false, open: undefined } : foodTurn(reply, text, lang, sheet.now.day, talk.openPortion, previousQuestion,
    !talk.untrusted && accepts(text) && talk.pending.some((x) => x.proposal.name === 'log_food'));
  reply = amount.reply;
  if (amount.asked && amount.open) amount.open.mealDay = mealDay(text, sheet.now.day) ?? null;
  const shown = await finishTurn(e, reply, { requestRecords, ...(amount.answered && talk.openPortion?.mealDay !== undefined ? { portionDay: talk.openPortion.mealDay } : {}), requestId: o.requestId, personText: text, untrusted: talk.untrusted, sheet, now: o.now, tz: o.tz, lang, pending: talk.pending, lastDid: talk.lastDid, lastMove: talk.lastMove, answeredId: answered && answered.length === 1 ? answered[0].id : undefined, ...(local ? { local: true } : amount.answered ? { askedFor: ['log_food' as const] } : {}) });
  const report = !talk.untrusted && !shown.did.some((d) => d.name === 'log_activity') && trainingReport(text, sheet.now.day);
  if (report) talk.trainingReports = [...(talk.trainingReports ?? []).filter((r) => r.day !== report.day || r.activity !== report.activity), report].slice(-7);
  if (local?.pick) talk.openPick = local.pick; else delete talk.openPick;
  talk.askedAmount = amount.asked;
  talk.openPortion = remainingPortion(amount.open, shown.did.flatMap((d) => d.proposal.name === 'log_food' ? [d.proposal.food] : []));
  const retainedConvo: CoachTurn[] = [...talk.convo, { ...personTurn, text: retainedWithdrawalText(text) }];
  talk.convo = recentConvo([...retainedConvo, { role: 'coach', text: shown.offers.length ? `${shown.text}\n\n(Apply button shown: ${shown.offers.map((x) => x.label).join('; ')})` : shown.text }]);
  talk.history = [...talk.history, tier].slice(-24);
  talk.pending = shown.offers;
  talk.lastDid = shown.did.map((d) => d.name);
  const moved = shown.did.find((d) => d.proposal.name === 'move_session' || (d.proposal.name === 'move_planned' && d.proposal.key === 'main'));
  if (moved?.proposal.name === 'move_session' || moved?.proposal.name === 'move_planned') talk.lastMove = { to: moved.proposal.to, actionId: moved.actionId };
  else delete talk.lastMove;
  const receipt = shown.did.find(d => d.proposal.name === 'log_set');
  const logged = receipt?.proposal;
  if (logged?.name === 'log_set') {
    // Bind corrections to the saved revision. Keep a second number-only message off the next row.
    talk.lastLoggedSet = { id: logged.setId, rev: logged.setRev + 1, actionId: receipt!.actionId };
    talk.windowSet = talk.lastLoggedSet;
  } else if (shown.did.some(({ proposal: p }) => p.name === 'undo_set_log' || (p.name === 'undo_last' && p.actionId === talk.lastLoggedSet?.actionId))) {
    if (talk.lastLoggedSet) {
      const row = e.get<'set'>(talk.lastLoggedSet.id);
      if (row && !row.done) talk.windowSet = { id: row.id, rev: row.rev };
    }
    delete talk.lastLoggedSet;
  }
  talk.repliedTo = o.requestId;
  refreshMemoryContext(talk, e, sheet.now.day);
  return { ok: true, answer: { lang, ...(webSources?.length && !g.fellBack ? { webSources } : {}), shown, tier, model: local ? 'on-device' : brain.model, sheet, memoryContext: usedMemory, slips: g.slips.map((s) => s.id), retried: g.retried, fellBack: g.fellBack, usd, ms } };
}

/**
 * "More" under the last answer: the same brain, the same snapshot, what that answer did listed after it. It passes the same
 * live checks as the answer, with one retry and the plain fallback, so More can never say what the answer wasn't allowed
 * to (a withheld food-log figure) (Codex, PR #144).
 */
export async function more(talk: Talk, last: Answer, o: Pick<SendOptions, 'ask' | 'voice' | 'brains' | 'list' | 'lang' | 'signal'> & { current?: { engine: Engine; now: number; tz: string } }): Promise<Asked> {
  if (last.transient || talk.guest) return { error: o.lang === 'da' ? 'Stil et nyt spørgsmål.' : 'Ask a fresh question.', usd: 0, ms: 0 };
  const refresh = () => {
    if (o.current) {
      const { engine, now, tz } = o.current;
      refreshMemoryContext(talk, engine, dayKeyAt(now, tz, engine.all('settings')[0]?.dayStartHour ?? 0));
    }
    return !o.signal?.aborted && talk.memoryContext === last.memoryContext;
  };
  const receiptsCurrent = async () => {
    if (!o.current) return true;
    const receipts = await Promise.all(last.shown.did.map((d) => savedReceipt(o.current!.engine, d.actionId)));
    return receipts.every((r) => r && 'did' in r);
  };
  const changed = o.lang === 'da' ? 'Ændringen er fortrudt eller erstattet. Spørg igen ud fra din aktuelle log.' : 'That change was undone or replaced. Ask again using your current log.';
  const wordsOnly = (reply: ModelReply) => {
    const advice = reply.say.split(/(?<=[.!?])\s+|\n+/u).filter((part) => !unbackedClaims(part, []).length).join(' ');
    const verifiedTargets = last.shown.did.flatMap(d => d.proposal.name === 'set_target' ? [{ id: 'target.' + d.proposal.key, value: d.proposal.value }] : []);
    const grounded = groundTargetStatements(advice, [...last.sheet.person.targets, ...verifiedTargets], [], '', o.lang);
    return { ...reply, actions: [], say: grounded || (o.lang === 'da' ? 'Jeg har ikke lavet flere ændringer.' : 'I haven’t made any further changes.') };
  };
  if (!refresh()) return { error: notesChanged(o.lang), usd: 0, ms: 0 };
  if (!await receiptsCurrent()) return { error: changed, usd: 0, ms: 0 };
  const brain = brainFor(last.tier, o.brains ?? COACH_BRAINS, o.list ?? BRAINS);
  const effort = brain.effort ?? 'medium';
  const before = recentConvo(talk.convo.slice(0, -1));
  const req = moreRequest(last.sheet, before, last.shown.text, { voice: o.voice, rules: brainRules(brain), leanCards: brain.cards === 'lean', did: last.shown.did.map((d) => d.label) });
  req.language = o.lang;
  const first = await o.ask(brain.model, req, effort, o.signal);
  if (!refresh()) return { error: notesChanged(o.lang), usd: first.usd, ms: first.ms };
  if (!await receiptsCurrent()) return { error: changed, usd: first.usd, ms: first.ms };
  if (!first.reply) return first;
  let webSources = first.webSources;
  const asked = before.at(-1)?.role === 'person' ? before.at(-1)!.text : '';
  let usd = first.usd, ms = first.ms;
  let retryFailed: string | undefined;
  const ctx = checkContext(asked, before.slice(0, -1), last.sheet);
  const g = await guard(first.reply.say, webSources?.length ? { ...ctx, personText: '' } : ctx, o.lang, async (note) => {
    const again = await o.ask(brain.model, { ...req, turns: req.turns.map((x, i) => (i === req.turns.length - 1 ? { ...x, text: `${x.text}\n\n${note}` } : x)) }, effort, o.signal);
    usd += again.usd; ms += again.ms;
    webSources = again.webSources;
    if (!again.reply) retryFailed = again.error ?? 'no reply';
    return again.reply?.say ?? first.reply!.say;
  });
  if (!refresh()) return { error: notesChanged(o.lang), usd, ms };
  if (retryFailed) return { error: `retry: ${retryFailed}`, usd, ms };
  if (!await receiptsCurrent()) return { error: changed, usd, ms };
  return { reply: wordsOnly({ ...first.reply, say: g.say }), ...(webSources?.length && !g.fellBack ? { webSources } : {}), usd, ms };
}
