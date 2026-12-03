import { describe, expect, it } from 'vitest';
import { liftHistories } from '../../src/app/lift-history';
import type { AnyRecord } from '../../src/engine/model';

describe('the workout’s logged history', () => {
  it('uses the best performed working set per closed workout in date order', () => {
    const session = (id: string, endedAt: number, state = 'finished') => ({ id, kind: 'session', state, endedAt });
    const slot = (sessionId: string) => ({ id: sessionId + '-lift', kind: 'slot', exerciseId: 'bench-press', sessionId });
    const set = (sessionId: string, kg: number, reps: number, extra: object = {}) => ({
      id: [sessionId, kg, reps].join('-'), kind: 'set', type: 'working', slotId: sessionId + '-lift', sessionId, done: { at: 5, kg, reps }, ...extra,
    });
    const records = [
      session('second', 20), slot('second'), set('second', 80, 8), set('second', 80, 10),
      session('first', 10), slot('first'), set('first', 82.5, 6), set('first', 120, 4, { type: 'warmup' }), set('first', 111, 4, { deleted: 5 }),
      session('unfinished', 25, 'abandoned'), slot('unfinished'), set('unfinished', 73.5, 9),
      session('open', 20, 'active'), slot('open'), set('open', 200, 8), session('future', 40), slot('future'), set('future', 210, 8),
      set('first', 100, 8, { done: undefined, planned: { kg: 100, reps: 8 } }),
    ] as unknown as AnyRecord[];
    expect(liftHistories([], 30).size).toBe(0);
    expect(liftHistories(records, 30).get('bench-press')).toEqual({ last: [73.5, 9], best: [82.5, 6], hist: [82.5, 80, 73.5] });
  });
});
