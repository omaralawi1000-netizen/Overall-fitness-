import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import type { AnyRecord, Plan, Routine, Session, Settings, WorkSet } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import {
  addExercise, blockOf, exerciseInfo, lastTime, moveExercise, newBest, nextSet, performances, performancesByExercise, priorFor, removeExercise, routineFor, routineList,
  startRoutine, suggest, summarize, swapExercise, tally, valuesFor, warmupPlan,
} from '../../src/engine/training';
import { handover } from '../../src/contracts/live';
import { finishSession, setsOf, startSession, tickSet } from '../../src/engine/workout';
import { fresh } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

type Done = [kg: number, reps: number];
const DAY = 86_400_000;

/** A test database with a helper that writes a finished workout of one or more exercises. */
async function gym() {
  const f = await fresh();
  open.push(f.e);
  let n = 0;
  const all = () => f.e.allRecords();
  /** `plannedSets` working sets per exercise; `done` the ones ticked (fewer = cut short). */
  const workout = async (o: { name?: string; routineId?: string; ex: Record<string, Done[]>; plannedSets?: number }) => {
    f.c.tick(2 * DAY);
    const day = new Date(f.c.now()).toISOString().slice(0, 10);
    const slots = Object.entries(o.ex).map(([exerciseId, sets]) => ({ exerciseId, sets: Array.from({ length: Math.max(o.plannedSets ?? 0, sets.length) }, () => ({})) }));
    const { id, ops } = startSession({ now: f.c.now(), day, name: o.name ?? 'Push', routineId: o.routineId, slots, id: `w${n++}` });
    await f.e.commit({ type: 'session.start', label: 'start', ops });
    for (const g of setsOf(all(), id)) {
      const done = o.ex[g.slot.exerciseId];
      for (let i = 0; i < done.length; i++) {
        f.c.tick(60_000);
        await f.e.commit({ type: 'set.tick', label: 'tick', ops: tickSet({ session: f.e.get<'session'>(id)!, set: g.sets[i], done: { kg: done[i][0], reps: done[i][1] }, now: f.c.now() }) });
      }
    }
    await f.e.commit({ type: 'session.finish', label: 'finish', ops: finishSession(f.e.get<'session'>(id)!, f.c.now()) });
    return id;
  };
  const put = (ops: Op[]) => f.e.commit({ type: 't', label: 't', ops });
  return { ...f, all, workout, put };
}

it('groups finished performances by exercise without mixing lifts or counting the current workout', async () => {
  const g = await gym();
  const first = await g.workout({ ex: { 'bench-press': [[70, 8]], squat: [[90, 6]] } });
  const second = await g.workout({ ex: { 'bench-press': [[75, 7]], squat: [] }, plannedSets: 2 });
  const current = await g.workout({ ex: { squat: [[100, 4]] } });
  const history = performancesByExercise(g.all().reverse(), ['squat', 'bench-press', 'squat'], current);
  expect(history.get('bench-press')?.map((p) => p.session.id)).toEqual([second, first]);
  expect(history.get('squat')?.map((p) => p.session.id)).toEqual([first]);
  expect(history.get('squat')?.[0].sets[0].done?.kg).toBe(90);
  expect(performancesByExercise(g.all(), ['squat']).has('bench-press')).toBe(false);
});

const bench = (records: AnyRecord[] = []) => exerciseInfo('bench-press', records);

describe('progression (ported from old Aven suggestProgression)', () => {
  it('set 1 at the top of the range: one weight step on every set, reps back to the bottom', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 12], [80, 10], [80, 9]] } });
    const s = suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 });
    expect(s.kind).toBe('add-weight');
    expect(s.sets).toEqual([{ reps: 8, kg: 82.5 }, { reps: 8, kg: 82.5 }, { reps: 8, kg: 82.5 }]);
  });

  it('dumbbells step 2 kg', async () => {
    const g = await gym();
    await g.workout({ ex: { 'db-bench-press': [[30, 12]] } });
    expect(suggest(exerciseInfo('db-bench-press', []), performances(g.all(), 'db-bench-press'), { min: 8, max: 12 }).sets[0].kg).toBe(32);
  });

  it('otherwise: same weight, one more rep per set, never above the top', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 9], [80, 12], [80, 7]] } });
    const s = suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 });
    expect(s.kind).toBe('add-reps');
    expect(s.sets.map((x) => x.reps)).toEqual([10, 12, 8]);
    expect(s.sets.every((x) => x.kg === 80)).toBe(true);
  });

  it('set 1 under the bottom of the range: hold the weight', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 6], [80, 5]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 }).kind).toBe('hold');
  });

  it('a cut-short workout (under half the sets) is skipped', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 12], [80, 12], [80, 12]] } });
    await g.workout({ ex: { 'bench-press': [[60, 5]] }, plannedSets: 4 });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 }).sets[0]).toEqual({ reps: 8, kg: 82.5 });
  });

  it('the reason has the reps he really did, not the top of the range (OnePlus, 29 Dec: "set 1 hit 10", and it was 12)', async () => {
    const g = await gym(), aim = (id: string) => suggest(exerciseInfo(id, []), performances(g.all(), id), { min: 6, max: 10 });
    await g.workout({ ex: { 'pull-up': [[10, 12], [10, 9]], 'bench-press': [[80, 11], [80, 10]] } });
    expect(aim('pull-up')).toMatchObject({ kind: 'add-weight', sets: [{ reps: 6, kg: 12.5 }, {}], from: { kg: 10, reps: 12 } });
    expect(aim('bench-press')).toMatchObject({ kind: 'add-weight', sets: [{ reps: 6, kg: 82.5 }, {}], from: { kg: 80, reps: 11 } });
  });

  it('says so when it goes by an earlier workout because the last one was cut short', async () => {
    const g = await gym(), aim = (id = 'bench-press') => suggest(exerciseInfo(id, []), performances(g.all(), id), { min: 8, max: 12 });
    await g.workout({ ex: { 'bench-press': [[80, 12], [80, 12], [80, 12]] } });
    expect(aim().cutShort).toBeUndefined();
    await g.workout({ ex: { 'bench-press': [[60, 5]] }, plannedSets: 4 });
    expect(aim()).toMatchObject({ kind: 'add-weight', cutShort: true });
    await g.workout({ ex: { 'bench-press': [[82.5, 8], [82.5, 8], [82.5, 8]] } });
    expect(aim().cutShort).toBeUndefined();
  });

  it('a cut-short workout with a first set heavier and stronger than it was asked for counts: no step back after a best (OnePlus, 24 Dec)', async () => {
    const aim = async (id: string, full: Done[], ...cut: Done[]) => {
      const g = await gym();
      await g.workout({ ex: { [id]: full } });
      for (const set of cut) await g.workout({ ex: { [id]: [set] }, plannedSets: 3 });
      return suggest(exerciseInfo(id, []), performances(g.all(), id), { min: 8, max: 12 });
    };
    const ten: Done[] = [[10, 12], [10, 12], [10, 12]], eighty: Done[] = [[80, 12], [80, 12], [80, 12]];
    expect(await aim('pull-up', ten, [20, 6])).toEqual({ kind: 'add-reps', sets: [{ reps: 7, kg: 20 }] });
    expect(await aim('bench-press', eighty, [90, 8])).toMatchObject({ sets: [{ reps: 9, kg: 90 }] });
    // it still counts when the one after it was cut short too, and weak
    expect(await aim('pull-up', ten, [20, 6], [0, 5])).toEqual({ kind: 'add-reps', sets: [{ reps: 7, kg: 20 }], cutShort: true });
    // a try at a max, a weight that was too much, and what was asked for anyway: the plan stays
    for (const set of [[100, 3], [90, 4], [82.5, 8]] as Done[]) expect(await aim('bench-press', eighty, set)).toMatchObject({ kind: 'add-weight', sets: [{ reps: 8, kg: 82.5 }, {}, {}], cutShort: true });
  });

  it('three workouts without beating set 1 at one weight: a bit more weight, fewer reps', async () => {
    const g = await gym();
    for (const r of [9, 9, 8, 9]) await g.workout({ ex: { 'bench-press': [[80, r]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 }).kind).toBe('push');
  });

  it('set 1 standing still while the later sets grow is not stalled', async () => {
    const g = await gym();
    for (const r of [6, 7, 8, 9]) await g.workout({ ex: { 'bench-press': [[80, 9], [80, r]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 6, max: 12 }).kind).toBe('add-reps');
  });

  it('one more set than usual does not hide a standstill', async () => {
    const g = await gym();
    for (const sets of [2, 2, 2, 3]) await g.workout({ ex: { 'bench-press': Array(sets).fill([80, 9]) } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 6, max: 12 }).kind).toBe('push');
  });

  it('their own weight jump for an exercise is used in place of the standard one', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 12]] } });
    const next = (id: string, kg?: number) => suggest(exerciseInfo(id, kg ? [{ kind: 'settings', id: 'settings', weightSteps: { 'bench-press': kg } } as unknown as Settings] : []), performances(g.all(), 'bench-press'), { min: 8, max: 12 }).sets[0].kg;
    expect(next('bench-press')).toBe(82.5);
    expect(next('bench-press', 1.25)).toBe(81.25);
    expect(next('back-squat', 1.25)).toBe(82.5);
  });

  it('first time: the rep range only', () => {
    expect(suggest(bench(), [], { min: 6, max: 10 })).toEqual({ kind: 'first', sets: [{ repMin: 6, repMax: 10 }] });
  });

  it('bodyweight: one more rep than last time', async () => {
    const g = await gym();
    await g.workout({ ex: { 'pull-up': [[0, 8], [0, 6]] } });
    const s = suggest(exerciseInfo('pull-up', []), performances(g.all(), 'pull-up'), { min: 8, max: 12 });
    expect(s.sets.map((x) => x.reps)).toEqual([9, 7]);
  });
  it('assisted: a newer log with only the reps does not lose the known help (Codex, PR #199)', async () => {
    const g = await gym();
    await g.workout({ ex: { 'assisted-pull-up': [[40, 8]] } });
    const id = await g.workout({ ex: { 'assisted-pull-up': [[40, 9]] } });
    const [set] = setsOf(g.all(), id)[0].sets;
    await g.put([{ op: 'update', id: set.id, set: { done: { reps: 9, at: set.done!.at } } }]);
    expect(suggest(exerciseInfo('assisted-pull-up', []), performances(g.all(), 'assisted-pull-up'), { min: 8, max: 12 }).sets).toEqual([{ reps: 9, kg: 40 }]);
  });
});

describe('always a push, never pulled down by one bad day (Omar, 24 Dec)', () => {
  const aim = async (days: Done[][], range = { min: 8, max: 12 }, id = 'bench-press') => {
    const g = await gym();
    for (const d of days) await g.workout({ ex: { [id]: d } });
    return suggest(exerciseInfo(id, []), performances(g.all(), id), range, g.c.now() + 3 * DAY);
  };
  const s = (kg: number, ...reps: number[]): Done[] => reps.map((r) => [kg, r]);
  const text = (x: Awaited<ReturnType<typeof aim>>) => `${x.kind} ${x.sets.map((p) => `${p.kg ?? '-'}x${p.reps ?? '-'}`).join(' ')}`;

  it.each<[string, Done[][], string]>([
    ['the same as last time still asks one more', [s(80, 10, 9, 8), s(80, 10, 9, 8)], 'add-reps 80x11 80x10 80x9'],
    ['a slightly bad day', [s(80, 9, 9, 8), s(80, 10, 9, 8), s(80, 8, 7, 7)], 'usual 80x11 80x10 80x9'],
    ['only the last set was bad', [s(80, 10, 9, 8), s(80, 10, 9, 5)], 'usual 80x11 80x10 80x9'],
    ['set 1 better, the rest worse: that is a gain', [s(80, 10, 9, 8), s(80, 11, 8, 6)], 'add-reps 80x12 80x9 80x7'],
    ['a really bad day', [s(80, 10, 9, 8), s(80, 10, 9, 8), s(80, 5, 5, 4)], 'again 80x10 80x9 80x8'],
    ['two lower days in a row are the level now', [s(80, 10, 9, 8), s(80, 9, 8, 7), s(80, 8, 8, 7)], 'usual 80x10 80x9 80x8'],
    ['the same lower day twice', [s(80, 10, 9, 8), s(80, 8, 8, 7), s(80, 8, 8, 7)], 'add-reps 80x9 80x9 80x8'],
    ['a bad day right after reaching the top still goes up', [s(80, 12, 11, 10), s(80, 11, 10, 9)], 'add-weight 82.5x8 82.5x8 82.5x8'],
    ['less weight once', [s(80, 10, 9), s(77.5, 10, 9)], 'usual 80x11 80x10'],
    ['less weight twice is their choice', [s(80, 10, 9), s(77.5, 10, 9), s(77.5, 10, 9)], 'add-reps 77.5x11 77.5x10'],
    ['fewer reps at a new, heavier weight are no bad day', [s(80, 11, 11), s(80, 12, 12), s(82.5, 6, 6)], 'hold 82.5x7 82.5x7'],
    ['stuck for four workouts', Array(4).fill(s(80, 10, 9, 8)), 'push 82.5x8 82.5x7 82.5x6'],
    ['stuck, with a bad day last', [...Array(3).fill(s(80, 10, 9, 8)), s(80, 9, 8, 7)], 'push 82.5x8 82.5x7 82.5x6'],
    ['falling is not stuck: no extra weight', [s(80, 11), s(80, 9), s(80, 9), s(80, 9)], 'stalled 80x10'],
    ['stuck under the range: a step lighter, more reps', Array(4).fill(s(82.5, 6, 6)), 'back 80x8 80x8'],
    ['and it does not jump back up after that', [...Array(4).fill(s(82.5, 6, 6)), s(80, 7, 7)], 'hold 80x8 80x8'],
    ['two bad days under the range are no reason to go lighter', [s(82.5, 11), s(82.5, 11), s(82.5, 7), s(82.5, 7)], 'stalled 82.5x8'],
    ['after the push it builds from there', [...Array(4).fill(s(80, 10, 9)), s(82.5, 8, 7)], 'add-reps 82.5x9 82.5x8'],
  ])('%s', async (_, days, want) => { expect(text(await aim(days))).toBe(want); });

  // heavy days and light days in turn (Codex's list, 11): each goes by its own, never by the other
  it.each<[string, Done[][], { min: number; max: number }, string]>([
    ['the light day, after a light one', [s(100, 5), s(75, 10), s(100, 5), s(75, 10)], { min: 8, max: 12 }, 'add-reps 75x11'],
    ['the light day, after a heavy one', [s(75, 10), s(100, 5), s(75, 10), s(100, 5)], { min: 8, max: 12 }, 'add-reps 75x11'],
    ['the heavy day', [s(100, 5), s(75, 10), s(100, 5), s(75, 10)], { min: 3, max: 5 }, 'add-weight 102.5x3'],
    ['both going up on the way', [s(95, 5), s(70, 12), s(97.5, 5), s(72.5, 9), s(100, 4), s(72.5, 10)], { min: 3, max: 5 }, 'add-reps 100x5'],
    ['one routine with a range for both: the other one\'s turn', [s(100, 6), s(75, 11), s(100, 6), s(75, 11)], { min: 5, max: 12 }, 'add-reps 100x7'],
    ['the same reps, only lighter', [s(100, 8), s(80, 8), s(100, 8), s(80, 8)], { min: 6, max: 10 }, 'add-reps 100x9'],
    ['only the third one shows it', [s(75, 10), s(100, 5), s(75, 10)], { min: 8, max: 12 }, 'add-reps 75x11'],
    ['a bad day between good ones is no pattern', [s(100, 8), s(100, 8), s(80, 8), s(100, 8)], { min: 6, max: 10 }, 'add-reps 100x9'],
  ])('heavy and light days in turn: %s', async (_, days, range, want) => { expect(text(await aim(days, range))).toBe(want); });

  it('light dumbbells go up by one kilo, and wait for the reps when that is a big step', async () => {
    expect(text(await aim([s(8, 15, 14)], { min: 12, max: 15 }, 'db-bench-press'))).toBe('add-weight 9x12 9x12');
    expect(text(await aim(Array(4).fill(s(8, 13)), { min: 12, max: 15 }, 'db-bench-press'))).toBe('stalled 8x14');
  });
  it('a heavy squat goes up by five', async () => { expect(text(await aim([s(140, 8, 8)], { min: 5, max: 8 }, 'back-squat'))).toBe('add-weight 145x5 145x5'); });
  it('bodyweight: one bad day is looked past, and it always asks one more', async () => {
    expect(text(await aim([s(0, 10, 8), s(0, 8, 7)], undefined, 'pull-up'))).toBe('usual 0x11 0x9');
    expect(text(await aim(Array(6).fill(s(0, 8, 7)), undefined, 'pull-up'))).toBe('add-reps 0x9 0x8');
  });
  it('added weight on a bodyweight lift goes up at the top of the range, like any other weight', async () => {
    expect(text(await aim([s(10, 12, 10)], undefined, 'pull-up'))).toBe('add-weight 12.5x8 12.5x8');
    expect(text(await aim([s(10, 12, 6)], undefined, 'pull-up'))).toBe('add-reps 10x12 10x7');
    expect(text(await aim([s(10, 12, 10), s(12.5, 8, 7)], undefined, 'pull-up'))).toBe('add-reps 12.5x9 12.5x8');
    expect(text(await aim([s(10, 12, 10), s(10, 11, 9)], undefined, 'pull-up'))).toBe('add-weight 12.5x8 12.5x8');
    // with nothing hung on there is no weight to raise: one more rep, past the top too
    expect(text(await aim([s(0, 12, 12)], undefined, 'pull-up'))).toBe('add-reps 0x13 0x13');
  });
  it('an assisted lift gets less help at the top of the range, by the jump their machine has', async () => {
    expect(text(await aim([s(40, 12, 10)], undefined, 'assisted-pull-up'))).toBe('less-help 37.5x8 37.5x8');
    expect(text(await aim([s(40, 12, 7)], undefined, 'assisted-pull-up'))).toBe('add-reps 40x12 40x8');
    expect(text(await aim([s(40, 12), s(35, 12), s(30, 12)], undefined, 'assisted-pull-up'))).toBe('less-help 25x8');
    expect(text(await aim([s(2, 12)], undefined, 'assisted-pull-up'))).toBe('less-help 0x8');
    expect(text(await aim([s(0, 12)], undefined, 'assisted-pull-up'))).toBe('add-reps 0x13');
  });
  it('a week off changes nothing', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 9]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 }, g.c.now() + 9 * DAY)).toEqual({ kind: 'add-reps', sets: [{ reps: 10, kg: 80 }] });
  });
  it('learns the jump from what they lift: after two of another size, not one', async () => {
    const top = (...kgs: number[]) => kgs.map((kg) => s(kg, 12));
    expect((await aim(top(60, 61.25))).sets[0].kg).toBe(63.75);
    expect((await aim(top(60, 61.25, 62.5))).sets[0].kg).toBe(63.75);
    expect((await aim(top(100, 105, 110))).sets[0].kg).toBe(115);
    // finding the right weight in big leaps teaches nothing
    expect((await aim(top(20, 40, 60))).sets[0].kg).toBe(62.5);
  });
});

describe('starting a routine', () => {
  const routine: Routine = { id: 'r1', kind: 'routine', name: 'Push', v: 1, at: 0, tz: 'UTC', source: 'tap', createdAt: 0, updatedAt: 0, rev: 1,
    items: [{ id: 'i1', exerciseId: 'bench-press', warmupSets: 1, workingSets: 3, repMin: 8, repMax: 12, restSec: 150 }, { id: 'i2', exerciseId: 'pull-up', warmupSets: 0, workingSets: 2, repMin: 6, repMax: 10, restSec: 90 }] };

  it('aims every working set at today\'s suggestion and keeps the warm-up empty', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 12], [80, 11], [80, 10]] } });
    const { id, ops } = startRoutine({ routine, records: g.all(), now: g.c.now(), day: '2026-11-20' });
    await g.put(ops);
    const groups = setsOf(g.all(), id);
    expect(groups.map((x) => [x.slot.exerciseId, x.slot.restSec, x.sets.length])).toEqual([['bench-press', 150, 4], ['pull-up', 90, 2]]);
    expect(groups[0].sets[0]).toMatchObject({ type: 'warmup' });
    expect(groups[0].sets[0].planned).toEqual({ kg: 42.5, reps: 10 });
    expect(groups[0].sets[1].planned).toEqual({ repMin: 8, repMax: 12, reps: 8, kg: 82.5 });
    expect(groups[1].sets[0].planned).toEqual({ repMin: 6, repMax: 10 });
    expect(g.e.get<'session'>(id)).toMatchObject({ name: 'Push', routineId: 'r1', state: 'active' });
  });

  it('takes along the note on an exercise and the pair it belongs to', async () => {
    const g = await gym();
    const [a, b] = routine.items;
    const r: Routine = { ...routine, items: [{ ...a, note: 'Seat 4', supersetGroup: 'A' }, { ...b, supersetGroup: 'A' }, { ...b, id: 'i3', exerciseId: 'barbell-row' }] };
    const { id, ops } = startRoutine({ routine: r, records: g.all(), now: g.c.now(), day: '2026-11-20' });
    await g.put(ops);
    expect(setsOf(g.all(), id).map(({ slot }) => [slot.note, slot.supersetGroup])).toEqual([['Seat 4', 'A'], [undefined, 'A'], [undefined, undefined]]);
  });

  it('added weight on a bodyweight move warms up too; an assisted move never ramps its help down', async () => {
    const g = await gym();
    await g.workout({ ex: { 'pull-up': [[20, 8], [20, 8]] } });
    const r: Routine = { ...routine, items: [{ id: 'i1', exerciseId: 'pull-up', warmupSets: 1, workingSets: 1, repMin: 6, repMax: 10, restSec: 90 }] };
    const { id, ops } = startRoutine({ routine: r, records: g.all(), now: g.c.now(), day: '2026-11-20' });
    await g.put(ops);
    const [grp] = setsOf(g.all(), id);
    expect(grp.sets[0].planned?.kg).toBeGreaterThan(0);
    expect(grp.sets[0].planned!.kg!).toBeLessThan(grp.sets[1].planned!.kg!);
    await g.put(finishSession(g.e.get<'session'>(id)!, g.c.now()));
    await g.workout({ ex: { 'assisted-pull-up': [[40, 8]] } });
    const a = startRoutine({ routine: { ...r, items: [{ ...r.items[0], exerciseId: 'assisted-pull-up' }] }, records: g.all(), now: g.c.now(), day: '2026-11-21' });
    await g.put(a.ops);
    expect(setsOf(g.all(), a.id)[0].sets[0].planned).toBeUndefined();
  });

  it('the routine list puts the most recently done first and leaves the Coach\'s one-offs out', async () => {
    const g = await gym();
    const mk = (id: string, name: string, oneOff?: string): Op => ({ op: 'create', record: { id, kind: 'routine', name, items: [], ...(oneOff ? { oneOff } : {}) } as NewRecord });
    await g.put([mk('a', 'Arms'), mk('b', 'Back'), mk('c', 'Coach day', '2026-11-30')]);
    await g.workout({ routineId: 'b', ex: { 'pull-up': [[0, 5]] } });
    expect(routineList(g.all()).map((r) => r.id)).toEqual(['b', 'a']);
  });
});

describe("today's routine from the plan", () => {
  const base = (p: Partial<Plan>): AnyRecord[] => [
    ...['push', 'pull', 'legs'].map((id) => ({ id, kind: 'routine', name: id, items: [] }) as unknown as Routine),
    { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {}, ...p } as unknown as Plan,
  ];
  it('weekly: the weekday\'s routine (2026-12-07 is a Monday)', () => {
    expect(routineFor(base({ weekly: { 1: 'push', 2: 'pull' } }), '2026-12-07')?.id).toBe('push');
    expect(routineFor(base({ weekly: { 1: 'push' } }), '2026-12-08')).toBeNull();
  });
  it('a moved day wins, a cleared day is a rest day', () => {
    expect(routineFor(base({ weekly: { 1: 'push' }, overrides: [{ date: '2026-12-07', routineId: 'legs' }] }), '2026-12-07')?.id).toBe('legs');
    expect(routineFor(base({ weekly: { 1: 'push' }, cleared: ['2026-12-07'] }), '2026-12-07')).toBeNull();
  });
  it('rotation: the one the pointer is on; a deleted routine drops out', () => {
    expect(routineFor(base({ mode: 'rotation', rotation: { order: ['push', 'gone', 'legs'], pointer: 1, perWeek: 3 } }), '2026-12-07')?.id).toBe('legs');
  });
});

describe('new bests while lifting', () => {
  it('heavier than ever is a best; the first time an exercise is done is not', () => {
    expect(newBest('weightReps', { kg: 85, reps: 5 }, [{ kg: 80, reps: 8 }])).toEqual({ kind: 'kg', kg: 85, reps: 5 });
    expect(newBest('weightReps', { kg: 85, reps: 5 }, [])).toBeNull();
  });
  it('more reps than ever at this weight or heavier', () => {
    expect(newBest('weightReps', { kg: 80, reps: 9 }, [{ kg: 80, reps: 8 }, { kg: 70, reps: 12 }])).toEqual({ kind: 'reps', kg: 80, reps: 9 });
    expect(newBest('weightReps', { kg: 80, reps: 8 }, [{ kg: 85, reps: 8 }])).toBeNull();
  });
  it('assisted: more reps than ever; duration: longer than ever', () => {
    expect(newBest('assisted', { kg: 20, reps: 10 }, [{ kg: 30, reps: 8 }])?.kind).toBe('reps');
    expect(newBest('duration', { durationSec: 70 }, [{ durationSec: 60 }])).toEqual({ kind: 'duration', durationSec: 70 });
  });
  it("today's earlier sets count, the set itself and the workout in progress do not count as history", async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 8]] } });
    const { id, ops } = startSession({ now: g.c.now(), day: '2026-11-20', name: 'Push', slots: [{ exerciseId: 'bench-press', sets: [{}, {}] }] });
    await g.put(ops);
    const [grp] = setsOf(g.all(), id);
    await g.put(tickSet({ session: g.e.get<'session'>(id)!, set: grp.sets[0], done: { kg: 85, reps: 5 }, now: g.c.now() }));
    const fresh2 = setsOf(g.all(), id)[0];
    const prior = priorFor(g.all(), g.e.get<'session'>(id)!, fresh2.slot, fresh2.sets[1]);
    expect(prior).toEqual([{ kg: 80, reps: 8, at: expect.any(Number) }, { kg: 85, reps: 5, at: expect.any(Number) }]);
    expect(lastTime(g.all(), 'bench-press', id).map((d) => [d.kg, d.reps])).toEqual([[80, 8]]);
  });
});

describe('changing the workout', () => {
  async function live(g: Awaited<ReturnType<typeof gym>>) {
    const { id, ops } = startSession({ now: g.c.now(), day: '2026-11-20', name: 'Push', slots: [
      { exerciseId: 'bench-press', restSec: 120, sets: [{ planned: { kg: 80, reps: 8 } }, { planned: { kg: 80, reps: 8 } }, { planned: { kg: 80, reps: 8 } }] },
      { exerciseId: 'pull-up', sets: [{}, {}] },
    ] });
    await g.put(ops);
    return { id, s: () => g.e.get<'session'>(id)!, groups: () => setsOf(g.all(), id) };
  }

  it('swap before any set is ticked: the same slot, new targets for the new exercise', async () => {
    const g = await gym();
    await g.workout({ ex: { 'db-bench-press': [[30, 12]] } });
    const w = await live(g);
    await g.put(swapExercise({ session: w.s(), records: g.all(), slot: w.groups()[0].slot, exerciseId: 'db-bench-press' }));
    const [first] = w.groups();
    expect(first.slot.exerciseId).toBe('db-bench-press');
    expect(first.sets.map((x) => x.planned)).toEqual(Array(3).fill({ repMin: 8, repMax: 12, reps: 8, kg: 32 }));
  });

  it('swap after a tick: the ticked set stays with the old exercise, the rest move to the new one right after it', async () => {
    const g = await gym();
    const w = await live(g);
    await g.put(tickSet({ session: w.s(), set: w.groups()[0].sets[0], done: { kg: 80, reps: 8 }, now: g.c.now(), restSec: 120 }));
    const r = await g.put(swapExercise({ session: w.s(), records: g.all(), slot: w.groups()[0].slot, exerciseId: 'incline-db-press' }));
    const groups = w.groups();
    expect(groups.map((x) => [x.slot.exerciseId, x.sets.length, x.sets.filter((s) => s.done).length])).toEqual([['bench-press', 1, 1], ['incline-db-press', 2, 0], ['pull-up', 2, 0]]);
    expect(groups.map((x) => x.slot.order)).toEqual([0, 1, 2]);
    // one Undo puts it all back
    await g.e.undo(r.action!.id);
    expect(w.groups().map((x) => [x.slot.exerciseId, x.sets.length])).toEqual([['bench-press', 3], ['pull-up', 2]]);
  });

  it('a swap between exercises of another kind starts with the new one\'s own reps, not the old one\'s hidden ones (Codex\'s list, 12)', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 9]] } });
    const { id, ops } = startSession({ now: g.c.now(), day: '2026-11-20', name: 'Core', slots: [
      { id: 'a', exerciseId: 'plank', sets: [{ planned: { repMin: 1, repMax: 1, durationSec: 45 } }] }, { id: 'b', exerciseId: 'barbell-row', sets: [{ planned: { repMin: 4, repMax: 6 } }] }] });
    await g.put(ops);
    const swap = (slot: number, exerciseId: string) => g.put(swapExercise({ session: g.e.get<'session'>(id)!, records: g.all(), slot: setsOf(g.all(), id)[slot].slot, exerciseId }));
    await swap(0, 'bench-press');
    expect(setsOf(g.all(), id)[0].sets[0].planned).toEqual({ repMin: 8, repMax: 12, kg: 80, reps: 10 });
    // the same kind keeps the range the routine asked for
    await swap(1, 'db-row');
    expect(setsOf(g.all(), id)[1].sets[0].planned).toMatchObject({ repMin: 4, repMax: 6 });
  });

  it('a set with no rest after it stops the last set\'s timer instead of leaving it counting', async () => {
    const g = await gym();
    const w = await live(g);
    await g.put(tickSet({ session: w.s(), set: w.groups()[0].sets[0], done: { kg: 80, reps: 8 }, now: g.c.now(), restSec: 120 }));
    expect(w.s().rest).toBeDefined();
    await g.put(tickSet({ session: w.s(), set: w.groups()[0].sets[1], done: { kg: 80, reps: 8 }, now: g.c.now(), restSec: 0 }));
    expect(w.s().rest).toBeUndefined();
  });

  it('add an exercise at the end with as many sets as last time', async () => {
    const g = await gym();
    await g.workout({ ex: { 'deadlift': [[140, 5], [140, 5]] } });
    const w = await live(g);
    await g.put(addExercise({ session: w.s(), records: g.all(), exerciseId: 'deadlift' }));
    const last = w.groups().at(-1)!;
    expect(last.slot).toMatchObject({ exerciseId: 'deadlift', order: 2 });
    expect(last.sets.map((s) => s.planned)).toEqual([{ repMin: 8, repMax: 12, reps: 6, kg: 140 }, { repMin: 8, repMax: 12, reps: 6, kg: 140 }]);
  });

  it('remove an exercise: its sets go too, a rest it started stops, and Undo brings it all back', async () => {
    const g = await gym();
    const w = await live(g);
    await g.put(tickSet({ session: w.s(), set: w.groups()[0].sets[0], done: { kg: 80, reps: 8 }, now: g.c.now(), restSec: 120 }));
    expect(w.s().rest).toBeDefined();
    const r = await g.put(removeExercise({ session: w.s(), records: g.all(), slot: w.groups()[0].slot }));
    expect(w.groups().map((x) => x.slot.exerciseId)).toEqual(['pull-up']);
    expect(w.s().rest).toBeUndefined();
    await g.e.undo(r.action!.id);
    expect(w.groups()[0].sets[0].done).toMatchObject({ kg: 80 });
    expect(w.s().rest).toBeDefined();
  });

  it('move an exercise up and down; the ends stay put', async () => {
    const g = await gym();
    const w = await live(g);
    await g.put(moveExercise({ session: w.s(), records: g.all(), slot: w.groups()[1].slot, by: -1 }));
    expect(w.groups().map((x) => x.slot.exerciseId)).toEqual(['pull-up', 'bench-press']);
    expect(moveExercise({ session: w.s(), records: g.all(), slot: w.groups()[0].slot, by: -1 })).toEqual([]);
  });

  it('the next set and the tally follow the ticks; a skipped set is passed over', async () => {
    const g = await gym();
    const w = await live(g);
    expect(nextSet(g.all(), w.id)?.set.id).toBe(w.groups()[0].sets[0].id);
    await g.put(tickSet({ session: w.s(), set: w.groups()[0].sets[0], done: { kg: 80, reps: 8 }, now: g.c.now() }));
    await g.put([{ op: 'update', id: w.groups()[0].sets[1].id, set: { skipped: true } }]);
    expect(nextSet(g.all(), w.id)).toMatchObject({ index: 2, set: { id: w.groups()[0].sets[2].id } });
    expect(tally(g.all(), w.id)).toEqual({ done: 1, total: 4, volumeKg: 640 });
  });

  it('a set left behind is passed over: next is the first open set after the last one done', async () => {
    const g = await gym();
    const w = await live(g);
    const [a, b] = w.groups();
    await g.put(tickSet({ session: w.s(), set: a.sets[1], done: { kg: 80, reps: 8 }, now: g.c.now() }));
    expect(nextSet(g.all(), w.id)?.set.id).toBe(a.sets[2].id);
    for (const set of a.sets.slice(2)) await g.put(tickSet({ session: w.s(), set, done: { kg: 80, reps: 8 }, now: g.c.now() }));
    expect(nextSet(g.all(), w.id)?.set.id).toBe(b.sets[0].id);
    for (const set of b.sets) await g.put(tickSet({ session: w.s(), set, done: { reps: 8 }, now: g.c.now() }));
    expect(nextSet(g.all(), w.id)?.set.id).toBe(a.sets[0].id);
  });

  it('going back to tick an earlier set carries on from there (last by time, not by place)', async () => {
    const g = await gym();
    const w = await live(g);
    const [a] = w.groups();
    await g.put(tickSet({ session: w.s(), set: a.sets[2], done: { kg: 80, reps: 8 }, now: g.c.now() }));
    g.c.tick(60_000);
    await g.put(tickSet({ session: w.s(), set: a.sets[0], done: { kg: 80, reps: 8 }, now: g.c.now() }));
    expect(nextSet(g.all(), w.id)?.set.id).toBe(a.sets[1].id);
  });
});

describe('warm-ups climb to the working weight', () => {
  it('half for 10, then heavier and shorter, in 2.5 kg steps; nothing without a weight', () => {
    expect([0, 1, 2].map((i) => warmupPlan(100, i, 3))).toEqual([{ kg: 50, reps: 10 }, { kg: 65, reps: 7 }, { kg: 80, reps: 4 }]);
    expect(warmupPlan(60, 0, 1)).toEqual({ kg: 30, reps: 10 });
    expect(warmupPlan(undefined, 0, 2)).toBeUndefined();
  });
});

describe('what a tick logs when nothing is typed', () => {
  const set = (planned?: WorkSet['planned']) => ({ planned } as WorkSet);
  it('typed, else the plan, else last time', () => {
    expect(valuesFor(set({ kg: 80, reps: 8 }), { kg: 75, reps: 10 }, { reps: 6 })).toEqual({ kg: 80, reps: 6 });
    expect(valuesFor(set(), { kg: 75, reps: 10 })).toEqual({ kg: 75, reps: 10 });
  });
  it('a first-time rep range logs its bottom, never last time\'s reps', () => {
    expect(valuesFor(set({ repMin: 6, repMax: 10 }), undefined, { kg: 40 })).toEqual({ kg: 40, reps: 6 });
  });
});

describe('the same exercise twice in one workout (Codex\'s list, 13)', () => {
  it('first goes by first and second by second: the targets, and what is shown as last time', async () => {
    const g = await gym();
    const two = (id: string) => startSession({ now: g.c.now(), day: '2026-11-20', name: 'Push', routineId: 'r', id, slots: [
      { id: `${id}a`, exerciseId: 'bench-press', sets: [{}] }, { id: `${id}b`, exerciseId: 'bench-press', sets: [{}] }] });
    const play = async (id: string, a: Done | null, b: Done | null) => {
      await g.put(two(id).ops);
      for (const [i, d] of [a, b].entries()) if (d) await g.put(tickSet({ session: g.e.get<'session'>(id)!, set: setsOf(g.all(), id)[i].sets[0], done: { kg: d[0], reps: d[1] }, now: g.c.now() }));
      await g.put(finishSession(g.e.get<'session'>(id)!, g.c.now()));
      g.c.tick(2 * DAY);
    };
    await play('one', [70, 10], [80, 8]);
    const item = { exerciseId: 'bench-press', warmupSets: 0, workingSets: 1, repMin: 8, repMax: 12 };
    const routine = { kind: 'routine', id: 'r', at: 0, name: 'Push', items: [{ id: 'i1', ...item }, { id: 'i2', ...item }] } as unknown as Routine;
    const aims = () => startRoutine({ routine, records: g.all(), now: g.c.now(), day: '2026-11-25' }).ops.flatMap((o) => (o.op === 'create' && o.record.kind === 'set' ? [(o.record as WorkSet).planned] : []));
    expect(aims()).toMatchObject([{ kg: 70, reps: 11 }, { kg: 80, reps: 9 }]);
    // the first block left out one day doesn't turn the second into the first
    await play('two', null, [80, 9]);
    expect(aims()).toMatchObject([{ kg: 70, reps: 11 }, { kg: 80, reps: 10 }]);
    // on the screen, on the lock screen and in what a tick logs
    expect(lastTime(g.all(), 'bench-press', undefined, 0)).toMatchObject([{ kg: 70, reps: 10 }]);
    expect(lastTime(g.all(), 'bench-press', undefined, 1)).toMatchObject([{ kg: 80, reps: 9 }]);
    await g.put(two('now').ops);
    expect(setsOf(g.all(), 'now').map(({ slot }) => blockOf(g.all(), slot))).toEqual([0, 1]);
    expect(handover(g.all(), g.e.get<'session'>('now')!, 'en').params.sets.map((x) => x.plan)).toEqual([{ kg: 70, reps: 10 }, { kg: 80, reps: 9 }]);
    // never done twice before: both go by the one there is
    expect(lastTime(g.all().filter((r) => r.id !== 'oneb' && r.id !== 'twob'), 'bench-press', undefined, 1)).toMatchObject([{ kg: 70, reps: 10 }]);
  });
});

describe('the summary', () => {
  it('the help of an assisted lift is not weight lifted, and less help is the better set (Codex\'s list, 14)', async () => {
    const g = await gym();
    const id = await g.workout({ ex: { 'assisted-pull-up': [[40, 8], [20, 8]], 'bench-press': [[80, 5]] } });
    expect(tally(g.all(), id)).toEqual({ done: 3, total: 3, volumeKg: 400 });
    expect(summarize(g.all(), id, 0)).toMatchObject({ volumeKg: 400, exercises: [{ exerciseId: 'assisted-pull-up', best: { kg: 20, reps: 8 } }, { exerciseId: 'bench-press' }] });
  });

  it('two blocks of one lift with a record each: the best of them is the one it says (Codex\'s list, 15)', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[80, 5]] } });
    g.c.tick(DAY);
    await g.put(startSession({ now: g.c.now(), day: '2026-11-20', name: 'Push', id: 'x', slots: [{ exerciseId: 'bench-press', sets: [{}] }, { exerciseId: 'bench-press', sets: [{}] }] }).ops);
    for (const [i, kg] of [82.5, 85].entries()) await g.put(tickSet({ session: g.e.get<'session'>('x')!, set: setsOf(g.all(), 'x')[i].sets[0], done: { kg, reps: 5 }, now: g.c.now() }));
    await g.put(finishSession(g.e.get<'session'>('x')!, g.c.now()));
    const top = setsOf(g.all(), 'x')[1].sets[0].id;
    expect(summarize(g.all(), 'x', 0).records).toEqual([{ exerciseId: 'bench-press', kind: 'kg', value: 85, previous: 80, setId: top }]);
  });

  it('a heavier lift than ever leads; first-time exercises set a starting point only', async () => {
    const g = await gym();
    await g.workout({ routineId: 'r', ex: { 'bench-press': [[80, 8]] } });
    const id = await g.workout({ routineId: 'r', ex: { 'bench-press': [[85, 5], [80, 8]], 'pull-up': [[0, 10]] } });
    const s = summarize(g.all(), id, 3_600_000);
    expect(s.records).toEqual([{ exerciseId: 'bench-press', kind: 'kg', value: 85, previous: 80, setId: expect.any(String) }]);
    expect(s.headline).toEqual({ key: 'record', exerciseId: 'bench-press', kind: 'kg' });
    expect(s).toMatchObject({ sets: 3, volumeKg: 85 * 5 + 640, durationMs: 3_600_000 });
    expect(s.exercises.map((x) => [x.exerciseId, x.sets])).toEqual([['bench-press', 2], ['pull-up', 1]]);
    expect(s.vsLast).toEqual({ volumeKg: 640, sets: 1 });
  });

  it('most reps of a pull-up says the extra weight on that set, and on the one it beat (OnePlus, 24 Dec)', async () => {
    const g = await gym();
    await g.workout({ ex: { 'pull-up': [[10, 11], [0, 9]] } });
    const id = await g.workout({ ex: { 'pull-up': [[0, 12], [10, 12]] } });
    const s = summarize(g.all(), id, 0);
    expect(s.records).toMatchObject([{ kind: 'reps', value: 12, kg: 10, previous: 11, previousKg: 10 }]);
    expect(s.exercises).toMatchObject([{ logType: 'bodyweightReps', best: { kg: 10, reps: 12 } }]);
    const plain = await g.workout({ ex: { 'pull-up': [[0, 13]] } });
    expect(summarize(g.all(), plain, 0).records[0]).toEqual({ exerciseId: 'pull-up', kind: 'reps', value: 13, previous: 12, previousKg: 10, setId: expect.any(String) });
  });

  it('extra weight: heavier than ever is a best on its own, and so is the most reps with that weight', async () => {
    const g = await gym(), recs = async (sets: Done[]) => { const id = await g.workout({ ex: { 'pull-up': sets } }); return summarize(g.all(), id, 0).records; };
    expect(await recs([[0, 10]])).toEqual([]);
    expect(await recs([[5, 8]])).toMatchObject([{ kind: 'kg', value: 5, previous: 0 }]); // the first extra weight ever
    expect(await recs([[10, 6], [0, 12]])).toMatchObject([{ kind: 'kg', value: 10, previous: 5 }, { kind: 'reps', value: 12, previous: 10 }]);
    expect(await recs([[10, 8]])).toEqual([{ exerciseId: 'pull-up', kind: 'reps', value: 8, previous: 6, kg: 10, previousKg: 10, atWeight: true, setId: expect.any(String) }]);
    expect(await recs([[12.5, 13]])).toMatchObject([{ kind: 'kg', value: 12.5, previous: 10 }]); // one set, one card
    expect(await recs([[10, 13], [0, 13]])).toEqual([]);
  });

  it('a weight: more reps than ever with it is a best when nothing heavier or stronger fell', async () => {
    const g = await gym(), recs = async (sets: Done[]) => { const id = await g.workout({ ex: { 'bench-press': sets } }); return summarize(g.all(), id, 0).records; };
    await recs([[100, 5], [60, 15], [50, 20]]);
    expect(await recs([[60, 17]])).toEqual([{ exerciseId: 'bench-press', kind: 'reps', value: 17, previous: 15, kg: 60, previousKg: 60, atWeight: true, setId: expect.any(String) }]);
    expect(await recs([[95, 9]])).toMatchObject([{ kind: 'e1rm', kg: 95, reps: 9 }]);
    expect(await recs([[60, 12]])).toEqual([]); // 60 kg went 17 times before
  });

  it('empty workouts share a name, not lifts: only one with mostly the same lifts is compared (OnePlus, 24 Dec)', async () => {
    const g = await gym(), vs = async (o: Parameters<typeof g.workout>[0]) => { const id = await g.workout(o); return summarize(g.all(), id, 0).vsLast; };
    await g.workout({ name: 'Workout', ex: { 'bench-press': [[80, 8]], 'db-bench-press': [[30, 8]] } });
    await g.workout({ name: 'Workout', ex: { 'back-squat': [[100, 8], [100, 8]] } });
    const pull = await g.workout({ name: 'Workout', ex: { 'pull-up': [[50, 10], [50, 10], [50, 10], [50, 10]] } });
    expect(summarize(g.all(), pull, 0)).toMatchObject({ vsLast: undefined, headline: { key: 'nth', n: 3 } });
    const press = await g.workout({ name: 'Workout', ex: { 'bench-press': [[80, 8], [75, 8]], 'back-extension': [[0, 8]] } });
    expect(summarize(g.all(), press, 0)).toMatchObject({ vsLast: { volumeKg: 80 * 8 + 30 * 8, sets: 2 }, headline: { key: 'more' } });
    // one lift of three is not the same workout; in a routine it is
    const far = { 'bench-press': [[80, 8]], 'back-squat': [[100, 5]], 'barbell-row': [[60, 5]] } as Record<string, Done[]>;
    expect(await vs({ name: 'Other', ex: { 'pull-up': [[0, 8]] } })).toBeUndefined();
    await g.workout({ routineId: 'r', ex: { 'bench-press': [[80, 8]] } });
    expect(await vs({ routineId: 'r', ex: far })).toEqual({ volumeKg: 640, sets: 1 });
    await g.workout({ routineId: 'q', ex: { 'pull-up': [[0, 8]] } });
    expect(await vs({ routineId: 'q', ex: far })).toBeUndefined();
  });

  it('no record: the very first one, more than last time, else the n-th workout this month', async () => {
    const g = await gym();
    const one = await g.workout({ routineId: 'r', ex: { 'bench-press': [[80, 8]] } });
    expect(summarize(g.all(), one, 0).headline).toEqual({ key: 'nth', n: 1, first: true });
    const id = await g.workout({ routineId: 'r', ex: { 'bench-press': [[80, 8], [80, 8]] } });
    expect(summarize(g.all(), id, 0).headline).toEqual({ key: 'more', moreKg: 640 });
    const other = await g.workout({ name: 'Legs', ex: { 'bench-press': [[60, 5]] } });
    expect(summarize(g.all(), other, 0).headline).toEqual({ key: 'nth', n: 3 });
  });

  it('an unfinished workout is never history', async () => {
    const g = await gym();
    const { ops } = startSession({ now: g.c.now(), day: '2026-11-20', name: 'Push', slots: [{ exerciseId: 'bench-press', sets: [{}] }] });
    await g.put(ops);
    const s = g.all().find((r): r is Session => r.kind === 'session')!;
    const [grp] = setsOf(g.all(), s.id);
    await g.put(tickSet({ session: s, set: grp.sets[0], done: { kg: 100, reps: 5 }, now: g.c.now() }));
    expect(performances(g.all(), 'bench-press')).toEqual([]);
  });
});

describe('a light week, a bad day and weeks away', () => {
  const range = { min: 5, max: 8 };
  const after = async (last: Record<string, Done[]>[], o: { away?: number } = {}) => {
    const g = await gym();
    for (let i = 0; i < 3; i++) await g.workout({ ex: { 'bench-press': [[100, 6 + i], [100, 6]] } });
    for (const ex of last) await g.workout({ ex });
    return suggest(bench(), performances(g.all(), 'bench-press'), range, g.c.now() + (o.away ?? 2) * DAY);
  };
  const light = { 'bench-press': [[60, 5], [60, 5]] as Done[] };

  it('goes back to the weight from before a light week or one bad day', async () => {
    for (const last of [[light], [light, light], [{ 'bench-press': [[90, 4], [90, 3]] as Done[] }]]) {
      expect(await after(last)).toEqual({ kind: 'again', sets: [{ reps: 8, kg: 100 }, { reps: 6, kg: 100 }] });
    }
  });

  it('a lower weight kept up for more than a week is the weight now', async () => {
    const s = await after([light, light, light, light, light, light]);
    // six times the same: the push starts from 60, not from the 100 before it
    expect(s).toEqual({ kind: 'push', sets: [{ reps: 3, kg: 62.5 }, { reps: 3, kg: 62.5 }] });
  });

  it('eases in 10 % lighter after three weeks away and 20 % after eight, then builds from there', async () => {
    expect(await after([], { away: 35 })).toEqual({ kind: 'ease', sets: [{ reps: 8, kg: 90 }, { reps: 6, kg: 90 }] });
    expect(await after([], { away: 60 })).toMatchObject({ kind: 'ease', sets: [{ kg: 80 }, { kg: 80 }] });
    expect((await after([], { away: 20 })).kind).toBe('add-weight');
    const g = await gym();
    for (let i = 0; i < 3; i++) await g.workout({ ex: { 'bench-press': [[100, 6]] } });
    g.c.tick(35 * DAY);
    await g.workout({ ex: { 'bench-press': [[90, 6]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), range, g.c.now() + 3 * DAY)).toEqual({ kind: 'add-reps', sets: [{ reps: 7, kg: 90 }] });
  });

  it('a workout cut short yesterday is no time away', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[100, 6], [100, 6]] } });
    g.c.tick(28 * DAY);
    await g.workout({ ex: { 'bench-press': [[100, 6]] } });
    const past = performances(g.all(), 'bench-press').map((p, i) => (i ? p : { ...p, sets: [...p.sets, ...[1, 2].map((n) => ({ ...p.sets[0], id: `open${n}`, done: undefined }))] }));
    expect(suggest(bench(), past, range, g.c.now() + DAY).kind).toBe('add-reps');
  });

  it('the weight goes up only when no set fell out of the range', async () => {
    const g = await gym();
    await g.workout({ ex: { 'bench-press': [[60, 12], [60, 8], [60, 6]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 })).toEqual({ kind: 'add-reps', sets: [{ reps: 12, kg: 60 }, { reps: 9, kg: 60 }, { reps: 7, kg: 60 }] });
  });

  it('heavy and higher-rep days in turn are not a dip, and pull-ups ease in with the same reps', async () => {
    const g = await gym();
    for (const s of [[100, 5], [80, 10], [100, 5], [80, 10]] as Done[]) await g.workout({ ex: { 'bench-press': [s], 'pull-up': [[0, 8]] } });
    expect(suggest(bench(), performances(g.all(), 'bench-press'), { min: 8, max: 12 }, g.c.now()).kind).toBe('add-reps');
    expect(suggest(exerciseInfo('pull-up', []), performances(g.all(), 'pull-up'), range, g.c.now() + 30 * DAY)).toEqual({ kind: 'ease', sets: [{ reps: 8, kg: 0 }] });
  });
});
