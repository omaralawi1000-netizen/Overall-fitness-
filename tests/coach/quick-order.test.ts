// His lines are answered in whatever order the answers come in, and the talk still goes by the order he said them:
// "undo" and "no, 300 g" are about the newest line of his. And a line he said ends as saved, waiting or a clear mark.
import { describe, expect, it, vi } from 'vitest';
import { coachChat, type Kept, type Msg } from '../../src/coach/chat';
import type { QuickAsk } from '../../src/coach/quick-log';
import type { Ask } from '../../src/coach/send';
import type { FoodLog, Water } from '../../src/engine/model';
import { fresh, TZ } from '../engine/helpers';

type F = Awaited<ReturnType<typeof fresh>>;
function kept(): Kept {
  const map = new Map<string, string>();
  return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
}
const no = (user: string, name: string) => /^\d+/u.exec(user.split('\n').find((l) => l.replace(/^\d+ /u, '').startsWith(name))!)![0];
const rows: QuickAsk = async ({ user }) => {
  const line = user.split('Line: ')[1], has = (re: RegExp, row: () => string) => (re.test(line) ? [row()] : []);
  return { text: [...has(/oatmeal/u, () => `${no(user, 'Porridge, made with milk')}|1|bowl|300|`), ...has(/skyr/u, () => `${no(user, 'Skyr, 0.2')}|?||200|`), ...has(/bananas/u, () => `${no(user, 'Banana')}|2|piece|240|`), ...has(/lasagne/u, () => `${no(user, 'Lasagne')}|?||350|`)].join('\n') || 'NO', usd: 0.003, ms: 900 };
};
const LINE = 'so I had some skyr and a couple of bananas';

function setup(f: F, o: { ask?: Ask; quick?: QuickAsk; store?: Kept } = {}) {
  const net = { on: true }, store = o.store ?? kept(), asked: string[] = [];
  let coach = 0;
  const chat = coachChat({ engine: () => f.e, kept: store, lang: () => 'en', tz: () => TZ, now: f.c.now,
    ask: o.ask ?? (async () => { coach++; return { reply: { say: 'The Coach.', actions: [] }, usd: 0.05, ms: 0 }; }),
    quick: async (q, signal) => { asked.push(q.user.split('Line: ')[1]); return net.on ? (o.quick ?? rows)(q, signal) : { offline: true, usd: 0, ms: 1 }; } });
  const all = () => f.e.allRecords().filter((r) => !r.deleted);
  const log = () => all().filter((r): r is FoodLog | Water => r.kind === 'food' || r.kind === 'water').map((r) => (r.kind === 'water' ? `water ${r.ml}` : `${r.name.split(',')[0].split(' ')[0]} ${Math.round(r.grams ?? r.ml ?? 0)}`)).sort();
  const start = (text: string, photo?: string) => { const m = chat.mine(text, photo); return { m, answer: chat.answer(text, undefined, { of: m.id }) }; };
  const say = async (text: string) => { f.c.tick(5_000); const r = await start(text).answer; f.c.tick(5_000); return r; };
  const talk = () => chat.msgs.map((m) => (m.role === 'me' ? `> ${m.text}${m.later ? ' (waits)' : ''}${m.failed ? ' (failed)' : ''}` : m.text.split('\n')[0]));
  return { ...f, chat, net, store, asked, log, start, say, talk, coached: () => coach };
}
/** a chat where the Coach (or the helper) answers only when told to */
async function slow(what: 'coach' | 'helper') {
  const go: (() => void)[] = [], wait = () => new Promise<void>((r) => { go.push(r); }), f = await fresh();
  const s = what === 'coach'
    ? setup(f, { ask: async () => { await wait(); return { reply: { say: 'Sleep more.', actions: [] }, usd: 0.05, ms: 0 }; } })
    : setup(f, { quick: async (q, x) => { if (/oatmeal/u.test(q.user.split('Line: ')[1])) await wait(); return rows(q, x); } });
  const first = s.start(what === 'coach' ? 'why am I so tired lately' : 'a bowl of oatmeal');
  await vi.waitFor(() => expect(go).toHaveLength(1));
  return { ...s, first, go: async () => { go.splice(0).forEach((x) => x()); await first.answer; } };
}

describe('“undo” and “no, 300 g” are about the newest line he said', () => {
  it.each([['no, 300 g', ['Havregrød 300', 'Skyr 300']], ['undo', ['Havregrød 300']]])('a slower line saved after it changes nothing: %s', async (then, left) => {
    const s = await slow('helper');
    await s.say('200 g skyr'); await s.go();
    await s.say(then);
    expect([s.log(), s.coached()]).toEqual([left, 0]);
  });
  it.each([['no, 300 g', ['Skyr 300']], ['actually 300 g', ['Skyr 300']], ['undo', []]])('also before the slower one is done, at once: %s', async (then, left) => {
    const s = await slow('coach');
    await s.say('200 g skyr'); await s.say(then);
    expect(s.log()).toEqual(left);
    await s.go();
    expect(s.log()).toEqual(left);
  });
  it('and after a slower answer of the Coach’s, for water and food alike', async () => {
    const s = await slow('coach');
    await s.say('200 g rice'); await s.say('500 ml water'); await s.go();
    await s.say('no, 250 ml'); expect(s.log()).toEqual(['Ris 200', 'water 250']);
    await s.say('undo'); expect(s.log()).toEqual(['Ris 200', 'water 500']);
  });
  it.each([['no, 250 ml', ['Banan 240', 'Skyr 200', 'water 250']], ['undo', ['Banan 240', 'Skyr 200']]])('a line that was caught up is not the last thing: %s', async (then, left) => {
    const s = setup(await fresh()); s.net.on = false;
    await s.say(LINE); await s.say('500 ml water');
    s.net.on = true; await s.chat.catchUp();
    await s.say(then);
    expect(s.log()).toEqual(left);
  });
  it('“undo” right after a line that still waits drops that line, and nothing before it', async () => {
    const s = setup(await fresh());
    await s.say('200 g rice'); s.net.on = false; await s.say(LINE); await s.say('undo');
    expect(s.talk().at(-1)).toBe('Okay, I’ll leave that one out.');
    s.net.on = true; await s.chat.catchUp();
    expect([s.log(), s.chat.later]).toEqual([['Ris 200'], 0]);
    // and "no, 300 g" after a waiting line never changes the rice before it
    s.net.on = false; s.c.tick(3_600_000); await s.say('some skyr'); await s.say('no, 300 g');
    expect(s.log()).toEqual(['Ris 200']);
  });
  it('“undo” while the helper still reads the line waits for it, and takes that one', async () => {
    const s = await slow('helper'); s.c.tick(5_000);
    const undo = s.start('undo'); await s.go(); await undo.answer;
    expect(s.log()).toEqual([]);
  });
  it('the talk is right after the app closes in between', async () => {
    const f = await fresh(), store = kept(), one = setup(f, { store, ask: () => new Promise(() => {}) });
    void one.start('why am I so tired lately').answer; await one.say('200 g skyr');
    const s = setup(f, { store });
    await s.say('no, 300 g');
    expect(s.log()).toEqual(['Skyr 300']);
  });
});

describe('no line to log is lost without a word', () => {
  const busy: Ask = async () => ({ error: 'Claude is busy.', usd: 0, ms: 0 }), none: QuickAsk = async () => ({ usd: 0, ms: 4000 });
  it('Claude busy or a key in trouble at the first try, and again in the catch-up: it waits, and is logged once', async () => {
    const f = await fresh(), store = kept(), bad = setup(f, { ask: busy, quick: none, store });
    expect(await bad.say(LINE)).toMatchObject({ ok: false, later: true });
    await bad.chat.catchUp();
    expect([bad.chat.later, bad.log()]).toEqual([1, []]);
    const s = setup(f, { store }); await s.chat.catchUp();
    expect([s.chat.later, s.log()]).toEqual([0, ['Banan 240', 'Skyr 200']]);
  });
  it('a new talk takes the waiting line along', async () => {
    const s = setup(await fresh()); s.net.on = false;
    await s.say('500 ml water'); await s.say(LINE);
    expect(s.chat.reset()).toBe(true);
    expect(s.talk()).toEqual([`> ${LINE} (waits)`]);
    s.net.on = true; await s.chat.catchUp();
    expect(s.log()).toEqual(['Banan 240', 'Skyr 200', 'water 500']);
  });
  it('a photo, or a line only the Coach could read, stands there with why, also after the next line and a new start', async () => {
    const f = await fresh(), store = kept(), s = setup(f, { store, ask: async () => ({ error: 'No connection.', usd: 0, ms: 0, cause: 'offline' }) as never });
    s.chat.mine('this one', '/photo.jpg'); await s.chat.answer('this one', undefined, { of: s.chat.msgs.at(-1)!.id });
    await s.say('500 ml water');
    expect(s.talk()).toEqual(['> this one (failed)', '> 500 ml water', expect.stringContaining('logged 500 ml water')]);
    expect(setup(f, { store }).chat.msgs[0]).toMatchObject({ failed: 'No connection.' });
  });
  it.each<[string, string | undefined, Partial<Msg>]>([['3 eggs, 2 slices rye bread', undefined, { later: true }], [LINE, undefined, { later: true }], ['what is this', '/photo.jpg', { failed: 'The app closed before I could answer.' }], ['why am I tired', undefined, { failed: 'The app closed before I could answer.' }]])('the app closed before the answer, after a question of the Coach’s: %s', async (text, photo, mark) => {
    const f = await fresh(), store = kept(), one = setup(f, { store, ask: async () => ({ reply: { say: 'How did the training go?', actions: [] }, usd: 0, ms: 0 }) });
    await one.say('I feel good today'); one.chat.mine(text, photo);
    const s = setup(f, { store }); await s.chat.recoverPending();
    expect(s.chat.msgs.at(-1)).toMatchObject({ text, ...mark });
    expect(s.chat.msgs.at(-1)!.waiting).toBeUndefined();
  });
  it('closed after saving a caught-up line and before its receipt: one entry, one receipt', async () => {
    const f = await fresh(), store = kept(), one = setup(f, { store }); one.net.on = false;
    await one.say(LINE); one.net.on = true;
    // the app dies as the answer is put on screen
    const frozen: Record<string, unknown> = {}, dying: Kept = { get: (k, d) => (k in frozen ? frozen[k] : store.get(k, d)) as never, put: (k, v) => { frozen[k] = v; if (JSON.stringify(v).includes('"did":[{')) throw new Error('closed'); store.put(k, v); } };
    await setup(f, { store: dying }).chat.catchUp().catch(() => {});
    const s = setup(f, { store }); await Promise.all([s.chat.recoverPending(), s.chat.recoverPending()]); await s.chat.catchUp();
    expect([s.log(), s.chat.later, s.talk().length]).toEqual([['Banan 240', 'Skyr 200'], 0, 2]);
  });
  it('a stopped line is gone because he stopped it, and says so', async () => {
    const f = await fresh(), s = setup(f, { quick: (_, x) => new Promise((r) => x!.addEventListener('abort', () => r({ usd: 0, ms: 1 }))) });
    const one = s.start(LINE); await vi.waitFor(() => expect(s.asked).toHaveLength(1)); s.chat.abort();
    expect(await one.answer).toMatchObject({ ok: false, error: 'Stopped.' });
    expect([s.chat.later, s.chat.msgs[0].failed]).toEqual([0, 'Stopped.']);
  });
});

describe('a waiting line and what came after it', () => {
  it('said again plainly meanwhile: asked, not logged twice', async () => {
    const s = setup(await fresh()); s.net.on = false;
    await s.say(LINE); s.c.tick(30 * 60_000); await s.say('200 g skyr and 2 bananas');
    s.net.on = true; await s.chat.catchUp();
    expect(s.log()).toEqual(['Banan 240', 'Skyr 200']);
    expect(s.talk().slice(-2)).toEqual([`> ${LINE}`, 'You logged skyr and banana after you said this. Log this one too?']);
    await s.say('no'); expect(s.log()).toHaveLength(2);
  });
  it('comes back as a question: it moves down where he sees it, and his next words answer it', async () => {
    const s = setup(await fresh()); s.net.on = false;
    await s.say('I had lasagne'); await s.say('500 ml water');
    s.net.on = true; await s.chat.catchUp();
    expect(s.talk().slice(-2)).toEqual(['> I had lasagne', 'About how many grams of lasagne? A normal portion is around 350 g.']);
    await s.say('yes'); expect(s.log()).toEqual(['Lasagne 350', 'water 500']);
  });
  it('a line that failed yesterday is logged on yesterday when he tries again', async () => {
    let down = true;
    const f = await fresh(), s = setup(f, { quick: async (q, x) => (down ? { text: 'NO', usd: 0, ms: 1 } : rows(q, x)), ask: async () => ({ error: 'Something went wrong.', usd: 0.01, ms: 0 }) });
    const one = s.start(LINE); await one.answer; await s.say('500 ml water');
    down = false; s.c.tick(24 * 3_600_000);
    await s.chat.answer(LINE, undefined, { of: one.m.id });
    expect(f.e.all('food').map((x) => x.day)).toEqual(['2026-11-02', '2026-11-02']);
  });
});

describe('beside a thinking Coach', () => {
  it('a food line the phone can’t read goes to the helper at once, and joins the talk', async () => {
    const s = await slow('coach');
    await s.say(LINE);
    expect(s.log()).toEqual(['Banan 240', 'Skyr 200']);
    await s.go(); await s.say('undo'); expect(s.log()).toEqual([]);
  });
  it('what the helper leaves to the Coach waits for its turn, and is asked of the helper only once', async () => {
    const go: (() => void)[] = [], s = setup(await fresh(), { quick: async () => ({ text: 'NO', usd: 0, ms: 1 }), ask: () => new Promise((r) => { go.push(() => r({ reply: { say: 'Hm.', actions: [] }, usd: 0, ms: 0 })); }) });
    const big = s.start('why am I so tired lately'); await vi.waitFor(() => expect(go).toHaveLength(1));
    const food = s.start('chicken and rice'); await vi.waitFor(() => expect(s.asked).toHaveLength(1)); await new Promise((r) => setTimeout(r, 5));
    expect(go).toHaveLength(1);
    go[0](); await big.answer; await vi.waitFor(() => expect(go).toHaveLength(2)); go[1](); await food.answer;
    expect([s.asked.length, s.talk()]).toEqual([1, ['> why am I so tired lately', 'Hm.', '> chicken and rice', 'Hm.']]);
  });
  it('the same line twice in one moment is saved once and asked about', async () => {
    const s = await slow('coach'), two = [s.start('3 eggs'), s.start('3 eggs')];
    await Promise.all(two.map((x) => x.answer));
    expect(s.log()).toHaveLength(1);
    expect(s.talk().at(-1)).toMatch(/Again\?/u);
  });
});

it('raw or cooked: when the second half fails, what he ate stays in the log', async () => {
  const s = setup(await fresh()), r = await s.say('250 g rice');
  if (!r.ok) throw new Error(r.error);
  const undo = vi.spyOn(s.e, 'undo').mockResolvedValueOnce({ status: 'failed' } as never);
  expect(await s.chat.swap(r.msg.id, r.msg.a!.did[0].actionId)).toBe('failed');
  undo.mockRestore();
  expect(s.log()).toEqual(['Ris 250']);
});

it('a double tap on Send saves the line once, and asks about the second', async () => {
  const s = setup(await fresh());
  await Promise.all([s.start('3 eggs').answer, s.start('3 eggs').answer]);
  expect(s.log()).toHaveLength(1);
  expect(s.talk().at(-1)).toMatch(/Again\?$/u);
});
