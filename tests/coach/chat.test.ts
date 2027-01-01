// The conversation both screens draw (src/coach/chat.ts): what the web page did inline until 3 Dec, now shared with the
// phone app. Offline: the model is scripted, the storage is a plain map, the engine is a fresh test database.
import { describe, expect, it } from 'vitest';
import { CHAT_KEYS, coachChat, type Kept } from '../../src/coach/chat';
import type { ModelReply } from '../../src/coach/coach';
import { FEEDBACK_KEY, type Rating } from '../../src/coach/feedback';
import type { Ask } from '../../src/coach/send';
import { dataCounts, greeting } from '../../src/coach/words';
import type { NewRecord } from '../../src/engine/plan';
import { dayKeyAt } from '../../src/engine/time';
import { finishSession, startSession, tickSet } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

const say = (s: string, actions: ModelReply['actions'] = []): ModelReply => ({ say: s, actions });
function kept(): Kept & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
}
async function setup(replies: (ModelReply | null)[], o: { lang?: 'en' | 'da'; store?: ReturnType<typeof kept>; slow?: Promise<void> } = {}) {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 160, kcal: 2800 } } as NewRecord }] });
  const calls: string[] = [];
  const ask: Ask = async (_model, req) => {
    calls.push(req.turns.at(-1)!.text);
    if (o.slow) await o.slow;
    const r = replies.shift();
    return r ? { reply: r, usd: 0.002, ms: 10 } : { error: 'Claude is busy right now. Try again in a moment.', usd: 0, ms: 10 };
  };
  const store = o.store ?? kept();
  const pruned: string[] = [];
  const chat = coachChat({ engine: () => f.e, kept: store, ask, lang: () => o.lang ?? 'en', tz: () => TZ, now: f.c.now, onPrune: (ids) => pruned.push(...ids) });
  return { f, chat, store, calls, pruned };
}

describe("the home's line, tapped", () => {
  it('opens the talk in the Coach\'s words, so "why?" is answered against it', async () => {
    const f = await fresh();
    const turns: { role: string; text: string }[][] = [];
    const ask: Ask = async (_model, req) => { turns.push(req.turns.map((t) => ({ role: t.role, text: t.text }))); return { reply: say('Last week you stopped at 8 with reps to spare.'), usd: 0.001, ms: 5 }; };
    const chat = coachChat({ engine: () => f.e, kept: kept(), ask, lang: () => 'en', tz: () => TZ, now: f.c.now });
    const m = chat.lead('You had reps left on rows last week.');
    expect(m).toMatchObject({ role: 'lead', text: 'You had reps left on rows last week.' });
    // a second tap on the same line adds nothing
    expect(chat.lead('You had reps left on rows last week.')).toBeNull();
    chat.mine('why?');
    const r = await chat.answer('why?');
    if (!r.ok) throw new Error(r.error);
    expect(chat.msgs.map((x) => x.role)).toEqual(['lead', 'me', 'co']);
    const sent = turns[0];
    expect(sent.at(-1)!.text).toMatch(/why\?/);
    expect(sent.slice(0, -1).some((t) => t.role !== 'user' && t.text.includes('reps left on rows'))).toBe(true);
  });

  it('waits while an answer is on its way, and never leads an empty line', async () => {
    let go!: () => void;
    const slow = new Promise<void>((r) => { go = r; });
    const s = await setup([say('ok')], { slow });
    expect(s.chat.lead('   ')).toBeNull();
    s.chat.mine('hi');
    const p = s.chat.answer('hi');
    expect(s.chat.lead('Pull is at 15:20.')).toBeNull();
    go(); await p;
    expect(s.chat.lead('Pull is at 15:20.')).not.toBeNull();
  });
});

describe('the conversation a screen draws', () => {
  it('keeps the message and the answer, and both survive a reopen', async () => {
    const s = await setup([say('Keep the 2,800 kcal and add a protein snack after training.')]);
    s.chat.mine('should I eat more before training?');
    const r = await s.chat.answer('should I eat more before training?');
    if (!r.ok) throw new Error(r.error);
    expect(s.chat.msgs.map((m) => m.role)).toEqual(['me', 'co']);
    expect(r.msg.a).toMatchObject({ said: 'should I eat more before training?', model: 'claude-sonnet-5-5', usd: 0.002 });
    expect(r.msg.a!.facts).toMatch(/FACTS|today|kcal/i);
    expect(s.chat.canMore(r.msg.id)).toBe(true);
    const again = coachChat({ engine: () => s.f.e, kept: s.store, ask: async () => ({ error: 'x', usd: 0, ms: 0 }), lang: () => 'en', tz: () => TZ });
    expect(again.msgs.map((m) => m.text)).toEqual(s.chat.msgs.map((m) => m.text));
    // More needs the answer's own fact sheet, which only the session that built it has
    expect(again.canMore(r.msg.id)).toBe(false);
  });

  it('a failed call keeps the person\'s message, adds no answer, and counts what it cost', async () => {
    const s = await setup([null]);
    s.chat.mine('how is my training?');
    const r = await s.chat.answer('how is my training?');
    expect(r).toEqual({ ok: false, error: 'Claude is busy right now. Try again in a moment.' });
    expect(s.chat.msgs.map((m) => m.role)).toEqual(['me']);
    expect(s.chat.busy).toBe(false);
    expect(s.chat.summary()).toMatchObject({ usd: 0, answers: 0 });
  });

  it('is busy while an answer is on its way, and a new conversation waits for it', async () => {
    let go!: () => void;
    const s = await setup([say('Fine.')], { slow: new Promise<void>((r) => { go = r; }) });
    s.chat.mine('hi');
    const p = s.chat.answer('hi');
    expect(s.chat.busy).toBe(true);
    expect(s.chat.reset()).toBe(false);
    go();
    await p;
    expect(s.chat.busy).toBe(false);
    expect(s.chat.reset()).toBe(true);
    expect(s.chat.msgs).toHaveLength(0);
    expect(s.store.get(CHAT_KEYS.talk, null)).toMatchObject({ convo: [] });
  });

  it('Undo takes a change back once; a second tap does nothing', async () => {
    const s = await setup([say('Logged 500 ml.', [{ how: 'do', name: 'log_water', ml: 500 }])]);
    s.chat.mine('log 500 ml water');
    const r = await s.chat.answer('log 500 ml water');
    if (!r.ok) throw new Error(r.error);
    expect(s.f.e.all('water')).toHaveLength(1);
    const act = r.msg.a!.did[0].actionId;
    const [one, two] = await Promise.all([s.chat.undo(r.msg.id, act), s.chat.undo(r.msg.id, act)]);
    expect([one, two]).toEqual([true, false]);
    expect(s.f.e.all('water')).toHaveLength(0);
    expect(r.msg.a!.did[0].undone).toBe(true);
    expect(await s.chat.undo(r.msg.id, act)).toBe(false);
  });

  it('opening the Coach again while an answer is still running leaves it alone (Codex, 13 Dec)', async () => {
    let go!: () => void;
    const slow = new Promise<void>((r) => { go = r; });
    const s = await setup([say('Logged 500 ml.', [{ how: 'do', name: 'log_water', ml: 500 }])], { slow });
    const mine = s.chat.mine('log 500 ml water');
    const answer = s.chat.answer('log 500 ml water');
    await new Promise((r) => setTimeout(r, 0));
    expect(await s.chat.recoverPending()).toEqual([]);
    expect(s.chat.msgs.find((m) => m.id === mine.id)?.waiting).toBeDefined();
    go();
    const r = await answer;
    if (!r.ok) throw new Error(r.error);
    expect(r.msg.a!.did).toHaveLength(1);
  });

  it('after the app closed mid-answer, "no, 250 ml" is about the change that was saved last', async () => {
    const s = await setup([]);
    s.chat.mine('log 300 ml water');
    await s.chat.answer('log 300 ml water');
    const cut = s.chat.mine('log 500 ml water');
    await s.f.e.commit({ id: `${cut.id}.action.0`, type: 'coach.log_water', label: 'logged 500 ml water', source: 'coach', ops: [{ op: 'create', record: { id: 'w500', kind: 'water', day: '2026-11-02', ml: 500 } as NewRecord }] });
    expect(await s.chat.recoverPending()).toHaveLength(1);
    s.chat.mine('no, 250 ml');
    await s.chat.answer('no, 250 ml');
    expect(s.f.e.all('water').map((w) => w.ml)).toEqual([300, 250]);
  });

  it('Undo after you changed the same thing by hand keeps your change and says why (Codex, 13 Dec)', async () => {
    const s = await setup([say('Logged 500 ml.', [{ how: 'do', name: 'log_water', ml: 500 }])]);
    s.chat.mine('log 500 ml water');
    const r = await s.chat.answer('log 500 ml water');
    if (!r.ok) throw new Error(r.error);
    const w = s.f.e.all('water')[0];
    await s.f.e.commit({ type: 'water.edit', label: 'edit', ops: [{ op: 'update', id: w.id, set: { ml: 750 } }] });
    expect(await s.chat.undoDetailed(r.msg.id, r.msg.a!.did[0].actionId)).toBe('changed');
    expect(s.f.e.all('water')[0]).toMatchObject({ ml: 750 });
    expect(r.msg.a!.did[0].undone).toBeFalsy();
  });

  it('a second workout of the day, started with the button, can be opened from there like one started by saying so', async () => {
    const s = await setup([]), at = s.f.c.now(), routine = { id: 'push', kind: 'routine', name: 'Push', items: [{ id: 'i', exerciseId: 'bench-press', warmupSets: 0, workingSets: 3, repMin: 8, repMax: 10, restSec: 120 }] } as unknown as NewRecord;
    await s.f.e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: routine }, ...startSession({ id: 'one', now: at, day: dayKeyAt(at, TZ), name: 'Pull', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [1].map(() => ({ type: 'working' as const, plan: { kg: 80, repMin: 8 } })) }] }).ops] });
    await s.f.e.commit({ type: 'x', label: 'x', ops: tickSet({ session: s.f.e.all('session')[0], set: s.f.e.all('set')[0], done: { kg: 80, reps: 8 }, now: at }) });
    await s.f.e.commit({ type: 'x', label: 'x', ops: finishSession(s.f.e.all('session')[0], at) });
    s.chat.mine('start push');
    const r = await s.chat.answer('start push');
    if (!r.ok) throw new Error(r.error);
    expect(r.msg.text).toContain('already trained today');
    expect(r.msg.a!.open).toBeUndefined();
    expect(await s.chat.apply(r.msg.id)).toBe(true);
    expect(r.msg.a!.open).toBe('workout');
  });

  it('Apply makes the offered change once, even on a double tap, and a later "yes" can\'t make it again', async () => {
    const water = { name: 'log_water' as const, ml: 500 };
    const s = await setup([say('Want me to log 500 ml?', [{ how: 'offer', ...water }]), say('Done.', [{ how: 'do', ...water }])]);
    s.chat.mine('I drank my bottle on the way home');
    const r = await s.chat.answer('I drank my bottle on the way home');
    if (!r.ok) throw new Error(r.error);
    expect(r.msg.a!.offer?.label).toBeTruthy();
    const [one, two] = await Promise.all([s.chat.apply(r.msg.id), s.chat.apply(r.msg.id)]);
    expect([one, two]).toEqual([true, false]);
    expect(s.f.e.all('water')).toHaveLength(1);
    expect(r.msg.a!.did).toHaveLength(1);
    expect(r.msg.a!.offer!.applied).toBe(true);
    expect(await s.chat.apply(r.msg.id)).toBe(false);
  });

  it('a "yes" in words retires the Apply button it accepted, and the last answer loses its More', async () => {
    const water = { name: 'log_water' as const, ml: 500 };
    const s = await setup([say('Want me to log 500 ml?', [{ how: 'offer', ...water }]), say('Logged 500 ml.', [{ how: 'do', ...water }])]);
    s.chat.mine('I drank my bottle on the way home');
    const first = await s.chat.answer('I drank my bottle on the way home');
    if (!first.ok) throw new Error(first.error);
    s.chat.mine('yes');
    const r = await s.chat.answer('yes');
    if (!r.ok) throw new Error(r.error);
    expect(r.redraw).toEqual([first.msg.id]);
    expect(first.msg.a!.offer!.applied).toBe(true);
    expect(s.chat.canMore(first.msg.id)).toBe(false);
    expect(s.chat.canMore(r.msg.id)).toBe(false); // the phone answered the yes itself, so there is nothing more to ask for
    expect(await s.chat.apply(first.msg.id)).toBe(false);
    expect(s.f.e.all('water')).toHaveLength(1);
  });

  it('More adds to the newest answer once, and its cost counts', async () => {
    const s = await setup([say('Drink more water.'), say('Spread it over the morning.')]);
    s.chat.mine('am I drinking enough?');
    const r = await s.chat.answer('am I drinking enough?');
    if (!r.ok) throw new Error(r.error);
    const [x, y] = await Promise.all([s.chat.more(r.msg.id), s.chat.more(r.msg.id)]);
    expect(x).toEqual({ ok: true });
    expect(y.ok).toBe(false);
    expect(r.msg.a!.more).toBe('Spread it over the morning.');
    expect(s.calls.at(-1)).toBe('(tapped More)');
    expect(s.chat.canMore(r.msg.id)).toBe(false);
    expect(s.chat.summary().usd).toBeCloseTo(0.004);
  });

  it('a thumbs-down keeps the whole turn, a note replaces it, and sending marks it sent', async () => {
    const s = await setup([say('Fine.')], { lang: 'da' });
    s.chat.mine('hvordan går det?');
    const r = await s.chat.answer('hvordan går det?');
    if (!r.ok) throw new Error(r.error);
    s.chat.rate(r.msg.id, 'down');
    s.chat.rate(r.msg.id, 'down', 'too short');
    const list = s.store.get<Rating[]>(FEEDBACK_KEY, []);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ thumb: 'down', note: 'too short', lang: 'da', said: 'hvordan går det?', answer: 'Fine.' });
    expect(list[0].facts.length).toBeGreaterThan(20);
    expect(s.chat.summary()).toMatchObject({ down: 1, unsent: 1 });
    s.chat.markSent(list);
    expect(s.chat.summary().unsent).toBe(0);
  });

  it('keeps the newest 80 messages and tells the screen which went', async () => {
    const store = kept();
    store.put(CHAT_KEYS.msgs, Array.from({ length: 80 }, (_, i) => ({ id: `old${i}`, role: 'me', text: `m${i}`, at: i })));
    const s = await setup([], { store });
    s.chat.mine('one more');
    expect(s.chat.msgs).toHaveLength(80);
    expect(s.pruned).toEqual(['old0']);
    expect(s.chat.msgs.at(-1)!.text).toBe('one more');
  });

  it('the greeting and the data line', async () => {
    const s = await setup([]);
    expect(greeting('en', 7, 'Omar Alawi')).toBe('Good morning, Omar');
    expect(greeting('da', 22)).toBe('God aften');
    expect(dataCounts(s.f.e, 'en')).toBe('No training or food data yet');
    const workout = (id: string, state: string) => ({ id, state });
    const e = { all: (kind: string) => (kind === 'session' ? [workout('a', 'finished'), workout('b', 'discarded'), workout('c', 'planned'), workout('d', 'active')] : []) } as unknown as typeof s.f.e;
    expect(dataCounts(e, 'en'), 'only what was really done').toBe('1 workout · 0 foods logged');
  });
});
