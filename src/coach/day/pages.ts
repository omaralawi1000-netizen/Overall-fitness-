/**
 * What the Coach writes for Home: a few pages for the rest of the day (docs/adaptive.md). The words are its own, the figures
 * the app's: a page keeps the names, and they are filled in when it shows. Here they are read, checked, and one of them is
 * laid over the moment Home stands at. Nothing here talks to a model or a screen.
 */
import { alarmRow, mealAsk, sessionRow, weighRow, type Pill } from '../../home/moments';
import type { HomeDay } from '../../home/home';
import { clockAt, itemName, planOn, waitsToday, type Day } from '../../home/today';
import { routineList } from '../../engine/training';
import { WIDGETS, type WidgetKey } from '../../home/told';
import { slotOf } from '../../home/usual';
import type { Fact, Facts } from './facts';

export const UNTIL = ['breakfast logged', 'lunch logged', 'dinner logged', 'weighed in', 'workout started', 'workout finished'] as const;
export const BUTTONS = ['log breakfast', 'log lunch', 'log dinner', 'weigh in', 'start the workout', 'talk to you', 'set the alarm', 'open training', 'open food', 'open health'] as const;
/** As the model writes it: every field is there, empty when it isn't used. */
export interface Written { from: string; to: string; until: string; line: string; brief: string; more: string; number: string; button: string; top: string; about: string; why: string }
export interface Answer { pages: Written[]; quiet: boolean; notebook: string[] }
/** One page, its hours counted from the day's midnight (01:30 at night is 25.5). `rests`: what its figures were when it was written. */
export interface Page { id: string; from: number; to: number; until?: (typeof UNTIL)[number]; line: string; brief?: string; more: string; number?: string; button?: (typeof BUTTONS)[number]; top?: WidgetKey; about: string; why: string; rests: Record<string, string> }

/** `LINE`: two rows on the phone, drawn and looked at (29 Dec): seventy-five was three. `HOLDS`: line and brief together, five rows above the big number (30 Dec). The Coach decides the length (Omar: "It should be dynamic"), this is only the screen's edge. */
export const LINE = 56, HOLDS = 180, MORE = 45, MOST = 5, BOOK = 8;

// ── figures by name ──────────────────────────────────────

const FIGURE = /\d{4}-\d{2}-\d{2}|\[id [^\]]*\]|(?<![\p{L}\d])(?:\d+ (?:h|t) \d+ min|\d+(?:[.,:]\d+)*(?: ?(?:kcal|kg|lb|km|min|g|h|t|bpm|ml|l|reps|%)(?!\p{L}))?(?: ?[x×] ?\d+(?:[.,]\d+)?(?: ?(?:kg|lb))?)?)/gu;
/** Gives every figure in what it reads a name of its own: "{r4=62.5 kg}". Dates stay as they are. */
export class Names {
  readonly all: Record<string, string> = {};
  private n = 0;
  constructor(facts: readonly Fact[]) { for (const f of facts) this.all[f.name] = f.value; }
  mark(text: string): string {
    return text.replace(FIGURE, (v) => { if (/^\[|^\d{4}-/.test(v)) return v; const k = `r${++this.n}`; this.all[k] = v; return `{${k}=${v}}`; });
  }
}
const NAME = /\{\s*(\w+)(?:=[^}]*)?\s*\}/g;
export const fill = (s: string, of: Record<string, string>) => s.replace(NAME, (_, k: string) => of[k] ?? '');
const namesIn = (s: string) => [...s.matchAll(NAME)].map((m) => m[1]);

const WORDS = {
  en: /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety|hundred|dozen|twice|double)\b|\bone (?:\p{L}+ ){0,2}(?:left|to go)\b/iu,
  da: /(?<!\p{L})(?:to|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|femten|tyve|tredive|fyrre|halvtreds|hundrede?|dusin|dobbelt)(?!\p{L})|(?<!\p{L})(?:én|en|et) (?:\p{L}+ ){0,2}(?:tilbage|mangler)(?!\p{L})/iu,
};
/** A figure it wrote itself. `known`: names of theirs with a figure in them ("5x5", "Heat 2") are words, not figures. */
export function handWritten(text: string, lang: 'en' | 'da', known: readonly string[] = []): string | undefined {
  let s = text.replace(NAME, ' ').replace(/\bfour weeks\b|\bdouble digits\b|\bfire uger\b/giu, ' ');
  for (const k of known) if (k) s = s.replaceAll(k, ' ');
  return s.match(/\d[\d.,:]*/)?.[0] ?? s.match(WORDS[lang])?.[0];
}

// ── reading an answer ────────────────────────────────────

const hour = (s: string, dayStart = 5): number | undefined => { const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim()); if (!m || Number(m[1]) > 24 || Number(m[2]) > 59) return undefined; const h = Number(m[1]) + Number(m[2]) / 60; return h < dayStart ? h + 24 : h; };
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const oneLine = (s: unknown) => (typeof s === 'string' ? s.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim() : '');

/** The JSON of an answer, or nothing when it isn't one. */
export function readAnswer(text: string): Answer | undefined {
  try {
    const o = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Partial<Answer>;
    if (!Array.isArray(o.pages)) return undefined;
    const w = (p: Partial<Written>): Written => ({ from: oneLine(p.from), to: oneLine(p.to), until: oneLine(p.until), line: oneLine(p.line), brief: oneLine(p.brief), more: oneLine(p.more), number: oneLine(p.number).replace(/[{}]/g, ''), button: oneLine(p.button), top: oneLine(p.top), about: oneLine(p.about), why: oneLine(p.why) });
    return { pages: o.pages.map((p) => w(p ?? {})), quiet: o.quiet === true, notebook: (Array.isArray(o.notebook) ? o.notebook : []).map(oneLine).filter(Boolean) };
  } catch { return undefined; }
}

export interface Check { facts: Facts; names: Record<string, string>; lang: 'en' | 'da'; known?: readonly string[]; id: string }
/** What is wrong with an answer, in words the Coach can act on, and the pages with nothing wrong. */
export function checkAnswer(a: Answer, c: Check): { wrong: string[]; pages: Page[] } {
  const wrong: string[] = [], pages: Page[] = [], big = new Set(c.facts.list.filter((f) => f.big).map((f) => f.name));
  if (!a.pages.length && !a.quiet) wrong.push('No pages: say "quiet": true if that is what you want.');
  if (a.pages.length > MOST) wrong.push(`More than ${MOST} pages.`);
  if (a.notebook.length > BOOK) wrong.push(`More than ${BOOK} lines in the notebook.`);
  let free = 0;
  a.pages.slice(0, MOST).forEach((p, i) => {
    const bad: string[] = [], from = hour(p.from), end = hour(p.to), at = `Page ${i + 1}`, to = end !== undefined && from !== undefined && end <= from && end < 9 ? end + 24 : end; // until 06:00 the next morning
    if (from === undefined || to === undefined) bad.push('"from" and "to" are clock times like 07:30');
    else {
      if (to <= from) bad.push('it ends before it begins');
      if (from < free - 1e-6) bad.push('it starts before the page above it is over');
      if (c.facts.training !== undefined && from > c.facts.training + 1e-6) bad.push(`it starts after today's training at ${clockAt(c.facts.training)}. You are woken again when that is done or long past: leave the page out`);
    }
    for (const [k, s] of [['line', p.line], ['brief', p.brief], ['more', p.more], ['why', p.why]] as const) {
      for (const n of namesIn(s)) if (!(n in c.names)) bad.push(`${k}: there is no figure called {${n}}`);
      const own = handWritten(s, c.lang, c.known);
      if (own) bad.push(`${k}: "${own}" is a figure written by hand. Use the {name} of a figure, or say it without one`);
    }
    if (!p.line) bad.push('the line is empty: leave the page out instead');
    const long = fill(p.line, c.names).length;
    if (long > LINE) bad.push(`the line is ${long} characters with its figures in, ${LINE} at most`);
    const all = p.brief ? long + 1 + fill(p.brief, c.names).length : 0;
    if (all > HOLDS) bad.push(`line and brief are ${all} characters together with their figures in, ${HOLDS} at most`);
    if (words(p.more) > MORE + 5) bad.push(`"more" is ${words(p.more)} words, ${MORE} at most`);
    if (!p.about) bad.push('"about" is missing');
    if (p.until && !(UNTIL as readonly string[]).includes(p.until)) bad.push(`the app can't see "${p.until}". It sees: ${UNTIL.join(', ')}`);
    if (p.number && !big.has(p.number)) bad.push(`"${p.number}" can't be the big number. These can: ${[...big].join(', ') || 'none today'}`);
    if (p.button && !(BUTTONS as readonly string[]).includes(p.button)) bad.push(`there is no button "${p.button}". There are: ${BUTTONS.join(', ')}`);
    if (p.top && !(WIDGETS as string[]).includes(p.top)) bad.push(`there is no widget "${p.top}". There are: ${WIDGETS.join(', ')}`);
    if (bad.length) { wrong.push(...bad.map((b) => `${at}: ${b}.`)); return; }
    free = to!;
    const rests = Object.fromEntries([...new Set([...namesIn(`${p.line} ${p.brief} ${p.more} ${p.why}`), ...(p.number ? [p.number] : [])])].map((n) => [n, c.names[n]]));
    pages.push({ id: `${c.id}.${i}`, from: from!, to: to!, line: p.line, more: p.more, about: p.about, why: p.why, rests, ...(p.brief ? { brief: p.brief } : {}), ...(p.until ? { until: p.until as Page['until'] } : {}), ...(p.number ? { number: p.number } : {}), ...(p.button ? { button: p.button as Page['button'] } : {}), ...(p.top ? { top: p.top as WidgetKey } : {}) });
  });
  return { wrong, pages };
}

// ── which one stands now ─────────────────────────────────

/** What a page waits for has happened. */
export function over(d: Day, u: Page['until']): boolean {
  switch (u) {
    case undefined: return false;
    case 'weighed in': return d.t.weights.has(d.key);
    case 'workout started': return d.records.some((r) => r.kind === 'session' && (r.state === 'active' || r.state === 'paused')) || over(d, 'workout finished');
    case 'workout finished': return d.t.workouts.some((w) => w.day === d.key);
    default: return d.foods.some((f) => f.day === d.key && slotOf(f.food) === u.split(' ')[0]);
  }
}
/** What a page says now, its figures in; nothing when one of them isn't what it was when the words were written. */
export function saidNow(p: Page, facts: Facts): { line: string; brief: string; more: string; why: string } | undefined {
  const now: Record<string, string> = {};
  for (const [k, was] of Object.entries(p.rests)) {
    const f = facts.list.find((x) => x.name === k);
    if (/^r\d+$/.test(k)) { now[k] = was; continue; }
    if (!f || (!f.live && f.value !== was)) return undefined;
    now[k] = f.value;
  }
  const line = fill(p.line, now);
  return { line, brief: fill(p.brief ?? '', now), more: fill(p.more, now), why: fill(p.why, now) };
}
const SHORT = /(?:^|[\s(])(?:kl|ca|dr|nr|bl\.a|f\.eks|st|vs|approx)\.$/i;
/** Its sentences: a screen with less room drops whole ones from the end, never half of one. */
export const sentences = (s: string): string[] => s.split(/(?<=[.!?…]["”’')]?)\s+(?=["“”‘’'(]?[\p{Lu}\p{N}])/u).reduce<string[]>((a, x) => { if (a.length && SHORT.test(a.at(-1)!)) a[a.length - 1] += ` ${x}`; else if (x) a.push(x); return a; }, []);
/** How many of them stand on the screen, which says itself what it had room for. */
export const stoodOf = (brief: string | undefined, text: string): number => { const all = sentences(brief ?? ''), flat = text.replace(/\s+/g, ' '); return text ? all.findIndex((_, i) => all.slice(0, i + 1).join(' ').replace(/\s+/g, ' ') === flat) + 1 : 0; };
export const standsAt = (pages: readonly Page[], d: Day): Page | undefined => pages.find((p) => d.real >= p.from && d.real < p.to && !over(d, p.until));

// ── on Home ──────────────────────────────────────────────

/** The button a page asks for, as Home's own buttons are; nothing when that is done already or can't be done now. */
function pillOf(b: Page['button'], d: Day): Pill | undefined {
  const { L } = d, slot = b?.startsWith('log ') ? (b.slice(4) as 'breakfast' | 'lunch' | 'dinner') : undefined;
  if (slot) return d.fed || d.foods.some((f) => f.day === d.key && slotOf(f.food) === slot) ? undefined : mealAsk(d, slot);
  switch (b) {
    case 'weigh in': { const w = weighRow(d); return w?.done ? undefined : w ?? { t1: L('Weight', 'Vægt'), t2: L('Step on the scale', 'Stil dig på vægten'), b: { act: 'weigh', text: 'Log' } }; }
    case 'start the workout': { const s = waitsToday(d); return s?.item?.routine ? sessionRow(d, s) : undefined; }
    case 'talk to you': return { t1: L('Your Coach', 'Din Coach'), t2: L('Say it or write it', 'Sig det eller skriv det'), b: { act: 'coach', text: L('Talk', 'Tal') } };
    case 'set the alarm': { const p = alarmRow(d); return p?.b?.act === 'alarm' ? p : undefined; }
    case 'open training': return { t1: L('Your training', 'Din træning'), t2: L('Workouts and your week', 'Pas og din uge'), b: { act: 'open', tab: 'train', text: L('Open', 'Åbn') } };
    case 'open food': return { t1: L('Your food', 'Din mad'), t2: L('What you had today', 'Det, du har fået i dag'), b: { act: 'open', tab: 'food', text: L('Open', 'Åbn') } };
    case 'open health': return { t1: L('Your health', 'Din sundhed'), t2: L('Sleep, steps and pulse', 'Søvn, skridt og puls'), b: { act: 'open', tab: 'health', text: L('Open', 'Åbn') } };
    default: return undefined;
  }
}

/** May the Coach's words stand here at all? Not while a workout runs, nor over what somebody new, or a workout left open, needs first. */
export const hasRoom = (h: HomeDay, d: Day) => !h.running && !d.talk && h.moments[h.now]?.pill?.b?.act !== 'coach' && h.moments[h.now]?.pill?.b?.act !== 'workout';

/**
 * Home with the Coach's page on it: its line, and its number and button where it chose them; the rest is the app's own.
 * `page` null: the Coach has the day and says nothing now, so the figures stand without words.
 */
export function coached(h: HomeDay, d: Day, page: Page | null, facts: Facts): HomeDay {
  if (!hasRoom(h, d)) return h;
  const said = page && saidNow(page, facts), big = said ? facts.list.find((f) => f.name === page.number)?.big : undefined, pill = said ? pillOf(page.button, d) : undefined;
  if (page && !said) return h;
  return { ...h, moments: h.moments.map((m, i) => {
    if (i !== h.now) return m;
    const { past, opens, ...rest } = m;
    return { ...rest, say: [said?.line ?? ''], ...(said?.brief ? { then: sentences(said.brief) } : {}), ...(said ? { coach: true as const } : {}), ...(big ? { n: big.n, u: big.u, l: big.l, ...(big.opens ? { opens: big.opens } : {}) } : { ...(past ? { past } : {}), ...(opens ? { opens } : {}) }), ...(pill ? { pill } : {}) };
  }) };
}

/** Names of theirs a line may hold with a figure in them: routines, what is planned, what stands in the calendar. */
export const theirNames = (d: Day, titles: readonly string[] = []): string[] =>
  [...new Set([...routineList(d.records).map((r) => r.name), ...planOn(d, d.key).items.map((i) => itemName(d, i)), ...titles].map((s) => s.trim()).filter((s) => /\d/.test(s)))].sort((a, b) => b.length - a.length);
