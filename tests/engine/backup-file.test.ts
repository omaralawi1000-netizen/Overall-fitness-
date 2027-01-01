import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup } from '../../src/engine/backup';
import type { Engine } from '../../src/engine/engine';
import { bringIn, inShort, lastBroughtIn, readBackupFile, undoBringIn } from '../../src/engine/backupFile';
import { fresh, water, TZ } from './helpers';
import { oldBackupText } from './fixtures/oldBackup';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh(); open.push(f.e); return f.e; }
const o = { now: Date.parse('2026-11-02T12:00:00+01:00'), tz: TZ };

describe('bring in any backup file (the phone app\'s one button)', () => {
  it('an old Aven backup: says what comes over, writes nothing until asked, then once, with one Undo', async () => {
    const e = await eng();
    const plan = await readBackupFile(e, oldBackupText(), o);
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect(plan.kind).toBe('oldAven');
    expect(plan.lines[0]).toMatch(/^An old Aven backup with .*workout/);
    expect(plan.writes).toBeGreaterThan(0);
    // for the Coach: one sentence a person can read, with the details behind a button
    expect(inShort(plan, { ...o, lang: 'en' })).toMatch(/^Your backup(?: from [^:]+)?: \d+ workouts?(?:, \d+ days? of food)?.*\. A few small things can’t come along\./);
    expect(inShort(plan, { ...o, lang: 'da' })).toMatch(/^Din backup.* træning(?:er)?.*\. Lidt småting kan ikke komme med\./);
    expect(e.allRecords()).toHaveLength(0); // the preview wrote nothing
    const r = await bringIn(e, plan);
    expect(r.status).toBe('saved');
    expect(e.allRecords().length).toBe(plan.writes);
    // the same file again: nothing new to add
    const again = await readBackupFile(e, oldBackupText(), o);
    expect(again.ok && again.writes).toBe(0);
    // one Undo takes the whole import back
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(e.allRecords().filter((x) => !x.deleted)).toHaveLength(0);
  });

  it('an Aven 2 backup is merged into this phone, never replacing what is only here', async () => {
    const from = await eng();
    await from.commit({ type: 'x', label: 'x', ops: [water('w1', 250), water('w2', 500)] });
    const text = JSON.stringify(await exportBackup(from, new Date('2026-11-02T11:00:00Z')));
    const e = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('mine', 100)] });
    const plan = await readBackupFile(e, text, o);
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect(plan.kind).toBe('aven2');
    expect(plan.writes).toBe(2);
    // made at 11:00 UTC: shown on this phone's clock, as the automatic backup's list shows it
    expect(plan.lines[0]).toMatch(/^An Aven 2 backup from today at 12:00 with /);
    expect((await bringIn(e, plan)).status).toBe('saved');
    expect(e.all('water').map((w) => w.id).sort()).toEqual(['mine', 'w1', 'w2']);
  });

  it('what a page says when it opens: the newest file that is still in, never one taken back or one that never went in', async () => {
    const e = await eng(), since = e.moment().now - 7 * 86_400_000, named = () => lastBroughtIn(e.actions(), since)?.id;
    const bring = async (text: string) => { const p = await readBackupFile(e, text, o); if (!p.ok) throw new Error(p.lines.join(' ')); return bringIn(e, p); };
    expect(named()).toBeUndefined();
    const december = await bring(oldBackupText());
    expect(named()).toBe(december.action!.id);
    // the same file again changes nothing, so the first one is still the one to take back
    await bring(oldBackupText());
    expect(named()).toBe(december.action!.id);
    const other = await eng();
    await other.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const november = await bring(JSON.stringify(await exportBackup(other, new Date('2026-11-02T11:00:00Z'))));
    await e.commit({ type: 'food.log', label: 'something since', ops: [water('later', 100)] });
    expect(named()).toBe(november.action!.id);
    await undoBringIn(e, november.action!.id);
    expect(named()).toBe(december.action!.id);
    await undoBringIn(e, december.action!.id);
    expect(named()).toBeUndefined();
    expect(e.all('water').map((w) => w.id)).toEqual(['later']);
  });

  it('refuses anything else in plain words, and changes nothing', async () => {
    const e = await eng();
    for (const [text, says] of [
      ['not json', /damaged, or only part of it/],
      ['{"hello":1}', /not an Aven 2 backup/],
      [JSON.stringify({ app: 'aven', v: 7, data: {} }), /v7/],
      [oldBackupText().slice(0, 300), /damaged, or only part of it/],
    ] as const) {
      const plan = await readBackupFile(e, text, o);
      expect(plan.ok).toBe(false);
      expect(plan.lines[0]).toMatch(says);
      expect(plan.lines[0]).toMatch(/Nothing was changed\.$/);
    }
    expect(e.allRecords()).toHaveLength(0);
  });

  it('a damaged Aven 2 backup (checksum) is refused', async () => {
    const from = await eng();
    await from.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const b = await exportBackup(from);
    (b.records[0] as { ml?: number }).ml = 9999;
    const plan = await readBackupFile(await eng(), JSON.stringify(b), o);
    expect(plan.ok).toBe(false);
    expect(plan.lines[0]).toBe('Something in this file changed after it was saved, so Aven can\'t trust what it says. Try another backup. Nothing was changed.');
  });

  it('a backup without its date still opens, saying the time is unknown (Codex: the preview threw)', async () => {
    const from = await eng();
    await from.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const b = await exportBackup(from) as Partial<Awaited<ReturnType<typeof exportBackup>>>;
    delete b.exportedAt;
    const plan = await readBackupFile(await eng(), JSON.stringify(b), o);
    expect(plan.ok).toBe(true);
    expect(plan.lines[0]).toMatch(/^An Aven 2 backup from an unknown time with /);
    if (!plan.ok) throw new Error('no plan');
    // and it comes in, too (Codex: the preview worked but bringing it in threw)
    const into = await eng();
    const again = await readBackupFile(into, JSON.stringify(b), o);
    if (!again.ok) throw new Error('no plan');
    expect((await bringIn(into, again)).status).toBe('saved');
    expect(into.all('water').map((w) => w.id)).toEqual(['w1']);
  });
});
