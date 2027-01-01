// What Codex found on 29 Dec 2026 in the screens and on Home, each one checked and put right. What only a finger can do
// (two quick taps, a swipe, a pad left open while the workout ends on the lock screen) is tried on the phone.
import { describe, expect, it } from 'vitest';
import * as pad from '../../src/engine/pad';
import { changeSet, doneSet, isBest } from '../../src/engine/liveWorkout';
import type { AnyRecord, FoodItem, FoodLog } from '../../src/engine/model';
import { oneByOne } from '../../src/engine/oneByOne';
import { setsOf, startSession } from '../../src/engine/workout';
import { foodOfLog, whenEaten } from '../../src/food/again';
import { preview } from '../../src/food/day';
import { addOwnFood, changeItem, itemFood, itemFoods } from '../../src/food/items';
import { changeFood, logFoods } from '../../src/food/log';
import { homeOf } from '../../src/home/home';
import { healthNumbers, homeNumbers } from '../../src/home/numbers';
import { readDay } from '../../src/home/today';
import { toldOf, type FoodTold } from '../../src/home/told';
import { at, food, rec, settings, TZ as HOME_TZ } from '../home/log';
import { fresh, TZ } from './helpers';

const wait = () => new Promise((r) => setTimeout(r, 0));

describe('the point on the pad', () => {
  const set = (field: pad.Field) => pad.pick(pad.open({ logType: 'weightReps', values: { kg: 80, reps: 8 } }, 'kg'), field);
  it('changes nothing where there are no decimals, so closing the pad keeps the set', () => {
    const p = pad.type(set('reps'), '.');
    expect(p).toMatchObject({ dirty: false, fresh: true, text: { kg: '80', reps: '8' } });
    expect(pad.type(p, '9').text.reps).toBe('9');
  });
  it('still begins and carries on a weight, once', () => {
    expect(pad.type(set('kg'), '.').text.kg).toBe('0.');
    const typed = ['8', '2', '.', '5', '.'].reduce(pad.type, set('kg'));
    expect(typed.text.kg).toBe('82.5');
  });
  it('ends a number that is still gliding, like any other key', () => {
    const p = pad.type(pad.glideTo(pad.flick(pad.grab(set('reps'))), 1), '.');
    expect(pad.glideTo(p, 5).text.reps).toBe('9');
  });
});

describe('two things saved at once', () => {
  it('the second waits for the first, and the same one twice is once', async () => {
    const run = oneByOne(), began: string[] = [];
    let free = () => {};
    run('weight 80', () => { began.push('weight'); return new Promise((r) => { free = r; }); });
    run('weight 80', async () => { began.push('weight again'); });
    run('night', async () => { began.push('night'); });
    await wait();
    expect(began).toEqual(['weight']);
    free();
    await wait();
    expect(began).toEqual(['weight', 'night']);
    run('weight 80', async () => { began.push('weight later'); });
    await wait();
    expect(began).toEqual(['weight', 'night', 'weight later']);
  });
  it('one that breaks holds nobody up', async () => {
    const run = oneByOne(), began: string[] = [];
    run('a', async () => { throw new Error('broken'); });
    run('b', async () => { began.push('b'); });
    await wait();
    expect(began).toEqual(['b']);
  });
});

it('a logged food opened again shows the calories it will be saved with', async () => {
  const { e, c } = await fresh();
  const made = addOwnFood({ name: 'Yogurt', basis: 'g', per100: { kcal: 100 } });
  if ('error' in made) throw Error(made.error);
  await e.run(made.action).result;
  const item = () => e.all('foodItem')[0] as FoodItem;
  const logged = logFoods([{ food: itemFood(item())!, qty: { amount: 100, unit: 'g' }, meal: 'breakfast' }], { at: c.now(), tz: TZ });
  if ('error' in logged) throw Error(logged.error);
  await e.run(logged.action).result;
  const richer = changeItem(item(), { per100: { kcal: 200 } });
  if ('error' in richer) throw Error(richer.error);
  await e.run(richer.action).result;
  const log = e.all('food')[0] as FoodLog, qty = { amount: 200, unit: 'g' as const }, opened = foodOfLog(log, e.allRecords())!;
  expect(opened.rebuilt).toBe(false);
  expect(preview(opened.food, qty)!.nutrients.kcal).toBe(200);
  const saved = changeFood(log, { qty }, { foods: itemFoods(e.allRecords()) });
  if ('error' in saved) throw Error(saved.error);
  await e.run(saved.action).result;
  expect((e.all('food')[0] as FoodLog).nutrients.kcal).toBe(200);
  e.close();
});

it('a food put in on an earlier day stands at the hour of the meal it went in', () => {
  const now = new Date(2026, 11, 17, 21).getTime(), hour = (meal: string, day?: string) => new Date(whenEaten(meal, day, [settings()], now, TZ).at).getHours();
  expect([hour('breakfast', '2026-12-16'), hour('dinner', '2026-12-16')]).toEqual([8, 18]);
  expect(whenEaten('dinner', undefined, [settings()], now, TZ).at).toBe(now);
});

it('the star of a new best goes when the set is corrected below it, and comes when it is corrected above', async () => {
  const { e, c } = await fresh(), DAY = '2026-11-02';
  const start = (day: string, reps: number[]) => startSession({ now: c.now(), day, name: 'Push', slots: [{ exerciseId: 'bench-press', sets: reps.map((r) => ({ planned: { kg: 80, reps: r } })) }] });
  const ctx = () => ({ records: e.allRecords(), now: c.now(), tz: TZ });
  const run = async (r: ReturnType<typeof doneSet> | ReturnType<typeof changeSet>) => { if (!r.ok) throw Error(r.why); await e.run(r.action).result; return r; };
  await e.run({ type: 'session.start', label: 'x', ops: start('2026-10-30', [8]).ops }).result;
  const first = e.all('session')[0];
  await run(doneSet(ctx(), setsOf(e.allRecords(), first.id)[0].sets[0].id, { kg: 80, reps: 8 }));
  await e.run({ type: 'session.finish', label: 'x', ops: [{ op: 'update', id: first.id, set: { state: 'finished', endedAt: c.now() } } as never] }).result;
  c.tick(3 * 24 * 3_600_000);
  await e.run({ type: 'session.start', label: 'x', ops: start(DAY, [8]).ops }).result;
  const now = e.all('session').find((s) => s.id !== first.id)!, id = setsOf(e.allRecords(), now.id)[0].sets[0].id;
  expect((await run(doneSet(ctx(), id, { kg: 90, reps: 8 }))) as { best: boolean }).toMatchObject({ best: true });
  expect(isBest(ctx(), id)).toBe(true);
  await run(changeSet(ctx(), id, { kg: 70, reps: 8 }));
  expect(isBest(ctx(), id)).toBe(false);
  await run(changeSet(ctx(), id, { kg: 95, reps: 8 }));
  expect(isBest(ctx(), id)).toBe(true);
  e.close();
});

describe('Home says what Food says', () => {
  const told = (records: AnyRecord[], h: number, m = 0) => { const d = readDay(records, { now: at(17, h, m), tz: HOME_TZ, lang: 'en' }); return toldOf(homeOf(d), d).widgets.food as FoodTold; };
  const complete = rec('n17', 'dayNote', at(17, 20), { day: '2026-12-17', foodComplete: true });
  it('a day marked complete with nothing in it is 0 eaten', () => {
    const f = told([settings(), food(16, 12, 0, 'lunch', 'Chicken and rice', 54, 840), complete], 21);
    expect(f.sub).toBe('0 of 2,400 eaten');
    expect(f.macros[0]).toMatchObject({ name: 'Protein', n: '0' });
  });
  it('a day with nothing in it yet is still nothing logged', () => {
    expect(told([settings(), food(16, 12, 0, 'lunch', 'Chicken and rice', 54, 840)], 21).sub).toBe('Nothing logged yet');
  });
  it('after midnight yesterday is held up against the goal it had', () => {
    const was = settings({ targetsWas: { kcal: [{ to: '2026-12-16', value: 2000 }] } });
    expect(told([was, food(16, 12, 0, 'lunch', 'Chicken and rice', 54, 500)], 4, 30).sub).toBe('500 of 2,000 eaten');
  });
});

it('the Health tab counts its three numbers alone, and gets the same ones', async () => {
  const { e, c } = await fresh();
  expect(healthNumbers(e, c.now(), TZ)).toBeNull();
  await e.run({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'h', kind: 'healthDay', day: '2026-11-02', steps: 7332, restHr: 54 } as never }] }).result;
  expect(healthNumbers(e, c.now(), TZ)).toEqual(homeNumbers(e, c.now(), TZ).health);
  expect(healthNumbers(e, c.now(), TZ)).toMatchObject({ steps: 7332, restHr: 54 });
  e.close();
});
