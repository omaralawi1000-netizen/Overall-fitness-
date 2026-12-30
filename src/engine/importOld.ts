/**
 * Import from old Aven: one way, read only (DATA-MODEL.md §8).
 *
 * Sources: old Aven's backup file (`{ app: 'aven', v, data }`), or the one-tap copy, which READS old Aven's saved data on
 * the same site (`aven.v1`, `aven.v1.active`). Nothing is ever written to an `aven…` key or database.
 *
 * A dry run reports what would come over, what is skipped and why. Ids come from the old ids (`old:<kind>:<id>`), so
 * importing again never duplicates. A later import brings the phone up to date: what old Aven changed or deleted since
 * the last one comes in, what the person changed here stays (mergeOld.ts), and one deleted here stays deleted. The import
 * is ONE action, so one Undo takes it all back.
 *
 * Old Aven's data is read defensively, like its own `normaliseData`: a damaged item is skipped and counted, never guessed.
 */
import { asEngineError, type Engine, type Result } from './engine';
import { SCHEMA, type Activity, type ActivityType, type AnyRecord, type Bodyweight, type CustomExercise, type DayNote, type FoodDataSource, type FoodItem, type FoodLog, type FoodPart, type HealthDay, type Kind, type MemoryCard,
  type MemoryTopic, type Measurement, type Nutrients, type Plan, type Routine, type Session, type Settings, type Slot, type Water, type WorkSet, type Equipment, type LogType, type Action } from './model';
import { checkRecord, uses, type Op } from './plan';
import { addDays, dayKeyAt, isDayKey, wallClock } from './time';
import { deepEqual, newId } from './util';
import { summarise, countKinds, keepGone } from './backup';
import { capped, nameList, nameRecord, partList, wayList } from './import-words';
import { ACT, activityKey, asOldSaid, blankPlan, comparedTo, dayName, deletedBy, knownFrom, madeWay, mergeOld, newestIn, noted, onlyTalk, planned, sameContent, settingsApart, settingsLog, sportOf, weekFor, type Fields, type MergeContext, type SavedAt } from './mergeOld';
import { dayMoves } from './settings';
import { waterGoalMl } from './units';
import { exerciseInfo } from './training';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface Skipped { what: string; count: number; why: string }
export interface Mapped {
  records: AnyRecord[];
  skipped: Skipped[];
  /** when this data was saved in old Aven: the file's date, else some time from the newest thing in it to now */
  saved: SavedAt;
  /**
   * What a record that isn't in the data means. `whole`: the id prefixes whose lists are complete, so one that is gone was
   * deleted there. `seen`: ids that are in the data but don't come over (damaged, a workout still running). `unsure`:
   * workouts whose exercises or sets can't all be read. `doubt`: records that could only be read in part: they come in as
   * far as they go, but change nothing that is here.
   */
  whole: string[];
  seen: Set<string>;
  unsure: Set<string>;
  doubt: Set<string>;
  /** Health Connect ids of workouts the person deleted there: the watch must not bring them back (src/health/watch.ts) */
  watchGone?: string[];
}
export interface Report {
  /** what old Aven's data held that comes over, by kind */
  found: Partial<Record<AnyRecord['kind'], number>>;
  summary: string;
  /** will be written: new to Aven 2, or imported before and taken back with Undo */
  toAdd: number;
  /** here already, and changed in old Aven since the last import */
  toUpdate: number;
  /** deleted in old Aven since the last import, and not touched here */
  toRemove: number;
  /** all of those: 0 means there is nothing to import */
  writes: number;
  /** already here and left as it is */
  already: number;
  /** imported before and deleted here since: stays deleted */
  deletedHere: number;
  /** in plain words: what is new, what changed, what goes, and what of theirs was kept */
  said: string[];
  skipped: Skipped[];
  /** everything from old Aven: the caller passes the report back to `runImport`, whose write decides again */
  mapped: Mapped;
  /** the person asked for this import, so what an Undo took back comes in again (see dryRun) */
  revive: boolean;
}

/**
 * Reads old Aven's values one at a time. `odd()`: was something there that isn't what it should be (or missing where old
 * Aven always has it) since it was last asked? So a record read in part is known as one.
 */
function reader() {
  let found = false;
  const note = (bad: boolean) => { if (bad) found = true; };
  const fits = (x: unknown, ok: boolean) => { note(!ok && x !== undefined && x !== null); return ok; };
  return {
    odd: () => { const was = found; found = false; return was; },
    num: (x: unknown): x is number => fits(x, typeof x === 'number' && Number.isFinite(x)),
    str: (x: unknown): x is string => fits(x, typeof x === 'string') && x !== '',
    dayKey: (x: unknown): x is string => fits(x, x === '' || isDayKey(x)) && x !== '',
    obj: (x: unknown): Any => (fits(x, typeof x === 'object' && !Array.isArray(x)) && x ? x : {}),
    arr: (x: unknown): Any[] => (fits(x, Array.isArray(x)) ? (x as Any[]) : []),
    /** always there in old Aven */
    must: <T>(x: T): T => { note(x === undefined || x === null); return x; },
    /** the ones that can be read */
    readable: (l: Any[], ok: (x: Any) => boolean): Any[] => { const good = l.filter(ok); note(good.length < l.length); return good; },
  };
}
const list = (x: unknown): Any[] => (Array.isArray(x) ? x : []);

/** Old Aven's backup file text → its data, or why not. */
export function readOldBackup(text: string): { ok: true; data: Any; photos: number; chat: number; asOf?: number } | { ok: false; detail: string } {
  let j: Any;
  try { j = JSON.parse(text); } catch { return { ok: false, detail: 'The file is damaged, or only part of it came along. Try another backup, or save this one again.' }; }
  if (j?.app === 'a2-backup') return { ok: false, detail: 'This is an Aven 2 backup. Use "Restore" instead.' };
  if (j?.app !== 'aven' || !j.data || typeof j.data !== 'object') return { ok: false, detail: 'This is not an old Aven backup.' };
  if (typeof j.v !== 'number' || j.v > 1) return { ok: false, detail: `This old Aven backup has a format Aven 2 doesn't know yet (v${j.v}).` };
  const asOf = typeof j.exportedAt === 'string' ? Date.parse(j.exportedAt) : NaN;
  return { ok: true, data: j.data, ...(asOf > 0 ? { asOf } : {}), photos: j.photos && typeof j.photos === 'object' ? Object.keys(j.photos).length : 0, chat: Array.isArray(j.chat) ? j.chat.length : 0 };
}

/** The one-tap copy: old Aven's saved data on this site, read only. Null when there is none. */
export function readOldLocal(ls: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Any | null {
  try {
    const raw = ls?.getItem('aven.v1');
    if (!raw) return null;
    const data = JSON.parse(raw);
    // a workout saved more recently than the full copy lives in its own key (old store.ts)
    const act = ls?.getItem('aven.v1.active');
    if (act) { try { const a = JSON.parse(act); if (a && 'active' in a) data.active = a.active; } catch { /* the full copy's stands */ } }
    return data;
  } catch { return null; }
}

const TOPIC: Record<string, MemoryTopic> = { goal: 'goal', preference: 'preference', health: 'health', schedule: 'about', gear: 'about', food: 'preference', other: 'about' };
const SRC: Record<string, FoodDataSource> = { reference: 'reference', off: 'off', usda: 'reference', custom: 'custom', recipe: 'recipe', quick: 'quick' };
const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'sodium'] as const;

/**
 * Old Aven's data → Aven 2 records, plus what was skipped and why. Pure: `now` and `tz` are given (the time zone is the
 * phone's at import time; old Aven didn't store one). `asOf`: when the data was saved, if known. `local`: it is old Aven's
 * own data on this phone, read just now.
 */
export function mapOld(data: Any, o: { now: number; tz: string; asOf?: number; local?: boolean; photos?: number; chat?: number }): Mapped {
  const { odd, num, str, dayKey, obj, arr, must, readable } = reader();
  const out: AnyRecord[] = [];
  const skipped: Skipped[] = [];
  const skip = (what: string, count: number, why: string) => { if (count > 0) skipped.push({ what, count, why }); };
  const damaged = new Map<string, number>();
  const bad = (what: string) => { odd(); damaged.set(what, (damaged.get(what) ?? 0) + 1); };
  const env = (id: string, at: number, day: string | undefined) => ({ id, v: SCHEMA, at, tz: o.tz, ...(day ? { day } : {}), source: 'import' as const, createdAt: at, updatedAt: at, rev: 1 });
  /** a day's noon, for old records that only had a day */
  const noon = (day: string) => {
    const want = Date.parse(`${day}T12:00:00Z`);
    let t = want;
    for (let i = 0; i < 2; i++) { // twice, in case the zone's offset differs at the corrected time
      const w = wallClock(t, o.tz);
      t -= Date.UTC(w.y, w.m - 1, w.d, w.h, w.min) - want;
    }
    return t;
  };
  // an id twice in one file (only a hand-edited or damaged file: old Aven makes every id unique) keeps the first and says
  // so, so the preview and the write count the same (Codex, 3 Dec)
  const ids = new Set<string>(), twice = new Map<string, number>();
  const unsure = new Set<string>(), doubt = new Set<string>();
  /** each one of a list, with nothing left over from the one before */
  const each = function* (x: unknown) { for (const y of list(x)) { odd(); yield y; } };
  const push = (r: AnyRecord, what: string) => {
    if (odd()) doubt.add(r.id);
    if (checkRecord(r)) { bad(what); if (r.kind === 'slot' || r.kind === 'set') unsure.add(r.sessionId); }
    else if (ids.has(r.id)) { twice.set(what, (twice.get(what) ?? 0) + 1); if (r.kind === 'session') unsure.add(r.id); }
    else { ids.add(r.id); out.push(r); }
  };

  // custom exercises: their ids change (old:exercise:…), so routines and workouts are pointed at the new ids
  const customIds = new Map<string, string>();
  for (const x of each(data.exercises)) {
    if (!str(x?.id) || !str(x?.name)) { bad('custom exercises'); continue; }
    const id = `old:exercise:${x.id}`;
    customIds.set(x.id, id);
    const equipment = arr(x.equipment).filter(str) as Equipment[];
    push({ ...env(id, o.now, undefined), kind: 'exercise', name: x.name, ...(str(x.nameDa) ? { nameDa: x.nameDa } : {}), family: id, variant: { equipment: equipment[0] ?? 'other' },
      muscles: arr(x.muscles).filter(str), equipment, logType: (str(x.logType) ? x.logType : 'weightReps') as LogType, ...(Array.isArray(x.aka) ? { aka: x.aka.filter(str) } : {}) } as CustomExercise, 'custom exercises');
  }
  const exId = (id: string) => customIds.get(id) ?? id;

  // workouts
  let running = 0;
  if (data.active && typeof data.active === 'object') { running++; unsure.add(`old:session:${data.active.id}`); }
  for (const s of each(data.sessions)) {
    if (!str(s?.id) || !num(s.startedAt) || !dayKey(s.date)) { bad('workouts'); if (str(s?.id)) unsure.add(`old:session:${s.id}`); continue; }
    const sid = `old:session:${s.id}`;
    if (s.status !== 'done') { running++; unsure.add(sid); continue; }
    if (!Array.isArray(s.exercises)) unsure.add(sid);
    const ended = num(s.endedAt) ? s.endedAt : s.startedAt;
    push({ ...env(sid, s.startedAt, s.date), kind: 'session', name: str(s.name) ? s.name : 'Workout', state: 'finished',
      events: [{ type: 'start', at: s.startedAt }, { type: 'finish', at: ended }], startedAt: s.startedAt, endedAt: ended, pausedMs: num(s.pausedMs) ? s.pausedMs : 0,
      ...(str(s.routineId) ? { routineId: `old:routine:${s.routineId}` } : {}), ...(dayKey(s.plannedDate) ? { plannedDay: s.plannedDate } : {}), ...(str(s.note) ? { note: s.note } : {}) } as Session, 'workouts');
    // Old Aven makes every id unique (uid: time, counter, random), so this only matters for a hand-edited file. If two
    // exercises in it share set ids, the first keeps the plain id (so an earlier import still matches and nothing
    // doubles) and a repeat gets its exercise in the id too, instead of overwriting the first (found by Codex, 3 Dec).
    // Reordering such a file between two imports can still double those sets; not worth matching stored ids for.
    const seen = new Set<string>();
    const unique = (plain: string, longer: string) => { const twin = seen.has(plain), id = twin ? longer : plain; if (twin) unsure.add(sid); seen.add(id); return id; };
    list(s.exercises).forEach((x: Any, i: number) => {
      odd();
      if (!str(x?.id) || !str(x.exerciseId)) { bad('workout exercises'); unsure.add(sid); return; }
      const slotId = unique(`old:slot:${s.id}:${x.id}`, `old:slot:${s.id}:${x.id}:${i}`);
      push({ ...env(slotId, s.startedAt, s.date), kind: 'slot', sessionId: sid, exerciseId: exId(x.exerciseId), order: i,
        ...(str(x.note) ? { note: x.note } : {}), ...(num(x.restSec) ? { restSec: x.restSec } : {}), ...(str(x.supersetGroup) ? { supersetGroup: x.supersetGroup } : {}) } as Slot, 'workout exercises');
      if (!Array.isArray(x.sets)) unsure.add(sid);
      list(x.sets).forEach((t: Any, j: number) => {
        odd();
        if (!str(t?.id)) { bad('sets'); unsure.add(sid); return; }
        const vals = { ...(num(t.weightKg) ? { kg: t.weightKg } : {}), ...(num(t.reps) ? { reps: t.reps } : {}), ...(num(t.durationSec) ? { durationSec: t.durationSec } : {}), ...(num(t.distanceM) ? { distanceM: t.distanceM } : {}) };
        const target = t.target && typeof t.target === 'object' ? { ...(num(t.target.repMin) ? { repMin: t.target.repMin } : {}), ...(num(t.target.repMax) ? { repMax: t.target.repMax } : {}), ...(num(t.target.weightKg) ? { kg: t.target.weightKg } : {}) } : undefined;
        // a ticked set is what was done; an unticked one only ever held the plan's numbers (nothing is invented as done)
        const planned = target && Object.keys(target).length ? target : !t.done && Object.keys(vals).length ? vals : undefined;
        const done = t.done ? { ...vals, ...(num(t.rpe) ? { rpe: t.rpe } : {}), ...(num(t.rir) ? { rir: t.rir } : {}), at: num(t.completedAt) ? t.completedAt : ended } : undefined;
        push({ ...env(unique(`old:set:${s.id}:${t.id}`, `old:set:${s.id}:${slotId.slice(`old:slot:${s.id}:`.length)}:${t.id}`), done?.at ?? s.startedAt, s.date), kind: 'set', sessionId: sid, slotId, order: j, type: t.type === 'warmup' ? 'warmup' : 'working',
          ...(planned ? { planned } : {}), ...(done ? { done } : {}) } as WorkSet, 'sets');
      });
    });
  }
  skip('workout still running in old Aven', running, 'Finish or discard it in old Aven first, then import again (it will be added then, nothing else doubles).');

  // your own foods, recipes and saved meals: one 'foodItem' each; logged foods that came from one point at it
  const itemIds = new Map<string, string>();
  const per100Of = (x: Any): Nutrients => { const n: Nutrients = {}; for (const k of NUTRIENTS) if (num(x?.[k])) n[k] = x[k]; return n; };
  /** a saved meal item or a recipe ingredient (old snap + qty) → a part, with its numbers for that amount */
  const part = (snap: Any, qty: Any, base: unknown, given: unknown): FoodPart | null => {
    if (!snap || !str(snap.name) || !qty || !num(qty.amount) || qty.amount <= 0) return null;
    const p = qty.unit === 'portion' ? arr(snap.portions).find((x: Any) => x?.id === qty.portionId) : undefined;
    const amount = num(base) ? base : qty.unit === snap.basis ? qty.amount : p && num(p.amount) ? qty.amount * p.amount : undefined;
    const per = per100Of(snap.per100);
    const nutrients: Nutrients = given && typeof given === 'object' ? per100Of(given) : {};
    if (!(given && typeof given === 'object') && amount !== undefined) for (const k of NUTRIENTS) if (per[k] !== undefined) nutrients[k] = Math.round(per[k]! * amount / 100 * 10) / 10;
    if (!Object.keys(nutrients).length) return null;
    const portion = qty.unit === 'g' || qty.unit === 'ml' ? { amount: qty.amount, unit: qty.unit } : { amount: qty.amount, unit: 'portion' as const, ...(str(p?.label) ? { label: p.label } : {}) };
    const sizeKey = snap.basis === 'ml' ? 'ml' : 'grams';
    return { name: snap.name, ...(str(snap.foodId) ? { foodRef: itemIds.get(snap.foodId) ?? `old:${snap.foodId}` } : {}), dataSource: SRC[snap.source] ?? 'custom',
      ...(str(snap.brand) ? { brand: snap.brand } : {}), portion, ...(amount !== undefined ? { [sizeKey]: amount } : {}),
      ...(p && p.verified === false ? { estimated: true } : {}), nutrients };
  };
  const ownFoods = list(data.foods).filter((x: Any) => x?.source !== 'recipe'); // a recipe's food comes from the recipe itself
  for (const x of ownFoods) if (str(x?.id)) itemIds.set(x.id, `old:foodItem:${x.id}`);
  for (const r of each(data.recipes)) if (str(r?.id)) itemIds.set(`recipe:${r.id}`, `old:foodItem:recipe:${r.id}`);
  for (const x of each(ownFoods)) {
    const per100 = per100Of(x?.per100);
    if (!str(x?.id) || !str(x.name) || per100.kcal === undefined) { bad('own foods'); continue; }
    const at = num(x.createdAt) ? x.createdAt : o.now;
    const words = [...(str(x.nameDa) ? [x.name] : []), ...arr(x.aliases).filter(str)];
    const portions = arr(x.portions).filter((p: Any) => str(p?.label) && num(p.amount) && p.amount > 0).map((p: Any) => ({ label: p.label, amount: p.amount }));
    push({ ...env(itemIds.get(x.id)!, at, undefined), updatedAt: num(x.updatedAt) ? x.updatedAt : at, kind: 'foodItem', type: 'own', name: str(x.nameDa) ? x.nameDa : x.name,
      basis: x.basis === 'ml' ? 'ml' : 'g', per100, ...(num(x.density) && x.density > 0 ? { density: x.density } : {}), ...(portions.length ? { portions } : {}),
      ...(str(x.brand) ? { brand: x.brand } : {}), ...(str(x.barcode) ? { barcode: x.barcode } : {}), ...(words.length ? { words } : {}), ...(str(x.note) ? { note: x.note } : {}) } as FoodItem, 'own foods');
  }
  for (const r of each(data.recipes)) {
    const parts = arr(r?.ingredients).map((i: Any) => part(i?.snap, i?.qty, i?.base, undefined));
    if (!str(r?.id) || !str(r.name) || !parts.length || parts.some((p) => !p)) { bad('recipes'); continue; }
    const at = num(r.createdAt) ? r.createdAt : o.now;
    push({ ...env(itemIds.get(`recipe:${r.id}`)!, at, undefined), updatedAt: num(r.updatedAt) ? r.updatedAt : at, kind: 'foodItem', type: 'recipe', name: r.name, parts: parts as FoodPart[],
      servings: num(r.servings) && r.servings > 0 ? r.servings : 1, ...(num(r.totalWeightG) && r.totalWeightG > 0 ? { cookedGrams: r.totalWeightG } : {}) } as FoodItem, 'recipes');
  }
  for (const m of each(data.savedMeals)) {
    const parts = arr(m?.items).map((i: Any) => part(i?.snap, i?.qty, undefined, i?.nutrients));
    if (!str(m?.id) || !str(m.name) || !parts.length || parts.some((p) => !p)) { bad('saved meals'); continue; }
    const at = num(m.createdAt) ? m.createdAt : o.now;
    push({ ...env(`old:foodItem:meal:${m.id}`, at, undefined), kind: 'foodItem', type: 'meal', name: m.name, parts: parts as FoodPart[] } as FoodItem, 'saved meals');
  }

  // food. A meal of his own goes by its name (day.ts `mealName`): the id old Aven gave it says nothing here
  const meals = new Map(['breakfast', 'lunch', 'dinner', 'snacks'].map((m) => [m, m]));
  for (const m of list(data.settings?.meals)) if (str(m?.id) && str(m.name) && !meals.has(m.id)) meals.set(m.id, m.name.trim());
  for (const f of each(data.entries)) {
    const snap = f?.snap, qty = f?.qty;
    if (!str(f?.id) || !dayKey(f.date) || !num(f.at) || !snap || !str(snap.name) || !qty || !num(qty.amount)) { bad('food'); continue; }
    const nutrients: Nutrients = {};
    for (const k of NUTRIENTS) if (num(f.nutrients?.[k])) nutrients[k] = f.nutrients[k];
    const portion = qty.unit === 'g' || qty.unit === 'ml' ? { amount: qty.amount, unit: qty.unit }
      : { amount: qty.amount, unit: 'portion' as const, ...(str(arr(snap.portions).find((p: Any) => p?.id === qty.portionId)?.label) ? { label: arr(snap.portions).find((p: Any) => p?.id === qty.portionId).label } : {}) };
    const basisAmount = num(f.base) ? (snap.basis === 'ml' ? { ml: f.base } : { grams: f.base }) : {};
    push({ ...env(`old:food:${f.id}`, f.at, f.date), kind: 'food', name: snap.name, meal: (str(f.mealId) && meals.get(f.mealId)) || 'snacks', ...(str(snap.foodId) ? { foodRef: itemIds.get(snap.foodId) ?? `old:${snap.foodId}` } : {}),
      dataSource: f.quick ? 'quick' : SRC[snap.source] ?? 'custom', portion, ...basisAmount, ...(['raw', 'cooked', 'dry'].includes(snap.state) ? { state: snap.state } : {}),
      estimated: !!f.estimated, nutrients, ...(str(snap.brand) ? { brand: snap.brand } : {}), ...(str(f.note) ? { note: f.note } : {}) } as FoodLog, 'food');
    if (nutrients.kcal === undefined) doubt.add(`old:food:${f.id}`); // lost its numbers there: never a reason to empty them here
  }

  for (const w of each(data.water)) {
    if (!str(w?.id) || !dayKey(w.date) || !num(w.ml) || !num(w.at)) { bad('water'); continue; }
    push({ ...env(`old:water:${w.id}`, w.at, w.date), kind: 'water', ml: w.ml } as Water, 'water');
  }
  for (const w of each(data.weights)) {
    if (!str(w?.id) || !dayKey(w.date) || !num(w.kg) || !num(w.at)) { bad('weigh-ins'); continue; }
    push({ ...env(`old:bodyweight:${w.id}`, w.at, w.date), kind: 'bodyweight', kg: w.kg } as Bodyweight, 'weigh-ins');
  }
  let noTime = 0;
  for (const m of each(data.measurements)) {
    if (!str(m?.id) || !dayKey(m.date) || !num(m.cm) || !str(m.kind)) { bad('measurements'); continue; }
    noTime++;
    push({ ...env(`old:measurement:${m.id}`, noon(m.date), m.date), kind: 'measurement', part: m.kind, cm: m.cm } as Measurement, 'measurements');
  }
  for (const a of each(data.activities)) {
    if (!str(a?.id) || !dayKey(a.date) || !num(a.durationSec) || !num(a.at)) { bad('activities'); continue; }
    const type = ACT[a.kind] ?? 'other';
    push({ ...env(`old:activity:${a.id}`, a.at, a.date), kind: 'activity', type, durationSec: a.durationSec,
      ...(num(a.startAt) ? { startAt: a.startAt } : {}), ...(num(a.distanceM) ? { distanceM: a.distanceM } : {}), ...(num(a.rounds) ? { rounds: a.rounds } : {}),
      ...([1, 2, 3].includes(a.intensity) ? { intensity: a.intensity } : {}), ...(num(a.kcal) ? { kcal: a.kcal } : {}), ...(num(a.avgHr) ? { avgHr: a.avgHr } : {}), ...(num(a.maxHr) ? { maxHr: a.maxHr } : {}),
      ...(str(a.hcId) ? { hcId: a.hcId } : {}), ...(str(a.note) ? { note: a.note } : {}), ...(str(a.name) ? { name: a.name } : type === 'other' && str(a.kind) ? { name: a.kind } : {}) } as Activity, 'activities');
  }

  // the watch: steps and the rest of each day, one health day per date
  const days = new Map<string, Record<string, number>>(), partly = new Set<string>();
  for (const s of each(data.steps)) { if (!dayKey(s?.date) || !num(s.count)) { bad('step days'); continue; } days.set(s.date, { ...days.get(s.date), steps: s.count }); }
  const HKEYS = ['activeKcal', 'totalKcal', 'distanceM', 'floors', 'restHr', 'hrv', 'spo2', 'respRate', 'vo2max', 'weightKg', 'bodyFat', 'leanKg', 'bmr', 'sleepMin', 'deepMin', 'remMin', 'lightMin', 'awakeMin', 'sleepStart', 'sleepEnd'];
  for (const h of each(data.health)) {
    if (!dayKey(h?.date)) { bad('health days'); continue; }
    const v: Record<string, number> = { ...days.get(h.date) };
    for (const k of HKEYS) if (num(h[k])) v[k] = h[k];
    days.set(h.date, v);
    if (odd()) partly.add(`health:${h.date}`);
  }
  for (const id of partly) doubt.add(id);
  for (const [day, v] of days) push({ ...env(`health:${day}`, noon(day), day), kind: 'healthDay', ...v } as HealthDay, 'health days');

  // what he wrote on a day, in old Aven's two boxes
  const box = data.settings?.language === 'da' ? ['Træning', 'Mad'] : ['Training', 'Food'];
  for (const x of each(data.notes)) {
    if (!dayKey(x?.date)) { bad('day notes'); continue; }
    const note = [x.training, x.nutrition].flatMap((t, i) => (str(t) && t.trim() ? [`${box[i]}: ${t.trim()}`] : [])).join('\n');
    if (note) push({ ...env(`old:dayNote:${x.date}`, noon(x.date), x.date), kind: 'dayNote', note } as DayNote, 'day notes');
  }

  // the Coach's memory
  for (const m of each(data.memory)) {
    if (!str(m?.id) || !str(m.text) || !num(m.at)) { bad('memory notes'); continue; }
    const g = m.goal, cardExercises = readable(arr(m.exerciseIds), str), was = readable(arr(m.was), (w) => str(w?.text) && num(w.at));
    const goal = g && typeof g === 'object' && ['weight', 'lift', 'other'].includes(g.metric) && dayKey(g.startDate) ? {
      metric: g.metric, startDate: g.startDate, ...(num(g.target) ? { target: g.target } : {}), ...(num(g.reps) ? { reps: g.reps } : {}), ...(dayKey(g.by) ? { by: g.by } : {}),
      ...(num(g.start) ? { start: g.start } : {}), ...(['done', 'dropped'].includes(g.status) ? { status: g.status } : {}), ...(dayKey(g.endedOn) ? { endedOn: g.endedOn } : {}), ...(str(g.plan) ? { plan: g.plan } : {}) } : undefined;
    push({ ...env(`old:memory:${m.id}`, m.at, dayKeyAt(m.at, o.tz)), kind: 'memory', text: m.text.trim(), topic: TOPIC[m.kind] ?? 'about', scope: 'standing',
      validFrom: dayKeyAt(m.at, o.tz), ...(dayKey(m.until) ? { validUntil: m.until } : {}), lastSeen: num(m.updatedAt) ? m.updatedAt : m.at, origin: 'said',
      ...(cardExercises.length ? { exerciseIds: cardExercises.map(exId) } : {}), ...(goal ? { goal } : {}),
      ...(was.length ? { was: was.map((w: Any) => ({ text: w.text, at: w.at })) } : {}) } as MemoryCard, 'memory notes');
  }

  // routines and the plan
  for (const r of each(data.routines)) {
    if (!str(r?.id) || !str(r.name)) { bad('routines'); continue; }
    const once = new Set<string>();
    const items = readable(arr(must(r.items)), (i) => str(i?.id) && str(i.exerciseId) && !once.has(i.id) && !!once.add(i.id)).map((i: Any) => ({ id: i.id, exerciseId: exId(i.exerciseId), warmupSets: num(i.warmupSets) ? i.warmupSets : 0,
      workingSets: num(i.workingSets) ? i.workingSets : 3, repMin: num(i.repMin) ? i.repMin : 8, repMax: num(i.repMax) ? i.repMax : 12, restSec: num(i.restSec) ? i.restSec : 120,
      ...(str(i.supersetGroup) ? { supersetGroup: i.supersetGroup } : {}), ...(str(i.note) ? { note: i.note } : {}), ...(num(i.targetDurationSec) ? { targetDurationSec: i.targetDurationSec } : {}), ...(num(i.targetDistanceM) ? { targetDistanceM: i.targetDistanceM } : {}) }));
    const at = num(r.createdAt) ? r.createdAt : o.now;
    push({ ...env(`old:routine:${r.id}`, at, undefined), updatedAt: num(r.updatedAt) ? r.updatedAt : at, kind: 'routine', name: r.name, items, ...(str(r.note) ? { note: r.note } : {}), ...(dayKey(r.oneOff) ? { oneOff: r.oneOff } : {}) } as Routine, 'routines');
  }
  const sc = data.schedule;
  if (sc && typeof sc === 'object') {
    odd();
    const rid = (x: unknown) => (str(x) ? `old:routine:${x}` : null);
    const week = obj(must(sc.weekly)), sports = obj(sc.activities), turn = obj(must(sc.rotation));
    const weekly: Record<number, string | null> = {};
    for (let d = 0; d < 7; d++) weekly[d] = rid(week[d]);
    const activities: Record<number, ActivityType[]> = {};
    for (let d = 0; d < 7; d++) { const l = arr(sports[d]).filter(str).map((k: string) => ACT[k]).filter(Boolean); if (l.length) activities[d] = l; }
    push({ ...env('plan', o.now, undefined), kind: 'plan', mode: sc.mode === 'rotation' ? 'rotation' : 'weekly', weekly,
      rotation: { order: readable(arr(must(turn.order)), str).map((x: string) => `old:routine:${x}`), pointer: num(turn.pointer) ? turn.pointer : 0, perWeek: num(turn.perWeek) ? turn.perWeek : 3 },
      overrides: readable(arr(must(sc.overrides)), (x) => dayKey(x?.date) && str(x.routineId)).map((x: Any) => ({ date: x.date, routineId: `old:routine:${x.routineId}`, ...(dayKey(x.originDate) ? { originDate: x.originDate } : {}) })),
      cleared: readable(arr(must(sc.cleared)), dayKey), activities } as Plan, 'plan');
  }

  // settings
  const st = data.settings;
  if (st && typeof st === 'object') {
    odd();
    const g = obj(must(st.goals)), units = obj(must(st.units)), b = obj(st.body);
    const targets: Settings['targets'] = {};
    for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'waterMl'] as const) if (num(g[k])) targets[k] = k === 'waterMl' ? waterGoalMl(g[k]) : g[k];
    const body = {
      ...(num(b.birthYear) ? { birthYear: b.birthYear } : {}), ...(b.sex === 'male' || b.sex === 'female' ? { sex: b.sex } : {}),
      ...(num(b.heightCm) ? { heightCm: b.heightCm } : {}), ...(num(b.goalWeightKg) ? { goalWeightKg: b.goalWeightKg } : {}),
    };
    // the calorie goals before this one: old Aven noted the day each began and what it was before
    const was = arr(data.targets).filter((x: Any) => dayKey(x?.from) && (x.prev === undefined || num(x.prev))).map((x: Any) => ({ to: addDays(x.from, -1), value: (x.prev ?? null) as number | null }))
      .sort((a, b) => (a.to < b.to ? -1 : 1));
    // the person's own weight jump per exercise
    const weightSteps = Object.fromEntries(Object.entries(obj(data.increments)).filter(([, kg]) => num(kg) && kg > 0).map(([id, kg]) => [exId(id), kg]));
    push({ ...env('settings', o.now, undefined), kind: 'settings', ...(Object.keys(weightSteps).length ? { weightSteps } : {}), ...(Object.keys(body).length ? { body } : {}), language: st.language === 'da' ? 'da' : 'en',
      dayStartHour: num(st.dayStartHour) && st.dayStartHour >= 0 && st.dayStartHour <= 6 ? st.dayStartHour : 0, weekStart: st.weekStart === 0 ? 0 : 1,
      units: { weight: units.weight === 'lb' ? 'lb' : 'kg', distance: units.distance === 'mi' ? 'mi' : 'km', length: units.length === 'in' ? 'in' : 'cm' },
      restDefaultSec: num(st.restDefaultSec) ? st.restDefaultSec : 120, targets, ...(was.length ? { targetsWas: { kcal: was } } : {}), ...(str(st.name) ? { name: st.name } : {}) } as Settings, 'settings');
  }

  // what doesn't come over yet, and why
  const n = (k: string) => list(data[k]).length;
  const keys = (k: string) => (data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]) ? Object.keys(data[k]).length : 0);
  const LATER = 'Comes with the Food phase. Importing again then adds it, without doubling anything.';
  skip('remembered dictation choices', keys('choices'), LATER);
  skip('training goal, experience, equipment and days', data.settings?.profile ? 1 : 0, 'Aven 2 has no place for them yet. They stay safe in old Aven.');
  skip('heavy-day catch-ups', n('catchUps'), 'The Coach phase decides these again from your food log.');
  skip('weekly reviews', n('reviews'), 'Comes with the Coach phase.');
  skip('favourite foods', n('favourites'), 'Aven 2 has no favourites: what you eat often comes first by itself.');
  skip('days with body water, bone or temperature', list(data.health).filter((h: Any) => ['bodyWaterKg', 'boneKg', 'bodyTemp', 'skinDelta', 'skinBase'].some((k) => num(h?.[k]))).length, 'Aven 2 has no place for those numbers. The rest of the day came over.');
  skip('watch workouts you deleted', n('hcGone'), 'When Aven 2 reads your watch it may show them again.');
  skip('progress photos', Math.max(n('photos'), o.photos ?? 0), 'Comes with the Progress phase. They stay safe in old Aven.');
  skip('Coach chat messages', o.chat ?? 0, 'Comes with the Coach phase. They stay safe in old Aven.');
  if (data.demo) skipped.push({ what: 'demo data', count: 1, why: 'Old Aven still had its demo data switched on: some workouts or foods may be made up.' });
  if (noTime) skipped.push({ what: 'measurement times', count: noTime, why: 'Old Aven kept only the day: they are set to noon (nothing skipped).' });
  for (const [what, count] of damaged) skip(`damaged ${what}`, count, 'Missing or broken fields in old Aven\'s data; left out rather than guessed.');
  for (const [what, count] of twice) skip(`repeated ${what}`, count, 'Two items in the file share one id; the first was kept.');

  skip('things that could only be read in part', doubt.size, 'What could be read comes in where it is new. Nothing that is already here changes because of them.');

  // a list that isn't there, or holds an item without an id or with the same one twice, can't say what was deleted; nor can the Coach's memory once
  // it is full, since old Aven then drops its oldest by itself
  const whole: string[] = [], seen = new Set<string>(unsure);
  for (const [k, prefix] of LISTS) {
    const l = k === 'foods' ? (Array.isArray(data.foods) ? ownFoods : undefined) : data[k];
    if (Array.isArray(l) && l.every((x: Any) => str(x?.id)) && new Set(l.map((x: Any) => x.id)).size === l.length && !(k === 'memory' && l.length >= OLD_MEMORY_MAX)) whole.push(prefix);
    for (const x of list(l)) if (str(x?.id)) seen.add(prefix + x.id);
  }
  // a phone whose clock ran ahead must not shut out every later file
  const at = Math.min(o.asOf ?? newestIn(out), o.now), saved: SavedAt = o.local ? { from: at, to: o.now, local: true } : { from: at, to: o.asOf === undefined ? o.now : at };
  const watchGone = [...list(data.hcGone)].filter(str);
  return { records: out, skipped, saved, whole, seen, unsure, doubt, ...(watchGone.length ? { watchGone } : {}) };
}
/** Old Aven's lists, and what the ids of what comes from them start with (the longer prefixes first, see `prefixOf`). */
const LISTS = [['exercises', 'old:exercise:'], ['sessions', 'old:session:'], ['routines', 'old:routine:'], ['recipes', 'old:foodItem:recipe:'], ['savedMeals', 'old:foodItem:meal:'], ['foods', 'old:foodItem:'],
  ['entries', 'old:food:'], ['water', 'old:water:'], ['weights', 'old:bodyweight:'], ['measurements', 'old:measurement:'], ['activities', 'old:activity:'], ['memory', 'old:memory:']] as const;
const prefixOf = (id: string) => LISTS.find(([, p]) => id.startsWith(p))?.[1];
/** old Aven's own limit (its memory.ts) */
const OLD_MEMORY_MAX = 60;

/**
 * The same watch activity can come back under a new old-Aven id: old Aven re-syncs Health Connect after a reset and gives
 * every activity a fresh id (Omar's 2 Nov and 3 Dec files: the same 107 activities, all with new ids). This decides which
 * incoming activity is one already here, and gives it that id so the write leaves it alone (Codex, 3 Dec, five rounds).
 * - What an activity is: one with a Health Connect id is that id (its copies in a file come in once); one without is its
 *   own old-Aven id (old Aven makes ids unique, so two such records are two activities, however alike).
 * - Sure matches: a copy's own old-Aven id here, or a record here with its Health Connect id. All the records these name
 *   are this activity (two merged databases can hold it twice).
 * - Then, by exact type, name, start and length, an activity with a Health Connect id and a record without one (or the
 *   other way round): that is how a record brought in before 3 Dec, which kept no Health Connect id, is recognised, in
 *   either file order. Two with Health Connect ids never match this way, nor two without. Each record pairs with one
 *   activity, and as many pair as can (a maximum matching), so twins never come in three times and deletes hold.
 * - Of several records that are one activity: one still here wins, then one the person deleted (it stays deleted),
 *   then one an Undo removed (a started import brings it back), then the smallest id. One record per id is returned.
 * Pure and order-free (everything is sorted), so the preview and the write (inside the write's transaction) agree.
 * A record here keeps its Health Connect id when a copy without one brings it back.
 * `claimed`: every record here that is in the file under some id. `own`: the ones it holds under their own id, the only
 * ones a later file may change (a copy under another id is matched, not trusted to be the newer version).
 * Known limits (Codex, fifth round; the owner's four files hold none of these inputs, checked in all 24 orders):
 * - A record from before 3 Dec has no Health Connect id here, and a key match is not remembered, so a later file holding a
 *   different activity at exactly its type, name, start and length can pair with it instead; across several files one
 *   record can so stand for a watch activity and hand-logged ones alike in every way, and the count depends on the order.
 * - A file giving an old-Aven id here a different Health Connect id (old Aven never reuses ids) keeps one of the two.
 * - The pairing is a largest one, not the one that brings back the fewest Undo-removed records.
 * - The pairing recurses: thousands of exact look-alikes would be slow and could run out of stack (real files have none).
 */
function sameActivities(stored: AnyRecord[], undos: ReadonlySet<string>, incoming: AnyRecord[]): { records: AnyRecord[]; claimed: Set<string>; own: Set<string> } {
  const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  const all = new Map(stored.map((r) => [r.id, r]));
  const state = (id: string) => { const d = all.get(id)?.deleted; return !d ? 0 : undos.has(d.by) ? 2 : 1; };
  const rank = (ids: string[]) => [...new Set(ids)].sort((x, y) => state(x) - state(y) || cmp(x, y));

  // each activity in the file with all its copies, in a fixed order
  const groups = new Map<string, Activity[]>();
  for (const r of incoming) if (r.kind === 'activity') { const g = r.hcId ? `hc:${r.hcId}` : `id:${r.id}`; groups.set(g, [...(groups.get(g) ?? []), r]); }
  const acts = [...groups.keys()].sort(cmp).map((k) => groups.get(k)!);
  const hasHc = (c: Activity[]) => !!c[0].hcId;

  const byHc = new Map<string, string[]>(), byKey = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, k: string, id: string) => m.set(k, [...(m.get(k) ?? []), id]);
  for (const r of stored) if (r.kind === 'activity' && r.hcId) add(byHc, r.hcId, r.id);

  const to = new Map<Activity[], string>(), claimed = new Set<string>();
  for (const c of acts) {
    const sure = rank([...c.map((a) => a.id).filter((id) => all.has(id)), ...(hasHc(c) ? byHc.get(c[0].hcId!) ?? [] : [])]);
    for (const id of sure) claimed.add(id);
    if (sure.length) to.set(c, sure[0]);
  }

  // by key, between imported records nothing claimed and the activities still open: augmenting paths (Kuhn's algorithm)
  for (const r of stored) if (r.kind === 'activity' && r.id.startsWith('old:activity:') && !claimed.has(r.id)) add(byKey, activityKey(r), r.id);
  const open = acts.filter((c) => !to.has(c));
  const fits = new Map(open.map((c) => [c, rank(c.flatMap((a) => byKey.get(activityKey(a)) ?? [])).filter((id) => !!(all.get(id) as Activity).hcId !== hasHc(c))]));
  const holder = new Map<string, Activity[]>();
  const pair = (c: Activity[], seen: Set<string>): boolean => {
    for (const id of fits.get(c)!) {
      if (seen.has(id)) continue;
      seen.add(id);
      const h = holder.get(id);
      if (!h || pair(h, seen)) { holder.set(id, c); return true; }
    }
    return false;
  };
  for (const c of open) pair(c, new Set());
  for (const [id, c] of holder) to.set(c, id);

  // the copy that is here under its own id can change it; else the one with the smallest id is written (only a new or
  // revived record is), under the matched id when there is one
  const out = new Map<string, AnyRecord>(), own = new Set<string>();
  for (const c of acts) {
    const t = to.get(c), a = c.find((x) => x.id === t) ?? [...c].sort((x, y) => cmp(x.id, y.id))[0];
    // a record here keeps its Health Connect id when a copy without one brings it back (Codex, 3 Dec, fifth round)
    const hc = !a.hcId && t ? (all.get(t) as Activity | undefined)?.hcId : undefined;
    const r = (t && t !== a.id) || hc ? { ...a, id: t ?? a.id, ...(hc ? { hcId: hc } : {}) } : a;
    if (!out.has(r.id)) out.set(r.id, r);
    // a new id for the same Health Connect activity is still that activity
    if (r.id === a.id || (a.hcId && (all.get(r.id) as Activity | undefined)?.hcId === a.hcId)) own.add(r.id);
  }
  for (const id of holder.keys()) claimed.add(id);
  return { records: [...incoming.filter((r) => r.kind !== 'activity'), ...out.values()], claimed, own };
}

/** The ids of every Undo, for telling a record an Undo removed from one the person deleted. */
const undoIds = (actions: Action[]) => new Set(actions.filter((a) => a.type === 'undo').map((a) => a.id));

/**
 * An exercise or food of his own that old Aven's data names but doesn't hold (deleted there, or that list is damaged) is
 * still the one that came over before.
 */
function relinked(r: AnyRecord, here: ReadonlyMap<string, AnyRecord>): AnyRecord {
  const ex = (id: string) => (here.has(`old:exercise:${id}`) ? `old:exercise:${id}` : id);
  const food = <T extends { foodRef?: string }>(x: T): T => { const own = x.foodRef?.replace(/^old:(?!foodItem:)/, 'old:foodItem:'); return own && own !== x.foodRef && here.has(own) ? { ...x, foodRef: own } : x; };
  switch (r.kind) {
    case 'slot': return { ...r, exerciseId: ex(r.exerciseId) };
    case 'routine': return { ...r, items: r.items.map((i) => ({ ...i, exerciseId: ex(i.exerciseId) })) };
    case 'memory': return r.exerciseIds ? { ...r, exerciseIds: r.exerciseIds.map(ex) } : r;
    case 'settings': return r.weightSteps ? { ...r, weightSteps: Object.fromEntries(Object.entries(r.weightSteps).map(([id, kg]) => [ex(id), kg])) } : r;
    case 'food': return food(r);
    case 'foodItem': return r.parts ? { ...r, parts: r.parts.map(food) } : r;
    default: return r;
  }
}

interface Decision { ops: Op[]; mark: Pick<Action, 'saved' | 'addsOnly' | 'old' | 'auto'>; /** nothing to write, but something to remember */ note: boolean; toAdd: number; toUpdate: number; toRemove: number; already: number; deletedHere: number; added: AnyRecord[]; said: string[]; summary: string; found: Report['found'] }

/** More gone from one list than this, and it is kept: a file with half a list missing looks the same as a big clean-up. */
const MANY = (n: number) => Math.max(5, n * 0.2);

/**
 * What an import does, given the database as it is: the preview shows it, and the write works it out again inside its own
 * transaction, so both say the same thing about the same data. Everything here is a decision about one of three words:
 * what old Aven said last time, what is here now, and what old Aven says now (mergeOld.ts).
 */
function decide(stored: AnyRecord[], actions: Action[], m: Mapped, o: { revive: boolean; now: number; tz: string }): Decision {
  const types = new Map(actions.map((a) => [a.id, a.type]));
  const known = knownFrom(actions, o.revive);
  const here = new Map(stored.map((r) => [r.id, r]));
  const { records: matched, claimed, own } = sameActivities(stored, undoIds(actions), m.records.map((r) => relinked(r, here)));
  // whose turn it is in the rotation was right when old Aven saved it (or at the import that first said so): week.ts
  const incoming = matched.map((r) => {
    if (r.kind !== 'plan') return r;
    const was = known.logged(r.id)?.rotation as Plan['rotation'] | undefined;
    if (!r.rotation.order.length) return r;
    const since = was && was.pointer === r.rotation.pointer && deepEqual(was.order, r.rotation.order) ? was.since : m.saved.from;
    return since === undefined ? r : { ...r, rotation: { ...r.rotation, since } };
  });
  const theirs = new Map(incoming.map((r) => [r.id, r]));
  const live = (id: string) => { const r = here.get(id); return r && !r.deleted ? r : undefined; };
  const byPerson = (id: string) => { const r = here.get(id); return !!r?.deleted && deletedBy(r, types) === 'person'; };
  const inFile = (id: string) => theirs.has(id) || m.seen.has(id) || claimed.has(id);

  // An older file than the last one, or one that may be, only adds what isn't here: it can't say what is newer. A file that lost more than half
  // of what came over before is old Aven set up from new (or another one): it adds too, and changes nothing. What it says is
  // noted, so from the next file on it is simply what old Aven said last.
  const age = comparedTo(m.saved, known.saved), older = age !== 'newer';
  const before = new Map<string, AnyRecord[]>();
  for (const r of stored) { const p = !r.deleted && prefixOf(r.id), b = p ? known.base(r) : undefined; if (p && b && !b.deleted) before.set(p, [...(before.get(p) ?? []), r]); }
  // nor can the Coach's memory say what was deleted once it has been full: what old Aven dropped then is still known here
  const wasFull = stored.filter((r) => { const b = r.id.startsWith('old:memory:') ? known.base(r) : undefined; return b && !b.deleted; }).length >= OLD_MEMORY_MAX;
  const missing = new Map([...before].filter(([p]) => m.whole.includes(p) && !(p === 'old:memory:' && wasFull)).map(([p, rs]) => [p, rs.filter((r) => !inFile(r.id))]));
  const lasting = [...before.keys()].filter((p) => p !== 'old:activity:' && p !== 'old:memory:');
  const total = (x: Map<string, AnyRecord[]>) => lasting.reduce((t, p) => t + (x.get(p)?.length ?? 0), 0);
  const reset = !older && total(missing) >= 3 && total(missing) * 2 > total(before);
  const addOnly = older || reset;

  const added: AnyRecord[] = [], updates: { r: AnyRecord; set: Fields }[] = [], removed = new Map<string, AnyRecord>();
  const old: Record<string, Fields> = {};
  const took: string[] = [], details = new Map<string, string>(), kept: string[] = [], apart: string[] = [], changed: AnyRecord[] = [], clashed: AnyRecord[] = [], stay: AnyRecord[] = [];
  let already = 0, deletedHere = 0;
  /** these say what changed in them themselves, a line each */
  const single = (r: AnyRecord) => r.kind === 'settings' || r.kind === 'plan' || r.kind === 'routine';
  /** note what old Aven says when the log wouldn't give it back (Action.old) */
  const remember = (r: AnyRecord, set: Fields = {}) => {
    // a watch day's columns come from two lists: one that isn't in this file is still what it was
    const says = r.kind === 'healthDay' ? { ...known.logged(r.id), ...r } as AnyRecord : r;
    if (!known.tells(says, set)) old[r.id] = noted(r.kind, says as unknown as Fields);
  };

  // new, or back
  const comesBack = (r: AnyRecord) => { const by = deletedBy(r, types); return by === 'import' ? !addOnly : by !== 'person' && o.revive; };
  const absent = (id: string) => { const r = here.get(id); return !r || (!!r.deleted && comesBack(r)); };
  /** a part of a workout (or of an exercise in it) that was deleted here has nowhere to go */
  const homeless = (r: AnyRecord) => (r.kind === 'slot' || r.kind === 'set') && [r.sessionId, ...(r.kind === 'set' ? [r.slotId] : [])].some((id) => here.has(id) && !live(id) && !absent(id));
  for (const r of incoming) if (absent(r.id) && !homeless(r)) added.push(r);
  const adding = new Set(added.map((r) => r.id)), back: AnyRecord[] = [];
  // an exercise of their own that they deleted here is needed again when what comes in was done with it
  const bringBack = (ids: string[]) => { for (const id of ids) { const r = theirs.get(id); if (r?.kind === 'exercise' && here.has(id) && !live(id) && !adding.has(id)) { back.push(r); added.push(r); adding.add(id); } } };
  bringBack(added.flatMap(uses));

  const names = new Map([...here, ...theirs]), talk = addOnly ? undefined : onlyTalk(stored, actions);
  const c: MergeContext = { ...(talk ? { talk: talk.settings } : {}), records: names, gone: (id) => byPerson(id) && !adding.has(id), chosen: settingsLog(actions).chosen, today: '', asOf: m.saved.from };
  // today, by the day start that counts once this is in
  const hour = (r: AnyRecord | undefined) => (r?.kind === 'settings' && !r.deleted ? r.dayStartHour : 0), mineNow = live('settings'), theirsNow = theirs.get('settings');
  const comes = mineNow && theirsNow && !addOnly && !m.doubt.has('settings') ? mergeOld(known.base(mineNow), mineNow, theirsNow, c).set.dayStartHour : undefined;
  c.today = dayKeyAt(o.now, o.tz, typeof comes === 'number' ? comes : hour(adding.has('settings') ? theirsNow : mineNow));
  const untouched = (r: AnyRecord) => { const b = known.base(r); return !!b && asOldSaid(b, r); };
  const partsHere = new Map<string, AnyRecord[]>();
  for (const r of stored) if ((r.kind === 'slot' || r.kind === 'set') && !r.deleted) partsHere.set(r.sessionId, [...(partsHere.get(r.sessionId) ?? []), r]);
  /** what may not come into a workout: another exercise over a set they did here, or a set under one they deleted, or one they corrected under another */
  const wrong = (r: AnyRecord, set: Fields) => (r.kind === 'slot' && 'exerciseId' in set && (partsHere.get(r.sessionId) ?? []).some((x) => x.kind === 'set' && x.slotId === r.id && !untouched(x)) ? 'exerciseId'
    : r.kind === 'set' && typeof set.slotId === 'string' && ((!live(set.slotId) && !adding.has(set.slotId)) || !untouched(r)) ? 'slotId' : undefined);
  const follow = new Map<string, string>();
  for (const r of incoming) {
    if (adding.has(r.id)) continue;
    const mine = live(r.id);
    if (!mine) {
      deletedHere++;
      const b = here.has(r.id) ? known.base(here.get(r.id)!) : undefined;
      if (!addOnly && b && byPerson(r.id) && !sameContent(r.kind, b, r)) { stay.push(r); remember(r); }
      continue;
    }
    if (!addOnly && mine.kind === 'activity' && r.kind === 'activity' && !own.has(r.id) && mine.source === 'import' && sportOf(mine).type !== mine.type && sportOf(mine).type === r.type) {
      updates.push({ r: mine, set: { type: r.type, name: null } }); changed.push(mine); // the same one under another id
      continue;
    }
    // the same one under a new id: known by its Health Connect id from now on, also once its times are corrected here
    if (!addOnly && mine.kind === 'activity' && r.kind === 'activity' && !own.has(r.id) && r.hcId && !mine.hcId && mine.source === 'import') updates.push({ r: mine, set: { hcId: r.hcId } });
    if (addOnly || m.doubt.has(r.id) || (r.kind === 'activity' && !own.has(r.id))) {
      already++;
      if (!reset || m.doubt.has(r.id)) continue;
      // targets, week and routines that differ there are named: old Aven's may be the ones they go by
      if (single(r) && !sameContent(r.kind, mine, r) && !sameContent(r.kind, known.base(mine) ?? {}, r) && !(r.kind === 'plan' && blankPlan(r, []))) {
        if (mine.kind === 'settings' && r.kind === 'settings') apart.unshift(...settingsApart(mine, r, c));
        else apart.push(r.kind === 'plan' ? 'your week' : nameRecord(mine, names));
      }
      remember(r); continue;
    }
    const x = talk?.week && mine.kind === 'plan' && r.kind === 'plan' && !blankPlan(r, []) ? weekFor(mine, r, c) : mergeOld(known.base(mine), mine, r, c), not = wrong(mine, x.set);
    if (not) { delete x.set[not]; x.clash = true; }
    // a set they added goes with its workout to another day
    if (mine.kind === 'session' && typeof x.set.day === 'string') for (const p of partsHere.get(mine.id) ?? []) if (p.day === mine.day && !inFile(p.id)) follow.set(p.id, x.set.day);
    const wrote = Object.keys(x.set).length > 0;
    if (wrote) { updates.push({ r: mine, set: x.set }); if (single(r)) took.push(...x.took); else { changed.push(mine); if (x.took.length) details.set(mine.id, x.took[0]); } } else already++;
    if (x.clash) { if (x.kept.length) kept.push(...x.kept.map((t) => (single(r) ? t : `${nameRecord(mine, names)}: ${t}`))); else clashed.push(mine); }
    remember(r, x.set);
  }

  const sure = back.length;
  for (const u of updates) { const had = uses(u.r); bringBack(uses({ ...u.r, ...u.set } as AnyRecord).filter((id) => !had.includes(id))); }
  for (const r of back.slice(sure)) { deletedHere--; const i = stay.findIndex((x) => x.id === r.id); if (i >= 0) stay.splice(i, 1); }
  // a part of a workout stays on the day the workout keeps here, and a set doesn't take what was done with another exercise
  const slotNow = (id: string) => { const u = updates.find((x) => x.r.id === id); return u ? { ...u.r, ...u.set } as AnyRecord : live(id); };
  for (const u of [...updates]) {
    const is = theirs.get(u.r.id);
    if (is?.kind !== 'slot' && is?.kind !== 'set') continue;
    const set = { ...u.set };
    if (set.day !== undefined && set.day !== slotNow(is.sessionId)?.day) delete set.day;
    if (is.kind === 'set' && 'done' in set) {
      const at = slotNow((set.slotId as string | undefined) ?? (u.r as WorkSet).slotId), from = theirs.get(is.slotId);
      if (at?.kind === 'slot' && from?.kind === 'slot' && at.exerciseId !== from.exerciseId) { for (const k of Object.keys(set)) if (k !== 'day') delete set[k]; clashed.push(u.r); }
    }
    if (Object.keys(set).length === Object.keys(u.set).length) continue;
    u.set = set; remember(is, set);
    if (!Object.keys(set).length) { updates.splice(updates.indexOf(u), 1); if (changed.includes(u.r)) changed.splice(changed.indexOf(u.r), 1); already++; }
  }

  // a new set goes on the day its workout has here; under an exercise that is another one here it has no place
  const becomes = new Map(updates.map((u) => [u.r.id, { ...u.r, ...u.set } as AnyRecord]));
  const out = new Map<string, AnyRecord[]>();
  for (const [i, r] of [...added.entries()].reverse()) {
    if (r.kind !== 'slot' && r.kind !== 'set') continue;
    const day = (becomes.get(r.sessionId) ?? live(r.sessionId))?.day;
    if (!adding.has(r.sessionId) && day && day !== r.day && r.day === theirs.get(r.sessionId)?.day) { added[i] = { ...r, day }; remember(r); }
    const slot = r.kind === 'set' && !adding.has(r.slotId) ? becomes.get(r.slotId) ?? live(r.slotId) : undefined, is = r.kind === 'set' ? theirs.get(r.slotId) : undefined;
    if (slot?.kind !== 'slot' || is?.kind !== 'slot' || slot.exerciseId === is.exerciseId) continue;
    added.splice(i, 1); adding.delete(r.id);
    if (!known.tells(r, {})) { remember(r); out.set(is.id, [...(out.get(is.id) ?? []), r]); }
  }
  for (const [id, rs] of out) { const s = theirs.get(id) as Slot; kept.push(`${nameRecord(s, names)}: ${rs.length} ${rs.length === 1 ? 'set' : 'sets'} of ${exerciseInfo(s.exerciseId, names).name} ${rs.length === 1 ? 'stays' : 'stay'} out, because that exercise is ${exerciseInfo((live(id) as Slot).exerciseId, names).name} here`); }

  // gone from old Aven since the last import
  const now = new Map(stored.map((r) => [r.id, r]));
  for (const r of added) now.set(r.id, r);
  for (const u of updates) now.set(u.r.id, { ...u.r, ...u.set } as AnyRecord);
  const many: string[] = [];
  const keep = (r: AnyRecord, say = true) => { old[r.id] = { ...noted(r.kind, known.base(r)!), deleted: true }; if (say) clashed.push(r); };
  if (reset) for (const gone of missing.values()) for (const r of gone) keep(r, false);
  if (!addOnly) {
    const parts = new Map<string, AnyRecord[]>();
    for (const r of now.values()) if ((r.kind === 'slot' || r.kind === 'set') && !r.deleted) parts.set(r.sessionId, [...(parts.get(r.sessionId) ?? []), r]);
    const drop = (r: AnyRecord) => removed.set(r.id, r);
    const maybeUsed: AnyRecord[] = [];
    for (const [p, gone] of missing) {
      if (gone.length > MANY(before.get(p)!.length)) { many.push(summarise(countKinds(gone))); for (const r of gone) keep(r, false); continue; }
      for (const r of gone) {
        if (p === 'old:routine:' || p === 'old:exercise:' || p === 'old:memory:') maybeUsed.push(r);
        else if (p === 'old:session:') { const all = [r, ...(parts.get(r.id) ?? [])]; if (all.every(untouched)) all.forEach(drop); else keep(r); }
        else if (untouched(r)) drop(r); else keep(r);
      }
    }
    // an exercise or a set taken out of a workout that is still there
    for (const [sid, all] of parts) {
      if (!theirs.has(sid) || m.unsure.has(sid) || !live(sid) || removed.has(sid)) continue;
      const gone = all.filter((r) => !theirs.has(r.id) && live(r.id) && known.base(r) && !known.base(r)!.deleted);
      for (const r of gone.filter((x) => x.kind === 'set')) if (untouched(r)) drop(r); else keep(r);
      for (const r of gone.filter((x) => x.kind === 'slot')) if (untouched(r) && all.every((x) => x.kind !== 'set' || x.slotId !== r.id || removed.has(x.id))) drop(r); else keep(r, false);
    }
    // a routine the plan still names stays, and so does an exercise that something still uses; exercises last
    const left = () => [...now.values()].filter((r) => !r.deleted && !removed.has(r.id));
    const week = left().find((r) => r.kind === 'plan') as Plan | undefined, used = () => new Set(left().flatMap(uses)), needed = used();
    for (const r of maybeUsed) if (r.kind !== 'exercise') { if (untouched(r) && !needed.has(r.id) && !(week && planned(week, r.id, c.today))) drop(r); else keep(r); }
    const after = used();
    for (const r of maybeUsed) if (r.kind === 'exercise') { if (untouched(r) && !after.has(r.id)) drop(r); else keep(r, false); }
  }

  // the week the first talk made has made way: so do its workouts, and what else is said better by what comes in
  const wrote = (id: string) => updates.find((u) => u.r.id === id)?.set, goals = wrote('settings')?.targets as Settings['targets'] | undefined;
  const way = talk ? madeWay(talk, now, { week: !!wrote('plan'), food: !!(goals?.kcal ?? goals?.protein), today: c.today, comes: inFile }) : [];

  // a new day start moves tonight's own records with it, the same way changing it by hand does (settings.ts); what is in the
  // file already has its day from old Aven
  const from = hour(mineNow), to = hour(now.get('settings')), along = [...follow].filter(([id]) => !removed.has(id)).map(([id, day]): Op => ({ op: 'update', id, set: { day } }));
  const night = from === to ? [] : dayMoves([...now.values()].filter((r) => !removed.has(r.id)), { now: o.now, tz: o.tz, from, to, stay: (id) => inFile(id) || follow.has(id) });
  const moves = [...along, ...night], moved = night.flatMap((x) => { const r = x.op === 'update' ? here.get(x.id) : undefined; return r?.day ? [r] : []; });

  const has = (kind: Kind, l: AnyRecord[]) => l.some((r) => r.kind === kind);
  // a set or an exercise of a workout that is here already, or that stays, is said as that
  const partOf = (stays: boolean) => (r: AnyRecord) => (r.kind === 'slot' || r.kind === 'set') && !!live(r.sessionId) && (stays ? !removed.has(r.sessionId) : !adding.has(r.sessionId));
  const more = added.filter(partOf(false)), wholes = added.filter((r) => !more.includes(r)), less = [...removed.values()].filter(partOf(true));
  const fresh = [...(wholes.some((r) => !['settings', 'plan', 'slot'].includes(r.kind)) ? [summarise(countKinds(wholes))] : []), ...partList(more, names, 'in'), ...(has('plan', added) ? ['your week'] : []), ...(has('settings', added) ? ['your settings'] : [])];
  const listed = (rs: AnyRecord[]) => nameList(rs, names);
  const said = [
    ...(older ? [`${age === 'older' ? 'This file is older than the one you brought in last.' : 'This file doesn\'t say when it was saved, or was saved around the same time as the one you brought in last, so Aven can\'t tell which is newer.'} It only adds what is missing here and changes nothing.`] : []),
    ...(reset ? ['Old Aven looks like it started over: most of what came from it before is gone there. Everything here stays, and only new things come in.'] : []),
    ...(apart.length ? [`Different in old Aven now, but kept as it is here: ${capped(apart, 8).join(', ')}.`] : []),
    ...(fresh.length ? [`New: ${fresh.join(', ')}.`] : []),
    ...(back.length ? [`Deleted here, but back because a workout or routine that comes in uses it: ${listed(back)}`] : []),
    ...(took.length ? [`Changed: ${capped(took, 12).join('; ')}`] : []), ...(changed.length ? [`Changed: ${nameList(changed, names, details)}`] : []),
    ...(removed.size ? [`Deleted in old Aven, so it goes here too: ${[...(less.length < removed.size ? [listed([...removed.values()].filter((r) => !less.includes(r)))] : []), ...partList(less, names, 'from')].join(', ')}`] : []),
    ...(way.length ? [`The Coach made these here, and they go for what comes in: ${wayList(way, names)}`] : []),
    ...capped(kept, 8).map((t) => `Kept yours: ${t}`), ...(clashed.length ? [`Kept yours: ${listed(clashed)}`] : []),
    ...(stay.length ? [`You deleted it here, so it stays deleted: ${listed(stay)}`] : []),
    ...(moved.length ? [`Moved to ${dayName(dayKeyAt(o.now, o.tz, to))} with the new day start: ${listed(moved)}`] : []),
    ...many.map((t) => `Gone from old Aven but kept here, because it is a lot at once: ${t}`),
  ];
  const parts = [...fresh, ...(updates.length + moves.length ? [`${updates.length + moves.length} changed`] : []), ...(removed.size + way.length ? [`${removed.size + way.length} removed`] : [])];
  // when nothing here changes it is only worth an entry if it says something new: another word from old Aven, or, asked for
  // by the person, a later date (once a day for the one that runs by itself)
  const later = known.saved === undefined ? Infinity : m.saved.to - known.saved.to;
  const note = Object.keys(old).length > 0 || (!older && (o.revive ? later > 0 : later >= 86_400_000));
  return {
    note, mark: { ...(older ? { addsOnly: true } : { saved: m.saved }), ...(Object.keys(old).length ? { old, ...(o.revive ? {} : { auto: true }) } : {}) },
    ops: [
      ...added.map((record): Op => (here.has(record.id) ? { op: 'put', record, when: 'always', revive: true } : { op: 'put', record, when: 'absent' })),
      ...updates.map(({ r, set }): Op => ({ op: 'update', id: r.id, set })), ...moves,
      ...[...removed.keys(), ...way.map((r) => r.id)].map((id): Op => ({ op: 'delete', id })),
    ],
    added, toAdd: added.length, toUpdate: updates.length + moves.length, toRemove: removed.size + way.length, already, deletedHere, said, summary: parts.join(', '), found: countKinds(incoming),
  };
}

/**
 * The dry run: what would come over, compared with what the database holds (not the screen's copy, which can show a
 * change that then fails to save). Writes nothing.
 * `revive`: only when the person starts the import. Then a record an Undo took back comes in again; one they deleted
 * stays deleted. The automatic import on every open leaves both alone, or it would quietly reverse an Undo (Codex, 3 Dec).
 */
export async function dryRun(e: Engine, mapped: Mapped, o: { revive?: boolean } = {}): Promise<Report> {
  const revive = !!o.revive;
  const { records, actions } = await e.stored();
  const d = decide(records, actions, mapped, { revive, ...e.moment() });
  return { found: d.found, summary: summarise(d.found), toAdd: d.toAdd, toUpdate: d.toUpdate, toRemove: d.toRemove, writes: d.toAdd + d.toUpdate + d.toRemove, already: d.already, deletedHere: d.deletedHere, said: d.said, skipped: mapped.skipped, mapped, revive };
}

/**
 * Write the import as one action (one Undo), after a last-known-good copy. What it does is worked out again inside the
 * write, from the database as it is then: a change made after the preview, or an import running at the same time, is
 * respected, so nothing comes in twice and nothing of theirs is written over (Codex, 3 Dec). `said`: what it really did.
 */
export async function runImport(e: Engine, report: Report, actionId = newId('i')): Promise<Result & { said?: string[] }> {
  const { mapped, revive } = report;
  // nothing to write, asked of the database now rather than taken from the preview (which can be stale: Codex, 3 Dec): no
  // write, and above all no last-known-good copy pushing out the older ones (the Coach page brings old Aven in on every open)
  try {
    const { records, actions } = await e.stored(), { now, tz } = e.moment();
    const d = decide(records, actions, mapped, { revive, now, tz });
    if (!d.ops.length && !d.note) { await keepGone(e, mapped.watchGone); return { status: 'noop', said: d.said }; }
    // the import that runs by itself keeps at most one copy a day, for the same reason
    if (d.ops.length && (revive || !actions.some((a) => a.type === 'import.oldAven' && !a.undoneBy && now - a.at < 86_400_000))) await e.snapshot('before importing from old Aven');
  } catch (err) { return { status: 'failed', error: asEngineError(err) }; }
  let d: Decision | undefined;
  const r = await e.commit({
    id: actionId, type: 'import.oldAven', label: 'Imported from old Aven', source: 'import', ops: [],
    opsFrom: (stored, actions) => (d = decide(stored, actions, mapped, { revive, ...e.moment() })).ops,
    mark: () => ({ label: `Imported from old Aven: ${d!.summary || 'nothing new'}`, note: d!.note, ...d!.mark }),
  });
  // only once it is in, as in `restore`; when just this can't be kept, the next import puts it right
  if (r.status === 'saved') await keepGone(e, mapped.watchGone).catch(() => undefined);
  return d ? { ...r, said: d.said } : r;
}

/**
 * A water goal that came in as "2" before litres were read as litres, put right where it is. Only what a file wrote: the
 * settings page and the Coach take nothing under 500 ml, and the newest change of the goal has to be an import or a restore.
 */
export async function mendWaterGoal(e: Engine): Promise<void> {
  const settings = () => { const s = e.get('settings'); return s?.kind === 'settings' && !s.deleted ? s : undefined; }, goal = settings()?.targets?.waterMl;
  if (goal === undefined || waterGoalMl(goal) === goal) return;
  const last = (await e.allActions()).filter((a) => a.changes.some((ch) => { const of = (x: unknown) => (x as Partial<Settings> | null | undefined)?.targets?.waterMl; return ch.id === 'settings' && of(ch.after) !== undefined && of(ch.after) !== of(ch.before); }))
    .sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))[0], now = settings();
  if (!last || !(/^(import|restore)\./u.test(last.type) || last.type === 'undo') || now?.targets.waterMl !== goal) return;
  await e.commit({ type: 'settings.mend', label: 'Water goal read in litres', source: 'system', ops: [{ op: 'update', id: 'settings', ifRev: now.rev, set: { targets: { ...now.targets, waterMl: waterGoalMl(goal) } } }] });
}
