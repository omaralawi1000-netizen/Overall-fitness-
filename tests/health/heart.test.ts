import { describe, expect, it } from 'vitest';
import { asleepAverage, sleepingHeart } from '../../src/health/heart';
import { addDays } from '../../src/engine/time';
import { TODAY, activity, at, night, read } from './made';

describe('average heart rate asleep, from the watch\'s readings', () => {
  const start = at('2026-12-09', '23:00'), end = at(TODAY, '07:00');
  const every = (minutes: number, bpm = 52, from = start, to = end) => Array.from({ length: Math.floor((to - from) / 60_000 / minutes) }, (_, i) => ({ at: from + i * minutes * 60_000, bpm }));

  it('averages the readings of the night and leaves out the evening', () => {
    expect(asleepAverage([...every(10), { at: start - 60_000, bpm: 140 }, { at: end + 60_000, bpm: 90 }], start, end)).toBe(52);
  });
  it('weighs every hour the same, however many readings came in it', () => {
    expect(asleepAverage([...every(1, 60, start, start + 4 * 3600_000), ...every(10, 50, start + 4 * 3600_000)], start, end)).toBe(55);
  });
  it('gives nothing from too few readings, or from half a night', () => {
    expect(asleepAverage(every(30), start, end)).toBeUndefined();
    expect(asleepAverage(every(1, 52, start, start + 4 * 3600_000), start, end)).toBeUndefined();
    expect(asleepAverage([], start, end)).toBeUndefined();
  });
  it('leaves out readings no heart gives', () => {
    expect(asleepAverage([...every(10), { at: start + 1, bpm: 0 }, { at: start + 2, bpm: 255 }], start, end)).toBe(52);
  });
});

describe('awake in the middle of the night', () => {
  it('leaves out the readings from lying awake', () => {
    const start = at('2026-12-09', '23:00'), H = 3600_000;
    const stageList = [{ stage: 'asleep' as const, at: start, min: 240 }, { stage: 'awake' as const, at: start + 4 * H, min: 60 }, { stage: 'asleep' as const, at: start + 5 * H, min: 180 }];
    const readings = Array.from({ length: 48 }, (_, i) => ({ at: start + i * 600_000, bpm: i >= 24 && i < 30 ? 114 : 50 }));
    expect(asleepAverage(readings, start, start + 8 * H, stageList)).toBe(50);
  });
});

describe('sleeping heart rate over the nights', () => {
  const nights = (count: number, bpm: (i: number) => number, first = 0) => Array.from({ length: count }, (_, i) => night(addDays(TODAY, -(i + first)), '23:00', '07:00', { avgHr: bpm(i) }));

  it('lists the nights that have one, with the usual only after seven', () => {
    expect(sleepingHeart(read([...nights(3, () => 50), night('2026-12-05', '23:00', '07:00')]))).toEqual({ nights: [{ day: '2026-12-08', bpm: 50 }, { day: '2026-12-09', bpm: 50 }, { day: TODAY, bpm: 50 }] });
    expect(sleepingHeart(read(nights(8, (i) => 50 + i))).usual).toBe(54);
  });

  it('compares nights after hard sport with the others once there are five and seven', () => {
    const hard = (n: number) => Array.from({ length: n }, (_, i) => activity(addDays(TODAY, -(2 * i + 1)), '17:00', 90, { intensity: 3 }));
    const records = nights(14, (i) => (i % 2 ? 50 : 56));
    expect(sleepingHeart(read([...records, ...hard(4)])).afterHardSport).toBeUndefined();
    expect(sleepingHeart(read([...records, ...hard(5)])).afterHardSport).toMatchObject({ bpm: 56, nights: 5, others: 9, clear: true });
    expect(sleepingHeart(read([...nights(14, (i) => (i % 2 ? 50 : 52)), ...hard(6)])).afterHardSport).toMatchObject({ bpm: 52, otherBpm: 50, clear: false });
  });

  it('goes by what came before falling asleep, not by the date', () => {
    // sleeps from five in the afternoon to one, wrestles at two in the night, every other day
    const rs = Array.from({ length: 14 }, (_, i) => night(addDays(TODAY, -i), '17:00', '01:00', { avgHr: i % 2 ? 50 : 56 }));
    const sport = Array.from({ length: 7 }, (_, i) => activity(addDays(TODAY, -(2 * i + 1)), '02:00', 90, { intensity: 3, day: addDays(TODAY, -(2 * i + 2)) }));
    expect(sleepingHeart(read([...rs, ...sport])).afterHardSport).toMatchObject({ bpm: 56, otherBpm: 50 });
  });

  it('leaves nights after sport of unknown effort out of both sides', () => {
    const sport = (n: number, more: object) => Array.from({ length: n }, (_, i) => activity(addDays(TODAY, -(i + 1 + ('intensity' in more ? 0 : 5))), '17:00', 90, more));
    expect(sleepingHeart(read([...nights(12, (i) => (i < 5 ? 53 : 50)), ...sport(5, { intensity: 3 }), ...sport(7, {})])).afterHardSport).toBeUndefined();
  });

  it('calls no difference clear when the nights themselves jump more than that', () => {
    const hard = Array.from({ length: 5 }, (_, i) => activity(addDays(TODAY, -(2 * i + 1)), '17:00', 90, { intensity: 3 }));
    const jumpy = nights(14, (i) => (i % 2 ? 50 : 54) + [8, -8, 6, -6, 0, 7, -7][i % 7]);
    expect(sleepingHeart(read([...jumpy, ...hard])).afterHardSport).toMatchObject({ clear: false });
  });
});
