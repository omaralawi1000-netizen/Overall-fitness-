/**
 * What can take the place of an exercise, best first, and what in a plan trains the same thing twice or not at all.
 * Plain functions for the Coach (change-plan.ts) and the swap list of the workout. Rules: docs/week.md "Stand-ins".
 */
import { CATALOG, CATALOG_BY_ID, type CatalogExercise } from './data/exercises';
import type { AnyRecord, Equipment, Plan, Routine } from './model';
import { exerciseInfo, performancesByExercise } from './training';

const COUNTED = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'] as const;

/** Finer than `movement`: a row and a pulldown are both a pull, and don't replace each other. */
export function patternOf(x: Pick<CatalogExercise, 'id' | 'movement' | 'muscles'>): string {
  const is = (re: RegExp) => re.test(x.id), muscle = x.muscles[0] ?? '';
  if (x.movement === 'pull') return muscle !== 'back' ? `pull ${muscle}` : is(/pull-?up|chin-up|pulldown|rope-climb/) ? 'pull down' : 'row';
  if (x.movement === 'push') return muscle !== 'chest' ? `press ${muscle}` : is(/^incline-push-up|decline|dip/) ? 'press low' : is(/incline/) ? 'press incline' : 'press flat';
  if (x.movement === 'isolation') {
    if (muscle === 'shoulders') return is(/rear|reverse|pull-apart|y-raise/) ? 'rear shoulders' : is(/lateral/) ? 'side shoulders' : `shoulders ${x.id}`;
    if (muscle === 'triceps') return is(/overhead|skull/) ? 'triceps overhead' : 'triceps down';
    if (muscle === 'biceps') return is(/hammer/) ? 'hammer curl' : 'curl';
    if (muscle === 'back') return is(/shrug/) ? 'shrug' : 'pullover';
    if (muscle === 'glutes' || is(/adduction|wrist/)) return x.id;
    if (muscle === 'chest') return is(/fly|pec-deck/) ? 'fly' : x.id;
  }
  return `${x.movement} ${muscle}`;
}

export interface StandIn {
  id: string;
  /** the same movement at the same angle, not only the same muscle */
  same: boolean;
  /** the last day it was done, if ever */
  last?: string;
  /** the other routines of the week that have it already */
  alsoIn: string[];
  equipment: Equipment[];
}

const timed = (t: string) => t === 'duration' || t === 'distance';
const routinesOf = (records: AnyRecord[]) => records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && !r.oneOff);

/**
 * The best stand-ins for an exercise: same movement and angle before same muscle, what they have done before first, and
 * nothing the routine already has or that would only repeat another of its exercises. `gear`: only what can be done with that.
 */
export function standIns(records: AnyRecord[], exerciseId: string, o: { routine?: Pick<Routine, 'id' | 'items' | 'basedOn'>; gear?: Equipment[]; limit?: number } = {}): StandIn[] {
  const old = CATALOG_BY_ID.get(exerciseId), info = exerciseInfo(exerciseId, records);
  const muscle = info.muscles[0];
  if (!muscle) return [];
  const pattern = old && patternOf(old), all = routinesOf(records);
  const inside = new Set(o.routine?.items.map((i) => i.exerciseId) ?? []);
  const beside = new Set([...inside].filter((id) => id !== exerciseId).flatMap((id) => { const x = CATALOG_BY_ID.get(id); return x ? [patternOf(x)] : []; }));
  const used = new Set<Equipment>();
  for (const r of records) if (r.kind === 'slot' && !r.deleted) CATALOG_BY_ID.get(r.exerciseId)?.equipment.forEach((q) => used.add(q));
  for (const r of all) for (const i of r.items) CATALOG_BY_ID.get(i.exerciseId)?.equipment.forEach((q) => used.add(q));
  const past = performancesByExercise(records, CATALOG.filter((x) => x.muscles[0] === muscle).map((x) => x.id));
  return CATALOG.flatMap((x, place) => {
    if (x.id === exerciseId || inside.has(x.id) || x.muscles[0] !== muscle || timed(x.logType) !== timed(info.logType)) return [];
    // the gear on an exercise are alternatives, but a bench is never enough by itself
    const main = x.equipment.filter((q) => q !== 'bench');
    if (o.gear && !(main.length ? main : x.equipment).some((q) => q === 'bodyweight' || o.gear!.includes(q))) return [];
    const mine = patternOf(x), same = mine === pattern;
    const last = past.get(x.id)?.[0];
    const alsoIn = all.filter((r) => r.id !== o.routine?.id && r.id !== o.routine?.basedOn && r.items.some((i) => i.exerciseId === x.id)).map((r) => r.name);
    const score = (same ? 5 : 0) + (old && x.movement === old.movement ? 3 : 0)
      + x.muscles.slice(1).filter((m) => info.muscles.includes(m)).length - 0.5 * x.muscles.slice(1).filter((m) => !info.muscles.includes(m)).length
      + (last ? 2 : 0) + (main.some((q) => used.has(q)) ? 1.5 : 0) + (x.logType === info.logType ? 1 : 0)
      - (alsoIn.length ? 2.5 : 0) - (!same && beside.has(mine) ? 3 : 0)
      // the catalogue has the usual ones first
      - place / 200;
    return [{ score, id: x.id, same, alsoIn, equipment: x.equipment, ...(last?.session.day ? { last: last.session.day } : {}) }];
  }).sort((a, b) => b.score - a.score).slice(0, o.limit ?? 5).map(({ score: _s, ...x }) => x);
}

export interface PlanCheck {
  /** exercises of one routine that do the same thing */
  twice: { routine: string; exerciseIds: string[] }[];
  /** planned sets a week by muscle: the first muscle counts whole, the others half; undefined without a fixed week */
  sets?: Record<string, number>;
  /** muscles with no planned set at all */
  none: string[];
}

/** What the plan repeats and what it leaves out. The numbers are of the plan, not of what was done. */
export function planCheck(records: AnyRecord[]): PlanCheck {
  const all = routinesOf(records), plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  const twice = all.flatMap((r) => {
    const by = new Map<string, string[]>();
    for (const i of r.items) { const x = CATALOG_BY_ID.get(i.exerciseId); if (x && !['core', 'carry', 'cardio'].includes(x.movement)) { const p = patternOf(x); by.set(p, [...(by.get(p) ?? []), i.exerciseId]); } }
    return [...by.values()].filter((ids) => ids.length > 1).map((exerciseIds) => ({ routine: r.name, exerciseIds }));
  });
  if (plan?.mode !== 'weekly') return { twice, none: [] };
  const week = Object.values(plan.weekly).flatMap((id) => all.find((r) => r.id === id) ?? []);
  if (!week.length) return { twice, none: [] };
  const sets: Record<string, number> = Object.fromEntries(COUNTED.map((m) => [m, 0]));
  for (const r of week) for (const i of r.items) exerciseInfo(i.exerciseId, records).muscles.forEach((m, k) => { if (m in sets) sets[m] += (i.workingSets ?? 3) * (k ? 0.5 : 1); });
  return { twice, sets, none: COUNTED.filter((m) => !sets[m]) };
}
