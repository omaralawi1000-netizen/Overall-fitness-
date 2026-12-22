// Open Food Facts online keeps under its rate in one module, so these calls get a file of their own.
import { describe, expect, it } from 'vitest';
import { lookupFoods } from '../../src/food/for-coach';

describe('an online product must have every word that changes the food (Codex, PR #176)', () => {
  const plain = (name: string) => (async () => ({ status: 200, json: async () => ({ hits: [{ code: '5701234567890', product_name: name, brands: 'xx:acme', nutriments: { 'energy-kcal_100g': 600, proteins_100g: 25, fat_100g: 50, carbohydrates_100g: 12 } }] }) })) as unknown as typeof fetch;
  it('a missing qualifier is no match; the full name is', async () => {
    expect(await lookupFoods('peanut butter powdered', { fetch: plain('Peanut butter') })).toEqual([]);
    expect(await lookupFoods('vegan chicken nuggets', { fetch: plain('Chicken nuggets') })).toEqual([]);
    expect((await lookupFoods('vegan chicken nuggets', { fetch: plain('Vegan chicken nuggets') })).length).toBe(1);
  });
  it('"don\'t search online" asks nothing outside the phone (Codex, PR #176)', async () => {
    let calls = 0;
    const count = (async () => { calls++; return { status: 200, json: async () => ({ hits: [] }) }; }) as unknown as typeof fetch;
    expect(await lookupFoods('Zqxw bar', { fetch: count, offlineOnly: true })).toEqual([]);
    expect(calls).toBe(0);
  });
});
