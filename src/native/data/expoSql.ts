/**
 * The phone's SQLite (expo-sqlite) behind the three calls src/engine/sqlite.ts needs. Each engine transaction runs
 * on its own exclusive connection, so nothing else can read or write halfway through it.
 */
import * as SQLite from 'expo-sqlite';
import type { Sql } from '../../engine/sqlite';

export async function openSql(file: string): Promise<Sql> {
  const db = await SQLite.openDatabaseAsync(file);
  // WAL: a crash mid-write never leaves a half-written file, and reads don't wait on writes
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
  return {
    exec: (sql) => db.execAsync(sql),
    async transaction(fn) {
      let out: Awaited<ReturnType<typeof fn>> | undefined;
      await db.withExclusiveTransactionAsync(async (txn) => {
        out = await fn({
          async run(sql, params) { await txn.runAsync(sql, params); },
          all: (sql, params) => txn.getAllAsync<Record<string, unknown>>(sql, params),
        });
      });
      return out as Awaited<ReturnType<typeof fn>>;
    },
  };
}
