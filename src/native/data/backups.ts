/**
 * Backups on the phone: pick a file to bring in (old Aven or Aven 2; the engine decides which and shows what would come
 * over, src/engine/backupFile.ts), and save a backup out through Android's share sheet (Drive, Files, email...).
 */
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Engine } from '../../engine/engine';
import { backupName, exportBackup } from '../../engine/backup';
import { readBackupFile, type BackupPlan } from '../../engine/backupFile';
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
  const b = await exportBackup(e);
  const f = new File(Paths.cache, backupName());
  if (f.exists) f.delete();
  f.create();
  await f.write(JSON.stringify(b));
  await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Save an Aven 2 backup' });
  return b.records.length;
}
