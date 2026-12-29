/**
 * Weight and food from Aven into Health Connect, so Samsung Health shows them (Omar, 24 Dec: "Yes, I do keep that"). Pure:
 * what is logged and what was sent before in, what to write and take out again out. Written by Watch.kt.
 *
 * Nothing sent here comes back in as a second entry: food is never read back, Aven's own records are skipped by who wrote
 * them, and a weight another app hands back is known by its day and number (`echoes`, watch.ts `planWatch`).
 */
import { dayOfRecord } from '../engine/log';
import type { AnyRecord, Bodyweight, FoodLog } from '../engine/model';
import { addDays, dayKeyAt } from '../engine/time';
import { recordedWeighIns } from '../engine/bodyweight';

export interface SendPlan {
  weights: { id: string; at: number; kg: number }[];
  foods: { id: string; start: number; end: number; meal: number; name: string; kcal?: number; protein?: number; carbs?: number; fat?: number }[];
  goneWeights: string[];
  goneFoods: string[];
}
/** What was sent, by id, as a short text of its numbers; older than 90 days only the id. Kept on the phone (src/native/data/watch.ts). */
export type Sent = Record<string, string>;

const DAYS = 90;
const WEIGHT = 'aven2-w-', FOOD = 'aven2-n-';
/** MealType in Health Connect; a meal of the person's own has none. */
const MEALS: Record<string, [type: number, name: string]> = { breakfast: [1, 'Breakfast'], lunch: [2, 'Lunch'], dinner: [3, 'Dinner'], snack: [4, 'Snacks'], snacks: [4, 'Snacks'] };
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Logged in this app. Old Aven sends its own entries itself, and what the watch wrote is there already. */
const ours = (r: AnyRecord) => !r.deleted && r.source !== 'import' && r.source !== 'watch';

/**
 * One weigh-in a day and one entry a meal, only what is new or changed since the last time, over the last 90 days. A day or
 * meal that was emptied here is taken out there. `may`: what Android allows; what it doesn't is left as it was.
 */
export function planSend(records: AnyRecord[], sent: Sent, c: { now: number; tz: string; may: { weight: boolean; food: boolean } }): { plan: SendPlan; sent: Sent; any: boolean } {
  const settings = records.find((r) => r.kind === 'settings' && !r.deleted), dayStart = settings?.kind === 'settings' ? settings.dayStartHour : 0;
  const today = dayKeyAt(c.now, c.tz, dayStart), from = addDays(today, 1 - DAYS);
  const plan: SendPlan = { weights: [], foods: [], goneWeights: [], goneFoods: [] };
  const next: Sent = { ...sent }, still = new Set<string>();
  const say = (id: string, sign: string, write: () => void) => { still.add(id); if (sent[id] !== sign) { next[id] = sign; write(); } };

  if (c.may.weight) {
    const last = new Map<string, Bodyweight>();
    for (const w of recordedWeighIns(records.filter((r): r is Bodyweight => r.kind === 'bodyweight' && ours(r)), c.now, today, dayStart)) if (w.day >= from) last.set(w.day, w);
    for (const [day, w] of last) { const kg = Math.round(w.kg * 100) / 100, at = Math.min(w.at, c.now); say(WEIGHT + day, `${kg} ${w.at}`, () => plan.weights.push({ id: WEIGHT + day, at, kg })); }
  }
  if (c.may.food) {
    const meals = new Map<string, FoodLog[]>();
    for (const f of records) {
      if (f.kind !== 'food' || !ours(f)) continue;
      const day = dayOfRecord(f, dayStart);
      if (day < from || day > today) continue;
      const id = `${FOOD}${day}-${f.meal}`;
      meals.set(id, [...(meals.get(id) ?? []), f]);
    }
    for (const [id, foods] of meals) {
      // a number nobody knows is left out, not sent as zero
      const total = Object.fromEntries(NUTRIENTS.flatMap((k) => { const known = foods.flatMap((f) => (f.nutrients[k] === undefined ? [] : [f.nutrients[k]!])); return known.length ? [[k, r1(known.reduce((a, b) => a + b, 0))]] : []; }));
      if (!Object.values(total).some((n) => n > 0)) continue;
      // Health Connect takes nothing from the future, and wants an end after the start
      const start = Math.min(Math.min(...foods.map((f) => f.at)), c.now - 60_000);
      const [meal, name] = MEALS[foods[0].meal] ?? [0, 'Aven'];
      say(id, JSON.stringify([start, total]), () => plan.foods.push({ id, start, end: start + 60_000, meal, name, ...total }));
    }
  }
  // older than the 90 days stays there as it is, and its name is kept, so all of it can still be taken out one day
  for (const id of Object.keys(sent)) {
    const isWeight = id.startsWith(WEIGHT), day = id.slice((isWeight ? WEIGHT : FOOD).length).slice(0, 10);
    if (still.has(id) || !(isWeight ? c.may.weight : c.may.food)) continue;
    if (day < from) { next[id] = ''; continue; }
    delete next[id];
    (isWeight ? plan.goneWeights : plan.goneFoods).push(id);
  }
  return { plan, sent: next, any: Object.values(plan).some((x) => x.length > 0) };
}

/** Known as sent before it leaves, and with no numbers: when the write breaks off halfway, all of it is written, or taken out, again. */
export const leaving = (sent: Sent, plan: SendPlan): Sent => ({ ...sent, ...Object.fromEntries([...plan.weights.map((w) => w.id), ...plan.foods.map((f) => f.id), ...plan.goneWeights, ...plan.goneFoods].map((id) => [id, ''])) });

/** Everything Aven put there, taken out again. */
export const planTakeBack = (sent: Sent): SendPlan => ({ weights: [], foods: [], goneWeights: Object.keys(sent).filter((id) => id.startsWith(WEIGHT)), goneFoods: Object.keys(sent).filter((id) => id.startsWith(FOOD)) });

/** The weights that went out, so a copy of one that Samsung Health hands back is known, also after it was changed here. */
export interface Echo { day: string; kg: number; /** when, because the day of a moment changes with the time zone */ at?: number }
export const echoes = (had: Echo[], plan: SendPlan): Echo[] => {
  const more = plan.weights.map((w) => ({ day: w.id.slice(WEIGHT.length), kg: w.kg, at: w.at })).filter((x) => !had.some((y) => y.day === x.day && y.kg === x.kg && y.at === x.at));
  return more.length ? [...had, ...more].slice(-400) : had;
};
