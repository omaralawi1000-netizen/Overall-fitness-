/**
 * The numbers the home shows: from Omar's data on this phone when it's there (after he brings in a
 * backup), otherwise example numbers in the shape of his old app's day, and the screen says which.
 * Shares dayStartHour, food totals, bodyweight recency and plan resolution with the Coach so Home
 * and Coach never disagree, and never invents default targets onto real data.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Bodyweight, FoodLog, HealthDay, Session, Settings, Water } from '../engine/model';
import { latestWeighIn, recordedWeighIns } from '../engine/bodyweight';
import { dailyFoods } from '../engine/planned-meals';
import { addDays, dayKeyAt, deviceTz, startOfWeek, weekdayOf } from '../engine/time';
import { countOf } from '../engine/units';
import { dayPlan, routineFor, weekPlan } from '../engine/week';
import { openDrafts, sessionDay as dayOfSession } from '../engine/workout';
import { sumFoods } from '../food/totals';
import { sleepNow, type HealthClock, type LastNight } from '../health/sleep';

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
  workout: { id?: string; name: string; detail: string } | null;
  sport: string | null;
  weightKg: number | null;
  /** A workout was finished today. */
  trainedToday: boolean;
  /** The name of a workout that is open right now (started, not finished): Home says it is under way, never "Rest day". */
  trainingNow: string | null;
  weighedToday: boolean;
  /** Recent weigh-ins, one a day, oldest first (up to 14), for the trend line. */
  weights: number[];
  /** This week, day by day from the week's first day, for the strip on the training widget. */
  week: DayMark[];
  /** From his watch, once it syncs (6 Dec, his "this is going to sync all my data from my watch"): last night's sleep,
   * today's steps and the resting heart rate. Each is null until there is one. */
  health: Health;
}

export interface Health {
  sleepMin: number | null; steps: number | null; restHr: number | null;
  /** all that is known of last night: a piece of it, or only a nap, too */
  lastNight?: LastNight;
}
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
function exampleWeek(now: number, tz: string): DayMark[] {
  const today = dayKeyAt(now, tz);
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
  foodEntriesToday: 2,
  kcalLogged: 660,
  kcalLeft: 1840, kcalGoal: 2500,
  protein: 64, proteinGoal: 160,
  waterMl: 750, waterGoalMl: 3000,
  workout: { name: 'Pull', detail: '5 exercises · about 25 min' },
  sport: null,
  weightKg: 78.4,
  trainedToday: false,
  trainingNow: null,
  weighedToday: false,
  weights: [79.6, 79.4, 79.5, 79.2, 79.1, 79.2, 78.9, 78.8, 78.9, 78.6, 78.6, 78.5, 78.4],
  week: [],
  health: { sleepMin: 7 * 60 + 24, steps: 6420, restHr: 54 },
};

const live = <T extends AnyRecord>(e: Engine, kind: T['kind']) => (e.all(kind as never) as unknown as T[]).filter((r) => !r.deleted);
const dayOf = (r: AnyRecord, dayStart: number) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);

export function homeNumbers(e: Engine | null, now = Date.now(), tz = deviceTz()): HomeNumbers {
  if (!e || !e.allRecords().some((r) => !r.deleted)) return { ...EXAMPLE, dateLine: dateLine(now), week: exampleWeek(now, tz) };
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
  const routine = routineFor(e.allRecords(), today);
  // One weigh-in a day (the last of each day, recordedWeighIns sorts them), the most recent 14 days with one.
  const byDay = new Map<string, number>();
  for (const w of weights) byDay.set(w.day, w.kg);
  const trend = [...byDay.values()].slice(-14);
  const finished = new Set(live<Session>(e, 'session').filter((x) => x.state === 'finished').map((x) => dayOfSession(x, dayStart)));
  const start = startOfWeek(today, settings?.weekStart ?? 1);
  const week: DayMark[] = weekPlan(e.allRecords(), start, today).map(({ day, items }) => {
    const state = finished.has(day) ? 'done' : items.some((i) => i.kind === 'lift') ? 'planned' : items.length ? 'sport' : 'rest';
    return { letter: LETTERS[weekdayOf(day)], state, today: day === today };
  });
  const kcalGoal = typeof t.kcal === 'number' ? t.kcal : null;
  const proteinGoal = typeof t.protein === 'number' ? t.protein : null;
  const waterGoalMl = typeof t.waterMl === 'number' ? t.waterMl : null;
  return {
    real: true,
    dateLine: keyLine(today),
    foodEntriesToday: totals.entries,
    kcalLogged,
    kcalLeft: kcalGoal !== null ? Math.round(kcalGoal - kcalLogged) : null,
    kcalGoal,
    protein,
    proteinGoal,
    waterMl: water,
    waterGoalMl,
    workout: routine ? { id: routine.id, name: routine.name, detail: countOf(routine.items.length, 'exercise') } : null,
    sport: dayPlan(e.allRecords(), today, today).items.find((i) => i.kind === 'sport')?.sport ?? null,
    weightKg: latest?.kg ?? null,
    weighedToday: weights.some((w) => w.day === today),
    trainedToday: finished.has(today),
    // the newest open one, as Train shows it (Codex, 13 Dec)
    trainingNow: openDrafts(e.allRecords()).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0]?.name ?? null,
    weights: trend,
    week,
    health: healthToday(e, { today, now, tz }),
  };
}

/** The Health tab's three numbers alone, for a page that stays up behind the others: null before there is anything of his. */
export function healthNumbers(e: Engine | null, now = Date.now(), tz = deviceTz()): Health | null {
  if (!e || !e.allRecords().some((r) => !r.deleted)) return null;
  return healthToday(e, { today: dayKeyAt(now, tz, live<Settings>(e, 'settings')[0]?.dayStartHour ?? 0), now, tz });
}

/** Last night's sleep as the Health part and the home's page count it (a nap never stands in for the night), today's steps
 * and resting heart rate. */
function healthToday(e: Engine, c: HealthClock): Health {
  // a sleep they told the Coach and the watch's count can be two records of one day
  const days = live<HealthDay>(e, 'healthDay').filter((h) => h.day === c.today).sort((a, b) => b.updatedAt - a.updatedAt);
  const newest = (k: 'steps' | 'restHr') => days.find((h) => h[k] !== undefined)?.[k] ?? null;
  const last = sleepNow(e.allRecords(), c).lastNight;
  return { sleepMin: last.state === 'known' ? last.night.minutes : null, steps: newest('steps'), restHr: newest('restHr'), lastNight: last };
}

/** The heading for the day the totals count (before his day-start hour that is still yesterday). */
function keyLine(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

function dateLine(now: number) {
  return new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
