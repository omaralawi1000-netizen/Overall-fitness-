/**
 * What the phone can log itself, without an AI and without internet: "200 g skyr", "jeg har drukket en halv liter vand",
 * "I weigh 94.4", "brydning 90 min i går", "undo". The same checked actions and the same Undo as the Coach's own.
 *
 * It answers only when the whole sentence is a report of something that happened and every part of it is certain. A
 * question, a plan, a "maybe" or one word left over goes to the Coach. Without a key there is no Coach to ask, so then
 * it asks back itself where a short question settles it (`noKey`). Notes: docs/coach/IN-APP.md "Without a key".
 */
import type { Env } from './plan-words';
import type { Action, AnyRecord, Bodyweight, FoodLog, Water } from '../engine/model';
import type { Engine } from '../engine/engine';
import { samePractice } from '../engine/log';
import { nextSet } from '../engine/training';
import { ACTIVITY_NAMES, activityWords, logActivity } from '../engine/logActivity';
import type { Activity } from '../engine/model';
import { understand } from '../engine/parse';
import { BOTTLE_ML, GLASS_ML } from '../engine/parse/body';
import { parseFood, splitSegments, type FoodRow, type Quantity } from '../engine/parse/food';
import { readSport } from '../engine/parse/sport';
import { longhand, mergeDecimals, mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';
import { dayKeyAt, diffDays, wallClock } from '../engine/time';
import { momentOn } from '../engine/when';
import { LATE_NIGHT_MIN, nightOn } from '../health/sleep';
import { differs, pickOf, scale, measure, mlOf, mlPerGram, type FoodPick } from '../food/log';
import { foodById, plainName } from '../food/library';
import { usualAmounts, usualFoods } from '../food/recent';
import { amountFirst, isNamed } from '../food/search';
import { bareCount, foodAnywhere, isKindOf, readSurely, sameSize } from '../food/sure';
import type { Food } from '../food/types';
import { activityInput, mealAt, type Meal, type Proposal } from './actions';
import { accepts, type ModelReply, type Offer, OFFERS } from './coach';
import type { Met } from './first-talk';
import { BACKGROUND } from './just-now';
import { logDate } from './log-date';
import { bodyReading } from './untrusted';
import type { SetContext } from './set-log';
import { hadAt } from './clock-line';
import { asMuch, correctionReply, justLogged, whichOne, type About } from './corrections';
import { afterNo, anotherOne, asNamed, minutesSaid, ofEach, sameWord, turned } from './short-answer';
import { foodPieces, kindsOf, named1, oneOf, onePortion, onTop, sized, asBig, type Unclear } from './food-line';

type Act = ModelReply['actions'][number];
type Lang = 'en' | 'da';
/** A food question the phone asked itself: what the answer completes. */
export interface OpenPick { actions: Act[]; row: FoodRow; foods: string[]; grams?: true; /** a normal portion, in the food's own unit */ normal?: number; meal?: Meal; day: string; /** the time he said it was */ at?: number; said: string; about?: true; /** nothing is asked: it was logged with a size they never said, at this time, and a bare amount right after is the real one. `firm`: Aven's own guess or their usual, not a count of theirs */ guess?: { at: number; firm?: true; /** asked which one meanwhile: the changes it was logged with */ by?: About; /** what they called the foods whose size was told, in the order of `foods` */ told?: string[] }; /** the questions still to come about the same line */ rest?: { ask: 'which' | 'grams'; row: FoodRow; foods: string[] }[] }
interface TalkSoFar extends SetContext { pending: Offer[]; lastDid: string[]; openPortion?: { foods: string[] }; convo: { role: string; text: string }[]; openPick?: OpenPick; lastActions?: string[]; met?: Met }
export interface LocalContext {
  e: Engine; talk: TalkSoFar; now: number; tz: string; lang: Lang; today: string; noKey: boolean; /** this phone doesn't let Aven send notifications (yet) */ mute?: boolean;
  /** no other reader made anything of the line: a food's name alone counts as eaten (unread.ts) */ bare?: true;
  /** when he said the line that made a change: "undo" goes by that, not by which answer came in last */
  saidAt?: ReadonlyMap<string, number>;
  /** their calendar, read for this line (local-day.ts) */
  day?: Pick<Env, 'events' | 'noCalendar'>;
}

const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])';
const whole = (list: string, flags = 'iu') => new RegExp(`${W0}(?:${list})${W1}`, flags);
const n = (v: number, lang: Lang, digits = 1) => v.toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB', { maximumFractionDigits: digits });
export const dayText = (day: string, lang: Lang) => new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'da' ? 'da-DK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// ── the sentence ─────────────────────────────────────────

/** Not a report: a question, a wish, a plan, a habit, a doubt or a "not". */
const NOT_A_REPORT = whole("not|never|no|n['’]t|\\p{L}+n['’]t|without|ikke|aldrig|intet|nej|uden at|if|hvis|want|wanna|wants|would|could|should|shall|will|i['’]ll|going to|gonna|need|needs|let['’]s|lad os|vil|ville|skal|skulle|kan|kunne|bør|burde|plan|planning|planlægger|planlagde|goal|target|mål|målet|maybe|perhaps|might|must|have to|has to|had to|got to|gotta|supposed to|try to|trying|skylder|nødt til|måske|vist|think|tror|synes|guess|gætter|tomorrow|i morgen|overmorgen|later|senere|usually|normally|often|always|plejer|normalt|ofte|altid|every|each|daily|hver|dagligt|per day|a day|pr\\.? dag|per dag|om dagen|om ugen|a week|remind|husk|instead|i stedet|or|eller|actually|faktisk|than|less|more|mere|mindre|almost|næsten|recipe|opskrift|friend|wife|husband|girlfriend|boyfriend|ven|veninde|kæreste|kone|mand|how|what|when|why|which|who|hvor|hvordan|hvad|hvornår|hvorfor|hvilken|hvem|(?:did|do|have|had|am|was|were) (?:i|we)");
/** "har jeg løbet i dag" opens a question; "i dag har jeg løbet 5 km" is a report. */
const ASKS = /^(?:har|løb|spiste|drak|fik|trænede|cyklede|gik|var|vejede|vejer)\s+(?:jeg|vi)(?!\p{L})/iu;
/** What a mouth says while it thinks. "like" only before a number: "like 200 grams". */
const FILLER = /(?<![\p{L}\p{N}])(?:u+m+|u+h+m*|e+r+m|hm+|ø+h+m*|lol|ha(?:ha)+|oops|altså|you know|like(?=\s+\d))(?![\p{L}\p{N}])[\s,.]*/giu;
const START = /^(?:(?:hey|hi|hej|ok|okay|alright|yo|så|so|nå|coach|aven|please|venligst|lige|just|and|og|also|også|then|derefter)(?=[\s,!])[\s,!]*)+/iu;
const ASK_TO = /^(?:can you|could you|will you|would you|kan du|vil du|gider du|kunne du)\s+(?:please\s+|lige\s+|venligst\s+)?/iu;
const COMMAND = /^(?:logg?e?|add|track|record|register|registrere?|tilføje?|skrive?|note|notere?|notér|put me down for|put)\s+(?:(?:down|ned|ind|in|at|that|på)\s+)*(?=\S)/iu;
const END = /[\s,]*(?:please|plz|tak|thanks|thank you|cheers|exactly|præcis|(?:to|in|on) (?:my|the) (?:log|diary)|(?:til|i) (?:min )?(?:log|loggen|dagbog)|for me|for mig)\s*$/iu;

/** Where or beside what it happened. It changes nothing about the log. */
const WHERE = whole("on (?:the|my) way (?:home|here|back|to (?:school|work|class|the gym|practice|training))|på vej (?:hjem|herhen|(?:i|til|på) (?:skole|skolen|arbejde|træning|gymmet))|on the (?:bus|train)|i (?:bussen|toget|skolen|gymmet)|at (?:work|school|the gym)|in the gym|på arbejde|before breakfast|før morgenmad|(?:before|after|during) (?:school|class|work|practice|training|the gym)|(?:før|efter|under) (?:skole|skolen|arbejde|træning|træningen)", 'giu');
/** "500 g skyr at home" is what stands in the fridge, unless they say they had it. */
const AT_HOME = whole('at home|hjemme|derhjemme', 'giu'), HAD = whole('ate|eaten|had|having|eating|drank|drunk|drinking|spiste|spist|fik|fået|drak|drukket');
/** The same thing said in more ways than the readers know, made plain. Only words that mean exactly that. */
const PLAINLY: [RegExp, string][] = [
  // "4 eggs 2 rye bread": every food opens with its number
  [/(?<=^\d.*\p{L})\s+(?=\d+(?:[.,]\d+)?\s*(?!(?:min|km|kcal|sec|sek|hour|time|day|dag|reps|sets|sæt|gange))(?:(?:g|gr|gram|grams|ml|cl|dl)\s+)?\p{L}{3})/giu, ', '],
  // "120 g pasta with 150 g chicken": two foods, each with its own amount
  [/\s(?:with|med)\s(?=\d+(?:[.,]\d+)?\s?(?:g|gr|gram|grams|ml|cl|dl)\s)/giu, ', '],
  // "one more banana", "en banan mere": one banana, on top of what is there (`MORE` keeps it from being asked about)
  [/(?<=^|\s)(?:(?:another|endnu (?:en|et)|one more|en til|et til)(?=\s+\p{L})|(?:another|endnu|yet another)(?=\s+\d))/giu, '1'], [/(?<=^|\s)1(?=\s+\d)/gu, ''],
  [/(?<=(?:^|\s)(?:\d+(?:[.,]\d+)?|en|et|a|an|one|two|three|to|tre)\s+)(?:more|mere)\s+(?=\p{L})/giu, ''], [/(?<=(?:\d|(?:^|\s)(?:en|et|a|an|one|to|two|tre|three))\s.*\p{L})\s+(?:more|mere|til)$/giu, ''],
  [whole('(?:an? |1 |one )?pint(?: of)?', 'giu'), '500 ml'], [whole('(?:2|two) pints(?: of)?', 'giu'), '1000 ml'],
  // "sushi, 8 pieces"
  [/^(\p{L}[\p{L} -]*?),?\s+(\d+) (pieces|slices|stykker|skiver)$/iu, '$2 $3 $1'],
  // "10 minutes ago" is now, for a food diary
  [whole('(?:for )?(?:\\d{1,2}|five|ten|fem|ti|a few|et par) (?:min|mins|minutes?|minut|minutter) (?:ago|siden)', 'giu'), ' '],
  [/(?<=(?:whey|protein|pulver|powder|shake)) (?:with|in|and|med|i|og) (?:water|vand)$/iu, ''], [/(?<!\p{L})tin(?= of )/giu, 'can'], [WHERE, ' '], [/(?<!\p{L})(?:weighed|weight|vejet)(?: (?:it|them|det|dem))? (?=(?:un)?cooked|raw|dry|rå|råt|kogt|tørt?)/giu, ''], [/(?:,\s*|\s*\()((?:un)?cooked|boiled|raw|dry|kogte?|ukogte?|stegte?|rå|råt|tørt?|tørre)(?:\)|(?=\s*(?:$|[,.]|(?:and|og|with|med)\s)))/giu, ' $1'], [/(?<!\p{L})ét(?!\p{L})/giu, 'et'], [/(?<!\p{L})én(?!\p{L})/giu, 'en'], [whole('i går aftes', 'giu'), 'i aftes'], [whole('her til morgen', 'giu'), 'i morges'],
  [whole('halvande[nt](?! times?(?!\\p{L}))', 'giu'), '1.5'], [whole('et par|a couple(?: of)?', 'giu'), 'ca 2'], [/(?<![\d.,])(\d{1,2})[.,](\d{3})(?=\s*(?:ml|g|gr|gram|grams|m|meters?|metres?)(?!\p{L}))/giu, '$1$2'],
  [whole('(?:a|1|one) (?:lit(?:re|er)|l) and a half(?: of)?', 'giu'), '1.5 l'], [whole('(?:a |en )?(?:quarter(?: of a)?|kvart) lit(?:re|er)(?: of)?', 'giu'), '250 ml'], [whole('trekvart liter', 'giu'), '750 ml'],
  [/^(?:i |jeg )?(?:just )?weighed (?:myself|in)(?: at)?(?!\p{L})/iu, 'weighed'], [/^(?:(?:my|today['’]s|min|dagens|morning) )*(?:weigh[- ]?in|vejning)(?: (?:was|is|var|er|at|på))?(?!\p{L})[\s:]*/iu, 'weight '], [/^(?:(?:the|my) )?(?:scales?|vægten) (?:says?|said|shows?|showed|siger|sagde|viser|viste)(?!\p{L})/iu, 'weight'],
];

/** The report without its politeness, and whether it was an order to log ("log …"). Nothing for a question. */
function report(text: string): { body: string; command: boolean } | undefined {
  // "fireoghalvfems komma fire" → 94.4: dictation doesn't always write the number itself
  let t = mergeDecimals(mergeNumberWords(longhand(text.normalize('NFKC').trim()).split(/\s+/)).join(' '));
  t = t.replace(FILLER, ' ').replace(/\s+(?=,)/gu, '').replace(/,(?:\s*,)+/gu, ',').replace(/^[\s,]+/u, '').replace(START, '');
  const polite = ASK_TO.exec(t);
  if (polite) t = t.slice(polite[0].length);
  const command = COMMAND.exec(t);
  if (/\?/u.test(t) && !(polite && command)) return;
  if (polite && !command) return;
  if (command) t = t.slice(command[0].length);
  if (command || HAD.test(t)) t = t.replace(AT_HOME, ' ');
  t = t.replace(/[.!\s]+$/u, '');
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
const EATEN = /^(?:(?:(?:i|jeg|i['’]ve|i['’]m)\s+)?(?:(?:have|har|just|lige|also|også|am)\s+)*(?:ate|eaten|had|having|eating|drinking|drank|drunk|spiste|spist|fik|fået|drak|drukket|indtog|taget)(?:\s+(?:jeg|just|lige|også))?|har\s+jeg\s+(?:lige\s+)?(?:spist|drukket|fået|taget))[\s,]+/iu;
export const eatenWords = (t: string) => EATEN.test(t);
/** The meal a report opens with ("for breakfast I ate …"): it holds for what follows, until a clause says its own time. */
const openingMeal = (t: string): Meal | undefined => (/^(?:this morning|i morges|her til morgen)(?!\p{L})/iu.test(t) ? 'breakfast' : MEAL.find(([re]) => /^\S/u.test(re.exec(t)?.[0] ?? ''))?.[1]);
const OWN_TIME = whole('this afternoon|i eftermiddags?|i formiddags?|earlier today|tidligere i dag|just now|right now|lige nu|now|nu');
const WATER = /^(?:(?:tap|cold|still|sparkling|mineral|koldt|plain|almindeligt)\s+)?(?:water|vand|postevand|danskvand|mineralvand|isvand)$/iu;

/** Dinner said at noon is a plan, however it is said; "log …" is an order, and logged. */
export function mealToCome(c: Pick<LocalContext, 'e' | 'now' | 'tz' | 'today'>, text: string): boolean {
  if (dayKeyAt(c.now, c.tz, 0) !== c.today || COMMAND.test(text.trim().replace(START, '').replace(ASK_TO, ''))) return false;
  const hour = wallClock(c.now, c.tz).h, day = logDate(text, c.today);
  return day.day === c.today && MEAL_NAMES.some(([re, meal]) => ((meal === 'dinner' && hour < 16) || (meal === 'lunch' && hour < 10)) && re.test(day.withoutDate)) && mealAt(c.now, c.tz, c.e.allRecords()) !== 'dinner';
}
/** a question that a food, a set or an amount can answer; "How did the training go?" isn't one */
const OPEN_QUESTION = whole('what|which|how (?:much|many|heavy|long|big)|or|hvad|hvilken|hvilket|hvilke|hvor (?:meget|mange|tungt?|længe|stor)|eller');
/** What the Coach last asked, and nothing when it asked nothing. */
export const askedLast = (talk: Pick<TalkSoFar, 'convo'>): string => {
  const last = talk.convo.at(-1);
  return last?.role === 'coach' ? last.text.split(/(?<=[.!?])\s+|\n+/u).filter((x) => x.includes('?')).join(' ') : '';
};
/** "How much water did you drink yesterday?": the amount he answers with belongs to that day, unless he names another. */
export const askedYesterday = (talk: Pick<TalkSoFar, 'convo'>, text: string, today: string): boolean =>
  /(?<!\p{L})(?:how|what|which|hvor|hvad|hvilke[nt]?)(?!\p{L}).*(?<!\p{L})(?:yesterday|last night|i går|i aftes)(?!\p{L})/isu.test(askedLast(talk)) && !logDate(text, today).explicit && /\d|(?<!\p{L})(?:had|ate|drank|just|about|fik|spiste|drak|cirka|omkring)(?!\p{L})/iu.test(mergeNumberWords(text.toLowerCase().split(/\s+/u), true).map((w) => NUMBER_WORDS[w] ?? w).join(' '));
/** "200 g skyr" is no answer to "Shall I plan tomorrow?". To "What will you have for lunch?" or "Shall I log the skyr?" it may be one. */
export function mayAnswer(talk: Pick<TalkSoFar, 'convo'>, text: string): boolean {
  const asked = askedLast(talk), own = new Set(tokens(asked));
  return !!asked && (OPEN_QUESTION.test(asked) || tokens(text).some((w) => own.has(w) && (/\d/u.test(w) || w.length > 3)));
}

interface Part { acts: Act[]; unclear?: Unclear[]; day?: string; meal?: Meal; about?: true; /** what was counted as a usual size of it */ sizes?: FoodPick[] }

/** A list where some foods come without an amount, and each of those is one they always have as much of. */
function asUsual(what: string, records: AnyRecord[], now: number): (FoodPick & { usual?: true })[] | undefined {
  const amounts = usualAmounts(records, now);
  if (!amounts.size) return;
  const foods = usualFoods(records, now).map((u) => u.food).filter((f) => amounts.has(f.id));
  const picks = splitSegments(what.replace(/\s(?:with|med)\s/giu, ', ')).map((part): (FoodPick & { usual?: true }) | undefined => {
    const own = readSurely(`I ate ${part}`, records, now);
    if (own.picks.length) return own.unread.length || own.picks.length > 1 || own.picks[0].problem ? undefined : own.picks[0];
    const query = part.replace(/^(?:some|noget|lidt|the|my|min|mit)\s+/iu, ''), named = foods.filter((f) => isKindOf(f, query)), food = named[0];
    if (/\d/u.test(part) || !food || named.some((f) => differs(f, food))) return;
    return { row: { raw: part, amount: 1, dim: 'count', query }, food, qty: amounts.get(food.id)!, estimated: true, alternatives: [], usual: true };
  });
  return picks.length && picks.every((p) => !!p) ? picks as FoodPick[] : undefined;
}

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
  const rest = eaten ? t.slice(eaten[0].length) : t, plain = /^(?:water|vand)\s+(\d{3,4})$/iu.exec(rest), first = plain ? `${plain[1]} ml water` : amountFirst(rest), what = c.noKey ? oneOf(first) : first;
  const water = understand(what);
  if (water.kind === 'water') return { ...dated, acts: [{ how: 'do', name: 'log_water', ml: Math.round(water.ml), day }] };
  if (water.kind === 'ask' && water.why === 'range') return { acts: [], ...dated, unclear: [{ ask: 'range' }] };
  const said = !!eaten || command || !!meal || !!c.bare;
  let read = readSurely(`I ate ${what}`, records, c.now);
  // "skyr and blueberries": as much as they always have of it
  const usual = read.unread.length || !read.picks.length ? asUsual(what, records, c.now) : undefined;
  if (usual) read = { ...read, picks: usual, unread: [] };
  // a bare "2 skateboards" or "a dog" was never said to be food; "en banan" says it by itself
  if (c.noKey) read = { ...read, picks: read.picks.map((p) => sized(p, c.now)) };
  if (!said && !usual && water.kind !== 'food' && (read.unread.length || read.picks.some((p) => !p.food))) return;
  if (!read.picks.length && said && c.noKey) {
    // "I ate skyr": the food is clear and the amount is missing
    const some = readSurely(`I ate 1 ${what}`, records, c.now);
    if (!some.unread.length && some.picks.length === 1 && some.picks[0].food) read = { ...some, picks: [{ ...some.picks[0], problem: 'needsGrams' }] };
  }
  // "3 eggs and butter", "chicken and rice": what has no amount is still a food, and only how much is missing
  const missing: Unclear[] = [];
  if (said && c.noKey && read.unread.length) {
    read = { ...read, unread: read.unread.map((x) => x.replace(/^I ate /u, '')) };
    const left = read.unread.flatMap((x) => (named1(x, records, c.now, c.bare) ? [x] : x.split(/\s(?:with|med|and|og|plus)\s|\s*[,&+]\s*/iu))).filter((x) => { const f = named1(x.trim(), records, c.now, c.bare); if (f) missing.push(f); return !f; });
    read = { ...read, unread: left };
  }
  // "two slices of rye bread with ham", "a small bag of peanuts": piece by piece, when it couldn't be placed in one go
  if (c.noKey && !usual && (read.unread.length || missing.length || read.picks.some((p) => p.problem || (p.food && onTop(p.food, p.row.query))))) {
    const pieces = foodPieces(what, records, c.now), clear = !pieces.missing.length && !pieces.unread.length;
    // as it was read first, unless that left something out, or in pieces there is nothing to ask
    const placed = !read.unread.length && !/(?<!\p{L})toast(?!\p{L})/iu.test(what) && read.picks.every((p) => (p.food ? !onTop(p.food, p.row.query) : p.problem === 'unsure' && kindsOf(p.alternatives, p.row.query).length > 0));
    if (pieces.picks.length + pieces.missing.length && (clear || pieces.picks.length > read.picks.filter((p) => p.food && !p.problem).length || (!placed && (said || !pieces.unread.length)))) { read = { ...read, picks: pieces.picks, unread: pieces.unread }; missing.splice(0, missing.length, ...pieces.missing); }
  }
  // nobody said it was eaten: then all of it has to be food
  if (c.bare && !eaten && !meal && !command && ((read.unread.length && !read.picks.some((p) => p.food && (p.row.dim !== 'count' || p.row.countWord))) || !(missing.length || read.picks.some((p) => p.food || p.alternatives.some((f) => isKindOf(f, p.row.query)))))) return;
  if (!read.picks.length && !missing.length) return;
  meal ??= read.meal;
  const acts: Act[] = [], items: Extract<Proposal, { name: 'log_foods' }>['items'] = [], unclear: Unclear[] = [], sizes = read.picks.filter((p) => 'size' in p);
  // in the order it was said: "200 g skyr and 500 ml water" is answered skyr first
  let foodsAt = 0;
  if (read.unread.length) unclear.push({ ask: 'rest', words: read.unread });
  unclear.push(...missing);
  for (const p of read.picks) {
    if (WATER.test(p.row.query)) {
      const ml = p.row.dim === 'ml' ? p.row.amount : p.row.countWord === 'glass' ? p.row.amount * GLASS_ML : /flaske|bottle/iu.test(p.row.raw) ? p.row.amount * BOTTLE_ML : 0;
      if (ml) acts.push({ how: 'do', name: 'log_water', ml: Math.round(ml), day }); else unclear.push({ ask: 'range' });
    } else if (p.problem === 'notFound') unclear.push({ ask: 'unknown', row: p.row });
    else if (p.problem || !p.food || !p.qty) unclear.push(p.problem === 'needsGrams' && p.food ? { ask: 'grams', row: p.row, foods: [p.food] } : { ask: 'which', row: p.row, foods: p.alternatives });
    else foodsAt = items.length ? foodsAt : acts.length, items.push({ foodId: p.food.id, qty: p.qty, ...('usual' in p ? { usual: true as const } : p.estimated || roughly ? { estimated: true as const } : {}) });
  }
  if (items.length) acts.splice(foodsAt, 0, { how: 'do', name: 'log_foods', items, ...(meal ? { meal } : {}), day });
  return { acts, ...dated, ...(meal ? { meal } : {}), ...(roughly ? { about: true as const } : {}), ...(sizes.length ? { sizes } : {}), ...(unclear.length ? { unclear } : {}) };
}

// ── does it make sense ───────────────────────────────────

const live = <K extends AnyRecord['kind']>(records: AnyRecord[], kind: K) => records.filter((r): r is Extract<AnyRecord, { kind: K }> => r.kind === kind && !r.deleted);
const dayStart = (records: AnyRecord[]) => live(records, 'settings')[0]?.dayStartHour ?? 0;
const dayOf = (r: AnyRecord, records: AnyRecord[]) => r.day ?? dayKeyAt(r.at, r.tz, dayStart(records));
/** A weigh-in this far from the last one is a misheard number more often than a body. */
const JUMP_KG = 5;
export function lastWeight(records: AnyRecord[], day: string): { kg: number; day: string } | undefined {
  const all = live(records, 'bodyweight').map((r: Bodyweight) => ({ kg: r.kg, day: dayOf(r, records), at: r.at })).filter((r) => Math.abs(diffDays(day, r.day)) <= 60);
  return all.sort((a, b) => Math.abs(diffDays(day, a.day)) - Math.abs(diffDays(day, b.day)) || b.at - a.at)[0];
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
type FoodAsk = Extract<Unclear, { foods: Food[] }>;
/** With what is known already, and one more food on it: beside what was said for the same meal, else a meal of its own. */
const withFood = (open: Pick<OpenPick, 'actions' | 'meal' | 'day'>, item: Extract<Proposal, { name: 'log_foods' }>['items'][number]): Act[] => {
  const beside = open.actions.findIndex((a) => a.name === 'log_foods' && a.day === open.day && a.meal === open.meal);
  return beside >= 0 ? open.actions.map((a, i) => (i === beside && a.name === 'log_foods' ? { ...a, items: [...a.items, item] } : a))
    : [...open.actions, { how: 'do', name: 'log_foods', items: [item], ...(open.meal ? { meal: open.meal } : {}), day: open.day }];
};
/** a food in a question: a shop's product with the name of who makes it */
const whose = (f: Food, lang: Lang): string => { const name = plainName(f, lang), flat = (x: string) => x.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim(); return f.source === 'product' && f.brand && !flat(name).includes(flat(f.brand)) ? `${name} (${f.brand})` : name; };
/** Two with one name are no choice, nor is a shop's own cola beside a cola with the same numbers (OnePlus, 29 Dec: two of three were called Coca-Cola). */
const sameFoods = (u: Extract<FoodAsk, { foods: Food[] }>, lang: Lang): Food[] => {
  const near = (a: Food, b: Food) => (!differs(a, b) || Math.abs((a.per100.kcal ?? 0) - (b.per100.kcal ?? 0)) <= 5) && Math.abs((a.per100.protein ?? 0) - (b.per100.protein ?? 0)) <= 2;
  /** "Tomato purée" is "Tomato puree", and "Cod, fillet, raw" with the same numbers is "Cod, raw" */
  const name = (f: Food) => whose(f, lang).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), head = (f: Food) => name(f).split(',')[0];
  const within = (a: Food, b: Food) => { const [x, y] = [tokens(name(a)), tokens(name(b))].sort((p, q) => p.length - q.length); return head(a) === head(b) && x.every((w) => y.includes(w)); };
  const same = (f: Food, g: Food) => name(f) === name(g) || (f.per100.kcal === g.per100.kcal && f.per100.protein === g.per100.protein) || (near(f, g) && (f.source === 'product' || within(f, g)));
  return [...u.foods].sort((a, b) => Number(a.source === 'product') - Number(b.source === 'product')).filter((f, i, all) => !all.slice(0, i).some((g) => sameSize(u.row, f, g) && same(f, g))).slice(0, 3);
};
/** What the choices are called, with the calories of as much as they said, or per 100 when that isn't known of each: "Pizza, pepperoni · 550 kcal". */
const choicesOf = (row: FoodRow, foods: Food[], lang: Lang): string[] => {
  const sizes = foods.map((f) => { const p = pickOf(row, f, []), m = p.qty && !bareCount(p, f) ? measure(f, p.qty) : undefined; return m && scale(f.per100, m.basisAmount).kcal; }), all = sizes.every((x) => typeof x === 'number');
  return foods.map((f, i) => `${whose(f, lang)}${all ? ` · ${n(sizes[i]!, lang, 0)} kcal` : f.per100.kcal === undefined ? '' : ` · ${n(f.per100.kcal, lang, 0)} kcal ${lang === 'da' ? 'pr.' : 'per'} 100 ${f.basis}`}`);
};
/** One question at a time, the first of them now and the others kept for after. What the app has no food for is said, never dropped. */
function askFood(c: LocalContext, asked: FoodAsk[], lost: string[], so: Omit<OpenPick, 'row' | 'foods' | 'grams' | 'normal' | 'rest'>): ModelReply {
  const da = c.lang === 'da', names = lost.map((x) => `“${x}”`).join(da ? ' og ' : ' and '), kcal = (f: Food) => (f.per100.kcal === undefined ? '' : ` (${n(f.per100.kcal, c.lang, 0)} kcal ${da ? 'pr.' : 'per'} 100 ${f.basis})`);
  const open = asked.map((x) => (x.ask === 'which' ? { ...x, foods: sameFoods(x, c.lang) } : x));
  if (!open.length) {
    // the rest of the line is as clear as ever
    const only = so.actions.length === 1 ? so.actions[0] : undefined;
    return only ? say(c, `I can’t find ${names} in the app’s food list. Shall I log the rest?`, `Jeg kan ikke finde ${names} i appens madliste. Skal jeg logge resten?`, [{ ...only, how: 'offer' }])
      : say(c, `I can’t find ${names} in the app’s food list, so nothing is logged. Say what was in it, each with how much, like “2 eggs and 200 g skyr”.`, `Jeg kan ikke finde ${names} i appens madliste, så der er ikke logget noget. Sig, hvad der var i det, og hvor meget, f.eks. “2 æg og 200 g skyr”.`);
  }
  const [u, ...others] = open, first = lost.length ? (da ? `${names} er ikke i appens madliste, så det er ikke med. ` : `${names} isn’t in the app’s food list, so it’s left out. `) : '';
  const rest = others.map((x) => ({ ask: x.ask, row: x.row, foods: x.foods.map((f) => f.id) })), one = onePortion(u.foods[0], c.lang);
  const pick = (foods: Food[], grams?: true): Pick<ModelReply, 'pick'> => ({ pick: { ...so, row: u.row, foods: foods.map((f) => f.id), ...(grams ? { grams, ...(one ? { normal: one.amount } : {}) } : {}), ...(rest.length ? { rest } : {}) } });
  /** all that is missing, each as one normal portion, on a button */
  const foods1 = u.ask === 'which' && u.foods.length === 1;
  const normal = (now?: Parameters<typeof withFood>[1]): Act[] => {
    const items = open.map((x, i) => { const f = x.foods[0], p = onePortion(f, 'en'); return !i && now ? now : (x.ask === 'grams' || (!i && foods1)) && p ? { foodId: f.id, qty: { amount: 1, unit: 'portion' as const, portionId: p.id }, estimated: true as const } : undefined; });
    const all = items.every((x) => !!x) ? items.reduce((a, x) => withFood({ ...so, actions: a }, x!), so.actions) : [];
    return all.length === 1 ? [{ ...all[0], how: 'offer' }] : [];
  };
  const grams = (f: Food, intro = ''): ModelReply => {
    const unit = f.basis === 'ml' ? 'ml' : da ? 'gram' : 'grams', size = one ? `${one.words} ` : '', word = u.row.query.replace(/^(?:some|any|my|the|noget|nogle|lidt|min|mit) /iu, '').toLowerCase();
    return { ...say(c, `${first}${intro}About how many ${unit}${intro ? '' : ` of ${word}`} was it? ${size}Nothing is logged yet.`, `${first}${intro}Cirka hvor mange ${unit}${intro ? '' : ` ${word}`} var det? ${size}Der er ikke logget noget endnu.`, normal()), ...pick([f], true) };
  };
  if (u.ask === 'grams') {
    if (!first && others.length && others.every((x) => x.ask === 'grams')) {
      const like = open.slice(0, 2).map((x, i) => `${i ? 150 : 200} g ${x.row.query}`);
      return { ...say(c, `How much of each? Say it with the amounts, like “${like.join(' and ')}”.`, `Hvor meget af hver? Sig det med mængderne, f.eks. “${like.join(' og ')}”.`, normal()), ...pick(u.foods, true) };
    }
    return grams(u.foods[0]);
  }
  const { foods } = u;
  if (foods.length === 1) {
    const [f] = foods, p = pickOf(u.row, f, []), has = da ? `Appen har kun “${whose(f, 'da')}”${kcal(f)}. ` : `The app only has “${whose(f, 'en')}”${kcal(f)}. `;
    if (!p.qty || bareCount(p, f)) return grams(f, has);
    return { ...say(c, `${first}${has}Shall I log that one?`, `${first}${has}Skal jeg logge den?`, normal({ foodId: f.id, qty: p.qty, ...(p.estimated || so.about ? { estimated: true as const } : {}) })), ...pick(foods) };
  }
  const list = choicesOf(u.row, foods, c.lang).map((x, i) => `${i + 1}. ${x}`).join('\n');
  return { ...say(c, `${first}Which “${u.row.query}” was it? Nothing is logged yet.\n${list}`, `${first}Hvilken “${u.row.query}” var det? Der er ikke logget noget endnu.\n${list}`), ...pick(foods) };
}
/** Said like this it can be the one with sugar or the one without, whatever the search finds first. */
const SODA = /^(?:colas?|cokes?|pepsis?|sodas?|sodavand|soft drinks?)$/iu, BOTH_SODAS = ['dtu:1889', 'dtu:1890'];
/** Without a key: the one short question that settles it, or what to say instead. Nothing is logged meanwhile. */
function askBack(c: LocalContext, part: Part, acts: Act[], day: string, said = ''): ModelReply | undefined {
  const u = part.unclear![0];
  // the answer can come tomorrow: it keeps the meal and the day it would have had now
  const now = day === c.today ? mealAt(c.now, c.tz, c.e.allRecords()) : undefined, meal = part.meal ?? now;
  const actions = acts.map((a) => (a.name === 'log_foods' && !a.meal && a.day === c.today && now ? { ...a, meal: now } : a.name === 'log_activity' ? { ...a, ...practiceDay(c, a) } : a));
  const open: FoodAsk[] = [], lost: string[] = [];
  for (const x of part.unclear!) {
    if (x.ask === 'rest') lost.push(...x.words);
    else if (x.ask === 'unknown') lost.push(x.row.query);
    else if (x.ask === 'grams') open.push(x);
    else if (x.ask === 'which') { const kinds = [...(SODA.test(x.row.query.trim()) ? BOTH_SODAS.flatMap((id) => foodById(id) ?? []) : []), ...kindsOf(x.foods, x.row.query)].filter((f, i, all) => all.indexOf(f) === i); if (kinds.length) open.push({ ...x, foods: kinds }); else lost.push(x.row.query); }
  }
  // "30 g protein" is a number out of a day, not a food; "I had a bad day" is none that nobody knows
  if ((u.ask === 'which' || u.ask === 'unknown') && (NUTRIENT.test(u.row.query.trim()) || (!open.length && !acts.length && u.row.dim === 'count'))) return;
  if (open.length || lost.length) return askFood(c, open, lost, { actions, ...(meal ? { meal } : {}), day, said, ...(part.about ? { about: true as const } : {}) });
  if (u.ask === 'weight') return say(c, 'Say the exact number on the scale, like “I weigh 82.5 kg”. Nothing is logged yet.', 'Sig det præcise tal på vægten, f.eks. “jeg vejer 82,5 kg”. Der er ikke logget noget endnu.');
  return say(c, 'That number looks wrong, so nothing is logged. Say it again with the unit, like “500 ml water” or “I weigh 82.5 kg”.', 'Det tal ser forkert ud, så der er ikke logget noget. Sig det igen med enhed, f.eks. “500 ml vand” eller “jeg vejer 82,5 kg”.');
}

const ROUGH = /^(?:(?:ca\.?|cirka|omkring|måske|vel|nok|vist|det var|jeg tror|about|around|roughly|probably|maybe|like|it was|i think|i['’]d say|only|just|kun|bare)[\s,]+)+/iu, OR_SO = /[\s,]+(?:or so|i think|ish|tror jeg|cirka|ca)$/iu;
const HOW_BIG = /^(?:(?:an?|the|en|et|den|det)\s+)?(?:(?:really|very|pretty|ret|meget)\s+)?(?:big|large|huge|stort?|store|kæmpe|small|little|tiny|lille|små|medium|mellem(?:stort?)?)(?:[\s-]+(?:one|sized?|portion|plate|bowl|glass|cup|størrelse|tallerken|skål|glas|kop))*$/iu;
/** "200", "150 g", "2 slices", "a normal one": how much of that food, or nothing when it isn't an amount of it. "200 g skyr" to how much
 * pasta is no amount of pasta (OnePlus, 28 Dec): a food that is named has to be this one, by its own name or as they `called` it. */
function amountOf(text: string, f: Food, normal: number | undefined, lifting: boolean, called = '', /** a number alone: millilitres of a drink */ unit: 'g' | 'ml' = f.basis === 'ml' || mlPerGram(f) ? 'ml' : 'g'): { qty: Quantity; estimated?: true; named?: true } | undefined {
  const t = text.trim().replace(OR_SO, ''), plain = t.replace(ROUGH, ''), about = plain !== text.trim() ? { estimated: true as const } : {}, one = onePortion(f, 'en');
  if (NORMAL.test(plain) && one) return { qty: { amount: 1, unit: 'portion', portionId: one.id }, estimated: true };
  const big = HOW_BIG.test(plain) ? asBig(plain, f, normal ?? one?.amount) : undefined;
  if (big) return { qty: big, estimated: true };
  const m = /^(\d{1,4}(?:[.,]\d+)?)\s*(g|gr|gram|grams|ml)?$/iu.exec(plain), v = m ? Number(m[1].replace(',', '.')) : 0;
  if (m && (m[2] || (normal ? v >= normal / 8 && v <= normal * 5 : v >= 15 && v <= 1500))) return { qty: { amount: v, unit: m[2]?.toLowerCase() === 'ml' ? 'ml' : m[2] ? 'g' : unit }, ...about };
  // "200 pasta", "the latte was 250": of that food, and nobody has two hundred of them
  const bare = /^(\d{2,4})\s+(\p{L}.*)$/u.exec(plain), whole = new Set(tokens([f.name, f.nameEn, f.brand, ...(f.words ?? []), called].join(' ')));
  if (bare && Number(bare[1]) >= 15 && Number(bare[1]) <= 1500 && tokens(bare[2]).every((w) => whole.has(w))) return { qty: { amount: Number(bare[1]), unit }, ...about, named: true };
  // "2" of something that comes in slices: two of them. Between two sets a small number is reps
  if (m ? !Number.isInteger(v) || !one || v > (lifting ? 3 : 12) : !/^(?:\d|half|an?|one|two|three|four|five|six|en|et|to|tre|fire|fem|seks|halv)(?!\p{L})/iu.test(plain)) return;
  const rows = m ? [] : parseFood(`${plain.replace(/\s+(?:of|af)\s+(?:it|that|this|them|those|det|den|dem)$/iu, '')} x1`).rows, row = rows.length === 1 ? rows[0] : undefined, p = row && pickOf({ ...row, query: f.nameEn ?? f.name }, f, []);
  const name = tokens(row?.query.replace(/\s*x1$/iu, '') ?? '');
  if (name.length && !name.every((w) => whole.has(w)) && !isKindOf(f, name.join(' '))) return;
  if (m) return { qty: { amount: v, unit: 'portion', portionId: one!.id }, estimated: true };
  // "half of it", "two": of a normal one
  if (one && !name.length && row?.dim === 'count' && !row.countWord) return row.amount <= (lifting ? 3 : 12) ? { qty: { amount: row.amount, unit: 'portion', portionId: one.id }, estimated: true } : undefined;
  return p?.qty && !bareCount(p, f) ? { qty: p.qty, ...(row!.dim === 'count' ? { estimated: true as const } : about), ...(name.length ? { named: true as const } : {}) } : undefined;
}
/** What was said about the foods in question, as `amountOf` reads it: "no wait, the sauce was 100 g" is "100 g sauce". */
const named = (names: string[], text: string) => {
  const t = (afterNo(text) ?? text).trim().replace(/[.!\s]+$/u, ''), told = turned(t), name = /^(\p{L}[\p{L} '-]*?)\s*:?\s+(\d+(?:[.,]\d+)?\s*(?:g|gr|gram|grams|ml)?)$/iu.exec(t);
  // "pasta 200, sauce 100": the name first, and one of theirs
  return asNamed(told ?? (name && tokens(asNamed(name[1], names)).every((w) => tokens(names.join(' ')).includes(w)) ? `${name[2]} ${name[1]}` : t), names);
};
/** "make it two", "no wait only one": the count alone, to a question about how much */
const JUST = /^(?:(?:make (?:it|that)|call it|it was|only|just|gør det til|lav det til|sig|det var|kun|bare)(?!\p{L})\s+)+(?=\S)/iu;
const LEAVES = /^(?:(?:no|nej|ok|okay|just|lige|bare|actually)[\s,]+)*(?:skip|drop|leave out|forget|without|glem|spring|uden)\s+(?:the |my |det |den )?(\p{L}[\p{L} ]*?)(?: over)?[.!\s]*$/iu;
function answerPick(c: LocalContext, text: string, records: AnyRecord[]): ModelReply | undefined {
  const open = c.talk.openPick;
  if (!open) return;
  if (text.includes('?')) return;
  if (open.guess) return guessedWrong(c, text, open, records);
  if (c.noKey && NO.test(text)) return say(c, 'Okay, then nothing is logged.', 'Okay, så er der ikke logget noget.');
  // by its place in the list it showed, also when one of them is gone since
  const listed = open.foods.map((id) => foodAnywhere(id, records, c.now)), t = named([open.row.query, ...(open.rest ?? []).map((x) => x.row.query)], text), rest = (open.rest ?? []).flatMap((x): FoodAsk[] => { const foods = x.foods.flatMap((id) => foodAnywhere(id, records, c.now) ?? []); return foods.length ? [{ ask: x.ask, row: x.row, foods }] : []; });
  const foods = listed.filter((f): f is Food => !!f), { row: _row, foods: _foods, grams: _grams, normal: _normal, rest: _rest, ...so } = open;
  const items: Parameters<typeof withFood>[1][] = [], finish = (all: typeof items) => {
    const actions = all.reduce((a, item) => withFood({ ...so, actions: a }, item), open.actions);
    return rest.length ? askFood(c, rest, [], { ...so, actions }) : checked(c, records, actions, open.said, open.day);
  };
  // "skip the butter" to a question about the bread and the butter: that one goes, the rest is asked or logged
  const gone = c.noKey ? LEAVES.exec(text)?.[1] : undefined;
  if (gone) {
    const out = tokens(gone), is = (names: string) => out.every((w) => tokens(names).some((x) => sameWord(x, w))), asked: FoodAsk[] = [...(foods.length ? [{ ask: open.grams ? 'grams' as const : 'which' as const, row: open.row, foods }] : []), ...rest], left = asked.filter((x) => !is(x.row.query));
    const kept = open.actions.flatMap((a): Act[] => { if (a.name !== 'log_foods') return [a]; const items = a.items.filter((i) => { const f = foodAnywhere(i.foodId, records, c.now); return !f || !is([f.name, f.nameEn].join(' ')); }); return items.length ? [{ ...a, items }] : []; });
    if (left.length === asked.length && JSON.stringify(kept) === JSON.stringify(open.actions)) return;
    return left.length ? askFood(c, left, [], { ...so, actions: kept }) : kept.length ? checked(c, records, kept, open.said, open.day) : say(c, 'Okay, then nothing is logged.', 'Okay, så er der ikke logget noget.');
  }
  if (open.grams) {
    const count = c.noKey ? t.replace(JUST, '') : t;
    const lifting = live(records, 'session').some((x) => x.state === 'active');
    // "200 and 150" to "How much of each?": in the order they were said, or by their names
    const asked: FoodAsk[] = foods[0] ? [{ ask: 'grams', row: open.row, foods }, ...rest] : [], each = ofEach(t);
    const said = each ? asked.flatMap((x) => (x.ask === 'grams' ? [each] : [])) : rest.length ? t.split(/\s*(?:,(?!\d)|;|\s(?:and|og)\s)\s*/iu).filter(Boolean).map((x) => named(asked.map((q) => q.row.query), x)) : [count];
    if (!asked.length || said.length > asked.length) return;
    for (const x of said) {
      const all = asked.flatMap((q, i) => (q.ask === 'grams' ? [{ i, got: amountOf(x, q.foods[0], !i && !items.length ? open.normal : onePortion(q.foods[0], 'en')?.amount, lifting, q.row.query) }] : []));
      const { i, got } = all.find((a) => a.got?.named) ?? all[0] ?? {};
      if (got && i !== undefined) { const [q] = asked.splice(i, 1), { named: _named, ...much } = got; items.push({ foodId: q.foods[0].id, ...much }); continue; }
      // "8" to how many grams of lasagne: asked again, unless it can be a set
      if (!items.length && !lifting && c.noKey && /^\d+(?:[.,]\d+)?$/u.test(t)) return { ...say(c, `${t} ${foods[0].basis} can’t be right for ${plainName(foods[0], 'en')}. How many ${foods[0].basis === 'ml' ? 'ml' : 'grams'} was it, about?`, `${t} ${foods[0].basis} kan ikke passe (${plainName(foods[0], 'da')}). Cirka hvor mange ${foods[0].basis === 'ml' ? 'ml' : 'gram'} var det?`), pick: open };
      return;
    }
    rest.splice(0, rest.length, ...asked);
  } else {
    const place = /^(?:(?:the|den|nr\.?|nummer|number)\s+)?(?:(1|first|første|one)|(2|second|anden|two)|(3|third|tredje|three))(?:\s+one)?$/iu.exec(t);
    const tapped = foods.length > 1 ? foods[choicesOf(open.row, foods, c.lang).indexOf(text.trim())] : undefined;
    // "make it two" to "Which protein shake was it?": how many, and which one is still the question
    const few = c.noKey && foods.length > 1 && /^(?:make|only|just|gør|lav|kun|bare)(?!\p{L})/iu.test(t) ? t.replace(JUST, '').toLowerCase() : '', many = /^[1-9]$/u.test(few) ? Number(few) : NUMBER_WORDS[few];
    if (many && many < 10) return askFood(c, [{ ask: 'which', row: { ...open.row, amount: many, dim: 'count' }, foods }, ...rest], [], so);
    const words = tokens(t.replace(/^(?:the|den|det|it was|det var)\s+/iu, ''));
    // "300 g" to "The app only has this one. Shall I log it?"
    const much = foods.length === 1 ? amountOf(t, foods[0], onePortion(foods[0], 'en')?.amount, false) : undefined;
    if (much) return finish([{ foodId: foods[0].id, qty: much.qty, ...(much.estimated ? { estimated: true as const } : {}) }]);
    const fit = tapped ? [tapped] : foods.length === 1 && accepts(text) ? foods : place ? [listed[place[1] ? 0 : place[2] ? 1 : 2]].filter((f): f is Food => !!f)
      : words.length ? foods.filter((f) => { const own = tokens([f.name, f.nameEn, f.brand, ...(f.words ?? [])].join(' ')); return isNamed(f, t) || words.every((w) => own.includes(w)); }) : [];
    // "300 g" to "Which pizza was it?": kept, and which one is still the question
    const grams = foods.length > 1 && !fit.length ? /^(\d{1,4}(?:[.,]\d+)?)\s*(g|gr|gram|grams|ml)$/iu.exec(t) : null;
    if (grams) return askFood(c, [{ ask: 'which', row: { ...open.row, amount: Number(grams[1].replace(',', '.')), dim: grams[2].toLowerCase() === 'ml' ? 'ml' : 'g', countWord: undefined }, foods }, ...rest], [], so);
    if (fit.length !== 1) return;
    const p = pickOf(open.row, fit[0], []);
    if (!p.qty || bareCount(p, fit[0])) return askFood(c, [{ ask: 'grams', row: open.row, foods: fit }, ...rest], [], so);
    items.push({ foodId: fit[0].id, qty: p.qty, ...(p.estimated || open.about ? { estimated: true as const } : {}) });
  }
  return finish(items);
}

const SLEPT = "(?:(?:i|jeg|i['’]ve|we)\\s+)?(?:(?:have|har|only|just|kun|lige|maybe|måske|vist)\\s+)*", HOW_WELL = "(?:\\s+(?:(?:really|so|pretty|very|rigtig|virkelig|meget)\\s+)?(?:bad|badly|terribl[ey]|awful|well|good|great|okay|ok|fine|dårligt|elendigt|godt|fint))?";
const HOURS = new RegExp(`^${SLEPT}(?:(slept|sov|sovet|got|fik|fået|had|havde)${HOW_WELL}[\\s,]+(?:(?:for|i|kun|only|just|about|around|like|maybe|måske|omkring|cirka|ca\\.?)\\s+)*)?(\\d{1,2}(?:[.,]\\d{1,2})?)(\\s+(?:and a half|og en halv))?\\s*(?:h|hrs?|hours?|timers?|time)(?:\\s*(?:and\\s+|og\\s+)?(\\d{1,2})\\s*(?:m|mins?|minutes?|minut(?:ter)?)?)?(\\s+(?:of\\s+)?(?:sleep|søvn))?$`, 'iu');
const CLOCK = "(?:kl\\.?\\s*)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?";
const FROM_TO = new RegExp(`^${SLEPT}(?:(?:slept|sov|sovet)${HOW_WELL}\\s+(?:(?:from|fra)\\s+)?${CLOCK}\\s*(?:to|til|till|until|-|–)\\s*${CLOCK}|(?:went to (?:bed|sleep)|fell asleep|gik i seng|faldt i søvn)\\s+(?:(?:at|around|omkring|cirka)\\s+)*${CLOCK}[\\s,]+(?:(?:and|og)\\s+)?(?:(?:i|jeg)\\s+)?(?:woke(?: up)?|got up|vågnede|stod op)\\s+(?:(?:at|around|omkring|cirka)\\s+)*${CLOCK})$`, 'iu');
const LAST_NIGHT = whole('last night|tonight|i nat'), THIS_MORNING = whole('(?:early |late )?this morning|(?:tidligt |sent )?i morges');
/** A line about a night's sleep and nothing else. */
function night(c: LocalContext, text: string): ModelReply | undefined {
  // to a question of the Coach's own it can be the answer; the phone's questions were read before this (OnePlus, 28 Dec)
  if (text.length > 80 || text.includes('?') || (!c.noKey && mayAnswer(c.talk, text))) return;
  const said = mergeDecimals(mergeNumberWords(text.normalize('NFKC').trim().split(/\s+/)).join(' ')).replace(FILLER, ' ').replace(START, '').replace(/[.!\s]+$/u, ''), t = said.replace(LAST_NIGHT, ' ').replace(/\s+/gu, ' ').trim();
  // the Coach can't be asked without a key, so "from 7:12 to 10:03 this morning" is worked out here too (OnePlus, 30 Dec)
  const early = c.noKey && THIS_MORNING.test(t), clock = wallClock(c.now, c.tz), hour = clock.h, morning = hour < 12;
  const bare = early ? t.replace(THIS_MORNING, ' ').replace(/\s+/gu, ' ').trim() : t, h = HOURS.exec(bare), span = FROM_TO.exec(bare);
  let minutes = 0, times: { asleep: number; up: number } | undefined, late = false;
  if (h && (h[5] || /slept|sov/iu.test(h[1] ?? '') || (h[1] && morning))) minutes = Math.round(Number(h[2].replace(',', '.')) * 60) + (h[3] ? 30 : 0) + Number(h[4] ?? 0);
  else if (span) {
    const [h1, m1, half1, h2, m2, half2] = span[1] ? span.slice(1, 7) : span.slice(7, 13);
    const at = (x: string, m: string | undefined, half?: string) => (Number(x) % (half ? 12 : 24) + (half?.toLowerCase() === 'pm' ? 12 : 0)) * 60 + Number(m ?? 0);
    const from = at(h1, m1, half1), to = at(h2, m2, half2);
    // begun after six and over by now: this morning, said or not, as long as the evening's seven o'clock isn't here yet
    const now = hour * 60 + clock.min, today = from >= 360 && from < 720 && to > from && to <= now;
    late = c.noKey && today && (early || now < from + 720);
    if (early && to > now) return;
    // "from 13 to 17" is a nap: the night stays what it was, and the Coach puts it beside it
    if (from >= 600 && to > from && !late) return;
    // "11 to 7" is the evening: nobody sleeps 20 hours
    minutes = (to - from + 2880) % 1440;
    if (minutes > 840) minutes -= 720;
    times = { asleep: (to - minutes + 1440) % 1440, up: to };
  }
  // a night and never a nap: said in the morning or as last night, or as long as only a night is. "Only got 5 hours of sleep" is a
  // short night, whatever the hour (OnePlus, 27 Dec); three hours in the afternoon can be a nap, and so can four beside a night that is there, so those are asked. The rest is the Coach's
  if (!(minutes >= (late ? 10 : 60) && minutes <= 840) || /(?<!\p{L})(?:nap|napped|lur|power ?nap)(?!\p{L})/iu.test(text)) return;
  const slept: Act = { how: 'do', name: 'log_sleep', minutes, day: c.today, ...(times ? { times } : {}) };
  if (late) {
    // slept on after a whole night, or too short to be one: beside the night, like the watch's own (src/health/sleep.ts)
    const got = nightOn(c.e.allRecords(), c.today, c), before = got?.state === 'known' ? got.night : undefined, begun = momentOn(c.today, { h: Math.floor(times!.asleep / 60), min: times!.asleep % 60 }, c.tz);
    if (before ? before.end !== undefined && before.end <= begun : minutes < LATE_NIGHT_MIN) return done(c, [{ how: 'do', name: 'log_sleep', minutes, napMin: minutes, day: c.today }]);
    // the same sleep as the watch saw goes by what they say; one written without its times can be this one or another
    if (!before || before.start !== undefined) return done(c, [slept]);
  }
  const known = c.e.allRecords().some((r) => r.kind === 'sleep' && !r.deleted && r.day === c.today);
  const sure = minutes >= 180 && (morning || (early && (!!span || !known)) || LAST_NIGHT.test(said) || (!known && minutes >= (span ? 300 : 240)));
  if (sure) return done(c, [slept]);
  const long = `${Math.floor(minutes / 60)} ${c.lang === 'da' ? 't' : 'h'}${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  return c.noKey ? say(c, `Was that last night? Then I’ll save ${long} of sleep.`, `Var det i nat? Så gemmer jeg ${long} søvn.`, [{ ...slept, how: 'offer' }]) : undefined;
}
/** "I slept 7 hours", "slept 1 to 9", "sov fra 23:30 til 7": last night, on the day they woke up. Without a key also together with
 * something else: "slept 7 hours and weigh 82.5". */
export function localSleep(c: LocalContext, text: string): ModelReply | undefined {
  const whole = night(c, text);
  if (whole || !c.noKey || !/slept|sleep|sov|søvn/iu.test(text)) return whole;
  for (const cut of text.matchAll(/\s*(?:[,;.]\s+|,?\s(?:and|og)\s+)/giu)) {
    const two = [text.slice(0, cut.index), text.slice(cut.index + cut[0].length)], at = two.findIndex((x) => night(c, x)), sleep = at < 0 ? undefined : night(c, two[at]), other = at < 0 ? undefined : localLog(c, two[1 - at]);
    if (sleep && other && [sleep, other].every((r) => r.actions.length && r.actions.every((a) => a.how === 'do'))) return { ...other, actions: at ? [...other.actions, ...sleep.actions] : [...sleep.actions, ...other.actions] };
  }
  return undefined;
}

/** A report of food, water, weight or sport → what to log, a question, or nothing (the Coach answers). */
export function localLog(c: LocalContext, text: string): ModelReply | undefined {
  const records = c.e.allRecords();
  if (text.length > 300 || anotherOne(text)) return;
  const answered = answerPick(c, text, records);
  if (answered) return hadAt(answered, c.talk.openPick?.at);
  const instead = c.noKey ? afterNo(text) : undefined;
  if (instead) return inItsPlace(c, localLog(c, instead));
  const r = report(text);
  if (!r) return;
  if (dayInDoubt(c, r.body) || mealToCome(c, text)) return;
  // after a question of the Coach's a food can be the answer, unless they said it was eaten. The phone's own "about how many
  // grams?" takes a number: another food is something new, and the question stands there with its button
  if (!r.command && !c.noKey && (!c.talk.openPick || c.talk.openPick.guess) && !EATEN.test(r.body) && !bodyReading(r.body) && mayAnswer(c.talk, r.body)) return;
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
      // two weeks at most, and a day's swing: nothing else it could be
      if (Math.abs(last.kg - u.kg) <= 2 && diffDays(c.today, last.day) <= 14) return done(c, [{ how: 'do', name: 'log_weight', kg: u.kg, day }]);
      return say(c, `Is ${n(u.kg, c.lang)} kg your weight?`, `Er ${n(u.kg, c.lang)} kg din vægt?`, [{ how: 'offer', name: 'log_weight', kg: u.kg, day }]);
    }
    const open = parts.find((p) => p.unclear)!;
    return c.noKey ? askBack(c, { ...open, unclear }, acts, open.day ?? c.today, r.body) : undefined;
  }
  const made = acts.length ? checked(c, records, acts, text, day) : undefined;
  return made?.actions.length === acts.length && made.actions.every((a) => a.how === 'do') ? withGuess(c, made, text, day, parts.flatMap((p) => p.sizes ?? [])) : made;
}

/** "no wait, 200 g skyr" right after something else went in: the new one is logged, and taking the other away is one tap. */
function inItsPlace(c: LocalContext, r: ModelReply | undefined): ModelReply | undefined {
  const before = justLogged(c.e, c.talk.lastActions), [old] = before, records = c.e.allRecords();
  if (!r?.actions.length || !old || !r.actions.every((a) => a.how === 'do')) return r;
  if (before.length > 1) return { ...r, say: `${r.say} ${c.lang === 'da' ? 'Det før står der også stadig.' : 'What you said before that is still there too.'}` };
  const what = old.kind === 'food' ? foodWord((old.foodRef && foodAnywhere(old.foodRef, records, c.now)) || old, c.lang) : old.kind === 'water' ? `${n(old.ml, c.lang, 0)} ml ${c.lang === 'da' ? 'vand' : 'water'}` : old.kind === 'activity' ? (old.name ?? ACTIVITY_NAMES[old.type][c.lang]).toLowerCase() : undefined;
  return what ? { ...say(c, `Logged. Was that instead of the ${what}? Then I’ll take that one out.`, `Logget. Var det i stedet for ${what}? Så fjerner jeg det.`, [...r.actions, { how: 'offer', name: 'delete_entry', entryId: old.id }]) } : r;
}

/** "the rice was 150 g", "the water was 300 ml", "the run was 6 km": the one in today's log with that name, put right. */
export function toldAfter(c: LocalContext, text: string): ModelReply | undefined {
  const m = /^(?:(?:and|og|but|men)\s+)?(?:(?:the|my|den|det|min|mit)\s+)?(\p{L}[\p{L} '-]{1,40}?)\s+(?:was|were|var)\s+(?:(?:only|just|kun|bare)\s+)?(\S*\d.*?)[.!\s]*$/iu.exec(text.trim());
  if (!m || text.length > 60) return;
  const records = c.e.allRecords(), ofToday = <K extends 'food' | 'water' | 'activity'>(kind: K) => live(records, kind).filter((r) => dayOf(r, records) === c.today);
  // twice today: the one logged last, when that was within the hour. Else nobody can know which (OnePlus, 28 Dec: a day with skyr on it already)
  const put = (own: { id: string }[], to: string): ModelReply | undefined => {
    const actions = c.e.actions(), when = own.map((r) => ({ entry: r.id, at: actions.find((a) => a.changes.some((x) => x.id === r.id && !x.before))?.at ?? 0 })).sort((a, b) => b.at - a.at), [one, next] = when;
    if (next && (c.now - one.at > 3_600_000 || next.at === one.at)) return say(c, `You have that ${own.length} times today. Open Your log and tap the one it was.`, `Det har du ${own.length} gange i dag. Åbn Din log og tryk på den, det var.`);
    return one && (correctionReply(c.e, one, [], `no, ${to}`, c.today, c.lang) ?? whichOne(c.e, one, `no, ${to}`, c.now, c.today, c.lang));
  };
  if (/^(?:sleep|night|søvnen?|natten)$/iu.test(m[1])) { const minutes = minutesSaid(m[2], 'h'); return minutes ? localSleep(c, `slept ${Math.floor(minutes / 60)} h ${minutes % 60} min`) : undefined; }
  if (/^(?:water|vand(?:et)?)$/iu.test(m[1])) return put(ofToday('water'), m[2]);
  const sport = readSport(`did ${m[1]}`, c.lang) ?? readSport(`did ${m[1].replace(/e?(?:n|t)$/iu, '')}`, c.lang);
  if (sport) return put(ofToday('activity').filter((r) => r.type === sport.type), m[2]);
  const said = turned(text), words = (r: FoodLog) => { const f = r.foodRef ? foodAnywhere(r.foodRef, records, c.now) : undefined; return `${r.name} ${f?.nameEn ?? ''}`; };
  if (!said) return;
  const line = asNamed(said, ofToday('food').map(words)), name = tokens(line.replace(/^\S*\d\s*(?:(?:g|gr|gram|grams|ml|cl|dl|l)(?!\p{L}))?/iu, ''));
  return put(ofToday('food').filter((r) => { const w = tokens(words(r)); return name.length > 0 && name.every((x) => w.includes(x)); }), m[2]);
}
/** ... and nothing of it was logged: then they had it beside the rest. */
export const hadToo = (c: LocalContext, text: string): ModelReply | undefined => { const said = turned(text); return said && /^\S*\d\s*(?:g|gr|gram|grams|ml|cl|dl|l)\s/iu.test(said) ? localLog(c, said) : undefined; };

/** Logged with a size nobody said: what was counted is told, and the real amount can be said right after (OnePlus, 28 Dec). */
function withGuess(c: LocalContext, r: ModelReply, said: string, day: string, sizes: FoodPick[]): ModelReply {
  const items = r.actions.flatMap((a) => (a.name === 'log_foods' ? a.items : [])), soft = items.filter((x) => x.usual || x.estimated);
  const foods = sizes.length ? sizes.map((p) => p.food!.id) : soft.length === 1 ? [soft[0].foodId] : [];
  const pick = foods.length ? { pick: { actions: [], row: sizes[0]?.row ?? { raw: said, amount: 1, dim: 'count' as const, query: '' }, foods, day, said, guess: { at: c.now, ...(sizes.length ? { told: sizes.map((p) => p.row.query) } : {}), ...(sizes.length || soft[0].usual ? { firm: true as const } : {}) } } } : {};
  if (!sizes.length) return { ...r, ...pick };
  const each = sizes.map((p) => { const one = onePortion(p.food!, c.lang)!, other = p.food!.portions.find((x) => x.id !== one.id && x.amount !== one.amount && x.amount >= 10); return { word: p.row.query.toLowerCase(), one, like: `${Math.round(other?.amount ?? one.amount * 0.7 / 10) * (other ? 1 : 10)} ${/ ml\.$/u.test(one.words) ? 'ml' : p.food!.basis}` }; });
  const names = each.map((x) => x.word), usual = each.map((x) => x.one.words).join(' ');
  const like = each.length === 1 ? each[0].like : `${each[0].like} ${each[0].word}`;
  return { ...say(c, `I counted the ${names.join(' and the ')} as a usual size. ${usual} If it was another size, just say how much, like “${like}”.`,
    `Jeg har regnet med en almindelig størrelse (${names.join(' og ')}). ${usual} Var det en anden størrelse, så sig hvor meget, f.eks. “${like}”.`, r.actions), ...pick };
}

/** In a workout a number alone is reps or kilos, unless it can be neither. */
export function maybeSet(records: AnyRecord[], v: number): boolean {
  const gym = live(records, 'session').find((x) => x.state === 'active'), next = gym && nextSet(records, gym.id);
  return !!gym && (v < 30 || v <= 1.5 * Math.max(0, next?.set.planned?.kg ?? 0, ...live(records, 'set').filter((s) => s.done && s.slotId === next?.slot.id).map((s) => s.done!.kg ?? 0)));
}

/** how much of it is logged, in the unit they think of it in */
const sizeOf = (r: FoodLog, food: Food): { size: number; unit: 'g' | 'ml' } => { const ml = mlOf(r, food); return ml ? { size: ml, unit: 'ml' } : { size: r.grams ?? 0, unit: 'g' }; };
/** "200" right after "potatoes" went in as their usual 250 g, "250 ml" after a latte: that food, never the next set (OnePlus, 28 Dec). */
function guessedWrong(c: LocalContext, text: string, open: OpenPick, records: AnyRecord[]): ModelReply | undefined {
  if (c.now - open.guess!.at > 10 * 60_000 || MORE.test(text)) return;
  const by = open.guess!.by ?? c.talk.lastActions, fresh = justLogged(c.e, by), told = open.guess!.told;
  const about = open.foods.flatMap((id, i) => { const food = foodAnywhere(id, records, c.now), own = fresh.filter((r): r is FoodLog => r.kind === 'food' && r.foodRef === id); return food && own.length === 1 ? [{ food, entry: own[0], called: told?.[i] ?? '', ...sizeOf(own[0], food) }] : []; });
  if (!about.length || about.length !== open.foods.length) return;
  const line = named(about.flatMap((x) => [x.called, x.food.name, x.food.nameEn ?? '']), text), each = about.length > 1 ? ofEach(line) : undefined, t = mergeNumberWords((each ?? line).replace(ROUGH, '').split(/\s+/u)).join(' '), gym = live(records, 'session').find((x) => x.state === 'active');
  if (gym && /^\d+(?:[.,]\d+)?$/u.test(t) && (!open.guess!.firm || maybeSet(records, Number(t.replace(',', '.'))))) return;
  const read = about.flatMap((x) => { const got = amountOf(t, x.food, x.size, !!gym, x.called, x.unit); return got && (told || !got.named) ? [{ ...x, got }] : []; });
  if (each) {
    const all = read.flatMap((x) => asMuch(x.entry, x.food, x.got.qty) ?? []);
    return all.length === about.length ? { ...say(c, 'Corrected.', 'Rettet.', all.map((a) => ({ how: 'do', ...a }))), pick: open } : undefined;
  }
  // "250 ml" after a latte and a bun is the latte's
  const which = [read.filter((x) => x.got.named), read.filter((x) => x.got.qty.unit === x.unit), read].find((x) => x.length) ?? [];
  if (!which.length) return;
  const like = `${Math.round(which[0].size * 0.07) * 10} ${which[0].unit} ${which[0].called.toLowerCase()}`;
  if (which.length > 1) return { ...say(c, `Which one was that? Say it with the name, like “${like}”.`, `Hvilken af dem var det? Sig den med navnet, f.eks. “${like}”.`), pick: { ...open, guess: { ...open.guess!, at: c.now, ...(by ? { by } : {}) } } };
  const [{ entry, food, got }] = which, fix = asMuch(entry, food, got.qty), { by: _by, ...guess } = open.guess!, pick = { ...open, foods: [food.id], guess: { ...guess, at: c.now, ...(told ? { told: [which[0].called] } : {}) } };
  if (!fix) return;
  return { ...say(c, 'Corrected.', 'Rettet.', [{ how: 'do', ...fix }]), pick };
}

/** what a food is called in a question */
const foodWord = (f: Pick<Food, 'name' | 'nameEn'>, lang: Lang) => plainName(f as Food, lang).split(',')[0].toLowerCase();
const MORE = whole("another|again|one more|more|also|too|second|seconds|extra|en til|et til|igen|mere|også|ekstra|endnu");
/**
 * The same food again within minutes is a slow phone, a mic and a thumb, or another amount for the same plate more often than
 * a second plate; and a line that waited for internet may have been said again since. Asked, never doubled. 'coach': more
 * than one short question can settle.
 */
function saidTwice(c: LocalContext, records: AnyRecord[], acts: Act[], said: string): ModelReply | 'coach' | undefined {
  const food = acts.length === 1 && acts[0].name === 'log_foods' ? acts[0] : undefined;
  if (!food || MORE.test(said)) return;
  const day = live(records, 'food').filter((r) => dayOf(r, records) === (food.day ?? c.today) && !!r.foodRef);
  const all = (rows: FoodLog[]) => { const own = food.items.map((it) => rows.find((r) => r.foodRef === it.foodId)); return own.every((r): r is FoodLog => !!r) ? own : undefined; };
  const since = all(day.filter((r) => r.at > c.now));
  if (since) {
    const names = [...new Set(since.map((r) => foodWord(foodAnywhere(r.foodRef!, records, c.now) ?? r, c.lang)))].join(c.lang === 'da' ? ' og ' : ' and ');
    return say(c, `You logged ${names} after you said this. Log this one too?`, `Du loggede ${names}, efter du sagde det her. Skal det her også logges?`, [{ ...food, how: 'offer' }]);
  }
  const rows = all(day.filter((r) => c.now - r.at <= 10 * 60_000).sort((a, b) => b.at - a.at));
  if (!rows) return;
  const at = Math.max(...rows.map((r) => r.at)), min = Math.max(1, Math.round((c.now - at) / 60_000));
  const ago = c.lang === 'da' ? `for ${min === 1 ? 'et minut' : `${min} minutter`} siden` : `${min === 1 ? 'a minute' : `${min} minutes`} ago`;
  if (rows.every((r, i) => r.portion.unit === food.items[i].qty.unit && r.portion.amount === food.items[i].qty.amount))
    return c.now - at > 5 * 60_000 ? undefined : say(c, `You logged that ${ago}. Again?`, `Det loggede du ${ago}. En gang til?`, [{ ...food, how: 'offer' }]);
  const [r] = rows, { qty } = food.items[0], own = foodAnywhere(r.foodRef!, records, c.now), now = own && measure(own, qty)?.portion;
  if (rows.length > 1 || !now || r.portion.unit !== now.unit || r.portion.label !== now.label || (food.meal && food.meal !== r.meal)) return c.noKey ? undefined : 'coach';
  const u = now.unit === 'g' || now.unit === 'ml' ? ` ${now.unit}` : '', much = (v: number) => `${n(v, c.lang)}${u}`, what = `${much(r.portion.amount)} ${foodWord(own, c.lang)}`;
  return say(c, `You logged ${what} ${ago}. Change it to ${much(now.amount)}? If you had both, say “${much(now.amount)} more”.`, `Du loggede ${what} ${ago}. Skal det rettes til ${much(now.amount)}? Fik du begge dele, så sig “${much(now.amount)} mere”.`,
    [{ how: 'offer', name: 'fix_food', foodId: r.id, amount: now.amount }]);
}

/** The last look before anything is logged: numbers that look wrong, a day's total said again, a practice the watch has. */
export function checked(c: LocalContext, records: AnyRecord[], acts: Act[], said: string, day: string): ModelReply | undefined {
  const only = acts.length === 1 ? acts[0] : undefined;
  const twice = saidTwice(c, records, acts, said);
  if (twice) return twice === 'coach' ? undefined : twice;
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

const NO = /^\s*(?:no|nope|nej|niks|none|ingen)(?![\p{L}])[\s,.!]*(?:of (?:them|these|those)|af (?:dem|de her))?[\s,.!]*(?:thanks|thank you|tak|ellers tak|don['’]t|lad være)?[\s.!]*$/iu;
const OURS: Proposal['name'][] = ['fix_sets', 'copy_foods', 'log_foods', 'log_water', 'log_weight', 'log_activity', 'undo_last', 'fix_food', 'move_session', 'move_planned', 'start_workout', 'log_set', 'log_sets'];
/** "250 ml" or "no, 250" to "Shall I log another 500 ml?": that one, with this amount. */
function inOffer(c: LocalContext, p: Proposal, text: string): ModelReply | undefined {
  const t = (afterNo(text) ?? text).trim().replace(/[.!\s]+$/u, ''), records = c.e.allRecords(), bare = /^\d+(?:[.,]\d+)?$/u.test(t);
  if (t.length > 30 || (bare && afterNo(text) === undefined && maybeSet(records, Number(t.replace(',', '.'))))) return;
  const yes = (a: Proposal) => say(c, 'Okay.', 'Okay.', [{ how: 'do', ...a }]);
  if (p.name === 'log_weight') { const kg = /^(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilos?)?$/iu.exec(t); return kg ? yes({ ...p, kg: Number(kg[1].replace(',', '.')) }) : undefined; }
  if (p.name === 'log_sleep') { const minutes = minutesSaid(t, 'h'); return minutes && minutes >= 60 && minutes <= 960 ? yes({ ...p, minutes }) : undefined; }
  if (p.name === 'log_water') { const r = understand(`${bare ? `${t} ml` : t} water`); return r.kind === 'water' && r.ml >= 50 && r.ml <= 3000 ? yes({ ...p, ml: Math.round(r.ml) }) : undefined; }
  if (p.name !== 'log_foods' || p.items.length !== 1) return;
  const [it] = p.items, food = foodAnywhere(it.foodId, records, c.now), much = food && amountOf(t.replace(JUST, ''), food, measure(food, it.qty)?.basisAmount, false);
  // "no wait, only one" to "You logged that a minute ago. Again?": the one that is there
  if (much && /^(?:only|just|kun|bare)(?!\p{L})/iu.test(t) && live(records, 'food').some((r) => r.foodRef === it.foodId && dayOf(r, records) === c.today && c.now - r.at < 600_000)) return say(c, 'It’s logged once already, so I left it at that.', 'Den er allerede logget én gang, så det bliver ved den.');
  // "make it two" there: the one that stands and one more
  if (much && /^(?:make|gør|lav)(?!\p{L})/iu.test(t) && c.talk.convo.at(-1)?.text.match(/Again\?|En gang til\?/u)) { const r = live(records, 'food').filter((x) => x.foodRef === it.foodId && dayOf(x, records) === c.today).sort((a, b) => b.at - a.at)[0], now = measure(food!, much.qty)?.portion; if (r && now && r.portion.unit === now.unit) return say(c, 'Okay.', 'Okay.', [{ how: 'do', name: 'fix_food', foodId: r.id, amount: now.amount }]); }
  return much ? yes({ ...p, items: [{ foodId: it.foodId, qty: much.qty, ...(much.estimated ? { estimated: true as const } : {}) }] }) : undefined;
}
/** "yes" or "no" to the button under the last answer: that change, at once. When the answer asked more than that one thing, or
 * something else, the model reads it. "yeah" to a beginner's plan took the model 14.9 seconds (24 Dec). */
/** "a normal one", to "About how many grams?" with a normal portion on the button */
const NORMAL = /^(?:(?:just|like|about|a|an|en|et|the|bare|sådan|vel)\s+)*(?:normal|regular|average|standard|typical|usual|almindelig|gennemsnitlig)t?(?:\s+(?:one|size|sized|amount|portion|plate|serving|størrelse|tallerken|mængde))*[.!\s]*$/iu;
export function localYesNo(c: LocalContext, text: string): ModelReply | undefined {
  const offer = c.talk.pending.length === 1 ? c.talk.pending[0] : undefined, last = c.talk.convo.at(-1);
  const asked = last?.role === 'coach' && (last.text.match(/\?/gu) ?? []).length === 1 && OFFERS.test(last.text);
  if (!offer || !(c.noKey || asked || OURS.includes(offer.proposal.name))) return;
  if (NO.test(text)) return say(c, 'Okay, I’ll leave it.', 'Okay, jeg lader det være.');
  const other = c.noKey && !c.talk.openPick ? inOffer(c, offer.proposal, text) : undefined;
  if (other) return other;
  if (!accepts(text) && !(c.talk.openPick?.grams && NORMAL.test(text))) return;
  return offer.proposal.name === 'change_plan' ? { ...say(c, 'Done.', 'Klaret.'), actions: [{ how: 'do', ...offer.proposal }] } : say(c, 'Okay.', 'Okay.', [{ how: 'do', ...offer.proposal }]);
}

const UNDO = /^(?:(?:no|nej|ups|oops|wait|vent|ok|please|hov)[,.!\s]+)*(?:undo|fortryd|annuller|roll back|take (?:that|it|(?:all|everything)(?: of (?:it|that))?|the whole (?:thing|day)) back|tag (?:lige )?(?:det|den|det hele|alt(?: sammen)?)(?: (?:sidste|seneste)(?: (?:logning|registrering|ændring|ting))?)? tilbage|(?<removes>delete|remove|slet|fjern)(?=\s+(?:that|it|det|the last|det sidste|den sidste)))(?:\s+(?<what>.+?))?[.!\s]*$/iu;
const LAST = /^(?:(?:that|it|this|all|all of|everything|whole|day|hele|alt|dag|dagen|the|my|min|mit|last|latest|newest|most recent|one|thing|change|entry|log|i logged|i did|logning|jeg loggede|nyeste|det|den|det sidste|den sidste|sidste|seneste|igen|again|please|tak|lige|ændring|ændringen|registrering)\s*)*$/iu;
const KINDS: [RegExp, AnyRecord['kind'][]][] = [
  [whole('water|vand|vandet'), ['water']], [whole('weight|weigh-in|bodyweight|vægt|vægten|vejning|vejningen'), ['bodyweight']],
  [whole('food|meal|mad|maden|måltid|måltidet|breakfast|lunch|dinner|snack|morgenmad|morgenmaden|frokost|frokosten|aftensmad|aftensmaden'), ['food']],
  [whole('activity|practice|sport|training|træning|træningen|aktivitet|aktiviteten'), ['activity']],
];
const MEAL_NAMES: [RegExp, Meal][] = [[whole('breakfast|morgenmad|morgenmaden'), 'breakfast'], [whole('lunch|frokost|frokosten'), 'lunch'], [whole('dinner|supper|aftensmad|aftensmaden'), 'dinner'], [whole('snack|mellemmåltid|mellemmåltidet'), 'snack']];
/** Changes nobody made on purpose: they never stand in the way of "undo". */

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
  return (ch) => {
    if (kinds.length && !kinds.includes(ch.kind)) return false;
    const now = records.find((r) => r.id === ch.id);
    if (when.explicit && (!now || dayOf(now, records) !== when.day)) return false;
    if (meal && (now?.kind !== 'food' || now.meal !== meal)) return false;
    if (!said.length) return true;
    if (ch.kind !== 'food' && ch.kind !== 'activity') return false;
    const type = ch.after.type as Activity['type'] | undefined;
    const own = tokens([ch.after.name, ch.after.brand, ...(type && ch.kind === 'activity' ? Object.values(ACTIVITY_NAMES[type]) : [])].filter(Boolean).join(' '));
    return said.every((w) => own.some((x) => sameWord(x, w)));
  };
};

/** "undo" right after a line that isn't logged yet, or "delete the skyr" about it: that line is the one. */
export function undoesLine(text: string, line: string): boolean {
  const m = UNDO.exec(text.trim()), what = m?.groups?.what?.trim() ?? '', own = tokens(line), said = tokens(what.replace(whole('the|my|last|min|mit|den|det|sidste', 'giu'), ' '));
  return !!m && (LAST.test(what) || (!!said.length && said.every((w) => own.some((x) => sameWord(x, w)))));
}
/** what goes as a whole when it is deleted, also when its last change was only a correction */
const wholeEntry = (r: AnyRecord) => ['food', 'water', 'bodyweight', 'activity', 'measurement'].includes(r.kind) || (r.kind === 'healthDay' && !!r.sleepSaid);
/** "undo", "fortryd vandet": the newest change. At once when it was made here in the chat, asked first when it wasn't. */
export function localUndo(c: LocalContext, text: string): ModelReply | undefined {
  const m = UNDO.exec(text.trim());
  if (!m) return;
  const what = m.groups?.what?.trim() ?? '';
  const any = LAST.test(what);
  const open = c.e.actions().filter((a) => !a.undoes && !a.undoneBy && a.source !== 'system' && !BACKGROUND.test(a.type))
    .map((a) => ({ a, at: c.saidAt?.get(a.id) ?? a.at })).sort((x, y) => y.at - x.at).map((x) => x.a);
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
  if (m.groups?.removes && last.changes.some((ch) => ch.before)) {
    const left = any && last.source === 'coach' ? last.changes.flatMap((ch) => records.filter((r) => r.id === ch.id && !r.deleted)) : [];
    return left.length && left.every(wholeEntry) ? say(c, 'Deleted.', 'Slettet.', left.map((r) => ({ how: 'do', name: 'delete_entry', entryId: r.id }))) : undefined;
  }
  const today = dayKeyAt(last.at, last.tz, started) === c.today;
  // eggs and skyr logged in one go come back in one go: that is shown first
  if (last.source === 'coach' && today && !back && (!fits || last.changes.every(fits))) {
    // one message can have logged two things ("500 ml vand og 200 g skyr"): "undo" takes the message back
    const turn = any ? /^(.+\.action\.)\d+$/u.exec(last.id)?.[1] : undefined;
    const all = turn ? open.filter((a) => a.id.startsWith(turn)) : [last];
    // "slet det hele" after one line is the whole meal, which is read elsewhere
    if (m.groups?.removes && all.length < 2 && /(?<!\p{L})(?:all|everything|whole|hele|alt)(?!\p{L})/iu.test(what)) return;
    return say(c, 'Undone.', 'Fortrudt.', all.map((a) => ({ how: 'do', name: 'undo_last', actionId: a.id, what: a.label })));
  }
  const when = today ? '' : ` (${dayText(dayKeyAt(last.at, last.tz, started), c.lang)})`;
  return say(c, `${back ? `“${back}” is undone already. ` : ''}Undo “${last.label}”${back ? ' too' : ''}${when}?`, `${back ? `“${back}” er allerede fortrudt. ` : ''}Skal “${last.label}”${back ? ' også' : ''}${when} fortrydes?`,
    [{ how: 'offer', name: 'undo_last', actionId: last.id, what: last.label }]);
}
