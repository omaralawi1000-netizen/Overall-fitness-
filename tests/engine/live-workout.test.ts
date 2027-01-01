import { describe, expect, it } from 'vitest';
import * as live from '../../src/engine/liveWorkout';
import { finishWorkout } from '../../src/engine/logWorkout';
import type { LogCtx, Logged } from '../../src/engine/log';
import type { Session, Slot, WorkSet } from '../../src/engine/model';
import { exerciseInfo, performances, restNow, suggest } from '../../src/engine/training';
import { handover } from '../../src/contracts/live';
import { elapsedMs, finishSession, forgotten, screenOnUntil, setsOf, shownMs, startSession, tickSet, trainedSec } from '../../src/engine/workout';
import { fresh, TZ } from './helpers';

async function workout() {
  const f = await fresh();
  const { e, c } = f;
  const slot = (id: string, exerciseId: string, ...planned: object[]) => ({ id, exerciseId, restSec: 90, sets: planned.map((p, i) => ({ id: `${id}${i + 1}`, planned: p })) });
  await e.commit({ type: 'session.start', label: '', ops: startSession({ id: 'w', now: c.now(), day: '2026-11-02', name: 'Push', slots: [
    slot('a', 'bench-press', { kg: 80, reps: 8 }, { kg: 80, reps: 8 }), slot('p', 'plank', { durationSec: 45, reps: 8 }), slot('u', 'pull-up', { reps: 8, kg: 10 }), slot('n', 'barbell-row', {})] }).ops });
  c.tick(60_000);
  const ctx = (): LogCtx => ({ records: e.allRecords(), now: c.now(), tz: TZ });
  const run = async (fn: (c: LogCtx) => Logged) => { const r = fn(ctx()); if (r.ok) expect((await e.commit(r.action)).status).toBe('saved'); return r; };
  return { e, c, ctx, run, s: () => e.get<'session'>('w') as Session, set: (id: string) => e.get<'set'>(id) as WorkSet, slot: (id: string) => e.get<'slot'>(id) as Slot,
    shown: () => setsOf(e.allRecords(), 'w').map((g) => [g.slot.exerciseId, g.sets.length]) };
}

describe('the running workout, one function per tap', () => {
  it('Done logs what the screen shows, or what was typed, and starts the exercise\'s rest', async () => {
    const w = await workout();
    expect(await w.run((c) => live.doneSet(c, 'a1'))).toMatchObject({ ok: true, id: 'a1', best: false, action: { type: 'set.tick', label: 'Ticked set 1 of Barbell Bench Press: 8 × 80 kg' } });
    expect(w.set('a1').done).toEqual({ kg: 80, reps: 8, at: w.c.now() });
    expect(w.s().rest).toMatchObject({ afterSetId: 'a1', totalSec: 90 });
    await w.run((c) => live.doneSet(c, 'a2', { kg: 82.5, reps: 6 }));
    expect(w.set('a2').done).toMatchObject({ kg: 82.5, reps: 6 });
    // a plank logs its time, never the reps a plan may carry
    await w.run((c) => live.doneSet(c, 'p1'));
    expect(w.set('p1').done).toEqual({ durationSec: 45, at: w.c.now() });
  });

  it('a second tap on Done changes nothing; a number missing asks for it; a workout that is over is gone', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1'));
    expect(live.doneSet(w.ctx(), 'a1')).toEqual({ ok: false, why: 'same' });
    expect(live.doneSet(w.ctx(), 'n1')).toMatchObject({ ok: false, why: 'empty' });
    expect(live.doneSet(w.ctx(), 'nope')).toEqual({ ok: false, why: 'missing' });
    await w.run((c) => finishWorkout(c, 'w'));
    for (const f of [live.pauseWorkout, live.resumeWorkout, live.skipRest, live.discardWorkout]) expect(f(w.ctx(), 'w')).toEqual({ ok: false, why: 'missing' });
    expect(live.doneSet(w.ctx(), 'a2')).toEqual({ ok: false, why: 'missing' });
  });

  it('a wrong Done taken back brings the rest it ended back, where it would have been by now', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1')); const at = w.c.now();
    w.c.tick(20_000); await w.run((c) => live.doneSet(c, 'a2')); w.c.tick(5_000); await w.run((c) => live.undoneSet(c, 'a2'));
    expect(w.s().rest).toEqual({ startedAt: at, endsAt: at + 90_000, totalSec: 90, afterSetId: 'a1' });
    // a pause in between doesn't count; one still on holds it
    await w.run((c) => live.doneSet(c, 'a2')); await w.run((c) => live.pauseWorkout(c, 'w')); w.c.tick(300_000);
    await w.run((c) => live.undoneSet(c, 'a2')); expect(w.s().rest).toMatchObject({ afterSetId: 'a1', pausedLeftMs: 65_000 });
    await w.run((c) => live.resumeWorkout(c, 'w')); expect(w.s().rest!.endsAt - w.c.now()).toBe(65_000);
    // run out meanwhile: over
    await w.run((c) => live.doneSet(c, 'a2')); w.c.tick(80_000); await w.run((c) => live.undoneSet(c, 'a2'));
    expect(w.s().rest!.endsAt - w.c.now()).toBe(-15_000);
    // an earlier set unticked leaves the rest he is in; after Start there is none to bring back
    await w.run((c) => live.doneSet(c, 'a2')); const now = w.s().rest; await w.run((c) => live.undoneSet(c, 'a1')); expect(w.s().rest).toEqual(now);
    await w.run((c) => live.skipRest(c, 'w')); await w.run((c) => live.doneSet(c, 'p1')); await w.run((c) => live.undoneSet(c, 'p1')); expect(w.s().rest).toBeUndefined();
  });

  it('the rest he really took stays with the set it came after: to Start, or to the next Done; never a pause or an hour away', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1')); w.c.tick(40_000);
    await w.run((c) => live.adjustRest(c, 'w', 15)); w.c.tick(33_000);
    await w.run((c) => live.skipRest(c, 'w'));
    expect(w.set('a1').restAfter).toEqual({ sec: 73, planSec: 105, started: true });
    w.c.tick(30_000); await w.run((c) => live.doneSet(c, 'a2'));
    expect(w.set('a1').restAfter, 'the lifting is not rest').toMatchObject({ sec: 73 });
    // over time and no Start: it is known to the next Done
    w.c.tick(50_000); await w.run((c) => live.pauseWorkout(c, 'w')); w.c.tick(300_000); await w.run((c) => live.resumeWorkout(c, 'w'));
    w.c.tick(100_000); await w.run((c) => live.doneSet(c, 'p1'));
    expect(w.set('a2').restAfter).toEqual({ sec: 150, planSec: 90 });
    await w.run((c) => live.undoneSet(c, 'a2')); expect(w.set('a2').restAfter).toBeUndefined();
    w.c.tick(3_600_000); await w.run((c) => live.doneSet(c, 'u1'));
    expect(w.set('p1').restAfter).toBeUndefined();
  });

  it('a set ticked by mistake and taken back: the rest before it goes on to the next Done; nothing rests after the last set', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1')); w.c.tick(19_000);
    await w.run((c) => live.doneSet(c, 'a2')); w.c.tick(4_000);
    await w.run((c) => live.undoneSet(c, 'a2')); w.c.tick(24_000);
    await w.run((c) => live.doneSet(c, 'a2'));
    expect(w.set('a1').restAfter).toEqual({ sec: 47, planSec: 90 });
    // pressed Start: that rest is over, whatever is ticked by mistake after it
    w.c.tick(60_000); await w.run((c) => live.skipRest(c, 'w')); w.c.tick(20_000);
    await w.run((c) => live.doneSet(c, 'p1')); await w.run((c) => live.undoneSet(c, 'p1')); w.c.tick(9_000);
    await w.run((c) => live.doneSet(c, 'p1'));
    expect(w.set('a2').restAfter).toEqual({ sec: 60, planSec: 90, started: true });
    // taken back an hour later: he was away, and no half rest is left
    w.c.tick(10_000); await w.run((c) => live.doneSet(c, 'u1')); await w.run((c) => live.undoneSet(c, 'u1'));
    expect(w.set('p1').restAfter).toMatchObject({ sec: 10 });
    w.c.tick(3_600_000); await w.run((c) => live.doneSet(c, 'u1')); expect(w.set('p1').restAfter).toBeUndefined();
    // the last one: ticked, taken back, and the workout is over
    await w.run((c) => live.undoneSet(c, 'u1')); await w.run((c) => live.undoneSet(c, 'p1')); await w.run((c) => live.doneSet(c, 'p1'));
    w.c.tick(10_000); await w.run((c) => live.doneSet(c, 'u1')); await w.run((c) => live.undoneSet(c, 'u1'));
    await w.run((c) => finishWorkout(c, 'w'));
    expect(w.set('p1').restAfter).toBeUndefined(); expect(w.set('a1').restAfter).toMatchObject({ sec: 47 });
  });

  it('Done on a paused workout carries on with it, in one step and one Undo', async () => {
    const w = await workout();
    await w.run((c) => live.pauseWorkout(c, 'w'));
    w.c.tick(600_000);
    const r = await w.run((c) => live.doneSet(c, 'a1'));
    expect(w.s()).toMatchObject({ state: 'active', pausedMs: 600_000, rest: { afterSetId: 'a1' } });
    expect(r.ok && r.action.ops.length).toBe(3);
  });

  it('left alone for hours, its clock goes on from where it stood when he carries on (OnePlus, 24 Dec)', async () => {
    const MIN = 60_000, w = await workout(), start = w.s().startedAt!, at = (min: number) => { w.c.tick(start + min * MIN - w.c.now()); };
    const shown = () => shownMs(w.e.allRecords(), w.s(), w.c.now()) / MIN;
    at(5); await w.run((c) => live.doneSet(c, 'a1'));
    at(153); expect(shown()).toBe(5);
    await w.run((c) => live.doneSet(c, 'a2')); // it said 5:27 before this set and 2:33:52 after it
    expect([shown(), elapsedMs(w.s(), w.c.now()) / MIN, w.s().state]).toEqual([5, 5, 'active']);
    expect(w.s().rest).toMatchObject({ afterSetId: 'a2' });
    at(163); expect([shown(), forgotten(w.e.allRecords(), w.s(), w.c.now())]).toEqual([15, false]);
    // not left open: under two hours is a long break, and it counts
    at(263); await w.run((c) => live.doneSet(c, 'p1')); expect(shown()).toBe(115);
    // left alone once more, and this time he presses pause
    at(500); expect(shown()).toBe(115); await w.run((c) => live.pauseWorkout(c, 'w')); expect([shown(), w.s().state]).toEqual([115, 'paused']);
    at(700); expect(shown()).toBe(115); await w.run((c) => live.doneSet(c, 'u1')); expect(shown()).toBe(115);
    at(705); await w.run((c) => finishWorkout(c, 'w')); expect(trainedSec(w.s())).toBe(120 * 60);
  });

  it('the screen stays on between sets, not on a pause and not once he has left it', async () => {
    const MIN = 60_000, w = await workout(), start = w.s().startedAt!, at = (min: number) => { w.c.tick(start + min * MIN - w.c.now()); };
    const until = () => { const x = screenOnUntil(w.e.allRecords(), w.s()); return x === null ? null : (x - start) / MIN; };
    expect(until()).toBe(10);
    at(5); await w.run((c) => live.doneSet(c, 'a1'));
    expect(until()).toBe(5 + w.s().rest!.totalSec / 60 + 10);
    await w.run((c) => live.skipRest(c, 'w')); expect(until()).toBe(15);
    at(7); await w.run((c) => live.pauseWorkout(c, 'w')); expect(until()).toBeNull();
    at(9); await w.run((c) => live.resumeWorkout(c, 'w')); expect(until()).toBeGreaterThanOrEqual(19);
    await w.run((c) => finishWorkout(c, 'w')); expect(until()).toBeNull();
  });

  it('Undo of the set he came back with leaves the workout as it was, and its length holds only training', async () => {
    const MIN = 60_000, w = await workout();
    w.c.tick(4 * MIN); await w.run((c) => live.doneSet(c, 'a1'));
    const was = w.s();
    w.c.tick(150 * MIN); await w.run((c) => live.doneSet(c, 'a2'));
    expect((await w.e.undo(w.e.actions()[0].id)).status).toBe('saved');
    expect(w.s()).toMatchObject({ pausedMs: 0, events: was.events, rest: was.rest }); expect(shownMs(w.e.allRecords(), w.s(), w.c.now())).toBe(5 * MIN);
    await w.run((c) => live.doneSet(c, 'a2'));
    // forgotten again, and finished the next day: it ends at the last set, five minutes long
    w.c.tick(600 * MIN); await w.run((c) => finishWorkout(c, 'w')); expect(trainedSec(w.s())).toBe(5 * 60);
  });

  it('says when a set is a new best, and never the first time an exercise is done', async () => {
    const first = await workout();
    await first.run((c) => live.doneSet(c, 'a1'));
    // heavier than the set before it, but the finish screen has nothing to compare it with either
    expect(live.doneSet(first.ctx(), 'a2', { kg: 85, reps: 8 })).toMatchObject({ best: false });
    const w = await workout(), old = startSession({ id: 'old', now: w.c.now() - 86_400_000, day: '2026-11-01', name: 'Push', slots: [{ id: 'o', exerciseId: 'bench-press', sets: [{ id: 'o1' }] }] });
    await w.run(() => ({ ok: true, id: 'old', action: { type: 'session.start', label: '', ops: old.ops } }) as Logged);
    await w.run(() => ({ ok: true, id: 'o1', action: { type: 'set.tick', label: '', ops: tickSet({ session: w.e.get<'session'>('old')!, set: w.set('o1'), done: { kg: 80, reps: 8 }, now: w.c.now() - 86_000_000 }) } }) as Logged);
    await w.run(() => ({ ok: true, id: 'old', action: { type: 'session.finish', label: '', ops: finishSession(w.e.get<'session'>('old')!, w.c.now() - 85_000_000) } }) as Logged);
    await w.run((c) => live.doneSet(c, 'a1'));
    expect(live.doneSet(w.ctx(), 'a2', { kg: 85, reps: 8 })).toMatchObject({ best: true });
    expect(live.doneSet(w.ctx(), 'a2')).toMatchObject({ best: false });
  });

  it('new numbers: a plan before the tick, the logged set after it, and no longer done when what is left can\'t be logged', async () => {
    const w = await workout();
    await w.run((c) => live.changeSet(c, 'a1', { kg: 85, reps: 5 }));
    expect(w.set('a1').planned).toEqual({ kg: 85, reps: 5 });
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.changeSet(c, 'a1', { reps: 6 }));
    expect(w.set('a1').done).toMatchObject({ kg: 85, reps: 6 });
    await w.run((c) => live.changeSet(c, 'a1', { kg: 85, reps: undefined }));
    expect(w.set('a1').done).toBeUndefined();
    expect(w.s().rest).toBeUndefined();
    // added weight cleared on a bodyweight move is none
    await w.run((c) => live.doneSet(c, 'u1', { kg: undefined, reps: 9 }));
    expect(w.set('u1').done).toMatchObject({ kg: 0, reps: 9 });
  });

  it('Log set on the pad for a set logged on the lock screen meanwhile corrects it (Codex, 24 Dec)', async () => {
    const w = await workout();
    // the pad is open at 8, Done on the lock screen logs 8, and then he makes it 6
    await w.run((c) => live.doneSet(c, 'a1'));
    const at = w.set('a1').done!.at;
    w.c.tick(20_000);
    await w.run((c) => live.logNumbers(c, 'a1', { kg: 80, reps: 6 }));
    expect(w.set('a1').done).toEqual({ kg: 80, reps: 6, at });
    expect(live.logNumbers(w.ctx(), 'a1', { kg: 80, reps: 6 })).toEqual({ ok: false, why: 'same' });
    // numbers that can't be logged never take the set away again
    expect(live.logNumbers(w.ctx(), 'a1', { kg: 80, reps: undefined })).toMatchObject({ ok: false, why: 'empty' });
    // not done yet: it is a plain Done
    expect(await w.run((c) => live.logNumbers(c, 'a2', { kg: 85, reps: 8 }))).toMatchObject({ ok: true, best: false, action: { type: 'set.tick' } });
  });

  it('a corrected weight lets go of the pounds it was said in, corrected reps keep them', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.e.commit({ type: 'x', label: '', ops: [{ op: 'update', id: 'a1', set: { done: { ...w.set('a1').done, kg: 81.647, entered: { value: 180, unit: 'lb' } } } }] });
    await w.run((c) => live.changeSet(c, 'a1', { reps: 6 }));
    expect(w.set('a1').done).toMatchObject({ kg: 81.647, reps: 6, entered: { value: 180, unit: 'lb' } });
    await w.run((c) => live.changeSet(c, 'a1', { kg: 81.647, reps: 7 }));
    expect(w.set('a1').done!.entered).toBeDefined();
    await w.run((c) => live.changeSet(c, 'a1', { kg: 85, reps: 7 }));
    expect(w.set('a1').done).toEqual({ kg: 85, reps: 7, at: w.set('a1').done!.at });
  });

  it('no reps is no set, neither here nor on the lock screen', async () => {
    const w = await workout();
    expect(live.doneSet(w.ctx(), 'a1', { kg: 80, reps: 0 })).toMatchObject({ ok: false, why: 'empty' });
    expect(live.doneSet(w.ctx(), 'p1', { durationSec: 0 })).toMatchObject({ ok: false, why: 'empty' });
    await w.run((c) => live.changeSet(c, 'a1', { kg: 80, reps: 0 }));
    expect(handover(w.e.allRecords(), w.s(), 'en').params.sets.find((x) => x.id === 'a1')!.plan).toEqual({});
    // an empty bar, or nothing hung on, is a set
    expect(live.doneSet(w.ctx(), 'u1', { kg: 0, reps: 5 })).toMatchObject({ ok: true });
  });

  it('a time he cleared stays cleared, on the screen and on the lock screen', async () => {
    const w = await workout();
    await w.e.commit({ type: 'x', label: '', ops: [
      { op: 'create', record: { id: 'old', kind: 'session', day: '2026-10-30', at: w.c.now() - 3 * 86_400_000, name: 'Run', state: 'finished', startedAt: w.c.now() - 3 * 86_400_000, endedAt: w.c.now() - 3 * 86_400_000 + 1_500_000, pausedMs: 0, events: [] } as never },
      { op: 'create', record: { id: 'or', kind: 'slot', day: '2026-10-30', sessionId: 'old', exerciseId: 'run', order: 0 } as never },
      { op: 'create', record: { id: 'or1', kind: 'set', day: '2026-10-30', sessionId: 'old', slotId: 'or', order: 0, type: 'working', done: { distanceM: 5000, durationSec: 1500, at: w.c.now() - 3 * 86_400_000 } } as never }] });
    await w.run((c) => live.addExercise(c, 'w', 'run'));
    const id = setsOf(w.e.allRecords(), 'w').at(-1)!.sets[0].id, plan = () => handover(w.e.allRecords(), w.s(), 'en').params.sets.find((x) => x.id === id)!.plan;
    expect(plan()).toEqual({ distanceM: 5000, durationSec: 1500 });
    await w.run((c) => live.changeSet(c, id, { distanceM: 3000, durationSec: undefined }));
    expect(plan()).toEqual({ distanceM: 3000 });
    await w.run((c) => live.doneSet(c, id));
    expect(w.set(id).done).toEqual({ distanceM: 3000, at: w.c.now() });
    // and cleared on the pad together with Done
    await w.run((c) => live.undoneSet(c, id));
    await w.run((c) => live.doneSet(c, id, { distanceM: 4000, durationSec: undefined }));
    expect(w.set(id).done).toEqual({ distanceM: 4000, at: w.c.now() });
    await w.run((c) => live.changeSet(c, id, { distanceM: 4000, durationSec: 1200 }));
    await w.run((c) => live.changeSet(c, id, { distanceM: 4000, durationSec: undefined }));
    expect(w.set(id).done).toEqual({ distanceM: 4000, at: w.c.now() });
  });

  it('nothing left to do: no rest counts down, and a set added to it brings the rest back', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1'));
    expect(restNow(w.e.allRecords(), w.s())).toMatchObject({ afterSetId: 'a1' });
    for (const [id, v] of [['a2', undefined], ['p1', undefined], ['u1', undefined], ['n1', { kg: 60, reps: 8 }]] as const) await w.run((c) => live.doneSet(c, id, v));
    expect(restNow(w.e.allRecords(), w.s())).toBeUndefined();
    await w.run((c) => live.moreSets(c, 'n'));
    expect(restNow(w.e.allRecords(), w.s())).toMatchObject({ afterSetId: 'n1' });
  });

  it('the rest: +30, −15, Skip, and nothing to do without one', async () => {
    const w = await workout();
    expect(live.adjustRest(w.ctx(), 'w', 30)).toEqual({ ok: false, why: 'same' });
    await w.run((c) => live.doneSet(c, 'a1'));
    const end = w.s().rest!.endsAt;
    await w.run((c) => live.adjustRest(c, 'w', 30));
    await w.run((c) => live.adjustRest(c, 'w', -15));
    expect(w.s().rest).toMatchObject({ endsAt: end + 15_000, totalSec: 105 });
    await w.run((c) => live.skipRest(c, 'w'));
    expect(w.s().rest).toBeUndefined();
    await w.run((c) => live.undoneSet(c, 'a1'));
    expect(w.set('a1').done).toBeUndefined();
    expect(live.undoneSet(w.ctx(), 'a1')).toEqual({ ok: false, why: 'same' });
  });

  it('exercises and sets: add, swap, move, remove, warm-up, rest time, name', async () => {
    const w = await workout();
    await w.run((c) => live.addExercise(c, 'w', 'deadlift'));
    expect(w.shown().at(-1)).toEqual(['deadlift', 3]);
    await w.run((c) => live.swapExercise(c, 'n', 'lat-pulldown'));
    await w.run((c) => live.moveExercise(c, 'n', -1));
    await w.run((c) => live.removeExercise(c, 'p'));
    expect(w.shown()).toEqual([['bench-press', 2], ['lat-pulldown', 1], ['pull-up', 1], ['deadlift', 3]]);
    const added = await w.run((c) => live.moreSets(c, 'a'));
    expect(added.ok && w.set(added.id)).toMatchObject({ slotId: 'a', order: 2, planned: { kg: 80, reps: 8 } });
    await w.run((c) => live.dropSet(c, 'a2'));
    await w.run((c) => live.setKind(c, 'a1', 'warmup'));
    await w.run((c) => live.restTime(c, 'a', 15));
    expect([w.set('a1').type, w.slot('a').restSec]).toEqual(['warmup', 105]);
    await w.run((c) => live.renameWorkout(c, 'w', ' Legs '));
    expect(w.s().name).toBe('Legs');
    await w.run((c) => live.discardWorkout(c, 'w'));
    expect(w.s().state).toBe('discarded');
  });
});

describe('one more set, like the last one', () => {
  const add = async (w: Awaited<ReturnType<typeof workout>>, slotId: string) => { const r = await w.run((c) => live.moreSets(c, slotId)); if (!r.ok) throw new Error(r.why); return w.set(r.id); };

  it('of pull-ups done without a weight asks for the reps and no weight (OnePlus, 24 Dec: "Couldn\'t save")', async () => {
    const w = await workout();
    await w.run((c) => live.addExercise(c, 'w', 'chin-up'));
    const { slot: { id }, sets: first } = setsOf(w.e.allRecords(), 'w').at(-1)!;
    for (const s of first) await w.run((c) => live.doneSet(c, s.id, { reps: 9 }));
    expect(w.set(first.at(-1)!.id).done).toEqual({ reps: 9, at: w.c.now() });
    expect((await add(w, id)).planned).toEqual({ reps: 9 });
  });

  it('of a plank asks for its time', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'p1', { durationSec: 60 }));
    expect((await add(w, 'p')).planned).toEqual({ durationSec: 60 });
  });

  it('of a run asks for what was logged of it', async () => {
    const w = await workout();
    await w.run((c) => live.addExercise(c, 'w', 'run'));
    const { slot: { id }, sets } = setsOf(w.e.allRecords(), 'w').at(-1)!;
    for (const s of sets) await w.run((c) => live.doneSet(c, s.id, { distanceM: 3000 }));
    expect((await add(w, id)).planned).toEqual({ distanceM: 3000 });
  });

  it('of one not done yet asks for the same as it; how hard it felt and when it was done are never copied', async () => {
    const w = await workout();
    expect((await add(w, 'u')).planned).toEqual({ reps: 8, kg: 10 });
    expect((await add(w, 'n')).planned).toEqual({});
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.doneSet(c, 'a2', { kg: 80, reps: 7, rpe: 9 }));
    expect((await add(w, 'a')).planned).toEqual({ kg: 80, reps: 7 });
  });
});

describe('a set that went worse than asked', () => {
  /** Bench asked for 80 kg × 8 four times, the third a little lighter. */
  async function bench() {
    const w = await workout();
    await w.run((c) => live.changeSet(c, 'a2', { kg: 80, reps: 9 }));
    await w.run((c) => live.moreSets(c, 'a'));
    await w.run((c) => live.moreSets(c, 'a'));
    const ids = setsOf(w.e.allRecords(), 'w')[0].sets.map((s) => s.id);
    await w.run((c) => live.changeSet(c, ids[2], { kg: 70, reps: 12 }));
    await w.run((c) => live.changeSet(c, ids[3], { kg: 80, reps: 7 }));
    return { ...w, ids, asks: () => ids.map((id) => { const x = w.set(id); return `${x.done ? 'did ' : ''}${(x.done ?? x.planned)!.kg}×${(x.done ?? x.planned)!.reps}`; }) };
  }

  it('right after Done it can be asked "got all 8?", with the numbers to tap', async () => {
    const w = await bench();
    expect(live.justLogged(w.e.allRecords(), 'w')).toBeNull();
    await w.run((c) => live.doneSet(c, 'a1'));
    expect(live.justLogged(w.e.allRecords(), 'w')).toEqual({ setId: 'a1', exerciseId: 'bench-press', asked: 8, reps: 8, kg: 80, choices: [4, 5, 6, 7, 8, 9, 10] });
    await w.run((c) => live.changeSet(c, 'a1', { reps: 6 }));
    expect(live.justLogged(w.e.allRecords(), 'w')).toMatchObject({ setId: 'a1', asked: 8, reps: 6, choices: [4, 5, 6, 7, 8, 9, 10] });
    // a plank has no reps to miss, and two reps leave little to choose under
    await w.run((c) => live.doneSet(c, 'p1'));
    expect(live.justLogged(w.e.allRecords(), 'w')).toBeNull();
    await w.run((c) => live.changeSet(c, 'u1', { reps: 2, kg: 10 }));
    await w.run((c) => live.doneSet(c, 'u1'));
    expect(live.justLogged(w.e.allRecords(), 'w')).toMatchObject({ asked: 2, choices: [1, 2, 3, 4] });
  });

  it('fewer reps lowers what the next sets at that weight ask for, so their Done is true too, and back again', async () => {
    const w = await bench();
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.changeSet(c, 'a1', { reps: 6 }));
    expect(w.asks()).toEqual(['did 80×6', '80×6', '70×12', '80×6']);
    // it was seven after all, then all eight: each asks for its own again
    await w.run((c) => live.changeSet(c, 'a1', { reps: 7 }));
    expect(w.asks()).toEqual(['did 80×7', '80×7', '70×12', '80×7']);
    await w.run((c) => live.changeSet(c, 'a1', { reps: 8 }));
    expect(w.asks()).toEqual(['did 80×8', '80×9', '70×12', '80×7']);
    // more than asked changes nothing after it
    await w.run((c) => live.changeSet(c, 'a1', { reps: 11 }));
    expect(w.asks()).toEqual(['did 80×11', '80×9', '70×12', '80×7']);
  });

  it('another weight goes along to the sets after it that had the same one, never to the ones before or already done', async () => {
    const w = await bench();
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.changeSet(c, 'a2', { kg: 75, reps: 9 }));
    expect(w.asks()).toEqual(['did 80×8', '75×9', '70×12', '75×7']);
    // done with less on the bar and fewer reps, corrected in one go
    await w.run((c) => live.doneSet(c, 'a2'));
    await w.run((c) => live.changeSet(c, 'a2', { kg: 72.5, reps: 6 }));
    expect(w.asks()).toEqual(['did 80×8', 'did 72.5×6', '70×12', '72.5×6']);
    const undo = await w.e.undo(w.e.actions()[0].id);
    expect([undo.status, w.asks()]).toEqual(['saved', ['did 80×8', 'did 75×9', '70×12', '75×7']]);
  });

  it('typed before Done, the same goes for the ones after it', async () => {
    const w = await bench();
    await w.run((c) => live.doneSet(c, 'a1', { kg: 77.5, reps: 6 }));
    expect(w.asks()).toEqual(['did 77.5×6', '77.5×6', '70×12', '77.5×6']);
  });

  it('doing what the lowered set asks for is no reason to ask for more again (Codex, 24 Dec)', async () => {
    // four sets of 80 × 8, the first only got 6
    const six = async () => {
      const w = await bench();
      for (const id of w.ids.slice(1)) await w.run((c) => live.changeSet(c, id, { kg: 80, reps: 8 }));
      await w.run((c) => live.doneSet(c, 'a1'));
      await w.run((c) => live.changeSet(c, 'a1', { reps: 6 }));
      expect(w.asks()).toEqual(['did 80×6', '80×6', '80×6', '80×6']);
      return w;
    };
    // logged on the pad, where the numbers are typed or stand there already
    let w = await six();
    await w.run((c) => live.logNumbers(c, w.ids[1], { kg: 80, reps: 6 }));
    expect(w.asks()).toEqual(['did 80×6', 'did 80×6', '80×6', '80×6']);
    // one more, but not all eight; then all eight
    await w.run((c) => live.logNumbers(c, w.ids[2], { kg: 80, reps: 7 }));
    expect(w.asks().at(-1)).toBe('80×7');
    await w.run((c) => live.changeSet(c, w.ids[2], { reps: 8 }));
    expect(w.asks().at(-1)).toBe('80×8');
    // the pad opened and closed first, with the same reps still in it
    w = await six();
    await w.run((c) => live.changeSet(c, w.ids[1], { kg: 77.5, reps: 6 }));
    await w.run((c) => live.logNumbers(c, w.ids[1], { kg: 77.5, reps: 6 }));
    expect(w.asks()).toEqual(['did 80×6', 'did 77.5×6', '77.5×6', '77.5×6']);
  });

  it('a set corrected late leaves the next ones to the set done after it', async () => {
    const w = await bench();
    for (const id of w.ids.slice(1)) await w.run((c) => live.changeSet(c, id, { kg: 80, reps: 8 }));
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.doneSet(c, 'a2'));
    await w.run((c) => live.changeSet(c, 'a1', { kg: 75, reps: 6 }));
    expect(w.asks()).toEqual(['did 75×6', 'did 80×8', '80×8', '80×8']);
  });

  it('the next workout builds on what he got', async () => {
    const w = await bench();
    for (const id of w.ids) await w.run((c) => live.doneSet(c, id));
    await w.run((c) => live.changeSet(c, 'a1', { reps: 5 }));
    const past = performances(w.e.allRecords(), 'bench-press').length;
    await w.run((c) => finishWorkout(c, 'w'));
    expect(past).toBe(0);
    expect(suggest(exerciseInfo('bench-press', []), performances(w.e.allRecords(), 'bench-press'), { min: 6, max: 8 }).kind).toBe('hold');
  });
});

describe('a note on an exercise', () => {
  const note = (w: Awaited<ReturnType<typeof workout>>, id: string) => live.exerciseNotes(w.e.allRecords(), id);
  it('is written, changed and taken off in the running workout, one Undo each', async () => {
    const w = await workout();
    expect(await w.run((c) => live.noteExercise(c, 'a', '  Seat 4, elbows in '))).toMatchObject({ ok: true, action: { label: 'Note on Barbell Bench Press' } });
    expect(note(w, 'a')).toEqual({ now: 'Seat 4, elbows in' });
    expect(live.noteExercise(w.ctx(), 'a', 'Seat 4, elbows in')).toMatchObject({ ok: false, why: 'same' });
    await w.run((c) => live.noteExercise(c, 'a', ' '));
    expect(note(w, 'a')).toEqual({});
    await w.e.undo(w.e.actions()[0].id);
    expect(note(w, 'a').now).toBe('Seat 4, elbows in');
    expect(live.noteExercise(w.ctx(), 'nope', 'x')).toMatchObject({ ok: false, why: 'missing' });
  });
  it('from last time is there next time, with its day, unless this one says the same', async () => {
    const w = await workout();
    await w.run((c) => live.noteExercise(c, 'a', 'Left shoulder pinched'));
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => finishWorkout(c, 'w'));
    expect(note(w, 'a')).toEqual({ now: 'Left shoulder pinched' });
    w.c.tick(7 * 86_400_000);
    const start = (id: string, day: string) => w.e.commit({ type: 'session.start', label: '', ops: startSession({ id, now: w.c.now(), day, name: 'Push', slots: [{ id: `${id}a`, exerciseId: 'bench-press', sets: [{ planned: { kg: 80, reps: 8 } }] }] }).ops });
    await start('v', '2026-11-09');
    expect(note(w, 'va')).toEqual({ last: { text: 'Left shoulder pinched', day: '2026-11-02' } });
    await w.run((c) => live.noteExercise(c, 'va', 'Left shoulder pinched'));
    expect(note(w, 'va')).toEqual({ now: 'Left shoulder pinched' });
    // a time without one: what was written before that is history, not a reminder any more
    await w.run((c) => live.noteExercise(c, 'va', ''));
    await w.run((c) => live.doneSet(c, setsOf(w.e.allRecords(), 'v')[0].sets[0].id));
    await w.run((c) => finishWorkout(c, 'v'));
    w.c.tick(7 * 86_400_000);
    await start('u', '2026-11-16');
    expect(note(w, 'ua')).toEqual({});
  });
  it('belongs to its exercise: swapped for another one, it is not on that one', async () => {
    const w = await workout();
    await w.run((c) => live.noteExercise(c, 'a', 'Seat 4'));
    await w.run((c) => live.swapExercise(c, 'a', 'machine-chest-press'));
    expect(note(w, 'a')).toEqual({});
    await w.e.undo(w.e.actions()[0].id);
    expect(note(w, 'a').now).toBe('Seat 4');
  });
  it('can still be written once the workout is over', async () => {
    const w = await workout();
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => finishWorkout(c, 'w'));
    expect(await w.run((c) => live.noteExercise(c, 'a', 'Grip slipped'))).toMatchObject({ ok: true });
    expect(w.slot('a').note).toBe('Grip slipped');
  });
});
