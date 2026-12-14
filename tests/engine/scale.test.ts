/**
 * The app must not slow down as the history grows (docs/engine/DATA-MODEL.md, "Speed as the data grows").
 *
 * The bench (AVEN_BENCH=1 npx vitest run tests/engine/scale.test.ts) times the everyday steps on a history of 1×, 10× and
 * 50× Omar's size (14 Dec 2026: 2,126 records) in SQLite on disk, as the phone keeps it.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/engine/engine';
import { sqliteStore } from '../../src/engine/sqlite';
import type { Session, WorkSet } from '../../src/engine/model';
import { startSession, tickSet } from '../../src/engine/workout';
import { ReferenceCore } from '../../src/contracts/journal';
import { recordJournal } from '../../src/contracts/record';
import { buildFacts } from '../../src/coach/facts';
import { readFileSync } from 'node:fs';
import { bigHistory, BIG_START } from './fixtures/bigHistory';
import { nodeSql } from './node-sql';

const TZ = 'Europe/Copenhagen';
const cases = JSON.parse(readFileSync('src/contracts/examples/journal-cases.json', 'utf8'));

/** A workout done on the lock screen and the watch while the app was closed: nine lines for the app to record. */
function lockScreenWorkout(workoutId: string, atWall: number) {
  const core = new ReferenceCore();
  const req = (r: Record<string, unknown>) => ({ ...cases.defaults, workoutId, atWall, ...r });
  const steps = [cases.start,
    { requestId: '1', command: 'set.done', forRev: 1, source: 'lock', params: { setId: 's1' } },
    { requestId: '2', command: 'set.adjust', forRev: 2, source: 'watch', params: { setId: 's2', kg: 82.5 } },
    { requestId: '3', command: 'set.done', forRev: 3, source: 'watch', params: { setId: 's2' } },
    { requestId: '4', command: 'rest.add', forRev: 4, source: 'lock', params: { sec: 30 } },
    { requestId: '6', command: 'undo.last', forRev: 5, params: {} },
    { requestId: '7', command: 'set.done', forRev: 6, params: { setId: 's2' } },
    { requestId: '8', command: 'workout.finish', forRev: 7, params: {} }];
  for (const s of steps) if (core.handle(req(s)).status !== 'accepted') throw new Error(String(s.requestId));
  return core.lines;
}

async function time<T>(f: () => Promise<T> | T): Promise<[number, T]> { const t = performance.now(); const out = await f(); return [performance.now() - t, out]; }

async function measure(weeks: number) {
  const dir = mkdtempSync(join(tmpdir(), 'aven-scale-'));
  try {
    const db = new DatabaseSync(join(dir, 'aven2.db'));
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    const size = await bigHistory(db, weeks);
    let now = BIG_START + weeks * 7 * 86_400_000;
    const open = () => sqliteStore(nodeSql(db), 'a2.big').then((store) => Engine.open({ name: 'a2.big', store, now: () => now, tz: () => TZ }));
    const [openMs, e] = await time(open);
    // an in-app tick: a set of a running workout, ticked on the screen
    const s = startSession({ now, day: '2099-01-01', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 120, sets: [{ planned: { kg: 80, reps: 8 } }, { planned: { kg: 80, reps: 8 } }] }] });
    await e.commit({ type: 'session.start', label: 'start', ops: s.ops });
    const set = e.all('set').find((x) => x.sessionId === s.id)!;
    now += 60_000;
    const [tickMs] = await time(() => e.run({ type: 'set.tick', label: 'tick', ops: tickSet({ session: e.get<'session'>(s.id) as Session, set: set as WorkSet, done: { kg: 80, reps: 8 }, now, restSec: 120 }) }).result);
    const [undoMs, undone] = await time(() => e.undo(e.actions()[0].id));
    expect(undone.status).toBe('saved');
    // a workout done on the lock screen, recorded when the app comes back
    const lines = lockScreenWorkout(`w-${weeks}`, now);
    const [journalMs, rec] = await time(() => recordJournal(e, lines, { tz: TZ }));
    expect(rec[`w-${weeks}`].through).toBe(lines.length);
    const [refreshMs] = await time(() => e.reload());
    const [factsMs] = await time(() => buildFacts(e.allRecords(), { now, tz: TZ }));
    e.close();
    db.close();
    return { weeks, ...size, openMs, tickMs, undoMs, journalMs, perLineMs: journalMs / lines.length, reloadMs: refreshMs, factsMs };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe.runIf(process.env.AVEN_BENCH)('speed as the history grows (bench)', () => {
  it('times open, a tick, an Undo, recording a lock-screen workout and a Coach refresh', async () => {
    const rows = [];
    for (const weeks of [13, 134, 668]) rows.push(await measure(weeks));
    const r = (n: number) => n.toFixed(1).padStart(8);
    console.log('weeks  records  actions    open    tick    undo journal(8 lines) per line  reload   facts');
    for (const x of rows) console.log(`${String(x.weeks).padStart(5)} ${String(x.records).padStart(8)} ${String(x.actions).padStart(8)}${r(x.openMs)}${r(x.tickMs)}${r(x.undoMs)}${r(x.journalMs).padStart(18)}${r(x.perLineMs)}${r(x.reloadMs)}${r(x.factsMs)}`);
  }, 600_000);
});
