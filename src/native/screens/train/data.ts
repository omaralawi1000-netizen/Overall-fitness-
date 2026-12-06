// The workout's link to the data: the one engine (data/db.ts), a hook that re-reads on every saved change, every change
// as one engine action (so Undo works on each), the Undo pill's state, and starting a workout from anywhere in the app.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Engine } from '../../../engine/engine';
import type { AnyRecord, Session, Settings } from '../../../engine/model';
import type { Op } from '../../../engine/plan';
import { dayKeyAt, deviceTz } from '../../../engine/time';
import { routineFor, startEmpty, startRoutine } from '../../../engine/training';
import { openDrafts } from '../../../engine/workout';
import type { WeightUnit } from '../../../engine/units';
import { appEngine } from '../../data/db';
import { t, type Lang } from './words';

let engine: Engine | null = null;
let version = 0;
const subs = new Set<() => void>();
const ping = () => { version++; subs.forEach((f) => f()); };
let loading: Promise<Engine> | null = null;
function load() {
  loading ??= appEngine().then((e) => { engine = e; e.subscribe(ping); ping(); return e; });
  return loading;
}

export interface TrainData {
  e: Engine | null;
  records: AnyRecord[];
  lang: Lang;
  unit: WeightUnit;
  restDefaultSec: number;
  tz: string;
  today: string;
  /** the open workout (active or paused), if any */
  open: Session | null;
}

/** Everything the workout screens read, fresh after every saved change. */
export function useTrain(): TrainData {
  useEffect(() => { void load(); }, []);
  const v = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version);
  return useMemo(() => {
    const records = engine?.allRecords() ?? [];
    const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
    const tz = deviceTz();
    const drafts = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0));
    return {
      e: engine, records, tz,
      lang: settings?.language ?? 'en',
      unit: settings?.units.weight ?? 'kg',
      restDefaultSec: settings?.restDefaultSec ?? 120,
      today: dayKeyAt(Date.now(), tz, settings?.dayStartHour ?? 0),
      open: drafts[0] ?? null,
    };
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A ticking clock for the screen, every `ms` (only while mounted). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

// ── changes and Undo ─────────────────────────────────────

interface UndoOffer { actionId: string; text: string; key: number }
let offer: UndoOffer | null = null;
const undoSubs = new Set<() => void>();
const setOffer = (o: UndoOffer | null) => { offer = o; undoSubs.forEach((f) => f()); };
export const useUndoOffer = () => useSyncExternalStore((f) => { undoSubs.add(f); return () => { undoSubs.delete(f); }; }, () => offer);
export const dismissUndo = () => setOffer(null);

/**
 * One change, saved as one action. The screen shows it at once (the engine's tap path). `undo` puts an Undo pill up for a
 * few seconds, for changes that take something away.
 */
export function act(type: string, label: string, ops: Op[], undo?: string): string | null {
  if (!engine || !ops.length) return null;
  const { id } = engine.run({ type, label, ops, source: 'tap' });
  if (undo) setOffer({ actionId: id, text: undo, key: Date.now() });
  return id;
}
export async function undoOffer() {
  const o = offer;
  setOffer(null);
  if (o && engine) await engine.undo(o.actionId);
}

// ── the layer: open, small, or starting ──────────────────

type LayerCmd = 'expand';
const layerSubs = new Set<(c: LayerCmd) => void>();
export const onLayer = (f: (c: LayerCmd) => void) => { layerSubs.add(f); return () => { layerSubs.delete(f); }; };
/** Bring the open workout up full screen. */
export const expandWorkout = () => layerSubs.forEach((f) => f('expand'));

/**
 * Start a workout from anywhere: a routine by id, today's planned one with `'today'`, or an empty one. If one is already
 * open it just comes up (never two at once).
 */
export async function beginWorkout(routineId?: string | 'today'): Promise<void> {
  const e = await load();
  const records = e.allRecords();
  if (openDrafts(records).length) { expandWorkout(); return; }
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const lang: Lang = settings?.language ?? 'en';
  const now = Date.now();
  const day = dayKeyAt(now, deviceTz(), settings?.dayStartHour ?? 0);
  const routine = routineId === 'today' ? routineFor(records, day) : routineId ? records.find((r) => r.id === routineId && r.kind === 'routine' && !r.deleted) : undefined;
  const { ops } = routine && routine.kind === 'routine'
    ? startRoutine({ routine, records, now, day, restDefaultSec: settings?.restDefaultSec })
    : startEmpty({ now, day, name: t(lang, 'emptyName') });
  e.run({ type: 'session.start', label: `Started ${routine && routine.kind === 'routine' ? routine.name : 'a workout'}`, ops, source: 'tap' });
  // the layer mounts on the next change; ask it to come up once it's there
  setTimeout(expandWorkout, 0);
}
