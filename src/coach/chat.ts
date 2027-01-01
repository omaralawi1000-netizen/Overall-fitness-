/**
 * One conversation with the Coach as a screen holds it (docs/coach/IN-APP.md): the messages on screen, the talk the model
 * sees, Undo, Apply, More, Think deeper, due check-ins, receipt recovery, thumbs and the month's spend. Shared between the
 * web page (src/app/coach.ts) and the phone app (src/native/coach/); each screen only draws it. Storage, the engine, the
 * model call and the language are passed in, so it runs in the browser, on the phone and in tests.
 */
import type { Engine } from '../engine/engine';
import { settled } from '../engine/phone';
import { dayKeyAt } from '../engine/time';
import type { Plan } from '../engine/model';
import { heldWords } from '../engine/units';
import { after } from '../engine/week';
import { newId } from '../engine/util';
import { apply, check, savedReceipt, startsOne, type Proposal } from './actions';
import { planStamp, planSteps } from './change-plan';
import { leftAlone, notices, pickNotice, type Noticed } from './notice';
import { type Mark, QUESTIONS, type Topic } from './first-questions';
import { isEmpty, metAfter, nextQuestion, toAsk } from './first-talk';
import { became, closing, plain, type TalkCard, weekDays, whyThis } from './first-week';
import type { DayEvent } from '../engine/phone';
import { near, onlyAlarm, readCalendar, setsReminder } from './in-app-day';
import { asksDay, looksIn } from './local-day';
import type { Env, PlanStep } from './plan-words';
import { asksWhichMeal } from './meant-food';
import { asksWhichSet } from './meant-sets';
import { choicesIn } from './words';
import type { Page } from './app-guide';
import { PHOTO_MESSAGES, type Photo } from './photo';
import { hasCheckInPermission, retainedWithdrawalText, takeDueCheckIn } from './check-in';
import { accepts, withoutOfferLine, type Chart, type CoachTurn, type Offer } from './coach';
import { renderFacts } from './facts';
import { archive, everything } from './history';
import { FEEDBACK_KEY, rate, type Rating } from './feedback';
import { turnLanguage } from './language';
import { asGuest, privateTurn } from './privacy';
import type { Tier } from './route';
import { FOOD_HELPER } from './brains';
import { undoesLine } from './local-log';
import { onlyRaw, quickQuestion, weighedRaw, type QuickAsk } from './quick-log';
import { weighedAs } from './unread';
import { ate, localCoachReply, more, newTalk, onlyLogs, refreshMemoryContext, send, setsRight, type Answer, type Ask, type Talk } from './send';
import type { FoodLookup } from './food-lookup';
import type { Passage, Searcher } from './search';
import { byText } from '../engine/util';

/** Small saved values: the web page's localStorage, the phone's own key-value store. Reads never throw. */
export interface Kept { get<T>(k: string, d: T): T; put(k: string, v: unknown): void }

export const CHAT_KEYS = { talk: 'a2:coach.talk', msgs: 'a2:coach.msgs', spend: 'a2:coach.spend', sent: 'a2:coach.exported', searches: 'a2:coach.searches', noticed: 'a2:coach.noticed' } as const;

/** searches the Coach may start on its own a day (docs/coach/MODELS-AND-SEARCH.md §4); the ones the person asks for never count */
export const COACH_SEARCHES_A_DAY = 10;

/** The same foods weighed the other way round, one tap away: what to log instead, what it was, and when it was eaten. */
export interface Swap { to: 'raw' | 'cooked'; p: Proposal; back: Proposal; at: number; /** the foods it is about, when it isn't all of them */ only?: string }

/** An answer as kept on screen and between opens: what it said, did and offered, and what a thumbs-down case needs. */
export interface Card {
  tier: Answer['tier']; model: string; said: string; earlier: CoachTurn[]; facts: string;
  /** `undoes`: this line took back that earlier change ("undo" in words), so its own Undo brings it back */
  did: { actionId: string; label: string; undone?: boolean; fresh?: boolean; undoes?: string; /** made on another phone (a restored talk): nothing to undo here */ gone?: true; /** the answer to a question of the first talk, kept: they just said it, so no line about it ("undo" still takes it back) */ quiet?: true; swap?: Swap }[];
  offer?: Offer & { applied?: boolean };
  /** meals to pick from; the one tapped becomes `offer` */
  meals?: Offer[];
  show?: Chart;
  /** the question of the first talk it asks: the screen draws its answers to tap (`picks`) */
  ask?: Mark;
  /** a week, or all the first talk led to, drawn as rows; the text holds the same in words */
  talk?: TalkCard;
  /** a button to a page of the app */
  open?: Page | 'phone' | 'clock';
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
  /** a food line that couldn't be read yet (no internet, Claude busy): logged by itself as soon as it can be (`catchUp`) */
  later?: true;
  /** it got no answer: why, for as long as it stands there with Try again */
  failed?: string;
  /** where the photo they sent with it is kept on the phone */
  photo?: string;
}

/** The meals they can still pick from: none while one of them stands logged. */
export const mealsOf = (a: Card): Offer[] => (a.did.some((d) => !d.undone) ? [] : a.meals ?? []);

/**
 * An answer's words as a screen draws them: without the "Did in the app" line (the rows below say it), without the "nothing
 * has changed yet" line once its Apply was tapped, and with each [n] tight on the word before it ("100 g[1].").
 */
export function cardText(m: Msg): string {
  if (m.a?.talk?.lead) return m.a.talk.lead;
  const text = m.a?.did.length ? m.text.replace(/(?:^|\n\n)(?:Did in the app|Gjort i appen): [^\n]*$/, '') : m.text;
  return tightCites(m.a?.offer?.applied ? withoutOfferLine(text) : text);
}
export const tightCites = (text: string) => text.replace(/[ \t]+(\[\d{1,3}\])/g, '$1');

/** the same change, field by field (key order ignored): a different change of the same kind must not retire an offer (Codex, PR #144) */
export function same(x: unknown, y: unknown): boolean {
  const norm = (v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => byText(a, b)).map(([k, w]) => [k, norm(w)])) : Array.isArray(v) ? v.map(norm) : v);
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
  /** the silent food helper (quick-log.ts); without one the Coach reads every line the phone can't */
  quick?: QuickAsk;
  /** false: no AI to ask, so the phone answers what it can itself (local-log.ts). Left out: there is one. */
  hasKey?: () => boolean;
  /** the page behind the talk, in words */
  screen?: () => string;
  /** a photo of theirs, read from where the screen put it; undefined when it is gone */
  readPhoto?: (where: string) => Promise<Photo | undefined>;
  /** the phone's notifications, for a reminder: may Aven send them now, and Android's own question. Left out: nothing is known, and nothing is said about it. */
  notify?: { may: () => Promise<boolean>; ask: () => Promise<boolean> };
  /** messages dropped from the kept talk (the oldest past 80), so the screen drops them too and no button points at one (Codex, PR #144) */
  onPrune?: (ids: string[]) => void;
}

/** What a screen can show while an answer is on its way. */
export interface Live {
  /** the id the finished answer gets, for a screen that already draws it while it arrives */
  id?: string;
  /** the message this answers, when another one may stand below it by now */
  of?: string;
  onSay?: (say: string) => void;
  onSearch?: (query: string) => void;
  /** the foods of a line in his own words, there at once while the line is being read */
  onFoods?: (said: string[]) => void;
}
/** `cause`: what really went wrong, for tests and the exam; never shown */
export type Answered = { ok: true; msg: Msg; redraw: string[] } | { ok: false; error: string; cause?: string; /** kept, and logged once there is internet */ later?: true };
export type Applied = { ok: true } | { ok: false; reason: string };

/** What the talk knows about the newest thing he said: what "undo", "no, 300 g", "yes" and "350" are about. */
const NEWEST = ['pending', 'lastDid', 'lastActions', 'askedAmount', 'openPortion', 'openPick', 'lastLoggedSet', 'windowSet', 'lastMove'] as const;
/** it may tell of a set: a number, "the first one", "got", "did" */
const SET_TOLD = /\d|(?<!\p{L})(?:sets?|reps?|did|done|got|first|second|last|one|two|three|four|five|six|seven|eight|nine|ten|twelve|sæt|tog|fik|klar\p{L}*|første|anden|sidste|fem|seks|syv|otte|ni|ti|tolv)(?!\p{L})/iu;
type Newest = Pick<Talk, (typeof NEWEST)[number]>;
const newestOf = (t: Talk) => Object.fromEntries(NEWEST.map((k) => [k, t[k]])) as Newest;

export function coachChat(o: ChatOptions) {
  const now = o.now ?? Date.now;
  let talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk());
  let msgs = o.kept.get<Msg[]>(CHAT_KEYS.msgs, []);
  /** the newest answer as built, with its fact sheet: More needs it, so More is offered only under the newest answer this session */
  let last: { id: string; answer: Answer } | null = null;
  let activeAbort: AbortController | null = null;
  /** One answer at a time: a line sent while another is being answered waits for its turn. */
  let inLine = 0, before: Promise<void> = Promise.resolve(), sides: Promise<unknown> = before;
  const inTurn = async <R>(f: () => Promise<R>): Promise<R> => {
    const ahead = before;
    let done!: () => void;
    before = new Promise((r) => { done = r; });
    inLine++;
    try { if (inLine > 1) await ahead; return await f(); } finally { inLine--; settle(); done(); }
  };
  /**
   * The talk goes by the order he said things in, not by the order the answers came in. A line answered beside a slower one
   * before it leaves what it did here, until that older one is done; then the talk goes on from the newer line.
   */
  let beyond: { of: string; newest: Newest; convo: CoachTurn[] } | undefined;
  const placeOf = (id: string) => msgs.findIndex((x) => x.id === id);
  function settle(next?: Msg) {
    if (!beyond || (inLine > 0 && !(next && msgs.indexOf(next) > placeOf(beyond.of)))) return;
    const { newest, convo } = beyond;
    Object.assign(talk, newest, { convo: [...talk.convo.filter((t) => !convo.includes(t)), ...convo] });
    beyond = undefined;
    keep();
  }
  /** his line just before this one */
  const lineBefore = (m: Msg) => msgs.slice(0, msgs.indexOf(m)).reverse().find((x) => x.role === 'me');
  const waits = (m: Msg) => !!(m.waiting || m.later || m.failed);
  /** When he said the line that made each change: the order "undo" goes by. A button counts from its tap, so it isn't here. */
  const saidAt = () => new Map(msgs.flatMap((m, i) => { const line = msgs[i - 1]; return line?.role === 'me' ? (m.a?.did ?? []).filter((d) => d.actionId !== m.a!.offer?.id).map((d) => [d.actionId, line.at] as const) : []; }));
  /** the lines the helper is reading right now, beside the talk */
  const reading = new Map<string, Promise<unknown>>();
  /**
   * "3 eggs" while the Coach is still thinking about his week: a line to log doesn't wait for that. It is answered beside
   * the talk, with no memory of what was said before, and joins the talk once it is saved. So do "undo" and "no, 300 g"
   * right after such a line, which are about that one. `helper`: the silent helper reads it, and a NO sends it to the Coach.
   */
  const beside = (m: Msg): { own: Talk; helper?: true } | undefined => {
    if (!inLine || talk.guest || talk.untrusted || talk.met?.open || talk.askedAmount) return;
    const at = beyond && lineBefore(m)?.id === beyond.of ? beyond : undefined;
    const own: Talk = { ...newTalk(), memoryContext: talk.memoryContext, lastLoggedSet: talk.lastLoggedSet, windowSet: talk.windowSet, ...(at ? { ...at.newest, convo: at.convo } : {}) };
    const lang = turnLanguage(m.text, o.lang(), talk.convo), local = localCoachReply(o.engine(), own, m.text, now(), lang, { today: todayKey(), tz: o.tz(), saidAt: saidAt() });
    // a set typed while an earlier line about a set is still being read waits for it: the first one told is the first one done
    if (local?.actions.some((a) => a.name === 'log_set' || a.name === 'log_sets') && msgs.slice(0, msgs.indexOf(m)).some((x) => x.role === 'me' && x.waiting && SET_TOLD.test(x.text))) return;
    if (local) return onlyLogs(local) || (at && setsRight(local)) ? { own } : undefined;
    return o.quick && !m.photo && !asGuest(m.text, talk.guest) && quickQuestion({ e: o.engine(), talk: own, now: now(), tz: o.tz(), lang, today: todayKey(), noKey: false }, m.text) ? { own, helper: true } : undefined;
  };
  /** An older line read on its own: with nothing of the talk since, only what the Coach had just asked when he said it. */
  const alone = (m: Msg): Talk => {
    const q = msgs[msgs.indexOf(m) - 1];
    return { ...newTalk(), memoryContext: talk.memoryContext, convo: q && q.role !== 'me' ? [{ role: 'coach', text: q.text }] : [] };
  };
  /** Said on its own this is something to log, or it came with a photo: it never ends without a word, and it belongs to the moment he said it. */
  const toLog = (m: Msg): boolean => {
    if (m.photo) return true;
    if (m.transient) return false;
    const e = o.engine(), own = newTalk(), lang = turnLanguage(m.text, o.lang(), talk.convo), today = dayAt(m.at);
    return onlyLogs(localCoachReply(e, own, m.text, m.at, lang, { today, tz: o.tz() })) || !!quickQuestion({ e, talk: own, now: m.at, tz: o.tz(), lang, today, noKey: false }, m.text);
  };
  /** a message whose Undo, Apply or More is on its way: a second tap waits for the first (a double tap must never apply twice) */
  const working = new Set<string>();

  const persistMsgs = () => msgs.filter((m) => !m.transient);
  const keep = () => {
    const cut = msgs.length - KEEP;
    // older messages go to the history first (history.ts); if that can't be saved they stay, never lost
    if (cut > 0 && archive(o.kept, msgs.slice(0, cut).filter((m) => !m.transient))) { o.onPrune?.(msgs.slice(0, cut).map((m) => m.id)); msgs = msgs.slice(cut); }
    // the pages and food entries behind an answer (for a thumbs-down) stay on the 20 newest messages only: storage stays small
    msgs.slice(0, -20).forEach((m) => { if (m.a?.web?.p) delete m.a.web.p; if (m.a?.fd) delete m.a.fd; if (m.a?.lk) delete m.a.lk; });
    o.kept.put(CHAT_KEYS.talk, beyond ? { ...talk, ...beyond.newest } : talk);
    o.kept.put(CHAT_KEYS.msgs, persistMsgs());
  };
  const card = (id: string) => msgs.find((x) => x.id === id)?.a;
  /** the phone's own words, or the food helper's: there is nothing more behind them */
  const receipt = (id: string) => ['on-device', FOOD_HELPER].includes(card(id)?.model ?? '');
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

  const dayAt = (at: number) => dayKeyAt(at, o.tz(), o.engine().all('settings')[0]?.dayStartHour ?? 0);
  const todayKey = () => dayAt(now());

  /** An earlier change was taken back (or brought back) by another line: its own line shows it. Returns the messages it is on. */
  const markUndone = (actionId: string, undone: boolean): string[] => msgs.flatMap((m) => {
    const d = m.a?.did.find((x) => x.actionId === actionId);
    if (!d || !!d.undone === undone) return [];
    if (undone) d.undone = true; else delete d.undone;
    return [m.id];
  });
  /** What an "Again?" asks about was taken back: the question has nothing left to ask, so its button goes. Returns the messages it was on. */
  const nothingAgain = (actionId: string): string[] => {
    const e = o.engine(), made = e.actions().find((x) => x.id === actionId)?.changes.filter((x) => !x.before).map((x) => e.allRecords().find((r) => r.id === x.id)) ?? [];
    const foods = new Set(made.flatMap((r) => (r?.kind === 'food' && r.foodRef ? [r.foodRef] : []))), water = made.some((r) => r?.kind === 'water');
    return msgs.flatMap((m) => {
      const f = m.a?.offer, p = f?.proposal;
      if (!f || f.applied || !(p?.name === 'log_foods' ? p.items.length > 0 && p.items.every((x) => foods.has(x.foodId)) : p?.name === 'log_water' && water)) return [];
      f.applied = true;
      talk.pending = talk.pending.filter((x) => x.id !== f.id);
      return [m.id];
    });
  };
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
      const back = newId(), r = await o.engine().undo(actionId, { id: back, source: 'coach' });
      if (r.status === 'conflict') return 'changed' as const;
      if (r.status !== 'saved') return 'failed' as const;
      // an event goes from the phone's calendar too, or it isn't undone
      const why = await settled(o.engine(), back);
      if (why) return why === 'changed' || why === 'gone' ? 'changed' as const : 'failed' as const;
      d.undone = true;
      nothingAgain(actionId);
      if (d.undoes) markUndone(d.undoes, false);
      tapped(`The person tapped Undo: ${d.label}.`, `Personen trykkede Fortryd: ${d.label}.`);
      refreshMemoryContext(talk, o.engine(), todayKey());
      keep();
      return 'undone' as const;
    });

  /** Everything one answer did, the last first: a whole day told in one go goes back with one tap. What he changed since stays. */
  const undoAll = async (id: string): Promise<'undone' | 'changed' | 'failed' | 'none'> => {
    const all: string[] = [];
    for (const d of [...(card(id)?.did ?? [])].reverse()) if (!d.undone && !d.gone) all.push(await undoDetailed(id, d.actionId));
    return (['failed', 'changed', 'undone'] as const).find((x) => all.includes(x)) ?? 'none';
  };

  const applyDetailed = (id: string): Promise<Applied> =>
    once(`${id}:apply`, { ok: false as const, reason: '' }, async () => {
      const a = card(id);
      if (!a?.offer || a.offer.applied) return { ok: false as const, reason: '' };
      const e = o.engine();
      const lang = tongue();
      const c = check(a.offer.proposal, 'command', {
        records: e.allRecords(), now: now(), tz: o.tz(), lang,
        workoutDeadline: a.offer.workoutScope?.deadlineAt,
      });
      const r = c.ok
        ? await apply(e, c, a.offer.id, { now: now(), tz: o.tz(), lang }, a.offer)
        : { failed: c.reason };
      if (!('did' in r)) return { ok: false as const, reason: r.failed };
      a.offer.applied = true;
      if (startsOne(a.offer.proposal)) a.open = 'workout';
      a.did.push({ actionId: r.did.actionId, label: a.talk?.week ? (lang === 'da' ? 'Ugen er lagt ind' : 'The week is in') : r.did.label, fresh: true, ...undoes(a.offer.proposal), ...(onlyAlarm(a.offer.proposal) ? { gone: true as const } : {}) });
      if (onlyAlarm(a.offer.proposal)) a.open = 'clock';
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
      if (newest && a.offer.proposal.name === 'change_plan') { await hears(); goOn(!!a.talk?.week); }
      return { ok: true as const };
    });

  /** One of the suggested meals is what they eat: logged like any offer. Taken back, they can pick again. */
  const eat = async (id: string, mealId: string): Promise<Applied> => {
    const a = card(id), meal = a && mealsOf(a).find((x) => x.id === mealId);
    if (!a || !meal || working.has(`${id}:apply`)) return { ok: false, reason: '' };
    a.offer = { ...meal, id: newId() };
    const r = await applyDetailed(id);
    if (r.ok) { talk.pending = []; delete talk.meals; } else delete a.offer;
    keep();
    return r;
  };

  /** While the Coach gets to know them it goes on in the language they write, also where the app speaks first or a button was tapped. */
  const tongue = () => (talk.met && !talk.met.done && !talk.guest ? turnLanguage('', o.lang(), talk.convo) : o.lang());
  /** The Coach says something by itself: "yes", "8" and "undo" are about that from now on. */
  const speaks = (text: string, offer?: Offer) => {
    last = null;
    talk.lastDid = [];
    for (const k of ['lastActions', 'askedAmount', 'openPortion', 'openPick'] as const) delete talk[k];
    talk.pending = offer ? [offer] : [];
    talk.convo = [...talk.convo, { role: 'coach' as const, text }].slice(-24);
  };
  /** Words of the Coach's that need no AI: into the talk like an answer. */
  const says = (text: string, first: string, ask?: Mark, offer?: Offer, drawn?: TalkCard): Msg => {
    const m: Msg = { id: newId('c'), role: 'co', text, at: now(), a: { tier: 'quick', model: 'on-device', said: '', earlier: [], facts: '', did: [], ...(offer ? { offer } : {}), ...(ask ? { ask } : {}), ...(drawn ? { talk: drawn } : {}), ...(ask === 'done' || first === 'start:go' ? { open: 'home' as const } : {}), slips: [], retried: false, fellBack: false, usd: 0, ms: 0, lang: tongue(), first } };
    if (ask || talk.met) talk.met = metAfter(o.engine().allRecords(), talk.met, { ...(ask ? { ask } : {}), wrote: false }, todayKey());
    speaks(text, offer);
    msgs.push(m);
    keep();
    return m;
  };
  /** Aven may not send notifications (looked at for every answer): a reminder is kept, and what is said about it is true (OnePlus, 27 Dec: "The phone reminds you at 18:00", right after "Don't allow") */
  let muted = false;
  const hears = async (ask = false) => { muted = !!o.notify && !(await (ask ? o.notify.ask() : o.notify.may()).catch(() => true)); };
  const setsTime = (p: Proposal) => p.name === 'change_plan' && p.steps.some(setsReminder);

  /** Their first week was tapped in: the talk goes on by itself, else it would stand still there. After the last question it ends on what it all became. */
  const goOn = (week: boolean) => {
    if (talk.met?.open) return; // its question came with the button and still stands there
    const records = o.engine().allRecords(), lang = tongue(), x = toAsk(records, talk.met), q = x?.going && x.week && nextQuestion(records, talk.met, lang), da = lang === 'da';
    if (q) says(`${da ? 'Så er din uge på plads. Nu det, der gør den til din.' : 'Your week is set. Now the things that make it yours.'} ${q.text}`, `start:${q.topic}`, q.topic);
    // the button was the last of it, or they only wanted to start: what they have now, and what comes first
    else if (x?.week && (x.going ? !x.left.length : week && talk.met?.later && talk.met.day === todayKey())) {
      const all = became(records, talk.met, { today: todayKey(), now: now(), tz: o.tz(), lang, mute: muted });
      if (x.going) { const lead = closing(records, lang); says(`${lead}\n\n${plain(all)}`, 'start:done', 'done', undefined, { ...all, lead }); }
      else says(`${da ? 'Så er du i gang.' : 'You’re set.'} ${all.end}${x.left.length ? (da ? ' Resten spørger jeg om lidt ad gangen.' : ' The rest I ask a little at a time.') : ''}`, 'start:go');
    }
  };

  const noticed = () => o.kept.get<Noticed>(CHAT_KEYS.noticed, { told: {}, cold: {} });
  /** What the Coach brought up on an earlier day and nobody answered goes, so the talk never fills up with its questions. */
  const unanswered = () => { const was = noticed(), tail = msgs.at(-1); return !inLine && tail?.a?.first && tail.id === was.msg && was.day !== todayKey() && !tail.a.offer?.applied ? tail : undefined; };
  const dropUnanswered = () => {
    const was = noticed(), tail = unanswered();
    if (!tail) return;
    msgs = msgs.slice(0, -1);
    if (talk.convo.at(-1)?.text === tail.text || tail.a!.first!.startsWith('clash:')) talk.convo = talk.convo.slice(0, -1);
    talk.pending = [];
    keep();
    o.kept.put(CHAT_KEYS.noticed, leftAlone(was, todayKey()));
    o.onPrune?.([tail.id]);
  };
  /** The coming days in their calendar, once Aven may read it: what is at the same time as their training is worth a word. Nothing is asked for here. */
  let ahead: DayEvent[] | undefined;
  const lookAhead = async () => {
    const { phone } = o.engine();
    const read = async () => (phone && await phone.may() ? near(phone, { today: todayKey(), tz: o.tz() }, 10) : undefined);
    ahead = await Promise.race([read().catch(() => undefined), new Promise<undefined>((done) => { setTimeout(done, 500); })]);
  };
  /** The Coach's own first words of the day, with a button when the app can do it. Not in a workout, not in a talk that is going on. */
  const speakFirst = (): Msg | null => {
    const e = o.engine(), today = todayKey(), tail = msgs.at(-1), was = noticed();
    if (talk.guest || inLine || tail?.waiting || was.day === today || e.all('settings')[0]?.coachFirst === 'off') return null;
    // a question of an answer from a moment ago is still on the table, a button of it a while longer
    if (tail && now() - tail.at < (talk.pending.length || talk.askedAmount ? 6 : 0.5) * 3_600_000) return null;
    const lang = tongue(), env: Env = { today, now: now(), tz: o.tz(), lang, ...(ahead ? { events: ahead } : {}) };
    let records = e.allRecords();
    const made = (steps: PlanStep[]) => { const x = planSteps(records, steps, env); return 'ops' in x ? x : undefined; };
    // without the AI a question of its own would lead nowhere: only what the phone can do or say by itself
    const dayOf = (at: number) => dayKeyAt(at, env.tz, e.all('settings')[0]?.dayStartHour ?? 0), said = msgs.slice(-40).flatMap((m) => (m.role === 'me' ? [{ day: dayOf(m.at), text: m.text }] : []));
    // a question of the first talk nobody answered is still a question
    const standing = talk.met?.open, met = standing ? { ...talk.met!, asked: talk.met!.asked.filter((t) => t !== standing) } : talk.met;
    const all = notices(records, env, (steps) => !!made(steps), said, met).filter((n) => (!o.hasKey || o.hasKey() || n.steps || n.ask || !n.text.includes('?'))
      // their first week still waits behind its button
      && !(n.id === 'start:week' && talk.pending.length));
    const { kept, notice } = pickNotice(all, was, today);
    if (!notice) { o.kept.put(CHAT_KEYS.noticed, kept); return null; }
    // said now, so kept now: a button under it counts from there
    if (notice.trial) { const { id, set } = notice.trial; records = records.map((r) => (r.id === id && r.kind === 'coachItem' ? { ...r, trial: set } : r)); void e.commit({ id: newId(), type: 'coach.trial', label: 'Looked at whether it worked', source: 'system', ops: [{ op: 'update', id, set: { trial: set } }] }); }
    const week = notice.id === 'start:week' && notice.steps ? weekOf(notice.steps) : undefined;
    const ops = notice.steps && made(notice.steps), offer = ops && { id: newId(), label: ops.label, proposal: { name: 'change_plan' as const, steps: notice.steps!, stamp: planStamp(records, ops.ops) } };
    refreshMemoryContext(talk, e, today);
    if (met) talk.met = met;
    const m = says(notice.text, notice.id, notice.ask, offer, week && offer && { lead: notice.text, week, why: whyThis(records, talk.met, lang) });
    // whose dinner it is stands on the screen, not in what is sent along with their next words
    if (notice.told) { talk.convo.at(-1)!.text = notice.told; keep(); }
    o.kept.put(CHAT_KEYS.noticed, { ...kept, msg: m.id });
    return m;
  };

  /** The week a change would leave them with, for its card; undefined when the change makes no whole week. */
  const weekOf = (steps: PlanStep[]) => {
    const records = o.engine().allRecords(), env = { today: todayKey(), now: now(), tz: o.tz(), lang: tongue() }, x = steps.some((s) => s.change === 'week') && steps.some((s) => s.change === 'new') ? planSteps(records, steps, env) : undefined;
    return x && 'ops' in x ? weekDays(after(records, x, env.today), env.lang) : undefined;
  };

  /** The answers to tap under the newest message, in the language the question was asked in: a question of the first talk, or which food it was. */
  const picks = (id: string): { /** of the first talk */ topic?: Topic; picks: string[]; many: boolean; /** the one that is right alone */ none?: string; start: boolean; lang: 'en' | 'da' } | undefined => {
    const m = msgs.at(-1), ask = m?.id === id && !inLine && !talk.guest ? m.a?.ask : undefined;
    if (!ask && m?.id === id && !inLine && m.a?.model === 'on-device' && ((talk.openPick && !talk.openPick.guess) || asksWhichSet(m.text) || asksWhichMeal(m.text))) {
      const { choices } = choicesIn(m.text);
      return choices.length ? { picks: choices, many: false, start: false, lang: m.a.lang ?? o.lang() } : undefined;
    }
    if (!ask || ask === 'later' || ask === 'done') return;
    const x = toAsk(o.engine().allRecords(), talk.met), q = QUESTIONS[ask];
    const said = m!.a!.lang ?? o.lang(), more = ask === 'now' ? talk.met?.said?.now : undefined;
    // asked which days that sport is: the days to tap, or room to write when it isn't known which sport
    if (more !== undefined) { const known = !Object.values(QUESTIONS.now.picks!).flat().some((y) => more.includes(y)); return { topic: ask, picks: known ? QUESTIONS.days.picks![said] : [], many: known, start: !!x?.going, lang: said }; }
    // "which other days": a day that a sport has already is no answer (OnePlus, 27 Dec), unless the sports have them all
    const has = ask === 'days' ? o.engine().allRecords().find((r): r is Plan => r.kind === 'plan' && !r.deleted)?.activities : undefined, open = has && q.picks![said].filter((_, i) => !has[(i + 1) % 7]?.length);
    if (open?.length) return { topic: ask, picks: open, many: !!q.many, start: !!x?.going, lang: said };
    return { topic: ask, picks: q.picks?.[said] ?? [], many: !!q.many, ...(q.none ? { none: q.picks![said][0] } : {}), start: !!x?.going, lang: said };
  };

  /** the photo that came with this message, or with one of the last before it: never one of the owner's for a guest, or the other way round, and a private one only with its own message */
  const inFront = async (of?: string): Promise<(Photo & { fresh: boolean }) | undefined> => {
    const all = msgs.filter((m) => m.role === 'me'), mine = all.slice(0, of ? all.findIndex((m) => m.id === of) + 1 || undefined : undefined).slice(-PHOTO_MESSAGES), cur = mine.at(-1), m = [...mine].reverse().find((x) => x.photo && (x === cur || (!!x.guest === !!cur!.guest && (!!x.guest || !x.transient)))), photo = m && (await o.readPhoto?.(m.photo!));
    return photo && { ...photo, fresh: !msgs.slice(msgs.indexOf(m) + 1, of ? msgs.indexOf(cur!) + 1 : undefined).some((x) => x.role === 'co') };
  };

  /** The weights of a logged line meant raw instead of cooked, or back: the new entry takes the old one's place, time and Undo. */
  const swap = (id: string, actionId: string): Promise<'swapped' | 'changed' | 'failed' | 'none'> =>
    once(`${id}:undo:${actionId}`, 'none' as const, async () => {
      const m = msgs.find((x) => x.id === id), d = m?.a?.did.find((x) => x.actionId === actionId), s = d?.swap;
      if (!d || !s || d.undone || d.gone) return 'none' as const;
      const e = o.engine(), env = { now: s.at, tz: o.tz(), lang: m!.a!.lang ?? o.lang() };
      const c = check(s.p, 'command', { records: e.allRecords(), ...env });
      if (!c.ok) return 'failed' as const;
      // the new one first: whatever goes wrong halfway, what he ate stays in the log
      const r = await apply(e, c, newId('swap'), env);
      if (!('did' in r)) return 'failed' as const;
      const gone = await e.undo(actionId, { source: 'coach' });
      if (gone.status !== 'saved') { await e.undo(r.did.actionId, { source: 'coach' }); return gone.status === 'conflict' ? 'changed' as const : 'failed' as const; }
      const i = talk.lastActions?.indexOf(actionId) ?? -1;
      if (i >= 0) talk.lastActions![i] = r.did.actionId;
      Object.assign(d, { actionId: r.did.actionId, label: r.did.label, swap: { ...s, to: s.to === 'raw' ? 'cooked' : 'raw', p: s.back, back: s.p } });
      tapped(`The person tapped that it was weighed ${s.to}. Now: ${d.label}.`, `Personen trykkede, at det blev vejet ${s.to === 'raw' ? 'råt' : 'tilberedt'}. Nu: ${d.label}.`);
      refreshMemoryContext(talk, e, todayKey());
      keep();
      return 'swapped' as const;
    });

  const runAnswer = async (
    text: string,
    onTier?: (tier: Tier, model: string) => void,
    opts: { forceTier?: Tier; requestId?: string; quick?: 'only' | 'done'; /** called once it waits for Claude */ out?: () => void } & Live = {},
    own?: Talk,
  ): Promise<Answered | { ok: false; passed: true; error: '' }> => {
    const controller = new AbortController();
    if (!own) activeAbort = controller;
    const pendingMe = opts.requestId
      ? msgs.find((x) => x.id === opts.requestId && x.role === 'me')
      : [...msgs].reverse().find((x) => x.role === 'me' && x.waiting);
    const talking = own ?? talk;
    if (!own && pendingMe) settle(pendingMe);
    // "weighed raw", typed under foods that have that button: the same as the tap, for all of them
    const to = own || pendingMe?.photo ? undefined : weighedAs(text), over = to && msgs.filter((x) => x.role === 'co' && x.a?.first !== 'swap').at(-1), swaps = over && over.a?.did.find((d) => d.swap?.to === to && !d.undone && !d.gone);
    if (over && swaps && (await swap(over.id, swaps.actionId)) === 'swapped') {
      if (activeAbort === controller) activeAbort = null;
      if (pendingMe) { delete pendingMe.waiting; delete pendingMe.later; delete pendingMe.failed; }
      talk.convo.push({ role: 'person', text });
      const what = swaps.label.replace(/^(?:logged|loggede)\s+/iu, '');
      return { ok: true, msg: says(tongue() === 'da' ? `Rettet: ${what}` : `Changed: ${what}`, 'swap'), redraw: [over.id] };
    }
    // his line before this one isn't logged yet: "undo" is about that one, and "no, 300 g" about nothing before it
    const before = !own && pendingMe ? lineBefore(pendingMe) : undefined, open = before && (before.later || (before.failed && toLog(before))) ? before : undefined;
    if (open) { talk.lastDid = []; delete talk.lastActions; }
    const dropped = open && undoesLine(text, open.text) ? open : undefined;
    const earlier = talking.convo.slice();
    const offered = talking.pending.slice(), meeting = !!talking.met?.open;
    const lang = tongue();
    const requestId = opts.requestId ?? pendingMe?.id ?? newId('req');
    // a line to log belongs to the moment he said it, also when it is read hours later or tried again the next day
    const said = pendingMe && now() - pendingMe.at > 60_000 && toLog(pendingMe) ? pendingMe.at : now();
    // tried again: on its way like a new one, so the app closing in the middle finds what it saved (`recoverPending`)
    if (pendingMe && (pendingMe.later || pendingMe.failed)) { pendingMe.waiting ??= {}; delete pendingMe.failed; keep(); }
    let r: Awaited<ReturnType<typeof send>>, cause: string | undefined, day: Env | undefined;
    try {
      const photo = await inFront(pendingMe?.id);
      await hears();
      // their calendar, only for a line that asks for it, and only for this line
      const { phone } = o.engine();
      day = phone && !talk.guest && asksDay(text, talk.convo) ? { today: todayKey(), now: now(), tz: o.tz(), lang } : undefined;
      if (day) await readCalendar(day, phone!);
      // Android's own question comes before the answer, so the answer knows how it went
      if (muted && localCoachReply(o.engine(), talking, text, now(), lang, { today: todayKey(), tz: o.tz(), noKey: true })?.actions.some(setsTime)) await hears(true);
      r = await send(o.engine(), talking, text, {
        ask: (...x) => { opts.out?.(); return o.ask(...x); }, now: said, tz: o.tz(), lang, onTier,
        ...(o.quick && opts.quick !== 'done' ? { quick: (...x) => { opts.out?.(); return o.quick!(...x); } } : {}), ...(opts.quick === 'only' ? { quickOnly: true as const } : {}),
        ...(dropped ? { dropped: true as const } : {}), saidAt: saidAt(),
        ...(opts.onFoods ? { onFoods: opts.onFoods } : {}),
        requestId, signal: controller.signal, ...(day ? { day: { events: day.events, noCalendar: day.noCalendar } } : {}),
        ...(o.hasKey && !o.hasKey() ? { noKey: true } : {}), ...(muted ? { mute: true, askNotify: async () => { await hears(true); return !muted; } } : {}),
        ...(opts.forceTier ? { forceTier: opts.forceTier } : {}),
        ...(opts.onSay ? { onSay: opts.onSay } : {}),
        ...(o.search?.on() ? { search: { searcher: o.search.searcher, coachLeft: () => Math.max(0, COACH_SEARCHES_A_DAY - searches().coachToday), onSearch: (q: string, by: 'person' | 'coach') => { countSearch(by === 'coach'); opts.onSearch?.(q); } } } : {}),
        ...(o.foods ? { foods: o.foods } : {}), ...(o.screen ? { screen: o.screen() } : {}),
        ...(photo ? { photo } : {}),
        // everything the two of them ever said, for "what did you say about creatine?"; not this message, nor private ones
        talks: () => everything(o.kept, msgs.filter((m) => !m.transient && m.id !== requestId)),
      });
      // no connection in the first talk: the phone reads the answer and asks the next one itself
      if (!r.ok && r.offline && !photo && localCoachReply(o.engine(), talking, text, now(), lang, { today: todayKey(), tz: o.tz(), noKey: true })?.met)
        r = await send(o.engine(), talking, text, { ask: o.ask, now: now(), tz: o.tz(), lang, requestId, signal: controller.signal, noKey: true, mute: muted });
    } catch (x) {
      cause = String((x as Error)?.stack ?? x);
      r = { ok: false, error: lang === 'da' ? 'Noget gik galt. Prøv igen.' : 'Something went wrong. Try again.', usd: 0 };
    } finally {
      if (activeAbort === controller) activeAbort = null;
    }
    if (!r.ok) {
      spend(r.usd, 0);
      if (r.passed) return { ok: false, passed: true, error: '' };
      const stopped = controller.signal.aborted;
      // nothing he said is lost without a word: a food line waits for a better moment, any other stands there with Try again
      const later = !!pendingMe && !stopped && !!(r.later || (pendingMe.later && !(r.usd > 0 && !r.offline)));
      if (pendingMe) {
        delete pendingMe.waiting; delete pendingMe.later; delete pendingMe.failed;
        if (later) pendingMe.later = true; else pendingMe.failed = r.error;
        keep();
      }
      if (later) return { ok: false, error: r.error, later: true };
      return { ok: false, error: r.error, ...(cause ? { cause } : {}) };
    }
    if (pendingMe) { delete pendingMe.waiting; delete pendingMe.later; delete pendingMe.failed; }
    if (dropped) { delete dropped.later; delete dropped.failed; }
    if (own) {
      const at = pendingMe ? msgs.indexOf(pendingMe) : -1, since = msgs.slice(at + 1).filter((x) => x.role === 'me');
      // an older line that comes back as a question moves down with it: he sees it there, and his next words answer it
      const asks = !!pendingMe && since.length > 0 && !r.answer.shown.did.length;
      if (asks) { msgs.splice(at, 1); msgs.push(pendingMe!); }
      talk.convo = [...talk.convo, ...own.convo.slice(-2)];
      talk.repliedTo = own.repliedTo;
      // the newest thing he said, or something older that was only now read: that never becomes "the last thing"
      if (pendingMe && (asks || since.every(waits))) beyond = { of: pendingMe.id, newest: newestOf(own), convo: own.convo.slice(-2) };
    }
    const a = r.answer;
    // what is in their calendar stays on the screen: it isn't sent along with their next words. The question about training under it stays
    if (day && looksIn(text) && a.model === 'on-device' && !a.shown.did.length) { const last = talking.convo.at(-1)!; last.text = [lang === 'da' ? '(Aven viste, hvad der står i kalenderen. Skal det bruges, så slå op med calendar.)' : '(Aven showed them what is in their calendar. Look with calendar if it is needed.)', ...last.text.split('\n\n').slice(1)].join('\n\n'); }
    spend(a.usd, 1);
    // the first week as days, and the end of the first talk as what it all became
    const phone = a.model === 'on-device', first = a.shown.offers[0]?.proposal, week = first?.name === 'change_plan' ? weekOf(first.steps) : undefined, lead = phone ? a.shown.text.split('\n\n')[0] : undefined, records = o.engine().allRecords();
    const drawn: TalkCard | undefined = week ? { ...(lead ? { lead, why: whyThis(records, talk.met, lang) } : {}), week } : phone && a.shown.ask === 'done' ? { lead, ...became(records, talk.met, { today: todayKey(), now: now(), tz: o.tz(), lang, mute: muted }) } : undefined;
    const kept = (p: Proposal) => p.name === 'remember' || (p.name === 'change_plan' && p.steps.every((s) => s.change === 'goal' || s.change === 'quiet' || (s.change === 'setting' && s.exercise !== 'trainAt')));
    const m: Msg = {
      id: opts.id ?? newId('c'), role: 'co', text: a.shown.text, at: now(),
      ...(a.transient ? { transient: true as const } : {}),
      a: {
        tier: a.tier, model: a.model, said: a.transient ? retainedWithdrawalText(text) : text,
        earlier: a.transient ? [] : earlier, facts: a.transient ? '' : renderFacts(a.sheet),
        did: a.shown.did.map((d) => { const raw = weighedRaw(d.proposal, text, records, now()); return { actionId: d.actionId, label: muted && setsTime(d.proposal) ? `${d.label}, ${lang === 'da' ? 'når notifikationer er slået til' : 'once notifications are on'}` : d.label, ...undoes(d.proposal), ...(raw ? { swap: { to: 'raw' as const, p: raw, back: d.proposal, at: said, ...((only) => (only ? { only } : {}))(onlyRaw(d.proposal, raw, records, now(), lang)) } } : {}), ...(phone && meeting && kept(d.proposal) ? { quiet: true as const } : {}), ...(onlyAlarm(d.proposal) ? { gone: true as const } : {}) }; }),
        ...(drawn ? { talk: drawn } : {}),
        // the end of it leads to where it begins
        ...(drawn?.end && !a.shown.open ? { open: drawn.week ? 'home' as const : 'routines' as const } : {}),
        ...(a.shown.offers[0] ? { offer: a.shown.offers[0] } : {}),
        ...(a.shown.meals ? { meals: a.shown.meals } : {}),
        ...(a.shown.show ? { show: a.shown.show } : {}),
        ...(a.shown.ask ? { ask: a.shown.ask } : {}),
        ...(a.shown.open ? { open: a.shown.open } : muted && !meeting && a.shown.did.some((d) => setsTime(d.proposal)) ? { open: 'phone' as const } : a.shown.did.some((d) => onlyAlarm(d.proposal)) ? { open: 'clock' as const } : {}),
        ...(a.shown.sources?.length ? { sources: a.shown.sources.map((s) => s.topic) } : {}),
        ...(a.web ? { web: { q: a.web.queries, src: a.web.sources.map((p) => ({ n: p.n, url: p.url })), ...(a.transient ? {} : { p: a.web.passages }), ...(a.web.leftOut.length ? { lo: a.web.leftOut } : {}) } } : {}),
        ...(a.foods?.length && !a.transient ? { fd: a.foods } : {}),
        ...(a.looked && !a.transient ? { lk: a.looked } : {}),
        ...(a.lang ? { lang: a.lang } : {}),
        ...(a.transient ? { transient: true as const } : {}),
        slips: a.slips, retried: a.retried, fellBack: a.fellBack, usd: a.usd, ms: a.ms,
      },
    };
    const redraw = new Set<string>();
    // picked in words: the buttons they stood on are done
    if (a.shown.did.some((d) => ate(d.proposal))) for (const x of msgs) if (x.a?.meals) { delete x.a.meals; redraw.add(x.id); }
    if (last) redraw.add(last.id); // its More button goes
    last = a.transient ? null : { id: m.id, answer: a };
    if (a.transient && pendingMe) pendingMe.transient = true;
    for (const d of m.a!.did) if (d.undoes) for (const id of [...markUndone(d.undoes, true), ...nothingAgain(d.undoes)]) redraw.add(id);
    // under the message it answers, also when he has sent another one meanwhile
    const mine = pendingMe ? msgs.indexOf(pendingMe) : -1;
    if (mine >= 0) msgs.splice(mine + 1, 0, m); else msgs.push(m);
    keep();
    // an offer the person accepted in words is done: retire its Apply button so a tap can't apply it twice (Codex, PR #144)
    for (const off of offered) {
      if (!a.shown.did.some((d) => same(d.proposal, off.proposal))) continue;
      const held = msgs.find((x) => x.a?.offer?.id === off.id);
      if (held?.a?.offer && !held.a.offer.applied) { held.a.offer.applied = true; keep(); redraw.add(held.id); }
    }
    return { ok: true, msg: m, redraw: [...redraw].filter((id) => id !== m.id) };
  };

  /** what an app that was closed in the middle left behind; the Coach opening and the app starting ask for it at the same moment */
  let recovering: Promise<Msg[]> | undefined;
  const recover = async (): Promise<Msg[]> => {
    // an answer still running in this app (the Coach closed and opened again meanwhile) stores its own result: leave its
    // waiting mark alone, or a crash after its writes but before its answer would lose the receipt (Codex, 13 Dec)
    if (talk.guest || inLine) return [];
    const e = o.engine();
    const added: Msg[] = [];
    let changed = false;
    const lang = o.lang();
    const da = lang === 'da';
    // 1. Interrupted message whose engine writes already committed (the whole action log is read only then)
    for (const interrupted of msgs.filter((m) => m.role === 'me' && m.waiting)) {
      const offerId = interrupted.waiting!.offerId;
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
        delete interrupted.later;
        const rec: Msg = {
          id: `verified.${did[0].actionId}`, role: 'co', at: now(),
          text: da ? 'Her er din gemte kvittering.' : 'Here is your saved receipt.',
          a: { tier: 'quick', model: 'on-device', said: '', earlier: [], facts: '', did, slips: [], retried: false, fellBack: false, usd: 0, ms: 0, lang },
        };
        msgs.splice(msgs.indexOf(interrupted) + 1, 0, rec);
        added.push(rec);
        // "no, 250 ml" is about this change now, not the one before it
        if (talk.repliedTo !== interrupted.id && msgs.slice(msgs.indexOf(interrupted) + 1).every((x) => x.role !== 'me' || waits(x))) {
          talk.convo = [...talk.convo, { role: 'person', text: interrupted.text }, { role: 'coach', text: did.map((d) => d.label).join('; ') }];
          talk.pending = [];
          talk.lastDid = matches.filter((a) => did.some((d) => d.actionId === a.id)).map((a) => a.type.replace(/^coach\./u, '') as Proposal['name']);
          talk.lastActions = did.map((d) => d.actionId);
          delete talk.askedAmount;
        }
      // the app closed before it had its answer: a food line is read as soon as it can be, anything else stands there with Try again
      } else if (!interrupted.later && !interrupted.transient) {
        const own = alone(interrupted);
        if (o.quick && !interrupted.photo && quickQuestion({ e, talk: own, now: interrupted.at, tz: o.tz(), lang, today: dayAt(interrupted.at), noKey: false }, interrupted.text)) interrupted.later = true;
        else interrupted.failed = da ? 'Appen lukkede, før jeg nåede at svare.' : 'The app closed before I could answer.';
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
  };

  return {
    get msgs(): readonly Msg[] { return msgs; },
    /** an answer is on its way: a new message waits its turn, and the talk can't be cleared under it (Codex, PR #144) */
    get busy() { return inLine > 0; },
    get guest() { return !!talk.guest; },
    picks,
    canMore: (id: string) => last?.id === id && !card(id)?.more && !card(id)?.transient && !receipt(id),
    /** Never on an on-device reply or one that changed data: asking again would act again (a second water, a second set). */
    canThinkDeeper: (id: string) => {
      const c = card(id);
      return !!c && !!c.said && !c.transient && !receipt(id) && !c.did.length && (c.fellBack || c.tier !== 'big');
    },

    /** Whether this message can be answered locally on-device with no API key (food, water, weight, sport, a set, start or move a workout, undo). */
    canAnswerLocally(text: string): boolean {
      const e = o.engine();
      const lang = turnLanguage(text, o.lang(), talk.convo);
      // the calendar is read when it is sent: here only whether the phone answers such a line
      return !!localCoachReply(e, talk, text, now(), lang, { today: todayKey(), tz: o.tz(), noKey: !!o.hasKey && !o.hasKey(), saidAt: saidAt(), ...(e.phone && !talk.guest && asksDay(text, talk.convo) ? { day: { events: [] } } : {}) });
    },

    /** A line that is saved, or puts the last one right, without the Coach: the mic sends it at the first pause and listens on. */
    logs(text: string): boolean {
      const e = o.engine(), lang = turnLanguage(text, o.lang(), talk.convo), at = { ...talk, ...beyond?.newest, convo: [...talk.convo, ...(beyond?.convo ?? [])] }, local = localCoachReply(e, at, text, now(), lang, { today: todayKey(), tz: o.tz(), noKey: !!o.hasKey && !o.hasKey(), saidAt: saidAt() });
      return local ? onlyLogs(local) || setsRight(local) : !!o.quick && !(o.hasKey && !o.hasKey()) && !talk.untrusted && !!quickQuestion({ e, talk: at, now: now(), tz: o.tz(), lang, today: todayKey(), noKey: false }, text);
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
      const opts = { ...live, ...(live.of ? { requestId: live.of } : {}) }, m = live.of ? msgs.find((x) => x.id === live.of) : undefined;
      const inOrder = (own?: Talk, quick?: 'done') => inTurn(async () => {
        // "undo" right after a line the helper still reads is about that line
        const read = reading.get((m && lineBefore(m)?.id) ?? '');
        if (read) await read;
        // a line beside this one starts once this one is out with Claude: until then the phone is about to save it
        const was = sides;
        let out!: () => void;
        sides = new Promise<void>((r) => { out = r; }).then(() => was);
        try { return (await runAnswer(text, onTier, { ...opts, out, ...(quick ? { quick } : {}) }, own)) as Answered; } finally { out(); }
      });
      // Try again on an older line: the talk has gone on since, so it is read on its own
      if (m?.failed && msgs.slice(msgs.indexOf(m) + 1).some((x) => x.role === 'me') && toLog(m)) return inOrder(alone(m));
      const side = m && !m.failed && !m.later ? beside(m) : undefined;
      if (!side) return inOrder();
      inLine++;
      const run = () => runAnswer(text, onTier, { ...opts, ...(side.helper ? { quick: 'only' as const } : {}) }, side.own).finally(() => { inLine--; settle(); });
      // the phone's own go one after the other: the same line twice in a moment is seen, and asked about
      const p = side.helper ? run() : sides.then(run, run);
      if (side.helper) { reading.set(m!.id, p); void p.finally(() => reading.delete(m!.id)); } else sides = p;
      return p.then((r) => ('passed' in r ? inOrder(undefined, 'done') : r));
    },

    /** food lines waiting to be read */
    get later(): number { return msgs.filter((m) => m.later).length; },
    /** Logs the food lines that waited, on the day and time they were said. Stops at the first that still can't get through. */
    async catchUp(live: Live = {}): Promise<Answered[]> {
      const done: Answered[] = [];
      for (const m of msgs.filter((x) => x.later)) {
        if (inLine) break;
        const r = await inTurn(async () => (m.later ? (await runAnswer(m.text, undefined, { ...live, requestId: m.id }, alone(m))) as Answered : undefined));
        if (!r) continue; // he took it back meanwhile
        if (!r.ok && r.later) break;
        done.push(r);
      }
      return done;
    },

    swap,

    /**
     * Re-run the question behind an earlier answer on the `big` tier (Opus high effort). Only ever runs when the person
     * explicitly taps "Think deeper", never automatically.
     */
    async thinkDeeper(id: string, onTier?: (tier: Tier, model: string) => void): Promise<Answered> {
      if (inLine) return { ok: false, error: o.lang() === 'da' ? 'Vent på svaret først.' : 'Wait for the answer first.' };
      const c = card(id);
      if (!c || !c.said || c.transient) return { ok: false, error: '' };
      return inTurn(() => runAnswer(c.said, onTier, { forceTier: 'big', requestId: newId('deep') }));
    },

    /** Undo one change an answer made. True when it was taken back. */
    async undo(id: string, actionId: string): Promise<boolean> {
      return (await undoDetailed(id, actionId)) === 'undone';
    },
    undoDetailed,
    undoAll,

    /** The answer's Apply button: checked again against the data as it is now, then made with Undo. True when it was made. */
    async apply(id: string): Promise<boolean> {
      const res = await applyDetailed(id);
      return res.ok;
    },

    /** Same as `apply`, also returning the human/diagnostic reason if the offer became stale or could not run. */
    applyDetailed,
    eat,

    /** "More" under the newest answer: the same brain and the same fact sheet (send.ts `more`). */
    more(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
      return once(`${id}:more`, { ok: false as const, error: '' }, async () => {
        const a = card(id);
        if (!a || !last || last.id !== id || a.more) return { ok: false as const, error: '' };
        const x = await more(talk, last.answer, {
          ask: o.ask, lang: last.answer.lang ?? o.lang(),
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
      await lookAhead();
      const idle = () => !talk.guest && !inLine && !msgs.at(-1)?.waiting && !talk.pending.length && !talk.askedAmount;
      if (!idle()) return speakFirst();
      const e = o.engine();
      let added: Msg | null = null;
      await takeDueCheckIn(e, now(), (item) => {
        if (!idle()) return false;
        if (msgs.some((m) => m.id === item.id)) return true;
        refreshMemoryContext(talk, e, todayKey());
        const question: Msg = { id: item.id, role: 'checkIn', text: item.text, at: now() };
        speaks(item.text);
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
      if (!t || talk.guest || inLine) return null;
      const tail = msgs.at(-1);
      if (tail?.role === 'lead' && tail.text === t) return null;
      const m: Msg = { id: newId('lead'), role: 'lead', text: t, at: now() };
      speaks(t);
      msgs.push(m);
      keep();
      return m;
    },

    /** The Coach is still getting to know them: only then the screen says so, and nothing about a key. */
    get meeting() {
      if (!talk.met || talk.met.done || talk.guest) return false;
      const x = toAsk(o.engine().allRecords(), talk.met);
      // "just start" still leaves the question or two their week needs, the week itself and what comes first
      const a = msgs.filter((m) => m.a).at(-1)?.a;
      return !!x && (x.going || (!x.week && !!talk.met.open && !!a?.ask) || !!a?.talk || !!a?.first?.startsWith('start:'));
    },

    /**
     * Someone who has used Aven before brings their backup in at the hello: the hello goes first, so the talk in the file finds
     * room. Call the result once the file is in (true) or not (false: the hello stands there again).
     */
    returning(): (came: boolean) => void {
      const was = { talk, msgs };
      if (!inLine && msgs.length === 1 && msgs[0].a?.first === 'hello') { talk = newTalk(); msgs = []; last = null; keep(); }
      return (came) => {
        if (!came) { if (!msgs.length) { ({ talk, msgs } = was); keep(); } return; }
        // the talk in the file came in where this one made room
        if (!msgs.length) { talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk()); msgs = o.kept.get<Msg[]>(CHAT_KEYS.msgs, []); }
        const records = o.engine().allRecords(), da = o.lang() === 'da';
        if (msgs.length || isEmpty(records)) return;
        // what their data doesn't tell comes one a day, like for everyone who is no longer new
        talk.met = { asked: [], later: true, day: todayKey() };
        const has = heldWords(records, da ? 'da' : 'en'), name = o.engine().all('settings')[0]?.name;
        says(da ? `Velkommen tilbage${name ? `, ${name}` : ''}. ${has ? `Jeg har dine ${has}, så vi går videre, hvor du slap.` : 'Dine data er her, så vi går videre, hvor du slap.'}` : `Welcome back${name ? `, ${name}` : ''}. ${has ? `I have your ${has}, so we go on where you left off.` : 'Your data is here, so we go on where you left off.'}`, 'back');
      };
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
    recoverPending(): Promise<Msg[]> {
      return (recovering ??= recover().finally(() => { recovering = undefined; }));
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
      if (inLine) return; // a message of his is kept already, so the backup left this talk alone
      talk = o.kept.get<Talk>(CHAT_KEYS.talk, newTalk());
      msgs = [...o.kept.get<Msg[]>(CHAT_KEYS.msgs, []), ...msgs.filter((m) => m.transient)];
      last = null;
    },

    /** A new conversation. False while an answer is on its way: it would land, and could act, in the new talk. */
    reset(): boolean {
      if (inLine) return false;
      // a food line that still waits to be logged goes along, else it would be put away unread
      const still = msgs.filter((m) => m.later);
      if (!archive(o.kept, persistMsgs().filter((m) => !m.later))) return false; // could not be kept first: nothing is cleared
      talk = { ...newTalk(), ...(talk.met ? { met: talk.met } : {}) }; msgs = still; last = null; keep();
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
