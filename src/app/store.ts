/**
 * Saving the workout (app side of the engine): the screen keeps its own fast state, and this file mirrors it into the
 * engine as real records (session, slots, sets) so a workout survives a closed app, a dead battery or a killed tab.
 *
 * `syncOps` compares a snapshot of the screen with what the engine holds and returns only the difference, so it is safe
 * to call after every change (a set logged, an Undo, a trimmed plan): the same state twice changes nothing.
 * Plain-words rules: docs/engine/DATA-MODEL.md. Engine actions: src/engine/workout.ts.
 */
import { Engine } from '../engine/engine';
import { dailyFoods, mealRef, plannedMealOf, plannedMealId } from '../engine/planned-meals';
import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { Action, LogType, SetPlan } from '../engine/model';
import type { Op } from '../engine/plan';
import { dayKeyAt, deviceTz } from '../engine/time';
import { openDrafts, setsOf, startSession, finishSession, abandonSession } from '../engine/workout';
import { deepEqual } from '../engine/util';
import type { AnyRecord, FoodLog, Rest, Session, SetDone } from '../engine/model';

/** In the Window's two-value editor, reps holds the quantity in the lift's logType (reps, seconds, or metres). */
export interface SnapSet { id?: string; kg: number; reps: number; done: boolean; actual?: SetDone; skipped?: boolean; type?: 'warmup' | 'working'; prescription?: SetPlan }
export interface SnapLift { id?: string; logType?: LogType; note?: string; supersetGroup?: string; exerciseId: string; restSec: number; sets: SnapSet[] }
/** What the screen holds right now. */
export interface Snap { name: string; routineId?: string; lifts: SnapLift[] }

const sid = (id: string, i: number, j?: number) => (j === undefined ? `${id}.x${i}` : `${id}.x${i}.s${j}`);

function measurement(s: SnapSet, mode: LogType = 'weightReps'): SetPlan {
  if (mode === 'duration') return s.reps ? { durationSec: s.reps } : {};
  if (mode === 'distance') return s.reps ? { distanceM: s.reps } : {};
  return { ...(mode === 'bodyweightReps' || (s.kg === 0 && s.prescription && mode !== 'assisted') ? {} : { kg: s.kg }), reps: s.reps };
}
function shownValue(value: SetPlan | undefined, mode: LogType | undefined): number {
  return (mode === 'duration' ? value?.durationSec : mode === 'distance' ? value?.distanceM : value?.reps ?? value?.repMin) ?? 0;
}
/** A workout that has just started: the session, its lifts and every planned set, in one action. */
export function beginOps(snap: Snap, now: number, day: string, id?: string) {
  return startSession({ now, day, name: snap.name, routineId: snap.routineId, id, slots: snap.lifts.map((l) => ({ id: l.id, exerciseId: l.exerciseId, note: l.note, supersetGroup: l.supersetGroup, restSec: l.restSec, sets: l.sets.map((s) => ({ id: s.id, type: s.type, planned: { ...s.prescription, ...measurement(s, l.logType) } })) })) });
}

/** Changes made on this screen since its last snapshot. Other tabs can log independently. */
export function syncOps(records: AnyRecord[], id: string, snap: Snap, now: number, previous?: Snap): Op[] {
  const ops: Op[] = [];
  const byId = new Map(records.map((record) => [record.id, record]));
  const day = byId.get(id)?.day;
  const before = new Map<string, SnapSet>();
  previous?.lifts.forEach((lift, i) => lift.sets.forEach((set, j) => {
    before.set(set.id ?? sid(id, i, j), set);
  }));
  const remaining = previous ? new Set(before.keys()) : new Set(setsOf(records, id).flatMap(({ sets }) => sets.map((set) => set.id)));
  snap.lifts.forEach((lift, i) => {
    const slotId = lift.id ?? sid(id, i);
    if (!byId.has(slotId)) {
      ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day, sessionId: id, exerciseId: lift.exerciseId, order: i, restSec: lift.restSec, ...(lift.note ? { note: lift.note } : {}), ...(lift.supersetGroup ? { supersetGroup: lift.supersetGroup } : {}) } });
    }
    lift.sets.forEach((s, j) => {
      const setId = s.id ?? sid(id, i, j);
      remaining.delete(setId);
      const old = before.get(setId);
      if (old && old.kg === s.kg && old.reps === s.reps && old.done === s.done) return;
      const cur = byId.get(setId);
      if (!cur) {
        ops.push({ op: 'create', record: { id: setId, kind: 'set', day, sessionId: id, slotId, order: j, type: s.type ?? 'working', planned: { ...s.prescription, ...measurement(s, lift.logType) }, ...(s.done ? { done: { ...measurement(s, lift.logType), at: now } } : {}) } });
        return;
      }
      if (cur.kind !== 'set' || cur.deleted) return;
      const set: Record<string, unknown> = {};
      // A stale screen can claim a pending set once. Only the screen that saw the
      // current result may correct or un-tick it. Recheck that result in IndexedDB.
      if (s.skipped || (old?.actual && !deepEqual(old.actual, cur.done)) || (old?.done && ((cur.done?.kg ?? 0) !== old.kg || shownValue(cur.done, lift.logType) !== old.reps))) return;
      if (s.done) {
        if (cur.done && !old?.done) return;
        if (!cur.done || (cur.done.kg ?? 0) !== s.kg || shownValue(cur.done, lift.logType) !== s.reps) set.done = { ...cur.done, ...measurement(s, lift.logType), at: cur.done?.at ?? now };
        if (set.done || cur.skipped) set.skipped = null; // a finish racing this log may have just set it
      } else {
        if (old?.done) set.done = null; // only an explicit un-tick on this screen
        if ((cur.planned?.kg ?? 0) !== s.kg || shownValue(cur.planned, lift.logType) !== s.reps) set.planned = { ...cur.planned, ...measurement(s, lift.logType) };
      }
      if (cur.trimmed && previous && !old) set.trimmed = null; // explicitly restored to this plan
      if (Object.keys(set).length) ops.push({ op: 'update', id: cur.id, set,
        ...('done' in set && old?.done ? { ifMatches: { done: cur.done } } : { ifUnset: 'done' }) });
    });
  });
  // This update only changes the plan field. A completion committed before OR after it remains intact.
  for (const setId of remaining) {
    const cur = byId.get(setId);
    if (cur?.kind === 'set' && !cur.done && !cur.deleted && !cur.trimmed) ops.push({ op: 'update', id: setId, set: { trimmed: true }, ifUnset: 'done' });
  }
  return ops;
}

/** Finished: whatever was not done is marked skipped, and the session ends. */
export function finishOps(records: AnyRecord[], id: string, now: number): Op[] {
  const s = records.find((r) => r.id === id) as Session | undefined;
  if (!s) return [];
  const ops: Op[] = [];
  setsOf(records, id).forEach((h) => h.sets.forEach((x) => { if (!x.done && !x.skipped) ops.push({ op: 'update', id: x.id, set: { skipped: true }, ifUnset: 'done' }); }));
  return [...ops, ...finishSession(s, now)];
}

/** A workout the engine still holds as open (started and never finished), for resuming after the app was closed. */
export function openDraft(records: AnyRecord[]): { session: Session; snap: Snap } | null {
  const s = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  if (!s) return null;
  return { session: s, snap: workoutSnap(records, s) };
}

export function workoutSnap(records: AnyRecord[], s: Session): Snap {
  const lifts = setsOf(records, s.id).map(({ slot, sets }) => {
    const custom = records.find(r => r.id === slot.exerciseId && r.kind === 'exercise');
    const def = custom?.kind === 'exercise' ? custom : CATALOG_BY_ID.get(slot.exerciseId);
    const logType = def?.logType ?? (sets.some(x => x.planned?.durationSec != null || x.done?.durationSec != null) ? 'duration'
      : sets.some(x => x.planned?.distanceM != null || x.done?.distanceM != null) ? 'distance' : 'weightReps');
    return { id: slot.id, exerciseId: slot.exerciseId, restSec: slot.restSec ?? 90, logType, ...(slot.note ? { note: slot.note } : {}), ...(slot.supersetGroup ? { supersetGroup: slot.supersetGroup } : {}),
      sets: sets.map(x => ({ id: x.id, kg: x.done?.kg ?? x.planned?.kg ?? 0, reps: shownValue(x.done ?? x.planned, logType),
        type: x.type, prescription: x.planned, done: !!x.done, ...(x.skipped ? { skipped: true } : {}) })) };
  });
  return { name: s.name, ...(s.routineId ? { routineId: s.routineId } : {}), lifts };
}

/** One tapped food, as a record (the screen knows grams of protein, carbs, fat and kcal; the engine stores them as nutrients). */
export interface FoodTap { id: string; name: string; p: number; k: number; c: number; f: number; planned?: string }
export function foodOps(t: FoodTap, now: number, day: string): Op[] {
  return [{ op: 'create', record: { id: t.id, kind: 'food', day, at: now, name: t.name, meal: 'other', dataSource: 'quick', ...(t.planned ? { foodRef: mealRef(t.planned) } : {}), portion: { amount: 1, unit: 'portion' }, estimated: !!t.planned, nutrients: { protein: t.p, kcal: t.k, carbs: t.c, fat: t.f } } as never }];
}
/** Today's foods (oldest first) as the screen shows them. */
export function foodsOfDay(records: AnyRecord[], day: string): (FoodTap & { at: number })[] {
  const dayStart = records.find((r): r is Extract<AnyRecord, { kind: 'settings' }> => r.kind === 'settings' && !r.deleted)?.dayStartHour ?? 0;
  const dayOf = (food: FoodLog) => food.day ?? dayKeyAt(food.at, food.tz, dayStart);
  return dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food' && dayOf(r) === day), dayOf)
    .map((r) => ({ id: r.id, name: r.name, planned: plannedMealOf(r.foodRef)?.k, p: r.nutrients.protein ?? 0, k: r.nutrients.kcal ?? 0, c: r.nutrients.carbs ?? 0, f: r.nutrients.fat ?? 0, at: r.at }));
}

/** The thin layer the screen calls. Every method returns at once: the screen never waits for the database. */
export class Saver {
  id: string | null = null;
  failed = false;
  private previous?: Snap;
  constructor(readonly engine: Engine, private onFail: () => void = () => {}) {}

  private run(type: string, label: string, ops: Op[], id?: string) {
    if (!ops.length) return;
    const r = this.engine.run({ id, type, label, ops });
    void r.result.then((x) => { if (x.status === 'failed' || x.status === 'conflict') this.fail(); }, () => this.fail());
    return r;
  }
  private fail() { this.failed = true; this.onFail(); }

  /** The oldest-first open workout, or null. Workouts left open for over 12 hours are put away as unfinished, never resumed. */
  draft(now = Date.now()): { session: Session; snap: Snap } | null {
    const all = this.engine.allRecords();
    for (const s of openDrafts(all)) {
      if (now - (s.startedAt ?? now) > 12 * 3600e3) this.run('session.abandon', `Left ${s.name} unfinished`, abandonSession(s, now));
    }
    const d = openDraft(this.engine.allRecords());
    if (d) { this.id = d.session.id; this.adopt(d.snap); }
    return d;
  }
  begin(snap: Snap, now = Date.now(), sessionId?: string) {
    const { id, ops } = beginOps(snap, now, this.day(now), sessionId);
    this.id = id;
    this.previous = undefined; // beginOps creates the plan; the first sync records any sets already performed
    this.run('session.start', `Started ${snap.name}`, ops);
  }
  sync(snap: Snap, label = 'Workout changed', now = Date.now()) {
    if (!this.id) return;
    const write = this.run('session.sync', label, syncOps(this.engine.allRecords(), this.id, snap, now, this.previous));
    const previous = this.previous;
    this.previous = structuredClone(snap);
    const old = new Map(previous?.lifts.flatMap((l, i) => l.sets.map((s, j) => [s.id ?? sid(this.id!, i, j), s] as const)));
    this.previous.lifts.forEach((l, i) => l.sets.forEach((s, j) => {
      if (!s.done) return;
      const id = s.id ?? sid(this.id!, i, j), original = old.get(id);
      // Preserve the actual effort this screen saw, even when saving an unrelated target.
      s.actual = original?.actual && s.kg === original.kg && s.reps === original.reps ? original.actual : this.engine.get<'set'>(id)?.done;
    }));
    return write;
  }
  adopt(snap: Snap) {
    this.previous = structuredClone(snap);
    this.previous.lifts.forEach((l, i) => l.sets.forEach((s, j) => {
      if (s.done) s.actual = this.engine.get<'set'>(s.id ?? sid(this.id!, i, j))?.done;
    }));
  }
  rest(rest: Rest | null) {
    if (this.id) this.run('session.rest', rest ? 'Rest timer updated' : 'Rest ended', [{ op: 'update', id: this.id, set: { rest } }]);
  }
  finish(snap: Snap, now = Date.now()) {
    if (!this.id) return;
    this.sync(snap, 'Sets saved', now);
    this.run('session.finish', `Finished ${snap.name}`, finishOps(this.engine.allRecords(), this.id, now));
    this.id = null;
  }
  /** A fully logged workout whose finish never came: close it in the engine and let go of it. */
  closeDraft(snap: Snap, now = Date.now()) { this.finish(snap, now); this.id = null; }
  day(now = Date.now()) { return dayKeyAt(now, deviceTz(), this.engine.all('settings')[0]?.dayStartHour ?? 0); }

  addFood(t: FoodTap, now = Date.now()) {
    const day = this.day(now);
    if (!t.planned) return this.run('food.add', `Logged ${t.name}`, foodOps(t, now, day));
    // Both tabs use the same action ID for this occurrence, including re-logging after Undo.
    const id = plannedMealId(day, t.planned);
    if (this.foods(now).some(food => food.planned === t.planned)) return;
    const old = this.engine.get<'food'>(id);
    const ops = foodOps({ ...t, id }, now, day);
    if (old?.deleted && ops[0].op === 'create') {
      const { id: _id, kind: _kind, ...fields } = ops[0].record;
      ops[0] = { op: 'update', id, ifRev: old.rev, set: { ...fields, deleted: null } };
    }
    return this.run('food.add', `Logged ${t.name}`, ops, `${id}.tick.${old?.rev ?? 0}`);
  }
  removeFood(id: string) { this.run('food.remove', 'Removed food', [{ op: 'delete', id, ifExists: true }]); }
  foods(now = Date.now()) { return foodsOfDay(this.engine.allRecords(), this.day(now)); }
  /** newest actions of the open workout, for tests and the debug page */
  actions(): Action[] { return this.engine.actions(); }
}
