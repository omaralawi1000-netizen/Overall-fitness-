import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Engine } from '../../src/engine/engine';
import { CATALOG, CATALOG_BY_ID } from '../../src/engine/data/exercises';
import type { AnyRecord, CustomExercise, Routine, RoutineItem } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { logWorkout } from '../../src/engine/logWorkout';
import { copyExercise, createExercise, deleteExercise, editExercise, MUSCLES, routinesWith } from '../../src/engine/own-exercises';
import {
  copyRoutine, createRoutine, deleteRoutine, eachSet, editRoutine, minutesOf, MUSCLE_WORDS, newItem, resetDay, routineFromWorkout, shorten, suggestName, weekdaysOf, workoutChanges,
} from '../../src/engine/routines';
import { type Access, buildStarter, type Goal, pickDays, saveStarter } from '../../src/engine/starter';
import { addExercise, exerciseInfo, lastDone, removeExercise, routineFor, routineList, startRoutine, swapExercise } from '../../src/engine/training';
import { consequence } from '../../src/engine/week-words';
import { addExtra, dayPlan, didNotTrain, doInstead, type Edit, move, pause, type Refused, resume, setRotation, setSportTime, setWeek, skip, swapDays } from '../../src/engine/week';
import { addSet, finishSession, setsOf, tickSet } from '../../src/engine/workout';
import { clock, fresh } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
const MON = '2026-12-21', TUE = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25', SAT = '2026-12-26', WED2 = '2026-12-30';

const it1 = (id: string, exerciseId: string, more: Partial<RoutineItem> = {}): RoutineItem => ({ id, exerciseId, warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120, ...more });
const PULL = [it1('a', 'barbell-row'), it1('b', 'lat-pulldown'), it1('c', 'db-curl', { repMin: 10, repMax: 15, restSec: 60 })];

async function gym(plan = true) {
  const c = clock(Date.parse('2026-12-01T10:00:00+01:00'));
  const { e } = await fresh({ c });
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: [
    { op: 'create', record: { id: 'push', kind: 'routine', name: 'Push', items: [it1('p', 'bench-press')] } as NewRecord },
    { op: 'create', record: { id: 'pull', kind: 'routine', name: 'Pull', items: PULL } as NewRecord },
    ...(plan ? [{ op: 'create' as const, record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 1: 'push', 3: 'pull', 5: 'push' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 2: ['wrestling'] }, sportTimes: { 2: { wrestling: '17:00' } } } as NewRecord }] : []),
  ] });
  c.set(Date.parse(`${TUE}T10:00:00+01:00`));
  const all = () => e.allRecords();
  const routine = (id: string) => all().find((r): r is Routine => r.kind === 'routine' && r.id === id && !r.deleted);
  /** What anyone could tell apart, without bookkeeping. */
  const state = () => all().filter((r) => !r.deleted).map(({ rev: _r, updatedAt: _u, stamp: _s, ...r }) => r).sort((a, b) => (a.id < b.id ? -1 : 1));
  const did = async <T extends Edit>(r: T | Refused) => {
    if (!r.ok) throw new Error(`refused: ${r.why}`);
    const was = state();
    const { status, action } = await e.commit({ type: r.type, label: r.label, ops: r.ops });
    expect(status).toBe('saved');
    return { ...r, undo: async () => { expect((await e.undo(action!.id)).status).toBe('saved'); expect(state()).toEqual(was); } };
  };
  const start = async (routineId: string, day: string) => {
    const now = Date.parse(`${day}T12:00:00+01:00`);
    c.set(now);
    const { id, ops } = startRoutine({ routine: routine(routineId)!, records: all(), now, day });
    await e.commit({ type: 'session.start', label: 's', ops });
    return id;
  };
  const tickAll = async (id: string) => { for (const g of setsOf(all(), id)) for (const s of g.sets) await e.commit({ type: 'set.tick', label: 't', ops: tickSet({ session: e.get<'session'>(id)!, set: s, done: { kg: 50, reps: 8 }, now: c.now() }) }); };
  const finish = (id: string) => e.commit({ type: 'session.finish', label: 'f', ops: finishSession(e.get<'session'>(id)!, c.now() + 1000) });
  const run = (ops: NonNullable<Edit['ops']>) => e.commit({ type: 't', label: 't', ops });
  return { e, c, all, routine, did, start, tickAll, finish, run };
}
const why = (r: { ok: boolean } | Refused) => ('why' in r ? r.why : 'ok');

describe('routines', () => {
  it('makes one, never two of one name, and copies one with its own exercises', async () => {
    const g = await gym();
    const made = await g.did(createRoutine(g.all(), { name: ' Pull ', exerciseIds: ['deadlift', 'plank'] }));
    expect(g.routine(made.id)).toMatchObject({ name: 'Pull 2', items: [{ exerciseId: 'deadlift', workingSets: 3, repMin: 6, repMax: 10, restSec: 150 }, { exerciseId: 'plank', targetDurationSec: 40 }] });
    const copy = await g.did(copyRoutine(g.all(), { id: 'pull' }));
    expect(g.routine(copy.id)!.name).toBe('Pull 3');
    expect(g.routine(copy.id)!.items.map((i) => i.exerciseId)).toEqual(PULL.map((i) => i.exerciseId));
    expect(g.routine(copy.id)!.items.some((i) => PULL.some((p) => p.id === i.id))).toBe(false);
    await copy.undo();
    await made.undo();
    expect(why(createRoutine(g.all(), { name: '  ' }))).toBe('noName');
    expect(why(createRoutine(g.all(), { name: 'X', exerciseIds: ['nope'] }))).toBe('missing');
  });

  it('changes it for good: every kind of edit in one action, one Undo', async () => {
    const g = await gym();
    const r = await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', edits: [
      { do: 'rename', name: 'Back' }, { do: 'set', itemId: 'a', to: { workingSets: 4, repMin: 12, restSec: 180, warmupSets: 2 } }, { do: 'swap', itemId: 'b', exerciseId: 'pull-up' },
      { do: 'remove', itemId: 'c' }, { do: 'add', exerciseId: 'hammer-curl', at: 0, item: { workingSets: 2 } }, { do: 'move', itemId: 'b', to: 0 }, { do: 'note', note: 'slow', itemId: 'a' },
    ] }));
    expect(g.routine('pull')).toMatchObject({ name: 'Back', items: [{ id: 'b', exerciseId: 'pull-up', workingSets: 3 }, { exerciseId: 'hammer-curl', workingSets: 2 }, { id: 'a', workingSets: 4, warmupSets: 2, repMin: 12, repMax: 12, restSec: 180, note: 'slow' }] });
    await r.undo();
    expect(why(editRoutine(g.all(), { today: TUE, id: 'pull', edits: [{ do: 'remove', itemId: 'zz' }] }))).toBe('missing');
    expect(why(editRoutine(g.all(), { today: TUE, id: 'pull', edits: [{ do: 'rename', name: '' }] }))).toBe('missing');
  });

  it('only today: that day has its own, the routine and every other day stay', async () => {
    const g = await gym();
    const r = await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'c' }] }));
    const copy = routineFor(g.all(), WED)!;
    expect(copy).toMatchObject({ name: 'Pull', basedOn: 'pull', oneOff: WED });
    expect(copy.items).toHaveLength(2);
    // logged by hand it counts for the routine itself, as when it is started (Codex)
    const byHand = logWorkout({ records: g.all(), now: Date.parse(`${WED}T20:00:00+01:00`), tz: 'Europe/Copenhagen' }, { routineId: copy.id, exercises: [] });
    expect(byHand.ok && byHand.action.ops[0]).toMatchObject({ record: { kind: 'session', routineId: 'pull' } });
    expect(g.routine('pull')!.items).toHaveLength(3);
    expect(routineFor(g.all(), WED2)!.id).toBe('pull');
    expect(routineList(g.all()).map((x) => x.id).sort()).toEqual(['pull', 'push']);
    // more for the same day goes into the same copy
    const again = await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'set', itemId: 'a', to: { workingSets: 5 } }] }));
    expect(routineFor(g.all(), WED)).toMatchObject({ id: copy.id, items: [{ workingSets: 5 }, {}] });
    await again.undo();
    // it goes along when the day is moved, and away when the day is skipped or put back
    const moved = await g.did(move(g.all(), { today: TUE, day: WED, key: 'main', to: SAT, scope: 'once' }));
    expect(routineFor(g.all(), SAT)).toMatchObject({ id: copy.id, oneOff: SAT });
    await moved.undo();
    const skipped = await g.did(skip(g.all(), { today: TUE, day: WED, key: 'main' }));
    expect(g.routine(copy.id)).toBeUndefined();
    await skipped.undo();
    await g.did(resetDay(g.all(), { today: TUE, id: copy.id }));
    expect(routineFor(g.all(), WED)!.id).toBe('pull');
    expect(g.routine(copy.id)).toBeUndefined();
    void r;
    expect(why(editRoutine(g.all(), { today: TUE, id: 'pull', only: THU, edits: [{ do: 'remove', itemId: 'c' }] }))).toBe('notPlanned');
    expect(why(editRoutine(g.all(), { today: TUE, id: 'push', only: MON, edits: [{ do: 'remove', itemId: 'p' }] }))).toBe('past');
  });

  it('only today, then "every time" from that day: both change, and what was only today stays only today', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'c' }] }));
    const copy = routineFor(g.all(), WED)!;
    const r = await g.did(editRoutine(g.all(), { today: TUE, id: copy.id, edits: [{ do: 'set', itemId: 'a', to: { workingSets: 4 } }] }));
    expect(g.routine('pull')).toMatchObject({ items: [{ workingSets: 4 }, {}, {}] });
    expect(g.routine(copy.id)!.items.map((i) => i.workingSets)).toEqual([4, 3]);
    await r.undo();
  });

  it('a workout from the day\'s own copy counts as the routine\'s', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'c' }] }));
    const copy = routineFor(g.all(), WED)!;
    const id = await g.start(copy.id, WED);
    expect(g.e.get<'session'>(id)!.routineId).toBe('pull');
    await g.tickAll(id);
    await g.finish(id);
    expect(dayPlan(g.all(), WED, WED).items[0].state).toBe('done');
    expect(lastDone(g.all(), 'pull')!.id).toBe(id);
    expect(lastDone(g.all(), copy.id)!.id).toBe(id);
    // done: a change for that day only has nothing left to change
    expect(why(editRoutine(g.all(), { today: WED, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'a' }] }))).toBe('done');
  });

  it('an extra session changed for its day only', async () => {
    const g = await gym();
    await g.did(addExtra(g.all(), { today: TUE, day: WED, routineId: 'push' }));
    await g.did(editRoutine(g.all(), { today: TUE, id: 'push', only: WED, edits: [{ do: 'set', itemId: 'p', to: { workingSets: 1 } }] }));
    expect(dayPlan(g.all(), WED, TUE).items.map((i) => [i.routine!.name, i.routine!.items[0].workingSets, !!i.onlyToday])).toEqual([['Pull', 3, false], ['Push', 1, true]]);
    expect(routineFor(g.all(), FRI)!.items[0].workingSets).toBe(3);
  });

  it('deleted: off the week, its workouts stay, Undo brings everything back', async () => {
    const g = await gym();
    const id = await g.start('push', TUE);
    await g.tickAll(id);
    await g.finish(id);
    expect(weekdaysOf(g.all(), 'push')).toEqual([1, 5]);
    const r = await g.did(deleteRoutine(g.all(), { today: TUE, id: 'push' }));
    expect(routineFor(g.all(), FRI)).toBeNull();
    expect(g.e.get<'session'>(id)!.name).toBe('Push');
    await r.undo();
    expect(routineFor(g.all(), FRI)!.id).toBe('push');
  });

  it('knows what a workout changed, and keeps only what is chosen', async () => {
    const g = await gym();
    const id = await g.start('pull', WED);
    const [row, pulldown, curl] = setsOf(g.all(), id);
    const now = () => ({ session: g.e.get<'session'>(id)!, records: g.all() });
    await g.run(swapExercise({ ...now(), slot: pulldown.slot, exerciseId: 'pull-up' }));
    await g.run(addSet({ slot: row.slot, sets: row.sets }));
    await g.run(removeExercise({ ...now(), slot: curl.slot }));
    await g.run(addExercise({ ...now(), exerciseId: 'plank' }));
    await g.tickAll(id);
    await g.finish(id);
    const { changes } = workoutChanges(g.all(), id)!;
    expect(changes.map((c) => [c.what, c.exerciseId])).toEqual([['swapped', 'pull-up'], ['left out', 'db-curl'], ['sets', 'barbell-row'], ['added', 'plank']]);
    const r = await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: changes.filter((c) => c.what === 'swapped' || c.what === 'sets').flatMap((c) => c.edits) }));
    expect(g.routine('pull')!.items.map((i) => [i.exerciseId, i.workingSets])).toEqual([['barbell-row', 4], ['pull-up', 3], ['db-curl', 3]]);
    await r.undo();
    await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: changes.flatMap((c) => c.edits) }));
    expect(workoutChanges(g.all(), id)!.changes).toEqual([]);
  });

  it('a note written in the workout can go into the routine, one that was there says nothing', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: [{ do: 'note', note: 'Slow down', itemId: g.routine('pull')!.items[1].id }] }));
    const id = await g.start('pull', WED), [row, pulldown] = setsOf(g.all(), id);
    expect(pulldown.slot.note).toBe('Slow down');
    await g.tickAll(id);
    await g.run([{ op: 'update', id: row.slot.id, set: { note: 'Straps' } }]);
    await g.finish(id);
    expect(workoutChanges(g.all(), id)!.changes).toMatchObject([{ what: 'note', exerciseId: 'barbell-row', note: 'Straps' }]);
    await g.run([{ op: 'update', id: pulldown.slot.id, set: { note: null } }]);
    const { changes } = workoutChanges(g.all(), id)!;
    expect(changes.map((c) => [c.what, c.exerciseId, c.note])).toEqual([['note', 'barbell-row', 'Straps'], ['note', pulldown.slot.exerciseId, '']]);
    await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: changes.flatMap((c) => c.edits) }));
    expect(g.routine('pull')!.items.map((i) => i.note)).toEqual(['Straps', undefined, undefined]);
    expect(workoutChanges(g.all(), id)!.changes).toEqual([]);
  });

  it('one swapped in its place for another muscle is a swap', async () => {
    const g = await gym();
    const id = await g.start('pull', WED);
    await g.run(swapExercise({ session: g.e.get<'session'>(id)!, records: g.all(), slot: setsOf(g.all(), id)[2].slot, exerciseId: 'plank' }));
    await g.tickAll(id);
    await g.finish(id);
    expect(workoutChanges(g.all(), id)!.changes.map((c) => [c.what, c.exerciseId, c.instead])).toEqual([['swapped', 'plank', 'db-curl']]);
  });
  it('what was already for that day only is not offered to keep', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'set', itemId: 'a', to: { workingSets: 2 } }, { do: 'swap', itemId: 'b', exerciseId: 'pull-up' }, { do: 'remove', itemId: 'c' }, { do: 'add', exerciseId: 'plank' }] }));
    const id = await g.start(routineFor(g.all(), WED)!.id, WED);
    await g.run(addSet({ slot: setsOf(g.all(), id)[1].slot, sets: setsOf(g.all(), id)[1].sets }));
    await g.tickAll(id);
    await g.finish(id);
    expect(workoutChanges(g.all(), id)!.changes).toEqual([]);
    const curl = await gym();
    await curl.did(editRoutine(curl.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'set', itemId: 'a', to: { workingSets: 2 } }] }));
    const s = await curl.start(routineFor(curl.all(), WED)!.id, WED);
    for (let n = 0; n < 3; n++) { const x = setsOf(curl.all(), s)[0]; await curl.run(addSet({ slot: x.slot, sets: x.sets })); }
    expect(workoutChanges(curl.all(), s)!.changes.map((c) => [c.what, c.was, c.now])).toEqual([['sets', 3, 5]]);
  });
  it('a new order moves only what was there, and one of two alike is the right one', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'a' }] }));
    const id = await g.start(routineFor(g.all(), WED)!.id, WED);
    const [x, y] = setsOf(g.all(), id);
    await g.run([{ op: 'update', id: x.slot.id, set: { order: 1 } }, { op: 'update', id: y.slot.id, set: { order: 0 } }]);
    await g.tickAll(id);
    await g.finish(id);
    const { changes } = workoutChanges(g.all(), id)!;
    expect(changes.map((c) => c.what)).toEqual(['order']);
    await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: changes[0].edits }));
    expect(g.routine('pull')!.items.map((i) => i.id)).toEqual(['a', 'c', 'b']);
    await g.run([{ op: 'create', record: { id: 'two', kind: 'routine', name: 'Two', items: [it1('x', 'bench-press'), it1('y', 'bench-press')] } as NewRecord }]);
    const s = await g.start('two', WED);
    await g.run(removeExercise({ session: g.e.get<'session'>(s)!, records: g.all(), slot: setsOf(g.all(), s)[0].slot }));
    expect(workoutChanges(g.all(), s)!.changes).toMatchObject([{ what: 'left out', edits: [{ itemId: 'x' }] }]);
  });
  it('an older routine without its numbers still gives a workout with sets', async () => {
    const g = await gym();
    const { workingSets: _w, repMin: _r, ...bare } = it1('z', 'plank');
    await g.run([{ op: 'create', record: { id: 'old', kind: 'routine', name: 'Old', items: [bare] } as unknown as NewRecord }]);
    expect(newItem(g.all(), 'plank')).toMatchObject({ workingSets: 1, repMin: 1, restSec: 120 });
    const id = await g.start('old', WED);
    expect(setsOf(g.all(), id)[0].sets).toHaveLength(3);
    expect(shorten(g.routine('old')!, 2)).toMatchObject({ items: [{ workingSets: 2 }], edits: [{ do: 'set', to: { workingSets: 2 } }] });
  });
  it('a name kept from the day\'s own copy is still not given to two routines', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'rename', name: 'Push' }] }));
    await g.did(editRoutine(g.all(), { today: TUE, id: routineFor(g.all(), WED)!.id, edits: [{ do: 'rename', name: 'Push' }] }));
    expect(g.routine('pull')!.name).toBe('Push 2');
  });
  it('a copy with the name of a deleted exercise starts its own history', async () => {
    const g = await gym();
    const a = await g.did(copyExercise(g.all(), { id: 'db-curl', name: 'Tempo curl' }));
    await g.did(deleteExercise(g.all(), { id: a.id }));
    const b = await g.did(copyExercise(g.all(), { id: 'barbell-curl', name: 'Tempo curl' }));
    expect(b.id).not.toBe(a.id);
  });

  it('a plain workout changes nothing, and any workout can become a routine', async () => {
    const g = await gym();
    const id = await g.start('pull', WED);
    await g.tickAll(id);
    await g.finish(id);
    expect(workoutChanges(g.all(), id)!.changes).toEqual([]);
    const r = await g.did(routineFromWorkout(g.all(), { sessionId: id, name: 'Wednesday' }));
    expect(g.routine(r.id)!.items.map((i) => [i.exerciseId, i.workingSets, i.restSec])).toEqual([['barbell-row', 3, 120], ['lat-pulldown', 3, 120], ['db-curl', 3, 60]]);
  });
});

describe('shorter, and a name', () => {
  const day = { items: [it1('row', 'barbell-row', { warmupSets: 1 }), it1('curl', 'db-curl'), it1('pd', 'lat-pulldown', { workingSets: 4 }), it1('s1', 'face-pull', { supersetGroup: 'g' }), it1('s2', 'hammer-curl', { supersetGroup: 'g' })] };
  it('rolled down minute by minute: always shorter, nothing comes back, the big lifts stay longest', () => {
    const full = minutesOf(day);
    expect(shorten(day, full)).toMatchObject({ items: day.items, out: [], edits: [] });
    let last = shorten(day, full + 20);
    for (let m = full; m >= 5; m--) {
      const s = shorten(day, m);
      expect(s.minutes).toBeLessThanOrEqual(Math.max(m, shorten(day, 1).minutes));
      for (const i of s.items) expect(last.items.find((x) => x.id === i.id)!.workingSets).toBeGreaterThanOrEqual(i.workingSets);
      expect(s.items.some((i) => i.id === 's1')).toBe(s.items.some((i) => i.id === 's2'));
      last = s;
    }
    expect(last.items.map((i) => i.id)).toEqual(['row']);
    expect(shorten({ items: [] }, 20)).toMatchObject({ items: [], minutes: 0 });
  });
  it('trained that way today only', async () => {
    const g = await gym();
    const cut = shorten(g.routine('pull')!, 15);
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: cut.edits }));
    expect(minutesOf(routineFor(g.all(), WED)!)).toBe(cut.minutes);
    expect(g.routine('pull')!.items).toEqual(PULL);
  });
  it('names it by what is in it', () => {
    const name = (...ids: string[]) => suggestName([], ids)?.en;
    expect(name()).toBeUndefined();
    expect(name('bench-press')).toBe('Chest');
    expect(name('bench-press', 'overhead-press', 'tricep-pushdown')).toBe('Push');
    expect(name('barbell-row', 'lat-pulldown', 'db-curl', 'face-pull')).toBe('Pull');
    expect(suggestName([], ['back-squat', 'leg-curl', 'standing-calf-raise'])).toEqual({ en: 'Legs', da: 'Ben' });
    expect(name('bench-press', 'barbell-row', 'db-curl')).toBe('Upper body');
    expect(name('back-squat', 'bench-press', 'barbell-row')).toBe('Full body');
    expect(name('db-curl', 'hammer-curl')).toBe('Biceps');
    for (const m of MUSCLES) expect(MUSCLE_WORDS[m], m).toBeTruthy();
  });
});

describe('own exercises', () => {
  const landmine = { name: 'Landmine press', muscles: ['shoulders', 'chest'], equipment: ['barbell' as const] };
  it('made, used, changed, and deleted from its routines in one action', async () => {
    const g = await gym();
    const made = await g.did(createExercise(g.all(), { ...landmine, name: 'My own press' }));
    await g.did(editRoutine(g.all(), { today: TUE, id: 'push', edits: [{ do: 'add', exerciseId: made.id }] }));
    expect(routinesWith(g.all(), made.id).map((r) => r.id)).toEqual(['push']);
    await (await g.did(editExercise(g.all(), { id: made.id, set: { name: 'Angled press', muscles: ['chest'] } }))).undo();
    const id = await g.start('push', WED);
    expect(why(deleteExercise(g.all(), { id: made.id }))).toBe('inUse');
    await g.tickAll(id);
    await g.finish(id);
    expect(why(editExercise(g.all(), { id: made.id, set: { logType: 'duration' } }))).toBe('hasHistory');
    const gone = await g.did(deleteExercise(g.all(), { id: made.id }));
    expect(g.routine('push')!.items.map((i) => i.exerciseId)).toEqual(['bench-press']);
    await gone.undo();
    expect(g.routine('push')!.items).toHaveLength(2);
    // made again under its old name: the same exercise, with its sets
    await g.did(deleteExercise(g.all(), { id: made.id }));
    expect((await g.did(createExercise(g.all(), { ...landmine, name: 'my own press' }))).id).toBe(made.id);
  });
  it('refuses a name that is taken, and the built-in ones can only be copied', async () => {
    const g = await gym();
    expect(createExercise(g.all(), { ...landmine, name: CATALOG_BY_ID.get('bench-press')!.name.toUpperCase() })).toMatchObject({ why: 'exists', id: 'bench-press' });
    expect(why(createExercise(g.all(), { ...landmine, name: 'X', muscles: ['wing'] }))).toBe('missing');
    expect(why(deleteExercise(g.all(), { id: 'bench-press' }))).toBe('builtIn');
    const copy = await g.did(copyExercise(g.all(), { id: 'bench-press' }));
    expect(exerciseInfo(copy.id, g.all())).toMatchObject({ logType: 'weightReps', muscles: CATALOG_BY_ID.get('bench-press')!.muscles });
    expect((g.all().find((r) => r.id === copy.id) as CustomExercise).name).toMatch(/ 2$/);
    expect(newItem(g.all(), copy.id)).toMatchObject({ workingSets: 3 });
  });
});

describe('corners the outside check found', () => {
  it('only today, twice: the second change can name what the first one added, and nothing slips past done', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'add', exerciseId: 'hammer-curl' }] }));
    const copy = routineFor(g.all(), WED)!, itemId = copy.items.at(-1)!.id;
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'set', itemId, to: { workingSets: 5 } }] }));
    expect(routineFor(g.all(), WED)!.items.at(-1)).toMatchObject({ exerciseId: 'hammer-curl', workingSets: 5 });
    await g.finish(await g.start(copy.id, WED));
    expect(why(editRoutine(g.all(), { today: WED, id: copy.id, only: WED, edits: [{ do: 'remove', itemId }] }))).toBe('done');
  });
  it('two routines never get one name: after a rename, or from a starter plan with the same name twice', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'push', edits: [{ do: 'rename', name: 'pull' }] }));
    expect(g.routine('push')!.name).toBe('pull 2');
    const r = { items: [it1('x', 'back-squat')], minutes: 9 };
    await g.did(saveStarter(g.all(), { today: TUE, starter: { routines: [{ name: 'Pull', ...r }, { name: 'Pull', ...r }], weekly: { 1: 0, 2: 1 }, sports: [] } }));
    expect(routineList(g.all()).map((x) => x.name).sort()).toEqual(['Pull', 'Pull 3', 'Pull 4', 'pull 2']);
  });
  it('an exercise added in the middle of a workout is kept in its place', async () => {
    const g = await gym();
    const id = await g.start('pull', WED);
    const [row] = setsOf(g.all(), id);
    await g.run(addExercise({ session: g.e.get<'session'>(id)!, records: g.all(), exerciseId: 'plank', id: 'new' }));
    const slots = () => setsOf(g.all(), id).map((x) => x.slot);
    await g.run([{ op: 'update', id: 'new', set: { order: row.slot.order - 1 } }, { op: 'update', id: slots().find((s) => s.exerciseId === 'db-curl')!.id, set: { order: row.slot.order - 0.5 } }]);
    await g.tickAll(id);
    await g.finish(id);
    const { changes } = workoutChanges(g.all(), id)!;
    expect(changes.map((c) => c.what)).toEqual(['order', 'added']);
    await g.did(editRoutine(g.all(), { today: WED, id: 'pull', edits: changes.flatMap((c) => c.edits) }));
    expect(g.routine('pull')!.items.map((i) => i.exerciseId)).toEqual(['plank', 'db-curl', 'barbell-row', 'lat-pulldown']);
  });
  it('a timed exercise in the place of another keeps its warm-ups; an older routine without numbers still has minutes', async () => {
    const g = await gym();
    await g.did(editRoutine(g.all(), { today: TUE, id: 'pull', edits: [{ do: 'set', itemId: 'c', to: { warmupSets: 2 } }, { do: 'swap', itemId: 'c', exerciseId: 'plank' }] }));
    expect(g.routine('pull')!.items[2]).toMatchObject({ exerciseId: 'plank', warmupSets: 2, workingSets: 3, restSec: 60 });
    const { restSec: _r, warmupSets: _w, ...old } = it1('o', 'barbell-row');
    const items = [old as RoutineItem, it1('b', 'db-curl')];
    expect(minutesOf({ items })).toBeGreaterThan(5);
    expect(shorten({ items }, 5).out).toHaveLength(1);
  });
  it('own exercises: a copy never brings back an older one, Danish names are taken too, and a new start leaves nothing behind', async () => {
    const g = await gym();
    const copy = await g.did(copyExercise(g.all(), { id: 'bench-press' }));
    await g.did(deleteExercise(g.all(), { id: copy.id }));
    expect((await g.did(copyExercise(g.all(), { id: 'bench-press' }))).id).not.toBe(copy.id);
    const x = { name: 'Odd lift', nameDa: 'Skævt løft', muscles: ['back'], equipment: ['barbell' as const] };
    const a = await g.did(createExercise(g.all(), x));
    expect(createExercise(g.all(), { ...x, name: 'Another' })).toMatchObject({ why: 'exists', id: a.id });
    expect(editExercise(g.all(), { id: a.id, set: { nameDa: CATALOG_BY_ID.get('bench-press')!.nameDa } })).toMatchObject({ why: 'exists', id: 'bench-press' });
    await g.did(deleteExercise(g.all(), { id: a.id }));
    await g.did(createExercise(g.all(), { name: 'Odd lift', muscles: ['back'], equipment: [] }));
    const back = g.all().find((r) => r.id === a.id) as CustomExercise;
    expect([back.nameDa, back.variant]).toEqual([undefined, undefined]);
  });
  it('one day a week with full-body legs is not the day before wrestling', () => {
    expect(pickDays(1, [{ weekday: 2, sport: 'wrestling' }])).toEqual([3]);
  });
  it('says a far-off move and a moved run as moves', async () => {
    const g = await gym();
    const far = '2027-02-06';
    const r = move(g.all(), { today: TUE, day: WED, key: 'main', to: far, scope: 'once' });
    expect(consequence(g.all(), r as Edit, TUE)?.en).toBe('Pull moves to Saturday 6 February');
    await g.did(addExtra(g.all(), { today: TUE, day: TUE, sport: 'run' }));
    const key = dayPlan(g.all(), TUE, TUE).items.find((i) => i.sport === 'run')!.key;
    expect(consequence(g.all(), move(g.all(), { today: TUE, day: TUE, key, to: THU, scope: 'once' }) as Edit, TUE)?.en).toBe('Run moves to Thursday');
  });
});

describe('the starter plan', () => {
  it('any answers give a full week of real exercises on the right days', () => {
    const days = fc.oneof(fc.integer({ min: 1, max: 6 }), fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 6 }));
    fc.assert(fc.property(days, fc.constantFrom<Goal>('strength', 'muscle', 'fatloss', 'endurance', 'general'), fc.constantFrom<Access>('fullGym', 'barbellHome', 'homeDumbbells', 'bodyweight'), fc.constantFrom('new' as const, 'some' as const, 'experienced' as const), fc.option(fc.integer({ min: 20, max: 90 }), { nil: undefined }),
      (d, goal, access, experience, minutes) => {
        const s = buildStarter({ goal, days: d, access, experience, minutes });
        const on = Object.values(s.weekly).filter((x) => x !== null);
        expect(on).toHaveLength(typeof d === 'number' ? d : d.length);
        expect(new Set(on).size).toBe(s.routines.length);
        for (const r of s.routines) {
          expect(r.items.length, `${r.name} ${access}`).toBeGreaterThanOrEqual(2);
          expect(new Set(r.items.map((i) => i.exerciseId)).size).toBe(r.items.length);
          for (const i of r.items) expect(CATALOG.some((x) => x.id === i.exerciseId)).toBe(true);
          if (minutes && minutes >= 30) expect(r.minutes, `${r.name} ${goal} ${minutes}`).toBeLessThanOrEqual(minutes);
        }
      }), { numRuns: 400 });
  });
  it('keeps off the wrestling days, and legs off the day before', () => {
    const sports = [{ weekday: 2, sport: 'wrestling' as const, time: '17:00' }, { weekday: 4, sport: 'wrestling' as const }];
    expect(pickDays(3, sports)).toEqual([1, 3, 5]);
    const s = buildStarter({ goal: 'muscle', days: [1, 3, 5, 6, 0], sports });
    const name = (wd: number) => s.routines[s.weekly[wd]!].name;
    expect([1, 3, 5, 6, 0].filter((wd) => name(wd) === 'Legs').some((wd) => wd === 1 || wd === 3)).toBe(false);
  });
  it('whatever day they start, the first workout is the first one, and the legs stay where a sport wants them', () => {
    const legs = (s: ReturnType<typeof buildStarter>) => [0, 1, 2, 3, 4, 5, 6].filter((d) => s.weekly[d] !== null && /Lower|Legs/u.test(s.routines[s.weekly[d]!].name));
    for (const sports of [[], [{ weekday: 2, sport: 'wrestling' as const }, { weekday: 6, sport: 'football' as const }]]) for (let days = 1; days <= 6; days++) for (let from = 0; from < 7; from++) {
      const a = { goal: 'muscle' as const, days, sports }, s = buildStarter({ ...a, from }), was = buildStarter(a);
      const coming = [0, 1, 2, 3, 4, 5, 6].map((d) => s.weekly[(from + d) % 7]).flatMap((n) => (n === null ? [] : [s.routines[n].name]));
      if (days <= 3) expect(coming).toEqual(['Full body A', 'Full body B', 'Full body C'].slice(0, days));
      if (days === 4) expect(coming[0]).toMatch(/ A$/u);
      if (days > 4) expect(s.weekly).toEqual(was.weekly);
      expect(legs(s)).toEqual(legs(was));
    }
  });
  it('saved as one action, beside what is there, with one Undo', async () => {
    const g = await gym();
    const starter = buildStarter({ goal: 'strength', days: [1, 2, 3, 4, 5], sports: [{ weekday: 6, sport: 'run', time: '09:00' }] });
    const r = await g.did(saveStarter(g.all(), { today: TUE, starter }));
    expect(routineList(g.all()).map((x) => x.name).sort()).toEqual(['Legs', 'Pull', 'Pull 2', 'Push', 'Push 2']);
    expect(dayPlan(g.all(), SAT, TUE).items).toMatchObject([{ sport: 'run', time: '09:00' }]);
    await r.undo();
    const empty = await gym(false);
    await (await empty.did(saveStarter(empty.all(), { today: TUE, starter }))).undo();
    await empty.did(saveStarter(empty.all(), { today: TUE, starter }));
    expect(dayPlan(empty.all(), WED, TUE).items).toHaveLength(1);
  });
});

describe('the consequence, in words', () => {
  const says = async (f: (r: AnyRecord[]) => Edit | Refused, before?: (g: Awaited<ReturnType<typeof gym>>) => Promise<unknown>) => {
    const g = await gym();
    await before?.(g);
    const r = f(g.all());
    if (!r.ok) throw new Error(r.why);
    return consequence(g.all(), r, TUE);
  };
  const t = { today: TUE };
  it('says what happens, in both languages', async () => {
    expect(await says((r) => move(r, { ...t, day: WED, key: 'main', to: SAT, scope: 'once' }))).toEqual({ en: 'Pull moves to Saturday', da: 'Pull rykker til lørdag' });
    expect(await says((r) => move(r, { ...t, day: WED, key: 'main', to: TUE, scope: 'once' }))).toEqual({ en: 'Pull moves to today, the same day as wrestling', da: 'Pull rykker til i dag, samme dag som brydning' });
    expect(await says((r) => swapDays(r, { ...t, a: WED, b: FRI, scope: 'once' }))).toEqual({ en: 'Push moves to tomorrow and Pull to Friday', da: 'Push rykker til i morgen og Pull til fredag' });
    expect(await says((r) => skip(r, { ...t, day: WED, key: 'main' }))).toEqual({ en: 'Pull is dropped this week', da: 'Pull udgår i denne uge' });
    expect(await says((r) => skip(r, { ...t, day: FRI, key: 'main' }))).toEqual({ en: 'Push is dropped on Friday', da: 'Push udgår fredag' });
    expect(await says((r) => move(r, { ...t, day: WED, key: 'main', to: SAT, scope: 'weekly' }))).toEqual({ en: 'Pull is on Saturdays from now on', da: 'Pull er om lørdagen fra nu af' });
    expect(await says((r) => swapDays(r, { ...t, a: WED, b: FRI, scope: 'weekly' }))).toEqual({ en: 'Pull is on Fridays and Push on Wednesdays from now on', da: 'Pull er om fredagen og Push om onsdagen fra nu af' });
    expect(await says((r) => doInstead(r, { ...t, day: WED, routineId: 'push' }))).toEqual({ en: 'Push moves to tomorrow and Pull to Friday', da: 'Push rykker til i morgen og Pull til fredag' });
    expect(await says((r) => setSportTime(r, { ...t, day: TUE, key: 'sport:wrestling', time: '18:30', scope: 'once' }))).toEqual({ en: 'Wrestling today at 18:30', da: 'Brydning i dag kl. 18:30' });
    expect(await says((r) => pause(r, { ...t, from: TUE, to: SAT, reason: 'sick' }))).toEqual({ en: 'Nothing is planned until Sunday', da: 'Intet er planlagt før søndag' });
    expect(await says((r) => pause(r, { ...t, from: TUE }))).toEqual({ en: 'Nothing is planned until you say you are back', da: 'Intet er planlagt, før du siger, du er tilbage' });
    expect(await says((r) => resume(r, t), (g) => g.did(pause(g.all(), { ...t, from: MON })))).toEqual({ en: 'The plan counts again', da: 'Planen gælder igen' });
    expect((await says((r) => didNotTrain(r, { ...t, day: MON })))?.en).toBe("No training on Monday. It won't be asked about again");
    expect((await says((r) => setRotation(r, { ...t, now: 1, order: ['push', 'pull'], next: 1 })))?.en).toBe('Pull is next, then Push, on any day');
    expect((await says((r) => setWeek(r, { ...t, weekly: { 3: 'push', 5: null } })))?.en).toBe('Push on Mondays and Wednesdays and wrestling on Tuesdays at 17:00');
    expect((await says((r) => deleteRoutine(r, { ...t, id: 'pull' })))?.en).toBe('Pull is out of the week');
  });
});

it('what one set of an exercise is: reps, seconds or metres, and nothing when nobody knows', () => {
  const it1 = { repMin: 1, repMax: 1 };
  expect([eachSet({ repMin: 8, repMax: 10 }, 'weightReps'), eachSet({ repMin: 5, repMax: 5 }, 'weightReps')]).toEqual(['8–10', '5']);
  // a plank keeps "1 rep" from the catalogue, which nobody means
  expect([eachSet({ ...it1, targetDurationSec: 40 }, 'duration'), eachSet(it1, 'duration'), eachSet({ ...it1, targetDistanceM: 200 }, 'distance')]).toEqual(['40\u00a0s', '', '200\u00a0m']);
});
