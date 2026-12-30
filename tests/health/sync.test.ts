import { describe, expect, it } from 'vitest';
import type { NewRecord } from '../../src/engine/plan';
import { exportBackup, parseBackup, restore, WATCH_GONE } from '../../src/engine/backup';
import { FRESH, sendAll, syncWatch, takeBack, type CameIn, type WatchKept, type WatchPort } from '../../src/health/sync';
import type { SendPlan } from '../../src/health/send';
import { WATCH_KINDS, type ReadWindow, type WatchKind, type WatchRead } from '../../src/health/watch';
import { clock, fresh } from '../engine/helpers';

const DAY = 86_400_000, SAMSUNG = 'com.sec.android.app.shealth';
const start = Date.parse('2026-12-10T12:00:00+01:00');

/** Samsung Health and Android as they would answer: what is there, by when it was, and what Aven wrote, handed back. */
function phone() {
  let kept: WatchKept = { ...FRESH, on: true, send: true };
  interface Phone { asked: ReadWindow[]; wrote: SendPlan[]; fails: WatchKind | null; refuses: boolean; sleep: WatchRead['sleep']; weights: WatchRead['weights']; notes: [number, number][]; reads: WatchKind[]; port: WatchPort }
  const p: Phone = {
    asked: [], wrote: [], fails: null, refuses: false,
    sleep: [], weights: [], notes: [],
    reads: [...WATCH_KINDS],
    port: {
      state: () => ({ supported: true, reads: p.reads, writes: ['weight', 'food'], history: true }),
      read: async (w) => {
        p.asked.push(w);
        return { ...w, kinds: Object.fromEntries(p.reads.map((k) => [k, k === p.fails ? 'failed' : 'ok'])), days: [], workouts: [], points: [], notes: p.notes,
          sleep: p.fails === 'sleep' ? [] : p.sleep.filter((s) => s.start >= w.from && s.start < w.to), weights: p.weights.filter((x) => x.at >= w.from && x.at < w.to) } as WatchRead;
      },
      write: async (plan) => {
        if (p.refuses) throw new Error('no');
        p.wrote.push(plan);
        for (const w of plan.weights) p.weights.push({ id: `copy-${w.id}-${p.wrote.length}`, app: SAMSUNG, seen: w.at, at: w.at, kg: w.kg }, { id: `own-${w.id}`, app: 'dev.aven2.app', seen: w.at, at: w.at, kg: w.kg });
      },
      forgetNotes: (upTo) => { p.notes = p.notes.filter(([at]) => at > upTo); },
      kept: () => kept, keep: (k) => { kept = JSON.parse(JSON.stringify(k)) as WatchKept; }, going: () => true,
    },
  };
  return p;
}
const night = (daysAgo: number): WatchRead['sleep'][number] => { const end = start - daysAgo * DAY - 5 * 3600_000; return { id: `n${daysAgo}`, app: SAMSUNG, seen: end, start: end - 8 * 3600_000, end, stages: [[4, end - 8 * 3600_000, end]], heart: [] }; };
const weigh = (kg: number): NewRecord => ({ id: `w${kg}`, kind: 'bodyweight', kg, at: start - 3600_000, day: '2026-12-10' }) as NewRecord;

describe('a sync', () => {
  it('brings in the latest days and then all the older ones, once', async () => {
    const { e, c } = await fresh({ c: clock(start) }), p = phone();
    p.sleep = [night(0), night(100), night(700)];
    await syncWatch(e, p.port);
    expect(e.all('sleep').map((s) => s.hcId).sort()).toEqual(['n0', 'n100', 'n700']);
    expect(p.port.kept()).toMatchObject({ backDone: true, syncedAt: start, lastAt: start, failed: [] });
    const pieces = p.asked.length;
    c.tick(3600_000);
    await syncWatch(e, p.port);
    expect(p.asked).toHaveLength(pieces + 1);
    // nothing in the history list, and nothing for "undo that" to take back by mistake
    expect(e.actions()).toEqual([]);
  });
  it('says what has come in after every piece, the newest days first', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone(), said: CameIn[] = [];
    p.sleep = [night(0), night(100), night(700)];
    p.port.came = (c) => { said.push(c); };
    expect(await syncWatch(e, p.port)).toBe(true);
    expect(said[0]).toMatchObject({ sleep: 1 });
    expect(said.at(-1)).toMatchObject({ sleep: 3 });
    expect(said.map((c) => c.back)).toEqual(said.map((c) => c.back).sort((a, b) => b - a));
    expect(p.asked.map((w) => w.from)).toEqual(said.map((c) => c.back));
  });
  it('goes on where it was when the app went away in the middle', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    p.sleep = [night(0), night(100), night(700)];
    p.port.going = () => p.asked.length < 5;
    expect(await syncWatch(e, p.port)).toBe(false);
    const { backTo } = p.port.kept();
    expect(e.all('sleep')).toHaveLength(2);
    p.port.going = () => true;
    expect(await syncWatch(e, p.port)).toBe(true);
    expect(p.asked[6].to).toBe(backTo);
    expect(e.all('sleep')).toHaveLength(3);
  });
  it('reads the older days again when one more kind is allowed', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    p.reads = ['steps'];
    await syncWatch(e, p.port);
    const pieces = p.asked.length;
    p.reads = [...WATCH_KINDS]; p.sleep = [night(100)];
    await syncWatch(e, p.port);
    expect(p.asked).toHaveLength(pieces * 2);
    expect(e.all('sleep')).toHaveLength(1);
  });
  it('waits with the older days when something can’t be read, but not for ever', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    p.fails = 'leanKg'; p.sleep = [night(0), night(100)];
    for (let i = 0; i < 3; i++) await syncWatch(e, p.port);
    expect(e.all('sleep')).toHaveLength(1);
    expect(p.port.kept()).toMatchObject({ failed: ['leanKg'], syncedAt: start });
    await syncWatch(e, p.port);
    expect(e.all('sleep')).toHaveLength(2);
    expect(p.port.kept().backDone).toBe(true);
  });
  it('never skips older days because Health Connect asked for a pause', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone(), read = p.port.read;
    p.sleep = [night(0), night(100)];
    let busy = true;
    p.port.read = async (w) => { const x = await read(w); return busy && w.to < start ? { ...x, sleep: [], kinds: { ...x.kinds, sleep: 'failed' } } : x; };
    for (let i = 0; i < 6; i++) await syncWatch(e, p.port);
    expect(p.port.kept().backDone).toBeUndefined();
    busy = false;
    await syncWatch(e, p.port);
    expect(e.all('sleep')).toHaveLength(2);
    expect(p.port.kept()).toMatchObject({ backDone: true, stuck: 0 });
  });
  it('a kind that was skipped gets its older days once it can be read again', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    p.fails = 'sleep'; p.sleep = [night(0), night(100)];
    for (let i = 0; i < 4; i++) await syncWatch(e, p.port);
    expect(p.port.kept().backDone).toBe(true);
    p.fails = null;
    await syncWatch(e, p.port);
    expect(e.all('sleep')).toHaveLength(2);
    const pieces = p.asked.length;
    await syncWatch(e, p.port);
    expect(p.asked).toHaveLength(pieces + 1);
  });
  it('misses no day after three months away', async () => {
    const { e, c } = await fresh({ c: clock(start) }), p = phone();
    await syncWatch(e, p.port);
    p.sleep = [night(-10), night(-90)];
    c.tick(91 * DAY);
    await syncWatch(e, p.port);
    expect(e.all('sleep')).toHaveLength(2);
  });
  it('lets go of the step notes only when they are saved, and does nothing while disconnected', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    p.notes = [[start - 3600_000, 4000]];
    p.port.keep({ ...p.port.kept(), on: false });
    await syncWatch(e, p.port);
    expect(p.asked).toEqual([]);
    p.port.keep({ ...p.port.kept(), on: true });
    await syncWatch(e, p.port);
    expect(p.notes).toEqual([]);
    expect(e.all('healthDay')[0].stepsAt).toEqual([[660, 4000]]);
  });
  it('a workout deleted in old Aven stays deleted', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone(), read = p.port.read;
    await e.setMeta(WATCH_GONE, ['w1']);
    p.port.read = async (w) => ({ ...await read(w), workouts: [{ id: 'w1', app: SAMSUNG, seen: 1, type: 33, start: start - DAY, end: start - DAY + 1800_000 }] });
    await syncWatch(e, p.port);
    expect(e.all('activity')).toEqual([]);
    // also on a new phone, from a backup
    const other = await fresh({ c: clock(start) }), b = await parseBackup(JSON.stringify(await exportBackup(e)));
    if (!b.ok) throw new Error(b.detail);
    await restore(other.e, b.backup, 'merge');
    expect(await other.e.meta(WATCH_GONE)).toEqual(['w1']);
  });
});

describe('weight and food out', () => {
  it('goes out once and never comes back in, also after a change, a move and a delete', async () => {
    const { e, c } = await fresh({ c: clock(start) }), p = phone();
    await e.commit({ type: 'weight.log', label: 'w', ops: [{ op: 'create', record: weigh(76.24) }] });
    for (let i = 0; i < 2; i++) await syncWatch(e, p.port);
    expect(p.wrote).toHaveLength(1);
    expect(p.weights).toHaveLength(2);
    await e.commit({ type: 'weight.fix', label: 'w', ops: [{ op: 'update', id: 'w76.24', set: { kg: 75.9 } }] });
    c.tick(60_000);
    for (let i = 0; i < 2; i++) await syncWatch(e, p.port);
    expect(p.wrote).toHaveLength(2);
    await e.commit({ type: 'weight.delete', label: 'w', ops: [{ op: 'delete', id: 'w76.24' }] });
    for (let i = 0; i < 2; i++) await syncWatch(e, p.port);
    expect(p.wrote.at(-1)!.goneWeights).toEqual(['aven2-w-2026-12-10']);
    expect(e.all('bodyweight')).toEqual([]);
  });
  it('takes out what left halfway when it is deleted before the next try', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone(), write = p.port.write;
    await e.commit({ type: 'weight.log', label: 'w', ops: [{ op: 'create', record: weigh(76) }] });
    p.port.write = async (plan) => { await write(plan); throw new Error('the app was closed'); };
    await sendAll(e, p.port);
    p.port.write = write;
    await e.commit({ type: 'weight.delete', label: 'w', ops: [{ op: 'delete', id: 'w76' }] });
    await sendAll(e, p.port);
    expect(p.wrote.at(-1)!.goneWeights).toEqual(['aven2-w-2026-12-10']);
    expect(p.port.kept().sent).toEqual({});
  });
  it('tries again what didn’t go through, and says so meanwhile', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone();
    await e.commit({ type: 'weight.log', label: 'w', ops: [{ op: 'create', record: weigh(76) }] });
    p.refuses = true;
    await sendAll(e, p.port);
    expect(p.port.kept()).toMatchObject({ failed: ['send'], sent: { 'aven2-w-2026-12-10': '' } });
    expect(await takeBack(p.port)).toBe(false);
    p.refuses = false;
    await sendAll(e, p.port);
    expect(p.port.kept().failed).toEqual([]);
    expect(await takeBack(p.port)).toBe(true);
    expect(p.wrote.at(-1)).toMatchObject({ goneWeights: ['aven2-w-2026-12-10'] });
    expect(p.port.kept()).toMatchObject({ send: false, sent: {} });
  });
  it('sends nothing more when sending is switched off while it reads', async () => {
    const { e } = await fresh({ c: clock(start) }), p = phone(), read = p.port.read;
    await e.commit({ type: 'weight', label: 'x', ops: [{ op: 'create', record: weigh(82) }] });
    p.port.read = async (w) => { p.port.keep({ ...p.port.kept(), send: false }); return read(w); };
    await syncWatch(e, p.port);
    expect(p.wrote).toEqual([]);
  });
});
