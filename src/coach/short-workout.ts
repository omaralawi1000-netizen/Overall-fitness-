import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { AnyRecord, CustomExercise } from '../engine/model';
import { openDrafts, shortFinish } from '../engine/workout';

/** Match only a complete time-budget request. A health concern or a second question still goes to the Coach. */
export function shortWorkoutMinutes(text: string): number | undefined {
  const m = text.trim().match(/^(?:(?:i(?:['’]ve)? (?:only )?(?:have|got)|i have only|jeg har(?: kun)?|shorten (?:this|my|the) workout to|kort (?:mit |dette )?pas ned til)\s+(\d+)\s*(?:minutes?|minutter|min\.?)(?:\s+(?:left|remaining|tilbage))?|(\d+)\s*(?:minutes?|minutter|min\.?)\s+(?:left|remaining|tilbage))[.?!]?$/iu);
  const minutes = Number(m?.[1] ?? m?.[2]);
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : undefined;
}

export function currentWorkouts(records: AnyRecord[], now: number) {
  return openDrafts(records).filter((s) => {
    const elapsed = now - (s.startedAt ?? s.at);
    return elapsed >= 0 && elapsed <= 12 * 3_600_000;
  });
}

export function workoutFinish(records: AnyRecord[], sessionId: string, minutes: number, now: number, da: boolean) {
  const session = currentWorkouts(records, now).find((s) => s.id === sessionId);
  if (!session) return null;
  const finish = shortFinish(records, sessionId, minutes, now);
  if (!finish) return null;
  const groups: { name: string; exerciseId: string; count: number }[] = [];
  const custom = new Map(records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted).map((r) => [r.id, r]));
  for (const { exerciseId } of finish.keep) {
    const exercise = custom.get(exerciseId) ?? CATALOG_BY_ID.get(exerciseId);
    const last = groups.at(-1);
    if (last?.exerciseId === exerciseId) last.count++;
    else groups.push({ exerciseId, name: (da && exercise?.nameDa) || exercise?.name || exerciseId, count: 1 });
  }
  const lifts = groups.map(({ name, count }) => `${count} × ${name}`).join(', ');
  const label = `${session.name} (~${minutes} min): ${lifts}`;
  return { ...finish, label, session };
}
