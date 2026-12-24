/**
 * Everything a screen, the home or the Coach can do to the workout that is running, one function per tap. log.ts has the
 * rules they all follow (pure, one action, one Undo, `why` when it can't be done); docs/engine/LOGGING.md has them in plain
 * words. The lock screen and the watch need nothing from here: they follow every change by themselves (contracts/live.ts).
 */
import { change, find, no, settingsIn, type LogCtx, type Logged, type Refused } from './log';
import type { LogType, Session, SetDone, Slot, WorkSet } from './model';
import type { Op } from './plan';
import * as T from './training';
import { newId } from './util';
import * as W from './workout';

/** Numbers typed for a set; a key with undefined is a number that was cleared. */
export type Typed = Partial<Pick<SetDone, 'kg' | 'reps' | 'durationSec' | 'distanceM' | 'rpe' | 'rir'>>;

/** Rest after a set when neither the exercise nor the settings say one. */
const REST_SEC = 120;
const restDefault = (c: LogCtx) => settingsIn(c.records)?.restDefaultSec ?? REST_SEC;
const running = (c: LogCtx, id: string): Session | undefined => {
  const s = find(c, id, 'session');
  return s && (s.state === 'active' || s.state === 'paused') ? s : undefined;
};
interface Place { session: Session; slot: Slot; sets: WorkSet[]; x: T.ExerciseInfo }
function slotIn(c: LogCtx, slotId: string): Place | undefined {
  const slot = find(c, slotId, 'slot'), session = slot && running(c, slot.sessionId);
  return slot && session ? { session, slot, sets: W.setsOf(c.records, session.id).find((g) => g.slot.id === slotId)?.sets ?? [], x: T.exerciseInfo(slot.exerciseId, c.records) } : undefined;
}
function setIn(c: LogCtx, setId: string): (Place & { set: WorkSet }) | undefined {
  const set = find(c, setId, 'set'), at = set && slotIn(c, set.slotId);
  return set && at ? { ...at, set } : undefined;
}
const onSession = (c: LogCtx, id: string, type: string, label: (s: Session) => string, ops: (s: Session) => Op[]): Logged => {
  const s = running(c, id);
  return s ? change(id, type, label(s), ops(s)) : no('missing');
};

// ── sets ─────────────────────────────────────────────────

/** What a tick would log now: typed, else what the screen shows for the set. */
function numbersFor(c: LogCtx, setId: string, typed: Typed = {}): Omit<SetDone, 'at'> | undefined {
  const at = setIn(c, setId);
  if (!at) return undefined;
  const shown = T.shownSets(at.sets, T.lastTime(c.records, at.slot.exerciseId, at.session.id)).find((s) => s.set.id === setId);
  return T.onlyFor(at.x.logType, { ...shown?.values, ...cleared(at.x.logType, typed) });
}

/**
 * Done: log a set and start its rest; a paused workout carries on with it. `empty`: a number is missing, so ask for it.
 * `same`: it is done already. `best`: a new best with it.
 */
export function doneSet(c: LogCtx, setId: string, typed?: Typed): (Extract<Logged, { ok: true }> & { best: boolean }) | Refused {
  const at = setIn(c, setId);
  if (!at) return no('missing');
  const { session, slot, set, x } = at;
  if (set.done) return no('same');
  const done = numbersFor(c, setId, typed)!;
  if (!T.canLog(x.logType, done)) return no('empty', 'set');
  const best = set.type === 'working' && !!T.newBest(x.logType, done, T.priorFor(c.records, session, slot, set));
  const ops = [...W.cameBack(c.records, session, c.now).ops, ...W.resumeSession(session, c.now), ...W.tickSet({ session: { ...session, state: 'active' }, set, done, now: c.now, restSec: slot.restSec ?? restDefault(c) })];
  const label = set.type === 'warmup' ? 'W' : W.shownNumber(c.records, set);
  const r = change(setId, 'set.tick', `Ticked set ${label} of ${x.name}: ${done.reps ?? '–'} × ${done.kg ?? 0} kg`, ops);
  return r.ok ? { ...r, best } : r;
}

/** Not done after all; the rest it started stops. */
export function undoneSet(c: LogCtx, setId: string): Logged {
  const at = setIn(c, setId);
  return at ? change(setId, 'set.untick', `Unticked a set of ${at.x.name}`, at.set.done ? W.untickSet(at.session, at.set) : []) : no('missing');
}

/** An added weight cleared on a bodyweight move is none (0), so last time's never comes back in its place. */
const cleared = (lt: LogType, v: Typed): Typed => (lt === 'bodyweightReps' && 'kg' in v && v.kg === undefined ? { ...v, kg: 0 } : v);

/**
 * New numbers for a set. Not done yet: what its tick will log. Done: what it logged; a cleared number is gone, and when
 * what is left can't be logged (no reps) the set isn't done any more and the numbers wait on it.
 */
export function changeSet(c: LogCtx, setId: string, typed: Typed): Logged {
  const at = setIn(c, setId);
  if (!at) return no('missing');
  const { set, x } = at, lt = x.logType, v = cleared(lt, typed);
  if (!set.done) return change(setId, 'set.plan', 'Changed the numbers for a set', [{ op: 'update', id: setId, set: { planned: T.onlyFor(lt, { ...set.planned, ...v }) } }]);
  const done = T.onlyFor(lt, { ...set.done, ...v });
  if (T.canLog(lt, done)) return change(setId, 'set.edit', 'Changed a logged set', [{ op: 'update', id: setId, set: { done } }]);
  const { at: _at, rpe: _rpe, rir: _rir, entered: _entered, ...plan } = done;
  return change(setId, 'set.untick', 'Cleared a logged set', [...W.untickSet(at.session, set), { op: 'update', id: setId, set: { planned: T.onlyFor(lt, { ...set.planned, ...plan, ...v }) } }]);
}

/** One more set, like the last working one. */
export function moreSets(c: LogCtx, slotId: string): Logged {
  const at = slotIn(c, slotId);
  if (!at) return no('missing');
  const last = at.sets.filter((s) => s.type === 'working').at(-1), id = newId('t');
  return change(id, 'set.add', `Added a set to ${at.x.name}`, W.addSet({ slot: at.slot, sets: at.sets, id, planned: last?.done ? { kg: last.done.kg, reps: last.done.reps } : last?.planned }));
}
export function dropSet(c: LogCtx, setId: string): Logged {
  const at = setIn(c, setId);
  return at ? change(setId, 'set.delete', 'Deleted a set', T.deleteSet(at.session, at.set)) : no('missing');
}
export function setKind(c: LogCtx, setId: string, type: 'warmup' | 'working'): Logged {
  const at = setIn(c, setId);
  return at ? change(setId, 'set.type', type === 'warmup' ? 'Made it a warm-up' : 'Made it a working set', T.setType(at.set, type)) : no('missing');
}

// ── exercises ────────────────────────────────────────────

export const addExercise = (c: LogCtx, id: string, exerciseId: string): Logged =>
  onSession(c, id, 'exercise.add', () => `Added ${T.exerciseInfo(exerciseId, c.records).name}`, (session) => T.addExercise({ session, records: c.records, exerciseId, restSec: restDefault(c) }));
export function swapExercise(c: LogCtx, slotId: string, exerciseId: string): Logged {
  const at = slotIn(c, slotId);
  return at ? change(slotId, 'exercise.swap', `Swapped to ${T.exerciseInfo(exerciseId, c.records).name}`, T.swapExercise({ session: at.session, records: c.records, slot: at.slot, exerciseId })) : no('missing');
}
export function removeExercise(c: LogCtx, slotId: string): Logged {
  const at = slotIn(c, slotId);
  return at ? change(slotId, 'exercise.remove', `Removed ${at.x.name}`, T.removeExercise({ session: at.session, records: c.records, slot: at.slot })) : no('missing');
}
export function moveExercise(c: LogCtx, slotId: string, by: -1 | 1): Logged {
  const at = slotIn(c, slotId);
  return at ? change(slotId, 'exercise.move', `Moved ${at.x.name} ${by < 0 ? 'up' : 'down'}`, T.moveExercise({ session: at.session, records: c.records, slot: at.slot, by })) : no('missing');
}
/** The exercise's rest from its next tick on, longer or shorter by so much. */
export function restTime(c: LogCtx, slotId: string, bySec: number): Logged {
  const at = slotIn(c, slotId);
  return at ? change(slotId, 'slot.rest', 'Rest time', T.setRest(at.slot, (at.slot.restSec ?? restDefault(c)) + bySec)) : no('missing');
}

// ── the rest and the workout itself ──────────────────────

/** The rest that runs now, longer (+30) or shorter (−15). */
export const adjustRest = (c: LogCtx, id: string, sec: number): Logged =>
  onSession(c, id, 'rest.adjust', () => `Rest ${sec > 0 ? '+' : ''}${sec} s`, (s) => W.adjustRest(s, sec, c.now));
export const skipRest = (c: LogCtx, id: string): Logged => onSession(c, id, 'rest.skip', () => 'Skipped the rest', W.skipRest);
export const pauseWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.pause', (s) => `Paused ${s.name}`, (s) => { const back = W.cameBack(c.records, s, c.now); return [...back.ops, ...W.pauseSession(back.session, c.now)]; });
export const resumeWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.resume', (s) => `Resumed ${s.name}`, (s) => W.resumeSession(s, c.now));
export const renameWorkout = (c: LogCtx, id: string, name: string): Logged => onSession(c, id, 'session.rename', () => 'Renamed the workout', (s) => T.rename(s, name));
/** Thrown away: only Undo of this brings it back. To finish it: logWorkout.ts `finishWorkout`. */
export const discardWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.discard', (s) => `Threw away ${s.name}`, (s) => W.discardSession(s, c.now));
