/**
 * What the food screens show, worked out in plain TypeScript so it is tested here and the phone only draws it
 * (src/native/screens/food/). Nothing here writes: actions come back for `engine.run()`, each one Undo.
 *
 * The rule from totals.ts holds on screen too (Omar, 2 Dec): a day with nothing logged is "nothing logged", never
 * 0 kcal, and a day's total is "so far" until the day is marked complete.
 */
import type { ActionInput } from '../engine/engine';
import type { AnyRecord, DayNote, FoodLog, NutrientKey, Nutrients, Settings } from '../engine/model';
import type { NewRecord } from '../engine/plan';
import { targetsOn } from '../engine/target-days';
import { addDays, dayKeyAt, startOfWeek, wallClock, weekdayOf } from '../engine/time';
import { fmtNum } from '../engine/units';
import { momentOn } from '../engine/when';
import { newId } from '../engine/util';
import { foodByDay, nutrientState, type DayFood } from './totals';
import { loggedName, loggedPortion, portionCountText, portionName } from './library';
import { measure, scale, type Quantity } from './log';
import type { Food } from './types';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const MEAL_NAMES: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };
export const mealName = (m: string) => MEAL_NAMES[m] ?? m.charAt(0).toUpperCase() + m.slice(1);

export type Trust = 'whole' | 'atLeast' | 'unknown';
/** `gap`: a food has no value for it, so even a complete day only knows a floor */
export interface Figure { value: number | null; trust: Trust; goal?: number; gap?: boolean }
export interface Row { id: string; name: string; brand?: string; amount: string; kcal: number | null; estimated: boolean; rec: FoodLog }
export interface MealView { meal: string; name: string; kcal: Figure; rows: Row[] }
export interface DayView {
  day: string;
  status: DayFood['status'];
  kcal: Figure;
  macros: { key: 'protein' | 'carbs' | 'fat'; label: string; figure: Figure }[];
  /** the four everyday meals always, in order, then any other meal the log has */
  meals: MealView[];
  estimated: boolean;
  /** one plain line under the big number */
  line: string;
}

const fig = (d: DayFood, k: NutrientKey, goal?: number): Figure => {
  const trust = nutrientState(d, k);
  return { value: d.sum[k] ?? (trust === 'whole' ? 0 : null), trust, ...(goal ? { goal } : {}), ...(d.entries && d.missing.includes(k) ? { gap: true } : {}) };
};
/** "≥ 0 g" says nothing: when some food has no value and the rest rounds to 0, it is not known */
const known = (f: Figure): Figure => (f.gap && f.value !== null && Math.round(f.value) === 0 ? { ...f, value: null, trust: 'unknown' } : f);
const live = <T extends AnyRecord>(records: AnyRecord[], kind: T['kind']) => records.filter((r): r is T => r.kind === kind && !r.deleted);
export const settingsOf = (records: AnyRecord[]) => live<Settings>(records, 'settings')[0];

const n1 = (v: number) => String(Math.round(v * 10) / 10).replace(/\.0$/, '');
/** "150 g", "2 × æg (ca. 110 g)", "330 ml" */
export function amountLabel(r: Pick<FoodLog, 'portion' | 'grams' | 'foodRef'>, lang: 'en' | 'da' = 'en'): string {
  const p = r.portion;
  if (p.unit === 'portion' || p.unit === 'piece') {
    return portionCountText(p.amount, loggedPortion(r, lang) ?? (p.unit === 'piece' ? 'piece' : 'portion'), lang, r);
  }
  return `${n1(p.amount)} ${p.unit}`;
}

/** The same for an amount that isn't logged yet. */
export function quantityLabel(food: Food, q: Quantity, lang: 'en' | 'da' = 'en'): string {
  if (q.unit !== 'portion') return `${n1(q.amount)} ${q.unit}`;
  const p = food.portions.find((x) => x.id === q.portionId);
  return portionCountText(q.amount, p ? portionName(p, lang) : 'portion', lang, measure(food, q) ?? {});
}

export function dayView(records: AnyRecord[], day: string): DayView {
  const s = settingsOf(records);
  const start = s?.dayStartHour ?? 0;
  const d = foodByDay(records, start, day, day).get(day) ?? { day, foods: [], complete: false, status: 'empty' as const, meals: [], sum: {}, missing: [], estimated: false, entries: 0 };
  const t = targetsOn(s, day);
  const kcal = fig(d, 'kcal', t.kcal);
  const keys = [...MEALS, ...d.meals.map((m) => m.meal).filter((m) => !(MEALS as readonly string[]).includes(m))];
  const meals = keys.map((meal): MealView => {
    const foods = d.foods.filter((f) => f.meal === meal);
    const total = foods.reduce((a, f) => a + (f.nutrients.kcal ?? 0), 0);
    const missing = foods.some((f) => f.nutrients.kcal === undefined);
    return {
      meal, name: mealName(meal),
      kcal: { value: foods.length ? Math.round(total) : null, trust: !foods.length ? 'unknown' : missing ? 'atLeast' : 'whole' },
      rows: foods.map((f) => ({ id: f.id, name: loggedName(f), ...(f.brand ? { brand: f.brand } : {}), amount: amountLabel(f), kcal: f.nutrients.kcal ?? null, estimated: f.estimated, rec: f })),
    };
  });
  return {
    day, status: d.status, kcal, estimated: d.estimated, meals,
    macros: (['protein', 'carbs', 'fat'] as const).map((key) => ({ key, label: key === 'protein' ? 'Protein' : key === 'carbs' ? 'Carbs' : 'Fat', figure: known(fig(d, key, t[key])) })),
    line: dayLine(d, kcal),
  };
}

function dayLine(d: Pick<DayFood, 'status' | 'estimated'>, kcal: Figure): string {
  if (d.status === 'empty') return 'Nothing logged yet';
  const est = d.estimated ? ', some estimated' : '';
  if (d.status === 'partial') return `Logged so far${est}`;
  if (kcal.trust === 'atLeast') return `Day complete, a food has no calories${est}`;
  return `Day complete${est}`;
}

/** The number to show: "1,840" like everywhere in the app, "≥ 1,840" for a floor, "–" when unknown. */
export function figureText(f: Figure, round = 0): string {
  if (f.value === null) return '–';
  const v = round ? Math.round(f.value * 10 ** round) / 10 ** round : Math.round(f.value);
  const s = fmtNum(v, 'en', round);
  return f.trust === 'atLeast' ? `≥ ${s}` : s;
}

export interface StripDay { day: string; letter: string; date: number; status: DayFood['status']; isToday: boolean; future: boolean }
/** The week that holds `day`, starting on the person's week start, with each day's state (dot: logged, ring: complete). */
export function weekStrip(records: AnyRecord[], day: string, today: string): StripDay[] {
  const s = settingsOf(records);
  const first = startOfWeek(day, s?.weekStart ?? 1);
  const days = foodByDay(records, s?.dayStartHour ?? 0, first, addDays(first, 6));
  return Array.from({ length: 7 }, (_, i) => {
    const k = addDays(first, i);
    return { day: k, letter: 'SMTWTFS'[weekdayOf(k)], date: Number(k.slice(8)), status: days.get(k)?.status ?? 'empty', isToday: k === today, future: k > today };
  });
}

/** "Today", "Yesterday", "Tomorrow" or "Thu 3 December": short, so the page's title stays on one line and nothing under it jumps. */
export function dayTitle(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  if (day === addDays(today, 1)) return 'Tomorrow';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(/^(\w{3})\w*,?/, '$1');
}

/** Mark a day's food as complete (all you ate), or take that back. One Undo. */
export function markComplete(records: AnyRecord[], day: string, on: boolean, w: { at: number; tz: string }): ActionInput | null {
  // a day can have two: the mark made here, and what he wrote on it in old Aven
  const notes = live<DayNote>(records, 'dayNote').filter((n) => n.day === day), marked = notes.filter((n) => n.foodComplete);
  if (marked.length > 0 === on) return null;
  if (notes.length) {
    return { type: 'food.complete', label: on ? 'Marked the day complete' : 'Day no longer complete', ops: (on ? notes.slice(0, 1) : marked).map((n) => ({ op: 'update', id: n.id, set: { foodComplete: on } })) };
  }
  const record = { id: newId('dn'), kind: 'dayNote', at: w.at, tz: w.tz, day, foodComplete: true } as NewRecord;
  return { type: 'food.complete', label: 'Marked the day complete', ops: [{ op: 'create', record }] };
}

/** Copy logged foods to another day and meal (copy yesterday's breakfast to today). Numbers are copied as they are. */
export function copyFoods(recs: FoodLog[], to: { day: string; meal?: string }, w: { at: number; tz: string }): ActionInput | null {
  if (!recs.length) return null;
  const ops = recs.map((r) => {
    // everything the engine writes itself stays behind (a stamped record could not be copied: "create sets stamp")
    const { id: _id, v: _v, rev: _rev, createdAt: _c, updatedAt: _u, source: _s, deleted: _d, stamp: _st, picked: _p, ...rest } = r as FoodLog & { deleted?: boolean };
    return { op: 'create' as const, record: { ...rest, id: newId('f'), at: w.at, tz: w.tz, day: to.day, meal: to.meal ?? r.meal } as NewRecord };
  });
  const what = recs.length === 1 ? loggedName(recs[0]) : `${recs.length} foods`;
  return { type: 'food.copy', label: `Copied ${what}`, ops };
}

/**
 * A whole day's food again on another day. Each food keeps its meal and the time it was eaten: copied in the morning, a
 * dinner stays a dinner at dinner time, so what is usual for them isn't learned wrong.
 */
export function copyDay(records: AnyRecord[], o: { from: string; to: string }, w: { tz: string }): ActionInput | null {
  const start = settingsOf(records)?.dayStartHour ?? 0, foods = o.from === o.to ? [] : foodByDay(records, start, o.from, o.from).get(o.from)?.foods ?? [];
  const made = copyFoods(foods, { day: o.to }, { at: 0, tz: w.tz });
  if (!made) return null;
  const at = (f: FoodLog) => momentOn(o.to, wallClock(f.at, f.tz), w.tz, start);
  return { ...made, ops: made.ops!.map((op, i) => (op.op === 'create' ? { ...op, record: { ...op.record, at: at(foods[i]) } as NewRecord } : op)) };
}

// ── The amount ─────────────────────────────────────────────

/** How the amount dial counts for a quantity: grams or ml in steps, or portions in halves. */
export interface Dial { unit: 'g' | 'ml' | 'portion'; step: number; min: number; max: number; portionId?: string }
export function dialFor(q: Quantity): Dial {
  if (q.unit === 'portion') return { unit: 'portion', step: 0.5, min: 0.5, max: 20, portionId: q.portionId };
  return { unit: q.unit, step: 5, min: 5, max: 2000 };
}
export const toQty = (d: Dial, amount: number): Quantity =>
  d.unit === 'portion' ? { amount, unit: 'portion', portionId: d.portionId! } : { amount, unit: d.unit };

/** The amount to start from: what you logged of this food last time, else its first real portion, else 100 g/ml. */
export function startQty(food: Food, records: AnyRecord[] = []): Quantity {
  // a food only the log knows, without a library id (old Aven), goes by its name, as recent.ts builds it
  const mine = (r: FoodLog) => (r.foodRef ? r.foodRef === food.id : food.id === `log:${r.name}`);
  const last = live<FoodLog>(records, 'food').filter(mine).sort((a, b) => b.at - a.at)[0];
  if (last) {
    // last time's amount, only if this food can still measure it (an own food switched from g to ml can't)
    const fits = (q: Quantity) => (preview(food, q) ? q : null);
    const p = last.portion;
    const match = p.unit === 'portion' ? food.portions.find((x) => (x.labelDa ?? x.label) === p.label) : undefined;
    const w = food.basis === 'ml' ? last.ml : last.grams;
    const q = ((p.unit === 'g' || p.unit === 'ml') && p.amount > 0 ? fits({ amount: p.amount, unit: p.unit }) : null)
      ?? (match ? fits({ amount: p.amount, unit: 'portion', portionId: match.id }) : null)
      // a portion this food no longer knows (an online product rebuilt from the log): the weight that was logged
      ?? (w && w > 0 ? fits({ amount: w, unit: food.basis }) : null);
    if (q) return q;
  }
  const verified = food.portions.find((p) => p.verified) ?? food.portions[0];
  return verified ? { amount: 1, unit: 'portion', portionId: verified.id } : { amount: 100, unit: food.basis };
}

/** What an amount of a food adds up to, for the live preview while you choose. Null when it can't be worked out. */
export function preview(food: Food, q: Quantity): { nutrients: Nutrients; grams?: number; ml?: number } | null {
  const m = measure(food, q);
  if (!m) return null;
  return { nutrients: scale(food.per100, m.basisAmount), ...(m.grams !== undefined ? { grams: m.grams } : {}), ...(m.ml !== undefined ? { ml: m.ml } : {}) };
}

/** A short note of where a food's numbers come from. `typical`: they, or the portion, are usual ones; said once. */
export function sourceBadge(f: Food, typical?: boolean): string {
  const from = { official: 'DTU', product: f.brand ?? 'Product', own: 'Your food', recipe: 'Your recipe', approx: undefined }[f.source];
  return from ? `${from}${typical ? ' · typical values' : ''}` : 'Typical values';
}

export const todayKey = (now: number, tz: string, records: AnyRecord[]) => dayKeyAt(now, tz, settingsOf(records)?.dayStartHour ?? 0);
