/**
 * What the phone can log itself, without an AI and without internet: "200 g skyr", "jeg har drukket en halv liter vand",
 * "I weigh 94.4", "brydning 90 min i går", "undo". The same checked actions and the same Undo as the Coach's own.
 *
 * It answers only when the whole sentence is a report of something that happened and every part of it is certain. A
 * question, a plan, a "maybe" or one word left over goes to the Coach. Without a key there is no Coach to ask, so then
 * it asks back itself where a short question settles it (`noKey`). Notes: docs/coach/IN-APP.md "Without a key".
 */
import type { Action, AnyRecord, Bodyweight, Water } from '../engine/model';
import type { Engine } from '../engine/engine';
import { samePractice } from '../engine/log';
import { ACTIVITY_NAMES, activityWords, logActivity } from '../engine/logActivity';
import type { Activity } from '../engine/model';
import { understand } from '../engine/parse';
import { BOTTLE_ML, GLASS_ML } from '../engine/parse/body';
import type { FoodRow, Quantity } from '../engine/parse/food';
import { readSport } from '../engine/parse/sport';
import { mergeDecimals, mergeNumberWords, tokens } from '../engine/parse/words';
import { dayKeyAt, diffDays } from '../engine/time';
import { pickOf, scale, measure } from '../food/log';
import { isNamed } from '../food/search';
import { bareCount, foodAnywhere, isKindOf, readSurely, sameSize } from '../food/sure';
import type { Food } from '../food/types';
import { activityInput, mealAt, type Meal, type Proposal } from './actions';
import { askedAbout, isChoice, offersThat } from './command-scope';
import { accepts, EITHER, type ModelReply, type Offer, OFFERS } from './coach';
import { logDate } from './log-date';
import { sentencesOf } from './language';
import { bodyReading } from './untrusted';
import type { SetContext } from './set-log';

type Act = ModelReply['actions'][number];
type Lang = 'en' | 'da';
/** A food question the phone asked itself: what the answer completes. */
export interface OpenPick { actions: Act[]; row: FoodRow; foods: string[]; grams?: true; meal?: Meal; day: string; said: string; about?: true }
interface TalkSoFar extends SetContext { pending: Offer[]; lastDid: string[]; openPortion?: { foods: string[] }; convo: { role: string; text: string }[]; openPick?: OpenPick; lastActions?: string[] }
export interface LocalContext { e: Engine; talk: TalkSoFar; now: number; tz: string; lang: Lang; today: string; noKey: boolean; /** said to the live voice */ voice?: boolean }

const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])';
const whole = (list: string, flags = 'iu') => new RegExp(`${W0}(?:${list})${W1}`, flags);
const n = (v: number, lang: Lang, digits = 1) => v.toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB', { maximumFractionDigits: digits });
export const dayText = (day: string, lang: Lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'da' ? 'da-DK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// ── the sentence ─────────────────────────────────────────

/** Not a report: a question, a wish, a plan, a habit, a doubt or a "not". */
const NOT_A_REPORT = whole("not|never|no|n['’]t|\\p{L}+n['’]t|without|ikke|aldrig|intet|nej|uden at|if|hvis|want|wanna|wants|would|could|should|shall|will|i['’]ll|going to|gonna|need|needs|let['’]s|lad os|vil|ville|skal|skulle|kan|kunne|bør|burde|plan|planning|planlægger|planlagde|goal|target|mål|målet|maybe|perhaps|might|must|have to|has to|had to|got to|gotta|supposed to|try to|trying|skylder|nødt til|måske|vist|think|tror|synes|guess|gætter|tomorrow|i morgen|overmorgen|later|senere|usually|normally|often|always|plejer|normalt|ofte|altid|every|each|daily|hver|dagligt|per day|a day|pr\\.? dag|per dag|om dagen|om ugen|a week|remind|husk|instead|i stedet|or|eller|actually|faktisk|than|less|more|mere|mindre|almost|næsten|recipe|opskrift|friend|wife|husband|girlfriend|boyfriend|ven|veninde|kæreste|kone|mand|how|what|when|why|which|who|hvor|hvordan|hvad|hvornår|hvorfor|hvilken|hvem|(?:did|do|have|had|am|was|were) (?:i|we)");
/** "har jeg løbet i dag" opens a question; "i dag har jeg løbet 5 km" is a report. */
const ASKS = /^(?:har|løb|spiste|drak|fik|trænede|cyklede|gik|var|vejede|vejer)\s+(?:jeg|vi)(?!\p{L})/iu;
const START = /^(?:(?:hey|hi|hej|oh|øh|uh|um|well|hov|by the way|forresten|ok|okay|alright|yo|så|so|nå|coach|aven|please|venligst|lige|just|and|og|also|også)(?=[\s,!])[\s,!]*)+/iu;
const ASK_TO = /^(?:can you|could you|will you|would you|kan du|vil du|gider du|kunne du)\s+(?:please\s+|lige\s+|venligst\s+)?/iu;
const COMMAND = /^(?:logg?e?|add|track|record|register|registrere?|tilføje?|skrive?|note|notere?|notér|save|gemme?|put me down for|put)\s+(?:(?:down|ned|ind|in|at|that|på)\s+)*(?=\S)/iu;
const END = /[\s,]*(?:please|plz|tak|thanks|thank you|cheers|exactly|præcis|(?:to|in|on) (?:my|the) (?:log|diary)|(?:til|i) (?:min )?(?:log|loggen|dagbog)|for me|for mig)\s*$/iu;

/** Where or beside what it happened. It changes nothing about the log. */
const WHERE = whole("on (?:the|my) way (?:home|here|back|to (?:school|work|class|the gym|practice|training))|på vej (?:hjem|herhen|(?:i|til|på) (?:skole|skolen|arbejde|træning|gymmet))|on the (?:bus|train)|i (?:bussen|toget|skolen|gymmet)|at (?:home|work|school|the gym)|in the gym|hjemme|derhjemme|på arbejde|before breakfast|før morgenmad|(?:before|after) (?:school|class|work|practice|training|the gym)|(?:før|efter) (?:skole|skolen|arbejde|træning|træningen)", 'giu');
/** The same thing said in more ways than the readers know, made plain. Only words that mean exactly that. */
const PLAINLY: [RegExp, string][] = [
  [WHERE, ' '], [/(?<!\p{L})ét(?!\p{L})/giu, 'et'], [/(?<!\p{L})én(?!\p{L})/giu, 'en'], [whole('i går aftes', 'giu'), 'i aftes'], [whole('her til morgen', 'giu'), 'i morges'],
  [whole('halvande[nt](?! times?(?!\\p{L}))', 'giu'), '1.5'], [whole('et par|a couple(?: of)?', 'giu'), 'ca 2'], [/(?<![\d.,])(\d{1,2})[.,](\d{3})(?=\s*(?:ml|g|gr|gram|grams|m|meters?|metres?)(?!\p{L}))/giu, '$1$2'],
  [whole('(?:a|1|one) (?:lit(?:re|er)|l) and a half(?: of)?', 'giu'), '1.5 l'], [whole('(?:a |en )?(?:quarter(?: of a)?|kvart) lit(?:re|er)(?: of)?', 'giu'), '250 ml'], [whole('trekvart liter', 'giu'), '750 ml'],
  [/^(?:i |jeg )?(?:just )?weighed (?:myself|in)(?: at)?(?!\p{L})/iu, 'weighed'], [/^(?:(?:my|today['’]s|min|dagens|morning) )*(?:weigh[- ]?in|vejning)(?: (?:was|is|var|er|at|på))?(?!\p{L})[\s:]*/iu, 'weight '],
];

/** The report without its politeness, and whether it was an order to log ("log …"). Nothing for a question. */
function report(text: string): { body: string; command: boolean } | undefined {
  // "fireoghalvfems komma fire" → 94.4: dictation doesn't always write the number itself
  let t = mergeDecimals(mergeNumberWords(text.normalize('NFKC').trim().split(/\s+/)).join(' '));
  t = t.replace(START, '');
  const polite = ASK_TO.exec(t);
  if (polite) t = t.slice(polite[0].length);
  const command = COMMAND.exec(t);
  if (/\?/u.test(t) && !(polite && command)) return;
  if (polite && !command) return;
  if (command) t = t.slice(command[0].length);
  for (const [said, plain] of PLAINLY) t = t.replace(said, plain);
  t = t.replace(/\s+/gu, ' ').trim();
  t = t.replace(/[?!.\s]+$/u, '');
  for (let was = ''; was !== t;) { was = t; t = t.replace(END, '').replace(/[!.\s,]+$/u, ''); }
  // "-5 km" is a slip, never 5 km (Codex); "brydning - 90 min" is only a dash
  if (/(?<!\S)[-−–]\d/u.test(t)) return;
  // "it was 500 ml water" corrects something; it isn't a new glass
  if (!t || NOT_A_REPORT.test(t) || /^(?:it|that|this|det|den)\s+(?:was|is|var|er)(?!\p{L})/iu.test(t) || ASKS.test(t)) return;
  return { body: t, command: !!command };
}

/** "…, and I drank …" starts something new; "2 eggs and a banana" is one list. */
const VERBS = "ate|eaten|had|drank|weigh|weighed|weighing|wrestled|ran|jogged|walked|cycled|biked|swam|rowed|trained|spiste|spist|fik|fået|drak|drukket|vejer|vejede|vejet|vægt|weight|bodyweight|løb|løbet|cyklede|cyklet|svømmede|svømmet|trænede|trænet|gik|gået|har";
const CLAUSE = new RegExp(`\\s*[.;\\n]+\\s+|\\s*(?:,|,?\\s+(?:and|og|then|så|bagefter))\\s+(?=(?:(?:i|i['’]ve|jeg|then|så|also|også|my|min)\\s+)*(?:${VERBS})${W1})`, 'iu');

// ── one part of it ───────────────────────────────────────

const PART_OF_DAY = whole("this morning|i morges|her til morgen|earlier today|tidligere i dag|this afternoon|i eftermiddags?|i formiddags?|just now|right now|lige nu|now|nu|lige|just|already|allerede", 'giu');
/** A day said by its distance from today. */
const NAMED_DAY = whole('today|tomorrow|yesterday|last night|this morning|i dag|i morgen|i går|i aftes|i nat|i morges');
/** Between midnight and the hour the app's day starts, "yesterday" and "tomorrow" are a day off from the app's today. */
export const dayInDoubt = (c: Pick<LocalContext, 'now' | 'tz' | 'today'>, text: string) => dayKeyAt(c.now, c.tz, 0) !== c.today && NAMED_DAY.test(text);
const MORNING = whole('this morning|i morges|her til morgen');
const ABOUT = whole('about|around|roughly|approximately|approx\\.?|ca\\.?|cirka|circa|omkring|sådan cirka', 'giu');
const MEAL: [RegExp, Meal][] = [['breakfast', 'breakfast|morgenmad|morgenmaden'], ['lunch', 'lunch|frokost|frokosten'], ['dinner', 'dinner|supper|aftensmad|aftensmaden'], ['snack', 'snack|a snack|mellemmåltid|et mellemmåltid']]
  .map(([meal, w]) => [new RegExp(`^(?:(?:for|til|to|as|som)\\s+)?(?:(?:my|min|mit|today['’]s|dagens)\\s+)?(?:${w})(?:\\s+(?:was|var))?\\s*[:,]?\\s+|\\s+(?:for|to|til|at|in|with|as|som|ved|i)\\s+(?:(?:my|min|mit|the)\\s+)?(?:${w})$`, 'iu'), meal as Meal]);
/** "I ate", "I've just had", "har jeg spist", "I'm having": said so, it was eaten or drunk. */
const EATEN = /^(?:(?:(?:i|jeg|i['’]ve|i['’]m)\s+)?(?:(?:have|har|just|lige|also|også|am)\s+)*(?:ate|eaten|had|having|eating|drinking|drank|drunk|spiste|spist|fik|fået|drak|drukket|indtog|taget)(?:\s+(?:jeg|just|lige|også))?|har\s+jeg\s+(?:lige\s+)?(?:spist|drukket|fået|taget))\s+/iu;
/** The meal a report opens with ("for breakfast I ate …"): it holds for what follows, until a clause says its own time. */
const openingMeal = (t: string): Meal | undefined => (/^(?:this morning|i morges|her til morgen)(?!\p{L})/iu.test(t) ? 'breakfast' : MEAL.find(([re]) => /^\S/u.test(re.exec(t)?.[0] ?? ''))?.[1]);
const OWN_TIME = whole('this afternoon|i eftermiddags?|i formiddags?|earlier today|tidligere i dag|just now|right now|lige nu|now|nu');
const WATER = /^(?:(?:tap|cold|still|sparkling|mineral|koldt|plain|almindeligt)\s+)?(?:water|vand|postevand|danskvand|mineralvand|isvand)$/iu;

type Unclear = { ask: 'which' | 'grams'; row: FoodRow; foods: Food[] } | { ask: 'unknown'; row: FoodRow } | { ask: 'rest'; words: string[] } | { ask: 'kilos'; kg: number } | { ask: 'weight' } | { ask: 'range' };
interface Part { acts: Act[]; unclear?: Unclear[]; day?: string; meal?: Meal; about?: true }

function readPart(raw: string, c: LocalContext, records: AnyRecord[], command: boolean): Part | undefined {
  const sport = readSport(raw, c.lang);
  if (sport) {
    const when = logDate(sport.rest, c.today);
    const left = when.withoutDate.replace(PART_OF_DAY, ' ').trim();
    if (!left && when.day) {
      const { rest: _rest, name: title, ...known } = sport;
      // the day only when it was named: an evening practice logged after midnight belongs to the evening (logActivity)
      return { ...(when.explicit ? { day: when.day } : {}), acts: [{ how: 'do', name: 'log_activity', ...known, ...(title ? { title } : {}), ...(when.explicit ? { day: when.day } : {}) }] };
    }
  }
  const when = logDate(raw, c.today);
  if (!when.day) return;
  const dated = when.explicit ? { day: when.day } : {};
  const day = when.day;
  let t = when.withoutDate, meal: Meal | undefined = MORNING.test(t) ? 'breakfast' : undefined;
  t = t.replace(PART_OF_DAY, ' ').replace(/\s+/g, ' ').trim().replace(/^[\s,:]+|[\s,]+$/gu, '');
  let named = 0;
  for (const [re, m] of MEAL) if (re.test(t)) { t = t.replace(re, ' ').trim(); meal = m; named++; }
  if (named > 1) return; // "breakfast: 2 eggs and 200 g skyr for lunch"
  if (/^(?:drink|drik|eat|spis)\s/iu.test(t)) return; // an order to somebody, or a plan: not a report
  const about = t.replace(ABOUT, ' ').replace(/\s+/g, ' ').trim();
  const roughly = about !== t;
  t = about;

  const kilos = bodyReading(t.replace(/^(?:vejer|vejede)\s+jeg\s+/iu, 'vejer '));
  if (kilos) {
    const lb = records.some((r) => r.kind === 'settings' && !r.deleted && r.units.weight === 'lb');
    if (!('kg' in kilos) || roughly || (kilos.assumedUnit && lb)) return { acts: [], ...dated, unclear: [{ ask: 'weight' }] };
    return { ...dated, acts: [{ how: 'do', name: 'log_weight', kg: Math.round(kilos.kg * 10) / 10, day }] };
  }
  const bare = /^(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|kilo|kilos)$/iu.exec(t);
  if (bare) return { acts: [], ...dated, unclear: [{ ask: 'kilos', kg: Number(bare[1].replace(',', '.')) }] };

  const eaten = EATEN.exec(t);
  const what = amountFirst(eaten ? t.slice(eaten[0].length) : t);
  const water = understand(what);
  if (water.kind === 'water') return { ...dated, acts: [{ how: 'do', name: 'log_water', ml: Math.round(water.ml), day }] };
  if (water.kind === 'ask' && water.why === 'range') return { acts: [], ...dated, unclear: [{ ask: 'range' }] };
  const said = !!eaten || command || !!meal;
  let read = readSurely(`I ate ${what}`, records, c.now);
  // a bare "2 skateboards" or "a dog" was never said to be food; "en banan" says it by itself
  if (!said && water.kind !== 'food' && (read.unread.length || read.picks.some((p) => !p.food))) return;
  if (!read.picks.length && said && c.noKey) {
    // "I ate skyr": the food is clear and the amount is missing
    const some = readSurely(`I ate 1 ${what}`, records, c.now);
    if (!some.unread.length && some.picks.length === 1 && some.picks[0].food) read = { ...some, picks: [{ ...some.picks[0], problem: 'needsGrams' }] };
  }
  if (!read.picks.length) return;
  meal ??= read.meal;
  const acts: Act[] = [], items: Extract<Proposal, { name: 'log_foods' }>['items'] = [], unclear: Unclear[] = [];
  if (read.unread.length) unclear.push({ ask: 'rest', words: read.unread });
  for (const p of read.picks) {
    if (WATER.test(p.row.query)) {
      const ml = p.row.dim === 'ml' ? p.row.amount : p.row.countWord === 'glass' ? p.row.amount * GLASS_ML : /flaske|bottle/iu.test(p.row.raw) ? p.row.amount * BOTTLE_ML : 0;
      if (ml) acts.push({ how: 'do', name: 'log_water', ml: Math.round(ml), day }); else unclear.push({ ask: 'range' });
    } else if (p.problem === 'notFound') unclear.push({ ask: 'unknown', row: p.row });
    else if (p.problem || !p.food || !p.qty) unclear.push(p.problem === 'needsGrams' && p.food ? { ask: 'grams', row: p.row, foods: [p.food] } : { ask: 'which', row: p.row, foods: p.alternatives });
    else items.push({ foodId: p.food.id, qty: p.qty, ...(p.estimated || roughly ? { estimated: true as const } : {}) });
  }
  if (items.length) acts.push({ how: 'do', name: 'log_foods', items, ...(meal ? { meal } : {}), day });
  return { acts, ...dated, ...(meal ? { meal } : {}), ...(roughly ? { about: true as const } : {}), ...(unclear.length ? { unclear } : {}) };
}

// ── does it make sense ───────────────────────────────────

const live = <K extends AnyRecord['kind']>(records: AnyRecord[], kind: K) => records.filter((r): r is Extract<AnyRecord, { kind: K }> => r.kind === kind && !r.deleted);
const dayStart = (records: AnyRecord[]) => live(records, 'settings')[0]?.dayStartHour ?? 0;
const dayOf = (r: AnyRecord, records: AnyRecord[]) => r.day ?? dayKeyAt(r.at, r.tz, dayStart(records));
/** A weigh-in this far from the last one is a misheard number more often than a body. */
const JUMP_KG = 5;
function lastWeight(records: AnyRecord[], day: string): { kg: number; day: string } | undefined {
  const all = live(records, 'bodyweight').map((r: Bodyweight) => ({ kg: r.kg, day: dayOf(r, records), at: r.at })).filter((r) => Math.abs(diffDays(day, r.day)) <= 60);
  return all.sort((a, b) => Math.abs(diffDays(day, a.day)) - Math.abs(diffDays(day, b.day)) || b.at - a.at)[0];
}

/** "skyr 200 g" → "200 g skyr", when every part of the list is said that way round. */
function amountFirst(text: string): string {
  const water = /^(?:water|vand)\s+(\d{3,4})$/iu.exec(text);
  if (water) return `${water[1]} ml water`;
  const parts = text.split(/\s*(?:,|\+|\s(?:and|og)\s)\s*/iu).map((x) => /^([^\d]+?)\s+(\d+(?:[.,]\d+)?)\s*(g|gr|gram|grams|ml|cl|dl|l|liter|litres?|liters?)$/iu.exec(x));
  return parts.every(Boolean) ? parts.map((m) => `${m![2]} ${m![3]} ${m![1]}`).join(' and ') : text;
}

/** One question with the change on a button, for a number that looks wrong. */
export function weightQuestion(records: AnyRecord[], kg: number, day: string, lang: Lang): ModelReply | undefined {
  const last = lastWeight(records, day);
  if (!last || Math.abs(last.kg - kg) <= JUMP_KG) return;
  return {
    say: lang === 'da' ? `${n(kg, lang)} kg er langt fra din sidste vejning (${n(last.kg, lang)} kg, ${dayText(last.day, lang)}). Er det rigtigt?` : `${n(kg, lang)} kg is far from your last weigh-in (${n(last.kg, lang)} kg, ${dayText(last.day, lang)}). Is that right?`,
    actions: [{ how: 'offer', name: 'log_weight', kg, day }],
  };
}

/** Whole-day amounts ("2 liter vand i dag", "3 liters in total") on top of what is already logged would count twice. */
export function waterQuestion(records: AnyRecord[], ml: number, day: string, text: string, lang: Lang): ModelReply | undefined {
  const total = whole('in total|total|altogether|i alt|in all').test(text);
  if (!total && !(ml >= 1000 && whole('today|i dag').test(text))) return;
  const already = live(records, 'water').filter((r: Water) => dayOf(r, records) === day).reduce((sum, r) => sum + r.ml, 0);
  if (!already) return;
  const rest = Math.round(ml - already);
  if (rest < 50) return { say: lang === 'da' ? `Der er allerede logget ${n(already, lang, 0)} ml vand den dag.` : `${n(already, lang, 0)} ml of water is already logged that day.`, actions: [] };
  return {
    say: lang === 'da' ? `Der er allerede logget ${n(already, lang, 0)} ml. Skal jeg lægge de sidste ${n(rest, lang, 0)} ml til, så det bliver ${n(ml, lang, 0)}?` : `${n(already, lang, 0)} ml is already logged. Shall I add the last ${n(rest, lang, 0)} ml to make it ${n(ml, lang, 0)}?`,
    actions: [{ how: 'offer', name: 'log_water', ml: rest, day, had: already }],
  };
}

function tooMuch(act: Act, records: AnyRecord[], now: number): boolean {
  if (act.name === 'log_water') return act.ml < 50 || act.ml > 3000;
  if (act.name !== 'log_foods') return false;
  const sizes = act.items.map((it) => { const f = foodAnywhere(it.foodId, records, now), m = f && measure(f, it.qty); return f && m ? { amount: m.basisAmount, kcal: scale(f.per100, m.basisAmount).kcal ?? 0 } : undefined; });
  return sizes.some((x) => !x || x.amount > 3000) || sizes.reduce((sum, x) => sum + (x?.kcal ?? 0), 0) > 4000;
}

// ── answers ──────────────────────────────────────────────

export const say = (c: LocalContext, en: string, da: string, actions: Act[] = []): ModelReply => ({ say: (c.lang === 'da' ? da : en).replace(/(?<!\.)\.\.(?!\.)/gu, '.'), actions });
const done = (c: LocalContext, actions: Act[]) => say(c, 'Logged.', 'Logget.', actions);

const NUTRIENT = /^(?:protein|proteins|carbs?|carbohydrates?|kulhydrat(?:er)?|fat|fedt|fibre|fiber|kcal|calories|kalorier|sugar|sukker)$/iu;
/** The day a practice said without one lands on, for a change that may be made later. */
const practiceDay = (c: LocalContext, a: Extract<Act, { name: 'log_activity' }>): { day?: string } => {
  const made = logActivity({ records: c.e.allRecords(), now: c.now, tz: c.tz, lang: c.lang }, activityInput(a)), op = made.ok ? made.action.ops?.[0] : undefined;
  return op?.op === 'create' ? { day: (op.record as unknown as Activity).day } : {};
};
/** Without a key: the one short question that settles it, or what to say instead. Nothing is logged meanwhile. */
function askBack(c: LocalContext, part: Part, acts: Act[], day: string, said = ''): ModelReply | undefined {
  const u = part.unclear![0];
  const alone = part.unclear!.length === 1;
  // the answer can come tomorrow: it keeps the meal and the day it would have had now
  const now = day === c.today ? mealAt(c.now, c.tz, c.e.allRecords()) : undefined, meal = part.meal ?? now;
  const actions = acts.map((a) => (a.name === 'log_foods' && !a.meal && a.day === c.today && now ? { ...a, meal: now } : a.name === 'log_activity' ? { ...a, ...practiceDay(c, a) } : a));
  const pick = (row: FoodRow, foods: Food[], grams?: true): Pick<ModelReply, 'pick'> => ({ pick: { actions, row, foods: foods.map((f) => f.id), ...(grams ? { grams } : {}), ...(meal ? { meal } : {}), day, said, ...(part.about ? { about: true as const } : {}) } });
  // "I had a bad day" is not a food nobody knows
  if (u.ask === 'which' && u.row.dim === 'count' && !u.foods.some((f) => isKindOf(f, u.row.query))) return;
  if (u.ask === 'unknown' && u.row.dim === 'count') return;
  // "30 g protein" is a number out of a day, not a food
  if ((u.ask === 'which' || u.ask === 'unknown') && NUTRIENT.test(u.row.query.trim())) return;
  if (!alone && (u.ask === 'which' || u.ask === 'grams')) return say(c, 'More than one of those needs a question, so nothing is logged yet. Say one food at a time.', 'Jeg er i tvivl om mere end én af dem, så der er ikke logget noget endnu. Sig én ting ad gangen.');
  if (u.ask === 'which') {
    // two with the same numbers are no choice
    const foods = u.foods.filter((f, i, all) => all.findIndex((g) => g.per100.kcal === f.per100.kcal && g.per100.protein === f.per100.protein && sameSize(u.row, f, g)) === i).slice(0, 3);
    const list = foods.map((f, i) => `${i + 1}. ${f.name}${f.per100.kcal === undefined ? '' : ` (${n(f.per100.kcal, c.lang, 0)} kcal ${c.lang === 'da' ? 'pr.' : 'per'} 100 ${f.basis})`}`).join('\n');
    return { ...say(c, `Which “${u.row.query}” was it? Nothing is logged yet.\n${list}`, `Hvilken “${u.row.query}” var det? Der er ikke logget noget endnu.\n${list}`), ...pick(u.row, foods) };
  }
  if (u.ask === 'grams') return { ...say(c, `About how many grams was the ${u.foods[0].name}? Nothing is logged yet.`, `Cirka hvor mange gram var det (${u.foods[0].name})? Der er ikke logget noget endnu.`), ...pick(u.row, u.foods, true) };
  if (u.ask === 'unknown') return say(c, `I can’t find “${u.row.query}” in the app’s food list, so nothing is logged. With a Claude key, the Coach can estimate it.`, `Jeg kan ikke finde “${u.row.query}” i appens madliste, så der er ikke logget noget. Med en Claude-nøgle kan Coachen skønne det.`);
  if (u.ask === 'rest') return say(c, `I couldn’t read “${u.words.join('”, “')}”, so nothing is logged. Say each food with how much, like “2 eggs and 200 g skyr”.`, `Jeg kunne ikke læse “${u.words.join('”, “')}”, så der er ikke logget noget. Sig hver ting med hvor meget, f.eks. “2 æg og 200 g skyr”.`);
  if (u.ask === 'weight') return say(c, 'Say the exact number on the scale, like “I weigh 82.5 kg”. Nothing is logged yet.', 'Sig det præcise tal på vægten, f.eks. “jeg vejer 82,5 kg”. Der er ikke logget noget endnu.');
  return say(c, 'That number looks wrong, so nothing is logged. Say it again with the unit, like “500 ml water” or “I weigh 82.5 kg”.', 'Det tal ser forkert ud, så der er ikke logget noget. Sig det igen med enhed, f.eks. “500 ml vand” eller “jeg vejer 82,5 kg”.');
}

function answerPick(c: LocalContext, text: string, records: AnyRecord[]): ModelReply | undefined {
  const open = c.talk.openPick;
  if (!open) return;
  if (text.includes('?')) return;
  const t = text.trim().replace(/[.!\s]+$/u, '');
  // by its place in the list it showed, also when one of them is gone since
  const listed = open.foods.map((id) => foodAnywhere(id, records, c.now));
  const foods = listed.filter((f): f is Food => !!f);
  let food: Food | undefined, qty: Quantity | null | undefined, estimated = false;
  if (open.grams) {
    const m = /^(?:(ca\.?|cirka|omkring|about|around)\s+)?(\d{1,4}(?:[.,]\d+)?)\s*(g|gr|gram|grams|ml)?$/iu.exec(t);
    if (!m) return;
    food = foods[0]; qty = { amount: Number(m[2].replace(',', '.')), unit: m[3]?.toLowerCase() === 'ml' ? 'ml' : 'g' }; estimated = !!m[1];
  } else {
    const place = /^(?:(?:the|den|nr\.?|nummer|number)\s+)?(?:(1|first|første|one)|(2|second|anden|two)|(3|third|tredje|three))(?:\s+one)?$/iu.exec(t);
    const words = tokens(t.replace(/^(?:the|den|det|it was|det var)\s+/iu, ''));
    const fits = place ? [listed[place[1] ? 0 : place[2] ? 1 : 2]].filter((f): f is Food => !!f)
      : words.length ? foods.filter((f) => { const own = tokens([f.name, f.nameEn, f.brand, ...(f.words ?? [])].join(' ')); return isNamed(f, t) || words.every((w) => own.includes(w)); }) : [];
    if (fits.length !== 1) return;
    food = fits[0];
    const p = pickOf(open.row, food, []);
    if (!p.qty || bareCount(p, food)) return askBack(c, { acts: [], unclear: [{ ask: 'grams', row: open.row, foods: [food] }], ...(open.meal ? { meal: open.meal } : {}) }, open.actions, open.day, open.said);
    qty = p.qty; estimated = p.estimated || !!open.about;
  }
  if (!food || !qty) return;
  const item = { foodId: food.id, qty, ...(estimated ? { estimated: true as const } : {}) };
  // beside what was said for the same meal, else a meal of its own
  const beside = open.actions.findIndex((a) => a.name === 'log_foods' && a.day === open.day && a.meal === open.meal);
  const actions = beside >= 0 ? open.actions.map((a, i) => (i === beside && a.name === 'log_foods' ? { ...a, items: [...a.items, item] } : a))
    : [...open.actions, { how: 'do' as const, name: 'log_foods' as const, items: [item], ...(open.meal ? { meal: open.meal } : {}), day: open.day }];
  return settle(c, records, actions, open.said, open.day);
}

/** A report of food, water, weight or sport → what to log, a question, or nothing (the Coach answers). */
export function localLog(c: LocalContext, text: string): ModelReply | undefined {
  const records = c.e.allRecords();
  if (text.length > 300) return;
  const answered = answerPick(c, text, records);
  if (answered) return answered;
  const r = report(text);
  if (!r) return;
  if (dayInDoubt(c, r.body)) return;
  // "150 g" or "2 eggs" right after a question of the Coach's answers that question, unless they said it was eaten
  const previous = c.talk.convo.at(-1);
  if (!r.command && !c.noKey && !EATEN.test(r.body) && !bodyReading(r.body) && previous?.role === 'coach' && /\?/u.test(previous.text)) return;
  // "I ate 200 g skyr" also answers how much skyr yesterday's dinner had: the Coach asked, the Coach finishes it
  if (!r.command && !c.noKey && !bodyReading(r.body) && (c.talk.askedAmount || c.talk.openPortion?.foods.some((f) => tokens(f).some((x) => tokens(r.body).includes(x))))) return;
  const total = whole('in total|altogether|i alt|in all');
  const body = r.body.replace(total, ' ').replace(/\s+/g, ' ').trim();
  let parts = [readPart(body, c, records, r.command)];
  if (!parts[0] || parts[0].unclear?.some((u) => u.ask === 'rest')) {
    const clauses = body.split(CLAUSE).filter((x) => x?.trim());
    if (clauses.length > 1) {
      const split = clauses.map((x) => readPart(x.replace(COMMAND, ''), c, records, r.command));
      if (split.every(Boolean)) {
        // "yesterday I had 2 eggs and ran 5 km" is all yesterday; "I wrestled yesterday and weigh 94" isn't
        const named = split.map((p) => p!.day), first = named[0];
        if (named.some((d) => d !== undefined && d !== c.today) && named.some((d) => d === undefined)) {
          if (named.slice(1).some(Boolean) || !first || !logDate(body.split(/\s+/).slice(0, 2).join(' '), c.today).explicit) return;
          for (const p of split.slice(1)) p!.day = first;
          for (const p of split.slice(1)) for (const a of p!.acts) if (a.name === 'log_water' || a.name === 'log_weight' || a.name === 'log_foods' || a.name === 'log_activity') a.day = first;
        }
        const opening = openingMeal(body), eaten = split.flatMap((p, i) => (p!.acts.some((a) => a.name === 'log_foods') || p!.unclear ? [{ p: p!, own: OWN_TIME.test(clauses[i]) }] : []));
        // "for breakfast 2 eggs, for lunch skyr, and a banana": after another meal or time the first one no longer holds
        const until = split.findIndex((p, i) => i > 0 && (!!p!.meal || OWN_TIME.test(clauses[i])));
        for (const { p, own } of eaten) if (opening && !p.meal && !own && (until < 0 || split.indexOf(p) < until)) {
          p.meal = opening;
          for (const a of p.acts) if (a.name === 'log_foods') a.meal = opening;
        }
        // "2 eggs for breakfast and I had 200 g skyr": the skyr can be breakfast or now
        if (eaten.some(({ p }) => p.meal) && eaten.some(({ p, own }) => !p.meal && !own && (p.day ?? c.today) === c.today)) return;
        parts = split;
      }
    }
  }
  if (!parts.every((p): p is Part => !!p)) return;
  const acts = parts.flatMap((p) => p.acts);
  const unclear = parts.flatMap((p) => p.unclear ?? []);
  const day = parts[0].day ?? c.today;
  // a day's total is worked out for water only; any other "in total" would be added on top
  if (total.test(r.body) && (unclear.length || acts.length !== 1 || acts[0].name !== 'log_water')) return;
  if (unclear.length) {
    const u = unclear[0];
    if (u.ask === 'kilos') {
      // "94,4 kg" and nothing else: your weight when it is close to the last one and no workout is running
      const last = lastWeight(records, day), lifting = live(records, 'session').some((s) => s.state === 'active');
      if (parts.length > 1 || lifting || !last || Math.abs(last.kg - u.kg) > 3) return;
      return say(c, `Is ${n(u.kg, c.lang)} kg your weight?`, `Er ${n(u.kg, c.lang)} kg din vægt?`, [{ how: 'offer', name: 'log_weight', kg: u.kg, day }]);
    }
    const open = parts.find((p) => p.unclear)!;
    return c.noKey ? askBack(c, { ...open, unclear }, acts, open.day ?? c.today, r.body) : undefined;
  }
  return acts.length ? settle(c, records, acts, r.body, day) : undefined;
}

/** The last look before anything is logged: numbers that look wrong, a day's total said again, a practice the watch has. */
function settle(c: LocalContext, records: AnyRecord[], acts: Act[], said: string, day: string): ModelReply | undefined {
  const only = acts.length === 1 ? acts[0] : undefined;
  for (const a of acts) {
    const doubt = a.name === 'log_weight' ? weightQuestion(records, a.kg, a.day ?? c.today, c.lang) : a.name === 'log_water' ? waterQuestion(records, a.ml, a.day ?? c.today, said, c.lang) : undefined;
    if (doubt) return only ? doubt : undefined;
    if (tooMuch(a, records, c.now)) return c.noKey ? askBack(c, { acts: [], unclear: [{ ask: 'range' }] }, [], day) : undefined;
    if (a.name === 'log_activity') {
      const made = logActivity({ records, now: c.now, tz: c.tz, lang: c.lang }, activityInput(a));
      if (!made.ok) return c.noKey ? say(c, 'I couldn’t place that practice, so nothing is logged. Say how long and which day, like “wrestling 90 minutes yesterday”.', 'Jeg kunne ikke placere den træning, så der er ikke logget noget. Sig hvor længe og hvilken dag, f.eks. “brydning 90 minutter i går”.') : undefined;
      const op = made.action.ops?.[0];
      const twin = op?.op === 'create' ? samePractice(records, op.record as unknown as Activity) : undefined;
      // most likely the same one, but a second run the same day looks just like it: he says which (Codex, PR #199). The
      // button can be tapped tomorrow, so it carries the day
      if (twin) return only && !a.rounds && !a.intensity ? say(c, `Your watch already has that one: ${activityWords(twin, 'en')}, so I didn’t log it again. Was yours another one?`, `Dit ur har den allerede: ${activityWords(twin, 'da')}, så jeg har ikke logget den igen. Var din en anden?`, [{ ...a, how: 'offer', day: dayOf(twin, records) }]) : undefined;
    }
  }
  return done(c, acts);
}

// ── yes, no and undo ─────────────────────────────────────

const NO = /^\s*(?:no|nope|nej|niks)(?![\p{L}])[\s,.!]*(?:thanks|thank you|tak|ellers tak|don['’]t|lad være)?[\s.!]*$/iu;
const OURS: Proposal['name'][] = ['log_water', 'log_weight', 'log_activity', 'undo_last', 'move_session', 'move_planned', 'start_workout'];
const SURE = whole('yes|yeah|yep|yup|do|set|both|all|go|ja|jo|jep|gør|sæt|gem|kør');
/** "did you really only have 100 g protein?" is about them; "three litres a day?" is about what waits */
const ASKS_THEM = /^\W*(?:(?:so|and|but|og|men|så)[, ]+)?(?:did|do|does|are|is|was|were|have|has|had|how|what|which|when|where|why|who|can|er|var|har|havde|hvad|hvor|hvordan|hvornår|hvilke[nt]?|hvorfor|kan|fik|spiste)(?!\p{L})/iu;
/** "yes" or "no" to the button under the last answer: that change, at once. When the answer asked more than that one thing, or
 * something else, the model reads it. "yeah" to a beginner's plan took the model 14.9 seconds (24 Dec). */
export function localYesNo(c: LocalContext, text: string): ModelReply | undefined {
  const last = c.talk.convo.at(-1), [said, own] = (last?.text ?? '').split('(Apply button shown: '), about = askedAbout(c.talk.pending, said);
  // aloud, a question the voice asked by itself may be about something else than what waits
  const pending = about.length || (c.voice && own === undefined) ? about : c.talk.pending, offer = pending[0], questions = last?.role === 'coach' ? (last.text.match(/\?/gu) ?? []).length : 2;
  // aloud, the voice asks for what an answer without a question left waiting (live-talk.ts, forVoice)
  const asked = questions === 1 ? (OFFERS.test(said) || offersThat(said) || (!!c.voice && about.length > 0 && !ASKS_THEM.test(sentencesOf(said).find((x) => x.includes('?'))!))) && !EITHER.test(last!.text) : !!c.voice && !questions && !isChoice(c.talk.pending, said);
  if (!offer || !(asked || (pending.length === 1 && (c.noKey || OURS.includes(offer.proposal.name))))) return;
  if (NO.test(text)) return say(c, 'Okay, I’ll leave it.', 'Okay, jeg lader det være.');
  // after a quick log in between, "okay" is about the log
  if (!accepts(text) || (!questions && !last!.text.includes('(Apply button shown: ') && !SURE.test(text))) return;
  const actions = pending.map((x) => ({ how: 'do' as const, ...x.proposal }));
  return offer.proposal.name === 'change_plan' ? { ...say(c, 'Done.', 'Klaret.'), actions } : say(c, 'Okay.', 'Okay.', actions);
}

const UNDO = /^(?:(?:no|nej|ups|oops|wait|vent|ok|please|hov)[,.!\s]+)*(?:undo|fortryd|annuller|roll back|take (?:that|it) back|tag (?:lige )?(?:det|den)(?: (?:sidste|seneste)(?: (?:logning|registrering|ændring|ting))?)? tilbage|(?<removes>delete|remove|slet|fjern)(?=\s+(?:that|it|det|the last|det sidste|den sidste)))(?:\s+(?<what>.+?))?[.!\s]*$/iu;
const LAST = /^(?:(?:that|it|this|the|my|min|mit|last|latest|newest|most recent|one|thing|change|entry|log|i logged|i did|logning|jeg loggede|nyeste|det|den|det sidste|den sidste|sidste|seneste|igen|again|please|tak|lige|ændring|ændringen|registrering)\s*)*$/iu;
const KINDS: [RegExp, AnyRecord['kind'][]][] = [
  [whole('water|vand|vandet'), ['water']], [whole('weight|weigh-in|bodyweight|vægt|vægten|vejning|vejningen'), ['bodyweight']],
  [whole('food|meal|mad|maden|måltid|måltidet|breakfast|lunch|dinner|snack|morgenmad|morgenmaden|frokost|frokosten|aftensmad|aftensmaden'), ['food']],
  [whole('activity|practice|sport|training|træning|træningen|aktivitet|aktiviteten'), ['activity']],
];
const MEAL_NAMES: [RegExp, Meal][] = [[whole('breakfast|morgenmad|morgenmaden'), 'breakfast'], [whole('lunch|frokost|frokosten'), 'lunch'], [whole('dinner|supper|aftensmad|aftensmaden'), 'dinner'], [whole('snack|mellemmåltid|mellemmåltidet'), 'snack']];
/** Changes nobody made on purpose: they never stand in the way of "undo". */
const BACKGROUND = /^(?:undo|coach\.checkInClaim|import\.|restore\.|rest\.)/u;
/** Which changes fit everything that was said: the kind, the meal, the day and the name. Nothing when it names no entry. */
const fitting = (c: LocalContext, records: AnyRecord[], words: string): ((ch: Action['changes'][number]) => boolean) | undefined => {
  const when = logDate(words, c.today);
  if (!when.day || dayInDoubt(c, words)) return;
  const meal = MEAL_NAMES.find(([re]) => re.test(when.withoutDate))?.[1];
  const kinds = KINDS.filter(([re]) => re.test(when.withoutDate)).flatMap(([, k]) => k);
  if (meal && kinds.some((k) => k !== 'food')) return; // "the water from lunch": only food knows its meal
  let rest = when.withoutDate.replace(whole('the|my|last|min|mit|den|det|sidste|from|fra|for|til', 'giu'), ' ');
  for (const [re] of [...KINDS, ...MEAL_NAMES]) rest = rest.replace(re, ' ');
  const said = tokens(rest);
  if (!kinds.length && !said.length) return;
  // Danish puts "the" on the end: "skyren", "brydningen"
  const same = (x: string, w: string) => x === w || (w.length >= 5 && w.length - x.length <= 3 && w.length > x.length && w.startsWith(x) && /^(?:e?n|e?t|ne|erne|er)$/u.test(w.slice(x.length)));
  return (ch) => {
    if (kinds.length && !kinds.includes(ch.kind)) return false;
    const now = records.find((r) => r.id === ch.id);
    if (when.explicit && (!now || dayOf(now, records) !== when.day)) return false;
    if (meal && (now?.kind !== 'food' || now.meal !== meal)) return false;
    if (!said.length) return true;
    if (ch.kind !== 'food' && ch.kind !== 'activity') return false;
    const type = ch.after.type as Activity['type'] | undefined;
    const own = tokens([ch.after.name, ch.after.brand, ...(type && ch.kind === 'activity' ? Object.values(ACTIVITY_NAMES[type]) : [])].filter(Boolean).join(' '));
    return said.every((w) => own.some((x) => same(x, w)));
  };
};

/** "undo", "fortryd vandet": the newest change. At once when it was made here in the chat, asked first when it wasn't. */
export function localUndo(c: LocalContext, text: string): ModelReply | undefined {
  const m = UNDO.exec(text.trim());
  if (!m) return;
  const what = m.groups?.what?.trim() ?? '';
  const any = LAST.test(what);
  const open = c.e.actions().filter((a) => !a.undoes && !a.undoneBy && a.source !== 'system' && !BACKGROUND.test(a.type));
  if (any && open[0] && open[0].id === c.talk.lastLoggedSet?.actionId) return; // the set it just logged (set-log.ts)
  const records = c.e.allRecords();
  const fits = any ? undefined : fitting(c, records, what);
  // he tapped Undo under it and says it too: that one is back already. The one before it is asked about, never taken (Codex, 24 Dec)
  const just = c.talk.lastDid.includes('undo_last') ? [] : c.e.actions().filter((a) => c.talk.lastActions?.includes(a.id));
  const back = any && just.length && just.every((a) => a.undoneBy) ? just[0].label : undefined;
  const last = any ? open[0] : fits && open.find((a) => a.changes.some(fits));
  if (!last) return back ? say(c, `“${back}” is undone already.`, `“${back}” er allerede fortrudt.`) : any ? say(c, 'There’s nothing to undo.', 'Der er ikke noget at fortryde.') : undefined;
  const started = dayStart(records);
  // "delete the skyr" after its amount was corrected means the skyr, not the correction
  if (m.groups?.removes && last.changes.some((ch) => ch.before)) return;
  const today = dayKeyAt(last.at, last.tz, started) === c.today;
  // eggs and skyr logged in one go come back in one go: that is shown first
  if (last.source === 'coach' && today && !back && (!fits || last.changes.every(fits))) {
    // one message can have logged two things ("500 ml vand og 200 g skyr"): "undo" takes the message back
    const turn = any ? /^(.+\.action\.)\d+$/u.exec(last.id)?.[1] : undefined;
    const all = turn ? open.filter((a) => a.id.startsWith(turn)) : [last];
    return say(c, 'Undone.', 'Fortrudt.', all.map((a) => ({ how: 'do', name: 'undo_last', actionId: a.id, what: a.label })));
  }
  const when = today ? '' : ` (${dayText(dayKeyAt(last.at, last.tz, started), c.lang)})`;
  return say(c, `${back ? `“${back}” is undone already. ` : ''}Undo “${last.label}”${back ? ' too' : ''}${when}?`, `${back ? `“${back}” er allerede fortrudt. ` : ''}Skal “${last.label}”${back ? ' også' : ''}${when} fortrydes?`,
    [{ how: 'offer', name: 'undo_last', actionId: last.id, what: last.label }]);
}
