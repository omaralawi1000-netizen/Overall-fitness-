/** The set a running workout asks for next, with what Train shows for it (its plan, else last time, else the set before). */
import type { AnyRecord, Session } from '../engine/model';
import { countable, exerciseInfo, nextSet, performancesByExercise, valuesFor, type ExerciseInfo } from '../engine/training';
import { setsOf } from '../engine/workout';

export interface NextUp { setId: string; x: ExerciseInfo; kg?: number; reps: number; set: number; of: number; /** on the last set of a lift: the lift that comes after it */ then?: ExerciseInfo }
/** Only a set with reps to show: a timed or distance set, and a lift whose weight nobody knows yet, are left to Train. */
export function nextUp(records: AnyRecord[], w: Session): NextUp | undefined {
  const n = nextSet(records, w.id);
  if (!n) return undefined;
  const x = exerciseInfo(n.slot.exerciseId, records);
  if (x.logType === 'duration' || x.logType === 'distance') return undefined;
  const open = (s: { done?: unknown; skipped?: unknown }) => !s.done && !s.skipped, groups = setsOf(records, w.id), mine = groups.findIndex((g) => g.slot.id === n.slot.id), all = groups[mine]?.sets ?? [];
  const kin = all.filter((s) => s.type === n.set.type), warm = n.set.type === 'warmup';
  const after = all.filter(open).length === 1 ? groups.slice(mine + 1).find((g) => g.sets.some(open)) : undefined;
  const before = kin.slice(0, kin.findIndex((s) => s.id === n.set.id));
  const last = warm ? [] : performancesByExercise(records, [n.slot.exerciseId], w.id).get(n.slot.exerciseId)?.[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
  const v = valuesFor(n.set, warm ? undefined : last[Math.min(before.length, last.length - 1)] ?? [...before].reverse().find((s) => s.done)?.done);
  if (v.reps === undefined || ((x.logType === 'weightReps' || x.logType === 'assisted') && v.kg === undefined)) return undefined;
  return { setId: n.set.id, x, ...(v.kg !== undefined ? { kg: v.kg } : {}), reps: v.reps, set: before.length + 1, of: kin.length, ...(after ? { then: exerciseInfo(after.slot.exerciseId, records) } : {}) };
}
