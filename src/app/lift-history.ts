import type { AnyRecord, Session, Slot } from '../engine/model';

type SetResult = [number, number];
export interface LiftHistory { last?: SetResult; best?: SetResult; hist: number[] }
const heavier = (a: SetResult, b: SetResult) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

/** Performed sets from prior closed workouts provide a baseline for Window's loaded Push exercises. */
export function liftHistories(records: AnyRecord[], now: number): Map<string, LiftHistory> {
  const end = (s: Session) => s.endedAt ?? s.startedAt ?? s.at;
  const sessions = new Map(records.filter((r): r is Session => r.kind === 'session' && !r.deleted && (r.state === 'finished' || r.state === 'abandoned') && end(r) <= now).map(s => [s.id, s]));
  const slots = new Map(records.filter((r): r is Slot => r.kind === 'slot' && !r.deleted && sessions.has(r.sessionId)).map(s => [s.id, s]));
  const sets = new Map<string, Map<string, SetResult>>();
  for (const r of records) {
    if (r.kind !== 'set' || r.deleted || !r.done || r.skipped || r.type !== 'working' || r.done.at > now) continue;
    const slot = slots.get(r.slotId);
    if (!slot || slot.sessionId !== r.sessionId) continue;
    const { kg, reps } = r.done;
    if (kg === undefined || reps === undefined || !Number.isFinite(kg) || kg <= 0 || !Number.isInteger(reps) || reps <= 0) continue;
    const result: SetResult = [kg, reps];
    const bySession = sets.get(slot.exerciseId) ?? new Map<string, SetResult>();
    const prior = bySession.get(r.sessionId);
    if (!prior || heavier(result, prior)) bySession.set(r.sessionId, result);
    sets.set(slot.exerciseId, bySession);
  }
  const histories = new Map<string, LiftHistory>();
  for (const [exercise, bySession] of sets) {
    const started = (id: string) => sessions.get(id)!.startedAt ?? end(sessions.get(id)!);
    const ordered = [...bySession].sort(([a], [b]) => started(a) - started(b) || a.localeCompare(b)).map(([, set]) => set);
    histories.set(exercise, { last: ordered.at(-1), best: ordered.reduce((a, b) => heavier(a, b) ? a : b), hist: ordered.slice(-8).map(([kg]) => kg) });
  }
  return histories;
}
