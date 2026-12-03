/**
 * The automatic backup (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds after the app
 * opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data" card, or
 * inside the app until one is picked (that copy goes if the app is removed, which the card says, and the card can bring
 * any copy back). What is kept is in src/engine/autoBackup.ts.
 *
 * Made safe over two Codex looks (3 Dec):
 * - A copy is a new file every time (inside the app, a name already taken gets the next free one), read back whole,
 *   then written down; only after that do old copies go, and only in the same place, so a copy inside the app never
 *   pushes out one in the folder. If writing it down fails, nothing is deleted.
 * - Its record count is taken from the copy itself, and a copy with no records is never made.
 * - It deletes only copies it wrote down, and only while the file still holds that backup (its checksum is in it); a
 *   file it can't read now stays on the list for later, a changed or missing one is forgotten, never deleted. The copy
 *   kept for having the most records must still read back whole (its checksum checks out).
 * - Settings live in SQLite, all or nothing. If they can't be read, nothing is copied or deleted until the next start;
 *   if they can't be saved, the card says so and shows them as they were.
 * - "Done today" is per place, so a newly picked folder gets its copy; a failing folder gets one copy inside the app
 *   per day and is tried again an hour later at the earliest. Turned off means nothing more is written or deleted.
 * - Known limits: a copy whose write failed and whose delete failed too is left in the folder unlisted (never deleted,
 *   only taking space); the backup is built on the JS thread, tens of milliseconds for his 2,126 records (Codex
 *   measured 33 ms on a PC), once a day, three seconds after the screen is up.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { exportBackup, parseBackup } from '../../engine/backup';
import { AUTO_KEEP, autoName, autoPrune, folderLabel, fullestFirst } from '../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { appEngine } from './db';

/** One copy it made: where (the folder's link, or 'app'), its file, when, how many records it holds, its checksum. */
export type Copy = { place: string; uri: string; at: number; live: number; sum: string };
/**
 * `done`: the last day a copy reached that place; `insideDay`: the last day a failing folder got a copy inside the app
 * instead; `failedAt`: when the folder last failed; `to` where the last copy went; `problem` what went wrong last.
 */
export type AutoBackup = {
  on: boolean; folder?: string; done?: { place: string; day: string }; insideDay?: string; failedAt?: number;
  at?: number; to?: string; problem?: string; copies: Copy[]; unreadable?: boolean;
};

const KEY = 'a2:autoBackup';
const db = new SQLiteStorage('aven2-settings.db');
const why = (err: unknown) => (err as Error)?.message ?? String(err);
const HOUR = 3_600_000;

let state: AutoBackup | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
function get(): AutoBackup {
  if (state) return state;
  try {
    const v = db.getItemSync(KEY);
    state = { on: true, copies: [], ...(v ? (JSON.parse(v) as Partial<AutoBackup>) : {}) };
  } catch (err) {
    state = { on: false, copies: [], unreadable: true, problem: `The backup settings couldn't be read (${why(err)}). Nothing is copied or deleted until the app is opened again.` };
  }
  return state;
}
/** Saved for good, or left as it was with the problem shown. True when saved. */
function set(next: AutoBackup): boolean {
  if (get().unreadable) return false;
  try {
    db.setItemSync(KEY, JSON.stringify(next));
    state = next;
    return true;
  } catch (err) {
    state = { ...get(), problem: `The backup settings couldn't be saved on this phone (${why(err)}).` };
    return false;
  } finally {
    tell();
  }
}

/** A new file in the folder, written and read back whole, or nothing left behind. */
async function writeCopy(dir: Directory, inside: boolean, text: string, now: Date): Promise<string> {
  const base = autoName(dayKeyAt(now.getTime(), deviceTz()), now);
  let name = base;
  // inside the app a taken name would be opened and written over; a picked folder gives a taken name its own by itself
  for (let i = 2; inside && new File(dir, name).exists; i++) name = base.replace(/\.json$/, `-${i}.json`);
  const f = dir.createFile(name, 'application/json');
  try {
    await f.write(text);
    if ((await f.text()) !== text) throw new Error('the saved copy read back different');
  } catch (err) {
    try { f.delete(); } catch { /* left unlisted: never deleted later, only taking space */ }
    throw err;
  }
  return f.uri;
}

/** The file still holds that backup: true, false (gone or changed), or null (can't tell now). */
async function ours(c: Copy): Promise<boolean | null> {
  try { const f = new File(c.uri); return f.exists && (await f.text()).includes(`"checksum":"${c.sum}"`); } catch { return null; }
}
/** As `ours`, and the whole file checks out as that backup. */
async function whole(c: Copy): Promise<boolean | null> {
  let text: string;
  try { const f = new File(c.uri); if (!f.exists) return false; text = await f.text(); } catch { return null; }
  const p = await parseBackup(text);
  return p.ok && p.backup.checksum === c.sum;
}

/** After a new copy is written down: deletes that place's copies no longer kept, forgets the ones gone or changed. */
async function prune(fresh: Copy) {
  const here = get().copies.filter((c) => c.place === fresh.place);
  const forget = new Set<Copy>();
  let fullest: Copy | undefined;
  for (const c of fullestFirst(here)) {
    const w = c === fresh || (await whole(c));
    if (w === true) { fullest = c; break; }
    if (w === false) forget.add(c);
  }
  for (const c of autoPrune(here.filter((x) => !forget.has(x)), fullest ? [fresh, fullest] : [fresh])) {
    if (!get().on) break;
    const o = await ours(c);
    if (o === false) forget.add(c);
    else if (o) { try { new File(c.uri).delete(); forget.add(c); } catch { /* still on the list: tried again next time */ } }
  }
  const left = here.length - forget.size;
  const where = fresh.place === 'app' ? 'inside the app' : `in ${folderLabel(fresh.place)}`;
  set({
    ...get(), copies: get().copies.filter((c) => !forget.has(c)),
    ...(left > AUTO_KEEP + 4 ? { problem: `${left - AUTO_KEEP - 1} old copies ${where} couldn't be deleted. They can be deleted by hand.` } : {}),
  });
}

/** Writes the new copy down, then (only if that worked) clears out old ones. */
async function keep(c: Copy, extra: Partial<AutoBackup>) {
  if (!set({ ...get(), ...extra, at: c.at, copies: [...get().copies, c] })) return;
  if (get().on) await prune(c);
}

async function run(force: boolean) {
  const s = get();
  if (s.unreadable) return;
  const now = new Date();
  const day = dayKeyAt(now.getTime(), deviceTz());
  if (!force && (!s.on || (s.done?.day === day && s.done.place === (s.folder ?? 'app')))) return;
  // a folder that failed is tried again an hour later at the earliest, so a lost folder doesn't cost a copy at every opening
  if (!force && s.folder && s.failedAt && now.getTime() - s.failedAt < HOUR) return;
  try {
    const e = await appEngine();
    // data from a newer app version this one can't fully read, or nothing kept yet: no copy, and nothing deleted
    if (e.readOnly || !e.allRecords().some((r) => !r.deleted)) return;
    const b = await exportBackup(e, now);
    const live = b.records.filter((r) => !r.deleted).length;
    if (!live) return;
    const text = JSON.stringify(b);
    const { on, folder, insideDay } = get();
    if (!on) return;
    const copy = (place: string, uri: string): Copy => ({ place, uri, at: now.getTime(), live, sum: b.checksum });
    let problem: string | undefined;
    if (folder) {
      try {
        const uri = await writeCopy(new Directory(folder), false, text, now);
        await keep(copy(folder, uri), { done: { place: folder, day }, failedAt: undefined, to: `in ${folderLabel(folder)}`, problem: undefined });
        return;
      } catch (err) {
        problem = `Couldn't save in ${folderLabel(folder)} (${why(err)}). It tries again later; pick the folder again if it keeps failing.`;
        if (insideDay === day) { set({ ...get(), failedAt: now.getTime(), problem }); return; }
      }
    }
    const dir = new Directory(Paths.document, 'backups');
    dir.create({ intermediates: true, idempotent: true });
    const uri = await writeCopy(dir, true, text, now);
    await keep(copy('app', uri), folder
      ? { insideDay: day, failedAt: now.getTime(), to: 'inside the app', problem }
      : { done: { place: 'app', day }, to: 'inside the app', problem: undefined });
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
    if ((err as { code?: string })?.code !== 'ERR_PICKER_CANCELLED') set({ ...get(), problem: `The folder picker didn't open (${why(err)}).` });
    return;
  }
  if (set({ ...get(), on: true, folder: dir.uri })) await backUpNow(true);
}

export function setAutoBackup(on: boolean) {
  if (set({ ...get(), on }) && on) void backUpNow();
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
