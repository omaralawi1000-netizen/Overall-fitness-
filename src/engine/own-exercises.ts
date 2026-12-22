/**
 * Exercises of your own: make, copy a built-in one, change, delete. Each is one action's operations, or why not (week.ts).
 */
import { CATALOG, CATALOG_BY_ID } from './data/exercises';
import type { AnyRecord, CustomExercise, Equipment, LogType, Routine } from './model';
import type { NewRecord, Op } from './plan';
import { exerciseInfo } from './training';
import { newId } from './util';
import { freeName } from './routines';
import type { Edit, Refused } from './week';
import { openDrafts } from './workout';

const no = (why: Refused['why'], more: Partial<Refused> = {}): Refused => ({ ok: false, why, ...more });
const own = (records: AnyRecord[], id: string) => records.find((r): r is CustomExercise => r.kind === 'exercise' && r.id === id && !r.deleted);
const same = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();

/** Every muscle an exercise can be for, as the built-in ones name them. */
export const MUSCLES: readonly string[] = [...new Set(CATALOG.flatMap((x) => x.muscles))];

export interface ExerciseFields {
  name: string;
  /** main muscle first */
  muscles: string[];
  equipment: Equipment[];
  /** how a set is logged; weight and reps by default */
  logType?: LogType;
  nameDa?: string;
}

/** An exercise that already has this name, in either language (or one of its other names). */
export function exerciseNamed(records: AnyRecord[], name: string, notId?: string): string | undefined {
  return CATALOG.find((x) => x.id !== notId && (same(x.name, name) || same(x.nameDa, name) || x.aka?.some((a) => same(a, name))))?.id
    ?? records.find((r) => r.kind === 'exercise' && !r.deleted && r.id !== notId && (same(r.name, name) || same(r.nameDa, name)))?.id;
}

/**
 * A new exercise. A name that is taken answers `exists` with that exercise's id. One made before under this name and
 * deleted comes back with its history instead of starting over, when it is logged the same way (never for `fresh`).
 */
export function createExercise(records: AnyRecord[], f: ExerciseFields, fresh = false): (Edit & { id: string }) | Refused {
  const name = f.name.trim().slice(0, 60);
  if (!name) return no('noName');
  const taken = exerciseNamed(records, name) ?? (f.nameDa?.trim() ? exerciseNamed(records, f.nameDa) : undefined);
  if (taken) return no('exists', { id: taken });
  if (!f.muscles.length || f.muscles.some((m) => !MUSCLES.includes(m))) return no('missing');
  const logType = f.logType ?? 'weightReps';
  const made = { name, muscles: [...new Set(f.muscles)], equipment: [...new Set(f.equipment)], logType, ...(f.nameDa?.trim() ? { nameDa: f.nameDa.trim() } : {}), ...(f.equipment[0] ? { variant: { equipment: f.equipment[0] } } : {}) };
  const before = fresh ? undefined : records.find((r): r is CustomExercise => r.kind === 'exercise' && !!r.deleted && same(r.name, name) && r.logType === logType);
  const id = before?.id ?? newId('e');
  return { ok: true, id, type: 'exercise.create', label: `Made ${name}`, ops: [before ? { op: 'update', id, set: { nameDa: null, variant: null, ...made, deleted: null }, ifRev: before.rev } : { op: 'create', record: { id, kind: 'exercise', family: id, ...made } as NewRecord }] };
}

/** A copy of any exercise, to make your own of it ("Bench press, close"). It has its own history from the start. */
export function copyExercise(records: AnyRecord[], o: { id: string; name?: string }): (Edit & { id: string }) | Refused {
  if (!CATALOG_BY_ID.has(o.id) && !own(records, o.id)) return no('missing');
  const x = exerciseInfo(o.id, records);
  // a deleted one keeps its name here: a copy starts its own history and never brings back an older one's
  const taken = new Set([...CATALOG.map((c) => c.name), ...records.flatMap((r) => (r.kind === 'exercise' ? [r.name] : []))].map((n) => n.trim().toLowerCase()));
  return createExercise(records, { name: o.name ?? freeName(x.name, taken), muscles: x.muscles, equipment: x.equipment, logType: x.logType }, true);
}

/** Change one of your own. How it is logged can't change once sets of it are done: 60 seconds would turn into 60 kilos. */
export function editExercise(records: AnyRecord[], o: { id: string; set: Partial<ExerciseFields> }): Edit | Refused {
  if (CATALOG_BY_ID.has(o.id)) return no('builtIn');
  const x = own(records, o.id);
  if (!x) return no('missing');
  const set: Record<string, unknown> = {};
  if (o.set.name !== undefined) {
    const name = o.set.name.trim().slice(0, 60);
    if (!name) return no('noName');
    const taken = exerciseNamed(records, name, o.id);
    if (taken) return no('exists', { id: taken });
    set.name = name;
  }
  if (o.set.nameDa !== undefined) {
    const nameDa = o.set.nameDa.trim() || null, taken = nameDa && exerciseNamed(records, nameDa, o.id);
    if (taken) return no('exists', { id: taken });
    set.nameDa = nameDa;
  }
  if (o.set.muscles) { if (!o.set.muscles.length || o.set.muscles.some((m) => !MUSCLES.includes(m))) return no('missing'); set.muscles = [...new Set(o.set.muscles)]; }
  if (o.set.equipment) { set.equipment = [...new Set(o.set.equipment)]; set.variant = o.set.equipment[0] ? { ...x.variant, equipment: o.set.equipment[0] } : null; }
  if (o.set.logType && o.set.logType !== x.logType) {
    const slots = new Set(records.flatMap((r) => (r.kind === 'slot' && !r.deleted && r.exerciseId === o.id ? [r.id] : [])));
    if (records.some((r) => r.kind === 'set' && !r.deleted && !!r.done && slots.has(r.slotId))) return no('hasHistory');
    set.logType = o.set.logType;
  }
  return Object.keys(set).length ? { ok: true, type: 'exercise.edit', label: `Changed ${x.name}`, ops: [{ op: 'update', id: x.id, set, ifRev: x.rev }] } : no('nothing');
}

/** The routines an exercise is in, to say so before it is deleted. */
export const routinesWith = (records: AnyRecord[], exerciseId: string): Routine[] =>
  records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && r.items.some((i) => i.exerciseId === exerciseId));

/** Delete one of your own: it leaves every routine too, in the same action. Sets done of it stay in the history. */
export function deleteExercise(records: AnyRecord[], o: { id: string }): Edit | Refused {
  if (CATALOG_BY_ID.has(o.id)) return no('builtIn');
  const x = own(records, o.id);
  if (!x) return no('missing');
  const open = new Set(openDrafts(records).map((s) => s.id));
  if (records.some((r) => r.kind === 'slot' && !r.deleted && r.exerciseId === o.id && open.has(r.sessionId))) return no('inUse');
  const ops: Op[] = routinesWith(records, o.id).map((r) => ({ op: 'update', id: r.id, set: { items: r.items.filter((i) => i.exerciseId !== o.id) }, ifRev: r.rev }));
  return { ok: true, type: 'exercise.delete', label: `Deleted ${x.name}`, ops: [...ops, { op: 'delete', id: x.id, ifRev: x.rev }] };
}
