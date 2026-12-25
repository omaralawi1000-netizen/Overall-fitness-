/**
 * What can take the place of an exercise, best first, and what in a plan trains the same thing twice or not at all.
 * Plain functions for the Coach (change-plan.ts) and the swap list of the workout. Rules: docs/week.md "Stand-ins".
 */
import { CATALOG, CATALOG_BY_ID, type CatalogExercise } from './data/exercises';
import type { AnyRecord, CustomExercise, Equipment, Plan, Routine } from './model';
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

/** What a place has. Bodyweight always works, but hanging and dips need a bar; a bench is there unless it is said not to be. */
export interface Gear { has: Equipment[]; bar?: boolean; noBench?: boolean }
const NEEDS_BAR = /pull-up$|chin-up|^dip$|dead-hang|hanging|inverted-row/, CHAIR_WILL_DO = /one-arm-db-row|bulgarian|step-up|bench-dip/;
const GEAR_WORDS: [RegExp, Equipment][] = [
  [/dumb-?bells?|håndvægt\w*/iu, 'dumbbell'], [/barbells?|\brack\b|vægtst[aæ]ng\w*/iu, 'barbell'], [/machines?|maskine\w*/iu, 'machine'], [/cables?|kabel\w*|kabler/iu, 'cable'],
  [/smith/iu, 'smith'], [/kettle-?bells?/iu, 'kettlebell'], [/bands?\b|elastik\w*/iu, 'band'],
];
/** "dumbbells and a pull-up bar, no bench"; undefined when it names nothing. "nothing" is bodyweight. */
export function gearIn(text: string): Gear | undefined {
  const bar = /(?:pull|chin)-?\s?ups?[- ]?bar|dip bars?|stang til pull-?ups/iu, noBench = /(?:no|without|uden|ingen) (?:a |en )?(?:bench|bænk)/iu;
  const has = GEAR_WORDS.flatMap(([re, q]) => (re.test(text) ? [q] : []));
  if (!has.length && !bar.test(text) && !/body-?\s?weight|kropsvægt|nothing|no (?:gear|equipment|weights)|intet|uden udstyr|ingen (?:udstyr|vægte)/iu.test(text)) return undefined;
  return { has, ...(bar.test(text) ? { bar: true } : {}), ...(noBench.test(text) || !has.length ? { noBench: true } : {}) };
}
/** The gear on an exercise are alternatives, but a bench is never enough by itself. */
export function canDo(x: Pick<CatalogExercise, 'id' | 'equipment'>, gear: Gear): boolean {
  const main = x.equipment.filter((q) => q !== 'bench');
  if (gear.noBench && main.length < x.equipment.length && !CHAIR_WILL_DO.test(x.id)) return false;
  return main.some((q) => (q === 'bodyweight' ? gear.bar || !NEEDS_BAR.test(x.id) : gear.has.includes(q)));
}

/** the same muscle on paper, but nobody would do it instead: a shrug for a pulldown, a press for a face pull */
const poor = (old: CatalogExercise | undefined, x: CatalogExercise) => /shrug|external-rotation/.test(x.id) || (old?.movement === 'pull' && x.movement === 'push') || (old?.movement === 'push' && x.movement === 'pull');

const timed = (t: string) => t === 'duration' || t === 'distance';
const routinesOf = (records: AnyRecord[]) => records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && !r.oneOff);

/**
 * The best stand-ins for an exercise: same movement and angle before same muscle, what they have done before first, and
 * nothing the routine already has or that would only repeat another of its exercises. `gear`: only what can be done with that.
 */
export function standIns(records: AnyRecord[], exerciseId: string, o: { routine?: Pick<Routine, 'id' | 'items' | 'basedOn'>; gear?: Gear; limit?: number } = {}): StandIn[] {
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
    const main = x.equipment.filter((q) => q !== 'bench');
    if (o.gear && !canDo(x, o.gear)) return [];
    const mine = patternOf(x), same = mine === pattern;
    if (!same && poor(old, x)) return [];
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

const BESIDE: Record<string, string[]> = { quads: ['hamstrings', 'glutes', 'calves'], hamstrings: ['quads', 'glutes'], glutes: ['quads', 'hamstrings'], calves: ['quads', 'hamstrings'], biceps: ['back'], back: ['biceps'], triceps: ['chest', 'shoulders'], chest: ['triceps', 'shoulders'], shoulders: ['chest', 'triceps'] };
/** For a muscle the plan leaves out: the exercise to add and the routine it belongs in, done before or with gear they use first. */
export function addFor(records: AnyRecord[], muscle: string): { exerciseId: string; routine: Routine } | undefined {
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), week = new Set(plan?.mode === 'weekly' ? Object.values(plan.weekly) : []);
  const all = routinesOf(records).filter((r) => week.has(r.id)), sets = (r: Routine, m: string[]) => r.items.reduce((n, i) => n + (m.includes(exerciseInfo(i.exerciseId, records).muscles[0]) ? i.workingSets ?? 3 : 0), 0);
  // beside what it works with, and in the shorter one of two
  const routine = [...all].sort((a, b) => sets(b, BESIDE[muscle] ?? []) - sets(a, BESIDE[muscle] ?? []) || a.items.length - b.items.length)[0];
  if (!routine) return;
  const mine = CATALOG.filter((x) => x.muscles[0] === muscle && !timed(x.logType)), past = performancesByExercise(records, mine.map((x) => x.id));
  const used = new Set(all.flatMap((r) => r.items.flatMap((i) => CATALOG_BY_ID.get(i.exerciseId)?.equipment ?? [])));
  const score = (x: CatalogExercise) => (past.get(x.id)?.length ? 2 : 0) + (x.equipment.every((q) => used.has(q)) ? 1 : 0), best = [...mine].sort((a, b) => score(b) - score(a))[0];
  return best && { exerciseId: best.id, routine };
}

/** A muscle asked for; `light`: "some shoulders", one exercise. */
export interface Focus { muscle: string; light?: boolean }
/**
 * "Chest and triceps tomorrow": the exercises for it, the ones they do most first, the big lifts before the small ones and no two
 * that do the same thing while there is another. The muscle named first gets the most. `skip`: not these.
 */
export function pickFor(records: AnyRecord[], focus: Focus[], skip: string[] = []): string[] {
  const own = records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted) as unknown as CatalogExercise[], planned = new Set(routinesOf(records).flatMap((r) => r.items.map((i) => i.exerciseId)));
  const full = focus.filter((f) => !f.light).length, out: string[] = [], beside = new Set<string>();
  focus.forEach((f, place) => {
    const mine = [...own, ...CATALOG].filter((x) => x.muscles[0] === f.muscle && !skip.includes(x.id) && !out.includes(x.id) && (!timed(x.logType) || f.muscle === 'core') && !poor(undefined, x));
    const past = performancesByExercise(records, mine.map((x) => x.id)), used = new Set(records.flatMap((r) => (r.kind === 'slot' && !r.deleted ? CATALOG_BY_ID.get(r.exerciseId)?.equipment ?? [] : [])));
    const big = (x: CatalogExercise) => ['push', 'pull', 'squat', 'hinge', 'lunge'].includes(x.movement);
    const score = (x: CatalogExercise) => Math.min(past.get(x.id)?.length ?? 0, 12) + (planned.has(x.id) ? 6 : 0) + (big(x) ? 1 : 0) + (x.equipment.every((q) => used.has(q)) ? 0.5 : 0);
    const best = [...mine].sort((a, b) => score(b) - score(a)), picks: CatalogExercise[] = [];
    const room = f.light ? 1 : full === 1 ? 4 : full <= 3 ? (place === 0 && full === 2 ? 3 : 2) : place < 7 - full ? 2 : 1;
    for (const fresh of [true, false]) for (const x of best) if (picks.length < room && !picks.includes(x) && (!fresh || !beside.has(patternOf(x)))) { picks.push(x); beside.add(patternOf(x)); }
    out.push(...picks.sort((a, b) => Number(big(b)) - Number(big(a))).map((x) => x.id));
  });
  return out.slice(0, 8);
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
