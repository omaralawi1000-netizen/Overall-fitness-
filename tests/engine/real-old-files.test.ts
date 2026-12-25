/**
 * Omar's own old Aven backups, brought in one after another in the order given, on the computer that has them: the files
 * are read where they are and only counts are printed. Skipped everywhere else. Run it oldest first, and again in the
 * order his phone gets them.
 *   A2_OLD_FILES="C:/…/aven-backup-2026-11-02.json;C:/…/aven-backup-2026-12-03.json" npx vitest run --silent=false tests/engine/real-old-files.test.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bringIn, readBackupFile, undoBringIn } from '../../src/engine/backupFile';
import type { Engine } from '../../src/engine/engine';
import { clock, fresh, TZ } from './helpers';

const FILES = (process.env.A2_OLD_FILES ?? '').split(';').filter((f) => f && existsSync(f));
const state = (e: Engine) => e.allRecords().map(({ rev: _r, updatedAt: _u, stamp: _s, ...r }) => r).sort((a, b) => (a.id < b.id ? -1 : 1));

describe.skipIf(!FILES.length)('the real files', () => {
  it('each brings the phone up to date, twice is once, and Undo gives back what was there', async () => {
    const { e, c } = await fresh({ c: clock(Date.now()) });
    for (const [n, f] of FILES.entries()) {
      c.tick(60_000);
      const read = async () => { const p = await readBackupFile(e, readFileSync(f, 'utf8'), { now: c.now(), tz: TZ }); if (!p.ok || p.kind !== 'oldAven') throw new Error(`file ${n + 1} can't be read`); return p; };
      const before = state(e), p = await read(), { toAdd, toUpdate, toRemove, already, deletedHere } = p.report;
      const kinds: Record<string, number> = {};
      const r = await bringIn(e, p);
      expect(r.status).toBe(p.writes ? 'saved' : 'noop');
      for (const ch of r.action?.changes ?? []) { const k = `${ch.kind} ${!ch.before ? 'new' : ch.after.deleted ? 'removed' : 'changed'}`; kinds[k] = (kinds[k] ?? 0) + 1; }
      console.log(`file ${n + 1}:`, JSON.stringify({ toAdd, toUpdate, toRemove, already, deletedHere, kinds, lines: p.report.said.map((l) => l.split(':')[0]), notBrought: p.report.skipped.map((x) => `${x.count} × ${x.what}`), inPart: p.report.skipped.find((x) => x.what.includes('in part'))?.count ?? 0 }));
      expect((await read()).writes).toBe(0);
      if (!r.action) continue;
      const after = state(e);
      await undoBringIn(e, r.action.id);
      expect(state(e).filter((x) => !x.deleted)).toEqual(before.filter((x) => !x.deleted));
      expect((await bringIn(e, await read())).status).toBe('saved');
      expect(state(e).filter((x) => !x.deleted)).toEqual(after.filter((x) => !x.deleted));
    }
    e.close();
  }, 300_000); // thousands of records, several times over
});
