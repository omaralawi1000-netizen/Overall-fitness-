// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

/**
 * Omar, 29 Dec: "I want the AI to understand what I'm saying even though I'm just yapping". With a key the phone answers alone only what is
 * short and has one meaning; the rest is the AI's, and what the AI understood is kept as it meant it. `ai` is what the AI answers.
 */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });
const DAY = '2026-11-03';
type Act = Record<string, unknown>;
/** B: a workout with 80 x 8, 77.5 x 7 and 75 x 6 done on the bench, squats next. W: the same, nothing done. F: skyr and oats this morning. */
async function person(kind: 'B' | 'W' | 'F', key = true) {
  const { e, c } = await fresh(); engines.push(e);
  c.set(Date.parse(`${DAY}T12:30:00+01:00`));
  const item = (id: string, exerciseId: string, kg: number) => ({ id, exerciseId, sets: 3, reps: [8, 8], kg, restSec: 120 });
  await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ id: 'push', kind: 'routine', name: 'Push', items: [item('p1', 'bench-press', 80)] }, { id: 'legs', kind: 'routine', name: 'Legs', items: [item('l1', 'back-squat', 100)] },
    { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 3: 'legs', 5: 'push' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} }].map((record) => ({ op: 'create', record })) } as never);
  if (kind !== 'F') await e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: c.now(), day: DAY, name: 'Push', slots: [
    { exerciseId: 'bench-press', restSec: 90, sets: [1, 2, 3].map(() => ({ planned: { kg: 80, reps: 8 } })) }, { exerciseId: 'back-squat', restSec: 90, sets: [1, 2, 3].map(() => ({ planned: { kg: 100, reps: 5 } })) }] }).ops });
  const talk = newTalk(); let who = '';
  const say = async (text: string, ai: Act[] = [], aiSay = 'OK.') => {
    c.tick(60_000); who = 'phone';
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang: /[æøå]|\b(?:jeg|det|og|til)\b/iu.test(text) ? 'da' : 'en', noKey: !key, quick: async () => ({ text: 'NO', usd: 0, ms: 0 }),
      ask: async () => { who = 'ai'; return { reply: { say: aiSay, actions: ai.map((a) => ({ how: 'do', ...a })) }, usd: 0, ms: 0 }; } } as never);
    if (!r.ok) throw Error(r.error);
    return r.answer.shown;
  };
  for (const x of kind === 'B' ? ['80 x 8', '77.5 x 7', '75 x 6'] : kind === 'F' ? ['200 g skyr and 60 g oats for breakfast'] : []) await say(x);
  const log = () => { const all = e.allRecords().filter((r) => !r.deleted); return [
    ...all.flatMap((r) => (r.kind === 'set' && r.done ? [{ at: Number(r.slotId.split('.x')[1]) * 10 + r.order, t: `${r.slotId.endsWith('x0') ? '' : 'squat '}${r.done.kg}x${r.done.reps}` }] : [])).sort((a, b) => a.at - b.at).map((x) => x.t),
    ...all.flatMap((r) => (r.kind === 'food' ? [`${r.name.split(/[ ,]/u)[0].toLowerCase()} ${r.portion.amount}`] : r.kind === 'water' ? [`water ${r.ml}`] : r.kind === 'plan' ? r.overrides.map((o) => `${o.routineId} ${o.date.slice(8)}`) : []))].join(' + '); };
  return { e, say, log, who: () => who };
}
const B = '80x8 + 77.5x7 + 75x6', F = 'skyr 200 + havregryn 60';
const set = (exercise: string, kg: number, reps: number): Act => ({ name: 'log_sets', sets: 1, exercise, kg, reps, day: DAY });

describe('short and clear: the phone, with a key and without', () => {
  it.each([
    ['B', 'the second one was 6', '80x8 + 77.5x6 + 75x6'], ['B', 'set two was 6', '80x8 + 77.5x6 + 75x6'], ['B', 'sæt 2 var 6', '80x8 + 77.5x6 + 75x6'], ['B', 'bench set 2 was 77.5', B], ['B', 'the third set was 7', '80x8 + 77.5x7 + 75x7'],
    ['F', 'half the skyr', 'skyr 100 + havregryn 60'], ['F', 'kun halvdelen af skyren', 'skyr 100 + havregryn 60'],
    ['F', 'delete the skyr not the oats', 'havregryn 60'], ['F', "don't delete the skyr just the oats", 'skyr 200'], ['F', 'slet ikke skyren kun havregrynene', 'skyr 200'],
  ] as const)('%s: %s', async (kind, text, log) => {
    for (const key of [true, false]) { const p = await person(kind, key); await p.say(text); if (key && p.who() === 'ai') expect(p.log()).toBe(kind === 'B' ? B : F); else expect(p.log(), key ? 'key' : 'no key').toBe(log); }
  });
});

describe('talk changes nothing, and with a key the AI gets it', () => {
  it.each([
    ['W', "don't swap bench for deadlift keep it like this"], ['W', 'is it smart to swap bench for deadlift?'], ['W', 'my coach at the gym told me to swap bench for deadlift lol'], ['W', "I don't think two sets is enough for bench"],
    ['W', 'my friend said 70 kg for the rest but I stay at 80'], ['W', 'my brother wants to add two sets of squats'], ['B', 'add a set of bench no actually leave it alone'], ['F', 'same breakfast as yesterday but not today'],
    ['F', 'move legs to thursday no actually friday'], ['B', 'I think I did six on the second one not the third'],
  ] as const)('%s: %s', async (kind, text) => {
    const p = await person(kind), was = p.log(), sets = p.e.allRecords().length; await p.say(text);
    expect([p.log(), p.who(), p.e.allRecords().length]).toEqual([was, 'ai', sets]);
    const bare = await person(kind, false); await bare.say(text); if (!/thursday|second one/u.test(text)) expect(bare.log(), 'no key').toBe(was);
  });
});

describe('what the AI understood is kept as it meant it', () => {
  it('a correction of the last bench set, with squats already going', async () => {
    const p = await person('B'); await p.say('I checked the video, my last bench was seven and then I did my current set exactly as shown', [set('bench press correction', 75, 7), set('', 100, 5)]);
    expect(p.log()).toBe('80x8 + 77.5x7 + 75x7 + squat 100x5');
  });
  it('undoes the move it names, not the water after it', async () => {
    const p = await person('F'); await p.say('move push to thursday'); expect(p.log()).toContain('push 05'); const id = p.e.actions()[0].id; await p.say('500 ml water');
    await p.say('I changed my mind about moving Push to Thursday, please undo that move and leave the water alone', [{ name: 'undo_last', actionId: id, what: '' }]);
    expect(p.log()).toBe(`${F} + water 500`);
  });
  it('one thing left out of a story: the rest is written down', async () => {
    const p = await person('F'); await p.say("ok so lunch was a banana and I also had a beer but honestly don't log the beer, just the banana", [{ name: 'log_food', food: 'Banana', amount: 1, unit: 'piece', kcal: 105, protein: 1, replaces: '' }]);
    expect(p.log()).toBe(`${F} + banana 1`);
  });
  it('a set told again right after the workout is not logged twice', async () => {
    const p = await person('B'); await p.say('finish the workout'); await p.say('man that last bench set at 75 for 6 was a real grinder though', [set('bench press', 75, 6)]);
    expect(p.log()).toBe(B);
  });
  it('done is done: no talk of a button that isn’t there', async () => {
    const p = await person('F'); const r = await p.say('uh yeah and I also had like a banana on the way home from school you know', [{ name: 'log_food', food: 'Banana', amount: 1, unit: 'piece', kcal: 105, protein: 1, replaces: '' }], 'A banana, good. Shall I save it? Tap the button.');
    expect(p.log()).toBe(`${F} + banana 1`); expect(r.text).not.toMatch(/button|Shall I/u);
  });
});

/** 29 Dec, a new set of lines: the AI had understood, and a check of the app's held it back or cut it short. Undo is there, so it is done. */
describe('a right answer goes in, a wrong one still stops', () => {
  const food = (name: string, amount: number, more: Act = {}): Act => ({ name: 'log_food', food: name, amount, unit: 'g', kcal: 200, protein: 10, ...more });
  const idOf = (p: Awaited<ReturnType<typeof person>>, name: RegExp) => p.e.allRecords().find((r) => r.kind === 'food' && name.test(r.name))!.id;
  const water = (p: Awaited<ReturnType<typeof person>>) => p.e.allRecords().flatMap((r) => (r.kind === 'settings' ? [r.targets?.waterMl] : []))[0];

  it('two moves in one message, the second into the day the first one left', async () => {
    const p = await person('F'); await p.say("I'm wrecked, so just move push to saturday and legs to friday", [{ name: 'move_session', from: '2026-11-06', to: '2026-11-07', routine: '' }, { name: 'move_session', from: '2026-11-04', to: '2026-11-06', routine: '' }]);
    expect(p.log()).toContain('push 07'); expect(p.log()).toContain('legs 06');
  });
  it('"two of them, not one" of an entry in grams', async () => {
    const p = await person('F'); await p.say('make it two bowls not one', [{ name: 'fix_food', foodId: idOf(p, /skyr/iu), amount: 400 }]);
    expect(p.log()).toMatch(/skyr 400|skyr 200/u);
    const q = await person('F'); await q.say('30 g whey'); await q.say('make it two scoops not one', [{ name: 'fix_food', foodId: idOf(q, /whey|valle/iu), amount: 60 }]); expect(q.log()).toMatch(/ 60$/u);
    const r = await person('F'); await r.say('30 g whey'); await r.say('make it two scoops not one', [{ name: 'fix_food', foodId: idOf(r, /whey|valle/iu), amount: 75 }]); expect(r.log()).toMatch(/ 30$/u);
  });
  it('an older entry that was another food, and half of the one beside it', async () => {
    const p = await person('F'); await p.say('hvordan går det?');
    await p.say('nej vent den skyr jeg skrev var faktisk græsk yoghurt og jeg spiste kun halvdelen af havregrynene', [food('Græsk yoghurt', 200, { replaces: idOf(p, /skyr/iu) }), { name: 'fix_food', foodId: idOf(p, /havre|oat/iu), amount: 30 }]);
    expect(p.log()).toMatch(/30/u); expect(p.log()).not.toMatch(/skyr/u); expect(p.log()).toMatch(/yoghurt 200|græsk 200/u);
  });
  it('a food he had as well never takes the place of an older one', async () => {
    const p = await person('F'); await p.say('hvordan går det?'); await p.say('I had a chicken wrap too', [food('Chicken wrap', 250, { replaces: idOf(p, /skyr/iu) })]);
    expect(p.log()).toMatch(/skyr 200/u);
  });
  const STORY = "ok so I drank about a litre of water during the session and I'm starving now so I'm grabbing a kebab box on the way home, don't log that yet obviously, oh and saturday I have a brunch thing";
  it('"don\'t log that yet" leaves out what he spoke of, not the water before it', async () => {
    const p = await person('F'); await p.say(STORY, [{ name: 'log_water', ml: 1000, day: DAY }]); expect(p.log()).toContain('water 1000');
    const q = await person('F'); await q.say(STORY, [food('Kebab box', 500, { day: DAY })]); expect(q.log()).toBe(F);
  });
  it('a meal still to come is not the meal of what he ate', async () => {
    const p = await person('F'); await p.say('I bought a tub of cottage cheese for dinner tonight and had a banana on the walk home', [food('Banana', 120)]);
    expect(p.e.allRecords().find((r) => r.kind === 'food' && /banan/iu.test(r.name))).toMatchObject({ meal: 'lunch' });
  });
  it('what an answer says beside the receipt stays', async () => {
    const p = await person('B'); const r = await p.say('last squat, left leg gave out at ten but the right did twelve, it was 60', [set('back squat', 60, 10)], 'Logged as 60 kg × 10, going by your left leg (the right did 12). Rest well.');
    expect(r.text).toContain('The right did 12.'); expect(r.text).toContain('Rest well.'); expect(r.text).not.toContain('going by');
  });
  it('a bit more water: told, so done; asked, or far off, a button', async () => {
    const start = async () => { const p = await person('F'); await p.say('set my water goal to 2500 ml', [{ name: 'set_target', key: 'waterMl', value: 2500 }]); expect(water(p)).toBe(2500); return p; };
    const p = await start(); await p.say('kan vi ikke lige hæve mit vandmål lidt', [{ name: 'set_target', key: 'waterMl', value: 3000 }]); expect(water(p)).toBe(3000);
    for (const [text, value] of [['should we raise my water goal a bit?', 3000], ['raise my water goal a bit', 5000], ['raise my water goal a bit', 2000]] as const) { const q = await start(); await q.say(text, [{ name: 'set_target', key: 'waterMl', value }]); expect(water(q), text).toBe(2500); }
  });
  it('a note about them both is kept, one about somebody else is not', async () => {
    const notes = (p: Awaited<ReturnType<typeof person>>) => p.e.allRecords().filter((r) => r.kind === 'memory').length;
    const p = await person('F'); await p.say('min far vrikkede om på anklen, så vi rykker badminton til søndag og kun 45 minutter til han er klar', [{ name: 'remember', text: 'Badminton om søndagen kun 45 minutter', topic: 'life' }]); expect(notes(p)).toBe(1);
    const q = await person('F'); await q.say('my partner hates fish and never eats dairy', [{ name: 'remember', text: 'Hates fish', topic: 'preference' }]); expect(notes(q)).toBe(0);
  });
  it('a nap goes beside the night, however the word came through', async () => {
    const slept = (p: Awaited<ReturnType<typeof person>>) => JSON.stringify(p.e.allRecords().filter((r) => r.kind === 'healthDay' || r.kind === 'sleep'));
    const p = await person('F'); await p.say('sov seks en halv time i nat og fik lige taget my power map', [{ name: 'log_sleep', minutes: 390, day: DAY }, { name: 'log_sleep', minutes: 25, day: DAY, napMin: 25 }]);
    expect(slept(p)).toContain('"sleepMin":390'); expect(slept(p)).toContain('"napOwnMin":25');
  });
});
