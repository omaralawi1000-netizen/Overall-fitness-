import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays, dayKeyAt } from '../../src/engine/time';
import { withinPeriods } from '../../src/health/compare';
import { sleepAndLifts } from '../../src/health/sleepAndLifts';
import { TODAY, TZ, healthDay, night, read, workout } from './made';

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
    const r = sleepAndLifts(read(days(60, (i) => 100 - i * 0.3 + wobble(i) - (third(i) ? 5 : 0), third)));
    expect(r).toMatchObject({ found: 'lower', shortDays: 19, otherDays: 36 });
    // five kilos off a lift of about ninety
    expect(r.found === 'lower' && r.percent).toBeCloseTo(-5.5, 1);
  });

  it('says there is no clear difference when there is none', () => {
    const r = sleepAndLifts(read(days(60, (i) => 100 - i * 0.3 + wobble(i), third)));
    expect(r).toMatchObject({ found: 'nothingClear', shortDays: 19, otherDays: 36 });
  });

  it('is not fooled by getting stronger while nights get shorter', () => {
    // short nights only in the newer half, and the lift climbs the whole time
    expect(sleepAndLifts(read(days(100, (i) => 160 - i * 0.6 + wobble(i), (i) => i < 60 && i % 2 === 0)))).toMatchObject({ found: 'nothingClear' });
  });

  it('does not make something of a drop under one percent', () => {
    expect(sleepAndLifts(read(days(60, (i) => 100 - (third(i) ? 0.7 : 0), third)))).toMatchObject({ found: 'nothingClear', percent: -0.7 });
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

  it('does not reach back past a night that is only partly known', () => {
    const bench = (day: string) => workout(day, '10:00', 60, { 'bench-press': [[100, 1]] });
    const rs = ['2026-12-01', '2026-12-03', '2026-12-06', '2026-12-08', '2026-12-10'].flatMap(bench);
    expect(sleepAndLifts(read([...rs, night('2026-12-05', '15:00', '23:00'), night('2026-12-06', '04:00', '06:00')]))).toMatchObject({ shortDays: 0, otherDays: 0 });
  });

  it('compares short nights only with others from the same weeks', () => {
    // eight short nights in one strong stretch and eight long ones in another, every one of those lifts the same
    const plan: [number, number, string?][] = [[4, 105], [8, 100, '02:00'], [4, 105], [4, 100], [8, 100, '23:00'], [4, 100]];
    const each = plan.flatMap(([n, kg, from]) => Array.from({ length: n }, () => [kg, from] as const));
    const rs = each.flatMap(([kg, from], i) => { const day = addDays(TODAY, 2 * (i - 31)); return [...workout(day, '10:00', 60, { 'bench-press': [[kg, 1]] }), ...(from ? [night(day, from, '07:00')] : [])]; });
    expect(sleepAndLifts(read(rs)).found).not.toBe('lower');
  });

  it('counts an old day total only when the total itself is short', () => {
    const old = (sleepMin: number) => days(24, () => 100, third, third).map((r) => (r.kind === 'sleep' ? healthDay(dayKeyAt(r.end, TZ), { sleepMin, sleepStart: r.end - 4 * 3600_000, sleepEnd: r.end }) : r));
    expect(sleepAndLifts(read(old(480)))).toMatchObject({ shortDays: 0, otherDays: 0 });
    expect(sleepAndLifts(read(old(330)))).toMatchObject({ otherDays: 0 });
    expect(sleepAndLifts(read(old(330))).shortDays).toBeGreaterThan(0);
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

  it('calls nothing lower that one bad month alone could make', () => {
    // one stretch with many short nights and a deep drop, and nothing at all in the others
    expect(withinPeriods([[Array(12).fill(-5), Array(12).fill(0)], [[0], [0]], [[0], [0]], [[0], [0]]]).steady).toBe(false);
    expect(withinPeriods([[[-4], [0]], [[-5], [0]], [[-6], [0]], [[-5], [0]]]).steady).toBe(true);
    // short nights all along, and the lift only drops in the newest four weeks
    expect(sleepAndLifts(read(days(60, (i) => 100 - (third(i) && i < 14 ? 6 : 0), third)))).toMatchObject({ found: 'nothingClear' });
  });

  it('waits for eight days of each kind', () => {
    expect(sleepAndLifts(read(days(24, (i) => 100 - (third(i) ? 10 : 0), third)))).toEqual({ found: 'tooFew', shortDays: 7, otherDays: 12, liftDays: 24, needed: 8, months: 2, monthsNeeded: 4 });
    expect(sleepAndLifts(read([]))).toEqual({ found: 'tooFew', shortDays: 0, otherDays: 0, liftDays: 0, needed: 8, months: 0, monthsNeeded: 4 });
  });

  it('leaves out days whose night is not known', () => {
    expect(sleepAndLifts(read(days(36, () => 100, third, (i) => !third(i))))).toMatchObject({ found: 'tooFew', shortDays: 0, otherDays: 21 });
  });
});
