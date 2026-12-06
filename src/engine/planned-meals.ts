import type { FoodLog } from './model';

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

/** Both screens describe the same scheduled meal once per athlete day, including older duplicate taps. */
export function dailyFoods(foods: FoodLog[], dayOf: (food: FoodLog) => string): FoodLog[] {
  const ordinary: FoodLog[] = [], scheduled = new Map<string, FoodLog>();
  for (const entry of foods) {
    if (entry.deleted) continue;
    const food = readPlannedMeal(entry);
    if (!plannedMealOf(food.foodRef)) { ordinary.push(food); continue; }
    const key = dayOf(food) + '/' + food.foodRef;
    const held = scheduled.get(key);
    if (!held || food.updatedAt > held.updatedAt || (food.updatedAt === held.updatedAt && food.id > held.id)) scheduled.set(key, food);
  }
  return [...ordinary, ...scheduled.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
export const plannedMealId = (day: string, key: string) => 'meal.' + day + '.' + key;
