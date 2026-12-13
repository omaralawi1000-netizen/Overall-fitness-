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
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'actually those eggs were yesterday', ['log_food']);
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['eggs', '2026-11-01']]);
  });

  it('"yesterday and today" is not guessed: it stays today', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'skyr', amount: 1, unit: 'piece', kcal: 120, protein: 18 }] }, 'I had skyr yesterday and today');
    expect(live('food').map((x) => x.day)).toEqual(['2026-11-02']);
  });
});

describe('second GPT round (PR #171)', () => {
  it('"tea with milk instead of coffee" is a new log, not a change to the toast with jam', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'toast with jam', amount: 2, unit: 'piece', kcal: 300, protein: 8 }] }, 'I had 2 toast with jam');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'tea with milk', amount: 1, unit: 'piece', kcal: 30, protein: 1 }] }, 'I had tea with milk instead of coffee for lunch', ['log_food']);
    expect(live('food').map((x) => x.name).sort()).toEqual(['tea with milk', 'toast with jam']);
  });

  it('"no, it was 2 extra-large eggs" is a correction', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }] }, 'I ate 3 eggs');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'extra-large eggs', amount: 2, unit: 'piece', kcal: 180, protein: 15 }] }, 'No, it was 2 extra-large eggs', ['log_food']);
    expect(live('food')).toHaveLength(1);
  });

  it('a fix_food and a correction in one reply never take the same entry', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 1, unit: 'piece', kcal: 70, protein: 6 }] }, 'I ate an egg');
    const id = live('food')[0].id as string;
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }, { how: 'do', name: 'log_food', food: 'boiled eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }] }, 'No, I had 2 eggs at breakfast and 3 boiled eggs at lunch', ['log_food']);
    expect(live('food').map((x) => (x.portion as { amount: number }).amount).sort()).toEqual([2, 3]);
  });

  it('"it was 2 dl" on a portion is refused, never 2 portions', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'soup', amount: 1, unit: 'portion', kcal: 200, protein: 8 }] }, 'I had a portion of soup');
    const id = live('food')[0].id as string;
    const r = await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }] }, 'it was 2 dl', ['log_food']);
    expect(r.did).toEqual([]);
    expect((live('food')[0].nutrients as { kcal: number }).kcal).toBe(200);
  });

  it('"Yesterday I ate 1.5 portions of rice" is yesterday, and "2 dinner rolls for lunch" is lunch', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'rice', amount: 1.5, unit: 'portion', kcal: 400, protein: 8 }] }, 'Yesterday I ate 1.5 portions of rice');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'dinner rolls', amount: 2, unit: 'piece', kcal: 300, protein: 9 }] }, 'log 2 dinner rolls for lunch');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['rice', '2026-11-01'], ['dinner rolls', '2026-11-02']]);
    expect(live('food')[1].meal).toBe('lunch');
  });

  it('"Set both feet" is advice; "Updated your protein target" with nothing done is a claim', async () => {
    const { turn } = await setup();
    expect((await turn({ say: 'Set both feet hip-width apart.', actions: [] }, 'squat stance?')).text).toBe('Set both feet hip-width apart.');
    expect((await turn({ say: 'Updated your protein target to 150 g.', actions: [] }, 'set my protein target to 150')).text).toMatch(/Nothing was saved/);
  });
});

describe('third GPT round (PR #171)', () => {
  it('"Actually, add 250 ml to that" adds', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    await turn({ say: 'Added.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'Actually, add 250 ml to that', ['log_water']);
    expect(live('water').map((w) => w.ml).sort()).toEqual([250, 500]);
  });

  it('two foods that share a word are not guessed between; the exact name wins', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'chicken salad', amount: 1, unit: 'portion', kcal: 400, protein: 30 }, { how: 'do', name: 'log_food', food: 'chicken soup', amount: 1, unit: 'portion', kcal: 250, protein: 20 }] }, 'I had chicken salad and chicken soup');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'chicken soup', amount: 2, unit: 'portion', kcal: 500, protein: 40 }] }, 'No, the chicken soup was 2 portions', ['log_food']);
    expect(live('food').map((x) => [x.name, (x.portion as { amount: number }).amount]).sort()).toEqual([['chicken salad', 1], ['chicken soup', 2]]);
  });

  it('"those eggs were yesterday" moves the day and keeps the numbers', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'I ate 2 eggs');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 156, protein: 13 }] }, 'Actually, those eggs were yesterday', ['log_food']);
    expect(live('food')).toEqual([expect.objectContaining({ day: '2026-11-01', nutrients: { kcal: 140, protein: 12 } })]);
  });

  it('"pizza yesterday and I just ate 2 eggs" puts only the pizza on yesterday; a food name is not the meal', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'pizza', amount: 1, unit: 'portion', kcal: 900, protein: 35 }, { how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'I ate pizza yesterday and I just ate 2 eggs');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'breakfast burrito', amount: 1, unit: 'piece', kcal: 500, protein: 25 }] }, 'I just ate 1 breakfast burrito');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['pizza', '2026-11-01'], ['eggs', '2026-11-02'], ['breakfast burrito', '2026-11-02']]);
    expect(live('food')[2].meal).not.toBe('breakfast');
  });

  it('"2 slices" on a slice of toast doubles it', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'slice of toast', amount: 1, unit: 'piece', kcal: 80, protein: 3 }] }, 'I had a slice of toast');
    const id = live('food')[0].id as string;
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }] }, 'No, it was 2 slices', ['log_food']);
    expect(live('food')[0]).toMatchObject({ portion: { amount: 2 }, nutrients: { kcal: 160 } });
  });

  it('a read-back and rack advice stay; "Increased your target" with nothing done is caught', async () => {
    const { turn } = await setup();
    expect((await turn({ say: 'Yes, your breakfast is logged.', actions: [] }, 'is my breakfast in the log?')).text).toBe('Yes, your breakfast is logged.');
    expect((await turn({ say: 'Set it up so the bar is at chest height.', actions: [] }, 'rack height?')).text).toBe('Set it up so the bar is at chest height.');
    expect((await turn({ say: 'Increased your protein target to 150 g.', actions: [] }, 'raise my protein target to 150')).text).toMatch(/Nothing was saved/);
  });
});

describe('fourth GPT round (PR #171)', () => {
  it('answers that look like claims stay: a read-back, "Set it down", "Fixed-weight"', async () => {
    const { turn } = await setup();
    expect((await turn({ say: 'Yes, I logged your eggs at breakfast.', actions: [] }, 'did you log my eggs?')).text).toBe('Yes, I logged your eggs at breakfast.');
    expect((await turn({ say: 'No. Set it down between sets.', actions: [] }, 'do I hold the kettlebell between sets')).text).toBe('No. Set it down between sets.');
    expect((await turn({ say: 'Fixed-weight dumbbells are fine for this routine.', actions: [] }, 'do I need adjustable dumbbells')).text).toBe('Fixed-weight dumbbells are fine for this routine.');
  });

  it('a water log in another sentence is not a correction, and "too" adds', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }, { how: 'do', name: 'log_water', ml: 500 }] }, 'log 3 eggs and 500 ml water');
    await turn({ say: 'Done.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }, { how: 'do', name: 'log_water', ml: 250 }] }, 'No, the eggs were 2. Log the 250 ml of water I just drank', ['log_food', 'log_water']);
    expect(live('water').map((w) => w.ml).sort()).toEqual([250, 500]);
    // a message that also asks to log is never read as a correction: the eggs get a second entry (Undo), as before
  });

  it('a shared ingredient is not the same food; leftovers from last night were eaten now; "until dinner" is not the meal', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'chicken sandwich', amount: 1, unit: 'piece', kcal: 450, protein: 30 }] }, 'I had a chicken sandwich');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'chicken salad', amount: 2, unit: 'portion', kcal: 800, protein: 60 }] }, 'Actually, the chicken salad at lunch was 2 portions', ['log_food']);
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'pizza', amount: 2, unit: 'piece', kcal: 600, protein: 24 }] }, 'Log the 2 slices of pizza I just ate, left over from last night');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'apple', amount: 1, unit: 'piece', kcal: 80, protein: 0 }] }, 'I just ate 1 apple to tide me over until dinner');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['chicken sandwich', '2026-11-02'], ['chicken salad', '2026-11-02'], ['pizza', '2026-11-02'], ['apple', '2026-11-02']]);
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'pear', amount: 1, unit: 'piece', kcal: 60, protein: 0 }] }, 'I just ate a pear');
    expect(live('food')[3].meal).toBe(live('food')[4].meal); // the hour decides, as with no meal word
  });

  it('a day-only correction says what moved, not a new estimate', async () => {
    const { turn } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'I ate 2 eggs');
    const r = await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 156, protein: 13 }] }, 'Actually, those eggs were yesterday', ['log_food']);
    expect(r.did[0].label).toBe('moved eggs to yesterday');
  });
});

describe('fifth GPT round (PR #171): when unsure, add rather than overwrite', () => {
  it('"…, and log the 250 ml", "wait, add 250 for my second glass" and "the 250 ml glass was 300 ml" never overwrite', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml: 500 }] }, 'log 500 ml water');
    await turn({ say: 'Added.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'No, the eggs were 2, and log the 250 ml of water I just drank', ['log_water']);
    await turn({ say: 'Added.', actions: [{ how: 'do', name: 'log_water', ml: 300 }] }, 'Wait, add 300 ml for my second glass', ['log_water']);
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'log_water', ml: 400 }] }, 'Actually, the 300 ml glass was 400 ml', ['log_water']);
    expect(live('water').map((w) => w.ml).sort()).toEqual([250, 300, 400, 500]);
  });

  it('"butter" after "peanut butter" is another food; "chili I made last night" is eaten today; "on my way to dinner" is not the meal', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'peanut butter', amount: 20, unit: 'g', kcal: 120, protein: 5 }] }, 'I had 20 g peanut butter');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'butter', amount: 10, unit: 'g', kcal: 72, protein: 0 }] }, 'Actually, I had 10 g of butter on the toast', ['log_food']);
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'chili', amount: 1, unit: 'portion', kcal: 500, protein: 30 }] }, 'Log one bowl of the chili I made last night');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'apple', amount: 1, unit: 'piece', kcal: 80, protein: 0 }] }, 'I just ate an apple on my way to dinner');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'pear', amount: 1, unit: 'piece', kcal: 60, protein: 0 }] }, 'I just ate a pear');
    expect(live('food').map((x) => [x.name, x.day])).toEqual([['peanut butter', '2026-11-02'], ['butter', '2026-11-02'], ['chili', '2026-11-02'], ['apple', '2026-11-02'], ['pear', '2026-11-02']]);
    expect(live('food')[3].meal).toBe(live('food')[4].meal);
  });

  it('"check my breakfast log" gets its answer; 25 grapes are not refused', async () => {
    const { turn, live } = await setup();
    expect((await turn({ say: "I've logged two eggs for breakfast.", actions: [] }, 'Check my breakfast log')).text).toBe("I've logged two eggs for breakfast.");
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'grapes', amount: 15, unit: 'piece', kcal: 50, protein: 1 }] }, 'I ate 15 grapes');
    const id = live('food')[0].id as string;
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 25 }] }, 'Actually, it was 25 grapes', ['log_food']);
    expect((live('food')[0].portion as { amount: number }).amount).toBe(25);
  });
});
