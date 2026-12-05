/**
 * The numbers the home shows: from Omar's data on this phone when it's there (after he brings in a
 * backup), otherwise example numbers in the shape of his old app's day, and the screen says which.
 * Shares dayStartHour, food totals, bodyweight recency and plan resolution with the Coach so Home
 * and Coach never disagree, and never invents default targets onto real data.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Bodyweight, FoodLog, Plan, Routine, Session, Settings, Water } from '../engine/model';
import { latestWeighIn, recordedWeighIns } from '../engine/bodyweight';
import { dailyFoods } from '../engine/planned-meals';
import { dayKeyAt, deviceTz, weekdayOf } from '../engine/time';
import { routineOn } from '../coach/training-facts';
import { sumFoods } from '../food/totals';

export interface HomeNumbers {
  real: boolean;
  dateLine: string;
  foodEntriesToday: number;
  kcalLogged: number;
  kcalLeft: number | null;
  kcalGoal: number | null;
  protein: number;
  proteinGoal: number | null;
  waterMl: number;
  waterGoalMl: number | null;
  workout: { name: string; detail: string } | null;
  sport: string | null;
  weightKg: number | null;
  /** A workout was finished today. */
  trainedToday: boolean;
  weighedToday: boolean;
}

export const EXAMPLE: HomeNumbers = {
  real: false,
  dateLine: '',
  foodEntriesToday: 2,
  kcalLogged: 660,
  kcalLeft: 1840, kcalGoal: 2500,
  protein: 64, proteinGoal: 160,
  waterMl: 750, waterGoalMl: 3000,
  workout: { name: 'Pull', detail: '5 exercises · about 25 min' },
  sport: null,
  weightKg: 78.4,
  trainedToday: false,
  weighedToday: false,
};

const live = <T extends AnyRecord>(e: Engine, kind: T['kind']) => (e.all(kind as never) as unknown as T[]).filter((r) => !r.deleted);
const dayOf = (r: AnyRecord, dayStart: number) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);

/** Today's planned routine id, respecting cleared days, overrides, weekly schedules and rotations. */
function plannedRoutineId(plan: Plan | undefined, today: string): string | null {
  if (!plan) return null;
  if (plan.mode === 'weekly') return routineOn(plan, today) ?? null;
  if (plan.cleared.includes(today)) return null;
  const ov = plan.overrides.find((o) => o.date === today);
  if (ov) return ov.routineId;
  const order = plan.rotation.order;
  if (!order.length) return null;
  const idx = ((plan.rotation.pointer % order.length) + order.length) % order.length;
  return order[idx] ?? null;
}

export function homeNumbers(e: Engine | null, now = Date.now(), tz = deviceTz()): HomeNumbers {
  if (!e || !e.allRecords().some((r) => !r.deleted)) return { ...EXAMPLE, dateLine: dateLine(now) };
  const settings = live<Settings>(e, 'settings')[0];
  const dayStart = settings?.dayStartHour ?? 0;
  const today = dayKeyAt(now, tz, dayStart);
  const t = settings?.targets ?? {};
  const foods = dailyFoods(live<FoodLog>(e, 'food'), (f) => dayOf(f, dayStart)).filter((f) => dayOf(f, dayStart) === today);
  const totals = sumFoods(foods);
  const kcalLogged = Math.round(totals.sum.kcal ?? 0);
  const protein = Math.round(totals.sum.protein ?? 0);
  const water = live<Water>(e, 'water').filter((w) => dayOf(w, dayStart) === today).reduce((s, w) => s + w.ml, 0);
  const weights = recordedWeighIns(live<Bodyweight>(e, 'bodyweight'), now, today, dayStart);
  const latest = latestWeighIn(weights);
  const plan = live<Plan>(e, 'plan')[0];
  const wd = weekdayOf(today);
  const routineId = plannedRoutineId(plan, today);
  const routine = routineId ? live<Routine>(e, 'routine').find((r) => r.id === routineId) : undefined;
  const kcalGoal = typeof t.kcal === 'number' ? t.kcal : null;
  const proteinGoal = typeof t.protein === 'number' ? t.protein : null;
  const waterGoalMl = typeof t.waterMl === 'number' ? t.waterMl : null;
  return {
    real: true,
    dateLine: dateLine(now),
    foodEntriesToday: totals.entries,
    kcalLogged,
    kcalLeft: kcalGoal !== null ? Math.round(kcalGoal - kcalLogged) : null,
    kcalGoal,
    protein,
    proteinGoal,
    waterMl: water,
    waterGoalMl,
    workout: routine ? { name: routine.name, detail: `${routine.items.length} exercises` } : null,
    sport: plan?.activities[wd]?.[0] ?? null,
    weightKg: latest?.kg ?? null,
    weighedToday: weights.some((w) => w.day === today),
    trainedToday: live<Session>(e, 'session').some((x) => x.state === 'finished' && (x.startedAt ?? x.endedAt) != null && dayKeyAt((x.startedAt ?? x.endedAt)!, x.tz, dayStart) === today),
  };
}

function dateLine(now: number) {
  return new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
