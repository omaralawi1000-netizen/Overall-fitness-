import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { restTeller, runningRest } from '../../src/engine/phoneRest';
import { setRest } from '../../src/engine/training';
import { adjustRest, discardSession, finishSession, pauseSession, resumeSession, setsOf, skipRest, startSession, tickSet, untickSet } from '../../src/engine/workout';
import { fresh } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

async function workout() {
  const f = await fresh();
  open.push(f.e);
  const planned = { reps: 8, kg: 80 };
  const { id, ops } = startSession({ now: f.c.now(), day: '2026-11-02', name: 'Push', slots: [
    { exerciseId: 'bench-press', restSec: 120, sets: [{ type: 'warmup', planned: { reps: 10, kg: 40 } }, { planned }, { planned }] }] });
  await f.e.commit({ type: 'session.start', label: 'Started Push', ops });
  const s = () => f.e.get<'session'>(id)!;
  const set = (i: number) => setsOf(f.e.allRecords(), id)[0].sets[i];
  const go = (o: ReturnType<typeof skipRest>) => f.e.commit({ type: 'test', label: 'test', ops: o });
  const tick = (i: number) => go(tickSet({ session: s(), set: set(i), done: planned, now: f.c.now(), restSec: 120 }));
  const told = () => runningRest(f.e.allRecords());
  return { ...f, id, s, set, go, tick, told };
}

describe('what the phone is told about the rest', () => {
  it('nothing before the first set; a tick tells it when the rest ends and what is next', async () => {
    const w = await workout();
    expect(w.told()).toBeNull();
    const now = w.c.now();
    await w.tick(0);
    expect(w.told()).toMatchObject({ endsAt: w.s().rest!.endsAt, unit: 'kg', next: { exercise: { name: 'Barbell Bench Press' }, set: { id: w.set(1).id }, number: 1, values: { kg: 80, reps: 8 } } });
    expect(w.told()!.endsAt - now).toBe(120_000);
  });

  it('+15 and −15 move the end of the same rest', async () => {
    const w = await workout();
    await w.tick(0);
    const first = w.told()!;
    await w.go(adjustRest(w.s(), 15, w.c.now()));
    expect(w.told()).toEqual({ ...first, endsAt: first.endsAt + 15_000 });
    await w.go(adjustRest(w.s(), -15, w.c.now()));
    expect(w.told()).toEqual(first);
  });

  it('the next set ticked early is a new rest', async () => {
    const w = await workout();
    await w.tick(0);
    const first = w.told()!;
    w.c.tick(40_000);
    await w.tick(1);
    expect(w.told()!.id).not.toBe(first.id);
    expect(w.told()!.endsAt).toBe(first.endsAt + 40_000);
    expect(w.told()!.next).toMatchObject({ set: { id: w.set(2).id }, number: 2 });
  });

  it('skip, untick, finish and throw away all leave nothing to ring; Undo brings the rest back', async () => {
    const w = await workout();
    await w.tick(0);
    const first = w.told();
    const skipped = await w.go(skipRest(w.s()));
    expect(w.told()).toBeNull();
    await w.e.undo(skipped.action!.id);
    expect(w.told()).toEqual(first);
    const unticked = await w.go(untickSet(w.s(), w.set(0)));
    expect(w.told()).toBeNull();
    await w.e.undo(unticked.action!.id);
    const gone = await w.go(discardSession(w.s(), w.c.now()));
    expect(w.told()).toBeNull();
    await w.e.undo(gone.action!.id);
    await w.go(finishSession(w.s(), w.c.now()));
    expect(w.told()).toBeNull();
  });

  it('paused: nothing to wait for; resumed: the time that was left, from now', async () => {
    const w = await workout();
    await w.tick(0);
    w.c.tick(30_000);
    await w.go(pauseSession(w.s(), w.c.now()));
    expect(w.told()).toBeNull();
    w.c.tick(600_000);
    const now = w.c.now();
    await w.go(resumeSession(w.s(), now));
    expect(Math.abs(w.told()!.endsAt - now - 90_000)).toBeLessThan(1_000);
  });

  it('paused after it was over, resuming does not say it again', async () => {
    const w = await workout();
    await w.tick(0);
    w.c.tick(125_000);
    await w.go(pauseSession(w.s(), w.c.now()));
    w.c.tick(60_000);
    await w.go(resumeSession(w.s(), w.c.now()));
    expect(w.told()).toBeNull();
  });

  it('a changed rest length for later sets leaves the running one alone', async () => {
    const w = await workout();
    await w.tick(0);
    const first = w.told();
    await w.go(setRest(setsOf(w.e.allRecords(), w.id)[0].slot, 60));
    expect(w.told()).toEqual(first);
  });

  it('after the last set there is a rest, and no next set', async () => {
    const w = await workout();
    for (const i of [0, 1, 2]) await w.tick(i);
    expect(w.told()).toMatchObject({ next: null });
  });
});

describe('telling the phone', () => {
  const rest = (endsAt: number) => ({ endsAt });
  type Told = ReturnType<typeof rest>;
  const settle = () => new Promise((r) => { setTimeout(r, 0); });

  it('sends "no rest" at the start, skips repeats, and sends again when asked', async () => {
    const sent: (number | null)[] = [];
    const t = restTeller<Told>(async (r) => { sent.push(r?.endsAt ?? null); }, () => {});
    t.tell(null); await settle();
    t.tell(rest(1)); await settle();
    t.tell(rest(1)); await settle();
    expect(sent).toEqual([null, 1]);
    t.again(rest(1)); await settle();
    expect(sent).toEqual([null, 1, 1]);
  });

  it('one at a time, and the last word wins', async () => {
    const sent: (number | null)[] = [];
    let free = () => {};
    const t = restTeller<Told>((r) => { sent.push(r?.endsAt ?? null); return new Promise<void>((ok) => { free = ok; }); }, () => {});
    t.tell(rest(1)); t.tell(rest(2)); t.tell(null);
    expect(sent).toEqual([1]);
    free(); await settle(); free(); await settle();
    expect(sent).toEqual([1, null]);
  });

  it('a send that fails is tried again at once, then with the next change, never forever', async () => {
    let calls = 0, broken = true;
    const why: unknown[] = [];
    const t = restTeller<Told>(async () => { calls++; if (broken) throw new Error('gone'); }, (w) => why.push(w));
    t.tell(rest(1)); await settle();
    expect([calls, why.length]).toEqual([2, 2]);
    broken = false;
    t.tell(rest(1)); await settle();
    expect(calls).toBe(3);
  });

  it('a skip after a good send still gets its second try, and then it stops', async () => {
    const sent: (number | null)[] = [];
    let ok = () => {};
    const t = restTeller<Told>((r) => { sent.push(r?.endsAt ?? null); return r ? new Promise<void>((y) => { ok = y; }) : Promise.reject(new Error('gone')); }, () => {});
    t.tell(rest(1)); t.tell(rest(2)); ok(); await settle();
    t.tell(null); ok(); await settle();
    expect(sent).toEqual([1, 2, null, null]);
  });

  it('a skip while a failing send is retried still gets out', async () => {
    const sent: (number | null)[] = [];
    let fail = () => {};
    const t = restTeller<Told>((r) => { sent.push(r?.endsAt ?? null); return r ? new Promise<void>((_, no) => { fail = () => no(new Error('gone')); }) : Promise.resolve(); }, () => {});
    t.tell(rest(1)); fail(); await settle();
    t.tell(null); fail(); await settle();
    expect(sent).toEqual([1, 1, null]);
  });
});
