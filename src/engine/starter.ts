/**
 * A first week from a few answers, with no AI (ported from old Aven's lib/starter.ts and made to fit the sports in the
 * week). Conventional templates, a place to begin: `buildStarter` works it out to look at and change, `saveStarter`
 * writes it as one action.
 */
import { CATALOG_BY_ID } from './data/exercises';
import type { ActivityType, AnyRecord, Equipment, Plan, RoutineItem } from './model';
import { createRoutine, freeName, minutesOf } from './routines';
import { newId } from './util';
import { Draft, type Edit, type Refused, setWeek } from './week';

export type Goal = 'strength' | 'muscle' | 'fatloss' | 'endurance' | 'general';
export type Experience = 'new' | 'some' | 'experienced';
export type Access = 'fullGym' | 'barbellHome' | 'homeDumbbells' | 'bodyweight';

export interface StarterAnswers {
  goal: Goal;
  /** the weekdays they can lift (0 = Sunday), or only how many days: then the days are picked, spread out and off the sport days */
  days: number[] | number;
  experience?: Experience;
  access?: Access;
  /** sports they already do, by weekday */
  sports?: { weekday: number; sport: ActivityType; time?: string }[];
  /** weekdays taken by something the app has no name for (floorball) */
  busy?: number[];
  /** about how long a workout may take */
  minutes?: number;
  /** what hurts: nothing that loads it hard is picked */
  hurts?: (keyof typeof LOADS)[];
  /** exercises they can't stand, or that hurt */
  avoid?: string[];
  /** nothing there at all, not even a bar to hang from or a band */
  bare?: boolean;
  /** the weekday it is now: the first workout from here is the first routine, not whatever midweek has */
  from?: number;
}
export interface Starter {
  routines: { name: string; items: RoutineItem[]; minutes: number }[];
  /** weekday → which of `routines` */
  weekly: Record<number, number | null>;
  sports: NonNullable<StarterAnswers['sports']>;
}

const HAS: Record<Access, Equipment[]> = {
  fullGym: ['barbell', 'dumbbell', 'machine', 'smith', 'cable', 'bodyweight', 'kettlebell', 'band', 'bench', 'other'],
  barbellHome: ['barbell', 'dumbbell', 'bodyweight', 'bench', 'band'],
  homeDumbbells: ['dumbbell', 'bodyweight', 'kettlebell', 'band', 'bench'],
  bodyweight: ['bodyweight', 'band'],
};
/** The equipment listed on an exercise are alternatives, except a bench, which is never enough by itself. */
function usable(id: string, access: Access): boolean {
  const main = CATALOG_BY_ID.get(id)!.equipment.filter((q) => q !== 'bench');
  return main.some((q) => HAS[access].includes(q));
}

/** The lifts that ask most of a joint that hurts. */
const LOADS = {
  shoulder: ['overhead-press', 'db-shoulder-press', 'bench-press', 'db-bench-press', 'close-grip-bench', 'dip', 'pike-push-up', 'decline-push-up', 'incline-db-press'],
  back: ['deadlift', 'romanian-deadlift', 'barbell-row', 'back-squat', 'front-squat', 'kb-swing', 'russian-twist'],
  knee: ['back-squat', 'front-squat', 'hack-squat', 'bulgarian-split-squat', 'walking-lunge', 'reverse-lunge', 'step-up'],
};
const NEEDS_BAR = ['pull-up', 'chin-up', 'inverted-row', 'dip', 'hanging-leg-raise', 'band-pull-apart', 'nordic-curl', 'back-extension'];
/** What each place in a workout can be filled with, best first. */
const PLACES = {
  squat: ['back-squat', 'goblet-squat', 'leg-press', 'bulgarian-split-squat', 'bodyweight-squat'],
  squat2: ['front-squat', 'hack-squat', 'goblet-squat', 'bulgarian-split-squat', 'reverse-lunge', 'bodyweight-squat'],
  hinge: ['romanian-deadlift', 'single-leg-rdl', 'hip-thrust', 'kb-swing', 'glute-bridge'],
  deadlift: ['deadlift', 'romanian-deadlift', 'single-leg-rdl', 'kb-swing', 'glute-bridge'],
  lunge: ['walking-lunge', 'bulgarian-split-squat', 'step-up', 'reverse-lunge', 'bodyweight-squat'],
  hamCurl: ['leg-curl', 'nordic-curl', 'romanian-deadlift', 'glute-bridge'],
  push: ['bench-press', 'db-bench-press', 'machine-chest-press', 'push-up'],
  incline: ['incline-db-press', 'decline-push-up', 'dip', 'push-up'],
  press: ['overhead-press', 'db-shoulder-press', 'pike-push-up', 'push-up'],
  row: ['barbell-row', 'one-arm-db-row', 'seated-cable-row', 'inverted-row', 'back-extension'],
  vpull: ['lat-pulldown', 'pull-up', 'chin-up', 'one-arm-db-row'],
  lateral: ['lateral-raise', 'band-pull-apart'],
  rear: ['face-pull', 'rear-delt-fly', 'band-pull-apart'],
  triceps: ['tricep-pushdown', 'overhead-tricep-ext', 'close-grip-bench', 'diamond-push-up', 'dip'],
  biceps: ['db-curl', 'barbell-curl', 'hammer-curl', 'cable-curl', 'chin-up'],
  calves: ['standing-calf-raise', 'seated-calf-raise'],
  core: ['plank', 'hanging-leg-raise', 'cable-crunch', 'russian-twist', 'dead-bug'],
} satisfies Record<string, string[]>;
type Place = keyof typeof PLACES;

/** `big`: trained in the goal's own reps. The small ones get more reps and less rest. */
interface Template { name: string; legs: boolean; big: Place[]; small: Place[] }
const FULL: Template[] = [
  { name: 'Full body A', legs: true, big: ['squat', 'push', 'row'], small: ['lateral', 'core'] },
  { name: 'Full body B', legs: true, big: ['deadlift', 'press', 'vpull'], small: ['lunge', 'biceps'] },
  { name: 'Full body C', legs: true, big: ['squat2', 'incline', 'row'], small: ['hamCurl', 'triceps'] },
];
const UPPER_LOWER: Template[] = [
  { name: 'Upper A', legs: false, big: ['push', 'row', 'press', 'vpull'], small: ['biceps', 'triceps'] },
  { name: 'Lower A', legs: true, big: ['squat', 'hinge'], small: ['lunge', 'calves', 'core'] },
  { name: 'Upper B', legs: false, big: ['incline', 'vpull', 'press', 'row'], small: ['lateral', 'biceps'] },
  { name: 'Lower B', legs: true, big: ['deadlift', 'squat2'], small: ['hamCurl', 'calves', 'core'] },
];
const PUSH_PULL_LEGS: Template[] = [
  { name: 'Push', legs: false, big: ['push', 'press', 'incline'], small: ['lateral', 'triceps'] },
  { name: 'Pull', legs: false, big: ['vpull', 'row'], small: ['rear', 'biceps', 'core'] },
  { name: 'Legs', legs: true, big: ['squat', 'hinge'], small: ['lunge', 'hamCurl', 'calves'] },
];
const templates = (days: number) => (days <= 3 ? FULL.slice(0, days) : days === 4 ? UPPER_LOWER : PUSH_PULL_LEGS);

function numbers(goal: Goal, exp: Experience) {
  const sets = exp === 'new' ? 2 : 3;
  switch (goal) {
    case 'strength': return { sets: sets + 1, min: 4, max: 6, rest: 180, smallMin: 8, smallMax: 12 };
    case 'endurance': return { sets, min: 12, max: 20, rest: 60, smallMin: 15, smallMax: 20 };
    default: return { sets, min: 8, max: 12, rest: 120, smallMin: 10, smallMax: 15 };
  }
}

/** Sports that take the legs: no leg day the day before one, where the week allows it. */
export const LEG_SPORTS = new Set<ActivityType>(['wrestling', 'run', 'cycle', 'row', 'hike', 'stairs', 'football', 'handball', 'basketball', 'volleyball', 'badminton', 'tennis', 'padel', 'mma', 'bjj', 'judo']);
const monday = (wd: number) => (wd + 6) % 7;

const legSports = (sports: NonNullable<StarterAnswers['sports']>) => new Set(sports.filter((s) => LEG_SPORTS.has(s.sport)).map((s) => s.weekday));
/** Which routine to start the days with so that the fewest leg days land before (or on) a sport that needs the legs, and how many still do. */
function legCost(days: number[], used: Template[], sore: Set<number>): [shift: number, cost: number] {
  const cost = (shift: number) => days.reduce((sum, d, i) => (used[(i + shift) % used.length].legs ? sum + (sore.has((d + 1) % 7) ? 2 : 0) + (sore.has(d) ? 1 : 0) : sum), 0);
  let best = 0;
  for (let s = 1; s < used.length; s++) if (cost(s) < cost(best)) best = s;
  return [best, cost(best)];
}

/** `n` lifting days spread over the week, off the sport days when there is room. */
export function pickDays(n: number, sports: StarterAnswers['sports'] = [], taken: number[] = []): number[] {
  const sore = legSports(sports), used = templates(n);
  const busy = new Set([...taken, ...sports.filter((s) => s.sport !== 'walk' && s.sport !== 'mobility').map((s) => s.weekday)]);
  let best: number[] = [], low = Infinity;
  // every choice of days, Monday first: the fewest shared days, then the fewest in a row; after that a free Sunday counts as much as two leg days off the day before a sport that needs them, a free Saturday as one; then the earliest in the week
  for (let mask = 1; mask < 128; mask++) {
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d));
    if (days.length !== n) continue;
    const cost = days.reduce((sum, d) => sum + (busy.has((d + 1) % 7) ? 100 : 0) + (days.includes((d + 1) % 7) ? 10 : 0) + (d === 6 ? 2 : d === 5 ? 1 : 0) + d / 100, 0)
      + legCost(days.map((d) => (d + 1) % 7), used, sore)[1] / 2;
    if (cost < low) { low = cost; best = days; }
  }
  return best.map((d) => (d + 1) % 7);
}

/** The first week, to look at before anything is saved. */
export function buildStarter(a: StarterAnswers): Starter {
  const exp = a.experience ?? 'some', access = a.access ?? 'fullGym', sports = a.sports ?? [];
  const days = (typeof a.days === 'number' ? pickDays(Math.min(6, Math.max(1, Math.round(a.days))), sports, a.busy) : [...new Set(a.days)].filter((d) => d >= 0 && d <= 6)).sort((x, y) => monday(x) - monday(y));
  const n = numbers(a.goal, exp), no = new Set([...(a.hurts ?? []).flatMap((x) => LOADS[x]), ...(a.avoid ?? []), ...(a.bare ? NEEDS_BAR : [])]);
  const used = templates(days.length);
  const routines = used.map((t) => {
    const taken = new Set<string>();
    const fill = (place: Place, big: boolean): RoutineItem[] => {
      const id = (PLACES[place] as string[]).find((x) => !taken.has(x) && !no.has(x) && usable(x, access));
      if (!id) return [];
      taken.add(id);
      const x = CATALOG_BY_ID.get(id)!;
      const item = { id: newId('ri'), exerciseId: id, warmupSets: big && exp !== 'new' && x.equipment.includes('barbell') ? 1 : 0, restSec: big ? n.rest : 75 };
      if (x.logType === 'duration') return [{ ...item, workingSets: 2, repMin: 1, repMax: 1, targetDurationSec: 40 }];
      return [{ ...item, workingSets: big ? n.sets : Math.min(3, n.sets), repMin: big ? n.min : n.smallMin, repMax: big ? n.max : n.smallMax }];
    };
    let items = [...t.big.flatMap((p) => fill(p, true)), ...t.small.flatMap((p) => fill(p, false))];
    // too long: the small ones go first, from the end, then a set at a time off the longest; two exercises always stay
    if (a.minutes) {
      while (items.length > Math.max(2, t.big.length) && minutesOf({ items }) > a.minutes) items = items.slice(0, -1);
      while (minutesOf({ items }) > a.minutes && items.some((i) => i.workingSets > 2)) { const top = Math.max(...items.map((i) => i.workingSets)); const at = items.map((i) => i.workingSets).lastIndexOf(top); items = items.map((i, k) => (k === at ? { ...i, workingSets: i.workingSets - 1 } : i)); }
      while (items.length > 2 && minutesOf({ items }) > a.minutes) items = items.slice(0, -1);
    }
    return { name: t.name, items, minutes: minutesOf({ items }) };
  });

  // the routines go round in their order
  let [shift] = legCost(days, used, legSports(sports));
  // and begin with the first one they come to: by a whole A and B (or nothing but full body) at a time, so the legs stay where they were
  const ahead = (d: number) => (d - (a.from ?? 1) + 7) % 7, first = days.reduce((at, d, i) => (ahead(d) < ahead(days[at]) ? i : at), 0);
  if (a.from !== undefined && days.length === used.length) {
    const same = used.map((_, s) => s).filter((s) => used.every((t, i) => t.legs === used[(i + s) % used.length].legs));
    shift = same.map((s) => (shift + s) % used.length).sort((x, y) => (first + x) % used.length - (first + y) % used.length)[0];
  }
  const weekly: Starter['weekly'] = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  days.forEach((d, i) => { weekly[d] = (i + shift) % used.length; });
  return { routines, weekly, sports };
}

/** Save it: the routines and the week in one action, so one Undo takes it all back. Routines already there are kept. */
export function saveStarter(records: AnyRecord[], o: { today: string; starter: Starter }): Edit | Refused {
  const { starter } = o;
  if (!starter.routines.length) return { ok: false, why: 'empty' };
  const d = new Draft(records, o.today);
  const taken = new Set([...d.l.routines.values()].filter((r) => !r.oneOff).map((r) => r.name.trim().toLowerCase()));
  const ids: string[] = [];
  for (const r of starter.routines) {
    const name = freeName(r.name.trim(), taken);
    const made = createRoutine(records, { name, items: r.items });
    if (!made.ok) return made;
    taken.add(name.toLowerCase());
    ids.push(made.id);
    d.add(...made.ops);
    d.l.routines.set(made.id, { id: made.id } as never);
  }
  const weekly = Object.fromEntries(Object.entries(starter.weekly).map(([wd, i]) => [wd, i === null ? null : ids[i]]));
  const activities: Plan['activities'] = {}, sportTimes: NonNullable<Plan['sportTimes']> = {};
  for (const s of starter.sports) {
    if (!(activities[s.weekday] ??= []).includes(s.sport)) activities[s.weekday].push(s.sport);
    if (s.time) (sportTimes[s.weekday] ??= {})[s.sport] = s.time;
  }
  // sports already in the week stay unless some were given
  const r = setWeek(records, { today: o.today, weekly, ...(starter.sports.length ? { activities, sportTimes } : {}) }, d);
  return r.ok ? { ...r, type: 'plan.starter', label: 'Set up the first week' } : r;
}
