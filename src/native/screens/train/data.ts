// The workout's link to the data: the one engine (data/db.ts), a hook that re-reads on every saved change, every change
// as one engine action (so Undo works on each, through the app's note with Undo), and starting a workout from anywhere.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { Engine } from '../../../engine/engine';
import type { LogCtx, Logged } from '../../../engine/log';
import type { AnyRecord, Session } from '../../../engine/model';
import { onNewDay } from '../../../engine/new-day';
import { dayKeyAt, deviceTz } from '../../../engine/time';
import { routineFor, startEmpty, startRoutine } from '../../../engine/training';
import { openDrafts } from '../../../engine/workout';
import type { WeightUnit } from '../../../engine/units';
import { appEngine, sayIfNotSaved, takeBack } from '../../data/db';
import { toast } from '../../nav';
import { t, type Lang } from './words';
import { APP_LANG } from '../../lang';

let engine: Engine | null = null;
let version = 0;
const subs = new Set<() => void>();
const ping = () => { version++; subs.forEach((f) => f()); };
let loading: Promise<Engine> | null = null;
function load() {
  loading ??= appEngine().then((e) => {
    engine = e;
    e.subscribe(ping);
    const look = onNewDay(() => `${deviceTz()} ${today()}`, ping);
    AppState.addEventListener('change', (x) => { if (x === 'active') look(); });
    ping();
    return e;
  });
  return loading;
}
const settingsNow = () => engine?.all('settings')[0];
/** The day it is now, by the person's own start of the day: before it, it is still the day before. */
const today = () => dayKeyAt(Date.now(), deviceTz(), settingsNow()?.dayStartHour ?? 0);

export interface TrainData {
  e: Engine | null;
  records: AnyRecord[];
  lang: Lang;
  unit: WeightUnit;
  restDefaultSec: number;
  tz: string;
  today: string;
  /** his day-start hour: before it, it is still the day before */
  dayStart: number;
  /** the open workout (active or paused), if any */
  open: Session | null;
}

/** Everything the workout screens read, fresh after every saved change and when a new day begins. */
export function useTrain(): TrainData {
  useEffect(() => { void load(); }, []);
  const v = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version);
  return useMemo(() => {
    const records = engine?.allRecords() ?? [], settings = settingsNow(), tz = deviceTz();
    const drafts = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
    return {
      e: engine, records, tz,
      lang: APP_LANG,
      unit: settings?.units.weight ?? 'kg',
      restDefaultSec: settings?.restDefaultSec ?? 120,
      today: today(),
      dayStart: settings?.dayStartHour ?? 0,
      open: drafts[0] ?? null,
    };
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Emulator rehearsals only (data/proofRunner.ts): the clocks on screen move every 5 s, so Android gets to read the screen. */
export const clocks = { slow: false };
/** A ticking clock for the screen, every `ms` (only while mounted). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow((was) => (clocks.slow && Date.now() - was < 5000 ? was : Date.now())), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

// ── changes and Undo ─────────────────────────────────────

/** His data at the moment of the tap (never what the screen drew a moment ago), for the functions in engine/liveWorkout.ts. */
export const atTap = (): LogCtx => ({ records: engine?.allRecords() ?? [], now: Date.now(), tz: deviceTz() });

/**
 * One change, saved as one action. The screen shows it at once (the engine's tap path). `undo` shows the app's note with Undo,
 * for changes that take something away. Something that can't be done any more (it changed since it was drawn) does nothing.
 */
export function act(r: Logged, undo?: string, failed?: () => void): string | null {
  if (!engine || !r.ok) return null;
  const { type, label } = r.action;
  const { id, result } = engine.run({ ...r.action, source: 'tap' });
  if (failed) void result.then((x) => { if (x.status === 'failed') failed(); });
  else sayIfNotSaved(engine, id, result, label);
  // a thrown-away workout comes back only while no other one is open (never two at once)
  if (undo) toast(undo, () => { if (type === 'session.discard' && engine && openDrafts(engine.allRecords()).length) return; if (engine) takeBack(engine, id); }, 'Undo', { key: id });
  return id;
}

// ── the layer: open, small, or starting ──────────────────

type LayerCmd = 'expand';
const layerSubs = new Set<(c: LayerCmd) => void>();
export const onLayer = (f: (c: LayerCmd) => void) => { layerSubs.add(f); return () => { layerSubs.delete(f); }; };
/** Bring the open workout up full screen. */
export const expandWorkout = () => layerSubs.forEach((f) => f('expand'));

/**
 * Start a workout from anywhere: a routine by id, today's planned one with `'today'`, or an empty one. If one is already
 * open it just comes up (never two at once). Answers with what it started, for an Undo.
 */
export async function beginWorkout(routineId?: string | 'today'): Promise<{ id: string; name: string } | null> {
  const e = await load();
  // a finish that may still fail, or an Undo still bringing a workout back, decides first: never two open at once
  await e.settle();
  const records = e.allRecords();
  if (openDrafts(records).length) { expandWorkout(); return null; }
  const settings = settingsNow(), lang = APP_LANG, now = Date.now(), day = today();
  const routine = routineId === 'today' ? routineFor(records, day) : routineId ? records.find((r) => r.id === routineId && r.kind === 'routine' && !r.deleted) : undefined;
  const { ops } = routine && routine.kind === 'routine'
    ? startRoutine({ routine, records, now, day, restDefaultSec: settings?.restDefaultSec })
    : startEmpty({ now, day, name: t(lang, 'emptyName') });
  const name = routine && routine.kind === 'routine' ? routine.name : t(lang, 'emptyName'), label = `Started ${routine ? name : 'a workout'}`;
  const { id, result } = e.run({ type: 'session.start', label, ops, source: 'tap' });
  sayIfNotSaved(e, id, result, label);
  // the layer mounts on the next change; ask it to come up once it's there
  setTimeout(expandWorkout, 0);
  return { id, name };
}
