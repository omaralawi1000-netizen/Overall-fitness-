/**
 * Node's built-in SQLite (node:sqlite) behind the same three calls the phone's expo-sqlite adapter gives
 * (src/native/data/expoSql.ts). One transaction at a time, like the phone.
 *
 * A test's "disk full" (helpers.ts) fails the way SQLite can really fail: it rolls the whole transaction back by itself
 * and then reports the error, so anything sent after it would run outside the transaction (sqlite.org, "Response To
 * Errors Within A Transaction"). The ROLLBACK after it then has nothing to roll back, and the first error is reported.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { Sql, SqlQuery } from '../../src/engine/sqlite';
import { diskFullFault } from './helpers';

export function nodeSql(db: DatabaseSync): Sql {
  let queue: Promise<unknown> = Promise.resolve();
  const q: SqlQuery = {
    async run(sql, params) {
      const table = /^INSERT OR REPLACE INTO (\w+)/.exec(sql)?.[1];
      if (table && diskFullFault.when?.(table)) {
        if (db.isTransaction) db.exec('ROLLBACK');
        throw new Error('database or disk is full');
      }
      db.prepare(sql).run(...params);
    },
    async all(sql, params) { return db.prepare(sql).all(...params) as Record<string, unknown>[]; },
  };
  return {
    async exec(sql) { db.exec(sql); },
    transaction(fn) {
      const go = async () => {
        db.exec('BEGIN IMMEDIATE');
        try { const out = await fn(q); db.exec('COMMIT'); return out; } catch (e) {
          if (db.isTransaction) db.exec('ROLLBACK');
          throw e;
        }
      };
      const p = queue.then(go, go);
      queue = p.catch(() => undefined);
      return p;
    },
  };
}
