/** Steps a day: the last two weeks against the six before. A day without a count is a gap, never a zero. */
import type { AnyRecord, HealthDay } from '../engine/model';
import { addDays, dayKeyAt, wallClock } from '../engine/time';
import { live, quantile, type HealthClock } from './sleep';
import { byText } from '../engine/util';

export interface StepsNow {
  /** the last 56 full days that have a count, oldest first; today isn't over, so it stands apart */
  days: { day: string; steps: number }[];
  today?: number;
  /** the middle of the last 14 days (from seven) and of the six weeks before them (from fourteen) */
  usual?: { steps: number; days: number };
  before?: { steps: number; days: number };
  /** the usual count at this time of day, from five of the last 28 days that were read around then */
  usualByNow?: { steps: number; days: number };
}

const BY_NOW_DAYS = 5;
/** Two readings further apart than this say too little about the time between them. */
const READ_APART = 180;
/** A day's count at a time of day, on the line between the readings around it. */
function stepsBy(h: HealthDay, minute: number): number | undefined {
  const line: [number, number][] = [[0, 0], ...(h.stepsAt ?? []), ...(h.steps ? [[24 * 60, h.steps] as [number, number]] : [])];
  const i = line.findIndex(([m]) => m >= minute), after = line[i], before = line[i - 1];
  if (!before || !after || after[0] - before[0] > READ_APART) return undefined;
  return before[1] + ((after[1] - before[1]) * (minute - before[0])) / Math.max(1, after[0] - before[0]);
}

export function stepsNow(records: AnyRecord[], c: HealthClock): StepsNow {
  // eight weeks are all that is looked at
  const byDay = new Map<string, number>(), oldest = addDays(c.today, -56);
  for (const h of live<HealthDay>(records, 'healthDay').filter((h) => h.day && h.day >= oldest).sort((a, b) => a.updatedAt - b.updatedAt)) if (h.day && h.steps !== undefined) byDay.set(h.day, h.steps);
  // the watch and old Aven write nothing as zero; nobody takes no step at all in a day
  for (const [day, steps] of byDay) if (!(steps > 0)) byDay.delete(day);
  const between = (from: number, to: number) => { const first = addDays(c.today, -from), last = addDays(c.today, -to); return [...byDay].filter(([d]) => d >= first && d <= last).map(([day, steps]) => ({ day, steps })).sort((a, b) => byText(a.day, b.day)); };
  const middle = (ds: { steps: number }[], least: number) => (ds.length >= least ? { steps: Math.round(quantile(ds.map((d) => d.steps), 0.5)), days: ds.length } : undefined);
  const today = byDay.get(c.today), usual = middle(between(14, 1), 7), earlier = middle(between(56, 15), 14);
  const { h, min } = wallClock(c.now, c.tz);
  const monthAgo = addDays(c.today, -28);
  const byNow = live<HealthDay>(records, 'healthDay').filter((x) => x.day && x.day < c.today && x.day >= monthAgo).flatMap((x) => { const n = stepsBy(x, h * 60 + min); return n === undefined ? [] : [{ steps: n }]; });
  const usualByNow = dayKeyAt(c.now, c.tz) === c.today ? middle(byNow, BY_NOW_DAYS) : undefined;
  return { days: between(56, 1), ...(today !== undefined ? { today } : {}), ...(usual ? { usual } : {}), ...(earlier ? { before: earlier } : {}), ...(usualByNow ? { usualByNow } : {}) };
}
