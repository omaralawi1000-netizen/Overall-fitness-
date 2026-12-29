/**
 * The engine's data in SQLite, for the phone app (React Native has no IndexedDB). Same four stores and the same
 * all-or-nothing transactions as IndexedDB (store.ts). Each value is kept as JSON text, like a backup file.
 *
 * It talks to SQLite through `Sql`, three small calls, so the same code runs on the phone (expo-sqlite, in
 * src/native) and in the tests (Node's built-in node:sqlite, tests/engine/sqlite-backend.test.ts).
 */
import type { Store, StoreName, Tx } from './store';

/**
 * One open SQLite database. `transaction` runs `fn` inside BEGIN … COMMIT, or ROLLBACK if it throws, and rethrows the
 * error `fn` threw (not a later "no transaction is active" from the ROLLBACK, when SQLite already rolled back).
 */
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

/**
 * An index over the workout each slot and set belongs to, read out of the saved JSON by SQLite itself, so a workout's
 * own rows are found without reading the rest of history (docs/engine/DATA-MODEL.md, "Speed as the data grows"). It is
 * part of the database, not of the data: nothing saved changes, SQLite keeps it up to date on every write (an older app
 * version's writes too), and dropping it loses nothing. Only rows that belong to a workout are in it.
 */
const SESSION_INDEX = `CREATE INDEX IF NOT EXISTS records_session ON records (json_extract(v, '$.sessionId')) WHERE json_extract(v, '$.sessionId') IS NOT NULL;`;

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
  // A SQLite without JSON (or a row it can't read as JSON) can't build the index: then a workout's rows are found by
  // reading all records, as before, and nothing else changes.
  let sessionIndex = true;
  try { await sql.exec(SESSION_INDEX); } catch { sessionIndex = false; }
  // One transaction at a time: SQLite has one writer, and the engine's reads must not land inside another's write.
  let queue: Promise<unknown> = Promise.resolve();
  return {
    tx<T>(stores: StoreName[], mode: 'readonly' | 'readwrite', fn: (t: Tx) => Promise<T>): Promise<T> {
      const run = () => sql.transaction(async (q) => {
        // Statements run one after another, and the first failure stops the rest. SQLite may roll a transaction back
        // by itself on some errors (a full disk among them); a statement sent after that would run outside it and be
        // kept on its own (found by Codex, 3 Dec). So after a failure nothing more is sent, and the caller sees it.
        // `failed` is a flag of its own, so even an empty error (throw undefined) stops the rest
        let failed = false;
        let broken: unknown;
        const fail = (e: unknown) => { if (!failed) { failed = true; broken = e; } };
        let chain: Promise<unknown> = Promise.resolve();
        const step = <R>(s: StoreName, write: boolean, f: () => Promise<R>): Promise<R> => {
          const p = chain.then(() => {
            if (failed) throw broken;
            // the same rules IndexedDB enforces by itself
            if (!stores.includes(s)) throw new Error(`${s} is not part of this transaction`);
            if (write && mode === 'readonly') throw new Error(`A read-only transaction can't change ${s}`);
            return f();
          }).catch((e: unknown) => { fail(e); throw e; });
          chain = p.catch(() => undefined);
          return p;
        };
        const t: Tx = {
          get: (s, k) => step(s, false, async () => {
            const rows = await q.all(`SELECT v FROM ${s} WHERE ${TABLES[s].key} = ?`, [k]);
            return rows.length ? JSON.parse(rows[0].v as string) : undefined;
          }),
          getAll: (s) => step(s, false, async () => {
            const rows = await q.all(`SELECT v FROM ${s} ORDER BY ${TABLES[s].order}`, []);
            return rows.map((r) => JSON.parse(r.v as string));
          }),
          put: (s, v, k) => step(s, true, async () => {
            const table = TABLES[s];
            const key = k ?? (v as { id?: unknown } | null)?.id;
            if (typeof key !== 'string') throw new Error(`Saving to ${s} needs a text key`);
            const text = encode(v);
            if (table.extra) await q.run(`INSERT OR REPLACE INTO ${s} (${table.key}, at, v) VALUES (?, ?, ?)`, [key, table.extra(v as Record<string, unknown>), text]);
            else await q.run(`INSERT OR REPLACE INTO ${s} (${table.key}, v) VALUES (?, ?)`, [key, text]);
          }),
          delete: (s, k) => step(s, true, async () => { await q.run(`DELETE FROM ${s} WHERE ${TABLES[s].key} = ?`, [k]); }),
          recentActions: (n) => step('actions', false, async () => {
            if (n <= 0) return [];
            // the n-th newest moment, then everything from that moment on (ties included), oldest first
            const edge = await q.all('SELECT at FROM actions ORDER BY at DESC, id DESC LIMIT 1 OFFSET ?', [n - 1]);
            const rows = edge.length
              ? await q.all('SELECT v FROM actions WHERE at >= ? ORDER BY at, id', [edge[0].at as number])
              : await q.all('SELECT v FROM actions ORDER BY at, id', []);
            return rows.map((r) => JSON.parse(r.v as string));
          }),
          workoutParts: (sessionId) => step('records', false, async () => {
            const rows = sessionIndex
              ? await q.all(`SELECT v FROM records WHERE json_extract(v, '$.sessionId') = ?`, [sessionId])
              : await q.all('SELECT v FROM records', []);
            return rows.map((r) => JSON.parse(r.v as string))
              .filter((r: { kind?: unknown; sessionId?: unknown }) => (r.kind === 'slot' || r.kind === 'set') && r.sessionId === sessionId);
          }),
        };
        let out: T;
        try { out = await fn(t); } catch (e) {
          // The caller gave up with statements still queued: none of them may run, and the one running must finish
          // before the ROLLBACK, or it would land outside the transaction and be kept (Codex, 3 Dec).
          fail(e);
          await chain;
          throw e;
        }
        await chain;
        if (failed) throw broken; // a failed statement the caller didn't wait for still fails the whole transaction
        return out;
      });
      const p = queue.then(run, run);
      queue = p.catch(() => undefined);
      return p;
    },
    close() { /* the app owns the database handle and closes it */ },
  };
}
