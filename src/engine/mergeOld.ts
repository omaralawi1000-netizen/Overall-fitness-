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
import { CHECKED, type Action, type Activity, type ActivityType, type AnyRecord, type Change, type Kind, type Plan, type Routine, type RoutineItem, type Settings } from './model';
import { SETTINGS, defaultSettings, shown, type SettingKey, type SettingValue } from './settings';
import { joinTargets } from './target-days';
import { exerciseInfo } from './training';
import { deepEqual } from './util';
import { importedWeek } from './week';
import { sportText } from './week-words';

export type Fields = Record<string, unknown>;

// ── what a record says ────────────────────────────────────

/** Bookkeeping, and `hcId`, which only the activity matching reads (importOld.ts `sameActivities`). */
const NEVER = ['id', 'kind', 'v', 'createdAt', 'updatedAt', 'rev', 'stamp', 'source', 'tz', 'deleted', 'builtFrom', 'legacyImport', 'hcId'];
/** `at` that is only the time of the import, or a day's noon in whatever zone the phone was in. */
const NO_TIME: Kind[] = ['exercise', 'plan', 'settings', 'routine', 'foodItem', 'healthDay', 'measurement', 'dayNote', 'reminder', 'onPhone', 'lesson'];
const counts = (kind: Kind, f: string) => !NEVER.includes(f) && !(f === 'at' && NO_TIME.includes(kind)) && !(kind === 'memory' && ['day', 'validFrom', 'lastSeen'].includes(f));

/** The fields that say something about the thing itself. */
export function content(kind: Kind, r: object): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(r)) if (counts(kind, k) && v !== undefined && v !== null) out[k] = v;
  return out;
}
/** What is noted of it (`Action.old`): also a memory card's start date, so a card whose date they changed isn't deleted along. */
export const noted = (kind: Kind, r: Fields): Fields => ({ ...content(kind, r), ...(kind === 'memory' && r.validFrom !== undefined ? { validFrom: r.validFrom } : {}) });
export const sameContent = (kind: Kind, a: object, b: object) => deepEqual(content(kind, a), content(kind, b));
/** Still what old Aven said (`base`)? A note's start date is only looked at when it was noted. */
export const asOldSaid = (base: Fields, r: AnyRecord) => sameContent(r.kind, base, r) && (r.kind !== 'memory' || base.validFrom === undefined || base.validFrom === r.validFrom);

/** Kinds whose time is when it really happened, so never after the file they are in was made. */
const TIMED: Kind[] = ['session', 'set', 'food', 'water', 'bodyweight', 'activity', 'memory'];
/** The newest thing in it: a file's age when it doesn't say, never too late. */
export const newestIn = (rs: { kind: Kind; at?: unknown }[]) => rs.reduce((t, r) => (TIMED.includes(r.kind) && typeof r.at === 'number' ? Math.max(t, r.at) : t), 0);

// ── what old Aven said last time ──────────────────────────

/**
 * When old-Aven data was saved over there: some time from `from` to `to`, the same moment for a file that says when.
 * `local`: read from old Aven on this phone, so a later reading is always the newer one.
 */
export interface SavedAt { from: number; to: number; local?: true }

/** What old Aven last said about a record; `deleted: true` when it no longer had it. */
export interface Known {
  base: (r: AnyRecord) => Fields | undefined;
  /** the same as the log alone gives it */
  logged: (id: string) => Fields | undefined;
  /** would the log give back what old Aven says about it now, after a change of these fields? If not, the action has to say it (`Action.old`) */
  tells: (r: AnyRecord, set: Fields) => boolean;
  /** when the newest old-Aven data brought in here was saved over there */
  saved?: SavedAt;
}
/** Old Aven's names for a sport. */
export const ACT: Record<string, ActivityType> = { wrestling: 'wrestling', run: 'run', walk: 'walk', cycle: 'cycle', swim: 'swim', row: 'row', hike: 'hike', mobility: 'mobility', stairs: 'stairs', warmup: 'warmup', recovery: 'recovery' };
/** What an activity is, also one from before 22 Dec, when some kinds came in as "other" with the kind as its name. */
export const sportOf = (a: Activity): Pick<Activity, 'type' | 'name'> => (a.type === 'other' && a.name && Object.hasOwn(ACT, a.name) ? { type: ACT[a.name] } : { type: a.type, name: a.name });
/** Two activities are the same one, whatever id old Aven gave them, when this is. */
export const activityKey = (a: Activity) => [sportOf(a).type, sportOf(a).name ?? '', a.at, a.startAt ?? '', a.durationSec].join('|');

/** A record an import wrote and nothing has touched since still carries that import's stamp (newId('i')). */
const IMPORT_STAMP = /^i0[0-9a-z]{8,}$/;
export const importWrote = (r: { stamp?: string }) => !!r.stamp && IMPORT_STAMP.test(r.stamp);
/** The same for an Undo (newId('u')). */
export const undoWrote = (action: string | undefined) => !!action && /^u0[0-9a-z]{8,}$/.test(action);
const untouchedImport = (r: AnyRecord): Fields | undefined => (r.source === 'import' && importWrote(r) ? content(r.kind, r) : undefined);
const overlay = (was: Fields | undefined, set: Fields): Fields => {
  const out = { ...was };
  for (const [k, v] of Object.entries(set)) if (v === null || v === undefined) delete out[k]; else out[k] = v;
  return out;
};
const alive = (f: Fields | undefined): Fields => { const { deleted: _d, ...is } = f ?? {}; return is; };

/** Values by id, and what each action made of them, so its Undo can be followed too. */
type Log<T> = Map<string, T | undefined>;
type Turn<T> = Map<string, [was: T | undefined, is: T | undefined]>;
interface Step { live: Turn<Fields>; all: Turn<Fields>; dates: Turn<SavedAt>; allDates: Turn<SavedAt>; changed: Set<string>; restored: boolean }
const put = <T>(log: Log<T>, turn: Turn<T>, id: string, is: T | undefined) => { turn.set(id, [turn.has(id) ? turn.get(id)![0] : log.get(id), is]); log.set(id, is); };

/** A record's fields, for the settings one by one: what is compared and taken back separately. */
const units = (id: string, x: Fields): Fields => (id === 'settings' ? { ...Object.fromEntries(Object.entries(x).filter(([k]) => !SHARED.includes(k))), ...flat(x) } : { ...x });
const joined = (id: string, u: Fields): Fields => { const f = Object.fromEntries(Object.entries(u).filter(([, v]) => v !== undefined && v !== null)); return id === 'settings' ? unflat({}, f) : f; };
const alike = (a: unknown, b: unknown) => deepEqual(a ?? null, b ?? null);

/** `cur` without what one action made of it. Later changes to other fields stay. */
function takeBack(id: string, cur: Fields | undefined, [was, is]: [Fields | undefined, Fields | undefined]): Fields | undefined {
  if (alike(cur, is)) return was;
  // the settings were here before old Aven said anything about them
  const from = was ?? (id === 'settings' ? { ...defaultSettings() } as Fields : undefined);
  if (!cur || !from || !is) return cur;
  const c = units(id, cur), w = units(id, from), i = units(id, is);
  for (const k of new Set([...Object.keys(w), ...Object.keys(i)])) if (!alike(w[k], i[k]) && alike(c[k], i[k])) c[k] = w[k];
  return joined(id, c);
}
/**
 * What old Aven says now, `is`, for an import the person starts, when the one that runs by itself read it: a field they
 * took back with Undo keeps what it was before (`live`, against `all`), so starting one still brings it in again.
 */
function minusUndone(id: string, live: Fields | undefined, all: Fields | undefined, is: Fields): Fields | undefined {
  if (alike(live, all)) return is;
  if (!live || is.deleted) return live;
  const l = units(id, live), a = units(id, all ?? {}), out = units(id, is);
  for (const k of new Set([...Object.keys(l), ...Object.keys(a)])) if (!alike(l[k], a[k])) out[k] = l[k];
  return joined(id, out);
}

/** In the order they were saved: the database gives them by id. Actions from before 3 Dec have no number and come first. */
const asSaved = (actions: Action[]) => [...actions].sort((x, y) => (x.seq ?? -1) - (y.seq ?? -1) || x.at - y.at);

/**
 * Read back from the log, in the order things were saved. `started`: the person started this import. Then what they took
 * back with Undo doesn't count, so it comes in again; for the import that runs by itself it does, so their Undo stands.
 * An Undo that had to leave something (it was changed since) leaves what old Aven said about that too.
 */
export function knownFrom(actions: Action[], started: boolean): Known {
  const live: Log<Fields> = new Map(), all: Log<Fields> = new Map(), dates: Log<SavedAt> = new Map(), allDates: Log<SavedAt> = new Map();
  const steps = new Map<string, Step>();
  for (const a of asSaved(actions)) {
    const step: Step = { live: new Map(), all: new Map(), dates: new Map(), allDates: new Map(), changed: new Set(a.changes.map((ch) => ch.id)), restored: a.type === 'restore.merge' || a.type === 'restore.replace' };
    const undone = a.undoes ? steps.get(a.undoes) : undefined;
    if (undone) {
      step.restored = undone.restored;
      const back = (log: Log<Fields>, was: Turn<Fields>, turn: Turn<Fields>) => { for (const [id, t] of was) if (!undone.changed.has(id) || step.changed.has(id)) put(log, turn, id, takeBack(id, log.get(id), t)); };
      const backDates = (log: Log<SavedAt>, was: Turn<SavedAt>, turn: Turn<SavedAt>) => { for (const [id, [d]] of was) put(log, turn, id, d); };
      // what it had to leave is still as new as it was
      const whole = [...undone.changed].every((id) => step.changed.has(id));
      back(live, undone.live, step.live); if (whole) backDates(dates, undone.dates, step.dates);
      if (undone.restored) { back(all, undone.all, step.all); if (whole) backDates(allDates, undone.allDates, step.allDates); }
    } else if (step.restored || a.type === 'import.oldAven' || a.type === CHECKED) {
      const say = (id: string, next: (was: Fields | undefined) => Fields | undefined) => { put(live, step.live, id, next(live.get(id))); put(all, step.all, id, next(all.get(id))); };
      // what a restore put on this phone for the first time is as old Aven said it, unless it says otherwise (backup.ts
      // `carried`). A restore from before this could not, so it says nothing
      if (step.restored && a.old) { for (const ch of a.changes) if (!ch.before && ch.after.source === 'import') say(ch.id, () => alive(ch.after)); }
      if (!step.restored) for (const ch of a.changes) {
        // before 22 Dec one brought back after an Undo only noted what was different from the first time
        const first = ch.before?.deleted ? all.get(ch.id) : undefined;
        // what only an older file still had: newer old Aven no longer has it, so a later file without it says nothing new
        if (a.addsOnly && isWhole(ch) && !ch.after.deleted) say(ch.id, () => ({ ...alive(ch.after), deleted: true }));
        else say(ch.id, (was) => (ch.after.deleted ? { ...was, deleted: true } : (!isWhole(ch) && ch.before!.deleted && !was && !first ? undefined : alive(overlay(isWhole(ch) ? undefined : alive(was ?? first), ch.after)))));
      }
      for (const [id, f] of Object.entries(a.old ?? {})) {
        const was = (log: Log<Fields>, turn: Turn<Fields>) => (turn.has(id) ? turn.get(id)![0] : log.get(id)); // before this action's own changes
        if (a.auto && f) put(live, step.live, id, minusUndone(id, was(live, step.live), was(all, step.all), f));
        else put(live, step.live, id, f ?? undefined);
        put(all, step.all, id, f ?? undefined);
      }
      const date = (d: SavedAt | undefined) => { put(dates, step.dates, a.id, d); put(allDates, step.allDates, a.id, d); };
      if (a.type === 'restore.replace') for (const id of [...allDates.keys()]) { put(dates, step.dates, id, undefined); put(allDates, step.allDates, id, undefined); }
      // one from before this was noted: no earlier than the newest thing in it, no later than the import itself
      if (a.saved) date(a.saved);
      else if (a.type === 'import.oldAven' && !a.addsOnly) date({ from: Math.min(a.at, newestIn(a.changes.filter((c) => !c.before).map((c) => ({ kind: c.kind, at: c.after.at })))), to: a.at });
    } else continue;
    steps.set(a.id, step);
  }
  const logged = (id: string) => (started ? live : all).get(id);
  const newest = latest([...(started ? dates : allDates).values()]);
  return {
    logged, ...(newest ? { saved: newest } : {}),
    base: (r) => logged(r.id) ?? untouchedImport(r),
    tells: (r, set) => {
      const l = live.get(r.id), a = all.get(r.id), is = r as unknown as Fields, then = started ? is : minusUndone(r.id, l, a, is);
      const gives = (was: Fields | undefined, f: Fields | undefined) => !!was && !was.deleted && !!f && sameContent(r.kind, overlay(was, set), f);
      return gives(a, is) && (gives(l, then) || (!l && !then && !Object.keys(set).length));
    },
  };
}
/** A change that says the whole record: a new one, or one written over a deleted one (plan.ts). */
const isWhole = (ch: Change) => !ch.before || ch.after.id !== undefined;

/** Several at once: known up to the latest of them. */
export function latest(ds: (SavedAt | undefined)[]): SavedAt | undefined {
  let out: SavedAt | undefined;
  for (const d of ds) if (d) { const top = !out || d.to >= out.to ? d : out; out = { from: Math.max(out?.from ?? 0, d.from), to: top.to, ...(top.local ? { local: true } : {}) }; }
  return out;
}
/** Is this data newer than what came in before, older, or can't that be said? Nothing before, or the same moment: newer. */
export const comparedTo = (d: SavedAt, before: SavedAt | undefined): 'newer' | 'older' | 'unsure' =>
  !before || d.from >= before.to || (d.local && before.local && d.to >= before.to) ? 'newer' : d.to < before.from ? 'older' : 'unsure';

/**
 * Who deleted a record: the person, an Undo, an earlier import (old Aven had deleted it), or a restore that made the phone
 * its file. Only the person's own delete always stands. An action another phone wrote is told by how its id starts.
 */
export function deletedBy(r: AnyRecord, types: ReadonlyMap<string, string>): 'person' | 'undo' | 'import' | 'replace' {
  const by = r.deleted!.by, type = types.get(by) ?? (/^u0/.test(by) ? 'undo' : /^i0/.test(by) ? 'import.oldAven' : /^r0/.test(by) ? 'restore.replace' : '');
  return type === 'undo' ? 'undo' : type === 'import.oldAven' ? 'import' : type === 'restore.replace' ? 'replace' : 'person';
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
  /** of those, the ones only the first talk set: old Aven's come in for them (`onlyTalk`) */
  talk?: Set<string>;
  /** the phone's own day, and when old Aven's file was made (week.ts `importedWeek`) */
  today: string;
  asOf: number;
}

export function mergeOld(base: Fields | undefined, mine: AnyRecord, old: AnyRecord, c: MergeContext): Merged {
  if (mine.kind === 'settings') return mergeSettings(base, mine, old as Settings, c);
  if (mine.kind === 'plan') return mergePlan(base as Partial<Plan> | undefined, mine, old as Plan, c);
  if (mine.kind === 'routine' && base) return mergeRoutine(base as unknown as Routine, mine, old as Routine, c);
  const { kind } = mine, m = content(kind, mine), o = content(kind, old), out: Merged = { set: {}, took: [], kept: [], clash: false };
  if (kind === 'healthDay') {
    for (const [k, v] of Object.entries(o)) {
      const s = side(base?.[k], m[k], v);
      // a total that only grew on here is no choice of theirs: the larger one is the day so far
      const grew = GROWS.includes(k) && (base?.[k] === undefined || (m[k] as number) >= (base[k] as number));
      if (s === 'old' || (s === 'clash' && grew && (v as number) > (m[k] as number))) out.set[k] = v;
      else if (s === 'clash' && !grew) out.clash = true;
    }
    return out;
  }
  // brought in here before, but what old Aven said then isn't known: the person's stays
  if (!base) return deepEqual(m, o) ? out : { ...out, clash: true, kept: said(kind, m, o) };
  const b = content(kind, base);
  // a food logged before own foods came over (3 Dec) points at old Aven's id for it: only a better link, not a change
  if (kind === 'food' && typeof o.foodRef === 'string' && o.foodRef.startsWith('old:foodItem:') && b.foodRef === o.foodRef.replace('old:foodItem:', 'old:')) {
    if (m.foodRef === b.foodRef) out.set.foodRef = m.foodRef = o.foodRef;
    b.foodRef = o.foodRef;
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

const SHARED = ['targets', 'units', 'body', 'weightSteps'];
/** "targets.kcal" → targets, kcal (an exercise's own id may hold a dot itself) */
const split = (key: string): [string, string] => { const i = key.indexOf('.'); return i < 0 ? [key, ''] : [key.slice(0, i), key.slice(i + 1)]; };
/** Settings as one flat list: { language, 'targets.kcal', 'units.weight', … }. The goals of days gone by aren't settings to pick between: `joinTargets` */
function flat(s: object): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(content('settings', s))) {
    if (k === 'targetsWas') continue;
    if (SHARED.includes(k)) for (const [x, y] of Object.entries(v as object)) out[`${k}.${x}`] = y;
    else out[k] = v;
  }
  return out;
}
function unflat(mine: Fields, set: Fields): Fields {
  const out: Fields = {};
  for (const [key, v] of Object.entries(set)) {
    const [k, x] = split(key);
    if (!x) { out[k] = v ?? null; continue; }
    const f = (out[k] ??= { ...(mine[k] as object) }) as Fields;
    if (v === undefined) delete f[x]; else f[x] = v;
  }
  return out;
}
/** What to write: the settings that come in, and the goals of the days before, put together from both. */
function written(mine: Settings, other: Settings, set: Fields): Fields {
  const was = joinTargets(mine, other, Object.keys(set).filter((k) => k.startsWith('targets.')).map((k) => split(k)[1]));
  return { ...unflat(mine as unknown as Fields, set), ...(deepEqual(was, mine.targetsWas) ? {} : { targetsWas: was }) };
}
const KEY: Record<string, SettingKey> = { restDefaultSec: 'restSeconds', 'units.weight': 'weightUnit', 'units.distance': 'distanceUnit', 'units.length': 'lengthUnit' };
type Named = Pick<MergeContext, 'records'>;
const keyOf = (flatKey: string) => KEY[flatKey] ?? ((split(flatKey)[1] || flatKey) as SettingKey);
const isStep = (k: string) => k.startsWith('weightSteps.');
const settingLabel = (k: string, c: Named) => (isStep(k) ? `Weight step for ${exerciseInfo(split(k)[1], c.records).name}` : Object.hasOwn(SETTINGS, keyOf(k)) ? SETTINGS[keyOf(k)].label[0] : k);
const settingWord = (k: string, v: unknown) => (v === undefined || v === null ? 'not set' : isStep(k) ? `${num(v)} kg` : Object.hasOwn(SETTINGS, keyOf(k)) ? shown(keyOf(k), v as SettingValue, false) : JSON.stringify(v));
/** "5 → 2.5 kg": the unit once when both have it */
const arrow = (a: string, b: string) => { const u = / \D+$/.exec(a)?.[0]; return u && b.endsWith(u) ? `${a.slice(0, -u.length)} → ${b}` : `${a} → ${b}`; };
/** "Kcal target 2400 kcal (was 2600)": the unit once when both have it */
function settingTook(k: string, from: unknown, to: unknown, c: Named): string[] {
  if (k === 'language') return []; // the app has no switch for it: nothing they could see or change
  const was = settingWord(k, from), is = settingWord(k, to), u = / \D+$/.exec(was)?.[0];
  return [`${settingLabel(k, c)} ${is}${from === undefined || from === null ? '' : ` (was ${u && is.endsWith(u) ? was.slice(0, -u.length) : was})`}`];
}
/** The same for a phone that has no settings yet: every one that isn't what a new phone starts with. */
export function settingsNew(file: Settings, c: Named): string[] {
  const d = flat(defaultSettings()), f = flat(file);
  return Object.keys(f).filter((k) => !deepEqual(f[k], d[k])).flatMap((k) => settingTook(k, d[k], f[k], c));
}
const settingKept = (k: string, mine: unknown, other: unknown, who: string, c: Named) => `${settingLabel(k, c)} ${settingWord(k, mine)} (${who} says ${settingWord(k, other)})`;

/**
 * By flat key: the settings the person picked on this phone, and when (`chosen`); and when each one last changed, however
 * it did (`dated`; one an import brought: when old Aven saved it). A settings record starts out full of defaults
 * (`settings.start`, the Coach's first target), so having a value doesn't mean they chose it.
 */
/** One phone's settings: when each was picked, when it last changed, and when old Aven was last read there. */
type SettingsOn = Pick<ReturnType<typeof settingsLog>, 'chosen' | 'dated'> & { saved?: SavedAt };
/** `coach`: of the ones picked, those only the Coach ever wrote. */
export function settingsLog(actions: Action[]): { chosen: Map<string, number>; dated: Map<string, number>; coach: Set<string> } {
  const coach = new Set<string>(), chosen = new Map<string, number>(), dated = new Map<string, number>(), byId = new Map(actions.map((a) => [a.id, a]));
  /** an Undo may have had to leave the settings as they were */
  const undone = (a: Action) => !!a.undoneBy && (byId.get(a.undoneBy)?.changes.some((ch) => ch.kind === 'settings') ?? true);
  for (const a of asSaved(actions)) {
    if (undone(a) || a.type === 'undo' || a.type === 'settings.start') continue;
    const restored = a.type.startsWith('restore.');
    if (a.type === 'restore.replace') { chosen.clear(); dated.clear(); coach.clear(); }
    for (const ch of a.changes) {
      if (ch.kind !== 'settings' || ch.after.deleted) continue;
      const was = flat(ch.before ?? defaultSettings()), is = flat(ch.after);
      for (const k of new Set([...Object.keys(is), ...(ch.before ? Object.keys(was) : [])])) {
        if (deepEqual(was[k], is[k])) continue;
        if (byCoach(a) && (!dated.has(k) || coach.has(k))) coach.add(k); else coach.delete(k);
        if (restored) { chosen.delete(k); dated.delete(k); }
        else if (a.type === 'import.oldAven') dated.set(k, Math.min(a.at, a.saved?.to ?? a.at));
        else { chosen.set(k, a.at); dated.set(k, a.at); }
      }
    }
    // a restore brings along what was picked on the phone the file is from, and when the rest last changed there
    if (restored || a.type === CHECKED) for (const [k, at] of Object.entries(a.dated ?? {})) dated.set(k, at);
    if (restored || a.type === CHECKED) for (const [k, at] of Object.entries(a.picked ?? {})) { chosen.set(k, at); if (!(k in (a.dated ?? {}))) dated.set(k, at); }
  }
  return { chosen, dated, coach };
}

/** The names of the settings that aren't the same in the two. */
export const settingsApart = (a: Settings, b: Settings, c: Named): string[] => { const x = flat(a), y = flat(b); return [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => !deepEqual(x[k], y[k])).map((k) => settingLabel(k, c)); };

function mergeSettings(base: Fields | undefined, mine: Settings, old: Settings, c: MergeContext): Merged {
  // settings made here before old Aven ever came in: only what the person really picked counts as theirs. Ones that came
  // from it, with what it said then not known: whatever differs is theirs
  const m = flat(mine), o = flat(old), lost = !base && mine.source === 'import';
  const b = lost ? Object.fromEntries(Object.keys({ ...m, ...o }).map((k) => [k, NaN])) : flat(base ?? defaultSettings()), set: Fields = {}, out: Merged = { set, took: [], kept: [], clash: false };
  for (const k of new Set([...Object.keys(b), ...Object.keys(o)])) {
    let s = side(b[k], m[k], o[k]);
    if (c.talk?.has(k)) { if (s === 'clash') s = 'old'; }
    else if (!base && s !== 'same' && c.chosen.has(k)) s = 'clash';
    if (s === 'old') { set[k] = o[k]; out.took.push(...settingTook(k, m[k], o[k], c)); }
    if (s === 'clash') { out.clash = true; out.kept.push(settingKept(k, m[k], o[k], 'old Aven', c)); }
  }
  return { ...out, set: written(mine, old, set) };
}

/**
 * Settings from a backup onto a phone that has its own (backup.ts). A setting only one side really set wins; one both
 * set goes to the later change of that very setting. So a new phone's untouched settings never beat the ones in the file, nor the other way round.
 * Nor do the ones only the first talk set here (`talk`, from `onlyTalk`).
 */
export function restoreSettings(mine: Settings, file: Settings, on: { mine: SettingsOn; file: SettingsOn }, c: Named, talk?: Set<string>): Merged & { from: string[]; agreed: string[] } {
  const d = flat(defaultSettings()), m = flat(mine), f = flat(file), agreed: string[] = [], set: Fields = {}, out: Merged = { set, took: [], kept: [], clash: false };
  // one that was cleared is in neither, but has a date
  for (const k of new Set([...Object.keys(m), ...Object.keys(f), ...on.mine.dated.keys(), ...on.file.dated.keys()])) {
    if (deepEqual(m[k], f[k])) { agreed.push(k); continue; }
    const [x, y] = [on.mine.dated.get(k), on.file.dated.get(k)], here = !talk?.has(k) && (x !== undefined || !deepEqual(m[k], d[k])), there = y !== undefined || !deepEqual(f[k], d[k]);
    const later = x === undefined && y === undefined ? file.updatedAt > mine.updatedAt : (y ?? 0) > (x ?? 0);
    // both only have what old Aven said, which can be nothing: the later read counts
    const read = !on.mine.chosen.has(k) && !on.file.chosen.has(k) && on.mine.saved && on.file.saved ? comparedTo(on.file.saved, on.mine.saved) : 'unsure';
    if (read === 'older') continue;
    if (read === 'newer' || (there && (!here || later))) { set[k] = f[k]; out.took.push(...settingTook(k, m[k], f[k], c)); }
    else if (there) out.kept.push(settingKept(k, m[k], f[k], 'the backup', c));
  }
  return { ...out, set: written(mine, file, set), from: Object.keys(set), agreed };
}
/**
 * What old Aven said about settings put together from two phones (`from`: the keys the file's phone gave): each key as
 * the phone it came from knew it. One neither knew is left out, so whatever is there counts as the person's; one that is
 * empty here needs the other phone's word for that.
 */
export function settingsBase(mine: Settings, file: Settings, base: { mine?: Fields; file?: Fields }, from: string[]): Fields | undefined {
  if (!base.mine && !base.file) return undefined;
  const m = flat(mine), f = flat(file), mb = base.mine && flat(base.mine), fb = base.file && flat(base.file), out: Fields = {};
  for (const k of new Set([...Object.keys(mb ?? {}), ...Object.keys(fb ?? {})])) {
    const v = from.includes(k) ? (fb ?? mb!)[k] : mb ? mb[k] : deepEqual(m[k], f[k]) || m[k] === undefined ? fb![k] : undefined;
    if (v !== undefined) out[k] = v;
  }
  return unflat({}, out);
}

// ── the plan ──────────────────────────────────────────────

export const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayName = (day: string) => `${Number(day.slice(8))} ${MONTH[Number(day.slice(5, 7)) - 1]}`;
type Week = Pick<Plan, 'mode' | 'weekly' | 'rotation' | 'overrides' | 'cleared' | 'activities'>;
const EMPTY: Week = { mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} };

const bare = (x: object) => {
  const w = { ...EMPTY, ...content('plan', x) };
  if (!w.rotation.order.length) { const { since: _s, ...r } = w.rotation; w.rotation = r; } // whose turn it is, of nobody
  return deepEqual(Object.fromEntries(Object.entries(w).filter(([k, v]) => k in EMPTY || !Array.isArray(v) || v.length)), EMPTY);
};
/**
 * A week nobody ever set: as it starts out, and nothing in the log (the whole one) says it was ever different. A week the
 * person emptied is their choice, not this.
 */
export function blankPlan(p: Plan, actions: Action[]): boolean {
  return bare(p) && actions.every((a) => !!a.undoneBy || a.type === 'undo' || a.changes.every((ch) => ch.id !== p.id || bare(ch.after)));
}

// ── what only the first talk made ─────────────────────────

const byCoach = (a: Action) => a.type.startsWith('coach.');
/** What the Coach made on a phone nobody has trained or logged on yet, and nobody has changed by hand since. */
export interface Talk { week: boolean; settings: Set<string>; made: AnyRecord[] }
/**
 * Someone with a backup who talked with the Coach first has a week, goals and calories here that are minutes old: what
 * they come back with wins over those (25 Dec). Not once there is a workout or a food here, or anything they logged
 * themselves: then it is a phone in use, and the usual rules count.
 */
export function onlyTalk(stored: AnyRecord[], actions: Action[]): Talk | undefined {
  const used = (r: AnyRecord) => r.kind === 'session' || r.kind === 'food' || ((r.kind === 'water' || r.kind === 'bodyweight' || r.kind === 'activity') && (r.source === 'tap' || r.source === 'voice'));
  if (stored.some((r) => !r.deleted && used(r))) return undefined;
  const coach = new Set<string>(), other = new Set<string>();
  for (const a of actions) if (!a.undoneBy && a.type !== 'undo') for (const ch of a.changes) if (byCoach(a)) coach.add(ch.id); else if (ch.kind !== 'plan' || !bare(ch.after)) other.add(ch.id);
  const made = stored.filter((r) => !r.deleted && coach.has(r.id) && !other.has(r.id));
  return { week: made.some((r) => r.kind === 'plan'), settings: settingsLog(actions).coach, made };
}
/**
 * What goes with it: the workouts of the week that made way (`week`), the goal when they come with one, "leave food alone"
 * when they come with calories or protein, and the day the Coach would look at either again. The rest the talk made stays: notes and a weigh-in are true either way.
 */
export function madeWay(talk: Talk, after: Map<string, AnyRecord>, o: { week: boolean; food: boolean; today: string; comes: (id: string) => boolean }): AnyRecord[] {
  const goal = (r: AnyRecord) => r.kind === 'memory' && !r.deleted && r.topic === 'goal' && !r.validUntil, theirs = [...after.values()].some((r) => goal(r) && o.comes(r.id)), plan = after.get('plan');
  const item = (r: AnyRecord) => r.kind === 'coachItem' && (r.quietTopic === 'food' || r.trial?.change === 'targets' ? o.food : !!r.trial?.routineId && o.week);
  return talk.made.filter((r) => !o.comes(r.id) && ((r.kind === 'routine' && o.week && !(plan?.kind === 'plan' && planned(plan, r.id, o.today))) || (goal(r) && theirs) || item(r)));
}

/** Does the plan still need this routine: a coming day, the repeating week, the rotation? (Weeks gone by don't hold it, like deleting one here.) */
export const planned = (p: Plan, id: string, today: string) => Object.values(p.weekly).includes(id) || p.rotation.order.includes(id)
  || p.overrides.some((x) => x.routineId === id && x.date >= today) || !!p.extras?.some((x) => x.routineId === id && x.date >= today);

const nameOfRoutine = (id: string | null | undefined, c: Pick<MergeContext, 'records'>) => { const r = id ? c.records.get(id) : undefined; return !id ? 'free' : r?.kind === 'routine' ? r.name : 'a routine'; };

/** Old Aven's week whole, for the one only the first talk made. */
export function weekFor(mine: Plan, old: Plan, c: MergeContext): Merged {
  const { rotation: r } = old, order = r.order.filter((id) => !c.gone(id)), own = Object.fromEntries(Object.keys(content('plan', mine)).map((k) => [k, null]));
  return { set: { ...own, ...content('plan', old), weekly: Object.fromEntries(Object.entries(old.weekly).map(([d, id]) => [d, id && !c.gone(id) ? id : null])),
    rotation: { ...r, order, pointer: order.length ? r.pointer % order.length : 0 }, overrides: old.overrides.filter((x) => !c.gone(x.routineId)) }, took: ['Your week: the one from old Aven, for the one the Coach made here'], kept: [], clash: false };
}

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
    const words = (l: ActivityType[]) => (l.length ? l.map((x) => sportText(x, 'en')).join(' and ') : 'no sport');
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
      items.set(i.id, s === 'old' ? o : i);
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
    const before = rest.items.slice(0, n).reverse().find((y) => ids.includes(y.id)), after = rest.items.slice(n + 1).find((y) => ids.includes(y.id));
    ids.splice(before ? ids.indexOf(before.id) + 1 : after ? ids.indexOf(after.id) : ids.length, 0, x.id);
  });
  const next = ids.map((id) => items.get(id)!);
  if (!deepEqual(next, mine.items)) out.set.items = next;
  return out;
}
