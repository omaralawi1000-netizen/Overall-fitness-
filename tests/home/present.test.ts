import { describe, expect, it } from 'vitest';
import { occurrence, Presenter } from '../../src/home/present';
import { pull, T, THU, thursday } from '../../src/home/thursday';

// After Pull: the result shows once (story 'trained', seenKey result:pull-3) for 90 minutes after 16:20.
const after = (now: number) => {
  const { seen: _s, visit: _v, ...f } = thursday(now, {
    sessions: [pull(THU, { done: true })],
    finished: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, endedAt: T(THU, 16, 20), newPlace: 'City Bay',
      key: { lift: { en: 'Rows', da: 'Roning' }, kg: 66, reps: 8, targetKg: 64 } },
    food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] },
  });
  return f;
};
const lunchTime = () => {
  const { seen: _s, visit: _v, ...f } = thursday(T(THU, 12, 5), { food: { ...thursday(0).food, proteinLogged: 38, logged: ['breakfast'] } });
  return f;
};

describe('the presenter', () => {
  it('marks a story seen after 1.5 s in front of him, and it stays away on the next visit', () => {
    const p = new Presenter();
    expect(p.show(after(T(THU, 16, 25)), 'en', 0).story).toBe('trained');
    expect(p.show(after(T(THU, 16, 25)), 'en', 1000).story).toBe('trained');
    expect(p.show(after(T(THU, 16, 25)), 'en', 1600).story).toBe('trained');   // seen now, still shown this visit
    p.resume();
    expect(p.show(after(T(THU, 16, 30)), 'en', 2000).story).not.toBe('trained');
  });

  it('a visit that ends before 1.5 s does not use it up', () => {
    const p = new Presenter();
    p.show(after(T(THU, 16, 25)), 'en', 0);
    p.show(after(T(THU, 16, 25)), 'en', 900);
    p.resume();
    expect(p.show(after(T(THU, 16, 26)), 'en', 1000).story).toBe('trained');
  });

  it('keeps the story while he looks, even when its window passes (no flicker)', () => {
    const p = new Presenter();
    expect(p.show(after(T(THU, 17, 49)), 'en', 0).story).toBe('trained');
    expect(p.show(after(T(THU, 17, 51)), 'en', 2000).story).toBe('trained');
    // corrected data ends the hold
    expect(p.show(after(T(THU, 17, 51)), 'en', 2500, 1).story).not.toBe('trained');
  });

  it('commits each occurrence once; Undo frees it again', () => {
    const p = new Presenter();
    const h = p.show(lunchTime(), 'en', 0);
    expect(h.pill?.cmd).toMatchObject({ kind: 'logMeal', slot: 'lunch', day: THU });
    const txn = p.act(h.pill!, 100);
    expect(txn).toBeTruthy();
    expect(p.act(h.pill!, 200)).toBeNull();   // a second tap does nothing
    p.undo(txn!);
    expect(p.act(h.pill!, 300)).not.toBe(txn);
  });

  it('holds a logged meal pill for 4 s with Undo, while the story underneath moves on', () => {
    const p = new Presenter();
    const f = lunchTime();
    const h = p.show(f, 'en', 0);
    const txn = p.act(h.pill!, 0)!;
    const logged = { ...f, food: { ...f.food, proteinLogged: 80, logged: ['breakfast', 'lunch'] as ('breakfast' | 'lunch')[] } };
    const held = p.show(logged, 'en', 1000);
    expect(held).toMatchObject({ logged: true, undo: txn, pill: { title: 'Chicken wrap' } });
    expect(held.story).not.toBe('mealNow');
    expect(p.show(logged, 'en', 4100).logged).toBeUndefined();
  });

  it('names every occurrence apart', () => {
    expect(occurrence({ kind: 'doneSet', workoutId: 'pull-3', setId: 's3', set: 3, lift: 'Rows', kg: 64, reps: 8 }))
      .not.toBe(occurrence({ kind: 'doneSet', workoutId: 'pull-3', setId: 's4', set: 4, lift: 'Rows', kg: 64, reps: 8 }));
    expect(occurrence({ kind: 'logMeal', day: 3, slot: 'lunch', meal: 'Chicken wrap', portion: '1 wrap', protein: 42 }))
      .not.toBe(occurrence({ kind: 'logMeal', day: 4, slot: 'lunch', meal: 'Chicken wrap', portion: '1 wrap', protein: 42 }));
  });
});
