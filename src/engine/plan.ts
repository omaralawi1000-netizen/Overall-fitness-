/**
 * The pure heart of the action log: given the records as they are now, what does an action change, and what would its
 * Undo change? No storage here, so every rule is tested directly (and with property tests). engine.ts runs these inside
 * one database transaction.
 */
import { ENGINE_FIELDS, KINDS, SCHEMA, SOURCES, type AnyRecord, type Change, type Action, type Kind, type Settings, type Source } from './model';
import { noteTarget } from './target-days';
import { dayKeyAt, isClock, isDayKey } from './time';
import { waterGoalMl } from './units';
import { deepEqual } from './util';

/** A record as a caller hands it in: the engine fills version, revision and bookkeeping times. */
type Fresh<R> = R extends AnyRecord ? Omit<R, 'v' | 'rev' | 'createdAt' | 'updatedAt' | 'at' | 'tz' | 'source'> & { at?: number; tz?: string; source?: Source } : never;
export type NewRecord = Fresh<AnyRecord>;

export type Op =
  | { op: 'create'; record: NewRecord }
  /** Set fields. null removes a field. `target`: one goal, from today on (null: none any more). ifUnset skips this update when a later write filled the named field. */
  | { op: 'update'; id: string; set: Record<string, unknown>; ifRev?: number; ifUnset?: string; ifMatches?: Record<string, unknown>; target?: { key: keyof Settings['targets']; before?: number; value: number | null } }
  /** soft delete; `ifExists`: a record that isn't there is fine (restore's "replace") */
  | { op: 'delete'; id: string; ifExists?: boolean; ifRev?: number }
  /**
   * restore and import only: write a whole record as given (checked), keeping its own times; the revision goes up.
   * Decided against the database inside the transaction: `absent` writes only a record that isn't there (import);
   * `always` also replaces the one here (a restore, which has already weighed the two: backup.ts `fileWins`).
   * `revive` (import): a record that an Undo removed counts as absent, so importing again after an Undo brings it back;
   * one the person deleted stays deleted. The engine decides it inside the transaction, from the deleting action.
   */
  | { op: 'put'; record: AnyRecord; when: 'absent' | 'always'; revive?: boolean };

export interface Ctx { actionId: string; now: number; tz: string; source: Source }
type Rec = Record<string, unknown> & { id: string; kind: Kind; rev: number };

export class EngineError extends Error {
  constructor(public code: 'exists' | 'missing' | 'deleted' | 'invalid' | 'engineField' | 'readOnly' | 'full' | 'storage' | 'notFound' | 'alreadyUndone' | 'stale', message: string) { super(message); }
}

/** Fields that are bookkeeping, never part of what a change "is" (and never restored by Undo). */
export const BOOK = ['rev', 'updatedAt', 'stamp'];

function setFields(rec: Rec, set: Record<string, unknown>, ctx: Ctx): Rec {
  const out: Rec = { ...rec, stamp: ctx.actionId };
  for (const [k, v] of Object.entries(set)) { if (v === null || v === undefined) delete out[k]; else out[k] = structuredClone(v); }
  out.rev = rec.rev + 1;
  out.updatedAt = ctx.now;
  return out;
}

const dictionary = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const string = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const strings = (v: unknown) => Array.isArray(v) && v.every(string);
const numbers = (v: unknown) => dictionary(v) && Object.values(v).every(number);
const text = (v: unknown) => typeof v === 'string';
const validEntered = (v: unknown) => dictionary(v) && number(v.value) && string(v.unit);
const optional = (o: Record<string, unknown>, keys: string[], valid: (v: unknown) => boolean) =>
  keys.every((key) => o[key] === undefined || valid(o[key]));

function validGoal(v: unknown): boolean {
  return dictionary(v) && ['weight', 'lift', 'other'].includes(String(v.metric)) && isDayKey(v.startDate) &&
    optional(v, ['target', 'reps', 'start'], number) && optional(v, ['by', 'endedOn'], isDayKey) &&
    optional(v, ['plan'], text) && (v.status === undefined || v.status === 'done' || v.status === 'dropped') &&
    (v.weekly === undefined || ['lifting', 'sport', 'any'].includes(String(v.weekly)));
}
const validFocus = (v: unknown) => dictionary(v) && isDayKey(v.week) && string(v.kind) && number(v.target) && optional(v, ['exerciseId', 'muscle', 'goalId'], string);

function validCheckIn(v: unknown): boolean {
  return dictionary(v) && (v.after === 'workout' || v.after === 'wrestling') &&
    optional(v, ['eventDay'], isDayKey) && optional(v, ['askedAfterId', 'quietPermission'], text) &&
    optional(v, ['claimUntil'], number) && (v.nextStart === undefined || typeof v.nextStart === 'boolean') &&
    (v.excludeSessions === undefined || strings(v.excludeSessions)) &&
    (v.outcome === undefined || (dictionary(v.outcome) && text(v.outcome.text) && number(v.outcome.at)));
}

const validTrial = (v: unknown): boolean => dictionary(v) && string(v.aim) && isDayKey(v.from) && isDayKey(v.look) && string(v.change) && text(v.label) &&
  optional(v, ['exerciseId', 'was', 'routineId', 'way', 'pattern'], string) && optional(v, ['to'], number) && optional(v, ['asked'], isDayKey) &&
  (v.outcome === undefined || (dictionary(v.outcome) && string(v.outcome.how) && text(v.outcome.text) && isDayKey(v.outcome.day)));

const validTargetsWas = (v: unknown) => v === undefined || (dictionary(v) && Object.values(v).every((l) => Array.isArray(l) &&
  l.every((x) => dictionary(x) && isDayKey(x.to) && (x.value === null || number(x.value)))));

/** The plan's later fields (22 Dec): extra sessions, sports off or at a time, breaks, and the weeks before a change. */
function validPlanDetails(o: Record<string, unknown>): boolean {
  const list = (v: unknown, valid: (x: Record<string, unknown>) => boolean) => v === undefined || (Array.isArray(v) && v.every((x) => dictionary(x) && valid(x)));
  const times = (v: unknown) => v === undefined || (dictionary(v) && Object.values(v).every((x) => dictionary(x) && Object.values(x).every(isClock)));
  return (o.notTrained === undefined || (Array.isArray(o.notTrained) && o.notTrained.every(isDayKey))) && (o.apart === undefined || strings(o.apart)) &&
    list(o.extras, (x) => string(x.id) && isDayKey(x.date) && (string(x.routineId) !== string(x.activity)) && optional(x, ['time'], isClock) && optional(x, ['originDate'], isDayKey)) &&
    list(o.pauses, (x) => string(x.id) && isDayKey(x.from) && optional(x, ['to'], isDayKey) && optional(x, ['reason'], string)) &&
    list(o.sportOff, (x) => isDayKey(x.date) && string(x.type)) &&
    times(o.sportTimes) &&
    list(o.earlier, (x) => isDayKey(x.until) && (x.mode === 'weekly' || x.mode === 'rotation') && dictionary(x.weekly) &&
      Object.values(x.weekly).every((v) => v === null || string(v)) && dictionary(x.activities) && Object.values(x.activities).every(strings) && times(x.sportTimes));
}

const isWall = (v: unknown) => typeof v === 'string' && isDayKey(v.slice(0, 10)) && v[10] === 'T' && isClock(v.slice(11));
const validWeekdays = (v: unknown) => v === undefined || (Array.isArray(v) && v.length > 0 && v.every((d) => Number.isInteger(d) && d >= 0 && d <= 6));
const validAfter = (v: unknown) => dictionary(v) && string(v.what) && number(v.min) && optional(v, ['ends'], isClock) && (v.every === undefined || v.every === true);
const validEvent = (v: unknown) => dictionary(v) && text(v.title) && optional(v, ['place'], text) && ((isWall(v.start) && isWall(v.end)) || (isDayKey(v.start) && isDayKey(v.end))) && String(v.end) >= String(v.start);

/** Plain checks a record must pass before it is written (also used on restore and import). Returns the problem, or null. */
const validTimeZones = new Set<string>();
export function checkRecord(r: unknown): string | null {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return 'not an object';
  const o = r as Record<string, unknown>;
  if (typeof o.id !== 'string' || !o.id) return 'no id';
  if (!KINDS.includes(o.kind as Kind)) return `unknown kind ${String(o.kind)}`;
  for (const k of ['at', 'createdAt', 'updatedAt', 'rev', 'v'] as const) if (typeof o[k] !== 'number' || !Number.isFinite(o[k] as number)) return `${k} is not a number`;
  if (typeof o.tz !== 'string' || !o.tz) return 'no time zone';
  if (!validTimeZones.has(o.tz)) {
    try { new Intl.DateTimeFormat('en', { timeZone: o.tz }); validTimeZones.add(o.tz); } catch { return 'unknown time zone'; }
  }
  if (!SOURCES.includes(o.source as Source)) return 'unknown source';
  if (o.day !== undefined && !isDayKey(o.day)) return 'bad day';
  for (const [k, v] of Object.entries(o)) if (v === null) return `${k} is null`;
  for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && !Number.isFinite(v)) return `${k} is not a finite number`;
  if (!Number.isFinite(new Date(o.at as number).getTime())) return 'bad event time';
  if (o.deleted !== undefined && !(dictionary(o.deleted) && number(o.deleted.at) && string(o.deleted.by))) return 'bad deletion';
  if (o.builtFrom !== undefined && !(dictionary(o.builtFrom) && Object.values(o.builtFrom).every(string))) return 'bad source stamps';
  if (o.legacyImport !== undefined && !(dictionary(o.legacyImport) && string(o.legacyImport.source) && string(o.legacyImport.stamp))) return 'bad legacy import source';
  switch (o.kind) {
    case 'food':
      if (!string(o.name) || !string(o.meal) || !dictionary(o.portion) || !number(o.portion.amount) ||
        !['g', 'ml', 'piece', 'portion'].includes(String(o.portion.unit)) || !optional(o.portion, ['label', 'countWord'], text) || !numbers(o.nutrients) || (o.picked !== undefined && !['three', 'named'].includes(String(o.picked)))) return 'bad food or portion';
      break;
    case 'foodItem':
      if (!string(o.name) || !['own', 'recipe', 'meal'].includes(String(o.type)) || (o.per100 !== undefined && !numbers(o.per100))) return 'bad food item';
      break;
    case 'session':
      if (!string(o.name) || !['planned', 'active', 'paused', 'finished', 'abandoned', 'discarded'].includes(String(o.state)) ||
        !number(o.pausedMs) || !Array.isArray(o.events) || !o.events.every((v) => dictionary(v) && string(v.type) && number(v.at)) || !optional(o, ['durationSec'], number)) return 'bad workout';
      if (o.rest !== undefined && !(dictionary(o.rest) && number(o.rest.startedAt) && number(o.rest.endsAt) && number(o.rest.totalSec) &&
        optional(o.rest, ['afterSetId'], text) && optional(o.rest, ['pausedLeftMs'], number))) return 'bad rest timer';
      break;
    case 'slot':
      if (!string(o.sessionId) || !string(o.exerciseId) || !number(o.order)) return 'bad workout exercise';
      break;
    case 'set':
      if (!string(o.sessionId) || !string(o.slotId) || !number(o.order) || !['working', 'warmup'].includes(String(o.type)) ||
        (o.planned !== undefined && !numbers(o.planned)) ||
        (o.done !== undefined && !(dictionary(o.done) && number(o.done.at) &&
          Object.entries(o.done).every(([k, v]) => k === 'entered' ? validEntered(v) : number(v))))) return 'bad set';
      if (o.restAfter !== undefined && !(dictionary(o.restAfter) && number(o.restAfter.sec) && number(o.restAfter.planSec) && (o.restAfter.started === undefined || o.restAfter.started === true))) return 'bad rest';
      break;
    case 'exercise':
      if (!string(o.name) || !strings(o.muscles) || !strings(o.equipment) || !optional(o, ['nameDa', 'family', 'logType'], text) ||
        (o.aka !== undefined && !strings(o.aka)) || (o.variant !== undefined && !(dictionary(o.variant) && optional(o.variant, ['equipment', 'grip', 'angle', 'rom'], text)))) return 'bad custom exercise';
      break;
    case 'routine':
      if (!string(o.name) || !Array.isArray(o.items) || !o.items.every((v) => dictionary(v) && string(v.id) && string(v.exerciseId) &&
        optional(v, ['warmupSets', 'workingSets', 'repMin', 'repMax', 'restSec', 'targetDurationSec', 'targetDistanceM'], number) &&
        optional(v, ['note', 'supersetGroup'], text)) || !optional(o, ['basedOn'], string)) return 'bad routine';
      break;
    case 'plan':
      if (!dictionary(o.weekly) || !Object.values(o.weekly).every((v) => v === null || string(v)) ||
        !dictionary(o.rotation) || !strings(o.rotation.order) || !optional(o.rotation, ['pointer', 'perWeek', 'since'], number) || !strings(o.cleared) ||
        !dictionary(o.activities) || !Object.values(o.activities).every(strings) || !Array.isArray(o.overrides) ||
        !o.overrides.every((v) => dictionary(v) && isDayKey(v.date) && string(v.routineId) && optional(v, ['originDate'], isDayKey))) return 'bad plan';
      if (!validPlanDetails(o)) return 'bad plan';
      break;
    case 'memory':
      if (!string(o.text) || !isDayKey(o.validFrom) || !number(o.lastSeen) ||
        (o.exerciseIds !== undefined && !strings(o.exerciseIds)) || !optional(o, ['reviewAt', 'validUntil'], isDayKey) ||
        (o.was !== undefined && !(Array.isArray(o.was) && o.was.every((v) => dictionary(v) && text(v.text) && number(v.at)))) ||
        (o.goal !== undefined && !validGoal(o.goal)) || (o.focus !== undefined && !validFocus(o.focus))) return 'bad memory note';
      break;
    case 'settings':
      if ((o.body !== undefined && !(dictionary(o.body) && optional(o.body, ['birthYear', 'heightCm', 'goalWeightKg'], number) && optional(o.body, ['sex'], string))) ||
        !dictionary(o.units) || !optional(o.units, ['weight', 'distance', 'length'], text) || !numbers(o.targets) || !validTargetsWas(o.targetsWas) || !number(o.dayStartHour) || !number(o.weekStart) || (o.name !== undefined && typeof o.name !== 'string') || (o.coachFirst !== undefined && o.coachFirst !== 'off') || (o.trainAt !== undefined && !isClock(o.trainAt)) ||
        (o.weightSteps !== undefined && !(numbers(o.weightSteps) && Object.values(o.weightSteps as object).every((n) => n > 0)))) return 'bad settings';
      break;
    case 'coachItem': if (!string(o.stage) || typeof o.text !== 'string' || (o.checkIn !== undefined && !validCheckIn(o.checkIn)) || (o.trial !== undefined && !validTrial(o.trial))) return 'bad coach item'; break;
    case 'reminder':
      if (!text(o.text) || !(isWall(o.when) || validAfter(o.after)) || !validWeekdays(o.days) || (o.train !== undefined && o.train !== true)) return 'bad reminder';
      break;
    case 'onPhone':
      if (!['event', 'alarm'].includes(String(o.what)) || !validEvent(o) || !validWeekdays(o.days) || !optional(o, ['eventId'], string) || (o.was !== undefined && !validEvent(o.was)) || (o.off !== undefined && o.off !== true)) return 'bad calendar event';
      break;
    case 'lesson': if (o.about !== 'meal' || !['breakfast', 'lunch', 'dinner', 'snack'].includes(String(o.meal)) || !strings(o.foods) || !string(o.name) || !['now', 'ever'].includes(String(o.no))) return 'bad lesson'; break;
    case 'water': if (!number(o.ml)) return 'bad water amount'; break;
    case 'bodyweight': if (!number(o.kg) || !optional(o, ['entered'], validEntered)) return 'bad bodyweight'; break;
    case 'measurement': if (!number(o.cm) || !string(o.part) || !optional(o, ['entered'], validEntered)) return 'bad measurement'; break;
    case 'sleep':
      if (!number(o.start) || !number(o.end) || !optional(o, ['avgHr', 'arrivedAt'], number) || !optional(o, ['hcId', 'app'], string) ||
        (o.heart !== undefined && !(Array.isArray(o.heart) && o.heart.every((v) => v === null || number(v)))) ||
        (o.stageList !== undefined && !(Array.isArray(o.stageList) && o.stageList.every((v) => dictionary(v) && string(v.stage) && number(v.at) && number(v.min))))) return 'bad sleep';
      break;
    case 'healthDay':
      for (const k of ['steps', 'activeKcal', 'totalKcal', 'distanceM', 'floors', 'restHr', 'hrv', 'spo2', 'respRate', 'vo2max', 'weightKg', 'bodyFat', 'leanKg', 'bmr', 'sleepMin', 'deepMin', 'remMin', 'lightMin', 'awakeMin', 'sleepStart', 'sleepEnd', 'napOwnMin'])
        if (o[k] !== undefined && !number(o[k])) return 'bad health reading';
      if (o.stepsAt !== undefined && !(Array.isArray(o.stepsAt) && o.stepsAt.every((v) => Array.isArray(v) && v.length === 2 && v.every(number)))) return 'bad step readings';
      if ((o.sleepSaid !== undefined && o.sleepSaid !== true) || (o.sleepWas !== undefined && !(numbers(o.sleepWas) && number((o.sleepWas as { sleepMin?: unknown }).sleepMin)))) return 'bad health reading';
      break;
    case 'activity': if (!optional(o, ['durationSec'], number) || !string(o.type) || (o.notSame !== undefined && !strings(o.notSame))) return 'bad activity'; break;
  }
  return null;
}

export interface Planned { changes: Change[]; next: Map<string, Rec> }

/**
 * What these operations change, given the records as they are (`current`, keyed by id; absent = doesn't exist).
 * Throws EngineError when an operation can't apply (the whole action is then refused: all or nothing).
 * An update that changes nothing records nothing, which is what makes a double tap harmless.
 */
export function planOps(ops: Op[], current: Map<string, Rec | undefined>, ctx: Ctx): Planned {
  const next = new Map<string, Rec>();
  const get = (id: string) => (next.has(id) ? next.get(id) : current.get(id));
  const byId = new Map<string, Change>();
  const order: string[] = [];
  const note = (id: string, kind: Kind, before: Record<string, unknown> | undefined, after: Record<string, unknown>) => {
    const prev = byId.get(id);
    if (!prev) { byId.set(id, { id, kind, ...(before ? { before } : {}), after }); order.push(id); return; }
    // the same record touched twice in one action: keep the first "before" and the last "after"
    if (prev.before) for (const k of Object.keys(after)) if (!(k in prev.before)) prev.before[k] = before?.[k] ?? null;
    Object.assign(prev.after, after);
  };

  for (const op of ops) {
    if (op.op === 'put') {
      const r = structuredClone(op.record) as unknown as Rec;
      for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
      const cur = get(r.id);
      if (cur && op.when === 'absent') continue;
      // a copy keeps the stamp of the state it copies (derived.ts); a record without one gets this write's
      // an import reviving a record an Undo took back keeps the time it was first created, since Undo never puts
      // bookkeeping back; a restore writes the backup's record as it is (Codex, 3 Dec)
      const rec = { ...r, ...(cur && op.revive ? { createdAt: cur.createdAt } : {}), rev: (cur?.rev ?? 0) + 1, stamp: typeof r.stamp === 'string' && r.stamp ? r.stamp : ctx.actionId } as Rec;
      const bad = checkRecord(rec);
      if (bad) throw new EngineError('invalid', `${r.id}: ${bad}`);
      if (cur && cur.kind !== rec.kind) throw new EngineError('invalid', `${r.id}: kind changes`);
      const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
      const keys = [...new Set([...Object.keys(rec), ...Object.keys(cur ?? {})])].filter((k) => !BOOK.includes(k));
      const differs = keys.filter((k) => !cur || !deepEqual(cur[k] ?? null, rec[k] ?? null));
      if (cur && !differs.length) continue;
      // one that was deleted is written down whole, like a new one: its Undo hides it again, so it has to see any later change
      for (const k of cur?.deleted && !rec.deleted ? keys : differs) {
        if (cur) before[k] = cur[k] === undefined ? null : structuredClone(cur[k]);
        after[k] = rec[k] === undefined ? null : structuredClone(rec[k]);
      }
      next.set(rec.id, rec);
      note(rec.id, rec.kind, cur ? before : undefined, after);
      continue;
    }
    if (op.op === 'create') {
      const r = op.record as Record<string, unknown>;
      for (const f of ENGINE_FIELDS) if (f !== 'id' && f !== 'kind' && r[f] !== undefined) throw new EngineError('engineField', `create sets ${f}`);
      if (typeof r.id !== 'string' || !r.id) throw new EngineError('invalid', 'a new record needs an id');
      if (get(r.id)) throw new EngineError('exists', `${r.id} already exists`);
      const rec = { at: ctx.now, tz: ctx.tz, source: ctx.source, ...structuredClone(r), v: SCHEMA, createdAt: ctx.now, updatedAt: ctx.now, rev: 1, stamp: ctx.actionId } as unknown as Rec;
      for (const k of Object.keys(rec)) if (rec[k] === undefined) delete rec[k];
      const bad = checkRecord(rec);
      if (bad) throw new EngineError('invalid', `${r.id}: ${bad}`);
      next.set(rec.id, rec);
      const after: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rec)) if (!BOOK.includes(k)) after[k] = structuredClone(v);
      note(rec.id, rec.kind, undefined, after);
      continue;
    }
    const cur = get(op.id);
    if (!cur && op.op === 'delete' && op.ifExists) continue;
    if (!cur) throw new EngineError('missing', `${op.id} doesn't exist`);
    if (op.op === 'update' && op.ifMatches && Object.entries(op.ifMatches).some(([field, expected]) => !deepEqual(cur[field], expected))) continue;
    if (op.op === 'update' && op.ifUnset !== undefined && cur[op.ifUnset] !== undefined) continue;
    // Checked against the stored revision inside the write transaction, including edits from another tab.
    if (op.ifRev !== undefined && cur.rev !== op.ifRev) throw new EngineError('stale', `${op.id} has changed since this edit was prepared`);
    let set: Record<string, unknown>;
    if (op.op === 'delete') {
      if (cur.deleted) continue; // already deleted: nothing to do
      set = { deleted: { at: ctx.now, by: ctx.actionId } };
    } else {
      if (cur.deleted && !('deleted' in op.set)) throw new EngineError('deleted', `${op.id} is deleted`);
      for (const f of [...ENGINE_FIELDS, 'createdAt']) if (f in op.set) throw new EngineError('engineField', `update sets ${f}`);
      set = op.set;
      if (op.target) {
        const { key, before, value } = op.target;
        const targets = cur.targets as Settings['targets'];
        if (cur.kind !== 'settings' || targets[key] !== before) throw new EngineError('stale', 'that target changed');
        const { [key]: _was, ...rest } = targets, today = dayKeyAt(ctx.now, ctx.tz, cur.dayStartHour as number);
        set = { ...set, targets: value === null ? rest : { ...rest, [key]: value }, targetsWas: noteTarget(cur as unknown as Settings, key, today) };
      }
    }
    const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(set)) {
      const nv = v === undefined ? null : v;
      if (deepEqual(cur[k] ?? null, nv)) continue;
      before[k] = cur[k] === undefined ? null : structuredClone(cur[k]);
      after[k] = structuredClone(nv);
    }
    if (!Object.keys(after).length) continue;
    const rec = setFields(cur, after, ctx);
    const bad = checkRecord(rec);
    if (bad) throw new EngineError('invalid', `${op.id}: ${bad}`);
    // one that is back is written down whole, for the same reason as in `put`
    if (cur.deleted && !rec.deleted) for (const k of Object.keys(rec)) if (!BOOK.includes(k) && !(k in after)) { before[k] = structuredClone(cur[k]); after[k] = structuredClone(rec[k]); }
    next.set(rec.id, rec);
    note(rec.id, rec.kind, before, after);
  }
  return { changes: order.map((id) => byId.get(id)!), next };
}

/** What the action left, with a water goal the app itself has read in litres since (importOld.ts `mendWaterGoal`): that is no change of the person's, so it doesn't stop the Undo of the file. */
function mended<T>(field: string, left: T, now: unknown): T {
  const was = field === 'targets' ? (left as { waterMl?: number } | undefined)?.waterMl : undefined;
  return was !== undefined && waterGoalMl(was) !== was && (now as { waterMl?: number } | undefined)?.waterMl === waterGoalMl(was) ? { ...left, waterMl: waterGoalMl(was) } : left;
}

/** Fields of Settings that hold several settings each: a change to one only owns that key, for verification and Undo. */
const SHARED = ['targets', 'targetsWas', 'units', 'body', 'weightSteps'];
export function changedKeys(change: Change, field: string): string[] | undefined {
  // a field the record didn't have yet (`body`) reads as empty
  if (change.kind !== 'settings' || !SHARED.includes(field) || !change.before || !(field in change.before) || !change.after[field]) return;
  const before = (change.before[field] ?? {}) as Record<string, unknown>;
  const after = change.after[field] as Record<string, unknown>;
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => !deepEqual(before[key], after[key]));
}

export interface Conflict { id: string; field: string; expected: unknown; actual: unknown }

/**
 * The Undo of `action`, given the records now. Undo puts back only the fields the action changed, and only if each still
 * holds the value the action left; anything changed since is a conflict. A record the action created is soft-deleted.
 * With `skipConflicts`, records with a conflict are left alone and the rest is undone. `hold`: records it must leave
 * because something that stays needs them (`heldBack`).
 */
export function planUndo(action: Action, current: Map<string, Rec | undefined>, ctx: Ctx, skipConflicts = false, hold?: ReadonlySet<string>): Planned & { conflicts: Conflict[] } {
  if (action.undoneBy) throw new EngineError('alreadyUndone', 'already undone');
  const conflicts: Conflict[] = [];
  const ops: Op[] = [];
  for (const ch of [...action.changes].reverse()) {
    const cur = current.get(ch.id);
    const mine: Conflict[] = [];
    // The Coach's note of what a change was for, looked at since, never stands in the way of taking the change back.
    if (ch.kind === 'coachItem' && ch.after.trial) {
      // it wasn't there before, or was put away then: a backup put back takes it away again (OnePlus, 27 Dec: one record too many)
      if (cur && !cur.deleted && (!ch.before || ch.before.deleted)) ops.push({ op: 'delete', id: ch.id });
      else if (cur && !cur.deleted && deepEqual(cur.trial, ch.after.trial)) ops.push({ op: 'update', id: ch.id, set: { trial: ch.before!.trial } });
      continue;
    }
    // The Coach's first target may create default settings. A later target or profile edit must survive Undo.
    if (!ch.before && ch.kind === 'settings' && action.type === 'coach.set_target' && cur && !cur.deleted && cur.rev > 1) {
      const written = ch.after.targets as Record<string, number>;
      const targets = { ...(cur.targets as Record<string, number>) };
      for (const [key, value] of Object.entries(written)) {
        if (targets[key] !== value) mine.push({ id: ch.id, field: 'targets.' + key, expected: value, actual: targets[key] });
        else delete targets[key];
      }
      if (mine.length) conflicts.push(...mine);
      else ops.push({ op: 'update', id: ch.id, set: { targets } });
      continue;
    }
    if (!cur) { mine.push({ id: ch.id, field: '*', expected: 'exists', actual: 'missing' }); }
    else if (hold?.has(ch.id)) { mine.push({ id: ch.id, field: '*', expected: 'unused', actual: 'used' }); }
    else if (cur.deleted && !('deleted' in ch.after)) { mine.push({ id: ch.id, field: 'deleted', expected: null, actual: cur.deleted }); }
    else {
      // Undoing a creation also stops when a field was added since (a set created empty, then ticked as done), and so does
      // undoing a record written over a deleted one (it says its id: planOps `put`)
      const whole = !ch.before || ch.after.id !== undefined;
      const fields = (!whole ? Object.keys(ch.after) : [...new Set([...Object.keys(ch.after), ...Object.keys(cur), 'deleted'])])
        .filter((k) => !(ENGINE_FIELDS as readonly string[]).includes(k));
      for (const f of fields) {
        const keys = whole ? undefined : changedKeys(ch, f);
        if (keys) {
          const saved = ch.after[f] as Record<string, unknown>;
          const actual = (cur[f] ?? {}) as Record<string, unknown>;
          for (const key of keys) if (!deepEqual(actual[key], mended(f, saved, actual)[key])) mine.push({ id: ch.id, field: `${f}.${key}`, expected: saved[key], actual: actual[key] });
        } else if (!deepEqual(cur[f] ?? null, mended(f, ch.after[f], cur[f]) ?? null)) mine.push({ id: ch.id, field: f, expected: ch.after[f] ?? null, actual: cur[f] ?? null });
      }
    }
    // before 22 Dec one brought back was written down in part: anything that happened to it since counts
    if (cur && !mine.length && ch.before?.deleted && !ch.after.deleted && ch.after.id === undefined && (cur.updatedAt as number) > action.at) mine.push({ id: ch.id, field: '*', expected: 'unchanged', actual: 'changed' });
    if (mine.length) { conflicts.push(...mine); continue; }
    // engine bookkeeping (version, created time) is never put back by Undo: it describes the record, not the change
    const back = ch.before ? Object.fromEntries(Object.entries(ch.before).filter(([k]) => !(ENGINE_FIELDS as readonly string[]).includes(k))) : null;
    for (const field of back && cur ? SHARED : []) {
      const keys = changedKeys(ch, field);
      if (!keys) continue;
      const prior = (back![field] ?? {}) as Record<string, unknown>;
      const merged = { ...(cur![field] as Record<string, unknown>) };
      for (const key of keys) { if (key in prior) merged[key] = prior[key]; else delete merged[key]; }
      back![field] = merged;
    }
    if (back && !Object.keys(back).length) continue;
    ops.push(back ? { op: 'update', id: ch.id, set: back } : { op: 'delete', id: ch.id });
  }
  if (conflicts.length && !skipConflicts) return { changes: [], next: new Map(), conflicts };
  return { ...planOps(ops, current, ctx), conflicts };
}

/**
 * What undoing an import or a restore may not take away, because something that stays needs it: the exercise of a workout
 * or routine made since, a routine on the plan or in a workout still to do, and all of a workout it brought as soon as
 * any part of it stays. `since`: the records something later touched, and what in them.
 */
export function heldBack(action: Action, records: Map<string, Rec>, ctx: Ctx, since: ReadonlyMap<string, ReadonlySet<string>>): Set<string> {
  const hold = new Set<string>();
  const touched = new Map(action.changes.map((c) => [c.id, records.get(c.id)]));
  // sets done under an exercise that this action put in another's place belong to it
  const sets = [...records.values()].filter((r) => r.kind === 'set' && !r.deleted && since.has(r.id));
  for (const c of action.changes) if (c.kind === 'slot' && c.before && c.after.exerciseId !== undefined && sets.some((r) => r.slotId === c.id)) hold.add(c.id);
  // nor does a set they changed since go back under another exercise
  const exercise = (id: unknown) => records.get(id as string)?.exerciseId;
  for (const c of action.changes) if (c.kind === 'set' && c.before?.slotId && c.after.slotId && since.has(c.id) && exercise(c.before.slotId) !== exercise(c.after.slotId)) hold.add(c.id);
  // or come back under a slot they gave another exercise
  for (const c of action.changes) if (c.kind === 'set' && c.before && !c.before.deleted && c.after.deleted && since.get(records.get(c.id)?.slotId as string)?.has('exerciseId')) hold.add(c.id);
  // nor may a workout go back to another day without a set added to it since
  for (const c of action.changes) if (c.kind === 'session' && c.before?.day && c.after.day && sets.some((r) => r.sessionId === c.id && !touched.has(r.id))) {
    for (const x of action.changes) if (x.id === c.id || records.get(x.id)?.sessionId === c.id) hold.add(x.id);
  }
  const newDay = action.changes.some((c) => c.kind === 'settings' && c.after.dayStartHour !== undefined);
  const brought = new Set(action.changes.filter((c) => c.kind === 'session' && (!c.before || c.before.deleted)).map((c) => c.id));
  for (;;) {
    const { next } = planUndo(action, touched, ctx, true, hold);
    const going = new Set([...next.values()].filter((r) => r.deleted && !records.get(r.id)?.deleted).map((r) => r.id));
    const before = hold.size;
    // a new day start that stays keeps what moved with it
    if (newDay && ![...next.values()].some((r) => r.kind === 'settings')) for (const c of action.changes) if (Object.keys(c.after).join() === 'day') hold.add(c.id);
    // a workout that stays on its new day keeps its parts there
    for (const c of action.changes) if (c.kind === 'session' && c.before?.day && c.after.day && !next.has(c.id)) {
      for (const x of action.changes) if (x.after.day && records.get(x.id)?.sessionId === c.id) hold.add(x.id);
    }
    // and one with a part that stays on it stays with that part
    const as = (id: string) => next.get(id) ?? records.get(id);
    for (const c of action.changes) if (c.kind === 'session' && c.before?.day && c.after.day && next.has(c.id)) {
      const days = action.changes.filter((x) => x.after.day && records.get(x.id)?.sessionId === c.id);
      if (days.some((x) => !as(x.id)!.deleted && as(x.id)!.day === c.after.day)) for (const x of [c, ...days]) hold.add(x.id);
    }
    // an exercise that stays another one keeps what was done with it
    for (const c of action.changes) if (c.kind === 'slot' && c.before && c.after.exerciseId !== undefined && !next.has(c.id)) {
      for (const x of action.changes) if (x.kind === 'set' && (x.before?.done || (x.before && x.after.deleted)) && records.get(x.id)?.slotId === c.id) hold.add(x.id);
    }
    // a part of a workout, or an exercise, they deleted since has nowhere to come back to
    const there = (id: unknown) => { const r = next.get(id as string) ?? records.get(id as string); return !!r && !r.deleted; };
    for (const r of next.values()) if ((r.kind === 'slot' || r.kind === 'set') && !r.deleted && (records.get(r.id)?.deleted || r.slotId !== records.get(r.id)?.slotId) && !(there(r.sessionId) && (r.kind === 'slot' || there(r.slotId)))) hold.add(r.id);
    // nor does the week go back to a routine they deleted since
    const week = next.get('plan'), is = records.get('plan');
    if (week && !week.deleted) for (const r of records.values()) if (r.kind === 'routine' && !there(r.id) && planUses(week, r.id) && !(is && planUses(is, r.id))) hold.add('plan');
    if (!going.size && hold.size === before) return hold;
    const need = (id: unknown) => { if (typeof id === 'string' && going.has(id)) hold.add(id); };
    for (const was of records.values()) {
      const r = next.get(was.id) ?? was;
      if (r.deleted) continue;
      for (const id of uses(r as unknown as AnyRecord)) need(id);
      if (r.kind === 'plan') for (const id of going) if (records.get(id)?.kind === 'routine' && planUses(r, id)) hold.add(id);
    }
    for (const id of going) { const r = records.get(id)!; if ((r.kind === 'slot' || r.kind === 'set') && brought.has(r.sessionId as string) && !going.has(r.sessionId as string)) hold.add(id); }
    if (hold.size === before) return hold;
  }
}
/**
 * What undoing any other change may not take away (Codex, 24 Dec): the workout and the exercise a set he did since belongs
 * to, and an own exercise or a routine something else uses now. `records`: all that could need them.
 */
export function neededSince(action: Action, records: Iterable<Rec>, ctx: Ctx): Set<string> {
  const all = new Map([...records].map((r) => [r.id, r])), hold = new Set<string>();
  for (;;) {
    const { next } = planUndo(action, all, ctx, true, hold), before = hold.size;
    const as = (id: unknown) => next.get(id as string) ?? all.get(id as string);
    const stays = (id: unknown) => { const r = as(id); return !!r && !r.deleted; };
    const need = (id: unknown) => { if (next.get(id as string)?.deleted && !all.get(id as string)?.deleted) hold.add(id as string); };
    for (const { id } of all.values()) {
      const r = as(id)!;
      if (r.deleted) continue;
      // a set nobody did, or an exercise with none done, is nothing to keep a workout for
      if (r.kind === 'set' ? r.done : r.kind !== 'slot' || stays(r.sessionId)) for (const x of uses(r as unknown as AnyRecord)) need(x);
      if (r.kind === 'plan') for (const x of next.keys()) if (planUses(r, x)) need(x);
    }
    if (hold.size === before) return hold;
  }
}
/** The swapped exercise a set was done on since (`since`: the actions saved after it): going back would put that set under the old one. */
export const doneOnSwapped = (action: Action, records: Map<string, Rec | undefined>, since: Action[]): string | undefined =>
  action.changes.find((c) => c.kind === 'slot' && c.before && !c.before.deleted && c.after.exerciseId !== undefined && since.some((a) => a.changes.some((x) =>
    x.kind === 'set' && x.after.done && !x.before?.done && ((r) => !!r?.done && !r.deleted && r.slotId === c.id)(records.get(x.id)))))?.id;

/**
 * The records this one can't do without (the plan's routines apart, since how far back they count differs: `planned`). A
 * finished workout keeps its own name, and food its own numbers, so neither needs what it was made from.
 */
export function uses(r: AnyRecord): string[] {
  switch (r.kind) {
    case 'slot': return [r.sessionId, r.exerciseId];
    case 'set': return [r.sessionId, r.slotId];
    case 'session': return r.routineId && ['planned', 'active', 'paused'].includes(r.state) ? [r.routineId] : [];
    case 'routine': return [...r.items.map((i) => i.exerciseId), ...(r.basedOn ? [r.basedOn] : [])];
    case 'memory': return [...(r.exerciseIds ?? []), ...(r.previousScheduleId ? [r.previousScheduleId] : [])];
    default: return [];
  }
}
const planUses = (p: Record<string, unknown>, id: string) => [p.weekly, p.rotation, p.overrides, p.extras].some((x) => JSON.stringify(x ?? null).includes(JSON.stringify(id)));
