// A time of day inside a sentence, as it is said: "at half past four", "from six to seven thirty", "ved halv seks tiden".
export interface SaidClock { h: number; min: number; /** he said which half of the day */ sure?: true; /** where it stands in the text */ at: number; /** the other end of "from six to seven" */ end?: true }

const HOURS: Record<'en' | 'da', string[]> = {
  en: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'],
  da: ['et', 'to', 'tre', 'fire', 'fem', 'seks', 'syv', 'otte', 'ni', 'ti', 'elleve', 'tolv'],
};
const MINUTES: Record<string, number> = { five: 5, ten: 10, fifteen: 15, quarter: 15, twenty: 20, 'twenty five': 25, thirty: 30, half: 30, 'thirty five': 35, forty: 40, 'forty five': 45, fifty: 50, 'fifty five': 55, fem: 5, ti: 10, femten: 15, kvart: 15, tyve: 20, femogtyve: 25, tredive: 30, fyrre: 40, femogfyrre: 45 };
const word = (xs: string[]) => [...xs].sort((a, b) => b.length - a.length).join('|');
const HOUR = { en: `(?:${word(HOURS.en)}|\\d{1,2})`, da: `(?:${word(HOURS.da)}|\\d{1,2})` };
const MIN = `(?:${word(Object.keys(MINUTES).filter((x) => x !== 'half' && x !== 'quarter' && x !== 'kvart'))}|[0-5]\\d)`;
const E = '(?![\\p{L}\\d])', S = '(?<![\\p{L}\\d])', HUH = '(?:(?:like|about|around|maybe|roughly|cirka|ca\\.?|sådan|omkring|vel|nok|a|kl\\.?|klokken)\\s+)*';
/** past, to, half, hour, minutes, am or pm */
const TIME = {
  en: `(?:(?<add>five|ten|quarter|twenty|half)\\s+(?<way>past|to)\\s+|(?<half>half)\\s+)?(?<hour>${HOUR.en})(?:[:.](?<exact>[0-5]\\d)|\\s+(?<min>${MIN}))?\\s*(?<noon>am|pm|a\\.m\\.|p\\.m\\.)?(?:\\s*(?:o['’]?clock|ish))?${E}`,
  da: `(?:(?<add>fem|ti|kvart|tyve)\\s+(?<way>over|i)\\s+|(?<half>halv)\\s*)?(?<hour>${HOUR.da})(?:[:.](?<exact>[0-5]\\d)|\\s+(?<min>${MIN}))?(?:[\\s-]*tiden)?(?:\\s+(?:cirka|ca\\.?|agtigt))?${E}`,
};
const LEAD = { en: `${S}(?:at|around|from|was|were|is)\\s+${HUH}`, da: `${S}(?:ved|kl\\.?|klokken|omkring|fra|cirka|var|færdig)\\s+${HUH}` };
const DONE = `${S}(?:done|finished|over|færdig|slut)\\s+(?:(?:at|by|around|ved|kl\\.?|klokken|omkring)\\s+)?${HUH}`;
const TILL = { en: `\\s+(?:till?|until|to)\\s+${HUH}`, da: `\\s+(?:til|og til)\\s+${HUH}` };
/** What may follow a time. "at two eggs" is not one: a number with a thing after it counts the thing. */
const AFTER = /^\s*(?:$|[,.;!?]|(?:for|in|i|we|and|with|but|this|till?|until|to|om|jeg|vi|og|med|men|til|then|was|så|today|today's|yesterday)(?!\p{L}))/iu;

function read(m: RegExpExecArray, lang: 'en' | 'da'): { h: number; min: number; sure?: true } | undefined {
  const g = m.groups!, at = HOURS[lang].indexOf(g.hour), hour = at >= 0 ? at + 1 : Number(g.hour), noon = g.noon?.[0];
  let t = hour * 60 + (g.exact ? Number(g.exact) : g.min ? MINUTES[g.min] ?? Number(g.min) : 0);
  if (g.add) t += (g.way === 'past' || g.way === 'over' ? 1 : -1) * MINUTES[g.add];
  else if (g.half) t += lang === 'da' ? -30 : 30;
  if (t >= 0 && t < 60 && hour === 1) t += 720;
  if (noon && hour <= 12) t = (t % 720) + (noon === 'p' ? 720 : 0);
  if (hour > 23 || t < 0 || t >= 1440) return;
  return { h: Math.floor(t / 60), min: t % 60, ...(noon || t >= 780 ? { sure: true as const } : {}) };
}

/** Every match, with its named parts. Not `matchAll`: on the phone (Hermes) its matches have no `groups`, and Aven closed on "at 22.00" (29 Dec). */
function every(re: RegExp, t: string): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  for (let m = re.exec(t); m; m = re.exec(t)) { out.push(m); if (!m[0]) re.lastIndex++; }
  return out;
}

/** The times in what he says, in their order. */
export function clocksIn(text: string, lang: 'en' | 'da'): SaidClock[] {
  const t = text.toLowerCase(), out: SaidClock[] = [], ends = new Set<number>();
  for (const [lead, over] of [[DONE, true], [LEAD[lang], false]] as const) for (const m of every(new RegExp(lead + TIME[lang], 'giu'), t)) {
    const from = m.index + m[0].length, till = new RegExp(`^${TILL[lang]}${TIME[lang]}`, 'iu').exec(t.slice(from)), one = read(m, lang), other = till && read(till, lang);
    if (!one || ends.has(from) || !(other || AFTER.test(t.slice(from)))) continue;
    ends.add(from);
    out.push({ ...one, at: m.index, ...(over ? { end: true as const } : {}) });
    if (other) out.push({ ...other, at: from + 1, end: true });
  }
  return out.sort((a, b) => a.at - b.at);
}
