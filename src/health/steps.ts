/** Steps a day: the last two weeks against the six before. A day without a count is a gap, never a zero. */
import type { AnyRecord, HealthDay } from '../engine/model';
import { addDays } from '../engine/time';
import { live, quantile, type HealthClock } from './sleep';

export interface StepsNow {
  /** the last 56 full days that have a count, oldest first; today isn't over, so it stands apart */
  days: { day: string; steps: number }[];
  today?: number;
  /** the middle of the last 14 days (from seven) and of the six weeks before them (from fourteen) */
  usual?: { steps: number; days: number };
  before?: { steps: number; days: number };
}

export function stepsNow(records: AnyRecord[], c: HealthClock): StepsNow {
  const byDay = new Map<string, number>();
  for (const h of live<HealthDay>(records, 'healthDay').sort((a, b) => a.updatedAt - b.updatedAt)) if (h.day && h.steps !== undefined) byDay.set(h.day, h.steps);
  // the watch and old Aven write nothing as zero; nobody takes no step at all in a day
  for (const [day, steps] of byDay) if (!(steps > 0)) byDay.delete(day);
  const between = (from: number, to: number) => [...byDay].filter(([d]) => d >= addDays(c.today, -from) && d <= addDays(c.today, -to)).map(([day, steps]) => ({ day, steps })).sort((a, b) => a.day.localeCompare(b.day));
  const middle = (ds: { steps: number }[], least: number) => (ds.length >= least ? { steps: Math.round(quantile(ds.map((d) => d.steps), 0.5)), days: ds.length } : undefined);
  const today = byDay.get(c.today), usual = middle(between(14, 1), 7), earlier = middle(between(56, 15), 14);
  return { days: between(56, 1), ...(today !== undefined ? { today } : {}), ...(usual ? { usual } : {}), ...(earlier ? { before: earlier } : {}) };
}
