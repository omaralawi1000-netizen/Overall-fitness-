// Logging food (docs/food.md, stage 2): through the real engine, so it saves, survives a reopen and has Undo.
import { describe, expect, it } from 'vitest';
import type { FoodLog } from '../../src/engine/model';
import type { Food } from '../../src/food/types';
import { Engine } from '../../src/engine/engine';
import { foodById } from '../../src/food/library';
import { amountFirst } from '../../src/food/search';
import { changeFood, defaultMeal, lentSlice, logFoods, measure, readFood, readyItems, removeFoods, scale } from '../../src/food/log';
import { fresh, TZ } from '../engine/helpers';

const skyr = foodById('dtu:1693')!; // Skyr, 0.2 % fedt
const kcal = (g: number) => Math.round((skyr.per100.kcal! * g) / 100);
const egg = foodById('dtu:1663')!;
const milk = foodById('dtu:33')!;
const foods = (e: Engine) => e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
const at = Date.parse('2026-12-03T08:15:00+01:00');
const when = { at, tz: TZ };
function action(r: ReturnType<typeof logFoods>) { if ('error' in r) throw new Error(r.error); return r.action; }

describe('amounts and numbers', () => {
  it('scales per-100 numbers and keeps unknown ones unknown', () => {
    expect(scale({ kcal: 61, protein: 11.1 }, 200)).toEqual({ kcal: 122, protein: 22.2 });
    expect(scale({ kcal: 100 }, 50)).not.toHaveProperty('fat');
  });
  it('turns portions and millilitres into grams', () => {
    expect(measure(egg, { amount: 2, unit: 'portion', portionId: 'p0' })).toMatchObject({ basisAmount: 110, grams: 110, portion: { amount: 2, unit: 'portion', label: '1 æg ~55 g' } });
    expect(measure(milk, { amount: 200, unit: 'ml' })).toMatchObject({ basisAmount: 206, grams: 206, convertedByDensity: true });
    expect(measure(skyr, { amount: 200, unit: 'ml' })?.grams).toBe(208); // a dairy product: about 1.04 g per ml
    expect(measure(foodById('dtu:1010')!, { amount: 200, unit: 'ml' })).toBeNull(); // leverpostej: no known density, ask, don't guess
    expect(measure(egg, { amount: 1, unit: 'portion', portionId: 'nope' })).toBeNull();
  });
  it('puts a food in the meal the hour says', () => {
    expect(defaultMeal(at, TZ)).toBe('breakfast');
    expect(defaultMeal(Date.parse('2026-12-03T12:30:00+01:00'), TZ)).toBe('lunch');
    expect(defaultMeal(Date.parse('2026-12-03T19:00:00+01:00'), TZ)).toBe('dinner');
    expect(defaultMeal(Date.parse('2026-12-03T23:30:00+01:00'), TZ)).toBe('snack');
  });
  it('calls what is eaten in the night a snack, until his new day begins', () => {
    const night = (t: string, dayStart?: number) => defaultMeal(Date.parse(`2026-12-30T${t}:00+01:00`), TZ, dayStart);
    expect([night('00:26'), night('03:59', 4), night('04:30'), night('04:30', 5), night('05:00', 5)]).toEqual(['snack', 'snack', 'breakfast', 'snack', 'breakfast']);
  });
});

describe('logging through the engine', () => {
  it('logs several foods as one action, saved and back after a reopen', async () => {
    const { e, idb, name, c } = await fresh();
    c.set(at);
    const a = action(logFoods([{ food: skyr, qty: { amount: 200, unit: 'g' } }, { food: egg, qty: { amount: 2, unit: 'portion', portionId: 'p0' } }], when));
    expect(a.label).toBe('Logged 200 g Skyr, 0.2 % fat and 2 × egg (about 110 g) Eggs, chicken, free-range (outdoor) hens, raw');
    expect((await e.run(a).result).status).toBe('saved');
    e.close?.();
    const again = await Engine.open({ idb, name, now: c.now, tz: () => TZ });
    const got = foods(again).sort((x, y) => x.name.localeCompare(y.name));
    expect(got).toHaveLength(2);
    expect(got[1]).toMatchObject({ name: 'Skyr, 0.2 % fedt', meal: 'breakfast', day: '2026-12-03', foodRef: 'dtu:1693', dataSource: 'reference', grams: 200, estimated: false, nutrients: { kcal: kcal(200) } });
    expect(got[0]).toMatchObject({ foodRef: 'dtu:1663', grams: 110, estimated: true }); // a typical egg size is a guess
  });

  it('copies the numbers in: the log keeps them even if the library changes later', async () => {
    const { e } = await fresh();
    await e.run(action(logFoods([{ food: { ...skyr, per100: { ...skyr.per100 } }, qty: { amount: 100, unit: 'g' } }], when))).result;
    expect(foods(e)[0].nutrients.kcal).toBe(Math.round(skyr.per100.kcal!));
  });

  it('marks products and old typed-in foods honestly', async () => {
    const { e } = await fresh();
    const tulip = readFood('200 g tulip kyllingebryst').picks[0].food!;
    const old = foodById('ref:chicken-raw')!;
    await e.run(action(logFoods([{ food: tulip, qty: { amount: 200, unit: 'g' } }, { food: old, qty: { amount: 150, unit: 'g' } }], when))).result;
    const [p, o] = [foods(e).find((f) => f.foodRef === tulip.id)!, foods(e).find((f) => f.foodRef === old.id)!];
    expect(p).toMatchObject({ dataSource: 'off', brand: 'Tulip', estimated: false });
    expect(o.estimated).toBe(true);
  });

  it('changes the amount, the meal, or the food, and Undo puts it back', async () => {
    const { e } = await fresh();
    await e.run(action(logFoods([{ food: skyr, qty: { amount: 200, unit: 'g' } }], when))).result;
    const rec = foods(e)[0];
    const ch = changeFood(rec, { qty: { amount: 300, unit: 'g' }, meal: 'snack' });
    if ('error' in ch) throw new Error(ch.error);
    const { id, result } = e.run(ch.action);
    await result;
    expect(foods(e)[0]).toMatchObject({ grams: 300, meal: 'snack', nutrients: { kcal: kcal(300) } });
    await e.undo(id);
    expect(foods(e)[0]).toMatchObject({ grams: 200, meal: 'breakfast', nutrients: { kcal: kcal(200) } });
    const sw = changeFood(foods(e)[0], { food: milk });
    if ('error' in sw) throw new Error(sw.error);
    await e.run(sw.action).result;
    expect(foods(e)[0]).toMatchObject({ foodRef: 'dtu:33', grams: 200 });
  });

  it('says what changed: the amount for the same food, the food for a swap', async () => {
    const { e } = await fresh();
    await e.run(action(logFoods([{ food: skyr, qty: { amount: 180, unit: 'g' } }], when))).result;
    const rec = foods(e)[0], label = (r: FoodLog, ch: Parameters<typeof changeFood>[1]) => action(changeFood(r, ch)).label;
    expect(label(rec, { qty: { amount: 150, unit: 'g' } })).toBe('Changed Skyr, 0.2 % fat: 180 g → 150 g');
    // a food the library doesn't have is rebuilt from the log and handed over with the new amount: still no swap
    const own = { ...rec, name: 'Salmon', foodRef: undefined };
    expect(label(own, { qty: { amount: 150, unit: 'g' }, food: { ...skyr, id: 'log:x', name: 'Salmon', nameEn: undefined } })).toBe('Changed Salmon: 180 g → 150 g');
    expect(label(rec, { qty: { amount: 180, unit: 'g' }, meal: 'snack' })).toBe('Changed Skyr, 0.2 % fat');
    expect(label(rec, { food: milk })).toMatch(/^Changed Skyr, 0.2 % fat → /);
    expect(label(rec, { qty: { amount: 2, unit: 'portion', portionId: 'p0' }, food: egg })).toMatch(/→ Eggs, chicken/);
  });

  it('scales a logged food that is no longer in the library', async () => {
    const { e } = await fresh();
    await e.commit({ type: 'test', label: 'old', ops: [{ op: 'create', record: { id: 'f1', kind: 'food', day: '2026-12-03', name: 'Mors frikadeller', meal: 'dinner', foodRef: 'old:x', dataSource: 'estimate', portion: { amount: 2, unit: 'piece' }, estimated: true, nutrients: { kcal: 300 } } as never }] });
    const ch = changeFood(foods(e)[0], { qty: { amount: 3, unit: 'piece' as never } as never });
    if ('error' in ch) throw new Error(ch.error);
    await e.run(ch.action).result;
    expect(foods(e)[0]).toMatchObject({ portion: { amount: 3, unit: 'piece' }, nutrients: { kcal: 450 } });
    expect('error' in changeFood(foods(e)[0], { qty: { amount: 200, unit: 'g' } })).toBe(true); // pieces to grams: can't know
    const ok = changeFood(foods(e)[0], { meal: 'lunch' });
    if ('error' in ok) throw new Error(ok.error);
    await e.run(ok.action).result;
    expect(foods(e)[0].meal).toBe('lunch');
  });

  it('removes foods with one Undo for all of them', async () => {
    const { e } = await fresh();
    await e.run(action(logFoods([{ food: skyr, qty: { amount: 100, unit: 'g' } }, { food: milk, qty: { amount: 200, unit: 'g' } }], when))).result;
    const { id, result } = e.run(removeFoods(foods(e)));
    await result;
    expect(foods(e)).toHaveLength(0);
    await e.undo(id);
    expect(foods(e)).toHaveLength(2);
  });
});

describe('from words', () => {
  it('reads "200 g skyr og to æg" into two foods ready to log', () => {
    const r = readFood('200 g skyr og to æg');
    expect(r.picks.map((p) => [p.food?.id, p.qty, p.estimated, p.problem])).toEqual([
      ['dtu:1693', { amount: 200, unit: 'g' }, false, undefined],
      ['dtu:1663', { amount: 2, unit: 'portion', portionId: 'p0' }, true, undefined],
    ]);
    expect(readyItems(r)).toHaveLength(2);
  });

  it('keeps the meal that was said, in either language', () => {
    expect(readFood('60 g havregryn til morgenmad').meal).toBe('breakfast');
    const d = readFood('300 g kogte ris for dinner');
    expect([d.meal, d.picks[0].food?.id]).toEqual(['dinner', 'dtu:1973']);
  });

  it('asks instead of guessing: unknown food, an amount it can\'t weigh, or not food at all', () => {
    expect(readFood('2 zxqv').picks[0].problem).toBe('notFound');
    const p = readFood('200 ml leverpostej').picks[0];
    expect(p.problem).toBe('needsGrams');
    expect(readyItems(readFood('200 ml leverpostej'))).toEqual([]);
    expect(readFood('how much protein is in skyr').picks).toEqual([]);
  });

  it('gives the next best foods to switch to', () => {
    expect(readFood('2 æg').picks[0].alternatives.length).toBeGreaterThan(0);
  });
});

describe('Danish word forms and millilitres', () => {
  it('reads plurals ("to bajere", "tre bananer") and keeps millilitres of a drink as said', () => {
    expect(readFood('to bajere').picks[0].food?.id).toBe('dtu:1905');
    expect(readFood('tre bananer').picks[0].food?.id).toBe('dtu:3');
    const m = readFood('300 ml letmælk').picks[0];
    expect([m.food?.id, m.qty, m.estimated]).toEqual(['dtu:33', { amount: 300, unit: 'ml' }, false]);
  });
});

// Codex's outside check on PR #154 (3 Dec): each of these once logged the wrong thing without asking
describe('never a confident wrong log', () => {
  it('counts small things one by one, not by the handful', () => {
    const grams = (t: string) => { const p = readFood(t).picks[0]; return measure(p.food!, p.qty!)?.grams; };
    expect(grams('3 mandler')).toBeCloseTo(3.6, 1);
    expect(grams('3 grapes')).toBe(15);
    expect(grams('3 jordbær')).toBe(36);
    expect(grams('3 walnuts')).toBe(12);
    expect(grams('en håndfuld vindruer')).toBe(80); // a handful said is still a handful
  });
  it('keeps the count of a product serving of several pieces ("2 slices" is one serving)', () => {
    const grams = (t: string) => { const p = readFood(t).picks[0]; return measure(p.food!, p.qty!)?.grams; };
    expect(grams('2 slices Del Monte Piña en su jugo')).toBe(114);
    expect(grams('1 slice Del Monte Piña en su jugo')).toBe(57);
  });
  it('keeps the fat percentage said, and asks when no food has it', () => {
    expect(readFood('200 g hakket oksekød 15-20%').picks[0].food?.name).toMatch(/15-20 ?%/);
    expect(readFood('200 g hakket oksekød 20%').picks[0].food?.name).toMatch(/15-20 ?%/);
    expect(readFood('200 g hakket oksekød 5%').picks[0].food?.per100.fat).toBeLessThan(8);
    expect(readFood('200 g skyr 0,2%').picks[0].food?.id).toBe('dtu:1693');
  });
  it('asks when two different foods match just as well', () => {
    const p = readFood('200 g raw chicken').picks[0];
    expect(p.problem).toBe('unsure');
    expect(p.alternatives.length).toBeGreaterThan(1);
    expect(readFood('200 g hakket oksekød 8-12%').picks[0].problem).toBeUndefined(); // two packs of the same mince are not a toss-up
  });
  it('a typical portion corrected to a weighed amount is no longer an estimate', async () => {
    const { e } = await fresh();
    await e.run(action(logFoods([{ food: egg, qty: { amount: 2, unit: 'portion', portionId: 'p0' } }], when))).result;
    expect(foods(e)[0].estimated).toBe(true);
    const ch = changeFood(foods(e)[0], { qty: { amount: 100, unit: 'g' } });
    if ('error' in ch) throw new Error(ch.error);
    await e.run(ch.action).result;
    expect(foods(e)[0]).toMatchObject({ grams: 100, estimated: false });
  });
  it('refuses a zero or negative amount when changing a food the library no longer has', () => {
    const rec = { id: 'x', kind: 'food', name: 'Imported', meal: 'lunch', dataSource: 'custom', portion: { amount: 100, unit: 'g' }, grams: 100, estimated: false, nutrients: { kcal: 200 } } as unknown as FoodLog;
    expect(changeFood(rec, { qty: { amount: -100, unit: 'g' } })).toEqual({ error: 'an amount must be more than 0' });
    expect(changeFood(rec, { qty: { amount: 0, unit: 'g' } })).toHaveProperty('error');
  });
});

describe('slices of a bread that has no slice of its own (OnePlus, 31 Dec)', () => {
  const said = (text: string, id: string) => readFood(text, { boost: (f) => (f.id === id ? 0.5 : 0) }).picks[0];
  it('takes the weight of a slice from the bread of the same name, as an estimate in grams', () => {
    const p = said('2 skiver rugbrod', 'dtu:413');
    expect([p.food?.id, p.problem]).toEqual(['dtu:413', 'needsGrams']);
    expect(lentSlice(p)).toMatchObject({ food: { id: 'dtu:413' }, qty: { amount: 90, unit: 'g' }, estimated: true });
    expect(lentSlice(p).problem).toBeUndefined();
  });
  it('knows his own bread by its English name or with the baker in front, and no other bread (OnePlus, 31 Dec)', () => {
    const own = (name: string, text: string) => {
      const food: Food = { id: 'own:bread', source: 'own', name, basis: 'g', per100: { kcal: 210, protein: 6 }, portions: [] };
      const p = readFood(text, { extra: [food], boost: (f) => (f.id === food.id ? 0.15 : 0) }).picks[0];
      expect([p.food?.id, p.problem], `${name}: ${text}`).toEqual(['own:bread', 'needsGrams']);
      return lentSlice(p).qty;
    };
    const two = { amount: 90, unit: 'g' };
    expect(own('Rye bread', '2 slices rye bread')).toEqual(two);
    expect(own('Rye bread', '2 skiver rugbrod')).toEqual(two);
    expect(own('Schulstad rugbrød', '2 skiver rugbrød')).toEqual(two);
    expect(own('Schulstad rye bread', '2 slices rye bread')).toEqual(two);
    // never the slice of a plain white bread
    expect(own('Pumpkin bread', '2 slices pumpkin bread')).toBeUndefined();
  });
  it('leaves what is sure, and what is not slices, alone', () => {
    const sure = readFood('2 skiver rugbrød').picks[0];
    expect(lentSlice(sure)).toBe(sure);
    const glass = said('2 glas rugbrod', 'dtu:413');
    expect(lentSlice(glass)).toBe(glass);
  });
});

describe('raw or cooked, when not said (6 Dec)', () => {
  it('asks for rice and pasta instead of logging the raw one, and logs what was said', () => {
    for (const q of ['200 g ris', '250 g pasta']) {
      const p = readFood(q).picks[0];
      expect(p.problem, q).toBe('unsure');
      expect(p.alternatives.slice(0, 2).map((f) => /rå|tør/i.test(f.name) !== /kogt/i.test(f.name))).toEqual([true, true]);
    }
    expect(readFood('200 g kogte ris').picks[0].food?.name).toMatch(/kogt/i);
    expect(readFood('80 g ris rå').picks[0].problem).toBeUndefined();
  });
  it('leaves foods without a cooked twin alone', () => {
    expect(readFood('250 g skyr').picks[0].problem).toBeUndefined();
  });
});

describe('the amount said after the food', () => {
  const read = (t: string) => readFood(t).picks.map((p) => `${p.food?.nameEn ?? p.food?.name}|${p.qty?.amount} ${p.qty?.unit}`);
  it('is the same as before it, alone and in a list', () => {
    for (const t of ['skyr 200 g', 'skyr 200g', 'skyr, 200 g', 'Skyr 200 gram']) expect(read(t), t).toEqual(read('200 g skyr'));
    expect(readyItems(readFood('skyr 200 g'))).toHaveLength(1);
    expect(read('skyr 200 g, banana 120 g')).toEqual(read('200 g skyr, 120 g banana'));
    expect(read('skyr 200 g and a banana')).toEqual(read('200 g skyr and a banana'));
    expect(read('150 g skyr og banan 120 g')).toEqual(read('150 g skyr og 120 g banan'));
  });
  it('a number that belongs to the name stays in it', () => {
    for (const t of ['skyr 0,2 %', '7up', 'omega 3', 'Whey 100', 'bench 80 kg', '1,5 dl milk', '200 g skyr']) expect(amountFirst(t)).toBe(t);
  });
});
