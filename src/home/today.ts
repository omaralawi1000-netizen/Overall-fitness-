/**
 * Everything the home reads, worked out once: the day it is on, the person's sleep, food, plan and training, the words
 * all its parts use, and today's sessions. src/home/moments.ts writes the five moments from it, src/home/cards.ts the
 * week and the widgets.
 */
import type { ActivityType, AnyRecord, Routine, Settings } from '../engine/model';
import { targetsOn } from '../engine/target-days';
import { addDays, dayKeyAt, diffDays, wallClock, weekdayOf } from '../engine/time';
import { fmtNum, kgToDisplay, type WeightUnit } from '../engine/units';
import { dayPlan, weekPlan, type DayPlan, type PlannedItem } from '../engine/week';
import { SPORT_WORDS } from '../engine/week-words';
import { readTraining, type Practice, type Training, type Workout } from '../progress/read';
import { knownNights, nightOn, sleepNow, type LastNight, type Night, type SleepNow } from '../health/sleep';
import { eatenFoods, lessonsIn, mealsFor, mealTimes, SLOTS, usualMinutes, usualPractice, usualStart, type Slot, type UsualMeal } from './usual';

export type Lang = 'en' | 'da';
export interface Clock { now: number; tz: string; lang: Lang; /** the phone's next alarm (ms), when Android tells */ alarm?: number; /** an alarm of Aven's own stands in front of the phone's, so nobody knows whether one is set */ alarmHidden?: boolean; /** the alarm he has just asked for (ms), until the phone says it has it */ asked?: number; /** where somebody new left the Coach's first talk (coach/first-talk.ts `leftOff`) */ talk?: 'questions' | 'week' | 'rest' }

// ── the day and its clock ──────────────────────────────────

const WD = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], da: ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'] };
const MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], da: ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'] };
const MONTH = { en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], da: ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'] };
export const NUMBERS = { en: ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], da: ['Ingen', 'En', 'To', 'Tre', 'Fire', 'Fem', 'Seks', 'Syv', 'Otte', 'Ni'] };
const pad = (n: number) => String(n).padStart(2, '0');
export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** "Lat Pulldown" inside a sentence or a label; a name in capitals (RDL) stays as it is. */
export const low = (s: string) => s.replace(/(^|[\s(-])([A-ZÆØÅ])(?=[a-zæøå])/g, (_, a, b) => a + b.toLowerCase());
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export interface Day extends Clock {
  records: AnyRecord[]; settings?: Settings; unit: WeightUnit; dayStart: number; t: Training;
  /** the day the home is on: it begins at 05:00, so the night after it still belongs to it */
  key: string;
  /** the day every other screen is on (dayStartHour), which the date and "today" follow: late at night it can be one later */
  cal: string;
  /** hours since that day's midnight */
  real: number;
  hourOf: (ms: number) => number;
  L: <T>(en: T, da: T) => T;
  /** last night, the same one Health shows */
  sleep: SleepNow;
  /** the day last night ended on: between the app's day start and five it is a day after `key`, and also for somebody who is up before the app's day begins */
  night: string;
  /** the night `key` began with, for that day's own morning */
  ownNight: LastNight;
  /** newest first */
  nights: Night[];
  foods: ReturnType<typeof eatenFoods>;
  /** the meal it says by name, where there is one */
  meals: Partial<Record<Slot, UsualMeal>>; mealTimes: Partial<Record<Slot, number>>;
  /** logged any food in the last two weeks */
  logsFood: boolean;
  /** they marked today's food complete: what isn't logged wasn't eaten */
  fed: boolean;
  goal?: number; kcalGoal?: number;
  plan: DayPlan[];
}

export const HOUR = 3_600_000;
/** Weighed more than once today: the home says the newest, as the Coach does. (A day gone by keeps its first, the one a trend goes by.) */
const newestToday = (t: Training): Training => (t.weight?.day === t.today ? { ...t, weights: new Map(t.weights).set(t.today, t.weight) } : t);
export function readDay(all: AnyRecord[], c: Clock): Day {
  const records = all.filter((r) => !r.deleted), { now, tz, lang } = c;
  const settings = records.find((r): r is Settings => r.kind === 'settings');
  const dayStart = settings?.dayStartHour ?? 0, cal = dayKeyAt(now, tz, dayStart), key = dayKeyAt(now, tz, Math.max(5, dayStart));
  const hourOf = (ms: number) => { const w = wallClock(ms, tz); return diffDays(dayKeyAt(ms, tz), key) * 24 + w.h + w.min / 60; };
  const foods = eatenFoods(records, dayStart), nos = lessonsIn(records);
  const meals = Object.fromEntries(SLOTS.flatMap((s) => { const m = mealsFor(foods, key, s, tz, nos).named; return m ? [[s, m]] : []; })) as Day['meals'];
  // the night is read on the app's day like Health does, also in the hours before five that Home still counts to yesterday
  const clock = { today: cal, now, tz }, since = addDays(key, -14), sleep = sleepNow(records, clock), night = sleep.week.to;
  const { protein: goal, kcal: kcalGoal } = targetsOn(settings, key); // at night that is still yesterday, with yesterday's goals
  return {
    ...c, records, settings, dayStart, key, cal, hourOf, foods, meals, mealTimes: mealTimes(foods, key, tz),
    unit: settings?.units.weight ?? 'kg', real: hourOf(now) + ((now / 1000) % 60) / 3600, t: newestToday(readTraining(records, { now, tz })),
    L: (en, da) => (lang === 'da' ? da : en),
    sleep, night, ownNight: night === key ? sleep.lastNight : nightOn(records, key, clock) ?? { state: 'missing' }, nights: [...knownNights(records, clock, 28).nights].sort((a, b) => (a.day < b.day ? 1 : -1)),
    logsFood: foods.some((f) => f.day > since && f.day <= key),
    fed: records.some((r) => r.kind === 'dayNote' && !!r.foodComplete && (r.day ?? dayKeyAt(r.at, r.tz, dayStart)) === key),
    ...(goal && goal > 0 ? { goal } : {}), ...(kcalGoal && kcalGoal > 0 ? { kcalGoal } : {}),
    plan: weekPlan(records, addDays(key, -7), key, 22),
  };
}
/** The same day as everything about sleep reads it: "today" is the day last night ended on, so no older night is ever called last night. */
export const nightly = (d: Day): Day => (d.night === d.key && d.night === d.cal ? d : { ...d, key: d.night, cal: d.night, hourOf: (ms) => d.hourOf(ms) - 24 * diffDays(d.night, d.key) });
/** How long each night was, newest first, for the bars; last night also with only the piece the watch got, so it has a bar like the number above it. */
export const nightBars = (d: Day, nights: Night[] = d.nights): (readonly [day: string, minutes: number])[] => [...(d.sleep.lastNight.state === 'partial' ? [[d.night, d.sleep.lastNight.recordedMin] as const] : []), ...nights.map((n) => [n.day, n.minutes] as const)];
export const planOn = (d: Day, day: string) => d.plan.find((p) => p.day === day) ?? dayPlan(d.records, day, d.key);

// ── words every part uses ──────────────────────────────────

/** 6.5 → "06:30" */
export const clockAt = (h: number) => { const m = Math.round(h * 60); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; };
/** Minutes the way the big number is written: "7:40". */
export const span = (min: number) => `${Math.floor(min / 60)}:${pad(Math.floor(min % 60))}`;
/** Minutes from one hour of the day to a later one, counted from the minute the clock shows: the two always add up. */
export const minutesTo = (h: number, from: number) => Math.ceil((h - from) * 60 - 1e-6);
/** Minutes in words: "7 h 40", "55 min". */
export const lengthOf = (d: Day, min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} ${d.L('h', 't')}${m % 60 ? ` ${pad(m % 60)}` : ''}`; };
export const num = (d: Day, v: number, digits = 0) => fmtNum(v, d.lang, digits);
export const kilos = (d: Day, kg: number) => num(d, kgToDisplay(kg, d.unit), 1);
/** What the scales said, always to the tenth, as on the wheel it was put in with: 81.0. */
export const scales = (d: Day, kg: number) => { const t = kilos(d, kg); return /\D\d$/.test(t) ? t : `${t}${d.L('.', ',')}0`; };
export const shortDate = (d: Day, day: string) => `${Number(day.slice(8))}${d.L('', '.')} ${MON[d.lang][Number(day.slice(5, 7)) - 1]}`;
/** "Thursday 17 December", "Torsdag 17. december" */
export const longDate = (d: Day, day: string) => `${weekday(d, day)} ${Number(day.slice(8))}${d.L('', '.')} ${MONTH[d.lang][Number(day.slice(5, 7)) - 1]}`;
/** The whole name, to stand first: "December" */
export const monthName = (d: Day, day: string) => cap(MONTH[d.lang][Number(day.slice(5, 7)) - 1]);
export const weekday = (d: Day, day: string) => cap(WD[d.lang][weekdayOf(day)]);
/** "today", "tomorrow", "yesterday", else the weekday, and the date from a week away. */
export function dayName(d: Day, day: string): string {
  const n = diffDays(day, d.cal);
  return n === 0 ? d.L('today', 'i dag') : n === 1 ? d.L('tomorrow', 'i morgen') : n === -1 ? d.L('yesterday', 'i går') : Math.abs(n) < 7 ? WD[d.lang][weekdayOf(day)] : shortDate(d, day);
}
/** The same inside a sentence: "on Thursday". */
export const onDay = (d: Day, day: string) => { const n = diffDays(day, d.cal); return Math.abs(n) <= 1 ? dayName(d, day) : d.L(`on ${dayName(d, day)}`, `${n < -6 || n > 6 ? 'den' : n < 0 ? 'i' : 'på'} ${dayName(d, day)}${n < 0 && n > -7 ? 's' : ''}`); };
export const sportWord = (d: Day, type: string) => SPORT_WORDS[type as ActivityType]?.[d.lang] ?? type;
export const itemName = (d: Day, i: Pick<PlannedItem, 'routine' | 'sport'>) => (i.routine ? i.routine.name.trim() || d.L('Workout', 'Træning') : sportWord(d, i.sport!));
/** Some sports are one thing you go on: "How was your run?", never "How was run?". */
const YOURS: Partial<Record<ActivityType, [string, string]>> = { run: ['your run', 'din løbetur'], walk: ['your walk', 'din gåtur'], swim: ['your swim', 'din svømmetur'], hike: ['your hike', 'din vandretur'] };
const sportText = (d: Day, type: ActivityType) => { const own = YOURS[type]; return own ? d.L(...own) : low(sportWord(d, type)); };
/** A sport is a common noun ("until wrestling"), a routine is a name ("after Pull"). */
export const inText = (d: Day, i: Pick<PlannedItem, 'routine' | 'sport'>) => (i.routine ? itemName(d, i) : sportText(d, i.sport!));
// ── training: what is on today ─────────────────────────────

/** Nobody gave it a name: it carries the word the app starts an empty workout with, in the language it was started in. */
export const nameless = (name: string) => ['', 'workout', 'træning'].includes(name.trim().toLowerCase());

/** One session of the day, planned or not, with when it is or was. */
export interface Session { item?: PlannedItem; name: string; text: string; at: number; end: number; timed: boolean; done: boolean; workout?: Workout; practice?: Practice }
export function sessionsOf(d: Day): Session[] {
  const ended = new Map(d.records.flatMap((r) => (r.kind === 'session' && r.endedAt !== undefined ? [[r.id, r.endedAt] as const] : [])));
  // something without its hours was over at the latest when it was written down. By the clock alone it ended "now" the whole day, and hid
  // the next session and the meals behind "That's wrestling done" until the evening (OnePlus, 31 Dec)
  const written = (id: string) => { const x = d.records.find((q) => q.id === id), h = [x?.createdAt, x?.updatedAt].map((ms) => (ms === undefined ? -1 : d.hourOf(ms))).find((q) => q >= d.dayStart); return Math.min(h ?? d.real, d.real); };
  const did = (w: Workout, item?: PlannedItem): Session => {
    const at = w.timed ? d.hourOf(w.at) : Math.min(15, written(w.id)), name = w.name.trim() || d.L('Workout', 'Træning'), end = ended.has(w.id) ? d.hourOf(ended.get(w.id)!) : at;
    return { item, name, text: nameless(name) ? d.L('your workout', 'din træning') : name, at: Math.min(at, d.real), end: Math.min(Math.max(end, at), d.real), timed: w.timed, done: true, workout: w };
  };
  const practised = (p: Practice, item?: PlannedItem): Session => {
    const by = p.startAt !== undefined ? d.real : written(p.ids[0]), at = p.startAt !== undefined ? d.hourOf(p.startAt) : Math.min(timeOf(item?.time) ?? 18, by), name = p.name ?? sportWord(d, p.type);
    return { item, name, text: p.name ? low(name) : sportText(d, p.type), at: Math.min(at, d.real), end: Math.min(at + (p.minutes.value ?? 60) / 60, by), timed: p.startAt !== undefined || !!item?.time, done: true, practice: p };
  };
  const out: Session[] = [], used = new Set<string>(), start = usualStart(d.t);
  const timeOf = (time?: string) => { if (!time) return undefined; const [h, m] = time.split(':').map(Number); return (h < Math.max(5, d.dayStart) ? h + 24 : h) + m / 60; };
  for (const item of planOn(d, d.key).items) {
    if (item.state === 'off' || item.state === 'instead') continue;
    const w = item.by ? d.t.workouts.find((x) => x.id === item.by) : undefined, p = item.by ? d.t.practices.find((x) => x.ids.includes(item.by!)) : undefined;
    if (w) { used.add(w.id); out.push(did(w, item)); continue; }
    if (p) { used.add(p.ids[0]); out.push(practised(p, item)); continue; }
    if (item.state === 'done') continue;
    const at = timeOf(item.time) ?? (item.routine && start !== undefined ? (start < 300 ? start + 1440 : start) / 60 : 16);
    const min = item.routine ? usualMinutes(d.t, item.routine.id) ?? Math.max(30, item.routine.items.length * 9) : usualPractice(d.t, item.sport!) ?? 90;
    out.push({ item, name: itemName(d, item), text: inText(d, item), at, end: at + min / 60, timed: !!item.time, done: false });
  }
  for (const w of d.t.workouts) if (w.day === d.key && !used.has(w.id)) out.push(did(w));
  for (const p of d.t.practices) if (p.day === d.key && p.sport && !p.partOf && !used.has(p.ids[0])) out.push(practised(p));
  // a workout with no time set goes before a sport it would run into
  const sport = out.find((s) => !s.done && s.timed);
  for (const s of out) if (!s.done && !s.timed && sport && s.end > sport.at - 0.5 && s.at < sport.end) { const long = s.end - s.at; s.at = Math.max(7, sport.at - long - 0.5); s.end = s.at + long; }
  return out.sort((a, b) => a.at - b.at);
}

export const routineLine = (d: Day, r: Routine) => {
  const n = r.items.length, min = usualMinutes(d.t, r.id);
  return [n ? d.L(`${n} exercise${n === 1 ? '' : 's'}`, `${n} øvelse${n === 1 ? '' : 'r'}`) : '', min ? `${min} min` : ''].filter(Boolean).join(', ');
};
/** Sessions done this week against the plan: "3", "of 5 done\nthis week". */
export function weekCount(d: Day): { n: string; l: string } {
  const from = d.t.weekOf(d.key), days = d.plan.filter((p) => d.t.weekOf(p.day) === from);
  const planned = days.flatMap((p) => p.items).filter((i) => i.state !== 'off').length;
  const done = d.t.workouts.filter((w) => d.t.weekOf(w.day) === from).length + d.t.practices.filter((p) => p.sport && !p.partOf && d.t.weekOf(p.day) === from).length;
  return { n: String(done), l: planned >= done && planned ? d.L(`of ${planned} done\nthis week`, `af ${planned} klaret\ni denne uge`) : d.L(done === 1 ? 'session\nthis week' : 'sessions\nthis week', 'pas i\ndenne uge') };
}
/** From here on in the evening a training without a time isn't started any more: the home looks at tomorrow. */
export const LATE = 21.5;
/** What is still to be trained today, by the one rule the home and the end of the first talk both go by: the talk said "today, tap
 * Start on Home" at 23:25, and Home said tomorrow (OnePlus, 27 Dec). */
export const waitsToday = (d: Day): Session | undefined => { const left = openToday(d).filter((s) => (s.timed ? s.end > d.real : d.real < LATE)); return left.find((s) => soon(d, s)) ?? left[0]; };
const openToday = (d: Day) => sessionsOf(d).filter((s) => !s.done && s.item);
/** So long, in hours, before its time is a session what comes now; and so long may a practice that is over still be asked about. */
export const EARLY = 1.25, ASKED = 3;
const soon = (d: Day, s: Session) => s.timed && d.real >= s.at - EARLY && d.real < s.end;
/** A practice whose time is over. One without a time has none to be over, so it can still come until it is late: its hours are only guessed. */
export const isOver = (d: Day, s: Session) => !s.done && !!s.item?.sport && d.real >= (s.timed ? s.end : LATE);
/** The session it is about now, by one rule for the words and the button (they spoke of two different ones, OnePlus, 31 Dec): the one that is about to start or under way, the practice just over, then what is still to come. */
export const sessionNow = (d: Day): Session | undefined => { const left = openToday(d); return left.find((s) => soon(d, s)) ?? left.find((s) => s.timed && isOver(d, s) && d.real < s.end + ASKED) ?? waitsToday(d); };
/** The next session after today, up to two weeks on. */
export function nextSession(d: Day): PlannedItem | undefined {
  return d.plan.filter((p) => p.day > d.key).flatMap((p) => p.items).find((i) => i.state === 'planned');
}
