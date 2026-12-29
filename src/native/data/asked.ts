/**
 * What he asked the Coach to remind him of (src/engine/reminders.ts), handed to the phone's own part, which says each at its time with
 * Aven closed (modules/aven-core, Asked.kt). Told again whenever a reminder, the week or the time changed it. An event Aven put in the
 * calendar follows an Undo from anywhere in the app too (src/engine/phone.ts).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Engine } from '../../engine/engine';
import { follow } from '../../engine/phone';
import { reminders } from '../../engine/reminders';
import { deviceTz } from '../../engine/time';
import { APP_LANG } from '../lang';
import * as core from '../modules/aven-core';
import { appEngine } from './db';
import { noteProblem } from './problems';

/** a burst of changes is one; short, for "in a minute" is soon */
const WAIT_MS = 600;

/** At the app's root, once. */
export function useAsked() {
  useEffect(() => {
    let gone = false, told = '', e: Engine | null = null, stop: (() => void) | undefined, soon: ReturnType<typeof setTimeout> | undefined;
    const tell = () => {
      clearTimeout(soon); soon = undefined;
      if (gone || !e) return;
      void follow(e).catch((why: unknown) => noteProblem('live-workout', why));
      if (!core.available) return;
      const list = reminders(e.allRecords(), { now: Date.now(), tz: deviceTz() }), text = JSON.stringify(list);
      if (text === told) return;
      told = text;
      core.asked({ lang: APP_LANG, list }).catch((why: unknown) => { told = ''; noteProblem('live-workout', why); });
    };
    void appEngine().then((opened) => { if (gone) return; e = opened; stop = opened.subscribe(() => { soon ??= setTimeout(tell, WAIT_MS); }); tell(); }, () => {}); // liveWorkout.ts writes that one down
    // the timer stands still behind other apps, so what is waiting goes at once; back in Aven it may be another day
    const front = AppState.addEventListener('change', (s) => { if (s === 'active' || soon) tell(); });
    return () => { gone = true; clearTimeout(soon); stop?.(); front.remove(); };
  }, []);
}
