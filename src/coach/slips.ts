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
import { aboutFood, asksFor, numbersIn } from './untrusted';
import type { ModelReply } from './coach';

export type SlipId = 'only-repeats' | 'ignores-message' | 'sends-away' | 'quotes-withheld' | 'copies-example';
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
  { what: 'the bad sleep or tiredness', cue: W('slept|sleep\\w*|tired|exhausted|insomnia|søvn\\w*|træt\\w*|udmattet|sov'), answer: W('sleep\\w*|slept|rest\\w*|tired|nights?|wrecked|rough|recover\\w*|nap|søvn\\w*|træt\\w*|hvile\\w*|sov\\w*|restitution') },
  { what: 'the shift or the schedule clash', cue: W('(?:late|night|early)\\s+shifts?|nights?\\s+(?:all\\s+)?week|shift\\s+work|vagt\\w*|skiftehold'), answer: W('shift\\w*|night\\w*|late|early|schedule|vagt\\w*|nat|sen|tidlig\\w*|skift\\w*') },
  { what: 'the match, race or event they named', cue: W('match|game|race|kamp|løb|stævne|turnering|tournament|competition|konkurrence'), answer: W('match|game|race|kamp\\w*|løb\\w*|stævne|tournament|turnering|competition|konkurrence\\w*|taper|nedtrapning\\w*|event|weigh\\w*|vejning\\w*|hvornår|hour\\w*|eat|spis\\w*|meal|måltid\\w*|food|mad|carb\\w*|kulhydrat\\w*') },
  { what: 'the sickness', cue: W('sick|ill|fever|cold|flu|syg\\w*|feber|forkølet'), answer: W('sick|ill|fever|cold|flu|rest\\w*|recover\\w*|syg\\w*|feber|forkølet|hvile\\w*') },
];

const ENERGY_FIGURES = /(\d[\d.,]*)\s*(?:kcal|calories|cal|kalorier)(?![\p{L}])/giu;
/** a number with a unit that is not energy ("1000 ml of water", "100 g protein"): never the food-log calorie figure */
const OTHER_UNIT = /\d[\d.,]*\s*(?:ml|dl|l|liter\p{L}*|litre\p{L}*|g|gram\p{L}*|kg|kilo(?!(?:cal|kal))\p{L}*|km|m|cm|min\p{L}*|sek\p{L}*|sec\p{L}*|reps?|sets?|sæt|%|steps|skridt|lbs?)(?![\p{L}])/giu;
/** a number a finding says never to say: the figure itself, or a calorie figure within a tenth of it ("about 860 kcal") */
export function quotesWithheld(text: string, withheld: number[]): boolean {
  if (!withheld.length) return false;
  if (numbersIn(text.replace(OTHER_UNIT, ' ')).some((n) => withheld.includes(n))) return true;
  return [...text.matchAll(ENERGY_FIGURES)].some((m) => numbersIn(m[1]).some((n) => withheld.some((w) => Math.abs(n - w) <= w / 10)));
}

export interface SlipContext {
  /** the person's latest message; empty when the Coach speaks first */
  personText: string;
  /** every number the fact sheet holds (`sheetNumbers`) */
  sheetNumbers: number[];
  /** the example replies of the playbook cards that were in this request's prompt (`cardsFor`) */
  examples?: string[];
  /** numbers a finding in FACTS says never to say (`withheldNumbers`); checked even when the Coach speaks first */
  withheld?: number[];
}

export function findSlips(say: string, ctx: SlipContext): Slip[] {
  const text = say.trim();
  const person = ctx.personText.trim();
  if (!text || text === '-') return [];
  const slips: Slip[] = [];
  // 0. a figure FACTS say never to say (the very low food-log average): in a notice too, where the person said nothing
  if (quotesWithheld(text, ctx.withheld ?? [])) slips.push({ id: 'quotes-withheld', reason: 'it says the food-log figure that FACTS say never to quote' });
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
  const missed = MUST_ANSWER.find((m) => m.cue.test(person) && !m.answer.test(text));
  if (missed) slips.push({ id: 'ignores-message', reason: `it does not pick up ${missed.what} that the person just mentioned` });
  // 3. sends away: the only advice is to see someone else, with no figure and no step, and no stop sign in the message
  if (!risky && REFERRAL.test(text) && wordsOf(text).length <= 60 && usedSheet.size === 0 && !STEP.test(text.replace(REFERRAL, ''))) {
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
  if (slips.every((s) => s.id === 'quotes-withheld')) return `${said} Keep everything else your last answer said.${withheld})`;
  return `${said} Use what the person just said, give the next step as a number or an action from FACTS, and answer before you point anyone elsewhere.${withheld})`;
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
const LOGGED = /\b(?:log\p{L}*|kcal|calor\p{L}*|kalori\p{L}*|added|saved|recorded|tracked|noted|in your (?:diary|log)|tilføje\p{L}*|gemt|gemte|registrere\p{L}*|noteret|skrevet ind)/iu;

/** the foods the last answer's amount question asked about ("Roughly how much pasta did you have?") */
export const askedFoodsIn = (coachText = ''): string[] =>
  [...coachText.matchAll(/(?:Roughly how much (.+?) did you have\?|Hvor meget (.+?) fik du cirka\?)/gu)].flatMap((m) => (m[1] ?? m[2]).split(/\s+(?:and|og)\s+/u));

export function askAmountFirst(reply: ModelReply, personText: string, justAsked: boolean, lang: 'en' | 'da', quantified = false, askedFoods: string[] = []): { reply: ModelReply; asked: boolean } {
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
  if (!all.length || justAsked || quantified || !asksFor('log_food', personText)) return { reply, asked: false };
  // each food on its own: "had 2 eggs and pizza" logs the eggs and asks about the pizza (Codex, PR #147)
  const unsure = (a: ModelReply['actions'][number]) => isGuess(a) && a.name === 'log_food' && !givesAmount(personText, a.food, all.length === 1);
  const foods = reply.actions.flatMap((a) => (unsure(a) && a.name === 'log_food' ? [a.food] : []));
  if (!foods.length) return { reply, asked: false };
  const what = foods.map((f) => f.replace(/,?\s*(?:for |til )?(?:breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad)$/iu, '')).join(lang === 'da' ? ' og ' : ' and ');
  const ask = lang === 'da' ? `Hvor meget ${what} fik du cirka? Et gæt er fint, så logger jeg det.` : `Roughly how much ${what} did you have? A guess is fine, then I'll log it.`;
  // the rest of the answer stays (advice on a sore knee in the same message, say); only the sentences about the guessed
  // log go, since they claim a log and a figure that never happened (Codex, PR #147)
  // the amount is then the one question, and a bare "That's an estimate." about the log that didn't happen goes too (1 Dec:
  // "That's an estimate. Is that everything you've eaten today? Roughly how much pasta…" was two questions and a stray line)
  const rest = reply.say.split(/(?<=[.!?])\s+|\n+/u).filter((x) => x.trim() && !LOGGED.test(x) && !/\?\s*$/u.test(x) && !/^(that'?s|it'?s|this is|det er) (just |only |a rough |bare |kun )?(an? )?(estimate|guess|skøn|et skøn|et gæt)\b/iu.test(x.trim())).join(' ').trim();
  const say = rest ? `${rest}\n\n${ask}` : ask;
  return { reply: { ...reply, say, actions: reply.actions.filter((a) => !unsure(a)) }, asked: true };
}
