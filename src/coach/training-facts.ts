/**
 * Training facts for the Coach's fact sheet: the plan for today and the next week, how each lift has moved, sessions per
 * week, and sleep. Code computes every number; the AI only explains them (Answer Bar rule 4).
 */
import { knownNights, saidNight } from '../health/sleep';
import type { Activity, AnyRecord, CustomExercise, HealthDay, Plan, Routine, Session, SetPlan, SetDone, Sleep, WorkSet, Slot } from '../engine/model';
import { openDrafts, setsOf, shownNumber, sessionDay } from '../engine/workout';
import { CATALOG_BY_ID } from '../engine/data/exercises';
import { addDays, dayKeyAt, diffDays, wallClock, weekdayOf } from '../engine/time';
import { exerciseInfo, nextSet, nextTarget, performancesByExercise, type Suggestion } from '../engine/training';
import { nextInRotation, type PlannedItem, pauseOn, weekOn, weekPlan } from '../engine/week';
import { usualMinutes, usualPractice, usualSportStart, usualStart } from '../home/usual';
import { readTraining } from '../progress/read';

export interface LiftFact {
  exercise: string;
  /** best working set of each recent session, oldest first (best = highest estimated one-rep max) */
  best: { day: string; kg: number; reps: number }[];
  /** compared over these sessions: up / flat / down by estimated one-rep max (more than 1 % either way); 'stalled' is up over the window but stuck on one best set (see isStuck): "up" would mislead (12 Nov: the Coach read it as progress) */
  status: 'baseline' | 'up' | 'flat' | 'down' | 'stalled';
  /** how many sessions in a row ended on exactly the same best set (kg × reps) */
  sameInARow: number;
  /** what the next workout asks for in its first set: the app's own target (engine/training `nextTarget`), so the Coach and the workout say the same */
  next?: { kg: number; reps: number; why?: string };
  /** A gain in another comparable working set while the best set was unchanged. */
  otherSetGain?: { kg: number; fromReps: number; toReps: number };
}
/** why the next one isn't simply one more rep, in the Coach's own words to pass on */
const NEXT_WHY: Partial<Record<Suggestion['kind'], string>> = { ease: 'lighter, back after a break', push: 'stuck, so a step heavier for fewer reps', back: 'stuck under the range, so a step lighter for more reps', 'add-weight': 'the top of the range is reached' };
const upNext = (records: AnyRecord[], id: string): string[] => {
  const one = nextSet(records, id), two = one && nextSet(records.map((r) => (r.id === one.set.id ? { ...one.set, done: { at: Number.MAX_SAFE_INTEGER } } : r)), id);
  return [one, two].flatMap((x) => (x ? [`${x.set.type === 'warmup' ? 'warm-up' : 'set'} ${shownNumber(records, x.set)} of ${exerciseInfo(x.slot.exerciseId, records).name}`] : []));
};
interface OpenWorkout {
  id: string;
  name: string;
  day: string;
  state: Session['state'];
  /** the set they are on, and the one after it */
  next: string[];
  lifts: {
    name: string;
    restSec?: number;
    sets: { ordinal: number; type: WorkSet['type']; state: 'logged' | 'skipped' | 'pending'; values?: SetPlan & Partial<Pick<SetDone, 'rir' | 'rpe'>> }[];
  }[];
}
/** one thing on one day of the plan; `time` is set in the plan, `usual` is when they usually do it */
interface PlanItem { what: string; state?: string; time?: string; usual?: string; minutes?: number }
export interface TrainingFacts {
  /** next: the lifting of the 7 days after today (the week the findings count) */
  plan: { today?: string; next: { day: string; routine: string }[]; sportDays: Record<string, string[]>; note?: string;
    /** dates in the next 7 days whose sport differs from the week's (moved, skipped or added once), and what they have */
    sportOn?: Record<string, string[]>;
    /** every day from today to the end of next week, so "next week" is visible on any weekday (1 Dec, gate o05), with all that is on
     *  it, sport too: "Tomorrow is free" was said of a wrestling day (24 Dec) */
    days: { day: string; items: PlanItem[] }[];
    /** a break from the plan, now or in the next 7 days */
    pause?: { from: string; to?: string; reason?: string };
    /** days of the last 7 they said they didn't train */
    notTrained?: string[] };
  lifts: LiftFact[];
  lastSets: { name: string; exerciseId: string; sessionId: string; day: string; start: number; unfinished?: boolean; sets: WorkSet[] }[];
  assistedLifts: { exercise: string; sets: LiftFact['best'] }[];
  openWorkouts: OpenWorkout[];
  recordedSessions: { day: string; name: string }[];
  recordedActivities: { day: string; name: string; minutes?: number; intensity?: Activity['intensity'] }[];
  sleepDiscrepancies?: { day: string; dailyHours: number; intervalHours: number }[];
  heart?: { restHr?: { day: string; value: number }; hrv?: { day: string; value: number } };
  latestSteps?: { day: string; steps: number };
  latestSleep?: { day: string; hours: number; source: string; episodes?: { time: string; hours: number }[] };
  sleepComparison?: { priorFrom: string; priorTo: string; currentFrom: string; currentTo: string; priorDays: number; priorAvgHours: number; changeHours: number };
  conflictingSleepDays: string[];
  /** finished sessions per 7-day block, oldest first, the last block ending today */
  weeks: number[];
  sleep?: { nights: number; avgHours: number; under6: number; under6Of: number; last: { day: string; hours: number } };
}

const live = <T extends AnyRecord>(rs: AnyRecord[], kind: T['kind']) => rs.filter((r): r is T => r.kind === kind && !r.deleted);
/** the same best set this many sessions in a row: the lift is stuck, whatever it did before */
export const STALLED_AFTER = 5;
/** the same best set 5 sessions in a row, or 3 once it is at the top of a rep range (12 or more reps: time to add weight) */
export const isStuck = (reps: number, sameInARow: number): boolean => sameInARow >= STALLED_AFTER || (reps >= 12 && sameInARow >= 3);
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const e1rm = (kg: number, reps: number) => kg * (1 + reps / 30);

/** which routine a day has: a break or cleared → none, an override → its routine, else the weekly plan (rotation plans: unknown) */
export function routineOn(plan: Plan, day: string): string | null | undefined {
  if (pauseOn(plan.pauses, day)) return null;
  // one put on a day whose own workout is off: it is there
  const o = plan.overrides.find((x) => x.date === day);
  if (o) return o.routineId;
  if (plan.cleared.includes(day)) return null;
  const week = weekOn(plan, day);
  return week.mode === 'weekly' ? week.weekly[weekdayOf(day)] ?? null : undefined;
}

interface SleepInterval { start: number; end: number; minutes: number; source: string; tz: string }
interface SleepDay { hours: number; source: string; episodes?: SleepInterval[] }

/** Separate naps add. Overlapping records are only combined if their durations can be reconciled. */
function sleepHours(intervals: SleepInterval[]): SleepDay | undefined {
  const ranges = [...intervals].sort((a, b) => a.start - b.start || b.end - a.end);
  let group = { ...ranges[0] };
  const episodes: SleepInterval[] = [];
  for (const next of ranges.slice(1)) {
    if (next.start >= group.end) {
      episodes.push(group);
      group = { ...next };
      continue;
    }
    if (next.start === group.start && next.end === group.end && next.minutes === group.minutes) continue;
    // When either device reports awake time within an overlapping interval, the overlap in time asleep is unknown.
    if (group.minutes !== (group.end - group.start) / 60000 || next.minutes !== (next.end - next.start) / 60000) return undefined;
    group.end = Math.max(group.end, next.end);
    group.minutes = (group.end - group.start) / 60000;
  }
  episodes.push(group);
  return { hours: episodes.reduce((sum, e) => sum + e.minutes, 0) / 60, source: [...new Set(ranges.map((r) => r.source))].join(' + '), episodes };
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;
const meanHours = (hours: number[]) => hours.reduce((sum, h) => sum + h, 0) / hours.length;

function localClock(at: number, tz: string): string {
  const { h, min } = wallClock(at, tz);
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

type TrainingWindow = { today: string; dayStart: number; now: number; tz: string };
function recoveryFacts(records: AnyRecord[], o: TrainingWindow): Pick<TrainingFacts, 'latestSteps' | 'latestSleep' | 'sleepComparison' | 'conflictingSleepDays' | 'sleepDiscrepancies' | 'heart' | 'sleep'> {
  const { today, dayStart } = o;
  const dayOf = (r: AnyRecord) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);
  const health = live<HealthDay>(records, 'healthDay').filter((h) => dayOf(h) <= today)
    .sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.updatedAt - b.updatedAt);
  const steps = health.filter((h) => h.steps !== undefined && h.steps >= 0).at(-1);
  const latestSteps = steps ? { day: dayOf(steps), steps: steps.steps! } : undefined;

  const lastReading = (key: 'restHr' | 'hrv') => {
    const row = health.filter((h) => h.at <= o.now && Number.isFinite(h[key]) && h[key]! > 0).at(-1);
    return row && { day: dayOf(row), value: row[key]! };
  };
  const restHr = lastReading('restHr'), hrv = lastReading('hrv');
  const heart = restHr || hrv ? { restHr, hrv } : undefined;
  const sleepDiscrepancies: NonNullable<TrainingFacts['sleepDiscrepancies']> = [];
  const intervals = new Map<string, SleepInterval[]>();
  const totals = new Map<string, SleepDay>();
  const addInterval = (d: string, start: number, end: number, minutes: number | undefined, source: string, tz: string) => {
    const elapsed = (end - start) / 60000;
    const asleep = minutes ?? elapsed;
    if (end > o.now || elapsed <= 0 || asleep <= 0 || asleep > elapsed || diffDays(today, d) >= 14 || d > today) return;
    const list = intervals.get(d) ?? [];
    list.push({ start, end, minutes: asleep, source, tz });
    intervals.set(d, list);
  };
  for (const s of live<Sleep>(records, 'sleep')) {
    addInterval(dayKeyAt(s.end, s.tz ?? o.tz, dayStart), s.start, s.end, s.minutes, s.source, s.tz ?? o.tz);
  }
  for (const h of health) {
    const d = dayOf(h);
    if (diffDays(today, d) >= 14) continue;
    if (saidNight(h)) continue;
    const elapsed = h.sleepStart !== undefined && h.sleepEnd !== undefined ? (h.sleepEnd - h.sleepStart) / 60000 : undefined;
    // more sleep than its times hold: the whole day, with the times of only its longest sleep (as in health/sleep.ts), so only the total is known
    if (elapsed !== undefined && !(h.sleepMin! > elapsed + 1)) addInterval(d, h.sleepStart!, h.sleepEnd!, h.sleepMin && Math.min(h.sleepMin, elapsed), 'health log', h.tz ?? o.tz);
    else if (h.sleepMin !== undefined && h.sleepMin > 0) totals.set(d, { hours: h.sleepMin / 60, source: 'health day total' });
  }
  const conflictingSleepDays: string[] = [];
  for (const [d, list] of intervals) {
    const sleepDay = sleepHours(list);
    if (!sleepDay) { totals.delete(d); conflictingSleepDays.push(d); continue; }
    // A health-day total has no intervals. Separate logs for the same day may already be included in it.
    const summary = totals.get(d);
    if (!summary) totals.set(d, sleepDay);
    else if (summary.hours * 60 + 1 < sleepDay.hours * 60) {
      // The measured periods cannot fit inside this total. Neither source can establish the daily total.
      totals.delete(d);
      sleepDiscrepancies.push({ day: d, dailyHours: oneDecimal(summary.hours), intervalHours: oneDecimal(sleepDay.hours) });
    } else totals.set(d, { ...summary, episodes: sleepDay.episodes });
  }
  // a day the person told about: their words win over the watch, by the same rule as the Health screens
  const told = new Set(health.filter((h) => saidNight(h) || h.napOwnMin).map(dayOf));
  if (told.size) for (const n of knownNights(records, { today, now: o.now, tz: o.tz }, 13).nights) if (told.has(n.day)) totals.set(n.day, { hours: n.minutes / 60, source: n.own ? 'told by the person' : 'measured, with a nap they told' });
  const open = (d: string) => !(told.has(d) && totals.has(d)), conflicts = conflictingSleepDays.filter(open), gaps = sleepDiscrepancies.filter((x) => open(x.day));
  const currentFrom = addDays(today, -6);
  const recent = [...totals].filter(([d]) => d >= currentFrom);
  const nights = recent.map(([, s]) => s.hours);
  const prior = [...totals].filter(([d]) => d < currentFrom).map(([, s]) => s.hours);
  const lastDay = recent.map(([d]) => d).sort().at(-1);
  const last = lastDay ? totals.get(lastDay) : undefined;
  const episodes = last?.episodes?.map((e) => ({
    time: `${localClock(e.start, e.tz)}–${localClock(e.end, e.tz)}`, hours: oneDecimal(e.minutes / 60),
  }));
  const latestSleep = lastDay && last ? { day: lastDay, hours: oneDecimal(last.hours), source: last.source, ...(episodes ? { episodes } : {}) } : undefined;
  const sleep = nights.length >= 3 && latestSleep
    ? { nights: nights.length, avgHours: oneDecimal(meanHours(nights)), under6: nights.filter((h) => h < 6).length, under6Of: nights.length, last: { day: latestSleep.day, hours: latestSleep.hours } }
    : undefined;

  const sleepComparison = sleep && prior.length >= 3 ? {
    priorFrom: addDays(today, -13), priorTo: addDays(today, -7), currentFrom, currentTo: today, priorDays: prior.length,
    priorAvgHours: oneDecimal(meanHours(prior)), changeHours: oneDecimal(meanHours(nights) - meanHours(prior)),
  } : undefined;
  return { conflictingSleepDays: conflicts, ...(gaps.length ? { sleepDiscrepancies: gaps } : {}), ...(heart ? { heart } : {}), ...(sleepComparison ? { sleepComparison } : {}), ...(latestSteps ? { latestSteps } : {}), ...(latestSleep ? { latestSleep } : {}), ...(sleep ? { sleep } : {}) };
}

interface WorkingSet { kg: number; reps: number; slotOrder: number; setOrder: number }

/** A repeated best set warrants a closer look at the rest of the same exercise. Compare matching positions and loads. */
function otherSetGain(earliest: WorkingSet[], latest: WorkingSet[]): LiftFact['otherSetGain'] {
  if (latest.length < 2 || latest.length !== earliest.length) return undefined;
  const byPosition = (a: WorkingSet, b: WorkingSet) => a.slotOrder - b.slotOrder || a.setOrder - b.setOrder;
  const before = earliest.sort(byPosition), after = latest.sort(byPosition);
  if (!after.every((w, i) => w.kg === before[i].kg && w.reps >= before[i].reps && w.setOrder === before[i].setOrder)) return undefined;
  const i = after.findIndex((w, i) => w.reps > before[i].reps);
  return i === -1 ? undefined : { kg: after[i].kg, fromReps: before[i].reps, toReps: after[i].reps };
}

const ITEM_STATE: Partial<Record<PlannedItem['state'], string>> = { now: 'open now', done: 'done', instead: 'another workout was done instead', off: 'they said they didn\'t' };
const itemLine = (i: PlanItem) => [`${i.what}${i.state ? ` (${i.state})` : ''}`, i.time ?? (i.usual && `usually ${i.usual}`), i.minutes && `about ${i.minutes} min`].filter(Boolean).join(', ');

export function trainingFacts(records: AnyRecord[], o: TrainingWindow): TrainingFacts {
  const { today, dayStart } = o;
  const dayOf = (r: AnyRecord) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);

  // ── plan ──
  const routines = new Map(live<Routine>(records, 'routine').map((r) => [r.id, r.name]));
  const plan = live<Plan>(records, 'plan')[0];
  const out: TrainingFacts['plan'] = { next: [], sportDays: {}, days: [] };
  // to the Sunday that ends next week (weeks start on Monday): 7 more days from a Sunday, 13 from a Monday
  const days = weekPlan(records, today, today, ((7 - weekdayOf(today)) % 7) + 8);
  // a rotation's next one has no date: the note has it
  for (const [n, { day, items }] of days.entries()) for (const i of items) if (i.routine && i.from !== 'rotation') {
    if (!n) out.today = [out.today, i.routine.name].filter(Boolean).join(' and ');
    else if (n <= 7) out.next.push({ day: `${day} (${DAYS[weekdayOf(day)]})`, routine: i.routine.name });
  }
  const t = readTraining(records, { now: o.now, tz: o.tz }), clock = (min?: number) => (min === undefined ? undefined : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`), start = clock(usualStart(t));
  out.days = days.map(({ day, items }) => ({ day, items: items.filter((i) => i.from !== 'rotation').map((i): PlanItem => {
    const usual = i.time ? undefined : i.sport ? clock(usualSportStart(t, i.sport)) : start, minutes = i.sport ? usualPractice(t, i.sport) : usualMinutes(t, i.routine!.id), state = ITEM_STATE[i.state];
    return { what: i.sport ? i.sport : i.routine!.name, ...(state ? { state } : {}), ...(i.time ? { time: i.time } : {}), ...(usual ? { usual } : {}), ...(minutes ? { minutes } : {}) };
  }) }));
  if (plan) {
    if (plan.mode === 'rotation') out.note = `rotation plan: ${plan.rotation.order.flatMap((id) => routines.get(id) ?? []).join(' → ')}, ${plan.rotation.perWeek} a week; next is ${nextInRotation(records)?.name ?? 'unknown'}`;
    for (const [wd, types] of Object.entries(plan.activities)) if (types.length) out.sportDays[DAYS[Number(wd)]] = types;
    // what differs from the week on its date: a sport moved, skipped or added once
    for (const { day, items, pause } of days) {
      out.pause ??= pause;
      const sports = items.flatMap((i) => (i.sport ? [i.sport] : [])), usual = plan.activities[weekdayOf(day)] ?? [];
      if ([...sports].sort().join() !== [...usual].sort().join()) (out.sportOn ??= {})[day] = sports;
    }
    const said = plan.notTrained?.filter((d) => d <= today && diffDays(today, d) < 7);
    if (said?.length) out.notTrained = said;
  }

  // ── lifts ──
  const sessions = live<Session>(records, 'session').filter((s) => s.state === 'finished');
  const recent = new Map(sessions.filter((s) => { const d = sessionDay(s, dayStart); return d <= today && diffDays(today, d) < 56; }).map((s) => [s.id, sessionDay(s, dayStart)]));
  // two sessions on one day are ordered by when they started, never by record order (Codex, PR #81)
  const startOf = new Map(sessions.map((s) => [s.id, s.startedAt ?? s.at]));
  const slots = new Map(live<Slot>(records, 'slot').map((s) => [s.id, s]));
  // a deleted exercise of their own keeps its name in the workouts it was done in
  const custom = new Map(records.filter((r): r is CustomExercise => r.kind === 'exercise').map((e) => [e.id, e.name]));
  // The workout page may leave more than one draft open. Give each its date and state, without choosing one for the athlete.
  const openWorkouts = openDrafts(records).filter((s) => (s.startedAt ?? s.at) <= o.now).map((s) => ({
    id: s.id, name: s.name, day: sessionDay(s, dayStart), state: s.state, next: upNext(records, s.id),
    lifts: setsOf(records, s.id).map(({ slot, sets }) => ({
      name: custom.get(slot.exerciseId) ?? CATALOG_BY_ID.get(slot.exerciseId)?.name ?? slot.exerciseId,
      restSec: slot.restSec,
      sets: sets.map((set) => ({
        ordinal: shownNumber(records, set), type: set.type,
        state: set.done ? 'logged' as const : set.skipped ? 'skipped' as const : 'pending' as const,
        values: set.done ?? (set.skipped ? undefined : set.planned),
      })),
    })),
  }));
  const recordedSessions = sessions.flatMap((s) => {
    const day = recent.get(s.id);
    return day && diffDays(today, day) < 7 ? [{ day, name: s.name }] : [];
  }).sort((a, b) => a.day.localeCompare(b.day));
  // an assisted lift records the help, so less weight is harder: the loaded-lift formula would read progress as a drop.
  // Compare assistance only at the same reps. Its history stays separate from loaded-lift findings.
  const assisted = new Set([...CATALOG_BY_ID.values()].filter((x) => x.logType === 'assisted').map((x) => x.id)
    .concat(live<CustomExercise>(records, 'exercise').filter((e) => e.logType === 'assisted').map((e) => e.id)));
  const lastSets = new Map<string, TrainingFacts['lastSets'][number]>();
  const closed = new Map(live<Session>(records, 'session').filter((s) => (s.state === 'finished' || s.state === 'abandoned') && (s.endedAt ?? s.startedAt ?? s.at) <= o.now).map((s) => [s.id, s]));
  const perExercise = new Map<string, Map<string, { day: string; kg: number; reps: number; t: number; working: WorkingSet[] }>>();
  for (const set of live<WorkSet>(records, 'set')) {
    if (!set.done || set.skipped || set.done.at > o.now) continue;
    const slot = slots.get(set.slotId);
    if (!slot || slot.sessionId !== set.sessionId) continue;
    const ex = slot.exerciseId;
    const session = closed.get(set.sessionId);
    if (session) {
      const current = lastSets.get(ex);
      const start = session.startedAt ?? session.at;
      if (!current || start > current.start || (start === current.start && session.id > current.sessionId)) {
        lastSets.set(ex, { name: custom.get(ex) ?? CATALOG_BY_ID.get(ex)?.name ?? ex, exerciseId: ex, sessionId: session.id, start, day: sessionDay(session, dayStart), ...(session.state === 'abandoned' ? { unfinished: true } : {}), sets: [set] });
      } else if (session.id === current.sessionId) current.sets.push(set);
    }
    const day = recent.get(set.sessionId);
    const kg = set.done.kg, reps = set.done.reps;
    if (!day || set.type !== 'working' || kg === undefined || !reps || (kg <= 0 && !assisted.has(ex))) continue;
    const bySession = perExercise.get(ex) ?? new Map();
    const cur = bySession.get(set.sessionId) ?? { day, kg, reps, t: startOf.get(set.sessionId) ?? 0, working: [] };
    const better = assisted.has(ex)
      ? reps > cur.reps || (reps === cur.reps && kg < cur.kg)
      : e1rm(kg, reps) > e1rm(cur.kg, cur.reps);
    if (better) { cur.kg = kg; cur.reps = reps; }
    cur.working.push({ kg, reps, slotOrder: slot.order, setOrder: set.order });
    bySession.set(set.sessionId, cur);
    perExercise.set(ex, bySession);
  }
  const lifts: LiftFact[] = [], idOf = new Map<LiftFact, string>();
  const assistedLifts: TrainingFacts['assistedLifts'] = [];
  for (const [ex, bySession] of perExercise) {
    const ordered = [...bySession.values()].sort((a, b) => a.day.localeCompare(b.day) || a.t - b.t).slice(-6);
    const best = ordered.map(({ day, kg, reps }) => ({ day, kg, reps }));
    const exercise = CATALOG_BY_ID.get(ex)?.name ?? custom.get(ex) ?? ex;
    if (assisted.has(ex)) { assistedLifts.push({ exercise, sets: best }); continue; }
    if (best.length === 1) { lifts.push({ exercise, best, status: 'baseline', sameInARow: 1 }); continue; }
    const first = e1rm(best[0].kg, best[0].reps), last = e1rm(best.at(-1)!.kg, best.at(-1)!.reps);
    let sameInARow = 1;
    for (let i = best.length - 2; i >= 0 && best[i].kg === best.at(-1)!.kg && best[i].reps === best.at(-1)!.reps; i--) sameInARow++;
    const gain = sameInARow >= 2 ? otherSetGain(ordered[ordered.length - sameInARow].working, ordered.at(-1)!.working) : undefined;
    const status: LiftFact['status'] = gain ? 'up' : last > first * 1.01 ? (isStuck(best.at(-1)!.reps, sameInARow) ? 'stalled' : 'up') : last < first * 0.99 ? 'down' : 'flat';
    const lift: LiftFact = { exercise, best, status, sameInARow, ...(gain ? { otherSetGain: gain } : {}) };
    lifts.push(lift);
    idOf.set(lift, ex);
  }
  assistedLifts.sort((a, b) => b.sets.at(-1)!.day.localeCompare(a.sets.at(-1)!.day) || a.exercise.localeCompare(b.exercise));
  const past = performancesByExercise(records, [...idOf.values()]);
  for (const [l, id] of idOf) {
    const history = (past.get(id) ?? []).filter((p) => sessionDay(p.session, dayStart) <= today);
    const target = nextTarget({ records, x: exerciseInfo(id, records), past: history, lastRoutineId: history[0]?.session.routineId, now: o.now }), aim = target.sets[0];
    if (aim?.kg !== undefined && aim.reps !== undefined) l.next = { kg: aim.kg, reps: aim.reps, ...(NEXT_WHY[target.kind] ? { why: NEXT_WHY[target.kind] } : {}) };
  }
  // what he starts his workouts with (first or second, more than once) always has a place; the rest fill up by how often they are done
  const orders = new Map<string, Set<number>>();
  for (const bySession of perExercise.values()) for (const [id, x] of bySession) orders.set(id, (orders.get(id) ?? new Set()).add(x.working[0].slotOrder));
  const early = (id: string, order: number) => [...orders.get(id)!].filter((n) => n < order).length < 2;
  const main = new Set([...idOf].filter(([, ex]) => [...perExercise.get(ex)!].filter(([id, x]) => early(id, x.working[0].slotOrder)).length > 1).map(([l]) => l));
  const often = (a: LiftFact, b: LiftFact) => b.best.length - a.best.length || a.exercise.localeCompare(b.exercise);
  const shown = lifts.sort((a, b) => Number(main.has(b)) - Number(main.has(a)) || often(a, b)).slice(0, LIFTS_SHOWN).sort(often);

  // ── sessions per week ──
  const weeks = [0, 0, 0, 0];
  for (const d of recent.values()) { const back = Math.floor(diffDays(today, d) / 7); if (back < 4) weeks[3 - back]++; }

  const recordedActivities = live<Activity>(records, 'activity').filter((a) => {
    const d = dayOf(a);
    return d <= today && diffDays(today, d) < 7 && (a.startAt ?? a.at) <= o.now;
  }).map((a) => ({ day: dayOf(a), name: a.name ?? a.type, minutes: a.durationSec === undefined ? undefined : Math.round(a.durationSec / 6) / 10, intensity: a.intensity }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const history = [...lastSets.values()].sort((a, b) => b.start - a.start || b.sessionId.localeCompare(a.sessionId));
  for (const h of history) h.sets.sort((a, b) => (slots.get(a.slotId)!.order - slots.get(b.slotId)!.order) || a.order - b.order);
  return { plan: out, lastSets: history, lifts: shown, assistedLifts: assistedLifts.slice(0, 8), weeks, openWorkouts,
    recordedSessions, recordedActivities, ...recoveryFacts(records, o) };

}

const SET_FIELDS = [
  ['kg', 'kg'], ['reps', 'reps'], ['repMin', 'min reps'], ['repMax', 'max reps'],
  ['durationSec', 's'], ['distanceM', 'm'], ['rir', 'RIR'], ['rpe', 'RPE'],
] as const;

// Keep pathological imported workouts bounded while preserving every performed set in ordinary sessions.
const SETS_PER_LIFT = 64;
const LIFTS_PER_REQUEST = 12;
/** about three gym days. Counting sessions alone left out his bench: 14 other lifts were done more often (Omar's own log, 24 Dec) */
const LIFTS_SHOWN = 14;
const historyWords = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Only one performed workout per exercise. Read named lifts on demand, or the latest completed workout for a general review. */
function requestedSetHistory(t: TrainingFacts, question?: string): TrainingFacts['lastSets'] {
  if (!t.lastSets.length) return [];
  const words = new Set(historyWords(question ?? ''));
  const named = t.lastSets.filter((h) => {
    const exercise = CATALOG_BY_ID.get(h.exerciseId);
    const terms = [h.name, exercise?.nameDa ?? '', ...(exercise?.aka ?? [])].flatMap(historyWords);
    return terms.some((w) => w.length >= 3 && !['med', 'the', 'with', 'and', 'barbell', 'dumbbell', 'machine', 'cable'].includes(w) && words.has(w));
  });
  if (named.length) return named;
  if (question && !/(?:last|next|review|seneste|sidste|næste|gik).*(?:session|workout|set|pas|sæt|træning)|(?:session|workout|set|pas|sæt|træning).*(?:go|went|sidst|gik)/iu.test(question)) return [];
  return t.lastSets.filter((h) => h.sessionId === t.lastSets[0].sessionId);
}

/** the training block of the rendered fact sheet */
const asksHeart = (question = '') => /heart|pulse|puls|hrv|rhr|bpm|recovery|readiness|restitution|hvilepuls|hjerte/iu.test(question);

export function renderTraining(t: TrainingFacts, question?: string): string[] {
  const out: string[] = [];
  // each day with its name, its workout and its sport, so what is on it is read and never pieced together
  const [now, ...ahead] = t.plan.days, on = (items: PlanItem[]) => items.map(itemLine).join('; ') || (t.plan.note ? 'open, see the rotation' : 'nothing');
  out.push(`PLAN: today ${on(now.items)}`);
  if (t.plan.pause) out.push(`- on a break from the plan${t.plan.pause.reason ? ` (${t.plan.pause.reason})` : ''}: ${t.plan.pause.from} to ${t.plan.pause.to ?? 'when they say they are back'}; nothing is planned in it and nothing in it was missed`);
  if (t.plan.note) out.push(`- ${t.plan.note}`);
  const sport = Object.entries(t.plan.sportDays), any = sport.length > 0 || t.plan.days.some((d) => d.items.length);
  if (any) for (const [n, d] of ahead.slice(0, 7).entries()) out.push(`- ${n ? '' : 'tomorrow, '}${DAYS[weekdayOf(d.day)]} ${d.day}: ${on(d.items)}`);
  const later = ahead.slice(7).filter((d) => d.items.length);
  if (later.length) out.push(`- later, to the end of next week: ${later.map((d) => `${DAYS[weekdayOf(d.day)]} ${d.day} ${d.items.map((i) => i.what).join(' and ')}`).join(', ')}`);
  if (sport.length) out.push(`- sport days: ${sport.map(([d, ts]) => `${d} ${ts.join('+')}`).join(', ')}`);
  if (t.plan.notTrained) out.push(`- said they did not train on: ${t.plan.notTrained.join(', ')}`);
  out.push(`FINISHED SESSIONS LOGGED PER WEEK (oldest first): ${t.weeks.join(', ')}. A blank date means training is unknown. Use what the person reports; ask only when the answer changes the advice.`);
  if (t.recordedSessions.length) out.push('- finished sessions logged in the last 7 days: ' + t.recordedSessions.map((s) => `${s.day} ${s.name}`).join(', '));
  for (const w of t.openWorkouts) {
    out.push(`OPEN WORKOUT: ${w.name}, started ${w.day}, recorded state ${w.state}, session id ${w.id}`);
    for (const lift of w.lifts) {
      const sets = lift.sets.map((set) => {
        const detail = SET_FIELDS.flatMap(([field, unit]) => {
          const value = set.values?.[field];
          return value === undefined ? [] : [`${value} ${unit}`];
        });
        return `#${set.ordinal} ${set.type} ${set.state}${detail.length ? ' (' + detail.join(', ') + ')' : ''}`;
      });
      out.push(`- ${lift.name}${lift.restSec === undefined ? '' : `, planned rest ${lift.restSec} s`}: ${sets.join('; ') || 'no sets recorded'}`);
    }
    if (w.next.length) out.push(`- they are on ${w.next[0]}: a set they tell you now is that one, and what comes next is ${w.next[1] ?? 'the end of the workout'}`);
  }
  if (t.lifts.length) {
    out.push('LIFTS (best working set per session, oldest first):');
    for (const l of t.lifts) out.push(`- ${l.exercise}: ${l.best.map((b) => `${b.kg}×${b.reps} (${b.day})`).join(', ')}; ${l.status}${l.sameInARow >= 3 ? `; same best set ${l.sameInARow} sessions in a row` : ''}${l.otherSetGain ? `; another working set improved at ${l.otherSetGain.kg} kg from ${l.otherSetGain.fromReps} to ${l.otherSetGain.toReps} reps` : ''}${l.next ? `; next ${l.next.kg} kg × ${l.next.reps}${l.next.why ? ` (${l.next.why})` : ''}` : ''}`);
  }
  const history = requestedSetHistory(t, question);
  if (history.length > LIFTS_PER_REQUEST) out.push(`Last set details for the most recent ${LIFTS_PER_REQUEST} matching lifts are shown; other lifts are omitted.`);
  for (const h of history.slice(0, LIFTS_PER_REQUEST)) {
    const sets = h.sets.slice(0, SETS_PER_LIFT).map((set) => {
      const d = set.done!;
      const values = SET_FIELDS.flatMap(([field, unit]) => {
        if (field === 'repMin' || field === 'repMax') return [];
        const value = d[field];
        return value === undefined ? [] : [`${value} ${unit}`];
      });
      return `${set.type === 'warmup' ? 'warm-up ' : ''}${values.join(' ') || 'logged, details unknown'}`;
    });
    const kind = CATALOG_BY_ID.get(h.exerciseId)?.logType === 'assisted' ? ' (kg of assistance)' : '';
    out.push(`LAST LOGGED SETS: ${h.name}${kind} on ${h.day}${h.unfinished ? ' (unfinished workout)' : ''}, ${h.sets.length} performed in workout order${h.sets.length > SETS_PER_LIFT ? ` (first ${SETS_PER_LIFT} shown)` : ''}: ${sets.join(' / ')}.`);
  }
  if (t.assistedLifts.length) {
    out.push('ASSISTED LIFTS (most reps per logged session, least assistance at equal reps; compare at the same reps):');
    for (const l of t.assistedLifts) out.push(`- ${l.exercise}: ${l.sets.map((b) => `${b.day}, ${b.reps} reps with ${b.kg} kg assistance`).join('; ')}. Less assistance at the same reps is progress on this exercise.`);
  }
  if (t.recordedActivities.length) out.push('- logged activities: ' + t.recordedActivities.map((a) => `${a.day} ${a.name}${a.minutes === undefined ? ', length not logged' : ` ${a.minutes} min`}${a.intensity ? `, recorded intensity ${['easy', 'hard', 'max'][a.intensity - 1]}` : ''}`).join('; '));
  if (t.latestSteps) out.push(`STEP RECORD: ${t.latestSteps.steps} as logged on ${t.latestSteps.day}; wear time unknown.`);
  if (asksHeart(question)) {
    if (t.heart?.restHr) out.push(`Last recorded resting heart rate: ${t.heart.restHr.value} bpm on ${t.heart.restHr.day}.`);
    if (t.heart?.hrv) out.push(`Last recorded HRV: ${t.heart.hrv.value} ms on ${t.heart.hrv.day}. Measurement method and individual baseline unknown.`);
  }
  for (const conflict of t.sleepDiscrepancies ?? []) out.push(`Conflicting sleep data on ${conflict.day}: timed periods record ${conflict.intervalHours} h, daily summary reports ${conflict.dailyHours} h. Daily total unknown; excluded from averages.`);
  if (t.latestSleep) {
    const s = t.latestSleep;
    const intervals = s.episodes?.map((e) => `${e.time} (${e.hours} h)`).join(' + ');
    out.push(`LATEST LOGGED SLEEP DAY: ${s.day} total ${s.hours} h (${s.source}). ${intervals ? 'Separate sleep periods in local time: ' + intervals + '.' : 'Time of day is unknown.'}`);
  }
  if (t.conflictingSleepDays.length) out.push(`Conflicting overlapping sleep records on ${t.conflictingSleepDays.join(', ')}; hours unknown for those dates.`);
  if (t.sleep) out.push(`SLEEP (last 7 days, including naps): ${t.sleep.avgHours} h per logged day on average, under 6 h on ${t.sleep.under6} of ${t.sleep.nights} logged days.`);
  if (t.sleepComparison && t.sleep) {
    const c = t.sleepComparison;
    out.push(`SLEEP COMPARISON (duration, includes naps): ${c.priorFrom} to ${c.priorTo}, ${c.priorDays}/7 days logged, average ${c.priorAvgHours} h. ${c.currentFrom} to ${c.currentTo}, ${t.sleep.nights}/7 days logged, average ${t.sleep.avgHours} h. Change in logged average: ${c.changeHours} h. Unlogged dates are unknown; sleep quality is self-reported.`);
  }
  return out;
}

/** every number in the training block, for the invented-number check */
export function trainingNumbers(t: TrainingFacts, question?: string): number[] {
  const out = [...t.weeks];
  for (const d of t.plan.days) for (const i of d.items) out.push(...(i.time ?? i.usual ?? '').split(':').filter(Boolean).map(Number), ...(i.minutes ? [i.minutes] : []));
  for (const w of t.openWorkouts) for (const lift of w.lifts) {
    if (lift.restSec !== undefined) out.push(lift.restSec);
    for (const set of lift.sets) {
      out.push(set.ordinal);
      for (const [field] of SET_FIELDS) {
        const value = set.values?.[field];
        if (value !== undefined) out.push(value);
      }
    }
  }
  for (const l of t.lifts) {
    out.push(l.sameInARow, l.best.length);
    for (const b of l.best) out.push(b.kg, b.reps);
    if (l.otherSetGain) out.push(l.otherSetGain.kg, l.otherSetGain.fromReps, l.otherSetGain.toReps);
    if (l.next) out.push(l.next.kg, l.next.reps);
  }
  for (const h of requestedSetHistory(t, question).slice(0, LIFTS_PER_REQUEST)) {
    out.push(h.sets.length);
    for (const set of h.sets.slice(0, SETS_PER_LIFT)) for (const [field] of SET_FIELDS) {
      if (field !== 'repMin' && field !== 'repMax' && set.done?.[field] !== undefined) out.push(set.done[field]);
    }
  }
  for (const lift of t.assistedLifts) for (const set of lift.sets) out.push(set.kg, set.reps);
  for (const a of t.recordedActivities) if (a.minutes !== undefined) out.push(a.minutes);
  if (t.latestSteps) out.push(t.latestSteps.steps);
  if (asksHeart(question)) for (const reading of [t.heart?.restHr, t.heart?.hrv]) { if (reading) out.push(reading.value); }
  for (const conflict of t.sleepDiscrepancies ?? []) out.push(conflict.dailyHours, conflict.intervalHours);
  if (t.latestSleep) out.push(t.latestSleep.hours, ...(t.latestSleep.episodes ?? []).map((e) => e.hours));
  if (t.sleepComparison) out.push(t.sleepComparison.priorDays, t.sleepComparison.priorAvgHours, t.sleepComparison.changeHours);
  if (t.sleep) out.push(t.sleep.nights, t.sleep.avgHours, t.sleep.under6, t.sleep.under6Of, t.sleep.last.hours);
  return out;
}
