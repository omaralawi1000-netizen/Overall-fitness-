/** "No, 250 ml" right after a log changes that entry. It never adds a second one (22 Dec: both Coaches added). */
import { describe, expect, it } from 'vitest';
import { newTalk, send, type Ask, type Talk } from '../../src/coach/send';
import { sentencesOf } from '../../src/coach/language';
import { offerLabel } from '../../src/coach/words';
import type { ModelReply } from '../../src/coach/coach';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

type Do = ModelReply['actions'][number];
const food = (name: string, amount: number, unit: 'g' | 'ml' | 'piece' | 'portion', kcal: number, protein = 5): Do => ({ how: 'do', name: 'log_food', food: name, amount, unit, kcal, protein });
const say = (text: string, actions: Do[] = []): ModelReply => ({ say: text, actions });

async function chat(lang: 'en' | 'da' = 'en') {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord }] });
  let talk: Talk = newTalk();
  let asked = 0;
  /** `model`: what the model answers. Without one the phone must answer by itself. */
  const tell = async (text: string, model?: ModelReply) => {
    const ask: Ask = async () => { asked++; return model ? { reply: model, usd: 0, ms: 0 } : { error: 'no key', usd: 0, ms: 0 }; };
    f.c.tick(60_000);
    const r = await send(f.e, talk, text, { ask, now: f.c.now(), tz: TZ, lang });
    return r.ok ? r.answer.shown : undefined;
  };
  const live = (kind: 'water' | 'bodyweight' | 'food') => f.e.all(kind) as unknown as { ml: number; kg: number; day: string; name: string; portion: { amount: number; unit: string }; nutrients: { kcal: number } }[];
  return { f, tell, asked: () => asked, reload: () => { talk = JSON.parse(JSON.stringify(talk)); }, talk: () => talk,
    ml: () => live('water').map((w) => w.ml), kg: () => live('bodyweight').map((w) => w.kg),
    foods: () => live('food').map((x) => `${x.portion.amount} ${x.portion.unit} ${x.name}: ${x.nutrients.kcal}`), days: (k: 'water' | 'bodyweight' | 'food') => live(k).map((x) => x.day) };
}
/** a food the phone's list doesn't have, so the model logs it; gives its id */
const blinis = async (c: Awaited<ReturnType<typeof chat>>) => { await c.tell('I ate 3 blinis', say('Logged.', [food('blinis', 3, 'piece', 240)])); return c.f.e.all('food').at(-1)!.id; };

describe('a correction changes the entry, on the phone and with no key', () => {
  for (const [first, then, ml] of [
    ['log 500 ml water', 'no, 250 ml', 250], ['log 500 ml water', 'No 250', 250], ['log 500 ml water', 'it was 250 ml', 250],
    ['log 500 ml water', 'actually 0.75 l', 750], ['log 500 ml water', '250 ml, not 500', 250], ['log 500 ml water', 'not 500, 250 ml', 250],
    ['log 500 ml water', 'no, that was 250 ml of water', 250], ['log 500 ml water', 'no, I had 250 ml', 250], ['log 500 ml water', 'sorry, two dl', 200],
    ['log 500 ml vand', 'nej, 250 ml', 250], ['log 500 ml vand', 'nej det var kun 2,5 dl', 250], ['log 500 ml vand', 'ikke 500, men 250 ml', 250],
  ] as const) it(`${first} → ${then}`, async () => {
    const c = await chat(/vand/.test(first) ? 'da' : 'en');
    await c.tell(first);
    const r = await c.tell(then);
    expect(c.ml()).toEqual([ml]);
    expect(r?.did).toHaveLength(1);
    expect(r?.text).toMatch(/(?:Undo|Fortryd)$/);
    expect(c.asked()).toBe(0);
  });

  it('a weigh-in, and a correction of the correction', async () => {
    const c = await chat();
    await c.tell('log 82.4 kg bodyweight');
    await c.tell('no, 93.4');
    expect(c.kg()).toEqual([93.4]);
    await c.tell('wait, 92,4 kg');
    expect(c.kg()).toEqual([92.4]);
    expect(c.asked()).toBe(0);
  });

  for (const [first, then, kg] of [
    ['I weigh 180 lb', ['no, 179', 'no, 178'], [81.2, 80.7]], ['I weigh 180 pounds', ['no, 179', 'wait, 81.5 kg', 'no, 81.2'], [81.2, 81.5, 81.2]],
  ] as const) it(`the unit stays through several corrections: ${[first, ...then].join(' → ')} (Codex, PR #199)`, async () => {
    const c = await chat();
    await c.tell(first);
    for (const [i, t] of then.entries()) { await c.tell(t); expect(c.kg()).toEqual([kg[i]]); }
    expect(c.asked()).toBe(0);
  });
  it('and glasses stay glasses: "two glasses of water", "no, 3", "no, 4"', async () => {
    const c = await chat();
    for (const t of ['two glasses of water', 'no, 3', 'no, 4']) await c.tell(t);
    expect(c.ml()).toEqual([1000]);
  });
  it.each([[['ran 3 miles', 'no, 4', 'no, 5'], 8047], [['ran 5 km', 'no, 6', 'no, 7'], 7000], [['swam 1500 meters', 'no, 2000'], 2000]] as const)('a distance keeps its unit: %j', async (said, m) => {
    const c = await chat();
    for (const t of said) await c.tell(t);
    expect((c.f.e.all('activity') as unknown as { distanceM: number }[]).map((a) => a.distanceM)).toEqual([m]);
  });

  it('food: "no, 2 blinis", "nej, 2", and the eaten figures follow', async () => {
    for (const then of ['no, 2 blinis', 'no, 2', 'nope, two of them', 'actually it was 2 blinis', 'nej, to']) {
      const c = await chat();
      await c.tell('I ate 3 blinis', say('Logged.', [food('blinis', 3, 'piece', 240)]));
      const r = await c.tell(then);
      expect(c.foods(), then).toEqual(['2 piece blinis: 160']);
      expect(r?.did[0].name).toBe('fix_food');
      expect(c.asked()).toBe(1);
    }
  });

  it('two foods in one message: the named one changes, the other stays', async () => {
    const c = await chat();
    await c.tell('log 3 blinis and 200 g oats', say('Logged.', [food('blinis', 3, 'piece', 240), food('oats', 200, 'g', 740, 26)]));
    await c.tell('no, 2 blinis');
    expect(c.foods()[0]).toBe('2 piece blinis: 160');
    expect(c.foods()).toHaveLength(2);
  });

  it('Undo brings the first amount back, and a kept talk still knows after the app was closed', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    c.reload();
    const r = await c.tell('no, 250 ml');
    expect(c.ml()).toEqual([250]);
    await c.f.e.undo(r!.did[0].actionId);
    expect(c.ml()).toEqual([500]);
  });

  it('only the newest entry changes, and what he changed himself since is what gets corrected', async () => {
    const c = await chat();
    await c.tell('log 300 ml water');
    await c.tell('log 500 ml water');
    await c.tell('no, 250 ml');
    expect(c.ml()).toEqual([300, 250]);
  });

  it('the day alone, or an entry for yesterday, can be corrected too', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    const r = await c.tell('no, that was yesterday');
    expect(c.days('water')).toEqual(['2026-11-01']);
    expect(c.ml()).toEqual([500]);
    expect(r?.did[0].label).toBe('changed water 500 ml → Sun 1 Nov');
    await c.tell('I ate 3 blinis yesterday', say('Logged.', [food('blinis', 3, 'piece', 240)]));
    await c.tell('no, 2 blinis');
    expect(c.foods()).toEqual(['2 piece blinis: 160']);
    expect(c.days('food')).toEqual(['2026-11-01']);
  });

  it('works after a web page was read in the talk: these are his own words', async () => {
    const c = await chat();
    c.talk().webRead = true;
    await c.tell('log 500 ml water');
    await c.tell('no, 250 ml');
    expect(c.ml()).toEqual([250]);
  });
});

describe('what is no correction is left alone', () => {
  it('one more is one more', async () => {
    for (const more of ['250 ml more', 'no, I also had 250 ml', 'actually another 250 ml', 'nej, 250 ml mere']) {
      const c = await chat();
      await c.tell('log 500 ml water');
      await c.tell(more, say('Logged.', [{ how: 'do', name: 'log_water', ml: 250 }]));
      expect(c.ml()[0], more).toBe(500);
      expect(c.f.e.all('water').some((w) => w.ml === 250 && w.rev > 1), more).toBe(false);
    }
  });
  it('a question, advice, "don\'t", another subject, or an entry he took back', async () => {
    for (const text of ['no?', 'should I have 250 ml?', "no, don't log it", 'no thanks', 'no, 3 sets of 8', 'no, 250 g rice']) {
      const c = await chat();
      await c.tell('log 500 ml water');
      await c.tell(text, say('What do you mean?'));
      expect(c.ml(), text).toEqual([500]);
      expect(c.asked(), text).toBe(1);
    }
    const c = await chat();
    const r = await c.tell('log 500 ml water');
    await c.f.e.undo(r!.did[0].actionId);
    await c.tell('no, 250 ml', say('Okay.'));
    expect(c.ml()).toEqual([]);
  });
  it('a chat in between ends it: "no, 250" is then about something else', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('what should I train today?', say('Your legs are due.'));
    await c.tell('no, 250', say('Okay.'));
    expect(c.ml()).toEqual([500]);
  });
  it('the same amount again saves nothing', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    const r = await c.tell('no, 500 ml');
    expect(r).toMatchObject({ did: [], text: 'It already says that.' });
  });
});

describe('anything longer goes to the model, which names the entry by its id', () => {
  it('the entry just saved changes at once', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    const id = c.f.e.all('water')[0].id;
    await c.tell('no I think it was closer to 250 ml', say('Fixed.', [{ how: 'do', name: 'fix_log', entryId: id, amount: 250 }]));
    expect(c.ml()).toEqual([250]);
    const f = await blinis(c);
    await c.tell('no wait, I gave one away so 2 blinis', say('Fixed.', [{ how: 'do', name: 'fix_food', foodId: f, amount: 2 }]));
    expect(c.foods()).toEqual(['2 piece blinis: 160']);
  });
  it('another food takes the place of the wrong one, in one change with one Undo', async () => {
    const c = await chat();
    await c.tell('I ate 150 g turkey mince stew', say('Logged.', [food('turkey mince stew', 150, 'g', 210, 25)]));
    const id = c.f.e.all('food')[0].id;
    const r = await c.tell('no, it was chicken mince stew, not turkey', say('Fixed.', [{ ...food('chicken mince stew', 150, 'g', 240, 30), replaces: id } as Do]));
    expect(c.foods()).toEqual(['150 g chicken mince stew: 240']);
    expect(r?.did[0].label).toMatch(/^changed turkey mince stew → chicken mince stew, 150 g/);
    await c.f.e.undo(r!.did[0].actionId);
    expect(c.foods()).toEqual(['150 g turkey mince stew: 210']);
  });
  it('a portion corrected to grams gets the new figures, never ×150; amount and food at once work the same way', async () => {
    const c = await chat();
    await c.tell('I ate 1 portion of moussaka', say('Logged.', [food('moussaka', 1, 'portion', 650, 30)]));
    const id = c.f.e.all('food')[0].id;
    await c.tell('no, 150 g', say('Fixed.', [{ ...food('moussaka', 150, 'g', 240, 11), replaces: id } as Do]));
    expect(c.foods()).toEqual(['150 g moussaka: 240']);
    const next = c.f.e.all('food')[0].id;
    await c.tell('nej, 200 g lasagne', say('Rettet.', [{ ...food('lasagne', 200, 'g', 300, 15), replaces: next } as Do]));
    expect(c.foods()).toHaveLength(1);
    expect(c.foods()[0]).toMatch(/^200 g lasagne/);
  });
  it('"no, 2 blinis and a toast" changes the blinis and adds the toast', async () => {
    const c = await chat();
    const id = await blinis(c);
    await c.tell('no, 2 blinis and 1 toast', say('Done.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }, food('toast', 1, 'piece', 90)]));
    expect(c.foods()).toEqual(['2 piece blinis: 160', '1 piece toast: 90']);
  });
  it('messages later, or logged by hand: he names the old amount, so it is that one and it is done at once', async () => {
    const c = await chat();
    await c.f.e.commit({ type: 'water.log', label: 'by hand', ops: [{ op: 'create', record: { id: 'w1', kind: 'water', day: '2026-11-02', ml: 500 } as NewRecord }, { op: 'create', record: { id: 'w2', kind: 'water', day: '2026-11-02', ml: 300 } as NewRecord }] });
    await c.tell('how is my week?', say('Fine.'));
    const r = await c.tell('the 500 ml was really 250 ml', say('Fixed.', [{ how: 'do', name: 'fix_log', entryId: 'w1', amount: 250 }]));
    expect(r?.did.map((o) => o.label)).toEqual(['changed water 500 → 250 ml']);
    expect(c.ml()).toEqual([250, 300]);
  });
  it('a model that logs again instead never counts it twice unseen', async () => {
    const c = await chat();
    await blinis(c);
    const r = await c.tell('no wait, I gave one away so 2 blinis', say('Logged 2 blinis.', [food('blinis', 2, 'piece', 150)]));
    expect(c.foods()).toEqual(['3 piece blinis: 240']);
    expect(r?.offers).toHaveLength(1);
    expect(r?.text).toMatch(/haven't changed anything yet/);
  });
  it('an amount he never said, or the wrong entry, changes nothing', async () => {
    const c = await chat();
    const id = await blinis(c);
    await c.tell('no, that is wrong', say('Fixed.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }]));
    expect(c.foods()).toEqual(['3 piece blinis: 240']);
    await c.tell('log 1 toast', say('Logged.', [food('toast', 1, 'piece', 90)]));
    await c.tell('no, the toast was really 2 for me', say('Fixed.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }]));
    expect(c.foods()).toEqual(['3 piece blinis: 240', '1 piece toast: 90']);
  });
});

/** each of these came back as a button in the live run of 22 December (exam/brains/corrections-live.test.ts), though he had plainly said it */
describe('said plainly, so it is done at once with Undo, no button', () => {
  const fix = (entryId: string, amount: number): Do => ({ how: 'do', name: 'fix_log', entryId, amount });
  it('one more glass, or one more piece, of what was just logged', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('actually add 250 ml more, I had a second glass', say('Added.', [{ how: 'do', name: 'log_water', ml: 250 }]));
    expect(c.ml()).toEqual([500, 250]);
    await blinis(c);
    await c.tell('I had one more of them', say('Added.', [food('blinis', 1, 'piece', 80)]));
    expect(c.foods()).toEqual(['3 piece blinis: 240', '1 piece blinis: 80']);
  });
  it('a Danish plural is the same food: 3 forårsruller, then en forårsrulle', async () => {
    const c = await chat('da');
    await c.tell('jeg spiste 3 forårsruller', say('Logget.', [food('forårsruller', 3, 'piece', 360)]));
    await c.tell('og en mere, min bror gav mig sin', say('Logget.', [food('forårsrulle', 1, 'piece', 120)]));
    expect(c.foods()).toEqual(['3 piece forårsruller: 360', '1 piece forårsrulle: 120']);
  });
  it('the only water, weigh-in or food his words can mean, messages later or logged by hand', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('how is my week?', say('Fine.'));
    await c.tell('the water I logged was really 250 ml', say('Fixed.', [fix(c.f.e.all('water')[0].id, 250)]));
    expect(c.ml()).toEqual([250]);
    const id = await blinis(c);
    await c.tell('how is my week?', say('Fine.'));
    await c.tell('the blinis I logged were 2, not 3', say('Fixed.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 2 }]));
    expect(c.foods()).toEqual(['2 piece blinis: 160']);
  });
  it('a weighed amount in place of the guess just logged', async () => {
    const c = await chat();
    await c.tell('I ate one portion of moussaka', say('Logged.', [food('moussaka', 1, 'portion', 450)]));
    await c.tell('I weighed it now, it was only 150 g', say('Changed.', [{ ...food('moussaka', 150, 'g', 225), replaces: c.f.e.all('food')[0].id } as Do]));
    expect(c.foods()).toEqual(['150 g moussaka: 225']);
  });
  for (const text of ['was the water 250 ml?', 'should I change the water to 250 ml?', "don't change the water to 250 ml", 'I drank 250 ml water', 'what if the water was 250 ml']) it(`but not "${text}"`, async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('how is my week?', say('Fine.'));
    await c.tell(text, say('Okay.', [fix(c.f.e.all('water')[0].id, 250)]));
    expect(c.ml()[0]).toBe(500);
  });
});

describe('a correction that goes on to ask something is still a correction (live, 22 December)', () => {
  const portion = async (text: string, words = 'Changed.') => {
    const c = await chat();
    await c.tell('I ate one portion of moussaka', say('Logged.', [food('moussaka', 1, 'portion', 450, 25)]));
    const r = await c.tell(text, say(words, [{ ...food('moussaka', 150, 'g', 225, 12), replaces: c.f.e.all('food')[0].id } as Do]));
    return { foods: c.foods(), offers: r!.offers.length, text: r!.text };
  };
  it.each(['I weighed it now, it was only 150 g. how much protein do I have left today?', 'it was only 150 g. So what should I eat tonight?',
    'I weighed it, it was only 150 g.\nHow many calories is that?'])('done at once: %s', async (text) =>
    expect(await portion(text)).toMatchObject({ foods: ['150 g moussaka: 225'], offers: 0 }));
  it.each(['it was only 150 g. Is that right?', 'was it only 150 g? how much protein would that be?', 'what if it was only 150 g?', 'it was only 150 g, or what?'])('still in doubt, so a button: %s', async (text) =>
    expect(await portion(text)).toMatchObject({ foods: ['1 portion moussaka: 450'], offers: 1 }));
  it('and while it waits on the button, no count as if it had happened', async () => {
    expect((await portion('it was only 150 g. Is that right?', 'That leaves about 158 g of protein for today. Aim for a big dinner.')).text).toMatch(/^Aim for a big dinner/);
  });
});

describe('found by the outside review of 22 December', () => {
  const at = (entryId: string, amount: number): Do => ({ how: 'do', name: 'fix_log', entryId, amount });
  it('"please" corrects nothing: a new glass is added', async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('250 ml water, please');
    expect(c.ml()).toEqual([500, 250]);
    await c.tell('no, 300 ml please');
    expect(c.ml()).toEqual([500, 300]);
  });
  it('oat milk is another food than milk: the Coach replaces it', async () => {
    const c = await chat();
    await c.tell('I drank 200 ml milk');
    const milk = c.foods();
    await c.tell('No, 150 ml of oat milk', say('Which milk do you mean?'));
    expect([c.asked(), c.foods()]).toEqual([1, milk]);
  });
  it('"no, 250 ml" after milk and water fits both: a button, no guess', async () => {
    const c = await chat();
    await c.tell('200 ml milk and 500 ml water');
    expect([c.f.e.all('food').length, c.ml()]).toEqual([1, [500]]);
    const r = await c.tell('No, 250 ml', say('Fixed.', [at(c.f.e.all('water')[0].id, 250)]));
    expect(c.ml()).toEqual([500]);
    expect(r?.offers.map((o) => o.label)).toEqual(['changed water 500 → 250 ml']);
  });
  it('the food he says it was not is replaced, not left as it is', async () => {
    const c = await chat();
    await c.tell('I had 250 ml oat milk', say('Logged.', [food('oat milk', 250, 'ml', 110)]));
    await c.tell('No, 250 ml milk, not oat milk', say('Changed.', [{ ...food('milk', 250, 'ml', 120), replaces: c.f.e.all('food')[0].id } as Do]));
    expect(c.foods()).toHaveLength(1);
    expect(c.foods()[0]).toMatch(/^250 ml milk/);
  });
  it('"one more" after two foods shows a button; naming the eggs does not', async () => {
    const c = await chat();
    await c.tell('I ate 3 eggs and 2 bananas');
    const [egg] = c.f.e.all('food');
    const r = await c.tell('one more', say('Okay.', [{ how: 'do', name: 'fix_food', foodId: egg.id, amount: 4 }]));
    expect([c.f.e.all('food').map((x) => x.portion.amount), r?.offers.length]).toEqual([[3, 2], 1]);
    const d = await chat();
    await d.tell('I ate 3 eggs and 2 bananas');
    await d.tell('make the eggs one more', say('Okay.', [{ how: 'do', name: 'fix_food', foodId: d.f.e.all('food')[0].id, amount: 4 }]));
    expect(d.f.e.all('food').map((x) => x.portion.amount)).toEqual([4, 2]);
  });
  it('"1,000 g" and "1.500 ml" are a thousand and more, never 1', async () => {
    const c = await chat();
    await c.tell('I ate 800 g skyr');
    await c.tell('no, 1,000 g of skyr');
    await c.tell('no, 1.200 g');
    expect(c.f.e.all('food').map((x) => x.portion.amount)).toEqual([1200]);
    await c.tell('log 500 ml water');
    await c.tell('no, 1,000 ml');
    await c.tell('no, 1.500 ml');
    await c.tell('no, 1,2 l');
    expect(c.ml()).toEqual([1200]);
  });
  it('"not the apple, one banana" leaves the bananas to the Coach', async () => {
    const c = await chat();
    await c.tell('I ate 2 bananas and an apple');
    await c.tell('Not the apple, make it one banana instead', say('Which banana do you mean?'));
    expect([c.asked(), c.f.e.all('food').map((x) => x.portion.amount)]).toEqual([1, [2, 1]]);
  });
  it('the water he had with a sandwich, and litres in words', async () => {
    const c = await chat();
    await c.tell('I ate a blini', say('Logged.', [food('blini', 1, 'piece', 80)]));
    await c.tell('log 1 litre water');
    await c.tell('Change the water I had with my blini to 300 ml', say('Changed.', [at(c.f.e.all('water')[0].id, 300)]));
    expect(c.ml()).toEqual([300]);
    await c.tell('how is my week?', say('Fine.'));
    await c.tell('Change my water entry to two litres', say('Changed.', [at(c.f.e.all('water')[0].id, 2000)]));
    expect(c.ml()).toEqual([2000]);
  });
  it("yesterday's water never changes today's", async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell('how is my week?', say('Fine.'));
    await c.tell("change yesterday's water to 250 ml", say('Changed.', [at(c.f.e.all('water')[0].id, 250)]));
    expect(c.ml()).toEqual([500]);
  });
  it('the food put in place of a wrong one keeps its meal and day', async () => {
    const c = await chat();
    await c.tell('Yesterday at lunch I had 100 g of blinis', say('Logged.', [food('blinis', 100, 'g', 200)]));
    await c.tell('No, it was 100 g of toast', say('Changed.', [{ ...food('toast', 100, 'g', 250), replaces: c.f.e.all('food')[0].id } as Do]));
    expect(c.f.e.all('food').map((x) => [x.name, x.day, x.meal])).toEqual([['toast', '2026-11-01', 'lunch']]);
  });
  it('a weigh-in corrected in pounds', async () => {
    const c = await chat();
    await c.tell('log 82.4 kg bodyweight');
    await c.tell('how is my week?', say('Fine.'));
    await c.tell("change today's weigh-in to 176 lb", say('Changed.', [at(c.f.e.all('bodyweight')[0].id, 79.8)]));
    expect(c.kg()).toEqual([79.8]);
  });
});

describe('found by Sonnet in the live run of 22 December', () => {
  it('"one more" as the same entry made bigger', async () => {
    const c = await chat('da');
    await c.tell('jeg spiste 3 forårsruller', say('Logget.', [food('forårsruller', 3, 'piece', 360)]));
    const id = c.f.e.all('food')[0].id;
    await c.tell('og en mere, min bror gav mig sin', say('Så er det 4.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 4 }]));
    expect(c.foods()).toEqual(['4 piece forårsruller: 480']);
    await c.tell('en mere', say('Så er det 7.', [{ how: 'do', name: 'fix_food', foodId: id, amount: 7 }]));
    expect(c.foods()).toEqual(['4 piece forårsruller: 480']);
  });
  it('a change that waits on its button is never counted as done in the text, nor on the button', async () => {
    const c = await chat('da');
    await c.tell('jeg spiste 2 pandekager', say('Logget.', [food('pandekager', 2, 'piece', 300)]));
    await c.tell('jeg spiste 3 forårsruller', say('Logget.', [food('forårsruller', 3, 'piece', 360)]));
    await c.tell('hvordan går ugen?', say('Fint.'));
    const r = await c.tell('skulle det være fire?', say('Så er det 4 forårsruller: ca. 480 kcal og 12 g protein. Du har stadig ca. 2.200 kcal tilbage i dag. Ris er en god kulhydratkilde før brydning.', [{ how: 'do', name: 'fix_food', foodId: c.f.e.all('food').find((x) => x.name === 'forårsruller')!.id, amount: 4 }]));
    expect(c.foods()).toEqual(['2 piece pandekager: 300', '3 piece forårsruller: 360']);
    expect(r?.text).toBe('Ris er en god kulhydratkilde før brydning. Jeg har ikke ændret noget endnu. Tryk på knappen nedenfor, hvis du vil have det.');
    expect(offerLabel(r!.offers[0].label, 'da')).toBe('Ret forårsruller 3 → 4 stk.');
  });
});

describe('a short form such as "pr." never cuts a sentence in half (repeat run, 22 December)', () => {
  const rolls = (text: string) => say(text, [food('forårsruller', 3, 'piece', 345)]);
  it.each([
    ['Jeg har logget forårsrullerne og flyttet din træning (ca. 115 kcal pr. stk., afhænger af størrelsen). Var de små eller store, så justerer jeg det.', 'Var de små eller store, så justerer jeg det.'],
    ['Jeg har flyttet din træning til kl. 18. Var de små eller store?', 'Var de små eller store?'],
    ['Jeg har flyttet din træning, maks. 45 min. i alt. Var de små eller store?', 'Var de små eller store?'],
    // the short form really is the last word here: the claim still goes, the rest stays
    ['Jeg har flyttet din træning til 45 min. Var de små eller store?', 'Var de små eller store?'],
    ['Jeg har flyttet din træning og logget 3 stk. Var de små eller store?', 'Var de små eller store?'],
  ])('%s', async (text, left) => {
    const c = await chat('da');
    const r = await c.tell('jeg spiste 3 forårsruller', rolls(text));
    expect(c.foods()).toEqual(['3 piece forårsruller: 345']);
    expect(r?.text.split('\n')[0]).toBe(left);
  });
  it('splits where a sentence ends, and only there', () => {
    expect(sentencesOf('Det er ca. 115 kcal pr. stk., inkl. sauce. Hvil 3 min. Tag f.eks. Skyr den 22. december.\nNice! that counts. New PR. Done')).toEqual(
      ['Det er ca. 115 kcal pr. stk., inkl. sauce.', 'Hvil 3 min.', 'Tag f.eks. Skyr den 22. december.', 'Nice!', 'that counts.', 'New PR.', 'Done']);
  });
  it('a half-written answer shows no sentence that stops at a short form', () => {
    expect(sentencesOf('Fint. Det er ca. 115 kcal pr.', false)).toEqual(['Fint.']);
    expect(sentencesOf('Fint. Det er 3 stk.', false)).toEqual(['Fint.']);
    expect(sentencesOf('Fint. Det er nok.', false)).toEqual(['Fint.', 'Det er nok.']);
    expect(sentencesOf('Fint. Det er nok. ', false)).toHaveLength(2);
  });
});

/** wordings that broke the 13 December attempt (aven2/coach-slips-2026-12-13): the phone must leave each to the model */
describe('the phone never answers these itself', () => {
  for (const text of ['Wait, 250 ml more', 'Wait, add 250 ml for my second glass', 'Actually, add 250 ml to that', 'Wait, I forgot my second glass of water, 250 ml',
    'Actually, the 250 ml glass at lunch was 300 ml', 'No, the first glass was 300 ml', 'I had coffee with no sugar', 'Actually, log the 250 ml I had at lunch too',
    'Actually I ate 2 bars, with 2 g of sugar per bar.', 'No, it was one egg, and I just drank 250 ml of water']) it(text, async () => {
    const c = await chat();
    await c.tell('log 500 ml water');
    await c.tell(text, say('Which one do you mean?'));
    expect(c.asked()).toBe(1);
    expect(c.ml()).toEqual([500]);
  });
  it.each([['log 500 ml water', 'no, -250 ml', { name: 'fix_log', amount: 250 }], ['log 82.4 kg bodyweight', 'no, -81 kg', { name: 'fix_log', amount: 81 }], ['I ate 100 g oats', 'nej, −80 g', { name: 'fix_food', amount: 80 }]] as const)('a minus is never read as a plain amount: %s, %s (Codex, PR #199)', async (first, then, fix) => {
    const c = await chat();
    await c.tell(first);
    const rev = () => ['water', 'bodyweight', 'food'].flatMap((k) => c.f.e.all(k as 'water')).map((r) => [r.id, r.rev]);
    const [[id]] = rev(), was = rev();
    const r = await c.tell(then, say('Changed.', [{ how: 'do', ...fix, ...(fix.name === 'fix_food' ? { foodId: id } : { entryId: id }) } as Do]));
    expect(c.asked()).toBe(1);
    expect(r?.did).toEqual([]);
    expect(rev()).toEqual(was);
  });
  it('another food, the same words in another order, or an answer to a question', async () => {
    const c = await chat();
    await c.tell('I drank 250 ml chocolate milk');
    await c.tell('Wait, 20 g milk chocolate', say('Okay.'));
    await c.tell('I ate 50 g oats and some yogurt', say('Logged the oats. How much yogurt?', [food('oats', 50, 'g', 190)]));
    await c.tell('Actually, 150 g', say('Okay.'));
    expect(c.f.e.all('food').map((x) => x.portion.amount)).toEqual([250, 50]);
  });
});

describe('what the phone logged itself is corrected on the phone too (no AI in any of these)', () => {
  for (const [lang, first, then, left] of [
    ['en', 'I ate 3 eggs', ['no, 2 eggs'], ['2 portion 151']], ['da', '3 æg', ['nej, to'], ['2 portion 151']],
    ['en', '200 g skyr and 2 eggs', ['no, 3 eggs'], ['200 g 140', '3 portion 226']], ['da', '200 g skyr', ['nej, 150 g'], ['150 g 105']],
    ['da', 'et glas mælk', ['nej, to glas'], ['2 portion 198']], ['en', '2 cups of coffee', ['no, 3 cups', 'no, one'], ['1 portion 2']],
    ['da', '2 skiver rugbrød', ['nej, 3 skiver'], ['3 portion 284']], ['en', '1 dl oats', ['no, 2 dl', 'no, 40 g'], ['1 portion 146']],
    ['en', '500 ml water and 200 g skyr', ['no, 250 ml water'], ['200 g 140', '250 ml']],
    ['en', 'two glasses of water', ['no, 3'], ['750 ml']],
  ] as const) it(`${first} → ${then.join(' → ')}`, async () => {
    const c = await chat(lang);
    await c.tell(first);
    for (const t of then) await c.tell(t);
    expect([...c.f.e.all('food').map((x) => `${x.portion.amount} ${x.portion.unit} ${x.nutrients.kcal}`), ...c.ml().map((x) => `${x} ml`)]).toEqual(left);
    expect(c.asked()).toBe(0);
  });
  it('a practice: its length, distance, day, effort and which sport it was; the rest stays', async () => {
    const now = (c: Awaited<ReturnType<typeof chat>>) => c.f.e.all('activity').map((a) => [a.name ?? a.type, a.durationSec && a.durationSec / 60, a.distanceM, a.intensity, a.day]);
    const c = await chat();
    await c.tell('wrestling 90 minutes');
    const r = await c.tell('no, 60 minutes');
    expect(r?.did[0].label).toBe('changed wrestling, 60 min (was 90 min)');
    await c.tell('no, it was yesterday');
    await c.tell('no, it was hard');
    await c.tell('no, 45');
    expect(now(c)).toEqual([['wrestling', 45, undefined, 2, '2026-11-01']]);
    await c.tell('nope, it was football');
    expect(now(c)).toEqual([['Football', 45, undefined, 2, '2026-11-01']]);
    const d = await chat('da');
    await d.tell('løb 5 km på 28 min');
    await d.tell('nej, 4 km');
    await d.tell('nej det var 30 min');
    expect(now(d)).toEqual([['run', 30, 4000, undefined, '2026-11-02']]);
    expect(c.asked() + d.asked()).toBe(0);
  });
  it('a longer one goes to the model, which finds the practice by its id on the fact sheet', async () => {
    const c = await chat();
    await c.tell('wrestling 90 minutes');
    const id = c.f.e.all('activity')[0].id;
    await c.tell('no I think it was closer to an hour', say('Fixed.', [{ how: 'do', name: 'fix_log', entryId: id, amount: 60 }]));
    expect(c.f.e.all('activity')[0].durationSec).toBe(3600);
    expect(c.asked()).toBe(1);
  });
});

describe('a food said for an earlier day lands on that day and meal, in Danish as in English', () => {
  for (const [text, name, day, meal] of [
    ["log yesterday's breakfast, 2 eggs", 'eggs', '2026-11-01', 'breakfast'], ['log to æg til morgenmad i går', 'æg', '2026-11-01', 'breakfast'],
    ['log 2 æg til frokost i forgårs', 'æg', '2026-10-31', 'lunch'], ['jeg spiste to æg til morgenmad i lørdags', 'æg', '2026-10-31', 'breakfast'],
    ['log 2 æg til aftensmad i mandags', 'æg', '2026-10-26', 'dinner'], ['i går spiste jeg 2 æg til morgenmad', 'æg', '2026-11-01', 'breakfast'],
  ] as const) it(text, async () => {
    const c = await chat(/æg/.test(text) ? 'da' : 'en');
    await c.tell(text, say('Logget.', [food(name, 2, 'piece', 160)]));
    expect(c.f.e.all('food').map((x) => [x.day, x.meal])).toEqual([[day, meal]]);
  });
});
