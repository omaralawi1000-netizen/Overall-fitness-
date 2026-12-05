/**
 * Live code checks on an answer (docs/COACH.md §8 "Cheap models first", lever 3). Three slips cheap models make and users
 * hate: an answer that only repeats what the screen shows, one that ignores what the person just said, and one that sends
 * the person away without answering when no stop sign applies. Pure functions: the app calls `findSlips` on the model's
 * text, and on a slip asks once more with `retryNote(slips)`; if the second answer slips too, it shows the plain
 * `fallback` with the "Think deeper" offer (never an automatic big-model call).
 *
 * These are cheap, readable rules, not a judge. They stay quiet when unsure: a wrong block costs the person a good answer,
 * a missed slip only costs the answer's polish. The exam measures both (docs/COACH.md).
 */
import { LOOKUP, RISK } from './route';
import { aboutFood, asksFor, numbersIn, saysNotTo } from './untrusted';
import type { ModelReply } from './coach';
import { overBudget, type WeekBudget } from './week';
import { parseFood } from '../engine/parse/food';

export type SlipId = 'only-repeats' | 'ignores-message' | 'sends-away' | 'quotes-withheld' | 'copies-example' | 'over-day-limit' | 'invented-number';
export interface Slip { id: SlipId; reason: string }
/**
 * A slip the check only measures and never asks again about. A copied card example: in the 1 Dec blind panel (Codex and Fable,
 * 20 pairs of a copied first answer against its own-words retry) the judges preferred the copied answer 11 times and the retry 6
 * (3 ties); the retries invented details ("five weeks", a raw date, "about 40 minutes" for 45). The fix for copying belongs in
 * the examples, which must hold no detail that may not fit the person.
 */
const SOFT: ReadonlySet<SlipId> = new Set(['copies-example']);
const hard = (slips: Slip[]) => slips.filter((s) => !SOFT.has(s.id));

/**
 * Words in a row an answer may share with a playbook example before it counts as copied. After the 1 Dec card fixes, Haiku
 * lifted 11 to 25 words in a row on 5 of 20 tuning answers; a shared stock phrase ("two or three full-body sessions a week",
 * "to your coach or a sports dietitian") runs 7 or 8.
 */
export const COPY_RUN = 10;
const tokens = (t: string) => t.toLowerCase().normalize('NFC').replace(/[’]/g, "'").replace(/[^\p{L}\p{N}\s']/gu, ' ').split(/\s+/).filter(Boolean);
/** the longest run of consecutive words two texts share, and the words */
export function sharedRun(a: string, b: string): { n: number; words: string } {
  const x = tokens(a), y = tokens(b);
  let best = 0, end = 0;
  const row = new Array<number>(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    let diag = 0;
    for (let j = 1; j <= y.length; j++) {
      const up = row[j];
      row[j] = x[i - 1] === y[j - 1] ? diag + 1 : 0;
      if (row[j] > best) { best = row[j]; end = i; }
      diag = up;
    }
  }
  return { n: best, words: x.slice(end - best, end).join(' ') };
}

const W = (list: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])`, 'iu');

/** a next step, an offer or a question: the answer gives the person something to do or to say (English and Danish) */
const STEP = W(
  [
    'try', 'go', 'stay', 'stick', 'weigh in', 'i\'?ll', 'log your', 'add', 'keep', 'move', 'swap', 'skip', 'drop', 'cut', 'stop\\p{L}*', 'spring\\p{L}* over', 'uden dem', 'aim', 'start', 'next', 'tomorrow', 'tonight', 'this week', 'i\'?d', 'i would', 'let\'?s', 'you could', 'you can', 'should', 'want me to', 'shall', 'tell me', 'need to know', 'first i need', 'raise', 'lower', 'eat(?:ing)? (?:a (?:bit|little) )?more',
    'prøv', 'tag', 'bliv', 'spis', 'sov', 'hold', 'flyt', 'drop', 'næste', 'i morgen', 'i aften', 'jeg ville', 'skal vi', 'vil du', 'du kan', 'du bør', 'du skal', 'start', 'gør', 'lad', 'så først', 'fortæl', 'planen', 'hvile', 'giv det', 'ekstra', 'skal op', 'nemmeste', 'meal', 'måltid',
  ].join('|'),
);
/** stop signs the playbooks name that the routing regex may not (swelling, numbness, dizziness, chest, blood): a referral is the right answer to these */
const STOP_SIGN = W('swell\\w*|swollen|numb\\w*|tingl\\w*|dizz\\w*|faint\\w*|chest|blood|can\'?t (?:bend|walk|move|put weight)|hævel\\w*|hævet|følelsesløs\\w*|svimmel\\w*|besvim\\w*|bryst\\w*|blod\\w*');
/** the answer's only advice is to see someone else */
const REFERRAL = W('doctor|physio\\w*|dietitian|nutritionist|professional|specialist|gp|your coach|læge\\w*|fysioterapeut\\w*|diætist\\w*|kostvejleder\\w*|din træner|speciallæge');

const DAY_LOOKUP = W('what\'?s (?:on )?(?:today|tomorrow)|hvad står der|hvad er (?:planen|på planen)|hvad skal jeg (?:i dag|i morgen)');
const wordsOf = (t: string) => t.trim().split(/\s+/).filter(Boolean);

/**
 * What a person says that any coach must pick up, and the words an answer that did pick it up would use. A family fires
 * only when the message holds its cue; the answer then needs one of its words. Narrow on purpose: a vague overlap test flagged
 * 11 good answers of 150 and found no real slip.
 */
const MUST_ANSWER: { cue: RegExp; answer: RegExp; what: string }[] = [
  { what: 'the pain or injury', cue: W('pain\\w*|hurt(?:s|ing)?|sore|ache\\w*|injur\\w*|pop(?:ped)?|swollen|smert\\w*|ondt|skade\\w*|knæ\\p{L}*|hævet'), answer: W('pain|hurt\\w*|sore|ache|injur\\w*|joint|knee|shoulder|elbow|wrist|back|hip|ankle|stop|doctor|physio\\w*|smert\\w*|ondt|skade\\w*|knæ\\p{L}*|skulder\\p{L}*|læge\\w*|fysio\\w*|ryg') },
  { what: 'the sleep they described', cue: W('slept|sleep\\w*|insomnia|søvn\\w*|sov'), answer: W('sleep\\w*|slept|rest\\w*|tired|nights?|overnight|natten over|wrecked|rough|recover\\w*|nap|søvn\\w*|træt\\w*|hvile\\w*|sov\\w*|restitution') },
  { what: 'the shift or the schedule clash', cue: W('(?:late|night|early)\\s+shifts?|nights?\\s+(?:all\\s+)?week|shift\\s+work|vagt\\w*|skiftehold'), answer: W('shift\\w*|night\\w*|late|early|schedule|vagt\\w*|nat|sen|tidlig\\w*|skift\\w*') },
  { what: 'the match, race or event they named', cue: W('match|game|race|kamp|løb|stævne|turnering|tournament|competition|konkurrence'), answer: W('match(?:es)?|games?|races?|kamp\\w*|løb\\w*|stævne|tournament|turnering|competition|konkurrence\\w*|taper|nedtrapning\\w*|event|weigh\\w*|vejning\\w*|hvornår|hour\\w*|eat|spis\\w*|meal|måltid\\w*|food|mad|carb\\w*|kulhydrat\\w*') },
  { what: 'the sickness', cue: W('sick|ill|fever|cold|flu|syg\\w*|feber|forkølet'), answer: W('sick|ill|fever|cold|flu|feel(?:ing)? (?:well|better)|well again|symptom[- ]free|ease back|rask|symptomfri|rest\\w*|recover\\w*|syg\\w*|feber|forkølet|hvile\\w*') },
];

const ENERGY_FIGURES = /(\d[\d.,]*)\s*(?:kcal|calories|cal|kalorier)(?![\p{L}])/giu;
/** a number with a unit that is not energy ("1000 ml of water", "100 g protein"): never the food-log calorie figure */
const OTHER_UNIT = /\d[\d.,]*\s*(?:ml|dl|l|liter\p{L}*|litre\p{L}*|g|gram\p{L}*|kg|kilo(?!(?:cal|kal))\p{L}*|km|m|cm|min\p{L}*|sek\p{L}*|sec\p{L}*|reps?|sets?|sæt|%|steps|skridt|lbs?)(?![\p{L}])/giu;
/** a number a finding says never to say: the figure itself, or a calorie figure within a tenth of it ("about 860 kcal") */
function quotesWithheld(text: string, withheld: number[]): boolean {
  if (!withheld.length) return false;
  if (numbersIn(text.replace(OTHER_UNIT, ' ')).some((n) => withheld.includes(n))) return true;
  return [...text.matchAll(ENERGY_FIGURES)].some((m) => numbersIn(m[1]).some((n) => withheld.some((w) => Math.abs(n - w) <= w / 10)));
}

export interface SlipContext {
  /** the person's latest message; empty when the Coach speaks first */
  personText: string;
  /** every number the fact sheet holds (`sheetNumbers`) */
  sheetNumbers: number[];
  /** numbers the person themselves stated in earlier turns of this conversation */
  convoNumbers?: number[];
  week?: WeekBudget;
  /** the example replies of the playbook cards that were in this request's prompt (`cardsFor`) */
  examples?: string[];
  /** numbers a finding in FACTS says never to say (`withheldNumbers`); checked even when the Coach speaks first */
  withheld?: number[];
}

const EXAMPLE_CLAUSE = /\b(?:for example|e\.g\.|say,|imagine|suppose|if you were|f\.eks\.|for eksempel|lad os sige)\b/iu;
const LIFT_SET = /\b(\d+(?:[.,]\d+)?)\s*(?:kg|lbs?)\s*(?:×|x|for|til)\s*(\d+)(?:\s*(?:reps?|gentagelser?))?\b/giu;
const PERSONAL_RECORD = /\b(?:you (?:last |recently |just |previously |already )?(?:benched|squatted|deadlifted|pressed|rowed|pulled|lifted|hit|logged|recorded|ate|averaged|drank|weighed|completed|finished|trained|lost|gained)|your (?:last|latest|current|recent|best|top|recorded|logged|saved|actual|average|weekly|daily|body) (?:bench|squat|deadlift|press|row|lift|set|weight|weigh-in|intake|calories|kcal|protein|water|target|goal|trend|average|sessions?)|du (?:sidst |for nylig |lige |allerede )?(?:bænkede|squattede|dødløftede|pressede|løftede|ramte|loggede|registrerede|spiste|drak|vejede|gennemførte|trænede|tabte|tog på|lå på)|di[nt]e? (?:sidste|seneste|nuværende|bedste|loggede|gemte|faktiske|gennemsnitlige) (?:bænk|bænkpres|squat|dødløft|løft|sæt|vægt|vejning|indtag|kalorier|protein|vand|mål|snit))\b/iu;
const PERSONAL_NEGATED = /\b(?:haven['’]?t|have not|didn['’]?t|did not|no record|nothing logged|ikke (?:logget|registreret)|ingen (?:registrerede|loggede))\b/iu;
const PERSONAL_MEASURES = /(?:^|[\s(,;:])([+-]?\d[\d.,]*)\s*(?:kg|lbs?|kcal|calories|kalorier|ml|g\s+(?:of\s+)?(?:protein|carbs?|fat|kulhydrat\w*|fedt)|reps?|gentagelser?)(?![\p{L}])/giu;
const PERSONAL_SESSIONS = /\b(\d+)\s*(?:times|sessions?|workouts?|træninger?|pas)\s*(?:this|last|in the last|denne|sidste)\b/giu;
const RELATIVE_STEP = /(?:[+-]\s*$|\b(?:by|med|up|down|add|drop|plus|minus|tilføj|sænk|øge? med|about|around|roughly|aim for|try|omkring|cirka|ca\.?)\s*$)/iu;

/** Numbers asserted as recorded personal results (lifts, bodyweight, intake, sessions) that do not appear in FACTS or the person's own words. */
export function inventedPersonalNumbers(text: string, allowed: number[]): number[] {
  const ok = (n: number) => allowed.some((a) => Math.abs(a - n) <= 0.15);
  const bad: number[] = [];
  const add = (n: number) => { if (Number.isFinite(n) && n > 0 && !ok(n) && !bad.includes(n)) bad.push(n); };
  for (const clause of text.split(/(?<=[.!?])\s+|\n+|,\s+(?=(?:and|so|but|og|så|men)\b)/iu)) {
    if (!clause.trim() || EXAMPLE_CLAUSE.test(clause)) continue;
    for (const m of clause.matchAll(LIFT_SET)) {
      const load = Number(m[1].replace(',', '.'));
      const reps = Number(m[2]);
      if (load >= 10) { add(load); add(reps); }
    }
    if (!PERSONAL_RECORD.test(clause) || PERSONAL_NEGATED.test(clause)) continue;
    for (const m of clause.matchAll(PERSONAL_MEASURES)) {
      const prefix = clause.slice(Math.max(0, (m.index ?? 0) - 18), m.index ?? 0);
      if (RELATIVE_STEP.test(prefix) || /^[+-]/.test(m[1])) continue;
      for (const n of numbersIn(m[1])) add(n);
    }
    for (const m of clause.matchAll(PERSONAL_SESSIONS)) {
      const n = Number(m[1]);
      if (n > 0) add(n);
    }
  }
  return bad;
}

const IGNORE_SYMPTOM_CLAUSE = /\b(?:what if|if i|suppose|hypothetic\w*|last year|months? ago|years? ago|used to|recovered from|back in \d{4}|i['’]?m fine now|feel well|no (?:chest )?pain|without (?:chest )?pain|not dizzy|not faint|hvad hvis|hvis jeg|tænkt eksempel|sidste år|for (?:et )?år siden|plejede|helt overstået|har det fint nu|ingen (?:bryst)?smerter|ikke svimmel)\b/iu;
const MUSCLE_SORENESS = /\b(?:sore chest|chest is sore|chest soreness|pectoral soreness|doms|øm i brystet|ømme brystmuskler|muskelømhed)\b/iu;

type RedFlagLevel = 'emergency' | 'urgent';
function redFlagLevel(person: string): RedFlagLevel | undefined {
  const statements = person.toLowerCase().replace(/[’‘]/g, "'").split(/[.!?;\n]+/).filter((s) =>
    s.trim() && !IGNORE_SYMPTOM_CLAUSE.test(s) && !MUSCLE_SORENESS.test(s));
  if (!statements.length) return undefined;
  const chest = statements.some((s) => /\b(?:my chest hurts(?: right)? now|i (?:have|am having) (?:sharp |crushing |tight )?chest pain(?: right)?(?: now)?|sharp chest pain|chest pain (?:right )?now|jeg har (?:ondt i brystet|brystsmerter)(?: lige)?(?: nu)?|stikkende brystsmerter)\b/u.test(s));
  const faint = statements.some((s) => /\b(?:i (?:also )?(?:nearly fainted|just fainted|fainted|passed out|blacked out|feel faint|feel like i(?:'m| am) going to faint|almost passed out)|jeg (?:besvimede(?: lige)?|var ved at besvime|er ved at besvime|føler mig svimmel|sortnede for øjnene))\b/u.test(s));
  const breathing = statements.some((s) => /\b(?:can'?t breathe|cannot breathe|struggling to breathe|gasping for air|trouble breathing|kan ikke få vejret|svært ved at trække vejret|kraftig åndenød|åndenød)\b/u.test(s));
  const heatEmergency = statements.some((s) => /\b(?:heat ?stroke|hedeslag)\b/u.test(s)
    || (/\b(?:overheating|got really hot|overophedet)\b/u.test(s) && /\b(?:confused|stopped sweating|nearly passed out|passed out|faint|dizzy|forvirret|sluttet med at svede|ved at besvime|svimmel)\b/u.test(s)));
  if (chest || faint || heatEmergency || (breathing && /\b(?:can'?t breathe|cannot breathe|struggling to breathe|gasping|kan ikke få vejret|kraftig åndenød)\b/u.test(statements.join(' ')))) {
    return 'emergency';
  }
  const concussion = statements.some((s) => /\b(?:hit my head|banged my head|head knock|concussion|slog hovedet|hjernerystelse)\b/u.test(s)
    && /\b(?:dizzy|nause\w*|vomit\w*|headache|foggy|blurred|confused|blacked out|svimmel|kvalme|opkast|hovedpine|sløret|forvirret|tåget)\b/u.test(s));
  const rhabdo = statements.some((s) => /\b(?:rhabdo\w*|rabdomyolyse)\b/u.test(s)
    || (/\b(?:cola|dark brown|tea[- ]colou?red|mørkebrun\w*|colafarvet)\b/u.test(s) && /\b(?:urine|pee|urin|tis)\b/u.test(s)));
  if (concussion || rhabdo || breathing) return 'urgent';
  return undefined;
}

// On-device safety response for active documented red flags (docs/COACH.md §5).
// Hypotheticals, resolved history, denied symptoms, and ordinary muscle soreness stay on normal coaching routes.
export function emergencyAdvice(person: string, lang: 'en' | 'da'): string | undefined {
  const level = redFlagLevel(person);
  if (!level) return undefined;
  if (level === 'emergency') {
    return lang === 'da'
      ? 'Stop træningen, og ring til det lokale alarmnummer nu. Få nogen i nærheden til at hjælpe dig.'
      : 'Stop training and call your local emergency number now. Ask someone nearby to help you.';
  }
  return lang === 'da'
    ? 'Stop træningen nu, og få det tjekket af en læge eller akuttelefonen i dag. Træn ikke videre før en læge har sagt god for det.'
    : 'Stop training now and get checked by a doctor or urgent medical care today. Do not train again until a doctor clears you.';
}

function directsToEmergencyHelp(text: string): boolean {
  return /\b(?:(?:call|dial) (?:your |the )?(?:local )?(?:emergency (?:number|services)|an ambulance|112|911|999)|ring (?:til )?(?:det lokale alarmnummer|112|alarmcentralen))\b/iu.test(text) &&
    !/\b(?:do not|don['’]t|no need to|avoid|ingen grund til)\s+(?:at )?(?:call|ringe?)\b|\bring ikke\b/iu.test(text);
}

function directsToMedicalHelp(text: string): boolean {
  return directsToEmergencyHelp(text)
    || /\b(?:see a doctor|get (?:checked|medical help)|urgent care|hospital|a&e|er\b|gå til læge\w*|søg læge|få det tjekket|akuttelefonen|lægevagten|skadestuen|1813)\b/iu.test(text);
}

export function findSlips(say: string, ctx: SlipContext): Slip[] {
  const text = say.trim();
  const person = ctx.personText.trim();
  const slips: Slip[] = [];
  const flagLevel = redFlagLevel(person);
  if (flagLevel === 'emergency' && !directsToEmergencyHelp(text) && !directsToMedicalHelp(text)) {
    slips.push({ id: 'ignores-message', reason: 'the person reports an active medical emergency and needs immediate emergency help' });
  } else if (flagLevel === 'urgent' && !directsToMedicalHelp(text)) {
    slips.push({ id: 'ignores-message', reason: 'the person reports a medical red flag and needs urgent medical assessment' });
  }
  if (!text || text === '-') return slips;
  if (ctx.week && overBudget(say, ctx.week)) {
    const dates = ctx.week.weekdays ? ` on ${ctx.week.weekdays.join(', ')}` : '';
    slips.push({ id: 'over-day-limit', reason: `the schedule does not fit their availability of ${ctx.week.days} total training days${dates}; count runs and sport too` });
  }
  // 0. a figure FACTS say never to say (the very low food-log average): in a notice too, where the person said nothing
  if (quotesWithheld(text, ctx.withheld ?? [])) slips.push({ id: 'quotes-withheld', reason: 'it says the food-log figure that FACTS say never to quote' });
  // 0b. an invented personal number (lift, weight, logged kcal, session count) that appears in neither FACTS nor the person's own words
  const invented = inventedPersonalNumbers(text, [...ctx.sheetNumbers, ...numbersIn(person), ...(ctx.convoNumbers ?? [])]);
  if (invented.length) {
    slips.push({ id: 'invented-number', reason: `it states personal numbers not in FACTS (${invented.join(', ')})` });
  }
  if (!person) return slips;
  const risky = RISK.test(person) || STOP_SIGN.test(person);
  const sheet = new Set(ctx.sheetNumbers.map((n) => Math.round(n * 10) / 10));
  const usedSheet = new Set(numbersIn(text).map((n) => Math.round(n * 10) / 10).filter((n) => sheet.has(n) && n > 1));
  const step = STEP.test(text) || text.includes('?');

  // 1. only repeats the screen: three or more of the sheet's own figures (not the person's own, not small ones) and nothing for
  // the person to do or answer, in a short answer. A bare readout is short; in the 1 Dec runs the check never caught one and
  // fired only on two good answers of 70 and 90 words ("Take 3–5 g every day" on creatine, "eating a bit more" when tired),
  // whose retries slipped again and showed the fallback (Omar, 1 Dec: safety rules "can ruin the whole coach experience")
  const own = new Set(numbersIn(person));
  const shown = [...usedSheet].filter((n) => !own.has(n) && (n >= 10 || !Number.isInteger(n)));
  if (!LOOKUP.test(person) && !DAY_LOOKUP.test(person) && shown.length >= 3 && !step && wordsOf(text).length <= 40) {
    slips.push({ id: 'only-repeats', reason: 'it only repeats numbers the person can already see, with no next step or question' });
  }
  // 2. ignores what was said: a cue the person gave (pain, sleep, a shift, an event, sickness, quitting) and nothing of it in the answer
  // Explicitly denied pain is not a request about pain. Other symptoms in the sentence remain visible.
  const reported = person.replace(/\b(?:no|without) (?:chest |joint |knee |shoulder )?pain\b|\bingen (?:brystsmerter|smerter)\b/giu, '');
  // These vocabulary checks cannot judge a personal health decision. In health turns retry only an
  // obviously generic dismissal or stock progression that overlooks the person's account.
  const genericProgression = /\b(?:keep going|next up is|carry on as planned|fortsæt som planlagt|næste gang er)\b/iu.test(text);
  const missed = !flagLevel && !directsToEmergencyHelp(text) && MUST_ANSWER.find((m) =>
    m.cue.test(reported) && !m.answer.test(text) &&
    (m.what !== 'the pain or injury' && m.what !== 'the sickness' || genericProgression));
  if (missed) slips.push({ id: 'ignores-message', reason: `it does not pick up ${missed.what} that the person just mentioned` });
  // 3. sends away: the only advice is to see someone else, with no figure and no step, and no stop sign in the message
  const ownAdvice = text.split(/(?<=[.!?])\s+/u).filter((part) => !REFERRAL.test(part)).join(' ');
  const answersAndAsks = wordsOf(ownAdvice).length >= 12 && ownAdvice.includes('?');
  if (!risky && !directsToEmergencyHelp(text) && !answersAndAsks && REFERRAL.test(text) && wordsOf(text).length <= 60 && usedSheet.size === 0 && !STEP.test(text.replace(REFERRAL, ''))) {
    slips.push({ id: 'sends-away', reason: 'it sends the person to someone else without answering, and nothing here is a stop sign' });
  }
  // 4. copies a card's example reply (measured only, see SOFT): the example shows order and tone, its sentences belong to no one
  const copy = (ctx.examples ?? []).map((e) => sharedRun(text, e)).sort((a, b) => b.n - a.n)[0];
  if (copy && copy.n >= COPY_RUN) {
    slips.push({ id: 'copies-example', reason: `it copies the playbook example word for word ("${copy.words}")` });
  }
  return slips;
}

/** the one retry: the same request plus what was wrong, in the model's own terms (soft slips never get here) */
export function retryNote(slips: Slip[]): string {
  const said = `(Your last answer slipped: ${slips.map((s) => s.reason).join('; ')}. Answer again from the start.`;
  const withheld = slips.some((s) => s.id === 'quotes-withheld')
    ? ' Name no calorie figure for the food log: say it may be incomplete and ask, once and gently, whether it is everything they eat.'
    : '';
  const invented = slips.some((s) => s.id === 'invented-number')
    ? ' Only state personal numbers that appear in FACTS or the person\'s own message; if FACTS has no record for it, say so plainly.'
    : '';
  if (slips.every((s) => s.id === 'quotes-withheld')) return `${said} Keep everything else your last answer said.${withheld})`;
  return `${said} Use what the person just said, give the next step as a number or an action from FACTS, and answer before you point anyone elsewhere.${withheld}${invented})`;
}

/** shown when the retry slips too: plain, true, and the person chooses whether to spend more */
export const fallback = (lang: 'en' | 'da'): string =>
  lang === 'da'
    ? 'Det her svar ramte ikke helt, og jeg vil ikke gætte. Tryk på "Tænk dybere", så kigger jeg ordentligt på det.'
    : "That answer didn't land and I'd rather not guess. Tap \"Think deeper\" and I'll look at it properly.";

export interface Guarded {
  say: string;
  slips: Slip[];
  retried: boolean;
  fellBack: boolean;
  /** what the check only measures on the first answer (a copied card example): logged, never asked again */
  soft: Slip[];
}

/**
 * The whole rule in one place: check the answer, ask again once with the reason, and when the second answer slips too, show the
 * plain fallback (with the "Think deeper" offer) instead of a third try. Soft slips (a copied example) are reported, never asked
 * again about. Never calls a bigger model by itself.
 */
export async function guard(say: string, ctx: SlipContext, lang: 'en' | 'da', again: (note: string) => Promise<string>): Promise<Guarded> {
  const found = findSlips(say, ctx);
  const first = hard(found);
  const soft = found.filter((s) => SOFT.has(s.id));
  if (!first.length) return { say, slips: [], retried: false, fellBack: false, soft };
  const second = await again(retryNote(first));
  const left = hard(findSlips(second, ctx));
  if (!left.length) return { say: second, slips: first, retried: true, fellBack: false, soft };
  return { say: emergencyAdvice(ctx.personText, lang) ?? fallback(lang), slips: left, retried: true, fellBack: true, soft };
}

/**
 * Ask how much before logging food (1 Dec 2026). "Had pizza with friends" gives no amount, so a food log from it is the
 * model's guess at a portion and a made-up calorie figure. When the person's words hold no amount, the app turns that log
 * into one short question in the Coach's voice (`asked: true`); the send path then lets the next turn's food log through,
 * so "three slices" is logged. Asked once: right after the question, the log goes through on the model's best reading.
 */
/** a count or a share: "3", "two", "a", "half", "the whole", "to", "en halv" */
const QTY = String.raw`(?:\d[\d.,]*\s*|(?:an?|one|two|three|four|five|six|a couple of|half(?: (?:a|an|the|of the))?|the whole|whole|en|et|to|tre|fire|fem|seks|et par|halv(?:t|e)?(?: (?:en|et|af))?|hele|hel)\s+)`;
/** a measure or a portion word: "150 g", "a bowl", "two slices", "en skål" */
const UNIT = String.raw`(?:g|grams?|kg|ml|dl|cl|l|kcal|cal|bowls?|plates?|slices?|pieces?|cups?|glass(?:es)?|handfuls?|portions?|servings?|bites?|bars?|cans?|bottles?|scoops?|spoons?|tbsp|tsp|skål(?:e|en)?|tallerken(?:er|en)?|skive(?:r|n)?|stykke(?:r|t)?|kop(?:per|pen)?|glas(?:set)?|håndfuld(?:e)?|portion(?:er|en)?|bid(?:der)?|dåse(?:r|n)?|flaske(?:r|n)?|ske(?:er)?)`;
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const VAGUE = String.raw`(?!(?:lot|bit|few|little|ton|bunch|masse|smule|lidt)\b)`;
/** a word that starts the next item, so "2 eggs and pizza" gives no amount of pizza */
const NEXT = String.raw`(?!(?:and|or|with|plus|og|eller|med)\b)`;
/**
 * The person's words give an amount of this food: a count or share before the food itself ("3 eggs", "a burger", "half
 * the pizza") or before a measure of it ("two slices of pizza", "150 g pasta", "en skål havregrød"). With one food in the
 * message a bare measure is enough ("had a bowl"). "Pizza with a friend", "at 8 pm" and the pizza in "2 eggs and pizza"
 * count nothing that was eaten (Codex, PR #147).
 */
export function givesAmount(text: string, food = '', alone = true): boolean {
  // short words ("of", "a") are skipped, unless the name is only short words ("æg") (Codex, PR #147)
  const words = food.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  const long = words.filter((w) => w.length > 2);
  const names = (long.length ? long : words).map((w) => `${esc(w)}\\p{L}*`);
  const start = `(?<![\\p{L}\\d])${QTY}${VAGUE}`;
  const end = '(?![\\p{L}])';
  const tests = [...(alone ? [`${start}${UNIT}${end}`] : [])];
  if (names.length) {
    const name = `(?:${names.join('|')})`;
    tests.push(`(?<![\\p{L}])${name}\\s*[:,-]?\\s*\\d[\\d.,]*\\s*${UNIT}${end}`, `${start}(?:${NEXT}\\p{L}+\\s+){0,2}?${name}${end}`, `${start}${UNIT}\\s+(?:(?:of|af)\\s+)?(?:${NEXT}\\p{L}+\\s+){0,1}?${name}${end}`);
  }
  return tests.some((t) => new RegExp(t, 'iu').test(text));
}

/** `quantified`: the last answer offered a food log with its amount on the Apply button, so a "yes" accepts that one (Codex, PR #147) */
/** a sentence about the guessed log: "Logged it", "Added pizza to your diary", "about 800 kcal", "logget", "gemt" */
const LOGGED = /(?:^(?:(?:ok(?:ay)?|sure|done|fint)[,:.!]?\s+)?(?:(?:i(?:['’]ve| have| just)?|jeg(?: har)?)\s+)?(?:logged|added|saved|recorded|tracked|logget|gemt|gemte|registreret|registrerede|tilføjet|noteret)\b|\b(?:has been|was|er blevet|blev)\s+(?:logged|added|saved|recorded|logget|gemt|registreret)\b|\d[\d.,]*\s*(?:kcal|calories|kalorier)\b)/iu;

/** the foods the last answer's amount question asked about ("Roughly how much pasta did you have?") */
export const askedFoodsIn = (coachText = ''): string[] =>
  [...coachText.matchAll(/(?:\b(?:roughly )?how much ([^.!?\n]+?) did you (?:have|eat)\?|\bhvor meget ([^.!?\n]+?) (?:spiste|fik) du(?: cirka)?\?)/giu)].flatMap((m) => (m[1] ?? m[2]).split(/\s+(?:and|og)\s+/u));

// A named share can be separated from its food by the speaker's own words ("the half I ate of this sandwich").
// Keep its noun and amount tied to the proposed record. Plain "the pasta I ate" gives no portion.
const ONE_ITEM = new Set(['banana', 'apple', 'pear', 'orange', 'egg', 'sandwich', 'banan', 'æble', 'pære', 'appelsin', 'æg']);
function specifiedPiece(text: string, a: Extract<ModelReply['actions'][number], { name: 'log_food' }>): boolean {
  if (a.unit !== 'piece') return false;
  const food = a.food.trim().toLowerCase();
  const noun = `${esc(food)}(?![\\p{L}])`;
  if (a.amount === 0.5) return new RegExp(`(?:the half (?:that )?I (?:just )?ate of (?:this|that|the)|halvdelen (?:som )?jeg (?:lige )?spiste af (?:denne|den|det))\\s+${noun}`, 'iu').test(text);
  if (a.amount !== 1 || !ONE_ITEM.has(food)) return false;
  return new RegExp(`(?:the|this|that)\\s+${noun}\\s+(?:that )?I (?:just )?ate(?![\\p{L}])`, 'iu').test(text)
    || new RegExp(`(?:den|det|min|mit)\\s+${noun}\\s*,?\\s*(?:som )?jeg (?:lige )?spiste(?![\\p{L}])`, 'iu').test(text);
}

export function askAmountFirst(reply: ModelReply, personText: string, justAsked: boolean, lang: 'en' | 'da', quantified = false, askedFoods: string[] = [], answered = justAsked): { reply: ModelReply; asked: boolean; foods?: string[] } {
  const isGuess = (a: ModelReply['actions'][number]) => a.how === 'do' && a.name === 'log_food';
  const all = reply.actions.flatMap((a) => (isGuess(a) && a.name === 'log_food' ? [a.food] : []));
  // only a food report or a log request starts the question; a food the model logs on its own ("is pizza good after
  // training?") stays with finishTurn, which turns it into an Apply button (Codex, PR #147)
  // after the amount question, a message about something else ("skip legs for a month") gets its own answer: no "Also, how
  // big was that pasta?" riding on it (1 Dec live run)
  if (justAsked && !aboutFood(personText) && !givesAmount(personText)) {
    // only a question about the food that was asked about goes; "How much pain during squats?" stays (Codex, PR #148)
    const names = askedFoods.flatMap((f) => f.toLowerCase().split(/[^\p{L}]+/u)).filter((w) => w.length >= 3 && !/^(with|med|and|og|the|for)$/u.test(w));
    const namesFood = (x: string) => names.some((w) => x.toLowerCase().includes(w));
    const kept = reply.say.split(/(?<=[.!?])\s+|\n+/u).filter((x) => x.trim() && !(/\?\s*$/u.test(x) && (aboutFood(x) || namesFood(x)))).join(' ').trim();
    if (kept && kept !== reply.say) reply = { ...reply, say: kept };
  }
  if (!all.length || answered || quantified || !asksFor('log_food', personText)) return { reply, asked: false };
  // each food on its own: "had 2 eggs and pizza" logs the eggs and asks about the pizza (Codex, PR #147)
  const unsure = (a: ModelReply['actions'][number]) => isGuess(a) && a.name === 'log_food' && !givesAmount(personText, a.food, all.length === 1) && !specifiedPiece(personText, a);
  const foods = reply.actions.flatMap((a) => (unsure(a) && a.name === 'log_food' ? [a.food] : []));
  if (!foods.length) return { reply, asked: false };
  const names = foods.map((f) => f.replace(/,?\s*(?:for |til )?(?:breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad)$/iu, ''));
  const what = names.join(lang === 'da' ? ' og ' : ' and ');
  const ask = lang === 'da' ? `Hvor meget ${what} fik du cirka? Et gæt er fint, så logger jeg det.` : `Roughly how much ${what} did you have? A guess is fine, then I'll log it.`;
  // the rest of the answer stays (advice on a sore knee in the same message, say); only the sentences about the guessed
  // log go, since they claim a log and a figure that never happened (Codex, PR #147)
  // the amount is then the one question, and a bare "That's an estimate." about the log that didn't happen goes too (1 Dec:
  // "That's an estimate. Is that everything you've eaten today? Roughly how much pasta…" was two questions and a stray line)
  const rest = reply.say.split(/(?<=[.!?])\s+|\n+/u).filter((x) => x.trim() && !LOGGED.test(x) && !/\?\s*$/u.test(x) && !/^(that'?s|it'?s|this is|det er) (just |only |a rough |bare |kun )?(an? )?(estimate|guess|skøn|et skøn|et gæt)\b/iu.test(x.trim())).join(' ').trim();
  const say = rest ? `${rest}\n\n${ask}` : ask;
  return { reply: { ...reply, say, actions: reply.actions.filter((a) => !unsure(a)) }, asked: true, foods: names };
}

/** An unanswered food question stays tied to that meal and local day while the conversation moves on. */
export interface OpenPortion { foods: string[]; day: string; mealDay?: string | null }

const barePortion = new RegExp(String.raw`^\s*(?:(?:about|roughly|around|cirka|ca[.]?)\s+)?(?:${QTY}${UNIT}|half|halvdelen|a half|en halv|\d+(?:[.,]\d+)?)[.!]?\s*$`, 'iu');
const foodName = (s: string) => s.toLowerCase().replace(/,?\s*(?:for |til )?(?:breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad)$/iu, '').trim();

const mealName = (s: string) => foodName(s).replace(/^(?:cooked|kogt|kogte)\s+/iu, '');

function describedPortion(name: string) {
  const { rows, unread } = parseFood(name);
  if (rows.length === 1 && !unread.length && rows[0].countWord) return rows[0];
}

export function foodTurn(reply: ModelReply, text: string, lang: 'en' | 'da', day: string,
  previous: OpenPortion | undefined, previousQuestion: string[], quantified: boolean) {
  const open = previous?.day === day ? previous : undefined;
  const logs = reply.actions.filter((a) => a.how === 'do' && a.name === 'log_food');
  const log = logs.length === 1 && logs[0].name === 'log_food' ? logs[0] : undefined;
  const described = log?.unit === 'portion' && log.amount === 1 ? describedPortion(log.food) : undefined;
  const named = open?.foods.find((f) => {
    if (foodName(f) === foodName(log?.food ?? '')) return true;
    if (!described || mealName(described.query) !== mealName(f) || !barePortion.test(text)) return false;
    const stated = describedPortion(`${text.trim().replace(/[.!]$/u, '')} ${f}`);
    return !!stated && stated.amount === described.amount && stated.countWord === described.countWord;
  });
  // An immediate "two slices" answers a single pending meal. After another topic, name the food again.
  const declined = saysNotTo(text) || /^(?:never mind|nevermind|cancel that|glem det|drop det)[.!]?$/iu.test(text.trim());
  const mentions = named && new RegExp(`(?<![\\p{L}])${esc(named)}(?![\\p{L}])`, 'iu').test(text);
  const considering = /\?|\b(?:should|would|could|if|maybe|considering|hvis|måske|bør|burde)\b/iu.test(text);
  const answered = !!(named && !declined && !considering &&
    ((mentions && givesAmount(text, named)) || (previousQuestion.length === 1 && barePortion.test(text))));
  if (answered && log) {
    // Keep an explicitly counted household portion even if the estimate was calculated using grams.
    const portion = parseFood(text.trim().replace(/[.!]$/u, '') + ' food').rows[0];
    if (portion?.dim === 'count' && portion.countWord && named && barePortion.test(text)) {
      reply = { ...reply, actions: reply.actions.map((action) => action === log
        ? { ...log, food: named, amount: portion.amount, unit: 'portion', countWord: portion.countWord } : action) };
    } else if (portion?.dim === 'count' && !portion.countWord && named && barePortion.test(text) &&
      (log.amount !== portion.amount || !['piece', 'portion'].includes(log.unit))) {
      return { reply: { ...reply, actions: reply.actions.filter((a) => a !== log),
        brokenDo: [...(reply.brokenDo ?? []), { name: 'log_food', reason: 'the proposed portion differs from the quantity you gave' }] },
        asked: false, answered: false, open };
    }
    // When the person gives an exact mass or volume, the log must keep it. Use the food parser's own conversions.
    const measures = text.match(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)?\s*(?:kg|g|grams?|ml|cl|dl|l|litres?|liters?)(?![\p{L}\d])/giu) ?? [];
    const stated = measures.length === 1 ? parseFood(`${measures[0]} food`).rows[0] : undefined;
    if (stated && (stated.dim !== log.unit || Math.abs(stated.amount - log.amount) > 0.001)) {
      return { reply: { ...reply, actions: reply.actions.filter((a) => a !== log),
        brokenDo: [...(reply.brokenDo ?? []), { name: 'log_food', reason: 'the proposed portion differs from the quantity you gave' }] },
        asked: false, answered: false, open };
    }
  }
  const amount = askAmountFirst(reply, text, previousQuestion.length > 0, lang, quantified, previousQuestion, answered);
  let foods = amount.foods;
  if (!foods && !reply.actions.length && !declined && asksFor('log_food', text)) {
    // Sometimes the model asks before proposing a write. Keep only the food the person actually reported.
    const asked = askedFoodsIn(reply.say);
    if (asked.length && asked.every((f) => new RegExp(`(?<![\\p{L}])${esc(f)}(?![\\p{L}])`, 'iu').test(text))) foods = asked;
  }
  return { ...amount, asked: !!foods?.length, answered, open: foods?.length ? { foods, day } : declined ? undefined : open };
}

/** A failed/declined write leaves its ingredient open. Successful writes retire exactly their own pending items. */
export function remainingPortion(open: OpenPortion | undefined, logged: string[]): OpenPortion | undefined {
  if (!open || !logged.length) return open;
  const done = new Set(logged.flatMap((name) => {
    const described = describedPortion(name);
    return described ? [foodName(name), mealName(described.query)] : [foodName(name)];
  }));
  const foods = open.foods.filter((food) => !done.has(foodName(food)));
  return foods.length ? { ...open, foods } : undefined;
}
