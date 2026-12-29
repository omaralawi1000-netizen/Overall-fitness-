/**
 * Where the engine keeps its data. Two backends behind one small interface:
 * - `idbStore`: IndexedDB (the web app, unchanged since before 3 Dec 2026),
 * - `sqliteStore` (sqlite.ts): SQLite (the phone app; React Native has no IndexedDB).
 *
 * A transaction is all or nothing: if `fn` throws, nothing it wrote is kept. The four stores are the same everywhere:
 * records (by id), actions (by id, read back oldest first), meta (by key), snapshots (by id).
 */
import { done, req } from './util';

export type StoreName = 'records' | 'actions' | 'meta' | 'snapshots';

export interface Tx {
  get(store: StoreName, key: string): Promise<unknown>;
  /** records and snapshots by id; actions oldest first (by time, then id); meta by key */
  getAll(store: StoreName): Promise<unknown[]>;
  /** records, actions and snapshots carry their own `id`; meta needs `key` */
  put(store: StoreName, value: unknown, key?: string): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  /**
   * The newest `n` actions, and every other action saved at the same moment as the oldest of them (so sorting them
   * gives exactly the newest `n` that reading them all would give), oldest first. For the recent-history list.
   */
  recentActions(n: number): Promise<unknown[]>;
  /** The slots and sets of one workout (deleted ones too), without reading the rest of history. */
  workoutParts(sessionId: string): Promise<unknown[]>;
}

export interface Store {
  tx<T>(stores: StoreName[], mode: 'readonly' | 'readwrite', fn: (t: Tx) => Promise<T>): Promise<T>;
  close(): void;
}

const DB_VERSION = 1;

export function openIdb(idb: IDBFactory, name: string): Promise<IDBDatabase> {
  if (!name.startsWith('a2')) throw new Error('Aven 2 only opens a2 databases');
  return new Promise((res, rej) => {
    const r = idb.open(name, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      const recs = db.createObjectStore('records', { keyPath: 'id' });
      recs.createIndex('kind', 'kind');
      db.createObjectStore('actions', { keyPath: 'id' }).createIndex('at', 'at');
      db.createObjectStore('meta');
      db.createObjectStore('snapshots', { keyPath: 'id' }).createIndex('at', 'at');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked by another tab'));
  });
}

/** IndexedDB. Only IndexedDB requests may be awaited inside `fn`, or the browser commits the transaction early. */
export async function idbStore(idb: IDBFactory, name: string): Promise<Store> {
  const db = await openIdb(idb, name);
  db.onversionchange = () => db.close();
  return {
    async tx<T>(stores: StoreName[], mode: 'readonly' | 'readwrite', fn: (t: Tx) => Promise<T>): Promise<T> {
      const tx = db.transaction(stores, mode);
      const finished = done(tx);
      const t: Tx = {
        get: (s, k) => req(tx.objectStore(s).get(k)),
        getAll: (s) => req(s === 'actions' ? tx.objectStore(s).index('at').getAll() : tx.objectStore(s).getAll()),
        put: async (s, v, k) => { await req(k === undefined ? tx.objectStore(s).put(v) : tx.objectStore(s).put(v, k)); },
        delete: async (s, k) => { await req(tx.objectStore(s).delete(k)); },
        recentActions: (n) => new Promise((res, rej) => {
          const out: { at: number }[] = [];
          if (n <= 0) { res(out); return; }
          const r = tx.objectStore('actions').index('at').openCursor(null, 'prev');
          r.onerror = () => rej(r.error);
          r.onsuccess = () => {
            const c = r.result;
            const v = c?.value as { at: number } | undefined;
            if (!c || !v || (out.length >= n && v.at !== out[n - 1].at)) { res(out.reverse()); return; }
            out.push(v);
            c.continue();
          };
        }),
        workoutParts: async (sessionId) => {
          const kind = tx.objectStore('records').index('kind');
          const [slots, sets] = await Promise.all([req(kind.getAll('slot')), req(kind.getAll('set'))]);
          return [...slots, ...sets].filter((r) => (r as { sessionId?: unknown }).sessionId === sessionId);
        },
      };
      let out: T;
      try { out = await fn(t); } catch (e) {
        try { tx.abort(); } catch { /* already over */ }
        await finished.catch(() => undefined);
        throw e;
      }
      await finished;
      return out;
    },
    close: () => db.close(),
  };
}
