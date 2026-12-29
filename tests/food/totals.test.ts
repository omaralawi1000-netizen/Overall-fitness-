// Food totals (docs/food.md, stage 3): missing food is missing, never zero (Omar, 2 Dec).
import { describe, expect, it } from 'vitest';
import type { AnyRecord, FoodLog } from '../../src/engine/model';
import { average, dayFood, foodByDay, left, nutrientState, sumFoods } from '../../src/food/totals';

let n = 0;
const at = (day: string, h = 12) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00+01:00`);
const food = (day: string, nutrients: FoodLog['nutrients'], o: Partial<FoodLog> = {}): AnyRecord => ({
  id: `f${n++}`, kind: 'food', v: 1, at: at(day, o.meal === 'dinner' ? 19 : 8), tz: 'Europe/Copenhagen', day, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1,
  name: 'x', meal: 'breakfast', dataSource: 'reference', portion: { amount: 100, unit: 'g' }, estimated: false, nutrients, ...o,
} as AnyRecord);
const complete = (day: string): AnyRecord => ({ id: `day:${day}`, kind: 'dayNote', v: 1, at: at(day, 22), tz: 'Europe/Copenhagen', day, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1, foodComplete: true } as AnyRecord);

describe('a day', () => {
  it('adds up by day and by meal, oldest first', () => {
    const d = dayFood([food('2026-12-03', { kcal: 300, protein: 20 }), food('2026-12-03', { kcal: 600, protein: 40 }, { meal: 'dinner' }), food('2026-12-02', { kcal: 999 })], '2026-12-03');
    expect(d).toMatchObject({ status: 'partial', entries: 2, sum: { kcal: 900, protein: 60 }, missing: ['carbs', 'fat', 'fibre', 'sugar', 'satFat', 'sodium'] });
    expect(d.meals.map((m) => [m.meal, m.total.sum.kcal])).toEqual([['breakfast', 300], ['dinner', 600]]);
  });

  it('an empty day is unknown, not zero', () => {
    const d = dayFood([], '2026-12-03');
    expect(d.status).toBe('empty');
    expect(d.sum.kcal).toBeUndefined();
    expect(nutrientState(d, 'kcal')).toBe('unknown');
  });

  it('300 kcal logged is "at least 300" until the day is marked complete', () => {
    const recs = [food('2026-12-03', { kcal: 300, protein: 25 })];
    expect(nutrientState(dayFood(recs, '2026-12-03'), 'kcal')).toBe('atLeast');
    const done = dayFood([...recs, complete('2026-12-03')], '2026-12-03');
    expect([done.status, nutrientState(done, 'kcal')]).toEqual(['complete', 'whole']);
  });

  it('a food with no value for a nutrient makes that total a floor, even on a complete day', () => {
    const d = dayFood([food('2026-12-03', { kcal: 300, fat: 10 }), food('2026-12-03', { kcal: 200 }), complete('2026-12-03')], '2026-12-03');
    expect([nutrientState(d, 'kcal'), nutrientState(d, 'fat')]).toEqual(['whole', 'atLeast']);
  });

  it('says when estimates went in', () => {
    expect(sumFoods([food('2026-12-03', { kcal: 100 }, { estimated: true }) as FoodLog]).estimated).toBe(true);
  });

  it('works out what is left of a target, as "at most" while the day is open', () => {
    const d = dayFood([food('2026-12-03', { kcal: 1800, protein: 120 })], '2026-12-03');
    expect(left(d, { kcal: 2500, protein: 150 })).toEqual({ kcal: { value: 700, atMost: true }, protein: { value: 30, atMost: true } });
  });

  it('skips deleted foods', () => {
    expect(dayFood([food('2026-12-03', { kcal: 300 }, { deleted: true } as never)], '2026-12-03').status).toBe('empty');
  });
});

describe('averages', () => {
  const days = (recs: AnyRecord[]) => [...foodByDay(recs).values()];
  it('average complete days when there are 3 or more', () => {
    const recs = ['2026-12-01', '2026-12-02', '2026-12-03'].flatMap((d, i) => [food(d, { kcal: 2000 + i * 300 }), complete(d)]);
    recs.push(food('2026-11-30', { kcal: 400 })); // an incomplete day: left out
    expect(average(days(recs), 'kcal')).toEqual({ value: 2300, days: 3, estimatedDays: 0, basis: 'complete' });
  });
  it('counts a day marked complete with nothing logged as 0, but never an unmarked empty day', () => {
    const recs = [food('2026-12-01', { kcal: 2400 }), complete('2026-12-01'), complete('2026-12-02'), complete('2026-12-03')];
    expect(average(days(recs), 'kcal')).toEqual({ value: 800, days: 3, estimatedDays: 0, basis: 'complete' });
  });
  it('otherwise say it is only what was logged', () => {
    const recs = [food('2026-12-01', { kcal: 300 }), food('2026-12-02', { kcal: 500 })];
    expect(average(days(recs), 'kcal')).toEqual({ value: 400, days: 2, estimatedDays: 0, basis: 'logged' });
    expect(average([], 'kcal')).toBeUndefined();
  });
});
