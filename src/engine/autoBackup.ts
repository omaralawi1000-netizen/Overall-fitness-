/**
 * The rules of the automatic backup; the phone app does the files (src/native/data/autoBackup.ts). Each copy gets a
 * name of its own (its day and time), so none is ever written over. Old copies go only after a new one is written and
 * read back whole, and only in the same place. Of one place's copies the newest few stay, and so does the one holding
 * the most records, so a week in which records were deleted can never push out the last full copy (Codex, 3 Dec: a
 * backup can grow while records are deleted, because the deletes and their history are in it too).
 */
export const AUTO_KEEP = 7;

const two = (n: number) => String(n).padStart(2, '0');
/** A copy's file name: aven2-auto-2026-12-03-140512.json for 14:05:12 on that day (local time). */
export const autoName = (day: string, at: Date) => `aven2-auto-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.json`;

/** Which of one place's copies to delete: all but the newest `keep` and the one with the most records (the newest of a tie). */
export function autoPrune<T extends { at: number; live: number }>(copies: T[], keep = AUTO_KEEP): T[] {
  const newest = [...copies].sort((a, b) => b.at - a.at);
  if (!newest.length) return [];
  const fullest = newest.reduce((m, c) => (c.live > m.live ? c : m));
  return newest.slice(keep).filter((c) => c !== fullest);
}

/** A picked folder as people know it: content://…/tree/primary%3ADocuments%2FAven → "Documents/Aven". */
export function folderLabel(uri: string): string {
  const tree = uri.split('/tree/')[1]?.split('/')[0] ?? '';
  let s = tree;
  try { s = decodeURIComponent(tree); } catch { /* not encoded */ }
  return s.slice(s.indexOf(':') + 1) || 'the folder you picked';
}
