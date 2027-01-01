/** After a change, what is left of today is the app's own sum (22 Dec: "around 145 g of protein left" after a correction to 160). */
import { describe, expect, it } from 'vitest';
import type { ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { newTalk, send, type Ask } from '../../src/coach/send';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

type Do = ModelReply['actions'][number];
const TARGETS = { protein: 170, kcal: 2500, waterMl: 3000 };
const moussaka: Do = { how: 'do', name: 'log_food', food: 'moussaka', amount: 375, unit: 'g', kcal: 500, protein: 25 };

async function person(lang: 'en' | 'da' = 'en') {
  const f = await fresh(), talk = newTalk();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: TARGETS } as NewRecord }] });
  const tell = async (text: string, words: string, actions: Do[] = []) => {
    const ask: Ask = async () => ({ reply: { say: words, actions }, usd: 0, ms: 0 });
    f.c.tick(60_000);
    const r = await send(f.e, talk, text, { ask, now: f.c.now(), tz: TZ, lang });
    if (!r.ok) throw new Error(r.error);
    return r.answer.shown.text;
  };
  const left = () => Object.fromEntries(buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }).today.left.map((x) => [x.id, x.value]));
  return { f, tell, left, food: () => f.e.all('food').at(-1)!.id };
}
/** 375 g moussaka (500 kcal, 25 g protein) set to 150 g (200 kcal, 10 g): 2,300 kcal and 160 g protein left */
async function corrected(words: string, lang: 'en' | 'da' = 'en') {
  const p = await person(lang);
  await p.tell(lang === 'da' ? 'jeg spiste 375 g moussaka' : 'I ate 375 g moussaka', 'Good.', [moussaka]);
  expect(p.left()).toMatchObject({ 'today.proteinLeft': 145, 'today.kcalLeft': 2000 });
  const text = await p.tell(lang === 'da' ? 'jeg vejede den, den var kun 150 g' : 'I weighed it now, it was only 150 g', words, [{ how: 'do', name: 'fix_food', foodId: p.food(), amount: 150 }]);
  expect(p.left()).toMatchObject({ 'today.proteinLeft': 160, 'today.kcalLeft': 2300 });
  return text;
}

describe('after a correction', () => {
  it('a what-if in Danish keeps its own sum (live, 22 Dec)', async () => {
    const said = 'Så mangler du cirka 160 g protein i dag. Var de 150 g vægt som rå, er det nærmere 6 g protein, og så mangler du ca. 164 g.';
    expect(await corrected(said, 'da')).toContain(said);
    const only = 'Var de 150 g vægt som rå, er det nærmere 6 g protein, og så mangler du ca. 164 g.';
    expect(await corrected(only, 'da')).toContain(only);
  });
  it.each([
    ['You have around 145 g of protein left today.', 'You have around 160 g of protein left today.'],
    ['You have 145 g protein to go, so make dinner a big one.', 'You have 160 g protein to go'],
    ['That leaves you with 2,000 kcal and 145 g of protein.', 'leaves you with 2,300 kcal and 160 g of protein.'],
    ['You have 2,000 kcal and 145 g protein left.', 'You have 2,300 kcal and 160 g protein left.'],
    ['After that you still need 145 g protein today.', 'still need 160 g protein'],
    ['Protein is the one to watch: 145 g left.', '160 g left.'],
    ["You're at 500 kcal so far.", "You're at 200 kcal so far."],
    ['That brings you to 25 g protein.', 'brings you to 10 g protein.'],
    // a sum of its own that is neither (paid test, 29 Dec: "near 820 kcal and 56 g" over a day of 924 and 47)
    ['You have 100 g of protein left.', 'You have 160 g of protein left.'],
    ['You have 145 g of protein left for dinner and a snack.', 'You have 160 g of protein left for dinner and a snack.'],
  ])('%s', async (said, shown) => expect(await corrected(said)).toContain(shown));
  it.each([
    ['Du har cirka 145 g protein tilbage i dag.', 'Du har cirka 160 g protein tilbage i dag.'],
    ['Du mangler stadig 145 g protein.', 'Du mangler stadig 160 g protein.'],
    ['Du har 2.000 kcal tilbage.', 'Du har 2.300 kcal tilbage.'],
  ])('%s', async (said, shown) => expect(await corrected(said, 'da')).toContain(shown));
  it.each([
    'You have 160 g of protein left today.', 'It was 145 g of protein left, now you have 160 g of protein left.',
    'You have 160 g protein left. Was it the big plate? Then you have 145 g protein left.', 'You have about 2,310 kcal left.', 'Aim for 40 g of protein at dinner.',
    'Your target is 170 g protein a day.', 'If you eat 60 g at dinner, you would have 100 g protein left.', 'Yesterday you were 145 g protein short.',
    'You still need 50 g protein at dinner.', 'Have 30 g protein to go with your rice.',
    'You have 45 minutes left before training.', 'A 145 g chicken breast covers a lot of it.',
  ])('stays: %s', async (said) => expect(await corrected(said)).toContain(said));
});

it('a food, a glass and a new target count as well', async () => {
  const p = await person();
  await p.tell('I ate 375 g moussaka', 'Good.', [moussaka]);
  const shake: Do = { how: 'do', name: 'log_food', food: 'protein shake', amount: 300, unit: 'ml', kcal: 240, protein: 30 };
  expect(await p.tell('I drank 300 ml protein shake', 'You have 145 g protein left.', [shake])).toContain('You have 115 g protein left.');
  expect(await p.tell('set my protein target to 180', 'That leaves you with 115 g protein today.', [{ how: 'do', name: 'set_target', key: 'protein', value: 180 }])).toContain('leaves you with 125 g protein today.');
});
it('nothing left: the sentence goes, the rest stays', async () => {
  const p = await person();
  const feast: Do = { how: 'do', name: 'log_food', food: 'blinis', amount: 4, unit: 'piece', kcal: 2100, protein: 180 };
  await p.tell('I ate 375 g moussaka', 'Good.', [moussaka]);
  const text = await p.tell('I ate 4 blinis', 'Big one. You have 2,000 kcal left. Sleep well tonight.', [feast]);
  expect(text).toMatch(/Big one\. Sleep well tonight\./);
  expect(text).not.toMatch(/left/);
});
it('without a change nothing is touched', async () => {
  const p = await person();
  await p.tell('I ate 375 g moussaka', 'Good.', [moussaka]);
  expect(await p.tell('what should I eat for dinner?', 'You have 140 g protein left, so chicken.')).toContain('You have 140 g protein left, so chicken.');
});

describe('the day after a food it knows better than the Coach', () => {
  // the Coach guesses 700 kcal and 30 g; last week's own lasagne, the one the app logs again, had 600 kcal and 40 g
  const then = async (words: string, lang: 'en' | 'da' = 'en') => {
    const p = await person(lang);
    await p.tell(lang === 'da' ? 'jeg spiste 375 g moussaka' : 'I ate 375 g moussaka', 'Good.', [moussaka]);
    await p.f.e.commit({ type: 'import', label: 'last week', source: 'tap', ops: [{ op: 'create', record: { id: 'own', kind: 'food', day: '2026-10-27', at: p.f.c.now() - 6 * 86_400_000, name: 'Lasagne', meal: 'dinner', dataSource: 'custom', portion: { amount: 400, unit: 'g' }, grams: 400, estimated: false, nutrients: { kcal: 600, protein: 40, carbs: 50, fat: 25 } } as NewRecord }] });
    return p.tell(lang === 'da' ? 'vi fik lasagne hos min mor, jeg tror jeg spiste omkring 400 g' : 'we had lasagne at my moms, I think I ate like 400 g', words, [{ how: 'do', name: 'log_food', food: 'Lasagne', amount: 400, unit: 'g', kcal: 700, protein: 30 }]);
  };
  it("the Coach's own sum gives way to the app's", async () => {
    expect(await then("That puts you around 1,200 kcal today. You're at 55 g protein now.")).toContain("That puts you around 1,100 kcal today. You're at 65 g protein now.");
    expect(await then('Så er du på 1.200 kcal nu.', 'da')).toContain('Så er du på 1.100 kcal nu.');
    expect(await then('1,300 kcal left today.')).toContain('1,400 kcal left today.');
  });
});
