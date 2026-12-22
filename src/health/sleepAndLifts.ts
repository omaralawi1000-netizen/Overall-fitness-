/**
 * Does a short night show in your own lifts? In studies the drop is small and mostly in the legs, and people differ, so
 * this looks at the person's own workouts instead of assuming it, and says so when there is nothing to see (docs/health.md).
 */
import { addDays } from '../engine/time';
import { bestsOf } from '../engine/training';
import { measureOf, type Training } from '../progress/read';
import { apart } from './compare';
import { knownNights, nightMinutes, quantile, sum } from './sleep';
import { clockTimes } from './training';

/** `liftDays`: all days with such a lift in the last year. The rest of them had no known night, or too little around them. */
interface Counts { shortDays: number; otherDays: number; liftDays: number }
export type SleepAndLifts =
  | Counts & { found: 'tooFew'; needed: number }
  /** `percent`: how much lower or higher the lifts were after short nights, as estimated one-rep max */
  | Counts & { found: 'lower' | 'nothingClear'; percent: number };

const SHORT_MIN = 360;
const NEEDED = 8;
const DAYS_BACK = 365;
/**
 * Each lift is held against the line between the nearest sessions before it and after it, so getting stronger doesn't
 * count as sleep. Sessions known to follow a short night are never held against, or the drop would look bigger than it is.
 */
const NEIGHBOURS = 4;
const EACH_SIDE = 2;
const WORTH_NAMING = -1;
/** A workout longer than this after getting up has another night in between that nobody recorded. */
const AWAKE_MS = 18 * 3600_000;

export function sleepAndLifts(t: Training): SleepAndLifts {
  const nights = knownNights(t.records, t, DAYS_BACK).nights.flatMap((n) => (n.end !== undefined ? [{ day: n.day, end: n.end, short: nightMinutes(n) < SHORT_MIN }] : []));
  const times = clockTimes(t), from = addDays(t.today, -DAYS_BACK);
  const nightBefore = (id: string) => {
    const at = times.get(id);
    return at === undefined ? undefined : nights.filter((n) => n.end <= at && at - n.end <= AWAKE_MS).at(-1);
  };
  const before = new Map(t.workouts.filter((w) => w.day >= from).map((w) => [w.id, nightBefore(w.id)]));
  const byNight = new Map<string, { short: boolean; off: number[] }>(), liftDays = new Set<string>();
  for (const [id, entries] of t.byLift) {
    if (measureOf(t, id) !== 'weight') continue;
    const best = new Map<string, { at: number; e1rm: number; night?: (typeof nights)[number] }>();
    for (const { workout: w, sets } of entries) {
      const { e1rm } = bestsOf(sets);
      if (w.day >= from && e1rm > (best.get(w.day)?.e1rm ?? 0)) best.set(w.day, { at: w.at, e1rm, night: before.get(w.id) });
    }
    const days = [...best.values()];
    for (const day of best.keys()) liftDays.add(day);
    const middle = (xs: typeof days) => ({ at: quantile(xs.map((x) => x.at), 0.5), e1rm: quantile(xs.map((x) => x.e1rm), 0.5) });
    days.forEach((b, i) => {
      const rested = (xs: typeof days) => xs.filter((x) => !x.night?.short);
      const sooner = rested(days.slice(0, i)).slice(-NEIGHBOURS), later = rested(days.slice(i + 1)).slice(0, NEIGHBOURS);
      if (!b.night || Math.min(sooner.length, later.length) < EACH_SIDE) return;
      const a = middle(sooner), z = middle(later);
      const expected = a.e1rm + ((z.e1rm - a.e1rm) * (b.at - a.at)) / (z.at - a.at);
      const of = byNight.get(b.night.day) ?? { short: b.night.short, off: [] };
      of.off.push((b.e1rm / expected - 1) * 100);
      byNight.set(b.night.day, of);
    });
  }
  const off = (short: boolean) => [...byNight.values()].filter((n) => n.short === short).map((n) => sum(n.off) / n.off.length);
  const short = off(true), other = off(false);
  const counts = { shortDays: short.length, otherDays: other.length, liftDays: liftDays.size };
  if (short.length < NEEDED || other.length < NEEDED) return { found: 'tooFew', ...counts, needed: NEEDED };
  const { by, margin } = apart(short, other);
  return { found: by + margin < 0 && by <= WORTH_NAMING ? 'lower' : 'nothingClear', percent: Math.round(by * 10) / 10, ...counts };
}
