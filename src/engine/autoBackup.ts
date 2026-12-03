/**
 * The rules of the automatic backup; the phone app does the files (src/native/data/autoBackup.ts). Each copy gets a
 * name of its own (its day and time), so none is ever written over.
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
