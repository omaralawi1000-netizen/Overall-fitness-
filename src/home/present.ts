/**
 * The one presenter between the home's rules (story.ts) and the screen. It owns the three things the rules leave to the
 * app (docs/DESIGN.md 9.3):
 * - **Shown once.** A story with a `seenKey` is marked seen after 1.5 s in the foreground, keeps showing for the rest of
 *   that visit even if its window passes while he looks (no flicker), and doesn't come back on the next visit. A workout
 *   starting, a session due, bedtime, changed data or anything he does ends that hold at once.
 * - **Buttons bound to what they showed.** Each press commits the exact occurrence the pill carried (this day's lunch,
 *   set 3, the rest after set 2, a session id) once, under its own transaction id; a second press on the same
 *   occurrence does nothing, and Undo reverses that transaction only.
 * - **The pill after a press.** A logged meal keeps its pill for 4 s, showing "Logged" with Undo, while the story
 *   underneath has already moved on; a workout's next state (the rest timer, the next set) shows at once with Undo on it
 *   for the same 4 s. A workout that becomes due replaces a held meal pill at once.
 */
import { home, type Facts, type Home, type Lang } from './story';

export type Pill = NonNullable<Home['pill']>;
export type Command = Pill['cmd'];

/** What the screen draws: the story, plus the transaction Undo would reverse and whether the pill is a logged one. */
export type Shown = Home & { undo?: string; logged?: boolean };

/** One id per thing a button can do, so a press can never land on another day's lunch or another set. */
export function occurrence(c: Command): string {
  switch (c.kind) {
    case 'logMeal': return `meal:${c.day}:${c.slot}:${c.meal}`;
    case 'start': return `start:${c.sessionId}`;
    case 'doneSet': return `set:${c.workoutId}:${c.setId}`;
    case 'skipRest': return `rest:${c.workoutId}:${c.afterSetId}`;
    default: return `${c.kind}:${c.workoutId}`;
  }
}

/** Stories that end a hold at once: something he has to act on now, or the night. */
const URGENT = new Set<Home['story']>(['running', 'start', 'bedtime', 'closed', 'asleep']);
const SEEN_AFTER_MS = 1500;
const AFTER_MS = 4000;

export class Presenter {
  private seen: Record<string, string> = {};
  private visit = 1;
  private hold?: Home;
  private looking?: { key: string; since: number };
  private done = new Map<string, string>();
  private after?: { pill: Pill; txn: string; until: number; meal: boolean };
  private seq = 0;
  private version = -1;
  private day?: number;

  /** He came back to the app: a new visit (stories shown once before stay away). */
  resume() { this.visit += 1; this.hold = undefined; this.looking = undefined; }

  /** What to draw at clock time `ms` (an elapsed clock, for the 1.5 s and the 4 s) from these facts. `version` changes
   * whenever his data changes (a correction ends a hold). Call it again at least once a second while the home shows. */
  show(f: Omit<Facts, 'seen' | 'visit'>, l: Lang, ms: number, version = 0): Shown {
    if (version !== this.version) { this.hold = undefined; this.version = version; }
    // a new day ends yesterday's hold: last night's "No Pull logged today." never hides this morning's Legs (Codex)
    const today = Math.floor(f.now / 1440);
    if (today !== this.day) { this.hold = undefined; this.day = today; }
    const visit = `v${this.visit}`;
    const fresh = home({ ...f, seen: this.seen, visit }, l);
    let h: Home = fresh;
    if (this.hold && fresh.story !== this.hold.story && !URGENT.has(fresh.story)) h = this.hold;
    else this.hold = fresh.seenKey ? fresh : undefined;
    // marked seen once it has been in front of him for 1.5 s
    if (h.seenKey && this.seen[h.seenKey] === undefined) {
      if (this.looking?.key !== h.seenKey) this.looking = { key: h.seenKey, since: ms };
      else if (ms - this.looking.since >= SEEN_AFTER_MS) this.seen[h.seenKey] = visit;
    }
    const a = this.after;
    if (a && ms >= a.until) this.after = undefined;
    if (this.after) {
      if (this.after.meal && h.story !== 'running' && h.story !== 'start') return { ...h, pill: this.after.pill, logged: true, undo: this.after.txn };
      if (!this.after.meal && h.pill) return { ...h, undo: this.after.txn };
    }
    return h;
  }

  /** He pressed the pill's button. Returns the transaction to commit, or null when this occurrence was already done. */
  act(pill: Pill, ms: number): string | null {
    const key = occurrence(pill.cmd);
    if (this.done.has(key)) return null;
    const txn = `t${++this.seq}`;
    this.done.set(key, txn);
    this.hold = undefined;
    this.after = { pill, txn, until: ms + AFTER_MS, meal: pill.cmd.kind === 'logMeal' };
    return txn;
  }

  /** Whether this exact occurrence was pressed here (a second tap on it does nothing). */
  pressed(cmd: Command): boolean { return this.done.has(occurrence(cmd)); }

  /** His data says the occurrence can happen again (a set unticked in Train, a meal deleted in Food): the press is free
   *  again. A transaction still showing its Undo keeps it. */
  release(cmd: Command) {
    const key = occurrence(cmd), txn = this.done.get(key);
    if (txn !== undefined && this.after?.txn !== txn) this.done.delete(key);
  }

  /** Undo reverses that one transaction: the occurrence can be pressed again. */
  undo(txn: string) {
    for (const [k, t] of this.done) if (t === txn) this.done.delete(k);
    if (this.after?.txn === txn) this.after = undefined;
    this.hold = undefined;
  }
}
