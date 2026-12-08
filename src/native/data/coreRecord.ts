/**
 * The engine's side of the live workout (MASTER-PLAN.md 2.2): whenever the app opens or comes back to the front, it
 * asks the core to repair what it shows, then records the core's accepted lines into history, in order, exactly once
 * (src/contracts/record.ts). A line that can't be recorded is parked and stops its workout there; nothing is skipped.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as core from '../modules/aven-core';
import { recordJournal, type Recorded } from '../../contracts/record';
import { deviceTz } from '../../engine/time';
import { appEngine } from './db';

let running: Promise<Recorded> | null = null;

/** Record what the core has saved. One run at a time; a second call waits for the first. */
export function recordCore(): Promise<Recorded> {
  running ??= (async () => {
    try {
      core.repair('app');
      const { lines, unreadable } = core.unrecorded();
      if (!lines.length && !unreadable) return {};
      const e = await appEngine();
      const done = await recordJournal(e, lines, { tz: deviceTz() });
      for (const [workoutId, r] of Object.entries(done)) if (r.through > 0) core.markRecorded(workoutId, r.through);
      if (core.isTestBuild()) console.log(`[aven-core] recorded ${JSON.stringify({ done, unreadable, history: historyOf(e, Object.keys(done)) })}`);
      return done;
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Test builds: each workout as history holds it, for the S1c proof to compare with the core's journal. */
function historyOf(e: Awaited<ReturnType<typeof appEngine>>, workoutIds: string[]) {
  const all = e.allRecords();
  return workoutIds.map((id) => {
    const session = all.find((r) => r.id === id) as { state?: string } | undefined;
    const sets = all.filter((r) => r.kind === 'set' && (r as { sessionId?: string }).sessionId === id && !r.deleted)
      .map((r) => { const s = r as unknown as { id: string; slotId: string; order: number; done?: unknown }; return { id: s.id, slotId: s.slotId, order: s.order, done: s.done ?? null }; });
    return { id, state: session?.state ?? null, sets };
  });
}

/** At the app's root, once: record on open and each time the app comes back to the front. */
export function useCoreRecord() {
  useEffect(() => {
    const go = () => void recordCore().catch((err) => console.warn(`[aven-core] recording failed: ${String(err)}`));
    go();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') go(); });
    return () => sub.remove();
  }, []);
}
