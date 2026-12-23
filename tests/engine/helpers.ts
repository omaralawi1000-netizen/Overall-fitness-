import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import type { NewRecord, Op } from '../../src/engine/plan';

export const TZ = 'Europe/Copenhagen';
/** A clock the test moves by hand. */
export function clock(start = Date.parse('2026-11-02T10:00:00+01:00')) {
  let t = start;
  return { now: () => t, tick: (ms: number) => { t += ms; }, set: (v: number) => { t = v; } };
}
let n = 0;
export async function fresh(o: { idb?: IDBFactory; name?: string; c?: ReturnType<typeof clock> } = {}) {
  const idb = o.idb ?? new IDBFactory();
  const c = o.c ?? clock();
  const name = o.name ?? `a2.test${n++}`;
  const e = await Engine.open({ idb, name, now: c.now, tz: () => TZ });
  return { e, idb, c, name };
}
export const water = (id: string, ml: number, day = '2026-11-02'): Op => ({ op: 'create', record: { id, kind: 'water', ml, day } as NewRecord });

/** Which store's writes fail as "disk full" right now. Read by the SQLite test backend (sqlite-backend.test.ts). */
export const diskFullFault: { when: ((store: string) => boolean) | null } = { when: null };
/**
 * Make writes fail as a full disk, the way each backend really reports it: IndexedDB throws QuotaExceededError,
 * SQLite "database or disk is full". Returns the undo.
 */
export async function diskFull(when: (store: string) => boolean = () => true): Promise<() => void> {
  const { IDBObjectStore } = await import('fake-indexeddb');
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof put>) {
    if (when(this.name)) throw new DOMException('disk full', 'QuotaExceededError');
    return put.apply(this, a);
  };
  diskFullFault.when = when;
  return () => { IDBObjectStore.prototype.put = put; diskFullFault.when = null; };
}
