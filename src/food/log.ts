/**
 * Logging food: turns "this food, this much" into the engine's `food` record and back out. Nothing here writes: each
 * function returns one engine action (`ActionInput`) for `engine.run()`, so a log saves offline like a set does and has
 * Undo through the engine. A logged food copies its numbers in, so a later change to the library never rewrites history.
 *
 * Words ("200 g skyr og to æg") go through the engine's parser (src/engine/parse), then to the best food for each part.
 * Anything not sure is handed back to be picked, never guessed: a wrong log is worse than a question.
 */
import type { ActionInput } from '../engine/engine';
import type { FoodLog, Nutrients, NutrientKey, Portion, Source } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { understand, type Meal } from '../engine/parse';
import { sfold, tokens } from '../engine/parse/words';
import { parseFood, rowQuantity, type FoodRow, type Quantity } from '../engine/parse/food';
import { dayKeyAt, wallClock } from '../engine/time';
import { newId } from '../engine/util';
import { repeatTapsOf } from '../engine/planned-meals';
import { foodById, foodName, loggedName, loggedPortion, portionCountText } from './library';
import { amountFirst, fatFits, saidFat, searchFoods, type SearchOptions } from './search';
import type { Food } from './types';

export type { Quantity };

/** How much of a food, in its own basis (g or ml), and what to store as what was said. Null when it can't be worked out
 * (millilitres of a food weighed in grams with no known density, or a portion it doesn't have). */
export function measure(food: Food, qty: Quantity): { basisAmount: number; portion: Portion; grams?: number; ml?: number; convertedByDensity: boolean } | null {
  if (!(qty.amount > 0)) return null;
  let basisAmount: number;
  let portion: Portion;
  let convertedByDensity = false;
  if (qty.unit === 'portion') {
    const p = food.portions.find((x) => x.id === qty.portionId);
    if (!p) return null;
    basisAmount = qty.amount * p.amount;
    portion = { amount: qty.amount, unit: 'portion', label: p.labelDa ?? p.label };
  } else {
    portion = { amount: qty.amount, unit: qty.unit };
    const k = mlPerGram(food), density = food.density ?? (k && 1 / k);
    if (qty.unit === food.basis) basisAmount = qty.amount;
    else if (density) { basisAmount = qty.unit === 'ml' ? qty.amount * density : qty.amount / density; convertedByDensity = true; }
    else return null;
  }
  const round = (v: number) => Math.round(v * 10) / 10;
  const out: { basisAmount: number; portion: Portion; grams?: number; ml?: number; convertedByDensity: boolean } = { basisAmount: round(basisAmount), portion, convertedByDensity };
  if (food.basis === 'g') out.grams = out.basisAmount;
  else { out.ml = out.basisAmount; if (food.density) out.grams = round(basisAmount * food.density); }
  return out;
}

/** A drink whose numbers are per 100 g is still drunk in millilitres: how many go to a gram, by its own glass or can, else by its density.
 * Nothing for what is eaten with a spoon, and nothing for oil. */
export function mlPerGram(f: Food): number | undefined {
  if (f.basis !== 'g') return;
  for (const p of f.portions) {
    const m = /(\d+(?:[.,]\d+)?)\s*(ml|cl)(?!\p{L})/iu.exec(p.label), k = m ? (Number(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'cl' ? 10 : 1)) / p.amount : 0;
    if (k > 0.9 && k < 1.1) return k;
  }
  return f.density && f.density >= 0.95 && !/^(?:Syrnede|Supper)/u.test(f.group ?? '') ? 1 / f.density : undefined;
}
/** The millilitres of a logged drink, unless it was said in grams ("300 ml milk" is kept with its 309 g: OnePlus, 28 Dec, "no, 250" made it 250 g). */
export function mlOf(rec: Pick<FoodLog, 'grams' | 'ml' | 'portion'>, food?: Food): number | undefined {
  if (rec.ml || rec.portion.unit === 'ml') return rec.ml || rec.portion.amount;
  const k = food && rec.portion.unit !== 'g' ? mlPerGram(food) : undefined;
  return k && rec.grams ? Math.round(rec.grams * k * 10) / 10 : undefined;
}

const DECIMALS: Record<NutrientKey, number> = { kcal: 0, protein: 1, carbs: 1, fat: 1, fibre: 1, sugar: 1, satFat: 1, sodium: 0 };
/** Per-100 numbers for an amount of the food's basis. Unknown stays unknown. */
export function scale(per100: Nutrients, basisAmount: number): Nutrients {
  const out: Nutrients = {};
  for (const [k, v] of Object.entries(per100) as [NutrientKey, number][]) {
    const f = 10 ** DECIMALS[k];
    out[k] = Math.round((v * basisAmount / 100) * f) / f;
  }
  return out;
}

/** The food as it was when this entry was logged. Your own food or recipe may have changed since, and what is logged keeps
 * its numbers: then the entry's own are used. Otherwise the food's, which aren't rounded (Codex, 24 Dec). */
export function asLogged(food: Food, rec: Pick<FoodLog, 'grams' | 'ml' | 'portion' | 'nutrients'>): Food {
  const had = food.basis === 'g' ? rec.grams : rec.ml;
  if (!had) return food;
  const near = (a: number, b: number, slack: number) => Math.abs(a - b) <= Math.max(slack, b * 0.02);
  const now = scale(food.per100, had), logged = Object.entries(rec.nutrients) as [NutrientKey, number][];
  const same = logged.every(([k, v]) => near(now[k] ?? 0, v, k === 'kcal' || k === 'sodium' ? 1 : 0.5));
  const each = rec.portion.unit === 'portion' ? had / rec.portion.amount : 0;
  return { ...food, per100: same ? food.per100 : Object.fromEntries(logged.map(([k, v]) => [k, (v * 100) / had])),
    portions: food.portions.map((p) => (each && (p.labelDa ?? p.label) === rec.portion.label && !near(p.amount, each, 0.1) ? { ...p, amount: each } : p)) };
}

export const isNight = (h: number, dayStartHour = 0) => h < Math.max(4, dayStartHour);
/**
 * The meal a food goes in when none is said, by the hour where you are (the Coach uses the same hours). Until their new day
 * begins, and always before four, it is still the night: a snack, never the breakfast of a day that is over (OnePlus, 30 Dec).
 */
export function defaultMeal(at: number, tz: string, dayStartHour = 0): Meal {
  const h = wallClock(at, tz).h;
  return isNight(h, dayStartHour) ? 'snack' : h < 10 ? 'breakfast' : h < 14 ? 'lunch' : h >= 17 && h < 22 ? 'dinner' : 'snack';
}

export interface LogItem {
  food: Food;
  qty: Quantity;
  meal?: string;
  /** true when the amount is a guess (a typical portion, "one banana" said) */
  estimated?: boolean;
  note?: string;
}
export interface When { at: number; tz: string; dayStartHour?: number; source?: Source }

/** The record for one item, or a reason it can't be logged. */
export function foodRecord(item: LogItem, w: When): { record: NewRecord } | { error: string } {
  const m = measure(item.food, item.qty);
  if (!m) return { error: `can't work out ${item.qty.amount} ${item.qty.unit} of ${item.food.name}` };
  const f = item.food;
  // millilitres said exactly and turned into grams by a known density are not a guess; a typical portion is
  const estimated = !!item.estimated || !!f.estimated || f.source === 'approx'
    || (item.qty.unit === 'portion' && !f.portions.find((p) => p.id === (item.qty as { portionId: string }).portionId)?.verified);
  const record = {
    id: newId('f'), kind: 'food', at: w.at, tz: w.tz, day: dayKeyAt(w.at, w.tz, w.dayStartHour ?? 0),
    name: f.name, meal: item.meal ?? defaultMeal(w.at, w.tz, w.dayStartHour), foodRef: f.id,
    dataSource: f.source === 'product' ? 'off' : f.source === 'own' ? 'custom' : f.source === 'recipe' ? 'recipe' : 'reference',
    portion: m.portion, ...(m.grams !== undefined ? { grams: m.grams } : {}), ...(m.ml !== undefined ? { ml: m.ml } : {}),
    ...(f.state ? { state: f.state } : {}), estimated, nutrients: scale(f.per100, m.basisAmount),
    ...(f.brand ? { brand: f.brand } : {}), ...(item.note ? { note: item.note } : {}),
    ...(w.source ? { source: w.source } : {}),
  } as NewRecord;
  return { record };
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);
const amountText = (r: Pick<FoodLog, 'portion' | 'foodRef' | 'grams' | 'ml'>) => (r.portion.unit === 'portion' ? portionCountText(r.portion.amount, loggedPortion(r) ?? 'portion', 'en', r) : `${fmt(r.portion.amount)} ${r.portion.unit}`);
const listText = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);

/** One action that logs one or more foods together ("200 g skyr og to æg" is one Undo). */
export function logFoods(items: LogItem[], w: When): { action: ActionInput } | { error: string } {
  if (!items.length) return { error: 'nothing to log' };
  const ops: Op[] = [];
  const parts: string[] = [];
  for (const it of items) {
    const r = foodRecord(it, w);
    if ('error' in r) return r;
    ops.push({ op: 'create', record: r.record });
    parts.push(`${amountText(r.record as FoodLog)} ${foodName(it.food)}`);
  }
  return { action: { type: 'food.log', label: `Logged ${listText(parts)}`, ...(w.source ? { source: w.source } : {}), ops } };
}

/** Change a logged food: its amount, its meal or its day, or swap it for another food. Numbers are worked out again
 * from the food as it was logged (asLogged) when it's still in the library (or in `foods`: your own foods and recipes, items.ts `itemFoods`); otherwise
 * the logged numbers are scaled by the new amount, which is only safe for the same unit, never a different portion. */
export function changeFood(rec: FoodLog, ch: { qty?: Quantity; food?: Food; meal?: string; day?: string; estimated?: boolean },
  o: { foods?: Food[] } = {}): { action: ActionInput } | { error: string } {
  if (ch.qty && !(ch.qty.amount > 0)) return { error: 'an amount must be more than 0' };
  const set: Record<string, unknown> = {};
  if (ch.meal && ch.meal !== rec.meal) set.meal = ch.meal;
  if (ch.day && ch.day !== rec.day) set.day = ch.day;
  const known = ch.food ?? (rec.foodRef ? o.foods?.find((f) => f.id === rec.foodRef) ?? foodById(rec.foodRef) : undefined);
  const food = known && known.id === rec.foodRef ? asLogged(known, rec) : known;
  if (ch.qty || ch.food) {
    const qty = ch.qty ?? (rec.portion.unit === 'g' || rec.portion.unit === 'ml' ? { amount: rec.portion.amount, unit: rec.portion.unit } : undefined);
    if (food && qty) {
      // a new amount says how sure it is ("2 eggs" corrected to "100 g" is weighed now); only an AI's numbers stay a guess
      const r = foodRecord({ food, qty, meal: rec.meal, estimated: ch.estimated ?? (rec.dataSource === 'estimate' || undefined) }, { at: rec.at, tz: rec.tz });
      if ('error' in r) return r;
      const n = r.record as FoodLog;
      Object.assign(set, { name: n.name, foodRef: n.foodRef, dataSource: n.dataSource, portion: n.portion, grams: n.grams ?? null, ml: n.ml ?? null,
        state: n.state ?? null, estimated: n.estimated, nutrients: n.nutrients, brand: n.brand ?? null });
    } else if (ch.qty && !ch.food && ch.qty.unit !== 'portion' && ch.qty.unit === rec.portion.unit && rec.portion.amount > 0) {
      // not in the library any more (an imported or estimated food): scale what was logged
      const k = ch.qty.amount / rec.portion.amount;
      const nutrients = Object.fromEntries(Object.entries(rec.nutrients).map(([n, v]) => [n, Math.round((v as number) * k * 10) / 10]));
      Object.assign(set, { portion: { ...rec.portion, amount: ch.qty.amount }, nutrients,
        ...(rec.grams !== undefined ? { grams: Math.round(rec.grams * k * 10) / 10 } : {}), ...(rec.ml !== undefined ? { ml: Math.round(rec.ml * k * 10) / 10 } : {}) });
    } else return { error: `can't change ${rec.name} to that amount` };
  }
  if (!Object.keys(set).length) return { error: 'nothing to change' };
  // the sheet passes the food along with a new amount when it had to rebuild it from the log: the same food is no swap
  const was = loggedName(rec), swapped = ch.food && ch.food.id !== rec.foodRef && foodName(ch.food) !== was;
  const from = amountText(rec), to = amountText({ ...rec, ...set } as FoodLog);
  const what = swapped ? `${was} → ${foodName(ch.food!)}` : from !== to ? `${was}: ${from} → ${to}` : was;
  return { action: { type: 'food.change', label: `Changed ${what}`, ops: [{ op: 'update', id: rec.id, set }] } };
}

/** Remove logged foods (one Undo brings them all back). */
export function removeFoods(recs: FoodLog[]): ActionInput {
  // an old planned meal shown once also takes the repeat taps it stands for, so nothing older surfaces in its place
  const ids = [...new Set(recs.flatMap((r) => [r.id, ...repeatTapsOf(r)]))];
  return { type: 'food.remove', label: `Removed ${listText(recs.map((r) => loggedName(r)))}`, ops: ids.map((id) => ({ op: 'delete', id }) as Op) };
}

// ── From words ──────────────────────────────────────────────

/** Below this a search hit is a guess: the part is shown with choices instead of being logged. */
const SURE = 0.75;
/** Two different foods this close are a toss-up: asked, not picked. */
const TIE = 0.02;
/** Different enough to matter: calories per 100 more than 15 % apart (or unknown). Two packs of 8-12 % mince are not. */
export const differs = (a: Food, b: Food) => {
  const x = a.per100.kcal, y = b.per100.kcal;
  return x === undefined || y === undefined || Math.abs(x - y) > 0.15 * Math.max(x, y);
};

const RAW = /(?:^|[\s,])(?:rå|raw|tør|tørre|tørret|dry|uncooked|ukogt|ukogte)(?=$|[\s,])/i;
const COOKED = /(?:^|[\s,])(?:kogt|kogte|cooked|boiled|dampet|stegt|stegte|bagt|bagte|fried|baked|tilberedt)(?=$|[\s,])/i;
/** When nothing said raw or cooked, a food that comes both ways (rice, pasta, oats) is a question: the cooked or raw
 * one among the next hits, with a name that starts the same, and numbers far enough apart to matter. */
function cookedOrRaw(query: string, best: Food, rest: Food[]): Food | undefined {
  if (RAW.test(query) || COOKED.test(query)) return undefined;
  const raw = RAW.test(best.name), cooked = COOKED.test(best.name);
  if (raw === cooked) return undefined;
  const head = (n: string) => n.split(',')[0].trim().toLowerCase();
  return rest.find((f) => head(f.name) === head(best.name) && (raw ? COOKED.test(f.name) : RAW.test(f.name)) && differs(f, best));
}

export interface FoodPick {
  row: FoodRow;
  /** the food it will log, when sure */
  food?: Food;
  qty?: Quantity;
  estimated: boolean;
  /** the next best foods, to switch to with one tap (or the choices when nothing is sure) */
  alternatives: Food[];
  /** why it can't be logged as it is: no food found, unsure which food, or the amount needs grams */
  problem?: 'notFound' | 'unsure' | 'needsGrams';
}
export interface Reading { picks: FoodPick[]; unread: string[]; meal?: Meal }

/** This row as this food: how much of it that is, or that it needs grams. */
export function pickOf(row: FoodRow, food: Food, alternatives: Food[]): FoodPick {
  const q = rowQuantity(row, food);
  if (!q.qty) return { row, food, estimated: false, alternatives, problem: 'needsGrams' };
  // millilitres of a drink with a known density: keep them as said, not as "1.5 glasses"
  if (row.dim === 'ml' && food.basis === 'g' && (food.density || mlPerGram(food))) return { row, food, qty: { amount: row.amount, unit: 'ml' }, estimated: false, alternatives };
  return { row, food, qty: q.qty, estimated: q.estimated, alternatives };
}

/** What was said or typed, read into foods and amounts. Nothing is logged here. */
export function readFood(text: string, o: Pick<SearchOptions, 'boost' | 'foods' | 'extra'> = {}): Reading {
  text = amountFirst(text);
  const u = understand(text);
  const askFood = u.kind === 'ask' && u.why === 'food' ? parseFood(text.replace(/[.!?\s]+$/, '')) : undefined;
  const food = u.kind === 'food' ? u
    : u.kind === 'ask' && u.why === 'partial' ? u.options?.find((x) => x.kind === 'food')
    : askFood?.rows.length ? { kind: 'food' as const, rows: askFood.rows, meal: undefined as Meal | undefined } : undefined;
  if (!food || food.kind !== 'food') return { picks: [], unread: text.trim() ? [text.trim()] : [] };
  const picks = food.rows.map((row): FoodPick => {
    const hits = searchFoods(row.query, { ...o, limit: 5 });
    if (!hits.length) return { row, estimated: false, alternatives: [], problem: 'notFound' };
    const best = hits[0];
    const alternatives = hits.slice(1).map((h) => h.food);
    // not sure: a weak match, another food matching just as well ("raw chicken": heart or gizzard?), or the wrong fat %
    const fat = saidFat(row.query);
    const tie = hits.slice(1).some((h) => h.score >= best.score - TIE && differs(h.food, best.food));
    // "200 g ris" with rice raw and cooked in the library: about three times apart, so asked, never picked (6 Dec)
    const other = cookedOrRaw(row.query, best.food, hits.slice(1).map((h) => h.food));
    if (other) return { row, estimated: false, alternatives: [best.food, other, ...hits.slice(1).map((h) => h.food).filter((f) => f !== other)], problem: 'unsure' };
    if (best.score < SURE || tie || (fat !== undefined && fatFits(best.food.name, fat) === false)) return { row, estimated: false, alternatives: hits.map((h) => h.food), problem: 'unsure' };
    return pickOf(row, best.food, alternatives);
  });
  return { picks, unread: u.kind === 'ask' ? (u.unread ?? []) : [], ...(food.meal ? { meal: food.meal } : {}) };
}

/**
 * "2 skiver" of a bread that doesn't say what a slice weighs (a pack from the shop, a bread logged in grams before): a slice
 * of the library's own bread of that name stands in, as an estimate in grams that is shown before it is logged. Slices only:
 * a "piece" of one chicken is nothing like a piece of another. For the screens; the Coach asks.
 */
export function lentSlice(p: FoodPick): FoodPick {
  if (p.problem !== 'needsGrams' || !p.food || p.food.basis !== 'g' || p.row.countWord !== 'slice') return p;
  const words = (n?: string) => tokens(sfold((n ?? '').split(',')[0])), his = [p.food.name, p.food.nameEn].map(words);
  /** how much of his bread's name the library's is: "Rugbrød" stands in for "Schulstad rugbrød" and, by its English name, for
   * "Rye bread" (OnePlus, 31 Dec), but "Bread" not for "Banana bread" */
  const same = (f: Food) => Math.max(...[f.name, f.nameEn].map((n, en) => {
    const w = words(n), at = w.length ? his.map((h) => h.findIndex((_, i) => w.every((x, j) => x === h[i + j]))) : [];
    return at.some((i) => i === 0 || (i > 0 && (!en || w.length > 1))) ? w.length : 0;
  }));
  let best = 0, grams = 0;
  for (const f of [...p.alternatives, ...searchFoods(p.food.name, { limit: 8 }).map((h) => h.food)]) {
    const near = f.basis === 'g' ? same(f) : 0, q = near > best ? rowQuantity(p.row, f).qty : null, g = q && measure(f, q)?.grams;
    if (g) [best, grams] = [near, g];
  }
  if (grams) return { row: p.row, food: p.food, qty: { amount: Math.round(grams), unit: 'g' }, estimated: true, alternatives: p.alternatives };
  return p;
}

/** The parts of a reading that are ready to log, as items (the rest need a pick or a gram amount first). */
export function readyItems(r: Reading): LogItem[] {
  return r.picks.filter((p) => p.food && p.qty && !p.problem).map((p) => ({ food: p.food!, qty: p.qty!, estimated: p.estimated, ...(r.meal ? { meal: r.meal } : {}) }));
}
