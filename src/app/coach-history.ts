import { recentConvo, type Talk } from '../coach/send';

export interface HistoryRow { id: string; at: number; transient?: true }

/** Apply the edits made in one tab onto the current value. Unchanged fields belong to the latest writer. */
function patch(previous: unknown, next: unknown, current: unknown): unknown {
  if (JSON.stringify(previous) === JSON.stringify(next)) return current;
  if (!previous || !next || !current || typeof previous !== 'object' || typeof next !== 'object' || typeof current !== 'object') return next;
  if (Array.isArray(next)) {
    if (!Array.isArray(previous) || !Array.isArray(current)) return next;
    if (next.every(x => x && typeof x.actionId === 'string') && current.every(x => x && typeof x.actionId === 'string')) {
      const byId = new Map(current.map(x => [x.actionId, x]));
      for (const x of next) byId.set(x.actionId, patch(previous.find(old => old.actionId === x.actionId), x, byId.get(x.actionId)) ?? x);
      return [...byId.values()];
    }
    return next;
  }
  const old = previous as Record<string, unknown>, fresh = next as Record<string, unknown>, out = { ...current } as Record<string, unknown>;
  for (const key of new Set([...Object.keys(old), ...Object.keys(fresh)])) {
    if (!(key in fresh)) delete out[key];
    else out[key] = patch(old[key], fresh[key], out[key]);
  }
  return out;
}

export function mergeRows<T extends HistoryRow>(previous: T[], next: T[], current: T[]): T[] {
  const rows = new Map(current.map(x => [x.id, x]));
  const before = new Map(previous.map(x => [x.id, x]));
  for (const row of next) {
    if (row.transient) continue;
    const old = before.get(row.id);
    // A row which aged out in another tab cannot return merely because a stale tab still shows it.
    if (!old || JSON.stringify(old) !== JSON.stringify(row)) rows.set(row.id, patch(old, row, rows.get(row.id)) as T);
  }
  return [...rows.values()].sort((a, b) => a.at - b.at).slice(-80);
}

export function mergeTalk(previous: Talk, next: Talk, current: Talk): Talk {
  if (next.memoryContext !== previous.memoryContext) return next;
  if (current.memoryContext !== previous.memoryContext) return current;
  const merged = patch(previous, next, current) as Talk;
  // A concurrent reply may append onto the same history. A cleared conversation or edited note starts afresh.
  const trailing = previous.convo;
  let common = Math.min(trailing.length, next.convo.length);
  while (common > 0 && JSON.stringify(trailing.slice(-common)) !== JSON.stringify(next.convo.slice(0, common))) common--;
  if ((common || !trailing.length) && next.convo.length > common) {
    const added = next.convo.slice(common);
    merged.convo = current.repliedTo && current.repliedTo === next.repliedTo ? current.convo : [...current.convo, ...added];
  }
  merged.convo = recentConvo(merged.convo);
  return merged;
}
