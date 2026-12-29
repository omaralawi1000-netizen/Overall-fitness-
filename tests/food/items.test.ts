// Own foods, recipes and saved meals (docs/food.md, stage 4b): through the real engine, so they save, survive a reopen
// and have Undo.
import { describe, expect, it } from 'vitest';
import type { FoodItem, FoodLog } from '../../src/engine/model';
import { Engine } from '../../src/engine/engine';
import { foodById } from '../../src/food/library';
import { addOwnFood, addRecipe, changeItem, itemFood, itemFoods, logMeal, recipeNumbers, removeItem, saveMeal, savedItems } from '../../src/food/items';
import { changeFood, logFoods } from '../../src/food/log';
import { lookupBarcode } from '../../src/food/online';
import { searchFoods } from '../../src/food/search';
import { foodByDay } from '../../src/food/totals';
import { fresh, TZ } from '../engine/helpers';

const at = Date.parse('2026-12-03T08:15:00+01:00');
const when = { at, tz: TZ };
type Made = { action: Parameters<Engine['run']>[0]; id: string } | { error: string };
const ok = (r: Made | { action: Parameters<Engine['run']>[0] } | { error: string }) => { if ('error' in r) throw new Error(r.error); return r; };
const item = (e: Engine, id: string) => e.get<'foodItem'>(id) as FoodItem;
const foods = (e: Engine) => e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
const beef = foodById('dtu:1663')!; // an egg, as a stand-in ingredient with a known portion
const skyr = foodById('dtu:1693')!;

describe('own foods', () => {
  it('adds one, finds it by name and barcode, logs it, and Undo removes it', async () => {
    const { e, idb, name, c } = await fresh();
    c.set(at);
    const made = ok(addOwnFood({ name: 'Zyxo proteinbar', brand: 'Zyxo', barcode: '5701 2345 67890', per100: { kcal: 380, protein: 33, carbs: 30, fat: 12 },
      portions: [{ label: '1 bar', amount: 55 }] })) as { action: Parameters<Engine['run']>[0]; id: string };
    expect(made.action.label).toBe('Added your food Zyxo proteinbar');
    expect((await e.run(made.action).result).status).toBe('saved');
    e.close?.();
    const again = await Engine.open({ idb, name, now: c.now, tz: () => TZ });
    const it = item(again, made.id);
    expect(it).toMatchObject({ type: 'own', name: 'Zyxo proteinbar', barcode: '5701234567890', basis: 'g', portions: [{ label: '1 bar', amount: 55 }] });

    const mine = itemFoods(again.allRecords());
    expect(searchFoods('zyxo bar', { extra: mine })[0].food.id).toBe(made.id);
    expect(await lookupBarcode('05701234567890', { own: mine, fetch: () => { throw new Error('no internet needed'); } })).toMatchObject({ status: 'ok', from: 'offline', food: { id: made.id } });

    const f = itemFood(it)!;
    const log = ok(logFoods([{ food: f, qty: { amount: 1, unit: 'portion', portionId: 'p0' } }], when)) as { action: Parameters<Engine['run']>[0] };
    await again.run(log.action).result;
    expect(foods(again)[0]).toMatchObject({ foodRef: made.id, dataSource: 'custom', grams: 55, estimated: false, nutrients: { kcal: 209, protein: 18.2 } });

    const add = again.actions().find((a) => a.type === 'foodItem.add')!;
    await again.undo(add.id);
    expect(savedItems(again.allRecords())).toHaveLength(0);
    expect(foods(again)).toHaveLength(1); // a food logged from it stays as it was
  });

  it('refuses a food it cannot trust, and changes one without touching earlier logs', async () => {
    expect(addOwnFood({ name: ' ', per100: { kcal: 100 } })).toEqual({ error: 'a food needs a name' });
    expect(addOwnFood({ name: 'X', per100: { protein: 10 } })).toEqual({ error: 'calories are needed' });
    expect(addOwnFood({ name: 'X', per100: { kcal: 100, fat: -1 } })).toEqual({ error: 'fat must be a number of 0 or more' });
    expect(addOwnFood({ name: 'X', per100: { kcal: 1900 } })).toEqual({ error: 'more than 900 kcal per 100 is not a food' });

    const { e } = await fresh();
    const made = ok(addOwnFood({ name: 'Shake', basis: 'ml', per100: { kcal: 60, protein: 8 }, note: 'gym' })) as { action: Parameters<Engine['run']>[0]; id: string };
    await e.run(made.action).result;
    const ch = ok(changeItem(item(e, made.id), { per100: { kcal: 70, protein: 9 }, note: '' })) as { action: Parameters<Engine['run']>[0] };
    await e.run(ch.action).result;
    expect(item(e, made.id)).toMatchObject({ basis: 'ml', per100: { kcal: 70, protein: 9 } });
    expect(item(e, made.id).note).toBeUndefined();
  });
});

describe('changing a logged own food', () => {
  it('works the new portion out from your food, and never scales the old portion for a different one', async () => {
    const { e } = await fresh();
    const made = ok(addOwnFood({ name: 'Müsli', per100: { kcal: 400 }, portions: [{ label: 'small bowl', amount: 30 }, { label: 'large bowl', amount: 90 }] })) as { action: Parameters<Engine['run']>[0]; id: string };
    await e.run(made.action).result;
    const f = itemFood(item(e, made.id))!;
    await e.run((ok(logFoods([{ food: f, qty: { amount: 1, unit: 'portion', portionId: 'p0' } }], when)) as { action: Parameters<Engine['run']>[0] }).action).result;
    const rec = foods(e)[0];
    expect(changeFood(rec, { qty: { amount: 1, unit: 'portion', portionId: 'p1' } })).toHaveProperty('error'); // unknown food: asked, not scaled
    const ch = ok(changeFood(rec, { qty: { amount: 1, unit: 'portion', portionId: 'p1' } }, { foods: itemFoods(e.allRecords()) })) as { action: Parameters<Engine['run']>[0] };
    await e.run(ch.action).result;
    expect(foods(e)[0]).toMatchObject({ grams: 90, nutrients: { kcal: 360 } });
  });
});

describe('recipes', () => {
  it('adds up the ingredients, splits them into servings and logs a serving', async () => {
    const { e } = await fresh();
    const made = ok(addRecipe('Skyrbowl', [{ food: skyr, qty: { amount: 300, unit: 'g' } }, { food: beef, qty: { amount: 2, unit: 'portion', portionId: 'p0' } }], { servings: 2 })) as { action: Parameters<Engine['run']>[0]; id: string };
    await e.run(made.action).result;
    const r = item(e, made.id);
    expect(r.parts!.map((p) => p.grams)).toEqual([300, 110]);
    const n = recipeNumbers(r);
    expect(n.grams).toBe(410);
    expect(n.total.kcal).toBe(r.parts![0].nutrients.kcal! + r.parts![1].nutrients.kcal!);
    expect(n.perServing.kcal).toBe(Math.round(n.total.kcal! / 2));
    const f = itemFood(r)!;
    expect(f).toMatchObject({ id: made.id, source: 'recipe', basis: 'g', portions: [{ id: 'serving', amount: 205, verified: true }, { id: 'whole', amount: 410 }] });
    expect(searchFoods('skyrbowl', { extra: [f] })[0].food.id).toBe(made.id);
    await e.run((ok(logFoods([{ food: f, qty: { amount: 1, unit: 'portion', portionId: 'serving' } }], when)) as { action: Parameters<Engine['run']>[0] }).action).result;
    expect(foods(e)[0]).toMatchObject({ dataSource: 'recipe', grams: 205, estimated: true }); // the eggs were a typical size: so is a serving's number
    await e.run((ok(logFoods([{ food: f, qty: { amount: 100, unit: 'g' } }], when)) as { action: Parameters<Engine['run']>[0] }).action).result;
    expect(foods(e).find((x) => x.grams === 100)?.estimated).toBe(true); // in grams too
    expect(Math.abs(foods(e)[0].nutrients.kcal! - n.perServing.kcal!)).toBeLessThanOrEqual(1);
  });

  it('uses the cooked weight when weighed, and keeps a nutrient unknown when one ingredient lacks it', () => {
    const parts = [
      { name: 'A', dataSource: 'reference' as const, portion: { amount: 500, unit: 'g' as const }, grams: 500, nutrients: { kcal: 1000, protein: 100 } },
      { name: 'B', dataSource: 'off' as const, portion: { amount: 1, unit: 'portion' as const }, nutrients: { kcal: 200 } },
    ];
    expect(recipeNumbers({ parts, servings: 4 })).toEqual({ total: { kcal: 1200 }, perServing: { kcal: 300 } }); // no weight: B has no grams
    expect(recipeNumbers({ parts, servings: 4, cookedGrams: 1500 })).toMatchObject({ grams: 1500, per100: { kcal: 80 } });
    expect(itemFood({ type: 'recipe', parts, servings: 4 } as unknown as FoodItem)).toBeNull(); // can't be logged by weight yet
  });
});

describe('saved meals', () => {
  it('saves a logged breakfast and logs it again another day in one Undo', async () => {
    const { e, c } = await fresh();
    c.set(at);
    await e.run((ok(logFoods([{ food: skyr, qty: { amount: 200, unit: 'g' } }, { food: beef, qty: { amount: 2, unit: 'portion', portionId: 'p0' } }], when)) as { action: Parameters<Engine['run']>[0] }).action).result;
    const made = ok(saveMeal('Morgenmad', foods(e))) as { action: Parameters<Engine['run']>[0]; id: string };
    await e.run(made.action).result;
    expect(item(e, made.id).parts).toHaveLength(2);
    expect(itemFood(item(e, made.id))).toBeNull(); // a meal is several foods

    const next = Date.parse('2026-12-04T08:00:00+01:00');
    const log = ok(logMeal(item(e, made.id), { at: next, tz: TZ })) as { action: Parameters<Engine['run']>[0] };
    expect(log.action.label).toBe('Logged Morgenmad (2 foods)');
    await e.run(log.action).result;
    const days = foodByDay(e.allRecords());
    expect(days.get('2026-12-04')!.entries).toBe(2);
    expect(days.get('2026-12-04')!.sum.kcal).toBe(days.get('2026-12-03')!.sum.kcal);
    expect(days.get('2026-12-04')!.foods.every((f) => f.meal === 'breakfast')).toBe(true);
    expect(days.get('2026-12-04')!.estimated).toBe(true); // the eggs were a typical size then, and still are

    await e.undo(e.actions().find((a) => a.label === 'Logged Morgenmad (2 foods)')!.id);
    expect(foodByDay(e.allRecords()).has('2026-12-04')).toBe(false);
    await e.run(removeItem(item(e, made.id))).result;
    expect(savedItems(e.allRecords(), 'meal')).toHaveLength(0);
  });
});
