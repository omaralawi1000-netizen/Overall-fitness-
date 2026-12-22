/**
 * Wrestling, runs and every other sport, by hand: log one, fix it, or add the feel of it to the one the watch recorded.
 * Saying only the sport is enough ("I wrestled today"): the length, time and effort then stay unknown. log.ts has the
 * rules every function here follows; docs/engine/LOGGING.md has them in plain words.
 */
import { change, changed, dayBegan, dayOfRecord, dayStartOf, find, no, restart, settingsIn, whenIn, within, words, type LogCtx, type Logged, type Once, type Refused, type WhenFix } from './log';
import type { Activity, ActivityType, AnyRecord } from './model';
import { readSport } from './parse/sport';
import type { NewRecord, Op } from './plan';
import { displayToM, fmtNum, mToDisplay, type DistanceUnit } from './units';
import { newId } from './util';
import { dayPlan, occurrenceId } from './week';
import { fits, type Clock, type When } from './when';

export const ACTIVITY_NAMES: Record<ActivityType, { en: string; da: string }> = {
  wrestling: { en: 'Wrestling', da: 'Brydning' }, run: { en: 'Run', da: 'Løb' }, walk: { en: 'Walk', da: 'Gåtur' },
  cycle: { en: 'Cycling', da: 'Cykling' }, swim: { en: 'Swim', da: 'Svømning' }, row: { en: 'Rowing', da: 'Roning' },
  hike: { en: 'Hike', da: 'Vandretur' }, mobility: { en: 'Mobility', da: 'Mobilitet' }, stairs: { en: 'Stairs', da: 'Trapper' },
  warmup: { en: 'Warm-up', da: 'Opvarmning' }, recovery: { en: 'Recovery', da: 'Restitution' }, other: { en: 'Activity', da: 'Aktivitet' },
};

/** What can be said about a practice. Everything may be left out; null takes a value back to unknown. */
export interface ActivityDetails {
  /** what to call it; an 'other' activity needs one ("Football") */
  name?: string | null;
  minutes?: number | null;
  distance?: { value: number; unit?: DistanceUnit } | null;
  rounds?: number | null;
  /** 1 easy · 2 hard · 3 all out */
  intensity?: 1 | 2 | 3 | null;
  kcal?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  note?: string | null;
}

const LIMITS = { minutes: [1, 1440], rounds: [1, 100], intensity: [1, 3], kcal: [1, 20_000], avgHr: [25, 250], maxHr: [25, 250] } as const;
const WHOLE = ['rounds', 'intensity'];
const DETAILS = ['name', 'durationSec', 'distanceM', 'rounds', 'intensity', 'kcal', 'avgHr', 'maxHr', 'plannedAs'] as const;

/** The details as record fields: null = take it off, absent = not said. */
function fields(c: LogCtx, o: ActivityDetails): { set: Record<string, unknown> } | Refused {
  const set: Record<string, unknown> = {};
  for (const [k, [min, max]] of Object.entries(LIMITS) as [keyof typeof LIMITS, readonly [number, number]][]) {
    const v = o[k];
    if (v === undefined) continue;
    if (v !== null && (!within(v, min, max) || (WHOLE.includes(k) && !Number.isInteger(v)))) return no('badNumber', k);
    if (k === 'minutes') set.durationSec = v === null ? null : Math.round(v * 60);
    else set[k] = v;
  }
  if (o.distance !== undefined) {
    const m = o.distance && Math.round(displayToM(o.distance.value, o.distance.unit ?? settingsIn(c.records)?.units.distance ?? 'km'));
    if (m !== null && !within(m, 1, 1_000_000)) return no('badNumber', 'distance');
    set.distanceM = m;
  }
  for (const k of ['name', 'note'] as const) if (o[k] !== undefined) set[k] = o[k]?.trim() || null;
  return { set };
}

/** "Wrestling, 90 min", "Run, 5.2 km, 28 min": only what is known. */
export function activityWords(a: Pick<Activity, 'type' | 'name' | 'durationSec' | 'distanceM'>, lang: 'en' | 'da' = 'en', unit: DistanceUnit = 'km'): string {
  return [a.name ?? ACTIVITY_NAMES[a.type][lang], a.distanceM !== undefined ? `${fmtNum(mToDisplay(a.distanceM, unit), lang, 2)} ${unit}` : '',
    a.durationSec ? `${fmtNum(a.durationSec / 60, lang, 0)} min` : ''].filter(Boolean).join(', ');
}
const said = (c: LogCtx, a: Pick<Activity, 'type' | 'name' | 'durationSec' | 'distanceM'>) => {
  const w = activityWords(a, c.lang, settingsIn(c.records)?.units.distance);
  return a.name ? w : w[0].toLowerCase() + w.slice(1);
};

/** Log a practice, a run or any other sport. */
export function logActivity(c: LogCtx, o: ActivityDetails & { type: ActivityType; when?: When; plannedAs?: string } & Once): Logged {
  const f = fields(c, o);
  if ('why' in f) return f;
  const known = Object.fromEntries(Object.entries(f.set).filter(([, v]) => v !== null)) as Partial<Activity>;
  if (o.type === 'other' && !known.name) return no('name');
  const m = whenIn(c, o.when, known.durationSec);
  if ('why' in m) return no(m.why);
  // they said when it began: it has to be over by now
  if (m.known === 'clock' && m.at + (known.durationSec ?? 0) * 1000 > c.now) return no('future');
  const id = `ac${o.key ?? newId()}`;
  const record = { id, kind: 'activity', type: o.type, at: m.at, tz: c.tz, day: m.day, ...(m.known === 'clock' ? { startAt: m.at } : {}), ...(o.plannedAs ? { plannedAs: o.plannedAs } : {}), ...known } as NewRecord;
  return { ok: true, id, action: { id: `log.${id}`, type: 'activity.log', label: `${words(c)('Logged', 'Loggede')} ${said(c, record as Activity)}`, ops: [{ op: 'create', record }] } };
}

/** Change a logged practice. A new day keeps its clock time; `when.start: null` makes the time unknown. */
export function fixActivity(c: LogCtx, id: string, o: ActivityDetails & { type?: ActivityType; when?: WhenFix }): Logged {
  const rec = find(c, id, 'activity');
  if (!rec) return no('missing');
  const f = fields(c, o);
  if ('why' in f) return f;
  const was = dayOfRecord(rec, dayStartOf(c));
  const w = restart(c, rec, rec.startAt, was, o.when) ?? (rec.startAt === undefined ? dayBegan(c, rec, was, f.set.durationSec as number | null | undefined, o.when) : undefined);
  if (w && 'why' in w) return w;
  const set = changed(rec, { type: o.type, ...f.set, ...(w ? { at: w.at, day: w.day, startAt: w.startAt ?? null } : {}) });
  const next = { ...rec } as Record<string, unknown>;
  for (const [k, v] of Object.entries(set)) if (v === null) delete next[k]; else next[k] = v;
  const now = next as unknown as Activity;
  if (now.type === 'other' && !now.name) return no('name');
  if (('startAt' in set || 'durationSec' in set) && now.startAt !== undefined && now.startAt + (now.durationSec ?? 0) * 1000 > c.now) return no('future');
  if ((w || 'durationSec' in set) && now.startAt === undefined && !fits(w?.day ?? was, now.durationSec, rec.tz, { now: c.now, dayStart: dayStartOf(c) })) return no('future');
  return change(id, 'activity.fix', `${words(c)('Changed', 'Rettede')} ${said(c, now)}`, Object.keys(set).length ? [{ op: 'update', id, set, ifRev: rec.rev }] : []);
}

// ── the watch and the person logging the same practice ───

const SLACK = 15 * 60_000;
/** The sport of an "other" by its name, the same in both languages ("Fodbold" is "Football"). */
const sportName = (a: Activity) => { const n = a.name?.trim().toLowerCase(); return a.type !== 'other' || !n || n === 'other' ? undefined : readSport(`${n} 1 min`)?.name ?? n; };
/**
 * The record that looks like the same practice as this one: the same sport on the same day, and their times meet or they began
 * within 15 minutes. When one of them has no time, it is the same only if the watch measured one and the person typed the
 * other: two typed ones are two practices. Never merge on this alone: ask, then `addToActivity`.
 */
export function samePractice(records: AnyRecord[], a: Activity): Activity | undefined {
  const dayStart = settingsIn(records)?.dayStartHour ?? 0, day = dayOfRecord(a, dayStart);
  const end = (x: Activity) => x.startAt! + (x.durationSec ?? 0) * 1000, watch = (x: Activity) => !!x.hcId || x.source === 'watch';
  return records.filter((b): b is Activity => b.kind === 'activity' && !b.deleted && b.id !== a.id && b.type === a.type && dayOfRecord(b, dayStart) === day)
    // football is not the yoga the watch has; one the watch couldn't name can be either
    .filter((b) => { const x = sportName(a), y = sportName(b); return !x || !y || x === y; })
    .filter((b) => {
      if (a.startAt === undefined || b.startAt === undefined) return watch(a) !== watch(b);
      return Math.abs(a.startAt - b.startAt) <= SLACK || (a.startAt < end(b) && b.startAt < end(a));
    })
    .sort((x, y) => Math.abs((x.startAt ?? x.at) - (a.startAt ?? a.at)) - Math.abs((y.startAt ?? y.at) - (a.startAt ?? a.at)))[0];
}

/**
 * Put what the person says about a practice onto the one that is already there (usually the watch's), instead of a second
 * record. Their rounds, effort and words go on; a number the watch measured stays as measured. `instead`: a record typed
 * earlier for the same practice, taken away in the same step.
 */
export function addToActivity(c: LogCtx, id: string, o: ActivityDetails, instead?: string): Logged {
  const rec = find(c, id, 'activity');
  const typed = instead === undefined ? undefined : find(c, instead, 'activity');
  if (!rec || instead === id || (instead !== undefined && !typed)) return no('missing');
  const f = fields(c, o);
  if ('why' in f) return f;
  // what they had already written on the record that goes comes along
  const all: Record<string, unknown> = { ...Object.fromEntries(DETAILS.flatMap((k) => (typed?.[k] === undefined ? [] : [[k, typed[k]]]))), ...f.set };
  const theirs = ['rounds', 'intensity', 'name'];
  const rest = Object.fromEntries(Object.entries(all).filter(([k, v]) => k !== 'note' && v !== null && (theirs.includes(k) || rec[k as keyof Activity] === undefined)));
  const note = [typed?.note, f.set.note as string | null | undefined].reduce<string | undefined>((all, n) => (!n || `\n${all ?? ''}\n`.includes(`\n${n}\n`) ? all : all ? `${all}\n${n}` : n), rec.note);
  const start = rec.startAt === undefined ? typed?.startAt : undefined;
  const was = dayOfRecord(rec, dayStartOf(c));
  const w = rec.startAt === undefined && start === undefined ? dayBegan(c, rec, was, rest.durationSec as number | undefined) : undefined;
  const set = changed(rec, { ...rest, note, ...(start !== undefined ? { startAt: start, at: start } : {}), ...(w ? { day: w.day } : {}) });
  const after = { ...rec, ...set } as Activity;
  if (('durationSec' in set || 'startAt' in set) && after.startAt !== undefined && after.startAt + (after.durationSec ?? 0) * 1000 > c.now) return no('future');
  if ('durationSec' in set && after.startAt === undefined && !fits(w?.day ?? was, after.durationSec, rec.tz, { now: c.now, dayStart: dayStartOf(c) })) return no('future');
  const ops: Op[] = Object.keys(set).length ? [{ op: 'update', id, set, ifRev: rec.rev }] : [];
  if (typed) ops.push({ op: 'delete', id: typed.id, ifRev: typed.rev });
  return change(id, 'activity.add', `${words(c)('Added to', 'Tilføjede til')} ${said(c, after)}`, ops);
}

// ── a planned practice ───────────────────────────────────

export interface Practice {
  /** the id the home gives it: `activity:<day>:<sport>` */
  id: string;
  type: ActivityType;
  day: string;
  /** the record that says it happened */
  loggedId?: string;
  /** the last one, to offer as a starting point on the sheet. Never saved unless the person keeps it. */
  last?: Pick<Activity, 'durationSec' | 'rounds' | 'intensity'>;
}
/** The sports planned for a day, moved, extra and skipped ones too, and which of them are logged. */
export function plannedPractices(records: AnyRecord[], day: string): Practice[] {
  const dayStart = settingsIn(records)?.dayStartHour ?? 0;
  const all = records.filter((r): r is Activity => r.kind === 'activity' && !r.deleted);
  return dayPlan(records, day, day).items.filter((i) => i.sport && i.state !== 'off').map((i) => {
    const type = i.sport!;
    const last = all.filter((a) => a.type === type && dayOfRecord(a, dayStart) < day).sort((a, b) => (b.startAt ?? b.at) - (a.startAt ?? a.at))[0];
    return { id: occurrenceId(i), type, day, ...(i.by ? { loggedId: i.by } : {}),
      ...(last ? { last: { durationSec: last.durationSec, rounds: last.rounds, intensity: last.intensity } } : {}) };
  });
}
/** Log the practice the home shows. The sport and the day come from its id, so one tap is enough; the rest is optional. */
export function logPractice(c: LogCtx, practiceId: string, o: ActivityDetails & { start?: Clock } & Once = {}): Logged {
  const m = /^activity:(\d{4}-\d{2}-\d{2}):([a-z]+)(?::.+)?$/.exec(practiceId);
  if (!m || !Object.hasOwn(ACTIVITY_NAMES, m[2])) return no('missing');
  const { start, ...rest } = o;
  return logActivity(c, { ...rest, type: m[2] as ActivityType, plannedAs: practiceId, when: { day: m[1], ...(start ? { start } : {}) } });
}
