/**
 * The rules of the automatic backup; the phone app does the files (src/native/data/autoBackup.ts). One copy a day,
 * named by the day. Only the copies it made itself are ever deleted, and of them the newest few stay and so does the
 * biggest, so a week in which the data went missing can never push out the last full copy.
 */
export const AUTO_KEEP = 7;

/** The day's file name ("2026-12-03" → aven2-auto-2026-12-03.json). */
export const autoName = (day: string) => `aven2-auto-${day}.json`;

/** Which copies to delete: all but the newest `keep` days and the biggest one. */
export function autoPrune<T extends { day: string; size: number }>(copies: T[], keep = AUTO_KEEP): T[] {
  const newest = [...copies].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  if (!newest.length) return [];
  const biggest = newest.reduce((m, c) => (c.size > m.size ? c : m));
  return newest.slice(keep).filter((c) => c !== biggest);
}

/** A picked folder as people know it: content://…/tree/primary%3ADocuments%2FAven → "Documents/Aven". */
export function folderLabel(uri: string): string {
  const tree = uri.split('/tree/')[1]?.split('/')[0] ?? '';
  let s = tree;
  try { s = decodeURIComponent(tree); } catch { /* not encoded */ }
  return s.slice(s.indexOf(':') + 1) || 'the folder you picked';
}
