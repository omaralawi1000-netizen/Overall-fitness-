/**
 * The data check the placeholder screen runs on every launch, on the phone itself: the shared engine on the phone's
 * SQLite, in a throwaway database (never the real one). It proves what the PC tests can't: Hermes runs the engine,
 * a saved change survives reopening the file, and a backup's checksum works. Removed when the real screens arrive.
 */
import * as SQLite from 'expo-sqlite';
import { Engine } from '../../engine/engine';
import { sqliteStore } from '../../engine/sqlite';
import { exportBackup, parseBackup } from '../../engine/backup';
import { dayKeyAt } from '../../engine/time';
import type { NewRecord } from '../../engine/plan';
import { openSql } from './expoSql';

const FILE = 'a2-selftest.db';
const NAME = 'a2.selftest';

export async function dataSelfTest(): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  const check = (label: string, ok: boolean) => { lines.push(`${ok ? '✓' : '✗'} ${label}`); return ok; };
  try {
    await SQLite.deleteDatabaseAsync(FILE).catch(() => undefined);
    const tz = 'Europe/Copenhagen';
    const day = dayKeyAt(Date.now(), tz);
    let ok = check(`time zones (${day})`, /^\d{4}-\d{2}-\d{2}$/.test(day));

    const sql = await openSql(FILE);
    const e = await Engine.open({ name: NAME, store: await sqliteStore(sql, NAME), tz: () => tz });
    const t0 = Date.now();
    const r = await e.commit({ type: 'x', label: 'Water 250 ml', ops: [{ op: 'create', record: { id: 'w1', kind: 'water', ml: 250, day } as NewRecord }] });
    const ms = Date.now() - t0;
    ok = check(`save (${ms} ms)`, r.status === 'saved' && e.get('w1') !== undefined) && ok;

    // a second engine on the same file, like the app starting again
    const again = await Engine.open({ name: NAME, store: await sqliteStore(await openSql(FILE), NAME), tz: () => tz });
    ok = check('still there after reopening', (again.get('w1') as { ml?: number } | undefined)?.ml === 250) && ok;

    const undone = await again.undo(r.action!.id);
    ok = check('undo', undone.status === 'saved' && again.all('water').length === 0) && ok;

    const parsed = await parseBackup(JSON.stringify(await exportBackup(again)));
    ok = check('backup and checksum', parsed.ok) && ok;
    return { ok, lines };
  } catch (err) {
    lines.push(`✗ ${(err as Error)?.message ?? String(err)}`);
    return { ok: false, lines };
  }
}
