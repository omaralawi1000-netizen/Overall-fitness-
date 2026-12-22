import type { Activity, AnyRecord, HealthDay, Sleep } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';

/** Made-up records for the health tests. Winter dates, so Copenhagen is UTC+1 throughout. */
export const TZ = 'Europe/Copenhagen';
export const TODAY = '2026-12-10';
/** A local time on a day in December ("2026-12-10", "07:00") as ms. */
export const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+01:00`);
export const clock = (time = '12:00', day = TODAY) => ({ today: day, now: at(day, time), tz: TZ });

let n = 0;
const env = (ms: number) => ({ id: `r${n++}`, v: 1, at: ms, tz: TZ, source: 'watch' as const, createdAt: ms, updatedAt: ms, rev: 1 });

/** A night that ended on `day`. `from` later than `to` on the clock means it began the evening before. */
export function night(day: string, from: string, to: string, more: Partial<Sleep> = {}): Sleep {
  const start = at(from > to ? addDays(day, -1) : day, from), end = at(day, to);
  return { ...env(end), kind: 'sleep', start, end, ...more };
}
export const healthDay = (day: string, more: Partial<HealthDay>): HealthDay => ({ ...env(at(day, '12:00')), kind: 'healthDay', day, ...more });
export const activity = (day: string, time: string, minutes: number, more: Partial<Activity> = {}): Activity =>
  ({ ...env(at(day, time)), day, kind: 'activity', type: 'wrestling', durationSec: minutes * 60, startAt: at(day, time), ...more });

/** The same night on each of the `count` days before today, newest first. */
export const before = (count: number, from: string, to: string, first = 1): AnyRecord[] =>
  Array.from({ length: count }, (_, i) => night(addDays(TODAY, -(i + first)), from, to));
