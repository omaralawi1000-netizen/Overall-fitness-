/**
 * What is known about the body today, as facts with their own numbers. There is no readiness score, on purpose: with a
 * night on fewer than half the days and no resting heart rate or HRV, one number would be made up (docs/health.md).
 * `clear` means nothing measured stands out, never "ready". Nothing here says to train less.
 */
import type { ActivityType, HealthDay } from '../engine/model';
import { addDays } from '../engine/time';
import { addUp, trainingDays, type Training } from '../progress/read';
import { clockTimes, hardSport } from './training';
import { sleepingHeart, USUAL_FROM } from './heart';
import { knownNights, live, nightUnder, quantile } from './sleep';

export type BodyNote =
  | { why: 'shortNight'; minutes: number }
  /** last night and the one before */
  | { why: 'shortNights'; minutes: [number, number] }
  | { why: 'sleepingHeart' | 'restHr'; bpm: number; usual: number }
  | { why: 'hrv'; ms: number; usual: number }
  /** the last seven days against the middle one of the weeks before with training in them */
  | { why: 'bigWeek'; minutes: number; atLeast?: true; usual: number; weeks: number }
  /** no `minutes`: how long it took isn't known, so say hard sport and nothing about its length */
  | { why: 'hardSport'; type: ActivityType; name?: string; day: string; minutes?: number };
export type BodyCheck = 'night' | 'sleepingHeart' | 'restHr' | 'hrv' | 'week';
export interface BodyNow {
  /** `unknown`: no known night, and nothing else stands out */
  state: 'clear' | 'notable' | 'unknown';
  notes: BodyNote[];
  /** what there was no data for today */
  notChecked: BodyCheck[];
}

const SHORT_NIGHT = 300;
const SHORT_TWICE = 360;
/** Omar's own thresholds of 19 Oct: a pulse 7 over the usual, HRV a quarter under it. */
const PULSE_OVER = 7;
const HRV_SHARE = 0.75;
const BIG_WEEK = 1.5;
const BIG_WEEK_EXTRA = 60;
/** Under two hours a usual week is more often a log that had just begun than how somebody trains. */
const USUAL_WEEK_FROM = 120;
const WEEKS_BACK = 8;
const WEEKS_NEEDED = 4;
const HARD_SPORT_MIN = 30;

export function bodyNow(t: Training): BodyNow {
  const notes: BodyNote[] = [], notChecked: BodyCheck[] = [];
  const { today, nights: known } = knownNights(t.records, t);

  // the night itself: a nap later in the day doesn't make a short night longer
  const [prior, last] = [addDays(today, -1), today].map((d) => known.find((n) => n.day === d));
  const short = (n: typeof last, limit: number) => (n ? nightUnder(n, limit) : { under: 'unknown' as const, minutes: 0 });
  const [a, b] = [short(prior, SHORT_TWICE), short(last, SHORT_TWICE)], veryShort = short(last, SHORT_NIGHT).under;
  if (a.under === true && b.under === true) notes.push({ why: 'shortNights', minutes: [a.minutes, b.minutes] });
  else if (veryShort === true) notes.push({ why: 'shortNight', minutes: b.minutes });
  const checked = notes.length > 0 || veryShort === false;
  if (!checked) notChecked.push('night');

  const heart = sleepingHeart(t);
  const asleep = heart.nights.find((n) => n.day === today)?.bpm;
  if (asleep === undefined || heart.usual === undefined) notChecked.push('sleepingHeart');
  else if (asleep - heart.usual >= PULSE_OVER) notes.push({ why: 'sleepingHeart', bpm: asleep, usual: heart.usual });

  const days = live<HealthDay>(t.records, 'healthDay').filter((h) => h.day && h.day <= today && h.day >= addDays(today, -60)).sort((a, b) => a.updatedAt - b.updatedAt);
  const against = (key: 'restHr' | 'hrv') => {
    const by = new Map(days.flatMap((h) => (h[key] ? [[h.day!, h[key]!] as const] : [])));
    const now = by.get(today);
    by.delete(today);
    // Samsung Health shares neither with other apps (docs/health.md): what never comes isn't something that is missing today
    if (now === undefined && !by.size) return 'never' as const;
    return now !== undefined && by.size >= USUAL_FROM ? { now: Math.round(now), usual: Math.round(quantile([...by.values()], 0.5)) } : undefined;
  };
  const rest = against('restHr'), hrv = against('hrv');
  if (!rest) notChecked.push('restHr');
  else if (rest !== 'never' && rest.now - rest.usual >= PULSE_OVER) notes.push({ why: 'restHr', bpm: rest.now, usual: rest.usual });
  if (!hrv) notChecked.push('hrv');
  else if (hrv !== 'never' && hrv.now <= hrv.usual * HRV_SHARE) notes.push({ why: 'hrv', ms: hrv.now, usual: hrv.usual });

  // training goes by the app's day, which a late evening still belongs to
  const week = (i: number) => {
    const ds = trainingDays(t, addDays(t.today, -7 * i - 6), addDays(t.today, -7 * i));
    return { ...addUp(ds.map((d) => d.minutes)), lifting: ds.some((d) => d.workouts.length), sport: ds.some((d) => d.practices.length) };
  };
  const now = week(0), minutes = now.value ?? 0;
  // a week with nothing in it may be a week nobody logged, one with a length missing was longer than it says, and one
  // without the lifting (or sport) this week has may be from before that was logged
  const weeks = Array.from({ length: WEEKS_BACK }, (_, i) => week(i + 1)).filter((w) => w.trust === 'whole' && (w.lifting || !now.lifting) && (w.sport || !now.sport)).map((w) => w.value!);
  const middle = weeks.length >= WEEKS_NEEDED ? quantile(weeks, 0.5) : 0, usual = middle >= USUAL_WEEK_FROM ? middle : undefined;
  if (usual !== undefined && minutes >= usual * BIG_WEEK && minutes - usual >= BIG_WEEK_EXTRA) {
    notes.push({ why: 'bigWeek', minutes, ...(now.trust === 'atLeast' ? { atLeast: true as const } : {}), usual: Math.round(usual), weeks: weeks.length });
  } else if (usual === undefined || now.trust !== 'whole') notChecked.push('week');
  const hard = hardSport(t).filter((p) => p.hard && p.day >= addDays(t.today, -1) && (p.minutes.value ?? HARD_SPORT_MIN) >= HARD_SPORT_MIN).at(-1);
  if (hard) notes.push({ why: 'hardSport', type: hard.type, ...(hard.name ? { name: hard.name } : {}), day: hard.day, ...(hard.minutes.value !== null ? { minutes: hard.minutes.value } : {}) });

  return { state: notes.length ? 'notable' : checked ? 'clear' : 'unknown', notes, notChecked };
}

export interface MuscleRest {
  muscle: string;
  /** the last day with three working sets or more for it */
  day: string;
  /** since the last of those sets; absent when only the day is known */
  hoursAgo?: number;
  dayOnly?: true;
  /** that day, counted as everywhere: 1 for the main muscle, a half for each other one */
  sets: number;
  /** strength is usually back two to three days after hard sets: that time is not here yet, about now, or passed.
   * Absent when only the day is known and it could be either */
  usualTime?: 'notYet' | 'aboutNow' | 'passed';
  estimate: true;
}

const HOUR = 3600_000;
const REST_DAYS_BACK = 14;
const HARD_SETS = 3;
const band = (hours: number) => (hours < 48 ? 'notYet' as const : hours < 72 ? 'aboutNow' as const : 'passed' as const);

/**
 * How long since each muscle had real work, shortest first. Only lifting: sport tires muscles too, but nothing tells which.
 * It is time that passed, never how recovered somebody is.
 */
export function muscleRest(t: Training): MuscleRest[] {
  const out = new Map<string, MuscleRest & { hours: number }>(), times = clockTimes(t);
  for (const d of trainingDays(t, addDays(t.today, -REST_DAYS_BACK), t.today).reverse()) {
    for (const [muscle, sets] of Object.entries(d.muscles.sets)) {
      if (sets < HARD_SETS || out.has(muscle)) continue;
      const worked = d.workouts.filter((w) => w.lifts.some((l) => t.info(l.exerciseId).muscles.includes(muscle)));
      const last = Math.max(...worked.flatMap((w) => w.lifts.filter((l) => t.info(l.exerciseId).muscles.includes(muscle)).flatMap((l) => l.sets.map((s) => s.at))));
      const hours = Math.max(0, (t.now - last) / HOUR);
      const timed = worked.every((w) => times.has(w.id));
      // a day without a time stands at noon, and it may run until the day starts next morning, on a day of 25 hours
      const usualTime = timed || band(hours - 20) === band(hours + 13) ? { usualTime: band(hours) } : {};
      out.set(muscle, { muscle, day: d.day, ...(timed ? { hoursAgo: Math.floor(hours) } : { dayOnly: true as const }), sets, ...usualTime, estimate: true, hours });
    }
  }
  return [...out.values()].sort((a, b) => a.hours - b.hours).map(({ hours: _, ...m }) => m);
}
