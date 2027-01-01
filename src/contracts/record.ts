/**
 * DRAFT contract (docs/contracts.md): the engine's side of the journal (MASTER-PLAN.md §2.2).
 *
 * The engine records facts; it does not judge them a second time. It reads the core's accepted lines in order and
 * writes each into history as one action whose id is `journal:<workoutId>:<seq>`. That saved action is the note of
 * "this line is recorded", written in the same step as the line, so reading the journal twice records nothing twice.
 * A line that changes nothing in history (the rest timer's own lines) saves no action; it is read again on the next
 * pass and again changes nothing, which is harmless because nothing after it has been recorded yet. A line that
 * cannot be recorded (a bug) is parked and shown as a fault; later lines of that workout wait behind it, so nothing
 * is recorded out of order and nothing is quietly dropped.
 */
import type { Engine } from '../engine/engine';
import type { AnyRecord, Rest, Session, SetDone, SetPlan, Slot, WorkSet } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { dayKeyAt } from '../engine/time';
import { deepEqual } from '../engine/util';
import { beginPlanned, cameBack, discardSession, finishAtLastSet, finishSession, FORGOTTEN_AFTER_MS, noLastRest, pausedUntil, pauseSession, restTaken, resumeSession, startSession, untickSet } from '../engine/workout';
import { SURFACE_SOURCE } from './commands';
import type { CoreRest, CoreSet, JournalLine, Numbers } from './journal';

export const lineActionId = (line: Pick<JournalLine, 'workoutId' | 'seq'>) => `journal:${line.workoutId}:${line.seq}`;

/**
 * The last line of this workout already in history (0: none): the highest line whose action is saved, read from the
 * database itself, never from the recent-history list kept in memory.
 */
export async function lastRecorded(e: Engine, lines: readonly JournalLine[]): Promise<number> {
  const noted = lines.length ? (await notes(e)).get(lines[0].workoutId) ?? 0 : 0;
  for (const line of [...lines].sort((a, b) => b.seq - a.seq)) if (line.seq > noted && await e.storedChange(lineActionId(line))) return line.seq;
  return noted;
}

/**
 * How far each workout's lines were read. The lines' own actions say it too, but not all of it: one that changed nothing (a
 * Done for a set he had ticked in the app too) leaves no action, and read again after he unticks that set it would tick it
 * once more; and only the newest actions are in memory, so a core that lost its data would be given old numbers again.
 */
const NOTES = 'core.recorded';
/** Workouts it is kept for: one can be opened again long after. */
const NOTED = 200;
const notes = async (e: Engine) => new Map(Object.entries((await e.meta<Record<string, number>>(NOTES)) ?? {}));
async function note(e: Engine, workoutId: string, through: number) {
  const now = await notes(e);
  now.delete(workoutId); // the newest last
  await e.setMeta(NOTES, Object.fromEntries([...now, [workoutId, through]].slice(-NOTED)));
}

/** The highest line number history knows of for this workout, so a core that lost its own count goes on after it. */
export async function highestLine(e: Engine, workoutId: string): Promise<number> {
  const mine = `journal:${workoutId}:`;
  const noted = (await notes(e)).get(workoutId) ?? 0;
  return e.actions().reduce((n, a) => (a.id.startsWith(mine) ? Math.max(n, Number(a.id.slice(mine.length)) || 0) : n), noted);
}

/**
 * For a batch the core marks as it goes (it hands over only the lines after the last one it was told is recorded):
 * per workout, the line just before the batch's first, which is in history already. Without it a second pass can't
 * tell where it starts, because the lines it was told about are no longer in the batch, and the rest timer's own lines
 * have no action to find (review of 10 Dec, finding 1).
 */
export function recordedBefore(lines: readonly Pick<JournalLine, 'workoutId' | 'seq'>[]): Record<string, number> {
  const first = new Map<string, number>();
  for (const l of lines) first.set(l.workoutId, Math.min(first.get(l.workoutId) ?? Infinity, l.seq));
  return Object.fromEntries([...first].map(([w, seq]) => [w, seq - 1]));
}

/**
 * The core's unrecorded lines as this app can read them. A line it can't read (a newer format: "update Aven") stops its
 * workout there: the lines after it are left out, so they are neither recorded nor marked, and the core keeps the
 * unreadable one. A line too broken to say which workout it is stops them all. Without this the readable line after
 * it would be recorded and marked, and the mark would take the unread line with it (Codex, 13 Dec).
 */
export function readUnrecorded(raws: readonly unknown[], read: (raw: unknown) => { ok: boolean; value?: JournalLine }): { lines: JournalLine[]; unreadable: number } {
  const ok: JournalLine[] = [];
  const stop = new Map<string, number>();
  let unreadable = 0, blind = false;
  for (const raw of raws) {
    const r = read(raw);
    if (r.ok && r.value) { ok.push(r.value); continue; }
    unreadable++;
    const o = (raw && typeof raw === 'object' ? raw : {}) as { workoutId?: unknown; seq?: unknown };
    // no usable seq: the whole of its workout waits (the other workouts carry on)
    if (typeof o.workoutId === 'string') stop.set(o.workoutId, Math.min(stop.get(o.workoutId) ?? Infinity, typeof o.seq === 'number' && Number.isFinite(o.seq) ? o.seq : -Infinity));
    else blind = true;
  }
  return { lines: blind ? [] : ok.filter((l) => l.seq < (stop.get(l.workoutId) ?? Infinity)), unreadable };
}

/** Per workout: the last line now in history, and the line that stopped it, if one did. */
export type Recorded = Record<string, { through: number; parked?: { seq: number; why: string } }>;

/**
 * Record every line after the last one recorded, in order. A line that fails (or a missing line) stops that workout
 * only; the other workouts in the batch carry on. Lines that change nothing in history (the rest timer's own lines)
 * count as recorded without an action.
 */
export async function recordJournal(e: Engine, lines: readonly JournalLine[], o: { tz: string; dayStartHour?: number; after?: Readonly<Record<string, number>> }): Promise<Recorded> {
  const byWorkout = new Map<string, JournalLine[]>();
  for (const l of lines) byWorkout.set(l.workoutId, [...(byWorkout.get(l.workoutId) ?? []), l]);
  const out: Recorded = Object.create(null); // own keys only, whatever the workout id ("__proto__" too)
  for (const [workoutId, ls] of byWorkout) {
    const sorted = [...ls].sort((a, b) => a.seq - b.seq);
    // `after`: the line a restored recovery file's history already holds (written into the file at its cut-off). A
    // restore brings back the records, not the journal's own actions, so on a clean install this is the starting point.
    let last = Math.max(await lastRecorded(e, sorted), o.after && Object.hasOwn(o.after, workoutId) ? o.after[workoutId] : 0);
    let parked: Recorded[string]['parked'];
    for (const line of sorted) {
      if (line.seq <= last) continue;
      // a gap means a line is missing: stop this workout, never record past it (a take-over may number on from further)
      if (line.seq !== last + 1 && line.command !== 'workout.adopt') { parked = { seq: line.seq, why: `line ${last + 1} is missing` }; break; }
      if (silent(line)) { last = line.seq; continue; }
      const did = await recordLine(e, line, o);
      if (did.why) { parked = { seq: line.seq, why: did.why }; break; }
      last = line.seq;
      if (did.quiet) await note(e, workoutId, last);
    }
    if (last > ((await notes(e)).get(workoutId) ?? 0)) await note(e, workoutId, last);
    out[workoutId] = parked ? { through: last, parked } : { through: last };
  }
  return out;
}

/** Lines that say nothing new to history: a take-over or a closing repeats what history said, the rest timer's are its own. */
const silent = (l: JournalLine) => ['workout.adopt', 'rest.alarm', 'rest.alerted'].includes(l.command) || l.effect.ended === 'closed';

/** The lines history doesn't hold yet: the ones a file brings that a cut-off restore left out. */
export async function notRecorded(e: Engine, lines: readonly JournalLine[], after: Readonly<Record<string, number>>): Promise<JournalLine[]> {
  const through = new Map<string, number>();
  for (const id of new Set(lines.map((l) => l.workoutId))) through.set(id, Math.max(Object.hasOwn(after, id) ? after[id] : 0, await lastRecorded(e, lines.filter((l) => l.workoutId === id))));
  return lines.filter((l) => l.seq > through.get(l.workoutId)! && !silent(l));
}

/** Record one line: why it could not be recorded, or whether it changed nothing in history. */
async function recordLine(e: Engine, line: JournalLine, o: { tz: string; dayStartHour?: number }): Promise<{ why?: string; quiet?: true }> {
  const id = lineActionId(line);
  const source = SURFACE_SOURCE[line.source];
  try {
    // an Undo takes back only the Done it was for: not one typed in the app before it (that Done changed nothing here), nor
    // one ticked anew after it
    const at = (r: unknown) => (r as { done?: SetDone } | undefined)?.done?.at;
    const undoes = line.effect.undid === 'set.done' ? await e.storedChange(lineActionId({ workoutId: line.workoutId, seq: line.effect.undoes! })) : undefined;
    const its = at(undoes?.action.changes.find((c) => c.id === line.effect.setId)?.after);
    // Worked out inside the write, from what is saved: never from the screen's copy, which can show a change still
    // being saved (and maybe failing) as if it were in history. Only this workout's records are read (toOps needs no
    // other), so recording a line costs the same with two months of history or ten years.
    let why: string | undefined;
    const ops = (stored: AnyRecord[]) => {
      if (line.effect.undid === 'set.done' && at(stored.find((r) => r.id === line.effect.setId)) !== its) return [];
      const out = toOps(line, stored, { ...o, restSince: changedRestSince(e, line) });
      if (typeof out === 'string') { why = out; return []; }
      return out;
    };
    const ids = line.effect.setId ? [line.effect.setId] : [];
    const r = await e.commit({ id, type: `journal.${line.command}`, label: label(line), source, ops: [], opsFromWorkout: { sessionId: line.workoutId, ids, ops } });
    if (why) return { why };
    if (r.status === 'saved' || r.status === 'duplicate') return {};
    if (r.status === 'noop') return line.effect.setId ? { quiet: true } : {};
    return { why: r.error?.message ?? r.status };
  } catch (err) {
    return { why: err instanceof Error ? err.message : String(err) };
  }
}

/** The app changed the same rest after this line (skipped it, or added time) without having read the line yet. */
function changedRestSince(e: Engine, line: JournalLine): boolean {
  const now = line.effect.rest;
  return e.actions().some((a) => a.at > line.atWall && !a.id.startsWith('journal:') && a.changes.some((c) => c.id === line.workoutId && !!c.after && 'rest' in c.after
    && (!now || (c.before as { rest?: Rest } | null)?.rest?.afterSetId === now.afterSetId)));
}

function label(line: JournalLine): string {
  const what: Record<string, string> = { 'workout.start': 'Started the workout', 'set.done': 'Logged a set', 'set.adjust': 'Changed the next set',
    'rest.add': 'Changed the rest', 'rest.skip': 'Skipped the rest', 'undo.last': 'Undid the last change', 'workout.edit': 'Edited the workout',
    'workout.finish': line.effect.ended === 'discarded' ? 'Threw the workout away' : 'Finished the workout', 'workout.pause': 'Paused the workout', 'workout.resume': 'Resumed the workout',
    'clock.moved': 'The phone\'s clock was set' };
  return what[line.command] ?? line.command;
}

const NUMBERS = ['kg', 'reps', 'durationSec', 'distanceM'];
/** The core's plan holds only the numbers, and holds all of them: they replace the engine's numbers; anything else on
 * the engine's plan (a routine's rep range) stays. */
const planned = (was: SetPlan | undefined, n: Numbers): SetPlan => {
  // a time he cleared (0) isn't among the core's numbers, and stays cleared
  const keep = Object.fromEntries(Object.entries(was ?? {}).filter(([k, v]) => !NUMBERS.includes(k) || (k === 'durationSec' && v === 0)));
  return { ...keep, ...n };
};
const done = (d: Numbers & { atWall: number }): SetDone => {
  const { atWall, ...rest } = d;
  return { ...rest, at: atWall };
};

/**
 * The engine operations for one line, worked out from the records as they are, or why that is impossible. Reads only
 * the workout itself, its slots and sets, and the line's set (recordLine hands over just those).
 */
export function toOps(line: JournalLine, records: AnyRecord[], o: { tz: string; dayStartHour?: number; restSince?: boolean }): Op[] | string {
  const ef = line.effect;
  const byId = new Map(records.map((r) => [r.id, r]));
  const session = byId.get(line.workoutId) as Session | undefined;
  if (line.command === 'workout.start') {
    if (session && session.kind !== 'session') return 'the workout id is taken';
    // A workout planned ahead in history becomes the running one: started now, with the sets the core started with.
    if (session?.state === 'planned') {
      const synced = syncSets(session, ef.sets ?? [], records);
      return typeof synced === 'string' ? synced : [...beginPlanned(session, line.atWall, dayKeyAt(line.atWall, o.tz, o.dayStartHour ?? 0)), ...synced];
    }
    if (session) return [];
    return startSession({ id: line.workoutId, now: line.atWall, day: dayKeyAt(line.atWall, o.tz, o.dayStartHour ?? 0), name: ef.title ?? 'Workout', ...(ef.routineId ? { routineId: ef.routineId } : {}), slots: slotsOf(ef.sets ?? []) }).ops;
  }
  if (!session || session.kind !== 'session') return 'the workout is not in history';
  const set = ef.setId ? (byId.get(ef.setId) as WorkSet | undefined) : undefined;
  if (ef.setId && (!set || set.kind !== 'set')) return `set ${ef.setId} is not in history`;
  const open = !session.deleted && (session.state === 'active' || session.state === 'paused');
  // taken out in the app since: only a Done brings it back, and what else was said about it holds nothing up
  if (set?.deleted && line.command !== 'set.done') return restOps();
  switch (line.command) {
    case 'set.done': {
      const back = open ? null : tooLate(session, records, line.atWall);
      if (back === 'gone') return [];
      const slot = byId.get(set!.slotId) as Slot | undefined;
      const swapped = !!slot && !!ef.exerciseId && ef.exerciseId !== slot.exerciseId;
      // ticked in the app as well, in the same moment: it is one set, and what he typed there stays. On the exercise he had
      // swapped it for: he did both
      if (set!.done && !set!.deleted) return [...(swapped || session.deleted || session.state === 'discarded' ? back ?? [] : []), ...(swapped ? backOnItsOwn(session, records, slot, set!, line) : [])];
      // taken out in the app in the same moment: he did it, so it stays, with its exercise
      return [...restTaken(records, session, ef.logged!.atWall, false), ...(back ?? (open && session.state === 'paused' && (session.pausedAt ?? 0) <= line.atWall ? resumeSession(session, line.atWall) : cameBack(records, session, line.atWall).ops)),
        ...(slot?.deleted && !swapped ? [{ op: 'update' as const, id: slot.id, set: { deleted: null } }] : []),
        { op: 'update', id: set!.id, set: { done: done(ef.logged!), skipped: null, deleted: null } },
        ...(swapped ? backOnItsOwn(session, records, slot, set!, line) : []), ...restOps()];
    }
    case 'set.adjust':
      return [{ op: 'update', id: set!.id, set: { planned: planned(set!.planned, ef.plan!) } }];
    case 'rest.add':
      return restOps();
    case 'rest.skip': {
      const ops = restOps(); // none: he went on in the app since, and that kept it
      return ops.length ? [...restTaken(records, session, line.atWall, true), ...ops] : ops;
    }
    case 'workout.pause': {
      if (outdated()) return [];
      const back = cameBack(records, session, line.atWall);
      return [...back.ops, ...pauseSession(back.session, line.atWall), ...restOps()];
    }
    case 'workout.resume':
      return outdated() ? [] : [...resumeSession(session, line.atWall), ...restOps()];
    case 'undo.last':
      if (ef.undid === 'set.done')
        // no records: the core says itself which rest comes back
        return [...untickSet([], session, set!, line.atWall), ...restOps(),
        // over, and that was all there was in it: as empty as one thrown away, until its set comes again
        ...(session.state === 'finished' && !records.some((r) => r.kind === 'set' && r.sessionId === session.id && r.id !== set!.id && !r.deleted && r.done) ? [{ op: 'update' as const, id: session.id, set: { state: 'discarded' } }] : [])];
      if (ef.undid === 'set.adjust') return [{ op: 'update', id: set!.id, set: { planned: planned(set!.planned, ef.plan!) } }];
      // the undo of an edit carries the whole list as it was: history is made to match it, bringing back what the edit removed
      if (ef.undid === 'workout.edit') return edited(syncSets(session, ef.sets ?? [], records));
      return 'unknown undo';
    case 'workout.edit':
      return edited(syncSets(session, ef.sets ?? [], records));
    case 'workout.finish': {
      // finished on the watch or the locked phone, and a set done here after that: he went on
      if (!open || records.some((r) => r.kind === 'set' && !r.deleted && r.sessionId === session.id && !!r.done && r.done.at > line.atWall + 1000)) return [];
      // he took every set he did out in the app since: nothing is left in it, and it is thrown away, as the app's own Finish does
      const did = records.filter((r) => r.kind === 'set' && r.sessionId === session.id && r.done);
      return ef.ended === 'discarded' || (did.length && did.every((r) => r.deleted)) ? discardSession(session, line.atWall) : [...(ef.end === 'lastSet' ? finishAtLastSet(records, session) : finishSession(session, line.atWall)), ...noLastRest(records, session.id)];
    }
    case 'clock.moved':
      // set: every time moves with it, the rest's too; restarted: only the rest was timed again
      return ef.shiftMs ? (open ? shifted(session, records, line, o.dayStartHour ?? 0) : []) : restOps();
  }
  return `no rule for ${line.command}`;

  function edited(ops: Op[] | string): Op[] | string { return typeof ops === 'string' ? ops : [...ops, ...restOps()]; }
  /** He went on in the app after this line: ticked another set, paused or carried on there. That stands. */
  function outdated(): boolean {
    const at = Math.max(line.atWall, ef.logged?.atWall ?? 0);
    return session!.events.some((x) => x.at > at) || records.some((r) => r.kind === 'set' && !r.deleted && r.id !== ef.setId && r.sessionId === line.workoutId && !!r.done && r.done.at > at);
  }
  /** The rest as this line left it, if it changed it. The newest change to it wins: one made in the app since then stays. */
  function restOps(): Op[] {
    if (ef.rest === undefined || !open || o.restSince || outdated()) return [];
    return ef.rest || session!.rest ? [{ op: 'update', id: session!.id, set: { rest: ef.rest ? restOf(ef.rest, line.command === 'set.done' ? undefined : session!.rest, line.command === 'undo.last' ? (byId.get(ef.rest.afterSetId) as WorkSet | undefined)?.done?.at : undefined) : null } }] : [];
  }
}

/**
 * A set done on the watch comes in after its workout was over here (docs/watch.md, "Never dropped"). One he finished gets as long as
 * he trained. One thrown away with nothing in it comes back finished: Finish does that when no set has arrived yet, and he
 * can throw it away again, but lost sets he can't get back. One thrown away with sets in it was his own
 * choice, and stays so, unless he went on with it on the watch after that.
 */
function tooLate(s: Session, records: AnyRecord[], at: number): Op[] | 'gone' {
  if (s.deleted || s.state === 'discarded') {
    const thrown = s.deleted?.at ?? s.endedAt ?? 0;
    if (at <= thrown && records.some((r) => r.kind === 'set' && r.sessionId === s.id && r.done && (s.deleted || !r.deleted))) return 'gone';
    const events = s.events.filter((e) => e.type !== 'discard' && e.type !== 'finish' && e.at <= at);
    return [{ op: 'update', id: s.id, set: { deleted: null, state: 'finished', endedAt: at, pausedMs: pausedUntil({ ...s, events }, at), pausedAt: null, rest: null, events: [...events, { type: 'finish', at }] } }];
  }
  if (s.endedAt === undefined || at <= s.endedAt) return [];
  // hours after its end he wasn't training in between
  const was = s.endedAt, away = at - was >= FORGOTTEN_AFTER_MS;
  return [{ op: 'update', id: s.id, set: { endedAt: at, pausedMs: s.pausedMs + (away ? at - was : 0), events: [...s.events.filter((e) => e.type !== 'finish'),
    ...(away ? [{ type: 'pause' as const, at: was }, { type: 'resume' as const, at }] : []), { type: 'finish' as const, at }] } }];
}

/** `began`: its set was done then (a rest brought back) */
function restOf(r: CoreRest, was: Rest | undefined, began?: number): Rest {
  return { startedAt: was?.afterSetId === r.afterSetId ? was!.startedAt : began ?? r.endsAtWall - r.totalSec * 1000, endsAt: r.endsAtWall, totalSec: r.totalSec, afterSetId: r.afterSetId,
    ...(r.phase === 'paused' ? { pausedLeftMs: r.leftMs ?? 0 } : {}) };
}

/**
 * He swapped the exercise in the app in the same moment, and the set was done on the one before it: it goes back to that
 * one, in a slot of its own just before the new exercise, as a swap after a done set leaves it (training.ts `swapExercise`).
 * New ids end in the line's number: short, the same when it is read again, and never those of something he took out.
 */
function backOnItsOwn(session: Session, records: AnyRecord[], slot: Slot, set: WorkSet, line: JournalLine): Op[] {
  const exerciseId = line.effect.exerciseId!;
  const mine = records.filter((r): r is Slot | WorkSet => (r.kind === 'slot' || r.kind === 'set') && r.sessionId === session.id && !r.deleted);
  const there = mine.find((r) => r.kind === 'slot' && r.exerciseId === exerciseId && r.id.startsWith(`${slot.id}.`));
  const id = there?.id ?? `${slot.id}.l${line.seq}`;
  const inSlot = (slotId: string) => mine.filter((r) => r.kind === 'set' && r.slotId === slotId && r.id !== set.id).length;
  const another = (slotId: string, order: number, rest: Partial<WorkSet>): Op => ({ op: 'create', record: { id: `${set.id}.l${line.seq}`, kind: 'set', day: session.day, sessionId: session.id, slotId, order, type: set.type, ...rest } as NewRecord });
  return [
    ...(there ? [] : [...mine.flatMap((r): Op[] => (r.kind === 'slot' && r.order >= slot.order ? [{ op: 'update', id: r.id, set: { order: r.order + 1 } }] : [])),
      { op: 'create' as const, record: { id, kind: 'slot', day: session.day, sessionId: session.id, exerciseId, order: slot.order, ...(slot.restSec !== undefined ? { restSec: slot.restSec } : {}) } as NewRecord }]),
    ...(set.done && !set.deleted ? [another(id, inSlot(id), { done: done(line.effect.logged!) })] : [
      // what was planned since is for the new exercise, which still has one to do unless he took it out
      { op: 'update' as const, id: set.id, set: { slotId: id, order: inSlot(id), planned: null } },
      ...(slot.deleted || inSlot(slot.id) ? [] : [another(slot.id, 0, set.planned ? { planned: set.planned } : {})])]),
  ];
}

/**
 * The phone's clock was put right in the middle of a workout: its times move with it, so its length stays what it was. What
 * he did in the app since then is in the new clock already and stays. The core says what it had: those times are the old
 * clock's. Set forward, the times say it too: the old clock never got further than this.
 */
function shifted(session: Session, records: AnyRecord[], line: JournalLine, dayStartHour: number): Op[] {
  const ms = line.effect.shiftMs!, start = session.startedAt;
  const had = new Map((line.effect.sets ?? []).map((s) => [s.id, s.done && s.done.atWall - ms]));
  const setBefore = (s: WorkSet) => had.get(s.id) === s.done!.at || (ms > 0 && s.done!.at <= line.atWall - ms);
  // pauses are in order, and the last one before it left the workout paused or running, as the core had it
  const back = session.events.findIndex((e, i) => (ms > 0 && e.at > line.atWall - ms) || e.at < (session.events[i - 1]?.at ?? start ?? session.at));
  const most = back < 0 ? session.events.length : back;
  let old = most;
  while (old > 0 && (session.events[old - 1].type === 'pause') !== !!line.effect.paused) old--;
  old ||= most;
  const events = session.events.map((e, i) => (i < old ? { ...e, at: e.at + ms } : e));
  const mine = records.filter((r): r is Slot | WorkSet => (r.kind === 'slot' || r.kind === 'set') && r.sessionId === session.id && !r.deleted);
  const pausedNow = session.events.slice(old).some((e) => e.at === session.pausedAt);
  // carried on in the app since: that gave the rest its end anew, by the new clock, and counted a pause from the old one into
  // the new (27 Dec: with the clock an hour on, the rest was an hour too long and the workout an hour too short)
  const resumedNow = session.events.slice(old).some((e) => e.type === 'resume'), from = session.events[old - 1], to = session.events[old];
  const pausedMs = from?.type === 'pause' && to?.type === 'resume' ? session.pausedMs - Math.max(0, to.at - from.at) + Math.max(0, to.at - from.at - ms) : session.pausedMs;
  const pausedAt = session.pausedAt === undefined || pausedNow ? session.pausedAt : session.pausedAt + ms;
  const r = session.rest, after = r && mine.find((x) => x.id === r.afterSetId);
  const rest = r && (after?.kind === 'set' && after.done ? setBefore(after) : ms < 0 || r.startedAt <= line.atWall - ms)
    ? { ...r, startedAt: r.startedAt + ms, ...(resumedNow ? {} : { endsAt: r.endsAt + ms, ...(pausedNow && r.pausedLeftMs !== undefined ? { pausedLeftMs: Math.max(0, r.endsAt + ms - pausedAt!) } : {}) }) } : r;
  const day = start !== undefined && session.day === dayKeyAt(start, session.tz, dayStartHour) ? dayKeyAt(start + ms, session.tz, dayStartHour) : session.day;
  return [
    { op: 'update', id: session.id, set: { at: session.at + ms, events, ...(start !== undefined ? { startedAt: start + ms } : {}), ...(pausedAt !== undefined ? { pausedAt } : {}), pausedMs, ...(rest ? { rest } : {}), ...(day !== session.day ? { day } : {}) } },
    ...mine.flatMap((x): Op[] => {
      const set = { ...(day !== session.day ? { day } : {}), ...(x.kind === 'set' && x.done && setBefore(x) ? { done: { ...x.done, at: x.done.at + ms } } : {}) };
      return Object.keys(set).length ? [{ op: 'update', id: x.id, set }] : [];
    }),
  ];
}

function slotsOf(sets: CoreSet[]) {
  const slots: { id: string; exerciseId: string; restSec: number; sets: { id: string; type: 'warmup' | 'working'; planned: Numbers }[] }[] = [];
  for (const s of sets) {
    let slot = slots.find((x) => x.id === s.slotId);
    if (!slot) slots.push(slot = { id: s.slotId, exerciseId: s.exerciseId, restSec: s.restSec, sets: [] });
    slot.sets.push({ id: s.id, type: s.type, planned: { ...s.plan } });
  }
  return slots;
}

/** Make the workout's slots and sets in history match the core's list: create, update, reorder and delete. */
function syncSets(session: Session, target: CoreSet[], records: AnyRecord[]): Op[] | string {
  const mine = records.filter((r) => (r.kind === 'slot' || r.kind === 'set') && (r as Slot | WorkSet).sessionId === session.id);
  const byId = new Map(mine.map((r) => [r.id, r]));
  const ops: Op[] = [];
  const slotOrder = [...new Set(target.map((s) => s.slotId))];
  for (const [i, slotId] of slotOrder.entries()) {
    const first = target.find((s) => s.slotId === slotId)!;
    const slot = byId.get(slotId) as Slot | undefined;
    const want = { order: i, exerciseId: first.exerciseId, restSec: first.restSec };
    if (!slot) { ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day: session.day, sessionId: session.id, ...want } as NewRecord }); continue; }
    const change = diff(slot, want);
    if (slot.deleted) change.deleted = null; // brought back (the undo of an edit that removed it)
    if (Object.keys(change).length) ops.push({ op: 'update', id: slotId, set: change });
  }
  for (const slotId of slotOrder) {
    for (const [j, s] of target.filter((x) => x.slotId === slotId).entries()) {
      const set = byId.get(s.id) as WorkSet | undefined;
      const want = { slotId, order: j, type: s.type, planned: planned(set?.planned, s.plan), ...(s.done && !set?.done ? { done: done(s.done) } : {}) };
      if (!set) { ops.push({ op: 'create', record: { id: s.id, kind: 'set', day: session.day, sessionId: session.id, ...want } as NewRecord }); continue; }
      const change = diff(set, want);
      if (!s.done && set.done) change.done = null;
      if (!!s.out !== !!set.skipped) change.skipped = s.out ?? null;
      if (set.deleted) change.deleted = null;
      if (Object.keys(change).length) ops.push({ op: 'update', id: s.id, set: change });
    }
  }
  const keep = new Set([...slotOrder, ...target.map((s) => s.id)]);
  for (const r of mine) if (!r.deleted && !keep.has(r.id)) ops.push({ op: 'delete', id: r.id });
  return ops;
}

function diff(rec: object, want: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(want)) if (!deepEqual((rec as Record<string, unknown>)[k], v)) out[k] = v;
  return out;
}
