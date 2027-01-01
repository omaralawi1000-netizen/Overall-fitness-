/**
 * Does a short night show in your own lifts? In studies the drop is small and mostly in the legs, and people differ, so
 * this looks at the person's own workouts instead of assuming it, and says so when there is nothing to see (docs/health.md).
 */
import { addDays, diffDays } from '../engine/time';
import { bestsOf } from '../engine/training';
import { measureOf, type Training } from '../progress/read';
import { withinPeriods } from './compare';
import { nightUnder, sum } from './sleep';
import { nightsBefore, offTheLine } from './training';

/** `liftDays`: all days with such a lift in the last year. The rest of them had no known night, or too little around them. */
interface Counts { shortDays: number; otherDays: number; liftDays: number }
export type SleepAndLifts =
  /** needs `needed` days of each kind, in `monthsNeeded` stretches of four weeks that have both */
  | Counts & { found: 'tooFew'; needed: number; months: number; monthsNeeded: number }
  /** `percent`: how much lower or higher the lifts were after short nights, as estimated one-rep max */
  | Counts & { found: 'lower' | 'nothingClear'; percent: number };

const SHORT_MIN = 360;
const NEEDED = 8;
const DAYS_BACK = 365;
const WORTH_NAMING = -1;
/** Short and longer nights are compared inside the same four weeks, and those stretches with each other: workouts close
 * together lean on the same sessions, so they are not separate proof. */
const PERIOD_DAYS = 28;
const PERIODS = 4;

export function sleepAndLifts(t: Training): SleepAndLifts {
  const from = addDays(t.today, -DAYS_BACK), night = nightsBefore(t, DAYS_BACK);
  const nightBefore = (id: string) => {
    const n = night(id), short = n && nightUnder(n, SHORT_MIN).under;
    return n && short !== undefined && short !== 'unknown' ? { day: n.day, short } : undefined;
  };
  const before = new Map(t.workouts.filter((w) => w.day >= from).map((w) => [w.id, nightBefore(w.id)]));
  const byNight = new Map<string, { short: boolean; off: number[] }>(), liftDays = new Set<string>();
  for (const [id, entries] of t.byLift) {
    if (measureOf(t, id) !== 'weight') continue;
    const best = new Map<string, { at: number; e1rm: number; night?: ReturnType<typeof nightBefore> }>();
    for (const { workout: w, sets } of entries) {
      const { e1rm } = bestsOf(sets);
      if (w.day >= from && e1rm > (best.get(w.day)?.e1rm ?? 0)) best.set(w.day, { at: w.at, e1rm, night: before.get(w.id) });
    }
    const days = [...best.values()];
    for (const day of best.keys()) liftDays.add(day);
    // sessions known to follow a short night are never held against, or the drop would look bigger than it is
    offTheLine(days.map((x) => ({ at: x.at, value: x.e1rm })), (i) => !days[i].night?.short).forEach((off, i) => {
      const n = days[i].night;
      if (!n || off === undefined) return;
      const of = byNight.get(n.day) ?? { short: n.short, off: [] };
      of.off.push(off);
      byNight.set(n.day, of);
    });
  }
  const groups = new Map<number, { short: number[]; other: number[] }>();
  for (const [day, n] of byNight) {
    const period = Math.floor(diffDays(t.today, day) / PERIOD_DAYS);
    const g = groups.get(period) ?? { short: [], other: [] };
    g[n.short ? 'short' : 'other'].push(sum(n.off) / n.off.length);
    groups.set(period, g);
  }
  // four weeks with only one kind have nothing to compare
  const both = [...groups.values()].filter((g) => g.short.length && g.other.length);
  const count = (gs: typeof both) => ({ shortDays: sum(gs.map((g) => g.short.length)), otherDays: sum(gs.map((g) => g.other.length)), liftDays: liftDays.size });
  const counts = count(both);
  if (both.length < PERIODS || counts.shortDays < NEEDED || counts.otherDays < NEEDED) {
    return { found: 'tooFew', ...count([...groups.values()]), needed: NEEDED, months: both.length, monthsNeeded: PERIODS };
  }
  const { by, margin, steady } = withinPeriods(both.map((g) => [g.short, g.other]));
  return { found: by + margin < 0 && steady && by <= WORTH_NAMING ? 'lower' : 'nothingClear', percent: Math.round(by * 10) / 10, ...counts };
}
