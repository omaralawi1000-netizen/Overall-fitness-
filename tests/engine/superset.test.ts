import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import * as live from '../../src/engine/liveWorkout';
import type { LogCtx, Logged } from '../../src/engine/log';
import type { Routine, RoutineItem, Session, Slot } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { editRoutine, minutesOf, routineFromWorkout, type RoutineEdit, workoutChanges } from '../../src/engine/routines';
import { nextSet, startRoutine } from '../../src/engine/training';
import { finishSession, setsOf, shortFinish, startSession, turns } from '../../src/engine/workout';
import { fresh, TZ } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

type Lift = { id: string; exerciseId: string; n: number; warm?: number; group?: string; restSec?: number };
const LIFTS: Lift[] = [
  { id: 'a', exerciseId: 'bench-press', n: 3, warm: 1, group: 'g' }, { id: 'b', exerciseId: 'barbell-row', n: 2, group: 'g', restSec: 120 }, { id: 'c', exerciseId: 'db-curl', n: 2 },
];
async function gym(lifts = LIFTS) {
  const { e, c } = await fresh();
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: startSession({ id: 'w', now: c.now(), day: '2026-11-02', name: 'Upper', slots: lifts.map((l) => ({
    id: l.id, exerciseId: l.exerciseId, restSec: l.restSec ?? 90, ...(l.group ? { supersetGroup: l.group } : {}),
    sets: [...Array.from({ length: l.warm ?? 0 }, (_, i) => ({ id: `${l.id}w${i + 1}`, type: 'warmup' as const, planned: { kg: 40, reps: 10 } })), ...Array.from({ length: l.n }, (_, i) => ({ id: `${l.id}${i + 1}`, planned: { kg: 60, reps: 8 } }))],
  })) }).ops });
  const all = () => e.allRecords();
  const ctx = (): LogCtx => ({ records: all(), now: c.now(), tz: TZ });
  const run = async (fn: (c: LogCtx) => Logged) => { c.tick(60_000); const r = fn(ctx()); expect(r.ok, JSON.stringify(r)).toBe(true); if (r.ok) expect((await e.commit(r.action)).status).toBe('saved'); return r; };
  const s = () => e.get<'session'>('w') as Session;
  const next = () => nextSet(all(), 'w')?.set.id;
  /** Done on whatever is next, until nothing is: what was done, and the rest each one started. */
  const all_the_way = async () => { const did: string[] = []; for (let id = next(); id; id = next()) { await run((x) => live.doneSet(x, id!)); did.push(`${id}:${s().rest?.totalSec ?? 0}`); } return did; };
  return { e, c, all, ctx, run, s, next, all_the_way, slot: (id: string) => e.get<'slot'>(id) as Slot, order: () => turns(setsOf(all(), 'w')).map((t) => t.set.id) };
}

describe('two exercises in turn', () => {
  it('each does its warm-ups, then they take turns, with a rest only after the round', async () => {
    const w = await gym();
    expect(await w.all_the_way()).toEqual(['aw1:90', 'a1:0', 'b1:120', 'a2:0', 'b2:120', 'a3:90', 'c1:90', 'c2:90']);
  });

  it('the other machine was free first: its partner comes next, and the rest after both', async () => {
    const w = await gym();
    await w.run((c) => live.doneSet(c, 'b1'));
    expect([w.next(), w.s().rest]).toEqual(['a1', undefined]);
    await w.run((c) => live.doneSet(c, 'a1'));
    expect([w.next(), w.s().rest?.totalSec]).toEqual(['a2', 90]);
  });

  it('a set passed over, taken out or undone never leaves the other waiting for it', async () => {
    const w = await gym();
    await w.run((c) => live.doneSet(c, 'a1'));
    await w.run((c) => live.dropSet(c, 'b1'));
    // the row has one set left, and it is this round's now
    expect(w.next()).toBe('b2');
    await w.run((c) => live.doneSet(c, 'b2'));
    expect([w.next(), w.s().rest?.totalSec]).toEqual(['a2', 120]);
    await w.run((c) => live.undoneSet(c, 'b2'));
    expect(w.next()).toBe('b2');
  });

  it('three in turn, and two pairs one after the other', async () => {
    const three = await gym([{ id: 'a', exerciseId: 'bench-press', n: 2, group: 'g' }, { id: 'b', exerciseId: 'barbell-row', n: 2, group: 'g' }, { id: 'c', exerciseId: 'db-curl', n: 1, group: 'g' }]);
    expect(await three.all_the_way()).toEqual(['a1:0', 'b1:0', 'c1:90', 'a2:0', 'b2:90']);
    const pairs = await gym([{ id: 'a', exerciseId: 'bench-press', n: 1, group: 'g' }, { id: 'b', exerciseId: 'barbell-row', n: 1, group: 'g' }, { id: 'c', exerciseId: 'db-curl', n: 1, group: 'h' }, { id: 'd', exerciseId: 'plank', n: 1, group: 'h' }]);
    expect(pairs.order()).toEqual(['a1', 'b1', 'c1', 'd1']);
  });

  it('only exercises next to each other take turns: one moved in between keeps them apart', async () => {
    const w = await gym();
    await w.run((c) => live.moveExercise(c, 'c', -1));
    expect(w.order()).toEqual(['aw1', 'a1', 'a2', 'a3', 'c1', 'c2', 'b1', 'b2']);
  });

  it('swapped halfway, the new exercise takes over the turns of the old one', async () => {
    const w = await gym();
    for (const id of ['aw1', 'a1', 'b1']) await w.run((c) => live.doneSet(c, id));
    await w.run((c) => live.swapExercise(c, 'a', 'db-bench-press'));
    const x = setsOf(w.all(), 'w')[1];
    expect(x.slot).toMatchObject({ exerciseId: 'db-bench-press', supersetGroup: 'g', insteadOf: 'a' });
    expect(w.order()).toEqual(['aw1', 'a1', 'b1', x.sets[0].id, 'b2', x.sets[1].id, 'c1', 'c2']);
    expect(w.next()).toBe(x.sets[0].id);
  });

  it('is made and undone in the workout, with the exercise after it', async () => {
    const w = await gym([{ id: 'a', exerciseId: 'bench-press', n: 1 }, { id: 'b', exerciseId: 'barbell-row', n: 1 }, { id: 'c', exerciseId: 'db-curl', n: 1 }]);
    await w.run((c) => live.pairExercise(c, 'a', true));
    expect(w.slot('a').supersetGroup).toBeTruthy();
    expect([w.slot('b').supersetGroup, w.slot('c').supersetGroup]).toEqual([w.slot('a').supersetGroup, undefined]);
    // a third joins them, and letting go in the middle leaves the first two alone
    await w.run((c) => live.pairExercise(c, 'b', true));
    expect(w.slot('c').supersetGroup).toBe(w.slot('a').supersetGroup);
    await w.run((c) => live.pairExercise(c, 'b', false));
    expect([w.slot('b').supersetGroup, w.slot('c').supersetGroup]).toEqual([w.slot('a').supersetGroup, undefined]);
    await w.run((c) => live.pairExercise(c, 'a', false));
    expect(['a', 'b', 'c'].map((id) => w.slot(id).supersetGroup)).toEqual([undefined, undefined, undefined]);
    // nothing after the last one
    expect(live.pairExercise(w.ctx(), 'c', true)).toEqual({ ok: false, why: 'missing' });
    expect(live.pairExercise(w.ctx(), 'a', false)).toEqual({ ok: false, why: 'same' });
  });

  it('a short finish counts no rest and no walk between the two', async () => {
    const pair: Lift[] = [{ id: 'a', exerciseId: 'bench-press', n: 2, group: 'g' }, { id: 'b', exerciseId: 'barbell-row', n: 2, group: 'g' }];
    const w = await gym(pair), apart = await gym(pair.map(({ group: _g, ...l }) => l));
    // together: 1 + 1 + 1½ rest + 1 + 1 = 5½ min; one after the other: 1 + 1½ + 1 + 1½ + 1 to change + 1 + 1½ + 1 = 9½
    expect(shortFinish(w.all(), 'w', 6, w.c.now())!.keep.map((k) => k.id)).toEqual(['a1', 'b1', 'a2', 'b2']);
    expect(shortFinish(apart.all(), 'w', 6, apart.c.now())!.keep.map((k) => k.id)).toEqual(['a1', 'a2']);
  });
});

describe('two exercises in turn, in a routine', () => {
  const item = (id: string, exerciseId: string, more: Partial<RoutineItem> = {}): RoutineItem => ({ id, exerciseId, warmupSets: 0, workingSets: 2, repMin: 8, repMax: 12, restSec: 90, ...more });
  async function routine(items = [item('a', 'bench-press'), item('b', 'barbell-row'), item('c', 'db-curl')]) {
    const { e, c } = await fresh();
    open.push(e);
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'r', kind: 'routine', name: 'Upper', items } as NewRecord }] });
    const all = () => e.allRecords(), get = () => e.get<'routine'>('r') as Routine;
    const edit = async (...edits: RoutineEdit[]) => { const r = editRoutine(all(), { today: '2026-11-02', id: 'r', edits }); expect(r.ok).toBe(true); if (r.ok) await e.commit(r); };
    return { e, c, all, get, edit, groups: () => get().items.map((i) => i.supersetGroup) };
  }

  it('is made with the exercise after it and carried into the workout', async () => {
    const r = await routine();
    await r.edit({ do: 'pair', itemId: 'a', on: true });
    const [g, h, none] = r.groups();
    expect([!!g, h === g, none]).toEqual([true, true, undefined]);
    await r.e.commit({ type: 't', label: 't', ops: startRoutine({ routine: r.get(), records: r.all(), now: r.c.now(), day: '2026-11-02' }).ops });
    const w = r.all().find((x) => x.kind === 'session')!;
    expect(turns(setsOf(r.all(), w.id)).map((t) => t.slot.exerciseId)).toEqual(['bench-press', 'barbell-row', 'bench-press', 'barbell-row', 'db-curl', 'db-curl']);
    await r.edit({ do: 'pair', itemId: 'a', on: false });
    expect(r.groups()).toEqual([undefined, undefined, undefined]);
    expect(editRoutine(r.all(), { today: '2026-11-02', id: 'r', edits: [{ do: 'pair', itemId: 'c', on: true }] })).toMatchObject({ ok: false });
  });

  it('takes less time than the same two apart', async () => {
    const pair = [item('a', 'bench-press', { supersetGroup: 'g' }), item('b', 'barbell-row', { supersetGroup: 'g' })];
    // four sets, one rest between the rounds, a minute to change equipment
    expect(minutesOf({ items: pair })).toBe(7);
    expect(minutesOf({ items: pair.map(({ supersetGroup: _g, ...i }) => i) })).toBe(10);
  });

  it('made in the workout, it can be kept for next time, and a free workout keeps it as a routine', async () => {
    const r = await routine();
    await r.e.commit({ type: 't', label: 't', ops: startRoutine({ routine: r.get(), records: r.all(), now: r.c.now(), day: '2026-11-02' }).ops });
    const w = r.all().find((x): x is Session => x.kind === 'session')!, slot = setsOf(r.all(), w.id)[1].slot;
    const link = live.pairExercise({ records: r.all(), now: r.c.now(), tz: TZ }, slot.id, true);
    if (link.ok) await r.e.commit(link.action);
    await r.e.commit({ type: 't', label: 't', ops: finishSession(r.e.get<'session'>(w.id) as Session, r.c.now()) });
    expect(workoutChanges(r.all(), w.id)?.changes).toEqual([{ what: 'pair', exerciseId: 'barbell-row', with: 'db-curl', now: 1, edits: [{ do: 'pair', itemId: 'b', on: true }] }]);
    const made = routineFromWorkout(r.all(), { sessionId: w.id, name: 'Kept' });
    const kept = made.ok && made.ops[0].op === 'create' ? (made.ops[0].record as unknown as Routine).items.map((i) => i.supersetGroup) : [];
    expect([kept[0], !!kept[1], kept[2] === kept[1]]).toEqual([undefined, true, true]);
  });
});
