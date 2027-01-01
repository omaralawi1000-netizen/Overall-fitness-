import { describe, expect, it } from 'vitest';
import { trainingFacts } from '../../src/coach/training-facts';
import type { AnyRecord } from '../../src/engine/model';
import { addDays, dayKeyAt } from '../../src/engine/time';
import { nightFromStages, nightOn, sleepNow } from '../../src/health/sleep';
import { TODAY, TZ, at, before, clock, healthDay, night } from './made';

const now = (records: AnyRecord[], time = '12:00') => sleepNow(records, clock(time));

describe('last night', () => {
  it('knows a night by the morning it ended', () => {
    const s = now([night(TODAY, '23:00', '07:00')]);
    expect(s.lastNight).toMatchObject({ state: 'known', night: { day: TODAY, minutes: 480, start: at('2026-12-09', '23:00'), end: at(TODAY, '07:00') } });
  });

  it('gives no score and no hours for a night that is not there, and says how old the latest one is', () => {
    const s = now([night('2026-12-07', '23:00', '06:30')]);
    expect(s.lastNight).toEqual({ state: 'missing' });
    expect(s.score).toBeUndefined();
    expect(s.latest).toMatchObject({ ageDays: 3, night: { day: '2026-12-07', minutes: 450 } });
  });

  it('has nothing to show for somebody without a watch', () => {
    expect(now([])).toEqual({ lastNight: { state: 'missing' }, nightsToNormal: 7, week: { nights: 0, of: 7, from: '2026-12-04', to: TODAY } });
  });

  it('says "not yet" early in the day, and "missing" an hour after the usual time to wake', () => {
    const usual = before(7, '23:00', '07:00');
    expect(now(usual, '07:30').lastNight.state).toBe('notYet');
    expect(now(usual, '08:30').lastNight.state).toBe('missing');
    expect(now([], '09:00').lastNight.state).toBe('notYet');
  });

  it('is missing, never "not yet", for a day that has passed', () => {
    expect(sleepNow([], { today: '2026-12-09', now: at(TODAY, '01:00'), tz: TZ }).lastNight.state).toBe('missing');
  });

  it('takes awake minutes off when the watch gave no total', () => {
    expect(now([night(TODAY, '23:00', '07:00', { awakeMin: 30 })]).lastNight).toMatchObject({ night: { minutes: 450, awakeMin: 30 } });
  });

  it('ignores deleted nights, nights that end in the future and impossible ones', () => {
    const gone = night(TODAY, '23:00', '07:00', { deleted: { at: 1, by: 'x' } });
    expect(now([gone, night(TODAY, '13:00', '14:00'), night(TODAY, '09:00', '09:00'), night(TODAY, '23:00', '07:00', { minutes: 900 })]).lastNight.state).toBe('missing');
  });

  it('counts a wake-up at 03:45 as today even when the day starts at 04:00', () => {
    const wake = at(TODAY, '03:45');
    expect(dayKeyAt(wake, TZ, 4)).toBe('2026-12-09');
    expect(now([night(TODAY, '20:00', '03:45')]).lastNight).toMatchObject({ state: 'known', night: { minutes: 465 } });
  });

  it('measures a night across the clock change by the time that really passed', () => {
    // 25 Oct 2026: 03:00 becomes 02:00, so 23:00 to 07:00 is nine hours
    const start = Date.parse('2026-10-24T23:00:00+02:00'), end = Date.parse('2026-10-25T07:00:00+01:00');
    const s = sleepNow([night(TODAY, '23:00', '07:00', { start, end, minutes: undefined })], { today: '2026-10-25', now: end + 3600_000, tz: TZ });
    expect(s.lastNight).toMatchObject({ night: { minutes: 540 } });
  });
});

describe('a day with more than one sleep', () => {
  it('adds a nap to the day and keeps the bed times of the night', () => {
    const s = now([night(TODAY, '23:30', '05:30'), night(TODAY, '13:00', '14:00')], '15:00');
    expect(s.lastNight).toMatchObject({ night: { minutes: 420, napMin: 60, start: at('2026-12-09', '23:30'), end: at(TODAY, '05:30') } });
  });

  it('reads a night broken by an hour awake as one night', () => {
    const s = now([night(TODAY, '23:00', '03:00'), night(TODAY, '04:00', '07:00')]);
    expect(s.lastNight).toMatchObject({ night: { minutes: 420, awakeMin: 60, start: at('2026-12-09', '23:00'), end: at(TODAY, '07:00') } });
    expect(s.lastNight).not.toHaveProperty('night.napMin');
  });

  it('does not take an afternoon nap for a night', () => {
    expect(now([night(TODAY, '13:00', '15:00')], '16:00').lastNight).toEqual({ state: 'missing', napMin: 120 });
  });
});

describe('records that cannot be the whole truth', () => {
  it('calls two hours in the middle of the night a piece of a night, with no score', () => {
    const s = now([night(TODAY, '02:00', '04:10')]);
    expect(s.lastNight).toEqual({ state: 'partial', recordedMin: 130 });
    expect(s.score).toBeUndefined();
    expect(s.week.nights).toBe(0);
  });

  it('doubts a night that stops hours before the usual time to wake, today and in the averages', () => {
    const usual = before(7, '23:00', '07:00', 2);
    const s = now([night(TODAY, '23:00', '03:00'), night('2026-12-09', '23:00', '03:30'), ...usual]);
    expect(s.lastNight).toEqual({ state: 'partial', recordedMin: 240 });
    expect(s.week).toMatchObject({ nights: 5, avgMin: 480 });
    // four hours up to the usual time is a short night, and so is one the person wrote down
    expect(now([night(TODAY, '03:00', '07:00'), ...usual]).score!.points).toBeLessThan(32);
    expect(now([night(TODAY, '23:00', '03:00', { source: 'tap' }), ...usual]).lastNight.state).toBe('known');
  });

  it('believes a very short night when they get up that early more often', () => {
    const usual = before(12, '23:30', '07:00', 1).filter((_, i) => ![1, 2].includes(i)), early = [2, 3].map((i) => night(addDays(TODAY, -i), '23:30', '03:40'));
    expect(now([night(TODAY, '23:30', '03:50'), ...early, ...usual]).lastNight).toMatchObject({ state: 'known', night: { minutes: 260 } });
    const weekly = [7, 14].map((i) => night(addDays(TODAY, -i), '23:30', '03:40')), rest = before(20, '23:30', '07:00').filter((_, i) => ![6, 13].includes(i));
    expect(now([night(TODAY, '23:30', '03:50'), ...weekly, ...rest]).lastNight.state).toBe('known');
  });

  it('believes two hours when the person said so', () => {
    expect(now([night(TODAY, '02:00', '04:00', { source: 'tap' })]).lastNight).toMatchObject({ state: 'known', night: { minutes: 120 } });
  });

  it('counts the same night from two apps once', () => {
    expect(now([night(TODAY, '23:00', '07:00'), night(TODAY, '23:00', '07:00')]).lastNight).toMatchObject({ night: { minutes: 480 } });
  });

  it('prefers the source that saw the stages, and the person above both', () => {
    const phone = night(TODAY, '22:00', '08:00');
    const watch = night(TODAY, '23:00', '07:00', { minutes: 440, deepMin: 80, remMin: 100, lightMin: 260, awakeMin: 40 });
    const own = night(TODAY, '23:30', '06:30', { source: 'coach' });
    expect(now([phone, watch]).lastNight).toMatchObject({ night: { minutes: 440, stages: { deep: 80, rem: 100, light: 260 } } });
    expect(now([phone, watch, own]).lastNight).toMatchObject({ night: { minutes: 420 } });
  });

  it('gives no hours when two equal sources disagree', () => {
    const s = now([night(TODAY, '22:00', '08:00'), night(TODAY, '00:30', '06:00')]);
    expect(s.lastNight).toEqual({ state: 'conflict', minutes: [330, 600] });
    expect(s.score).toBeUndefined();
  });
});

describe('days brought over from old Aven', () => {
  it('reads the night from the day it is written on', () => {
    const s = now([healthDay(TODAY, { sleepMin: 430, awakeMin: 20, deepMin: 70, remMin: 90, lightMin: 270, sleepStart: at('2026-12-09', '23:10'), sleepEnd: at(TODAY, '06:40') })]);
    expect(s.lastNight).toMatchObject({ state: 'known', night: { minutes: 430, awakeMin: 20, stages: { deep: 70, rem: 90, light: 270 }, end: at(TODAY, '06:40') } });
  });

  it('keeps a total that is longer than its night: old Aven added naps to it', () => {
    const s = now([healthDay(TODAY, { sleepMin: 500, sleepStart: at(TODAY, '00:00'), sleepEnd: at(TODAY, '07:00') })]);
    expect(s.lastNight).toMatchObject({ night: { minutes: 500, napsInside: true } });
  });

  it('uses a night record before the total of the same day', () => {
    expect(now([healthDay(TODAY, { sleepMin: 300 }), night(TODAY, '23:00', '07:00')]).lastNight).toMatchObject({ night: { minutes: 480 } });
  });
});

describe('your normal', () => {
  it('needs seven nights before today', () => {
    const s = now([...before(6, '23:00', '07:00'), night(TODAY, '23:00', '07:00')]);
    expect(s.normal).toBeUndefined();
    expect(s.nightsToNormal).toBe(1);
  });

  it('is the middle night with the usual range, and says which nights it stands on', () => {
    const lengths = ['04:00', '05:00', '06:00', '06:30', '07:00', '07:30', '08:00'];
    const s = now(lengths.map((to, i) => night(addDays(TODAY, -(i + 1)), '23:00', to)));
    expect(s.normal).toMatchObject({ minutes: 450, low: 390, high: 495, nights: 7, from: '2026-12-03', to: '2026-12-09' });
    expect(s.nightsToNormal).toBe(0);
  });

  it('finds the usual bedtime on both sides of midnight', () => {
    const s = now([...before(4, '23:40', '07:00'), ...before(3, '00:20', '08:00', 5)]);
    expect(s.normal).toMatchObject({ bed: 23 * 60 + 40, wake: 7 * 60 });
    expect(now([...before(4, '00:20', '07:00'), ...before(4, '23:40', '07:00', 5)]).normal!.bed).toBe(0);
  });

  it('works for somebody who sleeps by day', () => {
    const s = now([night(TODAY, '08:30', '15:30'), ...before(4, '08:00', '15:40'), ...before(4, '08:20', '16:00', 5)], '16:30');
    expect(s.normal).toMatchObject({ bed: 8 * 60 + 10, wake: 15 * 60 + 50 });
    expect(s.score!.off.map((o) => o.why)).toEqual(['short']);
  });

  it('finds the usual time to wake on both sides of noon', () => {
    expect(now([...before(4, '03:00', '11:40'), ...before(4, '04:00', '12:20', 5)]).normal!.wake).toBe(12 * 60);
  });

  it('takes the last 60 days, and looks half a year back only when they hold too few', () => {
    expect(now([...before(7, '23:00', '07:00'), ...before(30, '03:00', '12:00', 61)]).normal).toMatchObject({ nights: 7, wake: 7 * 60 });
    expect(now(before(7, '23:00', '07:00', 58)).normal).toMatchObject({ nights: 7 });
    expect(now(before(7, '23:00', '07:00', 178)).nightsToNormal).toBe(4);
  });

  it('a few pieces of nights are no usual night (Omar’s Samsung, 30 Dec: 2 h 38 from eight of them)', () => {
    const pieces = [...before(4, '07:20', '10:00'), ...before(4, '09:00', '11:45', 5)];
    expect(now(pieces)).not.toHaveProperty('normal');
    expect(now(pieces).nightsToNormal).toBe(9);
    expect(now(pieces).week.nights).toBe(6);
    // the months before on the old phone say what is usual, and the pieces don't touch it
    expect(now([...pieces, ...before(40, '23:30', '07:00', 70)]).normal).toMatchObject({ minutes: 450, low: 450, high: 450, nights: 40, short: 8 });
    // seven whole nights are enough beside a few short ones
    expect(now([...before(3, '07:20', '10:00'), ...before(7, '23:30', '07:00', 4)]).normal).toMatchObject({ minutes: 450 });
  });
});

describe('your normal with short nights in it', () => {
  it('comes from the full nights alone: length, range and times', () => {
    const full = before(14, '23:00', '06:00'), short = before(5, '03:30', '06:45', 15);
    const { normal } = now([...full, ...short]);
    expect(normal).toMatchObject({ minutes: 420, low: 420, high: 420, bed: 23 * 60, wake: 6 * 60, nights: 14, timedNights: 14, short: 5 });
    expect(now(full).normal).not.toHaveProperty('short');
  });
  it('is the true short number for somebody who sleeps that little, watch or typed', () => {
    expect(now([...before(12, '02:30', '06:00'), ...before(5, '00:00', '06:30', 13)]).normal).toMatchObject({ minutes: 210, nights: 17, wake: 6 * 60 });
    expect(now(before(9, '03:00', '06:00')).normal).toMatchObject({ minutes: 180, nights: 9 });
    const typed = Array.from({ length: 8 }, (_, i) => night(addDays(TODAY, -(i + 1)), '03:30', '06:00', { source: 'tap' }));
    expect(now(typed).normal).toMatchObject({ minutes: 150, nights: 8 });
  });
  it('is nobody’s usual when the watch runs out early every night, or is put on in the morning', () => {
    expect(now(before(12, '23:00', '02:30'))).not.toHaveProperty('normal');
    expect(now(before(12, '06:30', '10:00'))).not.toHaveProperty('normal');
    // and such pieces stay out of a short sleeper's number too
    expect(now([...before(10, '02:30', '06:00'), ...before(4, '06:30', '10:00', 11)]).normal).toMatchObject({ minutes: 210, nights: 10, short: 4 });
  });
});

describe('the last seven days', () => {
  it('averages the nights it has and says how many', () => {
    const s = now([night(TODAY, '23:00', '07:00'), night('2026-12-08', '23:00', '05:00'), night('2026-12-04', '23:00', '04:30'), night('2026-12-03', '23:00', '10:00')]);
    expect(s.week).toEqual({ nights: 3, of: 7, from: '2026-12-04', to: TODAY, avgMin: 390, under6h: 1 });
  });

  it('gives no average under three nights', () => {
    expect(now([night(TODAY, '23:00', '07:00'), night('2026-12-08', '23:00', '05:00')]).week).toEqual({ nights: 2, of: 7, from: '2026-12-04', to: TODAY });
  });

  it('agrees with what the Coach says about the same nights', () => {
    const records = [night(TODAY, '23:00', '07:00'), night('2026-12-09', '23:00', '05:15'), night('2026-12-09', '14:00', '14:45'), healthDay('2026-12-07', { sleepMin: 405 })];
    const coach = trainingFacts(records, { ...clock(), dayStart: 0 }).sleep!;
    const { week } = now(records);
    expect([week.nights, Math.round(week.avgMin! / 6) / 10, week.under6h]).toEqual([coach.nights, coach.avgHours, coach.under6]);
  });
});

describe('the sleep score', () => {
  const score = (records: AnyRecord[], need?: number) => sleepNow(records, clock(), need).score;

  it.each([['07:00', 100], ['06:30', 90], ['06:00', 80], ['05:00', 62], ['04:00', 46], ['03:00', 31], ['02:00', 19], ['09:00', 100]])('23:00 to %s is %i', (to, points) => {
    expect(score([night(TODAY, '23:00', to)])).toMatchObject({ points, estimate: true, day: TODAY });
  });

  it('measures against your own need when you set one', () => {
    expect(score([night(TODAY, '23:00', '06:00')], 420)!.points).toBe(100);
  });

  it('takes up to 10 off for lying awake, and none for the half hour everybody has', () => {
    const awake = (min: number) => score([night(TODAY, '22:00', '08:00', { minutes: 480, awakeMin: min })])!;
    expect(awake(30)).toMatchObject({ points: 100, off: [] });
    expect(awake(60)).toMatchObject({ points: 95, off: [{ why: 'awake', points: 5, minutes: 60 }] });
    expect(awake(120).points).toBe(90);
  });

  it('takes up to 10 off for sleeping far from your usual time, once it knows it', () => {
    const late = night(TODAY, '03:00', '11:00');
    expect(score([late])!.points).toBe(100);
    expect(score([late, ...before(6, '23:00', '07:00')])!.points).toBe(100);
    expect(score([late, ...before(7, '23:00', '07:00')])).toMatchObject({ points: 90, off: [{ why: 'time', points: 10, minutes: 240 }] });
    expect(score([night(TODAY, '01:00', '09:00'), ...before(7, '23:00', '07:00')])!.points).toBe(95);
  });

  it('names the biggest reason first, and the points add up', () => {
    const s = score([night(TODAY, '03:00', '09:00', { minutes: 300, awakeMin: 60 }), ...before(7, '23:00', '07:00')])!;
    expect(s.off.map((o) => o.why)).toEqual(['short', 'time', 'awake']);
    expect(s.points).toBe(100 - s.off.reduce((a, o) => a + o.points, 0));
  });

  it('is only 0 without any sleep, and still tells two bad nights apart', () => {
    const bad = (minutes: number) => score([night(TODAY, '06:30', '11:00', { minutes, awakeMin: 90, source: 'tap' }), ...before(9, '23:00', '07:00')])!;
    const points = [90, 120, 150, 180, 210].map((m) => bad(m).points);
    expect(points[0]).toBeGreaterThan(0);
    points.slice(1).forEach((p, i) => expect(p).toBeGreaterThan(points[i]));
    expect(bad(150).points).toBe(100 - bad(150).off.reduce((a, o) => a + o.points, 0));
  });

  it('never moves with deep or REM sleep', () => {
    const stages = (deepMin: number, remMin: number) => score([night(TODAY, '23:00', '06:00', { deepMin, remMin, lightMin: 420 - deepMin - remMin })])!.points;
    expect(stages(10, 10)).toBe(stages(100, 120));
  });

  it('says what it could not check', () => {
    expect(score([night(TODAY, '23:00', '07:00')])!.unchecked).toEqual(['awake', 'time']);
    expect(score([night(TODAY, '23:00', '07:00', { awakeMin: 10 }), ...before(7, '23:00', '07:00')])!.unchecked).toEqual([]);
  });
});

describe('a night with its stages in order', () => {
  const min = (time: string) => at(TODAY, time);
  const stages = [
    { stage: 'awake' as const, at: min('00:00'), min: 10 }, { stage: 'light' as const, at: min('00:10'), min: 120 }, { stage: 'deep' as const, at: min('02:10'), min: 80 },
    { stage: 'rem' as const, at: min('03:30'), min: 90 }, { stage: 'asleep' as const, at: min('05:00'), min: 60 },
  ];

  it('adds the stages up to the totals the record keeps', () => {
    expect(nightFromStages(stages)).toEqual({ minutes: 350, awakeMin: 10, lightMin: 120, deepMin: 80, remMin: 90, stageList: stages });
  });

  it('hands the stages on in order, over the pieces of a broken night', () => {
    const second = [{ stage: 'light' as const, at: min('07:00'), min: 60 }];
    const s = now([night(TODAY, '07:00', '08:00', nightFromStages(second)), night(TODAY, '00:00', '06:00', nightFromStages(stages))]);
    expect(s.lastNight).toMatchObject({ night: { minutes: 410, awakeMin: 70, stageList: [...stages, ...second] } });
  });

  it('gives no order when a piece came without one', () => {
    const s = now([night(TODAY, '07:00', '08:00'), night(TODAY, '00:00', '06:00', nightFromStages(stages))]);
    expect(s.lastNight).not.toHaveProperty('night.stageList');
  });
});

describe('nights that are easy to get wrong', () => {
  it('has the night of somebody up before their day starts', () => {
    // the day starts at four, so at 03:50 the app still says yesterday
    const early = { today: '2026-12-09', now: at(TODAY, '03:50'), tz: TZ };
    const s = sleepNow([night(TODAY, '20:00', '03:45')], early);
    expect(s).toMatchObject({ lastNight: { state: 'known', night: { day: TODAY, minutes: 465 } }, latest: { ageDays: 0 }, week: { nights: 1, to: TODAY } });
    // still up at one: the last night is the one before
    expect(sleepNow([night('2026-12-09', '23:00', '07:00')], { ...early, now: at(TODAY, '01:00') }).lastNight).toMatchObject({ state: 'known', night: { day: '2026-12-09' } });
  });

  it('joins a night written in pieces on both sides of midnight', () => {
    const s = sleepNow([night('2026-12-09', '20:00', '23:30'), night(TODAY, '00:15', '04:00')], clock());
    expect(s).toMatchObject({ lastNight: { state: 'known', night: { day: TODAY, minutes: 435, awakeMin: 45 } }, week: { nights: 1 } });
  });

  it('keeps a known total when only a nap arrives', () => {
    const s = sleepNow([healthDay(TODAY, { sleepMin: 480 }), night(TODAY, '14:00', '15:00')], clock('16:00'));
    expect(s.lastNight).toMatchObject({ state: 'known', night: { minutes: 480 } });
  });

  it('keeps the usual times when somebody travels', () => {
    const home = before(7, '23:00', '07:00');
    // 23:00 to 07:00 in New York
    const there = { ...night(TODAY, '05:00', '13:00'), tz: 'America/New_York' };
    const s = sleepNow([...home, there], { today: TODAY, now: at(TODAY, '15:00'), tz: 'America/New_York' });
    expect(s.normal).toMatchObject({ bed: 23 * 60, wake: 7 * 60 });
    expect(s.score).toMatchObject({ points: 100, off: [] });
  });

  it('reads the time asleep from the stages when there is no total', () => {
    const at0 = at('2026-12-09', '23:00');
    const stageList = [{ stage: 'light' as const, at: at0, min: 180 }, { stage: 'awake' as const, at: at0 + 180 * 60_000, min: 120 }, { stage: 'asleep' as const, at: at0 + 300 * 60_000, min: 180 }];
    expect(sleepNow([night(TODAY, '23:00', '07:00', { minutes: undefined, stageList })], clock()).lastNight).toMatchObject({ night: { minutes: 360, awakeMin: 120 } });
  });

  it('says when the length is only from falling asleep to getting up', () => {
    const inBed = (d: string, more = {}) => night(d, '23:00', '07:00', { minutes: undefined, ...more });
    const s = sleepNow([inBed(TODAY), night('2026-12-09', '23:00', '07:00')], clock());
    expect(s).toMatchObject({ lastNight: { night: { minutes: 480, fromTimes: 'night' } }, week: { nights: 1 } });
    // time in bed is no measured sleep, so there is nothing to score
    expect(s).not.toHaveProperty('score');
    // what somebody wrote down themselves is their word for it
    expect(sleepNow([inBed(TODAY, { source: 'tap' })], clock()).score?.points).toBe(100);
    expect(sleepNow([inBed(TODAY, { awakeMin: 20 })], clock()).lastNight).not.toMatchObject({ night: { fromTimes: 'night' } });
  });

  it('a night somebody wrote down as so many hours is their word, whatever the watch says', () => {
    const said = healthDay(TODAY, { sleepMin: 480, sleepSaid: true });
    const own = { state: 'known', night: { day: TODAY, tz: TZ, minutes: 480, own: true } };
    expect(now([said]).lastNight).toEqual(own);
    // the watch stopped at four, or only has a piece: what they wrote stays, whenever the watch comes in
    expect(now([said, night(TODAY, '23:00', '04:20')]).lastNight).toEqual(own);
    expect(now([said, night(TODAY, '23:00', '01:10')]).lastNight).toMatchObject(own);
    // two sources that disagree are settled by it
    expect(now([said, night(TODAY, '23:00', '07:00'), { ...night(TODAY, '23:00', '05:00'), id: 'other' }]).lastNight).toEqual(own);
    // within half an hour it is the same night: their length, with everything the watch knows about it that fits it
    expect(now([said, night(TODAY, '23:00', '07:15', { awakeMin: 10 })]).lastNight).toMatchObject({ state: 'known', night: { minutes: 480, own: true, awakeMin: 10, end: at(TODAY, '07:15') } });
    // no eight hours lie between 23:00 and 06:45; and between 23:00 and 07:05 there is no room for ten minutes awake (OnePlus, 30 Dec)
    expect(now([said, night(TODAY, '23:00', '06:45', { awakeMin: 10, avgHr: 52, deepMin: 80 })]).lastNight).toEqual({ state: 'known', night: { ...own.night, avgHr: 52, stages: { deep: 80 } } });
    const tight = now([said, night(TODAY, '23:00', '07:05', { awakeMin: 10 })]).lastNight;
    expect(tight).toMatchObject({ night: { minutes: 480, end: at(TODAY, '07:05') } });
    expect(tight).not.toHaveProperty('night.awakeMin');
    // times they told themselves are the ones shown, also beside a watch that saw it a little later
    const told = healthDay(TODAY, { sleepMin: 480, sleepSaid: true, sleepStart: at('2026-12-09', '23:00'), sleepEnd: at(TODAY, '07:00') });
    expect(now([told, night(TODAY, '23:20', '07:40')]).lastNight).toMatchObject({ night: { minutes: 480, start: at('2026-12-09', '23:00'), end: at(TODAY, '07:00') } });
  });

  it('two and a half hours is a night when somebody says it was, inside the times old Aven had and without its stages', () => {
    const old = { sleepStart: at(TODAY, '01:00'), sleepEnd: at(TODAY, '06:00'), deepMin: 60 };
    expect(now([healthDay(TODAY, { sleepMin: 150, sleepSaid: true, ...old })]).lastNight).toEqual({ state: 'known', night: { day: TODAY, tz: TZ, minutes: 150, start: old.sleepStart, end: old.sleepEnd, own: true } });
    expect(now([healthDay(TODAY, { sleepMin: 150 })]).lastNight.state).toBe('partial');
  });

  it('takes a nap somebody typed as a nap, not as the night', () => {
    const nap = night(TODAY, '14:00', '14:45', { source: 'tap' });
    expect(sleepNow([healthDay(TODAY, { sleepMin: 480 }), nap], clock('15:00')).lastNight).toMatchObject({ state: 'known', night: { minutes: 480 } });
    expect(sleepNow([nap], clock('15:00')).lastNight).toEqual({ state: 'missing', napMin: 45 });
  });

  it('keeps the night when a three-hour sleep in the afternoon arrives', () => {
    const total = healthDay(TODAY, { sleepMin: 480, sleepStart: at('2026-12-09', '23:00'), sleepEnd: at(TODAY, '07:00') });
    expect(sleepNow([total, night(TODAY, '14:00', '17:00')], clock('17:05')).lastNight).toMatchObject({ state: 'known', night: { minutes: 480 } });
    // but a day sleeper's own block says more than its total
    const dayTotal = healthDay(TODAY, { sleepMin: 400, sleepStart: at(TODAY, '08:00'), sleepEnd: at(TODAY, '15:00') });
    expect(sleepNow([dayTotal, night(TODAY, '08:00', '15:00', { awakeMin: 30 })], clock('17:05')).lastNight).toMatchObject({ night: { minutes: 390, awakeMin: 30 } });
  });

  it('keeps the total of a day sleeper when a nap in the night arrives', () => {
    const total = healthDay(TODAY, { sleepMin: 690, sleepStart: at(TODAY, '08:00'), sleepEnd: at(TODAY, '16:00') });
    expect(sleepNow([total, night(TODAY, '00:30', '04:00')], clock('17:00')).lastNight).toMatchObject({ night: { minutes: 690 } });
  });

  it('gives no score on a nap nobody measured', () => {
    const s = sleepNow([night(TODAY, '01:00', '07:00'), night(TODAY, '14:00', '16:00', { minutes: undefined })], clock('17:00'));
    expect(s).toMatchObject({ lastNight: { night: { minutes: 480, napMin: 120, fromTimes: 'nap' } }, week: { nights: 0 } });
    expect(s).not.toHaveProperty('score');
  });

  it('does not begin the day on a night that stopped short', () => {
    const week = before(7, '23:00', '07:00');
    const s = sleepNow([...week, night(TODAY, '23:00', '03:00')], { today: '2026-12-09', now: at(TODAY, '03:10'), tz: TZ });
    expect(s).toMatchObject({ lastNight: { state: 'known', night: { day: '2026-12-09' } }, latest: { ageDays: 0 }, week: { nights: 7 } });
  });

  it('takes no bedtime from the longest piece of an old day total', () => {
    const old = (i: number) => { const d = addDays(TODAY, -i); return healthDay(d, { sleepMin: 480, sleepStart: at(d, '02:00'), sleepEnd: at(d, '06:00') }); };
    const s = sleepNow([...Array.from({ length: 10 }, (_, i) => old(i + 8)), ...before(7, '23:00', '07:00'), old(0)], clock());
    expect(s.normal).toMatchObject({ nights: 17, bed: 23 * 60, wake: 7 * 60, timedNights: 7 });
    expect(s.score!.unchecked).toContain('time');
    const only = sleepNow(Array.from({ length: 10 }, (_, i) => old(i)), clock()).normal!;
    expect(only.minutes).toBe(480);
    expect(only).not.toHaveProperty('bed');
    expect(only).not.toHaveProperty('timedNights');
  });

  it('takes an old daytime nap for a nap, and an old piece of the night for a piece', () => {
    const old = (from: string, to: string) => sleepNow([healthDay(TODAY, { sleepMin: 90, sleepStart: at(TODAY, from), sleepEnd: at(TODAY, to) })], clock('18:00')).lastNight;
    expect(old('14:00', '15:30')).toEqual({ state: 'missing', napMin: 90 });
    expect(sleepNow([healthDay(TODAY, { sleepMin: 20, sleepStart: at('2026-12-09', '23:50'), sleepEnd: at(TODAY, '00:10') })], clock()).lastNight).toEqual({ state: 'partial', recordedMin: 20 });
    expect(old('03:00', '04:30')).toEqual({ state: 'partial', recordedMin: 90 });
  });

  it('takes one long afternoon sleep for a nap, whoever wrote it', () => {
    const old = (from: string, to: string, sleepMin: number) => sleepNow([healthDay(TODAY, { sleepMin, sleepStart: at(TODAY, from), sleepEnd: at(TODAY, to) })], clock('22:00'));
    expect(old('14:00', '17:30', 205).lastNight).toEqual({ state: 'missing', napMin: 205 });
    expect(old('14:00', '17:30', 205)).not.toHaveProperty('score');
    expect(sleepNow([night(TODAY, '14:00', '17:30')], clock('22:00')).lastNight).toEqual({ state: 'missing', napMin: 210 });
    // begun in the morning it is more likely a late night, and five hours is no nap
    expect(old('06:30', '10:00', 205).lastNight).toMatchObject({ state: 'known', night: { minutes: 205 } });
    expect(old('13:00', '20:00', 400).lastNight).toMatchObject({ state: 'known', night: { minutes: 400 } });
  });

  it('keeps a piece of the night a piece when the nap after it was longer', () => {
    expect(sleepNow([night(TODAY, '01:00', '02:30'), night(TODAY, '14:00', '17:30')], clock('22:00')).lastNight).toEqual({ state: 'partial', recordedMin: 90, napMin: 210 });
    expect(sleepNow([night(TODAY, '03:00', '06:15'), night(TODAY, '14:00', '17:30')], clock('22:00')).lastNight).toMatchObject({ state: 'known', night: { minutes: 405, napMin: 210, end: at(TODAY, '06:15') } });
  });

  it('gives a night the day of the source that counts, not of the one set aside', () => {
    const own = night('2026-12-09', '19:00', '23:45', { source: 'tap' });
    const watch = { ...own, id: 'watch', source: 'watch' as const, end: at(TODAY, '00:15'), minutes: 315 };
    const s = sleepNow([own, watch], { today: TODAY, now: at(TODAY, '00:30'), tz: TZ });
    expect(s.lastNight.state).toBe('notYet');
    expect(s.latest).toMatchObject({ night: { day: '2026-12-09', minutes: 285 }, ageDays: 1 });
  });

  it('shows two sources that disagree also before the day starts', () => {
    const rs = [night('2026-12-09', '23:00', '07:00'), night(TODAY, '20:00', '03:45'), night(TODAY, '23:00', '03:45')];
    expect(sleepNow(rs, { today: '2026-12-09', now: at(TODAY, '03:50'), tz: TZ })).toMatchObject({ lastNight: { state: 'conflict', minutes: [285, 465] }, latest: { ageDays: 1 } });
  });

  it('is not talked out of a conflict by the same piece written twice', () => {
    const half = night(TODAY, '03:00', '07:00');
    expect(sleepNow([night(TODAY, '23:00', '07:00'), half, { ...half, id: 'again' }], clock()).lastNight).toEqual({ state: 'conflict', minutes: [240, 480] });
  });
});

describe('what the person says about their sleep', () => {
  const said = (more: object) => healthDay(TODAY, { source: 'coach', ...more });
  const measured = night(TODAY, '23:00', '07:00', { minutes: 450, deepMin: 80, remMin: 90, lightMin: 280, avgHr: 52 });

  it('wins over the watch, and keeps its times when the length fits inside them', () => {
    const n = now([measured, said({ sleepMin: 360, sleepSaid: true })]).lastNight;
    expect(n).toMatchObject({ state: 'known', night: { minutes: 360, start: measured.start, end: measured.end, avgHr: 52, own: true } });
    expect(n).not.toHaveProperty('night.stages');
  });
  it('lets go of the times when the length can’t fit inside them', () => {
    const n = now([night(TODAY, '02:00', '05:30'), said({ sleepMin: 480, sleepSaid: true })]).lastNight;
    expect(n).toMatchObject({ state: 'known', night: { minutes: 480, own: true } });
    expect(n).not.toHaveProperty('night.start');
  });
  it('settles two watches that disagree, and a piece of a night', () => {
    const two = [night(TODAY, '23:00', '07:00', { minutes: 460 }), night(TODAY, '23:30', '06:00', { minutes: 370 })];
    expect(now(two).lastNight.state).toBe('conflict');
    expect(now([...two, said({ sleepMin: 420 })]).lastNight).toMatchObject({ state: 'known', night: { minutes: 420 } });
    expect(now([night(TODAY, '04:00', '06:00'), said({ sleepMin: 420 })]).lastNight).toMatchObject({ state: 'known', night: { minutes: 420 } });
  });
  it('counts a nap the watch saw too once, and a nap alone never as a night', () => {
    const nap = night(TODAY, '13:00', '14:00');
    expect(now([measured, nap, said({ napOwnMin: 45 })], '15:00').lastNight).toMatchObject({ night: { minutes: 510, napMin: 60 } });
    expect(now([measured, said({ napOwnMin: 45 })], '15:00').lastNight).toMatchObject({ night: { minutes: 495, napMin: 45 } });
    expect(now([said({ napOwnMin: 45 })], '15:00').lastNight).toEqual({ state: 'missing', napMin: 45 });
  });
  it('is what the Coach reads as well', () => {
    const rs = [measured, said({ sleepMin: 360, sleepSaid: true })];
    expect(trainingFacts(rs, { today: TODAY, dayStart: 0, now: at(TODAY, '12:00'), tz: TZ } as never).latestSleep).toMatchObject({ day: TODAY, hours: 6 });
  });
});

describe('one day in Your log', () => {
  const on = (records: AnyRecord[], day: string) => nightOn(records, day, clock('12:00'));
  it('shows the night of the day he looks at, long ago too, and nothing for a day without one', () => {
    const all = [night('2026-11-20', '23:40', '07:10'), night(TODAY, '23:00', '07:00')];
    expect(on(all, '2026-11-20')).toMatchObject({ night: { day: '2026-11-20', minutes: 450 } });
    expect(on(all, TODAY)).toMatchObject({ night: { day: TODAY, minutes: 480 } });
    expect(on(all, '2026-11-21')).toBeUndefined();
  });
});
