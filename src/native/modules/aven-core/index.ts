/**
 * The live workout's native core, from the app's side (docs/native-app.md, "Stage 0, checkpoint 2"). Every call goes
 * to the core's own process and back, synchronously. The core decides; this only carries requests and reads what it
 * saved. Formats: src/contracts/journal.ts (lines, state) and src/contracts/commands.ts (requests, answers).
 */
import { requireNativeModule } from 'expo-modules-core';
import type { CommandRequest } from '../../../contracts/commands';
import { readLine, readState, type CoreAnswer, type CoreState, type JournalLine } from '../../../contracts/journal';

const native = requireNativeModule<{ call(method: string, arg: string | null): string | null; isTestBuild(): boolean }>('AvenCore');

const call = (method: string, arg: string | null = null): unknown => {
  const text = native.call(method, arg);
  return text == null ? null : JSON.parse(text);
};

/** Send one request. The phone's clocks are filled in by the core when left out. */
export const send = (request: Omit<CommandRequest, 'atWall' | 'atMono'> & { atWall?: number; atMono?: number }) => call('send', JSON.stringify(request)) as CoreAnswer;

/** The core's saved state (null: no workout yet), or why it can't be read. */
export function state(): { ok: true; value: CoreState | null } | { ok: false; why: string } {
  const raw = call('state');
  if (raw == null) return { ok: true, value: null };
  const r = readState(raw);
  return r.ok ? r : { ok: false, why: r.why === 'tooNew' ? 'update Aven' : r.detail };
}

/** The lines not yet in history, in order. A line in a newer format stops its workout there ("update Aven"). */
export function unrecorded(): { lines: JournalLine[]; unreadable: number } {
  const lines: JournalLine[] = [];
  let unreadable = 0;
  for (const raw of (call('unrecorded') as unknown[]) ?? []) {
    const r = readLine(raw);
    if (r.ok) lines.push(r.value); else unreadable++;
  }
  return { lines, unreadable };
}

/** Tell the core which lines are in history now, so it can let them go once the workout is closed. */
export const markRecorded = (workoutId: string, through: number) => call('recorded', JSON.stringify({ workoutId, through }));

/** A way back in: the core compares its alarms and notification with what it saved, and puts them right. */
export const repair = (why: string) => call('repair', why);

export const isTestBuild = () => native.isTestBuild();
