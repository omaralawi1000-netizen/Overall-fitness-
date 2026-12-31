/**
 * Workouts as actions: start, pause, resume, tick a set, rest, finish, abandon, discard, delete. Each function returns the
 * operations for one action (engine.run / engine.commit write them), so every step is in the history and has Undo.
 *
 * Timers store end times, never a countdown (DATA-MODEL.md §5): the screen shows `endsAt − now`, so a reload or a locked
 * phone resumes at the right number and the first frame never jumps.
 */
import type { AnyRecord, Rest, Session, SessionState, SetDone, SetPlan, Slot, WorkSet } from './model';
import type { NewRecord, Op } from './plan';
import { addDays, dayKeyAt, MAX_DAY_START, wallClock } from './time';
import { deepEqual, newId } from './util';

const ev = (s: Session, type: Session['events'][number]['type'], at: number) => [...s.events, { type, at }];

/** A new workout (started now unless `planned`). Slots and sets from a plan are created in the same action. */
export function startSession(o: { now: number; day: string; name: string; routineId?: string; id?: string; planned?: boolean;
  slots?: { id?: string; exerciseId: string; note?: string; supersetGroup?: string; sets: { id?: string; type?: 'warmup' | 'working'; planned?: SetPlan }[]; restSec?: number }[] }): { id: string; ops: Op[] } {
  const id = o.id ?? newId('s');
  const state: SessionState = o.planned ? 'planned' : 'active';
  const session = { id, kind: 'session', day: o.day, name: o.name, state, events: [{ type: o.planned ? 'plan' : 'start', at: o.now }],
    pausedMs: 0, ...(o.planned ? { plannedDay: o.day } : { startedAt: o.now }), ...(o.routineId ? { routineId: o.routineId } : {}) } as NewRecord;
  const ops: Op[] = [{ op: 'create', record: session }];
  (o.slots ?? []).forEach((sl, i) => {
    const slotId = sl.id ?? `${id}.x${i}`;
    ops.push({ op: 'create', record: { id: slotId, kind: 'slot', day: o.day, sessionId: id, exerciseId: sl.exerciseId, order: i, ...(sl.note ? { note: sl.note } : {}), ...(sl.supersetGroup ? { supersetGroup: sl.supersetGroup } : {}), ...(sl.restSec != null ? { restSec: sl.restSec } : {}) } as NewRecord });
    sl.sets.forEach((st, j) => ops.push({ op: 'create', record: { id: st.id ?? `${slotId}.s${j}`, kind: 'set', day: o.day, sessionId: id, slotId, order: j, type: st.type ?? 'working', ...(st.planned ? { planned: st.planned } : {}) } as NewRecord }));
  });
  return { id, ops };
}

/** A planned workout begins. */
export function beginPlanned(s: Session, now: number, day: string): Op[] {
  if (s.state !== 'planned') return [];
  // it now belongs to the day it is done (`plannedDay` keeps what was planned)
  return [{ op: 'update', id: s.id, set: { state: 'active', day, startedAt: now, events: ev(s, 'start', now) } }];
}

export function pauseSession(s: Session, now: number): Op[] {
  if (s.state !== 'active') return [];
  const set: Record<string, unknown> = { state: 'paused', pausedAt: now, events: ev(s, 'pause', now) };
  if (s.rest) set.rest = { ...s.rest, pausedLeftMs: Math.max(0, s.rest.endsAt - now) };
  return [{ op: 'update', id: s.id, set }];
}

export function resumeSession(s: Session, now: number): Op[] {
  if (s.state !== 'paused') return [];
  const set: Record<string, unknown> = { state: 'active', pausedAt: null, pausedMs: s.pausedMs + Math.max(0, now - (s.pausedAt ?? now)), events: ev(s, 'resume', now) };
  if (s.rest) {
    const { pausedLeftMs, ...rest } = s.rest;
    set.rest = { ...rest, endsAt: now + (pausedLeftMs ?? Math.max(0, s.rest.endsAt - (s.pausedAt ?? now))) };
  }
  return [{ op: 'update', id: s.id, set }];
}

/** End states. A rest still running ends with it. Paused time up to now is counted. */
function end(s: Session, state: 'finished' | 'abandoned' | 'discarded', type: 'finish' | 'abandon' | 'discard', now: number): Op[] {
  if (s.state === 'finished' || s.state === 'abandoned' || s.state === 'discarded') return [];
  const pausedMs = s.pausedMs + (s.state === 'paused' && s.pausedAt ? Math.max(0, now - s.pausedAt) : 0);
  return [{ op: 'update', id: s.id, set: { state, endedAt: now, pausedMs, pausedAt: null, rest: null, events: ev(s, type, now) } }];
}
export const finishSession = (s: Session, now: number) => end(s, 'finished', 'finish', now);

/** How long a workout can go without a sign of him before it counts as forgotten. */
export const FORGOTTEN_AFTER_MS = 2 * 3_600_000;
const tickedAt = (records: AnyRecord[], id: string) =>
  records.flatMap((r) => (r.kind === 'set' && !r.deleted && r.sessionId === id && r.done ? [r.done.at] : []));
/** The last sign of him in a workout: it started, he ticked a set, paused or carried on. */
export function lastSign(records: AnyRecord[], s: Session): number {
  return Math.max(s.startedAt ?? s.at, ...s.events.map((e) => e.at), ...tickedAt(records, s.id));
}
/**
 * The one rule for a workout left open: two hours without a sign of him. Home, the Coach and the lock screen all ask
 * this. It never closes anything by itself; it says "offer to finish it" and where Finish ends it (`finishAtLastSet`).
 */
export function forgotten(records: AnyRecord[], s: Session, now: number): boolean {
  return (s.state === 'active' || s.state === 'paused') && now - lastSign(records, s) >= FORGOTTEN_AFTER_MS;
}
/**
 * Until when the phone's screen stays on by itself: while the workout runs and he is there, so it never goes dark in a
 * set or a rest. Ten minutes without a sign of him, or after his rest, the phone's own time-out counts again. Null: a
 * pause, or no workout.
 */
export function screenOnUntil(records: AnyRecord[], s: Session): number | null {
  return s.state === 'active' ? Math.max(lastSign(records, s), s.rest?.endsAt ?? 0) + 600_000 : null;
}
/** The clock a workout shows: one left open stands where he left it, not at "14:20:09" the next afternoon. */
export function shownMs(records: AnyRecord[], s: Session, now: number): number {
  if (!forgotten(records, s, now)) return elapsedMs(s, now);
  const at = lastSign(records, s);
  return Math.max(0, at - (s.startedAt ?? s.at) - pausedUntil(s, at));
}
/**
 * He carries on with a workout he had left open (a set ticked, a pause): the hours since the last sign of him become a
 * pause, so its clock goes on from where it stood and its length holds only training. `session` is the workout as it is
 * after `ops`, for the step that brought him back. Not left open: nothing to do.
 */
export function cameBack(records: AnyRecord[], s: Session, now: number): { session: Session; ops: Op[] } {
  if (s.state !== 'active' || !forgotten(records, s, now)) return { session: s, ops: [] };
  const at = lastSign(records, s);
  const set = { pausedMs: s.pausedMs + now - at, events: [...s.events, { type: 'pause' as const, at }, { type: 'resume' as const, at: now }] };
  return { session: { ...s, ...set }, ops: [{ op: 'update', id: s.id, set }] };
}
/** Paused time up to a moment inside the workout, from its events (one without them: what it counted). */
export function pausedUntil(s: Session, t: number): number {
  let ms = 0, since: number | undefined;
  if (!s.events.some((e) => e.type === 'pause')) return s.pausedMs;
  for (const e of s.events) {
    if (e.type === 'pause') since ??= e.at;
    else if (since !== undefined) { ms += Math.max(0, Math.min(e.at, t) - since); since = undefined; }
  }
  return ms + (since === undefined ? 0 : Math.max(0, t - since));
}
/** When a workout with this start and these pauses had been trained for so long, and the paused time inside it. A pause
 *  he never came back from isn't one: he was done. */
export function endAfter(s: Session, sec: number): { endedAt: number; pausedMs: number } {
  let pausedMs = s.events.some((e) => e.type === 'pause') ? 0 : s.pausedMs;
  const end = () => s.startedAt! + pausedMs + sec * 1000;
  s.events.forEach((e, i) => {
    const back = s.events[i + 1];
    if (e.type === 'pause' && back?.type === 'resume' && e.at < end()) pausedMs += back.at - e.at;
  });
  return { endedAt: end(), pausedMs };
}
/** Where a workout really ended: its last ticked set; with none, the last sign of him. */
export const lastSetAt = (records: AnyRecord[], s: Session) => {
  // in a workout that is over, only the ticks inside it
  const at = tickedAt(records, s.id).filter((t) => s.endedAt === undefined || (t <= s.endedAt && t >= (s.startedAt ?? 0)));
  return at.length ? Math.max(s.startedAt ?? 0, ...at) : lastSign(records, s);
};
/** Finish a workout at its last ticked set instead of now, so a night on the kitchen table isn't training. */
export function finishAtLastSet(records: AnyRecord[], s: Session): Op[] {
  if (s.state !== 'active' && s.state !== 'paused') return [];
  const at = lastSetAt(records, s);
  return [{ op: 'update', id: s.id, set: { state: 'finished', endedAt: at, pausedMs: pausedUntil(s, at), pausedAt: null, rest: null,
    events: [...s.events.filter((e) => e.at <= at), { type: 'finish', at }] } }];
}

/** Left unfinished: what was done stays as history. */
export const abandonSession = (s: Session, now: number) => end(s, 'abandoned', 'abandon', now);
/** Thrown away: hidden and never offered back; only Undo of this action brings it back. */
export const discardSession = (s: Session, now: number) => end(s, 'discarded', 'discard', now);

/**
 * Tick a set: what was done, and the rest that follows it. Setting fields (never adding) makes a second tick of the same
 * set change nothing, so a double tap logs it once.
 */
export function tickSet(o: { session: Session; set: WorkSet; done: Omit<SetDone, 'at'>; now: number; restSec?: number }): Op[] {
  const done: SetDone = { ...o.done, at: o.set.done?.at ?? o.now };
  for (const k of Object.keys(done) as (keyof SetDone)[]) if (done[k] === undefined) delete done[k];
  const same = !!o.set.done && deepEqual({ ...o.set.done, at: 0 }, { ...done, at: 0 });
  const ops: Op[] = [{ op: 'update', id: o.set.id, set: { done, skipped: null } }];
  if (!same && o.restSec && o.restSec > 0 && o.session.state === 'active') {
    ops.push({ op: 'update', id: o.session.id, set: { rest: { startedAt: o.now, endsAt: o.now + o.restSec * 1000, totalSec: o.restSec, afterSetId: o.set.id } } });
  } else if (!same && o.session.rest) {
    // no rest after this one: the last set's timer is over too, never left counting for a set already done
    ops.push({ op: 'update', id: o.session.id, set: { rest: null } });
  }
  return ops;
}

/** Untick: the set is not done any more; a rest it started stops, and the one its tick ended counts on where it would have been by now. */
export function untickSet(records: AnyRecord[], session: Session, set: WorkSet, now: number): Op[] {
  const ops: Op[] = [{ op: 'update', id: set.id, set: { done: null, ...(set.restAfter ? { restAfter: null } : {}) } }];
  const back = lastDone(records, session.id)?.id === set.id ? restBack(records.filter((r) => r.id !== set.id), session, now) : undefined;
  if (back || session.rest?.afterSetId === set.id) ops.push({ op: 'update', id: session.id, set: { rest: back ?? null } });
  return ops;
}
/** The rest that goes on once the Done that ended it is gone. None after Start or Skip, nor when it is so long ago that he was away. */
function restBack(records: AnyRecord[], s: Session, now: number): Rest | undefined {
  const last = s.state === 'active' || s.state === 'paused' ? openRest(records, s.id) : undefined;
  if (!last) return undefined;
  const startedAt = last.done!.at, totalSec = last.restAfter!.planSec, rested = restedMs(s, startedAt, now);
  if (rested > REST_MAX_SEC * 1000) return undefined;
  const left = totalSec * 1000 - rested;
  return { startedAt, endsAt: now + left, totalSec, afterSetId: last.id, ...(s.state === 'paused' ? { pausedLeftMs: Math.max(0, left) } : {}) };
}
/** Time since a rest began, without the pauses in it. */
function restedMs(s: Session, startedAt: number, now: number): number {
  let paused = 0, since: number | undefined;
  for (const e of s.events) {
    if (e.type === 'pause') since = e.at;
    else if (since !== undefined) { paused += Math.max(0, e.at - Math.max(since, startedAt)); since = undefined; }
  }
  return now - startedAt - paused - (since === undefined ? 0 : Math.max(0, now - Math.max(since, startedAt)));
}

export function skipSet(set: WorkSet): Op[] { return [{ op: 'update', id: set.id, set: { skipped: true, done: null } }]; }

/** A set added to a slot (after the last one). */
export function addSet(o: { slot: Slot; sets: WorkSet[]; planned?: SetPlan; type?: 'warmup' | 'working'; id?: string }): Op[] {
  const order = Math.max(-1, ...o.sets.filter((s) => s.slotId === o.slot.id).map((s) => s.order)) + 1;
  return [{ op: 'create', record: { id: o.id ?? newId('t'), kind: 'set', day: o.slot.day, sessionId: o.slot.sessionId, slotId: o.slot.id, order, type: o.type ?? 'working', ...(o.planned ? { planned: o.planned } : {}) } as NewRecord }];
}

// ── the rest timer ───────────────────────────────────────

/** ms of rest left; negative once it has run over. Paused: frozen. */
export function restLeftMs(rest: Rest | undefined, now: number): number | null {
  if (!rest) return null;
  return rest.pausedLeftMs !== undefined ? rest.pausedLeftMs : rest.endsAt - now;
}
/** −15 / +15: the end moves; it never goes before now. Longer once it is over: from now, as the lock screen's +30 does. */
export function adjustRest(s: Session, deltaSec: number, now: number): Op[] {
  if (!s.rest) return [];
  const totalSec = Math.max(0, s.rest.totalSec + deltaSec);
  if (s.rest.pausedLeftMs !== undefined) return [{ op: 'update', id: s.id, set: { rest: { ...s.rest, totalSec, pausedLeftMs: Math.max(0, s.rest.pausedLeftMs + deltaSec * 1000) } } }];
  const from = deltaSec > 0 ? Math.max(now, s.rest.endsAt) : s.rest.endsAt;
  return [{ op: 'update', id: s.id, set: { rest: { ...s.rest, totalSec, endsAt: Math.max(now, from + deltaSec * 1000) } } }];
}
/** Longer than this he was away, not resting. */
const REST_MAX_SEC = 30 * 60;
/**
 * The rest he really took, kept with the set it came after, as it ends: with Start (`started`) or with the next Done. The clock itself is
 * gone from the workout then, and what he does with his rests is worth more to the Coach than what was planned.
 */
export function restTaken(records: AnyRecord[], s: Session, now: number, started: boolean): Op[] {
  const last = !s.rest && !started ? openRest(records, s.id) : undefined;
  const rest = s.rest ?? (last && { startedAt: last.done!.at, totalSec: last.restAfter!.planSec, afterSetId: last.id });
  if (!rest || !records.some((r) => r.kind === 'set' && r.id === rest.afterSetId && !r.deleted && !!r.done)) return [];
  const sec = Math.round(restedMs(s, rest.startedAt, now) / 1000);
  if (sec < 0) return [];
  // one cut short by a tick that was taken back says nothing true any more
  if (sec > REST_MAX_SEC) return records.some((r) => r.kind === 'set' && r.id === rest.afterSetId && !!r.restAfter) ? [{ op: 'update', id: rest.afterSetId!, set: { restAfter: null } }] : [];
  return [{ op: 'update', id: rest.afterSetId!, set: { restAfter: { sec, planSec: rest.totalSec, ...(started ? { started: true } : {}) } } }];
}
const lastDone = (records: AnyRecord[], sessionId: string) => records.reduce<WorkSet | undefined>((a, r) => (r.kind === 'set' && !r.deleted && r.sessionId === sessionId && r.done && !(a && a.done!.at >= r.done.at) ? r : a), undefined);
/** The set whose rest was ended by a Done that is gone again (ticked by mistake, or its set taken out): he rests on, so the next Done
 *  counts it from the start (OnePlus, 31 Dec: 19 s stood there, he had rested 47). */
function openRest(records: AnyRecord[], sessionId: string): WorkSet | undefined {
  const last = lastDone(records, sessionId);
  return last?.restAfter && !last.restAfter.started ? last : undefined;
}
/** For the end of a workout: a rest lies between two sets, so what follows the last one is none. */
export function noLastRest(records: AnyRecord[], sessionId: string): Op[] {
  const last = lastDone(records, sessionId);
  return last?.restAfter ? [{ op: 'update', id: last.id, set: { restAfter: null } }] : [];
}
export function skipRest(s: Session): Op[] { return s.rest ? [{ op: 'update', id: s.id, set: { rest: null } }] : []; }

/** Workout time: elapsed minus paused (ported from old Aven's workout.ts `elapsedMs`). One that is over and has no end
 * time never runs on to now: it is as long as he said, 0 when he didn't (`trainedSec` tells "not known" from a number). */
export function elapsedMs(s: Session, now: number): number {
  const over = s.state === 'finished' || s.state === 'abandoned' || s.state === 'discarded';
  if (s.startedAt === undefined || (over && s.endedAt === undefined)) return (s.durationSec ?? 0) * 1000;
  const end = s.endedAt ?? now;
  const paused = s.pausedMs + (s.pausedAt !== undefined && s.endedAt === undefined ? now - s.pausedAt : 0);
  return Math.max(0, end - s.startedAt - paused);
}

/** How long a workout that is over took, in seconds; undefined when that isn't known. */
export function trainedSec(s: Session): number | undefined {
  const sec = Math.round(elapsedMs(s, s.endedAt ?? s.at) / 1000);
  return sec > 0 ? sec : undefined;
}

// ── drafts and updates ───────────────────────────────────

/** Workouts still open (active or paused): offered openly on start-up, never resumed or finished silently. */
export function openDrafts(records: AnyRecord[]): Session[] {
  return records.filter((r): r is Session => r.kind === 'session' && !r.deleted && (r.state === 'active' || r.state === 'paused'));
}

/** May a new app version take over now? Never during a workout, and never while a save is pending. */
export function updateAllowed(o: { records: AnyRecord[]; savesPending: boolean }): boolean {
  return !o.savesPending && openDrafts(o.records).length === 0;
}

/** One exercise's sets in order. A warm-up still open behind a working set that is done is passed over: it reads as skipped, so
 *  nothing asks for it any more (OnePlus, 27 Dec: "deadlift 120 x 5" was set 1, and Home and the workout still wanted the
 *  warm-up at 60). Nothing is saved for it: with that set undone it is asked for again, and a tick still logs it. */
export function passOver(sets: WorkSet[]): WorkSet[] {
  const begun = sets.reduce((at, s, i) => (s.type === 'working' && s.done ? i : at), -1);
  return sets.map((s, i) => (i < begun && s.type === 'warmup' && !s.done && !s.skipped ? { ...s, skipped: true } : s));
}

/** The visible workout in order. A shorter plan hides pending targets, while completed sets always survive. */
export function setsOf(records: AnyRecord[], sessionId: string): { slot: Slot; sets: WorkSet[] }[] {
  const slots = records.filter((r): r is Slot => r.kind === 'slot' && r.sessionId === sessionId && !r.deleted).sort((a, b) => a.order - b.order);
  const sets = records.filter((r): r is WorkSet => r.kind === 'set' && r.sessionId === sessionId && !r.deleted);
  return slots.flatMap((slot) => {
    const all = sets.filter((set) => set.slotId === slot.id);
    const visible = all.filter((set) => !set.trimmed || set.done).sort((a, b) => a.order - b.order);
    return all.length && !visible.length ? [] : [{ slot, sets: passOver(visible) }];
  });
}

/** A list of exercises cut into what is done together: those next to each other that share a superset, else one alone. */
export function runs<T extends { supersetGroup?: string }>(list: T[]): T[][] {
  const out: T[][] = [];
  for (const x of list) { const run = out.at(-1); if (run && x.supersetGroup && run[0].supersetGroup === x.supersetGroup) run.push(x); else out.push([x]); }
  return out;
}

/** The list's supersets with exercise `i` and the one after it done in turn (`on`), or not any more. One alone is in none. */
export function paired(list: { supersetGroup?: string }[], i: number, on: boolean): (string | undefined)[] {
  const together = runs(list).flatMap((run) => run.map((_, k) => k < run.length - 1));
  together[i] = on;
  const used = new Set<string>();
  let group: string | undefined;
  return list.map((x, k) => {
    if (!together[k] && !together[k - 1]) return undefined;
    if (!together[k - 1]) { group = x.supersetGroup && !used.has(x.supersetGroup) ? x.supersetGroup : newId('ss'); used.add(group); }
    return group;
  });
}

export interface Turn { slot: Slot; set: WorkSet; /** its place among its exercise's sets, from 0 */ index: number; /** another one of the round comes straight after it: no rest first */ straightOn: boolean }

/**
 * Every set in the order it is done. Exercises go one after the other; those in a superset take turns: each does its
 * warm-ups, then a set of each, and the rest comes after the round. What is done already comes first, in the order it was
 * done, so the other machine being free first changes nothing, and with three sets of one logged at once the open ones of the
 * other are what comes next, all of them (27 Dec: only the last one was, then it went on to the next exercise). The lock screen gets this same list
 * (contracts/live.ts).
 */
export function turns(groups: { slot: Slot; sets: WorkSet[] }[]): Turn[] {
  const turn = (slot: Slot, set: WorkSet, index: number): Turn => ({ slot, set, index, straightOn: false });
  return runs(groups.map((g) => ({ ...g, supersetGroup: g.slot.supersetGroup }))).flatMap((run) => {
    // one swapped in halfway goes on with the turns of the one before it
    const lanes = new Map<string, Turn[]>();
    for (const g of run) { const lane = lanes.get(g.slot.insteadOf ?? '') ?? []; lanes.set(g.slot.id, lane); lane.push(...g.sets.map((s, i) => turn(g.slot, s, i))); }
    const each = [...new Set(lanes.values())];
    if (each.length < 2) return each.flat();
    const work = each.map((lane) => lane.filter((t) => t.set.type === 'working'));
    const rounds = Array.from({ length: Math.max(...work.map((w) => w.length)) }, (_, n) => work.flatMap((w) => (w[n] ? [w[n]] : []))
      .sort((a, b) => (a.set.done?.at ?? Infinity) - (b.set.done?.at ?? Infinity) || 0));
    for (const round of rounds) round.forEach((t, k) => { t.straightOn = round.slice(k + 1).some(({ set }) => !set.done && !set.skipped && !set.trimmed); });
    return [...each.flatMap((lane) => lane.filter((t) => t.set.type === 'warmup')), ...rounds.flat().filter((t) => t.set.done).sort((a, b) => a.set.done!.at - b.set.done!.at), ...rounds.flat().filter((t) => !t.set.done)];
  });
}

/** The day a workout counts on: the day it started (before his day-start hour that is still the day before), on every
 * screen alike, so one that runs past midnight is done on the same day on Home and Train (Codex, 13 Dec). Only for a
 * start in the small hours does the day start matter, and there the day decided then stands: changing the setting later
 * never moves an old workout. */
export function sessionDay(s: Session, dayStart = 0): string {
  // one that hasn't started belongs to the day it is for, one logged afterwards without a time has only its day
  if (s.startedAt === undefined && s.day) return s.day;
  const at = s.startedAt ?? s.endedAt ?? s.at;
  const date = dayKeyAt(at, s.tz);
  const kept = wallClock(at, s.tz).h < MAX_DAY_START && (s.day === date || s.day === addDays(date, -1));
  return kept ? s.day! : dayKeyAt(at, s.tz, dayStart);
}

/** The number the workout screen shows on a set: working sets count 1, 2, 3 among the sets still shown for that
 * exercise, warm-ups count among the warm-ups. The Coach names sets by this number, the one he sees (Codex, 13 Dec:
 * "set 1" landed on a warm-up when it went by the stored order). */
export function shownNumber(records: AnyRecord[], set: WorkSet): number {
  const group = setsOf(records, set.sessionId).find((g) => g.slot.id === set.slotId);
  const kin = (group?.sets ?? []).filter((x) => (x.type === 'warmup') === (set.type === 'warmup'));
  const i = kin.findIndex((x) => x.id === set.id);
  return i >= 0 ? i + 1 : set.order + 1;
}

/** A short finish keeps pending work in workout order. Time is an estimate: a minute for an untimed
 * set, the planned rests between sets, and a minute to switch equipment. No rest after the final set. */
export function shortFinish(records: AnyRecord[], sessionId: string, minutes: number, now: number, restEndsAt?: number) {
  const session = openDrafts(records).find((s) => s.id === sessionId);
  if (!session || !Number.isSafeInteger(minutes) || minutes < 1) return null;
  const restMs = restEndsAt === undefined ? restLeftMs(session.rest, now) ?? 0 : restEndsAt - now;
  let spent = Math.max(0, restMs / 1000);
  let previous: Turn | undefined;
  const keep: { id: string; exerciseId: string }[] = [];
  const trimIds: string[] = [];
  const ops: Op[] = [];
  for (const turn of turns(setsOf(records, sessionId))) {
    const { slot, set } = turn;
    if (set.done || set.skipped) continue;
    const duration = Math.max(1, set.planned?.durationSec || 60);
    const rest = previous && !previous.straightOn ? Math.max(0, previous.slot.restSec ?? 90) : 0;
    const together = !!slot.supersetGroup && slot.supersetGroup === previous?.slot.supersetGroup;
    const setup = previous && slot.id !== previous.slot.id && !together ? 60 : 0;
    spent += rest + setup + duration;
    if (spent <= minutes * 60) keep.push({ id: set.id, exerciseId: slot.exerciseId });
    else {
      trimIds.push(set.id);
      ops.push({ op: 'update', id: set.id, set: { trimmed: true }, ifUnset: 'done' });
    }
    previous = turn;
  }
  // Finishing the session is a separate choice. Never turn an open workout into an empty plan.
  return keep.length ? { keep, trimIds, ops } : { keep, trimIds: [], ops: [] };
}
