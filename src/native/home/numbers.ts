/**
 * The numbers the home shows: from Omar's data on this phone when it's there (after he brings in a
 * backup), otherwise example numbers in the shape of his old app's day, and the screen says which.
 */
import type { Engine } from '../../engine/engine';
import type { AnyRecord, FoodLog, HealthDay, Plan, Routine, Session, Settings, Sleep, Water, Bodyweight } from '../../engine/model';
import { addDays, dayKeyAt, deviceTz, startOfWeek, weekdayOf } from '../../engine/time';

export interface HomeNumbers {
  real: boolean;
  dateLine: string;
  kcalLeft: number; kcalGoal: number;
  protein: number; proteinGoal: number;
  waterMl: number; waterGoalMl: number;
  workout: { id?: string; name: string; detail: string } | null;
  sport: string | null;
  weightKg: number | null;
  /** A workout was finished today. */
  trainedToday: boolean;
  weighedToday: boolean;
  /** Recent weigh-ins, one a day, oldest first (up to 14), for the trend line. */
  weights: number[];
  /** This week, day by day from the week's first day, for the strip on the training widget. */
  week: DayMark[];
  /** From his watch, once it syncs (6 Dec, his "this is going to sync all my data from my watch"): last night's sleep,
   * today's steps and the resting heart rate. Each is null until there is one. */
  health: Health;
}

export interface Health { sleepMin: number | null; steps: number | null; restHr: number | null }
/** What the home measures steps and sleep against until his own goals are set. */
export const HEALTH_GOALS = { sleepMin: 8 * 60, steps: 8000 } as const;

export interface DayMark {
  letter: string;
  /** done: a workout was finished that day; planned: a workout is planned; sport: a sport day; rest: nothing planned. */
  state: 'done' | 'planned' | 'sport' | 'rest';
  today: boolean;
}

const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** An example week around today, in the shape of his old app's plan (push, pull, legs, with a rest day between). */
function exampleWeek(now: number): DayMark[] {
  const today = dayKeyAt(now, deviceTz());
  const start = startOfWeek(today, 1);
  const plan = ['planned', 'planned', 'rest', 'planned', 'planned', 'sport', 'rest'] as const;
  return plan.map((p, i) => {
    const key = addDays(start, i);
    const past = key < today;
    return { letter: LETTERS[weekdayOf(key)], state: past && p === 'planned' ? 'done' : p, today: key === today };
  });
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
  trainedToday: false,
  weighedToday: false,
  weights: [79.6, 79.4, 79.5, 79.2, 79.1, 79.2, 78.9, 78.8, 78.9, 78.6, 78.6, 78.5, 78.4],
  week: [],
  health: { sleepMin: 7 * 60 + 24, steps: 6420, restHr: 54 },
};

const live = <T extends AnyRecord>(e: Engine, kind: T['kind']) => (e.all(kind as never) as unknown as T[]).filter((r) => !r.deleted);

export function homeNumbers(e: Engine | null, now = Date.now()): HomeNumbers {
  if (!e || !e.allRecords().some((r) => !r.deleted)) return { ...EXAMPLE, dateLine: dateLine(now), week: exampleWeek(now) };
  const tz = deviceTz();
  const today = dayKeyAt(now, tz);
  const settings = live<Settings>(e, 'settings')[0];
  const t = settings?.targets ?? {};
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
  // One weigh-in a day (the last of each day), the most recent 14 days with one.
  const byDay = new Map<string, number>();
  for (const w of [...weights].reverse()) if (w.day) byDay.set(w.day, w.kg);
  const trend = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-14).map(([, kg]) => kg);
  const finished = new Set(live<Session>(e, 'session').filter((x) => x.state === 'finished' && x.endedAt != null).map((x) => dayKeyAt(x.endedAt!, tz)));
  const start = startOfWeek(today, settings?.weekStart ?? 1);
  const week: DayMark[] = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(start, i);
    const day = weekdayOf(key);
    const planned = plan?.overrides.some((o) => o.date === key) || (plan?.mode === 'weekly' && !!plan.weekly[day]);
    const state = finished.has(key) ? 'done' : planned ? 'planned' : (plan?.activities[day]?.length ?? 0) > 0 ? 'sport' : 'rest';
    return { letter: LETTERS[day], state, today: key === today };
  });
  return {
    real: true,
    dateLine: dateLine(now),
    kcalLeft: Math.round(kcalGoal - kcal), kcalGoal,
    protein: Math.round(protein), proteinGoal: t.protein ?? EXAMPLE.proteinGoal,
    waterMl: water, waterGoalMl: t.waterMl ?? EXAMPLE.waterGoalMl,
    workout: routine ? { id: routine.id, name: routine.name, detail: `${routine.items.length} exercises` } : null,
    sport: plan?.activities[wd]?.[0] ?? null,
    weightKg: weights[0]?.kg ?? null,
    weighedToday: weights.some((w) => w.day === today),
    trainedToday: finished.has(today),
    weights: trend,
    week,
    health: healthToday(e, today),
  };
}

/** Last night's sleep (the sleep that ended today), today's steps and resting heart rate, from the watch's records. */
function healthToday(e: Engine, today: string): Health {
  const day = live<HealthDay>(e, 'healthDay').filter((h) => h.day === today).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const night = live<Sleep>(e, 'sleep').filter((s) => s.day === today).sort((a, b) => b.end - a.end)[0];
  const slept = night ? night.minutes ?? Math.round((night.end - night.start) / 60000) : day?.sleepMin ?? null;
  return { sleepMin: slept ?? null, steps: day?.steps ?? null, restHr: day?.restHr ?? null };
}

function dateLine(now: number) {
  return new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
