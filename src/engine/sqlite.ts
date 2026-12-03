/**
 * The engine's data in SQLite, for the phone app (React Native has no IndexedDB). Same four stores and the same
 * all-or-nothing transactions as IndexedDB (store.ts). Each value is kept as JSON text, like a backup file.
 *
 * It talks to SQLite through `Sql`, three small calls, so the same code runs on the phone (expo-sqlite, in
 * src/native) and in the tests (Node's built-in node:sqlite, tests/engine/sqlite-backend.test.ts).
 */
import type { Store, StoreName, Tx } from './store';

/** One open SQLite database. `transaction` runs `fn` inside BEGIN … COMMIT, or ROLLBACK if it throws. */
export interface Sql {
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (q: SqlQuery) => Promise<T>): Promise<T>;
}
export interface SqlQuery {
  run(sql: string, params: SqlParam[]): Promise<void>;
  all(sql: string, params: SqlParam[]): Promise<Record<string, unknown>[]>;
}
type SqlParam = string | number | null;

const TABLES: Record<StoreName, { key: string; order: string; extra?: (v: Record<string, unknown>) => SqlParam }> = {
  records: { key: 'id', order: 'id' },
  // IndexedDB reads actions through its 'at' index: by time, then by id
  actions: { key: 'id', order: 'at, id', extra: (v) => (typeof v.at === 'number' ? v.at : 0) },
  meta: { key: 'key', order: 'key' },
  snapshots: { key: 'id', order: 'id' },
};

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS actions (id TEXT PRIMARY KEY NOT NULL, at REAL NOT NULL, v TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS actions_at ON actions (at, id);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS snapshots (id TEXT PRIMARY KEY NOT NULL, v TEXT NOT NULL);
`;

/** JSON keeps what a backup keeps. A value JSON can't hold (undefined at the top) is refused, never silently changed. */
function encode(v: unknown): string {
  const s = JSON.stringify(v);
  if (s === undefined) throw new Error('Aven 2 can only save plain data');
  return s;
}

/** Open (and if new, set up) the engine's tables. `name` must start with a2, like every Aven 2 database. */
export async function sqliteStore(sql: Sql, name: string): Promise<Store> {
  if (!name.startsWith('a2')) throw new Error('Aven 2 only opens a2 databases');
  await sql.exec(SCHEMA_SQL);
  // One transaction at a time: SQLite has one writer, and the engine's reads must not land inside another's write.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    tx<T>(_stores: StoreName[], _mode: 'readonly' | 'readwrite', fn: (t: Tx) => Promise<T>): Promise<T> {
      const run = () => sql.transaction(async (q) => {
        const t: Tx = {
          async get(s, k) {
            const rows = await q.all(`SELECT v FROM ${s} WHERE ${TABLES[s].key} = ?`, [k]);
            return rows.length ? JSON.parse(rows[0].v as string) : undefined;
          },
          async getAll(s) {
            const rows = await q.all(`SELECT v FROM ${s} ORDER BY ${TABLES[s].order}`, []);
            return rows.map((r) => JSON.parse(r.v as string));
          },
          async put(s, v, k) {
            const table = TABLES[s];
            const key = k ?? (v as { id?: unknown } | null)?.id;
            if (typeof key !== 'string') throw new Error(`Saving to ${s} needs a text key`);
            const text = encode(v);
            if (table.extra) await q.run(`INSERT OR REPLACE INTO ${s} (${table.key}, at, v) VALUES (?, ?, ?)`, [key, table.extra(v as Record<string, unknown>), text]);
            else await q.run(`INSERT OR REPLACE INTO ${s} (${table.key}, v) VALUES (?, ?)`, [key, text]);
          },
          async delete(s, k) { await q.run(`DELETE FROM ${s} WHERE ${TABLES[s].key} = ?`, [k]); },
        };
        return fn(t);
      });
      const p = queue.then(run, run);
      queue = p.catch(() => undefined);
      return p;
    },
    close() { /* the app owns the database handle and closes it */ },
  };
}
