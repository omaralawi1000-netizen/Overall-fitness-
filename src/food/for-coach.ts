/**
 * The Coach's food lookup (src/coach/food-lookup.ts): the offline database first (DTU's Danish foods and Danish products),
 * then Open Food Facts online, nothing when neither has the food (then the Coach may search the web). Loaded by the page
 * only when a food question comes, since the database is large.
 */
import type { FoodFact } from '../coach/food-lookup';
import { fatFits, saidFat, searchFoods } from './search';
import { searchOnline } from './online';
import type { Food } from './types';
import { sfold, tokens } from '../engine/parse/words';

const FROM: Record<Food['source'], string> = { official: 'DTU food database', product: 'Open Food Facts, offline pack', approx: 'typical values, an estimate', own: 'his own food', recipe: 'his own recipe' };

const fact = (f: Food, from: string): FoodFact => ({
  name: f.name, ...(f.brand ? { brand: f.brand.replace(/^[a-z]{2}:/, '') } : {}), from, basis: f.basis,
  per100: { kcal: f.per100.kcal, protein: f.per100.protein, fat: f.per100.fat, carbs: f.per100.carbs, sugar: f.per100.sugar, fibre: f.per100.fibre },
  ...(f.portions.length ? { servings: f.portions.slice(0, 3).map((x) => ({ label: x.label, amount: x.amount, verified: x.verified })) } : {}),
});

/** words that don't change a food's figures, so a match may leave them out */
const PLAIN = /^(?:naturel|natural|plain|original|classic|almindelig|alm)$/i;

/** a confident offline match scores 0.8 or more (an exact brand + name is 1); typical values only when nothing better */
const SURE = 0.8;

function offline(name: string, fits: (f: Food) => boolean = () => true) {
  // a candidate that isn't the food he named is out before the best is chosen, so a right one below it still counts
  const hits = searchFoods(name, { limit: 12 }).filter((h) => h.score >= SURE && h.food.per100.kcal !== undefined && fits(h.food));
  const real = hits.filter((h) => h.food.source !== 'approx');
  return (real.length ? real : hits).filter((h, _i, all) => h.score >= all[0].score - 0.1).slice(0, 4);
}

/**
 * A fat percentage he named must fit the food (Codex, PR #176): "milk 0.5%" is never letmælk with 1.6 g fat, "Greek
 * yogurt 0%" never a 10 % one. A percentage in the food's name decides; else its fat per 100 g must be near it. Only for
 * fat-like percentages (30 or less, or with "fat"/"fedt"); any other one ("Lindt 70%", cocoa) must be in the name.
 */
function fatSaid(asked: string): number | undefined {
  const p = saidFat(asked);
  return p === undefined || (p > 30 && !/fat|fedt/i.test(asked)) ? undefined : p;
}
function fatOk(asked: string, f: Food): boolean {
  const p = fatSaid(asked);
  // any other percentage ("chocolate 85%", cocoa) names the product: the food's name must carry it, never a milk
  // chocolate's figures for it (Codex round 33)
  if (p === undefined) { const q = saidFat(asked); return q === undefined || fatFits(f.name, q) === true; }
  const named = fatFits(f.name, p);
  if (named !== undefined) return named;
  const g = f.per100.fat;
  return g !== undefined && Math.abs(g - p) <= 0.5 + p * 0.15;
}

/**
 * Words that make a food a different kind of food: "sugar free chocolate" is never "Chokoladeis, sukkerfri" (chocolate
 * ice cream), "chocolate" never a chocolate drink (Codex, PR #176). A sure offline match carrying one he didn't say is
 * dropped, so the lookup goes on (online, then the web). English words, Danish words, and Danish compounds that end in
 * the Danish word ("chokoladeis", "proteinbar").
 */
const KINDS: [string[], string[]][] = [
  [['ice'], ['is', 'iskrem', 'flodeis']], [['drink', 'beverage'], ['drik', 'drikke']], [['juice'], ['juice', 'saft']],
  [['sauce'], ['sovs', 'sauce']], [['cake'], ['kage']], [['cookie', 'biscuit'], ['kiks', 'smakage']], [['bar'], ['bar']],
  [['spread'], ['smorepalaeg']], [['pudding'], ['budding']], [['powder'], ['pulver']], [['soup'], ['suppe']],
  [['shake', 'smoothie'], ['shake', 'smoothie']], [['cereal'], ['morgenmad']],
];
const wordsOf = (s: string) => sfold(s).split(' ').filter(Boolean);
function hasKind(ws: string[], [en, da]: [string[], string[]]): boolean {
  return ws.some((w) => en.some((e) => w === e || w === `${e}s`)
    || da.some((d) => w === d || (w.length >= d.length + 4 && w.endsWith(d))));
}
/** a drink by its own name: "tea" asks for the ready-to-drink tea, never the dried leaves (Codex round 81) */
const DRINKS = /^(?:teas?|te|coffees?|kaffe|cocoa|kakao|cola|sodas?|sodavand|lemonade|limonade|saftevand|milks?|maelk|kefir|beers?|ol|wines?|vin|waters?|vand|espresso|latte|cappuccino|kombucha)$/u;
function sameKind(asked: string, f: Food): boolean {
  const said = wordsOf(asked);
  const has = wordsOf(`${f.name} ${f.nameEn ?? ''}`);
  return KINDS.every((k) => !hasKind(has, k) || hasKind(said, k) || (k === KINDS[1] && said.some((w) => DRINKS.test(w))));
}
/**
 * The food he named, not its words the other way round: a database name "Chocolate, milk" is milk chocolate (head word
 * first, what kind after the comma), so "chocolate milk" (a drink: head word last) is never it (Codex round 43). Only
 * names with a comma are read so; a name is turned round when his head word is only a qualifier there and its head word
 * only a qualifier in his words.
 */
function notTurned(asked: string, f: Food): boolean {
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

/** a name that joins two things ("salt and vinegar chips", "oats and milk"): a match must join them too, so two foods
 *  are never one "oat milk" (Codex round 56) */
const JOINED = /(?<![\p{L}])(?:and|og|with|med)(?![\p{L}])|[&+]/iu;
const keepsJoin = (name: string, f: Food) => !JOINED.test(name) || JOINED.test(`${f.name} ${f.nameEn ?? ''}`);

export async function lookupFoods(name: string, o: { fetch?: typeof fetch; timeoutMs?: number; offlineOnly?: boolean } = {}): Promise<FoodFact[]> {
  // "Arla Skyr naturel" finds nothing sure but "Arla Skyr" does: drop a last word at a time, keeping two. A dropped word
  // must be plain ("naturel") or in the food found: "peanut butter powdered" is never plain peanut butter, it goes online
  // (Codex, PR #176)
  const words = name.split(' ');
  for (let k = words.length; k >= Math.min(2, words.length); k--) {
    const dropped = words.slice(k).flatMap((w) => tokens(w));
    const pick = offline(words.slice(0, k).join(' '), (f) => fatOk(name, f) && sameKind(name, f) && notTurned(name, f) && keepsJoin(name, f)).filter((h) => {
      const have = tokens(`${h.food.brand ?? ''} ${h.food.name} ${h.food.nameEn ?? ''}`);
      return dropped.every((t) => PLAIN.test(t) || have.some((x) => x.startsWith(t) || (x.length >= 4 && t.startsWith(x))));
    });
    if (pick.length) return pick.map((h) => fact(h.food, FROM[h.food.source]));
    if (dropped.length && offline(words.slice(0, k).join(' ')).length) break;
  }
  if (o.offlineOnly) return [];
  // online: only products whose name and brand hold every word he used that changes the food
  const want = tokens(name);
  // a fat percentage is checked against the product's fat (fatOk), so its name need not repeat "0%"
  const fat = fatSaid(name) !== undefined;
  // a stalled Open Food Facts is a miss after 4 s, so the turn goes on to the web instead of hanging (Codex, PR #176)
  const ms = o.timeoutMs ?? 4000;
  // (a plain controller: React Native has no AbortSignal.timeout)
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const none = { foods: [] as Food[] };
  const online = await Promise.race([
    searchOnline(name, { ...(o.fetch ? { fetch: o.fetch as never } : {}), signal: stop.signal }).catch(() => none),
    new Promise<typeof none>((done) => { timer = setTimeout(() => done(none), ms); }),
  ]).finally(() => { clearTimeout(timer); stop.abort(); });
  const fits = online.foods.filter((f) => {
    const have = new Set(tokens(`${f.brand ?? ''} ${f.name} ${f.nameEn ?? ''}`));
    // every word he used that changes the food must be in the product ("vegan chicken nuggets" is never plain chicken
    // nuggets; Codex, PR #176); plain words may be missing. A product of another kind ("sugar free chocolate ice cream" for
    // sugar free chocolate) or with the words the other way round is dropped, as offline (Codex round 50)
    return f.per100.kcal !== undefined && fatOk(name, f) && sameKind(name, f) && notTurned(name, f) && keepsJoin(name, f) && want.filter((t) => !PLAIN.test(t) && !(fat && /%$/.test(t))).every((t) => have.has(t) || [...have].some((h) => h.startsWith(sfold(t))));
  });
  return fits.slice(0, 3).map((f) => fact(f, 'Open Food Facts, online'));
}
