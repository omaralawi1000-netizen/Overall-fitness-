/**
 * Backup and restore (DATA-MODEL.md §7).
 *
 * - Export: one versioned file with a checksum (SHA-256 over the content), so a damaged or cut-off file is caught before
 *   anything is touched.
 * - Restore: a preview first ("found 214 workouts, 1,302 foods"), then merge or replace. Either is ONE action (one
 *   transaction, one Undo), after a last-known-good copy. A wrong, newer, damaged or half file changes nothing.
 */
import { asEngineError, type Engine, type Result } from './engine';
import { SCHEMA, type Action, type AnyRecord, type Kind, type Plan, type Settings } from './model';
import { checkRecord, type Op } from './plan';
import { canonicalJson, deepEqual, newId, sha256 } from './util';
import { migrateRecord } from './migrations';
import { chosenHere, content, emptyPlan, knownFrom, restoreSettings, sameContent } from './mergeOld';

export interface BackupFile {
  app: 'a2-backup';
  format: 1;
  schema: number;
  exportedAt: string;
  counts: Partial<Record<Kind, number>>;
  records: AnyRecord[];
  actions: Action[];
  checksum: string;
  /** What else the phone keeps (added 9 Dec 2026, still format 1: a build that doesn't know it reads the records and ignores it). */
  extras?: Extras;
}

/**
 * Beside the records: the Coach's own store and, when a workout's lines are not all in history yet, those lines (a
 * recovery file). All of it is copied at one cut-off: these first, in one step, then the records; so anything the Coach
 * or the journal points at is in the records, and a line recorded meanwhile is in both (recording it twice adds nothing).
 */
export interface Extras {
  /** when everything in the file was copied */
  cutoff: string;
  /** the Coach's store (its talk, messages, ratings, spend), each value as stored */
  coach?: Record<string, string>;
  /** the live workout's lines not yet in history, and how far history had each workout at the cut-off */
  journal?: { lines: unknown[]; after: Record<string, number> };
  checksum: string;
}
/** What the phone hands over at the cut-off (the Coach's store and the journal are not the engine's). */
export interface ExtrasSource { coach?: Record<string, string>; journal?: { workoutId: string; seq: number }[] }

const checksumOf = (b: Pick<BackupFile, 'schema' | 'records' | 'actions'>) => sha256(canonicalJson({ schema: b.schema, records: b.records, actions: b.actions }));
const extrasSum = (x: Omit<Extras, 'checksum'>) => sha256(canonicalJson({ cutoff: x.cutoff, coach: x.coach ?? null, journal: x.journal ?? null }));
/** How far history has a workout: the highest journal line whose action is saved (src/contracts/record.ts `lineActionId`). */
const JOURNAL_ACTION = /^journal:(.+):(\d+)$/;

export function countKinds(records: AnyRecord[], liveOnly = true): Partial<Record<Kind, number>> {
  const out: Partial<Record<Kind, number>> = {};
  for (const r of records) if (!liveOnly || !r.deleted) out[r.kind] = (out[r.kind] ?? 0) + 1;
  return out;
}

export async function exportBackup(e: Engine, now = new Date(), extras?: () => ExtrasSource): Promise<BackupFile> {
  // the cut-off: what the phone keeps outside the engine first, in one step, then the records (see Extras)
  const outside = extras?.();
  // only what is saved: a change still being written (or that failed) is not in a backup
  const { records, actions } = await e.stored();
  const b: BackupFile = { app: 'a2-backup', format: 1, schema: SCHEMA, exportedAt: now.toISOString(), counts: countKinds(records), records, actions, checksum: await checksumOf({ schema: SCHEMA, records, actions }) };
  if (!outside || (!outside.coach && !outside.journal?.length)) return b;
  const x: Omit<Extras, 'checksum'> = { cutoff: now.toISOString() };
  if (outside.coach) x.coach = outside.coach;
  if (outside.journal?.length) {
    // the line before each workout's first is in history (the core hands over only what it hasn't been told is
    // recorded, and the rest timer's own lines leave no action); a saved action can only move that on
    const after = new Map<string, number>();
    for (const l of outside.journal) after.set(l.workoutId, Math.min(after.get(l.workoutId) ?? Infinity, l.seq - 1));
    for (const a of actions) {
      const m = JOURNAL_ACTION.exec(a.id);
      if (m && after.has(m[1])) after.set(m[1], Math.max(after.get(m[1])!, Number(m[2])));
    }
    x.journal = { lines: outside.journal, after: Object.fromEntries(after) };
  }
  return { ...b, extras: { ...x, checksum: await extrasSum(x) } };
}

/** The file name a backup is saved under. */
export const backupName = (now = new Date()) => `aven2-backup-${now.toISOString().slice(0, 10)}.json`;

export type ParseProblem = 'notJson' | 'oldAven' | 'notBackup' | 'newer' | 'checksum' | 'records';
export type Parsed = { ok: true; backup: BackupFile } | { ok: false; problem: ParseProblem; detail: string };

/** A file's text → a checked backup, or what is wrong with it. Nothing is written here. */
export async function parseBackup(text: string): Promise<Parsed> {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, problem: 'notJson', detail: 'The file is damaged or cut off (it is not complete JSON).' }; }
  const o = j as Omit<Partial<BackupFile>, 'app'> & { app?: string; data?: unknown };
  if (o?.app === 'aven' && o.data) return { ok: false, problem: 'oldAven', detail: 'This is an old Aven backup. Use "Import from old Aven" instead.' };
  if (o?.app !== 'a2-backup' || o.format !== 1 || !Array.isArray(o.records) || !Array.isArray(o.actions) || typeof o.schema !== 'number' || typeof o.checksum !== 'string') {
    return { ok: false, problem: 'notBackup', detail: 'This is not an Aven 2 backup.' };
  }
  if (o.schema > SCHEMA) return { ok: false, problem: 'newer', detail: 'This backup was made by a newer Aven 2. Update the app first.' };
  if ((await checksumOf(o as BackupFile)) !== o.checksum) return { ok: false, problem: 'checksum', detail: 'The file was changed or damaged after it was saved (its checksum doesn\'t match).' };
  if (o.extras !== undefined) {
    const x = o.extras as Partial<Extras> | null;
    const shaped = !!x && typeof x === 'object' && typeof x.cutoff === 'string' && typeof x.checksum === 'string'
      && (x.coach === undefined || (typeof x.coach === 'object' && x.coach !== null && Object.values(x.coach).every((v) => typeof v === 'string')))
      && (x.journal === undefined || (Array.isArray(x.journal?.lines) && typeof x.journal?.after === 'object' && x.journal.after !== null));
    if (!shaped || (await extrasSum(x as Extras)) !== x.checksum) return { ok: false, problem: 'checksum', detail: 'The Coach\'s part of the file was changed or damaged after it was saved (its checksum doesn\'t match).' };
  }
  const seen = new Set<string>();
  for (const r of o.records) {
    const bad = checkRecord(r);
    if (bad) return { ok: false, problem: 'records', detail: `A record in the file is broken: ${bad}.` };
    if (seen.has(r.id)) return { ok: false, problem: 'records', detail: `The record ${r.id} is in the file twice.` };
    seen.add(r.id);
  }
  const b = o as BackupFile;
  // an older backup: its records are brought up to this version, the same way the phone's own data is
  if (b.schema < SCHEMA) return { ok: true, backup: { ...b, schema: SCHEMA, records: b.records.map((r) => migrateRecord(r as unknown as Record<string, unknown>, b.schema)) as unknown as AnyRecord[] } };
  return { ok: true, backup: b };
}

export interface Preview {
  /** what the file holds, live records only, by kind */
  found: Partial<Record<Kind, number>>;
  /** in plain words, the big ones first: "214 workouts, 1,302 foods" */
  summary: string;
  /** compared with this phone */
  newHere: number;
  same: number;
  newerInFile: number;
  newerOnPhone: number;
  /** deleted on this phone but live in the file: merge keeps them deleted */
  deletedOnPhone: number;
  /** on this phone but not in the file: replace deletes them (softly, with Undo) */
  onlyOnPhone: number;
  exportedAt: string;
  /** settings that come in from the file, and settings or a week kept over a different one in it, in words */
  settings: { took: string[]; kept: string[] };
}

const WORDS: Partial<Record<Kind, [string, string]>> = {
  session: ['workout', 'workouts'], set: ['set', 'sets'], food: ['food', 'foods'], water: ['water', 'waters'], bodyweight: ['weigh-in', 'weigh-ins'],
  activity: ['activity', 'activities'], memory: ['memory card', 'memory cards'], routine: ['routine', 'routines'], healthDay: ['health day', 'health days'],
  measurement: ['measurement', 'measurements'], sleep: ['night', 'nights'], exercise: ['custom exercise', 'custom exercises'],
  foodItem: ['saved food', 'saved foods'],
};
export function summarise(counts: Partial<Record<Kind, number>>): string {
  const order: Kind[] = ['session', 'set', 'food', 'water', 'bodyweight', 'activity', 'routine', 'exercise', 'foodItem', 'memory', 'measurement', 'healthDay', 'sleep'];
  const parts = order.filter((k) => counts[k]).map((k) => `${counts[k]!.toLocaleString('en-GB')} ${WORDS[k]![counts[k] === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

const same = (a: AnyRecord, b: AnyRecord) => deepEqual({ ...a, rev: 0 }, { ...b, rev: 0 });

/**
 * The settings and the plan are one record each, and a new phone makes its own at once: compared by when they were last
 * touched, those empty ones would beat the file's (22 Dec). So settings are put together one by one (mergeOld.ts
 * `restoreSettings`), and a plan with nothing in it loses to one with something. A phone that has deleted either takes the file's.
 */
function restoreOne(cur: AnyRecord | undefined, r: AnyRecord, mine: Action[], file: Action[]): { op?: Op; took: string[]; kept: string[] } | undefined {
  const nothing = { took: [], kept: [] };
  if ((r.kind !== 'settings' && r.kind !== 'plan') || !cur) return undefined;
  if (r.deleted) return nothing;
  if (cur.deleted) return { op: { op: 'put', record: r, when: 'always' }, ...nothing };
  if (r.kind === 'settings') {
    const x = restoreSettings(cur as Settings, r, { mine: chosenHere(mine), file: chosenHere(file) });
    return { ...(Object.keys(x.set).length ? { op: { op: 'update', id: cur.id, set: x.set } } : {}), took: x.took, kept: x.kept };
  }
  if (emptyPlan(r)) return nothing;
  if (emptyPlan(cur as Plan)) return { op: { op: 'put', record: r, when: 'always' }, ...nothing };
  return r.updatedAt > cur.updatedAt || sameContent('plan', r, cur) ? undefined : { took: [], kept: ['your week, which you changed after this backup was made'] };
}

/** `actions`: this phone's log, whole when the caller has it, so settings picked long ago still count as picked. */
export function previewRestore(e: Engine, b: BackupFile, actions: Action[] = e.actions()): Preview {
  const p: Preview = { settings: { took: [], kept: [] }, found: countKinds(b.records), summary: summarise(countKinds(b.records)), newHere: 0, same: 0, newerInFile: 0, newerOnPhone: 0, deletedOnPhone: 0, onlyOnPhone: 0, exportedAt: b.exportedAt };
  const inFile = new Set<string>();
  for (const r of b.records) {
    inFile.add(r.id);
    const cur = e.get(r.id), one = restoreOne(cur, r, actions, b.actions);
    if (one) { p.settings.took.push(...one.took); p.settings.kept.push(...one.kept); }
    if (!cur) p.newHere++;
    else if (one) { if (one.op) p.newerInFile++; else if (r.deleted || one.kept.length) p.newerOnPhone++; else p.same++; }
    else if (same(cur, r)) p.same++;
    else if (cur.deleted && !r.deleted) p.deletedOnPhone++;
    else if (r.updatedAt > cur.updatedAt) p.newerInFile++;
    else p.newerOnPhone++;
  }
  for (const r of e.allRecords()) if (!inFile.has(r.id) && !r.deleted) p.onlyOnPhone++;
  return p;
}

/**
 * The operations a restore writes. Each one is decided again inside the write's transaction against the database (not
 * this screen's copy): merge writes what is new or newer and keeps phone deletes; replace makes the phone the file (the engine
 * deletes everything else, read from the database in the same transaction, so a record another tab just added goes too).
 */
export function restoreOps(b: BackupFile, mode: 'merge' | 'replace', stored: AnyRecord[] = [], actions: Action[] = []): Op[] {
  if (mode === 'replace') return b.records.map((record) => ({ op: 'put', record, when: 'always' }));
  const here = new Map(stored.map((r) => [r.id, r]));
  return b.records.flatMap((record): Op[] => {
    const one = restoreOne(here.get(record.id), record, actions, b.actions);
    return one ? (one.op ? [one.op] : []) : [{ op: 'put', record, when: 'newer' }];
  });
}

/**
 * What old Aven said, taken along with the records from the file, so the next import from old Aven still knows which
 * changes are the person's own. The log of this phone can't say it for what the file brings, so the restore notes it
 * (Action.old) wherever reading its changes back (mergeOld.ts `knownFrom`) would give something else.
 */
function carried(b: BackupFile, mode: 'merge' | 'replace', stored: AnyRecord[], actions: Action[]): Pick<Action, 'asOf' | 'old'> {
  const file = knownFrom(b.actions, true), mine = knownFrom(actions, true), here = new Map(stored.map((r) => [r.id, r]));
  const old: NonNullable<Action['old']> = {};
  for (const r of b.records) {
    const cur = here.get(r.id), whole = mode === 'replace' || !cur || (!cur.deleted && r.updatedAt > cur.updatedAt && r.kind !== 'settings');
    const want = whole ? file.base(r) : mine.base(cur) ?? file.base(r);
    const read = cur ? mine.logged(r.id) : r.source === 'import' ? content(r.kind, r) : undefined;
    if (!want && !read) continue;
    if (!want || !read || !!want.deleted !== !!read.deleted || !sameContent(r.kind, want, read)) old[r.id] = want ? { ...content(r.kind, want), ...(want.deleted ? { deleted: true } : {}) } : null;
  }
  const asOf = Math.max(file.asOf ?? 0, mode === 'merge' ? mine.asOf ?? 0 : 0);
  return { ...(asOf ? { asOf } : {}), old };
}

/** Restore as one action, after a last-known-good copy. Returns the engine's result (one Undo takes it all back). */
export async function restore(e: Engine, b: BackupFile, mode: 'merge' | 'replace', actionId = newId('r')): Promise<Result> {
  // the date is only a label: a file without one still restores (Codex, 3 Dec: it threw here, after the snapshot)
  const day = typeof b.exportedAt === 'string' ? b.exportedAt.slice(0, 10) : 'an unknown day';
  try { await e.snapshot(`before restoring a backup from ${day} (${mode})`); } catch (err) { return { status: 'failed', error: asEngineError(err) }; }
  let extra: ReturnType<typeof carried> = {};
  return e.commit({ id: actionId, type: `restore.${mode}`, label: `Restored a backup from ${day} (${mode === 'merge' ? 'merged' : 'replaced'}): ${summarise(countKinds(b.records))}`, source: 'import', ops: [], deleteOthers: mode === 'replace',
    opsFrom: (stored, actions) => { extra = carried(b, mode, stored, actions); return restoreOps(b, mode, stored, actions); }, mark: () => extra });
}

