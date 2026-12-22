import { describe, expect, it } from 'vitest';
import { dateBox, readClock, readDate } from '../../src/engine/parse/typed';

describe('what is typed in a box for one thing', () => {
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
});
