/**
 * The rules of the automatic backup; the phone app does the files (src/native/data/autoBackup.ts). Each copy gets a
 * name of its own (its day and time), so none is ever written over. Old copies go only after a new one is written,
 * read back whole and written down, and only in the same place. Of one place's copies the newest few stay, the new one
 * always, and the one holding the most records, so a run of days after a mass delete never pushes out the fullest copy.
 * Records are counted, not bytes (Codex, 3 Dec: a backup can grow while records are deleted, because the deletes and
 * their history are in it too). The fullest copy is not every record ever kept: a record deleted and another added
 * leave the count the same, so older days still fall out after a week.
 */
export const AUTO_KEEP = 7;

const two = (n: number) => String(n).padStart(2, '0');
/** A copy's file name: aven2-auto-2026-12-03-140512.json for 14:05:12 on that day (local time). */
export const autoName = (day: string, at: Date) => `aven2-auto-${day}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.json`;

/** The order to look for the copy to protect: most records first, then the newest. */
export const fullestFirst = <T extends { at: number; live: number }>(copies: T[]): T[] => [...copies].sort((a, b) => b.live - a.live || b.at - a.at);

/** Which of one place's copies to delete: all but the newest `keep` and the protected ones. */
export const autoPrune = <T extends { at: number }>(copies: T[], protect: readonly T[], keep = AUTO_KEEP): T[] =>
  [...copies].sort((a, b) => b.at - a.at).slice(keep).filter((c) => !protect.includes(c));

/** A picked folder as people know it: content://…/tree/primary%3ADocuments%2FAven → "Documents/Aven". */
export function folderLabel(uri: string): string {
  const tree = uri.split('/tree/')[1]?.split('/')[0] ?? '';
  let s = tree;
  try { s = decodeURIComponent(tree); } catch { /* not encoded */ }
  return s.slice(s.indexOf(':') + 1) || 'the folder you picked';
}
