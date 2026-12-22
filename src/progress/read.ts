/**
 * What was trained, read once from the records so every number after it is quick (docs/progress-numbers.md).
 *
 * The rule everywhere in this folder (Omar, 2 Dec): what is logged is what is known, never all that happened. A finished
 * workout with no sets is "trained, details unknown". A lift with no sets is unknown, not zero. Nothing logged is unknown.
 */
import { epley, exerciseInfo, countable, type ExerciseInfo } from '../engine/training';
import type { Activity, ActivityType, AnyRecord, Bodyweight, Session, SetDone, Slot, WorkSet } from '../engine/model';
import { addDays, dayKeyAt, startOfWeek } from '../engine/time';
import { recordedWeighIns, trustedWeights } from '../engine/bodyweight';
import { elapsedMs, sessionDay } from '../engine/workout';
import { settingsOf, type Trust } from '../food/day';

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'core'] as const;
export type Muscle = (typeof MUSCLES)[number];

/** A number and how far it can be trusted: all of it, at least this much, or not known (then the value is null). */
export interface Count { value: number | null; trust: Trust }
export const count = (value: number, trust: Trust): Count => ({ value: trust === 'unknown' ? null : value, trust });
/** Several workouts or days together: one unknown part makes the sum "at least"; only unknown parts leave it unknown. */
export function addUp(parts: Count[]): Count {
  const known = parts.filter((p) => p.value !== null);
  if (!known.length) return { value: null, trust: 'unknown' };
  return { value: known.reduce((s, p) => s + p.value!, 0), trust: known.length === parts.length && known.every((p) => p.trust === 'whole') ? 'whole' : 'atLeast' };
}

export type DoneSet = SetDone & { id: string };
/** One exercise in one workout: its ticked working sets in order (the same exercise twice in a workout is one entry). */
export interface LiftEntry { exerciseId: string; workout: Workout; sets: DoneSet[] }
export interface Workout {
  id: string;
  name: string;
  day: string;
  /** for ordering only: when only the day is known this is that day's noon, never a time to show */
  at: number;
  routineId?: string;
  plannedDay?: string;
  /** how long it took; unknown when nobody said, or when it was plainly left running (over 5 hours) */
  minutes: Count;
  lifts: LiftEntry[];
  /** exercises on the workout with nothing written about their sets */
  blank: string[];
  /** working sets ticked */
  sets: Count;
  /** kilos lifted, warm-ups included (weight × reps, as on the finish screen, without the help of an assisted machine) */
  kilos: Count;
  /** ticked working sets with no kilos to count by nature: bodyweight, assisted, timed. "0 kg" alone would mislead. */
  unloadedSets: number;
  /** planned working sets left unticked */
  setsLeft: number;
}

/** One practice, once, however many records there are of it (typed and recorded by the watch). */
export interface Practice { ids: string[]; type: ActivityType; name?: string; day: string; startAt?: number; minutes: Count; sport: boolean }

export interface Training {
  records: AnyRecord[];
  now: number;
  tz: string;
  today: string;
  dayStart: number;
  weekStart: 0 | 1;
  /** finished workouts, oldest first */
  workouts: Workout[];
  /** oldest first */
  practices: Practice[];
  /** exercise id → its entries, oldest first */
  byLift: Map<string, LiftEntry[]>;
  info: (exerciseId: string) => ExerciseInfo;
  weekOf: (day: string) => string;
  /** the first day anything was trained, if ever */
  firstDay?: string;
  /** trusted weigh-ins by day (typing slips left out, as in the Coach's facts), and the newest one */
  weights: Map<string, Bodyweight>;
  weight?: Bodyweight;
}

/** Practice that counts as training. A walk, a warm-up, stretching or recovery is kept and shown, not counted. */
const EASY: readonly ActivityType[] = ['walk', 'warmup', 'recovery', 'mobility'];
const LEFT_RUNNING_SEC = 5 * 3600;
const SLACK_MS = 15 * 60_000;

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

function readWorkouts(records: AnyRecord[], dayStart: number, info: (id: string) => ExerciseInfo): Workout[] {
  const sessions: Session[] = [], slots = new Map<string, Slot[]>(), sets = new Map<string, WorkSet[]>(), written = new Set<string>();
  for (const r of records) {
    // any set record at all, also one taken off again, says the sets of this exercise were written down
    if (r.kind === 'set') written.add(r.slotId);
    if (r.deleted) continue;
    if (r.kind === 'session') { if (r.state === 'finished') sessions.push(r); }
    else if (r.kind === 'slot') push(slots, r.sessionId, r);
    else if (r.kind === 'set' && (!r.trimmed || r.done)) push(sets, r.slotId, r);
  }
  return sessions.map((s): Workout => {
    // `durationSec`: the length of a workout logged afterwards with no start time ("Let the app log anything" writes it)
    const said = (s as { durationSec?: number }).durationSec;
    const sec = said ?? (s.startedAt !== undefined && s.endedAt !== undefined ? elapsedMs(s, s.endedAt) / 1000 : 0);
    const w: Workout = {
      id: s.id, name: s.name, day: sessionDay(s, dayStart), at: s.startedAt ?? s.endedAt ?? s.at,
      ...(s.routineId ? { routineId: s.routineId } : {}), ...(s.plannedDay ? { plannedDay: s.plannedDay } : {}),
      minutes: count(Math.round(sec / 60), sec > 0 && (said !== undefined || sec <= LEFT_RUNNING_SEC) ? 'whole' : 'unknown'),
      lifts: [], blank: [], sets: count(0, 'unknown'), kilos: count(0, 'unknown'), unloadedSets: 0, setsLeft: 0,
    };
    let working = 0, kilos = 0, ticked = 0, missing = false;
    const lifts = new Map<string, LiftEntry>();
    for (const slot of (slots.get(s.id) ?? []).sort((a, b) => a.order - b.order)) {
      const own = (sets.get(slot.id) ?? []).sort((a, b) => a.order - b.order);
      if (!written.has(slot.id)) { w.blank.push(slot.exerciseId); continue; }
      const { logType } = info(slot.exerciseId);
      for (const x of own) {
        if (!x.done) { if (x.type === 'working' && x.planned) w.setsLeft++; continue; }
        ticked++;
        const { kg, reps } = x.done;
        if (logType === 'weightReps') { if (kg === undefined || reps === undefined) missing = true; }
        else if (countable(x) && !(logType === 'bodyweightReps' && kg)) w.unloadedSets++;
        if (logType !== 'assisted') kilos += (kg ?? 0) * (reps ?? 0);
        if (!countable(x)) continue;
        working++;
        const entry = lifts.get(slot.exerciseId) ?? { exerciseId: slot.exerciseId, workout: w, sets: [] };
        entry.sets.push({ ...x.done, id: x.id });
        lifts.set(slot.exerciseId, entry);
      }
    }
    // a finished workout with nothing ticked was trained all the same: what was done in it is unknown, not zero
    const trust: Trust = !ticked ? 'unknown' : w.blank.length ? 'atLeast' : 'whole';
    w.lifts = [...lifts.values()];
    w.sets = count(working, trust);
    w.kilos = count(kilos, trust === 'whole' && missing ? 'atLeast' : trust);
    return w;
  }).sort((a, b) => a.day.localeCompare(b.day) || a.at - b.at || a.id.localeCompare(b.id));
}

/** The same practice: same day and type, and the times overlap (15 minutes of slack) or one has no start time. */
function samePractice(a: Activity, b: Activity): boolean {
  if (a.type !== b.type) return false;
  if (a.startAt === undefined || b.startAt === undefined) return a.startAt !== b.startAt;
  const end = (x: Activity) => x.startAt! + (x.durationSec || 0) * 1000;
  return a.startAt <= end(b) + SLACK_MS && b.startAt <= end(a) + SLACK_MS;
}

/** Minutes covered by the records that have a start, or the longest one said, whichever is more. */
function practiceMinutes(group: Activity[]): Count {
  let covered = 0, end = -Infinity;
  for (const a of group.filter((x) => x.startAt !== undefined).sort((x, y) => x.startAt! - y.startAt!)) {
    const stop = a.startAt! + (a.durationSec || 0) * 1000;
    covered += Math.max(0, stop - Math.max(a.startAt!, end));
    end = Math.max(end, stop);
  }
  const sec = Math.max(covered / 1000, ...group.map((a) => a.durationSec || 0));
  return count(Math.round(sec / 60), sec > 0 ? 'whole' : 'unknown');
}

function readPractices(records: AnyRecord[], o: { dayStart: number; today: string; now: number }, workouts: Session[]): Practice[] {
  const byDay = new Map<string, Activity[]>();
  for (const r of records) {
    if (r.kind !== 'activity' || r.deleted || (r.startAt ?? 0) > o.now) continue;
    const day = r.day ?? dayKeyAt(r.startAt ?? r.at, r.tz, o.dayStart);
    if (day > o.today) continue;
    // the watch's own record of a workout logged here is that workout, not a second one
    const end = r.startAt !== undefined ? r.startAt + (r.durationSec || 0) * 1000 : 0;
    if (r.type === 'other' && r.startAt !== undefined && workouts.some((w) => w.startedAt !== undefined && w.endedAt !== undefined &&
      Math.min(end, w.endedAt) - Math.max(r.startAt!, w.startedAt) > (end - r.startAt!) / 2)) continue;
    push(byDay, day, r);
  }
  const out: Practice[] = [];
  for (const [day, list] of byDay) {
    const groups: Activity[][] = [];
    // timed ones first, so a practice typed without a time joins one of them and never glues two together
    for (const a of list.sort((x, y) => (x.startAt ?? Infinity) - (y.startAt ?? Infinity) || x.at - y.at)) {
      const home = groups.find((g) => (a.startAt === undefined ? g.every((b) => samePractice(a, b)) : g.some((b) => samePractice(a, b))));
      if (home) home.push(a); else groups.push([a]);
    }
    for (const g of groups) {
      const startAt = g.find((a) => a.startAt !== undefined)?.startAt, name = g.find((a) => a.name)?.name;
      out.push({ ids: g.map((a) => a.id), type: g[0].type, ...(name ? { name } : {}), day, ...(startAt !== undefined ? { startAt } : {}), minutes: practiceMinutes(g), sport: !EASY.includes(g[0].type) });
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || (a.startAt ?? 0) - (b.startAt ?? 0));
}

/** Read everything once, then ask as often as you like. */
export function readTraining(records: AnyRecord[], o: { now: number; tz: string }): Training {
  const settings = settingsOf(records);
  const dayStart = settings?.dayStartHour ?? 0, weekStart = settings?.weekStart ?? 1;
  const today = dayKeyAt(o.now, o.tz, dayStart);
  const own = new Map(records.filter((r) => r.kind === 'exercise').map((r) => [r.id, r]));
  const infos = new Map<string, ExerciseInfo>();
  const info = (id: string) => infos.get(id) ?? infos.set(id, exerciseInfo(id, own)).get(id)!;
  const workouts = readWorkouts(records, dayStart, info).filter((w) => w.day <= today);
  const practices = readPractices(records, { dayStart, today, now: o.now }, records.filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished'));
  const byLift = new Map<string, LiftEntry[]>();
  for (const w of workouts) for (const l of w.lifts) push(byLift, l.exerciseId, l);
  const { byDay, last } = trustedWeights(recordedWeighIns(records.filter((r): r is Bodyweight => r.kind === 'bodyweight'), o.now, today, dayStart));
  const firstDay = [workouts[0]?.day, practices.find((p) => p.sport)?.day].filter((d) => d !== undefined).sort()[0];
  return { records, now: o.now, tz: o.tz, today, dayStart, weekStart, workouts, practices, byLift, info, weights: byDay,
    weekOf: (d) => startOfWeek(d, weekStart), ...(last ? { weight: last } : {}), ...(firstDay ? { firstDay } : {}) };
}

// ── muscles and days ─────────────────────────────────────

export interface MuscleSets { sets: Partial<Record<Muscle, number>>; trust: Trust; /** sets of exercises with no muscle set */ unsorted: number }

/** Working sets per muscle: a set counts 1 for the exercise's main muscle and ½ for each other one. Cardio is left out. */
export function muscleSets(t: Training, workouts: Workout[]): MuscleSets {
  const sets: Partial<Record<Muscle, number>> = {};
  let unsorted = 0;
  for (const w of workouts) for (const l of w.lifts) {
    const { muscles } = t.info(l.exerciseId);
    if (muscles[0] === 'cardio') continue;
    const known = muscles.filter((m): m is Muscle => (MUSCLES as readonly string[]).includes(m));
    if (!known.length) { unsorted += l.sets.length; continue; }
    known.forEach((m, i) => { sets[m] = (sets[m] ?? 0) + l.sets.length * (i ? 0.5 : 1); });
  }
  return { sets, unsorted, trust: workouts.length ? addUp(workouts.map((w) => w.sets)).trust : 'unknown' };
}

export interface TrainingDay { day: string; workouts: Workout[]; practices: Practice[]; minutes: Count; muscles: MuscleSets }
/**
 * Every day with something trained in a stretch of days, oldest first. A day that isn't here has nothing logged, which is
 * not the same as a rest day. Minutes are lifting and sport together, one practice counted once.
 */
export function trainingDays(t: Training, from: string, to: string): TrainingDay[] {
  const days = new Map<string, { workouts: Workout[]; practices: Practice[] }>();
  const on = (d: string) => days.get(d) ?? days.set(d, { workouts: [], practices: [] }).get(d)!;
  for (const w of t.workouts) if (w.day >= from && w.day <= to) on(w.day).workouts.push(w);
  for (const p of t.practices) if (p.sport && p.day >= from && p.day <= to) on(p.day).practices.push(p);
  return [...days].sort((a, b) => a[0].localeCompare(b[0])).map(([day, d]) => ({ day, ...d,
    minutes: addUp([...d.workouts, ...d.practices].map((x) => x.minutes)), muscles: muscleSets(t, d.workouts) }));
}

// ── how good a set is ────────────────────────────────────

/** What makes one set of a lift better than another. */
export type Measure = 'weight' | 'reps' | 'assisted' | 'time' | 'distance';
export function measureOf(t: Training, exerciseId: string): Measure {
  const { logType } = t.info(exerciseId);
  if (logType === 'duration') return 'time';
  if (logType === 'distance') return 'distance';
  if (logType === 'assisted') return 'assisted';
  if (logType === 'bodyweightReps') return 'reps';
  // a weighted exercise only ever done with no weight written is compared by its reps
  return t.byLift.get(exerciseId)?.some((e) => e.sets.some((s) => s.kg)) ? 'weight' : 'reps';
}

/** Body weight stands in the score of bodyweight and assisted lifts, so 8 reps with +10 kg beat 8 without. With no
 *  weigh-in, 75 kg: the score only compares sets of one lift with each other, it is never shown. */
export const bodyKg = (t: Training) => t.weight?.kg ?? 75;

/** One number to compare two sets of the same lift. 0 = this set says nothing (no reps written). Never shown. */
export function score(measure: Measure, s: Pick<SetDone, 'kg' | 'reps' | 'durationSec' | 'distanceM'>, body: number): number {
  if (measure === 'time') return s.durationSec ?? 0;
  if (measure === 'distance') return s.distanceM ?? 0;
  if (!s.reps) return 0;
  if (measure === 'weight') return s.kg ? epley(s.kg, s.reps) : 0;
  return epley(Math.max(1, body + (measure === 'assisted' ? -(s.kg ?? 0) : s.kg ?? 0)), s.reps);
}

/** the last day of the week that starts on `from` */
export const weekEnd = (from: string) => addDays(from, 6);
