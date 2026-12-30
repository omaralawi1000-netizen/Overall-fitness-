/**
 * When something is to happen, the way people say it: "at 5", "tomorrow morning", "in 20 minutes", "halv seks", "hver mandag kl. 20".
 * Everything else in the Coach reads what has been; this reads what is to come. A time that can mean two things comes back as both,
 * and is asked about. Answers are the phone's own clock, "2026-12-30T17:00".
 */
import { clocksIn } from '../engine/parse/clock';
import { NUMBER_WORDS } from '../engine/parse/words';
import { addDays, dayKeyAt, isDayKey, wallClock, weekdayOf } from '../engine/time';
import { daysIn, EVERY, type Lang, weekdays } from './plan-words';

export interface Now { today: string; now: number; tz: string; lang: Lang }
export type Said = { when: string; days?: number[]; /** he named no half of the day: the only one that fits */ took?: true } | { either: string[] } | { why: 'none' | 'passed' };

const pad = (n: number) => String(n).padStart(2, '0');
export const clockText = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
export const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
/** The phone's clock at a moment. */
export const wallOf = (ms: number, tz: string) => { const c = wallClock(ms, tz); return `${dayKeyAt(ms, tz)}T${pad(c.h)}:${pad(c.min)}`; };
/** So many minutes on, by the clock on the wall. */
export const plusMin = (wall: string, min: number) => { const t = minutesOf(wall.slice(11)) + min; return `${addDays(wall.slice(0, 10), Math.floor(t / 1440))}T${clockText(((t % 1440) + 1440) % 1440)}`; };
const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])', re = (s: string, f = 'iu') => new RegExp(`${L}(?:${s})${R}`, f);

const COUNT = '\\d+(?:[.,]\\d+)?|an?|en|et|one|two|to|three|tre|four|fire|five|fem|six|seks|seven|syv|eight|otte|ten|ti|fifteen|femten|twenty|tyve|thirty|tredive|forty|fyrre|half an?|en halv|halvanden|a couple of|et par';
const count = (s: string) => { const w = s.toLowerCase(); return /^(?:an?|en|et)$/u.test(w) ? 1 : /^(?:half an?|en halv)$/u.test(w) ? 0.5 : w === 'halvanden' ? 1.5 : /couple|par/u.test(w) ? 2 : w === 'to' ? 2 : NUMBER_WORDS[w] ?? Number(w.replace(',', '.')); };
const LENGTH = `(${COUNT})(?:(?<=\\d)\\s*|\\s+)(min(?:ute)?s?|minut(?:ter)?|m|hours?|hrs?|h|timer?|t)`;
/** "20 min", "half an hour", "1.5 hours" → minutes */
export function lengthIn(s: string): number | undefined {
  if (re('three quarters of an hour|trekvart(?: time)?').test(s)) return 45;
  if (re('an hour and a half|halvanden time').test(s)) return 90;
  const m = re(LENGTH).exec(s), more = m && re(`(?:and|og)\\s+(\\d+)\\s*min\\p{L}*`).exec(s.slice(m.index));
  return m ? Math.round(count(m[1]) * (/^[ht]/iu.test(m[2]) ? 60 : 1)) + (more && /^[ht]/iu.test(m[2]) ? Number(more[1]) : 0) : undefined;
}
/** "in an hour", "om en halv time": a time without a number in it. */
export const saysIn = (s: string): boolean => IN.test(s);
const IN = new RegExp(`${L}(?:in|om)\\s+(?:about |ca\\.? |cirka )?(?=(?:${LENGTH}|three quarters|trekvart)${R})`, 'iu');

const MONTHS = [['jan', 'januar', 'january'], ['feb', 'februar', 'february'], ['mar', 'marts', 'march'], ['apr', 'april'], ['maj', 'may'], ['jun', 'juni', 'june'], ['jul', 'juli', 'july'], ['aug', 'august'], ['sep', 'sept', 'september'], ['oct', 'okt', 'october', 'oktober'], ['nov', 'november'], ['dec', 'december']];
const MONTH = MONTHS.flat().sort((a, b) => b.length - a.length).join('|');
const DAY_MONTH = [re(`(?:d\\.?\\s*|den\\s+|the\\s+)?(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s*(?:of\\s+)?(${MONTH})\\.?`), re(`(${MONTH})\\.?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?![:.]\\d)`)];
const THE_FIFTH = new RegExp(`${L}(?:the (\\d{1,2})(?:st|nd|rd|th)|(?:d\\.|den) (\\d{1,2})\\.?)(?![\\d:])`, 'iu'), SLASH = /(?<!\d)(\d{1,2})\/(\d{1,2})(?!\d)/u;
const AHEAD = re(`(?:in|om)\\s+(${COUNT})\\s+(days?|dage?|weeks?|uger?)`);
/** The days a line names, today or later: also "in 3 days", "the 5th", "5. januar". */
export function daysAhead(s: string, today: string): string[] | undefined {
  const ahead = AHEAD.exec(s);
  if (ahead) return [addDays(today, Math.round(count(ahead[1]) * (/^(?:w|u)/iu.test(ahead[2]) ? 7 : 1)))];
  const next = (month: number | undefined, d: number) => {
    for (let k = 0; k < 24; k++) {
      const y = Number(today.slice(0, 4)) + Math.floor((Number(today.slice(5, 7)) - 1 + k) / 12), mo = (Number(today.slice(5, 7)) - 1 + k) % 12, day = `${y}-${pad(mo + 1)}-${pad(d)}`;
      if ((month === undefined || month === mo) && isDayKey(day) && day >= today) return [day];
    }
  };
  const [a, b] = DAY_MONTH.map((x) => x.exec(s)), named = a ? [a[2], a[1]] : b ? [b[1], b[2]] : undefined;
  if (named) return next(MONTHS.findIndex((m) => m.includes(named[0].toLowerCase())), Number(named[1]));
  const slash = SLASH.exec(s), only = THE_FIFTH.exec(s);
  if (slash) return next(Number(slash[2]) - 1, Number(slash[1]));
  const found = daysIn(s.replace(re('from now(?: on)?|fra nu af|(?:right )?now|nu', 'giu'), ' '), today);
  return found ?? (only ? next(undefined, Number(only[1] ?? only[2])) : undefined);
}

const WORKDAYS = re('(?:every |hver )?(?:weekdays?|week days?|workdays?|school ?days?|hverdage?|skoledage?)'), DAILY = re('every ?day|each day|daily|every (?:single )?(?:morning|afternoon|evening|night)|hver (?:eneste )?(?:dag|morgen|aften|eftermiddag|formiddag)|dagligt?'), WEEKENDS = re('(?:every |hver )(?:weekend)s?|weekends|i weekenderne');
/** The weekdays something comes back on, or nothing when it is only once. */
export function everyIn(s: string): number[] | undefined {
  if (WORKDAYS.test(s)) return [1, 2, 3, 4, 5];
  if (WEEKENDS.test(s)) return [6, 0];
  if (DAILY.test(s)) return [1, 2, 3, 4, 5, 6, 0];
  const wd = weekdays(s), many = re('(?:sun|mon|tues|wednes|thurs|fri|satur)days|(?:søn|man|tirs|ons|tors|fre|lør)dage').test(s);
  return wd.length && (many || EVERY.test(s)) ? [...wd].sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)) : undefined;
}

const MORNING = re('morning|mornin|om morgenen|(?:i )?morgen tidlig|i morges|morgenen|formiddag(?:en)?|hver morgen|(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag) morgen'), AFTERNOON = re('afternoon|eftermiddag(?:en)?'), EVENING = re('evening|tonight|night|aften(?:en)?|i aften|nat|natten|i nat');
const part = (s: string) => (AFTERNOON.test(s) ? 'afternoon' as const : EVENING.test(s) ? 'evening' as const : MORNING.test(s) ? 'morning' as const : undefined);
/** when he only says the part of the day */
const USUAL = { morning: 9 * 60, afternoon: 15 * 60, evening: 19 * 60 };
/** what stands around the time and isn't it: days and parts of the day */
const AROUND = re('every ?day|day after tomorrow|tomorrow|today|tonight|this|next|every|each|on|the|in|mornings?|afternoons?|evenings?|night|i overmorgen|i morgen|i dag|i aften|i eftermiddag|i nat|om morgenen|om aftenen|om eftermiddagen|om natten|om formiddagen|hver|dag|på|næste|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|(?:søn|man|tirs|ons|tors|fre|lør)dage?|morgen(?:en)?|aften(?:en)?|eftermiddag(?:en)?|weekdays?|hverdage?|please|tak|early|late|tidlig|sent|o[’\']?clock|sharp|præcis', 'giu');

interface Clock { min: number; /** he said which half of the day */ sure: boolean; end?: boolean }
/** The times of day in a line: "17:00", "5 pm", "half past five", "halv seks", "5 to 6.30". */
export function timesIn(said: string, lang: Lang): Clock[] {
  let s = ` ${said.normalize('NFKC').toLowerCase()} `.replace(/\d{4}-\d{2}-\d{2}t?/gu, ' ').replace(DAY_MONTH[0], ' ').replace(SLASH, ' ');
  if (re('noon|midday|mid-day|middag|kl\\.? 12').test(s) && !re('after ?noon|eftermiddag').test(s)) return [{ min: 720, sure: true }];
  if (re('midnight|midnat').test(s)) return [{ min: 1440, sure: true }];
  const p = part(s), zero = [...s.matchAll(/(?<!\d)(?:0\d|1[0-2])[:.][0-5]\d(?!\d)/gu)].map((m) => Number(m[0].slice(0, 2)) * 60 + Number(m[0].slice(3)));
  s = s.replace(/(?<!\d)(\d{1,2})\s*[-–]\s*(\d{1,2})(?!\d)/gu, '$1 to $2').replace(AROUND, ' ').replace(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:to|til|until|till|-|–)\s*(?=\d|kl)/gu, (m, h: string, min?: string) => (lang === 'da' ? `${h}${min ? `:${min}` : ''} til ` : m)).replace(/(?<!\p{L})(fem|ti|kvart|tyve) over (\p{L}+|\d+)/gu, (_, m: string, h: string) => `${h} ${{ fem: '05', ti: '10', kvart: '15', tyve: '20' }[m]}`).replace(/\s+/gu, ' ').trim();
  if (!s) return [];
  const danish = re('halv\\p{L}*|kvart|kl\\.?|klokken|over|et|tre|fire|fem|seks|syv|otte|ni|elleve|tolv|til').test(s), langs: Lang[] = danish ? ['da', 'en'] : re('half|quarter|past|two|three|four|five|six|seven|eight|nine|eleven|twelve').test(s) ? ['en', 'da'] : lang === 'da' ? ['da', 'en'] : ['en', 'da'];
  for (const l of langs) {
    const lead = l === 'da' ? 'kl. ' : 'at ', body = s.replace(l === 'da' ? /^(?:ved |kl\.? ?|klokken |omkring |fra )+/iu : /^(?:at |around |about |by |from |@ ?)+/iu, '');
    const found = clocksIn(`${lead}${body}`, l);
    const all = found.length ? found : clocksIn(s, l);
    if (!all.length) continue;
    return all.map((c) => {
      let min = c.h * 60 + c.min, sure = !!c.sure || min >= 780 || zero.includes(min);
      if (!sure && p) { sure = true; if (p === 'morning') min %= 720; else if (min < 720 && !(p === 'evening' && min < 5 * 60 && re('night|nat|i nat').test(said))) min += 720; }
      return { min, sure, ...(c.end ? { end: true } : {}) };
    });
  }
  return [];
}

/** From when he is up: nobody means three in the morning by "at 3". Something to be reminded of can be at 6:30, a practice hardly. */
const UP = 6 * 60, UP_FOR_PLANS = 7 * 60;
/** The two halves of the day a bare "at 5" can mean, without the one nobody is awake for. */
const halves = (min: number, up: number) => (min >= 720 && min < 780 ? [min] : [min, min + 720].filter((m) => m >= up && m < 1440));

/**
 * The moment a line names. `wake`: an alarm to get up by, so mornings come first. `day`: the day, when it was said apart from the time.
 */
export function readWhen(said: string, day: string, o: Now, how: { wake?: true; /** a time must be said, not only a part of the day */ exact?: true } = {}): Said {
  const all = `${said} ${day}`, now = wallOf(o.now, o.tz), wallDay = now.slice(0, 10);
  const soon = IN.exec(all);
  if (soon) { const m = lengthIn(all.slice(soon.index)); if (m) return { when: plusMin(now, m) }; }
  const days = everyIn(all), named = days ? undefined : daysAhead(day || said, o.today) ?? daysAhead(said, o.today), today = !!named && named[0] === o.today;
  const base = named ? (today ? wallDay : named[0]) : wallDay, weekday = named && !today ? false : !!named && weekdays(all).length > 0;
  let [t] = timesIn(said, o.lang);
  t ??= timesIn(day, o.lang)[0];
  if (!t) {
    const p = part(all);
    if (!p || how.exact) return { why: 'none' };
    const at = `${base}T${clockText(USUAL[p])}`;
    if (days) return { when: first(days, USUAL[p]), days };
    if (at > now) return { when: at, took: true };
    // "tonight", said at nine: in an hour
    return today || !named ? { when: plusMin(now.slice(0, 14) + pad(Math.ceil(Number(now.slice(14)) / 15) * 15 % 60), Number(now.slice(14)) > 45 ? 120 : 60), took: true } : { why: 'passed' };
  }
  const on = (d: string, min: number) => plusMin(`${d}T00:00`, min);
  function first(ds: number[], min: number) { for (let k = 0; ; k++) { const d = addDays(wallDay, k), w = on(d, min); if (ds.includes(weekdayOf(d)) && w > now) return w; } }
  const min = t.min, fits = (m: number): string | undefined => {
    if (days) return first(days, m);
    const w = on(base, m);
    if (w > now) return w;
    return weekday ? on(addDays(base, 7), m) : !named ? on(addDays(base, 1), m) : undefined;
  };
  const back = (w: string, more: object = {}): Said => ({ when: w, ...(days ? { days } : {}), ...more });
  if (t.sure) { const w = fits(min); return w ? back(w) : { why: 'passed' }; }
  if (how.wake) {
    const early = min % 720, morning = early >= 240 && min < 720, later = min < 720 ? min + 720 : min;
    if (min >= 720) return back(fits(min)!);
    // getting up at 7 is the morning, whenever it is said; "wake me at 5", said at three in the afternoon, may be a nap
    const nap = !named || today ? on(base, later) : undefined;
    if (nap && nap > now && nap <= plusMin(now, 180) && early < 360) return morning ? { either: [fits(early)!, nap] } : back(nap, { took: true });
    const w = fits(early);
    return morning ? (w ? back(w, { took: true }) : { why: 'passed' }) : { either: [w, fits(later)].filter((x): x is string => !!x) };
  }
  // today, and what is still to come today, before tomorrow
  // up in the night himself, he means the next one: "at 6:30", said at four
  if (!how.exact && !days && base === wallDay && min < UP_FOR_PLANS && now < on(base, min)) return back(on(base, min), { took: true });
  const could = halves(min, how.exact ? UP_FOR_PLANS : UP), still = could.map((m) => (days ? first(days, m) : on(base, m))).filter((w) => w > now);
  if (still.length === 1) return back(still[0], { took: true });
  // the next one that can still come, at any hour: the answer says which, so a wrong guess shows (Omar's test phone, 30 Dec)
  const nearest = !how.exact && !days && base === wallDay;
  if (still.length) return nearest ? back(still[0], { took: true }) : { either: still };
  if (named && !weekday) return { why: 'passed' };
  const next = could.map((m) => on(addDays(base, weekday ? 7 : 1), m));
  return next.length === 1 || (nearest && !weekday) ? back(next[0], { took: true }) : { either: next };
}

/** "18:30 to 20:00", "6 to 7:30", "at 18:30 for 2 hours": from and to, on one day; the end only when he said it. */
export function readSpan(said: string, day: string, o: Now): (Exclude<Said, { either: string[] } | { why: string }> & { end?: string }) | { either: string[] } | { why: 'none' | 'passed' } {
  const from = readWhen(said, day, o, { exact: true });
  const [, till] = timesIn(said, o.lang), long = IN.test(said) ? undefined : lengthIn(said.replace(IN, ''));
  if (!('when' in from)) {
    // "7 to 8:30 pm", "5 til 16:30": the end says which half the start is in
    if ('either' in from && till) { const fit = from.either.filter((w) => { const m = minutesOf(w.slice(11)); return till.sure ? till.min > m && till.min - m <= 720 : true; }); if (fit.length === 1 || (till.sure && fit.length)) return { when: fit.at(-1)!, end: endOf(fit.at(-1)!, till) }; }
    // "dentist at 10" is the morning and "at 2" the afternoon; seven, eight and nine can be either
    const likely = 'either' in from ? from.either.filter((w) => { const m = minutesOf(w.slice(11)); return m >= 600 && m < 1140; }) : [];
    if (likely.length !== 1) return from;
    return { when: likely[0], took: true, ...(long ? { end: plusMin(likely[0], long) } : {}) };
  }
  if (till) return { ...from, end: endOf(from.when, till) };
  return long ? { ...from, end: plusMin(from.when, long) } : from;
}
/** the first time after the start that the end can mean */
const endOf = (start: string, t: Clock): string => { const s = minutesOf(start.slice(11)), all = (t.sure ? [t.min] : [t.min % 720, (t.min % 720) + 720, (t.min % 720) + 1440]).map((m) => (m <= s ? m + 1440 : m)); return plusMin(`${start.slice(0, 10)}T00:00`, Math.min(...all)); };
