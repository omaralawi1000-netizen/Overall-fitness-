import { longhand, mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';
import { addDays, isDayKey, weekdayOf } from '../engine/time';

const months = [
  'january januar jan', 'february februar feb', 'march marts mar', 'april apr', 'may maj', 'june juni jun',
  'july juli jul', 'august aug', 'september sept sep', 'october oktober oct okt', 'november nov', 'december december dec',
];
const weekdays = ['sunday søndag', 'monday mandag', 'tuesday tirsdag', 'wednesday onsdag', 'thursday torsdag', 'friday fredag', 'saturday lørdag'];
const month = months.join(' ').split(' ').join('|');
const weekday = weekdays.join(' ').split(' ').join('|');
const count = '(?:\\d+|(?:' + Object.keys(NUMBER_WORDS).join('|') + ')(?:[ -](?:' + Object.keys(NUMBER_WORDS).join('|') + ')){0,2})';
const re = (pattern: string) => new RegExp('(?<![\\p{L}\\d])(?:' + pattern + ')(?![\\p{L}\\d])', 'giu');
const named = re('(?:(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?(' + month + ')\\.?|(' + month + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?)(?:,?\\s+(\\d{4}))?');
const offset = re('(?:for\\s+)?(' + count + ')\\s+(?:days? ago|dage? siden)|(?:in|om)\\s+(' + count + ')\\s+(?:days?|dage?)|(' + count + ')\\s+(?:days? from (?:now|today)|dage fra (?:nu|i dag))');
const week = re('(?:(last|next|this|sidste|næste|denne)\\s+)?(' + weekday + ')');
const period = 'weeks?|months?|years?|weekends?|spring|summer|winter|autumn|fall|uger?|måneder?|år|weekender?';
const broadMonth = months.flatMap(m => m.split(' ').slice(0, 2)).filter(m => m !== 'may').join('|');
const unknown = re([
  '(?:last|next|this|previous|earlier this|later this|sidste|næste|denne|i sidste|i næste)\\s+(?:' + period + ')',
  '(?:in|om|for|over the next)\\s+(?:' + count + '|a|an|en|et|a few|flere)\\s+(?:' + period + '|hours?|minutes?|timer|minutter)',
  '(?:' + period + ') (?:ago|siden)|(?:days?|dage) (?:ago|siden)',
  '(?:in|during|of|i)\\s+(?:' + month + ')|' + broadMonth,
  'recently|previously|forleden|for nylig|the other day|later today|senere i dag|christmas(?: eve)?|new year[’\\x27]?s eve|juleaften|nytårsaften',
  // A slash without a year can also mean a portion. Require a date preposition or the end of the phrase.
  '\\d{1,4}/\\d{1,2}/\\d{2,4}|(?:on|for|den|fra|på) \\d{1,2}/\\d{1,2}|\\d{1,2}/\\d{1,2}(?=\\s*[.!?]?$)',
  '\\d{1,2}[.-]\\d{1,2}[.-]\\d{2,4}|\\d{4}-\\d{1,2}-\\d{1,2}|on the \\d+(?:st|nd|rd|th)?|den \\d{1,2}\\.',
].join('|'));
/** "leftovers from yesterday": when it was made, not when it was eaten */
const LEFTOVERS = re('leftovers?|rester(?:ne)?|resten af'), MADE = re('from (?:yesterday|last night)|fra i (?:går|aftes)');
const marker = '\u0001';

export interface LogDate { day?: string; explicit: boolean; withoutDate: string }

/** Resolve dates for a past observation against the athlete's day. Leave an unsupported or future date unassigned. */
export function logDate(text: string, today: string): LogDate {
  const values: (string | undefined)[] = [];
  const take = (day?: string) => { values.push(day); return marker; };
  // "i mandags" is the Monday that has been
  let rest = longhand(text.normalize('NFKC')).replaceAll(marker, ' ').replace(re('i (mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)s'), 'sidste $1');
  if (rest.search(LEFTOVERS) >= 0) rest = rest.replace(MADE, ' ');
  rest = rest.replace(offset, (_, past: string, future: string, fromNow: string) => {
    const words = mergeNumberWords((past ?? future ?? fromNow).toLowerCase().split(/[ -]+/u), true);
    const days = NUMBER_WORDS[words[0]] ?? Number(words[0]);
    return take(words.length === 1 && Number.isSafeInteger(days) && days >= 0 && days < 10000 && (past || days === 0)
      ? addDays(today, -days) : undefined);
  });
  rest = rest.replace(re('later today|senere i dag|the day before yesterday|day before yesterday|(?:i )?forgårs|yesterday|last night|i går|i aftes|the day after tomorrow|day after tomorrow|(?:i )?overmorgen|tomorrow|i morgen|today|i dag'), match => {
    const w = match.toLowerCase();
    if (/before yesterday|forgårs/u.test(w)) return take(addDays(today, -2));
    if (/yesterday|last night|i går|i aftes/u.test(w)) return take(addDays(today, -1));
    return take(w === 'today' || w === 'i dag' ? today : undefined);
  });
  rest = rest.replace(re('\\d{4}-\\d{2}-\\d{2}'), date => take(date));
  rest = rest.replace(named, (_, d1: string, m1: string, m2: string, d2: string, year: string) => {
    const m = months.findIndex(group => group.split(' ').includes((m1 ?? m2).toLowerCase())) + 1;
    return take(`${year ?? today.slice(0, 4)}-${String(m).padStart(2, '0')}-${String(d1 ?? d2).padStart(2, '0')}`);
  });
  rest = rest.replace(week, (_, qualifier: string | undefined, value: string) => {
    const day = weekdays.findIndex(pair => pair.split(' ').includes(value.toLowerCase()));
    const q = qualifier?.toLowerCase(), back = (weekdayOf(today) + 7 - day) % 7;
    if (q === 'next' || q === 'næste' || ((q === 'this' || q === 'denne') && (day + 6) % 7 > (weekdayOf(today) + 6) % 7)) return take();
    return take(addDays(today, -(back || (q === 'last' || q === 'sidste' ? 7 : 0))));
  });
  rest = rest.replace(unknown, () => take());
  const withoutDate = rest.replace(new RegExp('(?:\\b(?:for|on|from|den|fra|på)\\s+)?' + marker, 'giu'), '').replace(/^[\s,:-]+|[\s,:-]+$/gu, '').replace(/\s+/gu, ' ').trim();
  const day = values.length ? values[0] : today;
  return { explicit: !!values.length, withoutDate, ...(day && isDayKey(day) && day <= today && values.every(value => value === day) ? { day } : {}) };
}

/** "put in the ham, the cheese was yesterday", "skyr, men bananen var i går, og en kop kaffe": the day goes with one part of the line, and only
 * someone who understands it knows which. At the front or the end of a plain list it goes with all of it. */
export function dayOfOnePart(text: string, today: string): boolean {
  if (!logDate(text, today).explicit) return false;
  const parts = text.normalize('NFKC').split(/[,;:.!…–—]+\s+|\s+(?:and|og|but|men|then|så|also|også|plus)\s+/iu).filter((x) => /[\p{L}\p{N}]/u.test(x)), dated = parts.map((x) => logDate(x, today).explicit);
  if (parts.length < 2) return false;
  const at = dated.indexOf(true), own = at >= 0 && /(?<!\p{L})(?:was|were|is|are|(?:it|that|those|they)['’]?s?|var|er|det|den|de)(?!\p{L})[^\d]*$/iu.test(parts[at]) && logDate(parts[at], today).withoutDate.split(/\s+/u).length <= 5 && at > 0;
  return dated.filter(Boolean).length > 1 || own || (at > 0 && at < parts.length - 1);
}

export const askLogDate = (da: boolean) => da ? 'Hvilken dato skal jeg bruge for registreringen? Skriv datoen for det, der er sket.' : 'Which date should I use for this entry? Give the date it happened.';
