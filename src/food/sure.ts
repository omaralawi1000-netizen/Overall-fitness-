/**
 * Food said to the Coach is logged at once, with no list to pick from first (the food page shows one). So this is stricter
 * than `readFood`: the words must be the whole name of a food, not a part of one ("fish" is not fish with remoulade),
 * and the food must be the one people mean by them. What you log yourself settles the rest. Anything else is asked about.
 */
import type { AnyRecord } from '../engine/model';
import { alike, cookedOf, rawLike } from './cooked';
import { itemFoods } from './items';
import { foodById } from './library';
import { differs, measure, pickOf, readFood, type FoodPick, type Reading } from './log';
import type { FoodRow } from '../engine/parse/food';
import { NUMBER_WORDS, tokens } from '../engine/parse/words';
import { boostFromLog, logOnlyFoods, type Usual, usualFoods } from './recent';
import { fatFits, isNamed, notTurned, saidFat } from './search';
import type { Food } from './types';

/** Words that are one food in the library and as often another at the table: porridge or dry oats, crisps or chips, any
 * pizza, any part of the ox. A plain "chicken" or "rice" is not here: those were cooked (`asEaten`). */
const TWO_FOODS = /^(?:oatmeal|havregrød|porridge|grød|chips|pizza|burger|kebab|durum|shawarma|sushi|sandwich|toast|kage|cake|suppe|soup|salat|salad|juice|ost|cheese|vin|wine|sodavand|soda|colas?|cokes?|pepsis?|energidrik|energy drink|protein ?bar|protein ?shake|monster|red bull|brød|bread|bønner|beans|pølse|sausage|fløde|cream|nuts|nødder|sovs|sauce|kylling i karry|beef|oksekød|pork|svinekød|fish|fisk|meat|kød)$/iu;
/** Fruit, vegetables, nuts, eggs and seeds are eaten raw; raw meat, fish, rice, pasta and lentils are cooked first. */
const COOKED_FIRST = /fisk|kød|and og gås|kylling|kalkun|fuglevildt|skaldyr|bløddyr|indmad|korn og gryn|pastaprodukter|tørrede bælgplanter/iu;
const RAW = /(?:^|[\s,])(?:rå|råt|raw|tørrede?|dry|uncooked)(?=$|[\s,])/iu;
const SAYS_RAW = /(?<!\p{L})(?:rå|råt|raw|tør|tørre|tørret|dry|uncooked|ukogte?)(?!\p{L})/iu;
/** the numbers of the raw thing, said without "raw": nobody eats 200 g of dry rice */
export const saidCooked = (f: Food, said: string) => uncooked(f) && !SAYS_RAW.test(said);
const uncooked = (f: Food) => RAW.test(f.name) && (f.group ? COOKED_FIRST.test(f.group) : f.state === 'raw');
/** "1 egg ~55 g" is one of the "eggs" said, and so is a can or a cup; "1 dl" or "1 pack" is not. */
function countsAs(label: string, said: string): boolean {
  const thing = /^1\s+(\D+?)\s*(?:~|\d|\(|$)/u.exec(label)?.[1];
  if (!thing) return false;
  return /^(?:can(?! drained)|bottle|cup)\b/iu.test(thing) || isNamed({ id: '', name: said, source: 'own', basis: 'g', per100: {}, portions: [] }, thing)
    || isNamed({ id: '', name: said.split(/\s+/).at(-1)!, source: 'own', basis: 'g', per100: {}, portions: [] }, thing);
}
/** Logged this often, a food is what you mean by the word. */
const USUAL = 3;

/** "Ris, polerede, kogte" is a kind of "ris"; "Kylling i karry" is a dish with chicken in it. */
export const isKindOf = (food: Food, said: string) => isNamed(food, said) || (food.name.includes(',') && isNamed({ ...food, name: food.name.split(',')[0], nameEn: food.nameEn?.split(',')[0], brand: undefined, words: [] }, said));

/** Who gets to decide what the word means: what you log, then the app's own everyday words, then a plain name. A shop's
 * product only when you said its brand: "strawberries" is not the yoghurt someone named that. */
function rank(f: Food, said: string, times: Map<string, number>): number {
  if (f.source === 'own' || f.source === 'recipe' || (times.get(f.id) ?? 0) >= USUAL) return 0;
  if (f.source === 'product') return f.brand && isNamed({ ...f, name: f.brand, nameEn: undefined, brand: undefined, words: [] }, said.split(/\s+/).slice(0, f.brand.split(/\s+/).length).join(' ')) ? 1 : 9;
  return f.source === 'official' && isNamed({ ...f, name: '', nameEn: undefined }, said) ? 1 : 2;
}

/** "2 skyr" is not two decilitres of it: a bare count needs the food itself as the portion ("1 egg"), or a can or a cup. */
export function bareCount({ row, qty }: FoodPick, food: Food): boolean {
  if (row.dim !== 'count' || row.countWord || qty?.unit !== 'portion') return false;
  const x = food.portions.find((q) => q.id === qty.portionId);
  return !!x && !countsAs(x.label, row.query) && !countsAs(x.labelDa ?? '', row.query);
}

/** One tortilla can be 40 g and another 80: the same numbers per 100 g, and not the same food on the plate. */
export function sameSize(row: FoodRow, a: Food, b: Food): boolean {
  if (row.dim !== 'count') return true;
  const [x, y] = [a, b].map((f) => { const q = pickOf(row, f, []).qty; return q ? measure(f, q)?.basisAmount : undefined; });
  return x === undefined || y === undefined || Math.abs(x - y) <= 0.25 * Math.max(x, y);
}

/** Two foods of your own can share a name and the calories and still not be the same food. */
const otherProtein = (a: Food, b: Food) => Math.abs((a.per100.protein ?? 0) - (b.per100.protein ?? 0)) > 5;

/** "200 g rice" without "raw" is rice on a plate, when all that is in doubt is raw or cooked. */
function asEaten(said: string, best: Food[]): Food | undefined {
  if (SAYS_RAW.test(said) || TWO_FOODS.test(said.trim()) || !best.every((f) => uncooked(f) || f.state === 'cooked')) return;
  const cooked = best.filter(uncooked).map((f) => cookedOf(f.id)).find(Boolean), fat = saidFat(said);
  return cooked && (fat === undefined || fatFits(cooked.name, fat) !== false) ? cooked : undefined;
}

function surely(p: FoodPick, times: Map<string, number>): FoodPick {
  if (p.problem === 'notFound') return p;
  const said = p.row.query;
  // "another one", "I had one": a count of something said before, never the drink called ONE (OnePlus, 28 Dec). "A can of ONE" is
  if (p.row.dim === 'count' && !p.row.countWord && NUMBER_WORDS[said.trim().toLowerCase().replace(/s$/u, '')] !== undefined) return { row: p.row, estimated: false, alternatives: [], problem: 'notFound' };
  const all = [...(p.food ? [p.food] : []), ...p.alternatives];
  const ask = (): FoodPick => ({ row: p.row, estimated: false, alternatives: all, problem: 'unsure' });
  const ranked = all.filter((f) => notTurned(said, f)).filter((f) => isNamed(f, said) || ((times.get(f.id) ?? 0) >= USUAL && isKindOf(f, said))).map((f) => ({ f, r: rank(f, said, times) }));
  const top = Math.min(9, ...ranked.map((x) => x.r));
  const best = ranked.filter((x) => x.r === top).map((x) => x.f);
  const eaten = top && top < 9 ? asEaten(said, best) : undefined;
  if (eaten) return pickOf(p.row, eaten, all.filter((f) => f.id !== eaten.id));
  const food = best[0];
  if (!food || top === 9 || best.some((f) => differs(f, food) || otherProtein(f, food) || !sameSize(p.row, f, food))) return ask();
  if (top && (TWO_FOODS.test(said.trim()) || (uncooked(food) && !SAYS_RAW.test(said)) || (/\smed\s/iu.test(food.name) && !/\s(?:med|with)\s/iu.test(said)))) return ask();
  const pick = pickOf(p.row, food, all.filter((f) => f !== food));
  // "200 skyr" is grams: nobody eats two hundred of them
  if (bareCount(pick, food) && p.row.amount >= 30) return pickOf({ ...p.row, dim: 'g' }, food, pick.alternatives);
  return bareCount(pick, food) ? { row: p.row, food, estimated: false, alternatives: pick.alternatives, problem: 'needsGrams' } : pick;
}

/** Their own word for the same thing: whoever logs "Skyr natural" every day gets that one for "skyr", not the app's own skyr
 * beside it. Only when the numbers are as good as the same, so it is never another food. */
function asTheirs(p: FoodPick, usual: Usual[]): FoodPick {
  const { food } = p, said = tokens(p.row.query);
  if (!food || p.problem || p.row.dim === 'count' || !said.length) return p;
  // the one logged most times of all, twice is enough. Not the one used most lately: nine of the app's own skyr, logged by the Coach in
  // two days, won over thirty-six of theirs (OnePlus, 27 Dec, twice)
  const own = usual.filter((u) => (u.food.id === food.id ? u.times >= USUAL : u.times > 1 && alike(u.food, food) && said.every((w) => tokens(u.food.name).includes(w)))).sort((a, b) => b.times - a.times)[0];
  return own && own.food.id !== food.id ? pickOf(p.row, own.food, [food, ...p.alternatives]) : p;
}

/** "200 g chicken raw": the plain chicken, as it was before it was cooked. */
function asRaw(p: FoodPick, sure: (p: FoodPick) => FoodPick): FoodPick | undefined {
  const plain = p.row.query.replace(/[\s,]*(?<!\p{L})(?:raw|uncooked|dry|rå|råt|ukogte?|tørre|tør)(?!\p{L})[\s,]*/iu, ' ').trim();
  if (!plain || plain === p.row.query) return;
  const { food, problem } = sure({ ...p, row: { ...p.row, query: plain }, alternatives: readFood(`I ate 100 g ${plain}`).picks.flatMap((x) => [...(x.food ? [x.food] : []), ...x.alternatives]) }), raw = food && !problem ? rawLike(food) : undefined;
  return raw && pickOf(p.row, raw, p.alternatives.filter((f) => f.id !== raw.id));
}

/** What was said, with a food only where there is no real doubt which one. */
export function readSurely(text: string, records: AnyRecord[], now: number): Reading {
  const usual = usualFoods(records, now);
  const r = readFood(text, { boost: boostFromLog(usual), extra: foodsBeside(records, now) });
  const times = new Map(usual.map((u) => [u.food.id, u.times]));
  const sure = (p: FoodPick) => asTheirs(surely(p, times), usual);
  return { ...r, picks: r.picks.map((p) => sure(p)).map((p) => (p.problem === 'unsure' ? asRaw(p, sure) ?? p : p)) };
}

/** A food by its id, wherever it comes from. */
export const foodAnywhere = (id: string, records: AnyRecord[], now: number): Food | undefined => foodsBeside(records, now).find((f) => f.id === id) ?? foodById(id);

/** Foods outside the library: your own foods and recipes, and those only your log knows. */
const foodsBeside = (records: AnyRecord[], now: number): Food[] => {
  const own = itemFoods(records), ids = new Set(own.map((f) => f.id));
  return [...own, ...logOnlyFoods(usualFoods(records, now)).filter((f) => !ids.has(f.id))];
};
