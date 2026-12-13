/**
 * The Coach logging slips found by the whole-app review of 10 Dec (docs/research/review-2026-12-10.md, PR #170):
 * a correction added a second entry, "it was 150 g" scaled a 1-portion food by 150, a "Logged it" with nothing saved went
 * through, and "yesterday's breakfast" landed on today. GPT reviewed the fix six rounds (PR #171); every looser reading of
 * the person's words found a sentence it got wrong, so the app now acts only on clear-cut words and otherwise does what it
 * did before (a new entry the person can Undo, today, the hour's meal, the model's own text). The second half of each block
 * is GPT's sentences, kept as tests that nothing is overwritten, backdated or hidden.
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
  let lastDid: Parameters<typeof finishTurn>[2]['lastDid'] = [];
  let lastDidIds: string[] = [];
  const turn = async (reply: ModelReply, personText: string) => {
    const r = await finishTurn(f.e, reply, { personText, untrusted: false, sheet: buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }), now: f.c.now(), tz: TZ, lang: 'en', lastDid, lastDidIds });
    lastDid = r.did.map((d) => d.name);
    lastDidIds = r.did.map((d) => d.actionId);
    return r;
  };
  const live = (kind: string) => f.e.allRecords().filter((r) => r.kind === kind && !r.deleted) as unknown as Record<string, unknown>[];
  const water = (ml: number, text = `log ${ml} ml water`) => turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_water', ml }] }, text);
  const food = (name: string, amount: number, unit: 'g' | 'piece' | 'portion', kcal: number, text: string) =>
    turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: name, amount, unit, kcal, protein: 1 }] }, text);
  return { f, turn, live, water, food };
}
const mls = (live: (k: string) => Record<string, unknown>[]) => live('water').map((w) => w.ml as number).sort((a, b) => a - b);

describe('a short correction changes the entry it corrects', () => {
  it('"actually 250 ml" right after 500 ml leaves one entry of 250 ml, says so, and Undo brings back 500', async () => {
    const { f, turn, live, water } = await setup();
    await water(500);
    const r = await turn({ say: 'Fixed, 250 ml.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'actually 250 ml');
    expect(mls(live)).toEqual([250]);
    expect(r.did[0].label).toBe('changed water 500 → 250 ml');
    expect(r.text).toMatch(/^Fixed, 250 ml\./);
    expect((await f.e.undo(r.did[0].actionId)).status).toBe('saved');
    expect(mls(live)).toEqual([500]);
  });

  it('"no, 82.4" changes the weigh-in; "no, 2 eggs" changes the eggs, keeping name, day and meal', async () => {
    const { turn, live, food } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_weight', kg: 84.2 }] }, 'log 84.2 kg');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_weight', kg: 82.4 }] }, 'no, 82.4');
    expect(live('bodyweight').map((w) => w.kg)).toEqual([82.4]);
    await food('eggs', 3, 'piece', 210, 'I ate 3 eggs');
    await turn({ say: 'Two then.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'no, 2 eggs');
    expect(live('food')).toEqual([expect.objectContaining({ name: 'eggs', portion: { amount: 2, unit: 'piece' }, nutrients: { kcal: 140, protein: 12 } })]);
    // a bare "no, 1" changes the one food just logged, and keeps its own name and meal
    await food('boiled eggs', 3, 'piece', 210, 'I ate 3 boiled eggs');
    const meal = live('food')[1].meal;
    await turn({ say: 'One then.', actions: [{ how: 'do', name: 'log_food', food: 'boiled eggs', amount: 1, unit: 'piece', kcal: 70, protein: 6 }] }, 'no, 1');
    expect(live('food')[1]).toMatchObject({ name: 'boiled eggs', meal, portion: { amount: 1 } });
  });

  it('a correction after Undo, or with no entry from this talk, adds as before', async () => {
    const { f, turn, live, water } = await setup();
    const first = await water(500);
    await f.e.undo(first.did[0].actionId);
    await turn({ say: 'Fixed.', actions: [{ how: 'do', name: 'log_water', ml: 250 }] }, 'actually 250 ml');
    expect(mls(live)).toEqual([250]);
    const sheet = buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ });
    await finishTurn(f.e, { say: 'Fixed.', actions: [{ how: 'do', name: 'log_water', ml: 300 }] }, { personText: 'actually 300 ml', untrusted: false, sheet, now: f.c.now(), tz: TZ, lang: 'en', lastDid: ['log_water'], lastDidIds: ['another-talk'] });
    expect(mls(live)).toEqual([250, 300]);
  });

  it('anything more than a cue and an amount is a new entry, never an overwrite (GPT\'s sentences)', async () => {
    const { live, water } = await setup();
    await water(500);
    for (const [ml, text] of [
      [250, 'oh wait, add another 250 ml'], [300, 'Wait, add 300 ml for my second glass'], [350, 'Wait, I forgot my second glass of water — 350 ml'],
      [400, 'No, the eggs were 2, and log the 400 ml of water I just drank'], [450, 'Actually, the 400 ml glass was 450 ml'], [600, 'Actually, add 600 ml to that'],
      [700, 'Wait, 700 ml more'],
    ] as const) await water(ml, text);
    expect(mls(live)).toEqual([250, 300, 350, 400, 450, 500, 600, 700]);
  });

  it('a food correction must name that entry: other foods, a shared ingredient or two candidates add instead', async () => {
    const { turn, live, food } = await setup();
    await food('eggs', 3, 'piece', 210, 'I ate 3 eggs');
    await food('coffee', 1, 'piece', 5, 'no sugar, I had coffee');
    await food('peanut butter', 20, 'g', 120, 'I had 20 g peanut butter');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'butter', amount: 10, unit: 'g', kcal: 72, protein: 0 }] }, 'actually 10 g butter');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'chicken salad', amount: 1, unit: 'portion', kcal: 400, protein: 30 }, { how: 'do', name: 'log_food', food: 'chicken soup', amount: 1, unit: 'portion', kcal: 250, protein: 20 }] }, 'log chicken salad and chicken soup');
    await turn({ say: 'Got it.', actions: [{ how: 'do', name: 'log_food', food: 'chicken soup', amount: 2, unit: 'portion', kcal: 500, protein: 40 }] }, 'no, 2 chicken soup');
    expect(live('food').map((x) => x.name).sort()).toEqual(['butter', 'chicken salad', 'chicken soup', 'chicken soup', 'coffee', 'eggs', 'peanut butter']);
    // "actually, 5 eggs" sent as 2 more, and "actually, 150 g" for a different food, add
    await food('oats', 50, 'g', 190, 'log 50 g oats');
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'yogurt', amount: 150, unit: 'g', kcal: 90, protein: 15 }] }, 'Actually, 150 g');
    await food('eggs', 3, 'piece', 210, 'log 3 eggs');
    await turn({ say: 'Added the other two.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }] }, 'Actually, 5 eggs');
    expect(live('food').filter((x) => ['oats', 'yogurt', 'eggs'].includes(x.name as string)).map((x) => [x.name, (x.portion as { amount: number }).amount])).toEqual([['eggs', 3], ['oats', 50], ['yogurt', 150], ['eggs', 3], ['eggs', 2]]);
  });
});

describe('fix_food keeps the unit honest', () => {
  async function portionFood() {
    const s = await setup();
    await s.food('pasta bolognese', 1, 'portion', 650, 'I had a portion of pasta bolognese');
    return { ...s, id: s.live('food')[0].id as string };
  }

  it('"it was 150 g" on a 1-portion food with no weight is refused, never ×150; so are 150 portions and "2 dl"', async () => {
    const { f, turn, live, id } = await portionFood();
    const r = await turn({ say: 'Changed to 150 g.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 150 }] }, 'it was 150 g');
    expect(r.did).toEqual([]);
    expect(r.text).toMatch(/couldn't fix that entry/);
    expect(check({ name: 'fix_food', foodId: id, amount: 150 }, 'command', { records: f.e.allRecords(), now: f.c.now(), tz: TZ })).toMatchObject({ ok: false });
    expect((await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }] }, 'it was 2 dl')).did).toEqual([]);
    const offer = await turn({ say: 'Want it at 10 g?', actions: [{ how: 'offer', name: 'fix_food', foodId: id, amount: 10 }] }, 'hmm it was 10 g I think. how is my protein');
    expect(offer.offers).toEqual([]);
    expect((live('food')[0].nutrients as { kcal: number }).kcal).toBe(650);
  });

  it('counts scale in the entry\'s own unit ("2 pieces" on a portion, 25 grapes); grams scale grams', async () => {
    const { turn, live, food, id } = await portionFood();
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }] }, 'no, it was 2 pieces');
    expect(live('food')[0]).toMatchObject({ portion: { amount: 2, unit: 'portion' }, nutrients: { kcal: 1300 } });
    await food('grapes', 15, 'piece', 50, 'I ate 15 grapes');
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: live('food')[1].id as string, amount: 25 }] }, 'Actually, it was 25 grapes');
    await food('rice', 200, 'g', 260, 'I ate 200 g rice');
    await turn({ say: 'Changed.', actions: [{ how: 'do', name: 'fix_food', foodId: live('food')[2].id as string, amount: 300 }] }, 'it was 300 g');
    expect(live('food').map((x) => (x.portion as { amount: number }).amount)).toEqual([2, 25, 300]);
    expect(live('food')[2]).toMatchObject({ grams: 300, nutrients: { kcal: 390 } });
  });
});

describe('a claim with nothing behind it', () => {
  it('"Logged it." to a log request with no action is replaced by a true line', async () => {
    const { turn, live } = await setup();
    const r = await turn({ say: 'Logged it. Nice breakfast.', actions: [] }, 'log 3 eggs');
    expect(live('food')).toEqual([]);
    expect(r.text).toBe("Nothing was saved that time. Say it again and I'll do it.");
    expect((await turn({ say: "I've set your protein target to 150 g.", actions: [] }, 'set my protein target to 150')).text).toMatch(/Nothing was saved/);
  });

  it('answers stay: read-backs, advice that starts with "Set", "Fixed-weight", "Logged food is…"', async () => {
    const { turn } = await setup();
    for (const [say, text] of [
      ['Yes, I logged your eggs at breakfast.', 'did you log my eggs?'], ["I've logged two eggs for breakfast.", 'Please check my breakfast log'],
      ['Yes, your breakfast is logged.', 'is my breakfast in the log'], ['Set your feet shoulder-width apart.', 'how should I stand for a squat'],
      ['No. Set it down between sets.', 'do I hold the kettlebell between sets'], ['Set it up so the bar is at chest height.', 'rack height'],
      ['Fixed-weight dumbbells are fine for this routine.', 'do I need adjustable dumbbells'], ["I've logged two eggs for breakfast.", 'Summarize my breakfast log'],
      ["I've logged those two eggs already; no duplicate needed.", "Log two eggs unless they're already there"], ['Logged food is not all you ate, so the total may be low.', 'why is my total so low'],
    ]) expect((await turn({ say, actions: [] }, text)).text).toBe(say);
  });
});

describe('food for yesterday', () => {
  it('"yesterday\'s breakfast", "for yesterday" and "i går til frokost" go on yesterday with that meal', async () => {
    const { live, food, turn } = await setup();
    const r = await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'oatmeal', amount: 1, unit: 'portion', kcal: 350, protein: 12 }] }, "log oatmeal for yesterday's breakfast");
    await food('pizza', 1, 'portion', 900, 'log pizza for yesterday');
    await food('rugbrød', 2, 'piece', 200, 'jeg spiste 2 rugbrød i går til frokost');
    expect(live('food').map((x) => [x.name, x.day, x.meal])).toEqual([['oatmeal', '2026-11-01', 'breakfast'], ['pizza', '2026-11-01', expect.any(String)], ['rugbrød', '2026-11-01', 'lunch']]);
    expect(r.did[0].label).toMatch(/yesterday/);
  });

  it('anything less clear stays today, with the hour\'s meal (GPT\'s sentences)', async () => {
    const { live, food } = await setup();
    for (const text of [
      'I just ate 2 slices of pizza, same as yesterday', 'Log the pizza I just ate, left over from last night', 'Log one bowl of the chili I made last night',
      'I had chicken soup yesterday and I just ate a chicken sandwich', 'I just ate an apple while waiting for dinner', 'I had skyr yesterday and today', 'I ate an apple',
      "For lunch, log two slices of pizza left over from yesterday's dinner",
    ]) await food('snack', 1, 'piece', 100, text);
    expect(new Set(live('food').map((x) => x.day))).toEqual(new Set(['2026-11-02']));
    expect(new Set(live('food').map((x) => x.meal)).size).toBe(1);
  });
});

describe('seventh GPT round (PR #171)', () => {
  it('two foods in one message are never dated; a number said twice gives no unit', async () => {
    const { turn, live } = await setup();
    await turn({ say: 'Logged.', actions: [{ how: 'do', name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 }, { how: 'do', name: 'log_food', food: 'tuna sandwich', amount: 1, unit: 'piece', kcal: 400, protein: 25 }] }, "Log 2 eggs for yesterday's breakfast. I'm having a tuna sandwich for lunch.");
    expect(live('food').map((x) => x.day)).toEqual(['2026-11-02', '2026-11-02']);
    const id = live('food')[0].id as string;
    await turn({ say: 'Fixed.', actions: [{ how: 'do', name: 'fix_food', foodId: id, amount: 4 }, { how: 'do', name: 'log_food', food: 'butter', amount: 4, unit: 'g', kcal: 29, protein: 0 }] }, 'Actually, I had 4 eggs and 4 g of butter');
    expect(live('food')[0]).toMatchObject({ portion: { amount: 4, unit: 'piece' }, nutrients: { kcal: 280 } });
  });
});
