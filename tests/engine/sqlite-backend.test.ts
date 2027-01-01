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
import type { Sql } from '../../src/engine/sqlite';
import { nodeSql } from './node-sql';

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
await import('./settings.test');
await import('./workout.test');
await import('./backup-import.test');
await import('./reimport.test');
await import('./reimport-edges.test');
await import('./backup-file.test');
await import('./take-back.test');
await import('../app/store.test');
await import('./history-reads.test');
await import('./undo.test');
await import('./log.test');
await import('./log-workout.test');
await import('./week.test');
await import('./routines.test');
await import('../contracts/record.test');
