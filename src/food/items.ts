/**
 * Your own foods, recipes and saved meals: the engine's `foodItem` record (docs/engine/DATA-MODEL.md).
 * - own: a food you added, numbers per 100 g or ml (a protein bar the library lacks, your gym's shake);
 * - recipe: a dish from ingredients, split into servings, weighed when cooked if you weighed it;
 * - meal: foods you eat together ("Morgenmad"), logged in one go.
 * Like log.ts, nothing here writes: each function returns one engine action, so it saves offline and has Undo.
 * An ingredient or a meal's food copies its numbers in, so a later library change never rewrites your recipe.
 */
import type { ActionInput } from '../engine/engine';
import type { AnyRecord, FoodItem, FoodLog, FoodPart, Nutrients, NutrientKey } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { dayKeyAt } from '../engine/time';
import { newId } from '../engine/util';
import { defaultMeal, foodRecord, type LogItem, type When } from './log';
import { NUTRIENT_KEYS } from './totals';
import type { Food } from './types';

/** Your saved foods, recipes and meals (not deleted), optionally one type, newest first. */
export function savedItems(records: AnyRecord[], type?: FoodItem['type']): FoodItem[] {
  return records.filter((r): r is FoodItem => r.kind === 'foodItem' && !r.deleted && (!type || r.type === type)).sort((a, b) => b.updatedAt - a.updatedAt);
}

const round = (k: NutrientKey, v: number) => (k === 'kcal' || k === 'sodium' ? Math.round(v) : Math.round(v * 10) / 10);

/** A recipe's numbers: the whole dish, a serving, and per 100 g when its weight is known. A nutrient any ingredient
 * has no value for is unknown for the dish (never counted as 0). The weight is the cooked weight when you weighed it,
 * otherwise the ingredients' grams added up (unknown when one is in ml or pieces with no grams). */
export function recipeNumbers(it: Pick<FoodItem, 'parts' | 'servings' | 'cookedGrams'>): { total: Nutrients; perServing: Nutrients; grams?: number; per100?: Nutrients } {
  const parts = it.parts ?? [];
  const total: Nutrients = {};
  for (const k of NUTRIENT_KEYS) if (parts.length && parts.every((p) => typeof p.nutrients[k] === 'number')) total[k] = round(k, parts.reduce((s, p) => s + p.nutrients[k]!, 0));
  const servings = it.servings && it.servings > 0 ? it.servings : 1;
  const perServing: Nutrients = {};
  for (const [k, v] of Object.entries(total) as [NutrientKey, number][]) perServing[k] = round(k, v / servings);
  const summed = parts.length && parts.every((p) => typeof p.grams === 'number') ? parts.reduce((s, p) => s + p.grams!, 0) : undefined;
  const grams = it.cookedGrams && it.cookedGrams > 0 ? it.cookedGrams : summed;
  if (!grams) return { total, perServing };
  const per100: Nutrients = {};
  for (const [k, v] of Object.entries(total) as [NutrientKey, number][]) per100[k] = round(k, (v / grams) * 100);
  return { total, perServing, grams, per100 };
}

/** An own food or a recipe as a library food, to search and log like any other (its id is the record's). A saved meal is
 * several foods, so it is none (log it with `logMeal`); so is a recipe whose weight isn't known. */
export function itemFood(it: FoodItem): Food | null {
  const base = { id: it.id, name: it.name, ...(it.brand ? { brand: it.brand } : {}), ...(it.barcode ? { barcode: it.barcode } : {}), ...(it.words?.length ? { words: it.words } : {}) };
  if (it.type === 'own' && it.per100) {
    return { ...base, source: 'own', basis: it.basis ?? 'g', per100: it.per100, ...(it.density ? { density: it.density } : {}),
      portions: (it.portions ?? []).map((p, i) => ({ id: `p${i}`, label: p.label, amount: p.amount, verified: true })) };
  }
  if (it.type !== 'recipe') return null;
  const n = recipeNumbers(it);
  if (!n.grams || !n.per100 || n.per100.kcal === undefined) return null;
  const servings = it.servings && it.servings > 0 ? it.servings : 1;
  const portions = [
    ...(servings > 1 ? [{ id: 'serving', label: `1 serving (${Math.round(n.grams / servings)} g)`, labelDa: `1 portion (${Math.round(n.grams / servings)} g)`, amount: Math.round((n.grams / servings) * 10) / 10, verified: true }] : []),
    { id: 'whole', label: 'The whole dish', labelDa: 'Hele retten', amount: n.grams, verified: true },
  ];
  // not rounded here: 28 kcal per 100 g for 28.48 made a whole pot of soup 12 kcal short
  const per100 = Object.fromEntries(Object.entries(n.total).map(([k, v]) => [k, (v / n.grams!) * 100])) as Nutrients;
  return { ...base, source: 'recipe', basis: 'g', per100, portions, state: 'cooked', ...(it.parts?.some((p) => p.estimated) ? { estimated: true } : {}) };
}

/** Every own food and recipe as library foods: pass them to search (`extra`) and the barcode lookup (`own`). */
export function itemFoods(records: AnyRecord[]): Food[] {
  return savedItems(records).map(itemFood).filter((f): f is Food => !!f);
}

const clean = (n: Nutrients): Nutrients | string => {
  const out: Nutrients = {};
  for (const k of NUTRIENT_KEYS) {
    const v = n[k];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return `${k} must be a number of 0 or more`;
    out[k] = v;
  }
  if (out.kcal === undefined) return 'calories are needed';
  if (out.kcal > 900) return 'more than 900 kcal per 100 is not a food';
  return out;
};

export interface OwnFoodInput {
  name: string;
  basis?: 'g' | 'ml';
  per100: Nutrients;
  portions?: { label: string; amount: number }[];
  brand?: string;
  barcode?: string;
  density?: number;
  words?: string[];
  note?: string;
}

/** The fields of an own food, checked. */
function ownFields(input: OwnFoodInput): Record<string, unknown> | { error: string } {
  const name = input.name.trim();
  if (!name) return { error: 'a food needs a name' };
  const per100 = clean(input.per100);
  if (typeof per100 === 'string') return { error: per100 };
  const portions = (input.portions ?? []).filter((p) => p.label.trim() && p.amount > 0).map((p) => ({ label: p.label.trim(), amount: p.amount }));
  const barcode = input.barcode?.replace(/\D/g, '');
  const words = (input.words ?? []).map((w) => w.trim()).filter(Boolean);
  return { name, basis: input.basis ?? 'g', per100, ...(portions.length ? { portions } : {}), ...(input.brand?.trim() ? { brand: input.brand.trim() } : {}),
    ...(barcode ? { barcode } : {}), ...(input.density && input.density > 0 ? { density: input.density } : {}), ...(words.length ? { words } : {}), ...(input.note?.trim() ? { note: input.note.trim() } : {}) };
}

/** Add a food of your own. */
export function addOwnFood(input: OwnFoodInput): { action: ActionInput; id: string } | { error: string } {
  const f = ownFields(input);
  if ('error' in f) return f as { error: string };
  const id = newId('fi');
  return { id, action: { type: 'foodItem.add', label: `Added your food ${f.name as string}`, ops: [{ op: 'create', record: { id, kind: 'foodItem', type: 'own', ...f } as NewRecord }] } };
}

/** A logged food (or an ingredient record) as a part: what it was, how much, its numbers for that amount. */
export function partOf(r: Pick<FoodLog, 'name' | 'foodRef' | 'dataSource' | 'brand' | 'portion' | 'grams' | 'ml' | 'estimated' | 'nutrients'>): FoodPart {
  return { name: r.name, ...(r.foodRef ? { foodRef: r.foodRef } : {}), dataSource: r.dataSource, ...(r.brand ? { brand: r.brand } : {}), portion: { ...r.portion },
    ...(r.grams !== undefined ? { grams: r.grams } : {}), ...(r.ml !== undefined ? { ml: r.ml } : {}), ...(r.estimated ? { estimated: true } : {}), nutrients: { ...r.nutrients } };
}

/** Foods and amounts (as for logging) → parts, or why one can't be worked out. A part is one already. */
function partsOf(items: (LogItem | FoodPart)[]): FoodPart[] | { error: string } {
  const parts: FoodPart[] = [];
  for (const it of items) {
    if ('nutrients' in it) { parts.push(it); continue; }
    const r = foodRecord(it, { at: 0, tz: 'UTC' });
    if ('error' in r) return r;
    parts.push(partOf(r.record as FoodLog));
  }
  return parts;
}

/** Save a recipe: its ingredients (foods and amounts), how many servings it makes, and its cooked weight if weighed. */
export function addRecipe(name: string, ingredients: (LogItem | FoodPart)[], o: { servings?: number; cookedGrams?: number; note?: string } = {}): { action: ActionInput; id: string } | { error: string } {
  if (!name.trim()) return { error: 'a recipe needs a name' };
  if (!ingredients.length) return { error: 'a recipe needs ingredients' };
  const parts = partsOf(ingredients);
  if ('error' in parts) return parts;
  const id = newId('fi');
  const record = { id, kind: 'foodItem', type: 'recipe', name: name.trim(), parts, servings: o.servings && o.servings > 0 ? o.servings : 1,
    ...(o.cookedGrams && o.cookedGrams > 0 ? { cookedGrams: o.cookedGrams } : {}), ...(o.note?.trim() ? { note: o.note.trim() } : {}) } as NewRecord;
  return { id, action: { type: 'foodItem.add', label: `Saved the recipe ${name.trim()}`, ops: [{ op: 'create', record }] } };
}

/** Save foods you eat together as a meal: from foods already logged ("save this breakfast") or foods and amounts. */
export function saveMeal(name: string, from: FoodLog[] | (LogItem | FoodPart)[]): { action: ActionInput; id: string } | { error: string } {
  if (!name.trim()) return { error: 'a meal needs a name' };
  if (!from.length) return { error: 'a meal needs foods' };
  const parts = 'kind' in from[0] ? (from as FoodLog[]).map(partOf) : partsOf(from as (LogItem | FoodPart)[]);
  if ('error' in parts) return parts;
  const id = newId('fi');
  return { id, action: { type: 'foodItem.add', label: `Saved the meal ${name.trim()}`, ops: [{ op: 'create', record: { id, kind: 'foodItem', type: 'meal', name: name.trim(), parts } as NewRecord }] } };
}

/** Log a saved meal, or `times` of it (0.5: half): each of its foods in one action (one Undo). */
export function logMeal(it: FoodItem, w: When & { meal?: string; times?: number }): { action: ActionInput } | { error: string } {
  if (it.type !== 'meal' || !it.parts?.length) return { error: `${it.name} is not a saved meal` };
  const meal = w.meal ?? defaultMeal(w.at, w.tz, w.dayStartHour);
  const day = dayKeyAt(w.at, w.tz, w.dayStartHour ?? 0);
  const k = w.times ?? 1, some = (v: number) => (k === 1 ? v : Math.round(v * k * 10) / 10);
  const part = (p: FoodPart): FoodPart => ({ ...p, portion: { ...p.portion, amount: some(p.portion.amount) }, ...(p.grams !== undefined ? { grams: some(p.grams) } : {}), ...(p.ml !== undefined ? { ml: some(p.ml) } : {}),
    nutrients: Object.fromEntries(Object.entries(p.nutrients).map(([n, v]) => [n, some(v as number)])) });
  const ops: Op[] = it.parts.map((p) => ({ op: 'create', record: {
    id: newId('f'), kind: 'food', at: w.at, tz: w.tz, day, meal, ...part(p), estimated: !!p.estimated, ...(w.source ? { source: w.source } : {}),
  } as NewRecord }));
  return { action: { type: 'food.log', label: `Logged ${it.name} (${it.parts.length} ${it.parts.length === 1 ? 'food' : 'foods'})`, ...(w.source ? { source: w.source } : {}), ops } };
}

/** Change a saved food, recipe or meal. For an own food give its fields; for a recipe or meal, new ingredients as foods and
 * amounts, servings or cooked weight (0 clears the weight). Foods logged before keep their numbers. */
export function changeItem(it: FoodItem, ch: Partial<OwnFoodInput> & { ingredients?: (LogItem | FoodPart)[]; servings?: number; cookedGrams?: number }): { action: ActionInput } | { error: string } {
  const set: Record<string, unknown> = {};
  if (it.type === 'own') {
    const f = ownFields({ name: it.name, basis: it.basis, per100: it.per100 ?? {}, portions: it.portions, brand: it.brand, barcode: it.barcode, density: it.density, words: it.words, note: it.note, ...ch });
    if ('error' in f) return f as { error: string };
    for (const k of ['name', 'basis', 'per100', 'portions', 'brand', 'barcode', 'density', 'words', 'note']) set[k] = f[k] ?? null;
  } else {
    if (ch.name !== undefined) { if (!ch.name.trim()) return { error: 'a name is needed' }; set.name = ch.name.trim(); }
    if (ch.ingredients) {
      if (!ch.ingredients.length) return { error: 'it needs at least one food' };
      const parts = partsOf(ch.ingredients);
      if ('error' in parts) return parts;
      set.parts = parts;
    }
    if (it.type === 'recipe' && ch.servings !== undefined) set.servings = ch.servings > 0 ? ch.servings : 1;
    if (it.type === 'recipe' && ch.cookedGrams !== undefined) set.cookedGrams = ch.cookedGrams > 0 ? ch.cookedGrams : null;
    if (ch.note !== undefined) set.note = ch.note.trim() || null;
  }
  return { action: { type: 'foodItem.change', label: `Changed ${it.name}`, ops: [{ op: 'update', id: it.id, set }] } };
}

/** Remove a saved food, recipe or meal (Undo brings it back; foods logged from it stay as they are). */
export function removeItem(it: FoodItem): ActionInput {
  return { type: 'foodItem.remove', label: `Removed ${it.name}`, ops: [{ op: 'delete', id: it.id }] };
}
