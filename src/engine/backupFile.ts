/**
 * One "Bring in a backup" for any file Omar picks: an old Aven backup or an Aven 2 backup. Reads it, says in plain words
 * what would come over, and writes nothing until `bringIn` is called (one action, one Undo, a last-known-good copy first).
 * An Aven 2 backup is merged (newer wins, deletes on this phone stay deleted), never a replace: replace stays a separate,
 * deliberate choice. Used by the phone app (src/native/data/backups.ts).
 */
import type { Engine, Result } from './engine';
import { parseBackup, previewRestore, restore, type BackupFile } from './backup';
import { dryRun, mapOld, readOldBackup, runImport, type Report } from './importOld';
import { wallClock } from './time';

const two = (n: number) => String(n).padStart(2, '0');
/** When a backup was made, on this phone's clock (the file keeps UTC), so it matches the times shown beside it. */
function madeAt(iso: unknown, tz: string): string {
  const ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
  if (!Number.isFinite(ms)) return 'an unknown time';
  const w = wallClock(ms, tz);
  return `${w.y}-${two(w.m)}-${two(w.d)} ${two(w.h)}:${two(w.min)}`;
}

export type BackupPlan =
  | { ok: true; kind: 'oldAven'; lines: string[]; writes: number; report: Report }
  | { ok: true; kind: 'aven2'; lines: string[]; writes: number; backup: BackupFile }
  | { ok: false; lines: string[] };

export async function readBackupFile(e: Engine, text: string, o: { now: number; tz: string }): Promise<BackupPlan> {
  const old = readOldBackup(text);
  if (old.ok) {
    const r = await dryRun(e, mapOld(old.data, { now: o.now, tz: o.tz, photos: old.photos, chat: old.chat }), { revive: true });
    const lines = [`An old Aven backup with ${r.summary}.`, `Will add ${r.toAdd}. Already here: ${r.already}. Deleted here before, stays deleted: ${r.deletedHere}.`];
    for (const s of r.skipped) lines.push(`Not brought over: ${s.count} × ${s.what}. ${s.why}`);
    return { ok: true, kind: 'oldAven', lines, writes: r.toAdd, report: r };
  }
  const p = await parseBackup(text);
  if (!p.ok) {
    // the old-Aven reader only knows "not old Aven"; an Aven 2 reader's reason is the useful one, unless the file is old Aven's in a newer format
    const detail = p.problem === 'oldAven' ? old.detail : p.detail;
    return { ok: false, lines: [`${detail} Nothing was changed.`] };
  }
  const v = previewRestore(e, p.backup);
  const writes = v.newHere + v.newerInFile;
  return {
    ok: true, kind: 'aven2', writes, backup: p.backup,
    lines: [
      `An Aven 2 backup from ${madeAt(v.exportedAt, o.tz)} with ${v.summary}.`,
      `Will add ${v.newHere} and update ${v.newerInFile} that are newer in the file. The same: ${v.same}. Newer on this phone, kept: ${v.newerOnPhone}. Deleted on this phone, stays deleted: ${v.deletedOnPhone}.`,
      ...(p.backup.extras?.coach && Object.keys(p.backup.extras.coach).length ? ['It also holds the Coach conversation, which comes back only if this phone has none yet.'] : []),
    ],
  };
}

/** Write what `readBackupFile` showed. Re-decided inside the write, so anything that changed meanwhile is respected. */
export function bringIn(e: Engine, plan: Extract<BackupPlan, { ok: true }>): Promise<Result> {
  return plan.kind === 'oldAven' ? runImport(e, plan.report) : restore(e, plan.backup, 'merge');
}
