/**
 * Realistic made-up data for the phone rehearsals (Stage 0 checkpoint 2: E8a, E9a, E9c on an emulator). An invented
 * lifter's ten weeks in old Aven's backup format, brought into Aven 2 the way Omar's own data came in (readBackupFile,
 * bringIn), then saved out as an Aven 2 backup. The test checks the file comes back whole; with AVEN_WRITE_PROOF_DATA=1
 * it also writes both files to D:\aven2-build\proofs\data\, or data/ in AVEN_PROOF_DIR (never into git: proof inputs, not fixtures).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { countKinds, exportBackup, parseBackup, restore } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import type { Engine } from '../../src/engine/engine';
import { KINDS } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { fresh, TZ } from './helpers';
import { oldData } from './fixtures/oldBackup';
import { DAY, START, WEEKS, dayKey, madeUpOldAven } from './fixtures/madeUp';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh(); open.push(f.e); return f.e; }

describe('made-up data for the phone rehearsals', () => {
  it('comes in through the real import, goes out as an Aven 2 backup and comes back whole', async () => {
    const text = madeUpOldAven(oldData);
    const e = await eng();
    const plan = await readBackupFile(e, text, { now: START + WEEKS * 7 * DAY, tz: TZ });
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect((await bringIn(e, plan)).status).toBe('saved');
    // the kinds old Aven never had: a day note, a night's sleep, the Coach's ping history, a reminder, something put in the calendar, a no to a meal it offered
    const at = START + 60 * DAY;
    const ops: Op[] = [
      { op: 'create', record: { id: 'dn1', kind: 'dayNote', day: dayKey(at), note: 'Slept badly, kept it light.', foodComplete: true } as NewRecord },
      { op: 'create', record: { id: 'sl1', kind: 'sleep', day: dayKey(at), start: at - 8 * 3600_000, end: at - 30 * 60_000, minutes: 450, deepMin: 80, remMin: 95 } as NewRecord },
      { op: 'create', record: { id: 'ci1', kind: 'coachItem', stage: 'observation', text: 'Bench has gone up 10 kg in ten weeks.' } as NewRecord },
      { op: 'create', record: { id: 'ci2', kind: 'coachItem', stage: 'accepted', text: 'Add a fourth set of rows on Pull day.' } as NewRecord },
      { op: 'create', record: { id: 'rm1', kind: 'reminder', text: 'buy skyr', when: `${dayKey(at)}T17:00` } as NewRecord },
      { op: 'create', record: { id: 'ev1', kind: 'onPhone', what: 'event', title: 'Dentist', start: `${dayKey(at)}T10:00`, end: `${dayKey(at)}T11:00` } as NewRecord },
      { op: 'create', record: { id: 'le1', kind: 'lesson', about: 'meal', meal: 'breakfast', foods: ['log:skyr'], name: 'Skyr', no: 'ever' } as NewRecord },
    ];
    expect((await e.commit({ type: 'proof', label: 'Made-up extras', ops })).status).toBe('saved');
    const out = await exportBackup(e, new Date(START + WEEKS * 7 * DAY));
    const counts = countKinds(out.records);
    expect(Object.keys(counts).sort()).toEqual([...KINDS].sort());
    expect(counts.session).toBeGreaterThan(20);
    expect(counts.set).toBeGreaterThan(250);
    expect(counts.food).toBeGreaterThan(200);
    // the file comes back into a clean install the same, record for record
    const parsed = await parseBackup(JSON.stringify(out));
    if (!parsed.ok) throw new Error(parsed.detail);
    const back = await eng();
    expect((await restore(back, parsed.backup, 'merge')).status).toBe('saved');
    const again = await exportBackup(back, new Date(START + WEEKS * 7 * DAY));
    const strip = (x: Record<string, unknown>) => { const { updatedAt: _u, ...rest } = x; return rest; };
    expect(again.records.map((x) => strip(x as unknown as Record<string, unknown>))).toEqual(out.records.map((x) => strip(x as unknown as Record<string, unknown>)));
    if (process.env.AVEN_WRITE_PROOF_DATA) {
      const dir = join(process.env.AVEN_PROOF_DIR || join('D:', 'aven2-build', 'proofs'), 'data');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'made-up-old-aven.json'), text);
      writeFileSync(join(dir, 'made-up-aven2.json'), JSON.stringify(out));
      console.log(`proof data: ${JSON.stringify(counts)}`);
    }
  });
});
