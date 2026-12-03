import { describe, expect, it } from 'vitest';
import { AUTO_KEEP, autoName, autoPrune, folderLabel, fullestFirst } from '../../src/engine/autoBackup';

const DAY = 86_400_000;
/** one copy a day, each with this many records */
const copies = (live: number[]) => live.map((n, i) => ({ at: i * DAY, live: n, id: i + 1 }));
const ids = (x: { id: number }[]) => x.map((c) => c.id).sort((a, b) => a - b);
/** what the phone does: the new copy and the fullest one are never deleted */
const drop = (c: ReturnType<typeof copies>, fresh = c[c.length - 1]) => ids(autoPrune(c, [fresh, fullestFirst(c)[0]]));

describe('the automatic backup keeps a handful of copies, never the wrong ones', () => {
  it('gives every copy a name of its own, by day and time, so none is ever written over', () => {
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2))).toBe('aven2-auto-2026-12-03-140502.json');
    expect(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 3))).not.toBe(autoName('2026-12-03', new Date(2026, 11, 3, 14, 5, 2)));
  });

  it('keeps every copy until there are more than a week of them', () => {
    expect(drop(copies([5, 5, 5]))).toEqual([]);
    expect(drop(copies(Array(AUTO_KEEP).fill(5)))).toEqual([]);
  });

  it('deletes the oldest beyond the newest seven, in any order it is given', () => {
    const c = copies([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // the fullest (the last) is among the newest anyway, so the three oldest go
    expect(ids(autoPrune([...c].reverse(), [c[9]]))).toEqual([1, 2, 3]);
    expect(drop(c)).toEqual([1, 2, 3]);
  });

  it('always keeps the copy with the most records, so a week after a mass delete never pushes out the fullest one', () => {
    // a full phone on day 1, then nine days with almost everything deleted (such a backup can be bigger: the deletes are in it)
    const c = copies([2126, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(fullestFirst(c)[0].id).toBe(1);
    expect(drop(c)).toEqual([2, 3]);
  });

  it('takes the newest of equally full copies as the one to keep', () => {
    expect(fullestFirst(copies([9, 9, 9]))[0].id).toBe(3);
    expect(drop(copies([9, 9, 9, 9, 9, 9, 9, 9, 9]))).toEqual([1, 2]);
  });

  it('never deletes the copy just made, even when the clock was set back behind the others', () => {
    const c = copies([5, 5, 5, 5, 5, 5, 5, 5]);
    const fresh = { at: -DAY, live: 5, id: 99 };
    expect(drop([...c, fresh], fresh)).toEqual([1]);
  });

  it('reads the folder Omar picked the way the Files app shows it', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FAven')).toBe('Documents/Aven');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ABackups')).toBe('Backups');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3A')).toBe('the folder you picked');
  });
});
