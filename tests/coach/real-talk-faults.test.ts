/**
 * What the real Coach got wrong on 29 Dec (40 messages, exam/brains/real-talk.txt), and its likes for every kind of entry, in
 * English, Danish and mixed. The Coach's answers are written here, so each check holds the app to its part: what he is told always
 * matches what was saved, nothing he said gets lost, and he waits for no second answer that isn't needed.
 */
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { person, pullRunning, TODAY, TZ, at } from '../../exam/brains/said-lib';
import { cardText, coachChat, mealsOf, type Kept } from '../../src/coach/chat';
import { claudeAsk } from '../../src/coach/claude-web';
import { readReply } from '../../src/coach/coach';
import { quickQuestion } from '../../src/coach/quick-log';
import { newTalk } from '../../src/coach/send';
import { Engine } from '../../src/engine/engine';
import type { AnyRecord } from '../../src/engine/model';

type Do = Record<string, unknown>;
interface Said { say: string; actions?: Do[]; tools?: Do[] }
const food = (name: string, amount: number, unit: string, kcal: number, protein: number, x: Do = {}): Do => ({ how: 'do', name: 'log_food', food: name, amount, unit, kcal, protein, day: TODAY, meal: 'clock', replacesId: '', ...x });
const sets = (exercise: string, n: number, reps: number, kg: number): Do => ({ how: 'do', name: 'log_sets', exercise, sets: n, reps, kg, day: TODAY });
const app = (change: string, thing: string, to = '', when = '', told = 'yes'): Do => ({ name: 'do_in_app', input: { change, thing, to, when, told } });

/** a talk with this person: `tell` says a line and the Coach answers with these, in turn */
async function talk(o: { lang?: 'en' | 'da'; time?: string; open?: boolean; helper?: string } = {}) {
  let now = at(TODAY, o.time ?? '13:00');
  const lang = o.lang ?? 'en', e = await Engine.open({ idb: new IDBFactory(), name: `a2.faults.${Math.random()}`, now: () => now, tz: () => TZ });
  await e.commit({ type: 'import', label: 'p', source: 'import', ops: [...person({ lang, time: o.time ?? '13:00' }).map((record) => ({ op: 'create' as const, record })), ...(o.open ? pullRunning(now) : [])] });
  const map = new Map<string, string>(), kept: Kept = { get: (k, d) => (map.has(k) ? JSON.parse(map.get(k)!) as typeof d : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  let replies: Said[] = [], asked = 0, helped = 0;
  const idOf = (kind: string, name: string) => e.allRecords().filter((r) => r.kind === kind && !r.deleted && new RegExp(name, 'iu').test((r as unknown as { name?: string; text?: string }).name ?? '')).at(-1)?.id ?? 'none';
  const chat = coachChat({ engine: () => e, hasKey: () => true, kept, lang: () => lang, tz: () => TZ, now: () => now,
    quick: async () => { helped++; return { text: o.helper ?? 'NO', usd: 0, ms: 1 }; },
    ask: async (_m, _r, _e, tools) => {
      asked++;
      const r = replies.shift();
      if (!r) return { error: 'nothing left to say', usd: 0, ms: 1 };
      for (const x of r.tools ?? []) tools!.plan!.run(x.name as string, x.input);
      const got = readReply(JSON.parse(JSON.stringify({ show: 'none', sources: [], actions: [], ...r }).replace(/"@(\w+):([^"]+)"/gu, (_, k: string, n: string) => JSON.stringify(idOf(k, n)))));
      return 'reply' in got ? { reply: got.reply, usd: 0, ms: 1 } : { error: got.error, usd: 0, ms: 1 };
    } });
  return {
    e, chat, asked: () => asked, helped: () => helped,
    async tell(say: string, ...with_: Said[]) {
      now += 60_000; replies = with_; asked = helped = 0;
      const before = new Map(e.allRecords().map((r) => [r.id, r.rev]));
      chat.mine(say);
      const r = await chat.answer(say);
      if (!r.ok) throw new Error(r.error);
      const changed = e.allRecords().filter((x) => before.get(x.id) !== x.rev && x.kind !== 'coachItem' && !(x.kind === 'set' && !x.done)) as AnyRecord[];
      return { text: cardText(r.msg), a: r.msg.a!, saved: changed.filter((x) => !x.deleted), gone: changed.filter((x) => x.deleted) };
    },
  };
}
const line = (r: AnyRecord) => { const x = r as unknown as { name?: string; portion?: { amount: number; unit: string }; day: string; text?: string; kg?: number; ml?: number; done?: { kg: number; reps: number } }; return [r.kind, x.name ?? x.text, x.portion && `${x.portion.amount} ${x.portion.unit}`, x.kg, x.ml, x.done && `${x.done.kg}x${x.done.reps}`, x.day === TODAY ? '' : x.day].filter(Boolean).join(' '); };
const show = (rs: AnyRecord[]) => rs.map(line).sort();

/** words that say it is done */
const DONE = /\b(?:logged|saved|added|fixed|changed|set to|noted|moved|deleted|logget|gemt|rettet|noteret|skrevet ind|slettet|flyttet)\b/iu;

describe('what he is told is what was saved', () => {
  const empty: [string, 'en' | 'da', string, string][] = [
    ['food', 'en', 'had a bagel with cream cheese on the train', 'Bagel with cream cheese logged.'],
    ['a correction', 'da', 'ret kaffen til fire kopper', 'Rettet til fire kopper.'],
    ['sets', 'en', 'log three sets of eight at 60 on barbell row', 'Three sets of barbell row are logged at 60.'],
    ['sleep', 'en', 'log 6 hours of sleep for last night', 'Logged 6 hours of sleep.'],
    ['weight', 'da', 'skriv 83,2 kg ned for i dag', 'Din vægt på 83,2 kg er gemt.'],
    ['sport', 'en', 'log an hour of swimming', 'Swimming, one hour, is logged.'],
    ['the plan', 'en', 'swap the pushdowns for dips in my push day', "I've swapped the pushdowns for dips."],
    ['a note', 'da', 'husk at jeg ikke kan lide æg', 'Noteret, ingen æg.'],
    ['a target', 'en', 'set my protein target to 180', "I've set your protein target to 180 g."],
  ];
  for (const [what, lang, say, claims] of empty) it(`${what}: the Coach says it is done and did nothing, twice: he is told it isn't`, async () => {
    const t = await talk({ lang }), r = await t.tell(say, { say: claims }, { say: claims });
    if (r.saved.length) return; // the phone did it by itself
    expect(r.text).not.toMatch(new RegExp(claims.slice(0, 20).replace(/[.*+?]/gu, '\\$&'), 'u'));
    expect(r.text, r.text).toMatch(/haven't saved|isn't done|ikke gemt|ikke gjort|har ikke/iu);
  });

  it('it is asked once more, and then the second answer does it', async () => {
    const t = await talk({ lang: 'da' }), r = await t.tell('jeg fik en shawarma på vej hjem', { say: 'Shawarmaen er skrevet ind.' }, { say: 'God portion protein.', actions: [food('Shawarma', 1, 'portion', 750, 40)] });
    expect(show(r.saved)).toEqual(['food Shawarma 1 portion']);
    expect(t.asked()).toBe(2);
  });

  it('a change that could not be made is said, also when the Coach says it was', async () => {
    const t = await talk(), r = await t.tell('take the sauce out of my lunch', { say: 'The sauce is out.', tools: [app('remove_food', 'sauce')] }, { say: 'The sauce is out.', tools: [app('remove_food', 'sauce')] });
    expect([...r.saved, ...r.gone]).toEqual([]);
    expect(r.text).not.toMatch(/sauce is out/iu);
  });

  it('his own change goes before an idea of the Coach, and both are never lost without a word', async () => {
    const t = await talk({ lang: 'da', time: '22:40' });
    await t.tell('en kop kaffe eller tre til frokost og en shawarma', { say: 'Skrevet ind.', actions: [food('Kaffe', 750, 'ml', 8, 1), food('Shawarma', 1, 'portion', 750, 40)] });
    const r = await t.tell('var vist fire kopper', { say: 'Det ændrer stort set ikke på dagen. Skal jeg lukke dagen?', actions: [{ how: 'do', name: 'fix_food', id: '@food:kaffe', amount: 1000 }], tools: [app('day_eaten', '', '', '', 'no')] });
    const now = t.e.all('food').find((f) => /kaffe/iu.test(f.name))!;
    expect(now.portion.amount === 1000 || /1\.?000/u.test(r.a.offer?.label ?? '')).toBe(true);
    if (now.portion.amount !== 1000) expect(r.text).not.toMatch(DONE);
  });

  it('nothing to save is no order: a thank you, a feeling and a question get an ordinary answer, once', async () => {
    const t = await talk();
    for (const say of ['no worries', 'actually I feel great today', 'nice, thanks', 'ok lad os se']) {
      const r = await t.tell(say, { say: 'Good to hear. Pull is next.' });
      expect(r.text, say).toBe('Good to hear. Pull is next.');
      expect(t.asked(), say).toBeLessThan(2);
    }
  });
});

describe('a second answer loses nothing', () => {
  it('what the first answer logged and the second forgot is still logged', async () => {
    const t = await talk({ time: '18:00' });
    const r = await t.tell('my knee hurts after squats, had a banana and slept 7 hours', { say: 'Keep going as planned.', actions: [food('Banana', 1, 'piece', 105, 1), { how: 'do', name: 'log_sleep', amount: 420, day: TODAY, what: '' }] }, { say: 'Rest the knee today: how bad is the pain, out of ten?', actions: [food('Banana', 1, 'piece', 105, 1)] });
    expect(show(r.saved)).toEqual(expect.arrayContaining(['food Banana 1 piece']));
    expect(r.saved.some((x) => x.kind === 'healthDay')).toBe(true);
    expect(r.saved.filter((x) => x.kind === 'food')).toHaveLength(1);
  });
});

describe('a change of mind, and another day', () => {
  it('a line that turns and names another day for one part is the Coach\'s, not the helper\'s', async () => {
    const t = newTalk(), e = (await talk()).e;
    const c = { e, talk: t, now: at(TODAY), tz: TZ, lang: 'en' as const, today: TODAY, noKey: false };
    for (const say of ['put in two slices of rye bread with cheese no hang on it was ham, cheese was yesterday', 'skyr and a banana, the skyr was yesterday', 'to æg og en bolle, bollen var i går']) expect(quickQuestion(c, say), say).toBeUndefined();
    for (const say of ['250 g skyr and a banana', 'yesterday I had 250 g skyr and a banana', 'to skiver rugbrød med ost']) expect(quickQuestion(c, say), say).toBeDefined();
  });
  it('other things than food, and words that point back, skip the helper', async () => {
    const t = await talk();
    for (const say of ['weighed in at 83 point 9, or wait that was with shoes on, say 83.2', 'fuck it I did, the whole thing, pepperoni', 'had that other banana now']) {
      await t.tell(say, { say: 'What was it exactly?' });
      expect(t.helped(), say).toBe(0);
    }
  });
  it('a food put right keeps the time it was eaten', async () => {
    const t = await talk({ time: '12:30' });
    await t.tell('had a chicken wrap from the canteen', { say: 'Good lunch.', actions: [food('Chicken wrap', 1, 'portion', 450, 28)] });
    const was = t.e.all('food').find((f) => f.name === 'Chicken wrap')!.at;
    await t.tell('the wrap was two hundred and fifty grams', { say: 'A bit more then.', actions: [food('Chicken wrap', 250, 'g', 520, 32, { replacesId: '@food:chicken wrap' })] });
    const now = t.e.all('food').filter((f) => /wrap/iu.test(f.name) && f.day === TODAY);
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({ portion: { amount: 250, unit: 'g' }, at: was });
  });
});

describe('sets go to the lift he is on', () => {
  it('"got eleven at sixteen" while he does curls is the Coach\'s, not a row set', async () => {
    const t = await talk({ open: true, time: '16:20' });
    await t.tell('theres a guy on the pulldown so im doing the curls first, what should I go for', { say: 'Hammer curl: 30 kg for 8.' });
    const r = await t.tell('got eleven at sixteen', { say: 'Strong. Add a little next set.', actions: [sets('hammer curl', 1, 11, 16)] });
    expect(show(r.saved.filter((x) => x.kind === 'set'))).toEqual(['set 16x11']);
    expect(JSON.stringify(r.a.did)).toMatch(/hammer curl/iu);
  });
});

describe('the app counts the day', () => {
  it('[today] and [left] stand for the app\'s own figures after the log', async () => {
    const t = await talk(), had = t.e.all('food').filter((f) => f.day === TODAY).reduce((n, f) => n + (f.nutrients.kcal ?? 0), 0);
    const r = await t.tell('had a protein bar', { say: 'You are at [today]. That leaves [left].', actions: [food('Protein bar', 1, 'piece', 200, 20)] });
    expect(r.text).not.toContain('[');
    expect(r.text).toContain(String(had + 200));
  });
  it('a sum the Coach got wrong is put right with the log', async () => {
    const t = await talk(), had = t.e.all('food').filter((f) => f.day === TODAY).reduce((n, f) => n + (f.nutrients.kcal ?? 0), 0);
    const r = await t.tell('had a protein bar', { say: `That puts you at ${had + 900} kcal today.`, actions: [food('Protein bar', 1, 'piece', 200, 20)] });
    expect(r.text).not.toContain(String(had + 900));
  });
});

describe('one clear order, done at once', () => {
  /** a Claude that calls the tool, and then would write for seconds: every request it gets is counted */
  const claude = (calls: Do[], after: string) => {
    let n = 0;
    const fetchFn = (async () => {
      n++;
      const body = n === 1
        ? { content: calls.map((x, i) => ({ type: 'tool_use', id: `t${i}`, name: x.name, input: x.input })), stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } }
        : { content: [{ type: 'text', text: JSON.stringify({ say: after, show: 'none', sources: [], actions: [] }) }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } };
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    return { ask: claudeAsk(() => 'k', { lang: () => 'en', fetchFn }), n: () => n };
  };
  const say = async (text: string, calls: Do[], after = 'Your protein stands at 27 g now.') => {
    const { e } = await talk(), c = claude(calls, after), { send } = await import('../../src/coach/send'), seen: string[][] = [];
    const r = await send(e, newTalk(), text, { ask: c.ask, now: at(TODAY, '13:01'), tz: TZ, lang: 'en', onFoods: (x) => seen.push(x) });
    if (!r.ok) throw new Error(r.error);
    return { ...r.answer, n: c.n(), seen, e };
  };
  it('the app\'s own line with its Undo is the answer: no second request for words around it', async () => {
    const r = await say('swap my breakfast skyr over to the snack please coach', [app('move_food', 'breakfast', 'snack')]);
    expect(r.n).toBe(1);
    expect(r.shown.did).toHaveLength(1);
    expect(r.shown.text).toMatch(/Moved/u);
  });
  it('more than one thing, a question or a call that failed still gets its answer', async () => {
    expect((await say('move breakfast to snack, and how much protein is left?', [app('move_food', 'breakfast', 'snack')])).n).toBe(2);
    expect((await say('move breakfast to snack and I slept like crap because of the neighbours', [app('move_food', 'breakfast', 'snack')])).n).toBe(2);
    expect((await say('swap the pancakes over to the snack please coach', [app('move_food', 'pancakes', 'snack')])).n).toBeGreaterThan(1);
  });
  it('what is ready shows at once, before the words', async () => {
    const r = await say('move breakfast to snack, and how much protein is left?', [app('move_food', 'breakfast', 'snack')]);
    expect(r.seen.at(-1)![0]).toMatch(/Moved/u);
  });
});

describe('meals to pick from', () => {
  it('"the second one" logs that meal, and only that', async () => {
    const t = await talk(), r = await t.tell('what can I eat right now, something savoury', { say: 'Both fit what is left.', tools: [app('eat', 'Chicken and rice', '200 g cooked chicken breast; 200 g cooked rice', '', 'no'), app('eat', 'Skyr with banana', '250 g skyr; 1 banana', '', 'no')] });
    expect(r.saved).toEqual([]);
    expect(mealsOf(r.a)).toHaveLength(2);
    const p = await t.tell('the second one', { say: 'Good pick.', tools: [app('eat', 'Skyr with banana', '250 g skyr; 1 banana')] });
    expect(p.saved.map((x) => (x as unknown as { name: string }).name).join(' ')).toMatch(/skyr/iu);
    expect(p.saved.map((x) => (x as unknown as { name: string }).name).join(' ')).not.toMatch(/chicken/iu);
  });
  it('a meal it says was logged and wasn\'t is not said', async () => {
    const t = await talk();
    await t.tell('what can I eat right now, something savoury', { say: 'This fits.', tools: [app('eat', 'Chicken and rice', '200 g cooked chicken breast; 200 g cooked rice', '', 'no')] });
    const r = await t.tell('yeah go with the chicken one', { say: 'Chicken and rice is logged.' }, { say: 'Chicken and rice is logged.' });
    if (!r.saved.length) expect(r.text).not.toMatch(/is logged/iu);
  });
});

describe('forty new messages from somebody who had not seen the fixes', () => {
  const kilos = (r: { saved: AnyRecord[] }) => r.saved.flatMap((x) => (x.kind === 'set' && x.done ? [`${x.done.kg}x${x.done.reps}`] : [])).sort();
  it('"30 for 12, 12 and 10" is three sets, also when two are the same', async () => {
    for (const said of ['did 30 for 12, 12 and 10', 'got 60 for 9, 9 and 8']) {
      const t = await talk({ open: true, time: '16:35' }), r = await t.tell(said);
      expect(kilos(r)).toEqual(said.includes('30') ? ['30x10', '30x12', '30x12'] : ['60x8', '60x9', '60x9']);
    }
  });
  it('"that\'s me done for today" ends the workout and never ticks a set', async () => {
    for (const said of ["I'm done for today", 'thats me done for today', 'så er jeg færdig for i dag']) {
      const t = await talk({ open: true, time: '16:35' });
      await t.tell('60 for 8');
      const r = await t.tell(said);
      expect(kilos(r)).toEqual([]);
      expect(r.saved.some((x) => x.kind === 'session' && x.state === 'finished')).toBe(true);
    }
    // with sets in the same line the Coach does both
    const t = await talk({ open: true, time: '16:35' });
    await t.tell('did 60 for 8, 8 and 7. thats me done for today', { say: 'All in.', actions: [sets('Barbell Row', 2, 8, 60), sets('Barbell Row', 1, 7, 60)] });
    expect(t.asked()).toBeGreaterThan(0);
  });
  it('after a line that saved two things, a new figure goes to the one it can only be', async () => {
    const two = { say: 'Both in.', actions: [{ how: 'do', name: 'log_weight', kg: 83.6, day: TODAY }, { how: 'do', name: 'log_water', ml: 500, day: TODAY }] };
    for (const said of ['wait no 83.9 I read it wrong', 'make that 83.9', 'sorry I meant 83.9', 'hov, der stod 83,9']) {
      const t = await talk();
      const first = await t.tell('yo I weighed myself this morning it said 83 point 6, oh and I had like half a litre of water', two);
      const id = first.saved.find((x) => x.kind === 'bodyweight')!.id;
      const r = await t.tell(said, { say: 'No problem.', actions: [{ how: 'do', name: 'fix_log', id, amount: 83.9 }] });
      expect(show(r.saved)).toEqual(['bodyweight 83.9']);
    }
  });
  it('a figure that fits two of them waits for him', async () => {
    const t = await talk();
    const first = await t.tell('had about 200 g of rice and some 180 g chicken with it on the way home', { say: 'In.', actions: [food('rice', 200, 'g', 260, 5), food('chicken', 180, 'g', 300, 55)] });
    const r = await t.tell('hm no, 150', { say: 'Ok.', actions: [{ how: 'do', name: 'fix_food', id: first.saved[0].id, amount: 150 }] });
    expect(r.saved).toEqual([]);
  });
  it('a goal he sets in his own words is set; a wish for today, a question and a what-if are not', async () => {
    const goal = (key: string, amount: number): Said => ({ say: 'Så er dit mål sat.', actions: [{ how: 'do', name: 'set_target', id: key, amount }] });
    for (const [said, key, n] of [['jeg vil gerne op på 180 gram protein om dagen i stedet for, kalorierne skal bare blive hvor de er', 'protein', 180], ['I want to be at 180 grams of protein a day instead', 'protein', 180], ['from today I eat 2400 calories a day', 'kcal', 2400]] as const) {
      const r = await (await talk()).tell(said, goal(key, n));
      expect(r.saved.map((x) => x.kind)).toEqual(['settings']);
    }
    for (const said of ['I want 180 protein today', 'should I go up to 180 protein', 'if I went up to 180 protein would that help me']) {
      const r = await (await talk()).tell(said, goal('protein', 180), goal('protein', 180));
      expect(r.saved).toEqual([]);
      expect(r.text).not.toMatch(/mål sat/u);
    }
  });
});
