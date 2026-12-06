// The food screens' window on the app's data: the one engine (data/db.ts), its records kept fresh as anything saves,
// and the actions run with an Undo handed to whoever shows it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActionInput, Engine } from '../../../engine/engine';
import type { AnyRecord } from '../../../engine/model';
import { deviceTz } from '../../../engine/time';
import { appEngine } from '../../data/db';
import { itemFoods } from '../../../food/items';
import { boostFromLog, logOnlyFoods, usualFoods } from '../../../food/recent';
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

/** What search needs from your own data: usual foods first, foods only your log knows, and your own foods and recipes. */
export function useSearchContext(records: AnyRecord[]) {
  return useMemo(() => {
    const usual = usualFoods(records, Date.now());
    // your saved foods as they are now win over their old copies rebuilt from the log (same id)
    const own = itemFoods(records);
    const ids = new Set(own.map((f) => f.id));
    return { usual, boost: boostFromLog(usual), extra: [...logOnlyFoods(usual).filter((f) => !ids.has(f.id)), ...own] };
  }, [records]);
}

export const tz = () => deviceTz();

/** Why the last action didn't run, for whoever shows it (set by `run`). */
export let lastError = '';
/** Run an action and offer its Undo. False (with `lastError` set) when it couldn't run. */
export function run(engine: Engine | null, given: ActionInput | { action: ActionInput } | null | { error: string }, onUndoable?: (label: string, undo?: () => void) => void): boolean {
  lastError = '';
  if (!engine) { lastError = 'Your data is still opening. Try again in a moment.'; return false; }
  if (!given) return false;
  if ('error' in given) { lastError = given.error.charAt(0).toUpperCase() + given.error.slice(1) + '.'; return false; }
  const a = 'action' in given ? given.action : given;
  const { id, result } = engine.run(a);
  // a write that fails (a full phone) is said, never silently dropped
  void result.then((r) => { if (r.status === 'failed') onUndoable?.(`Couldn't save: ${a.label}`); }, () => onUndoable?.(`Couldn't save: ${a.label}`));
  onUndoable?.(a.label, () => { void engine.undo(id); });
  return true;
}
