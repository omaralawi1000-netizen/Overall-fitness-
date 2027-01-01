/**
 * The food library: every food the app knows without internet, in one list.
 *  1. DTU's Danish food database (official, measured or calculated), with the everyday words and typical portions from
 *     `data/everyday.ts` on top;
 *  2. Danish packaged products from Open Food Facts (brands and barcodes);
 *  3. old Aven's typed-in foods (approximate), for dishes and words the other two don't have.
 * Built once, on first use. Sources and licences: docs/food.md.
 */
import type { FoodLog, Nutrients } from '../engine/model';
import type { Food } from './types';
import { OFFICIAL } from './data/official-dk';
import { PRODUCTS } from './data/off-dk';
import { EVERYDAY } from './data/everyday';
import { REFERENCE_FOODS } from './data/approx/foods';
import { sfold } from '../engine/parse/words';

type OfficialRow = [id: number, nameDa: string, nameEn: string, group: string, ...n: (number | null)[]];
type ProductRow = [code: string, name: string, brand: string, liquid: 0 | 1, ...rest: (number | string | null)[]];

const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'sodium'] as const;
function nutrients(vals: (number | string | null)[]): Nutrients {
  const n: Nutrients = {};
  KEYS.forEach((k, i) => { const v = vals[i]; if (typeof v === 'number' && Number.isFinite(v) && v >= 0) n[k] = v; });
  return n;
}

/** Typical grams per ml for DTU's drinks, which DTU gives per 100 g. Powders, dried and concentrated foods get none. */
function drinkDensity(name: string, group: string): number | undefined {
  const n = name.toLowerCase();
  if (/pulver|tørret|koncentreret|granulat|blade|bønne/.test(n)) return undefined;
  if (/olie\b|olie,|^olie/.test(n) || group === 'Vegetabilske fedtstoffer' && /olie/.test(n)) return 0.92;
  const byGroup: Record<string, number> = {
    'Usyrnede mælkeprodukter': 1.03, 'Syrnede mælkeprodukter': 1.04, 'Frugtjuice, frugtsaft og smoothies': 1.04,
    'Bærjuice og bærsaft': 1.04, 'Grøntsagsjuice': 1.03, 'Andre drikkevarer': 1.03, 'Vand og mineralvand': 1,
    'Vine': 0.99, 'Hedvine': 1.02, 'Øl og andre maltdrikke': 1.01, 'Spiritus': 0.95, 'Likør': 1.05,
    'Supper og suppeprodukter': 1,
  };
  if (group === 'Kaffe, te og kakao') return /drikkeklar/.test(n) ? 1 : undefined;
  if (group === 'Plantebaserede alternativer til mælkeprodukter') return /drik/.test(n) ? 1.03 : undefined;
  return byGroup[group];
}

/** Everyday words and typical portions, by food id ("dtu:1663", "ref:chicken-raw"). */
function everydayById(): Map<string, { words: string[]; portions: Food['portions'] }> {
  const extra = new Map<string, { words: string[]; portions: Food['portions'] }>();
  for (const [id, words, portions] of EVERYDAY) {
    const key = typeof id === 'number' ? `dtu:${id}` : id;
    const e = extra.get(key) ?? { words: [], portions: [] };
    e.words.push(...words);
    portions.forEach(([label, labelDa, amount]) => e.portions.push({ id: `p${e.portions.length}`, label, labelDa, amount, verified: false }));
    extra.set(key, e);
  }
  return extra;
}

function officialFoods(): Food[] {
  return (OFFICIAL.rows as OfficialRow[]).map(([id, nameDa, nameEn, group, ...vals]) => {
    const f: Food = { id: `dtu:${id}`, name: nameDa, source: 'official', basis: 'g', per100: nutrients(vals), portions: [] };
    if (nameEn) f.nameEn = nameEn;
    if (group) f.group = group;
    const d = drinkDensity(nameDa, group);
    if (d) f.density = d;
    if (/\b(rå|råt)\b/.test(nameDa)) f.state = 'raw';
    else if (/kogt|stegt|bagt|grillstegt|friturestegt|dampede|spiseklar/.test(nameDa)) f.state = 'cooked';
    return f;
  });
}

/** The Danish products, without the few whose numbers contradict themselves (crowd-data typos: asked online, never offered). */
/** A product's serving as a portion label. A serving of several pieces keeps its count in front ("2 slices (114 g)"),
 * so "2 slices" is one serving, not two; any other serving reads "1 serving (…)". */
export function servingLabels(label: string | undefined, amount: number, unit: 'g' | 'ml'): { label: string; labelDa: string } {
  const text = label?.trim() || `${amount} ${unit}`;
  const m = text.match(/^(\d+(?:[.,]\d+)?)\s+([a-zæøå]+)/i);
  if (m && Number(m[1].replace(',', '.')) > 1 && !/^(g|gr|gram|grams|kg|ml|cl|dl|l|oz|fl)$/i.test(m[2])) return { label: text, labelDa: text };
  return { label: `1 serving (${text})`, labelDa: `1 portion (${text})` };
}

/** Numbers that hold together and are still wrong for the name: a plain "Coca-Cola" with half its sugar, 21 kcal (OnePlus, 29 Dec). */
const WRONG = new Set(['57045399']);
function productFoods(): Food[] {
  return (PRODUCTS.rows as ProductRow[]).filter(([code]) => !WRONG.has(code)).map(([code, name, brand, liquid, ...rest]) => {
    const [servingAmount, servingLabel] = [rest[8], rest[9]];
    const unit = liquid ? 'ml' : 'g';
    const f: Food = { id: `off:${code}`, name, source: 'product', barcode: code, basis: unit, per100: nutrients(rest.slice(0, 8)), portions: [] };
    if (brand) f.brand = brand;
    if (typeof servingAmount === 'number' && servingAmount > 0) {
      f.portions.push({ id: 'serving', ...servingLabels(typeof servingLabel === 'string' ? servingLabel : undefined, servingAmount, unit), amount: servingAmount, verified: true });
    }
    return f;
  }).filter((f) => plausible(f));
}

/**
 * Do a food's numbers hold together? Calories in range and roughly what the macros make (catches typos in crowd data:
 * "437 kcal" on a yoghurt with 3.7 g protein, 14.6 g carbs and 3 g fat). Alcohol gives 7 kcal a gram without any macro:
 * pass it when known; without it, a drink with no macros and up to 400 kcal is taken as a spirit, not a typo.
 */
export function plausible(f: Food, alcoholG?: number): boolean {
  const { kcal, protein, carbs, fat } = f.per100;
  if (kcal === undefined || kcal > 900) return false;
  if (protein === undefined && carbs === undefined && fat === undefined) return true; // nothing to check against
  const p = protein ?? 0, c = carbs ?? 0, fa = fat ?? 0;
  if (p + c + fa > 105) return false;
  const fromMacros = p * 4 + c * 4 + fa * 9 + (alcoholG ?? 0) * 7;
  if (Math.abs(fromMacros - kcal) <= kcal * 0.5 + 60) return true;
  return alcoholG === undefined && fromMacros <= 10 && kcal <= 400;
}

let all: Food[] | undefined;
let byId: Map<string, Food> | undefined;

/** Every food in the app, official first. Built on first call (a few milliseconds), then kept. */
export function allFoods(): Food[] {
  if (all) return all;
  const extra = everydayById();
  const withEveryday = (f: Food): Food => {
    const e = extra.get(f.id);
    return e ? { ...f, words: [...(f.words ?? []), ...e.words], portions: e.portions.length ? e.portions : f.portions } : f;
  };
  const dtu = officialFoods().map(withEveryday);
  // an old typed-in food named just like one of DTU's everyday foods ("Skyr", "Æg") would only be a second, rougher copy;
  // a variant ("Laks, bagt", "Brune ris, kogte") is kept, since DTU may not have that preparation
  const taken = new Set(dtu.flatMap((f) => f.words ?? []).map(sfold));
  const approx = REFERENCE_FOODS.filter((f) => extra.has(f.id) || ![f.name, f.nameEn].some((w) => w && taken.has(sfold(w))))
    .map(withEveryday);
  all = [...dtu, ...productFoods(), ...approx];
  return all;
}

/** A food's name in the language on the screen. The official foods are kept under their Danish name. */
export const foodName = (f: Pick<Food, 'name' | 'nameEn'>, lang: 'en' | 'da' = 'en') => (lang === 'en' && f.nameEn) || f.name;
/** What a table of foods adds to a name, and nobody says: "Cheese, firm, 45 % fidm., all varieties" is "Cheese, firm". */
const TABLE_WORDS = /^(?:average values|all (?:varieties|types)|alle typer|uspec\.?|(?:not )?enriched|(?:ikke )?beriget|industrially produced|industrifremstillet|no high fat seeds|uden (?:fedtrige frø|kerner)|[kc]onven.*|\d+(?:[.,]\d+)?\s*%? ?fidm\.?|\d+\+|imported|importeret|fast ?food)$/iu;
/** The food in the few words of a receipt: its name and what tells it from its neighbours, as long as that stays short. Raw is said only of what is cooked first. */
export function plainName(f: Food, lang: 'en' | 'da' = 'en'): string {
  const [first, ...more] = foodName(f, lang).split(/,\s+/u), eaten = /frugt(?!-)|bær|nødder|æg/iu.test(f.group ?? '') || (f.state !== 'raw' && /^$|grønt|grøntsager/iu.test(f.group ?? ''));
  const kept = more.filter((x) => !TABLE_WORDS.test(x) && !(/^(?:raw|rå|råt)$/iu.test(x) && eaten) && !(/^(?:eggs?|æg)$/iu.test(first) && /chicken|hens|høne|høns/iu.test(x)));
  const two = [first, ...kept.slice(0, 2)].join(', ');
  // a bracket cut in the middle goes: "Peanuts, (jordnød"
  return (two.length <= 34 ? two : [first, ...kept.slice(0, 1)].join(', ')).replace(/,?\s*\([^)]*$/u, '');
}
/** The same for a logged food, which is saved under the name the food had. */
export const loggedName = (r: Pick<FoodLog, 'name' | 'foodRef'>, lang: 'en' | 'da' = 'en') => {
  const f = r.foodRef ? foodById(r.foodRef) : undefined;
  return f && f.name === r.name ? foodName(f, lang) : r.name;
};
/** ... in the few words of a receipt */
export const receiptName = (r: Pick<FoodLog, 'name' | 'foodRef'>, lang: 'en' | 'da' = 'en') => {
  const f = r.foodRef ? foodById(r.foodRef) : undefined;
  return f && f.name === r.name ? plainName(f, lang) : r.name;
};
export const portionName = (p: Pick<Food['portions'][number], 'label' | 'labelDa'>, lang: 'en' | 'da' = 'en') => (lang === 'en' ? p.label : p.labelDa ?? p.label);
/** A logged amount's own words ("1 æg ~55 g"), which are saved in Danish, in the language on the screen. */
export const loggedPortion = (r: Pick<FoodLog, 'portion'> & { foodRef?: string }, lang: 'en' | 'da' = 'en') => {
  const p = r.foodRef ? foodById(r.foodRef)?.portions.find((x) => portionName(x, 'da') === r.portion.label) : undefined;
  return p ? portionName(p, lang) : r.portion.label;
};
/** One of a portion as it stands after its number: "1 slice ~45 g" is "× slice", "1 dl ~40 g" is "dl", "5 dumplings" stays whole. */
export const portionUnit = (label: string): string => {
  const one = /^1 (.+?)(?=\s+~?\d|\s*\(|$)/u.exec(label)?.[1];
  return one && /^(?:dl|cl|ml|tbsp|tsp|spsk|tsk)(?!\p{L})/u.test(one) ? one : `× ${one ?? label}`;
};
/** So many of a portion: "1 slice ~45 g", "8 × slice (about 360 g)". It read "8 × 1 slice ~45 g" (OnePlus, 31 Dec). */
export function portionCountText(amount: number, label: string, lang: 'en' | 'da' = 'en', had: Pick<FoodLog, 'grams' | 'ml'> = {}): string {
  if (amount === 1) return label;
  const n = (v: number) => String(Math.round(v * 10) / 10), text = `${n(amount)} ${portionUnit(label)}`;
  const each = label.startsWith('1 ') ? [...label.matchAll(/(\d+(?:[.,]\d+)?) ?(gram|gr|g|ml|cl)(?!\p{L})/giu)].at(-1) : undefined;
  if (!each) return text;
  const unit = /^g/i.test(each[2]) ? 'g' : each[2].toLowerCase(), kept = unit === 'g' ? had.grams : unit === 'ml' ? had.ml : undefined;
  const all = kept ?? amount * Number(each[1].replace(',', '.'));
  return `${text} (${label.includes('~') ? (lang === 'da' ? 'ca. ' : 'about ') : ''}${all < 10 ? n(all) : Math.round(all)} ${unit})`;
}
export function foodById(id: string): Food | undefined {
  byId ??= new Map(allFoods().map((f) => [f.id, f]));
  return byId.get(id);
}

/** A packaged product by its barcode, from the offline pack (leading zeros don't matter: EAN-13 and UPC-A). */
export function foodByBarcode(code: string): Food | undefined {
  const want = code.replace(/\D/g, '').replace(/^0+/, '');
  if (!want) return undefined;
  return allFoods().find((f) => f.barcode && f.barcode.replace(/^0+/, '') === want);
}

/** Where the numbers come from, for the About page (CC BY 4.0 and ODbL both ask for a credit). */
export const FOOD_CREDITS = [
  'DTU Food, The Danish Food Composition Database, version 6.1 (2026), CC BY 4.0, https://doi.org/10.11583/DTU.32312844',
  'Open Food Facts contributors, Open Database License (ODbL), https://openfoodfacts.org',
] as const;
