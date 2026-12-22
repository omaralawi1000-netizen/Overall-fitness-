/** Heart rate while asleep: the one heart number the watch can carry over the nights. Rules: docs/health.md. */
import type { SleepStage } from '../engine/model';
import { addDays } from '../engine/time';
import type { Training } from '../progress/read';
import { apart } from './compare';
import { hardSport } from './training';
import { knownNights, quantile, sum } from './sleep';

const HOUR = 3600_000, MIN = 60_000;
/** Sport longer than this before falling asleep has another night in between. */
const SAME_DAY = 18 * HOUR;
const READINGS = 20;
const HOURS_COVERED = 0.75;
export const USUAL_FROM = 7;
const AFTER_SPORT_NIGHTS = 5;
const CLEAR_BPM = 3;

/**
 * A night's average from the watch's readings, for the sync to store as `avgHr`. Every hour weighs the same, because the
 * watch reads more often when you move. Nothing under 20 readings or with over a quarter of the hours empty.
 * With the stages it leaves out lying awake; without them it is the average from falling asleep to getting up.
 */
export function asleepAverage(readings: { at: number; bpm: number }[], start: number, end: number, stageList: SleepStage[] = []): number | undefined {
  const awake = stageList.filter((s) => s.stage === 'awake'), asleep = end - start - sum(awake.map((s) => s.min * MIN));
  const mine = readings.filter((r) => r.at >= start && r.at < end && !awake.some((s) => r.at >= s.at && r.at < s.at + s.min * MIN) && r.bpm >= 25 && r.bpm <= 220);
  const hours = new Map<number, number[]>();
  for (const r of mine) { const h = Math.floor((r.at - start) / HOUR); hours.set(h, [...(hours.get(h) ?? []), r.bpm]); }
  if (mine.length < READINGS || hours.size < HOURS_COVERED * Math.ceil(asleep / HOUR)) return undefined;
  return Math.round(sum([...hours.values()].map((h) => sum(h) / h.length)) / hours.size);
}

export interface SleepingHeart {
  /** nights of the last 60 days that have one, oldest first */
  nights: { day: string; bpm: number }[];
  /** the middle of the nights before today, from seven of them */
  usual?: number;
  /**
   * The middle of the nights after a day with hard sport, and of those after a day with no sport or easy sport. A night
   * after sport of unknown effort is in neither. `clear`: 3 beats apart or more, and more than the nights jump by themselves.
   */
  afterHardSport?: { bpm: number; nights: number; otherBpm: number; others: number; clear: boolean };
}

export function sleepingHeart(t: Training): SleepingHeart {
  const { today, nights: known } = knownNights(t.records, t);
  const nights = known.flatMap((n) => (n.avgHr !== undefined ? [{ day: n.day, bpm: n.avgHr, start: n.start }] : []));
  const middle = (xs: number[]) => Math.round(quantile(xs, 0.5));
  const earlier = nights.filter((n) => n.day < today).map((n) => n.bpm);
  const sport = hardSport(t);
  // by the clock when both have one, otherwise the day before the morning it ended
  const sportBefore = (n: (typeof nights)[number]) => sport.filter((p) => (p.startAt !== undefined && n.start !== undefined
    ? p.startAt < n.start && n.start - p.startAt <= SAME_DAY : p.day === addDays(n.day, -1)));
  const after: number[] = [], others: number[] = [];
  for (const n of nights) {
    const effort = sportBefore(n).map((p) => p.hard);
    if (effort.includes(true)) after.push(n.bpm); else if (!effort.includes(undefined)) others.push(n.bpm);
  }
  const compare = () => {
    const { by, margin } = apart(after, others);
    return { bpm: middle(after), nights: after.length, otherBpm: middle(others), others: others.length, clear: Math.abs(middle(after) - middle(others)) >= CLEAR_BPM && Math.abs(by) > margin };
  };
  return {
    nights: nights.map(({ day, bpm }) => ({ day, bpm })),
    ...(earlier.length >= USUAL_FROM ? { usual: middle(earlier) } : {}),
    ...(after.length >= AFTER_SPORT_NIGHTS && others.length >= USUAL_FROM ? { afterHardSport: compare() } : {}),
  };
}
