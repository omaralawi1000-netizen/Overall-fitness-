/**
 * What the native home is told (src/native/modules/aven-home): the day of src/home/home.ts, and every widget it can
 * show with the page it opens into, as plain data with each word and number ready to draw. The home knows no records and
 * no rules. Nothing here is made up: what nobody measured or logged is left out or said to be missing, never a zero.
 */
import type { Bodyweight, HealthDay } from '../engine/model';
import { targetsOn } from '../engine/target-days';
import { addDays, diffDays, weekdayOf } from '../engine/time';
import { weightTrend } from '../engine/bodyweight';
import { kgToDisplay } from '../engine/units';
import { sleepingHeart } from '../health/heart';
import { live, type Night } from '../health/sleep';
import { stepsNow } from '../health/steps';
import { loggedName } from '../food/library';
import { average, foodByDay } from '../food/totals';
import { liftRecords } from '../progress/lifts';
import { dayShort, weightGoal, type CardKey } from './cards';
import type { HomeDay, Running } from './home';
import { liftName, type Moment, type MomentKey, type Pill, type Press } from './moments';
import { HEALTH_GOALS } from './numbers';
import { NEAR_NIGHT, slotName } from './say';
import { smallOf, type SmallKey, type SmallTold } from './small';
import { cap, clockAt, dayName, itemName, kilos, lengthOf, mean, nextSession, nightly, num, onDay, scales, sessionsOf, shortDate, span, sportWord, weekday, type Day, type Lang } from './today';
import { mealName, slotOf, type Slot } from './usual';

export type WidgetKey = 'week' | 'sleep' | 'weight' | 'food' | 'steps' | 'heart';
export const WIDGETS: WidgetKey[] = ['week', 'sleep', 'weight', 'food', 'steps', 'heart'];
type Sign = 'run' | 'flash' | 'moon' | 'heart' | 'steps' | 'scale' | 'food' | 'goal' | 'bell' | 'week';
type Colour = 'sleep' | 'heart' | 'steps' | 'fit' | 'body' | 'food' | 'done';
export interface Row { name: string; sub?: string; value: string }
/** What a page has under the widget that grew into it: two tiles beside each other, or a list. */
export type PageCard = { tiles: { icon: Sign; tone: Colour; title: string; value: string; unit: string; sub: string }[] } | { title: string; aside?: string; rows: Row[] };
interface Base { title: string; /** the one thing it says of itself where little fits */ tile: string; say?: string; page?: PageCard[] }
/** Nothing to read in it yet: one sentence about how it gets there. */
export interface EmptyTold { title: string; tile: string; none: string }
/** Seven days, today last (`back`: they end so many days ago, because there is nothing newer); null: nobody knows. `usual` and `than`: how it compares. */
export interface BarsTold extends Base { value: string; unit: string; unitMore?: string; usual: string; than: string; /** the same where only one of the two would fit */ brief?: string; days: { n: number | null; day: string; words: string }[]; back?: number; /** its number is from an earlier day than the one he looks at: it stands paler */ old?: true }
/** Something read now and then: [days ago, value], over `span` days. `least`: the smallest difference that fills the graph. */
export interface TrendTold extends Base { value: string; unit: string; change: string; since: string; first: string; dates: string[]; span: number; least: number; points: [number, number][]; weigh?: WeighTold }
/** For the small pop-up where he scrolls to what he weighs now, all in his own unit: how far it goes, the decimal mark, what each of the points was. against: which of them it is held up against while he scrolls, and how that is said (%: by how much; a new line where it may break). */
export interface WeighTold { least: number; most: number; mark: string; was: number[]; /** what already stands on the day a weigh-in goes on now: from the day's start until five that is a new day, while Home is on yesterday */ done?: number; against: { i: number; down: string; up: string; same: string }[] }
export interface NightTold extends Base { value: string; pre: string; more: string; than: string; brief?: string; from: string; until: string; to: string; /** REM, light, deep */ kinds: [string, string][]; /** 0 awake, 1 light, 2 REM, 3 deep; minutes */ stages: [number, number][] }
export interface FoodTold extends Base { value: string; unit: string; unitMore?: string; next: string; about: string; sub: string; much: number; macros: { name: string; n: string; of: string; much: number }[]; meals: { name: string; what: string; kcal: string; eaten: boolean }[] }
export interface WeekTold extends Base { value: string; short: string; unit: string; sub: string; days: { figure: string; day: string; name: string; when: string; /** where the whole weekday has no room */ brief?: string; about: string; state: 'done' | 'now' | ''; off: number }[] }
/** One lift, for the page behind a training number: the heaviest set of each of the last times, oldest first; `aim`: the last one is still to come. */
export interface LiftTold extends Base { value: string; unit: string; change: string; than: string; tops: { kg: number; n: string; day: string }[]; aim: boolean }
export interface MomentTold { key: MomentKey; hour: number; number: string; unit: string; label: string; /** what a tap on the number opens */ page?: WidgetKey | 'lift'; /** on the food page: what this number is there */ lead?: { unit: string; sub: string }; say: string[]; /** the sentences that go on from it, where there is room */ then?: string[]; /** its sentence is the Coach's, a tap on it is told */ coach?: true; line: string; more: string; go?: string; quiet?: true; /** its button opens that widget's own small pop-up, when that widget is out; or the small one about the sport it names */ sets?: WidgetKey | 'sport'; /** a tap on the pill's words opens this small one: another hour than the one its button sets */ asks?: 'alarm'; later?: string; done?: true; /** The same number on the days before, nearest first: [it, which day]; what is said of them, and that they are there (nothing while the sentence itself is worth more). */ past?: { list: [string, string][]; say: string[]; tip: string[] } }
/** How the widgets stand until he moves them. k: which, on top of each other; s: 0 small, 1 square, 2 wide, 3 big; c: the column; p: which of them open as a pop-up. */
const FIRST: Told['first'] = [{ k: ['week'], s: 2, c: 0, p: [] }, { k: ['sleep'], s: 0, c: 0, p: [] }, { k: ['weight'], s: 0, c: 1, p: [] }, { k: ['food'], s: 1, c: 0, p: [] }, { k: ['steps'], s: 1, c: 1, p: [] }];
/** Where the sun he sees goes up and down: Aarhus, as the home has always had it. Nobody asks the phone where he is. */
const HERE = { lat: 56.2, lon: 10.2 };
export interface Told {
  lang: Lang; key: string; date: string; base: number; now: number; moments: MomentTold[]; running?: Running & { go: string; rest: string; paused: string }; finished?: { id: string; at: number };
  away: { now: string; in: string; ago: string; h: string; min: string }; tabs: string[]; all: WidgetKey[]; first: { k: WidgetKey[]; s: 0 | 1 | 2 | 3; c: 0 | 1; p: WidgetKey[] }[]; lat: number; lon: number; edit: Record<string, string | string[]>;
  widgets: { week: WeekTold | EmptyTold; sleep: NightTold | BarsTold | EmptyTold; weight: TrendTold | EmptyTold; food: FoodTold | EmptyTold; steps: BarsTold | EmptyTold; heart: TrendTold | EmptyTold }; /** no widget: only the page behind the number */ lift?: LiftTold;
  /** the small pop-ups there is something for: small.ts */ small: Partial<Record<SmallKey, SmallTold>>;
}

// ── small things all of them use ───────────────────────────

const NB = '\u00a0';
/** What belongs together stays on one line: "8 reps", "at 15:20", "i dag". */
export const tie = (s: string) => s.replace(/(\d) (?=\p{L})/gu, `$1${NB}`).replace(/\b(h|t|kl\.|set|sæt|warm-up|opvarmning|of|af) (?=\d)/g, `$1${NB}`).replace(/\b([Ii]) (?=(?:dag|morgen|går|aften|nat)\b)/g, `$1${NB}`);
/** A day where little fits: "yesterday", "Wed". */
const shortly = (d: Day, day: string) => (diffDays(d.cal, day) < 2 ? dayName(d, day) : d.L(short(d, day), short(d, day).toLowerCase()));
/** Nothing new for a week: then the seven bars end with the newest day there is, so many days ago, and not with seven gaps. */
const backTo = (d: Day, newest?: string) => { const n = newest === undefined ? 0 : diffDays(d.key, newest); return n > 6 ? n : 0; };
/** The seven days up to today, or up to so many days ago. */
const weekOf = (d: Day, back = 0) => [6, 5, 4, 3, 2, 1, 0].map((n) => addDays(d.key, -n - back));
const barDay = (d: Day, day: string, back: number) => (back ? weekday(d, day).slice(0, 3) : day === d.cal ? d.L('Today', 'I dag') : short(d, day));
const short = (d: Day, day: string) => (Math.abs(diffDays(day, d.cal)) < 7 ? weekday(d, day).slice(0, 3) : shortDate(d, day));
const list = (title: string, rows: (Row | false | undefined)[], aside?: string): PageCard[] => { const has = rows.filter((r): r is Row => !!r); return has.length ? [{ title, ...(aside ? { aside } : {}), rows: has }] : []; };
const pageOf = (...cards: PageCard[][]) => { const page = cards.flat(); return page.length ? { page } : {}; };
/** Five days under a graph of `span` days, today last. */
export const datesOf = (d: Day, long: number) => [4, 3, 2, 1, 0].map((i) => (i ? shortDate(d, addDays(d.key, -Math.round((long * i) / 4))) : cap(dayName(d, d.key))));

// ── the week ───────────────────────────────────────────────

function week(d: Day, h: HomeDay): WeekTold | EmptyTold {
  const { L } = d, w = h.week;
  if (w.go || !w.rows.length) return { title: w.t, tile: L('Pick a program', 'Vælg et program'), none: w.none };
  const mine = sessionsOf(d), first = mine.find((s) => !s.done), next = first ? undefined : nextSession(d);
  const mineWeek = d.t.weekOf(d.key), done = d.t.workouts.filter((x) => d.t.weekOf(x.day) === mineWeek).length + d.t.practices.filter((p) => p.sport && !p.partOf && d.t.weekOf(p.day) === mineWeek).length;
  const planned = d.plan.filter((p) => d.t.weekOf(p.day) === mineWeek).flatMap((p) => p.items).filter((i) => i.state !== 'off').length;
  const lately = d.t.workouts.filter((x) => diffDays(d.key, x.day) < 7 && x.day <= d.key).length + d.t.practices.filter((p) => p.sport && !p.partOf && diffDays(d.key, p.day) < 7 && p.day <= d.key).length;
  const time = first?.timed && d.real < first.end ? clockAt(first.at) : undefined, at = (t: string) => L(`at ${t}`, `kl. ${t}`);
  const what = first ? { value: first.name, short: time ?? L('today', 'i dag'), unit: time ? `${L('today', 'i dag')} ${at(time)}` : L('today', 'i dag') }
    : next ? { value: itemName(d, next), short: diffDays(next.day, d.cal) > 1 ? L(short(d, next.day), short(d, next.day).toLowerCase()) : dayName(d, next.day), unit: `${onDay(d, next.day)}${next.time ? ` ${at(next.time)}` : ''}` }
      : { value: num(d, done), short: L('done', 'klaret'), unit: L('done this week', 'klaret i denne uge') };
  const when = (day: string, t: string) => (day === d.cal && t ? t : [cap(dayName(d, day)), t].filter(Boolean).join(' '));
  const longs = new Map(w.rows.filter((r) => r.long).map((r) => [r.name, r.long]));
  const ahead = d.plan.filter((p) => p.day > d.key).flatMap((p) => p.items).filter((i) => i.state === 'planned').slice(0, 6);
  const past = [...d.t.workouts.map((x) => ({ day: x.day, at: x.at, name: x.name.trim() || L('Workout', 'Træning'), min: x.minutes.value })), ...d.t.practices.filter((p) => p.sport && !p.partOf).map((p) => ({ day: p.day, at: p.startAt ?? 0, name: p.name ?? sportWord(d, p.type), min: p.minutes.value }))]
    .filter((x) => x.day <= d.key).sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1)).slice(0, Math.max(5, done));   // every one the number counts
  const share = planned >= done && planned ? L(`${done} of ${planned}`, `${done} af ${planned}`) : '';
  // the same number never stands there twice: then one line has it and the sentence says only what comes
  const twice = lately === done && w.then !== undefined, within = past.slice(0, done).reduce((a, x) => a + (x.min ?? 0), 0);
  return { title: w.t, tile: planned >= done && planned ? L(`${done} of ${planned}`, `${done} af ${planned}`) : L(`${done} done`, `${done} klaret`), ...what,
    sub: !twice ? L(`${lately} session${lately === 1 ? '' : 's'} in the last 7 days`, `${lately} pas de sidste 7 dage`) : !first && !next ? (within ? L(`${lengthOf(d, within)} in all`, `${lengthOf(d, within)} i alt`) : L('in the last 7 days', 'de sidste 7 dage')) : L(`${share || done} done this week`, `${share || done} klaret i denne uge`), say: tie(twice ? w.then! : w.say[0]),
    days: w.rows.map((r, i) => ({ figure: r.fig, day: r.day, name: r.name, when: i && w.rows[i - 1].on === r.on ? r.right : r.state === 'done' ? cap(dayName(d, r.on)) : when(r.on, r.right), ...(r.state !== 'done' && r.right && r.on !== d.cal ? { brief: `${dayShort(d, r.on)} ${r.right}` } : {}), about: r.long, state: r.state === 'next' ? '' : r.state, off: diffDays(r.on, d.key) })),
    ...pageOf(list(L('Coming up', 'På vej'), ahead.map((i) => ({ name: itemName(d, i), sub: cap(dayName(d, i.day)) + (i.time ? ` ${at(i.time)}` : ''), value: longs.get(itemName(d, i)) ?? '' }))),
      list(L('Done lately', 'Klaret for nylig'), past.map((x) => ({ name: x.name, sub: cap(dayName(d, x.day)), value: x.min ? lengthOf(d, x.min) : '' })))) };
}

// ── sleep ──────────────────────────────────────────────────

const KIND = { awake: 0, light: 1, rem: 2, deep: 3 } as const;
/** The night's stages in order; undefined when the source didn't tell them for (nearly) the whole night. */
function stagesOf(n: Night): [number, number][] | undefined {
  const all = n.stageList; if (!all?.length) return undefined;
  const min = all.reduce((a, s) => a + s.min, 0), blind = all.reduce((a, s) => a + (s.stage === 'asleep' ? s.min : 0), 0);
  if (blind > min * 0.1 || !all.some((s) => s.stage === 'deep' || s.stage === 'rem')) return undefined;
  const out: [number, number][] = [];
  let until = all[0].at;
  for (const s of all) {
    // up between two pieces of the night: that time belongs in the picture too, or its hours don't fit under it
    const up = (s.at - until) / 60_000; if (up >= 1) out.push([KIND.awake, up]); until = s.at + s.min * 60_000;
    const k = s.stage === 'asleep' ? 0 : KIND[s.stage], last = out.at(-1); if (last && (last[0] === k || s.min < 1)) last[1] += s.min; else out.push([k, s.min]);
  }
  return out.map(([k, m]) => [k, Math.round(m * 10) / 10]);
}
/** The week's nights beside each other. */
export function weekNights(home: Day): Pick<BarsTold, 'days' | 'back'> {
  const d = nightly(home), by = new Map(d.nights.map((x) => [x.day, x.minutes])), back = backTo(d, d.nights[0]?.day);
  return { days: weekOf(d, back).map((x) => ({ n: by.get(x) ?? null, day: barDay(d, x, back), words: by.has(x) ? span(by.get(x)!) : '' })), ...(back ? { back } : {}) };
}
function sleep(home: Day, h: HomeDay): NightTold | BarsTold | EmptyTold {
  const d = nightly(home), { L } = d, card = h.cards.sleep, title = L('Sleep', 'Søvn');
  if (card.go) return { title, tile: L('No nights yet', 'Ingen nætter endnu'), none: L('Sleep with your watch on, or tap to add last night.', 'Sov med uret på, eller tryk og skriv nattens søvn.') };
  const ln = d.sleep.lastNight, n = ln.state === 'known' ? ln.night : undefined, normal = d.sleep.normal, off = n && normal ? n.minutes - normal.minutes : undefined, near = off !== undefined && Math.abs(off) < NEAR_NIGHT;
  const timed = n && n.start !== undefined && n.end !== undefined && !n.napsInside ? { from: clockAt((d.hourOf(n.start) + 24) % 24), until: clockAt((d.hourOf(n.end) + 24) % 24) } : undefined;
  const more = off === undefined ? '' : near ? L('Your usual', 'Som normalt') : `${lengthOf(d, Math.round(Math.abs(off) / 5) * 5)} ${off > 0 ? L('more', 'mere') : L('less', 'mindre')}`, than = off === undefined ? '' : near ? L('night', 'nat') : L('than usual', 'end normalt');
  // on the square one there is no room for "than usual", and "1 h 15 less" alone doesn't say less than what
  const brief = n && normal ? { brief: L(`usually ${lengthOf(d, normal.minutes)}`, `normalt ${lengthOf(d, normal.minutes)}`) } : {};
  const usual = (m?: number) => (m === undefined ? '' : L(`usually ${clockAt(m / 60)}`, `normalt ${clockAt(m / 60)}`)), nights = d.nights.filter((x) => x.day < d.key).slice(0, 6);
  const page = pageOf(timed ? [{ tiles: [{ icon: 'moon', tone: 'sleep', title: L('Fell asleep', 'Faldt i søvn'), value: timed.from, unit: '', sub: usual(normal?.bed) }, { icon: 'bell', tone: 'sleep', title: L('Woke up', 'Vågnede'), value: timed.until, unit: '', sub: usual(normal?.wake) }] }] : [],
    list(L('The nights before', 'Nætterne før'), nights.map((x) => ({ name: cap(dayName(d, x.day)), value: lengthOf(d, x.minutes) })), normal && L(`usually ${lengthOf(d, normal.minutes)} asleep`, `normalt ${lengthOf(d, normal.minutes)} søvn`)));   // without the time awake, so less than from the one usual time to the other
  const stages = n && timed && stagesOf(n), sum = (k: number) => lengthOf(d, stages!.reduce((a, [x, m]) => a + (x === k ? m : 0), 0));
  if (n && timed && stages) return { title, tile: span(n.minutes), value: lengthOf(d, n.minutes), pre: L('You slept', 'Du sov'), more: more || lengthOf(d, n.minutes), than: than || L('last night', 'i nat'), ...brief, say: tie(card.say[0]), ...timed, to: L('to', 'til'), kinds: [['REM', sum(2)], [L('Light', 'Let'), sum(1)], [L('Deep', 'Dyb'), sum(3)]], stages, ...page };
  // a night without stages: the week's nights beside each other. A night the watch cut short is still last night, with what it got
  const piece = ln.state === 'partial' ? { minutes: ln.recordedMin, unit: L('last night', 'i nat'), usual: L('Maybe more', 'Måske mere'), than: L('than the watch got', 'end uret fik'), brief: L('maybe more', 'måske mere') } : !d.nights.length && ln.state === 'missing' && ln.napMin ? { minutes: ln.napMin, unit: L('a nap', 'en lur'), usual: '', than: '' } : undefined;
  if (piece) { const { minutes, ...said } = piece; return { title, tile: card.v, value: lengthOf(d, minutes), ...said, say: tie(card.say[0]), ...weekNights(d), ...page }; }
  // without last night: the newest one there is, by its own day
  const newest = n ?? d.nights[0], value = lengthOf(d, newest.minutes);
  return { title, tile: n ? span(n.minutes) : card.v, value, unit: n ? L('last night', 'i nat') : shortly(d, newest.day), usual: n ? more : '', than: n ? than : '', ...brief, say: tie(card.say[0]), ...weekNights(d), ...(n ? {} : { old: true as const }), ...page };
}

// ── weight ─────────────────────────────────────────────────

function weight(d: Day, h: HomeDay): TrendTold | EmptyTold {
  const { L } = d, card = h.cards.weight, title = L('Weight', 'Vægt'), u = d.unit;
  const all = [...d.t.weights.keys()].filter((x) => x <= d.key).sort(), kg = (x: string) => d.t.weights.get(x)!.kg;
  if (!all.length) return { title, tile: L('Add your first', 'Skriv din første'), none: card.say[0] };
  // four weeks; further back when there is little in them and more before. Today's weigh-in doesn't count for that: with it the widget goes on in the same stretch of time
  const before = (n: number) => all.filter((x) => x !== d.key && diffDays(d.key, x) < n).length, stretch = [28, 84, 365].find((n) => before(n) > 1 || before(n) === before(365))!;
  const long = all.some((x) => diffDays(d.key, x) < stretch) ? stretch : Math.max(28, Math.min(365, diffDays(d.key, all.at(-1)!) + 7));
  const days = all.filter((x) => diffDays(d.key, x) < long), shown = days.length ? days : [all.at(-1)!], first = shown[0], now = shown.at(-1)!, by = kg(now) - kg(first), one = shown.length < 2, still = Math.abs(by) < 0.1;
  const trend = weightTrend(d.t.weights, d.key), rate = trend?.kgPerWeek ?? 0, aim = weightGoal(d), goal = aim?.kg, ago = diffDays(d.key, first);
  return { title, tile: `${scales(d, kg(now))} ${u}`, value: scales(d, kg(now)), unit: u, change: one ? '' : still ? L('Steady', 'Stabil') : L(`${kilos(d, Math.abs(by))} ${u} ${by < 0 ? 'down' : 'up'}`, `${kilos(d, Math.abs(by))} ${u} ${by < 0 ? 'ned' : 'op'}`),
    since: one ? (now === d.key ? '' : onDay(d, now)) : ago >= 25 && ago < 28 ? L('in 4 weeks', 'på 4 uger') : L(`since ${shortDate(d, first)}`, `siden ${shortDate(d, first)}`), say: tie(card.say[0]), first: scales(d, kg(first)), dates: datesOf(d, long), span: long, least: 0.4,
    points: shown.map((x) => [diffDays(d.key, x), Math.round(kg(x) * 100) / 100]), weigh: weigh(d, shown, kg),
    ...pageOf(list(L('Where it’s going', 'Hvor det går hen'), [trend && { name: L('Your pace', 'Dit tempo'), value: Math.abs(rate) < 0.1 ? L('Steady', 'Stabil') : L(`${kilos(d, Math.abs(rate))} ${u} ${rate < 0 ? 'down' : 'up'} a week`, `${kilos(d, Math.abs(rate))} ${u} ${rate < 0 ? 'ned' : 'op'} om ugen`) }, goal !== undefined && { name: L('Your goal', 'Dit mål'), ...(aim!.reached ? { sub: L('Reached', 'Nået') } : {}), value: `${kilos(d, goal)} ${u}` },
      goal !== undefined && !aim!.reached && Math.abs(goal - kg(now)) >= 0.1 && { name: L('To go', 'Mangler'), value: `${kilos(d, Math.abs(goal - kg(now)))} ${u}` }]),
      list(L('Weigh-ins', 'Vejninger'), all.slice(-6).reverse().map((x) => ({ name: cap(dayName(d, x)), value: `${scales(d, kg(x))} ${u}` })))) };
}

/** Held up against a week ago, or the last time before today when there is none from then; and against where the line begins, when that is some weeks back. */
function weigh(d: Day, shown: string[], kg: (day: string) => number): WeighTold {
  const { L } = d, own = (x: number) => Math.round(kgToDisplay(x, d.unit) * 10) / 10, ago = shown.map((x) => diffDays(d.key, x)), since = (i: number) => shortDate(d, shown[i]);
  const week = ago.reduce((a, n, i) => (n >= 5 && n <= 10 && (a < 0 || Math.abs(n - 7) <= Math.abs(ago[a] - 7)) ? i : a), -1), before = ago.reduce((a, n, i) => (n > 0 ? i : a), -1), near = week < 0 ? before : week;
  const said = (i: number, now: string, then: string) => ({ i, down: L(`Down %\n${now}`, `% ned\n${now}`), up: L(`Up %\n${now}`, `% op\n${now}`), same: L(`Same as ${then}`, `Samme som ${then}`) });
  const at = d.records.filter((r): r is Bodyweight => r.kind === 'bodyweight' && r.day === d.cal).sort((a, b) => a.at - b.at).at(-1);
  return { least: Math.ceil(kgToDisplay(30, d.unit) * 10) / 10, most: Math.floor(kgToDisplay(300, d.unit) * 10) / 10, mark: L('.', ','), was: shown.map((x) => own(kg(x))), ...(at ? { done: own(at.kg) } : {}), against: [
    ...(near < 0 ? [] : [near === week ? said(near, L('this week', 'på en uge'), L('last week', 'for en uge siden')) : said(near, L(`since ${since(near)}`, `siden ${since(near)}`), since(near))]),
    ...(near > 0 && ago[0] >= 18 ? [ago[0] >= 25 && ago[0] < 28 ? said(0, L('in four weeks', 'på fire uger'), L('four weeks ago', 'for fire uger siden')) : said(0, L(`since ${since(0)}`, `siden ${since(0)}`), since(0))] : [])] };
}

// ── food ───────────────────────────────────────────────────

function food(d: Day, h: HomeDay): FoodTold | EmptyTold {
  const { L } = d, card = h.cards.food, title = L('Food', 'Mad');
  if (card.go) return { title, tile: L('Nothing yet', 'Intet endnu'), none: L('Log what you eat and your day shows here.', 'Log, hvad du spiser, så står din dag her.') };
  const by = foodByDay(d.records, d.dayStart, addDays(d.key, -7), d.key), sum = by.get(d.key), least = !!sum?.missing.includes('kcal'), kcal = sum?.sum.kcal !== undefined ? Math.round(sum.sum.kcal) : d.fed && !least ? 0 : undefined; // a day marked complete with nothing in it is 0, as in Food
  const aims = targetsOn(d.settings, d.key), goal = d.kcalGoal && Math.round(d.kcalGoal), left = goal ? goal - (kcal ?? 0) : 0, over = d.cal !== d.key, avg = average([1, 2, 3, 4, 5, 6, 7].flatMap((n) => by.get(addDays(d.key, -n)) ?? []), 'kcal');
  const eaten = d.foods.filter((f) => f.day === d.key), mine = (s: Slot) => eaten.filter((f) => slotOf(f.food) === s).map((f) => f.food), SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
  const usualAt = (s: Slot) => ({ breakfast: 7.5, lunch: 12, dinner: 19, snack: 15 })[s], hour = (s: Slot) => { const m = mine(s); return m.length ? Math.min(...m.map((f) => d.hourOf(f.at))) : (d.mealTimes[s] ?? usualAt(s) * 60) / 60; };
  const meals = SLOTS.filter((s) => s !== 'snack' || mine(s).length).map((s) => { const m = mine(s), u = d.meals[s], k = m.length && m.every((f) => f.nutrients.kcal !== undefined) ? Math.round(m.reduce((a, f) => a + f.nutrients.kcal!, 0)) : !m.length && !d.fed ? u?.kcal : undefined;
    return { slot: s, at: hour(s), name: m.length ? mealName(m, d.lang) : u && !d.fed ? u.name[d.lang] : slotName(d, s), what: m.length || (u && !d.fed) ? slotName(d, s) : L('Not logged', 'Ikke logget'), kcal: k === undefined ? '' : num(d, k), eaten: m.length > 0, usual: !m.length && !!u && !d.fed }; }).sort((a, b) => a.at - b.at);
  const next = over ? undefined : meals.find((m) => m.usual && m.at > d.real - 1.5), three = meals.slice(Math.max(0, Math.min(meals.length - 3, meals.findIndex((m) => !m.eaten) < 0 ? 9 : meals.findIndex((m) => !m.eaten) - 1)));
  const macro = (name: string, k: 'protein' | 'carbs' | 'fat') => { const v = sum?.sum[k] ?? (d.fed && !sum?.missing.includes(k) ? 0 : undefined), aim = aims[k]; return { name, n: v === undefined ? '–' : num(d, Math.round(v)), of: aim ? L(`of ${num(d, Math.round(aim))} g`, `af ${num(d, Math.round(aim))} g`) : 'g', much: aim && v !== undefined ? Math.round((v / aim) * 1000) / 1000 : 0 }; };
  const on = onDay(d, d.key), all = L('at least ', 'mindst '), ate = kcal === undefined ? L('Nothing logged yet', 'Intet logget endnu') : goal ? cap(L(`${least ? all : ''}${num(d, kcal)} of ${num(d, goal)} eaten`, `${least ? all : ''}${num(d, kcal)} af ${num(d, goal)} spist`)) : cap(L(`${least ? all : ''}${num(d, kcal)} eaten`, `${least ? all : ''}${num(d, kcal)} spist`));
  const head = over ? { value: kcal === undefined ? L('Nothing', 'Intet') : num(d, kcal), unit: kcal === undefined ? L('logged', 'logget') : 'kcal', unitMore: on }
    : goal ? (kcal === undefined ? { value: num(d, goal), unit: L('kcal left', 'kcal igen') } : left >= 0 ? { value: num(d, left), unit: L('kcal left', 'kcal igen') } : { value: num(d, -left), unit: L('kcal over', 'kcal over') })
      : kcal !== undefined ? { value: num(d, kcal), unit: 'kcal', unitMore: L('so far', 'indtil nu') } : { value: L('Nothing', 'Intet'), unit: L('logged', 'logget'), unitMore: L('today', 'i dag') };
  const foods = [...eaten].sort((a, b) => a.food.at - b.food.at).slice(-10);
  return { title, tile: over || kcal === undefined ? (kcal === undefined ? L('Nothing yet', 'Intet endnu') : `${num(d, kcal)} kcal`) : goal ? `${num(d, Math.abs(left))} ${left >= 0 ? L('left', 'igen') : L('over', 'over')}` : `${num(d, kcal)} kcal`, ...head, next: next?.name ?? '', about: next ? L('next', 'næste') : '', sub: ate, say: tie(card.say[0]), much: goal && kcal !== undefined ? Math.round((kcal / goal) * 1000) / 1000 : 0,
    macros: [macro('Protein', 'protein'), macro(L('Carbs', 'Kulhydrat'), 'carbs'), macro(L('Fat', 'Fedt'), 'fat')], meals: three.map(({ name, what, kcal: k, eaten: e }) => ({ name, what, kcal: k, eaten: e })),
    ...pageOf(list(over ? cap(on) : L('Eaten today', 'Spist i dag'), foods.map((f) => ({ name: loggedName(f.food, d.lang), sub: slotName(d, slotOf(f.food)), value: f.food.nutrients.kcal === undefined ? '' : num(d, Math.round(f.food.nutrients.kcal)) })), foods.length ? 'kcal' : undefined),
      list(L('The last 7 days', 'De sidste 7 dage'), [avg && { name: L('On average', 'I snit'), sub: L(`${avg.days} logged day${avg.days === 1 ? '' : 's'}`, `${avg.days} ${avg.days === 1 ? 'logget dag' : 'loggede dage'}`), value: num(d, avg.value) }, !!goal && { name: L('Your goal', 'Dit mål'), value: num(d, goal) }], 'kcal')) };
}

// ── steps ──────────────────────────────────────────────────

function steps(d: Day, h: HomeDay): BarsTold | EmptyTold {
  const { L } = d, card = h.cards.move, title = L('Steps', 'Skridt');
  if (card.go) return { title, tile: L('No steps yet', 'Ingen skridt endnu'), none: card.say[0] };
  const known = stepsNow(d.records, { today: d.key, now: d.now, tz: d.tz }), by = new Map(known.days.map((x) => [x.day, x.steps])), now = known.today, newest = known.days.at(-1), back = now === undefined ? backTo(d, newest?.day) : 0, days = weekOf(d, back), before = days.slice(0, 6).flatMap((x) => by.get(x) ?? []), over = d.cal !== d.key;
  const week = days.map((x) => ({ n: (x === d.key ? now : by.get(x)) ?? null, day: barDay(d, x, back) })), avg = before.length > 1 ? Math.round(mean(before)) : undefined;
  const rows = live<HealthDay>(d.records, 'healthDay').filter((x) => x.day && x.day <= d.key), top = (xs: { day: string; steps: number }[]) => xs.reduce<{ day: string; steps: number } | undefined>((a, x) => (!a || x.steps > a.steps ? x : a), undefined);
  const seven = days.flatMap((x) => { const n = x === d.key ? now : by.get(x); return n === undefined ? [] : [{ day: x, steps: n }]; }), best = top(seven), ever = top(rows.flatMap((x) => (x.steps ? [{ day: x.day!, steps: x.steps }] : [])));
  const full = new Map(rows.filter((x) => days.slice(0, 6).includes(x.day!)).sort((a, b) => a.updatedAt - b.updatedAt).map((x) => [x.day!, x])), km = [...full.values()].flatMap((x) => (x.distanceM ? [x.distanceM] : [])), burnt = [...full.values()].flatMap((x) => (x.activeKcal ? [x.activeKcal] : []));
  const miles = d.settings?.units.distance === 'mi', far = (m: number) => num(d, m / (miles ? 1609.34 : 1000), 1), a = back ? L('a day that week', 'om dagen i den uge') : L('a day this week', 'om dagen i ugen');
  const weekdays = [1, 2, 3, 4, 5, 6, 0].flatMap((w) => { const xs = known.days.filter((x) => weekdayOf(x.day) === w); return xs.length > 2 ? [{ day: weekday(d, xs[0].day), steps: Math.round(mean(xs.map((x) => x.steps))) }] : []; });
  const more = top(weekdays), less = weekdays.length === 7 ? weekdays.reduce((p, x) => (x.steps < p.steps ? x : p)) : undefined;
  const head = now !== undefined ? { value: num(d, now), ...(over ? { unit: shortly(d, d.key) } : { unit: L('so far', 'indtil nu'), unitMore: L('today', 'i dag') }) } : { value: num(d, newest!.steps), unit: shortly(d, newest!.day) };
  return { title, tile: num(d, now ?? newest!.steps), ...head, usual: avg === undefined ? '' : L(`${num(d, avg)} a day`, `${num(d, avg)} om dagen`), than: avg === undefined ? '' : L(`in the ${before.length} days before`, `de ${before.length} dage før`), say: tie(card.say[0]), days: week.map((x) => ({ ...x, words: x.n === null ? '' : num(d, x.n) })), ...(back ? { back } : {}), ...(now === undefined ? { old: true as const } : {}),
    ...pageOf(km.length && burnt.length ? [{ tiles: [{ icon: 'run', tone: 'steps', title: L('Distance', 'Distance'), value: far(mean(km)), unit: miles ? 'mi' : 'km', sub: a }, { icon: 'flash', tone: 'fit', title: L('Burned', 'Forbrændt'), value: num(d, Math.round(mean(burnt))), unit: 'kcal', sub: a }] }] : [],
      list(L('Best days', 'Bedste dage'), [!back && best && best.day !== ever?.day && { name: L('Best of the last 7 days', 'Ugens bedste'), sub: cap(dayName(d, best.day)), value: num(d, best.steps) }, ever && { name: L('Best ever', 'Bedste nogensinde'), sub: cap(diffDays(d.key, ever.day) < 300 ? dayName(d, ever.day) : `${shortDate(d, ever.day)} ${ever.day.slice(0, 4)}`), value: num(d, ever.steps) },
        !back && { name: L(`Days over ${num(d, HEALTH_GOALS.steps)}`, `Dage over ${num(d, HEALTH_GOALS.steps)}`), value: L(`${seven.filter((x) => x.steps >= HEALTH_GOALS.steps).length} of ${seven.length}`, `${seven.filter((x) => x.steps >= HEALTH_GOALS.steps).length} af ${seven.length}`) }, !km.length || !burnt.length ? !!km.length && { name: L('Distance', 'Distance'), sub: a, value: `${far(mean(km))} ${miles ? 'mi' : 'km'}` } : undefined]),
      less && more ? list(L('Your usual week', 'Din normale uge'), [{ name: L('Most', 'Mest'), sub: more.day, value: num(d, more.steps) }, { name: L('Least', 'Mindst'), sub: less.day, value: num(d, less.steps) }], L('last 8 weeks', 'sidste 8 uger')) : []) };
}

// ── heart ──────────────────────────────────────────────────

/** His fitness where a watch measures it, else his pulse at rest, else his pulse asleep. */
function heart(d: Day, h: HomeDay): TrendTold | EmptyTold {
  const { L } = d, card = h.cards.heart, from = addDays(d.key, -84), rows = live<HealthDay>(d.records, 'healthDay').filter((x) => x.day && x.day > from && x.day <= d.key).sort((a, b) => (a.day === b.day ? a.updatedAt - b.updatedAt : a.day! < b.day! ? -1 : 1));
  const of = (k: 'vo2max' | 'restHr') => [...new Map(rows.flatMap((x) => (x[k] ? [[x.day!, x[k]] as [string, number]] : [])))], fit = of('vo2max'), rest = of('restHr'), asleep = sleepingHeart(d.t).nights.filter((n) => n.day > from).map((n) => [n.day, n.bpm] as [string, number]);
  const kind = fit.length ? 'fit' : rest.length ? 'rest' : 'asleep', all = kind === 'fit' ? fit : kind === 'rest' ? rest : asleep, title = kind === 'fit' ? L('Fitness', 'Kondition') : L('Heart', 'Puls');
  if (!all.length) return { title: L('Heart', 'Puls'), tile: L('No data yet', 'Ingen data endnu'), none: L('Your heart and fitness show up here from your watch.', 'Din puls og kondition vises her fra dit ur.') };
  // four weeks of a pulse say enough; fitness moves slowly
  const long = kind !== 'fit' && all.filter(([x]) => diffDays(d.key, x) < 28).length > 5 ? 28 : Math.max(28, Math.min(84, Math.ceil((diffDays(d.key, all[0][0]) + 1) / 7) * 7)), shown = all.filter(([x]) => diffDays(d.key, x) < long), [start, was] = shown[0], [end, now] = shown.at(-1)!;
  const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)], earlier = shown.slice(0, -1).map(([, v]) => v), usual = earlier.length >= 7 ? Math.round(mid(earlier)) : undefined, digits = kind === 'fit' ? 1 : 0;
  const by = kind === 'fit' ? now - was : usual === undefined ? 0 : Math.round(now) - usual, told = kind === 'fit' ? shown.length > 1 && diffDays(end, start) >= 14 : usual !== undefined, unit = kind === 'fit' ? L('fitness', 'i kondital') : kind === 'rest' ? L('bpm at rest', 'slag i hvile') : L('bpm asleep', 'slag i søvne');
  const change = !told ? '' : Math.abs(by) < (kind === 'fit' ? 0.05 : 1) ? L('Steady', 'Stabil') : kind === 'fit' ? L(`${num(d, Math.abs(by), 1)} ${by > 0 ? 'up' : 'down'}`, `${num(d, Math.abs(by), 1)} ${by > 0 ? 'op' : 'ned'}`) : L(`${Math.abs(by)} ${by > 0 ? 'over' : 'under'}`, `${Math.abs(by)} ${by > 0 ? 'over' : 'under'}`);
  const value = num(d, now, digits), bpm = L('bpm', 'slag'), pulse = kind === 'fit' ? (rest.length ? rest : asleep) : [], vals = shown.map(([, v]) => v), low = Math.min(...vals), high = Math.max(...vals), dayOf = (v: number) => shown.find((x) => x[1] === v)![0];
  return { title, tile: kind === 'fit' ? value : `${value} ${bpm}`, value, unit, change, since: !told ? '' : kind === 'fit' ? L(`since ${shortDate(d, start)}`, `siden ${shortDate(d, start)}`) : L(`your usual ${usual}`, `dine normale ${usual}`), say: tie(card.say[0]), first: num(d, was, digits), dates: datesOf(d, long), span: long, least: kind === 'fit' ? 2 : 8,
    points: shown.map(([x, v]) => [diffDays(d.key, x), v]),
    ...pageOf(list(L(`In ${long / 7} weeks`, `På ${long / 7} uger`), [low !== high && { name: L('Highest', 'Højest'), sub: cap(dayName(d, dayOf(high))), value: num(d, high, digits) }, low !== high && { name: L('Lowest', 'Lavest'), sub: cap(dayName(d, dayOf(low))), value: num(d, low, digits) },
      !!pulse.length && { name: rest.length ? L('Pulse at rest', 'Hvilepuls') : L('Pulse asleep', 'Puls i søvne'), sub: cap(dayName(d, pulse.at(-1)![0])), value: `${num(d, pulse.at(-1)![1])} ${bpm}` }])) };
}

// ── one lift ───────────────────────────────────────────────

function lift(d: Day, m: Moment, running: boolean): LiftTold | undefined {
  const { L } = d, o = typeof m.opens === 'object' ? m.opens : undefined, x = o && d.t.info(o.lift);
  if (!o || x?.logType !== 'weightReps') return undefined;
  const all = (d.t.byLift.get(o.lift) ?? []).flatMap((e) => { const top = e.sets.filter((s) => s.kg && s.reps !== 0).sort((a, b) => b.kg! - a.kg! || (b.reps ?? 0) - (a.reps ?? 0))[0]; return top && e.workout.day <= d.key ? [{ day: e.workout.day, kg: top.kg!, reps: top.reps, sets: e.sets.length }] : []; });
  const done = !running && all.at(-1)?.day === d.key && all.at(-1)!.kg === o.kg, before = done ? all.slice(0, -1) : all, last = before.at(-1), by = last ? o.kg - last.kg : 0, far = `${kilos(d, Math.abs(by))} ${d.unit}`, set = (r: { kg: number; reps?: number }) => `${kilos(d, r.kg)} ${d.unit}${r.reps ? ` × ${r.reps}` : ''}`;
  const best = liftRecords(d.t, o.lift), heavy = best.find((r) => r.kind === 'heaviest'), one = best.find((r) => r.kind === 'e1rm');
  return { title: cap(liftName(d, x)), tile: `${m.n} ${d.unit}`, value: m.n, unit: o.reps ? L(`${d.unit} for ${o.reps} reps`, `${d.unit}, ${o.reps} reps`) : d.unit, change: !last ? '' : Math.abs(by) < 0.05 ? L('The same', 'Det samme') : far, than: !last ? '' : Math.abs(by) < 0.05 ? L('as last time', 'som sidst') : by > 0 ? L('more than last time', 'mere end sidst') : L('less than last time', 'mindre end sidst'),
    say: tie(m.past?.say[0] ?? m.say.at(-1)!), aim: !done, tops: [...before.slice(-7).map((r) => ({ kg: r.kg, n: kilos(d, r.kg), day: shortDate(d, r.day) })), { kg: o.kg, n: m.n, day: done ? cap(dayName(d, d.key)) : L('Next', 'Næste') }],
    ...pageOf(list(L('Your best', 'Dit bedste'), [heavy && { name: L('Heaviest set', 'Tungeste sæt'), sub: cap(dayName(d, heavy.day)), value: set({ kg: heavy.value, reps: heavy.set.reps }) }, one && { name: L('Best for one rep', 'Bedste til én gentagelse'), sub: L('worked out from your sets', 'regnet ud fra dine sæt'), value: `${kilos(d, one.value)} ${d.unit}` }]),
      list(L('Times before', 'Gangene før'), before.slice(-6).reverse().map((r) => ({ name: cap(dayName(d, r.day)), sub: L(`${r.sets} set${r.sets === 1 ? '' : 's'}`, `${r.sets} sæt`), value: set(r) })))) };
}

// ── all of it ──────────────────────────────────────────────

const pill = (p: Pill | null) => (p ? { line: p.t1, more: p.t2, ...(p.b ? { go: p.b.text, ...(p.b.quiet ? { quiet: true as const } : {}), ...(p.b.act === 'weigh' ? { sets: 'weight' as const } : p.b.act === 'sport' ? { sets: 'sport' as const } : p.b.act === 'alarm' ? { asks: 'alarm' as const } : {}) } : {}), ...(p.right ? { later: p.right } : {}), ...(p.done && !p.b ? { done: true as const } : {}) } : { line: '', more: '' });
export function toldOf(h: HomeDay, d: Day): Told {
  const L = <T>(en: T, da: T): T => (h.lang === 'da' ? da : en), widgets = { week: week(d, h), sleep: sleep(d, h), weight: weight(d, h), food: food(d, h), steps: steps(d, h), heart: heart(d, h) };
  const lifted = h.moments.map((m) => lift(d, m, !!h.running)).find((x) => x);
  const lead = (m: Moment) => {
    const f = widgets.food, p = 'none' in f ? undefined : f.macros[0]!; if ('none' in f || !p || opens(m) !== 'food') return {};
    const ate = p.n === '–' ? f.sub : `${p.n} ${p.of} ${L('eaten', 'spist')}`, rest = f.unitMore || !f.unit.startsWith('kcal') ? '' : `, ${f.value} ${f.unit}`;
    const all = `${m.u} ${m.l.replace(/\n/g, ' ')}`, long = m.n.length * 3 + all.length > 32, [first = '', ...more] = m.l.split('\n'), then = cap(more.join(' '));   // on one line beside the number, or what it is first and the rest under it
    if (m.u !== 'g') return { lead: { unit: long ? L('kcal left', 'kcal tilbage') : all, sub: f.sub } };
    return { lead: long ? { unit: `g ${p.n === '–' && first === 'protein' ? L('protein left', 'protein tilbage') : first.replace(/,$/, '')}`, sub: p.n !== '–' ? `${then}, ${ate}` : /^(After|Efter) /.test(then) ? then : f.sub } : { unit: all, sub: ate + rest } };
  };
  const opens = (m: Moment): WidgetKey | 'lift' | undefined => {
    const id = !m.n ? undefined : m.opens === 'week' ? 'week' : m.opens ? lifted && ('lift' as const) : m.u === 'g' || m.u === 'kcal' ? 'food' : m.u === 'min' && (m.key === 'morning' || m.key === 'night') ? 'sleep' : m.key === 'morning' && m.u === d.unit ? 'weight' : undefined;
    return id && id !== 'lift' && 'none' in widgets[id] ? undefined : id;
  };
  // what a workout just finished says, a new best too, is never swapped for a hint within the hour
  const proud = (m: Moment) => m.key === 'training' && !!h.finished && d.now - h.finished.at < 3_600_000;
  return {
    lang: h.lang, key: h.key, date: h.date, base: h.base, now: h.now, ...(h.running ? { running: { ...h.running, go: L('Open', 'Åbn'), rest: L('Rest', 'Pause'), paused: L('Paused', 'På pause') } } : {}), ...(h.finished ? { finished: h.finished } : {}),
    moments: h.moments.map((m) => ({ key: m.key, hour: m.at, number: m.n, unit: m.u, label: m.l, ...(opens(m) ? { page: opens(m), ...lead(m) } : {}), say: m.say.map(tie), ...(m.then ? { then: m.then.map(tie) } : {}), ...(m.coach ? { coach: true as const } : {}), ...pill(m.pill), ...(m.past ? { past: { list: m.past.list.map((x) => [x.n, x.when] as [string, string]), say: m.past.say.map(tie), tip: proud(m) || m.coach ? [] : [L(`Pull down to see ${m.past.see}.`, `Træk ned og se ${m.past.see}.`)] } } : {}) })),
    away: L({ now: 'now', in: 'in %', ago: '% ago', h: 'h', min: 'min' }, { now: 'nu', in: 'om %', ago: 'for % siden', h: 't', min: 'min' }), tabs: L(['Home', 'Train', 'Food', 'Health', 'Coach'], ['Hjem', 'Træning', 'Mad', 'Sundhed', 'Coach']), all: WIDGETS, first: FIRST, ...HERE,
    edit: L<Told['edit']>({ sizes: ['Small', 'Square', 'Wide', 'Big'], move: 'Put it where you want it', stack: 'Let go to stack them', opens: 'opens as', pop: 'Pop-up', full: 'Full screen', fullShort: 'Full', hint: ['Hold and drag to move', 'Pull a corner to resize'], add: 'Add a widget', more: 'More widgets', done: 'Done' },
      { sizes: ['Lille', 'Firkant', 'Bred', 'Stor'], move: 'Læg den, hvor du vil', stack: 'Slip for at stable dem', opens: 'åbner som', pop: 'Lille vindue', full: 'Hele skærmen', fullShort: 'Hele', hint: ['Hold og træk for at flytte', 'Træk i et hjørne for størrelsen'], add: 'Tilføj en widget', more: 'Flere widgets', done: 'Færdig' }),
    widgets, ...(lifted ? { lift: lifted } : {}), small: smallOf(d, h),
  };
}
/** Where a tap on a widget with nothing in it goes: to where the first one is put in. */
export const firstOf = (h: HomeDay, id: WidgetKey): Press | undefined => (id === 'week' ? h.week.go ?? (h.week.rows.length ? undefined : { act: 'open', tab: 'train' }) : h.cards[({ sleep: 'sleep', weight: 'weight', food: 'food', steps: 'move', heart: 'heart' } as Record<string, CardKey>)[id]].go);
