/**
 * What the home says: his day as five moments (morning, lunch, training, dinner, night), each one sentence, one number
 * and one thing to do, all from his own data. Pure: records, a clock and a language in, plain data out, which the home's
 * page draws (src/native/home/page). Order and times are data too: someone who lifts before lunch gets it before lunch.
 *
 * Missing is unknown, never zero (his rule, 2 Dec): a meal nobody logged is "not logged", a night the watch missed has no
 * length, and a food without a protein value makes the rest "at most". No readiness score and no "train lighter".
 */
import type { Routine } from '../engine/model';
import { targetsOn } from '../engine/target-days';
import { addDays, dayKeyAt, diffDays } from '../engine/time';
import { exerciseInfo, exerciseName, performancesByExercise, routineList, suggest, tally, type ExerciseInfo } from '../engine/training';
import { occurrenceId, type DayPlan, type PlannedItem } from '../engine/week';
import { elapsedMs, forgotten, openDrafts } from '../engine/workout';
import { loggedName } from '../food/library';
import { standout } from '../progress/lifts';
import { nextBare, nextUp } from './running';
import { afterDinner, afterLunch, afterPractice, beforePractice, CLOSE, dayNumber, gaveYou, isToday, lunchThenDinner, mealFirst, NEAR_NIGHT, proteinMet, slotName, stillTime, turn, usualNight } from './say';
import { isOver, LATE, sessionNow, waitsToday, cap, clamp, clockAt, dayName, HOUR, inText, itemName, kilos, lengthOf, low, mean, minutesTo, nameless, nextSession, num, onDay, planOn, routineLine, sessionsOf, shortDate, span, weekCount, weekday, type Day, type Session } from './today';
import { slotOf, steadySlots, usualPractice, type Slot } from './usual';

export type MomentKey = 'morning' | 'lunch' | 'training' | 'dinner' | 'night';

/** What a button does. The page only sends it back; src/native/home carries it out. */
export type Press =
  /** log the usual meal, in one tap */
  | { act: 'log'; slot: Slot; refs: string[]; day: string }
  /** open Food on this meal */
  | { act: 'food'; slot: Slot; day: string }
  /** start this routine */
  | { act: 'start'; routine: string }
  /** the workout that is open */
  | { act: 'workout' }
  /** the sheet that logs a practice (`occurrenceId`) */
  | { act: 'sport'; id: string }
  /** today's weight: the one he has just scrolled to, in his unit, or the sheet that asks for it */
  | { act: 'weigh'; value?: number }
  | { act: 'open'; tab: 'train' | 'food' | 'health' }
  /** set the phone's alarm, and once one is set: the phone's clock, where it can be changed or turned off */
  | { act: 'alarm'; h: number; min: number }
  | { act: 'clock' }
  /** a night nobody measured, on the day they got up; and something they did that day without the app: a routine or a sport (small.ts) */
  | { act: 'night'; day: string; minutes: number; /** when, in minutes after midnight */ from: { asleep: number; up: number } }
  | { act: 'did'; id: string; day: string; minutes: number }
  /** back from a break */
  | { act: 'resume' }
  | { act: 'coach' }
  | { act: 'undo'; id: string };

export interface Pill { t1: string; t2: string; /** at the right: a tick, a word or a time, or a button */ done?: true; right?: string; b?: Press & { text: string; quiet?: true } }
/** The same number on earlier days, nearest first, and the plain fact about them. */
/** The number on the days before. see: what they are, to put after "see"; tip: that they are there, on the home that is a page. */
export interface Past { list: { n: string; when: string }[]; say: string[]; see: string; tip: string[] }
export interface Moment {
  key: MomentKey;
  /** hours after midnight of the day; a night past midnight goes on to 24 and up */
  at: number;
  /** the number ("7:40" is hours and minutes), its unit and what it is, in short lines. No number is an empty string. */
  n: string; u: string; l: string;
  /** longest first: the page shows the first that fits in two lines */
  say: string[];
  /** what follows it in the same breath, whole sentences: as many of them stand as there is room for (the new home only) */
  then?: string[];
  /** the Coach wrote it (src/coach/day): a tap on it says why */
  coach?: true;
  /** null while a workout runs, which has the pill then (`Running` in src/home/home.ts), and on the new home when there is nothing to do now (button.ts) */
  pill: Pill | null;
  past?: Past;
  /** what a tap on the number opens, where its unit doesn't say it */
  opens?: 'week' | { lift: string; kg: number; reps?: number };
}

// ── words ──────────────────────────────────────────────────

/** "half an hour", "55 min", "an hour", "1 h 25": to the same five minutes as the sleep widget, which can stand right under it */
const by5 = (d: Day, min: number) => { const m = Math.round(min / 5) * 5; return m === 30 ? d.L('half an hour', 'en halv time') : m === 60 ? d.L('an hour', 'en time') : lengthOf(d, m); };
/** A label in short lines, broken between words. */
function lines(s: string, wide = 15): string[] {
  const out: string[] = [];
  for (const w of s.split(/\s+/)) if (out.length && `${out.at(-1)} ${w}`.length <= wide) out[out.length - 1] += ` ${w}`; else out.push(w);
  return out.length > 2 ? [out[0], out.slice(1).join(' ')] : out;
}

// ── the weight to aim for ──────────────────────────────────

/** What to aim for in a routine: its first lift with a weight that is known, as the workout itself will ask for it. */
interface Aim { x: ExerciseInfo; kg: number; reps?: number; kind: ReturnType<typeof suggest>['kind']; cutShort?: true; last?: { kg: number; reps?: number }; past: { kg: number; reps?: number; day: string }[] }
export function aimOf(d: Day, r: Routine): Aim | undefined {
  const past = performancesByExercise(d.records, r.items.map((i) => i.exerciseId));
  for (const i of r.items) {
    const x = exerciseInfo(i.exerciseId, d.records), history = past.get(i.exerciseId) ?? [];
    if (x.logType !== 'weightReps') continue;
    const min = i.repMin ?? i.repMax ?? 8, s = suggest(x, history, { min, max: Math.max(min, i.repMax ?? 12) }, d.now);
    const best = s.sets.filter((q) => q.kg).sort((a, b) => b.kg! - a.kg!)[0];
    if (!best) continue;
    const tops = history.flatMap((p) => {
      const top = p.sets.filter((q) => q.type === 'working' && q.done?.kg).map((q) => q.done!).sort((a, b) => b.kg! - a.kg! || (b.reps ?? 0) - (a.reps ?? 0))[0];
      return top ? [{ kg: top.kg!, reps: top.reps, day: p.session.day ?? dayKeyAt(p.session.startedAt ?? p.session.at, p.session.tz, d.dayStart) }] : [];
    });
    return { x, kg: best.kg!, reps: best.reps ?? best.repMin, kind: s.kind, cutShort: s.cutShort, last: tops[0], past: tops };
  }
  return undefined;
}
/** What people say in the gym: a bench press is with a barbell unless it says otherwise. */
export const liftName = (d: Day, x: ExerciseInfo) => low(exerciseName(x, d.lang)).replace(/^barbell |^back (?=squat)| med stang$/, '');
/** A lift's name in a sentence stays on one line ("Overhead / press, set 1 of 3", OnePlus, 28 Dec); one too long for that breaks where it can. */
const inOne = (name: string) => (name.length > 22 ? name : name.replaceAll(' ', '\u00a0'));
export const liftLabel = (d: Day, x: ExerciseInfo, reps?: number) => { const l = lines(liftName(d, x)); return (reps ? [...l.slice(0, -1), `${l.at(-1)},`, `${reps} ${reps === 1 ? 'rep' : 'reps'}`] : l).join('\n'); };
/** Why this weight, in one line. */
function aimSay(d: Day, a: Aim): string[] {
  const kg = kilos(d, a.kg), last = a.last && kilos(d, a.last.kg);
  if (a.cutShort) return [d.L(`Aim for ${kg} ${d.unit} today. Last time was cut short.`, `Gå efter ${kg} ${d.unit} i dag. Sidst blev afbrudt.`), d.L(`Aim for ${kg} ${d.unit} today.`, `Gå efter ${kg} ${d.unit} i dag.`)];
  switch (a.kind) {
    case 'add-weight': return last && last !== kg ? [d.L(`Aim for ${kg} ${d.unit} today. Last time was ${last}.`, `Gå efter ${kg} ${d.unit} i dag. Sidst var det ${last}.`)] : [d.L(`Aim for ${kg} ${d.unit} today.`, `Gå efter ${kg} ${d.unit} i dag.`)];
    case 'stalled': return [d.L('The weight has stood still. Go for one more rep.', 'Vægten har stået stille. Gå efter én gentagelse mere.'), d.L('Go for one more rep today.', 'Gå efter én gentagelse mere.')];
    case 'push': return [d.L(`Stuck at ${last}. Go for ${kg} ${d.unit}, fewer reps.`, `Stået stille på ${last}. Gå efter ${kg} ${d.unit}, færre gentagelser.`)];
    case 'back': return [d.L(`Stuck at ${last}. Go for ${kg} ${d.unit}, more reps.`, `Stået stille på ${last}. Gå efter ${kg} ${d.unit}, flere gentagelser.`)];
    case 'usual': return [d.L('Last time was a bit low. Go one rep over your usual.', 'Sidst var lidt under. Gå én over dit normale.')];
    case 'again': return [d.L('Last time was a light one. Back to your usual.', 'Sidst var let. Tilbage til det normale.')];
    case 'ease': return [d.L('It’s been a while. Start lighter and build up.', 'Det er et stykke tid siden. Start lettere.')];
    case 'hold': return [d.L('Same weight as last time. Get every rep.', 'Samme vægt som sidst. Få alle gentagelser med.')];
    default: return [turn(d.t.workouts.length, [d.L('Same weight as last time, one more rep.', 'Samme vægt som sidst, én gentagelse mere.'),
      ...(a.last?.reps && a.last.kg === a.kg && a.reps === a.last.reps + 1 ? [d.L(`You got ${a.last.reps} last time. Go for ${a.reps}.`, `Sidst tog du ${a.last.reps}. Gå efter ${a.reps}.`)] : [])])];
  }
}
function aimPast(d: Day, a: Aim, done?: string): Past | undefined {
  const list = a.past.filter((p) => p.day !== done).slice(0, 3);
  if (!list.length) return undefined;
  const first = list.at(-1)!, kg = kilos(d, first.kg), when = shortDate(d, first.day), same = list.every((p) => p.kg === list[0].kg);
  return { list: list.map((p) => ({ n: kilos(d, p.kg), when: shortDate(d, p.day) })), ...toSee(d, 'how you got here', 'vejen hertil'),
    say: [list.length > 1 && same && first.kg < a.kg ? d.L(`You’ve done ${kg} ${list.length === 2 ? 'twice' : 'three times'}. Time for ${kilos(d, a.kg)}.`, `Du har taget ${kg} ${list.length === 2 ? 'to' : 'tre'} gange. Nu ${kilos(d, a.kg)}.`)
      : list.length === 1 ? d.L(`Last time it was ${kg} ${d.unit}.`, `Sidst var det ${kg} ${d.unit}.`) : first.kg < a.kg ? d.L(`On ${when} you lifted ${kg} ${d.unit}.`, `Den ${when} løftede du ${kg} ${d.unit}.`) : d.L('Your last times on this lift.', 'Dine sidste gange i øvelsen.')] };
}
// ── the times of the day ───────────────────────────────────

/** `been`: it has happened, so it keeps its own time. */
interface Spot { key: MomentKey; at: number; end: number; been?: boolean }
/** When each moment is, and which one is now: `now` is the last whose turn has come. */
function timetable(d: Day, focus?: Session, running = false): { spots: Spot[]; now: number } {
  const logged = (s: Slot) => { const at = d.foods.filter((f) => f.day === d.key && slotOf(f.food) === s).map((f) => d.hourOf(f.food.at)); return at.length ? Math.min(...at) : undefined; };
  const meal = (s: Slot, or: number, a: number, b: number) => { const u = d.meals[s]?.at ?? d.mealTimes[s]; return logged(s) ?? (u === undefined ? or : clamp(u / 60, a, b)); };
  const eaten = (s: Slot) => (logged(s) ?? Infinity) <= d.real; // a meal logged ahead of its time is still to come
  // something eaten in the middle of a workout is over before the workout is (27 Dec: it took the workout's place, and Home had no way back to it)
  const within = (['lunch', 'dinner'] as const).map((s) => logged(s) ?? -1).filter((x) => !!focus && x > focus.at && x <= Math.min(focus.end, d.real));
  const mid: Spot[] = [{ key: 'lunch', at: meal('lunch', 12, 10, 15), end: 0, been: eaten('lunch') }, { key: 'dinner', at: meal('dinner', 19, 16.5, 22), end: 0, been: eaten('dinner') }, { key: 'training', at: focus ? Math.max(focus.at, ...within.map((x) => x + 0.01)) : 15.33, end: focus?.end ?? 0, been: focus?.done }];
  for (const s of mid) s.end = Math.max(s.end, s.at + (s.key === 'training' ? 0 : 0.4));
  // a planned meal in the middle of the training comes after it
  for (const s of mid.slice(0, 2)) if (focus && logged(s.key as Slot) === undefined && s.at > focus.at - 1 && s.at < focus.end + 0.25) { s.at = focus.end + 0.5; s.end = s.at + 0.4; }
  mid.sort((a, b) => a.at - b.at);
  const last = d.ownNight.state === 'known' ? d.ownNight.night : undefined, normal = d.sleep.normal;
  const woke = last?.end !== undefined ? d.hourOf(last.end) : normal?.wake !== undefined ? normal.wake / 60 : 7;
  const morning = clamp(woke, 5, Math.max(5, mid[0].at - 1)), { by, bed } = nightOf(d);
  // time to go to bed: the clock beside the night has to fit "be asleep by"
  const night = by === undefined ? Math.max(clamp(bed, 21.5, 26), mid[2].end + 1) : Math.max(clamp(by - 1 / 3, 20, 26), mid[2].end + 0.5);
  const spots: Spot[] = [{ key: 'morning', at: morning, end: morning }, ...mid, { key: 'night', at: night, end: night }];
  // half an hour between two of them at least; what has happened is never pushed on, least of all into the future (a dinner
  // logged at 19:30, right after a workout, once stood there as "19:52, in 20 min")
  const shift = (s: Spot, to: number) => { s.end += to - s.at; s.at = to; };
  for (let i = 1; i < 5; i++) { const from = spots[i - 1].at + (spots[i].been ? 0 : 0.5); if (spots[i].at < from) shift(spots[i], from); }
  for (let i = 3; i > 0; i--) { const s = spots[i], to = Math.min(s.at, s.been ? Math.max(d.real, spots[0].at) : s.at, spots[i + 1].at); if (to < s.at) shift(s, to); }
  if (running) return { spots, now: spots.findIndex((s) => s.key === 'training') };
  let now = 0;
  for (let i = 1; i < 5; i++) {
    const s = spots[i], p = spots[i - 1], lead = s.key === 'training' ? Math.max(1, s.at - p.at - 2) : s.key === 'lunch' ? 2 : s.key === 'dinner' ? 1.5 : 1.25;
    if (d.real >= clamp(s.at - lead, Math.min(s.at, p.key === 'training' && focus ? p.end + 0.75 : p.at + 0.5), s.at)) now = i;
  }
  return { spots, now };
}
/** When they usually go to bed, in hours (23.5, 24.75); half past ten and a bit when nobody knows. */
const bedOf = (d: Day) => { const b = d.sleep.normal?.bed; return b === undefined ? 23 : (b < 720 ? b + 1440 : b) / 60; };
/** When to be asleep for that hour of getting up: in time for a full night, or at their own bedtime when that gives more. */
export const asleepBy = (d: Day, ring: number) => Math.floor(Math.max(20.5, Math.min(bedOf(d), ring - clamp((d.sleep.normal?.minutes ?? 480) / 60, 7.5, 9))) * 12 + 1e-6) / 12;
/** The night to come, in hours: the phone's alarm, when they get up (the alarm, else their usual time), and when to be asleep for that. */
export function nightOf(d: Day): { bed: number; alarm?: number; asked?: number; ring?: number; by?: number; /** he may have one that can't be seen: another alarm rings before it */ unseen?: true } {
  // nobody sets an alarm for 06:36 or goes to bed at 23:06
  const wake = d.sleep.normal?.wake === undefined ? undefined : Math.round(d.sleep.normal.wake / 5) * 5, soon = (ms?: number) => { const h = ms === undefined ? undefined : d.hourOf(ms); return h !== undefined && h > 27 && h < 37 ? h : undefined; };
  const alarm = soon(d.alarm), asked = alarm === undefined ? soon(d.asked) : undefined, ring = alarm ?? asked ?? (wake === undefined ? undefined : 24 + wake / 60);
  const first = d.alarm === undefined ? undefined : d.hourOf(d.alarm), unseen = alarm === undefined && (d.alarmHidden || (first !== undefined && first > d.real && first <= 27)) ? { unseen: true as const } : {};
  return { ...unseen, bed: bedOf(d), alarm, asked, ring, by: ring === undefined ? undefined : asleepBy(d, ring) };
}

/** The alarm for the night to come: set, being set, or one tap from it; nothing when nobody knows when they get up. */
export function alarmRow(d: Day): Pill | undefined {
  const { alarm, asked, ring, unseen } = nightOf(d), { L } = d;
  // set or not has to be plain at a glance. The phone's clock takes an hour and a minute and rings the next time they come, so
  // before that time this morning it would ring today: nothing is offered then
  return alarm !== undefined ? { t1: L(`Alarm set for ${clockAt(alarm)}`, `Alarm sat til ${clockAt(alarm)}`), t2: ringsWhen(d, alarm), b: { act: 'clock', text: L('Change', 'Ret'), quiet: true } }
    : asked !== undefined ? { t1: L(`Alarm for ${clockAt(asked)}`, `Alarm kl. ${clockAt(asked)}`), t2: L('Setting it now', 'Sætter den nu') }
    // never "none is set" when it only can't be seen: Set would make a second one
    : ring !== undefined && d.real > ring - 24 && unseen ? { t1: L('Is your alarm set?', 'Er din alarm sat?'), t2: L(`You usually get up at ${clockAt(ring)}`, `Du står som regel op ${clockAt(ring)}`), b: { act: 'clock', text: L('Look', 'Se'), quiet: true } }
    : ring !== undefined && d.real > ring - 24 ? { t1: L(`Alarm for ${clockAt(ring)}?`, `Alarm kl. ${clockAt(ring)}?`), t2: L('Your usual time', 'Som du plejer'), b: { act: 'alarm', h: Math.floor(Math.round((ring % 24) * 60) / 60), min: Math.round((ring % 24) * 60) % 60, text: L('Set', 'Sæt') } } : undefined;
}
/** One session in the pill, with what can be done about it now. */
export function sessionRow(d: Day, s: Session): Pill {
  const { L } = d;
  const min = s.workout?.minutes.value ?? s.practice?.minutes.value;
  if (s.done) return { t1: s.name, t2: [s.workout?.lifts.length ? L(`${s.workout.lifts.length} exercise${s.workout.lifts.length === 1 ? '' : 's'}`, `${s.workout.lifts.length} øvelse${s.workout.lifts.length === 1 ? '' : 'r'}`) : '', min ? lengthOf(d, min) : ''].filter(Boolean).join(', ') || L('Done', 'Klaret'), done: true };
  if (s.item?.routine) return { t1: s.name, t2: routineLine(d, s.item.routine), b: { act: 'start', routine: s.item.routine.id, text: 'Start' } };
  const usual = usualPractice(d.t, s.item!.sport!), t2 = [s.timed ? clockAt(s.at) : '', usual ? L(`usually ${lengthOf(d, usual)}`, `plejer at vare ${lengthOf(d, usual)}`) : ''].filter(Boolean).join(', ');
  return s.timed && d.real < s.at ? { t1: s.name, t2: usual ? cap(L(`usually ${lengthOf(d, usual)}`, `plejer at vare ${lengthOf(d, usual)}`)) : dayName(d, s.item!.day) === L('today', 'i dag') ? L('Today', 'I dag') : '', right: clockAt(s.at) }
    // under way: until when, and the button stands back until it is over
    : s.timed && usual && d.real < s.end ? { t1: s.name, t2: L(`Until about ${clockAt(s.end)}`, `Til cirka ${clockAt(s.end)}`), b: { act: 'sport', id: occurrenceId(s.item!), text: 'Log', quiet: true } }
    : { t1: s.name, t2: cap(t2) || L('Today', 'I dag'), b: { act: 'sport', id: occurrenceId(s.item!), text: 'Log' } };
}
/** A meal nobody logged yet: the one they always have with its protein, else the slot itself. */
export function mealAsk(d: Day, s: Slot): Pill {
  const u = d.meals[s], { L } = d, g = u && `${u.protein} g protein`;
  return u ? { t1: u.name[d.lang], t2: u.atLeast ? L(`At least ${g}`, `Mindst ${g}`) : g!, b: { act: 'log', slot: s, refs: u.refs, day: d.key, text: 'Log' } }
    : { t1: slotName(d, s), t2: L('Say it, scan it or search', 'Sig det, scan det eller søg'), b: { act: 'food', slot: s, day: d.key, text: 'Log' } };
}

// ── the five moments ───────────────────────────────────────

export function moments(d: Day): { list: Moment[]; now: number } {
  const { L } = d;
  const last = openDrafts(d.records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  // two hours without a sign of him and it isn't what the day is about any more (engine/workout.ts, `forgotten`)
  const [open, unended] = last && forgotten(d.records, last, d.now) ? [undefined, last] : [last, undefined];
  const today = sessionsOf(d), plan = planOn(d, d.key);
  // the training the day is about: the one running, the one just finished, the next one, one that has passed, the last one done
  const running: Session | undefined = open && { name: open.name.trim() || L('Workout', 'Træning'), text: open.name, at: Math.min(d.real, d.hourOf(open.startedAt ?? open.at)), end: d.real + 0.5, timed: true, done: false };
  const done = today.filter((s) => s.done).sort((a, b) => a.end - b.end);
  const focus = running ?? done.filter((s) => d.real - s.end < 0.75).at(-1) ?? sessionNow(d) ?? today.find((s) => !s.done) ?? done.at(-1);
  const { spots, now } = timetable(d, focus, !!running);
  const at = (key: MomentKey) => spots.findIndex((s) => s.key === key), rel = (key: MomentKey) => Math.sign(at(key) - now);

  // food today
  const eaten = d.foods.filter((f) => f.day === d.key), inSlot = (s: Slot) => eaten.filter((f) => slotOf(f.food) === s);
  const protein = (fs: typeof eaten) => Math.round(fs.reduce((a, f) => a + (f.food.nutrients.protein ?? 0), 0));
  const unsure = eaten.some((f) => f.food.nutrients.protein === undefined), had = protein(eaten), left = d.goal === undefined ? undefined : Math.max(0, Math.round(d.goal) - had);
  const kcal = eaten.length && eaten.every((f) => f.food.nutrients.kcal !== undefined) ? Math.round(eaten.reduce((a, f) => a + f.food.nutrients.kcal!, 0)) : undefined;
  const grams = (n: number) => L(`${n} g protein`, `${n} g protein`);

  /** A meal in the pill. `ahead`: only what it is and when. */
  const mealRow = (s: Slot, ahead = false): Pill => {
    const here = inSlot(s), u = d.meals[s], time = d.mealTimes[s] ?? u?.at, when = spots.find((x) => x.key === s)?.at;
    if (here.length) { const p = here.every((f) => f.food.nutrients.protein !== undefined) ? grams(protein(here)) : L('Logged', 'Logget'); return { t1: slotName(d, s), t2: p, done: true }; }
    const ask = mealAsk(d, s);
    if (!ahead) return ask;
    const { b, ...row } = ask;
    return u ? { ...row, ...(time !== undefined && when !== undefined ? { right: clockAt(when) } : { b: { ...b!, quiet: true } }) }
      : { ...row, ...(time !== undefined ? { t2: L(`Usually around ${clockAt(time / 60)}`, `Plejer at være ${clockAt(time / 60)}`) } : {}), b: { ...b!, quiet: true } };
  };
  const laterRow = (i: PlannedItem): Pill => {
    const when = cap(dayName(d, i.day)), more = i.routine ? routineLine(d, i.routine) : '';
    return { t1: itemName(d, i), t2: [when, more.split(',')[0]].filter(Boolean).join(', '), ...(i.time ? { right: i.time } : {}) };
  };
  const waiting = waitsToday(d);
  /** What comes after a moment that is dealt with. */
  const next = (i: number): Pill => {
    if (waiting && !running) return sessionRow(d, waiting);
    for (let j = i + 1; j < 4; j++) { const s = spots[j].key; if ((s === 'lunch' || s === 'dinner') && d.logsFood && !d.fed && !inSlot(s).length) return mealRow(s, true); }
    return tomorrowRow();
  };
  const tomorrow = planOn(d, addDays(d.key, 1)), tomorrows = tomorrow.items.filter((i) => i.state === 'planned');
  const tomorrowRow = (): Pill => {
    const i = tomorrows[0] ?? nextSession(d);
    return i ? laterRow(i) : { t1: L('Your training', 'Din træning'), t2: L('Workouts and your week', 'Pas og din uge'), b: { act: 'open', tab: 'train', text: L('Open', 'Åbn'), quiet: true } };
  };
  /** One left open stands where he looks now: nothing else can start before it is finished or thrown away. */
  const unendedRow = (s: NonNullable<typeof unended>): Pill => {
    const { done, total } = tally(d.records, s.id), still = L('Still open', 'Stadig åben');
    return { t1: s.name.trim() || L('Workout', 'Træning'), t2: total ? L(`${still}, ${done} of ${total} sets`, `${still}, ${done} af ${total} sæt`) : still, b: { act: 'workout', text: L('Open', 'Åbn') } };
  };
  // the very first open, at whatever hour it is
  const nothingYet = !d.records.some((r) => r.kind !== 'settings');
  const welcome: Omit<Moment, 'at' | 'key'> = { n: '', u: '', l: '', say: [L('Your Coach would like to get to know you.', 'Din Coach vil gerne lære dig at kende.')],
    pill: { t1: L('Start here', 'Start her'), t2: L('About seven minutes', 'Cirka syv minutter'), b: { act: 'coach', text: L('Talk', 'Tal') } } };
  /** Somebody new who left the first talk half way finds their way back to it: a week not made yet comes before anything else, the last questions only when no training waits. */
  const goBack = (m: Omit<Moment, 'at' | 'key'>): Omit<Moment, 'at' | 'key'> => {
    if (!d.talk || running || unended) return m;
    if (d.talk === 'rest') return waiting ? m : { ...m, pill: { t1: L('A few questions left', 'Et par spørgsmål endnu'), t2: L('Your Coach, a few minutes', 'Din Coach, et par minutter'), b: { act: 'coach', text: L('Talk', 'Tal') } } };
    const ready = d.talk === 'week';
    return { n: '', u: '', l: '', say: [ready ? L('Your first week is ready to look at.', 'Din første uge er klar til at se på.') : L('A few more answers and your first week is here.', 'Et par svar mere, så er din første uge her.')],
      pill: { t1: ready ? L('Your first week', 'Din første uge') : L('Go on where you stopped', 'Fortsæt, hvor du slap'), t2: ready ? L('Put it in with one tap', 'Læg den ind med ét tryk') : L('A few minutes', 'Et par minutter'), b: { act: 'coach', text: ready ? L('Look', 'Se') : L('Talk', 'Tal') } } };
  };

  // the training today in a few words, for the other moments
  const main = running ?? waiting, sick = plan.pause;
  const todaySay = sick ? pauseSay(d, sick) : main ? isToday(d, main, !!running)
    : plan.free === 'rest' ? L('A rest day today.', 'Hviledag i dag.') : '';

  // its usual time is long gone: it can still be done, it isn't what comes next
  const stillSay = waiting && !running && !waiting.timed && d.real > waiting.end ? stillTime(d, waiting) : '';

  const morning = (): Omit<Moment, 'at' | 'key'> => {
    const k = rel('morning'), ln = d.ownNight, normal = d.sleep.normal, tracked = d.nights.some((x) => x.day > addDays(d.key, -14));
    const pill = d.logsFood ? (k === 0 && inSlot('breakfast').length ? next(0) : mealRow('breakfast')) : weighRow(d) ?? (k === 0 && waiting ? next(0) : mealRow('breakfast'));
    const past = nightsBefore(d, false);
    if (ln.state === 'known') {
      const m = ln.night.minutes, by = normal ? m - normal.minutes : 0, from = ln.night.start, to = ln.night.end;
      const say = normal && Math.abs(by) >= NEAR_NIGHT ? [by > 0 ? L(`You slept ${by5(d, by)} longer than usual.`, `Du sov ${by5(d, by)} længere end normalt.`) : L(`You slept ${by5(d, -by)} less than usual.`, `Du sov ${by5(d, -by)} mindre end normalt.`)]
        : normal ? [`${usualNight(d)} ${todaySay}`, usualNight(d)]
          : from !== undefined && to !== undefined && !ln.night.napsInside ? [L(`You slept from ${clockAt(d.hourOf(from) + 24)} to ${clockAt(d.hourOf(to))}.`, `Du sov fra ${clockAt(d.hourOf(from) + 24)} til ${clockAt(d.hourOf(to))}.`)] : [todaySay || L('Good morning.', 'Godmorgen.')];
      return { n: span(m), u: 'min', l: ln.night.fromTimes ? L('in bed,\nabout', 'i sengen,\ncirka') : L('slept', 'søvn'), say, pill, ...(past ? { past } : {}) };
    }
    const why = !tracked ? '' : ln.state === 'notYet' ? L('Last night isn’t in yet.', 'Nattens søvn mangler endnu.') : ln.state === 'partial' ? L(`Your watch got ${lengthOf(d, ln.recordedMin)} of the night.`, `Dit ur fik ${lengthOf(d, ln.recordedMin)} af natten.`)
      : ln.state === 'conflict' ? L('Two sources don’t agree on last night.', 'To kilder er ikke enige om natten.') : ln.napMin ? L(`You slept ${lengthOf(d, ln.napMin)}, no night from your watch.`, `Du sov ${lengthOf(d, ln.napMin)}, ingen nat fra dit ur.`) : L('No sleep from your watch.', 'Ingen søvn fra dit ur.');
    const say = [`${why} ${todaySay}`.trim(), todaySay || why].filter(Boolean);
    return { ...weighed(d, left), say: say.length ? say : [L('Good morning.', 'Godmorgen.')], pill };
  };

  const mealMoment = (s: 'lunch' | 'dinner'): Omit<Moment, 'at' | 'key'> => {
    const k = rel(s), here = inSlot(s), name = slotName(d, s), spot = spots[at(s)], before = eaten.filter((f) => d.hourOf(f.food.at) <= spot.at + 0.5);
    const ask = d.fed && !here.length ? next(at(s)) : k > 0 ? mealRow(s, true) : here.length ? (k < 0 ? mealRow(s) : next(at(s))) : mealRow(s);
    const beforeTraining = main && !running && main.at > spot.at && main.at - spot.at < 8 ? main : undefined, ready = beforeTraining?.text;
    const fuel = !beforeTraining || s === 'dinner' ? [] : k > 0 ? [beforeTraining.timed ? L(`Lunch sets you up for ${ready} at ${clockAt(beforeTraining.at)}.`, `Frokosten gør dig klar til ${ready} kl. ${clockAt(beforeTraining.at)}.`) : '', L(`Lunch sets you up for ${ready}.`, `Frokosten gør dig klar til ${ready}.`)]
      : mealFirst(d, s, beforeTraining);
    // someone who doesn't log food isn't told off for it
    if (!d.logsFood) return { ...(d.goal ? { n: num(d, d.goal), u: 'g', l: L('protein\nto reach today', 'protein\nat nå i dag') } : { n: '', u: '', l: '' }), say: [...(k < 0 ? [] : fuel).filter(Boolean), L(`Log ${name.toLowerCase()} and your protein counts here.`, `Log ${name.toLowerCase()}, så tæller dit protein her.`)], pill: mealRow(s) };
    // meals they always log that aren't there yet: then what is left isn't known either
    const steady = steadySlots(d.foods, d.key), gone = (['breakfast', 'lunch'] as const).filter((x) => x !== s && (s === 'dinner' || x === 'breakfast') && !inSlot(x).length && d.mealTimes[x] !== undefined && at(x === 'breakfast' ? 'morning' : 'lunch') < now);
    const met = left === 0, most = unsure && left ? L('protein left,\nat most', 'protein tilbage,\nhøjst') : undefined;
    // the meals still to come before this one, as far as they are known
    const between = (['breakfast', 'lunch'] as const).filter((x) => (s === 'dinner' || x === 'breakfast') && !inSlot(x).length && (x === 'lunch' ? at('lunch') >= now && at('lunch') < at(s) : now === 0));
    const coming = k > 0 && between.length && between.every((x) => d.meals[x]) ? between.reduce((a, x) => a + d.meals[x]!.protein, 0) : 0;
    const then = left === undefined ? 0 : Math.max(0, left - coming), usual = d.meals[s]?.protein;
    if (d.fed && !met && (k >= 0 || s === 'dinner' || !here.length)) return { n: num(d, had), u: 'g', l: unsure ? L('protein\nat least', 'protein\nmindst') : L('protein\neaten', 'protein\nspist'),
      say: [L('That’s all your food for today.', 'Det var al din mad for i dag.')], pill: ask, ...withPast(proteinBefore(d, {})) };
    if (left === undefined) { // no protein goal: what there is, never a gap
      const say = here.length ? [L(`That’s ${name.toLowerCase()}.`, `Det var ${low(name)}.`)] : eaten.length ? [L(`${name} isn’t logged yet.`, `${name} er ikke logget endnu.`)] : [L('Nothing logged yet today.', 'Intet logget endnu i dag.')];
      return { ...(eaten.length ? { n: num(d, had), u: 'g', l: unsure ? L('protein\nat least', 'protein\nmindst') : L('protein\nso far', 'protein\nindtil nu') } : { n: '', u: '', l: '' }), say, pill: ask };
    }
    const blank = here.find((f) => f.food.nutrients.protein === undefined) ?? eaten.find((f) => f.food.nutrients.protein === undefined);
    if (k < 0 && here.length && s === 'lunch') {
      const g = here.includes(blank!) ? 0 : protein(here), after = today.find((x) => x.at > spot.at && x.at - spot.at < 6 && x.timed), hours = after && Math.round(after.at - spot.at);
      return { n: num(d, protein(before)), u: 'g', l: before.some((f) => f.food.nutrients.protein === undefined) ? L('protein,\nat least', 'protein,\nmindst') : L('protein\neaten', 'protein\nspist'), pill: ask, ...withPast(proteinBefore(d, { after: 'lunch', eaten: true })),
        say: [after && hours! >= 1 ? L(`Lunch was ${hours === 1 ? 'an hour' : `${hours} hours`} before ${after.text}.`, `Frokosten lå ${hours === 1 ? 'en time' : `${hours} timer`} før ${after.text}.`) : !g ? L('Lunch is logged, without a protein number.', 'Frokosten er logget, men uden protein.') : L(`Lunch gave you ${g} g of protein.`, `Frokosten gav dig ${g} g protein.`)] };
    }
    if (met) {
      // protein is done and dinner is still to come: what is left is calories
      const room = !d.fed && !here.length && s === 'dinner' && k >= 0 && d.kcalGoal && kcal !== undefined ? Math.round(d.kcalGoal) - kcal : 0;
      if (room > 100) return { n: num(d, room), u: 'kcal', l: L('left for\ndinner', 'tilbage til\naftensmad'), say: [L('Your protein is done for today.', 'Dit protein er i hus for i dag.')], pill: ask };
      return { n: num(d, had), u: 'g', l: L('protein,\ngoal met', 'protein,\nmål nået'), pill: ask, ...withPast(proteinBefore(d, {})),
        say: d.cal !== d.key ? [L(`You hit your protein on ${weekday(d, d.key)}.`, `Du nåede dit protein ${onDay(d, d.key)}.`)] : proteinMet(d) };
    }
    if (left <= CLOSE && s === 'dinner' && here.length) return { n: num(d, had), u: 'g', l: L(`protein,\nof ${num(d, d.goal!)}`, `protein,\naf ${num(d, d.goal!)}`), pill: ask, ...withPast(proteinBefore(d, {})),
      say: [k < 0 ? L('You landed right at your protein goal.', 'Du landede lige ved dit proteinmål.') : L('That’s dinner. You’re right at your protein goal.', 'Det var aftensmaden. Du er lige ved dit proteinmål.')] };
    const after = coming ? L(`protein left\nafter ${between.length > 1 ? 'lunch' : between[0]}`, `protein tilbage\nefter ${low(slotName(d, between.at(-1)!))}`) : undefined;
    const gap = { n: num(d, then), u: 'g', l: most ?? after ?? ((k < 0 && !here.length) || gone.length ? L('protein left\nto log', 'protein tilbage\nat logge') : L('protein\nleft today', 'protein\ntilbage i dag')) };
    const time = d.mealTimes[s];
    // someone who logs now and then is told what is there or what comes, not what is missing
    const missed = gone.filter((x) => steady.has(x));
    if (gone.length && !missed.length && !here.length && k >= 0) {
      const in_ = (['lunch', 'breakfast', 'snack'] as const).find((x) => protein(inSlot(x)));
      const comes = tomorrows[0] ? L(`${itemName(d, tomorrows[0])} tomorrow${tomorrows[0].time ? ` at ${tomorrows[0].time}` : ''}.`, `${itemName(d, tomorrows[0])} i morgen${tomorrows[0].time ? ` kl. ${tomorrows[0].time}` : ''}.`) : tomorrow.free === 'rest' ? L('A rest day tomorrow.', 'Hviledag i morgen.') : '';
      return { ...(eaten.length ? gap : { n: num(d, d.goal!), u: 'g', l: L('protein\nto reach today', 'protein\nat nå i dag') }), pill: ask,
        say: in_ ? [gaveYou(d, in_, protein(inSlot(in_)))] : fuel.length ? fuel.filter(Boolean) : [stillSay || (waiting && !running) ? stillSay || todaySay : s === 'dinner' && comes ? comes : todaySay || L(`Log ${name.toLowerCase()} and your protein counts here.`, `Log ${name.toLowerCase()}, så tæller dit protein her.`)] };
    }
    // lunch written down at 23:15: no dinner comes after that (OnePlus, 27 Dec), and none after the one that is in
    const dines = d.real < LATE && !inSlot('dinner').length;
    const say: string[] = here.length ? (k < 0 ? [L(`${name} is logged. ${then} g of protein to go.`, `${name} er logget. ${then} g protein mangler.`), L(`${name} is logged.`, `${name} er logget.`)]
      : waiting && !running ? (s === 'lunch' ? afterLunch(d, waiting, clockAt(waiting.at), here.includes(blank!) ? 0 : protein(here), dines ? then : Infinity)
        : [waiting.timed ? L(`That’s dinner. Next up is ${waiting.text} at ${clockAt(waiting.at)}.`, `Det var aftensmaden. Næste er ${waiting.text} kl. ${clockAt(waiting.at)}.`) : stillSay ? `${L('That’s dinner.', 'Det var aftensmaden.')} ${stillSay}` : L(`That’s dinner. Next up is ${waiting.text}.`, `Det var aftensmaden. Næste er ${waiting.text}.`)])
        : s === 'lunch' && d.meals.dinner && dines ? lunchThenDinner(d, here.includes(blank!) ? 0 : protein(here), then)
          : s === 'lunch' ? [L(`That’s lunch. ${then} g of protein to go.`, `Det var frokosten. ${then} g protein mangler.`)] : afterDinner(d, then, usualLeft(d, 'dinner')))
      : k < 0 ? [eaten.length ? L(`${name} isn’t logged.`, `${name} er ikke logget.`) : L('Nothing logged yet today.', 'Intet logget endnu i dag.')]
        : missed.length ? [missed.length > 1 ? L('Breakfast and lunch aren’t logged yet.', 'Morgenmad og frokost er ikke logget endnu.') : L(`${slotName(d, missed[0])} isn’t logged yet.`, `${slotName(d, missed[0])} er ikke logget endnu.`)]
          : fuel.length ? fuel.filter(Boolean)
            : blank && s === 'dinner' ? [L(`${loggedName(blank.food, d.lang)} has no protein number.`, `${loggedName(blank.food, d.lang)} mangler et protein-tal.`), L('One thing has no protein number.', 'Én ting mangler et protein-tal.')]
            : usual !== undefined ? [usual >= then ? L(`This ${name.toLowerCase()} gets you to your protein goal.`, `${s === 'lunch' ? 'Frokosten' : 'Aftensmaden'} får dig i mål med protein.`) : usual >= then - 10 ? L(`This ${name.toLowerCase()} gets you close to your goal.`, `${s === 'lunch' ? 'Frokosten' : 'Aftensmaden'} får dig tæt på målet.`)
              : s === 'lunch' ? L(`This lunch leaves ${then - usual} g for the rest of the day.`, `Efter frokosten er der ${then - usual} g tilbage i dag.`)
                // a bit more only covers a small gap; after a day with little in it the dinner is told as it is
                : then - usual <= 45 ? L(`Your usual dinner leaves ${then - usual} g. Have a bit more.`, `Din faste aftensmad mangler ${then - usual} g. Spis lidt mere.`) : L(`Your usual dinner has ${usual} g of protein.`, `Din faste aftensmad har ${usual} g protein.`)]
              : k > 0 && time !== undefined ? [L(`${name} is usually around ${clockAt(time / 60)}.`, `${name} plejer at være omkring ${clockAt(time / 60)}.`)] : !eaten.length ? [L('Nothing logged yet today.', 'Intet logget endnu i dag.')] : [L(`${then} g to go, and ${name.toLowerCase()} is next.`, `${then} g mangler, og ${low(name)} er næste.`)];
    return { ...gap, say, pill: ask, ...(coming || gone.length || (k < 0 && !here.length) ? {} : withPast(proteinBefore(d, here.length ? { after: s } : { before: s }))) };
  };

  const training = (): Omit<Moment, 'at' | 'key'> => {
    const k = rel('training');
    if (open) {
      const min = Math.max(0, Math.floor(elapsedMs(open, d.now) / 60000)), up = open.state === 'paused' ? undefined : nextUp(d.records, open), spent = { n: num(d, min), u: 'min', l: L('so far', 'indtil nu') };
      if (open.state === 'paused') return { ...spent, say: [L('Paused. Pick it up when you’re ready.', 'På pause. Fortsæt, når du er klar.')], pill: null };
      const bare = up ? undefined : nextBare(d.records, open);
      if (bare) {
        const who = inOne(cap(liftName(d, bare.x))), which = bare.warm ? L(`warm-up ${bare.set} of ${bare.of}`, `opvarmning ${bare.set} af ${bare.of}`) : L(`set ${bare.set} of ${bare.of}`, `sæt ${bare.set} af ${bare.of}`), pick = bare.weightless ? L(' Pick a weight.', ' Vælg en vægt.') : '';
        return { ...(bare.reps !== undefined ? { n: num(d, bare.reps), u: bare.reps === 1 ? 'rep' : 'reps', l: liftLabel(d, bare.x) } : spent), say: [`${who}, ${which}.${pick}`, `${cap(which)}.${pick}`], pill: null };
      }
      if (!up && !tally(d.records, open.id).total) return { ...spent, say: [L('Add your first exercise.', 'Tilføj din første øvelse.')], pill: null };
      if (!up) return { ...spent, say: [L('That was the last set. Finish when you’re ready.', 'Det var sidste sæt. Afslut, når du er klar.')], pill: null };
      const name = inOne(cap(liftName(d, up.x))), then = up.then && inOne(cap(liftName(d, up.then)));
      return { ...(up.kg !== undefined ? { n: kilos(d, up.kg), u: d.unit, l: liftLabel(d, up.x, up.reps), opens: { lift: up.x.id, kg: up.kg, reps: up.reps } } : { n: num(d, up.reps), u: 'reps', l: liftLabel(d, up.x) }),
        // which set he is on; how many of them all are done stands in the pill
        say: up.warm ? [up.of > 1 ? L(`${name}, warm-up ${up.set} of ${up.of}.`, `${name}, opvarmning ${up.set} af ${up.of}.`) : L(`${name}, warm-up first.`, `${name}, først opvarmning.`), L('Warm-up first.', 'Først opvarmning.')] : up.then && !up.last ? [L(`${name}, set ${up.set} of ${up.of}. ${then} is next.`, `${name}, sæt ${up.set} af ${up.of}. ${then} er næste.`), L(`Set ${up.set} of ${up.of}. ${then} is next.`, `Sæt ${up.set} af ${up.of}. ${then} er næste.`), L(`${then} is next.`, `${then} er næste.`)] : up.then ? [L(`${name}, last set. ${then} is next.`, `${name}, sidste sæt. ${then} er næste.`), L(`Last set here. ${then} is next.`, `Sidste sæt her. ${then} er næste.`), L('Last set of this one.', 'Sidste sæt af den her.')] : [L(`${name}, set ${up.set} of ${up.of}.`, `${name}, sæt ${up.set} af ${up.of}.`), L(`Set ${up.set} of ${up.of} on this one.`, `Sæt ${up.set} af ${up.of} i den her.`)], pill: null };
    }
    const s = focus;
    if (s?.done) {
      const pill = k < 0 ? sessionRow(d, s) : next(at('training')), min = s.workout?.minutes.value ?? s.practice?.minutes.value ?? undefined;
      // another one is left today: said here, since its button may only come later
      const more = k === 0 && waiting ? { then: [waiting.timed ? isToday(d, waiting) : L(`${cap(waiting.text)} is still to come today.`, `Du mangler stadig ${waiting.text} i dag.`)] } : {};
      if (s.workout) {
        const star = standout(d.t, s.workout.id), rec = star?.kind === 'record' ? star.record : undefined, extra = rec?.kind === 'kg' && d.t.info(rec.exerciseId).logType === 'bodyweightReps', lift = rec?.kind === 'kg' && !extra ? rec.exerciseId : undefined;
        // the number is the lift the words are about: "A new best today" stood over another one's (OnePlus, 27 Dec)
        const entry = s.workout.lifts.find((l) => l.exerciseId === rec?.exerciseId && d.t.info(l.exerciseId).logType === 'weightReps' && l.sets.some((q) => q.kg)) ?? s.workout.lifts.find((l) => l.sets.some((q) => q.kg) && d.t.info(l.exerciseId).logType === 'weightReps');
        const heaviest = entry && [...entry.sets].filter((q) => q.kg).sort((a, b) => b.kg! - a.kg! || (b.reps ?? 0) - (a.reps ?? 0))[0], x = entry && d.t.info(entry.exerciseId);
        // more reps at a lighter weight can be the best of the day: then that set
        const top = rec && rec.kind !== 'kg' && rec.kg && rec.exerciseId === x?.id ? { kg: rec.kg, reps: rec.kind === 'reps' ? rec.value : rec.reps } : heaviest;
        const count = rec?.kind === 'reps' && d.t.info(rec.exerciseId).logType !== 'weightReps' ? `: ${num(d, rec.value)} reps` : '';
        const called = nameless(s.name) ? cap(s.text) : s.name, best = rec?.previous ? kilos(d, rec.previous) : '';
        const head = lift ? turn(d.t.workouts.length, [L('That’s your best yet.', 'Det er din bedste til dato.'), ...(best ? [L(`Your best yet, up from ${best}.`, `Din bedste til dato, op fra ${best}.`)] : [])]) : extra ? L(`A new best on ${liftName(d, d.t.info(rec!.exerciseId))}: +${kilos(d, rec!.value)} ${d.unit}.`, `Ny rekord i ${liftName(d, d.t.info(rec!.exerciseId))}: +${kilos(d, rec!.value)} ${d.unit}.`) : star?.kind === 'moreKilos' ? L(`${kilos(d, star.kilos)} ${d.unit} more than last time.`, `${kilos(d, star.kilos)} ${d.unit} mere end sidst.`) : star?.kind === 'back' ? L('Good to have you back.', 'Godt at have dig tilbage.')
          : star?.kind === 'moreReps' ? L('More reps than last time.', 'Flere gentagelser end sidst.') : rec ? L(`A new best on ${liftName(d, d.t.info(rec.exerciseId))}${count}.`, `Ny rekord i ${liftName(d, d.t.info(rec.exerciseId))}${count}.`) : L(`That’s ${s.text} done.`, `${called} er klaret.`);
        // the name once: the head may have said it already
        const named = head.includes(s.text) || head.includes(called), took = min ? named ? L(` It took ${lengthOf(d, min)}.`, ` Det tog ${lengthOf(d, min)}.`) : L(` ${called} took ${lengthOf(d, min)}.`, ` ${called} tog ${lengthOf(d, min)}.`) : '';
        const say = [head + took, head];
        if (rec && count) return { n: num(d, rec.value), u: 'reps', l: liftLabel(d, d.t.info(rec.exerciseId)), say, ...more, pill };
        if (top && x) {
          const history = (d.t.byLift.get(x.id) ?? []).filter((e) => e.workout.id !== s.workout!.id && e.sets.some((q) => q.kg)).reverse().map((e) => ({ kg: Math.max(...e.sets.map((q) => q.kg ?? 0)), day: e.workout.day }));
          const past = aimPast(d, { x, kg: top.kg!, kind: 'hold', past: history });
          return { n: kilos(d, top.kg!), u: d.unit, l: liftLabel(d, x, top.reps), say, ...more, pill, opens: { lift: x.id, kg: top.kg!, reps: top.reps }, ...withPast(past) };
        }
        return { ...(min ? { n: num(d, min), u: 'min', l: L('trained', 'trænet'), opens: 'week' as const } : { ...weekNumber(d) }), say, ...more, pill };
      }
      return { ...(min ? { n: min >= 60 ? span(min) : num(d, min), u: 'min', l: low(s.name), opens: 'week' as const } : { ...weekNumber(d) }), say: s.practice ? afterPractice(d, s) : [L(`That’s ${s.text} done for today.`, `${s.name} er klaret for i dag.`)], ...more, pill };
    }
    if (s?.item?.sport) {
      const row = sessionRow(d, s), usual = usualPractice(d.t, s.item.sport);
      if (s.timed && d.real < s.at) return { n: span(minutesTo(s.at, d.real)), u: 'min', l: L(`until\n${s.text}`, `til\n${s.text}`), opens: 'week', pill: row,
        say: beforePractice(d, s, clockAt(s.at), d.logsFood && !d.fed && !inSlot('dinner').length && spots[at('dinner')].at >= s.end ? clockAt(spots[at('dinner')].at) : undefined) };
      if (s.timed && d.real < s.end) return { ...(usual ? { n: num(d, Math.max(1, Math.round((s.end - d.real) * 60))), u: 'min', l: L('left,\nabout', 'tilbage,\ncirka'), opens: 'week' as const } : { ...weekNumber(d) }), say: [s.text === low(s.name) ? L(`You’re at ${s.text} now. Log it after.`, `Du er til ${s.text} nu. Log det bagefter.`) : L(`You’re on ${s.text} now. Log it after.`, `Du er på ${s.text} nu. Log den bagefter.`)], pill: row };
      return { ...weekNumber(d), say: [s.timed ? L(`How was ${s.text}?`, `Hvordan gik ${s.text}?`) : L(`${s.name} is on for today.`, `Der er ${s.text} i dag.`)], pill: row };
    }
    // lifting: today's, or on a day without a plan the one that comes next
    const next2 = nextSession(d);
    if (s?.item?.routine) return { ...aimed(d, s.item.routine), pill: sessionRow(d, s), ...(k < 0 ? { say: [L(`${s.name} isn’t logged today.`, `${s.name} er ikke logget i dag.`)] } : {}) };
    if (sick) {
      const days = diffDays(d.key, sick.from) + 1;
      return { n: num(d, days), u: '', l: L(days === 1 ? 'day of\nyour break' : 'days of\nyour break', days === 1 ? 'dag med\npause' : 'dage med\npause'), say: [pauseSay(d, sick)], pill: { t1: L('Back again?', 'Tilbage igen?'), t2: L('Your plan waits for you', 'Din plan venter på dig'), b: { act: 'resume', text: L('I’m back', 'Klar') } } };
    }
    if (plan.free === 'rest' || plan.items.length) {
      const said = plan.items.some((i) => i.state === 'off') ? L('You took today off.', 'Du holder fri i dag.') : L('A rest day.', 'Hviledag.');
      if (!next2) return { ...weekNumber(d), say: [said], pill: tomorrowRow() };
      const line = `${said} ${L(`${itemName(d, next2)} comes ${onDay(d, next2.day)}.`, `${itemName(d, next2)} kommer ${onDay(d, next2.day)}.`)}`;
      return { ...(next2.routine ? aimed(d, next2.routine) : { ...weekNumber(d) }), say: [line, said], pill: laterRow(next2) };
    }
    const list = routineList(d.records), r = list.filter((x) => d.t.workouts.some((w) => w.routineId === x.id)).at(-1) ?? list[0];
    if (r) return { ...aimed(d, r), pill: { t1: r.name, t2: routineLine(d, r), b: { act: 'start', routine: r.id, text: 'Start' } }, say: [L(`Nothing planned. ${r.name} would be next.`, `Intet planlagt. ${r.name} er den næste.`), L('Nothing planned today.', 'Intet planlagt i dag.')] };
    return { ...(d.t.workouts.length ? { ...weekNumber(d) } : { n: '', u: '', l: '' }), say: [L('Pick a program and it shows up here.', 'Vælg et program, så står det her.')], pill: { t1: L('Workout', 'Træning'), t2: L('Choose one or build your own', 'Vælg et eller byg dit eget'), b: { act: 'open', tab: 'train', text: L('Choose', 'Vælg') } } };
  };

  const night = (): Omit<Moment, 'at' | 'key'> => {
    const k = rel('night'), { ring, by } = nightOf(d);
    const asked = sessionNow(d), missed = asked && isOver(d, asked) ? asked : today.find((s) => isOver(d, s)), dinner = d.logsFood && !d.fed && !inSlot('dinner').length;
    const ringRow = alarmRow(d);
    const pill = k > 0 ? ringRow ?? tomorrowRow() : missed ? sessionRow(d, missed) : dinner && d.real < 24 ? mealRow('dinner') : ringRow ?? tomorrowRow();
    const first = tomorrows[0], day = d.cal !== d.key ? L('today', 'i dag') : L('tomorrow', 'i morgen'), restful = tomorrow.free === 'rest', lifting = today.find((s) => !s.done && s.item?.routine && s !== running);
    const what = first ? L(`${itemName(d, first)} ${day}${first.time ? ` at ${first.time}` : ''}.`, `${itemName(d, first)} ${day}${first.time ? ` kl. ${first.time}` : ''}.`) : tomorrow.pause ? ''
      // today's workout isn't there and tomorrow is free: that is the useful thing to know, not "a rest day"
      : restful && lifting && k === 0 ? L(`${cap(day)} is free for ${lifting.text}.`, `Du kan tage ${lifting.text} ${day}.`) : restful ? L(`A rest day ${day}.`, `Hviledag ${day}.`) : '';
    if (ring !== undefined && by !== undefined && d.real < ring - 0.25) {
      const late = k <= 0 && d.real > by;
      const tail = d.real >= 24 ? L('Get what sleep you can.', 'Få den søvn, du kan.') : late ? (first ? L('Sleep now and be fresh tomorrow.', 'Sov nu, så er du frisk.') : L('Time to sleep.', 'Tid til at sove.')) : L(`Be asleep by ${clockAt(by)}.`, `Sov senest kl. ${clockAt(by)}.`);
      const head = missed && k <= 0 ? L(`How was ${missed.text}?`, `Hvordan gik ${missed.text}?`) : what;
      // it comes every evening, so with training ahead it is said in two ways
      const fresh = first && head === what && !late && d.real < 24 ? [L(`Asleep by ${clockAt(by)}, fresh for ${inText(d, first)} ${day}.`, `Sover du kl. ${clockAt(by)}, er du frisk til ${inText(d, first)} ${day}.`)] : [];
      // "for it" only right after the training it means; the tail also stands alone (OnePlus, 31 Dec)
      const whole = first && head === what && late && d.real < 24 ? `${head} ${L('Sleep now and be fresh for it.', 'Sov nu, så er du frisk.')}` : `${head} ${tail}`.trim();
      return { n: span(minutesTo(ring, late ? d.real : by)), u: 'min', l: late ? L(`until\n${clockAt(ring)}`, `til\n${clockAt(ring)}`) : L('sleep\nplanned', 'søvn\nplanlagt'), say: [turn(dayNumber(d), [...fresh, whole]), whole, tail], pill, ...withPast(nightsBefore(d, true)) };
    }
    const say = [`${missed && k <= 0 ? L(`How was ${missed.text}? `, `Hvordan gik ${missed.text}? `) : ''}${what}`.trim() || L('Good night.', 'Godnat.')];
    if (d.goal && eaten.length) return { n: num(d, had), u: 'g', l: unsure ? L('protein\nat least', 'protein\nmindst') : d.fed || (['lunch', 'dinner'] as const).every((x) => inSlot(x).length) ? L('protein\ntoday', 'protein\ni dag') : L('protein\nlogged today', 'protein\nlogget i dag'), say, pill, ...withPast(proteinBefore(d, {})) };
    return { ...(d.t.workouts.length || d.t.practices.length ? { ...weekNumber(d) } : { n: '', u: '', l: '' }), say, pill };
  };

  const tell: Record<MomentKey, () => Omit<Moment, 'at' | 'key'>> = { morning, lunch: () => mealMoment('lunch'), training, dinner: () => mealMoment('dinner'), night };
  return { now, list: spots.map((s, i) => { const m = nothingYet && i === now ? welcome : i === now ? goBack(tell[s.key]()) : tell[s.key](); if (unended && i === now) m.pill = unendedRow(unended); return { key: s.key, at: s.at, ...m, say: [...new Set(m.say.map((x) => x.trim()).filter(Boolean))] }; }) };
}

const toSee = (d: Day, en: string, da: string) => ({ see: d.L(en, da), tip: [d.L(`Tap the number to see ${en}.`, `Tryk på tallet og se ${da}.`)] });
const weekNumber = (d: Day) => ({ ...weekCount(d), u: '', opens: 'week' as const });
const withPast = (past?: Past) => (past ? { past } : {});
/** Never "this morning" or a weekday: at half past four nobody is sure which one that is. */
const ringsWhen = (d: Day, at: number) => (at >= 36 ? (d.real >= 24 ? d.L('Rings later today', 'Ringer senere i dag') : d.L('Rings tomorrow', 'Ringer i morgen')) : d.L('Rings in the morning', d.real >= 24 ? 'Ringer her til morgen' : 'Ringer i morgen tidlig'));
function pauseSay(d: Day, p: NonNullable<DayPlan['pause']>): string {
  const back = p.to ? d.L(`Back ${onDay(d, addDays(p.to, 1))}.`, `Tilbage ${onDay(d, addDays(p.to, 1))}.`) : '';
  const head = p.reason === 'sick' ? d.L('Get well first.', 'Bliv rask først.') : p.reason === 'holiday' ? d.L('Enjoy your time off.', 'Nyd din ferie.') : p.reason === 'injury' ? d.L('Let it heal first.', 'Lad det hele først.') : d.L('You’re on a break.', 'Du holder pause.');
  return `${head} ${back}`.trim();
}
/** The number, the reason and the way here for a routine that is next. */
function aimed(d: Day, r: Routine): Pick<Moment, 'n' | 'u' | 'l' | 'say' | 'past' | 'opens'> {
  const a = aimOf(d, r);
  if (a) return { n: kilos(d, a.kg), u: d.unit, l: liftLabel(d, a.x, a.reps), say: aimSay(d, a), opens: { lift: a.x.id, kg: a.kg, reps: a.reps }, ...withPast(aimPast(d, a)) };
  const n = r.items.length;
  return { ...(n ? { n: num(d, n), u: '', l: d.L(n === 1 ? 'exercise' : 'exercises', n === 1 ? 'øvelse' : 'øvelser') } : { n: '', u: '', l: '' }), say: [d.L('First time with this one. Find weights that fit.', 'Første gang med det her. Find vægte, der passer.')] };
}
/** Today's weigh-in, else the protein goal, else the last weight of the two weeks before. */
function weighed(d: Day, left?: number): Pick<Moment, 'n' | 'u' | 'l' | 'past'> {
  const days = [...d.t.weights.keys()].sort().reverse(), today = d.t.weights.get(d.key), last = days.find((x) => x <= d.key);
  const past = (from: string[]): Past | undefined => { const list = from.slice(0, 3).map((x) => ({ n: kilos(d, d.t.weights.get(x)!.kg), when: cap(dayName(d, x)) })); return list.length ? { list, say: [d.L('Your weigh-ins before this one.', 'Dine vejninger før den her.')], ...toSee(d, 'the times before', 'gangene før') } : undefined; };
  if (today) return { n: kilos(d, today.kg), u: d.unit, l: d.L('this morning', 'i morges'), ...withPast(past(days.filter((x) => x < d.key))) };
  if (d.goal && d.logsFood) return { n: num(d, left ?? d.goal), u: 'g', l: left !== undefined && left < d.goal ? d.L('protein\nleft today', 'protein\ntilbage i dag') : d.L('protein\nto reach today', 'protein\nat nå i dag') };
  if (last && diffDays(d.key, last) <= 14) return { n: kilos(d, d.t.weights.get(last)!.kg), u: d.unit, l: d.L(`weighed\n${onDay(d, last)}`, `vejet\n${onDay(d, last)}`), ...withPast(past(days.filter((x) => x < last))) };
  if (d.goal) return { n: num(d, d.goal), u: 'g', l: d.L('protein\nto reach today', 'protein\nat nå i dag') };
  return { n: '', u: '', l: '' };
}
/** The nights before: with last night first in the evening, without it in the morning (it is the big number then). */
function nightsBefore(d: Day, evening: boolean): Past | undefined {
  const nights = d.nights.filter((n) => (evening ? n.day <= d.night : n.day < d.key) && diffDays(d.key, n.day) <= 14), ln = d.sleep.lastNight;
  // the watch cut last night short: it still stands first, with what there is of it
  if (evening && ln.state === 'partial') return { ...toSee(d, 'the nights before', 'nætterne før'), list: [{ n: span(ln.recordedMin), when: d.L('Last night', 'I nat') }, ...nights.slice(0, 2).map((n) => ({ n: span(n.minutes), when: cap(dayName(d, n.day)) }))], say: [d.L(`Your watch got ${lengthOf(d, ln.recordedMin)} of last night. There may be more.`, `Dit ur fik ${lengthOf(d, ln.recordedMin)} af natten. Der kan være mere.`)] };
  const list = nights.slice(0, 3);
  if (!list.length) return undefined;
  const avg = mean(list.map((n) => n.minutes)), close = list.length === 3 && list.every((n) => Math.abs(n.minutes - avg) <= 40), last = list[0], normal = d.sleep.normal;
  const week = d.nights.filter((n) => diffDays(d.key, n.day) < 7), longest = week.length >= 4 && last.day === d.night && week.every((n) => n === last || n.minutes < last.minutes);
  return { ...toSee(d, 'the nights before', 'nætterne før'), list: list.map((n) => ({ n: span(n.minutes), when: n.day === d.night ? d.L('Last night', 'I nat') : cap(dayName(d, n.day)) })),
    say: [evening && last.day === d.night ? (longest ? d.L(`Last night you got ${lengthOf(d, last.minutes)}, your longest in a week.`, `I nat fik du ${lengthOf(d, last.minutes)}, ugens længste.`) : d.L(`Last night you got ${lengthOf(d, last.minutes)}.`, `I nat fik du ${lengthOf(d, last.minutes)}.`))
      : close ? d.L(`The three nights before were closer to ${lengthOf(d, Math.round(avg / 5) * 5)}.`, `De tre nætter før var tættere på ${lengthOf(d, Math.round(avg / 5) * 5)}.`) : normal ? d.L(`Your usual night is ${lengthOf(d, normal.minutes)}.`, `Din normale nat er ${lengthOf(d, normal.minutes)}.`) : d.L('The nights before.', 'Nætterne før.')] };
}
/** The same protein number on earlier days: before or after that day's own lunch or dinner, or at the end of the day. */
function proteinBefore(d: Day, o: { before?: Slot; after?: Slot; eaten?: true }): Past | undefined {
  const slot = o.before ?? o.after, rows = proteinDays(d, o);
  if (!rows.length) return undefined;
  const usual = Math.round(mean(rows.map((r) => r.v))), met = rows.filter((r) => r.met).length, name = slot && low(slotName(d, slot));
  return { list: rows.slice(0, 3).map((r) => ({ n: num(d, r.v), when: cap(dayName(d, r.day)) })), ...toSee(d, 'your other days', 'dine andre dage'),
    say: [rows.length < 3 ? d.L('The days before, as far as they’re logged.', 'Dagene før, så vidt de er logget.') : !slot ? d.L(`You hit it on ${met} of the last ${rows.length} logged days.`, `Du nåede det ${met} af de sidste ${rows.length} loggede dage.`)
      : o.eaten ? d.L(`Most days you’ve had about ${usual} g after ${name}.`, `De fleste dage har du fået ${usual} g efter ${name}.`)
        : d.L(`You usually have about ${usual} g left ${o.before ? 'before' : 'after'} ${name}.`, `Du plejer at mangle ca. ${usual} g ${o.before ? 'før' : 'efter'} ${name}.`)] };
}
function proteinDays(d: Day, o: { before?: Slot; after?: Slot; eaten?: true }): { day: string; v: number; met: boolean }[] {
  if (!d.goal) return [];
  const goal = Math.round(d.goal), slot = o.before ?? o.after, days = [...new Set(d.foods.map((f) => f.day))].filter((x) => x < d.key && diffDays(d.key, x) <= 14).sort().reverse();
  return days.flatMap((day) => {
    const all = d.foods.filter((f) => f.day === day), meal = slot && all.filter((f) => slotOf(f.food) === slot).map((f) => f.food.at);
    if (meal && !meal.length) return [];
    const to = !meal ? Infinity : o.before ? Math.min(...meal) - 1 : Math.min(...meal) + HOUR / 2, foods = all.filter((f) => f.food.at <= to);
    if (!foods.length || foods.some((f) => f.food.nutrients.protein === undefined)) return [];
    const had = Math.round(foods.reduce((a, f) => a + f.food.nutrients.protein!, 0));
    return [{ day, v: slot && !o.eaten ? Math.max(0, goal - had) : had, met: had >= (targetsOn(d.settings, day).protein ?? goal) }];
  });
}
/** What is usually left after that meal, from at least three days. */
function usualLeft(d: Day, after: Slot): number | undefined {
  const rows = proteinDays(d, { after });
  return rows.length < 3 ? undefined : Math.round(mean(rows.map((r) => r.v)));
}
/** For someone who weighs in by hand: today's, or the button for it. */
export function weighRow(d: Day): Pill | undefined {
  const last = [...d.t.weights.keys()].filter((x) => x <= d.key).sort().at(-1);
  if (!last || diffDays(d.key, last) > 14) return undefined;
  const kg = `${kilos(d, d.t.weights.get(last)!.kg)} ${d.unit}`, t1 = d.L('Weight', 'Vægt');
  return last === d.key ? { t1, t2: kg, done: true } : { t1, t2: d.L(`${kg} ${onDay(d, last)}`, `${kg} ${onDay(d, last)}`), b: { act: 'weigh', text: 'Log' } };
}
