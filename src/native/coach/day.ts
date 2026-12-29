/**
 * The Coach thinking about Home by itself (docs/adaptive.md, src/coach/day): when Aven opens, when something real changed,
 * and every half hour or so with Aven closed, so the morning is there before he looks. Off until it is turned on in
 * Settings. Whether it is time, and whether the month still has money for it, is decided in src/coach/day/keep.ts.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { CHAT_KEYS } from '../../coach/chat';
import { hasNights } from '../../coach/day/facts';
import { dayState, due, turnOn, upAt, type DayState } from '../../coach/day/keep';
import { think } from '../../coach/day/think';
import { leftOff, type Met } from '../../coach/first-talk';
import { near } from '../../coach/in-app-day';
import type { Engine } from '../../engine/engine';
import type { DayEvent } from '../../engine/phone';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { readDay, type Clock } from '../../home/today';
import { appEngine } from '../data/db';
import { phone } from '../data/phone';
import { nextAlarm } from '../data/phoneClock';
import { noteProblem } from '../data/problems';
import { syncNow } from '../data/watch';
import { APP_LANG, type Lang } from '../lang';
import { currentKey, kept, loadKeys } from './kept';

const TASK = 'aven-day', EVERY_MIN = 30;
/** A burst of changes is one, and somebody who logs a meal often logs the next thing too. */
const WAIT_MS = 60_000;
/** So long is the watch waited for when he is looking. */
const WATCH_MS = 8000;

/** What Home reads his day by. */
export function dayClock(e: Engine, lang: Lang, asked?: number): Clock {
  const now = Date.now(), tz = deviceTz();
  return { now, tz, lang, alarm: nextAlarm(), asked, talk: leftOff(e.allRecords(), kept.get<{ met?: Met }>(CHAT_KEYS.talk, {}).met, dayKeyAt(now, tz, e.get<'settings'>('settings')?.dayStartHour ?? 0)) };
}

// ── what is known of it ───────────────────────────────────

let shown: DayState | undefined, events: DayEvent[] | undefined;
const subs = new Set<() => void>();
/** Something of it was changed: Home and Settings look again. */
export const dayChanged = () => { shown = undefined; subs.forEach((f) => f()); };
export const onDayChanged = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useDayState = () => useSyncExternalStore(onDayChanged, () => (shown ??= dayState(kept)));
/** The next two weeks of his calendar as last read, when he has let Aven see it; never asked for here, and never kept. */
export const dayEvents = () => events;

async function readEvents(today: string): Promise<void> {
  try { events = phone && await phone.may() ? await near(phone, { today, tz: deviceTz() }, 14) : undefined; } catch (err) { noteProblem('coach', err); }
}

// ── a look at whether it is time ──────────────────────────

let busy: Promise<void> | undefined, again = false;
async function look(front: boolean): Promise<void> {
  if (!dayState(kept).on) return;
  const e = await appEngine(), read = () => readDay(e.allRecords(), dayClock(e, APP_LANG));
  let d = read();
  await readEvents(d.cal);
  // the night is what the morning rests on: it is fetched first, as far as the watch has it
  const up = d.real - upAt(d), morning = !front && up > -1.5 && up < 6;
  if (hasNights(d) && d.sleep.lastNight.state !== 'known' && (morning || due(dayState(kept), d, events, front))) {
    await Promise.race([syncNow(false), ...(front ? [new Promise((done) => { setTimeout(done, WATCH_MS); })] : [])]);
  }
  d = read();
  const w = due(dayState(kept), d, events, front);
  dayChanged();   // the calendar may be another one than Home was drawn with
  if (!w) return;
  await loadKeys();
  if (!currentKey()) return;
  await think(d, { kept, key: currentKey(), ...w, events });
  dayChanged();
}
/** One at a time: what happened while it thought is looked at when it is done. */
function lookNow(front: boolean): Promise<void> {
  if (busy) { again = true; return busy; }
  return (busy = look(front).catch((err: unknown) => noteProblem('coach', err)).then(() => { busy = undefined; if (again) { again = false; return lookNow(AppState.currentState === 'active'); } }));
}

// with Aven closed; this has to stand outside any screen, so it is there when Android starts Aven only for this
TaskManager.defineTask(TASK, async () => { await lookNow(false); return BackgroundTask.BackgroundTaskResult.Success; });
async function wake(on: boolean): Promise<void> {
  try {
    if (on === await TaskManager.isTaskRegisteredAsync(TASK)) return;
    await (on ? BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN }) : BackgroundTask.unregisterTaskAsync(TASK));
  } catch (err) { noteProblem('coach', err); }
}
/** The switch in Settings. */
export function setDay(on: boolean): void { turnOn(kept, on, Date.now()); dayChanged(); void wake(on); if (on) void lookNow(true); }

/** At the app's root, once. */
export function useCoachDay() {
  useEffect(() => {
    let gone = false, stop: (() => void) | undefined, soon: ReturnType<typeof setTimeout> | undefined;
    const run = () => { clearTimeout(soon); soon = undefined; if (!gone && AppState.currentState === 'active') void lookNow(true); };
    void wake(dayState(kept).on);
    void appEngine().then((e) => { if (gone) return; stop = e.subscribe(() => { if (dayState(kept).on) soon ??= setTimeout(run, WAIT_MS); }); run(); }, () => {}); // db.ts writes that one down
    // what changed just before he left is seen by the half-hourly look; back in Aven it is looked at now
    const front = AppState.addEventListener('change', (s) => { if (s === 'active') run(); });
    return () => { gone = true; clearTimeout(soon); stop?.(); front.remove(); };
  }, []);
}
