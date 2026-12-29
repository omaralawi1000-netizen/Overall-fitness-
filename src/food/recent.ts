/**
 * Your foods from your own log: what you eat often and lately comes first in search, and a food looked up online once
 * (or logged from old Aven) can be found again offline, because its numbers are in the log.
 */
import type { AnyRecord, FoodLog } from '../engine/model';
import type { Quantity } from '../engine/parse/food';
import { itemFoods } from './items';
import { foodById } from './library';
import type { Food } from './types';

export interface Usual { food: Food; times: number; lastAt: number }

/** A logged food back as a library food: your own food or recipe as it is now, or the library's own when it's still
 * there, else rebuilt from the log (only when the log has a gram or ml amount, so per 100 can be worked out exactly).
 * Your own food comes first: after you edit it, its row shows the numbers its + logs (Codex, 13 Dec). */
function asFood(r: FoodLog, own: Map<string, Food>): Food | undefined {
  const lib = r.foodRef ? own.get(r.foodRef) ?? foodById(r.foodRef) : undefined;
  if (lib) return lib;
  const amount = r.grams ?? r.ml;
  if (!amount || !(amount > 0)) return undefined;
  const per100 = Object.fromEntries(Object.entries(r.nutrients).map(([k, v]) => [k, Math.round(((v as number) * 100 / amount) * 10) / 10]));
  const f: Food = { id: refOf(r), name: r.name, source: r.dataSource === 'off' ? 'product' : 'own', basis: r.grams !== undefined ? 'g' : 'ml', per100, portions: [] };
  if (r.brand) f.brand = r.brand;
  // numbers worked out from an estimate stay an estimate when you log it again
  if (r.estimated || r.dataSource === 'estimate') f.estimated = true;
  if (r.foodRef?.startsWith('off:')) f.barcode = r.foodRef.slice(4);
  return f;
}

/** What a logged food is called by: its id, else its name. Food from old Aven has only a name, and logged again it gets that
 * name as its id, so both are the one food ("Rice, cooked" stood there twice, and was a stranger from the second time on). */
const refOf = (r: FoodLog) => r.foodRef ?? `log:${r.name}`;
export const keyOf = (r: FoodLog) => { const id = refOf(r); return id.startsWith('log:') ? id.toLowerCase() : id; };

/** The foods you've logged, most used lately first (a log counts less the older it is: half after 30 days). With a `meal`, the
 * ones you've had at that meal stand first. */
export function usualFoods(records: AnyRecord[], now: number, limit = 200, meal?: string): Usual[] {
  const by = new Map<string, { food: Food; times: number; lastAt: number; weight: number; here: number }>();
  const own = new Map(itemFoods(records).map((f) => [f.id, f]));
  for (const r of records) {
    if (r.kind !== 'food' || r.deleted) continue;
    const key = keyOf(r);
    const u = by.get(key);
    const w = 0.5 ** (Math.max(0, now - r.at) / (30 * 86_400_000)), here = r.meal === meal ? w : 0;
    if (u) { u.times++; u.weight += w; u.here += here; u.lastAt = Math.max(u.lastAt, r.at); continue; }
    const food = asFood(r, own);
    if (food) by.set(key, { food, times: 1, lastAt: r.at, weight: w, here });
  }
  return [...by.values()].sort((a, b) => b.here - a.here || b.weight - a.weight || b.lastAt - a.lastAt).slice(0, limit).map(({ food, times, lastAt }) => ({ food, times, lastAt }));
}

/** A search boost from your log: up to +0.15 for what you eat most, so "skyr" finds YOUR skyr first. */
export function boostFromLog(usual: Usual[]): (f: Food) => number {
  const rank = new Map(usual.map((u, i) => [u.food.id, i]));
  return (f) => { const i = rank.get(f.id); return i === undefined ? 0 : 0.15 - Math.min(0.1, i * 0.005); };
}

/** Foods only your log knows (looked up online, or from old Aven), to search beside the library. */
export function logOnlyFoods(usual: Usual[]): Food[] {
  return usual.map((u) => u.food).filter((f) => !foodById(f.id));
}

export interface Habit { name: string; amount: number; unit: FoodLog['portion']['unit']; kcal?: number; protein?: number; meal?: string; times: number }
const most = <T,>(xs: T[]): [T, number] => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1])[0];
/** What he usually eats, most used lately first: the name as he logs it, his usual amount of it with its numbers, and the
 * meal it mostly belongs to. For the Coach, who then knows what "skewer with blueberries" is. */
export function habits(records: AnyRecord[], now: number, limit = 20): Habit[] {
  const by = new Map<string, FoodLog[]>();
  for (const r of records) if (r.kind === 'food' && !r.deleted && r.portion.amount > 0 && now - r.at < 120 * 86_400_000) {
    const key = r.name.trim().toLowerCase();
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  const weight = (r: FoodLog) => 0.5 ** (Math.max(0, now - r.at) / (30 * 86_400_000));
  return [...by.values()].filter((rs) => rs.length > 1).sort((a, b) => b.reduce((s, r) => s + weight(r), 0) - a.reduce((s, r) => s + weight(r), 0)).slice(0, limit).map((rs) => {
    const [unit] = most(rs.map((r) => r.portion.unit)), same = rs.filter((r) => r.portion.unit === unit).sort((a, b) => a.portion.amount - b.portion.amount);
    const mid = same[Math.floor((same.length - 1) / 2)], [meal, n] = most(rs.map((r) => r.meal));
    return { name: mid.name, amount: mid.portion.amount, unit, times: rs.length, ...(n >= rs.length * 0.6 && meal !== 'other' ? { meal } : {}),
      ...(mid.nutrients.kcal !== undefined ? { kcal: Math.round(mid.nutrients.kcal) } : {}), ...(mid.nutrients.protein !== undefined ? { protein: Math.round(mid.nutrients.protein) } : {}) };
  });
}

/** How often a food is logged before its amount is known, and how close most of them must be. */
const TIMES = 3, STEADY = 0.6, CLOSE = 0.2;
/** Your usual amount of each food, by its id: said without one ("skyr and blueberries"), it is this much. Only a steady
 * one: a food that is 50 g one day and 400 g the next has no usual amount. */
export function usualAmounts(records: AnyRecord[], now: number): Map<string, Quantity> {
  const by = new Map<string, FoodLog[]>(), own = new Map(itemFoods(records).map((f) => [f.id, f])), out = new Map<string, Quantity>();
  for (const r of records) if (r.kind === 'food' && !r.deleted && r.portion.amount > 0 && now - r.at < 120 * 86_400_000) by.set(keyOf(r), [...(by.get(keyOf(r)) ?? []), r]);
  for (const all of by.values()) {
    const id = refOf(all[0]);
    if (all.length < TIMES) continue;
    const unit = (r: FoodLog) => (r.portion.unit === 'portion' ? `portion ${r.portion.label ?? ''}` : r.portion.unit);
    const [mostly] = most(all.map(unit)), same = all.filter((r) => unit(r) === mostly).sort((a, b) => a.portion.amount - b.portion.amount);
    const mid = same[Math.floor((same.length - 1) / 2)].portion;
    if (same.filter((r) => Math.abs(r.portion.amount - mid.amount) <= CLOSE * mid.amount).length < Math.max(TIMES, STEADY * all.length)) continue;
    if (mid.unit === 'g' || mid.unit === 'ml') { out.set(id, { amount: mid.amount, unit: mid.unit }); continue; }
    const portion = (own.get(id) ?? foodById(id))?.portions.find((p) => (p.labelDa ?? p.label) === mid.label);
    if (portion) out.set(id, { amount: mid.amount, unit: 'portion', portionId: portion.id });
  }
  return out;
}
