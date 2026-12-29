/**
 * What is usual for this person, read from what they logged: the meals they eat again and again, when they eat, when
 * they lift and how long it takes. Nothing here guesses past the log: too few days gives no answer.
 */
import type { ActionInput } from '../engine/engine';
import type { AnyRecord, FoodLog, Lesson } from '../engine/model';
import type { NewRecord } from '../engine/plan';
import { dailyFoods } from '../engine/planned-meals';
import { addDays, dayKeyAt, diffDays, wallClock, weekdayOf } from '../engine/time';
import { newId } from '../engine/util';
import { copyFoods } from '../food/day';
import { changeFood, logFoods, type LogItem, type Quantity } from '../food/log';
import type { Food } from '../food/types';
import { loggedName } from '../food/library';
import { keyOf } from '../food/recent';
import type { Training } from '../progress/read';

export type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
/** Usual for the clock: within an hour of the same time on 4 of the last 14 days. */
const USUAL = { days: 14, times: 4, near: 60 } as const;
/** Usual meals, counted in times and not in days (docs/learning.md): by name at 5 of the last 6 and the
 *  very same foods at 4 of them (Home's button logs it with one tap, unseen), "my usual lunch" at 3, at
 *  least a third of the last 21, nothing older than 120 days, and not by name after 3 days without it. */
const LEARN = { days: 120, of: 6, named: 5, same: 4, asked: 3, lately: 21, leaves: 3 } as const;

export interface Eaten { food: FoodLog; day: string }
/** One tap logs it again. `at` is minutes after midnight; `foods` are the logs it copies (`refs` their ids), the one with the most
 *  protein first. `atLeast`: some food in it has no protein number. `seen`: how often it was that on days like this, for `whyMeal`. */
export interface UsualMeal { slot: Slot; at: number; foods: FoodLog[]; refs: string[]; name: { en: string; da: string }; protein: number; atLeast?: true; kcal?: number; seen: { times: number; of: number; weekend: boolean; last: string } }

/** What a meal is called on a button: "Skyr, natural" alone, "Skyr and blueberries", "Skyr and 2 more". */
export function mealName(foods: FoodLog[], lang: 'en' | 'da'): string {
  // how a table keeps it, not what anybody calls what they ate: "Pork, saddle, smoked, raw"
  const [first, second] = foods.map((f) => loggedName(f, lang).replace(/,\s*(?:raw|rå|råt)(?=,|$)/giu, '')), short = (s: string) => s.split(',')[0], and = lang === 'da' ? 'og' : 'and';
  if (foods.length < 2) return first;
  if (foods.length > 2) return `${short(first)} ${and} ${foods.length - 1} ${lang === 'da' ? 'andre' : 'more'}`;
  // a food from the table starts with a capital letter; one with a name of its own keeps it
  return `${short(first)} ${and} ${foods[1].dataSource === 'reference' ? short(second)[0].toLowerCase() + short(second).slice(1) : short(second)}`;
}

/** A food in a meal of their own naming counts as a snack. */
export const slotOf = (f: FoodLog): Slot => (SLOTS.includes(f.meal as Slot) ? (f.meal as Slot) : 'snack');
/** Every food that counts, an old planned-meal tap read as its meal, with the day each belongs to. */
export function eatenFoods(records: AnyRecord[], dayStart: number): Eaten[] {
  const dayOf = (r: FoodLog) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);
  return dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted), dayOf).map((food) => ({ food, day: dayOf(food) }));
}

const minuteOf = (ms: number, tz: string) => { const c = wallClock(ms, tz); return c.h * 60 + c.min; };
// on a clock that wraps at midnight, so 23:50 and 00:10 are one habit
const gap = (a: number, b: number) => { const d = Math.abs(a - b) % 1440; return Math.min(d, 1440 - d); };
/** The minute with the most other days near it, and the middle of that habit. Counted in days, so five snacks on one
 *  evening never outweigh one snack on four days. */
function habit(xs: { min: number; day: string }[]): { at: number; near: Set<number>; days: number } {
  const around = (m: number) => new Set(xs.filter((x) => gap(x.min, m) <= USUAL.near).map((x) => x.day)).size;
  const centre = [...xs].sort((a, b) => a.min - b.min).reduce((a, x) => (around(x.min) > around(a) ? x.min : a), Math.min(...xs.map((x) => x.min)));
  const near = xs.flatMap((x, i) => (gap(x.min, centre) <= USUAL.near ? [i] : []));
  const offs = near.map((i) => ((xs[i].min - centre + 2160) % 1440) - 720).sort((a, b) => a - b);
  return { at: (centre + offs[Math.floor((offs.length - 1) / 2)] + 1440) % 1440, near: new Set(near), days: around(centre) };
}

/** When they usually eat in each slot: on 4 of the last 14 days within an hour of the same time, whatever it was. */
export function mealTimes(foods: Eaten[], today: string, tz: string): Partial<Record<Slot, number>> {
  const since = addDays(today, -USUAL.days), recent = foods.filter((f) => f.day >= since && f.day < today), times: Partial<Record<Slot, number>> = {};
  for (const slot of SLOTS) {
    const when = habit(recent.filter((f) => slotOf(f.food) === slot).map((f) => ({ min: minuteOf(f.food.at, tz), day: f.day })));
    if (when.days >= USUAL.times) times[slot] = when.at;
  }
  return times;
}

// ── three meals to pick from, and the one said by name (docs/learning.md) ──

/** One time they ate in a slot: a day's breakfast, or one sitting of snacks. `keys`: what it was, whatever the amounts. */
interface Meal { day: string; foods: FoodLog[]; keys: string[] }
const alike = (a: string[], b: string[]) => { const both = a.filter((k) => b.includes(k)).length; return both >= 0.5 * (a.length + b.length - both); };
const mostly = (a: string[], b: string[]) => { const both = a.filter((k) => b.includes(k)).length; return both > 0.5 * (a.length + b.length - both); };
const exact = (m: Meal) => m.keys.join('|');
const weekend = (day: string) => [0, 6].includes(weekdayOf(day));

/** Their meals of a slot before a day, oldest first. */
function mealsBefore(foods: Eaten[], day: string, slot: Slot): Meal[] {
  const since = addDays(day, -LEARN.days), sittings: Eaten[][] = [];
  const here = foods.filter((f) => f.day >= since && f.day < day && slotOf(f.food) === slot).sort((a, b) => (a.day === b.day ? a.food.at - b.food.at : a.day < b.day ? -1 : 1));
  for (const f of here) {
    const last = sittings.at(-1);
    // a snack in the afternoon and one in the evening are two; a breakfast is one, also when the coffee came first
    if (last && last[0].day === f.day && (slot !== 'snack' || f.food.at - last.at(-1)!.food.at <= USUAL.near * 60_000)) last.push(f); else sittings.push([f]);
  }
  return sittings.map((xs) => ({ day: xs[0].day, foods: xs.map((x) => x.food), keys: [...new Set(xs.map((x) => keyOf(x.food)))].sort() }));
}
/** What they have most, the newest first among equals: the same foods, however much of each. */
function often(meals: Meal[]): Meal[] {
  const by = new Map<string, { n: number; last: Meal }>();
  for (const m of meals) { const k = exact(m), was = by.get(k); by.delete(k); by.set(k, { n: (was?.n ?? 0) + 1, last: m }); }
  return [...by.values()].reverse().sort((a, b) => b.n - a.n).map((x) => x.last);
}

/**
 * What they may be about to have: what they had last time and what they have most, on days like this one (a weekday, or the
 * weekend) and at all, at most three. `named` was like it at least five of the last six times on days like this, and the very
 * same foods four of them: only that one is said by name. `asked` is what "my usual breakfast" means. Counted from the log each time; `lessons` are their own no.
 */
export function mealsFor(foods: Eaten[], day: string, slot: Slot, tz: string, lessons: Lesson[] = []): { three: UsualMeal[]; named?: UsualMeal; asked?: UsualMeal } {
  const all = mealsBefore(foods, day, slot);
  if (!all.length) return { three: [] };
  const nos = lessons.filter((l) => l.meal === slot);
  const no = (m: Meal) => nos.some((l) => alike(l.foods, m.keys) && stands(l, all));
  const today = all.filter((m) => weekend(m.day) === weekend(day)), six = today.slice(-LEARN.of), same = (m: Meal, of: Meal[]) => of.filter((x) => alike(x.keys, m.keys));
  // all that is like it counts, and the way they mostly have it is the one shown: skyr without the berries once is still skyr with berries
  const most = [...six].reverse().reduce<Meal[]>((best, m) => { const xs = same(m, six); return xs.length > best.length ? xs : best; }, []), top = most.length ? often(most)[0] : undefined;
  // three days on which other food was logged and this meal wasn't: they don't want the button, whatever they ate
  const since = all.at(-1)!.day, left = new Set(foods.filter((f) => f.day > since && f.day < day && weekend(f.day) === weekend(day)).map((f) => f.day)).size >= LEARN.leaves;
  const make = (m: Meal): UsualMeal => {
    const ate = [...m.foods].sort((a, b) => (b.nutrients.protein ?? 0) - (a.nutrients.protein ?? 0)), sum = (k: 'protein' | 'kcal') => Math.round(ate.reduce((n, f) => n + (f.nutrients[k] ?? 0), 0));
    return { slot, at: habit(same(m, all).map((x) => ({ min: minuteOf(x.foods[0].at, tz), day: x.day }))).at, foods: ate, refs: ate.map((f) => f.id), name: { en: mealName(ate, 'en'), da: mealName(ate, 'da') }, protein: sum('protein'),
      ...(ate.some((f) => f.nutrients.protein === undefined) ? { atLeast: true } : {}), ...(ate.every((f) => f.nutrients.kcal !== undefined) ? { kcal: sum('kcal') } : {}),
      seen: { times: same(m, six).length, of: six.length, weekend: weekend(day), last: same(m, all).at(-1)!.day } };
  };
  const three: Meal[] = [];
  for (const m of [...(top && most.length >= LEARN.named ? [top] : []), all.at(-1)!, ...often(today.slice(-LEARN.lately)), ...often(all.slice(-LEARN.lately))])
    if (three.length < 3 && !no(m) && !three.some((x) => alike(x.keys, m.keys))) three.push(m);
  // by name it says what it logs, so somebody must know its protein
  const named = top && most.length >= LEARN.named && six.filter((m) => exact(m) === exact(top)).length >= LEARN.same && !left && !no(top) && top.foods.some((f) => f.nutrients.protein !== undefined) ? make(top) : undefined;
  // asked for by name it goes in unseen: a potato that was in several breakfasts is not a breakfast, and three of twenty is no habit
  const lately = all.slice(-LEARN.lately), much = (m: Meal, of: Meal[]) => of.filter((x) => mostly(x.keys, m.keys)).length;
  const usual = [top, often(lately)[0]].find((m, i) => m && !no(m) && much(m, i ? lately : six) >= (i ? Math.max(LEARN.asked, Math.ceil(lately.length / 3)) : LEARN.asked));
  return { three: three.map(make), ...(named ? { named } : {}), ...(usual ? { asked: make(usual) } : {}) };
}

/** "Not any more" is over once they had it twice again without the app offering it. "Never" stands until they take it back. */
const stands = (l: Lesson, all: Meal[]) => l.no === 'ever' || all.filter((x) => alike(l.foods, x.keys) && x.foods.every((f) => f.createdAt > l.createdAt && !f.picked)).length < 2;
/** Their own no to a meal the app offered. */
export const lessonsIn = (records: AnyRecord[]) => records.filter((r): r is Lesson => r.kind === 'lesson' && !r.deleted);
/** The three for the meal they are adding to. Something in it already (the coffee came first): only the rest of a meal that has it. */
export function threeFor(records: AnyRecord[], day: string, meal: string, tz: string, dayStart: number): UsualMeal[] {
  if (!SLOTS.includes(meal as Slot)) return [];
  const foods = eatenFoods(records, dayStart), slot = meal as Slot, there = slot === 'snack' ? [] : foods.filter((f) => f.day === day && slotOf(f.food) === slot).map((f) => f.food);
  return mealsFor(foods, day, slot, tz, lessonsIn(records)).three.flatMap((m) => { const rest = without(m, there); return there.length && (!rest || rest === m) ? [] : rest ?? []; });
}
/** The meal without what is there already; itself when nothing is, nothing when all of it is. */
export function without(m: UsualMeal, there: FoodLog[]): UsualMeal | undefined {
  const has = new Set(there.map(keyOf)), foods = m.foods.filter((f) => !has.has(keyOf(f)));
  if (foods.length === m.foods.length) return m;
  if (!foods.length) return undefined;
  const { kcal: _k, atLeast: _a, ...rest } = m, sum = (k: 'protein' | 'kcal') => Math.round(foods.reduce((n, f) => n + (f.nutrients[k] ?? 0), 0));
  return { ...rest, foods, refs: foods.map((f) => f.id), name: { en: mealName(foods, 'en'), da: mealName(foods, 'da') }, protein: sum('protein'),
    ...(foods.some((f) => f.nutrients.protein === undefined) ? { atLeast: true } : {}), ...(foods.every((f) => f.nutrients.kcal !== undefined) ? { kcal: sum('kcal') } : {}) };
}
/** Log it again, the same amounts, in one action. `picked`: where it was offered, which shows whether the offers help; `offered`
 *  when only some of the foods were (the rest they added themselves). */
export function logAgain(foods: FoodLog[], to: { day: string; meal: string }, w: { at: number; tz: string }, picked: FoodLog['picked'], offered = foods.map((f) => f.id)): ActionInput | null {
  const copy = copyFoods(foods, to, w);
  return copy && { ...copy, type: 'food.log', label: `Logged ${mealName(foods, 'en')}`, ops: copy.ops!.map((op, i) => (op.op === 'create' && offered.includes(foods[i].id) ? { ...op, record: { ...op.record, picked } as NewRecord } : op)) };
}

// ── an offered meal, opened to be put right before it is logged ──
// Meals are alike far more often than the same, so nothing in one is logged before they have seen it.

/** A food of the meal as it would be logged. `on`: it goes in. */
export interface Line { food: FoodLog; on: boolean }
/** The meal's own foods, all in, then up to four others they have had at that meal, most often first and not in yet: what a
 *  meal that is only alike most likely lacks. Nothing that is there already. */
export function linesOf(m: UsualMeal, records: AnyRecord[], day: string, dayStart: number): { mine: Line[]; also: Line[] } {
  const since = addDays(day, -LEARN.days), all = eatenFoods(records, dayStart).filter((f) => slotOf(f.food) === m.slot && f.day >= since && f.day <= day);
  const has = new Set([...m.foods, ...all.flatMap((f) => (f.day === day ? f.food : []))].map(keyOf)), by = new Map<string, { n: number; last: FoodLog }>();
  for (const { food } of all) { const k = keyOf(food), was = by.get(k); if (!has.has(k)) by.set(k, { n: (was?.n ?? 0) + 1, last: was && was.last.at > food.at ? was.last : food }); }
  return { mine: m.foods.map((food) => ({ food, on: true })), also: [...by.values()].sort((a, b) => b.n - a.n || b.last.at - a.last.at).slice(0, 4).map((x) => ({ food: x.last, on: false })) };
}
/** The same food in another amount, still not logged: the numbers a logged one would get. */
export function lineAmount(rec: FoodLog, qty: Quantity, o: { food?: Food; foods?: Food[] }): FoodLog | { error: string } {
  const r = changeFood(rec, { qty, ...(o.food ? { food: o.food } : {}) }, { foods: o.foods });
  if ('error' in r) return r;
  const op = r.action.ops![0] as { set: Record<string, unknown> };
  return Object.fromEntries(Object.entries({ ...rec, ...op.set }).filter(([, v]) => v !== null && v !== undefined)) as unknown as FoodLog;
}
/** A food they found themselves, to put in the meal. */
export function lineOf(item: LogItem, w: { at: number; tz: string }): FoodLog | { error: string } {
  const r = logFoods([item], w);
  return 'error' in r ? r : { ...(r.action.ops![0] as unknown as { record: FoodLog }).record, id: newId('f') };
}
/** "Not any more" or "Never", said to a meal the app offered. */
export function refuse(m: UsualMeal, no: Lesson['no']): ActionInput {
  const name = mealName(m.foods, 'en');
  return { type: 'lesson.no', label: no === 'ever' ? `Never suggests ${name} for ${WHAT[m.slot][0]}` : `Won’t suggest ${name} for now`,
    ops: [{ op: 'create', record: { id: newId('le'), kind: 'lesson', about: 'meal', meal: m.slot, foods: [...new Set(m.foods.map(keyOf))].sort(), name, no } as NewRecord }] };
}
/** What they said no to for this meal and still holds, newest first, each meal once: the list it can be taken back from. */
export function saidNoTo(records: AnyRecord[], day: string, meal: string, dayStart: number): Lesson[] {
  const nos = lessonsIn(records).filter((l) => l.meal === meal), all = nos.length ? mealsBefore(eatenFoods(records, dayStart), day, meal as Slot) : [];
  return nos.filter((l) => stands(l, all)).sort((a, b) => Number(b.no === 'ever') - Number(a.no === 'ever') || b.createdAt - a.createdAt).filter((l, i, ls) => ls.findIndex((x) => alike(x.foods, l.foods)) === i);
}
/** The no taken back, with every other no to a meal like it: one left behind would still keep it away. */
export function allowAgain(no: Lesson, records: AnyRecord[]): ActionInput {
  const same = lessonsIn(records).filter((l) => l.meal === no.meal && alike(l.foods, no.foods));
  return { type: 'lesson.again', label: `Can suggest ${no.name} for ${WHAT[no.meal][0]} again`, ops: same.map((l) => ({ op: 'delete', id: l.id })) };
}
const WHAT: Record<Slot, [string, string]> = { breakfast: ['breakfast', 'morgenmad'], lunch: ['lunch', 'frokost'], dinner: ['dinner', 'aftensmad'], snack: ['a snack', 'mellemmåltid'] };
const TIMES: Record<Slot, [string, string]> = { breakfast: ['breakfasts', 'gange du loggede morgenmad'], lunch: ['lunches', 'gange du loggede frokost'], dinner: ['dinners', 'gange du loggede aftensmad'], snack: ['snacks', 'gange du loggede en snack'] };
/** Why it is offered, counted: "5 of the last 6 breakfasts you logged on weekdays". It speaks of the log, never of their life. */
export function whyMeal(m: UsualMeal, today: string, lang: 'en' | 'da'): string {
  const { times, of, weekend: free, last } = m.seen, da = lang === 'da', ago = diffDays(today, last);
  const when = ago <= 1 ? (da ? 'i går' : 'yesterday') : da ? `for ${ago} dage siden` : `${ago} days ago`;
  if (times >= 2) return da ? `Du havde det ${times} af de sidste ${of} ${TIMES[m.slot][1]} ${free ? 'i en weekend' : 'på en hverdag'}. Sidst ${when}.` : `You had it at ${times} of the last ${of} ${TIMES[m.slot][0]} you logged ${free ? 'at a weekend' : 'on a weekday'}. The last time was ${when}.`;
  return da ? `Du havde det ${when}.` : `You had it ${when}.`;
}

/** The meals they log on most days (two of three, over the last two weeks or since the first one): only those can be missing. */
export function steadySlots(foods: Eaten[], today: string): Set<Slot> {
  const first = foods.reduce((a, f) => (f.day < a ? f.day : a), today), days = Math.min(USUAL.days, diffDays(today, first)), since = addDays(today, -days);
  return new Set(SLOTS.filter((s) => days > 0 && new Set(foods.filter((f) => f.day >= since && f.day < today && slotOf(f.food) === s).map((f) => f.day)).size >= days * (2 / 3)));
}

const middle = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
/** When their workouts usually start, in minutes after midnight: the middle of the last eight with a known time. */
export function usualStart(t: Training): number | undefined {
  const xs = t.workouts.filter((w) => w.timed).slice(-8).map((w) => minuteOf(w.at, t.tz));
  return xs.length >= 3 ? middle(xs) : undefined;
}
/** One written down afterwards or left at once says nothing about how long it takes: ten minutes and a minute and a half a set are the least. */
const real = (w: Training['workouts'][number]) => w.minutes.value !== null && w.minutes.value >= Math.max(10, 1.5 * (w.ticked.value ?? 0));
/** How long this workout usually takes: the middle of its last five real ones. */
export function usualMinutes(t: Training, routineId: string): number | undefined {
  const xs = t.workouts.filter((w) => w.routineId === routineId && real(w)).slice(-5).map((w) => w.minutes.value!);
  return xs.length ? Math.round(middle(xs)) : undefined;
}
/** When a sport of theirs usually starts, in minutes after midnight, read like `usualStart`. */
export function usualSportStart(t: Training, type: string): number | undefined {
  const xs = t.practices.filter((p) => p.type === type && p.startAt !== undefined).slice(-8).map((p) => minuteOf(p.startAt!, t.tz));
  return xs.length >= 3 ? middle(xs) : undefined;
}
/** How long a practice of this sport usually lasts. */
export function usualPractice(t: Training, type: string): number | undefined {
  const xs = t.practices.filter((p) => p.type === type && p.minutes.value !== null).slice(-5).map((p) => p.minutes.value!);
  return xs.length ? Math.round(middle(xs)) : undefined;
}
