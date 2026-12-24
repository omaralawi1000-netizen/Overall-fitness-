/**
 * Goals by date. A new calorie or protein goal starts on the day it is set, and every day before it keeps the goal it
 * had, so last month never looks different because of today. `Settings.targets` is the goal now, `targetsWas` the ones
 * before it. Settings from before this was kept have one goal for all days.
 */
import type { Settings } from './model';
import { addDays } from './time';

type Targets = Settings['targets'];
type Goals = Pick<Settings, 'targets' | 'targetsWas'>;
type Was = { to: string; value: number | null }[];
const KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'waterMl'] as const satisfies readonly (keyof Targets)[];

/** What a goal was on a day; null when there was none. */
const on = (was: Was, now: number | undefined, day: string) => { const past = was.find((x) => x.to >= day); return past ? past.value : now ?? null; };

/** The goals a day had. */
export function targetsOn(s: Goals | undefined, day: string): Targets {
  const out: Targets = {};
  for (const k of s ? KEYS : []) { const v = on(s!.targetsWas?.[k] ?? [], s!.targets[k], day); if (v !== null) out[k] = v; }
  return out;
}

/** `targetsWas` once a goal changes on `today`. Changing it again the same day adds nothing: the days before keep what they had. */
export function noteTarget(s: Partial<Goals>, key: keyof Targets, today: string): NonNullable<Settings['targetsWas']> {
  const was = s.targetsWas?.[key] ?? [], to = addDays(today, -1);
  return was.length && was[was.length - 1].to >= to ? s.targetsWas! : { ...s.targetsWas, [key]: [...was, { to, value: s.targets?.[key] ?? null }] };
}

/**
 * Two phones' goals, or old Aven's and this phone's, put together: this one's days win, and the other fills in the days
 * from before this one knew a goal. `theirs`: the goals that are taken from the other one now, so its days win there.
 */
export function joinTargets(mine: Goals, other: Goals, theirs: string[] = []): Settings['targetsWas'] {
  const out: NonNullable<Settings['targetsWas']> = {};
  for (const k of KEYS) {
    const [a, b] = theirs.includes(k) ? [other, mine] : [mine, other], x = a.targetsWas?.[k] ?? [], y = b.targetsWas?.[k] ?? [];
    const first = x[0], before = y.filter((d) => !first || d.to < first.to);
    // no goal at the start only says that this phone didn't know one yet
    const known = first?.value === null ? [{ to: first.to, value: on(y, b.targets[k], first.to) }, ...x.slice(1)] : x;
    if (before.length || known.length) out[k] = [...before, ...known];
  }
  return Object.keys(out).length ? out : undefined;
}
