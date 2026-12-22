/** What the health numbers need from training on top of `readTraining`. Rules: docs/health.md. */
import type { Activity } from '../engine/model';
import type { Practice, Training } from '../progress/read';
import { quantile } from './sleep';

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
