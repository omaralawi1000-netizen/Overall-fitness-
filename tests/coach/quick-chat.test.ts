// The small things around a food line, as the screen sees them (chat.ts): his words at once, a second line while the first is
// still being read, no internet, raw or cooked in one tap.
import { describe, expect, it, vi } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { QuickAsk } from '../../src/coach/quick-log';
import { unfinished } from '../../src/coach/quick-log';
import type { Ask } from '../../src/coach/send';
import type { FoodLog } from '../../src/engine/model';
import { fresh, TZ } from '../engine/helpers';

function kept(): Kept {
  const map = new Map<string, string>();
  return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
}
const no = (user: string, name: string) => /^\d+/u.exec(user.split('\n').find((l) => l.replace(/^\d+ /u, '').startsWith(name))!)![0];
const skyrAndBananas: QuickAsk = async ({ user }) => ({ text: `${no(user, 'Skyr, 0.2')}|?||200|\n${no(user, 'Banana')}|2|piece|240|`, usd: 0.003, ms: 900 });
const LINE = 'so I had some skyr and a couple of bananas';

async function setup(o: { quick?: QuickAsk; ask?: Ask; store?: Kept } = {}) {
  const f = await fresh(), store = o.store ?? kept(), net = { on: true };
  let coach = 0;
  const chat = coachChat({ engine: () => f.e, kept: store, lang: () => 'en', tz: () => TZ, now: f.c.now,
    ask: o.ask ?? (async () => { coach++; return { reply: { say: 'The Coach.', actions: [] }, usd: 0.05, ms: 0 }; }),
    quick: async (q, signal) => (net.on ? (o.quick ?? skyrAndBananas)(q, signal) : { offline: true, usd: 0, ms: 1 }) });
  const eaten = () => f.e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
  const say = (text: string) => { const m = chat.mine(text); return { m, answer: chat.answer(text, undefined, { of: m.id }) }; };
  return { ...f, chat, store, net, eaten, say, coached: () => coach };
}

describe('no internet', () => {
  it('keeps the line and logs it later, on the day and at the time it was said, right under it', async () => {
    const s = await setup(); s.net.on = false;
    const said = s.c.now(), { m, answer } = s.say(LINE);
    expect(await answer).toMatchObject({ ok: false, later: true });
    expect([s.chat.later, s.eaten().length, s.coached()]).toEqual([1, 0, 0]);
    // the phone's own lines go on meanwhile
    s.c.tick(60_000); await s.say('500 ml water').answer;
    s.c.tick(20 * 3_600_000);
    expect(await s.chat.catchUp()).toEqual([]);
    expect(s.chat.later).toBe(1);
    s.net.on = true;
    expect(await s.chat.catchUp()).toMatchObject([{ ok: true }]);
    expect(s.chat.later).toBe(0);
    expect(s.eaten().map((x) => [x.day, Math.round(x.grams!), x.at])).toEqual([['2026-11-02', 200, said], ['2026-11-02', 240, said]]);
    const at = s.chat.msgs.findIndex((x) => x.id === m.id);
    expect(s.chat.msgs[at + 1].a?.did[0].label).toContain('Skyr');
    expect(await s.chat.catchUp()).toEqual([]);
  });
  it('also when the app was closed before the line was read', async () => {
    const store = kept(), first = await setup({ store });
    first.chat.mine(LINE);
    const s = await setup({ store });
    await s.chat.recoverPending();
    expect(s.chat.later).toBe(1);
    await s.chat.catchUp();
    expect(s.eaten()).toHaveLength(2);
  });
  it('is not for a talk with the Coach: that says there is no connection', async () => {
    const s = await setup({ ask: async () => ({ error: 'No connection.', usd: 0, ms: 0 }) }); s.net.on = false;
    expect(await s.say('why am I so tired lately').answer).toEqual({ ok: false, error: 'No connection.' });
    expect(s.chat.later).toBe(0);
  });
});

it('a second line sent while the first is still being read: each answer stands under its own line', async () => {
  let go = () => {};
  const s = await setup({ quick: async (q, x) => { await new Promise<void>((r) => { go = r; }); return skyrAndBananas(q, x); } });
  const one = s.say(LINE);
  await new Promise((r) => setTimeout(r, 0));
  const two = s.chat.mine('500 ml water');
  await new Promise((r) => setTimeout(r, 5)); go();
  await one.answer;
  await s.chat.answer(two.text, undefined, { of: two.id });
  expect(s.chat.msgs.map((m) => (m.role === 'me' ? m.text : m.a!.did[0].label.replace(/ \(.*/u, '')))).toEqual([LINE, 'logged about 200 g Skyr, 0.2 % fat + 2 × Banana', '500 ml water', 'logged 500 ml water']);
});

describe('while the Coach is still thinking', () => {
  async function thinking() {
    const go: ((say: string) => void)[] = [], seen: string[][] = [];
    const s = await setup({ ask: (_, q) => { seen.push(q.turns.map((c) => c.text)); return new Promise((r) => { go.push((x) => r({ reply: { say: x, actions: [] }, usd: 0.05, ms: 0 })); }); } });
    const big = s.say('why am I so tired lately');
    await vi.waitFor(() => expect(go).toHaveLength(1));
    return { ...s, go, seen, big };
  }
  it('a plain log is saved at once, and the Coach’s answer still lands under its own question', async () => {
    const s = await thinking();
    expect(await s.say('500 ml water').answer).toMatchObject({ ok: true });
    expect(await s.say('3 eggs').answer).toMatchObject({ ok: true });
    expect([s.eaten().length, s.go.length]).toEqual([1, 1]);
    s.go[0]('Sleep more.');
    await s.big.answer;
    expect(s.chat.msgs.map((m) => (m.role === 'me' ? m.text : m.a!.did[0] ? 'saved' : m.text))).toEqual(['why am I so tired lately', 'Sleep more.', '500 ml water', 'saved', '3 eggs', 'saved']);
    // and the talk knows all of it, with his newest line last: "that" is the eggs
    const next = s.say('how much protein was that');
    await vi.waitFor(() => expect(s.go).toHaveLength(2)); s.go[1]('About 19 g.'); await next.answer;
    expect(s.seen[1].join(' | ')).toMatch(/500 ml water.*Sleep more\..*3 eggs/u);
  });
  it('anything that leans on the talk waits for its turn', async () => {
    const s = await thinking(), undo = s.say('undo that'), after = s.say('why');
    await new Promise((r) => setTimeout(r, 10));
    expect(s.go).toHaveLength(1);
    s.go[0]('Sleep more.');
    await undo.answer;
    await vi.waitFor(() => expect(s.go.length).toBeGreaterThan(1));
    s.go.slice(1).forEach((f) => f('Because.'));
    await after.answer;
    expect(s.chat.busy).toBe(false);
  });
});

it('the helper’s receipt has no More and no Think deeper', async () => {
  const s = await setup(), r = await s.say(LINE).answer;
  if (!r.ok) throw new Error(r.error);
  expect([r.msg.a!.model, s.chat.canMore(r.msg.id), s.chat.canThinkDeeper(r.msg.id)]).toEqual(['food-helper', false, false]);
});

it('one line says what was done: no "Sets saved." or "Undone." above it', async () => {
  const s = await setup();
  await s.say('200 g skyr').answer;
  const r = await s.say('undo').answer;
  if (!r.ok) throw new Error(r.error);
  expect([r.msg.text.startsWith('Did in the app: undid: '), r.msg.a!.did.length]).toEqual([true, 1]);
});

describe('weighed raw or cooked, in one tap', () => {
  it('takes the other weight’s figures, keeps the time, and goes back again', async () => {
    const s = await setup(), said = s.c.now(), r = await s.say('250 g rice and 200 g chicken breast').answer;
    if (!r.ok) throw new Error(r.error);
    const id = r.msg.id, did = () => s.chat.msgs.find((m) => m.id === id)!.a!.did[0], kcal = () => Math.round(s.eaten().reduce((n, x) => n + (x.nutrients.kcal ?? 0), 0));
    const cooked = kcal();
    expect(did().swap?.to).toBe('raw');
    s.c.tick(60_000);
    expect(await s.chat.swap(id, did().actionId)).toBe('swapped');
    expect(s.eaten().map((x) => [Math.round(x.grams!), x.at])).toEqual([[250, said], [200, said]]);
    expect(kcal()).toBeGreaterThan(cooked + 300);
    expect(did()).toMatchObject({ swap: { to: 'cooked' } });
    expect(did().label).toMatch(/raw|dry/u);
    expect(await s.chat.swap(id, did().actionId)).toBe('swapped');
    expect(kcal()).toBe(cooked);
    // and one Undo still takes it all away
    expect(await s.chat.undo(id, did().actionId)).toBe(true);
    expect(s.eaten()).toHaveLength(0);
  });
  it('changes every food in the line, also one from old Aven (OnePlus, 27 Dec: only the chicken did)', async () => {
    const s = await setup();
    await s.e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [1, 2, 3, 4].map((i) => ({ op: 'create', record: { id: `f${i}`, kind: 'food', day: `2026-10-${20 + i}`, at: s.c.now() - i * 86_400_000, tz: TZ, name: 'Rice, cooked', grams: 200,
      portion: { amount: 200, unit: 'g' }, meal: 'dinner', nutrients: { kcal: 260, protein: 5, carbs: 56, fat: 0.6 }, dataSource: 'user', estimated: false } })) as never });
    const r = await s.say('200 g rice and 150 g chicken').answer;
    if (!r.ok) throw new Error(r.error);
    await s.chat.swap(r.msg.id, r.msg.a!.did[0].actionId);
    const now = s.eaten().filter((x) => x.day === '2026-11-02');
    expect(now).toHaveLength(2);
    for (const x of now) expect(x.name).toMatch(/raw|rå|dry|tør|ukogt/iu);
  });
  it('takes their own rice along when its numbers are a good way off, and "weighed raw" typed does the same as the tap', async () => {
    const s = await setup();
    await s.e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [1, 2, 3, 4].map((i) => ({ op: 'create', record: { id: `f${i}`, kind: 'food', day: `2026-10-${20 + i}`, at: s.c.now() - i * 86_400_000, tz: TZ, name: 'Jasmine rice', grams: 200,
      portion: { amount: 200, unit: 'g' }, meal: 'dinner', nutrients: { kcal: 310, protein: 6, carbs: 68, fat: 0.6 }, dataSource: 'user', estimated: false } })) as never });
    const r = await s.say('200 g jasmine rice and 150 g chicken').answer;
    if (!r.ok) throw new Error(r.error);
    expect(r.msg.a!.did[0].swap).toMatchObject({ to: 'raw' });
    expect(r.msg.a!.did[0].swap!.only).toBeUndefined();
    const x = await s.say('weighed raw').answer;
    expect(x.ok && x.msg.text).toMatch(/^Changed: 200 g .*(?:raw|dry).* \+ 150 g .*raw/iu);
    const now = s.eaten().filter((f) => f.day === '2026-11-02');
    expect(now).toHaveLength(2);
    expect(s.coached()).toBe(0);
    // and back
    await s.say('it was cooked').answer;
    expect(s.eaten().filter((f) => f.day === '2026-11-02').some((f) => /raw|rå|dry|tør|ukogt/iu.test(f.name))).toBe(false);
  });
  it('says which food it changes when it isn’t all of them', async () => {
    const s = await setup(), r = await s.say('200 g skyr and 200 g chicken breast').answer;
    expect(r.ok && r.msg.a!.did[0].swap?.only).toMatch(/^Chicken breast$/u);
  });
  it.each(['250 g cooked rice', '250 g dry rice', '200 g skyr', '3 eggs'])('is not offered for: %s', async (line) => {
    const s = await setup(), r = await s.say(line).answer;
    expect(r.ok && r.msg.a!.did).toHaveLength(1);
    expect(r.ok && r.msg.a!.did[0].swap).toBeUndefined();
  });
});

describe('a line that isn’t finished', () => {
  it.each(['200 g skyr and', '200 g skyr og', 'skyr with', '200 g skyr,', 'I had 200 g of', 'two eggs and a', 'skyr and 100 g', 'rugbrød med', '200 g skyr and…'])('waits: %s', (t) => expect(unfinished(t)).toBe(true));
  it.each(['200 g skyr', 'skyr 200 g', 'I weigh 82', '92.5 x 6', '6 reps', '80 kg for 8', 'skyr and bananas', 'wrestling 90 min', 'jeg vejer 82 kg', 'what can I eat?', 'rice 200', '3 æg', 'skyr, banan 120 g', '3 sets of bench at 75 kilos, 8 8 and 7', 'failed at 7 with 85', '3 x 8 at 75'])('goes: %s', (t) => expect(unfinished(t)).toBe(false));
});

describe('"Again?"', () => {
  it('has nothing left to ask once the first one was taken back, by tap or in words', async () => {
    for (const how of ['tap', 'words']) {
      const s = await setup(), first = await s.say('200 g skyr').answer;
      await s.say('200 g skyr').answer;
      const asked = s.chat.msgs.at(-1)!;
      expect(asked.a?.offer).toMatchObject({ proposal: { name: 'log_foods' } });
      expect(asked.a?.offer?.applied).toBeUndefined();
      if (!first.ok) throw new Error('not logged');
      if (how === 'tap') await s.chat.undoDetailed(first.msg.id, first.msg.a!.did[0].actionId); else await s.say('undo').answer;
      expect([s.eaten().length, s.chat.msgs.find((x) => x.id === asked.id)!.a!.offer!.applied]).toEqual([0, true]);
    }
  });
});
