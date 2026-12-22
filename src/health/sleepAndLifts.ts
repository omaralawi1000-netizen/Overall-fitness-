/**
 * Does a short night show in your own lifts? In studies the drop is small and mostly in the legs, and people differ, so
 * this looks at the person's own workouts instead of assuming it, and says so when there is nothing to see (docs/health.md).
 */
import type { AnyRecord, Slot } from '../engine/model';
import { bestsOf, countable, exerciseInfo, performancesByExercise } from '../engine/training';
import { sessionDay } from '../engine/workout';
import { knownNights, live, quantile, sum, type HealthClock } from './sleep';

export type SleepAndLifts =
  | { found: 'tooFew'; shortDays: number; otherDays: number; needed: number }
  /** `percent` is the difference in estimated one-rep max, `from`/`to` the range it most likely lies in */
  | { found: 'lower' | 'nothingClear'; percent: number; from: number; to: number; shortDays: number; otherDays: number };

const SHORT_MIN = 360;
const NEEDED = 8;
const DAYS_BACK = 365;
/**
 * Each lift is held against the nearest sessions on both sides, so getting stronger doesn't count as sleep. Sessions
 * after a short night are never held against, or the drop would look bigger than it is.
 */
const NEIGHBOURS = 4;
const EACH_SIDE = 2;
const SPREADS = 2.1;
const WORTH_NAMING = -1;

export function sleepAndLifts(records: AnyRecord[], c: HealthClock): SleepAndLifts {
  const known = knownNights(records, c, DAYS_BACK);
  const nights = new Map(known.map((n) => [n.day, n.minutes - (n.napMin ?? 0)])), wokeAt = new Map(known.map((n) => [n.day, n.end ?? 0]));
  const byId = new Map(records.map((r) => [r.id, r]));
  const lifts = [...new Set(live<Slot>(records, 'slot').map((s) => s.exerciseId))].filter((id) => exerciseInfo(id, byId).logType === 'weightReps');
  const byDay = new Map<string, number[]>();
  for (const past of performancesByExercise(records, lifts).values()) {
    const best = past.map((p) => ({ day: sessionDay(p.session), at: p.session.startedAt, e1rm: bestsOf(p.sets.filter(countable).map((s) => s.done!)).e1rm })).filter((b) => b.e1rm > 0);
    const shortOn = (day: string) => (nights.get(day) ?? SHORT_MIN) < SHORT_MIN;
    best.forEach((b, i) => {
      const near = best.slice(0, i).filter((x) => !shortOn(x.day)).slice(-NEIGHBOURS), next = best.slice(i + 1).filter((x) => !shortOn(x.day)).slice(0, NEIGHBOURS);
      const enough = Math.min(near.length, next.length) >= EACH_SIDE;
      // a workout after midnight comes before that day's night, not after it
      if (enough && nights.has(b.day) && (b.at ?? Infinity) >= wokeAt.get(b.day)!) byDay.set(b.day, [...(byDay.get(b.day) ?? []), (b.e1rm / quantile([...near, ...next].map((x) => x.e1rm), 0.5) - 1) * 100]);
    });
  }
  const mean = (xs: number[]) => sum(xs) / xs.length;
  const days = [...byDay].map(([day, diffs]) => ({ short: nights.get(day)! < SHORT_MIN, diff: mean(diffs) }));
  const short = days.filter((d) => d.short).map((d) => d.diff), other = days.filter((d) => !d.short).map((d) => d.diff);
  const counts = { shortDays: short.length, otherDays: other.length };
  if (short.length < NEEDED || other.length < NEEDED) return { found: 'tooFew', ...counts, needed: NEEDED };
  const spread = (xs: number[]) => sum(xs.map((x) => (x - mean(xs)) ** 2)) / (xs.length - 1) / xs.length;
  const percent = mean(short) - mean(other), margin = SPREADS * Math.sqrt(spread(short) + spread(other));
  const one = (x: number) => Math.round(x * 10) / 10;
  return { found: percent + margin < 0 && percent <= WORTH_NAMING ? 'lower' : 'nothingClear', percent: one(percent), from: one(percent - margin), to: one(percent + margin), ...counts };
}
