/**
 * Backups on the phone: pick a file to bring in (old Aven or Aven 2; the engine decides which and shows what would come
 * over, src/engine/backupFile.ts), and save a backup out through Android's share sheet (Drive, Files, email...).
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { CHAT_KEYS } from '../../coach/chat';
import { withoutDeadUndo } from '../../coach/history';
import type { Engine } from '../../engine/engine';
import { backupName, exportBackup } from '../../engine/backup';
import { bringIn, readBackupFile, type BackupPlan } from '../../engine/backupFile';
import { bringInCoach, phoneExtras } from './backupExtras';
import { backUpNow } from './autoBackup';
import { deviceTz } from '../../engine/time';

/** Null when Omar closed the picker. */
export async function pickBackup(e: Engine): Promise<BackupPlan | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets.length) return null;
  const file = new File(r.assets[0].uri);
  try {
    return await readBackupFile(e, await file.text(), { now: Date.now(), tz: deviceTz() });
  } finally {
    try { file.delete(); } catch { /* the picker's copy; the system clears its cache anyway */ }
  }
}

/** Opens the share sheet with today's backup. Returns how many records went into it. */
export async function shareBackup(e: Engine): Promise<number> {
  const b = await exportBackup(e, new Date(), phoneExtras);
  const f = new File(Paths.cache, backupName());
  if (f.exists) f.delete();
  f.create();
  await f.write(JSON.stringify(b));
  await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Save an Aven 2 backup' });
  return b.records.length;
}

/** Write what the preview showed, then the Coach's conversation where this phone has none. `note` says what that did. */
export async function bringInAll(e: Engine, plan: Extract<BackupPlan, { ok: true }>): Promise<{ r: Awaited<ReturnType<typeof bringIn>>; note?: string }> {
  const r = await bringIn(e, plan);
  const x = plan.kind === 'aven2' && (r.status === 'saved' || r.status === 'noop') ? plan.backup.extras : undefined;
  const note = x && bringInCoach({ ...x, ...(x.coach ? { coach: await withoutDeadUndo(x.coach, CHAT_KEYS.msgs, async (id) => !!(await e.storedChange(id))) } : {}) });
  // a big import changes a lot at once: the automatic backup (when on) takes a fresh copy now, instead of keeping
  // only this morning's copy from before it until tomorrow (Codex, 13 Dec). Never throws; off stays off.
  if (r.status === 'saved') void backUpNow(true);
  return { r, note };
}
