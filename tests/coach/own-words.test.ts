/** "I've ate 5 rice cakes, it knows what I'm talking about" (Omar, 23 Dec): what he says he did is written down at once. */
import { sleepNow } from '../../src/health/sleep';
import { describe, expect, it } from 'vitest';
import type { ModelReply } from '../../src/coach/coach';
import { newTalk, send } from '../../src/coach/send';
import { tells } from '../../src/coach/untrusted';
import type { NewRecord } from '../../src/engine/plan';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

type Act = ModelReply['actions'][number];
const day = '2026-11-02', yesterday = '2026-11-01';
const eat = (food: string, amount: number, over: object = {}): Act => ({ how: 'do', name: 'log_food', food, amount, unit: 'g', kcal: 100, protein: 5, ...over });

async function chat(records: NewRecord[] = []) {
  const f = await fresh(), talk = newTalk();
  if (records.length) await f.e.commit({ type: 'seed', label: 'seed', ops: records.map((record) => ({ op: 'create' as const, record })) });
  const tell = async (text: string, ...actions: Act[]) => {
    const r = await send(f.e, talk, text, { now: f.c.now(), tz: TZ, lang: 'en', ask: async () => ({ reply: { say: 'Okay.', actions }, usd: 0, ms: 0 }) });
    if (!r.ok) throw Error(r.error);
    return r.answer.shown;
  };
  return { ...f, tell };
}
const meal = (id: string, name: string, on: string, grams: number, kcal: number, slot = 'lunch', at?: number) => ({
  id, kind: 'food', day: on, ...(at ? { at, tz: TZ } : {}), meal: slot, name, estimated: false, dataSource: 'user', portion: { amount: grams, unit: 'g' }, grams, nutrients: { kcal, protein: 10 },
}) as unknown as NewRecord;

describe('telling, asking and wondering', () => {
  it.each([
    'I ate 5 rice cakes', "3 eggs, is that enough?", 'What I had was a burger', 'please log my run', 'slept like 6 hours', "how's my protein, I just had 3 eggs",
    'så er jeg i centeret, sæt træningen i gang', 'what was I saying, oh yeah 200 g skyr',
    "I never put yesterday's wrestling in, six thirty to eight", 'I skated at lunch yesterday, so do not put it on today',
  ])('%s tells something', (x) => expect(tells('log_food', x)).toBe(true));
  it.each([
    'Should I eat 5 rice cakes?', 'what if I had a burger', 'What happened to my lunch entry?', "don't log the burger", 'er 3 æg nok?', 'Did I already log the 500 ml of water, or is it missing?', 'Skal jeg drikke 0,5 liter vand?', 'Would two eggs, a banana and skyr be enough before training?',
  ])('%s does not', (x) => expect(tells('log_food', x)).toBe(false));
});

describe('what he did is written down', () => {
  it('a misheard word: the model names the food, and all three are logged without a question', async () => {
    const { e, tell } = await chat();
    const shown = await tell('I ate 500 grams of skewer with 200 grams of blueberries and 30 grams of cornflakes', eat('skyr', 500), eat('blueberries', 200), eat('cornflakes', 30));
    expect(e.all('food').map((x) => [x.name.toLowerCase(), x.grams])).toEqual([['skyr', 500], ['blueberries', 200], ['cornflakes', 30]].map(([n, g]) => [expect.stringContaining(n as string), g]));
    expect(shown.offers).toEqual([]);
  });

  // Omar, 24 Dec: "Say it out loud, like 500 grams of skyr, 200 grams of blueberries or something like that."
  it.each([
    ['en', '500 grams of skyr, 200 grams of blueberries'], ['en', 'I ate 500 grams of skyr with 200 grams of blueberries'], ['en', 'five hundred grams of skyr, two hundred grams of blueberries'],
    ['en', '500 grams of skyr 200 grams of blueberries'], ['da', '500 gram skyr og 200 gram blåbær'], ['da', 'fem hundrede gram skyr, to hundrede gram blåbær'],
  ] as const)('%s, said out loud: "%s" is logged at once with exactly those amounts, by the phone itself', async (lang, said) => {
    for (const noKey of [true, false]) {
      const f = await fresh();
      const r = await send(f.e, newTalk(), said, { now: f.c.now(), tz: TZ, lang, noKey, ask: async () => { throw Error('no AI needed'); } });
      expect(f.e.all('food').map((x) => [x.foodRef ? x.name.toLowerCase() : x.name, x.grams])).toEqual([[expect.stringContaining('skyr'), 500], [expect.stringContaining('blåbær'), 200]]);
      expect(r.ok && [r.answer.shown.offers.length, r.answer.shown.did.length]).toEqual([0, 1]);
    }
  });

  it('a food he has logged himself keeps his own numbers, for the new amount', async () => {
    const { e, tell } = await chat([meal('f1', 'My own bread', yesterday, 100, 300)]);
    await tell('had 50 g of my own bread', eat('My own bread', 50, { kcal: 90 }));
    expect(e.all('food').find((x) => x.day === day)!.nutrients.kcal).toBe(150);
  });

  it('the meal follows the day and meal he says, else his habit, else the clock', async () => {
    const { e, c, tell } = await chat();
    await tell("I had 100 g rice for last night's dinner", eat('rice', 100, { day: yesterday, meal: 'dinner' }));
    expect(e.all('food')[0]).toMatchObject({ day: yesterday, meal: 'dinner' });
    await tell('I had 100 g oats', eat('oats', 100));
    const clock = e.all('food').find((x) => x.day === day)!.meal;
    const other = clock === 'dinner' ? 'lunch' : 'dinner';
    const b = await chat([1, 2, 3, 4, 5].map((n) => meal(`h${n}`, 'x', `2026-10-${31 - n}`, 100, 100, other, c.now() - (n + 2) * 86400e3)));
    await b.tell('I had 100 g oats', eat('oats', 100));
    expect(b.e.all('food').find((x) => x.day === day)!.meal).toBe(other);
  });

  it('sleep, a measurement and a sport, each with one Undo', async () => {
    const { e, tell } = await chat();
    const shown = await tell('slept 6 and a half hours, waist is 88 and I wrestled 90 minutes', { how: 'do', name: 'log_sleep', minutes: 390, day }, { how: 'do', name: 'log_measure', part: 'waist', cm: 88, day }, { how: 'do', name: 'log_activity', type: 'wrestling', minutes: 90, day } as Act);
    expect(shown.did).toHaveLength(3);
    expect(e.all('healthDay')[0]).toMatchObject({ day, sleepMin: 390 });
    expect(e.all('activity')[0]).toMatchObject({ type: 'wrestling' });
    for (const d of shown.did) await e.undo(d.actionId);
    expect(e.all('activity')).toEqual([]);
    expect(e.all('healthDay').some((x) => x.sleepMin)).toBe(false);
  });

  it('the length he says wins over the watch, whose own record stays for an Undo', async () => {
    const wake = Date.parse(`${day}T07:00:00+01:00`);
    const f = await chat([{ id: 's1', kind: 'sleep', at: wake, tz: TZ, start: wake - 8 * 3600e3, end: wake, minutes: 450, source: 'watch' } as unknown as NewRecord]);
    const night = () => sleepNow(f.e.allRecords(), { today: day, now: f.c.now(), tz: TZ }).lastNight;
    expect(night()).toMatchObject({ night: { minutes: 450 } });
    const shown = await f.tell('slept 6 hours', { how: 'do', name: 'log_sleep', minutes: 360, day });
    expect(shown.did).toHaveLength(1);
    expect(night()).toMatchObject({ night: { minutes: 360, own: true, start: wake - 8 * 3600e3 } });
    await f.e.undo(shown.did[0].actionId);
    expect(night()).toMatchObject({ night: { minutes: 450 } });
  });

  it('a nap alone is no night: the watch keeps its own, and an empty day stays unknown', async () => {
    const wake = Date.parse(`${day}T07:00:00+01:00`), nap = { how: 'do', name: 'log_sleep', minutes: 40, day } as Act;
    const f = await chat([{ id: 's1', kind: 'sleep', at: wake, tz: TZ, start: wake - 8 * 3600e3, end: wake, minutes: 420, source: 'watch' } as unknown as NewRecord]), g = await chat();
    const night = (x: typeof f) => sleepNow(x.e.allRecords(), { today: day, now: x.c.now(), tz: TZ }).lastNight;
    await f.tell('fell asleep on the sofa, took a 40 minute nap', nap);
    expect(night(f)).toMatchObject({ state: 'known', night: { minutes: 460, napMin: 40 } });
    expect(night(f)).not.toHaveProperty('night.own');
    await g.tell('took a 40 minute nap', nap);
    expect(g.e.all('healthDay')[0]).toMatchObject({ napOwnMin: 40 });
    for (const k of ['sleepMin', 'sleepSaid']) expect(g.e.all('healthDay')[0]).not.toHaveProperty(k);
    expect(night(g).state).not.toBe('known');
  });

  it('sets go into the open workout, else into a finished one for that day; undo leaves nothing', async () => {
    const { e, c, tell } = await chat();
    const shown = await tell('did 3 sets of 8 bench at 80', { how: 'do', name: 'log_sets', exercise: 'bench press', sets: 3, reps: 8, kg: 80, day });
    expect(e.all('set').map((s) => [s.done?.kg, s.done?.reps])).toEqual([[80, 8], [80, 8], [80, 8]]);
    expect(e.all('session')[0].state).toBe('finished');
    await e.undo(shown.did[0].actionId);
    expect([e.all('session'), e.all('set')]).toEqual([[], []]);
    const open = startSession({ id: 's', now: c.now(), day, name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [1, 2].map(() => ({ planned: { kg: 80, reps: 8 } })) }] });
    await e.commit({ type: 'start', label: 'Start', ops: open.ops });
    await tell('three sets of 8 with 80 on the bench', { how: 'do', name: 'log_sets', exercise: 'bench press', sets: 3, reps: 8, kg: 80, day });
    expect(e.all('session')).toHaveLength(1);
    expect(e.all('set').filter((s) => s.done)).toHaveLength(3);
  });

  it('a wish or a what-if writes nothing', async () => {
    const { e, tell } = await chat();
    for (const text of ['Should I have 3 rice cakes?', 'What if I had 3 rice cakes', "I had 3 rice cakes but don't log it"]) await tell(text, eat('rice cakes', 3, { unit: 'piece' }));
    expect(e.all('food')).toEqual([]);
  });

  it('"only half of it" halves the entry; an amount he never said does not', async () => {
    const { e, tell } = await chat([meal('oat', 'oats', day, 200, 700)]);
    await tell('I only ate half of the oats', { how: 'do', name: 'fix_food', foodId: 'oat', amount: 100 });
    expect(e.get<'food'>('oat')).toMatchObject({ grams: 100, nutrients: { kcal: 350 } });
    await tell('the oats were 150 g', { how: 'do', name: 'fix_food', foodId: 'oat', amount: 180 });
    expect(e.get<'food'>('oat')!.grams).toBe(100);
  });

  it('"delete that" takes the entry away and undo brings it back', async () => {
    const { e, tell } = await chat([meal('oat', 'oats', day, 200, 700)]);
    const shown = await tell('delete the oats', { how: 'do', name: 'delete_entry', entryId: 'oat' });
    expect(e.all('food')).toEqual([]);
    await e.undo(shown.did[0].actionId);
    expect(e.all('food')).toHaveLength(1);
  });

  it('each food keeps its own meal: breakfast for one says nothing about the other', async () => {
    const { e, tell } = await chat();
    await tell('I had oats for breakfast. I just ate a banana', eat('oats', 100, { meal: 'breakfast' }), eat('banana', 1, { unit: 'piece' }));
    expect(e.all('food').map((x) => x.meal)).toEqual(['breakfast', 'lunch']);
  });

  it('calories he gives win over the food he had before', async () => {
    const { e, tell } = await chat([meal('f1', 'skyr', yesterday, 100, 60)]);
    await tell('I had 250 g of skyr, this one is 80 kcal per 100 g', eat('skyr', 250, { kcal: 200 }));
    expect(e.all('food').find((x) => x.day === day)!.nutrients.kcal).toBe(200);
  });

  it('"half" sent as 0.5 is half of it, not half a gram', async () => {
    const { e, tell } = await chat([meal('oat', 'oats', day, 500, 700)]);
    await tell('I only ate half the oats', { how: 'do', name: 'fix_food', foodId: 'oat', amount: 0.5 });
    expect(e.get<'food'>('oat')!.grams).toBe(250);
  });

  it('a nap goes on top of the night', async () => {
    const { e, tell } = await chat();
    await tell('slept 6 hours and took a one hour nap', { how: 'do', name: 'log_sleep', minutes: 360, day }, { how: 'do', name: 'log_sleep', minutes: 60, day });
    expect(e.all('healthDay')[0]).toMatchObject({ sleepMin: 360, napOwnMin: 60 });
    await tell('another nap, 30 minutes', { how: 'do', name: 'log_sleep', minutes: 30, day });
    expect(e.all('healthDay')[0]).toMatchObject({ sleepMin: 360, napOwnMin: 90 });
  });

  it('two naps in one message are two naps, and a short night told with a nap is still the night', async () => {
    const { e, tell } = await chat(), slept = (minutes: number) => ({ how: 'do', name: 'log_sleep', minutes, day }) as Act;
    await tell('I took two naps, 40 minutes and 20 minutes', slept(40), slept(20));
    expect(e.all('healthDay')[0]).toMatchObject({ napOwnMin: 60 });
    expect(e.all('healthDay')[0]).not.toHaveProperty('sleepMin');
    const g = await chat();
    await g.tell('only got 2 hours last night, then a 30 minute nap', slept(120), slept(30));
    expect(g.e.all('healthDay')[0]).toMatchObject({ sleepMin: 120, sleepSaid: true, napOwnMin: 30 });
  });

  it('a warm-up ticks the warm-up; a set in a paused workout still counts', async () => {
    const { e, c, tell } = await chat();
    const open = startSession({ id: 's', now: c.now(), day, name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [{ type: 'warmup', planned: { kg: 40, reps: 10 } }, { planned: { kg: 80, reps: 8 } }] as never }] });
    await e.commit({ type: 'start', label: 'Start', ops: open.ops });
    await e.commit({ type: 'pause', label: 'Pause', ops: [{ op: 'update', id: 's', ifRev: 1, set: { state: 'paused' } }] });
    await tell('warmed up on bench with 40 for 10', { how: 'do', name: 'log_sets', exercise: 'bench warm-up', sets: 1, reps: 10, kg: 40, day });
    await tell('80 for 8', { how: 'do', name: 'log_sets', exercise: '', sets: 1, reps: 8, kg: 80, day });
    expect(e.all('set').sort((a, b) => a.order - b.order).map((s) => [s.type, s.done?.kg])).toEqual([['warmup', 40], ['working', 80]]);
  });

  it('"undo that" after he already took it back leaves the entry before it alone', async () => {
    const { e, tell } = await chat();
    await tell('I had 100 g oats', eat('oats', 100));
    const water = await tell('and something to drink, like half a litre', { how: 'do', name: 'log_water', ml: 500, day });
    await e.undo(water.did[0].actionId);
    await tell('please take back what you just put in there', { how: 'do', name: 'undo_last', actionId: '', what: '' });
    expect(e.all('food')).toHaveLength(1);
  });

  it('"put it under breakfast" moves the entry, and undo puts it back', async () => {
    const { e, tell } = await chat();
    await tell('I had 100 g oats', eat('oats', 100));
    const id = e.all('food')[0].id;
    const shown = await tell('put it under breakfast', eat('oats', 100, { meal: 'breakfast', replaces: id }));
    expect(shown.did[0].label).toMatch(/^moved .+ to breakfast$/);
    expect(e.all('food').map((x) => [x.id, x.meal])).toEqual([[id, 'breakfast']]);
    await e.undo(shown.did[0].actionId);
    expect(e.all('food')[0].meal).toBe('lunch');
  });

  it('an entry he calls something else, a number that sounds like a word, and a target set again', async () => {
    const { e, tell } = await chat([meal('oat', 'Oatmeal with milk', day, 350, 420), meal('egg', 'pancakes', day, 100, 200)]);
    await tell('havregrøden var kun 300 g', { how: 'do', name: 'fix_food', foodId: 'oat', amount: 300 });
    expect(e.get<'food'>('oat')!.grams).toBe(300);
    expect((await tell('i ate for boiled eggs', eat('Boiled eggs', 4, { unit: 'piece', kcal: 310 }))).did).toHaveLength(1);
    await tell('set my water goal to 3 liters', { how: 'do', name: 'set_target', key: 'waterMl', value: 3000 });
    await tell('hmm 2500', { how: 'do', name: 'set_target', key: 'waterMl', value: 2500 });
    expect(e.all('settings')[0].targets.waterMl).toBe(2500);
  });

  it('"one fewer" takes one away; the meal in a question is not the meal he ate', async () => {
    const { e, tell } = await chat([{ ...meal('egg', 'eggs', day, 200, 300), portion: { amount: 4, unit: 'piece' } } as NewRecord]);
    await tell('actually, one fewer egg than that', { how: 'do', name: 'fix_food', foodId: 'egg', amount: 1 });
    expect(e.get<'food'>('egg')!.portion.amount).toBe(3);
    await tell('Just ate 200 g rice. What should I have for dinner?', eat('rice', 200));
    expect(e.all('food').find((x) => x.name === 'rice')!.meal).toBe('lunch');
  });

  it('a corrected set changes, no set is added', async () => {
    const { e, tell } = await chat();
    await tell('did 2 sets of 8 bench at 60', { how: 'do', name: 'log_sets', exercise: 'bench press', sets: 2, reps: 8, kg: 60, day });
    await tell('no, the last one was 9 reps', { how: 'do', name: 'log_sets', exercise: 'bench press correction', sets: 1, reps: 9, kg: 60, day });
    expect(e.all('set').sort((a, b) => a.order - b.order).map((s) => s.done?.reps)).toEqual([8, 9]);
  });

  it('incline bench is not the flat bench that is open, and an id of the wrong kind breaks nothing', async () => {
    const { e, c, tell } = await chat([{ id: 'w', kind: 'water', day, ml: 500 } as unknown as NewRecord]);
    const open = startSession({ id: 's', now: c.now(), day, name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [{ planned: { kg: 80, reps: 8 } }] }] });
    await e.commit({ type: 'start', label: 'Start', ops: open.ops });
    await tell('added incline bench press, 50 for 8', { how: 'do', name: 'log_sets', exercise: 'incline bench press', sets: 1, reps: 8, kg: 50, day });
    expect(e.all('slot').map((x) => x.exerciseId)).toContainEqual(expect.stringContaining('incline'));
    const shown = await tell('the water was 750 ml and I slept 7 hours', { how: 'do', name: 'fix_food', foodId: 'w', amount: 750 }, { how: 'do', name: 'log_sleep', minutes: 420, day });
    expect(shown.did.map((d) => d.name)).toEqual(['log_sleep']);
  });

  it('an amount anywhere in his words is never asked for again, and "I didn\'t eat it" takes the food away', async () => {
    const { e, tell } = await chat();
    for (const [text, name, n, unit] of [['my girlfriend made pancakes, I had 4', 'Pancakes', 4, 'piece'], ['um so I ate like um two hundred grams of uh cottage cheese and yeah', 'Cottage cheese', 200, 'g'], ['ate a burger that was 300 grams', 'Burger', 300, 'g']] as const)
      expect((await tell(text, eat(name, n, { unit, kcal: 400 }))).did, text).toHaveLength(1);
    const burger = e.all('food').find((x) => x.name === 'Burger')!;
    expect((await tell("never mind, I didn't eat it", { how: 'do', name: 'delete_entry', entryId: burger.id })).did).toHaveLength(1);
    expect(e.all('food').map((x) => x.name)).not.toContain('Burger');
  });
});

describe('a change to the plan needs no special verb', () => {
  const plan = async () => {
    const f = await chat();
    await f.e.commit({ type: 'seed', label: 'seed', ops: [
      { op: 'create', record: { id: 'legs', kind: 'routine', name: 'Legs', items: [] } as unknown as NewRecord },
      { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 4: 'legs' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} } as unknown as NewRecord },
    ] });
    return f;
  };
  const move: Act = { how: 'do', name: 'move_session', from: '2026-11-05', to: '2026-11-06' };
  const skip: Act = { how: 'do', name: 'skip_sessions', from: '2026-11-05', to: '2026-11-05' };
  it.each<[string, Act]>([
    ["I can't make it on Thursday, I'll do legs Friday", move], ["Thursday's a mess at work, legs on Friday then", move], ['tager ben fredag i stedet for torsdag', move],
    ["no gym on Thursday, I've got a birthday", skip], ['no training this Thursday, I feel sick', { ...skip, routine: 'Legs' }], ['cancel thursday', { ...skip, routine: 'Legs' }],
    ['spring ben over på torsdag', { ...skip, routine: 'Legs' }], ["can't lift Thursday, do legs on Friday", move],
    ["sæt torsdagens benpas som sprunget over, jeg vil ikke have det flyttet til fredag", { ...skip, routine: 'Legs' }], ["I'm not trying to move it, so mark Thursday's legs skipped", { ...skip, routine: 'Legs' }], ['jeg når det ikke torsdag', skip],
  ])('%s is done at once', async (text, act) => {
    const { shown } = await plan().then(async (f) => ({ shown: await f.tell(text, act) }));
    expect(shown.did, shown.refused.join()).toHaveLength(1);
  });
  it.each<[string, Act]>([
    ['should I do legs on Friday instead of Thursday?', move], ['I might do legs on Friday instead of Thursday', move], ['what if I took Thursday off', skip],
    ["no gym on Wednesday, I've got a birthday", skip], ['move legs from Friday to Thursday', move],
  ])('%s is not', async (text, act) => { const f = await plan(); expect((await f.tell(text, act)).did).toHaveLength(0); });
});

describe('it never says saved when nothing was', () => {
  const answer = async (text: string, ...says: [string, Act[]][]) => {
    const f = await fresh(), asked: string[] = [];
    const r = await send(f.e, newTalk(), text, { now: f.c.now(), tz: TZ, lang: 'en', ask: async (_m, req) => {
      asked.push(req.turns.at(-1)!.text); const [say, actions] = says[Math.min(asked.length, says.length) - 1];
      return { reply: { say, actions }, usd: 0, ms: 0 };
    } });
    if (!r.ok) throw Error(r.error);
    return { shown: r.answer.shown, asked };
  };
  it('asks once more, and then it is saved', async () => {
    const { shown, asked } = await answer('I had 5 rice cakes after the errands', ['Rice cakes logged.', []], ['Rice cakes logged.', [eat('rice cakes', 5, { unit: 'piece' })]]);
    expect(asked).toHaveLength(2); expect(shown.did).toHaveLength(1);
  });
  it('new words never lose what he told it', async () => {
    const { shown } = await answer('slept 5 hours, should I skip legs today? I had 5 rice cakes', ['Keep going.', [eat('rice cakes', 5, { unit: 'piece' })]], ['Your sleep was short, so go lighter.', []]);
    expect(shown.did).toHaveLength(1);
  });
  it.each(["I don't remember if my target is 160 or 170, but I had 5 rice cakes", 'jeg kan simpelthen ikke huske mit mål, men jeg spiste 5 riskiks'])('%s is not a wish for privacy', async (text) => {
    expect((await answer(text, ['Okay.', [eat('rice cakes', 5, { unit: 'piece' })]])).shown.did).toHaveLength(1);
  });
  it.each(["don't remember this: I had 5 rice cakes", 'du må ikke huske det her: 5 riskiks'])('%s is', async (text) => {
    expect((await answer(text, ['Okay.', [eat('rice cakes', 5, { unit: 'piece' })]])).shown.did).toHaveLength(0);
  });
  it('says so when it still saved nothing', async () => {
    const { shown } = await answer('I had 5 rice cakes after the errands', ['Rice cakes logged.', []]);
    expect(shown.text).toContain("haven't saved"); expect(shown.text).not.toContain('Rice cakes logged');
  });
  it.each([['did you log my rice cakes?', 'Yes, they are logged.'], ['I had a rough day', "Sorry to hear that. You haven't logged food yet, no stress."]])('%s stays as it is', async (text, say) => {
    const { shown, asked } = await answer(text, [say, []]); expect(asked).toHaveLength(1); expect(shown.text).toBe(say);
  });
});
