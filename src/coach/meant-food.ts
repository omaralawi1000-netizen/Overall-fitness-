/**
 * Food and drink in the words people really use: "log the same food as yesterday from lunch", "you know what, undo that, just log
 * a banana", "yesterday's breakfast but no oats", "that was yesterday, put it there" (Omar, 29 Dec: "as natural as possible, like
 * talking"). His examples are only examples, so a line is cut into small wishes (take that out, this instead, half of it, for
 * lunch) and each one is done to what is in front of him: what was just logged, what he names, or a meal of another day.
 *
 * Everything clear in one line happens at once, together, with one Undo. A line with a piece nobody here understands is left to
 * the readers after this one. New foods are always read by the same reader as any other food line (local-log.ts).
 */
import type { Activity, AnyRecord, Bodyweight, FoodLog, Water } from '../engine/model';
import { fold, longhand, mergeDecimals, mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';
import { addDays, diffDays } from '../engine/time';
import { loggedName } from '../food/library';
import type { ModelReply } from './coach';
import { planStamp, planSteps } from './change-plan';
import { justLogged } from './corrections';
import { loggedAlready } from './in-app-food';
import { localLog, localUndo, say, type LocalContext } from './local-log';
import { forgot } from './changed-mind';
import { onlyTalk } from './meant-sets';
import { daysIn } from './plan-words';

type Entry = FoodLog | Water | Bodyweight | Activity;
type Act = ModelReply['actions'][number];
type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
const L = '(?<![\\p{L}\\p{N}@])', R = '(?![\\p{L}\\p{N}@])';
export const re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);

// ── the line, without what a mouth puts around it ───────

const AROUND = re('u+m+|u+h+m*|e+r+m*|hm+|ø+h+m*|lol|(?:ha){2,}|(?:he){2,}|you know what|ved du hvad|ok|okay|okey|yeah|yep|ja|jo|well|please|venligst|actually|faktisk|altså|egentlig|just|bare|lige|maybe|måske|cool|nice|perfect|fint|oh|ah|åh|oops|ups|hov|in the end|til sidst|dont ask|for me|for mig|(?:can|could|would|will|kan|gider|vil) (?:you|du)|tak|thanks|haps|bro|mate|coach|then|so far|dont judge|so|like(?! (?:yesterday|last|on |i did))|right(?= )|honestly|basically|exactly|præcis|jeg glemte(?: at)?(?: skrive)?|i forgot(?: to (?:say|log|add|write))?', 'giu');
/** when it was, a while back: the time isn't kept */
const AGO = re('(?:like |about |around |for )?(?:an?|half an|a couple of|a few|en|et|et par|en halv|\\d+) (?:hours?|minutes?|mins?|timer?|minutter|kvarter) (?:ago|siden)|(?:just|right) now|lige nu|a moment ago', 'giu');
/** "150 g of skier": what the phone makes of skyr */
/** "coffee no sugar" is a coffee */
const PLAIN = /(?<=(?:coffee|tea|kaffe|te))\s*,?\s+(?:with no|without|no|uden)(?: any)? (?:sugar|milk|sukker|mælk)(?: (?:and|or|og|eller) (?:sugar|milk|sukker|mælk))?(?!\p{L})/giu;
export const skyr = (t: string) => t.replace(PLAIN, '').replace(re('skiers?|sky are|skyers?|skir|skeer|skyre', 'giu'), 'skyr')
  // an open sandwich is its bread and what lies on it
  .replace(re('rugbrødsmad(?:der)? med', 'giu'), 'skive rugbrød og');
/** Misheard by the phone. */
const heard = (t: string) => skyr(t).replace(re('un do|on do|undue', 'giu'), 'undo').replace(re('banan+as?', 'giu'), (w) => (w === 'banan' ? w : w.endsWith('s') ? 'bananas' : 'banana'));
export function tidy(text: string): string {
  const t = heard(longhand(text.normalize('NFKC').toLowerCase().replace(/['’`]/gu, '')).replace(/(\d),(\d)/gu, '$1.$2').replace(/[!?;:()"“”…]|\.(?!\d)|,/gu, ' , ').replace(/(\d)(g|ml|cl|dl|kg|l)(?!\p{L})/gu, '$1 $2').replace(/\s+/gu, ' '));
  return mergeDecimals(mergeNumberWords(t.trim().split(' ')).join(' ')).replace(re('two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|tre|fem|seks|syv|otte|ni|ti|tyve|tredive|fyrre|halvtreds|tres|halvfjerds|firs|halvfems|hundrede', 'gu'), (w) => String(NUMBER_WORDS[w])).replace(re('to(?= (?:stk|styk|skive|æg|glas|dåse|flaske|kop|portion|af (?:dem|de)|banan|æble))', 'gu'), '2').replace(AGO, ' ').replace(AROUND, ' ').replace(/\s+/gu, ' ').replace(/(?: ,)+(?= ,|$)|^[ ,]+/gu, '').trim();
}
/** "I had shoes on, just delete it, I'll do it tomorrow" */
const ORDER = /(?<!\p{L})(?:just|please|lige|bare|so) (?:delete|undo|remove|slet|fortryd|fjern) (?:it|that|den|det)(?!\p{L})/iu;
/** the same rule as for sets, where "yesterday" is a plan or a memory: here it is where the food comes from */
export const foodNotNow = (text: string) => !(ORDER.test(text) && !/\?/u.test(text)) && onlyTalk(text.replace(/^(\W*(?:(?:ok|okay|so|can you|just|um|yeah)[\s,]+)*)do (?=(?:the |my )?(?:same|yesterday|last night|an? |\d))/iu, '$1log ').replace(/(?<!\p{L})(?:yesterday(?:['’]?s)?|last (?:night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:['’]?s)?|i går|igår|i aftes)(?!\p{L})/giu, ' ').replace(/(?<!\p{L})(?:(?:i |jeg )?(?:gave|shared|gav|delte) (?:it|that|them|den|det|dem) (?:to|with|til|med)?(?: (?:my|min|mit))? ?\p{L}+|(?:he|she|they|han|hun) (?:says?|said|siger|sagde)|(?:my|min|mit) \p{L}+ (?:made|lavede|cooked))(?!\p{L})/giu, ' ').replace(/(?<!\p{L})(?:my|min|mit) (?:kid|son|daughter|dog|brother|sister|girlfriend|boyfriend|wife|husband|søn|datter|bror|søster|kæreste|kone|mand|hund|barn)s? (?:did|ate|had|took|spiste|fik|tog|gjorde)(?: (?:it|den|det|that))?(?=[\s.!]*$|[.,])/giu, ' '));

const MEALS: [Meal, string][] = [['breakfast', 'breakfasts?|brekkie|morgenmad(?:en)?'], ['lunch', 'lunch(?:es)?|frokost(?:en)?'], ['dinner', 'dinners?|supper|aftensmad(?:en)?|aftensmaden'], ['snack', 'snacks?|mellemmåltid(?:et)?']];
export const MEAL = MEALS.map(([, w]) => w).join('|');
const mealOf = (w: string) => MEALS.find(([, x]) => re(x).test(w))?.[0];
const NIGHT = 'last nights?|i aftes|aftes';
export const DAY = `yesterdays?|i går|i gårs|gårsdagens|${NIGHT}|(?:on |from |last |fra |i |sidste )(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)s?|this mornings?|i morges|(?:the )?day before yesterday|i forgårs`;
function dayOf(t: string, today: string): string | undefined {
  const m = re(DAY).exec(t)?.[0];
  if (!m) return;
  if (/morning|morges/u.test(m)) return today;
  if (/before|forgårs/u.test(m)) return addDays(today, -2);
  if (/yesterday|går|night|aftes/u.test(m)) return addDays(today, -1);
  const d = daysIn(m.replace(/(day|dag)s$/u, '$1'), today, true)?.[0];
  return d === today ? addDays(today, -7) : d;
}

const live = (records: AnyRecord[]) => records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
const like = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)) && (Math.min(a.length, b.length) > 4 || Math.abs(a.length - b.length) <= 4)) || (a.length > 4 && b.length > 4 && a.slice(0, -1) === b.slice(0, -1));
/** the words a food goes by: what stands before the first comma of its names */
const namesOf = (f: FoodLog) => [...new Set([f.name, loggedName(f), loggedName(f, 'da')].flatMap((x) => fold(x.split(',')[0]).split(' ')).concat(fold(f.brand ?? '').split(' ')).filter((w) => w.length > 2 && !/^\d/u.test(w) && !['with', 'med', 'and', 'the', 'raw', 'rå', 'cooked', 'white', 'whole'].includes(w)))];
const COFFEE = /latte|cappuccino|espresso|cortado|americano|flat white|macchiato|caff?è|kaffe|coffee/iu;
const isCalled = (f: FoodLog, word: string) => { const w = fold(word); return w.length > 2 && (namesOf(f).some((x) => like(x, w)) || (/^(?:coffee|kaffen?)$/u.test(w) && COFFEE.test(f.name))); };

/** a food of the last two days, by one word of its name */
export const hadLately = (c: LocalContext, word: string) => live(c.e.allRecords()).some((f) => !!f.day && diffDays(c.today, f.day) <= 2 && isCalled(f, word));

// ── new foods, read like any other food line ────────────

const SMALL = '(?:a|an|1|en|et|one|half an?|en halv|et halvt|some|a few|a couple(?: of)?|lidt|noget|to)';
const said = (words: string) => new RegExp(`\\d|^(?:${SMALL}|little|bit)(?!\\p{L})`, 'iu').test(words.trim());
/** "toast, 2 slices", "oats 50 g": the amount goes first */
const turnedRound = (piece: string) => piece.trim().replace(new RegExp(`^(\\p{L}[\\p{L} ]*?) ?,? ((?:\\d+(?:\\.\\d+)?|a|an|en|et|half an?) ?(?:g|gram|grams|ml|cl|dl|l|slices?|pieces?|handfuls?|tablespoons?|teaspoons?|tbsp|tsp|spoons?|cups?|glass(?:es)?|scoops?|skiver?|stykker?|stk|håndfuld|håndfulde|spsk|tsk|spiseske(?:er)?|teske(?:er)?|glas|dl))$`, 'iu'), '$2 $1');
interface Foods { acts: Act[]; ask?: ModelReply }
export function readFoods(c: LocalContext, words: string, to: { meal?: Meal; day?: string }): Foods | undefined {
  // read by itself: what the talk was about doesn't change what a banana is
  const alone: LocalContext = { ...c, talk: { ...c.talk, pending: [], lastDid: [], convo: [], openPick: undefined, openPortion: undefined, lastActions: undefined, met: undefined } as unknown as LocalContext['talk'] };
  const pieces = words.split(/ , | and | og | plus /u).map(turnedRound), forms = [...new Set([words, turnedRound(words), pieces.join(', '), words.replace(/ ,/gu, '')].map((x) => x.replace(/ ,/gu, ',').trim()))];
  const put = (a: Act): Act => (a.name === 'log_foods' || a.name === 'log_food' ? { ...a, ...(to.meal && !a.meal ? { meal: to.meal } : {}), ...(to.day ? { day: to.day } : {}) } : a.name === 'log_water' && to.day ? { ...a, day: to.day } : a);
  let first: ModelReply | undefined;
  for (const f of forms) {
    const r = localLog(alone, `log ${f}`);
    if (r?.actions.length && r.actions.every((a) => a.how === 'do') && (!r.pick || r.pick.guess)) return { acts: r.actions.map(put), ...(r.pick ? { ask: { ...r, actions: [] } } : {}) };
    first ??= r;
  }
  if (!first || !c.noKey || !(first.pick || first.actions.length)) return;
  return { acts: [], ask: { ...first, actions: first.actions.map(put), ...(first.pick ? { pick: { ...first.pick, actions: first.pick.actions.map(put), ...(to.meal ? { meal: to.meal } : {}), ...(to.day ? { day: to.day } : {}) } } : {}) } };
}
/** nothing has to be asked: at most a size is told that he never said */
export const isClear = (f: Foods) => !f.ask || !!f.ask.pick?.guess;
/** All of it in one answer: what is done now, and the question about the food that needs one. */
export function together(c: LocalContext, en: string, da: string, acts: Act[], foods?: Foods): ModelReply {
  const q = foods?.ask;
  if (!q) return say(c, en, da, [...acts, ...(foods?.acts ?? [])]);
  return { ...q, say: q.pick?.guess ? q.say : `${c.lang === 'da' ? da : en} ${acts.length ? q.say.replace(/ ?(?:Nothing is logged yet|Der er ikke logget noget endnu)\./u, '') : q.say}`, actions: [...acts, ...(foods?.acts ?? []), ...q.actions] };
}

// ── another day's meal once more ────────────────────────

const SAME = 'same|samme|repeat|again|igen|copy|kopier|kopiér|gentag|usual|identical|leftovers?|resten|rester|like(?= (?:yesterday|last|on |i did))|ligesom|præcis som|once more|en gang til';
const NOT_COPY = re('undo|delete|remove|cancel|scrap|move|flyt|slet|fjern|fortryd|fix|change it|ret|wrong|forkert');
/** what stands around a meal and says nothing about it */
const EMPTY = new Set(('har havde jo same samme repeat again igen copy kopier kopiér gentag usual identical leftover leftovers resten rester rest like ligesom once more food foods maden mad meal måltid thing things stuff ting everything all alt i jeg im we vi ate had have having eat eating eaten spiste spist spiser fik fået får it its was is were var er blev as som than '
  + 'today dag log logge put stick add tilføj læg give make do did in into on down ind ned på over from fra to til for the my min mit mine that this those det den de dem denne with med only kun otherwise ellers normal but men and og tag skriv me so of af bigger smaller better større mindre portion portions portioner amount also også too as well both begge plus deres heller ate finish finished off up same one ones another there der '
  + 'yesterday yesterdays går gårs last night nights aftes time samme slags thats which hvad what whatever were kind be some except undtagen sure want way let lets go going get gimme').split(' '));
const trim = (words: string) => { const w = words.replace(/ ,/gu, ' ').trim().split(/\s+/u); while (w.length && EMPTY.has(w[0])) w.shift(); while (w.length && EMPTY.has(w.at(-1)!)) w.pop(); return w.join(' '); };

/** the question when he says no meal: its lines are buttons (words.ts choicesIn), and the answer is read here */
const WHICH: [string, string] = ['Which meal from yesterday?', 'Hvilket måltid fra i går?'];
export const asksWhichMeal = (text: string): boolean => WHICH.some((q) => text.startsWith(`${q}\n`));

function fromBefore(c: LocalContext, text: string): ModelReply | undefined {
  const last = c.talk.convo.at(-1), asked = last?.role === 'coach' && asksWhichMeal(last.text);
  let t = text;
  if (asked && t.split(' ').length <= 5) t = mealOf(t) ? `same ${t.replace(re('and|og', 'giu'), 'and')} yesterday` : /(?<!\p{L})(?:all|whole|every|hele|alt)/u.test(t) ? 'everything same as yesterday' : /\d/u.test(t) ? t : `${t} from yesterday`;
  // "repeat last night's dinner, no, repeat lunch": the last word counts, on the day said first
  const turn = /^(.+?)(?: ,)? (?:no|wait|nej|vent|sorry)(?: (?:no|wait|nej|vent|sorry|rather|hellere))*(?: ,)? (.+)$/u.exec(t);
  if (turn && re(MEAL).test(turn[2]) && re(SAME).test(turn[2]) && re(DAY).test(turn[1])) t = `${turn[2]}${re(DAY).test(turn[2]) ? '' : ' yesterday'}`;
  // with a key the Coach also closes the day
  if (NOT_COPY.test(t) || (!c.noKey && /that['’]?s (?:all|it|what)|det er alt|det var det/u.test(text.toLowerCase()))) return;
  const records = c.e.allRecords(), all = live(records), same = re(SAME).test(t), named0 = dayOf(t, c.today), everything = re('everything|all (?:the |my )?(?:food|meals)|all of|alt|hele dagen|the whole day|all i ate').test(t);
  const night = re(NIGHT).test(t), own = re(`(?:yesterdays?|last nights?|${NIGHT}|gårs|gårsdagens) (?:${MEAL}|[\\p{L}]+$)|(?:${MEAL}) (?:from |fra |over from |i had |jeg fik )*(?:${DAY})|(?:from|fra) (?:${DAY})|yesterdays|last nights`).test(t);
  const report = !same && re('was|were|var|blev').test(t);
  if (report || !(same || (named0 && (own || everything)))) return;

  // which meals the line names, and what for
  type Said = { meal: Meal; to: boolean };
  const meals: Said[] = [];
  let s = t.replace(re(`((?:as|som|for|to|til|into|from|fra) )?(?:the |my |min )?(${MEAL})`, 'giu'), (_, before: string | undefined, w: string) => { meals.push({ meal: mealOf(w)!, to: !!before && !/^(?:from|fra)/u.test(before) }); return ' # '; });
  s = s.replace(re(DAY, 'giu'), ' ').replace(/\s+/gu, ' ').trim();
  const morning = re('this mornings?|i morges').test(t), day0 = named0 ?? addDays(c.today, -1);
  const pool = (day: string) => all.filter((f) => f.day === day);
  let foods = pool(day0).filter((f) => !morning || f.meal === 'breakfast');
  // yesterday's is "my usual breakfast" only while there has been no other: with several that differ, one would be a guess
  if (!named0 && meals.length && /(?<!\p{L})(?:usual|sædvanlige?)(?!\p{L})/iu.test(t)) {
    const of = (day?: string) => all.filter((f) => f.day === day && f.meal === meals[0].meal).map((f) => f.foodRef ?? f.name.toLowerCase()).sort().join('|');
    if (all.some((f) => f.meal === meals[0].meal && f.day !== c.today && of(f.day) !== of(day0))) return;
  }
  // "chicken and rice again" without a day: the last meal that had them
  if (!named0 && !meals.length) {
    const words = trim(s.replace(re('but .*|men .*|without .*|uden .*', 'iu'), '')).split(/ (?:and|og|,|with|med) /u).filter(Boolean);
    const near = [...new Set(all.filter((f) => !!f.day && f.day <= c.today && diffDays(c.today, f.day) <= 14).sort((a, b) => b.at - a.at).map((f) => `${f.day} ${f.meal}`))];
    if (!words.length) return;
    const hit = near.find((k) => words.every((w) => w.split(' ').some((x) => all.some((f) => `${f.day} ${f.meal}` === k && isCalled(f, x)))));
    if (!hit) return;
    foods = all.filter((f) => `${f.day} ${f.meal}` === hit);
  }
  if (!foods.length) return;

  // the foods it names become @0, @1, so "no @1" and "half the @0" can be read whatever they are
  const src0 = meals.filter((m) => !m.to).map((m) => m.meal), inside = src0.length ? foods.filter((f) => src0.includes(f.meal as Meal)) : foods;
  const groups: FoodLog[][] = [];
  s = s.split(' ').map((w) => {
    const hits = inside.filter((f) => /^\p{L}{3,}$/u.test(w) && !EMPTY.has(w) && isCalled(f, w));
    if (!hits.length) return w;
    const at = groups.findIndex((g) => g.length === hits.length && g.every((x, i) => x === hits[i]));
    return `@${at >= 0 ? at : groups.push(hits) - 1}`;
  }).join(' ').replace(/(@\d+)(?: \1)+/gu, '$1');
  const F = '(?:(?:the|my|any|of|that|those|de|den|det|min|mine|noget|nogen|af|all) )*@(\\d+)', E2 = '(?![\\p{L}\\p{N}])', times = new Map<FoodLog, number>(), out = new Set<FoodLog>(), extra: string[] = [];
  let changed = false;
  const take = (body: string, f: (m: RegExpExecArray) => void) => { for (let m; (m = new RegExp(`(?<![\\p{L}\\p{N}@])(?:${body})${E2}`, 'iu').exec(s)); ) { f(m); changed = true; s = `${s.slice(0, m.index)} , ${s.slice(m.index + m[0].length)}`.replace(/\s+/gu, ' '); } };
  const each = (g: string, f: (x: FoodLog) => void) => groups[Number(g)].forEach(f), grams = (f: FoodLog) => f.grams ?? f.ml;
  s = s.replace(re('(?:the )?same amount(?: of it)?|samme mængde', 'giu'), ' ');
  const inPlace = (w: string, g: string) => { const f = groups[Number(g)][0], size = grams(f); out.add(f); extra.push(said(w) || !size ? w.trim() : `${size} ${f.grams ? 'g' : 'ml'} ${w.trim()}`); };
  take(`(?:swap|switch|change|replace|exchange|byt|skift)(?: out)? ${F}(?: ud| out)? (?:for|with|to|med|til) ([^,@#]+?)(?= ,| but | and | og | men |$)`, (m) => inPlace(m[2], m[1]));
  take(`(?:(?:but )?with |men med |med )?((?:\\p{L}+ ){0,2}\\p{L}+) (?:instead of|i stedet for) ${F}`, (m) => inPlace(trim(m[1]), m[2]));
  const NO = '(?:but |men )?(?:no|not|without|minus|skip|skipping|except(?: for)?|leave out|leaving out|left out|lose|hold|drop|cut|uden|ikke|undtagen|bortset fra|spring|udelad)';
  take(`${NO} ${F}(?: (?:and|or|og|eller) ${F})?(?: over)?`, (m) => [m[1], m[2]].forEach((g) => g && each(g, (f) => out.add(f))));
  const ATE = '(?:(?:i |jeg )?(?:only |kun )?(?:ate|had|have|spiste|fik|with|med|og|and) )?(?:only |kun )?(?:about )?';
  take(`${ATE}(?:det halve|half|halve|halvdelen|en halv|halv)(?: (?:of|af|as much|så meget|så mange))? ${F}|${F} (?:only )?(?:half|halvt)`, (m) => each(m[1] ?? m[2], (f) => times.set(f, 0.5)));
  take(`(?:double|twice|2x|2 times|dobbelt|2 portions|2 portioner)(?: (?:of|af|as much|så meget|så mange|op på))? ${F}`, (m) => each(m[1], (f) => times.set(f, 2)));
  const G = '(\\d+(?:\\.\\d+)?) ?(?:g|gram|grams|ml)?', MORE = '(?:more|extra|mere|ekstra|oveni)';
  take(`(?:with |med |plus )?${G} ${MORE} (?:of )?${F}|(?:with |med |plus )?${G} (?:of |af )?${F} ${MORE}`, (m) => { const v = Number(m[1] ?? m[3]); each(m[2] ?? m[4], (f) => { const g = grams(f); if (g) times.set(f, (g + v) / g); }); });
  take(`(?:with |med |but |men )?(?:only |kun )?${G} (?:of |af )?${F}|${F} ${G.replace('(?:g|gram|grams|ml)?', '(?:g|gram|grams|ml)')}`, (m) => { const v = Number(m[1] ?? m[4]); each(m[2] ?? m[3], (f) => { const g = v < 10 ? f.portion.amount : grams(f); if (g) times.set(f, v / g); }); });
  // what is said of the whole meal
  let whole = 1;
  take('(?:(?:i )?only |jeg |kun )?(?:ate |had |spiste )?(?:about )?(?:half|halvdelen|det halve|en halv portion)(?: (?:of|af|a portion))?', () => { whole = 0.5; });
  take('(?:double|twice|dobbelt|(\\d) (?:portions|portioner|times|x))(?: (?:of|af|portion|as much|så meget))?', (m) => { whole = Number(m[1] ?? 2); });
  // the foods named and not changed: only those, unless it is "the chicken thing"
  const kept = new Set<FoodLog>(), dish = new RegExp(`@\\d+ (?:thing|dish|meal|one|stuff|ret|retten)${E2}`, 'u').test(s);
  s = s.replace(/@(\d+)/gu, (_, g: string) => { each(g, (f) => kept.add(f)); return ' ; '; });

  const to = meals.find((m) => m.to)?.meal, src: Meal[] = src0.length ? src0 : kept.size ? [] : night && !everything ? ['dinner'] : meals.map((m) => m.meal);
  if (!src.length && !kept.size && !everything && !morning && named0 === undefined && !meals.length) return;
  if (!src.length && !kept.size && !everything && !morning && !changed) {
    const on = MEALS.map(([m]) => m).filter((m) => foods.some((f) => f.meal === m));
    if (!c.noKey) return;
    if (on.length > 1 && named0 === addDays(c.today, -1)) { const names: Record<Meal, [string, string]> = { breakfast: ['Breakfast', 'Morgenmad'], lunch: ['Lunch', 'Frokost'], dinner: ['Dinner', 'Aftensmad'], snack: ['Snack', 'Mellemmåltid'] };
      const list = (i: 0 | 1) => [...on.map((m) => names[m][i]), i ? 'Hele dagen' : 'The whole day'].map((x, k) => `${k + 1}. ${x}`).join('\n');
      return say(c, `${WHICH[0]}\n${list(0)}`, `${WHICH[1]}\n${list(1)}`); }
  }
  let from = src.length ? foods.filter((f) => src.includes(f.meal as Meal)) : foods;
  if (src.length && src.some((m) => !from.some((f) => f.meal === m))) return;
  const wanted = [...kept, ...times.keys()];
  if (!src.length && wanted.length && !everything) from = dish ? foods.filter((f) => wanted.some((k) => k.meal === f.meal)) : foods.filter((f) => wanted.includes(f));
  else if (src.length && kept.size && !dish && !changed) from = from.filter((f) => kept.has(f));
  const items = from.filter((f) => !out.has(f)).sort((a, b) => a.at - b.at).map((f) => ({ id: f.id, times: Math.round((times.get(f) ?? whole) * 1000) / 1000 }));
  // what is left has to be food of its own: "plus a banana", "and a can of coke zero with it"
  for (const p of s.replace(/#/gu, ' , ').split(/[,;]| plus /u)) { const w = trim(p); if (w && !/^(?:and|og|with|med|a|an|en|et|no|not|uden)$/u.test(w)) extra.push(w); }
  if (!items.length && !extra.length) return;
  const meal = to ?? (src.length === 1 ? src[0] : undefined), more = extra.length ? readFoods(c, extra.join(' , '), { meal: meal ?? (items.length ? (from[0].meal as Meal) : undefined) }) : undefined;
  if (extra.length && !more) return;
  const plain = !changed && !more, copy: Act[] = items.length ? [{ how: 'do', name: 'copy_foods', foods: items, ...(to ? { meal: to } : {}), day: c.today }] : [];
  if (plain && loggedAlready(records, from, c.today, to)) return say(c, 'That one is in your day already. Did you have it twice?', 'Den står der allerede i dag. Spiste du det to gange?', [{ ...copy[0], how: 'offer' }]);
  const yday = foods[0].day === addDays(c.today, -1);
  return plain && yday ? say(c, 'Same as yesterday.', 'Det samme som i går.', copy) : together(c, yday ? 'Like yesterday, with your change.' : 'Same again.', yday ? 'Som i går, med din ændring.' : 'Det samme igen.', copy, more);
}

// ── what was just logged, put right in everyday words ───

const PRON = '(?:(?:the |my |that |den |det |min )?(?:last|latest|sidste|seneste)(?: (?:ones?|thing|entry|food|ting))?|(?:all |alle )?(?:of )?(?:that|it|this|them|those|these|dem|den|det|de)(?: (?:one|der|her|ones|entry|food))?)';
const DEL = 'undo|cancel|scrap|delete|remove|erase|scratch|drop|lose|forget|get rid of|take (?:off|out|away|back)|bin|fortryd|slet|fjern|annuller|glem|smid(?: væk| ud)?|instead of|i stedet for';
const VERB = `undo|cancel|scrap|delete|remove|erase|scratch|get rid of|take|swap|switch|replace|move|add|log|put|stick|throw|chuck|give me|gimme|make|leave|keep|lose|im having|i had|instead of|it was|that was|i meant|do(?= an? )|fortryd|slet|fjern|tag|byt|flyt|skriv|tilføj|læg|giv|gør|behold|det var|jeg mente|sæt`;
const N = '(\\d+(?:\\.\\d+)?)', UNIT = '(g|gram|grams|grammes|ml|cl|dl|l|liters?|litres?)', HALF = '(?:about |cirka |ca )?(?:half|halvdelen|det halve)';

interface Size { by?: number; amount?: number; unit?: 'g' | 'ml' }
/** "300", "250 ml", "a litre", "half of it", "2 of those" */
function sizeIn(t: string): Size | undefined {
  const s = t.replace(re('(?:a |an |en |the |et )?(?:(?:huge|big|large|small|little|stor|lille|kæmpe) )+(?:plate|bowl|portion|glass|bottle|ones|one|tallerken|skål|glas)?(?: of)?|ones', 'giu'), ' ').replace(re('instead|i stedet|in total|altogether|i alt|of (?:it|that|them)|af (?:den|det)|to|til|only|kun|exactly|about|cirka', 'giu'), (w) => (/^(?:instead|i stedet|in total|altogether|i alt|only|kun|about|cirka|exactly|to|til|of (?:it|that)|af)/u.test(w) ? ' ' : w)).replace(/\s+/gu, ' ').trim();
  if (new RegExp(`^${HALF}(?: (?:the|a|of|af|den|det|bottle|glass|can|portion|pack|flasken?|glasset|dåsen))*$`, 'iu').test(s)) return { by: 0.5 };
  if (/^(?:en |et |a )?(?:kvart|quarter(?: of an?)?)(?: (?:liter|litre))?$/u.test(s)) return { amount: 250, unit: 'ml' };
  if (/^(?:(?:half(?: an?)?|en halv|0\.5)(?: (?:liter|litre)))$/u.test(s)) return { amount: 500, unit: 'ml' };
  if (/^(?:an?|en|1) (?:liter|litre|l)$/u.test(s)) return { amount: 1000, unit: 'ml' };
  const two = /^(\d) (?:of (?:those|them|these)|af (?:dem|de)|glasses|bottles|cans|glas|flasker|dåser)$/u.exec(s);
  if (two || /^to af dem$/u.test(s)) return { by: Number(two?.[1] ?? 2) };
  const m = new RegExp(`^${N}(?: ?${UNIT})?$`, 'iu').exec(s);
  if (!m) return;
  const u = m[2]?.toLowerCase(), v = Number(m[1]);
  return !u ? { amount: v } : u[0] === 'g' ? { amount: v, unit: 'g' } : { amount: v * (u === 'ml' ? 1 : u === 'cl' ? 10 : u === 'dl' ? 100 : 1000), unit: 'ml' };
}

/** What stands in front of him: what the last answer logged, else the newest change when that logged something. */
function inFront(c: LocalContext): Entry[] {
  const now = justLogged(c.e, c.talk.lastActions);
  if (now.length || c.talk.lastActions?.length) return now;
  const a = c.e.actions().filter((x) => !x.undoes && !x.undoneBy && x.source !== 'system').sort((x, y) => y.at - x.at)[0];
  return a && c.now - a.at < 3_600_000 && a.source === 'coach' ? justLogged(c.e, [a.id]) : [];
}
interface Plan { del: Map<string, Entry>; adds: { words: string; like?: Entry }[]; fixes: Map<string, { entry: Entry; size: Size }>; move?: { entries: Entry[]; meal?: Meal; day?: string }; keep: boolean; wrong: Entry[]; no: boolean; odd: boolean; acted: boolean; nothing?: true; pronoun: boolean }

function rightAfter(c: LocalContext, text: string, raw: string): ModelReply | undefined {
  // "I forgot the butter" is something new, never about what stands there
  if (forgot(raw)) return;
  const front = inFront(c), records = c.e.allRecords(), today = [...live(records).filter((f) => f.day === c.today), ...records.filter((r): r is Water => r.kind === 'water' && !r.deleted && r.day === c.today)].sort((a, b) => b.at - a.at);
  const p: Plan = { del: new Map(), adds: [], fixes: new Map(), keep: false, wrong: [], no: false, odd: false, acted: false, pronoun: false };
  const calls = (r: Entry, w: string) => !/^(?:ones?|things?|entry|entries|ting)$/u.test(w) && (r.kind === 'water' ? /^(?:water|vand|vandet)$/u.test(w) : r.kind === 'food' && isCalled(r, w));
  /** the entry the front of these words means, and what comes after it */
  const ref = (words: string): { entries: Entry[]; rest: string; pron?: true } | undefined => {
    const many = /^(?:the |my |de |mine )?(?:last|sidste) (\d|two|to|couple|three|tre)(?: (?:things|ones|ting|foods|entries))?(?= |$)|^(?:both|begge)(?: (?:of (?:them|those|these)|dele))?(?= |$)/u.exec(words);
    if (many) { const k = /^(?:three|tre|3)$/u.test(many[1] ?? '') ? 3 : /^\d$/u.test(many[1] ?? '') ? Number(many[1]) : 2, some = today.slice(0, k); return some.length === k ? { entries: some, rest: words.slice(many[0].length).trim() } : undefined; }
    const whole = /^(?:all (?:of )?(?:that|it|this|them|those)|(?:it|that|this) all|everything|dem alle(?: sammen)?|det hele|alt(?: det)?)(?: (?:(?:i|jeg) )?(?:(?:just|lige) )?(?:logged|said|added|wrote|loggede|skrev|sagde|har logget)(?: (?:just now|lige))?)?(?= |$)/u.exec(words), lately = whole && today.filter((e) => c.now - e.at < 1_800_000);
    if (whole && lately!.length) return { entries: lately!, rest: words.slice(whole[0].length).trim() };
    const pron = new RegExp(`^${PRON}(?= |$)`, 'iu').exec(words);
    if (pron && front.length > 1 && /last|sidste|latest|seneste/u.test(pron[0])) return { entries: [front.at(-1)!], rest: words.slice(pron[0].length).trim() };
    // "those were the big ones" about the same glass, twice
    if (pron && /^(?:those|these|them|dem|de)(?: |$)/u.test(pron[0]) && front.length === 1 && front[0].kind === 'water') { const ml = front[0].ml, some = today.filter((e): e is Water => e.kind === 'water' && e.ml === ml && c.now - e.at < 3_600_000); if (some.length > 1) return { entries: some, rest: words.slice(pron[0].length).trim(), pron: true }; }
    const w = words.split(' '); let i = 0; while (/^(?:the|my|that|den|det|min|mit|de|last|sidste)$/u.test(w[i] ?? '')) i++;
    for (const from of [front, today]) for (let k = Math.min(3, w.length - i); k > 0; k--) {
      const bits = w.slice(i, i + k), hits = from.filter((r) => bits.every((b) => calls(r, b)));
      if (hits.length && (from === front ? hits.length === 1 : new Set(hits.map((h) => (h.kind === 'food' ? h.name : h.kind))).size === 1)) return { entries: [hits[0]], rest: w.slice(i + k).join(' ') };
    }
    const on = dayOf(words, c.today);
    if (on && on !== c.today) { const there = live(records).filter((f) => f.day === on), left = words.replace(re(`(?:from |fra |on |i )?(?:${DAY})`, 'iu'), '').replace(/\s+/gu, ' ').trim().split(' '); let j = 0; while (/^(?:the|my|that|den|det)$/u.test(left[j] ?? '')) j++;
      const hits = there.filter((r) => left[j] && calls(r, left[j])); if (hits.length === 1) return { entries: hits, rest: left.slice(j + 1).join(' ') }; }
    if (!pron && !front.length) { const word = w[i] ?? '', hits = live(records).filter((f) => f.day === addDays(c.today, -1) && calls(f, word)); if (hits.length === 1 && /^(?:was|were|var)(?= )/u.test(w.slice(i + 1).join(' '))) return { entries: hits, rest: w.slice(i + 1).join(' ') }; }
    return pron && front.length ? { entries: front, rest: words.slice(pron[0].length).trim(), pron: true } : undefined;
  };
  const drop = (entries: Entry[]) => { entries.forEach((e) => p.del.set(e.id, e)); p.acted = true; };
  const where = (t: string): { meal?: Meal; day?: string } | undefined => {
    const day = dayOf(t, c.today) ?? (re('today|i dag').test(t) ? c.today : undefined), meal = mealOf(t), rest = t.replace(re(`${DAY}|${MEAL}|today|i dag|on|to|for|from|the|my|as|til|på|fra|som|i|log|with|in|morning|evening|afternoon|night|morges|morgen|aftes|formiddags|eftermiddags`, 'giu'), '').trim();
    return (day || meal) && !rest ? { ...(meal ? { meal } : {}), ...(day ? { day } : {}) } : undefined;
  };
  const resize = (entries: Entry[], size: Size): boolean => {
    const fit = entries.length === 1 ? entries : entries.filter((e) => size.unit !== undefined && (e.kind === 'water' || (e.kind === 'food' && !!e.ml)) === (size.unit === 'ml'));
    // "300" after 400 g of skyr and 60 g of oats is about the skyr
    if (fit.length !== 1 && size.amount && size.amount >= 15) { const near = entries.filter((e) => { const v = e.kind === 'water' ? e.ml : e.kind === 'food' ? e.grams ?? e.ml : undefined; return v && v / size.amount! <= 2 && size.amount! / v <= 2; }); fit.splice(0, fit.length, ...near); }
    if (entries.length > 1 && entries.every((e) => e.kind === 'water')) { entries.forEach((e) => p.fixes.set(e.id, { entry: e, size })); p.acted = true; return true; }
    if (fit.length !== 1) return false;
    p.fixes.set(fit[0].id, { entry: fit[0], size }); p.acted = true;
    return true;
  };

  const clause = (raw: string): void => {
    let s = raw.replace(/^[ ,]+|[ ,]+$/gu, '').replace(re('(?:today|i dag|this time|denne gang)?(?: ?(?:though|alligevel|dog))|my bad|min fejl|too much|for meget|(?:i )?couldnt finish(?: (?:it|that|them))?(?: all)?|(?:call it|say|lets say|sig)(?= \\d)|its (?:about )?(?:\\d+|one) ?(?:oclock|am|pm)?$|so far|dont judge', 'giu'), (w) => { if (/much|meget|finish|say|call|sig/iu.test(w)) p.no = true; return ' '; }).replace(/\s+/gu, ' ').trim();
    // "no oats today", "no latte, I gave it away", "uden ris": the one he names was never in it
    const none = /^(?:and |og |but |men |so )?(?:no|not|without|minus|uden|ingen|ikke noget|skip) (.+)$/u.exec(s), of = none && ref(none[1]);
    if (of && !of.pron && of.entries.every((e) => front.includes(e)) && /^(?:today|i dag|in it|i|to it|either)?$/u.test(of.rest)) return drop(of.entries);
    for (let m; (m = /^(?:and|but|og|men|så|also|også|now|nu|no|nope|nah|nej|næ|wait|vent|sorry|undskyld|wrong(?: one)?|forkert|not right|instead(?! of)|i stedet(?! for))(?: |$)/u.exec(s)); s = s.slice(m[0].length)) if (/^(?:no|nah|nej|næ|wait|vent|sorry|und|wrong|fork|not)/u.test(m[0])) p.no = true;
    s = s.replace(/^(?:again|igen|over|down|also|i)$/u, '').trim();
    if (!s) return;
    if (front.length && /^(?:(?:make (?:it|that) )?(?:a )?double|twice|dobbelt(?: op)?|(?:gør (?:det|den) )?dobbelt)(?: (?:it|that|of that|that much|så meget))?$/u.test(s)) { p.odd ||= !resize(front, { by: 2 }); return; }
    let m = new RegExp(`^(?:take|tag|get|få) (.+?) (?:away|off|out|back|down|væk|af|ud|ned|fra)(?: (?:again|igen))?(?= |$)(.*)$`, 'u').exec(s);
    if (m) { const r = ref(m[1]); if (r && !r.rest) { drop(r.entries); p.pronoun ||= !!r.pron; return clause(m[2]); } }
    m = new RegExp(`^(?:${DEL})(?: |$)(.*)$`, 'u').exec(s);
    if (m) {
      const r = ref(m[1]) ?? (!m[1] && front.length ? { entries: front, rest: '', pron: true as const } : undefined);
      // "undo that, just log a banana" when nothing was logged just now: the banana is still clear
      const none = !r && !front.length ? new RegExp(`^${PRON}(?: |$)(.*)$`, 'iu').exec(m[1]) : null;
      if (none) { p.nothing = true; return clause(none[1]); }
      if (!r) { p.odd = true; return; }
      drop(r.entries); p.pronoun ||= !!r.pron;
      return clause(r.rest);
    }
    m = /^(?:leave|keep|behold|lad)(?: (.+))?$/u.exec(s);
    if (m) {
      const r = m[1] ? ref(m[1]) : { entries: front, rest: '' };
      if (!r || !/^(?:there|in|alone|as is|as it is|stå|blive|være|der|on)?(?: (?:there|in|der))?$/u.test(r.rest)) { p.odd = true; return; }
      r.entries.forEach((e) => p.del.delete(e.id)); p.keep = p.acted = true;
      return;
    }
    // he never had it
    m = /^(?:i |jeg )?(?:didnt|never|havent|did not|hadnt|nåede (?:den |det )?(?:aldrig|ikke)|nåede (?:aldrig|ikke)|fik (?:den |det )?(?:aldrig|ikke)|spiste (?:den |det )?ikke|(?:den|det) (?:drak|spiste|fik) jeg (?:aldrig|ikke)|drak (?:den |det )?ikke)(?: (?:at|actually|even|get to|got to|eat|ate|eaten|have|had|drink|drank|spise|spist|drikke|drukket|få|fået|taget))*(?: (.+))?$/u.exec(s);
    if (m) { const r = m[1] ? ref(m[1]) : { entries: front, rest: '' }; if (r && /^(?:yet|endnu|after all|alligevel)?$/u.test(r.rest)) return drop(r.entries); p.odd = true; return; }
    if (/^(?:my|min|mit|the|the kids) ?\p{L}* (?:did|ate it|had it|took it|gjorde|spiste den|spiste det|fik den|fik det|tog den)$/u.test(s) && p.acted) return;
    m = /^(?:swap|switch|change|replace|exchange|byt|skift) (.+?)(?: ud| out)? (?:for|with|to|med|til) (.+)$/u.exec(s);
    if (m) {
      const r = ref(m[1]), size = sizeIn(m[2]);
      if (!r || r.rest) { p.odd = true; return; }
      if (size) { p.odd ||= !resize(r.entries, size); return; }
      drop(r.entries); p.adds.push({ words: m[2], ...(r.entries.length === 1 ? { like: r.entries[0] } : {}) });
      return;
    }
    // "that but the vanilla one"
    m = /^(?:that|it|this|den|det|the same|same|samme)(?: (?:one|again|thing))? (?:but|men|just) (?:the |a |in |den |med )?(\p{L}+)(?: (?:one|version|kind|flavou?r|smag|slags))?$/u.exec(s);
    if (m && front.length === 1 && front[0].kind === 'food' && !sizeIn(m[1])) { const f = front[0]; drop([f]); p.adds.push({ words: `${m[1]} ${namesOf(f)[0]}`, like: f }); return; }
    // "the same thing, but with honey": what stands stays
    m = /^(?:give me |gimme |make it |log |do |giv mig |skriv )?(?:the |det )?(?:same|samme)(?: (?:thing|again|one|ting|igen))?(?: ,)? (?:but |men )?(?:with|plus|and|med|og) (.+)$/u.exec(s);
    if (m && front.length) { front.forEach((e) => p.del.delete(e.id)); p.acted = true; p.adds.push({ words: m[1] }); return; }
    // one more of it
    m = /^(?:(?:log|do|add|have|skriv|tag) )?(?:the |det |that |it |den )?(?:same again|same|samme igen|samme|again|igen|another(?: one)?|one more|en til|et til|en mere|(?:another|en|et|1|one more) (?:bottle|glass|flaske|glas|can|dåse)(?: (?:more|mere|til))?)(?: (?:but|men|with|only|kun|just) )*(.*)$/u.exec(s);
    if (m && front.length === 1 && !p.acted) {
      const f = front[0], size = m[1] ? sizeIn(m[1]) : undefined;
      if (m[1] && (!size || size.unit === 'g' && f.kind === 'water')) { p.odd = true; return; }
      if (f.kind === 'water') { p.adds.push({ words: `${size?.amount ?? f.ml * (size?.by ?? 1)} ml water` }); p.acted = true; return; }
      if (f.kind === 'food') { p.adds.push({ words: '', like: f }); if (size) p.adds.at(-1)!.words = String(size.by ?? size.amount! / (f.grams ?? f.ml ?? f.portion.amount)); p.acted = true; return; }
    }
    // it was something else, and what
    m = /^(?:not|wasnt|it wasnt|that wasnt|isnt|its not|thats not|ikke|det var ikke|var ikke|den var ikke|er ikke|det er ikke)(?: (.+))?$/u.exec(s);
    if (m) { const r = m[1] ? ref(m[1]) : { entries: front, rest: '' }; if (r) { p.wrong = r.entries; p.no = true; return clause(r.rest); } if (/^\d+/u.test(m[1] ?? '')) return; p.odd = true; return; }
    const is = /^(?:(?:it|that|this|det|den|those|these|they|de|dem)(?: (?:one|der))? (?:was|is|were|are|should be|should have been|var|er|skulle være)|its|thats|i mean|i meant|meant|should be|jeg mente|jeg mener|mente)(?: |$)(.*)$/u.exec(s);
    const body = is ? is[1].replace(/^(?:only|kun|supposed to be|meant to be) /u, '') : s;
    // "coke, not water", "150, not 200"
    const not = /^(.+?)(?: ,)? (?:not|ikke) (.+)$/u.exec(body);
    if (not && (is || p.no || sizeIn(not[1]))) { const r = ref(not[2]); if (r && !r.rest) p.wrong = r.entries; p.no = true; return clause(`${is ? 'it was ' : ''}${not[1]}`); }
    if (is) {
      const at = where(body), size = sizeIn(body);
      // "get rid of the coffee, it was cold": why it goes, and no food
      if (p.del.size && /^(?:(?:too|so|a bit|really|for|lidt|helt) )?(?:cold|warm|hot|bad|old|off|sour|sweet|gross|awful|disgusting|nasty|expired|kold|varm|dårlig|gammel|sur|sød|ulækker|klam)$/u.test(body)) return;
      if (at) { p.move = { entries: front, ...at }; p.acted = true; return; }
      if (size) { p.odd ||= !resize(p.wrong.length ? p.wrong : /^(?:those|these|they|de) /u.test(s) ? ref('those')?.entries ?? front : front, size); return; }
      if (!p.no && !p.del.size) { p.odd = true; return; }
      const old = p.del.size ? [...p.del.values()] : p.wrong.length ? p.wrong : front.slice(-1);
      if (!old.length) { p.odd = true; return; }
      drop(old); p.adds.push({ words: body, ...(old.length === 1 ? { like: old[0] } : {}) });
      return;
    }
    // to another meal or day
    m = /^(?:move|put|flyt|stick|change|log|sæt|læg|skriv|count|save) (.+)$/u.exec(s);
    const moved = m && ref(m[1]), at = moved && where(moved.rest);
    if (moved && at) { moved.entries.forEach((e) => p.del.delete(e.id)); p.move = { entries: moved.entries, ...at }; p.acted = true; return; }
    // "that last one's wrong", and then what it was
    const off = ref(s);
    if (off && /^(?:is |was |er |var )?(?:wrong|not right|forkert)$/u.test(off.rest)) { p.wrong = off.entries; p.no = true; return; }
    // "I had two of those lattes": the latte is two
    m = /^(?:i |jeg )?(?:had|drank|ate|got|fik|drak|spiste) (\d) (?:of (?:those|these|the|them)|af (?:dem|de)) (.+)$/u.exec(s);
    const several = m && ref(m[2]);
    if (m && several && !several.pron && !several.rest) { p.odd ||= !resize(several.entries, { by: Number(m[1]) }); return; }
    // another amount of it
    m = /^(?:make|change|gør|ret|lav|set|put|call) (.+)$/u.exec(s);
    const what = m && ref(m[1]), size = what ? sizeIn(what.rest) : sizeIn(s.replace(/^(?:make|change|gør|there was|there were|der var|i|jeg|we|was|were|var)?(?: ?(?:had|have|ate|drank|only|kun|just|drak|spiste|fik|got|was|there))*(?: |$)/u, ''));
    if (size && front.length && (what || p.no || !/^\d+$/u.test(s))) { p.odd ||= !resize(what?.entries ?? (p.wrong.length ? p.wrong : front), size); return; }
    const named = off, after = named && !named.pron && /^(?:was|were|is|var|er|should be|skulle være)(?: (?:only|kun))? (.+)$/u.exec(named.rest), sized = after && sizeIn(after[1]);
    const eaten = named && after && where(after[1]);
    if (eaten) { p.move = { entries: named.entries, ...eaten }; p.acted = true; return; }
    if (named && sized) { p.odd ||= !resize(named.entries, sized); return; }
    // and something new
    const words = s.replace(/^(?:my|min|mit) \p{L}+ (?:made|cooked|lavede)(?: me| mig)? /u, '').replace(/^(?:(?:i |jeg |im |ill )?(?:add|log|put|give me|gimme|do|have|having|had|ate|eat|eating|drank|drink|got|get|throw in|chuck in|throw|chuck|stick|plus|with|make it|make|take|skriv|logge|læg|tilføj|giv mig|spiste|spiser|fik|får|drak|tager|tag|sæt)(?: (?:in|on|down|på|ned|ind|also|også|me))* )+/u, '')
      .replace(/(?: (?:too|also|as(?: well)?|on top|in|instead|i stedet|til|også|oveni|on|down|ind|på|rather|with it|to it|to that|med|there|for it|today|i dag))+$/u, '').trim();
    if (!words || new RegExp(`^${PRON}$`, 'iu').test(words)) { p.odd ||= !p.acted; return; }
    p.adds.push({ words, ...(p.wrong.length === 1 && !p.del.size ? { like: p.wrong[0] } : /^(?:i |jeg )?(?:had|ate|fik|spiste) /u.test(s) && p.del.size === 1 && !p.pronoun ? { like: [...p.del.values()][0] } : {}) });
    if (p.wrong.length && !p.del.size) drop(p.wrong);
  };
  for (const part of text.split(new RegExp(` ?, ?|(?: and| but| og| men| så)? (?=(?:${VERB}|i had|i ate|jeg fik|jeg spiste|den drak|den spiste)(?: |$))`, 'u'))) if (part.trim()) clause(part);
  // "I had shoes on, just delete it": the reason isn't understood, the deletion is
  // with a key the Coach reads what is put right; "undo that, just log a banana" is plain enough to be done here
  if (!c.noKey && !([...p.fixes.values()].every((x) => x.size.by) && p.fixes.size === 1 && !p.adds.length && !p.del.size) && !((p.pronoun || (p.del.size && !p.adds.length)) && !p.fixes.size && !p.move && !p.keep && !p.no)) return;
  if (p.odd && !(c.noKey && p.del.size && p.pronoun && !p.adds.length && !p.fixes.size && !p.move && !re('add|log|put|tilføj|skriv|læg').test(text.replace(re(DEL), '')))) return;

  const del = [...p.del.values()], fixes = [...p.fixes.values()].filter(({ entry }) => !p.del.has(entry.id));
  // "forget the last one" with nothing of the talk in front of him: the newest change, asked about first
  if (p.nothing && !p.acted && !p.adds.length && !p.odd) {
    // "delete it", and it is gone already: that never brings it back
    const last = c.e.actions().find((a) => !a.undoes && !a.undoneBy && a.source === 'coach');
    if (last?.type === 'coach.delete_entry' && !re('undo|fortryd|annuller|take back').test(text)) return c.noKey ? say(c, 'It’s deleted already.', 'Den er allerede slettet.') : undefined;
    return localUndo(c, 'undo');
  }
  if (!p.acted && !p.adds.length) return;
  if (p.nothing && !c.noKey) return;
  if (p.keep && !del.length && !p.adds.length && !fixes.length && !p.move) return say(c, 'Okay, it stays.', 'Okay, den bliver.');
  // "undo that" and nothing more is an undo like any other; "delete it" after its amount was put right means the whole of it
  const last = c.e.actions().find((a) => a.id === c.talk.lastActions?.at(-1)), whole = !/(?<!\p{L})(?:undo|fortryd|annuller)(?!\p{L})/u.test(text) && !!last?.changes.some((x) => x.before);
  if (del.length && p.pronoun && !p.adds.length && !fixes.length && !p.move && c.talk.lastActions?.length && !whole) { const r = localUndo(c, 'undo'); if (r?.actions.length) return r; }

  const acts: Act[] = del.map((e) => ({ how: 'do', name: 'delete_entry', entryId: e.id }));
  for (const { entry, size } of fixes) {
    if (entry.kind === 'water') acts.push({ how: 'do', name: 'fix_log', entryId: entry.id, amount: Math.round(size.by ? entry.ml * size.by : size.amount! < 10 ? size.amount! * 1000 : size.amount!) });
    else if (entry.kind === 'food') {
      // "make it 2" of something counted is two of them; a number too small for grams is asked about by the reader after this one
      const own = entry.portion.unit, small = !size.unit && !!size.amount && size.amount < 15 && (own === 'g' || own === 'ml');
      if (small) return;
      acts.push({ how: 'do', name: 'fix_food', foodId: entry.id, ...(size.by ? { amount: Math.round(entry.portion.amount * size.by * 100) / 100 } : { amount: size.amount!, ...(size.unit ?? (size.amount! >= 15 && own !== 'g' && own !== 'ml' ? (entry.ml ? 'ml' : 'g') : undefined) ? { unit: size.unit ?? (entry.ml ? 'ml' as const : 'g' as const) } : {}) }) });
    } else return;
  }
  if (p.move) {
    const { meal, day, entries } = p.move, steps = entries.flatMap((e) => (e.kind === 'food' ? [{ change: 'move_food' as const, routine: '', exercise: e.id, when: e.day ?? c.today, to: [meal, day].filter(Boolean).join(' ') }] : []));
    if (steps.length) {
      const made = planSteps(records, steps, { today: c.today, now: c.now, tz: c.tz, lang: c.lang });
      if (!('ops' in made)) return;
      acts.push({ how: 'do', name: 'change_plan', steps, stamp: planStamp(records, made.ops) });
    }
    if (day) for (const e of entries) if (e.kind !== 'food') acts.push({ how: 'do', name: 'fix_log', entryId: e.id, day });
  }
  // once more of the same: counted from the entry itself
  for (const a of p.adds.filter((x) => x.like?.kind === 'food' && /^[\d.]*$/u.test(x.words))) acts.push({ how: 'do', name: 'copy_foods', foods: [{ id: a.like!.id, times: Number(a.words || 1) }], day: c.today });
  const fresh = p.adds.filter((x) => x.words && !/^[\d.]+$/u.test(x.words));
  let foods: Foods | undefined;
  if (fresh.length) {
    const as = fresh.map(({ words, like: old }) => (old && !said(words) ? (old.kind === 'water' ? `${old.ml} ml ${words}` : old.kind === 'food' && (old.grams ?? old.ml) ? `${old.grams && !old.ml ? `${old.grams} g` : `${old.ml} ml`} ${words}` : words) : words)).join(' , ');
    const old = fresh.map((x) => x.like).find((x): x is FoodLog => x?.kind === 'food') ?? del.find((x): x is FoodLog => x.kind === 'food'), day = del.find((x) => x.day !== c.today)?.day;
    foods = readFoods(c, as, { ...(old && (c.now - old.at < 7_200_000 || (day && old.day === day)) ? { meal: old.meal as Meal } : {}), ...(day ? { day } : {}) });
    // with a drink that has no weight of its own the old amount can be in the way
    if ((!foods || foods.ask) && fresh.some((x) => x.like && !said(x.words))) { const plain = readFoods(c, fresh.map((x) => (said(x.words) ? x.words : `1 ${x.words}`)).join(' , '), { ...(day ? { day } : {}) }); if (plain && !plain.ask) foods = plain; }
    if (!foods) {
      // the undo is clear, what comes instead isn't a food anybody here knows: the first is done, the second is said
      if (!c.noKey || !p.pronoun || !del.length || fixes.length || p.move) return;
      const order = new RegExp(`(?<!\\p{L})(?:${DEL})(?!\\p{L}).*(?<!\\p{L})(?:add|log|put|tilføj|skriv|læg|instead|i stedet)(?!\\p{L})`, 'u').test(text);
      const what = fresh.map((x) => x.words).join(', ').replace(/ ,/gu, ',');
      return say(c, order ? `Deleted. “${what}” isn’t in the app’s food list, so that isn’t logged.` : 'Deleted.', order ? `Slettet. “${what}” er ikke i appens madliste, så det er ikke logget.` : 'Slettet.', acts);
    }
  }
  // only something new and nothing put right: any food line, and only a clear one is taken here
  if (!p.acted && (!foods || (!isClear(foods) && !(c.noKey && /^(?:with|med) /u.test(text))) || !(front.length || p.nothing || c.talk.lastActions?.length))) return;
  if (!acts.length && !foods) return;
  if (p.nothing) return together(c, 'There was nothing new to undo. This is logged.', 'Der var ikke noget nyt at fortryde. Det her er logget.', acts, foods);
  if (del.length && foods) return together(c, 'Out it goes, and this instead.', 'Den er væk, og det her i stedet.', acts, foods);
  return together(c, ...((del.length && acts.length === del.length && !foods ? ['Deleted.', 'Slettet.'] : p.move && !fixes.length && !foods ? ['Moved.', 'Flyttet.'] : fixes.length && !foods && !del.length ? ['Fixed.', 'Rettet.'] : foods && !acts.length ? ['Logged.', 'Logget.'] : ['Done.', 'Klaret.']) as [string, string]), acts, foods);
}

// ── "log that" about the food they just asked about ─────

function askedAbout(c: LocalContext, t: string): ModelReply | undefined {
  if (!c.noKey || c.talk.lastActions?.length) return;
  const before = [...c.talk.convo].reverse().find((x) => x.role === 'person')?.text;
  if (!before || !re('log|add|put|stick|save|write|count|had|ate|have|having|skriv|gem|tilføj|tager|tog|spiste|fik|læg').test(t) || !re('that|it|this|half|den|det|dem|them').test(t)) return;
  const q = tidy(before), at = [...q.matchAll(/(?<![\p{L}\p{N}])(?:\d+(?:\.\d+)?|an?|en|et)(?= )/gu)].at(0);
  if (!at || !/\?|(?<!\p{L})(?:how|what|is|does|are|hvor|hvad|er)(?!\p{L})/iu.test(before)) return;
  let words = q.slice(at.index).replace(/ (?:have|has|got|contain|indeholder|har|er der|is that|then|for me).*$/u, '').replace(/[ ,]+$/u, '');
  const of = /(\d+(?:\.\d+)?) ?(?:g|gram|grams|ml)? (?:of|af) (?:it|that|them|det|den|dem)/u.exec(t), k = re(`${HALF}(?: (?:of|af))? (?:that|it|den|det)`).test(t) ? 0.5 : 1;
  words = words.replace(/^\d+(?:\.\d+)?/u, (v) => String(of ? Number(of[1]) : Number(v) * k));
  const more = /(?<!\p{L})(?:that|it|det|den)(?: (?:in|on|down|på|ned))? (?:and|plus|og) (?:an? |en |et )?(\d.*|(?:an?|en|et) .*)$/u.exec(t.replace(/ ,.*$/u, ''))?.[1];
  const day = dayOf(t, c.today), meal = mealOf(t) ?? (re(NIGHT).test(t) ? 'dinner' : undefined), foods = readFoods(c, [words, ...(more ? [more.replace(/^(\d+) (?=\p{L})(?!g |ml |gram)/u, (_, v: string) => (Number(v) >= 15 ? `${v} g ` : `${v} `))] : [])].join(' , '), { ...(meal ? { meal } : {}), ...(day ? { day } : {}) });
  return foods && isClear(foods) ? together(c, 'Logged.', 'Logget.', [], foods) : undefined;
}

/** "I forgot to say I also had an apple yesterday with lunch, add that to yesterday" */
function forgotten(c: LocalContext, raw: string, t: string): ModelReply | undefined {
  const day = dayOf(t, c.today);
  if (!day || !re('forgot|glemte|also|også|too').test(raw.toLowerCase()) || !re('had|ate|drank|spiste|fik|drak|add|log|skriv|tilføj').test(t)) return;
  const meal = mealOf(t) ?? (re(NIGHT).test(t) ? 'dinner' : undefined), words = t.replace(re('(?:after|before|with|efter|før) (?:the |my )?\\p{L}+|forgot(?: to (?:say|log|add|write)(?: (?:it|that))?)?|glemte.*', 'giu'), (w) => (re(MEAL).test(w) && !/^(?:after|before|efter|før)/u.test(w) ? w : ' ')).replace(re(`(?:with |for |to |at |on |til |på |i )?(?:the |my |min )?(?:${DAY}|${MEAL})`, 'giu'), ' ').split(',').map(trim).filter(Boolean).join(' , ');
  const foods = words ? readFoods(c, words, { day, ...(meal ? { meal } : {}) }) : undefined;
  return foods ? together(c, isClear(foods) ? 'Logged.' : '', isClear(foods) ? 'Logget.' : '', [], foods) : undefined;
}

/** "apple yogurt handful of nuts", "two eggs toast and a latte": foods without a comma between them, each one known by itself. */
function runOn(c: LocalContext, text: string, t: string): ModelReply | undefined {
  if (!c.noKey || c.talk.openPick || c.talk.pending.length || /\?/u.test(text)) return;
  const meal = mealOf(t), body = t.replace(re(`(?:for|til) (?:the |my )?(?:${MEAL})`, 'giu'), ' ').replace(/^(?:(?:i|jeg|we|vi|had|ate|have|har|spiste|fik|spist|log|add|anyway|today|i dag|breakfast|lunch|dinner|was)(?= ) )*/u, '').replace(re('(?:so )?far|(?:please )?dont judge(?: me)?|no judging|dont tell anyone|indtil nu|indtil videre|lad være med at dømme(?: mig)?|haha|lol', 'giu'), ' ').replace(/ ?, ?/gu, ' , ').replace(/\s+/gu, ' ').trim(), words = body.split(' ');
  // each try reads the whole food list, so a line that talks (or is about sets) never gets here
  if (words.length < 2 || words.length > 10 || re(`meal|menu|måltid|${SAME}|it|that|this|den|det|you|du|we|is|are|am|er|not|dont|ikke|how|what|when|why|hvor|hvad|hvornår|hvorfor|should|can|will|think|feel|feeling|skal|kan|reps?|sets?|sæt|gentagelser?|undo|delete|remove|fortryd|slet|make|change|yesterday`).test(body)) return;
  const known = new Map<string, Foods | undefined>(), clean = (x: string) => { if (!known.has(x)) known.set(x, tried(x)); return known.get(x); }, tried = (x: string) => { const f = readFoods(c, x, { ...(meal ? { meal } : {}) }); return f && (isClear(f) ? f.acts.every((a) => a.name === 'log_foods') : !/can’t find|isn’t in|kan ikke finde|er ikke i|only has|har kun/u.test(f.ask!.say)) ? f : undefined; };
  const whole = localLog(c, text);
  if (whole?.actions.length && whole.actions.every((a) => a.how === 'do')) return;
  // the same line without what stood around it
  const same = body !== text.toLowerCase().trim() && said(body) ? clean(body) : undefined;
  if (same && isClear(same)) return together(c, 'Logged.', 'Logget.', [], same);
  if (words.length < 3) return;
  const pieces = body.split(/ (?:,|and|og|plus) /u), out: string[] = [];
  for (const piece of pieces) {
    if (clean(piece)) { out.push(piece); continue; }
    const w = piece.split(' '), one = (x: string) => (said(x) || /^(?:handful|glass|cup|bowl|slice|scoop|håndfuld|glas|kop|skive)/u.test(x) ? x : `1 ${x}`);
    const cut = w.map((_, i) => i).slice(1).find((i) => clean(one(w.slice(0, i).join(' '))) && clean(one(w.slice(i).join(' '))));
    const two = cut === undefined ? w.map((_, i) => i).slice(1, -1).flatMap((i) => w.map((_, j) => j).slice(i + 1).map((j) => [i, j])).slice(0, 10).find(([i, j]) => [w.slice(0, i), w.slice(i, j), w.slice(j)].every((x) => clean(one(x.join(' '))))) : [cut];
    if (!two) return;
    [0, ...two].forEach((from, k) => out.push(one(w.slice(from, two[k]).join(' '))));
  }
  const foods = out.length > 1 ? clean(out.join(' , ')) : undefined;
  return foods && together(c, isClear(foods) ? 'Logged.' : '', isClear(foods) ? 'Logget.' : '', [], foods);
}
/** "make it two" after "log a banana" that went in as his usual 120 g: two of them, never 2 g */
export function countAgain(c: LocalContext, text: string): ModelReply | undefined {
  const m = /^(?:no|nej|it|that|was|were|i|jeg|had|ate|make|do|gør|lav|den|det|til|to be|actually|it was|there were|der var|spiste|fik|,| )*?(?<!\p{L})([1-6])(?: (?:of (?:them|those)|af dem|\p{L}{3,}))?(?: ,)?$/u.exec(tidy(text).replace(/ to$/u, ' 2'));
  const front = m && !c.talk.pending.length ? inFront(c) : [], f = front[0];
  if (!m || front.length !== 1 || f.kind !== 'food' || (f.portion.unit !== 'g' && f.portion.unit !== 'ml')) return;
  const named = /(\p{L}+)$/u.exec(tidy(text))?.[1];
  if (named && !/^(?:them|those|dem|two|to)$/u.test(named) && !isCalled(f, named)) return;
  // counted from what went in first, so "make it two" and then "no, three" is three
  const born = c.e.actions().flatMap((a) => a.changes).find((x) => x.id === f.id && !x.before)?.after as FoodLog | undefined, first = born?.portion.amount ?? f.portion.amount, base = Number.isInteger(f.portion.amount / first) ? first : f.portion.amount;
  // how many he said when it went in: "a banana", "3 eggs", and never "120 g banana"
  const turns = c.talk.convo.filter((y) => y.role === 'person').slice(-4);
  for (const x of f.portion.amount === first ? turns.reverse() : turns) {
    const w = tidy(x.text).split(' '), i = w.findIndex((y) => isCalled(f, y));
    const n = i > 0 ? /^(?:an?|en|et|one)$/u.test(w[i - 1]) ? 1 : Number(w[i - 1]) : NaN;
    if (i >= 0) return n >= 1 && n <= 6 && Math.round((base * Number(m[1])) / n) !== Math.round(f.portion.amount) ? say(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'fix_food', foodId: f.id, amount: Math.round((base * Number(m[1])) / n) }]) : undefined;
  }
}
/** "no, the yogurt, I meant" after the nuts were taken out: those come back and the yogurt goes. */
function otherOne(c: LocalContext, t: string): ModelReply | undefined {
  const m = /^(?:no|nej|not that one|ikke den)[ ,]+(?:the |it was the |det var |den )?(\p{L}+)(?: (?:i meant|i mean|mente jeg|jeg mente))?$/u.exec(t.replace(/ ,/gu, '')), gone = c.e.actions().filter((a) => c.talk.lastActions?.includes(a.id) && !a.undoneBy);
  if (!m || !gone.length || !gone.every((a) => a.type === 'coach.delete_entry')) return;
  const f = live(c.e.allRecords()).filter((x) => x.day === c.today && isCalled(x, m[1]));
  return f.length === 1 ? say(c, 'Okay, that one instead.', 'Okay, den i stedet.', [...gone.map((a): Act => ({ how: 'do', name: 'undo_last', actionId: a.id, what: a.label })), { how: 'do', name: 'delete_entry', entryId: f[0].id }]) : undefined;
}

/** "delete the last food": the newest one, whatever was said in between. */
function newest(c: LocalContext, t: string): ModelReply | undefined {
  if (!/^(?:just |bare |lige )*(?:delete|remove|undo|take (?:off|away)|get rid of|scrap|slet|fjern|fortryd) (?:lige |bare )?(?:the |my |den |det |min |mit )?(?:last|latest|newest|sidste|seneste|nyeste) (?:food|thing i (?:ate|had|logged)|food i (?:ate|had|logged)|mad|madvare|ting)(?: again| igen)?$/u.test(t)) return;
  const f = live(c.e.allRecords()).filter((x) => x.day === c.today).sort((a, b) => a.createdAt - b.createdAt).at(-1);
  return f && say(c, 'Deleted.', 'Slettet.', [{ how: 'do', name: 'delete_entry', entryId: f.id }]);
}

/** A line about food or drink the way people talk, or nothing: the readers after this one take it. */
/** "I also had a beer with dinner last night" adds to that dinner; "yesterday's pasta too" is had again */
const ONE_MORE = re('forgot|glemte|also|også|too'), OWN_DAY = re(`${SAME}|yesterdays|last nights|gårs|gårsdagens|(?:from|fra) (?:${DAY})`);
/** An earlier day put right: "dinner last night was more like 400 of pasta", "last night it wasn't pasta, it was rice". Read before
 *  the exact readers, which would log it once more. */
export function dayPutRight(c: LocalContext, text: string): ModelReply | undefined {
  if (!c.noKey || text.length > 140 || !re(DAY).test(text.replace(/['’]/gu, '')) || foodNotNow(text)) return;
  const t = tidy(text), day = dayOf(t, c.today), meal = mealOf(t) ?? (re(NIGHT).test(t) ? 'dinner' : undefined);
  if (!day || day === c.today) return;
  const there = live(c.e.allRecords()).filter((f) => f.day === day && (!meal || f.meal === meal)), one = (w: string) => { const hits = there.filter((f) => isCalled(f, w)); return hits.length === 1 ? hits[0] : undefined; };
  const size = /(?:was|were|var) (?:(?:more like|more|closer to|about|only|snarere|mere|kun|nok) )*(\d{2,4})(?: ?(?:g|gram|grams|ml))?(?: (?:of|af))? (\p{L}+)$/u.exec(t), entry = size ? one(size[2]) : undefined;
  if (size && entry) return say(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'fix_food', foodId: entry.id, amount: Number(size[1]), unit: entry.ml ? 'ml' : 'g' }]);
  const other = /(?:not|wasnt|ikke) (\p{L}+)(?: ,)?(?: (?:but|men))?(?: (?:it was|det var|that was))? ((?:\p{L}+ ){0,2}\p{L}+)$/u.exec(t), was = other ? one(other[1]) : undefined;
  if (!other || !was || one(other[2])) return;
  const g = was.grams ?? was.ml, foods = readFoods(c, `${g ? `${g} ${was.grams ? 'g' : 'ml'} ` : ''}${other[2]}`, { day, meal: was.meal as Meal });
  return foods && isClear(foods) ? together(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'delete_entry', entryId: was.id }], foods) : undefined;
}
export function foodTalk(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 220 || foodNotNow(text)) return;
  const t = tidy(text);
  return t ? askedAbout(c, t) ?? (ONE_MORE.test(text) && !OWN_DAY.test(t) ? forgotten(c, text, t) : undefined) ?? fromBefore(c, t) ?? forgotten(c, text, t) ?? otherOne(c, t) ?? newest(c, t) ?? rightAfter(c, t, text) ?? runOn(c, text, t) : undefined;
}
