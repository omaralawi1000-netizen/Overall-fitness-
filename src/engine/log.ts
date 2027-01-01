/**
 * Logging and fixing by hand: weigh-ins, water and body measurements here, sport in logActivity.ts, workouts in
 * logWorkout.ts. Plain words: docs/engine/LOGGING.md.
 *
 * Every function is pure: it takes the records as they are at the tap and gives back one action for `engine.run()`, so
 * one tap is one line in the history with one Undo. When it can't be done it says why (`why`), in a word the screen turns
 * into a sentence, and nothing is written. What the person didn't say stays out of the record: unknown, never zero.
 */
import type { ActionInput } from './engine';
import type { Activity, AnyRecord, Bodyweight, HealthDay, Measurement, Session, Settings, Water } from './model';
import { sportIn } from './parse/sport';
import type { NewRecord, Op } from './plan';
import { addDays, dayKeyAt, wallClock } from './time';
import { cmToDisplay, displayToCm, displayToKg, fmtNum, kgToDisplay, type LengthUnit, type WeightUnit } from './units';
import { deepEqual, newId } from './util';
import { momentOn, placeOn, resolveWhen, type Clock, type Moment, type When, type WhenProblem } from './when';
import { sessionDay } from './workout';
import { knownNights, saidNight } from '../health/sleep';

export interface LogCtx {
  /** engine.allRecords() at the tap */
  records: AnyRecord[];
  now: number;
  /** the phone's time zone now */
  tz: string;
  /** the language of the history line; default English */
  lang?: 'en' | 'da';
}

/**
 * missing: that entry is gone · same: nothing would change · empty: nothing was given · open: that workout is still
 * running · measure: that exercise is counted another way · unknownExercise · name: an "other" activity needs a name.
 */
export type Why = WhenProblem | 'badNumber' | 'empty' | 'missing' | 'same' | 'open' | 'measure' | 'unknownExercise' | 'name';
export type Refused = { ok: false; why: Why; field?: string };
/** `id`: the record it made or changed. */
export type Logged = { ok: true; id: string; action: ActionInput } | Refused;

/**
 * `key`: make one with newId() when the sheet opens and pass it on Save. A double tap then saves once: the second is the
 * same action, which the engine leaves alone. Leave it out where every tap means another one (a "+ glass" button).
 */
export interface Once { key?: string }

export const no = (why: Why, field?: string): Refused => ({ ok: false, why, ...(field ? { field } : {}) });
export const words = (c: LogCtx) => (en: string, da: string) => (c.lang === 'da' ? da : en);
export const settingsIn = (records: AnyRecord[]) => records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
export const dayStartOf = (c: LogCtx) => settingsIn(c.records)?.dayStartHour ?? 0;
export const dayOfRecord = (r: AnyRecord, dayStart: number) => r.day ?? dayKeyAt((r.kind === 'activity' ? r.startAt : undefined) ?? r.at, r.tz, dayStart);
export const within = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;
export const whenIn = (c: LogCtx, w: When = {}, lengthSec?: number) => resolveWhen(w, { now: c.now, tz: c.tz, dayStart: dayStartOf(c), lengthSec });

export function find<K extends AnyRecord['kind']>(c: LogCtx, id: string, kind: K): Extract<AnyRecord, { kind: K }> | undefined {
  const r = c.records.find((x) => x.id === id);
  return r && r.kind === kind && !r.deleted ? (r as Extract<AnyRecord, { kind: K }>) : undefined;
}
/** One action that changes records, or `same` when it would change nothing. */
export function change(id: string, type: string, label: string, ops: Op[]): Logged {
  return ops.length ? { ok: true, id, action: { type, label, ops } } : no('same');
}
/** The fields of `set` that differ from the record (null = take the field off). */
export function changed<R extends object>(rec: R, set: Record<string, unknown>): Record<string, unknown> {
  const cur = rec as Record<string, unknown>;
  return Object.fromEntries(Object.entries(set).filter(([k, v]) => v !== undefined && !deepEqual(cur[k] ?? null, v)));
}

const place = (c: LogCtx, m: Moment) => ({ at: m.at, tz: c.tz, day: m.day, ...(m.known === 'day' ? { dateOnly: true as const } : {}) });

/** When, in a fix. `start: null`: the time isn't known after all. */
export interface WhenFix { day?: string; start?: Clock | null }

/** Move an entry to another day or time. A new day without a time makes the time unknown: it was never said for that day. */
function moved(c: LogCtx, rec: Bodyweight | Water | Measurement, w: WhenFix | undefined): Record<string, unknown> | Refused {
  const dayStart = dayStartOf(c), was = dayOfRecord(rec, dayStart);
  if (!w || (w.start === undefined && (w.day === undefined || w.day === was))) return {};
  const day = w.day ?? was;
  if (!w.start && day === was && rec.dateOnly) return {};
  const p = placeOn(day, w.start ?? undefined, rec.tz, { now: c.now, dayStart });
  if ('why' in p) return no(p.why);
  return { at: p.at, day, dateOnly: w.start ? null : true, ...(rec.kind === 'bodyweight' ? { dateOnlyOrder: null } : {}) };
}

// ── weigh-ins ────────────────────────────────────────────

const weightUnit = (c: LogCtx, u?: WeightUnit) => u ?? settingsIn(c.records)?.units.weight ?? 'kg';
const lengthUnit = (c: LogCtx, u?: LengthUnit) => u ?? settingsIn(c.records)?.units.length ?? 'cm';
/** Kilos as stored: two decimals, and what was typed beside them when it was pounds. */
export function readKg(value: number, unit: WeightUnit): { kg: number; entered: { value: number; unit: string } | null } {
  return { kg: Math.round(displayToKg(value, unit) * 100) / 100, entered: unit === 'lb' ? { value, unit } : null };
}
function bodyKg(c: LogCtx, value: number, unit?: WeightUnit) {
  const r = readKg(value, weightUnit(c, unit));
  return within(r.kg, 30, 300) ? r : undefined;
}
/** "82.5 kg", or "180 lb" the way it was typed. */
export function kgWords(c: LogCtx, kg: number, entered?: { value: number; unit: string } | null): string {
  const u = entered?.unit === 'lb' ? 'lb' : 'kg';
  return `${fmtNum(entered?.value ?? kgToDisplay(kg, u), c.lang ?? 'en', 2)} ${u}`;
}

/** A weigh-in. `unit` is the unit on the screen; default the person's own. */
export function logWeight(c: LogCtx, o: { value: number; unit?: WeightUnit; when?: When } & Once): Logged {
  const w = bodyKg(c, o.value, o.unit);
  if (!w) return no('badNumber', 'value');
  const m = whenIn(c, o.when);
  if ('why' in m) return no(m.why);
  const key = o.key ?? newId(), id = `bw${key}`;
  const record = { id, kind: 'bodyweight', kg: w.kg, ...(w.entered ? { entered: w.entered } : {}), ...place(c, m) } as NewRecord;
  return { ok: true, id, action: { id: `log.${id}`, type: 'weight.log', label: `${words(c)('Weighed', 'Vejede')} ${kgWords(c, w.kg, w.entered)}`, ops: [{ op: 'create', record }] } };
}

export function fixWeight(c: LogCtx, id: string, o: { value?: number; unit?: WeightUnit; when?: WhenFix }): Logged {
  const rec = find(c, id, 'bodyweight');
  if (!rec) return no('missing');
  const w = o.value === undefined ? undefined : bodyKg(c, o.value, o.unit);
  if (o.value !== undefined && !w) return no('badNumber', 'value');
  const m = moved(c, rec, o.when);
  if ('why' in m) return m as Refused;
  const set = changed(rec, { ...(w ?? {}), ...m });
  const label = `${words(c)('Changed the weigh-in to', 'Rettede vejningen til')} ${w ? kgWords(c, w.kg, w.entered) : kgWords(c, rec.kg, rec.entered)}`;
  return change(id, 'weight.fix', label, Object.keys(set).length ? [{ op: 'update', id, set, ifRev: rec.rev }] : []);
}

const SLIP_MS = 3_600_000;
/**
 * The number set on Home's wheel, for now. Set again within the hour, the one before it was a slip and is put right: left
 * standing, it would be that day's weight in every trend from tomorrow. Later the same day it is a weigh-in of its own. What the
 * real scales sent, and another day's, is never written over.
 */
export function onTheScales(c: LogCtx, o: { value: number; unit?: WeightUnit }): Logged {
  const dayStart = dayStartOf(c), today = dayKeyAt(c.now, c.tz, dayStart);
  const own = c.records.filter((r): r is Bodyweight => r.kind === 'bodyweight' && !r.deleted && !r.dateOnly && !r.hcId &&
    r.at <= c.now && c.now - r.at < SLIP_MS && dayOfRecord(r, dayStart) === today);
  const slip = own.length ? own.reduce((a, b) => (b.at >= a.at ? b : a)) : undefined;
  return slip ? fixWeight(c, slip.id, o) : logWeight(c, o);
}

// ── water ────────────────────────────────────────────────

const goodMl = (ml: number) => within(ml, 10, 5000);
export function logWater(c: LogCtx, o: { ml: number; when?: When } & Once): Logged {
  if (!goodMl(o.ml)) return no('badNumber', 'ml');
  const m = whenIn(c, o.when);
  if ('why' in m) return no(m.why);
  const id = `w${o.key ?? newId()}`, ml = Math.round(o.ml);
  return { ok: true, id, action: { id: `log.${id}`, type: 'water.log', label: `${words(c)('Water', 'Vand')} ${fmtNum(ml, c.lang ?? 'en', 0)} ml`, ops: [{ op: 'create', record: { id, kind: 'water', ml, ...place(c, m) } as NewRecord }] } };
}

/**
 * The glasses to offer for one tap, his most used first: what he logged at least twice of the last thirty, then the
 * usual sizes (old Aven's). Three of them; the first is the one for a single button.
 */
export function glasses(records: AnyRecord[]): number[] {
  const last = records.filter((r): r is Water => r.kind === 'water' && !r.deleted).sort((a, b) => b.at - a.at).slice(0, 30), times = new Map<number, number>();
  for (const w of last) times.set(w.ml, (times.get(w.ml) ?? 0) + 1);
  // a tie keeps the order they came in: the latest first
  const own = [...times].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).map(([ml]) => ml);
  return [...new Set([...own, 250, 500, 150])].slice(0, 3);
}

export function fixWater(c: LogCtx, id: string, o: { ml?: number; when?: WhenFix }): Logged {
  const rec = find(c, id, 'water');
  if (!rec) return no('missing');
  if (o.ml !== undefined && !goodMl(o.ml)) return no('badNumber', 'ml');
  const m = moved(c, rec, o.when);
  if ('why' in m) return m as Refused;
  const ml = o.ml === undefined ? rec.ml : Math.round(o.ml);
  const set = changed(rec, { ml, ...m });
  return change(id, 'water.fix', `${words(c)('Changed the water to', 'Rettede vandet til')} ${fmtNum(ml, c.lang ?? 'en', 0)} ml`, Object.keys(set).length ? [{ op: 'update', id, set, ifRev: rec.rev }] : []);
}

// ── body measurements ────────────────────────────────────

export type BodyPart = Measurement['part'];
export const BODY_PARTS: Record<BodyPart, { en: string; da: string }> = {
  waist: { en: 'Waist', da: 'Talje' }, chest: { en: 'Chest', da: 'Bryst' }, hips: { en: 'Hips', da: 'Hofter' },
  arm: { en: 'Arm', da: 'Arm' }, thigh: { en: 'Thigh', da: 'Lår' }, neck: { en: 'Neck', da: 'Hals' },
};
function readCm(c: LogCtx, value: number, unit?: LengthUnit) {
  const u = lengthUnit(c, unit), cm = Math.round(displayToCm(value, u) * 100) / 100;
  return within(cm, 10, 300) ? { cm, entered: u === 'in' ? { value, unit: u } : null } : undefined;
}
const cmWords = (c: LogCtx, m: { cm: number; entered?: { value: number; unit: string } | null }) => {
  const u = m.entered?.unit === 'in' ? 'in' : 'cm';
  return `${fmtNum(m.entered?.value ?? cmToDisplay(m.cm, u), c.lang ?? 'en', 1)} ${u}`;
};

/** One or more measurements taken together: one action, one Undo. A part left out isn't written at all. */
export function logMeasurements(c: LogCtx, o: { values: Partial<Record<BodyPart, number>>; unit?: LengthUnit; when?: When } & Once): Logged {
  const given = (Object.keys(BODY_PARTS) as BodyPart[]).filter((p) => o.values[p] !== undefined);
  if (!given.length) return no('empty');
  const m = whenIn(c, o.when);
  if ('why' in m) return no(m.why);
  const id = `ms${o.key ?? newId()}`, t = words(c);
  const ops: Op[] = [], said: string[] = [];
  for (const part of given) {
    const r = readCm(c, o.values[part]!, o.unit);
    if (!r) return no('badNumber', part);
    ops.push({ op: 'create', record: { id: `${id}.${part}`, kind: 'measurement', part, cm: r.cm, ...(r.entered ? { entered: r.entered } : {}), ...place(c, m) } as NewRecord });
    said.push(`${t(BODY_PARTS[part].en, BODY_PARTS[part].da)} ${cmWords(c, r)}`);
  }
  return { ok: true, id: `${id}.${given[0]}`, action: { id: `log.${id}`, type: 'measurement.log', label: said.join(', '), ops } };
}

export function fixMeasurement(c: LogCtx, id: string, o: { value?: number; unit?: LengthUnit; when?: WhenFix }): Logged {
  const rec = find(c, id, 'measurement');
  if (!rec) return no('missing');
  const r = o.value === undefined ? undefined : readCm(c, o.value, o.unit);
  if (o.value !== undefined && !r) return no('badNumber', 'value');
  const m = moved(c, rec, o.when);
  if ('why' in m) return m as Refused;
  const set = changed(rec, { ...(r ?? {}), ...m });
  const label = `${words(c)(`Changed ${BODY_PARTS[rec.part].en.toLowerCase()} to`, `Rettede ${BODY_PARTS[rec.part].da.toLowerCase()} til`)} ${cmWords(c, r ?? rec)}`;
  return change(id, 'measurement.fix', label, Object.keys(set).length ? [{ op: 'update', id, set, ifRev: rec.rev }] : []);
}

// ── a night ──────────────────────────────────────────────

const goodNight = (min: number) => within(min, 10, 18 * 60);
/** "7 h 30 min" */
export const sleepWords = (c: LogCtx, min: number) => `${Math.floor(min / 60)} ${words(c)('h', 't')}${min % 60 ? ` ${min % 60} min` : ''}`;
/** What every record has, whatever it says. */
const ENVELOPE: ReadonlySet<string> = new Set(['id', 'kind', 'v', 'at', 'tz', 'day', 'dateOnly', 'source', 'createdAt', 'updatedAt', 'rev', 'stamp', 'legacyImport', 'deleted', 'builtFrom']);
/** The night old Aven brought, before the person says otherwise: kept beside what they say. */
const had = (r: HealthDay): HealthDay['sleepWas'] => (r.sleepMin === undefined || saidNight(r) ? undefined
  : { sleepMin: r.sleepMin, ...(r.sleepStart !== undefined ? { sleepStart: r.sleepStart } : {}), ...(r.sleepEnd !== undefined ? { sleepEnd: r.sleepEnd } : {}) });
/**
 * How long somebody slept, in their own words, on the day they got up: one number a day, beside what the watch has, and it
 * always wins (src/health/sleep.ts). `null` takes it away again. `napMin`: how many of the minutes were a nap. A nap goes
 * beside the night and never stands in for it; told alone, it goes on top of the naps they told before.
 * The day is the calendar's, as for every night: up at 03:45 with a day start of four is this morning. Without a day it is
 * that morning once its night is there, else the day the app is on.
 */
export function logSleep(c: LogCtx, o: { minutes: number | null; day?: string; napMin?: number; /** when they fell asleep and got up, in minutes after midnight */ from?: { asleep: number; up: number } }): Logged {
  if (o.minutes !== null && !goodNight(o.minutes)) return no('badNumber', 'minutes');
  const day = o.day ?? knownNights(c.records, { today: dayKeyAt(c.now, c.tz, dayStartOf(c)), now: c.now, tz: c.tz }).today;
  const m = resolveWhen({ day }, { now: c.now, tz: c.tz, dayStart: 0 });
  if ('why' in m) return no(m.why);
  const rec = c.records.filter((r): r is HealthDay => r.kind === 'healthDay' && !r.deleted && r.day === m.day).sort((a, b) => a.updatedAt - b.updatedAt).at(-1), t = words(c);
  if (o.minutes === null) {
    if (!rec?.sleepSaid) return no('missing');
    // the night old Aven had stands there again; a day that held nothing but this night goes with it; its times mean nothing without it
    const was = rec.sleepWas;
    const only = !was && Object.keys(rec).every((k) => ENVELOPE.has(k) || k === 'sleepMin' || k === 'sleepSaid' || k === 'sleepStart' || k === 'sleepEnd');
    return change(rec.id, 'sleep.delete', t('Deleted the sleep', 'Slettede søvnen'), [only ? { op: 'delete', id: rec.id, ifRev: rec.rev }
      : { op: 'update', id: rec.id, ifRev: rec.rev, set: { sleepSaid: null, ...(rec.sleepStart !== undefined ? { sleepStart: null } : {}), ...(rec.sleepEnd !== undefined ? { sleepEnd: null } : {}), ...(was ? { ...was, sleepWas: null } : { sleepMin: null }) } }]);
  }
  const at = (min: number, day: string) => momentOn(day, { h: Math.floor(min / 60), min: min % 60 }, c.tz), f = o.from;
  const times = f ? { sleepStart: at(f.asleep, f.asleep > f.up ? addDays(m.day, -1) : m.day), sleepEnd: at(f.up, m.day) } : undefined;
  const nap = Math.round(o.napMin ?? 0), read = Math.round(o.minutes), onTheClock = f && (f.up - f.asleep + 1440) % 1440;
  // counted from the two times on the clock, the night the clocks change is an hour off
  const minutes = times && read - nap === onTheClock ? Math.round((times.sleepEnd - times.sleepStart) / 60_000) + nap : read;
  const night = minutes - nap, label = `${t('Slept', 'Sov')} ${sleepWords(c, minutes)}`;
  const told = { ...(night > 0 ? { sleepMin: night, sleepSaid: true as const, ...times, ...(rec && had(rec) ? { sleepWas: had(rec) } : {}) } : {}), ...(nap ? { napOwnMin: nap + (night > 0 ? 0 : rec?.napOwnMin ?? 0) } : {}) };
  if (!rec) {
    // the day's own record, the watch's numbers go in it too; one an Undo took back keeps its id to itself
    const own = `health:${m.day}`, id = c.records.some((r) => r.id === own) ? `hd${newId()}` : own;
    return { ok: true, id, action: { type: 'sleep.log', label, ops: [{ op: 'create', record: { id, kind: 'healthDay', ...told, ...place(c, m) } as NewRecord }] } };
  }
  const set = changed(rec, told);
  return change(rec.id, 'sleep.log', label, Object.keys(set).length ? [{ op: 'update', id: rec.id, set, ifRev: rec.rev }] : []);
}

// ── taking one away ──────────────────────────────────────

/** Delete a weigh-in, a glass of water, a measurement or a practice. Undo brings it back as it was. */
export function removeEntry(c: LogCtx, id: string): Logged {
  const r = c.records.find((x): x is Bodyweight | Water | Measurement | Activity => x.id === id && !x.deleted
    && (x.kind === 'bodyweight' || x.kind === 'water' || x.kind === 'measurement' || x.kind === 'activity'));
  if (!r) return no('missing');
  const what = { bodyweight: ['the weigh-in', 'vejningen'], water: ['the water', 'vandet'], measurement: ['the measurement', 'målet'], activity: ['the activity', 'aktiviteten'] }[r.kind];
  return change(id, `${r.kind === 'bodyweight' ? 'weight' : r.kind}.delete`, words(c)(`Deleted ${what[0]}`, `Slettede ${what[1]}`), [{ op: 'delete', id, ifRev: r.rev }]);
}

/**
 * The new start of something that has a length (a workout, a practice), for a fix. Given a new day it keeps its clock
 * time when that is known. `start: null`: the start isn't known after all. Undefined: nothing said about when.
 */
export function restart(c: LogCtx, rec: { tz: string }, startAt: number | undefined, was: string,
  w: WhenFix | undefined): { at: number; day: string; startAt?: number } | Refused | undefined {
  if (!w || (w.start === undefined && (w.day === undefined || w.day === was))) return undefined;
  const day = w.day ?? was;
  const clock = w.start === undefined ? (startAt === undefined ? undefined : wallClock(startAt, rec.tz)) : w.start ?? undefined;
  const p = placeOn(day, clock, rec.tz, { now: c.now, dayStart: dayStartOf(c) });
  if ('why' in p) return no(p.why);
  // the same time on another day is the same to the second
  const at = p.at + (w.start === undefined && startAt !== undefined ? startAt % 60_000 : 0);
  return at > c.now ? no('future') : { at, day, ...(clock ? { startAt: at } : {}) };
}

/**
 * How long it took, said afterwards. Logged on the spot, its day was the day of the tap; now that the length is known it
 * is the day it began, just as when both are said at once: 90 minutes added to a practice logged at 00:20 is yesterday's.
 */
export function dayBegan(c: LogCtx, rec: AnyRecord & { durationSec?: number }, was: string, sec: number | null | undefined, w?: WhenFix): { at: number; day: string; startAt?: undefined } | undefined {
  if (sec == null || w?.day !== undefined || w?.start !== undefined || Math.abs(rec.createdAt - rec.at) >= 60_000) return undefined;
  const day = (s = 0) => dayKeyAt(rec.at - s * 1000, rec.tz, dayStartOf(c));
  return day(rec.durationSec) === was && day(sec) !== was ? { at: rec.at, day: day(sec) } : undefined;
}

// ── what is on a day ─────────────────────────────────────

export interface DayLog { workouts: Session[]; activities: Activity[]; weighIns: Bodyweight[]; water: Water[]; measurements: Measurement[]; /** the night they wrote down */ slept?: HealthDay }
const began = (r: AnyRecord) => (r.kind === 'session' ? r.startedAt : r.kind === 'activity' ? r.startAt : undefined) ?? r.at;
/** Everything of these logged on a day, in the order it happened: what a day's page lists and offers to fix. An empty
 *  list means nothing was logged, never that nothing was done. */
export function dayLog(records: AnyRecord[], day: string): DayLog {
  const dayStart = settingsIn(records)?.dayStartHour ?? 0;
  const on = <K extends AnyRecord['kind']>(kind: K) => records.filter((r): r is Extract<AnyRecord, { kind: K }> => r.kind === kind && !r.deleted
    && (r.kind === 'session' ? r.state !== 'planned' && r.state !== 'discarded' && sessionDay(r, dayStart) === day : dayOfRecord(r, dayStart) === day))
    .sort((a, b) => began(a) - began(b) || a.createdAt - b.createdAt);
  const slept = on('healthDay').filter((h) => h.sleepSaid).at(-1);
  return { workouts: on('session'), activities: on('activity'), weighIns: on('bodyweight'), water: on('water'), measurements: on('measurement'), ...(slept ? { slept } : {}) };
}

// ── the watch and the person logging the same practice ───

export const byWatch = (a: Activity) => !!a.hcId || a.source === 'watch';
const SHORT_SEC = 15 * 60, SLACK = SHORT_SEC * 1000;
/** The sport of an "other" by its name, the same in both languages ("Fodbold" is "Football"). */
const sportName = (a: Activity) => { const n = a.name?.trim().toLowerCase(); return a.type !== 'other' || !n || n === 'other' ? undefined : sportIn(n) ?? n; };
/** A record of the watch that says only that something was done. */
const nameless = (a: Activity) => byWatch(a) && a.type === 'other' && !sportName(a);
/** Both have a time: they began within 15 minutes, or overlap. */
function meet(a: Activity, b: Activity): boolean {
  const end = (x: Activity) => x.startAt! + (x.durationSec ?? 0) * 1000;
  return Math.abs(a.startAt! - b.startAt!) <= SLACK || (a.startAt! < end(b) && b.startAt! < end(a));
}
/** Two of the watch's own lying over each other are one, whatever it called them: about as long as each other, or the shorter is a walk in the middle of the other. A run inside a walk of three hours stays a run, and one that begins as the other ends is its own. */
function atOnce(a: Activity, b: Activity): boolean {
  if (!byWatch(a) || !byWatch(b) || a.startAt === undefined || b.startAt === undefined || !a.durationSec || !b.durationSec) return false;
  const over = Math.min(a.startAt + a.durationSec * 1000, b.startAt + b.durationSec * 1000) - Math.max(a.startAt, b.startAt);
  const [short, long] = a.durationSec < b.durationSec ? [a, b] : [b, a];
  return over >= (short.type === 'walk' ? short : long).durationSec! * 500;
}
/**
 * Two records of one day that look like the same practice: the same sport (football is not yoga; one the watch couldn't name
 * can be either), and their times meet or they began within 15 minutes.
 * When one of them has no time, only if the watch measured one and the person typed the other: two typed ones are two practices.
 */
function sameOne(a: Activity, b: Activity): boolean {
  if (atOnce(a, b)) return true;
  if (nameless(a) !== nameless(b) && byWatch(a) !== byWatch(b)) {
    // the watch saw something it couldn't name (wrestling arrives like that), and the person says what they did then
    const [seen, said] = nameless(a) ? [a, b] : [b, a];
    if (seen.startAt !== undefined && said.startAt !== undefined) return meet(a, b);
    return (seen.durationSec ?? 0) >= SHORT_SEC && (said.type === 'wrestling' || said.type === 'other');
  }
  const x = sportName(a), y = sportName(b);
  if (a.type !== b.type || (x && y && x !== y)) return false;
  if (a.startAt === undefined || b.startAt === undefined) return byWatch(a) !== byWatch(b);
  return meet(a, b);
}
/** The person said these two are not the same practice. */
const toldApart = (a: Activity, b: Activity) => !!a.notSame?.includes(b.id) || !!b.notSame?.includes(a.id);
/** The records of one day as practices: each once, however many records there are of it (typed and recorded by the watch). */
export function practicesOf(list: Activity[]): Activity[][] {
  const groups: Activity[][] = [];
  // timed ones first, so a practice typed without a time joins one of them and never glues two together
  for (const a of [...list].sort((x, y) => (x.startAt ?? Infinity) - (y.startAt ?? Infinity) || x.at - y.at)) {
    const home = groups.find((g) => (a.startAt === undefined ? g.every((b) => sameOne(a, b)) : g.some((b) => sameOne(a, b))) && !g.some((b) => toldApart(a, b)));
    if (home) home.push(a); else groups.push([a]);
  }
  // what the person wrote speaks for the practice, then the record that knows the sport, and a walk only when there is nothing else
  const rank = (a: Activity) => (!byWatch(a) ? 0 : a.type === 'walk' ? 3 : nameless(a) ? 2 : 1);
  return groups.map((g) => [...g].sort((a, b) => rank(a) - rank(b)));
}
/** Seconds covered by the records of one practice that have a start, or the longest one said, whichever is more. */
export function practiceSec(group: Activity[]): number {
  let covered = 0, end = -Infinity;
  for (const a of group.filter((x) => x.startAt !== undefined).sort((x, y) => x.startAt! - y.startAt!)) {
    const stop = a.startAt! + (a.durationSec ?? 0) * 1000;
    covered += Math.max(0, stop - Math.max(a.startAt!, end));
    end = Math.max(end, stop);
  }
  return Math.max(covered / 1000, ...group.map((a) => a.durationSec ?? 0));
}
/** Every practice of these records once, by the record that speaks for it, as long as all of them together. `dayOf`: the day a record belongs to. */
export function oncePractice(list: Activity[], dayOf: (a: Activity) => string): Activity[] {
  const days = new Map<string, Activity[]>();
  for (const a of list) days.set(dayOf(a), [...(days.get(dayOf(a)) ?? []), a]);
  return [...days.values()].flatMap(practicesOf).map((g) => { const sec = practiceSec(g); return g.length > 1 && sec ? { ...g[0], durationSec: sec } : g[0]; });
}
/** "Not the same practice": the records of one practice are counted apart from now on. Undo joins them again. */
export function tellApart(c: LogCtx, id: string, other: string): Logged {
  const a = find(c, id, 'activity'), b = find(c, other, 'activity');
  if (!a || !b || a === b) return no('missing');
  if (toldApart(a, b)) return no('same');
  return change(id, 'activity.apart', words(c)('Counted as two practices', 'Tæller som to træninger'), [{ op: 'update', id, ifRev: a.rev, set: { notSame: [...(a.notSame ?? []), other] } }]);
}
/** Too little to be a session: under 15 minutes that only the watch recorded, of a bike ride (getting about) or of something it
 *  couldn't name (an import names that "other"). What the person logged counts, however short. */
export const lightOnly = (practice: Activity[]) => practice.every((a) => byWatch(a) && a.durationSec !== undefined && a.durationSec < SHORT_SEC && (a.type === 'cycle' || (a.type === 'walk' && practice[0].type !== 'walk') || (a.type === 'other' && (!a.name || a.name === 'other'))));

/** The record that looks like the same practice as this one (`sameOne`). Never merge on this alone: ask, then `addToActivity`. */
export function samePractice(records: AnyRecord[], a: Activity): Activity | undefined {
  const dayStart = settingsIn(records)?.dayStartHour ?? 0, day = dayOfRecord(a, dayStart);
  return records.filter((b): b is Activity => b.kind === 'activity' && !b.deleted && b.id !== a.id && dayOfRecord(b, dayStart) === day && sameOne(a, b) && !toldApart(a, b))
    .sort((x, y) => Math.abs((x.startAt ?? x.at) - (a.startAt ?? a.at)) - Math.abs((y.startAt ?? y.at) - (a.startAt ?? a.at)))[0];
}
