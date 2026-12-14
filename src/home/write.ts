// The home's buttons on his own data: what one press writes, through the same engine actions Train and Food use, so it
// lands in history exactly as if he had done it there and Undo is the engine's own (one action, one Undo). Pure: the
// screen runs the action; everything here is decided from the records as they are at the press, never from what the
// pill showed a minute ago. A press that no longer fits his data (the set was ticked in Train, the rest ended, the day
// turned, the meal was logged) writes nothing and the screen opens instead (DESIGN.md 9.3).
import type { ActionInput } from '../engine/engine';
import type { AnyRecord, FoodLog, Routine, Session, Settings, WorkSet, Slot as WorkSlot } from '../engine/model';
import { dailyFoods } from '../engine/planned-meals';
import { dayKeyAt } from '../engine/time';
import { exerciseInfo, startRoutine } from '../engine/training';
import { openDrafts, resumeSession, skipRest, tickSet } from '../engine/workout';
import { copyFoods } from '../food/day';
import type { Command } from './present';
import type { Home, Lang } from './story';
import { mealDay } from './real';

/** Why a press wrote nothing: it no longer matches his data (stale), it already happened (done), or another workout is
 *  open (busy). The screen opens Train or Food instead. */
export type Write = { ok: true; action: ActionInput } | { ok: false; why: 'stale' | 'done' | 'busy' };

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];

/** Which commands the home can carry out itself; every other button only opens a screen. */
export const writes = (c: Command): boolean =>
  c.kind === 'doneSet' || c.kind === 'skipRest' || (c.kind === 'start' && c.sessionId.startsWith('plan:')) || (c.kind === 'logMeal' && !!c.ref);

/** A button says what its tap does: its own verb where the home writes it, else Open (the tap opens Train or Food). */
export function honest<H extends Home>(h: H, l: Lang): H {
  return h.pill && !writes(h.pill.cmd) ? { ...h, pill: { ...h.pill, button: l === 'en' ? 'Open' : 'Åbn' } } : h;
}

/** The action one press writes, decided from the records at the moment of the press. */
export function writeFor(cmd: Command, all: AnyRecord[], nowMs: number, tz: string, usual: { slot: string; at: number }[] = []): Write {
  const records = all.filter((r) => !r.deleted);
  const settings = records.find((r): r is Settings => r.kind === 'settings');
  const dayStart = settings?.dayStartHour ?? 0;
  const today = dayKeyAt(nowMs, tz, dayStart);
  const open = openDrafts(records);
  const no = (why: 'stale' | 'done' | 'busy'): Write => ({ ok: false, why });

  switch (cmd.kind) {
    case 'start': {
      // plan:<athlete day>:<routine id>, offered only on its own day
      const m = /^plan:(\d{4}-\d{2}-\d{2}):(.+)$/.exec(cmd.sessionId);
      if (!m) return no('stale');
      const [, day, routineId] = m;
      if (day !== today) return no('stale');
      // never two workouts at once; one started today (in Train, or a moment ago) settles the plan
      if (open.length) return no('busy');
      const started = records.some((r): r is Session => r.kind === 'session' && r.state !== 'planned' && r.state !== 'discarded'
        && r.startedAt !== undefined && dayKeyAt(r.startedAt, r.tz, dayStart) === day);
      if (started) return no('done');
      const routine = records.find((r): r is Routine => r.kind === 'routine' && r.id === routineId);
      if (!routine) return no('stale');
      const { ops } = startRoutine({ routine, records, now: nowMs, day, restDefaultSec: settings?.restDefaultSec });
      return { ok: true, action: { type: 'session.start', label: `Started ${routine.name}`, ops } };
    }
    case 'doneSet': {
      const session = open.find((s) => s.id === cmd.workoutId);
      if (!session) return no('stale');
      const set = records.find((r): r is WorkSet => r.kind === 'set' && r.id === cmd.setId && r.sessionId === session.id);
      if (!set || set.skipped) return no('stale');
      if (set.done) return no('done');
      const slot = records.find((r): r is WorkSlot => r.kind === 'slot' && r.id === set.slotId);
      if (!slot) return no('stale');
      // reps only for an exercise counted in reps (Train measures the rest in seconds or metres)
      const x = exerciseInfo(slot.exerciseId, records);
      if (x.logType === 'duration' || x.logType === 'distance') return no('stale');
      // complete as Train would save it: a weighed lift needs its load (Train's canLog)
      if ((x.logType === 'weightReps' || x.logType === 'assisted') && cmd.kg === undefined) return no('stale');
      const done = { ...(cmd.kg !== undefined ? { kg: cmd.kg } : {}), reps: cmd.reps };
      // a paused workout comes back with its set, as in Train
      const s0: Session = session.state === 'paused' ? { ...session, state: 'active' } : session;
      const ops = [
        ...(session.state === 'paused' ? resumeSession(session, nowMs) : []),
        ...tickSet({ session: s0, set, done, now: nowMs, restSec: slot.restSec ?? settings?.restDefaultSec ?? 120 }),
      ];
      return { ok: true, action: { type: 'set.tick', label: `Ticked ${x.name}: ${cmd.reps} × ${cmd.kg ?? 0} kg`, ops } };
    }
    case 'skipRest': {
      const session = open.find((s) => s.id === cmd.workoutId);
      const rest = session?.rest;
      // only the rest the pill showed, still running
      if (!session || !rest || (rest.afterSetId ?? `rest@${rest.startedAt}`) !== cmd.afterSetId) return no('stale');
      if (rest.endsAt <= nowMs && rest.pausedLeftMs === undefined) return no('done');
      return { ok: true, action: { type: 'rest.skip', label: 'Skipped the rest', ops: skipRest(session) } };
    }
    case 'logMeal': {
      if (!cmd.ref || cmd.slot === 'extra') return no('stale');
      const dayOf = (r: FoodLog) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);
      const slotOf = (f: FoodLog) => (SLOTS.includes(f.meal) ? f.meal : 'snack');
      // read as Food and the pill read it: an old planned-meal marker as the food it stands for, never its zeros (Codex)
      const foods = dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food'), dayOf);
      const source = foods.find((f) => f.id === cmd.ref);
      if (!source) return no('stale');
      // the athlete day this occurrence counts on: tomorrow's 00:15 snack is tomorrow's
      const day = mealDay(all, nowMs, tz, usual, cmd.day, cmd.slot) ?? today;
      // a meal already logged (in Food, or by a press a moment ago) is never logged twice
      if (foods.some((f) => slotOf(f) === cmd.slot && dayOf(f) === day)) return no('done');
      const action = copyFoods([source], { day, meal: cmd.slot }, { at: nowMs, tz });
      return action ? { ok: true, action: { ...action, type: 'food.log', label: `Logged ${source.name}` } } : no('stale');
    }
    default:
      return no('stale');
  }
}
