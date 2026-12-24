/**
 * The weekly review's thinking: the week, what to work on next week, and whether last week's things happened. No words
 * here (words.ts) and no look: a screen or the Coach calls `review`. Rules in plain words: docs/progress-numbers.md.
 */
import type { ActionInput } from '../engine/engine';
import type { MemoryCard, Routine, WeekFocus } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { weightTrend, type WeightTrend } from '../engine/bodyweight';
import { targetsOn } from '../engine/target-days';
import { addDays, diffDays, startOfWeek, wallClock } from '../engine/time';
import { deepEqual, newId } from '../engine/util';
import { average, foodByDay, nutrientState, type Average, type DayFood } from '../food/totals';
import { settingsOf } from '../food/day';
import { goals, type GoalView } from './goals';
import { liftSessions, strength, type Strength } from './lifts';
import { weekEnd, type Muscle, type Training } from './read';
import { streak, usualWeek, week, type Streak, type Usual, type Week } from './week';
import { planned, type Planned } from './planned';

/** The week to look back on now, by its first day: from noon on its last day, and all of the day after. Else null. */
export function reviewDue(t: Training): string | null {
  const from = t.weekOf(t.today);
  if (t.today === from) return addDays(from, -7);
  const hour = wallClock(t.now, t.tz).h;
  // before the day starts anew (02:00 with a 04:00 start) it is still late on the last day
  return t.today === weekEnd(from) && (hour >= 12 || hour < t.dayStart) ? from : null;
}

// ── food in a week ───────────────────────────────────────

export interface FoodWeek {
  daysLogged: number;
  /** days marked as everything eaten */
  daysComplete: number;
  kcal?: Average;
  protein?: Average;
  proteinGoal?: number;
  /** hit: at least 95 % of the goal, also on a day with more to come. missed: a whole day under it. The rest is unknown. */
  proteinDays?: { hit: number; missed: number; unknown: number };
}
const foodCache = new WeakMap<Training, Map<string, DayFood>>();
export function foodWeek(t: Training, from: string): FoodWeek {
  const byDay = foodCache.get(t) ?? foodCache.set(t, foodByDay(t.records, t.dayStart)).get(t)!;
  const all = Array.from({ length: 7 }, (_, i) => addDays(from, i)).filter((d) => d <= t.today);
  const days = all.flatMap((d) => byDay.get(d) ?? []);
  // each day against the goal it had; the week is told with the goal of its last day
  const own = settingsOf(t.records), goalOn = (d: string) => targetsOn(own, d).protein, goal = goalOn(all[all.length - 1] ?? from), kcal = average(days, 'kcal'), protein = average(days, 'protein');
  const had = days.flatMap((d) => { const g = goalOn(d.day); return g ? [{ d, met: (d.sum.protein ?? 0) >= g * 0.95 }] : []; });
  const hit = had.filter((x) => x.met).length, missed = had.filter((x) => !x.met && nutrientState(x.d, 'protein') === 'whole').length;
  return { daysLogged: days.filter((d) => d.entries > 0).length, daysComplete: days.filter((d) => d.complete).length,
    ...(kcal ? { kcal } : {}), ...(protein ? { protein } : {}), ...(goal ? { proteinGoal: goal, proteinDays: { hit, missed, unknown: all.length - hit - missed } } : {}) };
}

// ── what to work on next ─────────────────────────────────

export interface Priority {
  focus: WeekFocus;
  /** the number this week, in the focus's own unit; absent when it isn't known */
  now?: number;
  /** what the number is held against, when that isn't the target itself (the usual sets of a muscle, the planned sessions) */
  usual?: number;
  /** sessions: the planned ones nothing was logged for */
  names?: Planned['names'];
}
const FOOD_DAYS = 4;

/** Still one of their lifts: done in the last two weeks, and not taken out of the routine it was done in. */
function stillDone(t: Training, exerciseId: string, asOf: string): boolean {
  const last = t.byLift.get(exerciseId)?.filter((e) => e.workout.day <= asOf).at(-1)?.workout;
  if (!last || diffDays(asOf, last.day) >= 14) return false;
  const routines = t.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted);
  return !routines.some((r) => r.id === last.routineId) || routines.some((r) => r.items.some((i) => i.exerciseId === exerciseId));
}

/**
 * What matters most for the week after this one, best first, three at most. Each comes from something in the week that is
 * known. A light week, a first week and the first days back say nothing about progress, so then only planning and food
 * are looked at. With nothing to fix it is one thing: keep going.
 */
export function priorities(t: Training, from: string): Priority[] {
  const next = addDays(from, 7), to = weekEnd(from), asOf = to < t.today ? to : t.today;
  const w = week(t, from), usual = usualWeek(t, from), plan = planned(t, from), ahead = planned(t, next), food = foodWeek(t, from);
  // in the order they matter
  const out: Priority[] = [];
  const add = (f: Omit<WeekFocus, 'week'>, more: Omit<Priority, 'focus'> = {}) => out.push({ focus: { week: next, ...f }, ...more });
  const sessions = w.workouts.length + w.practices.length, judged = w.kind === 'normal';
  // a break next week: nothing to train for
  const resting = !!ahead?.paused && !ahead.planned;

  const short = plan && !resting ? plan.notLogged + plan.off : 0, coming = (ahead ?? plan)?.planned;
  if (short && coming) add({ kind: 'sessions', target: coming }, { now: plan!.done, usual: plan!.planned, ...(plan!.names.length ? { names: plan!.names } : {}) });
  const fewSessions = short > 0 || (!!usual && w.workouts.length <= usual.workouts - 1);

  if (judged && !resting) {
    // a lift with a goal that isn't getting there comes before one that is only stuck
    const lagging = goals(t, asOf).find((g) => g.kind === 'lift' && ['behind', 'stuck', 'down'].includes(g.pace));
    const stuck = strength(t, asOf).lifts.find((l) => l.status.trend === 'stuck' && stillDone(t, l.exerciseId, asOf));
    const beat = lagging?.exerciseId ?? stuck?.exerciseId;
    if (beat) add({ kind: 'beat', exerciseId: beat, target: 1, ...(lagging ? { goalId: lagging.id } : {}) });
    const finished = (w.setsPlannedDone / (w.setsPlannedDone + w.setsLeft)) * 100;
    if (w.setsLeft >= 3 && w.sets.trust === 'whole' && finished < 90) add({ kind: 'finishSets', target: 90 }, { now: Math.round(finished) });
  }
  if (food.proteinGoal && food.protein?.basis === 'complete' && food.protein.value < food.proteinGoal * 0.9) add({ kind: 'protein', target: food.proteinGoal }, { now: Math.round(food.protein.value) });
  // fewer sessions already explain fewer sets
  if (judged && !resting && !fewSessions && usual?.muscles && w.workouts.length && w.muscles.trust === 'whole') {
    const drop = (Object.entries(usual.muscles) as [Muscle, number][]).map(([m, n]) => ({ m, n, now: w.muscles.sets[m] ?? 0 })).filter((x) => x.n >= 3 && x.now < x.n / 2).sort((a, b) => (b.n - b.now) - (a.n - a.now))[0];
    if (drop) add({ kind: 'muscle', muscle: drop.m, target: Math.max(1, Math.round(drop.n * 0.8)) }, { now: drop.now, usual: drop.n });
  }
  if (food.daysLogged && food.daysLogged < FOOD_DAYS) add({ kind: 'logFood', target: FOOD_DAYS }, { now: food.daysLogged });
  if (!out.length && sessions && !resting) {
    // a thin week is no measure: what they usually get to, and never only one (a runner after a week with one run was held to "one session again", 24 Dec)
    const before = [1, 2, 3, 4].map((i) => week(t, addDays(from, -7 * i))).filter((x) => x.kind === 'normal').map((x) => x.workouts.length + x.practices.length).filter(Boolean);
    add({ kind: 'keep', target: Math.max(2, sessions, Math.round(before.reduce((s, n) => s + n, 0) / (before.length || 1))) }, { now: sessions });
  }
  return out.slice(0, 3);
}

// ── did it happen? ───────────────────────────────────────

/** yes. no: known not to have. notLogged: nothing says it did, and that is all that is known. running: the week isn't over. unknown: can't tell. */
export type Outcome = 'yes' | 'no' | 'notLogged' | 'running' | 'unknown';
export interface FocusResult { focus: WeekFocus; outcome: Outcome; now?: number; cardId: string; text: string }

/** Did it happen in the week it was for? A number that can only grow says "yes" as soon as it's there, and "no" never early. */
export function didItHappen(t: Training, f: WeekFocus): { outcome: Outcome; now?: number } {
  const w = week(t, f.week);
  if (w.state === 'ahead') return { outcome: 'running' };
  const over = w.state === 'over';
  const judge = (now: number | undefined, yes: boolean, not: Outcome): { outcome: Outcome; now?: number } => ({ outcome: yes ? 'yes' : over ? not : 'running', ...(now !== undefined ? { now } : {}) });
  const unsure = (trust: string): Outcome => (!w.workouts.length ? 'notLogged' : trust === 'whole' ? 'no' : 'unknown');
  switch (f.kind) {
    case 'sessions': {
      const plan = planned(t, f.week);
      // no plan any more: nothing to hold it against
      return plan ? judge(plan.done, plan.done >= Math.min(f.target, plan.planned) && plan.planned > 0, plan.notLogged ? 'notLogged' : plan.off ? 'no' : 'unknown') : judge(undefined, false, 'unknown');
    }
    case 'keep': {
      const n = w.workouts.length + w.practices.length;
      return judge(n, n >= f.target, 'notLogged');
    }
    case 'finishSets': {
      const all = w.setsPlannedDone + w.setsLeft, share = all ? (w.setsPlannedDone / all) * 100 : undefined, now = share === undefined ? undefined : Math.round(share);
      // half a week at 100 % isn't there yet
      return over ? judge(now, w.sets.trust === 'whole' && share !== undefined && share >= f.target, share === undefined && w.workouts.length ? 'unknown' : unsure(w.sets.trust)) : judge(now, false, 'running');
    }
    case 'beat': {
      const all = liftSessions(t, f.exerciseId!, w.to), inWeek = all.filter((x) => x.day >= w.from);
      const before = Math.max(0, ...all.filter((x) => x.day < w.from && diffDays(w.from, x.day) <= 56).map((x) => x.score));
      const top = Math.max(0, ...inWeek.map((x) => x.score));
      return judge(undefined, before > 0 && top > before + 1e-9, !inWeek.length ? 'notLogged' : top && before ? 'no' : 'unknown');
    }
    case 'muscle': {
      const n = w.muscles.sets[f.muscle as Muscle] ?? 0;
      return judge(w.muscles.trust === 'unknown' ? undefined : n, n >= f.target, unsure(w.muscles.trust));
    }
    case 'protein': {
      const { protein } = foodWeek(t, f.week);
      // an average of days with food missing can prove a yes, never a no
      return !protein ? judge(undefined, false, 'notLogged') : over ? judge(Math.round(protein.value), protein.days >= 3 && protein.value >= f.target * 0.9, protein.days >= 3 && protein.basis === 'complete' ? 'no' : 'unknown') : judge(Math.round(protein.value), false, 'running');
    }
    case 'logFood': {
      // a day with food on it that isn't marked complete may well be all of it: only days with nothing at all are a no
      const food = foodWeek(t, f.week);
      return judge(food.daysLogged, food.daysComplete >= f.target, food.daysLogged < f.target ? 'no' : 'unknown');
    }
  }
}

const picked = (t: Training, from: string) => t.records.filter((r): r is MemoryCard & { focus: WeekFocus } => r.kind === 'memory' && !r.deleted && r.focus?.week === from);

/** What the person picked for a week, and whether it happened. With nothing picked there is nothing to hold it against. */
export function weekResults(t: Training, from: string): FocusResult[] {
  return picked(t, from).map((c) => ({ focus: c.focus, ...didItHappen(t, c.focus), cardId: c.id, text: c.text }));
}

/** Keep what the person picked for a week (their yes to it), in place of anything picked for it before. The Coach sees it too. */
export function pickFocus(t: Training, from: string, picks: { focus: WeekFocus; text: string }[], label: string): ActionInput {
  const same = (a: WeekFocus, b: WeekFocus) => a.kind === b.kind && a.exerciseId === b.exerciseId && a.muscle === b.muscle;
  const old = picked(t, from);
  const ops: Op[] = old.filter((c) => !picks.some((p) => same(p.focus, c.focus))).map((c) => ({ op: 'delete', id: c.id }));
  for (const p of picks) {
    const focus = { ...p.focus, week: from }, had = old.find((c) => same(focus, c.focus));
    if (had) { if (had.text !== p.text || !deepEqual(had.focus, focus)) ops.push({ op: 'update', id: had.id, set: { text: p.text, focus, lastSeen: t.now } }); continue; }
    ops.push({ op: 'create', record: {
      id: newId('m'), kind: 'memory', day: t.today, text: p.text, topic: 'promise', scope: 'oneOff', validFrom: from, validUntil: weekEnd(from), lastSeen: t.now, origin: 'agreed',
      ...(p.focus.exerciseId ? { exerciseIds: [p.focus.exerciseId] } : {}), focus,
    } as NewRecord });
  }
  return { type: 'week.focus', label, ops };
}

// ── the whole review ─────────────────────────────────────

export interface Review {
  week: Week;
  /** an ordinary week, to hold a finished one against; null until there are two */
  usual: Usual | null;
  plan: Planned | null;
  streak: Streak;
  strength: Strength;
  food: FoodWeek;
  /** kilos of body weight a week, from the last 4 weeks */
  weight?: WeightTrend;
  goals: GoalView[];
  /** what they picked for this week, and whether it happened; empty when nothing was picked */
  results: FocusResult[];
  /** what to work on in the next one */
  next: Priority[];
}
/** A week looked back on. Pass its first day (`reviewDue`), or any day in it. */
export function review(t: Training, day: string): Review {
  const from = startOfWeek(day, t.weekStart), to = weekEnd(from), asOf = to < t.today ? to : t.today;
  const weight = weightTrend(new Map([...t.weights].filter(([d]) => d <= asOf)), asOf);
  return { week: week(t, from), usual: usualWeek(t, from), plan: planned(t, from), streak: streak(t, { paused: (w) => !!planned(t, w)?.paused }), strength: strength(t, asOf), food: foodWeek(t, from),
    ...(weight ? { weight } : {}), goals: goals(t, asOf), results: weekResults(t, from), next: priorities(t, from) };
}
