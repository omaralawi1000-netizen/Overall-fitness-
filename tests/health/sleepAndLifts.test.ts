import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { sleepAndLifts } from '../../src/health/sleepAndLifts';
import { TODAY, night, read, workout } from './made';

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
    const r = sleepAndLifts(read(days(36, (i) => 100 - i * 0.3 + wobble(i) - (third(i) ? 5 : 0), third)));
    expect(r).toMatchObject({ found: 'lower', shortDays: 11, otherDays: 20 });
    expect(r.found === 'lower' && r.percent).toBeCloseTo(-5, 0);
  });

  it('says there is no clear difference when there is none', () => {
    const r = sleepAndLifts(read(days(36, (i) => 100 - i * 0.3 + wobble(i), third)));
    expect(r).toMatchObject({ found: 'nothingClear', shortDays: 11, otherDays: 20 });
  });

  it('is not fooled by getting stronger while nights get shorter', () => {
    // short nights only in the newer half, and the lift climbs the whole time
    expect(sleepAndLifts(read(days(40, (i) => 120 - i + wobble(i), (i) => i < 24 && i % 2 === 0)))).toMatchObject({ found: 'nothingClear' });
  });

  it('does not make something of a drop under one percent', () => {
    expect(sleepAndLifts(read(days(36, (i) => 100 - (third(i) ? 0.7 : 0), third)))).toMatchObject({ found: 'nothingClear', percent: -0.7 });
  });

  it('does not tie a workout after midnight to the night that came after it', () => {
    const late = days(36, (i) => 100 - (third(i) ? 5 : 0), third);
    // moved from ten in the morning to half past midnight, once with and once without its start time
    const moved = (keepStart: boolean) => late.map((r) => (r.kind === 'session' ? { ...r, startedAt: keepStart ? r.startedAt! - 9.5 * 3600_000 : undefined, endedAt: r.endedAt! - 9.5 * 3600_000 } : r));
    expect(sleepAndLifts(read(moved(true)))).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 0 });
    expect(sleepAndLifts(read(moved(false)))).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 0 });
  });

  it('goes by the sleep that came just before, whatever day the workout counts on', () => {
    const bench = (day: string, time: string) => workout(day, time, 60, { 'bench-press': [[100, 1]] });
    // up at two after five hours, bench at half past two, which with a day start of four still counts on the fifth
    const settings = { ...night(TODAY, '23:00', '07:00'), id: 'settings', kind: 'settings', dayStartHour: 4, weekStart: 1, language: 'en', units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as unknown as AnyRecord;
    const rs = [settings, ...['2026-12-01', '2026-12-03', '2026-12-08', '2026-12-10'].flatMap((d) => bench(d, '10:00')), ...bench('2026-12-06', '02:30'), night('2026-12-05', '00:00', '07:00'), night('2026-12-06', '21:00', '02:00')];
    expect(sleepAndLifts(read(rs))).toMatchObject({ shortDays: 1, otherDays: 0 });
  });

  it('leaves out a workout nobody knows the time of', () => {
    const rs = days(36, () => 100, third).map((r) => (r.kind === 'session' ? { ...r, startedAt: undefined, endedAt: undefined } : r));
    expect(sleepAndLifts(read(rs))).toMatchObject({ shortDays: 0, otherDays: 0, liftDays: 36 });
  });

  it('does not take steady progress for sleep, however the short nights fall', () => {
    // every other week a rested session and, the day after, one on five hours; a quarter of a kilo stronger each day
    const on = (d: number, from?: string) => { const day = addDays(TODAY, d - 170); return [...workout(day, '10:00', 60, { 'bench-press': [[100 + 0.25 * d, 1]] }), ...(from ? [night(day, from, '07:00')] : [])]; };
    const rs = Array.from({ length: 16 }, (_, k) => k - 4).flatMap((j) => (j >= 0 && j < 8 ? [...on(14 * j, '23:00'), ...on(14 * j + 1, '02:00')] : on(14 * j)));
    expect(sleepAndLifts(read(rs))).toMatchObject({ found: 'nothingClear', shortDays: 8, otherDays: 8 });
  });

  it('calls nothing lower that a few bad days alone could make', () => {
    const bad = (i: number) => (i >= 7 && i <= 9 ? 96 : i >= 2 && i <= 6 ? 99.8 : 100);
    expect(sleepAndLifts(read(days(20, bad, (i) => i >= 2 && i <= 9)))).toMatchObject({ found: 'nothingClear' });
  });

  it('waits for eight days of each kind', () => {
    expect(sleepAndLifts(read(days(24, (i) => 100 - (third(i) ? 10 : 0), third)))).toEqual({ found: 'tooFew', shortDays: 7, otherDays: 12, liftDays: 24, needed: 8 });
    expect(sleepAndLifts(read([]))).toEqual({ found: 'tooFew', shortDays: 0, otherDays: 0, liftDays: 0, needed: 8 });
  });

  it('leaves out days whose night is not known', () => {
    expect(sleepAndLifts(read(days(36, () => 100, third, (i) => !third(i))))).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 21 });
  });
});
