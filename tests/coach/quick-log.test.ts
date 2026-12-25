import { afterEach, describe, expect, it } from 'vitest';
import { claudeQuick } from '../../src/coach/claude-web';
import type { QuickAsk } from '../../src/coach/quick-log';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { FoodLog, Water } from '../../src/engine/model';
import { fresh, TZ } from '../engine/helpers';

const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));

/** The helper's rows, with a food by its name in the list it was given: "Skyr, 0.2|200|g|200|". A name that isn't in the list fails the test. */
const helper = (rows: string, seen: string[] = []): QuickAsk => async ({ user }) => {
  seen.push(user);
  const text = rows.split('\n').map((row) => {
    if (!row.includes('|') || /^\d/u.test(row)) return row;
    const [name, ...rest] = row.split('|'), no = user.split('\n').find((l) => l.replace(/^\d+ /u, '').toLowerCase().startsWith(name.toLowerCase()));
    if (!no) throw new Error(`"${name}" is not in the list:\n${user}`);
    return [/^\d+/u.exec(no)![0], ...rest].join('|');
  }).join('\n');
  return { text, usd: 0.003, ms: 900 };
};
async function setup(quick?: QuickAsk) {
  const { e, c } = await fresh(); engines.push(e);
  const talk = newTalk(), foods: string[][] = [];
  let coach = 0;
  const say = async (text: string, o: { quick?: QuickAsk; lang?: 'en' | 'da' } = {}) => {
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang: o.lang ?? 'en', requestId: `r${c.now()}`, quick: o.quick ?? quick, onFoods: (f) => foods.push(f), ask: async () => { coach++; return { reply: { say: 'The Coach.', actions: [] }, usd: 0.05, ms: 0 }; } });
    c.tick(20 * 60_000);
    return r;
  };
  const eaten = () => e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
  const drunk = () => e.allRecords().filter((r): r is Water => r.kind === 'water' && !r.deleted);
  return { e, c, talk, say, foods, eaten, drunk, coached: () => coach };
}
const weights = (logs: FoodLog[]) => logs.map((f) => Math.round(f.grams ?? f.ml ?? 0));

describe('a food line the phone can’t read for sure', () => {
  // the rows a person would write for it; the list the helper gets must hold every food by that name
  it.each<[line: string, rows: string, amounts: number[], ...meals: string[]]>([
    ['So for breakfast I had 500 grams of skyr with 200 grams of blueberries and some corn flakes, like 30 grams.', 'Skyr, 0.2|500|g|500|breakfast\nBlueberries|200|g|200|breakfast\nCorn flakes|~30|g|30|breakfast', [500, 200, 30], 'breakfast'],
    ['Okay so I just ate like four eggs and two slices of rye bread with cheese.', 'Egg, hard|~4|piece|200|\nRye bread, soft|2|slice|90|\nCheese, firm|?||40|', [200, 90, 40]],
    ['I had 500 grams of skyr, no wait, 400 grams of skyr.', 'Skyr, 0.2|400|g|400|', [400]],
    ['I ate around 250 grams of rice with some chicken, maybe 200 grams.', 'Rice, white, cooked|~250|g|250|\nChicken breast, cooked|~200|g|200|', [250, 200]],
    ['I had a chicken sandwich and a cola.', 'Chicken salad sandwich|1|piece|200|\nCola|1|can|330|', [200, 330]],
    ['three eggs two toasts and a big glass of orange juice', 'Egg, hard|3|piece|150|\nWheat bread, for toasting|2|slice|50|\nOrange juice|1|glass|300|', [150, 50, 300]],
    ['just had a bowl of soup and two pieces of bread with butter', 'Soup, mixed|1|bowl|300|\nBread, white|2|piece|60|\nButter, salt|?||10|', [300, 60, 10]],
    ['I ate at McDonalds, a Big Mac and fries', 'Big Mac|1|piece|221|\nFrench fries|?||120|', [221, 120]],
    ['2 dl skyr with a tablespoon of honey', 'Skyr, 0.2|200|ml|210|\nHoney /|1|tbsp|21|', [208, 21]],
    ['80 gram havregryn med mælk', 'Oats, rolled|80|g|80|\nMilk, partly|?||200|', [80, 200]],
    ['jeg fik to boller med ost og et æg til morgenmad', 'Rolls, wheat|2|piece|120|breakfast\nCheese, firm|?||40|breakfast\nEgg, hard|1|piece|50|breakfast', [120, 40, 50], 'breakfast'],
    ['my mom made kofta, ate 5 of them with bulgur and a bit of yoghurt sauce', 'Kofta, grilled|5|piece|250|\nBulgur, cooked|?||180|\nYoghurt dressing|?||30|', [250, 180, 30]],
    ['øhm en kyllingesandwich og en lille portion pomfritter', 'Chicken salad sandwich|1|piece|180|\nFrench fries|?||100|', [200, 100]],
    ['frikadeller 3 stk med kartoffelsalat, ret stor portion', 'Meatballs|3|piece|210|\nPotato salad|?||300|', [210, 300]],
    ['to stykker rugbrød med leverpostej', 'Rye bread, soft|2|slice|90|\nLiver p|?||40|', [90, 40]],
  ])('%s', async (line, rows, amounts, meal) => {
    const s = await setup(helper(rows)), r = await s.say(line);
    expect(r.ok && r.answer.shown.did).toHaveLength(1);
    expect(weights(s.eaten()).sort((a, b) => a - b)).toEqual([...amounts].sort((a, b) => a - b));
    if (meal) expect(s.eaten().every((f) => f.meal === meal)).toBe(true);
    expect(s.coached()).toBe(0);
    expect(r.ok && r.answer.model).toBe('food-helper');
    expect(s.foods).toHaveLength(1);
  });

  it('shows the foods in the person’s own words before the answer is there', async () => {
    const s = await setup(helper('Rye bread, soft|2|slice|90|\nCheese, firm|?||40|\nBanana|1|piece|120|'));
    await s.say('so I just had two slices of rye bread with cheese and a banana');
    expect(s.foods).toEqual([['rye bread', 'cheese', 'banana']]);
  });

  it('is one Undo, and water goes with it', async () => {
    const s = await setup(helper('Water|500|ml|500|\nBanana|1|piece|120|\nMixed nuts|?||30|'));
    const r = await s.say('I drank half a liter of water and ate a banana and some nuts');
    expect(r.ok && r.answer.shown.did.length).toBeGreaterThan(0);
    expect(s.drunk().map((w) => w.ml)).toEqual([500]);
    expect(weights(s.eaten())).toEqual([120, 30]);
  });

  it('takes the weight on the plate when it picks the raw one and nobody said raw', async () => {
    const s = await setup(helper('Rice, white, raw|250|g|250|\nChicken, breast|200|g|200|'));
    await s.say('so I had like 250 g rice with 200 g chicken breast I think');
    expect(s.eaten().every((f) => !/rå|raw/iu.test(f.name))).toBe(true);
  });

  it('puts the usual amount in when none was said, after three times', async () => {
    const s = await setup(helper('Skyr, 0.2|?||200|\nBlueberries|?||60|'));
    for (let i = 0; i < 3; i++) { await s.say('500 g skyr'); s.c.tick(24 * 3_600_000); }
    const r = await s.say('skyr and some blueberries');
    expect(weights(s.eaten()).slice(-2)).toEqual([500, 60]);
    expect(r.ok && r.answer.shown.did[0].label).toContain('your usual');
  });
});

describe('one big food with no amount', () => {
  const evening = async () => { const s = await setup(helper('Lasagne|?||350|dinner')); s.c.tick(8 * 3_600_000); return s; };
  it.each(['yes', 'a normal one', 'just a normal portion', 'en normal portion'])('asks once, with a normal portion on a button; “%s” takes it', async (yes) => {
    const s = await evening(), r = await s.say('lasagne for dinner');
    expect(s.eaten()).toHaveLength(0);
    expect(r.ok && r.answer.shown).toMatchObject({ text: 'About how many grams of lasagne? A normal portion is around 350 g.', offers: [{ proposal: { name: 'log_foods' } }] });
    await s.say(yes);
    expect(s.eaten().map((f) => [f.grams, f.meal])).toEqual([[350, 'dinner']]);
    expect(s.coached()).toBe(0);
  });
  it.each(['450', '450 g', 'like 450 grams', 'I think around 450 g', 'cirka 450 gram tror jeg'])('and an answer in grams: %s', async (answer) => {
    const s = await evening();
    await s.say('lasagne for dinner'); await s.say(answer);
    expect(weights(s.eaten())).toEqual([450]);
    expect(s.coached()).toBe(0);
  });
});

describe('what the Coach still gets', () => {
  it.each([
    'I love pizza', 'cheese makes me bloated', 'put skyr on the shopping list', 'eggs or skyr for breakfast?', 'should I eat rice or pasta', 'I want pizza tonight', 'the skyr had gone bad', 'my mom made lasagne',
    'remind me to buy eggs and skyr', 'I usually eat 200 g chicken and rice', 'I didn’t eat the pizza', 'how much protein is in 200 g chicken?', 'my knee hurts after the squats',
    'squat 3 sets of 5 at 120, last one was like rpe 9', 'sov fra halv tolv til kvart i syv',
  ])('without asking the helper first: %s', async (line) => {
    const seen: string[] = [], s = await setup(helper('NO', seen));
    await s.say(line);
    expect([seen.length, s.coached(), s.eaten().length]).toEqual([0, 1, 0]);
  });
  it.each([
    ['NO'], ['Sure! That is skyr.'], [''], ['99|200|g|200|'], ['2|minus|g|200|'], ['0 unicorn steak|200|g|200|'], ['2|5000|g|5000|'], ['2|200|g|200|\nand some milk'],
  ])('when the helper writes %j', async (wrote) => {
    const s = await setup(helper(wrote));
    await s.say('I had 200 g chicken yesterday evening and it was okay I think, with rice');
    expect([s.coached(), s.eaten().length]).toEqual([1, 0]);
  });
  it('the answer to its own question', async () => {
    const seen: string[] = [], s = await setup(helper('NO', seen));
    s.talk.convo.push({ role: 'coach', text: 'What do you usually eat before training?' });
    await s.say('rice and chicken mostly');
    // the helper sees what was asked, and says NO
    expect([seen.length, s.coached(), s.eaten().length]).toEqual([1, 1, 0]);
    expect(seen[0]).toContain('Their coach had just asked: What do you usually eat before training?\nLine: rice and chicken mostly');
  });
});

it('without internet the line is kept for later, and nothing is asked of the Coach', async () => {
  const s = await setup(async () => ({ offline: true, usd: 0, ms: 5 }));
  expect(await s.say('so I had some skyr and a couple of bananas')).toMatchObject({ ok: false, later: true });
  expect([s.coached(), s.eaten().length]).toEqual([0, 0]);
});

describe('the helper’s call', () => {
  const q = { system: 'rules', user: 'List:\n1 Water\n\nLine: skyr' };
  const answer = (o: Record<string, unknown>) => async () => new Response(JSON.stringify({ content: [{ type: 'text', text: ' 2|?||200| ' }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 20 }, ...o }), { headers: { 'content-type': 'application/json' } });
  it('is one short question: no thinking, no tools, few words back', async () => {
    let body: Record<string, unknown> = {};
    const a = await claudeQuick(() => 'k', { fetchFn: async (_u, init) => { body = JSON.parse(String(init!.body)); return answer({})(); } })(q);
    expect(a).toMatchObject({ text: '2|?||200|' });
    expect(a.usd).toBeGreaterThan(0); expect(a.usd).toBeLessThan(0.004);
    expect(body).toMatchObject({ model: 'claude-sonnet-5-5', max_tokens: 400, system: 'rules', messages: [{ role: 'user', content: q.user }], thinking: { type: 'between_tools' }, output_config: { effort: 'low' } });
    expect(body).not.toHaveProperty('tools');
  });
  it('a refusal, a cut-off answer and an error give nothing, so the Coach reads the line', async () => {
    for (const fetchFn of [answer({ stop_reason: 'refusal' }), answer({ stop_reason: 'max_tokens' }), async () => new Response('busy', { status: 529 })]) {
      const a = await claudeQuick(() => 'k', { fetchFn })(q);
      expect(a.text).toBeUndefined(); expect(a.offline).toBeUndefined();
    }
  });
  it('a request that never left says so, and a stopped one doesn’t', async () => {
    expect(await claudeQuick(() => 'k', { fetchFn: async () => { throw new TypeError('Network request failed'); } })(q)).toMatchObject({ offline: true });
    const stop = new AbortController(); stop.abort();
    expect((await claudeQuick(() => 'k', { fetchFn: async (_u, i) => { if (i!.signal!.aborted) throw new Error('aborted'); return answer({})(); } })(q, stop.signal)).offline).toBeUndefined();
  });
});
