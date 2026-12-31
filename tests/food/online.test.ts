// Online lookup and your usual foods (docs/food.md, stage 4). No real network: Open Food Facts is faked.
import { describe, expect, it, vi } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { foodById } from '../../src/food/library';
import { servingLabels } from '../../src/food/library';
import { fromOff, lookupBarcode, offAlcohol, plausible, searchOnline, searchQuery, TIMEOUT_MS, type Fetch } from '../../src/food/online';
import { foodRecord } from '../../src/food/log';
import { boostFromLog, logOnlyFoods, usualFoods } from '../../src/food/recent';
import { searchFoods, withoutAmount } from '../../src/food/search';

const nutella = { code: '3017620422003', product_name: 'Nutella', brands: 'Ferrero, Nutella', quantity: '400 g', serving_size: '15 g', serving_quantity: 15,
  nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, sugars_100g: 56.3, salt_100g: 0.107 } };
const fake = (status: number, body: unknown): { f: Fetch; urls: string[] } => {
  const urls: string[] = [];
  return { urls, f: async (url) => { urls.push(url); return { status, json: async () => body }; } };
};

const asked = (url: string) => new URL(url).searchParams.get('q')!;

describe('Open Food Facts', () => {
  it('reads a product: name, brand, per 100 g, salt as sodium, the pack serving', () => {
    expect(fromOff(nutella)).toMatchObject({ id: 'off:3017620422003', name: 'Nutella', brand: 'Ferrero', basis: 'g', source: 'product',
      per100: { kcal: 539, protein: 6.3, fat: 30.9, sodium: 43 }, portions: [{ amount: 15, verified: true }] });
    expect(fromOff({ code: '1', product_name: 'No numbers' })).toBeNull();
    expect(fromOff({ ...nutella, quantity: '1,5 l', code: '2' })?.basis).toBe('ml');
  });

  it('leaves out products whose numbers do not add up', () => {
    expect(plausible(fromOff(nutella)!)).toBe(true);
    expect(plausible(fromOff({ ...nutella, nutriments: { ...nutella.nutriments, 'energy-kcal_100g': 53.9 } })!)).toBe(false);
    expect(servingLabels('2 SLICES (114 g)', 114, 'g').label).toBe('2 SLICES (114 g)');
    expect(servingLabels('30 g', 30, 'g').label).toBe('1 serving (30 g)');
    expect(servingLabels(undefined, 250, 'ml').labelDa).toBe('1 portion (250 ml)');
    // alcohol has calories but no macros: a whisky is not a typo
    const whisky = { code: '5010000000001', product_name: 'Whisky', quantity: '70 cl', nutriments: { 'energy-kcal_100g': 220, proteins_100g: 0, carbohydrates_100g: 0, fat_100g: 0, alcohol_100g: 40 } };
    expect(plausible(fromOff(whisky)!, offAlcohol(whisky))).toBe(true);
    expect(plausible(fromOff(whisky)!)).toBe(true); // no alcohol given: a drink with no macros up to 400 kcal is a spirit
    expect(plausible(fromOff({ ...whisky, nutriments: { ...whisky.nutriments, 'energy-kcal_100g': 660 } })!)).toBe(false);
  });

  it('asks the offline pack first, and only then the internet', async () => {
    const packed = (await import('../../src/food/library')).allFoods().find((f) => f.source === 'product')!;
    const none = fake(500, {});
    expect(await lookupBarcode(packed.barcode!, { fetch: none.f })).toMatchObject({ status: 'ok', from: 'offline', food: { id: packed.id } });
    expect(none.urls).toEqual([]);
    const online = fake(200, { status: 1, product: nutella });
    expect(await lookupBarcode('3017620422003', { fetch: online.f })).toMatchObject({ status: 'ok', from: 'online', food: { name: 'Nutella' } });
  });

  it('says plainly when a barcode is unknown, the site is busy, or there is no internet', async () => {
    expect((await lookupBarcode('5701234567890', { fetch: fake(200, { status: 0 }).f })).status).toBe('notFound');
    expect((await lookupBarcode('5701234567890', { fetch: fake(429, {}).f })).status).toBe('busy');
    // a typo in crowd data (5,390 kcal per 100 g) is never offered for logging, by barcode as by name
    const typo = { status: 1, product: { code: '5701234567890', product_name: 'Zyxo bar', nutriments: { 'energy-kcal_100g': 5390, proteins_100g: 20 } } };
    expect(await lookupBarcode('5701234567890', { fetch: fake(200, typo).f })).toEqual({ status: 'badData' });
    expect((await lookupBarcode('5701234567890', { fetch: async () => { throw new TypeError('Network request failed'); } })).status).toBe('offline');
  });

  it('searches Danish products first, then anywhere, and keeps under the rate limit', async () => {
    const t = fake(200, { hits: [nutella] });
    const r = await searchOnline('nutella', { fetch: t.f, now: () => 0 });
    expect(r.foods.map((f) => f.name)).toEqual(['Nutella']);
    expect(asked(t.urls[0])).toContain('countries:"en:denmark"');
    expect(t.urls[0]).toContain('https://search.openfoodfacts.org/search?q=');
    const empty = fake(200, { hits: [] });
    for (let i = 0; i < 4; i++) await searchOnline(`x${i}`, { fetch: empty.f, now: () => 1000 });
    expect(asked(empty.urls[1])).not.toContain('countries');
    expect((await searchOnline('more', { fetch: empty.f, now: () => 2000 })).status).toBe('busy');
    expect((await searchOnline('later', { fetch: empty.f, now: () => 120_000 })).status).toBe('notFound');
  });

  it('reads a search hit: brand ids, a Danish name when the main one is missing', () => {
    const hit = { code: '5705830615015', product_name: null, product_name_da: 'Skyr naturel', brands: ['xx:rema-1000', 'xx:R'], nutriments: { 'energy-kcal_100g': 65 } };
    expect(fromOff(hit)).toMatchObject({ name: 'Skyr naturel', brand: 'Rema 1000' });
    expect(fromOff({ ...hit, brands: ['xx:Løgismose'] })?.brand).toBe('Løgismose');
    expect(fromOff({ ...hit, brands: null })?.brand).toBeUndefined();
    expect(fromOff({ ...hit, product_name_da: 'Ben &amp; Jerry&#39;s', brands: ['xx:ben-jerry-s'] })).toMatchObject({ name: "Ben & Jerry's", brand: "Ben Jerry's" });
  });

  it('quotes what was typed, and tries each word and pair as the brand', () => {
    expect(searchQuery('cheasy skyr')).toContain('(brands:("xx:cheasy" OR "xx:Cheasy") AND "skyr")');
    expect(searchQuery('rema 1000 skyr')).toContain('"xx:rema-1000"');
    // punctuation in a brand is a hyphen in its id
    expect(searchQuery("Ben & Jerry's cookie dough")).toMatch(/"xx:ben-jerry-s"\) AND "cookie" AND "dough"/);
    expect(searchQuery("m&m's peanut")).toContain('"xx:m-m-s"');
    expect(searchQuery('kærgården')).toBe('(("kærgården") OR brands:("xx:kærgården" OR "xx:Kærgården"))');
    // query syntax typed by accident stays inside the quotes
    expect(searchQuery('cocio: (12%) AND "øl" \\ -')).toMatch(/^\(\("cocio:" AND "\(12%\)" AND "AND" AND "øl"\) OR /);
    expect(searchQuery(' ?! - ')).toBeNull();
    expect(searchQuery('æg')).not.toBeNull();
  });

  it('says plainly when name search is refused, answers nonsense, is offline or too slow', async () => {
    let t = 10_000_000;
    const ask = (f: Fetch, signal?: AbortSignal) => searchOnline('skyr', { fetch: f, now: () => (t += 61_000), ...(signal ? { signal } : {}) });
    for (const s of [429, 500, 502, 503]) expect((await ask(fake(s, {}).f)).status).toBe('busy');
    expect((await ask(fake(400, { errors: [] }).f)).status).toBe('failed');
    expect((await ask(async () => ({ status: 200, json: async () => { throw new SyntaxError('<html>'); } }))).status).toBe('failed');
    expect((await ask(async () => { throw new TypeError('Network request failed'); })).status).toBe('offline');
    expect((await ask(fake(200, { hits: [], timed_out: true }).f)).status).toBe('busy');
    const hang: Fetch = (_url, init) => new Promise((_done, fail) => init!.signal!.addEventListener('abort', () => fail(Object.assign(new Error('stopped'), { name: 'AbortError' }))));
    const ctl = new AbortController();
    const stopped = ask(hang, ctl.signal);
    ctl.abort();
    expect((await stopped).status).toBe('failed');
    vi.useFakeTimers();
    try {
      const slow = ask(hang);
      const code = lookupBarcode('5701234567890', { fetch: hang });
      await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
      expect((await slow).status).toBe('failed');
      expect((await code).status).toBe('failed');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('your usual foods', () => {
  const day = Date.parse('2026-12-03T08:00:00+01:00');
  const log = (id: string, at: number, o: Record<string, unknown>): AnyRecord => ({ id, kind: 'food', v: 1, at, tz: 'Europe/Copenhagen', source: 'tap', createdAt: 0, updatedAt: 0, rev: 1,
    meal: 'breakfast', dataSource: 'reference', portion: { amount: 100, unit: 'g' }, estimated: false, ...o } as AnyRecord);
  const recs = [
    log('a', day, { name: 'Skyr', foodRef: 'dtu:1693', grams: 200, nutrients: { kcal: 140 } }),
    log('b', day - 86_400_000, { name: 'Skyr', foodRef: 'dtu:1693', grams: 200, nutrients: { kcal: 140 } }),
    log('c', day, { name: 'Zyxo proteinchips', foodRef: 'off:5700000000017', dataSource: 'off', brand: 'Zyxo', grams: 15, nutrients: { kcal: 80.9, protein: 0.9 } }),
    log('d', day, { name: 'Mors frikadeller', foodRef: 'old:x', dataSource: 'estimate', portion: { amount: 2, unit: 'piece' }, nutrients: { kcal: 300 } }),
  ];

  it('lists what you eat, most first, and rebuilds foods only the log knows', () => {
    const u = usualFoods(recs, day);
    expect(u.map((x) => [x.food.id, x.times])).toEqual([['dtu:1693', 2], ['off:5700000000017', 1]]); // pieces can't give per 100 g
    expect(logOnlyFoods(u)[0]).toMatchObject({ name: 'Zyxo proteinchips', source: 'product', barcode: '5700000000017', per100: { kcal: 539.3, protein: 6 } });
  });

  it('the foods of the meal he adds to stand first, the rest after them', () => {
    const at = [...recs, log('e', day - 9 * 86_400_000, { name: 'Banan', foodRef: 'dtu:1', grams: 120, meal: 'snack', nutrients: { kcal: 110 } })];
    expect(usualFoods(at, day, 200, 'snack').map((x) => x.food.id)).toEqual(['dtu:1', 'dtu:1693', 'off:5700000000017']);
    expect(usualFoods(at, day, 200, 'breakfast').map((x) => x.food.id)).toEqual(['dtu:1693', 'off:5700000000017', 'dtu:1']);
  });

  it('finds a food looked up online once, offline, and puts your usual ones first', () => {
    const u = usualFoods(recs, day);
    expect(searchFoods('zyxo', { extra: logOnlyFoods(u) })[0].food.id).toBe('off:5700000000017');
    expect(boostFromLog(u)(foodById('dtu:1693')!)).toBeCloseTo(0.15);
  });
  it('shows your own food as it is now, after you edited it, the numbers its + logs (Codex, 13 Dec)', () => {
    const own = { id: 'yog', kind: 'foodItem', v: 1, at: day, createdAt: 0, updatedAt: 1, rev: 2, type: 'own', name: 'Yoghurt', basis: 'g', per100: { kcal: 120 } } as unknown as AnyRecord;
    const logged = log('y', day, { name: 'Yoghurt', foodRef: 'yog', dataSource: 'own', grams: 100, nutrients: { kcal: 60 } });
    expect(usualFoods([own, logged], day)[0].food.per100.kcal).toBe(120);
    // deleted, the log's own numbers are all there is
    expect(usualFoods([{ ...own, deleted: { at: day } } as AnyRecord, logged], day)[0].food.per100.kcal).toBe(60);
  });
  it('keeps an estimate an estimate when a food is rebuilt from the log', () => {
    const stew = log('e', day, { name: 'Gryderet', foodRef: 'old:stew', grams: 100, estimated: true, nutrients: { kcal: 140 } });
    const f = logOnlyFoods(usualFoods([stew], day))[0];
    expect(f.estimated).toBe(true);
    const r = foodRecord({ food: f, qty: { amount: 100, unit: 'g' } }, { at: day, tz: 'Europe/Copenhagen' });
    expect('record' in r && (r.record as { estimated: boolean }).estimated).toBe(true);
  });
});

describe('typed with an amount', () => {
  it('looks for the food', () => {
    for (const q of ['200 g skyr', '200g skyr', 'skyr 200 g', '1,5 dl skyr', '2 skyr', '2 x skyr']) expect(withoutAmount(q)).toBe('skyr');
    for (const q of ['7up', '1,5% milk', 'skyr 0,2%', '200 g', 'Whey 100', 'glass noodles', 'cup noodles', 'slices', 'to go bar']) expect(withoutAmount(q)).toBe(q);
    // OnePlus, 31 Dec: 'Add "slices pumpkin bread" as your own food'
    for (const q of ['2 slices pumpkin bread', '2 slices of pumpkin bread', 'a slice of pumpkin bread', '1 small slice pumpkin bread', '2 skiver pumpkin bread']) expect(withoutAmount(q)).toBe('pumpkin bread');
    for (const [q, food] of [['en skive rugbrød', 'rugbrød'], ['1 spsk olie', 'olie'], ['2 glas mælk', 'mælk'], ['2 glass noodles', 'glass noodles'], ['en stor skål havregrød', 'havregrød']]) expect(withoutAmount(q)).toBe(food);
    expect(searchFoods(withoutAmount('200 g skyr'), { limit: 8 }).filter((h) => /\bgin\b|laks/i.test(h.food.name))).toEqual([]);
  });
  it('a food of this meal stands before one they have more of at others', () => {
    const log = (name: string, meal: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, kind: 'food', name, meal, at: 1e12 - i * 864e5, tz: 'Europe/Copenhagen', grams: 100, portion: { amount: 100, unit: 'g' }, nutrients: { kcal: 100 }, dataSource: 'user' }) as unknown as AnyRecord);
    const rs = [...log('Rice', 'dinner', 9), ...log('Oats', 'breakfast', 2)];
    expect(usualFoods(rs, 1e12, 9, 'breakfast').map((u) => u.food.name)).toEqual(['Oats', 'Rice']);
    expect(usualFoods(rs, 1e12).map((u) => u.food.name)).toEqual(['Rice', 'Oats']);
  });
});
