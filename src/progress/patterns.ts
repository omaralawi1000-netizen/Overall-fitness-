/**
 * Patterns in their own log that they may not see: does what comes before a workout (the night, the food, a day off, the
 * hour) go together with how the lifts went? Rules, and how often it is right and wrong: docs/patterns.md.
 *
 * Three things keep it honest. A lift is only compared with itself just before and after, inside the same four weeks. All
 * questions are judged together, against the same workouts shuffled, because of ten questions one looks true by chance. And
 * what isn't logged is unknown, never "didn't". It says that two things go together, never that one causes the other.
 */
import type { AnyRecord, FoodLog } from '../engine/model';
import { addDays, dayKeyAt, diffDays, wallClock } from '../engine/time';
import { momentOn } from '../engine/when';
import { bestsOf } from '../engine/training';
import { foodByDay, type DayFood } from '../food/totals';
import { nightUnder, quantile, sum } from '../health/sleep';
import { clockTimes, nightsBefore, offTheLine } from '../health/training';
import { bodyKg, measureOf, once, score, type Training } from './read';

/** One question with its answer for a day: `night:420` a night of 7 hours or more, `carbs:60` 60 g or more before training. */
export type Ask = { kind: 'night' | 'carbs' | 'pause' | 'hour' | 'dayBefore'; line: number } | { kind: 'food'; /** the food's id, or its name */ id: string } | { kind: 'ate' | 'dayOff' };
/** Things that change along with the others: looked at so a pattern isn't blamed on the wrong one, never brought up themselves. */
type Beside = Ask | { kind: 'weekend' | 'bigWeek' };

export interface Pattern {
  ask: Ask;
  /** how the lifts were on the days with it, against the days without, in percent; pulled a little towards nothing, since what stands out is often partly luck */
  percent: number;
  /** days with it and without it */
  days: [number, number];
  /** 'likely': chance alone hardly does this. 'maybe': it does now and then */
  sure: 'likely' | 'maybe';
  /** another thing that was there on mostly the same days and explains as much, so it can be that instead */
  beside?: Beside;
  /** what `food` is called, as logged last */
  food?: FoodLog;
}
/** `new`: too few workouts to compare anything. `log`: too few days where the log tells. `same`: it tells, and it is nearly always the same. */
export type Missing = 'new' | 'log' | 'same';
export interface Patterns {
  /** best first; mostly none */
  found: Pattern[];
  /** looked at on enough days, and nothing clear: that is not "it doesn't matter" */
  nothing: Ask[];
  /** not looked at, and what is in the way */
  tooFew: { kind: Ask['kind']; why: Missing }[];
}

/** It looks once in four weeks, at everything up to then: looking every day would find something sooner or later in anybody's log. */
const LOOK_EVERY = 28;
const DAYS_BACK = 364;
const NEEDED = 8;
const PERIODS = 3;
const WORTH_NAMING = 1.5;
/** of 1,000 logs without any pattern in them, how many may look like this one or better: strict, because it looks 13 times a year */
const MAYBE = 0.006;
const LIKELY = 0.0015;
const SHUFFLES = 1000;
/** under the first no shuffle will ever call it anything, over the second every one does: a phone is spared the work */
const WORTH_SHUFFLING = 2.7;
const BEYOND_CHANCE = 6;
/** one light week or one odd set doesn't decide */
const MOST_OFF = 10;
/** a fifth set is mostly something extra */
const SETS = 4;
const BEFORE_MS = 4 * 3600_000;
const A_MEAL = 100;
const FOODS = 3;
/** a bad idea to try the other way round: sleep less, eat less, never rest */
const ONE_WAY = new Set<Beside['kind']>(['night', 'dayBefore', 'dayOff']);

export const askKey = (a: Beside): string => ('line' in a ? `${a.kind}:${a.line}` : 'id' in a ? `${a.kind}:${encodeURIComponent(a.id)}` : a.kind);
export function askOf(key: string): Ask | undefined {
  const [kind, rest = ''] = key.split(':'), line = Number(rest);
  if (kind === 'ate' || kind === 'dayOff') return { kind };
  if (kind === 'food') return rest ? { kind, id: decodeURIComponent(rest) } : undefined;
  return (kind === 'night' || kind === 'carbs' || kind === 'pause' || kind === 'hour' || kind === 'dayBefore') && rest && Number.isFinite(line) ? { kind, line } : undefined;
}

// ── the days ─────────────────────────────────────────────

/** A day with lifts, and what is known of it. `off`: how its lifts were, in percent, against the same lifts around then. */
interface LiftDay { day: string; off: number; id: string; start?: number }

function liftDays(t: Training, from: string, to: string): LiftDay[] {
  const weighed = [...t.weights].filter(([d]) => d <= to).at(-1)?.[1], body = weighed?.kg ?? bodyKg(t), offs = new Map<string, number[]>(), timed = clockTimes(t);
  for (const [id, entries] of t.byLift) {
    const measure = measureOf(t, id);
    if (measure === 'time' || measure === 'distance') continue;
    // the first set against first sets, the second against second ones: whoever repeats the same top set shows a good day in
    // the sets after it, and a workout with a set less isn't better for it
    const nth: Map<string, { at: number; value: number }>[] = [];
    for (const { workout: w, sets } of entries) {
      if (w.day < from || w.day > to) continue;
      sets.slice(0, SETS).forEach((x, i) => {
        const value = measure === 'weight' ? bestsOf([x]).e1rm : score(measure, x, body), on = (nth[i] ??= new Map());
        if (value > (on.get(w.day)?.value ?? 0)) on.set(w.day, { at: w.at, value });
      });
    }
    const mine = new Map<string, number[]>();
    for (const on of nth) { if (!on) continue; const at = [...on.keys()]; offTheLine([...on.values()]).forEach((off, i) => { if (off !== undefined) mine.set(at[i], [...(mine.get(at[i]) ?? []), off]); }); }
    for (const [day, xs] of mine) offs.set(day, [...(offs.get(day) ?? []), Math.max(-MOST_OFF, Math.min(MOST_OFF, sum(xs) / xs.length))]);
  }
  const first = new Map<string, string>();
  for (const w of t.workouts) if (w.lifts.length && !first.has(w.day)) first.set(w.day, w.id);
  return [...offs].map(([day, xs]) => { const id = first.get(day)!, start = timed.get(id); return { day, off: sum(xs) / xs.length, id, ...(start !== undefined ? { start } : {}) }; }).sort((a, b) => (a.day < b.day ? -1 : 1));
}

const USUAL: Record<string, [from: number, to: number, at: number]> = { breakfast: [4, 12, 8], lunch: [10, 16, 12], dinner: [15, 24, 18] };
const SAME_TIME = 2 * 60_000;
/** the hours the app itself puts on food for another day (src/food/again.ts, src/engine/when.ts) */
const OWN_GUESS = [8, 12, 15, 18];
/**
 * Is `at` when it was eaten? A time that isn't the moment of writing is one they said, unless the food was put on another day
 * and stands at an hour the app picks itself. Written down as it was eaten is known too, but not breakfast at nine in the
 * evening, not when more than one meal was written down at once (then the day was told afterwards), and not when the moment
 * lies on another day than the food. Old Aven kept only the moment of writing, so its food goes by the same.
 * `at` undefined: some time that day, nobody knows when.
 */
function eatenAt(f: FoodLog, on: string, day: FoodLog[], dayStart: number): { at?: number; known: boolean } {
  const c = wallClock(f.at, f.tz), usual = USUAL[f.meal], unknown = () => ({ ...(usual ? { at: momentOn(on, { h: usual[2], min: 0 }, f.tz) } : {}), known: false });
  if (dayKeyAt(f.at, f.tz, dayStart) !== on) return unknown();
  if (Math.abs(f.createdAt - f.at) > SAME_TIME) return dayKeyAt(f.createdAt, f.tz, dayStart) !== on && c.min === 0 && OWN_GUESS.includes(c.h) ? unknown() : { at: f.at, known: true };
  const told = day.some((o) => o.meal !== f.meal && Math.abs(o.createdAt - f.createdAt) <= SAME_TIME);
  return told || (usual && (c.h < usual[0] || c.h >= usual[1])) ? unknown() : { at: f.at, known: true };
}
/** What was surely eaten in the four hours before `start`. `more`: something else that day has no time and may have been then too. */
interface Before { foods: FoodLog[]; more: boolean }
function eatenBefore(d: DayFood | undefined, start: number, dayStart: number): Before {
  const all = (d?.foods ?? []).map((f) => ({ f, ...eatenAt(f, d!.day, d!.foods, dayStart) }));
  return { foods: all.filter((x) => x.known && x.at! < start && start - x.at! <= BEFORE_MS).map((x) => x.f), more: all.some((x) => !x.known && (x.at === undefined || x.at < start + 3600_000)) };
}
const kcal = (fs: FoodLog[]) => sum(fs.map((f) => f.nutrients.kcal ?? 0));
const foodId = (f: FoodLog) => f.foodRef ?? f.name.trim().toLowerCase();

/** Answers a question for a day: true, false, or undefined when the log can't tell. */
type Answer = (d: LiftDay, a: Beside) => boolean | undefined;
interface Known { answer: Answer; /** what a day has, for the questions with a line to draw */ value: (d: LiftDay, kind: Beside['kind']) => number | undefined; before: (d: LiftDay) => Before | undefined; /** is all the food of that day in the log? */ whole: (d: LiftDay) => boolean }

function whatIsKnown(t: Training, from: string, to: string): Known {
  const night = nightsBefore(t, diffDays(t.today, from) + 1), foods = foodByDay(t.records, t.dayStart, addDays(from, -1), t.today);
  const trained = new Set([...t.workouts.map((w) => w.day), ...t.practices.filter((p) => p.sport).map((p) => p.day)]);
  const eaten = new Map<string, Before>();
  const before = (d: LiftDay) => {
    if (d.start === undefined) return undefined;
    if (!eaten.has(d.day)) eaten.set(d.day, eatenBefore(foods.get(d.day), d.start, t.dayStart));
    return eaten.get(d.day);
  };
  /** only days with a real meal in the log: whoever logged nothing may have eaten anything */
  const meal = (d: LiftDay) => { const b = before(d); return b && kcal(b.foods) >= A_MEAL ? b : undefined; };
  /** how much, and how long ago, needs all of it */
  const all = (d: LiftDay) => { const b = meal(d); return b && !b.more ? b.foods : undefined; }, whole = (d: LiftDay) => foods.get(d.day)?.status === 'complete';
  const weeks = new Map<string, number>();
  const lately = (day: string) => weeks.get(day) ?? weeks.set(day, sum(t.workouts.filter((w) => w.day < day && w.day >= addDays(day, -7)).map((w) => w.sets.value ?? 0))).get(day)!;
  let usualWeek: number | undefined;
  const value: Known['value'] = (d, kind) => {
    switch (kind) {
      case 'night': { const n = night(d.id); return n && n.minutes - (n.napMin ?? 0); }
      case 'carbs': { const fs = all(d); return fs?.every((f) => f.nutrients.carbs !== undefined) ? sum(fs.map((f) => f.nutrients.carbs!)) : undefined; }
      case 'pause': { const fs = all(d)?.filter((f) => (f.nutrients.kcal ?? 0) >= A_MEAL / 2); return fs?.length ? (d.start! - Math.max(...fs.map((f) => f.at))) / 60_000 : undefined; }
      case 'hour': return d.start === undefined ? undefined : wallClock(d.start, t.tz).h;
      case 'dayBefore': { const x = foods.get(addDays(d.day, -1)); return x?.status === 'complete' && !x.missing.includes('kcal') ? x.sum.kcal : undefined; }
      default: return undefined;
    }
  };
  const answer: Answer = (d, a) => {
    switch (a.kind) {
      case 'night': { const n = night(d.id), under = n && nightUnder(n, a.line).under; return under === undefined || under === 'unknown' ? undefined : !under; }
      case 'ate': return meal(d) ? true : !before(d) || before(d)!.more || before(d)!.foods.length || !whole(d) ? undefined : false;
      case 'food': { const b = meal(d); return !b ? undefined : b.foods.some((f) => foodId(f) === a.id) || (b.more ? undefined : false); }
      case 'dayOff': return !trained.has(addDays(d.day, -1));
      case 'weekend': return [0, 6].includes(new Date(`${d.day}T12:00:00Z`).getUTCDay());
      case 'bigWeek': return lately(d.day) > (usualWeek ??= quantile(t.workouts.filter((w) => w.day >= from && w.day <= to).map((w) => lately(w.day)), 0.5));
      default: { const v = value(d, a.kind); return v === undefined ? undefined : v >= a.line; }
    }
  };
  return { answer, value, before, whole };
}

// ── the questions ────────────────────────────────────────

/** Where the line may go, and how far the two sides have to be apart to be worth asking. Of those lines the one that splits the days most evenly is taken: from what they did, never from how the lifts went. */
const LINES: { kind: 'night' | 'carbs' | 'pause' | 'hour' | 'dayBefore'; at: number[]; apart: number }[] = [
  { kind: 'night', at: [360, 390, 420, 450], apart: 45 },
  { kind: 'carbs', at: [20, 30, 40, 50, 60, 80, 100, 120], apart: 25 },
  { kind: 'pause', at: [60, 90, 120, 150], apart: 45 },
  { kind: 'hour', at: [9, 12, 15, 17, 19], apart: 3 },
  { kind: 'dayBefore', at: [1600, 1800, 2000, 2200, 2400, 2600, 2800, 3000, 3200, 3500], apart: 400 },
];

function questions(days: LiftDay[], k: Known): Ask[] {
  const out: Ask[] = [];
  for (const { kind, at, apart } of LINES) {
    const vs = days.flatMap((d) => { const v = k.value(d, kind); return v === undefined ? [] : [v]; });
    // of the lines with two sides that really differ, the one that splits the days most evenly
    const can = at.flatMap((line) => {
      const over = vs.filter((v) => v >= line), under = vs.filter((v) => v < line);
      return over.length && under.length && sum(over) / over.length - sum(under) / under.length >= apart ? [{ line, few: Math.min(over.length, under.length) }] : [];
    });
    if (can.length) out.push({ kind, line: can.reduce((a, b) => (b.few > a.few ? b : a)).line });
  }
  const had = new Map<string, number>();
  for (const d of days) for (const id of new Set(k.before(d)?.foods.map(foodId))) had.set(id, (had.get(id) ?? 0) + 1);
  // only what they have often, and not nearly always
  const fed = days.filter((d) => k.answer(d, { kind: 'ate' })).length;
  const often = [...had].filter(([, n]) => n >= NEEDED && fed - n >= NEEDED).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, FOODS);
  return [...out, { kind: 'ate' }, { kind: 'dayOff' }, ...often.map(([id]): Ask => ({ kind: 'food', id }))];
}

// ── the arithmetic ───────────────────────────────────────

interface Column { yes: Int8Array; n: [number, number]; months: number }
/** 1 with, 0 without, -1 unknown; four weeks with only one kind have nothing to compare and are left out */
function column(days: LiftDay[], period: number[], says: (d: LiftDay) => boolean | undefined): Column {
  const yes = Int8Array.from(days, (d) => { const x = says(d); return x === undefined ? -1 : x ? 1 : 0; }), seen = new Map<number, [number, number]>();
  yes.forEach((x, i) => { if (x >= 0) { const s = seen.get(period[i]) ?? [0, 0]; s[x]++; seen.set(period[i], s); } });
  const both = new Set([...seen].filter(([, s]) => s[0] && s[1]).map(([p]) => p));
  yes.forEach((_, i) => { if (!both.has(period[i])) yes[i] = -1; });
  return { yes, n: [yes.filter((x) => x === 1).length, yes.filter((x) => x === 0).length], months: both.size };
}

/** A question made ready to be asked a thousand times: the days it is known for in order, and what each of them weighs in the difference between with and without, inside each period. */
interface Ready { at: Int32Array; share: Float64Array; /** on the last day of a period, how many it has */ end: Float64Array; weights: number; left: number }
function ready(yes: Int8Array, period: number[]): Ready {
  const at = Int32Array.from([...yes.keys()].filter((i) => yes[i] >= 0)), n = new Map<number, [number, number]>();
  for (const i of at) { const s = n.get(period[i]) ?? [0, 0]; s[yes[i]]++; n.set(period[i], s); }
  const weights = sum([...n.values()].map(([a, b]) => (a * b) / (a + b)));
  return {
    at, weights, left: Math.max(1, at.length - n.size - 1),
    share: Float64Array.from(at, (i) => { const [without, with_] = n.get(period[i])!; return (yes[i] ? without : -with_) / (without + with_) / weights; }),
    end: Float64Array.from(at, (i, k) => (k + 1 < at.length && period[at[k + 1]] === period[i] ? 0 : sum(n.get(period[i])!))),
  };
}
/** The difference, and how many of its own errors that is. */
function gap(off: Float64Array, { at, share, end, weights, left }: Ready): { by: number; t: number } {
  if (!weights) return { by: 0, t: 0 };
  let by = 0, squares = 0, run = 0;
  for (let k = 0; k < at.length; k++) {
    const y = off[at[k]];
    by += share[k] * y; squares += y * y; run += y;
    if (end[k]) { squares -= (run * run) / end[k]; run = 0; }
  }
  return { by, t: by / Math.sqrt(Math.max(1e-9, (squares - by * by * weights) / left) / weights) };
}

/** The same numbers for the same log every time: a fixed row of chance. */
function chance(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
}

/** What is left of a difference when another thing is held still, both compared inside the same periods. */
function heldStill(off: Float64Array, period: Int32Array, a: Int8Array, b: Int8Array): { before: number; after: number; together: number } {
  const by = new Map<number, number[]>();
  for (let i = 0; i < a.length; i++) if (a[i] >= 0 && b[i] >= 0) by.set(period[i], [...(by.get(period[i]) ?? []), i]);
  let xx = 0, zz = 0, xz = 0, xy = 0, zy = 0;
  for (const is of by.values()) {
    const m = (v: ArrayLike<number>) => sum(is.map((i) => v[i])) / is.length, mx = m(a), mz = m(b), my = m(off);
    for (const i of is) { const x = a[i] - mx, z = b[i] - mz, y = off[i] - my; xx += x * x; zz += z * z; xz += x * z; xy += x * y; zy += z * y; }
  }
  if (!xx || !zz) return { before: 0, after: 0, together: 0 };
  const rest = xx * zz - xz * xz;
  return { before: xy / xx, after: rest < 1e-9 ? 0 : (xy * zz - zy * xz) / rest, together: xz / Math.sqrt(xx * zz) };
}

// ── looking ──────────────────────────────────────────────

/** The last day it looked: every fourth Sunday, the same for everybody, so nothing changes from one day to the next. */
export const lookDay = (today: string) => addDays(today, -(((diffDays(today, '2026-01-04') % LOOK_EVERY) + LOOK_EVERY) % LOOK_EVERY));

/** Kept until something it looked at changes: today's food and sets come after the look, and change nothing. */
let last: { day: string; tz: string; from: AnyRecord[]; found: Patterns } | undefined;
const NOT_LOOKED_AT = new Set<AnyRecord['kind']>(['routine', 'plan', 'memory', 'coachItem', 'water', 'measurement', 'foodItem', 'reminder', 'onPhone', 'lesson']);
export const patterns = (t: Training): Patterns => once(t, 'patterns', () => {
  const day = lookDay(t.today), from = t.records.filter((r) => !NOT_LOOKED_AT.has(r.kind) && !(r.day && r.day > day));
  if (!last || last.day !== day || last.tz !== t.tz || last.from.length !== from.length || !from.every((r, i) => r === last!.from[i])) last = { day, tz: t.tz, from, found: lookAt(t, day) };
  return last.found;
});

/** What stood out in the year up to `upTo`. */
export function lookAt(t: Training, upTo: string): Patterns {
  const from = addDays(upTo, -DAYS_BACK), days = liftDays(t, from, upTo), k = whatIsKnown(t, from, upTo);
  const block = days.map((d) => Math.floor(diffDays(upTo, d.day) / LOOK_EVERY)), period = Int32Array.from(block), off = Float64Array.from(days, (d) => d.off);
  const asked = questions(days, k).map((ask) => ({ ask, c: column(days, block, (d) => k.answer(d, ask)) }));
  const enough = (c: Column) => Math.min(...c.n) >= NEEDED && c.months >= PERIODS, can = asked.filter((x) => enough(x.c)).map((x) => { const q = ready(x.c.yes, block); return { ...x, q, ...gap(off, q) }; });
  const missing = (kind: Ask['kind']): Missing => {
    if (days.length < 2 * NEEDED || new Set(block).size < PERIODS) return 'new';
    const told = kind === 'dayOff' ? days : kind === 'ate' ? days.filter((d) => k.whole(d) && k.answer(d, { kind }) !== undefined) : days.filter((d) => k.value(d, kind) !== undefined);
    return told.length < 2 * NEEDED ? 'log' : 'same';
  };
  const kinds: Ask['kind'][] = ['night', 'ate', 'carbs', 'pause', 'hour', 'dayBefore', 'dayOff'];
  const size = (x: (typeof can)[number]) => (ONE_WAY.has(x.ask.kind) ? x.t : Math.abs(x.t));
  const out: Patterns = { found: [], nothing: [], tooFew: kinds.filter((kind) => !can.some((x) => x.ask.kind === kind)).map((kind) => ({ kind, why: missing(kind) })) };
  const tops = can.some((x) => size(x) >= WORTH_SHUFFLING && size(x) < BEYOND_CHANCE) ? shuffled(off, block, can.map((x) => ({ q: x.q, one: ONE_WAY.has(x.ask.kind) })), Math.max(...can.map(size))) : [];
  for (const x of [...can].sort((a, b) => size(b) - size(a))) {
    const p = size(x) >= BEYOND_CHANCE ? 0 : size(x) < WORTH_SHUFFLING ? 1 : (tops.filter((v) => v >= size(x)).length + 1) / (tops.length + 1), percent = x.by * (1 - 1 / x.t ** 2);
    if (p > MAYBE || Math.abs(percent) < WORTH_NAMING) { out.nothing.push(x.ask); continue; }
    // the same days under another name: what explains it as well is said with it
    const others: Beside[] = [...asked.map((o) => o.ask), { kind: 'weekend' }, { kind: 'bigWeek' }];
    const beside = others.filter((o) => askKey(o) !== askKey(x.ask)).map((o) => ({ o, ...heldStill(off, period, x.c.yes, column(days, block, (d) => k.answer(d, o)).yes) }))
      .filter((h) => Math.abs(h.together) >= 0.3 && h.after / h.before < 0.6).sort((a, b) => a.after / a.before - b.after / b.before)[0];
    // two names for one thing are one pattern
    if (beside && out.found.some((f) => askKey(f.ask) === askKey(beside.o))) continue;
    const { ask } = x, food = ask.kind === 'food' ? days.flatMap((d) => k.before(d)?.foods.filter((f) => foodId(f) === ask.id) ?? []).at(-1) : undefined;
    out.found.push({ ask, percent, days: x.c.n, sure: p <= LIKELY ? 'likely' : 'maybe', ...(beside ? { beside: beside.o } : {}), ...(food ? { food } : {}) });
  }
  return out;
}

/** The biggest thing chance alone finds among these questions, `SHUFFLES` times: how the lifts went is dealt out again inside the same four weeks.
 * It stops as soon as chance has beaten `best` too often for anything to be called a pattern. */
function shuffled(off: Float64Array, block: number[], cs: { q: Ready; one: boolean }[], best = Infinity): number[] {
  const rnd = chance(off.length), y = Float64Array.from(off), groups = new Map<number, number[]>();
  block.forEach((p, i) => groups.set(p, [...(groups.get(p) ?? []), i]));
  const tops: number[] = [], enough = MAYBE * (SHUFFLES + 1);
  for (let k = 0, over = 0; k < SHUFFLES && over < enough; k++) {
    for (const is of groups.values()) for (let i = is.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), v = y[is[i]]; y[is[i]] = y[is[j]]; y[is[j]] = v; }
    let top = 0;
    for (const c of cs) { const { t } = gap(y, c.q); top = Math.max(top, c.one ? t : Math.abs(t)); }
    tops.push(top);
    if (top >= best) over++;
  }
  return tops;
}

/** A pattern looked at again on new days only, after they agreed to try it. `chance`: how often shuffling alone does as well the same way. */
export function since(t: Training, ask: Ask, up: boolean, from: string): { days: [number, number]; percent: number; chance: number } {
  // the lifts before it began still say where the line runs
  const days = liftDays(t, addDays(from, -84), t.today).filter((d) => d.day >= from), k = whatIsKnown(t, from, t.today), block = days.map(() => 0);
  const c = column(days, block, (d) => k.answer(d, ask)), off = Float64Array.from(days, (d) => (up ? d.off : -d.off)), q = ready(c.yes, block), g = gap(off, q);
  const tops = c.months ? shuffled(off, block, [{ q, one: true }]) : [];
  return { days: c.n, percent: up ? g.by : -g.by, chance: tops.length ? (tops.filter((v) => v >= g.t).length + 1) / (tops.length + 1) : 1 };
}
