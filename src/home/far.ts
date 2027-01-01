/**
 * What a widget's page says about a longer stretch: its week, month and year. The graph steps back in time, its number and
 * the words round it change, and the rest of the page stays. It is worked out when the page is opened, not with the day
 * (told.ts): a year of nights takes a moment, and nobody has asked for it yet. A stretch with nothing older in it than the
 * one before isn't there. With it comes what each day of the graph says when he points at it (`said`).
 */
import { sleepingHeart } from '../health/heart';
import type { HealthDay } from '../engine/model';
import { addDays, diffDays } from '../engine/time';
import { knownNights, live } from '../health/sleep';
import { missedNights, type Line } from './small';
import { datesOf, tie, weekNights, type BarsTold, type Told, type TrendTold, type WidgetKey } from './told';
import { cap, dayName, kilos, lengthOf, mean, monthName, nightBars, nightly, num, onDay, scales, shortDate, type Day } from './today';

/** The first one is the widget as it already stands there: only its name and what stands at its graph. `mid` and `sub`: the bold word beside the number and the one under it. `week`: its seven days, each with its number. `usual`: what stands after the day he points at ("8,420 on average"). */
export interface SpanTold { name: string; days: number; usual?: string; value?: string; unit?: string; mid?: string; sub?: string; say?: string; week?: [day: string, words: string][]; dates?: string[]; first?: string }
export interface FarTold {
  spans: SpanTold[];
  /** [days ago, value], oldest first */
  points: [number, number][];
  /** Twelve months, this one last, for bars: from and to in days ago (this month's end is still ahead: below 0), a day in it on average (0: nothing known), its name; and when he points at it, that average in words and its whole name. */
  months?: [from: number, to: number, value: number, name: string, words: string, whole: string][];
  /** One day of the graph, when he points at it: how many days ago, its number, which day it is, and what stands after that when it isn't its stretch's `usual`. */
  said: [ago: number, words: string, name: string, sub?: string][];
  /** The seven days of the first stretch end so many days ago (told.ts, backTo). */
  back?: number;
  /** The unit of such a number. */
  one: string;
  /** Nights nobody measured that he can still put in: how many days ago, which (small.ts), how it is said, and what helps him remember it. */
  open?: [ago: number, what: string, sub: string, lines: Line[]][];
}
type Series = { ago: number; day: string; v: number }[];

const seriesOf = (d: Day, xs: Iterable<readonly [string, number]>, back: number): Series => [...xs].map(([day, v]) => ({ ago: diffDays(d.key, day), day, v })).filter((x) => x.ago >= 0 && x.ago < back).sort((a, b) => b.ago - a.ago);
const names = (d: Day) => ({ night: d.L('Night', 'Nat'), week: d.L('Week', 'Uge'), month: d.L('Month', 'Måned'), quarter: d.L('3 months', '3 mdr.'), year: d.L('Year', 'År') });
const points = (s: Series): [number, number][] => s.map((x) => [x.ago, Math.round(x.v * 100) / 100]);

/** One of something each day, as bars: 7 days, 30 days, twelve months. */
function bars(d: Day, xs: Iterable<readonly [string, number]>, { days: week, back = 0 }: Pick<BarsTold, 'days' | 'back'>, night: boolean, word: (v: number) => string, w: { one: string; unit: string; days: (n: number) => string; before: string; day: (day: string) => string; best: (when: string, v: string) => string; bestMonth: (month: string, v: string) => string }): FarTold | undefined {
  const { L } = d, n = names(d), first = `${Number(d.key.slice(0, 4)) - (d.key.slice(5, 7) === '12' ? 0 : 1)}-${String((Number(d.key.slice(5, 7)) % 12) + 1).padStart(2, '0')}-01`, year = diffDays(d.key, first) + 1, s = seriesOf(d, xs, year);
  // today isn't over yet, so it is in the graph and not in what a day is on average
  const over = (from: number, to: number) => s.filter((x) => x.ago >= Math.max(1, to) && x.ago < from), seven = week.map((x) => [x.day, x.words] as [string, string]), average = (xs_: Series) => (xs_.length ? { usual: L(`${word(mean(xs_.map((x) => x.v)))} on average`, `${word(mean(xs_.map((x) => x.v)))} i snit`) } : {}), spans: SpanTold[] = [night ? { name: n.night, days: 1 } : { name: n.week, days: 7, week: seven, ...average(back ? over(back + 7, back) : over(8, 0)) }];
  const about = (xs_: Series, before: Series) => {
    const v = mean(xs_.map((x) => x.v)), was = before.length >= 7 ? mean(before.map((x) => x.v)) : undefined, by = was === undefined ? 0 : v - was;
    if (was === undefined) return { mid: w.days(xs_.length), sub: L('counted', 'talt med') };
    return Math.abs(by) < was * 0.02 ? { mid: L('The same', 'Det samme'), sub: L(`as the ${w.before} before`, `som de ${w.before} før`) } : { mid: `${word(Math.abs(by))} ${by > 0 ? L('more', 'mere') : L('less', 'mindre')}`, sub: L(`than the ${w.before} before`, `end de ${w.before} før`) };
  };
  const add = (name: string, days: number, before: Series) => {
    const all = over(days, 0); if (!all.length) return; const top = all.reduce((a, x) => (x.v > a.v ? x : a));
    spans.push({ name, days, value: word(mean(all.map((x) => x.v))), unit: w.unit, ...(days > 31 ? { mid: w.days(all.length), sub: L('counted', 'talt med') } : about(all, before)), say: w.best(onDay(d, top.day), word(top.v)), ...average(all) });
  };
  if (night && s.some((x) => x.ago > 0 && x.ago < 7)) add(n.week, 7, over(37, 7));
  if (s.some((x) => x.ago >= 7 && x.ago < 30)) add(n.month, 30, over(60, 30));
  if (s.some((x) => x.ago >= 30)) add(n.year, year, []);
  if (!s.length) return undefined;
  const months = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1 + i, 1)).toISOString().slice(0, 10), end = new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)) + i, 0)).toISOString().slice(0, 10);
    const from = diffDays(d.key, start), to = diffDays(d.key, end), mine = over(from + 1, to); return [from, to, mine.length ? Math.round(mean(mine.map((x) => x.v))) : 0, cap(shortDate(d, start).split(' ')[1].replace('.', '')), mine.length ? word(mean(mine.map((x) => x.v))) : '', monthName(d, start)] as [number, number, number, string, string, string];
  });
  const full = months.filter(([from, to, v]) => v && over(from + 1, to).length >= 10), last = spans.at(-1)!;
  // a month with only a few days in it isn't named the best, and neither is another one then: its bar would stand there higher
  if (last.days > 31 && full.length > 1) { const top = months.reduce((a, x) => (x[2] > a[2] ? x : a)); if (full.includes(top)) last.say = w.bestMonth(top[3], word(top[2])); }
  return { spans: spans.map((x) => (x.days === 7 ? { ...x, week: seven } : x.days === 30 ? { ...x, dates: datesOf(d, x.days - 1) } : x)), points: points(s), one: w.one, ...(back ? { back } : {}), ...(last.days > 31 ? { months } : {}),
    said: s.filter((x) => x.ago < Math.max(30, back + 7)).map((x) => [x.ago, word(x.v), w.day(x.day)]) };
}

/** Something read now and then, as a line: a month, three, a year, after what it shows by itself. */
function line(d: Day, xs: Iterable<readonly [string, number]>, { span: own, dates, first }: TrendTold, word: (v: number, apart?: boolean) => string, about: (s: Series) => Pick<SpanTold, 'mid' | 'sub'>, unit: string): FarTold | undefined {
  const { L } = d, n = names(d), s = seriesOf(d, xs, 365), spans: SpanTold[] = [{ name: own <= 31 ? n.month : own <= 91 ? n.quarter : n.year, days: own, dates, first }];
  for (const [name, days] of [[n.quarter, 91], [n.year, 365]] as const) {
    const last = spans.at(-1)!.days; if (days <= last || own > 31 && name === n.quarter || !s.some((x) => x.ago >= last && x.ago < days)) continue;
    const mine = s.filter((x) => x.ago < days), vs = mine.map((x) => x.v), low = word(Math.min(...vs)), high = word(Math.max(...vs));
    spans.push({ name, days, ...about(mine), dates: datesOf(d, days), first: word(mine[0].v), ...(low !== high ? { say: L(`Between ${low} and ${high} ${unit}.`, `Mellem ${low} og ${high} ${unit}.`) } : {}) });
  }
  if (s.length < 2) return undefined; const now = s.at(-1)!;
  const beside = (x: Series[number]) => { const by = x.v - now.v; return x === now ? L('the newest', 'den nyeste') : word(x.v) === word(now.v) ? L('the same as now', 'det samme som nu') : `${word(Math.abs(by), true)}${unit ? ` ${unit}` : ''} ${by > 0 ? L('more than now', 'mere end nu') : L('less than now', 'mindre end nu')}`; };
  return { spans, points: points(s), one: unit, said: s.map((x) => [x.ago, word(x.v), cap(dayName(d, x.day)), beside(x)]) };
}

/** told: what the widget itself was told (told.ts). */
export function farOf(id: WidgetKey, told: Told['widgets'][WidgetKey], d: Day): FarTold | undefined {
  if ('none' in told) return undefined;
  const { L } = d, rows = () => live<HealthDay>(d.records, 'healthDay').filter((x) => x.day && x.day <= d.key).sort((a, b) => a.updatedAt - b.updatedAt), tied = (f: FarTold | undefined) => f && { ...f, spans: f.spans.map((x) => (x.say ? { ...x, say: tie(x.say) } : x)) };
  if (id === 'steps') return tied(bars(d, new Map(rows().flatMap((x) => (x.steps && x.steps > 0 ? [[x.day!, x.steps] as const] : []))), told as BarsTold, false, (v) => num(d, Math.round(v)), { one: L('steps', 'skridt'), day: (day) => cap(dayName(d, day)), unit: L('a day', 'om dagen'), days: (n) => L(`${n} day${n === 1 ? '' : 's'}`, `${n} dag${n === 1 ? '' : 'e'}`), before: L('30 days', '30 dage'), best: (when, v) => L(`Most ${when}: ${v}.`, `Flest ${when}: ${v}.`), bestMonth: (m, v) => L(`Most in ${m}: ${v} a day.`, `Flest i ${m.toLowerCase()}: ${v} om dagen.`) }));
  if (id === 'sleep') {
    const n = nightly(d), f = tied(bars(n, nightBars(n, knownNights(d.records, { today: d.cal, now: d.now, tz: d.tz }, 372).nights), weekNights(n), 'stages' in told, (v) => lengthOf(d, v), { one: '', day: (day) => (day === n.key ? L('Last night', 'I nat') : L(`Night to ${dayName(n, day)}`, `Natten til ${dayName(n, day)}`)), unit: L('a night', 'pr. nat'), days: (n) => L(`${n} night${n === 1 ? '' : 's'}`, `${n} ${n === 1 ? 'nat' : 'nætter'}`), before: L('30 nights', '30 nætter'), best: (when, v) => L(`Longest ${when}: ${v}.`, `Længst ${when}: ${v}.`), bestMonth: (m, v) => L(`Longest in ${m}: ${v} a night.`, `Længst i ${m.toLowerCase()}: ${v} pr. nat.`) }));
    return f && { ...f, ...(d.sleep.lastNight.state === 'partial' ? { said: f.said.map((x): FarTold['said'][number] => (x[0] ? x : [x[0], x[1], x[2], L('maybe more than the watch got', 'måske mere end uret fik')])) } : {}), open: missedNights(d).map((x) => [diffDays(n.key, x.day), x.what, x.sub, x.lines]) };
  }
  if (id === 'weight') return line(d, [...d.t.weights].map(([day, x]) => [day, x.kg] as const), told as TrendTold, (v, apart) => (apart ? kilos : scales)(d, v), (s) => { const by = s.at(-1)!.v - s[0].v; return { ...(Math.abs(by) < 0.1 ? { mid: L('Steady', 'Stabil') } : { mid: `${kilos(d, Math.abs(by))} ${d.unit} ${by < 0 ? L('down', 'ned') : L('up', 'op')}` }), sub: L(`since ${shortDate(d, s[0].day)}`, `siden ${shortDate(d, s[0].day)}`) }; }, d.unit);
  if (id !== 'heart') return undefined;
  const of = (k: 'vo2max' | 'restHr', back: number) => new Map(rows().flatMap((x) => (x[k] && x.day! > addDays(d.key, -back) ? [[x.day!, x[k]!] as const] : [])));
  // the same reading the widget shows (told.ts, heart)
  if (of('vo2max', 84).size) return line(d, of('vo2max', 365), told as TrendTold, (v) => num(d, v, 1), (s) => { const by = s.at(-1)!.v - s[0].v; return { mid: Math.abs(by) < 0.05 ? L('Steady', 'Stabil') : `${num(d, Math.abs(by), 1)} ${by > 0 ? L('up', 'op') : L('down', 'ned')}`, sub: L(`since ${shortDate(d, s[0].day)}`, `siden ${shortDate(d, s[0].day)}`) }; }, L('', ''));
  const rest = of('restHr', 84).size ? of('restHr', 365) : new Map(sleepingHeart(d.t).nights.map((x) => [x.day, x.bpm] as const)), bpm = L('bpm', 'slag');
  return line(d, rest, told as TrendTold, (v) => num(d, Math.round(v)), (s) => ({ mid: `${num(d, Math.round(mean(s.map((x) => x.v))))} ${bpm}`, sub: L('on average', 'i snit') }), bpm);
}
