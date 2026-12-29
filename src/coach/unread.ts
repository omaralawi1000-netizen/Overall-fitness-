/**
 * The last reader on a phone without a key. The form for a key is for real questions to the Coach; a line about something
 * they ate, weighed, slept or trained never ends there (OnePlus, 27 Dec). What the other readers could not place gets one short
 * question about the part that is missing, or says plainly that the app doesn't keep it.
 */
import type { AnyRecord } from '../engine/model';
import { SPORT_WORDS } from '../engine/week-words';
import { mergeDecimals, mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';
import { fmtNum } from '../engine/units';
import type { ModelReply } from './coach';
import { localLog, localSleep, say, type LocalContext } from './local-log';
import { foodNotNow } from './meant-food';
import { heldFood } from './food-line';
import { afterNo, minutesSaid } from './short-answer';
import { bodyPart } from './own-log';

const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])';
const has = (list: string) => new RegExp(`${W0}(?:${list})${W1}`, 'iu');
const all = (list: string) => new RegExp(`^(?:(?:ok|okay|and|og|well|yeah|ja)[\\s,]+)*(?:${list})(?:[\\s,]+(?:today|now|coach|i dag|nu))?[.!\\s]*$`, 'iu');
/** A question, a wish or an order: that is for the Coach. */
const ASKS = new RegExp(`\\?|^(?:(?:hey|hi|hej|ok|okay|coach|please|so|så|and|og|but|men)[\\s,]+)*(?:what|why|how|when|which|who|where|should|shall|can|could|would|will|is|are|am|do|does|make|plan|give|show|tell|explain|help|change|swap|replace|move|create|build|write|remind|suggest|recommend|compare|analy[sz]e|start|stop|let['’]?s|i (?:want|need|would|feel|think|wonder|have to|can|will|should|am (?:not|so|very|tired|sick|injured))|i['’]?(?:m|d|ll) |hvad|hvorfor|hvordan|hvornår|hvilken|hvilket|hvor|skal|kan|må|er|lav|vis|giv|fortæl|hjælp|skift|byt|flyt|mind|foreslå|anbefal|jeg (?:vil|skal|kan|har brug|føler|tror|synes))${W1}`, 'iu');
const NOTHING = all("(?:jeg )?har (?:slet )?ikke (?:spist|fået|drukket)(?: (?:noget|mad|morgenmad|frokost|aftensmad))?(?: endnu| i dag)*|(?:i )?(?:haven['’]?t|have not) (?:eaten|had|drunk)(?: (?:anything|any food|breakfast|lunch|dinner))?(?: yet| today| so far)*|nothing|nada|ingenting|intet|(?:i )?(?:skipped|missed|didn['’]?t (?:have|eat)|had no|sprang)(?: (?:my|the))? ?(?:breakfast|lunch|dinner|snacks?|anything|morgenmad(?:en)?|frokost(?:en)?|aftensmad(?:en)?)?(?: over)?|(?:i )?(?:ate|had) nothing|jeg (?:sprang|droppede) (?:morgenmaden|frokosten|aftensmaden|det)(?: over)?|jeg (?:har )?(?:ikke )?(?:spist|spiste) (?:ikke noget|noget|ingenting)|no (?:breakfast|lunch|dinner)");
const NEVER_MIND = all("(?:no|nope|nah|nej|niks)[\\s,]+(?:thanks?(?: you)?|tak|ellers tak)|never ?mind|forget (?:it|that)|skip (?:it|that)|leave it|glem det|lad være|lige meget|spring det over");
const HOW_WEIGHED = all('(?:(?:it|they|that|i|det|den|de|jeg) )?(?:(?:was|were|is|are|var|er|blev) )?(?:weighed |weigh |vejet |vejede )?(?:it |them |det |dem )?(raw|dry|uncooked|cooked|boiled|rå|råt|tørt?|kogt|stegt|tilberedt)(?: weight| vægt)?');
/** "weighed raw", "it was cooked": which of the two, when the line says nothing else. */
export const weighedAs = (text: string): 'raw' | 'cooked' | undefined => { const m = HOW_WEIGHED.exec(text.normalize('NFKC').trim()); return m ? (/raw|dry|uncooked|rå|tør/iu.test(m[1]) ? 'raw' : 'cooked') : undefined; };
const YES = all('yes|yep|yeah|sure|ja|jo|do it|go ahead|gør det'), NO = all('no|nope|nah|nej'), THANKS = all('(?:many )?thanks?(?: you)?(?: (?:so much|a lot))?|thx|tak(?: skal du have)?|mange tak|cheers|great|nice|cool|perfect|fedt|super|perfekt');
const SPORT = (Object.keys(SPORT_WORDS) as (keyof typeof SPORT_WORDS)[]).filter((k) => k !== 'other').flatMap((k) => [SPORT_WORDS[k].en, SPORT_WORDS[k].da]).join('|');
const TRAINED = new RegExp(`^(?:(?:i|jeg|just|lige|did|had|went|was|at|to|for|a|the|har|var|til|en|et|my|min) )*(${SPORT}|wrestled|ran|jogged|cycled|biked|swam|rowed|walked|boxed|climbed|practice|sparring|cardio|brød|brydning|brydet|løb|løbet|cyklede|svømmede|roede|gik|gåtur|sport)(?: (?:practice|training|træning|session|class))?(?: (?:today|this (?:morning|afternoon|evening)|tonight|just now|i dag|i morges|i aften|lige))?(?: (?:with|med) (?:my |the |min |mit |a |en )?\\p{L}+(?: \\p{L}+)?)?(?:[\\s,]+(?:for )?(\\d{1,3}))?[.!\\s]*$`, 'iu');
const ATE = has("ate|eaten|eating|drank|drunk|drinking|breakfast|lunch|dinner|snack|meal|food|spiste|spist|drak|drukket|morgenmad|frokost|aftensmad|mellemmåltid|mad|måltid|cheat|takeaway|take ?away|mcdonald['’]?s|mcd|burger king|kfc|sunset|restaurant|buffet|leftovers|rester");
const CREATINE = has('creatine|kreatin|vitamins?|vitaminer?|supplements?|kosttilskud|omega ?3|fish oil|magnesium|zinc|pills?|piller?');

/** "two", "had one": a number and nothing it could be of */
const COUNT = new RegExp(`^(?:(?:i|jeg|had|ate|got|fik|spiste|just|lige) )*(?:${Object.keys(NUMBER_WORDS).join('|')})[.!\\s]*$`, 'iu');
const newestWeight = (records: AnyRecord[]) => records.flatMap((r) => (r.kind === 'bodyweight' && !r.deleted ? [r] : [])).sort((a, b) => b.at - a.at)[0];
const EXAMPLE: [string, string] = ['“200 g skyr”, “bench 80 for 8” or “I weigh 82.5 kg”', '“200 g skyr”, “bænk 80 for 8” eller “jeg vejer 82,5 kg”'];

/**
 * A short answer to a question the phone asked itself, read before anything else can take the number for a set or a weight:
 * minutes of a practice, hours of sleep, how much water (OnePlus, 27 Dec: "an answer must go to the question asked last").
 * A number alone, one with its unit and "no, 60" are all answers (OnePlus, 28 Dec).
 */
export function localAnswer(c: LocalContext, text: string): ModelReply | undefined {
  const before = c.talk.convo.at(-1), said = c.talk.convo.at(-2), asked = (words: string) => before?.role === 'coach' && new RegExp(`(?:^|\\s)(?:${words})`, 'u').test(before.text);
  const t = (afterNo(text) ?? text).normalize('NFKC').trim().replace(/[.!\s]+$/u, '');
  if (!t || t.length > 40) return;
  // the number to "How long was it?" goes with the sport it was about
  if (asked('How long was it|Hvor længe varede det') && said?.role === 'person') {
    const minutes = minutesSaid(t, 'min'), sport = said.text.replace(/[.!\s]+$/u, '').replace(/\s\d+$/u, '').replace(/\s(?:with|med)\s.*$/iu, '');
    return minutes ? localLog(c, `${sport} ${minutes} minutes`) : /^\d/u.test(t) ? localLog(c, `${sport} ${t}`) : undefined;
  }
  if (asked('How much water|About how much water|Hvor meget vand|Cirka hvor meget vand')) {
    const bare = /^(?:(?:about|around|ca\.?|cirka|omkring|just|only|kun|it was|det var)\s+)*(\d+(?:[.,]\d+)?)$/iu.exec(mergeDecimals(mergeNumberWords(t.split(/\s+/u)).join(' '))), v = Number(bare?.[1].replace(',', '.'));
    const lifting = c.e.all('session').some((x) => x.state === 'active');
    // "500" is millilitres, "2" glasses and "1.5" litres; between two sets "8" is reps
    const much = !bare ? t : v >= 50 ? `${v} ml` : !Number.isInteger(v) ? `${v} l` : v <= (lifting ? 3 : 6) ? `${v} ${c.lang === 'da' ? 'glas' : 'glasses'}` : undefined;
    const wet = much ? localLog(c, `${much} ${c.lang === 'da' ? 'vand' : 'water'}`) : undefined;
    if (wet?.actions.length && wet.actions.every((a) => a.name === 'log_water')) return wet;
    return (bare && !much && !lifting) || /^(?:a )?(?:lots?|some|bit|little|not much|enough|(?:en )?(?:del|masse)|meget|lidt|noget|nok)$/iu.test(t) ? say(c, 'About how much water? Say it like “500 ml” or “2 glasses”.', 'Cirka hvor meget vand? Sig det f.eks. som “500 ml” eller “2 glas”.') : undefined;
  }
  if (!asked('How many hours was it|Hvor mange timer blev det')) return;
  const minutes = minutesSaid(t, 'h');
  // "from 23 to 6"
  if (!minutes) return /\d/u.test(t) ? localSleep(c, `slept ${t}`) : undefined;
  return minutes >= 60 && minutes <= 960 ? say(c, 'Logged.', 'Logget.', [{ how: 'do', name: 'log_sleep', minutes, day: c.today }]) : say(c, 'How many hours was it? Say it like “slept 7 hours”.', 'Hvor mange timer blev det? Sig det f.eks. som “sov 7 timer”.');
}

export function unreadLine(c: LocalContext, text: string): ModelReply | undefined {
  const t = text.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (!t || t.length > 200) return;
  const records = c.e.allRecords(), n = (v: number) => fmtNum(v, c.lang, 1);
  const weight = /^(?:(?:i['’]?m|i am|jeg er|weight|weigh|weighing|vægt|vejer)\s+)?(?:at\s+)?(\d{2,3}(?:[.,]\d{1,2})?)\s*(?:kg|kilos?)?(?:\s+(?:today|now|this morning|i dag|nu|i morges))?[.!]*$/iu.exec(t), scale = newestWeight(records);
  if (weight) {
    const kg = Number(weight[1].replace(',', '.')), says = /[a-zæøå]{2}/iu.test(t.replace(/kg|kilos?/iu, ''));
    if (scale ? Math.abs(scale.kg - kg) <= 5 : says && kg >= 35 && kg <= 250) return say(c, `Is ${n(kg)} kg your weight?`, `Er ${n(kg)} kg din vægt?`, [{ how: 'offer', name: 'log_weight', kg, day: c.today }]);
  }
  if (THANKS.test(t)) return say(c, 'Any time.', 'Det var så lidt.');
  if (YES.test(t) || NO.test(t)) return say(c, `Nothing is waiting for an answer. Tell me what you ate or lifted, like ${EXAMPLE[0]}.`, `Der er ikke noget, der venter på svar. Sig, hvad du har spist eller løftet, f.eks. ${EXAMPLE[1]}.`);
  if (NOTHING.test(t) || NEVER_MIND.test(t)) return say(c, 'Okay, then there’s nothing to log.', 'Okay, så er der ikke noget at logge.');
  if (ASKS.test(t)) return;
  const how = weighedAs(t);
  if (how) return say(c, `Which food was that? Say it with the amount, like “200 g chicken, ${how}”.`, `Hvilken mad var det? Sig den med mængden, f.eks. “200 g kylling, ${how === 'raw' ? 'rå' : 'stegt'}”.`);
  const measure = /^(?:(?:my|min|mit)\s+)?(\p{L}+)\s*(?:is|was|er|var|:|at|på)?\s*(\d{2,3}(?:[.,]\d)?)\s*(?:cm|centimeters?|centimeter)[.!]*$/iu.exec(t), part = measure && bodyPart(measure[1]);
  if (measure && part) return say(c, 'Logged.', 'Logget.', [{ how: 'do', name: 'log_measure', part, cm: Number(measure[2].replace(',', '.')), day: c.today }]);
  if (has('body ?fat|fat percentage|fedtprocent').test(t)) return say(c, 'I don’t keep body fat. Your weight and your waist I do, like “waist 84 cm”.', 'Fedtprocent gemmer jeg ikke. Det gør jeg med din vægt og dit livmål, f.eks. “talje 84 cm”.');
  if (has('steps?|skridt').test(t) && /\d/u.test(t)) return say(c, 'Steps come in by themselves from your phone or watch, so there is nothing to log.', 'Skridt kommer ind af sig selv fra din telefon eller dit ur, så der er ikke noget at logge.');
  if (has('slept|sleep|sov|sovet|søvn').test(t) && t.split(' ').length <= 8) return say(c, 'How many hours was it? Say it like “slept 7 hours”.', 'Hvor mange timer blev det? Sig det f.eks. som “sov 7 timer”.');
  const sport = TRAINED.exec(t);
  if (sport && Number(sport[2]) >= 10) { const whole = localLog(c, `${t.replace(/[.!\s]+$/u, '')} minutes`); if (whole) return whole; }
  if (/^(?:(?:i|jeg|had|did|my|a|the|en|et|min) )*(?:practice|training|træning|sport|sparring)(?!\p{L})/iu.test(t)) return say(c, 'Which sport was it, and how long? Say it like “wrestling 90 minutes”.', 'Hvilken sport var det, og hvor længe? Sig det f.eks. som “brydning 90 minutter”.');
  if (sport) return say(c, 'How long was it? Say it in minutes.', 'Hvor længe varede det? Sig det i minutter.');
  if (/\d\s*(?:k?cal|calories|kalorier)(?!\p{L})/iu.test(t) || /\d\s*(?:g|gr|gram|grams)?\s*(?:of\s+)?(?:protein|carbs?|fat|kulhydrat(?:er)?|fedt)[.!\s]*$/iu.test(t))
    return say(c, 'What food was it? I count from the food itself, so say it with how much, like “200 g chicken”.', 'Hvilken mad var det? Jeg regner ud fra selve maden, så sig den med hvor meget, f.eks. “200 g kylling”.');
  // somebody else's lunch, or one he is only thinking about
  if (foodNotNow(text)) return;
  if (/^(?:the )?(?:same|samme|det samme) (?:as|som) (?:yesterday|i går)[.!\s]*$/iu.test(t)) return say(c, 'Which meal? Say it like “same breakfast as yesterday”.', 'Hvilket måltid? Sig det f.eks. som “samme morgenmad som i går”.');
  const usual = /(?<!\p{L})(?:usual|sædvanlige?) (breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad|mellemmåltid)/iu.exec(t)?.[1].toLowerCase();
  if (usual) return say(c, `I can’t find one ${usual} you mostly have, so nothing is logged. Say “same ${usual} as yesterday”, or what was in it, like “200 g skyr and a banana”.`, `Jeg kan ikke finde én ${usual}, du for det meste får, så der er ikke logget noget. Sig “samme ${usual} som i går”, eller hvad der var i det, f.eks. “200 g skyr og en banan”.`);
  if (has('same|samme|usual|sædvanlige?').test(t) && ATE.test(t)) return say(c, 'I can’t find that meal in your log. Say what was in it, like “200 g skyr and a banana”.', 'Jeg kan ikke finde det måltid i din log. Sig, hvad der var i det, f.eks. “200 g skyr og en banan”.');
  if (/^(?:a |some |some more |et |en |lidt |noget |glass(?:es)? of |more )*(?:water|vand)[.!\s]*$|^\d+ (?:glasses|glas)[.!\s]*$/iu.test(t)) return say(c, 'How much water? Say it like “500 ml water” or “2 glasses of water”.', 'Hvor meget vand? Sig det f.eks. som “500 ml vand” eller “2 glas vand”.');
  // the name of a food and nothing else; a restaurant is none
  const food = has("mcdonald['’]?s|mcd|burger king|kfc|sunset|restaurant|buffet").test(t) ? undefined : localLog({ ...c, bare: true }, t);
  if (food) return food;
  if (CREATINE.test(t)) return say(c, 'I only keep what has an amount. Say it like “5 g creatine”.', 'Jeg gemmer kun det, der har en mængde. Sig det f.eks. som “5 g kreatin”.');
  if (ATE.test(t) && t.split(' ').length <= 12) return say(c, 'What was in it? Say each food with how much, like “200 g chicken and 150 g rice”.', 'Hvad var der i? Sig hver ting med hvor meget, f.eks. “200 g kylling og 150 g ris”.');
  if ((/\d/u.test(t) || COUNT.test(t)) && t.split(' ').length <= 8) return say(c, `I can’t tell what that number is. Say it like ${EXAMPLE[0]}.`, `Jeg kan ikke se, hvad tallet er. Sig det f.eks. som ${EXAMPLE[1]}.`);
  // food by the sound of it, and none the app knows: said plainly, with what to do
  const unknown = heldFood(t);
  if (unknown && t.split(' ').length <= 10) return say(c, `I can’t find “${unknown}” in the app’s food list, so nothing is logged. Say what is closest to it, with how much, like “40 g peanuts”.`, `Jeg kan ikke finde “${unknown}” i appens madliste, så der er ikke logget noget. Sig det, der ligner mest, og hvor meget, f.eks. “40 g peanuts”.`);
  return undefined;
}
