/**
 * The shortest things people say: "500", "28 min", "no, 6.5", "200 g of each", "the sauce was 100 g", "another one". None of them
 * says what it is about, so they are read against what was asked last or logged last (OnePlus, 28 Dec: every one of these ended in
 * "I can’t tell what that number is"). Only the words are read here; who they are about is known in local-log.ts,
 * corrections.ts and unread.ts.
 */
import { longhand, mergeDecimals, mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';

const E = '(?![\\p{L}\\p{N}])', NUM = '\\d+(?:[.,]\\d+)?';

/** "another one", "one more", "endnu en": the last thing once more, and never a food called ONE. */
const ONCE_MORE = "(?:(?:yet )?another|(?:one|1) more|en til|et til|1 til|endnu (?:en|et|1)|(?:en|et|1) mere)(?: (?:one|time|gang|of (?:those|them|that|the same)|af (?:dem|den|det|samme)))?";
const SAID_IT = "(?:(?:and|og|ok|okay|then|så|yeah|yes|ja|i|jeg|we|just|lige|also|også|have|har|['’]ve|i['’]ve|had|did|got|ate|drank|took|log|add|fik|tog|spiste|drak|snuppede)[\\s,]+)*";
const ANOTHER = new RegExp(`^${SAID_IT}${ONCE_MORE}(?:[\\s,]+(?:please|tak|thanks|now|nu|coach))*[\\s.!]*$`, 'iu');
export const anotherOne = (text: string): boolean => ANOTHER.test(text.trim());

/** How long, in minutes: "28 min", "an hour and a half", "6:30", "it took 28 minutes". A number alone counts in `bare`. */
export function minutesSaid(text: string, bare?: 'h' | 'min'): number | undefined {
  // "slept 7 hours" is a night and never how long the practice was
  if (bare === 'min' && /(?<!\p{L})(?:slept|sleep|sov|sovet|søvn)(?!\p{L})/iu.test(text)) return;
  let t = mergeDecimals(mergeNumberWords(longhand(text.normalize('NFKC').trim().toLowerCase()).replace(/[.!\s]+$/u, '').split(/\s+/u)).join(' '));
  t = t.replace(new RegExp(`^(?:(?:it|that|det) (?:took|was|lasted|tog|var|varede)(?: (?:me|mig))?|about|around|roughly|maybe|only|just|like|for|in|på|over|ca\\.?|cirka|omkring|måske|kun|lige|i got|i had|i slept|jeg fik|jeg sov|slept|sov|got|fik)${E}\\s*`, 'iu'), '');
  for (let was = ''; was !== t;) { was = t; t = t.replace(new RegExp(`^(?:about|around|roughly|maybe|only|just|like|for|ca\\.?|cirka|omkring|måske|kun|lige)${E}\\s*`, 'iu'), ''); }
  t = t.replace(/\s+(?:of )?(?:sleep|søvn|in total|i alt)$/u, '')
    .replace(/^(?:half an hour|a half hour|(?:en )?halv time)$/u, '30 min').replace(/^(?:a |en |et )?(?:quarter of an hour|kvarter)$/u, '15 min').replace(/^(?:three quarters of an hour|trekvart time)$/u, '45 min')
    .replace(/^halvanden(?: time)?$/u, '90 min').replace(/^(?:an?|one|en|1) (?:hour|time) (?:and a half|og en halv)$/u, '90 min').replace(/^(?:an?|one|en) (?=hour|time)/u, '1 ')
    .replace(/^(\d+) (hours?|timer?|h|t) (?:and a half|og en halv)$/u, '$1.5 $2').replace(/^(\d+)\s*(?:½|and a half|og en halv)(?=\s|$)/u, '$1.5');
  t = t.replace(/^(\p{L}+)(?=\s|$)/u, (w) => (['en', 'et', 'one'].includes(w) || NUMBER_WORDS[w] === undefined ? w : String(NUMBER_WORDS[w])));
  const clock = /^(\d{1,2}):(\d{2})(?:\s*(?:h|hours?|timer?|min|minutes|minutter))?$/u.exec(t);
  // "28:30" of a run is minutes and seconds, "1:30" and a night's "6:30" are hours
  if (clock) return bare === 'min' && Number(clock[1]) >= 5 ? Math.round(Number(clock[1]) + Number(clock[2]) / 60) : Number(clock[1]) * 60 + Number(clock[2]);
  const m = new RegExp(`^(${NUM})\\s*(?:(h|hrs?|hours?|t|timers?|time)(?:\\s*(?:and|og)?\\s*(\\d{1,2})\\s*(?:m|min|mins|minutes?|minut(?:ter)?)?)?|(m|min|mins|minutes?|minut(?:ter)?))?$`, 'u').exec(t);
  if (!m) return;
  const v = Number(m[1].replace(',', '.'));
  if (m[2]) return Math.round(v * 60) + Number(m[3] ?? 0);
  // "1.5" to how long a practice was is hours; nobody counts half minutes
  return m[4] ? Math.round(v) : bare === 'h' || (bare === 'min' && v < 5 && !Number.isInteger(v)) ? Math.round(v * 60) : bare ? Math.round(v) : undefined;
}

const LEAD = new RegExp(`^\\s*(?:(?:no|nope|nah|nej|næh|wait|vent|hold on|sorry|undskyld|oops|ups|hov|actually|faktisk|correction|rettelse|i mean[t]?|jeg mente|jeg mener)${E}[\\s,.:;!–-]*)+(?:(?:it|that) (?:was|is)${E}\\s*|det (?:var|er)${E}\\s*)?`, 'iu');
/** "no wait, 200 g skyr" is 200 g skyr, once it is known that nothing has to be put right. Nothing for "no thanks" and "no, stop". */
export function afterNo(text: string): string | undefined {
  const lead = LEAD.exec(text), rest = lead ? text.slice(lead[0].length).trim() : '';
  return rest && (/^(?:\d|half|halv|(?:an?|the|den|one|two|three|four|five|six|seven|eight|nine|ten|en|et|to|tre|fire|fem|seks|syv|otte|ni|ti|about|around|only|just|kun|ca|cirka)\s+\S|(?:i|jeg) (?:had|ate|drank|slept|ran|weigh|fik|spiste|drak|sov|løb|vejer)\s)/iu.test(rest) || NUMBER_WORDS[rest.toLowerCase().replace(/[.!]+$/u, '')] !== undefined) ? rest : undefined;
}

/** "the sauce was 100 g", "risen var 150 g": the amount first, as the readers know it. */
export function turned(text: string): string | undefined {
  const m = new RegExp(`^(?:(?:and|og|but|men|no|nej)[\\s,]+)*(?:(?:the|my|den|det|min|mit)\\s+)?(\\p{L}[\\p{L} '-]{1,40}?)\\s+(?:was|were|is|are|weighed|var|er|vejede)\\s+(?:(?:only|just|about|around|like|kun|bare|cirka|ca\\.?|omkring)\\s+)*(${NUM}\\s*(?:g|gr|gram|grams|ml|cl|dl|l)?)[.!\\s]*$`, 'iu').exec(text.trim());
  return m && !/^(?:it|that|this|there|which|what|i|you|det|den|der|weight|vægt|body ?weight)$/iu.test(m[1]) ? `${m[2]} ${m[1]}` : undefined;
}

/** Danish puts "the" on the end: "skyren", "brydningen" */
export const sameWord = (x: string, w: string) => x === w || (w.length >= 5 && w.length - x.length <= 3 && w.length > x.length && w.startsWith(x) && /^(?:e?n|e?t|ne|erne|er)$/u.test(w.slice(x.length)));
/** "sauce" and "saucen" of the "tomatsauce" */
const endOf = (x: string, w: string) => [w, w.replace(/[nt]$/u, ''), w.replace(/e[nt]$/u, '')].some((v) => v.length > 3 && x.length > v.length && x.endsWith(v));
/** The same line with their word for a food as the food has it: "150 g risen" → "150 g ris". */
export const asNamed = (text: string, names: string[]): string => {
  const own = tokens(names.join(' '));
  return text.split(' ').map((word) => { const w = word.toLowerCase(); return own.includes(w) ? word : own.find((x) => x.length > 2 && sameWord(x, w)) ?? own.find((x) => endOf(x, w)) ?? word; }).join(' ');
};

/** "200 g of each", "150 af hver", "100 g each": the amount, for all of them. */
export function ofEach(text: string): string | undefined {
  const m = /^(.*?\S)\s+(?:(?:of|af|for|til) )?(?:each(?: (?:one|of (?:them|those)))?|hver(?:t)?(?: af dem)?|both(?: of (?:them|those))?|begge(?: to| dele)?|every one)[.!\s]*$/iu.exec(text.trim());
  return m && /^(?:\d|half|an?\s|one|two|to\s|en\s|et\s|tre\s|halv)/iu.test(m[1].replace(/^(?:about|around|ca\.?|cirka|omkring|just|kun)\s+/iu, '')) ? m[1] : undefined;
}
