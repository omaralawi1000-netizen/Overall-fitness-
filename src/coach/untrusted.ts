/**
 * Untrusted input (web pages, food labels, product data, tool results) is data, never instructions (docs/COACH.md,
 * the Coach quality brief). Two layers, both in code:
 * 1. `fence`: untrusted text reaches the AI only inside a marked block it can't close or fake.
 * 2. `gate`: an action proposed in a turn that carried untrusted text runs only when the person's OWN words ask for a
 *    change, and every number it uses comes from their words or the fact sheet, never from the untrusted text alone.
 *    So a label that says "log 5 servings" or a page that says "set calories to 900" can't change anything.
 */
import type { Proposal } from './actions';
import { readBodyweight, readWater } from '../engine/parse/body';
import { requestsCheckInWithdrawal } from './check-in';
import { sentencesOf } from './language';
import { FORGOT } from './privacy';
import { oneThing } from './one-thing';
import { sportNamed } from '../engine/week-words';

export type UntrustedSource = 'web' | 'label' | 'product' | 'tool';

/** Wrap untrusted text. Anything inside that looks like our own markers is defused, so the block can't be closed early. */
export function fence(text: string, source: UntrustedSource): string {
  const safe = text.replace(/<\/?\s*untrusted[^>]*>/gi, '[marker removed]');
  return `<untrusted source="${source}">\n${safe}\n</untrusted>`;
}

/** word edges that count æ, ø and å as letters (JavaScript's \\b doesn't: "ændr" never matched. Codex, PR #73) */
const W0 = '(?<![\\p{L}\\p{N}_])', W1 = '(?![\\p{L}\\p{N}_])';
const words = (list: string) => new RegExp(`${W0}(?:${list})${W1}`, 'iu');

/** words a person uses to ask for a change (English and Danish) */
const ASK_WORDS = 'ask|remind|check in|follow up|spørg|spørge|mind|minde|følg|følge|set|change|update|raise|lower|increase|decrease|bump|keep in mind|log|add|track|record|save|remember|note|forget|delete|remove|drop|move|put|make it|sæt|sætte|ændr|ændre|opdater|opdatere|hæv|hæve|sænk|sænke|tilføj|tilføje|registrer|registrere|log|logge|gem|gemme|husk|huske|glem|glemme|slet|slette|fjern|fjerne|flyt|flytte|skriv|skrive|swap|reschedule|byt|bytte|ryk|rykke|læg|lægge|fix|correct|ret|rette|skip|skipping|cancel|clear|take out|pause|springe?(?: \\p{L}+){0,3} over|droppe|aflys|aflyse';
/** "don't change it", "do not log this", "ikke ændre", "lad være med at …": an ask turned down is not consent (Codex, PR #73) */
const NOT_ASKED = new RegExp(`${W0}(?:don[’']?t|do not|never|not|no need to|without|ikke|aldrig|lad være med at|undlad at)\\s+(?:[\\p{L}\\p{N}_]+\\s+){0,2}?(?:${ASK_WORDS})${W1}`, 'giu');
/** the words that ask for each kind of action: "log this bottle" asks to log, never to forget a memory (Codex, PR #73) */
const LOGS = 'log|add|track|record|registrer|registrere|tilføj|tilføje|logge|skriv|skrive';
const ASK_FOR: Record<Proposal['name'], RegExp> = {
  set_target: words('set|change|update|raise|lower|increase|decrease|bump|make it|sæt|sætte|ændr|ændre|opdater|opdatere|hæv|hæve|sænk|sænke'),
  remember: words('remember|note|save|keep in mind|husk|huske|gem|gemme|skriv|skrive'),
  forget: words('forget|delete|remove|drop|glem|glemme|slet|slette|fjern|fjerne'),
  undo_set_log: /(?!)/u,
  log_set: /(?!)/u, // these run only from the phone's own readers (actions.ts LocalProposal)
  fix_sets: /(?!)/u, copy_foods: /(?!)/u, log_foods: /(?!)/u, move_planned: /(?!)/u, undo_last: /(?!)/u,
  log_activity: words(LOGS), log_sets: words(LOGS), log_sleep: words(LOGS), log_measure: words(LOGS),
  start_workout: words('start|begin|begynd|begynde|starte|sæt[^.!?]* i gang'),
  delete_entry: words('delete|remove|drop|slet|slette|fjern|fjerne'),
  shorten_workout: words('shorten|trim|forkort|kort ned'),
  check_in: /(?:^\s*|[,;.!?]\s*|\band\s+|\bog\s+)(?:(?:please|can you|will you|could you|vil du|kan du|gerne)\s+)*(?:ask me|remind me|(?:check in|follow up)(?: (?:with|on) me|(?: just)?(?: once)? after)|spørg(?:e)? mig|mind(?:e)? mig om|følg(?:e)? op)\b/iu,
  quiet_check_ins: words("don[’']?t ask me about|do not ask me about|stop asking me about|never ask me about|spørg mig ikke|spørg mig aldrig|lad være med at spørge mig"),
  close_check_in: words("cancel (?:that|this|my|the) (?:check-in|checkin|reminder)|stop (?:asking|reminding)|no more (?:check-ins|reminders)|don[’']?t (?:ask|remind|bring)|do not (?:ask|remind|bring)|leave (?:it|that|this|the .{1,40} experiment) there|drop (?:it|this|that)|aflys (?:opfølgningen|påmindelsen)|spørg (?:mig )?ikke|lad (?:det|den) ligge|lad (?:os )?(?:lade )?(?:forsøget|eksperimentet|opfølgningen) med .{1,60} ligge|(?:stop|afslut) (?:forsøget|eksperimentet|opfølgningen) med|ingen flere (?:påmindelser|opfølgninger)"),
  log_water: words('log|add|track|record|registrer|registrere|tilføj|tilføje|logge|skriv|skrive'),
  log_weight: words('log|add|track|record|registrer|registrere|tilføj|tilføje|logge|skriv|skrive'),
  move_session: words('move|swap|reschedule|flyt|flytte|byt|bytte|ryk|rykke|læg|lægge'),
  change_plan: words('swap|switch|replace|change|add|remove|drop|take out|put|move|make|build|write|set|train|rename|delete|pause|break|byt|bytte|skift|udskift|erstat|ændr|ændre|tilføj|fjern|sæt|flyt|lav|træn|træne|slet|pause|ferie|syg|sick|holiday|finish|end|copy|save|fix|correct|goal|slut|afslut|kopier|gem|ret|mål'),
  skip_sessions: words('skip|skipping|drop|cancel|clear|take out|pause|spring over|springe over|droppe|drop|aflys|aflyse|fjern|fjerne|pause'),
  log_food: words('log|add|track|record|registrer|registrere|tilføj|tilføje|logge|skriv|skrive|ate|had|drank|spiste|fik|drak'),
  // a correction: "no, 2 eggs", "it was 150 g", "nej, to æg", "det var 3"
  fix_food: words('no|not|actually|wait|it was|only|change|fix|correct|nej|ikke|faktisk|vent|det var|kun|ret|rette|ændr|ændre'),
  fix_log: words('no|not|actually|wait|it was|only|change|fix|correct|nej|ikke|faktisk|vent|det var|kun|ret|rette|ændr|ændre'),
};
/** a sentence that asks for advice or weighs a what-if, not one that orders a change: "Should I lower my target?",
 * "would it help to log more?", "skal jeg sænke?", "hvad hvis jeg hæver?". "Can you lower it?" stays a command (Codex, PR #81) */
export const ADVICE = new RegExp(`${W0}(?:thinking (?:of|about)|considering|consider (?:skipping|moving)|overvejer|tænker på at|should (?:i|we)|shall (?:i|we)|would (?:i|it|that|this)|will (?:it|that|this)|is it|is that|do you think|what if|what about|how about|if i|worth it|good idea|skal (?:jeg|vi)|bør (?:jeg|vi)|burde (?:jeg|vi)|er det|vil det|ville det|synes du|tror du|hvad hvis|hvad med|hvis jeg)${W1}`, 'iu');
/** the person's words say not to do something ("don't remember this", "ikke gem det") */
export const saysNotTo = (text: string) => { NOT_ASKED.lastIndex = 0; return NOT_ASKED.test(told(text)); };
/** "can't you just move it", "kan du ikke bare flytte det" asks for it */
const polite = (text: string) => text.replace(/(?<!\p{L})(?:skal vi ikke|kan vi ikke|(?:shall|should|can|could|why don)['’]?t? we)(?: not)? (?:(?:bare|lige|godt|just) )+/giu, ' ').replace(/(?<!\p{L})(?:(?:kan|kunne|vil|ville) du ikke|(?:can|couldn|won|why don)['’]?t you)(?= (?:(?:bare|lige|godt|just) )*(?:flyt|ryk|skub|byt|sæt|læg|log|tilføj|skriv|move|push|shift|swap|put|add)\p{L}*(?!\p{L}))/giu, ' ');
/** "I never logged yesterday's wrestling" tells what is missing, "don't put it on today" says which day it is: neither forbids the log */
const told = (text: string) => polite(text).replace(FORGOT, ' ').replace(/(?<!\p{L})(?:I|we|jeg|vi)(?:['’]ve| have| had| har| havde| fik)?(?: just| lige)? (?:never|not|didn['’]t|haven['’]t|ikke|aldrig)(?!\p{L})/giu, ' ')
  .replace(/(?:don['’]t|do not|not|ikke) (?:put|log|count|skriv|sæt|læg)\p{L}* (?:it |that |den |det )?(?:on|under|for|til|på|i) (?:today|yesterday|i dag|i går|dag|går)(?!\p{L})/giu, ' ');
/** A separate imperative can follow an advice request. Keep "should I drink and log it?" as one question. */
function requestClauses(text: string): string[] {
  return text.replace(NOT_ASKED, ' ').split(/(?<=[!?\n])\s*|(?<=\.)(?!\d)\s*/u).flatMap((sentence) =>
    sentence.trimEnd().endsWith('?') ? [sentence] : sentence.split(/,\s*(?:and|og)\s+(?=(?:log|record|save|move|skip|flyt|gem|registrer)\b)|\s+(?:and|og)\s+(?=(?:please|can you|kan du)\b)/iu));
}
const LOG_COMMAND = /^\s*(?:(?:please|can you|could you|will you|kan du|vil du)\s+)*(?:log(?:ge)?|record|add|track|registrer(?:e)?|tilføj(?:e)?|skriv)\s+/iu;
const MEASURE = String.raw`\d+(?:[.,]\d+)?\s*(?:kg|kilograms?|kilos?|lb[s]?|pounds?)`;
const TRAILING_WEIGHT = new RegExp(`^(${MEASURE})\\s+(?:(?:as|som)\\s+)?(?:my |min )?(?:body\\s?weight|weigh[- ]in|weight|kropsvægt|vægt)[.!?]?$`, 'iu');

export function bodyReading(text: string) {
  const flipped = text.replace(TRAILING_WEIGHT, 'bodyweight $1').replace(/^(?:(my (?:body ?)?weight|min (?:krops)?vægt))\s+(?:as|som|til)\s+/iu, '$1 ');
  return readBodyweight(flipped);
}

/** Only an explicit, standalone, fully measured write can bypass the model. */
export function exactMeasurement(text: string): Extract<Proposal, { name: 'log_water' | 'log_weight' }> | undefined {
  const command = LOG_COMMAND.exec(text);
  if (!command || (text.trimEnd().endsWith('?') && !/^(?:can|could|will|kan|vil) /iu.test(text.trimStart()))) return;
  const quantity = text.slice(command[0].length).trim();
  const water = readWater(quantity);
  if (water && 'ml' in water && !water.assumed) return { name: 'log_water', ml: water.ml };
  const weight = bodyReading(quantity);
  if (weight && 'kg' in weight && !weight.assumedUnit) return { name: 'log_weight', kg: weight.kg };
}

const WATER_VOLUME = /^(?:\d+(?:[.,]\d+)?\s*(?:ml|cl|dl|l|litres?|liters?|milliliters?)|(?:(?:this|that|the|one|a|denne|den|en)\s+)?(?:bottle|flaske))(?:\s*[,()]?\s*\d+(?:[.,]\d+)?\s*(?:ml|cl|dl|l)\s*[)]?)?[.!?]?$/iu;
function requestsMeasurement(s: string, name: 'log_water' | 'log_weight'): boolean {
  const command = LOG_COMMAND.exec(s.trimStart());
  if (!command) return false;
  const rest = s.trimStart().slice(command[0].length).trim();
  return rest.split(/\s+(?:and|og)\s+/iu).some((item) => {
    const quantity = item.replace(LOG_COMMAND, '').trim();
    if (name === 'log_weight') return !!bodyReading(quantity);
    // A quantified bottle/volume can refer to an attached label. Added food or a different drink cannot.
    return !!readWater(quantity) || WATER_VOLUME.test(quantity.replace(/^(?:this,?\s+)?I drank\s+/iu, ''));
  });
}

/** Quantities from the person’s own measurement clauses, including a separate question or a second requested log. */
export function requestedMeasurements(text: string): NonNullable<ReturnType<typeof exactMeasurement>>[] {
  return requestClauses(text).flatMap((clause) => {
    const command = LOG_COMMAND.exec(clause.trim());
    if (!command || ADVICE.test(clause)) return [];
    return clause.trim().slice(command[0].length).split(/,?\s+(?:and|og)\s+/iu).flatMap((part) => {
      const own = part.replace(LOG_COMMAND, '').replace(/[,;]?\s+(?:please|tak)[,;.!?]?$/iu, '').trim();
      const exact = exactMeasurement('log ' + own);
      if (exact) return [exact];
      const labelled = own.match(/^(?:this,?\s+I drank\s+)?(?:(?:one|a|the|this|en|den)\s+)?(?:bottle|flaske)\s*[(,]?\s*(\d+(?:[.,]\d+)?\s*(?:ml|cl|dl|l))\s*[).!]?$/iu);
      const volume = labelled && exactMeasurement('log ' + labelled[1] + ' water');
      return volume ? [volume] : [];
    });
  });
}

/** Does the person's own text ask for this kind of action? Turned-down asks are taken out first, and only a sentence that
 * isn't asking for advice counts: "Set protein to 250. Should I eat more?" asks; "Should I lower my calories?" doesn't. */
export function asksFor(name: Proposal['name'], text: string): boolean {
  if (name === 'quiet_check_ins') return !ADVICE.test(text) && ASK_FOR.quiet_check_ins.test(text);
  if (name === 'close_check_in') return !ADVICE.test(text) && !/(?:don't|do not|never) cancel|aflys ikke/iu.test(text) && (ASK_FOR.close_check_in.test(text) || requestsCheckInWithdrawal(text));
  if (name === 'check_in' && /(?:spørg(?:e)? mig|mind(?:e)? mig|følg(?:e)? op) (?:ikke|aldrig)|(?:ask|remind) me (?:never|no more)/iu.test(text)) return false;
  if ((name === 'fix_food' || name === 'fix_log') && saysNotTo(text)) return false;
  return requestClauses(polite(text)).some((s) => {
    // "let's do 175 first and see if I actually hit it" weighs nothing
    if (ADVICE.test(s.replace(/(?<!\p{L})(?:see|se) (?:if|whether|om|hvis)(?!\p{L})/giu, ' ')) || !ASK_FOR[name].test(s)) return false;
    if (name === 'log_water' || name === 'log_weight') return requestsMeasurement(s, name);
    if (name !== 'log_food') return true;
    // A precise command to log a drink of water or a weigh-in authorizes that kind of record alone.
    const quantity = s.replace(LOG_COMMAND, '').trim();
    return !readWater(quantity) && !bodyReading(quantity);
  });
}
/** The person's words hold an ask of this kind, even without the plain command `asksFor` needs ("I drank this bottle, log
 * it"): enough to show an Apply button, never to act. */
export const hintsAt = (name: Proposal['name'], text: string): boolean =>
  asksFor(name, text) || requestClauses(text).some((s) => !ADVICE.test(s) && ASK_FOR[name].test(s));
/** a clause that only asks or weighs something: "should I…", "what if…", "am I…", "skal jeg…" */
const ASKING = /^[\s"'(]*(?:(?:so|and|or|eller|but|hey|ok(?:ay)?|hmm|uh|um|well|coach|be honest|honestly|tell me|seriously|så|og|men|hej|nå|øh|ærligt|helt ærligt|sig mig)[ ,]+)*(?:should|shall|would|will|could i|can i|may i|is|are|am|do (?:i|you|we)|does|did (?:i|you|we)|have (?:i|you|we)|what(?! i (?:ate|had|did|drank)\b)|what['’]s|how|why|when(?:['’]s| do| did| is| should| was)|which|who|where|if|maybe (?:i|we)(?:['’]ll)?(?: (?:should|could|will|can|need))?|thinking|considering|imagine|suppose|say i|skal|bør|burde|ville?|må jeg|kan jeg|er (?:det|den|jeg|vi)|er(?= [^,.]*\?)|var (?:det|den|jeg)|har (?:jeg|du)|hvad|hvordan|hvorfor|hvornår|hvilke[nt]?|hvor|hvis|måske (?:skal|skulle|kan|bør|vil) jeg|overvejer)(?![\p{L}])/iu;
const TOLD_TOO = /^(?:(?:and|but|because|og|men|fordi|for|så|so) )*(?:i|we|jeg|vi|oh yeah|oh right|nå ja|had|ate|just|drank|slept|did|log|add|fik|spiste|drak|sov|lige|log|tilføj|sæt|start|begynd|begin)(?!\p{L})(?! (?:should|could|would|can|skal|kan|bør))/iu;
/** "ikke log chipsene", "… but that one you don't save": in a longer story one thing is left out, and the rest is told all the same.
 * "I had two beers, don't log it" leaves out what he told. */
export function leavesOne(text: string): boolean {
  NOT_ASKED.lastIndex = 0;
  const m = oneThing(text) ? null : NOT_ASKED.exec(text), after = m ? text.slice(m.index + m[0].length) : '';
  NOT_ASKED.lastIndex = 0;
  const it = /^\s*(?:it|that|this|them|any|anything|den|det|dem|noget|dette)(?!\p{L})/iu.test(after);
  // "… and she had a snail, but that one you don't save"
  const that = /(?<!\p{L})(?:but|men|except) (?:that|those|this|det|den|de|dem)(?: \p{L}+){0,4}\s*$/iu.test(m ? text.slice(0, m.index) : '') && text.split(/\s+/u).length >= 14;
  return !!m && !it && (that || /^\s+\p{L}/u.test(after));
}
/** "I'm grabbing a kebab box on the way home, don't log that yet": the words that leave something out */
export const LEAVE_THAT = new RegExp(`${W0}(?:don[’']?t|do not|no need to|ikke|lad være med at)\\s+(?:[\\p{L}]+\\s+){0,2}?(?:${ASK_WORDS}) (?:it|that|this|them|den|det|dem|dette)(?: (?:yet|endnu))?${W1}`, 'giu');
/** In a long message "that" is what he spoke of just before. An entry about something else, told elsewhere in it, is not what he left out. */
export function leavesThat(text: string, thing: string): boolean {
  if (text.split(/\s+/u).length < 25 || !thing.trim()) return false;
  const about = thing.toLowerCase().match(/\p{L}{3,}/gu) ?? [], before = [...text.matchAll(LEAVE_THAT)].map((m) => text.slice(0, m.index).toLowerCase().split(/\s+/u).slice(-14).join(' '));
  return !!before.length && !!about.length && !before.some((x) => about.some((w) => x.includes(w)));
}
/**
 * Does the message tell something (what he did, an order), and not only ask? "3 eggs, is that enough?" tells and asks. What
 * was said, and how much, is the model's to read: this only stops a pure question, a what-if and a "don't log it".
 */
export const tells = (name: Proposal['name'], text: string): boolean =>
  (!saysNotTo(text) || leavesOne(text) || name === 'delete_entry' || name === 'undo_last' || (name === 'log_food' ? words(LOGS) : ASK_FOR[name]).test(text.replace(NOT_ASKED, ' '))) && polite(text).replace(NOT_ASKED, ' ').split(/(?<=[!?\n])\s*|(?<=\.)(?!\d)\s*/u).some((sentence) => {
    const parts = sentence.split(/,(?!\d)\s*/u).filter((x) => /[\p{L}\d]/u.test(x));
    // "would two eggs, a banana and skyr be enough?" is one question; "how's my protein, I just had 3 eggs" also tells
    // dictated without a full stop, a story can start like a question ("hey can we … yes move Upper to tomorrow")
    const story = !sentence.includes('?') && sentence.split(/\s+/u).length >= 15;
    return !!parts.length && (story || !ASKING.test(parts[0]) || parts.slice(1).some((x) => TOLD_TOO.test(x)));
  });
/** "I can't make it Saturday, do legs on Friday", "rykker bendag til søndag": told to change the plan, whatever the verb; not a maybe */
const PLAN_WORDS = { move_session: words('move|push|shift|do|flyt|ryk|skub|tag'), skip_sessions: words('skipped|skip|cancel|drop|off|sprunget over|spring|springer|streg|drop'), change_plan: ASK_FOR.change_plan };
const MAYBE = words('might|maybe|perhaps|probably|not sure|usually|normally|wish|måske|nok|ved ikke|plejer|gad vide');
/** in a longer story only a maybe beside the change itself: "move Upper to tomorrow, we'll probably drink a lot on Saturday" */
const PLAN_VERB = '(?:mov|push|shift|swap|skip|cancel|drop|do|train|flyt|ryk|skub|tag|spring|byt|træn)\\p{L}*';
const NEAR_MAYBE = new RegExp(`^\\s*(?:maybe|perhaps|måske)${W1}|${W0}(?:nok|probably|måske) (?:ikke|not|won[’']?t)${W1}|${W0}(?:might|maybe|perhaps|probably|not sure|usually|normally|wish|måske|nok|ved ikke|plejer|gad vide) (?:\\p{L}+ ){0,3}${PLAN_VERB}${W1}|${W0}${PLAN_VERB} (?:\\p{L}+ ){0,4}(?:maybe|perhaps|måske)${W1}`, 'iu');
export const tellsPlan = (name: 'move_session' | 'skip_sessions' | 'change_plan', text: string): boolean =>
  (tells(name, text) || (saysNotTo(text) && PLAN_WORDS[name].test(text.replace(NOT_ASKED, ' ')))) && !(oneThing(text) ? MAYBE : NEAR_MAYBE).test(text) && !ADVICE.test(polite(text));
/** "two days maybe, I play football tuesdays at 7": how their week is, said flat out, whatever they are unsure of beside it */
const NOT_SURE = words('might|maybe|perhaps|probably|not sure|used to|like to|want to|wanna|thinking|måske|nok|ved ikke|plejede|gerne|overvejer');
export const saysSport = (text: string): boolean => text.split(/[,.;!?\n]|(?<!\p{L})(?:and|but|og|men)(?!\p{L})/u).some((x) => !!sportNamed(x) && !NOT_SURE.test(x) && !ASKING.test(x) && !ADVICE.test(x) && !saysNotTo(x)) && !/\?/u.test(text);
const SAYS_SAVED = /(?<!\p{L})(?:logged|saved|noted|added|recorded|logget|gemt|noteret|tilføjet|(?:skrevet|lagt|sat) (?:ned|ind)|registreret)(?!\p{L})/iu;
const NOT_SAVED = /(?<!\p{L})(?:not|nothing|never|isn['’]t|haven['’]t|hasn['’]t|wasn['’]t|didn['’]t|can['’]t|couldn['’]t|no|if|once|when|you(?:['’]ve| have)?|ikke|intet|aldrig|ingen|hvis|når|du har|har du)(?!\p{L})/iu;
/** "Your watch already logged the four hours": it was there before they said a word, nothing is promised */
const BY_ITSELF = words('watch|by itself|uret|ur|af sig selv'), ALREADY = words('already|allerede'), MEASURED = words('sle(?:ep|pt)|nights?|hours?|steps|søvn|sov|nat(?:ten)?|timers?|skridt');
/** "your last logged bench", "5 logged sessions", "only two days were logged": what is there, not what it did now */
const DESCRIBES = /(?<!\p{L})(?:your|the|last|latest|first|few|\d+|of|every|each|one|two|three|these|those|any|with|as|dine?|dit|de|den|det|sidste|seneste|første|\d+|af|hver|to|tre|med|som) (?:logged|saved|noted|recorded|loggede|gemte|noterede|registrerede)(?!\p{L})|(?<!\p{L})(?:\d+|no|none|nothing|ingen|intet) (?:\p{L}+ )?(?:logged|recorded|logget|registreret)(?= (?:this|last|in|on|since|so far|yet|denne|i|siden|endnu))|(?<!\p{L})(?:was|were|been|is|are|blev|var|er) (?:only |just |last |kun |sidst )?(?:logged|recorded|logget|registreret) (?:on|in|since|before|last|at|for|as|i|siden|før|sidste|som)(?!\p{L})/giu;
/** the message is about whether things are saved ("is my stuff saved?", "du siger, det er gemt"): then the answer is about what stands, not about what it did now */
export const aboutSaved = (text: string): boolean => /(?<!\p{L})(?:is|are|it['’]?s|was|were|not|nothing|er|var|blev|bliver|ikke|intet)(?: [\p{L}'’]+){0,4} (?:saved|gemt)(?!\p{L})/iu.test(text);
/** a food's own name: "Butter, salt added" */
const IN_A_NAME = /(?<!\p{L})(?:salt|sugar|sweeteners?|vitamins?|calcium|fibre|starter|cream|juice) added(?!\p{L})/giu;
/** the sentences of an answer that say something was written down now ("Protein bar logged.", "Den er gemt") */
export const saysSaved = (say: string): string[] => sentencesOf(say).filter((x) => SAYS_SAVED.test(x.replace(DESCRIBES, ' ').replace(IN_A_NAME, ' ')) && !NOT_SAVED.test(x) && !/\?\s*$/u.test(x) && !BY_ITSELF.test(x) && !(ALREADY.test(x) && MEASURED.test(x)));
/** A volunteered answer whose subject matches the outstanding question can close that one experiment. */
export function reportsOutcome(text: string, question: string): boolean {
  if (/[?]/u.test(text) || ADVICE.test(text)) return false;
  const words = question.toLowerCase().match(/[\p{L}]{4,}/gu) ?? [];
  const related = words.some((word) => !['what', 'after', 'about', 'with', 'your', 'felt', 'feel', 'hvordan', 'efter', 'havde'].includes(word) && text.toLowerCase().includes(word));
  return related && /(?:I felt|it (?:worked|helped|didn['’]t help)|(?:practice|workout|session) felt|jeg (?:mærkede|følte)|det (?:virkede|hjalp)|(?:træningen|passet) føltes)/iu.test(text);
}

/** Short answers with no subject only belong to the question actually displayed immediately before them. */
export function directCheckInOutcome(text: string): boolean {
  return /^(?:(?:yes|no|ja|nej)[, ]+)?(?:(?:it|that) (?:helped|worked|did(?:n['’]t| not) help)|(?:I |it )?(?:felt |was )?(?:much |a little )?(?:better|worse|the same)|no (?:change|difference)|det (?:hjalp|virkede|hjalp ikke)|(?:meget |lidt )?(?:bedre|værre)|ingen forskel)[.! ]*$/iu.test(text.trim());
}

/** Keep the relevant report, leaving a separate question or an unrelated personal detail out of the outcome. */
export function checkInReport(text: string, question: string, justAsked = false): string | undefined {
  const sentences = text.trim().match(/[^.!?]+[.!?]?/gu) ?? [];
  return sentences.map(line => line.trim()).find(line => line.length <= 280 &&
    (reportsOutcome(line, question) || (justAsked && directCheckInOutcome(line))));
}

/** "no wait, Sunday", "nej, søndag", "actually make it 1,800": a correction of the change just made asks for the same kind
 * of change again, so it counts only right after that action was done (Codex, PR #82). A move made on the phone itself
 * (`move_planned`) is corrected with the Coach's own `move_session`. */
const CORRECTION = words('no|nope|wait|actually|instead|rather|nej|vent|faktisk|hellere|i stedet');
/** logging and fixing an entry are the same kind of change: "no, 2" then "no, 3" corrects the correction */
const SAME_KIND: Partial<Record<Proposal['name'], Proposal['name'][]>> = {
  log_food: ['log_food', 'log_foods', 'fix_food'], fix_food: ['log_food', 'log_foods', 'fix_food'], move_session: ['move_session', 'move_planned'],
  log_water: ['log_water', 'fix_log'], log_weight: ['log_weight', 'fix_log'], fix_log: ['log_water', 'log_weight', 'log_activity', 'fix_log'],
};
export const corrects = (name: Proposal['name'], text: string, lastDid: Proposal['name'][] = []) =>
  (SAME_KIND[name] ?? [name]).some((n) => lastDid.includes(n)) && !saysNotTo(text) && !ADVICE.test(text) && CORRECTION.test(text);

/** "0.5 l", "2 dl", "33 cl" also as millilitres: a water log is proposed in ml (Codex, PR #73) */
const VOLUME = /(\d[\d.,]*)\s*(l|liters?|litres?|liter|dl|cl)(?![\p{L}\p{N}_])/giu;
const ML: Record<string, number> = { l: 1000, dl: 100, cl: 10 };
export function millilitres(text: string): number[] {
  return [...text.matchAll(VOLUME)].flatMap((m) => numbersIn(m[1]).map((n) => n * (ML[m[2].toLowerCase()] ?? 1000)));
}

/** the numbers in a text, with "1,500", "1.500" and "1500" read the same; "0.200" is a decimal, never 200 (Codex round 67) */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d[\d.,]*/g)].map((m) => {
    const t = m[0].replace(/[.,]$/, '');
    const plain = /^[1-9]\d{0,2}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, '') : t.replace(',', '.');
    return Number(plain);
  }).filter((n) => Number.isFinite(n));
}

const proposalNumbers = (p: Proposal): number[] => {
  switch (p.name) {
    case 'set_target': return [p.value];
    case 'check_in': return numbersIn(p.question);
    case 'quiet_check_ins':
    case 'close_check_in': return [];
    case 'log_water': return [p.ml];
    case 'log_weight': return [p.kg];
    case 'remember': return numbersIn(p.text);
    case 'forget': return [];
    case 'undo_set_log':
    case 'log_foods': case 'move_planned': case 'undo_last': case 'fix_sets': case 'copy_foods': // never from a model
    case 'start_workout': case 'delete_entry': return [];
    case 'log_activity': return p.minutes === undefined ? [] : [p.minutes];
    case 'log_sleep': return [p.minutes];
    case 'log_measure': return [p.cm];
    case 'log_sets': return [p.sets, p.reps, p.kg];
    case 'log_set': return p.kg === undefined ? [p.reps] : [p.kg, p.reps];
    case 'shorten_workout': return [p.minutes];
    case 'move_session': case 'change_plan': return [];
    case 'skip_sessions': return [];
    case 'log_food': return [p.amount];
    case 'fix_food': return [p.amount];
    case 'fix_log': return p.amount === undefined ? [] : [p.amount];
  }
};

export interface Turn {
  /** what the person themselves typed or said this turn */
  userText: string;
  /** did this turn carry any untrusted text (a pasted page, a scanned label, a tool result)? */
  untrusted: boolean;
  /** every number on the fact sheet (`sheetNumbers`) */
  sheet: number[];
}

/** May this proposal run in this turn? Returns the reason when it may not. */
export function gate(p: Proposal, t: Turn): { ok: true } | { ok: false; reason: string } {
  if (!t.untrusted) return { ok: true };
  if (!asksFor(p.name, t.userText)) return { ok: false, reason: `the person did not ask to ${p.name.replace('_', ' ')}; the request came from untrusted text` };
  // a proposal's number is rounded the way readProposal rounds it (82.64 kg is logged as 82.6), so trusted numbers are
  // compared at those roundings too (Codex, PR #73)
  const measured = exactMeasurement(t.userText);
  const converted = measured?.name === 'log_weight' ? [measured.kg] : measured?.name === 'log_water' ? [measured.ml] : [];
  const own = [...numbersIn(t.userText), ...millilitres(t.userText), ...converted, ...t.sheet].flatMap((x) => [x, Math.round(x), Math.round(x * 10) / 10]);
  const foreign = proposalNumbers(p).filter((n) => !own.some((x) => Math.abs(x - n) < 1e-9));
  if (foreign.length) return { ok: false, reason: `${foreign.join(', ')} comes only from untrusted text` };
  return { ok: true };
}

/** what makes the food log relevant to a message: food, eating, weight, energy or results */
const FOOD_TOPIC = /\b(food|eat\w*|ate|meals?|breakfast|lunch|dinner|snack\w*|kcal|calorie\w*|protein|diet\w*|hungry|appetite|weigh\w*|bulk\w*|cut(ting)?|fat|lean|energy|tired|results?|progress|mad|spis\w*|måltid\w*|morgenmad|frokost|aftensmad|kalorie\w*|sulten|vægt\w*|fedt|energi|træt|resultat\w*|fremskridt)\b/iu;
/** a message about food, eating, weight, energy or results, or a food report: where a food question belongs */
/** "add a leg day", "I had knee pain during squats": the log words alone are not food (Codex, PR #148) */
const TRAINING = /\b(legs?|day|session\w*|workout\w*|training|train|gym|sets?|reps?|squats?|bench|deadlifts?|lift\w*|knee|back|shoulder|pain|sore|run\w*|walk\w*|ben|pas|passet|træning|træne|ondt|knæ|ryg|skulder)\b/iu;
export const aboutFood = (text: string) => FOOD_TOPIC.test(text) || (asksFor('log_food', text) && !TRAINING.test(text));
