/**
 * What somebody's own words hold in the first talk, read on the phone (local-first-talk.ts): days, sports, how long, where,
 * how long they have lifted, what hurts, a name, a goal. Each reader looks at any sentence, not only at the answer to its own
 * question, because people tell things when they think of them.
 */
import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { Access, StarterAnswers } from '../engine/starter';
import type { ActivityType } from '../engine/model';
import { sportNamed, sportText } from '../engine/week-words';
import { QUESTIONS } from './first-questions';
import { timeIn } from './plan-words';

export const is = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu');
const DAY_WORDS = ['sun(?:day)?s?|søn(?:dag(?:en?|ene)?)?', 'mon(?:day)?s?|man(?:dag(?:en?|ene)?)?', 'tue(?:s|sday)?s?|tir(?:sdag(?:en?|ene)?)?', 'wed(?:nesday)?s?|ons(?:dag(?:en?|ene)?)?', 'thu(?:rs|rsday)?s?|tor(?:sdag(?:en?|ene)?)?', 'fri(?:day)?s?|fre(?:dag(?:en?|ene)?)?', 'sat(?:urday)?s?|lør(?:dag(?:en?|ene)?)?'].map(is);
export const weekdays = (text: string) => DAY_WORDS.flatMap((re, d) => (re.test(text) ? [d] : []));
const A_DAY = `(?:${DAY_WORDS.map((re) => re.source).join('|')})`;
/** "not wednesday", "any day but friday", "ikke om onsdagen" */
const NOT_ON = new RegExp(`(?:(?<!\\p{L})(?:not|except|excluding|day but|ikke|undtagen|pånær|bortset fra)|n['’]t)\\s+(?:(?:on|om|for|do|a|i)\\s+)*${A_DAY}(?:\\s+(?:or|and|og|eller)\\s+${A_DAY})*`, 'giu');
export const daysOff = (text: string) => weekdays((text.match(NOT_ON) ?? []).join(' '));
export const ANY_DAY = /(?<!\p{L})(?:every ?day|any ?day|all days|hver dag|alle dage)(?!\p{L})/iu;
export const LIFTS = is('lift\\p{L}*|gym|weights|strength|styrke\\p{L}*|vægte|center|fitness|workouts?');
/** the tap, or their own word for it */
export const SKIPS = /^\P{L}*(?:(?:let['’]?s )?skip|pass|next(?: question| one)?|move on|spring|næste|videre|gå videre)(?!\p{L})[^.?!]{0,20}[.!]*$/iu;
export const UNSURE = /^\P{L}*(?:i (?:don['’]?t|do not) (?:know|care)|not sure|idk|no idea|(?:it )?doesn['’]?t matter|whatever|(?:det )?ved (?:det |jeg )?ikke|(?:det er )?lige ?meget)(?!\p{L})/iu;
export const NO = /^\W*(?:no|nope|none|nothing|never|nah|nej|ingen(?:ting)?|intet|aldrig|der sker ikke noget)(?!\p{L})/iu;
/** "no, nothing at all", and not "no squats" or "no, but exams in january" */
export const onlyNo = (text: string) => NO.test(text) && /^(?:(?:no|nope|none|nothing|never|nah|not|at|all|really|right|now|thanks|hurts|coming|up|reminder|nej|ingen(?:ting)?|intet|aldrig|slet|ikke|tak|noget|der|sker|gør|ondt|lige|nu|påmindelse)(?!\p{L})\P{L}*)+$/iu.test(text.replace(/^\P{L}+/u, ''));
/** "yes" to a question that wants more than that */
export const onlyYes = (text: string) => /^\P{L}*(?:yes|yeah|yep|sure|ok(?:ay)?|please|ja|jo|gerne|fint)(?:\P{L}+(?:please|sure|of course|tak|gerne|da))*\P{L}*$/iu.test(text);
/** A sport inside a sentence: "running is in your week", not "run is". */
export const sportSaid = (t: ActivityType, lang: 'en' | 'da') => (lang === 'en' ? ({ run: 'running', walk: 'walking', cycle: 'cycling', swim: 'swimming', hike: 'hiking' } as Partial<Record<ActivityType, string>>)[t] : undefined) ?? sportText(t, lang);
/** "at 19", "kl. 18.30", "7 pm" */
export const clock = (text: string) => { const m = /(?<!\p{L})(?:at|kl\.?|around|ved)\s*(\d{1,2})(?![\d:.]\d)\s*(pm)?|(?<!\d)(\d{1,2})\s*(am|pm)(?!\p{L})/iu.exec(text), h = m && Number(m[1] ?? m[3]) + (/pm/iu.test(m[2] ?? m[4] ?? '') && Number(m[1] ?? m[3]) < 12 ? 12 : 0); return timeIn(text) ?? (h && h < 24 ? `${String(h).padStart(2, '0')}:00` : undefined); };

/** When it ends: "18.30 to 20" is until 20:00. */
export const untilIn = (text: string) => { const m = /\d\s*(?:to|until|till?|-|–)\s*(\d{1,2})(?:[.:](\d{2}))?(?![\d:.]\d|\d|\s*(?:min|kg|hours?|timer?))/iu.exec(text); return m && Number(m[1]) < 24 ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : undefined; };

/** The sports in "football tuesdays at 19 and swimming on friday", each with its days. */
export const sportsIn = (text: string) => text.split(/[,;.\n](?!\d)|(?<!\p{L})(?:and|og)(?!\p{L})/u).reduce<{ sport: string; days: number[]; time?: string }[]>((out, part) => {
  const sport = sportNamed(part), days = weekdays(part), bare = /(?<![\d:.])([6-9]|1\d|2[0-2])(?![\d:.]|\s*(?:min|km|h))/u.exec(part)?.[1], time = clock(part) ?? (bare && days.length ? `${bare.padStart(2, '0')}:00` : undefined);
  if (sport) out.push({ sport, days, ...(time ? { time } : {}) });
  // the match is on a day and at a time of its own
  else if (out.length && days.length && is('match(?:es)?|games?|kamp(?:e|en)?').test(part)) out.push({ sport: out.at(-1)!.sport, days, ...(time ? { time } : {}) });
  // "wrestling monday, gym wednesday": the days after that are not the sport's
  else if (LIFTS.test(part)) out.push({ sport: '', days: [] });
  else if (out.length) { const last = out.at(-1)!; last.days.push(...days); if (time) last.time ??= time; }
  return out;
}, []).filter((x) => x.sport);
/** The days of a sport the app has no name for: "floorball tuesday and thursday 20:00", after they said they play one. */
export const otherDays = (text: string) => (sportsIn(text).length ? [] : weekdays(text.split(/[,.;\n](?!\d)/u).filter((x) => !LIFTS.test(x)).join(' ')));
/** "every day", "three times a week": which weekdays, or how many when they don't say which. A sport's own days are not for lifting. */
export function daysOf(text: string): number[] | number | undefined {
  const off = daysOff(text), busy = new Set(sportsIn(text).flatMap((x) => x.days)), named = weekdays(text.replace(NOT_ON, ' ')).filter((d) => !busy.has(d));
  if (named.length) return named;
  // free every day is no wish to lift every day
  if (ANY_DAY.test(text)) return off.length ? [1, 3, 5, 6, 2, 4].filter((d) => !off.includes(d)).slice(0, 3) : 3;
  if (is('weekends?|weekenden?').test(text)) return [6, 0];
  if (is('weekdays?|hverdagen?|hverdage').test(text)) return [1, 2, 3, 4, 5];
  return Number(/(?<![\d:.])([1-6])(?![\d:.])/u.exec(text)?.[1] ?? ['one|once|én|en gang|en dag', 'two|twice|to gange|to dage|^to$', 'three|tre', 'four|fire', 'five|fem', 'six|seks'].findIndex((w) => is(w).test(text)) + 1) || undefined;
}
/** Sentences and halves of them without the ones about a sport: "wrestling monday 18.30, otherwise an hour" is "otherwise an hour". */
const besideSport = (text: string) => text.split(/[,;!?\n]|\.(?!\d)/u).filter((x) => !sportNamed(x)).join(', ');
/** How long a workout may take. A clock time is no length: "18.30" is not 18 minutes. `asked`: a bare number is one too. */
export function minutesIn(text: string, asked = false): number | undefined {
  const said = besideSport(text).replace(/\d{1,2}[.:]\d{2}/gu, ' ');
  if (/hour and a half|one and a half hours?|1[.,]5\s*(?:h|t)|halvanden time|en og en halv time/iu.test(besideSport(text))) return 90;
  if (/half (?:an? )?hour|halv(?:e)? time/iu.test(said)) return 30;
  if (/three quarters|tre kvarter/iu.test(said)) return 45;
  const min = /(\d{2,3})\s*-?\s*min/iu.exec(said)?.[1], hours = /(?<![\p{L}\d])(\d|an?|one|two|en|et|to)\s*(?:hours?|hrs?|h|timer?|t)(?!\p{L})/iu.exec(said)?.[1].toLowerCase();
  if (min) return Number(min);
  if (hours) return 60 * (Number(hours) || (/two|to/u.test(hours) ? 2 : 1));
  const bare = asked && !weekdays(said).length ? Number(/(?<!\d)(\d{2,3})(?!\d)/u.exec(said)?.[1]) : NaN;
  return bare >= 15 && bare <= 180 ? bare : undefined;
}
/** Where they train, when the words say so; `asked`: any word for it will do. */
export function placeIn(text: string, asked = false): { access: Access; bar: boolean } | undefined {
  const bar = /pull|chin|bar(?!\p{L})|stang/iu.test(text);
  if (is('(?:in|at|to|have|join\\p{L}*) (?:an? |the |my )?(?:\\p{L}+ )?gym|i (?:et |mit )?(?:fitness)?center(?:et)?|fitness ?world|puregym').test(text) || (asked && is('gym|center|centeret|fitness\\p{L}*').test(text))) return { access: 'fullGym', bar: true };
  if (!asked && !/at home|hjemme|outside|udenfor/iu.test(text)) return;
  const access: Access | undefined = is('barbell|vægtstang|stang').test(text) ? 'barbellHome' : /without|uden|outside|nothing|intet/iu.test(text) ? 'bodyweight' : is('weights?|vægte|dumbbells?|håndvægte?|kettlebells?').test(text) ? 'homeDumbbells' : asked && /home|hjemme/iu.test(text) ? 'bodyweight' : undefined;
  return access && { access, bar };
}
const YEARS = ['a year|one|et år|et års|et', 'two|to', 'three|tre', 'four|fire', 'five|fem', 'many years|mange år|ten|ti'];
/** How long they have lifted: "a year, maybe a bit more" is some, not a lot. */
export function experienceIn(level: string): StarterAnswers['experience'] {
  if (onlyNo(level) || /^\W*(?:not (?:really|much|yet)|ikke (?:rigtig|endnu|så meget))/iu.test(level)) return 'new';
  const years = Number(/(\d+)/u.exec(level)?.[1] ?? NaN) || YEARS.findIndex((w) => is(w).test(level)) + 1;
  if (/less|under|month|måned/iu.test(level) || !years) return !level || /less|under|month|måned|never|aldrig/iu.test(level) ? 'new' : 'some';
  return years > 3 || (years === 3 && /more|mere|over/iu.test(level)) ? 'experienced' : 'some';
}
/** "I've lifted for two years", "never been in a gym": told while something else was asked. */
/** "wrestling, and I have a match on 16 January" → "I have a match on 16 January": what comes up, told before it was asked. Only with
 * its date: a match every Sunday is the week, not a date. */
export const comesIn = (text: string) => text.split(/[.!?;\n]+(?:\s|$)|,\s+(?:(?:and|but|og|men)\s+)?|\s(?:and|but|og|men)\s+(?=(?:i|we|there|jeg|vi|der)(?!\p{L}))/iu).find((x) => /(?<!\p{L})(?:match(?:es)?|games?|tournaments?|competitions?|meet|race|marathon|exams?|trip|holiday|vacation|surgery|wedding|kamp|stævne|turnering|konkurrence|løb|eksamen|rejse|ferie|operation|bryllup)(?!\p{L})/iu.test(x)
  && /(?<!\p{L})(?:jan|feb|mar|apr|maj|may|jun|jul|aug|sep|sept|oct|okt|nov|dec|des)(?:\p{L}{2,7})?(?!\p{L})|\d{1,2}[/.]\d{1,2}|(?:next|in \p{L}+|in \d+|næste|om \p{L}+|om \d+) (?:weeks?|months?|uger?|måneder?|måned)(?!\p{L})/iu.test(x))?.trim();
export const levelTold = (text: string) => text.split(/[.!?;\n]/u).find((x) => /never (?:really )?(?:lift|train|been (?:in|to) a gym|done weights)|aldrig (?:rigtig )?(?:styrke)?trænet/iu.test(x) || (/lift|train|styrke|træn|gym/iu.test(x) && /(?<!\p{L})(?:\d{1,2}|a|one|two|three|four|five|many|et|to|tre|fire|fem|mange)\s+(?:years?|months?|års?|måneder)(?!\p{L})/iu.test(x) && !/ago|siden|used to/iu.test(x)))?.trim();

const COMPLAINS = /hurt|pain|injur|(?<!\p{L})sore|ache|aching|not (?:so |too |that |really )?(?:great|good)|n['’]t (?:so |too |that )?(?:great|good)|(?<!\p{L})bad(?!\p{L})|stiff|trouble|problem|surgery|operat|torn|weak|clicks|because of my|på grund af mi[tn]|(?<!\p{L})ondt|(?<!\p{L})øm|smert|skad|drille|dårlig|ikke (?:så |for )?god|stiv|slidt|knæk/iu;
const FINE = /(?<!not |ikke |n['’]t )(?:fine|okay|good now|better now|healed|har det fint|er god igen)/iu;
const JOINTS = [
  ['shoulder', 'shoulders?|skulder|skuldre\\p{L}*', 'your shoulder', 'din skulder'], ['back', 'back|ryg\\p{L}*|lænd\\p{L}*', 'your back', 'din ryg'], ['knee', 'knees?|knæ(?:et|ene)?', 'your knee', 'dit knæ'],
  ['', 'wrists?|håndled\\p{L}*', 'your wrist', 'dit håndled'], ['', 'elbows?|albue\\p{L}*', 'your elbow', 'din albue'], ['', 'hips?|hofte\\p{L}*', 'your hip', 'din hofte'], ['', 'neck|nakke\\p{L}*', 'your neck', 'din nakke'], ['', 'ankles?|ankel\\p{L}*', 'your ankle', 'din ankel'],
] as const;
export interface Pain { /** the joint the plan can work around; empty: only a note */ joint: '' | 'shoulder' | 'back' | 'knee'; en: string; da: string }
/** What hurts. While something else is asked a joint alone is not enough ("I want a bigger back"): the sentence has to complain. */
export const painsIn = (text: string, asked = false): Pain[] => {
  const about = text.split(/[.!?;\n]/u).filter((x) => !FINE.test(x) && (asked || COMPLAINS.test(x))).join('. ');
  return JOINTS.flatMap(([joint, re, en, da]) => ((asked || joint !== 'back' ? is(re) : /(?:my|lower|bad|the) back|n back|ryg|lænd/iu).test(about) ? [{ joint, en, da }] : []));
};
const NOT_FOR_ME: [RegExp, RegExp][] = [
  [/squat/iu, /squat/u], [/lunge|udfald/iu, /lunge|split-squat|step-up/u], [/deadlift|dødløft/iu, /deadlift|rdl/u], [/bench|bænk/iu, /bench-press/u], [/pull-? ?up|chin-? ?up/iu, /pull-up|chin-up/u],
  [/push-? ?up|armbøj/iu, /push-up/u], [/plank/iu, /^plank/u], [/leg press|benpres/iu, /^leg-press/u], [/(?<!\p{L})dips?(?!\p{L})/iu, /(?:^|-)dip$/u], [/overhead|shoulder press|skulderpres/iu, /overhead-press|shoulder-press|pike/u], [/hip thrust|glute bridge/iu, /thrust|glute-bridge/u], [/curls?(?!\p{L})/iu, /curl/u],
];
/** The exercises they can't stand or that hurt, as ids of the catalogue. */
export const unwanted = (text: string, asked = false): string[] => {
  const about = text.split(/[.!?;\n]/u).filter((x) => !/(?<!n['’]t )(?:love|enjoy|elsker)/iu.test(x) && (asked || COMPLAINS.test(x) || /hate|can['’]?t stand|don['’]?t like|hader|ikke fordrage|kan ikke lide/iu.test(x))).join('. ');
  return NOT_FOR_ME.flatMap(([said, ids]) => (said.test(about) ? [...CATALOG_BY_ID.keys()].filter((id) => ids.test(id)) : []));
};

const CALLED = /(?:^|[\s,.!])(?:my name is|my name['’]?s|name['’]?s|people call me|everyone calls me|call me|named|i['’]?m called|i go by|(?:jeg )?hedder|mit navn er|navnet er|de kalder mig|alle kalder mig|(?:du kan )?kalde? mig)\s+/iu;
/** A name out of "just call me jonas" or "Sofie, and I'm 31". Undefined when the words hold none: a sentence, a sport, a day. */
export function nameIn(said: string): string | undefined {
  const told = CALLED.exec(said), rest = told ? said.slice(told.index + told[0].length) : said.replace(/^(?:hi|hey|hej|yes|sure|well|ja|jo)[\s,!]+/iu, '').replace(/^(?:i[’']?m|i am|it[’']?s|this is|just|jeg er|det er|bare)\s+/iu, '');
  const name = rest.replace(/^(?:just|bare)\s+/iu, '').split(/[,.!;:\n(]|\s(?:and|but|it|so|or|please|thanks|og|men|så|eller|tak|jeg|i)(?:\s|$)/iu)[0].trim(), words = name.split(/\s+/u);
  if (words.length > 3 || !/^[\p{L}\s'’-]+$/u.test(name) || sportNamed(name) || LIFTS.test(name) || (words.length > 1 && weekdays(name).length)) return;
  // typed small, or shouted: a name begins with a capital; "McKay" and "AJ" stay as they are
  return name === name.toLowerCase() || (name === name.toUpperCase() && name.length > 3) ? name.toLowerCase().replace(/(?<=^|[\s-])\p{L}/gu, (x) => x.toUpperCase()) : name;
}

const AIMS = [/musc|musk|bigger|større|mass/iu, /strong|stærk|strength|styrke/iu, /fat(?!i)|fedt|lose|losing|weight|tabe|slank|lean|vægttab/iu, /fit(?!n)|shape|cardio|stamina|form|kondi/iu, /my sport|better at|faster|quicker|explosive|min sport|bedre til|hurtigere/iu, /feel|energy|bare have det|energi/iu];
export const saysAim = (text: string) => AIMS.some((re) => re.test(text));
/** What a goal means for the plan and the food, so the first answer is about theirs; `is`: which of the taps it was. */
export function goalMeans(said: string, is: (i: number) => boolean): [string, string] {
  // "I don't want to lose weight": no guessing which half they meant
  const no = /(?<!\p{L})(?:not|don['’]?t|without|ikke|uden)(?!\p{L})/iu.test(said), want = (i: number, re = AIMS[i]) => is(i) || (!no && re.test(said));
  const muscle = want(0), strong = want(1, /strong|stærk|strength|styrke|(?:lift|løfte?) (?:more|heavier|mere|tungere)/iu);
  if (want(2, /fat(?!i)|fedt|lose|losing|tabe|slank|lean|vægttab/iu)) return muscle || strong ? ['The food takes the fat off, and the lifting makes you stronger while it does.', 'Maden tager fedtet, og styrketræningen gør dig stærkere imens.'] : ['Losing fat is mostly the food. Lifting makes sure you keep the muscle.', 'Fedttab er mest maden. Styrketræning sørger for, at du beholder musklerne.'];
  if (muscle) return ['That takes hard sets and enough food.', 'Det kræver hårde sæt og mad nok.'];
  if (strong) return ['Then we build on the big lifts and add weight over time.', 'Så bygger vi på de store løft og lægger vægt på hen ad vejen.'];
  if (want(4)) return ['Then the lifting fits around your sport, not the other way round.', 'Så passer styrketræningen ind omkring din sport, ikke omvendt.'];
  if (want(3) || want(5)) return ['Then the best plan is a week you can keep.', 'Så er den bedste plan en uge, du kan holde.'];
  return ['Good. That decides the plan and the food.', 'Godt. Det bestemmer planen og maden.'];
}
/** What they are after, short enough to be read back to them: a long story becomes the wish in it. */
export function goalIn(said: string, lang: 'en' | 'da'): string {
  const small = (x: string) => x.replace(/^(?:well|so|okay|ok|hmm|altså|jo)[,\s]+/iu, '').replace(/^(?:(?:i(?:['’]d| would)? )?(?:really |just )?(?:want|wanna|like|need|hope)(?: to)?|my goal is(?: to)?|to|(?:jeg )?(?:vil|kunne|skal)(?: godt| gerne| bare)*|mit mål er(?: at)?|at)\s+/iu, '').replace(/[\s.!,]+$/u, '');
  const up = (x: string) => x.replace(/^\p{L}/u, (c) => c.toUpperCase());
  const picks = QUESTIONS.goal.picks!, taps = said.split(', '), all = [...picks.en, ...picks.da];
  if (taps.every((x) => all.includes(x))) return taps.map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(', ').replace(/, ([^,]*)$/u, `${lang === 'da' ? ' og' : ' and'} $1`);
  if (small(said).length <= 45 || (small(said).length <= 60 && !/[,.;]/u.test(small(said)))) return up(small(said));
  // the wish may stand in the middle: "I'm 90 kg and want to lose 10 kg before summer, I stopped playing ..."
  const wish = said.split(/[,.!?;\n]|(?<!\p{L})(?:and|og|but|men)\s+(?=(?:i |jeg )?(?:want|would|like|need|vil|kunne|skal)(?!\p{L}))/iu).map((x) => small(x.trim())).filter((x) => saysAim(x) && x.length <= 60).sort((a, b) => Number(/\d/u.test(b)) - Number(/\d/u.test(a)))[0];
  if (wish) return up(wish);
  const found = AIMS.flatMap((re, i) => (re.test(said) ? [picks[lang][i]] : [])).slice(0, 2);
  return found.length ? found.map((x, i) => (i ? x[0].toLowerCase() + x.slice(1) : x)).join(lang === 'da' ? ' og ' : ' and ') : up(small(said)).slice(0, 60).replace(/\s+\S*$/u, '…');
}
/** Their weight, in the middle of anything: "I'm 82 kg and want to lose fat". */
export const weightIn = (text: string) => /(?:weigh|vejer|i['’]?m|i am|jeg er)\D{0,20}(\d{2,3}(?:[.,]\d)?)\s*(?:kg|kilos?)(?!\p{L})/iu.exec(text)?.[1].replace(',', '.');

/** What they do all day, as far as it counts in the food: "I sit at a desk", "on my feet all day". */
export function dayKind(said: string): 'sits' | 'stands' | undefined {
  const not = "(?<!(?:not|n['’]t|never|hardly|ikke|aldrig|sjældent)\\s)(?<!\\p{L})";
  const sits = new RegExp(`${not}(?:sit(?:s|ting)?|sidder|desk|office|kontor(?:et|arbejde|job)?|student|study(?:ing)?|studerer|studerende)(?!\\p{L})`, 'iu').test(said);
  const stands = new RegExp(`${not}(?:on (?:my|their|your) feet|på benene|stand(?:s|ing)? (?:up )?(?:all|most|a lot)|står (?:op )?(?:hele|det meste|meget)|warehouse|lager(?:et|arbejde)?|construction|byggeplads(?:en)?|walk(?:s|ing)? (?:all|most|a lot)|går (?:hele|det meste|meget))(?!\\p{L})`, 'iu').test(said);
  return sits === stands ? undefined : sits ? 'sits' : 'stands';
}
