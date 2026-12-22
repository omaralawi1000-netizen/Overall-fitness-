import { describe, expect, it } from 'vitest';
import { dateBox, readClock, readDate, setText } from '../../src/native/screens/plain/say';

describe('what is typed on the plain pages', () => {
  it('reads a time the ways it is written', () => {
    for (const s of ['17:30', '17.30', '1730', ' 17 : 30 ']) expect(readClock(s)).toEqual({ h: 17, min: 30 });
    expect(readClock('7')).toEqual({ h: 7, min: 0 });
    expect(readClock('730')).toEqual({ h: 7, min: 30 });
    for (const s of ['', '25:00', '12:75', 'evening', '17:3', '12345']) expect(readClock(s)).toBeUndefined();
  });
  it('reads a date day first, and the next one when no year is said', () => {
    expect(readDate('1/3', '2026-12-22')).toBe('2027-03-01');
    expect(readDate('24.12', '2026-12-22')).toBe('2026-12-24');
    expect(readDate('1/3 2028', '2026-12-22')).toBe('2028-03-01');
    expect(readDate('1/3-27', '2026-12-22')).toBe('2027-03-01');
    for (const s of ['31/2 2027', '13/13', 'March', '']) expect(readDate(s, '2026-12-22')).toBeUndefined();
    expect(readDate(dateBox('2027-03-01'), '2026-12-22')).toBe('2027-03-01');
  });
  it('says a set as it is known, never a zero nobody wrote', () => {
    const lift = { logType: 'weightReps' as const };
    expect(setText(lift, { kg: 62.5, reps: 8 }, 'kg')).toBe('62.5 kg × 8');
    expect(setText(lift, { reps: 8 }, 'kg')).toBe('8 reps');
    expect(setText(lift, { kg: 80 }, 'kg')).toBe('80 kg');
    expect(setText(lift, {}, 'kg')).toBe('Done, numbers not known');
    expect(setText(lift, undefined, 'kg')).toBe('Not done');
    expect(setText({ logType: 'bodyweightReps' }, { kg: 0, reps: 12 }, 'kg')).toBe('12 reps');
    expect(setText({ logType: 'bodyweightReps' }, { kg: 10, reps: 5 }, 'kg')).toBe('+10 kg × 5');
    expect(setText({ logType: 'duration' }, { durationSec: 45 }, 'kg')).toBe('0:45');
    expect(setText({ logType: 'distance' }, { durationSec: 1500, distanceM: 5000 }, 'kg')).toBe('25:00, 5 km');
    expect(setText({ logType: 'distance' }, { distanceM: 8046.72 }, 'kg', 'mi')).toBe('5 mi');
  });
});
