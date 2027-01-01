// What Codex found on 29 Dec 2026 when it played the data and the numbers from outside, each one checked and put right.
import { describe, expect, it } from 'vitest';
import { ReferenceCore } from '../../src/contracts/journal';
import { handover } from '../../src/contracts/live';
import { backupText, exportBackup, restore, WATCH_GONE } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import { dryRun, mapOld, runImport } from '../../src/engine/importOld';
import { logSleep } from '../../src/engine/log';
import { logActivity } from '../../src/engine/logActivity';
import type { AnyRecord, FoodLog } from '../../src/engine/model';
import { trainReminders } from '../../src/engine/reminder';
import { addDays } from '../../src/engine/time';
import { summarize, tally } from '../../src/engine/training';
import { startSession } from '../../src/engine/workout';
import { addRecipe, itemFood } from '../../src/food/items';
import { foodRecord } from '../../src/food/log';
import { planWatch, watchAction, type WatchRead } from '../../src/health/watch';
import { homeOf } from '../../src/home/home';
import { readDay } from '../../src/home/today';
import { toldOf, type TrendTold } from '../../src/home/told';
import { pressOf } from '../../src/home/small';
import { planned } from '../../src/progress/planned';
import { readTraining } from '../../src/progress/read';
import { diskFull, fresh, TZ } from './helpers';

const DAY = '2026-11-02';
const bench = (now: number, sets: { kg: number; reps: number }[]) =>
  startSession({ now, day: DAY, name: 'Push', slots: [{ exerciseId: 'bench-press', sets: sets.map((planned, i) => ({ id: `s${i + 1}`, planned })) }] });

describe('a restore on a full phone', () => {
  it('hides none of his watch runs when it failed, and does once it is in', async () => {
    const { e } = await fresh(), { e: phone } = await fresh();
    await runImport(e, await dryRun(e, mapOld({ hcGone: ['w1'], steps: [{ date: DAY, count: 1200 }] }, e.moment()), { revive: true }));
    expect(await e.meta(WATCH_GONE)).toEqual(['w1']);
    const file = await exportBackup(e), roomAgain = await diskFull((s) => s === 'snapshots');
    expect((await restore(phone, file, 'merge')).status).toBe('failed');
    expect(await phone.meta(WATCH_GONE)).toBeUndefined();
    roomAgain();
    expect((await restore(phone, file, 'merge')).status).toBe('saved');
    expect(await phone.meta(WATCH_GONE)).toEqual(['w1']);
    e.close(); phone.close();
  });

  it('the same for old Aven, and one with nothing new still brings the list', async () => {
    const { e } = await fresh(), old = (hcGone: string[]) => mapOld({ hcGone, steps: [{ date: DAY, count: 1200 }] }, e.moment());
    const roomAgain = await diskFull((s) => s === 'snapshots');
    expect((await runImport(e, await dryRun(e, old(['w1']), { revive: true }))).status).toBe('failed');
    expect(await e.meta(WATCH_GONE)).toBeUndefined();
    roomAgain();
    expect((await runImport(e, await dryRun(e, old(['w1']), { revive: true }))).status).toBe('saved');
    expect((await runImport(e, await dryRun(e, old(['w1', 'w2']), { revive: true }))).status).toBe('noop');
    expect(await e.meta(WATCH_GONE)).toEqual(['w1', 'w2']);
    e.close();
  });

  it('says so when a set of the workout did not go in, and the same file finishes it', async () => {
    const { e, c } = await fresh(), { e: phone } = await fresh(), now = c.now(), { ops, id } = bench(now, [{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }]);
    await e.commit({ label: 'start', type: 'session.start', ops });
    const core = new ReferenceCore(), h = handover(e.allRecords(), e.all('session')[0], 'en');
    const tell = (n: number, command: string, params: object) => core.handle({ requestId: `q${n}`, source: n === 1 ? 'screen' : 'lock', command, workoutId: id, forRev: n - 1, params, atWall: now + n * 60_000, atMono: n * 60_000 } as never);
    tell(1, 'workout.adopt', { ...h.params, afterSeq: 0 });
    tell(2, 'set.done', { setId: 's1' });
    const text = backupText(await exportBackup(e, new Date(now + 180_000), () => ({ journal: core.lines })));
    const read = async () => { const f = await readBackupFile(phone, text, phone.moment()); if (!f.ok) throw new Error('not a backup'); return f; };
    let writes = 0;
    const file = await read(), roomAgain = await diskFull((s) => s === 'actions' && ++writes === 2), first = await bringIn(phone, file);
    roomAgain();
    expect(first.status).toBe('saved');
    expect(tally(phone.allRecords(), id).done).toBe(0);
    expect(first.said?.join(' ')).toMatch(/1 step of the workout did not go in \(.*out of space.*\)\. Bring the same file in again/u);
    const second = await bringIn(phone, await read());
    expect(second.said).toEqual(['1 step of the workout went in.']);
    expect(tally(phone.allRecords(), id)).toMatchObject({ done: 1, volumeKg: 640 });
    e.close(); phone.close();
  });
});

describe('two phones put together', () => {
  type Phone = Awaited<ReturnType<typeof fresh>>;
  const two = async () => { const a = await fresh(), b = await fresh(); return { a, b, done: () => { a.e.close(); b.e.close(); } }; };
  const sync = async ({ e, c }: Phone, steps: number, run?: number) => {
    const read: WatchRead = { from: c.now() - 86_400_000, to: c.now(), kinds: { steps: 'ok', workouts: 'ok' }, days: [{ day: DAY, steps }], sleep: [], weights: [], points: [],
      workouts: run ? [{ id: 'one', app: 'samsung', seen: c.now(), type: 33, start: run, end: run + 1_800_000 }] : [] };
    const a = watchAction(planWatch(e.allRecords(), read, { tz: TZ }));
    if (a) await e.commit(a);
  };
  const slept = async ({ e, c }: Phone, minutes: number | null) => {
    const r = logSleep({ ...e.moment(), records: e.allRecords() }, { minutes, day: DAY });
    if (!r.ok) throw new Error(r.why);
    await e.commit(r.action); c.tick(1000);
  };
  const day = ({ e }: Phone) => e.all('healthDay').map((h) => [h.steps, h.sleepMin, h.sleepSaid]);

  it('keeps the night he typed here beside the newer steps from there, and a second time changes nothing', async () => {
    const { a, b, done } = await two();
    await sync(a, 5000); await sync(b, 5000); await slept(b, 420);
    a.c.tick(60_000); await sync(a, 7000);
    const file = await exportBackup(a.e);
    expect((await restore(b.e, file, 'merge')).status).toBe('saved');
    expect(day(b)).toEqual([[7000, 420, true]]);
    expect((await restore(b.e, file, 'merge')).status).toBe('noop');
    b.c.tick(120_000); await sync(b, 7100);
    expect(day(b)).toEqual([[7100, 420, true]]);
    done();
  });

  it('brings the night typed there beside the newer steps here', async () => {
    const { a, b, done } = await two();
    await sync(a, 5000); await sync(b, 5000); await slept(a, 420);
    b.c.tick(60_000); await sync(b, 7000);
    expect((await restore(b.e, await exportBackup(a.e), 'merge')).status).toBe('saved');
    expect(day(b)).toEqual([[7000, 420, true]]);
    done();
  });

  it('a night taken away on the phone with the newer day stays away, from both sides', async () => {
    for (const newer of ['there', 'here'] as const) {
      const { a, b, done } = await two();
      const [late, early] = newer === 'there' ? [a, b] : [b, a];
      await sync(a, 5000); await sync(b, 5000); await slept(early, 420);
      late.c.tick(60_000); await slept(late, 400); await slept(late, null); await sync(late, 7000);
      await restore(b.e, await exportBackup(a.e), 'merge');
      expect(day(b), newer).toEqual([[7000, undefined, undefined]]);
      done();
    }
  });

  it('a run from old Aven there and off the watch here is one run', async () => {
    const { a, b, done } = await two(), start = a.c.now() - 3_600_000;
    const old = mapOld({ activities: [{ id: 'a', kind: 'run', durationSec: 1800, date: DAY, at: start, startAt: start, hcId: 'one', source: 'watch' }] }, a.e.moment());
    await runImport(a.e, await dryRun(a.e, old, { revive: true }));
    await sync(b, 5000, start);
    expect((await restore(b.e, await exportBackup(a.e), 'merge')).status).not.toBe('failed');
    expect(b.e.all('activity').map((x) => [x.hcId, x.durationSec])).toEqual([['one', 1800]]);
    await sync(b, 5100, start);
    expect(b.e.all('activity')).toHaveLength(1);
    done();
  });
});

it('one run on the Monday counts for one week, not for two', async () => {
  const { e, c } = await fresh(), on = (day: string) => c.set(Date.parse(`${day}T14:00:00+01:00`));
  on('2026-10-26');
  await e.commit({ label: 'week', type: 'plan', ops: [
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, activities: { 0: ['run'], 4: ['run'] }, cleared: [], overrides: [], rotation: { order: [], pointer: 0, perWeek: 3 } } },
    { op: 'create', record: { id: 'settings', kind: 'settings', units: { weight: 'kg' }, targets: {}, dayStartHour: 0, weekStart: 1, language: 'en' } }] } as never);
  on('2026-11-02');
  const r = logActivity({ ...e.moment(), records: e.allRecords() }, { type: 'run', minutes: 30 });
  if (!r.ok) throw new Error('run');
  await e.commit(r.action);
  const weeks = () => ['2026-10-26', '2026-11-02'].map((from) => { const p = planned(readTraining(e.allRecords(), e.moment()), from)!; return [p.done, p.notLogged, p.toDo]; });
  on('2026-11-03');
  expect(weeks()).toEqual([[1, 1, 0], [0, 0, 2]]);
  on('2026-11-06');
  // Sunday's run stays the one it did, and Thursday's is not logged
  expect(weeks()).toEqual([[1, 1, 0], [0, 1, 1]]);
  e.close();
});

describe('one run done early', () => {
  const week = async (runs: number) => {
    const { e, c } = await fresh();
    c.set(Date.parse('2026-10-26T14:00:00+01:00'));
    await e.commit({ label: 'week', type: 'plan', ops: [
      { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, activities: { 2: ['run'], 4: ['run'] }, cleared: [], overrides: [], rotation: { order: [], pointer: 0, perWeek: 3 } } },
      { op: 'create', record: { id: 'settings', kind: 'settings', units: { weight: 'kg' }, targets: {}, dayStartHour: 0, weekStart: 1, language: 'en', trainAt: '17:00' } }] as never });
    c.set(Date.parse(`${DAY}T07:00:00+01:00`));
    for (let i = 0; i < runs; i++) { const r = logActivity({ ...e.moment(), records: e.allRecords() }, { type: 'run', minutes: 30 }); if (r.ok) await e.commit(r.action); c.tick(4 * 3_600_000); }
    const at = trainReminders(e.allRecords(), { ...e.moment(), lang: 'en' }).map((x) => x.at.slice(0, 10)).filter((d) => d < '2026-11-09');
    e.close();
    return at;
  };
  it('takes away one reminder, not both', async () => {
    expect(await week(0)).toEqual(['2026-11-03', '2026-11-05']);
    expect(await week(1)).toEqual(['2026-11-05']);
    expect(await week(2)).toEqual([]);
  });
});

it('8050 for 80.50 never becomes a bench set without a weight on the lock screen', async () => {
  const { e, c } = await fresh();
  await e.commit({ label: 'start', type: 'session.start', ops: bench(c.now(), [{ kg: 8050, reps: 8 }, { kg: 80.5, reps: 8 }]).ops });
  expect(handover(e.allRecords(), e.all('session')[0], 'en').params.sets.map((s) => s.plan)).toEqual([{}, { kg: 80.5, reps: 8 }]);
  e.close();
});

it.each([['2026-03-29', 420], ['2026-10-25', 540], ['2026-11-01', 480]])('11 pm to 7 am, the night to %s, is %i minutes', async (day, minutes) => {
  const { e, c } = await fresh();
  c.set(Date.parse(`${day}T12:00Z`));
  const p = pressOf(`night:${day}:1380:420`);
  if (p?.act !== 'night') throw new Error('not a night');
  const slept = async (o: Parameters<typeof logSleep>[1]) => { const r = logSleep({ ...e.moment(), records: e.allRecords() }, o); if (r.ok) await e.commit(r.action); return e.all('healthDay')[0]; };
  const h = await slept(p);
  expect([h.sleepMin, (h.sleepEnd! - h.sleepStart!) / 60_000]).toEqual([minutes, minutes]);
  // six hours in the same bed is six hours, whatever the clocks did, and a nap comes on top
  expect((await slept({ ...p, minutes: 360 })).sleepMin).toBe(360);
  expect(await slept({ ...p, minutes: 480 + 30, napMin: 30 })).toMatchObject({ sleepMin: minutes, napOwnMin: 30 });
  e.close();
});

it('a whole pot of soup holds what went into it', async () => {
  const { e } = await fresh();
  const part = (name: string, amount: number, kcal: number, protein: number) => ({ name, portion: { unit: 'g' as const, amount }, grams: amount, dataSource: 'custom' as const, nutrients: { kcal, protein } });
  const r = addRecipe('Soup', [part('Stock', 2000, 100, 4), part('Chicken', 500, 612, 103)], { cookedGrams: 2500, servings: 5 });
  if ('action' in r) await e.commit(r.action as never);
  const food = itemFood(e.all('foodItem')[0])!, eaten = (portionId: string) => { const x = foodRecord({ food, qty: { amount: 1, unit: 'portion', portionId } }, { at: e.moment().now, tz: TZ }); return 'record' in x ? (x.record as Partial<FoodLog>).nutrients : x; };
  expect(eaten('whole')).toMatchObject({ kcal: 712, protein: 107 });
  expect(eaten('serving')).toMatchObject({ kcal: 142, protein: 21.4 });
  e.close();
});

it('finishing a workout reads each earlier one once, with the same answer', () => {
  const records: AnyRecord[] = [], add = (r: object) => records.push(r as AnyRecord);
  add({ kind: 'exercise', id: 'mine', name: 'Sled', logType: 'weightReps', muscles: [], equipment: [] });
  for (let i = 0; i < 160; i++) {
    const day = addDays('2025-11-03', i * 2), at = Date.parse(`${day}T11:00Z`), sessionId = `w${i}`;
    add({ kind: 'session', id: sessionId, at, day, tz: TZ, name: 'Full body', routineId: 'r', startedAt: at, endedAt: at + 3_600_000, pausedMs: 0, events: [], state: 'finished' });
    for (const [order, exerciseId] of ['bench-press', 'back-squat', 'barbell-row', 'mine'].entries()) {
      add({ kind: 'slot', id: `${sessionId}.x${order}`, order, exerciseId, sessionId, at, day, tz: TZ });
      for (let k = 0; k < 3 + Number(i === 159 && !order); k++) add({ kind: 'set', id: `${sessionId}.x${order}.s${k}`, slotId: `${sessionId}.x${order}`, sessionId, order: k, at, day, tz: TZ, type: 'working', done: { kg: 60, reps: 8, at } });
    }
  }
  let read = 0;
  const watched = new Proxy(records, { get: (t, k) => { if (k === 'filter' || k === Symbol.iterator) read++; const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; } });
  expect(summarize(watched, 'w159', 3_600_000)).toMatchObject({ headline: { key: 'biggest' }, volumeKg: 13 * 480, vsLast: { volumeKg: 12 * 480, sets: 12 } });
  expect(read).toBeLessThan(60);
});

it('a night they typed goes, and the one from old Aven stands there again', async () => {
  const { e, c } = await fresh(), day = '2026-11-02', at = c.now(), sleepStart = Date.parse('2026-11-01T23:10:00+01:00'), sleepEnd = Date.parse('2026-11-02T06:40:00+01:00');
  await e.commit({ type: 'seed', label: 'x', source: 'import', ops: [{ op: 'create', record: { id: `health:${day}`, kind: 'healthDay', day, at, tz: TZ, steps: 9000, sleepMin: 431, sleepStart, sleepEnd } }] } as never);
  const say = async (minutes: number | null) => { const r = logSleep({ records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' } as never, { minutes, day }); if (!r.ok) throw Error(r.why); await e.commit(r.action as never); return e.get<'healthDay'>(`health:${day}`)!; };
  expect(await say(480)).toMatchObject({ sleepMin: 480, sleepSaid: true, sleepWas: { sleepMin: 431, sleepStart, sleepEnd } });
  expect(await say(300)).toMatchObject({ sleepMin: 300, sleepWas: { sleepMin: 431 } });
  const back = await say(null);
  expect(back).toMatchObject({ steps: 9000, sleepMin: 431, sleepStart, sleepEnd }); expect(back.sleepSaid ?? back.sleepWas).toBeUndefined();
  e.close();
});
it('between the start of a new day and five, Home knows that nothing was weighed on it yet', () => {
  const rec = (id: string, day: string, kg: number, t: string) => ({ id, kind: 'bodyweight', day, kg, at: Date.parse(t), tz: TZ }), said = (records: object[]) => {
    const d = readDay([{ id: 'settings', kind: 'settings', dayStartHour: 4, units: { weight: 'kg' }, targets: {} }, ...records] as never, { now: Date.parse('2026-11-03T04:30:00+01:00'), tz: TZ, lang: 'en' });
    return (toldOf(homeOf(d), d).widgets.weight as TrendTold).weigh!;
  };
  const yesterday = rec('a', '2026-11-02', 81.4, '2026-11-02T07:00:00+01:00');
  expect(said([yesterday])).toMatchObject({ was: [81.4] }); expect(said([yesterday]).done).toBeUndefined();
  expect(said([yesterday, rec('b', '2026-11-03', 81.4, '2026-11-03T04:20:00+01:00')]).done).toBe(81.4);
});
