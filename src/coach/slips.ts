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
import { INJURY_CUE, LOOKUP, RISK } from './route';
import { aboutFood, asksFor, numbersIn, saysNotTo } from './untrusted';
import type { ModelReply } from './coach';
import { sentencesOf } from './language';
import { overBudget, type WeekBudget } from './week';
import { parseFood } from '../engine/parse/food';
import { NUMBER_WORDS } from '../engine/parse/words';

export type SlipId = 'only-repeats' | 'ignores-message' | 'sends-away' | 'quotes-withheld' | 'copies-example' | 'over-day-limit' | 'invented-number' | 'says-saved';
export interface Slip { id: SlipId; reason: string }
/**
 * A slip the check only measures and never asks again about. A copied card example: in the 1 Dec blind panel (Codex and Fable,
 * 20 pairs of a copied first answer against its own-words retry) the judges preferred the copied answer 11 times and the retry 6
 * (3 ties); the retries invented details ("five weeks", a raw date, "about 40 minutes" for 45). The fix for copying belongs in
 * the examples, which must hold no detail that may not fit the person.
 */
const SOFT: ReadonlySet<SlipId> = new Set(['copies-example']);
/** true words that say too little: worth a second answer to a question, never to something he only wanted saved */
const FLAT: ReadonlySet<SlipId> = new Set(['only-repeats']);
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
  { what: 'the pain or injury', cue: W(INJURY_CUE), answer: W('pain|hurt\\w*|sore|ache|injur\\w*|joint|knee|shoulder|elbow|wrist|back|hip|ankle|stop|doctor|physio\\w*|smert\\w*|ondt|skade\\w*|knæ\\p{L}*|skulder\\p{L}*|læge\\w*|fysio\\w*|ryg') },
  { what: 'the sickness', cue: W('sick|ill|fever|cold|flu|syg\\w*|feber|forkølet'), answer: W('sick|ill|fever|cold|flu|feel(?:ing)? (?:well|better)|well again|symptom[- ]free|ease back|rask|symptomfri|rest\\w*|recover\\w*|syg\\w*|feber|forkølet|hvile\\w*') },
];

const AVERAGE = /\b(?:averag(?:e[ds]?|ing)|avg|typically|usually|(?:a|per|each|every) day|daily|gennemsnit\p{L}*|snit|om dagen|pr\.? dag|dagligt?|hver dag|normalt)(?![\p{L}])/iu;
const ENERGY_FIGURES = /(\d[\d.,]*)\s*(?:kcal|calories|cal|kalorier)(?![\p{L}])/giu;
/** a number with a unit that is not energy ("1000 ml of water", "100 g protein"): never the food-log calorie figure */
const OTHER_UNIT = /\d[\d.,]*\s*(?:ml|dl|l|liter\p{L}*|litre\p{L}*|g|gram\p{L}*|kg|kilo(?!(?:cal|kal))\p{L}*|km|m|cm|min\p{L}*|sek\p{L}*|sec\p{L}*|reps?|sets?|sæt|%|steps|skridt|lbs?)(?![\p{L}])/giu;
/** a number a finding says never to say: the figure itself, or a calorie figure within a tenth of it ("about 860 kcal") */
export function quotesWithheld(text: string, withheld: number[], looked: number[] = []): boolean {
  if (!withheld.length) return false;
  // the calories of a day they asked about, read from the log, are that day's; said as an average they stay withheld (look-back.ts)
  const quotes = (part: string, n: number, near: boolean) => withheld.some((w) => (near ? Math.abs(n - w) <= w / 10 : n === w)) && (AVERAGE.test(part) || !looked.includes(n));
  return sentencesOf(text, true).some((part) => numbersIn(part.replace(OTHER_UNIT, ' ')).some((n) => quotes(part, n, false))
    || [...part.matchAll(ENERGY_FIGURES)].some((m) => numbersIn(m[1]).some((n) => quotes(part, n, true))));
}

export interface SlipContext {
  /** the person's latest message; empty when the Coach speaks first */
  personText: string;
  /** every number the fact sheet holds (`sheetNumbers`) */
  sheetNumbers: number[];
  /** numbers the person themselves stated in earlier turns of this conversation */
  convoNumbers?: number[];
  /** the figures the Coach read in their records for this answer, and the calories among them (look-back.ts) */
  looked?: { numbers: number[]; kcal: number[] };
  /** the figures of what the answer does ("a twenty and a ten on each side" is saved as 80 kg): said in words too, they are no invention */
  acts?: number[];
  /** the person only told or ordered something, and the answer saves it */
  told?: boolean;
  /** the person told or ordered something and the answer changes nothing: then it can't say it was done, and an order gets a second try */
  unsaved?: { ordered: boolean; claims: (say: string) => boolean; ownsUp: (say: string) => boolean };
  /** the answer's figures were already checked against the sources it read (search.ts `unsupportedNumbers`) */
  sourced?: boolean;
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

const MEASURED = /(\d[\d.,]*)\s*(kg|lbs?|kcal|g|ml|km|min\p{L}*|hours?|timer?|h|%|bpm|reps?|gentagelser?|steps|skridt)?(?![\p{L}])/giu;
/**
 * What is left of `bad` after what the Coach read in the records: a figure from there, rounded as people say it (1847 as
 * "about 1,850"), or the difference between two known ones of the same kind that the answer itself names ("2,100 kcal against
 * 1,850, so 250 more").
 */
function withoutLooked(text: string, bad: number[], looked: number[], sheet: number[]): number[] {
  if (!looked.length || !bad.length) return bad;
  const read = (n: number) => looked.some((a) => Math.abs(a - n) <= (n >= 500 && n % 5 === 0 ? a / 100 : 0.15));
  const said = [...text.matchAll(MEASURED)].flatMap((m) => numbersIn(m[1]).map((n) => ({ n, unit: m[2]?.toLowerCase() })));
  const known = said.filter(({ n }) => read(n) || sheet.includes(n));
  const same = (...units: (string | undefined)[]) => new Set(units.filter(Boolean)).size < 2;
  return bad.filter((n) => !read(n) && !said.some((x) => x.n === n && known.some((a) => known.some((b) => a.n > b.n && Math.abs(a.n - b.n - n) <= 0.15 && same(x.unit, a.unit, b.unit)))));
}

const inventedIn = (text: string, ctx: SlipContext): number[] => (ctx.sourced ? []
  : withoutLooked(text, inventedPersonalNumbers(text, [...ctx.sheetNumbers, ...numbersIn(ctx.personText), ...(ctx.convoNumbers ?? []), ...(ctx.acts ?? [])]), ctx.looked?.numbers ?? [], ctx.sheetNumbers));
/** The answer without the sentences that hold a made-up figure; undefined when nothing much is left of it. */
function withoutInvented(say: string, ctx: SlipContext): string | undefined {
  const text = say.split('\n').map((line) => sentencesOf(line).filter((x) => !inventedIn(x, ctx).length).join(' ')).join('\n').replace(/\n{3,}/gu, '\n\n').trim();
  return text.length >= 12 && !findSlips(text, ctx).some((s) => !SOFT.has(s.id)) ? text : undefined;
}

export function findSlips(say: string, ctx: SlipContext): Slip[] {
  const text = say.trim();
  const person = ctx.personText.trim();
  const slips: Slip[] = [];
  if (!text || text === '-') return slips;
  if (ctx.week && overBudget(say, ctx.week)) {
    const dates = ctx.week.weekdays ? ` on ${ctx.week.weekdays.join(', ')}` : '';
    slips.push({ id: 'over-day-limit', reason: `the schedule does not fit their availability of ${ctx.week.days} total training days${dates}; count runs and sport too` });
  }
  // 0. a figure FACTS say never to say (the very low food-log average): in a notice too, where the person said nothing
  if (quotesWithheld(text, ctx.withheld ?? [], ctx.looked?.kcal)) slips.push({ id: 'quotes-withheld', reason: 'it says the food-log figure that FACTS say never to quote' });
  // 0b. an invented personal number (lift, weight, logged kcal, session count) that appears in neither FACTS nor the person's own words
  const invented = inventedIn(text, ctx);
  if (invented.length) {
    slips.push({ id: 'invented-number', reason: `it states personal numbers not in FACTS (${invented.join(', ')})` });
  }
  if (!person) return slips;
  if (ctx.unsaved?.claims(text)) slips.push({ id: 'says-saved', reason: 'it says something was saved or done, but its actions are empty, so nothing was: put everything the person told you into actions, or do not say it was saved' });
  else if (ctx.unsaved?.ordered && !ctx.unsaved.ownsUp(text) && !text.includes('?')) slips.push({ id: 'says-saved', reason: 'the person told you to do something and nothing was done: put it into actions (or the tool that does it), or say in plain words that it is not done' });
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
  if (!ctx.looked && !LOOKUP.test(person) && !DAY_LOOKUP.test(person) && shown.length >= 3 && !step && wordsOf(text).length <= 40) {
    slips.push({ id: 'only-repeats', reason: 'it only repeats numbers the person can already see, with no next step or question' });
  }
  // 2. ignores what was said: pain or sickness, and the answer goes on as if nothing was said. Sleep, shifts and
  // matches were checked by word list too until 25 Dec: that threw away two good offers to move a workout
  // Explicitly denied pain is not a request about pain. Other symptoms in the sentence remain visible.
  const reported = person.replace(/\b(?:no|without) (?:chest |joint |knee |shoulder )?pain\b|\bingen (?:brystsmerter|smerter)\b/giu, '');
  // These vocabulary checks cannot judge a personal health decision. In health turns retry only an
  // obviously generic dismissal or stock progression that overlooks the person's account.
  const genericProgression = /\b(?:keep going|next up is|carry on as planned|fortsæt som planlagt|næste gang er)\b/iu.test(text);
  const missed = MUST_ANSWER.find((m) =>
    m.cue.test(reported) && !m.answer.test(text) && genericProgression);
  if (missed) slips.push({ id: 'ignores-message', reason: `it does not pick up ${missed.what} that the person just mentioned` });
  // 3. sends away: the only advice is to see someone else, with no figure and no step, and no stop sign in the message
  const ownAdvice = text.split(/(?<=[.!?])\s+/u).filter((part) => !REFERRAL.test(part)).join(' ');
  const answersAndAsks = wordsOf(ownAdvice).length >= 12 && ownAdvice.includes('?');
  if (!risky && !answersAndAsks && REFERRAL.test(text) && wordsOf(text).length <= 60 && usedSheet.size === 0 && !STEP.test(text.replace(REFERRAL, ''))) {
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
    ? ' Only state personal numbers that appear in FACTS or the person\'s own message; if FACTS has no record for it, look in their records when you can, or say so plainly.'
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
  // a wrong figure beside something it does for them: that sentence goes, and nobody waits for a second answer (24 Dec: 35 s for one set)
  const only = (slips: Slip[]) => slips.every((s) => s.id === 'invented-number');
  const rest = ctx.acts?.length && only(first) ? withoutInvented(say, ctx) : undefined;
  // he told it something and it is saved: words that only fall flat are no reason for a second wait
  if (ctx.told && first.every((s) => FLAT.has(s.id))) return { say, slips: first, retried: false, fellBack: false, soft };
  if (rest) return { say: rest, slips: first, retried: false, fellBack: false, soft };
  const second = await again(retryNote(first));
  const left = hard(findSlips(second, ctx));
  if (!left.length) return { say: second, slips: first, retried: true, fellBack: false, soft };
  const kept = only(left) ? withoutInvented(second, ctx) : undefined;
  if (kept) return { say: kept, slips: left, retried: true, fellBack: false, soft };
  return { say: fallback(lang), slips: left, retried: true, fellBack: true, soft };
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

/** a number anywhere in his words but the time: "my girlfriend made pancakes, I had 4", "um two hundred grams of uh cottage cheese" */
const saysNumber = (text: string) => text.toLowerCase().replace(/(?:\bat|\bkl\.?|\baround|\bomkring)\s*\d+(?:[:.]\d\d)?|\d+(?:[:.]\d\d)?\s*(?:am|pm)\b/gu, ' ').split(/[^\p{L}\d]+/u)
  .some((w) => /\d/u.test(w) || (NUMBER_WORDS[w] !== undefined && !['one', 'en', 'et', 'én', 'to', 'fire'].includes(w)));
/** "i ate for boiled eggs": dictation writes the number as the word it sounds like */
const SOUNDS: Record<number, string> = { 1: 'won', 2: 'to|too', 4: 'for|fore', 8: 'ate' };
const soundsLike = (amount: number, food: string, text: string) => !!SOUNDS[amount] && new RegExp(`(?<!\\p{L})(?:${SOUNDS[amount]}) ${esc(food.split(' ')[0])}`, 'iu').test(text);

/** "I had the usual bar": one, as always */
const USUAL_ONE = /(?<!\p{L})(?:the|my|den|det|min|mit) (?:usual|regular|normal|sædvanlige|vanlige|normale|faste) \p{L}/iu;
/** "I guessed about 60 g with milk": a guess that is taken back is not told about */
const GUESSED = /(?<!\p{L})(?:i(?:['’]ve| have)?(?: just)? (?:guessed|guesstimated|assumed|estimated|figured)|my guess|jeg (?:har )?(?:gættede|gættet|skønnede|skønnet|antog|regnede med|gik ud fra))(?!\p{L})/iu;

export function askAmountFirst(reply: ModelReply, personText: string, justAsked: boolean, lang: 'en' | 'da', quantified = false, askedFoods: string[] = [], answered = justAsked, usual: string[] = []): { reply: ModelReply; asked: boolean; foods?: string[] } {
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
    const kept = sentencesOf(reply.say).filter((x) => !(/\?\s*$/u.test(x) && (aboutFood(x) || namesFood(x)))).join(' ').trim();
    if (kept && kept !== reply.say) reply = { ...reply, say: kept };
  }
  if (!all.length || answered || quantified || !asksFor('log_food', personText)) return { reply, asked: false };
  // only where the guess could be far off and nothing else says how much: a coffee, "2 chicken thighs and some rice" or a
  // food he always has the same amount of is logged as an estimate (23 Dec, Omar: "it uses logic. Instead of just being dumb")
  // in the place of an entry that has an amount already, nothing is asked: "it was chicken ramen, not beef"
  const known = (food: string) => usual.some((u) => u.toLowerCase() === food.trim().toLowerCase());
  const unsure = (a: ModelReply['actions'][number]) => isGuess(a) && a.name === 'log_food' && !a.replaces && all.length === 1 && a.kcal >= 150 && !known(a.food) && !saysNumber(personText) && !(a.unit === 'piece' && a.amount === 1 && USUAL_ONE.test(personText)) && !soundsLike(a.amount, a.food, personText) && !givesAmount(personText, a.food, all.length === 1) && !specifiedPiece(personText, a);
  const foods = reply.actions.flatMap((a) => (unsure(a) && a.name === 'log_food' ? [a.food] : []));
  if (!foods.length) return { reply, asked: false };
  const names = foods.map((f) => f.replace(/,?\s*(?:for |til )?(?:breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad)$/iu, ''));
  // in the middle of a sentence it is "cereal", unless they wrote it with a capital themselves
  const what = names.map((x) => (personText.includes(x) || /^\p{Lu}{2}/u.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1))).join(lang === 'da' ? ' og ' : ' and ');
  const ask = lang === 'da' ? `Hvor meget ${what} fik du cirka? Et gæt er fint, så logger jeg det.` : `Roughly how much ${what} did you have? A guess is fine, then I'll log it.`;
  // the rest of the answer stays (advice on a sore knee in the same message, say); only the sentences about the guessed
  // log go, since they claim a log and a figure that never happened (Codex, PR #147)
  // the amount is then the one question, and a bare "That's an estimate." about the log that didn't happen goes too (1 Dec:
  // "That's an estimate. Is that everything you've eaten today? Roughly how much pasta…" was two questions and a stray line)
  const rest = sentencesOf(reply.say).filter((x) => !LOGGED.test(x) && !/\?\s*$/u.test(x) && !/^(that'?s|it'?s|this is|det er) (just |only |a rough |bare |kun )?(an? )?(estimate|guess|skøn|et skøn|et gæt)\b/iu.test(x.trim()) && !GUESSED.test(x)).join(' ').trim();
  // "had cereal" said nothing else, so whatever the rest is about, it was about the log that isn't there (24 Dec: "Logged a
  // small bowl as a guess" over "Roughly how much Cereal did you have?")
  const only = reply.actions.length === 1 && personText.trim().split(/\s+/u).length <= 3 && !/\?/u.test(personText);
  const say = rest && !only ? `${rest}\n\n${ask}` : ask;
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
  previous: OpenPortion | undefined, previousQuestion: string[], quantified: boolean, usual: string[] = []) {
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
  const amount = askAmountFirst(reply, text, previousQuestion.length > 0, lang, quantified, previousQuestion, answered, usual);
  let foods = amount.foods;
  if (!foods && !reply.actions.length && !declined && asksFor('log_food', text)) {
    // Sometimes the model asks before proposing a write. Keep only the food the person actually reported.
    const asked = askedFoodsIn(reply.say);
    if (asked.length && asked.every((f) => new RegExp(`(?<![\\p{L}])${esc(f)}(?![\\p{L}])`, 'iu').test(text))) foods = asked;
  }
  return { ...amount, asked: !!foods?.length, answered, open: foods?.length ? { foods, day } : declined ? undefined : open };
}

/** a food log while the "how much?" of an earlier meal still stands: is it about that meal? Then it has to fit the question. */
export const aboutOpen = (food: string, text: string, open: OpenPortion | undefined): boolean =>
  !!open && (barePortion.test(text) || open.foods.some((f) => foodName(f) === foodName(food) || mealName(f) === mealName(describedPortion(food)?.query ?? food)));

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
