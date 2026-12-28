/**
 * Sets in all the ways people say them: "12 pull ups with 25 kg", "8 front squats at 60", "60 on each side for 8", "60x8, 60x7",
 * "benched 80 for 8". quick-sets.ts knows the plain ones; this takes a line apart piece by piece (the weight, the reps, the sets,
 * the name), so the order and the small words don't matter. Every word has to have a meaning, or nothing is saved.
 *
 * Without a key there is nobody else to read it (OnePlus, 27 Dec: ordinary logging ended in the form for a key). What is
 * missing is asked for in one short question, and the answer is put together with the line before: "8 reps", "What weight was
 * that?", "60". Nothing is kept for that but the talk itself.
 */
import type { AnyRecord } from '../engine/model';
import { longhand, mergeDecimals, mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';
import { exerciseInfo, exerciseName, type ExerciseInfo } from '../engine/training';
import { fmtNum } from '../engine/units';
import { sportNamed } from '../engine/week-words';
import { setsOf } from '../engine/workout';
import { same } from '../food/search';
import type { ModelReply } from './coach';
import { named1 } from './food-line';
import { say, type LocalContext } from './local-log';
import { currentSlot } from './own-log';
import { findExercise } from './plan-words';
import { fullSet } from './quick-sets';
import { inWords, liftIn, localSetReply, setDoubt } from './set-log';
import { justLogged } from './corrections';
import { currentWorkouts } from './short-workout';

/** What the bar itself weighs. */
const BAR = 20;
export interface Told {
  name: string; kg?: number; unit?: 'lb'; /** kilos on one side of the bar */ side?: number; bar?: true; /** without a belt or any weight */ own?: true;
  /** more or less than the last set */ by?: number; same?: true; sets?: number; reps: number[]; /** "60 x 8": which is the weight is found out later */ pairs: [number, number, boolean][];
  /** numbers with nothing beside them */ bare: number[]; rpe?: number; warm?: true; /** seconds, minutes or metres */ long?: true; /** "one more at 80": the exercise he just did */ more?: true;
}

const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])', N = '(\\d+(?:\\.\\d+)?)', KG = '(kg|kgs|kilo|kilos|kilogram|kilograms|lb|lbs|pounds?)', X = '(?:x|×|\\*|by|\\/|times|gange|for|a|á)';
const re = (body: string) => new RegExp(W0 + body + W1, 'iu');
/** a plan, a wish, another day or somebody else: not a set that was done just now */
const NOT_NOW = re("(?:should|could|would|will|want|wanna|can|going to|gonna|plan|goal|target|next (?:time|week)|tomorrow|yesterday|last (?:week|time|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|skal|kan|vil|ville|næste gang|i morgen|i går|sidste gang|sidste uge|mål|not|never|ikke|aldrig|if|hvis|why|how|what|when|which|hvad|hvordan|hvorfor|hvornår|hvilken|or|eller|minus|\\p{L}+n['’]t)");
/** grams and calories are never a set */
const FOOD = /\d\s*(?:g|gr|gram|grams|ml|cl|dl|l|liter|litres?|kcal|calories|kalorier|steps?|skridt|hours?|timer?|cm|%)(?![\p{L}\p{N}])|(?<!\p{L})(?:steps|skridt)\s*\d|(?<!\p{L})(?:water|vand|glass(?:es)?|glas|bottles?|flasker?|cups?|kopper?|slices?|skiver?|handfuls?|håndfuld)(?!\p{L})/iu;
const LONG = /\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds?|sek|sekunder|min|mins|minutes?|minutter|minut|m|meters?|metres?|km)(?![\p{L}\p{N}])/giu;
/** words around a set that change nothing about it */
const SMALL = new RegExp(`${W0}(?:i|jeg|we|vi|just|lige|now|nu|ok|okay|so|så|and|og|then|med|with|at|on|på|of|af|for|the|a|an|en|et|my|min|mit|this|that|it|its|det|den|der|was|is|were|var|er|did|do|done|got|get|hit|made|managed|had|have|ve|took|went|lavede|klarede|tog|fik|har|færdig|finished|completed|add|added|log|logged|record|put|down|in|to|up|til|only|kun|about|around|roughly|maybe|like|ca|cirka|omkring|think|tror|guess|each|total|exactly|almost|again|today|i dag|time|times|gange|round|kilos?|kg|kgs|weight|weights|weighted|vægt|belt|bælte|bæltet|plates?|bar|stang|reps?|rep|gentagelser|sets?|sæt|sættet|clean|good|nice|easy|heavy|hard|tough|light|let|nemt|tungt?|hårdt?|felt|føltes|very|pretty|quite|really|too|ret|meget|failure|fail|failed|dropped|drop|from|yeah|yes|ja|lol|please|exercise|øvelse|another|more|mere|one|ones|to)${W1}`, 'giu');
/** the lift inside the verb */
const DID: [RegExp, string][] = [[re('(?:benched|benching|bænkede)'), 'bench'], [re('(?:squatted|squatting|squattede)'), 'squat'], [re('(?:deadlifted|deadlifting|dødløftede)'), 'deadlift'], [re('(?:curled|curling)'), 'curl'], [re('(?:rowed|rowing)'), 'row'], [re('(?:pressed|pressing|pressede)'), 'press'], [re('(?:dipped)'), 'dips']];
/** "one more at 80", "et til med 80": another set of what was just done, and not one more rep */
const MORE_OF_IT = /^(?:(?:and|og|ok|okay|then|så|yeah|ja|did|got|tog|i did|jeg tog)[\s,]+)*(?:one more|1 more|another|et til|en til|1 til|endnu (?:et|en|1)|(?:et|en|1) mere|(?:et|1) sæt (?:til|mere))(?: (?:one|set|sæt))?(?=[\s,]+(?:at|with|on|for|of|med|på|@|\d))(?!\s+(?:of|for) \p{L})/iu;
const NTH = re('(?:(?:(?:the |my |mit |det )?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|første|andet|tredje|fjerde|femte) (?:set|sæt))|(?:set|sæt) (?:number |no\\.? |nr\\.? |nummer )?(\\d)(?=\\s*[:,-]?\\s*\\d))');

/** A line about sets taken apart, or nothing when it is a question, a plan or about another day. */
export function setTold(text: string): (Told & { nth?: number }) | undefined {
  if (text.length > 120 || /\?/u.test(text) || /(?<!\S)[-−–]\s*\d/u.test(text) || NOT_NOW.test(text) || FOOD.test(text)) return;
  let t = mergeDecimals(mergeNumberWords(longhand(text.normalize('NFKC').trim().toLowerCase()).split(/\s+/)).join(' '));
  // "eight" is 8; "one", "to" and "en" are words too
  t = t.split(' ').map((x) => { const m = /^(\p{L}+)([.,!]*)$/u.exec(x), v = m && !['one', 'en', 'et', 'to', 'én'].includes(m[1]) ? NUMBER_WORDS[m[1]] : undefined; return v === undefined ? x : v + m![2]; }).join(' ');
  t = t.replace(/(?<![\d.,])(\d{1,3}),(\d|25|75)(?=\s*(?:kg|kilos?|lbs?|[x×*]|for|gange|more|less|mere|mindre|$))(?!\d)(?!\s*,)/giu, '$1.$2').replace(/['’]/gu, '').replace(/[!;:()]/gu, ' ').replace(/\.(?=\s|$)/gu, ' ').replace(/(\d)(kg|kilos?|lbs?|reps?|x)(?=\s|$|\d)/giu, '$1 $2 ').replace(/([x×*@+])(?=\d)/gu, '$1 ').replace(/(?<=\p{L})\s*-\s*(?=\p{L})/gu, '-');
  const told: Told & { nth?: number } = { name: '', reps: [], pairs: [], bare: [] };
  const take = (r: RegExp, f: (m: RegExpExecArray) => boolean | void): boolean => { const m = r.exec(t); if (!m || f(m) === false) return false; t = `${t.slice(0, m.index)} ; ${t.slice(m.index + m[0].length)}`; return true; };
  const short = t.replace(LONG, ' ');
  if (short !== t) { told.long = true; t = short; }
  take(re('(?:failed|failure|stopped|stoppede|gav op) (?:at|on|after|efter|ved|på) (?:rep )?(\\d{1,2})'), (m) => { told.reps = [Number(m[1])]; });
  const unit = (u?: string) => { if (u && /^(?:lb|pound)/iu.test(u)) told.unit = 'lb'; };
  let bad = false;
  take(MORE_OF_IT, () => { told.more = true; });
  // "with 85, 6 reps": the first is the weight, never another set of 85
  take(re(`(?:at|with|med|på|@)\\s*${N}\\s*,?\\s+(\\d{1,2})\\s*(?:reps?|gentagelser)`), (m) => { told.kg = Number(m[1]); told.reps = [Number(m[2])]; });
  if (/(?:warm(?:ed|ing)?[\s-]?up|opvarmning)/iu.test(t)) { told.warm = true; t = t.replace(/(?:warm(?:ed|ing)?[\s-]?ups?|opvarmning)/giu, ' '); }
  take(re(`(?:with |og |and |med )?(\\d)(?: reps?)? (?:left )?(?:in the tank|in reserve|i tanken|left)`), (m) => { told.rpe = 10 - Number(m[1]); }) || take(re('rir (\\d)'), (m) => { told.rpe = 10 - Number(m[1]); }) || take(re('rpe (\\d+(?:\\.5)?)'), (m) => { told.rpe = Number(m[1]); });
  const order = ['first', 'second', 'third', 'fourth', 'fifth'], number = (w: string) => { const at = [order, ['1st', '2nd', '3rd', '4th', '5th'], ['første', 'andet', 'tredje', 'fjerde', 'femte']].map((x) => x.indexOf(w)).find((i) => i >= 0); return at === undefined ? undefined : at + 1; };
  take(NTH, (m) => { told.nth = m[1] ? number(m[1]) : Number(m[2]); });
  take(re(`${N}\\s*${KG}?\\s*(?:(?:on|per|a|pr\\.?|på)\\s+)?(?:each|every|a|per|hver|both|begge)\\s+(?:side|sider|sides)`), (m) => { told.side = Number(m[1]); unit(m[2]); });
  take(re('(?:(?:just|only|empty|with|kun|tom|bare|med)\\s+)*(?:the |an? |den )?(?:empty |tomme? )?(?:bar|barbell|stang|stangen)(?: only| alone| alene)?(?=\\s|$)'), (m) => { if (!/just|only|empty|the bar|kun|tom|alone|alene|stangen|bare/iu.test(m[0])) return false; told.bar = true; });
  take(re('(?:(?:without|no|uden|ingen)\\s+(?:a |any |the |extra |ekstra )?(?:belt|weights?|vægt|bælte|bæltet|kilos?|kg)|(?:own |only |just |at |with |my |kun |egen )*(?:body[\\s-]?weight|bw|kropsvægt))'), () => { told.own = true; });
  take(re(`${N}\\s*${KG}?\\s*(more|mere|heavier|tungere|less|mindre|lighter|lettere)(?: than (?:last|before)[a-z ]*| end sidst)?`), (m) => { if (!m[2] && !m[1].includes('.')) return false; told.by = Number(m[1]) * (/^(?:less|mindre|lighter|lettere)/iu.test(m[3]) ? -1 : 1); unit(m[2]); });
  take(re('(?:the )?(?:same weight|samme vægt|same(?: thing| again)?(?=\\s+(?:but|with|for))|samme(?: igen)?(?=\\s+(?:men|med)))'), () => { told.same = true; });
  t = t.replace(/(?<!\p{L})(?:but|men)(?!\p{L})/giu, ' ');
  // "60x8x3" and "3x8x60"
  take(re(`${N}\\s*${KG}?\\s*[x×*]\\s*(\\d+)\\s*[x×*]\\s*${N}\\s*${KG}?`), (m) => { const [a, b, c] = [m[1], m[3], m[4]].map(Number); if (a > c) { told.kg = a; told.reps = [b]; told.sets = c; } else { told.sets = a; told.reps = [b]; told.kg = c; } unit(m[2] ?? m[5]); if (told.sets! > 10) bad = true; });
  take(re('(\\d{1,2})\\s*(?:sets?|sæt)(?!\\p{L})'), (m) => { told.sets = Number(m[1]); });
  while (told.kg === undefined && take(re(`${N}\\s*${KG}?\\s*(?:;\\s*)?${X}\\s*${N}(?!\\s*(?:sets?|sæt))(?:\\s*${KG})?`), (m) => {
    const a = Number(m[1]), b = Number(m[3]);
    // "3 x 8 @ 60": sets of reps, with the weight said elsewhere
    if (!m[2] && !m[4] && a <= 10 && b <= 30 && told.sets === undefined && !told.pairs.length && /\d/u.test(t.replace(m[0], ' ')) && !/\d\s*[x×*]\s*\d/u.test(t.replace(m[0], ' '))) { told.sets = a; told.reps = [b]; return; }
    told.pairs.push(m[4] ? [b, a, true] : [a, b, !!m[2] || / (?:for|a|á) /iu.test(m[0])]); unit(m[2] ?? m[4]);
  }));
  const weights: number[] = [];
  while (take(re(`(?:(?:@|at|with|med|på|of|af|\\+|plus)\\s*)*${N}\\s*${KG}`), (m) => { weights.push(Number(m[1])); unit(m[2]); }));
  if (weights.length > 1 || (weights.length && (told.kg !== undefined || told.pairs.length))) bad = true; else if (weights.length) told.kg = weights[0];
  if (!told.reps.length) take(re('((?:\\d{1,3}\\s*(?:,|and|og|then|så|&)*\\s*)+)(?:reps?|gentagelser|gange)'), (m) => { told.reps = m[1].match(/\d+/gu)!.map(Number); });
  if (told.kg === undefined && !told.pairs.length) take(new RegExp(`(?:@|\\+|(?<!\\p{L})(?:at|with|med|på|plus))\\s*${N}${W1}`, 'iu'), (m) => { told.kg = Number(m[1]); });
  // "3 sets at 75, 8 8 and 7": with the sets or the weight known, three numbers in a row are the reps
  if (!told.reps.length && !told.pairs.length && (told.sets !== undefined || told.kg !== undefined)) take(re('\\d{1,2}(?:(?:\\s*(?:,|and|og|then|så|&)+\\s*|\\s+)\\d{1,2})+'), (m) => { const list = m[0].match(/\d+/gu)!.map(Number); if (list.length < 3 && told.sets === undefined) return false; told.reps = list; });
  if (!told.reps.length && !told.pairs.length) take(re('\\d{1,3}(?:\\s*(?:,|and|og|then|så|&)+\\s*\\d{1,3})+'), (m) => { told.reps = m[0].match(/\d+/gu)!.map(Number); }) || take(re('(?:for|at)\\s+(\\d{1,3})'), (m) => { told.reps = [Number(m[1])]; });
  while (take(re(N), (m) => { told.bare.push(Number(m[1])); }));
  if (bad || /\d/u.test(t)) return;
  for (const [verb, lift] of DID) t = t.replace(verb, lift);
  // "leg day", "the press on the bench": the small words go, what is left has to be the name of the lift
  const lead = t.replace(/[^\p{L}\p{N}' -]+/gu, ' ');
  told.name = lead.replace(SMALL, ' ').replace(SMALL, ' ').replace(/\s+/gu, ' ').replace(/^[\s-]+|[\s-]+$/gu, '');
  // "pull ups", "step up": "up" belongs to the lift when it stands right behind another word of it
  const up = /(\p{L}+)[\s-]up(s?)(?!\p{L})/iu.exec(lead);
  if (up && told.name.includes(up[1]) && !/\bups\b/iu.test(told.name)) told.name = told.name.replace(up[1], `${up[1]} up${up[2]}`);
  return told;
}

type Ask = 'weight' | 'reps' | 'lift';
const ASKED: [Ask, RegExp][] = [['weight', /(?:^|\s)(?:What weight was that|Hvilken vægt var det)/u], ['reps', /(?:^|\s)(?:How many reps was that|Hvor mange gentagelser blev det|How many reps was it)/u], ['lift', /(?:^|\s)(?:Which exercise was that|Hvilken øvelse var det)/u]];
/** What this line and the ones it answers say together: "8 reps", "What weight was that?", "60". */
function together(c: LocalContext, text: string): (Told & { nth?: number; answers?: true }) | undefined {
  const now = setTold(text), turns = c.talk.convo;
  const asked = turns.at(-1)?.role === 'coach' ? ASKED.find(([, x]) => x.test(turns.at(-1)!.text))?.[0] : undefined, line = turns.at(-2);
  if (!asked || line?.role !== 'person') return now;
  const before = together({ ...c, talk: { ...c.talk, convo: turns.slice(0, -2) } }, line.text);
  if (!before) return now;
  // the last word to the question is one number, or one name
  if (!now) return;
  const out = { ...before, answers: true as const };
  if (asked === 'lift') return now.name && !now.pairs.length && !now.reps.length ? { ...out, name: now.name, ...(now.kg !== undefined ? { kg: now.kg } : {}) } : now;
  // a whole set of another lift is no answer, and nor is a line about something that is no lift
  if (now.pairs.length || (now.name && (before.name ? now.name !== before.name : !named(c.e.allRecords(), now.name, currentWorkouts(c.e.allRecords(), c.now)[0]?.id, c.now)))) return now;
  if (asked === 'weight') {
    const kg = now.kg ?? (now.bare.length === 1 && !now.reps.length ? now.bare[0] : undefined);
    if (kg === undefined && now.side === undefined && !now.bar && !now.own) return now;
    // the reps once more, not a weight that happens to be the same number
    if (now.kg === undefined && kg !== undefined && kg === before.reps[0]) return now;
    return { ...out, reps: now.reps.length ? now.reps : before.reps.length ? before.reps : before.bare, bare: [], ...(kg !== undefined ? { kg } : {}), ...(now.side !== undefined ? { side: now.side } : {}), ...(now.bar ? { bar: true as const } : {}), ...(now.own ? { own: true as const } : {}), ...(now.unit ? { unit: now.unit } : {}) };
  }
  // "How many reps, and with how much?", "80": that is the weight, and the reps are still to come
  if (now.bare.length === 1 && !now.reps.length && now.bare[0] > 20 && before.kg === undefined && !before.bare.length && /with how much|med hvor meget/u.test(turns.at(-1)!.text)) return { ...out, kg: now.bare[0], ...(now.unit ? { unit: now.unit } : {}) };
  const reps = now.reps.length ? now.reps : now.bare;
  return reps.length ? { ...out, reps, bare: [], ...(before.kg === undefined && before.bare.length === 1 ? { kg: before.bare[0] } : {}), ...(now.kg !== undefined ? { kg: now.kg } : {}) } : now;
}

/** the names of lifts, muscles and the gym: a line with one of these is about training */
const GYM = re("(?:sets?|sæt|reps?|gentagelser|gym|workout|training|trained|lifted|exercise|øvelse|øvelsen|træning|trænede|trænet|træn(?:er)?|løftede|leg day|legs|chest|back|arms|shoulders|biceps|triceps|glutes|abs|bendag|ben|bryst|ryg|skuldre|arme|push|pull|upper|lower|rest|superset|dropset|pr|1rm)");
const ANOTHER = /^(?:and |og |yes,? |ja,? )?(?:(?:another|one more|et til|en til|et mere|endnu et)(?: (?:one|set|sæt|of (?:those|the same)))?|(?:et|1) sæt (?:mere|til))[.!\s]*$/iu, ONE_REP = /^(?:(?:and|got|did|fik) )*(?:one|1|en|én) (?:more rep|rep more|gentagelse mere|mere gentagelse|ekstra gentagelse|extra rep)(?: (?:this time|denne gang))?[.!\s]*$/iu;
const MORE_SETS = /^(?:(?:and|og|then|så|ok|okay|yeah|ja|did|got|do|tog|fik|lavede|i|jeg|just|lige|had|the|de)[\s,]+)*((?!0|1 )\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|a (?:couple|few)|et par|to|tre|fire|fem|seks|syv|otte|ni|ti) (?:(?:more|mere|til|ekstra|extra)(?: (sets?|sæt|reps?|gentagelser|of (?:those|them|the same)|af (?:dem|de samme)))?|(sets?|sæt|reps?|gentagelser) (?:more|mere|til|ekstra|extra))(?:(?<=(?:sets?|sæt)(?: (?:more|mere|til|ekstra|extra))?) (?:of|on|in|for|i|på|af) (\p{L}[\p{L} -]{2,30}?))?(?:[\s,]+(?:at|with|on|med|på|@)\s*(\d+(?:[.,]\d+)?)(?:\s*(?:kg|kilos?))?)?(?:[\s,]+(?:please|tak))?[.!\s]*$/iu;
/** "two more", "3 more sets", "to mere": sets or reps, but never a set of two reps (OnePlus, 28 Dec) */
export const someMore = (text: string): boolean => MORE_SETS.test(text.trim());
export const inWorkout = (records: AnyRecord[], now: number): boolean => currentWorkouts(records, now).some((s) => s.state === 'active');
/** What was meant is offered with its button when a set was the last thing told, and asked for when it wasn't. */
export function moreSets(c: LocalContext, text: string): ModelReply {
  const m = MORE_SETS.exec(text.trim())!, records = c.e.allRecords(), n = /^\d/u.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1].toLowerCase()] ?? 2, reps = /^(?:rep|gen)/iu.test(m[2] ?? m[3] ?? ''), by = m[5];
  const open = currentWorkouts(records, c.now).find((s) => s.state === 'active')!, of = m[4] && !/^(?:those|them|the same|dem|de samme)$/iu.test(m[4]) ? m[4] : undefined, wanted = of && named(records, of, open.id, c.now), about = of ? !wanted : justLogged(c.e, c.talk.lastActions).length > 0;
  const last = about ? undefined : setsOf(records, open.id).filter((g) => !wanted || g.slot.exerciseId === wanted).flatMap((g) => g.sets).filter((s) => s.done && s.type === 'working').sort((a, b) => b.done!.at - a.done!.at)[0], lift = last && slotLift(records, last.slotId);
  const x = lift ? exerciseInfo(lift, records) : undefined, d = last?.done && { ...last.done, ...(by ? { kg: Number(by.replace(',', '.')) } : {}) }, free = x?.logType === 'bodyweightReps';
  if (wanted && !last) return say(c, `What were the numbers on ${exerciseName(exerciseInfo(wanted, records), 'en')}? Say them like “80 kg for 8”.`, `Hvad var tallene i ${exerciseName(exerciseInfo(wanted, records), 'da')}? Sig dem f.eks. som “80 kg for 8”.`);
  if (!d?.reps || !x || !lift || !['weightReps', 'bodyweightReps', 'assisted'].includes(x.logType) || (!reps && n > 4)) return say(c, `${n} more of what? Say it with its name or its numbers, like “80 kg for 8”.`, `${n} mere af hvad? Sig det med navnet eller tallene, f.eks. “80 kg for 8”.`);
  const row = { how: 'offer' as const, name: 'log_sets' as const, exercise: lift, sets: reps ? 1 : n, reps: d.reps + (reps ? n : 0), kg: d.kg ?? 0, day: c.today }, set = (lang: 'en' | 'da') => inWords({ ...d, reps: row.reps }, lang, free);
  return reps ? say(c, `Shall I log ${set('en')}, ${n} more than the last?`, `Skal jeg logge ${set('da')}, ${n} mere end sidst?`, [row])
    : say(c, `Shall I log ${n} more sets of ${exerciseName(x, 'en')}, ${set('en')} each? For anything else, say the set with its numbers.`, `Skal jeg logge ${n} sæt mere i ${exerciseName(x, 'da')}, ${set('da')} hver? Var det noget andet, så sig sættet med tallene.`, [row]);
}
const TAKE_BACK = /^(?:delete|remove|take away|scrap|slet|fjern) (?:that|this|the|my|it|det|mit)?\s*(?:last |latest |sidste )?(?:set|one|sæt)[.!\s]*$/iu;

/** The last word to a question about a set, before anybody else reads it: "8" to "How many reps was that on Bench?" is that bench
 * set, also when another exercise is next (OnePlus, 27 Dec: an answer goes to the question asked last). */
export const answersSet = (c: LocalContext, text: string): ModelReply | undefined => (together(c, text)?.answers ? looseSet(c, text) : undefined);

/** A set in any words: saved when all of it is clear, asked about when one thing is missing. Nothing when it isn't about sets.
 * `sure`: only what can be saved, no questions (a Coach is there to ask them). */
export function looseSet(c: LocalContext, text: string, { sure }: { sure?: boolean } = {}): ModelReply | undefined {
  const records = c.e.allRecords(), da = c.lang === 'da', lang = c.lang, open = currentWorkouts(records, c.now).filter((s) => s.state === 'active' || s.state === 'paused')[0], running = open?.state === 'active';
  const last = c.talk.lastLoggedSet && records.find((r) => r.id === c.talk.lastLoggedSet!.id && r.kind === 'set' && !r.deleted && r.done);
  const lastDone = last?.kind === 'set' ? last.done : undefined;
  if (running && TAKE_BACK.test(text) && lastDone) return localSetReply(records, c.talk, 'undo', c.now, da);
  if (running && ANOTHER.test(text) && lastDone) { const r = fullSet(records, c.talk, 'same again', c.now, c.today, { da, noKey: c.noKey }); return r && ('say' in r ? r : localSetReply(records, c.talk, r.text, c.now, da, r.lift)); }
  // "got 7 on the last one, 85 kilos", with nothing logged a moment ago: the set he just did
  if (!lastDone) text = text.replace(/(?<!\p{L})(?:on|in|for|på|i) (?:the |my |den |det |mit )?(?:last|sidste)(?: (?:one|set|sæt))?(?!\p{L})/iu, ' ').replace(/\s+(?=,)|^\s+/gu, '');
  // about a set that is logged already, and quick-sets.ts could not tell which: never a new one
  if (/^(?:no|nej|nope|sorry|undskyld|actually|faktisk)(?!\p{L})|(?<!\p{L})(?:(?:on|in|for|på|i) (?:that|this|the last|my last|den|det|sidste|den sidste|det sidste)(?: (?:one|set|sæt|der))?)(?:[.!\s]*$|,)/iu.test(text) && /\d/u.test(text)) return sure || !open || FOOD.test(text) ? undefined
    : say(c, 'Which set is that? Tap it in the workout to change it, or say it with its numbers, like “80 kg for 8”.', 'Hvilket sæt er det? Tryk på det i træningen for at rette det, eller sig det med tallene, f.eks. “80 kg for 8”.');
  if (/^(?:(?:the|my|and|og|den|mit) )?(?:next|næste|skip|spring)\s/iu.test(text)) return sure ? undefined : gymWords(c, text, !!open);
  const told = ONE_REP.test(text) ? undefined : together(c, text);
  if (!told && !(ONE_REP.test(text) && lastDone)) return sure ? undefined : gymWords(c, text, !!open);
  const at = open && currentSlot(records, open.id), known = told?.name ? named(records, told.name, open?.id, c.now) : undefined;
  // "no" is no Nordic curl, and a "latte" no lat pulldown: nothing but a word that is something else before it is half a lift's name
  if (known && !/\d/u.test(text) && told!.name && !tokens(told!.name).every((w) => tokens(`${exerciseInfo(known, records).name} ${exerciseInfo(known, records).nameDa ?? ''}`).some((o) => same(o, w)))
    && (/^(?:no|nope|nah|nej|yes|yep|yeah|ja|jo|ok|okay)$/iu.test(told!.name) || named1(told!.name, records, c.now))) return;
  // the set done last, by a tap as well as by a word: "one more" is about that one, also when its sets are all done and another is next
  const newest = told?.more && open ? setsOf(records, open.id).flatMap((g) => g.sets).filter((s) => s.done).sort((a, b) => b.done!.at - a.done!.at)[0] : undefined;
  const lift = known ?? (told?.name ? undefined : (last?.kind === 'set' && ONE_REP.test(text) ? slotLift(records, last.slotId) : newest ? slotLift(records, newest.slotId) : at?.slot.exerciseId));
  const x = lift ? exerciseInfo(lift, records) : undefined, here = !!lift && !!open && setsOf(records, open.id).some((g) => g.slot.exerciseId === lift);
  // "wrestling 90" is a practice
  if (told?.name && sportNamed(told.name) && !told.pairs.length && !told.sets && told.kg === undefined) return;
  if (told?.long && !(x && ['duration', 'distance'].includes(x.logType))) return;
  // "bench" and nothing more, with no workout running
  if (!sure && !open && told?.name && lift && x && x.logType !== 'duration' && !told.bare.length && !told.reps.length && !told.pairs.length && told.kg === undefined && text.trim().split(/\s+/u).length <= 4 && !told.long) return say(c, `How many reps was that on ${exerciseName(x, 'en')}${x.logType === 'bodyweightReps' ? '? Say it like “8 reps”.' : ', and with how much? Say it like “60 kg for 8”.'}`, `Hvor mange gentagelser blev det i ${exerciseName(x, 'da')}${x.logType === 'bodyweightReps' ? '? Sig det f.eks. som “8 gentagelser”.' : ', og med hvor meget? Sig det f.eks. som “60 kg for 8”.'}`);
  if (told?.name && !lift) return sure || !(told.reps.length || told.pairs.length || told.kg !== undefined || told.sets) || !gymLike(told, !!open) ? (sure ? undefined : gymWords(c, text, !!open)) : say(c, `Which exercise was that? I don’t know “${told.name}”.`, `Hvilken øvelse var det? Jeg kender ikke “${told.name}”.`);
  // the weights around it: what is planned, what was done today and last time
  const mine = lift && open ? setsOf(records, open.id).filter((g) => g.slot.exerciseId === lift).flatMap((g) => g.sets) : [], done = mine.filter((s) => s.done && s.type === 'working').sort((a, b) => b.done!.at - a.done!.at)[0]?.done;
  const plan = mine.find((s) => !s.done && !s.skipped && s.type === 'working')?.planned, about = [done?.kg, ...mine.map((s) => s.planned?.kg)].filter((k): k is number => !!k), near = (k: number) => about.some((y) => Math.abs(k - y) <= 0.4 * y);
  if (ONE_REP.test(text)) {
    const reps = (lastDone!.reps ?? 0) + 1;
    return sure || !lift || reps < 2 ? undefined : say(c, `Shall I log ${inWords({ ...lastDone!, reps }, 'en', x!.logType === 'bodyweightReps')}, one more than the last?`, `Skal jeg logge ${inWords({ ...lastDone!, reps }, 'da', x!.logType === 'bodyweightReps')}, en mere end sidst?`, [{ how: 'offer', name: 'log_sets', exercise: lift, sets: 1, reps, kg: lastDone!.kg ?? 0, day: c.today }]);
  }
  const t = told!, free = x?.logType === 'bodyweightReps', base = done?.kg ?? plan?.kg;
  const lone = !t.reps.length && !t.pairs.length && t.kg === undefined && t.side === undefined && !t.bar && !t.own && !t.sets && t.by === undefined && !t.same;
  if (x && ['duration', 'distance'].includes(x.logType)) return sure || (!t.answers && !t.name && !t.long) ? undefined : say(c, `${exerciseName(x, 'en')} is counted in ${x.logType === 'duration' ? 'seconds' : 'metres'}. Those go in on the workout itself, or afterwards in Your log.`, `${exerciseName(x, 'da')} tælles i ${x.logType === 'duration' ? 'sekunder' : 'meter'}. Det skrives på selve træningen, eller bagefter i Din log.`);
  // nothing said but a number or a name: only in a workout, or as the answer to a question, is that about a set
  if (!open && !t.answers && lone && !(t.name && t.bare.length)) return sure ? undefined : gymWords(c, text, false);
  // which of two is the weight: the one near what he lifts, else the big one. Nobody does 130 reps with 8 kg
  const which = ([a, b, clear]: [number, number, boolean]): { kg: number; reps: number } | undefined => {
    if (clear) return { kg: a, reps: b };
    const fits = [[a, b], [b, a]].filter(([k, r]) => near(k) && r <= 50 && Number.isInteger(r));
    if (fits.length === 1) return { kg: fits[0][0], reps: fits[0][1] };
    const [big, small] = a > b ? [a, b] : [b, a];
    return big > 30 && small <= 30 && Number.isInteger(small) ? { kg: big, reps: small } : undefined;
  };
  const kilos = (k: number) => (t.unit === 'lb' ? Math.round(k * 0.45359237 * 100) / 100 : k);
  let kg = t.kg ?? (t.side !== undefined ? t.side * 2 + (x?.equipment[0] === 'barbell' ? BAR / (t.unit === 'lb' ? 0.45359237 : 1) : 0) : t.bar ? BAR : t.own ? 0 : undefined), reps = [...t.reps], sets: { kg: number; reps: number }[] | undefined;
  if (t.by !== undefined && !base) return sure ? undefined : unsure(c, t, x);
  if (t.by !== undefined && base) kg = base + t.by; else if (t.same && base) kg = base;
  if (t.pairs.length) {
    const read = t.pairs.map(which);
    if (read.some((r) => !r) || (t.sets && read.length > 1)) return sure ? undefined : unsure(c, t, x);
    sets = (read as { kg: number; reps: number }[]).flatMap((r) => Array<typeof r>(t.sets ?? 1).fill(r));
    // "60 for 8, 7, 6", and "3 sets at 60 for 8, 8 and 7": then each of them is one
    if (t.sets && (reps.length || t.bare.length)) sets = [sets[0]];
    if (reps.length || t.bare.length) sets.push(...[...reps, ...t.bare].map((r) => ({ kg: sets!.at(-1)!.kg, reps: r })));
    if (t.sets && sets.length !== t.sets) return sure || !x ? undefined : eachSet(c, t.sets);
  } else {
    for (const b of t.bare) {
      if (kg === undefined && (reps.length || near(b) || (b > 30 && !free) || !Number.isInteger(b)) && t.bare.length <= 2) kg = b;
      else if (!reps.length && Number.isInteger(b)) reps = [b];
      else return sure ? undefined : unsure(c, t, x);
    }
    // "3 sets, 8 and 7": one of them wasn't said
    if (t.sets && reps.length > 1 && reps.length !== t.sets) return sure || !x ? undefined : eachSet(c, t.sets);
    if (reps.length && kg !== undefined) sets = reps.flatMap((r) => Array<{ kg: number; reps: number }>(t.sets && reps.length === 1 ? t.sets : 1).fill({ kg: kg!, reps: r }));
  }
  if (!sets && reps.length && kg === undefined && (free || (plan?.kg ?? done?.kg) !== undefined) && lift) {
    // "12 pull ups": as many as said, with the belt or the weight the plan has, which quick-sets.ts knows about
    if (running && here && reps.length === 1 && (t.sets ?? 1) === 1) { const r = again(`${reps[0]} reps`); if (r) return r; }
    sets = reps.flatMap((r) => Array<{ kg: number; reps: number }>(t.sets && reps.length === 1 ? t.sets : 1).fill({ kg: free && !here ? 0 : plan?.kg ?? done?.kg ?? 0, reps: r }));
  }
  if (sets?.some((s) => s.reps < 1 || s.reps > 200 || s.kg > 1000 || s.kg < 0)) return sure ? undefined : unsure(c, t, x);
  if (sets && sets.length <= 10 && lift && x) return save(sets.map((s) => ({ ...s, kg: kilos(s.kg) })));
  if (sure) return;
  // one thing is missing: that is the question
  if (!lift) return say(c, `${open ? '' : 'No workout is running. '}Which exercise was that? ${sets || reps.length ? 'Say its name.' : 'Say it like “bench 80 for 8”.'}`, `${open ? '' : 'Der er ingen træning i gang. '}Hvilken øvelse var det? ${sets || reps.length ? 'Sig navnet.' : 'Sig det f.eks. som “bænk 80 for 8”.'}`);
  const name = exerciseName(x!, lang);
  if (kg !== undefined) return say(c, `How many reps was that on ${name}, with ${fmtNum(kg, 'en', 2)} ${t.unit ?? 'kg'}?`, `Hvor mange gentagelser blev det i ${name}, med ${fmtNum(kg, 'da', 2)} ${t.unit ?? 'kg'}?`);
  if (reps.length) return say(c, `What weight was that on ${name}? Say it with the reps, like “20 kg for ${reps.join(', ')}”.`, `Hvilken vægt var det i ${name}? Sig den med gentagelserne, f.eks. “20 kg for ${reps.join(', ')}”.`);
  return say(c, `How many reps was that on ${name}${free ? '' : ', and with how much'}? Say it like “${free ? '8 reps' : '60 kg for 8'}”.`, `Hvor mange gentagelser blev det i ${name}${free ? '' : ', og med hvor meget'}? Sig det f.eks. som “${free ? '8 gentagelser' : '60 kg for 8'}”.`);

  /** the plain line, read by the one that knows what comes next in the workout */
  function again(plain: string): ModelReply | undefined {
    const line = `${plain}${t.rpe && t.rpe >= 5 ? ` rpe ${t.rpe}` : ''}`, r = fullSet(records, c.talk, line, c.now, c.today, { da, noKey: c.noKey, lift: lift! });
    return r && ('say' in r ? r : localSetReply(records, c.talk, r.text, c.now, da, r.lift ?? lift!));
  }
  function save(list: { kg: number; reps: number }[]): ModelReply | undefined {
    const first = list[0], name = exerciseName(x!, lang), n = list.length, rows = list.map((s) => ({ name: 'log_sets' as const, exercise: `${lift}${t.warm ? ' warm-up' : ''}`, sets: 1, reps: s.reps, kg: s.kg, day: c.today }));
    const same = list.every((s) => s.kg === first.kg && s.reps === first.reps), joined = same ? [{ ...rows[0], sets: n }] : rows;
    const what = same ? `${n > 1 ? `${n} ${da ? 'sæt med' : 'sets of'} ` : ''}${t.warm ? (da ? 'opvarmning ' : 'warm-up ') : ''}${inWords({ kg: first.kg || undefined, reps: first.reps }, lang, free)}` : '';
    if (here) {
      const number = t.nth === undefined ? undefined : mine.filter((s) => s.type === 'working' && !s.skipped)[t.nth - 1];
      // set 1 is done already: these numbers are for that one, and which is meant is asked
      if (number?.done) return sure ? undefined : say(c, `Set ${t.nth} is logged already. To change it, say “no, ${inWords({ kg: first.kg || undefined, reps: first.reps }, 'en')}” right after it, or tap it in the workout.`, `Sæt ${t.nth} er allerede logget. Vil du rette det, så sig “nej, ${inWords({ kg: first.kg || undefined, reps: first.reps }, 'da')}” lige efter, eller tryk på det i træningen.`);
      if (running && n === 1 && first.kg && !t.warm && !(t.more && !plan)) { const r = again(`${t.unit === 'lb' ? `${Math.round(first.kg / 0.45359237)} lb` : `${first.kg} kg`} for ${first.reps}`); if (r) return r; }
      if (list.every((s) => !s.kg || !about.length || near(s.kg) || t.warm)) return say(c, n === 1 ? 'Set saved.' : 'Sets saved.', n === 1 ? 'Sættet er gemt.' : 'Sættene er gemt.', joined.map((a) => ({ how: 'do' as const, ...a })));
      if (sure || !same) return sure ? undefined : unsure(c, t, x);
      return say(c, setDoubt(first, done ?? { kg: about[0] }, name, 'en', n, free), setDoubt(first, done ?? { kg: about[0] }, name, 'da', n, free), [{ how: 'offer', ...joined[0] }]);
    }
    if (sure) return;
    if (!same) return say(c, `${open ? `${name} isn’t in this workout` : 'No workout is running'}, so one kind of set at a time, please: like “${name.toLowerCase()} ${inWords({ kg: first.kg || undefined, reps: first.reps }, 'en')}”.`, `${open ? `${name} er ikke med i den her træning` : 'Der er ingen træning i gang'}, så sig én slags sæt ad gangen, f.eks. “${name.toLowerCase()} ${inWords({ kg: first.kg || undefined, reps: first.reps }, 'da')}”.`);
    return open ? say(c, `${name} isn’t in this workout. Shall I add it, with ${what}?`, `${name} er ikke med i den her træning. Skal jeg lægge den ind, med ${what}?`, [{ how: 'offer', ...joined[0] }])
      : say(c, `No workout is running. Shall I save ${name}, ${what}, as done today?`, `Der er ingen træning i gang. Skal jeg gemme ${name}, ${what}, som taget i dag?`, [{ how: 'offer', ...joined[0] }]);
  }
}

const slotLift = (records: AnyRecord[], slotId: string) => { const s = records.find((r) => r.id === slotId); return s?.kind === 'slot' ? s.exerciseId : undefined; };
/** The lift a name means: one of this workout first, and then any the app knows for sure. */
function named(records: AnyRecord[], said: string, open: string | undefined, now: number): string | undefined {
  const got = findExercise(records, said), any = 'id' in got ? got.id : undefined, here = open ? liftIn(records, said, now) : undefined;
  return here ?? any;
}
/** "2 dogs" is no set; "12 dragon flags" is, in a workout. A weight or sets with it make it one anywhere. */
const gymLike = (t: Told, open: boolean) => open || t.sets !== undefined || t.pairs.length > 0 || (t.kg !== undefined && t.reps.length > 0);
const eachSet = (c: LocalContext, n: number): ModelReply => say(c, `How many reps was it in each of the ${n} sets? Say them in a row, like “8, 8, 7”.`, `Hvor mange gentagelser blev det i hvert af de ${n} sæt? Sig dem efter hinanden, f.eks. “8, 8, 7”.`);
const unsure = (c: LocalContext, t: Told, x?: ExerciseInfo): ModelReply => {
  const name = x && t.name ? exerciseName(x, c.lang).toLowerCase() : '';
  return say(c, `Which number is the weight? Say it like “${name ? `${name} ` : ''}20 kg for 5”${name ? '' : ', with the exercise if it isn’t the next one'}.`, `Hvilket tal er vægten? Sig det f.eks. som “${name ? `${name} ` : ''}20 kg for 5”${name ? '' : ', og sig øvelsen med, hvis det ikke er den næste'}.`);
};
/** Said about training, with nothing in it that can be saved: what to say instead, never the form for a key. */
function gymWords(c: LocalContext, text: string, open: boolean): ModelReply | undefined {
  // "next one 85 for 6": not done yet, so nothing is written down
  if (open && /^(?:(?:the|my|and|og|den|mit) )?(?:next|næste)(?: (?:one|set|sæt))?[\s,:]+.*\d/iu.test(text)) return say(c, 'Go for it. Tell me when it’s done, with the numbers you got.', 'Kom så. Sig til, når det er taget, med de tal du fik.');
  if (open && /^(?:skip|spring) /iu.test(text)) return say(c, 'I can’t skip a set. Go on with the next one, and say its name with it, like “bench 80 for 8”.', 'Jeg kan ikke springe et sæt over. Gå videre med det næste, og sig navnet med, f.eks. “bænk 80 for 8”.');
  if (text.length > 80 || /\?/u.test(text) || !GYM.test(text) || NOT_NOW.test(text) || !/\d|(?<!\p{L})(?:did|done|do|trained|lifted|went|was|had|finished|more|mere|lavede|trænede|trænet|løftede|færdig|taget|tog|var|spring|sets?|sæt)(?!\p{L})/iu.test(text)) return;
  return open ? say(c, 'What did you lift? Say it like “80 kg for 8”, with the exercise if it isn’t the next one.', 'Hvad løftede du? Sig det f.eks. som “80 kg for 8”, og sig øvelsen med, hvis det ikke er den næste.')
    : say(c, 'What did you do? Say one exercise at a time, like “bench 3 sets of 80 kg for 8”.', 'Hvad lavede du? Sig én øvelse ad gangen, f.eks. “bænk 3 sæt med 80 kg for 8”.');
}
