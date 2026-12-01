import { describe, expect, it } from 'vitest';
import type { AnyRecord, Routine } from '../../src/engine/model';
import { mapOld } from '../../src/engine/importOld';
import { buildLift, lastTime, planFor, planFromDraft, tiles, today } from '../../src/app/day';
import { rotateOps, weightOps } from '../../src/app/store';
import { jonas } from '../engine/fixtures/jonas';

const TZ = 'Europe/Copenhagen';
// a Tuesday evening in Aarhus; the persona is built around it
const NOW = Date.parse('2026-12-01T19:30:00+01:00');
const recordsOf = (mode: 'push' | 'rest' = 'push', change?: (d: ReturnType<typeof jonas>) => void) => {
  const d = jonas({ now: NOW, today: mode }); change?.(d);
  return mapOld(d, { now: NOW, tz: TZ }).records;
};

describe('Today, from the records', () => {
  it('a planned day shows the routine with each set from last time, and +1 step where every set reached the top', () => {
    const t = today(recordsOf(), NOW, TZ);
    expect(t.day).toBe('2026-12-01');
    expect(t.mode).toBe('planned');
    expect(t.plan?.name).toBe('Push');
    const [bench, ohp] = t.plan!.lifts;
    // bench reached 8, 8, 8 at 80 kg (the top of 6-8): today is 82.5 kg back at the bottom of the range
    expect(bench).toMatchObject({ exerciseId: 'bench-press', barbell: true, step: 2.5, min: 20, progressed: true, best: { kg: 80, reps: 8 } });
    expect(bench.sets.map((s) => [s.kg, s.reps])).toEqual([[82.5, 6], [82.5, 6], [82.5, 6]]);
    expect(bench.sets[0].last).toEqual({ kg: 80, reps: 8 });
    // overhead press did 8, 7, 7: the same again, no jump
    expect(ohp.progressed).toBe(false);
    expect(ohp.sets.map((s) => [s.kg, s.reps])).toEqual([[47.5, 8], [47.5, 7], [47.5, 7]]);
    expect(t.routines.map((r) => [r.name, r.today])).toEqual([['Push', true], ['Pull', false], ['Legs', false]]);
  });

  it('last time keeps the real set times, so the race has a ghost; a session typed in afterwards has none', () => {
    const r = recordsOf();
    const last = today(r, NOW, TZ).plan!.last!;
    expect(last.day).toBe('2026-11-24');
    expect(last.sets).toBe(15);
    expect(last.setEnds).toHaveLength(15);
    expect(last.setEnds.every((t, i) => i === 0 || t > last.setEnds[i - 1])).toBe(true);
    expect(last.totalSec).toBeGreaterThan(last.setEnds.at(-1)!);
    // the same session with every set stamped at the end (how a typed-in session looks): no race
    const typed = r.map((x) => (x.kind === 'set' && x.done ? { ...x, done: { ...x.done, at: 0 } } : x)) as AnyRecord[];
    expect(lastTime(typed, { id: 'old:routine:push', name: 'Push' }, TZ)?.setEnds).toEqual([]);
    // an import with no set times stamps every set with the session's end: no race either
    const ses = new Map(r.filter((x) => x.kind === 'session').map((x) => [x.id, x as unknown as { endedAt: number }]));
    const slot = new Map(r.filter((x) => x.kind === 'slot').map((x) => [x.id, x as unknown as { sessionId: string }]));
    const stamped = r.map((x) => (x.kind === 'set' && x.done ? { ...x, done: { ...x.done, at: ses.get(slot.get(x.slotId)!.sessionId)!.endedAt } } : x)) as AnyRecord[];
    expect(lastTime(stamped, { id: 'old:routine:push', name: 'Push' }, TZ)).toMatchObject({ setEnds: [], totalSec: 0, sets: 15 });
  });

  it('a rest day points at the next session; no routines at all is its own state', () => {
    const t = today(recordsOf('rest'), NOW, TZ);
    expect(t.mode).toBe('rest');
    expect(t.plan).toBeNull();
    expect(t.next?.day).toBe('2026-12-02');
    expect(t.next?.plan.name).toBe('Push');
    expect(today([], NOW, TZ)).toMatchObject({ mode: 'none', plan: null, next: null, done: null, routines: [] });
  });

  it("today's finished session is done, with its bests worked out from the data (so a reload shows the same)", () => {
    const r = recordsOf('push', (d) => {
      const start = Date.parse('2026-12-01T17:00:00+01:00');
      const set = (id: string, kg: number, reps: number, min: number) => ({ id, type: 'working', weightKg: kg, reps, done: true, completedAt: start + min * 60e3 });
      (d.sessions as unknown[]).push({ id: 'ses-today', name: 'Push', routineId: 'push', date: '2026-12-01', startedAt: start, endedAt: start + 50 * 60e3, pausedMs: 0, status: 'done',
        exercises: [{ id: 'tx', exerciseId: 'bench-press', sets: [set('t1', 82.5, 8, 5), set('t2', 82.5, 6, 9), set('t3', 85, 7, 13)] }] });
    });
    const t = today(r, NOW, TZ);
    expect(t.done).toMatchObject({ name: 'Push', mins: 50, volume: 82.5 * 8 + 82.5 * 6 + 85 * 7 });
    // 82.5 × 8 beats 80 × 8; 82.5 × 6 does not beat 82.5 × 8; 85 × 7 beats it again
    expect(t.done!.sets.map((s) => s.best)).toEqual([true, false, true]);
    expect(t.done!.bests).toBe(2);
  });

  it('an assisted lift moves on by taking help away, and never counts as a best', () => {
    const r = recordsOf('push', (d) => {
      const set = (id: string, kg: number, reps: number, at: number) => ({ id, type: 'working', weightKg: kg, reps, done: true, completedAt: at });
      const add = (id: string, date: string, kg: number) => {
        const start = Date.parse(`${date}T17:00:00+01:00`);
        (d.sessions as unknown[]).push({ id, name: 'Pull-ups', date, startedAt: start, endedAt: start + 20 * 60e3, pausedMs: 0, status: 'done',
          exercises: [{ id: `${id}-x`, exerciseId: 'assisted-pull-up', sets: [set(`${id}1`, kg, 10, start + 3 * 60e3), set(`${id}2`, kg, 10, start + 6 * 60e3), set(`${id}3`, kg, 10, start + 9 * 60e3)] }] });
      };
      add('ap-1', '2026-11-20', 42.5); add('ap-2', '2026-11-27', 40);
      add('ap-today', '2026-12-01', 45); // more help today: heavier on the stack, but easier
    });
    const l = buildLift(r.filter((x) => !(x.kind === 'session' && x.id.includes('ap-today'))), 'assisted-pull-up', { workingSets: 3, repMin: 6, repMax: 10, restSec: 90 });
    // 40 kg of help, every set at the top of 6-10: today 37.5 kg of help, back at the bottom of the range
    expect(l).toMatchObject({ assisted: true, best: null, progressed: true });
    expect(l.sets.map((s) => [s.kg, s.reps])).toEqual([[37.5, 6], [37.5, 6], [37.5, 6]]);
    expect(today(r, NOW, TZ).done).toMatchObject({ name: 'Pull-ups', bests: 0 });
  });

  it('a timed exercise (a plank with no target) stays out of the lifting workout rather than become 0 kg × 8', () => {
    const item = (id: string, exerciseId: string) => ({ id, exerciseId, warmupSets: 0, workingSets: 3, repMin: 6, repMax: 8, restSec: 90 });
    const routine = { id: 'r', kind: 'routine', name: 'Core', items: [item('a', 'bench-press'), item('b', 'plank')] } as unknown as Routine;
    expect(planFor(recordsOf(), routine, TZ).lifts.map((l) => l.exerciseId)).toEqual(['bench-press']);
  });

  it('a lift never done starts at the empty bar (barbell) or nothing, at the bottom of the range', () => {
    expect(buildLift([], 'back-squat', { workingSets: 3, repMin: 5, repMax: 8, restSec: 180 }).sets).toEqual([
      { kg: 20, reps: 5, last: null }, { kg: 20, reps: 5, last: null }, { kg: 20, reps: 5, last: null }]);
    expect(buildLift([], 'lateral-raise', { workingSets: 2, repMin: 12, repMax: 15, restSec: 60 })).toMatchObject({ barbell: false, min: 0, best: null, sets: [{ kg: 0, reps: 12 }, { kg: 0, reps: 12 }] });
  });

  it('a workout left open comes back with what was logged and what was planned', () => {
    const r = recordsOf();
    const session = { id: 'open', kind: 'session', name: 'Push', routineId: 'old:routine:push', startedAt: NOW - 600e3, at: NOW - 600e3, state: 'active', events: [], pausedMs: 0 } as unknown as Parameters<typeof planFromDraft>[1]['session'];
    const { plan, logs } = planFromDraft(r, { session, snap: { name: 'Push', lifts: [{ exerciseId: 'bench-press', restSec: 150, sets: [{ kg: 82.5, reps: 6, done: true }, { kg: 82.5, reps: 6, done: false }] }] } }, TZ);
    expect(logs).toEqual([[[82.5, 6], undefined]]);
    expect(plan.lifts[0].sets.map((s) => s.last)).toEqual([{ kg: 80, reps: 8 }, { kg: 80, reps: 8 }]);
    expect(plan.last?.day).toBe('2026-11-24');
  });

  it('a resumed workout keeps the bests it already set, so the same set is not celebrated twice', () => {
    const r = recordsOf();
    const session = { id: 'open', kind: 'session', name: 'Push', routineId: 'old:routine:push', startedAt: NOW - 600e3, at: NOW - 600e3, state: 'active', events: [], pausedMs: 0 } as unknown as Parameters<typeof planFromDraft>[1]['session'];
    const set = (kg: number, reps: number, done: boolean) => ({ kg, reps, done });
    const { plan, flags } = planFromDraft(r, { session, snap: { name: 'Push', lifts: [{ exerciseId: 'bench-press', restSec: 150, sets: [set(82.5, 6, true), set(85, 8, true), set(85, 8, true)] }] } }, TZ);
    // 82.5 × 6 does not beat 80 × 8; 85 × 8 does; the same 85 × 8 again does not
    expect(flags).toEqual([{ li: 0, si: 1, prev: { kg: 80, reps: 8 } }]);
    expect(plan.lifts[0].best).toEqual({ kg: 85, reps: 8 });
  });
});

describe('the three numbers on Today', () => {
  it('sleep, protein and weight come from the records, never a guess', () => {
    const t = tiles(recordsOf(), NOW, TZ);
    expect(t.sleep?.hours).toBeCloseTo(452 / 60, 5);
    expect(t.sleep?.series).toHaveLength(7);
    expect(t.protein).toMatchObject({ g: 27, target: 170, kcal: 278, kcalTarget: 2600 });
    expect(t.protein.foods.map((f) => f.name)).toEqual(['Skyr', 'Oats']);
    expect(t.protein.series).toHaveLength(7);
    expect(t.weight).toMatchObject({ kg: 82.3, day: '2026-11-30' });
    expect(t.weight?.series.length).toBeLessThanOrEqual(14);
    expect(t.weight?.weekDelta).not.toBeNull();
  });

  it('with nothing logged, each number is empty rather than made up', () => {
    const t = tiles([], NOW, TZ);
    expect(t.sleep).toBeNull();
    expect(t.weight).toBeNull();
    expect(t.protein).toMatchObject({ g: 0, target: null, foods: [] });
  });

  it('the latest weigh-in of a day counts, and a weigh-in saved from Today is a real record', () => {
    const r = recordsOf();
    const ops = weightOps('w-new', 81.9, NOW, '2026-12-01');
    expect(ops).toHaveLength(1);
    const added = [...r, (ops[0] as { record: AnyRecord }).record];
    expect(tiles(added, NOW, TZ).weight).toMatchObject({ kg: 81.9, day: '2026-12-01' });
  });
});

describe('a rotation plan', () => {
  it('moves on to the next routine only when the one it pointed at is finished', () => {
    const plan = { id: 'plan', kind: 'plan', mode: 'rotation', weekly: {}, rotation: { order: ['a', 'b', 'c'], pointer: 2, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as unknown as AnyRecord;
    expect(rotateOps([plan], 'c')).toEqual([{ op: 'update', id: 'plan', set: { rotation: { order: ['a', 'b', 'c'], pointer: 0, perWeek: 3 } } }]);
    expect(rotateOps([plan], 'a')).toEqual([]);
    expect(rotateOps([plan], null)).toEqual([]);
  });
});
