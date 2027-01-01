import { addDays } from '../engine/time';
import { momentOn, type Clock } from '../engine/when';
import type { ModelReply } from './coach';
import { namedMeal } from './command-scope';
import { justLogged } from './corrections';
import type { LocalContext } from './local-log';
import { timesIn } from './when-words';

/**
 * "Ate a banana at 14:30", "went for a walk from 7.15 to 8": the clock is read off the line first, and the rest is the line he would
 * have said without it. Only food, drink and sport take a time; "bench 80 at 8" stays what it was.
 */
const WORD = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|et|to|tre|fire|fem|seks|syv|otte|ni|elleve|tolv';
const TIME = `(?:(?:noon|midday|middag)|(?:(?:half|quarter|halv|kvart|\\d{1,2}|five|ten|twenty|fem|ti|tyve)\\s(?:(?:past|to|over|i)\\s)?)?(?:[01]?\\d|2[0-4]|${WORD}|ti)(?:[:.][0-5]\\d)?(?:\\s?(?:am|pm|a\\.m\\.?|p\\.m\\.?|o['’]?clock)(?!\\p{L}))?)`;
const END = '(?![\\p{L}\\d]|[:.,]\\d|\\s?(?:%|x|×|-|–)\\s?\\d|\\s*(?:%|(?:k?g|k?m|ml|cl|dl|l|k?cal|kilos?|grams?|gram|reps?|gange|sets?|sæt|min(?:ut\\p{L}*)?|mins|hours?|hrs?|timer?|times|laps|km\\/t|people|percent|procent)(?!\\p{L})))';
const PART = '(?:\\s+(?:in the (?:morning|afternoon|evening)|at night|om (?:morgenen|formiddagen|eftermiddagen|aftenen)))?';
/** "at 9", and what is a clock by its looks: "14:30", "halv tre" */
const AT = new RegExp(`(?<!\\p{L})(?:(?:at|around|about|kl\\.?|klokken|omkring|ved|cirka|ca\\.?|by)\\s*)+(${TIME})${END}${PART}|(?<=^|\\s)([01]?\\d:[0-5]\\d|2[0-3]:[0-5]\\d|(?:half past|quarter past|quarter to|halv|kvart over|kvart i) (?:1?\\d|${WORD}|ti))${END}${PART}`, 'giu');
const SPAN = new RegExp(`(?<![\\p{L}\\d])(?:(from|between|fra|mellem)\\s+)?(?:(?:at|kl\\.?|klokken|around|about|omkring)\\s*)*(?<![\\d.,:])(${TIME})\\s*(to|till?|until|and|og|-|–)\\s*(?:(?:at|kl\\.?|klokken|around|about|omkring)\\s*)*(${TIME})${END}`, 'giu');
/** not something that has been: a plan, a reminder, the calendar, a score, a night */
const OTHER = /(?<!\p{L})(?:tomorrow|tonight|i morgen|i aften|remind|husk|wake|væk|alarm|calendar|kalender\p{L}*|plan(?:ned)?|will|skal|vil|going to|gonna|if|hvis|won|lost|vandt|tabte|score|slept|sleep|sov|sovet|nap|move|flyt)(?!\p{L})|\?/iu;
const MORNING = /(?<!\p{L})(?:morning|early|morges|morgenen|formiddag\p{L}*)(?!\p{L})/iu;
const LATE = /(?<!\p{L})(?:afternoon|evening|night|eftermiddag\p{L}*|aftes|aftenen?)(?!\p{L})/iu;
const YESTERDAY = /(?<!\p{L})(?:yesterday|last night|i går|i aftes|i nat)(?!\p{L})/iu;
const TAKES = ['log_food', 'log_foods', 'log_water'];
type Act = ModelReply['actions'][number];

/** the clock a bare "at 9" is: the last one that has been, and on another day the likelier half */
function been(said: { min: number; sure: boolean }, text: string, sport: boolean, c: LocalContext, minutes: number): { clock: Clock; day: string } | undefined {
  const start = c.e.all('settings')[0]?.dayStartHour ?? 0, yesterday = YESTERDAY.test(text), day = yesterday ? addDays(c.today, -1) : c.today;
  const meal = namedMeal(text), all = said.sure || said.min >= 780 ? [said.min % 1440] : [said.min % 720, (said.min % 720) + 720];
  const half = all.length < 2 ? all : MORNING.test(text) || meal === 'breakfast' ? [all[0]] : LATE.test(text) || meal === 'dinner' || (meal === 'lunch' && all[0] < 600) ? [all[1]] : all;
  const on = (min: number, d: string) => ({ clock: { h: Math.floor(min / 60), min: min % 60 }, day: d });
  const over = (x: { clock: Clock; day: string }) => momentOn(x.day, x.clock, c.tz, start) + minutes * 60_000 <= c.now;
  // yesterday both halves have been: nobody trains or eats at three in the night, and practice is after noon
  if (yesterday) return on(half.length > 1 && half[0] < (sport ? 600 : 420) ? half[1] : half[0], day);
  // the middle of the night is meant only when it's said as such
  const now = half.filter((m) => said.sure || half.length === 1 || m >= 300).map((m) => on(m, day)).filter(over).at(-1);
  if (now) return now;
  // "had pizza at 22:30", said the next morning
  const before = half.map((m) => on(m, addDays(c.today, -1))).at(-1)!;
  return over(before) && c.now - momentOn(before.day, before.clock, c.tz, start) < 12 * 3_600_000 ? before : undefined;
}

/** from x to y, in minutes: "11 to 1" goes past noon */
const lasted = (x: { min: number }, y: { min: number }) => { const m = [y.min - x.min, y.min + 720 - x.min, y.min + 1440 - x.min].find((v, i) => v > 0 && !(i === 1 && x.min >= 780 && y.min >= 780)); return m && m >= 5 && m <= 360 ? m : undefined; };

/** Food and drink with the moment they were had, also on what is still being asked about them. */
export function hadAt(r: ModelReply, at: number | undefined, day?: string, /** no meal was named: the one of that time, not of now */ unnamed?: boolean): ModelReply {
  if (!at) return r;
  const so = { at, ...(day ? { day } : {}), ...(unnamed ? { meal: undefined } : {}) };
  return { ...r, actions: r.actions.map((a): Act => (a.name === 'log_water' ? { ...a, at, ...(day ? { day } : {}) } : a.name === 'log_foods' || (a.name === 'log_food' && !a.replaces) ? { ...a, ...so } : a)), ...(r.pick ? { pick: { ...r.pick, ...so } } : {}) };
}

export function withClock(c: LocalContext, text: string, read: (words: string) => ModelReply | undefined): ModelReply | undefined {
  if (text.length > 160 || OTHER.test(text)) return;
  const da = c.lang === 'da', say = (en: string, dk: string): ModelReply => ({ say: da ? dk : en, actions: [] });
  const one = (piece: string) => { const t = timesIn(piece, c.lang); return t.length === 1 ? t[0] : undefined; };
  const notYet = (clock: string, sport: boolean) => sport ? say(`It isn’t ${clock} yet, so nothing is logged. Tell me when it’s done.`, `Klokken er ikke ${clock} endnu, så der er ikke logget noget. Sig til, når det er gjort.`)
    : say(`It isn’t ${clock} yet, so nothing is logged. Tell me when you’ve had it.`, `Klokken er ikke ${clock} endnu, så der er ikke logget noget. Sig til, når du har fået det.`);
  const start = c.e.all('settings')[0]?.dayStartHour ?? 0, hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

  // "no, at 15" right after it went in, or "from 7 to 8": the time of what was logged is put right
  const fixed = /^(?:(?:no|nej|nope|actually|faktisk|sorry|oh)[\s,]+)?(?:(?:it|that|this|det) (?:was|var)\s+)?((?:at|around|about|kl\.?|klokken|omkring|from|fra)\s.+?)[.!\s]*$/iu.exec(text)?.[1], last = fixed ? justLogged(c.e, c.talk.lastActions ?? []) : [];
  if (fixed && last.length === 1 && ['food', 'water', 'activity'].includes(last[0].kind)) {
    const r = last[0], span = r.kind === 'activity' ? new RegExp(`^${SPAN.source}$`, 'iu').exec(fixed) : null, point = new RegExp(`^${AT.source}$`, 'iu').exec(fixed), x = one(span?.[2] ?? point?.[1] ?? ''), y = span ? one(span[4]) : undefined;
    const minutes = x && y ? lasted(x, y) : undefined, long = minutes ?? (r.kind === 'activity' ? Math.round((r.durationSec ?? 0) / 60) : 0);
    if (x && (!span || minutes)) {
      const when = been({ min: x.min, sure: x.sure || !!y?.sure }, text, r.kind === 'activity', c, long);
      return when ? { say: da ? 'Rettet.' : 'Fixed.', actions: [{ how: 'do', name: 'fix_log', entryId: r.id, ...(minutes ? { amount: minutes } : {}), start: when.clock, ...(when.day === (r.day ?? c.today) ? {} : { day: when.day }) }] } : say(`It isn’t ${hhmm((y ?? x).min)} yet, so the time stays as it was.`, `Klokken er ikke ${hhmm((y ?? x).min)} endnu, så tiden er som før.`);
    }
  }
  const spans = [...text.matchAll(SPAN)];
  if (spans.length === 1) {
    const m = spans[0], [, from, a, , b] = m, x = one(a), y = one(b);
    // "football 3-2" is a score: without "from" a clock has to look like one
    if (x && y && (from || /[:.]\d\d|am|pm/iu.test(a + b) || (/^(?:to|till?|until)$/iu.test(m[3]) && Number(a) >= 6 && Number(b) >= 6))) {
      const minutes = lasted(x, y);
      if (minutes) for (const said of da ? [`${minutes} minutter`, `i ${minutes} minutter`] : [`${minutes} minutes`, `for ${minutes} minutes`, `in ${minutes} minutes`]) {
        const rest = `${text.slice(0, m.index)} ${said} ${text.slice(m.index + m[0].length)}`.replace(/\s+/gu, ' ').trim(), r = read(rest), act = r?.actions[0];
        if (!r || r.actions.length !== 1 || act?.how !== 'do' || act.name !== 'log_activity' || act.minutes !== minutes) continue;
        const when = been({ min: x.min, sure: x.sure || y.sure }, text, true, c, minutes);
        if (!when) return notYet(hhmm(y.min), true);
        return { ...r, actions: [{ ...act, start: when.clock, ...(when.day === c.today ? {} : { day: when.day }) }] };
      }
    }
    return;
  }
  const all = [...text.matchAll(AT)].flatMap((m) => { const said = m[1] ?? m[2]; return one(said) ? [{ index: m.index, length: m[0].length, said, bare: !m[1] }] : []; });
  if (!all.length || all.length > 4) return;
  // one clock for the whole line stands at an end of it; more of them have a thing each: "a banana at 14:30 and coffee at 15"
  const parts: { words: string; said: string; bare: boolean }[] = [];
  if (all.length === 1) {
    const m = all[0], before = text.slice(0, m.index).trim(), after = text.slice(m.index + m.length).trim();
    if (before && after && !/^(?:(?:for|to|til) \p{L}+|(?:my |this |the )?(?:yesterday|today|this morning|last night|i dag|i går|i morges|i aftes))?[.!\s]*$/iu.test(after)) return;
    parts.push({ words: `${before} ${after}`.trim().replace(/^,\s*/u, ''), said: m.said, bare: m.bare });
  } else {
    let from = 0;
    for (const m of all) { parts.push({ words: text.slice(from, m.index).replace(/^[\s,.]*(?:(?:and|og|then|så)\s+)*/iu, '').trim(), said: m.said, bare: m.bare }); from = m.index + m.length; }
    if (/[\p{L}\d]/u.test(text.slice(from)) || parts.some((p) => !p.words)) return;
  }
  const replies: ModelReply[] = [], verb = /^(?:i |jeg )?(?:had|ate|drank|spiste|drak|fik)(?!\p{L})/iu.exec(parts[0].words)?.[0];
  for (const [i, p] of parts.entries()) {
    const t = one(p.said)!, r = read(i && verb && !/^(?:i |jeg )?\p{L}+(?:ed|te)?\s(?:a|an|en|et|for)\s/iu.test(p.words) ? `${verb} ${p.words}` : p.words) ?? read(p.words), act = r?.actions[0];
    if (!r) return;
    const only = r.actions.length === 1 ? act : undefined, sport = only?.name === 'log_activity' ? only : undefined, food = r.actions.length ? r.actions.every((a) => TAKES.includes(a.name)) : !!r.pick;
    // "ran 5 km 22:30" is how long it took
    if (sport ? p.bare : !food && !(only?.name === 'log_weight' && parts.length === 1)) return;
    const when = been(t, text, !!sport, c, sport?.minutes ?? 0);
    if (!when) return notYet(hhmm(t.min), !!sport);
    const day = when.day === c.today ? undefined : when.day, at = momentOn(when.day, when.clock, c.tz, start);
    // how long it took isn't said: the start goes along when two hours of it would have been over
    if (sport) replies.push(sport.minutes || at + 120 * 60_000 <= c.now ? { ...r, actions: [{ ...sport, start: when.clock, ...(day ? { day } : {}) }] } : r);
    else replies.push(food ? hadAt(r, at, day, !namedMeal(text)) : r);
  }
  // one of them can still be asked about ("which cola?"), and the others are in
  const open = replies.filter((r) => (r.pick && !r.pick.guess) || r.actions.some((a) => a.how !== 'do'));
  if (replies.length === 1) return replies[0];
  if (open.length > 1) return say(`I have to ask about more than one of those. Say them one at a time, like “${parts[0].words} at ${parts[0].said}”.`, `Jeg skal spørge ind til mere end én af dem. Sig dem en ad gangen, f.eks. “${parts[0].words} kl. ${parts[0].said}”.`);
  const first = open[0] ?? replies[0];
  return { ...first, say: first.say.replace(/\s*(?:Nothing is logged yet|Der er ikke logget noget endnu)\./u, ''), actions: replies.flatMap((r) => r.actions) };
}
