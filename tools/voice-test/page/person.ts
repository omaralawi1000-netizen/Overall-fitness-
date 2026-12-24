/** The made-up person of the voice test: twelve weeks up to today, so "last Push", "how did I sleep" and "what's today" always have an answer. */
import type { NewRecord } from '../../../src/engine/plan';
import { addDays, dayKeyAt, weekdayOf } from '../../../src/engine/time';

const HOUR = 3600_000;
type Lift = [exerciseId: string, sets: [kg: number, reps: number][]];

export function person(now: number, tz: string): NewRecord[] {
  const today = dayKeyAt(now, tz);
  /** a clock time on a day; the made-up day never runs ahead of the real one */
  const at = (day: string, hour: number) => {
    const noon = Date.parse(`${day}T12:00:00Z`), shown = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(noon));
    return Math.min(noon + (hour - shown) * HOUR, now - 5 * 60_000);
  };
  const wd = (ahead: number) => (weekdayOf(today) + ahead) % 7;
  const push = wd(0), wrestle = [wd(1), wd(4)], legs = wd(2), pull = wd(5);
  const out: Record<string, unknown>[] = [
    { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2700, protein: 170, waterMl: 2500 } },
    { id: 'm-goal', kind: 'memory', text: 'Wants to get stronger and lose a bit of fat, and bench 105 kg this spring', topic: 'goal', scope: 'standing', validFrom: addDays(today, -60), lastSeen: now, origin: 'said' },
    { id: 'm-wrestle', kind: 'memory', text: 'Wrestles twice a week in the evening, 90 minutes', topic: 'life', scope: 'standing', validFrom: addDays(today, -60), lastSeen: now, origin: 'said' },
  ];
  const food = (day: string, n: number, meal: string, hour: number, name: string, amount: number, unit: 'g' | 'ml' | 'piece', kcal: number, protein: number) =>
    out.push({ id: `f${day}-${n}`, kind: 'food', day, at: at(day, hour), name, meal, dataSource: 'custom', portion: { amount, unit }, ...(unit === 'g' ? { grams: amount } : {}), estimated: false, nutrients: { kcal, protein, carbs: Math.round(kcal / 9), fat: Math.round(kcal / 40) } });
  const workout = (day: string, name: string, routineId: string, lifts: Lift[]) => {
    const id = `w${day}`, start = at(day, 16);
    out.push({ id, kind: 'session', day, at: start, name, routineId, state: 'finished', events: [], pausedMs: 0, startedAt: start, endedAt: start + HOUR });
    lifts.forEach(([exerciseId, sets], i) => {
      out.push({ id: `${id}x${i}`, kind: 'slot', day, at: start, sessionId: id, exerciseId, order: i });
      sets.forEach(([kg, reps], j) => out.push({ id: `${id}x${i}s${j}`, kind: 'set', day, at: start, sessionId: id, slotId: `${id}x${i}`, order: j, type: 'working', done: { kg, reps, at: start + (i * 12 + j * 3) * 60_000 } }));
    });
  };
  for (let back = 83; back >= 0; back--) {
    const day = addDays(today, -back), d = weekdayOf(day), week = 11 - Math.floor(back / 7), vary = (back * 7) % 5;
    food(day, 1, 'breakfast', 8, 'Skyr', 400, 'g', 252, 44);
    food(day, 2, 'breakfast', 8, 'Blueberries', 150, 'g', 86, 1);
    if (back > 0) {
      food(day, 3, 'lunch', 12, 'Rye bread with mackerel', 240, 'g', 560, 29);
      if (d === wrestle[0]) food(day, 4, 'dinner', 20, 'Lasagne', 500, 'g', 780, 41);
      else food(day, 4, 'dinner', 18, 'Chicken and rice', 600 + vary * 10, 'g', 780 + vary * 13, 64);
      food(day, 5, 'snack', 15, 'Protein shake', 300, 'ml', 240, 30);
      if (d !== wrestle[1]) food(day, 6, 'snack', 21, 'Cheese sandwich', 150, 'g', 410, 19);
      out.push({ id: `n${day}`, kind: 'dayNote', day, at: at(day, 22), foodComplete: true });
      if (d === push) workout(day, 'Push', 'r-push', [['bench-press', [[82.5 + week, 6], [82.5 + week, 6], [82.5 + week, 5]]], ['overhead-press', [[45 + Math.floor(week / 3) * 2.5, 8], [45 + Math.floor(week / 3) * 2.5, 7]]], ['incline-db-press', [[28, 10], [28, 9]]]]);
      if (d === legs) workout(day, 'Legs', 'r-legs', [['back-squat', [[100 + week * 1.5, 6], [100 + week * 1.5, 6], [100 + week * 1.5, 5]]], ['leg-press', [[180, 10], [180, 10]]], ['leg-curl', [[45, 12], [45, 11]]]]);
      if (d === pull) workout(day, 'Pull', 'r-pull', [['deadlift', [[130 + week * 2, 5], [130 + week * 2, 4]]], ['barbell-row', [[70, 9], [70, 8]]], ['lat-pulldown', [[65, 11], [65, 10]]]]);
      if (wrestle.includes(d)) out.push({ id: `a${day}`, kind: 'activity', type: 'wrestling', day, at: at(day, 19), startAt: at(day, 19), durationSec: 5400 });
    }
    if (back % 3 === 1) out.push({ id: `k${day}`, kind: 'bodyweight', day, at: at(day, 7), kg: Math.round((82.6 + back * 0.028 + (vary - 2) * 0.1) * 10) / 10 });
    // short after an evening of wrestling, one bad night this week
    const minutes = back === 2 ? 318 : wrestle.includes(weekdayOf(addDays(day, -1))) ? 392 + vary * 4 : 452 + vary * 5, up = at(day, 7);
    out.push({ id: `s${day}`, kind: 'sleep', day, at: up, start: up - minutes * 60_000, end: up, minutes, source: 'watch' });
  }
  const items = (xs: [id: string, sets: number, min: number, max: number, rest: number][]) => xs.map(([exerciseId, workingSets, repMin, repMax, restSec]) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets, repMin, repMax, restSec }));
  out.push(
    { id: 'r-push', kind: 'routine', name: 'Push', items: items([['bench-press', 3, 5, 7, 180], ['overhead-press', 2, 6, 9, 150], ['incline-db-press', 2, 8, 12, 120]]) },
    { id: 'r-legs', kind: 'routine', name: 'Legs', items: items([['back-squat', 3, 5, 7, 180], ['leg-press', 2, 8, 12, 150], ['leg-curl', 2, 10, 15, 90]]) },
    { id: 'r-pull', kind: 'routine', name: 'Pull', items: items([['deadlift', 2, 4, 6, 180], ['barbell-row', 2, 6, 10, 150], ['lat-pulldown', 2, 8, 12, 120]]) },
    { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { [push]: 'r-push', [legs]: 'r-legs', [pull]: 'r-pull' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: Object.fromEntries(wrestle.map((d) => [d, ['wrestling']])) },
  );
  return out as unknown as NewRecord[];
}
