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
import { byWatch, lightOnly, practicesOf } from '../engine/log';
import { kindOf } from '../engine/parse/sport';
import { sessionDay, trainedSec } from '../engine/workout';
import { settingsOf, type Trust } from '../food/day';
import { byText } from '../engine/util';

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
  /** its time is known, not only its day */
  timed: boolean;
  routineId?: string;
  plannedDay?: string;
  /** how long it took; unknown when nobody said, or when it was plainly left running (over 5 hours) */
  minutes: Count;
  lifts: LiftEntry[];
  /** exercises on the workout with nothing written about their sets */
  blank: string[];
  /** every set ticked, warm-ups too: "9 sets" as the workout itself, Train and the lock screen say it */
  ticked: Count;
  /** working sets ticked: what weeks, muscles and progress count. A screen that shows it says "working sets" */
  sets: Count;
  /** kilos lifted, warm-ups included (weight × reps, as on the finish screen, without the help of an assisted machine) */
  kilos: Count;
  /** ticked working sets with no kilos to count by nature: bodyweight, assisted, timed. "0 kg" alone would mislead. */
  unloadedSets: number;
  /** planned working sets ticked, and left unticked */
  setsPlannedDone: number;
  setsLeft: number;
}

/** One practice, once, however many records there are of it (typed and recorded by the watch). */
export interface Practice { ids: string[]; type: ActivityType; name?: string; day: string; startAt?: number; minutes: Count; /** counts as a session */ sport: boolean; /** cardio straight after this workout: the end of it, no session of its own, but its minutes count */ partOf?: string }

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

const worked = new WeakMap<Training['byLift'], Map<string, unknown>>();
/**
 * Something worked out from one reading, once: the pages and the Coach ask the same questions of the same workouts again
 * and again. Only for answers that go by the day, never by the minute, and that nobody changes afterwards.
 */
export function once<T>(t: Training, what: string, make: () => T): T {
  const had = worked.get(t.byLift) ?? worked.set(t.byLift, new Map()).get(t.byLift)!;
  if (!had.has(what)) had.set(what, make());
  return had.get(what) as T;
}

/** Kept and shown, not counted as training; nor is what only the watch knows of and is too little (`lightOnly`). */
const EASY: readonly ActivityType[] = ['walk', 'warmup', 'recovery', 'mobility'];
/** Never part of a lifting workout, whatever the times say. */
const APART: readonly ActivityType[] = ['wrestling', 'swim', 'hike', 'football', 'handball', 'basketball', 'volleyball', 'badminton', 'tennis', 'padel', 'mma', 'bjj', 'judo', 'climbing'];
const LEFT_RUNNING_SEC = 5 * 3600;
/** Cardio that starts this soon after the last set belongs to the workout. */
const AFTER_MS = 20 * 60_000;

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
    const sec = trainedSec(s) ?? 0;
    const w: Workout = {
      id: s.id, name: s.name, day: sessionDay(s, dayStart), at: s.startedAt ?? s.endedAt ?? s.at, timed: (s.startedAt ?? s.endedAt) !== undefined,
      ...(s.routineId ? { routineId: s.routineId } : {}), ...(s.plannedDay ? { plannedDay: s.plannedDay } : {}),
      minutes: count(Math.round(sec / 60), sec > 0 && (s.startedAt === undefined || sec <= LEFT_RUNNING_SEC) ? 'whole' : 'unknown'),
      lifts: [], blank: [], ticked: count(0, 'unknown'), sets: count(0, 'unknown'), kilos: count(0, 'unknown'), unloadedSets: 0, setsPlannedDone: 0, setsLeft: 0,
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
        else if (logType === 'bodyweightReps' && kg && reps === undefined) missing = true;
        else if (countable(x) && !(logType === 'bodyweightReps' && kg)) w.unloadedSets++;
        if (logType !== 'assisted') kilos += (kg ?? 0) * (reps ?? 0);
        if (!countable(x)) continue;
        working++;
        if (x.planned) w.setsPlannedDone++;
        const entry = lifts.get(slot.exerciseId) ?? { exerciseId: slot.exerciseId, workout: w, sets: [] };
        entry.sets.push({ ...x.done, id: x.id });
        lifts.set(slot.exerciseId, entry);
      }
    }
    // a finished workout with nothing ticked was trained all the same: what was done in it is unknown, not zero
    const trust: Trust = !ticked ? 'unknown' : w.blank.length ? 'atLeast' : 'whole';
    w.lifts = [...lifts.values()];
    w.ticked = count(ticked, trust);
    w.sets = count(working, trust);
    // weights left out of every set are not "at least 0 kg"
    w.kilos = count(kilos, !missing ? trust : kilos ? 'atLeast' : 'unknown');
    return w;
  }).sort((a, b) => byText(a.day, b.day) || a.at - b.at || byText(a.id, b.id));
}

/** Minutes covered by the records that have a start, or the longest one said, whichever is more. */
function practiceMinutes(group: Activity[]): Count {
  let covered = 0, end = -Infinity;
  for (const a of group.filter((x) => x.startAt !== undefined).sort((x, y) => x.startAt! - y.startAt!)) {
    const stop = a.startAt! + (a.durationSec ?? 0) * 1000;
    covered += Math.max(0, stop - Math.max(a.startAt!, end));
    end = Math.max(end, stop);
  }
  const sec = Math.max(covered / 1000, ...group.map((a) => a.durationSec ?? 0));
  return count(Math.round(sec / 60), sec > 0 ? 'whole' : 'unknown');
}

function readPractices(records: AnyRecord[], o: { dayStart: number; today: string; now: number }, workouts: Session[]): Practice[] {
  const byDay = new Map<string, Activity[]>();
  const timed = workouts.filter((w) => w.startedAt !== undefined && w.endedAt !== undefined && w.endedAt - w.startedAt <= LEFT_RUNNING_SEC * 1000);
  const inGym = (a: Activity) => byWatch(a) && !APART.includes(kindOf(a)) && a.startAt !== undefined;
  for (const r of records) {
    if (r.kind !== 'activity' || r.deleted || (r.startAt ?? 0) > o.now) continue;
    const day = r.day ?? dayKeyAt(r.startAt ?? r.at, r.tz, o.dayStart);
    if (day > o.today) continue;
    // what the watch recorded inside a workout logged here is that workout, already counted
    const end = (r.startAt ?? 0) + (r.durationSec ?? 0) * 1000;
    if (inGym(r) && timed.some((w) => Math.min(end, w.endedAt!) - Math.max(r.startAt!, w.startedAt!) > (end - r.startAt!) / 2)) continue;
    push(byDay, day, r);
  }
  const out: Practice[] = [];
  for (const [day, list] of byDay) {
    for (const g of practicesOf(list)) {
      const startAt = g.find((a) => a.startAt !== undefined)?.startAt, name = g.find((a) => a.name)?.name;
      const training = !EASY.includes(g[0].type) && !lightOnly(g);
      const after = training && g.every(inGym) ? timed.find((w) => startAt! >= w.startedAt! && startAt! - w.endedAt! <= AFTER_MS) : undefined;
      out.push({ ids: g.map((a) => a.id), type: kindOf(g[0]), ...(name ? { name } : {}), day, ...(startAt !== undefined ? { startAt } : {}), minutes: practiceMinutes(g), sport: training && !after, ...(after ? { partOf: after.id } : {}) });
    }
  }
  return out.sort((a, b) => byText(a.day, b.day) || (a.startAt ?? 0) - (b.startAt ?? 0));
}

interface Kept { records: AnyRecord[]; t: Training; /** the moment something already written comes in (a practice or a weigh-in later today) */ until: number }
/** The last few readings: Home asks every minute, the Coach asks for a change shown before it is made and then for the real thing. */
let kept: Kept[] = [];
const KEEP = 3;

/**
 * Read everything once, then ask as often as you like. The same records (a changed one is a new object, engine.ts) on the
 * same day give the same answer, so years are not read again because a minute passed.
 */
export function readTraining(records: AnyRecord[], o: { now: number; tz: string }): Training {
  const was = kept.find((k) => k.t.tz === o.tz && k.t.now <= o.now && o.now < k.until && k.records.length === records.length
    && dayKeyAt(o.now, o.tz, k.t.dayStart) === k.t.today && k.records.every((r, i) => r === records[i]));
  const t = was ? { ...was.t, records, now: o.now } : read(records, o);
  let until = was?.until ?? Infinity;
  if (!was) for (const r of records) { const at = r.kind === 'activity' ? r.startAt : r.kind === 'bodyweight' ? r.at : undefined; if (at !== undefined && at > o.now && at < until) until = at; }
  kept = [was ?? { records: [...records], t, until }, ...kept.filter((k) => k !== was)].slice(0, KEEP);
  return t;
}

function read(records: AnyRecord[], o: { now: number; tz: string }): Training {
  const settings = settingsOf(records);
  const dayStart = settings?.dayStartHour ?? 0, weekStart = settings?.weekStart ?? 1;
  const today = dayKeyAt(o.now, o.tz, dayStart);
  const own = new Map(records.filter((r) => r.kind === 'exercise' || r.kind === 'settings').map((r) => [r.id, r]));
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
  const { trust } = addUp(workouts.map((w) => w.sets));
  // a set nobody knows the muscle of may have been for any of them
  return { sets, unsorted, trust: !unsorted ? trust : Object.keys(sets).length ? 'atLeast' : 'unknown' };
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
  return [...days].sort((a, b) => byText(a[0], b[0])).map(([day, d]) => ({ day, ...d,
    minutes: addUp([...d.workouts, ...d.practices, ...t.practices.filter((p) => p.partOf && p.day === day)].map((x) => x.minutes)), muscles: muscleSets(t, d.workouts) }));
}

// ── how good a set is ────────────────────────────────────

/** What makes one set of a lift better than another. */
export type Measure = 'weight' | 'reps' | 'assisted' | 'time' | 'distance';
export function measureOf(t: Training, exerciseId: string): Measure {
  const { logType } = t.info(exerciseId);
  if (logType === 'duration') return 'time';
  if (logType === 'distance') return 'distance';
  if (logType === 'bodyweightReps') return 'reps';
  // with no weight (or help) ever written it is compared by its reps
  if (!t.byLift.get(exerciseId)?.some((e) => e.sets.some((s) => (logType === 'assisted' ? s.kg !== undefined : s.kg)))) return 'reps';
  return logType === 'assisted' ? 'assisted' : 'weight';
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
  // help nobody wrote down is not no help
  if (measure === 'assisted' && s.kg === undefined) return 0;
  return epley(Math.max(1, body + (measure === 'assisted' ? -(s.kg ?? 0) : s.kg ?? 0)), s.reps);
}

/** the last day of the week that starts on `from` */
export const weekEnd = (from: string) => addDays(from, 6);
