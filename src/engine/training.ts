/**
 * The live workout's thinking, on top of workout.ts's actions: which exercise is which, what you did last time, what to
 * aim for today (progression, ported from old Aven's lib/workout.ts), a new best the moment a set is ticked, today's
 * routine from the plan, changing the workout (add, swap, remove, move an exercise; delete a set, warm-up or working) and
 * the summary when it's finished. Pure functions over the records; each change returns ops for one engine action, so
 * every step has Undo. Rules in plain words: docs/workout.md.
 */
import { CATALOG_BY_ID } from './data/exercises';
import type { AnyRecord, CustomExercise, Equipment, LogType, Routine, Session, SetDone, SetPlan, Settings, Slot, WorkSet } from './model';
import type { NewRecord, Op } from './plan';
import { byText, nameKey, newId } from './util';
import { baseId, routineFor } from './week';
import { setsOf, startSession, turns } from './workout';

export { routineFor };

// ── exercises ────────────────────────────────────────────

export interface ExerciseInfo { id: string; name: string; nameDa?: string; logType: LogType; equipment: Equipment[]; muscles: string[]; custom: boolean; /** their own weight jump for it, in kg */ stepKg?: number }

/** A catalogue exercise or one of your own; an id nobody knows still gets a readable name (never a crash). */
export function exerciseInfo(id: string, records: AnyRecord[] | Map<string, AnyRecord>): ExerciseInfo {
  const settings = (records instanceof Map ? records.get('settings') : records.find((r) => r.kind === 'settings')) as Settings | undefined;
  const stepKg = settings?.weightSteps?.[id], step = stepKg ? { stepKg } : {};
  const c = CATALOG_BY_ID.get(id);
  if (c) return { id, name: c.name, nameDa: c.nameDa, logType: c.logType, equipment: c.equipment, muscles: c.muscles, custom: false, ...step };
  const own = (records instanceof Map ? records.get(id) : records.find((r) => r.id === id)) as CustomExercise | undefined;
  if (own && own.kind === 'exercise') return { id, name: own.name, nameDa: own.nameDa, logType: own.logType, equipment: own.equipment, muscles: own.muscles, custom: true, ...step };
  const name = id.replace(/^old:exercise:/, '').replace(/[-_]/g, ' ');
  return { id, name: name.charAt(0).toUpperCase() + name.slice(1), logType: 'weightReps', equipment: [], muscles: [], custom: false, ...step };
}
const logTypeOf = (id: string, records: AnyRecord[]): LogType =>
  CATALOG_BY_ID.get(id)?.logType ?? records.find((r): r is CustomExercise => r.id === id && r.kind === 'exercise')?.logType ?? 'weightReps';
export const exerciseName = (x: ExerciseInfo, lang: 'en' | 'da') => (lang === 'da' && x.nameDa ? x.nameDa : x.name);

// ── history ──────────────────────────────────────────────

/** Counts toward history, bests and progression: a ticked working set. */
export const countable = (s: WorkSet) => !!s.done && s.type === 'working' && !s.deleted;
export const epley = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30));

export interface Performance { session: Session; slot: Slot; sets: WorkSet[]; /** the how-many-th time the exercise came in that workout, from 0 */ block: number }

/**
 * Every finished performance of an exercise, newest first (by when the workout ended). Leaves out `skipSessionId` (the
 * workout you're in) and any slot without a ticked working set.
 */
export function performances(records: AnyRecord[], exerciseId: string, skipSessionId?: string): Performance[] {
  return performancesByExercise(records, [exerciseId], skipSessionId).get(exerciseId) ?? [];
}

/** Look up the whole workout's history with one pass each for sessions, slots and sets. */
export function performancesByExercise(records: AnyRecord[], exerciseIds: string[], skipSessionId?: string): Map<string, Performance[]> {
  const out = new Map<string, Performance[]>();
  if (!exerciseIds.length) return out;
  const wanted = new Set(exerciseIds);
  const sessions = new Map<string, Session>();
  for (const r of records) if (r.kind === 'session' && !r.deleted && r.state === 'finished' && r.id !== skipSessionId) sessions.set(r.id, r);
  const slots: Slot[] = [];
  for (const r of records) if (r.kind === 'slot' && !r.deleted && wanted.has(r.exerciseId) && sessions.has(r.sessionId)) slots.push(r);
  const bySlot = new Map<string, WorkSet[]>(slots.map((s) => [s.id, []]));
  for (const r of records) if (r.kind === 'set' && !r.deleted) bySlot.get(r.slotId)?.push(r);
  const times = new Map<string, number>(), at = (s: Slot) => `${s.sessionId} ${s.exerciseId}`;
  for (const slot of slots.sort((a, b) => a.order - b.order)) {
    const block = times.get(at(slot)) ?? 0;
    times.set(at(slot), block + 1);
    const sets = (bySlot.get(slot.id) ?? []).sort((a, b) => a.order - b.order);
    if (!sets.some(countable)) continue;
    const past = out.get(slot.exerciseId) ?? [];
    past.push({ session: sessions.get(slot.sessionId)!, slot, sets, block });
    out.set(slot.exerciseId, past);
  }
  const end = (p: Performance) => p.session.endedAt ?? p.session.startedAt ?? p.session.at;
  for (const past of out.values()) past.sort((a, b) => end(b) - end(a) || b.slot.order - a.slot.order);
  return out;
}

/** The same exercise can come twice in one workout (a top set, later some lighter ones): the how-many-th time this is, from 0. */
export const blockOf = (records: AnyRecord[], slot: Slot) =>
  records.filter((r) => r.kind === 'slot' && !r.deleted && r.sessionId === slot.sessionId && r.exerciseId === slot.exerciseId && r.order < slot.order).length;

/** The history one of them goes by: first by first, second by second. One never done before goes by the first. */
export function pastOf(past: Performance[], block = 0): Performance[] {
  const own = past.filter((p) => p.block === block);
  return own.length ? own : block ? pastOf(past) : past;
}

/** What you did last time, as the ticked working sets in order. */
export function lastTime(records: AnyRecord[], exerciseId: string, skipSessionId?: string, block?: number): SetDone[] {
  return pastOf(performances(records, exerciseId, skipSessionId), block)[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
}

type Known = Pick<SetDone, 'kg' | 'reps' | 'durationSec' | 'distanceM'>;
export interface Bests { kg: number; e1rm: number; reps: number; durationSec: number; distanceM: number }
export function bestsOf(sets: Known[]): Bests {
  const b: Bests = { kg: 0, e1rm: 0, reps: 0, durationSec: 0, distanceM: 0 };
  for (const s of sets) {
    if (s.kg) b.kg = Math.max(b.kg, s.kg);
    if (s.kg && s.reps && s.reps <= 12) b.e1rm = Math.max(b.e1rm, epley(s.kg, s.reps));
    if (s.reps) b.reps = Math.max(b.reps, s.reps);
    if (s.durationSec) b.durationSec = Math.max(b.durationSec, s.durationSec);
    if (s.distanceM) b.distanceM = Math.max(b.distanceM, s.distanceM);
  }
  return b;
}

export type NewBest = { kind: 'kg' | 'reps' | 'duration' | 'distance'; kg?: number; reps?: number; durationSec?: number; distanceM?: number };

/**
 * Is this set a new best, against everything before it (finished workouts and the sets already ticked today)? Heavier
 * than ever; or more reps than ever at this weight or heavier; or longer or further than ever. Assisted: more reps than
 * ever. The first time an exercise is done is a starting point, never a best.
 */
export function newBest(logType: LogType, now: Known, prior: Known[]): NewBest | null {
  if (!prior.length) return null;
  if (logType === 'duration') { const b = Math.max(0, ...prior.map((p) => p.durationSec ?? 0)); return b > 0 && (now.durationSec ?? 0) > b ? { kind: 'duration', durationSec: now.durationSec } : null; }
  if (logType === 'distance') { const b = Math.max(0, ...prior.map((p) => p.distanceM ?? 0)); return b > 0 && (now.distanceM ?? 0) > b ? { kind: 'distance', distanceM: now.distanceM } : null; }
  // a weight that isn't known is neither beaten nor a best
  if (logType === 'weightReps') { if (now.kg === undefined) return null; prior = prior.filter((p) => p.kg !== undefined); }
  const w = now.kg ?? 0, r = now.reps ?? 0;
  if (!r) return null;
  if (logType === 'assisted') { const most = Math.max(0, ...prior.map((p) => p.reps ?? 0)); return most > 0 && r > most ? { kind: 'reps', ...(now.kg !== undefined ? { kg: w } : {}), reps: r } : null; }
  const atLeast = prior.filter((p) => (p.kg ?? 0) >= w - 1e-6 && p.reps);
  if (atLeast.length) return r > Math.max(...atLeast.map((p) => p.reps ?? 0)) ? { kind: 'reps', kg: w, reps: r } : null;
  // heavier was done before, reps not known: not the heaviest ever
  if (prior.some((p) => (p.kg ?? 0) >= w - 1e-6)) return null;
  if (w > 0 && prior.some((p) => p.reps || p.kg)) return { kind: 'kg', kg: w, reps: r };
  return null;
}

/** The sets a tick is compared with: every finished workout of the exercise, plus the other sets ticked today before it; none the first time it is done. */
export function priorFor(records: AnyRecord[], session: Session, slot: Slot, set: WorkSet): Omit<SetDone, 'at'>[] {
  const out: Omit<SetDone, 'at'>[] = [];
  for (const p of performances(records, slot.exerciseId, session.id)) for (const s of p.sets) if (countable(s)) out.push(s.done!);
  // the first workout with an exercise is a starting point as a whole: its second set beats nothing either
  if (!out.length) return out;
  for (const { slot: sl, sets } of setsOf(records, session.id)) {
    if (sl.exerciseId !== slot.exerciseId) continue;
    for (const s of sets) if (s.id !== set.id && countable(s) && (s.done!.at <= (set.done?.at ?? Infinity))) out.push(s.done!);
  }
  return out;
}

/**
 * The bests of one exercise in one workout, for the finish screen, Home and the Coach: only sets the workout itself called
 * "New best" (`newBest`), so none is told in the set and missing at the end, or the other way round. A lift with a weight has
 * one: the heaviest ever, else the strongest by estimate, else the most reps ever with that weight. With your own body it can
 * have two, when they are different sets: the most extra weight ever, and the most reps ever.
 */
export function bestsIn<S extends Known & { id: string }>(logType: LogType, sets: S[], prior: Known[]): Omit<Record_, 'exerciseId'>[] {
  const fell = sets.filter((s) => newBest(logType, s, prior));
  if (!fell.length) return [];
  const before = bestsOf(prior), kgOf = (d: Known) => (d.reps ? d.kg ?? 0 : 0), repsOf = (d: Known) => d.reps ?? 0;
  const top = (of: (d: Known) => number, then: (d: Known) => number = () => 0) => fell.reduce((a, b) => (of(b) - of(a) || then(b) - then(a)) > 0 ? b : a);
  const kg = (key: 'kg' | 'previousKg', v: number | undefined) => (v ? { [key]: v } : {});
  if (logType === 'duration' || logType === 'distance') {
    const key = logType === 'duration' ? 'durationSec' : 'distanceM', s = top((d) => d[key] ?? 0);
    return [{ kind: logType, value: s[key]!, previous: before[key], setId: s.id }];
  }
  const most = top(repsOf, logType === 'bodyweightReps' ? kgOf : undefined);
  if (logType === 'assisted') return [{ kind: 'reps', value: most.reps!, previous: before.reps, setId: most.id }];
  const out: Omit<Record_, 'exerciseId'>[] = [], heavy = top(kgOf, repsOf);
  if (kgOf(heavy) > before.kg + 1e-6) out.push({ kind: 'kg', value: heavy.kg!, previous: before.kg, setId: heavy.id });
  if (logType === 'bodyweightReps') {
    const was = Math.max(0, ...prior.filter((d) => d.reps === before.reps).map((d) => d.kg ?? 0));
    if (most.reps! > before.reps && !(out.length && most.id === heavy.id)) out.push({ kind: 'reps', value: most.reps!, previous: before.reps, setId: most.id, ...kg('kg', most.kg), ...kg('previousKg', was) });
  } else if (!out.length) {
    const est = (d: Known) => bestsOf([d]).e1rm, s = top(est);
    if (est(s) > before.e1rm + 1e-9) out.push({ kind: 'e1rm', value: est(s), previous: before.e1rm, setId: s.id, kg: s.kg, reps: s.reps });
  }
  if (out.length) return out;
  const s = top((d) => epley(d.kg ?? 0, repsOf(d))), was = prior.filter((d) => (d.kg ?? 0) >= s.kg! - 1e-6 && d.reps).reduce((a, b) => ((repsOf(b) - repsOf(a) || (b.kg ?? 0) - (a.kg ?? 0)) > 0 ? b : a));
  return [{ kind: 'reps', value: s.reps!, previous: was.reps!, setId: s.id, ...kg('kg', s.kg), ...kg('previousKg', was.kg), atWeight: true }];
}

/** Did this set beat the same set last time? What was gained, or null. Kg in kg; the screen formats it. */
export function gainOnLast(logType: LogType, now: Omit<SetDone, 'at'>, prev: Omit<SetDone, 'at'> | undefined): { kg?: number; reps?: number; durationSec?: number; distanceM?: number } | null {
  if (!prev) return null;
  if (logType === 'duration') return (now.durationSec ?? 0) > (prev.durationSec ?? Infinity) ? { durationSec: (now.durationSec ?? 0) - (prev.durationSec ?? 0) } : null;
  if (logType === 'distance') return (now.distanceM ?? 0) > (prev.distanceM ?? Infinity) ? { distanceM: (now.distanceM ?? 0) - (prev.distanceM ?? 0) } : null;
  if ((logType === 'weightReps' || logType === 'assisted') && (now.kg === undefined || prev.kg === undefined)) return null;
  const w = now.kg ?? 0, r = now.reps ?? 0, pw = prev.kg ?? 0, pr = prev.reps ?? 0;
  if (!r || !pr) return null;
  if (logType === 'assisted') return w < pw - 1e-6 && r >= pr ? { kg: w - pw } : Math.abs(w - pw) < 1e-6 && r > pr ? { reps: r - pr } : null;
  if (w > pw + 1e-6 && r >= pr) return { kg: w - pw };
  if (Math.abs(w - pw) < 1e-6 && r > pr) return { reps: r - pr };
  return null;
}

// ── progression ──────────────────────────────────────────

const LOWER_BODY = /squat|deadlift|leg press|hip thrust|lunge/i;
/** One step of weight from `kg`: their own for this exercise, else the jump between dumbbell pairs (1 kg under 10 kg, 2 kg
 *  from there), 5 kg on a heavy squat or deadlift, 2.5 kg for the rest. */
export const incrementFor = (x: Pick<ExerciseInfo, 'name' | 'equipment' | 'stepKg'>, kg: number) =>
  x.stepKg ?? (x.equipment.includes('dumbbell') ? (kg < 10 ? 1 : 2) : LOWER_BODY.test(x.name) && kg >= 100 ? 5 : 2.5);

/** The step this lift really goes up by: when the last two rises to a new heaviest weight were both another jump than the
 *  standard one, the smaller of them (small plates, a machine's pins). Early leaps to find the right weight don't count. On
 *  an assisted lift the rises are to a new least help, and up to 5 kg is a machine's own jump. */
export function stepFor(x: ExerciseInfo, past: Performance[], kg: number): number {
  const usual = incrementFor(x, kg), assisted = x.logType === 'assisted';
  if (x.stepKg) return usual;
  const rises: { by: number; own: boolean }[] = [];
  let best = 0;
  for (const p of [...past].reverse()) {
    const w = p.sets.find(countable)?.done?.kg ?? 0, by = Math.abs(w - best);
    if (!w || (best > 0 && (assisted ? w > best - 1e-6 : w < best + 1e-6))) continue;
    if (best > 0) rises.push({ by: round(by), own: !same(by, incrementFor(x, best)) });
    best = w;
  }
  const two = rises.slice(-2), by = Math.min(...two.map((r) => r.by));
  return two.length === 2 && two.every((r) => r.own) && by >= 0.5 && by <= Math.max(assisted ? 5 : usual, kg * 0.1) ? by : usual;
}

/** Reps to aim for after a jump in weight: as hard as before by the one-rep-max formula, never above the old reps. */
export const nextReps = (kg: number, reps: number, step: number) => Math.max(1, Math.min(reps, Math.floor((epley(kg, reps) / (kg + step) - 1) * 30 + 1e-9)));

export interface Suggestion {
  /** usual: one more rep than the workout before last, because the last one was a little below it. push: stuck, so a bit more
   *  weight for fewer reps. back: stuck under the rep range, so a step lighter for more reps. less-help: an assisted lift
   *  at the top of the range, so a step less help. again: back to the weights from before a light week or one bad day. ease: lighter, after three weeks or more away. */
  kind: 'first' | 'add-weight' | 'less-help' | 'add-reps' | 'usual' | 'hold' | 'stalled' | 'push' | 'back' | 'again' | 'ease';
  /** one target per working set; a set past the list uses the last one */
  sets: SetPlan[];
  /** the last workout was cut short and says nothing, so this goes by the one before it */
  cutShort?: true;
  /** add-weight and less-help: the set 1 that earned it, as the reason says it. Not always last time's: heavy and light days go each by their own */
  from?: { kg?: number; reps: number };
}
const fullEnough = (p: Performance) => { const done = p.sets.filter(countable).length; return done * 2 >= p.sets.filter((s) => s.type === 'working').length; };
/** Does it say what was lifted, held or covered in the first working set? */
const tells = (t: LogType, p: Performance) => {
  const d = p.sets.find(countable)!.done!;
  return t === 'duration' ? d.durationSec !== undefined : t === 'distance' ? d.distanceM !== undefined : d.reps !== undefined && ((t !== 'weightReps' && t !== 'assisted') || d.kg !== undefined);
};
const same = (a?: number, b?: number) => Math.abs((a ?? 0) - (b ?? 0)) < 1e-6;
const round = (kg: number) => Math.round(kg * 1000) / 1000;

const endOf = (p: Performance) => p.session.endedAt ?? p.session.startedAt ?? p.session.at;
const DAY_MS = 86_400_000;
/** Away from a lift this long: start 10 % lighter, 20 % after eight weeks. */
export const AWAY_DAYS = 21;
const LONG_AWAY_DAYS = 56;

/**
 * How many of the newest workouts of a weighted lift were a dip to look past: a light week or a bad day. Set 1 at 90 % or
 * less of what it was in the (up to three) workouts before, inside eight days, with at least two workouts before it. A
 * lower weight kept up longer than that is the weight now, and so is the first one after weeks away. Fewer reps at a new,
 * heavier weight are no dip, unless it was far too heavy (under half the bottom of the range).
 */
function dip(ok: Performance[], repMin: number): number {
  const first = (p: Performance) => p.sets.find(countable)?.done;
  const power = ok.slice(0, 8).map((p) => { const d = first(p); return d?.kg && d.reps ? epley(d.kg, d.reps) : 0; });
  for (let k = 1; k <= 5 && k + 2 <= power.length; k++) {
    if (endOf(ok[0]) - endOf(ok[k - 1]) > 8 * DAY_MS || endOf(ok[k - 1]) - endOf(ok[k]) >= AWAY_DAYS * DAY_MS) return 0;
    if (ok.slice(0, k).some((p) => (first(p)?.kg ?? 0) > (first(ok[k])?.kg ?? 0) + 1e-6 && (first(p)?.reps ?? 0) * 2 >= repMin)) return 0;
    const before = power.slice(k, k + 3).sort((x, y) => x - y), usual = before[before.length >> 1];
    if (power.slice(0, k).every((v) => v > 0 && v <= usual * 0.9) && power[k] > usual * 0.9) return k;
  }
  return 0;
}

/**
 * Was the last workout a little below the one before it? Then the one before is still their level: one bad night never
 * lowers the target, two in a row do. Fewer reps at the same weight, or less weight without the reps to make up for it. A
 * weight that comes back every other time is a plan (heavy and light days), not a bad day, and so is less weight after one
 * that was too heavy for the rep range.
 */
function offDay([a, b, c]: Performance[], repMin: number): boolean {
  if (!a || !b || endOf(a) - endOf(b) >= AWAY_DAYS * DAY_MS) return false;
  const [x, y] = [a, b].map((p) => p.sets.filter(countable).map((s) => s.done!));
  const kx = x[0].kg ?? 0, ky = y[0].kg ?? 0, rx = x[0].reps, ry = y[0].reps;
  if (rx === undefined || ry === undefined) return false;
  if (same(kx, ky)) {
    const n = Math.min(x.length, y.length), sum = (d: SetDone[]) => d.slice(0, n).reduce((t, s) => t + (same(s.kg, kx) ? s.reps ?? 0 : 0), 0);
    return rx <= ry && sum(x) < sum(y);
  }
  return kx > 0 && kx < ky && ry >= repMin && epley(kx, rx) < epley(ky, ry) && !same(c?.sets.find(countable)?.done?.kg, kx);
}

/**
 * Heavy days and light days in turn are two plans, and today goes by its own: a weight that comes back after another one, at
 * least 10 % apart. The one whose reps are in today's range is today's kind. When that says nothing (both are, or neither
 * is) it is the one whose turn it is, once the fourth workout back shows that the other weight comes back as well: else
 * one bad day would look like a plan.
 */
function ownKind(all: Performance[], range: { min: number; max: number }): Performance[] {
  const first = (p: Performance) => p.sets.find(countable)?.done;
  const [a, b, c, d] = all.slice(0, 4).map(first);
  if (!a?.kg || !b?.kg || !c?.kg || endOf(all[0]) - endOf(all[2]) >= AWAY_DAYS * DAY_MS) return all;
  const apart = Math.abs(a.kg - b.kg), near = (x: SetDone | undefined, y: SetDone) => !!x?.kg && Math.abs(x.kg - y.kg!) * 2 < apart;
  if (apart < Math.max(a.kg, b.kg) * 0.1 || !near(c, a)) return all;
  const fits = (x: SetDone) => (x.reps ?? 0) >= range.min && (x.reps ?? 0) <= range.max;
  if (fits(a) === fits(b) && !near(d, b)) return all;
  const [mine, other] = fits(a) && !fits(b) ? [a, b] : [b, a];
  return all.filter((p) => { const kg = first(p)?.kg; return !!kg && Math.abs(kg - mine.kg!) < Math.abs(kg - other.kg!); });
}

/**
 * What to aim for today, from the last workout where at least half the planned working sets were done. A cut-short day says
 * little (`cutShort`), unless its first set was already heavier and stronger than what that day asked for: never a step back
 * right after a best. Set 1 reached the top of the rep range last time and no set fell below it: every set gets one weight step,
 * reps back to the bottom. Otherwise the same weight per set and one more rep than last time (never above the top). Set 1 below the bottom
 * of the range: hold the weight. Not better in three workouts at one weight, in set 1 or in the sets together: a step more
 * weight for fewer reps (push), at most two under the range, or the lift would creep up to singles. Stuck under the range: a
 * step back for more reps (back). Falling, or a step too big for that: one more rep still (stalled). A last workout a little below the one before it doesn't count (`offDay`).
 * Bodyweight with weight hung on, and an assisted lift: the same step at the top of the range (more weight, less help), else
 * one more rep. Bodyweight alone: always one more rep. Timed and distance: the same again.
 * Heavy and light days in turn each go by their own (`ownKind`).
 * A light week or one bad day is looked past: the same sets as before it. After three weeks or more away (`now` = when this
 * workout starts) it is the last weight less 10 or 20 %, for no more reps than last time.
 */
export function suggest(x: ExerciseInfo, past: Performance[], range: { min: number; max: number }, now?: number): Suggestion {
  const away = (from: number | undefined, i: number) => (from !== undefined && past[i] ? (from - endOf(past[i])) / DAY_MS : 0);
  const newest = past.findIndex(fullEnough);
  let counts = past.filter(fullEnough);
  for (let i = newest - 1; i >= 0; i--) if (outdid(x.logType, past[i], aimFrom(x, counts, range, away(endOf(past[i]), i + 1)).sets[0], range.min)) counts = [past[i], ...counts];
  const aim = aimFrom(x, counts, range, away(now, 0));
  return counts.length && counts[0] !== past[0] && aim.kind !== 'ease' ? { ...aim, cutShort: true } : aim;
}
/** Was the first set heavier (or helped less) than it was asked to be, and stronger? One try at a max (under half the reps) says nothing about sets. */
function outdid(t: LogType, p: Performance, asked: SetPlan, repMin: number): boolean {
  const d = p.sets.find(countable)?.done;
  if (!d?.reps || d.kg === undefined || asked.kg === undefined || d.reps * 2 < repMin) return false;
  if (t === 'assisted') return d.kg < asked.kg - 1e-6;
  return (t === 'weightReps' || t === 'bodyweightReps') && d.kg > asked.kg + 1e-6 && epley(d.kg, d.reps) > epley(asked.kg, asked.reps ?? repMin);
}
/** `suggest`, from the workouts that count; `away`: the days since he last did the lift. */
function aimFrom(x: ExerciseInfo, enough: Performance[], range: { min: number; max: number }, away: number): Suggestion {
  // one logged from memory without its numbers says nothing about today: the last one with numbers does
  const told = enough.filter((p) => tells(x.logType, p));
  const any = told.length ? told : enough, all = x.logType === 'weightReps' ? ownKind(any, range) : any;
  const dipped = x.logType === 'weightReps' ? dip(all, range.min) : 0, ok = all.slice(dipped);
  const off = !dipped && (x.logType === 'weightReps' || x.logType === 'bodyweightReps') && offDay(ok, range.min);
  const work = ok[off ? 1 : 0]?.sets.filter(countable).map((s) => s.done!) ?? [];
  if (!work.length || (!told.length && (x.logType === 'duration' || x.logType === 'distance'))) return { kind: 'first', sets: [{ repMin: range.min, repMax: range.max }] };
  if (x.logType === 'duration') return { kind: 'hold', sets: work.map((d) => (d.durationSec === undefined ? {} : { durationSec: d.durationSec })) };
  if (x.logType === 'distance') return { kind: 'hold', sets: work.map((d) => (d.distanceM === undefined ? {} : { distanceM: d.distanceM })) };
  const asBefore = () => work.map((d) => ({ reps: Math.max(1, d.reps ?? range.min), ...(d.kg !== undefined ? { kg: d.kg } : {}) }));
  if (away >= AWAY_DAYS) {
    const less = x.logType === 'weightReps' ? (away >= LONG_AWAY_DAYS ? 0.8 : 0.9) : 1, step = incrementFor(x, work[0].kg ?? 0);
    return { kind: 'ease', sets: asBefore().map((p) => (p.kg && less < 1 ? { reps: Math.min(range.max, p.reps), kg: Math.max(Math.min(p.kg, step), round(Math.floor((p.kg * less) / step + 1e-6) * step)) } : p)) };
  }
  if (dipped) return { kind: 'again', sets: asBefore() };
  const r1 = work[0].reps ?? 0, step = stepFor(x, all, work[0].kg ?? 0), atTop = r1 >= range.max && work.every((d) => d.reps === undefined || d.reps >= range.min);
  if (x.logType !== 'weightReps') {
    // a weight hung on, or the machine's help, moves like any other weight; with neither there is only one more rep, past the top too
    const loaded = !!work[0].kg, moves = loaded && atTop, by = x.logType === 'assisted' ? -step : step;
    const sets = work.map((d) => (moves && d.kg ? { reps: range.min, kg: Math.max(0, round(d.kg + by)) }
      : { reps: Math.min(loaded ? range.max : Infinity, Math.max(1, (d.reps ?? 0) + 1)), ...(d.kg !== undefined ? { kg: d.kg } : {}) }));
    return { kind: moves ? (by < 0 ? 'less-help' : 'add-weight') : off ? 'usual' : 'add-reps', sets, ...(moves ? { from: { kg: work[0].kg, reps: r1 } } : {}) };
  }
  if (atTop) return { kind: 'add-weight', from: { ...(work[0].kg !== undefined ? { kg: work[0].kg } : {}), reps: r1 }, sets: work.map((d) => ({ reps: range.min, ...(d.kg !== undefined ? { kg: round(d.kg + step) } : {}) })) };
  const sets = work.map((d) => ({ reps: Math.min(range.max, Math.max(1, (d.reps ?? range.min - 1) + 1)), ...(d.kg !== undefined ? { kg: d.kg } : {}) }));
  const run: SetDone[][] = [];
  for (const p of ok) {
    const done = p.sets.filter(countable).map((s) => s.done!);
    if (!same(done[0].kg, work[0].kg)) break;
    run.push(done);
  }
  const four = run.slice(0, 4), fewest = Math.min(...four.map((d) => d.length));
  // more reps in the later sets is progress too; one more set than before isn't, so the same number of sets is compared
  const noBetter = (sets: number) => { const [a, b, c, before] = four.map((d) => d.slice(0, sets).reduce((s, x) => s + (same(x.kg, work[0].kg) ? x.reps ?? 0 : 0), 0)); return Math.max(a, b, c) <= before; };
  if (work[0].kg !== undefined && four.length === 4 && noBetter(1) && noBetter(fewest)) {
    const kg = work[0].kg, less = nextReps(kg, r1, step);
    if (kg > step && four.every((d) => (d[0].reps ?? 0) < range.min)) return { kind: 'back', sets: work.map((d) => (d.kg === undefined ? { reps: range.min } : { reps: Math.min(range.max, Math.max(range.min, Math.floor((epley(d.kg, d.reps ?? r1) / (d.kg - step) - 1) * 30) + 1)), kg: round(Math.max(step, d.kg - step)) })) };
    if (kg <= 0 || r1 < range.min || r1 < (four[3][0].reps ?? 0) - 1 || less < range.min - 2 || less * 2 < r1) return { kind: 'stalled', sets };
    return { kind: 'push', sets: work.map((d) => (d.kg === undefined ? { reps: d.reps ?? less } : { reps: nextReps(d.kg, d.reps ?? r1, step), kg: round(d.kg + step) })) };
  }
  if (off) return { kind: 'usual', sets };
  if (r1 < range.min) return { kind: 'hold', sets };
  return { kind: 'add-reps', sets };
}

/** What the next workout asks for on a lift, in the rep range of the routine it was last done in (else any routine with it). */
export function nextTarget(o: { records: AnyRecord[]; x: ExerciseInfo; past: Performance[]; lastRoutineId?: string; now?: number }): Suggestion {
  const routines = o.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && r.items.some((i) => i.exerciseId === o.x.id));
  const item = (routines.find((r) => r.id === o.lastRoutineId) ?? routines[0])?.items.find((i) => i.exerciseId === o.x.id);
  const min = item ? item.repMin ?? item.repMax ?? 8 : 8;
  return suggest(o.x, o.past, { min, max: Math.max(min, item?.repMax ?? 12) }, o.now);
}

// ── today's routine ──────────────────────────────────────

/** Routines to start from, most recently done first, then the rest by name. One-offs the Coach made are left out. */
export function routineList(records: AnyRecord[]): Routine[] {
  const last = new Map<string, number>();
  for (const r of records) if (r.kind === 'session' && !r.deleted && r.routineId && r.state === 'finished') last.set(r.routineId, Math.max(last.get(r.routineId) ?? 0, r.endedAt ?? r.at));
  return records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && !r.oneOff)
    .sort((a, b) => (last.get(b.id) ?? 0) - (last.get(a.id) ?? 0) || byText(nameKey(a.name), nameKey(b.name)));
}

/** The routine's last finished workout, if any: the one that started last (its day is workout.ts `sessionDay`). A one-day
 *  copy answers for its routine. */
export function lastDone(records: AnyRecord[], id: string): Session | undefined {
  const routineId = records.find((r): r is Routine => r.kind === 'routine' && r.id === id)?.basedOn ?? id;
  let last: Session | undefined;
  const t = (s: Session) => s.startedAt ?? s.endedAt ?? s.at;
  for (const r of records) if (r.kind === 'session' && !r.deleted && r.state === 'finished' && r.routineId === routineId && (!last || t(r) > t(last))) last = r;
  return last;
}

// ── starting ─────────────────────────────────────────────

/** A warm-up climbing to the working weight: the first at half of it for 10, each next one heavier and shorter (the
 *  last of three at 80 % for 4), in 2.5 kg steps. Nothing planned when there is no working weight to climb to. */
export function warmupPlan(workKg: number | undefined, i: number, n: number): SetPlan | undefined {
  if (!workKg || workKg <= 0) return undefined;
  const f = n <= 1 ? 0.5 : 0.5 + (0.3 * i) / (n - 1);
  const kg = Math.round((workKg * f) / 2.5) * 2.5;
  return { kg, reps: Math.max(4, Math.round(10 - (6 * i) / Math.max(1, n - 1))) };
}

/** Sets for one exercise: warm-ups, then working sets aimed at today's suggestion. */
function plannedSets(x: ExerciseInfo, past: Performance[], warmups: number, working: number, range: { min: number; max: number }, now: number) {
  const sug = suggest(x, past, range, now);
  const sets: { type: 'warmup' | 'working'; planned?: SetPlan }[] = [];
  // only a load climbs (a lift, or added weight on a bodyweight move): an assisted exercise's kilos help, so less of them
  // would be harder, not lighter
  const climbs = x.logType === 'weightReps' || x.logType === 'bodyweightReps';
  for (let i = 0; i < warmups; i++) sets.push({ type: 'warmup', planned: climbs ? warmupPlan(sug.sets[0]?.kg, i, warmups) : undefined });
  for (let i = 0; i < working; i++) {
    const p = sug.sets[Math.min(i, sug.sets.length - 1)];
    sets.push({ type: 'working', planned: { repMin: range.min, repMax: range.max, ...p } });
  }
  return sets;
}

/** What an older routine without a number of sets gets. */
export const SETS = 3;

/** A workout from a routine, every set aimed at today's suggestion. From a one-day copy it counts as the routine's own; exercises with only a name over them (the Coach's "something for today") are nobody's. */
export function startRoutine(o: { routine: Routine | Pick<Routine, 'name' | 'items'>; records: AnyRecord[]; now: number; day: string; restDefaultSec?: number }): { id: string; ops: Op[] } {
  const history = performancesByExercise(o.records, o.routine.items.map((it) => it.exerciseId));
  const slots = o.routine.items.map((it, i) => {
    const past = pastOf(history.get(it.exerciseId) ?? [], o.routine.items.slice(0, i).filter((y) => y.exerciseId === it.exerciseId).length);
    const x = exerciseInfo(it.exerciseId, o.records);
    // an older routine may lack a number
    const min = it.repMin ?? it.repMax ?? 8, range = { min, max: Math.max(min, it.repMax ?? 12) };
    const sets = plannedSets(x, past, it.warmupSets ?? 0, Math.max(1, it.workingSets ?? SETS), range, o.now);
    if (it.targetDurationSec) for (const s of sets) if (s.type === 'working') s.planned = { ...s.planned, durationSec: s.planned?.durationSec ?? it.targetDurationSec };
    if (it.targetDistanceM) for (const s of sets) if (s.type === 'working') s.planned = { ...s.planned, distanceM: s.planned?.distanceM ?? it.targetDistanceM };
    return { exerciseId: it.exerciseId, note: it.note, supersetGroup: it.supersetGroup, sets, restSec: it.restSec ?? o.restDefaultSec };
  });
  return startSession({ now: o.now, day: o.day, name: o.routine.name, ...('id' in o.routine ? { routineId: baseId(o.routine) } : {}), slots });
}

/** An empty workout. */
export const startEmpty = (o: { now: number; day: string; name: string }) => startSession({ now: o.now, day: o.day, name: o.name });

// ── changing the workout ─────────────────────────────────

/** Add an exercise at the end: as many working sets as last time (3 the first time), aimed at today's suggestion. */
export function addExercise(o: { session: Session; records: AnyRecord[]; exerciseId: string; restSec?: number; id?: string }): Op[] {
  const groups = setsOf(o.records, o.session.id);
  const order = Math.max(-1, ...groups.map((g) => g.slot.order)) + 1;
  const slotId = o.id ?? newId('x');
  const x = exerciseInfo(o.exerciseId, o.records);
  const past = pastOf(performances(o.records, o.exerciseId, o.session.id), groups.filter((g) => g.slot.exerciseId === o.exerciseId).length);
  const working = Math.min(8, Math.max(1, past[0]?.sets.filter((s) => s.type === 'working').length ?? 3));
  const sets = plannedSets(x, past, 0, working, { min: 8, max: 12 }, o.session.startedAt ?? o.session.at);
  const day = o.session.day!;
  const ops: Op[] = [{ op: 'create', record: { id: slotId, kind: 'slot', day, sessionId: o.session.id, exerciseId: o.exerciseId, order, ...(o.restSec !== undefined ? { restSec: o.restSec } : {}) } as NewRecord }];
  sets.forEach((s, j) => ops.push({ op: 'create', record: { id: `${slotId}.s${j}`, kind: 'set', day, sessionId: o.session.id, slotId, order: j, type: s.type, ...(s.planned ? { planned: s.planned } : {}) } as NewRecord }));
  return ops;
}

/**
 * Swap an exercise for another. Sets already ticked stay with the exercise they were done on (they are its history): if
 * there are any, the sets still to do move to a new slot for the new exercise right after it. Targets are worked out
 * again for the new exercise; the old weights would mean nothing on it.
 */
export function swapExercise(o: { session: Session; records: AnyRecord[]; slot: Slot; exerciseId: string; id?: string }): Op[] {
  if (o.exerciseId === o.slot.exerciseId) return [];
  const groups = setsOf(o.records, o.session.id);
  const sets = groups.find((g) => g.slot.id === o.slot.id)?.sets ?? [];
  const todo = sets.filter((s) => !s.done && !s.skipped);
  const x = exerciseInfo(o.exerciseId, o.records);
  const working = todo.filter((s) => s.type === 'working');
  // the reps asked for go along, unless one of the two isn't done in reps: a plank carries a hidden 1
  const inReps = (t: LogType) => t !== 'duration' && t !== 'distance';
  const asked = inReps(x.logType) && inReps(logTypeOf(o.slot.exerciseId, o.records)) ? working[0]?.planned : undefined;
  const range = { min: asked?.repMin ?? 8, max: asked?.repMax ?? 12 };
  const past = pastOf(performances(o.records, o.exerciseId, o.session.id), groups.filter((g) => g.slot.exerciseId === o.exerciseId && g.slot.order < o.slot.order).length);
  const sug = suggest(x, past, range, o.session.startedAt ?? o.session.at);
  const aim = (i: number): SetPlan => ({ repMin: range.min, repMax: range.max, ...sug.sets[Math.min(i, sug.sets.length - 1)] });
  const ops: Op[] = [];
  const doneAny = sets.some((s) => s.done);
  if (!doneAny) {
    // a note is about the exercise it was written on
    ops.push({ op: 'update', id: o.slot.id, set: { exerciseId: o.exerciseId, note: null } });
    let i = 0;
    for (const s of sets) {
      if (s.type === 'working') ops.push({ op: 'update', id: s.id, set: { planned: aim(i++), skipped: null } });
      else ops.push({ op: 'update', id: s.id, set: { planned: null, skipped: null } });
    }
    return ops;
  }
  // the new slot goes right after this one; later slots move down one
  for (const g of groups) if (g.slot.order > o.slot.order) ops.push({ op: 'update', id: g.slot.id, set: { order: g.slot.order + 1 } });
  const slotId = o.id ?? newId('x');
  const day = o.session.day!;
  ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day, sessionId: o.session.id, exerciseId: o.exerciseId, order: o.slot.order + 1, ...(o.slot.restSec !== undefined ? { restSec: o.slot.restSec } : {}),
    ...(o.slot.supersetGroup ? { supersetGroup: o.slot.supersetGroup, insteadOf: o.slot.insteadOf ?? o.slot.id } : {}) } as NewRecord });
  const keep = todo.length ? todo : [{ type: 'working' as const }];
  let i = 0;
  keep.forEach((s, j) => ops.push({ op: 'create', record: { id: `${slotId}.s${j}`, kind: 'set', day, sessionId: o.session.id, slotId, order: j, type: s.type, ...(s.type === 'working' ? { planned: aim(i++) } : {}) } as NewRecord }));
  for (const s of todo) ops.push({ op: 'delete', id: s.id });
  return ops;
}

/** Take an exercise out with its sets (soft delete: Undo brings it back as it was). A rest it started stops. */
export function removeExercise(o: { session: Session; records: AnyRecord[]; slot: Slot }): Op[] {
  const sets = setsOf(o.records, o.session.id).find((g) => g.slot.id === o.slot.id)?.sets ?? [];
  const ops: Op[] = [{ op: 'delete', id: o.slot.id }, ...sets.map((s): Op => ({ op: 'delete', id: s.id }))];
  if (o.session.rest?.afterSetId && sets.some((s) => s.id === o.session.rest!.afterSetId)) ops.push({ op: 'update', id: o.session.id, set: { rest: null } });
  return ops;
}

/** Move an exercise one place up or down. */
export function moveExercise(o: { session: Session; records: AnyRecord[]; slot: Slot; by: -1 | 1 }): Op[] {
  const slots = setsOf(o.records, o.session.id).map((g) => g.slot);
  const i = slots.findIndex((s) => s.id === o.slot.id);
  const j = i + o.by;
  if (i < 0 || j < 0 || j >= slots.length) return [];
  const order = slots.map((s) => s.id);
  [order[i], order[j]] = [order[j], order[i]];
  return order.flatMap((id, k): Op[] => (slots.find((s) => s.id === id)!.order === k ? [] : [{ op: 'update', id, set: { order: k } }]));
}

/** Delete one set. A rest it started stops. */
export function deleteSet(session: Session, set: WorkSet): Op[] {
  const ops: Op[] = [{ op: 'delete', id: set.id }];
  if (session.rest?.afterSetId === set.id) ops.push({ op: 'update', id: session.id, set: { rest: null } });
  return ops;
}

export function setType(set: WorkSet, type: 'warmup' | 'working'): Op[] { return set.type === type ? [] : [{ op: 'update', id: set.id, set: { type } }]; }

/** Rest time for one exercise from now on (the next tick uses it). */
export function setRest(slot: Slot, sec: number): Op[] { return [{ op: 'update', id: slot.id, set: { restSec: Math.max(0, Math.round(sec)) } }]; }

/** Rename the workout. */
export function rename(session: Session, name: string): Op[] {
  const n = name.trim();
  return n && n !== session.name ? [{ op: 'update', id: session.id, set: { name: n } }] : [];
}

// ── during and after ─────────────────────────────────────

/** The set to do next, in the order it is done (`turns`: a superset goes back and forth): the first open one after the set
 *  ticked last (a warm-up left behind is passed over), else the first open one anywhere. Open = not done and not skipped.
 *  "Last" is by time, so going back to tick an earlier set carries on from there. */
export function nextSet(records: AnyRecord[], sessionId: string): { slot: Slot; set: WorkSet; index: number } | null {
  const all = turns(setsOf(records, sessionId));
  const open = (x: (typeof all)[number]) => !x.set.done && !x.set.skipped;
  let last = -1;
  all.forEach((x, i) => { if (x.set.done && (last < 0 || x.set.done.at >= all[last].set.done!.at)) last = i; });
  return all.find((x, i) => i > last && open(x)) ?? all.find(open) ?? null;
}

/** The rest to count down now: none when nothing is left to rest for, as on the lock screen. It is only hidden, so a set added brings it back. */
export const restNow = (records: AnyRecord[], session: Session): Session['rest'] => (session.rest && nextSet(records, session.id) ? session.rest : undefined);

/** What a tick with nothing typed logs: what you typed, else the plan, else the same set last time. */
export function valuesFor(set: WorkSet, last: Omit<SetDone, 'at'> | undefined, typed: Partial<Omit<SetDone, 'at'>> = {}): Omit<SetDone, 'at'> {
  const p = set.planned ?? {};
  const out: Omit<SetDone, 'at'> = {};
  const kg = typed.kg ?? p.kg ?? last?.kg;
  const reps = typed.reps ?? p.reps ?? (p.repMin !== undefined ? undefined : last?.reps) ?? p.repMin;
  const durationSec = typed.durationSec ?? p.durationSec ?? last?.durationSec;
  const distanceM = typed.distanceM ?? p.distanceM ?? last?.distanceM;
  if (kg !== undefined) out.kg = kg;
  if (reps !== undefined) out.reps = reps;
  if (durationSec) out.durationSec = durationSec; // 0: he cleared it, so last time's doesn't come back in its place
  if (distanceM !== undefined) out.distanceM = distanceM;
  if (typed.rpe !== undefined) out.rpe = typed.rpe;
  return out;
}

/** Whether these numbers are enough to log a set of this kind (else a tick opens the pad to ask for them). No reps, no time and no distance is no set. */
export function canLog(lt: LogType, v: Omit<SetDone, 'at'>): boolean {
  return lt === 'weightReps' || lt === 'assisted' ? v.kg !== undefined && !!v.reps
    : lt === 'bodyweightReps' ? !!v.reps : lt === 'duration' ? !!v.durationSec : !!v.distanceM;
}

const MEASURES = ['kg', 'reps', 'durationSec', 'distanceM'];
/** Only the numbers this kind of exercise logs (a plank's planned reps never reach its saved set), blanks left out, so a
 *  cleared number is gone from what is saved (never a key holding undefined, which some stores keep). */
export function onlyFor<T extends object>(lt: LogType, v: T): T {
  const keep = lt === 'duration' ? ['durationSec'] : lt === 'distance' ? ['distanceM', 'durationSec'] : ['kg', 'reps'];
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== undefined && (!MEASURES.includes(k) || keep.includes(k)))) as T;
}

/**
 * One exercise's sets as the workout shows them, in order: each one's number (null for a warm-up), what the same set did
 * last time, and its numbers: what was done, else its plan, else last time, else the set just done here.
 */
export function shownSets(sets: WorkSet[], past: SetDone[]): { set: WorkSet; number: number | null; prev?: SetDone; values: Omit<SetDone, 'at'> }[] {
  let n = 0;
  let here: SetDone | undefined; // the last working set done in this exercise today
  return sets.map((set) => {
    const warm = set.type === 'warmup';
    const prev = warm ? undefined : past[Math.min(n, past.length - 1)];
    const values = set.done ?? valuesFor(set, warm ? undefined : prev ?? here);
    if (set.done && !warm) here = set.done;
    return { set, number: warm ? null : ++n, prev, values };
  });
}

/** The kilos one set moved: weight × reps. A machine's help is not lifted. */
const moved = (lt: LogType, d: SetDone) => (lt === 'assisted' ? 0 : (d.kg ?? 0) * (d.reps ?? 0));

/** Sets ticked, kilos moved (working and warm-up) and the total of planned sets. */
export function tally(records: AnyRecord[], sessionId: string): { done: number; total: number; volumeKg: number } {
  let done = 0, total = 0, volumeKg = 0;
  for (const g of setsOf(records, sessionId)) {
    const lt = logTypeOf(g.slot.exerciseId, records);
    for (const s of g.sets) {
      if (s.skipped) continue;
      total++;
      if (s.done) { done++; volumeKg += moved(lt, s.done); }
    }
  }
  return { done, total, volumeKg };
}

export interface Record_ { exerciseId: string; kind: 'kg' | 'e1rm' | 'reps' | 'duration' | 'distance'; value: number; previous: number; setId: string;
  /** most reps: the weight on that set (extra weight, with your own body), and on the one it beat; an estimate: the set it is from */
  kg?: number; previousKg?: number; reps?: number;
  /** not the most reps ever, but the most with this weight or a heavier one */
  atWeight?: true }
export interface Summary {
  durationMs: number;
  sets: number;
  volumeKg: number;
  exercises: { exerciseId: string; logType: LogType; sets: number; best?: Omit<SetDone, 'at'> }[];
  records: Record_[];
  /** compared with the last time this routine (or a workout of this name with mostly the same lifts) was finished */
  vsLast?: { volumeKg: number; sets: number };
  /** the one line the summary leads with */
  headline: { key: 'record' | 'biggest' | 'more' | 'nth'; exerciseId?: string; kind?: Record_['kind']; n?: number; /** the very first one there is */ first?: true; moreKg?: number };
}

/** The lifts of each of these workouts: one with a set ticked, or logged without its sets. In one go through the records, since a name can have years of workouts. */
function liftsDone(records: AnyRecord[], sessions: Set<string>): Map<string, Set<string>> {
  const open = new Map<string, boolean>(), out = new Map<string, Set<string>>();
  for (const r of records) if (r.kind === 'set' && !r.deleted && sessions.has(r.sessionId)) open.set(r.slotId, !!open.get(r.slotId) || (!!r.done && !r.skipped));
  for (const r of records) if (r.kind === 'slot' && !r.deleted && sessions.has(r.sessionId) && open.get(r.id) !== false) out.set(r.sessionId, (out.get(r.sessionId) ?? new Set()).add(r.exerciseId));
  return out;
}

/**
 * May two workouts with the same routine or name be compared as a whole? The same routine: with a lift in common. Only the
 * same name (every empty workout is a "Workout"): at least half of the lifts, since kilos of other lifts say nothing. One
 * rule for the finish screen and for every page that says "more than last time".
 */
export function alikeLifts(then: ReadonlySet<string>, now: ReadonlySet<string>, sameRoutine: boolean): boolean {
  const both = [...then].filter((x) => now.has(x)).length;
  return both > 0 && (sameRoutine || both * 2 >= Math.max(then.size, now.size));
}

/**
 * Bests, totals and the one headline of a finished (or finishing) workout. A best needs an earlier one to beat: the
 * first time an exercise is done sets a starting point. The headline: a record first, else the biggest workout of this
 * routine, else more than last time, else the how-many-th workout this month.
 */
export function summarize(records: AnyRecord[], sessionId: string, durationMs: number): Summary {
  const session = records.find((r) => r.id === sessionId) as Session;
  // one logged afterwards is compared with what came before its own day, not with what he has done since
  const endOf = (s: Session) => s.endedAt ?? (s.state === 'finished' ? s.startedAt ?? s.at : Number.MAX_SAFE_INTEGER);
  const timed = (s: Session) => s.startedAt !== undefined || s.endedAt !== undefined;
  // one with only a day comes before the days after it; within a day nobody knows
  const earlier = (s: Session) => (timed(s) && timed(session) ? endOf(s) < endOf(session) : (s.day ?? '') < (session.day ?? ''));
  const groups = setsOf(records, sessionId);
  const exercises: Summary['exercises'] = [];
  const recs: Record_[] = [], judged = new Set<string>();
  let sets = 0, volumeKg = 0;
  for (const g of groups) {
    const done = g.sets.filter((s) => s.done && !s.skipped);
    if (!done.length) continue;
    sets += done.length;
    const work = done.filter(countable);
    const lt = logTypeOf(g.slot.exerciseId, records);
    for (const s of done) volumeKg += moved(lt, s.done!);
    // each exercise's best by its own measure: time for a hold, distance for a run, the least help on an assisted lift, else the strongest set
    const score = (d: SetDone) => (lt === 'duration' ? d.durationSec ?? 0 : lt === 'distance' ? d.distanceM ?? 0 : lt === 'assisted' ? -(d.kg ?? 1e6) : epley(d.kg ?? 0, d.reps ?? 0));
    const best = [...work].sort((a, b) => score(b.done!) - score(a.done!) || (b.done!.reps ?? 0) - (a.done!.reps ?? 0))[0]?.done;
    exercises.push({ exerciseId: g.slot.exerciseId, logType: lt, sets: done.length, ...(best ? { best: { kg: best.kg, reps: best.reps, durationSec: best.durationSec, distanceM: best.distanceM } } : {}) });
    // the same exercise twice in one workout is one lift: judged once, on all its sets
    if (judged.has(g.slot.exerciseId)) continue;
    judged.add(g.slot.exerciseId);
    const prior = performances(records, g.slot.exerciseId, sessionId).filter((p) => earlier(p.session)).flatMap((p) => p.sets.filter(countable).map((s) => s.done!));
    const mine = groups.filter((o) => o.slot.exerciseId === g.slot.exerciseId).flatMap((o) => o.sets.filter(countable));
    recs.push(...bestsIn(lt, mine.map((s) => ({ ...s.done!, id: s.id })), prior).map((r) => ({ exerciseId: g.slot.exerciseId, ...r })));
  }
  const order: Record_['kind'][] = ['kg', 'e1rm', 'reps', 'duration', 'distance'];
  const shown = recs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

  const prior = records.filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished' && r.id !== sessionId && earlier(r));
  const key = (s: Session) => (session.routineId ? s.routineId === session.routineId : s.name.trim().toLowerCase() === session.name.trim().toLowerCase());
  const named = prior.filter(key), liftsOf = liftsDone(records, new Set([sessionId, ...named.map((s) => s.id)])), today = liftsOf.get(sessionId) ?? new Set<string>();
  const alike = (s: Session) => alikeLifts(liftsOf.get(s.id) ?? new Set(), today, !!session.routineId);
  const like = named.filter(alike).sort((a, b) => endOf(b) - endOf(a));
  // each workout's own rows, picked out once: looked for among all of them again for every earlier workout, finishing one took longer with each week
  const rows = new Map([sessionId, ...like.map((s) => s.id)].map((id) => [id, [] as AnyRecord[]])), lifts = records.filter((r) => r.kind === 'exercise');
  for (const r of records) if (r.kind === 'slot' || r.kind === 'set') rows.get(r.sessionId)?.push(r);
  const of = (id: string) => [...lifts, ...(rows.get(id) ?? [])];
  // kilos can be compared only when both are known in full: a lift logged without its sets or weights isn't 0 kg
  const whole = (id: string) => { const all = setsOf(of(id), id); return all.length > 0 && all.every((g) => g.sets.length > 0 && (logTypeOf(g.slot.exerciseId, lifts) !== 'weightReps' || g.sets.every((s) => !s.done || (s.done.kg !== undefined && s.done.reps !== undefined)))); };
  const known = whole(sessionId);
  const volOf = (id: string) => tally(of(id), id);
  let vsLast: Summary['vsLast'];
  if (like.length && known && whole(like[0].id)) { const t = volOf(like[0].id); vsLast = { volumeKg: t.volumeKg, sets: t.done }; }

  let headline: Summary['headline'];
  if (shown.length) headline = { key: 'record', exerciseId: shown[0].exerciseId, kind: shown[0].kind };
  else if (volumeKg > 0 && known && like.length >= 2 && like.length === named.length && like.every((s) => whole(s.id) && volumeKg > volOf(s.id).volumeKg)) headline = { key: 'biggest' };
  else if (vsLast && volumeKg - vsLast.volumeKg >= 1) headline = { key: 'more', moreKg: volumeKg - vsLast.volumeKg };
  else {
    const month = (session.day ?? '').slice(0, 7);
    const first = !records.some((r) => r.kind === 'session' && !r.deleted && r.state === 'finished' && r.id !== sessionId);
    headline = { key: 'nth', n: prior.filter((s) => (s.day ?? '').slice(0, 7) === month).length + 1, ...(first ? { first } : {}) };
  }
  return { durationMs, sets, volumeKg, exercises, records: shown, vsLast, headline };
}
