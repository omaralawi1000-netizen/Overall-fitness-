/**
 * The phone's database as build 246bfd34 left it (the first one on his own phone, 30 Dec), opened by today's code: every
 * update goes over what is logged there. The file is Jonas's made-up data, written by that build's own code with its watch
 * reading cut off halfway. Never write it again with newer code; a change to how data is saved gets a file of its own beside it.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { exportBackup, parseBackup } from '../../src/engine/backup';
import { Engine } from '../../src/engine/engine';
import { sqliteStore } from '../../src/engine/sqlite';
import { FRESH, syncWatch, type WatchKept } from '../../src/health/sync';
import { WATCH_KINDS, type ReadWindow } from '../../src/health/watch';
import { bring, old } from './fixtures/bring';
import { clock, TZ, water } from './helpers';
import { nodeSql } from './node-sql';

type Row = Record<string, string | number>;
const left = JSON.parse(readFileSync(new URL('./fixtures/phone-246bfd34.json', import.meta.url), 'utf8')) as { watch: WatchKept; tables: Record<string, Row[]> };
const saved = left.tables.records.map((r) => JSON.parse(r.v as string) as { id: string; deleted?: unknown });

async function updated() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE records (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL); CREATE TABLE actions (id TEXT PRIMARY KEY NOT NULL, at REAL NOT NULL, v TEXT NOT NULL); CREATE INDEX actions_at ON actions (at, id); CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL); CREATE TABLE snapshots (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);');
  for (const [t, rows] of Object.entries(left.tables)) for (const r of rows) db.prepare(`INSERT INTO ${t} (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`).run(...Object.values(r));
  const c = clock(Date.parse('2026-11-02T12:00:00+01:00'));
  return Engine.open({ name: 'a2.phone', store: await sqliteStore(nodeSql(db), 'a2.phone'), now: c.now, tz: () => TZ });
}
const inOrder = (rs: { id: string }[]) => [...rs].sort((a, b) => (a.id < b.id ? -1 : 1));

it('opens with every record as it was, and can write, undo and back up', async () => {
  const e = await updated();
  expect(inOrder(e.allRecords())).toEqual(inOrder(saved));
  expect(e.readOnly).toBe(false);
  expect((await bring(e, old())).r.status).toBe('noop');
  const setting = e.actions().find((a) => a.type !== 'undo' && !a.undoneBy)!;
  expect((await e.undo(setting.id)).status).toBe('saved');
  expect((await e.commit({ type: 'water.log', label: 'w', ops: [water('new', 300)] })).status).toBe('saved');
  const b = await parseBackup(JSON.stringify(await exportBackup(e)));
  expect(b.ok && b.backup.records).toHaveLength(saved.length + 1);
  e.close();
});

it('goes on with the watch where that build stopped', async () => {
  const e = await updated(), asked: ReadWindow[] = [];
  let kept: WatchKept = { ...FRESH, ...left.watch };
  const done = await syncWatch(e, { state: () => ({ supported: true, reads: [...WATCH_KINDS], history: true }), kept: () => kept, keep: (k) => { kept = k; }, going: () => true, forgetNotes: () => {}, write: async () => {},
    read: async (w) => { asked.push(w); return { ...w, kinds: Object.fromEntries(WATCH_KINDS.map((k) => [k, 'ok'])), points: [], days: [], weights: [], sleep: [], workouts: [] }; } });
  expect(done).toBe(true);
  expect(asked[1].to).toBe(left.watch.backTo);
  expect(kept.backDone).toBe(true);
  expect(inOrder(e.allRecords())).toEqual(inOrder(saved));
  e.close();
});
