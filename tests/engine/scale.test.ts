/**
 * The app must not slow down as the history grows (docs/engine/DATA-MODEL.md, "Speed as the data grows").
 *
 * Always on: the rows each everyday step reads from SQLite don't grow with the history (counted, so never flaky), an
 * install from before this change opens with all its data, and a phone whose SQLite can't build the index still works.
 *
 * The bench (AVEN_BENCH=1 npx vitest run tests/engine/scale.test.ts) times the everyday steps on a history of 1×, 10× and
 * 50× Omar's size (14 Dec 2026: 2,126 records) in SQLite on disk, as the phone keeps it.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
import { bigHistory, BIG_START } from './fixtures/bigHistory';
import { nodeSql } from './node-sql';
import type { Sql } from '../../src/engine/sqlite';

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

/** node:sqlite that counts the rows each read hands back to JavaScript (the cost that grew with history). */
function counted(db: DatabaseSync, o: { noJson?: boolean } = {}) {
  const inner = nodeSql(db);
  const count = { rows: 0 };
  const sql: Sql = {
    async exec(text) { if (o.noJson && text.includes('json_extract')) throw new Error('no such function: json_extract'); return inner.exec(text); },
    transaction: (fn) => inner.transaction((q) => fn({ run: q.run, all: async (t, p) => { const rows = await q.all(t, p); count.rows += rows.length; return rows; } })),
  };
  return { sql, count };
}

/** Rows read by each everyday step on a history of `weeks` weeks. */
async function rowsRead(weeks: number, o: { noJson?: boolean } = {}) {
  const db = new DatabaseSync(':memory:');
  const size = await bigHistory(db, weeks);
  let now = BIG_START + weeks * 7 * 86_400_000;
  const { sql, count } = counted(db, o);
  const read = async (f: () => Promise<unknown>) => { const before = count.rows; await f(); return count.rows - before; };
  let e!: Engine;
  const open = await read(async () => { e = await Engine.open({ name: 'a2.big', store: await sqliteStore(sql, 'a2.big'), now: () => now, tz: () => TZ }); });
  const lines = lockScreenWorkout('w-guard', now);
  const journal = await read(() => recordJournal(e, lines, { tz: TZ }));
  const finished = e.get<'session'>('w-guard') as Session;
  now += 60_000;
  const undo = await read(() => e.undo(e.actions()[0].id));
  const refresh = await read(() => e.refresh());
  e.close();
  db.close();
  return { size, open, journal, undo, refresh, finished };
}

describe('speed as the history grows', () => {
  it('recording a lock-screen workout, an Undo and a Coach refresh read the same rows with 1 week or 60 weeks of history', async () => {
    const small = await rowsRead(1);
    const big = await rowsRead(60);
    expect(big.finished.state).toBe('finished');
    expect(big.journal).toBe(small.journal);
    expect(big.undo).toBe(small.undo);
    expect(big.refresh).toBe(1);
    // opening reads every record (the app keeps them in memory) and only the newest 300 actions, plus a few small rows
    expect(big.open).toBeLessThan(big.size.records + 300 + 20);
  }, 60_000);

  it('a phone whose SQLite cannot build the index records the same workout, reading all records instead', async () => {
    const plain = await rowsRead(2, { noJson: true });
    expect(plain.finished.state).toBe('finished');
    expect(plain.journal).toBeGreaterThan(plain.size.records);
  }, 60_000);

  it('an install from before the index opens with all its data, builds the index, and finds rows any app version wrote', async () => {
    const db = new DatabaseSync(':memory:');
    // the tables exactly as the app made them before this change (src/engine/sqlite.ts before 14 Dec 2026)
    db.exec(`CREATE TABLE records (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
      CREATE TABLE actions (id TEXT PRIMARY KEY NOT NULL, at REAL NOT NULL, v TEXT NOT NULL);
      CREATE INDEX actions_at ON actions (at, id);
      CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
      CREATE TABLE snapshots (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);`);
    const old = new DatabaseSync(':memory:');
    await bigHistory(old, 2);
    for (const t of ['records', 'actions', 'meta', 'snapshots']) {
      const rows = old.prepare(`SELECT * FROM ${t}`).all() as Record<string, string | number>[];
      for (const r of rows) db.prepare(`INSERT INTO ${t} (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`).run(...Object.values(r));
    }
    const before = (db.prepare('SELECT id, v FROM records ORDER BY id').all() as { id: string; v: string }[]);
    const e = await Engine.open({ name: 'a2.big', store: await sqliteStore(nodeSql(db), 'a2.big'), now: () => BIG_START + 30 * 86_400_000, tz: () => TZ });
    expect(e.allRecords()).toHaveLength(before.length);
    // nothing saved was changed by opening
    expect(db.prepare('SELECT id, v FROM records ORDER BY id').all()).toEqual(before);
    const plan = db.prepare(`EXPLAIN QUERY PLAN SELECT v FROM records WHERE json_extract(v, '$.sessionId') = ?`).all('x') as { detail: string }[];
    expect(plan.map((p) => p.detail).join(' ')).toContain('records_session');
    // a set written straight into the table, as an older app version would, is found by its workout
    const session = e.all('session')[0];
    db.prepare('INSERT INTO records (id, v) VALUES (?, ?)').run('old-set', JSON.stringify({ id: 'old-set', kind: 'set', sessionId: session.id, slotId: 'x', order: 9, type: 'working' }));
    const store = await sqliteStore(nodeSql(db), 'a2.big');
    const parts = await store.tx(['records'], 'readonly', (t) => t.workoutParts(session.id)) as { id: string }[];
    expect(parts.map((p) => p.id)).toContain('old-set');
    expect(parts.length).toBe(e.all('slot').filter((s) => s.sessionId === session.id).length + e.all('set').filter((s) => s.sessionId === session.id).length + 1);
    e.close();
  });
});

async function time<T>(f: () => Promise<T> | T): Promise<[number, T]> { const t = performance.now(); const out = await f(); return [performance.now() - t, out]; }

async function measure(weeks: number) {
  const dir = mkdtempSync(join(tmpdir(), 'aven-scale-'));
  try {
    const db = new DatabaseSync(join(dir, 'aven2.db'));
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    const size = await bigHistory(db, weeks);
    let now = BIG_START + weeks * 7 * 86_400_000;
    const open = () => sqliteStore(nodeSql(db), 'a2.big').then((store) => Engine.open({ name: 'a2.big', store, now: () => now, tz: () => TZ }));
    // the first open after this update builds the workout index once over the whole history
    db.exec('DROP INDEX IF EXISTS records_session');
    const [indexMs] = await time(() => sqliteStore(nodeSql(db), 'a2.big'));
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
    const [refreshMs] = await time(() => e.refresh());
    const [factsMs] = await time(() => buildFacts(e.allRecords(), { now, tz: TZ }));
    e.close();
    db.close();
    return { weeks, ...size, indexMs, openMs, tickMs, undoMs, journalMs, perLineMs: journalMs / lines.length, refreshMs, factsMs };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe.runIf(process.env.AVEN_BENCH)('speed as the history grows (bench)', () => {
  it('times open, a tick, an Undo, recording a lock-screen workout and a Coach refresh', async () => {
    const rows = [];
    for (const weeks of [13, 134, 668]) rows.push(await measure(weeks));
    const r = (n: number) => n.toFixed(1).padStart(8);
    console.log('weeks  records  actions   index    open    tick    undo journal(8 lines) per line refresh   facts');
    for (const x of rows) console.log(`${String(x.weeks).padStart(5)} ${String(x.records).padStart(8)} ${String(x.actions).padStart(8)}${r(x.indexMs)}${r(x.openMs)}${r(x.tickMs)}${r(x.undoMs)}${r(x.journalMs).padStart(18)}${r(x.perLineMs)}${r(x.refreshMs)}${r(x.factsMs)}`);
  }, 600_000);
});
