/**
 * The open workout on the lock screen (docs/workout.md, "When the phone is locked"): keeps the phone's own part, the
 * workout core, in step with the saved workout. What is tapped in Aven is saved first and handed over; what is tapped on
 * the lock screen or the watch is saved there first and recorded into history from here. The rules of that, and how
 * nothing is ever lost or counted twice, are src/contracts/live.ts; this only says when.
 */
import { useEffect } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { liveSync, openWorkout, type CorePort } from '../../contracts/live';
import type { Engine } from '../../engine/engine';
import { deviceTz } from '../../engine/time';
import { APP_LANG } from '../lang';
import * as core from '../modules/aven-core';
import { toast } from '../nav';
import { t } from '../screens/train/words';
import { appEngine } from './db';
import { noteProblem } from './problems';

const fault = (why: string) => {
  console.warn(`[aven-core] ${why}`);
  noteProblem('live-workout', new Error(why));
};

/** Reads the phone's own part again; set once the saved workouts are open. */
let takeIn: () => Promise<void> = async () => {};
/** A set logged on the lock screen that isn't in history yet: a moment at most, unless saving fails (the phone is full). */
export const setsWaiting = (workoutId: string) => core.available && core.unrecorded().lines.some((l) => l.workoutId === workoutId && l.command === 'set.done');
/** Bring them in now. False: they still can't be saved. */
export async function bringInSets(workoutId: string): Promise<boolean> { await takeIn(); return !setsWaiting(workoutId); }

/** At the app's root, once. Nothing is said before the saved workouts are open: "no workout" must never be a guess. */
export function useLiveWorkout() {
  useEffect(() => {
    if (!core.available) return; // before Android 10
    let gone = false;
    let e: Engine | null = null;
    let soon = false;
    let stop: (() => void) | undefined;
    let sync = (_look: boolean) => {};
    void appEngine().then((opened) => {
      if (gone) return;
      e = opened;
      const live = liveSync(opened, core.isTestBuild() ? traced(opened) : core, { tz: deviceTz, lang: APP_LANG, now: Date.now, fault });
      sync = (look) => { if (!held()) void live.sync(look); };
      takeIn = () => live.sync(true);
      // once for a burst of changes, and in the same breath as the tap: React Native's timers stop when the screen locks
      stop = opened.subscribe(() => { if (!soon) { soon = true; queueMicrotask(() => { soon = false; if (!gone) sync(false); void askOnce(opened); }); } });
      sync(true);
      void askOnce(opened);
    }, (why) => fault(`waiting for the saved workouts: ${String(why)}`));
    const taps = core.onSaved(() => sync(true));
    const front = AppState.addEventListener('change', (s) => { if (s === 'active' && e) { sync(true); void askOnce(e); } });
    return () => { gone = true; stop?.(); taps.remove(); front.remove(); };
  }, []);
}

const asked = new Set<string>();
/** Android's own question, may Aven send notifications, asked when the answer matters: a workout is open, or a reminder is
 *  set. Android itself stops asking after two refusals. Without a yes a short note says what is missing (`off`), at most
 *  once each time Aven starts. */
export async function mayNotify(off: 'alertsOff' | 'reminderOff'): Promise<boolean> {
  if (asked.has(off) || AppState.currentState !== 'active' || Platform.OS !== 'android' || Platform.Version < 33) return false;
  asked.add(off);
  const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => null);
  if (answer && answer !== PermissionsAndroid.RESULTS.GRANTED) toast(t(APP_LANG, off), () => void Linking.openSettings(), t(APP_LANG, 'turnOn'));
  return answer === PermissionsAndroid.RESULTS.GRANTED;
}
const askOnce = async (e: Engine) => { if (openWorkout(e.allRecords()) && await mayNotify('alertsOff')) liveBarOnce(); };

const LIVE_BAR_TOLD = 'a2:liveBarTold';
/** A OnePlus shows no app in its live bar until its owner turns that app on, and no app can read whether he has (tried both
 *  ways on the phone, 23 Dec). So it is said once, ever; the note stays until he taps it or swipes it away. */
function liveBarOnce() {
  if (Platform.OS !== 'android' || Platform.Version < 36 || Platform.constants.Manufacturer.toLowerCase() !== 'oneplus') return;
  const kept = new SQLiteStorage('aven2-settings.db');
  if (kept.getItemSync(LIVE_BAR_TOLD)) return;
  kept.setItemSync(LIVE_BAR_TOLD, '1');
  toast(t(APP_LANG, 'liveBar'), () => { if (!core.openLiveBarSettings()) void Linking.openSettings(); }, t(APP_LANG, 'turnOn'), { sticky: true });
}

/** Rehearsal builds only: E9c's deliberately blocked line stays unrecorded while this file is there (data-proof.mjs). */
const held = () => process.env.EXPO_PUBLIC_AVEN_PROOF === '1' && new File(Paths.document, 'proof', 'hold-recording').exists;

/** Test builds: what went into history, in the log, for the proofs to compare with the core's journal (core-proof.mjs). */
const traced = (e: Engine): CorePort => ({
  ...core,
  async recorded(workoutId, through) {
    await core.recorded(workoutId, through);
    const all = e.allRecords();
    const session = all.find((r) => r.id === workoutId) as { state?: string } | undefined;
    const sets = all.filter((r) => r.kind === 'set' && !r.deleted && (r as { sessionId?: string }).sessionId === workoutId)
      .map((r) => { const s = r as unknown as { id: string; slotId: string; order: number; done?: unknown }; return { id: s.id, slotId: s.slotId, order: s.order, done: s.done ?? null }; });
    console.log(`[aven-core] recorded ${JSON.stringify({ done: { [workoutId]: { through } }, history: [{ id: workoutId, state: session?.state ?? null, sets }] })}`);
  },
});
