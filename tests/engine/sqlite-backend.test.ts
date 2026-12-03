/**
 * The whole engine suite again, on SQLite instead of IndexedDB: the phone app keeps the data in SQLite (src/engine/
 * sqlite.ts), so every rule the web app's data follows must hold there too.
 *
 * How: `idbStore` is swapped for a SQLite store (Node's built-in node:sqlite, in memory). Each fake IndexedDB the tests
 * make gets its own SQLite databases, one per name, so closing and reopening "the same database" finds the same data.
 * Then the engine's test files are loaded here, so their tests run a second time against SQLite.
 * Left out: isolation.test.ts, which is about IndexedDB itself (old Aven's databases, deleting by name).
 */
import { vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import type { Sql, SqlQuery } from '../../src/engine/sqlite';
import { diskFullFault } from './helpers';

/** node:sqlite behind the same three calls the phone's expo-sqlite adapter gives. One transaction at a time. */
function nodeSql(db: DatabaseSync): Sql {
  let queue: Promise<unknown> = Promise.resolve();
  const q: SqlQuery = {
    async run(sql, params) {
      // a test's "disk full": fail the way SQLite really does, before anything is written
      const table = /^INSERT OR REPLACE INTO (\w+)/.exec(sql)?.[1];
      if (table && diskFullFault.when?.(table)) throw new Error('database or disk is full');
      db.prepare(sql).run(...params);
    },
    async all(sql, params) { return db.prepare(sql).all(...params) as Record<string, unknown>[]; },
  };
  return {
    async exec(sql) { db.exec(sql); },
    transaction(fn) {
      const go = async () => {
        db.exec('BEGIN IMMEDIATE');
        try { const out = await fn(q); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
      };
      const p = queue.then(go, go);
      queue = p.catch(() => undefined);
      return p;
    },
  };
}

const dbs = new WeakMap<object, Map<string, Sql>>();

vi.mock('../../src/engine/store', async (orig) => {
  const real = await orig<typeof import('../../src/engine/store')>();
  const { sqliteStore } = await import('../../src/engine/sqlite');
  return {
    ...real,
    idbStore: async (idb: IDBFactory, name: string) => {
      let byName = dbs.get(idb);
      if (!byName) dbs.set(idb, (byName = new Map()));
      let sql = byName.get(name);
      if (!sql) byName.set(name, (sql = nodeSql(new DatabaseSync(':memory:'))));
      return sqliteStore(sql, name);
    },
  };
});

await import('./engine.test');
await import('./workout.test');
await import('./backup-import.test');
await import('./backup-file.test');
await import('../app/store.test');
