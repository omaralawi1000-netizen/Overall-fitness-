/**
 * DRAFT contract (docs/contracts.md): the live workout's journal (MASTER-PLAN.md §2.2).
 *
 * While a workout runs, the native workout core is its only owner. Every change, whoever makes it (a Done on the lock
 * screen, a weight change on the watch, an edit on the screen, Undo, Finish, an alarm), is a request to the core. The
 * core accepts or refuses on the spot. An accepted request becomes one journal line, saved in one step together with
 * the core's new state. The engine later records the lines in order into history and never judges them again.
 *
 * This file is the reference: the formats (`CoreState`, `JournalLine`) and `decide()`, the core's rules written in
 * TypeScript so they can be run and tested here. The Kotlin core must give the same answers on the same cases
 * (`examples/journal-cases.json`, which both sides run). The engine side (recording lines into history) is in
 * `record.ts`.
 *
 * Two clocks: `mono` is the phone's time since boot (rests are timed on it, so changing the clock or the time zone
 * can't break a rest); `wall` is ordinary time, kept for history and for after a restart.
 */
import { BY_NAME, LIMITS, readRequest, type CommandRequest } from './commands';
import { readFormat, type Read } from './format';

export const JOURNAL_FORMAT = 1;
/** After this long past a rest's end, a rest-over alert that is still owed is no longer sounded (§2.2). */
export const LATE_ALERT_MS = 20_000;

export interface Numbers { kg?: number; reps?: number; durationSec?: number; distanceM?: number }
const NUMBER_KEYS = ['kg', 'reps', 'durationSec', 'distanceM'] as const;

/** One set of the running workout, as the core holds it. Ids are the engine's own set and slot ids. */
export interface CoreSet {
  id: string;
  /** the engine's slot: one exercise in this workout */
  slotId: string;
  exerciseId: string;
  /** the name the lock screen and the wrist show */
  exercise: string;
  type: 'warmup' | 'working';
  /** what Done logs, unless changed first */
  plan: Numbers;
  done?: Numbers & { atWall: number };
  /** rest after this set, in seconds; 0 = none */
  restSec: number;
}

export interface CoreRest {
  afterSetId: string;
  totalSec: number;
  endsAtMono: number;
  endsAtWall: number;
  /** the alarm armed for this rest. Each alarm gets its own ticket, never used again: `<workoutId>#<rev>` */
  ticket: string;
  /** running; over with the alert owed; over and settled (Android was asked, or it was too late to sound) */
  phase: 'running' | 'owed' | 'settled';
}

/** Kept by the undo stack so `undo.last` can put things back exactly. */
type UndoEntry =
  | { seq: number; command: 'set.done'; setId: string }
  | { seq: number; command: 'set.adjust'; setId: string; was: Numbers }
  | { seq: number; command: 'workout.edit'; was: CoreSet[] };

/** The core's saved state. The lock screen, the wrist and the workout screen are drawn from this and only this. */
export interface CoreState {
  kind: 'aven.workout-core';
  format: number;
  workoutId: string;
  title: string;
  routineId?: string;
  /** goes up with every accepted line except the rest timer's own (rest.alarm, rest.alerted) */
  rev: number;
  /** the number of the last journal line */
  seq: number;
  status: 'running' | 'finished';
  sets: CoreSet[];
  rest: CoreRest | null;
  undo: UndoEntry[];
}

/** What a line did, so the engine can record it without deciding anything. */
export interface Effect {
  setId?: string;
  /** set.done: the numbers logged */
  logged?: Numbers & { atWall: number };
  /** set.adjust, and the undo of one: the set's plan after this line */
  plan?: Numbers;
  /** workout.start, workout.edit, and the undo of an edit: the whole list after this line */
  sets?: CoreSet[];
  /** workout.start: the name and routine the engine prepared */
  title?: string;
  routineId?: string;
  /** undo.last: the line it reverts and what kind that was */
  undoes?: number;
  undid?: UndoEntry['command'];
  /** the rest after this line, when this line changed it (null: no rest any more) */
  rest?: CoreRest | null;
  /** alarm to arm, beside the old one, before this line is saved */
  arm?: { ticket: string; atMono: number; atWall: number };
  /** alarm to cancel, after this line is saved */
  cancel?: string;
  /** rest.alerted: whether Android was asked to sound, or it was left quiet */
  how?: 'asked' | 'quiet';
}

export interface JournalLine {
  kind: 'aven.journal-line';
  format: number;
  workoutId: string;
  /** 1, 2, 3 … within this workout */
  seq: number;
  /** the core's revision after this line */
  rev: number;
  requestId: string;
  source: CommandRequest['source'];
  command: string;
  atWall: number;
  atMono: number;
  effect: Effect;
}

export type Refusal =
  | 'no_workout' | 'other_workout' | 'finished' | 'already_running'
  | 'stale' | 'not_next' | 'bad_value' | 'nothing_to_log' | 'nothing_to_undo'
  | 'no_rest' | 'old_ticket' | 'not_due' | 'invalid';

export type Decision = { ok: true; line: JournalLine; state: CoreState } | { ok: false; refused: Refusal; detail?: string };

const clone = <T>(v: T): T => structuredClone(v);
const nextSet = (s: CoreState) => s.sets.find((x) => !x.done);
const hasNumber = (x: Numbers) => NUMBER_KEYS.some((k) => typeof x[k] === 'number');
const ticketFor = (workoutId: string, rev: number) => `${workoutId}#${rev}`;

/** Check a list of sets handed to the core (start, edit): unique ids, sane numbers, known types. */
const SET_KEYS: readonly string[] = ['id', 'slotId', 'exerciseId', 'exercise', 'type', 'plan', 'done', 'restSec'];

export function readSets(raw: unknown): { ok: true; sets: CoreSet[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: 'not a list' };
  const ids = new Set<string>();
  for (const [i, s] of raw.entries()) {
    const o = s as Record<string, unknown> | null;
    const at = `set ${i + 1}`;
    if (!o || typeof o !== 'object') return { ok: false, error: `${at}: not an object` };
    // a field this format doesn't know is refused, never carried along (a newer field comes with a newer format)
    const unknown = Object.keys(o).find((k) => !SET_KEYS.includes(k));
    if (unknown) return { ok: false, error: `${at}: has unknown field ${unknown}` };
    for (const k of ['id', 'slotId', 'exerciseId', 'exercise'] as const) if (typeof o[k] !== 'string' || !o[k]) return { ok: false, error: `${at}: no ${k}` };
    if (ids.has(o.id as string)) return { ok: false, error: `${at}: id used twice` };
    ids.add(o.id as string);
    if (o.type !== 'warmup' && o.type !== 'working') return { ok: false, error: `${at}: type must be warmup or working` };
    if (typeof o.restSec !== 'number' || !Number.isInteger(o.restSec) || o.restSec < 0 || o.restSec > 3600) return { ok: false, error: `${at}: rest must be 0–3600 s` };
    const plan = saneNumbers(o.plan);
    if (plan) return { ok: false, error: `${at}: plan ${plan}` };
    if (o.done !== undefined) {
      const d = o.done as Record<string, unknown>;
      const bad = saneNumbers(d, ['atWall']);
      if (bad) return { ok: false, error: `${at}: done ${bad}` };
      if (typeof d?.atWall !== 'number' || !Number.isFinite(d.atWall)) return { ok: false, error: `${at}: done has no time` };
    }
  }
  // History keeps a workout as exercises in order, each with its sets in order and one rest. A list that comes back to
  // an exercise after another one (s1, s4, s2), or gives one exercise's sets different rests, can't be recorded as it
  // was done, so it is refused rather than changed later.
  const sets = raw as CoreSet[];
  const seen = new Set<string>();
  for (const [i, s] of sets.entries()) {
    const prev = sets[i - 1];
    if (prev && prev.slotId === s.slotId) {
      if (prev.exerciseId !== s.exerciseId) return { ok: false, error: `set ${i + 1}: one exercise slot holds two exercises` };
      // history keeps one rest per exercise, so its sets share it
      if (prev.restSec !== s.restSec) return { ok: false, error: `set ${i + 1}: sets of one exercise have different rests` };
      continue;
    }
    if (seen.has(s.slotId)) return { ok: false, error: `set ${i + 1}: comes back to an exercise after another one` };
    seen.add(s.slotId);
  }
  return { ok: true, sets };
}

function saneNumbers(raw: unknown, extra: string[] = []): string | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'is not an object';
  for (const [k, v] of Object.entries(raw)) {
    if (extra.includes(k)) continue;
    const lim = (LIMITS as Record<string, { min: number; max: number; int?: true }>)[k];
    if (!(NUMBER_KEYS as readonly string[]).includes(k) || !lim) return `has unknown field ${k}`;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lim.min || v > lim.max || (lim.int && !Number.isInteger(v))) return `${k} is not sane`;
  }
}

/**
 * The core's one decision. Pure: the same state and request always give the same answer. The caller (the Kotlin core)
 * saves `line` and `state` together in one step, and only then arms or cancels alarms as `line.effect` says (arm
 * before the save, beside the old alarm; cancel after).
 */
export function decide(state: CoreState | null, raw: unknown): Decision {
  const r = readRequest(raw);
  if (!r.ok) return { ok: false, refused: 'invalid', detail: r.error };
  if (r.spec.owner !== 'core') return { ok: false, refused: 'invalid', detail: `${r.spec.name} is not a live-workout command` };
  const q = r.request;
  const p = q.params;
  const workoutId = q.workoutId!, atMono = q.atMono!, atWall = q.atWall;

  if (q.command === 'workout.start') {
    if (state && state.status === 'running') return { ok: false, refused: 'already_running' };
    if (state && state.workoutId === workoutId) return { ok: false, refused: 'finished' };
    if (q.forRev !== 0) return { ok: false, refused: 'stale' };
    const sets = readSets(p.sets);
    if (!sets.ok) return { ok: false, refused: 'bad_value', detail: sets.error };
    if (sets.sets.some((s) => s.done)) return { ok: false, refused: 'bad_value', detail: 'a new workout has no sets done' };
    const next: CoreState = { kind: 'aven.workout-core', format: JOURNAL_FORMAT, workoutId, title: p.title as string,
      ...(p.routineId ? { routineId: p.routineId as string } : {}), rev: 1, seq: 1, status: 'running', sets: clone(sets.sets), rest: null, undo: [] };
    return accept(next, q, { sets: clone(sets.sets), title: next.title, ...(next.routineId ? { routineId: next.routineId } : {}) });
  }

  if (!state) return { ok: false, refused: 'no_workout' };
  if (state.workoutId !== workoutId) return { ok: false, refused: 'other_workout' };
  if (state.status === 'finished') return { ok: false, refused: 'finished' };

  // The rest timer's own lines are matched by ticket, not revision: an alarm is armed at one revision and fires later.
  if (q.command === 'rest.alarm' || q.command === 'rest.alerted') {
    const rest = state.rest;
    if (!rest || rest.ticket !== p.ticket) return { ok: false, refused: 'old_ticket' };
    if (q.command === 'rest.alarm') {
      if (rest.phase !== 'running') return { ok: false, refused: 'no_rest', detail: 'already over' };
      if (atMono < rest.endsAtMono) return { ok: false, refused: 'not_due' };
      const next = { ...clone(state), seq: state.seq + 1, rest: { ...rest, phase: 'owed' as const } };
      return accept(next, q, { rest: next.rest });
    }
    if (rest.phase !== 'owed') return { ok: false, refused: 'no_rest', detail: 'no alert owed' };
    const next = { ...clone(state), seq: state.seq + 1, rest: { ...rest, phase: 'settled' as const } };
    return accept(next, q, { rest: next.rest, how: p.how as 'asked' | 'quiet' });
  }

  if (q.forRev !== state.rev) return { ok: false, refused: 'stale', detail: `made for revision ${q.forRev}, now ${state.rev}` };
  const rev = state.rev + 1;
  const base: CoreState = { ...clone(state), rev, seq: state.seq + 1 };
  const running = state.rest?.phase === 'running' ? state.rest.ticket : undefined;

  switch (q.command) {
    case 'set.done': {
      const set = nextSet(state);
      if (!set || set.id !== p.setId) return { ok: false, refused: 'not_next' };
      if (!hasNumber(set.plan)) return { ok: false, refused: 'nothing_to_log', detail: 'change the set first' };
      const logged = { ...clone(set.plan), atWall };
      base.sets = base.sets.map((x) => (x.id === set.id ? { ...x, done: logged } : x));
      const more = base.sets.some((x) => !x.done);
      const rest: CoreRest | null = more && set.restSec > 0
        ? { afterSetId: set.id, totalSec: set.restSec, endsAtMono: atMono + set.restSec * 1000, endsAtWall: atWall + set.restSec * 1000, ticket: ticketFor(workoutId, rev), phase: 'running' }
        : null;
      base.rest = rest;
      base.undo = [...base.undo, { seq: base.seq, command: 'set.done', setId: set.id }];
      return accept(base, q, { setId: set.id, logged, rest, ...(rest ? { arm: { ticket: rest.ticket, atMono: rest.endsAtMono, atWall: rest.endsAtWall } } : {}), ...(running ? { cancel: running } : {}) });
    }
    case 'set.adjust': {
      const set = nextSet(state);
      if (!set || set.id !== p.setId) return { ok: false, refused: 'not_next' };
      const change: Numbers = {};
      for (const k of NUMBER_KEYS) if (p[k] !== undefined) change[k] = p[k] as number;
      if (!hasNumber(change)) return { ok: false, refused: 'bad_value', detail: 'nothing to change' };
      const plan = { ...set.plan, ...change };
      base.sets = base.sets.map((x) => (x.id === set.id ? { ...x, plan } : x));
      base.undo = [...base.undo, { seq: base.seq, command: 'set.adjust', setId: set.id, was: clone(set.plan) }];
      return accept(base, q, { setId: set.id, plan: clone(plan) });
    }
    case 'rest.add': {
      const rest = state.rest;
      if (!rest || rest.phase !== 'running') return { ok: false, refused: 'no_rest' };
      const ms = (p.sec as number) * 1000;
      const moved: CoreRest = { ...rest, totalSec: rest.totalSec + (p.sec as number), endsAtMono: rest.endsAtMono + ms, endsAtWall: rest.endsAtWall + ms, ticket: ticketFor(workoutId, rev) };
      base.rest = moved;
      return accept(base, q, { rest: moved, arm: { ticket: moved.ticket, atMono: moved.endsAtMono, atWall: moved.endsAtWall }, cancel: rest.ticket });
    }
    case 'rest.skip': {
      if (!running) return { ok: false, refused: 'no_rest' };
      base.rest = null;
      return accept(base, q, { rest: null, cancel: running });
    }
    case 'undo.last': {
      const last = state.undo[state.undo.length - 1];
      if (!last) return { ok: false, refused: 'nothing_to_undo' };
      base.undo = base.undo.slice(0, -1);
      if (last.command === 'set.done') {
        base.sets = base.sets.map((x) => {
          if (x.id !== last.setId) return x;
          const { done: _done, ...rest } = x;
          return rest;
        });
        const stops = state.rest?.afterSetId === last.setId;
        if (stops) base.rest = null;
        return accept(base, q, { undoes: last.seq, undid: last.command, setId: last.setId, ...(stops ? { rest: null } : {}), ...(stops && running ? { cancel: running } : {}) });
      }
      if (last.command === 'set.adjust') {
        base.sets = base.sets.map((x) => (x.id === last.setId ? { ...x, plan: clone(last.was) } : x));
        return accept(base, q, { undoes: last.seq, undid: last.command, setId: last.setId, plan: clone(last.was) });
      }
      base.sets = clone(last.was);
      return accept(base, q, { undoes: last.seq, undid: last.command, sets: clone(last.was) });
    }
    case 'workout.edit': {
      const sets = readSets(p.sets);
      if (!sets.ok) return { ok: false, refused: 'bad_value', detail: sets.error };
      base.sets = clone(sets.sets);
      base.undo = [...base.undo, { seq: base.seq, command: 'workout.edit', was: clone(state.sets) }];
      return accept(base, q, { sets: clone(sets.sets) });
    }
    case 'workout.finish': {
      base.status = 'finished';
      base.rest = null;
      base.undo = [];
      return accept(base, q, { rest: null, ...(running ? { cancel: running } : {}) });
    }
  }
  return { ok: false, refused: 'invalid', detail: `no rule for ${q.command}` };
}

function accept(state: CoreState, q: CommandRequest, effect: Effect): Decision {
  const line: JournalLine = { kind: 'aven.journal-line', format: JOURNAL_FORMAT, workoutId: state.workoutId, seq: state.seq, rev: state.rev,
    requestId: q.requestId, source: q.source, command: q.command, atWall: q.atWall, atMono: q.atMono!, effect };
  return { ok: true, line, state };
}

/** What the core answered a request with. A second request with the same id gets exactly this again. */
export type CoreAnswer =
  | { status: 'accepted'; seq: number; rev: number }
  | { status: 'refused'; reason: Refusal; rev: number | null };

/**
 * The reference core: `decide()` plus the journal and the answers kept for repeated request ids. In the app this is
 * Kotlin, with the line, the new state and the answer saved in one step on disk. Here it lives in memory, for tests.
 */
export class ReferenceCore {
  state: CoreState | null = null;
  readonly lines: JournalLine[] = [];
  private readonly answers = new Map<string, CoreAnswer>();

  handle(request: unknown): CoreAnswer {
    const id = (request as { requestId?: unknown } | null)?.requestId;
    if (typeof id === 'string') {
      const first = this.answers.get(id);
      if (first) return first;
    }
    const d = decide(this.state, request);
    const answer: CoreAnswer = d.ok ? { status: 'accepted', seq: d.line.seq, rev: d.state.rev } : { status: 'refused', reason: d.refused, rev: this.state?.rev ?? null };
    if (d.ok) { this.state = d.state; this.lines.push(d.line); }
    if (typeof id === 'string' && id) this.answers.set(id, answer);
    return answer;
  }
}

/**
 * Every way back in (the service starting, the app opening, any button) compares the saved state with what is armed
 * and shown, and repairs it. Same boot only: after a phone restart the time-since-boot clock starts again, and that
 * path is designed with the native session (docs/contracts.md, open points).
 */
export type Repair =
  | { do: 'nothing' }
  /** a rest is running and not due: make sure its alarm is armed (arming the same ticket again is harmless) */
  | { do: 'arm'; ticket: string; atMono: number }
  /** a rest ran out while nothing recorded it: send `rest.alarm` with this ticket */
  | { do: 'alarm'; ticket: string }
  /** the alert is owed and it is still within LATE_ALERT_MS: ask Android to sound, then send `rest.alerted` asked */
  | { do: 'alert'; ticket: string }
  /** the alert is owed but too late: show "rest over" with how long ago, then send `rest.alerted` quiet */
  | { do: 'quiet'; ticket: string; overForMs: number };

export function repair(state: CoreState | null, nowMono: number): Repair {
  const rest = state?.status === 'running' ? state.rest : null;
  if (!rest || rest.phase === 'settled') return { do: 'nothing' };
  if (rest.phase === 'running') return nowMono < rest.endsAtMono ? { do: 'arm', ticket: rest.ticket, atMono: rest.endsAtMono } : { do: 'alarm', ticket: rest.ticket };
  const over = nowMono - rest.endsAtMono;
  return over <= LATE_ALERT_MS ? { do: 'alert', ticket: rest.ticket } : { do: 'quiet', ticket: rest.ticket, overForMs: over };
}

/** Read a journal line written by the core. A newer format is left alone ("update Aven"), never misread. */
export function readLine(raw: unknown): Read<JournalLine> {
  const f = readFormat(raw, 'aven.journal-line', JOURNAL_FORMAT);
  if (!f.ok) return f;
  const o = raw as Record<string, unknown>;
  const spec = typeof o.command === 'string' ? BY_NAME.get(o.command) : undefined;
  if (!spec || spec.owner !== 'core') return { ok: false, why: 'invalid', detail: 'not a live-workout command' };
  for (const k of ['seq', 'rev', 'atWall', 'atMono'] as const) if (typeof o[k] !== 'number' || !Number.isFinite(o[k])) return { ok: false, why: 'invalid', detail: `no ${k}` };
  if (typeof o.workoutId !== 'string' || typeof o.requestId !== 'string') return { ok: false, why: 'invalid', detail: 'no ids' };
  if (!o.effect || typeof o.effect !== 'object') return { ok: false, why: 'invalid', detail: 'no effect' };
  return { ok: true, value: raw as JournalLine };
}

/** Read the core's saved state, for a surface drawing the running workout. */
export function readState(raw: unknown): Read<CoreState> {
  const f = readFormat(raw, 'aven.workout-core', JOURNAL_FORMAT);
  if (!f.ok) return f;
  const o = raw as Record<string, unknown>;
  if (typeof o.workoutId !== 'string' || typeof o.rev !== 'number' || (o.status !== 'running' && o.status !== 'finished')) return { ok: false, why: 'invalid', detail: 'missing fields' };
  const sets = readSets(o.sets);
  if (!sets.ok) return { ok: false, why: 'invalid', detail: sets.error };
  return { ok: true, value: raw as CoreState };
}

