/**
 * What the Coach can change, and how (docs/COACH.md §3, Answer Bar rule 7). The AI only PROPOSES an action. Code then:
 * 1. validates the parameters (types, ranges, hard safety limits),
 * 2. checks the current state (the record exists, the value really changes),
 * 3. applies it through the engine's action log (one action, Undo-able),
 * 4. verifies it by reading the record back.
 * Only a verified result becomes a "Did in the app" line. A proposal that is consequential (a target, forgetting a card)
 * is shown as a preview first unless the person gave a direct command.
 *
 * The catalog: targets, memory, water, weight, moving a planned session, and logging or correcting a food. More join one by one,
 * each with the same four steps and its own tests.
 */
import { momentOn } from '../engine/when';
import { noteWords } from './learned-words';
import type { Engine } from '../engine/engine';
import { readPlannedMeal } from '../engine/planned-meals';
import { fixWater, fixWeight, type Logged } from '../engine/log';
import { activityWords, fixActivity, logActivity, type ActivityDetails } from '../engine/logActivity';
import type { Activity, ActivityType, AnyRecord, Bodyweight, FoodLog, MemoryCard, MemoryTopic, Plan, Portion, QuietCheckInTopic, Routine, Settings, Source, Water } from '../engine/model';
import { itemFoods } from '../food/items';
import { asLogged, defaultMeal, foodRecord, isNight, measure, mlOf, mlPerGram, scale, type Quantity } from '../food/log';
import { foodById, plainName, receiptName } from '../food/library';
import { fatFits, saidFat, searchFoods } from '../food/search';
import { logOnlyFoods, usualFoods } from '../food/recent';
import { foodAnywhere, saidCooked } from '../food/sure';
import type { Food } from '../food/types';
import { planStamp, planSteps } from './change-plan';
import { notDone } from './in-app-day';
import { settled } from '../engine/phone';
import type { PlanStep } from './plan-words';
import { forgetReason, targetTrial } from './worked';
import { routineOn } from './training-facts';
import { usualPractice } from '../home/usual';
import { readTraining } from '../progress/read';
import { kindOf } from '../engine/parse/sport';
import { changedKeys, type NewRecord, type Op } from '../engine/plan';
import { noteTarget } from '../engine/target-days';
import { defaultSettings, TARGET_NAME, TARGET_RANGE, TARGET_UNIT, type TargetKey } from '../engine/settings';
import { addDays, dayKeyAt, diffDays, isDayKey, wallClock } from '../engine/time';
import { CHECK_IN_WINDOW, dismissibleCheckIns, openCheckIns, quietId, quietPermission } from './check-in';
import { bodyPart, checkOwnLog, isOwnLocal, isOwnLog, sportOf, type OwnLocal, type OwnLog } from './own-log';
import { checkedSetLog, type SetLog, type SetUndo } from './set-log';
import { workoutFinish } from './short-workout';
import { startRoutine } from '../engine/training';
import { after, dayPlan, move, skip, type Edit } from '../engine/week';
import { SPORT_WORDS, sportNamed, sportText } from '../engine/week-words';
import { openDrafts, sessionDay } from '../engine/workout';
import { deepEqual, newId } from '../engine/util';

export type { TargetKey };
const TOPICS: readonly MemoryTopic[] = ['about', 'goal', 'promise', 'preference', 'health', 'life'];

/**
 * What the phone reads itself, without an AI (local-log.ts, local-plan.ts). A model may propose a practice, starting a
 * workout and taking the last change back (MODEL_TOO); the rest it can't: `readProposal` doesn't know them, and
 * `finishTurn` runs them only for a reply made on the phone.
 */
export type LocalProposal =
  | SetLog | SetUndo | OwnLocal
  /** foods from the app's own list, by id, with the amount as said */
  | { name: 'log_foods'; items: { foodId: string; qty: Quantity; estimated?: true; /** no amount said: how much of it they always have */ usual?: true }[]; meal?: Meal; day?: string; /** when it was eaten, if he said so (clock-line.ts) */ at?: number }
  /** `day` only when it was named; `title` is the name of a sport without a type of its own */
  | { name: 'log_activity'; type: ActivityType; title?: string; minutes?: number; /** true: nobody said how long, so the minutes are what theirs usually take. false: a match, which is never as long as a practice */ usual?: boolean; distance?: { value: number; unit: 'km' | 'mi' }; rounds?: number; intensity?: 1 | 2 | 3; start?: { h: number; min: number }; day?: string }
  /** an offer carries the workout as it was and the day it was made: a tap on it later starts nothing else */
  | { name: 'start_workout'; routineId: string; rev?: number; day?: string }
  /** what `move_session` can't: a day that has passed, a sport, two days that trade (week.ts). `key` names it on its day */
  | { name: 'move_planned'; day: string; key: string; to: string; clash?: 'swap' }
  /** take back one earlier change; `what` is its own line in the history */
  | { name: 'undo_last'; actionId: string; what: string };
const LOCAL_ONLY: readonly string[] = ['log_set', 'undo_set_log', 'log_foods', 'log_activity', 'start_workout', 'move_planned', 'undo_last'] satisfies LocalProposal['name'][];
const MODEL_TOO: readonly string[] = ['log_activity', 'start_workout', 'undo_last'] satisfies LocalProposal['name'][];
export const localOnly = (p: Proposal): p is LocalProposal => isOwnLocal(p) || LOCAL_ONLY.includes(p.name) && !MODEL_TOO.includes(p.name);
/** It puts a workout on: a button to open it goes with it. */
export const startsOne = (p: Proposal): boolean => p.name === 'start_workout' || (p.name === 'change_plan' && p.steps.some((s) => s.change === 'start'));
/** what only writes down (or takes back) what he said happened, each with its own Undo: his own words are enough */
export const writesDown = (p: Proposal): boolean => (isOwnLog(p) && !isOwnLocal(p)) || ['log_food', 'log_water', 'log_weight', 'log_activity', 'fix_food', 'fix_log', 'start_workout', 'undo_last'].includes(p.name);

export type Proposal =
  | LocalProposal | OwnLog
  | { name: 'set_target'; key: TargetKey; value: number }
  | { name: 'remember'; text: string; topic: MemoryTopic; from?: string; until?: string; replacesId?: string; historical?: true }
  | { name: 'forget'; memoryId: string }
  | { name: 'shorten_workout'; sessionId: string; minutes: number }
  | { name: 'check_in'; after: 'workout' | 'wrestling'; question: string; eventDay: string; memoryId: string; nextStart?: boolean }
  | { name: 'close_check_in'; itemId: string; outcome?: string }
  /** Local-only, derived from an explicit request to stop initiating a topic. */
  | { name: 'quiet_check_ins'; topic: QuietCheckInTopic }
  /** `had` (only the phone sets it): the day's water this offer was worked out from */
  | { name: 'log_water'; ml: number; day?: string; had?: number; at?: number }
  | { name: 'log_weight'; kg: number; day?: string }
  /** move the session planned on one day to another (one week only; the weekly plan stays) */
  | { name: 'move_session'; from: string; to: string }
  /** skip the planned sessions from one day to another, all of them or only one routine's ("no legs for a month") */
  | { name: 'skip_sessions'; from: string; to: string; routine?: string }
  /** what the plan tool prepared this turn (change-plan.ts), replayed as one change; `stamp`: the records it rests on, as they were */
  | { name: 'change_plan'; steps: PlanStep[]; stamp: string }
  /** a food the person said they ate, with the AI's estimate, stored and shown as an estimate */
  | { name: 'log_food'; food: string; amount: number; unit: FoodUnit; kcal: number; protein: number; meal?: Meal; day?: string; countWord?: string; recipeYield?: number;
    /** set by code: the figures were checked against a page or the food database this turn, so the app's own match never swaps them */
    sourced?: true;
    /** the wrong entry this one takes the place of ("no, chicken, not turkey"), in one change with one Undo */
    replaces?: string; /** when it was eaten, if he said so (whole-day.ts) */ at?: number }
  /** a correction to one of today's entries ("no, 2 eggs"): code scales its nutrients, the AI gives only the new amount;
   * `unit` is set by code when the person's whole message was the amount in grams or ml ("it was 150 g") */
  | { name: 'fix_food'; foodId: string; amount: number; unit?: FoodUnit | 'other' }
  /** a correction to a glass of water (ml), a weigh-in (kg) or a practice (minutes): "no, 250 ml". By code only: the day of
   * any entry, and what else was said about a practice */
  | { name: 'fix_log'; entryId: string; amount?: number; day?: string; /** the time it was, put right (clock-line.ts) */ start?: { h: number; min: number }; practice?: Pick<ActivityDetails, 'name' | 'minutes' | 'distance' | 'rounds' | 'intensity'> & { type?: ActivityType } };

/** what a correction can change */
export type Entry = Water | Bodyweight | FoodLog | Activity;
export const isEntry = (r: AnyRecord): r is Entry => r.kind === 'water' || r.kind === 'bodyweight' || r.kind === 'food' || r.kind === 'activity';

export type FoodUnit = Portion['unit'];
const FOOD_UNITS: readonly FoodUnit[] = ['g', 'ml', 'piece', 'portion'];
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
const MEALS: readonly Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

function foodLimits(amount: number, unit: FoodUnit, kcal?: number, protein?: number, most = 20): string | undefined {
  const measured = unit === 'g' || unit === 'ml';
  if (!Number.isFinite(amount) || amount <= 0 || amount > (measured ? 3000 : most)) return `${amount} ${unit} is not a plausible amount`;
  if ((kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0 || kcal > 4000)) ||
      (protein !== undefined && (!Number.isFinite(protein) || protein < 0 || protein > 250))) return 'the estimate is out of range';
  if (kcal !== undefined && protein !== undefined && protein * 4 > kcal + 20) return 'more protein than the calories allow';
  if (measured && kcal !== undefined && kcal > amount * 9.5) return 'more calories than that weight can hold';
}

/** how the person asked: a direct command is done at once; a Coach suggestion arrives as a preview */
export type Mode = 'command' | 'proposal';

export interface PlanScope {
  planId: string;
  days: { date: string; routine: string | null; origin?: string }[];
}
export interface TargetScope { key: TargetKey; before: number | null }
export interface WorkoutScope { deadlineAt?: number; sessionId: string; keep: { id: string; exerciseId: string }[]; trimIds: string[] }

function catalogDiffers(a: Food, b: Food): boolean {
  const x = a.per100.kcal, y = b.per100.kcal;
  return x === undefined || y === undefined || Math.abs(x - y) > 0.15 * Math.max(x, y);
}

/** Resolve an unambiguous weighed/measured food against custom items, DTU official foods, and Danish OFF products. */
type Match = { food: Food; measure: NonNullable<ReturnType<typeof measure>>; nutrients: FoodLog['nutrients']; dataSource: FoodLog['dataSource']; estimated: boolean };
/**
 * "150 g of chicken" is eaten cooked, and the food table's plain chicken, rice and pasta are raw: 200 g of rice stood as 708
 * kcal of dry rice, and lunch lost 17 g of protein (24 Dec). The Coach has read the whole message, so its own estimate says
 * which it was: near the raw one, that; else the cooked kind nearest to it; else the estimate itself.
 */
function asEaten(raw: Match, name: string, amount: number, unit: 'g' | 'ml', said: { kcal: number; protein: number }): Match | undefined {
  const off = (a: number, b: number) => Math.abs(Math.log((a + 2) / (b + 2))), far = (m: Pick<Match, 'nutrients'>) => Math.max(off(m.nutrients.kcal!, said.kcal), off(m.nutrients.protein!, said.protein));
  if (off(raw.nutrients.kcal!, said.kcal) < 0.18) return raw;
  const kinds = ['cooked', 'kogt'].flatMap((how) => searchFoods(`${name} ${how}`, { limit: 6 })).filter((h) => h.score >= 0.75 && !saidCooked(h.food, name) && h.food.source !== 'product')
    .flatMap(({ food }) => { const m = measure(food, { amount, unit }), nutrients = m && scale(food.per100, m.basisAmount); return m && typeof nutrients!.kcal === 'number' && typeof nutrients!.protein === 'number' ? [{ food, measure: m, nutrients: nutrients!, dataSource: 'reference' as const, estimated: true }] : []; })
    .sort((a, b) => far(a) - far(b));
  return kinds[0] && far(kinds[0]) < 0.3 ? kinds[0] : undefined;
}
function matchCatalogFood(foodName: string, amount: number, unit: FoodUnit, records: AnyRecord[], now: number, said: { kcal: number; protein: number }): Match | undefined {
  if (unit !== 'g' && unit !== 'ml') return undefined;
  const hits = searchFoods(foodName, { extra: [...itemFoods(records), ...logOnlyFoods(usualFoods(records, now))], limit: 5 });
  const best = hits[0];
  if (!best || best.score < 0.85 || best.food.source === 'approx') return undefined;
  const fat = saidFat(foodName);
  if (fat !== undefined && fatFits(best.food.name, fat) === false) return undefined;
  if (hits.slice(1).some((h) => h.score >= best.score - 0.02 && catalogDiffers(h.food, best.food))) return undefined;
  const m = measure(best.food, { amount, unit });
  if (!m) return undefined;
  const nutrients = scale(best.food.per100, m.basisAmount);
  if (typeof nutrients.kcal !== 'number' || typeof nutrients.protein !== 'number') return undefined;
  const dataSource: FoodLog['dataSource'] = best.food.source === 'product' ? 'off' : best.food.source === 'own' ? 'custom' : best.food.source === 'recipe' ? 'recipe' : 'reference';
  const match = { food: best.food, measure: m, nutrients, dataSource, estimated: !!best.food.estimated || m.convertedByDensity };
  // "havregrød" is dry oats in one list and porridge in another: 300 g of it stood as 1,098 kcal. Nearly twice what the Coach meant, or half, is another food
  const other = best.food.source !== 'own' && best.food.source !== 'recipe' && Math.abs(nutrients.kcal - said.kcal) >= 100 && Math.abs(Math.log((nutrients.kcal + 2) / (said.kcal + 2))) > 0.6;
  return saidCooked(best.food, foodName) || other ? asEaten(match, foodName, amount, unit, said) : match;
}

/** The same food in his own log, in another amount: his own numbers, scaled. The last time he logged it counts. */
function likeLastTime(name: string, amount: number, unit: FoodUnit, records: AnyRecord[]): Partial<FoodLog> & Pick<FoodLog, 'nutrients'> | undefined {
  const same = name.trim().toLowerCase();
  const past = records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && r.name.trim().toLowerCase() === same && r.nutrients.kcal !== undefined && r.nutrients.protein !== undefined);
  const sizeOf = (f: FoodLog) => (f.portion.unit === unit && !f.portion.recipeYield ? f.portion.amount : unit === 'g' ? f.grams : unit === 'ml' ? f.ml : undefined);
  // the biggest of the last few: a splash of milk is rounded too hard to say what a glass holds
  const last = past.filter((f) => (sizeOf(f) ?? 0) > 0).sort((a, b) => b.at - a.at).slice(0, 5).sort((a, b) => sizeOf(b)! - sizeOf(a)!)[0];
  if (!last) return;
  const k = amount / sizeOf(last)!, r1 = (n: number) => Math.round(n * 10) / 10;
  return { foodRef: last.foodRef, brand: last.brand, state: last.state, dataSource: last.dataSource, estimated: last.estimated,
    ...(last.grams !== undefined ? { grams: r1(last.grams * k) } : {}), ...(last.ml !== undefined ? { ml: r1(last.ml * k) } : {}),
    nutrients: Object.fromEntries(Object.entries(last.nutrients).map(([n, v]) => [n, n === 'kcal' || n === 'sodium' ? Math.round((v as number) * k) : r1((v as number) * k)])) as FoodLog['nutrients'] };
}

function planScope(plan: Plan, dates: string[]): PlanScope {
  return { planId: plan.id, days: dates.map((date) => {
    const origin = plan.overrides.find((x) => x.date === date)?.originDate;
    return { date, routine: routineOn(plan, date) ?? null, ...(origin ? { origin } : {}) };
  }) };
}

export type Checked =
  | { ok: true; proposal: Proposal; mode: Mode; preview: boolean; label: string; ops: Op[]; targetScope?: TargetScope; planScope?: PlanScope; foodRev?: number; memoryRev?: number; workoutScope?: WorkoutScope; checkInPermission?: string }
  | { ok: false; reason: string };

export interface Did { actionId: string; label: string; undo: true; foodId?: string }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= max ? v.trim() : null;
const fmtIn = (da: boolean) => (n: number) => n.toLocaleString(da ? 'da-DK' : 'en-GB');
/** Turn whatever the AI sent into a typed proposal, or say what's wrong with it. Never guesses a missing value. */
export function readProposal(raw: unknown): Proposal | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'not an object' };
  const o = raw as Record<string, unknown>;
  const on = isDayKey(o.day) ? { day: o.day } : {};
  switch (o.name) {
    case 'log_activity': {
      if (!str(o.what, 60)) return { error: 'which sport is needed' };
      if (!isNum(o.amount) || o.amount < 0) return { error: 'minutes is not a number' };
      return { name: 'log_activity', ...sportOf(o.what as string, 'en'), ...(o.amount > 0 ? { minutes: Math.round(o.amount) } : {}), ...on };
    }
    case 'log_sleep':
      return isNum(o.amount) && o.amount >= 20 && o.amount <= 1080 && isDayKey(o.day) ? { name: 'log_sleep', minutes: Math.round(o.amount), day: o.day, ...(typeof o.what === 'string' && /nap|lur/iu.test(o.what) ? { napMin: Math.round(o.amount) } : {}) } : { error: 'minutes slept and the day are needed' };
    case 'log_measure': {
      const part = bodyPart(String(o.what));
      return part && isNum(o.amount) && isDayKey(o.day) ? { name: 'log_measure', part, cm: Math.round(o.amount * 10) / 10, day: o.day } : { error: 'a body part, cm and the day are needed' };
    }
    case 'log_sets':
      // read as it was meant: "0 sets of 5" is the one set they told about, 7.5 reps are 7, and no day is the day of the message (coach.ts)
      return typeof o.exercise === 'string' && isNum(o.sets) && isNum(o.reps) && isNum(o.kg) && o.sets >= 0 && o.sets <= 20 && o.reps >= 1 && o.reps <= 500 && o.kg >= 0 && o.kg <= 1000
        ? { name: 'log_sets', exercise: o.exercise.slice(0, 80), sets: Math.max(1, Math.round(o.sets)), reps: Math.floor(o.reps), kg: Math.round(o.kg * 100) / 100, day: isDayKey(o.day) ? o.day : '' } : { error: 'exercise, sets, reps, kg and day are needed' };
    case 'delete_entry':
      return typeof o.id === 'string' && o.id ? { name: 'delete_entry', entryId: o.id } : { error: 'no entry id' };
    case 'start_workout':
      return typeof o.id === 'string' && o.id.trim() ? { name: 'start_workout', routineId: o.id.trim() } : { error: 'which workout is needed' };
    // the change itself is found by code: the last one (finishTurn)
    case 'undo_last': return { name: 'undo_last', actionId: typeof o.id === 'string' ? o.id.trim() : '', what: '' };
    case 'set_target':
      if (!Object.hasOwn(TARGET_RANGE, String(o.key))) return { error: `unknown target ${String(o.key)}` };
      if (!isNum(o.value)) return { error: 'value is not a number' };
      return { name: 'set_target', key: o.key as TargetKey, value: Math.round(o.value) };
    case 'remember': {
      const text = str(o.text, 200);
      if (!text) return { error: 'memory text must be 2–200 characters' };
      if (!TOPICS.includes(o.topic as MemoryTopic)) return { error: `unknown topic ${String(o.topic)}` };
      if (o.from !== undefined && o.from !== '' && !isDayKey(o.from)) return { error: 'from must be YYYY-MM-DD or empty' };
      if (o.until !== undefined && o.until !== '' && !isDayKey(o.until)) return { error: 'until must be YYYY-MM-DD' };
      if (o.replacesId !== undefined && typeof o.replacesId !== 'string') return { error: 'invalid memory id' };
      return { name: 'remember', text, topic: o.topic as MemoryTopic, ...(isDayKey(o.from) ? { from: o.from } : {}), ...(o.until ? { until: o.until as string } : {}), ...(o.replacesId ? { replacesId: o.replacesId } : {}) };
    }
    case 'forget':
      return typeof o.memoryId === 'string' && o.memoryId ? { name: 'forget', memoryId: o.memoryId } : { error: 'no memoryId' };
    case 'shorten_workout':
      return typeof o.sessionId === 'string' && o.sessionId && isNum(o.minutes) && Number.isSafeInteger(o.minutes) && o.minutes >= 1
        ? { name: 'shorten_workout', sessionId: o.sessionId, minutes: o.minutes } : { error: 'a live session id and whole positive minutes are required' };
    case 'check_in': {
      const question = str(o.question, 160);
      if (!question || !['workout', 'wrestling'].includes(String(o.after)) || typeof o.memoryId !== 'string' || (o.eventDay !== '' && !isDayKey(o.eventDay))) return { error: 'invalid after-session check-in' };
      return { name: 'check_in', after: o.after as 'workout' | 'wrestling', question, eventDay: o.eventDay as string, memoryId: o.memoryId };
    }
    case 'close_check_in':
      return typeof o.itemId === 'string' && o.itemId ? { name: 'close_check_in', itemId: o.itemId } : { error: 'no check-in id' };
    case 'log_water':
      return isNum(o.ml) ? { name: 'log_water', ml: Math.round(o.ml), ...on } : { error: 'ml is not a number' };
    case 'log_weight':
      return isNum(o.kg) ? { name: 'log_weight', kg: Math.round(o.kg * 10) / 10, ...on } : { error: 'kg is not a number' };
    case 'move_session':
      return isDayKey(o.from) && isDayKey(o.to) ? { name: 'move_session', from: o.from, to: o.to } : { error: 'from and to must be YYYY-MM-DD' };
    case 'skip_sessions': {
      if (!isDayKey(o.from) || !isDayKey(o.to)) return { error: 'from and to must be YYYY-MM-DD' };
      const routine = typeof o.routine === 'string' && !/^(all|alle|alt|everything)?$/i.test(o.routine.trim()) ? o.routine.trim().slice(0, 60) : undefined;
      return { name: 'skip_sessions', from: o.from, to: o.to, ...(routine ? { routine } : {}) };
    }
    case 'log_food': {
      const food = str(o.food, 80);
      if (!food) return { error: 'food name must be 2–80 characters' };
      if (!isNum(o.amount) || !FOOD_UNITS.includes(o.unit as FoodUnit)) return { error: 'amount and unit (g, ml, piece, portion) are needed' };
      if (!isNum(o.kcal) || !isNum(o.protein)) return { error: 'kcal and protein estimates are needed' };
      if (o.replacesId !== undefined && typeof o.replacesId !== 'string') return { error: 'invalid food id' };
      if (o.meal !== undefined && o.meal !== 'clock' && !MEALS.includes(o.meal as Meal)) return { error: `unknown meal ${String(o.meal)}` };
      return { name: 'log_food', food, amount: Math.round(o.amount * 10) / 10, unit: o.unit as FoodUnit, kcal: Math.round(o.kcal), protein: Math.round(o.protein), ...(o.meal && o.meal !== 'clock' ? { meal: o.meal as Meal } : {}), ...on, ...(o.replacesId ? { replaces: o.replacesId } : {}) };
    }
    case 'fix_food':
      return typeof o.foodId === 'string' && o.foodId && isNum(o.amount) ? { name: 'fix_food', foodId: o.foodId, amount: Math.round(o.amount * 10) / 10 } : { error: 'foodId and amount are needed' };
    case 'fix_log':
      return typeof o.entryId === 'string' && o.entryId && isNum(o.amount) ? { name: 'fix_log', entryId: o.entryId, amount: Math.round(o.amount * 10) / 10 } : { error: 'entryId and amount are needed' };
    default:
      return { error: `unknown action ${String(o.name)}` };
  }
}

export function expiredMemoryQuestion(reason: string, lang: 'en' | 'da'): string | undefined {
  const end = /^expired memory: (\d{4}-\d{2}-\d{2})$/u.exec(reason)?.[1];
  if (!end) return;
  return lang === 'da' ? `Det sluttede ${end}. Til hvilken dato skal noten gælde?` : `That ended on ${end}. What date should the note apply through?`;
}

const MEAL_WORDS: Record<Meal, [string, string]> = { breakfast: ['breakfast', 'morgenmad'], lunch: ['lunch', 'frokost'], dinner: ['dinner', 'aftensmad'], snack: ['snacks', 'mellemmåltid'] };

/** Steps 1 and 2: validate and check against the current state. Pure: nothing is written here. */
export function check(p: Proposal, mode: Mode, o: { records: AnyRecord[]; now: number; tz: string; lang?: 'en' | 'da'; workoutDeadline?: number }): Checked {
  const settings = o.records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const day = dayKeyAt(o.now, o.tz, settings?.dayStartHour ?? 0);
  const da = (o.lang ?? settings?.language) === 'da';
  const fmt = fmtIn(da);
  const ok = (preview: boolean, label: string, ops: Op[], scope?: PlanScope, proposal = p): Checked => {
    const editsNote = p.name === 'forget' || (p.name === 'remember' && p.replacesId);
    const op = editsNote ? ops.find((write) => 'ifRev' in write) : undefined;
    const memoryRev = op && 'ifRev' in op ? op.ifRev : undefined;
    const edit = ops[0];
    const changed = p.name === 'fix_food' || p.name === 'fix_log' || p.name === 'delete_entry' ? edit : p.name === 'log_food' && p.replaces ? ops[1] ?? ops[0] : undefined;
    const foodRev = changed && 'ifRev' in changed ? changed.ifRev : undefined;
    return { ok: true, proposal, mode, preview, label, ops, ...(foodRev !== undefined ? { foodRev } : {}), ...(scope ? { planScope: scope } : {}), ...(memoryRev !== undefined ? { memoryRev } : {}) };
  };
  if (isOwnLog(p)) {
    const made = checkOwnLog(p, { records: o.records, now: o.now, tz: o.tz, lang: da ? 'da' : 'en' }, day, settings?.dayStartHour ?? 0);
    return 'why' in made ? { ok: false, reason: made.why } : ok(mode === 'proposal', made.label, made.ops);
  }
  switch (p.name) {
    case 'change_plan': {
      const made = planSteps(o.records, p.steps, { today: day, now: o.now, tz: o.tz, lang: da ? 'da' : 'en' });
      if ('why' in made) return { ok: false, reason: made.why };
      if (planStamp(o.records, made.ops) !== p.stamp) return { ok: false, reason: 'the scheduled sessions changed' };
      return ok(mode === 'proposal', made.label, made.ops);
    }
    case 'set_target': {
      const [lo, hi] = TARGET_RANGE[p.key];
      if (p.value < lo || p.value > hi) return { ok: false, reason: `${p.key} target ${p.value} is outside ${lo}–${hi}` };
      const before = settings?.targets[p.key];
      if (before === p.value) return { ok: false, reason: `${p.key} target is already ${p.value}` };
      const unit = TARGET_UNIT[p.key];
      const label = `${TARGET_NAME[p.key][da ? 1 : 0]} ${before !== undefined ? `${fmt(before)} → ` : ''}${fmt(p.value)} ${unit}`;
      // no live settings: bring back one Undo removed (an id is never created twice, even deleted: Codex, PR #73), else create
      const gone = o.records.find((r): r is Settings => r.kind === 'settings' && !!r.deleted);
      const targets = { [p.key]: p.value }, targetsWas = noteTarget({}, p.key, day);
      const ops: Op[] = settings
        ? [{ op: 'update', id: settings.id, set: {}, target: { key: p.key, before, value: p.value } }]
        : gone
          ? [{ op: 'update', id: gone.id, ifRev: gone.rev, set: { deleted: null, targets, targetsWas } }]
          : [{ op: 'create', record: { id: 'settings', kind: 'settings', ...defaultSettings(), targets, targetsWas } as NewRecord }];
      // other calories are for the scale: looked at again in three weeks (worked.ts)
      if (p.key === 'kcal') ops.push(...targetTrial(o.records, p.value, { today: day, now: o.now, tz: o.tz, lang: da ? 'da' : 'en' }, label));
      return { ok: true, proposal: p, mode, preview: mode === 'proposal', label, ops, targetScope: { key: p.key, before: before ?? null } };
    }
    case 'undo_set_log': {
      const row = o.records.find(r => r.id === p.setId);
      return row?.kind === 'set' && !row.deleted && row.rev === p.setRev && row.stamp === p.actionId
        ? ok(false, da ? 'Fortryd sættet' : 'Undo set entry', [])
        : { ok: false, reason: 'that set has changed' };
    }
    case 'log_foods': {
      const foodDay = p.day ?? day;
      if (!isDayKey(foodDay) || foodDay > day) return { ok: false, reason: 'the meal date is unclear' };
      const eatenAt = p.at && p.at <= o.now ? p.at : undefined;
      const boundMeal: Meal | undefined = p.meal ?? (eatenAt || foodDay === day ? mealAt(eatenAt ?? o.now, o.tz, o.records) : undefined);
      const ops: Op[] = [], parts: string[] = [];
      let kcal = 0, protein: number | undefined = 0;
      for (const it of p.items) {
        const food = foodAnywhere(it.foodId, o.records, o.now);
        const made = food && foodRecord({ food, qty: it.qty, meal: boundMeal ?? 'other', estimated: it.estimated || it.usual }, { at: eatenAt ?? o.now, tz: o.tz });
        if (!made || 'error' in made) return { ok: false, reason: 'that food is not in the list' };
        const record = { ...made.record, day: foodDay, ...(eatenAt ? { at: eatenAt, tz: o.tz } : {}) } as NewRecord & FoodLog;
        // a day's calories with a hole in them would read as true
        if (record.nutrients.kcal === undefined) return { ok: false, reason: 'that food has no calories' };
        ops.push({ op: 'create', record });
        kcal += record.nutrients.kcal; protein = protein === undefined || record.nutrients.protein === undefined ? undefined : protein + record.nutrients.protein;
        const ml = mlOf(record, food), size = ml ?? record.grams, unit = ml ? 'ml' : 'g';
        const name = plainName(food, da ? 'da' : 'en') + (it.usual ? (da ? ' (som du plejer)' : ' (your usual)') : ''), about = da ? 'ca. ' : 'about ';
        parts.push(record.portion.unit === 'portion'
          ? `${fmt(record.portion.amount)} × ${name} (${about}${fmt(Math.round(size ?? 0))} ${unit})`
          : `${it.estimated ? about : ''}${fmt(record.portion.amount)} ${record.portion.unit} ${name}`);
      }
      if (!ops.length) return { ok: false, reason: 'no food to log' };
      return ok(false, `${da ? 'loggede' : 'logged'} ${parts.join(' + ')} · ${fmt(Math.round(kcal))} kcal${protein === undefined ? '' : `, ${fmt(Math.round(protein))} g protein`}${foodDay === day ? '' : ' · ' + dayName(foodDay, da)}${clockLabel(eatenAt, o.tz)}`,
        ops, undefined, { ...p, day: foodDay, ...(boundMeal ? { meal: boundMeal } : {}) });
    }
    case 'log_activity': {
      // "went to wrestling", and nothing about how long: as long as theirs always are, and the line says so
      const t = p.minutes || p.distance || p.usual === false ? undefined : readTraining(o.records, { now: o.now, tz: o.tz }), sport = kindOf({ type: p.type, name: p.title });
      const usual = t && t.practices.filter((x) => x.type === sport && x.minutes.value !== null).length >= 3 ? usualPractice(t, sport) : undefined;
      const all = usual ? { ...p, minutes: usual, usual: true as const } : p, made = logActivity({ records: o.records, now: o.now, tz: o.tz, lang: da ? 'da' : 'en' }, activityInput(all));
      if (!made.ok) return { ok: false, reason: `the practice could not be placed (${made.why})` };
      const label = made.action.label + (all.usual ? (da ? ' (som du plejer)' : ' (your usual)') : '') + feltWords(p, da);
      return ok(false, label[0].toLowerCase() + label.slice(1) + (p.day && p.day !== day ? ' · ' + dayName(p.day, da) : '') + (p.start ? hhmm(p.start) : ''), made.action.ops ?? [], undefined, all);
    }
    case 'start_workout': {
      const routine = o.records.find((r): r is Routine => r.kind === 'routine' && !r.deleted && r.id === p.routineId)
        ?? o.records.find((r): r is Routine => r.kind === 'routine' && !r.deleted && r.name.toLowerCase() === p.routineId.toLowerCase());
      if (!routine?.items.length) return { ok: false, reason: 'no such workout' };
      if ((p.rev !== undefined && p.rev !== routine.rev) || (p.day && p.day !== day)) return { ok: false, reason: 'it changed since' };
      if (openDrafts(o.records).length) return { ok: false, reason: 'a workout is already open' };
      const trained = o.records.some((r) => r.kind === 'session' && !r.deleted && r.state !== 'planned' && r.state !== 'discarded' && sessionDay(r, settings?.dayStartHour ?? 0) === day);
      const { ops } = startRoutine({ routine, records: o.records, now: o.now, day, restDefaultSec: settings?.restDefaultSec });
      return ok(mode === 'proposal' || trained, `${da ? 'startede' : 'started'} ${routine.name}`, ops);
    }
    case 'move_planned': {
      const plan = o.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      const item = dayPlan(o.records, p.day, day).items.find((i) => i.key === p.key);
      const edit = move(o.records, { today: day, day: p.day, key: p.key, to: p.to, scope: 'once', ...(p.clash ? { clash: p.clash } : {}) });
      if (!plan || !item || !edit.ok) return { ok: false, reason: `it could not be moved (${edit.ok ? 'notPlanned' : edit.why})` };
      const at = (d: string) => dayName(d, da), lang = da ? 'da' : 'en';
      const other = edit.displaced && o.records.find((r) => r.id === edit.displaced!.routineId);
      const label = `${da ? 'flyttede' : 'moved'} ${item.routine?.name ?? SPORT_WORDS[item.sport!][lang]} ${at(p.day)} → ${at(p.to)}${other?.kind === 'routine' && edit.displaced?.to ? `, ${other.name} → ${at(edit.displaced.to)}` : ''}`;
      // the workout each day really has: a rotation's next one can change while the button waits (Codex)
      const scope = planScope(plan, [p.day, p.to]);
      const main = (d: string) => dayPlan(o.records, d, day).items.find((i) => i.key === 'main')?.routine?.id ?? null;
      return ok(mode === 'proposal', label, edit.ops, { ...scope, days: scope.days.map((d) => ({ ...d, routine: main(d.date) })) });
    }
    case 'undo_last': return ok(false, `${da ? 'fortrød' : 'undid'}: ${p.what}`, []);
    case 'log_set': {
      const result = checkedSetLog(o.records, p, o.now, da);
      return result ? ok(false, result.label, result.ops) : { ok: false, reason: 'that set has changed' };
    }
    case 'shorten_workout': {
      if (!Number.isSafeInteger(p.minutes) || p.minutes < 1) return { ok: false, reason: 'invalid workout duration' };
      const deadlineAt = o.workoutDeadline ?? o.now + p.minutes * 60_000;
      const minutes = Math.min(p.minutes, Math.ceil((deadlineAt - o.now) / 60_000));
      if (minutes <= 0) return { ok: false, reason: da ? 'Tiden for den korte træning er gået.' : 'The time for this shorter workout has passed.' };
      const finish = workoutFinish(o.records, p.sessionId, minutes, o.now, da);
      if (!finish || !finish.trimIds.length) return { ok: false, reason: 'no pending sets to trim in that session' };
      const pending = new Set([...finish.trimIds, ...finish.keep.map((s) => s.id)]);
      const trim = new Set(finish.trimIds);
      const ops: Op[] = [{ op: 'update', id: finish.session.id, ifRev: finish.session.rev, set: {} }];
      for (const r of o.records) if (r.kind === 'set' && pending.has(r.id)) {
        ops.push({ op: 'update', id: r.id, ifRev: r.rev, set: trim.has(r.id) ? { trimmed: true } : {} });
      }
      return { ok: true, proposal: p, mode, preview: true, label: finish.label, ops,
        workoutScope: { sessionId: p.sessionId, deadlineAt, keep: finish.keep, trimIds: finish.trimIds } };
    }
    case 'remember': {
      if (p.until !== undefined && !isDayKey(p.until)) return { ok: false, reason: 'invalid memory end date' };
      const past = !!p.until && p.until < day;
      if (past && !p.historical) return { ok: false, reason: 'expired memory: ' + p.until };
      const firstDay = p.from ?? (past ? p.until! : day);
      if (!isDayKey(firstDay) || (p.until && p.until < firstDay)) return { ok: false, reason: 'invalid memory period' };
      const pastLabel = past ? (da ? 'historisk note' : 'historical note') + ' (' + firstDay + (p.until === firstDay ? '' : '–' + p.until) + ')' : undefined;
      const previous: Op[] = [];
      if (p.replacesId) {
        const old = o.records.find((r): r is MemoryCard => r.kind === 'memory' && r.id === p.replacesId && !r.deleted);
        if (!old || old.topic !== p.topic || old.goal) return { ok: false, reason: 'no matching editable note' };
        if (old.text === p.text && old.validUntil === p.until && (!p.from || old.validFrom === p.from)) return { ok: false, reason: 'already remembered' };
        // If a future transition moves, extend or shorten its linked predecessor atomically.
        const endBeforeTransition = addDays(old.validFrom, -1);
        // Older transitions have no link, but their atomic creation stamped both schedule cards with one action id.
        const predecessors = o.records.filter((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.id !== old.id &&
          r.topic === old.topic && r.scope === 'standing' && r.validUntil === endBeforeTransition &&
          (old.previousScheduleId ? r.id === old.previousScheduleId : !!old.stamp && r.stamp === old.stamp));
        const predecessor = predecessors.length === 1 ? predecessors[0] : undefined;
        // An identical successor is a correction to its start date, including a late report that the switch never happened.
        const reschedule = predecessor && !p.until && p.from && firstDay !== old.validFrom && (old.validFrom > day || old.text === p.text);
        if (predecessor && reschedule) {
          if (firstDay <= predecessor.validFrom) return { ok: false, reason: 'replacement would precede the current schedule' };
          previous.push({ op: 'update', id: predecessor.id, ifRev: predecessor.rev, set: { validUntil: addDays(firstDay, -1) } });
        }
        const temporaryException = old.scope === 'standing' && !!p.until;
        if (!temporaryException && (reschedule || !(old.validFrom <= day && firstDay > day))) {
          const set = { text: p.text, validFrom: firstDay, validUntil: p.until ?? null, scope: p.until ? 'oneOff' : 'standing',
            ...(predecessor ? { previousScheduleId: predecessor.id } : {}), lastSeen: o.now, origin: mode === 'command' ? 'said' : 'agreed', was: [...(old.was ?? []), { text: old.text, at: o.now }] };
          return ok(mode === 'proposal', `${pastLabel ?? (da ? 'rettede noten til' : 'updated the note to')} ${noteWords(p.text)}`, [{ op: 'update', id: old.id, ifRev: old.rev, set }, ...previous]);
        }
        // A new standing schedule starts on the day they specified. A temporary exception leaves the usual schedule
        // available afterwards. Check the original revision in the same transaction as the new note in both cases.
        const shorten = !temporaryException && (!old.validUntil || old.validUntil >= firstDay);
        previous.push({ op: 'update', id: old.id, ifRev: old.rev, set: shorten ? { validUntil: addDays(firstDay, -1) } : {} });
      }
      // only a current card is a duplicate: "exam week" that ended in October can be remembered again for November (Codex, PR #73)
      const same = o.records.find((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.text.toLowerCase() === p.text.toLowerCase() && (p.until === undefined || r.validUntil === p.until) && (p.from ? r.validFrom === p.from : r.validFrom <= day) && (past ? r.validFrom === firstDay && r.validUntil === p.until : !(r.validUntil && r.validUntil < day)));
      if (same) return { ok: false, reason: 'already remembered' };
      const id = newId('m');
      const record = { id, kind: 'memory', day, text: p.text, topic: p.topic, scope: p.until ? 'oneOff' : 'standing', ...(p.replacesId && !p.until && previous.length ? { previousScheduleId: p.replacesId } : {}), validFrom: firstDay, lastSeen: o.now, origin: mode === 'command' ? 'said' : 'agreed', ...(p.until ? { validUntil: p.until } : {}) } as NewRecord;
      return ok(mode === 'proposal', `${pastLabel ?? (da ? 'huskede' : 'remembered')} ${noteWords(p.text)}`, [{ op: 'create', record }, ...previous]);
    }
    case 'forget': {
      const m = o.records.find((r): r is MemoryCard => r.id === p.memoryId && r.kind === 'memory');
      if (!m || m.deleted) return { ok: false, reason: 'no such memory' };
      return ok(mode === 'proposal', `${da ? 'glemte' : 'forgot'} ${noteWords(m.text)}`, [{ op: 'delete', id: m.id, ifRev: m.rev }, ...forgetReason(o.records, m.text)]);
    }
    case 'check_in': {
      if (p.eventDay && (p.eventDay < day || diffDays(p.eventDay, day) >= 14)) return { ok: false, reason: 'the check-in date is outside the next two weeks' };
      if (openCheckIns(o.records, o.now).some((i) => i.checkIn!.after === p.after && (i.checkIn!.eventDay ?? '') === p.eventDay && i.text === p.question)) return { ok: false, reason: 'that check-in is already scheduled' };
      const memory = o.records.find((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.id === p.memoryId && r.validFrom <= day && (!r.validUntil || r.validUntil >= day));
      if (p.memoryId && !memory?.stamp) return { ok: false, reason: 'that memory is no longer current' };
      const timing = p.after === 'wrestling' ? (da ? 'brydetræning' : 'wrestling practice') : (da ? 'træningspas' : 'gym workout');
      const when = p.eventDay ? (da ? ' den ' : ' on ') + p.eventDay : '';
      const label = da ? `Spørg efter næste registrerede ${timing}${when}, når jeg åbner Coachen: ${p.question}` : `Ask when I open Coach after the next logged ${timing}${when}: ${p.question}`;
      const permission = quietPermission(p.question, o.records, p.memoryId);
      const excludeSessions = p.nextStart && p.after === 'workout'
        ? o.records.flatMap(r => r.kind === 'session' && !r.deleted && r.state === 'active' ? [r.id] : []) : [];
      const record: NewRecord = { id: newId('checkin'), kind: 'coachItem', stage: 'accepted', text: p.question, at: o.now, day, expiresAt: o.now + CHECK_IN_WINDOW,
        checkIn: { after: p.after, ...(p.nextStart ? { nextStart: true } : {}), ...(excludeSessions.length ? { excludeSessions } : {}), ...(permission ? { quietPermission: permission } : {}), ...(p.eventDay ? { eventDay: p.eventDay } : {}) }, ...(memory?.stamp ? { builtFrom: { [memory.id]: memory.stamp } } : {}) };
      return { ok: true, mode, proposal: p, preview: mode === 'proposal', label, ops: [{ op: 'create', record }], checkInPermission: permission, memoryRev: memory?.rev };
    }
    case 'quiet_check_ins': {
      const id = quietId(p.topic);
      const old = o.records.find((r) => r.kind === 'coachItem' && r.id === id);
      const label = da ? 'opfølgninger om emnet slået fra' : 'check-ins for that topic turned off';
      // Persist the scope only. No raw message, reason or free-text memory.
      const op: Op = old?.kind === 'coachItem'
        ? { op: 'update', id, ifRev: old.rev, set: { deleted: null, quietVersion: (old.quietVersion ?? 1) + 1 } }
        : { op: 'create', record: { id, kind: 'coachItem', quietTopic: p.topic, quietVersion: 1, stage: 'accepted', text: '' } };
      return ok(false, label, [op]);
    }
    case 'close_check_in': {
      const item = dismissibleCheckIns(o.records, o.now).find((i) => i.id === p.itemId);
      if (!item) return { ok: false, reason: 'the check-in is already closed' };
      return ok(mode === 'proposal', da ? 'afsluttede opfølgningen' : 'closed the check-in', [{ op: 'update', id: item.id, ifRev: item.rev, set: { stage: 'dismissed', ...(p.outcome && item.checkIn ? { checkIn: { ...item.checkIn, outcome: { text: p.outcome, at: o.now } } } : {}) } }]);
    }
    case 'log_water':
    case 'log_weight': {
      const observedDay = p.day ?? day;
      if (!isDayKey(observedDay) || observedDay > day) return { ok: false, reason: 'the log date is unclear' };
      const dateLabel = observedDay === day ? '' : ' · ' + dayName(observedDay, da);
      const bound = { ...p, day: observedDay };
      if (p.name === 'log_water') {
        if (p.ml < 50 || p.ml > 3000) return { ok: false, reason: `${p.ml} ml is outside 50–3,000` };
        const had = p.had === undefined ? undefined : o.records.reduce((sum, r) => sum + (r.kind === 'water' && !r.deleted && (r.day ?? dayKeyAt(r.at, r.tz, settings?.dayStartHour ?? 0)) === observedDay ? r.ml : 0), 0);
        if (had !== p.had) return { ok: false, reason: 'it changed since' };
        const label = da ? `loggede ${fmt(p.ml)} ml vand` : `logged ${fmt(p.ml)} ml water`, drunkAt = p.at && p.at <= o.now ? p.at : undefined;
        return ok(false, label + dateLabel + clockLabel(drunkAt, o.tz), [{ op: 'create', record: { id: newId('w'), kind: 'water', ...(drunkAt ? { at: drunkAt, tz: o.tz } : {}), day: observedDay, ml: p.ml } }], undefined, bound);
      }
      if (p.kg < 30 || p.kg > 300) return { ok: false, reason: `${p.kg} kg is outside 30–300` };
      return ok(false, `${da ? 'loggede' : 'logged'} ${fmt(p.kg)} kg` + dateLabel, [{ op: 'create', record: {
        id: newId('bw'), kind: 'bodyweight', day: observedDay, kg: p.kg, ...(observedDay !== day ? { dateOnly: true } : {}),
      } }], undefined, bound);
    }
    case 'move_session': {
      const plan = o.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      if (!plan || plan.mode !== 'weekly') return { ok: false, reason: 'no weekly plan to move a session in' };
      if (p.from < day || p.to < day) return { ok: false, reason: 'a past day cannot be moved' };
      if (diffDays(p.to, day) > 14 || diffDays(p.from, day) > 14) return { ok: false, reason: 'only the next two weeks can be moved' };
      if (p.from === p.to) return { ok: false, reason: 'the session is already on that day' };
      const moving = routineOn(plan, p.from);
      if (!moving) return { ok: false, reason: `nothing is planned on ${p.from}` };
      const routines = new Map(o.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted).map((r) => [r.id, r.name]));
      const name = routines.get(moving) ?? moving;
      const replaced = routineOn(plan, p.to);
      const fromOverride = plan.overrides.find((x) => x.date === p.from);
      // leaving a day: an override is taken off (the day goes back to its weekly routine); a weekly day is cleared
      let overrides = plan.overrides.filter((x) => x.date !== p.from && x.date !== p.to);
      let cleared = plan.cleared.filter((d) => d !== p.to);
      // a session the Coach moved here (its origin is another day) leaves the day's own weekly routine behind; anything else
      // leaves the day empty. Origin, not routine name, tells them apart: Pull Tue and Thu stays Pull Thu (Codex, PR #82)
      if (!(fromOverride?.originDate && fromOverride.originDate !== p.from)) cleared = [...cleared, p.from];
      overrides = [...overrides, { date: p.to, routineId: moving, originDate: fromOverride?.originDate ?? p.from }];
      const label = `${da ? 'flyttede' : 'moved'} ${name} ${dayName(p.from, da)} → ${dayName(p.to, da)}${replaced ? ` (${da ? 'i stedet for' : 'instead of'} ${routines.get(replaced) ?? replaced})` : ''}`;
      // a one-day version goes along, so it can still be put back to the usual one (Codex, PR #199)
      const copy = o.records.find((r): r is Routine => r.kind === 'routine' && r.id === moving && !!r.oneOff);
      return ok(mode === 'proposal' || !!replaced, label, [{ op: 'update', id: plan.id, ifRev: plan.rev, set: { overrides, cleared } },
        ...(copy ? [{ op: 'update' as const, id: copy.id, ifRev: copy.rev, set: { oneOff: p.to } }] : [])], planScope(plan, [p.from, p.to]));
    }
    case 'skip_sessions': {
      const plan = o.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      if (!plan || plan.mode !== 'weekly') return { ok: false, reason: 'no weekly plan to skip sessions in' };
      if (p.from < day || p.to < p.from) return { ok: false, reason: 'only today and later can be skipped' };
      if (diffDays(p.to, day) > 42) return { ok: false, reason: 'only the next six weeks can be skipped' };
      const routines = new Map(o.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted).map((r) => [r.id, r.name]));
      // an exact name or id first; a part of a name only when it points at one routine ("Pull" never also takes "Pull
      // accessories") (Codex, PR #148)
      const want = p.routine?.toLowerCase();
      const exact = want ? [...routines].filter(([id, name]) => id.toLowerCase() === want || name.toLowerCase() === want).map(([id]) => id) : [];
      const part = want && !exact.length ? [...routines].filter(([, name]) => name.toLowerCase().includes(want)).map(([id]) => id) : [];
      if (part.length > 1) return { ok: false, reason: `${p.routine} could mean ${part.map((id) => routines.get(id)).join(' or ')}` };
      const only = new Set(exact.length ? exact : part);
      const days: string[] = [];
      for (let d = p.from; d <= p.to; d = addDays(d, 1)) {
        const r = routineOn(plan, d);
        if (r && (!want || only.has(r))) days.push(d);
      }
      // "skip wrestling on Tuesday": a sport of the week is off on its days, by the week's own skip
      const sport = want && !only.size ? sportNamed(want) : undefined;
      if (!days.length && (sport || (!want && p.from === p.to))) {
        let now = o.records, last: Edit | undefined;
        const off: { day: string; sport: ActivityType }[] = [];
        for (let d = p.from; d <= p.to; d = addDays(d, 1)) for (const i of dayPlan(now, d, day).items) {
          if (!i.sport || (sport && i.sport !== sport)) continue;
          const edit = skip(now, { today: day, day: d, key: i.key });
          if (edit.ok) { last = edit; now = after(now, edit, day); off.push({ day: d, sport: i.sport }); }
        }
        if (last) {
          const set = Object.assign({}, ...last.ops.flatMap((x) => (x.op === 'update' && x.id === plan.id ? [x.set] : []))) as Partial<Plan>;
          const names = [...new Set(off.map((x) => sportText(x.sport, da ? 'da' : 'en')))].join(', ');
          return ok(mode === 'proposal', `${da ? 'sprang over' : 'skipped'} ${names} (${off.map((x) => dayName(x.day, da)).join(', ')})`, [{ op: 'update', id: plan.id, ifRev: plan.rev, set }], planScope(plan, off.map((x) => x.day)));
        }
      }
      if (!days.length) return { ok: false, reason: p.routine ? `no ${p.routine} planned in that time` : 'nothing is planned in that time' };
      const overrides = plan.overrides.filter((x) => !days.includes(x.date));
      const cleared = [...new Set([...plan.cleared, ...days])];
      const names = [...new Set(days.map((d) => routines.get(routineOn(plan, d)!) ?? routineOn(plan, d)!))].join(', ');
      const when = days.length === 1 ? dayName(days[0], da) : `${dayName(days[0], da)} – ${dayName(days.at(-1)!, da)}`;
      const label = `${da ? 'sprang over' : 'skipped'} ${names} ×${days.length} (${when})`;
      return ok(mode === 'proposal', label, [{ op: 'update', id: plan.id, ifRev: plan.rev, set: { overrides, cleared } }], planScope(plan, days));
    }
    case 'log_food': {
      const reason = foodLimits(p.amount, p.unit, p.kcal, p.protein);
      if (reason) return { ok: false, reason };
      const foodDay = p.day ?? day;
      if (!isDayKey(foodDay) || foodDay > day) return { ok: false, reason: 'the meal date is unclear' };
      const said = p.at && p.at <= o.now ? p.at : undefined;
      const dateLabel = (foodDay === day ? '' : ' · ' + dayName(foodDay, da)) + clockLabel(said, o.tz);
      const recipeLabel = p.recipeYield && p.unit === 'portion' ? recipeShareLabel(p.amount, p.recipeYield, da) : undefined;
      // the wrong entry goes in the same change, so one Undo brings it back
      const wrong = p.replaces ? o.records.find((r): r is FoodLog => r.id === p.replaces && r.kind === 'food' && !r.deleted) : undefined;
      if (p.replaces && !wrong) return { ok: false, reason: 'no such food entry' };
      const boundMeal: Meal | undefined = p.meal ?? (wrong?.meal as Meal | undefined) ?? (said || foodDay === day ? mealAt(said ?? o.now, o.tz, o.records) : undefined);
      const meal = boundMeal ?? 'other';
      // what takes a wrong entry's place was eaten when that one was
      const eatenAt = said ?? (wrong?.day === foodDay ? wrong.at : undefined), eaten = eatenAt ? { at: eatenAt, tz: o.tz } : {};
      const swap: Op[] = wrong ? [{ op: 'delete', id: wrong.id, ifRev: wrong.rev }] : [];
      // the same food in another amount is named once: "changed moussaka, 1 portion → 150 g"
      const same = wrong && wrong.name.toLowerCase() === p.food.toLowerCase();
      const verb = wrong ? `${da ? 'rettede' : 'changed'} ${same ? '' : `${wrong.name} → `}` : da ? 'loggede ' : 'logged ';
      const was = same ? `${fmt(wrong.portion.amount)} ${unitWord(wrong.portion.unit, wrong.portion.amount, da)} → ` : '';
      // only the meal or the day moves: the entry stays as it is
      if (wrong && same && wrong.portion.amount === p.amount && wrong.portion.unit === p.unit && (foodDay !== wrong.day || meal !== wrong.meal)) {
        const to = [...(meal !== wrong.meal && meal !== 'other' ? [MEAL_WORDS[meal][da ? 1 : 0]] : []), ...(foodDay !== wrong.day ? [foodDay === day ? (da ? 'i dag' : 'today') : dayName(foodDay, da)] : [])].join(', ');
        return ok(false, `${da ? 'flyttede' : 'moved'} ${wrong.name} ${da ? 'til' : 'to'} ${to}`, [{ op: 'update', id: wrong.id, ifRev: wrong.rev, set: { meal, day: foodDay } }], undefined, { ...p, day: foodDay, meal: meal as Meal });
      }
      const own = !p.recipeYield && !p.sourced && !p.countWord ? likeLastTime(p.food, p.amount, p.unit, o.records) : undefined;
      if (own) {
        const { nutrients, estimated, ...rest } = own;
        const record = { id: newId('f'), kind: 'food', ...eaten, day: foodDay, name: p.food, meal, portion: { amount: p.amount, unit: p.unit }, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)), estimated, nutrients } as NewRecord;
        return ok(false, `${verb}${p.food}, ${was}${fmt(p.amount)} ${unitWord(p.unit, p.amount, da)} (${estimated ? (da ? 'skøn: ' : 'estimate: ') : ''}${fmt(nutrients.kcal!)} kcal, ${fmt(nutrients.protein!)} g protein)${dateLabel}`, [{ op: 'create', record }, ...swap], undefined,
          { ...p, kcal: nutrients.kcal!, protein: nutrients.protein!, day: foodDay, ...(boundMeal ? { meal: boundMeal } : {}) });
      }
      const matched = !p.recipeYield && !p.sourced ? matchCatalogFood(p.food, p.amount, p.unit, o.records, o.now, p) : undefined;
      if (matched) {
        const portion: Portion = { amount: p.amount, unit: p.unit };
        const kcal = Math.round(matched.nutrients.kcal!);
        const protein = matched.nutrients.protein!;
        const record = {
          id: newId('f'), kind: 'food', ...eaten, day: foodDay, name: p.food, meal,
          foodRef: matched.food.id, dataSource: matched.dataSource, portion,
          ...(matched.measure.grams !== undefined ? { grams: matched.measure.grams } : {}),
          ...(matched.measure.ml !== undefined ? { ml: matched.measure.ml } : {}),
          ...(matched.food.state ? { state: matched.food.state } : {}),
          ...(matched.food.brand ? { brand: matched.food.brand } : {}),
          estimated: matched.estimated,
          nutrients: { ...matched.nutrients, kcal },
        } as NewRecord;
        const bound = { ...p, kcal, protein, day: foodDay, ...(boundMeal ? { meal: boundMeal } : {}) };
        const tag = matched.estimated ? (da ? 'skøn: ' : 'estimate: ') : '';
        return ok(false, `${verb}${p.food}, ${was}${fmt(p.amount)} ${unitWord(p.unit, p.amount, da)} (${tag}${fmt(kcal)} kcal, ${fmt(protein)} g protein)${dateLabel}`, [{ op: 'create', record }, ...swap], undefined, bound);
      }
      const portion: Portion = { amount: p.amount, unit: p.unit, ...(p.countWord ? { countWord: p.countWord } : {}), ...(recipeLabel ? { label: recipeLabel, recipeYield: p.recipeYield } : {}) };
      const shownUnit = p.countWord === 'handful' && da ? (p.amount === 1 ? 'håndfuld' : 'håndfulde') :
        p.countWord ? p.countWord + (!da && p.amount !== 1 ? 's' : '') : unitWord(p.unit, p.amount, da);
      const record = { id: newId('f'), kind: 'food', ...eaten, day: foodDay, name: p.food, meal, dataSource: 'estimate', portion, ...(p.unit === 'g' ? { grams: p.amount } : p.unit === 'ml' ? { ml: p.amount } : {}), estimated: true, nutrients: { kcal: p.kcal, protein: p.protein } } as NewRecord;
      return ok(false, `${verb}${p.food}, ${was}${recipeLabel ?? (fmt(p.amount) + ' ' + shownUnit)} (${da ? 'skøn' : 'estimate'}: ${fmt(p.kcal)} kcal, ${fmt(p.protein)} g protein)${dateLabel}`, [{ op: 'create', record }, ...swap], undefined, { ...p, day: foodDay, ...(boundMeal ? { meal: boundMeal } : {}) });
    }
    case 'fix_log': {
      const r = o.records.find((x): x is Entry => x.id === p.entryId && !x.deleted && isEntry(x));
      if (!r || (r.kind === 'food' && p.amount !== undefined) || (p.practice && r.kind !== 'activity')) return { ok: false, reason: 'no such entry' };
      const c = { records: o.records, now: o.now, tz: o.tz, lang: da ? 'da' as const : 'en' as const };
      const now = r.day ?? dayKeyAt(r.at, r.tz, settings?.dayStartHour ?? 0);
      const to = p.day ?? now;
      if (!isDayKey(to) || to > day) return { ok: false, reason: 'the log date is unclear' };
      const at = p.start && r.kind !== 'activity' ? momentOn(to, p.start, o.tz, settings?.dayStartHour ?? 0) : undefined;
      if (at && at > o.now) return { ok: false, reason: 'that time has not been yet' };
      const when = to === now && !p.start ? undefined : { ...(to === now ? {} : { day: to }), ...(p.start && r.kind === 'activity' ? { start: p.start } : {}) };
      const [lo, hi, unit] = r.kind === 'water' ? [50, 3000, 'ml'] : r.kind === 'activity' ? [1, 1440, 'min'] : [30, 300, 'kg'];
      if (p.amount !== undefined && (p.amount < lo || p.amount > hi)) return { ok: false, reason: `${p.amount} ${unit} is outside ${fmt(lo)}–${fmt(hi)}` };
      const made: Logged = at && (r.kind === 'water' || r.kind === 'food') ? { ok: true, id: r.id, action: { type: `${r.kind}.fix`, label: '', ops: [{ op: 'update', id: r.id, set: { at, day: to, ...(r.kind === 'food' && r.meal === mealAt(r.at, r.tz, o.records) ? { meal: mealAt(at, o.tz, o.records) } : {}) } }] } }
        : r.kind === 'water' ? fixWater(c, r.id, { ml: p.amount, when })
        : r.kind === 'bodyweight' ? fixWeight(c, r.id, { value: p.amount, unit: 'kg', when })
        : r.kind === 'activity' ? fixActivity(c, r.id, { ...(p.amount !== undefined ? { minutes: p.amount } : {}), ...p.practice, when })
        : when ? { ok: true, id: r.id, action: { type: 'food.fix', label: '', ops: [{ op: 'update', id: r.id, set: { day: to } }] } } : { ok: false, why: 'same' };
      if (!made.ok) return { ok: false, reason: made.why === 'same' ? 'that entry already says so' : `the entry could not be changed (${made.why})` };
      const op = made.action.ops![0] as Extract<Op, { op: 'update' }>;
      const old = r.kind === 'water' ? r.ml : r.kind === 'bodyweight' ? r.kg : undefined, amount = p.amount ?? old;
      const what = r.kind === 'food' ? shownName(r, da) : r.kind === 'water' ? (da ? 'vand' : 'water') : r.kind === 'bodyweight' ? (da ? 'vægt' : 'weight')
        : activityWords({ ...r, ...op.set } as Activity, da ? 'da' : 'en', settings?.units.distance).toLowerCase() + feltWords(p.practice ?? {}, da);
      const min = r.kind === 'activity' && r.durationSec && op.set.durationSec && op.set.durationSec !== r.durationSec ? Math.round(r.durationSec / 60) : 0;
      const size = min ? ` (${da ? 'før' : 'was'} ${min} min)` : old === undefined || amount === undefined ? '' : ` ${amount === old ? '' : `${fmt(old)} → `}${fmt(amount)} ${unit}`;
      return ok(false, `${da ? 'rettede' : 'changed'} ${what}${size}${to === now ? '' : ` → ${dayName(to, da)}`}${p.start ? (to === now ? hhmm(p.start).replace(' ·', ' →') : hhmm(p.start)) : ''}`, [{ ...op, ifRev: r.rev }]);
    }
    case 'fix_food': {
      const entry = o.records.find((r): r is FoodLog => r.id === p.foodId && r.kind === 'food' && !r.deleted);
      if (!entry) return { ok: false, reason: 'no such food entry' };
      const f = readPlannedMeal(entry);
      if (p.amount <= 0 || f.portion.amount <= 0) return { ok: false, reason: 'the new amount must be above 0' };
      // the person's unit, set by code only when their whole message was the amount ("it was 150 g"); else the entry's own, as
      // before. Grams or ml scale by the entry's known weight, never as 150 portions (review, 10 Dec: ×150); counts are counts
      const count = (u?: string) => u === 'piece' || u === 'portion';
      const unit = !p.unit || (count(p.unit) && count(f.portion.unit)) ? f.portion.unit : p.unit;
      if (unit === 'other') return { ok: false, reason: `that entry is in ${f.portion.unit}, not in that unit` };
      const known = f.foodRef ? foodById(f.foodRef) ?? itemFoods(o.records).find((x) => x.id === f.foodRef) : undefined;
      const base = unit === f.portion.unit ? f.portion.amount : unit === 'g' ? f.grams : unit === 'ml' ? mlOf(f, known) ?? (known && f.grams ? f.grams * (mlPerGram(known) ?? 1 / (known.density ?? NaN)) : undefined) : undefined;
      if (!base || base <= 0) return { ok: false, reason: `that entry is in ${f.portion.unit}, not ${unit}` };
      if (p.amount === base) return { ok: false, reason: `that entry is already ${p.amount} ${unit}` };
      const k = p.amount / base;
      const r1 = (n: number) => Math.round(n * 10) / 10;
      // from the food itself where it is known: 1 g heard, 100 g meant, and a rounded 1 kcal would become 100 (Codex, 24 Dec)
      const had = known && (known.basis === 'g' ? f.grams : f.ml);
      const nutrients: Record<string, number> = known && had ? { ...scale(asLogged(known, f).per100, had * k) }
        : Object.fromEntries(Object.entries(f.nutrients).map(([n, v]) => [n, n === 'kcal' || n === 'sodium' ? Math.round((v as number) * k) : r1((v as number) * k)]));
      // the entry keeps its own unit (1 portion of 200 g said as 300 g is 1.5 portions), so a button in portions still means portions
      // grams said of what was logged in ml: it is in grams from now on, and the receipt says what was there (OnePlus, 29 Dec: "309 → 250 g")
      const plain = (u: string) => u === 'g' || u === 'ml', turned = unit !== f.portion.unit && plain(unit) && plain(f.portion.unit), ml = mlOf(f, known);
      const amount = unit === f.portion.unit || turned ? p.amount : Math.round(f.portion.amount * k * 100) / 100;
      if (amount <= 0) return { ok: false, reason: `${p.amount} ${unit} is less than a hundredth of that ${f.portion.unit}` };
      const reason = foodLimits(amount, f.portion.unit, nutrients.kcal, nutrients.protein, f.portion.unit === 'piece' ? 100 : 20); // "no, 50 pistachios"
      if (reason) return { ok: false, reason };
      const portion = { ...f.portion, amount, ...(turned ? { unit } : {}) };
      if (portion.recipeYield) portion.label = recipeShareLabel(amount, portion.recipeYield, da);
      const set = { ...(f !== entry ? { name: f.name, foodRef: f.foodRef, estimated: true } : {}), portion, nutrients, ...(f.grams !== undefined ? { grams: r1(f.grams * k) } : {}), ...(f.ml !== undefined ? { ml: r1(f.ml * k) } : {}) };
      return ok(false, `${da ? 'rettede' : 'changed'} ${shownName(f, da)} ${turned ? `${fmt(f.portion.amount)} ${f.portion.unit}` : unit === 'g' && ml && !plain(f.portion.unit) ? `${fmt(ml)} ml` : fmt(base)} → ${fmt(p.amount)}${unit === 'portion' && isItself(f, da) ? '' : ` ${unitWord(unit, p.amount, da)}`}`, [{ op: 'update', id: f.id, ifRev: f.rev, set }]);
    }
  }
}

const shownName = (f: FoodLog, da: boolean) => receiptName(f, da ? 'da' : 'en');
/** "Eggs 2 → 3": a portion that is the thing itself needs no word for it */
const isItself = (f: FoodLog, da: boolean) => { const thing = /^1\s+(\p{L}+)/u.exec(f.portion.label ?? '')?.[1].toLowerCase(); return !!thing && `${f.name} ${shownName(f, da)}`.toLowerCase().includes(thing); };

/** ", 6 rounds, hard": what was said about a practice beyond its length */
function feltWords(p: Pick<ActivityDetails, 'rounds' | 'intensity'>, da: boolean): string {
  const rounds = p.rounds && `${p.rounds} ${da ? (p.rounds === 1 ? 'runde' : 'runder') : p.rounds === 1 ? 'round' : 'rounds'}`;
  const felt = p.intensity && (da ? ['roligt', 'hårdt', 'alt hvad jeg havde'] : ['easy', 'hard', 'all out'])[p.intensity - 1];
  return [rounds, felt].filter(Boolean).map((x) => `, ${x}`).join('');
}

/** The proposal in the engine's words: `title` is the practice's own name (`name` is the action's). */
export function activityInput(p: Extract<Proposal, { name: 'log_activity' }>): Parameters<typeof logActivity>[1] {
  const { name: _action, title, day, start, usual: _usual, ...rest } = p;
  return { ...rest, ...(title ? { name: title } : {}), ...(day || start ? { when: { ...(day ? { day } : {}), ...(start ? { start } : {}) } } : {}) };
}

/** the time he said it was, behind what was logged: " · 14:30" */
const hhmm = (w: { h: number; min: number }) => ` · ${String(w.h).padStart(2, '0')}:${String(w.min).padStart(2, '0')}`;
const clockLabel = (at: number | undefined, tz: string) => (at === undefined ? '' : hhmm(wallClock(at, tz)));
const DAY_NAMES: [string[], string[]] = [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']];
const MONTHS: [string[], string[]] = [['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']];
const weekdayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
/** "Thu 5 Nov" / "tor 5. nov." */
const dayName = (d: string, da: boolean) => `${DAY_NAMES[da ? 1 : 0][weekdayOf(d)]} ${Number(d.slice(8))}${da ? '.' : ''} ${MONTHS[da ? 1 : 0][Number(d.slice(5, 7)) - 1]}`;
function recipeShareLabel(amount: number, servings: number, da: boolean) {
  const fmt = fmtIn(da);
  return da ? `${fmt(amount)} af ${fmt(servings)} portioner` : `${fmt(amount)} of ${fmt(servings)} portions`;
}
const unitWord = (u: FoodUnit, n: number, da: boolean) => (u === 'piece' ? (da ? 'stk.' : n === 1 ? 'piece' : 'pieces') : u === 'portion' ? (da ? (n === 1 ? 'portion' : 'portioner') : n === 1 ? 'portion' : 'portions') : u);
/**
 * A food logged with no meal goes where the hour puts it: at an hour where most of his own food went into one meal, that
 * meal (lunch at four, for somebody who eats it then); else by the clock.
 */
export function mealAt(now: number, tz: string, records: AnyRecord[] = []): Meal {
  const hour = (at: number, zone: string) => { const w = wallClock(at, zone); return w.h + w.min / 60; };
  const h = Math.floor(hour(now, tz)), at = hour(now, tz);
  const near = records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && MEALS.includes(r.meal as Meal) && r.at < now && now - r.at < 90 * 86_400_000 &&
    (r.day === undefined || r.day === dayKeyAt(r.at, r.tz, 5)) && Math.abs(((hour(r.at, r.tz) - at + 36) % 24) - 12) <= 1);
  // days, not foods: one big lunch is one habit
  const days = new Map<Meal, Set<string>>();
  for (const r of near) days.set(r.meal as Meal, (days.get(r.meal as Meal) ?? new Set()).add(r.day ?? dayKeyAt(r.at, r.tz, 5)));
  const total = [...days.values()].reduce((n, d) => n + d.size, 0), top = [...days].sort((a, b) => b[1].size - a[1].size)[0];
  const dayStart = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.dayStartHour ?? 0, clock = defaultMeal(now, tz, dayStart) as Meal;
  // breakfast at dinner time is him catching up on the log, not a habit
  const apart = top && Math.abs(['breakfast', 'lunch', 'dinner'].indexOf(top[0]) - ['breakfast', 'lunch', 'dinner'].indexOf(clock)) === 2;
  // nor is a breakfast in the night: the day it would land in is over
  if (top?.[0] === 'breakfast' && isNight(h, dayStart)) return clock;
  return top && !(apart && top[0] !== 'snack' && clock !== 'snack') && top[1].size >= 4 && top[1].size >= total * 0.6 ? top[0] : clock;
}

/** Is the change really there now? Read back, never assumed. */
function verify(c: Extract<Checked, { ok: true }>, e: Engine): boolean {
  const p = c.proposal;
  if (isOwnLog(p)) return c.ops.every((x) => {
    const made = e.get(x.op === 'create' ? x.record.id as string : x.op === 'put' ? x.record.id : x.id) as unknown as (Record<string, unknown> & { deleted?: boolean }) | undefined;
    return !!made && !!made.deleted === (x.op === 'delete') && (x.op !== 'update' || Object.entries(x.set).every(([k, v]) => deepEqual(made[k] ?? null, v ?? null)));
  });
  const op = c.ops[0];
  const id = op.op === 'create' ? (op.record as { id: string }).id : op.op === 'put' ? op.record.id : op.id;
  const r = e.get(id) as (AnyRecord & Record<string, unknown>) | undefined;
  switch (p.name) {
    case 'set_target': return !!r && !r.deleted && (r as unknown as Settings).targets?.[p.key] === p.value;
    case 'remember': {
      if (r?.kind !== 'memory' || r.deleted || r.text !== p.text || r.validUntil !== p.until || r.topic !== p.topic || (p.from && r.validFrom !== p.from)) return false;
      const old = c.ops[1];
      return !(old?.op === 'update' && old.set.validUntil) || e.get<'memory'>(old.id)?.validUntil === old.set.validUntil;
    }
    case 'forget': return !!r && !!r.deleted;
    case 'undo_set_log': case 'change_plan':
    case 'undo_last': return false; // verified using the Undo receipt in apply
    case 'move_planned': return c.ops.every((x) => { const r = x.op === 'update' ? e.get(x.id) as unknown as Record<string, unknown> : undefined; return !!r && x.op === 'update' && Object.entries(x.set).every(([k, v]) => deepEqual(r[k] ?? null, v ?? null)); });
    case 'log_foods':
    case 'log_activity': return c.ops.every((x) => { const made = x.op === 'create' && e.get(x.record.id as string); return !!made && !made.deleted; });
    // a one-day version of a routine starts under the routine it was made from
    case 'start_workout': return c.ops.some((x) => { const made = x.op === 'create' ? e.get(x.record.id as string) : undefined; return made?.kind === 'session' && !made.deleted && made.state === 'active' && x.op === 'create' && made.routineId === (x.record as { routineId?: string }).routineId; });
    case 'log_set': {
      const set = e.get<'set'>(p.setId);
      return !!set && !set.deleted && set.done?.kg === p.kg && set.done?.reps === p.reps && !set.skipped;
    }
    case 'shorten_workout': return !!c.workoutScope?.trimIds.length && c.workoutScope.trimIds.every((id) => {
      const set = e.get<'set'>(id);
      return set?.kind === 'set' && !set.deleted && set.sessionId === p.sessionId && !!set.trimmed;
    });
    case 'check_in': return r?.kind === 'coachItem' && !r.deleted && r.stage === 'accepted' && r.checkIn?.after === p.after && r.text === p.question;
    case 'quiet_check_ins': return r?.kind === 'coachItem' && !r.deleted && r.quietTopic === p.topic;
    case 'close_check_in': return r?.kind === 'coachItem' && r.stage === 'dismissed';
    case 'log_water': return !!r && !r.deleted && r.ml === p.ml && r.day === p.day;
    case 'log_weight': return !!r && !r.deleted && r.kg === p.kg && r.day === p.day;
    case 'move_session': {
      return r?.kind === 'plan' && !r.deleted && op.op === 'update' &&
        deepEqual(r.overrides, op.set.overrides) && deepEqual(r.cleared, op.set.cleared);
    }
    case 'skip_sessions': { const plan = r as unknown as Plan | undefined; const set = op.op === 'update' ? (op.set as Partial<Plan>).cleared ?? [] : []; const off = op.op === 'update' ? (op.set as Partial<Plan>).sportOff ?? [] : [];
      return !!plan && !plan.deleted && set.every((d) => !routineOn(plan, d)) && off.every((x) => plan.sportOff?.some((y) => deepEqual(x, y))); }
    case 'log_food': if (op.op === 'update') return r?.kind === 'food' && !r.deleted && r.day === p.day && r.meal === p.meal;
      return r?.kind === 'food' && !r.deleted && r.day === p.day && r.name === p.food && r.portion.amount === p.amount &&
      r.portion.unit === p.unit && r.nutrients.kcal === p.kcal && r.nutrients.protein === p.protein;
    case 'fix_log': return !!r && !r.deleted && op.op === 'update' && Object.entries(op.set).every(([k, v]) => deepEqual(r[k] ?? null, v ?? null));
    case 'fix_food': return !!r && !r.deleted && op.op === 'update' && deepEqual((r as unknown as FoodLog).portion, (op.set as Partial<FoodLog>).portion);
  }
}

/**
 * Verify the original action and its current records in the database, including writes from another tab.
 */
export async function savedReceipt(e: Engine, actionId: string): Promise<{ did: Did } | { failed: string } | null> {
  const stored = await e.storedChange(actionId);
  if (!stored) return null;
  const a = stored.action;
  if (a.undoneBy) return { failed: 'this change was undone' };
  // every field the action wrote must still hold its value: a target changed again since is superseded, not done (Codex, PR #73)
  const there = a.changes.every((ch, index) => {
    const r = stored.records[index] as Record<string, unknown> | undefined;
    if (!ch.before && ch.kind === 'settings' && a.type === 'coach.set_target') {
      return !!r && !r.deleted && Object.entries(ch.after.targets as Record<string, number>).every(([key, value]) => (r.targets as Record<string, number>)[key] === value);
    }
    return !!r && !!r.deleted === !!ch.after.deleted && Object.entries(ch.after).every(([k, v]) => {
      const keys = changedKeys(ch, k), now = (r[k] ?? {}) as Record<string, unknown>;
      return keys ? keys.every((key) => deepEqual(now[key], (v as Record<string, unknown>)[key])) : deepEqual(r[k] ?? null, v ?? null);
    });
  });
  const foodId = a.type === 'coach.log_food' ? a.changes.find(ch => ch.kind === 'food')?.id : undefined;
  // an event or an alarm is there when the phone has it; else the change is taken back and this says why
  const why = there && a.changes.some((c) => c.kind === 'onPhone') ? await settled(e, actionId) : undefined;
  return why ? { failed: notDone(why) } : there ? { did: { actionId, label: a.label, undo: true, ...(foodId ? { foodId } : {}) } } : { failed: 'this change was replaced by a later one' };
}

/**
 * Steps 3 and 4: apply through the action log, then verify. Returns a `Did` only when the change is really there.
 * `actionId` is made once per proposal by the caller, so a retry can never apply it twice.
 * The proposal is checked again against the records as they are NOW: a preview applied later, or two proposals checked
 * together, can never write a stale state over a newer change (Codex, PR #73).
 */
export async function apply(e: Engine, c: Extract<Checked, { ok: true }>, actionId: string, o: { now: number; tz: string; lang?: 'en' | 'da'; source?: Source }, offer?: { targetScope?: TargetScope; planScope?: PlanScope; foodRev?: number; memoryRev?: number; workoutScope?: WorkoutScope; checkInPermission?: string }): Promise<{ did: Did } | { failed: string }> {
  const before = await savedReceipt(e, actionId);
  if (before) return before;
  const workoutDeadline = (offer ?? c).workoutScope?.deadlineAt;
  if (c.proposal.name === 'shorten_workout' && !Number.isFinite(workoutDeadline)) return { failed: 'please request a fresh time estimate' };
  if (offer && (c.proposal.name === 'log_food' || c.proposal.name === 'log_water' || c.proposal.name === 'log_weight')) {
    const original = (offer as { proposal?: Proposal }).proposal ?? c.proposal;
    if (!('day' in original) || !isDayKey(original.day) || original.day !== c.proposal.day) return { failed: 'the log date is unclear' };
  }
  const fresh = check(c.proposal, c.mode, { records: e.allRecords(), ...o, workoutDeadline });
  if (!fresh.ok) return { failed: fresh.reason };
  if (fresh.proposal.name === 'undo_set_log') {
    const p = fresh.proposal, target = await e.storedChange(p.actionId);
    if (target?.action.type !== 'coach.log_set' || target.action.undoneBy || target.action.changes.length !== 1 ||
        target.action.changes[0].id !== p.setId) return { failed: 'that set has changed' };
    const undone = await e.undo(p.actionId, { id: actionId, source: o.source ?? 'coach' });
    if (undone.status !== 'saved' && undone.status !== 'duplicate') return { failed: 'that set has changed' };
    return (await savedReceipt(e, actionId)) ?? { failed: 'the change is not there after saving' };
  }
  if (fresh.proposal.name === 'undo_last') {
    const back = (await e.storedChange(fresh.proposal.actionId))?.action.changes;
    if (back?.length && back.every((x) => x.kind === 'onPhone' && x.after.what === 'alarm')) return { failed: notDone('clock') };
    const undone = await e.undo(fresh.proposal.actionId, { id: actionId, source: o.source ?? 'coach' });
    if (undone.status !== 'saved' && undone.status !== 'duplicate') return { failed: undone.status === 'conflict' ? 'it changed since' : 'it could not be undone' };
    const receipt = await savedReceipt(e, actionId);
    return receipt && 'did' in receipt ? { did: { ...receipt.did, label: fresh.label } } : receipt ?? { failed: 'the change is not there after saving' };
  }
  // An old offer without a saved scope cannot identify the original state. Reject stale edits cleanly.
  if (!deepEqual((offer ?? c).targetScope, fresh.targetScope)) return { failed: 'that target changed' };
  if (!deepEqual((offer ?? c).planScope, fresh.planScope)) return { failed: 'the scheduled sessions changed' };
  if ((offer ?? c).foodRev !== fresh.foodRev) return { failed: 'the food entry changed' };
  if ((offer ?? c).memoryRev !== fresh.memoryRev) return { failed: 'the note changed' };
  if ((offer ?? c).checkInPermission !== fresh.checkInPermission) return { failed: 'the check-in permission changed' };
  if (!deepEqual((offer ?? c).workoutScope, fresh.workoutScope)) return { failed: 'the remaining sets changed' };
  const res = await e.commit({ id: actionId, type: `coach.${fresh.proposal.name}`, label: fresh.label, source: o.source ?? 'coach', ops: fresh.ops });
  // a retry racing the first try: the action that was really written is the one to verify, not this new plan (Codex, PR #73)
  if (res.status === 'duplicate') return (await savedReceipt(e, actionId)) ?? { failed: 'saved earlier, but the change cannot be found' };
  if (res.status === 'failed' && res.error?.code === 'exists' && fresh.proposal.name === 'set_target' && fresh.ops[0].op === 'create') {
    // Another tab created the initial profile first. Reuse it only if our target was never written.
    await e.reload();
    const settings = e.all('settings')[0];
    if (settings && settings.targets[fresh.proposal.key] === undefined) {
      const retry = check(fresh.proposal, c.mode, { records: e.allRecords(), ...o });
      if (retry.ok && retry.ops[0].op === 'update') return apply(e, retry, actionId, o, offer);
    }
  }
  if (res.status !== 'saved') return { failed: res.error?.message ?? res.status };
  if (fresh.proposal.name === 'log_set' || fresh.proposal.name === 'change_plan') return (await savedReceipt(e, actionId)) ?? { failed: 'the change is not there after saving' };
  if (!verify(fresh, e)) return { failed: 'the change is not there after saving' };
  const foodId = fresh.proposal.name === 'log_food' ? res.action?.changes.find(ch => ch.kind === 'food')?.id : undefined;
  return { did: { actionId, label: fresh.label, undo: true, ...(foodId ? { foodId } : {}) } };
}

/** The "Did in the app" lines, written by code from verified results only. */
export function didLines(dids: Did[], lang: 'en' | 'da' = 'en'): string {
  if (!dids.length) return '';
  return `${lang === 'da' ? 'Gjort i appen' : 'Did in the app'}: ${dids.map((d) => d.label).join('; ')} · ${lang === 'da' ? 'Fortryd' : 'Undo'}`;
}
