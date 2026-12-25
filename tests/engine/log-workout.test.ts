import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { exportBackup } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import { dayLog, logMeasurements, logWater, type LogCtx, type Logged } from '../../src/engine/log';
import { addToActivity, fixActivity, logActivity } from '../../src/engine/logActivity';
import { addExerciseTo, addSetTo, correctExercise, deleteWorkout, draftWorkout, finishWorkout, fixSet, fixWorkout, logWorkout, markNotDone, removeExerciseFrom, removeSet } from '../../src/engine/logWorkout';
import type { Activity, AnyRecord, Routine, Session, SetDone, Slot, WorkSet } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { CATALOG } from '../../src/engine/data/exercises';
import { exerciseInfo, gainOnLast, lastTime, newBest, performances, startRoutine, suggest, summarize } from '../../src/engine/training';
import { abandonSession, beginPlanned, elapsedMs, finishSession, forgotten, pauseSession, resumeSession, sessionDay, setsOf, shownMs, startSession, tickSet, trainedSec } from '../../src/engine/workout';
import { renderTraining, trainingFacts } from '../../src/coach/training-facts';
import { homeDay } from '../../src/home/home';
import { homeNumbers } from '../../src/home/numbers';
import { fresh, TZ, clock } from './helpers';

const ms = (s: string) => Date.parse(s), MIN = 60_000;
const NOW = ms('2026-12-21T18:00:00+01:00'); // a Monday
const at = (now = NOW) => fresh({ c: clock(now) });
const ctx = (e: Engine, now = NOW): LogCtx => ({ records: e.allRecords(), now, tz: TZ });
async function save(e: Engine, r: Logged): Promise<{ id: string; undo: string }> {
  if (!r.ok) throw new Error(`refused: ${r.why} ${r.field ?? ''}`);
  expect((await e.commit(r.action)).status).not.toBe('failed');
  return { id: r.id, undo: e.actions()[0].id };
}
const run = (e: Engine, ops: Op[]) => e.commit({ type: 't', label: 't', ops });
const get = <T = Session>(e: Engine, id: string) => e.allRecords().find((r) => r.id === id) as T;
const facts = (r: AnyRecord) => { const { rev: _a, updatedAt: _b, stamp: _c, ...rest } = r; return rest; };
const state = (e: Engine) => e.allRecords().filter((r) => !r.deleted).map(facts).sort((a, b) => a.id.localeCompare(b.id));
/** Do it, check it, undo it: everything is back exactly as it was. */
async function andBack(e: Engine, r: Logged, check: () => void) {
  const was = structuredClone(state(e));
  const s = await save(e, r);
  check();
  await e.undo(s.undo);
  expect(state(e)).toEqual(was);
}
const bench3 = [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }, { kg: 80, reps: 7 }];

describe('a workout from last week', () => {
  it('a day and three sets: history, next time\'s aim, the home and the Coach all have it', async () => {
    const { e } = await at();
    const s = await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-15' }, exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    const w = get(e, s.id);
    expect(w).toMatchObject({ state: 'finished', day: '2026-12-15', events: [], pausedMs: 0 });
    for (const k of ['startedAt', 'endedAt', 'durationSec']) expect(k in w).toBe(false);
    expect(sessionDay(w)).toBe('2026-12-15');
    expect(trainedSec(w)).toBeUndefined();
    expect(elapsedMs(w, NOW)).toBe(0);
    expect(lastTime(e.allRecords(), 'bench-press').map((d) => [d.kg, d.reps])).toEqual([[80, 8], [80, 8], [80, 7]]);
    const text = renderTraining(trainingFacts(e.allRecords(), { today: '2026-12-21', now: NOW, tz: TZ, dayStart: 0 }), 'bench press').join('\n');
    expect(text).toContain('2026-12-15');
    expect(text).not.toMatch(/NaN|undefined/);
    expect(homeDay(e.allRecords(), { now: NOW, tz: TZ, lang: 'en' }).week.rows.map((r) => r.name)).toContain('Push');
    await e.undo(s.undo);
    expect(e.all('session')).toHaveLength(0);
    expect(e.all('set')).toHaveLength(0);
  });
  it('shows as done in the week strip, on its own day', async () => {
    const { e } = await at(ms('2026-12-24T18:00:00+01:00'));
    await save(e, logWorkout(ctx(e, ms('2026-12-24T18:00:00+01:00')), { when: { day: '2026-12-22' } }));
    const week = homeNumbers(e, ms('2026-12-24T18:00:00+01:00')).week;
    expect(week.map((d) => d.state === 'done')).toEqual([false, true, false, false, false, false, false]);
  });
  it('with a time and a length, across midnight', async () => {
    const { e } = await at();
    const s = await save(e, logWorkout(ctx(e), { when: { day: '2026-12-19', start: { h: 23, min: 20 } }, minutes: 70, exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    const w = get(e, s.id);
    expect(w).toMatchObject({ name: 'Workout', day: '2026-12-19', startedAt: ms('2026-12-19T23:20:00+01:00'), endedAt: ms('2026-12-20T00:30:00+01:00') });
    expect(trainedSec(w)).toBe(4200);
    expect(e.all('set').every((x) => x.day === '2026-12-19' && x.done!.at === w.endedAt)).toBe(true);
  });
  it('a length without a time is kept as a length', async () => {
    const { e } = await at(ms('2026-12-22T00:20:00+01:00'));
    const s = await save(e, logWorkout(ctx(e, ms('2026-12-22T00:20:00+01:00')), { minutes: 60 }));
    expect(get(e, s.id)).toMatchObject({ day: '2026-12-21', durationSec: 3600 });
    expect(trainedSec(get(e, s.id))).toBe(3600);
  });
  it('as little as he remembers: no exercises, no sets, or reps without a weight', async () => {
    const { e } = await at();
    await run(e, startSession({ now: ms('2026-12-10T17:00:00+01:00'), day: '2026-12-10', name: 'Push', id: 'real', slots: [{ id: 'rs', exerciseId: 'bench-press', sets: [{ id: 'r1' }] }] }).ops);
    await run(e, tickSet({ session: get(e, 'real'), set: get<WorkSet>(e, 'r1'), done: { kg: 80, reps: 8 }, now: ms('2026-12-10T17:10:00+01:00') }));
    await run(e, finishSession(get(e, 'real'), ms('2026-12-10T18:00:00+01:00')));
    await save(e, logWorkout(ctx(e), { when: { day: '2026-12-16' } }));
    const s = await save(e, logWorkout(ctx(e), { when: { day: '2026-12-17' }, exercises: [{ exerciseId: 'bench-press', sets: [] }, { exerciseId: 'pull-up', sets: [{ reps: 8 }] }] }));
    expect(setsOf(e.allRecords(), s.id).map((g) => g.sets.length)).toEqual([0, 1]);
    await save(e, logWorkout(ctx(e), { when: { day: '2026-12-18' }, exercises: [{ exerciseId: 'bench-press', sets: [{ reps: 12 }] }] }));
    // the aim still comes from the workout whose weight is known, and an unknown weight is never a best
    const bench = exerciseInfo('bench-press', []);
    expect(suggest(bench, performances(e.allRecords(), 'bench-press'), { min: 6, max: 10 }).sets[0]).toEqual({ reps: 9, kg: 80 });
    expect(newBest('weightReps', { reps: 12 }, [{ kg: 80, reps: 8 }])).toBeNull();
    expect(newBest('weightReps', { kg: 60, reps: 10 }, [{ reps: 12 }])).toBeNull();
    expect(newBest('bodyweightReps', { reps: 12 }, [{ reps: 8 }])).toMatchObject({ kind: 'reps' });
  });
  it('is compared with what came before its own day, not after', async () => {
    const { e } = await at();
    await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-01' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 70, reps: 10 }] }] }));
    await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-20' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 90, reps: 10 }] }] }));
    const mid = await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-10' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 80, reps: 10 }] }] }));
    expect(summarize(e.allRecords(), mid.id, 0).vsLast).toEqual({ volumeKg: 700, sets: 1 });
  });
  it('a best is judged by what came before it, and kilos only against kilos that are known', async () => {
    const { e } = await at();
    const push = (day: string, sets: { kg?: number; reps: number }[]) => save(e, logWorkout(ctx(e), { name: 'Push', when: { day }, exercises: [{ exerciseId: 'bench-press', sets }] }));
    await push('2026-12-01', [{ kg: 70, reps: 8 }]);
    await push('2026-12-20', [{ kg: 90, reps: 8 }]);
    const mid = await push('2026-12-10', [{ kg: 80, reps: 8 }]);
    expect(summarize(e.allRecords(), mid.id, 0).records[0]).toMatchObject({ kind: 'kg', value: 80, previous: 70 });
    await push('2026-12-11', [{ reps: 8 }]);
    const next = await push('2026-12-12', [{ kg: 70, reps: 8 }]);
    const sum = summarize(e.allRecords(), next.id, 0);
    expect(sum.vsLast).toBeUndefined();
    expect(sum.headline.key).toBe('nth');
    expect(gainOnLast('weightReps', { kg: 80, reps: 8 }, { reps: 8 })).toBeNull();
    expect(newBest('weightReps', { kg: 90, reps: 8 }, [{ kg: 100 }, { kg: 70, reps: 8 }])).toBeNull();
    expect(newBest('weightReps', { kg: 90, reps: 8 }, [{ kg: 80 }])).toMatchObject({ kind: 'kg' });
  });
  it('a hold logged without its time still lets the next workout start', async () => {
    const { e } = await at();
    const plank = CATALOG.find((x) => x.logType === 'duration')!.id;
    await save(e, logWorkout(ctx(e), { when: { day: '2026-12-15' }, exercises: [{ exerciseId: plank, sets: [{ reps: 1 }] }] }));
    await run(e, [{ op: 'create', record: { id: 'r1', kind: 'routine', name: 'Core', items: [{ id: 'i', exerciseId: plank, warmupSets: 0, workingSets: 2, repMin: 1, repMax: 1, restSec: 60 }] } as NewRecord }]);
    await run(e, startRoutine({ routine: get<Routine>(e, 'r1'), records: e.allRecords(), now: NOW, day: '2026-12-21' }).ops);
    expect(e.all('session').some((s) => s.state === 'active')).toBe(true);
  });
  it('refuses what makes no sense, and a double tap saves once', async () => {
    const { e } = await at();
    const day = '2026-12-15';
    expect(logWorkout(ctx(e), { when: { day: '2026-12-23' } })).toEqual({ ok: false, why: 'future' });
    expect(logWorkout(ctx(e), { when: { start: { h: 17, min: 30 } }, minutes: 60 })).toEqual({ ok: false, why: 'future' });
    expect(logWorkout(ctx(e), { when: { day }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 80, reps: 0 }] }] })).toEqual({ ok: false, why: 'badNumber', field: 'reps' });
    expect(logWorkout(ctx(e), { when: { day }, exercises: [{ exerciseId: 'bench-press', sets: [{}] }] })).toEqual({ ok: false, why: 'empty', field: 'set' });
    expect(logWorkout(ctx(e), { when: { day }, exercises: [{ exerciseId: 'nothing', sets: [] }] })).toMatchObject({ why: 'unknownExercise' });
    expect(logWorkout(ctx(e), { routineId: 'gone' })).toMatchObject({ why: 'missing' });
    const r = logWorkout(ctx(e), { when: { day }, key: 'k', exercises: [{ exerciseId: 'bench-press', sets: bench3 }] });
    await save(e, r); await save(e, r);
    expect(e.all('session')).toHaveLength(1);
    expect(e.all('set')).toHaveLength(3);
  });
  it('the sheet starts from the routine, with what he did the time before that day', async () => {
    const { e } = await at();
    await run(e, [{ op: 'create', record: { id: 'r1', kind: 'routine', name: 'Push A', items: [{ id: 'i1', exerciseId: 'bench-press', warmupSets: 1, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 }] } as NewRecord }]);
    await save(e, logWorkout(ctx(e), { routineId: 'r1', when: { day: '2026-12-08' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 170, unit: 'lb', reps: 8 }] }] }));
    await save(e, logWorkout(ctx(e), { routineId: 'r1', when: { day: '2026-12-20' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 90, reps: 8 }] }] }));
    const d = draftWorkout(e.allRecords(), { routineId: 'r1', day: '2026-12-15' });
    expect(d).toEqual({ name: 'Push A', exercises: [{ exerciseId: 'bench-press', warmupSets: 1, workingSets: 3, last: { day: '2026-12-08', sets: [{ type: 'working', kg: 170, unit: 'lb', reps: 8 }] } }] });
    // "same as last time" is that list as it is
    const s = await save(e, logWorkout(ctx(e), { routineId: 'r1', when: { day: '2026-12-15' }, exercises: d.exercises.map((x) => ({ exerciseId: x.exerciseId, sets: x.last!.sets })) }));
    expect(get(e, s.id)).toMatchObject({ name: 'Push A', routineId: 'r1' });
    expect(performances(e.allRecords(), 'bench-press').map((p) => p.session.day)).toEqual(['2026-12-20', '2026-12-15', '2026-12-08']);
  });
});

/** Started 16:00 yesterday, bench ticked at 16:10 and 16:20, one set left. */
async function lifted(e: Engine) {
  const t0 = ms('2026-12-20T16:00:00+01:00');
  await run(e, startSession({ now: t0, day: '2026-12-20', name: 'Push', id: 's', slots: [{ id: 'b', exerciseId: 'bench-press', sets: [{ id: 'b1', planned: { kg: 80, reps: 8 } }, { id: 'b2', planned: { kg: 80, reps: 8 } }, { id: 'b3', planned: { kg: 80, reps: 8 } }] }] }).ops);
  for (const [id, m] of [['b1', 10], ['b2', 20]] as const) await run(e, tickSet({ session: get(e, 's'), set: get<WorkSet>(e, id), done: { kg: 80, reps: 8 }, now: t0 + m * MIN, restSec: 120 }));
  return t0;
}

describe('a workout left open', () => {
  it('is forgotten two hours after the last sign of him, and then ends at the last ticked set', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    expect(forgotten(e.allRecords(), get(e, 's'), t0 + 139 * MIN)).toBe(false);
    expect(forgotten(e.allRecords(), get(e, 's'), t0 + 141 * MIN)).toBe(true);
    const morning = ms('2026-12-21T07:30:00+01:00');
    const shown = (now: number) => shownMs(e.allRecords(), get(e, 's'), now) / MIN;
    expect([shown(t0 + 139 * MIN), shown(morning)], 'its clock stands at his last set, not at 14:20:09').toEqual([139, 20]);
    await andBack(e, finishWorkout(ctx(e, morning), 's'), () => {
      expect(get(e, 's')).toMatchObject({ state: 'finished', endedAt: t0 + 20 * MIN });
      expect(trainedSec(get(e, 's'))).toBe(1200);
      expect(get(e, 's').rest).toBeUndefined();
      expect(forgotten(e.allRecords(), get(e, 's'), morning)).toBe(false);
    });
    // still going: it ends now
    await save(e, finishWorkout(ctx(e, t0 + 30 * MIN), 's'));
    expect(trainedSec(get(e, 's'))).toBe(1800);
  });
  it('a pause inside counts, a pause after the last set does not', async () => {
    const { e } = await at();
    const t0 = ms('2026-12-20T16:00:00+01:00');
    await run(e, startSession({ now: t0, day: '2026-12-20', name: 'Push', id: 's', slots: [{ id: 'b', exerciseId: 'bench-press', sets: [{ id: 'b1' }] }] }).ops);
    await run(e, pauseSession(get(e, 's'), t0 + 5 * MIN));
    await run(e, [{ op: 'update', id: 's', set: { state: 'active', pausedAt: null, pausedMs: 10 * MIN, events: [...get(e, 's').events, { type: 'resume', at: t0 + 15 * MIN }] } }]);
    await run(e, tickSet({ session: get(e, 's'), set: get<WorkSet>(e, 'b1'), done: { kg: 80, reps: 8 }, now: t0 + 30 * MIN }));
    await run(e, pauseSession(get(e, 's'), t0 + 40 * MIN));
    await save(e, finishWorkout(ctx(e, t0 + 900 * MIN), 's'));
    expect(trainedSec(get(e, 's'))).toBe(20 * 60);
    expect(get(e, 's').events.map((x) => x.type)).toEqual(['start', 'pause', 'resume', 'finish']);
  });
  it('one with nothing ticked is asked about, not saved as a workout', async () => {
    const { e } = await at();
    const t0 = ms('2026-12-20T16:00:00+01:00');
    await run(e, startSession({ now: t0, day: '2026-12-20', name: 'Push', id: 's' }).ops);
    expect(finishWorkout(ctx(e), 's')).toEqual({ ok: false, why: 'empty' });
    expect(finishWorkout(ctx(e, t0 + 60 * MIN), 's').ok).toBe(true);
    expect(fixSet(ctx(e), 'nope', { reps: 3 })).toEqual({ ok: false, why: 'missing' });
    expect(fixWorkout(ctx(e), 's', { name: 'x' })).toEqual({ ok: false, why: 'open' });
    expect(deleteWorkout(ctx(e), 's')).toEqual({ ok: false, why: 'open' });
  });
});

describe('fixing a finished workout', () => {
  const finished = async () => { const { e } = await at(); const t0 = await lifted(e); await run(e, finishSession(get(e, 's'), t0 + 60 * MIN)); return { e, t0 }; };
  const done = (e: Engine, id: string) => get<WorkSet>(e, id).done as SetDone;

  it('a wrong number, a forgotten tick, a weight that is not known after all', async () => {
    const { e, t0 } = await finished();
    await andBack(e, fixSet(ctx(e), 'b1', { kg: 82.5 }), () => expect(done(e, 'b1')).toEqual({ kg: 82.5, reps: 8, at: t0 + 10 * MIN }));
    await andBack(e, fixSet(ctx(e), 'b1', { kg: 180, unit: 'lb' }), () => expect(done(e, 'b1')).toMatchObject({ kg: 81.65, entered: { value: 180, unit: 'lb' } }));
    await andBack(e, fixSet(ctx(e), 'b1', { kg: null }), () => expect(done(e, 'b1')).toEqual({ reps: 8, at: t0 + 10 * MIN }));
    await andBack(e, fixSet(ctx(e), 'b3', { kg: 80, reps: 6 }), () => expect(done(e, 'b3')).toEqual({ kg: 80, reps: 6, at: t0 + 20 * MIN }));
    await andBack(e, fixSet(ctx(e), 'b1', { type: 'warmup' }), () => expect(get<WorkSet>(e, 'b1').type).toBe('warmup'));
    expect(fixSet(ctx(e), 'b1', { kg: 80, reps: 8 })).toEqual({ ok: false, why: 'same' });
    expect(fixSet(ctx(e), 'b1', { kg: null, reps: null })).toEqual({ ok: false, why: 'empty', field: 'set' });
    expect(fixSet(ctx(e), 'b1', { reps: 8.5 })).toMatchObject({ field: 'reps' });
  });
  it('nothing made from an old picture of the set is written', async () => {
    const { e } = await at();
    const w = await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-15' }, exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    const old = ctx(e), { slot, sets } = setsOf(old.records, w.id)[0];
    await save(e, fixSet(old, sets[0].id, { kg: 90, reps: 5 }));
    const now = state(e);
    for (const r of [removeSet(old, sets[0].id), markNotDone(old, sets[0].id), removeExerciseFrom(old, slot.id), deleteWorkout(old, w.id)]) expect((await e.commit((r as Extract<Logged, { ok: true }>).action)).status).toBe('failed');
    expect(state(e)).toEqual(now);
  });
  it('a set too few, one too many, one ticked by mistake', async () => {
    const { e } = await finished();
    await andBack(e, addSetTo(ctx(e), 'b', { kg: 60, reps: 15 }), () => expect(setsOf(e.allRecords(), 's')[0].sets.at(-1)!.done).toMatchObject({ kg: 60, reps: 15 }));
    await andBack(e, removeSet(ctx(e), 'b2'), () => expect(setsOf(e.allRecords(), 's')[0].sets.map((x) => x.id)).toEqual(['b1', 'b3']));
    await andBack(e, markNotDone(ctx(e), 'b2'), () => { expect(done(e, 'b2')).toBeUndefined(); expect(get<WorkSet>(e, 'b2').skipped).toBeUndefined(); });
    expect(markNotDone(ctx(e), 'b3')).toEqual({ ok: false, why: 'same' });
    const r = addSetTo(ctx(e), 'b', { reps: 5, key: 'k' });
    await save(e, r); await save(e, r);
    expect(setsOf(e.allRecords(), 's')[0].sets).toHaveLength(4);
  });
  it('another exercise: wrong one, missing one, one too many', async () => {
    const { e } = await finished();
    await andBack(e, correctExercise(ctx(e), 'b', 'incline-db-press'), () => {
      expect(get<Slot>(e, 'b').exerciseId).toBe('incline-db-press');
      expect(done(e, 'b1')).toMatchObject({ kg: 80, reps: 8 });
      expect(get<WorkSet>(e, 'b1').planned).toBeUndefined();
    });
    expect(correctExercise(ctx(e), 'b', 'pull-up')).toEqual({ ok: false, why: 'measure' });
    expect(correctExercise(ctx(e), 'b', 'assisted-dip')).toEqual({ ok: false, why: 'measure' });
    await andBack(e, addExerciseTo(ctx(e), 's', { exerciseId: 'pull-up', sets: [{ reps: 9 }] }), () => expect(setsOf(e.allRecords(), 's').map((g) => g.slot.exerciseId)).toEqual(['bench-press', 'pull-up']));
    await andBack(e, removeExerciseFrom(ctx(e), 'b'), () => { expect(setsOf(e.allRecords(), 's')).toEqual([]); expect(e.all('set')).toEqual([]); });
    const only = await save(e, addExerciseTo(ctx(e), 's', { exerciseId: 'pull-up', sets: [{ reps: 9 }] }));
    await save(e, removeSet(ctx(e), `${only.id}.s0`)); // its only set
    expect(setsOf(e.allRecords(), 's').map((g) => g.slot.exerciseId)).toEqual(['bench-press']);
  });
  it('the wrong day: the clock time, the sets and the length go along', async () => {
    const { e } = await finished();
    await andBack(e, fixWorkout(ctx(e), 's', { when: { day: '2026-12-18' } }), () => {
      const w = get(e, 's');
      expect(w).toMatchObject({ day: '2026-12-18', startedAt: ms('2026-12-18T16:00:00+01:00'), endedAt: ms('2026-12-18T17:00:00+01:00') });
      expect(done(e, 'b1').at).toBe(ms('2026-12-18T16:10:00+01:00'));
      expect(e.allRecords().filter((r) => r.kind === 'set' || r.kind === 'slot').every((r) => r.day === '2026-12-18')).toBe(true);
      expect(w.events.map((x) => x.at)).toEqual([w.startedAt, w.endedAt]);
    });
    // across a clock change it is still 16:00
    await andBack(e, fixWorkout(ctx(e), 's', { when: { day: '2026-10-20' } }), () => expect(get(e, 's').startedAt).toBe(ms('2026-10-20T16:00:00+02:00')));
    expect(fixWorkout(ctx(e), 's', { when: { day: '2026-12-22' } })).toEqual({ ok: false, why: 'future' });
    expect(fixWorkout(ctx(e), 's', { when: { day: '2026-12-21', start: { h: 17, min: 30 } } })).toEqual({ ok: false, why: 'future' });
  });
  it('the start taken away and put back: sets and pauses are where they were', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, pauseSession(get(e, 's'), t0 + 40 * MIN));
    await run(e, resumeSession(get(e, 's'), t0 + 50 * MIN));
    await run(e, finishSession(get(e, 's'), t0 + 60 * MIN));
    const was = get(e, 's'), ticks = () => e.allRecords().flatMap((r) => (r.kind === 'set' && r.done ? [[r.id, r.done.at]] : []));
    const before = ticks();
    const { h, min } = { h: new Date(t0 + 60 * MIN).getUTCHours(), min: 0 };
    await save(e, fixWorkout(ctx(e), 's', { when: { start: null } }));
    expect(trainedSec(get(e, 's'))).toBe(3000);
    await save(e, fixWorkout(ctx(e), 's', { when: { start: { h, min } } }));
    expect(get(e, 's')).toMatchObject({ startedAt: t0, endedAt: was.endedAt, pausedMs: was.pausedMs, events: was.events });
    expect(ticks()).toEqual(before);
  });
  it('logged just after midnight, the length said a moment later: it was the evening before', async () => {
    const night = ms('2026-12-22T00:20:00+01:00'), { e } = await at(night);
    const w = await save(e, logWorkout(ctx(e, night), { name: 'Push', exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    expect(sessionDay(get(e, w.id))).toBe('2026-12-22');
    await andBack(e, fixWorkout(ctx(e, night), w.id, { minutes: 60, when: {} }), () => {
      expect(sessionDay(get(e, w.id))).toBe('2026-12-21');
      expect(trainedSec(get(e, w.id))).toBe(3600);
    });
    const a = await save(e, logActivity(ctx(e, night), { type: 'wrestling' }));
    await andBack(e, fixActivity(ctx(e, night), a.id, { minutes: 90 }), () => expect(get<Activity>(e, a.id)).toMatchObject({ day: '2026-12-21', durationSec: 5400 }));
    await andBack(e, addToActivity(ctx(e, night), a.id, { minutes: 90 }), () => expect(get<Activity>(e, a.id).day).toBe('2026-12-21'));
    await save(e, fixActivity(ctx(e, night), a.id, { minutes: 10 }));
    expect(get<Activity>(e, a.id).day).toBe('2026-12-22');
  });
  it('the same exercise twice in a routine: each block gets its own sets from last time', async () => {
    const { e } = await at();
    await save(e, logWorkout(ctx(e), { name: 'Push', when: { day: '2026-12-15' }, exercises: [{ exerciseId: 'bench-press', sets: [{ kg: 100, reps: 3 }] }, { exerciseId: 'bench-press', sets: [{ kg: 75, reps: 10 }] }] }));
    const d = draftWorkout(e.allRecords(), { exerciseIds: ['bench-press', 'bench-press', 'bench-press'], day: '2026-12-20' });
    expect(d.exercises.map((x) => x.last?.sets.map((s) => s.kg))).toEqual([[100], [75], undefined]);
  });
  it('a warm-up without numbers, ticked by mistake, stays in the workout', async () => {
    const { e } = await at();
    await run(e, startSession({ now: NOW, day: '2026-12-21', name: 'Push', id: 's', slots: [{ id: 'b', exerciseId: 'bench-press', sets: [{ id: 'w', type: 'warmup' }] }] }).ops);
    await run(e, tickSet({ session: get(e, 's'), set: get<WorkSet>(e, 'w'), done: { kg: 20, reps: 10 }, now: NOW + 5 * MIN }));
    await run(e, finishSession(get(e, 's'), NOW + 10 * MIN));
    await andBack(e, markNotDone(ctx(e, NOW + 20 * MIN), 'w'), () => { expect(get<WorkSet>(e, 'w').done).toBeUndefined(); expect(get<WorkSet>(e, 'w').deleted).toBeUndefined(); });
  });
  it('a corrected start leaves the moment it was planned alone', async () => {
    const { e } = await at();
    const plan = ms('2026-12-20T09:00:00+01:00'), t0 = ms('2026-12-20T16:00:00+01:00');
    await run(e, startSession({ now: plan, day: '2026-12-20', name: 'Push', id: 's', planned: true }).ops);
    await run(e, beginPlanned(get(e, 's'), t0, '2026-12-20'));
    await run(e, finishSession(get(e, 's'), t0 + 60 * MIN));
    const { events } = get(e, 's');
    await save(e, fixWorkout(ctx(e), 's', { when: { start: { h: 15, min: 30 } } }));
    expect(get(e, 's').events.map((x) => x.at)).toEqual([plan, t0 - 30 * MIN, t0 + 30 * MIN]);
    await save(e, fixWorkout(ctx(e), 's', { when: { start: null } }));
    await save(e, fixWorkout(ctx(e), 's', { when: { start: { h: 16, min: 0 } } }));
    expect(get(e, 's').events).toEqual(events);
  });
  it('two Finish taps: the second changes nothing', async () => {
    const { e } = await at();
    const t0 = await lifted(e), c = ctx(e, t0 + 60 * MIN);
    const late = finishWorkout(c, 's', { minutes: 5 });
    await save(e, finishWorkout(c, 's'));
    const was = state(e);
    if (!late.ok) throw new Error(late.why);
    expect((await e.commit(late.action)).status).toBe('failed');
    expect(state(e)).toEqual(was);
  });
  it('a pause saved in another tab is not written over by an older Finish', async () => {
    const { e } = await at();
    const t0 = await lifted(e), c = ctx(e, t0 + 60 * MIN);
    await run(e, pauseSession(get(e, 's'), t0 + 25 * MIN));
    await run(e, [{ op: 'update', id: 's', set: { state: 'active', pausedAt: null, pausedMs: 20 * MIN, events: [...get(e, 's').events, { type: 'resume', at: t0 + 45 * MIN }] } }]);
    const old = finishWorkout(c, 's');
    if (!old.ok) throw new Error(old.why);
    expect((await e.commit(old.action)).status).toBe('failed');
    await save(e, finishWorkout(ctx(e, t0 + 60 * MIN), 's'));
    expect(trainedSec(get(e, 's'))).toBe(40 * 60);
  });
  it('the length, the start, the name and the note', async () => {
    const { e, t0 } = await finished();
    await andBack(e, fixWorkout(ctx(e), 's', { minutes: 75 }), () => expect(get(e, 's').endedAt).toBe(t0 + 75 * MIN));
    await andBack(e, fixWorkout(ctx(e), 's', { minutes: null }), () => expect(trainedSec(get(e, 's'))).toBeUndefined());
    await andBack(e, fixWorkout(ctx(e), 's', { when: { start: { h: 15, min: 0 } } }), () => { expect(get(e, 's').startedAt).toBe(t0 - 60 * MIN); expect(trainedSec(get(e, 's'))).toBe(3600); });
    await andBack(e, fixWorkout(ctx(e), 's', { when: { start: null } }), () => {
      expect(get(e, 's')).toMatchObject({ durationSec: 3600, day: '2026-12-20', events: [] });
      expect(get(e, 's').startedAt).toBeUndefined();
      expect(sessionDay(get(e, 's'))).toBe('2026-12-20');
      expect(done(e, 'b1').at).toBe(t0 + 10 * MIN); // he did tick it then
    });
    await andBack(e, fixWorkout(ctx(e), 's', { name: ' Push A ', note: 'felt heavy' }), () => expect(get(e, 's')).toMatchObject({ name: 'Push A', note: 'felt heavy', endedAt: t0 + 60 * MIN }));
    expect(fixWorkout(ctx(e), 's', { name: ' ' })).toMatchObject({ why: 'empty' });
    expect(fixWorkout(ctx(e), 's', {})).toEqual({ ok: false, why: 'same' });
  });
  it('one already saved with the whole night in it', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, finishSession(get(e, 's'), t0 + 930 * MIN));
    expect(trainedSec(get(e, 's'))).toBe(930 * 60);
    await save(e, fixWorkout(ctx(e), 's', { end: 'lastSet' }));
    expect(trainedSec(get(e, 's'))).toBe(1200);
  });
  it('a set remembered later does not keep the night in it', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, finishSession(get(e, 's'), t0 + 930 * MIN));
    await save(e, addSetTo(ctx(e), 'b', { kg: 60, reps: 12 }));
    await save(e, fixWorkout(ctx(e), 's', { end: 'lastSet' }));
    expect(trainedSec(get(e, 's'))).toBe(1200);
  });
  it('nothing ticked before he went home: his remembered sets do not say when he stopped', async () => {
    const { e } = await at();
    const t0 = ms('2026-12-20T16:00:00+01:00');
    await run(e, startSession({ now: t0, day: '2026-12-20', name: 'Push', id: 's' }).ops);
    expect(finishWorkout(ctx(e), 's', { end: 'lastSet' })).toEqual({ ok: false, why: 'empty' });
    await andBack(e, finishWorkout(ctx(e), 's', { minutes: 45 }), () => {
      expect(get(e, 's')).toMatchObject({ state: 'finished', endedAt: t0 + 45 * MIN });
      expect(get(e, 's').events.map((x) => x.type)).toEqual(['start', 'finish']);
    });
    await run(e, finishSession(get(e, 's'), t0 + 930 * MIN));
    await save(e, addExerciseTo(ctx(e), 's', { exerciseId: 'bench-press', sets: bench3 }));
    expect(fixWorkout(ctx(e), 's', { end: 'lastSet' })).toEqual({ ok: false, why: 'empty' });
    await save(e, fixWorkout(ctx(e), 's', { minutes: 55 }));
    expect(trainedSec(get(e, 's'))).toBe(55 * 60);
  });
  it('what is added to a workout planned for another day lands on the day it was done', async () => {
    const { e } = await at();
    await run(e, startSession({ now: ms('2026-12-19T12:00:00+01:00'), day: '2026-12-19', name: 'Push', id: 's', planned: true, slots: [{ id: 'b', exerciseId: 'bench-press', sets: [] }] }).ops);
    await run(e, beginPlanned(get(e, 's'), ms('2026-12-20T16:00:00+01:00'), '2026-12-20'));
    await run(e, finishSession(get(e, 's'), ms('2026-12-20T17:00:00+01:00')));
    const a = await save(e, addSetTo(ctx(e), 'b', { kg: 80, reps: 8 })), b = await save(e, addExerciseTo(ctx(e), 's', { exerciseId: 'pull-up', sets: [] }));
    expect([get<WorkSet>(e, a.id).day, get<Slot>(e, b.id).day]).toEqual(['2026-12-20', '2026-12-20']);
  });
  it('finished while paused, then given its length: the pause is not in it', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, pauseSession(get(e, 's'), t0 + 22 * MIN));
    await run(e, finishSession(get(e, 's'), t0 + 60 * MIN));
    await save(e, fixWorkout(ctx(e), 's', { minutes: 30 }));
    expect(get(e, 's').events.map((x) => x.type)).toEqual(['start', 'finish']);
    expect(trainedSec(get(e, 's'))).toBe(1800);
  });
  it('a move made on an old copy never puts an old number back', async () => {
    const { e } = await finished();
    const move = fixWorkout(ctx(e), 's', { when: { day: '2026-12-18' } });
    await save(e, fixSet(ctx(e), 'b1', { reps: 9 }));
    if (move.ok) await e.commit(move.action).catch(() => undefined);
    expect(done(e, 'b1').reps).toBe(9);
    expect(get(e, 's').day).toBe('2026-12-20');
  });
  it('the length counts training, not the pause inside it', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    const w = get(e, 's');
    await run(e, [{ op: 'update', id: 's', set: { state: 'finished', endedAt: t0 + 60 * MIN, pausedMs: 15 * MIN, rest: null,
      events: [...w.events, { type: 'pause', at: t0 + 25 * MIN }, { type: 'resume', at: t0 + 40 * MIN }, { type: 'finish', at: t0 + 60 * MIN }] } }]);
    expect(fixWorkout(ctx(e), 's', { minutes: 45 })).toEqual({ ok: false, why: 'same' });
    await andBack(e, fixWorkout(ctx(e), 's', { minutes: 60 }), () => { expect(trainedSec(get(e, 's'))).toBe(3600); expect(get(e, 's').endedAt).toBe(t0 + 75 * MIN); });
    await andBack(e, fixWorkout(ctx(e), 's', { minutes: 22 }), () => expect(get(e, 's')).toMatchObject({ endedAt: t0 + 22 * MIN, pausedMs: 0 }));
    // shorter than the last tick: no set is left after the end, so ending at the last set can't make it long again
    await save(e, fixWorkout(ctx(e), 's', { minutes: 15 }));
    expect(done(e, 'b2').at).toBe(t0 + 15 * MIN);
    expect(fixWorkout(ctx(e), 's', { end: 'lastSet' })).toEqual({ ok: false, why: 'same' });
  });
  it('a move that puts a set ahead of now is refused, and everything moves with the workout', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, finishSession(get(e, 's'), t0 + 60 * MIN));
    await save(e, fixWorkout(ctx(e), 's', { minutes: null }));
    expect(fixWorkout(ctx(e), 's', { when: { day: '2026-12-21', start: { h: 17, min: 50 } } })).toEqual({ ok: false, why: 'future' });
    await save(e, fixWorkout(ctx(e), 's', { when: { day: '2026-12-10' } }));
const old = await save(e, logWorkout(ctx(e), { when: { day: '2026-12-15' }, exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    await save(e, fixWorkout(ctx(e), old.id, { when: { day: '2026-12-08' } }));
    expect(e.allRecords().filter((r) => (r.kind === 'set' || r.kind === 'slot') && r.sessionId === old.id).map((r) => r.at)).toEqual(Array(4).fill(ms('2026-12-08T12:00:00+01:00')));
  });
  it('two Finish taps save one finish; two corrections at once never undo each other', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    const [a, b] = [finishWorkout(ctx(e, t0 + 60 * MIN), 's'), finishWorkout(ctx(e, t0 + 61 * MIN), 's')];
    await save(e, a); if (b.ok) await e.commit(b.action);
    expect(get(e, 's').endedAt).toBe(t0 + 60 * MIN);
    const [kg, reps] = [fixSet(ctx(e), 'b1', { kg: 85 }), fixSet(ctx(e), 'b1', { reps: 9 })];
    await save(e, kg); if (reps.ok) await e.commit(reps.action).catch(() => undefined);
    expect(done(e, 'b1')).toMatchObject({ kg: 85, reps: 8 });
  });
  it('a paused one can be finished with the length he says', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, pauseSession(get(e, 's'), t0 + 22 * MIN));
    await save(e, finishWorkout(ctx(e), 's', { minutes: 40 }));
    expect(get(e, 's')).toMatchObject({ state: 'finished', endedAt: t0 + 40 * MIN, pausedMs: 0 });
    for (const k of ['pausedAt', 'rest'] as const) expect(get(e, 's')[k]).toBeUndefined();
    expect(trainedSec(get(e, 's'))).toBe(2400);
  });
  it('one left unfinished was a real workout', async () => {
    const { e } = await at();
    const t0 = await lifted(e);
    await run(e, abandonSession(get(e, 's'), t0 + 800 * MIN));
    await andBack(e, fixWorkout(ctx(e), 's', { finished: true }), () => {
      expect(get(e, 's')).toMatchObject({ state: 'finished', endedAt: t0 + 20 * MIN });
      expect(get(e, 's').events.map((x) => x.type)).toEqual(['start', 'finish']);
      expect(performances(e.allRecords(), 'bench-press')).toHaveLength(1);
    });
  });
  it('gives one logged without a time its time later', async () => {
    const { e } = await at();
    const s = await save(e, logWorkout(ctx(e), { when: { day: '2026-12-15' }, minutes: 50, exercises: [{ exerciseId: 'bench-press', sets: bench3 }] }));
    await save(e, fixWorkout(ctx(e), s.id, { when: { start: { h: 17, min: 0 } } }));
    expect(get(e, s.id)).toMatchObject({ startedAt: ms('2026-12-15T17:00:00+01:00'), endedAt: ms('2026-12-15T17:50:00+01:00') });
    expect(get(e, s.id).durationSec).toBeUndefined();
    expect(e.all('set').every((x) => x.done!.at === ms('2026-12-15T17:50:00+01:00'))).toBe(true);
  });
  it('deletes it whole, and Undo brings it whole', async () => {
    const { e } = await finished();
    await andBack(e, deleteWorkout(ctx(e), 's'), () => expect(e.allRecords().filter((r) => !r.deleted)).toEqual([]));
  });
  it('what was logged without a time or a length survives a backup', async () => {
    const { e } = await at();
    await save(e, logWorkout(ctx(e), { when: { day: '2026-12-15' }, minutes: 50, exercises: [{ exerciseId: 'bench-press', sets: [] }] }));
    await save(e, logActivity(ctx(e), { type: 'wrestling' }));
    await save(e, logMeasurements(ctx(e), { values: { waist: 34 }, unit: 'in', when: { day: '2026-12-15' } }));
    const text = JSON.stringify(await exportBackup(e));
    const { e: other } = await at();
    const plan = await readBackupFile(other, text, { now: NOW, tz: TZ });
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    await bringIn(other, plan);
    expect(state(other)).toEqual(state(e));
  });
  it('a day lists what was logged on it', async () => {
    const { e } = await finished();
    await save(e, logWater(ctx(e), { ml: 500, when: { day: '2026-12-20' } }));
    const d = dayLog(e.allRecords(), '2026-12-20');
    expect([d.workouts.length, d.water.length, d.activities.length, d.weighIns.length]).toEqual([1, 1, 0, 0]);
  });
});
