import { describe, expect, it } from 'vitest';
import type { Activity, AnyRecord } from '../../src/engine/model';
import { practicesOf, tellApart } from '../../src/engine/log';
import { planOps } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { sleepNow } from '../../src/health/sleep';
import { olderWindow, planWatch, recentWindow, watchAction, WATCH_KINDS, type WatchRead } from '../../src/health/watch';
import { readTraining } from '../../src/progress/read';
import { TODAY, TZ, activity, at, clock, healthDay, workout } from './made';

const SAMSUNG = 'com.sec.android.app.shealth';
const all = Object.fromEntries(WATCH_KINDS.map((k) => [k, 'ok' as const]));
const YESTERDAY = addDays(TODAY, -1);
const read = (more: Partial<WatchRead> = {}): WatchRead => ({ from: at(addDays(TODAY, -14), '00:00'), to: at(TODAY, '12:00'), kinds: all, days: [], sleep: [], workouts: [], weights: [], points: [], ...more });
const entry = (id: string, app = SAMSUNG) => ({ id, app, seen: at(TODAY, '08:00') });
const nightOf = (id: string, from: number, to: number, more: Partial<WatchRead['sleep'][number]> = {}) => ({ ...entry(id), start: from, end: to, stages: [[4, from, to]] as [number, number, number][], heart: [], ...more });
const sport = (id: string, type: number, from: string, minutes: number, more: Partial<WatchRead['workouts'][number]> = {}) => ({ ...entry(id), type, start: at(YESTERDAY, from), end: at(YESTERDAY, from) + minutes * 60_000, ...more });

/** The phone's records after an action, by the engine's own rules. */
let n = 0;
function apply(records: AnyRecord[], ops: ReturnType<typeof planWatch>['ops'], id = `watch.${n++}`, source: 'watch' | 'tap' = 'watch', now = at(TODAY, '12:00')): AnyRecord[] {
  const cur = new Map(records.map((r) => [r.id, r]));
  const { next } = planOps(ops, cur as never, { actionId: id, now, tz: TZ, source });
  for (const r of next.values()) cur.set((r as unknown as AnyRecord).id, r as unknown as AnyRecord);
  return [...cur.values()];
}
const sync = (records: AnyRecord[], r: WatchRead, gone?: string[]) => apply(records, planWatch(records, r, { tz: TZ, gone }).ops);
const live = <K extends AnyRecord['kind']>(rs: AnyRecord[], kind: K) => rs.filter((r) => r.kind === kind && !r.deleted) as Extract<AnyRecord, { kind: K }>[];

describe('a night from the watch', () => {
  const start = at(YESTERDAY, '23:00'), end = at(TODAY, '07:00'), h = 3600_000;
  const stages: [number, number, number][] = [[4, start, start + 3 * h], [5, start + 3 * h, start + 4 * h], [6, start + 4 * h, start + 6 * h], [1, start + 6 * h, start + 6.5 * h], [4, start + 6.5 * h, end]];
  const heart = Array.from({ length: 96 }, (_, i) => [i * 300, 50 + (i % 3)] as [number, number]);

  it('keeps the stages with their times, the heart rate through the night, and its average', () => {
    const [s] = live(sync([], read({ sleep: [nightOf('n1', start, end, { stages, heart })] })), 'sleep');
    expect(s).toMatchObject({ id: 'watch:n1', source: 'watch', day: TODAY, start, end, minutes: 450, awakeMin: 30, deepMin: 60, remMin: 120, lightMin: 270, avgHr: 51, app: SAMSUNG });
    expect(s.stageList).toHaveLength(5);
    expect(s.heart).toHaveLength(96);
    expect(s.heart!.slice(0, 3)).toEqual([50, 51, 52]);
  });
  it('leaves the length out when the watch gave only the times', () => {
    const rs = sync([], read({ sleep: [nightOf('n1', start, end, { stages: [] })] }));
    expect(live(rs, 'sleep')[0]).not.toHaveProperty('minutes');
    expect(sleepNow(rs, clock()).lastNight).toMatchObject({ night: { fromTimes: 'night' } });
  });
  it('has gaps where the watch had no heart rate, and no average from too little of it', () => {
    const [s] = live(sync([], read({ sleep: [nightOf('n1', start, end, { heart: [[0, 60], [4000, 55]] })] })), 'sleep');
    expect(s.heart!.filter((x) => x === null)).toHaveLength(94);
    expect(s).not.toHaveProperty('avgHr');
  });
  it('a night that was only “asleep” has a length, and no light, deep or REM of zero', () => {
    const [s] = live(sync([], read({ sleep: [nightOf('n1', start, end, { stages: [[2, start, end]] })] })), 'sleep');
    expect(s.minutes).toBe(480);
    for (const k of ['lightMin', 'deepMin', 'remMin']) expect(s).not.toHaveProperty(k);
  });
  it('stays on the day it was when the phone is in another time zone', () => {
    const night = read({ sleep: [nightOf('n1', start, end, { stages })] });
    expect(planWatch(sync([], night), night, { tz: 'Pacific/Auckland' }).ops).toEqual([]);
  });
  it('writes nothing the second time, and only what changed when the watch corrects it', () => {
    const first = read({ sleep: [nightOf('n1', start, end, { stages, heart })] }), rs = sync([], first);
    expect(planWatch(rs, first, { tz: TZ }).ops).toEqual([]);
    const later = planWatch(rs, read({ sleep: [nightOf('n1', start, end + 1800_000, { stages: [...stages, [4, end, end + 1800_000]], heart })] }), { tz: TZ });
    expect(later.ops).toHaveLength(1);
    expect(live(apply(rs, later.ops), 'sleep')[0]).toMatchObject({ minutes: 480, end: end + 1800_000 });
  });
  it('lets go of one Samsung took back, but never of everything at once, nor when it could not read', () => {
    const rs = sync([], read({ sleep: [nightOf('n1', start, end), nightOf('n0', start - 24 * h, end - 24 * h)] }));
    const one = read({ sleep: [nightOf('n0', start - 24 * h, end - 24 * h)] });
    const after = sync(rs, one);
    expect(live(after, 'sleep').map((s) => s.id)).toEqual(['watch:n0']);
    expect(planWatch(rs, read(), { tz: TZ }).ops).toEqual([]);
    expect(planWatch(rs, { ...one, kinds: { ...all, sleep: 'failed' } }, { tz: TZ }).ops).toEqual([]);
    // and back again when it was only late
    expect(live(sync(after, read({ sleep: [nightOf('n1', start, end), nightOf('n0', start - 24 * h, end - 24 * h)] })), 'sleep')).toHaveLength(2);
  });
  it('keeps the heart rate it had when heart rate can no longer be read', () => {
    const rs = sync([], read({ sleep: [nightOf('n1', start, end, { stages, heart })] }));
    expect(planWatch(rs, read({ kinds: { ...all, heart: 'off' }, sleep: [nightOf('n1', start, end, { stages })] }), { tz: TZ }).ops).toEqual([]);
  });
  it('two apps with the same night: Samsung Health’s counts, however different the other', () => {
    const rs = sync([], read({ sleep: [nightOf('n1', start, end), nightOf('n2', start - 2 * h, end, { app: 'other.sleep.app' })] }));
    expect(live(rs, 'sleep')).toHaveLength(2);
    expect(sleepNow(rs, clock()).lastNight).toMatchObject({ state: 'known', night: { minutes: 480 } });
  });
  it('a night the watch was charging stays unknown', () => {
    const rs = sync([], read({ days: [{ day: TODAY, steps: 900 }] }));
    expect(sleepNow(rs, clock()).lastNight).toEqual({ state: 'missing' });
  });
});

describe('steps and the day', () => {
  it('writes what was measured and leaves out the rest, also a zero', () => {
    const rs = sync([], read({ days: [{ day: YESTERDAY, steps: 8000, distanceM: 6100.4, activeKcal: 0 }, { day: TODAY, steps: 0 }] }));
    const days = live(rs, 'healthDay');
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ id: `health:${YESTERDAY}`, steps: 8000, distanceM: 6100 });
    expect(days[0]).not.toHaveProperty('activeKcal');
  });
  it('notes the count each time it reads today, and those from while the app was closed', () => {
    let rs = sync([], read({ to: at(TODAY, '09:00'), days: [{ day: TODAY, steps: 1000 }], notes: [[at(YESTERDAY, '20:00'), 7000], [at(TODAY, '08:00'), 400]] }));
    rs = sync(rs, read({ to: at(TODAY, '09:05'), days: [{ day: TODAY, steps: 1100 }] }));
    rs = sync(rs, read({ to: at(TODAY, '09:10'), days: [{ day: TODAY, steps: 1200 }] }));
    const by = (d: string) => live(rs, 'healthDay').find((x) => x.day === d)!;
    expect(by(TODAY).stepsAt).toEqual([[480, 400], [540, 1000], [550, 1200]]);
    expect(by(TODAY).steps).toBe(1200);
    expect(by(YESTERDAY).stepsAt).toEqual([[1200, 7000]]);
    expect(by(YESTERDAY)).not.toHaveProperty('steps');
  });
  it('fills in a day from old Aven and never makes its count smaller', () => {
    const old = healthDay(YESTERDAY, { id: `health:${YESTERDAY}`, source: 'import', steps: 9000, sleepMin: 430 });
    const rs = sync([old], read({ days: [{ day: YESTERDAY, steps: 8000, distanceM: 6000 }] }));
    expect(live(rs, 'healthDay')).toHaveLength(1);
    expect(live(rs, 'healthDay')[0]).toMatchObject({ steps: 9000, distanceM: 6000, sleepMin: 430 });
  });
  it('puts the readings on their day and drops what can’t be right', () => {
    const p = (kind: 'spo2' | 'vo2max' | 'restHr', time: string, value: number) => ({ kind, app: SAMSUNG, at: at(TODAY, time), value });
    const [d] = live(sync([], read({ points: [p('spo2', '03:00', 95), p('spo2', '04:00', 98), p('vo2max', '08:00', 44.26), p('restHr', '08:00', 0)] })), 'healthDay');
    expect(d).toMatchObject({ spo2: 96.5, vo2max: 44.3 });
    expect(d).not.toHaveProperty('restHr');
  });
});

describe('workouts', () => {
  it('knows the sport, with heart rate and distance; strength training stays with the gym log', () => {
    const rs = sync([], read({ workouts: [sport('w1', 33, '08:00', 30, { avgHr: 151.4, maxHr: 176, distanceM: 5010.6, kcal: 312.2 }), sport('w2', 45, '16:00', 60), sport('w3', 53, '12:00', 2), sport('w4', 58, '10:00', 40, { title: 'Wrestling' })] }));
    const as = live(rs, 'activity');
    expect(as.map((a) => a.type).sort()).toEqual(['run', 'wrestling']);
    expect(as.find((a) => a.type === 'run')).toMatchObject({ hcId: 'w1', day: YESTERDAY, durationSec: 1800, avgHr: 151, maxHr: 176, distanceM: 5011, kcal: 312 });
  });
  it('martial arts are wrestling for somebody who wrestles', () => {
    const w = read({ workouts: [sport('w1', 24, '18:30', 90)] });
    expect(live(sync([], w), 'activity')[0]).toMatchObject({ type: 'other', name: 'Martial arts' });
    expect(live(sync([activity(addDays(TODAY, -9), '18:30', 90)], w), 'activity').find((a) => a.hcId)).toMatchObject({ type: 'wrestling' });
  });
  it('one practice typed and seen by the watch counts once, also when the watch can’t name it, until they say otherwise', () => {
    const typed: Activity = { ...activity(YESTERDAY, '18:30', 90, { source: 'tap', rounds: 6 }), startAt: undefined };
    delete typed.startAt;
    let rs = sync([typed], read({ workouts: [sport('w1', 58, '18:35', 95, { avgHr: 148 })] }));
    const count = () => readTraining(rs, { now: at(TODAY, '12:00'), tz: TZ }).practices.filter((p) => p.day === YESTERDAY);
    expect(live(rs, 'activity')).toHaveLength(2);
    expect(count()).toMatchObject([{ type: 'wrestling', minutes: { value: 95 }, startAt: at(YESTERDAY, '18:35') }]);
    const apart = tellApart({ records: rs, now: at(TODAY, '12:00'), tz: TZ }, typed.id, 'watch:w1');
    if (!apart.ok) throw new Error(apart.why);
    rs = apply(rs, apart.action.ops, 'tap1', 'tap');
    expect(count()).toHaveLength(2);
  });
  it('does not take a run for the thing the watch couldn’t name, unless the times meet', () => {
    const seen = (time: string) => activity(YESTERDAY, time, 60, { type: 'other', hcId: 'x' }), run = activity(YESTERDAY, '08:00', 30, { type: 'run', source: 'tap' });
    const untimed = { ...run }; delete untimed.startAt;
    expect(practicesOf([seen('18:00'), untimed])).toHaveLength(2);
    expect(practicesOf([seen('08:05'), run])).toHaveLength(1);
  });
  it('one the watch saw inside a workout logged here is that workout', () => {
    const rs = sync(workout(YESTERDAY, '16:00', 60, { 'bench-press': [[80, 8]] }), read({ workouts: [sport('w1', 58, '16:05', 50)] }));
    expect(readTraining(rs, { now: at(TODAY, '12:00'), tz: TZ }).practices).toEqual([]);
  });
  it('one that came over from old Aven is the same one, and one deleted there or here stays deleted', () => {
    const w = read({ workouts: [sport('w1', 33, '08:00', 30, { avgHr: 150 })] });
    const old = activity(YESTERDAY, '08:00', 30, { id: 'old:activity:1', stamp: 'i0a1b2c3d4e5', type: 'run', source: 'import', hcId: 'w1', name: 'Forest run' });
    const rs = sync([old], w);
    expect(live(rs, 'activity')).toMatchObject([{ id: 'old:activity:1', name: 'Forest run', avgHr: 150 }]);
    expect(planWatch(apply(rs, [{ op: 'delete', id: old.id }], 'tap1', 'tap'), w, { tz: TZ }).ops).toEqual([]);
    expect(planWatch([], w, { tz: TZ, gone: ['w1'] }).ops).toEqual([]);
  });
  it('keeps pulse, calories and distance when those can no longer be read', () => {
    const run = sport('w1', 33, '18:00', 30, { avgHr: 150, maxHr: 170, kcal: 300, distanceM: 5000 }), rs = sync([], read({ workouts: [run] })), bare = sport('w1', 33, '18:00', 30);
    expect(planWatch(rs, read({ workouts: [bare], kinds: { ...all, heart: 'off', activeKcal: 'failed', distance: 'off' } }), { tz: TZ }).ops).toEqual([]);
    // and lets go of them when the watch really took them back
    expect(live(sync(rs, read({ workouts: [bare] })), 'activity')[0]).not.toHaveProperty('kcal');
  });
  it('what they cleared in a workout from old Aven stays empty', () => {
    const run = read({ workouts: [sport('w1', 33, '18:00', 30, { avgHr: 150, distanceM: 5000 })] });
    const old = (stamp: string) => [{ ...activity(YESTERDAY, '18:00', 30, { type: 'run', hcId: 'w1', source: 'import' }), stamp }] as AnyRecord[];
    expect(planWatch(old('i0a1b2c3d4e5'), run, { tz: TZ }).ops).toHaveLength(1);
    expect(planWatch(old('tap1'), run, { tz: TZ }).ops).toEqual([]);
  });
  it('what the person changed stays, and heart rate that comes late still goes on', () => {
    let rs = sync([], read({ workouts: [sport('w1', 58, '18:30', 90)] }));
    rs = apply(rs, [{ op: 'update', id: 'watch:w1', set: { type: 'wrestling', rounds: 5, durationSec: 5000 } }], 'tap1', 'tap');
    rs = sync(rs, read({ workouts: [sport('w1', 58, '18:30', 90, { avgHr: 149, distanceM: 800 })] }));
    expect(live(rs, 'activity')).toMatchObject([{ type: 'wrestling', rounds: 5, durationSec: 5000, avgHr: 149 }]);
    expect(live(rs, 'activity')[0]).not.toHaveProperty('distanceM');
    expect(live(sync(rs, read({ workouts: [sport('w2', 33, '08:00', 30)] })), 'activity')).toHaveLength(2);
  });
});

describe('weight', () => {
  const kilos = (id: string, day: string, kg: number, app = SAMSUNG) => ({ ...entry(id, app), at: at(day, '07:30'), kg });
  const typed = (day: string, kg: number): AnyRecord => ({ id: `bw${kg}`, kind: 'bodyweight', kg, day, at: at(day, '07:30'), tz: TZ, v: 1, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1 });
  it('comes in from a scale, once', () => {
    const r = read({ weights: [kilos('k1', TODAY, 76.24)] }), rs = sync([], r);
    expect(live(rs, 'bodyweight')).toMatchObject([{ kg: 76.24, source: 'watch', day: TODAY }]);
    expect(planWatch(rs, r, { tz: TZ }).ops).toEqual([]);
  });
  it('never what Aven sent itself, nor Samsung’s copy of it, nor one they deleted', () => {
    const mine = typed(TODAY, 76.2);
    expect(planWatch([], read({ weights: [kilos('k1', TODAY, 76.2, 'app.aven.android'), kilos('k2', TODAY, 76.2, 'dev.aven2.app')] }), { tz: TZ }).ops).toEqual([]);
    const echo = read({ weights: [kilos('k3', TODAY, 76.2)] });
    expect(planWatch([mine], echo, { tz: TZ }).ops).toEqual([]);
    expect(planWatch(apply([mine], [{ op: 'delete', id: mine.id }], 'tap1', 'tap'), echo, { tz: TZ }).ops).toEqual([]);
  });
  it('knows a copy of what it sent in another time zone too, also after it was deleted', () => {
    const when = at(TODAY, '00:30'), copy = read({ weights: [{ ...entry('k9'), at: when, kg: 76 }] }), far = 'America/Los_Angeles';
    const mine = { id: 'w1', kind: 'bodyweight', kg: 76, at: when, day: TODAY, tz: TZ, v: 1, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1, stamp: 'tap1' } as AnyRecord;
    expect(planWatch([mine], copy, { tz: far }).ops).toEqual([]);
    expect(planWatch([], copy, { tz: far, echoes: [{ day: TODAY, kg: 76, at: when }] }).ops).toEqual([]);
    expect(planWatch([], copy, { tz: far }).ops).toHaveLength(1);
  });
  it('gives way when they type the day’s weight themselves', () => {
    const r = read({ weights: [kilos('k1', TODAY, 76.9)] });
    const rs = sync([...sync([], r), typed(TODAY, 76.2)], r);
    expect(live(rs, 'bodyweight')).toMatchObject([{ kg: 76.2 }]);
  });
});

describe('which days are read', () => {
  const now = at(TODAY, '12:00');
  it('two whole weeks each time, longer after a break, and everything older once', () => {
    expect(recentWindow({ lastAt: now - 3600_000 }, now, TZ)).toEqual({ from: at(addDays(TODAY, -14), '00:00'), to: now });
    expect(recentWindow({ lastAt: at(addDays(TODAY, -30), '12:00') }, now, TZ).from).toBe(at(addDays(TODAY, -32), '00:00'));
    let m: { backTo?: number } = {}, times = 0;
    for (let w = olderWindow(m, now, TZ); w; w = olderWindow(m, now, TZ)) { expect(w.from).toBeLessThan(w.to); m = { backTo: w.from }; times++; }
    expect(times).toBe(12);
    expect(olderWindow({ backDone: true }, now, TZ)).toBeUndefined();
  });
  it('an action only when there is something to write', () => {
    expect(watchAction(planWatch([], read(), { tz: TZ }))).toBeUndefined();
    expect(watchAction(planWatch([], read({ days: [{ day: TODAY, steps: 5 }] }), { tz: TZ }))).toMatchObject({ type: 'watch.sync', source: 'watch' });
  });
});
