/**
 * Keeps the phone told about the rest on the workout screen, so its end is heard and felt with the phone locked or Aven
 * closed (docs/workout.md, "When the phone is locked"). The saved workout is the one truth; the phone only waits and
 * rings (modules/aven-core, Rest.kt).
 */
import { useEffect } from 'react';
import { AppState, Linking, PermissionsAndroid, Platform } from 'react-native';
import type { Engine } from '../../engine/engine';
import { restTeller, runningRest } from '../../engine/phoneRest';
import { openDrafts } from '../../engine/workout';
import { followRest, type PhoneRest } from '../modules/aven-core';
import { APP_LANG } from '../lang';
import { toast } from '../nav';
import { nextLine, t } from '../screens/train/words';
import { appEngine } from './db';

const teller = restTeller<PhoneRest>(followRest, (why) => console.warn(`[aven-core] the phone wasn't told about the rest: ${String(why)}`));

/** The running rest with its alert's words, the next set in the same words as on the screen. */
function phoneRest(e: Engine): PhoneRest | null {
  const rest = runningRest(e.allRecords());
  if (!rest) return null;
  const line = rest.next && nextLine(rest.next.exercise, rest.next.set, String(rest.next.number ?? ''), rest.next.values, rest.unit, APP_LANG);
  return {
    id: rest.id, endsAt: rest.endsAt, title: t(APP_LANG, 'rest'), over: t(APP_LANG, 'restOver'),
    next: line ? `${line.name} · ${line.set} · ${line.numbers}` : t(APP_LANG, 'allDone'),
  };
}

/** At the app's root, once. Nothing is sent before the saved workouts are open: "no rest" must never be a guess. */
export function useRestAlert() {
  useEffect(() => {
    let e: Engine | null = null;
    let stop: (() => void) | undefined;
    let soon = false;
    let gone = false;
    const look = () => {
      soon = false;
      if (!e || gone) return;
      teller.tell(phoneRest(e));
      void askOnce(e);
    };
    void appEngine().then((opened) => {
      if (gone) return;
      e = opened;
      // once for a burst of changes, and in the same breath as the tap: React Native's timers stop when the screen locks
      stop = e.subscribe(() => { if (!soon) { soon = true; queueMicrotask(look); } });
      teller.again(phoneRest(opened));
      void askOnce(opened);
    }, (why) => console.warn(`[aven-core] rest alerts are waiting for the saved workouts: ${String(why)}`));
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active' && e) { teller.again(phoneRest(e)); void askOnce(e); } });
    return () => { gone = true; stop?.(); sub.remove(); };
  }, []);
}

let asked = false;
/** Android's own question, may Aven send notifications, asked when a workout is open: that is when the answer matters.
 *  Android itself stops asking after two refusals. Without them a locked phone only buzzes, and a short note says so, at
 *  most once each time Aven starts. */
async function askOnce(e: Engine) {
  if (asked || AppState.currentState !== 'active' || Platform.OS !== 'android' || Platform.Version < 33) return;
  if (!openDrafts(e.allRecords()).length) return;
  asked = true;
  const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => null);
  if (answer && answer !== PermissionsAndroid.RESULTS.GRANTED) toast(t(APP_LANG, 'alertsOff'), () => void Linking.openSettings(), t(APP_LANG, 'turnOn'));
}
