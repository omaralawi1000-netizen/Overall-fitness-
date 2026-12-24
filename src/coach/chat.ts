/**
 * One conversation with the Coach as a screen holds it (docs/coach/IN-APP.md): the messages on screen, the talk the model
 * sees, Undo, Apply, More, Think deeper, due check-ins, receipt recovery, thumbs and the month's spend. Shared between the
 * web page (src/app/coach.ts) and the phone app (src/native/coach/); each screen only draws it. Storage, the engine, the
 * model call and the language are passed in, so it runs in the browser, on the phone and in tests.
 */
import type { Engine } from '../engine/engine';
import { dayKeyAt, wallClock } from '../engine/time';
import { newId } from '../engine/util';
import { apply, check, savedReceipt, type Proposal } from './actions';
import { planStamp, planSteps } from './change-plan';
import { leftAlone, notices, pickNotice, type Noticed } from './notice';
import type { PlanStep } from './plan-words';
import type { Page } from './app-guide';
import { PHOTO_MESSAGES, type Photo } from './photo';
import { hasCheckInPermission, retainedWithdrawalText, takeDueCheckIn } from './check-in';
import { accepts, withoutOfferLine, type Chart, type CoachTurn, type Offer } from './coach';
import { renderFacts } from './facts';
import { archive, everything } from './history';
import { dated } from './look-back';
import { FEEDBACK_KEY, rate, type Rating } from './feedback';
import { askedAbout } from './command-scope';
import { turnLanguage } from './language';
import { asGuest, onRecord, privateTurn } from './privacy';
import { route, type Tier } from './route';
import { localCoachReply, more, newTalk, refreshMemoryContext, REFUSES, send, stillWaits, type Answer, type Ask, type Talk } from './send';
import type { FoodLookup } from './food-lookup';
import type { Passage, Searcher } from './search';

/** Small saved values: the web page's localStorage, the phone's own key-value store. Reads never throw. */
export interface Kept { get<T>(k: string, d: T): T; put(k: string, v: unknown): void }

export const CHAT_KEYS = { talk: 'a2:coach.talk', msgs: 'a2:coach.msgs', spend: 'a2:coach.spend', sent: 'a2:coach.exported', searches: 'a2:coach.searches', noticed: 'a2:coach.noticed' } as const;

/** searches the Coach may start on its own a day (docs/coach/MODELS-AND-SEARCH.md §4); the ones the person asks for never count */
export const COACH_SEARCHES_A_DAY = 10;

/** An answer as kept on screen and between opens: what it said, did and offered, and what a thumbs-down case needs. */
export interface Card {
  tier: Answer['tier']; model: string; said: string; earlier: CoachTurn[]; facts: string;
  /** `undoes`: this line took back that earlier change ("undo" in words), so its own Undo brings it back */
  did: { actionId: string; label: string; undone?: boolean; fresh?: boolean; undoes?: string; /** made on another phone (a restored talk): nothing to undo here */ gone?: true }[];
  offer?: Offer & { applied?: boolean };
  /** what a yes in words does together with the button */
  also?: string[];
  show?: Chart;
  /** a button to a page of the app */
  open?: Page;
  sources?: string[];
  /** what the answer looked up: the queries, the sources it named by their number in the text, and what it read (for a thumbs-down) */
  web?: { q: string[]; src: { n: number; url: string }[]; p?: Passage[]; lo?: number[] };
  /** the food database entries the answer read (for a thumbs-down) */
  fd?: string[];
  /** what the answer read in their records (for a thumbs-down) */
  lk?: string;
  more?: string; slips: Answer['slips']; retried: boolean; fellBack: boolean; usd: number; ms: number;
  lang?: 'en' | 'da';
  transient?: true;
  thumb?: 'up' | 'down';
  /** the Coach brought this up by itself (notice.ts), and which situation it is about */
  first?: string;
}
export interface Msg {
  id: string;
  /** `lead`: the home's line he tapped, opening the talk in the Coach's own words (DESIGN.md 9.4) */
  role: 'me' | 'co' | 'checkIn' | 'lead';
  text: string;
  at: number;
  a?: Card;
  transient?: true;
  /** somebody else wrote it on this phone (privacy.ts, `asGuest`) */
  guest?: true;
  waiting?: { offerId?: string; private?: true };
  /** where the photo they sent with it is kept on the phone */
  photo?: string;
}

/**
 * An answer's words as a screen draws them: without the "Did in the app" line (the rows below say it), without the "nothing
 * has changed yet" line once its Apply was tapped, and with each [n] tight on the word before it ("100 g[1].").
 */
export function cardText(m: Msg): string {
  const text = m.a?.did.length ? m.text.replace(/(?:^|\n\n)(?:Did in the app|Gjort i appen): [^\n]*$/, '') : m.text;
  return tightCites(m.a?.offer?.applied ? withoutOfferLine(text) : text);
}
export const tightCites = (text: string) => text.replace(/[ \t]+(\[\d{1,3}\])/g, '$1');

/** the same change, field by field (key order ignored): a different change of the same kind must not retire an offer (Codex, PR #144) */
export function same(x: unknown, y: unknown): boolean {
  const norm = (v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, w]) => [k, norm(w)])) : Array.isArray(v) ? v.map(norm) : v);
  return JSON.stringify(norm(x)) === JSON.stringify(norm(y));
}

/** the talk keeps its newest 80 messages */
const KEEP = 80;

export interface ChatOptions {
  engine: () => Engine;
  kept: Kept;
  ask: Ask;
  lang: () => 'en' | 'da';
  tz: () => string;
  now?: () => number;
  /** web search (search.ts): used only while `on()`, so a key added later works at once */
  search?: { searcher: Searcher; on: () => boolean };
  /** the food database: a food's figures come from here before any web search */
  foods?: FoodLookup;
  /** false: no AI to ask, so the phone answers what it can itself (local-log.ts). Left out: there is one. */
  hasKey?: () => boolean;
  /** a photo of theirs, read from where the screen put it; undefined when it is gone */
  readPhoto?: (where: string) => Promise<Photo | undefined>;
  /** messages dropped from the kept talk (the oldest past 80), so the screen drops them too and no button points at one (Codex, PR #144) */
  onPrune?: (ids: string[]) => void;
}

/** What a screen can show while an answer is on its way. */
export interface Live {
  /** the id the finished answer gets, for a screen that already draws it while it arrives */
  id?: string;
  onSay?: (say: string) => void;
  onSearch?: (query: string) => void;
  /** the message of theirs it answers (`mine`): the newest waiting one when left out */
  requestId?: string;
  /** it is said aloud (live-talk.ts): shorter, no lists */
  voice?: boolean;
  /** thought out in the background: other messages are answered meanwhile, and this answer joins the talk when it is there */
  aside?: AbortSignal;
  /** the live voice answered already: kept only when it changed or offered something, and the talk is left alone when it didn't. 'told': what was said is in the talk already */
  onlyIfDone?: true | 'told';
}
/** `cause`: what really went wrong, for tests and the exam; never shown */
export type Answered = { ok: true; msg: Msg; redraw: string[] } | { ok: false; error: string; cause?: string };
/** the Coach's place in the talk while it thinks in the background: whoever answers meanwhile knows it is coming */
const THINKING = '(You are working this one out in the background and it comes by itself: do not answer it here.)';
/** a question in form, and a request: "can you make it three days?" */
const ASKS_FOR = /^(?:(?:and|also|oh|og|okay|hey|so|men)[\s,]+)*(?:can|could|would|will|kan|kunne|vil) (?:you|we|du|vi)(?!\p{L})/iu;
export type Applied = { ok: true } | { ok: false; reason: string };

export function coachChat(o: ChatOptions) {
  const now = o.now ?? Date.now;
  let talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk());
  let msgs = o.kept.get<Msg[]>(CHAT_KEYS.msgs, []);
  /** the newest answer as built, with its fact sheet: More needs it, so More is offered only under the newest answer this session */
  let last: { id: string; answer: Answer } | null = null;
  // an answer that was still being thought out when the app closed never comes
  talk.convo = talk.convo.filter((t) => t.text !== THINKING);
  let busy = false, aside = 0;
  let activeAbort: AbortController | null = null;
  /** a message whose Undo, Apply or More is on its way: a second tap waits for the first (a double tap must never apply twice) */
  const working = new Set<string>();

  const persistMsgs = () => msgs.filter((m) => !m.transient);
  const keep = () => {
    const cut = msgs.length - KEEP;
    // older messages go to the history first (history.ts); if that can't be saved they stay, never lost
    if (cut > 0 && archive(o.kept, msgs.slice(0, cut).filter((m) => !m.transient))) { o.onPrune?.(msgs.slice(0, cut).map((m) => m.id)); msgs = msgs.slice(cut); }
    // the pages and food entries behind an answer (for a thumbs-down) stay on the 20 newest messages only: storage stays small
    msgs.slice(0, -20).forEach((m) => { if (m.a?.web?.p) delete m.a.web.p; if (m.a?.fd) delete m.a.fd; if (m.a?.lk) delete m.a.lk; });
    o.kept.put(CHAT_KEYS.talk, talk);
    o.kept.put(CHAT_KEYS.msgs, persistMsgs());
  };
  const card = (id: string) => msgs.find((x) => x.id === id)?.a;
  const month = () => new Date(now()).toISOString().slice(0, 7);
  const spend = (usd: number, n: number) => {
    const s = o.kept.get<{ m: string; usd: number; n: number }>(CHAT_KEYS.spend, { m: month(), usd: 0, n: 0 });
    const cur = s.m === month() ? s : { m: month(), usd: 0, n: 0 };
    o.kept.put(CHAT_KEYS.spend, { m: month(), usd: cur.usd + usd, n: cur.n + n });
  };
  /** this month's searches, and how many the Coach started itself today (its daily cap) */
  const day = () => new Date(now()).toISOString().slice(0, 10);
  const searches = () => {
    const s = o.kept.get<{ m: string; n: number; d: string; coach: number }>(CHAT_KEYS.searches, { m: '', n: 0, d: '', coach: 0 });
    return { month: s.m === month() ? s.n : 0, coachToday: s.d === day() ? s.coach : 0 };
  };
  const countSearch = (byCoach: boolean) => {
    const s = searches();
    o.kept.put(CHAT_KEYS.searches, { m: month(), n: s.month + 1, d: day(), coach: s.coachToday + (byCoach ? 1 : 0) });
  };
  /** runs one tap's work on a message unless another is still running on it */
  const once = async <R>(id: string, none: R, f: () => Promise<R>): Promise<R> => {
    if (working.has(id)) return none;
    working.add(id);
    try { return await f(); } finally { working.delete(id); }
  };

  const todayKey = () => {
    const e = o.engine();
    return dayKeyAt(now(), o.tz(), e.all('settings')[0]?.dayStartHour ?? 0);
  };

  /** An earlier change was taken back (or brought back) by another line: its own line shows it. Returns the messages it is on. */
  const markUndone = (actionId: string, undone: boolean): string[] => msgs.flatMap((m) => {
    const d = m.a?.did.find((x) => x.actionId === actionId);
    if (!d || !!d.undone === undone) return [];
    if (undone) d.undone = true; else delete d.undone;
    return [m.id];
  });
  const undoes = (p: Proposal) => (p.name === 'undo_last' || p.name === 'undo_set_log' ? { undoes: p.actionId } : {});

  /** a tap on a card, told to the Coach: it reads the talk, not the screen */
  const tapped = (en: string, da: string) => {
    const lt = talk.convo.at(-1);
    if (lt?.role === 'coach') lt.text += `\n\n(${o.lang() === 'da' ? da : en})`;
  };

  /** Undo one change an answer made: `undone`, `changed` when it was changed since (the newer change is kept, and the
   * screen says so: Codex, 13 Dec), `failed` when the save failed, or `none` (already undone, or not this card's). */
  const undoDetailed = (id: string, actionId: string): Promise<'undone' | 'changed' | 'failed' | 'none'> =>
    once(`${id}:undo:${actionId}`, 'none' as const, async () => {
      const d = card(id)?.did.find((x) => x.actionId === actionId);
      if (!d || d.undone) return 'none' as const;
      const r = await o.engine().undo(actionId, { source: 'coach' });
      if (r.status === 'conflict') return 'changed' as const;
      if (r.status !== 'saved') return 'failed' as const;
      d.undone = true;
      if (d.undoes) markUndone(d.undoes, false);
      tapped(`The person tapped Undo: ${d.label}.`, `Personen trykkede Fortryd: ${d.label}.`);
      refreshMemoryContext(talk, o.engine(), todayKey());
      keep();
      return 'undone' as const;
    });

  const applyDetailed = (id: string): Promise<Applied> =>
    once(`${id}:apply`, { ok: false as const, reason: '' }, async () => {
      const a = card(id);
      if (!a?.offer || a.offer.applied) return { ok: false as const, reason: '' };
      const e = o.engine();
      const lang = o.lang();
      const c = check(a.offer.proposal, 'command', {
        records: e.allRecords(), now: now(), tz: o.tz(), lang,
        workoutDeadline: a.offer.workoutScope?.deadlineAt,
      });
      const r = c.ok
        ? await apply(e, c, a.offer.id, { now: now(), tz: o.tz(), lang }, a.offer)
        : { failed: c.reason };
      if (!('did' in r)) return { ok: false as const, reason: r.failed };
      a.offer.applied = true;
      a.did.push({ actionId: r.did.actionId, label: r.did.label, fresh: true, ...undoes(a.offer.proposal) });
      if ('actionId' in a.offer.proposal) markUndone(a.offer.proposal.actionId, true);
      // matched by the offer itself, not by `last` (which a reload clears): a later "yes" must never apply it twice (Codex, PR #144)
      const newest = talk.pending.some((x) => x.id === a.offer!.id);
      if (newest) talk.pending = [];
      // a button higher up is the last thing done too: "no, 89" after it means that entry, not the water logged in between (Codex, 24 Dec)
      talk.lastDid = [a.offer.proposal.name];
      talk.lastActions = [r.did.actionId];
      const which = newest ? '' : `: ${r.did.label}`;
      tapped(`The person tapped Apply${which}.`, `Personen trykkede Anvend${which}.`);
      refreshMemoryContext(talk, e, todayKey());
      keep();
      return { ok: true as const };
    });

  const noticed = () => o.kept.get<Noticed>(CHAT_KEYS.noticed, { told: {}, cold: {} });
  /** What the Coach brought up on an earlier day and nobody answered goes, so the talk never fills up with its questions. */
  const unanswered = () => { const was = noticed(), tail = msgs.at(-1); return !busy && tail?.a?.first && tail.id === was.msg && was.day !== todayKey() && !tail.a.offer?.applied ? tail : undefined; };
  const dropUnanswered = () => {
    const was = noticed(), tail = unanswered();
    if (!tail) return;
    msgs = msgs.slice(0, -1);
    if (talk.convo.at(-1)?.text === tail.text) talk.convo = talk.convo.slice(0, -1);
    talk.pending = [];
    keep();
    o.kept.put(CHAT_KEYS.noticed, leftAlone(was, todayKey()));
    o.onPrune?.([tail.id]);
  };
  /** The Coach's own first words of the day, with a button when the app can do it. Not in a workout, not in a talk that is going on. */
  const speakFirst = (): Msg | null => {
    const e = o.engine(), today = todayKey(), tail = msgs.at(-1), was = noticed();
    if (talk.guest || busy || tail?.waiting || was.day === today || e.all('settings')[0]?.coachFirst === 'off') return null;
    // a question of an answer from a moment ago is still on the table, a button of it a while longer
    if (tail && now() - tail.at < (talk.pending.length || talk.askedAmount ? 6 : 0.5) * 3_600_000) return null;
    const lang = o.lang(), env = { today, now: now(), tz: o.tz(), lang };
    let records = e.allRecords();
    const made = (steps: PlanStep[]) => { const x = planSteps(records, steps, env); return 'ops' in x ? x : undefined; };
    // without the AI a question of its own would lead nowhere: only what the phone can do or say by itself
    const dayOf = (at: number) => dayKeyAt(at, env.tz, e.all('settings')[0]?.dayStartHour ?? 0), said = msgs.slice(-40).flatMap((m) => (m.role === 'me' ? [{ day: dayOf(m.at), text: m.text }] : []));
    const all = notices(records, env, (steps) => !!made(steps), said).filter((n) => !o.hasKey || o.hasKey() || n.steps || !n.text.includes('?'));
    const { kept, notice } = pickNotice(all, was, today);
    if (!notice) { o.kept.put(CHAT_KEYS.noticed, kept); return null; }
    // said now, so kept now: a button under it counts from there
    if (notice.trial) { const { id, set } = notice.trial; records = records.map((r) => (r.id === id && r.kind === 'coachItem' ? { ...r, trial: set } : r)); void e.commit({ id: newId(), type: 'coach.trial', label: 'Looked at whether it worked', source: 'system', ops: [{ op: 'update', id, set: { trial: set } }] }); }
    const ops = notice.steps && made(notice.steps), offer = ops && { id: newId(), label: ops.label, proposal: { name: 'change_plan' as const, steps: notice.steps!, stamp: planStamp(records, ops.ops) } };
    const m: Msg = { id: newId('c'), role: 'co', text: notice.text, at: now(), a: { tier: 'quick', model: 'on-device', said: '', earlier: [], facts: '', did: [], ...(offer ? { offer } : {}), slips: [], retried: false, fellBack: false, usd: 0, ms: 0, lang, first: notice.id } };
    last = null;
    refreshMemoryContext(talk, e, today);
    talk.lastDid = []; delete talk.lastActions; delete talk.askedAmount; delete talk.openPortion;
    talk.pending = offer ? [offer] : []; delete talk.movedOn;
    talk.convo = [...talk.convo, { role: 'coach' as const, text: m.text }].slice(-24);
    msgs.push(m);
    keep();
    o.kept.put(CHAT_KEYS.noticed, { ...kept, msg: m.id });
    return m;
  };

  /** the photo that came with this message, or with one of the last before it: never one of the owner's for a guest, or the other way round, and a private one only with its own message */
  const inFront = async (): Promise<(Photo & { fresh: boolean }) | undefined> => {
    const mine = msgs.filter((m) => m.role === 'me').slice(-PHOTO_MESSAGES), cur = mine.at(-1), m = [...mine].reverse().find((x) => x.photo && (x === cur || (!!x.guest === !!cur!.guest && (!!x.guest || !x.transient)))), photo = m && (await o.readPhoto?.(m.photo!));
    return photo && { ...photo, fresh: !msgs.slice(msgs.indexOf(m) + 1).some((x) => x.role === 'co') };
  };

  const copy = (t: Talk): Talk => JSON.parse(JSON.stringify(t)) as Talk;
  /** a background answer takes the place that was kept for it (or the end, when a forgotten note cleared the talk meanwhile) */
  const rejoin = (open: Talk, on: Talk, place: CoachTurn[], ok: boolean) => {
    const turns = ok && !on.guest ? on.convo.slice(-2) : [], at = open.convo.indexOf(place[0]);
    open.convo = at < 0 ? [...open.convo, ...turns] : open.convo.flatMap((t) => (t === place[0] ? turns : t === place[1] ? [] : [t]));
    if (!turns.length) return;
    if (on.lastDid.length) { open.lastDid = on.lastDid; open.lastActions = on.lastActions; }
    if (on.sources) open.sources = on.sources;
    if (on.webRead) open.webRead = true;
  };

  const runAnswer = async (
    text: string,
    onTier?: (tier: Tier, model: string) => void,
    opts: { forceTier?: Tier } & Live = {},
  ): Promise<Answered> => {
    const controller = new AbortController();
    // in the background it works on a copy, so nothing said meanwhile is lost or waits; its place is kept in the open talk
    const open = talk, place: CoachTurn[] = [{ role: 'person', text }, { role: 'coach', text: THINKING }];
    if (opts.aside) { aside++; opts.aside.addEventListener('abort', () => controller.abort()); if (opts.aside.aborted) controller.abort(); } else { busy = true; activeAbort = controller; }
    let on = opts.aside || opts.onlyIfDone ? copy(open) : open;
    // it only writes something down: never the plan's own model
    if (opts.onlyIfDone) on.history = [];
    if (opts.onlyIfDone === 'told') on.convo = on.convo.filter((t) => t.role === 'coach' || !text.includes(t.text));
    if (opts.aside) { open.movedOn = true; open.convo = [...open.convo, ...place]; open.history = [...open.history, 'big' as const].slice(-24); }
    const earlier = talk.convo.slice();
    const offered = talk.pending.slice();
    const lang = o.lang();
    const pendingMe = opts.requestId
      ? msgs.find((x) => x.id === opts.requestId && x.role === 'me')
      : [...msgs].reverse().find((x) => x.role === 'me' && x.waiting);
    const requestId = opts.requestId ?? pendingMe?.id ?? newId('req');
    let r: Awaited<ReturnType<typeof send>>, cause: string | undefined;
    try {
      const photo = await inFront();
      const run = () => send(o.engine(), on, text, {
        ask: o.ask, now: now(), tz: o.tz(), lang, onTier,
        requestId, signal: controller.signal,
        ...(opts.voice ? { voice: true } : {}),
        ...(opts.onlyIfDone === 'told' ? { told: true } : {}),
        ...(o.hasKey && !o.hasKey() ? { noKey: true } : {}),
        ...(opts.forceTier ? { forceTier: opts.forceTier } : {}),
        ...(opts.onSay ? { onSay: opts.onSay } : {}),
        ...(o.search?.on() ? { search: { searcher: o.search.searcher, coachLeft: () => Math.max(0, COACH_SEARCHES_A_DAY - searches().coachToday), onSearch: (q: string, by: 'person' | 'coach') => { countSearch(by === 'coach'); opts.onSearch?.(q); } } } : {}),
        ...(o.foods ? { foods: o.foods } : {}),
        ...(photo ? { photo } : {}),
        // everything the two of them ever said, for "what did you say about creatine?"; not this message, nor private ones
        talks: () => everything(o.kept, msgs.filter((m) => !m.transient && m.id !== requestId)),
      });
      const notes = on.memoryContext;
      r = await run();
      // a note was corrected while it thought: once more, with the notes as they are now
      if (!r.ok && opts.aside && !controller.signal.aborted && on.memoryContext !== notes) { spend(r.usd, 0); on = copy({ ...open, convo: open.convo.filter((t) => !place.includes(t)) }); r = await run(); }
    } catch (x) {
      cause = String((x as Error)?.stack ?? x);
      r = { ok: false, error: lang === 'da' ? 'Noget gik galt. Prøv igen.' : 'Something went wrong. Try again.', usd: 0 };
    } finally {
      if (opts.aside) aside--; else { busy = false; if (activeAbort === controller) activeAbort = null; }
    }
    // what he said while it was thinking came before this offer
    const news = on.pending.filter((x) => !offered.some((y) => y.id === x.id));
    if (opts.aside) { rejoin(open, on, place, r.ok); if (r.ok && !on.guest && news.length) { open.pending = news; delete open.movedOn; } }
    if (!r.ok) {
      if (opts.onlyIfDone) msgs = msgs.filter((x) => x !== pendingMe);
      if (pendingMe?.waiting) { delete pendingMe.waiting; keep(); }
      spend(r.usd, 0);
      return { ok: false, error: r.error, ...(cause ? { cause } : {}) };
    }
    if (pendingMe?.waiting) delete pendingMe.waiting;
    const a = r.answer;
    spend(a.usd, 1);
    const m: Msg = {
      id: opts.id ?? newId('c'), role: 'co', text: a.shown.text, at: now(),
      ...(a.transient ? { transient: true as const } : {}),
      a: {
        tier: a.tier, model: a.model, said: a.transient ? retainedWithdrawalText(text) : text,
        earlier: a.transient ? [] : earlier, facts: a.transient ? '' : renderFacts(a.sheet),
        did: a.shown.did.map((d) => ({ actionId: d.actionId, label: d.label, ...undoes(d.proposal) })),
        ...(a.shown.offers[0] ? { offer: a.shown.offers[0] } : {}),
        ...(a.shown.also ? { also: a.shown.also.map((x) => x.label) } : {}),
        ...(a.shown.show ? { show: a.shown.show } : {}),
        ...(a.shown.open ? { open: a.shown.open } : {}),
        ...(a.shown.sources?.length ? { sources: a.shown.sources.map((s) => s.topic) } : {}),
        ...(a.web ? { web: { q: a.web.queries, src: a.web.sources.map((p) => ({ n: p.n, url: p.url })), ...(a.transient ? {} : { p: a.web.passages }), ...(a.web.leftOut.length ? { lo: a.web.leftOut } : {}) } } : {}),
        ...(a.foods?.length && !a.transient ? { fd: a.foods } : {}),
        ...(a.looked && !a.transient ? { lk: a.looked } : {}),
        ...(a.lang ? { lang: a.lang } : {}),
        ...(a.transient ? { transient: true as const } : {}),
        slips: a.slips, retried: a.retried, fellBack: a.fellBack, usd: a.usd, ms: a.ms,
      },
    };
    if (opts.onlyIfDone && !m.a!.did.length && !m.a!.offer) {
      msgs = msgs.filter((x) => x !== pendingMe);
      keep();
      return { ok: true, msg: m, redraw: [] };
    }
    if (opts.onlyIfDone) { if (opts.onlyIfDone === 'told') on.convo = on.convo.slice(-1); const since = open.pending.filter((x) => !offered.some((y) => y.id === x.id)); rejoin(open, on, [], !a.transient); open.pending = [...on.pending, ...since]; if (news.length) delete open.movedOn; else if (!since.length) open.movedOn = true; }
    const redraw = new Set<string>();
    if (last) redraw.add(last.id); // its More button goes
    last = a.transient ? null : { id: m.id, answer: a };
    if (a.transient && pendingMe) pendingMe.transient = true;
    for (const d of m.a!.did) if (d.undoes) for (const id of markUndone(d.undoes, true)) redraw.add(id);
    msgs.push(m);
    keep();
    // an offer the person accepted in words is done: retire its Apply button so a tap can't apply it twice (Codex, PR #144)
    for (const off of offered) {
      if (!a.shown.did.some((d) => same(d.proposal, off.proposal))) continue;
      const held = msgs.find((x) => x.a?.offer?.id === off.id);
      if (held?.a?.offer && !held.a.offer.applied) { held.a.offer.applied = true; keep(); redraw.add(held.id); }
    }
    return { ok: true, msg: m, redraw: [...redraw].filter((id) => id !== m.id) };
  };

  return {
    get msgs(): readonly Msg[] { return msgs; },
    /** an answer is on its way: a new message waits, and the talk can't be cleared under it (Codex, PR #144) */
    get busy() { return busy; },
    get guest() { return !!talk.guest; },
    canMore: (id: string) => last?.id === id && !card(id)?.more && !card(id)?.transient && card(id)?.model !== 'on-device',
    /** Never on an on-device reply or one that changed data: asking again would act again (a second water, a second set). */
    canThinkDeeper: (id: string) => {
      const c = card(id);
      return !!c && !!c.said && !c.transient && c.model !== 'on-device' && !c.did.length && (c.fellBack || c.tier !== 'big');
    },

    /** Whether this message can be answered locally on-device with no API key (food, water, weight, sport, a set, start or move a workout, undo). */
    canAnswerLocally(text: string): boolean {
      const e = o.engine();
      const lang = turnLanguage(text, o.lang(), talk.convo);
      return !!localCoachReply(e, talk, text, now(), lang, { today: todayKey(), tz: o.tz(), noKey: !!o.hasKey && !o.hasKey() });
    },

    /** Whether this message goes to the strongest model, which takes a while: the live voice lets it run in the background. */
    thinksLong(text: string): boolean {
      if (talk.guest || accepts(text) || privateTurn(text) || localCoachReply(o.engine(), talk, text, now(), turnLanguage(text, o.lang(), talk.convo), { today: todayKey(), tz: o.tz() })) return false;
      const by = (history: Tier[]) => route(text, { history, untrusted: talk.untrusted }) === 'big';
      // while a plan is being thought out, a question is one of its own; "make it three days a week", also as "can you …?", is about the plan, whatever was logged in between
      return aside > 0 ? by([]) || ((!text.includes('?') || ASKS_FOR.test(text)) && by(['big'])) : by(talk.history);
    },

    /** What the two of them said last, oldest first, and what still waits for a yes: a live voice starts where the talk was. */
    lastSaid: () => ({ turns: talk.guest ? [] : talk.convo.filter((t) => t.text !== THINKING).map(({ role, text }) => ({ role, text })), at: msgs.at(-1)?.at, waiting: talk.guest ? [] : talk.pending.map((x) => x.label), thinking: aside > 0 }),

    /** how many of the things that wait these words of the voice surely ask for */
    asksFor: (text: string) => askedAbout(talk.pending, text, [...talk.convo].reverse().find((t) => t.role === 'coach')?.text).length,

    /** What was said aloud without the Coach's brain ("morning" and "what's next?"): in the talk and its history like the rest. `had`: what waited for a yes when it was said; what was offered since is untouched. */
    spoken(lines: readonly { who: 'me' | 'coach'; text: string }[], had: readonly string[] = talk.pending.map((x) => x.label)): void {
      // the reply to something off the record may come later than the answer to it
      const from = [...msgs].reverse().find((m) => m.role === 'me')?.transient ? lines.findIndex((l) => l.who === 'me') : 0;
      const said = from < 0 ? [] : onRecord(lines.slice(from).filter((l) => l.text.trim()));
      if (!said.length || talk.guest) return;
      const clock = wallClock(now(), o.tz()), written = `${dated(todayKey())}, ${[clock.h, clock.min].map((x) => String(x).padStart(2, '0')).join(':')}`;
      for (const l of said) {
        talk.convo = [...talk.convo, l.who === 'me' ? { role: 'person', text: l.text.trim(), written } : { role: 'coach', text: l.text.trim(), aloud: true }];
        msgs.push({ id: newId(l.who === 'me' ? 'm' : 'c'), role: l.who === 'me' ? 'me' : 'co', text: l.text.trim(), at: now() });
      }
      // what waited stays until it is turned down: which question a yes is to, is judged when it comes (local-log.ts, localYesNo)
      if (said.some((l) => l.who === 'me') && talk.pending.every((x) => had.includes(x.label))) talk.movedOn = true;
      const refused = said.some((l) => l.who === 'me' && !accepts(l.text) && REFUSES.test(l.text));
      talk.pending = stillWaits(talk.pending.filter((x) => !refused || !had.includes(x.label)), talk.convo);
      delete talk.askedAmount; delete talk.openPortion;
      last = null;
      keep();
    },

    /** Cancel an in-flight model call. */
    abort() { activeAbort?.abort(); },

    /** the person's message, kept before the answer comes */
    mine(text: string, photo?: string): Msg {
      const isPrivate = privateTurn(text);
      const isGuest = asGuest(text, talk.guest);
      const acceptedOffer = talk.pending.length === 1 && accepts(text) ? talk.pending[0].id : undefined;
      const me: Msg = {
        id: newId('m'), role: 'me', text, at: now(), ...(photo ? { photo } : {}),
        ...(isPrivate || isGuest ? { transient: true as const } : {}), ...(isGuest ? { guest: true as const } : {}),
        waiting: { ...(acceptedOffer ? { offerId: acceptedOffer } : {}), ...(isPrivate ? { private: true as const } : {}) },
      };
      msgs.push(me); keep();
      return me;
    },

    /**
     * The Coach's answer to `text` (send.ts: route → brain → checks → actions with Undo). `redraw` lists earlier answers
     * that changed: the one that loses its More button, and any whose Apply the person accepted in words.
     */
    answer(text: string, onTier?: (tier: Tier, model: string) => void, live: Live = {}): Promise<Answered> {
      return runAnswer(text, onTier, live);
    },

    /**
     * Re-run the question behind an earlier answer on the `big` tier (Opus high effort). Only ever runs when the person
     * explicitly taps "Think deeper", never automatically.
     */
    async thinkDeeper(id: string, onTier?: (tier: Tier, model: string) => void): Promise<Answered> {
      if (busy) return { ok: false, error: o.lang() === 'da' ? 'Vent på svaret først.' : 'Wait for the answer first.' };
      const c = card(id);
      if (!c || !c.said || c.transient) return { ok: false, error: '' };
      return runAnswer(c.said, onTier, { forceTier: 'big', requestId: newId('deep') });
    },

    /** Undo one change an answer made. True when it was taken back. */
    async undo(id: string, actionId: string): Promise<boolean> {
      return (await undoDetailed(id, actionId)) === 'undone';
    },
    undoDetailed,

    /** The answer's Apply button: checked again against the data as it is now, then made with Undo. True when it was made. */
    async apply(id: string): Promise<boolean> {
      const res = await applyDetailed(id);
      return res.ok;
    },

    /** Same as `apply`, also returning the human/diagnostic reason if the offer became stale or could not run. */
    applyDetailed,

    /** "More" under the newest answer: the same brain and the same fact sheet (send.ts `more`). */
    more(id: string, voice?: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
      return once(`${id}:more`, { ok: false as const, error: '' }, async () => {
        const a = card(id);
        if (!a || !last || last.id !== id || a.more) return { ok: false as const, error: '' };
        const x = await more(talk, last.answer, {
          ask: o.ask, lang: last.answer.lang ?? o.lang(), ...(voice ? { voice } : {}),
          current: { engine: o.engine(), now: now(), tz: o.tz() },
        });
        spend(x.usd, 0);
        if (!x.reply) return { ok: false as const, error: x.error ?? '' };
        a.more = x.reply.say; keep();
        return { ok: true as const };
      });
    },

    /** Opening an idle talk: a check-in they agreed to comes first; else the one thing worth bringing up today (notice.ts). Returns the added message, or null. */
    async checkInOnOpen(): Promise<Msg | null> {
      dropUnanswered();
      const idle = () => !talk.guest && !busy && !msgs.at(-1)?.waiting && !talk.pending.length && !talk.askedAmount;
      if (!idle()) return speakFirst();
      const e = o.engine();
      let added: Msg | null = null;
      await takeDueCheckIn(e, now(), (item) => {
        if (!idle()) return false;
        if (msgs.some((m) => m.id === item.id)) return true;
        refreshMemoryContext(talk, e, todayKey());
        const question: Msg = { id: item.id, role: 'checkIn', text: item.text, at: now() };
        last = null;
        talk.lastDid = [];
        delete talk.lastActions;
        talk.convo = [...talk.convo, { role: 'coach' as const, text: item.text }].slice(-24);
        msgs.push(question);
        keep();
        added = question;
        return true;
      });
      return added ?? speakFirst();
    },

    /**
     * The home's line, tapped: it becomes the talk's next message, in the Coach's voice, so a reply like "why?" has
     * something to answer (it goes into the conversation the brain sees, as a check-in does). Nothing while an answer is
     * on its way or in a guest talk, and not twice in a row.
     */
    lead(text: string): Msg | null {
      const t = text.trim();
      if (!t || talk.guest || busy) return null;
      const tail = msgs.at(-1);
      if (tail?.role === 'lead' && tail.text === t) return null;
      const m: Msg = { id: newId('lead'), role: 'lead', text: t, at: now() };
      last = null;
      talk.lastDid = [];
        delete talk.lastActions;
      talk.convo = [...talk.convo, { role: 'coach' as const, text: t }].slice(-24);
      msgs.push(m);
      keep();
      return m;
    },

    /** Drop any check-in bubble whose permission was revoked or whose source memory expired/changed. */
    visibleMsgs(): Msg[] {
      const e = o.engine();
      const records = e.allRecords();
      const t = now(), gone = unanswered();
      return msgs.filter((m) => {
        if (m.role !== 'checkIn') return m !== gone;
        const item = e.get<'coachItem'>(m.id);
        return !!item && hasCheckInPermission(item, records, t);
      });
    },

    /** Recover any action receipts committed just before an app crash or close, so receipts appear with Undo and offers can't double-apply. */
    async recoverPending(): Promise<Msg[]> {
      // an answer still running in this app (the Coach closed and opened again meanwhile) stores its own result: leave its
      // waiting mark alone, or a crash after its writes but before its answer would lose the receipt (Codex, 13 Dec)
      if (talk.guest || busy || aside) return [];
      const e = o.engine();
      const added: Msg[] = [];
      let changed = false;
      const lang = o.lang();
      const da = lang === 'da';
      // 1. Interrupted message whose engine writes already committed (the whole action log is read only then)
      const interrupted = msgs.at(-1);
      if (interrupted?.role === 'me' && interrupted.waiting) {
        const offerId = interrupted.waiting.offerId;
        const matches = (await e.allActions()).filter((a) => a.source === 'coach' && (a.id.startsWith(`${interrupted.id}.action.`) || (offerId && a.id === offerId)));
        const did: Card['did'] = [];
        for (const a of matches) {
          const verified = await savedReceipt(e, a.id);
          if (verified && 'did' in verified && !msgs.some((row) => row.a?.did.some((d) => d.actionId === verified.did.actionId))) {
            did.push({ actionId: verified.did.actionId, label: verified.did.label });
          }
        }
        delete interrupted.waiting;
        changed = true;
        if (did.length) {
          const rec: Msg = {
            id: `verified.${did[0].actionId}`, role: 'co', at: now(),
            text: da ? 'Her er din gemte kvittering.' : 'Here is your saved receipt.',
            a: { tier: 'quick', model: 'on-device', said: '', earlier: [], facts: '', did, slips: [], retried: false, fellBack: false, usd: 0, ms: 0, lang },
          };
          msgs.push(rec);
          added.push(rec);
          // "no, 250 ml" is about this change now, not the one before it
          if (talk.repliedTo !== interrupted.id) {
            talk.convo = [...talk.convo, { role: 'person', text: interrupted.text }, { role: 'coach', text: did.map((d) => d.label).join('; ') }];
            talk.pending = [];
            talk.lastDid = matches.filter((a) => did.some((d) => d.actionId === a.id)).map((a) => a.type.replace(/^coach\./u, '') as Proposal['name']);
            talk.lastActions = did.map((d) => d.actionId);
            delete talk.askedAmount;
          }
        }
      }
      // 2. Offer whose Apply committed to DB right before the screen closed
      for (const m of msgs) {
        const offer = m.a?.offer;
        if (!offer || offer.applied) continue;
        const verified = await savedReceipt(e, offer.id);
        if (verified && 'did' in verified) {
          offer.applied = true;
          if (!m.a!.did.some((d) => d.actionId === verified.did.actionId)) {
            m.a!.did.push({ actionId: verified.did.actionId, label: verified.did.label });
          }
          if (talk.pending.some((x) => x.id === offer.id)) {
            talk.pending = [];
            talk.lastDid = [offer.proposal.name];
            talk.lastActions = [offer.id];
          }
          changed = true;
        }
      }
      if (changed) keep();
      return added;
    },

    /** A thumb on an answer, with the whole turn kept for the exam (feedback.ts). A second rating replaces the first. */
    rate(id: string, thumb: 'up' | 'down', note?: string) {
      const m = msgs.find((x) => x.id === id);
      const a = m?.a;
      if (!m || !a || a.transient) return;
      a.thumb = thumb; keep();
      const r: Rating = { id: m.id, at: m.at, thumb, ...(note ? { note } : {}), lang: o.lang(), tier: a.tier, model: a.model, earlier: a.earlier, said: a.said, answer: m.text,
        did: a.did.map((d) => d.label), offered: a.offer ? [a.offer.label] : [], ...(a.more ? { more: a.more } : {}), slips: a.slips, retried: a.retried, fellBack: a.fellBack, facts: a.facts, usd: a.usd, ms: a.ms,
        ...(a.web?.p ? { web: { queries: a.web.q, passages: a.web.p } } : {}), ...(a.fd?.length ? { foods: a.fd } : {}), ...(a.lk ? { looked: a.lk } : {}) };
      o.kept.put(FEEDBACK_KEY, rate(o.kept.get<Rating[]>(FEEDBACK_KEY, []), r));
    },

    /** The kept talk was changed from outside (a backup came in): the open one is read again, else its next save would write over it. */
    reread(): void {
      if (busy || aside) return; // a message of his is kept already, so the backup left this talk alone
      talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk());
      msgs = [...o.kept.get<Msg[]>(CHAT_KEYS.msgs, []), ...msgs.filter((m) => m.transient)];
      last = null;
    },

    /** A new conversation. False while an answer is on its way: it would land, and could act, in the new talk. */
    reset(): boolean {
      if (busy || aside) return false;
      if (!archive(o.kept, persistMsgs())) return false; // could not be kept first: nothing is cleared
      talk = newTalk(); msgs = []; last = null; keep();
      return true;
    },

    /** what Settings shows: this month's spend and the ratings not yet sent */
    summary() {
      const s = o.kept.get<{ m: string; usd: number; n: number }>(CHAT_KEYS.spend, { m: month(), usd: 0, n: 0 });
      const ratings = o.kept.get<Rating[]>(FEEDBACK_KEY, []);
      const sent = o.kept.get<number>(CHAT_KEYS.sent, 0);
      return {
        usd: s.m === month() ? s.usd : 0, answers: s.m === month() ? s.n : 0,
        searches: searches().month,
        ratings, down: ratings.filter((r) => r.thumb === 'down').length, unsent: ratings.filter((r) => r.at > sent).length,
      };
    },
    /** the ratings in `list` went out in a file */
    markSent(list: Rating[]) { if (list.length) o.kept.put(CHAT_KEYS.sent, Math.max(...list.map((r) => r.at))); },
  };
}
export type CoachChat = ReturnType<typeof coachChat>;
