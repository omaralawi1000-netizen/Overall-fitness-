/**
 * Food totals for a day, a meal and a stretch of days: one place, so the app and the Coach say the same thing.
 *
 * The rule (Omar, 2 Dec: "if I only ate 300 calories... don't automatically assume that this is all what I ate"):
 * a logged day is what was logged, not what was eaten, until the day is marked complete (`dayNote.foodComplete`).
 * - A day with nothing logged is "empty": unknown, never 0 kcal.
 * - A nutrient some food that day has no value for is "at least" the sum, never the total.
 * - A day with an estimated food has estimated totals.
 * - Averages are over complete days; an average of incomplete days is labelled as only what was logged.
 */
import type { AnyRecord, DayNote, FoodLog, NutrientKey, Nutrients } from '../engine/model';
import { dayKeyAt } from '../engine/time';
import { dailyFoods } from '../engine/planned-meals';
import { byText } from '../engine/util';

export const NUTRIENT_KEYS: readonly NutrientKey[] = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'sodium'];

export interface Sum {
  /** the sum over the foods that have a value; a key is absent when no food has one */
  sum: Nutrients;
  /** nutrients at least one food has no value for: their sum is a floor */
  missing: NutrientKey[];
  /** an estimated food went in */
  estimated: boolean;
  entries: number;
}

export interface DayFood extends Sum {
  day: string;
  /** the day's foods, oldest first */
  foods: FoodLog[];
  /** marked complete by you (or by the Coach with your yes) */
  complete: boolean;
  /** empty: nothing logged (unknown, not zero); partial: logged so far; complete: the whole day */
  status: 'empty' | 'partial' | 'complete';
  /** per meal, in the order the meals were first eaten */
  meals: { meal: string; total: Sum }[];
}

const dayOf = (r: AnyRecord, dayStart: number) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);

/** Add foods up. Unknown values are skipped and remembered as missing, never counted as 0. */
export function sumFoods(foods: FoodLog[]): Sum {
  const sum: Nutrients = {};
  const missing = new Set<NutrientKey>();
  for (const f of foods) {
    for (const k of NUTRIENT_KEYS) {
      const v = f.nutrients[k];
      if (typeof v === 'number') sum[k] = (sum[k] ?? 0) + v;
      else missing.add(k);
    }
  }
  for (const k of NUTRIENT_KEYS) if (sum[k] !== undefined) sum[k] = Math.round(sum[k]! * 10) / 10;
  return { sum, missing: NUTRIENT_KEYS.filter((k) => missing.has(k)), estimated: foods.some((f) => f.estimated), entries: foods.length };
}

/** Every day that has food logged or is marked complete, by day key. `from` and `to`: only those days, so one day's page doesn't add up years. */
export function foodByDay(records: AnyRecord[], dayStartHour = 0, from = '', to = '~'): Map<string, DayFood> {
  const within = (d: string) => d >= from && d <= to;
  const foods = new Map<string, FoodLog[]>();
  // the one counting rule of the home and the Coach (engine/planned-meals): an old planned-meal tap reads as its meal,
  // once a day; Remove and Clear take its repeat taps with it (food/log.ts removeFoods)
  const all = dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && within(dayOf(r, dayStartHour))), (f) => dayOf(f, dayStartHour));
  for (const r of all) {
    const d = dayOf(r, dayStartHour);
    (foods.get(d) ?? foods.set(d, []).get(d)!).push(r);
  }
  const complete = new Set(records.filter((r): r is DayNote => r.kind === 'dayNote' && !r.deleted && !!r.foodComplete).map((n) => dayOf(n, dayStartHour)).filter(within));
  const out = new Map<string, DayFood>();
  for (const day of new Set([...foods.keys(), ...complete])) out.set(day, makeDay(day, foods.get(day) ?? [], complete.has(day)));
  return out;
}

function makeDay(day: string, foods: FoodLog[], complete: boolean): DayFood {
  foods.sort((a, b) => a.at - b.at || byText(a.id, b.id));
  const byMeal = new Map<string, FoodLog[]>();
  for (const f of foods) (byMeal.get(f.meal) ?? byMeal.set(f.meal, []).get(f.meal)!).push(f);
  return {
    day, foods, complete, ...sumFoods(foods),
    status: complete ? 'complete' : foods.length ? 'partial' : 'empty',
    meals: [...byMeal].map(([meal, fs]) => ({ meal, total: sumFoods(fs) })),
  };
}

/** One day's food (an empty day when nothing is logged). */
export function dayFood(records: AnyRecord[], day: string, dayStartHour = 0): DayFood {
  return foodByDay(records, dayStartHour, day, day).get(day) ?? makeDay(day, [], false);
}

/** How far a day's number can be trusted: the whole day, at least this much, or not known at all. */
export function nutrientState(d: DayFood, k: NutrientKey): 'whole' | 'atLeast' | 'unknown' {
  if (d.sum[k] === undefined) return d.complete && !d.entries ? 'whole' : 'unknown';
  return d.complete && !d.missing.includes(k) ? 'whole' : 'atLeast';
}

export interface Average {
  value: number;
  /** how many days went in */
  days: number;
  /** of those, days with estimated foods */
  estimatedDays: number;
  /** complete: the average of whole days; logged: only what was logged (food may be missing) */
  basis: 'complete' | 'logged';
}

/**
 * The average of a nutrient over some days: over complete days with a whole total when there are at least
 * `minDays` of them (3 by default), otherwise over what was logged, said as such. Undefined when nothing is known.
 */
export function average(days: DayFood[], k: NutrientKey, minDays = 3): Average | undefined {
  const avg = (ds: DayFood[], basis: Average['basis']): Average => ({
    value: Math.round((ds.reduce((s, d) => s + (d.sum[k] ?? 0), 0) / ds.length) * 10) / 10,
    days: ds.length, estimatedDays: ds.filter((d) => d.estimated).length, basis,
  });
  // a day marked complete with nothing logged is a day you ate nothing: it counts as 0 (an unmarked empty day is unknown)
  const whole = days.filter((d) => nutrientState(d, k) === 'whole');
  if (whole.length >= minDays) return avg(whole, 'complete');
  const logged = days.filter((d) => d.sum[k] !== undefined);
  return logged.length ? avg(logged, 'logged') : undefined;
}

/** What's left of a target today, from what's logged so far (a target minus a floor is an "at most"). */
export function left(d: DayFood, targets: Partial<Record<NutrientKey, number>>): Partial<Record<NutrientKey, { value: number; atMost: boolean }>> {
  const out: Partial<Record<NutrientKey, { value: number; atMost: boolean }>> = {};
  for (const k of NUTRIENT_KEYS) {
    const t = targets[k];
    if (typeof t !== 'number') continue;
    out[k] = { value: Math.round((t - (d.sum[k] ?? 0)) * 10) / 10, atMost: nutrientState(d, k) !== 'whole' };
  }
  return out;
}
