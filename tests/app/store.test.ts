import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { setsOf } from '../../src/engine/workout';
import { Saver, foodsOfDay, workoutSnap, openDraft, syncOps, finishOps, type Snap } from '../../src/app/store';
import { fresh } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

const lifts = (): Snap['lifts'] => [
  { exerciseId: 'bench-press', restSec: 120, sets: [{ kg: 80, reps: 8, done: false }, { kg: 82.5, reps: 8, done: false }, { kg: 82.5, reps: 8, done: false }] },
  { exerciseId: 'overhead-press', restSec: 120, sets: [{ kg: 47.5, reps: 8, done: false }, { kg: 47.5, reps: 8, done: false }] },
];
async function setup() {
  const f = await fresh(); open.push(f.e);
  const saver = new Saver(f.e);
  const snap: Snap = { name: 'Push', lifts: lifts() };
  saver.begin(snap, f.c.now());
  await f.e.commit({ type: 'noop', label: 'flush', ops: [] }).catch(() => {});
  return { ...f, saver, snap };
}
const sets = (e: Engine, id: string) => setsOf(e.allRecords(), id);
const settle = (e: Engine) => new Promise<void>((r) => { const t = setInterval(() => { if (!e.busy()) { clearInterval(t); r(); } }, 5); });

describe('saving the workout', () => {
  it('starting writes the session, every lift and every planned set in one action', async () => {
    const { e, saver } = await setup(); await settle(e);
    const s = sets(e, saver.id!);
    expect(s.map((x) => x.sets.length)).toEqual([3, 2]);
    expect(s[0].sets[1].planned).toEqual({ kg: 82.5, reps: 8 });
    expect(e.actions().filter((a) => a.type === 'session.start')).toHaveLength(1);
  });

  it('a logged set is saved with what was really done, and the same state twice changes nothing', async () => {
    const { e, c, saver, snap } = await setup();
    snap.lifts[0].sets[0] = { kg: 80, reps: 6, done: true };
    c.tick(60_000); saver.sync(snap, 'Set 1', c.now()); await settle(e);
    expect(sets(e, saver.id!)[0].sets[0].done).toMatchObject({ kg: 80, reps: 6 });
    const n = e.actions().length;
    saver.sync(snap, 'Set 1', c.now()); await settle(e);
    expect(e.actions().length).toBe(n);
  });

  it('Undo on the screen un-ticks the set in the engine', async () => {
    const { e, saver, snap } = await setup();
    snap.lifts[0].sets[0].done = true; saver.sync(snap); await settle(e);
    snap.lifts[0].sets[0].done = false; saver.sync(snap); await settle(e);
    expect(sets(e, saver.id!)[0].sets[0].done).toBeUndefined();
  });

  it('a trimmed plan removes the sets and lifts that are gone, and keeps the logged ones', async () => {
    const { e, saver, snap } = await setup();
    snap.lifts[0].sets[0].done = true; saver.sync(snap); await settle(e);
    const trimmed: Snap = { name: 'Push', lifts: [{ ...snap.lifts[0], sets: snap.lifts[0].sets.slice(0, 2) }] };
    saver.sync(trimmed); await settle(e);
    const s = sets(e, saver.id!);
    expect(s.map((x) => x.sets.length)).toEqual([2]);
    expect(s[0].sets[0].done).toBeDefined();
  });

  it.each(['log first', 'trim first'])('a second tab logs an omitted set while the workout shortens (%s)', async (order) => {
    const { e, idb, name, c, saver } = await setup();
    const other = await fresh({ idb, name, c }); open.push(other.e);
    const id = saver.id!;
    const original = openDraft(e.allRecords())!.snap;
    const shorter = { ...original, lifts: [{ ...original.lifts[0], sets: original.lifts[0].sets.slice(0, 1) }] };
    const trim = syncOps(e.allRecords(), id, shorter, c.now(), original);
    const logged = structuredClone(original);
    const performed = logged.lifts[1].sets[1];
    performed.done = true;
    performed.reps = 6;
    const log = syncOps(other.e.allRecords(), id, logged, c.now(), original);
    const trimIt = () => e.commit({ id: 'trim', type: 'session.sync', label: 'Shorten', ops: trim });
    const logIt = () => other.e.commit({ type: 'session.sync', label: 'Log', ops: log });
    for (const write of order === 'log first' ? [logIt, trimIt] : [trimIt, logIt]) {
      expect((await write()).status).toBe('saved');
    }
    await e.reload();
    const kept = openDraft(e.allRecords())!.snap;
    expect(kept.lifts[1].sets).toEqual([{ id: performed.id, done: true, kg: 47.5, reps: 6, type: 'working', prescription: { kg: 47.5, reps: 8 } }]);
    expect(kept.lifts[1].id).toBe(original.lifts[1].id);
    const finished = e.get<'set'>(performed.id!)!.done;

    const restarted = new Saver(e);
    const resumed = restarted.draft(c.now())!.snap;
    resumed.lifts[0].sets[0].done = true;
    restarted.sync(resumed, 'Another set');
    await settle(e);
    expect((await e.undo('trim')).status).toBe('saved');
    expect(e.get<'set'>(performed.id!)!.done).toEqual(finished);
    expect(e.get<'set'>(resumed.lifts[0].sets[0].id!)!.done).toBeDefined();
    expect(sets(e, id).map(group => group.sets.length)).toEqual([3, 2]);
  });

  it('trimming an already performed last set preserves its original id, time and effort after reopening', async () => {
    const { e, c, saver } = await setup();
    const original = openDraft(e.allRecords())!.snap;
    const setId = original.lifts[1].sets[1].id!;
    const actual = { kg: 45, reps: 7, rir: 2, at: c.now() };
    await e.commit({ type: 'set.tick', label: 'Out of order', ops: [{ op: 'update', id: setId, set: { done: actual } }] });
    saver.sync({ name: 'Push', lifts: [original.lifts[0]] }, 'Trim');
    await settle(e);
    expect(openDraft(e.allRecords())!.snap.lifts[1].sets.map(s => s.id)).toEqual([setId]);
    expect(e.get<'set'>(setId)!.done).toEqual(actual);
  });

  it.each(['finish first', 'log first'])('a finish racing a logged set leaves it performed and unskipped (%s)', async order => {
    const { e, idb, name, c, saver } = await setup();
    const other = await fresh({ idb, name, c }); open.push(other.e);
    const id = saver.id!;
    const original = openDraft(e.allRecords())!.snap;
    const logged = structuredClone(original);
    const target = logged.lifts[0].sets[1];
    target.done = true;
    const log = syncOps(other.e.allRecords(), id, logged, c.now(), original);
    const finish = finishOps(e.allRecords(), id, c.now());
    const finishIt = () => e.commit({ type: 'session.finish', label: 'Finish', ops: finish });
    const logIt = () => other.e.commit({ type: 'session.sync', label: 'Log', ops: log });
    for (const write of order === 'finish first' ? [finishIt, logIt] : [logIt, finishIt]) {
      expect((await write()).status).toBe('saved');
    }
    await e.reload();
    expect(e.get<'set'>(target.id!)?.done).toMatchObject({ kg: target.kg, reps: target.reps });
    expect(e.get<'set'>(target.id!)?.skipped).toBeUndefined();
    expect(e.get<'session'>(id)?.state).toBe('finished');
  });

  it('finishing marks what was not done as skipped and ends the session', async () => {
    const { e, saver, snap } = await setup(); const id = saver.id!;
    snap.lifts[0].sets[0] = { kg: 80, reps: 8, done: true }; saver.sync(snap);
    saver.finish(snap); await settle(e);
    const s = e.get<'session'>(id)!;
    expect(s.state).toBe('finished');
    expect(sets(e, id)[0].sets[1].skipped).toBe(true);
    expect(sets(e, id)[0].sets[0].skipped).toBeUndefined();
    expect(saver.id).toBeNull();
  });

  it('after the app is closed the open workout comes back with its logged sets', async () => {
    const { e, saver, snap, idb, name, c } = await setup();
    snap.lifts[0].sets[0] = { kg: 80, reps: 8, done: true }; saver.sync(snap); await settle(e);
    e.close(); open.length = 0;
    const { Engine } = await import('../../src/engine/engine');
    const e2 = await Engine.open({ idb, name, now: c.now, tz: () => 'Europe/Copenhagen' }); open.push(e2);
    const d = new Saver(e2).draft(c.now())!;
    expect(d.snap.name).toBe('Push');
    expect(d.snap.lifts[0].sets.map((x) => x.done)).toEqual([true, false, false]);
    expect(openDraft(e2.allRecords())!.session.id).toBe(saver.id);
  });

  it('a workout left open for over 12 hours is put away as unfinished, not resumed', async () => {
    const { e, c, saver } = await setup(); await settle(e);
    const later = c.now() + 13 * 3600e3;
    expect(new Saver(e).draft(later)).toBeNull();
    await settle(e);
    expect(e.get<'session'>(saver.id!)!.state).toBe('abandoned');
  });

  it('a fully logged workout whose finish never came is closed, and the saver lets go of it', async () => {
    const { e, c, saver, snap } = await setup(); await settle(e);
    const id = saver.id!;
    snap.lifts.forEach((l) => l.sets.forEach((s) => { s.done = true; }));
    saver.sync(snap, 'all logged', c.now()); await settle(e);
    const again = new Saver(e); const d = again.draft(c.now())!;
    again.closeDraft(d.snap, c.now()); await settle(e);
    expect(again.id).toBeNull();
    expect(e.get<'session'>(id)!.state).toBe('finished');
    expect(openDraft(e.allRecords())).toBeNull();
  });

  it('simultaneous first logs preserve the first saved weight, reps and time in both windows', async () => {
    const { e, c, saver, idb, name } = await setup();
    const other = await fresh({ idb, name, c }); open.push(other.e);
    const original = openDraft(e.allRecords())!.snap, id = saver.id!;
    const log = (kg: number, reps: number) => {
      const snap = structuredClone(original);
      Object.assign(snap.lifts[0].sets[0], { kg, reps, done: true });
      return syncOps(e.allRecords(), id, snap, c.now(), original);
    };
    const a = log(82.5, 6), b = log(80, 8), setId = original.lifts[0].sets[0].id!;
    await e.commit({ type: 'session.sync', label: 'First set', ops: a });
    const first = e.get<'set'>(setId)!.done;
    expect((await other.e.run({ type: 'session.sync', label: 'Stale set', ops: b }).result).status).toBe('noop');
    expect(other.e.get<'set'>(setId)!.done).toEqual(first);
    expect(first).toMatchObject({ kg: 82.5, reps: 6 });
  });

  it('leaves effort added elsewhere intact when an older screen un-ticks the same weight and reps', async () => {
    const { e, saver, c, snap } = await setup();
    snap.lifts[0].sets[0].done = true;
    saver.sync(snap, 'Logged', c.now()); await settle(e);
    const id = saver.id + '.x0.s0', performed = { ...e.get<'set'>(id)!.done!, rir: 2 };
    await e.commit({ type: 'add effort', label: 'Rated on another tab', ops: [{ op: 'update', id, set: { done: performed } }] });
    snap.lifts[1].sets[0].reps = 7; saver.sync(snap, 'Changed another target'); await settle(e);
    snap.lifts[0].sets[0].done = false; saver.sync(snap, 'Stale undo'); await settle(e);
    expect(e.get<'set'>(id)!.done).toEqual(performed);
  });

  it('preserves an explicit skip on resume and leaves it out of performed sets', async () => {
    const { e, saver, c } = await setup();
    const setId = saver.id + '.x0.s0';
    await e.commit({ type: 'set.skip', label: 'Skip', ops: [{ op: 'update', id: setId, set: { skipped: true } }] });
    const snap = new Saver(e).draft(c.now())!.snap;
    expect(snap.lifts[0].sets[0]).toMatchObject({ id: setId, skipped: true, done: false });
    expect(syncOps(e.allRecords(), saver.id!, snap, c.now(), snap)).toEqual([]);
  });

  it('a stale screen never wipes a set another window logged', async () => {
    const { e, c, saver, snap } = await setup(); await settle(e);
    const b = new Saver(e); const seen = b.draft(c.now())!; // window B opens the workout as it is now (nothing logged)
    snap.lifts[0].sets[0].done = true; snap.lifts[0].sets[1].done = true;
    saver.sync(snap, 'A logs two', c.now()); await settle(e);
    seen.snap.lifts[0].sets[0].done = true; // B logs its first set from its stale picture
    b.sync(seen.snap, 'B logs one', c.now()); await settle(e);
    expect(sets(e, saver.id!)[0].sets.filter((x) => x.done).length).toBe(2);
  });

  it('a tapped food is saved, comes back after a reload, and Undo removes exactly it', async () => {
    const { e, saver, c } = await setup();
    saver.addFood({ id: 'fdA', name: '3 eggs', p: 19, k: 215, c: 1, f: 15 }, c.now());
    saver.addFood({ id: 'fdB', name: 'Skyr 200 g', p: 20, k: 130, c: 8, f: 0 }, c.now() + 1000);
    await settle(e);
    expect(saver.foods(c.now()).map((x) => [x.name, x.p, x.k])).toEqual([['3 eggs', 19, 215], ['Skyr 200 g', 20, 130]]);
    saver.removeFood('fdB'); await settle(e);
    expect(saver.foods(c.now()).map((x) => x.id)).toEqual(['fdA']);
    expect(saver.foods(c.now() + 36 * 3600e3)).toEqual([]); // another day shows nothing
  });
});

describe('the saved daily plan across screens', () => {
  it('records timed, distance and bodyweight work in their actual units, retaining warmups on reopen', async () => {
    const { e, saver, c } = await setup(); await settle(e);
    const snap: Snap = { name: 'Circuit', routineId: 'circuit', lifts: [
      { exerciseId: 'plank', logType: 'duration', restSec: 0, note: 'Stop at the timer', supersetGroup: 'A', sets: [{ type: 'warmup', kg: 0, reps: 60, done: false }] },
      { exerciseId: 'carry', logType: 'distance', restSec: 30, sets: [{ kg: 0, reps: 45, done: false }] },
      { exerciseId: 'push-up', logType: 'bodyweightReps', restSec: 30, sets: [{ kg: 0, reps: 12, done: false }] },
    ] };
    saver.begin(snap, c.now(), 'circuit-s'); await settle(e);
    for (const lift of snap.lifts) lift.sets[0].done = true;
    saver.sync(snap, 'Logged circuit', c.now()); await settle(e);
    const sets = e.all('set').filter(set => set.sessionId === 'circuit-s');
    expect(sets.map(set => set.done)).toEqual([{ durationSec: 60, at: c.now() }, { distanceM: 45, at: c.now() }, { reps: 12, at: c.now() }]);
    expect(sets[0].type).toBe('warmup');
    const current = e.get<'session'>('circuit-s')!;
    const restored = workoutSnap(e.allRecords(), current);
    expect(restored).toMatchObject({ routineId: 'circuit', name: 'Circuit' });
    expect(restored.lifts[0]).toMatchObject({ restSec: 0, note: 'Stop at the timer', supersetGroup: 'A' });
    expect(restored.lifts.map(l => l.sets[0].reps)).toEqual([60, 45, 12]);
  });

  it('counts a scheduled meal once across open tabs and permits a fresh tick after Undo', async () => {
    const first = await fresh(), second = await fresh(first); open.push(first.e, second.e);
    const a = new Saver(first.e), b = new Saver(second.e);
    const tap = { id: 'old-ui-key', name: 'Breakfast', p: 40, k: 520, c: 30, f: 8, planned: 'breakfast' };
    const x = a.addFood(tap, first.c.now())!, y = b.addFood(tap, first.c.now())!;
    await Promise.all([x.result, y.result]);
    expect(a.foods(first.c.now())).toHaveLength(1);
    expect(x.id).toBe(y.id);
    expect((await first.e.undo(x.id)).status).toBe('saved');
    expect(a.foods(first.c.now())).toHaveLength(0);
    const next = a.addFood(tap, first.c.now())!;
    expect((await next.result).status).toBe('saved');
    expect(next.id).not.toBe(x.id);
    expect((await first.e.undo(x.id)).status).not.toBe('saved');
    expect(a.foods(first.c.now())).toHaveLength(1);
  });

  it('combines old scheduled duplicates without combining separately logged portions', async () => {
    const { e, saver, c } = await setup(); await settle(e);
    const tap = { id: 'template', name: 'Breakfast', p: 40, k: 520, c: 62, f: 12, planned: 'breakfast' };
    await saver.addFood(tap, c.now())!.result;
    const saved = e.all('food')[0], day = saved.day!;
    const legacy = { ...saved, id: 'pm123breakfast', foodRef: undefined, name: 'meal:breakfast',
      nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, updatedAt: saved.updatedAt - 1000 };
    const manual = { ...saved, id: 'hand-1', foodRef: undefined, name: 'Breakfast' };
    const rows = foodsOfDay([legacy, saved, manual, { ...manual, id: 'hand-2' }], day);
    expect(rows.filter(row => row.planned).map(row => row.id)).toEqual([saved.id]);
    expect(rows.filter(row => !row.planned).map(row => row.id)).toEqual(['hand-1', 'hand-2']);
  });

  it('uses the athlete day for stored food, workouts and legacy food without a day', async () => {
    const { e, c } = await fresh(); open.push(e);
    c.set(new Date(2026, 11, 3, 1, 15).getTime());
    expect((await e.commit({ type: 'settings', label: 'Night schedule', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 90, targets: {} } }] })).status).toBe('saved');
    const saver = new Saver(e), meal = { id: 'late', name: 'Snack', p: 10, c: 4, k: 60, f: 0 };
    await saver.addFood(meal, c.now())!.result;
    saver.begin({ name: 'Late session', lifts: [] }, c.now(), 'late-session'); await settle(e);
    expect(e.get('late')?.day).toBe('2026-12-02');
    expect(e.get('late-session')?.day).toBe('2026-12-02');
    const withoutDay = { ...e.get<'food'>('late')!, id: 'old-snack', day: undefined, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
    expect(foodsOfDay([...e.allRecords(), withoutDay], '2026-12-02').map(row => row.id).sort()).toEqual(['late', 'old-snack']);
  });
});
