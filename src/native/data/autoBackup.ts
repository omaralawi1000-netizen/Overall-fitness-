/**
 * The automatic backup on the phone (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds
 * after the app opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data"
 * card, or inside the app until one is picked (that copy goes if the app is removed, which the card says, and the card
 * can bring any copy back).
 *
 * The whole run, its rules and its safety (four Codex looks, and what is accepted) are in src/engine/autoBackup.ts, so
 * the tests run it against stand-in files and settings. This file only hands it Android's parts: the files
 * (expo-file-system), the settings (SQLite, all or nothing), the folder picker, and when to run.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { autoBackup, type Copy } from '../../engine/autoBackup';
import { deviceTz } from '../../engine/time';
import { appEngine } from './db';
import { phoneExtras } from './backupExtras';
import { noteProblem } from './problems';

export type { Copy };

const KEY = 'a2:autoBackup';
const db = new SQLiteStorage('aven2-settings.db');
let inApp: Directory | null = null;
/** The copies inside the app: the folder is made once, the first time one is needed (Codex, 3 Dec). */
function appDir() {
  if (!inApp) {
    const dir = new Directory(Paths.document, 'backups');
    dir.create({ intermediates: true, idempotent: true });
    inApp = dir;
  }
  return inApp;
}

const ab = autoBackup({
  readSettings: () => db.getItemSync(KEY),
  writeSettings: (text) => db.setItemSync(KEY, text),
  createFile: (place, name) => (place === 'app' ? appDir() : new Directory(place)).createFile(name, 'application/json'),
  takenInApp: (name) => new File(appDir(), name).exists,
  open: (uri) => new File(uri),
  engine: appEngine,
  extras: phoneExtras,
  now: Date.now,
  tz: deviceTz,
});

// a copy that failed goes into the problem log (the words are only read for the kind of failure, never kept)
let noted = '';
ab.subscribe(() => {
  const { problem } = ab.state();
  if (problem && problem !== noted) noteProblem('backup', { message: problem });
  noted = problem ?? '';
});

export const backUpNow = ab.backUpNow;
export const setAutoBackup = ab.setOn;
/** A copy's text, for bringing it back through the same steps as any backup file. */
export const readCopy = ab.readCopy;
export const useAutoBackupState = () => useSyncExternalStore(ab.subscribe, ab.state);

/** Asks for the folder once; Android keeps the permission. Then saves a copy there straight away. */
export async function pickBackupFolder(): Promise<void> {
  let dir: Directory;
  try { dir = await Directory.pickDirectoryAsync(); } catch (err) {
    if ((err as { code?: string })?.code !== 'ERR_PICKER_CANCELLED') ab.report(`The folder picker didn't open (${(err as Error)?.message ?? String(err)}).`);
    return;
  }
  await ab.useFolder(dir.uri);
}

/** At the app's root, once: a copy a few seconds after the app opens and whenever it comes back to the front. */
export function useAutoBackup() {
  useEffect(() => {
    let wait = setTimeout(() => void backUpNow(), 3000);
    const sub = AppState.addEventListener('change', (s) => {
      clearTimeout(wait);
      if (s === 'active') wait = setTimeout(() => void backUpNow(), 3000);
    });
    return () => { clearTimeout(wait); sub.remove(); };
  }, []);
}
