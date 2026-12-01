/**
 * What the app shows, worked out from the person's own records (never made up): today's plan with each set's weight,
 * what was done last time, each lift's best, the race against the last time this routine was done, and the three numbers
 * on Today (sleep, protein, weight). Pure functions of the records and the clock, so they are tested without a screen
 * (tests/app/day.test.ts). The screen (main.js) only draws what these return.
 */
import type { AnyRecord, Bodyweight, CustomExercise, Equipment, FoodLog, HealthDay, Plan, Routine, RoutineItem, Session, Settings, Sleep, Slot, WorkSet } from '../engine/model';
import { CATALOG_BY_ID } from '../engine/data/exercises';
import { addDays, dayKeyAt, diffDays } from '../engine/time';
import { routineOn } from '../coach/training-facts';

export type Lang = 'en' | 'da';
/** one set as the screen holds it: the weight and reps to do, and the same set last time (null when there was none) */
export interface PlanSet { kg: number; reps: number; last: { kg: number; reps: number } | null }
export interface Lift {
  exerciseId: string;
  name: { en: string; da: string };
  /** barbell lifts show the plates to load; the bar weighs 20 kg */
  barbell: boolean;
  /** an assisted lift records the help, so less weight is harder: it moves on by taking help away, and has no best */
  assisted: boolean;
  /** the smallest jump this person has used on this lift (2.5 kg when unknown) */
  step: number;
  /** the lightest the weight can go: the empty bar for a barbell, otherwise 0 */
  min: number;
  restSec: number;
  repMin: number;
  repMax: number;
  /** best working set ever (highest estimated one-rep max), null before the first */
  best: { kg: number; reps: number } | null;
  sets: PlanSet[];
  /** weight went up today because every set reached the top of the rep range last time */
  progressed: boolean;
}
/** the last finished session of the same routine, for the race and the finish */
export interface LastTime {
  day: string;
  /** seconds from its start to each working set it logged, in order */
  setEnds: number[];
  totalSec: number;
  volume: number;
  sets: number;
}
export interface DayPlan { routineId: string | null; name: string; lifts: Lift[]; last: LastTime | null }
export interface DoneSession {
  id: string; name: string; volume: number; mins: number;
  /** sets that beat the best before them (the lift's earlier sessions, then this session's own sets so far) */
  bests: number;
  sets: { exerciseId: string; kg: number; reps: number; best: boolean }[];
}
export interface Today {
  day: string;
  /** what today is: a plan to do, a rest day with the next session, nothing planned at all, or done */
  mode: 'planned' | 'rest' | 'none';
  plan: DayPlan | null;
  /** the next planned session after today, for a rest day */
  next: { day: string; plan: DayPlan } | null;
  done: DoneSession | null;
  routines: { id: string; name: string; today: boolean }[];
}

export const e1 = (kg: number, reps: number) => kg * (1 + reps / 30);
const live = <T extends AnyRecord>(rs: AnyRecord[], kind: T['kind']) => rs.filter((r): r is T => r.kind === kind && !r.deleted);
const round = (n: number) => Math.round(n * 100) / 100;

export function settingsOf(records: AnyRecord[]): Settings | undefined { return live<Settings>(records, 'settings')[0]; }
export function todayKey(records: AnyRecord[], now: number, tz: string) { return dayKeyAt(now, tz, settingsOf(records)?.dayStartHour ?? 0); }

export function exerciseName(records: AnyRecord[], id: string): { en: string; da: string } {
  const c = CATALOG_BY_ID.get(id);
  if (c) return { en: c.name, da: c.nameDa ?? c.name };
  const x = live<CustomExercise>(records, 'exercise').find((e) => e.id === id);
  const n = x?.name ?? id.replace(/^old:exercise:/, '').replace(/[-_]/g, ' ');
  return { en: n, da: x?.nameDa ?? n };
}
function equipmentOf(records: AnyRecord[], id: string): Equipment | undefined {
  return CATALOG_BY_ID.get(id)?.equipment[0] ?? live<CustomExercise>(records, 'exercise').find((e) => e.id === id)?.equipment[0];
}
const logTypeOf = (records: AnyRecord[], id: string) => CATALOG_BY_ID.get(id)?.logType ?? live<CustomExercise>(records, 'exercise').find((e) => e.id === id)?.logType;
const isAssisted = (records: AnyRecord[], id: string) => logTypeOf(records, id) === 'assisted';
/** the workout logs weight and reps; a timed or distance exercise (a plank, a row for metres) waits until it can be logged as one */
const isTimedOrDistance = (records: AnyRecord[], i: RoutineItem) => !!i.targetDurationSec || !!i.targetDistanceM || ['duration', 'distance'].includes(logTypeOf(records, i.exerciseId) ?? '');

/** every finished session's working sets of one exercise, newest session first (only sessions started before `before`) */
function history(records: AnyRecord[], exerciseId: string, before = Infinity) {
  const sessions = new Map(live<Session>(records, 'session').filter((s) => s.state === 'finished' && (s.startedAt ?? s.at) < before).map((s) => [s.id, s]));
  const slots = new Map(live<Slot>(records, 'slot').filter((s) => s.exerciseId === exerciseId && sessions.has(s.sessionId)).map((s) => [s.id, s]));
  const by = new Map<string, { at: number; sets: { kg: number; reps: number; order: number }[] }>();
  for (const x of live<WorkSet>(records, 'set')) {
    const slot = slots.get(x.slotId);
    if (!slot || x.type !== 'working' || x.skipped || !x.done || !x.done.reps) continue;
    const s = sessions.get(slot.sessionId)!;
    const e = by.get(s.id) ?? { at: s.startedAt ?? s.at, sets: [] };
    e.sets.push({ kg: x.done.kg ?? 0, reps: x.done.reps, order: slot.order * 1000 + x.order });
    by.set(s.id, e);
  }
  return [...by.values()].sort((a, b) => b.at - a.at).map((e) => e.sets.sort((a, b) => a.order - b.order).map(({ kg, reps }) => ({ kg, reps })));
}

/** One lift for today: each set's weight from last time, plus one step when every set reached the top of the range. */
export function buildLift(records: AnyRecord[], exerciseId: string, item: Pick<RoutineItem, 'workingSets' | 'repMin' | 'repMax' | 'restSec'>): Lift {
  const past = history(records, exerciseId);
  const all = past.flat();
  const assisted = isAssisted(records, exerciseId);
  const best = assisted ? null : all.reduce<{ kg: number; reps: number } | null>((b, s) => (s.kg > 0 && (!b || e1(s.kg, s.reps) > e1(b.kg, b.reps)) ? s : b), null);
  const barbell = equipmentOf(records, exerciseId) === 'barbell';
  const kgs = [...new Set(all.map((s) => s.kg).filter((k) => k > 0))].sort((a, b) => a - b);
  const gaps = kgs.slice(1).map((k, i) => round(k - kgs[i])).filter((g) => g >= 1 && g <= 5);
  const step = gaps.length ? Math.min(...gaps) : 2.5;
  const min = barbell ? 20 : 0;
  const last = past[0] ?? [];
  const n = Math.max(1, item.workingSets || last.length || 3);
  const progressed = last.length > 0 && last.length >= n && last.every((s) => s.reps >= item.repMax) && last.some((s) => s.kg > 0);
  const sets: PlanSet[] = [];
  for (let j = 0; j < n; j++) {
    const ref = last[j] ?? last.at(-1) ?? null;
    const lastSet = last[j] ? { kg: last[j].kg, reps: last[j].reps } : null;
    if (!ref) { sets.push({ kg: min, reps: item.repMin || 8, last: null }); continue; }
    sets.push(progressed ? { kg: assisted ? Math.max(0, round(ref.kg - step)) : round(ref.kg + step), reps: item.repMin || ref.reps, last: lastSet } : { kg: ref.kg, reps: ref.reps, last: lastSet });
  }
  return { exerciseId, name: exerciseName(records, exerciseId), barbell, assisted, step, min, restSec: item.restSec || 120, repMin: item.repMin, repMax: item.repMax, best, sets, progressed };
}

/** the last finished session of a routine (or with the same name): when each set was logged, how long, how much */
export function lastTime(records: AnyRecord[], routine: { id?: string | null; name: string }, tz: string, before = Infinity): LastTime | null {
  const s = live<Session>(records, 'session')
    .filter((x) => x.state === 'finished' && (x.startedAt ?? x.at) < before && (routine.id ? x.routineId === routine.id : x.name === routine.name))
    .sort((a, b) => (b.startedAt ?? b.at) - (a.startedAt ?? a.at))[0];
  if (!s) return null;
  const start = s.startedAt ?? s.at;
  const slotIds = new Set(live<Slot>(records, 'slot').filter((x) => x.sessionId === s.id).map((x) => x.id));
  const done = live<WorkSet>(records, 'set').filter((x) => slotIds.has(x.slotId) && x.type === 'working' && x.done && !x.skipped);
  const ends = done.map((x) => (x.done!.at - start) / 1000).filter((t) => t > 0).sort((a, b) => a - b);
  const totalSec = s.endedAt ? (s.endedAt - start) / 1000 - (s.pausedMs ?? 0) / 1000 : ends.at(-1) ?? 0;
  const volume = done.reduce((t, x) => t + (x.done!.kg ?? 0) * (x.done!.reps ?? 0), 0);
  // a session typed in afterwards has no real set times (none, or every set stamped with the session's end); the race
  // needs them, so it is only used when every set has its own time, one after the other
  const timed = ends.length === done.length && ends.length > 1 && ends.every((t, i) => i === 0 || t > ends[i - 1]) && totalSec > 0 && ends.at(-1)! <= totalSec + 60;
  return { day: dayKeyAt(start, s.tz || tz), setEnds: timed ? ends : [], totalSec: timed ? totalSec : 0, volume, sets: done.length };
}

export function planFor(records: AnyRecord[], routine: Routine, tz: string): DayPlan {
  const lifts = routine.items.filter((i) => !isTimedOrDistance(records, i)).map((i) => buildLift(records, i.exerciseId, i));
  return { routineId: routine.id, name: routine.name, lifts, last: lastTime(records, routine, tz) };
}

/** A workout left open (the app was closed): the screen's own sets on top of each lift's history. */
export interface Flag { li: number; si: number; prev: { kg: number; reps: number } }
/** A workout left open, rebuilt: the plan, what was logged, and the bests already set in it (replayed in order against the
 * bests before it, the same rule as logging a set), so a resumed workout neither forgets a best nor celebrates it twice. */
export function planFromDraft(records: AnyRecord[], d: { session: Session; snap: { name: string; lifts: { exerciseId: string; restSec: number; sets: { kg: number; reps: number; done: boolean }[] }[] } }, tz: string): { plan: DayPlan; logs: ([number, number] | undefined)[][]; flags: Flag[] } {
  const lifts = d.snap.lifts.map((l) => {
    const base = buildLift(records, l.exerciseId, { workingSets: l.sets.length, repMin: 0, repMax: 99, restSec: l.restSec });
    base.sets = l.sets.map((s, j) => ({ kg: s.kg, reps: s.reps, last: base.sets[j]?.last ?? null }));
    base.progressed = false;
    return base;
  });
  const logs = d.snap.lifts.map((l) => l.sets.map((s) => (s.done ? [s.kg, s.reps] as [number, number] : undefined)));
  const flags: Flag[] = [];
  lifts.forEach((l, li) => logs[li].forEach((lg, si) => {
    if (!lg || !l.best || lg[0] <= 0 || e1(lg[0], lg[1]) <= e1(l.best.kg, l.best.reps) + 0.01) return;
    flags.push({ li, si, prev: l.best }); l.best = { kg: lg[0], reps: lg[1] };
  }));
  return { plan: { routineId: d.session.routineId ?? null, name: d.snap.name, lifts, last: lastTime(records, { id: d.session.routineId, name: d.snap.name }, tz, d.session.startedAt ?? d.session.at) }, logs, flags };
}

/** which routine a day has: the weekly plan (with its moves and cleared days), a one-off, or the next in a rotation */
function routineIdOn(records: AnyRecord[], plan: Plan | undefined, day: string): string | null {
  const one = live<Routine>(records, 'routine').find((r) => r.oneOff === day);
  if (one) return one.id;
  if (!plan) return null;
  const r = routineOn(plan, day);
  if (r !== undefined) return r;
  return plan.rotation.order.length ? plan.rotation.order[plan.rotation.pointer % plan.rotation.order.length] ?? null : null;
}

export function today(records: AnyRecord[], now: number, tz: string): Today {
  const day = todayKey(records, now, tz);
  const dayStart = settingsOf(records)?.dayStartHour ?? 0;
  const routines = live<Routine>(records, 'routine').filter((r) => !r.oneOff || r.oneOff >= day);
  const byId = new Map(live<Routine>(records, 'routine').map((r) => [r.id, r]));
  const plan = live<Plan>(records, 'plan')[0];
  const id = routineIdOn(records, plan, day);
  const routine = id ? byId.get(id) : undefined;
  // a rotation has no fixed days: its next one is "today" until it is done
  const rotation = plan?.mode === 'rotation';

  const finished = live<Session>(records, 'session').filter((s) => s.state === 'finished' && dayKeyAt(s.startedAt ?? s.at, s.tz || tz, dayStart) === day)
    .sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))[0];
  let done: DoneSession | null = null;
  if (finished) {
    const slots = new Map(live<Slot>(records, 'slot').filter((x) => x.sessionId === finished.id).map((x) => [x.id, x]));
    const sets = live<WorkSet>(records, 'set').filter((x) => slots.has(x.slotId) && x.done && !x.skipped && x.type === 'working')
      .sort((a, b) => (slots.get(a.slotId)!.order - slots.get(b.slotId)!.order) || a.order - b.order)
      .map((x) => ({ exerciseId: slots.get(x.slotId)!.exerciseId, kg: x.done!.kg ?? 0, reps: x.done!.reps ?? 0 }));
    const start = finished.startedAt ?? finished.at;
    // the same rule as the workout screen: a set is a best when it beats the best so far, and a first time is not one
    const top = new Map<string, number>();
    const marked = sets.map((x) => {
      if (isAssisted(records, x.exerciseId)) return { ...x, best: false };
      if (!top.has(x.exerciseId)) top.set(x.exerciseId, Math.max(0, ...history(records, x.exerciseId, start).flat().filter((h) => h.kg > 0).map((h) => e1(h.kg, h.reps))));
      const before = top.get(x.exerciseId)!, best = before > 0 && x.kg > 0 && e1(x.kg, x.reps) > before + 0.01;
      if (best) top.set(x.exerciseId, e1(x.kg, x.reps));
      return { ...x, best };
    });
    done = { id: finished.id, name: finished.name, volume: Math.round(sets.reduce((t, s) => t + s.kg * s.reps, 0)), mins: Math.max(1, Math.round(((finished.endedAt ?? start) - start - (finished.pausedMs ?? 0)) / 60000)),
      bests: marked.filter((x) => x.best).length, sets: marked };
  }

  let next: Today['next'] = null;
  if (!routine && plan && !rotation) {
    for (let i = 1; i <= 14 && !next; i++) {
      const d = addDays(day, i), r = routineIdOn(records, plan, d), rt = r ? byId.get(r) : undefined;
      if (rt) next = { day: d, plan: planFor(records, rt, tz) };
    }
  }
  const mode: Today['mode'] = routine ? 'planned' : routines.length ? 'rest' : 'none';
  return {
    day, mode, plan: routine ? planFor(records, routine, tz) : null, next, done,
    routines: routines.filter((r) => r.items.length).map((r) => ({ id: r.id, name: r.name, today: r.id === routine?.id })),
  };
}

// ── the three numbers on Today ──

export interface Tiles {
  /** hours slept, the night that ended today (or last night), and the last 7 */
  sleep: { hours: number; series: number[]; avg: number } | null;
  protein: { g: number; target: number | null; series: number[]; foods: { id: string; name: string; protein: number; kcal: number; at: number }[]; kcal: number; kcalTarget: number | null };
  weight: { kg: number; day: string; series: { day: string; kg: number }[]; weekDelta: number | null } | null;
}

export function tiles(records: AnyRecord[], now: number, tz: string): Tiles {
  const s = settingsOf(records), dayStart = s?.dayStartHour ?? 0;
  const day = dayKeyAt(now, tz, dayStart);
  // sleep: a night is counted on the day it ends (the morning); the watch's day totals fill in nights with no record
  const nights = new Map<string, number>();
  for (const x of live<Sleep>(records, 'sleep')) {
    if (x.end > now) continue;
    const d = dayKeyAt(x.end, x.tz || tz, dayStart);
    nights.set(d, (nights.get(d) ?? 0) + (x.minutes ?? (x.end - x.start) / 60000) / 60);
  }
  for (const h of live<HealthDay>(records, 'healthDay')) if (h.day && h.sleepMin && !nights.has(h.day)) nights.set(h.day, h.sleepMin / 60);
  const recentNights = [...nights].filter(([d]) => d <= day && diffDays(day, d) < 7).sort(([a], [b]) => a.localeCompare(b));
  const lastNight = recentNights.at(-1);
  const sleep = lastNight && diffDays(day, lastNight[0]) <= 1
    ? { hours: lastNight[1], series: recentNights.map(([, h]) => h), avg: recentNights.reduce((t, [, h]) => t + h, 0) / recentNights.length }
    : null;

  // food: today's list and protein; the last 7 days for the line
  const foods = live<FoodLog>(records, 'food');
  const dayOf = (f: FoodLog) => f.day ?? dayKeyAt(f.at, f.tz || tz, dayStart);
  const per = new Map<string, number>();
  for (const f of foods) { const d = dayOf(f); if (diffDays(day, d) >= 0 && diffDays(day, d) < 7) per.set(d, (per.get(d) ?? 0) + (f.nutrients.protein ?? 0)); }
  const todays = foods.filter((f) => dayOf(f) === day).sort((a, b) => a.at - b.at)
    .map((f) => ({ id: f.id, name: f.name, protein: Math.round(f.nutrients.protein ?? 0), kcal: Math.round(f.nutrients.kcal ?? 0), at: f.at }));
  const series: number[] = [];
  for (let i = 6; i >= 0; i--) series.push(Math.round(per.get(addDays(day, -i)) ?? 0));
  const protein = { g: Math.round(per.get(day) ?? 0), target: s?.targets.protein ?? null, series, foods: todays, kcal: todays.reduce((t, f) => t + f.kcal, 0), kcalTarget: s?.targets.kcal ?? null };

  // weight: one weigh-in a day (the latest that day), the last 14
  const byDay = new Map<string, Bodyweight>();
  for (const w of live<Bodyweight>(records, 'bodyweight')) {
    const d = w.day ?? dayKeyAt(w.at, w.tz || tz, dayStart);
    if (d > day) continue;
    const cur = byDay.get(d);
    if (!cur || w.at > cur.at) byDay.set(d, w);
  }
  const ws = [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([d, w]) => ({ day: d, kg: w.kg })).slice(-14);
  let weight: Tiles['weight'] = null;
  if (ws.length) {
    const lastW = ws.at(-1)!;
    const weekAgo = [...ws].reverse().find((w) => diffDays(lastW.day, w.day) >= 6 && diffDays(lastW.day, w.day) <= 10);
    weight = { kg: lastW.kg, day: lastW.day, series: ws, weekDelta: weekAgo ? round(lastW.kg - weekAgo.kg) : null };
  }
  return { sleep, protein, weight };
}
