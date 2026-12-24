/**
 * Sport, said out loud: "wrestling 90 minutes", "ran 5 km in 28 min", "brydning i halvanden time, 6 runder, hårdt".
 * What was not said stays out. `rest` is whatever is left once the sport and its numbers are taken out: dates are read by
 * the caller, and any other word there means the sentence was about something more, so it isn't a log.
 */
import type { Activity, ActivityType, NamedSport } from '../model';
import { mergeDecimals, mergeNumberWords, NUMBER_WORDS } from './words';

export interface SportRead {
  type: ActivityType;
  /** only for a sport without a type of its own ("Football") */
  name?: string;
  minutes?: number;
  distance?: { value: number; unit: 'km' | 'mi' };
  rounds?: number;
  intensity?: 1 | 2 | 3;
  start?: { h: number; min: number };
  rest: string;
}

/** Each pattern is built once: building one is slow on the phone, and one sentence needs about seventy. */
const built = new Map<string, RegExp>();
const pattern = (source: string): RegExp => built.get(source) ?? built.set(source, new RegExp(source, 'giu')).get(source)!;
const w = (list: string) => pattern(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])`);
/** A word that says it happened ("ran", "løb"), and the sport's name, which alone could be about anything. */
const SPORTS: [type: ActivityType, did: string, named: string, name?: string][] = [
  ['wrestling', 'wrestled|brydet|brødes', 'wrestling|wrestling practice|brydning|brydetræning|brød'],
  ['run', 'ran|jogged|løb|løbet|joggede|ude (?:og|at) løbe', 'run|running|jog|jogging|løbetur|løbetræning'],
  ['walk', 'walked|gik|gået|ude (?:og|at) gå', 'walk|walking|gåtur|spadseretur'],
  ['cycle', 'cycled|biked|cyklede|cyklet|ude (?:og|at) cykle', 'cycling|biking|bike ride|cykling|cykeltur'],
  ['swim', 'swam|svømmede|svømmet|(?:ude |henne )?(?:og|at) svømme', 'swim|swimming|svømning|svømmetur'],
  ['row', 'rowed|roede', 'rowing|roning|romaskine'],
  ['hike', 'hiked|vandrede|vandret', 'hike|hiking|vandretur|vandring'],
  ['mobility', 'stretched|strakte ud', 'mobility|stretching|mobilitet|udstrækning'],
  ['other', '', 'football|soccer|fodbold', 'Football'], ['other', '', 'badminton', 'Badminton'], ['other', '', 'tennis', 'Tennis'],
  ['other', '', 'padel|paddel', 'Padel'], ['other', '', 'basketball|basket', 'Basketball'], ['other', '', 'handball|håndbold', 'Handball'],
  ['other', '', 'volleyball|volley', 'Volleyball'], ['other', 'boxed|boksede|bokset', 'boxing|boksning', 'Boxing'], ['other', '', 'mma', 'MMA'],
  ['other', '', 'bjj|jiu[- ]?jitsu|brazilian jiu[- ]?jitsu', 'BJJ'], ['other', '', 'judo', 'Judo'], ['other', '', 'yoga', 'Yoga'],
  ['other', '', 'pilates', 'Pilates'], ['other', 'climbed|klatrede|klatret', 'climbing|bouldering|klatring', 'Climbing'], ['other', '', 'crossfit', 'CrossFit'],
  ['other', 'danced|dansede|danset', 'dance|dancing|dans|dansetræning', 'Dance'], ['other', '', 'gymnastics|gymnastik', 'Gymnastics'],
];
export const NAMED: Record<NamedSport, { en: string; da: string }> = {
  football: { en: 'Football', da: 'Fodbold' }, handball: { en: 'Handball', da: 'Håndbold' }, basketball: { en: 'Basketball', da: 'Basketball' }, volleyball: { en: 'Volleyball', da: 'Volleyball' },
  badminton: { en: 'Badminton', da: 'Badminton' }, tennis: { en: 'Tennis', da: 'Tennis' }, padel: { en: 'Padel', da: 'Padel' }, boxing: { en: 'Boxing', da: 'Boksning' }, mma: { en: 'MMA', da: 'MMA' },
  bjj: { en: 'BJJ', da: 'BJJ' }, judo: { en: 'Judo', da: 'Judo' }, climbing: { en: 'Climbing', da: 'Klatring' }, dance: { en: 'Dance', da: 'Dans' }, gymnastics: { en: 'Gymnastics', da: 'Gymnastik' },
  crossfit: { en: 'CrossFit', da: 'CrossFit' }, yoga: { en: 'Yoga', da: 'Yoga' }, pilates: { en: 'Pilates', da: 'Pilates' },
};
export const isNamed = (t: ActivityType): t is NamedSport => Object.hasOwn(NAMED, t);
const sports = new Map<string, string | undefined>();
/** The sport a name says ("Fodbold" and "Football" are both "football"), if it says one. Years of practices carry the same few
 *  names, so each is read once. */
export function sportIn(name: string): string | undefined {
  const n = name.trim().toLowerCase();
  if (!sports.has(n)) sports.set(n, readSport(`${n} 1 min`)?.name?.toLowerCase());
  return sports.get(n);
}
/** The sport a logged practice is: its type, or for an "other" the sport its name says, in either language ("Fodbold" is football). */
export function kindOf(a: Pick<Activity, 'type' | 'name'>): ActivityType {
  if (a.type !== 'other' || !a.name) return a.type;
  const said = sportIn(a.name) as ActivityType | undefined;
  return said && isNamed(said) ? said : 'other';
}

/** Words around it that change nothing. */
const AROUND = w("i(?!\\s+(?:går|dag|aftes|forgårs|morges|formiddags?|eftermiddags?|morgen)(?!\\p{L}))|i['’]ve|jeg|har|have|did|do|had|done|went|been|trained|training|træning|træningen|trænede|trænet|played|spillede|spillet|finished|færdig|blev|got back|came back|kom hjem|kommet hjem|from|fra|practice|session|var|was|været|for|a|an|en|et|til|to|på|just|lige|with|and|og|the|noget|some|my|min|tur|of|af");
/** "løb" is also "a run" ("to løb"): without a number somebody has to have done it. */
const WHO = /(?<!\p{L})(?:i|i['’]ve|we|jeg|vi|har|have)(?!\p{L})/iu;
/** "I had", "I trained", "var til": with one of these a sport's name is a thing that was done. */
const DONE = w('had|did|done|went|been|trained|trænede|trænet|var til|været til|lavede|logged');

/** "I have wrestling for 90 minutes today" is on the calendar; "I have wrestled" was done. */
const HAVE = /(?<!\p{L})(?:i|we|jeg|vi)\s+(?:have|got|har)(?!\p{L})/iu;
const HAVE_DONE = /(?<!\p{L})(?:(?:have|just|already|also)\s+run|wrestled|ran|jogged|walked|cycled|biked|swam|swum|rowed|hiked|stretched|boxed|climbed|done|been|had|trained|played|finished|brydet|løbet|jogget|gået|cyklet|svømmet|roet|vandret|strakt|bokset|klatret|haft|trænet|været|lavet|spillet|gjort)(?!\p{L})/iu;

const N = '(\\d+(?:\\.\\d+)?)';
const PRE = '(?:(?:in|for|på|i|of|af|om)\\s+)?';

export function readSport(text: string, lang: 'en' | 'da' = 'en'): SportRead | null {
  if (HAVE.test(text) && !HAVE_DONE.test(text)) return null;
  let t = mergeDecimals(mergeNumberWords(text.toLowerCase().split(/\s+/)).join(' ')).replace(/(\d),(\d)/g, '$1.$2');
  // a number word counts only in front of its unit: "ten minutes", never the "to" in "went to wrestling"
  t = t.replace(/(?<![\p{L}\p{N}])(\p{L}+)(?=\s+(?:hours?|hrs?|timers?|min|mins|minutes?|minutters?|km|kilometers?|kilometer|rounds?|runder|miles?)(?![\p{L}]))/gu, (x) => (x in NUMBER_WORDS ? String(NUMBER_WORDS[x]) : x));
  const out: Partial<SportRead> = {};
  let twice = false;
  const take = (re: string, value: (m: string[]) => number | undefined, set: (v: number) => void, seen: () => boolean) => {
    t = t.replace(pattern(`(?<![\\p{L}\\p{N}.])${re}(?![\\p{L}\\p{N}])`), (all, ...m) => {
      const v = value(m as string[]);
      if (v === undefined) return all;
      if (seen()) twice = true;
      set(v);
      return ' ';
    });
  };
  const min = (v: number) => { out.minutes = Math.round(v); };
  const timed = () => out.minutes !== undefined;
  take(`${PRE}${N}\\s*(?:hours?|hrs?|h|timers?|time|t)\\s*(?:(?:and|og)\\s*)?(\\d{1,2})(?:\\s*(?:min(?:s|ute|utes|ut|utter)?|m))?`, ([h, m]) => (Number(m) < 60 ? Number(h) * 60 + Number(m) : undefined), min, timed);
  take(`${PRE}(?:an hour|en time)\\s+(?:and|og)\\s+(?:a quarter|et kvarter)`, () => 75, min, timed);
  take(`${PRE}(?:an hour|en time)\\s+(?:and|og)\\s+(\\d{1,2})\\s*(?:minutes?|minutters?|mins?)`, ([m]) => 60 + Number(m), min, timed);
  take(`${PRE}(?:an hour and a half|halvanden times?|en time og en halv|1 time og en halv)`, () => 90, min, timed);
  take(`${PRE}(?:half an hour|a half hour|half hour|en halv times?|halv times?)`, () => 30, min, timed);
  take(`${PRE}(?:three quarters of an hour|trekvart time|trekvarter)`, () => 45, min, timed);
  take(`${PRE}(?:an hour|a hour|en times?)`, () => 60, min, timed);
  take(`${PRE}${N}\\s*(?:hours?|hrs?|h|timers?|time|t)`, ([h]) => Number(h) * 60, min, timed);
  take(`${PRE}${N}\\s*(?:minutes?|minutters?|minuts?|mins?|min\\.)`, ([m]) => Number(m), min, timed);
  take(`${PRE}${N}\\s*(?:km|k|kilometers?|kilometres?)`, ([v]) => Number(v), (v) => { out.distance = { value: v, unit: 'km' }; }, () => !!out.distance);
  take(`${PRE}${N}\\s*(?:miles?|mi)`, ([v]) => Number(v), (v) => { out.distance = { value: v, unit: 'mi' }; }, () => !!out.distance);
  take(`${PRE}${N}\\s*(?:meters?|metres?|meter)`, ([v]) => Number(v) / 1000, (v) => { out.distance = { value: v, unit: 'km' }; }, () => !!out.distance);
  take(`${PRE}(\\d+)\\s*(?:rounds?|runder|omgange)`, ([v]) => Number(v), (v) => { out.rounds = v; }, () => out.rounds !== undefined);
  // a clock time only when it can't be the other half of the day: "18:30", "6 pm", never "at 6"
  take('(?:(?:at|from|kl\\.?|klokken|fra)\\s*)(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?', ([h, m, half]) => {
    const hour = half ? (Number(h) % 12) + (half.toLowerCase() === 'pm' ? 12 : 0) : Number(h);
    return (half ? Number(h) <= 12 : hour >= 13) && hour < 24 && Number(m ?? 0) < 60 ? hour * 60 + Number(m ?? 0) : undefined;
  }, (v) => { out.start = { h: Math.floor(v / 60), min: v % 60 }; }, () => !!out.start);
  const feel = (re: string, v: 1 | 2 | 3) => { t = t.replace(w(re), () => { if (out.intensity !== undefined && out.intensity !== v) twice = true; out.intensity = v; return ' '; }); };
  feel('all[- ]out|maximum effort|alt hvad jeg havde', 3);
  feel('(?:really |very |pretty |super |meget |virkelig |ret )?(?:hard|tough|hårdt?|hårde)', 2);
  feel('(?:really |very |pretty |super |meget |ret )?(?:easy|light|let|roligt?|stille)', 1);
  if (twice) return null;

  const found = SPORTS.flatMap(([type, did, named, name]) => {
    let done = false, hit = false;
    let rest = did ? t.replace(w(did), () => { done = hit = true; return ' '; }) : t;
    rest = rest.replace(w(named.split('|').sort((a, b) => b.length - a.length).join('|')), () => { hit = true; return ' '; });
    return hit ? [{ type, name, done, rest }] : [];
  });
  if (found.length !== 1) return null;
  const { type, name, done, rest } = found[0];
  // "wrestling" alone could be a question or a plan: a length, or a word that says it was done, makes it a log
  if (out.minutes === undefined && !out.distance && !out.rounds && !(done && WHO.test(text)) && !DONE.test(` ${rest} `)) { DONE.lastIndex = 0; return null; }
  DONE.lastIndex = 0;
  return { type, ...(name ? { name: NAMED[name.toLowerCase() as NamedSport][lang] } : {}), ...out, rest: rest.replace(AROUND, ' ').replace(/[\s,.:;!–-]+/g, ' ').trim() };
}
