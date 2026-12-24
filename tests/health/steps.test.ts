import { expect, it } from 'vitest';
import { addDays } from '../../src/engine/time';
import { stepsNow } from '../../src/health/steps';
import { TODAY, clock, healthDay } from './made';

const days = (count: number, steps: (i: number) => number, first = 1) => Array.from({ length: count }, (_, i) => healthDay(addDays(TODAY, -(i + first)), { steps: steps(i) }));

it('compares the last 14 full days with the six weeks before, and keeps today apart', () => {
  const s = stepsNow([healthDay(TODAY, { steps: 900 }), ...days(14, () => 9000), ...days(42, () => 7000, 15)], clock());
  expect(s).toMatchObject({ today: 900, usual: { steps: 9000, days: 14 }, before: { steps: 7000, days: 42 } });
  expect(s.days).toHaveLength(56);
});
it('leaves a gap for a day without steps, never a zero', () => {
  const s = stepsNow([...days(5, () => 8000), healthDay('2026-12-01', { spo2: 97 }), healthDay('2026-12-02', { steps: 0 })], clock());
  expect(s.days.map((d) => d.day)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09']);
  expect(s).not.toHaveProperty('today');
  expect(s.before).toBeUndefined();
});
it('needs seven days for a usual and fourteen for the weeks before', () => {
  expect(stepsNow(days(6, () => 8000), clock()).usual).toBeUndefined();
  expect(stepsNow([...days(7, () => 8000), ...days(13, () => 5000, 15)], clock())).toMatchObject({ usual: { days: 7 } });
  expect(stepsNow([...days(7, () => 8000), ...days(13, () => 5000, 15)], clock()).before).toBeUndefined();
});
it('drops a count that was corrected to nothing', () => {
  const old = healthDay(TODAY, { steps: 900 });
  expect(stepsNow([{ ...old, id: 'b', steps: 0, updatedAt: old.updatedAt + 1 } as typeof old, old], clock())).not.toHaveProperty('today');
});

it('knows the usual count at this time of day, from days that were read around then', () => {
  const day = (i: number, stepsAt: [number, number][]) => healthDay(addDays(TODAY, -i), { steps: 9000, stepsAt });
  const read = [1, 2, 3, 4, 5].map((i) => day(i, [[660, 3000 + i * 100], [780, 4000 + i * 100]]));
  expect(stepsNow(read, clock('12:00')).usualByNow).toEqual({ steps: 3800, days: 5 });
  // two readings six hours apart say nothing about the middle
  expect(stepsNow(read.map((_, i) => day(i + 1, [[540, 1000], [900, 6000]])), clock('12:00')).usualByNow).toBeUndefined();
  expect(stepsNow(read.slice(1), clock('12:00')).usualByNow).toBeUndefined();
});
