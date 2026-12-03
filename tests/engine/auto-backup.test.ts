import { describe, expect, it } from 'vitest';
import { AUTO_KEEP, GONE_MS, autoName, folderLabel, sortOut, type Seen } from '../../src/engine/autoBackup';

const DAY = 86_400_000;
const NOW = 100 * DAY;
type C = { id: number; uri: string; at: number; live: number; goneSince?: number };
/** one copy a day, each with this many records; the last one is the copy just made */
const copies = (live: number[]): C[] => live.map((n, i) => ({ id: i + 1, uri: `f${i + 1}`, at: i * DAY, live: n }));
const ids = (x: C[]) => x.map((c) => c.id).sort((a, b) => a - b);
/** what the phone does after writing the last copy, with what it found each file to be (default: the same bytes) */
const run = (c: C[], found: Record<number, Seen> = {}, fresh = c[c.length - 1]) => {
  const r = sortOut(c, fresh, (x) => found[x.id] ?? 'same', NOW);
  return { remove: ids(r.remove), forget: ids(r.forget), missing: ids(r.missing), back: ids(r.back) };
};

describe('the automatic backup keeps a handful of copies, and deletes only what it proved is safe to delete', () => {
  it('gives every copy a name of its own, by day and time, so none is ever written over', () => {
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2))).toBe('aven2-auto-2026-12-03-140502.json');
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 3))).not.toBe(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2)));
  });

  it('keeps every copy until there are more than a week of them', () => {
    expect(run(copies([5, 5, 5])).remove).toEqual([]);
    expect(run(copies(Array(AUTO_KEEP).fill(5))).remove).toEqual([]);
  });

  it('deletes the oldest beyond the newest seven, in any order it is given', () => {
    const c = copies([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(run([...c].reverse(), {}, c[9]).remove).toEqual([1, 2, 3]);
    expect(run(c).remove).toEqual([1, 2, 3]);
  });

  it('always keeps the copy with the most records, so a week after a mass delete never pushes out the fullest one', () => {
    // a full phone on day 1, then nine days with almost everything deleted (such a backup can be bigger: the deletes are in it)
    expect(run(copies([2126, 1, 1, 1, 1, 1, 1, 1, 1, 1])).remove).toEqual([2, 3]);
    const c = copies([2126, 1, 1]);
    expect(sortOut(c, c[2], () => 'same', NOW).fullest.id).toBe(1);
  });

  it('takes the newest of equally full copies as the one to keep', () => {
    expect(run(copies([9, 9, 9, 9, 9, 9, 9, 9, 9])).remove).toEqual([1, 2]);
  });

  it('never deletes the copy just made, even when the clock was set back behind the others', () => {
    const c = copies([5, 5, 5, 5, 5, 5, 5, 5]);
    const fresh: C = { id: 99, uri: 'f99', at: -DAY, live: 5 };
    expect(run([...c, fresh], {}, fresh).remove).toEqual([1]);
  });

  it('never deletes a copy it could not read this time, even the fullest, and it takes none of the seven places', () => {
    // Codex: the fullest file failed one read, a smaller copy was protected instead, and the next read deleted the fullest
    const c = copies([12, 2, 2, 2, 2, 2, 2, 2, 2]);
    const r = run(c, { 1: 'unsure' });
    expect(r.remove).not.toContain(1);
    expect(r.forget).not.toContain(1);
    // seven proven copies of 2 records stay besides it, the oldest proven ones go
    expect(r.remove).toEqual([2]);
  });

  it('does not let missing or changed files use up the seven places', () => {
    // Codex: six copies moved away in the Files app, then a fuller copy: the only older copy left was deleted
    const c = copies([3, 3, 3, 3, 3, 3, 3, 9]);
    const moved = run(c, { 2: 'gone', 3: 'gone', 4: 'gone', 5: 'gone', 6: 'gone', 7: 'gone' });
    expect(moved.remove).toEqual([]);
    expect(moved.missing).toEqual([2, 3, 4, 5, 6, 7]);
    const edited = run(c, { 2: 'changed', 3: 'changed', 4: 'changed', 5: 'changed', 6: 'changed', 7: 'changed' });
    expect(edited.remove).toEqual([]);
  });

  it('forgets a file that changed (it is not ours any more), and never deletes it', () => {
    const r = run(copies([5, 5, 5, 5, 5, 5, 5, 5, 5]), { 1: 'changed' });
    expect(r.forget).toEqual([1]);
    expect(r.remove).not.toContain(1);
  });

  it('keeps a missing copy on the list for two weeks, then drops it from the list without touching any file', () => {
    const c = copies([5, 5, 5]);
    c[0].goneSince = NOW - GONE_MS - 1;
    c[1].goneSince = NOW - DAY;
    const r = run(c, { 1: 'gone', 2: 'gone' });
    expect(r.forget).toEqual([1]);
    expect(r.missing).toEqual([2]);
    expect(r.remove).toEqual([]);
    // found again: it is back, and counts again
    expect(run(c, { 1: 'same', 2: 'same' }).back).toEqual([1, 2]);
  });

  it('keeps one entry per file, so a file is never deleted through an old entry', () => {
    // Codex: an old entry and the new copy named the same file, and the old entry's turn deleted the new copy
    const c = copies([5, 5, 5, 5, 5, 5, 5, 5, 5]);
    const fresh: C = { id: 99, uri: 'f1', at: NOW, live: 5 };
    const r = run([...c, fresh], {}, fresh);
    expect(r.forget).toEqual([1]);
    expect(r.remove).not.toContain(1);
    // two old entries for one file: the older entry goes from the list
    const twice = run([{ id: 7, uri: 'f1', at: -DAY, live: 5 }, ...copies([5, 5, 5])]);
    expect(twice.forget).toEqual([7]);
  });

  it('reads the folder Omar picked the way the Files app shows it', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FAven')).toBe('Documents/Aven');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ABackups')).toBe('Backups');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3A')).toBe('the folder you picked');
  });
});
