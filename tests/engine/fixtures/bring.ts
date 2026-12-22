/** Bringing Jonas's made-up old Aven files in, the way the app does: pick the file, read what it says, bring it in. */
import { bringIn, readBackupFile } from '../../../src/engine/backupFile';
import type { Engine } from '../../../src/engine/engine';
import type { AnyRecord, Plan, Routine, Settings } from '../../../src/engine/model';
import { TZ } from '../helpers';
import { oldData } from './oldBackup';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Any = any;
export const DAY1 = '2026-11-01T12:00:00.000Z', DAY2 = '2026-11-02T08:00:00.000Z', DAY3 = '2026-11-02T08:30:00.000Z';
/** old Aven's data after he changed something there */
export const old = (change: (d: Any) => void = () => {}): Any => { const d = oldData(); change(d); return d; };
export const text = (d: Any, exportedAt: string | null = DAY1) => JSON.stringify({ app: 'aven', v: 1, ...(exportedAt ? { exportedAt } : {}), data: d });

export async function bring(e: Engine, d: Any, exportedAt: string | null = DAY1) {
  const plan = await readBackupFile(e, text(d, exportedAt), { now: e.moment().now, tz: TZ });
  if (!plan.ok) throw new Error(plan.lines.join(' '));
  const r = await bringIn(e, plan);
  return { plan, r, said: plan.lines.join('\n') };
}
export const plan = (e: Engine) => e.get<'plan'>('plan') as Plan;
export const settings = (e: Engine) => e.get<'settings'>('settings') as Settings;
export const push = (e: Engine) => e.get<'routine'>('old:routine:r1') as Routine;
export const edit = (e: Engine, id: string, set: Record<string, unknown>) => e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id, set }] });
export const contents = (rs: AnyRecord[]) => rs.map((r) => { const { rev: _r, updatedAt: _u, stamp: _s, ...x } = r; return x; }).sort((a, b) => (a.id < b.id ? -1 : 1));
