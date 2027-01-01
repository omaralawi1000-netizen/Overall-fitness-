/**
 * Everything a screen, the home or the Coach can do to the workout that is running, one function per tap. log.ts has the
 * rules they all follow (pure, one action, one Undo, `why` when it can't be done); docs/engine/LOGGING.md has them in plain
 * words. The lock screen and the watch need nothing from here: they follow every change by themselves (contracts/live.ts).
 */
import { change, find, no, settingsIn, type LogCtx, type Logged, type Refused } from './log';
import type { AnyRecord, LogType, Session, SetDone, Slot, WorkSet } from './model';
import type { Op } from './plan';
import * as T from './training';
import { deepEqual, newId } from './util';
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
  const shown = T.shownSets(at.sets, T.lastTime(c.records, at.slot.exerciseId, at.session.id, T.blockOf(c.records, at.slot))).find((s) => s.set.id === setId);
  return told({ ...T.onlyFor(at.x.logType, { ...shown?.values, ...cleared(at.x.logType, typed) }) });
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
  // the rest comes after the round of a superset, not between the two
  const then = W.turns(W.setsOf(c.records, session.id).map((g) => ({ ...g, sets: g.sets.map((s) => (s.id === setId ? { ...s, done: { ...done, at: c.now } } : s)) }))).find((t) => t.set.id === setId);
  const best = set.type === 'working' && !!T.newBest(x.logType, done, T.priorFor(c.records, session, slot, set));
  const ops = [...W.restTaken(c.records, session, c.now, false), ...W.cameBack(c.records, session, c.now).ops, ...W.resumeSession(session, c.now), ...W.tickSet({ session: { ...session, state: 'active' }, set, done, now: c.now, restSec: then?.straightOn ? 0 : slot.restSec ?? restDefault(c) }),
    ...(typed ? goAlong(c, { ...at, set: { ...set, done: { ...done, at: c.now } } }, cleared(x.logType, typed)) : [])];
  const label = set.type === 'warmup' ? 'W' : W.shownNumber(c.records, set);
  const r = change(setId, 'set.tick', `Ticked set ${label} of ${x.name}: ${done.reps ?? '–'} × ${done.kg ?? 0} kg`, ops);
  return r.ok ? { ...r, best } : r;
}

/** Is a set that is done a new best, as its numbers are now? */
export function isBest(c: LogCtx, setId: string): boolean {
  const at = setIn(c, setId);
  return !!at?.set.done && at.set.type === 'working' && !!T.newBest(at.x.logType, at.set.done, T.priorFor(c.records, at.session, at.slot, at.set));
}

/** Not done after all; the rest it started stops. */
export function undoneSet(c: LogCtx, setId: string): Logged {
  const at = setIn(c, setId);
  return at ? change(setId, 'set.untick', `Unticked a set of ${at.x.name}`, at.set.done ? W.untickSet(c.records, at.session, at.set, c.now) : []) : no('missing');
}

/** A number an exercise can do without, cleared, is none (0) in the plan, so last time's never comes back in its place: the
 *  weight on a bodyweight move, the time of a run. */
const cleared = (lt: LogType, v: Typed): Typed => {
  const may = lt === 'bodyweightReps' ? 'kg' : lt === 'distance' ? 'durationSec' : undefined;
  return may && may in v && v[may] === undefined ? { ...v, [may]: 0 } : v;
};
/** What is saved with a set: a cleared time is no time. */
const told = <T extends Omit<SetDone, 'at'>>(d: T): T => { if (!d.durationSec) delete d.durationSec; return d; };

/**
 * The sets still to do after one whose numbers changed go along with it: those at the same weight take the new weight, and
 * after fewer reps than asked none of them asks for more than he got, so the next Done says what is likely true too. A set
 * corrected after a later one at that weight was done moves nothing: that later one has the last word.
 */
function goAlong(c: LogCtx, { session, slot, sets, set, x }: Place & { set: WorkSet }, v: Typed): Op[] {
  if (set.type !== 'working') return [];
  const shown = T.shownSets(sets, T.lastTime(c.records, slot.exerciseId, session.id, T.blockOf(c.records, slot))), i = shown.findIndex((s) => s.set.id === set.id), was = shown[i].values;
  const same = shown.slice(i + 1).filter(({ set: s, values }) => s.type === 'working' && !s.skipped && values.kg === was.kg);
  if (same.some(({ set: s }) => s.done)) return [];
  // against what it asked before an earlier set lowered it: six again after six of eight is still two short
  const most = set.done && v.reps !== undefined && v.reps < (set.planned?.asked ?? set.planned?.reps ?? was.reps ?? 0) ? v.reps : Infinity;
  return same.flatMap(({ set: s, values }): Op[] => {
    const { asked, ...plan } = s.planned ?? {}, own = asked ?? plan.reps ?? values.reps ?? 0;
    const reps = !set.done || v.reps === undefined ? (asked ? { asked } : {}) : most < own ? { reps: most, asked: own } : asked ? { reps: asked } : {};
    const next = T.onlyFor(x.logType, { ...plan, ...(v.kg !== undefined ? { kg: v.kg } : {}), ...reps });
    return deepEqual(next, s.planned ?? {}) ? [] : [{ op: 'update', id: s.id, set: { planned: next } }];
  });
}

/**
 * New numbers for a set. Not done yet: what its tick will log. Done: what it logged; a cleared number is gone, and when
 * what is left can't be logged (no reps) the set isn't done any more and the numbers wait on it. The ones after it go along.
 */
export function changeSet(c: LogCtx, setId: string, typed: Typed): Logged {
  const at = setIn(c, setId);
  if (!at) return no('missing');
  const { set, x } = at, lt = x.logType, v = cleared(lt, typed);
  // reps he typed himself are the plan now; the ones that stood there already aren't his
  const { asked, ...own } = set.planned ?? {}, plans = { ...own, ...(asked && (v.reps === undefined || v.reps === own.reps) ? { asked } : {}) };
  if (!set.done) return change(setId, 'set.plan', 'Changed the numbers for a set', [{ op: 'update', id: setId, set: { planned: T.onlyFor(lt, { ...plans, ...v }) } }, ...goAlong(c, at, v)]);
  // another weight is no longer what he said in pounds
  const done = told(T.onlyFor(lt, { ...set.done, ...v, ...(v.kg !== undefined && v.kg !== set.done.kg ? { entered: undefined } : {}) }));
  if (T.canLog(lt, done)) return change(setId, 'set.edit', 'Changed a logged set', [...(deepEqual(done, set.done) ? [] : [{ op: 'update' as const, id: setId, set: { done } }]), ...goAlong(c, at, v)]);
  const { at: _at, rpe: _rpe, rir: _rir, entered: _entered, ...plan } = done;
  return change(setId, 'set.untick', 'Cleared a logged set', [...W.untickSet(c.records, at.session, set, c.now), { op: 'update', id: setId, set: { planned: T.onlyFor(lt, { ...set.planned, ...plan, ...v }) } }]);
}

/** The pad's own button, "Log set": Done with these numbers, or, when the set was logged on the lock screen meanwhile, that set with them. */
export function logNumbers(c: LogCtx, setId: string, typed: Typed): ReturnType<typeof doneSet> | Logged {
  const r = doneSet(c, setId, typed);
  if (r.ok || r.why !== 'same') return r;
  const fix = changeSet(c, setId, typed);
  return fix.ok && fix.action.type === 'set.untick' ? no('empty', 'set') : fix;
}

export interface JustLogged { setId: string; exerciseId: string; kg?: number; /** the reps it asked for */ asked: number; /** the reps it says now */ reps: number; /** the numbers to tap when it wasn't that many */ choices: number[] }
/**
 * The set done last, for "got all 8?" right after Done: a tap on another number is `changeSet` with those reps. Null when
 * the last one has no reps to miss (a warm-up, a hold, a run), or nothing is done yet.
 */
export function justLogged(records: AnyRecord[], sessionId: string): JustLogged | null {
  const done = W.setsOf(records, sessionId).flatMap((g) => g.sets.flatMap((set) => (set.done ? [{ slot: g.slot, set, at: set.done.at }] : [])));
  const last = done.reduce<(typeof done)[number] | undefined>((a, b) => (a && a.at > b.at ? a : b), undefined);
  const reps = last?.set.done?.reps;
  if (!last || last.set.type !== 'working' || reps === undefined) return null;
  const asked = last.set.planned?.reps ?? reps, from = Math.max(1, Math.min(asked - 4, reps));
  return { setId: last.set.id, exerciseId: last.slot.exerciseId, ...(last.set.done!.kg !== undefined ? { kg: last.set.done!.kg } : {}), asked, reps, choices: Array.from({ length: Math.max(asked + 2, reps) - from + 1 }, (_, i) => from + i) };
}

/** One more set, like the last working one. */
export function moreSets(c: LogCtx, slotId: string): Logged {
  const at = slotIn(c, slotId);
  if (!at) return no('missing');
  const last = at.sets.filter((s) => s.type === 'working').at(-1), did = last?.done, id = newId('t');
  // only the numbers it has: pull-ups without a weight, a plank's time (OnePlus, 24 Dec)
  const planned = did ? T.onlyFor(at.x.logType, { kg: did.kg, reps: did.reps, durationSec: did.durationSec, distanceM: did.distanceM }) : last?.planned;
  return change(id, 'set.add', `Added a set to ${at.x.name}`, W.addSet({ slot: at.slot, sets: at.sets, id, planned }));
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
/** Done in turn with the exercise after it (a superset), or one after the other again. */
export function pairExercise(c: LogCtx, slotId: string, on: boolean): Logged {
  const at = slotIn(c, slotId);
  if (!at) return no('missing');
  const slots = W.setsOf(c.records, at.session.id).map((g) => g.slot), i = slots.findIndex((s) => s.id === slotId), next = slots[i + 1];
  if (!next) return no('missing');
  const groups = W.paired(slots, i, on), other = T.exerciseInfo(next.exerciseId, c.records).name;
  return change(slotId, 'exercise.pair', on ? `${at.x.name} and ${other} in turn` : `${at.x.name} and ${other} one after the other`,
    slots.flatMap((s, k): Op[] => (s.supersetGroup === groups[k] ? [] : [{ op: 'update', id: s.id, set: { supersetGroup: groups[k] ?? null } }])));
}
/** The exercise's rest from its next tick on, longer or shorter by so much. */
export function restTime(c: LogCtx, slotId: string, bySec: number): Logged {
  const at = slotIn(c, slotId);
  return at ? change(slotId, 'slot.rest', 'Rest time', T.setRest(at.slot, (at.slot.restSec ?? restDefault(c)) + bySec)) : no('missing');
}

/** His own words on an exercise in this workout: a cue, the seat height, how it felt. Empty takes it off. Also once the workout is over. */
export function noteExercise(c: LogCtx, slotId: string, text: string): Logged {
  const slot = find(c, slotId, 'slot'), session = slot && find(c, slot.sessionId, 'session'), note = text.trim();
  if (!slot || !session || session.state === 'abandoned') return no('missing');
  if (note === (slot.note ?? '')) return no('same');
  return change(slotId, 'exercise.note', `Note on ${T.exerciseInfo(slot.exerciseId, c.records).name}`, [{ op: 'update', id: slotId, set: { note: note || null } }]);
}
/** What to show with an exercise: its note in this workout (one from the routine comes along), and what he wrote the last time he did it. */
export function exerciseNotes(records: AnyRecord[], slotId: string): { now?: string; last?: { text: string; day: string } } {
  const slot = records.find((r): r is Slot => r.kind === 'slot' && r.id === slotId && !r.deleted), session = slot && records.find((r): r is Session => r.kind === 'session' && r.id === slot.sessionId);
  if (!slot || !session) return {};
  const start = session.startedAt ?? session.at, before = T.pastOf(T.performances(records, slot.exerciseId, session.id), T.blockOf(records, slot)).find((p) => (p.session.startedAt ?? p.session.at) < start), was = before?.slot.note?.trim();
  return { ...(slot.note ? { now: slot.note } : {}), ...(was && was !== slot.note ? { last: { text: was, day: W.sessionDay(before!.session, settingsIn(records)?.dayStartHour ?? 0) } } : {}) };
}

// ── the rest and the workout itself ──────────────────────

/** The rest that runs now, longer (+30) or shorter (−15). */
export const adjustRest = (c: LogCtx, id: string, sec: number): Logged =>
  onSession(c, id, 'rest.adjust', () => `Rest ${sec > 0 ? '+' : ''}${sec} s`, (s) => W.adjustRest(s, sec, c.now));
export const skipRest = (c: LogCtx, id: string): Logged => onSession(c, id, 'rest.skip', () => 'Skipped the rest', (s) => [...W.restTaken(c.records, s, c.now, true), ...W.skipRest(s)]);
export const pauseWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.pause', (s) => `Paused ${s.name}`, (s) => { const back = W.cameBack(c.records, s, c.now); return [...back.ops, ...W.pauseSession(back.session, c.now)]; });
export const resumeWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.resume', (s) => `Resumed ${s.name}`, (s) => W.resumeSession(s, c.now));
export const renameWorkout = (c: LogCtx, id: string, name: string): Logged => onSession(c, id, 'session.rename', () => 'Renamed the workout', (s) => T.rename(s, name));
/** Thrown away: only Undo of this brings it back. To finish it: logWorkout.ts `finishWorkout`. */
export const discardWorkout = (c: LogCtx, id: string): Logged => onSession(c, id, 'session.discard', (s) => `Threw away ${s.name}`, (s) => W.discardSession(s, c.now));
