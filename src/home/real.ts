/**
 * The home's facts from his own data (read only): planned workouts, his usual meals, today's food and protein, and a
 * workout running or just finished, laid out the way story.ts reads them (wall-clock minutes from this week's Monday).
 * Nothing here writes; the home's buttons open Train and Food, where the real action happens.
 *
 * Missing data is not truth (his rule, 2 Dec): a meal not logged is unknown, never zero; a food without a protein value
 * makes that meal's amount unknown, so the home claims no total or gap that day. What there is no data for stays out:
 * no sleep, wake, alarm, bedtime or fixed points (work, class) yet, so those stories don't show. His plan has days, not
 * hours, so a planned workout is `anytime` that day, never given a time he didn't set.
 */
import type { Activity, ActivityType, AnyRecord, FoodLog, Session as Workout, Settings } from '../engine/model';
import { dailyFoods } from '../engine/planned-meals';
import { addDays, dayKeyAt, diffDays, wallClock } from '../engine/time';
import { exerciseInfo, nextSet, performancesByExercise, countable, routineFor, valuesFor } from '../engine/training';
import { elapsedMs, openDrafts, restLeftMs, sessionDay, setsOf } from '../engine/workout';
import { amountLabel } from '../food/day';
import type { Facts, Home, Lang } from './story';

type Out = Omit<Facts, 'seen' | 'visit'>;
type Slot = Out['food']['logged'][number];
const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** A usual meal: the same food in the same meal, at that hour (within an hour of its usual time), on 4 of the last 14 days. */
const USUAL = { days: 14, times: 4, near: 60 } as const;
/** How many days ahead the home looks for planned workouts ("Legs on Saturday."). */
const AHEAD = 7;
/** A Monday: story.ts's day 0 (weekday = day % 7). */
const EPOCH = '2024-01-01';

const ACTIVITY: Record<ActivityType, { en: string; da: string }> = {
  wrestling: { en: 'Wrestling', da: 'Brydning' }, run: { en: 'Run', da: 'Løb' }, walk: { en: 'Walk', da: 'Gåtur' },
  cycle: { en: 'Cycling', da: 'Cykling' }, swim: { en: 'Swim', da: 'Svømning' }, row: { en: 'Rowing', da: 'Roning' },
  hike: { en: 'Hike', da: 'Vandretur' }, mobility: { en: 'Mobility', da: 'Mobilitet' }, stairs: { en: 'Stairs', da: 'Trapper' },
  warmup: { en: 'Warm-up', da: 'Opvarmning' }, recovery: { en: 'Recovery', da: 'Restitution' }, other: { en: 'Activity', da: 'Aktivitet' },
};

const same = (s: string) => ({ en: s, da: s });
/** A workout's name as he wrote it; one he left blank is called what it is. */
const named = (s: string | undefined) => (s?.trim() ? same(s.trim()) : { en: 'Workout', da: 'Træning' });

/** On his data the home only reads: a button opens the screen where the thing is done, so its word says that and no
 *  more. "Start", "Log", "Done", "Skip" or "End" would promise a write the tap doesn't make (DESIGN.md 9.3). */
export function readOnly<H extends Home>(h: H, l: Lang): H {
  return h.pill ? { ...h, pill: { ...h.pill, button: l === 'en' ? 'Open' : 'Åbn' } } : h;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

const DAYS = {
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  da: ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'],
};
const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  da: ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'],
};
/** Today's date line on the phone's own clock: "Monday 14 Dec" / "Mandag 14. dec." */
export function todayLine(ms: number, l: 'en' | 'da'): string {
  const t = new Date(ms);
  const wd = DAYS[l][(t.getDay() + 6) % 7], mon = MONTHS[l][t.getMonth()];
  return l === 'en' ? `${wd} ${t.getDate()} ${mon}` : `${wd} ${t.getDate()}. ${mon}`;
}

/** Everything the home reads from his data at `nowMs`. */
export const realFacts = (all: AnyRecord[], nowMs: number, tz: string): Out => ({ ...realDay(all, nowMs, tz), running: realRunning(all, nowMs) });

/** The athlete day a meal button on the home belongs to, for the food sheet: undefined when it is today's (logged now),
 *  else that day, so tomorrow's 00:15 snack is logged on tomorrow and not on today (Codex). `day` is story.ts's
 *  calendar day number; a usual meal before the day-start hour counts on the day before, as in realDay. */
export function mealDay(all: AnyRecord[], nowMs: number, tz: string, usual: { slot: string; at: number }[], day: number, slot: string): string | undefined {
  const settings = all.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const dayStart = settings?.dayStartHour ?? 0;
  const at = usual.find((u) => u.slot === slot)?.at;
  const key = addDays(EPOCH, at !== undefined && at < dayStart * 60 ? day - 1 : day);
  return key === dayKeyAt(nowMs, tz, dayStart) ? undefined : key;
}

/** All but the running workout: it changes only with his data or the minute, so the home works it out once a minute. */
export function realDay(all: AnyRecord[], nowMs: number, tz: string): Omit<Out, 'running'> {
  const records = all.filter((r) => !r.deleted);
  const settings = records.find((r): r is Settings => r.kind === 'settings');
  const dayStart = settings?.dayStartHour ?? 0;

  // story.ts's clock: minutes from one fixed Monday 00:00 on his phone's wall clock, so a day's number never repeats from
  // one week to the next (the presenter keeps "shown once" by day; Codex)
  const calToday = dayKeyAt(nowMs, tz);
  const monday = EPOCH;
  const tOf = (ms: number) => {
    const c = wallClock(ms, tz);
    return diffDays(dayKeyAt(ms, tz), monday) * 1440 + c.h * 60 + c.min;
  };
  const dayT = (key: string) => diffDays(key, monday) * 1440;
  const minuteOfDay = (ms: number) => { const c = wallClock(ms, tz); return c.h * 60 + c.min; };
  const now = tOf(nowMs);

  const workouts = records.filter((r): r is Workout => r.kind === 'session');
  const activities = records.filter((r): r is Activity => r.kind === 'activity');
  const dayOf = (r: AnyRecord) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);

  // ── planned workouts: today and the week ahead ──
  const plan = records.find((r) => r.kind === 'plan');
  const sessions: Out['sessions'] = [];
  for (let i = 0; i <= AHEAD; i++) {
    const key = addDays(calToday, i);
    // a rotation only says what is next, not which day: later days count only when a workout was moved onto them
    const fixedDay = !plan || plan.mode === 'weekly' || plan.overrides.some((o) => o.date === key)
      || records.some((r) => r.kind === 'routine' && r.oneOff === key);
    const routine = i === 0 || fixedDay ? routineFor(records, key) : null;
    // a workout started that day (finished, open, or stopped early) settles it: no "not logged" over one he did
    // on its athlete day, as Train counts it: a 01:00 workout before a 04:00 day start is the day before's (Codex)
    const tried = workouts.some((w) => w.state !== 'planned' && w.state !== 'discarded' && w.startedAt !== undefined
      && sessionDay(w, dayStart) === key);
    if (routine) {
      sessions.push({ id: `plan:${key}:${routine.id}`, name: named(routine.name), at: dayT(key), anytime: true,
        exercises: routine.items.length || undefined, done: tried || undefined });
    }
    for (const type of plan?.activities[new Date(`${key}T12:00:00Z`).getUTCDay()] ?? []) {
      const did = activities.some((a) => a.type === type && dayOf(a) === key);
      sessions.push({ id: `activity:${key}:${type}`, name: ACTIVITY[type], at: dayT(key), anytime: true, done: did || undefined });
    }
  }

  // ── a workout just finished today ──
  const fin = workouts.filter((w) => w.state === 'finished' && w.endedAt !== undefined && dayKeyAt(w.endedAt, w.tz) === calToday)
    .sort((a, b) => b.endedAt! - a.endedAt!)[0];
  const finished: Out['finished'] = fin ? { id: fin.id, name: named(fin.name), endedAt: tOf(fin.endedAt!) } : undefined;
  // his most recent finished workout on any day, for the quiet home's last true thing
  const lastW = workouts.filter((w) => w.state === 'finished' && w.endedAt !== undefined && w.endedAt <= nowMs)
    .sort((a, b) => b.endedAt! - a.endedAt!)[0];
  const lastWorkout = lastW ? { name: named(lastW.name), endedAt: tOf(lastW.endedAt!) } : undefined;

  // ── food: his usual meals, then today's meals and tomorrow's already settled ──
  const foods = dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food'), dayOf);
  const today = dayKeyAt(nowMs, tz, dayStart);
  // a food in a meal of his own naming counts as a snack
  const slotOf = (f: FoodLog): Slot => (SLOTS.includes(f.meal as Slot) ? (f.meal as Slot) : 'snack');
  const usual: Out['food']['usual'] = [];
  const since = addDays(today, -USUAL.days);
  const recent = foods.filter((f) => { const d = dayOf(f); return d >= since && d < today; });
  for (const slot of SLOTS) {
    const by = new Map<string, FoodLog[]>();
    for (const f of recent) {
      if (slotOf(f) !== slot) continue;
      const k = f.foodRef ?? `name:${f.name.toLowerCase()}`;
      (by.get(k) ?? by.set(k, []).get(k)!).push(f);
    }
    let best: { at: number; times: number; last: FoodLog } | undefined;
    for (const logs of by.values()) {
      // his usual time: the logged time with the most others near it, on a clock that wraps at midnight, so 23:50 and
      // 00:10 are one habit (Codex)
      const gap = (a: number, b: number) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };
      const mins = logs.map((f) => minuteOfDay(f.at)).sort((a, b) => a - b);
      const around = (m: number) => mins.filter((x) => gap(x, m) <= USUAL.near).length;
      const centre = mins.reduce((a, m) => (around(m) > around(a) ? m : a), mins[0]);
      const near = logs.filter((f) => gap(minuteOfDay(f.at), centre) <= USUAL.near);
      // the middle of that habit, measured across midnight from its centre
      const offs = near.map((f) => ((minuteOfDay(f.at) - centre + 2160) % 1440) - 720).sort((a, b) => a - b);
      const at = (centre + offs[Math.floor((offs.length - 1) / 2)] + 1440) % 1440;
      const times = new Set(near.map(dayOf)).size;
      const last = near.reduce((a, b) => (b.at > a.at ? b : a), near[0]);
      // the pill says what Log saves, so a food without a protein value is never offered in one tap
      if (times < USUAL.times || last.nutrients.protein === undefined) continue;
      if (!best || times > best.times || (times === best.times && last.at > best.last.at)) best = { at, times, last };
    }
    if (best) {
      const m = best.last;
      usual.push({ slot, at: best.at, timesIn14Days: best.times,
        meal: { name: same(m.name), portion: same(amountLabel(m)), protein: Math.round(m.nutrients.protein!) } });
    }
  }

  // story.ts asks about a meal on a calendar day ("today's lunch", "the 00:15 snack after midnight"); its food counts on
  // his athlete day, so a usual meal before his day-start hour belongs to the day before (Codex)
  const usualAt = new Map(usual.map((u) => [u.slot, u.at]));
  const athleteDayOf = (calDay: string, slot: Slot) => {
    const m = usualAt.get(slot);
    if (m === undefined) return calDay === calToday ? today : addDays(today, diffDays(calDay, calToday));
    return m < dayStart * 60 ? addDays(calDay, -1) : calDay;
  };
  const completeOn = (d: string) => records.some((r) => r.kind === 'dayNote' && r.foodComplete === true && dayOf(r) === d);
  /** How a slot stands on an athlete day: logged with known amounts, eaten with an unknown amount, answered by a day
   *  marked complete in Food ("That's everything I ate", Codex), or open. */
  const stateOf = (slot: Slot, d: string): 'logged' | 'unknown' | 'skipped' | undefined => {
    const inSlot = foods.filter((f) => slotOf(f) === slot && dayOf(f) === d);
    if (inSlot.length) return inSlot.every((f) => f.nutrients.protein !== undefined) ? 'logged' : 'unknown';
    return completeOn(d) ? 'skipped' : undefined;
  };
  const logged: Slot[] = [], unknown: Slot[] = [], skipped: Slot[] = [];
  for (const slot of SLOTS) {
    const st = stateOf(slot, athleteDayOf(calToday, slot));
    if (st) ({ logged, unknown, skipped })[st].push(slot);
  }
  // a food without a protein value on today's athlete day makes the day's amount unknown, whichever calendar
  // occurrence its meal settles: no total or gap is claimed over it (Codex)
  for (const f of foods) {
    if (dayOf(f) !== today || f.nutrients.protein !== undefined) continue;
    const slot = slotOf(f);
    if (unknown.includes(slot)) continue;
    for (const list of [logged, skipped]) { const i = list.indexOf(slot); if (i >= 0) list.splice(i, 1); }
    unknown.push(slot);
  }
  const calTomorrow = addDays(calToday, 1);
  const tomorrowSettled = SLOTS.filter((slot) => stateOf(slot, athleteDayOf(calTomorrow, slot)) !== undefined);
  // a usual meal before the day-start hour, still to come after midnight, counts in today's protein: yesterday's
  // settled occurrence of it must not drop tonight's from the projection (Codex)
  const tonightToCome = usual.filter((u) => u.at < dayStart * 60 && athleteDayOf(calTomorrow, u.slot) === today
    && stateOf(u.slot, today) === undefined).map((u) => u.slot);
  const proteinLogged = round1(foods.filter((f) => dayOf(f) === today).reduce((a, f) => a + (f.nutrients.protein ?? 0), 0));
  // before his day-start hour the protein total is still the day before's, while the next meal may already count on the
  // new day: no goal claim joins the two (Codex)
  const goal = minuteOfDay(nowMs) < dayStart * 60 ? undefined : settings?.targets.protein;

  // days with anything he logged or did; 0 = the very first open
  const days = new Set<string>();
  for (const r of records) {
    if (r.kind === 'food' || r.kind === 'activity' || r.kind === 'bodyweight' || r.kind === 'water') days.add(dayOf(r));
    else if (r.kind === 'session' && r.startedAt !== undefined && r.state !== 'discarded') days.add(sessionDay(r, dayStart));
  }

  return {
    now, dataDays: days.size, fixed: [], sessions, finished, lastWorkout,
    food: { proteinGoal: typeof goal === 'number' && goal > 0 ? goal : undefined, proteinLogged, usual, extras: [], logged, skipped, unknown, tomorrowSettled, tonightToCome },
    sleep: {},
  };
}

/** The workout running now, the newest open one as Train shows it, worked out every second (rest counts down). */
export function realRunning(all: AnyRecord[], nowMs: number): Out['running'] {
  const records = all.filter((r) => !r.deleted);
  const open = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  if (!open) return undefined;
  const groups = setsOf(records, open.id);
  const doneAts = groups.flatMap((g) => g.sets).map((s) => s.done?.at).filter((x): x is number => x !== undefined);
  // a resume in Train starts the clock again: a long pause is not inactivity once he is back (Codex)
  const resumed = open.events.filter((e) => e.type === 'resume').map((e) => e.at);
  const last = Math.max(open.startedAt ?? open.at, ...doneAts, ...resumed);
  const idleMin = Math.max(0, Math.floor((nowMs - last) / 60000));
  const elapsedMin = Math.floor(elapsedMs(open, nowMs) / 60000);
  // a workout he paused shows as paused (Open), whatever the clock says
  const next = open.state === 'paused' ? undefined : nextUp(records, open);
  const left = restLeftMs(open.rest, nowMs);
  const resting = next !== undefined && left !== null && left > 0;
  if (open.state === 'paused') return { id: open.id, name: named(open.name), phase: 'work', idleMin, elapsedMin };
  return next ? {
    id: open.id, name: named(open.name), phase: resting ? 'rest' : 'work', next, idleMin, elapsedMin,
    restLeftS: resting ? Math.ceil(left! / 1000) : undefined,
    restAfterSetId: resting ? open.rest!.afterSetId ?? `rest@${open.rest!.startedAt}` : undefined,
  } : { id: open.id, name: named(open.name), phase: 'practice', idleMin, elapsedMin };
}

/** The set Train will ask for next, with what Train shows for it (its plan, else last time, else the set before). Only
 *  a set with reps to show; a timed or distance set leaves the workout as "in progress". */
function nextUp(records: AnyRecord[], w: Workout): NonNullable<Out['running']>['next'] {
  const n = nextSet(records, w.id);
  if (!n) return undefined;
  const group = setsOf(records, w.id).find((g) => g.slot.id === n.slot.id);
  const kin = (group?.sets ?? []).filter((s) => s.type === n.set.type);
  const warm = n.set.type === 'warmup';
  let prev, here;
  if (!warm) {
    const past = performancesByExercise(records, [n.slot.exerciseId], w.id).get(n.slot.exerciseId) ?? [];
    const prevSets = past[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
    const before = kin.slice(0, kin.findIndex((s) => s.id === n.set.id));
    prev = prevSets[Math.min(before.length, prevSets.length - 1)];
    here = [...before].reverse().find((s) => s.done)?.done;
  }
  // a timed or distance exercise is measured in seconds or metres, never reps, even when its plan carries a rep range (Codex)
  const x = exerciseInfo(n.slot.exerciseId, records);
  if (x.logType === 'duration' || x.logType === 'distance') return undefined;
  const v = valuesFor(n.set, warm ? undefined : prev ?? here);
  if (v.reps === undefined) return undefined;
  return { setId: n.set.id, lift: { en: x.name, da: x.nameDa ?? x.name }, ...(v.kg !== undefined ? { kg: v.kg } : {}), reps: v.reps,
    set: kin.findIndex((s) => s.id === n.set.id) + 1, of: kin.length };
}
