/**
 * Your foods from your own log: what you eat often and lately comes first in search, and a food looked up online once
 * (or logged from old Aven) can be found again offline, because its numbers are in the log.
 */
import type { AnyRecord, FoodLog } from '../engine/model';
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
  const f: Food = { id: r.foodRef ?? `log:${r.name}`, name: r.name, source: r.dataSource === 'off' ? 'product' : 'own', basis: r.grams !== undefined ? 'g' : 'ml', per100, portions: [] };
  if (r.brand) f.brand = r.brand;
  // numbers worked out from an estimate stay an estimate when you log it again
  if (r.estimated || r.dataSource === 'estimate') f.estimated = true;
  if (r.foodRef?.startsWith('off:')) f.barcode = r.foodRef.slice(4);
  return f;
}

/** The foods you've logged, most used lately first (a log counts less the older it is: half after 30 days). */
export function usualFoods(records: AnyRecord[], now: number, limit = 200): Usual[] {
  const by = new Map<string, { food: Food; times: number; lastAt: number; weight: number }>();
  const own = new Map(itemFoods(records).map((f) => [f.id, f]));
  for (const r of records) {
    if (r.kind !== 'food' || r.deleted) continue;
    const key = r.foodRef ?? `name:${r.name.toLowerCase()}`;
    const u = by.get(key);
    const w = 0.5 ** (Math.max(0, now - r.at) / (30 * 86_400_000));
    if (u) { u.times++; u.weight += w; u.lastAt = Math.max(u.lastAt, r.at); continue; }
    const food = asFood(r, own);
    if (food) by.set(key, { food, times: 1, lastAt: r.at, weight: w });
  }
  return [...by.values()].sort((a, b) => b.weight - a.weight || b.lastAt - a.lastAt).slice(0, limit).map(({ food, times, lastAt }) => ({ food, times, lastAt }));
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
