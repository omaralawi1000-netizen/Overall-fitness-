import type { Nutrients } from '../../../engine/model';
import type { Food } from '../../types';

/** Old Aven's typed-in foods (ported 3 Dec 2026): typical values, labelled approximate. Columns: kcal, protein, carbs,
 * fat, fibre, sugar, saturated fat, sodium (mg); null = unknown. */
export type N = [kcal: number, p: number, c: number, f: number, fibre: number | null, sugar: number | null, sat: number | null, na: number | null];
export type P = [label: string, amount: number];
export interface Opt { state?: Food['state']; group?: string; density?: number; aliases?: string[] }

const nut = ([kcal, protein, carbs, fat, fibre, sugar, satFat, sodium]: N): Nutrients => {
  const o: Nutrients = { kcal, protein, carbs, fat };
  if (fibre !== null) o.fibre = fibre;
  if (sugar !== null) o.sugar = sugar;
  if (satFat !== null) o.satFat = satFat;
  if (sodium !== null) o.sodium = sodium;
  return o;
};

export function F(id: string, name: string, nameDa: string, basis: 'g' | 'ml', n: N, portions: P[] = [], opt: Opt = {}): Food {
  const f: Food = {
    id: `ref:${id}`, name: nameDa || name, nameEn: name, source: 'approx', basis, per100: nut(n),
    portions: portions.map(([label, amount], i) => ({ id: `p${i}`, label, amount, verified: false })),
  };
  if (opt.density) f.density = opt.density;
  if (opt.state) f.state = opt.state;
  if (opt.aliases?.length) f.words = opt.aliases;
  return f;
}
