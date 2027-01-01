/**
 * The silent helper for food the phone can't read for sure ("a bowl of oatmeal with milk", "rice with some chicken, maybe
 * 200 grams"). Not the Coach: one short question to a fast model, with the few foods from the app's own list the words can
 * mean. It answers with rows only, or NO, and says nothing to anybody. Every figure comes from the app's food list, the
 * rows go through the same checks as the phone's own logs (`checked`), and anything it is not sure of is the Coach's.
 * How and why: docs/coach/IN-APP.md "Logging fast".
 */
import { rowQuantity, splitSegments, type FoodRow, type Quantity } from '../engine/parse/food';
import { longhand } from '../engine/parse/words';
import { cookedOf, rawLike } from '../food/cooked';
import { foodName, plainName } from '../food/library';
import { measure, scale } from '../food/log';
import { boostFromLog, logOnlyFoods, usualAmounts, usualFoods } from '../food/recent';
import { itemFoods } from '../food/items';
import { searchFoods } from '../food/search';
import type { AnyRecord } from '../engine/model';
import { foodAnywhere, readSurely, saidCooked } from '../food/sure';
import type { Food } from '../food/types';
import type { Meal, Proposal } from './actions';
import type { ModelReply } from './coach';
import { takesBack } from './corrections';
import { halves } from './changed-mind';
import { dayOfOnePart, logDate } from './log-date';
import { askedLast, askedYesterday, checked, dayInDoubt, eatenWords, mealToCome, say, type LocalContext } from './local-log';
import { tells } from './untrusted';

/** One short question to a model: what it wrote, or nothing when it failed (`offline`: it never got there). */
export type QuickAsk = (q: { system: string; user: string }, signal?: AbortSignal) => Promise<{ text?: string; offline?: true; usd: number; ms: number }>;
export interface QuickQuestion { system: string; user: string; /** the ids behind the list's numbers, from 2 on */ foods: string[]; /** each food in his own words, for the screen */ said: string[] }

export const QUICK_RULES = `You read one line that a person typed or said to their own food diary, in English or Danish, often through speech to text. You turn it into rows for the diary. You never talk to the person.

Write NO, and nothing else, unless the whole line is food or drink this person has had, is having now, or asks to log. So NO for a question, a wish, a plan, a habit, shopping, cooking for later, food that was not eaten, food of somebody else, a change to something logged before, and a line that also tells or asks something that is not food or drink. Where, when or how it was eaten, and whether it was good, is part of the food.

Sometimes the question their coach asked just before stands above the line. A line that answers it with what this person had is food as always. A line that may be answering what they want, like, plan or have at home is NO.

Otherwise write one row for each food, and nothing else:
number|amount|unit|total|meal

number: the food's number in the list. Take what people mean by the word in everyday speech, one this person usually has when it fits, and the plainest and most common kind when several do ("pork", "a protein bar"). Meat, fish, rice, pasta, potatoes and lentils are cooked unless the line says raw or dry. A food that is not in the list is 0 and its name, like "0 falafel". Never use a food that is only a little like it.
amount and unit: as said. The units are g, ml, piece, slice, glass, can, bottle, cup, scoop, handful, bowl, plate, portion, tbsp and tsp. Write kg as g, and dl, cl and l as ml. Put ~ before an amount said roughly ("about", "maybe", "around"). A count of a thing with no unit ("4 eggs") is pieces. With no amount, or only a word like "some" or "a bit", write ? and leave the unit empty.
total: how much that is in g or ml, all of it together. Always fill it in. Use the sizes in the list, and your own best estimate for the rest.
meal: breakfast, lunch, dinner or snack when the line says so, otherwise empty.

When the person corrects themselves in the line, only the last amount counts. A dish that is not in the list, but is plainly made of foods that are ("chicken sandwich": bread and chicken), gets a row for each of those. Foods that are only named as what a dish is made of, when the dish itself is in the list, get no row of their own.

Example. List: 1 Water, 4 Oatmeal, cooked, 7 Milk, 1.5 %, 9 Banana (1 piece 115 g)
Line: so I had, uh, a big bowl of oatmeal with milk and two bananas for breakfast
4|1|bowl|400|breakfast
7|?||100|breakfast
9|2|piece|230|breakfast`;

const LIST = { usual: 12, perWord: 6, packs: 2, all: 45 };
const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])';
const words = (list: string, flags = 'iu') => new RegExp(`${W0}(?:${list})${W1}`, flags);

// ── is it worth a short question first ───────────────────

/** Plainly not a report: the Coach's at once, without the detour. What slips through gets a NO from the helper. */
const COACHS = words("want|wanna|would|should|shall|will|i['’]ll|going to|gonna|need|might|usually|normally|remind|bought|buy|if|didn['’]t|don['’]t|haven['’]t|not eaten|plan|planning|tomorrow|later|recipe|goal|target|sets|reps|rpe|slept|sleep|sæt|sov|sovet|instead|delete|remove|change|undo|vil|ville|skal|skulle|måske skal|plejer|normalt|husk|købt|købte|køb|hvis|ikke|i morgen|senere|opskrift|mål|i stedet|slet|fjern|ret(?!\\s+(?:stor|lille|små|mange|meget|god|let|fuld))|fortryd");
/** Other things than food, and words that point back in the talk: the helper sees neither, and asking it first cost a second (paid test, 29 Dec: 11 of 40). */
const ELSEWHERE = words("weigh(?:ed|t|s)?|vejer|vejede|ran|running|jog(?:ged|ging)?|walk(?:ed|ing)?|løb|løbet|gik en tur|bench(?:ed)?|squat(?:s|ted)?|deadlift(?:s|ed)?|huske|scrap|(?:that|the) other|den anden|det andet|the whole thing|det hele|whole day|hele dagen|(?:first|second|third|last) (?:one|set)|(?:første|andet|tredje|sidste) sæt"), LONG = 160;
/** What stands between two foods: a comma, "and", an amount. */
const NUMBER = "\\d+(?:[.,]\\d+)?(?!\\s*%)|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|hundred|half|quarter|to|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|hundrede|halv|halvt|halve|et par|a couple(?: of)?";
const UNIT = "g|gr|gram|grams|kg|kilo|ml|cl|dl|l|lit(?:er|re)s?|(?:big |large |small |stort? |stor |store |lille |små )?(?:slices?|skiver?|pieces?|stk|stykker?|glass(?:es)?|glas|cans?|dåser?|bottles?|flasker?|cups?|kopper|kop|scoops?|bowls?|skåle?|skål|plates?|tallerken(?:er)?|portions?|portioner|servings?|handfuls?|håndfulde?|(?:table|tea)spoons?|tbsp|tsp|(?:spise|te)skeer?|spsk|tsk)";
const BETWEEN = new RegExp(`[,;:()]|\\.\\s|\\.$|\\d+(?:[.,]\\d+)?(?:g|gr|kg|ml|cl|dl|l)${W1}|${W0}(?:and|og|with|med|plus|then|so|så|also|også|samt|on|på|in|for|til|after|before|efter|før|${NUMBER}|${UNIT})${W1}`, 'giu');
const AMOUNT = new RegExp(`${W0}(?:${NUMBER}|${UNIT})${W1}`, 'iu');
const SMALL = words("i|i['’]ve|i['’]m|jeg|we|vi|have|had|has|har|ate|eaten|eating|drank|drunk|drinking|having|just|lige|fik|fået|spiste|spist|drak|drukket|some|noget|nogle|lidt|a bit|a little|a|an|the|en|et|den|det|of|af|my|min|mit|mine|moms|mom['’]s|ret|pretty|quite|really|big(?!\\s+mac)|large|small|huge|stor|stort|store|lille|små|kæmpe|good|okay|ok|well|like|about|around|maybe|roughly|ca|cirka|omkring|vist|måske|think|it|was|were|er|var|total|today|yesterday|i dag|i går|i morges|this|morning|evening|night|breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad|more|mere|another|log|add|track|logge?|coach|hey|hej|at|uh|um|øh|wait|vent|no|nej", 'giu');

/** The food words of a line, one run for each food as he said it, and the other ways the list may name it: "a bowl of oatmeal with milk" is oatmeal, milk, and "oatmeal milk". */
function foodWords(text: string): { runs: string[]; all: string[] } {
  const clean = (x: string) => x.replace(SMALL, ' ').replace(/[^\p{L}\p{N}%.,'’& -]/gu, ' ').replace(/\s+/gu, ' ').trim(), named = (x: string) => /\p{L}{2}/u.test(x);
  const t = text.normalize('NFKC'), runs = [...new Set(t.replace(BETWEEN, '\n').split('\n').map(clean).filter(named))];
  const whole = splitSegments(t.replace(/\s(?:with|med|in|on|på)\s/giu, ' ')).map((x) => clean(x.replace(BETWEEN, ' '))).filter((x) => x.includes(' ') && named(x));
  // "cheese sandwich": the sandwich, and the cheese
  const single = runs.filter((x) => x.includes(' ')).flatMap((x) => x.split(' ')).filter((x) => x.length > 2 && named(x));
  return { runs, all: [...new Set([...runs, ...whole, ...single])].slice(0, 14) };
}

const line = (f: Food, i: number, usual: Quantity | undefined) => {
  const names = [...new Set([foodName(f, 'en'), f.name])].join(' / '), sizes = f.portions.slice(0, 2).map((p) => `${p.label.replace(/\s*~?\s*\(?\d+(?:[.,]\d+)?\s*(?:g|ml)\)?\s*$/iu, '')} ${Math.round(p.amount)} ${f.basis}`);
  const mine = usual && (usual.unit === 'portion' ? `${usual.amount} x ${f.portions.find((p) => p.id === usual.portionId)?.label ?? 'portion'}` : `${usual.amount} ${usual.unit}`);
  return `${i} ${names}${f.brand ? ` (${f.brand})` : ''}, ${Math.round(f.per100.kcal ?? 0)} kcal per 100 ${f.basis}${sizes.length ? `; ${sizes.join(', ')}` : ''}${mine ? `; their usual: ${mine}` : ''}`;
};

/** The short question for a line, or nothing when it isn't one for the helper. */
export function quickQuestion(c: LocalContext, text: string): QuickQuestion | undefined {
  const t = longhand(text.trim());
  if (!t || t.length > LONG || t.includes('?') || COACHS.test(t) || ELSEWHERE.test(t) || takesBack(t) || mealToCome(c, t) || !tells('log_food', t)) return;
  if (c.talk.openPortion || c.talk.askedAmount || askedYesterday(c.talk, t, c.today)) return;
  const when = logDate(t, c.today);
  if (!when.day || dayInDoubt(c, t) || (when.explicit && (halves(text) || dayOfOnePart(t, c.today)))) return;
  const records = c.e.allRecords(), usual = usualFoods(records, c.now), boost = boostFromLog(usual), own = itemFoods(records);
  const extra = [...own, ...logOnlyFoods(usual).filter((f) => !own.some((x) => x.id === f.id))];
  const { runs, all } = foodWords(t);
  const found = all.map((w, i) => {
    // a word on its own out of a name of two: only what is called just that
    const alone = i >= runs.length && !w.includes(' ');
    const hits = searchFoods(w, { limit: 20, boost, extra }).filter((h) => h.food.per100.kcal !== undefined), top = hits[0]?.score ?? 0;
    let packs = 0;
    // a real match leaves the far-off ones out, and one maker's pack is not what a plain word means
    return hits.filter((h) => h.score >= (top > 0.7 ? top * 0.55 : 0.35) && (h.food.source !== 'product' || ++packs <= LIST.packs)).slice(0, alone ? (top > 0.9 ? 2 : 0) : top > 0.7 ? LIST.perWord : LIST.packs * 2);
  });
  // the Coach's, unless a food is named alone, or in a line that says it was eaten or how much
  const top = new Map(all.map((w, i) => [w, found[i][0]?.score ?? 0])), named = (w: string) => (top.get(w) ?? 0) >= 0.7;
  if (!runs.some(named) && !((eatenWords(t) || AMOUNT.test(t)) && all.some(named)) && !(runs.length && runs.every((r) => r.split(' ').every(named)))) return;
  const cooked = (f: Food) => { const plate = cookedOf(f.id); return plate ? [f, plate] : [f]; };
  const foods = [...new Map([...found.flat().flatMap((h) => cooked(h.food)), ...usual.slice(0, LIST.usual).map((u) => u.food)].map((f) => [f.id, f])).values()].slice(0, LIST.all);
  const amounts = usualAmounts(records, c.now);
  // an answer to the Coach's own question can look just like a log: the helper sees what was asked
  const asked = c.talk.openPick ? '' : askedLast(c.talk).replace(/\s+/gu, ' ').slice(-300);
  return { system: QUICK_RULES, user: `List:\n1 Water\n${foods.map((f, i) => line(f, i + 2, amounts.get(f.id))).join('\n')}\n\n${asked ? `Their coach had just asked: ${asked}\n` : ''}Line: ${t.replace(/\s+/gu, ' ')}`, foods: foods.map((f) => f.id), said: runs.filter((_, i) => found[i]?.length) };
}

// ── its rows, into the app's own log ─────────────────────

const MEALS: readonly string[] = ['breakfast', 'lunch', 'dinner', 'snack'] satisfies Meal[];
const COUNTED: Record<string, string | undefined> = { piece: undefined, slice: 'slice', glass: 'glass', can: 'can', cup: 'cup', scoop: 'scoop', handful: 'handful', bowl: 'bowl' };
type Item = Extract<Proposal, { name: 'log_foods' }>['items'][number];
const MAX_ROWS = 12, BIG_KCAL = 150;

/** a line that changes its mind or counts by the piece says more amounts than were eaten: "250 g, no 300", "2 x 150 g", "half of the 400 g" */
const saidRight = (text: string): boolean => /(?<!\p{L})(?:no|not|nej|ikke|actually|faktisk|half|halv\p{L}*|of|af|each|hver|left|tilbage|x|per|pr|times|gange|\p{L}*tredjedel|third|quarter|kvart\p{L}*)(?!\p{L})|[×x*]\s*\d/iu.test(text);
/** What the helper wrote → what to log, one question, or nothing (then the Coach reads the line). */
export function quickReply(c: LocalContext, text: string, q: QuickQuestion, wrote: string): ModelReply | undefined {
  const rows = wrote.trim().split(/\n+/u).map((x) => x.trim()).filter(Boolean);
  if (!rows.length || rows.length > MAX_ROWS || rows.some((r) => !/^\d+(?:\s[^|]+)?\|/u.test(r))) return;
  const records = c.e.allRecords(), day = logDate(text, c.today).day!, amounts = usualAmounts(records, c.now);
  const meals = new Map<Meal | undefined, Item[]>();
  // every amount he gave in grams or millilitres has to stand in a row, or the helper read something else
  const given = [...text.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(kg|g|gr|grams?|gram|ml|cl|dl|l)(?!\p{L})/giu)].map((x) => Number(x[1].replace(',', '.')) * ({ kg: 1000, l: 1000, dl: 100, cl: 10 }[x[2].toLowerCase()] ?? 1));
  const inRows = rows.flatMap((r) => { const [, n = '', u = '', whole = ''] = r.split('|').map((x) => x.trim().toLowerCase()), by = { kg: 1000, l: 1000, dl: 100, cl: 10 }[u] ?? 1; return [Number(n.replace(/^~\s*/u, '').replace(',', '.')) * by, Number(whole.replace(/[^\d.]/gu, ''))]; });
  if (given.length && !saidRight(text) && given.some((g) => !inRows.some((w) => Math.abs(w - g) <= Math.max(1, g * 0.02)))) return;
  // "lasagne and an apple" in one row: the apple would be lost without a word
  const more = text.split(/(?<!\p{L})(?:and|og|plus)(?= (?:an?|some|en|et|lidt|\d+)(?!\p{L}))/iu).filter((x) => q.said.some((w) => x.toLowerCase().includes(w.toLowerCase())));
  if (!saidRight(text) && more.length > rows.length) return;
  let water = 0;
  for (const row of rows) {
    const [who, said = '', unit = '', whole = '', at = ''] = row.split('|').map((x) => x.trim());
    const meal = MEALS.includes(at.toLowerCase()) ? at.toLowerCase() as Meal : undefined, total = Number(whole.replace(/[^\d.]/gu, ''));
    const about = said.startsWith('~'), amount = Number(said.replace(/^~\s*/u, '').replace(',', '.')), none = said === '?' || said === '';
    if (!none && !(amount > 0)) return;
    if (/^1$/u.test(who)) {
      const ml = /^ml$/iu.test(unit) && !none ? amount : total;
      if (!(ml > 0)) return;
      water += ml;
      continue;
    }
    const no = Number(/^\d+/u.exec(who)![0]), name = who.replace(/^\d+\s*/u, '');
    // not in the short list, and perhaps still in the whole one
    const found = no ? undefined : readSurely(`I ate 100 g ${name}`, records, c.now).picks[0]?.food;
    const listed = no ? foodAnywhere(q.foods[no - 2] ?? '', records, c.now) : found;
    const food = listed && saidCooked(listed, text) ? cookedOf(listed.id) ?? listed : listed;
    if (!food || food.per100.kcal === undefined) return;
    const item = none ? usualOf(food, amounts.get(food.id)) ?? estimate(food, total) : asSaid(food, amount, unit.toLowerCase(), total, about);
    if (!item) return;
    // one big plate alone with no amount: that is worth one short question, with a normal one a tap away. A drink comes in a glass or a bottle.
    const kcal = scale(food.per100, measure(food, item.qty)?.basisAmount ?? 0).kcal ?? 0;
    if (none && !item.usual && rows.length === 1 && food.basis === 'g' && kcal > BIG_KCAL) return howMuch(c, food, item, meal, day, text);
    meals.set(meal, [...(meals.get(meal) ?? []), item]);
  }
  const acts: ModelReply['actions'] = [...(water ? [{ how: 'do' as const, name: 'log_water' as const, ml: Math.round(water), day }] : []),
    ...[...meals].map(([meal, items]) => ({ how: 'do' as const, name: 'log_foods' as const, items, ...(meal ? { meal } : {}), day }))];
  return acts.length ? checked(c, records, acts, text, day) : undefined;
}

const usualOf = (food: Food, qty: Quantity | undefined): Item | undefined => (qty ? { foodId: food.id, qty, usual: true } : undefined);
const estimate = (food: Food, total: number): Item | undefined => (total > 0 && total <= 3000 ? { foodId: food.id, qty: { amount: Math.round(total), unit: food.basis }, estimated: true } : undefined);

/** Grams and millilitres are his own number; a count is the food's own piece when that is about as much as was meant. */
function asSaid(food: Food, amount: number, unit: string, total: number, about: boolean): Item | undefined {
  if (unit === 'g' || unit === 'ml') {
    if (amount > 3000) return;
    if (measure(food, { amount, unit })) return { foodId: food.id, qty: { amount, unit }, ...(about ? { estimated: true as const } : {}) };
    // "2 dl skyr", weighed in grams: by the food's own dl
    const q = rowQuantity({ raw: '', amount, dim: unit, query: food.name }, food).qty, own = q && measure(food, q)?.basisAmount;
    return estimate(food, own && !(Math.abs(own - total) <= 0.1 * own) ? own : total);
  }
  if (!(unit in COUNTED)) return estimate(food, total);
  const q = rowQuantity({ raw: '', amount, dim: 'count', query: food.name, ...(COUNTED[unit] ? { countWord: COUNTED[unit] } : {}) }, food).qty, size = q && measure(food, q)?.basisAmount;
  return q && size && (!total || Math.abs(size - total) <= 0.25 * total) ? { foodId: food.id, qty: q, estimated: true } : estimate(food, total);
}

/** "I had lasagne": about how many grams, and a normal portion of it on a button. */
function howMuch(c: LocalContext, food: Food, item: Item, meal: Meal | undefined, day: string, text: string): ModelReply {
  const name = plainName(food, c.lang).split(',')[0].toLowerCase(), normal = Math.round(measure(food, item.qty)?.basisAmount ?? 0);
  const row: FoodRow = { raw: text, amount: 1, dim: 'count', query: food.name };
  return {
    ...say(c, `About how many grams of ${name}? A normal portion is around ${normal} g.`, `Cirka hvor mange gram (${name})? En normal portion er omkring ${normal} g.`, [{ how: 'offer', name: 'log_foods', items: [item], ...(meal ? { meal } : {}), day }]),
    pick: { actions: [], row, foods: [food.id], grams: true, normal, ...(meal ? { meal } : {}), day, said: text },
  };
}

// ── small things around a food line ──────────────────────

/** a word that calls for another one; or an amount that follows one, with no food behind it ("skyr and 100 g") */
const MORE_COMES = /(?:^|\s)(?:and|og|plus|with|med|or|eller|a|an|en|et|some|the|of|about|ca\.?|cirka)(?<!(?:kun|bare|blot|endnu) (?:en|et))$|[,&+]$|(?:…|\.{3})$/iu;
const NO_FOOD_YET = /\s(?:and|og|plus|with|med)\s+(?:\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|ml|dl|cl)|\d+|one|two|three|to|tre)$/iu;
/** "200 g skyr, 100 g" is the same; "no, 300 g" and "90 for 8, 8, 7" are whole */
const NEXT_AMOUNT = /\d\s*(?:g|gr|gram|grams|ml|dl|cl|x)?\s+\p{L}{3,}[^,]*,\s+\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|ml|dl|cl)?$/iu;
/** a set, which is whole with a bare number at its end: "failed at 7 with 85", "3 sets of bench at 75 kilos, 8 8 and 7", "8, 8 and 7" */
const A_SET = /(?<!\p{L})(?:kg|kgs|kilos?|reps?|sets?|sæt|gentagelser|gange|failed|fail|gav op|bench|squats?|deadlifts?|press|rows?|curls?|dips|pull[- ]?ups?|chin[- ]?ups?|push[- ]?ups?|bænk|bænkpres|dødløft|warm[- ]?up|opvarmning)(?!\p{L})|\d\s*(?:for|x|×)\s*\d|^[\d\s.,]+(?:and|og|with|med|at)\s+\d+(?:[.,]\d+)?$/iu;
/** "200 g skyr and": there is more to come, so the line waits for it. */
export const unfinished = (text: string): boolean => { const t = text.trim(); return MORE_COMES.test(t) || (!A_SET.test(t) && (NO_FOOD_YET.test(t) || (NEXT_AMOUNT.test(t) && !/\d\s+(?:for|reps?|gange)\s/iu.test(t)))); };

const SAID_COOKED = /(?<!\p{L})(?:cooked|boiled|fried|grilled|roasted|baked|steamed|kogt|kogte|stegt|stegte|bagt|bagte|grillet|dampet)(?!\p{L})/iu;
/** The same foods weighed before they were cooked: only what was weighed, and not when the line says how. All of them, so rice
 * from old Aven doesn't stay cooked beside chicken that turned raw. */
export function weighedRaw(p: Proposal, text: string, records: AnyRecord[], now: number): Proposal | undefined {
  if (p.name !== 'log_foods' || SAID_COOKED.test(text)) return;
  const items = p.items.map((i) => { const food = i.qty.unit === 'g' && !i.usual && !i.estimated ? foodAnywhere(i.foodId, records, now) : undefined, raw = food && rawLike(food); return raw ? { ...i, foodId: raw.id } : i; });
  return items.some((x, i) => x !== p.items[i]) ? { ...p, items } : undefined;
}
/** Which of them that is, when it isn't all: "Chicken breast", so nobody thinks the rice changed with it. */
export function onlyRaw(p: Proposal, raw: Proposal, records: AnyRecord[], now: number, lang: 'en' | 'da'): string | undefined {
  if (p.name !== 'log_foods' || raw.name !== 'log_foods') return;
  const changed = p.items.filter((i, at) => i.foodId !== raw.items[at]?.foodId).flatMap((i) => foodAnywhere(i.foodId, records, now) ?? []);
  return changed.length < p.items.length ? changed.map((f) => plainName(f, lang).split(',')[0]).join(lang === 'da' ? ' og ' : ' and ') : undefined;
}
