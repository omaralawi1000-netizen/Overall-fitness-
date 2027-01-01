/**
 * The history as it is saved (the database and a backup file): the same actions, without the same text again and again.
 *
 * A record that comes back (a restore after an Undo, an Undo taken back) is written down whole, before and after, though
 * only `deleted` differs; and all of it already stands in the action that first brought it in. With 1,422 records the
 * history grew by about 0.9 MB for each restore and Undo (the OnePlus, 25 Dec). So here
 * - what an earlier action holds is pointed to (`as`: that action's `after` of the same record, and this says only what differs),
 * - changes next to each other that say the same are one line with a list of ids.
 * Nothing is left out: `unpack` gives back the very actions, so Undo, taking an Undo back, a later import and a restore all
 * read what they always read. `as` points only at a change written out in full, so one look back is always enough.
 *
 * Only the engine's own reads and writes and the backup file know this form. A history saved before it reads as it is.
 */
import type { Action, Change, Kind } from './model';

/** Several changes in one: `ids` in their order, each `after` (and `before`) laid over what `as` says of that record. */
interface Pack { ids: string[]; kind: Kind; as?: string; before?: Record<string, unknown>; after: Record<string, unknown> }
/** An action as it is saved. */
export interface Saved extends Omit<Action, 'changes'> { changes: (Change | Pack)[] }

const isPack = (c: Change | Pack): c is Pack => 'ids' in c;
export const isPacked = (a: Saved): boolean => a.changes.some(isPack);
/** Whole notes by record: which action wrote one out in full, and what it said. */
type Wholes = Map<string, { by: string; after: Record<string, unknown> }>;

function noteWholes(a: Saved, into: Wholes): Wholes {
  for (const c of a.changes) if (!isPack(c) && (!c.before || c.after.id !== undefined)) into.set(c.id, { by: a.id, after: c.after });
  return into;
}

/**
 * Exactly the same. `deepEqual` takes "cleared" (null) and "not there" for one, which is right for comparing records; here
 * a cleared rest and a cleared note next to each other would have become one line, and one of them wrong.
 */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]));
}

/** What `full` says beyond `base`, or undefined when `base` has something it doesn't. */
function beyond(full: Record<string, unknown>, base: Record<string, unknown>): Record<string, unknown> | undefined {
  for (const k in base) if (!(k in full)) return undefined;
  return Object.fromEntries(Object.entries(full).filter(([k, v]) => !(k in base && same(base[k], v))));
}

function packWith(a: Action, wholes: Wholes): Saved {
  const out: (Change | Pack)[] = [];
  let last: Pack | undefined;
  for (const c of a.changes) {
    const whole = wholes.get(c.id), after = whole && beyond(c.after, whole.after), before = whole && after && c.before && beyond(c.before, whole.after);
    const line: Pack = whole && after && (!c.before || before) ? { ids: [c.id], kind: c.kind, as: whole.by, ...(before ? { before } : {}), after }
      : { ids: [c.id], kind: c.kind, ...(c.before ? { before: c.before } : {}), after: c.after };
    if (last && last.kind === line.kind && last.as === line.as && !!last.before === !!line.before && same(last.before, line.before) && same(last.after, line.after)) {
      last.ids.push(c.id);
      out[out.length - 1] = last;
      continue;
    }
    last = line;
    out.push(line.as ? line : c); // one of a kind stays a plain change, until the next one says the same
  }
  return { ...a, changes: out };
}

/** One new action, packed against the ones saved before it. */
export const pack = (a: Action, before: Saved[]): Saved => packWith(a, before.reduce((m, x) => noteWholes(x, m), new Map() as Wholes));

/** A whole history, in the order it was saved (a backup file). */
export function packAll(actions: Action[]): Saved[] {
  const wholes: Wholes = new Map(), done = new Map<Action, Saved>();
  for (const a of [...actions].sort((x, y) => (x.seq ?? -1) - (y.seq ?? -1) || x.at - y.at)) {
    const p = packWith(a, wholes);
    noteWholes(p, wholes);
    done.set(a, p);
  }
  return actions.map((a) => done.get(a)!);
}

/** The actions `a` points at. */
export const needs = (a: Saved): string[] => [...new Set(a.changes.flatMap((c) => (isPack(c) && c.as ? [c.as] : [])))];

/** Back to the actions as they were. `more`: actions they point at that are not among them. Throws when one is missing. */
export function unpack(saved: readonly Saved[], more: readonly Saved[] = []): Action[] {
  if (!saved.some(isPacked)) return saved as Action[];
  const all = new Map([...more, ...saved].map((a) => [a.id, a])), written = new Map<string, Map<string, Record<string, unknown>>>();
  const said = (by: string, id: string): Record<string, unknown> => {
    if (!written.has(by)) written.set(by, new Map((all.get(by)?.changes ?? []).flatMap((c) => (isPack(c) ? [] : [[c.id, c.after] as const]))));
    const after = written.get(by)!.get(id);
    if (!after) throw new Error(`the history points at a change of ${id} that is not there`);
    return after;
  };
  return saved.map((a) => (!isPacked(a) ? a as Action : { ...a, changes: a.changes.flatMap((c): Change[] => (!isPack(c) ? [c] : c.ids.map((id) => {
    const base = c.as ? said(c.as, id) : {};
    return { id, kind: c.kind, ...(c.before ? { before: { ...base, ...c.before } } : {}), after: { ...base, ...c.after } };
  }))) }));
}
