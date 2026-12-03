/**
 * The numbers the home-layout guesses show: from Omar's data on this phone when it's there (after he brings in a
 * backup), otherwise example numbers in the shape of his old app's day, and the screen says which.
 */
import type { Engine } from '../../engine/engine';
import type { AnyRecord, FoodLog, Plan, Routine, Settings, Water, Bodyweight } from '../../engine/model';
import { dayKeyAt, deviceTz, weekdayOf } from '../../engine/time';

export interface HomeNumbers {
  real: boolean;
  dateLine: string;
  kcalLeft: number; kcalGoal: number;
  protein: number; proteinGoal: number;
  waterMl: number; waterGoalMl: number;
  workout: { name: string; detail: string } | null;
  sport: string | null;
  weightKg: number | null;
  coachLine: string;
}

export const EXAMPLE: HomeNumbers = {
  real: false,
  dateLine: '',
  kcalLeft: 1840, kcalGoal: 2500,
  protein: 64, proteinGoal: 160,
  waterMl: 750, waterGoalMl: 3000,
  workout: { name: 'Pull', detail: '5 exercises · about 25 min' },
  sport: null,
  weightKg: 78.4,
  coachLine: 'Romanian deadlift has stalled for three weeks. Try 2.5 kg less and one more set today.',
};

const live = <T extends AnyRecord>(e: Engine, kind: T['kind']) => (e.all(kind as never) as unknown as T[]).filter((r) => !r.deleted);

export function homeNumbers(e: Engine | null, now = Date.now()): HomeNumbers {
  if (!e || !e.allRecords().some((r) => !r.deleted)) return { ...EXAMPLE, dateLine: dateLine(now) };
  const tz = deviceTz();
  const today = dayKeyAt(now, tz);
  const t = live<Settings>(e, 'settings')[0]?.targets ?? {};
  const foods = live<FoodLog>(e, 'food').filter((f) => f.day === today);
  const kcal = foods.reduce((s, f) => s + (f.nutrients.kcal ?? 0), 0);
  const protein = foods.reduce((s, f) => s + (f.nutrients.protein ?? 0), 0);
  const water = live<Water>(e, 'water').filter((w) => w.day === today).reduce((s, w) => s + w.ml, 0);
  const weights = live<Bodyweight>(e, 'bodyweight').sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const plan = live<Plan>(e, 'plan')[0];
  const wd = weekdayOf(today);
  const routineId = plan?.overrides.find((o) => o.date === today)?.routineId ?? (plan?.mode === 'weekly' ? plan.weekly[wd] : null);
  const routine = routineId ? live<Routine>(e, 'routine').find((r) => r.id === routineId) : undefined;
  const kcalGoal = t.kcal ?? EXAMPLE.kcalGoal;
  return {
    real: true,
    dateLine: dateLine(now),
    kcalLeft: Math.round(kcalGoal - kcal), kcalGoal,
    protein: Math.round(protein), proteinGoal: t.protein ?? EXAMPLE.proteinGoal,
    waterMl: water, waterGoalMl: t.waterMl ?? EXAMPLE.waterGoalMl,
    workout: routine ? { name: routine.name, detail: `${routine.items.length} exercises` } : null,
    sport: plan?.activities[wd]?.[0] ?? null,
    weightKg: weights[0]?.kg ?? null,
    coachLine: 'The Coach line goes here (the Coach comes to the app in the next stage).',
  };
}

function dateLine(now: number) {
  return new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
