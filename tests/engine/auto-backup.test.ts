import { describe, expect, it } from 'vitest';
import { AUTO_KEEP, autoName, autoPrune, folderLabel } from '../../src/engine/autoBackup';

const DAY = 86_400_000;
/** one copy a day, each with this many records */
const copies = (live: number[]) => live.map((n, i) => ({ at: i * DAY, live: n, id: i + 1 }));
const ids = (x: { id: number }[]) => x.map((c) => c.id).sort((a, b) => a - b);

describe('the automatic backup keeps a handful of copies, never the wrong ones', () => {
  it('gives every copy a name of its own, by day and time, so none is ever written over', () => {
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2))).toBe('aven2-auto-2026-12-03-140502.json');
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 3))).not.toBe(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2)));
  });

  it('keeps every copy until there are more than a week of them', () => {
    expect(autoPrune(copies([5, 5, 5]))).toEqual([]);
    expect(autoPrune(copies(Array(AUTO_KEEP).fill(5)))).toEqual([]);
  });

  it('deletes the oldest beyond the newest seven, in any order it is given', () => {
    const c = copies([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // the fullest (the last) is among the newest anyway, so the three oldest go
    expect(ids(autoPrune([...c].reverse()))).toEqual([1, 2, 3]);
    expect(ids(autoPrune(c))).toEqual([1, 2, 3]);
  });

  it('always keeps the copy with the most records, so a week after a mass delete never pushes out the last full one', () => {
    // a full phone on day 1, then nine days with almost everything deleted (such a backup can be bigger: the deletes are in it)
    const c = copies([2126, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    const drop = ids(autoPrune(c));
    expect(drop).toEqual([2, 3]);
    expect(c.length - drop.length).toBe(AUTO_KEEP + 1);
  });

  it('keeps the newest of equally full copies', () => {
    const c = copies([9, 9, 9, 9, 9, 9, 9, 9, 9]);
    expect(ids(autoPrune(c))).toEqual([1, 2]);
  });

  it('reads the folder Omar picked the way the Files app shows it', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FAven')).toBe('Documents/Aven');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ABackups')).toBe('Backups');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3A')).toBe('the folder you picked');
  });
});
