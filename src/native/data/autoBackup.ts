/**
 * The automatic backup (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds after the app
 * opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data" card, or
 * inside the app until one is picked (that copy goes if the app is removed, which the card says). What is kept is in
 * src/engine/autoBackup.ts. It remembers each copy it made, so it only ever deletes its own files, whatever the folder.
 * It never gets in the way: it waits for the screen, runs one at a time, only reads the data, and a failure is only
 * written down for the card to show; the next opening tries again.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { exportBackup } from '../../engine/backup';
import { autoName, autoPrune, folderLabel } from '../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { appEngine } from './db';

type Copy = { day: string; uri: string; size: number };
/** `day` is the last day a copy was made, `to` where it went, `problem` what went wrong last, if anything. */
export type AutoBackup = { on: boolean; folder?: string; day?: string; at?: number; to?: string; problem?: string; copies?: Copy[] };

const prefsFile = () => new File(Paths.document, 'auto-backup.json');
const insideApp = () => new Directory(Paths.document, 'backups');
const why = (err: unknown) => (err as Error)?.message ?? String(err);
const remove = (uri: string) => { try { const f = new File(uri); if (f.exists) f.delete(); } catch { /* moved or deleted by hand */ } };

let state: AutoBackup | null = null;
const listeners = new Set<() => void>();
function get(): AutoBackup {
  if (!state) {
    state = { on: true };
    try { const f = prefsFile(); if (f.exists) state = { on: true, ...(JSON.parse(f.textSync()) as Partial<AutoBackup>) }; } catch { /* unreadable: start over, on */ }
  }
  return state;
}
function set(next: AutoBackup) {
  state = next;
  try { prefsFile().writeSync(JSON.stringify(next)); } catch { /* kept for this run at least */ }
  listeners.forEach((l) => l());
}

/** Writes the day's copy into a folder, in place of the same day's, then deletes the copies no longer kept. */
async function writeCopy(dir: Directory, day: string, text: string) {
  const before = get().copies ?? [];
  for (const c of before) if (c.day === day) remove(c.uri);
  const f = dir.createFile(autoName(day), 'application/json');
  await f.write(text);
  const copies = [...before.filter((c) => c.day !== day), { day, uri: f.uri, size: text.length }];
  const drop = new Set(autoPrune(copies));
  for (const c of drop) remove(c.uri);
  set({ ...get(), copies: copies.filter((c) => !drop.has(c)) });
}

let busy = false;
/** Makes today's copy if none is made yet (or now, with `force`). Never throws. */
export async function backUpNow(force = false): Promise<void> {
  const p = get();
  const day = dayKeyAt(Date.now(), deviceTz());
  if (busy || (!force && (!p.on || p.day === day))) return;
  busy = true;
  try {
    const b = await exportBackup(await appEngine());
    // nothing kept yet: an empty copy must never push a real one out
    if (!b.records.some((r) => !r.deleted)) return;
    const text = JSON.stringify(b);
    let to = 'inside the app', problem: string | undefined;
    if (p.folder) {
      try { await writeCopy(new Directory(p.folder), day, text); to = `in ${folderLabel(p.folder)}`; }
      catch (err) { problem = `Couldn't save in ${folderLabel(p.folder)} (${why(err)}), so today's copy is inside the app. Pick the folder again.`; }
    }
    if (!p.folder || problem) {
      const d = insideApp();
      d.create({ intermediates: true, idempotent: true });
      await writeCopy(d, day, text);
    }
    set({ ...get(), day, at: Date.now(), to, problem });
  } catch (err) {
    set({ ...get(), problem: `Today's copy couldn't be made (${why(err)}). It tries again the next time the app opens.` });
  } finally {
    busy = false;
  }
}

/** Asks for the folder once; Android keeps the permission. Then saves a copy there straight away. */
export async function pickBackupFolder(): Promise<void> {
  let dir: Directory;
  try { dir = await Directory.pickDirectoryAsync(); } catch { return; /* closed without picking */ }
  set({ ...get(), on: true, folder: dir.uri, problem: undefined });
  await backUpNow(true);
}

export function setAutoBackup(on: boolean) {
  set({ ...get(), on });
  if (on) void backUpNow();
}

export const useAutoBackupState = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, get);

/** At the app's root, once: a copy a few seconds after the app opens and whenever it comes back to the front. */
export function useAutoBackup() {
  useEffect(() => {
    let wait = setTimeout(() => void backUpNow(), 3000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      clearTimeout(wait);
      wait = setTimeout(() => void backUpNow(), 3000);
    });
    return () => { clearTimeout(wait); sub.remove(); };
  }, []);
}
