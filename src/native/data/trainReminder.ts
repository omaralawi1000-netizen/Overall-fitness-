/**
 * The reminder to train: works out the coming two weeks (src/engine/reminder.ts) and hands them to the phone's own part, which
 * says each one with Aven closed (modules/aven-core, Remind.kt). Told again whenever the plan, the log or the time changed it.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Engine } from '../../engine/engine';
import { trainReminders } from '../../engine/reminder';
import { deviceTz } from '../../engine/time';
import { APP_LANG } from '../lang';
import * as core from '../modules/aven-core';
import { appEngine } from './db';
import { mayNotify, reminderNeedsNotify } from './liveWorkout';
import { noteProblem } from './problems';

/** a burst of changes is one, and a tap never waits for it */
const WAIT_MS = 1500;

/** At the app's root, once. */
export function useTrainReminder() {
  useEffect(() => {
    if (!core.available) return;
    let gone = false, told = '', set: string | undefined, e: Engine | null = null, stop: (() => void) | undefined, soon: ReturnType<typeof setTimeout> | undefined;
    const tell = () => {
      clearTimeout(soon); soon = undefined;
      if (gone || !e) return;
      const list = trainReminders(e.allRecords(), { now: Date.now(), tz: deviceTz(), lang: APP_LANG }), text = JSON.stringify(list);
      if (text !== told) {
        told = text;
        core.remind(list).catch((why: unknown) => { told = ''; noteProblem('live-workout', why); });
      }
      // set here just now, by hand or by talking: that is the moment to ask. One that came in with a backup says first what it is about
      const settings = e.all('settings')[0], own = settings?.trainAt !== set && !/^(?:import|restore)\./.test(e.actions().find((a) => a.changes.some((c) => c.id === settings?.id && 'trainAt' in c.after))?.type ?? 'import.');
      set = settings?.trainAt;
      if (list.length) void (own ? mayNotify('reminderOff') : reminderNeedsNotify());
    };
    void appEngine().then((opened) => { if (gone) return; e = opened; set = opened.all('settings')[0]?.trainAt; stop = opened.subscribe(() => { soon ??= setTimeout(tell, WAIT_MS); }); tell(); }, () => {}); // liveWorkout.ts writes that one down
    // the timer stands still behind other apps, so what is waiting goes at once; back in Aven it may be another day
    const front = AppState.addEventListener('change', (s) => { if (s === 'active' || soon) tell(); });
    return () => { gone = true; clearTimeout(soon); stop?.(); front.remove(); };
  }, []);
}
