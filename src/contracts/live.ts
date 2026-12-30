/**
 * The open workout, held in step between history and the phone's own part (the native workout core). docs/contracts.md,
 * "Who saves what".
 *
 * Aven saves first, as it always did: a tap in the app is an engine action and nothing waits for the core. Then the core is
 * told, with one command (`workout.adopt`): this is the open workout now. What is tapped while the phone is locked goes
 * the other way: the core saves it, and it is recorded into history here, line by line, before the core is told anything.
 *
 * So once the core's lines are recorded, history knows everything the core knows, and history is right. A hand-over that
 * never arrived (killed, restarted, no memory) is made again the next time anything happens. A tap on the lock screen in
 * the same moment makes the hand-over too old (`stale`): its line is recorded first, then the workout is handed over again.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Session, SetDone, Settings, Slot, WorkSet } from '../engine/model';
import { blockOf, canLog, countable, exerciseInfo, exerciseName, onlyFor, pastOf, performancesByExercise, shownSets } from '../engine/training';
import { newId } from '../engine/util';
import { forgotten, openDrafts, passOver, turns } from '../engine/workout';
import { LIMITS, type CommandRequest } from './commands';
import { nextSet, readLine, readState, SAME_REST_MS, type CoreAnswer, type CoreSet, type CoreState, type JournalLine, type Numbers } from './journal';
import { highestLine, readUnrecorded, recordedBefore, recordJournal } from './record';

/** What the core holds: its state, and the lines history hasn't been given yet. */
export interface Held {
  state: CoreState | null; lines: JournalLine[];
  /** a state this app can't read: only which workout it is and where it stands, enough to close it or hand it over anew */
  odd?: Pick<CoreState, 'workoutId' | 'rev' | 'seq' | 'status'> & { why: string };
  /** the workouts with a line this app can't read (a newer Aven's): theirs wait. null: a line that doesn't say whose it is */
  unread: (string | null)[];
}
/** The core's answer as it comes over, read. The tests' phone answers through here too, so what the app can't read shows there first. */
export function readHeld(raw: unknown): Held {
  const { state, lines } = raw as { state: unknown; lines: unknown[] };
  const s = state == null ? null : readState(state), o = state as CoreState;
  const unread = new Set<string | null>();
  const read = readUnrecorded(lines, (l) => {
    const r = readLine(l), id = (l as { workoutId?: unknown } | null)?.workoutId;
    if (!r.ok) unread.add(typeof id === 'string' ? id : null);
    return r;
  });
  return { state: s?.ok ? s.value : null, lines: read.lines, unread: [...unread],
    ...(s && !s.ok ? { odd: { workoutId: String(o.workoutId), rev: Number(o.rev) || 0, seq: Number(o.seq) || 0, status: o.status, why: s.why === 'tooNew' ? 'a newer format' : s.detail } } : {}) };
}
/** The core, from the app's side. Nothing here may hold up the screen. */
export interface CorePort {
  look(): Promise<Held>;
  /** the phone's clocks are filled in by the core */
  send(request: Omit<CommandRequest, 'atWall' | 'atMono'>): Promise<Held & { answer: CoreAnswer }>;
  recorded(workoutId: string, through: number): Promise<void>;
}
export interface LiveOptions { tz: () => string; lang: 'en' | 'da'; now: () => number; fault: (why: string) => void }

/** The open workout as the core takes it. */
export interface Handover {
  workoutId: string;
  params: { title: string; routineId?: string; sets: CoreSet[]; rest?: { afterSetId: string; totalSec: number; endsAtWall: number; leftMs?: number }; paused?: true; lang: 'en' | 'da'; unit: 'kg' | 'lb' };
}

/** The open workout: the newest, the same one the workout screen shows. */
export const openWorkout = (records: AnyRecord[]): Session | undefined => openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];

const NUMBERS = ['kg', 'reps', 'durationSec', 'distanceM'] as const;
/** Only numbers the core takes: one it would refuse is left out, so one odd number never keeps a workout off the lock screen. */
function sane(v: Omit<SetDone, 'at'>): Numbers {
  const out: Numbers = {};
  for (const k of NUMBERS) {
    const n = v[k], lim = LIMITS[k] as { min: number; max: number; int?: true };
    if (typeof n === 'number' && Number.isFinite(n) && n >= lim.min && n <= lim.max && (!lim.int || Number.isInteger(n))) out[k] = n;
  }
  return out;
}

/** What the core is told about the open workout: every set in the order it is done (a superset goes back and forth), each
 *  with the numbers its tick would log and the rest after it (none in the middle of a round). */
export function handover(records: AnyRecord[], session: Session, lang: 'en' | 'da'): Handover {
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const slots = records.filter((r): r is Slot => r.kind === 'slot' && r.sessionId === session.id && !r.deleted).sort((a, b) => a.order - b.order);
  const all = records.filter((r): r is WorkSet => r.kind === 'set' && r.sessionId === session.id && !r.deleted).sort((a, b) => a.order - b.order);
  const past = performancesByExercise(records, slots.map((s) => s.exerciseId), session.id);
  const per = new Map(slots.map((slot) => {
    const x = exerciseInfo(slot.exerciseId, records);
    const mine = all.filter((s) => s.slotId === slot.id);
    const last = pastOf(past.get(slot.exerciseId) ?? [], blockOf(slots, slot))[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
    const shown = new Map(shownSets(mine.filter((s) => !s.trimmed || s.done), last).map((s) => [s.set.id, s]));
    const restSec = Math.min(3600, Math.max(0, Math.round(slot.restSec ?? settings?.restDefaultSec ?? 120)));
    return [slot.id, { x, mine, shown, restSec }] as const;
  }));
  const sets = turns(slots.map((slot) => ({ slot, sets: passOver(per.get(slot.id)!.mine) }))).map(({ slot, set: s, straightOn }): CoreSet => {
    const { x, shown, restSec } = per.get(slot.id)!, values = sane(onlyFor(x.logType, shown.get(s.id)?.values ?? {})), before = sane(onlyFor(x.logType, shown.get(s.id)?.prev ?? {}));
    return { id: s.id, slotId: slot.id, exerciseId: slot.exerciseId, exercise: exerciseName(x, lang) || slot.exerciseId, type: s.type, restSec: straightOn ? 0 : restSec,
      // not enough to log, also when a number was left out as impossible (8050 for 80.50): then the lock screen asks him to
      // open Aven, as a tick on the screen opens the pad
      plan: canLog(x.logType, values) ? values : {},
      ...(Object.keys(before).length ? { last: before } : {}),
      ...(s.done ? { done: { ...sane(s.done), atWall: s.done.at } } : s.skipped || s.trimmed ? { out: true as const } : {}) };
  });
  const paused = session.state === 'paused';
  const r = session.rest;
  const after = sets.find((s) => s.id === r?.afterSetId && s.done) ?? sets.filter((s) => s.done).sort((a, b) => b.done!.atWall - a.done!.atWall)[0];
  // nothing left to rest for after the last set: the lock screen starts none there either, and nothing should ring
  const rest = r && after && nextSet(sets) ? { afterSetId: after.id, totalSec: Math.min(86_400, r.totalSec), endsAtWall: r.endsAt,
    ...(paused ? { leftMs: Math.min(86_400_000, r.pausedLeftMs ?? Math.max(0, r.endsAt - (session.pausedAt ?? r.endsAt))) } : {}) } : undefined;
  return { workoutId: session.id, params: { title: session.name.trim().slice(0, 80) || (lang === 'da' ? 'Træning' : 'Workout'), ...(session.routineId ? { routineId: session.routineId } : {}), sets,
    ...(rest ? { rest } : {}), ...(paused ? { paused: true as const } : {}), lang, unit: settings?.units.weight ?? 'kg' } };
}

const sameNumbers = (a: Numbers | undefined, b: Numbers | undefined) => !a === !b && NUMBERS.every((k) => a?.[k] === b?.[k]);

/** Does the core hold the workout as history has it? The plan and rest of a set that is done or left out say nothing any more. */
export function same(state: CoreState, want: Handover): boolean {
  const { params: p } = want;
  if (state.workoutId !== want.workoutId || state.title !== p.title || state.lang !== p.lang || state.unit !== p.unit || !!state.paused !== !!p.paused) return false;
  if (state.sets.length !== p.sets.length || nextSet(state.sets)?.id !== nextSet(p.sets)?.id) return false;
  if (!state.sets.every((a, i) => {
    const b = p.sets[i];
    return a.id === b.id && a.slotId === b.slotId && a.exerciseId === b.exerciseId && a.exercise === b.exercise && a.type === b.type && a.out === b.out
      && sameNumbers(a.done, b.done) && a.done?.atWall === b.done?.atWall && (!!a.done || !!a.out || (a.restSec === b.restSec && sameNumbers(a.plan, b.plan) && sameNumbers(a.last, b.last)));
  })) return false;
  const have = state.rest;
  if (!have || !p.rest) return !have === !p.rest;
  return have.afterSetId === p.rest.afterSetId && have.totalSec === p.rest.totalSec
    && Math.abs(p.paused ? (have.leftMs ?? 0) - p.rest.leftMs! : have.endsAtWall - p.rest.endsAtWall) < SAME_REST_MS;
}

/** The one thing to tell the core now, or nothing. A state that can't be read is never the workout as history has it: its
 *  workout is closed, or handed over anew. So whatever is wrong with it, it is gone with the next thing he does. */
function toTell({ state, odd }: Held, records: AnyRecord[], o: LiveOptions): Pick<CommandRequest, 'command' | 'workoutId' | 'forRev'> & { params: Record<string, unknown> } | null {
  const open = openWorkout(records);
  const held = state ?? odd, running = held?.status === 'running' ? held : null;
  const close = (s: NonNullable<typeof running>) => ({ command: 'workout.finish' as const, workoutId: s.workoutId, forRev: s.rev, params: { how: 'closed' } });
  if (running && running.workoutId !== open?.id) return close(running);
  if (!open) return null;
  // left open and forgotten: off the lock screen, so no old button works; the home offers to finish it, and it comes back
  // when he carries on
  if (forgotten(records, open, o.now())) return running ? close(running) : null;
  const want = handover(records, open, o.lang);
  if (running && state && same(state, want)) return null;
  return { command: 'workout.adopt', workoutId: want.workoutId, forRev: running?.rev ?? 0, params: { ...want.params } };
}

/** How often one run goes back and forth before it leaves the rest to the next one: each time means a tap on the lock screen in that very moment. */
const TRIES = 6;

/**
 * Keeps the two in step. `sync()` after every change in the app; `sync(true)` when the core may have changed by itself
 * (the app opened or came back to the front, the core said a line was saved). One run at a time; asked during a run, it
 * runs once more after it.
 */
export function liveSync(e: Engine, port: CorePort, o: LiveOptions) {
  let held: Held | null = null;
  let running: Promise<void> | null = null;
  let again = false, lookAgain = false;

  /** The core's lines into history. False: something is wrong, and the core must not be told anything on top of it. */
  async function record(h: Held): Promise<boolean> {
    if (h.odd) o.fault(`the phone's part can't be read: ${h.odd.why}`);
    if (h.unread.length) o.fault('the phone\'s part holds a newer workout: update Aven');
    if (h.unread.includes(null)) return false;
    // as below: only the open workout waits for its lines. Those of any other are kept, and hold nothing up.
    const waits = h.unread.includes(openWorkout(e.allRecords())?.id ?? null);
    if (!h.lines.length) return !waits;
    const settings = e.all('settings')[0];
    const done = await recordJournal(e, h.lines, { tz: o.tz(), dayStartHour: settings?.dayStartHour, after: recordedBefore(h.lines) });
    let ok = !waits;
    for (const [workoutId, r] of Object.entries(done)) {
      if (r.through > 0) await port.recorded(workoutId, r.through);
      if (!r.parked) continue;
      o.fault(`line ${r.parked.seq} of ${workoutId} is not in history: ${r.parked.why}`);
      // only the open workout waits for it: one that is over, or not in history at all (a backup was put back), holds
      // nothing else up. Its lines are kept.
      if (openWorkout(e.allRecords())?.id === workoutId) ok = false;
    }
    h.lines = h.lines.filter((l) => l.seq > done[l.workoutId].through); // what is stuck is tried again the next time
    return ok;
  }

  async function run(): Promise<void> {
    if (!held || lookAgain) { lookAgain = false; held = null; held = await port.look(); }
    for (let i = 0; i < TRIES; i++) {
      const h: Held = held!;
      held = null; // until this step went well: after a fault the next run looks afresh
      if (!(await record(h))) return;
      // what is still being saved may yet fail and be taken back
      await e.settle();
      const tell = toTell(h, e.allRecords(), o);
      if (!tell) { held = h; return; }
      // every line the core had when it was looked at is in history now, or this would not be reached
      const had = h.state ?? h.odd, read = had?.workoutId === tell.workoutId ? had!.seq : 0;
      const params = tell.command === 'workout.adopt' ? { ...tell.params, afterSeq: Math.max(read, await highestLine(e, tell.workoutId!)) } : tell.params;
      const { answer, ...now } = await port.send({ requestId: newId('a'), source: 'screen', ...tell, params });
      held = now;
      if (answer.status === 'refused' && !['stale', 'no_workout', 'other_workout', 'finished', 'already_running'].includes(answer.reason)) {
        o.fault(`${tell.command} was refused: ${answer.reason}`);
        await record(now);
        return;
      }
      // taken as it was handed over, with nothing tapped in between: done
      if (answer.status === 'accepted' && tell.command === 'workout.adopt' && now.lines.every((l) => l.command === 'workout.adopt')) {
        if (!(await record(now))) held = null;
        return;
      }
    }
  }

  return {
    sync(look = false): Promise<void> {
      if (look) lookAgain = true;
      if (running) { again = true; return running; }
      running = (async () => {
        do {
          again = false;
          try { await run(); } catch (why) { held = null; o.fault(String(why)); }
        } while (again);
        running = null;
      })();
      return running;
    },
  };
}
