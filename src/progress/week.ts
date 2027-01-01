/**
 * A week in numbers, what is usual for this person, and how many weeks in a row (docs/progress-numbers.md).
 */
import { fold } from '../engine/parse/words';
import { addDays, diffDays } from '../engine/time';
import { exerciseName } from '../engine/training';
import { lightWeeks, recordsBetween, type RecordBroken } from './lifts';
import { addUp, muscleSets, MUSCLES, once, trainingDays, weekEnd, type Count, type Muscle, type MuscleSets, type Practice, type Training, type Workout } from './read';

/**
 * first: the first week anything was trained, so there is nothing to compare it with. empty: nothing logged, which is not
 * known to be nothing trained. back: the first training after two weeks or more without. light: taken lighter on purpose.
 */
export type WeekKind = 'first' | 'empty' | 'back' | 'light' | 'normal';

export interface Week {
  from: string;
  to: string;
  state: 'over' | 'running' | 'ahead';
  kind: WeekKind;
  workouts: Workout[];
  /** sport practices, each once; walks, warm-ups, stretching, recovery, cardio straight after lifting (`partOf`) and the watch's short bits are in `easy` */
  practices: Practice[];
  easy: Practice[];
  /** days with a workout or a practice */
  days: string[];
  minutes: Count;
  /** ticked working sets */
  sets: Count;
  /** kilos lifted; `unloadedSets` working sets had none to count (bodyweight, assisted, timed) */
  kilos: Count;
  unloadedSets: number;
  muscles: MuscleSets;
  /** planned working sets ticked, and left unticked, in the workouts that were done */
  setsPlannedDone: number;
  setsLeft: number;
  records: RecordBroken[];
}

const within = <T extends { day: string }>(xs: T[], from: string, to: string) => xs.filter((x) => x.day >= from && x.day <= to);
const nothing: Count = { value: null, trust: 'unknown' };

/** The week a day is in. */
export const week = (t: Training, day = t.today): Week => { const from = t.weekOf(day); return once(t, `week ${from}`, () => readWeek(t, from)); };
function readWeek(t: Training, from: string): Week {
  const to = weekEnd(from);
  const workouts = within(t.workouts, from, to), all = within(t.practices, from, to), practices = all.filter((p) => p.sport);
  const days = trainingDays(t, from, to).map((d) => d.day);
  const before = days.length ? [t.workouts.filter((w) => w.day < from).at(-1)?.day, t.practices.filter((p) => p.sport && p.day < from).at(-1)?.day].filter((d) => d !== undefined).sort().at(-1) : undefined;
  const kind: WeekKind = !days.length ? 'empty' : t.firstDay! >= from ? 'first' : before && diffDays(days[0], before) >= 14 ? 'back' : lightWeeks(t).has(from) ? 'light' : 'normal';
  return {
    from, to, state: to < t.today ? 'over' : from > t.today ? 'ahead' : 'running', kind, workouts, practices, easy: all.filter((p) => !p.sport), days,
    minutes: days.length ? addUp([...workouts, ...practices, ...all.filter((p) => p.partOf)].map((x) => x.minutes)) : nothing,
    sets: workouts.length ? addUp(workouts.map((w) => w.sets)) : nothing,
    kilos: workouts.length ? addUp(workouts.map((w) => w.kilos)) : nothing,
    unloadedSets: workouts.reduce((s, w) => s + w.unloadedSets, 0),
    muscles: muscleSets(t, workouts), setsPlannedDone: workouts.reduce((s, w) => s + w.setsPlannedDone, 0), setsLeft: workouts.reduce((s, w) => s + w.setsLeft, 0), records: recordsBetween(t, from, to),
  };
}

export interface Usual {
  /** how many weeks it is worked out from (2 to 4) */
  weeks: number;
  workouts: number;
  /** absent when fewer than two of those weeks have all their sets written */
  sets?: number;
  kilos?: number;
  muscles?: Partial<Record<Muscle, number>>;
}
/**
 * What an ordinary week looks like: the mean of the last 4 weeks with a workout among the 8 before this one, light weeks,
 * the first days back and the very first week left out. Null until there are two, so nothing is compared too early.
 */
export function usualWeek(t: Training, day = t.today): Usual | null {
  const from = t.weekOf(day), weeks: Week[] = [];
  for (let i = 1; i <= 8 && weeks.length < 4; i++) {
    const w = week(t, addDays(from, -7 * i));
    if (w.workouts.length && w.kind === 'normal') weeks.push(w);
  }
  if (weeks.length < 2) return null;
  const mean = (xs: number[]) => Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10;
  const whole = weeks.filter((w) => w.sets.trust === 'whole'), weighed = weeks.filter((w) => w.kilos.trust === 'whole');
  return {
    weeks: weeks.length, workouts: mean(weeks.map((w) => w.workouts.length)),
    ...(whole.length >= 2 ? { sets: mean(whole.map((w) => w.sets.value!)), muscles: Object.fromEntries(MUSCLES.map((m) => [m, mean(whole.map((w) => w.muscles.sets[m] ?? 0))] as const).filter(([, n]) => n > 0)) } : {}),
    ...(weighed.length >= 2 ? { kilos: Math.round(mean(weighed.map((w) => w.kilos.value!))) } : {}),
  };
}

export interface Streak {
  /** weeks in a row with at least `target` sessions; this week counts once it gets there and never breaks it before it's over */
  weeks: number;
  target: number;
  /** sessions this week so far */
  thisWeek: number;
  /** weeks that got there among the last 12 finished ones (fewer when the first training is more recent), so one empty
   *  week does not wipe everything out */
  kept: number;
  of: number;
}
/** Weeks in a row with two sessions or more: workouts and sport practices alike. `paused` weeks (a break the person set) are stepped over. */
export function streak(t: Training, o: { target?: number; paused?: (from: string) => boolean } = {}): Streak {
  const target = o.target ?? 2, sessions = new Map<string, number>();
  for (const x of [...t.workouts, ...t.practices.filter((p) => p.sport)]) { const k = t.weekOf(x.day); sessions.set(k, (sessions.get(k) ?? 0) + 1); }
  const now = t.weekOf(t.today), first = t.firstDay ? t.weekOf(t.firstDay) : now, thisWeek = sessions.get(now) ?? 0;
  const past: boolean[] = [];
  for (let w = addDays(now, -7); w >= first; w = addDays(w, -7)) if ((sessions.get(w) ?? 0) >= target || !o.paused?.(w)) past.push((sessions.get(w) ?? 0) >= target);
  const broken = past.indexOf(false), recent = past.slice(0, 12);
  return { weeks: (broken < 0 ? past.length : broken) + (thisWeek >= target ? 1 : 0), target, thisWeek, kept: recent.filter(Boolean).length, of: recent.length };
}

// ── every workout there is ───────────────────────────────

export interface WorkoutMonth { month: string; workouts: Workout[] }
/** All finished workouts, the newest first, month by month ("2026-12"). `find`: only those with it in their name or in an exercise they had. */
export function workoutMonths(t: Training, o: { find?: string; lang?: 'en' | 'da' } = {}): WorkoutMonth[] {
  const q = fold(o.find ?? '').trim(), has = (s: string) => fold(s).includes(q), months: WorkoutMonth[] = [];
  const named = new Map<string, boolean>(), hit = (id: string) => named.get(id) ?? named.set(id, [t.info(id)].some((x) => has(x.name) || has(exerciseName(x, o.lang ?? 'en')))).get(id)!;
  for (const w of [...t.workouts].reverse()) {
    if (q && !has(w.name) && ![...w.lifts.map((l) => l.exerciseId), ...w.blank].some(hit)) continue;
    const month = w.day.slice(0, 7), last = months[months.length - 1];
    if (last?.month === month) last.workouts.push(w); else months.push({ month, workouts: [w] });
  }
  return months;
}
