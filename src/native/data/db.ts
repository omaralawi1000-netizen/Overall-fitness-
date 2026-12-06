/**
 * The app's one real database: Omar's data, in the phone's SQLite (aven2.db), opened once and shared by every screen.
 * The test databases (selfTest.ts) are separate files and never touch it.
 */
import { DB_NAME, Engine } from '../../engine/engine';
import { sqliteStore } from '../../engine/sqlite';
import { openSql } from './expoSql';

let opening: Promise<Engine> | null = null;
export function appEngine(): Promise<Engine> {
  const p = (opening ??= (async () => Engine.open({ name: DB_NAME, store: await sqliteStore(await openSql('aven2.db'), DB_NAME) }))());
  p.catch(() => { opening = null; });
  return p;
}
