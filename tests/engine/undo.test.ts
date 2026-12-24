/** What an Undo may never do: hide or misname what he added himself since (Codex, 24 Dec, faults 2 and 17). */
import { describe, expect, it } from 'vitest';
import * as live from '../../src/engine/liveWorkout';
import type { LogCtx, Logged } from '../../src/engine/log';
import * as past from '../../src/engine/logWorkout';
import { startSession, setsOf } from '../../src/engine/workout';
import { fresh, TZ } from './helpers';

async function app() {
  const { e, c } = await fresh();
  const ctx = (): LogCtx => ({ records: e.allRecords(), now: c.now(), tz: TZ });
  const run = async (fn: (c: LogCtx) => Logged) => { c.tick(1000); const r = fn(ctx()); if (!r.ok) throw new Error(r.why); const x = await e.commit(r.action); expect(x.status).toBe('saved'); return { id: r.id, action: x.action!.id }; };
  const shown = (session: string) => (e.get(session)?.deleted ? [] : setsOf(e.allRecords(), session).map((g) => [g.slot.exerciseId, ...g.sets.map((s) => `${s.done?.kg ?? '-'}x${s.done?.reps ?? '-'}`)]));
  return { e, c, ctx, run, shown };
}
const three = [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }, { kg: 80, reps: 7 }];

describe('Undo of something he has added to since', () => {
  it('takes its own sets away and leaves the workout with his', async () => {
    const a = await app();
    const w = await a.run((c) => past.logWorkout(c, { name: 'Push', when: { day: '2026-11-01' }, exercises: [{ exerciseId: 'bench-press', sets: three }, { exerciseId: 'back-squat', sets: [{ kg: 100, reps: 5 }] }] }));
    const bench = setsOf(a.e.allRecords(), w.id)[0].slot.id;
    await a.run((c) => past.addSetTo(c, bench, { kg: 85, reps: 5 }));
    expect((await a.e.undo(w.action)).status).toBe('saved');
    expect(a.shown(w.id)).toEqual([['bench-press', '85x5']]);
    a.e.close();
  });

  it('nothing added: all of it goes, as before', async () => {
    const a = await app();
    const w = await a.run((c) => past.logWorkout(c, { name: 'Push', when: { day: '2026-11-01' }, exercises: [{ exerciseId: 'bench-press', sets: three }] }));
    expect((await a.e.undo(w.action)).status).toBe('saved');
    expect(a.shown(w.id)).toEqual([]);
    a.e.close();
  });

  it('an added set he took out again holds nothing', async () => {
    const a = await app();
    const w = await a.run((c) => past.logWorkout(c, { name: 'Push', when: { day: '2026-11-01' }, exercises: [{ exerciseId: 'bench-press', sets: three }] }));
    const added = await a.run((c) => past.addSetTo(c, setsOf(a.e.allRecords(), w.id)[0].slot.id, { kg: 85, reps: 5 }));
    await a.run((c) => past.removeSet(c, added.id));
    expect((await a.e.undo(w.action)).status).toBe('saved');
    expect(a.shown(w.id)).toEqual([]);
    a.e.close();
  });

  it('an exercise he did a set of his own on stays, with that set', async () => {
    const a = await app();
    await a.e.commit({ type: 'session.start', label: '', ops: startSession({ id: 'w', now: a.c.now(), day: '2026-11-02', name: 'Push', slots: [] }).ops });
    const row = await a.run((c) => live.addExercise(c, 'w', 'barbell-row'));
    const slot = setsOf(a.e.allRecords(), 'w')[0].slot.id;
    await a.run((c) => live.moreSets(c, slot));
    const last = setsOf(a.e.allRecords(), 'w')[0].sets.at(-1)!.id;
    await a.run((c) => live.doneSet(c, last, { kg: 60, reps: 10 }));
    expect((await a.e.undo(row.action)).status).toBe('saved');
    expect(a.shown('w')).toEqual([['barbell-row', '60x10']]);
    a.e.close();
  });
});

describe('Undo of a swap', () => {
  const start = async () => {
    const a = await app();
    await a.e.commit({ type: 'session.start', label: '', ops: startSession({ id: 'w', now: a.c.now(), day: '2026-11-02', name: 'Push', slots: [
      { id: 'a', exerciseId: 'bench-press', sets: [{ id: 'a1', planned: { kg: 80, reps: 8 } }] }] }).ops });
    const swap = await a.run((c) => live.swapExercise(c, 'a', 'back-squat'));
    return { ...a, swap };
  };
  it('is refused once a set is done on the new exercise, so the set never becomes the old one\'s', async () => {
    const a = await start();
    await a.run((c) => live.doneSet(c, 'a1', { kg: 120, reps: 5 }));
    expect((await a.e.undo(a.swap.action)).status).toBe('conflict');
    expect(a.shown('w')).toEqual([['back-squat', '120x5']]);
    a.e.close();
  });
  it('also when the set he did is one he added himself', async () => {
    const a = await start();
    await a.run((c) => live.moreSets(c, 'a'));
    await a.run((c) => live.doneSet(c, setsOf(a.e.allRecords(), 'w')[0].sets[1].id, { kg: 120, reps: 5 }));
    expect((await a.e.undo(a.swap.action)).status).toBe('conflict');
    expect(a.shown('w')[0][0]).toBe('back-squat');
    a.e.close();
  });
  it('works while nothing is done, and when the set was taken back', async () => {
    const a = await start();
    await a.run((c) => live.doneSet(c, 'a1', { kg: 120, reps: 5 }));
    await a.run((c) => live.undoneSet(c, 'a1'));
    expect((await a.e.undo(a.swap.action)).status).toBe('saved');
    expect(a.shown('w')[0][0]).toBe('bench-press');
    a.e.close();
  });
  it('an exercise put right in an old workout can still be taken back after one of its sets was put right too', async () => {
    const a = await app();
    const w = await a.run((c) => past.logWorkout(c, { name: 'Push', when: { day: '2026-11-01' }, exercises: [{ exerciseId: 'bench-press', sets: three }] }));
    const g = () => setsOf(a.e.allRecords(), w.id)[0];
    const fixed = await a.run((c) => past.correctExercise(c, g().slot.id, 'incline-db-press'));
    await a.run((c) => past.fixSet(c, g().sets[0].id, { kg: 80, reps: 9 }));
    expect((await a.e.undo(fixed.action)).status).toBe('saved');
    expect(a.shown(w.id)).toEqual([['bench-press', '80x9', '80x8', '80x7']]);
    a.e.close();
  });
});

describe('Undo of something else that is in use now', () => {
  it('his own exercise stays when he has trained it since', async () => {
    const a = await app();
    const made = await a.e.commit({ type: 'exercise.create', label: 'New exercise', ops: [{ op: 'create', record: { id: 'mine', kind: 'exercise', name: 'My press', family: 'mine', muscles: ['chest'], equipment: ['machine'], logType: 'weightReps' } as never }] });
    await a.run((c) => past.logWorkout(c, { name: 'Push', when: { day: '2026-11-01' }, exercises: [{ exerciseId: 'mine', sets: three }] }));
    expect((await a.e.undo(made.action!.id)).status).toBe('conflict');
    expect(a.e.get('mine')!.deleted).toBeFalsy();
    a.e.close();
  });
});
