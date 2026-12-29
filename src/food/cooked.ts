/**
 * Foods that weigh one thing raw and another on the plate. Said without "raw", they were eaten cooked: nobody eats 200 g
 * of dry rice. The other one is a tap away, and what you log yourself wins after three times (sure.ts).
 */
import { tokens } from '../engine/parse/words';
import { foodById } from './library';
import type { Food } from './types';

/** [cooked, raw, other raw ones in the library that become the same] */
const PAIRS: [string, string, ...string[]][] = [
  ['ref:rice-cooked', 'ref:rice-dry', 'dtu:1252', 'dtu:1271'], ['ref:pasta-cooked', 'ref:pasta-dry', 'dtu:305'],
  ['ref:potato-boiled', 'ref:potato-raw', 'dtu:4'], ['ref:lentils-cooked', 'ref:lentils-dry', 'dtu:681'],
  ['ref:chicken-cooked', 'ref:chicken-raw', 'dtu:795'], ['ref:chicken-thigh-cooked', 'ref:chicken-thigh-raw'],
  ['ref:beef-mince-cooked', 'ref:beef-mince-raw', 'dtu:942', 'dtu:1739'], ['ref:beef-mince-8-cooked', 'ref:beef-mince-8', 'dtu:1611'],
  ['ref:salmon-cooked', 'ref:salmon-raw', 'dtu:30', 'dtu:1658'], ['ref:egg-boiled', 'ref:egg-raw'],
];

/** What this raw food is once it's cooked. */
export const cookedOf = (id: string): Food | undefined => { const p = PAIRS.find(([, ...raw]) => raw.includes(id)); return p && foodById(p[0]); };

/** What this food on the plate was before it was cooked, for one tap on a logged one. Eggs are counted, not weighed. */
export const rawOf = (id: string): Food | undefined => (id === 'ref:egg-boiled' ? undefined : foodById(PAIRS.find(([cooked]) => cooked === id)?.[1] ?? ''));

/** So close in numbers that it makes no difference which of the two is logged: "Skyr natural" and "Skyr, 0.2 % fat". */
export function alike(a: Food, b: Food): boolean {
  const kcal = [a.per100.kcal, b.per100.kcal];
  if (a.basis !== b.basis || kcal[0] === undefined || kcal[1] === undefined || Math.abs(kcal[0] - kcal[1]) > Math.max(8, 0.12 * kcal[1])) return false;
  return (['protein', 'carbs', 'fat'] as const).every((k) => a.per100[k] !== undefined && b.per100[k] !== undefined && Math.abs(a.per100[k]! - b.per100[k]!) <= 3);
}
const allWords = (f: Food) => tokens([f.name, f.nameEn, ...(f.words ?? [])].join(' ')).filter((w) => w.length > 2);
/** The same for a food of their own ("Rice, cooked" from old Aven): what the cooked one it is as good as was before. Their numbers may
 * be a good way off the app's (rice takes more or less water), as long as they are nearer to the cooked one than to the raw one. */
export function rawLike(food: Food): Food | undefined {
  const own = allWords(food), kcal = food.per100.kcal;
  if (rawOf(food.id)) return rawOf(food.id);
  if (!kcal || /(?<!\p{L})(?:raw|dry|uncooked|rå|råt|tør|tørre)(?!\p{L})/iu.test(food.name)) return;
  const near = PAIRS.flatMap(([id, other]) => {
    const f = foodById(id), raw = foodById(other), shared = f ? allWords(f).filter((w) => own.includes(w)).length : 0, k = f?.per100.kcal, r = raw?.per100.kcal;
    if (!f || !k || !r || !shared || f.basis !== food.basis || Math.abs(kcal - k) > 0.3 * k || Math.abs(kcal - k) > Math.abs(kcal - r)) return [];
    return (['protein', 'carbs', 'fat'] as const).every((m) => food.per100[m] === undefined || Math.abs(food.per100[m]! - (f.per100[m] ?? 0)) <= 9) ? [{ id, shared, off: Math.abs(kcal - k) }] : [];
  }).sort((a, b) => b.shared - a.shared || a.off - b.off)[0];
  return near && rawOf(near.id);
}
