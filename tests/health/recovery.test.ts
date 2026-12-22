import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { bodyNow, muscleRest } from '../../src/health/recovery';
import { trained } from '../../src/health/training';
import { TODAY, activity, at, before, clock, healthDay, night, workout } from './made';

const BENCH: Record<string, [number, number][]> = { 'bench-press': [[80, 8], [80, 8], [80, 7]] };
const good = () => night(TODAY, '23:00', '07:00');
const body = (records: AnyRecord[]) => bodyNow(records, clock());

describe('what was trained', () => {
  const list = (records: AnyRecord[]) => trained(records, clock(), '2026-12-01');

  it('lists workouts and sport with their length, oldest first', () => {
    expect(list([activity('2026-12-09', '17:00', 90, { intensity: 3 }), ...workout('2026-12-08', '15:00', 60, BENCH)])).toMatchObject([
      { sport: false, day: '2026-12-08', minutes: 60 }, { sport: true, type: 'wrestling', day: '2026-12-09', minutes: 90, hard: true },
    ]);
  });

  it('counts a practice the watch saw and the person typed once', () => {
    const watch = activity('2026-12-09', '17:05', 80, { avgHr: 150 });
    expect(list([watch, activity('2026-12-09', '17:00', 90, { intensity: 3, source: 'tap' })])).toMatchObject([{ minutes: 90, hard: true }]);
    expect(list([watch, activity('2026-12-09', '12:00', 90, { startAt: undefined, source: 'tap' })])).toHaveLength(1);
  });

  it('counts the watch\'s copy of a workout once, and two practices on one day twice', () => {
    expect(list([...workout('2026-12-08', '15:00', 60, BENCH), activity('2026-12-08', '15:02', 57, { type: 'other' })])).toMatchObject([{ sport: false, minutes: 60 }]);
    expect(list([activity('2026-12-08', '08:00', 60), activity('2026-12-08', '18:00', 60)])).toHaveLength(2);
    expect(list([activity('2026-12-08', '08:00', 0, { source: 'tap' }), activity('2026-12-08', '18:00', 60)])).toHaveLength(2);
  });

  it('leaves out planned, running and thrown-away workouts and cuts one left open overnight to three hours', () => {
    expect(list([...workout('2026-12-08', '15:00', 60, BENCH, { state: 'discarded' }), ...workout('2026-12-09', '15:00', 60, BENCH, { state: 'active' })])).toEqual([]);
    expect(list(workout('2026-12-08', '15:00', 900, BENCH))[0].minutes).toBe(180);
  });

  it('keeps training whose length nobody knows, without a length', () => {
    const old = workout('2026-12-08', '12:00', 60, BENCH, { startedAt: undefined, endedAt: undefined });
    expect(list(old)).toEqual([{ sport: false, name: 'Push', day: '2026-12-08' }]);
    expect(list([activity('2026-12-09', '17:00', 0, { intensity: 3 })])).toMatchObject([{ day: '2026-12-09', hard: true }]);
    expect(list([activity('2026-12-09', '17:00', 0)])[0]).not.toHaveProperty('minutes');
  });

  it('knows a hard practice by its pulse, against the highest the person has reached', () => {
    const easy = Array.from({ length: 10 }, (_, i) => activity(addDays(TODAY, -(i + 12)), '17:00', 60, { avgHr: 120, maxHr: 190 }));
    const all = (avgHr: number, more = {}) => list([...easy, activity('2026-12-09', '17:00', 60, { avgHr, maxHr: 180, ...more })])[0].hard;
    expect(all(155)).toBe(true);
    expect(all(140)).toBe(false);
    // what the person said wins
    expect(all(155, { intensity: 1 })).toBe(false);
    expect(list([activity('2026-12-09', '17:00', 60, { avgHr: 180, maxHr: 190 })])[0].hard).toBeUndefined();
  });
});

describe('the body today', () => {
  it('is clear when a good night is known and nothing is off', () => {
    expect(body([good()])).toMatchObject({ state: 'clear', notes: [] });
  });

  it('cannot say without a night, even when nothing else is off', () => {
    const b = body([...before(8, '23:00', '07:00')]);
    expect(b.state).toBe('unknown');
    expect(b.notChecked).toContain('night');
  });

  it('names a night under five hours', () => {
    expect(body([night(TODAY, '02:30', '07:00')])).toMatchObject({ state: 'notable', notes: [{ why: 'shortNight', minutes: 270 }] });
    expect(body([night(TODAY, '01:30', '07:00')]).state).toBe('clear');
  });

  it('names two nights under six hours in a row, never across a missing night', () => {
    const short = (d: string) => night(d, '01:30', '07:00');
    expect(body([short(TODAY), short('2026-12-09')]).notes).toEqual([{ why: 'shortNights', minutes: [330, 330] }]);
    expect(body([short(TODAY), short('2026-12-08')]).notes).toEqual([]);
  });

  it('names one night only once when it is under five hours and follows a short one', () => {
    expect(body([night(TODAY, '03:00', '07:00'), night('2026-12-09', '01:30', '07:00')]).notes.map((n) => n.why)).toEqual(['shortNights']);
  });

  it('names hard sport from yesterday or today', () => {
    expect(body([good(), activity('2026-12-09', '17:00', 90, { intensity: 3 })])).toMatchObject({ state: 'notable', notes: [{ why: 'hardSport', type: 'wrestling', day: '2026-12-09', minutes: 90 }] });
    expect(body([good(), activity('2026-12-08', '17:00', 90, { intensity: 3 }), activity('2026-12-09', '17:00', 20, { intensity: 3 })]).notes).toEqual([]);
  });

  it('names a training week far bigger than the usual one', () => {
    const weeks = (n: number, minutes: number) => Array.from({ length: n }, (_, i) => activity(addDays(TODAY, -(7 * (i + 1) + 2)), '17:00', minutes, { intensity: 2 }));
    const now = (minutes: number) => activity('2026-12-06', '17:00', minutes, { intensity: 2 });
    expect(body([good(), ...weeks(4, 120), now(200)]).notes).toEqual([{ why: 'bigWeek', minutes: 200, usual: 120, weeks: 4 }]);
    expect(body([good(), ...weeks(4, 120), now(170)]).notes).toEqual([]);
    // 20 minutes to 50 is no big week, and three weeks are no usual
    expect(body([good(), ...weeks(4, 20), now(50)]).notes).toEqual([]);
    const few = body([good(), ...weeks(3, 120), now(200)]);
    expect(few).toMatchObject({ state: 'clear', notes: [] });
    expect(few.notChecked).toContain('week');
  });

  it('takes no usual week from weeks with training of unknown length', () => {
    const week = (i: number, more = {}) => activity(addDays(TODAY, -(7 * (i + 1) + 2)), '17:00', 120, { intensity: 2, ...more });
    const r = body([good(), week(0), week(1), week(2), week(3, { durationSec: 0 }), activity('2026-12-06', '17:00', 300, { intensity: 2 })]);
    expect(r.notChecked).toContain('week');
    expect(r.notes).toEqual([]);
  });

  it('names hard sport whose length is not known, without a length', () => {
    expect(body([good(), activity('2026-12-09', '17:00', 0, { intensity: 3 })]).notes).toEqual([{ why: 'hardSport', type: 'wrestling', day: '2026-12-09' }]);
  });

  it('uses heart rate when it is there and does without when it never comes', () => {
    const nights = Array.from({ length: 7 }, (_, i) => night(addDays(TODAY, -(i + 1)), '23:00', '07:00', { avgHr: 50 }));
    expect(body([night(TODAY, '23:00', '07:00', { avgHr: 57 }), ...nights]).notes).toEqual([{ why: 'sleepingHeart', bpm: 57, usual: 50 }]);
    expect(body([night(TODAY, '23:00', '07:00', { avgHr: 56 }), ...nights]).notes).toEqual([]);
    const days = Array.from({ length: 7 }, (_, i) => healthDay(addDays(TODAY, -(i + 1)), { restHr: 50, hrv: 60 }));
    expect(body([good(), ...days, healthDay(TODAY, { restHr: 58, hrv: 45 })]).notes).toEqual([{ why: 'restHr', bpm: 58, usual: 50 }, { why: 'hrv', ms: 45, usual: 60 }]);
    expect(body([good()]).notChecked).toEqual(expect.arrayContaining(['restHr', 'hrv', 'sleepingHeart']));
  });

  it('never holds a readiness number', () => {
    expect(Object.keys(body([good()])).sort()).toEqual(['notChecked', 'notes', 'state']);
  });
});

describe('rest since each muscle was trained', () => {
  const rest = (records: AnyRecord[], time = '12:00') => Object.fromEntries(muscleRest(records, clock(time)).map((m) => [m.muscle, m]));

  it('gives the hours, the sets and a guess at when the strength is back', () => {
    const r = rest(workout('2026-12-09', '11:00', 60, BENCH));
    expect(r.chest).toMatchObject({ day: '2026-12-09', hoursAgo: 24, sets: 3, guess: 'recovering', estimate: true, backFrom: at('2026-12-11', '12:00'), backTo: at('2026-12-12', '12:00') });
    // triceps only helped
    expect(r).not.toHaveProperty('triceps');
  });

  it.each([['2026-12-08', 'recovering', '11:59'], ['2026-12-08', 'maybe', '12:01'], ['2026-12-07', 'back', '12:01']])('chest from %s reads %s at %3$s', (day, guess, time) => {
    expect(rest(workout(day, '11:00', 60, BENCH), time).chest.guess).toBe(guess);
  });

  it('starts from the last day with three working sets', () => {
    const r = rest([...workout('2026-12-07', '11:00', 60, BENCH), ...workout('2026-12-09', '11:00', 60, { 'bench-press': [[80, 8]] })]);
    expect(r.chest.day).toBe('2026-12-07');
  });

  it('counts the sets of a workout that was broken off', () => {
    expect(rest(workout('2026-12-09', '11:00', 60, BENCH, { state: 'abandoned' })).chest.sets).toBe(3);
  });

  it('is empty for somebody who has not trained for two weeks', () => {
    expect(muscleRest(workout('2026-11-20', '11:00', 60, BENCH), clock())).toEqual([]);
  });
});
