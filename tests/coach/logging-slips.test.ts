/**
 * The Coach logging slips found by the whole-app review of 10 Dec (docs/research/review-2026-12-10.md, PR #170):
 * a correction added a second entry, "it was 150 g" scaled a 1-portion food by 150, a "Logged it" with nothing saved went
 * through, and "yesterday's breakfast" landed on today.
 */
import { describe, expect, it } from 'vitest';
import { check } from '../../src/coach/actions';
import { finishTurn, type ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

// today in the helper clock is Monday 2 Nov 2026
async function setup() {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord },
  ] });
  // one talk: like send(), each turn passes what the turn before it did
  let lastDidIds: string[] = [];
  const turn = async (reply: ModelReply, personText: string, lastDid: Parameters<typeof finishTurn>[2]['lastDid'] = []) => {
    const r = await finishTurn(f.e, reply, { personText, untrusted: false, sheet: buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }), now: f.c.now(), tz: TZ, lang: 'en', lastDid, lastDidIds });
    lastDidIds = r.did.map((d) => d.actionId);
    return r;
  };
  const live = (kind: string) => f.e.allRecords().filter((r) => r.kind === kind && !r.deleted) as unknown as Record<string, unknown>[];
  return { f, turn, live };
}

describe('a correction changes the entry it corrects, never adds a second one', () => {
  it('"actually 250 ml" right after 500 ml leaves one water entry of 250 ml, and Undo brings back 500', async () => {
    const { f, turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    const r = await turn({ say: 'Fixed, 250 ml.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'actually 250 ml', ['log_water']);
    expect(live('water').map((w) => w.ml)).toEqual([250]);
    expect(r.text).toMatch(/^Fixed, 250 ml\./); // the correction backs "Fixed"
    expect(r.did[0].label).toBe('changed water 500 → 250 ml');
    expect((await f.e.undo(r.did[0].actionId)).status).toBe('saved');
    expect(live('water').map((w) => w.ml)).toEqual([500]);
  });

  it('"no, 82.4" right after a weigh-in changes that weigh-in', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_weight', kg: 84.2 }] }, 'log 84.2 kg');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_weight', kg: 82.4 }] }, 'no, 82.4', ['log_weight']);
    expect(live('bodyweight').map((w) => w.kg)).toEqual([82.4]);
  });

  it('"no, 2 eggs" sent as a new food log changes the eggs just logged', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }] }, 'I ate 3 eggs');
    await turn({ say: 'Two then.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'no, 2 eggs', ['log_food']);
    expect(live('food').map((x) => [x.name, (x.portion as { amount: number }).amount, (x.nutrients as { kcal: number }).kcal])).toEqual([['eggs', 2, 140]]);
  });

  it('"also another 250 ml" still adds, and a correction with nothing done before stays a plain log', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    await turn({ say: 'Added.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'oh wait, add another 250 ml', ['log_water']);
    expect(live('water').map((w) => w.ml).sort()).toEqual([250, 500]);
  });

  it('"coffee with no sugar" after eggs is a new log, and "more like 250" is a correction', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }] }, 'I ate 3 eggs');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'coffee', amount: 1, unit: 'piece', kcal: 5, protein: 0 }] }, 'I had coffee with no sugar', ['log_food']);
    expect(live('food').map((x) => x.name).sort()).toEqual(['coffee', 'eggs']);
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'actually, it was more like 250 ml', ['log_water']);
    expect(live('water').map((w) => w.ml)).toEqual([250]);
  });

  it('two foods in one correction never overwrite the same entry', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }] }, 'I ate 3 eggs');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }, { how: 'do', name: 'log_food', food: 'boiled eggs', amount: 1, unit: 'piece', kcal: 70, protein: 6 }] }, 'no, 2 eggs and 1 boiled egg', ['log_food']);
    expect(live('food').map((x) => (x.portion as { amount: number }).amount).sort()).toEqual([1, 2]);
  });

  it('a correction with no ids from this talk (another talk logged) changes nothing old', async () => {
    const { f, live } = await setup();
    const sheet = buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ });
    const base = { untrusted: false, sheet, now: f.c.now(), tz: TZ, lang: 'en' as const };
    await finishTurn(f.e, { say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, { ...base, personText: 'log 500 ml water' });
    await finishTurn(f.e, { say: 'Fixed.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, { ...base, personText: 'actually 250 ml', lastDid: ['log_water'], lastDidIds: ['someone-else'] });
    expect(live('water').map((w) => w.ml).sort()).toEqual([250, 500]);
  });

  it('a correction after the last entry was undone does not touch anything else', async () => {
    const { f, turn, live } = await setup();
    const first = await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    await f.e.undo(first.did[0].actionId);
    await turn({ say: 'Fixed.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'actually 250 ml', ['log_water']);
    expect(live('water').map((w) => w.ml)).toEqual([250]);
  });
});

describe('fix_food keeps the unit honest', () => {
  async function portionFood() {
    const s = await setup();
    await s.turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'pasta bolognese', amount: 1, unit: 'portion', kcal: 650, protein: 30 }] }, 'I had a portion of pasta bolognese');
    const id = s.live('food')[0].id as string;
    return { ...s, id };
  }

  it('"it was 150 g" on a 1-portion food with no weight is refused, never ×150', async () => {
    const { turn, live, id } = await portionFood();
    const r = await turn({ say: 'Changed to 150 g.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 150 }] }, 'it was 150 g', ['log_food']);
    expect(r.did).toEqual([]);
    expect((live('food')[0].nutrients as { kcal: number }).kcal).toBe(650);
    expect(r.text).toMatch(/couldn't fix that entry/);
  });

  it('an implausible count for portions or pieces is refused', async () => {
    const { f, id } = await portionFood();
    expect(check({ name: 'fix_food', foodId: id, amount: 150 }, 'command', { records: f.e.allRecords(), now: f.c.now(), tz: TZ })).toMatchObject({ ok: false });
  });

  it('"it was 300 g" on rice logged in grams still scales, and grams on a piece food with a known weight scale by weight', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'rice', amount: 200, unit: 'g', kcal: 260, protein: 5 }] }, 'I ate 200 g rice');
    const rice = live('food')[0].id as string;
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: rice, amount: 300 }] }, 'it was 300 g', ['log_food']);
    expect(live('food')[0]).toMatchObject({ portion: { amount: 300, unit: 'g' }, grams: 300, nutrients: { kcal: 390 } });
  });

  it('the unit holds for an offer too, and "millilitres" is ml', async () => {
    const { turn, live, id } = await portionFood();
    const offer = await turn({ say: 'Want it at 10 g?', actions: [{ how: 'offer', name: 'fix_food', foodId: id, amount: 10 }] }, 'hmm it was 10 g I think. how is my protein?');
    expect(offer.offers).toEqual([]);
    const r = await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 10 }] }, 'it was 10 millilitres', ['log_food']);
    expect(r.did).toEqual([]);
    expect((live('food')[0].portion as { amount: number }).amount).toBe(1);
  });

  it('"2 pieces" on a piece food works', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'banana', amount: 1, unit: 'piece', kcal: 100, protein: 1 }] }, 'I ate a banana');
    const banana = live('food')[0].id as string;
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: banana, amount: 2 }] }, 'no, it was 2 pieces', ['log_food']);
    expect(live('food')[0]).toMatchObject({ portion: { amount: 2, unit: 'piece' }, nutrients: { kcal: 200 } });
  });

  it('"2 portions" on a 1-portion food doubles it', async () => {
    const { turn, live, id } = await portionFood();
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }] }, 'no, it was 2 portions', ['log_food']);
    expect(live('food')[0]).toMatchObject({ portion: { amount: 2 }, nutrients: { kcal: 1300 } });
  });
});

describe('a claim with nothing behind it', () => {
  it('"Logged it." with no action is replaced by a true line', async () => {
    const { turn, live } = await setup();
    const r = await turn({ say: 'Logged it. Nice breakfast.', actions: [] }, 'I had 3 eggs');
    expect(live('food')).toEqual([]);
    expect(r.text).not.toMatch(/Logged it/);
    expect(r.text).toMatch(/nothing was saved/i);
  });

  it('advice that starts with "Set your" is not a claim', async () => {
    const { turn } = await setup();
    const r = await turn({ say: 'Set your feet shoulder-width apart.', actions: [] }, 'how should I stand for a squat?');
    expect(r.text).toBe('Set your feet shoulder-width apart.');
  });

  it('an ordinary answer with no claim is left alone', async () => {
    const { turn } = await setup();
    const r = await turn({ say: 'Logged food is not all you ate, so the total may be low.', actions: [] }, 'why is my total so low?');
    expect(r.text).toBe('Logged food is not all you ate, so the total may be low.');
  });
});

describe('food for another day', () => {
  it('"yesterday\'s breakfast" is logged on yesterday, and the label says so', async () => {
    const { turn, live } = await setup();
    const r = await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'oatmeal', amount: 1, unit: 'portion', kcal: 350, protein: 12, meal: 'breakfast' }] }, 'log oatmeal for yesterday\'s breakfast');
    expect(live('food')[0]).toMatchObject({ day: '2026-11-01', meal: 'breakfast' });
    expect(r.did[0].label).toMatch(/yesterday/);
  });

  it('Danish "i går" counts, and food with no day word stays today', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logget.', actions: [{ how: 'do', name: 'log_food', food: 'pizza', amount: 1, unit: 'portion', kcal: 900, protein: 35 }] }, 'jeg spiste pizza i går');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'apple', amount: 1, unit: 'piece', kcal: 80, protein: 0 }] }, 'I ate an apple');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['pizza', '2026-11-01'], ['apple', '2026-11-02']]);
  });

  it('a yesterday in another sentence does not move today\'s food; the meal named is used when the AI sent none', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'I just ate 2 eggs. Yesterday I skipped breakfast.');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'oatmeal', amount: 1, unit: 'portion', kcal: 350, protein: 12 }] }, 'log oatmeal for yesterday\'s breakfast');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['eggs', '2026-11-02'], ['oatmeal', '2026-11-01']]);
    expect(live('food')[1].meal).toBe('breakfast');
  });

  it('"actually those eggs were yesterday" moves the entry', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'I ate 2 eggs');
    await turn({ say: 'Moved.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'actually those eggs were yesterday', ['log_food']);
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['eggs', '2026-11-01']]);
  });

  it('"yesterday and today" is not guessed: it stays today', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'skyr', amount: 1, unit: 'piece', kcal: 120, protein: 18 }] }, 'I had skyr yesterday and today');
    expect(live('food').map((x) => x.day)).toEqual(['2026-11-02']);
  });
});
