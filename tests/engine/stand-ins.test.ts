import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../src/engine/data/exercises';
import type { AnyRecord } from '../../src/engine/model';
import { canDo, gearIn, patternOf, planCheck, standIns } from '../../src/engine/stand-ins';

const it1 = (exerciseId: string, workingSets = 3) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets, repMin: 6, repMax: 10, restSec: 120 });
const routine = (id: string, name: string, ...items: ReturnType<typeof it1>[]) => ({ id, kind: 'routine', name, items, at: 0, tz: 'Europe/Copenhagen', rev: 1, updatedAt: 0 }) as unknown as AnyRecord & { items: never[] };
const plan = (weekly: Record<number, string>) => ({ id: 'plan', kind: 'plan', mode: 'weekly', weekly, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {}, at: 0, tz: 'Europe/Copenhagen', rev: 1, updatedAt: 0 }) as unknown as AnyRecord;
const did = (exerciseId: string, day: string): AnyRecord[] => {
  const at = Date.parse(`${day}T17:00:00+01:00`), base = { at, tz: 'Europe/Copenhagen', rev: 1, updatedAt: at, day }, s = `s-${exerciseId}-${day}`;
  return [{ ...base, id: s, kind: 'session', name: 'W', state: 'finished', startedAt: at, endedAt: at + 3_600_000, pausedMs: 0 }, { ...base, id: `${s}.x`, kind: 'slot', sessionId: s, exerciseId, order: 0 },
    { ...base, id: `${s}.t`, kind: 'set', sessionId: s, slotId: `${s}.x`, order: 0, type: 'working', done: { kg: 30, reps: 10, at } }] as unknown as AnyRecord[];
};
const ids = (r: AnyRecord[], x: string, o = {}) => standIns(r, x, { limit: 40, ...o }).map((s) => s.id);
const place = (list: string[], x: string) => { const k = list.indexOf(x); return k < 0 ? Infinity : k; };

describe('stand-ins', () => {
  it('the same movement at the same angle comes before the same muscle', () => {
    expect(ids([], 'chest-fly-cable').slice(0, 2)).toEqual(['db-fly', 'pec-deck']);
    // a row for a row, a pulldown for a pull-up
    for (const x of ['pendlay-row', 'one-arm-db-row', 'chest-supported-row']) expect(place(ids([], 'barbell-row'), x)).toBeLessThan(place(ids([], 'barbell-row'), 'lat-pulldown'));
    expect(place(ids([], 'pull-up'), 'chin-up')).toBeLessThan(place(ids([], 'pull-up'), 'barbell-row'));
    expect(place(ids([], 'romanian-deadlift'), 'good-morning')).toBeLessThan(place(ids([], 'romanian-deadlift'), 'leg-curl'));
  });
  it('one they know wins between two alike, and only as long as it is alike', () => {
    expect(ids(did('pec-deck', '2026-12-01'), 'chest-fly-cable')[0]).toBe('pec-deck');
    expect(standIns(did('pec-deck', '2026-12-01'), 'chest-fly-cable')[0]).toMatchObject({ same: true, last: '2026-12-01' });
    expect(['db-fly', 'pec-deck']).toContain(ids(did('machine-chest-press', '2026-12-01'), 'chest-fly-cable')[0]);
  });
  it('never one the routine has, and lower when another day has it already', () => {
    const push = routine('push', 'Push', it1('bench-press'), it1('db-fly')), arms = routine('arms', 'Arms', it1('pec-deck'));
    const got = standIns([push, arms], 'chest-fly-cable', { routine: push as never, limit: 40 });
    expect(got.map((x) => x.id)).not.toContain('db-fly');
    expect(got[0].id).not.toBe('pec-deck');
    expect(got.find((x) => x.id === 'pec-deck')!.alsoIn).toEqual(['Arms']);
  });
  it('only what can be done with the gear at hand', () => {
    const at = standIns([], 'bench-press', { gear: { has: ['dumbbell'] }, limit: 40 });
    expect(at.length).toBeGreaterThan(2);
    expect(at.every((x) => x.equipment.some((q) => q === 'dumbbell' || q === 'bodyweight'))).toBe(true);
    expect(at.map((x) => x.id)).toContain('db-bench-press');
  });
  it('reads what a place has, in both languages', () => {
    expect(gearIn('dumbbells')).toEqual({ has: ['dumbbell'] });
    expect(gearIn('machines and cables')).toEqual({ has: ['machine', 'cable'] });
    expect(gearIn('håndvægte og elastikker, uden bænk')).toEqual({ has: ['dumbbell', 'band'], noBench: true });
    expect(gearIn('nothing')).toEqual({ has: [], noBench: true });
    expect(gearIn('a pull-up bar')).toEqual({ has: [], bar: true, noBench: true });
    expect(gearIn('hotel gym')).toBeUndefined();
    const can = (id: string, gear: string) => canDo(CATALOG.find((x) => x.id === id)!, gearIn(gear)!);
    expect([can('db-bench-press', 'dumbbells'), can('db-bench-press', 'dumbbells, no bench'), can('one-arm-db-row', 'dumbbells, no bench')]).toEqual([true, false, true]);
    expect([can('pull-up', 'dumbbells'), can('pull-up', 'dumbbells and a pull-up bar'), can('push-up', 'nothing'), can('bench-press', 'dumbbells')]).toEqual([false, true, true, false]);
  });
  it('never a shrug for a pulldown or a press for a face pull', () => {
    const first = (id: string, gear: string) => standIns([], id, { gear: gearIn(gear)! }).map((x) => x.id);
    expect(first('lat-pulldown', 'dumbbells, no bench')).not.toContain('shrug');
    expect(first('face-pull', 'nothing')).toEqual([]);
    expect(first('lateral-raise', 'bands')).not.toContain('cable-external-rotation');
  });
  it('every exercise with a like has one, never itself, and never a plank for a crunch', () => {
    for (const x of CATALOG) {
      const got = standIns([], x.id);
      expect(got.map((s) => s.id), x.id).not.toContain(x.id);
      expect(new Set(got.map((s) => s.id)).size, x.id).toBe(got.length);
      const timed = (t: string) => t === 'duration' || t === 'distance';
      for (const s of got) { const y = CATALOG.find((c) => c.id === s.id)!; expect(y.muscles[0], x.id).toBe(x.muscles[0]); expect(timed(y.logType), `${x.id} ${y.id}`).toBe(timed(x.logType)); }
    }
    expect(standIns([], 'no-such-thing')).toEqual([]);
  });
  it('a row and a pulldown are different things, two flat presses are not', () => {
    const of = (id: string) => patternOf(CATALOG.find((x) => x.id === id)!);
    expect(of('barbell-row')).not.toBe(of('lat-pulldown'));
    expect(of('bench-press')).toBe(of('db-bench-press'));
    expect(of('bench-press')).not.toBe(of('incline-db-press'));
    expect(of('lateral-raise')).not.toBe(of('rear-delt-fly'));
    expect(of('overhead-tricep-ext')).not.toBe(of('tricep-pushdown'));
  });
});

describe('what the plan repeats and leaves out', () => {
  it('names two of the same in one routine, and the muscles with nothing', () => {
    const r = [routine('push', 'Push', it1('bench-press', 4), it1('db-bench-press'), it1('lateral-raise')), routine('pull', 'Pull', it1('barbell-row'), it1('lat-pulldown')), plan({ 1: 'push', 4: 'pull' })];
    const c = planCheck(r);
    expect(c.twice).toEqual([{ routine: 'Push', exerciseIds: ['bench-press', 'db-bench-press'] }]);
    expect(c.sets).toMatchObject({ chest: 7, back: 6, biceps: 3, quads: 0 });
    expect(c.none).toEqual(['quads', 'hamstrings', 'glutes', 'calves', 'core']);
  });
  it('a routine on two days counts twice; without a fixed week no numbers are given', () => {
    const push = routine('push', 'Push', it1('bench-press'));
    expect(planCheck([push, plan({ 1: 'push', 4: 'push' })]).sets!.chest).toBe(6);
    expect(planCheck([push])).toEqual({ twice: [], none: [] });
    expect(planCheck([])).toEqual({ twice: [], none: [] });
  });
});
