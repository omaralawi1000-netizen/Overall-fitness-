/**
 * A workout logged afterwards, and fixing one that is over. log.ts has the rules every function here follows;
 * docs/engine/LOGGING.md has them in plain words.
 *
 * How much is known is written as it is: a workout with no exercises is "trained, can't say what"; an exercise with no
 * sets is "did it, can't say how much"; a set holds only the numbers that were given. Only what was done is written, so
 * nothing here ever says that something was skipped.
 */
import { change, changed, dayBegan, dayStartOf, find, no, readKg, restart, settingsIn, whenIn, within, words, type LogCtx, type Logged, type Once, type Refused, type WhenFix } from './log';
import { CATALOG_BY_ID } from './data/exercises';
import type { AnyRecord, LogType, Routine, Session, SetDone, Slot, WorkSet } from './model';
import type { NewRecord, Op } from './plan';
import { exerciseInfo, exerciseName, performances } from './training';
import type { WeightUnit } from './units';
import { newId } from './util';
import { baseId } from './week';
import { fits, type When } from './when';
import { endAfter, finishAtLastSet, finishSession, noLastRest, forgotten, lastSetAt, pausedUntil, sessionDay, setsOf, trainedSec } from './workout';

/** The numbers of a set, each one optional; in a fix, null takes one back to unknown. */
export interface SetInput {
  type?: 'warmup' | 'working';
  kg?: number | null;
  /** the unit `kg` was typed in; default the person's own */
  unit?: WeightUnit;
  reps?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
  rpe?: number | null;
  rir?: number | null;
}
export interface ExerciseInput { exerciseId: string; note?: string; sets: SetInput[] }

const LIMITS = { kg: [0, 1000], reps: [1, 500], durationSec: [1, 86_400], distanceM: [1, 1_000_000], rpe: [1, 10], rir: [0, 10] } as const;
const MEASURES = ['kg', 'reps', 'durationSec', 'distanceM'] as const;

/** What was typed, on top of what the set already says. A set has to say at least one thing about the work. */
function readSet(c: LogCtx, o: SetInput, at: number, was?: SetDone): SetDone | Refused {
  const out: Partial<SetDone> = { ...was, at: was?.at ?? at };
  for (const [k, [min, max]] of Object.entries(LIMITS) as [keyof typeof LIMITS, readonly [number, number]][]) {
    let v = o[k];
    if (v === undefined) continue;
    if (k === 'kg') delete out.entered;
    if (v === null) { delete out[k]; continue; }
    if (k === 'kg') {
      const w = readKg(v, o.unit ?? settingsIn(c.records)?.units.weight ?? 'kg');
      v = w.kg;
      if (w.entered) out.entered = w.entered;
    }
    if (!within(v, min, max) || (k === 'reps' && !Number.isInteger(v))) return no('badNumber', k);
    out[k] = v;
  }
  return MEASURES.some((k) => out[k] !== undefined) ? (out as SetDone) : no('empty', 'set');
}

const knownExercise = (c: LogCtx, id: string) => CATALOG_BY_ID.has(id) || !!find(c, id, 'exercise');
const nameOf = (c: LogCtx, id: string) => exerciseName(exerciseInfo(id, c.records), c.lang ?? 'en');
/** Where a set added afterwards sorts: at the last tick, else the start, else the day. Never later, so it can't pass for
 *  a sign that he was still training. */
const doneAt = (c: LogCtx, s: Session) => (setsOf(c.records, s.id).some((g) => g.sets.some((x) => x.done)) ? lastSetAt(c.records, s) : s.startedAt ?? s.at);

/** An exercise and its sets as new records. */
function slotOps(c: LogCtx, x: ExerciseInput, o: { sessionId: string; slotId: string; order: number; day: string; at: number; tz: string; doneAt: number }): Op[] | Refused {
  if (!knownExercise(c, x.exerciseId)) return no('unknownExercise', x.exerciseId);
  const base = { at: o.at, tz: o.tz, day: o.day, sessionId: o.sessionId }, note = x.note?.trim();
  const ops: Op[] = [{ op: 'create', record: { ...base, id: o.slotId, kind: 'slot', exerciseId: x.exerciseId, order: o.order, ...(note ? { note } : {}) } as NewRecord }];
  for (const [j, st] of x.sets.entries()) {
    const done = readSet(c, st, o.doneAt);
    if ('why' in done) return done;
    ops.push({ op: 'create', record: { ...base, id: `${o.slotId}.s${j}`, kind: 'set', slotId: o.slotId, order: j, type: st.type ?? 'working', done } as NewRecord });
  }
  return ops;
}

// ── logging one afterwards ───────────────────────────────

/** Log a workout that already happened, today or on any day before. One action, one Undo. */
export function logWorkout(c: LogCtx, o: { name?: string; routineId?: string; plannedDay?: string; when?: When; minutes?: number; note?: string; exercises?: ExerciseInput[] } & Once): Logged {
  if (o.minutes !== undefined && !within(o.minutes, 1, 1440)) return no('badNumber', 'minutes');
  const routine = o.routineId === undefined ? undefined : find(c, o.routineId, 'routine');
  if (o.routineId !== undefined && !routine) return no('missing', 'routine');
  const sec = o.minutes === undefined ? undefined : Math.round(o.minutes * 60);
  const m = whenIn(c, o.when, sec);
  if ('why' in m) return no(m.why);
  const started = m.known === 'clock';
  const endedAt = started && sec !== undefined ? m.at + sec * 1000 : undefined;
  if (endedAt !== undefined && endedAt > c.now) return no('future');
  const id = `s${o.key ?? newId()}`, t = words(c);
  const name = o.name?.trim() || routine?.name || t('Workout', 'Træning'), note = o.note?.trim();
  const session = { id, kind: 'session', name, state: 'finished', at: m.at, tz: c.tz, day: m.day, pausedMs: 0,
    events: [...(started ? [{ type: 'start', at: m.at }] : []), ...(endedAt !== undefined ? [{ type: 'finish', at: endedAt }] : [])],
    ...(started ? { startedAt: m.at, ...(endedAt !== undefined ? { endedAt } : {}) } : sec !== undefined ? { durationSec: sec } : {}),
    // a one-day copy counts as the routine it was made from, as when it is started
    ...(routine ? { routineId: baseId(routine) } : {}), ...(o.plannedDay ? { plannedDay: o.plannedDay } : {}), ...(note ? { note } : {}) } as NewRecord;
  const ops: Op[] = [{ op: 'create', record: session }];
  for (const [i, x] of (o.exercises ?? []).entries()) {
    const s = slotOps(c, x, { sessionId: id, slotId: `${id}.x${i}`, order: i, day: m.day, at: m.at, tz: c.tz, doneAt: endedAt ?? m.at });
    if (!Array.isArray(s)) return s;
    ops.push(...s);
  }
  return { ok: true, id, action: { id: `log.${id}`, type: 'session.log', label: `${t('Logged', 'Loggede')} ${name}`, ops } };
}

export interface DraftExercise {
  exerciseId: string;
  note?: string;
  /** how many sets the routine asks for */
  warmupSets: number;
  workingSets: number;
  /** the last time before that day, ready to hand to logWorkout as "same as last time". A hint until he takes it. */
  last?: { day: string; sets: SetInput[] };
}
/** A sheet to fill in for a past day: the routine's exercises (or the ones chosen), each with what he did the time before. */
export function draftWorkout(records: AnyRecord[], o: { routineId?: string; exerciseIds?: string[]; day: string }): { name?: string; exercises: DraftExercise[] } {
  const dayStart = settingsIn(records)?.dayStartHour ?? 0;
  const routine = records.find((r): r is Routine => r.kind === 'routine' && !r.deleted && r.id === o.routineId);
  const items: Omit<DraftExercise, 'last'>[] = [
    ...(routine?.items ?? []).map((it) => ({ exerciseId: it.exerciseId, warmupSets: it.warmupSets, workingSets: it.workingSets, ...(it.note ? { note: it.note } : {}) })),
    ...(o.exerciseIds ?? []).map((exerciseId) => ({ exerciseId, warmupSets: 0, workingSets: 3 })),
  ];
  return { ...(routine ? { name: routine.name } : {}), exercises: items.map((it, i) => {
    const past = performances(records, it.exerciseId).filter((x) => sessionDay(x.session, dayStart) < o.day);
    // the same exercise twice (a top set, then lighter ones): each has its own from that workout, in order
    const p = past.filter((x) => x.session.id === past[0].session.id).reverse()[items.slice(0, i).filter((x) => x.exerciseId === it.exerciseId).length];
    if (!p) return it;
    const sets = p.sets.filter((s) => s.done && !s.skipped).map((s): SetInput => {
      const { kg, reps, durationSec, distanceM, entered } = s.done!;
      return { type: s.type, ...(entered?.unit === 'lb' ? { kg: entered.value, unit: 'lb' } : kg !== undefined ? { kg, unit: 'kg' } : {}),
        ...(reps !== undefined ? { reps } : {}), ...(durationSec !== undefined ? { durationSec } : {}), ...(distanceM !== undefined ? { distanceM } : {}) };
    });
    return { ...it, last: { day: sessionDay(p.session, dayStart), sets } };
  }) };
}

// ── finishing one left open ──────────────────────────────

/**
 * Finish the workout that is open. Forgotten (no sign of him for two hours, workout.ts `forgotten`): it ends at its last
 * ticked set, not now; `end` says otherwise, and `minutes` is how long he says it was. A forgotten one with nothing ticked
 * is refused as `empty`: throw it away, ask for the minutes, or finish it now all the same (`end: 'now'`).
 */
export function finishWorkout(c: LogCtx, id: string, { end, minutes }: { end?: 'now' | 'lastSet'; minutes?: number } = {}): Logged {
  const s = find(c, id, 'session');
  if (!s || (s.state !== 'active' && s.state !== 'paused')) return no('missing');
  if (minutes !== undefined && !within(minutes, 1, 1440)) return no('badNumber', 'minutes');
  if (minutes !== undefined && s.startedAt !== undefined) {
    // closed now and given its length in the same step
    const over = { ...s, state: 'finished' as const, endedAt: c.now, pausedAt: undefined, rest: undefined };
    const r = fixWorkout({ ...c, records: c.records.map((x) => (x.id === id ? over : x)) }, id, { minutes });
    if (!r.ok && r.why !== 'same') return r;
    const ops = r.ok ? r.action.ops : [];
    const first = ops.find((op) => op.op === 'update' && op.id === id);
    const set = { endedAt: c.now, events: [...s.events, { type: 'finish', at: c.now }], ...(first?.op === 'update' ? first.set : {}), state: 'finished', pausedAt: null, rest: null };
    return change(id, 'session.finish', `${words(c)('Finished', 'Afsluttede')} ${s.name}`, [{ op: 'update', id, set, ifRev: s.rev }, ...ops.filter((op) => op !== first), ...noLastRest(c.records, id)]);
  }
  const left = forgotten(c.records, s, c.now);
  const at = end ?? (left ? 'lastSet' : 'now');
  if (at === 'lastSet' && !setsOf(c.records, id).some((g) => g.sets.some((x) => x.done))) return no('empty');
  const ops = at === 'lastSet' ? finishAtLastSet(c.records, s) : finishSession(s, c.now);
  // a second tap finds it finished and changes nothing; a pause saved since is never written over (Codex)
  for (const op of ops) if (op.op === 'update') { op.ifMatches = { state: s.state }; op.ifRev = s.rev; }
  return change(id, 'session.finish', `${words(c)('Finished', 'Afsluttede')} ${s.name}`, [...ops, ...noLastRest(c.records, id)]);
}

// ── fixing one that is over ──────────────────────────────

/** A workout that can be fixed: one that is over. The running one is changed where it runs. */
function over(c: LogCtx, id: string): Session | Refused {
  const s = find(c, id, 'session');
  if (!s || s.state === 'planned' || s.state === 'discarded') return no('missing');
  return s.state === 'finished' || s.state === 'abandoned' ? s : no('open');
}
function overSlot(c: LogCtx, slotId: string): { session: Session; slot: Slot; sets: WorkSet[] } | Refused {
  const slot = find(c, slotId, 'slot');
  if (!slot) return no('missing');
  const session = over(c, slot.sessionId);
  if ('why' in session) return session;
  return { session, slot, sets: c.records.filter((r): r is WorkSet => r.kind === 'set' && r.slotId === slotId && !r.deleted) };
}
const fixed = (c: LogCtx, id: string, exerciseId: string, ops: Op[]) => change(id, 'session.fix', `${words(c)('Fixed', 'Rettede')} ${nameOf(c, exerciseId)}`, ops);

/** Correct a set, or tick one that was done and never ticked. */
export function fixSet(c: LogCtx, setId: string, o: SetInput): Logged {
  const set = find(c, setId, 'set');
  const x = set && overSlot(c, set.slotId);
  if (!set || !x) return no('missing');
  if ('why' in x) return x;
  const done = readSet(c, o, doneAt(c, x.session), set.done);
  if ('why' in done) return done;
  const next = changed(set, { done, type: o.type, skipped: null });
  return fixed(c, setId, x.slot.exerciseId, Object.keys(next).length ? [{ op: 'update', id: setId, set: next, ifRev: set.rev }] : []);
}

/** A set that was done and isn't there, after the last one. */
export function addSetTo(c: LogCtx, slotId: string, o: SetInput & Once): Logged {
  const x = overSlot(c, slotId);
  if ('why' in x) return x;
  const done = readSet(c, o, doneAt(c, x.session));
  if ('why' in done) return done;
  const id = `t${o.key ?? newId()}`, order = Math.max(-1, ...x.sets.map((s) => s.order)) + 1;
  const record = { id, kind: 'set', at: x.session.startedAt ?? x.session.at, tz: x.session.tz, day: sessionDay(x.session, dayStartOf(c)), sessionId: x.session.id, slotId, order, type: o.type ?? 'working', done } as NewRecord;
  const r = fixed(c, id, x.slot.exerciseId, [{ op: 'create', record }]);
  return r.ok ? { ...r, action: { ...r.action, id: `log.${id}` } } : r;
}

/** Take a set out. The last one takes its exercise with it. */
export function removeSet(c: LogCtx, setId: string): Logged {
  const set = find(c, setId, 'set');
  const x = set && overSlot(c, set.slotId);
  if (!set || !x) return no('missing');
  if ('why' in x) return x;
  if (!x.sets.some((s) => s.id !== setId && (s.done || !s.trimmed))) return removeExerciseFrom(c, x.slot.id);
  return fixed(c, setId, x.slot.exerciseId, [{ op: 'delete', id: setId, ifRev: set.rev }]);
}

/** A set ticked by mistake: not done. One written down afterwards has nothing left to say, so it goes; one that was on
 *  the screen before he ticked it (a warm-up can have no numbers) stays, undone. */
export function markNotDone(c: LogCtx, setId: string): Logged {
  const set = find(c, setId, 'set');
  const x = set && overSlot(c, set.slotId);
  if (!set || !x) return no('missing');
  if ('why' in x) return x;
  if (!set.done) return no('same');
  return set.planned || set.createdAt < set.done.at ? fixed(c, setId, x.slot.exerciseId, [{ op: 'update', id: setId, set: { done: null }, ifRev: set.rev }]) : removeSet(c, setId);
}

const REPS: LogType[] = ['weightReps', 'bodyweightReps'];
/**
 * It was another exercise. The numbers stay, so it has to be counted the same way; between a loaded and a bodyweight
 * exercise only while no weight is written, because 80 kg on a bar is not 80 kg added to a pull-up.
 */
export function correctExercise(c: LogCtx, slotId: string, exerciseId: string): Logged {
  const x = overSlot(c, slotId);
  if ('why' in x) return x;
  if (!knownExercise(c, exerciseId)) return no('unknownExercise', exerciseId);
  if (exerciseId === x.slot.exerciseId) return no('same');
  const [was, is] = [x.slot.exerciseId, exerciseId].map((id) => exerciseInfo(id, c.records).logType);
  if (was !== is && x.sets.some((s) => s.done) && !(REPS.includes(was) && REPS.includes(is) && x.sets.every((s) => s.done?.kg === undefined))) return no('measure');
  // the plan was for the other exercise
  const plans = x.sets.filter((s) => s.planned).map((s): Op => ({ op: 'update', id: s.id, set: { planned: null }, ifRev: s.rev }));
  return fixed(c, slotId, exerciseId, [{ op: 'update', id: slotId, set: { exerciseId }, ifRev: x.slot.rev }, ...plans]);
}

/** An exercise that was done and isn't there. No sets: done, but nobody knows how much. */
export function addExerciseTo(c: LogCtx, sessionId: string, x: ExerciseInput & Once): Logged {
  const s = over(c, sessionId);
  if ('why' in s) return s;
  const id = `x${x.key ?? newId()}`;
  const order = Math.max(-1, ...c.records.flatMap((r) => (r.kind === 'slot' && r.sessionId === sessionId && !r.deleted ? [r.order] : []))) + 1;
  const ops = slotOps(c, x, { sessionId, slotId: id, order, day: sessionDay(s, dayStartOf(c)), at: s.startedAt ?? s.at, tz: s.tz, doneAt: doneAt(c, s) });
  if (!Array.isArray(ops)) return ops;
  const r = fixed(c, id, x.exerciseId, ops);
  return r.ok ? { ...r, action: { ...r.action, id: `log.${id}` } } : r;
}

export function removeExerciseFrom(c: LogCtx, slotId: string): Logged {
  const x = overSlot(c, slotId);
  if ('why' in x) return x;
  return fixed(c, slotId, x.slot.exerciseId, [{ op: 'delete', id: slotId, ifRev: x.slot.rev }, ...x.sets.map((s): Op => ({ op: 'delete', id: s.id, ifRev: s.rev }))]);
}

/**
 * Fix the workout itself: its name, note, day, start and length. A new start keeps the length; a new day keeps the clock
 * time. `null` takes a value back to unknown. `end: 'lastSet'`: it was left running, so it ends at its last ticked set.
 * `finished`: one left unfinished was a real workout after all.
 */
export function fixWorkout(c: LogCtx, id: string, o: { name?: string; note?: string | null; when?: WhenFix; minutes?: number | null; end?: 'lastSet'; finished?: true }): Logged {
  const s = over(c, id);
  if ('why' in s) return s;
  if (o.minutes != null && !within(o.minutes, 1, 1440)) return no('badNumber', 'minutes');
  if (o.name !== undefined && !o.name.trim()) return no('empty', 'name');
  const dayStart = dayStartOf(c), was = sessionDay(s, dayStart);
  const w = restart(c, s, s.startedAt, was, o.when) ?? (s.startedAt === undefined && o.minutes != null ? dayBegan(c, s, was, o.minutes * 60, o.when) : undefined);
  if (w && 'why' in w) return w;
  const slots = c.records.filter((r): r is Slot => r.kind === 'slot' && r.sessionId === id && !r.deleted);
  const sets = c.records.filter((r): r is WorkSet => r.kind === 'set' && r.sessionId === id && !r.deleted);
  const revive = o.finished === true && s.state === 'abandoned';
  const ticked = sets.some((x) => x.done);

  // the length first, on the old clock
  let { endedAt, pausedMs, durationSec } = s as { endedAt?: number; pausedMs: number; durationSec?: number };
  if (o.minutes === null) endedAt = durationSec = undefined;
  else if (o.minutes !== undefined) {
    const sec = Math.round(o.minutes * 60);
    if (s.startedAt === undefined) durationSec = sec;
    else { ({ endedAt, pausedMs } = endAfter(s, sec)); durationSec = undefined; }
  } else if (o.end || revive) {
    if (s.startedAt !== undefined && ticked && lastSetAt(c.records, s) > s.startedAt) { endedAt = lastSetAt(c.records, s); pausedMs = pausedUntil(s, endedAt); }
    else if (o.end) return no('empty');
  }
  let startedAt = s.startedAt;
  const length = trainedSec({ ...s, state: 'finished', endedAt, pausedMs, durationSec });
  // then the clock moves, with everything on it
  let shift: ((t: number) => number) | undefined, marks = s.events.filter((e) => e.type !== 'finish' && e.type !== 'abandon');
  if (w) {
    if (w.day !== was && (startedAt === undefined || w.startAt === undefined)) { pausedMs = 0; marks = marks.filter((e) => e.type === 'plan'); }
    if (w.startAt === undefined) { startedAt = endedAt = undefined; durationSec = length; }
    else if (startedAt === undefined) {
      startedAt = w.startAt;
      marks = marks.filter((e) => e.type === 'plan' || e.at >= w.startAt!);
      if (length !== undefined) ({ endedAt, pausedMs } = endAfter({ ...s, startedAt, pausedMs, events: marks }, length));
      durationSec = undefined;
    }
    else { const by = w.startAt - startedAt; startedAt = w.startAt; if (endedAt !== undefined) endedAt += by; shift = (t) => t + by; }
  }
  if (endedAt !== undefined && endedAt > c.now) return no('future');
  if ((w || o.minutes != null) && startedAt === undefined && !fits(w?.day ?? was, durationSec, s.tz, { now: c.now, dayStart })) return no('future');
  // the start isn't known after all: the sets he ticked still have their own times
  const stay = w && w.startAt === undefined && w.day === was;
  // and once it is known again, those inside the workout are real; the rest only had the workout's own moment
  const real = (t: number) => stay || (w?.day === was && t !== s.at && t >= startedAt! && (endedAt === undefined || t <= endedAt));
  // no set after the end: when he says it was shorter, the last ones move up to it
  const setAt = (t: number) => Math.min(shift ? shift(t) : w && !real(t) ? endedAt ?? startedAt ?? w.at : t, endedAt ?? Infinity);
  if (sets.some((x) => x.done && setAt(x.done.at) > c.now) || (shift && s.events.some((e) => (e.type === 'pause' || e.type === 'resume') && shift(e.at) > c.now && (endedAt === undefined || shift(e.at) <= endedAt)))) return no('future');

  const move = shift ?? ((t: number) => t);
  const closing = revive ? 'finish' : s.state === 'abandoned' ? 'abandon' : 'finish';
  const inside = marks.map((e) => (e.type === 'plan' ? e : { ...e, at: move(e.at) })).filter((e) => endedAt === undefined || e.at <= endedAt);
  // a corrected length ends the training: a pause he never came back from is not in it
  if (o.minutes != null && inside.at(-1)?.type === 'pause') inside.pop();
  const events = startedAt === undefined ? inside.filter((e) => e.type !== 'start') : [...(inside.some((e) => e.type === 'start') ? inside : [{ type: 'start' as const, at: startedAt }, ...inside].sort((a, b) => a.at - b.at)), ...(endedAt === undefined ? [] : [{ type: closing as 'finish' | 'abandon', at: endedAt }])];
  const timed = !!w || endedAt !== s.endedAt || durationSec !== s.durationSec || pausedMs !== s.pausedMs || revive;
  const set = changed(s, {
    name: o.name?.trim(), note: o.note === undefined ? undefined : o.note?.trim() || null, ...(revive ? { state: 'finished' } : {}),
    ...(w ? { at: w.at, day: w.day } : {}),
    ...(timed ? { startedAt: startedAt ?? null, endedAt: endedAt ?? null, durationSec: durationSec ?? null, pausedMs, events } : {}),
  });
  const ops: Op[] = Object.keys(set).length ? [{ op: 'update', id, set, ifRev: s.rev }] : [];
  const moved = (r: Slot | WorkSet) => (w && !stay ? { day: w.day, at: shift ? Math.min(c.now, shift(r.at)) : w.at } : {});
  if (timed) for (const r of [...slots, ...sets]) {
    const to = changed(r, { ...moved(r), ...(r.kind === 'set' && r.done ? { done: { ...r.done, at: setAt(r.done.at) } } : {}) });
    if (Object.keys(to).length) ops.push({ op: 'update', id: r.id, set: to, ifRev: r.rev });
  }
  return change(id, 'session.fix', `${words(c)('Fixed', 'Rettede')} ${o.name?.trim() || s.name}`, ops);
}

/** Delete a workout that is over, with everything in it. Undo brings it all back. */
export function deleteWorkout(c: LogCtx, id: string): Logged {
  const s = over(c, id);
  if ('why' in s) return s;
  const inside = c.records.filter((r) => (r.kind === 'slot' || r.kind === 'set') && r.sessionId === id && !r.deleted);
  return change(id, 'session.delete', `${words(c)('Deleted', 'Slettede')} ${s.name}`, [{ op: 'delete', id, ifRev: s.rev }, ...inside.map((r): Op => ({ op: 'delete', id: r.id, ifRev: r.rev }))]);
}
