/**
 * The automatic backup (on by default, the coordinator's call for Omar, 3 Dec). Once a day, a few seconds after the app
 * opens or comes back to the front, a full backup goes to the folder picked once in the Lab's "Your data" card, or
 * inside the app until one is picked (that copy goes if the app is removed, which the card says, and the card can bring
 * any copy back). Which old copies go is decided in src/engine/autoBackup.ts: only ones proven to be the same bytes it
 * wrote, beyond the newest seven proven and the fullest.
 *
 * Made safe over four Codex looks (3 Dec); after the fourth the rounds stopped, with what is left written below:
 * - A copy is a new file every time (inside the app, a name already taken gets the next free one), read back whole, its
 *   digest taken, then written down; only after that do old copies go, and only in the same place.
 * - Its record count is taken from the copy itself; a copy with no records is never made; a copy that wouldn't pass the
 *   restore check is kept (it is still his data) but marked, never counted among the seven, and no old copy goes that day.
 * - Each run reads every copy of that place and compares digests. A copy is deleted only if it is the same file it wrote,
 *   looked at again right before, with the fullest copy looked at again too, while the backup is still on. Unreadable
 *   now: left alone. Changed: forgotten. Missing (can't be read and Android says it isn't there): forgotten after two
 *   weeks. None of those takes one of the seven places. More than 11 kept in one place: the card says so.
 * - A write cut short is taken back only when what is in the file is the start of its own text.
 * - Settings live in SQLite, all or nothing. If they can't be read, or anything saved is not whole, nothing is copied or
 *   deleted until the next start. If a new copy can't be written down, that file is taken back and nothing more is
 *   written until the app opens again.
 * - "Done today" is per place, so a newly picked folder gets its copy; a failing folder gets one copy inside the app per
 *   day. After any failure the next automatic try waits an hour from when it failed, kept in memory as well, so a phone
 *   too full to save settings doesn't retry at every opening (a clock set back doesn't stretch the wait).
 * - Known limits, accepted: a write cut short whose delete fails too, or a file that can't be read back at all, is left
 *   unlisted (never deleted, only taking space); a file swapped in during the few milliseconds between the last look
 *   and the delete would be deleted; picking a new folder while a copy is being made can put two copies in it; the
 *   digest is of the text as read, so a byte change that reads as the same text is not seen; copies that can't be read
 *   for weeks pile up (the card says so past 11); the backup is built and checked on the JS thread once a day, tens of
 *   milliseconds each for his 2,126 records (Codex measured 33 ms for building it on a PC).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { exportBackup, parseBackup } from '../../engine/backup';
import { AUTO_KEEP, autoName, folderLabel, sortOut, type Seen } from '../../engine/autoBackup';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { sha256 } from '../../engine/util';
import { appEngine } from './db';

/**
 * One copy it made: where (the folder's link, or 'app'), its file, when, how many records it holds, a digest of the
 * whole file as written, since when it has been missing, and `bad` when it didn't pass the restore check as made.
 */
export type Copy = { place: string; uri: string; at: number; live: number; digest?: string; goneSince?: number; bad?: true };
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
  // first start only: nothing saved yet. Anything saved must be whole (Codex, 3 Dec: [] or {} turned it on)
  if (v === null) return { on: true, copies: [] };
  const p = JSON.parse(v) as Partial<AutoBackup> | null;
  const ok = (c: Partial<Copy> | null) => typeof c?.uri === 'string' && typeof c.place === 'string' && typeof c.at === 'number' && typeof c.live === 'number';
  if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.on !== 'boolean' || !Array.isArray(p.copies) || !p.copies.every(ok)) {
    throw new Error('they are in a shape this version of the app does not know');
  }
  return p as AutoBackup;
}

let state: AutoBackup | null = null;
/** A new copy couldn't be written down: nothing more is written until the app opens again. */
let stuck = false;
/** No automatic try before this, kept in memory too, for a phone too full to save `failedAt` (Codex, 3 Dec). */
let holdUntil = 0;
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
    // a write cut short is taken back; a file that reads as something else isn't its to delete (Codex, 3 Dec)
    let back: string | null = null;
    try { back = await f.text(); } catch { /* can't tell: left alone */ }
    if (back !== null && text.startsWith(back)) { try { f.delete(); } catch { /* left unlisted, only taking space */ } }
    throw err;
  }
}

/** What the file is now: the same bytes it wrote, changed, missing, or not readable just now. Never throws. */
async function look(c: Copy): Promise<Seen> {
  if (!c.digest) return 'unsure';
  let text: string, f: File;
  try { f = new File(c.uri); } catch { return 'unsure'; }
  // Android can say a file isn't there when it only can't be asked: it is gone only if reading it fails too
  try { text = await f.text(); } catch { try { return f.exists ? 'unsure' : 'gone'; } catch { return 'unsure'; } }
  try { return (await sha256(text)) === c.digest ? 'same' : 'changed'; } catch { return 'unsure'; }
}

/** After a new copy is written down: deletes that place's old copies proven safe to delete, and tidies the list. */
async function prune(fresh: Copy) {
  const here = get().copies.filter((c) => c.place === fresh.place);
  const seen = new Map<Copy, Seen>();
  for (const c of here) if (c !== fresh) seen.set(c, await look(c));
  const now = Date.now();
  // a copy that didn't pass the restore check is kept but never counts as one of the seven (Codex, 3 Dec)
  const { remove, forget, missing, back, fullest } = sortOut(here, fresh, (c) => (c.bad ? 'unsure' : seen.get(c) ?? 'unsure'), now);
  const drop = new Set<Copy>(forget);
  let failed = 0;
  for (const c of remove) {
    // looked at again right before, and only while the backup is still on
    if (!get().on) break;
    // the copy kept as the fullest is looked at again too: if it changed meanwhile, nothing more goes this time
    if (fullest !== fresh && (await look(fullest)) !== 'same') break;
    if ((await look(c)) !== 'same') continue;
    if (!get().on) break;
    try { new File(c.uri).delete(); drop.add(c); } catch { failed++; /* still on the list: tried again next time */ }
  }
  const where = fresh.place === 'app' ? 'inside the app' : `in ${folderLabel(fresh.place)}`;
  const copies = get().copies.filter((c) => !drop.has(c)).map((c) =>
    missing.includes(c) ? { ...c, goneSince: c.goneSince ?? now } : back.includes(c) ? { ...c, goneSince: undefined } : c);
  // copies piling up for any reason (deletes refused, files that can't be read): say so, with how many
  const left = copies.filter((c) => c.place === fresh.place).length;
  set({
    ...get(), copies,
    ...(failed >= 3 || left > AUTO_KEEP + 4 ? { problem: `${left} copies are kept ${where}, because old ones couldn't be checked or deleted. Old ones can be deleted by hand.` } : {}),
  });
}

/** Writes the new copy down, then (only if that worked, and the copy passed the restore check) clears out old ones. */
async function keep(c: Copy, extra: Partial<AutoBackup>) {
  if (c.bad) extra = { ...extra, problem: "Today's copy didn't pass the restore check, so no old copy was deleted. Bring in an older copy, or save a backup by hand." };
  if (!set({ ...get(), ...extra, at: c.at, copies: [...get().copies, c] })) {
    // not written down: the file is taken back so copies never pile up unlisted, and nothing more is written this time
    stuck = true;
    if ((await look(c)) === 'same') { try { new File(c.uri).delete(); } catch { /* left unlisted, only taking space */ } }
    return;
  }
  if (get().on && !c.bad) await prune(c);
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
  if (!force && ((since >= 0 && since < HOUR) || now.getTime() < holdUntil)) return;
  try {
    const e = await appEngine();
    // data from a newer app version this one can't fully read, or nothing kept yet: no copy, and nothing deleted
    if (e.readOnly || !e.allRecords().some((r) => !r.deleted)) return;
    const b = await exportBackup(e, now);
    const live = b.records.filter((r) => !r.deleted).length;
    if (!live) return;
    const text = JSON.stringify(b);
    // read back the way a restore would: a copy that wouldn't come back in is still kept, but never pushes out a good one
    const bad = (await parseBackup(text)).ok ? undefined : (true as const);
    const { on, folder, insideDay } = get();
    if (!on) return;
    const copy = (place: string, w: { uri: string; digest: string }): Copy => ({ place, uri: w.uri, at: now.getTime(), live, digest: w.digest, ...(bad ? { bad } : {}) });
    let problem: string | undefined;
    if (folder) {
      try {
        const w = await writeCopy(new Directory(folder), false, text, now);
        holdUntil = 0;
        await keep(copy(folder, w), { done: { place: folder, day }, failedAt: undefined, to: `in ${folderLabel(folder)}`, problem: undefined });
        return;
      } catch (err) {
        problem = `Couldn't save in ${folderLabel(folder)} (${why(err)}). It tries again later; pick the folder again if it keeps failing.`;
        if (insideDay === day) { fail(problem); return; }
      }
      if (!get().on) { fail(problem); return; }
    }
    const dir = new Directory(Paths.document, 'backups');
    dir.create({ intermediates: true, idempotent: true });
    const w = await writeCopy(dir, true, text, now);
    if (folder) holdUntil = Date.now() + HOUR; else holdUntil = 0;
    await keep(copy('app', w), folder
      ? { insideDay: day, failedAt: Date.now(), to: 'inside the app', problem }
      : { done: { place: 'app', day }, failedAt: undefined, to: 'inside the app', problem: undefined });
  } catch (err) {
    fail(`A copy couldn't be made (${why(err)}). It tries again in an hour at the earliest.`);
  }
}

/** A try that failed: the next automatic one waits an hour from now, in memory as well as saved. */
function fail(problem: string) {
  holdUntil = Date.now() + HOUR;
  set({ ...get(), failedAt: Date.now(), problem });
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
