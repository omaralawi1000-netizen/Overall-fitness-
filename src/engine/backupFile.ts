/**
 * One "Bring in a backup" for any file Omar picks: an old Aven backup or an Aven 2 backup. Reads it, says in plain words
 * what would come over, and writes nothing until `bringIn` is called (one action, one Undo, a last-known-good copy first).
 * An Aven 2 backup is merged (newer wins, deletes on this phone stay deleted), never a replace: replace stays a separate,
 * deliberate choice. Used by the phone app (src/native/data/backups.ts).
 */
import type { Engine, Result } from './engine';
import type { Action } from './model';
import { nameList } from './import-words';
import { onlyTalk } from './mergeOld';
import { parseBackup, previewRestore, restore, type BackupFile } from './backup';
import { dryRun, mapOld, readOldBackup, runImport, type Report } from './importOld';
import { dateWords, dayKeyAt, momentWords } from './time';
import { heldWords } from './units';
import { readLine, type JournalLine } from '../contracts/journal';
import { notRecorded, recordJournal, type Recorded } from '../contracts/record';

/** When a backup was made, on this phone's clock (the file keeps UTC) and in the words the list of copies uses. */
function madeAt(iso: unknown, o: { now: number; tz: string }): string {
  const ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? momentWords(ms, o.now, o.tz) : 'an unknown time';
}

export type BackupPlan =
  | { ok: true; kind: 'oldAven'; lines: string[]; writes: number; report: Report; /** when it was saved, if the file says */ at?: number }
  | { ok: true; kind: 'aven2'; lines: string[]; writes: number; backup: BackupFile; journal?: { lines: JournalLine[]; after: Record<string, number>; tz: string } }
  | { ok: false; lines: string[] };

export async function readBackupFile(e: Engine, text: string, o: { now: number; tz: string; /** the Coach's conversation here is only its first questions, or none */ firstTalk?: boolean }): Promise<BackupPlan> {
  const old = readOldBackup(text);
  if (old.ok) {
    const r = await dryRun(e, mapOld(old.data, { now: o.now, tz: o.tz, asOf: old.asOf, photos: old.photos, chat: old.chat }), { revive: true });
    const lines = [
      `An old Aven backup with ${r.summary}. Saved ${old.asOf ? momentWords(old.asOf, o.now, o.tz) : 'at an unknown time'}.`,
      `Will add ${r.toAdd}, change ${r.toUpdate} and remove ${r.toRemove}. Already up to date: ${r.already}. Deleted here before, stays deleted: ${r.deletedHere}.`,
      ...r.said,
    ];
    for (const s of r.skipped) lines.push(`Not brought over: ${s.count} × ${s.what}. ${s.why}`);
    return { ok: true, kind: 'oldAven', lines, writes: r.writes, report: r, ...(old.asOf ? { at: old.asOf } : {}) };
  }
  const p = await parseBackup(text);
  if (!p.ok) {
    // the old-Aven reader only knows "not old Aven"; an Aven 2 reader's reason is the useful one, unless the file is old Aven's in a newer format
    const detail = p.problem === 'oldAven' ? old.detail : p.detail;
    return { ok: false, lines: [`${detail} Nothing was changed.`] };
  }
  const actions = await e.allActions(), v = previewRestore(e, p.backup, actions), first = o.firstTalk && !!onlyTalk(e.allRecords(), actions);
  const { writes } = v;
  // a recovery file: the live workout's lines its history didn't hold yet, recorded once the file is in
  const raw = p.backup.extras?.journal;
  const read = (raw?.lines ?? []).map(readLine);
  const known = read.filter((x) => x.ok).map((x) => x.value);
  const journal = await notRecorded(e, known, { ...raw?.after });
  return {
    ok: true, kind: 'aven2', writes: writes + journal.length, backup: p.backup,
    lines: [
      `An Aven 2 backup from ${madeAt(v.exportedAt, o)} with ${v.summary}.`,
      `Will add ${v.newHere}, update ${v.newerInFile} to what the file has and remove ${v.removed.length + v.way.length}. The same: ${v.same}. Kept as on this phone: ${v.newerOnPhone}. Deleted on this phone, stays deleted: ${v.deletedOnPhone}.`,
      ...(v.removed.length ? [`Deleted in the backup, so it goes here too: ${nameList(v.removed, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.back.length ? [`Deleted here, but back because something that comes in uses it: ${nameList(v.back, new Map())}.`] : []),
      ...(v.both.length ? [`Changed on both phones, so the later change counts: ${nameList(v.both, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.way.length ? [`The Coach made these here, and they go for what the backup has: ${nameList(v.way, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.week ? ['Your week: the one in the backup comes in for the one you have here.'] : []),
      ...v.settings.took.map((t) => `Your settings: ${t}`), ...v.settings.kept.map((t) => `Kept yours: ${t}`),
      ...(p.backup.extras?.coach && Object.keys(p.backup.extras.coach).length ? [first ? 'It also holds your Coach conversation, which comes back too.' : 'It also holds the Coach conversation, which comes back only if this phone has none yet.'] : []),
      ...(journal.length ? [`It also holds ${journal.length} step${journal.length === 1 ? '' : 's'} of a workout not yet in history; they go in after the file.`] : []),
      ...(read.length > known.length ? [`${read.length - known.length} workout step${read.length - known.length === 1 ? '' : 's'} in the file need a newer Aven 2 and stay out.`] : []),
    ],
    ...(journal.length && raw ? { journal: { lines: known, after: { ...raw.after }, tz: o.tz } } : {}),
  };
}

/** The same for the Coach, in a breath: what they get back. The lines above are the details. */
export function inShort(p: Extract<BackupPlan, { ok: true }>, o: { now: number; tz: string; lang: 'en' | 'da' }): string {
  const old = p.kind === 'oldAven', da = o.lang === 'da', at = old ? p.at : Date.parse(p.backup.exportedAt), held = heldWords(old ? p.report.mapped.records : p.backup.records, o.lang);
  const from = at && Number.isFinite(at) ? `${da ? ' fra' : ' from'} ${dateWords(dayKeyAt(at, o.tz), dayKeyAt(o.now, o.tz), o.lang)}` : '', left = old && p.report.skipped.length > 0;
  return `${da ? 'Din backup' : 'Your backup'}${from}${held ? `: ${held}.` : '.'}${left ? (da ? ' Lidt småting kan ikke komme med. Det ligger stadig i din gamle Aven.' : ' A few small things can’t come along. They are still in your old Aven.') : ''}`;
}

/**
 * Write what `readBackupFile` showed. Re-decided inside the write, so anything that changed meanwhile is respected. A
 * recovery file's workout lines are then recorded from where the file's history stood (`journal`: how far each got).
 */
export async function bringIn(e: Engine, plan: Extract<BackupPlan, { ok: true }>): Promise<Result & { journal?: Recorded; /** how many of the workout's waiting steps went in */ steps?: number; said?: string[] }> {
  if (plan.kind === 'oldAven') return runImport(e, plan.report);
  const r = await restore(e, plan.backup, 'merge');
  if (!plan.journal || (r.status !== 'saved' && r.status !== 'noop')) return r;
  const { lines, tz, after } = plan.journal, waiting = await notRecorded(e, lines, after), journal = await recordJournal(e, lines, { tz, after });
  const steps = waiting.filter((l) => l.seq <= journal[l.workoutId].through).length;
  return { ...r, journal, ...(steps ? { steps, said: [`${steps} step${steps === 1 ? '' : 's'} of the workout went in.`] } : {}) };
}

/**
 * The newest file the person brought in that is still in, out of the latest changes (newest first). What a screen says about
 * it comes from here when it opens, so it is true however the last one went: finished with the page closed, or never written
 * because the phone ended the app. An import that ran by itself is not theirs to be told about.
 */
export const lastBroughtIn = (actions: readonly Action[], since: number): Action | undefined =>
  actions.find((a) => (a.type === 'import.oldAven' || a.type.startsWith('restore.')) && !a.auto && !a.undoneBy && a.changes.length > 0 && a.at >= since);

/**
 * Take an import or a restore back, as far as it can go without losing anything made since: what the person changed, and
 * whatever that hangs on (the whole workout of a set they added, the exercise of a routine they made), stays, and the
 * lines name it. The plain `engine.undo` stops instead when there is anything like that.
 */
export async function undoBringIn(e: Engine, actionId: string): Promise<{ r: Result; lines: string[] }> {
  const r = await e.undo(actionId, { skipConflicts: true });
  if (r.status === 'failed') return { r, lines: [r.error!.message] };
  const records = new Map(e.allRecords().map((x) => [x.id, x]));
  const stayed = [...new Set((r.conflicts ?? []).map((c) => c.id))].flatMap((id) => { const x = records.get(id); return x && !x.deleted ? [x] : []; });
  return { r, lines: [r.status === 'saved' ? 'Taken back.' : 'There was nothing to take back.', ...(stayed.length ? [`These stayed, because you changed or used them since: ${nameList(stayed, records)}.`] : [])] };
}
