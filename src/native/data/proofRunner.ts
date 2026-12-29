/**
 * Emulator rehearsal builds only (build-signed.mjs sets EXPO_PUBLIC_AVEN_PROOF for the test profile or --proof): lets the
 * emulator rehearsals (E8a, E8c, E9a, E9c in tools/native-app/data-proof.mjs) drive the app's real backup paths without
 * tapping through screens. A request file pushed into the app's own folder (proof/request.json) asks for one step: bring
 * a file in the way "Bring in a backup" does, save one out the way the share sheet's file is made, or change one field
 * of one record (E8c's recovery build writing). The answer goes to proof/result.json and the log. While proof/slow-clocks
 * is there, the clocks on screen move every 5 s: Android can't list a screen that changes every second.
 * Builds for Omar's phone are made without it, so this never runs there.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { backupText, exportBackup } from '../../engine/backup';
import { readBackupFile } from '../../engine/backupFile';
import { deviceTz } from '../../engine/time';
import { phoneExtras } from './backupExtras';
import { bringInAll } from './backups';
import { appEngine } from './db';
import { clocks } from '../screens/train/data';

let busy = false;

async function step(): Promise<void> {
  const dir = new Directory(Paths.document, 'proof');
  clocks.slow = new File(dir, 'slow-clocks').exists;
  const req = new File(dir, 'request.json');
  if (busy || !dir.exists || !req.exists) return;
  busy = true;
  let out: Record<string, unknown>;
  const r = JSON.parse(await req.text()) as { id: string; action: 'in' | 'out' | 'edit'; file: string; target?: string; set?: Record<string, unknown> };
  req.delete();
  try {
    const e = await appEngine();
    if (r.action === 'edit') {
      // E8c: the recovery build writes to data a newer build changed (one field of one record, as a screen would)
      const w = await e.commit({ type: 'proof', label: 'Rehearsal edit', ops: [{ op: 'update', id: String(r.target), set: r.set ?? {} }] });
      out = { ok: w.status === 'saved', status: w.status, error: 'error' in w ? String(w.error) : undefined };
    } else if (r.action === 'in') {
      const plan = await readBackupFile(e, await new File(dir, r.file).text(), { now: Date.now(), tz: deviceTz() });
      if (!plan.ok) out = { ok: false, lines: plan.lines };
      else {
        const { r: w, note } = await bringInAll(e, plan);
        out = { ok: w.status === 'saved', status: w.status, kind: plan.kind, writes: plan.writes, lines: plan.lines, note, journal: w.journal };
      }
    } else {
      const b = await exportBackup(e, new Date(), phoneExtras);
      const f = new File(dir, r.file);
      if (f.exists) f.delete();
      f.create();
      await f.write(backupText(b));
      out = { ok: true, records: b.records.length, counts: b.counts, coachKeys: Object.keys(b.extras?.coach ?? {}), journalLines: b.extras?.journal?.lines.length ?? 0 };
    }
  } catch (err) {
    out = { ok: false, error: String(err) };
  } finally {
    busy = false;
  }
  const res = new File(dir, 'result.json');
  if (res.exists) res.delete();
  res.create();
  await res.write(JSON.stringify({ id: r.id, ...out }));
  console.log(`[aven-proof] ${JSON.stringify({ id: r.id, ...out }).slice(0, 2000)}`);
}

/** At the app's root: in a test build, look for a step on open and each time the app comes back to the front. */
export function useProofRunner() {
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_AVEN_PROOF !== '1') return;
    const go = () => void step().catch((err) => console.warn(`[aven-proof] failed: ${String(err)}`));
    go();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') go(); });
    return () => sub.remove();
  }, []);
}
