// The home on his data shows today's date on the phone's own clock (src/home/real.ts todayLine; kept out of src/native so CI needs no Expo install).
import { describe, expect, it } from 'vitest';
import { todayLine } from '../../src/home/real';

const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).getTime();

describe("the home's date line on his data", () => {
  it('shows today in English and Danish', () => {
    const ms = at(2026, 12, 14, 9, 0);
    expect(todayLine(ms, 'en')).toBe('Monday 14 Dec');
    expect(todayLine(ms, 'da')).toBe('Mandag 14. dec.');
  });
  it('after midnight it is the new day', () => {
    expect(todayLine(at(2026, 12, 18, 0, 40), 'en')).toBe('Friday 18 Dec');
    expect(todayLine(at(2026, 12, 20, 23, 59), 'da')).toBe('Søndag 20. dec.');
  });
});
