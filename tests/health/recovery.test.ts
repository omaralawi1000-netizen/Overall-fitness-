import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { hardSport } from '../../src/health/training';
import { bodyNow, muscleRest } from '../../src/health/recovery';
import { TODAY, activity, at, before, healthDay, night, read, workout } from './made';

const BENCH: Record<string, [number, number][]> = { 'bench-press': [[80, 8], [80, 8], [80, 7]] };
const good = () => night(TODAY, '23:00', '07:00');
const body = (records: AnyRecord[]) => bodyNow(read(records));

describe('was the sport hard', () => {
  const day9 = (records: AnyRecord[]) => hardSport(read(records)).find((p) => p.day === '2026-12-09')?.hard;

  it('knows it by the pulse, against the highest the person has reached', () => {
    const easy = Array.from({ length: 10 }, (_, i) => activity(addDays(TODAY, -(i + 12)), '17:00', 60, { avgHr: 120, maxHr: 190 }));
    const of = (avgHr: number, more = {}) => day9([...easy, activity('2026-12-09', '17:00', 60, { avgHr, maxHr: 180, ...more })]);
    expect(of(155)).toBe(true);
    expect(of(140)).toBe(false);
    // what the person said wins
    expect(of(155, { intensity: 1 })).toBe(false);
    expect(day9([activity('2026-12-09', '17:00', 60, { avgHr: 180, maxHr: 190 })])).toBeUndefined();
  });

  it('takes the effort the person typed for a practice the watch saw too', () => {
    const watch = activity('2026-12-09', '17:05', 80, { hcId: 'w1' }), typed = activity('2026-12-09', '12:00', 90, { startAt: undefined, source: 'tap', intensity: 3 });
    expect(hardSport(read([watch, typed]))).toMatchObject([{ hard: true }]);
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

  it('takes starting to log for no big week', () => {
    const week = (i: number, minutes: number) => activity(addDays(TODAY, -(7 * i + 2)), '17:00', minutes, { intensity: 2 });
    // an hour a week is too little logged to be a usual week
    const little = body([good(), ...[1, 2, 3, 4].map((i) => week(i, 60)), week(0, 240)]);
    expect(little.notes).toEqual([]);
    expect(little.notChecked).toContain('week');
    expect(body([good(), week(0, 180), week(1, 119), week(2, 119), week(3, 120), week(4, 120)]).notes).toEqual([]);
    // sport was logged all along, lifting only since this week
    const lifting = body([good(), ...[1, 2, 3, 4, 5].map((i) => week(i, 150)), week(0, 150), ...workout('2026-12-07', '15:00', 90, BENCH), ...workout('2026-12-09', '15:00', 90, BENCH)]);
    expect(lifting.notes).toEqual([]);
    expect(lifting.notChecked).toContain('week');
  });

  it('says at least when the big week has a training of unknown length in it, and leaves the week open under the line', () => {
    const weeks = Array.from({ length: 4 }, (_, i) => activity(addDays(TODAY, -(7 * (i + 1) + 2)), '17:00', 120, { intensity: 2 }));
    const now = (minutes: number) => [activity('2026-12-06', '17:00', minutes, { intensity: 2 }), activity('2026-12-08', '17:00', 0, { intensity: 2 })];
    expect(body([good(), ...weeks, ...now(200)]).notes).toEqual([{ why: 'bigWeek', minutes: 200, atLeast: true, usual: 120, weeks: 4 }]);
    expect(body([good(), ...weeks, ...now(100)]).notChecked).toContain('week');
  });

  it('names a short night also after a long nap', () => {
    expect(body([night(TODAY, '03:00', '07:00'), night(TODAY, '09:30', '11:30')]).notes).toEqual([{ why: 'shortNight', minutes: 240 }]);
  });

  it('has not checked the week when nothing in it has a length', () => {
    const weeks = Array.from({ length: 4 }, (_, i) => activity(addDays(TODAY, -(7 * (i + 1) + 2)), '17:00', 120, { intensity: 2 }));
    expect(body([good(), ...weeks, activity('2026-12-08', '17:00', 0, { intensity: 2 })]).notChecked).toContain('week');
  });

  it('cannot call a night fine when only its time in bed is known, but can call it short', () => {
    const inBed = (from: string) => night(TODAY, from, '07:00', { minutes: undefined });
    expect(body([inBed('23:00')])).toMatchObject({ state: 'unknown', notes: [] });
    expect(body([inBed('23:00')]).notChecked).toContain('night');
    // five and a half hours in bed can still be under five asleep
    expect(body([inBed('01:30')])).toMatchObject({ state: 'unknown', notes: [] });
    expect(body([inBed('03:00')]).notes).toEqual([{ why: 'shortNight', minutes: 240 }]);
  });

  it('calls no night short when a day total says more than its longest sleep', () => {
    // old Aven kept the whole total but only the times of the longest piece: the rest was a nap or more of the night
    const old = (day: string, sleepMin: number) => healthDay(day, { sleepMin, sleepStart: at(day, '03:00'), sleepEnd: at(day, '07:00') });
    expect(body([old(TODAY, 480), old('2026-12-09', 480)])).toMatchObject({ state: 'unknown', notes: [] });
    expect(body([old(TODAY, 480)]).notChecked).toContain('night');
    // the whole total under the line leaves no doubt
    expect(body([old(TODAY, 270)]).notes).toEqual([{ why: 'shortNight', minutes: 270 }]);
    expect(body([old(TODAY, 340), old('2026-12-09', 330)]).notes).toEqual([{ why: 'shortNights', minutes: [330, 340] }]);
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
    // Samsung Health keeps resting heart rate and HRV to itself: what never came isn't missing today
    expect(body([good()]).notChecked).toEqual(['sleepingHeart', 'week']);
    expect(body([good(), days[2]]).notChecked).toEqual(expect.arrayContaining(['restHr', 'hrv', 'sleepingHeart']));
  });

  it('never holds a readiness number', () => {
    expect(Object.keys(body([good()])).sort()).toEqual(['notChecked', 'notes', 'state']);
  });
});

describe('rest since each muscle was trained', () => {
  const rest = (records: AnyRecord[], time = '12:00') => Object.fromEntries(muscleRest(read(records, time)).map((m) => [m.muscle, m]));

  it('gives the hours, the sets and whether the usual time has passed', () => {
    const r = rest(workout('2026-12-09', '11:00', 60, BENCH));
    expect(r.chest).toEqual({ muscle: 'chest', day: '2026-12-09', hoursAgo: 24, sets: 3, usualTime: 'notYet', estimate: true });
    // three sets of bench are one and a half for the triceps
    expect(r).not.toHaveProperty('triceps');
  });

  it.each([['2026-12-08', 'notYet', '11:59'], ['2026-12-08', 'aboutNow', '12:01'], ['2026-12-07', 'passed', '12:01']])('chest from %s reads %s at %3$s', (day, usualTime, time) => {
    expect(rest(workout(day, '11:00', 60, BENCH), time).chest.usualTime).toBe(usualTime);
  });

  it('starts from the last day with three working sets', () => {
    const r = rest([...workout('2026-12-07', '11:00', 60, BENCH), ...workout('2026-12-09', '11:00', 60, { 'bench-press': [[80, 8]] })]);
    expect(r.chest.day).toBe('2026-12-07');
  });

  it('knows only the day of a workout written down later without a time', () => {
    const r = rest(workout('2026-12-08', '12:00', 0, BENCH, { startedAt: undefined, endedAt: undefined }));
    expect(r.chest).toMatchObject({ day: '2026-12-08', dayOnly: true });
    expect(r.chest).not.toHaveProperty('hoursAgo');
    // on the seventh it can be 60 hours or 84, so neither about now nor passed (and a day may start at four)
    const at7 = (day: string) => rest(workout(day, '12:00', 0, BENCH, { startedAt: undefined, endedAt: undefined })).chest;
    expect(at7('2026-12-07')).not.toHaveProperty('usualTime');
    expect(at7('2026-12-06').usualTime).toBe('passed');
  });

  it('is empty for somebody who has not trained for two weeks', () => {
    expect(rest(workout('2026-11-20', '11:00', 60, BENCH))).toEqual({});
  });
});
