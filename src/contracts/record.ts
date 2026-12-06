/**
 * DRAFT contract (docs/contracts.md): the engine's side of the journal (MASTER-PLAN.md §2.2).
 *
 * The engine records facts; it does not judge them a second time. It reads the core's accepted lines in order and
 * writes each into history as one action whose id is `journal:<workoutId>:<seq>`. That id is the note of "the last
 * line recorded", saved in the same step as the line, so reading the journal twice records nothing twice. A line that
 * cannot be recorded (a bug) is parked and shown as a fault; later lines of that workout wait behind it, so nothing
 * is recorded out of order and nothing is quietly dropped.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Session, SetDone, Slot, Source, WorkSet } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { dayKeyAt } from '../engine/time';
import { deepEqual } from '../engine/util';
import { finishSession, skipRest, startSession, tickSet, untickSet } from '../engine/workout';
import type { Surface } from './commands';
import type { CoreSet, JournalLine, Numbers } from './journal';

export const lineActionId = (line: Pick<JournalLine, 'workoutId' | 'seq'>) => `journal:${line.workoutId}:${line.seq}`;

const SOURCE: Record<Surface, Source> = { screen: 'tap', lock: 'tap', watch: 'watch', coach: 'coach', voice: 'voice', system: 'system' };

/** The highest line of this workout already in history (0: none). */
export function lastRecorded(e: Engine, workoutId: string): number {
  const prefix = `journal:${workoutId}:`;
  let last = 0;
  for (const a of e.actions()) if (a.id.startsWith(prefix)) last = Math.max(last, Number(a.id.slice(prefix.length)) || 0);
  return last;
}

export type Recorded = { through: number; parked?: { seq: number; why: string } };

/**
 * Record every line after the last one recorded, in order, stopping at the first that fails. Lines that change
 * nothing in history (the rest timer's own lines) count as recorded without an action.
 */
export async function recordJournal(e: Engine, lines: readonly JournalLine[], o: { tz: string; dayStartHour?: number }): Promise<Recorded> {
  const byWorkout = new Map<string, JournalLine[]>();
  for (const l of lines) byWorkout.set(l.workoutId, [...(byWorkout.get(l.workoutId) ?? []), l]);
  let through = 0;
  for (const [workoutId, ls] of byWorkout) {
    const sorted = [...ls].sort((a, b) => a.seq - b.seq);
    let last = lastRecorded(e, workoutId);
    for (const line of sorted) {
      if (line.seq <= last) continue;
      // a gap means a line is missing: stop, never record past it
      if (line.seq !== last + 1 && !(last === 0 && line.seq === 1)) return { through, parked: { seq: line.seq, why: `line ${last + 1} is missing` } };
      const why = await recordLine(e, line, o);
      if (why) return { through, parked: { seq: line.seq, why } };
      last = line.seq;
      through = Math.max(through, line.seq);
    }
  }
  return { through };
}

/** Record one line. Returns why it could not be recorded, or nothing when it is in history (or was already). */
async function recordLine(e: Engine, line: JournalLine, o: { tz: string; dayStartHour?: number }): Promise<string | undefined> {
  const id = lineActionId(line);
  const source = SOURCE[line.source];
  try {
    if (line.command === 'undo.last' && line.effect.undid === 'workout.edit') {
      const r = await e.undo(lineActionId({ workoutId: line.workoutId, seq: line.effect.undoes! }), { id, source });
      return r.status === 'saved' || r.status === 'duplicate' ? undefined : (r.error?.message ?? `undo ${r.status}`);
    }
    const ops = toOps(line, e.allRecords(), o);
    if (typeof ops === 'string') return ops;
    // The rest timer's own lines and anything already true change nothing: nothing to write. The next pass reads
    // them again and finds nothing again, which is harmless.
    if (!ops.length) return undefined;
    const r = await e.commit({ id, type: `journal.${line.command}`, label: label(line), source, ops });
    return r.status === 'saved' || r.status === 'duplicate' || r.status === 'noop' ? undefined : (r.error?.message ?? r.status);
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function label(line: JournalLine): string {
  const what: Record<string, string> = { 'workout.start': 'Started the workout', 'set.done': 'Logged a set', 'set.adjust': 'Changed the next set',
    'rest.add': 'Longer rest', 'rest.skip': 'Skipped the rest', 'undo.last': 'Undid the last change', 'workout.edit': 'Edited the workout', 'workout.finish': 'Finished the workout' };
  return what[line.command] ?? line.command;
}

const plan = (n: Numbers) => ({ ...n });
const done = (d: Numbers & { atWall: number }): SetDone => {
  const { atWall, ...rest } = d;
  return { ...rest, at: atWall };
};

/** The engine operations for one line, worked out from the records as they are, or why that is impossible. */
export function toOps(line: JournalLine, records: AnyRecord[], o: { tz: string; dayStartHour?: number }): Op[] | string {
  const ef = line.effect;
  const byId = new Map(records.map((r) => [r.id, r]));
  const session = byId.get(line.workoutId) as Session | undefined;
  if (line.command === 'workout.start') {
    if (session) return session.kind === 'session' ? [] : 'the workout id is taken';
    return startSession({ id: line.workoutId, now: line.atWall, day: dayKeyAt(line.atWall, o.tz, o.dayStartHour ?? 0), name: ef.title ?? 'Workout', ...(ef.routineId ? { routineId: ef.routineId } : {}), slots: slotsOf(ef.sets ?? []) }).ops;
  }
  if (!session || session.kind !== 'session') return 'the workout is not in history';
  const set = ef.setId ? (byId.get(ef.setId) as WorkSet | undefined) : undefined;
  if (ef.setId && (!set || set.kind !== 'set' || set.deleted)) return `set ${ef.setId} is not in history`;
  switch (line.command) {
    case 'set.done':
      return tickSet({ session, set: set!, done: done(ef.logged!), now: line.atWall, restSec: ef.rest ? ef.rest.totalSec : undefined });
    case 'set.adjust':
      return [{ op: 'update', id: set!.id, set: { planned: { ...set!.planned, ...plan(ef.plan!) } } }];
    case 'rest.add':
      return ef.rest ? [{ op: 'update', id: session.id, set: { rest: { startedAt: ef.rest.endsAtWall - ef.rest.totalSec * 1000, endsAt: ef.rest.endsAtWall, totalSec: ef.rest.totalSec, afterSetId: ef.rest.afterSetId } } }] : [];
    case 'rest.skip':
      return skipRest(session);
    case 'undo.last':
      if (ef.undid === 'set.done') return untickSet(session, set!);
      if (ef.undid === 'set.adjust') return [{ op: 'update', id: set!.id, set: { planned: { ...set!.planned, ...plan(ef.plan!) } } }];
      return 'unknown undo';
    case 'workout.edit':
      return syncSets(session, ef.sets ?? [], records);
    case 'workout.finish':
      return finishSession(session, line.atWall);
    case 'rest.alarm':
    case 'rest.alerted':
      return [];
  }
  return `no rule for ${line.command}`;
}

function slotsOf(sets: CoreSet[]) {
  const slots: { id: string; exerciseId: string; restSec: number; sets: { id: string; type: 'warmup' | 'working'; planned: Numbers }[] }[] = [];
  for (const s of sets) {
    let slot = slots.find((x) => x.id === s.slotId);
    if (!slot) slots.push(slot = { id: s.slotId, exerciseId: s.exerciseId, restSec: s.restSec, sets: [] });
    slot.sets.push({ id: s.id, type: s.type, planned: plan(s.plan) });
  }
  return slots;
}

/** Make the workout's slots and sets in history match the core's list: create, update, reorder and delete. */
function syncSets(session: Session, target: CoreSet[], records: AnyRecord[]): Op[] | string {
  const mine = records.filter((r) => (r.kind === 'slot' || r.kind === 'set') && (r as Slot | WorkSet).sessionId === session.id);
  const byId = new Map(mine.map((r) => [r.id, r]));
  const ops: Op[] = [];
  const slotOrder = [...new Set(target.map((s) => s.slotId))];
  for (const [i, slotId] of slotOrder.entries()) {
    const first = target.find((s) => s.slotId === slotId)!;
    const slot = byId.get(slotId) as Slot | undefined;
    if (slot?.deleted) return `slot ${slotId} was deleted`;
    if (!slot) ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day: session.day, sessionId: session.id, exerciseId: first.exerciseId, order: i, restSec: first.restSec } as NewRecord });
    else if (slot.order !== i || slot.exerciseId !== first.exerciseId) ops.push({ op: 'update', id: slotId, set: { order: i, exerciseId: first.exerciseId } });
  }
  for (const slotId of slotOrder) {
    for (const [j, s] of target.filter((x) => x.slotId === slotId).entries()) {
      const set = byId.get(s.id) as WorkSet | undefined;
      if (set?.deleted) return `set ${s.id} was deleted`;
      // the core's plan holds only the numbers; a routine's rep range stays on the engine's set
      const want = { slotId, order: j, type: s.type, planned: { ...set?.planned, ...plan(s.plan) }, ...(s.done ? { done: done(s.done) } : {}) };
      if (!set) { ops.push({ op: 'create', record: { id: s.id, kind: 'set', day: session.day, sessionId: session.id, ...want } as NewRecord }); continue; }
      const change: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(want)) if (!deepEqual((set as unknown as Record<string, unknown>)[k], v)) change[k] = v;
      if (!s.done && set.done) change.done = null;
      if (Object.keys(change).length) ops.push({ op: 'update', id: s.id, set: change });
    }
  }
  const keep = new Set([...slotOrder, ...target.map((s) => s.id)]);
  for (const r of mine) if (!r.deleted && !keep.has(r.id)) ops.push({ op: 'delete', id: r.id });
  return ops;
}
