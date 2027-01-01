import { afterEach, describe, expect, it } from 'vitest';
import { buildFacts } from '../../src/coach/facts';
import type { Engine } from '../../src/engine/engine';
import type { MemoryCard } from '../../src/engine/model';
import { addGoal, changeGoal, endGoal, goalCards, goalProblem, goals, goalView, goalWeight, newDay, newNumber, removeGoal, withItsDay, type GoalInput } from '../../src/progress/goals';
import { readTraining } from '../../src/progress/read';
import { clock, fresh, TZ as ENGINE_TZ } from '../engine/helpers';
import { at, Log, plus, TZ } from './log';

const MON = '2026-10-05';
/** Save an action's records into a made-up log, as the engine would. */
function save(l: Log, g: GoalInput, day: string) {
  const op = addGoal(l.read(day), g, 'x').ops[0];
  if (op.op !== 'create') throw new Error('not a create');
  return l.put(op.record as never) as unknown as MemoryCard;
}
const view = (l: Log, c: MemoryCard, day = l.today) => goalView(l.read(day), c);
const bench = (o: Partial<GoalInput> = {}): GoalInput => ({ text: 'Bench 100', kind: 'lift', exerciseId: 'bench-press', target: 100, reps: 1, ...o });

describe('a lift goal', () => {
  const grow = (l: Log, n: number, step: number, from = MON) => { for (let i = 0; i < n; i++) l.workout(plus(from, i * 4), { 'bench-press': [[80 + i * step, 5]] }); };

  it('starts from the last six weeks, in kilos at the goal’s own reps', () => {
    const l = new Log('2026-10-20');
    l.workout('2026-10-06', { 'bench-press': [[80, 5]] });
    const c = save(l, bench({ target: 100, reps: 5 }), '2026-10-07');
    expect(c.goal!.start).toBe(93.3); // an estimated one-rep max, as old Aven saved it
    expect(view(l, c)).toMatchObject({ kind: 'lift', unit: 'kg', reps: 5, start: 80, now: 80, target: 100, percent: 0 });
  });

  it('early, then on pace, ahead or behind against its date, with the day it gets there', () => {
    const l = new Log('2026-11-20');
    grow(l, 10, 0.5);
    const near = save(l, bench({ by: '2026-11-27', target: 110 }), MON), fine = save(l, bench({ by: '2027-01-08', target: 105 }), MON), far = save(l, bench({ by: '2027-06-01', target: 105 }), MON);
    expect(view(l, fine, '2026-10-10')).toMatchObject({ pace: 'early', why: 'fewSessions' });
    expect(view(l, near).pace).toBe('behind');
    expect(view(l, far).pace).toBe('ahead');
    const v = view(l, fine);
    expect(v.pace).toBe('onPace');
    expect(v.perWeek).toBeCloseTo(1, 0);
    expect(v.eta! > '2026-12-20' && v.eta! < '2027-01-25').toBe(true);
    const open = save(l, bench({ target: 105 }), MON);
    expect(view(l, open)).toMatchObject({ pace: 'noDate', eta: v.eta });
  });

  it('ready when the estimate is there, reached only by a real set after it was set', () => {
    const l = new Log('2026-11-20');
    l.workout('2026-09-20', { 'bench-press': [[100, 1]] });
    grow(l, 5, 1);
    const c = save(l, bench({ target: 95 }), MON);
    expect(view(l, c)).toMatchObject({ pace: 'ready', percent: 99 });
    l.workout('2026-11-02', { 'bench-press': [[95, 1]] });
    expect(view(l, c)).toMatchObject({ pace: 'reached', reachedOn: '2026-11-02', percent: 100 });
  });

  it('a break, a wall, a passed date and a lift never done each say so', () => {
    const wall = new Log('2026-11-10');
    grow(wall, 8, 0);
    expect(view(wall, save(wall, bench({ by: '2026-12-24' }), MON)).pace).toBe('stuck');
    expect(view(wall, save(wall, bench({ by: '2026-11-01' }), MON)).pace).toBe('datePassed');
    expect(view(wall, save(wall, bench({ exerciseId: 'deadlift' }), MON))).toMatchObject({ pace: 'cantJudge', why: 'neverDone' });
    const rest = new Log('2026-12-02');
    grow(rest, 6, 1);
    rest.workout('2026-11-30', { 'bench-press': [[75, 5]] });
    expect(view(rest, save(rest, bench({ by: '2027-02-01' }), MON))).toMatchObject({ pace: 'cantJudge', why: 'break' });
  });

  it('only high reps give no estimate for a heavy goal', () => {
    const l = new Log('2026-11-10');
    for (let i = 0; i < 6; i++) l.workout(plus(MON, i * 4), { 'bench-press': [[50, 20]] });
    expect(view(l, save(l, bench(), MON))).toMatchObject({ pace: 'cantJudge', why: 'highReps' });
  });

  it('pull-ups by reps, with and without added weight, and a plank by seconds', () => {
    const l = new Log('2026-11-10');
    l.weigh('2026-11-01', 80);
    for (let i = 0; i < 6; i++) l.workout(plus(MON, i * 5), { 'pull-up': [{ reps: 6 + i }], plank: [{ durationSec: 60 + i * 5 }] });
    const reps = save(l, { text: '15 pull-ups', kind: 'lift', exerciseId: 'pull-up', reps: 15, by: '2026-12-10' }, MON);
    expect(view(l, reps)).toMatchObject({ unit: 'reps', load: 0, start: 6, now: 11, target: 15, pace: 'ahead' });
    const heavy = view(l, save(l, { text: '5 with 20 kg', kind: 'lift', exerciseId: 'pull-up', target: 20, reps: 5 }, MON));
    expect(heavy).toMatchObject({ unit: 'reps', load: 20, target: 5 });
    expect(heavy.now).toBeCloseTo(2.8, 0); // 80 kg × 11 is about as hard as 100 kg × 3
    expect(view(l, save(l, { text: '2 min plank', kind: 'lift', exerciseId: 'plank', target: 120 }, MON))).toMatchObject({ unit: 'sec', now: 85, target: 120, start: 60 });
  });
});

describe('one goal weight', () => {
  const old = (l: Log) => l.put({ id: 'settings', kind: 'settings', language: 'da', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {}, body: { goalWeightKg: 82 } } as never);
  it('is the goal itself; the number from old Aven only stands in until there has been one', () => {
    const l = new Log('2026-11-02');
    expect(goalWeight(l.read())).toBeUndefined();
    old(l);
    expect(goalWeight(l.read())).toEqual({ kg: 82 });
    const c = save(l, { text: 'Cut to 80 kg', kind: 'weight', target: 80 }, MON);
    expect(goalWeight(l.read())).toMatchObject({ kg: 80, card: { id: c.id } });
    // reached: the old 82 stays gone
    c.goal!.status = 'done'; c.goal!.endedOn = '2026-11-01';
    expect(goalWeight(l.read())).toBeUndefined();
  });
  it('its words follow a new number, and no other number in them', () => {
    expect(newNumber('Cut to 80 kg by 1/8', '80', '79.5')).toBe('Cut to 79.5 kg by 1/8');
    expect(newNumber('Ned på 82,5 kg', '82.5', '80')).toBe('Ned på 80 kg');
    expect(newNumber('From 180 to 80.5', '80', '79')).toBe('From 180 to 80.5');
    expect(newNumber('Leaner by summer', '80', '79')).toBe('Leaner by summer');
    expect(newNumber('Bench press 100 kg × 5', '× 5', '× 8')).toBe('Bench press 100 kg × 8');
  });
});

describe('a weight goal', () => {
  const cut = (l: Log, perWeek: number, days = 28, from = MON) => { for (let i = 0; i <= days; i += 2) l.weigh(plus(from, i), Math.round((84 + (perWeek / 7) * i) * 10) / 10); };

  it('says the same as the Coach once it is two weeks old, and is not judged before that', () => {
    for (const perWeek of [-0.9, -0.5, -0.1, 0.3]) {
      const l = new Log('2026-11-02');
      cut(l, perWeek);
      const c = save(l, { text: 'Down to 80', kind: 'weight', target: 80, by: '2026-11-30' }, MON);
      const coach = buildFacts(l.records, { now: at(l.today, '20:00'), tz: TZ }).goals[0];
      expect(view(l, c)).toMatchObject({ pace: coach.status, start: 84, target: 80, neededPerWeek: coach.neededKgPerWeek });
      expect(view(l, c, '2026-10-12')).toMatchObject({ pace: 'early', why: 'newGoal' });
    }
  });

  it('reached, date passed, no date, too few weigh-ins, none at all', () => {
    const l = new Log('2026-11-02');
    cut(l, -0.5);
    expect(view(l, save(l, { text: 'x', kind: 'weight', target: 83 }, MON))).toMatchObject({ pace: 'reached', percent: 100 });
    expect(view(l, save(l, { text: 'x', kind: 'weight', target: 70, by: '2026-10-30' }, MON)).pace).toBe('datePassed');
    const v = view(l, save(l, { text: 'x', kind: 'weight', target: 80 }, MON));
    expect(v).toMatchObject({ pace: 'noDate', perWeek: -0.5, percent: 50 });
    expect(v.eta).toBe('2026-11-30');
    const few = new Log('2026-11-02');
    few.weigh(MON, 84); few.weigh('2026-11-01', 83);
    expect(view(few, save(few, { text: 'x', kind: 'weight', target: 80, by: '2026-12-24' }, MON))).toMatchObject({ pace: 'cantJudge', why: 'fewWeighIns', now: 83 });
    const none = new Log('2026-11-02');
    expect(view(none, save(none, { text: 'x', kind: 'weight', target: 80 }, MON))).toMatchObject({ pace: 'cantJudge', why: 'noWeighIn' });
  });
});

describe('a weight goal reached and lost again', () => {
  const goal = (weights: [string, number][], over: Partial<GoalInput> = {}, from = 84) => {
    const l = new Log('2026-11-10');
    l.weigh(MON, from);
    weights.forEach(([d, kg]) => l.weigh(d, kg));
    const c = save(l, { text: 'x', kind: 'weight', target: 79, ...over }, MON);
    return { v: view(l, c), coach: buildFacts(l.records, { now: at(l.today, '20:00'), tz: TZ }).goals[0] };
  };
  it('follows the latest weigh-in, and still says when it was reached', () => {
    const { v, coach } = goal([['2026-10-20', 78.8], ['2026-11-09', 93.1]]);
    expect(v).toMatchObject({ now: 93.1, percent: 0, reachedOn: '2026-10-20' });
    expect(v.pace).not.toBe('reached');
    expect(coach).toMatchObject({ reachedOn: '2026-10-20', held: false });
    expect(coach.status).not.toBe('reached');
  });
  it('a normal day a little over it changes nothing, and back there is reached again', () => {
    expect(goal([['2026-10-20', 78.8], ['2026-11-09', 79.7]]).v).toMatchObject({ pace: 'reached', percent: 100, reachedOn: '2026-10-20' });
    expect(goal([['2026-10-20', 78.8], ['2026-11-01', 82], ['2026-11-09', 78.9]]).v).toMatchObject({ pace: 'reached', reachedOn: '2026-10-20' });
  });
  it('one kilo to lose isn’t held by a kilo of swing, and a gain goal works the other way', () => {
    expect(goal([['2026-10-20', 79], ['2026-11-09', 80]], {}, 80).v.pace).not.toBe('reached');
    expect(goal([['2026-10-20', 90], ['2026-11-09', 86]], { target: 90 }).v).toMatchObject({ percent: 33, reachedOn: '2026-10-20' });
    expect(goal([['2026-10-20', 90], ['2026-11-09', 92]], { target: 90 }).v.pace).toBe('reached');
  });
  it('with its date behind it: reached in time for the Coach, but the page doesn’t say he is there', () => {
    const { v, coach } = goal([['2026-10-20', 78.8], ['2026-11-09', 83]], { by: '2026-11-01' });
    expect(v).toMatchObject({ pace: 'datePassed', reachedOn: '2026-10-20', percent: 20 });
    expect(coach).toMatchObject({ status: 'reached', held: false });
  });
});

describe('so many sessions a week', () => {
  it('counts this week, the weeks that got there, and when it can no longer be done', () => {
    const l = new Log('2026-10-29');
    const c = save(l, { text: '3 a week', kind: 'weekly', target: 3 }, '2026-10-08');
    for (const d of [0, 2, 4, 7, 9, 21, 22]) l.workout(plus('2026-10-12', d - 7 + 7), {});
    l.practice('2026-10-22', { durationSec: 3600 });
    // weeks: 12 Oct three, 19 Oct two and a practice, 26 Oct none yet
    expect(view(l, c, '2026-10-26')).toMatchObject({ kind: 'weekly', now: 0, target: 3, weeksHit: { hit: 2, of: 2 }, pace: 'onPace' });
    expect(view(l, c, '2026-10-31')).toMatchObject({ pace: 'behind', why: 'daysGone' });
    expect(view(l, c, '2026-10-23')).toMatchObject({ pace: 'reached', now: 3 });
    const lifting = save(l, { text: '3 lifts', kind: 'weekly', target: 3, weekly: 'lifting' }, '2026-10-12');
    expect(view(l, lifting, '2026-10-23').now).toBe(2);
  });
});

describe('saving goals', () => {
  const open: Engine[] = [];
  afterEach(() => { open.splice(0).forEach((e) => e.close()); });
  const start = async () => {
    const c = clock(at('2026-10-06', '10:00')), { e } = await fresh({ c });
    open.push(e);
    return { e, c, t: () => readTraining(e.allRecords(), { now: c.now(), tz: ENGINE_TZ }) };
  };

  it('adds, changes, ends and removes a goal, each with Undo, and the Coach reads it', async () => {
    const { e, c, t } = await start();
    await e.commit({ type: 'w', label: 'w', ops: [{ op: 'create', record: { id: 'kg1', kind: 'bodyweight', day: '2026-10-05', kg: 84 } as never }] });
    const add = await e.commit(addGoal(t(), { text: 'Down to 80 kg', kind: 'weight', target: 80, by: '2026-12-01' }, 'Added a goal', 'g1'));
    expect(add.status).toBe('saved');
    const card = () => e.get<'memory'>('g1')!;
    expect(card()).toMatchObject({ topic: 'goal', goal: { metric: 'weight', target: 80, start: 84, startDate: '2026-10-06' } });
    expect(buildFacts(e.allRecords(), { now: c.now(), tz: ENGINE_TZ }).goals).toHaveLength(1);
    c.tick(7 * 86_400_000);
    await e.commit(changeGoal(t(), card(), { text: 'Down to 79 kg', kind: 'weight', target: 79 }, 'Changed'));
    expect(card()).toMatchObject({ text: 'Down to 79 kg', goal: { target: 79, start: 84, startDate: '2026-10-06' }, was: [{ text: 'Down to 80 kg' }] });
    expect(card().goal!.by).toBeUndefined();
    const ended = await e.commit(endGoal(t(), card(), 'done', 'Done'));
    expect(goals(t())).toEqual([]);
    expect(goalView(t(), goalCards(t(), { all: true })[0]).pace).toBe('done');
    await e.undo(ended.action!.id);
    expect(goals(t())).toHaveLength(1);
    const gone = await e.commit(removeGoal(card(), 'Removed'));
    expect(goals(t())).toEqual([]);
    await e.undo(gone.action!.id);
    expect(goals(t())[0].target).toBe(79);
  });

  it('a goal that is only words stays as it is, and can get its number later', async () => {
    const { e, t } = await start();
    await e.commit(addGoal(t(), { text: 'Get stronger for the season', kind: 'words' }, 'x', 'g1'));
    expect(goals(t())[0]).toMatchObject({ kind: 'words', pace: 'cantJudge', why: 'noNumber' });
    await e.commit(changeGoal(t(), e.get<'memory'>('g1')!, bench(), 'x'));
    expect(goals(t())[0]).toMatchObject({ kind: 'lift', exerciseId: 'bench-press', target: 100 });
    // and one saved with no goal field at all, as the Coach does it
    await e.commit({ type: 'm', label: 'm', ops: [{ op: 'create', record: { id: 'g2', kind: 'memory', day: '2026-10-06', text: 'Make weight', topic: 'goal', scope: 'standing', validFrom: '2026-10-06', lastSeen: 1, origin: 'said' } as never }] });
    expect(goals(t()).find((g) => g.id === 'g2')).toMatchObject({ kind: 'words', text: 'Make weight' });
  });

  it('a week looked back on shows the goals it had, not the ones since', () => {
    const l = new Log('2026-10-12');
    l.workout('2026-10-06', { 'bench-press': [[80, 5]] });
    const old = save(l, bench(), '2026-10-06'), later = save(l, bench({ text: 'New' }), '2026-10-12');
    old.goal = { ...old.goal!, status: 'dropped', endedOn: '2026-10-12' };
    expect(goals(l.read(), '2026-10-11').map((g) => [g.text, g.pace])).toEqual([['Bench 100', 'early']]);
    expect(goals(l.read()).map((g) => g.id)).toEqual([later.id]);
    later.validFrom = '2026-10-01'; // it was only words until today
    expect(goals(l.read(), '2026-10-05')).toMatchObject([{ text: 'New', kind: 'words', why: 'noNumber' }]);
  });

  it('an assisted lift with no help written has not reached a goal without help', () => {
    const l = new Log('2026-10-12');
    const c = save(l, { text: '5 on my own', kind: 'lift', exerciseId: 'assisted-pull-up', target: 0, reps: 5 }, '2026-10-05');
    l.workout('2026-10-06', { 'assisted-pull-up': [{ reps: 5 }] });
    expect(view(l, c).pace).not.toMatch(/reached|ready/);
  });

  it('something else to measure starts today; a new number for the same thing does not', () => {
    const l = new Log('2026-11-01');
    l.workout('2026-10-04', { 'bench-press': [[80, 5]], 'pull-up': [{ reps: 8 }] });
    const c = save(l, bench(), MON);
    const goalOf = (i: GoalInput) => (changeGoal(l.read(), c, i, 'x').ops[0] as unknown as { set: { goal: MemoryCard['goal'] } }).set.goal!;
    expect(goalOf(bench({ target: 110 }))).toMatchObject({ target: 110, startDate: MON, start: 93.3 });
    expect(goalOf(bench({ exerciseId: 'pull-up', target: undefined, reps: 12 }))).toMatchObject({ startDate: '2026-11-01', start: 8, reps: 12 });
  });

  it('says what is missing before it is saved', () => {
    const t = new Log('2026-11-01').read();
    expect(goalProblem(t, bench())).toBeNull();
    expect(goalProblem(t, bench({ text: ' ' }))).toBe('text');
    expect(goalProblem(t, bench({ target: 0 }))).toBe('target');
    expect(goalProblem(t, bench({ by: '2026-11-01' }))).toBe('date');
    expect(goalProblem(t, bench({ exerciseId: undefined }))).toBe('exercise');
    expect(goalProblem(t, bench({ exerciseId: 'pull-up', target: undefined, reps: undefined }))).toBe('reps');
    expect(goalProblem(t, { text: 'x', kind: 'weekly', target: 2.5 })).toBe('target');
    expect(goalProblem(t, { text: 'Feel better', kind: 'words' })).toBeNull();
  });
  it('its words follow a new date too (OnePlus, 27 Dec: "by Christmas" stood there with 31 January)', () => {
    // the page says the date once, with its year when that is another one (OnePlus, 27 Dec: "by 25 Dec" for one in 2027, twice)
    const shown = (text: string, by?: string) => withItsDay(text, by, '2026-12-27');
    expect([shown('Bench 100 kg by 25 Dec', '2027-12-25'), shown('Bænk 100 kg inden 1. marts', '2027-03-01'), shown('Bench 100 kg by Christmas', '2027-12-25'), shown('Bench 100 kg', '2027-12-25'), shown('Bench 100 kg')])
      .toEqual(['Bench 100 kg by 25 Dec 2027', 'Bænk 100 kg inden 1. mar. 2027', undefined, undefined, undefined]);
    const on = (text: string, now?: string) => newDay(text, '2026-12-24', now, '2026-11-02');
    expect(on('Cut to 79 kg by Christmas', '2027-01-31')).toBe('Cut to 79 kg by 31 Jan 2027');
    expect(on('Cut to 80.5 kg before the end of December', '2026-12-20')).toBe('Cut to 80.5 kg by 20 Dec');
    expect(on('Bench 100 kg by 1/8 2027, then deadlift', '2026-12-20')).toBe('Bench 100 kg by 20 Dec, then deadlift');
    expect(on('Ned til 80 kg inden jul', '2027-01-31')).toBe('Ned til 80 kg inden 31. jan. 2027');
    // no date any more, no day in the words
    expect(on('Cut to 80 kg by Christmas')).toBe('Cut to 80 kg');
    // the same date, words without a day, and numbers that only look like one stay
    expect(newDay('Leaner by summer', '2026-12-24', '2026-12-24', '2026-11-02')).toBe('Leaner by summer');
    for (const x of ['Stronger', 'Ned til 80.5 kg', 'Ned til 80 kg', 'Better by marathon day', 'Up by 5 kg']) expect(on(x, '2027-01-31')).toBe(x);
  });
});
