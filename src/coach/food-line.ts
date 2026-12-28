/**
 * An everyday food line taken apart, on a phone without a key: "two slices of rye bread with ham", "smashed avocado on toast",
 * "small bag of peanuts" (OnePlus, 27 Dec: these ended in the form for a key). The readers under src/food want a food by its
 * whole name; here each piece is tried as it was said, then without its size, its bag or how it was made. What has an amount is
 * logged, and the rest is asked about, one short question at a time.
 */
import type { AnyRecord } from '../engine/model';
import { placeholderPortion, splitSegments, type FoodRow, type Quantity } from '../engine/parse/food';
import { tokens } from '../engine/parse/words';
import { allFoods, foodById } from '../food/library';
import { measure, pickOf, type FoodPick } from '../food/log';
import { near, same } from '../food/search';
import { bareCount, isKindOf, readSurely } from '../food/sure';
import type { Food } from '../food/types';

export type Unclear = { ask: 'which' | 'grams'; row: FoodRow; foods: Food[] } | { ask: 'unknown'; row: FoodRow } | { ask: 'rest'; words: string[] } | { ask: 'kilos'; kg: number } | { ask: 'weight' } | { ask: 'range' };

const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])', NUM = '(?:\\d+(?:[.,]\\d+)?|an?|en|et|one|two|three|four|five|six|to|tre|fire|fem|seks|half an?|half|en halv|et halvt)';
const SIZE = '(?:(?:nice|really|very|rigtig|ret)\\s+)?(?:big|small|large|little|huge|tiny|medium(?:[- ]sized)?|stort?|store|lille|små|kæmpe|mellemstort?)';
/** what food comes in, with nothing said about how much that is */
const HOLDS = '(?:bag|packet|pack|box|plate|plateful|pot|tub|jar|bowl|portion|serving|bunch|pile|load|pose|pakke|æske|tallerken|skål|bæger|bunke|klat)(?:e?s|er|ner|e|r)?';
/** a count that goes without its number: "glass of milk" is one */
const ONE = new RegExp(`^(?=(?:slice|glass|cup|can|bottle|handful|piece|scoop|bowl|skive|glas|kop|dåse|flaske|håndfuld|stykke|skål)${W1})`, 'iu');
const SIZED = new RegExp(`^(${NUM}\\s+)?${SIZE}\\s+(?=\\p{L})`, 'iu'), HELD = new RegExp(`^(?:${NUM}\\s+)?(?:${SIZE}\\s+)?${HOLDS}\\s+(?:of\\s+|med\\s+|with\\s+)?(?=\\p{L})`, 'iu');
const BIT = /^(?:(?:just|kun|bare)\s+)?(?:an?\s+(?:bit|little|splash|drizzle|dash|touch|layer)(?:\s+of)?|some|the|my|noget|lidt|en smule|et skvæt|et lag|min|mit)\s+(?=\p{L})/iu;
/** how it was made, which changes nothing about what it is. Only left out when the food isn't known with it: "scrambled eggs" is one */
const MADE = new RegExp(`${W0}(?:smashed|mashed|sliced|chopped|toasted|fresh|homemade|home-made|leftover|warm|cold|hot|plain|grated|melted|scrambled|fried|boiled|smadret|moset|skåret|ristede?|friske?|frisk|hjemmelavede?t?|varme?|kolde?|revet|smeltet|kogte?|stegte?)\\s+(?=\\p{L})`, 'giu');
const TOAST = new RegExp(`^(?:(${NUM})\\s+)?(?:(?:slices?|pieces?|skiver?|stykker?)\\s+(?:of\\s+)?)?(?:(?:white|brown|ristet|wholegrain|wholemeal)\\s+)?(?:toasts?|ristet brød)$`, 'iu');
/** "en toast" is a toasted sandwich as often as bread: only slices of it are the bread */
const TOAST_SLICES = /slice|piece|skive|stykke/iu;
const BREAD = /(?<!\p{L})(?:toast|bread|brød|rugbrød|rye|bun|bolle|bagel|crispbread|knækbrød|baguette)$/iu;

const JOINED = /\s(?:with|med|on|på)\s/iu;
/** "pasta with tomato sauce" is no jar of "Tomato pasta sauce", though every word stands in its name */
export const onTop = (f: Food, said: string) => { const name = f.nameEn ?? f.name; return JOINED.test(said) && !JOINED.test(name) && /(?:sauce|sovs|dressing|pesto)(?=$|,)/iu.test(name) && !/^pasta pesto/iu.test(name); };
/** The kinds of what was said, and else those with all of its words in the name, also with a letter wrong: "Burrito, chicken" for
 * "burrito", never "Brioche Burgerboller". */
export function kindsOf(foods: Food[], said: string): Food[] {
  const kinds = foods.filter((f) => isKindOf(f, said) && !onTop(f, said)), q = tokens(said);
  if (kinds.length || !q.length || JOINED.test(said)) return kinds;
  return foods.filter((f) => { const own = tokens(`${f.name} ${f.nameEn ?? ''} ${f.brand ?? ''} ${(f.words ?? []).join(' ')}`); return q.every((w) => own.some((x) => same(x, w) || near(x, w) || (w.length > 3 && x.startsWith(w)))); });
}

/** A food said without an amount: its name, all of it, and which one it is or can be. */
export function named1(said: string, records: AnyRecord[], now: number, loose?: boolean): Unclear | undefined {
  const query = said.replace(BIT, '').replace(SIZED, '').replace(HELD, '').trim();
  if (!query || /\d/u.test(query)) return;
  const { picks, unread } = readSurely(`I ate 1 ${query}`, records, now), p = picks[0];
  if (unread.length || picks.length !== 1 || p.problem === 'notFound') return;
  if (p.food && isKindOf(p.food, p.row.query) && !onTop(p.food, p.row.query)) return { ask: 'grams', row: p.row, foods: [p.food] };
  // "monster energy", "tuna can": every word stands in the name, only not as the whole of it. One word is too thin, unless it came in a bag
  const all = kindsOf(p.alternatives, p.row.query), foods = loose && (tokens(p.row.query).length > 1 || HELD.test(said)) ? all : all.filter((f) => isKindOf(f, p.row.query) && !onTop(f, p.row.query));
  return foods.length ? { ask: 'which', row: p.row, foods } : undefined;
}

/** The words of the foods that are no shop's product. */
let everyday: Set<string> | undefined;
/** A shop's product with a name made of everyday words: a protein bar called "Cinnamon Bun" is not what a cinnamon bun is (OnePlus,
 * 28 Dec), and "Snickers" is nothing else. The first is asked about. */
const madeOfWords = (f: Food) => {
  if (f.source !== 'product') return false;
  everyday ??= new Set(allFoods().flatMap((x) => (x.source === 'product' ? [] : tokens(`${x.name} ${x.nameEn ?? ''} ${(x.words ?? []).join(' ')}`))));
  return tokens(f.name).every((w) => everyday!.has(w));
};

/** a measure or a part of something, never the whole thing: "a yoghurt" is no decilitre of it */
const MEASURE = /^(?:on )?1 (?:dl|cl|tbsp|tsp|spsk|tsk|scoop|slice|skive|handful|håndfuld|dash|piece|stk)(?!\p{L})/iu;
/**
 * A count the food has no weight for, made whole (OnePlus, 28 Dec). "two slices" of their own rye bread are as heavy as slices of the
 * app's rye bread, and "a latte" is a usual one: `size` then says so, and a bare "250 ml" right after changes it.
 */
export function sized(p: FoodPick, now: number): FoodPick & { size?: true } {
  // the app has one food by just that name: that is the one, with nothing to choose between
  const kinds = p.problem === 'unsure' ? kindsOf(p.alternatives, p.row.query) : [], words = tokens(p.row.query).join(' ');
  if (kinds.length === 1 && !madeOfWords(kinds[0]) && [kinds[0].name, kinds[0].nameEn ?? ''].some((x) => tokens(x).join(' ') === words)) {
    const it = pickOf(p.row, kinds[0], p.alternatives.filter((f) => f !== kinds[0]));
    p = bareCount(it, kinds[0]) ? { ...it, qty: undefined, problem: 'needsGrams' } : it;
  }
  const { food, row } = p;
  if (p.problem !== 'needsGrams' || !food || row.dim !== 'count' || !(row.amount > 0 && row.amount <= 12)) return p;
  const done = (qty: Quantity): FoodPick => ({ row, food, qty, estimated: true, alternatives: p.alternatives });
  if (!foodById(food.id)) {
    const like = readSurely(`I ate ${row.raw}`, [], now).picks[0], much = like?.food && like.qty && !like.problem && like.food.basis === food.basis ? measure(like.food, like.qty) : undefined;
    if (much) return done({ amount: Math.round(much.basisAmount), unit: food.basis });
  }
  const one = row.countWord ? undefined : onePortion(food, 'en');
  // two scrambled eggs are not two portions of them
  return one && !MEASURE.test(one.words) && (row.amount <= 1 || !/^1 (?:portion|serving|plate|bowl)/iu.test(one.words)) ? { ...done({ amount: row.amount, unit: 'portion', portionId: one.id }), size: true } : p;
}

/** "a big latte", "a small one": the food's own large or small, else a good deal more or less than a normal one */
export function asBig(said: string, f: Food, normal: number | undefined): Quantity | undefined {
  const how = /(?<!\p{L})(?:(big|large|huge|stort?|store|kæmpe)|(small|little|tiny|lille|små)|medium|mellem(?:stort?)?)(?!\p{L})/iu.exec(said);
  if (!how) return;
  const own = f.portions.find((p) => (how[1] ? /large|big|stor/iu : how[2] ? /small|lille/iu : /medium|mellem/iu).test(`${p.label} ${p.labelDa ?? ''}`));
  return own ? { amount: 1, unit: 'portion', portionId: own.id } : normal ? { amount: Math.round(normal * (how[1] ? 1.4 : how[2] ? 0.7 : 1)), unit: f.basis } : undefined;
}

type Found = { pick: FoodPick } | { unclear: Unclear };
function readPiece(piece: string, records: AnyRecord[], now: number): Found | undefined {
  const toast = TOAST.exec(piece), said = toast && !(toast[1] && !TOAST_SLICES.test(piece)) ? (TOAST_SLICES.test(piece) ? `${toast[1] ?? 1} slices of toast bread` : 'toast bread') : piece.replace(BIT, '').replace(ONE, '1 ');
  const plain = said.replace(SIZED, '$1'), bare = said.replace(HELD, ''), tries = [...new Set([said, plain, bare].flatMap((x) => [x, x.replace(MADE, '')]))];
  const found = tries.flatMap((x): Found[] => {
    const { picks, unread } = readSurely(`I ate ${x}`, records, now), guess: ReturnType<typeof sized> | undefined = picks[0] && sized(picks[0], now), big = guess?.size && asBig(piece, guess.food!, onePortion(guess.food!, 'en')?.amount), { size: _size, ...told } = guess ?? {}, p = big ? { ...told as FoodPick, qty: { ...big, amount: big.amount * guess.row.amount } } : guess;
    if (unread.length || picks.length !== 1) { const some = named1(x, records, now, true); return some ? [{ unclear: some }] : []; }
    if (!p.problem && p.food) return onTop(p.food, p.row.query) ? [] : [{ pick: p }];
    if (p.problem === 'needsGrams' && p.food && !onTop(p.food, p.row.query)) return [{ unclear: { ask: 'grams', row: p.row, foods: [p.food] } }];
    const kinds = kindsOf(p.alternatives, p.row.query);
    return kinds.length ? [{ unclear: { ask: 'which', row: p.row, foods: kinds } }] : [];
  });
  return found.find((f) => 'pick' in f) ?? found.find((f) => 'unclear' in f && f.unclear.ask === 'grams') ?? found[0];
}

/** The line in pieces: what is clear, what has a question left, and the words that are no food the app knows. */
export function foodPieces(text: string, records: AnyRecord[], now: number): { picks: FoodPick[]; missing: Unclear[]; unread: string[] } {
  const out = { picks: [] as FoodPick[], missing: [] as Unclear[], unread: [] as string[] };
  const add = (f: Found) => { if ('pick' in f) out.picks.push(f.pick); else out.missing.push(f.unclear); };
  for (const part of splitSegments(text)) {
    const whole = readPiece(part, records, now), apart = whole && 'pick' in whole ? undefined : split(part, records, now);
    // "two slices of rye bread with liver pâté" is a dish of its own with no amount, and two slices with something on them that is all clear
    if (whole && (!apart || !apart.found.every((f) => 'pick' in f) || apart.unread.length || apart.found.length < 2)) { add(whole); continue; }
    apart!.found.forEach(add);
    out.unread.push(...apart!.unread);
  }
  return out;
}
function split(part: string, records: AnyRecord[], now: number): { found: Found[]; unread: string[] } {
  const out = { found: [] as Found[], unread: [] as string[] };
  // "ham on rye bread" is one slice of it; "with butter" goes on as many slices as there are
  const pieces = part.replace(new RegExp(`\\s(?:on|på)\\s(?=(?!${NUM}\\s)(?:\\p{L}+\\s)*\\p{L}+$)`, 'iu'), (m, at: number) => (BREAD.test(part) ? ' with 1 slice of ' : at ? ' with ' : m)).split(/\s(?:with|med|on|på|plus|topped with|in)\s+/iu).map((x) => x.replace(/^(?:topped|toppet)$/iu, '').trim()).filter(Boolean);
  let slices = 0;
  for (const x of pieces) {
    const spread = slices && !/^\d/u.test(x) ? readSurely(`I ate ${slices} slices of ${x.replace(BIT, '')}`, records, now).picks[0] : undefined, on = spread?.qty?.unit === 'portion' && spread.food?.portions.find((q) => q.id === (spread.qty as { portionId: string }).portionId);
    const f: Found | undefined = on && /^(?:on|på|til) /iu.test(on.label) ? { pick: spread! } : pieces.length > 1 ? readPiece(x, records, now) : undefined;
    if (!f) { out.unread.push(x); continue; }
    out.found.push(f);
    if ('pick' in f && f.pick.row.countWord === 'slice') slices = f.pick.row.amount;
  }
  return out;
}

/** One normal portion, for the question about how much: "1 slice is about 45 g". A grape is none, and nor is a whole cucumber. */
export function onePortion(f: Food, lang: 'en' | 'da'): { id: string; amount: number; words: string } | undefined {
  const veg = /grønt|grøntsag/iu.test(f.group ?? '') ? 200 : Infinity, p = f.portions.find((x) => x.amount >= 10 && x.amount <= veg && /^(?:on )?1 \p{L}/iu.test(x.label) && !placeholderPortion(x, f.basis));
  if (!p) return;
  const label = ((lang === 'da' ? p.labelDa ?? p.label.replace(/ pieces?(?!\p{L})/u, ' stk.') : undefined) ?? p.label).replace(/\s*[~(]?\s*\d+(?:[.,]\d+)?\s*(?:g|ml|cl)\)?\s*$/iu, ''), ml = f.basis === 'g' ? /(\d+)\s*(ml|cl)(?!\p{L})/iu.exec(p.label) : null, much = ml ? `${Number(ml[1]) * (ml[2].toLowerCase() === 'cl' ? 10 : 1)} ml` : `${Math.round(p.amount)} ${f.basis}`;
  if (lang === 'da' && !p.labelDa && !/ stk\./u.test(label)) return { id: p.id, amount: p.amount, words: `En almindelig portion er omkring ${much}.` };
  return { id: p.id, amount: p.amount, words: /^\d/u.test(label) ? (lang === 'da' ? `${label} er omkring ${much}.` : `${label} is about ${much}.`) : `${label[0].toUpperCase()}${label.slice(1)}: ${lang === 'da' ? 'omkring' : 'about'} ${much}.` };
}

/** "a glass of milk" for "glass of milk" */
export const oneOf = (text: string) => text.replace(ONE, '1 ');
/** What a bag, a plate or some slices were full of, for a food the app doesn't know: "skittles" out of "bag of skittles". */
export const heldFood = (text: string): string | undefined => { const t = oneOf(text), m = HELD.exec(t) ?? new RegExp(`^${NUM}\\s+(?:${SIZE}\\s+)?(?:slices?|glass(?:es)?|cans?|cups?|handfuls?|scoops?|skiver?|glas|dåser?|kopper?|håndfulde?)\\s+(?:of\\s+)?(?=\\p{L})`, 'iu').exec(t); return m ? t.slice(m[0].length).replace(/[.!\s]+$/u, '') : undefined; };
