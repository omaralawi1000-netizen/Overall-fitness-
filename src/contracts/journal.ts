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
 * can't break a rest); `wall` is ordinary time, kept for history and for after a restart. The state remembers how the two
 * stood (`clock`), so a clock that is put right, or a restart, is noticed and the workout's times put right (`clock.moved`).
 */
import { BY_NAME, LIMITS, readRequest, type CommandRequest } from './commands';
import { readFormat, type Read } from './format';

/** 2 (22 Dec): sets left out, a paused workout, the clocks. Format 1 is still read. */
export const JOURNAL_FORMAT = 2;
/** After this long past a rest's end, a rest-over alert that is still owed is no longer sounded (§2.2). */
export const LATE_ALERT_MS = 20_000;
/** A rest handed over that ended this shortly before still rings (−15 that ended it, a tick on its way here); one that ended longer ago was seen on the screen. */
export const JUST_OVER_MS = 2000;
/** Two ends of a rest closer than this are the same rest: history and the core each round their clocks. */
export const SAME_REST_MS = 1500;

export interface Numbers { kg?: number; reps?: number; durationSec?: number; distanceM?: number }
/** How many changes `undo.last` can walk back. */
const UNDO_KEPT = 20;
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
  /** the same set the last time he did this exercise, as its row in the app shows it: only to be read, on the wrist */
  last?: Numbers;
  /** left out of what is still to do (skipped, or trimmed by a short finish): passed over, never counted */
  out?: true;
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
  /** running; over with the alert owed; over and settled (Android was asked, or it was too late to sound); standing still */
  phase: 'running' | 'owed' | 'settled' | 'paused';
  /** paused: what is left of it (0: it was over) */
  leftMs?: number;
}

/** Kept by the undo stack so `undo.last` can put things back exactly. */
type UndoEntry =
  /** `rest`: the one that Done ended. It counts on in here, so taking the Done back finds it where it would have been */
  | { seq: number; command: 'set.done'; setId: string; out?: true; rest?: CoreRest }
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
  paused?: true;
  /** ordinary time minus time-since-boot when last looked at, and which run of the phone that was */
  clock?: { offset: number; boot?: number };
  /** the line at which the clock was set, until the workout is handed over by someone who has read that line */
  clockSetAt?: number;
  /** what the lock screen's words are written in */
  lang?: 'en' | 'da';
  unit?: 'kg' | 'lb';
}

/** What a line did, so the engine can record it without deciding anything. */
export interface Effect {
  setId?: string;
  /** set.done: the numbers logged, and the exercise they are of (he may be swapping it in the app right then) */
  logged?: Numbers & { atWall: number };
  exerciseId?: string;
  /** set.done: the workout was paused and carries on with it */
  resumed?: true;
  /** set.adjust, and the undo of one: the set's plan after this line */
  plan?: Numbers;
  /** workout.start, workout.edit, the undo of an edit, and clock.moved with `shiftMs`: the whole list after this line */
  sets?: CoreSet[];
  /** workout.start: the name and routine the engine prepared */
  title?: string;
  routineId?: string;
  /** undo.last: the line it reverts, and what kind that was */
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
  /** workout.finish: how it ended (closed: history had closed it already), and where the end is */
  ended?: 'finished' | 'discarded' | 'closed';
  end?: 'now' | 'lastSet';
  /** clock.moved: how far the clock was set; every time the core has moves with it (absent after a restart: not known) */
  shiftMs?: number;
  /** clock.moved with `shiftMs`: the workout stood still then */
  paused?: true;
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
  | 'stale' | 'not_next' | 'no_change' | 'bad_value' | 'nothing_to_log' | 'nothing_to_undo'
  | 'no_rest' | 'old_ticket' | 'not_due' | 'invalid';

export type Decision = { ok: true; line: JournalLine; state: CoreState } | { ok: false; refused: Refusal; detail?: string };

const clone = <T>(v: T): T => structuredClone(v);
/** The set to do next, by the engine's own rule (training.ts `nextSet`): the first open one after the set ticked last,
 *  else the first open one anywhere. */
export function nextSet(sets: readonly CoreSet[]): CoreSet | undefined {
  const open = (x: CoreSet) => !x.done && !x.out;
  let last = -1;
  sets.forEach((x, i) => { if (x.done && (last < 0 || x.done.atWall >= sets[last].done!.atWall)) last = i; });
  return sets.find((x, i) => i > last && open(x)) ?? sets.find(open);
}
const hasNumber = (x: Numbers) => NUMBER_KEYS.some((k) => typeof x[k] === 'number');
const ticketFor = (workoutId: string, rev: number) => `${workoutId}#${rev}`;

/** Check a list of sets handed to the core: unique ids, sane numbers, known types. A hand-over (`handed`) comes from
 *  history, which writes nothing back from it, so its exercises may take turns, each set with a rest of its own. */
const SET_KEYS: readonly string[] = ['id', 'slotId', 'exerciseId', 'exercise', 'type', 'plan', 'done', 'last', 'restSec', 'out'];

export function readSets(raw: unknown, handed = false): { ok: true; sets: CoreSet[] } | { ok: false; error: string } {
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
    if (o.out !== undefined && o.out !== true) return { ok: false, error: `${at}: out is true or not there` };
    const plan = saneNumbers(o.plan);
    if (plan) return { ok: false, error: `${at}: plan ${plan}` };
    const last = o.last === undefined ? undefined : saneNumbers(o.last);
    if (last) return { ok: false, error: `${at}: last ${last}` };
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
  const seen = new Map<string, string>();
  for (const [i, s] of sets.entries()) {
    const prev = sets[i - 1];
    if ((seen.get(s.slotId) ?? s.exerciseId) !== s.exerciseId) return { ok: false, error: `set ${i + 1}: one exercise slot holds two exercises` };
    if (!handed && prev && prev.slotId === s.slotId) {
      // history keeps one rest per exercise, so its sets share it
      if (prev.restSec !== s.restSec) return { ok: false, error: `set ${i + 1}: sets of one exercise have different rests` };
      continue;
    }
    if (!handed && seen.has(s.slotId)) return { ok: false, error: `set ${i + 1}: comes back to an exercise after another one` };
    seen.set(s.slotId, s.exerciseId);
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
 * `pastSeq`: the last line this workout already has in the core's journal, when the state has moved on to another one (0: none).
 */
export function decide(state: CoreState | null, raw: unknown, pastSeq = 0): Decision {
  const r = readRequest(raw);
  if (!r.ok) return { ok: false, refused: 'invalid', detail: r.error };
  if (r.spec.owner !== 'core') return { ok: false, refused: 'invalid', detail: `${r.spec.name} is not a live-workout command` };
  const q = r.request;
  const p = q.params;
  const workoutId = q.workoutId!, atMono = q.atMono!, atWall = q.atWall;
  const clock = { offset: atWall - atMono, ...(q.boot !== undefined ? { boot: q.boot } : {}) };
  const words = { ...(p.lang ? { lang: p.lang as 'en' | 'da' } : {}), ...(p.unit ? { unit: p.unit as 'kg' | 'lb' } : {}) };

  if (q.command === 'workout.start') {
    if (state && state.status === 'running') return { ok: false, refused: 'already_running' };
    if ((state && state.workoutId === workoutId) || pastSeq > 0) return { ok: false, refused: 'finished' };
    if (q.forRev !== 0) return { ok: false, refused: 'stale' };
    const sets = readSets(p.sets);
    if (!sets.ok) return { ok: false, refused: 'bad_value', detail: sets.error };
    if (sets.sets.some((s) => s.done)) return { ok: false, refused: 'bad_value', detail: 'a new workout has no sets done' };
    const next: CoreState = { kind: 'aven.workout-core', format: JOURNAL_FORMAT, workoutId, title: p.title as string,
      ...(p.routineId ? { routineId: p.routineId as string } : {}), rev: 1, seq: 1, status: 'running', sets: clone(sets.sets), rest: null, undo: [], clock, ...words };
    return accept(next, q, { sets: clone(sets.sets), title: next.title, ...(next.routineId ? { routineId: next.routineId } : {}) });
  }

  // The open workout as history has it now. History holds every line already, so what it says is newer than the state here
  // (a line it hasn't seen raised the revision, and then this is refused as stale). Its lines are numbered on from the last
  // one anyone knows of, so a new line can never carry the number of one history already holds, and its revision is that
  // number: no old button fits it. A rest that is still the same one is left alone, so its alarm rings once, on time.
  if (q.command === 'workout.adopt') {
    const held = state?.status === 'running' ? state : null;
    if (held && held.workoutId !== workoutId) return { ok: false, refused: 'already_running' };
    if (q.forRev !== (held ? held.rev : 0)) return { ok: false, refused: 'stale' };
    // its times are still the old clock's: the next Done here would be put after them, up to that far off
    if (held?.clockSetAt && held.clockSetAt > (p.afterSeq as number)) return { ok: false, refused: 'stale', detail: 'the clock was set' };
    const sets = readSets(p.sets, true);
    if (!sets.ok) return { ok: false, refused: 'bad_value', detail: sets.error };
    const seq = Math.max(state?.workoutId === workoutId ? state.seq : 0, pastSeq, p.afterSeq as number) + 1;
    const given = p.rest as { afterSetId: string; totalSec: number; endsAtWall: number; leftMs?: number } | undefined;
    const paused = p.paused === true;
    const running = !paused && held?.rest && held.rest.phase !== 'paused' ? held.rest : null;
    const kept = !!given && !!running && running.afterSetId === given.afterSetId && running.totalSec === given.totalSec && Math.abs(running.endsAtWall - given.endsAtWall) < SAME_REST_MS;
    let rest: CoreRest | null = kept ? running : null;
    if (given && !kept) {
      const most = given.totalSec * 1000;
      const left = Math.min(most, paused ? given.leftMs ?? 0 : given.endsAtWall - atWall);
      const { afterSetId, totalSec } = given;
      const was = held?.rest?.afterSetId === afterSetId ? held.rest : undefined;
      // its set was done here already, and another rest or none has come since: a Done was taken back in Aven, which he was looking
      // at. One that ran out meanwhile is shown as over, without a sound
      const back = !was && held?.sets.some((x) => x.id === afterSetId && x.done);
      const heard = back || (!!was && was.phase !== 'running' && !(was.phase === 'paused' && was.leftMs! > 0));
      rest = { afterSetId, totalSec, endsAtMono: atMono + left, endsAtWall: atWall + left, ticket: ticketFor(workoutId, seq),
        ...(paused ? { phase: 'paused' as const, leftMs: left } : { phase: left > 0 || (!heard && -left <= JUST_OVER_MS) ? 'running' as const : 'settled' as const }) };
    }
    const next: CoreState = { kind: 'aven.workout-core', format: JOURNAL_FORMAT, workoutId, title: p.title as string,
      ...(p.routineId ? { routineId: p.routineId as string } : {}), rev: seq, seq, status: 'running', sets: clone(sets.sets), rest, undo: [],
      ...(paused ? { paused: true as const } : {}), clock, ...words };
    return accept(next, q, { rest, ...(kept ? {} : { ...armOf(rest), ...cancelOf(held?.rest ?? null) }) });
  }

  if (!state) return { ok: false, refused: 'no_workout' };
  if (state.workoutId !== workoutId) return { ok: false, refused: 'other_workout' };
  if (state.status === 'finished') return { ok: false, refused: 'finished' };

  // The clock was set, or the phone restarted: no revision either, for it can happen under any button.
  if (q.command === 'clock.moved') {
    const next: CoreState = { ...clone(state), seq: state.seq + 1, clock };
    const was = state.clock;
    if (was && was.boot === clock.boot) {
      const shiftMs = clock.offset - was.offset;
      if (shiftMs === 0) return { ok: false, refused: 'no_change' };
      const moved = (sets: CoreSet[]) => sets.map((x) => (x.done ? { ...x, done: { ...x.done, atWall: x.done.atWall + shiftMs } } : x));
      next.clockSetAt = next.seq;
      next.sets = moved(next.sets);
      next.undo = next.undo.map((u) => (u.command === 'workout.edit' ? { ...u, was: moved(u.was) } : u));
      next.undo = keptRests(next.undo, (r) => ({ ...r, endsAtWall: r.endsAtWall + shiftMs }));
      if (next.rest) next.rest = { ...next.rest, endsAtWall: next.rest.endsAtWall + shiftMs };
      return accept(next, q, { shiftMs, sets: clone(next.sets), ...(next.paused ? { paused: true as const } : {}), ...(next.rest ? { rest: next.rest } : {}), ...armOf(next.rest) });
    }
    next.undo = keptRests(next.undo, (r) => {
      const left = Math.min(r.totalSec * 1000, r.endsAtWall - atWall);
      return r.phase === 'paused' ? r : { ...r, endsAtMono: atMono + left, endsAtWall: atWall + left };
    });
    // Restarted: time-since-boot began again, so the rest is timed once more from the ordinary clock, never longer than it
    // was. One that ended long ago is over and stays quiet.
    if (next.rest && next.rest.phase !== 'paused') {
      const left = Math.min(next.rest.totalSec * 1000, next.rest.endsAtWall - atWall);
      next.rest = { ...next.rest, endsAtMono: atMono + left, endsAtWall: atWall + left, phase: -left > LATE_ALERT_MS ? 'settled' : next.rest.phase };
    }
    return accept(next, q, { ...(next.rest ? { rest: next.rest } : {}), ...armOf(next.rest), ...(next.rest?.phase === 'running' ? {} : cancelOf(state.rest)) });
  }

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
  const undone = (entry: UndoEntry) => [...base.undo, entry].slice(-UNDO_KEPT);
  // a rest belongs to the set that started it: with that set gone or not done any more, it ends
  const restAfter = (sets: CoreSet[]): Pick<Effect, 'rest' | 'cancel'> => {
    if (!state.rest || sets.find((x) => x.id === state.rest!.afterSetId)?.done) return {};
    base.rest = null;
    return { rest: null, ...cancelOf(state.rest) };
  };

  const still = (r: CoreRest): CoreRest => ({ ...r, phase: 'paused', leftMs: r.phase === 'running' ? Math.max(0, r.endsAtMono - atMono) : 0 });
  const goOn = ({ leftMs = 0, ...r }: CoreRest): CoreRest => ({ ...r, endsAtMono: atMono + leftMs, endsAtWall: atWall + leftMs, phase: leftMs > 0 ? 'running' : 'settled' });

  switch (q.command) {
    case 'set.done': {
      const set = state.sets.find((x) => x.id === p.setId);
      if (!set) return { ok: false, refused: 'not_next', detail: 'no such set' };
      if (set.done) return { ok: false, refused: 'no_change', detail: 'done already' };
      // a button drawn for one set logs that one only; the screen, where every set is in view, ticks any
      if ((q.source === 'lock' || q.source === 'watch') && nextSet(state.sets)?.id !== set.id) return { ok: false, refused: 'not_next' };
      const given = numbersOf(p);
      const numbers = hasNumber(given) ? given : clone(set.plan);
      if (!hasNumber(numbers)) return { ok: false, refused: 'nothing_to_log', detail: 'change the set first' };
      // times of done sets only go up: which set is next is read from them
      const at = Math.max(atWall, ...state.sets.map((x) => (x.done ? x.done.atWall + 1 : 0)));
      const done = { ...numbers, atWall: at };
      base.sets = base.sets.map((x) => {
        if (x.id !== set.id) return x;
        const { out: _out, ...kept } = x;
        return { ...kept, done };
      });
      const more = !!nextSet(base.sets);
      const rest: CoreRest | null = more && set.restSec > 0
        ? { afterSetId: set.id, totalSec: set.restSec, endsAtMono: atMono + set.restSec * 1000, endsAtWall: atWall + set.restSec * 1000, ticket: ticketFor(workoutId, rev), phase: 'running' }
        : null;
      base.rest = rest;
      delete base.paused;
      if (state.paused) base.undo = keptRests(base.undo, goOn);
      base.undo = undone({ seq: base.seq, command: 'set.done', setId: set.id, ...(set.out ? { out: true as const } : {}), ...(state.rest ? { rest: state.paused ? goOn(state.rest) : { ...state.rest } } : {}) });
      return accept(base, q, { setId: set.id, exerciseId: set.exerciseId, logged: { ...done },
        ...(state.paused ? { resumed: true as const } : {}), rest, ...armOf(rest), ...cancelOf(state.rest) });
    }
    case 'set.adjust': {
      const set = nextSet(state.sets);
      if (!set || set.id !== p.setId) return { ok: false, refused: 'not_next' };
      const change = numbersOf(p);
      if (!hasNumber(change)) return { ok: false, refused: 'bad_value', detail: 'nothing to change' };
      const plan = { ...set.plan, ...change };
      base.sets = base.sets.map((x) => (x.id === set.id ? { ...x, plan } : x));
      base.undo = undone({ seq: base.seq, command: 'set.adjust', setId: set.id, was: clone(set.plan) });
      return accept(base, q, { setId: set.id, plan: clone(plan) });
    }
    case 'rest.add': {
      const rest = state.rest, sec = p.sec as number;
      if (!rest) return { ok: false, refused: 'no_rest' };
      if (sec === 0) return { ok: false, refused: 'no_change' };
      const totalSec = Math.max(0, rest.totalSec + sec);
      if (rest.phase === 'paused') {
        base.rest = { ...rest, totalSec, leftMs: Math.max(0, rest.leftMs! + sec * 1000) };
        return accept(base, q, { rest: base.rest });
      }
      if (rest.phase !== 'running' && sec < 0) return { ok: false, refused: 'no_rest', detail: 'already over' };
      // longer: from its end, or from now once it is over; shorter: never before now (then its alarm goes off at once)
      const from = sec > 0 ? Math.max(rest.endsAtMono, atMono) : rest.endsAtMono;
      const endsAtMono = Math.max(atMono, from + sec * 1000);
      const moved: CoreRest = { ...rest, totalSec, endsAtMono, endsAtWall: rest.endsAtWall + (endsAtMono - rest.endsAtMono), ticket: ticketFor(workoutId, rev), phase: 'running' };
      base.rest = moved;
      return accept(base, q, { rest: moved, ...armOf(moved), ...cancelOf(rest) });
    }
    case 'rest.skip': {
      if (!state.rest) return { ok: false, refused: 'no_rest' };
      base.rest = null;
      return accept(base, q, { rest: null, ...cancelOf(state.rest) });
    }
    case 'workout.pause': {
      if (state.paused) return { ok: false, refused: 'no_change' };
      base.paused = true;
      if (state.rest) base.rest = still(state.rest);
      base.undo = keptRests(base.undo, still);
      return accept(base, q, { rest: base.rest, ...cancelOf(state.rest) });
    }
    case 'workout.resume': {
      if (!state.paused) return { ok: false, refused: 'no_change' };
      delete base.paused;
      if (state.rest) base.rest = { ...goOn(state.rest), ticket: ticketFor(workoutId, rev) };
      base.undo = keptRests(base.undo, goOn);
      return accept(base, q, { rest: base.rest, ...armOf(base.rest) });
    }
    case 'undo.last': {
      const last = state.undo[state.undo.length - 1];
      if (!last) return { ok: false, refused: 'nothing_to_undo' };
      base.undo = base.undo.slice(0, -1);
      if (last.command === 'set.done') {
        base.sets = base.sets.map((x) => {
          if (x.id !== last.setId) return x;
          const { done: _done, ...rest } = x;
          return last.out ? { ...rest, out: true as const } : rest;
        });
        // the rest that Done had ended counts on where it would have been by now. Over meanwhile: over, and no buzz for it
        const was = last.rest, own = !state.rest || state.rest.afterSetId === last.setId;
        if (was && own && base.sets.find((x) => x.id === was.afterSetId)?.done) {
          const back: CoreRest = { ...was, ticket: ticketFor(workoutId, rev), phase: was.phase === 'running' && was.endsAtMono <= atMono ? 'settled' : was.phase === 'owed' ? 'settled' : was.phase };
          base.rest = back;
          return accept(base, q, { undoes: last.seq, undid: last.command, setId: last.setId, rest: back, ...armOf(back), ...cancelOf(state.rest) });
        }
        return accept(base, q, { undoes: last.seq, undid: last.command, setId: last.setId, ...restAfter(base.sets) });
      }
      if (last.command === 'set.adjust') {
        base.sets = base.sets.map((x) => (x.id === last.setId ? { ...x, plan: clone(last.was) } : x));
        return accept(base, q, { undoes: last.seq, undid: last.command, setId: last.setId, plan: clone(last.was) });
      }
      base.sets = clone(last.was);
      return accept(base, q, { undoes: last.seq, undid: last.command, sets: clone(last.was), ...restAfter(base.sets) });
    }
    case 'workout.edit': {
      const sets = readSets(p.sets);
      if (!sets.ok) return { ok: false, refused: 'bad_value', detail: sets.error };
      base.sets = clone(sets.sets);
      base.undo = undone({ seq: base.seq, command: 'workout.edit', was: clone(state.sets) });
      return accept(base, q, { sets: clone(sets.sets), ...restAfter(base.sets) });
    }
    case 'workout.finish': {
      base.status = 'finished';
      base.rest = null;
      base.undo = [];
      delete base.paused;
      return accept(base, q, { rest: null, ended: (p.how as Effect['ended']) ?? 'finished', end: (p.end as Effect['end']) ?? 'now', ...cancelOf(state.rest) });
    }
  }
  return { ok: false, refused: 'invalid', detail: `no rule for ${q.command}` };
}

/** The numbers a request carries. */
function numbersOf(p: Record<string, unknown>): Numbers {
  const out: Numbers = {};
  for (const k of NUMBER_KEYS) if (p[k] !== undefined) out[k] = p[k] as number;
  return out;
}
/** The rests kept for a Done taken back, moved as the workout's own is: with the clock, a restart, a pause. */
const keptRests = (undo: UndoEntry[], move: (r: CoreRest) => CoreRest): UndoEntry[] => undo.map((u) => (u.command === 'set.done' && u.rest ? { ...u, rest: move(u.rest) } : u));
/** Only a running rest has an alarm: the one to arm for it, and the one to cancel when it goes. */
const armOf = (rest: CoreRest | null): Pick<Effect, 'arm'> => (rest?.phase === 'running' ? { arm: { ticket: rest.ticket, atMono: rest.endsAtMono, atWall: rest.endsAtWall } } : {});
const cancelOf = (rest: CoreRest | null): Pick<Effect, 'cancel'> => (rest?.phase === 'running' ? { cancel: rest.ticket } : {});

function accept(state: CoreState, q: CommandRequest, effect: Effect): Decision {
  const line: JournalLine = { kind: 'aven.journal-line', format: JOURNAL_FORMAT, workoutId: state.workoutId, seq: state.seq, rev: state.rev,
    requestId: q.requestId, source: q.source, command: q.command, atWall: q.atWall, atMono: q.atMono!, effect };
  return { ok: true, line, state: { ...state, format: JOURNAL_FORMAT } };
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
    const { workoutId } = (request ?? {}) as { workoutId?: unknown };
    const past = this.lines.reduce((n, l) => (l.workoutId === workoutId ? Math.max(n, l.seq) : n), 0);
    const d = decide(this.state, request, past);
    const answer: CoreAnswer = d.ok ? { status: 'accepted', seq: d.line.seq, rev: d.state.rev } : { status: 'refused', reason: d.refused, rev: this.state?.rev ?? null };
    if (d.ok) { this.state = d.state; this.lines.push(d.line); }
    if (typeof id === 'string' && id) this.answers.set(id, answer);
    return answer;
  }
}

/**
 * Every way back in (the service starting, the app opening, any button) compares the saved state with what is armed
 * and shown, and repairs it. Same boot only: `clock.moved` comes first when the phone restarted or its clock was set.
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
  if (!rest || rest.phase === 'settled' || rest.phase === 'paused') return { do: 'nothing' };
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
  // as loose as the hand-over: what the core took it must be able to give back (two exercises in turn; OnePlus, 24 Dec)
  const sets = readSets(o.sets, true);
  if (!sets.ok) return { ok: false, why: 'invalid', detail: sets.error };
  return { ok: true, value: raw as CoreState };
}

