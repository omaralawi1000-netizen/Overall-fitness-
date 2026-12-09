import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { backupName, exportBackup, parseBackup, previewRestore, restore } from '../../src/engine/backup';
import type { Engine } from '../../src/engine/engine';
import { dryRun, mapOld, readOldBackup, readOldLocal, runImport } from '../../src/engine/importOld';
import { setsOf } from '../../src/engine/workout';
import { MIGRATIONS, migrateRecord } from '../../src/engine/migrations';
import { buildOn, isStale } from '../../src/engine/derived';
import type { NewRecord } from '../../src/engine/plan';
import { canonicalJson, sha256 } from '../../src/engine/util';
import type { BackupFile } from '../../src/engine/backup';
import { diskFull, fresh, water, TZ } from './helpers';
import { oldBackupText, oldData } from './fixtures/oldBackup';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng(o: Parameters<typeof fresh>[0] = {}) { const f = await fresh(o); open.push(f.e); return f; }

/** A file from a newer build of the same schema: it holds a kind this build doesn't know (native core E8c, 9 Dec). */
async function withPhoto(b: BackupFile, change: (r: Record<string, unknown>) => Record<string, unknown> = (r) => r): Promise<BackupFile> {
  const w = b.records.find((r) => r.kind === 'water')!;
  const { ml: _ml, ...common } = w as unknown as Record<string, unknown>;
  const photo = change({ ...common, id: 'p1', kind: 'photo', uri: 'content://photos/1', caption: 'Leg day' });
  const records = [...b.records, photo] as unknown as BackupFile['records'];
  return { ...b, records, checksum: await sha256(canonicalJson({ schema: b.schema, records, actions: b.actions })) };
}

describe('a kind this build does not know (an additive change, then the way back)', () => {
  it('its own newest file still comes back: the unknown kind is carried through untouched, file to phone to file', async () => {
    const { e: a } = await eng();
    await a.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const file = await withPhoto(await exportBackup(a));
    const p = await parseBackup(JSON.stringify(file));
    expect(p.ok).toBe(true);
    const { e } = await eng();
    expect((await restore(e, (p as { backup: BackupFile }).backup, 'replace')).status).toBe('saved');
    expect(e.get('p1')).toMatchObject({ kind: 'photo', uri: 'content://photos/1', caption: 'Leg day' });
    // the file this build makes itself, holding that record, is restored by this same build
    const again = await parseBackup(JSON.stringify(await exportBackup(e)));
    expect(again.ok).toBe(true);
    const { e: b } = await eng();
    expect((await restore(b, (again as { backup: BackupFile }).backup, 'replace')).status).toBe('saved');
    expect(b.get('p1')).toMatchObject({ kind: 'photo', uri: 'content://photos/1', caption: 'Leg day' });
    expect(previewRestore(b, (again as { backup: BackupFile }).backup).summary).toBe('1 water');
  });

  it('a broken record of an unknown kind is still refused, and nothing is touched', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const b = await exportBackup(e);
    for (const change of [(r: Record<string, unknown>) => ({ ...r, tz: '' }), (r: Record<string, unknown>) => ({ ...r, rev: 'one' }),
      (r: Record<string, unknown>) => ({ ...r, kind: '' }), (r: Record<string, unknown>) => ({ ...r, kind: 7 }), (r: Record<string, unknown>) => ({ ...r, note: null })]) {
      expect(await parseBackup(JSON.stringify(await withPhoto(b, change)))).toMatchObject({ ok: false, problem: 'records' });
    }
  });

  it('replace with a file that lacks it deletes it softly, and one Undo brings it back', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const plain = await exportBackup(e);
    expect((await restore(e, await withPhoto(plain), 'replace', 'r1')).status).toBe('saved');
    expect((await restore(e, plain, 'replace', 'r2')).status).toBe('saved');
    expect(e.get('p1')?.deleted).toBeTruthy();
    expect((await e.undo('r2')).status).toBe('saved');
    expect(e.get('p1')?.deleted).toBeUndefined();
  });

  it('this build still never creates a record of a kind it does not know', async () => {
    const { e } = await eng();
    const r = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'p2', kind: 'photo' } as unknown as NewRecord }] });
    expect(r.status).toBe('failed');
    expect(e.get('p2')).toBeUndefined();
  });
});

describe('backup and restore', () => {
  it('a backup is one moment: a save landing while it is made is either all in it or not at all (found by Codex, 3 Dec)', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const [b] = await Promise.all([exportBackup(e), e.commit({ type: 'x', label: 'x', ops: [water('w2', 500)] })]);
    const touched = new Set(b.actions.flatMap((a) => a.changes.map((c) => c.id)));
    expect(new Set(b.records.map((r) => r.id))).toEqual(touched);
  });

  it('restore and import on data from a newer Aven 2 write nothing, not even a last-known-good copy (found by Codex, 3 Dec)', async () => {
    const { e, idb, name, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const file = await exportBackup(e);
    for (let i = 0; i < 3; i++) await e.snapshot(`s${i}`);
    await e.setMeta('schema', 99);
    const old = (await eng({ idb, name, c })).e;
    expect(old.readOnly).toBe(true);
    expect((await restore(old, file, 'replace')).error!.code).toBe('readOnly');
    const report = await dryRun(old, mapOld(oldData(), { now: c.now(), tz: TZ }));
    expect((await runImport(old, report)).error!.code).toBe('readOnly');
    expect((await old.snapshots()).map((x) => x.reason)).toEqual(['s2', 's1', 's0']);
  });

  it('exports a versioned file with a checksum, and reads it back', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250), water('w2', 500)] });
    const b = await exportBackup(e);
    expect(b).toMatchObject({ app: 'a2-backup', format: 1, schema: 1, counts: { water: 2 } });
    expect(b.checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(backupName(new Date('2026-11-02T10:00:00Z'))).toBe('aven2-backup-2026-11-02.json');
    const p = await parseBackup(JSON.stringify(b));
    expect(p.ok).toBe(true);
  });

  it('a damaged, cut-off, edited, wrong or newer file is refused before anything is touched', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const text = JSON.stringify(await exportBackup(e));
    expect(await parseBackup(text.slice(0, text.length / 2))).toMatchObject({ ok: false, problem: 'notJson' });
    expect(await parseBackup(text.replace('"ml":250', '"ml":999'))).toMatchObject({ ok: false, problem: 'checksum' });
    expect(await parseBackup('{"hello":1}')).toMatchObject({ ok: false, problem: 'notBackup' });
    expect(await parseBackup(oldBackupText())).toMatchObject({ ok: false, problem: 'oldAven' });
    const newer = JSON.parse(text); newer.schema = 99;
    expect(await parseBackup(JSON.stringify(newer))).toMatchObject({ ok: false, problem: 'newer' });
    expect(e.all('water')).toHaveLength(1);
  });

  it('restore shows a preview first, then merge keeps newer phone edits and phone deletes', async () => {
    const { e, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 1), water('b', 2), water('c', 3)] });
    const file = await exportBackup(e);
    c.tick(1000);
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'a', set: { ml: 10 } }, { op: 'delete', id: 'b' }, { op: 'delete', id: 'c' }] });
    await e.commit({ type: 'x', label: 'x', ops: [water('d', 4)] });
    const p = previewRestore(e, file);
    expect(p).toMatchObject({ summary: '3 waters', newHere: 0, newerOnPhone: 1, deletedOnPhone: 2, onlyOnPhone: 1 });
    const r = await restore(e, file, 'merge');
    expect(r.status).toBe('noop'); // nothing in the file is newer than the phone
    expect(e.all('water').map((w) => [w.id, w.ml]).sort()).toEqual([['a', 10], ['d', 4]]);
  });

  it('replace makes the phone match the file, as one action with Undo, after a last-known-good copy', async () => {
    const { e, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 1), water('b', 2)] });
    const file = await exportBackup(e);
    c.tick(1000);
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'a', set: { ml: 10 } }, { op: 'delete', id: 'b' }, water('d', 4)] });
    const r = await restore(e, file, 'replace');
    expect(r.status).toBe('saved');
    expect(e.all('water').map((w) => [w.id, w.ml]).sort()).toEqual([['a', 1], ['b', 2]]);
    expect((await e.snapshots())[0].reason).toMatch(/before restoring/);
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(e.all('water').map((w) => [w.id, w.ml]).sort()).toEqual([['a', 10], ['d', 4]]);
  });

  it('restoring into an empty phone brings everything back, the same', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 1)] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'a' }, water('b', 2)] });
    const file = (await parseBackup(JSON.stringify(await exportBackup(e)))) as { ok: true; backup: Awaited<ReturnType<typeof exportBackup>> };
    const other = (await eng()).e;
    expect((await restore(other, file.backup, 'merge')).status).toBe('saved');
    expect(other.all('water').map((w) => w.id)).toEqual(['b']);
    expect(other.all('water', true)).toHaveLength(2);
  });

  it('replace also removes a record another tab added that this tab has not heard about yet', async () => {
    const { e, idb, name, c } = await eng();
    const file = await exportBackup(e); // an empty phone
    (e as unknown as { channel: BroadcastChannel }).channel.onmessage = null; // this tab never hears about the other
    const tab2 = (await eng({ idb, name, c })).e;
    await tab2.commit({ type: 'x', label: 'x', ops: [water('late', 1)] });
    expect(e.get('late')).toBeUndefined();
    expect((await restore(e, file, 'replace')).status).toBe('saved');
    await e.reload();
    expect(e.all('water')).toHaveLength(0);
  });

  it('a restored summary never looks fresh against a fact whose revision only matches by chance', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w', set: { ml: 2 } }] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'sum', kind: 'coachItem', stage: 'observation', text: '2 ml', ...buildOn((k) => e.get(k), ['w']) } as NewRecord }] });
    for (const ml of [3, 4, 5]) await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w', set: { ml } }] });
    const file = await exportBackup(e); // w is at revision 5 with 5 ml; the summary saw revision 2 (2 ml)
    const other = (await eng()).e;
    await other.commit({ type: 'x', label: 'x', ops: [water('w', 9)] }); // revision 1 here
    expect((await restore(other, file, 'replace')).status).toBe('saved');
    expect(other.get<'water'>('w')!.ml).toBe(5);
    expect(isStale(other.get('sum')!, (k) => other.get(k))).toBe(true);
  });

  it('two phones that edited the same fact: a merged summary from the other phone is stale, even with equal revisions', async () => {
    const a = (await eng()).e, b = (await eng()).e;
    for (const e of [a, b]) await e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    await a.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w', set: { ml: 2 } }] }); // revision 2 here: 2 ml
    await a.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'sum', kind: 'coachItem', stage: 'observation', text: '2 ml', ...buildOn((k) => a.get(k), ['w']) } as NewRecord }] });
    const file = await exportBackup(a);
    await b.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w', set: { ml: 7 } }] }); // revision 2 there too: 7 ml, and newer
    expect(b.get('w')!.rev).toBe(a.get('w')!.rev);
    expect((await restore(b, file, 'merge')).status).toBe('saved');
    expect(b.get<'water'>('w')!.ml).toBe(7); // the newer phone value stays
    expect(isStale(b.get('sum')!, (k) => b.get(k))).toBe(true);
  });

  it('a restore that fails half-way leaves the phone exactly as it was', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('keep', 7)] });
    const good = await exportBackup((await eng()).e);
    const file = { ...good, records: [...(await (async () => { const f = await eng(); await f.e.commit({ type: 'x', label: 'x', ops: [water('n1', 1)] }); return f.e.allRecords(); })()),
      { id: 'evil', kind: 'water', v: 1, at: 1, tz: TZ, source: 'tap', createdAt: 1, updatedAt: 1, rev: 1, ml: Number.NaN }] } as typeof good;
    const r = await restore(e, file, 'replace');
    expect(r.status).toBe('failed');
    await e.reload();
    expect(e.all('water').map((w) => w.id)).toEqual(['keep']);
  });
});

describe('backup and restore: property tests', () => {
  const step = fc.record({ id: fc.constantFrom('a', 'b', 'c', 'd'), ml: fc.integer({ min: 1, max: 3000 }), del: fc.boolean() });
  async function play(e: Engine, steps: { id: string; ml: number; del: boolean }[]) {
    for (const s of steps) {
      const has = e.get(s.id);
      const op = !has ? water(s.id, s.ml) : s.del ? { op: 'delete' as const, id: s.id, ifExists: true } : { op: 'update' as const, id: s.id, set: { ml: s.ml } };
      await e.commit({ type: 'x', label: 'x', ops: [op] });
    }
  }
  const live = (e: Engine) => e.all('water').map((w) => [w.id, w.ml]).sort();

  it('export → read → replace on another phone gives the same live data, for any history', async () => {
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), fc.array(step, { maxLength: 6 }), async (mine, theirs) => {
      const a = (await eng()).e, b = (await eng()).e;
      await play(a, mine); await play(b, theirs);
      const p = await parseBackup(JSON.stringify(await exportBackup(a)));
      if (!p.ok) throw new Error(p.problem);
      const r = await restore(b, p.backup, 'replace');
      expect(['saved', 'noop']).toContain(r.status);
      expect(live(b)).toEqual(live(a));
    }), { numRuns: 25 });
  });

  it('restoring the same file twice (merge) changes nothing the second time', async () => {
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), fc.array(step, { maxLength: 6 }), async (mine, theirs) => {
      const a = (await eng()).e, b = (await eng()).e;
      await play(a, mine); await play(b, theirs);
      const file = await exportBackup(a);
      await restore(b, file, 'merge');
      const after1 = await b.allRecords();
      expect((await restore(b, file, 'merge')).status).toBe('noop');
      expect(await b.allRecords()).toEqual(after1);
    }), { numRuns: 25 });
  });

  it('changing any number in a saved record makes the checksum refuse the file', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 250), water('b', 500)] });
    const file = await exportBackup(e);
    await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: file.records.length - 1 }), fc.integer({ min: 1, max: 10_000 }), async (i, delta) => {
      const bad = structuredClone(file);
      (bad.records[i] as unknown as { ml: number }).ml += delta;
      expect(await parseBackup(JSON.stringify(bad))).toMatchObject({ ok: false, problem: 'checksum' });
    }), { numRuns: 30 });
  });
});

describe('migrations', () => {
  it('run in order, and running them twice gives the same record', () => {
    const list = [{ from: 1, to: 2, migrate: (r: Record<string, unknown>) => ({ ...r, ml: (r.ml as number) * 1 }) }, { from: 2, to: 3, migrate: (r: Record<string, unknown>) => ({ ...r, unit: 'ml' }) }];
    const r = { id: 'w', v: 1, ml: 250 };
    const once = migrateRecord(r, 1, list);
    expect(once).toEqual({ id: 'w', v: 3, ml: 250, unit: 'ml' });
    expect(migrateRecord(once, 1, list)).toEqual(once);
    expect(migrateRecord(r, 1, list)).toEqual(once);
    expect(MIGRATIONS).toEqual([]); // schema 1: nothing to migrate yet
  });
});

describe('import from old Aven', () => {
  const now = Date.parse('2026-11-02T12:00:00+01:00');

  it('reads the backup file and the one-tap copy, and refuses the wrong files', () => {
    const r = readOldBackup(oldBackupText());
    expect(r).toMatchObject({ ok: true, photos: 1, chat: 1 });
    expect(readOldBackup('{"app":"a2-backup"}')).toMatchObject({ ok: false });
    expect(readOldBackup(oldBackupText().slice(0, 300))).toMatchObject({ ok: false });
    expect(readOldBackup(JSON.stringify({ app: 'aven', v: 7, data: {} }))).toMatchObject({ ok: false });
    const reads: string[] = [];
    const ls = { getItem: (k: string) => { reads.push(k); return k === 'aven.v1' ? JSON.stringify(oldData()) : null; } };
    expect(readOldLocal(ls)!.sessions).toHaveLength(1);
    expect(reads).toEqual(['aven.v1', 'aven.v1.active']); // read only, and only its own keys
  });

  it('maps workouts with planned vs done, food, body, sport, health, memory, plan and settings', async () => {
    const m = mapOld(oldData(), { now, tz: TZ, photos: 1, chat: 1 });
    const byId = new Map(m.records.map((r) => [r.id, r]));
    expect(byId.get('old:session:ses1')).toMatchObject({ kind: 'session', state: 'finished', day: '2026-10-30', routineId: 'old:routine:r1', source: 'import' });
    expect(byId.get('old:set:ses1:s2')).toMatchObject({ planned: { repMin: 6, repMax: 8, kg: 80 }, done: { kg: 80, reps: 6 } });
    expect(byId.get('old:set:ses1:s3')).toMatchObject({ planned: { kg: 80 } });
    expect((byId.get('old:set:ses1:s3') as { done?: unknown }).done).toBeUndefined(); // unticked is never "done"
    expect(byId.get('old:slot:ses1:x2')).toMatchObject({ exerciseId: 'old:exercise:custom-1' });
    expect(byId.get('old:food:e2')).toMatchObject({ day: '2026-10-30', estimated: true, portion: { amount: 1, unit: 'portion', label: '1 medium' }, grams: 118, nutrients: { kcal: 105 } });
    expect((byId.get('old:food:e2') as { nutrients: Record<string, number> }).nutrients.protein).toBeUndefined(); // unknown stays unknown
    expect(byId.get('old:food:e3')).toMatchObject({ dataSource: 'quick' });
    expect(byId.get('old:activity:a1')).toMatchObject({ type: 'wrestling', rounds: 6, intensity: 3 });
    expect(byId.get('old:activity:a2')).toMatchObject({ type: 'other', name: 'stairs' });
    expect(byId.get('health:2026-10-30')).toMatchObject({ steps: 9120, restHr: 52, sleepMin: 410 });
    expect((byId.get('health:2026-10-31') as { steps?: number }).steps).toBeUndefined(); // a missing watch number is missing
    expect(byId.get('old:memory:mem1')).toMatchObject({ topic: 'health', validUntil: '2026-10-31', exerciseIds: ['bench-press'], origin: 'said' });
    expect(byId.get('old:memory:mem2')).toMatchObject({ topic: 'goal', goal: { metric: 'weight', target: 80 } });
    expect(byId.get('plan')).toMatchObject({ weekly: { 1: 'old:routine:r1' }, activities: { 2: ['wrestling'] } });
    expect(byId.get('settings')).toMatchObject({ language: 'da', dayStartHour: 4, restDefaultSec: 150, targets: { kcal: 2600, protein: 170, waterMl: 2500 } });
    const why = Object.fromEntries(m.skipped.map((s) => [s.what, s.count]));
    expect(why).toMatchObject({ 'workout still running in old Aven': 1, 'progress photos': 1, 'Coach chat messages': 1, 'damaged food': 1, 'remembered dictation choices': 1,
      'damaged own foods': 1, 'damaged saved meals': 1 });
    expect(why['custom foods']).toBeUndefined();
    expect(why.recipes).toBeUndefined();
  });

  it('brings over own foods, recipes and saved meals, and points logged foods at them', () => {
    const m = mapOld(oldData(), { now, tz: TZ });
    const byId = new Map(m.records.map((r) => [r.id, r]));
    expect(byId.get('old:foodItem:my-skyr')).toMatchObject({ kind: 'foodItem', type: 'own', name: 'Proteinskyr', brand: 'Arla', barcode: '5701234567890', basis: 'g',
      per100: { kcal: 60, protein: 10.5 }, portions: [{ label: '1 cup', amount: 200 }], words: ['Protein skyr', 'pro skyr'] });
    expect(byId.has('old:foodItem:recipe:rc1')).toBe(true);
    expect(byId.has('old:foodItem:no-numbers')).toBe(false); // no calories: left out, not guessed
    expect(byId.get('old:foodItem:recipe:rc1')).toMatchObject({ type: 'recipe', name: 'Chili', servings: 4, cookedGrams: 1600,
      parts: [{ name: 'Oksekød, hakket', grams: 500, dataSource: 'reference', nutrients: { kcal: 1000, protein: 100, fat: 65 } }, { name: 'Hakkede tomater', grams: 800, dataSource: 'off', nutrients: { kcal: 176 } }] });
    const meal = byId.get('old:foodItem:meal:m1') as { parts: { foodRef?: string; nutrients: object; portion: object }[] };
    expect(meal).toMatchObject({ type: 'meal', name: 'Morgenmad' });
    expect(meal.parts[0]).toMatchObject({ foodRef: 'old:foodItem:my-skyr', portion: { amount: 1, unit: 'portion', label: '1 cup' }, grams: 200, nutrients: { kcal: 120, protein: 21 } });
    expect(meal.parts[1]).toMatchObject({ dataSource: 'quick', nutrients: { kcal: 150 } });
    expect(byId.get('old:food:e4')).toMatchObject({ foodRef: 'old:foodItem:recipe:rc1' });
    expect(byId.get('old:food:e1')).toMatchObject({ foodRef: 'old:ref:skyr' });
  });

  it('dry run first, then one action; importing again never duplicates; one Undo takes it all back', async () => {
    const { e } = await eng();
    const m = mapOld(oldData(), { now, tz: TZ });
    const report = await dryRun(e, m);
    expect(report.toAdd).toBe(m.records.length);
    expect(report.summary).toMatch(/^1 workout, 4 sets, 4 foods, 1 water/);
    expect(e.allRecords()).toHaveLength(0); // the dry run wrote nothing
    const r = await runImport(e, report);
    expect(r.status).toBe('saved');
    const s = e.get<'session'>('old:session:ses1')!;
    expect(setsOf(e.allRecords(), s.id).map((x) => x.sets.length)).toEqual([3, 1]);

    const again = await dryRun(e, mapOld(oldData(), { now: now + 1000, tz: TZ }));
    expect(again).toMatchObject({ toAdd: 0, already: m.records.length });
    expect((await runImport(e, again)).status).toBe('noop');

    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:water:w1' }] });
    expect((await dryRun(e, mapOld(oldData(), { now, tz: TZ }))).deletedHere).toBe(1); // deleted here stays deleted

    const u = await e.undo(r.action!.id, { skipConflicts: true });
    expect(u.status).toBe('saved');
    expect(e.allRecords().filter((x) => !x.deleted)).toHaveLength(0);
  });

  it('a later backup that gives the same watch activities new ids never doubles them (Omar\'s 2 Nov and 3 Dec files, 3 Dec)', async () => {
    const { e } = await eng();
    await runImport(e, await dryRun(e, mapOld(oldData(), { now, tz: TZ })));
    const later = oldData();
    // old Aven re-synced the watch after a reset: the watch's activity under a new id, now with its Health Connect id (the
    // first file had none, like the records brought in before 3 Dec); the hand-logged one keeps its id, as in Omar's files;
    // plus one that is really new
    later.activities = [...later.activities.map((a) => (a.source === 'watch' ? { ...a, id: `${a.id}-resynced`, hcId: `hc-${a.id}` } : a)),
      { id: 'a3', date: '2026-10-30', kind: 'walk', durationSec: 1800, at: Date.parse('2026-10-30T08:00:00+01:00'), source: 'watch', hcId: 'hc-a3' }] as typeof later.activities;
    const report = await dryRun(e, mapOld(later, { now, tz: TZ }), { revive: true });
    expect(report.toAdd).toBe(1);
    expect(report.found.activity).toBe(3);
    expect((await runImport(e, report)).status).toBe('saved');
    expect(e.all('activity').map((a) => a.id).sort()).toEqual(['old:activity:a1', 'old:activity:a2', 'old:activity:a3']);

    // one the person deleted stays deleted, whatever id the next file gives it; the write itself brings in only what is new
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:activity:a2' }] });
    later.activities[1].id = 'a2-again';
    later.activities.push({ id: 'a5', date: '2026-10-31', kind: 'run', durationSec: 1200, at: Date.parse('2026-10-31T07:00:00+01:00'), source: 'watch', hcId: 'hc-a5' } as (typeof later.activities)[number]);
    const third = await dryRun(e, mapOld(later, { now, tz: TZ }), { revive: true });
    expect(third).toMatchObject({ toAdd: 1, deletedHere: 1 });
    const r3 = await runImport(e, third);
    expect(r3.action!.changes.map((c) => c.id)).toEqual(['old:activity:a5']);
    expect(e.get<'activity'>('old:activity:a2')?.deleted).toBeTruthy();
    expect(e.all('activity').map((a) => a.id).sort()).toEqual(['old:activity:a1', 'old:activity:a3', 'old:activity:a5']);
  });

  it('matching a re-synced activity never merges two different ones, never doubles one, and holds across previews (Codex, 3 Dec)', async () => {
    const at = Date.parse('2026-10-29T12:00:00+01:00');
    const stairs = { id: 'a2', date: '2026-10-29', kind: 'stairs', durationSec: 600, at, source: 'watch', hcId: 'hc-2' };
    const file = (...acts: Record<string, unknown>[]) => { const d = oldData(); d.activities = acts as typeof d.activities; return d; };
    const ids = (e: Engine) => e.all('activity').map((a) => a.id).sort();

    // two different activities at the same moment (both 'other') both come in
    const one = (await eng()).e;
    await runImport(one, await dryRun(one, mapOld(file(stairs), { now, tz: TZ })));
    const boxing = { id: 'a4', date: '2026-10-29', kind: 'boxing', durationSec: 1800, at, source: 'watch' };
    const both = await dryRun(one, mapOld(file(stairs, boxing), { now, tz: TZ }), { revive: true });
    expect(both.toAdd).toBe(1);
    await runImport(one, both);
    expect(ids(one)).toEqual(['old:activity:a2', 'old:activity:a4']);

    // the same activity twice in one file comes in once, in either order, also when one of its ids is already here
    const two = (await eng()).e;
    const twin = { ...stairs, id: 'a2-twin' };
    await runImport(two, await dryRun(two, mapOld(file(twin, stairs), { now, tz: TZ })));
    expect(two.all('activity')).toHaveLength(1);
    for (const order of [[stairs, twin], [twin, stairs]]) {
      const again = await dryRun(two, mapOld(file(...order), { now, tz: TZ }), { revive: true });
      expect(again.toAdd).toBe(0);
    }

    // two files previewed before either is written: the second still lands on the first's activities
    const three = (await eng()).e;
    const first = await dryRun(three, mapOld(file(stairs), { now, tz: TZ }));
    const second = await dryRun(three, mapOld(file({ ...stairs, id: 'a2-resynced' }), { now, tz: TZ }));
    await runImport(three, first);
    await runImport(three, second);
    expect(ids(three)).toEqual(['old:activity:a2']);

    // Health Connect's id holds when old Aven moved the start, and an Undo is not reversed by the automatic import
    const four = (await eng()).e;
    const r = await runImport(four, await dryRun(four, mapOld(file(stairs), { now, tz: TZ })));
    const moved = file({ ...stairs, id: 'a2-resynced', at: at + 60_000 });
    expect(await dryRun(four, mapOld(moved, { now, tz: TZ }))).toMatchObject({ toAdd: 0, already: expect.any(Number) });
    await four.undo(r.action!.id, { skipConflicts: true });
    const auto = await dryRun(four, mapOld(moved, { now, tz: TZ }));
    expect(auto).toMatchObject({ toAdd: 0, deletedHere: expect.any(Number) });
    expect((await runImport(four, auto)).status).toBe('noop');
    expect(four.all('activity')).toHaveLength(0);
    // brought back by hand, it comes back under its first id and keeps the time it was first created
    const born = four.get<'activity'>('old:activity:a2')!.createdAt;
    const back = await runImport(four, await dryRun(four, mapOld(moved, { now, tz: TZ }), { revive: true }));
    expect(four.all('activity').map((a) => a.id)).toEqual(['old:activity:a2']);
    await four.undo(back.action!.id, { skipConflicts: true });
    expect(four.get<'activity'>('old:activity:a2')!.createdAt).toBe(born);
  });

  it('Health Connect ids decide, the order of the file never does, and the write sees the database as it is (Codex, 3 Dec, second round)', async () => {
    const at = Date.parse('2026-10-29T12:00:00+01:00');
    const run = { date: '2026-10-29', kind: 'run', durationSec: 1800, at, source: 'watch' };
    const file = (...acts: Record<string, unknown>[]) => { const d = oldData(); d.activities = acts as typeof d.activities; return d; };
    const acts = (e: Engine) => e.all('activity').map((a) => `${a.id.slice('old:activity:'.length)}${a.hcId ? `/${a.hcId}` : ''}`).sort();

    // two runs alike in every way but their Health Connect ids are two runs, in one file and across files after an Undo
    const one = (await eng()).e;
    await runImport(one, await dryRun(one, mapOld(file({ ...run, id: 'r1', hcId: 'H1' }, { ...run, id: 'r2', hcId: 'H2' }), { now, tz: TZ })));
    expect(acts(one)).toEqual(['r1/H1', 'r2/H2']);
    const two = (await eng()).e;
    const first = await runImport(two, await dryRun(two, mapOld(file({ ...run, id: 'r1', hcId: 'H1' }), { now, tz: TZ })));
    await two.undo(first.action!.id, { skipConflicts: true });
    await runImport(two, await dryRun(two, mapOld(file({ ...run, id: 'r2', hcId: 'H2' }), { now, tz: TZ }), { revive: true }));
    expect(acts(two)).toEqual(['r2/H2']);

    // the same start written two ways (an explicit startAt) is two activities
    const three = (await eng()).e;
    await runImport(three, await dryRun(three, mapOld(file({ ...run, id: 'r1', startAt: at }, { ...run, id: 'r2', startAt: at - 60_000 }), { now, tz: TZ })));
    expect(three.all('activity')).toHaveLength(2);

    // a deleted activity stays deleted when the next file has another one at its old time and itself moved
    const four = (await eng()).e;
    await runImport(four, await dryRun(four, mapOld(file({ ...run, id: 'r1', hcId: 'H1' }), { now, tz: TZ })));
    await four.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:activity:r1' }] });
    await runImport(four, await dryRun(four, mapOld(file({ ...run, id: 'r2', hcId: 'H2' }, { ...run, id: 'r1-new', hcId: 'H1', at: at + 60_000 }), { now, tz: TZ }), { revive: true }));
    expect(acts(four)).toEqual(['r2/H2']);
    expect(four.get<'activity'>('old:activity:r1')?.deleted).toBeTruthy();

    // the same rows in any order: the same count, and the preview says what the write then does
    const rows = [{ ...run, id: 'x1', hcId: 'H' }, { ...run, id: 'x2', at: at + 60_000 }, { ...run, id: 'x3', hcId: 'H', at: at + 60_000 }];
    for (const order of [rows, [...rows].reverse(), [rows[2], rows[0], rows[1]]]) {
      const e = (await eng()).e;
      await e.commit({ type: 'x', label: 'x', ops: [{ op: 'put', record: mapOld(file(rows[2]), { now, tz: TZ }).records.find((r) => r.kind === 'activity')!, when: 'absent' }] });
      const pre = await dryRun(e, mapOld(file(...order), { now, tz: TZ }), { revive: true });
      expect(pre.found.activity).toBe(2);
      const w = await runImport(e, pre);
      expect(w.action?.changes.filter((c) => c.id.startsWith('old:activity:')).length ?? 0).toBe(1);
      expect(acts(e)).toEqual(['x2', 'x3/H']);
    }

    // two imports of the same activity under two ids, written at the same moment: one copy
    const five = (await eng()).e;
    const [p1, p2] = [await dryRun(five, mapOld(file({ ...run, id: 'r1', hcId: 'H1' }), { now, tz: TZ })), await dryRun(five, mapOld(file({ ...run, id: 'r1b', hcId: 'H1' }), { now, tz: TZ }))];
    await Promise.all([runImport(five, p1), runImport(five, p2)]);
    expect(five.all('activity')).toHaveLength(1);

    // an activity brought in before Health Connect ids were kept, changed after the preview: the write sees the change
    const six = (await eng()).e;
    const legacy = mapOld(file({ ...run, id: 'old1' }), { now, tz: TZ }).records.find((r) => r.kind === 'activity')!;
    await six.commit({ type: 'x', label: 'x', ops: [{ op: 'put', record: legacy, when: 'absent' }] });
    const later = await dryRun(six, mapOld(file({ ...run, id: 'new1', hcId: 'H1' }, { ...run, id: 'new2', hcId: 'H2', at: at + 3_600_000 }), { now, tz: TZ }), { revive: true });
    expect(later.toAdd).toBeGreaterThanOrEqual(1);
    await six.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'old:activity:old1', set: { at: at - 60_000 } }] });
    await runImport(six, later);
    expect(acts(six)).toEqual(['new1/H1', 'new2/H2', 'old1']);
  });

  it('every copy of an activity counts, deleted stays deleted, and a stale preview is asked again (Codex, 3 Dec, third round)', async () => {
    const at = Date.parse('2026-10-29T12:00:00+01:00');
    const run = { date: '2026-10-29', kind: 'run', durationSec: 1800, at, source: 'watch' };
    const file = (...acts: Record<string, unknown>[]) => ({ activities: acts }); // only activities, so the counts are theirs
    const as = (...acts: Record<string, unknown>[]) => mapOld(file(...acts), { now, tz: TZ }).records.filter((r) => r.kind === 'activity');
    const put = (e: Engine, ...acts: Record<string, unknown>[]) => e.commit({ type: 'x', label: 'x', ops: as(...acts).map((record) => ({ op: 'put', record, when: 'absent' })) });
    const del = (e: Engine, ...ids: string[]) => e.commit({ type: 'x', label: 'x', ops: ids.map((id) => ({ op: 'delete', id: `old:activity:${id}` })) });
    const live = (e: Engine) => e.all('activity').map((a) => `${a.id.slice('old:activity:'.length)}${a.hcId ? `/${a.hcId}` : ''}`).sort();

    // two copies of one activity: the one like a deleted record keeps it out, whichever copy sorts first
    const one = (await eng()).e;
    await put(one, { ...run, id: 'legacy' });
    await del(one, 'legacy');
    const both = await dryRun(one, mapOld(file({ ...run, id: 'a', hcId: 'H1', at: at + 60_000 }, { ...run, id: 'z', hcId: 'H1' }), { now, tz: TZ }));
    expect(both).toMatchObject({ toAdd: 0, deletedHere: 1 });
    expect((await runImport(one, both)).status).toBe('noop');
    expect(live(one)).toEqual([]);

    // every copy's id here belongs to its activity, so no other activity can take one of them by its key
    const two = (await eng()).e;
    await put(two, { ...run, id: 'k0' }, { ...run, id: 'k1', at: at + 60_000 });
    await runImport(two, await dryRun(two, mapOld(file({ ...run, id: 'k0', hcId: 'H1' }, { ...run, id: 'k1', hcId: 'H1', at: at + 60_000 }, { ...run, id: 'n2', hcId: 'H2', at: at + 60_000 }), { now, tz: TZ }), { revive: true }));
    expect(live(two)).toEqual(['k0', 'k1', 'n2/H2']);

    // the same Health Connect id deleted twice here (two databases merged): a third copy stays out too
    const three = (await eng()).e;
    await put(three, { ...run, id: 'd1', hcId: 'H1' });
    await put(three, { ...run, id: 'd2', hcId: 'H1', at: at + 60_000 });
    await del(three, 'd1', 'd2');
    const third = await dryRun(three, mapOld(file({ ...run, id: 'd3', hcId: 'H1', at: at + 120_000 }), { now, tz: TZ }));
    expect(third.toAdd).toBe(0);
    expect((await runImport(three, third)).status).toBe('noop');
    expect(live(three)).toEqual([]);

    // twins in the file and one of them here from before Health Connect ids were kept: two activities, not three
    const four = (await eng()).e;
    await put(four, { ...run, id: 'old' });
    const twins = await dryRun(four, mapOld(file({ ...run, id: 't2', hcId: 'H2' }, { ...run, id: 't1', hcId: 'H1' }), { now, tz: TZ }));
    expect(twins.toAdd).toBe(1);
    await runImport(four, twins);
    expect(four.all('activity')).toHaveLength(2);

    // a preview with nothing to add, then the record it matched changes: the write asks again and brings it in
    const five = (await eng()).e;
    await put(five, { ...run, id: 'old' });
    const stale = await dryRun(five, mapOld(file({ ...run, id: 'new', hcId: 'H1' }), { now, tz: TZ }));
    expect(stale.toAdd).toBe(0);
    await five.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'old:activity:old', set: { at: at - 60_000 } }] });
    expect((await runImport(five, stale)).status).toBe('saved');
    expect(live(five)).toEqual(['new/H1', 'old']);

    // one id twice in a file (hand-edited): the first is kept and reported, and the preview counts what the write does
    for (const order of [[{ ...run, id: 'same', hcId: 'H1' }, { ...run, id: 'same', hcId: 'H2' }], [{ ...run, id: 'same', hcId: 'H2' }, { ...run, id: 'same', hcId: 'H1' }]]) {
      const e = (await eng()).e;
      const pre = await dryRun(e, mapOld(file(...order), { now, tz: TZ }));
      expect(pre.toAdd).toBe(1);
      expect(pre.skipped).toContainEqual(expect.objectContaining({ what: 'repeated activities', count: 1 }));
      const w = await runImport(e, pre);
      expect(w.action!.changes.filter((c) => c.kind === 'activity')).toHaveLength(1);
    }
  });

  it('hand-logged activities alike in every way are two, file order never decides, and every id is written once (Codex, 3 Dec, fourth round)', async () => {
    const at = Date.parse('2026-10-29T12:00:00+01:00');
    const run = { date: '2026-10-29', kind: 'run', durationSec: 1800, at };
    const file = (...acts: Record<string, unknown>[]) => ({ activities: acts });
    const as = (...acts: Record<string, unknown>[]) => mapOld(file(...acts), { now, tz: TZ }).records.filter((r) => r.kind === 'activity');
    const put = (e: Engine, ...acts: Record<string, unknown>[]) => e.commit({ type: 'x', label: 'x', ops: as(...acts).map((record) => ({ op: 'put', record, when: 'absent' })) });
    const del = (e: Engine, ...ids: string[]) => e.commit({ type: 'x', label: 'x', ops: ids.map((id) => ({ op: 'delete', id: `old:activity:${id}` })) });
    const live = (e: Engine) => e.all('activity').map((a) => `${a.id.slice('old:activity:'.length)}${a.hcId ? `/${a.hcId}` : ''}`).sort();
    const imp = async (e: Engine, revive: boolean, ...acts: Record<string, unknown>[]) => {
      const pre = await dryRun(e, mapOld(file(...acts), { now, tz: TZ }), { revive });
      const w = await runImport(e, pre);
      return { pre, wrote: w.action?.changes.filter((c) => c.kind === 'activity').length ?? 0 };
    };

    // two runs logged by hand with the same start and length are two runs, on a fresh install and again after
    const one = (await eng()).e;
    const hand = [{ ...run, id: 'm1', distanceM: 2000, note: 'easy' }, { ...run, id: 'm2', distanceM: 3000, note: 'hard' }];
    expect(await imp(one, true, ...hand)).toMatchObject({ pre: { toAdd: 2 }, wrote: 2 });
    expect(await imp(one, true, ...hand)).toMatchObject({ pre: { toAdd: 0 }, wrote: 0 });
    expect(live(one)).toEqual(['m1', 'm2']);

    // the watch's activity with and without its Health Connect id: one activity in either file order, and deleted stays deleted
    for (const [first, second] of [[{ ...run, id: 'a', hcId: 'H' }, { ...run, id: 'b' }], [{ ...run, id: 'b' }, { ...run, id: 'a', hcId: 'H' }]]) {
      const e = (await eng()).e;
      await imp(e, true, first);
      await imp(e, true, second);
      expect(e.all('activity')).toHaveLength(1);
      const d = (await eng()).e;
      await imp(d, true, first);
      await del(d, first.id as string);
      expect((await imp(d, false, second)).wrote).toBe(0);
      expect(d.all('activity')).toHaveLength(0);
    }

    // two deleted records from before 3 Dec, at 12:00 and 12:01: A has copies at both, B only at 12:00; both stay out
    const three = (await eng()).e;
    await put(three, { ...run, id: 'l0' }, { ...run, id: 'l1', at: at + 60_000 });
    await del(three, 'l0', 'l1');
    for (const order of [[{ ...run, id: 'a0', hcId: 'A' }, { ...run, id: 'a1', hcId: 'A', at: at + 60_000 }, { ...run, id: 'b0', hcId: 'B' }],
      [{ ...run, id: 'b0', hcId: 'B' }, { ...run, id: 'a1', hcId: 'A', at: at + 60_000 }, { ...run, id: 'a0', hcId: 'A' }]]) {
      expect(await imp(three, false, ...order)).toMatchObject({ pre: { toAdd: 0 }, wrote: 0 });
    }
    expect(live(three)).toEqual([]);

    // two activities in a file pointing at one record here: the preview says what the write does, and again adds nothing
    const four = (await eng()).e;
    const first = await runImport(four, await dryRun(four, mapOld(file({ ...run, id: 'x', hcId: 'H' }), { now, tz: TZ })));
    await four.undo(first.action!.id, { skipConflicts: true });
    const mixed = [{ ...run, id: 'y', hcId: 'H' }, { ...run, id: 'x', at: at + 60_000 }];
    const r1 = await imp(four, true, ...mixed);
    expect(r1.pre.toAdd).toBe(r1.wrote);
    expect((await imp(four, true, ...mixed)).wrote).toBe(0);
    expect(four.all('activity')).toHaveLength(1);

    // one activity held twice after a merge, removed once by Undo and once by the person: the person's delete wins
    for (const personal of ['a', 'z']) {
      const e = (await eng()).e;
      const undone = personal === 'a' ? 'z' : 'a';
      const r = await runImport(e, await dryRun(e, mapOld(file({ ...run, id: undone, hcId: 'H' }), { now, tz: TZ })));
      await e.undo(r.action!.id, { skipConflicts: true });
      await put(e, { ...run, id: personal, hcId: 'H', at: at + 60_000 });
      await del(e, personal);
      expect(await imp(e, true, { ...run, id: 'fresh', hcId: 'H', at: at + 120_000 })).toMatchObject({ pre: { toAdd: 0 }, wrote: 0 });
      expect(e.all('activity')).toHaveLength(0);
    }
  });

  it('an activity brought back by a copy without its Health Connect id keeps the id, so it never comes in twice (Codex, 3 Dec, fifth round)', async () => {
    const run = { date: '2026-10-29', kind: 'run', durationSec: 1800, at: Date.parse('2026-10-29T12:00:00+01:00') };
    const file = (...acts: Record<string, unknown>[]) => mapOld({ activities: acts }, { now, tz: TZ });
    const imp = async (e: Engine, revive: boolean, ...acts: Record<string, unknown>[]) => {
      const pre = await dryRun(e, file(...acts), { revive });
      const w = await runImport(e, pre);
      return { pre: pre.toAdd, wrote: w.action?.changes.filter((c) => c.kind === 'activity').length ?? 0 };
    };
    for (const deleteIt of [false, true]) {
      const { e } = await eng();
      const first = await runImport(e, await dryRun(e, file({ ...run, id: 'a', hcId: 'H' }), { revive: true }));
      await e.undo(first.action!.id, { skipConflicts: true });
      expect(await imp(e, true, { ...run, id: 'b' })).toEqual({ pre: 1, wrote: 1 });
      expect(e.all('activity').map((x) => [x.id, x.hcId])).toEqual([['old:activity:a', 'H']]);
      if (deleteIt) await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:activity:a' }] });
      expect(await imp(e, !deleteIt, { ...run, id: 'b' })).toEqual({ pre: 0, wrote: 0 });
      expect(e.all('activity')).toHaveLength(deleteIt ? 0 : 1);
    }
  });

  it('a replace-restore writes the backup’s records as they are, creation time included (Codex, 3 Dec)', async () => {
    const a = await eng();
    await a.e.commit({ type: 'x', label: 'x', ops: [water('w', 250)] });
    const file = await exportBackup(a.e);
    const b = await eng();
    b.c.tick(4000);
    await b.e.commit({ type: 'x', label: 'x', ops: [water('w', 500)] });
    expect((await restore(b.e, file, 'replace')).status).toBe('saved');
    expect(b.e.get('w')!.createdAt).toBe(file.records.find((r) => r.id === 'w')!.createdAt);
    expect(previewRestore(b.e, file)).toMatchObject({ same: 1, newerOnPhone: 0 });
  });

  it('importing again after Undo brings it all back; what the person deleted stays deleted (found by Codex, 3 Dec)', async () => {
    const { e } = await eng();
    const m = mapOld(oldData(), { now, tz: TZ });
    const first = await runImport(e, await dryRun(e, m));
    await e.commit({ type: 'water.delete', label: 'x', ops: [{ op: 'delete', id: 'old:water:w1' }] });
    expect((await e.undo(first.action!.id, { skipConflicts: true })).status).toBe('saved');
    // the automatic import on every open leaves the Undo alone
    const auto = await dryRun(e, m);
    expect(auto).toMatchObject({ toAdd: 0, deletedHere: m.records.length });
    expect((await runImport(e, auto)).status).toBe('noop');
    // the person importing again brings it back
    const again = await dryRun(e, m, { revive: true });
    expect(again).toMatchObject({ toAdd: m.records.length - 1, deletedHere: 1, already: 0 });
    const r = await runImport(e, again);
    expect(r.status).toBe('saved');
    expect(e.get('old:water:w1')!.deleted).toBeDefined();
    expect(e.allRecords().filter((x) => !x.deleted)).toHaveLength(m.records.length - 1);
    const s = e.get('old:session:ses1')!;
    expect(s.rev).toBeGreaterThan(2); // the revision only ever goes up
    expect((await e.undo(r.action!.id)).status).toBe('saved'); // and Undo takes the second import back too
    expect(e.allRecords().filter((x) => !x.deleted)).toHaveLength(0);
  });

  it('the preview counts what is saved, not a change still being saved that then fails (found by Codex, 3 Dec)', async () => {
    const { e } = await eng();
    const m = mapOld(oldData(), { now, tz: TZ });
    const id = m.records.find((r) => r.kind === 'water')!.id;
    const restoreDisk = await diskFull();
    const { result } = e.run({ type: 'x', label: 'x', ops: [{ op: 'put', record: m.records.find((r) => r.id === id)!, when: 'always' }] });
    const report = await dryRun(e, m);
    await result;
    restoreDisk();
    expect(report.toAdd).toBe(m.records.length);
    await runImport(e, report);
    expect(e.get(id)).toBeDefined();
  });

  it('two exercises whose sets share ids both come over whole; the first keeps its plain ids (found by Codex, 3 Dec)', async () => {
    const d = oldData();
    const [x1, x2] = d.sessions[0].exercises;
    x2.sets = x1.sets.map((t) => ({ ...t, weightKg: 20 }));
    x2.id = 'x1';
    const m = mapOld(d, { now, tz: TZ });
    const sets = m.records.filter((r) => r.kind === 'set');
    expect(sets).toHaveLength(6);
    expect(new Set(sets.map((r) => r.id)).size).toBe(6);
    expect(sets.slice(0, 3).map((r) => r.id)).toEqual(['old:set:ses1:s1', 'old:set:ses1:s2', 'old:set:ses1:s3']);
    const slots = m.records.filter((r) => r.kind === 'slot');
    expect(new Set(slots.map((r) => r.id)).size).toBe(2);
    const { e } = await eng();
    await runImport(e, await dryRun(e, m));
    expect(setsOf(e.allRecords(), 'old:session:ses1').map((x) => x.sets.length)).toEqual([3, 3]);
  });

  it('property: any half-broken or hand-edited old data never crashes the import, and every record it makes has an id and a kind', () => {
    const junk = fc.oneof(fc.constant(undefined), fc.constant(null), fc.string(), fc.integer(), fc.boolean(), fc.object({ maxDepth: 2 }), fc.array(fc.anything({ maxDepth: 2 }), { maxLength: 3 }));
    fc.assert(fc.property(fc.dictionary(fc.constantFrom('sessions', 'foodLog', 'bodyweight', 'activities', 'health', 'memory', 'routines', 'plan', 'settings', 'water', 'active'), junk), fc.boolean(), (patch, keepGood) => {
      const data = { ...(keepGood ? oldData() : {}), ...patch };
      const m = mapOld(data, { now, tz: TZ });
      for (const r of m.records) {
        expect(typeof r.id).toBe('string');
        expect(typeof r.kind).toBe('string');
        if (r.kind === 'set' && (r as { done?: { reps?: unknown } }).done) expect(typeof (r as { done: { reps?: unknown; kg?: unknown } }).done).toBe('object');
      }
    }), { numRuns: 200 });
  });

  it('a damaged old backup imports what is sound and counts the rest, never guessing', () => {
    const d = oldData() as Record<string, unknown>;
    d.sessions = [{ id: 'x' }, 'nonsense', null];
    d.weights = [{ id: 'bw', date: '2026-10-30', kg: 'heavy', at: 1 }];
    d.memory = 'not a list';
    const m = mapOld(d, { now, tz: TZ });
    const why = Object.fromEntries(m.skipped.map((s) => [s.what, s.count]));
    expect(why['damaged workouts']).toBe(3);
    expect(why['damaged weigh-ins']).toBe(1);
    expect(m.records.some((r) => r.kind === 'memory')).toBe(false);
    expect(m.records.some((r) => r.kind === 'food')).toBe(true);
  });
});

describe('fixes from the code review (2 Nov)', () => {
  it('a merge is decided against the database, so a delete in another tab after the preview still stays deleted', async () => {
    const { e, idb, name, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 1)] });
    c.tick(5000);
    const file = await exportBackup(e);
    const newer = { ...file, records: file.records.map((r) => ({ ...r, updatedAt: r.updatedAt + 99999, ml: 5 })) } as typeof file;
    const other = (await eng({ idb, name, c })).e;
    const del = await other.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'a' }] }); // this tab hasn't heard yet
    expect(del.error?.message ?? del.status).toBe('saved');
    expect((await restore(e, newer, 'merge')).status).toBe('noop');
    await e.reload();
    expect(e.all('water')).toHaveLength(0);
  });

  it('Undo of a replace-restore works even when the file’s records differ in version or creation time', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('a', 1)] });
    const file = await exportBackup(e);
    const odd = { ...file, records: file.records.map((r) => ({ ...r, createdAt: 5, ml: 9, updatedAt: r.updatedAt + 1 })) } as typeof file;
    const r = await restore(e, odd, 'replace');
    expect(e.get('a')).toMatchObject({ ml: 9 });
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(e.get('a')).toMatchObject({ ml: 1 });
  });

  it('a backup only holds saved changes, never one still being written', async () => {
    const { e } = await eng();
    const { result } = e.run({ type: 'x', label: 'x', ops: [water('pending', 1)] });
    const b = await exportBackup(e);
    expect(b.records.some((r) => r.id === 'pending')).toBe(false);
    await result;
  });

  it('records with only a day get noon of that very day, even far east of UTC', () => {
    for (const tz of ['Pacific/Auckland', 'Pacific/Kiritimati', 'Europe/Copenhagen', 'America/Los_Angeles']) {
      const m = mapOld({ measurements: [{ id: 'm', date: '2025-01-10', kind: 'waist', cm: 80 }] }, { now: 0, tz });
      const r = m.records[0];
      expect(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).format(new Date(r.at))).toBe('2025-01-10, 12');
    }
  });
});
