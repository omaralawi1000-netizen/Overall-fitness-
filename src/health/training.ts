/** What the health numbers need from training on top of `readTraining`. Rules: docs/health.md. */
import type { Activity } from '../engine/model';
import { dayKeyAt } from '../engine/time';
import type { Practice, Training } from '../progress/read';
import { knownNights, quantile, type Night } from './sleep';

const HARD_SHARE = 0.8;
const PULSE_HISTORY = 10;

/** When each workout began (or ended, when that's all there is). One written down later with only its day isn't in it. */
export const clockTimes = (t: Training): Map<string, number> => new Map(t.records.flatMap((r) => {
  const at = r.kind === 'session' ? r.startedAt ?? r.endedAt : undefined;
  return at !== undefined ? [[r.id, at] as const] : [];
}));

/** Every practice that counts as sport, oldest first: hard by the person's word, else by their pulse against the highest they
 * reach. `hard` absent = nobody knows. */
export function hardSport(t: Training): (Practice & { hard?: boolean })[] {
  const byId = new Map(t.records.flatMap((r) => (r.kind === 'activity' ? [[r.id, r] as const] : [])));
  const highest = (rs: Activity[], key: 'avgHr' | 'maxHr' | 'intensity') => { const xs = rs.map((r) => r[key]).filter((x) => x !== undefined); return xs.length ? Math.max(...xs) : undefined; };
  const all = t.practices.filter((p) => p.sport).map((p) => ({ p, of: p.ids.map((id) => byId.get(id)!) }));
  const tops = all.map(({ of }) => highest(of, 'maxHr')).filter((x) => x !== undefined);
  // one odd reading doesn't set the top
  const top = tops.length >= PULSE_HISTORY ? quantile(tops, 0.95) : undefined;
  return all.map(({ p, of }) => {
    const said = highest(of, 'intensity'), pulse = highest(of, 'avgHr');
    const hard = said !== undefined ? said === 3 : pulse !== undefined && top !== undefined ? pulse >= HARD_SHARE * top : undefined;
    return { ...p, ...(hard !== undefined ? { hard } : {}) };
  });
}

/** A workout longer than this after getting up has another night in between that nobody recorded. */
const AWAKE_MS = 18 * 3600_000;
/** The night a workout came after, by its id: the one that ended last before it began. Nothing when that night, or when the workout began, isn't known. */
export function nightsBefore(t: Training, back: number): (workoutId: string) => Night | undefined {
  const { nights, unsure } = knownNights(t.records, t, back), times = clockTimes(t);
  const ended = nights.filter((n): n is Night & { end: number } => n.end !== undefined);
  return (id) => {
    const at = times.get(id);
    if (at === undefined) return undefined;
    const last = ended.filter((n) => n.end <= at && at - n.end <= AWAKE_MS).at(-1), day = dayKeyAt(at, t.tz);
    // a newer night that is only partly known is the one that counts, and it can't tell
    return last && !unsure.some((d) => d > last.day && d <= day) ? last : undefined;
  };
}

const NEIGHBOURS = 4;
const EACH_SIDE = 2;
/**
 * How far each session of a lift was over or under, in percent, the line between the nearest sessions before it and after it:
 * so getting stronger, or a good month, is not taken for something else. Nothing with fewer than two on either side.
 * `against`: which sessions may be held against.
 */
export function offTheLine(days: { at: number; value: number }[], against: (i: number) => boolean = () => true): (number | undefined)[] {
  const middle = (xs: typeof days) => ({ at: quantile(xs.map((x) => x.at), 0.5), value: quantile(xs.map((x) => x.value), 0.5) });
  const may = days.map((_, i) => against(i));
  return days.map((b, i) => {
    const sooner: typeof days = [], later: typeof days = [];
    for (let k = i - 1; k >= 0 && sooner.length < NEIGHBOURS; k--) if (may[k]) sooner.push(days[k]);
    for (let k = i + 1; k < days.length && later.length < NEIGHBOURS; k++) if (may[k]) later.push(days[k]);
    if (Math.min(sooner.length, later.length) < EACH_SIDE) return undefined;
    const a = middle(sooner), z = middle(later);
    return (b.value / (a.value + ((z.value - a.value) * (b.at - a.at)) / (z.at - a.at)) - 1) * 100;
  });
}
