// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { coachChat } from '../../src/coach/chat';
import { readReply } from '../../src/coach/coach';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord, Op } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { fresh, TZ } from '../engine/helpers';

/** "What can I eat right now?" (Omar, 29 Dec): the Coach decides, the app counts, one tap logs it. `calls` is what the AI asks of the app. */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });
const D = '2026-11-20';
let n = 0;
const food = (name: string, kcal: number, protein: number, meal: string, day: string, time: string, grams = 200): Op => ({ op: 'create', record: { id: `fd${n++}`, kind: 'food', at: Date.parse(`${day}T${time}:00+01:00`), tz: TZ, day, meal, name, dataSource: 'own', portion: { amount: grams, unit: 'g' }, grams, nutrients: { kcal, protein } } as unknown as NewRecord });
const goal = (kcal: number): Op => ({ op: 'create', record: { id: 'settings', kind: 'settings', units: { weight: 'kg', length: 'cm', distance: 'km' }, language: 'en', dayStartHour: 4, weekStart: 1, restDefaultSec: 120, targets: { kcal, protein: 180 } } as unknown as NewRecord });
/** three weeks of the same days */
const DAYS = Array.from({ length: 20 }, (_, i) => addDays(D, -1 - i)).flatMap((d, i) => [
  food('Skyr', 160, 27, 'breakfast', d, '08:00', 250), food('Oats', 220, 8, 'breakfast', d, '08:00', 60), food('Chicken and rice', 620, 50, 'lunch', d, '12:30', 450),
  i % 2 ? food('Spaghetti bolognese', 780, 42, 'dinner', d, '18:30', 500) : food('Salmon and potatoes', 690, 40, 'dinner', d, '18:30', 480), food(i % 2 ? 'Banana' : 'Rye bread with cheese', i % 2 ? 105 : 240, i % 2 ? 1 : 11, 'snack', d, '15:00', 120)]);
type Call = { thing: string; to: string; told?: string; change?: string };
async function phone(o: { at?: string; key?: boolean; ops?: Op[]; lang?: 'en' | 'da' } = {}) {
  const { e, c } = await fresh(); engines.push(e); c.set(Date.parse(`${D}T${o.at ?? '12:10'}:00+01:00`));
  if ((o.ops ?? DAYS).length) expect(await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: o.ops ?? DAYS })).toMatchObject({ status: 'saved' });
  let calls: Call[] = [], words = 'Here you go.'; const answers: string[] = [], notes: string[] = []; let asked = 0;
  const ask = (async (_model: string, _req: unknown, _effort: string, x?: { plan?: { note: string; run: (t: string, i: unknown) => string } }) => {
    asked++; const plan = x?.plan;
    if (o.key) for (const k of calls) answers.push(plan!.run('do_in_app', { change: k.change ?? 'eat', thing: k.thing, to: k.to, when: '', told: k.told ?? 'no' }));
    if (plan) notes.push(plan.note);
    const read = readReply({ say: words, actions: [], show: 'none', sources: [] });
    return o.key && !('error' in read) ? { reply: read.reply, usd: 0, ms: 0 } : { error: 'KEY CARD', usd: 0, ms: 0 };
  }) as never;
  const kept = new Map<string, string>();
  const chat = coachChat({ engine: () => e, kept: { get: <T,>(k: string, d: T) => (kept.has(k) ? JSON.parse(kept.get(k)!) as T : d), put: (k, v) => { kept.set(k, JSON.stringify(v)); } }, ask, lang: () => o.lang ?? 'en', tz: () => TZ, now: c.now, hasKey: () => !!o.key });
  const say = async (text: string, ai: Call[] = [], w = 'Here you go.') => {
    calls = ai; words = w; c.tick(60_000); const m = chat.mine(text), r = await chat.answer(text, undefined, { of: m.id });
    if (!r.ok) return { id: '', text: r.error, meals: [] as string[], did: [] as string[] };
    return { id: r.msg.id, text: r.msg.text, meals: (r.msg.a?.meals ?? []).map((x) => x.label), did: r.msg.a!.did.map((d) => d.label) };
  };
  const card = (id: string) => chat.msgs.find((x) => x.id === id)!.a!;
  const log = () => e.allRecords().flatMap((r) => (r.kind === 'food' && !r.deleted && r.day === D ? [`${r.meal} ${r.name.split(',')[0]} ${r.portion.amount}`] : []));
  return { e, c, chat, say, card, log, answers, notes, asked: () => asked };
}
const kcalOf = (labels: string[]) => labels.map((x) => Number(/([\d.,]+) kcal$/u.exec(x)![1].replace(/[.,]/gu, '')));

describe('with the Coach', () => {
  const IDEAS = [{ thing: 'Your usual lunch', to: 'usual lunch' }, { thing: 'Omelette', to: '3 eggs, 50 g feta, 100 g rye bread' }];
  it('some of his and some of its own, each a button, counted by the app; nothing is logged yet', async () => {
    const p = await phone({ key: true, ops: [...DAYS, goal(2900)] }), r = await p.say('hey so um what can I eat right now, I trained and stuff', IDEAS);
    expect(r.meals).toHaveLength(2); expect(r.meals[0]).toBe('Your usual lunch · 620 kcal'); expect(kcalOf(r.meals)[1]).toBeGreaterThan(300);
    expect(p.answers[1]).toMatch(/Counted by the app: .+egg/iu); expect(p.answers[1]).toContain('of 2900 kcal'); expect(p.log()).toEqual([]); expect(r.text).toBe('Here you go.');
  });
  it('one tap logs it with Undo, a second tap nothing, and taken back he can pick another', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', IDEAS), [a, b] = p.card(r.id).meals!;
    const both = await Promise.all([p.chat.eat(r.id, b.id), p.chat.eat(r.id, b.id)]);
    expect(both.filter((x) => x.ok)).toHaveLength(1); expect(p.log()).toHaveLength(3); expect((await p.chat.eat(r.id, a.id)).ok).toBe(false);
    expect(await p.chat.undoDetailed(r.id, p.card(r.id).did[0].actionId)).toBe('undone'); expect(p.log()).toEqual([]);
    expect((await p.chat.eat(r.id, a.id)).ok).toBe(true); expect(p.log()).toEqual(['lunch Chicken and rice 450']);
  });
  it('the same name again is another amount, not one more button', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', [{ thing: 'Omelette', to: '6 eggs' }, { thing: 'Omelette', to: '3 eggs' }]);
    expect(r.meals).toHaveLength(1); expect(kcalOf(r.meals)[0]).toBeLessThan(300);
  });
  it('a dish of his own keeps its own numbers, however much of it; one banana is as much as he had last', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', [{ thing: 'Big plate', to: '900 g chicken and rice' }, { thing: 'Same', to: 'Chicken and rice 225 g' }, { thing: 'Fruit', to: '1 banana' }, { thing: 'Gone', to: '2 eggs' }, { thing: 'Gone', to: 'drop' }]);
    expect(r.meals).toEqual(['Big plate · 1,240 kcal', 'Same · 310 kcal', 'Fruit · 105 kcal']);
  });
  it('no numbers of its own, and a food the app doesn’t know is said', async () => {
    const p = await phone({ key: true }); await p.say('what can I eat', [{ thing: 'Naan', to: 'naan 120 g = 350 kcal 11 protein' }, { thing: 'Odd', to: '100 g qwertyfood' }]);
    expect(p.answers[0]).toMatch(/^NOT POSSIBLE: .*the app counts them/u); expect(p.answers[1]).toMatch(/^NOT POSSIBLE: .*not in the food list: use the plain foods/u);
  });
  it('at most four buttons, and "clear" takes them away', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', ['1 egg', '2 eggs', '3 eggs', '4 eggs', '5 eggs'].map((to) => ({ thing: to, to })));
    expect(r.meals).toHaveLength(4); expect(p.answers[4]).toMatch(/plenty/u);
    expect((await p.say('hm, what else could I eat', [{ thing: 'A', to: '1 egg' }, { change: 'clear', thing: '', to: '' }])).meals).toEqual([]);
  });
  it('"the second one": it knows which they were, logs that, and the buttons go', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', IDEAS);
    const x = await p.say('hmm ok I’ll go with the second one I think', [{ ...IDEAS[1], told: 'yes' }], 'Good pick.');
    expect(p.notes.at(-1)).toContain('MEALS YOU SUGGESTED, in this order, none logged yet: Your usual lunch · 620 kcal'); expect(x.did).toHaveLength(1); expect(p.log()).toHaveLength(3); expect(p.card(r.id).meals).toBeUndefined();
    await p.say('thanks, and what now', []); expect(p.notes.at(-1)).not.toContain('MEALS YOU SUGGESTED');
  });
  it('one meal alone: "yes" is that one, once', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', IDEAS.slice(0, 1)); await p.say('yes'); expect(p.log()).toEqual(['lunch Chicken and rice 450']); expect(p.card(r.id).meals).toBeUndefined();
  });
  it.each(['what can I eat right now?', 'something sweet', 'I want something savoury', 'hvad kan jeg spise lige nu?', 'noget sødt', 'I’m hungry', 'something sweeter'])('the AI gets it, not the phone: %s', async (text) => {
    const p = await phone({ key: true }); await p.say(text, IDEAS); expect(p.asked()).toBeGreaterThan(0);
  });
  it('tapped the next morning it is eaten then', async () => {
    const p = await phone({ key: true }), r = await p.say('what can I eat', IDEAS); p.c.tick(20 * 3_600_000);
    expect((await p.chat.eat(r.id, p.card(r.id).meals![1].id)).ok).toBe(true); expect(p.log()).toEqual([]);
    expect(p.e.allRecords().filter((x) => x.kind === 'food' && x.day === addDays(D, 1))).toHaveLength(3);
  });
});

describe('without a key', () => {
  it('2,000 kcal left at noon is a normal lunch', async () => {
    const p = await phone({ ops: [...DAYS, goal(2400), food('Skyr', 160, 27, 'breakfast', D, '08:00', 250), food('Oats', 220, 8, 'breakfast', D, '08:00', 60)] }), r = await p.say('what about if I have like 2,000 calories, what can I eat right now?');
    expect(r.text).toContain('You have 2,020 kcal left today.'); expect(r.meals[0]).toBe('Chicken and rice · 620 kcal'); expect(Math.max(...kcalOf(r.meals))).toBeLessThan(900); expect(p.asked()).toBe(0);
    await p.chat.eat(r.id, p.card(r.id).meals![0].id); expect(p.log()).toContain('lunch Chicken and rice 450');
  });
  it.each([['something sweet', /^(?:Skyr|Banana)/u], ['jeg har lyst til noget sødt', /^(?:Skyr|Banana)/u], ['I want something savoury', /Chicken|Rye|Salmon|Spaghetti|Oats/u]])('%s', async (text, want) => {
    const p = await phone(), r = await p.say(text); expect(r.meals.length).toBeGreaterThan(0); for (const x of r.meals) expect(x).toMatch(want);
  });
  it('80 kcal left, or past it already: the light things, said plainly', async () => {
    for (const [kcal, says] of [[1080, 'You have 80 kcal left today.'], [1000, 'You’re at your calories for today.'], [900, 'You’re 100 kcal over today’s calories.']] as const) {
      const p = await phone({ at: '20:30', ops: [...DAYS, goal(kcal), food('Pizza', 1000, 40, 'dinner', D, '18:00', 400)] }), r = await p.say('what can I eat?');
      expect(r.text).toContain(says); expect(Math.max(...kcalOf(r.meals))).toBeLessThan(300);
    }
  });
  it('over the day: nothing raw or that only goes with other food, the most filling first, and a plain word when his log has nothing small', async () => {
    const pork = Array.from({ length: 6 }, (_, i) => addDays(D, -1 - i)).flatMap((d) => [food('Pork, saddle, smoked, raw', 160, 26, 'dinner', d, '18:30', 150), food('Honey', 64, 0, 'breakfast', d, '08:00', 20), food('Skyr', 160, 27, 'breakfast', d, '08:00', 250), food('Potatoes', 150, 4, 'dinner', d, '18:30', 200)]), over = [goal(1500), food('Pizza', 1900, 80, 'lunch', D, '12:00', 700)];
    const r = await (await phone({ at: '20:30', ops: [...pork, ...over] })).say('what can I eat right now?'); expect(r.text).toContain('You’re 400 kcal over today’s calories.'); expect(r.meals).toEqual(['Skyr · 160 kcal']);
    const none = await (await phone({ at: '20:30', ops: [food('Lasagne', 800, 40, 'dinner', addDays(D, -1), '18:30'), ...over] })).say('what can I eat right now?'); expect(none.meals).toEqual([]); expect(none.text).toContain('skyr, an egg or some vegetables');
  });
  it('a meal is called what people call it: no "raw"', async () => {
    const r = await (await phone({ at: '18:10', ops: [food('Pork, saddle, smoked, raw', 300, 40, 'dinner', addDays(D, -1), '18:30')] })).say('what should I have for dinner?'); expect(r.meals).toEqual(['Pork, saddle, smoked · 300 kcal']);
  });
  it('no goal, or nothing written down today: no number about what is left', async () => {
    for (const ops of [DAYS, [...DAYS, goal(2900)]]) { const r = await (await phone({ at: '18:10', ops })).say('what should I have for dinner?'); expect(r.text).toBe('These are things you eat already.'); expect(r.meals[0]).toMatch(/Salmon|Spaghetti/u); }
  });
  it('a new user is told what it takes', async () => { const r = await (await phone({ ops: [] })).say('what can I eat?'); expect(r.meals).toEqual([]); expect(r.text).toMatch(/don’t know yet what you eat/u); });
  it('goes on: something else, no banana, the second one', async () => {
    const p = await phone(), a = await p.say('what can I eat right now'), b = await p.say('something else'); expect(b.meals.length).toBeGreaterThan(0); expect(b.meals.some((x) => a.meals.includes(x))).toBe(false);
    const c = await p.say('something sweet'), d = await p.say('I don’t have bananas'); expect(c.meals.join()).toContain('Banana'); expect(d.meals.join()).not.toContain('Banana');
    const e = await p.say('what can I eat right now'); await p.say('the second one'); expect(p.log()).toHaveLength(e.meals[1].includes(' and ') && !/Chicken|Salmon/u.test(e.meals[1]) ? 2 : 1);
  });
  it('in Danish', async () => { const r = await (await phone({ lang: 'da' })).say('hvad kan jeg spise lige nu?'); expect(r.text).toBe('Det her er ting, du spiser i forvejen.'); expect(r.meals[0]).toBe('Chicken and rice · 620 kcal'); });
  it.each(['what did I eat yesterday?', 'what should I eat before a comp?', 'how much protein should I eat a day?', 'I had something sweet', 'what should I eat to lose weight?', 'log something sweet', 'hvad spiste jeg i går?', '200 g skyr', 'a banana', 'can I eat the same thing every day?'])('is something else: %s', async (text) => {
    const r = await (await phone()).say(text); expect(r.meals).toEqual([]); expect(r.text).not.toMatch(/you eat already|spiser i forvejen/u);
  });
  it('in the middle of a talk without the chat too, and quick with years of food', async () => {
    const { e, c } = await fresh(); engines.push(e); c.set(Date.parse(`${D}T12:10:00+01:00`));
    await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: Array.from({ length: 1000 }, (_, i) => addDays(D, -1 - i)).flatMap((d) => ['breakfast', 'lunch', 'dinner', 'snack'].flatMap((m, k) => [food(`Dish ${m}`, 400, 30, m, d, `${8 + k * 4 - (k === 3 ? 5 : 0)}:00`.padStart(5, '0')), food(`Side ${m}`, 100, 3, m, d, '09:00')])) });
    const t = performance.now(), r = await send(e, newTalk(), 'what can I eat?', { now: c.now(), tz: TZ, lang: 'en', noKey: true, ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }) });
    expect(r.ok && r.answer.shown.meals?.length).toBe(3); expect(performance.now() - t).toBeLessThan(3000);
  });
});
