/**
 * The engine's side of the live workout (MASTER-PLAN.md 2.2): whenever the app opens or comes back to the front, it
 * asks the core to repair what it shows, then records the core's accepted lines into history, in order, exactly once
 * (src/contracts/record.ts). A line that can't be recorded is parked and stops its workout there; nothing is skipped.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as core from '../modules/aven-core';
import { recordedBefore, recordJournal, type Recorded } from '../../contracts/record';
import { deviceTz } from '../../engine/time';
import { appEngine } from './db';
import { noteProblem } from './problems';

let running: Promise<Recorded> | null = null;
let startedAt = 0;
/** Test builds: each step of a run in the log, so a run that stalls shows where (S1b). */
const trace = (what: string) => { if (core.isTestBuild()) console.log(`[aven-core] ${what} (${Date.now() - startedAt} ms)`); };

/**
 * Record what the core has saved. One run at a time; a second call waits for the first.
 * The run is marked as going before its first step and cleared after it settles: a run with nothing to record ends
 * without waiting, and clearing inside it would come before the mark, leaving every later run of that process
 * waiting on the empty one (S1b, swipe from recents, where the app's process lives on).
 */
export function recordCore(): Promise<Recorded> {
  if (running) { trace('a run is already going; waiting for it'); return running; }
  startedAt = Date.now();
  const run = recordOnce();
  running = run;
  const clear = () => { if (running === run) running = null; };
  run.then(clear, clear);
  return run;
}

async function recordOnce(): Promise<Recorded> {
  core.repair('app');
  const { lines, unreadable } = core.unrecorded();
  trace(`run: ${lines.length} unrecorded lines`);
  if (!lines.length && !unreadable) return {};
  // rehearsal builds only: E9c's deliberately blocked line stays unrecorded while this file is there (data-proof.mjs)
  if (process.env.EXPO_PUBLIC_AVEN_PROOF === '1' && new File(Paths.document, 'proof', 'hold-recording').exists) { trace('held for the rehearsal'); return {}; }
  const e = await appEngine();
  trace('run: history open');
  // the core hands over only what it hasn't been told is recorded: the line before each workout's first is in history
  const done = await recordJournal(e, lines, { tz: deviceTz(), after: recordedBefore(lines) });
  for (const [workoutId, r] of Object.entries(done)) if (r.through > 0) core.markRecorded(workoutId, r.through);
  if (core.isTestBuild()) console.log(`[aven-core] recorded ${JSON.stringify({ done, unreadable, history: historyOf(e, Object.keys(done)) })}`);
  return done;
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
    const go = (why: string) => {
      trace(`asked to record: ${why}`);
      void recordCore().catch((err) => {
        console.warn(`[aven-core] recording failed: ${String(err)}`);
        noteProblem('live-workout', err);
      });
    };
    go('opened');
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') go('back in front'); });
    return () => sub.remove();
  }, []);
}
