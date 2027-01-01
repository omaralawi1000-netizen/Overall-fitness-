/** Made-up days for the home's tests: Thursday 17 Dec 2026 in Copenhagen (UTC+1), a day that starts at 04:00. */
import type { AnyRecord } from '../../src/engine/model';

export const TZ = 'Europe/Copenhagen';
/** A clock time on a day of December 2026. */
export const at = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h - 1, m);
const day = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString().slice(0, 10);
export const rec = (id: string, kind: string, ms: number, more: object = {}) =>
  ({ id, kind, v: 1, at: ms, tz: TZ, source: 'tap', createdAt: ms, updatedAt: ms, rev: 1, ...more }) as unknown as AnyRecord;

export const settings = (more: object = {}) => rec('settings', 'settings', at(1, 9), { language: 'en', dayStartHour: 4, weekStart: 1,
  units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 150, kcal: 2400 }, ...more });
const item = (exerciseId: string, i: number) => ({ id: `i${i}`, exerciseId, warmupSets: 0, workingSets: 3, repMin: 8, repMax: 10, restSec: 90 });
export const routine = (id: string, name: string, lifts: string[]) => rec(id, 'routine', at(1, 9), { name, items: lifts.map(item) });
export const pull = routine('r-pull', 'Pull', ['barbell-row', 'lat-pulldown', 'barbell-curl']);
export const push = routine('r-push', 'Push', ['bench-press', 'overhead-press']);
/** Pull on Thursday, Push on Saturday, wrestling on Monday and Wednesday at 18:30. */
export const plan = (more: object = {}) => rec('plan', 'plan', at(1, 9), { mode: 'weekly', weekly: { 4: 'r-pull', 6: 'r-push' }, rotation: { order: [], pointer: 0, perWeek: 0 },
  overrides: [], cleared: [], activities: { 1: ['wrestling'], 3: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 3: { wrestling: '18:30' } }, ...more });

export const food = (d: number, h: number, m: number, meal: string, name: string, protein: number | undefined, kcal = 500) =>
  rec(`f${d}-${h}-${m}`, 'food', at(d, h, m), { name, meal, dataSource: 'custom', portion: { amount: 200, unit: 'g' }, grams: 200, estimated: false, nutrients: protein === undefined ? { kcal } : { kcal, protein } });
/** The same three meals on six of the last days, five of them weekdays. */
export const usualFood = [10, 11, 13, 14, 15, 16].flatMap((d) => [food(d, 7, 30, 'breakfast', 'Skyr and oats', 38, 620), food(d, 12, 5, 'lunch', 'Chicken and rice', 54, 840), food(d, 19, 0, 'dinner', 'Beef and potatoes', 58, 820)]);
/** A finished workout: the same three sets of each lift. */
export function workout(d: number, h: number, name: string, routineId: string | undefined, lifts: Record<string, [kg: number, reps: number]>, min = 52): AnyRecord[] {
  const id = `w${d}-${h}`, t = at(d, h);
  return [rec(id, 'session', t, { day: day(d), name, state: 'finished', events: [], routineId, startedAt: t, endedAt: t + min * 60000, pausedMs: 0 }), ...Object.entries(lifts).flatMap(([exerciseId, [kg, reps]], order) => [
    rec(`${id}.${order}`, 'slot', t, { day: day(d), sessionId: id, exerciseId, order }),
    ...[0, 1, 2].map((i) => rec(`${id}.${order}.${i}`, 'set', t, { day: day(d), sessionId: id, slotId: `${id}.${order}`, order: i, type: 'working', planned: { reps }, done: { at: t + i * 60000, kg, reps } }))])];
}
export const practice = (d: number, h: number, m: number, min?: number) => rec(`p${d}`, 'activity', at(d, h, m), { type: 'wrestling', day: day(d), startAt: at(d, h, m), ...(min ? { durationSec: min * 60 } : {}) });
/** A night by the watch, waking on day `d`. */
export const night = (d: number, from: [number, number], to: [number, number]) => {
  const start = at(from[0] > 12 ? d - 1 : d, ...from), end = at(d, ...to);
  return rec(`s${d}`, 'sleep', end, { source: 'health', start, end, minutes: Math.round((end - start) / 60000) });
};
/** Three weeks of nights, 23:45 to 06:30. */
export const usualNights = Array.from({ length: 20 }, (_, i) => night(16 - i > 0 ? 16 - i : 1, [23, 45], [6, 30])).filter((r, i, a) => a.findIndex((x) => x.id === r.id) === i);
export const weigh = (d: number, kg: number) => rec(`b${d}`, 'bodyweight', at(d, 7), { kg });
/** Rows went 60, 62, 62 for ten: time for the next step. */
export const usualTraining = [...workout(3, 15, 'Pull', 'r-pull', { 'barbell-row': [60, 10] }), ...workout(10, 15, 'Pull', 'r-pull', { 'barbell-row': [62, 10] }), ...workout(12, 15, 'Push', 'r-push', { 'bench-press': [80, 8] }, 58), practice(14, 18, 30, 90), practice(16, 18, 30, 90)];
/** Everything he could have: the ordinary Thursday of the sketch. */
export const full = [settings(), pull, push, plan(), ...usualFood, ...usualTraining, ...usualNights];

const breakfast = food(17, 7, 30, 'breakfast', 'Skyr and oats', 38, 620), lunch = food(17, 12, 40, 'lunch', 'Chicken and rice', 54, 840), dinner = food(17, 19, 10, 'dinner', 'Beef and potatoes', 58, 820);
const last = night(17, [22, 52], [6, 32]), pulled = workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] });
const lb = { weight: 'lb', distance: 'mi', length: 'in' }, noPlan = (r: AnyRecord) => r.id !== 'plan';
const both = plan({ activities: { 1: ['wrestling'], 3: ['wrestling'], 4: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 3: { wrestling: '18:30' }, 4: { wrestling: '18:30' } } });
/** A watch worn every day, and a weigh-in every other day for four weeks. */
const watch = Array.from({ length: 40 }, (_, i) => rec(`h${17 - i}`, 'healthDay', at(17 - i, 22), { day: day(17 - i), steps: 7000 + ((i * 977) % 3000), distanceM: 5200, vo2max: 47 - Math.floor(i / 7) * 0.2, restHr: 56 + (i % 3) }));
const weights = Array.from({ length: 14 }, (_, i) => weigh(17 - i * 2, 81.9 + i * 0.1 + (i % 2) * 0.05));
const goal80 = rec('goal', 'memory', at(1, 9), { text: 'Down to 80 kg', topic: 'goal', scope: 'standing', validFrom: '2026-12-01', lastSeen: at(1, 9), origin: 'said', goal: { metric: 'weight', target: 80, startDate: '2026-11-20', start: 84 } });
/** Pull under way since 15:00: three sets of rows and one of curls, `done` of them ticked. */
export const underWay = (done: number, more: object = {}) => [rec('live', 'session', at(17, 15), { day: '2026-12-17', name: 'Pull', state: 'active', events: [], routineId: 'r-pull', startedAt: at(17, 15), pausedMs: 0, ...more }),
  rec('l0', 'slot', at(17, 15), { sessionId: 'live', exerciseId: 'barbell-row', order: 0 }), rec('l1', 'slot', at(17, 15), { sessionId: 'live', exerciseId: 'barbell-curl', order: 1 }),
  ...[0, 1, 2, 3].map((i) => rec(`l.${i}`, 'set', at(17, 15), { sessionId: 'live', slotId: i < 3 ? 'l0' : 'l1', order: i % 3, type: 'working', planned: { kg: i < 3 ? 64.5 : 30, reps: 8 }, ...(i < done ? { done: { at: at(17, 15, 4 + i * 3), kg: 64.5, reps: 8 } } : {}) }))];
const omar = [settings(), pull, push, plan(), weigh(16, 82), ...usualTraining.filter((r) => r.id !== 'p16')];
const thursday = [...full, last, ...watch, ...weights, goal80];

/** The days the home has to get right, by name. */
export const DAYS: Record<string, { records: AnyRecord[]; now: number; alarm?: number }> = {
  wakes: { records: thursday, now: at(17, 7), alarm: at(18, 6, 30) },
  noon: { records: [...thursday, breakfast], now: at(17, 12) },
  'after lunch': { records: [...thursday, breakfast, lunch], now: at(17, 13) },
  'before training': { records: [...thursday, breakfast, lunch], now: at(17, 14, 50) },
  training: { records: [...thursday, breakfast, lunch, ...underWay(1, { rest: { startedAt: at(17, 15, 22), endsAt: at(17, 15, 24), totalSec: 120 } })], now: at(17, 15, 23) },
  'last set': { records: [...thursday, breakfast, lunch, ...underWay(2)], now: at(17, 15, 30) },
  'all sets done': { records: [...thursday, breakfast, lunch, ...underWay(4)], now: at(17, 15, 50) },
  'training paused': { records: [...thursday, breakfast, lunch, ...underWay(1, { state: 'paused', pausedAt: at(17, 15, 20) })], now: at(17, 16) },
  'just trained': { records: [...thursday, breakfast, lunch, ...pulled], now: at(17, 16, 10) },
  evening: { records: [...thursday, breakfast, lunch, ...pulled], now: at(17, 19) },
  'late, all done': { records: [...thursday, breakfast, lunch, ...pulled, dinner], now: at(17, 23, 20), alarm: at(18, 6, 30) },
  'past midnight': { records: [...thursday, breakfast, lunch, ...pulled, dinner], now: at(18, 0, 30) },
  'past midnight, days from 00': { records: [settings({ dayStartHour: 0 }), ...thursday.slice(1), breakfast, lunch, ...pulled, dinner], now: at(18, 0, 30) },
  'nothing at all': { records: [], now: at(17, 10) },
  'nothing at all, late': { records: [], now: at(17, 21) },
  'only a plan': { records: [settings(), pull, push, plan()], now: at(17, 8) },
  'plan, no food or sleep': { records: omar, now: at(16, 16) },
  'at practice': { records: omar, now: at(16, 18, 50) },
  'after practice': { records: omar, now: at(16, 21, 50) },
  'rest day, no last night': { records: full, now: at(18, 14, 30) },
  sick: { records: [...full.filter(noPlan), plan({ pauses: [{ id: 'z', from: '2026-12-16', reason: 'sick' }] })], now: at(17, 15) },
  'no plan': { records: [settings(), pull, push, ...usualTraining], now: at(17, 15) },
  'no routines': { records: [settings()], now: at(17, 15) },
  pounds: { records: [settings({ units: lb }), ...full.slice(1), weigh(17, 82)], now: at(17, 15) },
  'missed Pull and dinner': { records: [...full, last], now: at(17, 21) },
  'two a day': { records: [...full.filter(noPlan), both], now: at(17, 12, 30) },
  'one of two done': { records: [...full.filter(noPlan), both, ...pulled], now: at(17, 17) },
  // the sport was written down in the morning without its hours, the workout ended a moment ago
  'sport first, then the workout': { records: [...full.filter(noPlan), both, rec('p17', 'activity', at(17, 10), { type: 'wrestling', day: day(17), dateOnly: true }), ...pulled], now: at(17, 15, 55) },
  'warm-up first': { records: [...thursday, breakfast, lunch, ...underWay(0).map((r) => (r.kind === 'set' && r.id === 'l.0' ? { ...r, type: 'warmup', planned: { kg: 40, reps: 8 } } as AnyRecord : r))], now: at(17, 15, 2) },
  'trained at seven': { records: [...full, last, breakfast, ...workout(17, 7, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] })], now: at(17, 11) },
  'protein done early': { records: [...full, last, breakfast, food(17, 12, 0, 'lunch', 'Huge lunch', 115, 1100)], now: at(17, 18) },
  'no protein number': { records: [...full, last, breakfast, food(17, 12, 0, 'lunch', 'Canteen lunch', undefined, 700)], now: at(17, 18) },
  'late alarm': { records: [...full, last, breakfast], now: at(17, 22, 40), alarm: at(18, 9) },
  'weighs in by hand': { records: [settings(), pull, push, plan(), weigh(14, 82.4), weigh(12, 82.9), ...usualTraining], now: at(17, 7, 30) },
  'no goals': { records: [settings({ targets: {} }), ...full.slice(1), last, breakfast], now: at(17, 12, 30) },
};
