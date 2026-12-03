/**
 * The automatic backup (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds after the app
 * opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data" card, or
 * inside the app until one is picked (that copy goes if the app is removed, which the card says, and the card can bring
 * any copy back). Which old copies go is decided in src/engine/autoBackup.ts: only ones proven to be the same bytes it
 * wrote, beyond the newest seven proven and the fullest.
 *
 * Made safe over three Codex looks (3 Dec):
 * - A copy is a new file every time (inside the app, a name already taken gets the next free one), read back whole, its
 *   digest taken, then written down; only after that do old copies go, and only in the same place.
 * - Its record count is taken from the copy itself, and a copy with no records is never made.
 * - Each run reads every copy of that place and compares digests. A copy is deleted only if it is the same file it wrote,
 *   looked at again right before, while the backup is still on. Unreadable now: left alone. Changed: forgotten. Missing:
 *   forgotten after two weeks. None of those takes one of the seven places.
 * - Settings live in SQLite, all or nothing. If they can't be read (or are in a shape it doesn't know), nothing is copied
 *   or deleted until the next start. If a new copy can't be written down, that file is taken back and nothing more is
 *   written until the app opens again, so copies never pile up unlisted.
 * - "Done today" is per place, so a newly picked folder gets its copy; a failing folder gets one copy inside the app per
 *   day. After any failure the next automatic try waits an hour (a clock set back doesn't stretch that).
 * - Known limits: a copy whose write failed and whose delete failed too is left unlisted (never deleted, only taking
 *   space); a file swapped in between the last look and the delete, a few milliseconds, would be deleted; the backup is
 *   built on the JS thread, tens of milliseconds for his 2,126 records (Codex measured 33 ms on a PC), once a day.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { exportBackup } from '../../engine/backup';
import { autoName, folderLabel, sortOut, type Seen } from '../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { sha256 } from '../../engine/util';
import { appEngine } from './db';

/**
 * One copy it made: where (the folder's link, or 'app'), its file, when, how many records it holds, a digest of the
 * whole file as written, and since when it has been missing.
 */
export type Copy = { place: string; uri: string; at: number; live: number; digest?: string; goneSince?: number };
/**
 * `done`: the last day a copy reached that place; `insideDay`: the last day a failing folder got a copy inside the app
 * instead; `failedAt`: when a try last failed; `to` where the last copy went; `problem` what went wrong last.
 */
export type AutoBackup = {
  on: boolean; folder?: string; done?: { place: string; day: string }; insideDay?: string; failedAt?: number;
  at?: number; to?: string; problem?: string; copies: Copy[]; unreadable?: boolean;
};

const KEY = 'a2:autoBackup';
const db = new SQLiteStorage('aven2-settings.db');
const why = (err: unknown) => (err as Error)?.message ?? String(err);
const HOUR = 3_600_000;

/** Settings as saved, or an error when they are in a shape this version doesn't know. */
function load(v: string | null): AutoBackup {
  const p = (v ? JSON.parse(v) : {}) as Partial<AutoBackup> | null;
  const ok = (c: Partial<Copy> | null) => typeof c?.uri === 'string' && typeof c.place === 'string' && typeof c.at === 'number' && typeof c.live === 'number';
  if (!p || typeof p !== 'object' || (p.copies !== undefined && !(Array.isArray(p.copies) && p.copies.every(ok))) || (p.on !== undefined && typeof p.on !== 'boolean')) {
    throw new Error('they are in a shape this version of the app does not know');
  }
  return { on: true, ...p, copies: p.copies ?? [] };
}

let state: AutoBackup | null = null;
/** A new copy couldn't be written down: nothing more is written until the app opens again. */
let stuck = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
function get(): AutoBackup {
  if (state) return state;
  try {
    state = load(db.getItemSync(KEY));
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

/** A new file in the folder, written, read back whole and its digest taken, or nothing left behind. */
async function writeCopy(dir: Directory, inside: boolean, text: string, now: Date): Promise<{ uri: string; digest: string }> {
  const base = autoName(dayKeyAt(now.getTime(), deviceTz()), now);
  let name = base;
  // inside the app a taken name would be opened and written over; a picked folder gives a taken name its own by itself
  for (let i = 2; inside && new File(dir, name).exists; i++) name = base.replace(/\.json$/, `-${i}.json`);
  const f = dir.createFile(name, 'application/json');
  try {
    await f.write(text);
    if ((await f.text()) !== text) throw new Error('the saved copy read back different');
    return { uri: f.uri, digest: await sha256(text) };
  } catch (err) {
    try { f.delete(); } catch { /* left unlisted: never deleted later, only taking space */ }
    throw err;
  }
}

/** What the file is now: the same bytes it wrote, changed, missing, or not readable just now. Never throws. */
async function look(c: Copy): Promise<Seen> {
  if (!c.digest) return 'unsure';
  let text: string;
  try { const f = new File(c.uri); if (!f.exists) return 'gone'; text = await f.text(); } catch { return 'unsure'; }
  try { return (await sha256(text)) === c.digest ? 'same' : 'changed'; } catch { return 'unsure'; }
}

/** After a new copy is written down: deletes that place's old copies proven safe to delete, and tidies the list. */
async function prune(fresh: Copy) {
  const here = get().copies.filter((c) => c.place === fresh.place);
  const seen = new Map<Copy, Seen>();
  for (const c of here) if (c !== fresh) seen.set(c, await look(c));
  const now = Date.now();
  const { remove, forget, missing, back } = sortOut(here, fresh, (c) => seen.get(c) ?? 'unsure', now);
  const drop = new Set<Copy>(forget);
  let failed = 0;
  for (const c of remove) {
    // looked at again right before, and only while the backup is still on
    if (!get().on) break;
    if ((await look(c)) !== 'same') continue;
    if (!get().on) break;
    try { new File(c.uri).delete(); drop.add(c); } catch { failed++; /* still on the list: tried again next time */ }
  }
  const where = fresh.place === 'app' ? 'inside the app' : `in ${folderLabel(fresh.place)}`;
  set({
    ...get(),
    copies: get().copies.filter((c) => !drop.has(c)).map((c) =>
      missing.includes(c) ? { ...c, goneSince: c.goneSince ?? now } : back.includes(c) ? { ...c, goneSince: undefined } : c),
    // a few days of deletes refused: say so, with how many are waiting
    ...(failed >= 3 ? { problem: `${failed} old copies ${where} couldn't be deleted. They can be deleted by hand.` } : {}),
  });
}

/** Writes the new copy down, then (only if that worked) clears out old ones. */
async function keep(c: Copy, extra: Partial<AutoBackup>) {
  if (!set({ ...get(), ...extra, at: c.at, copies: [...get().copies, c] })) {
    // not written down: the file is taken back so copies never pile up unlisted, and nothing more is written this time
    stuck = true;
    if ((await look(c)) === 'same') { try { new File(c.uri).delete(); } catch { /* left unlisted, only taking space */ } }
    return;
  }
  if (get().on) await prune(c);
}

async function run(force: boolean) {
  const s = get();
  if (s.unreadable || stuck) return;
  const now = new Date();
  const day = dayKeyAt(now.getTime(), deviceTz());
  if (!force && (!s.on || (s.done?.day === day && s.done.place === (s.folder ?? 'app')))) return;
  // after a failure the next automatic try waits an hour, so a lost folder or a full phone doesn't cost a copy at every
  // opening; a clock set back (a negative wait) doesn't hold it off
  const since = s.failedAt === undefined ? Infinity : now.getTime() - s.failedAt;
  if (!force && since >= 0 && since < HOUR) return;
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
    const copy = (place: string, w: { uri: string; digest: string }): Copy => ({ place, uri: w.uri, at: now.getTime(), live, digest: w.digest });
    let problem: string | undefined;
    if (folder) {
      try {
        const w = await writeCopy(new Directory(folder), false, text, now);
        await keep(copy(folder, w), { done: { place: folder, day }, failedAt: undefined, to: `in ${folderLabel(folder)}`, problem: undefined });
        return;
      } catch (err) {
        problem = `Couldn't save in ${folderLabel(folder)} (${why(err)}). It tries again later; pick the folder again if it keeps failing.`;
        if (insideDay === day) { set({ ...get(), failedAt: now.getTime(), problem }); return; }
      }
      if (!get().on) { set({ ...get(), failedAt: now.getTime(), problem }); return; }
    }
    const dir = new Directory(Paths.document, 'backups');
    dir.create({ intermediates: true, idempotent: true });
    const w = await writeCopy(dir, true, text, now);
    await keep(copy('app', w), folder
      ? { insideDay: day, failedAt: now.getTime(), to: 'inside the app', problem }
      : { done: { place: 'app', day }, failedAt: undefined, to: 'inside the app', problem: undefined });
  } catch (err) {
    set({ ...get(), failedAt: now.getTime(), problem: `A copy couldn't be made (${why(err)}). It tries again in an hour at the earliest.` });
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
