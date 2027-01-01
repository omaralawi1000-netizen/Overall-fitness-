/** What was planned in a week and how much of it is known to be done (docs/progress-numbers.md). The plan itself is engine/week.ts. */
import { addDays, diffDays } from '../engine/time';
import type { Plan } from '../engine/model';
import { caughtUp, weekOn, weekPlan, type PlannedItem } from '../engine/week';
import { ACTIVITY_NAMES } from '../engine/logActivity';
import { weekEnd, type Training } from './read';
import { byText } from '../engine/util';

export interface Planned {
  /** planned sessions, lifting and sport */
  planned: number;
  /** done, another workout in its place, or done on another day of the week */
  done: number;
  /** still ahead */
  toDo: number;
  /** they said they didn't */
  off: number;
  /** their day has passed and nothing says what happened: never "missed" */
  notLogged: number;
  /** what those are, as far as they have a name (a flexible rotation has none) */
  names: { en: string; da: string }[];
  /** a break covers at least one of its days */
  paused: boolean;
}

/** What is left of a week, and what caught up on it: read a few days on, so a workout just after the week can settle its last days, and one that settles next week's can't. */
function later(t: Training, week: string, taken: ReadonlySet<string>) {
  const last = [addDays(weekEnd(week), 4), t.today].sort()[0];
  return last > week ? caughtUp(t.records, last, diffDays(last, week), taken) : { open: [], done: [] };
}
/** The workouts that caught up on a week, without those the week before it needed (`back` weeks of that). */
function settledAfter(t: Training, week: string, back: number): string[] {
  return later(t, week, new Set(back ? settledAfter(t, addDays(week, -7), back - 1) : [])).done.filter((x) => x.item.day <= weekEnd(week)).map((x) => x.by);
}

/** A week against its plan, or null when there was no plan for it. */
export function planned(t: Training, from: string): Planned | null {
  const plan = t.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), to = weekEnd(from), over = to < t.today;
  if (!plan) return null;
  const days = weekPlan(t.records, from, t.today), paused = days.some((d) => d.pause);
  // days before the plan was made have none
  const had = days.filter((d) => d.free !== 'none');
  if (!had.length) return null;
  const items = days.flatMap((d) => d.items).filter((i) => i.from !== 'rotation'), is = (...s: PlannedItem['state'][]) => items.filter((i) => s.includes(i.state)).length;
  // what a workout caught up on, what was left of the week before and then this week's: one of them never does both
  const before = settledAfter(t, addDays(from, -7), 1), mine = later(t, from, new Set(before));
  const caught = [...mine.done.map((x) => x.by), ...before];
  // one workout is one session: the one it took the place of is still open when it caught up on its own
  const twice = items.filter((i) => i.state === 'instead' && caught.includes(i.by!)), still = twice.filter((i) => i.day >= t.today).length;
  const open = [...mine.open.filter((i) => i.day <= to), ...twice.filter((i) => i.day < t.today)].sort((a, b) => byText(b.day, a.day));
  const out: Planned = {
    planned: items.length, done: items.length - is('planned', 'now', 'off') - still - open.length, toDo: is('planned', 'now') + still, off: is('off'), notLogged: open.length,
    names: open.map((i) => (i.routine ? { en: i.routine.name, da: i.routine.name } : ACTIVITY_NAMES[i.sport!])), paused,
  };
  // a flexible rotation names no days, only how many a week: its workouts are counted instead
  const flexible = had.filter((d) => weekOn(plan, d.day).mode === 'rotation').length;
  if (!flexible) return out;
  // the ones that did a session set on a day are counted there
  const settled = new Set([...items.map((i) => i.by), ...caught]);
  const did = t.workouts.filter((w) => w.day >= from && w.day <= to && !settled.has(w.id)).length;
  // a week with a break in it, or one the rotation began in the middle of, owes nothing beyond what was done
  const lifts = paused || flexible < 7 ? did : Math.max(did, plan.rotation.perWeek);
  const left = lifts - did;
  return { ...out, planned: out.planned + lifts, done: out.done + did, toDo: out.toDo + (over ? 0 : left), notLogged: out.notLogged + (over ? left : 0) };
}
