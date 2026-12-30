/**
 * What the watch measured, from Health Connect into Aven's own records: sleep with its stages and heart rate, steps,
 * workouts, weight and the day's readings. Pure: what was read and what is here in, the changes out. The reading itself is
 * Watch.kt (src/native/modules/aven-core); the rules in plain words are in docs/health.md, "What comes from the watch".
 *
 * - Missing is unknown. Nothing here writes a zero, and a kind that couldn't be read changes nothing.
 * - What the person wrote, changed or deleted is never written over.
 * - Everything has Health Connect's own id, so reading the same days again changes nothing.
 */
import { dayOfRecord } from '../engine/log';
import type { ActionInput } from '../engine/engine';
import { importWrote, undoWrote } from '../engine/mergeOld';
import { WATCHED, type Activity, type ActivityType, type AnyRecord, type Bodyweight, type HealthDay, type Sleep, type SleepStage } from '../engine/model';
import { readSport } from '../engine/parse/sport';
import type { NewRecord, Op } from '../engine/plan';
import { dayKeyAt, wallClock } from '../engine/time';
import { deepEqual, newId } from '../engine/util';
import { asleepAverage } from './heart';
import type { Echo } from './send';
import { nightFromStages, sum } from './sleep';

// ── what the phone hands over ─────────────────────────────

export const WATCH_KINDS = ['steps', 'distance', 'activeKcal', 'sleep', 'heart', 'workouts', 'weight', 'restHr', 'hrv', 'spo2', 'respRate', 'vo2max', 'bodyFat', 'leanKg'] as const;
export type WatchKind = (typeof WATCH_KINDS)[number];
type PointKind = Extract<WatchKind, 'restHr' | 'hrv' | 'spo2' | 'respRate' | 'vo2max' | 'bodyFat' | 'leanKg'>;
/** `off`: not allowed. `failed`: asked, no answer. Neither says that nothing was there. */
export type ReadState = 'ok' | 'off' | 'failed';
/** `app`: who wrote it into Health Connect. `seen`: when it was last changed there. Times in ms. */
interface Entry { id: string; app: string; seen: number }
export interface WatchRead {
  from: number; to: number;
  kinds: Partial<Record<WatchKind, ReadState>>;
  /** Health Connect's own count per calendar day, so two apps that count the same steps count once */
  days: { day: string; steps?: number; distanceM?: number; activeKcal?: number }[];
  /** stages: [Health Connect's number, start, end]; heart: [seconds from the start, beats a minute] */
  sleep: (Entry & { start: number; end: number; stages: [number, number, number][]; heart: [number, number][] })[];
  workouts: (Entry & { type: number; title?: string; start: number; end: number; avgHr?: number; maxHr?: number; kcal?: number; distanceM?: number })[];
  weights: (Entry & { at: number; kg: number })[];
  points: { kind: PointKind; app: string; at: number; value: number }[];
  /** [time, today's steps] as noted while the app was closed */
  notes?: [number, number][];
}

/** Aven's own apps, old and new. What they put into Health Connect came from here and never comes back in. */
export const OWN_APPS = ['app.aven.android', 'dev.aven2.app', 'dev.aven2.test'];

// ── Health Connect's numbers in Aven's words ──────────────

const STAGES: Record<number, SleepStage['stage']> = { 1: 'awake', 2: 'asleep', 3: 'awake', 4: 'light', 5: 'deep', 6: 'rem', 7: 'awake' };
type Named = readonly [type: ActivityType, en?: string, da?: string];
/** ExerciseSessionType. What isn't here (and "other") comes in without a name: known to have been done, not what. */
const SPORTS: Record<number, Named> = {
  1: ['other', 'Badminton'], 3: ['other', 'Basketball'], 4: ['cycle'], 5: ['cycle', 'Exercise bike', 'Motionscykel'], 6: ['other', 'Boot camp'], 7: ['other', 'Boxing', 'Boksning'],
  8: ['other', 'Calisthenics'], 10: ['other', 'Dancing', 'Dans'], 11: ['other', 'Exercise class', 'Holdtræning'], 12: ['other', 'Fencing', 'Fægtning'], 13: ['other', 'American football', 'Amerikansk fodbold'],
  16: ['other', 'Golf'], 17: ['recovery', 'Breathing', 'Vejrtrækning'], 18: ['other', 'Gymnastics', 'Gymnastik'], 19: ['other', 'Handball', 'Håndbold'], 20: ['other', 'HIIT'], 21: ['hike'],
  22: ['other', 'Ice hockey', 'Ishockey'], 23: ['other', 'Ice skating', 'Skøjteløb'], 25: ['other', 'Paddling', 'Padling'], 27: ['other', 'Pilates'], 28: ['other', 'Racquetball'], 29: ['other', 'Climbing', 'Klatring'],
  30: ['other', 'Roller hockey', 'Rulleskøjtehockey'], 31: ['row'], 32: ['other', 'Rugby'], 33: ['run'], 34: ['run', 'Treadmill', 'Løbebånd'], 35: ['other', 'Sailing', 'Sejlads'], 36: ['other', 'Diving', 'Dykning'],
  37: ['other', 'Skating', 'Rulleskøjter'], 38: ['other', 'Skiing', 'Skiløb'], 39: ['other', 'Snowboarding'], 41: ['other', 'Football', 'Fodbold'], 43: ['other', 'Squash'], 44: ['stairs'],
  46: ['mobility', 'Stretching', 'Udstrækning'], 47: ['other', 'Surfing'], 48: ['swim', 'Open water', 'Åbent vand'], 49: ['swim'], 50: ['other', 'Table tennis', 'Bordtennis'], 51: ['other', 'Tennis'],
  52: ['other', 'Volleyball'], 53: ['walk'], 54: ['other', 'Water polo', 'Vandpolo'], 57: ['other', 'Yoga'], 59: ['stairs', 'Stair climber', 'Trappemaskine'], 60: ['other', 'Elliptical', 'Crosstrainer'], 61: ['row', 'Rowing machine', 'Romaskine'],
};
/** Sports that go somewhere. The steps of a wrestling practice also add up to a distance, and it means nothing. */
const GOES: ActivityType[] = ['run', 'walk', 'cycle', 'swim', 'row', 'hike'];
const MARTIAL_ARTS = 24;
/** Strength training and weightlifting: the gym is logged here set by set, and the watch knows no more than that it was done. */
const LIFTING = [45, 55];

function sportOf(w: WatchRead['workouts'][number], wrestles: boolean, da: boolean): { type: ActivityType; name?: string } {
  const known = SPORTS[w.type];
  if (known) { const name = (da && known[2]) || known[1]; return { type: known[0], ...(name ? { name } : {}) }; }
  // "Other" with a title of its own ("Wrestling"): the title knows
  const title = w.title?.trim(), read = title ? readSport(`${title} 1 min`, da ? 'da' : 'en') : null;
  if (read && !read.rest.trim()) return { type: read.type, ...(read.name ? { name: read.name } : {}) };
  if (w.type === MARTIAL_ARTS) return wrestles ? { type: 'wrestling' } : { type: 'other', name: da ? 'Kampsport' : 'Martial arts' };
  return { type: 'other' };
}

/** Outside these a reading is a fault of the watch, not of the person. */
const SANE: Record<string, [number, number]> = {
  steps: [1, 150_000], distanceM: [1, 300_000], activeKcal: [1, 15_000], restHr: [25, 150], hrv: [3, 300], spo2: [70, 100], respRate: [4, 60], vo2max: [10, 95], bodyFat: [2, 70], leanKg: [15, 200],
  avgHr: [30, 230], maxHr: [30, 240], kcal: [1, 10_000], kg: [30, 300],
};
/** Rounded, or left out when there is none or it can't be right. */
function sane(key: string, v: number | undefined, decimals = 0): number | undefined {
  if (v === undefined || !Number.isFinite(v)) return undefined;
  const n = Math.round(v * 10 ** decimals) / 10 ** decimals, [lo, hi] = SANE[key];
  return n >= lo && n <= hi ? n : undefined;
}

// ── the rules ─────────────────────────────────────────────

const MIN = 60_000, DAY = 86_400_000;
const HEART_EVERY = 5 * MIN;
/** Stages that cover less of the night than this can't give its length: then only its times are kept. */
const STAGED = 2 / 3;
const SHORTEST_SLEEP = 10 * MIN, LONGEST_SLEEP = 18 * 60 * MIN;
const SHORTEST_WORKOUT = 3 * MIN;
const NOTE_EVERY = 30;
/** The prefix of every action made here: a record whose last change has it was not touched by the person since. */
export const WATCH_ACTION = 'watch.';
const bySync = (id: string | undefined) => !!id?.startsWith(WATCH_ACTION);
/** A record as the watch left it: the person changed nothing in it, now or before (`changedByHand`). */
const untouched = (r: AnyRecord) => r.source === 'watch' && bySync(r.stamp) && !(r.kind === 'activity' && r.changedByHand);
/** Came in with old Aven's file, and that was taken back with Undo: as if it never came, not something the person deleted. */
const takenBack = (r: AnyRecord) => r.source === 'import' && undoWrote(r.deleted?.by);
/**
 * The same workout under two of Health Connect's ids: it gives new ones when it was emptied and filled again, and old Aven's
 * file still has those from before. Nobody does two workouts that start in the same minute and last as long.
 */
function twinIn(records: AnyRecord[]) {
  const known = records.flatMap((r) => { const start = r.kind === 'activity' ? r.startAt ?? (r.hcId ? r.at : undefined) : undefined; return r.kind === 'activity' && start !== undefined && r.durationSec !== undefined && (r.hcId || r.source === 'import') && !untouched(r) && !takenBack(r) ? [{ r, start, sec: r.durationSec }] : []; })
    .sort((a, b) => Number(!!a.r.deleted) - Number(!!b.r.deleted));
  return (start: number, sec: number) => known.find((x) => Math.abs(x.start - start) < MIN && Math.abs(x.sec - sec) < 60)?.r;
}

export interface WatchPlan { ops: Op[]; /** new or changed */ sleep: number; workouts: number; weights: number; days: number }

function sleepFields(s: WatchRead['sleep'][number]): Partial<Sleep> {
  const stages: SleepStage[] = s.stages.flatMap(([code, a, b]) => {
    const at = Math.max(a, s.start), end = Math.min(b, s.end), stage = STAGES[code];
    return stage && end > at ? [{ stage, at, min: Math.round((end - at) / 6000) / 10 }] : [];
  }).sort((a, b) => a.at - b.at);
  const staged = sum(stages.map((x) => x.min)) * MIN >= STAGED * (s.end - s.start) ? stages : [];
  const slots: number[][] = Array.from({ length: Math.ceil((s.end - s.start) / HEART_EVERY) }, () => []);
  const readings = s.heart.map(([sec, bpm]) => ({ at: s.start + sec * 1000, bpm })).filter((r) => r.at >= s.start && r.at < s.end && r.bpm >= 25 && r.bpm <= 220);
  for (const r of readings) slots[Math.floor((r.at - s.start) / HEART_EVERY)].push(r.bpm);
  const avgHr = asleepAverage(readings, s.start, s.end, staged);
  return { start: s.start, end: s.end, ...(staged.length ? nightFromStages(staged) : {}), ...(avgHr !== undefined ? { avgHr } : {}),
    ...(readings.length ? { heart: slots.map((x) => (x.length ? Math.round(sum(x) / x.length) : null)) } : {}) };
}

/** Everything the read says that isn't here yet. `gone`: Health Connect ids of workouts deleted in old Aven (importOld.ts).
 *  `echoes`: the weights Aven sent out itself (send.ts). */
export function planWatch(records: AnyRecord[], read: WatchRead, c: { tz: string; gone?: readonly string[]; echoes?: readonly Echo[]; /** what the screens are in; left out, the language chosen in settings */ lang?: 'en' | 'da' }): WatchPlan {
  const here = new Map(records.map((r) => [r.id, r]));
  const settings = records.find((r) => r.kind === 'settings' && !r.deleted), dayStart = settings?.kind === 'settings' ? settings.dayStartHour : 0, da = (c.lang ?? (settings?.kind === 'settings' ? settings.language : 'en')) === 'da';
  const out: WatchPlan = { ops: [], sleep: 0, workouts: 0, weights: 0, days: 0 };
  const theirs = <T extends { app: string }>(xs: T[]) => xs.filter((x) => !OWN_APPS.includes(x.app));
  const ok = (k: WatchKind) => read.kinds[k] === 'ok';
  const leaves = (id: string) => out.ops.some((op) => op.op === 'delete' && op.id === id);

  /** Write one entry: new, changed since, or left as it is. True when something is written. */
  const write = (record: { id: string; kind: AnyRecord['kind'] } & Record<string, unknown>, found?: AnyRecord): boolean => {
    const mine = found ?? here.get(record.id);
    if (!mine) { out.ops.push({ op: 'create', record: record as unknown as NewRecord }); return true; }
    // deleted by the person (here or in old Aven): it stays deleted. By an earlier sync, because it was gone there: it may come back
    if (mine.deleted && !bySync(mine.deleted.by)) return false;
    const { id: _, kind: __, ...says } = record, cur = mine as unknown as Record<string, unknown>;
    // the same moment keeps the day it was, wherever the phone is now
    if (cur.at === says.at) { delete says.tz; delete says.day; }
    const free = untouched(mine);
    const set: Record<string, unknown> = Object.fromEntries(Object.entries(says).filter(([k, v]) => (free || cur[k] === undefined) && !deepEqual(cur[k], v)));
    if (free) for (const k of ENTRY_FIELDS[record.kind] ?? []) if (cur[k] !== undefined && !(k in says)) set[k] = null;
    if (mine.deleted) set.deleted = null;
    // this write is the newest change now, so the record has to say itself that the person's came before it
    if (mine.kind === 'activity' && mine.source === 'watch' && !free && Object.keys(set).length) set.changedByHand = true;
    if (!Object.keys(set).length) return false;
    out.ops.push({ op: 'update', id: mine.id, ifRev: mine.rev, set });
    return true;
  };
  /** What a sync brought in that is no longer in Health Connect was deleted or replaced there. An answer with nothing at all in it says nothing. */
  const takeAway = (kind: 'sleep' | 'activity' | 'bodyweight', ids: Set<string>, asked: boolean) => {
    if (!asked || !ids.size) return;
    for (const r of records) {
      if (r.kind !== kind || r.deleted || !r.hcId || ids.has(r.hcId) || !untouched(r)) continue;
      const [start, end] = r.kind === 'sleep' ? [r.start, r.end] : r.kind === 'activity' ? [r.startAt ?? r.at, (r.startAt ?? r.at) + (r.durationSec ?? 0) * 1000] : [r.at, r.at];
      if (start > read.from && end < read.to) out.ops.push({ op: 'delete', id: r.id, ifRev: r.rev });
    }
  };

  if (ok('sleep')) {
    const mine = theirs(read.sleep).filter((s) => s.end - s.start >= SHORTEST_SLEEP && s.end - s.start <= LONGEST_SLEEP);
    for (const s of mine) {
      const fields = sleepFields(s), had = here.get(`watch:${s.id}`);
      // heart rate that couldn't be read this time is not heart rate that isn't there
      if (!ok('heart') && had?.kind === 'sleep') Object.assign(fields, had.heart ? { heart: had.heart } : {}, had.avgHr !== undefined ? { avgHr: had.avgHr } : {});
      if (write({ id: `watch:${s.id}`, kind: 'sleep', at: s.end, tz: c.tz, day: dayKeyAt(s.end, c.tz), ...fields, hcId: s.id, app: s.app, arrivedAt: had?.kind === 'sleep' && had.arrivedAt !== undefined ? had.arrivedAt : s.seen })) out.sleep++;
    }
    takeAway('sleep', new Set(mine.map((s) => s.id)), true);
  }

  if (ok('workouts')) {
    const wrestles = records.some((r) => !r.deleted && ((r.kind === 'activity' && r.type === 'wrestling') || (r.kind === 'plan' && Object.values(r.activities).some((x) => x.includes('wrestling')))));
    // of two with one id, the one still here
    const byHc = new Map(records.filter((r): r is Activity => r.kind === 'activity' && !!r.hcId && !takenBack(r)).sort((a, b) => Number(!a.deleted) - Number(!b.deleted)).map((r) => [r.hcId!, r]));
    const twinOf = twinIn(records);
    const mine = theirs(read.workouts).filter((w) => w.end - w.start >= SHORTEST_WORKOUT && !LIFTING.includes(w.type) && !c.gone?.includes(w.id));
    for (const w of mine) {
      const same = byHc.get(w.id), found = (!same || untouched(same) ? twinOf(w.start, (w.end - w.start) / 1000) : undefined) ?? same, said = sportOf(w, wrestles, da), n = { avgHr: sane('avgHr', w.avgHr), maxHr: sane('maxHr', w.maxHr), kcal: sane('kcal', w.kcal), distanceM: GOES.includes(said.type) ? sane('distanceM', w.distanceM) : undefined };
      // a number that couldn't be read this time is not a number that isn't there
      const kept = (k: keyof typeof n, kind: WatchKind) => { if (n[k] === undefined && !ok(kind)) n[k] = found?.[k]; };
      kept('avgHr', 'heart'); kept('maxHr', 'heart'); kept('kcal', 'activeKcal'); kept('distanceM', 'distance');
      const measured = Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined));
      const times = { startAt: w.start, durationSec: Math.round((w.end - w.start) / 1000) };
      // One the person changed keeps their words and times: only what the heart rate sensor hands over late still goes on.
      // One that came over from old Aven gets what it lacks, until the person changes it: what they cleared stays empty.
      const says = !found || untouched(found) ? { ...said, at: w.start, tz: c.tz, day: dayKeyAt(w.start, c.tz, dayStart), ...times, app: w.app, ...measured }
        : found.source === 'watch' ? Object.fromEntries(Object.entries(measured).filter(([k]) => k !== 'distanceM')) : importWrote(found) || bySync(found.stamp) ? { ...times, ...measured } : {};
      if (write({ id: `watch:${w.id}`, kind: 'activity', hcId: w.id, ...says }, found)) out.workouts++;
    }
    takeAway('activity', new Set(mine.map((w) => w.id)), true);
    // the file came in after the watch: its workouts stay, and the watch's own copies of them go
    for (const r of records) if (r.kind === 'activity' && !r.deleted && untouched(r) && r.durationSec !== undefined && twinOf(r.startAt ?? r.at, r.durationSec) && !leaves(r.id)) out.ops.push({ op: 'delete', id: r.id, ifRev: r.rev });
  }

  if (ok('weight')) {
    const weighIns = records.filter((r): r is Bodyweight => r.kind === 'bodyweight'), own = weighIns.filter((r) => !r.hcId && !takenBack(r));
    const dayOf = (r: Bodyweight) => dayOfRecord(r, dayStart);
    // their own weigh-in of a day is the day's weight; one they deleted, with the same number, is that one on its way back
    const same = (x: { kg: number; at?: number }, w: { at: number }, kg: number) => Math.abs(x.kg - kg) < 0.06 && x.at !== undefined && Math.abs(x.at - w.at) < MIN;
    const settled = (w: { at: number }, day: string, kg: number) => own.some((r) => (dayOf(r) === day && (!r.deleted || Math.abs(r.kg - kg) < 0.06)) || same(r, w, kg))
      || !!c.echoes?.some((e) => (e.day === day && Math.abs(e.kg - kg) < 0.06) || same(e, w, kg));
    const mine = theirs(read.weights).flatMap((w) => { const kg = sane('kg', w.kg, 2), day = dayKeyAt(w.at, c.tz, dayStart); return kg === undefined || settled(w, day, kg) ? [] : [{ ...w, kg, day }]; });
    for (const w of mine) if (write({ id: `watch:${w.id}`, kind: 'bodyweight', at: w.at, tz: c.tz, day: w.day, kg: w.kg, hcId: w.id, app: w.app })) out.weights++;
    takeAway('bodyweight', new Set(mine.map((w) => w.id)), true);
    for (const r of weighIns) if (r.hcId && !r.deleted && untouched(r) && own.some((x) => !x.deleted && dayOf(x) === dayOf(r)) && !leaves(r.id)) out.ops.push({ op: 'delete', id: r.id, ifRev: r.rev });
  }

  writeDays();
  return out;

  function writeDays() {
    const days = new Map<string, Partial<HealthDay>>();
    const put = (day: string, set: Partial<HealthDay>) => { if (Object.values(set).some((v) => v !== undefined)) days.set(day, { ...days.get(day), ...Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) }); };
    for (const d of read.days) put(d.day, { steps: ok('steps') ? sane('steps', d.steps) : undefined, distanceM: ok('distance') ? sane('distanceM', d.distanceM) : undefined, activeKcal: ok('activeKcal') ? sane('activeKcal', d.activeKcal) : undefined });
    // several readings of a day: the last one, except for the two that are an average of the night
    const points = new Map<string, number[]>();
    for (const p of theirs(read.points).sort((a, b) => a.at - b.at)) if (ok(p.kind)) { const k = `${dayKeyAt(p.at, c.tz)} ${p.kind}`; points.set(k, [...(points.get(k) ?? []), p.value]); }
    for (const [k, vs] of points) {
      const [day, kind] = k.split(' ') as [string, PointKind];
      put(day, { [kind]: sane(kind, kind === 'spo2' || kind === 'respRate' ? sum(vs) / vs.length : vs.at(-1), kind === 'restHr' || kind === 'hrv' ? 0 : 1) });
    }
    // the count at the time of reading: today's from this read, and those noted while the app was closed
    const noted = new Map<string, [number, number][]>();
    const today = dayKeyAt(read.to, c.tz), now = ok('steps') ? sane('steps', read.days.find((d) => d.day === today)?.steps) : undefined;
    for (const [at, steps] of [...(read.notes ?? []), ...(now !== undefined ? [[read.to, now] as [number, number]] : [])].sort((a, b) => a[0] - b[0])) {
      if (sane('steps', steps) === undefined) continue;
      const day = dayKeyAt(at, c.tz), w = wallClock(at, c.tz);
      noted.set(day, [...(noted.get(day) ?? []), [w.h * 60 + w.min, Math.round(steps)]]);
    }
    for (const day of new Set([...days.keys(), ...noted.keys()])) {
      const live = records.filter((r): r is HealthDay => r.kind === 'healthDay' && r.day === day && !r.deleted);
      const mine = live.find((r) => r.id === `health:${day}`) ?? live[0], id = here.has(`health:${day}`) ? `watch:day:${day}` : `health:${day}`;
      const set: Record<string, unknown> = { ...days.get(day) };
      // a day from old Aven: a count only grows, and the bigger one is the later one
      if (mine && mine.source !== 'watch') for (const k of ['steps', 'distanceM', 'activeKcal'] as const) if ((mine[k] ?? 0) > ((set[k] as number | undefined) ?? 0)) delete set[k];
      const stepsAt = withNotes(mine?.stepsAt ?? [], noted.get(day) ?? []);
      if (stepsAt.length) set.stepsAt = stepsAt;
      if (!mine) {
        if (here.has(id) || !Object.keys(set).length) continue;
        out.ops.push({ op: 'create', record: { id, kind: 'healthDay', day, at: Math.min(read.to, noonOf(day)), tz: c.tz, ...set } as NewRecord });
        out.days++;
        continue;
      }
      const differs = Object.fromEntries(Object.entries(set).filter(([k, v]) => !deepEqual((mine as unknown as Record<string, unknown>)[k], v)));
      if (Object.keys(differs).length) { out.ops.push({ op: 'update', id: mine.id, ifRev: mine.rev, set: differs }); out.days++; }
    }
  }
}

/** What a sync may take off a record again when the watch no longer says it. */
const ENTRY_FIELDS: Partial<Record<AnyRecord['kind'], (keyof Sleep | keyof Activity)[]>> = {
  sleep: ['minutes', 'awakeMin', 'lightMin', 'deepMin', 'remMin', 'stageList', 'avgHr', 'heart'],
  activity: ['name', 'avgHr', 'maxHr', 'kcal', 'distanceM'],
};
const noonOf = (day: string) => Date.parse(`${day}T12:00:00Z`);

/** At most one count per half hour, in order; the later one of two stands. */
function withNotes(had: [number, number][], more: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const n of [...had, ...more].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    if ((out.length > 1 && n[0] - out.at(-2)![0] < NOTE_EVERY) || out.at(-1)?.[0] === n[0]) out.pop();
    out.push(n);
  }
  return out;
}

/** The action that writes it, or nothing to write. Not in the history list: the person did nothing. */
export function watchAction(p: WatchPlan): ActionInput | undefined {
  return p.ops.length ? { id: `${WATCH_ACTION}${newId()}`, type: WATCHED, label: 'From the watch', source: 'watch', ops: p.ops } : undefined;
}

// ── which days to read ────────────────────────────────────

/** Samsung hands a night over late and changes the latest ones, so every sync reads the last two weeks again. */
const AGAIN_DAYS = 14;
/** The first time, everything there is comes in once: later only what is new stays readable. Two years, a month at a time, the newest first: the page says how far back it is. */
const BACK_DAYS = 730, BACK_PIECE = 30;
const CHUNK_DAYS = 60;
/** What the phone remembers between syncs. `backTo`: how far back the first reading has come. */
export interface WatchMemory { lastAt?: number; backTo?: number; backDone?: true }

export interface ReadWindow { from: number; to: number }
/** Whole days: half a day would give half its average. */
const morning = (ms: number, tz: string) => { const w = wallClock(ms, tz); return Math.floor(ms / MIN) * MIN - (w.h * 60 + w.min) * MIN; };
/** The latest days, more of them when the app hasn't been open for a while. Longer than this can say (`awayTooLong`): the older days come again too. */
export const awayTooLong = (m: WatchMemory, now: number) => m.lastAt !== undefined && now - m.lastAt > (CHUNK_DAYS - 3) * DAY;
export const recentWindow = (m: WatchMemory, now: number, tz: string): ReadWindow =>
  ({ from: morning(now - Math.min(CHUNK_DAYS, Math.max(AGAIN_DAYS, m.lastAt === undefined ? 0 : (now - m.lastAt) / DAY + 2)) * DAY, tz), to: now });
/** The next older piece, or nothing left. */
export function olderWindow(m: WatchMemory, now: number, tz: string): ReadWindow | undefined {
  const to = m.backTo ?? morning(now - AGAIN_DAYS * DAY, tz), first = now - BACK_DAYS * DAY;
  return m.backDone || to <= first ? undefined : { from: morning(to - BACK_PIECE * DAY, tz), to };
}
