import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onNewDay } from '../../src/engine/new-day';
import { dayKeyAt } from '../../src/engine/time';

const at = (s: string) => vi.setSystemTime(Date.parse(s));
beforeEach(() => { vi.useFakeTimers(); at('2026-12-23T23:58:00Z'); });
afterEach(() => { vi.useRealTimers(); });
const open = (tz = () => 'UTC', dayStart = 0) => { let n = 0; const look = onNewDay(() => `${tz()} ${dayKeyAt(Date.now(), tz(), dayStart)}`, () => n++); return { look, told: () => n }; };

it('tells once when midnight passes with the app open, and again the next night', () => {
  const a = open();
  vi.advanceTimersByTime(60_000);
  expect(a.told()).toBe(0);
  vi.advanceTimersByTime(5 * 60_000);
  expect(a.told()).toBe(1);
  vi.advanceTimersByTime(24 * 3_600_000);
  expect(a.told()).toBe(2);
});
it('tells at once when the app comes back in the morning (its timer stood still all night)', () => {
  const a = open();
  at('2026-12-24T07:10:00Z');
  a.look();
  expect(a.told()).toBe(1);
  a.look();
  expect(a.told()).toBe(1);
});
it('waits for the person’s own start of the day', () => {
  const a = open(undefined, 4);
  at('2026-12-24T03:59:00Z');
  a.look();
  expect(a.told()).toBe(0);
  at('2026-12-24T04:00:00Z');
  a.look();
  expect(a.told()).toBe(1);
});
it('a new time zone counts too', () => {
  let tz = 'UTC';
  const a = open(() => tz);
  tz = 'America/New_York';
  a.look();
  expect(a.told()).toBe(1);
});
