/**
 * DRAFT contract (docs/contracts.md): the day snapshot (MASTER-PLAN.md §2.1, §3.4).
 *
 * Whenever the day changes, the engine writes one small file: today's number and brief, the next thing to do, and the
 * workout he could start next. The widget, the watch's idle screen and Coach notices draw from it without needing
 * JavaScript awake.
 *
 * Rules every side keeps:
 * - It is written to a spare file and swapped in whole, so nobody ever reads half of one.
 * - It carries a running number. A slower writer can never overwrite a newer snapshot, and a surface ignores one older
 *   than what it already shows. The running number is the engine's own action counter at the moment it was built
 *   (every saved change raises it), then the time it was built for: newer data wins, and for the same data the later
 *   build wins (the brief follows the time of day).
 * - It never describes a running workout. While the core runs one, every surface draws the workout from the core's
 *   state (`journal.ts`) and ignores the snapshot's `next` and `workout`.
 */
import type { Engine } from '../engine/engine';
import type { Settings } from '../engine/model';
import { dayKeyAt, wallClock } from '../engine/time';
import { moment } from '../home/brief';
import { homeNumbers } from '../home/numbers';
import { parseJson, readFormat, type Read } from './format';

export const SNAPSHOT_FORMAT = 1;
/** The brief's headline on the home, the widget and the wrist: at most this many characters (DESIGN.md §9). */
export const BRIEF_MAX = 60;

export interface DaySnapshot {
  kind: 'aven.day';
  format: number;
  /** the engine's action counter when it was built: see the rules above */
  seq: number;
  /** the time (ms) it was built for */
  builtAt: number;
  tz: string;
  /** the day it describes (YYYY-MM-DD, after his day-start hour) */
  day: string;
  /** false: there is no data on this phone yet and the numbers are examples */
  real: boolean;
  /** today's one number: kcal left when a target is set, else kcal logged; null when nothing is known */
  number: { what: 'kcalLeft' | 'kcalLogged'; value: number; unit: 'kcal' } | null;
  brief: { title: string; body: string; by: 'rules' | 'coach' };
  /** the next thing to do, with the action a tap starts */
  next: { label: string; title: string; detail: string; action: string } | null;
  /** the workout he could start next */
  workout: { routineId?: string; name: string; detail: string } | null;
  trainedToday: boolean;
  food: { kcal: number; kcalGoal: number | null; protein: number; proteinGoal: number | null; entries: number };
  water: { ml: number; goalMl: number | null };
  health: { sleepMin: number | null; steps: number | null; restHr: number | null };
}

/** Cut a headline to BRIEF_MAX at a word, never mid-word. */
export function fitBrief(text: string): string {
  if (text.length <= BRIEF_MAX) return text;
  const cut = text.slice(0, BRIEF_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 20 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

/**
 * Build the snapshot from the engine's saved data, with the same rules the home uses (so they never disagree). The
 * records and the action counter come from one read of the database: a change still being saved is never in a
 * snapshot, and the numbers always belong to the counter they carry.
 */
export async function buildSnapshot(e: Engine, now: number, tz: string): Promise<DaySnapshot> {
  const { records, actions } = await e.stored();
  const seq = actions.reduce((n, a) => Math.max(n, a.seq ?? 0), 0);
  const saved = {
    allRecords: () => records,
    all: (kind: string, includeDeleted = false) => records.filter((r) => r.kind === kind && (includeDeleted || !r.deleted)),
  } as unknown as Engine;
  const d = homeNumbers(saved, now, tz);
  const m = moment({ d, hour: wallClock(now, tz).h, when: '' });
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const day = dayKeyAt(now, tz, settings?.dayStartHour ?? 0);
  const number = !d.real ? null
    : d.kcalLeft !== null ? { what: 'kcalLeft' as const, value: d.kcalLeft, unit: 'kcal' as const }
    : d.foodEntriesToday > 0 ? { what: 'kcalLogged' as const, value: d.kcalLogged, unit: 'kcal' as const } : null;
  return {
    kind: 'aven.day', format: SNAPSHOT_FORMAT, seq, builtAt: now, tz, day, real: d.real, number,
    brief: { title: fitBrief(m.title), body: m.body, by: 'rules' },
    next: m.next,
    workout: d.workout ? { ...(d.workout.id ? { routineId: d.workout.id } : {}), name: d.workout.name, detail: d.workout.detail } : null,
    trainedToday: d.trainedToday,
    food: { kcal: d.kcalLogged, kcalGoal: d.kcalGoal, protein: d.protein, proteinGoal: d.proteinGoal, entries: d.foodEntriesToday },
    water: { ml: d.waterMl, goalMl: d.waterGoalMl },
    health: { ...d.health },
  };
}

/** a is newer than b: more data, or the same data built for a later time */
export const newer = (a: Pick<DaySnapshot, 'seq' | 'builtAt'>, b: Pick<DaySnapshot, 'seq' | 'builtAt'>) =>
  a.seq > b.seq || (a.seq === b.seq && a.builtAt > b.builtAt);

/** Read a snapshot file. `shown`: what the surface already shows; an older or equal snapshot is not taken. */
export function readSnapshot(text: string, shown?: Pick<DaySnapshot, 'seq' | 'builtAt'>): Read<DaySnapshot> | { ok: false; why: 'older' } {
  const j = parseJson(text);
  if (!j.ok) return { ok: false, why: 'invalid', detail: 'not JSON' };
  const f = readFormat(j.value, 'aven.day', SNAPSHOT_FORMAT);
  if (!f.ok) return f;
  const o = j.value as Record<string, unknown>;
  for (const k of ['seq', 'builtAt'] as const) if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) return { ok: false, why: 'invalid', detail: `no ${k}` };
  if (typeof o.day !== 'string' || !o.brief || typeof (o.brief as { title?: unknown }).title !== 'string') return { ok: false, why: 'invalid', detail: 'missing fields' };
  if (((o.brief as { title: string }).title).length > BRIEF_MAX) return { ok: false, why: 'invalid', detail: 'brief too long' };
  const snap = j.value as DaySnapshot;
  if (shown && !newer(snap, shown)) return { ok: false, why: 'older' };
  return { ok: true, value: snap };
}

/** The few file operations the writer needs (Expo's file system on the phone; a map in the tests). */
export interface Files {
  read(path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
  /** replaces `to` in one step */
  move(from: string, to: string): Promise<void>;
}

/**
 * Write the snapshot: to a spare file, then swapped in whole. Not written over a newer one (a background turn that
 * started before an app-open and finishes after it), nor over one from a newer Aven. Runs inside the engine's one
 * writer (MASTER-PLAN.md §3.4), so two writers never check and swap at the same moment.
 */
export async function writeSnapshot(files: Files, snap: DaySnapshot, path: string): Promise<'written' | 'older' | 'tooNew'> {
  const now = await files.read(path);
  if (now !== null) {
    const cur = readSnapshot(now);
    if (!cur.ok && cur.why === 'tooNew') return 'tooNew';
    if (cur.ok && !newer(snap, cur.value)) return 'older';
  }
  const spare = `${path}.next`;
  await files.write(spare, JSON.stringify(snap));
  await files.move(spare, path);
  return 'written';
}
