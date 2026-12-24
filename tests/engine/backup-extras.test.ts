/**
 * The fuller backup file (E9c): beside the records, the Coach's own store and a recovery file's workout lines, all copied
 * at one cut-off; read back by this build, and still readable (records only) by a build that doesn't know the extras.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, restore, type BackupFile } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import type { Engine } from '../../src/engine/engine';
import { ReferenceCore, type JournalLine } from '../../src/contracts/journal';
import type { CommandRequest } from '../../src/contracts/commands';
import { recordJournal } from '../../src/contracts/record';
import { fresh, water, TZ } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh(); open.push(f.e); return f.e; }
const o = { now: Date.parse('2026-11-02T12:00:00+01:00'), tz: TZ };
const COACH = { 'a2:coach.msgs': JSON.stringify([{ id: 'm1', role: 'me', text: 'How was my week?', at: 1 }]), 'a2:coach.spend': '0.42' };

/** A workout the core ran: start, two sets done. Its lines, as the core saved them. */
function coreLines(): JournalLine[] {
  const j = new ReferenceCore();
  const at = Date.parse('2026-11-02T16:00:00+01:00');
  const q = (n: number, command: string, forRev: number, params: Record<string, unknown>): CommandRequest =>
    ({ requestId: `r${n}`, command, source: 'screen', workoutId: 'w1', forRev, params, atWall: at + n * 60_000, atMono: 1000 + n * 60_000 }) as CommandRequest;
  const sets = [1, 2, 3].map((i) => ({ id: `s${i}`, slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 0 }));
  j.handle(q(1, 'workout.start', 0, { title: 'Push', sets }));
  j.handle(q(2, 'set.done', 1, { setId: 's1' }));
  j.handle(q(3, 'set.done', 2, { setId: 's2' }));
  return j.lines;
}

describe('the fuller backup file', () => {
  it('carries the Coach\'s store and comes back whole; a build that ignores the extras still reads the records', async () => {
    const e = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const b = await exportBackup(e, new Date('2026-11-02T11:00:00Z'), () => ({ coach: COACH }));
    expect(b.extras?.coach).toEqual(COACH);
    const p = await parseBackup(JSON.stringify(b));
    expect(p.ok && p.backup.extras?.coach).toEqual(COACH);
    // an older build checks only what it knows: the records' checksum is the same with or without the extras
    const { extras: _x, ...plain } = b;
    const old = await parseBackup(JSON.stringify(plain));
    expect(old.ok && old.backup.records).toEqual(b.records);
    // the preview says the conversation is there
    const plan = await readBackupFile(await eng(), JSON.stringify(b), o);
    expect(plan.lines.join(' ')).toMatch(/Coach conversation/);
  });

  it('a changed Coach part is caught before anything is written', async () => {
    const e = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const b = await exportBackup(e, new Date(), () => ({ coach: COACH }));
    const bad: BackupFile = { ...b, extras: { ...b.extras!, coach: { ...COACH, 'a2:coach.spend': '9.99' } } };
    const p = await parseBackup(JSON.stringify(bad));
    expect(p.ok).toBe(false);
    expect(!p.ok && p.problem).toBe('checksum');
  });

  it('an export cut off half way changes nothing when brought in', async () => {
    const e = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250), water('w2', 300)] });
    const text = JSON.stringify(await exportBackup(e, new Date(), () => ({ coach: COACH })));
    const to = await eng();
    const plan = await readBackupFile(to, text.slice(0, Math.floor(text.length / 2)), o);
    expect(plan.ok).toBe(false);
    expect(to.allRecords()).toHaveLength(0);
  });

  it('a save arriving mid-export is in the file whole or not at all, and the file still checks', async () => {
    const e = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    let late: Promise<unknown> | undefined;
    // the save starts at the cut-off, while the records are being read
    const b = await exportBackup(e, new Date(), () => { late = e.commit({ id: 'late', type: 'x', label: 'x', ops: [water('w9', 500)] }); return { coach: COACH }; });
    await late;
    const p = await parseBackup(JSON.stringify(b));
    expect(p.ok).toBe(true);
    const inFile = b.records.some((r) => r.id === 'w9');
    expect(b.actions.some((a) => a.id === 'late')).toBe(inFile);
  });

  it('a recovery file: the lines history held are not doubled, a blocked line is recorded on the clean install', async () => {
    const lines = coreLines();
    // the old phone recorded the start and set 1; set 2 was blocked there (never recorded)
    const old = await eng();
    const first = await recordJournal(old, lines.slice(0, 2), { tz: TZ });
    expect(first.w1.through).toBe(2);
    // its file: the lines the core had not let go of, all three (the first two are in history too)
    const b = await exportBackup(old, new Date('2026-11-02T17:00:00Z'), () => ({ journal: lines }));
    expect(b.extras?.journal?.after).toEqual({ w1: 2 });
    // a clean install brings it in: records first, then the lines after where history stood
    const to = await eng();
    const plan = await readBackupFile(to, JSON.stringify(b), o);
    if (!plan.ok || plan.kind !== 'aven2') throw new Error(plan.lines.join(' '));
    expect(plan.lines.join(' ')).toMatch(/1 step of a workout not yet in history/) // the two history held are in the file's records;
    const r = await bringIn(to, plan);
    expect(r.status).toBe('saved');
    expect(r.journal?.w1).toEqual({ through: 3 });
    const done = to.allRecords().filter((x) => x.kind === 'set' && (x as { done?: unknown }).done && !x.deleted);
    expect(done.map((x) => x.id).sort()).toEqual(['s1', 's2']);
    // the same file again: nothing doubled
    const again = await readBackupFile(to, JSON.stringify(b), o);
    if (!again.ok) throw new Error('again');
    await bringIn(to, again);
    expect(to.allRecords().filter((x) => x.kind === 'set' && (x as { done?: unknown }).done && !x.deleted)).toHaveLength(2);
  });

  it('cut off just before the waiting steps went in: the same file still has something to bring, and then nothing (Codex\'s list, 31)', async () => {
    const lines = coreLines(), old = await eng();
    await recordJournal(old, lines.slice(0, 2), { tz: TZ });
    const b = await exportBackup(old, new Date('2026-11-02T17:00:00Z'), () => ({ journal: lines }));
    const to = await eng(), read = async () => { const p = await readBackupFile(to, JSON.stringify(b), o); if (!p.ok) throw new Error('unreadable'); return p; };
    await restore(to, b, 'merge'); // and then the app was gone
    const plan = await read();
    expect(plan.writes).toBe(1);
    expect(plan.lines.join(' ')).toMatch(/1 step of a workout not yet in history/);
    expect(await bringIn(to, plan)).toMatchObject({ status: 'noop', steps: 1 });
    expect(to.allRecords().filter((x) => x.kind === 'set' && !!x.done && !x.deleted).map((x) => x.id).sort()).toEqual(['s1', 's2']);
    const again = await read();
    expect(again.writes).toBe(0);
    expect(again.lines.join(' ')).not.toMatch(/not yet in history/);
    expect(await bringIn(to, again)).not.toHaveProperty('steps');
  });
});
