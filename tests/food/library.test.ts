// The food library and search (docs/food.md, stage 1): the data is sound and plain words find the right food fast.
import { describe, expect, it } from 'vitest';
import { allFoods, foodByBarcode, foodById } from '../../src/food/library';
import { searchFoods, searchQuery, warmUp } from '../../src/food/search';
import { EVERYDAY } from '../../src/food/data/everyday';

const top = (q: string) => searchFoods(q, { limit: 1 })[0]?.food;

describe('the library', () => {
  const foods = allFoods();
  it('holds DTU, the Danish products and old Aven foods', () => {
    const n = (s: string) => foods.filter((f) => f.source === s).length;
    expect(n('official')).toBe(1390);
    expect(n('product')).toBeGreaterThan(3600);
    expect(n('approx')).toBeGreaterThan(300);
    expect(new Set(foods.map((f) => f.id)).size).toBe(foods.length);
  });
  it('leaves out packed products whose numbers contradict themselves, but keeps spirits', () => {
    expect(foodByBarcode('20089504')).toBeUndefined(); // a yoghurt "437 kcal" with 3.7 g protein, 14.6 g carbs, 3 g fat
    expect(foodByBarcode('5010106113127')).toBeDefined(); // whisky: 220 kcal, all from alcohol
  });
  it('keeps old foods that are another preparation of an everyday food (baked salmon, cooked brown rice)', () => {
    expect(foodById('ref:salmon-cooked')).toBeDefined();
    expect(foodById('ref:rice-brown')).toBeDefined();
  });

  it('never turns an unknown nutrient into 0', () => {
    for (const f of foods) for (const v of Object.values(f.per100)) expect(Number.isFinite(v)).toBe(true);
    // DTU has 1 food without a sugar value and 2 without saturated fat: they stay missing
    expect(foods.filter((f) => f.source === 'official' && f.per100.sugar === undefined).length).toBe(1);
  });

  it("has DTU's numbers right (banana, raw: DTU 6.1)", () => {
    expect(foodById('dtu:3')).toMatchObject({ name: 'Banan, rå', nameEn: 'Banana, raw', per100: { kcal: 93, protein: 1.1 } });
  });

  it('points every everyday word at a food that exists, with sane portions', () => {
    for (const [id, , portions] of EVERYDAY) {
      const f = foodById(typeof id === 'number' ? `dtu:${id}` : id);
      expect(f, String(id)).toBeDefined();
      for (const [, , g] of portions) expect(g).toBeGreaterThan(0);
    }
    expect(foodById('dtu:1663')?.portions[0]).toMatchObject({ label: '1 egg ~55 g', labelDa: '1 æg ~55 g', amount: 55, verified: false });
  });

  it('knows how heavy a drink is per ml, and never guesses it for a powder', () => {
    expect(foodById('dtu:33')?.density).toBe(1.03); // letmælk
    expect(foodById('dtu:1467')?.density).toBe(0.92); // olivenolie
    expect(foodById('dtu:511')?.density).toBeUndefined(); // sødmælkspulver
  });

  it('finds a product by barcode, with or without leading zeros', () => {
    const p = foods.find((f) => f.source === 'product' && f.barcode?.startsWith('0'))!;
    expect(foodByBarcode(p.barcode!)?.id).toBe(p.id);
    expect(foodByBarcode(p.barcode!.replace(/^0+/, ''))?.id).toBe(p.id);
    expect(foodByBarcode('123')).toBeUndefined();
  });
});

describe('search', () => {
  // what you'd type or say → the food that should come first
  const cases: [string, string][] = [
    ['skyr', 'dtu:1693'], ['æg', 'dtu:1663'], ['eggs', 'dtu:1663'], ['aeg', 'dtu:1663'], ['mælk', 'dtu:33'], ['milk', 'dtu:33'],
    ['maelk', 'dtu:33'], ['rugbrød', 'dtu:1420'], ['rye bread', 'dtu:1420'], ['havregryn', 'dtu:480'], ['oats', 'dtu:480'],
    ['banan', 'dtu:3'], ['banana', 'dtu:3'], ['aeble', 'dtu:2'], ['kogte ris', 'dtu:1973'], ['hakket oksekød', 'dtu:942'],
    ['kyllingebryst', 'ref:chicken-raw'], ['chicken breast', 'ref:chicken-raw'], ['leverpostej', 'dtu:1010'],
    ['øl', 'dtu:1905'], ['cola', 'dtu:1889'], ['koldskaal', 'dtu:1682'], ['peanut butter', 'dtu:1162'], ['whey', 'dtu:1747'],
  ];
  for (const [q, id] of cases) it(`"${q}" finds ${id} first`, () => expect(top(q)?.id).toBe(id));

  it('finds a brand when you name it, even misheard ("cheesy" for Cheasy, flavour glued on)', () => {
    expect(top('arla skyr')?.brand).toBe('Arla');
    expect(top('cheasy vaniljeskyr')).toMatchObject({ brand: 'Cheasy', name: 'Skyr Vanilje' });
    expect(top('cheesy skyr')?.brand).toBe('Cheasy');
  });

  it('puts a food you boost (recent, favourite) first', () => {
    const tulip = searchFoods('kyllingebryst').find((h) => h.food.brand === 'Tulip')!.food;
    expect(searchFoods('kyllingebryst', { boost: (f) => (f.id === tulip.id ? 0.15 : 0) })[0].food.id).toBe(tulip.id);
  });

  it('cleans what was said before searching', () => {
    expect(searchQuery('Cheasy vaniljeskyr 0% fedt')).toBe('cheasy vanilje skyr');
    expect(searchFoods('   ')).toEqual([]);
  });

  it('is fast: a few milliseconds a search once the index is built', () => {
    warmUp();
    const qs = ['k', 'ky', 'kyl', 'kylling', 'skyr', 'arla skyr', 'rugbrød', 'cola', 'havregryn', 'pizza'];
    // the fastest of five rounds: the search's own speed, not how busy the machine is while 58 test files run at once
    // (the average flaked at 5-6 ms under a full parallel run, 3 Dec)
    let each = Infinity;
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      for (const q of qs) searchFoods(q);
      each = Math.min(each, (performance.now() - t0) / qs.length);
    }
    expect(each).toBeLessThan(5);
  });
});
