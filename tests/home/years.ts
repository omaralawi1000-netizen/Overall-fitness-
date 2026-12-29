/**
 * Three made-up years of somebody who logs a lot, for `tests/home/years.test.ts`: about 700 practices (many of them "other"
 * with a name, half of them on the watch too), 200 workouts, food most days, nights, steps and weigh-ins.
 */
import type { AnyRecord } from '../../src/engine/model';
import { full, TZ } from './log';

const NOW = Date.UTC(2026, 11, 17, 14), DAY = 86_400_000;
const NAMES = ['Fodbold', 'Football', 'Brydning', 'Yoga', 'Padel', 'Styrketræning', 'Spinning', 'Other', 'Klatring'];

export function years(): AnyRecord[] {
  const out: AnyRecord[] = [...full];
  const add = (id: string, kind: string, ms: number, more: object) => {
    out.push({ id, kind, v: 1, at: ms, tz: TZ, source: 'import', createdAt: ms, updatedAt: ms, rev: 1, ...more } as unknown as AnyRecord);
  };
  for (let i = 1100; i > 20; i--) {
    const start = Math.floor(NOW / DAY) * DAY - i * DAY, day = new Date(start).toISOString().slice(0, 10), h = (x: number) => start + x * 3600e3;
    if (i % 3 === 0) {
      const name = NAMES[i % NAMES.length];
      add(`y-a${i}`, 'activity', h(17), { day, type: 'other', name, startAt: h(17), durationSec: 4500 });
      if (i % 2) add(`y-w${i}`, 'activity', h(17), { day, type: 'other', name: i % 5 ? name : 'Other', startAt: h(17) + 300e3, durationSec: 4300, hcId: `hc${i}`, avgHr: 130 });
    }
    if (i % 5 === 0) add(`y-g${i}`, 'activity', h(8), { day, type: 'walk', startAt: h(8), durationSec: 2400, hcId: `hg${i}` });
    if (i % 5 === 1) {
      const id = `y-s${i}`;
      add(id, 'session', h(15), { day, name: 'Pull', state: 'finished', events: [], routineId: 'r-pull', startedAt: h(15), endedAt: h(16), pausedMs: 0 });
      ['barbell-row', 'lat-pulldown', 'barbell-curl'].forEach((exerciseId, order) => {
        add(`${id}.${order}`, 'slot', h(15), { day, sessionId: id, exerciseId, order });
        for (let n = 0; n < 3; n++) add(`${id}.${order}.${n}`, 'set', h(15), { day, sessionId: id, slotId: `${id}.${order}`, order: n, type: 'working', planned: { reps: 8 }, done: { at: h(15) + n * 60e3, kg: 40 + ((1100 - i) % 30), reps: 8 } });
      });
    }
    if (i % 4) for (const [meal, at, protein] of [['breakfast', 6.5, 38], ['lunch', 11, 54], ['dinner', 18, 58]] as const) {
      add(`y-f${i}-${meal}`, 'food', h(at), { name: meal === 'lunch' ? 'Kylling og ris' : 'Skyr', meal, dataSource: 'custom', portion: { amount: 200, unit: 'g' }, grams: 200, estimated: false, nutrients: { kcal: 600, protein } });
    }
    if (i % 2) add(`y-b${i}`, 'bodyweight', h(6), { kg: 80 + (i % 9) / 10 });
    add(`y-h${i}`, 'healthDay', h(21), { day, steps: 6000 + (i % 40) * 100, restHr: 55 + (i % 4) });
    add(`y-n${i}`, 'sleep', h(5.5), { source: 'health', start: h(-1.5), end: h(5.5), minutes: 420 });
  }
  return out;
}
