import { describe, expect, it } from 'vitest';
import { setWords } from '../../src/progress/words';

describe('a set in words', () => {
  it('says a set as it is known, never a zero nobody wrote', () => {
    const kg = { lang: 'en', unit: 'kg', far: 'km' } as const;
    const lift = { logType: 'weightReps' as const };
    expect(setWords(lift, { kg: 62.5, reps: 8 }, kg)).toBe('62.5 kg × 8');
    expect(setWords(lift, { reps: 8 }, kg)).toBe('8 reps');
    expect(setWords(lift, { kg: 80 }, kg)).toBe('80 kg');
    expect(setWords(lift, {}, kg)).toBe('Done, numbers not known');
    expect(setWords(lift, undefined, kg)).toBe('Not done');
    expect(setWords({ logType: 'bodyweightReps' }, { kg: 0, reps: 12 }, kg)).toBe('12 reps');
    expect(setWords({ logType: 'bodyweightReps' }, { kg: 10, reps: 5 }, kg)).toBe('5 reps, +10 kg');
    expect(setWords({ logType: 'duration' }, { durationSec: 45 }, kg)).toBe('0:45');
    expect(setWords({ logType: 'distance' }, { durationSec: 1500, distanceM: 5000 }, kg)).toBe('25:00, 5 km');
    expect(setWords({ logType: 'distance' }, { distanceM: 8046.72 }, { ...kg, far: 'mi' })).toBe('5 mi');
  });
});
