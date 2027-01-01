/** The add-food sheet's own sums, without the screen: a logged food opened again, and when a food is placed in time. */
import type { AnyRecord, FoodLog } from '../engine/model';
import { preview, settingsOf, todayKey } from './day';
import { itemFood, savedItems } from './items';
import { foodById } from './library';
import { asLogged, type Quantity, type When } from './log';
import type { Food } from './types';

/** A logged food back as the food it came from, to change its amount on the dial. `rebuilt` when it was worked out
 *  from the log itself (gone from the library, or changed since so the logged amount no longer fits it, like an own
 *  food switched from grams to millilitres): changeFood is then handed that food. */
export function foodOfLog(rec: FoodLog, records: AnyRecord[]): { food: Food; rebuilt: boolean } | null {
  if (rec.foodRef) {
    const own = savedItems(records).find((i) => i.id === rec.foodRef);
    const now = own ? itemFood(own) : foodById(rec.foodRef), f = now && asLogged(now, rec); // the numbers it was logged with, as `changeFood` saves them
    const q = f && qtyOfLog(rec, f);
    if (f && q && preview(f, q)) return { food: f, rebuilt: false };
  }
  // gone from the library (an old import, an AI estimate): its numbers per 100 from what was logged, when grams are known
  const amount = rec.grams ?? rec.ml;
  if (!amount) return null;
  const per100 = Object.fromEntries(Object.entries(rec.nutrients).map(([k, v]) => [k, Math.round(((v as number) * 100 / amount) * 10) / 10]));
  const food: Food = { id: rec.foodRef ?? `log:${rec.id}`, name: rec.name, source: rec.dataSource === 'off' ? 'product' : 'own', basis: rec.grams !== undefined ? 'g' : 'ml', per100, portions: [], ...(rec.estimated ? { estimated: true } : {}) };
  return { food, rebuilt: true };
}
/** What's on the dial for a logged food: grams as logged, or its portion; null when the food's own unit wasn't logged. */
export function qtyOfLog(rec: FoodLog, food: Food): Quantity | null {
  const p = rec.portion;
  if (p.unit === 'g' || p.unit === 'ml') return { amount: p.amount, unit: p.unit };
  const match = food.portions.find((x) => (x.labelDa ?? x.label) === p.label || x.label === p.label);
  if (p.unit === 'portion' && match) return { amount: p.amount, unit: 'portion', portionId: match.id };
  // the amount in the food's own unit (an ml food's logged ml, never its grams labelled as ml)
  const amount = food.basis === 'ml' ? rec.ml : rec.grams;
  return amount && amount > 0 ? { amount, unit: food.basis } : null;
}

/** Where a food logged on another day is placed in time: the meal's usual hour that day. */
const MEAL_HOUR: Record<string, number> = { breakfast: 8, lunch: 12, snack: 15, dinner: 18 };
/** When a food is logged: now on today (by the day start in settings, so 02:00 with a 04:00 start is still yesterday),
 *  else the usual hour, on the chosen day, of the meal it goes in. */
export function whenEaten(meal: string, day: string | undefined, records: AnyRecord[], now: number, tz: string): When {
  const dayStartHour = settingsOf(records)?.dayStartHour ?? 0;
  if (!day || day === todayKey(now, tz, records)) return { at: now, tz, dayStartHour };
  const [y, m, d] = day.split('-').map(Number);
  return { at: new Date(y, m - 1, d, Math.max(MEAL_HOUR[meal] ?? 12, dayStartHour)).getTime(), tz, dayStartHour };
}
