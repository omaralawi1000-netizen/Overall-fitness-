// The OnePlus feel test opens the sample Thursday on the phone's own time (src/native/home/feel.ts realNow).
import { describe, expect, it } from 'vitest';
import { dateLine, hourOf, MOMENTS, realNow } from '../../src/native/home/feel';
import { FRI, T, THU } from '../../src/home/thursday';

const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo - 1, d, h, mi).getTime();

describe('the home on the phone own time', () => {
  it('lays the time of day on the sample Thursday, with the latest moment before it', () => {
    const ms = at(2026, 12, 14, 15, 30);
    const r = realNow(ms);
    expect(r.clock.base).toBe(T(THU, 15, 30));
    expect(MOMENTS[r.at].name).toBe('Before training');
    expect(hourOf(r.clock, ms)).toBeCloseTo(15.5);
    expect(hourOf(r.clock, ms + 3600_000)).toBeCloseTo(16.5);
  });
  it('after midnight stays after midnight', () => {
    const r = realNow(at(2026, 12, 14, 0, 50));
    expect(r.clock.base).toBe(T(FRI, 0, 50));
    expect(MOMENTS[r.at].name).toBe('After midnight');
  });
  it('early morning opens on the first moment', () => {
    expect(realNow(at(2026, 12, 14, 5, 0)).at).toBe(0);
  });
  it('shows today, not the sample date', () => {
    const ms = at(2026, 12, 14, 9, 0);
    const c = realNow(ms).clock;
    expect(dateLine(c, ms, 'en')).toBe('Monday 14 Dec');
    expect(dateLine(c, ms, 'da')).toBe('Mandag 14. dec.');
  });
});
