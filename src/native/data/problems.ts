/**
 * The problem log on the phone (rules and safety: src/engine/problemLog.ts; Android's own crashes: ProblemLog.kt).
 * It catches what nothing else does (errors no code handled, a screen that crashes, a background task that fails) and
 * the failures the app handles quietly. It stays on the phone. Sending is `prepareReport`, which he reads, then
 * `sendReport` with that very text through Android's share sheet: nothing is ever sent by itself.
 * A failure in here never reaches the app.
 */
import { Component, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { requireNativeModule } from 'expo-modules-core';
import { buildReport, problemLog, type Phone, type Place, type ProblemStore } from '../../engine/problemLog';

type Native = {
  list(): string[]; read(name: string): string | null; write(name: string, text: string): void; remove(name: string): void; info(): string;
};
let found: Native | null = null;
const native = () => (found ??= requireNativeModule<Native>('AvenProblems'));

const store: ProblemStore = {
  list: () => native().list(),
  read: (name) => native().read(name),
  write: (name, text) => native().write(name, text),
  remove: (name) => native().remove(name),
};
const log = problemLog(store, Date.now);

/** A failure the app handled itself but he would want looked at. Never throws. */
export const noteProblem = (where: Place, thrown?: unknown) => log.note('error', where, thrown);

export type Report = { text: string; count: number };

/** The report as it would be sent, for him to read first. Null when there is nothing to report. */
export function prepareReport(): Report | null {
  try {
    log.flush();
    const phone: Phone = {};
    try {
      const c = Platform.constants as { Release?: string; Model?: string };
      phone.android = c.Release;
      phone.model = c.Model;
      Object.assign(phone, JSON.parse(native().info()) as Phone);
    } catch { /* the report still says what failed */ }
    return buildReport(store, phone, Date.now());
  } catch {
    return null;
  }
}

/**
 * The folder for the file handed to the share sheet: only the newest is kept, under a new name each time, so an app
 * given an older one never sees a newer report.
 */
const sharing = () => new Directory(Paths.cache, 'problem-reports');

/**
 * Only from his tap on "Send": the share sheet with exactly the text he saw. He picks where it goes, or closes it, so
 * true means the sheet opened, not that anything was sent (the log is not emptied for it).
 */
let handing = false;
export async function sendReport(report: Report): Promise<boolean> {
  if (handing) return false; // a second tap must not take away the file the first is handing over
  handing = true;
  try {
    const dir = sharing();
    if (dir.exists) dir.delete();
    dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, `aven2-problem-report-${Date.now()}.txt`);
    await file.write(report.text);
    await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: 'Send a report' });
    return true;
  } catch {
    return false;
  } finally {
    handing = false;
  }
}

export function forgetProblems(): void {
  log.clear();
  try { if (sharing().exists) sharing().delete(); } catch { /* the system clears the cache anyway */ }
}

/**
 * Around the whole app: React hands a screen's crash past the handler below, so it is noted here and thrown on, and
 * the app then does what it did before. It draws nothing of its own, except around a part that can be left out: with
 * `instead`, only that part is drawn differently and the app goes on.
 */
export class ProblemWatch extends Component<{ children?: ReactNode; instead?: ReactNode }, { failed?: { error: unknown } }> {
  state: { failed?: { error: unknown } } = {};
  static getDerivedStateFromError(error: unknown) {
    log.note('render', 'screen', error, true);
    return { failed: { error } };
  }
  render() {
    if (this.state.failed) { if (this.props.instead === undefined) throw this.state.failed.error; return this.props.instead; }
    return this.props.children;
  }
}

/** Runs as this file is first imported (index.ts, before the app's own code), so a crash while loading is caught too. */
function watch() {
  try {
    const before = ErrorUtils.getGlobalHandler();
    ErrorUtils.setGlobalHandler((error, isFatal) => {
      log.note(isFatal ? 'crash' : 'error', 'anywhere', error, isFatal);
      before(error, isFatal);
    });
  } catch { /* the app runs as before */ }
  try {
    // release builds say nothing about a failed background task; development builds have React Native's own warning
    if (!__DEV__) {
      (globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: (o: object) => void } }).HermesInternal
        ?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id: number, error: unknown) => log.note('promise', 'anywhere', error) });
    }
  } catch { /* as before */ }
  try {
    AppState.addEventListener('change', (s) => { if (s !== 'active') log.flush(); });
  } catch { /* as before */ }
}
watch();
