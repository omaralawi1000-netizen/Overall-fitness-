/**
 * The engine: Aven 2's data on the phone (`a2.data`: IndexedDB on the web, SQLite in the phone app; store.ts), with one
 * action log.
 *
 * - Every change is an action. The records and the action are written in ONE transaction: both land or neither does.
 * - Exactly once: the action id is made at the tap; the same id twice is a no-op (reload, retry, another tab).
 * - Undo reverses only its own change and stops on a conflict (plan.ts).
 * - Every write raises the record's revision, so anything built on it can tell it is out of date (`derived.ts`).
 * - The tap is never blocked: `run()` shows the change at once as pending, "saved" only after the database confirms,
 *   "failed" (kept, with Retry) if the write fails.
 *
 * Plain-words rules: docs/engine/DATA-MODEL.md §4–6.
 */
import { CHECKED, SCHEMA, WATCHED, type Action, type AnyRecord, type Kind, type RecordOf, type Source } from './model';
import type { Phone } from './phone';
import { doneOnSwapped, EngineError, heldBack, neededSince, planOps, planUndo, type Conflict, type Ctx, type Op, type Planned } from './plan';
import { deviceTz } from './time';
import { newId } from './util';
import { MIGRATIONS, migrateRecord } from './migrations';
import { idbStore, type Store, type Tx } from './store';
import { needs, pack, unpack, type Saved } from './packed';

export const DB_NAME = 'a2.data';
const CHANNEL = 'a2.data';
/** Last-known-good copies kept. */
const SNAPSHOTS_KEPT = 3;

type Rec = AnyRecord & Record<string, unknown>;

export interface ActionInput {
  id?: string; type: string; label: string; source?: Source; ops: Op[];
  /** restore's "replace": also soft-delete every live record the ops don't name, decided inside the write's transaction */
  deleteOthers?: boolean;
  /**
   * The ops worked out from every stored record (deleted ones too) and action inside the write's transaction, in place of
   * `ops`: a decision that must see the database as it is at the write, not as it was at a preview (import's activity
   * matching, which also tells a record an Undo removed from one the person deleted).
   */
  opsFrom?: (stored: AnyRecord[], actions: Action[]) => Op[];
  /**
   * Like `opsFrom`, for one workout: the ops worked out inside the write's transaction from only that workout's stored
   * records (the session, its slots and sets, deleted ones too) and the records named in `ids`. Recording a lock-screen
   * or watch line reads this instead of all of history (docs/engine/DATA-MODEL.md, "Speed as the data grows").
   */
  opsFromWorkout?: { sessionId: string; ids?: string[]; ops: (stored: AnyRecord[]) => Op[] };
  /**
   * What `opsFrom` found out that belongs on the action itself, read after it ran (import and restore). `note`: worth
   * keeping even when no record changes (then a `CHECKED` entry holds it, and the result is still `noop`).
   */
  mark?: () => Partial<Pick<Action, 'label' | 'saved' | 'addsOnly' | 'old' | 'auto' | 'picked' | 'dated'>> & { note?: boolean };
}
export type SaveState = 'pending' | 'saved' | 'failed';
export interface Result {
  /** saved: written; noop: nothing to change; duplicate: this action id was already written; conflict: Undo stopped */
  status: 'saved' | 'noop' | 'duplicate' | 'conflict' | 'failed';
  action?: Action;
  conflicts?: Conflict[];
  error?: EngineError;
}
/** What an Undo would do, asked before it: the change itself, what would change, and what it has to leave. */
export interface UndoLook { action: Action; planned: Planned; conflicts: Conflict[] }
export interface Snapshot { id: string; seq: number; at: number; reason: string; schema: number; records: AnyRecord[] }

export interface OpenOptions {
  name?: string;
  idb?: IDBFactory;
  /** where the data lives; default: IndexedDB (`idb`, or the browser's). The phone app passes a SQLite store. */
  store?: Store;
  now?: () => number;
  tz?: () => string;
  /** how many recent actions to keep in memory for the history list */
  historySize?: number;
}

const NEWER = 'This data was saved by a newer Aven 2. Update the app first.';

/** Not something the person did: a sync would push their own steps out of the history, and be what "undo that" takes back. */
const shownInHistory = (a: Pick<Action, 'type'>) => a.type !== CHECKED && a.type !== WATCHED;

/** Oldest first: by time, then by the order they were saved in (`seq`), then by id. */
function inOrder(acts: Action[]): Action[] {
  return acts.sort((a, b) => a.at - b.at || (a.seq ?? -1) - (b.seq ?? -1) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// The history is saved without saying the same twice (packed.ts); these three are how the engine reads it.
const savedAction = (t: Tx, id: string) => t.get('actions', id) as Promise<Saved | undefined>;
/** Saved actions as they were, with the ones they point at read along. */
async function readable(t: Tx, saved: Saved[]): Promise<Action[]> {
  const here = new Set(saved.map((a) => a.id)), far = [...new Set(saved.flatMap(needs))].filter((id) => !here.has(id));
  return unpack(saved, far.length ? (await Promise.all(far.map((id) => savedAction(t, id)))).filter((a) => !!a) : []);
}
async function readAction(t: Tx, id: string): Promise<Action | undefined> {
  const a = await savedAction(t, id);
  return a && (await readable(t, [a]))[0];
}
const savedLog = (t: Tx) => t.getAll('actions') as Promise<Saved[]>;

export function asEngineError(e: unknown): EngineError {
  if (e instanceof EngineError) return e;
  const name = (e as { name?: string })?.name;
  // IndexedDB says QuotaExceededError; SQLite (the phone app) says "database or disk is full" (SQLITE_FULL, code 13)
  const full = name === 'QuotaExceededError' || /disk is full|SQLITE_FULL/i.test((e as Error)?.message ?? '');
  if (full) return new EngineError('full', 'The phone is out of space for Aven 2. Export a backup and free some space.');
  return new EngineError('storage', (e as Error)?.message ?? String(e));
}

export class Engine {
  private records = new Map<string, Rec>();
  private history: Action[] = [];
  private states = new Map<string, SaveState>();
  private failed = new Map<string, { input: ActionInput; error: EngineError }>();
  private pendingInputs = new Map<string, ActionInput & { id: string }>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Every tap-path write's whole result, including taking a failed change back. */
  private landed: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  /** counts every change written (an action or an Undo), so a Try again can tell whether anything changed since */
  private changes = 0;
  /** writes asked for and not yet finished (taps, commits and Undos alike) */
  private inflight = 0;
  private channel: BroadcastChannel | null = null;
  /**
   * The saving-order number (meta `actionSeq`) of the last change this copy holds in memory: every change written
   * raises it by one, so `refresh()` can tell in one small read whether anything was saved that it hasn't seen. When
   * unsure it stays behind, which only means the next refresh reads everything again.
   */
  private seen = -1;
  /** the database was written by a newer Aven 2: read it, never write it */
  readOnly = false;
  /** the calendar and the clock of the phone this runs on (phone.ts); none on the web page and in the preview */
  phone?: Phone;

  private constructor(private db: Store, private now: () => number, private tz: () => string, private historySize: number) {}

  static async open(o: OpenOptions = {}): Promise<Engine> {
    const db = o.store ?? await idbStore(o.idb ?? globalThis.indexedDB, o.name ?? DB_NAME);
    const e = new Engine(db, o.now ?? Date.now, o.tz ?? deviceTz, o.historySize ?? 300);
    await e.migrate();
    await e.reload();
    if (typeof BroadcastChannel !== 'undefined') {
      e.channel = new BroadcastChannel(`${CHANNEL}:${o.name ?? DB_NAME}`);
      e.channel.onmessage = () => { void e.reload().then(() => e.emit()); };
    }
    return e;
  }

  /** A save still finishing after this tells no other tab (the channel is gone), and doesn't fail for it. */
  close() { this.channel?.close(); this.channel = null; this.db.close(); }

  // ── reading ─────────────────────────────────────────────

  /** The engine's own "now" and time zone (the phone's), for decisions that depend on what day it is. */
  moment(): { now: number; tz: string } { return { now: this.now(), tz: this.tz() }; }

  get<K extends Kind = Kind>(id: string): RecordOf<K> | undefined { return this.records.get(id) as RecordOf<K> | undefined; }
  /** Live records of a kind (deleted ones left out unless asked for). */
  all<K extends Kind>(kind: K, includeDeleted = false): RecordOf<K>[] {
    const out: RecordOf<K>[] = [];
    for (const r of this.records.values()) if (r.kind === kind && (includeDeleted || !r.deleted)) out.push(r as unknown as RecordOf<K>);
    return out;
  }
  allRecords(): AnyRecord[] { return [...this.records.values()]; }
  /** Newest first. */
  actions(): Action[] { return this.history; }
  saveState(actionId: string): SaveState | undefined { return this.states.get(actionId); }
  failures() { return [...this.failed.entries()].map(([id, f]) => ({ id, label: f.input.label, error: f.error })); }
  /** A save is waiting or failed (waiting for Retry): never say "saved", never apply an app update or reload. */
  busy(): boolean { return [...this.states.values()].some((s) => s === 'pending') || this.failed.size > 0; }
  /** Resolves once every write asked for so far has finished (saved, failed or undone): to decide on what is really stored. */
  async settle(): Promise<void> {
    // a write asked for while waiting (an Undo tapped meanwhile) is waited for too
    for (;;) {
      const q = this.queue, l = this.landed;
      await Promise.all([q, l]);
      if (q === this.queue && l === this.landed) return;
    }
  }
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { for (const l of this.listeners) { try { l(); } catch { /* a listener's own problem */ } } }

  /**
   * Everything again from the database (start-up, or another tab wrote): every record, and only the newest actions the
   * history list keeps, never the whole action log.
   */
  async reload() {
    const [recs, acts, seq] = await this.db.tx(['records', 'actions', 'meta'], 'readonly', (t) =>
      Promise.all([t.getAll('records'), this.recent(t), t.get('meta', 'actionSeq')]));
    this.records = new Map((recs as Rec[]).map((r) => [r.id, r]));
    this.history = inOrder(acts).reverse().slice(0, this.historySize);
    this.seen = typeof seq === 'number' ? seq : 0;
    // changes still being saved stay on screen (they were shown at the tap)
    for (const input of this.pendingInputs.values()) this.overlay(input);
  }

  /** The newest actions for the history list; the hidden ones among them don't take a place. */
  private async recent(t: Tx): Promise<Action[]> {
    for (let n = this.historySize; ; n *= 2) {
      const acts = (await t.recentActions(n)) as Saved[], shown = acts.filter(shownInHistory);
      if (shown.length >= this.historySize || acts.length < n) return readable(t, shown);
    }
  }

  /**
   * Catch up with the database before deciding on what it holds (the Coach, before and after an answer): one small read
   * when nothing was saved since this copy last saw it, which is the usual case; everything again otherwise.
   */
  async refresh() {
    const seq = await this.meta<number>('actionSeq');
    if ((typeof seq === 'number' ? seq : 0) !== this.seen) await this.reload();
  }

  /** Show an action's changes in memory before the database has them (the tap path). Best effort: the write decides. */
  private overlay(input: ActionInput & { id: string }) {
    try {
      const cur = new Map<string, Rec | undefined>();
      for (const op of input.ops) {
        const k = op.op === 'create' || op.op === 'put' ? (op.record as { id: string }).id : op.id;
        cur.set(k, this.records.get(k));
      }
      const { next } = planOps(input.ops, cur as Map<string, never>, this.ctx(input.id, input.source ?? 'tap'));
      for (const [k, r] of next) this.records.set(k, r as unknown as Rec);
    } catch { /* the real write reports the problem */ }
  }

  // ── writing ─────────────────────────────────────────────

  private ctx(actionId: string, source: Source): Ctx { return { actionId, now: this.now(), tz: this.tz(), source }; }

  /**
   * Write an action and wait for the database. All or nothing. Returns `duplicate` when this action id was already
   * written (here or in another tab), `noop` when it changes nothing.
   */
  commit(input: ActionInput): Promise<Result> {
    const id = input.id ?? newId('a');
    const run = () => this.write(id, input);
    this.inflight++;
    const p = this.queue.then(run, run).finally(() => { this.inflight--; });
    this.queue = p.catch(() => undefined);
    return p;
  }

  /**
   * The tap path: the change shows at once (pending), the write happens behind it. Returns the action id at once and the
   * promise of the result. If the write fails, the shown change is taken back and the action waits in `failures()`
   * for Retry; nothing is ever shown as saved before it is.
   */
  run(input: ActionInput): { id: string; result: Promise<Result> } {
    const id = input.id ?? newId('a');
    const full = { ...input, id };
    this.states.set(id, 'pending');
    this.pendingInputs.set(id, full);
    this.overlay(full);
    this.emit();
    const result = this.commit(full).then(async (r) => {
      this.pendingInputs.delete(id);
      // A guarded update can lose a race after it was optimistically displayed.
      const guardedMiss = (r.status === 'saved' || r.status === 'noop') && full.ops.some((op) =>
        op.op === 'update' && (op.ifUnset || op.ifMatches) && !r.action?.changes.some((change) => change.id === op.id));
      if (r.status === 'duplicate' || guardedMiss) await this.reload();
      if (r.status === 'failed') {
        this.states.set(id, 'failed');
        this.failed.set(id, { input: full, error: r.error! });
        await this.reload();
      } else {
        this.states.set(id, 'saved');
        this.failed.delete(id);
      }
      this.emit();
      return r;
    });
    this.landed = this.landed.then(() => result).catch(() => undefined);
    return { id, result };
  }

  /** Try a failed action again (same id, so it can never land twice). */
  retry(actionId: string): { id: string; result: Promise<Result> } | null {
    const f = this.failed.get(actionId);
    return f ? this.run(f.input) : null;
  }

  /**
   * Says when a tap's save fails, with a Try again that runs it once more under the same action id (so it
   * can never land twice) and watches that try too. `tell` gets the Try again and what went wrong; nothing is said when it saved.
   * Try again works once per note, and only while nothing else has been saved or is waiting to be since the failure:
   * its changes were worked out from the data as it was then, so after a newer change (a Pause that failed, then the
   * workout finished) it would undo that change. Then it returns false and saves nothing (Codex, 13 Dec).
   */
  watchSave(id: string, result: Promise<Result>, tell: (tryAgain: () => boolean, error?: EngineError) => void): void {
    void result.then((r) => {
      if (r.status !== 'failed') return;
      const mark = this.changes;
      let used = false;
      tell(() => {
        if (used) return true;
        used = true;
        if (this.changes !== mark || this.inflight) return false;
        const again = this.retry(id);
        if (again) this.watchSave(again.id, again.result, tell);
        return true;
      }, r.error);
    }, () => undefined);
  }

  private async write(id: string, input: ActionInput): Promise<Result> {
    if (this.readOnly) return { status: 'failed', error: new EngineError('readOnly', NEWER) };
    const source = input.source ?? 'tap';
    let outcome: { r: Result; written?: Rec[]; quiet?: number };
    try {
      outcome = await this.db.tx(['records', 'actions', 'meta'], 'readwrite', async (t) => {
        await this.newerCheck(t);
        if (await t.get('actions', id)) return { r: { status: 'duplicate' } };
        const ctx = this.ctx(id, source);
        const log = input.opsFrom && await savedLog(t);
        let ops = input.opsFrom ? input.opsFrom((await t.getAll('records')) as AnyRecord[], unpack(log!))
          : input.opsFromWorkout ? input.opsFromWorkout.ops(await this.workoutRecords(t, input.opsFromWorkout))
          : input.ops;
        const ids = ops.map((op) => (op.op === 'create' || op.op === 'put' ? (op.record as { id: string }).id : op.id));
        const cur = new Map<string, Rec | undefined>();
        for (const k of new Set(ids)) cur.set(k, (await t.get('records', k)) as Rec | undefined);
        if (input.deleteOthers) {
          const named = new Set(ids);
          const others = ((await t.getAll('records')) as Rec[]).filter((r) => !named.has(r.id) && !r.deleted);
          for (const r of others) cur.set(r.id, r);
          ops = [...ops, ...others.map((r): Op => ({ op: 'delete', id: r.id, ifExists: true }))];
        }
        // a record an Undo removed counts as absent for a reviving put (import after an Undo); one the person deleted doesn't
        const revived: Op[] = [];
        for (const op of ops) {
          const was = op.op === 'put' && op.revive ? cur.get(op.record.id) : undefined;
          const by = (was?.deleted as { by?: string } | undefined)?.by;
          const undone = by ? (await savedAction(t, by))?.type === 'undo' : false;
          revived.push(undone && op.op === 'put' ? { ...op, when: 'always' } : op);
        }
        ops = revived;
        const planned = planOps(ops, cur as Map<string, never>, ctx);
        const { note, ...mark } = input.mark?.() ?? {}, nothing = !planned.changes.length;
        if (nothing && !note) return { r: { status: 'noop' } };
        const seq = await this.nextSeq(t);
        const action: Action = { id, at: ctx.now, tz: ctx.tz, source, type: nothing ? CHECKED : input.type, label: input.label, changes: planned.changes, seq, ...mark };
        if (nothing) { await Promise.all([t.put('actions', action), t.put('meta', seq, 'actionSeq')]); return { r: { status: 'noop' }, quiet: seq }; }
        const written = [...planned.next.values()] as unknown as Rec[];
        await Promise.all([...written.map((r) => t.put('records', r)), t.put('actions', log ? pack(action, log) : action), t.put('meta', seq, 'actionSeq')]);
        return { r: { status: 'saved', action }, written };
      });
    } catch (e) { return { status: 'failed', error: asEngineError(e) }; }
    if (outcome.r.status === 'saved') await this.afterWrite(outcome.r.action!, outcome.written!);
    else if (outcome.r.status === 'duplicate' || (outcome.quiet !== undefined && outcome.quiet !== this.seen + 1)) await this.reload();
    else if (outcome.quiet !== undefined) this.seen = outcome.quiet;
    return outcome.r;
  }

  /** A workout's own stored records and the named ones, for `opsFromWorkout`. */
  private async workoutRecords(t: Tx, w: { sessionId: string; ids?: string[] }): Promise<AnyRecord[]> {
    const out = new Map<string, AnyRecord>();
    for (const r of (await t.workoutParts(w.sessionId)) as AnyRecord[]) out.set(r.id, r);
    for (const id of [w.sessionId, ...(w.ids ?? [])]) {
      if (out.has(id)) continue;
      const r = (await t.get('records', id)) as AnyRecord | undefined;
      if (r) out.set(id, r);
    }
    return [...out.values()];
  }

  /**
   * A change this copy wrote is in the database: show it. `touched`: older actions it rewrote (an Undo marks the one it
   * undid). If another copy saved something in between (the saving order skipped a number), read everything again.
   */
  private async afterWrite(action: Action, written: Rec[], touched: Action[] = []) {
    this.changes++;
    if (action.seq !== this.seen + 1) { await this.reload(); this.landedChange(action); return; }
    this.seen = action.seq;
    for (const r of written) this.records.set(r.id, r);
    const newer = new Map(touched.map((a) => [a.id, a]));
    // the same order and cut-off as reading them all (by time, then saving order): a clock set back puts a new action
    // below newer ones, and when the list is full it may fall off it (Codex, 14 Dec)
    this.history = inOrder([...(shownInHistory(action) ? [action] : []), ...this.history.filter((a) => a.id !== action.id).map((a) => newer.get(a.id) ?? a)]).reverse().slice(0, this.historySize);
    this.landedChange(action);
  }

  private landedChange(action: Action) {
    // Reapply later optimistic edits to the newly confirmed values before notifying the page.
    for (const input of this.pendingInputs.values()) if (input.id !== action.id) this.overlay(input);
    this.channel?.postMessage({ action: action.id });
    this.emit();
  }

  /**
   * Undo one action. Puts back only what that action changed, and only where nothing newer changed it. On a conflict
   * nothing is written and the conflicts are returned, unless `skipConflicts` (then the rest is undone and the
   * conflicting records are left as they are).
   */
  undo(actionId: string, o: { id?: string; source?: Source; skipConflicts?: boolean } = {}): Promise<Result> {
    const id = o.id ?? newId('u');
    const run = () => this.writeUndo(id, actionId, o.source ?? 'tap', !!o.skipConflicts);
    this.inflight++;
    const p = this.queue.then(run, run).finally(() => { this.inflight--; });
    this.queue = p.catch(() => undefined);
    return p;
  }

  private async writeUndo(id: string, target: string, source: Source, skip: boolean): Promise<Result> {
    if (this.readOnly) return { status: 'failed', error: new EngineError('readOnly', NEWER) };
    let result: Result & { written?: Rec[]; touched?: Action[] };
    try {
      result = await this.db.tx(['records', 'actions', 'meta'], 'readwrite', async (t): Promise<Result & { written?: Rec[]; touched?: Action[] }> => {
        await this.newerCheck(t);
        if (await t.get('actions', id)) return { status: 'duplicate' };
        const ctx = this.ctx(id, source), { action, planned, conflicts, log, refused } = await this.undoPlan(t, ctx, target, skip);
        if (refused) return { status: 'conflict', conflicts };
        if (!planned.changes.length) return { status: 'noop', conflicts };
        const seq = await this.nextSeq(t);
        const undoAction: Action = { id, at: ctx.now, tz: ctx.tz, source, type: 'undo', label: `Undo: ${action.label}`, undoes: target, changes: planned.changes, seq };
        const written = [...planned.next.values()] as unknown as Rec[];
        const touched: Action[] = [{ ...action, undoneBy: id }];
        await Promise.all([...written.map((r) => t.put('records', r)), t.put('actions', log ? pack(undoAction, log) : undoAction),
          t.put('actions', { ...(await savedAction(t, target))!, undoneBy: id }), t.put('meta', seq, 'actionSeq')]);
        // undoing an Undo is a redo: the original change is live again, so it can be undone from its own entry
        if (action.undoes) {
          const orig = await savedAction(t, action.undoes), full = orig && await readAction(t, orig.id);
          if (orig && full) {
            const { undoneBy: _gone, ...rest } = orig, { undoneBy: _too, ...whole } = full;
            await t.put('actions', rest);
            touched.push(whole);
          }
        }
        return { status: 'saved', action: undoAction, conflicts, written, touched };
      });
    } catch (e) { return { status: 'failed', error: asEngineError(e) }; }
    const { written, touched, ...out } = result;
    // only what the Undo changed is read into memory, never the whole history again
    if (out.status === 'saved') await this.afterWrite(out.action!, written!, touched);
    // nothing written here; another copy may have saved meanwhile (a duplicate): catch up if so
    else { await this.refresh(); this.emit(); }
    return out;
  }

  /** What `undo(actionId, { skipConflicts: true })` would do now, for a question asked before it. Nothing is written. */
  async lookAtUndo(actionId: string): Promise<UndoLook | undefined> {
    return this.db.tx(['records', 'actions', 'meta'], 'readonly', async (t) => {
      const a = await savedAction(t, actionId);
      return !a || a.undoneBy ? undefined : this.undoPlan(t, this.ctx('look', 'tap'), actionId, true);
    });
  }

  /** What the Undo of `target` changes and has to leave. `refused`: it stops there and changes nothing. */
  private async undoPlan(t: Tx, ctx: Ctx, target: string, skip: boolean): Promise<UndoLook & { log?: Saved[]; refused: boolean }> {
    const action = await readAction(t, target);
    if (!action) throw new EngineError('notFound', 'There is no such change to undo.');
    // an import or restore brings in whole workouts and what they use: something added to them since keeps them. The same
    // when an Undo of one is taken back
    let first: Action | undefined = action;
    while (first?.undoes) first = await readAction(t, first.undoes);
    // a whole file is read in one go: asked for one by one, 1,644 records kept the question away for almost two seconds (OnePlus, 28 Dec)
    const all = first && /^(import|restore)\./.test(first.type) ? new Map((await t.getAll('records') as Rec[]).map((r) => [r.id, r])) : undefined;
    const cur = new Map<string, Rec | undefined>();
    for (const ch of action.changes) cur.set(ch.id, all ? all.get(ch.id) : (await t.get('records', ch.id)) as Rec | undefined);
    let hold: Set<string> | undefined, saved: Saved[] | undefined;
    if (first && all) {
      const log = unpack(saved = await savedLog(t));
      const since = new Map<string, Set<string>>();
      // taking it back and putting it back are its own steps, nothing the person did since
      const own = new Set([first.id]);
      for (const a of [...log].sort((x, y) => (x.seq ?? -1) - (y.seq ?? -1))) if (a.undoes && own.has(a.undoes)) own.add(a.id);
      for (const a of log) if (!own.has(a.id) && (a.seq ?? -1) > (action.seq ?? -1)) for (const ch of a.changes) since.set(ch.id, new Set([...(since.get(ch.id) ?? []), ...Object.keys(ch.after)]));
      hold = heldBack(action, all as Map<string, never>, ctx, since);
    }
    let planned = planUndo(action, cur as Map<string, never>, ctx, skip, hold);
    const said = (refused: boolean) => ({ action, planned, conflicts: planned.conflicts, refused, ...(saved ? { log: saved } : {}) });
    if (planned.conflicts.length && !skip) return said(true);
    const kept = hold ? undefined : await this.keptBack(t, action, cur, ctx);
    if (kept?.size) {
      planned = planUndo(action, cur as Map<string, never>, ctx, true, kept);
      // what he added keeps only what it is in; an Undo that can take nothing else back, a swap he trained on and a redo are refused whole
      const whole = action.undoes || action.changes.some((ch) => kept.has(ch.id) && ch.before && !ch.before.deleted);
      if (!skip && (whole || !planned.changes.length)) return said(true);
    }
    return said(false);
  }

  /** What this Undo has to leave because of something done since (`neededSince`, `doneOnSwapped`). Reads only what can need it. */
  private async keptBack(t: Tx, action: Action, cur: Map<string, Rec | undefined>, ctx: Ctx): Promise<Set<string>> {
    const made = action.changes.filter((ch) => (!ch.before || ch.before.deleted) && ['session', 'slot', 'exercise', 'routine'].includes(ch.kind));
    const all = new Map([...cur].filter((x): x is [string, Rec] => !!x[1]));
    if (made.some((ch) => ch.kind === 'exercise' || ch.kind === 'routine')) for (const r of (await t.getAll('records')) as Rec[]) all.set(r.id, r);
    else for (const id of new Set(made.map((ch) => (ch.kind === 'session' ? ch.id : (cur.get(ch.id)?.sessionId as string | undefined))))) {
      if (id) for (const r of (await t.workoutParts(id)) as Rec[]) all.set(r.id, r);
    }
    const kept = made.length ? neededSince(action, all.values() as never, ctx) : new Set<string>();
    const swapped = action.changes.find((ch) => ch.kind === 'slot' && ch.before && !ch.before.deleted && ch.after.exerciseId !== undefined);
    if (swapped) {
      for (const r of (await t.workoutParts(cur.get(swapped.id)?.sessionId as string)) as Rec[]) all.set(r.id, r);
      const slot = doneOnSwapped(action, all as Map<string, never>, await this.savedAfter(t, action));
      if (slot) for (const ch of action.changes) if (ch.id === slot || cur.get(ch.id)?.slotId === slot) kept.add(ch.id);
    }
    return kept;
  }

  /** Every action saved after this one, by the saving order; the whole log only when a clock set back hides some of them. */
  private async savedAfter(t: Tx, action: Action): Promise<Action[]> {
    const last = await t.get('meta', 'actionSeq'), n = (typeof last === 'number' ? last : 0) - (action.seq ?? 0);
    const after = async (acts: unknown[]) => (await readable(t, acts as Saved[])).filter((a) => a.id !== action.id && (a.seq ?? 0) > (action.seq ?? 0));
    const near = await after(await t.recentActions(n));
    return near.length >= n ? near : after(await savedLog(t));
  }

  // ── snapshots, migrations, wiping ───────────────────────

  /** A last-known-good copy of everything, kept before anything risky (migration, restore, import). */
  async snapshot(reason: string): Promise<Snapshot> {
    if (this.readOnly) throw new EngineError('readOnly', NEWER);
    return this.db.tx(['records', 'snapshots', 'meta'], 'readwrite', async (t) => {
      await this.newerCheck(t);
      const records = (await t.getAll('records')) as AnyRecord[];
      const old = ((await t.getAll('snapshots')) as Snapshot[]).sort((a, b) => a.seq - b.seq);
      const snap: Snapshot = { id: newId('k'), seq: (old.at(-1)?.seq ?? 0) + 1, at: this.now(), reason, schema: SCHEMA, records };
      await t.put('snapshots', snap);
      for (const s of old.slice(0, Math.max(0, old.length + 1 - SNAPSHOTS_KEPT))) await t.delete('snapshots', s.id);
      return snap;
    });
  }
  async snapshots(): Promise<Snapshot[]> {
    const all = (await this.db.tx(['snapshots'], 'readonly', (t) => t.getAll('snapshots'))) as Snapshot[];
    return all.sort((a, b) => b.seq - a.seq);
  }

  /**
   * Run any migrations the stored data needs, after a last-known-good copy. Newer data than this code: read-only.
   * The version is read again inside the transaction that writes it, so another tab that migrated meanwhile (to a newer
   * version, or to this one) is never written over (Codex, 3 Dec).
   */
  private async migrate() {
    const stored = (await this.meta<number>('schema'));
    if (stored === SCHEMA) return;
    if (stored !== undefined && stored > SCHEMA) { this.readOnly = true; return; }
    if (stored !== undefined) {
      try { await this.snapshot(`before migrating from schema ${stored} to ${SCHEMA}`); } catch (e) { if (this.readOnly) return; throw e; }
    }
    await this.db.tx(['records', 'meta'], 'readwrite', async (t) => {
      const now = await t.get('meta', 'schema');
      if (typeof now === 'number' && now > SCHEMA) { this.readOnly = true; return; }
      if (now === SCHEMA) return;
      if (typeof now === 'number') for (const r of (await t.getAll('records')) as Rec[]) await t.put('records', migrateRecord(r, now, MIGRATIONS));
      await t.put('meta', SCHEMA, 'schema');
    });
  }

  /**
   * Every record and every action (oldest first) as the database has them, read in one transaction so they belong to
   * the same moment: only saved changes, for backups.
   */
  async stored(): Promise<{ records: AnyRecord[]; actions: Action[] }> {
    const [records, actions] = await this.db.tx(['records', 'actions'], 'readonly', (t) => Promise.all([t.getAll('records'), t.getAll('actions')]));
    return { records: records as AnyRecord[], actions: inOrder([...unpack(actions as Saved[])]) };
  }
  /** Every record as the database has it (only saved changes). */
  async storedRecords(): Promise<AnyRecord[]> {
    return (await this.db.tx(['records'], 'readonly', (t) => t.getAll('records'))) as AnyRecord[];
  }
  /** Read an action and the current versions of the records it touched from one committed snapshot. */
  async storedChange(id: string): Promise<{ action: Action; records: (AnyRecord | undefined)[] } | undefined> {
    return this.db.tx(['actions', 'records'], 'readonly', async (t) => {
      const action = await readAction(t, id);
      if (!action) return undefined;
      const records = await Promise.all(action.changes.map((change) => t.get('records', change.id) as Promise<AnyRecord | undefined>));
      return { action, records };
    });
  }
  /** Every action ever written, oldest first (for backups). */
  async allActions(): Promise<Action[]> { return inOrder([...unpack(await this.db.tx(['actions'], 'readonly', savedLog))]); }

  async meta<T>(key: string): Promise<T | undefined> { return (await this.db.tx(['meta'], 'readonly', (t) => t.get('meta', key))) as T | undefined; }
  async setMeta(key: string, value: unknown) {
    if (this.readOnly) throw new EngineError('readOnly', NEWER);
    await this.db.tx(['meta'], 'readwrite', async (t) => { await this.newerCheck(t); await t.put('meta', value, key); });
  }

  /**
   * Inside every write: has a newer Aven 2 taken this data over since it was opened (another tab, after an update)?
   * Then this copy of the app must stop writing at once, before it writes anything in its older format (Codex, 3 Dec).
   */
  /** The next action's place in the saving order (see Action.seq), read and written in the action's own transaction. */
  private async nextSeq(t: Tx): Promise<number> {
    const last = await t.get('meta', 'actionSeq');
    return (typeof last === 'number' ? last : 0) + 1;
  }

  private async newerCheck(t: Tx) {
    const stored = await t.get('meta', 'schema');
    if (typeof stored === 'number' && stored > SCHEMA) { this.readOnly = true; throw new EngineError('readOnly', NEWER); }
  }

}

/** Aven 2's "delete everything": only its own databases and `a2` keys. Never anything else on the site. */
export async function deleteEverything(idb: IDBFactory = globalThis.indexedDB, ls: Storage | undefined = globalThis.localStorage, name = DB_NAME): Promise<void> {
  if (!name.startsWith('a2')) throw new Error('Aven 2 only deletes a2 databases');
  await new Promise<void>((res, rej) => { const r = idb.deleteDatabase(name); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res(); });
  if (ls) for (const k of Object.keys(ls)) if (k.startsWith('a2')) ls.removeItem(k);
}
