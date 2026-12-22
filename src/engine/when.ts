/**
 * When something logged by hand happened, and which day it belongs to. The day rules are DATA-MODEL.md §2:
 *
 * - `day` is the person's day: with a 04:00 day start, "Monday 01:30" is the night after Monday, so Tuesday on the clock.
 * - A clock time with no day is the last time the clock said that: "21:30", logged at 00:20, was yesterday evening.
 * - A day with no clock time keeps the time unknown: `at` is noon of that day, only so it sorts and stays on its day.
 *   It is never a time to show.
 * - Nothing can be logged ahead of now.
 */
import { dayKeyAt, isDayKey, addDays, wallClock } from './time';

export interface Clock { h: number; min: number }
export interface When { day?: string; start?: Clock }
export interface Moment {
  at: number;
  day: string;
  /** now: logged as it happened · clock: they said the time · day: only the day is known */
  known: 'now' | 'clock' | 'day';
}
export type WhenProblem = 'badDay' | 'badTime' | 'future';

const HOUR = 3_600_000;
const goodClock = (c: Clock) => Number.isInteger(c.h) && Number.isInteger(c.min) && c.h >= 0 && c.h < 24 && c.min >= 0 && c.min < 60;

/** The moment the person's `day` had this clock time. In the hour a clock change skips, the nearest hour still on that day. */
export function momentOn(day: string, c: Clock, tz: string, dayStart = 0): number {
  const [y, m, d] = (c.h < dayStart ? addDays(day, 1) : day).split('-').map(Number);
  const want = Date.UTC(y, m - 1, d, c.h, c.min);
  const offset = (t: number) => { const w = wallClock(t, tz); return Date.UTC(w.y, w.m - 1, w.d, w.h, w.min) - t; };
  // the zone's offset a day before and a day after: they differ only around a clock change
  const tries = [want - offset(want - 24 * HOUR), want - offset(want + 24 * HOUR)].sort((a, b) => a - b);
  return tries.find((t) => t + offset(t) === want) ?? tries.find((t) => dayKeyAt(t, tz, dayStart) === day) ?? tries[0];
}

/** Where a record with only a day sorts: its noon, or now when that is still ahead. */
export const noonOf = (day: string, tz: string, now: number) => Math.min(now, momentOn(day, { h: 12, min: 0 }, tz));

/** Can something this long have begun on that day and be over by now? */
export const fits = (day: string, lengthSec: number | undefined, tz: string, o: { now: number; dayStart: number }) =>
  o.now - (lengthSec ?? 0) * 1000 >= momentOn(day, { h: o.dayStart, min: 0 }, tz, o.dayStart);

/**
 * What they said about when → a moment and its day, or why it can't be. `lengthSec`: how long the thing took. A practice
 * just over counts on the day it began, so 90 minutes logged at 00:20 is the day before's.
 */
export function resolveWhen(w: When, o: { now: number; tz: string; dayStart: number; lengthSec?: number }): Moment | { why: WhenProblem } {
  const today = dayKeyAt(o.now, o.tz, o.dayStart);
  if (w.start && !goodClock(w.start)) return { why: 'badTime' };
  if (w.day !== undefined && !isDayKey(w.day)) return { why: 'badDay' };
  if (w.day !== undefined && w.day > today) return { why: 'future' };
  if (w.start) {
    const { h, min } = w.start;
    const on = (day: string): Moment => {
      const at = momentOn(day, w.start!, o.tz, o.dayStart), again = at + HOUR, c = wallClock(again, o.tz);
      // the hour that happens twice in October: with no day said, the later one, if it has been
      return { at: w.day === undefined && again <= o.now && c.h === h && c.min === min ? again : at, day, known: 'clock' };
    };
    const said = on(w.day ?? today);
    if (said.at <= o.now) return said;
    return w.day === undefined ? on(addDays(today, -1)) : { why: 'future' };
  }
  if (w.day === undefined) return { at: o.now, day: dayKeyAt(o.now - (o.lengthSec ?? 0) * 1000, o.tz, o.dayStart), known: 'now' };
  // a practice that long can't have begun on a day this young
  if (w.day === today && !fits(today, o.lengthSec, o.tz, o)) return { why: 'future' };
  if (w.day === today) return { at: o.now, day: today, known: 'now' };
  return { at: noonOf(w.day, o.tz, o.now), day: w.day, known: 'day' };
}

/**
 * A fix: the same record on another day or at another time, on the clock where it happened (a record keeps its own time
 * zone, so a workout from a trip stays on that trip's clock and days). No clock time: only the day is known.
 */
export function placeOn(day: string, clock: Clock | undefined, tz: string, o: { now: number; dayStart: number }): { at: number } | { why: WhenProblem } {
  if (clock && !goodClock(clock)) return { why: 'badTime' };
  if (!isDayKey(day)) return { why: 'badDay' };
  if (day > dayKeyAt(o.now, tz, o.dayStart)) return { why: 'future' };
  const at = clock ? momentOn(day, clock, tz, o.dayStart) : noonOf(day, tz, o.now);
  return at > o.now ? { why: 'future' } : { at };
}
