/**
 * Backups on the phone: pick a file to bring in (old Aven or Aven 2; the engine decides which and shows what would come
 * over, src/engine/backupFile.ts), and save a backup where he chooses in Android's own window (Drive,
 * Downloads...), which says whether it was saved. The share sheet never did, and "Backup made" stood there with nothing saved (30 Dec).
 *
 * One file at a time, in or back out, whichever page asked: `useBringing` says which, so no page offers an Undo (or another
 * file) for the moment that takes, and what came of it is still told when the page was closed meanwhile.
 */
import { useSyncExternalStore } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { CHAT_KEYS } from '../../coach/chat';
import { withoutDeadUndo } from '../../coach/history';
import type { Engine } from '../../engine/engine';
import { backupName, backupText, exportBackup } from '../../engine/backup';
import { onlyTalk } from '../../engine/mergeOld';
import { bringIn, lastBroughtIn, putBackIn, readBackupFile, undoBringIn, type BackupPlan } from '../../engine/backupFile';
import { saveAs } from '../modules/aven-core';
import { bringInCoach, onlyFirstTalk, phoneExtras, putCoachBack, takeCoachBack } from './backupExtras';
import { backUpNow } from './autoBackup';
import { deviceTz } from '../../engine/time';
import { readAgain, syncNow } from './watch';

/** Null when Omar closed the picker. `picked` is waited for before the file is read: reading a big one takes the phone for a moment. */
export async function pickBackup(e: Engine, picked?: () => Promise<void>): Promise<BackupPlan | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', 'application/octet-stream'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets.length) return null;
  const file = new File(r.assets[0].uri);
  try {
    await picked?.();
    return await readFile(e, await file.text());
  } finally {
    try { file.delete(); } catch { /* the picker's copy; the system clears its cache anyway */ }
  }
}

/** Asks where to save today's backup, and saves it there. Returns how many records it holds, or null when he closed the window: then nothing is saved. `made`: right before the window opens. */
export async function saveBackup(e: Engine, made?: () => void): Promise<number | null> {
  const b = await exportBackup(e, new Date(), phoneExtras);
  const f = new File(Paths.cache, backupName());
  if (f.exists) f.delete();
  f.create();
  try {
    await f.write(backupText(b));
    made?.();
    if (!await saveAs(f.uri, backupName())) return null;
  } finally {
    try { f.delete(); } catch { /* the system clears its cache anyway */ }
  }
  // the deleted ones go along too (another phone has to hear of them), but "Your data" counts what is there
  return b.records.filter((r) => !r.deleted).length;
}

/** What the file says and would do here (`readBackupFile`), on this phone as it is now. */
export const readFile = (e: Engine, text: string) => readBackupFile(e, text, { now: Date.now(), tz: deviceTz(), firstTalk: onlyFirstTalk() });

/** Write what the preview showed, then the Coach's conversation where this phone has none, or only its first questions. `note` says what that did. */
export async function bringInAll(e: Engine, plan: Extract<BackupPlan, { ok: true }>): Promise<{ r: Awaited<ReturnType<typeof bringIn>>; note?: string }> {
  const first = onlyFirstTalk() && !!onlyTalk(e.allRecords(), await e.allActions()); // asked before the file's own workouts are in
  const r = await bringIn(e, plan);
  const x = plan.kind === 'aven2' && (r.status === 'saved' || r.status === 'noop') ? plan.backup.extras : undefined;
  const note = x && bringInCoach({ ...x, ...(x.coach ? { coach: await withoutDeadUndo(x.coach, CHAT_KEYS.msgs, async (id) => !!(await e.storedChange(id))) } : {}) }, { first, by: r.action?.id ?? '' });
  // a big import changes a lot at once: the automatic backup (when on) takes a fresh copy now, instead of keeping
  // only this morning's copy from before it until tomorrow (Codex, 13 Dec). Never throws; off stays off.
  if (r.status === 'saved') void backUpNow(true);
  // a workout that is in the file and on the watch is made one by the next sync (src/health/watch.ts), so not in five minutes
  if (r.status === 'saved') void syncNow();
  return { r, note };
}

/** What came of the last file, and the change its Undo takes back. After that Undo, `again` is the one that puts it back. */
export interface Told { lines: string[]; undo?: string; again?: { undo: string; file: string } }
interface Bringing { busy: 'in' | 'back' | 'again' | null; told: Told | null }
let state: Bringing = { busy: null, told: null };
const listeners = new Set<() => void>();
const set = (next: Bringing) => { state = next; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useBringing = () => useSyncExternalStore(subscribe, () => state);
/** The page that told it has closed: the next one starts from what the data itself says. */
export const forgetTold = () => { if (!state.busy && state.told) set({ busy: null, told: null }); };

const kept = new SQLiteStorage('aven2-settings.db');
/** When a file began to come in; it is gone again once that has ended, so it is there only if the phone ended Aven in between. */
const BEGAN = 'a2:bringingIn';
const wrong = (err: unknown): Told => ({ lines: [`Something went wrong: ${(err as Error)?.message ?? String(err)}. Nothing was changed.`] });

/** One at a time: false when another is still under way. The page shows "Bringing it in…" before the work takes the phone. */
async function oneAtATime(busy: 'in' | 'back' | 'again', work: () => Promise<Told>): Promise<boolean> {
  if (state.busy) return false;
  set({ busy, told: null });
  await new Promise((go) => { setTimeout(go, 60); });
  set({ busy: null, told: await work().catch(wrong) });
  return true;
}

/** The file the preview showed, in. `how` hears how it went (the Coach says it in its own words). */
export const bringFileIn = (e: Engine, plan: Extract<BackupPlan, { ok: true }>, how?: (came: 'in' | 'nothing' | 'failed') => void) => oneAtATime('in', async () => {
  try {
    kept.setItemSync(BEGAN, String(Date.now()));
    const { r, note } = await bringInAll(e, plan);
    // what it really did (the preview said what it would do), then the Coach's note
    const also = [...(r.said ?? []), ...(note ? [note] : [])];
    how?.(r.status === 'saved' || r.steps ? 'in' : r.status === 'noop' ? 'nothing' : 'failed');
    if (r.status === 'saved') return { lines: [`Brought in: ${r.action?.label ?? ''}`, ...also], undo: r.action!.id };
    if (r.steps) return { lines: also };
    return { lines: [r.status === 'noop' ? 'Nothing new to bring in.' : `Not saved (${r.error?.message ?? r.status}).`, ...also] };
  } catch (err) { how?.('failed'); throw err; } finally { kept.removeItemSync(BEGAN); }
});

/** Takes back what it can and names what stayed because he changed it since; the plain undo would stop instead. */
export const takeFileBack = (e: Engine, id: string) => oneAtATime('back', async () => {
  const { r, lines } = await undoBringIn(e, id);
  if (r.status !== 'failed') takeCoachBack(id);
  // the watch's workouts and weigh-ins that stood in the file went with it: they come in from the watch itself, the older ones too
  if (r.status === 'saved') void readAgain();
  return { lines, ...(r.status === 'failed' ? { undo: id } : r.status === 'saved' ? { again: { undo: r.action!.id, file: id } } : {}) };
});

/** And in again, just as it was: a file taken back by mistake is one tap away, not a file to look for. */
export const putFileBack = (e: Engine, x: { undo: string; file: string }) => oneAtATime('again', async () => {
  const { r, lines } = await putBackIn(e, x.undo);
  if (r.status !== 'failed') putCoachBack(x.file);
  if (r.status === 'saved') void syncNow();
  return { lines, ...(r.status === 'failed' ? { again: x } : { undo: x.file }) };
});

/**
 * The phone ended Aven while a file was coming in: said once, by what is in the data now. A file goes in whole or not at
 * all; only what follows it (a workout's waiting steps, the Coach's conversation) can be missing, and the same file again adds just that.
 */
export function tellIfCutShort(e: Engine): void {
  if (state.busy) return;
  const began = Number(kept.getItemSync(BEGAN));
  if (!began) return;
  kept.removeItemSync(BEGAN);
  const came = lastBroughtIn(e.actions(), began);
  if (!came) set({ busy: null, told: { lines: ['Aven was closed before your file was in. Nothing was changed. Pick it again.'] } });
  else if (came.type !== 'import.oldAven') set({ busy: null, told: { lines: [`Brought in: ${came.label}`, 'Aven was closed just before it was done. Bring the same file in once more to be sure; nothing is added twice.'], undo: came.id } });
}
