import { describe, expect, it } from 'vitest';
import { AUTO_KEEP, autoName, autoPrune, folderLabel } from '../../src/engine/autoBackup';

const day = (n: number) => `2026-12-${String(n).padStart(2, '0')}`;
const copies = (sizes: number[]) => sizes.map((size, i) => ({ day: day(i + 1), size, uri: `u${i + 1}` }));

describe('the automatic backup keeps a handful of copies, never the wrong ones', () => {
  it('names a copy by its day', () => {
    expect(autoName('2026-12-03')).toBe('aven2-auto-2026-12-03.json');
  });

  it('keeps every copy until there are more than a week of them', () => {
    expect(autoPrune(copies([5, 5, 5]))).toEqual([]);
    expect(autoPrune(copies(Array(AUTO_KEEP).fill(5)))).toEqual([]);
  });

  it('deletes the oldest beyond the newest seven, in any order it is given', () => {
    const c = copies([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // the biggest (day 10) is among the newest anyway, so the three oldest go
    expect(autoPrune([...c].reverse()).map((x) => x.day).sort()).toEqual([day(1), day(2), day(3)]);
    expect(autoPrune(c).map((x) => x.day).sort()).toEqual([day(1), day(2), day(3)]);
  });

  it('always keeps the biggest copy, so a week with the data gone never pushes out the last full one', () => {
    // a full copy on day 1, then nine days of an almost empty phone
    const c = copies([900, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
    const drop = autoPrune(c).map((x) => x.day);
    expect(drop).not.toContain(day(1));
    expect(drop.sort()).toEqual([day(2), day(3)]);
    expect(c.length - drop.length).toBe(AUTO_KEEP + 1);
  });

  it('reads the folder Omar picked the way the Files app shows it', () => {
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FAven')).toBe('Documents/Aven');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/1A2B-3C4D%3ABackups')).toBe('Backups');
    expect(folderLabel('content://com.android.externalstorage.documents/tree/primary%3A')).toBe('the folder you picked');
  });
});
