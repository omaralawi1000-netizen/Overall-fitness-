import { describe, expect, it } from 'vitest';
import type { MemoryCard, Plan } from '../../src/engine/model';
import { goalView } from '../../src/progress/goals';
import { planned } from '../../src/progress/planned';
import { didItHappen, priorities, review } from '../../src/progress/review';
import { at, Log, plus } from './log';

const MON = '2026-10-05', TUE = plus(MON, 1), WED = plus(MON, 2), FRI = plus(MON, 4), SAT = plus(MON, 5), NEXT = plus(MON, 7);
const bench = { 'bench-press': [[80, 8], [80, 8], [80, 8]] as [number, number][] };
/** Push Monday, Pull Wednesday, Legs Friday, wrestling Saturday; the plan was made `made`. */
function planLog(o: Partial<Plan> = {}, made = '2026-09-01') {
  const l = new Log(NEXT);
  for (const id of ['push', 'pull', 'legs']) l.put({ id, kind: 'routine', name: id[0].toUpperCase() + id.slice(1), items: [{ id: `i-${id}`, exerciseId: 'bench-press', warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 }] });
  l.put({ id: 'plan', kind: 'plan', createdAt: at(made), mode: 'weekly', weekly: { 0: null, 1: 'push', 2: null, 3: 'pull', 4: null, 5: 'legs', 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 6: ['wrestling'] }, ...o });
  return l;
}

describe('planned against done', () => {
  it('counts what is done, still ahead and not logged, and never calls that missed', () => {
    const l = planLog();
    l.workout(MON, bench, { routineId: 'push' });
    expect(planned(l.read(FRI, '09:00'), MON)).toEqual({ planned: 4, done: 1, toDo: 2, off: 0, notLogged: 1, names: [{ en: 'Pull', da: 'Pull' }], paused: false });
    expect(planned(l.read(), MON)).toMatchObject({ planned: 4, done: 1, toDo: 0, notLogged: 3, names: [{ en: 'Wrestling', da: 'Brydning' }, { en: 'Legs', da: 'Legs' }, { en: 'Pull', da: 'Pull' }] });
    expect(planned(l.read(), NEXT)).toMatchObject({ planned: 4, done: 0, toDo: 4 });
  });

  it('done a day late, another workout instead, and one logged with only its day are all done', () => {
    const l = planLog();
    l.workout(TUE, bench, { routineId: 'push' });
    l.workout(WED, bench, { routineId: 'legs' });
    l.workout(FRI, bench, { routineId: 'legs', dayOnly: true });
    l.practice(SAT);
    expect(planned(l.read(), MON)).toMatchObject({ planned: 4, done: 4, notLogged: 0, names: [] });
  });

  it('no plan, and weeks before there was one, are null; from the middle of a week only its days count', () => {
    expect(planned(new Log(NEXT).read(), MON)).toBeNull();
    const l = planLog({}, '2026-10-08');
    expect(planned(l.read(), plus(MON, -7))).toBeNull();
    expect(planned(l.read(), MON)).toMatchObject({ planned: 2, notLogged: 2 });
  });

  it('a break owes nothing, keeps the weeks in a row, and gives nothing to work on', () => {
    const l = planLog({ pauses: [{ id: 'p', from: NEXT, to: plus(NEXT, 6), reason: 'travel' }] } as never);
    for (const d of [-14, -10, -7, -3, 0, 2]) l.workout(plus(MON, d), bench, { routineId: 'push' });
    expect(planned(l.read(plus(NEXT, 7)), NEXT)).toMatchObject({ planned: 0, notLogged: 0, paused: true });
    expect(review(l.read(plus(NEXT, 7)), NEXT).streak.weeks).toBe(3);
    expect(priorities(l.read(), MON)).toEqual([]);
  });

  it('a week with a break in it is no failed week for a goal of so many a week, and nobody is behind on holiday', () => {
    const l = planLog({ pauses: [{ id: 'p', from: NEXT, to: plus(NEXT, 6), reason: 'travel' }] } as never);
    for (const d of [0, 2, 4, 14, 16, 18]) l.workout(plus(MON, d), bench, { routineId: 'push' });
    const card = { id: 'g', kind: 'memory', text: '3 a week', topic: 'goal', validFrom: MON, goal: { metric: 'other', weekly: 'any', target: 3, startDate: MON } } as unknown as MemoryCard;
    expect(goalView(l.read(plus(NEXT, 14)), card)).toMatchObject({ weeksHit: { hit: 2, of: 2 } });
    expect(goalView(l.read(plus(NEXT, 6)), card)).toMatchObject({ now: 0, pace: 'cantJudge', why: 'paused', weeksHit: { hit: 1, of: 1 } });
    expect(goalView(l.read(plus(MON, 6)), card)).toMatchObject({ now: 3, pace: 'reached' });
  });

  it('one workout never settles two sessions', () => {
    const l = planLog({ weekly: { 0: null, 1: 'pull', 2: null, 3: null, 4: null, 5: 'pull', 6: null }, activities: {} });
    l.workout(MON, bench, { routineId: 'pull' });
    l.workout(SAT, bench, { routineId: 'pull' });
    const t = l.read(plus(NEXT, 7));
    expect(planned(t, MON)!.done + planned(t, NEXT)!.done).toBe(2);
    const r = planLog({ mode: 'rotation', rotation: { order: ['push', 'pull'], pointer: 0, perWeek: 3 }, activities: {}, overrides: [{ date: MON, routineId: 'pull' }] });
    r.workout(TUE, bench, { routineId: 'pull' });
    expect(planned(r.read(), MON)).toMatchObject({ done: 1 });
  });

  it('done late in the place of another, a workout is one of the two, and the other is still open', () => {
    const l = planLog({ activities: {} });
    l.workout(WED, bench, { routineId: 'push' });
    expect(planned(l.read(WED), MON)).toMatchObject({ planned: 3, done: 1, toDo: 2, notLogged: 0 });
    expect(planned(l.read(FRI, '09:00'), MON)).toMatchObject({ planned: 3, done: 1, toDo: 1, notLogged: 1, names: [{ en: 'Pull' }] });
    // the same across two weeks
    const late = planLog({ activities: {}, weekly: { 0: null, 1: 'pull', 2: null, 3: null, 4: null, 5: 'push', 6: null } });
    late.workout(NEXT, bench, { routineId: 'push' });
    const t = late.read(plus(NEXT, 7));
    expect(planned(t, MON)).toMatchObject({ planned: 2, done: 1 });
    expect(planned(t, NEXT)).toMatchObject({ planned: 2, done: 0, notLogged: 2 });
  });

  it('a flexible rotation is held against how many a week, not against days', () => {
    const l = planLog({ mode: 'rotation', rotation: { order: ['push', 'pull', 'legs'], pointer: 0, perWeek: 3 }, activities: {} });
    l.workout(MON, bench, { routineId: 'push' });
    l.workout(FRI, bench, { routineId: 'pull' });
    expect(planned(l.read(SAT), MON)).toMatchObject({ planned: 3, done: 2, toDo: 1, notLogged: 0 });
    expect(planned(l.read(), MON)).toMatchObject({ planned: 3, done: 2, toDo: 0, notLogged: 1, names: [] });
  });

  it("a workout that catches up last week's set day is not one of this week's rotation too", () => {
    const l = planLog({ mode: 'rotation', rotation: { order: ['push', 'pull'], pointer: 0, perWeek: 3 }, activities: {}, overrides: [{ date: SAT, routineId: 'pull' }] });
    l.workout(NEXT, bench, { routineId: 'pull' });
    l.workout(plus(NEXT, 2), bench, { routineId: 'push' });
    const t = l.read(plus(NEXT, 7));
    expect(planned(t, MON)).toMatchObject({ planned: 4, done: 1 });
    expect(planned(t, NEXT)).toMatchObject({ planned: 3, done: 1, notLogged: 2 });
  });
});

describe('the review with a plan', () => {
  it('puts the ones not logged first, by name, and next week says whether they came', () => {
    const l = planLog();
    l.workout(MON, bench, { routineId: 'push' });
    l.practice(SAT);
    const [first] = priorities(l.read(), MON);
    expect(first).toEqual({ focus: { week: NEXT, kind: 'sessions', target: 4 }, now: 2, usual: 4, names: [{ en: 'Legs', da: 'Legs' }, { en: 'Pull', da: 'Pull' }] });
    expect(didItHappen(l.read(), first.focus)).toMatchObject({ outcome: 'running', now: 0 });
    for (const [d, r] of [[0, 'push'], [2, 'pull'], [4, 'legs']] as const) l.workout(plus(NEXT, d), bench, { routineId: r });
    expect(didItHappen(l.read(plus(NEXT, 7)), first.focus)).toEqual({ outcome: 'notLogged', now: 3 });
    l.practice(plus(NEXT, 5));
    expect(didItHappen(l.read(plus(NEXT, 7)), first.focus)).toEqual({ outcome: 'yes', now: 4 });
  });

  it('with no plan a week of only wrestling is never short of planned sessions', () => {
    const l = new Log(plus(MON, 28));
    for (const i of [0, 1, 2]) for (const d of [0, 2, 4]) l.workout(plus(MON, 7 * i + d), bench);
    for (const d of [21, 23, 25]) l.practice(plus(MON, d));
    expect(priorities(l.read(), plus(MON, 21)).map((p) => p.focus.kind)).not.toContain('sessions');
  });

  it('a yes with a plan that was taken away since can’t be judged', () => {
    const l = new Log(plus(NEXT, 7));
    l.workout(NEXT, bench);
    expect(didItHappen(l.read(), { week: NEXT, kind: 'sessions', target: 3 })).toEqual({ outcome: 'unknown' });
  });
});
