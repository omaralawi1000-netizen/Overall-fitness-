/** A made-up log to work the numbers out from: records written straight, as the app saves them. */
import type { Activity, AnyRecord, Bodyweight, SetDone } from '../../src/engine/model';
import { checkRecord } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { readTraining } from '../../src/progress/read';

export const TZ = 'Europe/Copenhagen';
export const at = (day: string, time = '17:00') => Date.parse(`${day}T${time}:00+01:00`);
type SetIn = [kg: number, reps: number] | Partial<SetDone> | null;

export class Log {
  records: AnyRecord[] = [];
  private n = 0;
  constructor(public today: string, public time = '20:00') {}
  put<T>(r: T & { kind: AnyRecord['kind'] }): T {
    const full = { v: 1, at: at(this.today), tz: TZ, source: 'tap', createdAt: at(this.today), updatedAt: at(this.today), rev: 1, id: `r${this.n++}`, ...r };
    const bad = checkRecord(full);
    if (bad) throw new Error(`${bad}: ${JSON.stringify(full)}`);
    this.records.push(full as unknown as AnyRecord);
    return full;
  }
  settings(o: Record<string, unknown> = {}) {
    return this.put({ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {}, ...o });
  }
  /** A finished workout. A lift is its working sets: [kg, reps], any numbers, null = planned and not ticked, 'blank' = nothing written. */
  workout(day: string, lifts: Record<string, SetIn[] | 'blank'>, o: { name?: string; routineId?: string; time?: string; min?: number; warmups?: [number, number][]; dayOnly?: boolean; keptOn?: string } = {}) {
    const start = at(day, o.time), id = `w${this.n++}`;
    this.put({ id, kind: 'session', day: o.keptOn ?? day, at: start, name: o.name ?? 'Push', state: 'finished', events: [], pausedMs: 0, ...(o.dayOnly ? {} : { startedAt: start, endedAt: start + (o.min ?? 60) * 60_000 }), ...(o.routineId ? { routineId: o.routineId } : {}) });
    Object.entries(lifts).forEach(([exerciseId, sets], order) => {
      const slotId = `${id}.x${order}`;
      this.put({ id: slotId, kind: 'slot', day, sessionId: id, exerciseId, order });
      if (sets === 'blank') return;
      const rows = [...(o.warmups ?? []).map((s) => ({ s: s as SetIn, type: 'warmup' })), ...sets.map((s) => ({ s, type: 'working' }))];
      rows.forEach(({ s, type }, i) => this.put({ id: `${slotId}.s${i}`, kind: 'set', day, sessionId: id, slotId, order: i, type, planned: { reps: 8 },
        ...(s ? { done: { at: start + i * 60_000, ...(Array.isArray(s) ? { kg: s[0], reps: s[1] } : s) } } : {}) }));
    });
    return id;
  }
  practice(day: string, o: Partial<Activity> = {}) { return this.put({ kind: 'activity', type: 'wrestling', day, at: o.startAt ?? at(day, '12:00'), ...o }); }
  weigh(day: string, kg: number) { return this.put<Partial<Bodyweight>>({ kind: 'bodyweight', day, at: at(day, '07:00'), kg } as Partial<Bodyweight> & { kind: 'bodyweight' }); }
  read(today = this.today, time = this.time) { return readTraining(this.records, { now: at(today, time), tz: TZ }); }
}
/** the day so many days after another */
export const plus = addDays;
