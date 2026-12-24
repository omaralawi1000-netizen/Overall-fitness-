// A live voice on the Coach's one conversation (src/coach/live-talk.ts), played through as real talks. Offline: the model is
// scripted, the person is the voice test's made-up one, `said` is what the voice is given to say and `known` what it is told.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { CoachRequest, ModelReply } from '../../src/coach/coach';
import { forVoice, liveTalk, parts, type Line } from '../../src/coach/live-talk';
import type { Ask } from '../../src/coach/send';
import { Engine } from '../../src/engine/engine';
import { routineList, startRoutine } from '../../src/engine/training';
import { setsOf, tickSet } from '../../src/engine/workout';
import { person } from '../../tools/voice-test/page/person';

const TZ = 'Europe/Copenhagen', NOON = Date.parse('2026-12-24T14:00:00+01:00');
type Action = ModelReply['actions'][number];
const say = (text: string, ...actions: object[]): ModelReply => ({ say: text, actions: actions as Action[] });
const me = (text: string): Line => ({ who: 'me', text }), coach = (text: string): Line => ({ who: 'coach', text });
const skyr = { how: 'do', name: 'log_food', food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 };

/** a model that prepares changes to the plan before it answers */
type WithPlan = (plan: (input: object) => string) => ModelReply;
async function setup(answers: (ModelReply | Promise<ModelReply> | WithPlan)[], o: { empty?: true } = {}) {
  let t = NOON;
  const e = await Engine.open({ idb: new IDBFactory(), name: `a2.live${Math.random()}`, now: () => t, tz: () => TZ });
  if (!o.empty) await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: person(NOON, TZ).map((record) => ({ op: 'create' as const, record })) });
  const map = new Map<string, string>();
  const kept: Kept = { get: <T>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
  const asked: { model: string; req: CoachRequest; text: string; quick?: 'one' | 'none' }[] = [];
  const ask: Ask = async (model, req, _effort, extra) => {
    asked.push({ model, req, text: req.turns.at(-1)!.text, quick: extra?.quick });
    const r = answers.shift();
    if (!r) return { error: 'no answer scripted', usd: 0, ms: 1 };
    const stopped = new Promise<'stopped'>((done) => extra?.signal?.addEventListener('abort', () => done('stopped')));
    const got = await Promise.race([Promise.resolve(typeof r === 'function' ? r((input) => extra!.plan!.run('change_plan', input)) : r), stopped]);
    return got === 'stopped' ? { error: 'stopped', usd: 0.01, ms: 1 } : { reply: got, usd: 0.01, ms: 1 };
  };
  const chat = coachChat({ engine: () => e, kept, ask, lang: () => 'en', tz: () => TZ, now: () => t });
  const said: { text: string; id: string | null }[] = [], known: string[] = [];
  const live = liveTalk({ chat, engine: () => e, now: () => t, tz: () => TZ, lang: () => 'en', say: (text, id) => said.push({ text, id }), know: (text) => known.push(text) });
  const eaten = (food: string) => e.all('food').filter((f) => !f.deleted && f.name === food && f.day === '2026-12-24').map((f) => f.portion.amount);
  return { e, chat, live, said, known, asked, answers, eaten, kept, later: (ms: number) => { t += ms; } };
}
const settle = () => new Promise((r) => setTimeout(r, 150));
const gate = () => { let open!: (r: ModelReply) => void; const wait = new Promise<ModelReply>((r) => { open = r; }); return { open, wait }; };

const play = async (s: Awaited<ReturnType<typeof setup>>, ...steps: [Line[], string?][]) => { s.live.start(); for (const [lines, id] of steps) { s.live.heard(lines, id); await s.live.done(); } };

describe('what the voice starts with', () => {
  it('has the whole sheet, the notes, the plan and the workout, within what GPT-Live takes', async () => {
    const { live } = await setup([]);
    const { instructions, input } = live.start();
    for (const part of ['Barbell Bench Press: ', 'bench 105 kg this spring', 'today.proteinLeft: 125 g', 'PLAN: today Push', 'SLEEP', 'Planned today: Push']) expect(instructions).toContain(part);
    expect(instructions.length / 3).toBeLessThan(16_384);
    expect(input).toHaveLength(1);
  });

  it('goes on where the chat stopped yesterday, and knows what waits for a yes', async () => {
    const { chat, live, later } = await setup([say('Your rows are stuck. Swap them for cable rows?', { how: 'offer', name: 'set_target', key: 'protein', value: 180 })]);
    chat.mine('why are my rows stuck?');
    await chat.answer('why are my rows stuck?');
    later(20 * 3600_000);
    const { input } = live.start();
    expect(input.map((x) => x.role)).toEqual(['user', 'assistant', 'developer']);
    expect(input[0].text).toBe('why are my rows stuck?');
    expect(input[2].text).toMatch(/ended on Thursday 2026-12-24/u);
    expect(input[2].text).toMatch(/waiting for their yes: .*180/u);
  });

  it('stays within the limit after a very long talk, and works for someone with nothing logged', async () => {
    const { chat, live } = await setup([], { empty: true });
    chat.spoken(Array.from({ length: 60 }, (_, i) => (i % 2 ? coach('word '.repeat(120)) : me('word '.repeat(120)))));
    const { input, instructions } = live.start();
    expect(input.reduce((n, x) => n + x.text.length, 0) / 3).toBeLessThan(8192);
    expect(instructions).toContain('No workout is open. Planned today: nothing.');
  });
});

describe('what is handed over', () => {
  it('writes down what they ate through the Coach, says it, and tells the new sums silently', async () => {
    const { live, said, known, eaten, chat, asked } = await setup([say('Skyr is in.', skyr)]);
    live.start();
    live.heard([me('morning'), coach('Morning! Push today.'), me('I had 500 grams'), me('of skyr')], 'd1');
    await live.done();
    expect(eaten('Skyr')).toEqual([400, 500]);
    // a plain log needs no model: the phone writes it down at once
    expect(asked).toHaveLength(0);
    expect(said).toEqual([{ text: expect.stringMatching(/Saved: .*[Ss]kyr/u), id: 'd1' }]);
    expect(known[0]).toMatch(/Just done: .*[Ss]kyr[\s\S]*protein (?:99|100) g/u);
    // the talk is in the chat like a typed one, with its Undo
    expect(chat.msgs.map((m) => m.role)).toEqual(['me', 'co', 'me', 'co']);
    expect(await chat.undo(chat.msgs.at(-1)!.id, chat.msgs.at(-1)!.a!.did[0].actionId)).toBe(true);
    expect(eaten('Skyr')).toEqual([400]);
  });

  it('tells a tap on the screen in the middle of a talk without being asked', async () => {
    const { live, known, e } = await setup([]);
    live.start();
    await e.commit({ type: 'water.log', label: 'Drank 750 ml', ops: [{ op: 'create', record: { id: 'w1', kind: 'water', ml: 750, day: '2026-12-24', at: NOON } as never }] });
    await new Promise((r) => setTimeout(r, 400));
    expect(known).toHaveLength(1);
    expect(known[0]).toMatch(/Just done: Drank 750 ml[\s\S]*water 750 ml/u);
  });

  it('lets a quick log pass a plan that takes a while, and gives both answers', async () => {
    const plan = gate();
    const { live, said, eaten, asked, chat } = await setup([plan.wait, say('Got the skyr.', skyr), say('Two days it is.')]);
    live.start();
    live.heard([me('make me a new training plan for the next eight weeks')], 'd1');
    await settle();
    live.heard([coach('Give me a moment. How are the shoulders?'), me('fine, and I just had that skyr again, 500 grams')], 'd2');
    await settle();
    expect(eaten('Skyr')).toEqual([400, 500]);
    expect(said.map((x) => x.id)).toEqual(['d2']);
    expect(asked[0].model).toMatch(/opus/u);
    expect(asked[1].model).not.toMatch(/opus/u);
    expect(live.busy).toBe(true);
    plan.open(say('Three days, bench twice.'));
    await live.done();
    expect(said.at(-1)).toEqual({ text: expect.stringContaining('bench twice'), id: 'd1' });
    // the next question sees both
    live.heard([me('why bench twice?')], 'd3');
    await live.done();
    const turns = asked.at(-1)!.req.turns.map((t) => t.text).join('\n');
    expect(turns).toMatch(/bench twice[\s\S]*Got the skyr/u);
    expect(turns).not.toContain('working this one out');
    expect(chat.msgs.filter((m) => m.a?.did.length)).toHaveLength(1);
  });

  it('answers once when they add to a question that is still being thought about', async () => {
    const first = gate();
    const { live, said, asked } = await setup([first.wait, say('Three days then: Push, Pull, Legs.')]);
    live.start();
    live.heard([me('make me a new training plan')], 'd1');
    await settle();
    live.heard([me('make it a plan for three days a week')], 'd2');
    await live.done();
    expect(asked[1].text).toMatch(/new training plan\n[\s\S]*three days/u);
    expect(said).toEqual([{ text: 'Three days then: Push, Pull, Legs.', id: 'd2' }]);
  });

  it('does what the voice itself suggested on a "yeah, do that", never an older button', async () => {
    const { live, e, asked, said } = await setup([
      say('Water could go up. Three litres?', { how: 'offer', name: 'set_target', key: 'waterMl', value: 3000 }),
      say('Done, 180 a day.', { how: 'do', name: 'set_target', key: 'protein', value: 180 })]);
    live.start();
    live.heard([me('should I drink more?')], 'd1');
    await live.done();
    expect(said[0].text).toMatch(/NOT saved yet/u);
    live.heard([coach('You could drink a bit more, three litres.'), me('hm, not now'), coach('Fine. You keep missing protein by a bit though. Want the target at 180?'), me('yeah do that')], 'd2');
    await live.done();
    expect(asked[1].req.turns.at(-2)!.text).toContain('Want the target at 180?');
    const targets = e.all('settings')[0].targets!;
    expect(targets.protein).toBe(180);
    expect(targets.waterMl).toBe(2500);
  });

  it('does what waits on a yes in words, once, also after the voice said it in its own words', async () => {
    const { live, e, chat } = await setup([
      say('Raise the target to 180?', { how: 'offer', name: 'set_target', key: 'protein', value: 180 }),
      say('Set.', { how: 'do', name: 'set_target', key: 'protein', value: 180 })]);
    live.start();
    live.heard([me('am I eating enough protein?')], 'd1');
    await live.done();
    live.heard([coach('Nearly. Shall I raise the target to 180?'), me('yes')], 'd2');
    await live.done();
    expect(e.all('settings')[0].targets!.protein).toBe(180);
    // the answer in the voice's own words is not in the chat a second time
    expect(chat.msgs.map((m) => m.text).join('|')).not.toContain('Shall I raise');
  });

  it('sets everything a plan suggested on one yes, also what the model forgets to name again', async () => {
    const target = (key: string, value: number) => ({ name: 'set_target', key, value });
    const { live, e, said } = await setup([
      say('Eat 2,000 calories and 170 grams of protein, and drink three litres. Want me to set that?', { how: 'offer', ...target('kcal', 2000) }, { how: 'offer', ...target('protein', 175) }, { how: 'offer', ...target('waterMl', 3000) }),
      say('All set.', { how: 'do', ...target('kcal', 2000) })]);
    live.start();
    live.heard([me('how do I lose a bit of fat before March?')], 'd1');
    await live.done();
    expect(said[0].text).toMatch(/waits for their yes: .*2,?000.*175.*3,?000/u);
    live.heard([coach('Two thousand calories, one seventy five protein, three litres. Shall I set those?'), me('Yes, set those.')], 'd2');
    await live.done();
    expect(e.all('settings')[0].targets).toMatchObject({ kcal: 2000, protein: 175, waterMl: 3000 });
  });

  it('a yes to a choice between two does not do both', async () => {
    const { live, e } = await setup([
      say('Protein at 180, or more water?', { how: 'offer', name: 'set_target', key: 'protein', value: 180 }, { how: 'offer', name: 'set_target', key: 'waterMl', value: 3000 }),
      say('Which one?')]);
    live.start();
    live.heard([me('what should I change first?')], 'd1');
    await live.done();
    live.heard([me('yes')], 'd2');
    await live.done();
    expect(e.all('settings')[0].targets).toMatchObject({ waterMl: 2500 });
  });

  it('the real call of 24 December: one question about the skyr, and water, a yes and a recall without a wait', async () => {
    const fix = { how: 'offer', name: 'set_target', key: 'waterMl', value: 3000 }, kcal = { how: 'offer', name: 'set_target', key: 'kcal', value: 2150 };
    const plan = gate(), { live, e, said, asked } = await setup([
      say('Warm up well and keep the weight where it feels normal.', fix),
      plan.wait,
      say('It was a bit sore on the last bench set.', fix)]);
    live.start();
    live.heard([me('Hey. I had some skyr with blueberries before, and my shoulder was a bit sore on the last bench set.')], 'd1');
    await live.done();
    expect(asked[0].quick).toBe('none');
    expect(asked[0].req.system).toContain('live talk');
    expect(said[0].text).toMatch(/waits for their yes: .*3,?000/u);
    live.heard([me('I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.')], 'd2');
    live.heard([coach("I'll work through that."), me('Oh, and I just drank half a liter of water.')], 'd3'); await settle();
    plan.open(say('Four kilos by March is about 0.4 a week. Want me to set your target to 2,150?', kcal));
    await live.done();
    expect(asked).toHaveLength(2);
    expect(asked[1].model).toMatch(/opus/u);
    expect(asked[1].quick).toBeUndefined();
    live.heard([coach('Four kilos by March is about point four a week. Shall I set the target to twenty one fifty?'), me('Yes, set that.')], 'd4');
    await live.done();
    expect(asked).toHaveLength(2);
    expect(e.all('settings')[0].targets).toMatchObject({ kcal: 2150, waterMl: 2500 });
    expect(said.at(-1)!.text).toMatch(/Saved: .*2,?150/u);
    live.heard([me('What did I tell you about my shoulder?')], 'd5');
    await live.done();
    expect(asked[2].model).toMatch(/sonnet/u);
    expect(asked[2].quick).toBe('one');
    // the old offer, once more: not asked again
    expect(said.at(-1)!.text).toBe('It was a bit sore on the last bench set.');
  });

  it('a quick log between the question and the yes does not lose the question: the Coach reads the yes and does it', async () => {
    const protein = { name: 'set_target', key: 'protein', value: 180 };
    const { live, e, asked } = await setup([say('Want me to set your protein at 180?', { how: 'offer', ...protein }), say('Set.', { how: 'do', ...protein })]);
    live.start();
    live.heard([me('is my protein good enough?')], 'd1');
    await live.done();
    live.heard([me('oh, and I just drank half a litre of water')], 'd2');
    await live.done();
    live.heard([coach('Logged. Shall I set your protein at one eighty?'), me('yes do that')], 'd3');
    await live.done();
    expect(e.all('settings')[0].targets.protein).toBe(180);
    expect(asked).toHaveLength(2);
  });

  const three = (): ModelReply => say('Eat 2,000 calories, 175 grams of protein and three litres of water. Want me to set those?', { how: 'offer', name: 'set_target', key: 'kcal', value: 2000 }, { how: 'offer', name: 'set_target', key: 'protein', value: 175 }, { how: 'offer', name: 'set_target', key: 'waterMl', value: 3000 });
  it.each([['answered by the voice itself', undefined], ['handed over', 'd2']])('a no drops the offer, %s: a later "sounds good" saves nothing', async (_n, id) => {
    const { live, e } = await setup([three(), ...(id ? [say('Fine, they stay.')] : []), say('Good.')]);
    live.start();
    live.heard([me('what should my targets be?')], 'd1');
    await live.done();
    const was = e.all('settings')[0].targets;
    live.heard([coach('Two thousand calories, one seventy five protein, three litres. Want me to set those?'), me('No, keep them as they are.')], id);
    await live.done();
    live.heard([coach('Okay. Push is today, start with the bench.'), me('Alright, sounds good.')], 'd3');
    await live.done();
    expect(e.all('settings')[0].targets).toEqual(was);
  });

  it("a yes to the voice's own new question is not a yes to the offer before it", async () => {
    const { live, e } = await setup([three(), say('Good, start with the bar.')]);
    live.start();
    live.heard([me('what should my targets be?')], 'd1');
    await live.done();
    const was = e.all('settings')[0].targets;
    live.heard([coach('Are you warmed up?'), me('Yes.')], 'd2');
    await live.done();
    expect(e.all('settings')[0].targets).toEqual(was);
  });

  it('a yes to one of the things offered sets that one', async () => {
    const { live, e, asked } = await setup([three()]);
    live.start();
    live.heard([me('what should my targets be?')], 'd1');
    await live.done();
    live.heard([coach("Let's start small. Shall I set the calorie target?"), me('Yes, do that.')], 'd2');
    await live.done();
    expect(e.all('settings')[0].targets).toMatchObject({ kcal: 2000, protein: 170, waterMl: 2500 });
    expect(asked).toHaveLength(1);
  });

  it('a handover without new words joins what is being worked on', async () => {
    const wait = gate();
    const { live, said, asked } = await setup([wait.wait]);
    live.start();
    live.heard([me('how much creatine do I need?')], 'd1');
    live.heard([], 'd2');
    wait.open(say('Five grams a day.'));
    await live.done();
    expect(asked).toHaveLength(1);
    expect(said).toEqual([{ text: 'Five grams a day.', id: 'd2' }]);
  });
});

describe('what the voice lets pass', () => {
  it('is written down anyway, quietly; small talk costs nothing', async () => {
    const { live, said, known, eaten, asked } = await setup([say('Skyr is in.', skyr)]);
    live.start();
    live.heard([me('how are you?'), coach('Good. Ready for Push?')]);
    live.heard([me('almost, I just ate 500 grams of skyr'), coach('Nice.')]);
    await live.done();
    expect(asked.length).toBeLessThanOrEqual(1);
    expect(eaten('Skyr')).toEqual([400, 500]);
    expect(said).toEqual([]);
    expect(known.at(-1)).toMatch(/^Written down from what they said/u);
  });

  it('keeps the talk as it was when there was nothing to write down', async () => {
    const { live, said, chat } = await setup([say('Good luck.')]);
    live.start();
    live.heard([me('I might have a burger tonight'), coach('Enjoy it.')]);
    live.stop();
    await live.done();
    expect(said).toEqual([]);
    expect(chat.msgs.map((m) => m.text)).toEqual(['I might have a burger tonight', 'Enjoy it.']);
  });
});

describe('mute and coming back', () => {
  it('finishes its work after the line closed: the answer is in the chat, and the next talk knows it', async () => {
    const plan = gate();
    const { live, said, chat } = await setup([plan.wait]);
    live.start();
    live.heard([me('make me a new training plan')], 'd1');
    await settle();
    live.stop();
    const again = live.start();
    expect(again.input.at(-1)!.text).toContain('still being thought out');
    plan.open(say('Three days, bench twice.'));
    await live.done();
    // the new line never saw that handover
    expect(said).toEqual([{ text: 'Three days, bench twice.', id: null }]);
    live.stop();
    expect(chat.msgs.at(-1)!.text).toBe('Three days, bench twice.');
    expect(live.start().input.map((x) => x.text)).toContain('Three days, bench twice.');
  });

  it('answers what is typed while it talks', async () => {
    const { live, said } = await setup([say('Five grams a day.')]);
    live.start();
    live.typed('how much creatine?');
    await live.done();
    expect(said).toEqual([{ text: 'Five grams a day.', id: null }]);
  });

  it('says plainly when an answer did not come, and keeps going', async () => {
    const { live, said } = await setup([]);
    live.start();
    live.heard([me('how much creatine?')], 'd1');
    await live.done();
    expect(said[0].text).toMatch(/did not go through/u);
  });
});

// played by a second reader on 24 December, 75 situations; each of these went wrong then
describe('found by playing it from outside', () => {
  const offer = (key: string, value: number) => ({ how: 'offer', name: 'set_target', key, value });
  const water = offer('waterMl', 3000), protein = offer('protein', 180), kcal = offer('kcal', 2200), PLAN = 'make me a new training plan for the next eight weeks';
  type S = Awaited<ReturnType<typeof setup>>;
  const targets = (s: S) => s.e.all('settings')[0]!.targets, before = { kcal: 2700, protein: 170, waterMl: 2500 };
  /** each step: what was said, and the id when the voice handed it over */
  const texts = (s: S) => s.chat.msgs.map((m) => m.text.split('\n')[0]);

  it.each([
    ['okay', [coach('Three litres. Want that?'), me('no, not now'), coach('All good. Bench is next.')]],
    ["let's go", [coach('Go up to three litres?'), me('nah, leave it'), coach('Fine. 80 for 8 is next.')]],
    ['yes', [coach('Something else first: are you warmed up?')]],
    ['yes', [me('I just ate 500 grams of skyr'), coach('Nice. Ready for bench?')]],
  ])('"%s" is not a yes to an offer that was turned down or passed over', async (yes, between) => {
    const s = await setup([say('Three litres a day?', water), say('Go get it.')]);
    await play(s, [[me('should I drink more?')], 'd1'], [between], [[me(yes)], 'd2']);
    expect(targets(s)).toEqual(before);
    expect(s.said.at(-1)!.text).toBe('Go get it.');
  });

  it.each([
    ['You could drink more, three litres a day. Want that?', 'yes'],
    ['Give me a second. How are the shoulders?', 'yes', 'You could drink more. Want me to set that?'],
  ])('"%s" and a yes does it at once, without the model', async (first, yes, second?: string) => {
    const s = await setup([say('Three litres a day?', water)]);
    await play(s, [[me('should I drink more?')], 'd1'], [[coach(first), ...(second ? [coach(second)] : []), me(yes)], 'd2']);
    expect(targets(s)).toMatchObject({ waterMl: 3000 });
    expect(s.asked).toHaveLength(1);
  });

  it('a yes the voice kept to itself is still done, and waits no longer', async () => {
    const s = await setup([say('Three litres a day?', water)]);
    await play(s, [[me('should I drink more?')], 'd1'], [[coach('Want that?'), me('yes please'), coach('Done, three litres it is.')]]);
    expect(targets(s)).toMatchObject({ waterMl: 3000 });
    expect(s.chat.lastSaid().waiting).toEqual([]);
  });

  it('of two things to choose from, a yes does one', async () => {
    const s = await setup([say('Either 180 protein or 2,200 calories, one of them is enough to start with.', protein, kcal)]);
    await play(s, [[me('what should I change to lose fat?')], 'd1'], [[coach('Protein or calories, either works. Shall we start with the protein?'), me('yes')], 'd2']);
    expect(targets(s)).toEqual({ ...before, protein: 180 });
  });

  it('a yes to the target leaves the skyr that was offered next to it alone', async () => {
    const fix = { how: 'offer', name: 'log_food', food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 };
    const s = await setup([say('That is 1,960 kcal a day. Was the skyr 500 grams in all?', fix, offer('kcal', 1960))]);
    await play(s, [[me('how do I lose four kilos before March?')], 'd1'], [[coach('About a kilo a month. Should I set nineteen sixty as your target?'), me('Yes, set that.')], 'd2']);
    expect(targets(s)).toEqual({ ...before, kcal: 1960 });
    expect(s.eaten('Skyr')).toEqual([400]);
  });

  it('a correction in words is one request, with no look-ups', async () => {
    const s = await setup([say('Changed.'), say('Changed.')]);
    await play(s, [[me('No, it was three hundred grams of rice.')], 'd1'], [[me('nej, det var 300 gram ris')], 'd2']);
    expect(s.asked.map((a) => a.quick)).toEqual(['none', 'none']);
  });

  const dish = { how: 'do', name: 'log_food', food: 'Chicken and rice', amount: 620, unit: 'g', kcal: 806, protein: 64, meal: 'lunch' };
  it.each(['No, it was three hundred grams of rice.', 'no, the rice was 300 grams', 'nej, det var 300 gram rice', 'the chicken was 200'])('"%s" is about a part of the dish, never all of it', async (text) => {
    const s = await setup([say('Logged.', dish), say('Changed.', { ...dish, amount: 520, kcal: 680, protein: 62, replaces: 'x' })]);
    s.live.start();
    s.live.heard([me('I had chicken and rice for lunch.')], 'd1'); await s.live.done();
    const id = s.e.all('food').find((f) => f.name === 'Chicken and rice' && f.day === '2026-12-24')!.id;
    s.later(20_000);
    s.answers[0] = say('Changed.', { ...dish, amount: 520, kcal: 680, protein: 62, replaces: id });
    s.live.heard([coach('Chicken and rice is in.'), me(text)], 'd2'); await s.live.done();
    expect(s.asked).toHaveLength(2);
    expect(s.eaten('Chicken and rice')).toEqual([520]);
    expect(s.e.all('food').find((f) => !f.deleted && f.portion.amount === 520)!.nutrients).toMatchObject({ kcal: 680, protein: 62 });
    expect(s.chat.lastSaid().waiting).toEqual([]);
  });

  it('a part taken for the whole by the model changes nothing; without a name it is the whole', async () => {
    const s = await setup([say('Logged.', dish)]);
    s.live.start();
    s.live.heard([me('I had chicken and rice for lunch.')], 'd1'); await s.live.done();
    s.answers.push(say('Changed.', { how: 'do', name: 'fix_food', foodId: s.e.all('food').find((f) => f.name === 'Chicken and rice' && f.day === '2026-12-24')!.id, amount: 300 }));
    s.live.heard([me('no, the rice was 300 grams')], 'd2'); await s.live.done();
    expect(s.eaten('Chicken and rice')).toEqual([620]);
    const whole = await setup([say('Logged.', dish)]);
    await play(whole, [[me('I had chicken and rice for lunch.')], 'd1'], [[me('no, 500 grams')], 'd2']);
    expect(whole.eaten('Chicken and rice')).toEqual([500]);
  });

  it('what the voice puts forward without a question is done on a yes, not asked again', async () => {
    const s = await setup([say('Three litres a day?', water), say('ok', { ...protein, how: 'do' })]);
    await play(s, [[me('should I drink more?')], 'd1'], [[coach('Three litres. Want that?'), me('hm not now'), coach('Fine. I can put protein at 180 if you say the word.')]], [[me('yeah do that')], 'd2']);
    expect(targets(s)).toEqual({ ...before, protein: 180 });
  });

  it.each([
    [[me('off the record'), me('my shoulder feels weird'), coach('Sorry about your shoulder.')]],
    [[me('off the record'), coach('Sure.'), me('my shoulder feels weird'), coach('Sorry about your shoulder.')]],
    [[me("keep this private, I'm going through a divorce"), coach("I'm sorry to hear about your divorce.")]],
  ])('off the record stays off it: the whole turn and the reply (%#)', async (lines) => {
    const s = await setup([say('Noted.', { how: 'do', name: 'remember', text: 'Shoulder feels weird', topic: 'health' })]), notes = s.e.all('memory').length;
    await play(s, [lines]);
    s.live.stop(); await s.live.done();
    expect([s.asked.length, s.e.all('memory').length, texts(s), s.chat.lastSaid().turns]).toEqual([0, notes, [], []]);
  });

  it('off the record handed over by itself covers what comes next, and nothing after that', async () => {
    const s = await setup([say('Okay, just us.'), say('Rest it.'), say('105 kg.')]);
    await play(s, [[me('off the record')], 'd1'], [[coach('Okay.'), me('my shoulder feels weird')], 'd2'], [[coach('Give it a rest today.'), me('what is my bench goal?')], 'd3']);
    const saved = JSON.stringify(s.kept.get('a2:coach.msgs', []));
    expect(saved).not.toMatch(/feels weird|rest today|off the record/iu);
    expect(saved).toMatch(/bench goal/u);
  });

  it('writes down what they told on the way to a question', async () => {
    const s = await setup([say('Rest it.')]);
    await play(s, [[me('I just ate 500 grams of skyr'), coach('Nice. How is the shoulder?'), me('what should I do about my shoulder?')], 'd1']);
    expect(s.eaten('Skyr')).toEqual([400, 500]);
    expect(texts(s)).toEqual(['I just ate 500 grams of skyr', expect.stringContaining('500 g Skyr'), 'Nice. How is the shoulder?', 'what should I do about my shoulder?', 'Rest it.']);
  });

  it('reads the rest of what they told once the line closes, never with the big model', async () => {
    const s = await setup([say('Bench next.'), say('Skyr is in.', skyr)]);
    await play(s, [[me('grabbed skyr on the way home'), coach('Nice.')]], [[me('why is my bench stuck?')], 'd1']);
    s.live.stop(); await s.live.done();
    expect(s.eaten('Skyr')).toEqual([400, 500]);
    expect(s.asked.at(-1)!.model).toContain('sonnet');
  });

  it('a mute keeps every line, and the next talk knows them at once', async () => {
    const s = await setup([say('Noted.', { how: 'do', name: 'remember', text: 'Vegetarian from June', topic: 'preference' })]);
    s.live.start();
    s.live.heard([me('I am moving to Odense'), coach('Lovely, when?'), me('in June, and I am going vegetarian'), coach('Good to know.')]);
    s.live.stop();
    expect(s.live.start().input.map((x) => x.text).slice(0, 4)).toEqual(['I am moving to Odense', 'Lovely, when?', 'in June, and I am going vegetarian', 'Good to know.']);
    await s.live.done();
    expect(texts(s).slice(0, 4)).toEqual(['I am moving to Odense', 'Lovely, when?', 'in June, and I am going vegetarian', 'Good to know.']);
    expect(s.e.all('memory').map((m) => m.text)).toContain('Vegetarian from June');
  });

  it('what could not be written down is told to the voice, never lost in silence', async () => {
    const s = await setup([say('How much skyr was it?')]);
    await play(s, [[me('I just had some skyr'), coach('Nice.')]]);
    expect(s.known.at(-1)).toMatch(/NOT written down yet.*How much skyr/u);
    await play(s, [[me('I had a burger and fries at the airport'), coach('Nice.')]]);
    expect(s.known.at(-1)).toMatch(/could not be written down: "I had a burger/u);
    expect(texts(s)).toEqual(['I just had some skyr', 'Nice.', 'I had a burger and fries at the airport', 'Nice.']);
  });

  it('while a plan is made: logs and questions pass it, more words to it join it', async () => {
    const plan = gate(), s = await setup([plan.wait, say('Fine.'), say('Three days then.')]);
    s.live.start();
    s.live.heard([me(PLAN)], 'd1'); await settle();
    for (const x of ['I slept 7 hours', 'undo', 'what is next?', '80 for 8', 'how much water have I had?', 'did I sleep ok?', 'what should I eat tonight?']) expect([x, s.chat.thinksLong(x)]).toEqual([x, false]);
    s.live.heard([me('is wrestling tonight a good idea?')], 'd2'); await settle();
    s.live.heard([me('I just had 500 grams of skyr')], 'd3'); await settle();
    s.live.heard([me('make it three days a week')], 'd4');
    await s.live.done();
    expect(s.said.map((x) => x.text.split('\n')[0])).toEqual(['Fine.', expect.stringContaining('500 g Skyr'), 'Three days then.']);
    expect(s.asked.at(-1)!.text).toContain(PLAN);
  });

  it('nothing is written down twice when they add to a plan at the moment it is there', async () => {
    const s = await setup([say('Skyr is in, here is the plan.', skyr), say('Three days then.')]), commit = s.e.commit.bind(s.e);
    let saving = () => {}; const saved = new Promise<void>((r) => { saving = r; });
    s.e.commit = async (...a: Parameters<typeof commit>) => { const r = await commit(...a); saving(); await settle(); return r; };
    s.live.start();
    s.live.heard([me(`${PLAN}, and I just ate 500 grams of skyr`)], 'd1'); await saved;
    s.live.heard([me('make it a plan for three days')], 'd2');
    await s.live.done();
    expect(s.eaten('Skyr')).toEqual([400, 500]);
    expect(s.asked.at(-1)!.text).not.toContain('skyr');
  });

  it('a quiet look that finds nothing leaves the talk alone: a plan that landed meanwhile, a correction', async () => {
    const plan = gate(), look = gate(), s = await setup([plan.wait, look.wait]);
    s.live.start();
    s.live.heard([me(PLAN)], 'd1'); await settle();
    s.live.heard([me('I might have a burger tonight'), coach('Nice.')]); await settle();
    plan.open(say('For that plan protein should be 180. Set it?', protein)); await settle();
    look.open(say('Enjoy it.')); await s.live.done();
    s.live.heard([coach('Your protein should go to 180 for that plan. Set it?'), me('yes')], 'd3'); await s.live.done();
    expect(targets(s)).toEqual({ ...before, protein: 180 });

    const c = await setup([say('Enjoy it.')]);
    await play(c, [[me('I had 500 grams of skyr')], 'd1'], [[coach('Skyr is in.'), me('I might have a burger tonight'), coach('Enjoy.')]], [[me('no, 400 grams')], 'd2']);
    expect(c.eaten('Skyr')).toEqual([400, 400]);
  });

  it('a handover that comes late gets what was found, not "say it once more"', async () => {
    const look = gate(), s = await setup([look.wait]);
    s.live.start();
    s.live.heard([me('I might have a burger tonight')]); await settle();
    s.live.heard([], 'd1');
    look.open(say('Go for it, you have room.')); await s.live.done();
    expect(s.said).toEqual([{ text: 'Go for it, you have room.', id: 'd1' }]);
    s.live.heard([me('I just ate 500 grams of skyr'), coach('Nice.')]); await s.live.done();
    s.live.heard([], 'd2');
    expect(s.said.at(-1)!.text).toMatch(/written down already.*500 g Skyr/u);
    expect(s.eaten('Skyr')).toEqual([400, 500]);
  });

  // the second reading from outside, about 190 talks: which question a yes belongs to
  const three = say('For losing fat: 2,200 kcal, 180 g protein and three litres of water. Want me to set all three?', kcal, protein, water);
  const eat = { ...skyr, how: 'offer' }, Water = () => say('Three litres of water a day would suit you. Want that?', water), Eat = () => say('Skyr would cover it, 500 grams. Want me to add it?', eat), nothing = () => say('Go get it.');
  const first = async (answer: ModelReply, ...steps: [Line[], string?][]) => { const s = await setup([answer, nothing(), nothing()]); await play(s, [[me('what should I change?')], 'd1'], ...steps); return s; };

  it.each(['You could go to three litres. Sound good?', 'Does that work for you?', 'Should I go ahead?', 'How does that sound?', 'Shall we?', 'Deal?', 'Want me to go ahead and set that?', 'Want me to raise it to three?', 'Should I update your target?', 'Three litres of water a day, okay?', 'Skal jeg sætte det?', 'Er det okay?', 'Lyder det godt?'])('"%s" asks for what was just offered: the first yes does it, without the model', async (q) => {
    const s = await first(Water(), [[coach(q), me('oh yes')], 'd2']);
    expect([targets(s).waterMl, s.asked.length]).toEqual([3000, 1]);
  });

  it.each([
    [Eat(), 'Skyr is an easy one. Want to push your protein to 180?'],
    [Water(), 'Three litres it could be. First, ready for three sets of bench?'],
    [Water(), 'Three litres would suit you. Getting enough water in today?'],
    [Water(), 'Good set. Are you okay?'],
    [Water(), 'Did you do that?'],
    [Water(), 'You good?'],
    [say('2,000 kcal a day would do it. Want that?', offer('kcal', 2000)), 'Two thousand would do it. Time for two more sets?'],
    [say('Want me to log 500 ml of water?', { how: 'offer', name: 'log_water', ml: 500 }), 'Did you drink any water at all today?'],
  ])('a yes to another question that shares a word or a number saves nothing by itself: the Coach reads it (%#)', async (answer, q) => {
    const s = await first(answer, [[coach(q), me('yes')], 'd2']);
    expect([targets(s), s.eaten('Skyr'), s.e.all('water').length, s.asked.length]).toEqual([before, [400], 0, 2]);
    expect(s.chat.lastSaid().waiting).toHaveLength(1);
  });

  // the third reading, 487 talks: what he said yes to was something else than what waited
  const Push = () => say('Push could go to tomorrow. Want me to move it?', { how: 'offer', name: 'move_session', from: '2026-12-24', to: '2026-12-25' });
  const saved = (s: Awaited<ReturnType<typeof setup>>) => s.e.actions().filter((a) => a.source !== 'import' && a.source !== 'system').map((a) => a.label);
  it.each<[string, ModelReply, [Line[], string?][]]>([
    ['he has the hour after all, and says yes to doing it now', Push(), [[[coach('Push could go to tomorrow. Want me to move it?'), me('hang on, I do have an hour')], 'd2'], [[coach('Then you have time. Shall we do push?'), me('yes')], 'd3']]],
    ['three talks later', Eat(), [[[coach('Maybe later then.'), me('what is my bench record?')], 'd2'], [[coach('A hundred and five.'), me('and my squat?')], 'd3'], [[coach('Have the skyr after training. Sound good?'), me('yes')], 'd4']]],
    ...['maybe later', "I'd rather not", 'skip that', 'I changed my mind', 'måske senere'].flatMap((no) => [undefined, 'd2'].map((id): [string, ModelReply, [Line[], string?][]] =>
      [`"${no}", handed over: ${!!id}`, Water(), [[[coach('Three litres. Want that?'), me(no)], id], [[coach('Fair. Just drink a bit more. Okay?'), me('yes')], 'd3']]])),
    ['a target for another thing, right after the offer', say('180 g of protein would suit you. Want that?', protein), [[[coach('Deadlift moved well. Want to go up to one eighty?'), me('yes')], 'd2']]],
    ['doing it, right after the offer to move it', Push(), [[[coach('Want to do push now?'), me('yes')], 'd2']]],
  ])('a yes to something else saves nothing, the Coach reads it: %s', async (_, answer, turns) => {
    const s = await first(answer, ...turns);
    expect(saved(s)).toEqual([]);
    expect(s.asked.at(-1)!.text).toContain('yes');
  });

  it.each([
    ['Protein to one eighty?', { ...before, protein: 180 }],
    ['Let us start with the protein, one eighty. Okay?', { ...before, protein: 180 }],
    ['Calories first, twenty two hundred?', { ...before, kcal: 2200 }],
    ['Twenty-two hundred calories, one eighty protein and three litres. Okay?', { kcal: 2200, protein: 180, waterMl: 3000 }],
  ])('of three that wait, "%s" and a yes sets what was asked, and the rest still waits', async (q, after) => {
    const s = await first(three, [[coach(q), me('yes')], 'd2']);
    expect(targets(s)).toEqual(after);
    expect(s.chat.lastSaid().waiting).toHaveLength(q.startsWith('Twenty') ? 0 : 2);
  });

  it('two asked one after the other are both done, the second by the Coach', async () => {
    const s = await setup([three, say('Set.', { ...water, how: 'do' })]);
    await play(s, [[me('what should I change?')], 'd1'], [[coach('Protein to one eighty?'), me('yes')], 'd2'], [[coach('And the water to three litres?'), me('yes')], 'd3']);
    expect([targets(s), s.asked.length]).toEqual([{ ...before, protein: 180, waterMl: 3000 }, 2]);
  });

  it.each(['no, I just ate', "no, don't save that", 'nej, gem det ikke'])('"%s" turns the offer down, handed over or not, and what comes next is written down', async (no) => {
    for (const id of [undefined, 'd2']) {
      const s = await first(Eat(), [[coach('Skyr, 500 grams. Add it?'), me(no)], id], [[coach('Okay. Bench next.'), me("yeah let's go")], 'd3'], [[me('I just drank 500 ml of water')], 'd4']);
      expect([s.eaten('Skyr'), s.e.all('water').length, s.chat.lastSaid().waiting]).toEqual([[400], 1, []]);
    }
    // both in one breath; "no, I just ate, and I drank …" is for the model
    if (no.includes('ate')) return;
    const s = await first(Eat(), [[coach('Skyr, 500 grams. Add it?'), me(no), me('I just drank 500 ml of water'), coach('Good.')]]);
    expect([s.eaten('Skyr'), s.e.all('water').length, s.chat.lastSaid().waiting]).toEqual([[400], 1, []]);
  });

  it('after a quick log, "yeah" to a line without a question is about the log', async () => {
    const s = await first(Water(), [[coach('Three litres. Want that?'), me('I just ate 500 grams of skyr')], 'd2'], [[coach('Skyr is in, 55 grams of protein.'), me('yeah')], 'd3']);
    expect(targets(s)).toEqual(before);
  });

  it('a correction in between leaves the question standing for the Coach', async () => {
    const s = await setup([Water(), say('Set.', { ...water, how: 'do' })]);
    await play(s, [[me('what should I change?')], 'd1'], [[coach('Three litres. Want that?'), me('I just ate 500 grams of skyr')], 'd2'], [[coach('In.'), me('no, it was 400 grams')], 'd3'], [[coach('Changed. So, the three litres?'), me('yes')], 'd4']);
    expect([targets(s).waterMl, s.eaten('Skyr'), s.asked.length]).toEqual([3000, [400, 400], 2]);
  });

  it.each(['For losing half a kilo or so a week: 2,200 kcal and 180 g protein. Want me to set both?', 'With three or four sessions a week you need 2,200 kcal and 180 g protein. Want me to set both?'])('"%s" is no choice, typed or aloud', async (text) => {
    const s = await first(say(text, kcal, protein), [[coach('2,200 and 180. Set both?'), me('yes')], 'd2']);
    expect(targets(s)).toEqual({ ...before, kcal: 2200, protein: 180 });
    const typed = await setup([say(text, kcal, protein)]);
    for (const x of ['what should I eat to lose fat?', 'yes']) { typed.chat.mine(x); await typed.chat.answer(x); }
    expect(targets(typed)).toEqual({ ...before, kcal: 2200, protein: 180 });
  });

  it('a yes to what the voice asked while they waited is not a yes to the offer that landed meanwhile', async () => {
    const wait = gate(), s = await setup([wait.wait, nothing(), say('Set.', { ...water, how: 'do' })]);
    s.live.start();
    s.live.heard([me('should I drink more?')], 'd1'); await settle();
    s.live.heard([coach('Let me see. Is the shoulder okay today?')]);
    wait.open(Water()); await s.live.done();
    s.live.heard([me('yes')], 'd2'); await s.live.done();
    expect(targets(s)).toEqual(before);
    expect(s.asked.at(-1)!.req.turns.at(-2)!.text).toContain('shoulder okay');
    s.live.heard([coach('Good. And the water, three litres?'), me('yes')], 'd3'); await s.live.done();
    expect(targets(s).waterMl).toBe(3000);
  });

  it('a yes typed after the voice asked something else saves nothing by itself', async () => {
    const s = await first(say('Want me to log 500 ml of water?', { how: 'offer', name: 'log_water', ml: 500 }), [[coach('Ready for bench?')]]);
    s.live.stop(); await s.live.done();
    s.chat.mine('yes'); await s.chat.answer('yes');
    expect([s.e.all('water').length, s.asked.length]).toEqual([0, 2]);
  });

  it('a plan change that waits is not made on a yes to something else', async () => {
    const s = await first(say('Push could go to tomorrow. Want me to move it?', { how: 'offer', name: 'move_session', from: '2026-12-24', to: '2026-12-25' }), [[coach('How is the energy, ready for push now?'), me('yes')], 'd2']);
    expect([s.e.actions().filter((a) => a.source === 'coach'), s.chat.lastSaid().waiting.length]).toEqual([[], 1]);
  });

  it('"no, Saturday" after a quiet yes to a move is about that move, not the one before', async () => {
    const move = (how: string, from: string, to: string) => ({ how, name: 'move_session', from: `2026-12-${from}`, to: `2026-12-${to}` });
    const s = await setup([say('Push could go to tomorrow. Want me to move it?', move('offer', '24', '25')), say('Saturday it is.', move('do', '25', '26'))]);
    await play(s, [[me('move legs to Sunday')], 'd1'], [[coach('Done.'), me('what about push?')], 'd2'], [[coach('Push could go to tomorrow. Move it?'), me('yes'), coach('Done.')]], [[me('no, Saturday')], 'd3']);
    expect([s.e.actions().filter((a) => a.source === 'coach').length, s.chat.lastSaid().waiting]).toEqual([3, []]);
  });

  it('more words to a plan join it, also asked politely', async () => {
    const plan = gate(), s = await setup([plan.wait]);
    s.live.start();
    s.live.heard([me(PLAN)], 'd1'); await settle();
    for (const [x, joins] of [['can you make it three days a week?', true], ['could we do three days instead?', true], ['and what about my shoulder?', false], ['can you log 500 ml of water?', false]] as const) expect([x, s.chat.thinksLong(x)]).toEqual([x, joins]);
    plan.open(say('Four days.')); await s.live.done();
  });

  it.each([['set my protein to one eighty', protein, { ...before, protein: 180 }], ['set the water to three litres', water, { ...before, waterMl: 3000 }]])('"%s" is an order, in words as in figures', async (text, change, after) => {
    const s = await setup([say('Done.', { ...change, how: 'do' })]);
    await play(s, [[me(text)], 'd1']);
    expect(targets(s)).toEqual(after);
  });

  it('two answers that land together both keep what they offered', async () => {
    const plan = gate(), look = gate(), s = await setup([plan.wait, look.wait]);
    s.live.start();
    s.live.heard([me(PLAN)], 'd1'); await settle();
    s.live.heard([me('I had a burger for lunch at the airport'), coach('Nice.')]); await settle();
    plan.open(say('For that plan protein should be 180. Set it?', protein)); await settle();
    look.open(say('In.', { ...skyr, food: 'Burger', amount: 1, unit: 'piece', kcal: 600, protein: 30 })); await s.live.done();
    expect(s.chat.lastSaid().waiting).toHaveLength(1);
    s.live.heard([coach('Your protein should go to 180 for that plan. Set it?'), me('yes')], 'd3'); await s.live.done();
    expect(targets(s).protein).toBe(180);
  });
});

it('fits every message in what the voice takes, without links and marks', () => {
  const long = parts('This is a sentence about training. '.repeat(120));
  expect(long.length).toBeGreaterThan(2);
  expect(Math.max(...long.map((x) => x.length))).toBeLessThanOrEqual(1300);
  expect(parts('x'.repeat(3000)).every((x) => x.length <= 1300)).toBe(true);
  expect(forVoice({ id: 'a', role: 'co', at: 0, text: '**Five grams**[1] a day.\n- see https://example.com/x' })).toBe('Five grams a day.\nsee');
});

// Omar, 24 Dec: "I'm very tired today. What can I skip but still get the most effective thing?" Typed between two sets, or said
describe('tired in the middle of a workout', () => {
  const TIRED = "I'm very tired today. What can I skip but still get the most effective thing?";
  const step = (change: string, exercise: string, to = '') => ({ change, routine: '', exercise, to, when: 'today', why: '', told: 'no' });
  const inPush = async (question: string) => {
    const read: string[] = [];
    const s = await setup([(plan) => { read.push(plan(step('numbers', 'overhead press', '1 set')), plan(step('remove', 'incline dumbbell press'))); return say(`Keep the bench, it is still going up. One set of overhead press, and leave out the incline press. ${question}`); }, say('Go get it.'), say('Go get it.')]);
    const { ops, id } = startRoutine({ routine: routineList(s.e.allRecords()).find((x) => x.name === 'Push')!, records: s.e.allRecords(), now: NOON, day: '2026-12-24' });
    await s.e.commit({ type: 'session.start', label: 's', ops });
    const left = () => Object.fromEntries(setsOf(s.e.allRecords(), id).map((g) => [g.slot.exerciseId, g.sets.filter((x) => !x.done).length]));
    const tick = () => s.e.commit({ type: 'set.tick', label: 't', ops: tickSet({ session: s.e.get<'session'>(id)!, set: setsOf(s.e.allRecords(), id)[0].sets.find((x) => !x.done)!, done: { kg: 92.5, reps: 7 }, now: NOON }) });
    await tick();
    expect(left()).toEqual(full);
    return { ...s, left, read, tick };
  };
  const full = { 'bench-press': 2, 'overhead-press': 2, 'incline-db-press': 2 }, short = { 'bench-press': 2, 'overhead-press': 1 };

  it('typed: the workout and the week are in front of the Coach, and one yes changes today, also after another set; one Undo brings it back', async () => {
    const s = await inPush('Want me to set it like that?');
    s.chat.mine(TIRED); await s.chat.answer(TIRED);
    for (const part of ['OPEN WORKOUT: Push', 'tomorrow, Friday 2026-12-25: wrestling', '"What can I skip?"']) expect(s.asked[0].req.system).toContain(part);
    expect(s.read.every((x) => x.startsWith('READY'))).toBe(true);
    expect(s.left()).toEqual(full);
    await s.tick();
    s.chat.mine('yes'); await s.chat.answer('yes');
    expect([s.left(), s.asked.length]).toEqual([{ ...short, 'bench-press': 1 }, 1]);
    const answer = s.chat.msgs.at(-1)!;
    expect(await s.chat.undo(answer.id, answer.a!.did[0].actionId)).toBe(true);
    expect(s.left()).toEqual({ ...full, 'bench-press': 1 });
  });

  it('typed: a yes after something else was asked is read by the Coach', async () => {
    const s = await inPush('Want me to set it like that?');
    for (const text of [TIRED, 'is my shoulder better?', 'yes']) { s.chat.mine(text); await s.chat.answer(text); }
    expect([s.left(), s.asked.length]).toEqual([full, 3]);
  });

  it.each([
    ['Want me to set it like that?', true], ['Want me to skip those?', true], ['Skip the incline press and do one set of overhead?', true], ['Should I take them out?', true], ['Want me to apply that?', true], ['Want me to make that change for today?', true], ['Want me to apply this shorter version?', true], ['Sound good?', true],
    // half of it, or something else: the Coach reads the yes
    ['Skip the incline press?', false], ['Ready for bench?', false],
  ])('said: "%s" and a yes', async (q, does) => {
    const s = await inPush('Want me to set it like that?');
    await play(s, [[me(TIRED)], 'd1'], [[coach(`Keep the bench, it's still going up. One set of overhead press, and leave out the incline. ${q}`), me('yes')], 'd2']);
    expect([s.left(), s.asked.length]).toEqual(does ? [short, 1] : [full, 2]);
  });
});
