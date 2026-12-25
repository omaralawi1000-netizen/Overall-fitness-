import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { foodById } from '../../src/food/library';
import { measure } from '../../src/food/log';
import { foodAnywhere, readSurely } from '../../src/food/sure';

const NOW = Date.parse('2026-11-02T10:00:00+01:00');
const read = (text: string, records: AnyRecord[] = []) => readSurely(`I ate ${text}`, records, NOW).picks.map((p) => ({ name: p.food?.name, grams: p.food && p.qty && measure(p.food, p.qty)?.basisAmount, problem: p.problem }));

describe('food that is logged without a list to pick from', () => {
  it.each([['200 g skyr', 200], ['2 æg', 110], ['2 eggs', 110], ['250 g hytteost', 250], ['a banana', undefined], ['en banan', undefined], ['150 g cottage cheese', 150]] as const)('is certain of %s', (text, grams) => {
    const [p, ...more] = read(text);
    expect(more).toEqual([]);
    expect(p.problem, p.name).toBeUndefined();
    if (grams) expect(p.grams).toBe(grams); else expect(p.grams).toBeGreaterThan(80);
  });

  // nobody eats 200 g of dry rice: the raw one is a tap away (25 Dec, "it should happen very quickly")
  it.each([['100 g chicken', 'ref:chicken-cooked'], ['200 g kyllingebryst', 'ref:chicken-cooked'], ['200 g laks', 'ref:salmon-cooked'], ['250 g rice', 'ref:rice-cooked'], ['200 g ris', 'ref:rice-cooked'], ['100 g pasta', 'ref:pasta-cooked'], ['200 g ground beef', 'ref:beef-mince-cooked'], ['200 g hakket oksekød', 'ref:beef-mince-cooked']])('%s was eaten cooked', (text, id) => {
    expect(readSurely(`I ate ${text}`, [], NOW).picks).toMatchObject([{ food: { id } }]);
  });
  it.each(['100 g raw chicken', '75 g dry rice', '80 g tør pasta'])('%s stays raw', (text) => expect(read(text)[0].name ?? '').not.toMatch(/stegt|kogt/));
  it('says so of a mince with other fat than ours', () => expect(read('200 g ground beef 20%')[0].name ?? '').not.toMatch(/10%/));

  // dry or made, which kind: each differs a lot in calories
  it.each(['80 g havregrød', '1 pizza', '1 cola', '50 g ost', '1 protein bar', '200 g oksekød', '100 g fish'])('has a doubt about %s', (text) => {
    expect(read(text)[0].problem).toBe('unsure');
  });

  it('chocolate milk is the drink, never milk chocolate (22 Dec: 250 ml became 1,406 kcal)', () => {
    expect(read('250 ml chocolate milk')[0]).toMatchObject({ name: 'Kakaomælk', problem: undefined });
  });

  it('"2 skyr" is not two decilitres', () => { expect(read('2 skyr')[0].problem).toBeDefined(); });

  it('what you log yourself settles which one a word means', () => {
    const raw = foodById('ref:rice-dry')!;
    const log = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, kind: 'food', day: '2026-11-01', at: NOW - 86_400_000, meal: 'dinner', name: raw.name, foodRef: raw.id, grams: 75, portion: { amount: 75, unit: 'g' }, nutrients: { kcal: 270 }, dataSource: 'reference', estimated: false })) as unknown as AnyRecord[];
    expect(read('75 g ris', log(1))[0].name).toBe('Ris, hvide, kogte');
    expect(read('75 g ris', log(4))[0]).toMatchObject({ name: raw.name, problem: undefined });
  });

  it('asks when two of your own share a name and calories but not the protein', () => {
    const own = (id: string, protein: number) => ({ id, kind: 'foodItem', type: 'own', name: 'Mix', basis: 'g', per100: { kcal: 100, protein }, portions: [] }) as unknown as AnyRecord;
    expect(read('100 g mix', [own('a', 0), own('b', 20)])[0].problem).toBe('unsure');
  });

  it('asks when one tortilla of your own weighs twice the other, but not for grams of it', () => {
    const own = (id: string, amount: number) => ({ id, kind: 'foodItem', type: 'own', name: 'Zorilla', basis: 'g', per100: { kcal: 300, protein: 8 }, portions: [{ label: '1 zorilla', amount }] }) as unknown as AnyRecord;
    expect(read('1 zorilla', [own('a', 40), own('b', 80)])[0].problem).toBe('unsure');
    expect(read('1 zorilla', [own('a', 40), own('b', 42)])[0]).toMatchObject({ grams: 40, problem: undefined });
    expect(read('100 g zorilla', [own('a', 40), own('b', 80)])[0].problem).toBeUndefined();
  });

  it('finds a food again by its id', () => {
    const f = readSurely('I ate 200 g skyr', [], NOW).picks[0].food!;
    expect(foodAnywhere(f.id, [], NOW)?.name).toBe(f.name);
    expect(foodAnywhere('nope', [], NOW)).toBeUndefined();
  });
});
