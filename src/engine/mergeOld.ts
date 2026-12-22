/**
 * What old Aven said last time, and how a newer word from it goes together with what the person did here since
 * (DATA-MODEL.md §8, "Importing again"). Pure: records and actions in, answers out. importOld.ts decides with it.
 *
 * Every field has three values: what old Aven said at the last import (`base`), what is here now (`mine`) and what old
 * Aven says now (`old`). Only old Aven changed it: old Aven's comes in. Only the person changed it here: theirs stays.
 * Both changed it: theirs stays, and the report says so. Values that only make sense together (a food's amount and its
 * numbers, a set's weight and reps) are one field, so a half of each never ends up in one record.
 *
 * `base` isn't stored on the records: it is read back from the import actions in the log, so imports made before this
 * existed count too.
 */
import type { Action, ActivityType, AnyRecord, Kind, Plan, Routine, RoutineItem, Settings } from './model';
import { SETTINGS, defaultSettings, shown, type SettingKey, type SettingValue } from './settings';
import { exerciseInfo } from './training';
import { deepEqual } from './util';
import { importedWeek } from './week';
import { SPORT_WORDS } from './week-words';

export type Fields = Record<string, unknown>;

// ── what a record says ────────────────────────────────────

/** Bookkeeping, and `hcId`, which only the activity matching reads (importOld.ts `sameActivities`). */
const NEVER = ['id', 'kind', 'v', 'createdAt', 'updatedAt', 'rev', 'stamp', 'source', 'tz', 'deleted', 'builtFrom', 'legacyImport', 'hcId'];
/** `at` that is only the time of the import, or a day's noon in whatever zone the phone was in. */
const NO_TIME: Kind[] = ['exercise', 'plan', 'settings', 'routine', 'foodItem', 'healthDay', 'measurement'];
const counts = (kind: Kind, f: string) => !NEVER.includes(f) && !(f === 'at' && NO_TIME.includes(kind)) && !(kind === 'memory' && ['day', 'validFrom', 'lastSeen'].includes(f));

/** The fields that say something about the thing itself. */
export function content(kind: Kind, r: object): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(r)) if (counts(kind, k) && v !== undefined && v !== null) out[k] = v;
  return out;
}
export const sameContent = (kind: Kind, a: object, b: object) => deepEqual(content(kind, a), content(kind, b));

/** Kinds whose time is when it really happened, so never after the file they are in was made. */
const TIMED: Kind[] = ['session', 'set', 'food', 'water', 'bodyweight', 'activity', 'memory'];
/** The newest thing in it: a file's age when it doesn't say, never too late. */
export const newestIn = (rs: { kind: Kind; at?: unknown }[]) => rs.reduce((t, r) => (TIMED.includes(r.kind) && typeof r.at === 'number' ? Math.max(t, r.at) : t), 0);

// ── what old Aven said last time ──────────────────────────

/** What old Aven last said about a record; `deleted: true` when it no longer had it. */
export interface Known {
  base: (r: AnyRecord) => Fields | undefined;
  /** the same as the log alone gives it, for working out what this import has to note down (`Action.old`) */
  logged: (id: string) => Fields | undefined;
  /** when the newest old-Aven data brought in here was saved over there */
  asOf?: number;
}
/** A record an import wrote and nothing has touched since still carries that import's stamp (newId('i')). */
const IMPORT_STAMP = /^i0[0-9a-z]{8,}$/;
const untouchedImport = (r: AnyRecord): Fields | undefined => (r.source === 'import' && !!r.stamp && IMPORT_STAMP.test(r.stamp) ? content(r.kind, r) : undefined);
const overlay = (was: Fields | undefined, set: Fields): Fields => {
  const out = { ...was };
  for (const [k, v] of Object.entries(set)) if (v === null || v === undefined) delete out[k]; else out[k] = v;
  return out;
};

/**
 * Read back from the log. `started`: the person started this import. Then an import they took back with Undo doesn't
 * count, so what it brought comes in again; for the import that runs by itself it does count, so their Undo stands.
 */
export function knownFrom(actions: Action[], started: boolean): Known {
  const live = new Map<string, Fields>(), all = new Map<string, Fields>();
  let liveAt = 0, allAt = 0;
  // the order they were saved in; actions from before 3 Dec have no number and come first
  for (const a of [...actions].sort((x, y) => (x.seq ?? -1) - (y.seq ?? -1) || x.at - y.at)) {
    const restored = a.type === 'restore.merge' || a.type === 'restore.replace';
    if (a.type !== 'import.oldAven' && !(restored && !a.undoneBy)) continue;
    const say = (id: string, f: Fields | null) => { if (f) all.set(id, f); else all.delete(id); if (a.undoneBy) return; if (f) live.set(id, f); else live.delete(id); };
    // what a restore put on this phone for the first time is as old Aven said it, unless it says otherwise (backup.ts
    // `carried`). A restore from before this could not, so it says nothing
    if (restored && a.old) for (const ch of a.changes) if (!ch.before && ch.after.source === 'import') { const { deleted: _d, ...is } = ch.after; say(ch.id, is); }
    if (a.type === 'restore.replace') liveAt = allAt = 0;
    if (!restored) for (const ch of a.changes) {
      if (ch.after.deleted) say(ch.id, { ...all.get(ch.id), deleted: true });
      else { const { deleted: _d, ...was } = all.get(ch.id) ?? {}; say(ch.id, ch.before ? overlay(was, ch.after) : ch.after); }
    }
    for (const [id, f] of Object.entries(a.old ?? {})) say(id, f);
    const at = a.asOf ?? (restored ? 0 : Math.min(a.at, newestIn(a.changes.filter((c) => !c.before).map((c) => ({ kind: c.kind, at: c.after.at })))));
    allAt = Math.max(allAt, at);
    if (!a.undoneBy) liveAt = Math.max(liveAt, at);
  }
  const logged = (id: string) => (started ? live.get(id) ?? all.get(id) : all.get(id));
  const asOf = started ? liveAt : allAt;
  return {
    logged, ...(asOf ? { asOf } : {}),
    base: (r) => logged(r.id) ?? untouchedImport(r),
  };
}

// ── putting the two together ──────────────────────────────

export interface Merged {
  /** the fields to write (null removes one); empty: nothing comes in */
  set: Fields;
  /** what comes in and what was kept, in words; empty when a line with the record's name says enough */
  took: string[];
  kept: string[];
  /** the person's own value was kept over a different one from old Aven */
  clash: boolean;
}
type Side = 'same' | 'old' | 'clash';
const side = (base: unknown, mine: unknown, old: unknown): Side =>
  deepEqual(mine, old) || deepEqual(base, old) ? 'same' : deepEqual(base, mine) ? 'old' : 'clash';

const WHEN = ['at', 'day'];
/** Fields that only make sense together. A field not named here stands alone. */
const TOGETHER: Partial<Record<Kind, string[][]>> = {
  food: [['name', 'foodRef', 'dataSource', 'portion', 'grams', 'ml', 'state', 'estimated', 'nutrients', 'brand'], WHEN],
  foodItem: [['type', 'basis', 'per100', 'density', 'portions', 'parts', 'servings', 'cookedGrams']],
  session: [['events', 'startedAt', 'endedAt', 'pausedMs', 'state', ...WHEN]],
  set: [['done', 'at']], water: [WHEN], bodyweight: [['kg', 'entered'], WHEN], memory: [['text', 'was']],
  activity: [['startAt', 'durationSec', ...WHEN]],
};
/** Day totals that only grow while a day goes on. */
const GROWS = ['steps', 'activeKcal', 'totalKcal', 'distanceM', 'floors'];

const num = (n: unknown) => (typeof n === 'number' ? String(Math.round(n * 100) / 100) : '');
/** A record's own number in a few words, where one says it all. */
function amount(kind: Kind, f: Fields): string {
  if (kind === 'food') { const p = f.portion as { amount?: number; unit?: string; label?: string } | undefined; return p ? `${num(p.amount)} ${p.unit === 'portion' ? p.label ?? 'portion' : p.unit}` : ''; }
  if (kind === 'water') return `${num(f.ml)} ml`;
  if (kind === 'bodyweight') return `${num(f.kg)} kg`;
  if (kind === 'measurement') return `${num(f.cm)} cm`;
  if (kind === 'activity') return `${num(Number(f.durationSec) / 60)} min`;
  return '';
}

export interface MergeContext {
  /** every record as it will be, for names */
  records: Map<string, AnyRecord>;
  /** deleted here by the person: a plan day isn't pointed at it */
  gone: (routineId: string) => boolean;
  /** settings the person picked here, by flat key ("targets.kcal"), and when */
  chosen: Map<string, number>;
  /** the phone's own day, and when old Aven's file was made (week.ts `importedWeek`) */
  today: string;
  asOf: number;
}

export function mergeOld(base: Fields | undefined, mine: AnyRecord, old: AnyRecord, c: MergeContext): Merged {
  if (mine.kind === 'settings') return mergeSettings(base, mine, old as Settings, c.chosen);
  if (mine.kind === 'plan') return mergePlan(base as Partial<Plan> | undefined, mine, old as Plan, c);
  if (mine.kind === 'routine' && base) return mergeRoutine(base as unknown as Routine, mine, old as Routine, c);
  const { kind } = mine, m = content(kind, mine), o = content(kind, old), out: Merged = { set: {}, took: [], kept: [], clash: false };
  if (kind === 'healthDay') {
    for (const [k, v] of Object.entries(o)) {
      const s = side(base?.[k], m[k], v);
      if (s === 'old' || (s === 'clash' && GROWS.includes(k) && (v as number) > (m[k] as number))) out.set[k] = v;
    }
    return out;
  }
  // brought in here before, but what old Aven said then isn't known: the person's stays
  if (!base) return deepEqual(m, o) ? out : { ...out, clash: true, kept: said(kind, m, o) };
  const b = content(kind, base);
  // a food logged before own foods came over (3 Dec) points at old Aven's id for it: only a better link, not a change
  if (kind === 'food' && typeof o.foodRef === 'string' && o.foodRef.startsWith('old:foodItem:') && b.foodRef === o.foodRef.replace('old:foodItem:', 'old:')) {
    if (m.foodRef === b.foodRef) out.set.foodRef = o.foodRef;
    b.foodRef = m.foodRef = o.foodRef;
  }
  const groups = [...(TOGETHER[kind] ?? [])];
  for (const k of new Set([...Object.keys(b), ...Object.keys(o)])) if (!groups.some((g) => g.includes(k))) groups.push([k]);
  const part = (f: Fields, g: string[]) => g.map((k) => f[k]);
  for (const g of groups) {
    const s = side(part(b, g), part(m, g), part(o, g));
    if (s === 'old') for (const k of g) { if (!deepEqual(m[k], o[k])) out.set[k] = o[k] ?? null; }
    if (s === 'clash') { out.clash = true; if (!out.kept.length) out.kept = said(kind, part2(m, g), part2(o, g)); }
  }
  const is = amount(kind, { ...m, ...out.set });
  if (is && is !== amount(kind, m)) out.took = [`now ${is}`];
  // a measurement's time is its day's noon: it follows the day
  if (kind === 'measurement' && out.set.day) out.set.at = old.at;
  if (mine.kind === 'memory' && (old as typeof mine).lastSeen > mine.lastSeen) out.set.lastSeen = (old as typeof mine).lastSeen;
  return out;
}
const part2 = (f: Fields, g: string[]) => Object.fromEntries(g.map((k) => [k, f[k]]));
const said = (kind: Kind, mine: Fields, old: Fields) => { const a = amount(kind, mine), b = amount(kind, old); return a.trim() && b.trim() && a !== b ? [`${a} (old Aven says ${b})`] : []; };

// ── settings ──────────────────────────────────────────────

const SHARED = ['targets', 'units', 'body'];
/** Settings as one flat list: { language, 'targets.kcal', 'units.weight', … } */
function flat(s: object): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(content('settings', s))) {
    if (SHARED.includes(k)) for (const [x, y] of Object.entries(v as object)) out[`${k}.${x}`] = y;
    else out[k] = v;
  }
  return out;
}
function unflat(mine: Fields, set: Fields): Fields {
  const out: Fields = {};
  for (const [key, v] of Object.entries(set)) {
    const [k, x] = key.split('.');
    if (!x) { out[k] = v ?? null; continue; }
    const f = (out[k] ??= { ...(mine[k] as object) }) as Fields;
    if (v === undefined) delete f[x]; else f[x] = v;
  }
  return out;
}
const KEY: Record<string, SettingKey> = { restDefaultSec: 'restSeconds', 'units.weight': 'weightUnit', 'units.distance': 'distanceUnit', 'units.length': 'lengthUnit' };
const keyOf = (flatKey: string) => KEY[flatKey] ?? (flatKey.split('.').pop() as SettingKey);
const settingLabel = (k: string) => (Object.hasOwn(SETTINGS, keyOf(k)) ? SETTINGS[keyOf(k)].label[0] : k);
const settingWord = (k: string, v: unknown) => (v === undefined || v === null ? 'not set' : Object.hasOwn(SETTINGS, keyOf(k)) ? shown(keyOf(k), v as SettingValue, false) : JSON.stringify(v));
/** "2600 → 2400 kcal": the unit once when both have it */
const arrow = (a: string, b: string) => { const u = / \D+$/.exec(a)?.[0]; return u && b.endsWith(u) ? `${a.slice(0, -u.length)} → ${b}` : `${a} → ${b}`; };
const settingTook = (k: string, from: unknown, to: unknown) => `${settingLabel(k)}: ${arrow(settingWord(k, from), settingWord(k, to))}`;
const settingKept = (k: string, mine: unknown, other: unknown, who: string) => `${settingLabel(k)} ${settingWord(k, mine)} (${who} says ${settingWord(k, other)})`;

/**
 * The settings the person picked on this phone, and when, by flat key. A settings record starts out full of defaults
 * (`settings.start`, the Coach's first target), so having a value doesn't mean they chose it.
 */
export function chosenHere(actions: Action[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of actions) {
    if (a.undoneBy || a.type === 'undo' || a.type === 'settings.start' || a.type === 'import.oldAven' || a.type.startsWith('restore.')) continue;
    for (const ch of a.changes) {
      if (ch.kind !== 'settings' || ch.after.deleted) continue;
      const was = flat(ch.before ?? defaultSettings()), is = flat(ch.after);
      for (const k of new Set([...Object.keys(is), ...(ch.before ? Object.keys(was) : [])])) if (!deepEqual(was[k], is[k])) out.set(k, Math.max(out.get(k) ?? 0, a.at));
    }
  }
  return out;
}

function mergeSettings(base: Fields | undefined, mine: Settings, old: Settings, chosen: Map<string, number>): Merged {
  // settings made here before old Aven ever came in: only what the person really picked counts as theirs. Ones that came
  // from it, with what it said then not known: whatever differs is theirs
  const m = flat(mine), o = flat(old), lost = !base && mine.source === 'import';
  const b = lost ? Object.fromEntries(Object.keys({ ...m, ...o }).map((k) => [k, NaN])) : flat(base ?? defaultSettings()), set: Fields = {}, out: Merged = { set, took: [], kept: [], clash: false };
  for (const k of new Set([...Object.keys(b), ...Object.keys(o)])) {
    let s = side(b[k], m[k], o[k]);
    if (!base && s !== 'same' && chosen.has(k)) s = 'clash';
    if (s === 'old') { set[k] = o[k]; out.took.push(settingTook(k, m[k], o[k])); }
    if (s === 'clash') { out.clash = true; out.kept.push(settingKept(k, m[k], o[k], 'old Aven')); }
  }
  return { ...out, set: unflat(mine as unknown as Fields, set) };
}

/**
 * Settings from a backup onto a phone that has its own (backup.ts). A setting only one side really set wins; one both
 * set goes to the later pick. So a new phone's untouched settings never beat the ones in the file, nor the other way round.
 */
export function restoreSettings(mine: Settings, file: Settings, picked: { mine: Map<string, number>; file: Map<string, number> }): Merged {
  const d = flat(defaultSettings()), m = flat(mine), f = flat(file), set: Fields = {}, out: Merged = { set, took: [], kept: [], clash: false };
  for (const k of new Set([...Object.keys(m), ...Object.keys(f)])) {
    if (deepEqual(m[k], f[k])) continue;
    const here = picked.mine.has(k) || !deepEqual(m[k], d[k]), there = picked.file.has(k) || !deepEqual(f[k], d[k]);
    const later = (picked.file.get(k) ?? file.updatedAt) > (picked.mine.get(k) ?? mine.updatedAt);
    if (there && (!here || later)) { set[k] = f[k]; out.took.push(settingTook(k, m[k], f[k])); }
    else if (there) out.kept.push(settingKept(k, m[k], f[k], 'the backup'));
  }
  return { ...out, set: unflat(mine as unknown as Fields, set) };
}

// ── the plan ──────────────────────────────────────────────

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayName = (day: string) => `${Number(day.slice(8))} ${MONTH[Number(day.slice(5, 7)) - 1]}`;
type Week = Pick<Plan, 'mode' | 'weekly' | 'rotation' | 'overrides' | 'cleared' | 'activities'>;
const EMPTY: Week = { mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} };

/** A plan nobody has put anything in. */
export const emptyPlan = (p: Plan) => Object.entries(content('plan', p)).every(([k, v]) => k === 'mode' || k === 'earlier'
  || (k === 'rotation' ? !(v as Plan['rotation']).order.length : Object.values(v as object).every((x) => x === null || (Array.isArray(x) && !x.length))));

/** Does the plan still need this routine: a coming day, the repeating week, the rotation? (Weeks gone by don't hold it, like deleting one here.) */
export const planned = (p: Plan, id: string, today: string) => Object.values(p.weekly).includes(id) || p.rotation.order.includes(id)
  || p.overrides.some((x) => x.routineId === id && x.date >= today) || !!p.extras?.some((x) => x.routineId === id && x.date >= today);

const nameOfRoutine = (id: string | null | undefined, c: Pick<MergeContext, 'records'>) => { const r = id ? c.records.get(id) : undefined; return !id ? 'free' : r?.kind === 'routine' ? r.name : 'a routine'; };

function mergePlan(base: Partial<Plan> | undefined, mine: Plan, old: Plan, c: MergeContext): Merged {
  const b: Week = { ...EMPTY, ...base }, out: Merged = { set: {}, took: [], kept: [], clash: false };
  if (!base && mine.source === 'import') return sameContent('plan', mine, old) ? out : { ...out, kept: ['your week'], clash: true };
  const took = (t: string) => { out.took.push(t); return true; }, kept = (t: string) => { out.kept.push(t); out.clash = true; };
  const next: Partial<Week> = {};

  const way = (m: Plan['mode']) => (m === 'weekly' ? 'fixed weekdays' : 'a rotation');
  const mode = side(b.mode, mine.mode, old.mode);
  if (mode === 'old') { next.mode = old.mode; took(`The week runs on ${way(old.mode)} now`); }
  if (mode === 'clash') kept(`the week on ${way(mine.mode)}`);

  const weekly = { ...mine.weekly }, sports = { ...mine.activities };
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const was = mine.weekly[d] ?? null, is = old.weekly[d] ?? null, s = side(b.weekly[d] ?? null, was, is);
    const name = (id: string | null) => nameOfRoutine(id, c);
    if (s === 'old' && is && c.gone(is)) kept(`${WEEKDAY[d]} ${name(was)} (old Aven has ${name(is)}, which you deleted here)`);
    else if (s === 'old') { weekly[d] = is; took(`${WEEKDAY[d]}: ${name(was)} → ${name(is)}`); }
    else if (s === 'clash') kept(`${WEEKDAY[d]} ${name(was)} (old Aven says ${name(is)})`);
    const a = mine.activities[d] ?? [], z = old.activities[d] ?? [], t = side(b.activities[d] ?? [], a, z);
    const words = (l: ActivityType[]) => (l.length ? l.map((x) => SPORT_WORDS[x].en.toLowerCase()).join(' and ') : 'no sport');
    if (t === 'old') { if (z.length) sports[d] = z; else delete sports[d]; took(`${WEEKDAY[d]}: ${words(a)} → ${words(z)}`); }
    if (t === 'clash') kept(`${WEEKDAY[d]} ${words(a)} (old Aven says ${words(z)})`);
  }
  if (!deepEqual(weekly, mine.weekly)) next.weekly = weekly;
  if (!deepEqual(sports, mine.activities)) next.activities = sports;

  // whose turn it is belongs to the order; `since` says when that was right, so workouts finished here later move it on (week.ts)
  const turn = (r: Plan['rotation']) => [r.order, r.pointer], r = mine.rotation;
  const moved = !deepEqual(turn(b.rotation), turn(old.rotation)) && !deepEqual(turn(r), turn(old.rotation));
  const mineSame = deepEqual(turn(b.rotation), turn(r)) && r.since === b.rotation.since;
  const rotation: Partial<Plan['rotation']> = {};
  if (moved && !mineSame) kept('your rotation');
  else if (moved) {
    rotation.order = old.rotation.order.filter((id) => !c.gone(id));
    rotation.pointer = old.rotation.order.slice(0, old.rotation.pointer).filter((id) => !c.gone(id)).length % (rotation.order.length || 1);
    if (deepEqual(rotation.order, r.order)) { if (old.mode === 'rotation') took(`Next in the rotation: ${nameOfRoutine(rotation.order[rotation.pointer], c)}`); }
    else took(`The rotation is ${rotation.order.map((id) => nameOfRoutine(id, c)).join(', ') || 'empty'}`);
  }
  const per = side(b.rotation.perWeek, r.perWeek, old.rotation.perWeek);
  if (per === 'old') { rotation.perWeek = old.rotation.perWeek; took(`Workouts a week in the rotation: ${r.perWeek} → ${old.rotation.perWeek}`); }
  if (per === 'clash') kept(`${r.perWeek} workouts a week in the rotation (old Aven says ${old.rotation.perWeek})`);

  // single dates
  const on = (l: Plan['overrides'], day: string) => l.find((x) => x.date === day);
  const days = (xs: Week) => [...xs.overrides.map((x) => x.date), ...xs.cleared];
  const overrides = [...mine.overrides], cleared = new Set(mine.cleared);
  for (const day of [...new Set([...days(b), ...days(old)])].sort()) {
    const is = on(old.overrides, day), at = (w: Week) => [on(w.overrides, day), w.cleared.includes(day)], s = side(at(b), at(mine), at(old));
    if (s === 'clash' || (s === 'old' && is && c.gone(is.routineId))) { if (day >= c.today) kept(`the plan for ${dayName(day)}`); else out.clash = true; }
    else if (s === 'old') {
      const i = overrides.findIndex((x) => x.date === day);
      if (i >= 0) overrides.splice(i, 1);
      if (is) overrides.push(is);
      if (old.cleared.includes(day)) cleared.add(day); else cleared.delete(day);
      if (day >= c.today) took(`${dayName(day)}: ${is ? nameOfRoutine(is.routineId, c) : old.cleared.includes(day) ? 'free' : 'as the week says'}`);
    }
  }
  const { mode: m, weekly: w, activities: a } = next;
  out.set = { ...(m || w || a || Object.keys(rotation).length ? importedWeek(mine, { ...(m ? { mode: m } : {}), ...(w ? { weekly: w } : {}), ...(a ? { activities: a } : {}), ...(Object.keys(rotation).length ? { rotation: { ...r, ...rotation } } : {}) }, c) : {}),
    ...(deepEqual(overrides, mine.overrides) ? {} : { overrides }), ...(deepEqual([...cleared], mine.cleared) ? {} : { cleared: [...cleared] }) };
  return out;
}

// ── routines ──────────────────────────────────────────────

const ITEM_GROUPS: (keyof RoutineItem)[][] = [['repMin', 'repMax'], ['warmupSets'], ['workingSets'], ['restSec'], ['supersetGroup'], ['note'], ['targetDurationSec'], ['targetDistanceM']];
function itemWord(g: (keyof RoutineItem)[], i: RoutineItem): string {
  switch (g[0]) {
    case 'repMin': return i.repMin === i.repMax ? `${i.repMin} reps` : `${i.repMin}–${i.repMax} reps`;
    case 'workingSets': return `${i.workingSets} ${i.workingSets === 1 ? 'set' : 'sets'}`;
    case 'warmupSets': return `${i.warmupSets} warm-up ${i.warmupSets === 1 ? 'set' : 'sets'}`;
    case 'restSec': return `${i.restSec} s rest`;
    case 'note': return i.note ? `the note "${i.note}"` : 'no note';
    case 'supersetGroup': return i.supersetGroup ? 'in a superset' : 'not in a superset';
    case 'targetDurationSec': return i.targetDurationSec ? `${i.targetDurationSec} s` : 'no time';
    default: return i.targetDistanceM ? `${i.targetDistanceM} m` : 'no distance';
  }
}

function mergeRoutine(b: Routine, mine: Routine, old: Routine, c: MergeContext): Merged {
  const out: Merged = { set: {}, took: [], kept: [], clash: false };
  const took = (t: string) => out.took.push(`${mine.name}: ${t}`), kept = (t: string) => { out.kept.push(`${mine.name}: ${t}`); out.clash = true; };
  for (const [k, word] of [['name', (v?: string) => `the name ${v}`], ['note', (v?: string) => (v ? 'the note' : 'no note')], ['oneOff', (v?: string) => (v ? `only on ${dayName(v)}` : 'every time')]] as const) {
    const s = side(b[k], mine[k], old[k]);
    if (s === 'old') { out.set[k] = old[k] ?? null; took(k === 'name' ? `now called ${old.name}` : k === 'note' ? 'new note' : word(old[k])); }
    if (s === 'clash') kept(word(mine[k]));
  }
  const by = (r: Routine) => new Map(r.items.map((i) => [i.id, i]));
  const was = by(b), here = by(mine), there = by(old);
  const ex = (i: RoutineItem) => exerciseInfo(i.exerciseId, c.records).name;
  const items = new Map<string, RoutineItem>();
  for (const i of mine.items) {
    const o = there.get(i.id), w = was.get(i.id);
    if (!o) {
      if (!w) items.set(i.id, i); // added here
      else if (deepEqual(w, i)) took(`${ex(i)} taken out`);
      else { items.set(i.id, i); kept(`${ex(i)}, which old Aven took out`); }
      continue;
    }
    if (!w || w.exerciseId !== i.exerciseId || w.exerciseId !== o.exerciseId) { // another exercise in its place: its numbers go with it
      const s = side(w, i, o);
      items.set(i.id, s === 'old' ? { ...i, ...o } : i);
      if (s === 'old') took(`${ex(i)} → ${ex(o)}`);
      if (s === 'clash') kept(`${ex(i)} (old Aven has ${ex(o)})`);
      continue;
    }
    const n = { ...i };
    for (const g of ITEM_GROUPS) {
      const v = (x: RoutineItem) => g.map((k) => x[k]), s = side(v(w), v(i), v(o));
      if (s === 'old') { for (const k of g) if (o[k] === undefined) delete n[k]; else Object.assign(n, { [k]: o[k] }); took(`${ex(i)} ${arrow(itemWord(g, i), itemWord(g, o))}`); }
      if (s === 'clash') kept(`${ex(i)} ${itemWord(g, i)} (old Aven says ${itemWord(g, o)})`);
    }
    items.set(i.id, n);
  }
  for (const o of old.items) {
    if (here.has(o.id)) continue;
    const w = was.get(o.id);
    if (!w) { items.set(o.id, o); took(`${ex(o)} added`); }
    else if (!deepEqual(w, o)) kept(`without ${ex(o)}, which old Aven changed`);
  }
  // the order: whichever side moved things leads (yours when both did); what the other added goes after what it followed there
  const both = (r: Routine) => r.items.map((i) => i.id).filter((id) => was.has(id) && here.has(id) && there.has(id));
  const order = side(both(b), both(mine), both(old));
  if (order === 'old') took('new order');
  if (order === 'clash') kept('your order');
  const [lead, rest] = order === 'old' ? [old, mine] : [mine, old];
  const ids = lead.items.map((i) => i.id).filter((id) => items.has(id));
  rest.items.forEach((x, n) => {
    if (!items.has(x.id) || ids.includes(x.id)) return;
    const before = rest.items.slice(0, n).reverse().find((y) => ids.includes(y.id));
    ids.splice(before ? ids.indexOf(before.id) + 1 : n === 0 ? 0 : ids.length, 0, x.id);
  });
  const next = ids.map((id) => items.get(id)!);
  if (!deepEqual(next, mine.items)) out.set.items = next;
  return out;
}
