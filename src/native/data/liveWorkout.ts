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
import { restNow } from '../../engine/training';
import { restLeftMs } from '../../engine/workout';
import { deviceTz } from '../../engine/time';
import { APP_LANG } from '../lang';
import * as core from '../modules/aven-core';
import { coachOpen } from '../coach/open';
import { calm, forgetNote, onNav, toast } from '../nav';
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
  if (asked.has(off) || AppState.currentState !== 'active' || !hasQuestion) return false;
  asked.add(off);
  const answer = await PermissionsAndroid.request(NOTIFY).catch(() => null);
  if (answer && answer !== PermissionsAndroid.RESULTS.GRANTED) toast(t(APP_LANG, off), () => void Linking.openSettings(), t(APP_LANG, 'turnOn'));
  return answer === PermissionsAndroid.RESULTS.GRANTED;
}
const NOTIFY = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS, hasQuestion = Platform.OS === 'android' && Platform.Version >= 33;
/** The same question for the Coach, which says itself how it went (coach/chat.ts `notify`): it counts as the reminder's, so Android isn't asked twice. */
export const notifications = {
  may: async () => !hasQuestion || await PermissionsAndroid.check(NOTIFY),
  ask: async () => {
    if (!hasQuestion) return true;
    asked.add('reminderOff');
    return (await PermissionsAndroid.request(NOTIFY)) === PermissionsAndroid.RESULTS.GRANTED;
  },
};
/** A reminder that was there already (from a backup, or notifications were turned off since): Android's bare question would come out of
 *  nowhere (OnePlus, 27 Dec), so Aven says what it is about, once each time it starts, and asks when he taps. */
export async function reminderNeedsNotify(): Promise<void> {
  if (asked.has('reminderOff') || AppState.currentState !== 'active' || !calm() || coachOpen() || await notifications.may().catch(() => true)) return;
  asked.add('reminderOff');
  toast(t(APP_LANG, 'reminderOff'), () => void notifications.ask().then((yes) => { if (!yes) void Linking.openSettings(); }, () => {}), t(APP_LANG, 'turnOn'));
}
const askOnce = async (e: Engine) => { if (openWorkout(e.allRecords()) && await mayNotify('alertsOff')) liveBarSoon(e); };

const LIVE_BAR = 'a2:liveBarTold';
/**
 * A OnePlus shows no app in its live bar until its owner turns that app on, and no app can read whether he has (tried both
 * ways on the phone, 23 Dec). So Aven says it, in the first rest he gets with nothing open over the screen: then it is about
 * what he sees, and he has the time. It goes by itself, steps aside for the number pad, and never outlives the workout; in
 * a later workout it is said once more, unless he tapped it.
 */
function liveBarSoon(e: Engine) {
  if (Platform.OS !== 'android' || Platform.Version < 36 || Platform.constants.Manufacturer.toLowerCase() !== 'oneplus') return;
  const kept = new SQLiteStorage('aven2-settings.db'), told = kept.getItemSync(LIVE_BAR);
  if (told === '1') return;
  const resting = () => { const w = openWorkout(e.allRecords()), left = w && w.state !== 'paused' ? restLeftMs(restNow(e.allRecords(), w), Date.now()) : null; return !!left && left > 15_000; };
  const good = () => AppState.currentState === 'active' && calm() && !coachOpen() && resting();
  let soon: ReturnType<typeof setTimeout> | undefined, said = false;
  const stop = () => { clearTimeout(soon); offs.forEach((off) => off()); };
  const look = () => {
    const w = openWorkout(e.allRecords());
    if (!w) { stop(); forgetNote(LIVE_BAR); return; }
    // (a breath after the set went in: its own movement and words come first)
    if (said || w.id === told || soon || !good()) return;
    soon = setTimeout(() => {
      soon = undefined;
      if (!good()) return;
      said = true;
      kept.setItemSync(LIVE_BAR, told ? '1' : w.id);
      toast(t(APP_LANG, 'liveBar'), () => { kept.setItemSync(LIVE_BAR, '1'); if (!core.openLiveBarSettings()) void Linking.openSettings(); }, t(APP_LANG, 'turnOn'), { key: LIVE_BAR });
    }, 1500);
  };
  const offs = [e.subscribe(look), onNav(look)];
  look();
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
