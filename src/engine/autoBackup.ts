/**
 * The automatic backup: its rules, and the whole daily run with the phone's files and settings handed in (the phone's
 * side, Android's files, settings and picker, is src/native/data/autoBackup.ts). Each copy gets a name of its own (its
 * day and time), so none is ever written over.
 *
 * Deleting old copies keeps anything not proven safe to delete (the third Codex look, 3 Dec, after two rounds of
 * patching the other way round). Each run reads every copy of that place and compares a digest of the whole file with
 * the one taken when it was written and read back. Only copies proven the same count as kept: the newest seven of them
 * and the one holding the most records stay, older proven ones go. A copy that can't be read now is left alone and takes
 * no place among the seven; a changed file is no longer ours and is forgotten, never deleted; a missing one is forgotten
 * after two weeks missing. Records are counted, not bytes (a backup can grow while records are deleted, because the
 * deletes and their history are in it too). The fullest copy is not every record ever kept: a record deleted and another
 * added leave the count the same, so older days still fall out after a week.
 */
import type { Engine } from './engine';
import { backupText, exportBackup, parseBackup, type ExtrasSource } from './backup';
import { dayKeyAt } from './time';
import { sha256 } from './util';

export const AUTO_KEEP = 7;
/** A copy missing this long is dropped from the list (the file, if it comes back, is never deleted by the app). */
export const GONE_MS = 14 * 86_400_000;

const two = (n: number) => String(n).padStart(2, '0');
/** A copy's file name: aven2-auto-2026-12-03-140512.json for 14:05:12 on that day (local time). */
export const autoName = (day: string, at: Date) => `aven2-auto-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.json`;

/** The order to look for the copy to protect: most records first, then the newest. */
export const fullestFirst = <T extends { at: number; live: number }>(copies: readonly T[]): T[] => [...copies].sort((a, b) => b.live - a.live || b.at - a.at);

/** What this run found a copy's file to be: the same bytes it wrote, changed, missing, or not readable just now. */
export type Seen = 'same' | 'changed' | 'gone' | 'unsure';
type Kept = { uri: string; at: number; live: number; goneSince?: number };

/**
 * One place's copies after a new one is written down and every other one looked at: which files to delete, which
 * entries to drop from the list, which are missing (since when), which are back. Nothing here touches a file.
 */
export function sortOut<T extends Kept>(copies: readonly T[], fresh: T, seen: (c: T) => Seen, now: number, keep = AUTO_KEEP) {
  const remove: T[] = [], forget: T[] = [], missing: T[] = [], back: T[] = [];
  const proven: T[] = [fresh];
  const taken = new Set([fresh.uri]);
  // one entry per file: an older entry for a file already listed (or the new copy's own) is dropped, never deleted through
  for (const c of [...copies].filter((x) => x !== fresh).sort((a, b) => b.at - a.at)) {
    if (taken.has(c.uri)) { forget.push(c); continue; }
    taken.add(c.uri);
    const s = seen(c);
    if (s === 'same') { proven.push(c); if (c.goneSince !== undefined) back.push(c); }
    else if (s === 'changed') forget.push(c);
    else if (s === 'gone') (c.goneSince !== undefined && now - c.goneSince > GONE_MS ? forget : missing).push(c);
  }
  const fullest = fullestFirst(proven)[0];
  for (const c of [...proven].sort((a, b) => b.at - a.at).slice(keep)) if (c !== fresh && c !== fullest) remove.push(c);
  return { remove, forget, missing, back, fullest };
}

/** A picked folder as people know it: content://…/tree/primary%3ADocuments%2FAven → "Documents/Aven". */
export function folderLabel(uri: string): string {
  const tree = uri.split('/tree/')[1]?.split('/')[0] ?? '';
  let s = tree;
  try { s = decodeURIComponent(tree); } catch { /* not encoded */ }
  return s.slice(s.indexOf(':') + 1) || 'the folder you picked';
}

// ── The run: everything the phone does each day, with Android's files and settings handed in ─────────────────────────
//
// Made safe over four Codex looks (3 Dec); after the fourth the rounds stopped, with what is left written below.
// - A copy is a new file every time (inside the app, a name already taken gets the next free one), read back whole, its
//   digest taken, then written down; only after that do old copies go, and only in the same place.
// - Its record count is taken from the copy itself; a copy with no records is never made; a copy that wouldn't pass the
//   restore check is kept (it is still his data) but marked, never counted among the seven, and no old copy goes that day.
// - Each run reads every copy of that place and compares digests. A copy is deleted only if it is the same file it wrote,
//   looked at again right before, with the fullest copy looked at again too, while the backup is still on. Unreadable
//   now: left alone. Changed: forgotten. Missing (can't be read and the phone says it isn't there): forgotten after two
//   weeks. None of those takes one of the seven places. More than 11 kept in one place: the card says so.
// - A write cut short is taken back only when what is in the file is the start of its own text.
// - Settings are saved all or nothing. If they can't be read, or anything saved is not whole, nothing is copied or
//   deleted until the next start. If a new copy can't be written down, that file is taken back and nothing more is
//   written until the app opens again.
// - "Done today" is per place, so a newly picked folder gets its copy; a failing folder gets one copy inside the app per
//   day. After any failure the next automatic try waits an hour from when it failed, kept in memory as well, so a phone
//   too full to save settings doesn't retry at every opening (a clock set back doesn't stretch the wait).
// - Known limits, accepted: a write cut short whose delete fails too, or a file that can't be read back at all, is left
//   unlisted (never deleted, only taking space); a file swapped in during the few milliseconds between the last look
//   and the delete would be deleted; picking a new folder while a copy is being made can put two copies in it; the
//   digest is of the text as read, so a byte change that reads as the same text is not seen; copies that can't be read
//   for weeks pile up (the card says so past 11); the backup is built and checked on the JS thread once a day, tens of
//   milliseconds each for his 2,126 records (Codex measured 33 ms for building it on a PC).
// Tests: tests/engine/auto-backup-run.test.ts runs all of it against stand-in files, settings and clocks.

/**
 * One copy it made: where (the folder's link, or 'app'), its file, when, how many records it holds, a digest of the
 * whole file as written, since when it has been missing, and `bad` when it didn't pass the restore check as made.
 */
export type Copy = { place: string; uri: string; at: number; live: number; digest?: string; goneSince?: number; bad?: true };
/**
 * `done`: the last day a copy reached that place; `insideDay`: the last day a failing folder got a copy inside the app
 * instead; `failedAt`: when a try last failed; `to` where the last copy went; `problem` what went wrong last.
 */
export type AutoBackupState = {
  on: boolean; folder?: string; done?: { place: string; day: string }; insideDay?: string; failedAt?: number;
  at?: number; to?: string; problem?: string; copies: Copy[]; unreadable?: boolean;
};

/** A file as the phone's file system gives it (expo-file-system's File fits this). */
export interface BackupFileHandle {
  readonly uri: string;
  readonly exists: boolean;
  text(): Promise<string>;
  write(text: string): void | Promise<void>;
  delete(): void;
}
/** What the run needs from the phone. */
export interface AutoBackupDeps {
  /** the saved settings text, null before the first save; throws when they can't be read */
  readSettings(): string | null;
  /** saves the settings text, all or nothing; throws when it can't */
  writeSettings(text: string): void;
  /** a new, empty file in a place: 'app' (inside the app) or a picked folder's link */
  createFile(place: string, name: string): BackupFileHandle;
  /** whether a file of that name is already inside the app */
  takenInApp(name: string): boolean;
  /** an existing file by its link */
  open(uri: string): BackupFileHandle;
  engine(): Promise<Engine>;
  /** what the phone keeps outside the engine (the Coach's store, the live workout's lines), read at the copy's cut-off */
  extras?: () => ExtrasSource;
  now(): number;
  tz(): string;
}

const HOUR = 3_600_000;
const why = (err: unknown) => (err as Error)?.message ?? String(err);

/** Settings as saved, or an error when they are in a shape this version doesn't know. */
function load(v: string | null): AutoBackupState {
  // first start only: nothing saved yet. Anything saved must be whole (Codex, 3 Dec: [] or {} turned it on)
  if (v === null) return { on: true, copies: [] };
  const p = JSON.parse(v) as Partial<AutoBackupState> | null;
  const ok = (c: Partial<Copy> | null) => typeof c?.uri === 'string' && typeof c.place === 'string' && typeof c.at === 'number' && typeof c.live === 'number';
  if (!p || typeof p !== 'object' || Array.isArray(p) || typeof p.on !== 'boolean' || !Array.isArray(p.copies) || !p.copies.every(ok)) {
    throw new Error('they are in a shape this version of the app does not know');
  }
  return p as AutoBackupState;
}

/** The automatic backup for one run of the app. The phone makes one (src/native/data/autoBackup.ts); tests make many. */
export function autoBackup(d: AutoBackupDeps) {
  let state: AutoBackupState | null = null;
  /** A new copy couldn't be written down: nothing more is written until the app opens again. */
  let stuck = false;
  /** No automatic try before this, kept in memory too, for a phone too full to save `failedAt` (Codex, 3 Dec). */
  let holdUntil = 0;
  let busy = false, again = false;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((l) => l());

  function get(): AutoBackupState {
    if (state) return state;
    try {
      state = load(d.readSettings());
    } catch (err) {
      state = { on: false, copies: [], unreadable: true, problem: `The backup settings couldn't be read (${why(err)}). Nothing is copied or deleted until the app is opened again.` };
    }
    return state;
  }
  /** Saved for good, or left as it was with the problem shown. True when saved. */
  function set(next: AutoBackupState): boolean {
    if (get().unreadable) return false;
    try {
      d.writeSettings(JSON.stringify(next));
      state = next;
      return true;
    } catch (err) {
      state = { ...get(), problem: `The backup settings couldn't be saved on this phone (${why(err)}).` };
      return false;
    } finally {
      tell();
    }
  }

  /** A new file in the place, written, read back whole and its digest taken, or nothing of its own left behind. */
  async function writeCopy(place: string, text: string, now: Date): Promise<{ uri: string; digest: string }> {
    const base = autoName(dayKeyAt(now.getTime(), d.tz()), now);
    let name = base;
    // inside the app a taken name would be opened and written over; a picked folder gives a taken name its own by itself
    for (let i = 2; place === 'app' && d.takenInApp(name); i++) name = base.replace(/\.json$/, `-${i}.json`);
    const f = d.createFile(place, name);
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
    let text: string, f: BackupFileHandle;
    try { f = d.open(c.uri); } catch { return 'unsure'; }
    // a phone can say a file isn't there when it only can't be asked: it is gone only if reading it fails too
    try { text = await f.text(); } catch { try { return f.exists ? 'unsure' : 'gone'; } catch { return 'unsure'; } }
    try { return (await sha256(text)) === c.digest ? 'same' : 'changed'; } catch { return 'unsure'; }
  }

  /** After a new copy is written down: deletes that place's old copies proven safe to delete, and tidies the list. */
  async function prune(fresh: Copy) {
    const here = get().copies.filter((c) => c.place === fresh.place);
    const seen = new Map<Copy, Seen>();
    for (const c of here) if (c !== fresh) seen.set(c, await look(c));
    const now = d.now();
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
      try { d.open(c.uri).delete(); drop.add(c); } catch { failed++; /* still on the list: tried again next time */ }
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
  async function keep(c: Copy, extra: Partial<AutoBackupState>) {
    if (c.bad) extra = { ...extra, problem: "Today's copy didn't pass the restore check, so no old copy was deleted. Bring in an older copy, or save a backup by hand." };
    if (!set({ ...get(), ...extra, at: c.at, copies: [...get().copies, c] })) {
      // not written down: the file is taken back so copies never pile up unlisted, and nothing more is written this time
      stuck = true;
      if ((await look(c)) === 'same') { try { d.open(c.uri).delete(); } catch { /* left unlisted, only taking space */ } }
      return;
    }
    if (get().on && !c.bad) await prune(c);
  }

  /** A try that failed: the next automatic one waits an hour from now, in memory as well as saved. */
  function fail(problem: string) {
    holdUntil = d.now() + HOUR;
    set({ ...get(), failedAt: d.now(), problem });
  }

  async function run(force: boolean) {
    const s = get();
    if (s.unreadable || stuck) return;
    const now = new Date(d.now());
    const day = dayKeyAt(now.getTime(), d.tz());
    if (!force && (!s.on || (s.done?.day === day && s.done.place === (s.folder ?? 'app')))) return;
    // after a failure the next automatic try waits an hour, so a lost folder or a full phone doesn't cost a copy at every
    // opening; a clock set back (a negative wait, or a hold more than an hour away) doesn't hold it off
    const since = s.failedAt === undefined ? Infinity : now.getTime() - s.failedAt;
    const hold = holdUntil - now.getTime();
    if (!force && ((since >= 0 && since < HOUR) || (hold > 0 && hold <= HOUR))) return;
    try {
      const e = await d.engine();
      // data from a newer app version this one can't fully read, or nothing kept yet: no copy, and nothing deleted
      if (e.readOnly || !e.allRecords().some((r) => !r.deleted)) return;
      const b = await exportBackup(e, now, d.extras);
      const live = b.records.filter((r) => !r.deleted).length;
      if (!live) return;
      const text = backupText(b);
      // read back the way a restore would: a copy that wouldn't come back in is still kept, but never pushes out a good one
      const bad = (await parseBackup(text)).ok ? undefined : (true as const);
      const { on, folder, insideDay } = get();
      if (!on) return;
      const copy = (place: string, w: { uri: string; digest: string }): Copy => ({ place, uri: w.uri, at: now.getTime(), live, digest: w.digest, ...(bad ? { bad } : {}) });
      let problem: string | undefined;
      if (folder) {
        try {
          const w = await writeCopy(folder, text, now);
          holdUntil = 0;
          await keep(copy(folder, w), { done: { place: folder, day }, failedAt: undefined, to: `in ${folderLabel(folder)}`, problem: undefined });
          return;
        } catch (err) {
          problem = `Couldn't save in ${folderLabel(folder)} (${why(err)}). It tries again later; pick the folder again if it keeps failing.`;
          // a forced copy (a new folder, or right after an import) still goes inside the app when the folder fails
          if (insideDay === day && !force) { fail(problem); return; }
        }
        if (!get().on) { fail(problem); return; }
      }
      const w = await writeCopy('app', text, now);
      if (folder) holdUntil = d.now() + HOUR; else holdUntil = 0;
      await keep(copy('app', w), folder
        ? { insideDay: day, failedAt: d.now(), to: 'inside the app', problem }
        : { done: { place: 'app', day }, failedAt: undefined, to: 'inside the app', problem: undefined });
    } catch (err) {
      fail(`A copy couldn't be made (${why(err)}). It tries again in an hour at the earliest.`);
    }
  }

  /** Makes today's copy if none is made yet, or now with `force`. One at a time; a forced one asked for meanwhile follows. Never throws. */
  async function backUpNow(force = false): Promise<void> {
    if (busy) { again ||= force; return; }
    busy = true;
    try { await run(force); } finally { busy = false; }
    if (again) { again = false; await backUpNow(true); }
  }

  return {
    backUpNow,
    /** the state as the card shows it; the same object until something changes */
    state: get,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    /** on or off, from the card; turning on makes today's copy if none is made yet */
    setOn(on: boolean) { if (set({ ...get(), on }) && on) void backUpNow(); },
    /** a folder picked in the phone's picker: copies go there from now on, the first one straight away */
    async useFolder(uri: string) { if (set({ ...get(), on: true, folder: uri })) await backUpNow(true); },
    /** something outside the run went wrong (the folder picker didn't open): shown on the card */
    report(problem: string) { set({ ...get(), problem }); },
    /** a copy's text, for bringing it back through the same steps as any backup file */
    readCopy: (c: Copy) => d.open(c.uri).text(),
  };
}
