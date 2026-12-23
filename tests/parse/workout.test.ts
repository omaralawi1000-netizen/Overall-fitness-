import { describe, it, expect } from 'vitest';
import { parseWorkoutText, matchExercises } from '../../src/engine/parse';

const sets = (t: string) => parseWorkoutText(t).rows[0].sets.map((s) => [s.kg, s.reps]);

describe('workout phrases', () => {
  it('several reps at one weight', () => {
    expect(sets('bench press 80 kilos for 8, 8 and 6')).toEqual([[80, 8], [80, 8], [80, 6]]);
  });
  it('weight x reps x sets', () => {
    expect(sets('squat 100 x 5 x 3')).toEqual([[100, 5], [100, 5], [100, 5]]);
  });
  it('3 sets of 8 at 80', () => {
    expect(sets('3 sets of 8 at 80 kg bench press')).toEqual([[80, 8], [80, 8], [80, 8]]);
    expect(sets('squat 3 sæt af 8 med 80 kilo')).toEqual([[80, 8], [80, 8], [80, 8]]);
  });
  it('time and distance', () => {
    const r = parseWorkoutText('plank 60 seconds then run 5 km in 25 minutes').rows;
    expect(r[0]).toMatchObject({ query: 'plank', sets: [{ durationSec: 60 }] });
    expect(r[1]).toMatchObject({ query: 'run', sets: [{ distanceM: 5000, durationSec: 1500 }] });
  });
  it('pounds are kept as said', () => {
    expect(parseWorkoutText('bench 135 lb for 5').rows[0].sets[0]).toEqual({ kg: 61.23, reps: 5, entered: { value: 135, unit: 'lb' } });
  });
  it('sets with no exercise, or an exercise with no sets, are not a phrase', () => {
    expect(parseWorkoutText('bench press').rows).toEqual([]);
    expect(parseWorkoutText('80 for 8').rows).toEqual([]);
  });
  it('an unsupported count is returned unread and never silently shortened', () => {
    for (const phrase of ['squat 100 x 5 x 99', 'bench 13 sets of 5 at 80 kg', 'bench 3 sets of 0 at 80 kg', 'bench 0 sets of 5 at 80 kg']) {
      expect(parseWorkoutText(phrase)).toEqual({ rows: [], unread: [phrase], outOfRange: true });
    }
    expect(sets('bench 12 sets of 5 at 80 kg')).toHaveLength(12);
  });
});

describe('finding the exercise', () => {
  const best = (q: string) => matchExercises(q)[0]?.exercise.name;
  it('gym names land on the lift people mean', () => {
    expect(best('bench')).toBe('Barbell Bench Press');
    expect(best('squat')).toBe('Back Squat');
    expect(best('rdl')).toBe('Romanian Deadlift');
    expect(best('pull ups')).toBe('Pull-up');
  });
  it('nothing like it, nothing found', () => {
    expect(matchExercises('quantum banana')).toEqual([]);
  });
});

describe('Codex review of #51', () => {
  it('a second set with its own weight is not read as more reps', () => {
    expect(sets('bench press 80 for 8 and 60 for 10')).toEqual([[80, 8], [60, 10]]); // a second set with its own weight is its own set
    expect(sets('bench press 80 for 8, 8 and 6')).toEqual([[80, 8], [80, 8], [80, 6]]);
  });
  it('durations and distances use whole units', () => {
    expect(parseWorkoutText('plank 1 minute').rows[0]).toMatchObject({ query: 'plank', sets: [{ durationSec: 60 }] });
    expect(parseWorkoutText('run 1 mile').rows[0]).toMatchObject({ query: 'run', sets: [{ distanceM: 1609.344 }] });
    expect(parseWorkoutText('run 400 m').rows[0].sets[0].distanceM).toBe(400);
  });
  it('letters in an exercise name stay: "extension" keeps its x', () => {
    expect(parseWorkoutText('leg extension 40 for 10').rows[0].query).toBe('leg extension');
    expect(parseWorkoutText('back extension 10 reps').rows[0].query).toBe('back extension');
  });
  it('"bench 80 x 8" with no unit is not guessed', () => {
    expect(parseWorkoutText('bench 80 x 8').rows).toEqual([]);
    expect(sets('bench 80 kg x 8')).toEqual([[80, 8]]);
  });
});

describe('Codex review of #51, round 2', () => {
  it('a long run of digits cannot freeze the parser', () => {
    for (const n of [30, 60, 500]) {
      const t0 = performance.now();
      parseWorkoutText(`bench ${'1'.repeat(n)}`);
      parseWorkoutText(`bench ${'8 '.repeat(n)}reps`);
      expect(performance.now() - t0).toBeLessThan(1000);
    }
  });
  it('rep counts are separated: 8, 8 and 6 reps at 80', () => {
    expect(sets('bench 8, 8 and 6 reps at 80 kg')).toEqual([[80, 8], [80, 8], [80, 6]]);
    expect(sets('bench 8 8 6 reps at 80 kg')).toEqual([[80, 8], [80, 8], [80, 6]]);
  });
});

describe('Codex review of #51, round 4', () => {
  it('number words inside an exercise name stay; number words that are quantities still count', () => {
    expect(parseWorkoutText('One-arm Dumbbell Row 20 kg for 10').rows[0]).toMatchObject({ query: 'one-arm dumbbell row', sets: [{ kg: 20, reps: 10 }] });
    expect(parseWorkoutText('one arm dumbbell row twenty kg for ten').rows[0]).toMatchObject({ query: 'one arm dumbbell row', sets: [{ kg: 20, reps: 10 }] });
    expect(sets('bench press eighty for eight')).toEqual([[80, 8]]);
    expect(sets('bench three sets of eight at eighty')).toEqual([[80, 8], [80, 8], [80, 8]]);
    expect(sets('bench eight eight six reps at eighty kg')).toEqual([[80, 8], [80, 8], [80, 6]]);
  });
});

describe('Codex review of #51, round 5', () => {
  it('spelled-out weight units are matched whole', () => {
    expect(parseWorkoutText('bench 8 reps at 80 kilograms').rows[0]).toMatchObject({ query: 'bench', sets: [{ kg: 80, reps: 8 }] });
    expect(parseWorkoutText('bench 3 sets of 8 at 80 kilograms').rows[0].sets).toHaveLength(3);
    expect(parseWorkoutText('bench 80 kilograms for 8').rows[0]).toMatchObject({ query: 'bench', sets: [{ kg: 80, reps: 8 }] });
    expect(parseWorkoutText('bench 135 pounds for 5').rows[0].sets[0].entered).toEqual({ value: 135, unit: 'lb' });
  });
});

describe('Codex review of #51, round 6', () => {
  it('compound number words are one number', () => {
    expect(sets('bench twenty five reps at eighty kg')).toEqual([[80, 25]]);
    expect(sets('bench eighty two for eight')).toEqual([[82, 8]]);
  });
  it('a leading decimal point is kept', () => {
    expect(parseWorkoutText('run .5 km').rows[0].sets[0].distanceM).toBe(500);
    expect(parseWorkoutText('plank .5 minutes').rows[0].sets[0].durationSec).toBe(30);
    expect(parseWorkoutText('barbell curl .5 kg for 10').rows[0].sets[0].kg).toBe(0.5);
  });
});

describe('Codex review of #51, round 9', () => {
  it('a rep label at the end of a continuation list is fine', () => {
    expect(sets('bench 80 for 8, 8 and 6 reps')).toEqual([[80, 8], [80, 8], [80, 6]]);
    expect(parseWorkoutText('bench press 80 for 8 and 60 kg').rows).toEqual([]);
  });
});

describe('Codex review of #51, round 11', () => {
  it('compact multiplication is as ambiguous as spaced', () => {
    expect(parseWorkoutText('bench 80x8').rows).toEqual([]);
    expect(parseWorkoutText('bench 8 x80').rows).toEqual([]);
    expect(sets('bench 80kg x8')).toEqual([[80, 8]]);
    expect(sets('squat 100 x 5 x 3')).toEqual([[100, 5], [100, 5], [100, 5]]);
  });
  it('all the teens are number words', () => {
    expect(sets('bench eleven reps at eighty kg')).toEqual([[80, 11]]);
    expect(sets('bench nineteen reps at sixty kg')).toEqual([[60, 19]]);
    expect(sets('bænkpres femten gange på firs kilo')).toEqual([[80, 15]]);
  });
});
