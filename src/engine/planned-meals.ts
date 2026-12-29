import type { FoodLog } from './model';
import { byText } from './util';

/** The four optional meal templates on the Window fuel screen. */
export const plannedMeals = [
  { k: 'breakfast', d: 'mB', name: 'Skyr, oats and berries', m: 540, p: 40, kc: 520, c: 62, f: 12 },
  { k: 'lunch', d: 'mL', name: 'Chicken, rice and salad', m: 720, p: 45, kc: 700, c: 80, f: 18 },
  { k: 'meal', d: 'mM', name: 'Whey shake and banana', m: 990, p: 35, kc: 450, c: 50, f: 8 },
  { k: 'dinner', d: 'mD', name: 'Salmon, potatoes and greens', m: 1140, p: 50, kc: 630, c: 55, f: 22 },
];

const refPrefix = 'window:meal:';
export const mealRef = (key: string) => refPrefix + key;
export const plannedMealOf = (ref?: string) => plannedMeals.find((meal) => mealRef(meal.k) === ref);

/** Earlier versions saved an explicit tap as a marker with four zero macro values. */
export function readPlannedMeal(food: FoodLog): FoodLog {
  if (food.foodRef || food.dataSource !== 'quick' || !food.name.startsWith('meal:')) return food;
  const meal = plannedMeals.find((item) => food.name === 'meal:' + item.k);
  if (!meal || !food.id.startsWith('pm') || !food.id.endsWith(meal.k) || !/^[a-z0-9]+$/.test(food.id.slice(2, -meal.k.length))) return food;
  const { protein, kcal, carbs, fat } = food.nutrients;
  if (protein !== 0 || kcal !== 0 || carbs !== 0 || fat !== 0) return food;
  if (food.portion.unit !== 'portion' || !Number.isFinite(food.portion.amount) || food.portion.amount <= 0) return food;
  const scale = (n: number) => Math.round(n * food.portion.amount * 10) / 10;
  return { ...food, name: meal.name, foodRef: mealRef(meal.k), estimated: true, nutrients: {
    ...food.nutrients, protein: scale(meal.p), kcal: scale(meal.kc), carbs: scale(meal.c), fat: scale(meal.f),
  } };
}

/** The ids of the older repeat taps a kept planned meal stands for (dailyFoods), so removing it removes them too. */
const repeats = new WeakMap<FoodLog, string[]>();
export const repeatTapsOf = (food: FoodLog): string[] => repeats.get(food) ?? [];

/**
 * Every screen (Food, the home, the Coach) describes the same scheduled meal once per athlete day, including older
 * duplicate taps: one counting rule everywhere (Codex, 6 Dec). Only the old marker taps merge; a food that merely carries
 * the meal's ref (a copy, a saved meal logged again) counts as itself. The kept tap remembers the taps it stands for.
 */
export function dailyFoods(foods: FoodLog[], dayOf: (food: FoodLog) => string): FoodLog[] {
  const ordinary: FoodLog[] = [], scheduled = new Map<string, FoodLog[]>();
  for (const entry of foods) {
    if (entry.deleted) continue;
    const food = readPlannedMeal(entry);
    if (food === entry || !plannedMealOf(food.foodRef)) { ordinary.push(food); continue; }
    const key = dayOf(food) + '/' + food.foodRef;
    (scheduled.get(key) ?? scheduled.set(key, []).get(key)!).push(food);
  }
  const kept = [...scheduled.values()].map((group) => {
    // the biggest portion stands for the meal (then the id): read from the taps themselves, so a remove and its Undo, which
    // touch every tap at once, never change which one counts (Codex, 6 Dec)
    const later = (a: FoodLog, b: FoodLog) => b.portion.amount - a.portion.amount || byText(b.id, a.id);
    const last = group.reduce((a, b) => (later(a, b) > 0 ? b : a));
    const won = { ...last };
    repeats.set(won, group.filter((f) => f !== last).map((f) => f.id));
    return won;
  });
  return [...ordinary, ...kept].sort((a, b) => a.at - b.at || byText(a.id, b.id));
}
export const plannedMealId = (day: string, key: string) => 'meal.' + day + '.' + key;
