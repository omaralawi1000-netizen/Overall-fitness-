import { logDate } from './log-date';
import { mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';
import { parseFood } from '../engine/parse/food';
import { addDays, dayKeyAt, diffDays, isDayKey, startOfWeek, weekdayOf } from '../engine/time';
import type { AnyRecord, FoodLog, Plan, Routine, Settings } from '../engine/model';
import type { Proposal, TargetKey } from './actions';
import { sentencesOf } from './language';
import { dayPlan } from '../engine/week';
import { sportNamed } from '../engine/week-words';
import { routineOn } from './training-facts';
import { millilitres, numbersIn, requestedMeasurements } from './untrusted';

export type ScopeDecision = 'allow' | 'preview' | 'mismatch' | 'recurring' | 'ambiguous-food' | 'recipe-mismatch' | 'unclear-portion';
const mealNames = { breakfast: ['breakfast', 'morgenmad'], lunch: ['lunch', 'frokost'], dinner: ['dinner', 'aftensmad'], snack: ['snack', 'mellemmåltid'] } as const;
export function namedMeal(text: string) {
  // "300 ml since lunch" is a time, not the meal
  const tokens: string[] = norm(text).replace(/(?<!\p{L})(?:since|after|before|until|siden|efter|før|inden|indtil) (?:my |min )?\p{L}+/gu, ' ').match(/[\p{L}]+/gu) ?? [];
  const found = (Object.keys(mealNames) as (keyof typeof mealNames)[]).filter(key => mealNames[key].some(word => tokens.includes(word)));
  return found.length === 1 ? found[0] : undefined;
}
const dates = /\b\d{4}-\d\d-\d\d\b|\b(?:yesterday|last night|today|tomorrow|i går|i aftes|i dag|i morgen|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:ens)?)\b/giu;
const weekdays = ['sunday søndag', 'monday mandag', 'tuesday tirsdag', 'wednesday onsdag', 'thursday torsdag', 'friday fredag', 'saturday lørdag'];
const NEXT_WEEKDAY = /\b(?:next|næste) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\b/iu;
const norm = (s: string) => s.normalize('NFKC').toLowerCase().trim();
const recurring = /\b(?:from now on|every (?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|each week|every single|permanently|weekly routine|fremover|fra nu af|hver (?:uge|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)|permanent)\b/iu;

const numWord = '(?:' + Object.keys(NUMBER_WORDS).join('|') + ')';
const offset = '(?:\\d{1,2}|' + numWord + '(?:[ -]' + numWord + '){0,2})';
const relativeDate = new RegExp('(?<![\\p{L}\\d])(?:(?:in|om) (' + offset + ') (?:days?|dage)|(' + offset + ') (?:days? from (?:today|now)|dage fra (?:nu|i dag)))(?![\\p{L}\\d])', 'giu');
function absoluteOffsets(text: string, today: string): string {
  return text.replace(relativeDate, (phrase, a: string, b: string) => {
    const number = mergeNumberWords((a ?? b).toLowerCase().split(/[ -]+/u), true);
    const days = NUMBER_WORDS[number[0]] ?? Number(number[0]);
    return number.length === 1 && Number.isInteger(days) && days >= 0 && days <= 99 ? addDays(today, days) : phrase;
  });
}

function mentionedDays(text: string, today: string, direction: 'future' | 'past', ordered = false): string[] {
  let anchor = today;
  return [...text.matchAll(dates)].map(([word]) => {
    const w = norm(word).replace(/dagens$/u, 'dag');
    if (/^\d{4}-/.test(w)) { anchor = w; return w; }
    if (/^(?:yesterday|last night|i går|i aftes)$/.test(w)) return addDays(today, -1);
    if (/^(?:tomorrow|i morgen)$/.test(w)) return anchor = addDays(today, 1);
    const i = weekdays.findIndex((pair) => pair.split(' ').includes(w));
    if (i < 0) return today;
    const base = ordered ? anchor : today;
    const distance = direction === 'future' ? (7 + i - weekdayOf(base)) % 7 : -(7 + weekdayOf(base) - i) % 7;
    anchor = addDays(base, distance);
    return anchor;
  });
}

/** "next Friday" said on a Wednesday is this week's to some and the week after to others. Said on a Friday, "next Tuesday" is
 * one day to everyone: the coming one is already in the next week. */
const nextUnclear = (text: string, today: string): boolean => {
  const said = NEXT_WEEKDAY.exec(text)?.[0];
  const day = said && mentionedDays(said.replace(/^\S+ /u, ''), today, 'future')[0];
  return !!said && (!day || startOfWeek(day, 1) === startOfWeek(today, 1));
};

/** The coming days a sentence names, in the order said, and what is left without them. Nothing for an unclear "next Monday". */
export function comingDays(text: string, today: string): { days: string[]; rest: string } | undefined {
  if (nextUnclear(text, today)) return;
  const absolute = absoluteOffsets(text, today);
  return { days: mentionedDays(absolute, today, 'future', true), rest: absolute.replace(dates, ' ') };
}

/** Only an unambiguous date in the meal clause can move a food log off the current day. */
export function mealDay(text: string, today: string): string | undefined {
  return logDate(text, today).day;
}

const targetWords: Record<TargetKey, RegExp> = {
  protein: /\bprotein\p{L}*/iu, kcal: /\b(?:kcal|calorie\p{L}*|kalori\p{L}*)/iu,
  carbs: /\b(?:carb\p{L}*|kulhydrat\p{L}*)/iu, fat: /\b(?:fat|fedt\p{L}*)/iu,
  fibre: /\b(?:fibre|fiber\p{L}*)/iu, waterMl: /\b(?:water|hydration|vand\p{L}*)/iu,
};
const targetLabels: Record<TargetKey, [string, string, string]> = {
  protein: ['protein target', 'proteinmål', 'g'], kcal: ['calorie target', 'kaloriemål', 'kcal'],
  carbs: ['carb target', 'kulhydratmål', 'g'], fat: ['fat target', 'fedtmål', 'g'],
  fibre: ['fibre target', 'fibermål', 'g'], waterMl: ['water target', 'vandmål', 'ml'],
};

export function targetReading(text: string, records: AnyRecord[], lang: 'en' | 'da'): string | undefined {
  const question = text.trim();
  if (!/^(?:what(?:['’]s| is| are)|how (?:high|much) is|hvad er|hvad ligger) (?:my |mit |min |mine )(?:current |nuværende )?[\p{L} -]+[?!.]?$/iu.test(question) ||
      !/target|mål/iu.test(question) || /\b(?:should|would|if|and|or|bør|burde|hvis|eller|og)\b/iu.test(question)) return;
  const keys = (Object.keys(targetWords) as TargetKey[]).filter((key) => targetWords[key].test(question));
  if (keys.length !== 1) return;
  const key = keys[0];
  const value = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.targets[key];
  return targetValueText(key, value, lang);
}

function targetValueText(key: TargetKey, value: number | undefined, lang: 'en' | 'da'): string {
  const [en, da, unit] = targetLabels[key];
  if (value === undefined) return lang === 'da' ? `Du har ikke sat et ${da}.` : `You haven’t set a ${en}.`;
  const amount = value.toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB');
  return lang === 'da' ? `Dit ${da} er ${amount} ${unit}.` : `Your ${en} is ${amount} ${unit}.`;
}

const targetCommand = /(?:^|[.!?;,]\s*|\b(?:and|og)\s+)(?:(?:please|can you|will you|could you|kan du|vil du|gerne)\s+)*(?:set|change|update|raise|lower|increase|decrease|bump|make|sæt|sætte|ændr|ændre|opdater|hæv|hæve|sænk|sænke)\b/iu;
const metricName = '(?:proteins?|carbohydrates?|carbs?|calories?|kcal|fat|fibre|fiber|water|hydration|kulhydrat|kalorie|fedt|vand)';
const subject = `(?:${metricName} (?:intake )?(?:target|goal)|(?:protein|kulhydrat|kalorie|fedt|fiber|vand)mål(?:et)?|(?:target|goal|mål(?:et)?) for ${metricName}|target|goal|mål)`;
const targetStatement = new RegExp(String.raw`(?:^(?:the\s+)?|(?:your|dit|din|dine)\s+)(?:(?:current|daily|new|daglige|nuværende|nye)\s+)?(${subject})\s*(?:(?:is|are|has been|stands|sits|er|står|ligger|blev)\s+|[:=]\s*)((?:(?:now|currently|set|updated|raised|lowered|changed|at|to|nu|sat|ændret|hævet|sænket|på|til)\s+)*)(\d+(?:[.,]\d+)*)(?:\s*(kcal|calories?|kalorier|kg|grams?|gram|g|millilit(?:ers?|res?)|ml|lit(?:ers?|res?)|l)\b)?`, 'giu');

/** Check quantified, declarative targets in the Coach's words against named snapshot facts.
 * A verified write is represented by its receipt. Conditional advice remains ordinary coaching prose. */
export function groundTargetStatements(text: string, facts: { id: string; value: number }[], writes: readonly Proposal[], person: string, lang: 'en' | 'da'): string {
  const saved = new Map(facts.map(f => [f.id, f.value]));
  const updated = new Set(writes.flatMap(p => p.name === 'set_target' ? [p.key] : []));
  const keysIn = (s: string) => (Object.keys(targetWords) as TargetKey[]).filter(key => targetWords[key].test(s));
  const askedKeys = keysIn(person);
  const result: string[] = [];
  let edited = false;
  let omittedUnverified = false;
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/u)) {
    if (!sentence.trim()) continue;
    if (/^(?:if |when |hvis |når )|\?$/iu.test(sentence.trim())) { result.push(sentence); continue; }
    let replace = false;
    const corrections = new Set<TargetKey>();
    for (const [, noun, status, value, unit] of sentence.matchAll(targetStatement)) {
      const named = keysIn(noun);
      const key = named.length === 1 ? named[0] : askedKeys.length === 1 ? askedKeys[0] : undefined;
      const changed = /\b(?:now|set|updated|changed|raised|lowered|nu|sat|ændret|hævet|sænket)\b/iu.test(status);
      if (!key) {
        if (changed) { replace = true; omittedUnverified = true; }
        continue;
      }
      if (updated.has(key)) { replace = true; continue; }
      const expected = saved.get('target.' + key);
      const units = unit?.toLowerCase();
      const dim = !units ? targetLabels[key][2] : /^(?:kcal|calori|kalori)/.test(units) ? 'kcal' : /^(?:ml|millilit|l)/.test(units) ? 'ml' : 'g';
      const factor = units === 'kg' || units?.startsWith('l') ? 1000 : 1;
      const actual = numbersIn(value)[0] * factor;
      if (dim !== targetLabels[key][2] || actual !== expected || (changed && targetCommand.test(person.trim()))) {
        replace = true;
        if (changed) omittedUnverified = true;
        corrections.add(key);
      }
    }
    if (!replace) result.push(sentence);
    else edited = true;
    for (const key of corrections) {
      const value = saved.get('target.' + key);
      const fact = value === undefined
        ? (lang === 'da' ? 'Jeg har ikke et registreret ' + targetLabels[key][1] + ' her.' : 'I don’t have a recorded ' + targetLabels[key][0] + ' here.')
        : targetValueText(key, value, lang);
      if (!result.includes(fact)) result.push(fact);
    }
  }
  if (!edited) return text;
  if (omittedUnverified && !updated.size && (!result.length || targetCommand.test(person.trim()))) result.unshift(lang === 'da' ? 'Jeg har ikke ændret målet.' : 'I haven’t changed the target.');
  return result.join(' ');
}

/** "just set it to 2600" right after the Coach spoke of one target: "it" is that one. */
export function setsThat(p: Proposal, text: string, before = ''): boolean {
  if (p.name !== 'set_target' || !/^(?:(?:ok(?:ay)?|yes|just|please|then|ja|bare|så)[\s,]+)*(?:set|make|change|sæt|sætte|ændr|lav) (?:it|that|den|det)(?: down| up| ned| op)? (?:to|til) [\d.,]+ ?(?:g|kcal|ml)?[.!]*$/iu.test(text.trim())) return false;
  const keys = (Object.keys(targetWords) as TargetKey[]).filter((k) => targetWords[k].test(before));
  return keys.length === 1 && keys[0] === p.key && numbersIn(text).includes(p.value);
}

/** Is a button's change what these words are about? "that calorie target" names the kcal target, "Push" the move of Push. */
export function names(o: { label: string; proposal: Proposal }, text: string): boolean {
  if (o.proposal.name === 'set_target') return targetWords[o.proposal.key].test(text);
  const words = (o.label.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !/^(?:changed|moved|added|from|with|ændrede|ændret|flyttede|flyttet)$/u.test(w)), said = text.toLowerCase();
  return words.some((w) => said.includes(w));
}

/** The words an offer is asked with: "want me to set that?", "does that work for you?", "skal jeg sætte det?" */
const ASKING = /(?<![\p{L}\d])(?:(?:do you want|you want|want)(?! to(?!\p{L}))|would you like|shall|should|sounds? (?:good|okay|fine|right)|(?:does|how does|would) (?:that|it|this) (?:work|sound)|is that (?:okay|ok|fine|good)(?: with you)?|(?:are you )?(?:happy|okay|ok) with|ready to go with|give (?:that|it|this) a (?:go|try)|go ahead(?: and)?|go (?:up|down|with|for)|start(?: small)? with|for you|(?:for )?today|okay|ok|deal|all (?:three|four|of)|all|both|me|i|we|to|so|and|then|just|first|like|it|that|this|those|these|them|the|a|of|at|in|up|down|on|as|with|your|my|day|daily|new|do|set|save|apply|add|log|try|use|change|make|put|write|take|raise|lower|bump|move|update|let['’]?s|let us|numbers?|changes?|vil du have|har du lyst til|er det (?:okay|ok|fint|i orden)|lyder det (?:godt|fint|okay)|lyder godt|skal|jeg|vi|at|så|sådan|og|bare|det|den|dem|de|dit|din|dine|på|til|op|ned|ind|om dagen|i dag|begge|alle(?: tre)?|sætte?|gemme?|tilføje?|logge|gøre?|ændre?|hæve?|sænke?|lægge?|flytte?|for dig)(?![\p{L}\d])/giu;
const UNITS = /^(?:kcal|calories?|kalorier|g|grams?|gram|ml|l|lit(?:er|re)s?|kg)$/iu;
/** the words of a sentence, with "one eighty" and "2,200" as numbers */
const wordsIn = (text: string, without = /$^/gu): string[] => mergeNumberWords(text.toLowerCase().replace(/(?<=\p{L})-(?=\p{L})/gu, ' ').split(/\s+/u)).join(' ').replace(/(\d)[.,](?=\d{3}(?!\d))/gu, '$1').replace(/(\d)(?=\p{L})/gu, '$1 ').replace(without, ' ')
  .split(/[^\p{L}\d.]+/u).map((w) => w.replace(/^\.+|\.+$/gu, '')).filter(Boolean).map((w) => String(NUMBER_WORDS[w] ?? w)).join(' ')
  // "twenty one fifty", "twenty two hundred"
  .replace(/(?<![\d.])([1-9]\d) (?:(\d\d)|1(00)|hundred)(?![\d.])/gu, (_, a: string, b?: string, c?: string) => a + (b ?? c ?? '00')).replace(/(\d+(?:\.\d+)?) (thousand|tusind)/gu, (_, n: string) => String(Number(n) * 1000)).split(' ').filter(Boolean);
/** Is this word of a question about that change: its name, or its own number? */
const isOf = (o: { label: string; proposal: Proposal }, word: string): boolean => {
  const p = o.proposal;
  if (p.name === 'set_target') return targetWords[p.key].test(word) || Number(word) === p.value || (p.key === 'waterMl' && (Number(word) * 1000 === p.value || /^(?:drink|drikke?)$/u.test(word)));
  return !/^(?:logged|kcal|protein)$/u.test(word) && wordsIn(o.label).includes(word);
};

/** a change that takes something away is asked with other words: "want me to skip those?" */
const LESS = /^(?:shorter|version|skip|drop|cut|trim|remove|take|out|springe?|droppe?|skære?|fjerne?|over|væk|ud)$/u;
const takesAway = ({ proposal: p }: { proposal: Proposal }): boolean => p.name === 'skip_sessions' || p.name === 'shorten_workout' || (p.name === 'change_plan' && p.steps.every((x) => /^(?:remove|off|numbers)$/u.test(x.change)));
/** Do these words name the whole change? "Skip the incline press?" is half of "one set of overhead press; no incline press". */
const whole = (o: { label: string }, words: readonly string[]): boolean => {
  const parts = o.label.split('; ').map((x) => wordsIn(x));
  return parts.length < 2 || parts.every((x, i) => words.some((w) => x.includes(w) && !parts.some((y, k) => k !== i && y.includes(w))));
};

/**
 * What a yes aloud surely answers: of all that waits, what the Coach's last question asked for. Sure means that every word of
 * the question is one to ask with, or one of the change itself; "ready for three sets of bench?" holds other words, so then it
 * is nothing, and the Coach's model reads the yes. A question that names nothing ("sound good?") is about the words right
 * before it: in the same breath, else in `before`.
 */
export function askedAbout<T extends { label: string; proposal: Proposal }>(waiting: readonly T[], said: string, before = ''): T[] {
  const questions = sentencesOf(said).filter((x) => x.includes('?'));
  if (questions.length !== 1) return [];
  const left = wordsIn(questions[0], ASKING).filter((w) => (!UNITS.test(w) || waiting.some((x) => isOf(x, w))) && !(LESS.test(w) && waiting.every(takesAway)));
  // "your target" is any of them
  const its = left.filter((w) => !/^(?:targets?|mål(?:et|ene)?)$/u.test(w));
  if (its.length) return its.every((w) => waiting.some((x) => isOf(x, w))) ? waiting.filter((x) => its.some((w) => isOf(x, w)) && whole(x, its)) : [];
  if (left.length) return waiting.filter((x) => x.proposal.name === 'set_target');
  const about = sentencesOf(said).filter((x) => !x.includes('?')).join(' ').trim() || before;
  // a target spoken of with some other number is another matter: "55 grams of protein in"
  const words = wordsIn(about), figures = words.filter((w) => /^\d/u.test(w)), targets = waiting.filter((x) => x.proposal.name === 'set_target');
  const other = figures.length > 0 && !figures.some((w) => targets.some((x) => isOf(x, w)));
  return isChoice(waiting, about) ? [] : waiting.filter((x) => (x.proposal.name === 'set_target' ? !other && words.some((w) => isOf(x, w)) : words.some((w) => !/^\d/u.test(w) && isOf(x, w)) && whole(x, words)));
}

/** "Either 180 protein or 2,200 calories, one of them is enough": one yes can't mean both. "Half a kilo or so a week" is no choice. */
export function isChoice(waiting: readonly { label: string; proposal: Proposal }[], said: string): boolean {
  return sentencesOf(said).some((x) => {
    const [first, ...rest] = x.split(/(?<!\p{L})(?:or|eller)(?!\p{L})/iu);
    return rest.length > 0 && (x.includes('?') || waiting.some((a) => names(a, first) && waiting.some((b) => !names(b, first) && names(b, rest.join(' ')))));
  });
}

/** "want the target at 180?" "yeah": the Coach asked for exactly this change, of this target to this number */
export function askedFor(p: Proposal, before = ''): boolean {
  if (p.name !== 'set_target' || !/\?|say the word|if you(?:['’]d)? (?:want|like|say)|hvis du (?:vil|siger)|bare sig til/iu.test(before)) return false;
  const keys = (Object.keys(targetWords) as TargetKey[]).filter((k) => targetWords[k].test(before));
  const question = before.split(/(?<=[.!?])\s+/u).filter((x) => x.includes('?')).join(' ');
  // "2,000 calories and 170 protein. Want me to set that?": the numbers stand before the question
  const asked = numbersIn(question).length ? question : before;
  return targetWords[p.key].test(asked === before || keys.length > 1 ? asked : before) && [...numbersIn(asked), ...(p.key === 'waterMl' ? millilitres(asked) : [])].includes(p.value);
}

function targetScope(p: Extract<Proposal, { name: 'set_target' }>, text: string): ScopeDecision {
  if (!targetCommand.test(text.trim())) return 'preview';
  // as it is said aloud: "to one eighty", "to three litres"
  const digits = mergeNumberWords(text.split(/\s+/u)).join(' ').replace(/(\p{L}+)(?=\s+lit(?:er|re)s?(?!\p{L}))/giu, (w) => String(NUMBER_WORDS[w.toLowerCase()] ?? w));
  const clauses = digits.split(/\s+(?:and|og)\s+|[;.!?](?!\d)/iu);
  const own = clauses.filter((s) => targetWords[p.key].test(s));
  if (!own.length) return 'mismatch';
  const scoped = own.some((s) => {
    const values = p.key === 'waterMl' && millilitres(s).length ? millilitres(s) : numbersIn(s);
    // In a "from A to B" request B is the proposed target.
    return values.at(-1) === p.value && (values.length === 1 || (values.length === 2 && /\b(?:from|fra)\s+\d/iu.test(s))) &&
      !/\b(?:by|med)\s+\d|\b(?:not|never|ikke|ikke ændre|keep|already|is|was|er|var|behold)\b|don['’]t/iu.test(s) &&
      !Object.entries(targetWords).some(([key, re]) => key !== p.key && re.test(s));
  });
  return scoped ? 'allow' : own.some((s) => numbersIn(s).length) ? 'mismatch' : 'preview';
}

const foodWords = (s: string) => norm(s).replace(/[^\p{L}\s]/gu, ' ').split(/\s+/u).filter((w) => w && !['a','an','the','of','this','that','one','mit','min','den','det'].includes(w)).map((w) => w.replace(/s$/u, ''));
function sameFood(a: string, b: string): boolean {
  const x = foodWords(a), y = foodWords(b);
  return x.length > 0 && x.join(' ') === y.join(' ');
}
interface RecipeShare { dish: string; eaten: number; total: number; ingredients: string }
const recipeSentence = /^(?:(?:please|can you|could you|kan du|vil du)\s+)?(?:log|record|add|registrer|tilføj)\s+([\p{L}\d-]+)\s+(?:out of|of|af)\s+([\p{L}\d-]+)\s+(?:portions?|servings?|portioner)\s+(?:from|of|fra|af)\s+(?:(?:my|our|the|min|mit|vores|den)\s+)?([^:;.!?]{2,80}):\s*(.+)$/iu;

/** The person names a dish, recipe amounts and how many of its servings to enter. */
export function requestedRecipe(text: string): RecipeShare | undefined {
  const match = recipeSentence.exec(text.trim());
  if (!match) return;
  const count = (word: string) => NUMBER_WORDS[norm(word)] ?? Number(word);
  return { dish: match[3].trim(), eaten: count(match[1]), total: count(match[2]), ingredients: match[4] };
}

function recipeScope(recipe: RecipeShare, p: Extract<Proposal, { name: 'log_food' }>): ScopeDecision {
  if (!Number.isSafeInteger(recipe.total) || !Number.isSafeInteger(recipe.eaten) || recipe.eaten < 1 ||
      recipe.eaten > recipe.total || p.unit !== 'portion' || p.amount !== recipe.eaten) return 'recipe-mismatch';
  const ingredients = parseFood(recipe.ingredients);
  if (!ingredients.rows.length || ingredients.unread.length) return 'recipe-mismatch';
  const dish = tokens(recipe.dish);
  const allowed = new Set([...dish, ...ingredients.rows.flatMap(row => tokens(row.query))]);
  const name = tokens(p.food).filter(word => !['and', 'og', 'homemade', 'hjemmelavet'].includes(word));
  // A descriptive model name must still be this dish and contain only ingredients supplied by the person.
  return dish.length && dish.every(word => name.includes(word)) && name.every(word => allowed.has(word)) ? 'allow' : 'recipe-mismatch';
}

function relativeAmount(text: string): number | undefined {
  if (/\b(?:halve|halvér)\b/iu.test(text) || /\b(?:half (?:of )?(?:what I (?:logged|entered)|the amount I (?:logged|entered))|half as much as I (?:logged|entered)|halvdelen af (?:det|den mængde),? jeg (?:loggede|registrerede))\b/iu.test(text)) return 0.5;
  if (/\b(?:double (?:my|the)|fordobl)|\b(?:twice (?:what I (?:logged|entered)|the amount I (?:logged|entered))|dobbelt så meget som jeg (?:loggede|registrerede))\b/iu.test(text)) return 2;
  if (/\b(?:a|one) quarter (?:of )?what I (?:logged|entered)\b/iu.test(text)) return 0.25;
}
function foodScope(p: Extract<Proposal, { name: 'log_food' | 'fix_food' }>, text: string, records: AnyRecord[], today: string, recipe?: RecipeShare): ScopeDecision {
  if (/\b(?:did not eat|didn['’]t eat|never ate|haven['’]t (?:had|eaten)|didn['’]t have|ikke spist|spiste ikke|har ikke fået)\b/iu.test(text)) return 'mismatch';
  const entry = p.name === 'fix_food' ? records.find((r): r is FoodLog => r.kind === 'food' && r.id === p.foodId && !r.deleted) : undefined;
  const name = p.name === 'log_food' ? p.food : entry?.name;
  if (!name) return 'mismatch';
  if (recipe && p.name === 'log_food') return recipeScope(recipe, p);
  if (p.name === 'log_food' && p.unit === 'portion' && /\b(?:bowl|plate|skål|tallerken)\b/iu.test(text) &&
      /(?:no idea|don['’]t know|not sure|ved ikke|aner ikke)[^.!?]{0,80}?(?:size|how (?:big|large|much)|størrelse|hvor (?:stor|meget))/iu.test(text)) return 'unclear-portion';
  if (entry) {
    if (mealDay(text, today) !== today) return 'mismatch';
    const meal = namedMeal(text);
    const dayStartHour = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.dayStartHour ?? 0;
    const entries = records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted &&
      (r.day ?? dayKeyAt(r.at, r.tz, dayStartHour)) === today && (!meal || r.meal === meal));
    const candidates = entries.filter(r => sameFood(r.name, name));
    if (!candidates.some(r => r.id === entry.id)) return 'mismatch';
    if (candidates.length > 1) return 'ambiguous-food';
    const ratioClauses = (text.match(/[^.!?;]+[.!?;]*/gu) ?? []).filter(clause => relativeAmount(clause) !== undefined);
    if (ratioClauses.length) {
      const phrase = ratioClauses[0];
      if (ratioClauses.length !== 1 || /[?]|\b(?:if|maybe|might|or|not|never|possibly|probably|unsure|whether|should|hvis|måske|eller|ikke|usikker|burde)\b|n['’]t/iu.test(phrase)) return 'mismatch';
      const ratio = relativeAmount(phrase)!;
      // Bind the proportion to the named entry in the correction clause, before reading its stored amount.
      const subject = text.split(/[.!?;]+/u).find(part => /\b(?:fix|correct|change|halve|double|ret|halvér|fordobl)\b/iu.test(part));
      if (!subject) return 'mismatch';
      const words = ' ' + foodWords(subject).join(' ') + ' ';
      const named = entries.filter(r => words.includes(' ' + foodWords(r.name).join(' ') + ' '));
      if (!named.some(r => r.id === entry.id)) return 'mismatch';
      if (named.length !== 1) return 'ambiguous-food';
      return Math.abs(entry.portion.amount * ratio - p.amount) < 0.00001 ? 'allow' : 'mismatch';
    }
  }
  const body = text.replace(dates, '').replace(/^(?:.*?\b(?:log|record|add|track|ate|had|drank|drak|spiste|fik|registrer|tilføj)\s+(?:jeg\s+)?|(?:no|actually|nej|faktisk)[, ]+)/iu, '')
    .replace(/\b(?:that |som )?(?:I|jeg) (?:just |lige )?(?:ate|spiste)\b/giu, '').replace(/\b(?:at|til|for) (?:lunch|dinner|breakfast|snack|frokost|aftensmad|morgenmad)\b/giu, '').replace(/[.!?]$/u, '').trim();
  const rows = parseFood(body).rows;
  const matches = rows.filter((row) => sameFood(row.query, name));
  const unit = p.name === 'log_food' ? p.unit : entry!.portion.unit;
  if (matches.length) return matches.some((row) => row.amount === p.amount && (row.dim === unit || row.dim === 'count' && (unit === 'piece' || unit === 'portion'))) ? 'allow' : 'mismatch';
  // The portion gate also recognizes a singular definite item or a half the speaker just ate.
  const words = foodWords(name);
  // "log 150 g of it": the talk says which food, his words say how much
  const it = p.name === 'log_food' ? /^(\d+(?:[.,]\d+)?)\s*(g|ml)\s+(?:of|af)\s+(?:it|that|this|den|det|dette)$/iu.exec(body.replace(/[,;]?\s*(?:and |og |with |med )?\d+(?:[.,]\d+)?\s*(?:kcal|calories|kalorier|g (?:of )?protein)(?!\p{L})/giu, '').trim()) : null;
  if (it) return numbersIn(it[1])[0] === p.amount && it[2].toLowerCase() === unit ? 'allow' : 'mismatch';
  if (!words.length || !words.every((w) => foodWords(body).includes(w))) return 'mismatch';
  if (p.name === 'log_food' && p.unit === 'piece') {
    if (/\b(?:the half|halvdelen)\b/iu.test(text)) return p.amount === 0.5 ? 'allow' : 'mismatch';
    if (/\b(?:the|this|den|det)\b/iu.test(text) && /\b(?:just ate|lige spiste)\b/iu.test(text)) return p.amount === 1 ? 'allow' : 'mismatch';
  }
  // An amount given after the named food ("pasta, 200 g") is as exact as one given before it.
  const measures = [...body.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|dl|l)\b/giu)];
  if (measures.length === 1 && !/\b(?:and|og|plus)\b/iu.test(body)) {
    const [, n, u] = measures[0];
    const ml = !['g','kg'].includes(u.toLowerCase());
    const amount = Number(n.replace(',', '.')) * ({ kg: 1000, l: 1000, dl: 100, cl: 10 }[u.toLowerCase()] ?? 1);
    return amount === p.amount && unit === (ml ? 'ml' : 'g') ? 'allow' : 'mismatch';
  }
  return 'preview';
}

/** The words a calendar request may hold besides its days and routines, and still be read as plain. */
const PLAIN = /^(?:move|skip|cancel|pause|drop|just|only|this|my|the|next|from|to|on|instead|no|wait|please|can|you|will|could|me|workout|session|training|plan|days?|weeks?|all|keep|of|rest|and|reschedule|flyt|ryk|spring|over|bare|kun|min|mit|den|det|næste|fra|til|på|træning|pas|passet|kan|du|vent|nej|tak|uge|uges|ugen|denne|workouts|sessions|træninger|passene)$/u;

/** The only words besides two days and a routine with which a skip may act on every session between those days. */
const SPAN_ASK = /^(?:skip|cancel|pause|drop|aflys|spring|over|please|could|can|will|you|kan|vil|du|my|mine|min|mit|the|all|alle|from|fra|on|på|workouts?|sessions?|training|træning|træninger|pas|passet|passene|tak)$/u;

/**
 * Told to change the plan in his own words ("no training today, I'm sick", "springer ben over på lørdag"): the model read which session he
 * means. It still has to touch a day he named, for a move every day he named has to belong to one of the changes, and a session he named is the one there.
 */
export function planFits(p: Extract<Proposal, { name: 'skip_sessions' | 'move_session' }>, all: Proposal[], text: string, today: string, records: AnyRecord[]): boolean {
  const said = comingDays(text, today), plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  if (!said || !plan || p.from < today || diffDays(p.to, today) > 14) return false;
  // each day on its own, not in order: "legs on Friday, I can't on Thursday"
  const days = mentionedDays(absoluteOffsets(text, today), today, 'future');
  const touched = all.flatMap((x) => (x.name === 'skip_sessions' || x.name === 'move_session' ? [x.from, x.to] : []));
  // "skip Saturday, and don't push it to Sunday": Sunday is no change, and Saturday is said
  const own = days.filter((d) => d === p.from || d === p.to);
  if (days.length && (!own.length || !(days.every((d) => touched.includes(d)) || (p.name === 'skip_sessions' && days.includes(p.from))))) return false;
  const there = routineOn(plan, p.from);
  // a sport of that day ("skip wrestling next Tuesday"): the one he names, or the only thing there is
  const sports = dayPlan(records, p.from, today).items.flatMap((i) => i.sport ?? []);
  if (p.name === 'skip_sessions' && !there && sports.length) {
    const said = sportNamed(text);
    return said ? sports.includes(said) : !p.routine;
  }
  const named = records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && foodWords(r.name).length > 0 && new RegExp(`(?<![\\p{L}])${norm(r.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(text));
  return !!there && (!named.length || all.length > 1 || named.some((r) => r.id === there));
}

function calendarScope(p: Extract<Proposal, { name: 'skip_sessions' | 'move_session' }>, text: string, today: string, records: AnyRecord[], correctionFrom?: string): ScopeDecision {
  if (recurring.test(text)) return 'recurring';
  const said = text;
  const clauses = text.split(/(?<=[.!?])\s+/u).filter((part) =>
    /^(?:(?:please|can you|will you|could you|kan du|vil du)\s+)*(?:move|reschedule|skip|cancel|pause|drop|flyt|ryk|aflys|spring)\b/iu.test(part.trim()));
  if (clauses.length === 1) {
    // a day named in another sentence ("Skip Pull this week. Tuesday and Thursday only.") may narrow it: preview
    if ([...said.matchAll(dates)].length !== [...clauses[0].matchAll(dates)].length) return 'preview';
    text = clauses[0];
  }
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  if (!plan) return 'preview';
  const routines = records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted);
  const mentioned = routines.filter((r) => foodWords(r.name).length && new RegExp(`(?<![\\p{L}])${norm(r.name).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}(?![\\p{L}])`, 'iu').test(text));
  const named = new Set(mentioned.map((r) => r.id));
  text = absoluteOffsets(text, today);
  // "legs on Friday instead of Thursday": the new day is said first
  const swapped = p.name === 'move_session' && /(?:instead of|rather than|i stedet for|frem for)\s+(?:on |på |om )?\p{L}+[.!?]*\s*$/iu.test(text);
  const days = mentionedDays(text, today, 'future', p.name === 'move_session' && !swapped);
  if (swapped) days.reverse();
  if (days.some((d) => !isDayKey(d)) || !isDayKey(p.from) || !isDayKey(p.to) || p.from < today || diffDays(p.to, today) > 42) return 'mismatch';
  const leftover = mentioned.reduce((words, routine) => words.replaceAll(norm(routine.name), ' '), norm(text).replace(dates, ' '));
  const wordsOf = (t: string) => t.replace(/['’]s\b/gu, ' ').replace(/[^\p{L} ]/gu, ' ').split(/\s+/u).filter(Boolean);
  const unknown = wordsOf(leftover).some((word) => !PLAIN.test(word));
  if (p.name === 'move_session') {
    if (NEXT_WEEKDAY.test(text)) return 'preview';
    if (days.length > 2 || !days.length) return 'preview';
    if (p.to !== days.at(-1)) return 'mismatch';
    if (days.length === 2 && p.from !== days[0]) return 'mismatch';
    if (named.size && !named.has(routineOn(plan, p.from) ?? '')) return 'mismatch';
    if (days.length === 2 || p.from === correctionFrom) return unknown ? 'preview' : 'allow';
    if (named.size !== 1) return 'preview';
    const next = Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => named.has(routineOn(plan, d) ?? ''));
    return next.length === 1 && next[0] === p.from ? 'allow' : 'preview';
  }
  const whole = /\b(?:all|everything|every session|alle|alt)\b/iu.test(text);
  if (p.routine ? !mentioned.some((r) => r.id === p.routine || norm(r.name) === norm(p.routine!)) : named.size > 0) return 'mismatch';
  const inRange = (d: string) => d >= p.from && d <= p.to;
  const affected = (d: string) => { const r = routineOn(plan,d); return !!r && (!p.routine || named.has(r)); };
  if (days.length) {
    if (days.length === 1) {
      const d = days[0];
      if (!inRange(d) || !affected(d)) return 'mismatch';
      for (let x = p.from; x <= p.to; x = addDays(x,1)) if (x !== d && affected(x)) return 'mismatch';
      return unknown && !named.size ? 'preview' : 'allow';
    }
    // two days are two days ("skip Pull Monday and Friday" keeps Wednesday's), unless only span words stand between
    // them ("Monday to Friday", "mandag til og med fredag", "Mon-Fri"); otherwise a session between them shows a preview
    const marks = [...text.matchAll(dates)];
    const joint = marks.length === 2 ? text.slice(marks[0].index! + marks[0][0].length, marks[1].index) : '';
    const span = /^\s*(?:(?:to|through|thru|until|till|up to|til|og med|indtil)\s*)+$|^\s*[-–]\s*$/iu.test(joint)
      // and nothing else said anywhere in the message that could narrow it: exactly these two days, no number ("only
      // 2"), and only the words of a plain span request ("Could you skip all workouts from Tuesday through Thursday?");
      // "only the next", "keep Wednesday", "except the middle one" all show a preview. A preview costs a tap; a wrong
      // skip costs a workout.
      && (() => {
        const whole = absoluteOffsets(said, today);
        const [a, b, ...more] = [...whole.matchAll(dates)];
        if (!a || !b || more.length) return false;
        // the span words count once, between the days ("to" elsewhere can be Danish for two)
        const rest = whole.slice(0, a.index! + a[0].length) + ' ' + whole.slice(b.index!);
        const all = mentioned.reduce((w, routine) => w.replaceAll(norm(routine.name), ' '), norm(rest).replace(dates, ' '));
        const words = wordsOf(all);
        // one ask: "… Cancel the skip." is two
        return !/\d/u.test(all) && words.every((w) => SPAN_ASK.test(w)) && words.filter((w) => /^(?:skip|cancel|pause|drop|aflys|spring)$/u.test(w)).length === 1;
      })();
    let between = false;
    for (let x = addDays(p.from, 1); x < p.to; x = addDays(x, 1)) if (affected(x)) between = true;
    return days.length === 2 && days[0] === p.from && days[1] === p.to && (named.size > 0 || whole) && (span || !between) ? 'allow' : 'preview';
  }
  const start = startOfWeek(today, records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.weekStart ?? 1);
  const nextWeek = /\b(?:next week|næste uge)\b/iu.test(text);
  if (nextWeek || /\b(?:this week|denne uge)\b/iu.test(text)) {
    const first = nextWeek ? addDays(start, 7) : today;
    const end = addDays(start, nextWeek ? 13 : 6);
    if (p.from < first || p.to > end) return 'mismatch';
    for (let d = first; d <= end; d = addDays(d, 1)) if (affected(d) && !inRange(d)) return 'mismatch';
    const plural = /\b(?:sessions|workouts|træninger|passene)\b/iu.test(text);
    return (named.size || whole || plural) && !unknown ? 'allow' : 'preview';
  }
  if (/\b(?:for (?:a|one|the next) month|i en måned|den næste måned)\b/iu.test(text)) {
    return p.from === today && diffDays(p.to,p.from) >= 27 && diffDays(p.to,p.from) <= 30 && (named.size || whole) ? 'allow' : 'preview';
  }
  return 'preview';
}

export function commandScope(p: Proposal, text: string, today: string, records: AnyRecord[], correctionFrom?: string, recipe = p.name === 'log_food' ? requestedRecipe(text) : undefined): ScopeDecision {
  switch (p.name) {
    case 'move_session': case 'skip_sessions': return calendarScope(p,text,today,records,correctionFrom);
    case 'set_target': return targetScope(p,text);
    case 'log_food': case 'fix_food': return foodScope(p, text, records, today, recipe);
    case 'log_weight': case 'log_water': {
      const measures = requestedMeasurements(text).filter(measure => measure.name === p.name);
      if (!measures.length) return 'preview';
      return measures.some((measure) => (measure.name === 'log_water' && p.name === 'log_water' && measure.ml === p.ml) ||
        (measure.name === 'log_weight' && p.name === 'log_weight' && measure.kg === p.kg)) ? 'allow' : 'mismatch';
    }
    // the only water or weigh-in today that this can mean, with an amount he said; anything else shows the button first
    case 'fix_log': return p.amount !== undefined && (numbersIn(text).includes(p.amount) || millilitres(text).includes(p.amount)) &&
      records.filter((r) => !r.deleted && r.kind === records.find((x) => x.id === p.entryId)?.kind && r.day === today).length === 1 ? 'allow' : 'preview';
    default: return 'allow';
  }
}
