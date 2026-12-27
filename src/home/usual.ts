/**
 * What is usual for this person, read from what they logged: the meals they eat again and again, when they eat, when
 * they lift and how long it takes. Nothing here guesses past the log: too few days gives no answer.
 */
import type { AnyRecord, FoodLog } from '../engine/model';
import { dailyFoods } from '../engine/planned-meals';
import { addDays, dayKeyAt, diffDays, wallClock } from '../engine/time';
import { loggedName } from '../food/library';
import type { Training } from '../progress/read';

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** A usual meal: the same food in the same meal, within an hour of its usual time, on 4 of the last 14 days. What they eat
 *  with it on two of three of those days is part of it (skyr and blueberries). */
const USUAL = { days: 14, times: 4, near: 60, with: 2 / 3 } as const;

/** One tap logs it again. `at` is minutes after midnight; `refs` are the logs it copies, the one with the most protein first. */
export interface UsualMeal { slot: Slot; at: number; refs: string[]; name: { en: string; da: string }; protein: number; kcal?: number }

/** What a meal is called on a button: "Skyr, natural" alone, "Skyr and blueberries", "Skyr and 2 more". */
export function mealName(foods: FoodLog[], lang: 'en' | 'da'): string {
  const [first, second] = foods.map((f) => loggedName(f, lang)), short = (s: string) => s.split(',')[0], and = lang === 'da' ? 'og' : 'and';
  if (foods.length < 2) return first;
  if (foods.length > 2) return `${short(first)} ${and} ${foods.length - 1} ${lang === 'da' ? 'andre' : 'more'}`;
  // a food from the table starts with a capital letter; one with a name of its own keeps it
  return `${short(first)} ${and} ${foods[1].dataSource === 'reference' ? short(second)[0].toLowerCase() + short(second).slice(1) : short(second)}`;
}

/** A food in a meal of their own naming counts as a snack. */
export const slotOf = (f: FoodLog): Slot => (SLOTS.includes(f.meal as Slot) ? (f.meal as Slot) : 'snack');
/** Every food that counts, an old planned-meal tap read as its meal, with the day each belongs to. */
export function eatenFoods(records: AnyRecord[], dayStart: number): { food: FoodLog; day: string }[] {
  const dayOf = (r: FoodLog) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);
  return dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted), dayOf).map((food) => ({ food, day: dayOf(food) }));
}

const minuteOf = (ms: number, tz: string) => { const c = wallClock(ms, tz); return c.h * 60 + c.min; };
// on a clock that wraps at midnight, so 23:50 and 00:10 are one habit
const gap = (a: number, b: number) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };
/** The minute with the most other days near it, and the middle of that habit. Counted in days, so five snacks on one
 *  evening never outweigh one snack on four days. */
function habit(xs: { min: number; day: string }[]): { at: number; near: Set<number>; days: number } {
  const around = (m: number) => new Set(xs.filter((x) => gap(x.min, m) <= USUAL.near).map((x) => x.day)).size;
  const centre = [...xs].sort((a, b) => a.min - b.min).reduce((a, x) => (around(x.min) > around(a) ? x.min : a), Math.min(...xs.map((x) => x.min)));
  const near = xs.flatMap((x, i) => (gap(x.min, centre) <= USUAL.near ? [i] : []));
  const offs = near.map((i) => ((xs[i].min - centre + 2160) % 1440) - 720).sort((a, b) => a - b);
  return { at: (centre + offs[Math.floor((offs.length - 1) / 2)] + 1440) % 1440, near: new Set(near), days: around(centre) };
}

/** Their usual meal in each slot, and when they usually eat in it (which needs only the slot, not the same food). */
export function usualMeals(foods: { food: FoodLog; day: string }[], today: string, tz: string): { meals: Partial<Record<Slot, UsualMeal>>; times: Partial<Record<Slot, number>> } {
  const since = addDays(today, -USUAL.days), recent = foods.filter((f) => f.day >= since && f.day < today);
  const meals: Partial<Record<Slot, UsualMeal>> = {}, times: Partial<Record<Slot, number>> = {};
  for (const slot of SLOTS) {
    const here = recent.filter((f) => slotOf(f.food) === slot), by = new Map<string, typeof here>();
    if (!here.length) continue;
    const when = habit(here.map((f) => ({ min: minuteOf(f.food.at, tz), day: f.day })));
    if (when.days >= USUAL.times) times[slot] = when.at;
    for (const f of here) { const k = f.food.foodRef ?? `name:${f.food.name.toLowerCase()}`; (by.get(k) ?? by.set(k, []).get(k)!).push(f); }
    const minute = (f: (typeof here)[number]) => minuteOf(f.food.at, tz), newest = (xs: typeof here) => xs.map((f) => f.food).reduce((a, b) => (b.at > a.at ? b : a));
    let best: { at: number; days: number; last: FoodLog; logs: typeof here; near: typeof here } | undefined;
    for (const logs of by.values()) {
      const h = habit(logs.map((f) => ({ min: minute(f), day: f.day }))), near = logs.filter((_, i) => h.near.has(i)), last = newest(near);
      // the button says what it logs, so a food without a protein value is never offered in one tap
      if (h.days < USUAL.times || last.nutrients.protein === undefined) continue;
      if (!best || h.days > best.days || (h.days === best.days && last.at > best.last.at)) best = { at: h.at, days: h.days, last, logs, near };
    }
    if (!best) continue;
    const { near, days, logs: main } = best, foods = [best.last];
    for (const logs of by.values()) {
      const beside = logs === main ? [] : logs.filter((f) => near.some((m) => m.day === f.day && gap(minute(m), minute(f)) <= USUAL.near)), often = new Set(beside.map((f) => f.day)).size;
      if (often >= USUAL.times && often >= days * USUAL.with && newest(beside).nutrients.protein !== undefined) foods.push(newest(beside));
    }
    foods.sort((a, b) => b.nutrients.protein! - a.nutrients.protein!);
    const sum = (k: 'protein' | 'kcal') => Math.round(foods.reduce((n, f) => n + f.nutrients[k]!, 0));
    meals[slot] = { slot, at: best.at, refs: foods.map((f) => f.id), name: { en: mealName(foods, 'en'), da: mealName(foods, 'da') }, protein: sum('protein'), ...(foods.every((f) => f.nutrients.kcal !== undefined) ? { kcal: sum('kcal') } : {}) };
  }
  return { meals, times };
}

/** The meals they log on most days (two of three, over the last two weeks or since the first one): only those can be missing. */
export function steadySlots(foods: { food: FoodLog; day: string }[], today: string): Set<Slot> {
  const first = foods.reduce((a, f) => (f.day < a ? f.day : a), today), days = Math.min(USUAL.days, diffDays(today, first)), since = addDays(today, -days);
  return new Set(SLOTS.filter((s) => days > 0 && new Set(foods.filter((f) => f.day >= since && f.day < today && slotOf(f.food) === s).map((f) => f.day)).size >= days * (2 / 3)));
}

const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
/** When their workouts usually start, in minutes after midnight: the middle of the last eight with a known time. */
export function usualStart(t: Training): number | undefined {
  const xs = t.workouts.filter((w) => w.timed).slice(-8).map((w) => minuteOf(w.at, t.tz));
  return xs.length >= 3 ? middle(xs) : undefined;
}
/** One written down afterwards or left at once says nothing about how long it takes: ten minutes and a minute and a half a set are the least. */
const real = (w: Training['workouts'][number]) => w.minutes.value !== null && w.minutes.value >= Math.max(10, 1.5 * (w.ticked.value ?? 0));
/** How long this workout usually takes: the middle of its last five real ones. */
export function usualMinutes(t: Training, routineId: string): number | undefined {
  const xs = t.workouts.filter((w) => w.routineId === routineId && real(w)).slice(-5).map((w) => w.minutes.value!);
  return xs.length ? Math.round(middle(xs)) : undefined;
}
/** When a sport of theirs usually starts, in minutes after midnight, read like `usualStart`. */
export function usualSportStart(t: Training, type: string): number | undefined {
  const xs = t.practices.filter((p) => p.type === type && p.startAt !== undefined).slice(-8).map((p) => minuteOf(p.startAt!, t.tz));
  return xs.length >= 3 ? middle(xs) : undefined;
}
/** How long a practice of this sport usually lasts. */
export function usualPractice(t: Training, type: string): number | undefined {
  const xs = t.practices.filter((p) => p.type === type && p.minutes.value !== null).slice(-5).map((p) => p.minutes.value!);
  return xs.length ? Math.round(middle(xs)) : undefined;
}
