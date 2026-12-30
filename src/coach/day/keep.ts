/**
 * What is kept between the Coach's thoughts about Home, and when it thinks again (docs/adaptive.md): today's pages, what it
 * said the last weeks and what came of it, their no's, its notebook, and what it cost. The app owns all of this; the Coach is
 * told it, and can only rewrite its notebook. Pure over a small store, so every rule here is tested without a phone.
 */
import type { DayEvent } from '../../engine/phone';
import { addDays } from '../../engine/time';
import { forgotten, openDrafts } from '../../engine/workout';
import type { Day } from '../../home/today';
import { COACH_BRAINS } from '../brains';
import { CHAT_KEYS, type Kept } from '../chat';
import { changed, factsOf, hasNights, signsOf, type Facts, type Signs } from './facts';
import { BOOK, over, saidNow, standsAt, type Page } from './pages';

/** For a month, in dollars: about 14 kr. (Omar, 29 Dec: yes to 10 to 15.) Every try counts, the failed ones too. */
export const CEILING = 2.2;
/** The most one thought costs, on the best model and on the everyday one: none starts that could go over. */
const DEAR = 0.07, CHEAP = 0.04;
export const mostOf = (model: string) => (model === COACH_BRAINS.big ? DEAR : CHEAP);
const A_DAY = 4, TRIES = 6, APART = 30 * 60_000, AGAIN = 15 * 60_000, OFFLINE = 5 * 60_000;
/** From here on in the evening nothing new is thought: the day is said. */
const EVENING = 22.5;

export type NoKind = 'again' | 'subject' | 'wrong';
export interface No { id: string; kind: NoKind; line: string; about: string; day: string }
/** One line it wrote. `seen`: when it first stood in front of them; a line nobody saw was never said. `stood`: how many sentences of the brief stood with it; the others were read only if they opened it. */
export interface Said { id: string; day: string; from: number; line: string; brief?: string; more: string; about: string; button?: string; seen?: number; stood?: number; opened?: number; struck?: NoKind }
/** `free`: it never got through (no internet, a key that doesn't work), so it cost nothing and doesn't count. */
interface Try { at: number; ok: boolean; free?: true }
export interface DayState {
  on: boolean; since?: number;
  /** the day the rest is about */
  day?: string; tries: Try[]; signs?: Signs; pages: Page[];
  said: Said[]; nos: No[]; book: string[];
  month: { m: string; usd: number; n: number };
}
export const DAY_KEY = 'a2:coach.day';
const NEW: DayState = { on: false, tries: [], pages: [], said: [], nos: [], book: [], month: { m: '', usd: 0, n: 0 } };
export const dayState = (k: Kept): DayState => ({ ...NEW, ...k.get<Partial<DayState>>(DAY_KEY, {}) });
/** Read, changed and written in one step: a thought that took a minute never writes over what was struck out meanwhile. */
export function update(k: Kept, f: (s: DayState) => Partial<DayState>): DayState { const s = dayState(k), next = { ...s, ...f(s) }; k.put(DAY_KEY, next); return next; }

export const turnOn = (k: Kept, on: boolean, now: number) => update(k, (s) => ({ on, ...(on && !s.on ? { since: now } : {}) }));

// ── what it costs ────────────────────────────────────────

const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);
export const spentIn = (s: DayState, now: number) => (s.month.m === monthOf(now) ? s.month : { m: monthOf(now), usd: 0, n: 0 });
/** Counted here, and in the month's total under the Coach's settings. */
export function spend(k: Kept, usd: number, now: number): void {
  if (!(usd > 0)) return;
  update(k, (s) => { const m = spentIn(s, now); return { month: { ...m, usd: m.usd + usd, n: m.n + 1 } }; });
  const t = k.get<{ m: string; usd: number; n: number }>(CHAT_KEYS.spend, { m: '', usd: 0, n: 0 }), same = t.m === monthOf(now);
  k.put(CHAT_KEYS.spend, { m: monthOf(now), usd: (same ? t.usd : 0) + usd, n: same ? t.n : 0 });
}
/** The big thought of the day on the best model while the month's money lasts at this pace, the others on the everyday one; nothing at the ceiling. */
export function modelFor(s: DayState, now: number, big: boolean): string | undefined {
  const { usd } = spentIn(s, now), t = new Date(now), long = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  if (usd + CHEAP > CEILING) return undefined;
  return big && usd + DEAR <= CEILING * Math.min(1, t.getUTCDate() / long + 0.1) ? COACH_BRAINS.big : COACH_BRAINS.quick;
}

// ── when to think ────────────────────────────────────────

export interface Due { why: string; model: string }
const running = (d: Day) => { const w = openDrafts(d.records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0]; return !!w && !forgotten(d.records, w, d.now); };
/** When they usually get up, in hours. */
export const upAt = (d: Day) => (d.sleep.normal?.wake ?? 7 * 60) / 60;

/** Is it time to think, and about what? `front`: they have the app open, so they are up. */
export function due(s: DayState, d: Day, events: DayEvent[] | undefined, front: boolean): Due | undefined {
  if (!s.on || d.talk || running(d) || d.real >= EVENING) return undefined;
  const all = s.day === d.key ? s.tries : [], tries = all.filter((t) => !t.free), good = tries.filter((t) => t.ok), last = tries.at(-1), night = d.sleep.lastNight.state === 'known';
  if (all.at(-1)?.free && d.now < all.at(-1)!.at + OFFLINE) return undefined;
  if (good.length >= A_DAY || tries.length >= TRIES) return undefined;
  let why = '', big = false, now = false;
  if (!good.length) {
    if (!night && d.real < upAt(d) - (front ? 2.5 : 0)) return undefined;
    big = night || !hasNights(d);
    why = `a new day begins${hasNights(d) ? night ? ', the night is in' : '; the night has NOT come in from the watch yet' : ''}`;
  } else {
    const c = changed(s.signs!, signsOf(d, events));
    if (!c.signs.length) return undefined;
    ({ why } = c); big = c.signs.includes('night') && night; now = big || c.signs.includes('done');
  }
  const failed = [...tries].reverse().findIndex((t) => t.ok), since = failed < 0 ? tries.length : failed;
  if (last && d.now < last.at + (since ? AGAIN * 4 ** (since - 1) : now ? 0 : APART)) return undefined;
  const model = modelFor(s, d.now, big);
  return model ? { why, model } : undefined;
}

/** A thought has come back: its pages stand from now, resting on how things were when it began. */
export function thought(k: Kept, d: Day, r: { ok: boolean; free?: boolean; pages: Page[]; notebook?: string[]; signs: Signs }): DayState {
  return update(k, (s) => {
    const tries: Try[] = [...(s.day === d.key ? s.tries.filter((t) => !t.free) : []), { at: d.now, ok: r.ok, ...(r.free ? { free: true as const } : {}) }], from = addDays(d.key, -28);
    if (!r.ok) return { day: d.key, tries, ...(s.day === d.key ? {} : { pages: [], signs: undefined }) };
    // what nobody saw of the pages before is let go; what they saw stays in the list
    const said = s.said.filter((x) => x.day >= from && (x.day < d.key || x.seen !== undefined));
    return { day: d.key, tries, signs: r.signs, pages: r.pages, said, ...(r.notebook ? { book: r.notebook.slice(0, BOOK) } : {}) };
  });
}

/** "Your sleep" and "sleep" are one subject. */
export const sameSubject = (a: string, b: string) => { const of = (s: string) => s.toLowerCase().replace(/(?<!\p{L})(?:the|your|their|a|din|dit|dine|den|det)(?!\p{L})/gu, '').replace(/[^\p{L}\d]+/gu, ' ').trim(); return of(a) === of(b); };

// ── what stands on Home ──────────────────────────────────

/** `page` null: the Coach has the day and is silent now. Nothing at all: the app says what it always did. */
export function standing(s: DayState, d: Day, events: DayEvent[] | undefined): { page: Page | null; facts: Facts } | undefined {
  // the calendar is read a moment after Aven has started: until then it is unknown, not changed, or the words would swap in front of them
  if (!s.on || s.day !== d.key || !s.signs || changed(s.signs, signsOf(d, events)).signs.some((x) => x !== 'cal' || events)) return undefined;
  const page = standsAt(s.pages, d), facts = factsOf(d, events);
  if (!page || s.nos.some((n) => n.id === page.id || (n.kind === 'subject' && sameSubject(n.about, page.about)))) return { page: null, facts };
  return saidNow(page, facts) ? { page, facts } : undefined;
}
/** It stands in front of them: from now on it has been said. */
export function seen(k: Kept, d: Day, page: Page, facts: Facts): void {
  const w = saidNow(page, facts);
  if (!w || dayState(k).said.some((x) => x.id === page.id)) return;
  update(k, (s) => ({ said: [...s.said, { id: page.id, day: d.key, from: page.from, line: w.line, more: w.more, about: page.about, ...(w.brief ? { brief: w.brief } : {}), ...(page.button ? { button: page.button } : {}), seen: d.now }] }));
}
/** What Home shows of it while they look: a page, silence (null), or the app's own words (undefined). */
export type Held = Page | null | undefined;
/**
 * The page is chosen when they open Home (`fresh`) and stays while they look, past its hour too: words they may be reading
 * never change by themselves. It goes when something real changed, when what it waited for has happened, or on their no. A
 * thought that comes in late is shown only where nothing of the Coach's stood, and only while they `may` still take it for the opening.
 */
export function holds(s: DayState, d: Day, events: DayEvent[] | undefined, held: Held, o: { fresh: boolean; may: boolean }): Held {
  const st = standing(s, d, events);
  if (!st || o.fresh) return st?.page;
  if (!held) return o.may && st.page ? st.page : held;
  return s.pages.some((p) => p.id === held.id) && !s.nos.some((n) => n.id === held.id) && !over(d, held.until) && saidNow(held, st.facts) ? held : null;
}
const mark = (k: Kept, id: string, f: (x: Said) => Said) => update(k, (s) => ({ said: s.said.map((x) => (x.id === id ? f(x) : x)) }));
/** So much of the brief stood right after the line: said too, from now on. */
export const stood = (k: Kept, id: string, n: number) => { const x = n ? dayState(k).said.find((y) => y.id === id) : undefined; if (x && (x.stood ?? 0) < n) mark(k, id, (y) => ({ ...y, stood: n })); };
export const opened = (k: Kept, id: string, now: number) => mark(k, id, (x) => (x.opened ? x : { ...x, opened: now }));
/** In Settings: one of their no's taken back, one line of its notebook thrown away. Each gives its Undo. */
export function allow(k: Kept, no: No): () => void { const off = (s: DayState) => s.nos.filter((n) => n.id !== no.id); update(k, (s) => ({ nos: off(s) })); return () => { update(k, (s) => ({ nos: [...off(s), no] })); }; }
export function forget(k: Kept, line: string): () => void { const off = (s: DayState) => s.book.filter((x) => x !== line); update(k, (s) => ({ book: off(s) })); return () => { update(k, (s) => ({ book: [...off(s), line] })); }; }
/** A no holds from the tap on. Undo takes that one back, never an earlier one. */
export function strike(k: Kept, page: Page, line: string, kind: NoKind, day: string): () => void {
  update(k, (s) => ({ nos: [...s.nos.filter((n) => n.id !== page.id), { id: page.id, kind, line, about: page.about, day }].slice(-60) }));
  mark(k, page.id, (x) => ({ ...x, struck: kind }));
  return () => { update(k, (s) => ({ nos: s.nos.filter((n) => n.id !== page.id) })); mark(k, page.id, ({ struck: _, ...x }) => x); };
}

/** What Settings shows under the switch: the last fourteen days, counted from the lines they really saw. */
export function counts(s: DayState, today: string): { days: number; lines: number; opened: number; again: number; subject: number; wrong: number } {
  const x = s.said.filter((y) => y.seen !== undefined && y.day > addDays(today, -14)), of = (n: NoKind) => x.filter((y) => y.struck === n).length;
  return { days: new Set(x.map((y) => y.day)).size, lines: x.length, opened: x.filter((y) => y.opened).length, again: of('again'), subject: of('subject'), wrong: of('wrong') };
}

// ── what they open first ─────────────────────────────────

/** For the widgets that will change places (docs/adaptive.md, step two): each time they came to Home, and the first thing they went to from there; '' when nothing. Only noted: Home doesn't change by it. */
export const OPENS_KEY = 'a2:home.opens';
export interface Opening { at: number; first: string }
export const noteOpening = (k: Kept, o: Opening) => { k.put(OPENS_KEY, [...k.get<Opening[]>(OPENS_KEY, []), o].slice(-400)); };
