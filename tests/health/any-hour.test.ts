import { describe, expect, it } from 'vitest';
import { trainingFacts } from '../../src/coach/training-facts';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { nightOn, sleepNow, type LastNight } from '../../src/health/sleep';
import { cards } from '../../src/home/cards';
import { readDay } from '../../src/home/today';
import { TODAY, TZ, at, before, clock, healthDay, night } from './made';

/**
 * Sleep at any hour (Omar's Samsung, 30 Dec): asleep 07:12 to 10:03 and Health said "Not measured". Whatever sleep there is
 * is said, and Sleep and recovery, Your log, Home and the Coach read the same minutes.
 */
const usual = before(9, '23:30', '07:30', 2);
const minutesOf = (n: LastNight | undefined) => (n?.state === 'known' ? n.night.minutes : n?.state === 'partial' ? n.recordedMin + (n.napMin ?? 0) : n && 'napMin' in n ? n.napMin : undefined);
function everywhere(records: AnyRecord[], time = '18:00') {
  const c = clock(time), now = sleepNow(records, c).lastNight, coach = trainingFacts(records, { today: TODAY, dayStart: 0, now: c.now, tz: TZ } as never).latestSleep;
  expect(nightOn(records, TODAY, c)).toEqual(now);
  expect(readDay(records, { now: c.now, tz: TZ, lang: 'en' }).sleep.lastNight).toEqual(now);
  expect(coach).toMatchObject({ day: TODAY, hours: Math.round(minutesOf(now)! / 6) / 10 });
  return now;
}

describe('sleep at any hour', () => {
  it('a normal night, and one with a nap after it', () => {
    expect(everywhere([...usual, night(TODAY, '23:40', '07:20')])).toMatchObject({ state: 'known', night: { minutes: 460 } });
    expect(everywhere([...usual, night(TODAY, '23:40', '07:20'), night(TODAY, '14:00', '15:10')])).toMatchObject({ state: 'known', night: { minutes: 530, napMin: 70, start: at('2026-12-09', '23:40'), end: at(TODAY, '07:20') } });
    // a doze after breakfast is a nap when there was a night
    expect(everywhere([...usual, night(TODAY, '23:40', '05:00'), night(TODAY, '08:00', '10:30')])).toMatchObject({ state: 'known', night: { minutes: 470, napMin: 150 } });
  });

  it('only a late morning sleep: it is that day’s night', () => {
    for (const [from, to, minutes] of [['07:12', '10:03', 171], ['06:23', '08:40', 137], ['11:00', '13:00', 120]] as const) {
      expect(everywhere([...usual, night(TODAY, from, to)])).toMatchObject({ state: 'known', night: { minutes, start: at(TODAY, from), end: at(TODAY, to) } });
    }
    // old Aven kept the day's total with its times, less the time awake
    expect(everywhere([...usual, healthDay(TODAY, { sleepMin: 129, sleepStart: at(TODAY, '06:23'), sleepEnd: at(TODAY, '08:40') })])).toMatchObject({ state: 'known', night: { minutes: 129 } });
    // a short doze in the morning isn't a night, but it is said
    expect(everywhere([...usual, night(TODAY, '09:00', '09:40')])).toEqual({ state: 'missing', napMin: 40 });
  });

  it('a night in two pieces is one night, however long the time up between them', () => {
    expect(everywhere([...usual, night(TODAY, '23:00', '02:00'), night(TODAY, '05:30', '09:00')])).toMatchObject({ state: 'known', night: { minutes: 390, awakeMin: 210, start: at('2026-12-09', '23:00'), end: at(TODAY, '09:00') } });
    expect(everywhere([...usual, night(TODAY, '02:00', '04:00'), night(TODAY, '08:00', '10:30')])).toMatchObject({ state: 'known', night: { minutes: 270, awakeMin: 240 } });
    expect(everywhere([...usual, night(TODAY, '23:00', '02:00'), night(TODAY, '05:30', '09:00')])).not.toHaveProperty('night.napMin');
    // a whole night and a long sleep in the morning after it stay two
    expect(everywhere([...usual, night(TODAY, '00:30', '07:00'), night(TODAY, '10:00', '13:30')])).toMatchObject({ night: { minutes: 600, napMin: 210, end: at(TODAY, '07:00') } });
  });

  it('a piece of the night keeps its minutes, with the nap beside it', () => {
    expect(everywhere([...usual, night(TODAY, '02:00', '04:10')])).toEqual({ state: 'partial', recordedMin: 130 });
    expect(everywhere([...usual, night(TODAY, '02:00', '04:10'), night(TODAY, '14:00', '15:00')])).toEqual({ state: 'partial', recordedMin: 130, napMin: 60 });
  });

  it('a sleep over the hour the day starts belongs to the day he got up, also for the Coach', () => {
    const records = [...usual, night(addDays(TODAY, -1), '23:30', '07:30'), night(TODAY, '22:00', '03:45')];
    for (const time of ['03:50', '04:10', '12:00']) {
      const now = at(TODAY, time), app = time < '04:00' ? addDays(TODAY, -1) : TODAY;
      expect(sleepNow(records, { today: app, now, tz: TZ }).latest!.night).toMatchObject({ day: TODAY, minutes: 345 });
      expect(trainingFacts(records, { today: app, dayStart: 4, now, tz: TZ } as never).latestSleep).toMatchObject({ day: TODAY, hours: 5.8 });
    }
  });

  it('reads an old night the same from today as from its own day', () => {
    // three hours and a quarter, with the usual wake time only known from the nights that came after it
    const day = addDays(TODAY, -3), records = [night(day, '01:00', '04:17'), ...before(12, '23:30', '07:30', 4), night(TODAY, '23:30', '07:30')];
    const now = sleepNow(records, clock()), seen = nightOn(records, day, clock());
    expect(seen).toEqual({ state: 'partial', recordedMin: 197 });
    expect(now.week.nights).toBe(4);
    expect(nightOn(records, day, { now: at(day, '20:00'), tz: TZ })).toEqual(seen);
    const later = [night('2026-12-07', '01:00', '04:17'), ...before(2, '23:30', '07:30', 1)];
    expect(sleepNow(later.slice(0, 1), clock()).latest!.night.minutes).toBe(197);
    expect(nightOn(later.slice(0, 1), '2026-12-07', clock())).toMatchObject({ state: 'known', night: { minutes: 197 } });
  });

  it('says the minutes on Home too, never "no sleep"', () => {
    const say = (records: AnyRecord[], lang: 'en' | 'da' = 'en') => cards(readDay(records, { now: at(TODAY, '18:00'), tz: TZ, lang })).sleep;
    expect(say([...usual, night(TODAY, '02:00', '04:10')]).say[0]).toBe('Your watch got 2 h 10 of last night. There may be more.');
    expect(say([...usual, night(TODAY, '14:00', '15:20')]).say[0]).toBe('You slept 1 h 20 in the day. Your watch has no night.');
    expect(say([...usual]).say[0]).toBe('Your watch has no sleep from last night.');
  });
});
