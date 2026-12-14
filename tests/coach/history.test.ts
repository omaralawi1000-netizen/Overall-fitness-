import { describe, expect, it } from 'vitest';
import { archive, everything, mergeIn, past, type Kept, type Past } from '../../src/coach/history';
import { exportBackup, parseBackup, restore } from '../../src/engine/backup';
import { fresh, water } from '../engine/helpers';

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

describe('chats in a backup', () => {
  it('carry through export, check and restore; an older file with no chats opens as before', async () => {
    const { e } = await fresh();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const old = await exportBackup(e); // made the way every file was made before chats existed
    expect('coach' in old).toBe(false);
    expect((await parseBackup(JSON.stringify(old))).ok).toBe(true);

    const b = await exportBackup(e, new Date(), run(0, 3));
    const p = await parseBackup(JSON.stringify(b));
    expect(p.ok && p.backup.coach?.msgs).toHaveLength(3);
    // the chats are under the checksum, and a broken chat list is refused
    const edited = JSON.parse(JSON.stringify(b)); edited.coach.msgs[0].text = 'changed';
    expect((await parseBackup(JSON.stringify(edited))).ok).toBe(false);
    const broken = JSON.parse(JSON.stringify(b)); broken.coach.msgs = [{ id: 1 }];
    expect((await parseBackup(JSON.stringify(broken))).ok).toBe(false);

    const { e: other } = await fresh();
    if (!p.ok) throw new Error('unreachable');
    expect((await restore(other, p.backup, 'merge')).status).toBe('saved');
    other.close(); e.close();
  });
});
