/**
 * One lift over time: its sessions, its records, whether it is going up, and what to aim for next. And the lifts together:
 * how many go up, and which records fell in a week. Rules in plain words: docs/progress-numbers.md.
 */
import { isStuck } from '../coach/training-facts';
import { epley, performancesByExercise, suggest, type Performance, type Record_, type Suggestion } from '../engine/training';
import type { Routine } from '../engine/model';
import { diffDays } from '../engine/time';
import { sessionDay } from '../engine/workout';
import { bodyKg, measureOf, score, weekEnd, type DoneSet, type LiftEntry, type Measure, type Training, type Workout } from './read';

/** Estimates come only from sets of 12 reps or fewer: above that the formula flatters (as in engine/training.ts). */
const E1RM_REPS = 12;
/** A trend looks at the last 8 weeks, and starts again after 3 weeks away from the lift. */
const WINDOW_DAYS = 56, AWAY_DAYS = 21;
/** A trend needs 4 sessions over 2 weeks; "stuck" needs 4 sessions and 3 weeks without a better best set. */
const MIN_SESSIONS = 4, MIN_DAYS = 14, STUCK_SESSIONS = 4, STUCK_DAYS = 21;
const r1 = (n: number) => Math.round(n * 10) / 10;
const median = (ns: number[]) => { const s = [...ns].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ── one lift's history ───────────────────────────────────

export interface LiftSession {
  day: string;
  workoutId: string;
  workout: string;
  sets: DoneSet[];
  /** the best working set, by this lift's own measure; absent when none has its numbers written */
  best?: DoneSet;
  /** estimated one-rep max in kg, for weighted lifts with a set of 12 reps or fewer */
  e1rm?: number;
  /** compares sessions of this lift with each other. Never shown. */
  score: number;
}

const e1rmOf = (sets: DoneSet[]) => Math.max(0, ...sets.map((s) => (s.kg && s.reps && s.reps <= E1RM_REPS ? epley(s.kg, s.reps) : 0)));

function sessionOf(t: Training, e: LiftEntry, measure: Measure): LiftSession {
  let best: DoneSet | undefined, top = 0;
  for (const s of e.sets) { const v = score(measure, s, bodyKg(t)); if (v > top + 1e-9) { top = v; best = s; } }
  const e1rm = measure === 'weight' ? e1rmOf(e.sets) : 0;
  return { day: e.workout.day, workoutId: e.workout.id, workout: e.workout.name, sets: e.sets, ...(best ? { best } : {}), ...(e1rm ? { e1rm: r1(e1rm) } : {}), score: top };
}

/** Every session of a lift, oldest first, up to and including a day (today by default). */
export function liftSessions(t: Training, exerciseId: string, asOf = t.today): LiftSession[] {
  const measure = measureOf(t, exerciseId);
  return (t.byLift.get(exerciseId) ?? []).filter((e) => e.workout.day <= asOf).map((e) => sessionOf(t, e, measure));
}

// ── records ──────────────────────────────────────────────

export type RecordKind = 'heaviest' | 'e1rm' | 'reps' | 'time' | 'distance' | 'leastHelp';
export interface LiftRecord {
  kind: RecordKind;
  value: number;
  day: string;
  workoutId: string;
  set: DoneSet;
  /** set the very first time this was done: a starting point, nothing was beaten */
  first: boolean;
}

/** The standing records of a lift, each with the day it was first set. */
export function liftRecords(t: Training, exerciseId: string): LiftRecord[] {
  const measure = measureOf(t, exerciseId), all = liftSessions(t, exerciseId);
  const kinds: [RecordKind, (s: DoneSet) => number][] =
    measure === 'weight' ? [['heaviest', (s) => (s.reps !== 0 ? s.kg ?? 0 : 0)], ['e1rm', (s) => e1rmOf([s])]]
      : measure === 'reps' ? [['reps', (s) => s.reps ?? 0], ['heaviest', (s) => (s.reps !== 0 ? s.kg ?? 0 : 0)]]
        // less help is better, so it is searched upside down (help is never more than 1,000 kg)
        : measure === 'assisted' ? [['reps', (s) => s.reps ?? 0], ['leastHelp', (s) => (s.reps && s.kg !== undefined ? 1000 - s.kg : 0)]]
          : measure === 'time' ? [['time', (s) => s.durationSec ?? 0]] : [['distance', (s) => s.distanceM ?? 0]];
  return kinds.flatMap(([kind, of]): LiftRecord[] => {
    let top: LiftRecord | undefined, value = 0;
    for (const x of all) for (const set of x.sets) {
      if (of(set) <= value + 1e-9) continue;
      value = of(set);
      top = { kind, value: kind === 'leastHelp' ? 1000 - value : kind === 'e1rm' ? r1(value) : value, day: x.day, workoutId: x.workoutId, set, first: x === all[0] };
    }
    return top ? [top] : [];
  });
}

/** The most kilos ever lifted for at least so many reps ("100 kg for 5"), where it says something new: 1, 2, 3 … 12 reps. */
export function repBests(t: Training, exerciseId: string): { reps: number; kg: number; day: string; workoutId: string }[] {
  if (measureOf(t, exerciseId) !== 'weight') return [];
  const out: { reps: number; kg: number; day: string; workoutId: string }[] = [];
  for (let reps = E1RM_REPS; reps >= 1; reps--) {
    let top: (typeof out)[number] | undefined;
    for (const x of liftSessions(t, exerciseId)) for (const s of x.sets) if ((s.reps ?? 0) >= reps && (s.kg ?? 0) > (top?.kg ?? 0)) top = { reps, kg: s.kg!, day: x.day, workoutId: x.workoutId };
    if (top && top.kg > (out[0]?.kg ?? 0)) out.unshift(top);
  }
  return out;
}

export interface RecordBroken { exerciseId: string; day: string; workoutId: string; setId: string; kind: Record_['kind']; value: number; previous: number }
/**
 * The records that fell from one day to another, as each workout's finish screen counts them, replayed in order so a
 * workout typed in later still lands in its place. The first time a lift is done is a starting point, never a record.
 */
export function recordsBetween(t: Training, from: string, to: string): RecordBroken[] {
  const out: RecordBroken[] = [];
  for (const [exerciseId, entries] of t.byLift) {
    const { logType } = t.info(exerciseId);
    const kinds: [Record_['kind'], (s: DoneSet) => number][] = logType === 'weightReps' ? [['kg', (s) => (s.reps ? s.kg ?? 0 : 0)], ['e1rm', (s) => e1rmOf([s])]]
      : logType === 'duration' ? [['duration', (s) => s.durationSec ?? 0]] : logType === 'distance' ? [['distance', (s) => s.distanceM ?? 0]] : [['reps', (s) => s.reps ?? 0]];
    // the most of each kind in a workout; a weight written without its reps is no record, but a lighter one after it isn't one either
    const most = (e: LiftEntry) => kinds.map(([kind, of]) => Math.max(0, ...e.sets.map((s) => (kind === 'kg' ? s.kg ?? 0 : of(s)))));
    let best = kinds.map(() => 0), sameDay: LiftEntry[] = [];
    for (const e of entries) {
      if (e.workout.day > to) break;
      const raise = (by: LiftEntry[]) => by.map(most).reduce((a, b) => a.map((v, i) => Math.max(v, b[i])), best);
      if (sameDay[0] && sameDay[0].workout.day !== e.workout.day) { best = raise(sameDay); sameDay = []; }
      // within a day only the clock tells which came first
      const before = raise(sameDay.filter((x) => x.workout.timed && e.workout.timed));
      sameDay.push(e);
      let taken = false; // a heavier lift is the one that matters: the estimate counts only when the weight itself is no record
      kinds.forEach(([kind, of], i) => {
        const previous = before[i];
        const set = e.sets.reduce((a, b) => (of(b) > of(a) ? b : a));
        const value = of(set);
        if (value <= previous + 1e-9) return;
        if (!previous || taken || e.workout.day < from) return;
        taken = true;
        out.push({ exerciseId, day: e.workout.day, workoutId: e.workout.id, setId: set.id, kind, value: kind === 'e1rm' ? r1(value) : value, previous: kind === 'e1rm' ? r1(previous) : previous });
      });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.exerciseId.localeCompare(b.exerciseId));
}

// ── light weeks ──────────────────────────────────────────

const lightCache = new WeakMap<Training, Set<string>>();
/**
 * The weeks taken lighter on purpose (a deload), by the day they start on. Told from the lifting itself: at least two
 * workouts with their sets written, no two-week break before them, and either the lifts at 90 % or less of what they were
 * in the six weeks before, or 65 % or less of the usual sets in a workout with hardly any planned set left open (a workout
 * cut short leaves them open). Two such weeks in a row are the level now, not a light one: a real drop must show.
 * "What they were" is the middle of each week's best, so one great day doesn't make the next week light. A light
 * week never counts as getting weaker.
 */
export function lightWeeks(t: Training): Set<string> {
  const had = lightCache.get(t);
  if (had) return had;
  const light = new Set<string>();
  const byWeek = new Map<string, Workout[]>();
  for (const w of t.workouts) { const k = t.weekOf(w.day); (byWeek.get(k) ?? byWeek.set(k, []).get(k)!).push(w); }
  const perWorkout: number[] = []; // sets in a workout, one number per ordinary week, oldest first
  let lastDay: string | undefined, lowBefore: string | undefined;
  for (const [from, workouts] of byWeek) {
    const mine = workouts.filter((w) => w.sets.trust === 'whole');
    const afterBreak = lastDay !== undefined && diffDays(workouts[0].day, lastDay) >= 14;
    if (afterBreak) lowBefore = undefined; // not in a row
    lastDay = workouts.at(-1)!.day;
    if (mine.length) {
      const ratios: number[] = [], ids = new Set(mine.flatMap((w) => w.lifts.map((l) => l.exerciseId)));
      for (const id of ids) {
        const all = liftSessions(t, id, weekEnd(from)).filter((x) => x.score > 0);
        const now = all.filter((x) => x.day >= from), before = all.filter((x) => x.day < from && diffDays(from, x.day) <= 42 && !light.has(t.weekOf(x.day)));
        if (!now.length || before.length < 2) continue;
        const bests = new Map<string, number>();
        for (const x of before) bests.set(t.weekOf(x.day), Math.max(x.score, bests.get(t.weekOf(x.day)) ?? 0));
        ratios.push(Math.max(...now.map((x) => x.score)) / median([...bests.values()]));
      }
      const sets = mine.reduce((s, w) => s + w.sets.value!, 0), left = mine.reduce((s, w) => s + w.setsLeft, 0);
      const usual = perWorkout.slice(-4);
      const fewer = usual.length >= 2 && sets / mine.length <= 0.65 * (usual.reduce((s, n) => s + n, 0) / usual.length) && left <= 0.25 * (sets + left);
      // one lift alone can be a bad day at it, unless it is all they do
      if ((ratios.length >= Math.min(2, ids.size) && ratios.length && median(ratios) <= 0.9) || fewer) {
        // a single workout is too little to say either
        if (mine.length >= 2) { if (lowBefore) light.delete(lowBefore); else if (!afterBreak) light.add(from); }
        lowBefore = from;
        if (light.has(from)) continue;
      } else lowBefore = undefined;
      perWorkout.push(sets / mine.length);
    }
  }
  lightCache.set(t, light);
  return light;
}

// ── is it going up? ──────────────────────────────────────

/**
 * none: never done. away: not done in the last 8 weeks. back: just back after 3 weeks or more away from it. early: too few
 * sessions to say. up, steady, down: over the sessions since. stuck: no better best set for 3 weeks and 4 sessions.
 */
export type LiftTrend = 'none' | 'away' | 'back' | 'early' | 'up' | 'steady' | 'stuck' | 'down';
export interface LiftStatus {
  trend: LiftTrend;
  /** the sessions it was worked out from, oldest first, light weeks and light days left out */
  sessions: LiftSession[];
  /** percent from the first two sessions to the last two; only for up and down, and only when it says the same */
  changePct?: number;
  /** the best of these sessions and how many came after it without beating it */
  best?: LiftSession;
  since?: number;
}

/** A light day between heavy ones, or one bad day: 90 % or less of the session before it, and of the one after it if there
 *  is one. It is no step back, so it is left out of the direction. A lower level that lasts is kept. */
const lightDay = (x: LiftSession, i: number, all: LiftSession[]) => i > 0 && x.score <= all[i - 1].score * 0.9 && (i === all.length - 1 || x.score <= all[i + 1].score * 0.9);

/** No better best set, but progress all the same: lately a heavier weight than before (the reps start over at the bottom of
 *  the range, so the best set by its estimate comes weeks later), more reps than ever at a weight done before, or the sets
 *  together reached more reps at the last weight than ever, with the same number of sets. */
function otherSetsGrew(run: LiftSession[], assisted: boolean): boolean {
  const asHard = (a: DoneSet, kg: number) => (assisted ? a.kg !== undefined && a.kg <= kg : (a.kg ?? 0) >= kg);
  const early = run.slice(0, -STUCK_SESSIONS).flatMap((x) => x.sets);
  const better = (s: DoneSet) => early.some((e) => e.kg === s.kg) && (s.reps ?? 0) > Math.max(...early.filter((e) => asHard(e, s.kg ?? 0)).map((e) => e.reps ?? 0));
  if (run.slice(-STUCK_SESSIONS).some((x) => x.sets.some(better))) return true;
  const load = (x: LiftSession) => (assisted ? -(x.best!.kg ?? Infinity) : x.best!.kg ?? 0), old = run.slice(0, -STUCK_SESSIONS);
  if (old.length && run.slice(-STUCK_SESSIONS).some((x) => load(x) > Math.max(...old.map(load)) && x.score >= Math.max(...old.map((o) => o.score)) * 0.85)) return true;
  const last = run.at(-1)!, kg = last.best!.kg ?? 0;
  const reps = (xs: LiftSession[]) => xs.filter((x) => x.sets.length === last.sets.length).map((x) => x.sets.reduce((s, y) => s + (asHard(y, kg) ? y.reps ?? 0 : 0), 0));
  const before = reps(run.slice(0, -STUCK_SESSIONS));
  return last.sets.length > 1 && before.length > 0 && Math.max(...reps(run.slice(-STUCK_SESSIONS))) > Math.max(...before);
}

export function liftStatus(t: Training, exerciseId: string, asOf = t.today): LiftStatus {
  const all = liftSessions(t, exerciseId, asOf);
  if (!all.length) return { trend: 'none', sessions: [] };
  if (diffDays(asOf, all.at(-1)!.day) >= WINDOW_DAYS) return { trend: 'away', sessions: [] };
  // since the last long gap, inside the window; a lift done less often than every 3 weeks never gets a trend
  let from = 0;
  all.forEach((x, i) => { if (i && diffDays(x.day, all[i - 1].day) >= AWAY_DAYS) from = i; });
  const light = lightWeeks(t);
  const run = all.slice(from).filter((x) => x.score > 0 && diffDays(asOf, x.day) < WINDOW_DAYS && !light.has(t.weekOf(x.day))).filter((x, i, xs) => !lightDay(x, i, xs));
  if (run.length < MIN_SESSIONS || diffDays(run.at(-1)!.day, run[0].day) < MIN_DAYS) return { trend: from ? 'back' : 'early', sessions: run };

  const top = (xs: LiftSession[]) => Math.max(...xs.map((x) => x.score));
  const change = top(run.slice(-2)) / top(run.slice(0, 2)) - 1;
  const at = run.findIndex((x) => x.score >= top(run) - 1e-9);
  const best = run[at], since = run.length - 1 - at, last = run.at(-1)!;
  let same = 1;
  while (same < run.length && run[run.length - 1 - same].best!.kg === last.best!.kg && run[run.length - 1 - same].best!.reps === last.best!.reps) same++;
  // held against the usual level before them, not against one great day
  const lastThree = run.slice(-3), usual = run.slice(-6, -3);
  const down = usual.length >= 2 && lastThree.every((x) => x.score < median(usual.map((u) => u.score)) * 0.95) && diffDays(last.day, lastThree[0].day) >= 7;
  const wall = (since >= STUCK_SESSIONS && diffDays(last.day, best.day) >= STUCK_DAYS) || (last.best!.reps !== undefined && isStuck(last.best!.reps, same));
  // never against what the next workout asks for: going up while it says it stood still, or stuck while the weight goes up
  const next = suggestion(t, exerciseId, asOf).kind;
  const trend = down ? 'down' : wall && next !== 'add-weight' && !otherSetsGrew(run, t.info(exerciseId).logType === 'assisted') ? 'stuck' : change > 0.01 && next !== 'stalled' ? 'up' : 'steady';
  const agrees = (trend === 'up' && change > 0) || (trend === 'down' && change < 0);
  return { trend, sessions: run, ...(agrees ? { changePct: r1(change * 100) } : {}), best, since };
}

export interface Strength {
  /** the lifts done in the last 8 weeks, the most trained first */
  lifts: { exerciseId: string; status: LiftStatus }[];
  up: number; steady: number; stuck: number; down: number;
  /** back after a break, or too few sessions to say */
  early: number;
}
/** All lifts at a glance. Cardio machines are left out: they are not strength. */
export function strength(t: Training, asOf = t.today): Strength {
  const lifts = [...t.byLift.keys()].filter((id) => t.info(id).muscles[0] !== 'cardio')
    .map((exerciseId) => ({ exerciseId, status: liftStatus(t, exerciseId, asOf) }))
    .filter((l) => l.status.trend !== 'none' && l.status.trend !== 'away')
    .sort((a, b) => b.status.sessions.length - a.status.sessions.length || a.exerciseId.localeCompare(b.exerciseId));
  const n = (...trends: LiftTrend[]) => lifts.filter((l) => trends.includes(l.status.trend)).length;
  return { lifts, up: n('up'), steady: n('steady'), stuck: n('stuck'), down: n('down'), early: n('back', 'early') };
}

// ── what to aim for next ─────────────────────────────────

const pastCache = new WeakMap<Training, Map<string, Performance[]>>();
function suggestion(t: Training, exerciseId: string, asOf: string, now?: number): Suggestion {
  const past = pastCache.get(t) ?? pastCache.set(t, performancesByExercise(t.records, [...t.byLift.keys()])).get(t)!;
  const last = t.byLift.get(exerciseId)?.at(-1)?.workout.routineId;
  const routines = t.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && r.items.some((i) => i.exerciseId === exerciseId));
  const item = (routines.find((r) => r.id === last) ?? routines[0])?.items.find((i) => i.exerciseId === exerciseId);
  const range = item ? { min: item.repMin, max: Math.max(item.repMin, item.repMax) } : { min: 8, max: 12 };
  return suggest(t.info(exerciseId), (past.get(exerciseId) ?? []).filter((p) => sessionDay(p.session, t.dayStart) <= asOf), range, now);
}
/** What the next workout will ask for on this lift: the same rule the live workout starts with, in its routine's rep range. */
export const nextTarget = (t: Training, exerciseId: string) => suggestion(t, exerciseId, t.today, t.now);

// ── the one good thing about a workout ───────────────────

export type Standout =
  | { kind: 'record'; record: RecordBroken; more: number }
  /** the first workout after two weeks or more with nothing logged */
  | { kind: 'back'; days: number }
  | { kind: 'moreKilos'; kilos: number }
  | { kind: 'moreReps'; exerciseId: string; reps: number };
/**
 * The best thing to say about a finished workout, or null when there is nothing special or not enough written down to
 * know: a record (`more` = how many others), else back after a break, else more kilos than the last workout like it, else
 * a lift with more reps at the same weight as last time.
 */
export function standout(t: Training, workoutId: string): Standout | null {
  const i = t.workouts.findIndex((w) => w.id === workoutId), w = t.workouts[i];
  if (!w) return null;
  const order: Record_['kind'][] = ['kg', 'e1rm', 'reps', 'duration', 'distance'];
  const records = recordsBetween(t, w.day, w.day).filter((r) => r.workoutId === w.id)
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || b.value / b.previous - a.value / a.previous);
  if (records.length) return { kind: 'record', record: records[0], more: records.length - 1 };
  // the ones before it, newest first; within a day only the clock tells
  const earlier = t.workouts.slice(0, i).filter((x) => x.day < w.day || (x.timed && w.timed)).reverse();
  const before = [earlier[0]?.day, ...t.practices.filter((p) => p.sport && p.day < w.day).map((p) => p.day).slice(-1)].filter((d) => d !== undefined).sort().at(-1);
  if (before && diffDays(w.day, before) >= 14) return { kind: 'back', days: diffDays(w.day, before) };
  const like = earlier.find((x) => (w.routineId ? x.routineId === w.routineId : x.name.trim().toLowerCase() === w.name.trim().toLowerCase()));
  if (like && w.kilos.trust === 'whole' && like.kilos.trust === 'whole' && w.kilos.value! - like.kilos.value! >= 1 && like.kilos.value! > 0) return { kind: 'moreKilos', kilos: Math.round(w.kilos.value! - like.kilos.value!) };
  let most: { exerciseId: string; reps: number } | undefined;
  for (const l of w.lifts) {
    const prev = earlier.flatMap((x) => x.lifts).find((x) => x.exerciseId === l.exerciseId);
    if (!prev) continue;
    const m = measureOf(t, l.exerciseId), a = sessionOf(t, l, m).best, b = sessionOf(t, prev, m).best;
    const reps = a && b && (a.kg ?? 0) === (b.kg ?? 0) ? (a.reps ?? 0) - (b.reps ?? 0) : 0;
    if (reps > (most?.reps ?? 0)) most = { exerciseId: l.exerciseId, reps };
  }
  return most ? { kind: 'moreReps', ...most } : null;
}
