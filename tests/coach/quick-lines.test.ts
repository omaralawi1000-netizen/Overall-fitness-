// The outside check of quick logging (25 Dec), line by line: what is a plan and not a meal, a nap and not the night, a
// correction and not a second plate. And the everyday lines that must be instant.
import { describe, expect, it, vi } from 'vitest';
import { CHAT_KEYS, coachChat, type Kept } from '../../src/coach/chat';
import { unfinished, type QuickAsk } from '../../src/coach/quick-log';
import { newTalk, type Talk } from '../../src/coach/send';
import type { FoodLog, Water } from '../../src/engine/model';
import { startSession } from '../../src/engine/workout';
import { knownNights } from '../../src/health/sleep';
import { fresh, TZ } from '../engine/helpers';

const no = (user: string, name: string) => /^\d+/u.exec(user.split('\n').find((l) => l.replace(/^\d+ /u, '').startsWith(name))!)![0];
const lasagne: QuickAsk = async ({ user }) => ({ text: `${no(user, 'Lasagne')}|?||350|dinner`, usd: 0.003, ms: 900 });
const NO: QuickAsk = async () => ({ text: 'NO', usd: 0.003, ms: 900 });

/** a day at 12:00, 2 November; `asks`: what the Coach says to anything */
async function day(o: { quick?: QuickAsk; asks?: string; hour?: number; talk?: Partial<Talk> } = {}) {
  const f = await fresh(), map = new Map<string, unknown>(o.talk ? [[CHAT_KEYS.talk, { ...newTalk(), ...o.talk }]] : []), kept: Kept = { get: <T>(k: string, d: T) => (map.has(k) ? structuredClone(map.get(k)) as T : d), put: (k, v) => { map.set(k, structuredClone(v)); } };
  const hours = ((o.hour ?? 12) - Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(f.c.now())));
  if (hours > 0) f.c.tick(hours * 3_600_000);
  let coach = 0, helper = 0;
  const chat = coachChat({ engine: () => f.e, kept, lang: () => 'en', tz: () => TZ, now: f.c.now,
    ask: async () => { coach++; return { reply: { say: o.asks ?? 'The Coach.', actions: [] }, usd: 0.05, ms: 0 }; },
    quick: async (q, x) => { helper++; return (o.quick ?? NO)(q, x); } });
  const log = () => f.e.allRecords().filter((r): r is FoodLog | Water => !r.deleted && (r.kind === 'food' || r.kind === 'water')).map((r) => (r.kind === 'water' ? `water ${r.ml}` : `${r.name.split(',')[0].split(' ')[0]} ${Math.round(r.grams ?? r.ml ?? 0)}`)).sort();
  /** who answered: the phone alone, the helper, or the Coach */
  const say = async (text: string) => {
    const was = [coach, helper], m = chat.mine(text); f.c.tick(2_000);
    await chat.answer(text, undefined, { of: m.id }); f.c.tick(60_000);
    return coach > was[0] ? 'Coach' : helper > was[1] ? 'helper' : 'phone';
  };
  return { ...f, chat, say, log, last: () => chat.msgs.at(-1)!.text.split('\n')[0] };
}

describe('a plan or a favour is not a meal', () => {
  it.each(['I’m having 200 g chicken and 250 g rice for dinner', '200 g rice for dinner', 'Can you save 200 g chicken for dinner?', 'Kan du gemme 200 g kylling til aftensmad?', 'save 200 g chicken', '500 g skyr at home', '500 g skyr hjemme'])('at noon: %s', async (text) => {
    const d = await day();
    expect(await d.say(text)).toBe('Coach');
    expect(d.log()).toEqual([]);
  });
  it.each([['I’m having 200 g chicken and 250 g rice for dinner', 19], ['log 200 g chicken for dinner', 12], ['I had 500 g skyr at home', 12], ['200 g chicken for lunch', 12]] as const)('but it is when the meal is there, or he says so: %s, at %i:00', async (text, hour) => {
    const d = await day({ hour });
    expect(await d.say(text)).toBe('phone');
    expect(d.log()).not.toEqual([]);
  });
});

describe('“About how many grams of lasagne?” closes', () => {
  const open = async () => { const d = await day({ quick: lasagne, hour: 18 }); await d.say('lasagne for dinner'); expect(d.last()).toMatch(/how many grams of lasagne/iu); return d; };
  it('“8” in a workout is not 8 grams, and the next day nor is 350', async () => {
    const gym = await open();
    await gym.e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: gym.c.now(), day: '2026-11-02', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [1, 2].map(() => ({ planned: { kg: 92.5, reps: 6 } })) }] }).ops });
    await gym.say('8'); await gym.say('350');
    expect(gym.log()).toEqual([]);
    const later = await open(); later.c.tick(20 * 3_600_000);
    await later.say('8'); await later.say('350'); await later.say('yes');
    expect(later.log()).toEqual([]);
  });
  it.each([['3 eggs', ['Æg 165']], ['500 ml water', ['water 500']]])('something else to log meanwhile is instant: %s', async (text, left) => {
    const d = await open();
    expect(await d.say(text)).toBe('phone');
    expect(d.log()).toEqual(left);
    // and the question is gone with it: a "yes" to something else is no lasagne
    await d.say('yes');
    expect(d.log()).toEqual(left);
  });
  it('the Coach saying something by itself closes it too', async () => {
    const d = await open();
    d.chat.lead('You are 600 kcal under today.');
    await d.say('yes');
    expect(d.log()).toEqual([]);
  });
});

describe('a nap is not the night', () => {
  const night = async (hour: number) => {
    const d = await day({ hour }), end = d.c.now() - 10 * 3_600_000;
    await d.e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ op: 'create', record: { id: 'w1', kind: 'sleep', at: end, tz: TZ, day: '2026-11-02', start: end - 450 * 60_000, end, minutes: 450, hcId: 'x', app: 'watch' } }] as never });
    return { ...d, minutes: () => knownNights(d.e.allRecords(), { today: '2026-11-02', now: d.c.now(), tz: TZ }).nights.map((n) => n.minutes) };
  };
  it.each(['sov fra 13 til 17', 'I slept from 1 to 5', 'I slept 3 hours', 'sov 3 timer', 'slept 4 hours this afternoon'])('at 18:00, with a night from the watch: %s', async (text) => {
    const d = await night(18);
    expect(await d.say(text)).toBe('Coach');
    expect(d.minutes()).toEqual([450]);
  });
  it.each([['slept 1 to 9', 480], ['went to bed at 1 and woke up at 8', 420], ['slept bad, 5 hours', 300], ['I only got 6 hours', 360], ['sov 7 timer', 420]] as const)('in the morning it is the night: %s', async (text, minutes) => {
    const d = await day({ hour: 9 });
    expect(await d.say(text)).toBe('phone');
    expect(knownNights(d.e.allRecords(), { today: '2026-11-02', now: d.c.now(), tz: TZ }).nights.map((n) => n.minutes)).toEqual([minutes]);
  });
});

describe('a correction is not a second plate', () => {
  it.each(['300 g rice', 'I meant 300 g rice', 'Sorry, it was 300 g rice', 'Wait, no, 300 g rice', 'Hov, det var 300 g ris'])('after water: %s', async (text) => {
    // a helper that would write it down as one more plate
    const d = await day({ quick: async ({ user }) => ({ text: `${no(user, 'Rice, white, cooked')}|||300|`, usd: 0.003, ms: 900 }) });
    await d.say('200 g rice'); await d.say('500 ml water'); await d.say(text);
    expect(d.log()).toEqual(['Ris 200', 'water 500']);
  });
  it('and one tap makes it the new amount', async () => {
    const d = await day();
    await d.say('200 g rice'); await d.say('500 ml water'); await d.say('300 g rice');
    const m = d.chat.msgs.at(-1)!;
    expect(m.text).toMatch(/^You logged 200 g rice .*Change it to 300 g\?/u);
    await d.chat.apply(m.id);
    expect(d.log()).toEqual(['Ris 300', 'water 500']);
  });
});

it.each(['I had 200 g rice, raw, with some chicken', 'I had 200 g rice (raw) with some chicken', 'I had some chicken with 200 g rice raw.'])('raw is heard next to a comma, a bracket and a full stop: %s', async (text) => {
  const d = await day({ quick: async ({ user }) => ({ text: `${no(user, 'Rice, white, raw')}|||200|\n${no(user, 'Chicken breast, cooked')}|?||120|`, usd: 0.003, ms: 900 }) });
  expect(await d.say(text)).toBe('helper');
  const kcal = d.e.allRecords().filter((r): r is FoodLog => r.kind === 'food').reduce((s, r) => s + (r.nutrients.kcal ?? 0), 0);
  expect(kcal).toBeGreaterThan(850);
});

describe('instant, whatever the Coach just asked', () => {
  it.each(['200 g skyr', '3 eggs', '500 ml water', '500 g skyr and 200 g blueberries', 'so I had 200 g skyr', 'one more banana', 'another banana', 'en banan mere', 'jeg spiste 200 g skyr for 10 minutter siden'])('%s', async (text) => {
    const d = await day({ asks: 'Good. How did the training go?' });
    await d.say('I feel good today');
    expect(await d.say(text)).toBe('phone');
    expect(d.log()).toHaveLength(text.includes('blueberries') ? 2 : 1);
  });
  it.each([['What will you have for dinner?', '200 g chicken'], ['Shall I log the skyr?', '200 g skyr'], ['How much rice do you want in the plan?', '200 g rice']])('but a line that may be the answer is not simply logged: %s', async (asks, text) => {
    const d = await day({ asks });
    await d.say('I feel good today');
    expect(await d.say(text)).toBe('Coach');
    expect(d.log()).toEqual([]);
  });
  it('“no, 300 g” is about his food, also when the Coach’s answer to an older line ends in a question', async () => {
    const f = await fresh(); let go = () => {}, asked = false;
    const map = new Map<string, unknown>(), chat = coachChat({ engine: () => f.e, kept: { get: (k, d) => (map.has(k) ? map.get(k) as typeof d : d), put: (k, v) => { map.set(k, structuredClone(v)); } }, lang: () => 'en', tz: () => TZ, now: f.c.now, quick: NO,
      ask: () => new Promise((r) => { asked = true; go = () => r({ reply: { say: 'Good. How did the training go?', actions: [] }, usd: 0.05, ms: 0 }); }) });
    const said = (text: string) => { const m = chat.mine(text); f.c.tick(2_000); return chat.answer(text, undefined, { of: m.id }); };
    const slow = said('why am I so tired lately'); await said('200 g rice'); await vi.waitFor(() => expect(asked).toBe(true)); go(); await slow;
    const r = await said('no, 300 g');
    expect(r.ok && r.msg.text).toMatch(/200 → 300 g/u);
  });
});

it.each([['no, 300 g', false], ['nej, 300 g', false], ['no, 250 ml', false], ['90 for 8, 8, 7', false], ['500 g skyr and', true], ['200 g skyr, 100 g', true]])('the mic waits for more only when there is more to come: %s', (text, waits) => {
  expect(!!unfinished(text)).toBe(waits);
});

it('with a pasted page in the talk, a food line goes to the Coach and its guard, not to the helper', async () => {
  const d = await day({ talk: { untrusted: true } });
  expect([await d.say('200 g chicken and 100 g rice'), await d.say('lasagne for dinner')]).toEqual(['Coach', 'Coach']);
  expect(d.log()).toEqual([]);
});

it('the mic knows which lines are logged at once and which are for the Coach, and saves nothing by asking', async () => {
  const d = await day();
  const at = (x: string) => d.chat.logs(x);
  expect(['500 g skyr', 'lasagne and a coffee', 'I weigh 82.4', '2 glasses of water'].filter((x) => !at(x))).toEqual([]);
  await d.say('500 g skyr');
  expect(at('no, 300 g')).toBe(true);
  expect(['How did I sleep?', 'My shoulder hurts, what should I skip', "yes I'm coming", 'make my week easier'].filter(at)).toEqual([]);
  expect(d.log()).toEqual(['Skyr 500']);
});

describe('the way it is really typed', () => {
  it.each([
    ['300g skyr w/ 100g blueberries', ['Skyr 300', 'Blåbær 100']], ['3 æg n 2 skiver rugbrød', ['Rugbrød 90', 'Æg 165']],
    ['4 eggs 2 slices rye bread', ['Rugbrød 90', 'Æg 220']], ['just ate 6 eggs lol', ['Æg 330']],
    ['1 liter of water during practice', ['water 1000']],
  ])('%s', async (text, left) => {
    const d = await day({ hour: 19 });
    expect(await d.say(text)).toBe('phone');
    expect(d.log()).toEqual([...left].sort());
  });
  it('“igår” is yesterday', async () => {
    const d = await day();
    expect(await d.say('igår 3 æg')).toBe('phone');
    expect(d.e.allRecords().filter((r) => r.kind === 'food').map((r) => (r as FoodLog).day)).toEqual(['2026-11-01']);
  });
  it('a drink with no amount is a bottle or a glass, not a question', async () => {
    const d = await day({ quick: async ({ user }) => ({ text: `${no(user, 'Protein shake, ready')}|?||330|`, usd: 0.003, ms: 900 }) });
    expect(await d.say('proteinshake efter træning')).toBe('helper');
    expect(d.log()).toEqual(['Proteinshake 343']); // 330 ml of it, in grams
  });
  it('the scale, and a night in two times', async () => {
    const d = await day({ hour: 8 });
    await d.e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ op: 'create', record: { id: 'w', kind: 'bodyweight', at: d.c.now() - 5 * 86_400_000, tz: TZ, day: '2026-10-28', kg: 83.5 } }] } as never);
    expect(await d.say('scale says 83.9')).toBe('phone');
    expect(await d.say('went to bed at 23 woke up 6:30')).toBe('phone');
    expect(d.e.allRecords().flatMap((r) => (r.kind === 'bodyweight' && r.id !== 'w' ? [r.kg] : []))).toEqual([83.9]);
    expect(knownNights(d.e.allRecords(), { today: '2026-11-02', now: d.c.now(), tz: TZ }).nights.map((n) => n.minutes)).toEqual([450]);
  });
});
