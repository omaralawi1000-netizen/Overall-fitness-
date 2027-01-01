/**
 * Sets in the words people really use between two of them: "log it, but one more rep", "one rep short", "done with that, dropped
 * five kilos though", "the last one was heavier, 85", "just delete my old set" (Omar, 29 Dec: "as natural as possible, like
 * talking"). His examples are only examples, so this knows no whole sentences: a line becomes a row of small meanings (a number,
 * one more rep, another set, the last one, no), and those are put together with what is in front of him, the set he is on and
 * the ones he has done.
 *
 * Clear is done at once, with Undo. Two sets it can be is one short question that names them. A question, a plan for later, a
 * "don't", or somebody else's set logs nothing. With a key only a line whose every word is understood is taken here.
 */
import type { AnyRecord, SetDone, WorkSet } from '../engine/model';
import { longhand, mergeDecimals, mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';
import { exerciseInfo, exerciseName, nextSet } from '../engine/training';
import { fmtNum } from '../engine/units';
import { setsOf, shownNumber } from '../engine/workout';
import { nextUp } from '../home/running';
import type { ModelReply } from './coach';
import { doneForToday } from './local-in-app';
import { localUndo, say, type LocalContext } from './local-log';
import { findExercise } from './plan-words';
import { inWords, localSetReply } from './set-log';
import { currentWorkouts } from './short-workout';

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])';
const re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);

// ── what is no order to log ─────────────────────────────

const POLITE = /^(?:(?:hey|hej|ok|okay|yo|um|uh|øh)[\s,]+)*(?:can|could|would|will|kan|gider|vil|kunne) (?:you|du)(?: (?:please|just|lige|godt|venligst|maybe))* |[\s,]*(?:please|for me|for mig|tak|thanks|thank you|mate|bro|coach)[\s?!.]*$/giu;
/** a question, a plan, a wish, or somebody else: nothing is logged from it */
const NOT_NOW = re([
  'if|hvis|unless|medmindre|should|shall|could|would|will|wont|might|may|maybe later|want|wanna|wants|plan|planning|going to|gonna|gotta|about to|later|tomorrow|tonight|yesterday|soon|(?:hang|hold) on[\\s.!]*$|not yet|havent|hasnt|wish me|ill|im going|lets',
  'next (?:week|time|month|workout|session|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|almost|nearly|næsten|last (?:week|time|night|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|when im|when i|before i|after training|thinking (?:about|of)|do i|have to|need to|resting|imagine|compared|than last',
  'skal|skulle|burde|ville|kunne|måske senere|vil gerne|har tænkt|tænker på|om lidt|senere|i morgen|i går|i aften|næste (?:gang|uge|træning|pas)|sidste (?:gang|uge)|når jeg|inden jeg|efter træning|endnu ikke|ikke endnu|er ved at',
  'he|she|they|his|her|him|their|mate|mates|friend|friends|buddy|brother|sister|dad|mum|mom|wife|husband|girlfriend|boyfriend|partner|kid|kids|guy|dude|coach says|han|hun|ven|venner|bror|søster|far|mor|kone|mand|kæreste|makker',
].join('|'));
const ASKING = /^(?:(?:and|so|but|cool|ok|okay|og|men|hey|hej)[\s,]+)*(?:how|what|whats|when|why|where|which|who|is|are|am|was|were|do|does|did(?= (?:you|i|we|he|she|they|the app)(?!\p{L}))|can|could|should|would|will|have i|has|hvad|hvordan|hvornår|hvorfor|hvor|hvilke[nt]?|hvem|er|var|kan|skal|må|har|burde|bliver)(?!\p{L})/iu;
/** Never an order to write something down: a question, a plan for later, somebody else's. */
export const onlyTalk = (text: string): boolean => {
  const bare = text.trim().replace(POLITE, ''), t = (/^(?:\S+[\s,]+){0,2}(?:can|could|would|will|kan|gider|vil|kunne) (?:you|du)(?!\p{L})/iu.test(text.trim()) ? bare.replace(/[\s?]+$/u, '') : bare).replace(/['’]/gu, '').replace(/so far/giu, '')
    // "before I got to the bench" is over, and no plan
    .replace(/(?<!\p{L})(?:before|after|when|inden|efter|før|da) (?:i|jeg) (?:got|started|went|came|left|gik|kom|startede|begyndte|tog)(?!\p{L})/giu, '');
  // "take that off, I haven't done it yet" is an order, whatever comes after it
  if (/^(?:(?:ok|okay|no|nej|wait|vent|oh|actually|please|you know what|just|lige|bare)[\s,]+)*(?:take|undo|delete|remove|scratch|scrap|finish|end|slet|fjern|fortryd|tag)(?!\p{L})/iu.test(t)) return /\?/u.test(t);
  return /\?/u.test(t) || ASKING.test(t) || NOT_NOW.test(t);
};
/** "don't log that", "lad være med at skrive den på" */
const DONT = /(?<!\p{L})(?:do not|dont|don['’]t|never|no need to|please dont|lad være med at|undlad at|ikke|du skal ikke)\s+(?:you\s+)?(?:(?:lige|bare|just|actually|even)\s+)*(?:log(?:ge)?|save|add|count|record|write|put|track|copy|skriv(?:e)?|gem(?:me)?|tilføj(?:e)?|tæl(?:le)?|registrere?|kopier(?:e)?)(?!\p{L})|^(?:log|skriv|gem) (?:(?:den|det|that|it) )?(?:ikke|not)(?!\p{L})|(?:skriv|log|gem|tilføj) (?:den|det) ikke(?!\p{L})/iu;
/** He says that something is not to be written down. */
export const saysDont = (text: string): boolean => DONT.test(text) && !/\?/u.test(text);

export const nothingLogged = (c: LocalContext): ModelReply => say(c, 'Okay, nothing is logged.', 'Okay, der er ikke logget noget.');

// ── the words, one meaning at a time ────────────────────

type Sign = '+' | '-';
type Mark =
  | { t: 'log' | 'plan' | 'again' | 'last' | 'heavy' | 'light' | 'middle' | 'no' | 'that' | 'then' | 'both' | 'warm' | 'work' | 'del' | 'old' | 'was' | 'mend' | 'gone' | 'here' | 'extra' | 'every' }
  | { t: 'all'; n: number }
  | { t: 'nth'; n: number } | { t: 'by'; reps: number } | { t: 'byKg'; kg: number; lb?: true } | { t: 'reps' | 'num'; v: number; cap?: true } | { t: 'kg'; v: number; lb?: true } | { t: 'pair'; kg: number; reps: number; lb?: true }
  | { t: 'sets'; n: number } | { t: 'rpe'; v: number } | { t: 'lift'; id: string } | { t: 'junk'; w: string };

const N = '(\\d+(?:\\.\\d+)?)', KG = '(kgs?|kilos?|kilograms?|lbs?|pounds?)', REPS = '(?:reps?|gentagelser|gentagelse|gange|times|stk|styk|stykker)', C = '(\\d+|a couple(?: of)?|a|an|one|en|et|én|ét|to|lige en|just one)';
const count = (w: string | undefined) => (!w ? 1 : /^\d+$/u.test(w) ? Number(w) : /couple/u.test(w) ? 2 : w === 'to' ? 2 : 1);
const lb = (u?: string): { lb?: true } => (u && /^(?:lb|pound)/iu.test(u) ? { lb: true } : {});
const signOf = (w: string): Sign => (/^(?:less|fewer|lighter|down|off|short|under|mindre|færre|lettere|minus|dropped|took|drop|take|knocked|tog|too|for)/iu.test(w) ? '-' : '+');
const ORDER: Record<string, number> = { first: 1, '1st': 1, første: 1, second: 2, '2nd': 2, andet: 2, anden: 2, third: 3, '3rd': 3, tredje: 3, fourth: 4, '4th': 4, fjerde: 4, fifth: 5, '5th': 5, femte: 5 };
const MORE = 'more|extra|mere|ekstra|til|on top|heavier|tungere|over|too few|for lidt', LESS = 'less|fewer|lighter|mindre|færre|lettere|short|under|too many|for meget|for mange|down';

/** Longest meanings first: each takes its words away from the front of what is left of the line. */
const WORDS: [RegExp, (m: RegExpExecArray) => Mark | Mark[] | undefined][] = ([
  [`rpe ${N}|at an? (\\d{1,2}) out of (?:10|ten)`, (m) => ({ t: 'rpe', v: Number(m[1] ?? m[2]) })],
  // his own words for what stands there
  ['(?:did )?(?:exactly )?(?:what|as) (?:you|it|the plan|the app) (?:told me(?: to)?|says?|said|wanted|asked(?: for)?)|as (?:planned|written|shown)|som (?:planlagt|der står|du sagde|du skrev)|(?:det|hvad) du sagde|efter planen', () => ({ t: 'plan' })],
  ['(?:than|as) (?:it|you|the plan|the app) (?:says?|said)|end (?:der står|planen|du sagde)|than (?:planned|that|the plan)', () => ({ t: 'plan' })],
  ['havent done (?:it|that)(?: one)?(?: yet)?|didnt (?:actually )?(?:do|finish) (?:it|that)(?: one)?|havent (?:actually )?(?:finished|started)(?: it| that)?(?: yet)?|har ikke (?:lavet|taget) (?:den|det)(?: endnu)?|jeg nåede (?:den|det) ikke|nåede aldrig(?: at tage)? (?:den|det)', () => ({ t: 'gone' })],
  ['(?:en|1) gang til|(?:one|1) more time', () => ({ t: 'again' })],
  // reps more or less than what stands there
  [`${C}? ?(?:rep|gentagelse|gang)s? (?:${LESS})`, (m) => ({ t: 'by', reps: -count(m[1]) })],
  [`${C}? ?(?:rep|gentagelse|gang)s? (?:${MORE})`, (m) => ({ t: 'by', reps: count(m[1]) })],
  [`(?:lige |just )?${C} (${MORE}|${LESS}) ${REPS}`, (m) => ({ t: 'by', reps: (signOf(m[2]) === '-' ? -1 : 1) * count(m[1]) })],
  [`(?:an? |en |lige en )?(?:extra|ekstra) ${REPS}`, () => ({ t: 'by', reps: 1 })],
  [`${C} (?:extra|ekstra|over)(?! (?:set|sæt|kg|kilo))`, (m) => ({ t: 'by', reps: count(m[1]) })],
  [`(?:another|yet another|endnu) (?=\\d)`.trimEnd(), () => ({ t: 'extra' })],
  [`(plus|minus|\\+) ${C}(?: ${REPS})?(?! ?${KG})`, (m) => ({ t: 'by', reps: (m[1] === 'minus' ? -1 : 1) * count(m[2]) })],
  [`(?:had|got|did|havde|fik|tog) (?:lige )?${C} (?:more|extra|mere|ekstra) (?:in me|in the tank|i mig|i tanken|than that|end det)`, (m) => ({ t: 'by', reps: count(m[1]) })],
  [`${C} (?:too|for) (many|few|mange|få|lidt)`, (m) => ({ t: 'by', reps: (/many|mange/u.test(m[2]) ? -1 : 1) * count(m[1]) })],
  // "but one more", "men en mindre"
  [`(?:but|men|with|med|plus) (?:lige |just |like )?${C} (more|mere|extra|ekstra|less|fewer|mindre|færre)(?! (?:set|sæt|${KG}))`, (m) => ({ t: 'by', reps: (signOf(m[2]) === '-' ? -1 : 1) * count(m[1]) })],
  [`${C} (?:less|fewer|mindre|færre)(?! (?:set|sæt|${KG}))`, (m) => ({ t: 'by', reps: -count(m[1]) })],
  // kilos more or less
  [`(?:with |med |at |på )?${N} ?${KG} (${MORE}|${LESS})(?: (?:on (?:the bar|it|that)|på(?: stangen)?))?`, (m) => ({ t: 'byKg', kg: (signOf(m[3]) === '-' ? -1 : 1) * Number(m[1]), ...lb(m[2]) })],
  [`${N} (${MORE}|${LESS}) (?:on the bar|på stangen)`, (m) => ({ t: 'byKg', kg: (signOf(m[2]) === '-' ? -1 : 1) * Number(m[1]) })],
  [`(add|added|plus|put on|threw on|up|dropped|drop|minus|took off|take off|knocked off|down|smed|tog|læg|lagde|trak) (?:another |the weight |vægten |lige )?(?:by |med )?${N} ?${KG}(?: (?:to|on|onto|off|på|af|fra|til)(?: (?:that|it|the bar|this|den|det|stangen))?| (?:til|ekstra|extra))?`, (m) => ({ t: 'byKg', kg: (/^(?:dropped|drop|minus|took|take|knocked|down|smed|trak)/iu.test(m[1]) || (m[1] === 'tog' && /af|fra/u.test(m[0])) ? -1 : 1) * Number(m[2]), ...lb(m[3]) })],
  // the numbers themselves
  [`(?:all|alle) (?:of )?(\\d)(?! ?(?:${REPS}|${KG}))`, (m) => ({ t: 'all', n: Number(m[1]) })],
  [`(\\d|to|a couple of|et par) (?:sets?|sæt)(?: (?:of|på|af|med|a|á))?`, (m) => ({ t: 'sets', n: m[1] === 'et par' ? 2 : count(m[1]) })],
  [`${N} ?${KG} ?(?:x|×|\\*|for|times|gange|a|á) ?(\\d{1,3})(?: ${REPS})?`, (m) => ({ t: 'pair', kg: Number(m[1]), reps: Number(m[3]), ...lb(m[2]) })],
  [`${N} ?(?:x|×|\\*|for) ?(\\d{1,3})(?: ${REPS})?`, (m) => ({ t: 'pair', kg: Number(m[1]), reps: Number(m[2]) })],
  [`${N} (?:times|gange) (\\d{1,3})(?! ?${KG})`, (m) => (Number(m[1]) > Number(m[2]) ? { t: 'pair', kg: Number(m[1]), reps: Number(m[2]) } : undefined)],
  [`(\\d{1,3}) ?${REPS} (?:at|with|på|med|of|af|ved) ${N}(?: ?${KG})?`, (m) => ({ t: 'pair', kg: Number(m[2]), reps: Number(m[1]), ...lb(m[3]) })],
  ['(?:just |only |my own |own |with |at |kun |med |ren )*(?:body ?weight|bw|kropsvægt)|(?:without|no|uden)(?: any| a| the)? (?:belt|weight|vægt|bælte|bæltet)', () => ({ t: 'kg', v: 0 })],
  [`${N} ?${KG}`, (m) => ({ t: 'kg', v: Number(m[1]), ...lb(m[2]) })],
  [`(\\d{1,3}) ?${REPS}`, (m) => ({ t: 'reps', v: Number(m[1]) })],
  [`(?:for|got|gave me|only|just|kun|fik|blev det til|stuck at|stopped at|failed at|gik i stå (?:på|ved)|stoppede (?:på|ved)) (\\d{1,2})(?!\\.\\d)`, (m) => ({ t: 'num', v: Number(m[1]) })],
  [N, (m) => ({ t: 'num', v: Number(m[1]) })],
  ['(?:the |an? |tom |den tomme |just the )?(?:empty |tomme? )(?:bar|barbell|stang|stangen)|just the bar', () => ({ t: 'kg', v: 20 })],
  // which set, and how many
  ['(?:the )?(?:last|sidste) (?:rep|reps|gentagelse|gang|couple|few|to)', () => ({ t: 'junk', w: '' })],
  ['(?:the |my |det |den |mit |min )?(?:very )?(?:last|latest|previous|sidste|seneste|forrige)(?: (?:one|set|sæt|two sets))?', () => ({ t: 'last' })],
  ['(?:the |my |a |one of my |det |mit )?(?:old|older|earlier|previous|gamle|tidligere) (?:one|set|sæt)', () => ({ t: 'old' })],
  ['(?:the |that |den |det )?(?:middle|midterste|mellemste)(?: (?:one|set|sæt))?', () => ({ t: 'middle' })],
  [`(?:the |my |on the |det |den |mit |på (?:det |den ))?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|første|andet|anden|tredje|fjerde|femte)(?: (?:one|set|sæt))?`, (m) => ({ t: 'nth', n: ORDER[m[1]] })],
  ['(?:set|sæt) (?:number |no |nummer |nr )?(\\d)(?! ?(?:kg|kilo|x|for|reps))', (m) => ({ t: 'nth', n: Number(m[1]) })],
  ['(?:the |den |det )?(?:heavy|heaviest|heavier|tunge|tungeste)(?: (?:one|set|sæt))', () => ({ t: 'heavy' })],
  ['det tunge|den tunge|the heavy|the heaviest|the heavier|(?:the |den |det )?(?:weighted|med vægt)(?: (?:one|set|sæt))?', () => ({ t: 'heavy' })],
  ['(?:the |den |det )(?:light|lightest|lighter|lette|letteste)(?: (?:one|set|sæt))?', () => ({ t: 'light' })],
  ['(?:one|1|a|et|en|first|another) (?:set|sæt) (?:is )?(?:down|done|finished|klaret|færdigt?|taget|i hus)|(?:one|1) down', () => [{ t: 'log' }, { t: 'that' }]],
  ['(?:the )?(?:other two|both(?: (?:sets|of them|of those))?|begge(?: (?:sæt|to))?|(?:the )?two of them)|done and done', () => ({ t: 'both' })],
  ['(?:all|alle)(?: (?:of them|sets|sæt|my sets|mine sæt))|every set|them all|dem alle(?: sammen)?', () => ({ t: 'every' })],
  // another set
  ['(?:the )?(?:same|samme|normal|usual) (?:reps?|gentagelser|antal(?: gentagelser)?)(?: as before)?', () => ({ t: 'here' })],
  ['(?:and )?(?:the )?(?:same|ditto|samme)(?: (?:thing|again|igen|one|set|sæt|as before|as last time|weight|vægt|numbers|deal))*|dito', (m) => ({ t: /weight|vægt/u.test(m[0]) ? 'here' : 'again' })],
  ['(?:and )?(?:another|one more|once more|yet another|1 more|endnu et|endnu en|et til|en til|et mere|1 til|en gang til|and again|igen|again)(?: (?:one|set|sæt|round|omgang))*(?: (?:like that|done|klaret))?', () => ({ t: 'again' })],
  ['(?:the |det |den |og )?(?:next|næste)(?: (?:one|ones|set|sæt|two))?', () => ({ t: 'again' })],
  ['this (?:one|set|time)|(?:denne|den her|det her|dette)(?: (?:gang|sæt))?', () => ({ t: 'here' })],
  ['warm ?ups?|warmed up|warming up|opvarmning|opvarmningssæt|varmede op', () => ({ t: 'warm' })],
  ['(?:not a|no|ikke et) (?:real|working|rigtigt|proper) (?:set|one|sæt)|not a real one', () => ({ t: 'warm' })],
  ['(?:the |my |a |et |mit |det )?(?:real|working|work|proper|rigtige|rigtigt) (?:one|set|sæt)|arbejdssæt|arbejdssættet', () => ({ t: 'work' })],
  // taking away
  ['(?:please )?(?:delete|remove|scrap|scratch|undo|un do|erase|get rid of|take (?:off|out|away|back)|bin|lose|slet|slette|fjern|fjerne|fortryd|tag (?:væk|af)|smid (?:væk|ud))', () => ({ t: 'del' })],
  ['take (?:that|it|this)(?: (?:one|set))? (?:off|out|away|back|down)|tag (?:den|det) (?:af|væk|ud)(?: igen)?', () => [{ t: 'del' }, { t: 'that' }]],
  ['forget (?:that|this)(?: (?:one|set))?|glem (?:den der|det sæt|det der)', () => [{ t: 'del' }, { t: 'that' }]],
  ['(?:that|it)(?: one)? (?:didnt|doesnt|did not) count|(?:den|det) (?:talte|tæller) ikke', () => [{ t: 'del' }, { t: 'that' }]],
  // putting right
  ['(?:its |thats |that was |det (?:er|var) )?(?:wrong|not right|forkert|en fejl|a mistake)', () => ({ t: 'no' })],
  ['no|nope|nah|nej|næ|wait|vent|oops|ups|hov|sorry|undskyld|actually|faktisk|rather|i mean|i meant|jeg mener|jeg mente|correction|rettelse|or no|eller nej|instead|i stedet', () => ({ t: 'no' })],
  ['(?:can you )?(?:fix|correct|change|edit|make|ret|ændr|lav|gør)(?: (?:that|it|this|den|det|den lige|lige den))?(?: (?:to|til|as|into))?', () => ({ t: 'mend' })],
  ['you (?:logged|wrote|saved|put)|du (?:loggede|skrev|gemte|har (?:logget|skrevet))|i forgot|jeg glemte', () => ({ t: 'mend' })],
  ['(?:that|it|this|det|den|there|der)(?: one| ones| set| sæt)? (?:was|were|is|had|var|er|blev|havde)|thats|that ones|its|was|var|blev', () => ({ t: 'was' })],
  ['(?:and )?then|after that|and after|bagefter|derefter|dernæst|og så|så', () => ({ t: 'then' })],
  // done with it
  ['(?:log|logged|logge|log ?ind|count|tick|mark|save|record|track|register|put|write|note|chalk|stick|lock|skriv|skrive|gem|gemme|noter|registrer|sæt|kryds|tæl|add|tilføj)(?: (?:me|us))?(?: (?:that|it|this|den|det|dette|down|up|in|on|off|ned|ind|på|af|another|lige|as|som|for))*', () => ({ t: 'log' })],
  ['done|finished|complete|completed|got it|got em|smashed|nailed|crushed|killed|hit|did|got|made|managed|færdig|klaret|klar|taget|tog|fik|lavede|lavet|klarede|nåede|i (?:kassen|hus)|in the (?:bag|books|bank)|boom|bang|sorted|check|gjort|overstået|did it|failed|couldnt finish|stuck|gik i stå|call it|counts', () => ({ t: 'log' })],
  ['extra|ekstra', () => ({ t: 'extra' })],
  ['that|it|this|den|det|dette|those|them|dem', () => ({ t: 'that' })],
] as [string, (m: RegExpExecArray) => Mark | Mark[] | undefined][]).map(([body, f]) => [new RegExp(`^(?:${body})${R}`, 'iu'), f]);
/** words around it that change nothing */
const SMALL = new Set(('yep yes yeah yup jep ja jo jup easy good sådan counted a an the and og ok okay so um uh umm eh øh øhm hmm hm well right alright just lige bare only kun but men i jeg ive im we vi my min mit mine me mig you du your to too at with med for of af on off in på i af til from fra as som is are er was har have had havde has be been being were '
  + 'though tho anyway like went dropped moved bumped switched about around ca cirka omkring think tror guess reckon maybe måske now nu here her there der today dag time gang gange set sets sæt rep reps kg kilo kilos nice god good great fuck damn shit man bro haha lol phew ugh finally endelig already allerede really virkelig all alt even one ones weight vægt vægten reps number numbers barely lige knap '
  + 'please thanks tak hey yo dude did do does went gik going go up ned op down out ud back again better bedre bad dårligt felt føltes hard hårdt tough easy let nemt light heavy tungt still stadig after efter before først same than end if not ikke call it say sig says way right again that this til some lidt smule touch bit little gone what whatever by per both next last more mere less instead when on bar stang '
  + 'know ved mean see ej altså jo da nok vist sgu fandt egentlig faktisk spotter helped hjalp slow tired træt weird mærkeligt grip sweat this again got came kom ended endte finish finishing started starting because fordi cause since the then those these them turned them turned another turns felt feels feeling guessing says')
  .split(' '));

/** Misheard by the phone, and only here, in the middle of a workout: "look that set", "ate reps", "won more rep". */
const heard = (t: string) => t
  .replace(re('(?:look|lock|lug|lag|lok|locked|logged|long|blog|lob) (that|it|this)(?! in)', 'giu'), 'log $1').replace(re('ate(?= (?:reps?|for|times)|$)', 'giu'), '8').replace(re('won(?= (?:more|extra|rep))', 'giu'), 'one').replace(re('for(?= reps?)', 'giu'), '4')
  .replace(re('bænken', 'giu'), 'bænk').replace(re('(?:wraps|raps|rips|rep\'s|wreps)', 'giu'), 'reps').replace(re('sat|sets it(?= (?:off|down))', 'giu'), 'set').replace(re('to(?= reps?)', 'giu'), '2').replace(re('squads?', 'giu'), 'squats');

/** Numbers as digits. "eighty eight" is 80 kg for 8 when 80 is what stands on the bar, "to en halv" is two and a half. */
function plain(text: string, near: number[]): string {
  let t = heard(longhand(text.normalize('NFKC').toLowerCase().replace(/['’]/gu, '').replace(/(\d),(\d)/gu, '$1.$2').replace(/[!;:()"“”…]|\.(?!\d)|,/gu, ' ').replace(/(\d)(?=\p{L})/gu, '$1 ').replace(/\s+/gu, ' ').trim()));
  // "eighty two and a half" is 82.5, and no 2.5
  t = t.replace(re('(?<=(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred) )(one|two|three|four|five|six|seven|eight|nine) and a half', 'gu'), '$1 point five').replace(re('to (?:og )?en halv', 'gu'), '2.5').replace(re('(?:en|1) (?:og )?en halv|halvanden', 'gu'), '1.5').replace(re('(?:two|2) and a half', 'gu'), '2.5').replace(re('(?:one|1) and a half', 'gu'), '1.5');
  for (const kg of near) for (const [w, v] of Object.entries(NUMBER_WORDS)) if (v === kg && v % 10 === 0) t = t.replace(re(`(?<!(?:to|at|with|down|up|til|på|med) )${w} (one|two|three|four|five|six|seven|eight|nine|tre|fire|fem|seks|syv|otte|ni)(?! (?:kg|kilo|lb|pound|for|x|point|komma|reps at))`, 'gu'), (_, u: string) => `${kg} x ${NUMBER_WORDS[u]}`);
  if (near.includes(100)) t = t.replace(re('(?:(?:a|one) )?hundred (three|four|five|six|seven|eight|nine)(?! (?:kg|kilo|lb|pound|for|x|point))', 'gu'), (_, u: string) => `100 x ${NUMBER_WORDS[u]}`);
  t = mergeDecimals(mergeNumberWords(t.split(' ')).join(' ')).replace(re('(\\d+) (?:and |og )?(?:a|en) (?:half|halv)', 'gu'), '$1.5');
  return t.split(' ').map((w) => (['one', 'en', 'et', 'to', 'én'].includes(w) || NUMBER_WORDS[w] === undefined ? w : String(NUMBER_WORDS[w]))).join(' ');
}

interface Read { marks: Mark[]; /** words nobody knows here */ odd: string[]; /** how many meanings came before the first of those */ upTo: number }
function read(t: string, lift: (words: string) => string | undefined): Read {
  const marks: Mark[] = [], odd: string[] = []; let upTo = -1;
  outer: while ((t = t.trim())) {
    // the name of a lift in the workout, up to three words of it
    const words = t.split(' ');
    for (let k = Math.min(3, words.length); k > 0; k--) {
      const w = words.slice(0, k).join(' ');
      if (words.slice(0, k).every((x) => !/\d/u.test(x)) && !words.slice(0, k).every((x) => SMALL.has(x)) && w.length > 3 && !WORDS.some(([x]) => x.test(w))) { const id = lift(w); if (id) { marks.push({ t: 'lift', id }); t = words.slice(k).join(' '); continue outer; } }
    }
    for (const [x, f] of WORDS) { const m = x.exec(t), got = m && f(m); if (got) { marks.push(...[got].flat()); t = t.slice(m.index + m[0].length); continue outer; } }
    if (!SMALL.has(words[0])) { if (upTo < 0) upTo = marks.length; odd.push(words[0]); }
    t = words.slice(1).join(' ');
  }
  return { marks: marks.filter((m) => m.t !== 'junk'), odd, upTo };
}

// ── what it means here ──────────────────────────────────

type Done = WorkSet & { done: SetDone };
interface Row { kg?: number; lb?: true; reps?: number; rpe?: number; warm?: true }
const round = (v: number) => Math.round(v * 100) / 100, POUND = 0.45359237;

/** The sets of the open workout and the one he is on. */
function floor(records: AnyRecord[], now: number) {
  const open = currentWorkouts(records, now).filter((s) => s.state === 'active');
  if (open.length !== 1) return;
  const groups = setsOf(records, open[0].id), done = groups.flatMap((g) => g.sets).filter((s): s is Done => !!s.done).sort((a, b) => a.done.at - b.done.at || a.order - b.order), next = nextUp(records, open[0], nextSet(records, open[0].id));
  const liftOf = (s: WorkSet) => groups.find((g) => g.slot.id === s.slotId)!.slot.exerciseId;
  return { session: open[0], groups, done, next, liftOf };
}
type Floor = NonNullable<ReturnType<typeof floor>>;
/** Does this lift stand in the workout that is open? Undefined when no workout is. */
export function liftsHere(c: LocalContext): ((words: string) => boolean) | undefined {
  const records = c.e.allRecords(), f = floor(records, c.now);
  if (!f) return;
  const ids = f.groups.map((g) => g.slot.exerciseId);
  return (w) => { const got = findExercise(records, w, ids); return !!got && 'id' in got && ids.includes(got.id); };
}

/** He spoke of another lift than the one that is up ("doing the curls first") and no set went in since: numbers alone are that one's, and the
 * phone can't be sure which. */
export function onAnother(c: LocalContext, setId: string): boolean {
  const records = c.e.allRecords(), f = floor(records, c.now), set = f && records.find((r) => r.id === setId);
  if (!f || set?.kind !== 'set') return false;
  const names = (id: string) => tokens(`${exerciseName(exerciseInfo(id, records), 'en')} ${exerciseName(exerciseInfo(id, records), 'da')}`).map(single), mine = names(f.liftOf(set)), others = [...new Set(f.groups.map((g) => g.slot.exerciseId))].filter((id) => id !== f.liftOf(set)).flatMap(names).filter((w) => w.length > 2 && !mine.includes(w));
  for (const t of [...c.talk.convo].reverse().slice(0, 6)) {
    if (t.role === 'coach') { if (/(?:saved|gemt|Fixed|Rettet|Deleted|Slettet)\.|(?:logged|logget)/iu.test(t.text)) return false; continue; }
    const said = tokens(t.text).map(single);
    if (said.some((w) => mine.includes(w))) return false;
    if (said.some((w) => others.includes(w))) return true;
  }
  return false;
}
const single = (w: string) => w.replace(/(?:erne|ene|en|et|er|s|e)$/u, '');

/** the question with a button per set */
export const asksWhichSet = (text: string): boolean => /^(?:Which set (?:do you mean|shall I delete)|Hvilket sæt (?:mener du|skal jeg slette))\?\n/u.test(text);
const showing = (c: LocalContext, f: Floor, s: Done, lang: 'en' | 'da') => { const x = exerciseInfo(f.liftOf(s), c.e.allRecords()); return `${s.type === 'warmup' ? (lang === 'da' ? 'opvarmning ' : 'warm-up ') : ''}${inWords(s.done, lang, x.logType === 'bodyweightReps')}`; };

/** Two or more it can be: named, and the names are buttons under the question (words.ts choicesIn). */
function which(c: LocalContext, f: Floor, sets: Done[], drop?: true): ModelReply {
  const lifts = new Set(sets.map(f.liftOf)).size > 1, some = sets.slice(-6);
  const list = (lang: 'en' | 'da') => some.map((s, i) => `${i + 1}. ${naming(c, f, s, lang, lifts)}`).join('\n');
  return say(c, `Which set ${drop ? 'shall I delete' : 'do you mean'}?\n${list('en')}`, `Hvilket sæt ${drop ? 'skal jeg slette' : 'mener du'}?\n${list('da')}`);
}
const naming = (c: LocalContext, f: Floor, s: Done, lang: 'en' | 'da', lifts: boolean) => `${lifts ? `${exerciseName(exerciseInfo(f.liftOf(s), c.e.allRecords()), lang)}, ` : ''}${showing(c, f, s, lang)}${s.type === 'warmup' ? '' : `, ${lang === 'da' ? 'sæt' : 'set'} ${shownNumber(c.e.allRecords(), s)}`}`;
interface Fix { id: string; rev: number; drop?: true; warm?: true; reps?: number; kg?: number; lb?: number; rpe?: number }
const fix = (c: LocalContext, sets: Fix[]): ModelReply => sets.every((s) => s.drop) ? say(c, sets.length > 1 ? 'Deleted.' : 'Deleted.', 'Slettet.', [{ how: 'do', name: 'fix_sets', sets }]) : say(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'fix_sets', sets }]);

/** The ones the words point at, among those he has done. */
function pointed(c: LocalContext, f: Floor, marks: Mark[], all = f.done): Done[] | undefined {
  const has = (t: Mark['t']) => marks.some((m) => m.t === t), at = marks.find((m) => m.t === 'lift'), of = at?.t === 'lift' ? all.filter((s) => f.liftOf(s) === at.id) : all;
  if (!of.length) return;
  // "set 2" is set 2 of the lift he did last
  const here = at ? of : of.filter((s) => s.slotId === of.at(-1)!.slotId), working = here.filter((s) => s.type === 'working');
  const nth = marks.flatMap((m) => (m.t === 'nth' ? [m.n] : []));
  if (nth.length) { const got = nth.flatMap((n) => working.filter((s) => shownNumber(c.e.allRecords(), s) === n)); return got.length === nth.length ? got : undefined; }
  if (has('every')) return here;
  if (has('both')) return here.length === 2 ? here : here.slice(-2);
  if (has('middle')) return working.length === 3 ? [working[1]] : undefined;
  const by = [...here].sort((a, b) => (a.done.kg ?? 0) - (b.done.kg ?? 0));
  if (has('heavy') || has('light')) { const top = has('heavy') ? by.at(-1)! : by[0], same = by.filter((s) => s.done.kg === top.done.kg); return same.length === 1 ? same : undefined; }
  if (has('last')) return [of.at(-1)!];
}

/** "the eighty", "the first one", "det tunge": the answer to which of them. */
function answered(c: LocalContext, f: Floor, marks: Mark[], text: string): ModelReply | undefined {
  const said = c.talk.convo.at(-1);
  if (said?.role !== 'coach' || !asksWhichSet(said.text) || !/delete|slette/u.test(said.text)) return;
  const lines = said.text.split('\n').slice(1).map((x) => x.replace(/^\d\. /u, '')), lifts = new Set(f.done.map(f.liftOf)).size > 1;
  const sets = f.done.filter((s) => [true, false].some((l) => (l || !lifts) && ['en', 'da'].some((g) => lines.includes(naming(c, f, s, g as 'en' | 'da', l)))));
  if (sets.length < 2) return;
  if (/^(?:none(?: of (?:these|them|those))?|neither|ingen(?: af (?:dem|de to))?|no|nej|never ?mind|glem det|forget it|keep (?:it|them)|lad (?:det|dem) være)[\s.!]*$/iu.test(text.trim())) return say(c, 'Okay, they stay as they are.', 'Okay, de bliver stående.');
  const nums = marks.flatMap((m) => (m.t === 'num' || m.t === 'reps' || m.t === 'kg' ? [m] : []));
  const fits = marks.some((m) => m.t === 'both' || m.t === 'every') ? sets : marks.flatMap((m) => (m.t === 'pair' ? [m] : [])).slice(0, 1).flatMap((p) => sets.filter((s) => s.done.kg === p.kg && s.done.reps === p.reps));
  const one = fits.length ? fits : nums.length === 1 ? (() => { const n = nums[0].v, kg = sets.filter((s) => s.done.kg === n || s.done.entered?.value === n), reps = sets.filter((s) => s.done.reps === n); return nums[0].t !== 'reps' && kg.length ? kg : reps; })()
    : pointed(c, f, marks, sets) ?? marks.flatMap((m) => (m.t === 'nth' && m.n <= sets.length ? [sets[m.n - 1]] : []));
  return one.length === 1 || (one.length > 1 && fits.length > 1) ? fix(c, one.map((s) => ({ id: s.id, rev: s.rev, drop: true }))) : undefined;
}

/** The numbers of the line laid out as sets. Nothing when two of them don't go together. */
function rowsOf(marks: Mark[], base: { kg?: number; reps?: number; lb?: number }, near: (v: number) => boolean, free: boolean): Row[] | undefined {
  const rows: Row[] = [{}];
  let cur = rows[0], mended = false, split = false, by = 0;
  // "eight, eight, seven": each one is a set, also two that are the same
  const each = marks.filter((m) => m.t === 'pair' || (m.t === 'num' && m.v <= 30)).length >= 3 && !marks.some((m) => ['no', 'mend', 'was', 'by'].includes(m.t));
  const row = (k: 'kg' | 'reps', v: number, unit?: true) => {
    if (cur[k] !== undefined && cur[k] !== v && (split || (!mended && k === 'reps'))) { cur = { ...(cur.kg !== undefined && k === 'reps' ? { kg: cur.kg, ...(cur.lb ? { lb: true } : {}) } : {}) }; rows.push(cur); }
    cur[k] = v; if (k === 'kg') { if (unit) cur.lb = true; else delete cur.lb; } split = false;
  };
  for (const [i, m] of marks.entries()) switch (m.t) {
    case 'no': case 'mend': case 'was': mended = true; break;
    case 'then': split = cur.kg !== undefined || cur.reps !== undefined; if (split) mended = false; break;
    // "seven on the third" at the end is where the seven goes, and no set of its own
    case 'nth': if ((cur.kg !== undefined || cur.reps !== undefined) && marks.slice(i + 1).some((x) => ['pair', 'kg', 'reps', 'num'].includes(x.t))) { cur = {}; rows.push(cur); } break;
    case 'pair': if ((cur.kg !== undefined || cur.reps !== undefined) && !mended) { cur = {}; rows.push(cur); } cur.kg = m.kg; cur.reps = m.reps; if (m.lb) cur.lb = true; break;
    case 'kg': if (split) { cur = {}; rows.push(cur); split = false; } row('kg', m.v, m.lb); break;
    case 'reps': row('reps', m.v); break;
    case 'num': {
      const kilos = !Number.isInteger(m.v) || (!free && (m.v > 30 || (near(m.v) && m.v > 15)));
      if (kilos && split) { cur = {}; rows.push(cur); split = false; }
      if (each && !kilos && cur.reps === m.v) { cur = cur.kg !== undefined ? { kg: cur.kg, ...(cur.lb ? { lb: true } : {}) } : {}; rows.push(cur); }
      row(kilos ? 'kg' : 'reps', m.v); break;
    }
    case 'by': by += m.reps; break;
    case 'byKg': { const from = cur.kg ?? (m.lb && base.kg ? round(base.kg / POUND) : base.kg); if (from === undefined) return; cur.kg = round(from + m.kg); if (m.lb) cur.lb = true; break; }
    case 'rpe': cur.rpe = m.v; break;
    case 'warm': cur.warm = true; break;
  }
  if (by) { if (cur.reps === undefined && base.reps === undefined) return; cur.reps ??= base.reps! + by; }
  return rows;
}

const JUST_DID = re('(?:i|ive) just (?:did|done|finished|got)|jeg lige (?:tog|lavede|fik|har (?:taget|lavet))');
const NOT_THAT = re(`(?:(?:and|og) )?(?:not|ikke|instead of|rather than|i stedet for) ${N}(?: ?(?:${KG}|${REPS}))?`);
const HEAD = /^(?:(?:hey|hej|ok|okay|well|um|uh|øh|hmm|alright|right|so|og|and|then|now|nu)\s+)*(?:(?:you know what|ved du hvad|do you know what|know what|actually|please|faktisk)\s+)?/u;

/** A line about the sets of the workout that is open, in any words, or nothing when it is about something else. */
export function setTalk(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 160) return;
  // on its own that can be the whole workout, so the Coach reads it
  if (!c.noKey && /^(?:(?:ok|okay|and|so|så)[\s,]+)?(?:i['’]?m |er jeg |jeg er )?(?:all )?(?:done|finished|færdig)[.!]*$/iu.test(text.trim())) return;
  // "that's me done for today" ends the workout and ticks nothing: with a set in the same line both are the Coach's to do
  const before = doneForToday(text);
  if (before !== undefined) return c.noKey && /\d/u.test(before) ? setTalk(c, before) : undefined;
  const records = c.e.allRecords(), f = floor(records, c.now);
  if (!f) return;
  const near = [f.next?.kg, f.done.at(-1)?.done.kg, ...f.groups.flatMap((g) => g.sets.map((x) => x.planned?.kg))].filter((k, i, all): k is number => !!k && all.indexOf(k) === i), ids = f.groups.map((g) => g.slot.exerciseId);
  const whole = plain(text.replace(POLITE, ' '), near).replace(HEAD, '');
  // "log it and go up to 85 next": this set as it stands, and 85 is the next one's
  const ahead = /^(.+?) (?:(?:and|og|then|så) )+((?=.*(?<!\p{L})(?:next|næste)(?!\p{L}))\D*(\d+(?:\.\d+)?)\D*)$/u.exec(whole), up = ahead ? Number(ahead[3]) : 0;
  if (ahead && near.some((k) => Math.abs(up - k) <= 0.4 * k)) {
    const now = c.noKey ? setTalk(c, ahead[1]) : undefined;
    return now?.actions.length && now.actions.every((a) => a.how === 'do') ? say(c, `Got it, and ${fmtNum(up, 'en', 2)} kg next. Tell me the reps when it’s done.`, `Den er med, og ${fmtNum(up, 'da', 2)} kg næste gang. Sig gentagelserne, når det er taget.`, now.actions) : undefined;
  }
  // "log it, and the next one was 7": two sets, the first as it stands
  const both = /^(.+?) (?:(?:and|og|then|så) )+((?:(?:the|det|a) )?(?:next|another|second|næste|andet)(?: (?:one|set|sæt))? .*\d.*)$/u.exec(whole), plan0 = f.next;
  if (both && plan0?.reps && !/\d/u.test(both[1]) && !/(?<!\p{L})reps?(?!\p{L})/u.test(both[2])) {
    const head = read(both[1], () => undefined), tail = read(both[2], () => undefined);
    if (head.marks.some((m) => m.t === 'log') && !head.odd.length && head.marks.every((m) => ['log', 'that', 'plan', 'here'].includes(m.t)) && !tail.odd.length) return newSets(c, f, [{ t: 'num', v: plan0.reps }, { t: 'then' }, ...tail.marks.filter((m) => 'v' in m || m.t === 'pair')], 0, text);
  }
  // "seven, not eight": the eight is what stands there, and the seven is what it was
  const not = /\d (?:sets|sæt)/u.test(whole) ? null : NOT_THAT.exec(whole), wrong = not ? Number(not[1]) : undefined, lastDone = f.done.at(-1)?.done, stood = wrong !== undefined && !!lastDone && [lastDone.kg, lastDone.reps, lastDone.entered?.value].includes(wrong);
  const said = not ? whole.replace(NOT_THAT, ' ').replace(/\s+/gu, ' ').trim() : whole;
  const lift = (w: string) => { const got = findExercise(records, w, ids); return got && 'id' in got && ids.includes(got.id) ? got.id : undefined; };
  const told = read(said, lift), story = told.odd.length > 1 && told.marks.slice(0, told.upTo).some((m) => m.t === 'pair') && !told.marks.slice(told.upTo).some((m) => ['pair', 'kg', 'reps', 'no', 'by', 'byKg', 'again', 'lift', 'warm', 'nth'].includes(m.t));
  // "80 for 8, then someone talked to me for ten minutes": the set stands first, and the rest is a story
  const marks = story ? told.marks.slice(0, told.upTo) : told.marks, odd = story ? [] : told.odd, has = (...t: Mark['t'][]) => marks.some((m) => t.includes(m.t)), first = marks[0]?.t;
  // "80, not 75", and nothing says 75
  if (not && !stood && !has('log') && ![f.next?.kg, f.next?.reps].includes(wrong)) return;
  // "back to bench": the numbers that follow are that lift's, also while the screen still stands at the other one
  const moved = nextLift(c, f);
  if (moved && !has('lift', 'del', 'no', 'mend', 'last', 'again') && has('num', 'reps', 'kg', 'pair', 'log', 'plan')) return newSets(c, f, [{ t: 'lift', id: moved }, ...marks], odd.length, text);
  if (!c.noKey && has('again') && (has('was') || (has('kg', 'num') && !has('reps', 'pair', 'by')))) return;
  const pick = answered(c, f, marks, text);
  if (pick) return pick;
  if (!marks.length || (odd.length && !c.noKey) || odd.length > 3) return;
    // "Shall I log 8 lb × 8?", "eighty kilos, obviously": the one number that was wrong
  const asked = c.talk.pending.length === 1 ? c.talk.pending[0].proposal : undefined, told1 = marks.filter((m) => m.t !== 'no' && m.t !== 'was' && m.t !== 'mend');
  if (asked?.name === 'log_set' && told1.length === 1 && (told1[0].t === 'kg' || told1[0].t === 'num' || told1[0].t === 'reps')) {
    const m = told1[0], kilos = m.t === 'kg' || (m.t === 'num' && (m.v > 30 || !Number.isInteger(m.v))), of = f.groups.find((g) => g.sets.some((x) => x.id === asked.setId))?.slot.exerciseId;
    return localSetReply(records, c.talk, kilos ? `${m.v} ${'lb' in m && m.lb ? 'lb' : 'kg'} for ${asked.reps}` : `${asked.kg ? `${asked.kg} kg for ` : ''}${m.v} reps`, c.now, c.lang === 'da', of);
  }
  // "bicep curls 20 for 10": a lift that isn't in this workout, and never a set of the one in front of him
  if (odd.length && has('num', 'reps', 'kg', 'pair') && !has('lift') && odd.join() !== 'clean' && 'id' in findExercise(records, odd.join(' '))) return;
  // the Coach has just asked something: the answer is the Coach's to read
  const spoke = c.talk.convo.at(-1);
  if (spoke?.role === 'coach' && /\?\s*$/u.test(spoke.text) && !c.talk.pending.length && !has('log', 'del')) return;
  // "did all three": three sets when there are three left, and not when he means all three reps
  const upNext = f.next ? f.groups.find((g) => g.slot.exerciseId === (marks.find((m) => m.t === 'lift') as { id: string } | undefined)?.id || g.slot.exerciseId === f.next!.x.id) : undefined, left = upNext?.sets.filter((s) => !s.done && !s.skipped && !s.trimmed && s.type === 'working').length ?? 0;
  for (const [i, m] of marks.entries()) if (m.t === 'all') marks.splice(i, 1, ...(m.n > 1 && m.n <= left && m.n !== f.next?.reps ? [{ t: 'sets' as const, n: m.n }, { t: 'log' as const }] : [{ t: 'num' as const, v: m.n }]));
  // plain numbers, with or without the lift: set-log.ts and quick-sets.ts have always read those
  const list = marks.flatMap((m) => (m.t === 'num' ? [m.v] : [])), reps = f.next?.reps, eachSet = list.length >= 3 && list.length <= Math.max(3, left) && !!reps && !!f.next?.kg && list.every((v) => Number.isInteger(v) && Math.abs(v - reps) <= 6 && v < f.next!.kg! / 2) && !has('kg', 'pair', 'reps', 'sets');
  if (!eachSet && !not && !odd.length && !story && said === plain(text.replace(POLITE, ' '), []).replace(HEAD, '') && marks.every((m) => ['num', 'reps', 'kg', 'pair', 'sets', 'lift', 'rpe', 'then'].includes(m.t))) return;
  const numbers = has('num', 'reps', 'kg', 'pair', 'by', 'byKg', 'rpe'), last = f.done.at(-1), fresh = last ? c.now - last.done.at : Infinity;
  // what was talked about last is a food or a weight: "undo that" and "make it 9" are about that
  const newest = c.e.actions().filter((a) => !a.undoes && !a.undoneBy && a.source !== 'system' && a.changes.some((x) => ['set', 'food', 'water', 'bodyweight', 'activity', 'healthDay'].includes(String((x.after ?? x.before)?.kind)))).sort((a, b) => b.at - a.at)[0];
  const aboutSets = !newest || newest.changes.some((x) => (x.after ?? x.before)?.kind === 'set'), named = /(?<!\p{L})(?:sets?|sæt|reps?|gentagelser?|sæt(?:tet|tene))(?!\p{L})/iu.test(text);
  if (!aboutSets && !named && !has('last', 'nth', 'lift', 'middle', 'kg', 'pair', 'warm') && has('del', 'no', 'mend', 'was')) return;

  const taken = marks.findIndex((m) => m.t === 'del' || m.t === 'gone');
  if (taken >= 0) return takeAway(c, f, marks, taken, { aboutSets, named, odd: odd.length });
  // a warm-up, and not the set it was logged as
  if (has('warm') && !numbers) {
    if (!last || !has('that', 'was', 'last', 'no', 'mend', 'nth')) return;
    const at = pointed(c, f, marks) ?? [last];
    return at[0].type === 'warmup' ? undefined : fix(c, at.map((s) => ({ id: s.id, rev: s.rev, warm: true })));
  }
  const which1 = has('last', 'nth', 'middle', 'heavy', 'light', 'both') || (has('lift') && has('mend', 'was')) ? pointed(c, f, marks) : undefined;
  const newOne = has('again', 'work') || first === 'log' || first === 'plan' || (first === 'both' && !which1);
  // "fix the last one to 9 and then log this one as 7"
  const then = marks.findIndex((m, i) => i > 0 && (m.t === 'log' || m.t === 'again') && marks.slice(0, i).some((x) => 'v' in x || x.t === 'by' || x.t === 'pair') && marks.slice(i).some((x) => 'v' in x || x.t === 'here' || x.t === 'by' || x.t === 'pair') && marks.slice(0, i).some((x) => ['last', 'nth', 'mend'].includes(x.t)));
  if (then > 0 && last && (marks.slice(0, then).some((m) => m.t === 'then') || marks.slice(then).some((m) => m.t === 'here' || m.t === 'again') || JUST_DID.test(said))) {
    const at = pointed(c, f, marks.slice(0, then)) ?? [last], after = marks.slice(then), a = mendSet(c, f, marks.slice(0, then), at);
    // "and the one I just did was six": the newest one, when that isn't the one he has just spoken of
    const b = JUST_DID.test(said) && !at.includes(last) && fresh < 90_000 ? mendSet(c, f, after.filter((m) => m.t !== 'log'), [last]) : newSets(c, f, after, odd.length, text);
    return a?.actions.length && b?.actions.length && [...a.actions, ...b.actions].every((x) => x.how === 'do') ? say(c, 'Both done.', 'Begge dele er klaret.', [...a.actions, ...b.actions]) : a;
  }
  const mends = !!last && !(newOne && !which1 && !(has('work') && first === 'no' && last.type === 'working' && fresh < 90_000)) && (!!which1 || (stood && first !== 'log' && !has('nth')) || first === 'no' || first === 'mend' || first === 'was' && (has('no') || has('by', 'byKg')) || (has('no') && first !== 'num' && first !== 'pair' && first !== 'reps' && first !== 'kg' && marks.findIndex((m) => m.t === 'no') < marks.findIndex((m) => 'v' in m || m.t === 'by' || m.t === 'byKg' || m.t === 'pair')) || (fresh < (/(?<!\p{L})(?:on that one|på den der|i det sæt)(?!\p{L})/iu.test(text) ? 150_000 : 40_000) && !has('pair', 'log') && has('by', 'num', 'reps') && /(?<!\p{L})(?:only|kun|just|short|failed|extra|ekstra|more|less|fewer)(?!\p{L})/iu.test(text)));
  // "the last one was heavier", and by how much?
  if (last && c.noKey && has('last') && /(?<!\p{L})(?:heavier|lighter|tungere|lettere)(?!\p{L})/iu.test(text) && !numbers) return say(c, `What was the weight? It says ${showing(c, f, last, 'en')} now.`, `Hvad var vægten? Der står ${showing(c, f, last, 'da')} nu.`);
  const onlyHard = marks.some((m) => m.t === 'rpe') && !has('num', 'reps', 'kg', 'pair', 'by', 'byKg', 'plan', 'again') && !!last && (has('last') || (has('was') && fresh < 240_000));
  if (onlyHard) return mendSet(c, f, marks, [last]);
  // "no wait, only two bench": sets, not reps
  const fewer = has('no') && marks.length <= 5 ? marks.find((m) => m.t === 'num' || m.t === 'sets') : undefined, on = marks.find((m) => m.t === 'lift'), howMany = fewer?.t === 'num' ? fewer.v : fewer?.t === 'sets' ? fewer.n : 0;
  if (howMany && on?.t === 'lift' && marks.every((m) => ['no', 'lift', 'num', 'sets', 'was', 'log'].includes(m.t))) { const mine = f.done.filter((s) => f.liftOf(s) === on.id && s.type === 'working'); if (howMany <= 3 && mine.length > howMany) return fix(c, mine.slice(howMany).map((s) => ({ id: s.id, rev: s.rev, drop: true }))); }
  if (mends) {
    if (!aboutSets && !which1 && !named) return;
    return numbers ? mendSet(c, f, marks, which1 ?? [last]) : (which1 || named) && has('mend', 'was') && c.noKey ? say(c, 'What was it? Say the kilos and the reps, like “85 kg for 8”.', 'Hvad var det? Sig kilo og gentagelser, f.eks. “85 kg for 8”.') : undefined;
  }
  if (which1 && !has('log', 'plan')) return;
  // "bench done, all three as planned, squat first one done too": each lift by itself
  const lifts = marks.flatMap((m, i) => (m.t === 'lift' ? [i] : []));
  if (new Set(lifts.map((i) => (marks[i] as { id: string }).id)).size > 1) {
    const made = lifts.map((i, k) => newSets(c, f, marks.slice(k ? i : 0, lifts[k + 1]), odd.length, text, true));
    return made.every((m) => m?.actions.length && m.actions.every((a) => a.how === 'do')) ? say(c, 'Sets saved.', 'Sættene er gemt.', made.flatMap((m) => m!.actions)) : undefined;
  }
  return newSets(c, f, marks, odd.length, text);
}

/** Something in the talk says which set, lift or weight comes now. */
export function setInTalk(c: LocalContext): boolean {
  const f = floor(c.e.allRecords(), c.now), before = c.talk.convo.at(-1), kg = f?.next?.kg;
  return !!f && ((before?.role === 'coach' && asksWhichSet(before.text)) || !!nextLift(c, f) || !!spokenOf(c, f, (v) => !kg || Math.abs(v - kg) <= 0.4 * kg));
}

/** The lift he said he goes on with (meant-workout.ts), until a set is logged. */
function nextLift(c: LocalContext, f: Floor): string | undefined {
  const said = [...c.talk.convo].reverse().slice(0, 4).find((t) => t.role === 'coach')?.text, m = said && /^(?:Okay|Yes|Ja), (.+?) is next\.|^(?:Okay|Ja), (.+?) er næste\./u.exec(said), what = m?.[1] ?? m?.[2];
  const id = what && f.groups.map((g) => g.slot.exerciseId).find((x) => (['en', 'da'] as const).some((l) => what.startsWith(exerciseName(exerciseInfo(x, c.e.allRecords()), l))));
  return id && id !== f.next?.x.id ? id : undefined;
}

/** "I think next set I'm gonna go 85", then "got it for six": the weight he spoke of, until a set is logged. */
function spokenOf(c: LocalContext, f: Floor, near: (v: number) => boolean): number | undefined {
  for (const t of [...c.talk.convo].reverse().slice(0, 6)) {
    if (t.role === 'coach') { if (/(?:saved|gemt|Fixed|Rettet|Deleted|Slettet)\.|(?:logged|logget)/iu.test(t.text)) return; continue; }
    const kg = /(?<!\p{L})(?:gonna|going to|will|ill|i['’]ll|want to|try|next|vil|tager|prøver|næste)(?!\p{L})/iu.test(t.text) ? read(plain(t.text, f.next?.kg ? [f.next.kg] : []), () => undefined).marks.flatMap((m) => (m.t === 'kg' || m.t === 'num' ? [m.v] : [])) : [];
    if (kg.length === 1 && near(kg[0])) return kg[0];
  }
}

/** The set, or sets, that go again. */
function takeAway(c: LocalContext, f: Floor, marks: Mark[], at: number, o: { aboutSets: boolean; named: boolean; odd: number }): ModelReply | undefined {
  const last = f.done.at(-1), has = (t: Mark['t']) => marks.some((m) => m.t === t), rest = marks.slice(at + 1), told = rest.some((m) => 'v' in m || m.t === 'pair' || m.t === 'by' || m.t === 'byKg');
  const keep = marks.findIndex((m, i) => i > at && m.t === 'no');
  if (o.odd > 1 && !o.named) return;
  // "undo that. no wait, keep it"
  if (keep > 0 && !told) return;
  const two = rest.find((m) => m.t === 'num' && m.v <= 4) ?? marks.find((m) => m.t === 'sets');
  if (!last) return o.named && c.noKey ? say(c, 'No set is logged yet in this workout.', 'Der er ikke logget nogen sæt i træningen endnu.') : undefined;
  if (told && !two) {
    // "undo that, it was 70 for 10": the same set with the right numbers
    if (!o.aboutSets && !o.named) return;
    const heavy = rest.filter((m) => m.t === 'num' || m.t === 'kg' || m.t === 'reps' || m.t === 'pair');
    // "delete the 85": that is which one it is
    if (heavy.length === 1 && !rest.some((m) => m.t === 'was' || m.t === 'then' || m.t === 'no' || m.t === 'log')) {
      const m = heavy[0], fits = f.done.filter((s) => (m.t === 'pair' ? s.done.kg === m.kg && s.done.reps === m.reps : 'v' in m && (s.done.kg === m.v || (m.t !== 'kg' && s.done.reps === m.v))));
      return fits.length === 1 ? fix(c, [{ id: fits[0].id, rev: fits[0].rev, drop: true }]) : fits.length > 1 ? (new Set(fits.map((s) => `${s.done.kg} ${s.done.reps}`)).size > 1 ? which(c, f, fits, true) : fix(c, [{ id: fits.at(-1)!.id, rev: fits.at(-1)!.rev, drop: true }])) : undefined;
    }
    return mendSet(c, f, rest, [last]);
  }
  const drop = (sets: Done[]) => fix(c, sets.map((s) => ({ id: s.id, rev: s.rev, drop: true })));
  if (two && 'v' in two && has('last')) return f.done.length >= two.v ? drop(f.done.slice(-two.v)) : undefined;
  if (has('old')) {
    // his last one, or an earlier one? With more than one to choose from it is asked, and the sets are named
    const different = new Set(f.done.map((s) => `${f.liftOf(s)} ${s.done.kg} ${s.done.reps}`)).size > 1;
    return different ? which(c, f, f.done, true) : drop([last]);
  }
  const wanted = pointed(c, f, marks);
  if (wanted) return drop(wanted);
  if (has('nth') || has('middle') || has('heavy') || has('light')) return f.done.length > 1 ? which(c, f, f.done, true) : undefined;
  if (has('lift')) { const m = marks.find((x) => x.t === 'lift')!, mine = f.done.filter((s) => m.t === 'lift' && f.liftOf(s) === m.id); return !mine.length ? undefined : mine.length === 1 || o.named ? drop([mine.at(-1)!]) : which(c, f, mine, true); }
  if (!o.aboutSets && !o.named) return;
  // "scratch that", "take it off": what was changed last, as "undo" does. A set by its name is that set
  if (!o.named && !has('gone')) return localUndo(c, 'undo') ?? localSetReply(c.e.allRecords(), c.talk, 'undo', c.now, c.lang === 'da');
  return drop([last]);
}

/** Numbers that put a set right that is logged already. */
function mendSet(c: LocalContext, f: Floor, marks: Mark[], sets: Done[]): ModelReply | undefined {
  const s = sets[0], x = exerciseInfo(f.liftOf(s), c.e.allRecords()), free = x.logType === 'bodyweightReps';
  const only = marks.filter((m) => m.t !== 'nth' && m.t !== 'then'), rows = rowsOf(only.map((m) => (m.t === 'warm' ? { t: 'was' as const } : m)), { kg: s.done.kg, reps: s.done.reps }, (v) => !!s.done.kg && Math.abs(v - s.done.kg) <= 0.4 * s.done.kg, free);
  if (rows?.length !== 1) return;
  const r = rows[0], pounds = r.lb ?? (r.kg !== undefined && !!s.done.entered && Math.abs(r.kg - s.done.entered.value) < 0.3 * s.done.entered.value);
  if (r.kg === undefined && r.reps === undefined && r.rpe === undefined) return;
  if ((r.reps !== undefined && (r.reps < 1 || r.reps > 200 || !Number.isInteger(r.reps))) || (r.kg !== undefined && (r.kg < 0 || (!r.kg && !free) || r.kg > 600))) return;
  const change = { ...(r.kg !== undefined ? { kg: pounds ? round(r.kg * POUND) : r.kg, ...(pounds ? { lb: r.kg } : {}) } : {}), ...(r.reps !== undefined ? { reps: r.reps } : {}), ...(r.rpe !== undefined ? { rpe: r.rpe } : {}), ...(marks.some((m) => m.t === 'warm') ? { warm: true as const } : {}) };
  if (sets.every((y) => (change.kg === undefined || (y.done.kg === change.kg && !y.done.entered === !pounds)) && (change.reps === undefined || y.done.reps === change.reps) && (change.rpe === undefined || y.done.rpe === change.rpe) && !change.warm)) return say(c, `That one is ${showing(c, f, s, 'en')} already.`, `Det står allerede til ${showing(c, f, s, 'da')}.`);
  // a slip of a digit is asked about, and nothing is changed
  if (r.kg && s.done.kg && !pounds && (r.kg > 2 * s.done.kg || r.kg < 0.3 * s.done.kg)) return { ...say(c, `${showing(c, f, s, 'en')} to ${r.kg} kg?`, `${showing(c, f, s, 'da')} til ${r.kg} kg?`), actions: [{ how: 'offer', name: 'fix_sets', sets: sets.map((y) => ({ id: y.id, rev: y.rev, ...change })) }] };
  return fix(c, sets.map((y) => ({ id: y.id, rev: y.rev, ...change })));
}

/** One set, or several, that he has just done. */
function newSets(c: LocalContext, f: Floor, marks: Mark[], odd: number, text: string, rows1 = false): ModelReply | undefined {
  const records = c.e.allRecords(), has = (...t: Mark['t'][]) => marks.some((m) => t.includes(m.t)), numbers = has('num', 'reps', 'kg', 'pair', 'by', 'byKg'), last = f.done.at(-1), da = c.lang === 'da';
  const at = marks.find((m) => m.t === 'lift'), named = at?.t === 'lift' ? at.id : undefined;
  // "same again" is about the lift he just did; everything else about the set in front of him
  const just = has('again') && last?.type === 'working' ? f.liftOf(last) : undefined, group = (id?: string) => f.groups.find((g) => g.slot.exerciseId === id);
  const open = (id?: string) => group(id)?.sets.filter((s) => !s.done && !s.skipped && !s.trimmed && s.type === 'working') ?? [];
  // "now I did the third": the lift whose third set is still to come
  const nth = marks.find((m) => m.t === 'nth'), third = nth?.t === 'nth' && !named ? [group(f.next?.x.id), ...f.groups.filter((g) => g.sets.some((s) => s.done))].find((g) => g?.sets.some((s) => !s.done && !s.skipped && s.type === 'working' && shownNumber(records, s) === nth.n))?.slot.exerciseId : undefined;
  const lift = named ?? third ?? (just && open(just).length ? just : f.next?.x.id);
  if (!lift) return;
  const x = exerciseInfo(lift, records), free = x.logType === 'bodyweightReps', left = open(lift);
  if (!['weightReps', 'bodyweightReps', 'assisted'].includes(x.logType)) return;
  const set = left[0], plan = set ? nextUp(records, f.session, { slot: group(lift)!.slot, set }) : undefined, mine = f.done.filter((s) => f.liftOf(s) === lift && s.type === 'working').at(-1)?.done;
  const base = has('again') && mine ? { kg: mine.kg, reps: mine.reps } : plan ? { kg: plan.kg, reps: plan.reps } : { kg: mine?.kg, reps: mine?.reps };
  const close = (v: number) => [base.kg, mine?.kg, plan?.kg].some((k) => !!k && Math.abs(v - k) <= 0.4 * k), spoken = has('kg', 'pair', 'byKg', 'plan') || free || !base.kg ? undefined : spokenOf(c, f, close);
  if (spoken) base.kg = spoken;
  const rows = rowsOf(marks, base, close, free), count = marks.find((m) => m.t === 'sets'), n = count?.t === 'sets' ? count.n : has('both') ? 2 : 1;
  if (!rows) return;
  // a warm-up has numbers of its own, and stands before the sets
  if (rows.some((r) => r.warm)) { const r = rows[0]; return rows.length === 1 && r.kg && r.reps ? say(c, 'Warm-up saved.', 'Opvarmningen er gemt.', [{ how: 'do', name: 'log_sets', exercise: `${lift} warm-up`, sets: 1, reps: r.reps, kg: r.lb ? round(r.kg * POUND) : r.kg, day: c.today }]) : undefined; }
  if (!numbers) {
    // "log that": as it stands on the screen. It takes a word that says so, and nothing that isn't understood
    if (odd > (has('sets') ? 3 : 1) || !has('log', 'plan', 'again', 'both') || (has('mend') && !has('sets', 'plan'))) return;
    // and something was different about it: what?
    if (!has('sets') && /(?<!\p{L})(?:different|anderledes|except|undtagen|but|men)(?!\p{L})/iu.test(text)) return !c.noKey ? undefined : say(c, `What was different? It stands as ${inWords({ kg: base.kg, reps: base.reps ?? 0 } as SetDone, 'en', free)}. Say the kilos or the reps.`, `Hvad var anderledes? Der står ${inWords({ kg: base.kg, reps: base.reps ?? 0 } as SetDone, 'da', free)}. Sig kilo eller gentagelser.`);
  } else if (odd > 2 || (odd && !has('log', 'again', 'pair', 'reps', 'by', 'byKg', 'here'))) return;
  const full = rows.map((r) => ({ ...r, kg: r.kg ?? base.kg, reps: r.reps ?? base.reps }));
  if (full.some((r) => !r.reps || r.reps < 1 || !Number.isInteger(r.reps) || (r.kg === undefined && !free))) return;
  const all = full.length === 1 ? Array<(typeof full)[0]>(n).fill(full[0]) : full;
  if (n > 1 && full.length > 1 && full.length !== n) return;
  if (all.length > 1 || rows1) return all.length > 6 ? undefined : say(c, 'Sets saved.', 'Sættene er gemt.', all.map((r) => ({ how: 'do', name: 'log_sets', exercise: lift, sets: 1, reps: r.reps!, kg: r.lb ? round(r.kg! * POUND) : r.kg ?? 0, day: c.today })));
  const r = all[0], words = `${r.kg ? `${r.kg} ${r.lb ? 'lb' : 'kg'} for ` : ''}${r.reps} reps${r.rpe ? ` rpe ${r.rpe}` : ''}`;
  if (!left.length) return say(c, `Every ${exerciseName(x, 'en')} set is done. Shall I log one more, ${inWords({ kg: r.kg, reps: r.reps! }, 'en', free)}?`, `Alle sæt i ${exerciseName(x, 'da')} er taget. Skal jeg logge et mere, ${inWords({ kg: r.kg, reps: r.reps! }, 'da', free)}?`, [{ how: 'offer', name: 'log_sets', exercise: lift, sets: 1, reps: r.reps!, kg: r.lb ? round(r.kg! * POUND) : r.kg ?? 0, day: c.today }]);
  return localSetReply(records, c.talk, words, c.now, da, lift);
}
