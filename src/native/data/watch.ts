/**
 * The watch, connected once: from then on its numbers come in by themselves whenever Aven opens or comes to the front, and
 * weight and food go out. What a sync does is src/health/sync.ts; this says when, and asks Android's one question.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, PermissionsAndroid, type Permission } from 'react-native';
import { SQLiteStorage } from 'expo-sqlite/kv-store';
import { FRESH, sendAll, syncWatch, takeBack, type CameIn, type WatchKept, type WatchPort, type WatchState } from '../../health/sync';
import { isTestBuild } from '../modules/aven-core';
import * as phone from '../modules/aven-core/watch';
import { APP_LANG } from '../lang';
import { appEngine } from './db';
import { noteProblem } from './problems';

const KEY = 'a2:watch';
/** Coming back to the app again and again reads nothing new: Samsung hands its numbers over every quarter of an hour at most. */
const NOT_BEFORE = 5 * 60_000;
const db = new SQLiteStorage('aven2-settings.db');

export interface WatchView { state: WatchState; kept: WatchKept; busy: boolean; /** while it reads: what has come in, from the first piece on */ came?: CameIn }
let view: WatchView | null = null;
const listeners = new Set<() => void>();
const show = (more: Partial<WatchView>) => { view = { ...current(), ...more }; listeners.forEach((l) => l()); };
function current(): WatchView {
  if (view) return view;
  let kept = FRESH;
  try { const text = db.getItemSync(KEY); if (text) kept = { ...FRESH, ...JSON.parse(text) as WatchKept }; } catch (err) { noteProblem('watch', err); }
  return (view = { state: phoneState(), kept, busy: false });
}
function phoneState(): WatchState { try { return phone.state(); } catch (err) { noteProblem('watch', err); return { supported: false }; } }

const port: WatchPort = {
  ...phone,
  lang: APP_LANG,
  state: phoneState,
  kept: () => current().kept,
  keep: (kept) => { db.setItemSync(KEY, JSON.stringify(kept)); show({ kept }); },
  came: (came) => show({ came }),
  going: () => AppState.currentState !== 'background' && !takingOut,
};

let last = 0;
let running: Promise<void> | null = null;
let takingOut = false;
const run = (work: () => Promise<void>) => (running ??= (async () => {
  show({ busy: true, came: undefined });
  // the problem log keeps what kind of fault it was, never a health number (Watch.kt)
  try { await work(); } catch (err) { noteProblem('watch', err); } finally { running = null; show({ busy: false, state: phoneState() }); }
})());

/** Read now, if the watch is connected. Not twice within five minutes, unless the person asks or the older days were cut off when he left the app. */
export async function syncNow(asked = true) {
  if (!current().kept.on || (!asked && Date.now() - last < NOT_BEFORE)) return;
  await run(async () => { if (await syncWatch(await appEngine(), port)) last = Date.now(); });
}

/** Whether connecting also starts sending. Not in the test app: beside the real one it would put everything into Samsung Health a second time. */
export const sendsAtOnce = () => !isTestBuild();
/** The one question. False when Android gave nothing: then its own page with the switches is the way. */
export async function connect(): Promise<boolean> {
  const { ask } = phoneState();
  if (!ask) return false;
  await PermissionsAndroid.requestMultiple(ask as Permission[]).catch(() => null);
  const state = phoneState();
  show({ state });
  if (!state.reads?.length) return false;
  port.keep({ ...current().kept, on: true, send: current().kept.on ? current().kept.send : !!state.writes?.length && sendsAtOnce() });
  phone.noteSteps(!!state.background);
  void syncNow();
  return true;
}
/** What came in stays; nothing new comes in or goes out. */
export function disconnect() { phone.noteSteps(false); port.keep({ ...current().kept, on: false }); }
/** From the start again, all the older days too. Nothing is doubled: every record is known by its own id. */
export async function readAgain() { if (!current().kept.on) return; port.keep({ ...current().kept, lastAt: undefined, backTo: undefined, backDone: undefined, stuck: 0 }); await syncNow(); }
export function setSending(send: boolean) { port.keep({ ...current().kept, send }); if (send) void syncNow(); }
/** Sending stops at once; what is there is taken out when a sync that is busy has finished its piece, or it would send after this. */
export async function takeOut(): Promise<boolean> {
  let ok = false;
  takingOut = true;
  port.keep({ ...current().kept, send: false });
  try {
    while (running) await running;
    await run(async () => { ok = await takeBack(port); });
  } finally { takingOut = false; }
  return ok;
}
export const { openPermissions } = phone;

/** At the app's root, once. */
export function useWatch() {
  useEffect(() => {
    if (!current().state.supported) return;
    const settle = () => {
      const state = phoneState(); // switches may have been changed in Health Connect since
      show({ state });
      if (current().kept.on) phone.noteSteps(!!state.background);
      void syncNow(false);
    };
    // after the first screens are drawn
    const first = setTimeout(settle, 2500);
    const front = AppState.addEventListener('change', (s) => {
      if (s === 'active') settle();
      // a weigh-in or a meal logged just now is in Samsung Health when he looks there next
      else if (s === 'background' && current().kept.on && !running) void run(async () => sendAll(await appEngine(), port));
    });
    return () => { clearTimeout(first); front.remove(); };
  }, []);
}
export const useWatchView = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, current);
