import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { dayLog, fixMeasurement, fixWater, fixWeight, glasses, logMeasurements, logSleep, logWater, logWeight, onTheScales, practicesOf, removeEntry, samePractice, type LogCtx, type Logged } from '../../src/engine/log';
import { activityWords, addToActivity, fixActivity, logActivity, logPractice, plannedPractices } from '../../src/engine/logActivity';
import { logWorkout } from '../../src/engine/logWorkout';
import { dayPlan, move, setSportTime } from '../../src/engine/week';
import type { Activity, Bodyweight, HealthDay, Measurement, Session, Water } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { momentOn, placeOn, resolveWhen } from '../../src/engine/when';
import { recordedWeighIns, latestWeighIn } from '../../src/engine/bodyweight';
import { trainingFacts, renderTraining } from '../../src/coach/training-facts';
import { fresh, TZ, clock } from './helpers';

const ms = (s: string) => Date.parse(s);
const NOW = ms('2026-12-21T18:00:00+01:00'); // a Monday
const at = (now = NOW) => fresh({ c: clock(now) });
const ctx = (e: Engine, now: number, lang?: 'da'): LogCtx => ({ records: e.allRecords(), now, tz: TZ, lang });
async function save(e: Engine, r: Logged): Promise<{ id: string; undo: string }> {
  if (!r.ok) throw new Error(`refused: ${r.why} ${r.field ?? ''}`);
  expect((await e.commit(r.action)).status).not.toBe('failed');
  return { id: r.id, undo: e.actions()[0].id };
}
const get = <T>(e: Engine, id: string) => e.allRecords().find((r) => r.id === id) as T;
const settings = (over: object): NewRecord => ({ id: 'settings', kind: 'settings', language: 'da', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 90, targets: {}, ...over } as NewRecord);

describe('which day it belongs to', () => {
  const o = (now: string, dayStart = 0) => ({ now: ms(now), tz: TZ, dayStart });
  it('nothing said: now', () => {
    expect(resolveWhen({}, o('2026-12-22T00:20:00+01:00'))).toEqual({ at: ms('2026-12-22T00:20:00+01:00'), day: '2026-12-22', known: 'now' });
  });
  it('a length and nothing else: the day it began', () => {
    expect(resolveWhen({}, { ...o('2026-12-22T00:20:00+01:00'), lengthSec: 5400 })).toMatchObject({ day: '2026-12-21' });
  });
  it('a time alone is the last time the clock said it', () => {
    expect(resolveWhen({ start: { h: 21, min: 30 } }, o('2026-12-22T00:20:00+01:00'))).toEqual({ at: ms('2026-12-21T21:30:00+01:00'), day: '2026-12-21', known: 'clock' });
    expect(resolveWhen({ start: { h: 6, min: 0 } }, o('2026-12-22T09:00:00+01:00'))).toMatchObject({ day: '2026-12-22' });
  });
  it('a 04:00 day start: 01:30 is the night after that day', () => {
    expect(resolveWhen({ day: '2026-12-21', start: { h: 1, min: 30 } }, o('2026-12-22T10:00:00+01:00', 4))).toEqual({ at: ms('2026-12-22T01:30:00+01:00'), day: '2026-12-21', known: 'clock' });
    expect(resolveWhen({}, o('2026-12-22T01:00:00+01:00', 4))).toMatchObject({ day: '2026-12-21' });
  });
  it('a day alone keeps the time unknown', () => {
    expect(resolveWhen({ day: '2026-12-15' }, o('2026-12-21T18:00:00+01:00'))).toEqual({ at: ms('2026-12-15T12:00:00+01:00'), day: '2026-12-15', known: 'day' });
  });
  it('never ahead of now, never a day that does not exist', () => {
    const now = o('2026-12-21T18:00:00+01:00');
    expect(resolveWhen({ day: '2026-12-22' }, now)).toEqual({ why: 'future' });
    expect(resolveWhen({ day: '2026-12-21', start: { h: 20, min: 0 } }, now)).toEqual({ why: 'future' });
    expect(resolveWhen({ day: '2026-02-30' }, now)).toEqual({ why: 'badDay' });
    expect(resolveWhen({ start: { h: 24, min: 0 } }, now)).toEqual({ why: 'badTime' });
  });
  it('90 minutes do not fit in a day that is 20 minutes old', () => {
    expect(resolveWhen({ day: '2026-12-22' }, { ...o('2026-12-22T00:20:00+01:00'), lengthSec: 5400 })).toEqual({ why: 'future' });
  });
  it('a fix on a trip goes by the days there', () => {
    // 22 Dec in Tokyo, still the 21st in Los Angeles
    expect(placeOn('2026-12-22', undefined, 'America/Los_Angeles', { now: ms('2026-12-21T18:00:00Z'), dayStart: 0 })).toEqual({ why: 'future' });
  });
  it('the nights the clock changes', () => {
    // 29 Mar 2026: 02:00 to 03:00 does not exist; 25 Oct: 02:00 to 03:00 happens twice (the first is taken)
    expect(momentOn('2026-03-29', { h: 12, min: 0 }, TZ)).toBe(ms('2026-03-29T12:00:00+02:00'));
    expect(momentOn('2026-03-28', { h: 23, min: 0 }, TZ)).toBe(ms('2026-03-28T23:00:00+01:00'));
    expect([ms('2026-03-29T01:30:00+01:00'), ms('2026-03-29T03:30:00+02:00')]).toContain(momentOn('2026-03-29', { h: 2, min: 30 }, TZ));
    expect(momentOn('2026-10-25', { h: 2, min: 30 }, TZ)).toBe(ms('2026-10-25T02:30:00+02:00'));
    // said without a day, it is the last time the clock said so
    expect(resolveWhen({ start: { h: 2, min: 30 } }, o('2026-10-25T02:40:00+01:00'))).toMatchObject({ at: ms('2026-10-25T02:30:00+01:00') });
    expect(resolveWhen({ start: { h: 2, min: 30 } }, o('2026-10-26T01:00:00+01:00'))).toMatchObject({ at: ms('2026-10-25T02:30:00+01:00') });
    expect(resolveWhen({ start: { h: 2, min: 30 } }, o('2026-10-25T02:40:00+02:00'))).toMatchObject({ at: ms('2026-10-25T02:30:00+02:00') });
    expect(momentOn('2026-10-25', { h: 12, min: 0 }, TZ)).toBe(ms('2026-10-25T12:00:00+01:00'));
  });
});

describe('weight', () => {
  it('logs now, reads back, and Undo takes it away', async () => {
    const { e } = await at();
    const s = await save(e, logWeight(ctx(e, NOW), { value: 94.4 }));
    expect(get<Bodyweight>(e, s.id)).toMatchObject({ kg: 94.4, at: NOW, day: '2026-12-21', source: 'tap' });
    expect(get<Bodyweight>(e, s.id).dateOnly).toBeUndefined();
    await e.undo(s.undo);
    expect(get<Bodyweight>(e, s.id).deleted).toBeTruthy();
  });
  it('pounds are kept as typed, and settings decide the unit', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: settings({ units: { weight: 'lb', distance: 'mi', length: 'in' } }) }] });
    const r = logWeight(ctx(e, NOW), { value: 180 });
    expect(r).toMatchObject({ ok: true, action: { label: 'Weighed 180 lb' } });
    const s = await save(e, r);
    expect(get<Bodyweight>(e, s.id)).toMatchObject({ kg: 81.65, entered: { value: 180, unit: 'lb' } });
    await save(e, fixWeight(ctx(e, NOW), s.id, { value: 82, unit: 'kg' }));
    expect(get<Bodyweight>(e, s.id).entered).toBeUndefined();
  });
  it('a past day has no time, and never becomes the latest', async () => {
    const { e } = await at();
    const now = await save(e, logWeight(ctx(e, NOW), { value: 94 }));
    const old = await save(e, logWeight(ctx(e, NOW), { value: 96, when: { day: '2026-12-14' } }));
    expect(get<Bodyweight>(e, old.id)).toMatchObject({ dateOnly: true, day: '2026-12-14' });
    const all = recordedWeighIns(e.allRecords().filter((r): r is Bodyweight => r.kind === 'bodyweight'), NOW, '2026-12-21', 0);
    expect(all.map((w) => w.kg)).toEqual([96, 94]);
    expect(latestWeighIn(all)!.id).toBe(now.id);
  });
  it('a double tap saves once; two taps on purpose save twice', async () => {
    const { e } = await at();
    const r = logWeight(ctx(e, NOW), { value: 94, key: 'k1' });
    await save(e, r); await save(e, r);
    expect(e.all('bodyweight')).toHaveLength(1);
    await save(e, logWater(ctx(e, NOW), { ml: 250 })); await save(e, logWater(ctx(e, NOW), { ml: 250 }));
    expect(e.all('water')).toHaveLength(2);
  });
  it('on the scales now: a number set again within the hour puts the slip right, later it is a weigh-in of its own', async () => {
    const { e } = await at(), all = () => e.all('bodyweight').map((w) => w.kg), min = 60_000;
    const slip = await save(e, onTheScales(ctx(e, NOW), { value: 75 }));
    const right = await save(e, onTheScales(ctx(e, NOW + 2 * min), { value: 82 }));
    expect([right.id, all()]).toEqual([slip.id, [82]]);
    await e.undo(right.undo); expect(all()).toEqual([75]);
    expect(onTheScales(ctx(e, NOW + 3 * min), { value: 75 })).toMatchObject({ ok: false, why: 'same' });
    await save(e, onTheScales(ctx(e, NOW + 90 * min), { value: 82.4 })); expect(all()).toEqual([75, 82.4]);
  });
  it('a number from the real scales, or from another day, is never written over', async () => {
    const { e } = await at(), min = 60_000;
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'watch:1', kind: 'bodyweight', at: NOW - 5 * min, tz: TZ, day: '2026-12-21', kg: 82, hcId: '1' } as never }] });
    await save(e, onTheScales(ctx(e, NOW), { value: 81.5 }));
    expect(e.all('bodyweight').map((w) => w.kg)).toEqual([82, 81.5]);
    const late = await at(), night = Date.parse('2026-12-21T23:50:00+01:00');
    await save(late.e, onTheScales(ctx(late.e, night), { value: 82 })); await save(late.e, onTheScales(ctx(late.e, night + 20 * min), { value: 81.6 }));
    expect(late.e.all('bodyweight').map((w) => w.day)).toEqual(['2026-12-21', '2026-12-22']);
  });
  it('fixes the number and the day, with Undo back to exactly what it was', async () => {
    const { e } = await at();
    const s = await save(e, logWeight(ctx(e, NOW), { value: 49.4 }));
    const was = structuredClone(get<Bodyweight>(e, s.id));
    const f = await save(e, fixWeight(ctx(e, NOW), s.id, { value: 94.4, when: { day: '2026-12-20', start: { h: 7, min: 15 } } }));
    expect(get<Bodyweight>(e, s.id)).toMatchObject({ kg: 94.4, day: '2026-12-20', at: ms('2026-12-20T07:15:00+01:00') });
    await e.undo(f.undo);
    const { rev: _r, updatedAt: _u, stamp: _s, ...now } = get<Bodyweight>(e, s.id), { rev: _r2, updatedAt: _u2, stamp: _s2, ...then } = was;
    expect(now).toEqual(then);
    expect(fixWeight(ctx(e, NOW), s.id, { value: 49.4 })).toEqual({ ok: false, why: 'same' });
    await save(e, fixWeight(ctx(e, NOW), s.id, { when: { start: null } }));
    expect(get<Bodyweight>(e, s.id)).toMatchObject({ day: '2026-12-21', dateOnly: true });
    const g = await save(e, fixWeight(ctx(e, NOW), s.id, { when: { day: '2026-12-10' } }));
    expect(get<Bodyweight>(e, g.id)).toMatchObject({ day: '2026-12-10', dateOnly: true });
  });
  it('refuses what cannot be a weight', async () => {
    const { e } = await at();
    for (const value of [0, -3, 9.4, 940, NaN, Infinity]) expect(logWeight(ctx(e, NOW), { value })).toEqual({ ok: false, why: 'badNumber', field: 'value' });
    expect(fixWeight(ctx(e, NOW), 'nope', { value: 90 })).toEqual({ ok: false, why: 'missing' });
  });
});

describe('water and measurements', () => {
  it('water: log, fix, delete, undo', async () => {
    const { e } = await at();
    const s = await save(e, logWater(ctx(e, NOW, 'da'), { ml: 500 }));
    expect(e.actions()[0].label).toBe('Vand 500 ml');
    await save(e, fixWater(ctx(e, NOW), s.id, { ml: 750, when: { day: '2026-12-20' } }));
    expect(get<Water>(e, s.id)).toMatchObject({ ml: 750, day: '2026-12-20', dateOnly: true });
    const d = await save(e, removeEntry(ctx(e, NOW), s.id));
    expect(e.all('water')).toHaveLength(0);
    await e.undo(d.undo);
    expect(e.all('water')[0].ml).toBe(750);
    expect(logWater(ctx(e, NOW), { ml: 0 })).toMatchObject({ why: 'badNumber' });
  });
  it('just after midnight with a 04:00 day start, a glass is still on the day', async () => {
    const now = ms('2026-12-22T01:10:00+01:00');
    const { e } = await at(now);
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: settings({ dayStartHour: 4 }) }] });
    const s = await save(e, logWater(ctx(e, now), { ml: 300 }));
    expect(get<Water>(e, s.id).day).toBe('2026-12-21');
  });
  it('several measurements are one step; what was left out is not written', async () => {
    const { e } = await at();
    const s = await save(e, logMeasurements(ctx(e, NOW), { values: { waist: 88.5, arm: 39 } }));
    expect(e.all('measurement').map((m) => [m.part, m.cm]).sort()).toEqual([['arm', 39], ['waist', 88.5]]);
    await e.undo(s.undo);
    expect(e.all('measurement')).toHaveLength(0);
    expect(logMeasurements(ctx(e, NOW), { values: {} })).toEqual({ ok: false, why: 'empty' });
    expect(logMeasurements(ctx(e, NOW), { values: { waist: 88, neck: 3 } })).toEqual({ ok: false, why: 'badNumber', field: 'neck' });
  });
  it('inches are kept as typed', async () => {
    const { e } = await at();
    const s = await save(e, logMeasurements(ctx(e, NOW), { values: { waist: 34 }, unit: 'in' }));
    expect(get<Measurement>(e, s.id)).toMatchObject({ cm: 86.36, entered: { value: 34, unit: 'in' } });
    await save(e, fixMeasurement(ctx(e, NOW), s.id, { value: 86, unit: 'cm' }));
    expect(get<Measurement>(e, s.id)).toMatchObject({ cm: 86 });
    expect(get<Measurement>(e, s.id).entered).toBeUndefined();
  });
});

describe('sport', () => {
  it('"I wrestled today" is enough; the rest stays unknown, also for the Coach', async () => {
    const { e } = await at();
    const s = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling' }));
    const a = get<Activity>(e, s.id);
    expect(a).toMatchObject({ type: 'wrestling', day: '2026-12-21' });
    for (const k of ['durationSec', 'startAt', 'intensity', 'rounds', 'kcal', 'distanceM']) expect(k in a).toBe(false);
    const text = renderTraining(trainingFacts(e.allRecords(), { today: '2026-12-21', now: NOW, tz: TZ, dayStart: 0 })).join('\n');
    expect(text).toContain('2026-12-21 wrestling, length not logged');
    expect(text).not.toMatch(/NaN|undefined/);
    await e.undo(s.undo);
    expect(e.all('activity')).toHaveLength(0);
  });
  it('90 minutes logged at 00:20 is the evening before', async () => {
    const now = ms('2026-12-22T00:20:00+01:00');
    const { e } = await at(now);
    const s = await save(e, logActivity(ctx(e, now), { type: 'wrestling', minutes: 90, intensity: 3, rounds: 6 }));
    expect(get<Activity>(e, s.id)).toMatchObject({ day: '2026-12-21', durationSec: 5400, intensity: 3, rounds: 6 });
  });
  it('a run with a distance and a time', async () => {
    const { e } = await at();
    const r = logActivity(ctx(e, NOW), { type: 'run', distance: { value: 5.2 }, minutes: 28, when: { day: '2026-12-19', start: { h: 8, min: 0 } } });
    expect(r).toMatchObject({ action: { label: 'Logged run, 5.2 km, 28 min' } });
    const s = await save(e, r);
    expect(get<Activity>(e, s.id)).toMatchObject({ distanceM: 5200, durationSec: 1680, startAt: ms('2026-12-19T08:00:00+01:00'), day: '2026-12-19' });
    // another day keeps 08:00; "no idea when" takes the time off
    await save(e, fixActivity(ctx(e, NOW), s.id, { when: { day: '2026-12-18' } }));
    expect(get<Activity>(e, s.id)).toMatchObject({ startAt: ms('2026-12-18T08:00:00+01:00'), day: '2026-12-18' });
    await save(e, fixActivity(ctx(e, NOW), s.id, { minutes: null, when: { start: null } }));
    expect(get<Activity>(e, s.id).startAt).toBeUndefined();
    expect(get<Activity>(e, s.id).durationSec).toBeUndefined();
    expect(get<Activity>(e, s.id).day).toBe('2026-12-18');
  });
  it('refuses a practice that is not over yet, and one with no name', async () => {
    const { e } = await at();
    expect(logActivity(ctx(e, NOW), { type: 'wrestling', minutes: 90, when: { start: { h: 17, min: 0 } } })).toEqual({ ok: false, why: 'future' });
    expect(logActivity(ctx(e, NOW), { type: 'other' })).toEqual({ ok: false, why: 'name' });
    expect(logActivity(ctx(e, NOW), { type: 'wrestling', rounds: 2.5 })).toMatchObject({ field: 'rounds' });
    const s = await save(e, logActivity(ctx(e, NOW), { type: 'other', name: 'Football', when: { start: { h: 16, min: 0 } } }));
    expect(fixActivity(ctx(e, NOW), s.id, { minutes: 180 })).toEqual({ ok: false, why: 'future' });
    expect(fixActivity(ctx(e, NOW), s.id, { name: null })).toEqual({ ok: false, why: 'name' });
  });
  it('says only what is known', () => {
    expect(activityWords({ type: 'wrestling' }, 'da')).toBe('Brydning');
    expect(activityWords({ type: 'run', distanceM: 5250, durationSec: 1700 }, 'da')).toBe('Løb, 5,25 km, 28 min');
  });

  const watch = (over: object = {}): NewRecord => ({ id: 'w1', kind: 'activity', type: 'wrestling', at: ms('2026-12-21T16:00:00+01:00'), startAt: ms('2026-12-21T16:00:00+01:00'), day: '2026-12-21', durationSec: 5400, avgHr: 141, hcId: 'hc1', ...over } as NewRecord);
  it('knows the practice the watch already has, and adds the feel to it', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch() }, { op: 'create', record: watch({ id: 'w2', hcId: 'hc2', startAt: ms('2026-12-21T08:00:00+01:00'), at: ms('2026-12-21T08:00:00+01:00'), durationSec: 3600 }) }] });
    const mine = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', minutes: 80, intensity: 2, when: { start: { h: 16, min: 10 } } }));
    expect(samePractice(e.allRecords(), get<Activity>(e, mine.id))!.id).toBe('w1');
    const s = await save(e, addToActivity(ctx(e, NOW), 'w1', { minutes: 80, intensity: 2, rounds: 5, note: 'hard sparring' }, mine.id));
    // the watch's length stands; the feel is added; one practice left
    expect(get<Activity>(e, 'w1')).toMatchObject({ durationSec: 5400, avgHr: 141, intensity: 2, rounds: 5, note: 'hard sparring' });
    expect(e.all('activity').map((a) => a.id).sort()).toEqual(['w1', 'w2']);
    await e.undo(s.undo);
    expect(e.all('activity')).toHaveLength(3);
    expect(get<Activity>(e, 'w1').intensity).toBeUndefined();
  });
  it('a fix or a delete made from an old picture of the entry writes nothing', async () => {
    const { e } = await at();
    const [w, kg, waist, run] = [await save(e, logWater(ctx(e, NOW), { ml: 500 })), await save(e, logWeight(ctx(e, NOW), { value: 82 })),
      await save(e, logMeasurements(ctx(e, NOW), { values: { waist: 80 } })), await save(e, logActivity(ctx(e, NOW), { type: 'run', minutes: 30 }))];
    const old = ctx(e, NOW);
    for (const r of [fixWater(old, w.id, { ml: 750 }), fixWeight(old, kg.id, { value: 83 }), fixMeasurement(old, waist.id, { value: 81 }), fixActivity(old, run.id, { minutes: 40 })]) await save(e, r);
    const late = [fixWater(old, w.id, { ml: 250 }), fixWeight(old, kg.id, { value: 84 }), fixMeasurement(old, waist.id, { value: 82 }), fixActivity(old, run.id, { minutes: 50 }), ...[w, kg, waist, run].map((x) => removeEntry(old, x.id))];
    for (const r of late) expect((await e.commit((r as Extract<Logged, { ok: true }>).action)).status).toBe('failed');
    expect([get<Water>(e, w.id).ml, get<Bodyweight>(e, kg.id).kg, get<Measurement>(e, waist.id).cm, get<Activity>(e, run.id).durationSec]).toEqual([750, 83, 81, 2400]);
  });
  it('two typed practices on one day are two, and an evening one is not the morning one', async () => {
    const { e } = await at();
    const a = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling' }));
    await save(e, logActivity(ctx(e, NOW), { type: 'wrestling' }));
    expect(samePractice(e.allRecords(), get<Activity>(e, a.id))).toBeUndefined();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch() }] });
    expect(samePractice(e.allRecords(), get<Activity>(e, a.id))!.id).toBe('w1');
    const m = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', minutes: 60, when: { start: { h: 9, min: 0 } } }));
    expect(samePractice(e.allRecords(), get<Activity>(e, m.id))).toBeUndefined();
    // straight after one another is not the same one
    const n = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', minutes: 20, when: { start: { h: 17, min: 35 } } }));
    expect(samePractice(e.allRecords(), get<Activity>(e, n.id))).toBeUndefined();
  });
  it('football is not the yoga the watch has; a practice it could not name can be', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch({ type: 'other', name: 'Yoga' }) }] });
    const a = await save(e, logActivity(ctx(e, NOW), { type: 'other', name: 'Football' }));
    const football = () => get<Activity>(e, a.id), list = () => e.all('activity') as Activity[];
    expect(samePractice(e.allRecords(), football())).toBeUndefined();
    expect(practicesOf(list())).toHaveLength(2);
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch({ id: 'w2', type: 'other', name: 'football' }) }] });
    expect(samePractice(e.allRecords(), football())!.id).toBe('w2');
    const other = { ...get<Activity>(e, 'w1'), name: 'other' };
    expect(practicesOf([other, football()])).toHaveLength(1);
  });
  it('adding to a practice keeps its rules and every word', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch({ startAt: ms('2026-12-21T17:30:00+01:00'), durationSec: undefined, note: 'no pain' }) }] });
    expect(addToActivity(ctx(e, NOW), 'w1', { minutes: 90 })).toEqual({ ok: false, why: 'future' });
    await save(e, addToActivity(ctx(e, NOW), 'w1', { note: 'pain' }));
    expect(get<Activity>(e, 'w1').note).toBe('no pain\npain');
    expect(addToActivity(ctx(e, NOW), 'w1', { note: 'no pain\npain' })).toEqual({ ok: false, why: 'same' });
    // what the typed one already said comes along, not only what is said now
    const mine = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', intensity: 2, minutes: 25, note: 'left knee sore' }));
    await save(e, addToActivity(ctx(e, NOW), 'w1', { rounds: 5, note: 'cut short' }, mine.id));
    expect(get<Activity>(e, 'w1')).toMatchObject({ intensity: 2, rounds: 5, durationSec: 1500, note: 'no pain\npain\nleft knee sore\ncut short' });
  });
  it('the time he typed goes to a watch record that has none, and a move has to fit the day', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch({ startAt: undefined, durationSec: 3600 }) }] });
    const mine = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', when: { start: { h: 7, min: 15 } } }));
    await save(e, addToActivity(ctx(e, NOW), 'w1', {}, mine.id));
    expect(get<Activity>(e, 'w1')).toMatchObject({ startAt: ms('2026-12-21T07:15:00+01:00'), durationSec: 3600 });
    const night = ms('2026-12-22T00:20:00+01:00');
    const old = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', minutes: 90, when: { day: '2026-12-20' } }));
    expect(fixActivity(ctx(e, night), old.id, { when: { day: '2026-12-22' } })).toEqual({ ok: false, why: 'future' });
  });
  it('a merge made on an old copy never throws a correction away', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: watch() }] });
    const mine = await save(e, logActivity(ctx(e, NOW), { type: 'wrestling', rounds: 4 }));
    const merge = addToActivity(ctx(e, NOW), 'w1', {}, mine.id);
    await save(e, fixActivity(ctx(e, NOW), mine.id, { rounds: 6 }));
    if (!merge.ok) throw new Error(merge.why);
    expect((await e.commit(merge.action)).status).toBe('failed');
    expect(get<Activity>(e, mine.id)).toMatchObject({ rounds: 6 });
    expect(get<Activity>(e, mine.id).deleted).toBeUndefined();
    expect(get<Activity>(e, 'w1').rounds).toBeUndefined();
  });
  it('the practices of a day are the moved ones, not the usual week’s', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 2: ['wrestling'] } } as unknown as NewRecord }] });
    const m = move(e.allRecords(), { today: '2026-12-21', day: '2026-12-22', key: 'sport:wrestling', to: '2026-12-23', scope: 'once' });
    if (!m.ok) throw new Error(m.why);
    await e.commit({ type: m.type, label: m.label, ops: m.ops });
    expect(plannedPractices(e.allRecords(), '2026-12-22')).toEqual([]);
    const [p] = plannedPractices(e.allRecords(), '2026-12-23');
    const s = await save(e, logPractice(ctx(e, ms('2026-12-23T20:00:00+01:00')), p.id));
    expect(plannedPractices(e.allRecords(), '2026-12-23')[0].loggedId).toBe(s.id);
  });
  it('a workout logged from a one-day version counts for the routine it came from', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'copy', kind: 'routine', name: 'Push', items: [], basedOn: 'push', oneOff: '2026-12-21' } as unknown as NewRecord }] });
    const s = await save(e, logWorkout(ctx(e, NOW), { routineId: 'copy' }));
    expect(get<Session>(e, s.id).routineId).toBe('push');
  });
  it('of two runs planned on one day, the one tapped is done, with no time said (Codex, PR #199)', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['run'] }, sportTimes: { 1: { run: '08:00' } },
      extras: [{ id: 'x1', date: '2026-12-21', activity: 'run', time: '18:00' }] } as unknown as NewRecord }] });
    const [, evening] = plannedPractices(e.allRecords(), '2026-12-21');
    expect(evening.id).toBe('activity:2026-12-21:run:x1');
    const s = await save(e, logPractice(ctx(e, NOW), evening.id));
    expect(plannedPractices(e.allRecords(), '2026-12-21').map((p) => p.loggedId)).toEqual([undefined, s.id]);
    // changed to another sport, it is no longer that run
    await save(e, fixActivity(ctx(e, NOW), s.id, { type: 'walk' }));
    expect(plannedPractices(e.allRecords(), '2026-12-21').map((p) => p.loggedId)).toEqual([undefined, undefined]);
  });
  it('and it stays that run when the usual time changes after it (Codex, PR #199)', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['run'] }, sportTimes: { 1: { run: '08:00' } },
      extras: [{ id: 'x1', date: '2026-12-21', activity: 'run', time: '18:00' }] } as unknown as NewRecord }] });
    const s = await save(e, logPractice(ctx(e, NOW), 'activity:2026-12-21:run'));
    const later = setSportTime(e.allRecords(), { today: '2026-12-21', day: '2026-12-21', key: 'sport:run', time: '07:00', scope: 'weekly' });
    if (!later.ok) throw new Error(later.why);
    await e.commit({ type: later.type, label: later.label, ops: later.ops });
    expect(Object.fromEntries(dayPlan(e.allRecords(), '2026-12-21', '2026-12-21').items.map((i) => [i.time, i.by]))).toEqual({ '08:00': s.id, '18:00': undefined });
  });
  it('football has a place in the week: the watch\'s "Fodbold" ticks it, one tap logs it, and a run it really was is no football', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['football'] } } as unknown as NewRecord },
      { op: 'create', record: watch({ id: 'old', type: 'other', name: 'Fodbold', day: '2026-12-14', at: ms('2026-12-14T16:00:00+01:00'), startAt: ms('2026-12-14T16:00:00+01:00') }) }] });
    const seen = [...e.allRecords(), { ...get<Activity>(e, 'old'), id: 'now', day: '2026-12-21', at: NOW - 7200e3, startAt: NOW - 7200e3 }];
    expect(dayPlan(seen, '2026-12-21', '2026-12-21').items).toMatchObject([{ sport: 'football', state: 'done', by: 'now' }]);
    const [p] = plannedPractices(e.allRecords(), '2026-12-21');
    expect(p).toMatchObject({ id: 'activity:2026-12-21:football', last: { durationSec: 5400 } });
    const s = await save(e, logPractice(ctx(e, NOW, 'da'), p.id));
    expect(get<Activity>(e, s.id)).toMatchObject({ type: 'other', name: 'Fodbold' });
    expect(plannedPractices(e.allRecords(), '2026-12-21')[0].loggedId).toBe(s.id);
    await save(e, fixActivity(ctx(e, NOW), s.id, { type: 'run' }));
    expect(get<Activity>(e, s.id)).toMatchObject({ type: 'run' });
    expect(get<Activity>(e, s.id).name).toBeUndefined();
    const d = await save(e, logActivity(ctx(e, NOW), { type: 'football', name: 'Cup final', minutes: 90 }));
    expect(get<Activity>(e, d.id).name).toBe('Football, Cup final');
    expect(plannedPractices(e.allRecords(), '2026-12-21')[0].loggedId).toBe(d.id);
  });
  it('one tap logs the practice the home shows', async () => {
    const { e } = await at();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['wrestling'] } } as unknown as NewRecord },
      { op: 'create', record: watch({ id: 'old', day: '2026-12-14', at: ms('2026-12-14T16:00:00+01:00'), startAt: ms('2026-12-14T16:00:00+01:00') }) }] });
    const [p] = plannedPractices(e.allRecords(), '2026-12-21');
    expect(p).toMatchObject({ id: 'activity:2026-12-21:wrestling', type: 'wrestling', last: { durationSec: 5400 } });
    expect(p.loggedId).toBeUndefined();
    const s = await save(e, logPractice(ctx(e, NOW), p.id));
    expect(get<Activity>(e, s.id).durationSec).toBeUndefined(); // the last one's length is only a hint
    expect(plannedPractices(e.allRecords(), '2026-12-21')[0].loggedId).toBe(s.id);
    expect(plannedPractices(e.allRecords(), '2026-12-22')).toEqual([]);
    expect(logPractice(ctx(e, NOW), 'activity:2026-12-21:chess')).toEqual({ ok: false, why: 'missing' });
  });
  it('the practices to log are the week as it was changed: moved, skipped, in a break, and an extra one (Codex)', async () => {
    const { e } = await at();
    const plan = (o: object) => ({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['wrestling'] }, ...o }) as unknown as NewRecord;
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: plan({ extras: [{ id: 'px1', date: '2026-12-21', activity: 'run' }, { id: 'px2', date: '2026-12-22', activity: 'wrestling' }], sportOff: [{ date: '2026-12-21', type: 'wrestling' }] }) }] });
    const on = (day: string) => plannedPractices(e.allRecords(), day);
    expect(on('2026-12-21').map((p) => p.id)).toEqual(['activity:2026-12-21:run:px1']);
    expect(on('2026-12-22').map((p) => p.type)).toEqual(['wrestling']);
    const s = await save(e, logPractice(ctx(e, NOW), 'activity:2026-12-21:run:px1'));
    expect(get<Activity>(e, s.id)).toMatchObject({ type: 'run', day: '2026-12-21' });
    expect(on('2026-12-21')[0].loggedId).toBe(s.id);
    await e.commit({ type: 't', label: 't', ops: [{ op: 'update', id: 'plan', set: { pauses: [{ id: 'z', from: '2026-12-22', to: '2026-12-29', reason: 'sick' }] } }] });
    expect(on('2026-12-22')).toEqual([]);
    expect(on('2026-12-28')).toEqual([]);
  });
});

describe('water in one tap', () => {
  it('offers the glasses he really uses, the most used first', async () => {
    const { e, c } = await at();
    const drink = async (ml: number, times: number) => { for (let i = 0; i < times; i++) { c.tick(60_000); await save(e, logWater(ctx(e, c.now()), { ml })); } };
    expect(glasses(e.allRecords())).toEqual([250, 500, 150]);
    await drink(400, 1);
    expect(glasses(e.allRecords())).toEqual([250, 500, 150]); // one glass is no habit yet
    await drink(400, 2);
    expect(glasses(e.allRecords())).toEqual([400, 250, 500]);
    await drink(330, 4); await drink(700, 1);
    expect(glasses(e.allRecords())).toEqual([330, 400, 250]);
    await drink(500, 30); // an old habit fades
    expect(glasses(e.allRecords())).toEqual([500, 250, 150]);
  });
});

describe('a night written down by hand', () => {
  const night = (e: Engine) => e.all('healthDay') as HealthDay[];
  it('is one number for the day, beside what the watch has, and goes away again', async () => {
    const { e } = await at();
    await e.commit({ type: 'seed', label: 'seed', ops: [{ op: 'create', record: { id: 'hd1', kind: 'healthDay', day: '2026-12-21', steps: 5000, sleepMin: 300, sleepStart: ms('2026-12-21T01:00:00+01:00'), sleepEnd: ms('2026-12-21T06:00:00+01:00'), deepMin: 40, awakeMin: 12 } as NewRecord }] });
    const one = logSleep(ctx(e, NOW), { minutes: 450 });
    const { undo } = await save(e, one);
    expect(one).toMatchObject({ action: { label: 'Slept 7 h 30 min' } });
    expect(night(e)).toHaveLength(1);
    expect(night(e)[0]).toMatchObject({ steps: 5000, sleepMin: 450, sleepSaid: true });
    // what the watch saw stays underneath; whether it is shown with their number is for src/health/sleep.ts
    expect(night(e)[0]).toMatchObject({ deepMin: 40, awakeMin: 12 });
    expect(logSleep(ctx(e, NOW), { minutes: 450 })).toMatchObject({ ok: false, why: 'same' });
    expect(dayLog(e.allRecords(), '2026-12-21').slept).toMatchObject({ sleepMin: 450 });
    await e.undo(undo);
    expect(night(e)[0]).toMatchObject({ sleepMin: 300, deepMin: 40 });
    expect(dayLog(e.allRecords(), '2026-12-21')).not.toHaveProperty('slept');
    expect(night(e)[0]).not.toHaveProperty('sleepSaid');
  });
  it('an earlier day, in Danish, and taken away without touching the steps', async () => {
    const { e } = await at();
    await e.commit({ type: 'seed', label: 'seed', ops: [{ op: 'create', record: { id: 'hd1', kind: 'healthDay', day: '2026-12-19', steps: 5000 } as NewRecord }] });
    const made = logSleep(ctx(e, NOW, 'da'), { minutes: 480, day: '2026-12-19' });
    await save(e, made);
    expect(made).toMatchObject({ id: 'hd1', action: { label: 'Sov 8 t' } });
    await save(e, logSleep(ctx(e, NOW), { minutes: null, day: '2026-12-19' }));
    expect(night(e)[0]).toMatchObject({ steps: 5000 });
    expect(night(e)[0]).not.toHaveProperty('sleepMin');
    // a number from the watch is not theirs to take away here
    await e.commit({ type: 'seed', label: 'seed', ops: [{ op: 'create', record: { id: 'hd2', kind: 'healthDay', day: '2026-12-18', sleepMin: 400 } as NewRecord }] });
    expect(logSleep(ctx(e, NOW), { minutes: null, day: '2026-12-18' })).toMatchObject({ ok: false, why: 'missing' });
  });
  it('a nap goes beside the night, on top of the naps before it, and never stands in for the night', async () => {
    const { e } = await at();
    await save(e, logSleep(ctx(e, NOW), { minutes: 40, napMin: 40 }));
    expect(night(e)[0]).toMatchObject({ napOwnMin: 40 });
    expect(night(e)[0]).not.toHaveProperty('sleepMin');
    expect(dayLog(e.allRecords(), '2026-12-21')).not.toHaveProperty('slept');
    await save(e, logSleep(ctx(e, NOW), { minutes: 450 }));
    await save(e, logSleep(ctx(e, NOW), { minutes: 20, napMin: 20 }));
    expect(night(e)[0]).toMatchObject({ sleepMin: 450, sleepSaid: true, napOwnMin: 60 });
  });
  it('up before the day starts, it is this morning’s night: by its day, and by itself once the watch has it', async () => {
    const { e } = await at(), early = ms('2026-12-21T03:45:00+01:00');
    await e.commit({ type: 'seed', label: 'seed', ops: [{ op: 'create', record: settings({ dayStartHour: 4 }) }] });
    expect(logSleep(ctx(e, early), { minutes: 270 })).toMatchObject({ action: { ops: [{ record: { day: '2026-12-20' } }] } });
    expect(logSleep(ctx(e, early), { minutes: 270, day: '2026-12-21' })).toMatchObject({ action: { ops: [{ record: { day: '2026-12-21' } }] } });
    await e.commit({ type: 'seed', label: 'seed', ops: [{ op: 'create', record: { id: 's1', kind: 'sleep', start: ms('2026-12-20T23:00:00+01:00'), end: ms('2026-12-21T03:40:00+01:00'), minutes: 275, source: 'watch' } as unknown as NewRecord }] });
    expect(logSleep(ctx(e, early), { minutes: 240 })).toMatchObject({ action: { ops: [{ record: { day: '2026-12-21' } }] } });
  });
  it('keeps between which hours it was, the evening before too', async () => {
    const { e } = await at();
    await save(e, logSleep(ctx(e, NOW), { minutes: 435, from: { asleep: 1410, up: 405 } }));
    expect(night(e)[0]).toMatchObject({ sleepMin: 435, sleepStart: ms('2026-12-20T23:30:00+01:00'), sleepEnd: ms('2026-12-21T06:45:00+01:00') });
    await save(e, logSleep(ctx(e, NOW), { minutes: 380, from: { asleep: 25, up: 405 } }));
    expect(night(e)[0]).toMatchObject({ sleepMin: 380, sleepStart: ms('2026-12-21T00:25:00+01:00') });
  });
  it('taken away again leaves no empty day behind, and leaves alone what else the day knows', async () => {
    const { e } = await at(), one = { minutes: 435, from: { asleep: 1410, up: 405 } };
    await save(e, logSleep(ctx(e, NOW), one));
    await save(e, logSleep(ctx(e, NOW), { minutes: null }));
    expect(night(e)).toEqual([]);
    await save(e, logSleep(ctx(e, NOW), { minutes: 20, napMin: 20 }));
    await save(e, logSleep(ctx(e, NOW), one));
    await save(e, logSleep(ctx(e, NOW), { minutes: null }));
    expect(night(e)).toMatchObject([{ napOwnMin: 20 }]);
    for (const k of ['sleepMin', 'sleepSaid', 'sleepStart', 'sleepEnd']) expect(night(e)[0]).not.toHaveProperty(k);
  });
  it('can be written down again after an Undo', async () => {
    const { e } = await at();
    const { undo } = await save(e, logSleep(ctx(e, NOW), { minutes: 450 }));
    await e.undo(undo);
    expect(night(e)).toEqual([]);
    await save(e, logSleep(ctx(e, NOW), { minutes: 420 }));
    expect(night(e)).toMatchObject([{ sleepMin: 420, sleepSaid: true }]);
  });
  it('refuses what no night can be, and a day that has not come', async () => {
    const { e } = await at();
    expect(logSleep(ctx(e, NOW), { minutes: 5 })).toMatchObject({ why: 'badNumber', field: 'minutes' });
    expect(logSleep(ctx(e, NOW), { minutes: 1200 })).toMatchObject({ why: 'badNumber' });
    expect(logSleep(ctx(e, NOW), { minutes: 400, day: '2026-12-22' })).toMatchObject({ why: 'future' });
  });
});
