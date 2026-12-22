import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { sleepAndLifts } from '../../src/health/sleepAndLifts';
import { TODAY, clock, night, workout } from './made';

/** `n` bench days, two days apart. `kg(i)` the day's best, `short(i)` a night of 5 h, `known(i)` whether the night arrived. */
function days(n: number, kg: (i: number) => number, short: (i: number) => boolean, known: (i: number) => boolean = () => true): AnyRecord[] {
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(TODAY, -2 * i);
    return [...workout(day, '10:00', 60, { 'bench-press': [[kg(i), 5]] }), ...(known(i) ? [night(day, short(i) ? '02:00' : '23:00', '07:00')] : [])];
  }).flat();
}
const third = (i: number) => i % 3 === 0;
// the first two and last two sessions have too little to be held against on one side, so they never count
/** small, repeatable ups and downs, as real training has */
const wobble = (i: number) => [0, 0.8, -0.7, 0.4, -0.3, 0.9, -0.8][i % 7];

describe('does short sleep show in your lifts', () => {
  it('sees a drop that is really there, while the lift climbs', () => {
    const r = sleepAndLifts(days(36, (i) => 100 - i * 0.3 + wobble(i) - (third(i) ? 5 : 0), third), clock());
    expect(r).toMatchObject({ found: 'lower', shortDays: 11, otherDays: 20 });
    expect(r.found === 'lower' && r.percent).toBeCloseTo(-5, 0);
  });

  it('says there is no clear difference when there is none', () => {
    const r = sleepAndLifts(days(36, (i) => 100 - i * 0.3 + wobble(i), third), clock());
    expect(r).toMatchObject({ found: 'nothingClear', shortDays: 11, otherDays: 20 });
  });

  it('is not fooled by getting stronger while nights get shorter', () => {
    // short nights only in the newer half, and the lift climbs the whole time
    expect(sleepAndLifts(days(40, (i) => 120 - i + wobble(i), (i) => i < 24 && i % 2 === 0), clock())).toMatchObject({ found: 'nothingClear' });
  });

  it('does not make something of a drop under one percent', () => {
    expect(sleepAndLifts(days(36, (i) => 100 - (third(i) ? 0.7 : 0), third), clock())).toMatchObject({ found: 'nothingClear', percent: -0.7 });
  });

  it('does not tie a workout after midnight to the night that came after it', () => {
    const late = days(36, (i) => 100 - (third(i) ? 5 : 0), third).map((r) => (r.kind === 'session' ? { ...r, startedAt: r.startedAt! - 9.5 * 3600_000 } : r));
    expect(sleepAndLifts(late, clock())).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 0 });
  });

  it('waits for eight days of each kind', () => {
    expect(sleepAndLifts(days(24, (i) => 100 - (third(i) ? 10 : 0), third), clock())).toEqual({ found: 'tooFew', shortDays: 7, otherDays: 12, needed: 8 });
    expect(sleepAndLifts([], clock())).toEqual({ found: 'tooFew', shortDays: 0, otherDays: 0, needed: 8 });
  });

  it('leaves out days whose night is not known', () => {
    expect(sleepAndLifts(days(36, () => 100, third, (i) => !third(i)), clock())).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 21 });
  });
});
