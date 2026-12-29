/** Three meals to pick from where they add food (docs/learning.md): what is offered, why, and how a wrong one goes away. */
import { describe, expect, it } from 'vitest';
import type { AnyRecord, FoodLog, Lesson } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { allowAgain, logAgain, mealsFor, eatenFoods, lessonsIn, lineAmount, lineOf, linesOf, refuse, saidNoTo, threeFor, whyMeal, without, type Slot } from '../../src/home/usual';
import { clock, fresh } from '../engine/helpers';
import { at, food, TZ } from './log';

const TODAY = '2026-12-17', names = (rs: AnyRecord[], meal = 'breakfast', day = TODAY) => threeFor(rs, day, meal, TZ, 4).map((m) => m.name.en);
const days = (ds: number[], name: string, meal = 'breakfast', h = 8, more: object = {}) => ds.map((d) => ({ ...food(d, h, 0, meal, name, 20), id: `${name}-${meal}-${d}-${h}`, ...more }) as AnyRecord);
const no = (of: string[], kind: Lesson['no'], ms: number) => ({ id: `no-${ms}`, kind: 'lesson', about: 'meal', meal: 'breakfast', foods: of.map((n) => `log:${n.toLowerCase()}`), name: of.join(), no: kind, at: ms, createdAt: ms, tz: TZ }) as unknown as AnyRecord;

describe('three meals to pick from', () => {
  it('nothing until something is logged, and the first breakfast is there the next day', () => {
    expect(names([])).toEqual([]);
    expect(names(days([16], 'Skyr'))).toEqual(['Skyr']);
    expect(names(days([16], 'Skyr'), 'lunch')).toEqual([]);
    expect(names(days([16], 'Skyr'), 'pre-workout')).toEqual([]); // a meal of an old naming has no usual one
  });
  it('the one that is nearly always so, then last time, then what they have most', () => {
    expect(names([...days([2, 3, 4], 'Eggs'), ...days([7, 8, 9], 'Skyr'), ...days([10], 'Toast'), ...days([11], 'Oats')])).toEqual(['Oats', 'Skyr', 'Eggs']);
    expect(names([...days([9, 10, 11, 14, 15], 'Skyr'), ...days([16], 'Oats')])).toEqual(['Skyr', 'Oats']);
  });
  it('a weekend is asked about weekends first, and falls back on the week', () => {
    const rs = [...days([5, 6, 12], 'Pancakes'), ...days([7, 8, 9, 10, 11, 14, 15, 16], 'Skyr'), ...days([17, 18], 'Oats')];
    expect(names(rs, 'breakfast', '2026-12-19')).toEqual(['Oats', 'Pancakes', 'Skyr']);
  });
  it('the amounts are the ones they had last, and the same meal with a thing more is not a second row', () => {
    const rs = [...days([10, 11, 14], 'Skyr'), ...days([15], 'Skyr', 'breakfast', 8, { portion: { amount: 350, unit: 'g' }, grams: 350 }), ...days([16], 'Skyr'), ...days([16], 'Honey', 'breakfast', 9)];
    const [first, ...rest] = threeFor(rs, TODAY, 'breakfast', TZ, 4);
    expect(rest).toEqual([]);
    expect(first.name.en).toBe('Skyr'); expect(first.foods[0].portion.amount).toBe(350);
  });
  it('"my usual breakfast" goes in unseen, so it is really usual: never one food that was in several, nor three of twenty', () => {
    const asked = (rs: AnyRecord[]) => mealsFor(eatenFoods(rs, 4), TODAY, 'breakfast', TZ).asked?.name.en;
    expect(asked([...days([9, 10], 'Potatoes'), ...days([11], 'Potatoes'), ...days([11], 'Pork', 'breakfast', 9), ...days([14], 'Potatoes'), ...days([14], 'Eggs', 'breakfast', 9), ...days([15], 'Oats'), ...days([16], 'Toast')])).toBeUndefined();
    expect(asked([...days([1, 2, 3], 'Potatoes'), ...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].flatMap((d) => days([d], `Dish ${d}`))])).toBeUndefined();
    expect(asked([...days([9, 10, 11, 14], 'Skyr'), ...days([9, 10, 11], 'Berries', 'breakfast', 9), ...days([15, 16], 'Toast')])).toBe('Skyr and Berries');
    expect(asked([...days([9, 10, 11], 'Skyr'), ...days([14, 15, 16], 'Oats')])).toBe('Oats');
  });
  it('yesterday’s dinner put in this morning gets what they had before it, not after', () => {
    const rs = [...days([14], 'Curry', 'dinner', 19), ...days([16], 'Pizza', 'dinner', 19)];
    expect(names(rs, 'dinner', '2026-12-15')).toEqual(['Curry']);
  });
  it('two snacks an evening apart are two, and nothing older than four months is offered', () => {
    expect(names([...days([16], 'Banana', 'snack', 15), ...days([16], 'Nuts', 'snack', 21)], 'snack')).toEqual(['Nuts', 'Banana']);
    expect(names(days([1], 'Skyr'), 'breakfast', '2027-04-10')).toEqual([]);
  });
  it('coffee first: the rest of the breakfast it belongs to; another lunch already: none', () => {
    const rs = [...days([15, 16], 'Coffee'), ...days([15, 16], 'Skyr', 'breakfast', 9)];
    expect(names([...rs, ...days([17], 'Coffee')])).toEqual(['Skyr']);
    expect(names([...rs, ...days([17], 'Coffee'), ...days([17], 'Skyr', 'breakfast', 9)])).toEqual([]);
    expect(names([...rs, ...days([17], 'Burger')])).toEqual([]);
    const [m] = threeFor(rs, TODAY, 'breakfast', TZ, 4);
    expect(without(m, days([17], 'Coffee') as FoodLog[])!.foods.map((f) => f.name)).toEqual(['Skyr']);
    expect(without(m, m.foods)).toBeUndefined();
  });
  it('says why in counts from the log', () => {
    const [skyr, oats] = threeFor([...days([9, 10, 11, 14, 15], 'Skyr'), ...days([16], 'Oats')], TODAY, 'breakfast', TZ, 4);
    expect(whyMeal(skyr, TODAY, 'en')).toBe('You had it at 5 of the last 6 breakfasts you logged on a weekday. The last time was 2 days ago.');
    expect(whyMeal(oats, TODAY, 'en')).toBe('You had it yesterday.');
    expect(whyMeal(skyr, TODAY, 'da')).toBe('Du havde det 5 af de sidste 6 gange du loggede morgenmad på en hverdag. Sidst for 2 dage siden.');
  });
});

describe('an offered meal, opened before it is logged', () => {
  const skyr = days([14, 15, 16], 'Skyr'), rs = [...skyr, ...days([9, 10, 11], 'Honey'), ...days([10], 'Oats'), ...days([1, 2, 3, 4, 7], 'Banana', 'snack', 15)];
  it('has its own foods in, and under them what else they have at that meal, not what is there today', () => {
    const [m] = threeFor(rs, TODAY, 'breakfast', TZ, 4), show = (more: AnyRecord[] = []) => { const l = linesOf(m, [...rs, ...more], TODAY, 4); return [l.mine, l.also].map((x) => x.map((y) => `${y.food.name}${y.on ? ' in' : ''}`)); };
    expect(show()).toEqual([['Skyr in'], ['Honey', 'Oats']]);
    expect(show(days([17], 'Honey'))).toEqual([['Skyr in'], ['Oats']]);
  });
  it('another amount gives the numbers a logged one would have, and only what the app offered is marked as offered', () => {
    const [m] = threeFor(rs, TODAY, 'breakfast', TZ, 4), more = lineAmount(m.foods[0], { amount: 400, unit: 'g' }, {}) as FoodLog;
    expect(more).toMatchObject({ id: m.foods[0].id, portion: { amount: 400, unit: 'g' }, nutrients: { protein: 40 } });
    const found = lineOf({ food: { id: 'x', name: 'Kiwi', source: 'own', basis: 'g', per100: { kcal: 60 }, portions: [] }, qty: { amount: 100, unit: 'g' }, meal: 'breakfast' }, { at: at(17, 8), tz: TZ }) as FoodLog;
    const a = logAgain([more, found], { day: TODAY, meal: 'breakfast' }, { at: at(17, 8), tz: TZ }, 'three', m.refs)!;
    expect(a.ops!.map((o) => { const { name, picked, nutrients } = (o as unknown as { record: FoodLog }).record; return [name, picked, nutrients.kcal !== undefined]; })).toEqual([['Skyr', 'three', true], ['Kiwi', undefined, true]]);
  });
});

describe('Home, which logs with one tap', () => {
  it('names a meal only when it was mostly the very same foods, not just alike', () => {
    const named = (honey: number[]) => { const rs = [...days([8, 9, 10, 11, 14, 15], 'Skyr'), ...days(honey, 'Honey', 'breakfast', 9)]; const m = mealsFor(eatenFoods(rs, 4), '2026-12-16', 'breakfast', TZ); return [m.named?.name.en, m.three.length]; };
    expect(named([8, 9, 10, 11])).toEqual(['Skyr and Honey', 1]);
    expect(named([8, 9, 10])).toEqual([undefined, 1]);
  });
});

describe('a wrong one', () => {
  const skyr = days([8, 9, 10, 11, 14], 'Skyr'), all = (rs: AnyRecord[], slot: Slot = 'breakfast') => mealsFor(eatenFoods(rs, 4), TODAY, slot, TZ, lessonsIn(rs));
  it('"never" is gone from the three, from Home and from "my usual breakfast", for that meal only', () => {
    const rs = [...skyr, ...days([14], 'Skyr', 'snack', 15), no(['Skyr'], 'ever', at(14, 20))];
    expect(all(rs)).toEqual({ three: [] });
    expect(names(rs, 'snack')).toEqual(['Skyr']);
  });
  it('"not any more" is over when they had it twice again by themselves, not by the offer', () => {
    const rs = [...skyr, no(['Skyr'], 'now', at(14, 20))];
    expect(names(rs)).toEqual([]);
    expect(names([...rs, ...days([15], 'Skyr')])).toEqual([]);
    expect(names([...rs, ...days([15], 'Skyr'), ...days([16], 'Skyr', 'breakfast', 8, { picked: 'three' })])).toEqual([]);
    expect(names([...rs, ...days([15, 16], 'Skyr')])).toEqual(['Skyr']);
  });
  it('is written and undone through the app, and a logged offer says that it was one', async () => {
    const c = clock(at(17, 8)), { e } = await fresh({ c });
    const strip = ({ v: _v, rev: _r, createdAt: _c, updatedAt: _u, source: _s, ...rest }: Record<string, unknown>) => ({ op: 'create' as const, record: rest as unknown as NewRecord });
    await e.commit({ type: 'setup', label: 'setup', ops: skyr.map((r) => strip(r as unknown as Record<string, unknown>)) });
    const three = () => threeFor(e.allRecords(), TODAY, 'breakfast', TZ, 4), [m] = three();
    const said = await e.commit(refuse(m, 'now'));
    expect(said.status).toBe('saved'); expect(three()).toEqual([]);
    await e.undo(said.action!.id);
    expect(three()).toHaveLength(1);
    const logged = await e.commit(logAgain(m.foods, { day: TODAY, meal: 'breakfast' }, { at: c.now(), tz: TZ }, 'three')!);
    expect(logged.action!.label).toBe('Logged Skyr');
    const mine = e.all('food').find((f) => f.day === TODAY) as FoodLog;
    expect(mine).toMatchObject({ name: 'Skyr', picked: 'three', portion: { amount: 200, unit: 'g' } });
    // copied to another day by hand it is no longer the app's offer
    expect(logAgain([mine], { day: TODAY, meal: 'lunch' }, { at: c.now(), tz: TZ }, undefined)!.ops![0]).toMatchObject({ record: { picked: undefined } });
  });
  it('"never" can be undone at once, and taken back on any later day, with an Undo of its own', async () => {
    const c = clock(at(17, 8)), { e } = await fresh({ c });
    const strip = ({ v: _v, rev: _r, createdAt: _c, updatedAt: _u, source: _s, ...rest }: Record<string, unknown>) => ({ op: 'create' as const, record: rest as unknown as NewRecord });
    await e.commit({ type: 'setup', label: 'setup', ops: skyr.map((r) => strip(r as unknown as Record<string, unknown>)) });
    const three = () => threeFor(e.allRecords(), TODAY, 'breakfast', TZ, 4).length, nos = (meal = 'breakfast') => saidNoTo(e.allRecords(), TODAY, meal, 4), [m] = threeFor(e.allRecords(), TODAY, 'breakfast', TZ, 4);
    const never = await e.commit(refuse(m, 'ever'));
    expect([three(), nos().map((l) => l.name), nos('dinner')]).toEqual([0, ['Skyr'], []]);
    await e.undo(never.action!.id);
    expect([three(), nos()]).toEqual([1, []]);
    // said twice, both ways: one line in the list, and taking it back takes both
    await e.commit(refuse(m, 'now')); await e.commit(refuse(m, 'ever'));
    expect(nos().map((l) => l.no)).toEqual(['ever']);
    const again = await e.commit(allowAgain(nos()[0], e.allRecords()));
    expect(again.action!.label).toBe('Can suggest Skyr for breakfast again');
    expect([three(), nos()]).toEqual([1, []]);
    await e.undo(again.action!.id);
    expect([three(), nos().length]).toEqual([0, 1]);
  });
  it('the list leaves out a "not any more" that is over', () => {
    const rs = [...skyr, no(['Skyr'], 'now', at(14, 20))], list = (x: AnyRecord[]) => saidNoTo(x, TODAY, 'breakfast', 4).length;
    expect([list(rs), list([...rs, ...days([15], 'Skyr')]), list([...rs, ...days([15, 16], 'Skyr')])]).toEqual([1, 1, 0]);
  });
});
