// The food screens' window on the app's data: the one engine (data/db.ts), its records kept fresh as anything saves,
// and the actions run with an Undo handed to whoever shows it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActionInput, Engine } from '../../../engine/engine';
import type { AnyRecord } from '../../../engine/model';
import { deviceTz } from '../../../engine/time';
import { appEngine, sayIfNotSaved, takeBack } from '../../data/db';
import { itemFoods } from '../../../food/items';
import { boostFromLog, logOnlyFoods, usualFoods, type Usual } from '../../../food/recent';
import { warmUp } from '../../../food/search';

let warmed = false;
/** Build the search index once, off the first frame (about 70 ms on a PC). */
export function warmSearch() {
  if (warmed) return;
  warmed = true;
  setTimeout(() => warmUp(), 0);
}

export function useFoodData() {
  const [engine, setEngine] = useState<Engine | null>(null);
  const [stamp, setStamp] = useState(0);
  useEffect(() => {
    warmSearch();
    let off: (() => void) | undefined;
    let live = true;
    void appEngine().then((e) => {
      if (!live) return;
      setEngine(e);
      off = e.subscribe(() => setStamp((x) => x + 1));
    });
    return () => { live = false; off?.(); };
  }, []);
  const records: AnyRecord[] = useMemo(() => (engine ? engine.allRecords().filter((r) => !r.deleted) : []), [engine, stamp]);
  /** read the records again (the tab coming back, the day start passing) */
  const refresh = useCallback(() => setStamp((x) => x + 1), []);
  return { engine, records, stamp, refresh };
}

/** What search needs from your own data: usual foods first (those of the meal you are adding to before the rest), foods only your log knows, and your own foods and recipes. */
export function useSearchContext(records: AnyRecord[], meal: string) {
  // the order it opened with stays while it is open: a food just logged took its neighbour's place, under the finger that was
  // about to tap that one (OnePlus, 27 Dec). A new food comes last
  const order = useRef<Map<string, number> | null>(null);
  return useMemo(() => {
    const fresh = usualFoods(records, Date.now(), 200, meal);
    if (!order.current && fresh.length) order.current = new Map(fresh.map((u, i) => [u.food.id, i]));
    const place = (u: Usual) => order.current?.get(u.food.id) ?? Infinity, usual = order.current ? [...fresh].sort((a, b) => (place(a) === place(b) ? 0 : place(a) - place(b))) : fresh;
    // your saved foods as they are now win over their old copies rebuilt from the log (same id)
    const own = itemFoods(records);
    const ids = new Set(own.map((f) => f.id));
    return { usual, boost: boostFromLog(usual), extra: [...logOnlyFoods(usual).filter((f) => !ids.has(f.id)), ...own] };
  }, [records, meal]);
}

export const tz = () => deviceTz();

/** Why the last action didn't run, for whoever shows it (set by `run`). */
export let lastError = '';
/** Run an action and offer its Undo. False (with `lastError` set) when it couldn't run. */
export function run(engine: Engine | null, given: ActionInput | { action: ActionInput } | null | { error: string }, onUndoable?: (label: string, undo?: () => void, key?: string) => void): boolean {
  lastError = '';
  if (!engine) { lastError = 'Your data is still opening. Try again in a moment.'; return false; }
  if (!given) return false;
  if ('error' in given) { lastError = given.error.charAt(0).toUpperCase() + given.error.slice(1) + '.'; return false; }
  const a = 'action' in given ? given.action : given;
  const { id, result } = engine.run(a);
  onUndoable?.(a.label, () => takeBack(engine, id), id);
  // a write that fails (a full phone) is said, with Try again, never silently dropped
  sayIfNotSaved(engine, id, result, a.label);
  return true;
}
