import { describe, expect, it } from 'vitest';
import type { Activity } from '../../src/engine/model';
import { muscleSets, trainingDays } from '../../src/progress/read';
import { tally } from '../../src/engine/training';
import { streak, usualWeek, week, workoutMonths } from '../../src/progress/week';
import { at, Log, plus } from './log';

const MON = '2026-10-05';
const HOUR = 3_600_000;

describe('a week in numbers', () => {
  it('nothing logged is unknown, never zero', () => {
    const l = new Log('2026-10-14');
    const w = week(l.read());
    expect(w).toMatchObject({ kind: 'empty', state: 'running', sets: { value: null, trust: 'unknown' }, kilos: { value: null }, minutes: { value: null }, days: [], records: [] });
    expect(usualWeek(l.read())).toBeNull();
    expect(streak(l.read())).toEqual({ weeks: 0, target: 2, thisWeek: 0, kept: 0, of: 0 });
  });

  it('adds up a first week: sets, kilos with warm-ups, muscles at 1 and ½', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8], [80, 8], null] }, { warmups: [[40, 10]] });
    l.practice('2026-10-08', { startAt: at('2026-10-08', '18:00'), durationSec: 5400 });
    const w = week(l.read());
    expect(w).toMatchObject({ kind: 'first', from: MON, to: '2026-10-11', sets: { value: 2, trust: 'whole' }, kilos: { value: 1680, trust: 'whole' }, setsLeft: 1, minutes: { value: 150, trust: 'whole' } });
    expect(w.days).toEqual(['2026-10-06', '2026-10-08']);
    expect(w.muscles.sets).toEqual({ chest: 2, triceps: 1, shoulders: 1 });
  });

  it('says how far a number can be trusted when a workout or a lift has nothing written', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]] });
    l.workout('2026-10-07', {}, { dayOnly: true });
    expect(week(l.read())).toMatchObject({ sets: { value: 1, trust: 'atLeast' }, kilos: { value: 640, trust: 'atLeast' }, minutes: { value: 60, trust: 'atLeast' } });
    const blank = new Log('2026-10-11');
    blank.workout('2026-10-06', { 'bench-press': [[80, 8]], 'back-squat': 'blank' });
    expect(week(blank.read()).sets).toEqual({ value: 1, trust: 'atLeast' });
    const only = new Log('2026-10-11');
    only.workout('2026-10-06', { 'back-squat': 'blank' });
    expect(week(only.read())).toMatchObject({ kind: 'first', sets: { value: null, trust: 'unknown' }, kilos: { value: null } });
    const noKg = new Log('2026-10-11');
    noKg.workout('2026-10-06', { 'bench-press': [[80, 8], { reps: 8 }] });
    expect(week(noKg.read())).toMatchObject({ sets: { value: 2, trust: 'whole' }, kilos: { value: 640, trust: 'atLeast' } });
  });

  it('a weighted pull-up without its reps leaves the kilos at least that many (Codex)', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]], 'pull-up': [{ kg: 10 }] });
    expect(week(l.read()).kilos).toEqual({ value: 640, trust: 'atLeast' });
  });

  it('short bike rides from the watch are getting about, not sport; one he logs himself or a longer one is', () => {
    const l = new Log('2026-10-11');
    const ride = (h: string, min: number | undefined, o: object = {}) => l.practice('2026-10-06', { type: 'cycle', startAt: at('2026-10-06', h), ...(min ? { durationSec: min * 60 } : {}), hcId: h, source: 'watch', ...o });
    for (const h of ['07:00', '08:00', '09:00', '10:00', '11:00']) ride(h, 6);
    ride('12:00', 40);
    const w = week(l.read());
    expect(w.practices.map((p) => p.minutes.value)).toEqual([40]);
    expect(w.easy).toHaveLength(5);
    // the watch gave no length: not known to be short
    ride('13:00', undefined);
    l.practice('2026-10-07', { type: 'cycle', durationSec: 600 });
    // a short one he wrote about himself too
    ride('15:00', 8);
    l.practice('2026-10-06', { type: 'cycle', startAt: at('2026-10-06', '15:00'), note: 'hill sprints' });
    expect(week(l.read()).practices).toHaveLength(4);
  });

  it('cardio straight after lifting is the end of that workout: its minutes count, a second session it is not', () => {
    const l = new Log('2026-10-11');
    const id = l.workout('2026-10-06', { 'bench-press': [[80, 8]] }); // 17:00 to 18:00
    l.practice('2026-10-06', { type: 'run', startAt: at('2026-10-06', '18:15'), durationSec: 1500, hcId: 'after' });
    const w = week(l.read());
    expect(w).toMatchObject({ practices: [], easy: [{ partOf: id }], minutes: { value: 85, trust: 'whole' } });
    expect(trainingDays(l.read(), MON, '2026-10-11')[0].minutes.value).toBe(85);
    // the walk or the short ride home adds nothing
    for (const type of ['walk', 'cycle'] as const) l.practice('2026-10-06', { type, startAt: at('2026-10-06', '18:02'), durationSec: 600, hcId: type });
    expect(week(l.read()).minutes.value).toBe(85);
    // later the same evening, or written down by him, it is its own
    l.practice('2026-10-06', { type: 'row', startAt: at('2026-10-06', '18:45'), durationSec: 1500, hcId: 'late' });
    l.practice('2026-10-06', { type: 'swim', startAt: at('2026-10-06', '19:15'), durationSec: 1500, hcId: 'swim' });
    l.practice('2026-10-06', { type: 'cycle', startAt: at('2026-10-06', '18:10'), durationSec: 600 });
    expect(week(l.read()).practices.map((p) => p.type).sort()).toEqual(['cycle', 'row', 'swim']);
  });

  it('two of the watch’s own lying over each other are one, and the longer says which (OnePlus and Samsung, 30 Dec: two walks at 22:09)', () => {
    const l = new Log('2026-10-11'), add = (type: Activity['type'], from: string, min: number) => l.practice('2026-10-06', { type, startAt: at('2026-10-06', from), durationSec: min * 60, hcId: `${type}${from}` });
    add('walk', '22:09', 31); add('walk', '22:09', 24);
    expect(week(l.read())).toMatchObject({ practices: [], easy: [{ type: 'walk', minutes: { value: 31 } }] });
    // a walk it saw in the middle of what it couldn't name doesn't make that a walk
    add('other', '12:00', 90); add('walk', '12:40', 12);
    // and one that begins as the other ends is its own
    add('run', '08:00', 30); add('cycle', '08:28', 40);
    expect(week(l.read()).practices.map((p) => [p.type, p.minutes.value])).toEqual([['run', 30], ['cycle', 40], ['other', 90]]);
    expect(week(l.read()).easy).toHaveLength(1);
    // a real run inside a walk of three hours is still a run
    add('walk', '15:00', 180); add('run', '16:00', 40);
    expect(week(l.read()).practices.map((p) => p.type)).toEqual(['run', 'cycle', 'other', 'run']);
  });

  it('something short the watch could not name is light; with a name, or longer, it is a session', () => {
    const l = new Log('2026-10-11');
    const add = (h: string, min: number, name?: string) => l.practice('2026-10-06', { type: 'other', startAt: at('2026-10-06', h), durationSec: min * 60, hcId: h, ...(name ? { name } : {}) });
    add('08:00', 12); add('09:00', 12, 'other'); add('10:00', 12, 'HIIT'); add('11:00', 20);
    expect(week(l.read()).practices.map((p) => [p.name, p.minutes.value])).toEqual([['HIIT', 12], [undefined, 20]]);
  });

  it('what the watch recorded inside a lifting workout is part of it; wrestling, and a workout left running, are not', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]] });
    l.practice('2026-10-06', { type: 'row', startAt: at('2026-10-06', '17:05'), durationSec: 600, hcId: 'r' });
    expect(week(l.read()).practices).toEqual([]);
    l.practice('2026-10-06', { type: 'wrestling', startAt: at('2026-10-06', '17:20'), durationSec: 1200, hcId: 'w' });
    l.practice('2026-10-06', { type: 'row', startAt: at('2026-10-06', '19:30'), durationSec: 600, hcId: 'r2' });
    l.workout('2026-10-08', { 'bench-press': [[80, 8]] }, { time: '08:00', min: 600 });
    l.practice('2026-10-08', { type: 'run', startAt: at('2026-10-08', '15:00'), durationSec: 1800, hcId: 'run' });
    expect(week(l.read()).practices.map((p) => p.type)).toEqual(['wrestling', 'row', 'run']);
  });

  it('a pull-up day has no kilos to count and says so; the help of a machine is not lifted', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'pull-up': [{ reps: 8 }, { reps: 8 }, { reps: 8, kg: 10 }], 'assisted-dip': [[30, 10]] });
    expect(week(l.read())).toMatchObject({ kilos: { value: 80, trust: 'whole' }, unloadedSets: 3, sets: { value: 4 } });
  });

  it('a workout plainly left running has no known length', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]] }, { min: 14 * 60 });
    expect(week(l.read()).minutes).toEqual({ value: null, trust: 'unknown' });
  });

  it('counts a practice once when it was typed and the watch had it too, and two real ones twice', () => {
    const l = new Log('2026-10-11');
    const start = at('2026-10-06', '18:00');
    l.practice('2026-10-06', { startAt: start, durationSec: 5400, hcId: 'a', source: 'watch' });
    l.practice('2026-10-06', { startAt: start + 10 * 60_000, durationSec: 4800 });
    l.practice('2026-10-07', { durationSec: 3600 });
    l.practice('2026-10-07', { startAt: at('2026-10-07', '18:00'), durationSec: 5000, hcId: 'b', source: 'watch' });
    l.practice('2026-10-08', { startAt: at('2026-10-08', '09:00'), durationSec: 3600 });
    l.practice('2026-10-08', { startAt: at('2026-10-08', '18:00'), durationSec: 3600 });
    const w = week(l.read());
    expect(w.practices.map((p) => [p.day, p.minutes.value, p.ids.length])).toEqual([['2026-10-06', 90, 2], ['2026-10-07', 83, 2], ['2026-10-08', 60, 1], ['2026-10-08', 60, 1]]);
  });

  it('a practice of unknown length counts as a practice, a walk does not, and the watch’s copy of a workout is that workout', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]] });
    l.practice('2026-10-06', { type: 'other', name: 'Strength training', startAt: at('2026-10-06') - HOUR / 12, durationSec: 4000, hcId: 'c' });
    l.practice('2026-10-07');
    l.practice('2026-10-08', { type: 'walk', durationSec: 3600 });
    const w = week(l.read());
    expect(w.practices).toHaveLength(1);
    expect(w.easy).toHaveLength(1);
    expect(w.minutes).toEqual({ value: 60, trust: 'atLeast' });
    expect(w.days).toEqual(['2026-10-06', '2026-10-07']);
  });

  it('a workout after midnight belongs to the evening before, and the week can start on Sunday', () => {
    const l = new Log('2026-10-12');
    l.settings();
    l.workout('2026-10-12', { 'bench-press': [[80, 8]] }, { time: '01:30', keptOn: '2026-10-11' });
    expect(week(l.read(), '2026-10-11').workouts).toHaveLength(1);
    const s = new Log('2026-10-12');
    s.settings({ weekStart: 0 });
    expect(week(s.read())).toMatchObject({ from: '2026-10-11', to: '2026-10-17' });
  });

  it('days and muscles for the recovery numbers', () => {
    const l = new Log('2026-10-11');
    l.workout('2026-10-06', { 'bench-press': [[80, 8]], treadmill: [{ distanceM: 3000 }] });
    l.practice('2026-10-06', { durationSec: 3600 });
    l.put({ id: 'own', kind: 'exercise', name: 'My thing', family: 'own', muscles: [], equipment: [], logType: 'weightReps' });
    l.workout('2026-10-09', { own: [[20, 10], [20, 10]] });
    const t = l.read(), days = trainingDays(t, MON, '2026-10-11');
    expect(days.map((d) => [d.day, d.minutes.value])).toEqual([['2026-10-06', 120], ['2026-10-09', 60]]);
    expect(days[0].muscles.sets).toEqual({ chest: 1, triceps: 0.5, shoulders: 0.5 });
    expect(muscleSets(t, t.workouts)).toMatchObject({ unsorted: 2, trust: 'atLeast' });
    expect(muscleSets(t, t.workouts.slice(0, 1)).trust).toBe('whole');
    expect(muscleSets(t, t.workouts.slice(1)).trust).toBe('unknown');
  });
});

describe('what is usual', () => {
  const push = { 'bench-press': [[80, 8], [80, 8], [80, 8], [80, 8]] as [number, number][] };
  it('waits for two weeks after the first one, then ignores empty weeks', () => {
    const l = new Log('2026-11-08');
    for (const d of [-7, 0, 2, 7, 9, 11]) l.workout(plus(MON, d), push);
    expect(usualWeek(l.read(), plus(MON, 7))).toBeNull();
    expect(usualWeek(l.read(), plus(MON, 28))).toMatchObject({ weeks: 2, workouts: 2.5, sets: 10, muscles: { chest: 10 } });
  });
  it('leaves out weeks whose sets are not all written, for the sets only', () => {
    const l = new Log('2026-11-08');
    for (const d of [-7, 0, 7, 14]) l.workout(plus(MON, d), push);
    l.workout(plus(MON, 16), {});
    const u = usualWeek(l.read(), plus(MON, 21))!;
    expect(u).toMatchObject({ weeks: 3, sets: 4 });
    expect(u.workouts).toBeCloseTo(1.3);
  });
  it('the first training after two weeks away is a week back, not a normal one', () => {
    const l = new Log('2026-11-08');
    for (const d of [0, 2, 7, 9, 28]) l.workout(plus(MON, d), push);
    expect(week(l.read(), plus(MON, 28)).kind).toBe('back');
    expect(week(l.read(), plus(MON, 21)).kind).toBe('empty');
  });
});

describe('weeks in a row', () => {
  it('the running week never breaks it, a break shows in weeks kept, and wrestling counts', () => {
    const l = new Log('2026-11-10');
    for (const w of [0, 1, 2, 4]) { l.workout(plus(MON, w * 7), {}); l.practice(plus(MON, w * 7 + 2), { durationSec: 3600 }); }
    expect(streak(l.read('2026-11-09'))).toEqual({ weeks: 1, target: 2, thisWeek: 0, kept: 4, of: 5 });
    l.workout('2026-11-09', {}); l.workout('2026-11-10', {});
    expect(streak(l.read())).toMatchObject({ weeks: 2, thisWeek: 2 });
    // a holiday week that was set as a break is stepped over
    expect(streak(l.read(), { paused: (w) => w === plus(MON, 21) })).toMatchObject({ weeks: 5, kept: 4, of: 4 });
  });
});

describe('all old workouts', () => {
  const l = new Log('2026-12-24');
  l.workout('2026-09-30', { 'back-squat': [[100, 5]] }, { name: 'Legs' });
  l.workout('2026-12-01', { 'bench-press': [[80, 8]] });
  l.workout('2026-12-22', { 'overhead-press': [[40, 8]] }, { name: 'Shoulders' });
  const shown = (find?: string, lang?: 'da') => workoutMonths(l.read(), { find, lang }).map((m) => [m.month, m.workouts.map((w) => w.name)]);
  it('month by month, the newest first, months without one left out', () => {
    expect(shown()).toEqual([['2026-12', ['Shoulders', 'Push']], ['2026-09', ['Legs']]]);
  });
  it('counts the sets as Train and the workout itself do, warm-ups too (OnePlus, 24 Dec)', () => {
    const x = new Log('2026-12-24'), sets = () => { const t = x.read(), [w] = workoutMonths(t)[0].workouts; return [w.ticked.value, tally(x.records, w.id).done, w.sets.value]; };
    x.workout('2026-12-20', { 'bench-press': [[80, 8], [80, 8], null] }, { warmups: [[40, 10]] });
    expect(sets()).toEqual([3, 3, 2]);
    x.workout('2026-12-22', { 'back-squat': [null] }, { warmups: [[40, 10]] });
    expect(sets()).toEqual([1, 1, 0]);
  });
  it('can be searched by its name or an exercise in it, in his language too', () => {
    expect(shown('LEG')).toEqual([['2026-09', ['Legs']]]);
    expect(shown(' bench ')).toEqual([['2026-12', ['Push']]]);
    expect(shown('bænkpres', 'da')).toEqual([['2026-12', ['Push']]]);
    expect(shown('deadlift')).toEqual([]);
  });
});
