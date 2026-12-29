import { describe, expect, it } from 'vitest';
import { archive, everything, mergeIn, past, pastForBackup, restorePast, withoutDeadUndo, type Kept, type Past } from '../../src/coach/history';
import { CHAT_KEYS, coachChat } from '../../src/coach/chat';
import type { Ask } from '../../src/coach/send';
import { PAST_KEY } from '../../src/coach/history';
import { fresh, TZ } from '../engine/helpers';

/** a phone's small saved values: JSON text by key, like localStorage */
function store(failAfter = Infinity) {
  const m = new Map<string, string>(); let puts = 0;
  const k: Kept = {
    get: (key, d) => { try { const v = m.get(key); return v === undefined ? d : JSON.parse(v); } catch { return d; } },
    put: (key, v) => { if (puts++ >= failAfter) return false; m.set(key, JSON.stringify(v)); return true; },
  };
  return { m, k };
}
const msg = (i: number): Past => ({ id: `m${i}`, role: i % 2 ? 'co' : 'me', text: `message ${i}`, at: 1000 + i });
const run = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => msg(a + i));

describe('Coach history, review fixes', () => {
  it('keeps the expanded answer (More) of a message', () => {
    const { k } = store();
    const withMore = Object.assign({ ...msg(1) }, { a: { facts: 'x', more: 'the longer answer' } });
    archive(k, [withMore]);
    expect(past(k)[0]!.more).toBe('the longer answer');
    expect(everything(k, [Object.assign({ ...msg(2) }, { a: { more: 'live more' } })]).at(-1)!.more).toBe('live more');
  });

  it('a restore that cannot finish leaves the history exactly as it was, and a finished one switches in one step', () => {
    const { k, m } = store();
    archive(k, run(100, 500)); // 400 on the phone
    const before = JSON.stringify(past(k));
    const fail = { ...k, put: (key: string, v: unknown) => (/\.g[a-z0-9]+\.1$/.test(key) ? false : k.put(key, v)) } as Kept;
    expect(mergeIn(fail, run(0, 200), [])).toBeNull(); // says it failed, and gave the staged space back
    expect([...m].filter(([key, v]) => key.includes('.g') && v !== '[]')).toEqual([]);
    expect(JSON.stringify(past(k))).toBe(before);
    expect(mergeIn(k, run(0, 200), [])).toBe(100); // 100-199 are here already
    expect(past(k)).toHaveLength(500);
    expect(past(k)[0]!.id).toBe('m0');
    expect(archive(k, [msg(900)])).toBe(true);
    expect(past(k).at(-1)!.id).toBe('m900');
    expect(m.get('a2:coach.hist.0')).toBe('[]'); // the old set was emptied
  });
});

describe('Coach history, round 3', () => {
  it('replaying a big batch after a kill adds nothing twice', () => {
    const { k } = store();
    archive(k, run(0, 600));
    archive(k, run(0, 600));
    expect(past(k)).toHaveLength(600);
  });

  it('a restore that sees another tab archive meanwhile stops and keeps both', () => {
    const { k } = store();
    archive(k, run(0, 10));
    let once = true;
    const racing: Kept = { get: k.get, put: (key, v) => { const r = k.put(key, v); if (once && key.includes('.g')) { once = false; archive(k, [msg(500)]); } return r; } };
    expect(mergeIn(racing, run(100, 110), [])).toBeNull();
    expect(past(k).map((x) => x.id)).toEqual([...run(0, 10).map((x) => x.id), 'm500']);
    expect(mergeIn(k, run(100, 110), [])).toBe(10); // run again: fine
  });
});

describe('Coach history, round 4', () => {
  it('an archive that lands while the restore is still reading the history is not lost', () => {
    const { k } = store();
    archive(k, [msg(1)]);
    let once = true;
    const racing: Kept = { get: (key, d) => { const v = k.get(key, d); if (once && key.includes('.hist.0')) { once = false; archive(k, [msg(2)]); } return v; }, put: k.put };
    expect(mergeIn(racing, [msg(3)], [])).toBeNull();
    expect(past(k).map((x) => x.id)).toEqual(['m1', 'm2']);
  });
});

describe('Coach history, round 5', () => {
  it('two restores at once: one wins, the other cleans only its own chunks', () => {
    const { k } = store();
    archive(k, run(0, 5));
    let inner = true;
    const slow: Kept = { get: k.get, put: (key, v) => { const r = k.put(key, v); if (inner && key.includes('.g')) { inner = false; expect(mergeIn(k, run(100, 103), [])).toBe(3); } return r; } };
    expect(mergeIn(slow, run(200, 202), [])).toBeNull(); // saw the first one finish, so it stops
    expect(past(k).map((x) => x.id)).toEqual([...run(0, 5).map((x) => x.id), 'm100', 'm101', 'm102']);
  });
});

describe('Coach history, round 6', () => {
  it('a read that a finished restore interrupts reads again, so a backup never misses chats', () => {
    const { k } = store();
    archive(k, run(0, 400));
    let once = true;
    const racing: Kept = { get: (key, d) => { const v = k.get(key, d); if (once && key === 'a2:coach.hist.0') { once = false; mergeIn(k, [msg(1000)], []); } return v; }, put: k.put };
    expect(past(racing)).toHaveLength(401);
  });
});

describe('Coach history, round 7', () => {
  it('a replay after a restore moved newer messages in adds nothing twice', () => {
    const { k } = store();
    archive(k, [msg(1)]);
    mergeIn(k, run(1000, 1600), []);
    expect(archive(k, [msg(1)])).toBe(true);
    expect(past(k)).toHaveLength(601);
    expect(new Set(past(k).map((x) => x.id)).size).toBe(601);
  });
});

describe('Coach history', () => {
  it('keeps what falls off the screen, in order, and nothing twice', () => {
    const { k } = store();
    expect(archive(k, run(0, 5))).toBe(true);
    expect(archive(k, run(3, 8))).toBe(true); // a kill before the screen dropped them: 3 and 4 come again
    expect(past(k).map((m) => m.id)).toEqual(run(0, 8).map((m) => m.id));
  });

  it('a very long history stays in small chunks: adding one message writes one chunk, opening reads none', () => {
    const { k, m } = store();
    archive(k, run(0, 5000));
    expect(past(k)).toHaveLength(5000);
    const before = new Map(m);
    archive(k, [msg(5000)]);
    const changed = [...m].filter(([key, v]) => before.get(key) !== v).map(([key]) => key);
    expect(changed.length).toBeLessThanOrEqual(2); // the last chunk, and the index only when a chunk was added
    expect([...m.keys()].every((x) => x.startsWith('a2'))).toBe(true); // "Delete all data" clears them too
    expect(Math.max(...[...m].map(([, v]) => v.length))).toBeLessThan(40_000);
  });

  it('when the history cannot be saved it says so (the screen then keeps the messages) and what was there stays', () => {
    const { k } = store(2);
    expect(archive(k, run(0, 3))).toBe(true);
    expect(archive(k, run(3, 6))).toBe(false);
    expect(past(k).map((x) => x.id)).toEqual(['m0', 'm1', 'm2']);
  });

  it('a killed save never loses: chunk written, index not', () => {
    const { k, m } = store();
    archive(k, run(0, 200));
    const idx = m.get('a2:coach.hist')!;
    archive(k, run(200, 300)); // second chunk and the index
    m.set('a2:coach.hist', idx); // the kill: the index is still the old one
    expect(past(k)).toHaveLength(200);
    expect(archive(k, run(200, 300))).toBe(true); // next save writes the chunk again, no copies
    expect(past(k)).toHaveLength(300);
  });

  it('damaged chunks and an old install with no history at all are fine', () => {
    const { k, m } = store();
    expect(past(k)).toEqual([]);
    archive(k, run(0, 450));
    m.set('a2:coach.hist.1', '{not json');
    expect(past(k)).toHaveLength(250);
    m.set('a2:coach.hist', '"junk"');
    expect(past(k)).toEqual([]);
  });

  it('everything = old messages + the ones on screen, each once', () => {
    const { k } = store();
    archive(k, run(0, 3));
    const live = run(2, 6).map((x) => Object.assign({ ...x }, { a: { facts: "big" } }));
    const all = everything(k, live);
    expect(all.map((x) => x.id)).toEqual(run(0, 6).map((x) => x.id));
    expect(Object.keys(all[5]!).sort()).toEqual(['at', 'id', 'role', 'text']);
  });

  it('a restore onto a phone that already has chats adds, never deletes or doubles', () => {
    const { k } = store();
    archive(k, run(10, 14));
    const live = run(14, 16);
    expect(mergeIn(k, [...run(0, 12), ...run(14, 16)], live)).toBe(10); // 0-9 are new; 10, 11 are here; 14, 15 are on screen
    expect(past(k).map((x) => x.id)).toEqual(run(0, 14).map((x) => x.id));
    expect(mergeIn(k, run(0, 14), live)).toBe(0);
  });
});


const M = CHAT_KEYS.msgs;
describe('the chat keeps old messages', () => {
  const quiet: Ask = async () => ({ error: 'no', usd: 0, ms: 1 });
  async function chatOn(k: Kept) {
    const f = await fresh();
    return { f, chat: coachChat({ engine: () => f.e, kept: k, ask: quiet, lang: () => 'en', tz: () => TZ, now: f.c.now }) };
  }

  it('past 80, the oldest go to the history, the screen and what the model sees are as before', async () => {
    const { k } = store();
    k.put(M, run(0, 80));
    const { chat } = await chatOn(k);
    chat.mine('one more');
    expect(chat.msgs).toHaveLength(80);
    expect(past(k).map((x) => x.id)).toEqual(['m0']);
    expect(k.get<{ convo: unknown[] }>('a2:coach.talk', { convo: [] }).convo).toEqual([]);
  });

  it('a new conversation keeps the old one in the history, and a full history keeps messages on screen', async () => {
    const a = store();
    a.k.put(M, run(0, 5));
    const { chat } = await chatOn(a.k);
    expect(chat.reset()).toBe(true);
    expect(chat.msgs).toHaveLength(0);
    expect(past(a.k)).toHaveLength(5);

    const seed = new Map<string, string>([[M, JSON.stringify(run(0, 80))]]);
    const k2: Kept = { get: (key, d) => (seed.has(key) ? JSON.parse(seed.get(key)!) : d), put: () => false };
    const { chat: c2 } = await chatOn(k2);
    c2.mine('x');
    expect(c2.msgs).toHaveLength(81); // kept on screen, not dropped
    expect(c2.reset()).toBe(false); // the history can't be saved, so the conversation is not cleared
    expect(c2.msgs).toHaveLength(81);
  });

  it('a backup carries the whole history; a restore adds it to a phone that has chats and never touches them', () => {
    const src = store();
    src.k.put(M, run(100, 103));
    archive(src.k, run(0, 100));
    const text = pastForBackup(src.k, M)!;
    expect(JSON.parse(text)).toHaveLength(103);
    expect(PAST_KEY).toBe('a2:coach.past');

    const dst = store();
    dst.k.put(M, run(98, 101)); // a phone with its own, partly the same, chats
    archive(dst.k, run(50, 60));
    expect(restorePast(dst.k, text, M)).toBe(100 - 10 + 0); // 0-49 and 60-97 are new here; 98-100 are on screen
    expect(restorePast(dst.k, text, M)).toBe(0);
    expect(dst.k.get<Past[]>(M, [])).toHaveLength(3);
    expect(restorePast(dst.k, undefined, M)).toBe(0);
    expect(restorePast(dst.k, '{broken', M)).toBe(0);
    const none = { get: dst.k.get, put: () => false } as Kept;
    expect(restorePast(none, JSON.stringify(run(500, 510)), M)).toBeNull();
  });

  it('no history at all on an old install: nothing to carry', () => {
    const { k } = store();
    expect(pastForBackup(k, M)).toBeUndefined();
  });

  it('a talk from another phone keeps what it says it did, without an Undo that phone\'s change is needed for', async () => {
    const did = (actionId: string) => ({ actionId, label: `Did ${actionId}` });
    const msgs = [{ ...msg(0) }, { ...msg(1), a: { did: [did('gone'), did('here')], offer: { id: 'o' } } }, { ...msg(3), a: { did: [] } }];
    const file = { [M]: JSON.stringify(msgs), 'a2:coach.talk': '{"x":1}' };
    const out = await withoutDeadUndo(file, M, async (id) => id === 'here');
    expect(JSON.parse(out[M])).toEqual([msgs[0], { ...msgs[1], a: { did: [{ ...did('gone'), gone: true }, did('here')], offer: { id: 'o' } } }, msgs[2]]);
    expect(out['a2:coach.talk']).toBe('{"x":1}');
    // nothing to change, or not a list: exactly as it came
    expect(await withoutDeadUndo({ [M]: 'broken' }, M, async () => false)).toEqual({ [M]: 'broken' });
    expect(await withoutDeadUndo({}, M, async () => false)).toEqual({});
  });
});
