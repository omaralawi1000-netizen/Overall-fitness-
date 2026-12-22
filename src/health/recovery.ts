/**
 * What is known about the body today, as facts with their own numbers. There is no readiness score, on purpose: with a
 * night on fewer than half the days and no resting heart rate or HRV, one number would be made up (docs/health.md).
 * `clear` means nothing measured stands out, never "ready". Nothing here says to train less.
 */
import type { ActivityType, AnyRecord, HealthDay, Session, Slot, WorkSet } from '../engine/model';
import { addDays } from '../engine/time';
import { countable, exerciseInfo } from '../engine/training';
import { sessionDay } from '../engine/workout';
import { sleepingHeart, USUAL_FROM } from './heart';
import { knownNights, live, quantile, sum, type HealthClock } from './sleep';
import { trained } from './training';

export type BodyNote =
  | { why: 'shortNight'; minutes: number }
  /** last night and the one before */
  | { why: 'shortNights'; minutes: [number, number] }
  | { why: 'sleepingHeart' | 'restHr'; bpm: number; usual: number }
  | { why: 'hrv'; ms: number; usual: number }
  /** the last seven days against the middle one of the weeks before with training in them */
  | { why: 'bigWeek'; minutes: number; usual: number; weeks: number }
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
const WEEKS_BACK = 8;
const WEEKS_NEEDED = 4;
const HARD_SPORT_MIN = 30;

export function bodyNow(records: AnyRecord[], c: HealthClock): BodyNow {
  const yesterday = addDays(c.today, -1);
  const notes: BodyNote[] = [], notChecked: BodyCheck[] = [];

  const nights = new Map(knownNights(records, c).map((n) => [n.day, n.minutes]));
  const last = nights.get(c.today), prior = nights.get(yesterday);
  if (last === undefined) notChecked.push('night');
  else if (prior !== undefined && last < SHORT_TWICE && prior < SHORT_TWICE) notes.push({ why: 'shortNights', minutes: [prior, last] });
  else if (last < SHORT_NIGHT) notes.push({ why: 'shortNight', minutes: last });

  const heart = sleepingHeart(records, c);
  const asleep = heart.nights.find((n) => n.day === c.today)?.bpm;
  if (asleep === undefined || heart.usual === undefined) notChecked.push('sleepingHeart');
  else if (asleep - heart.usual >= PULSE_OVER) notes.push({ why: 'sleepingHeart', bpm: asleep, usual: heart.usual });

  const days = live<HealthDay>(records, 'healthDay').filter((h) => h.day && h.day <= c.today && h.day >= addDays(c.today, -60)).sort((a, b) => a.updatedAt - b.updatedAt);
  const against = (key: 'restHr' | 'hrv') => {
    const by = new Map(days.flatMap((h) => (h[key] ? [[h.day!, h[key]!] as const] : [])));
    const now = by.get(c.today);
    by.delete(c.today);
    return now !== undefined && by.size >= USUAL_FROM ? { now: Math.round(now), usual: Math.round(quantile([...by.values()], 0.5)) } : undefined;
  };
  const rest = against('restHr'), hrv = against('hrv');
  if (!rest) notChecked.push('restHr');
  else if (rest.now - rest.usual >= PULSE_OVER) notes.push({ why: 'restHr', bpm: rest.now, usual: rest.usual });
  if (!hrv) notChecked.push('hrv');
  else if (hrv.now <= hrv.usual * HRV_SHARE) notes.push({ why: 'hrv', ms: hrv.now, usual: hrv.usual });

  const all = trained(records, c, addDays(c.today, -(7 * (WEEKS_BACK + 1) - 1)));
  const week = (i: number) => all.filter((t) => t.day > addDays(c.today, -7 * (i + 1)) && t.day <= addDays(c.today, -7 * i)).map((t) => t.minutes);
  // a week with nothing in it may be a week nobody logged, and one with a length missing was longer than it says
  const weeks = Array.from({ length: WEEKS_BACK }, (_, i) => week(i + 1)).filter((w) => w.length && !w.includes(undefined)).map((w) => sum(w as number[]));
  if (weeks.length < WEEKS_NEEDED) notChecked.push('week');
  else {
    const now = sum(week(0).map((m) => m ?? 0)), usual = Math.round(quantile(weeks, 0.5));
    if (now >= usual * BIG_WEEK && now - usual >= BIG_WEEK_EXTRA) notes.push({ why: 'bigWeek', minutes: now, usual, weeks: weeks.length });
  }
  const hard = all.filter((t) => t.sport && t.hard && t.day >= yesterday && (t.minutes ?? HARD_SPORT_MIN) >= HARD_SPORT_MIN).at(-1);
  if (hard) notes.push({ why: 'hardSport', type: hard.type!, ...(hard.name ? { name: hard.name } : {}), day: hard.day, ...(hard.minutes !== undefined ? { minutes: hard.minutes } : {}) });

  return { state: notes.length ? 'notable' : last === undefined ? 'unknown' : 'clear', notes, notChecked };
}

export interface MuscleRest {
  muscle: string;
  day: string;
  hoursAgo: number;
  /** working sets that day of exercises where it is the main muscle */
  sets: number;
  /** strength is usually back two to three days after hard sets; before, between and after that */
  guess: 'recovering' | 'maybe' | 'back';
  backFrom: number;
  backTo: number;
  estimate: true;
}

const HOUR = 3600_000;
const REST_DAYS_BACK = 14;
const HARD_SETS = 3;

/**
 * How long since each muscle last had three working sets or more in a day, shortest rest first. Only lifting: sport tires
 * muscles too, but nothing tells which. An own exercise without muscles isn't in it.
 */
export function muscleRest(records: AnyRecord[], c: HealthClock): MuscleRest[] {
  const sessions = new Set(live<Session>(records, 'session').filter((s) => (s.state === 'finished' || s.state === 'abandoned') && s.at > c.now - (REST_DAYS_BACK + 1) * 24 * HOUR).map((s) => s.id));
  const byId = new Map(records.map((r) => [r.id, r]));
  const main = new Map(live<Slot>(records, 'slot').filter((s) => sessions.has(s.sessionId)).map((s) => [s.id, exerciseInfo(s.exerciseId, byId).muscles[0]]));
  const seen = new Map<string, { last: number; sets: number }>();
  for (const s of live<WorkSet>(records, 'set')) {
    const muscle = main.get(s.slotId);
    if (!muscle || !countable(s) || s.done!.at > c.now) continue;
    const key = `${muscle}|${sessionDay(byId.get(s.sessionId) as Session)}`, had = seen.get(key);
    seen.set(key, { last: Math.max(had?.last ?? 0, s.done!.at), sets: (had?.sets ?? 0) + 1 });
  }
  const out = new Map<string, MuscleRest>();
  for (const [key, { last, sets }] of seen) {
    const [muscle, day] = key.split('|');
    const hours = (c.now - last) / HOUR;
    if (sets < HARD_SETS || hours > REST_DAYS_BACK * 24 || (out.get(muscle)?.hoursAgo ?? Infinity) <= hours) continue;
    out.set(muscle, { muscle, day, hoursAgo: Math.floor(hours), sets, guess: hours < 48 ? 'recovering' : hours < 72 ? 'maybe' : 'back', backFrom: last + 48 * HOUR, backTo: last + 72 * HOUR, estimate: true });
  }
  return [...out.values()].sort((a, b) => a.hoursAgo - b.hoursAgo);
}
