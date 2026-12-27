/** The set a running workout asks for next, with what Train shows for it (its plan, else last time, else the set before). */
import type { AnyRecord, Session } from '../engine/model';
import { blockOf, exerciseInfo, lastTime, nextSet, valuesFor, type ExerciseInfo } from '../engine/training';
import { setsOf, turns } from '../engine/workout';

export interface NextUp { setId: string; x: ExerciseInfo; kg?: number; reps: number; set: number; of: number; /** it is a warm-up, counted for itself */ warm?: true; /** the lift that comes after this set, when it is another one: after the last set of a lift, and between two done in turn */ then?: ExerciseInfo; /** no set of this lift is left after it */ last?: true }
/** Only a set with reps to show: a timed or distance set, and a lift whose weight nobody knows yet, are left to Train. */
export function nextUp(records: AnyRecord[], w: Session, n: Pick<NonNullable<ReturnType<typeof nextSet>>, 'slot' | 'set'> | null = nextSet(records, w.id)): NextUp | undefined {
  if (!n) return undefined;
  const x = exerciseInfo(n.slot.exerciseId, records);
  if (x.logType === 'duration' || x.logType === 'distance') return undefined;
  const open = (s: { done?: unknown; skipped?: unknown }) => !s.done && !s.skipped, groups = setsOf(records, w.id), all = groups.find((g) => g.slot.id === n.slot.id)?.sets ?? [];
  const kin = all.filter((s) => s.type === n.set.type), warm = n.set.type === 'warmup';
  const line = turns(groups), rest = line.slice(line.findIndex((t) => t.set.id === n.set.id) + 1).filter((t) => open(t.set)), after = rest[0]?.slot.id === n.slot.id ? undefined : rest[0];
  const before = kin.slice(0, kin.findIndex((s) => s.id === n.set.id));
  const last = warm ? [] : lastTime(records, n.slot.exerciseId, w.id, blockOf(records, n.slot));
  const v = valuesFor(n.set, warm ? undefined : last[Math.min(before.length, last.length - 1)] ?? [...before].reverse().find((s) => s.done)?.done);
  if (v.reps === undefined || ((x.logType === 'weightReps' || x.logType === 'assisted') && v.kg === undefined)) return undefined;
  return { setId: n.set.id, x, ...(v.kg !== undefined ? { kg: v.kg } : {}), reps: v.reps, set: before.length + 1, of: kin.length, ...(warm ? { warm } : {}), ...(after ? { then: exerciseInfo(after.slot.exerciseId, records) } : {}), ...(all.filter(open).length === 1 ? { last: true } : {}) };
}
/** The next set when nextUp can't tell its numbers: a lift that never had a weight (its reps, when they are planned), a timed or a distance set. */
export function nextBare(records: AnyRecord[], w: Session): { x: ExerciseInfo; set: number; of: number; warm: boolean; reps?: number; /** it waits for him to choose a weight */ weightless: boolean } | undefined {
  const n = nextSet(records, w.id); if (!n) return undefined;
  const x = exerciseInfo(n.slot.exerciseId, records), kin = (setsOf(records, w.id).find((g) => g.slot.id === n.slot.id)?.sets ?? []).filter((s) => s.type === n.set.type), v = valuesFor(n.set, undefined), weightless = (x.logType === 'weightReps' || x.logType === 'assisted') && v.kg === undefined;
  return { x, set: kin.findIndex((s) => s.id === n.set.id) + 1, of: kin.length, warm: n.set.type === 'warmup', weightless, ...(weightless && v.reps !== undefined ? { reps: v.reps } : {}) };
}
