/** What was planned in a week and how much of it is known to be done (docs/progress-numbers.md). The plan itself is engine/week.ts. */
import { addDays, diffDays } from '../engine/time';
import type { Plan } from '../engine/model';
import { notLogged, weekOn, weekPlan, type PlannedItem } from '../engine/week';
import { ACTIVITY_NAMES } from '../engine/logActivity';
import { weekEnd, type Training } from './read';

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

/** A week against its plan, or null when there was no plan for it. */
export function planned(t: Training, from: string): Planned | null {
  const plan = t.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), to = weekEnd(from), over = to < t.today;
  if (!plan) return null;
  const days = weekPlan(t.records, from, t.today), paused = days.some((d) => d.pause);
  // days before the plan was made have none
  const had = days.filter((d) => d.free !== 'none');
  if (!had.length) return null;
  const items = days.flatMap((d) => d.items).filter((i) => i.from !== 'rotation'), is = (...s: PlannedItem['state'][]) => items.filter((i) => s.includes(i.state)).length;
  const back = over ? 7 : Math.min(7, Math.max(0, diffDays(t.today, from)));
  const open = back ? notLogged(t.records, over ? addDays(to, 1) : t.today, back) : [];
  const out: Planned = {
    planned: items.length, done: items.length - is('planned', 'now', 'off') - open.length, toDo: is('planned', 'now'), off: is('off'), notLogged: open.length,
    names: open.map((i) => (i.routine ? { en: i.routine.name, da: i.routine.name } : ACTIVITY_NAMES[i.sport!])), paused,
  };
  // a flexible rotation names no days, only how many a week: its workouts are counted instead
  const flexible = had.filter((d) => weekOn(plan, d.day).mode === 'rotation').length;
  if (!flexible) return out;
  const did = Math.max(0, t.workouts.filter((w) => w.day >= from && w.day <= to).length - items.filter((i) => i.kind === 'lift' && (i.state === 'done' || i.state === 'instead')).length);
  // a week with a break in it, or one the rotation began in the middle of, owes nothing beyond what was done
  const lifts = paused || flexible < 7 ? did : Math.max(did, plan.rotation.perWeek);
  const left = lifts - did;
  return { ...out, planned: out.planned + lifts, done: out.done + did, toDo: out.toDo + (over ? 0 : left), notLogged: out.notLogged + (over ? left : 0) };
}
