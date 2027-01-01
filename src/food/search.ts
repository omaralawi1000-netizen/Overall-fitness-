/**
 * Food search, offline and instant. Danish and English, æøå however they're typed or dictated ("aeble", "æble",
 * "koldskaal"), brand + name ("arla skyr"), words glued or apart ("vaniljeskyr" = "skyr vanilje"), one letter off in a
 * longer word ("cheesy" for Cheasy). Ported from old Aven's foodText.ts (scoreFood, searchFoods, queryVariants,
 * searchQuery), with every food's words worked out once in an index instead of on every keystroke.
 *
 * Ranking: how well the words match first; then your own boost (recent and favourite foods, given by the caller); then
 * DTU's foods before products before old approximate ones; a brand you didn't name counts against a product.
 */
import { sfold, tokens, tokensFromSearchFold } from '../engine/parse/words';
import type { Food } from './types';
import { allFoods } from './library';

interface Entry {
  food: Food;
  /** folded name fields, each with its tokens: Danish name, English name, brand + name */
  fields: { fold: string; toks: string[] }[];
  /** everyday words, folded, with tokens */
  words: { fold: string; toks: string[] }[];
  brandToks: string[];
  /** brand + name tokens together */
  allToks: string[];
  /** every field glued with no spaces: "powerkartofler" */
  joined: string[];
  /** " word word word" over everything, for the quick first filter */
  hay: string;
}

const SOURCE_BONUS: Record<Food['source'], number> = { own: 0.04, recipe: 0.04, official: 0.03, product: 0, approx: -0.04 };

const glue = (folded: string) => folded.replace(/[\s.]+/g, '');
function field(s: string) {
  const fold = sfold(s);
  return { fold, toks: tokensFromSearchFold(fold) };
}

function entry(food: Food): Entry {
  const names = [food.name, food.nameEn, food.brand ? `${food.brand} ${food.name}` : undefined].filter((x): x is string => !!x);
  const fields = names.map(field);
  const words = (food.words ?? []).map(field);
  const brandToks = food.brand ? tokens(food.brand) : [];
  const allToks = [...new Set([...fields.flatMap((f) => f.toks), ...words.flatMap((w) => w.toks)])];
  return { food, fields, words, brandToks, allToks, joined: [...fields, ...words].map((f) => glue(f.fold)), hay: ` ${allToks.join(' ')}` };
}

let index: Entry[] | undefined;
/** Builds the index (once). Call early, e.g. when the app starts, so the first keystroke is instant. */
export function warmUp(foods: Food[] = allFoods()): void { index = foods.map(entry); }

/** Same word, or one letter off in a word of 5+ letters. */
export function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** The same word, or its Danish plural or definite form: "bajer"/"bajere", "banan"/"bananer", "æble"/"æbler". */
const DA_ENDINGS = ['e', 'r', 'er', 'en', 'et', 'ne', 'erne'];
export function same(x: string, t: string): boolean {
  if (x === t) return true;
  const [a, b] = x.length < t.length ? [x, t] : [t, x];
  return a.length >= 3 && b.startsWith(a) && DA_ENDINGS.includes(b.slice(a.length)) && b !== 'oster';
}

function fieldScore(f: { fold: string; toks: string[] }, qToks: string[], qFold: string): number {
  if (!f.fold) return 0;
  if (f.fold === qFold) return 1;
  if (qToks.every((t) => f.toks.some((x) => same(x, t)))) {
    // DTU names lead with the food: "Kylling, bryst, rå" is about chicken, "Kråse, kylling, rå" is not
    const lead = same(f.toks[0], qToks[0]) ? 0.04 : 0;
    return 0.86 + lead - Math.min(0.3, (f.toks.length - qToks.length) * 0.04);
  }
  if (f.fold.startsWith(qFold)) return 0.8;
  const hit = qToks.filter((t) => f.toks.some((x) => x.startsWith(t) || (t.length > 3 && t.startsWith(x)) || near(x, t))).length;
  return hit ? (hit / qToks.length) * 0.6 : 0;
}

function score(e: Entry, qToks: string[], qFold: string, qJoin: string): number {
  let best = 0;
  for (const f of e.fields) best = Math.max(best, fieldScore(f, qToks, qFold));
  if (qJoin.length >= 6 && e.joined.includes(qJoin)) best = Math.max(best, 0.97);
  if (e.brandToks.length && qToks.every((t) => e.allToks.some((x) => near(x, t)))) {
    best = Math.max(best, 0.88 - Math.min(0.25, (e.allToks.length - qToks.length) * 0.03));
  }
  for (const w of e.words) {
    const s = fieldScore(w, qToks, qFold);
    best = Math.max(best, s >= 1 ? 0.98 : s * 0.95);
  }
  return best;
}

// ── Preparing what was typed or said ────────────────────────

// Danish packs say "Skyr vanilje" while people say "vaniljeskyr"; a fat percentage ("0% fedt") is written a dozen ways.
const FLAVOURS = 'vanilje|vanilla|jordbær|hindbær|blåbær|skovbær|solbær|kirsebær|brombær|citron|lime|mango|passionsfrugt|passion|pære|æble|banan|kokos|kakao|chokolade|karamel|hasselnød|lakrids|kaffe|fersken|abrikos|rabarber|havtorn|kanel|natur|naturel|græsk';
const HEADS = 'skyr|yoghurt|yogurt|kvark|ymer|a38|ylette';
const GLUED = new RegExp(`^(${FLAVOURS})(${HEADS})$`);
const FILLER = new Set(['med', 'with', 'og', 'and', 'af', 'of', 'en', 'et', 'a', 'an', 'the', 'some', 'lidt', 'noget', 'min', 'mit', 'my']);
/** "Cheasy vaniljeskyr 0% fedt" → "cheasy vanilje skyr" */
export function searchQuery(q: string): string {
  const words = q.toLowerCase()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\b\d+(?:\.\d+)?\s*%\s*(?:fedt|fat|fett|fedtindhold)?/g, ' ')
    .split(/[\s,]+/).filter((w) => w && !FILLER.has(w));
  const out = words.flatMap((w) => { const m = w.match(GLUED); return m ? [m[1], m[2]] : [w]; });
  return (out.join(' ') || q).trim();
}

/** The fat percentage said ("5%", "0,2 % fedt"), if any. */
export function saidFat(q: string): number | undefined {
  const m = q.replace(/(\d),(\d)/g, '$1.$2').match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : undefined;
}
/** Whether a food's name fits a fat percentage: true when one of its "a-b %" or "a %" holds it, false when it names only
 * others, undefined when it names none. */
export function fatFits(name: string, p: number): boolean | undefined {
  const said = [...name.replace(/(\d),(\d)/g, '$1.$2').matchAll(/(\d+(?:\.\d+)?)\s*(?:[-–]\s*(\d+(?:\.\d+)?))?\s*%/g)];
  if (!said.length) return undefined;
  return said.some((m) => { const lo = Number(m[1]), hi = m[2] ? Number(m[2]) : lo; return p >= lo - 0.5 && p <= hi + 0.5; });
}

// One food word in both languages (folded); a query is also tried with its words swapped for the other language.
const FOOD_WORDS: string[][] = [
  ['potato', 'kartoffel', 'kartofler'], ['sweet potato', 'sod kartoffel', 'sode kartofler'], ['chicken', 'kylling'],
  ['rice', 'ris'], ['oats', 'havregryn'], ['oatmeal', 'havregrod'], ['porridge', 'grod'], ['milk', 'maelk'],
  ['egg', 'aeg'], ['cheese', 'ost'], ['cottage cheese', 'hytteost'], ['cream cheese', 'flodeost'], ['bread', 'brod'],
  ['rye bread', 'rugbrod'], ['wholegrain', 'fuldkorn'], ['beef', 'oksekod'], ['minced beef', 'hakket oksekod', 'oksefars', 'ground beef'],
  ['pork', 'svinekod', 'grisekod'], ['salmon', 'laks'], ['tuna', 'tun'], ['cod', 'torsk'], ['shrimp', 'rejer', 'reje'], ['banana', 'banan'],
  ['apple', 'aeble'], ['orange', 'appelsin'], ['pear', 'paere'], ['strawberry', 'jordbaer'], ['blueberry', 'blabaer'],
  ['raspberry', 'hindbaer'], ['grape', 'vindrue'], ['carrot', 'gulerod'], ['cucumber', 'agurk'], ['tomato', 'tomat'],
  ['spinach', 'spinat'], ['bell pepper', 'peberfrugt'], ['pea', 'aert'], ['bean', 'bonne'], ['lentil', 'linse'],
  ['chickpea', 'kikaert'], ['butter', 'smor'], ['oil', 'olie'], ['olive oil', 'olivenolie'], ['sugar', 'sukker'],
  ['flour', 'mel'], ['wheat flour', 'hvedemel'], ['honey', 'honning'], ['jam', 'marmelade', 'syltetoj'],
  ['peanut butter', 'peanutbutter', 'jordnoddesmor'], ['nut', 'nodder'], ['almond', 'mandel', 'mandler'],
  ['walnut', 'valnod', 'valnodder'], ['cream', 'flode'], ['juice', 'saft'], ['water', 'vand'], ['coffee', 'kaffe'],
  ['chocolate', 'chokolade'], ['ice cream', 'flodeis'], ['cake', 'kage'], ['biscuit', 'kiks'], ['sausage', 'polse'],
  ['ham', 'skinke'], ['turkey', 'kalkun'], ['meatball', 'frikadelle', 'frikadeller', 'kodbolle'], ['lettuce', 'salat'],
  ['corn', 'majs'], ['mushroom', 'champignon', 'svampe'], ['protein powder', 'proteinpulver'], ['protein bar', 'proteinbar'],
  ['noodle', 'nudler'], ['boiled', 'kogt', 'kogte'], ['fried', 'stegt', 'stegte'], ['baked', 'bagt', 'bagte'],
  ['smoked', 'roget', 'rogede'], ['skimmed', 'skummet'], ['minced', 'hakket'], ['breast', 'bryst'], ['thigh', 'lar'],
  ['fillet', 'filet'], ['yoghurt', 'yogurt'], ['pancake', 'pandekage'], ['soup', 'suppe'], ['sauce', 'sovs'],
  ['raw', 'ra'], ['beer', 'ol'], ['wine', 'vin'],
];
const STEM = (t: string) => tokens(t)[0] ?? t;
const WORD_GROUP = new Map<string, string[]>();
for (const g of FOOD_WORDS) for (const w of g) { WORD_GROUP.set(w, g); WORD_GROUP.set(STEM(w), g); }
/** The query with its food words swapped for their other forms (Danish ↔ English), at most 3 variants. */
export function queryVariants(q: string): string[] {
  const words = sfold(q).split(' ').filter(Boolean);
  const out = new Set<string>();
  for (let k = 0; k < 3; k++) {
    const v: string[] = [];
    let changed = false;
    for (let i = 0; i < words.length; i++) {
      const two = i + 1 < words.length ? `${words[i]} ${words[i + 1]}` : '';
      const g2 = two ? WORD_GROUP.get(two) : undefined;
      if (g2 && g2[k] && g2[k] !== two) { v.push(g2[k]); changed = true; i++; continue; }
      const w = words[i];
      const g = WORD_GROUP.get(w) ?? WORD_GROUP.get(STEM(w));
      if (g && g[k] && g[k] !== w && g[k] !== STEM(w)) { v.push(g[k]); changed = true; } else v.push(w);
    }
    if (changed) out.add(v.join(' '));
  }
  return [...out];
}

/** The words said are the whole of one of the food's names ("skyr", "cooked rice", "Arla Skyr"), not just a part of one. */
export function isNamed(food: Food, said: string): boolean {
  const { toks, fold } = field(searchQuery(said));
  const e = entry(food);
  return toks.length > 0 && ([...e.fields, ...e.words].some((f) => f.toks.length === toks.length && toks.every((t) => f.toks.some((x) => same(x, t))))
    || (fold.length >= 6 && e.joined.includes(glue(fold))));
}

/**
 * The food he named, not its words the other way round: a database name "Chocolate, milk" is milk chocolate (head word
 * first, what kind after the comma), so "chocolate milk" (a drink: head word last) is never it (Codex round 43). Only
 * names with a comma are read so; a name is turned round when his head word is only a qualifier there and its head word
 * only a qualifier in his words.
 */
export function notTurned(asked: string, f: Food): boolean {
  const said = tokens(asked.replace(/\d+(?:[.,]\d+)?\s*%/g, ' ')).filter((t) => /\p{L}/u.test(t));
  if (said.length < 2) return true;
  const head = said.at(-1)!, rest = said.slice(0, -1);
  return [f.name, f.nameEn ?? ''].every((n) => {
    const [first, ...after] = n.split(',');
    if (!after.length) return true;
    const own = tokens(first), qual = tokens(after.join(' '));
    const its = own.at(-1);
    return !(its && its !== head && !own.includes(head) && qual.includes(head) && rest.includes(its));
  });
}

export interface Hit { food: Food; score: number }
export interface SearchOptions {
  limit?: number;
  /** extra points for a food, e.g. 0.1 for one you logged recently, 0.15 for a favourite */
  boost?: (food: Food) => number;
  /** search these instead of the built-in library */
  foods?: Food[];
  /** search these as well as the library (foods only your log knows: see recent.ts) */
  extra?: Food[];
}

const AMOUNT = String.raw`\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|kg|ml|cl|dl|l|stk|x)`, FIRST = new RegExp(`^(?:${AMOUNT}|\\d+(?!\\s*(?:g|kg|ml|cl|dl|l)$))\\s+(?=\\D)`, 'i'), LAST = new RegExp(`^(.*\\D)\\s+${AMOUNT}$`, 'i');
/** "2 slices of", "en skive", "1 spsk": how much, in what he counts in. "2 glass noodles" is a food. */
const COUNTED = /^(?:\d+(?:[.,]\d+)?|½|half an?|an?|one|two|three|four|en halv|et halvt|en|et|to|tre|fire)\s+(?:(?:big|large|small|store?|små|lille)\s+)?(?:slices?|skiver?|pieces?|stykker?|cups?|kop(?:per)?|glass(?:es)?(?!\s+noodles?)|glas|cans?|dåser?|bottles?|flasker?|bowls?|skåle?|plates?|tallerkene?r?|handfuls?|håndfulde?|scoops?|portions?|portioner|servings?|tbsp|tsp|(?:table|tea)spoons?|spsk|tsk|(?:spise|te)ske(?:er)?)\s+(?:(?:of|af)\s+)?(?=\S)/iu;
/** What was typed without its amount: "200 g skyr", "2 eggs", "2 slices of bread" and "skyr 200 g" look for the food. "7up", "1,5% milk" and a lone "200 g" stay. */
export const withoutAmount = (q: string) => q.trim().replace(COUNTED, '').replace(FIRST, '').replace(LAST, '$1').trim();
/** "skyr 200 g" → "200 g skyr", for every part of a list that is said that way round, and "skyr, 200 g". The rest stays as it is. */
export function amountFirst(text: string): string {
  const turn = (x: string) => x.replace(/^([^\d,]+?)\s+(\d+(?:[.,]\d+)?)\s*(g|gr|gram|grams|ml|cl|dl|l|liter|litres?|liters?)$/iu, '$2 $3 $1');
  const one = /^([^\d,]+),\s*(\d[^,]*)$/u.exec(text.trim()), whole = one && `${one[1]} ${one[2]}`;
  if (whole && turn(whole) !== whole) return turn(whole);
  // the marks between the parts stay: "1,5 dl milk" is one part
  return text.trim().split(/(\s*,(?!\d)\s*|\s*\+\s*|\s+(?:and|og)\s+)/iu).map((x, i) => (i % 2 ? x : turn(x))).join('');
}

/** Foods matching what was typed or said, best first. Empty for an empty query. */
export function searchFoods(raw: string, o: SearchOptions = {}): Hit[] {
  const q = searchQuery(raw);
  const fat = saidFat(raw);
  const forms = [q, ...queryVariants(q)].map((s) => {
    const { fold, toks } = field(s);
    return { toks, fold, join: glue(fold) };
  }).filter((f) => f.toks.length);
  if (!forms.length) return [];
  const base = o.foods ? o.foods.map(entry) : (index ??= allFoods().map(entry));
  const entries = o.extra?.length ? [...base, ...o.extra.map(entry)] : base;
  // the quick filter: some word of the query starts a word of the food (or the glued query is inside a glued name)
  const starts = [...new Set(forms.flatMap((f) => f.toks.map((t) => ` ${t.slice(0, Math.min(3, t.length))}`)))];
  const out: Hit[] = [];
  for (const e of entries) {
    if (!starts.some((s) => e.hay.includes(s)) && !forms.some((f) => f.join.length >= 5 && e.joined.some((j) => j.includes(f.join)))) continue;
    let s = 0;
    forms.forEach((f, i) => { s = Math.max(s, score(e, f.toks, f.fold, f.join) - (i ? 0.02 : 0)); });
    if (s < 0.3) continue;
    // a brand nobody asked for counts against a product: a plain "skyr" means skyr, not one maker's
    if (e.brandToks.length && !e.brandToks.some((b) => forms[0].toks.some((t) => near(b, t)))) s -= 0.08;
    // a fat percentage said picks between "5-10 %" and "15-20 %" mince
    const fits = fat === undefined ? undefined : fatFits(e.food.name, fat);
    if (fits !== undefined) s += fits ? 0.06 : -0.3;
    out.push({ food: e.food, score: s + SOURCE_BONUS[e.food.source] + (o.boost?.(e.food) ?? 0) });
  }
  out.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length);
  return out.slice(0, o.limit ?? 30);
}
