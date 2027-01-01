/**
 * The phone's SQLite (expo-sqlite) behind the three calls src/engine/sqlite.ts needs. Each engine transaction runs
 * on its own exclusive connection, so nothing else can read or write halfway through it.
 */
import { Directory, Paths } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';
import type { Sql } from '../../engine/sqlite';

/**
 * The folder all databases lie in, made here before any of them opens. On the very first opening after an install the
 * settings and the records open in the same moment, and expo-sqlite fails the one that finds the folder just made by the
 * other: every page then stood empty until Aven was closed and opened again (GitHub's phone, 24 Dec).
 */
function makeFolder() {
  try { new Directory(Paths.document, 'SQLite').create({ idempotent: true }); } catch { /* it is there by now, or opening says what is wrong */ }
}

export async function openSql(file: string): Promise<Sql> {
  makeFolder();
  const db = await SQLite.openDatabaseAsync(file);
  // WAL: a crash mid-write never leaves a half-written file, and reads don't wait on writes
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
  return {
    exec: (sql) => db.execAsync(sql),
    async transaction(fn) {
      let out: Awaited<ReturnType<typeof fn>> | undefined;
      let inner: unknown;
      try {
        await db.withExclusiveTransactionAsync(async (txn) => {
          try {
            out = await fn({
              async run(sql, params) { await txn.runAsync(sql, params); },
              all: (sql, params) => txn.getAllAsync<Record<string, unknown>>(sql, params),
            });
          } catch (e) { inner = e; throw e; }
        });
      } catch (e) {
        // After a full disk SQLite may already have rolled back, and the ROLLBACK then fails on its own: report the
        // first error (the full disk), so the app says the right thing.
        throw inner ?? e;
      }
      return out as Awaited<ReturnType<typeof fn>>;
    },
  };
}
