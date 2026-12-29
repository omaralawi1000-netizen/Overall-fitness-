/**
 * Food figures come from Aven's own food database first (DTU's Danish food data and Danish products from Open Food
 * Facts, src/food/), then Open Food Facts online, and only then the web (13 Dec, Omar: "if we have the food engine we
 * don't have to look anything up"). The web stays the last resort for a product in neither, shown as from the web and
 * logged only after he taps Apply. Search itself is for any topic; this only decides where a food's numbers come from.
 */

/** one food as the Coach reads it: per 100 g (or ml), and where the figures come from */
export interface FoodFact {
  name: string;
  brand?: string;
  /** "DTU food database", "Open Food Facts (offline pack)", "Open Food Facts (online)", "typical values" */
  from: string;
  basis: 'g' | 'ml';
  per100: { kcal?: number; protein?: number; fat?: number; carbs?: number; sugar?: number; fibre?: number };
  /** its serving sizes ("1 bar", 55 g), from the pack or typical, so a per-bar question needs no guess (Codex round 56) */
  servings?: { label: string; amount: number; verified: boolean }[];
}
/** the page's (or phone's) food lookup: the database, then Open Food Facts online; none when neither has it */
/** `offlineOnly` when he said not to search online: the bundled data still answers, Open Food Facts is not asked */
export type FoodLookup = (name: string, o?: { offlineOnly?: boolean }) => Promise<FoodFact[]>;

const W0 = '(?<![\\p{L}\\p{N}_])', W1 = '(?![\\p{L}\\p{N}_])';
/** a food's own figures: what it holds per 100 g, a serving or a pack */
const NUTRIENT = new RegExp(`${W0}(?:protein|kcal|calories?|kalorie\\w*|energi|energy|fat|fedt|carbs?|carbohydrates?|kulhydrat\\w*|sugar|sukker|fib(?:er|re)|kostfibre|macros?|makro\\w*|nutrition(?:al)?(?: facts| info)?|næringsindhold|næringsværdi\\w*)${W1}`, 'iu');
/** a question about how much someone should eat, or what research says, is knowledge, not one food's label */
const KNOWLEDGE = new RegExp(`${W0}(?:research|stud(?:y|ies)|evidence|meta-?analys\\w*|forskning\\w*|undersøgelse\\w*|per kg|pr\\.? kg|/kg|intake|indtag\\w*|should i|do i need|how much should|hvor meget skal|hvor meget bør|bør jeg|skal jeg|recommend\\w*|anbefal\\w*|timing|deficit|underskud|surplus|overskud|bulk\\w*|cut(?:ting)?|my (?:target|goal)s?|mit mål|mine mål|(?:can|could|may) i (?:still )?eat|(?:kan|må) jeg (?:godt )?spise|burn(?:ed|t|s)?|forbrændt|brændt|(?:watch|ur) (?:says|said|siger|sagde))${W1}`, 'iu');

/** a question about his own log ("How much protein have I eaten today?"): his fact sheet answers it, no food to look up.
 *  Only when the sentence ends there, so "jeg har spist 200 g skyr, hvor meget protein er der i?" still looks skyr up;
 *  a meal, a time or company may close it: "did I eat at lunch with Jonas?" goes to no food lookup (Codex round 81) */
const OWN_LOG = new RegExp(`${W0}(?:(?:have|did)\\s+i|i(?:'ve|\\s+have)|har\\s+jeg|jeg\\s+har)\\s+(?:(?:had|got|get|eaten|eat|ate|logged|tracked|left|remaining|spist|fået|logget|indtaget|tilbage)\\s*)+(?:(?:so\\s+far|today|this\\s+week|yesterday|in\\s+total|indtil\\s+videre|i\\s+dag|i\\s+går|denne\\s+uge|i\\s+alt|(?:this|last)\\s+(?:morning|evening|night)|i\\s+(?:morges|aftes)|(?:at|for|to|in|til|ved|i|om)\\s+(?:the\\s+)?(?:breakfast|lunch|dinner|supper|snack|morgenmad(?:en)?|frokost(?:en)?|aftensmad(?:en)?|middag(?:en)?|mellemmåltid(?:et)?))\\s*)*(?:(?:with|med)\\s+[^.!?\\d]{1,40})?(?=[.!?]|$)`, 'iu');

/** body fat, and whether to count at all: "I want to lose fat", "only protein", "am I getting enough protein". No food has that name, and looking one up made the Coach distrust the rest of the talk (25 Dec) */
const FEW = "(?:[\\p{L}'’]+\\s+){0,3}", COUNTED = '(?:protein|kcal|calories?|kalorier?|carbs?|kulhydrat\\w*|macros?|makro\\w*)';
const NO_FOOD = new RegExp(`${W0}(?:${[
  `(?:los(?:e|ing)|lost|drop|shed|gain|tabe?r?|tabt|smide?r?)\\s+${FEW}(?:fat|fedt)`, '(?:fat|fedt)[ -]?(?:loss|tab)', 'body[ -]?fat', 'kropsfedt',
  `(?:count|track)(?:ing)?\\s+${FEW}${COUNTED}`, `(?:tælle?r?|holde?r? (?:styr på|øje med))\\s+${FEW}${COUNTED}`,
  `(?:get|getting|eat|eating|får?|spiser?)\\s+${FEW}(?:enough|nok)\\s+${COUNTED}`].join('|')})${W1}|^\\W*(?:only|just|kun|bare)\\s+${COUNTED}\\W*$`, 'iu');

/** Is this a question about a food's or product's own figures ("protein in Arla Skyr", "kalorier i en Snickers")? The protein in "I had a protein bar" is only its name. */
export const asksFoodFigures = (text: string): boolean => [...text.matchAll(new RegExp(NUTRIENT.source, 'giu'))].some((m) => !NAMES_FOOD.test(text.slice(m.index + m[0].length))) && !KNOWLEDGE.test(text) && !OWN_LOG.test(text) && !NO_FOOD.test(text);

const FILLER = new RegExp(`${W0}(?:please|can you|could you|kan du|vil du|search(?: for| up| online| the web)?|look (?:it |that |this )?up|look up|google(?: it)?|check online|find out|søg(?: efter| på nettet)?|slå (?:det |op |efter )?op|slå op|tjek|how much|how many|what(?:'s| is| are)?|is|are|was|er|hvor (?:meget|mange)|hvad|er der|is there|are there|does|do|has|have|har|indeholder|contain\\w*|the|a|an|en|et|in|i|of|af|for|per|pr\\.?|100 ?g|100 ?ml|gram|grams|g|ml|one|a single|one serving|serving|portion|tub|pot|pack|bæger|stk\\.?|piece|it|det)${W1}`, 'giu');

/** a kind of food right after a nutrient word: the word is part of the food's name ("protein bar") */
const NAMES_FOOD = new RegExp(`^[\\s-]+(?:bars?|barer|powder|pulver|shakes?|drinks?|drik|pudding|budding|cookies?|chips|crisps|bites?|balls?|pancakes?|pandekager?|pasta|bread|brød|yogh?urt|milk|mælk|cereal|snack|free|fri)${W1}`, 'iu');

/** words that make a kind of bar, not a brand: "Protein bar", "Granola bar" */
const GENERIC_BAR = /^(?:protein|energy|energi|granola|cereal|müsli|muesli|chocolate|chokolade|nut|nuts|nødde|fruit|frugt|oat|oats|havre|candy|slik|snack|breakfast|morgenmad|fiber|fibre|keto|vegan|low|high|sugar|sukker)$/iu;

const BAR_OF = new RegExp(`${W0}(?:(?:a|one|en|et|\\d+)\\s+)?bars?\\s+(?:of|af)${W1}`, 'giu');

/** between two foods: "100 g of oats and 200 ml of milk" */
const JOIN = new RegExp(`\\s*(?:,(?!\\d)|&|\\+|${W0}(?:and|og|plus|with|med)${W1})\\s*`, 'giu');

/** The food's name in his message or the Coach's query, minus the asking and nutrient words ("Arla Skyr"); none when he
 *  names several foods (foodNamesFrom gives each). */
export function foodNameFrom(text: string): string | undefined {
  const names = foodNamesFrom(text);
  return names.length === 1 ? names[0] : undefined;
}

/**
 * Every food a question names, each on its own: "100 g of oats and 200 ml of milk" is oats and milk, never one "oats
 * milk" (Codex round 56). Foods are split only where each part has its own amount; otherwise an "and" stays in the name,
 * so "salt and vinegar chips" stays one food and "oats and milk" is never Oatly's oat milk.
 */
export function foodNamesFrom(text: string): string[] {
  const sentence = text.split(/(?<=[.!?])\s+|\n+/u).find((s) => NUTRIENT.test(s)) ?? text;
  // "the protein in Arla Skyr", "kalorier i havregryn": the food is what follows the first nutrient word's "in", so a
  // nutrient word in its name stays ("Snickers Hi Protein"); a decimal in it stays too ("milk 0.5%": Codex, PR #176)
  const after = new RegExp(`${NUTRIENT.source}[^.!?]*?${W0}(?:in|i|of|af|for)${W1}((?:[^.!?]|[.,](?=\\d))+)`, 'iu').exec(sentence)?.[1];
  // without "in"/"of", a nutrient word that names the food stays: "a protein bar", "protein powder", "fat free milk" are
  // never "bar", "powder", "free milk" (Codex round 43)
  const raw = after ?? sentence.replace(new RegExp(NUTRIENT.source, 'giu'), (m, at: number, all: string) => (NAMES_FOOD.test(all.slice(at + m.length)) ? m : ' '));
  const parts = raw.split(JOIN).filter((x) => x.trim());
  const amount = /\d/;
  const each = parts.length > 1 && parts.filter((x) => amount.test(x)).length >= 2 ? parts : [raw];
  return each.map(cleanName).filter((x): x is string => !!x);
}

function cleanName(raw: string): string | undefined {
  // "a bar of", "en bar af" is an amount; "protein bar" names the food (Codex, PR #176). A number standing alone is an amount
  // and goes; one inside a name stays ("Arla A38", "7up")
  const name = raw.replace(BAR_OF, ' ').replace(FILLER, ' ')
    .replace(/(?<![\p{L}\p{N}_])\d+(?:[.,]\d+)?\s*(%|g|gram|kg|ml|cl|dl|l|stk)?(?![\p{L}\p{N}_])/giu, (m, unit) => (unit === '%' ? m : ' '))
    .replace(/[?!:;"“”()]|(?<!\d)[.,]|[.,](?!\d)/g, ' ').replace(/\s+/g, ' ').trim()
    // an "and" between nutrient words or at an end is no part of the food ("calories and protein Arla skyr")
    .replace(/^(?:(?:and|og)\s+)+|(?:\s+(?:and|og))+$/giu, '').trim();
  // a brand's "bar" is packaging ("Snickers Hi Protein bar"); a plain "protein bar" keeps it, capital or not: only a
  // capitalised word that is no kind of food makes it a brand (Codex round 52)
  const brand = (head: string) => head.split(/\s+/).some((w) => /^\p{Lu}/u.test(w) && !GENERIC_BAR.test(w));
  const named = name.replace(/^(.*\p{Lu}.*?)\s+bars?$/u, (m, head: string) => (brand(head) ? head : m));
  // a two-letter food is a food too: Danish "te", "øl", "æg", "ål" (Codex round 82)
  return /\p{L}/u.test(named) && ((named.match(/[\p{L}\p{N}]/gu) ?? []).length >= 3 || SHORT_FOOD.test(named)) ? named : undefined;
}

const SHORT_FOOD = /^(?:te|øl|æg|ål)$/iu;
const n1 = (x: number | undefined) => (x === undefined ? undefined : Math.round(x * 10) / 10);
/** The foods as the Coach reads them: trusted figures from the app, never outside text. */
export function renderFoods(name: string, foods: FoodFact[]): string {
  const row = (f: FoodFact) => {
    const p = f.per100;
    const parts = [p.kcal !== undefined ? `${Math.round(p.kcal)} kcal` : '', ...(['protein', 'fat', 'carbs', 'sugar', 'fibre'] as const).map((k) => (p[k] !== undefined ? `${n1(p[k])} g ${k}` : ''))].filter(Boolean);
    const sv = (f.servings ?? []).map((s) => `${s.label.includes(String(s.amount)) ? s.label : `${s.label} = ${s.amount} ${f.basis}`} (${s.verified ? 'from the pack' : 'typical size'})`);
    return `- ${f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? `${f.brand} ` : ''}${f.name} (${f.from}), per 100 ${f.basis}: ${parts.join(', ')}${sv.length ? `; serving: ${sv.join('; ')}` : ''}`;
  };
  return `AVEN FOOD DATABASE for "${name}" (the app's own food data, not the web; use these figures and say which food you used; if none is the one he means, say so and ask):\n${foods.map(row).join('\n')}`;
}
