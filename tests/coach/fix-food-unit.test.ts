/**
 * Review of 10 Dec (docs/research/review-2026-12-10.md, PR #170): "it was 150 g" on a 1-portion food scaled its calories
 * by 150. fix_food now reads the unit only from a message that is just the amount, scales grams and ml by a known weight,
 * and refuses grams or ml on an entry with no known weight. Everything else is as before.
 */
import { describe, expect, it } from 'vitest';
import { finishTurn, type ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

async function setup() {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord },
  ] });
  let lastActions: string[] = [];
  const turn = async (reply: ModelReply, personText: string) => {
    const shown = await finishTurn(f.e, reply, { personText, untrusted: false, sheet: buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }), now: f.c.now(), tz: TZ, lang: 'en', lastDid: ['log_food'], lastActions });
    if (shown.did.length) lastActions = shown.did.map((d) => d.actionId);
    return shown;
  };
  const live = () => f.e.allRecords().filter((r) => r.kind === 'food' && !r.deleted) as unknown as { id: string; portion: { amount: number; unit: string }; grams?: number; nutrients: { kcal: number } }[];
  const food = async (name: string, amount: number, unit: 'g' | 'piece' | 'portion', kcal: number) => {
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: name, amount, unit, kcal, protein: 1 }] }, `log ${amount} ${unit} ${name}`);
    return live().at(-1)!.id;
  };
  const fix = (foodId: string, amount: number, text: string, how: 'do' | 'offer' = 'do') => turn({ say: 'Changed.', actions: [{ how, name: 'fix_food', foodId, amount }] }, text);
  return { f, live, food, fix };
}

describe('fix_food keeps the unit honest', () => {
  it('"it was 150 g" on a 1-portion food with no weight is refused, never ×150; so is "2 dl"', async () => {
    const { live, food, fix } = await setup();
    const id = await food('pasta bolognese', 1, 'portion', 650);
    const r = await fix(id, 150, 'it was 150 g');
    expect(r.did).toEqual([]);
    expect(r.text).toMatch(/couldn't fix that entry/);
    expect((await fix(id, 2, 'nej, 2 dl')).did).toEqual([]);
    expect(live()[0].nutrients.kcal).toBe(650);
  });

  it('a refused "do" shows no button and never claims the change', async () => {
    const { f, food } = await setup();
    const id = await food('pasta', 1, 'portion', 650);
    const r = await finishTurn(f.e, { say: 'Changed it to 10 g.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 10 }] }, { personText: '10 g', untrusted: false, sheet: buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }), now: f.c.now(), tz: TZ, lang: 'en' });
    expect(r.refused.join()).toMatch(/in portion, not g/);
    expect(r.offers).toEqual([]);
    expect(r.text).toBe("I couldn't fix that entry, so nothing was changed.");
  });

  it('grams on a food with a known weight scale by weight; the entry keeps its unit', async () => {
    const { f, live, food, fix } = await setup();
    const id = await food('rice', 1, 'portion', 260);
    await f.e.commit({ type: 't', label: 't', ops: [{ op: 'update', id, set: { grams: 200 } }] });
    const r = await fix(id, 300, 'actually 300 g');
    expect(r.did[0].label).toBe('changed rice 200 → 300 g');
    expect(live()[0]).toMatchObject({ portion: { amount: 1.5, unit: 'portion' }, grams: 300, nutrients: { kcal: 390 } });
    expect((await fix(id, 0.5, 'actually 0.5 g')).did).toEqual([]);
    await fix(id, 2, 'no, 2 portions of rice');
    expect(live()[0]).toMatchObject({ portion: { amount: 2, unit: 'portion' }, grams: 400, nutrients: { kcal: 520 } });
  });

  it('anything but a bare amount keeps the entry\'s unit, as before: counts, 50 pistachios, a number from another sentence', async () => {
    const { live, food, fix } = await setup();
    const pasta = await food('pasta', 1, 'portion', 650);
    await fix(pasta, 2, 'no, it was 2 pieces');
    const nuts = await food('pistachios', 4, 'piece', 16);
    await fix(nuts, 50, 'actually, 50 pistachios');
    const bar = await food('protein bar', 1, 'piece', 150);
    await fix(bar, 2, 'Actually I ate 2 bars, with 2 g of sugar per bar.');
    expect(live().map((x) => [x.portion.amount, x.portion.unit, x.nutrients.kcal])).toEqual([[2, 'portion', 1300], [50, 'piece', 200], [2, 'piece', 300]]);
  });
});
