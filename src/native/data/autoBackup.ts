/**
 * The automatic backup (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds after the app
 * opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data" card, or
 * inside the app until one is picked (that copy goes if the app is removed, which the card says, and the card can bring
 * any copy back). What is kept is in src/engine/autoBackup.ts.
 *
 * Made safe after Codex's look (3 Dec): a copy is a new file every time, read back whole before it counts; only then do
 * old copies go, and only in the same place, so a copy inside the app never pushes out one in the folder. It deletes only
 * files it made and remembers, and only while they are still the size it wrote. The settings live in SQLite (a write is
 * all or nothing). A folder that fails gets one copy inside the app that day and is tried again at the next opening.
 * It never gets in the way: it waits for the screen, runs one at a time, only reads the data, and a failure is only
 * written down for the card to show. Known cost: the backup is made on the JS thread, tens of milliseconds for his
 * 2,126 records (Codex measured 33 ms on a PC), once a day, three seconds after the screen is up.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { exportBackup } from '../../engine/backup';
import { autoName, autoPrune, folderLabel } from '../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { appEngine } from './db';

/** One copy it made: where (the folder's link, or 'app'), its file, when, its size on disk and how many records it holds. */
export type Copy = { place: string; uri: string; at: number; bytes: number; live: number };
/**
 * `day`: the last day a copy reached the chosen place; `insideDay`: the last day a folder failed and a copy went inside
 * the app instead; `to` where the last copy went; `problem` what went wrong last, cleared by the next good copy.
 */
export type AutoBackup = { on: boolean; folder?: string; day?: string; insideDay?: string; at?: number; to?: string; problem?: string; copies: Copy[] };

const KEY = 'a2:autoBackup';
const db = new SQLiteStorage('aven2-settings.db');
const why = (err: unknown) => (err as Error)?.message ?? String(err);

let state: AutoBackup | null = null;
const listeners = new Set<() => void>();
function get(): AutoBackup {
  if (!state) {
    state = { on: true, copies: [] };
    try { const v = db.getItemSync(KEY); if (v) state = { ...state, ...(JSON.parse(v) as Partial<AutoBackup>) }; } catch { /* unreadable: start over, on */ }
  }
  return state;
}
function set(next: AutoBackup) {
  state = next;
  try { db.setItemSync(KEY, JSON.stringify(next)); } catch (err) { state = { ...next, problem: `The backup settings couldn't be saved on this phone (${why(err)}).` }; }
  listeners.forEach((l) => l());
}

/** A new file in the folder, written and read back whole, or nothing left behind. */
async function writeCopy(dir: Directory, place: string, text: string, live: number, now: Date): Promise<Copy> {
  let name = autoName(dayKeyAt(now.getTime(), deviceTz()), now);
  // two copies in the same second (a folder picked while one was being made): inside the app a file of the same name
  // would be opened and written over, so the second gets its own name (a picked folder renames it by itself)
  if (place === 'app' && dir.list().some((x) => x.uri.endsWith(`/${name}`))) name = name.replace(/\.json$/, '-2.json');
  const f = dir.createFile(name, 'application/json');
  try {
    await f.write(text);
    if ((await f.text()) !== text) throw new Error('the saved copy read back different');
  } catch (err) {
    try { f.delete(); } catch { /* it was never a whole copy */ }
    throw err;
  }
  return { place, uri: f.uri, at: now.getTime(), bytes: f.size, live };
}

/** Still the copy it wrote: there, and the same size. Anything else is left alone. */
const intact = (c: Copy) => { try { const f = new File(c.uri); return f.exists && f.size === c.bytes; } catch { return false; } };

/** After a whole new copy in `place`: forgets that place's copies that are gone or changed, deletes the ones no longer kept. */
function prune(place: string) {
  const here = get().copies.filter((c) => c.place === place);
  const forget = new Set(here.filter((c) => !intact(c)));
  for (const c of autoPrune(here.filter((x) => !forget.has(x)))) {
    try { new File(c.uri).delete(); forget.add(c); } catch { /* not now: still on the list, tried again next time */ }
  }
  set({ ...get(), copies: get().copies.filter((c) => !forget.has(c)) });
}

async function run(force: boolean) {
  const now = new Date();
  const day = dayKeyAt(now.getTime(), deviceTz());
  if (!force && (!get().on || get().day === day)) return;
  try {
    const e = await appEngine();
    const live = e.allRecords().filter((r) => !r.deleted).length;
    // nothing kept yet, or data from a newer app version this one can't fully read: no copy, and nothing deleted
    if (!live || e.readOnly) return;
    const text = JSON.stringify(await exportBackup(e, now));
    const { on, folder, insideDay } = get();
    if (!force && !on) return;
    let problem: string | undefined;
    if (folder) {
      try {
        const c = await writeCopy(new Directory(folder), folder, text, live, now);
        set({ ...get(), copies: [...get().copies, c], day, at: c.at, to: `in ${folderLabel(folder)}`, problem: undefined });
        prune(folder);
        return;
      } catch (err) {
        problem = `Couldn't save in ${folderLabel(folder)} (${why(err)}). It tries again the next time the app opens; pick the folder again if it keeps failing.`;
        if (insideDay === day) { set({ ...get(), problem }); return; }
      }
    }
    const dir = new Directory(Paths.document, 'backups');
    dir.create({ intermediates: true, idempotent: true });
    const c = await writeCopy(dir, 'app', text, live, now);
    set({ ...get(), copies: [...get().copies, c], ...(folder ? { insideDay: day } : { day }), at: c.at, to: 'inside the app', problem });
    prune('app');
  } catch (err) {
    set({ ...get(), problem: `A copy couldn't be made (${why(err)}). It tries again the next time the app opens.` });
  }
}

let busy = false, again = false;
/** Makes today's copy if none is made yet, or now with `force`. One at a time; a forced one asked for meanwhile follows. Never throws. */
export async function backUpNow(force = false): Promise<void> {
  if (busy) { again ||= force; return; }
  busy = true;
  try { await run(force); } finally { busy = false; }
  if (again) { again = false; await backUpNow(true); }
}

/** Asks for the folder once; Android keeps the permission. Then saves a copy there straight away. */
export async function pickBackupFolder(): Promise<void> {
  let dir: Directory;
  try { dir = await Directory.pickDirectoryAsync(); } catch (err) {
    if (!/cancel/i.test(why(err))) set({ ...get(), problem: `The folder picker didn't open (${why(err)}).` });
    return;
  }
  set({ ...get(), on: true, folder: dir.uri });
  await backUpNow(true);
}

export function setAutoBackup(on: boolean) {
  set({ ...get(), on });
  if (on) void backUpNow();
}

/** A copy's text, for bringing it back through the same steps as any backup file. */
export const readCopy = (c: Copy) => new File(c.uri).text();

export const useAutoBackupState = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, get);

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
