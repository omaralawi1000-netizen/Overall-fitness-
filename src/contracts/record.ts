/**
 * DRAFT contract (docs/contracts.md): the engine's side of the journal (MASTER-PLAN.md §2.2).
 *
 * The engine records facts; it does not judge them a second time. It reads the core's accepted lines in order and
 * writes each into history as one action whose id is `journal:<workoutId>:<seq>`. That saved action is the note of
 * "this line is recorded", written in the same step as the line, so reading the journal twice records nothing twice.
 * A line that changes nothing in history (the rest timer's own lines) saves no action; it is read again on the next
 * pass and again changes nothing, which is harmless because nothing after it has been recorded yet. A line that
 * cannot be recorded (a bug) is parked and shown as a fault; later lines of that workout wait behind it, so nothing
 * is recorded out of order and nothing is quietly dropped.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Session, SetDone, SetPlan, Slot, WorkSet } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { dayKeyAt } from '../engine/time';
import { deepEqual } from '../engine/util';
import { beginPlanned, finishSession, skipRest, startSession, tickSet, untickSet } from '../engine/workout';
import { SURFACE_SOURCE } from './commands';
import type { CoreSet, JournalLine, Numbers } from './journal';

export const lineActionId = (line: Pick<JournalLine, 'workoutId' | 'seq'>) => `journal:${line.workoutId}:${line.seq}`;

/**
 * The last line of this workout already in history (0: none): the highest line whose action is saved, read from the
 * database itself, never from the recent-history list kept in memory.
 */
export async function lastRecorded(e: Engine, lines: readonly JournalLine[]): Promise<number> {
  for (const line of [...lines].sort((a, b) => b.seq - a.seq)) if (await e.storedChange(lineActionId(line))) return line.seq;
  return 0;
}

/**
 * For a batch the core marks as it goes (it hands over only the lines after the last one it was told is recorded):
 * per workout, the line just before the batch's first, which is in history already. Without it a second pass can't
 * tell where it starts, because the lines it was told about are no longer in the batch, and the rest timer's own lines
 * have no action to find (review of 10 Dec, finding 1).
 */
export function recordedBefore(lines: readonly Pick<JournalLine, 'workoutId' | 'seq'>[]): Record<string, number> {
  const first = new Map<string, number>();
  for (const l of lines) first.set(l.workoutId, Math.min(first.get(l.workoutId) ?? Infinity, l.seq));
  return Object.fromEntries([...first].map(([w, seq]) => [w, seq - 1]));
}

/**
 * The core's unrecorded lines as this app can read them. A line it can't read (a newer format: "update Aven") stops its
 * workout there: the lines after it are left out, so they are neither recorded nor marked, and the core keeps the
 * unreadable one. A line too broken to say which workout it is stops them all. Without this the readable line after
 * it would be recorded and marked, and the mark would take the unread line with it (Codex, 13 Dec).
 */
export function readUnrecorded(raws: readonly unknown[], read: (raw: unknown) => { ok: boolean; value?: JournalLine }): { lines: JournalLine[]; unreadable: number } {
  const ok: JournalLine[] = [];
  const stop = new Map<string, number>();
  let unreadable = 0, blind = false;
  for (const raw of raws) {
    const r = read(raw);
    if (r.ok && r.value) { ok.push(r.value); continue; }
    unreadable++;
    const o = (raw && typeof raw === 'object' ? raw : {}) as { workoutId?: unknown; seq?: unknown };
    // no usable seq: the whole of its workout waits (the other workouts carry on)
    if (typeof o.workoutId === 'string') stop.set(o.workoutId, Math.min(stop.get(o.workoutId) ?? Infinity, typeof o.seq === 'number' && Number.isFinite(o.seq) ? o.seq : -Infinity));
    else blind = true;
  }
  return { lines: blind ? [] : ok.filter((l) => l.seq < (stop.get(l.workoutId) ?? Infinity)), unreadable };
}

/** Per workout: the last line now in history, and the line that stopped it, if one did. */
export type Recorded = Record<string, { through: number; parked?: { seq: number; why: string } }>;

/**
 * Record every line after the last one recorded, in order. A line that fails (or a missing line) stops that workout
 * only; the other workouts in the batch carry on. Lines that change nothing in history (the rest timer's own lines)
 * count as recorded without an action.
 */
export async function recordJournal(e: Engine, lines: readonly JournalLine[], o: { tz: string; dayStartHour?: number; after?: Readonly<Record<string, number>> }): Promise<Recorded> {
  const byWorkout = new Map<string, JournalLine[]>();
  for (const l of lines) byWorkout.set(l.workoutId, [...(byWorkout.get(l.workoutId) ?? []), l]);
  const out: Recorded = Object.create(null); // own keys only, whatever the workout id ("__proto__" too)
  for (const [workoutId, ls] of byWorkout) {
    const sorted = [...ls].sort((a, b) => a.seq - b.seq);
    // `after`: the line a restored recovery file's history already holds (written into the file at its cut-off). A
    // restore brings back the records, not the journal's own actions, so on a clean install this is the starting point.
    let last = Math.max(await lastRecorded(e, sorted), o.after && Object.hasOwn(o.after, workoutId) ? o.after[workoutId] : 0);
    let parked: { seq: number; why: string } | undefined;
    for (const line of sorted) {
      if (line.seq <= last) continue;
      // a gap means a line is missing: stop this workout, never record past it
      if (line.seq !== last + 1) { parked = { seq: line.seq, why: `line ${last + 1} is missing` }; break; }
      const why = await recordLine(e, line, o);
      if (why) { parked = { seq: line.seq, why }; break; }
      last = line.seq;
    }
    out[workoutId] = parked ? { through: last, parked } : { through: last };
  }
  return out;
}

/** Record one line. Returns why it could not be recorded, or nothing when it is in history (or was already). */
async function recordLine(e: Engine, line: JournalLine, o: { tz: string; dayStartHour?: number }): Promise<string | undefined> {
  const id = lineActionId(line);
  const source = SURFACE_SOURCE[line.source];
  try {
    // Worked out inside the write, from what is saved: never from the screen's copy, which can show a change still
    // being saved (and maybe failing) as if it were in history. Only this workout's records are read (toOps needs no
    // other), so recording a line costs the same with two months of history or ten years.
    let why: string | undefined;
    const ops = (stored: AnyRecord[]) => {
      const out = toOps(line, stored, o);
      if (typeof out === 'string') { why = out; return []; }
      return out;
    };
    const ids = line.effect.setId ? [line.effect.setId] : [];
    const r = await e.commit({ id, type: `journal.${line.command}`, label: label(line), source, ops: [], opsFromWorkout: { sessionId: line.workoutId, ids, ops } });
    if (why) return why;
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

const NUMBERS = ['kg', 'reps', 'durationSec', 'distanceM'];
/** The core's plan holds only the numbers, and holds all of them: they replace the engine's numbers; anything else on
 * the engine's plan (a routine's rep range) stays. */
const planned = (was: SetPlan | undefined, n: Numbers): SetPlan => {
  const keep = Object.fromEntries(Object.entries(was ?? {}).filter(([k]) => !NUMBERS.includes(k)));
  return { ...keep, ...n };
};
const done = (d: Numbers & { atWall: number }): SetDone => {
  const { atWall, ...rest } = d;
  return { ...rest, at: atWall };
};

/**
 * The engine operations for one line, worked out from the records as they are, or why that is impossible. Reads only
 * the workout itself, its slots and sets, and the line's set (recordLine hands over just those).
 */
export function toOps(line: JournalLine, records: AnyRecord[], o: { tz: string; dayStartHour?: number }): Op[] | string {
  const ef = line.effect;
  const byId = new Map(records.map((r) => [r.id, r]));
  const session = byId.get(line.workoutId) as Session | undefined;
  if (line.command === 'workout.start') {
    if (session && session.kind !== 'session') return 'the workout id is taken';
    // A workout planned ahead in history becomes the running one: started now, with the sets the core started with.
    if (session?.state === 'planned') {
      const synced = syncSets(session, ef.sets ?? [], records);
      return typeof synced === 'string' ? synced : [...beginPlanned(session, line.atWall, dayKeyAt(line.atWall, o.tz, o.dayStartHour ?? 0)), ...synced];
    }
    if (session) return [];
    return startSession({ id: line.workoutId, now: line.atWall, day: dayKeyAt(line.atWall, o.tz, o.dayStartHour ?? 0), name: ef.title ?? 'Workout', ...(ef.routineId ? { routineId: ef.routineId } : {}), slots: slotsOf(ef.sets ?? []) }).ops;
  }
  if (!session || session.kind !== 'session') return 'the workout is not in history';
  const set = ef.setId ? (byId.get(ef.setId) as WorkSet | undefined) : undefined;
  if (ef.setId && (!set || set.kind !== 'set' || set.deleted)) return `set ${ef.setId} is not in history`;
  switch (line.command) {
    case 'set.done':
      return tickSet({ session, set: set!, done: done(ef.logged!), now: line.atWall, restSec: ef.rest ? ef.rest.totalSec : undefined });
    case 'set.adjust':
      return [{ op: 'update', id: set!.id, set: { planned: planned(set!.planned, ef.plan!) } }];
    case 'rest.add':
      return ef.rest ? [{ op: 'update', id: session.id, set: { rest: { startedAt: ef.rest.endsAtWall - ef.rest.totalSec * 1000, endsAt: ef.rest.endsAtWall, totalSec: ef.rest.totalSec, afterSetId: ef.rest.afterSetId } } }] : [];
    case 'rest.skip':
      return skipRest(session);
    case 'undo.last':
      if (ef.undid === 'set.done') return untickSet(session, set!);
      if (ef.undid === 'set.adjust') return [{ op: 'update', id: set!.id, set: { planned: planned(set!.planned, ef.plan!) } }];
      // the undo of an edit carries the whole list as it was: history is made to match it, bringing back what the edit removed
      if (ef.undid === 'workout.edit') return syncSets(session, ef.sets ?? [], records);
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
    slot.sets.push({ id: s.id, type: s.type, planned: { ...s.plan } });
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
    const want = { order: i, exerciseId: first.exerciseId, restSec: first.restSec };
    if (!slot) { ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day: session.day, sessionId: session.id, ...want } as NewRecord }); continue; }
    const change = diff(slot, want);
    if (slot.deleted) change.deleted = null; // brought back (the undo of an edit that removed it)
    if (Object.keys(change).length) ops.push({ op: 'update', id: slotId, set: change });
  }
  for (const slotId of slotOrder) {
    for (const [j, s] of target.filter((x) => x.slotId === slotId).entries()) {
      const set = byId.get(s.id) as WorkSet | undefined;
      const want = { slotId, order: j, type: s.type, planned: planned(set?.planned, s.plan), ...(s.done ? { done: done(s.done) } : {}) };
      if (!set) { ops.push({ op: 'create', record: { id: s.id, kind: 'set', day: session.day, sessionId: session.id, ...want } as NewRecord }); continue; }
      const change = diff(set, want);
      if (!s.done && set.done) change.done = null;
      if (set.deleted) change.deleted = null;
      if (Object.keys(change).length) ops.push({ op: 'update', id: s.id, set: change });
    }
  }
  const keep = new Set([...slotOrder, ...target.map((s) => s.id)]);
  for (const r of mine) if (!r.deleted && !keep.has(r.id)) ops.push({ op: 'delete', id: r.id });
  return ops;
}

function diff(rec: object, want: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(want)) if (!deepEqual((rec as Record<string, unknown>)[k], v)) out[k] = v;
  return out;
}
