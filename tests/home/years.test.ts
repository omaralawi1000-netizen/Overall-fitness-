// Years of records must not make a page slow. The time a test takes on a PC says little (Home took 3.7 seconds on the OnePlus
// and an instant here, 24 Dec), so what is counted is the work itself: how often the app asks for the things that cost a
// phone the most, and how often it reads every record again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildFacts } from '../../src/coach/facts';
import { lookBack } from '../../src/coach/look-back';
import type { AnyRecord } from '../../src/engine/model';
import { dayView, weekStrip } from '../../src/food/day';
import { homeDay } from '../../src/home/home';
import { strength } from '../../src/progress/lifts';
import { readTraining } from '../../src/progress/read';
import { review } from '../../src/progress/review';
import { workoutMonths } from '../../src/progress/week';
import { practice, rec, TZ } from './log';
import { years } from './years';

const NOW = Date.UTC(2026, 11, 17, 14), MINUTE = 60_000;
const o = (now = NOW) => ({ now, tz: TZ });
/** Fresh objects each time, so nothing kept from the test before helps. */
let records: AnyRecord[];
beforeEach(() => { records = years(); });
afterEach(() => { vi.restoreAllMocks(); });

function count<T>(f: () => T) {
  const spies = {
    compare: vi.spyOn(String.prototype, 'localeCompare'), pattern: vi.spyOn(RegExp.prototype, 'exec'), split: vi.spyOn(String.prototype, 'split'),
    number: vi.spyOn(Number.prototype, 'toLocaleString'), clock: vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts'),
  };
  const got = f();
  const n = Object.fromEntries(Object.entries(spies).map(([k, s]) => [k, s.mock.calls.length])) as Record<keyof typeof spies, number>;
  vi.restoreAllMocks();
  return { got, n };
}

describe('three years of records', () => {
  it('are as many as somebody who logs a lot has', () => {
    const of = (kind: string) => records.filter((r) => r.kind === kind).length;
    expect(of('activity')).toBeGreaterThan(680);
    expect(of('session')).toBeGreaterThan(200);
    expect(of('food')).toBeGreaterThan(2000);
    expect(records.length).toBeGreaterThan(8000);
  });

  const pages: Record<string, () => unknown> = {
    'Home': () => homeDay(records, { ...o(), lang: 'en' }),
    'Strength': () => strength(readTraining(records, o())),
    'the weekly review': () => review(readTraining(records, o()), '2026-12-07'),
    'all workouts': () => workoutMonths(readTraining(records, o()), { lang: 'en' }),
    'Food': () => [dayView(records, '2026-12-17'), weekStrip(records, '2026-12-17', '2026-12-17')],
    'what the Coach reads': () => buildFacts(records, o()),
    'the Coach looking back': () => lookBack(records, { what: ['training', 'food', 'sleep'], from: '2026-06-01', to: '2026-12-17' }, { ...o(), lang: 'en' }),
  };
  // each limit is far under one per record, and about double what it takes today
  const most: Partial<Record<string, number>> = { 'the Coach looking back': 13_000 };
  for (const [name, open] of Object.entries(pages)) {
    it(`${name} makes no slow call per record`, () => {
      const { n } = count(open);
      expect(n.compare, 'localeCompare').toBe(0);
      expect(n.number, 'toLocaleString').toBeLessThan(20);
      expect(n.clock, 'asking the system for the time').toBeLessThan(600);
      expect(n.pattern, 'patterns tried on a text').toBeLessThan(most[name] ?? 1000);
      expect(n.split, 'texts split').toBeLessThan(1000);
    });
  }

  it('a new minute on Home reads next to nothing again', () => {
    homeDay(records, { ...o(), lang: 'en' });
    const { n } = count(() => homeDay(records, { ...o(NOW + MINUTE), lang: 'en' }));
    expect(n.pattern).toBeLessThan(500);
    expect(n.clock).toBeLessThan(200);
    expect(readTraining(records, o(NOW + MINUTE)).workouts).toBe(readTraining(records, o()).workouts);
  });
});

describe('the reading of the training that is kept', () => {
  const read = (rs: AnyRecord[], now = NOW) => readTraining(rs, o(now));
  it('is the same as a fresh one a minute later, but for the time', () => {
    const first = read(records), later = read([...records], NOW + MINUTE);
    expect(later.workouts).toBe(first.workouts);
    expect(later.now).toBe(NOW + MINUTE);
    const fresh = read(years(), NOW + MINUTE);
    expect({ ...later, info: 0, weekOf: 0 }).toEqual({ ...fresh, info: 0, weekOf: 0 });
    expect(strength(later)).toEqual(strength(fresh));
  });
  it('is read again when a record changes, comes or goes', () => {
    const first = read(records), i = records.findIndex((r) => r.kind === 'session'), gone = records.map((r, k) => (k === i ? { ...r, deleted: { at: NOW, by: 'x' } } as AnyRecord : r));
    expect(read(gone).workouts).toHaveLength(first.workouts.length - 1);
    expect(read([...records, practice(8, 12, 0, 60)]).practices).toHaveLength(first.practices.length + 1);
    expect(read(records).workouts, 'and the one before is still right').toHaveLength(first.workouts.length);
  });
  it('lets something already written for later today in when its time comes', () => {
    const later = [...records, practice(17, 17, 0, 60), rec('soon', 'bodyweight', NOW + 5 * MINUTE, { kg: 71 })];
    const before = read(later);
    expect(before.practices.some((p) => p.ids.includes('p17'))).toBe(false);
    expect(read(later, NOW + 4 * MINUTE).weight).toBe(before.weight);
    expect(read(later, NOW + 6 * MINUTE).weight).toEqual(read([...years(), ...later.slice(-2)], NOW + 6 * MINUTE).weight);
    const evening = NOW + 5 * 60 * MINUTE;
    expect(read(later, evening).practices.some((p) => p.ids.includes('p17'))).toBe(true);
    expect(read(later).practices.some((p) => p.ids.includes('p17')), 'and not when the clock is set back').toBe(false);
  });
  it('is read again on a new day', () => {
    expect(read(records).today).toBe('2026-12-17');
    expect(read(records, NOW + 20 * 60 * MINUTE).today).toBe('2026-12-18');
  });
});
