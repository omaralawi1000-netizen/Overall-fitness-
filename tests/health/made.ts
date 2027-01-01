import type { Activity, AnyRecord, HealthDay, Session, Sleep, Slot, WorkSet } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { readTraining } from '../../src/progress/read';

/** Made-up records for the health tests. Winter dates, so Copenhagen is UTC+1 throughout. */
export const TZ = 'Europe/Copenhagen';
export const TODAY = '2026-12-10';
/** A local time on a day in December ("2026-12-10", "07:00") as ms. */
export const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+01:00`);
export const clock = (time = '12:00', day = TODAY) => ({ today: day, now: at(day, time), tz: TZ });

/** Everything trained, read once, as the screens will do it. */
export const read = (records: AnyRecord[], time = '12:00') => readTraining(records, { now: at(TODAY, time), tz: TZ });

let n = 0;
const env = (ms: number) => ({ id: `r${n++}`, v: 1, at: ms, tz: TZ, source: 'watch' as const, createdAt: ms, updatedAt: ms, rev: 1 });

/** A night the watch measured, ending on `day`; `minutes: undefined` leaves only its times. `from` later than `to` on the clock means it began the evening before. */
export function night(day: string, from: string, to: string, more: Partial<Sleep> = {}): Sleep {
  const start = at(from > to ? addDays(day, -1) : day, from), end = at(day, to);
  return { ...env(end), kind: 'sleep', start, end, minutes: Math.round((end - start) / 60_000) - (more.awakeMin ?? 0), ...more };
}
export const healthDay = (day: string, more: Partial<HealthDay>): HealthDay => ({ ...env(at(day, '12:00')), kind: 'healthDay', day, ...more });
export const activity = (day: string, time: string, minutes: number, more: Partial<Activity> = {}): Activity =>
  ({ ...env(at(day, time)), day, kind: 'activity', type: 'wrestling', durationSec: minutes * 60, startAt: at(day, time), ...more });

/** The same night on each of the `count` days before today, newest first. */
export const before = (count: number, from: string, to: string, first = 1): AnyRecord[] =>
  Array.from({ length: count }, (_, i) => night(addDays(TODAY, -(i + first)), from, to));

/** A finished workout: each exercise with its working sets as [kg, reps]. */
export function workout(day: string, time: string, minutes: number, lifts: Record<string, [kg: number, reps: number][]>, more: Partial<Session> = {}): AnyRecord[] {
  const startedAt = at(day, time), endedAt = startedAt + minutes * 60_000;
  const session: Session = { ...env(startedAt), day, kind: 'session', name: 'Push', state: 'finished', events: [], startedAt, endedAt, pausedMs: 0, ...more };
  return [session, ...Object.entries(lifts).flatMap(([exerciseId, sets], order): AnyRecord[] => {
    const slot: Slot = { ...env(startedAt), kind: 'slot', sessionId: session.id, exerciseId, order };
    return [slot, ...sets.map(([kg, reps], i): WorkSet => ({ ...env(endedAt), kind: 'set', sessionId: session.id, slotId: slot.id, order: i, type: 'working', done: { kg, reps, at: endedAt } }))];
  })];
}
