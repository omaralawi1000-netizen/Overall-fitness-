import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, restore } from '../../src/engine/backup';
import { Engine, deleteEverything } from '../../src/engine/engine';
import { deviceSource, dryRun, mapOld, runImport } from '../../src/engine/importOld';
import { canonicalJson, sha256 } from '../../src/engine/util';
import { savedReceipt } from '../../src/coach/actions';
import { oldData } from './fixtures/oldBackup';
import { fresh, TZ, water } from './helpers';

const opened: Engine[] = [];
async function phone() { const f = await fresh(); opened.push(f.e); return f; }
afterEach(() => { for (const e of opened.splice(0)) e.close(); });
const day = '2026-11-02', at = Date.parse(day + 'T09:00:00Z');
const note = (id: string) => ({ id, kind: 'schedule', text: 'I used to work nights', at });
const device = deviceSource('Alex');
const report = (e: Engine, data: unknown, source?: string) => dryRun(e, mapOld(data, { now: at, tz: TZ, device: source }));

describe('legacy source ownership and recovery', () => {
  it('refreshes watch readings and targets, withdraws source notes, and keeps personal corrections and tombstones', async () => {
    const { e } = await phone();
    const settings = { name: 'Alex', goals: { protein: 140 } };
    const first = { settings, steps: [{ date: day, count: 740 }], memory: [note('withdrawn'), note('edited'), note('deleted')] };
    await runImport(e, report(e, first, device));
    await e.commit({ type: 'edit', label: 'My information changed', ops: [
      { op: 'update', id: 'old:memory:edited', set: { text: 'Now I work days' } },
      { op: 'delete', id: 'old:memory:deleted' },
    ] });
    const updated = { settings: { ...settings, goals: { protein: 175 } }, steps: [{ date: day, count: 8340 }],
      health: [{ date: day, sleepMin: 450 }], memory: [note('deleted')] };
    const next = report(e, updated, device);
    expect(next.refresh).toHaveLength(2); expect(next.remove).toHaveLength(1);
    expect((await runImport(e, next)).status).toBe('saved');
    expect(e.all('healthDay')[0]).toMatchObject({ steps: 8340, sleepMin: 450 });
    expect(e.all('settings')[0].targets.protein).toBe(175);
    expect(e.all('memory').map(r => r.text)).toEqual(['Now I work days']);
    expect((await runImport(e, report(e, updated, device))).status).toBe('noop');
    await runImport(e, report(e, { steps: [{ date: day, count: 9000 }] }, device));
    expect(e.all('healthDay')[0]).toMatchObject({ steps: 9000, sleepMin: 450 });
  });

  it('does not withdraw notes for a file, missing or damaged source lists, an unrelated device, or demo data', async () => {
    const { e } = await phone();
    const original = { memory: [note('a')], water: [{ id: 'w', date: day, at, ml: 200 }] };
    await runImport(e, report(e, original, device));
    for (const [data, source] of [[{}, device], [{ memory: [null] }, device], [{ memory: [] }, undefined],
      [{ memory: [] }, deviceSource('Someone else')], [{ ...original, demo: true }, device]] as const) {
      expect((await runImport(e, report(e, data, source))).status).toBe('noop');
      expect(e.all('memory')).toHaveLength(1);
    }
    const invalid = mapOld({ ...original, memory: [{ ...note('a'), at: 1e18 }] }, { now: at, tz: TZ });
    expect(invalid.records.map(r => r.kind)).toEqual(['water']);
    expect(invalid.skipped[0].what).toBe('damaged memory notes');
  });

  it('restores a working original receipt on a new device and allows individual Undo', async () => {
    const { e: original } = await phone(), { e: other } = await phone();
    await original.commit({ id: 'source-water', type: 'coach.log_water', source: 'coach', label: 'Logged 250 ml water', ops: [water('w', 250)] });
    const b = await parseBackup(JSON.stringify(await exportBackup(original)));
    if (!b.ok) throw Error(b.detail);
    expect((await restore(other, b.backup, 'merge', 'restore-new')).status).toBe('saved');
    expect(await savedReceipt(other, 'source-water')).toMatchObject({ did: { actionId: 'source-water' } });
    expect((await other.undo('source-water')).status).toBe('saved');
    expect(other.all('water')).toHaveLength(0);
    expect((await restore(other, b.backup, 'merge')).status).toBe('noop');
  });

  it('replace reconciles the original Undo state and undoing the restore puts the earlier state back', async () => {
    const { e } = await phone(), { e: other } = await phone();
    await e.commit({ id: 'my-water', type: 'coach.log_water', source: 'coach', label: '100 ml', ops: [water('w', 100)] });
    const file = await exportBackup(e);
    await restore(other, file, 'merge');
    await other.undo('my-water', { id: 'my-undo' });
    expect((await restore(other, file, 'merge')).status).toBe('noop');
    expect((await restore(other, file, 'replace', 'bring-back')).status).toBe('saved');
    expect(await savedReceipt(other, 'my-water')).toHaveProperty('did');
    expect((await other.undo('bring-back', { id: 'undo-restore' })).status).toBe('saved');
    expect(other.all('water')).toHaveLength(0);
    expect((await other.storedChange('my-water'))?.action.undoneBy).toBe('my-undo');
    expect((await other.undo('undo-restore')).status).toBe('saved');
    expect((await other.undo('my-water')).status).toBe('saved');
  });

  it('preserves the timestamp and stamp of the latest correction when its value is unchanged', async () => {
    const { e, c } = await phone(), { e: other } = await phone();
    await e.commit({ id: 'first', type: 'log', label: 'water', ops: [water('w', 100)] });
    await restore(other, await exportBackup(e), 'merge');
    c.tick(1000);
    await e.commit({ id: 'older', type: 'correct', label: '200', ops: [{ op: 'update', id: 'w', set: { ml: 200 } }] });
    const older = await exportBackup(e);
    c.tick(1000);
    await e.commit({ id: 'latest', type: 'correct', label: '100', ops: [{ op: 'update', id: 'w', set: { ml: 100 } }] });
    await restore(other, await exportBackup(e), 'merge');
    await restore(other, older, 'merge');
    expect(other.get('w')).toMatchObject({ ml: 100, stamp: 'latest', updatedAt: c.now() });
  });

  it('refuses a checksum-valid broken food, action receipt or export date before writing', async () => {
    const { e } = await phone();
    await e.commit({ type: 'log', label: 'water', ops: [water('w', 100)] });
    const b = await exportBackup(e);
    for (const corrupted of [{ ...b, records: [{ ...b.records[0], kind: 'food', name: 'Apple', nutrients: {} }] },
      { ...b, actions: [{ ...b.actions[0], changes: [null] }] }, { ...b, exportedAt: false }]) {
      const { schema, records, actions } = corrupted;
      const checksum = await sha256(canonicalJson({ schema, records, actions }));
      expect(await parseBackup(JSON.stringify({ ...corrupted, checksum }))).toMatchObject({ ok: false, problem: 'records' });
    }
  });

  it('rejects damaged nested data on write, checksum verification and restore, without partially importing the good rows', async () => {
    const { e } = await phone(), { e: dest } = await phone();
    await runImport(e, report(e, oldData()));
    await e.commit({ type: 'invite', label: 'After my workout', ops: [{ op: 'create', record: {
      id: 'check', kind: 'coachItem', stage: 'accepted', text: 'How did it feel?', checkIn: { after: 'workout' },
    } }] });
    await dest.commit({ type: 'log', label: 'Keep my water', ops: [water('protected', 300)] });
    const good = await exportBackup(e);
    const cases: [string, string, unknown][] = [
      ['old:memory:mem1', 'was', 'formerly'],
      ['old:memory:mem1', 'was', [{ text: 10, at: 1 }]],
      ['old:memory:mem1', 'goal', { metric: 'weight', target: {}, startDate: day }],
      ['old:exercise:custom-1', 'aka', 'neck bridge'],
      ['old:exercise:custom-1', 'aka', [{}]],
      ['check', 'checkIn', { after: 'workout', excludeSessions: {} }],
      ['check', 'checkIn', { after: 'workout', excludeSessions: [1] }],
      ['check', 'checkIn', { after: 'workout', outcome: { at: 1, text: [] } }],
      ['plan', 'rotation', { order: [], pointer: {}, perWeek: 3 }],
    ];
    for (const [id, field, value] of cases) {
      expect(e.get(id)).toBeDefined();
      const write = await e.commit({ type: 'edit', label: field, ops: [{ op: 'update', id, set: { [field]: value } }] });
      expect(write.error?.code).toBe('invalid');
      const records = good.records.map(r => r.id === id ? { ...r, [field]: value } : r);
      const file = { ...good, records, checksum: await sha256(canonicalJson({ schema: good.schema, records, actions: good.actions })) };
      expect(await parseBackup(JSON.stringify(file))).toMatchObject({ ok: false, problem: 'records' });
      for (const mode of ['merge', 'replace'] as const) {
        expect((await restore(dest, file, mode)).error?.code).toBe('invalid');
        expect(dest.allRecords().map(r => r.id)).toEqual(['protected']);
        expect(dest.actions()).toHaveLength(1);
        expect(await dest.snapshots()).toHaveLength(0);
      }
    }
    // Older backups omitted correction history, excluded sessions and custom aliases.
    expect((await parseBackup(JSON.stringify(good))).ok).toBe(true);
    expect((await restore(dest, good, 'merge')).status).toBe('saved');
    // Equal timestamps would skip every put. Direct restore still verifies the entire incoming file.
    const malformed = { ...good, records: good.records.map(r => r.id === 'check' ? { ...r, checkIn: { after: 'workout', excludeSessions: 13 } } : r) };
    const before = await exportBackup(dest);
    expect((await restore(dest, malformed as typeof good, 'merge')).error?.code).toBe('invalid');
    expect((await exportBackup(dest)).checksum).toBe(before.checksum);
  });

  it('retains the true schema on export and refuses to rotate read-only snapshots', async () => {
    const { e, idb, name } = await phone();
    await e.snapshot('saved by newer app'); const b = await exportBackup(e);
    await e.setMeta('schema', 99); e.close();
    const older = await Engine.open({ idb, name }); opened.push(older);
    expect((await exportBackup(older)).schema).toBe(99);
    for (let i = 0; i < 4; i++) {
      expect((await restore(older, b, 'merge')).status).toBe('failed');
      expect((await runImport(older, report(older, { memory: [note('a')] }, device))).status).toBe('failed');
    }
    expect((await older.snapshots()).map(s => s.reason)).toEqual(['saved by newer app']);
  });

  it('detects an upgrade after opening and preserves the existing recovery copy', async () => {
    const { e } = await phone();
    const before = await e.snapshot('before the upgrade');
    await e.setMeta('schema', 99);
    const attempt = await runImport(e, report(e, { memory: [note('new')] }, device));
    expect(attempt.error?.code).toBe('readOnly');
    expect((await e.snapshots()).map(s => s.id)).toEqual([before.id]);
  });

  it('retains a storage persistence refusal across repeated imports', async () => {
    const { keepWhenUseful } = await import('../../src/engine/storage');
    const { e } = await phone();
    await e.commit({ type: 'log', label: 'water', ops: [water('w', 100)] });
    let requests = 0;
    const nav = { storage: { persisted: async () => false, persist: async () => { requests++; return false; } } } as unknown as Navigator;
    expect(await keepWhenUseful(e, nav)).toBe(false); expect(await keepWhenUseful(e, nav)).toBe(false);
    expect(requests).toBe(1);
  });

  it('waits for actual database deletion when an unmanaged tab is blocking it', async () => {
    const { e, idb, name } = await phone(); e.close();
    const connection = await new Promise<IDBDatabase>((resolve) => { const r = idb.open(name); r.onsuccess = () => resolve(r.result); });
    let closed = false, finish!: () => void;
    const blocked = new Promise<void>(resolve => { finish = resolve; });
    const deleting = deleteEverything(idb, undefined, name, finish).then(() => { closed = true; });
    await blocked;
    expect(closed).toBe(false); expect(connection.objectStoreNames.contains('records')).toBe(true);
    connection.close(); await deleting;
    expect((await idb.databases()).some(db => db.name === name)).toBe(false);
  });
});
