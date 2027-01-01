import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newBest, summarize } from '../../src/engine/training';
import { liftRecords, liftSessions, liftStatus, lightWeeks, nextTarget, recordsBetween, repBests, standout, strength } from '../../src/progress/lifts';
import type { DoneSet } from '../../src/progress/read';
import { Log, plus } from './log';

const MON = '2026-10-05'; // a Monday
/** One lift trained twice a week from MON, one best set per session. */
const twice = (l: Log, id: string, tops: [number, number][], from = MON) => tops.forEach((s, i) => l.workout(plus(from, Math.floor(i / 2) * 7 + (i % 2) * 3), { [id]: [s, s, s] }));

describe('a lift over time', () => {
  it('puts the same lift done twice in a workout together, and gives an estimate only from 12 reps or fewer', () => {
    const l = new Log('2026-10-20');
    l.workout('2026-10-06', { 'bench-press': [[80, 8], [80, 10]] });
    l.workout('2026-10-08', { 'bench-press': [[50, 20]] });
    const [a, b] = liftSessions(l.read(), 'bench-press');
    expect(a.best).toMatchObject({ kg: 80, reps: 10 });
    expect(a.e1rm).toBe(106.7);
    expect(b.e1rm).toBeUndefined();
    expect(b.score).toBeGreaterThan(0);
  });

  it('never done, one session, and four sessions in ten days say nothing about the direction', () => {
    const l = new Log('2026-10-16');
    expect(liftStatus(l.read(), 'bench-press').trend).toBe('none');
    for (const d of ['2026-10-06', '2026-10-09', '2026-10-13', '2026-10-15']) l.workout(d, { 'bench-press': [[80, 8]] });
    expect(liftStatus(l.read('2026-10-06'), 'bench-press').trend).toBe('early');
    expect(liftStatus(l.read(), 'bench-press').trend).toBe('early');
  });

  it('going up, with how much', () => {
    const l = new Log('2026-11-01');
    twice(l, 'bench-press', [[80, 8], [80, 8], [80, 9], [80, 10], [82.5, 8], [82.5, 9], [82.5, 10], [85, 8]]);
    const s = liftStatus(l.read(), 'bench-press');
    expect(s.trend).toBe('up');
    expect(s.changePct).toBeCloseTo(8.6, 0);
  });

  it('stuck after 4 sessions and 3 weeks without a better best set; not while the other sets still grow', () => {
    const stuck = new Log('2026-11-01');
    twice(stuck, 'bench-press', [[80, 6], [80, 7], [80, 8], [80, 8], [80, 7], [80, 8], [80, 8], [80, 8], [80, 8]]);
    expect(liftStatus(stuck.read('2026-10-30'), 'bench-press').trend).not.toBe('stuck');
    twice(stuck, 'bench-press', [[80, 8]], '2026-11-02');
    expect(liftStatus(stuck.read('2026-11-03'), 'bench-press').trend).toBe('stuck');
    const growing = new Log('2026-11-01');
    [[8, 6, 5], [8, 6, 5], [8, 7, 6], [8, 7, 7], [8, 8, 7], [8, 8, 8]].forEach((r, i) => growing.workout(plus(MON, i * 4), { 'bench-press': r.map((n) => [80, n] as [number, number]) }));
    expect(liftStatus(growing.read(), 'bench-press').trend).toBe('steady');
  });

  it('going down needs three weaker sessions in a row, not one bad day', () => {
    const l = new Log('2026-11-01');
    twice(l, 'bench-press', [[80, 8], [80, 9], [80, 10], [80, 10], [72.5, 8]]);
    expect(liftStatus(l.read('2026-10-20'), 'bench-press').trend).not.toBe('down');
    twice(l, 'bench-press', [[72.5, 8], [72.5, 8], [72.5, 7]], '2026-10-26');
    expect(liftStatus(l.read('2026-11-05'), 'bench-press').trend).toBe('down');
  });

  it('heavy and light days in turn are not a wall, and a light day is not a drop', () => {
    const l = new Log('2026-11-30');
    [[100, 5], [75, 5], [100, 5], [80, 5]].forEach((s, i) => l.workout(plus(MON, i * 7), { 'bench-press': [s as [number, number]] }));
    expect(liftStatus(l.read('2026-10-27'), 'bench-press').trend).toBe('early');
    [[100, 6], [80, 6], [102.5, 5], [80, 7]].forEach((s, i) => l.workout(plus(MON, 28 + i * 7), { 'bench-press': [s as [number, number]] }));
    expect(liftStatus(l.read(), 'bench-press').trend).toBe('up');
    // no new best on the heavy day, but the lighter day keeps growing
    const mixed = new Log('2026-11-30');
    [[100, 5], [80, 9], [100, 5], [80, 10], [100, 5], [80, 11], [100, 5], [80, 12]].forEach((s, i) => mixed.workout(plus(MON, i * 4), { 'bench-press': [s as [number, number]] }));
    expect(liftStatus(mixed.read(), 'bench-press').trend).not.toBe('stuck');
  });

  it('a heavier weight with the reps starting over is not stuck (weight up, reps back to the bottom)', () => {
    const l = new Log('2026-11-12');
    // 12 reps at 60 is a better estimate than 8 to 10 at 62.5, for four workouts and three weeks
    [[60, 10], [60, 11], [60, 12], [62.5, 8], [62.5, 8], [62.5, 9], [62.5, 9]].forEach((s, i) => l.workout(plus(MON, i * 6), { 'bench-press': [s as [number, number]] }));
    expect(liftStatus(l.read(), 'bench-press')).toMatchObject({ trend: expect.stringMatching(/up|steady/), since: 4 });
  });

  it('never says two opposite things: up while the next target says it stood still, or stuck while the weight goes up', () => {
    let up = 0, stuck = 0;
    fc.assert(fc.property(fc.array(fc.record({ kg: fc.integer({ min: 0, max: 5 }), reps: fc.array(fc.integer({ min: 5, max: 13 }), { minLength: 1, maxLength: 3 }), gap: fc.integer({ min: 2, max: 8 }) }), { minLength: 4, maxLength: 14 }), (days) => {
      const l = new Log('2027-03-01');
      let day = MON;
      for (const d of days) { l.workout(day, { 'bench-press': d.reps.map((n) => [60 + d.kg * 2.5, n] as [number, number]) }); day = plus(day, d.gap); }
      const t = l.read(plus(day, 1)), { trend, changePct } = liftStatus(t, 'bench-press'), { kind } = nextTarget(t, 'bench-press');
      // no percentage that says something else than the word
      expect(changePct === undefined || (trend === 'up' ? changePct >= 0 : trend === 'down' && changePct <= 0)).toBe(true);
      if (trend === 'up') { up++; expect(kind).not.toBe('stalled'); }
      if (trend === 'stuck') { stuck++; expect(kind).not.toBe('add-weight'); }
    }), { numRuns: 400, seed: 22 });
    // both happened, so the rule was really tried
    expect(Math.min(up, stuck)).toBeGreaterThan(10);
  });

  it('one great day is not the level everything is held against', () => {
    const l = new Log('2026-11-30');
    [[95, 5], [95, 5], [100, 5], [95, 5], [95, 5], [95, 5]].forEach((s, i) => l.workout(plus(MON, i * 4), { 'bench-press': [s as [number, number]] }));
    expect(liftStatus(l.read('2026-10-28'), 'bench-press').trend).not.toBe('down');
  });

  it('three weeks away starts over: back, not weaker', () => {
    const l = new Log('2026-12-06');
    twice(l, 'bench-press', [[80, 8], [80, 9], [80, 10], [82.5, 8]]);
    l.workout('2026-11-24', { 'bench-press': [[70, 8]] });
    l.workout('2026-11-27', { 'bench-press': [[72.5, 8]] });
    expect(liftStatus(l.read('2026-11-28'), 'bench-press').trend).toBe('back');
    expect(liftStatus(l.read('2027-03-01'), 'bench-press').trend).toBe('away');
  });

  it('bodyweight: added weight beats none at the same reps; assisted: less help is stronger', () => {
    const l = new Log('2026-11-10');
    [{ reps: 8 }, { reps: 9 }, { reps: 8, kg: 5 }, { reps: 8, kg: 7.5 }, { reps: 8, kg: 10 }].forEach((s, i) => l.workout(plus(MON, i * 5), { 'pull-up': [s] }));
    [40, 35, 30, 25, 20].forEach((kg, i) => l.workout(plus(MON, i * 5 + 1), { 'assisted-dip': [[kg, 8]] }));
    const t = l.read();
    expect(liftStatus(t, 'pull-up').trend).toBe('up');
    expect(liftStatus(t, 'assisted-dip').trend).toBe('up');
    expect(liftRecords(t, 'assisted-dip').find((r) => r.kind === 'leastHelp')).toMatchObject({ value: 20, first: false });
  });

  it('a set with no numbers written breaks nothing and is never a zero', () => {
    const l = new Log('2026-10-20');
    l.workout('2026-10-06', { 'bench-press': [{ reps: 8 }], 'back-squat': [{}] });
    const [s] = liftSessions(l.read(), 'back-squat');
    expect(s.best).toBeUndefined();
    expect(liftStatus(l.read(), 'back-squat').sessions).toHaveLength(0);
  });
});

describe('records', () => {
  it('keeps the day each record was first set, and the best kilos at each rep count', () => {
    const l = new Log('2026-10-30');
    l.workout('2026-10-06', { 'bench-press': [[100, 1], [80, 8]] });
    l.workout('2026-10-13', { 'bench-press': [[100, 1], [90, 5]] });
    const t = l.read(), r = liftRecords(t, 'bench-press');
    expect(r.find((x) => x.kind === 'heaviest')).toMatchObject({ value: 100, day: '2026-10-06', first: true });
    expect(r.find((x) => x.kind === 'e1rm')).toMatchObject({ value: 105, day: '2026-10-13', first: false });
    expect(repBests(t, 'bench-press').map((x) => [x.reps, x.kg])).toEqual([[1, 100], [5, 90], [8, 80]]);
  });

  it('counts the records that fell exactly as the finish screen does, workout by workout', () => {
    const l = new Log('2026-11-20');
    const kg = [80, 80, 82.5, 80, 85, 82.5, 85, 87.5], reps = [8, 10, 7, 11, 5, 8, 9, 3];
    kg.forEach((k, i) => l.workout(plus(MON, i * 3), { 'bench-press': [[k, reps[i]], [k - 10, reps[i] + 3]], 'pull-up': [{ reps: 6 + (i % 5) }], plank: [{ durationSec: 60 + ((i * 7) % 20) }] }));
    const t = l.read();
    t.workouts.forEach((w, i) => {
      // the finish screen sees the workouts up to that one
      const later = new Set(t.workouts.slice(i + 1).map((x) => x.id));
      const screen = summarize(l.records.filter((r) => !later.has(r.id)), w.id, 0).records;
      const mine = recordsBetween(t, w.day, w.day);
      const key = (r: { exerciseId: string; kind: string; setId: string }) => `${r.exerciseId} ${r.kind} ${r.setId}`;
      expect(mine.map(key).sort()).toEqual(screen.map(key).sort());
    });
  });

  it('one rule: a workout has a record in a lift exactly when one of its sets was called "New best"', () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const l = new Log('2027-06-30'), lifts = ['bench-press', 'pull-up', 'assisted-pull-up', 'plank'];
    for (let i = 0; i < 80; i++) l.workout(plus(MON, i * 2), Object.fromEntries(lifts.map((id) => [id, Array.from({ length: 3 }, () => (id === 'plank' ? { durationSec: 40 + pick(60) }
      : pick(15) === 0 ? { kg: 60 + pick(9) * 2.5 } : [id === 'pull-up' ? pick(7) * 2.5 : 40 + pick(17) * 2.5, 3 + pick(14)] as [number, number]))])));
    const t = l.read();
    let told = 0;
    for (const id of lifts) {
      const past: DoneSet[] = [];
      for (const e of t.byLift.get(id)!) {
        const inWorkout = past.length ? e.sets.filter((s, i) => newBest(t.info(id).logType, s, [...past, ...e.sets.slice(0, i)])) : [];
        const mine = recordsBetween(t, e.workout.day, e.workout.day).filter((r) => r.exerciseId === id);
        expect(mine.length > 0, `${id} ${e.workout.day}`).toBe(inWorkout.length > 0);
        told += mine.length;
        past.push(...e.sets);
      }
    }
    expect(told).toBeGreaterThan(10);
  });

  it('a workout typed in later takes its place in time', () => {
    const l = new Log('2026-10-30');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]] });
    l.workout('2026-10-20', { 'bench-press': [[85, 8]] });
    expect(recordsBetween(l.read(), '2026-10-19', '2026-10-25')).toMatchObject([{ value: 85, previous: 80 }]);
    l.workout('2026-10-13', { 'bench-press': [[90, 8]] });
    expect(recordsBetween(l.read(), '2026-10-19', '2026-10-25')).toEqual([]);
  });

  it('a weight written without its reps is no record itself, and a lighter one after it is none either', () => {
    const l = new Log('2026-10-30');
    l.workout('2026-10-06', { 'bench-press': [[80, 5]] });
    l.workout('2026-10-13', { 'bench-press': [{ kg: 100 }] });
    l.workout('2026-10-20', { 'bench-press': [[90, 5]] });
    const t = l.read();
    expect(recordsBetween(t, '2026-10-06', '2026-10-13')).toEqual([]);
    // the workout and the finish screen say the same: nobody knows how many reps the 100 kg were
    expect(recordsBetween(t, '2026-10-20', '2026-10-20')).toEqual([]);
    expect(summarize(l.records, t.workouts[2].id, 0).records).toEqual([]);
  });
});

describe('two workouts on one day', () => {
  const two = (dayOnly: boolean) => {
    const l = new Log('2026-10-30');
    l.workout(MON, { 'bench-press': [[80, 5]] }, { dayOnly, time: '08:00' });
    l.workout(MON, { 'bench-press': [[90, 5]] }, { dayOnly, time: '18:00' });
    const t = l.read();
    return t.workouts.map((w) => ({ mine: recordsBetween(t, MON, MON).filter((r) => r.workoutId === w.id).length, screen: summarize(l.records, w.id, 0).records.length, out: standout(t, w.id) }));
  };
  it('are compared only when their times are known', () => {
    expect(two(true)).toEqual([{ mine: 0, screen: 0, out: null }, { mine: 0, screen: 0, out: null }]);
    expect(two(false)).toMatchObject([{ mine: 0, screen: 0 }, { mine: 1, screen: 1, out: { kind: 'record' } }]);
  });
});

describe('all lifts at a glance', () => {
  it('one just back is told apart from one it is too early to say about, as in its own row (OnePlus, 24 Dec)', () => {
    const l = new Log('2026-12-24');
    for (const d of ['2026-11-02', '2026-11-05', '2026-12-22']) l.workout(d, { 'bench-press': [[80, 8]] });
    l.workout('2026-12-23', { 'back-squat': [[100, 5]] });
    const s = strength(l.read());
    expect(s.lifts.map((x) => x.status.trend).sort()).toEqual(['back', 'early']);
    expect(s).toMatchObject({ back: 1, early: 1 });
  });
});

describe('light weeks', () => {
  const lifts = (k: number, sets = 4) => ({ 'bench-press': Array(sets).fill([80 * k, 8]), 'back-squat': Array(sets).fill([100 * k, 8]), 'seated-cable-row': Array(sets).fill([60 * k, 10]) });
  const weeks = (l: Log, n: number) => { for (let i = 0; i < n; i++) for (const d of [0, 2, 4]) l.workout(plus(MON, i * 7 + d), lifts(1 + i * 0.01)); };

  it('lighter weights, or far fewer sets, make a light week that never reads as getting weaker', () => {
    for (const easy of [lifts(0.8), lifts(1.04, 2)]) {
      const l = new Log('2026-11-15');
      weeks(l, 5);
      for (const d of [0, 2, 4]) l.workout(plus(MON, 35 + d), easy);
      const t = l.read();
      expect([...lightWeeks(t)]).toEqual([plus(MON, 35)]);
      expect(strength(t)).toMatchObject({ down: 0, stuck: 0 });
    }
  });

  it('workouts cut short, one bad day and a lighter week after a break are not a light week on purpose', () => {
    const cut = new Log('2026-11-15');
    weeks(cut, 5);
    for (const d of [0, 2, 4]) cut.workout(plus(MON, 35 + d), { 'bench-press': [[84, 8], [84, 8], null, null], 'back-squat': [[105, 8], [105, 8], null, null], 'seated-cable-row': [null, null, null, null] });
    expect(lightWeeks(cut.read()).size).toBe(0);
    const once = new Log('2026-11-15');
    weeks(once, 5);
    once.workout(plus(MON, 35), lifts(0.8));
    expect(lightWeeks(once.read()).size).toBe(0);
    const back = new Log('2026-12-06');
    weeks(back, 5);
    for (const d of [0, 2, 4]) back.workout(plus(MON, 56 + d), lifts(0.8));
    expect(lightWeeks(back.read()).size).toBe(0);
  });

  it('starting again low after a break does not undo the light week before it', () => {
    const l = new Log('2026-12-13');
    weeks(l, 5);
    for (const w of [5, 9]) for (const d of [0, 2, 4]) l.workout(plus(MON, w * 7 + d), lifts(0.8));
    expect([...lightWeeks(l.read())]).toEqual([plus(MON, 35)]);
  });
});

describe('light weeks, part two', () => {
  const bench = (l: Log, week: number, s: [number, number]) => { for (const d of [0, 3]) l.workout(plus(MON, week * 7 + d), { 'bench-press': [s, s, s] }); };
  it('one lift is enough when it is all they do; a lower weight that lasts is a real drop', () => {
    const l = new Log('2026-12-06');
    for (let i = 0; i < 4; i++) bench(l, i, [100, 5]);
    bench(l, 4, [80, 5]);
    expect([...lightWeeks(l.read())]).toEqual([plus(MON, 28)]);
    expect(liftStatus(l.read(), 'bench-press').trend).not.toBe('down');
    bench(l, 5, [80, 5]);
    expect(lightWeeks(l.read()).size).toBe(0);
    expect(liftStatus(l.read(), 'bench-press').trend).toBe('down');
  });
  it('one great day doesn’t make the next week light, and one more easy workout doesn’t undo a light week', () => {
    const l = new Log('2026-12-06');
    for (let i = 0; i < 4; i++) bench(l, i, [100, 5]);
    l.workout(plus(MON, 26), { 'bench-press': [[112.5, 5]] });
    bench(l, 4, [100, 5]);
    expect(lightWeeks(l.read()).size).toBe(0);
    bench(l, 5, [80, 5]);
    l.workout(plus(MON, 42), { 'bench-press': [[80, 5]] });
    expect([...lightWeeks(l.read())]).toEqual([plus(MON, 35)]);
  });
  it('more reps with more help is not progress', () => {
    const l = new Log('2026-12-06');
    [[[20, 8], [20, 6]], ...Array(5).fill([[20, 8], [40, 10]])].forEach((sets, i) => l.workout(plus(MON, i * 7), { 'assisted-pull-up': sets }));
    expect(liftStatus(l.read('2026-11-10'), 'assisted-pull-up').trend).toBe('stuck');
  });
  it('is never called stuck while the next workout asks for less help', () => {
    const l = new Log('2026-12-06');
    for (let i = 0; i < 6; i++) l.workout(plus(MON, i * 7), { 'assisted-pull-up': [[20, 12], [20, 10]] });
    expect(liftStatus(l.read('2026-11-10'), 'assisted-pull-up').trend).toBe('steady');
  });
  it('an assisted set with no help written is unknown, not done without help', () => {
    const l = new Log('2026-10-20');
    l.workout('2026-10-06', { 'assisted-pull-up': [[20, 6]] });
    l.workout('2026-10-08', { 'assisted-pull-up': [{ reps: 6 }] });
    expect(liftSessions(l.read(), 'assisted-pull-up').map((x) => x.best?.kg)).toEqual([20, undefined]);
  });
});

describe('next time, and the best thing about a workout', () => {
  it('asks for what the live workout will ask for, in the routine’s own rep range', () => {
    const l = new Log('2026-10-20');
    l.put({ id: 'r-push', kind: 'routine', name: 'Push', items: [{ id: 'i1', exerciseId: 'bench-press', warmupSets: 0, workingSets: 3, repMin: 4, repMax: 6, restSec: 180 }] });
    l.workout('2026-10-06', { 'bench-press': [[80, 6], [80, 6], [80, 5]] }, { routineId: 'r-push' });
    expect(nextTarget(l.read(), 'bench-press')).toMatchObject({ kind: 'add-weight', sets: [{ kg: 82.5, reps: 4 }, {}, {}] });
  });

  it('"more than last time" on Home is the finish screen’s last time: the same kind of workout, not one that only shares its name', () => {
    const l = new Log('2026-12-20');
    const push = { 'bench-press': [[80, 8], [80, 8]], 'overhead-press': [[50, 8], [50, 8]] } as const;
    l.workout('2026-12-01', { 'bench-press': [[85, 8], [85, 8]], 'overhead-press': [[55, 8], [55, 8]] }, { name: 'Workout' });
    // another empty "Workout" in between, with one other lift: 160 kg says nothing about the next one
    l.workout('2026-12-08', { 'barbell-curl': [[20, 8]] }, { name: 'Workout' });
    const less = l.workout('2026-12-15', { ...push } as never, { name: 'Workout' });
    const more = l.workout('2026-12-17', { 'bench-press': [[80, 8], [80, 8], [80, 8]], 'overhead-press': [[50, 8], [50, 8]] }, { name: 'Workout' });
    const t = l.read(), sum = (id: string) => summarize(l.records, id, 0);
    expect(sum(less)).toMatchObject({ volumeKg: 2080, vsLast: { volumeKg: 2240 } });
    expect(standout(t, less)).toBeNull();
    expect(sum(more).headline).toEqual({ key: 'more', moreKg: 640 });
    expect(standout(t, more)).toEqual({ kind: 'moreKilos', kilos: 640 });
  });

  it('whatever was logged, Home never names other kilos than the finish screen', () => {
    let seed = 7; const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    let said = 0;
    for (let run = 0; run < 60; run++) {
      const l = new Log('2026-12-20'), ids: string[] = [], names = ['bench-press', 'overhead-press', 'barbell-curl', 'squat'];
      for (let i = 0; i < 12; i++) {
        const lifts = Object.fromEntries(names.filter(() => rnd(2)).map((x) => [x, rnd(9) ? Array.from({ length: 1 + rnd(4) }, () => [60 - 5 * rnd(3), 5 + rnd(3)] as [number, number]) : 'blank' as const]));
        ids.push(l.workout(plus('2026-11-20', 2 * i), lifts, rnd(2) ? { name: 'Workout' } : { name: 'Push', routineId: 'r-push' }));
      }
      const t = l.read();
      for (const id of ids) {
        const x = standout(t, id), sum = summarize(l.records, id, 0);
        if (x?.kind === 'moreKilos') { said++; expect(sum.volumeKg - sum.vsLast!.volumeKg).toBe(x.kilos); }
      }
    }
    expect(said).toBeGreaterThan(30);
  });

  it('a record first, then a comeback, then more kilos, then more reps, else nothing', () => {
    const l = new Log('2026-12-20');
    const first = l.workout('2026-10-06', { 'bench-press': [[80, 8], [80, 8]], 'pull-up': [{ reps: 10 }] });
    const record = l.workout('2026-10-08', { 'bench-press': [[85, 8], [80, 8]], 'pull-up': [{ reps: 9 }] });
    const nothing = l.workout('2026-10-12', { 'bench-press': [[80, 8], [80, 7]], 'pull-up': [{ reps: 7 }] });
    const kilos = l.workout('2026-10-15', { 'bench-press': [[80, 8], [80, 8]], 'pull-up': [{ reps: 7 }] });
    const reps = l.workout('2026-10-19', { 'bench-press': [[80, 8], [80, 8]], 'pull-up': [{ reps: 8 }] });
    const back = l.workout('2026-12-10', { 'bench-press': [[70, 8]] });
    const unknown = l.workout('2026-12-12', {});
    const t = l.read();
    expect(standout(t, first)).toBeNull();
    expect(standout(t, record)).toMatchObject({ kind: 'record', record: { exerciseId: 'bench-press', value: 85, previous: 80 }, more: 0 });
    expect(standout(t, nothing)).toBeNull();
    expect(standout(t, kilos)).toEqual({ kind: 'moreKilos', kilos: 80 });
    expect(standout(t, reps)).toEqual({ kind: 'moreReps', exerciseId: 'pull-up', reps: 1 });
    expect(standout(t, back)).toEqual({ kind: 'back', days: 52 });
    expect(standout(t, unknown)).toBeNull();
  });
});
