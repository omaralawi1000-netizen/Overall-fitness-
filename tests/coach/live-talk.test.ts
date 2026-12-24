// A live voice on the Coach's one conversation (src/coach/live-talk.ts), played through as real talks. Offline: the model is
// scripted, the person is the voice test's made-up one, `said` is what the voice is given to say and `known` what it is told.
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { CoachRequest, ModelReply } from '../../src/coach/coach';
import { forVoice, liveTalk, parts, type Line } from '../../src/coach/live-talk';
import type { Ask } from '../../src/coach/send';
import { Engine } from '../../src/engine/engine';
import { person } from '../../tools/voice-test/page/person';

const TZ = 'Europe/Copenhagen', NOON = Date.parse('2026-12-24T14:00:00+01:00');
type Action = ModelReply['actions'][number];
const say = (text: string, ...actions: object[]): ModelReply => ({ say: text, actions: actions as Action[] });
const me = (text: string): Line => ({ who: 'me', text }), coach = (text: string): Line => ({ who: 'coach', text });
const skyr = { how: 'do', name: 'log_food', food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 };

async function setup(answers: (ModelReply | Promise<ModelReply>)[], o: { empty?: true } = {}) {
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
    const got = await Promise.race([Promise.resolve(r), stopped]);
    return got === 'stopped' ? { error: 'stopped', usd: 0.01, ms: 1 } : { reply: got, usd: 0.01, ms: 1 };
  };
  const chat = coachChat({ engine: () => e, kept, ask, lang: () => 'en', tz: () => TZ, now: () => t });
  const said: { text: string; id: string | null }[] = [], known: string[] = [];
  const live = liveTalk({ chat, engine: () => e, now: () => t, tz: () => TZ, lang: () => 'en', say: (text, id) => said.push({ text, id }), know: (text) => known.push(text) });
  const eaten = (food: string) => e.all('food').filter((f) => !f.deleted && f.name === food && f.day === '2026-12-24').map((f) => f.portion.amount);
  return { e, chat, live, said, known, asked, eaten, kept, later: (ms: number) => { t += ms; } };
}
const settle = () => new Promise((r) => setTimeout(r, 150));
const gate = () => { let open!: (r: ModelReply) => void; const wait = new Promise<ModelReply>((r) => { open = r; }); return { open, wait }; };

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
    const { live, e, said, asked } = await setup([
      say('Warm up well and keep the weight where it feels normal.', fix),
      say('Four kilos by March is about 0.4 a week. Want me to set your target to 2,150?', kcal),
      say('It was a bit sore on the last bench set.', fix)]);
    live.start();
    live.heard([me('Hey. I had some skyr with blueberries before, and my shoulder was a bit sore on the last bench set.')], 'd1');
    await live.done();
    expect(asked[0].quick).toBe('none');
    expect(asked[0].req.system).toContain('live talk');
    expect(said[0].text).toMatch(/waits for their yes: .*3,?000/u);
    live.heard([me('I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.')], 'd2');
    live.heard([coach("I'll work through that."), me('Oh, and I just drank half a liter of water.')], 'd3');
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

  it('a quick log between the question and the yes does not lose the question', async () => {
    const { live, e, asked } = await setup([say('Want me to set your protein at 180?', { how: 'offer', name: 'set_target', key: 'protein', value: 180 })]);
    live.start();
    live.heard([me('is my protein good enough?')], 'd1');
    await live.done();
    live.heard([me('oh, and I just drank half a litre of water')], 'd2');
    await live.done();
    live.heard([coach('Logged. Shall I set your protein at one eighty?'), me('yes do that')], 'd3');
    await live.done();
    expect(e.all('settings')[0].targets.protein).toBe(180);
    expect(asked.length).toBeLessThanOrEqual(2);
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

it('fits every message in what the voice takes, without links and marks', () => {
  const long = parts('This is a sentence about training. '.repeat(120));
  expect(long.length).toBeGreaterThan(2);
  expect(Math.max(...long.map((x) => x.length))).toBeLessThanOrEqual(1300);
  expect(parts('x'.repeat(3000)).every((x) => x.length <= 1300)).toBe(true);
  expect(forVoice({ id: 'a', role: 'co', at: 0, text: '**Five grams**[1] a day.\n- see https://example.com/x' })).toBe('Five grams a day.\nsee');
});
