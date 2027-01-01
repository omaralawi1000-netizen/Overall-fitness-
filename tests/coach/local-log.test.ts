import { afterEach, describe, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import { readProposal } from '../../src/coach/actions';
import { newTalk, send } from '../../src/coach/send';
import { removeFoods } from '../../src/food/log';
import type { Engine } from '../../src/engine/engine';
import type { AnyRecord, FoodLog } from '../../src/engine/model';
import type { Op } from '../../src/engine/plan';
import { fresh, TZ, water } from '../engine/helpers';

// Monday 2 November 2026, 10:00
const TODAY = '2026-11-02', YESTERDAY = '2026-11-01';
const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));

const rec = (record: Record<string, unknown>) => ({ op: 'create', record }) as unknown as Op;
async function setup(o: { noKey?: boolean; seed?: Op[]; reply?: string } = {}) {
  const { e, c } = await fresh(); engines.push(e);
  if (o.seed) await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: o.seed });
  const talk = newTalk();
  let asked = 0;
  const say = async (text: string, lang: 'en' | 'da' = 'en') => {
    const before = asked;
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang, noKey: o.noKey, requestId: `r${c.now()}`,
      ask: async () => { asked++; return o.reply ? { reply: { say: o.reply, actions: [] }, usd: 0, ms: 0 } : { error: 'the Coach', usd: 0, ms: 0 }; } });
    c.tick(60_000);
    const shown = r.ok ? r.answer.shown : { text: '', did: [], offers: [] };
    return { ...shown, coach: asked > before, labels: shown.did.map((d) => d.label) };
  };
  const of = <K extends AnyRecord['kind']>(kind: K) => e.allRecords().filter((r): r is Extract<AnyRecord, { kind: K }> => r.kind === kind && !r.deleted);
  return { e, c, talk, say, of };
}
const weighed = (kg: number, day = YESTERDAY) => rec({ id: `bw.${day}`, kind: 'bodyweight', kg, day });

describe('plain logs the phone reads itself', () => {
  it.each([
    ['200 g skyr', 200], ['i had 200 grams of skyr', 200], ['skyr 200 gram', 200], ['log 200 g skyr please', 200], ['hey coach, can you log 200 g skyr?', 200],
    ['two hundred grams of skyr', 200], ['jeg har lige spist 200 g skyr', 200], ['kan du lige logge 250 gram hytteost tak', 250], ['fik lige to hundrede gram skyr her til morgen', 200], ['spiste 200 g skyr på vej hjem', 200], ['lunch was 200 g skyr', 200], ['1.000 g skyr', 1000], ['I’m eating 150 g cottage cheese', 150],
  ])('food: %s', async (text, grams) => {
    const { say, of } = await setup();
    const r = await say(text);
    expect(r.coach).toBe(false);
    expect(r.did).toHaveLength(1);
    expect(of('food')).toMatchObject([{ day: TODAY, grams, dataSource: 'reference', estimated: false }]);
    expect(r.labels[0]).toMatch(/kcal/);
  });

  it('a breakfast told to the Coach, cleared on Food, comes back whole with Undo', async () => {
    const { e, say, of } = await setup({ noKey: true });
    await say('60 g oats and 200 g skyr');
    const before = of('food');
    expect(before).toHaveLength(2);
    const { id, result } = e.run(removeFoods(before));
    expect((await result).status).toBe('saved');
    expect(of('food')).toHaveLength(0);
    expect((await e.undo(id)).status).toBe('saved');
    expect(of('food').map((f) => [f.id, f.nutrients.kcal]).sort()).toEqual(before.map((f) => [f.id, f.nutrients.kcal]).sort());
  });

  it('what is eaten after midnight is a snack, never the breakfast of the day that is over', async () => {
    const at = async (h: number, seed?: Op[]) => { const { c, say, of } = await setup({ noKey: true, seed }); c.set(Date.parse(`2026-11-03T0${h}:26:00+01:00`)); await say('200 g skyr'); return of('food').filter((f) => !f.id.startsWith('n')).map((f) => f.meal); };
    const old = Array.from({ length: 6 }, (_, i) => rec({ id: `n${i}`, kind: 'food', day: `2026-10-2${i}`, at: Date.parse(`2026-10-2${i}T00:20:00+01:00`), tz: TZ, name: 'Skyr', grams: 200, meal: 'breakfast', nutrients: { kcal: 126 }, dataSource: 'user', estimated: false }));
    expect([await at(0), await at(3), await at(0, old), await at(7)]).toEqual([['snack'], ['snack'], ['snack'], ['breakfast']]);
  });

  it.each([
    ['500 ml water', 500], ['en halv liter vand', 500], ['I drank half a liter of water', 500], ['to glas vand', 500], ['drak lige et glas vand', 250],
    ['vand 500 ml', 500], ['a bottle of water', 500], ['log 2 dl vand', 200], ['halvanden liter vand', 1500], ['1.500 ml vand', 1500], ['1,500 ml water', 1500], ['1,5 liter vand', 1500], ['drank a litre and a half of water', 1500], ['vand her til morgen en kvart liter', 250],
  ])('water: %s', async (text, ml) => {
    const { say, of } = await setup();
    expect((await say(text)).did).toHaveLength(1);
    expect(of('water')).toMatchObject([{ ml, day: TODAY }]);
    expect(of('food')).toEqual([]);
  });

  it.each([
    ['I weigh 94.4 kg', 94.4], ['jeg vejer 94,4', 94.4], ['vejede 94,2 i morges', 94.2], ['my weight is 94.1 this morning', 94.1], ['log my weight 94.4', 94.4],
    ['jeg vejer fireoghalvfems komma fire', 94.4], ['vægt 94,4 kg', 94.4], ['weighed myself just now ninety four point four kilos', 94.4], ['dagens vejning 94,1 kg', 94.1],
  ])('weight: %s', async (text, kg) => {
    const { say, of } = await setup({ seed: [weighed(94)] });
    expect((await say(text)).did).toHaveLength(1);
    expect(of('bodyweight').filter((r) => r.day === TODAY)).toMatchObject([{ kg }]);
  });

  it.each([
    ['wrestling 90 minutes', { type: 'wrestling', durationSec: 5400 }],
    ['jeg har været til brydning i halvanden time', { type: 'wrestling', durationSec: 5400 }],
    ['to timers brydning, 6 runder, hårdt', { type: 'wrestling', durationSec: 7200, rounds: 6, intensity: 2 }],
    ['ran 5 km in 28 min', { type: 'run', distanceM: 5000, durationSec: 1680 }],
    ['I swam 1,500 meters in 30 minutes', { type: 'swim', distanceM: 1500, durationSec: 1800 }],
    ['jeg har lige været ude og løbe 5 km', { type: 'run', distanceM: 5000 }],
    ['spillede badminton i en time og et kvarter efter skole', { type: 'other', name: 'Badminton', durationSec: 4500 }],
    ['fodbold i en time', { type: 'other', name: 'Fodbold', durationSec: 3600 }],
  ])('sport: %s', async (text, record) => {
    const { say, of } = await setup();
    const r = await say(text, /[æøå]|time|fodbold/iu.test(text) && !/minutes/.test(text) ? 'da' : 'en');
    expect(r.did, r.text).toHaveLength(1);
    expect(of('activity')).toMatchObject([{ ...record, day: TODAY }]);
  });

  it('"et par æg" is two, as an estimate', async () => {
    const { say, of, c } = await setup();
    await say('jeg spiste et par æg', 'da'); c.tick(3600_000); await say('a couple of eggs'); c.tick(3600_000); await say('halvandet æg', 'da');
    expect(of('food').map((f) => [f.portion.amount, f.estimated])).toEqual([[2, true], [2, true], [1.5, true]]);
  });

  it('the same food twice within minutes is asked about, not saved twice', async () => {
    const { say, of, c } = await setup();
    await say('200 g skyr');
    const again = await say('200 g skyr');
    expect(again).toMatchObject({ did: [], coach: false, text: expect.stringMatching(/a minute ago\. Again\?/) });
    expect(again.offers).toHaveLength(1);
    await say('yes');
    expect(of('food')).toHaveLength(2);
    await say('200 g skyr more'); c.tick(6 * 60_000); await say('200 g skyr');
    expect(of('food').map((f) => f.grams)).toEqual([200, 200, 200, 200]);
  });
  it.each([['200 g rice', '300 g rice', 'You logged 200 g rice a minute ago. Change it to 300 g?', 300], ['3 eggs', 'I had 4 eggs', 'You logged 3 eggs a minute ago. Change it to 4?', 220]])('another amount for the same plate is asked about: %s, then %s', async (one, two, question, grams) => {
    const { say, of, c } = await setup();
    await say(one);
    const again = await say(two);
    expect(again).toMatchObject({ did: [], coach: false, text: expect.stringContaining(question) });
    await say('yes');
    expect(of('food').map((f) => Math.round(f.grams!))).toEqual([grams]);
    // said as more, or a while later, it is another plate
    await say(`${two.replace('I had ', '')} more`); c.tick(11 * 60_000); await say(two);
    expect(of('food')).toHaveLength(3);
  });

  it.each([['I slept 7 hours', 420], ['7 hours of sleep', 420], ['only 5 hours of sleep last night', 300], ['slept 7.5 hours', 450], ['got 6 hours of sleep last night', 360], ['jeg sov 8 timer i nat', 480], ['slept from 23:30 to 7', 450], ['sov fra 11 til 7', 480], ['I slept seven and a half hours', 450]])('sleep: %s', async (text, minutes) => {
    const { say, of } = await setup();
    expect((await say(text)).coach).toBe(false);
    expect(of('healthDay')).toMatchObject([{ day: TODAY, sleepMin: minutes }]);
  });
  it.each(['I slept 1 hour', '7 hours', 'I need 8 hours of sleep', 'I should sleep 8 hours', 'I got 6 hours at work', 'did I sleep 7 hours?', 'slept badly, 5 hours maybe'])('not a night it is sure of: %s', async (text) => {
    const { say, of } = await setup();
    expect((await say(text)).coach).toBe(true);
    expect(of('healthDay')).toEqual([]);
  });

  it('puts it on the day that was named, and says so', async () => {
    const { say, of } = await setup();
    expect((await say('brydning 90 min i går', 'da')).labels).toEqual(['loggede brydning, 90 min · søn 1. nov.']);
    expect((await say('yesterday I had 200 g skyr')).labels[0]).toMatch(/Sun 1 Nov$/);
    await say('jeg drak en liter vand i går', 'da');
    expect([...of('activity'), ...of('food'), ...of('water')].map((r) => r.day)).toEqual([YESTERDAY, YESTERDAY, YESTERDAY]);
    expect(of('food')[0].meal).toBe('other');
  });

  it('reads several things in one sentence, all of them or none', async () => {
    const { say, of } = await setup();
    await say('i morges fik jeg 2 æg, 200 g skyr og en halv liter vand', 'da');
    expect(of('food').map((f) => [f.grams, f.meal])).toEqual([[110, 'breakfast'], [200, 'breakfast']]);
    expect(of('water')).toMatchObject([{ ml: 500 }]);
    await say('i går spiste jeg 2 æg og løb 5 km', 'da');
    expect(of('activity')).toMatchObject([{ type: 'run', day: YESTERDAY }]);
    const { coach, did } = await say('2 eggs and a thing');
    expect([coach, did.length]).toEqual([true, 0]);
    // yesterday for one part, nothing said for the other: which day is the second?
    expect((await say('I wrestled for an hour and ate 2 eggs yesterday')).did).toEqual([]);
    expect(of('food')).toHaveLength(3);
  });
});

describe('what it leaves alone', () => {
  it.each(['should I eat 200 g skyr', 'how much protein is in 200 g skyr?', '200 g skyr?', 'I will eat 200 g skyr', 'I want to weigh 90 kg', 'I didn’t eat 200 g skyr',
    'jeg spiste ikke 200 g skyr', 'hvis jeg spiser 200 g skyr', 'drink 500 ml water', 'my wife ate 200 g skyr', 'I had a bad day', 'jeg spiser 200 g skyr hver dag',
    'goal 90 kg', 'wrestling tomorrow', 'wrestling', 'brydning i morgen 90 min', '100 g cheese', 'I had pizza', '200 g oksekød', '2 skyr', '10000 ml water', '5000 g skyr', 'maybe 200 g skyr',
    'no, 250 g skyr', 'nej, 2 æg', 'actually 250 ml water', 'it was 500 ml water', '30 g protein', '200 g skyr last week', 'I weigh about 94', '100 kg bench', 'jeg har ondt i ryggen', 'start a diet',
    'I ate 200 g skyr or 300 g skyr', 'more than 500 ml water', 'I have to run 5 km', 'did I run 5 km yesterday', 'har jeg løbet 5 km i går', 'have I had 200 g skyr', 'I drank 500 ml water. I drank 1 litre of water in total today', 'I have wrestling practice for 90 minutes today', 'jeg har brydning i 90 minutter i dag', 'I ate 200 g skyr in total today', 'breakfast: 2 eggs and 200 g skyr for lunch', 'I swam 50 m', 'ate 2 eggs in 1998', 'move my bedtime to 22', 'brød med ost', '100 g brød', 'jeg har spist brød', 'to brød', 'to løb', 'et løb', 'jeg åd et brød', 'gik', 'en gåtur', '80 kg protein powder'])('%s', async (text) => {
    const { say, of } = await setup({ seed: [weighed(94)] });
    const r = await say(text);
    expect(r.did, r.text).toEqual([]);
    expect(r.offers, r.text).toEqual([]);
    expect(r.coach).toBe(true);
    expect([...of('food'), ...of('water'), ...of('activity')]).toEqual([]);
  });

  it('takes a bare amount as the answer to the Coach’s own question, not as a new log', async () => {
    const { say } = await setup({ reply: 'How much water have you had?' });
    await say('Am I drinking enough?');
    expect((await say('500 ml water')).coach).toBe(true);
    expect((await say('log 500 ml water')).did).toHaveLength(1);
  });

  it('never acts on a talk with somebody else’s text in it, or for a guest', async () => {
    const a = await setup();
    a.talk.untrusted = true;
    expect((await a.say('I ate 200 g skyr')).did).toEqual([]);
    const b = await setup();
    b.talk.guest = true;
    expect((await b.say('200 g skyr')).did).toEqual([]);
  });

  it('a model can’t use the phone’s own actions', async () => {
    for (const name of ['log_foods', 'log_set', 'move_planned']) expect(readProposal({ name, actionId: 'x', what: 'x', items: [], type: 'run', routineId: 'x' })).toHaveProperty('error');
    const { e, c } = await setup();
    const talk = newTalk();
    const r = await send(e, talk, 'log my run please, whatever it was', { now: c.now(), tz: TZ, lang: 'en', ask: async () => ({ reply: { say: 'Logged.', actions: [{ how: 'do', name: 'log_foods', items: [] }] }, usd: 0, ms: 0 }) });
    expect(r.ok && r.answer.shown.did).toEqual([]);
  });
});

describe('a number that looks wrong is asked about', () => {
  it('a weight far from the last one', async () => {
    const { say, of } = await setup({ seed: [weighed(94)] });
    for (const text of ['I weigh 49.4', 'my weight is 49.4 kg']) {
      const r = await say(text);
      expect(r.did).toEqual([]);
      expect(r.text).toMatch(/last weigh-in \(94 kg/);
      expect(r.offers).toHaveLength(1);
    }
    expect((await say('yes')).labels).toEqual(['logged 49.4 kg']);
    expect(of('bodyweight')).toHaveLength(2);
    await say('jeg vejer 60 kg', 'da');
    expect((await say('nej', 'da')).text).toBe('Okay, jeg lader det være.');
    expect((await say('ja', 'da')).did).toEqual([]);
  });

  it('a bare "94,4 kg"', async () => {
    const { say } = await setup({ seed: [weighed(94)] });
    const r = await say('94,4 kg', 'da');
    // the day after 94 it can be nothing else: saved, with Undo. Weeks later or further off it is asked
    expect(r.labels).toEqual(['loggede 94,4 kg']);
    expect((await say('97 kg', 'da')).text).toBe('Er 97 kg din vægt?');
    expect((await say('60 kg')).coach).toBe(true);
  });

  it('water for the whole day on top of what is already there', async () => {
    const { say, of } = await setup({ seed: [water('w1', 750, TODAY)] });
    const r = await say('2 liter vand i dag', 'da');
    expect(r.did).toEqual([]);
    expect(r.offers[0].proposal).toMatchObject({ name: 'log_water', ml: 1250 });
    await say('ja tak', 'da');
    expect(of('water').reduce((s, w) => s + w.ml, 0)).toBe(2000);
    expect((await say('2 liters of water in total')).text).toMatch(/already logged/);
  });

  it('an offer for the rest of the day is not added on top of a newer glass', async () => {
    for (const text of ['2 litres of water in total', 'log 2000 ml water today']) {
      const { e, say, of } = await setup({ seed: [water('w1', 500, TODAY)] });
      expect((await say(text)).offers[0].proposal).toMatchObject({ ml: 1500, had: 500 });
      await e.commit({ type: 'water.log', label: 'x', source: 'tap', ops: [water('w2', 250, TODAY)] });
      const r = await say('yes');
      expect([r.did.length, of('water').length]).toEqual([0, 2]);
      expect(r.text).toMatch(/changed since/);
    }
  });

  it('a practice the watch already has', async () => {
    const { say, of } = await setup({ seed: [rec({ id: 'hc', kind: 'activity', type: 'wrestling', day: YESTERDAY, startAt: Date.parse('2026-11-01T18:00:00+01:00'), durationSec: 5400, hcId: 'x' })] });
    const r = await say('wrestling 90 minutes yesterday');
    expect([r.did.length, r.coach]).toEqual([0, false]);
    expect(r.text).toMatch(/watch already has/);
    expect(of('activity')).toHaveLength(1);
  });

  it.each([['en', 'I ran 5 km', 'yes', 'no'], ['da', 'jeg løb 5 km', 'ja', 'nej']] as const)('another run than the one the watch has is asked about, never dropped (%s)', async (lang, text, yes, no) => {
    const seed = [rec({ id: 'hc', kind: 'activity', type: 'run', day: TODAY, startAt: Date.parse('2026-11-02T07:00:00+01:00'), durationSec: 1200, distanceM: 3000, hcId: 'x' })];
    const a = await setup({ seed });
    const r = await a.say(text, lang);
    expect([r.did.length, r.offers.length, r.coach]).toEqual([0, 1, false]);
    expect(r.text).toMatch(/Was yours another one\?$|Var din en anden\?$/);
    const y = await a.say(yes, lang);
    expect([y.did.length, y.coach]).toEqual([1, false]);
    expect(a.of('activity').map((x) => x.distanceM).sort()).toEqual([3000, 5000]);
    const b = await setup({ seed });
    await b.say(text, lang);
    expect((await b.say(no, lang)).did).toEqual([]);
    expect(b.of('activity')).toHaveLength(1);
  });

  it('a second run said on Monday and confirmed on Tuesday is on Monday, by the button or in words', async () => {
    const seed = [rec({ id: 'hc', kind: 'activity', type: 'run', day: TODAY, startAt: Date.parse('2026-11-02T07:00:00+01:00'), durationSec: 1200, distanceM: 3000, hcId: 'x' })];
    const { c, say, of } = await setup({ seed });
    const r = await say('I ran 5 km');
    expect(r.offers[0].proposal).toMatchObject({ name: 'log_activity', day: TODAY });
    c.tick(24 * 3600_000);
    expect((await say('yes')).did).toHaveLength(1);
    expect(of('activity').map((x) => x.day)).toEqual([TODAY, TODAY]);
  });

  it('a practice waiting for a food question keeps its day too', async () => {
    const { c, say, of } = await setup({ noKey: true });
    expect((await say('I ran 5 km and ate skyr')).did).toEqual([]);
    c.tick(24 * 3600_000);
    expect((await say('200 g')).did).toHaveLength(2);
    expect([of('activity')[0].day, of('food')[0].day]).toEqual([TODAY, TODAY]);
  });

  it.each(['I ran -5 km', 'I ran -30 minutes', 'jeg løb −5 km', '-500 ml water', '-200 g skyr'])('a minus is a slip, never the amount without it: %s', async (text) => {
    const { say, of } = await setup();
    expect((await say(text)).did).toEqual([]);
    expect([of('activity'), of('water'), of('food')]).toEqual([[], [], []]);
  });

  it.each([
    ['For breakfast I ate 2 eggs and had 200 g skyr', ['breakfast', 'breakfast']], ['This morning I drank 500 ml water and ate 2 eggs', ['breakfast']], ['This morning I ran 5 km and ate 2 eggs', ['breakfast']],
    ['til frokost spiste jeg 2 æg og fik 200 g skyr', ['lunch', 'lunch']], ['for breakfast I ate 2 eggs and had 200 g skyr for lunch', ['breakfast', 'lunch']],
    ['for breakfast I ate 2 eggs and had 200 g skyr just now', ['breakfast', 'dinner']],
    ['For breakfast I ate 2 eggs. I had 200 g skyr. For lunch I had 200 g skyr', ['breakfast', 'breakfast', 'lunch']],
    ['For breakfast I ate 2 eggs. For lunch I had 200 g skyr. I ate 1 banana', []],
    // breakfast or now? the Coach asks
    ['I ate 2 eggs for breakfast and had 200 g skyr', []], ['I ate 2 eggs and had 200 g skyr for breakfast', []],
  ])('the meal said first holds for what follows, at 18:00: %s', async (text, meals) => {
    const { c, say, of } = await setup();
    c.tick(8 * 3600_000);
    await say(text, /jeg/.test(text) ? 'da' : 'en');
    expect(of('food').map((f) => f.meal)).toEqual(meals);
  });

  it('football is not the yoga the watch has, and is the football it has, in either language', async () => {
    const yoga = { kind: 'activity', type: 'other', day: YESTERDAY, startAt: Date.parse('2026-11-01T18:00:00+01:00'), durationSec: 1800, hcId: 'x' };
    const a = await setup({ seed: [rec({ ...yoga, id: 'y', name: 'Yoga' })] });
    expect((await a.say('football 60 minutes yesterday')).did).toHaveLength(1);
    const b = await setup({ seed: [rec({ ...yoga, id: 'f', name: 'Football' })] });
    expect((await b.say('fodbold 60 minutter i går', 'da')).text).toMatch(/Dit ur har den allerede/);
  });
});

describe('undo in words', () => {
  it.each([['undo', 'en'], ['fortryd det sidste', 'da'], ['oops, undo that', 'en'], ['tag det tilbage', 'da'], ['tag lige den sidste logning tilbage', 'da'], ['roll back the most recent thing I logged', 'en']] as const)('%s takes the last message back, all of it', async (text, lang) => {
    const { say, of } = await setup();
    await say('200 g skyr');
    await say('I had 2 eggs and drank 500 ml water');
    expect(of('food')).toHaveLength(2);
    const r = await say(text, lang);
    expect(r.did).toHaveLength(2);
    expect([of('food').length, of('water').length]).toEqual([1, 0]);
    await say(text, lang);
    expect(of('food')).toEqual([]);
    expect((await say(text, lang)).text).toMatch(/nothing to undo|ikke noget at fortryde/);
  });

  it('takes back the thing that was named', async () => {
    const { say, of } = await setup();
    await say('200 g skyr'); await say('500 ml water'); await say('wrestling 90 minutes');
    expect((await say('fortryd vandet', 'da')).did).toHaveLength(1);
    expect((await say('undo the skyr')).did).toHaveLength(1);
    expect([of('food').length, of('water').length, of('activity').length]).toEqual([0, 0, 1]);
    expect((await say('delete the wrestling')).coach).toBe(true); // "delete" needs "that": it could mean the plan
    expect((await say('fortryd brydningen', 'da')).did).toHaveLength(1);
    expect((await say('undo the banana')).coach).toBe(true);
  });

  it('goes by the meal and the day that were said, not only the kind', async () => {
    const { say, of } = await setup();
    await say('2 eggs for breakfast'); await say('log 200 g skyr for dinner');
    expect((await say('undo breakfast')).did).toHaveLength(1);
    expect(of('food').map((f) => f.meal)).toEqual(['dinner']);
    await say('500 ml water yesterday'); await say('250 ml water');
    expect((await say('undo yesterday’s water')).did.length + of('water').filter((w) => w.day === TODAY).length).toBeGreaterThan(0);
    expect(of('water').filter((w) => w.day === TODAY)).toHaveLength(1);
    expect((await say('undo lunch')).did).toEqual([]);
  });

  it('takes away only the part that was named, and never “deletes” by undoing a correction', async () => {
    const { e, say, of } = await setup();
    await say('2 eggs and 200 g skyr');
    const r = await say('undo the skyr');
    expect([r.did.length, r.offers.length, of('food').length]).toEqual([1, 0, 1]);
    expect(r.text).toMatch(/deleted Skyr/);
    const id = of('food')[0].id;
    await e.commit({ type: 'coach.fix_food', label: 'x', source: 'coach', ops: [{ op: 'update', id, set: { grams: 100 } }] });
    expect((await say('delete the last food')).coach).toBe(false); expect(of('food')).toHaveLength(0);
  });

  it('“the water from lunch” never takes the lunch, and a polite delete is still a delete', async () => {
    const { e, say, of } = await setup();
    await say('200 g skyr for lunch'); await say('500 ml water');
    expect((await say('undo the water from lunch')).did).toEqual([]);
    expect([of('food').length, of('water').length]).toEqual([1, 1]);
    await e.commit({ type: 'coach.fix_food', label: 'x', source: 'coach', ops: [{ op: 'update', id: of('food')[0].id, set: { grams: 100 } }] });
    expect((await say('please delete the last meal')).coach).toBe(true);
  });

  it('leaves the answer to the Coach’s own “how much?” to the Coach', async () => {
    const { talk, say, of } = await setup();
    talk.askedAmount = true; talk.openPortion = { foods: ['skyr'], day: TODAY, mealDay: YESTERDAY };
    expect((await say('I ate 200 g skyr')).coach).toBe(true);
    expect(of('food')).toEqual([]);
  });

  it('asks first when the newest change was a tap, or not today', async () => {
    const { e, c, say, of } = await setup();
    await e.commit({ type: 'water.log', label: 'Logged 250 ml water', source: 'tap', ops: [water('t', 250, TODAY)] });
    const r = await say('undo');
    expect([r.did.length, r.offers.length]).toEqual([0, 1]);
    expect(r.text).toContain('Logged 250 ml water');
    expect(of('water')).toHaveLength(1);
    expect((await say('yes')).did).toHaveLength(1);
    expect(of('water')).toEqual([]);
    await say('200 g skyr');
    c.tick(86_400_000);
    expect((await say('undo')).offers).toHaveLength(1);
  });

  it('leaves something that changed since', async () => {
    const { e, say, of } = await setup();
    await say('200 g skyr');
    const id = of('food')[0].id;
    await e.commit({ type: 'coach.fix_food', label: 'x', source: 'system', ops: [{ op: 'update', id, set: { grams: 100 } }] });
    const r = await say('undo');
    expect(r.did).toEqual([]);
    expect(r.text).toMatch(/changed since/);
    expect(of('food')).toHaveLength(1);
  });
});

describe('after midnight, before the app’s day starts', () => {
  it('leaves "last night" to the Coach, and logs what has no day on the evening before', async () => {
    const { e, c, say, of } = await setup();
    await e.commit({ type: 's', label: 's', source: 'system', ops: [rec({ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} })] });
    c.set(Date.parse('2026-11-03T01:00:00+01:00'));
    expect((await say('I ran 20 minutes last night')).coach).toBe(true);
    await say('500 ml water');
    expect((await say('undo yesterday’s water')).did).toEqual([]);
    await say('200 g skyr');
    expect(of('food')).toMatchObject([{ day: TODAY }]);
    expect((await say('log 500 ml water yesterday')).text).toMatch(/Which date/);
    expect(of('water')).toHaveLength(1);
  });
});

describe('without a key', () => {
  it('asks which food, and the answer finishes the whole message', async () => {
    const { say, of } = await setup({ noKey: true });
    const r = await say('200 g cheese and 500 ml water');
    expect([r.coach, r.did.length]).toEqual([false, 0]);
    expect(r.text).toMatch(/Which “cheese”.*\n1\. .*\n2\. /);
    expect((await say('2')).did).toHaveLength(2);
    expect(of('food')).toMatchObject([{ grams: 200 }]);
    expect(of('water')).toMatchObject([{ ml: 500 }]);
    // the question is over: a bare number means nothing now
    expect((await say('2')).did).toEqual([]);
  });

  it('an answer completes its own meal only, and is checked like the rest', async () => {
    const { say, of } = await setup({ noKey: true, seed: [weighed(80)] });
    await say('I had 2 eggs for breakfast and I had cheese 200 g for lunch');
    await say('1');
    expect(of('food').map((f) => f.meal).sort()).toEqual(['breakfast', 'lunch']);
    await say('200 g cheese and I weigh 95 kg');
    const r = await say('1');
    expect(of('bodyweight')).toHaveLength(1);
    expect(r.did).toEqual([]);
  });

  it('two foods that can each be several things are asked about one after the other', async () => {
    const { say, of } = await setup({ noKey: true });
    expect((await say('100 g beef and 100 g cheese')).text).toMatch(/^Which “beef” was it\?/);
    const next = await say('1');
    expect(next.text).toMatch(/^Which “cheese” was it\?/);
    expect(of('food')).toEqual([]);
    await say('1');
    expect(of('food').map((f) => f.grams)).toEqual([100, 100]);
  });

  it('an answer the day after keeps the meal and the “about”', async () => {
    const { c, say, of } = await setup({ noKey: true });
    c.set(Date.parse('2026-11-02T18:30:00+01:00'));
    await say('I ate about 200 g cheese');
    c.set(Date.parse('2026-11-03T09:00:00+01:00'));
    await say('1');
    expect(of('food')).toMatchObject([{ day: TODAY, meal: 'dinner', estimated: true }]);
  });

  it('a number with a question mark is no answer', async () => {
    const { say, of } = await setup({ noKey: true });
    await say('jeg spiste skyr', 'da');
    await say('150?', 'da');
    expect(of('food')).toEqual([]);
  });

  it('asks how many grams, and tells what to say when it can’t', async () => {
    const { say, of } = await setup({ noKey: true });
    expect((await say('jeg spiste skyr', 'da')).text).toMatch(/hvor mange gram/);
    await say('200 g', 'da');
    expect(of('food')).toMatchObject([{ grams: 200 }]);
    expect((await say('10000 ml water')).text).toMatch(/looks wrong/);
    expect((await say('I weigh about 94')).text).toMatch(/exact number/);
    // a real question still needs the Coach
    for (const q of ['how is my training going?', 'I had a bad day', 'why am I tired']) expect((await say(q)).coach, q).toBe(true);
    // about food, with the food missing: asked for (OnePlus, 27 Dec)
    expect((await say('30 g protein')).text).toMatch(/^What food was it\?/);
  });
});

describe('the chat', () => {
  const chatOf = async (key: boolean) => {
    const { e, c } = await fresh(); engines.push(e);
    const map = new Map<string, string>();
    const kept: Kept = { get: (k, d) => (map.has(k) ? JSON.parse(map.get(k)!) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
    const chat = coachChat({ engine: () => e, kept, ask: async () => ({ error: 'the Coach', usd: 0, ms: 0 }), lang: () => 'en', tz: () => TZ, now: c.now, hasKey: () => key });
    const go = async (text: string) => { chat.mine(text); const r = await chat.answer(text); c.tick(60_000); if (!r.ok) throw Error(r.error); return r; };
    return { e, chat, go };
  };

  it('knows before it asks for a key what the phone can do', async () => {
    const { chat } = await chatOf(false);
    for (const t of ['200 g skyr', '100 g chicken', '500 ml water', 'wrestling 90 minutes', 'undo']) expect(chat.canAnswerLocally(t), t).toBe(true);
    for (const t of ['how am I doing?', 'how was my week', 'should I eat 200 g skyr']) expect(chat.canAnswerLocally(t), t).toBe(false);
    expect((await chatOf(true)).chat.canAnswerLocally('100 g cheese')).toBe(false);
  });

  it('an undo in words shows on the first answer, and Undo on it brings both back', async () => {
    const { e, chat, go } = await chatOf(true);
    const first = await go('200 g skyr');
    const undo = await go('undo');
    expect(undo.redraw).toContain(first.msg.id);
    expect(chat.msgs.find((m) => m.id === first.msg.id)!.a!.did[0].undone).toBe(true);
    expect(await chat.undo(undo.msg.id, undo.msg.a!.did[0].actionId)).toBe(true);
    expect(chat.msgs.find((m) => m.id === first.msg.id)!.a!.did[0].undone).toBeUndefined();
    expect(e.all('food').map((f: FoodLog) => f.grams)).toEqual([200]);
    expect(await chat.undo(first.msg.id, first.msg.a!.did[0].actionId)).toBe(true);
    expect(e.all('food')).toEqual([]);
  });
});
