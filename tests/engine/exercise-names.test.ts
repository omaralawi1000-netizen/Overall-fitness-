import { describe, expect, it } from 'vitest';
import { matchExercises, SURE } from '../../src/engine/parse/workout';

describe('a lift said with its gear', () => {
  const first = (q: string) => { const [a, b] = matchExercises(q); return a && a.score >= SURE ? a.exercise.name : `? ${[a, b].flatMap((x) => (x ? [x.exercise.name] : [])).join(', ')}`; };
  it('is the lift the catalog has for that gear, in both languages', () => {
    expect(['dumbbell Romanian deadlift', 'db rdl', 'rumænsk dødløft med håndvægte', 'dumbbell bulgarian split squat', 'machine leg press'].map(first)).toEqual(['Romanian Deadlift', 'Romanian Deadlift', 'Romanian Deadlift', 'Bulgarian Split Squat', 'Leg Press']);
    expect(['dumbbell row', 'dumbbell squat', 'dumbbell lunges', 'bænkpres med håndvægte'].map(first)).toEqual(['One-arm Dumbbell Row', 'Goblet Squat', 'Walking Lunge', 'Dumbbell Bench Press']);
  });
  it('leaves what it knew as it was, and gear the lift is not done with is no such lift', () => {
    expect(['machine row', 'dumbbell curl', 'barbell squat', 'cable row'].map(first)).toEqual(['Machine Row', 'Dumbbell Curl', 'Back Squat', 'Seated Cable Row']);
    expect(first('kettlebell leg press')).toMatch(/^\?/u);
    // part of a name beside the gear is close, not certain
    expect(first('dumbbell raise')).toMatch(/^\? .*Raise/u);
  });
});
