/**
 * Backup and restore (DATA-MODEL.md §7).
 *
 * - Export: one versioned file with a checksum (SHA-256 over the content), so a damaged or cut-off file is caught before
 *   anything is touched.
 * - Restore: a preview first ("found 214 workouts, 1,302 foods"), then merge or replace. Either is ONE action (one
 *   transaction, one Undo), after a last-known-good copy. A wrong, newer, damaged or half file changes nothing.
 */
import { asEngineError, type Engine, type Result } from './engine';
import { SCHEMA, type Action, type Activity, type AnyRecord, type HealthDay, type Kind, type Plan, type Settings } from './model';
import { BOOK, checkRecord, uses, type Op } from './plan';
import { canonicalJson, deepEqual, newId, sha256 } from './util';
import { migrateRecord } from './migrations';
import { isPacked, packAll, unpack, type Saved } from './packed';
import { activityKey, asOldSaid, blankPlan, comparedTo, deletedBy, importWrote, knownFrom, latest, madeWay, noted, onlyTalk, planned, restoreSettings, sameContent, settingsBase, settingsLog, settingsNew, WEEKDAY, type Talk } from './mergeOld';
import { dayMoves } from './settings';
import { dateWords, dayKeyAt } from './time';
import { nameList } from './import-words';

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
  /** Watch workouts deleted in old Aven, by Health Connect id (added 24 Dec 2026). Beside the checksums, so a build that doesn't know it still takes the file. */
  watchGone?: string[];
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

/** The engine's own note of watch workouts that were deleted in old Aven: there is no record of them to delete here, and the watch still hands them over (src/health/watch.ts). */
export const WATCH_GONE = 'watch.gone';
export async function keepGone(e: Engine, ids: string[] | undefined) {
  if (!ids?.length) return;
  const had = (await e.meta<string[]>(WATCH_GONE)) ?? [], all = [...new Set([...had, ...ids])];
  if (all.length > had.length) await e.setMeta(WATCH_GONE, all);
}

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
  const { records, actions } = await e.stored(), gone = await e.meta<string[]>(WATCH_GONE);
  const b: BackupFile = { app: 'a2-backup', format: 1, schema: SCHEMA, exportedAt: now.toISOString(), counts: countKinds(records), records, actions, checksum: await checksumOf({ schema: SCHEMA, records, actions }), ...(gone?.length ? { watchGone: gone } : {}) };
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

/**
 * The schema a file says when its history is packed (packed.ts): its records are schema 1, but an app from before 27 Dec 2026
 * can't read the history, and says "made by a newer Aven 2" instead of misreading it. The next SCHEMA is 3.
 */
const PACKED = 2;
/** A backup as the text of its file, with nothing in the history said twice. One that has nothing to pack reads in every version. */
export function backupText(b: BackupFile): string {
  const actions = packAll(b.actions);
  return JSON.stringify(actions.some(isPacked) ? { ...b, schema: PACKED, actions } : b);
}

/** The file name a backup is saved under. */
export const backupName = (now = new Date()) => `aven2-backup-${now.toISOString().slice(0, 10)}.json`;

export type ParseProblem = 'notJson' | 'oldAven' | 'notBackup' | 'newer' | 'checksum' | 'records';
export type Parsed = { ok: true; backup: BackupFile } | { ok: false; problem: ParseProblem; detail: string };

/** A file's text → a checked backup, or what is wrong with it. Nothing is written here. */
export async function parseBackup(text: string): Promise<Parsed> {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, problem: 'notJson', detail: 'The file is damaged, or only part of it came along. Try another backup, or save this one again.' }; }
  let o = j as Omit<Partial<BackupFile>, 'app'> & { app?: string; data?: unknown };
  if (o?.app === 'aven' && o.data) return { ok: false, problem: 'oldAven', detail: 'This is an old Aven backup. Use "Import from old Aven" instead.' };
  if (o?.app !== 'a2-backup' || o.format !== 1 || !Array.isArray(o.records) || !Array.isArray(o.actions) || typeof o.schema !== 'number' || typeof o.checksum !== 'string') {
    return { ok: false, problem: 'notBackup', detail: 'This is not an Aven 2 backup.' };
  }
  if (o.watchGone !== undefined && !(Array.isArray(o.watchGone) && o.watchGone.every((x) => typeof x === 'string'))) return { ok: false, problem: 'records', detail: 'The list of deleted watch workouts in the file is broken.' };
  if (o.schema === PACKED) {
    // the checksum is of what the file says, not of how it is packed
    try { o = { ...o, schema: SCHEMA, actions: unpack(o.actions as Saved[]) }; } catch { return { ok: false, problem: 'records', detail: 'The history in the file is broken.' }; }
  }
  if (o.schema! > SCHEMA) return { ok: false, problem: 'newer', detail: 'This backup was made by a newer Aven 2. Update the app first.' };
  if ((await checksumOf(o as BackupFile)) !== o.checksum) return { ok: false, problem: 'checksum', detail: 'Something in this file changed after it was saved, so Aven can\'t trust what it says. Try another backup.' };
  if (o.extras !== undefined) {
    const x = o.extras as Partial<Extras> | null;
    const shaped = !!x && typeof x === 'object' && typeof x.cutoff === 'string' && typeof x.checksum === 'string'
      && (x.coach === undefined || (typeof x.coach === 'object' && x.coach !== null && Object.values(x.coach).every((v) => typeof v === 'string')))
      && (x.journal === undefined || (Array.isArray(x.journal?.lines) && typeof x.journal?.after === 'object' && x.journal.after !== null));
    if (!shaped || (await extrasSum(x as Extras)) !== x.checksum) return { ok: false, problem: 'checksum', detail: 'The Coach\'s part of this file changed after it was saved, so Aven can\'t trust what it says. Try another backup.' };
  }
  const seen = new Set<string>();
  for (const r of o.records!) {
    const bad = checkRecord(r);
    if (bad) return { ok: false, problem: 'records', detail: `A record in the file is broken: ${bad}.` };
    if (seen.has(r.id)) return { ok: false, problem: 'records', detail: `The record ${r.id} is in the file twice.` };
    seen.add(r.id);
  }
  if (!o.actions!.every(readable)) return { ok: false, problem: 'records', detail: 'The history in the file is broken.' };
  const b = o as BackupFile;
  // an older backup: its records are brought up to this version, the same way the phone's own data is
  if (b.schema < SCHEMA) return { ok: true, backup: { ...b, schema: SCHEMA, records: b.records.map((r) => migrateRecord(r as unknown as Record<string, unknown>, b.schema)) as unknown as AnyRecord[] } };
  return { ok: true, backup: b };
}

const dict = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** Has an action everything that reading the log back needs (mergeOld.ts)? */
function readable(a: unknown): boolean {
  if (!dict(a) || typeof a.id !== 'string' || typeof a.type !== 'string' || typeof a.at !== 'number' || !Array.isArray(a.changes)) return false;
  const maybe = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || ok(v);
  return a.changes.every((c) => dict(c) && typeof c.id === 'string' && typeof c.kind === 'string' && dict(c.after) && maybe(c.before, dict)) &&
    maybe(a.old, (v) => dict(v) && Object.values(v).every((x) => x === null || dict(x))) && [a.picked, a.dated].every((p) => maybe(p, (v) => dict(v) && Object.values(v).every((x) => typeof x === 'number'))) &&
    maybe(a.saved, (v) => dict(v) && typeof v.from === 'number' && typeof v.to === 'number');
}

export interface Preview {
  /** what the file holds, live records only, by kind */
  found: Partial<Record<Kind, number>>;
  /** in plain words, the big ones first: "214 workouts, 1,302 foods" */
  summary: string;
  /** compared with this phone, live ones */
  newHere: number;
  same: number;
  newerInFile: number;
  newerOnPhone: number;
  /** deleted in the file and live here: they go here too, by name */
  removed: AnyRecord[];
  /** exercises deleted here that come back, because something that comes in uses them */
  back: AnyRecord[];
  /** changed on both phones, each in its own way: the later change counts */
  both: AnyRecord[];
  /** the week they had here goes for the one in the file */
  week: boolean;
  /** what the Coach's first talk made here and what comes in makes way for (mergeOld.ts `madeWay`) */
  way: AnyRecord[];
  /** everything the restore writes, also what was deleted in the file and never was here */
  writes: number;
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
  reminder: ['reminder', 'reminders'], foodItem: ['saved food', 'saved foods'], dayNote: ['day note', 'day notes'],
};
/** What a file or an import holds, in words. A workout is one that was finished, like on every screen: one started and thrown away is none
 * (OnePlus, 27 Dec: 51 in the Coach's welcome, 64 on You, for the same file). */
export const holds = (records: AnyRecord[]): string => summarise(countKinds(records.filter((r) => r.kind !== 'session' || r.state === 'finished')));
export function summarise(counts: Partial<Record<Kind, number>>): string {
  const order: Kind[] = ['session', 'set', 'food', 'water', 'bodyweight', 'activity', 'routine', 'exercise', 'foodItem', 'memory', 'reminder', 'measurement', 'dayNote', 'healthDay', 'sleep'];
  const parts = order.filter((k) => counts[k]).map((k) => `${counts[k]!.toLocaleString('en-GB')} ${WORDS[k]![counts[k] === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

/** The same but for the bookkeeping: writing it would change nothing. */
const same = (a: AnyRecord, b: AnyRecord) => { const plain = (r: AnyRecord) => Object.fromEntries(Object.entries(r).filter(([k]) => !BOOK.includes(k))); return deepEqual(plain(a), plain(b)); };

interface One { op?: Op; took: string[]; kept: string[]; /** settings: the keys the file's phone gave, and the ones both had the same */ from?: string[]; agreed?: string[] }
/** Both sides of a restore: the records and the whole log of this phone, and the file's. */
interface Sides { here: Map<string, AnyRecord>; mine: Action[]; file: Action[]; types: Map<string, string>; fileTypes: Map<string, string>; /** each Undo and what it undid */ undid: Map<string, string>; fileUndid: Map<string, string>; /** what old Aven had said on each */ old: { mine: Known; file: Known }; /** only the first talk was here */ talk?: Talk }
/** `copied`: was the last thing written in a record, its day aside, an import? */
type Known = ReturnType<typeof knownFrom> & { copied: Map<string, boolean> };
function knownOn(actions: Action[]): Known {
  const copied = new Map<string, boolean>(), before = new Map<string, Map<string, boolean>>();
  for (const a of [...actions].sort((x, y) => (x.seq ?? 0) - (y.seq ?? 0))) {
    const was = new Map<string, boolean>(), undone = a.undoes ? before.get(a.undoes) : undefined;
    for (const ch of a.changes) if (Object.keys(ch.after).some((k) => k !== 'day' && !BOOK.includes(k))) {
      was.set(ch.id, copied.get(ch.id) ?? false);
      // a change of their own taken back leaves the copy it was; an import or a restore taken back is their word
      copied.set(ch.id, /^(import|restore)\./.test(a.type) || (undone?.get(ch.id) ?? false));
    }
    if (!/^(import|restore)\./.test(a.type)) before.set(a.id, was);
  }
  return { ...knownFrom(actions, true), copied };
}
const typesOf = (actions: Action[]) => new Map(actions.map((a) => [a.id, a.type]));
const undidIn = (actions: Action[]) => new Map(actions.flatMap((a) => (a.undoes ? [[a.id, a.undoes] as const] : [])));
const sides = (b: BackupFile, stored: AnyRecord[], actions: Action[]): Sides => ({ here: new Map(stored.map((r) => [r.id, r])), mine: actions, file: b.actions, types: typesOf(actions), fileTypes: typesOf(b.actions), undid: undidIn(actions), fileUndid: undidIn(b.actions), old: { mine: knownOn(actions), file: knownOn(b.actions) }, talk: onlyTalk(stored, actions) });

/** The day of a part of a workout is only ever the workout's: no change of its own. */
const onDay = <T extends object>(r: AnyRecord, x: T): T => (r.kind === 'slot' || r.kind === 'set' ? { ...x, day: r.day } : x);
/** Is it the person's (`own`), or only what an import copied? */
const whose = (x: AnyRecord, known: Known, types: Map<string, string>) => {
  const by = x.deleted ? deletedBy(x, types) : undefined, base = known.base(x);
  if (by) return by === 'person' ? 'own' : by === 'import' ? 'copy' : 'unsure';
  if (!base) return x.source === 'import' ? 'unsure' : 'own';
  return !asOldSaid(onDay(x, base), x) ? 'own' : (importWrote(x) || known.copied.get(x.id)) && !base.deleted ? 'copy' : 'unsure';
};

/** Deleted on that phone (its log) only because an import or a restore was taken back there: nobody deleted the thing itself. */
function tookBack(r: AnyRecord, undid: Map<string, string>, types: Map<string, string>): boolean {
  const undone = r.deleted && undid.get(r.deleted.by);
  return !!undone && /^(import|restore)\./.test(types.get(undone) ?? '');
}

/**
 * Does the file's version of a record come in? What a person changed beats what an import only copied, however late that
 * import was, and of two copies the later read of old Aven counts. Otherwise the one touched last.
 */
function fileWins(r: AnyRecord, cur: AnyRecord, s: Sides): boolean {
  // the wrong backup taken back, and now the right one: what both hold comes in again (Codex, 24 Dec)
  if (cur.deleted) return !r.deleted && tookBack(cur, s.undid, s.types);
  // the day alone comes along with the workout, further on
  if (same(cur, onDay(cur, r))) return false;
  const mine = whose(cur, s.old.mine, s.types), theirs = whose(r, s.old.file, s.fileTypes), read = s.old.file.saved;
  if (mine === 'copy' && theirs === 'copy' && read) { const age = comparedTo(read, s.old.mine.saved); if (age !== 'unsure') return age === 'newer'; }
  if (mine === 'own' && theirs === 'copy') return false;
  // taking an import or a restore back on the other phone is no delete here
  if (tookBack(r, s.fileUndid, s.fileTypes)) return false;
  return (mine === 'copy' && theirs === 'own') || r.updatedAt > cur.updatedAt;
}

const NIGHT = ['sleepSaid', 'sleepMin', 'sleepStart', 'sleepEnd', 'sleepWas'] as const, NAP = ['napOwnMin'] as const;
/**
 * A day's steps and its night are one record, but two things: a night (or a nap) somebody typed on one phone stays beside
 * the newer steps of the other, unless it was typed there too or taken away there (Codex, 29 Dec).
 */
function withNight(op: Op | undefined, r: HealthDay, cur: HealthDay, s: Sides): Op | undefined {
  const [from, to, log] = op ? [cur, r, s.file] : [r, cur, s.mine], told: Record<string, unknown> = {};
  for (const keys of [NIGHT, NAP]) {
    if (from[keys[0]] === undefined || to[keys[0]] !== undefined || log.some((a) => a.changes.some((ch) => ch.id === to.id && ch.before && ch.before[keys[0]] != null))) continue;
    for (const k of keys) if (from[k] !== undefined || to[k] !== undefined) told[k] = from[k] ?? null;
  }
  if (!Object.keys(told).length) return op;
  if (!op) return { op: 'update', id: cur.id, set: told };
  const { stamp: _s, ...day } = r;
  return { op: 'put', when: 'always', record: Object.fromEntries(Object.entries({ ...day, ...told }).filter(([, v]) => v !== null)) as unknown as HealthDay };
}

/** Changed by the person on both phones, each in its own way, since an import brought it to both. */
const onBoth = (r: AnyRecord, cur: AnyRecord, s: Sides) => !cur.deleted && !r.deleted && !!s.old.mine.base(cur) && !!s.old.file.base(r) && !sameContent(r.kind, onDay(cur, r), cur)
  && whose(cur, s.old.mine, s.types) === 'own' && whose(r, s.old.file, s.fileTypes) === 'own';

/**
 * The settings and the plan are one record each, and a new phone makes its own at once: compared by when they were last
 * touched, those empty ones would beat the file's (22 Dec). So settings are put together one by one (mergeOld.ts
 * `restoreSettings`), and a week nobody ever set loses to one somebody did. Where an Undo removed either here, the file's
 * comes in. Undefined: the usual rule holds (the newer one wins, what the person deleted stays deleted).
 */
function restoreOne(r: AnyRecord, s: Sides): One | undefined {
  const nothing = { took: [], kept: [] }, cur = s.here.get(r.id);
  if ((r.kind !== 'settings' && r.kind !== 'plan') || !cur) return undefined;
  if (r.deleted) return deletedBy(r, s.fileTypes) === 'person' ? undefined : nothing;
  if (cur.deleted) return deletedBy(cur, s.types) === 'person' ? undefined : { op: { op: 'put', record: r, when: 'always' }, ...nothing };
  if (r.kind === 'settings') {
    const x = restoreSettings(cur as Settings, r, { mine: { ...settingsLog(s.mine), saved: s.old.mine.saved }, file: { ...settingsLog(s.file), saved: s.old.file.saved } }, { records: s.here }, s.talk?.settings);
    return { ...(Object.keys(x.set).length ? { op: { op: 'update', id: cur.id, set: x.set } } : {}), took: x.took, kept: x.kept, from: x.from, agreed: x.agreed };
  }
  if (blankPlan(r, s.file)) return nothing;
  if (s.talk?.week || blankPlan(cur as Plan, s.mine)) return { op: { op: 'put', record: r, when: 'always' }, ...nothing };
  return fileWins(r, cur, s) || sameContent('plan', r, cur) ? undefined : { took: [], kept: ['your week, as you have it here, not the one in the backup'] };
}

/** A restore's operations as they will land on this phone: what is written, what it kept though the file had it
 * otherwise, and parts of workouts from the file that have no place here. */
interface Plans { ops: Op[]; one: Map<string, One>; after: Map<string, AnyRecord>; kept: AnyRecord[]; gone: AnyRecord[]; /** the week, where it named a routine deleted here */ notes: string[]; /** exercises deleted here that what comes in needs */ back: AnyRecord[]; /** changed on both phones: the later one counts */ both: AnyRecord[]; /** made by the first talk, and gone for what comes in */ way: AnyRecord[]; /** its week too */ over: boolean }

/** `actions`: this phone's whole log (`allActions`), so settings picked long ago still count as picked. */
export function previewRestore(e: Engine, file: BackupFile, actions: Action[]): Preview {
  const b = aligned(file, e.allRecords());
  const p: Preview = { settings: { took: [], kept: [] }, found: countKinds(b.records), summary: holds(b.records), newHere: 0, same: 0, newerInFile: 0, removed: [], back: [], both: [], week: false, way: [], writes: 0, newerOnPhone: 0, deletedOnPhone: 0, onlyOnPhone: 0, exportedAt: b.exportedAt };
  const stored = e.allRecords(), { ops, one, after, kept, gone, notes, back, both, way, over } = mergePlans(b, stored, actions, e.moment());
  const inFile = new Set(b.records.map((r) => r.id)), held = new Set(kept.map((r) => r.id)), written = new Set(ops.map((x) => (x.op === 'put' ? x.record.id : (x as { id: string }).id)));
  p.writes = ops.length; p.back = back; p.both = both; p.way = way;
  p.week = written.has('plan') && (over || !one.get('plan')?.op) && !!e.get('plan') && !e.get('plan')!.deleted && !after.get('plan')?.deleted;
  for (const id of written) {
    const cur = e.get(id), goes = !!after.get(id)?.deleted;
    if (goes) { if (cur && !cur.deleted && !way.includes(cur)) p.removed.push(cur); } else if (cur && !cur.deleted) p.newerInFile++; else p.newHere++;
  }
  for (const x of one.values()) { p.settings.took.push(...x.took); p.settings.kept.push(...x.kept); }
  // on a phone with no settings yet they come in whole, and are named all the same: a reminder to train starts with them
  const own = e.get('settings'), theirs = after.get('settings');
  if (written.has('settings') && (!own || own.deleted) && theirs?.kind === 'settings' && !theirs.deleted) p.settings.took.push(...settingsNew(theirs, { records: after }));
  if (kept.length) p.settings.kept.push(`${nameList(kept, after)}, because of what you did with it on this phone`);
  p.settings.kept.push(...notes);
  if (gone.length) p.settings.kept.push(`${nameList(gone, after)} as it is here: the backup has a part more that has no place in it, so that stays out`);
  for (const r of b.records) {
    const cur = e.get(r.id);
    // deleted in the file and here: nothing anybody has, so it isn't counted ("2,178 are here already" for the 2,037 just saved: OnePlus, 30 Dec)
    if (!cur || written.has(r.id) || (cur.deleted && r.deleted)) continue;
    if (same(cur, r) || (one.has(r.id) && !r.deleted && !cur.deleted && sameContent(r.kind, r, cur))) p.same++;
    else if (cur.deleted && !r.deleted) p.deletedOnPhone++;
    else if (held.has(r.id) || one.has(r.id) || !cur.deleted || r.updatedAt <= cur.updatedAt) p.newerOnPhone++;
    else p.same++;
  }
  for (const r of stored) if (!inFile.has(r.id) && !r.deleted) p.onlyOnPhone++;
  return p;
}

/**
 * The operations a restore writes. Each one is decided again inside the write's transaction against the database (not
 * this screen's copy): merge writes what is new or newer and keeps phone deletes; replace makes the phone the file (the engine
 * deletes everything else, read from the database in the same transaction, so a record another tab just added goes too).
 */
function restoreOps(b: BackupFile, mode: 'merge' | 'replace', stored: AnyRecord[], actions: Action[], at: { now: number; tz: string }): Op[] {
  return mode === 'replace' ? b.records.map((record) => ({ op: 'put', record, when: 'always' })) : mergePlans(b, stored, actions, at).ops;
}
/**
 * Old Aven gave its watch activities new ids when it read them again, and Aven 2 has its own for one it read off the watch
 * itself, so two phones can hold the same one under two. The file's then goes by the id it has here, in its records and in
 * its log.
 */
function aligned(b: BackupFile, stored: AnyRecord[]): BackupFile {
  const old = (r: Activity) => r.id.startsWith('old:activity:'), imported = (r: AnyRecord): r is Activity => r.kind === 'activity' && (old(r) || !!r.hcId);
  const here = new Set(stored.map((r) => r.id)), inFile = new Set(b.records.map((r) => r.id)), to = new Map<string, string>();
  const strangers = b.records.filter(imported).filter((r) => !here.has(r.id));
  if (!strangers.length) return b;
  const free = stored.filter(imported).filter((r) => !inFile.has(r.id)).sort((x, y) => Number(!!x.deleted) - Number(!!y.deleted) || (x.id < y.id ? -1 : 1));
  for (const pass of [(x: Activity, y: Activity) => !!x.hcId && x.hcId === y.hcId, (x: Activity, y: Activity) => old(x) && old(y) && !(x.hcId && y.hcId) && activityKey(x) === activityKey(y)]) {
    for (const r of strangers) if (!to.has(r.id)) { const i = free.findIndex((x) => pass(x, r)); if (i >= 0) to.set(r.id, free.splice(i, 1)[0].id); }
  }
  if (!to.size) return b;
  const id = (x: string) => to.get(x) ?? x, inside = <T extends object>(x: T): T => ('id' in x && typeof x.id === 'string' ? { ...x, id: id(x.id) } : x);
  return { ...b, records: b.records.map((r) => (to.has(r.id) ? { ...r, id: id(r.id) } : r)),
    actions: b.actions.map((a) => (!a.changes.some((ch) => to.has(ch.id)) && !Object.keys(a.old ?? {}).some((k) => to.has(k)) ? a
      : { ...a, changes: a.changes.map((ch) => (to.has(ch.id) ? { ...ch, id: id(ch.id), after: inside(ch.after), ...(ch.before ? { before: inside(ch.before) } : {}) } : ch)),
        ...(a.old ? { old: Object.fromEntries(Object.entries(a.old).map(([k, v]) => [id(k), v])) } : {}) })) };
}

function mergePlans(file0: BackupFile, stored: AnyRecord[], actions: Action[], at: { now: number; tz: string }): Plans {
  const b = aligned(file0, stored), s = sides(b, stored, actions), both: AnyRecord[] = [], one = new Map<string, One>(), ops = new Map<string, Op>(), after = new Map(s.here);
  for (const record of b.records) {
    const x = restoreOne(record, s), cur = s.here.get(record.id);
    if (x) one.set(record.id, x);
    if (!x && cur && onBoth(record, cur, s)) both.push(cur);
    let op: Op | undefined = x ? x.op : (cur ? fileWins(record, cur, s) : !tookBack(record, s.fileUndid, s.fileTypes)) ? { op: 'put', record, when: 'always' } : undefined;
    if (record.kind === 'healthDay' && cur?.kind === 'healthDay' && !record.deleted && !cur.deleted) op = withNight(op, record, cur, s);
    if (!op) continue;
    ops.set(record.id, op);
    after.set(record.id, op.op === 'update' ? { ...cur!, ...op.set } as AnyRecord : op.op === 'put' ? op.record : record);
  }
  const hour = (r: AnyRecord | undefined) => (r?.kind === 'settings' && !r.deleted ? r.dayStartHour : 0), from = hour(s.here.get('settings')), to = hour(after.get('settings'));
  const today = dayKeyAt(at.now, at.tz, to), part = (r: AnyRecord | undefined) => (r?.kind === 'slot' || r?.kind === 'set' ? r : undefined);
  const kept: AnyRecord[] = [], gone: AnyRecord[] = [], file = new Map(b.records.map((r) => [r.id, r])), isLive = (id: string) => { const r = after.get(id); return !!r && !r.deleted; };
  /** as it is here, whatever the file says */
  const stay = (id: string) => { if (!ops.delete(id)) return false; const cur = s.here.get(id)!; after.set(id, cur); kept.push(cur); return true; };
  const drop = (id: string) => { ops.delete(id); gone.push(after.get(id)!); const cur = s.here.get(id); if (cur) after.set(id, cur); else after.delete(id); };
  // a set of theirs keeps the exercise it was done under
  for (const r of stored) if (r.kind === 'set' && !r.deleted && !ops.has(r.id) && !(file.get(r.id) && same(onDay(r, file.get(r.id)!), r))) {
    const was = s.here.get(r.slotId), is = after.get(r.slotId);
    if (was?.kind === 'slot' && is?.kind === 'slot' && !is.deleted && was.exerciseId !== is.exerciseId) stay(r.slotId);
  }
  // and one from the other phone too: the exercise comes with it, unless sets of theirs stand under it here
  for (const [id, op] of [...ops]) {
    const r = after.get(id), there = r?.kind === 'set' && !r.deleted ? file.get(r.slotId) : undefined, is = there && after.get(there.id);
    if (op.op !== 'put' || there?.kind !== 'slot' || is?.kind !== 'slot' || there.deleted || is.deleted || there.exerciseId === is.exerciseId) continue;
    // so does an exercise they corrected here
    const said = s.old.mine.base(is)?.exerciseId, swapped = (l: Action[]) => l.some((a) => a.changes.some((ch) => ch.id === is.id && ch.before && ch.after.exerciseId !== undefined));
    if (said !== undefined ? said !== is.exerciseId : swapped(s.mine) || !swapped(s.file)) { drop(id); continue; }
    if (stored.some((x) => x.kind === 'set' && x.slotId === is.id && !x.deleted && !(file.get(x.id) && same(onDay(x, file.get(x.id)!), x)))) { drop(id); continue; }
    ops.set(is.id, { op: 'update', id: is.id, set: { exerciseId: there.exerciseId } });
    after.set(is.id, { ...is, exerciseId: there.exerciseId });
  }
  // what the other phone deleted stays when something that stays needs it; a workout goes or stays whole
  const going = new Set([...ops.keys()].filter((id) => !isLive(id) && s.here.get(id) && !s.here.get(id)!.deleted));
  for (let more = true; more;) {
    more = false;
    const hold = (id: string) => { if (going.delete(id)) more = stay(id) || more; };
    for (const r of [...after.values()]) if (!r.deleted) { uses(r).forEach(hold); if (r.kind === 'plan') for (const id of [...going]) if (planned(r, id, today)) hold(id); }
    for (const id of [...going]) { const r = part(s.here.get(id)); if (r && isLive(r.sessionId) && file.get(r.sessionId)?.deleted) hold(id); }
    // a part of a workout (or of an exercise in it) that is deleted here has nowhere to go
    for (const id of [...ops.keys()]) {
      const r = part(after.get(id));
      if (r && !r.deleted && !(isLive(r.sessionId) && (r.kind === 'slot' || isLive(r.slotId)))) { drop(id); more = true; }
    }
  }
  // an exercise of their own that they deleted here is needed again when what comes in uses it
  const back: AnyRecord[] = [];
  for (const id of [...ops.keys()].filter(isLive)) for (const x of uses(after.get(id)!)) {
    const there = file.get(x);
    if (there?.kind !== 'exercise' || there.deleted || !after.get(x)?.deleted) continue;
    ops.set(x, { op: 'put', record: there, when: 'always' }); after.set(x, there); back.push(there);
  }
  // a week from the other phone doesn't bring back a routine that is deleted here
  const notes: string[] = [], week = ops.get('plan'), dead = (id: string | null | undefined) => !!id && !!after.get(id)?.deleted;
  if (week?.op === 'put' && !week.record.deleted) {
    const { stamp: _s, ...p } = structuredClone(week.record) as Plan, cur = s.here.get('plan') as Plan | undefined, name = (id: string | null | undefined) => { const r = id ? after.get(id) : undefined; return r?.kind === 'routine' ? r.name : 'free'; };
    let changed = false;
    for (const d of [1, 2, 3, 4, 5, 6, 0]) if (dead(p.weekly[d])) {
      const mine = cur && !cur.deleted && !dead(cur.weekly[d]) ? cur.weekly[d] ?? null : null;
      notes.push(`${WEEKDAY[d]} ${name(mine)} (the backup has ${name(p.weekly[d])}, which you deleted here)`);
      p.weekly[d] = mine; changed = true;
    }
    for (const k of ['overrides', 'extras'] as const) if (p[k]?.some((x) => dead(x.routineId))) { Object.assign(p, { [k]: p[k]!.filter((x) => !dead(x.routineId)) }); changed = true; }
    if (changed && cur && !cur.deleted && sameContent('plan', cur, p as Plan)) { ops.delete('plan'); after.set('plan', cur); }
    else if (changed) { ops.set('plan', { ...week, record: p as Plan }); after.set('plan', p as Plan); }
  }
  // the week the first talk made has made way: so do its workouts, and what else the file says better
  const over = !!s.talk?.week && ops.has('plan') && isLive('plan'), settings = after.get('settings'), goals = settings?.kind === 'settings' && one.get('settings')?.from?.some((k) => k === 'targets.kcal' || k === 'targets.protein') ? settings.targets : undefined;
  const way = s.talk ? madeWay(s.talk, after, { week: over, food: !!(goals?.kcal ?? goals?.protein), today, comes: (id) => file.has(id) }) : [];
  for (const r of way) { ops.set(r.id, { op: 'delete', id: r.id, ifExists: true }); after.set(r.id, { ...r, deleted: { at: at.now, by: '' } }); }
  // one that comes in goes on the day its workout has here
  for (const [id, op] of [...ops]) {
    const x = part(after.get(id)), was = x && file.get(x.sessionId)?.day, is = x && after.get(x.sessionId)?.day;
    if (op.op === 'update' && op.set.day !== undefined && x && is && is !== x.day) {
      const { day: _d, ...set } = op.set;
      if (Object.keys(set).length) ops.set(id, { ...op, set }); else ops.delete(id);
      after.set(id, { ...x, day: s.here.get(id)!.day } as AnyRecord);
    }
    if (op.op !== 'put' || !x || x.deleted || !is || was !== x.day || is === x.day) continue;
    const r = { ...x, day: is }, cur = s.here.get(id);
    if (cur && same(cur, r)) { ops.delete(id); after.set(id, cur); } else { ops.set(id, { ...op, record: r }); after.set(id, r); }
  }
  // a set added here goes with its workout to another day
  const along = [...after.values()].flatMap((r): Op[] => { const x = part(r), was = x && s.here.get(x.sessionId), is = x && after.get(x.sessionId);
    if (!x || x.deleted || !was?.day || !is?.day || was.day === is.day || x.day !== was.day) return [];
    const op = ops.get(x.id), to: Op = { op: 'update', id: x.id, set: { ...(op?.op === 'update' ? op.set : {}), day: is.day } };
    if (op?.op === 'update') ops.set(x.id, to);
    return op ? [] : [to]; });
  // a day start that comes in with the settings moves tonight's own things here with it, like changing it by hand does
  const moves = from === to ? [] : dayMoves([...after.values()], { ...at, from, to, stay: (id) => ops.has(id) || along.some((x) => x.op === 'update' && x.id === id) });
  // and a part that comes in goes with its workout there
  const newDay = new Map(moves.flatMap((m) => (m.op === 'update' && typeof m.set.day === 'string' ? [[m.id, m.set.day] as const] : [])));
  for (const [id, op] of ops) { const x = op.op === 'put' ? part(op.record) : undefined, day = x && newDay.get(x.sessionId); if (x && !x.deleted && day) ops.set(id, { op: 'put', record: { ...x, day }, when: 'always' }); }
  return { ops: [...ops.values(), ...along, ...moves], one, after, kept, gone, notes, back, both, way, over };
}

/**
 * What the log of this phone can't say about what the file brings, noted on the restore: what old Aven had said about it
 * (so the next import from old Aven still knows which changes are the person's own; wherever reading the changes back,
 * mergeOld.ts `knownFrom`, would give something else), when that was, and which settings the person had picked.
 */
function carried(file0: BackupFile, mode: 'merge' | 'replace', stored: AnyRecord[], actions: Action[], ops: Op[]): Pick<Action, 'saved' | 'old' | 'picked' | 'dated'> & { note: boolean } {
  const b = mode === 'merge' ? aligned(file0, stored) : file0, s = sides(b, stored, actions), { file, mine } = s.old;
  const old: NonNullable<Action['old']> = {}, picked: Record<string, number> = {}, dated: Record<string, number> = {}, here = settingsLog(actions), there = settingsLog(b.actions);
  const comes = new Set(ops.flatMap((x) => (x.op === 'put' ? [x.record.id] : [])));
  for (const r of b.records) {
    const cur = s.here.get(r.id), one = mode === 'merge' ? restoreOne(r, s) : undefined;
    const whole = mode === 'replace' || comes.has(r.id);
    if (!whole && !cur) continue;
    if (r.kind === 'settings' && !r.deleted) {
      const carry = (from: Map<string, number>, mine: Map<string, number>, to: Record<string, number>) => { for (const [k, t] of from) if (whole || one?.from?.includes(k) || (one?.agreed?.includes(k) && t > (mine.get(k) ?? 0))) to[k] = t; };
      carry(there.chosen, here.chosen, picked); carry(there.dated, here.dated, dated);
    }
    // a setting picked over there is weighed against what old Aven had said over there
    const want = whole ? file.base(r) : one?.from && cur ? settingsBase(cur as Settings, r as Settings, { mine: mine.base(cur), file: file.base(r) }, [...one.from, ...Object.keys(picked)]) : mine.base(cur!) ?? file.base(r);
    const read = cur ? mine.logged(r.id) : r.source === 'import' ? noted(r.kind, r as unknown as Record<string, unknown>) : undefined;
    if (!want && !read) continue;
    if (!want || !read || !!want.deleted !== !!read.deleted || !sameContent(r.kind, want, read) || (want.validFrom ?? read.validFrom) !== read.validFrom) old[r.id] = want ? { ...noted(r.kind, want), ...(want.deleted ? { deleted: true } : {}) } : null;
  }
  // only this phone's own reading of old Aven counts as one read here
  const theirs = file.saved && { from: file.saved.from, to: file.saved.to }, at = latest(mode === 'merge' ? [theirs, mine.saved] : [theirs]);
  // worth keeping even when the records are all the same already
  const note = Object.keys(old).length > 0 || Object.entries(picked).some(([k, t]) => t !== here.chosen.get(k)) || Object.entries(dated).some(([k, t]) => t !== here.dated.get(k)) || (!!at && at.to > (mine.saved?.to ?? 0));
  return { ...(at ? { saved: at } : {}), old, ...(Object.keys(picked).length ? { picked } : {}), ...(Object.keys(dated).length ? { dated } : {}), note };
}

/** Restore as one action, after a last-known-good copy. Returns the engine's result (one Undo takes it all back). */
export async function restore(e: Engine, b: BackupFile, mode: 'merge' | 'replace', actionId = newId('r')): Promise<Result> {
  // the date is only a label: a file without one still restores (Codex, 3 Dec: it threw here, after the snapshot)
  const at = Date.parse(b.exportedAt), { now, tz } = e.moment(), day = Number.isFinite(at) ? dateWords(dayKeyAt(at, tz), dayKeyAt(now, tz)) : 'an unknown day';
  try { await e.snapshot(`before restoring a backup from ${day} (${mode})`); } catch (err) { return { status: 'failed', error: asEngineError(err) }; }
  let extra: ReturnType<typeof carried> | undefined;
  const r = await e.commit({ id: actionId, type: `restore.${mode}`, label: `Backup from ${day}${mode === 'merge' ? '' : ', in place of everything here'}: ${holds(b.records)}`, source: 'import', ops: [], deleteOthers: mode === 'replace',
    opsFrom: (stored, actions) => { const ops = restoreOps(b, mode, stored, actions, e.moment()); extra = carried(b, mode, stored, actions, ops); return ops; }, mark: () => extra! });
  // only once the file is in: a restore that failed must not take a run of his away at the next sync (Codex, 29 Dec)
  if (r.status === 'saved' || r.status === 'noop') await keepGone(e, b.watchGone).catch(() => undefined);
  return r;
}

