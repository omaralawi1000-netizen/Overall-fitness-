// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { ownWords, teaches, writtenOut } from '../../src/coach/learned-words';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import { dayKeyAt } from '../../src/engine/time';
import { fresh, TZ } from '../engine/helpers';

/** Omar, 29 Dec: "the coach can learn one time and then do it... learns also from my words and everything like that". */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });

type Act = Record<string, unknown>;
async function person(key = false) {
  const { e, c } = await fresh(); engines.push(e);
  c.set(Date.parse('2026-11-03T12:30:00+01:00'));
  await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ id: 'push', kind: 'routine', name: 'Push', items: [{ id: 'p1', exerciseId: 'bench-press', sets: 3, reps: [8, 8], kg: 80, restSec: 120 }] },
    { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 5: 'push' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} }].map((record) => ({ op: 'create', record })) } as never);
  let talk = newTalk(), helper = '', system = '', turn = '';
  const say = async (text: string, o: { ai?: Act[]; aiSay?: string; row?: string; lang?: 'en' | 'da' } = {}) => {
    c.tick(60_000); helper = ''; system = ''; turn = '';
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang: o.lang ?? 'en', noKey: !key, quick: async (q: { user: string }) => { helper = q.user.split('Line: ')[1]; return { text: o.row ?? 'NO', usd: 0, ms: 0 }; },
      ask: async (_m: string, req: { system: string; turns: { text: string }[] }) => { system = req.system; turn = req.turns.at(-1)!.text; return { reply: { say: o.aiSay ?? 'OK.', actions: (o.ai ?? []) as never }, usd: 0, ms: 0 }; } } as never);
    if (!r.ok) throw Error(r.error);
    return r.answer.shown;
  };
  const foods = () => e.all('food').filter((f) => !f.deleted).map((f) => `${f.name.split(',')[0]} ${f.portion.amount}`);
  return { e, c, say, foods, words: () => ownWords(e.allRecords(), dayKeyAt(c.now(), TZ, 4)).map((w) => `${w.say} = ${w.means}`), later: (days: number) => { c.tick(days * 86_400_000); talk = newTalk(); }, helper: () => helper, system: () => system, turn: () => turn, undo: () => e.undo(e.actions()[0].id) };
}
const SHAKE = 'when I say my shake, I mean 40 g whey with 300 ml milk';

describe('said once', () => {
  it.each([
    [SHAKE, 'my shake', '40 g whey with 300 ml milk'], ['by push I mean Friday\'s workout', 'push', "Friday's workout"], ['når jeg siger min shake, så mener jeg 40 g valleprotein og 300 ml mælk', 'min shake', '40 g valleprotein og 300 ml mælk'],
    ['hey coach whenever I say the usual bar I mean a Barebells salty peanut okay', 'the usual bar', 'a Barebells salty peanut'], ['my shake always means 40 g whey with 300 ml milk', 'my shake', '40 g whey with 300 ml milk'],
    ['I call 40 g whey with 300 ml milk my shake', 'my shake', '40 g whey with 300 ml milk'], ['med ben mener jeg torsdagens træning', 'ben', 'torsdagens træning'],
  ])('%s', (text, say, means) => expect(teaches(text)).toEqual({ say, means }));
  it.each(['my brother says the usual when he means a pizza', 'when I say my shake do you know what I mean?', 'when I say my shake, I mean 40 g whey, and log it now', 'by that I mean I was tired', 'by the way I mean it', 'I mean 200 g', 'my bench is 100 kg',
    'when I say heavy I mean not that', 'I had my shake', 'when my friend says bar he means a pub'])('not a word of his: %s', (text) => expect(teaches(text)).toBeUndefined());
  it.each([false, true])('kept with an Undo, and nobody is asked (key: %s)', async (key) => {
    const p = await person(key), r = await p.say(SHAKE);
    expect(r.text).toContain('remembered "my shake" means 40 g whey with 300 ml milk ·'); expect(r.did).toHaveLength(1); expect(p.system()).toBe('');
    expect(p.words()).toEqual(['my shake = 40 g whey with 300 ml milk']);
    expect(p.e.all('memory')[0]).toMatchObject({ text: '"my shake" means 40 g whey with 300 ml milk', scope: 'standing' });
    await p.undo(); expect(p.words()).toEqual([]);
  });
});

describe('used', () => {
  it.each([false, true])('days later, in a new talk, the phone knows it (key: %s)', async (key) => {
    const p = await person(key); await p.say(SHAKE); p.later(4);
    await p.say('I had my shake');
    expect(p.system()).toBe(''); expect(p.foods().join(' + ')).toBe("Valle protein pulver 40 + Letmælk 300");
  });
  it('in the middle of rambling the AI has the note, and the helper reads it written out', async () => {
    const p = await person(true); await p.say(SHAKE); p.later(4);
    await p.say('ugh what a day, the train was late and I only just got my shake down before practice, legs are dead honestly but whatever');
    expect(p.system()).toContain('"my shake" means 40 g whey with 300 ml milk');
    await p.say('I had my shake and some of that pasta thing');
    expect(p.helper() + p.system()).toMatch(/40 g whey with 300 ml milk/u);
  });
  it('the newest meaning wins, and there is one note', async () => {
    const p = await person(); await p.say(SHAKE); p.later(2); await p.say('when I say my shake I mean 30 g whey with water'); p.later(2);
    expect(p.words()).toEqual(['my shake = 30 g whey with water']); expect(p.e.all('memory').filter((m) => !m.deleted)).toHaveLength(1);
    await p.undo(); expect(p.words()).toEqual(['my shake = 40 g whey with 300 ml milk']);
  });
  it('forgotten or changed among the notes, it counts at once', async () => {
    const p = await person(); await p.say(SHAKE); const m = p.e.all('memory')[0];
    await p.e.commit({ type: 'coach.memoryEdit', label: 'x', source: 'tap', ops: [{ op: 'update', id: m.id, ifRev: m.rev, set: { text: '"my shake" means 50 g whey with 300 ml milk' } }] });
    await p.say('I had my shake'); expect(p.foods().join()).toMatch(/50/u);
    const now = p.e.all('memory')[0]; await p.e.commit({ type: 'coach.forget', label: 'x', source: 'tap', ops: [{ op: 'delete', id: now.id, ifRev: now.rev }] }); expect(p.words()).toEqual([]);
  });
  it.each(['half my shake', 'had two of my shakes today', 'I had two of my shake', 'my shake but with water today'])('what bends the word goes to the AI: %s', async (text) => {
    const p = await person(true); await p.say(SHAKE); await p.say(text); expect(p.system()).toContain('"my shake" means'); expect(p.foods()).toEqual([]);
  });
  it('a workout’s word is not in "push ups"', () => { const w = [{ id: 'a', say: 'push', means: "Friday's workout" }]; expect(writtenOut('20 push ups', w)).toBeUndefined(); expect(writtenOut('move push to sunday', w)).toBe("move Friday's workout to sunday"); });
  it('what the AI hears in a long story is kept in the same words, topic and all', async () => {
    const p = await person(true); await p.say(SHAKE);
    await p.say('oh and you know what, I switched it up lately so from now on if I tell you my shake it is the one with 50 g whey and oat milk 250 ml, just so you know', { ai: [{ how: 'do', name: 'remember', text: '"my shake" means 50 g whey with 250 ml oat milk', topic: 'about' }] });
    expect(p.words()).toEqual(['my shake = 50 g whey with 250 ml oat milk']); expect(p.e.all('memory').filter((m) => !m.deleted)).toHaveLength(1);
  });
});

describe('learned from a correction', () => {
  const log = (food: string, replaces = '') => ({ how: 'do', name: 'log_food', food, amount: 1, unit: 'piece', kcal: 200, protein: 20, replaces });
  const id = (p: Awaited<ReturnType<typeof person>>) => p.e.all('food').filter((f) => !f.deleted).at(-1)!.id;
  it('his own word: the first time', async () => {
    const p = await person(true); await p.say('I had the usual bar', { ai: [log('Protein bar')] });
    const r = await p.say('no the Barebells one', { ai: [log('Barebells Salty Peanut', id(p))] });
    expect(p.foods()).toEqual(['Barebells Salty Peanut 1']); expect(r.text).toContain('the usual bar'); expect(p.words()).toEqual(['the usual bar = 1 Barebells Salty Peanut']);
  });
  it('only this once: nothing is learned', async () => {
    const p = await person(true); await p.say('I had the usual bar', { ai: [log('Protein bar')] });
    await p.say('no it was the Barebells one today', { ai: [log('Barebells Salty Peanut', id(p))] }); expect(p.words()).toEqual([]);
  });
  it('an everyday word: asked the second time, learned on a yes', async () => {
    const p = await person(true); await p.say('I had a bar', { ai: [log('Protein bar')] });
    const one = await p.say('no the Barebells one', { ai: [log('Barebells Salty Peanut', id(p))] }); expect(one.offers).toEqual([]); expect(p.words()).toEqual([]);
    p.later(3); await p.say('had a bar after practice', { ai: [log('Protein bar')] });
    const two = await p.say('no the Barebells one', { ai: [log('Barebells Salty Peanut', id(p))] });
    expect(two.text).toMatch(/Shall I remember that "bar" is Barebells/u); expect(two.offers).toHaveLength(1);
    await p.say('yes', { ai: [{ how: 'do', name: 'remember', text: '"bar" means 1 Barebells Salty Peanut', topic: 'preference' }] }); expect(p.words()).toEqual(['bar = 1 Barebells Salty Peanut']);
  });
  it('a correction he took back teaches nothing', async () => {
    const p = await person(true); await p.say('I had a bar', { ai: [log('Protein bar')] }); await p.say('no the Barebells one', { ai: [log('Barebells Salty Peanut', id(p))] }); await p.undo();
    p.later(3); await p.say('had a bar', { ai: [log('Protein bar')] });
    expect((await p.say('no the Barebells one', { ai: [log('Barebells Salty Peanut', id(p))] })).offers).toEqual([]);
  });
  it('without a key too: a real food is asked the second time, and only then', async () => {
    const p = await person(), swap = async () => { p.later(3); await p.say('I had yoghurt 200 g'); return p.say('no that was skyr'); };
    expect((await swap()).offers).toEqual([]); const two = await swap(); expect(p.words()).toEqual([]);
    expect(two.text).toMatch(/Shall I remember that "yog[h]?urt" is Skyr/u); expect((await swap()).offers).toEqual([]);
  });
  it('a meaning he gave himself is not thrown out by one swap', async () => {
    const p = await person(true); await p.say('when I say my bar I mean a Barebells salty peanut'); await p.say('I had my bar', { ai: [log('Barebells Salty Peanut')] });
    await p.say('no the Corny one', { ai: [log('Corny', id(p))] }); expect(p.words()).toEqual(['my bar = a Barebells salty peanut']);
  });
});
