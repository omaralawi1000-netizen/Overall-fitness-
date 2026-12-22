/** Heart rate while asleep: the one heart number the watch can carry over the nights. Rules: docs/health.md. */
import type { AnyRecord } from '../engine/model';
import { addDays } from '../engine/time';
import { knownNights, quantile, sum, type HealthClock } from './sleep';
import { trained } from './training';

const HOUR = 3600_000;
const READINGS = 20;
const HOURS_COVERED = 0.75;
export const USUAL_FROM = 7;
const AFTER_SPORT_NIGHTS = 5;
const CLEAR_BPM = 3;

/**
 * A night's average from the watch's readings, for the sync to store as `avgHr`. Every hour weighs the same, because the
 * watch reads more often when you move. Nothing under 20 readings or with over a quarter of the hours empty.
 */
export function asleepAverage(readings: { at: number; bpm: number }[], start: number, end: number): number | undefined {
  const mine = readings.filter((r) => r.at >= start && r.at < end && r.bpm >= 25 && r.bpm <= 220);
  const hours = new Map<number, number[]>();
  for (const r of mine) { const h = Math.floor((r.at - start) / HOUR); hours.set(h, [...(hours.get(h) ?? []), r.bpm]); }
  if (mine.length < READINGS || hours.size < HOURS_COVERED * Math.ceil((end - start) / HOUR)) return undefined;
  return Math.round(sum([...hours.values()].map((h) => sum(h) / h.length)) / hours.size);
}

export interface SleepingHeart {
  /** nights of the last 60 days that have one, oldest first */
  nights: { day: string; bpm: number }[];
  /** the middle of the nights before today, from seven of them */
  usual?: number;
  /** nights after a day with hard sport against all others. `clear`: at least 3 beats apart */
  afterHardSport?: { bpm: number; nights: number; otherBpm: number; others: number; clear: boolean };
}

export function sleepingHeart(records: AnyRecord[], c: HealthClock): SleepingHeart {
  const nights = knownNights(records, c).flatMap((n) => (n.avgHr !== undefined ? [{ day: n.day, bpm: n.avgHr }] : []));
  if (!nights.length) return { nights };
  const middle = (ns: typeof nights) => Math.round(quantile(ns.map((n) => n.bpm), 0.5));
  const earlier = nights.filter((n) => n.day < c.today);
  const hardDays = new Set(trained(records, c, addDays(nights[0].day, -1)).filter((t) => t.sport && t.hard).map((t) => t.day));
  const after = nights.filter((n) => hardDays.has(addDays(n.day, -1))), others = nights.filter((n) => !hardDays.has(addDays(n.day, -1)));
  return {
    nights,
    ...(earlier.length >= USUAL_FROM ? { usual: middle(earlier) } : {}),
    ...(after.length >= AFTER_SPORT_NIGHTS && others.length >= USUAL_FROM
      ? { afterHardSport: { bpm: middle(after), nights: after.length, otherBpm: middle(others), others: others.length, clear: Math.abs(middle(after) - middle(others)) >= CLEAR_BPM } } : {}),
  };
}
